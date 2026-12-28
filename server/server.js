/**
 * Batu Seremban online server (rooms + turns), and the game's web host.
 *
 *   npm run host      build the game, then serve it here with the online rooms
 *   npm run server    rooms only (use with `npm run dev`, which proxies /ws here)
 *
 * One port (PORT, default 8787) serves:
 *   - the built game from ../dist (only files inside that folder, GET/HEAD only)
 *   - the WebSocket for online play at /ws
 * It listens on 127.0.0.1 by default, so it is reachable from this computer and
 * through a tunnel (cloudflared) but not directly from other machines. Set
 * HOST=0.0.0.0 to expose it on the local network instead.
 *
 * The game is turn-based, like the real thing: one player plays at a time;
 * when they slip up or finish a buah, the turn passes on. A slip-up means
 * trying the same buah again next turn; the first to clear Buah Empat wins.
 *
 * Two clocks, both kept here so a frozen or disconnected player can't stall
 * the others:
 *   - turn clock: each turn has a time limit per buah (TURN_SECONDS). Running
 *     out counts as a slip-up: the turn passes, same buah next time.
 *   - match clock: the host picks 5 / 10 / 15 minutes. When it runs out, the
 *     player who reached the furthest buah wins (ties: higher score).
 * The playing client
 * runs the physics and streams snapshots ("snap") and sounds/messages ("fx");
 * the server relays those to the others and keeps the room state: players,
 * whose turn it is, each player's level and score, the winner.
 *
 * Messages are JSON: { t: type, ...data }.
 *   client -> server: create {name} | join {code, name} | settings {minutes} |
 *                     start | rematch | leave | snap {d} | fx {d} | turnEnd {cleared, score}
 *   server -> client: welcome {id} | room {room} | error {msg} | notice {msg} | snap | fx
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

const LEVEL_COUNT = 4;          // Buah Satu .. Buah Empat
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;
const MAX_MESSAGE = 16 * 1024;  // bytes; snapshots are ~330 bytes
const MAX_CLIENTS = 100;        // open connections at once
const MAX_PER_IP = 8;           // connections from one address
const MAX_ROOMS = 50;
const EMOTES = ['haha', 'wow', 'gg', 'oops']; // must match src/ui/emotes.js
// Hand skins (must match src/gameplay/skins.js); unknown ids become the plain hand
const SKINS = ['biasa', 'inai', 'manik', 'batik', 'pelikat', 'songket', 'pahlawan', 'sultan', 'pelita'];
const cleanSkin = (id) => (SKINS.includes(id) ? id : 'biasa');
const EMOTE_COOLDOWN_MS = 1500;
const MSG_PER_SEC = 60;         // snapshots are sent 20/s; anything far above is abuse
const TURN_SECONDS = [60, 50, 50, 40]; // time limit for one turn at Buah Satu .. Buah Empat
const MATCH_MINUTES = [5, 10, 15];     // match lengths the host can choose
const DEFAULT_MATCH_MINUTES = 10;
const TIMEOUT_GRACE_MS = 600;   // allow a turnEnd that was already on its way
// Tests only: TIME_SCALE=0.05 makes every clock 20x faster. Normal play leaves it at 1.
const TIME_SCALE = Number(process.env.TIME_SCALE) > 0 ? Number(process.env.TIME_SCALE) : 1;

// ---- safety net: a bad message must never take the whole server down -------

process.on('uncaughtException', (err) => console.error('[error]', err));
process.on('unhandledRejection', (err) => console.error('[error]', err));

// ---- static files (the built game) ------------------------------------------

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
};

// Defence in depth for the page: scripts only from this site, network only to
// this site (and Google Fonts for the typeface).
const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** Resolve a URL path to a file inside DIST, or null (never anything outside it). */
function fileFor(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  if (rel.includes('\0')) return null;
  if (rel.endsWith('/')) rel += 'index.html';
  const full = path.resolve(DIST, '.' + path.posix.normalize('/' + rel));
  if (full !== DIST && !full.startsWith(DIST + path.sep)) return null; // escaped the folder
  return full;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  // "Are you awake?" for the game on another site (GitHub Pages), so open to any origin
  if ((req.url || '').split('?')[0] === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }).end('ok');
    return;
  }
  const file = fileFor(req.url || '/');
  if (!file) {
    res.writeHead(400).end('Bad request');
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      const missing = !fs.existsSync(path.join(DIST, 'index.html'));
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end(missing ? 'The game is not built yet. Run: npm run host' : 'Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...SECURITY_HEADERS,
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
});

// ---- rooms -------------------------------------------------------------------

const rooms = new Map();        // code -> room
const perIp = new Map();        // address -> open connections
let nextId = 1;

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O (look like 1 / 0)
  let code;
  do {
    code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function cleanName(name) {
  const n = String(name ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16);
  return n || 'Player';
}

function send(ws, t, data = {}) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ t, ...data }));
}

function publicRoom(room) {
  const now = Date.now();
  return {
    code: room.code,
    hostId: room.hostId,
    started: room.started,
    turnId: room.started ? room.players[room.turn]?.id ?? null : null,
    winnerId: room.winnerId,
    draw: room.draw,
    endReason: room.endReason,      // 'cleared' | 'time' | 'left'
    matchMinutes: room.matchMinutes,
    // remaining times in ms (clients add them to their own clock)
    turnLeft: room.started ? Math.max(0, room.turnEndsAt - now) : 0,
    turnSeconds: room.started ? room.turnSeconds : 0,
    matchLeft: room.started ? Math.max(0, room.matchEndsAt - now) : 0,
    levelCount: LEVEL_COUNT,
    players: room.players.map((p) => ({ id: p.id, name: p.name, skin: p.skin, level: p.level, score: p.score })),
  };
}

function broadcast(room, t, data = {}, except = null) {
  for (const p of room.players) if (p.ws !== except) send(p.ws, t, data);
}

function syncRoom(room) {
  broadcast(room, 'room', { room: publicRoom(room) });
}

// ---- clocks ---------------------------------------------------------------------

function clearClocks(room) {
  clearTimeout(room.turnTimer);
  clearTimeout(room.matchTimer);
  room.turnTimer = room.matchTimer = null;
}

/** Give the turn to room.turn and start their clock. */
function startTurn(room) {
  clearTimeout(room.turnTimer);
  const p = room.players[room.turn];
  if (!p) return;
  room.turnSeconds = TURN_SECONDS[Math.min(p.level, TURN_SECONDS.length - 1)] * TIME_SCALE;
  room.turnEndsAt = Date.now() + room.turnSeconds * 1000;
  const id = p.id;
  room.turnTimer = setTimeout(() => turnTimedOut(room, id), room.turnSeconds * 1000 + TIMEOUT_GRACE_MS);
}

function turnTimedOut(room, id) {
  if (!room.started || room.players[room.turn]?.id !== id) return;
  const p = room.players[room.turn];
  broadcast(room, 'notice', { msg: `${p.name} ran out of time!` });
  // Same as a slip-up: their score stays as it was, same buah next turn
  room.turn = (room.turn + 1) % room.players.length;
  startTurn(room);
  syncRoom(room);
}

/** End the match: furthest buah wins, then higher score. */
function finishMatch(room, reason) {
  clearClocks(room);
  const ranked = [...room.players].sort((a, b) => b.level - a.level || b.score - a.score);
  const [first, second] = ranked;
  room.winnerId = first?.id ?? null;
  room.draw = !!second && reason === 'time' && second.level === first.level && second.score === first.score;
  room.endReason = reason;
  room.started = false;
  syncRoom(room);
}

function startMatch(room) {
  room.players.forEach((p) => { p.level = 0; p.score = 0; });
  room.started = true;
  room.winnerId = null;
  room.draw = false;
  room.endReason = null;
  room.turn = 0;
  clearClocks(room);
  const matchMs = room.matchMinutes * 60000 * TIME_SCALE;
  room.matchEndsAt = Date.now() + matchMs;
  room.matchTimer = setTimeout(() => { if (room.started) finishMatch(room, 'time'); }, matchMs);
  startTurn(room);
  syncRoom(room);
}

function leaveRoom(ws) {
  const room = ws.room;
  if (!room) return;
  ws.room = null;
  const idx = room.players.findIndex((p) => p.ws === ws);
  if (idx < 0) return;
  const wasTurn = room.started && idx === room.turn;
  room.players.splice(idx, 1);

  if (!room.players.length) {
    clearClocks(room);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === ws.id) room.hostId = room.players[0].id;
  if (room.started) {
    if (idx < room.turn) room.turn--;                 // keep pointing at the same player
    if (room.players.length < MIN_PLAYERS) return finishMatch(room, 'left'); // last one standing
    if (wasTurn) {
      room.turn %= room.players.length;               // the next player takes over
      startTurn(room);
    }
  }
  syncRoom(room);
}

function handle(ws, msg) {
  const room = ws.room;
  const me = room?.players.find((p) => p.ws === ws);
  const myTurn = room?.started && room.players[room.turn]?.ws === ws;

  switch (msg.t) {
    case 'create': {
      if (rooms.size >= MAX_ROOMS) return send(ws, 'error', { msg: 'The server is full right now. Try again later.' });
      leaveRoom(ws);
      const r = { code: newCode(), hostId: ws.id, players: [], started: false, turn: 0, winnerId: null,
        draw: false, endReason: null, matchMinutes: DEFAULT_MATCH_MINUTES, turnTimer: null, matchTimer: null };
      rooms.set(r.code, r);
      r.players.push({ id: ws.id, ws, name: cleanName(msg.name), skin: cleanSkin(msg.skin), level: 0, score: 0 });
      ws.room = r;
      syncRoom(r);
      break;
    }
    case 'join': {
      const r = rooms.get(String(msg.code ?? '').toUpperCase().trim().slice(0, 4));
      if (!r) return send(ws, 'error', { msg: 'Room not found. Check the code.' });
      if (r === room) return;
      if (r.started) return send(ws, 'error', { msg: 'That game has already started.' });
      if (r.players.length >= MAX_PLAYERS) return send(ws, 'error', { msg: 'That room is full (4 players).' });
      leaveRoom(ws);
      r.players.push({ id: ws.id, ws, name: cleanName(msg.name), skin: cleanSkin(msg.skin), level: 0, score: 0 });
      ws.room = r;
      syncRoom(r);
      break;
    }
    case 'settings': {
      if (!room || room.hostId !== ws.id || room.started) return;
      const m = Number(msg.minutes);
      if (MATCH_MINUTES.includes(m)) room.matchMinutes = m;
      syncRoom(room);
      break;
    }
    case 'start':
    case 'rematch': {
      if (!room || room.hostId !== ws.id || room.started) return;
      if (room.players.length < MIN_PLAYERS) return send(ws, 'error', { msg: `Need at least ${MIN_PLAYERS} players.` });
      startMatch(room);
      break;
    }
    case 'leave':
      leaveRoom(ws);
      break;

    // Live play from the player whose turn it is, relayed to everyone else.
    // Only an object is passed on; the receiving game checks every field.
    case 'snap':
    case 'fx':
      if (myTurn && msg.d && typeof msg.d === 'object') broadcast(room, msg.t, { d: msg.d }, ws);
      break;

    // Emotes: anyone in the room, any time (lobby, match, results). Only known
    // ids are passed on, at most one every EMOTE_COOLDOWN_MS per player.
    case 'emote': {
      if (!room || !me || !EMOTES.includes(msg.e)) return;
      const now = Date.now();
      if (now - (me.lastEmote || 0) < EMOTE_COOLDOWN_MS) return;
      me.lastEmote = now;
      broadcast(room, 'emote', { from: me.id, e: msg.e });
      break;
    }

    case 'turnEnd': {
      if (!myTurn || !me) return;
      me.score = Math.max(0, Math.min(1e6, Math.round(Number(msg.score) || 0)));
      if (msg.cleared === true) me.level = Math.min(LEVEL_COUNT, me.level + 1);
      if (me.level >= LEVEL_COUNT) return finishMatch(room, 'cleared'); // first to clear Buah Empat
      room.turn = (room.turn + 1) % room.players.length;
      startTurn(room);
      syncRoom(room);
      break;
    }
  }
}

// ---- WebSocket at /ws ----------------------------------------------------------

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });

server.on('upgrade', (req, socket, head) => {
  const pathname = (req.url || '').split('?')[0];
  // Through cloudflared the real visitor address is in CF-Connecting-IP; we only
  // listen on 127.0.0.1, so that header can only have come from the tunnel.
  // On a host behind a proxy (Render: TRUST_PROXY=1) it is the first X-Forwarded-For entry.
  const fwd = process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  const ip = String(fwd || req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?');
  if (pathname !== '/ws' || wss.clients.size >= MAX_CLIENTS || (perIp.get(ip) || 0) >= MAX_PER_IP) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, ip));
});

wss.on('connection', (ws, ip) => {
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  ws.id = `p${nextId++}`;
  ws.room = null;
  ws.alive = true;
  ws.budget = MSG_PER_SEC;            // simple rate limit, refilled every second
  ws.on('pong', () => { ws.alive = true; });
  send(ws, 'welcome', { id: ws.id });

  ws.on('message', (raw) => {
    if (--ws.budget < 0) {
      if (ws.budget < -MSG_PER_SEC) ws.terminate(); // flooding: cut them off
      return;
    }
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    try {
      handle(ws, msg);
    } catch (err) {
      console.error('[error] message', msg.t, err);
    }
  });

  ws.on('close', () => {
    const n = (perIp.get(ip) || 1) - 1;
    if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    try { leaveRoom(ws); } catch (err) { console.error('[error] leave', err); }
  });
});

// Refill message budgets; drop connections that stopped answering
setInterval(() => { for (const ws of wss.clients) ws.budget = MSG_PER_SEC; }, 1000);
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15000);

// A failure to start listening (e.g. port taken) must end the process, not be
// swallowed by the safety net above.
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE'
    ? `Port ${PORT} is already in use: another game server is running.`
    : `Server error: ${err.message}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const built = fs.existsSync(path.join(DIST, 'index.html'));
  console.log(`Batu Seremban server on http://${HOST}:${PORT}  (online rooms at /ws)`);
  console.log(built ? `Serving the game from ${DIST}` : 'Game not built yet: run `npm run host` to build and serve it.');
});
