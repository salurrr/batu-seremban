#!/usr/bin/env node
/**
 * One command to host an online game from this laptop:
 *
 *   npm run online
 *
 * 1. builds the game
 * 2. starts the game server (game page + online rooms) on 127.0.0.1:8787
 * 3. opens a Cloudflare quick tunnel and prints the public https link
 *    (also copied to the clipboard) to send to friends. The host plays on
 *    http://localhost:8787 (same server and rooms, no internet round trip)
 * 4. keeps the Mac awake while it runs
 *
 * Press Ctrl+C to stop everything; the link stops working at once.
 */
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import https from 'node:https';
import dns from 'node:dns';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8787;
const LOCAL = `http://127.0.0.1:${PORT}`;
const children = [];
let stopping = false;

const c = { gold: '\x1b[33m', green: '\x1b[32m', red: '\x1b[31m', bold: '\x1b[1m', dim: '\x1b[2m', off: '\x1b[0m' };
const say = (msg) => console.log(`${c.gold}[online]${c.off} ${msg}`);

/** Stop everything we started, right now, and exit. Nothing after this runs. */
function stop(code = 0, msg = '') {
  if (stopping) return;
  stopping = true;
  if (msg) console.log(`\n${c.red}${c.bold}✖ ${msg}${c.off}\n`);
  for (const ch of children) if (ch.exitCode === null) ch.kill('SIGTERM');
  say(code ? 'Nothing is running.' : 'Stopped. The link no longer works.');
  process.exit(code);
}
const fail = (msg) => stop(1, msg);
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

function portInUse(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });
}

function hasCommand(cmd) {
  return spawnSync('sh', ['-c', `command -v ${cmd}`], { stdio: 'ignore' }).status === 0;
}

async function waitFor(url, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end && !stopping) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

/**
 * Is the public link up? Looked up through Cloudflare's DNS (1.1.1.1), not the
 * Mac's own: asking the Mac too early makes it remember "no such site" for
 * several minutes, and then the link won't open on this laptop.
 */
const cfDns = new dns.Resolver();
cfDns.setServers(['1.1.1.1', '1.0.0.1']);
function linkUp(url) {
  return new Promise((resolve) => {
    const req = https.get(url, {
      timeout: 6000,
      lookup: (host, opts, cb) => cfDns.resolve4(host, (err, ips) =>
        (opts?.all ? cb(err, (ips || []).map((a) => ({ address: a, family: 4 }))) : cb(err, ips?.[0], 4))),
    }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function waitForLink(url, timeoutMs) {
  await new Promise((r) => setTimeout(r, 6000)); // give Cloudflare a moment to register it
  const end = Date.now() + timeoutMs;
  while (Date.now() < end && !stopping) {
    if (await linkUp(url + '/')) return true;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

// ---- 0. checks ---------------------------------------------------------------

if (await portInUse(PORT)) {
  fail(`Port ${PORT} is already in use: another game server is running.\n` +
    `  Close the terminal running "npm run server" / "npm run host", or run:  lsof -nP -iTCP:${PORT} -sTCP:LISTEN`);
}
if (!hasCommand('cloudflared')) {
  fail('cloudflared is not installed. Install it once with:  brew install cloudflared');
}

// ---- 1. build ------------------------------------------------------------------

say('Building the game…');
const build = spawnSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: ROOT, stdio: 'inherit' });
if (build.status !== 0) fail('Build failed (see above). If it says ETIMEDOUT, run "npm run online" again (iCloud).');

// ---- 2. game server ----------------------------------------------------------------

say('Starting the game server…');
const server = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } });
children.push(server);
server.stdout.on('data', (d) => process.stdout.write(`${c.dim}[server] ${d}${c.off}`));
server.stderr.on('data', (d) => process.stdout.write(`${c.red}[server] ${d}${c.off}`));
server.on('exit', (code) => { if (!stopping) fail(`The game server stopped (code ${code}).`); });
if (!(await waitFor(LOCAL + '/', 15000))) fail('The game server did not start.');

// Keep the Mac awake while hosting (released automatically when this script ends)
if (process.platform === 'darwin' && hasCommand('caffeinate')) {
  const awake = spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
  children.push(awake);
}

// ---- 3. tunnel ---------------------------------------------------------------------

say('Opening the public link (Cloudflare)…');
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', LOCAL], { cwd: ROOT });
children.push(tunnel);
tunnel.on('exit', (code) => { if (!stopping) fail(`The tunnel closed (code ${code}). Check your internet and run "npm run online" again.`); });

let link = null;
const onTunnelOutput = async (d) => {
  if (link) return;
  const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  link = m[0];
  say('Link created, waiting for it to come online…');
  const up = await waitForLink(link, 50000);
  if (process.platform === 'darwin') spawnSync('pbcopy', { input: link });
  const line = '═'.repeat(link.length + 6);
  console.log(`
${c.green}${c.bold}╔${line}╗
║   ${link}   ║
╚${line}╝${c.off}
${c.bold}Send this link to your friends${c.off}${process.platform === 'darwin' ? ' (already copied: just paste it)' : ''}.
${up ? `${c.green}✔ The link is working.${c.off}` : `${c.gold}… It can take up to a minute before the link opens.${c.off}`}

${c.bold}You (the host) open:  ${c.green}http://localhost:${PORT}${c.off}   ${c.dim}(same game and rooms, faster for you)${c.off}

  1. Friends open the link, you open localhost → Play → Online
  2. You: "Create a room" and share the 4-letter code
  3. Friends: type the code → "Join"
  4. You: choose the match length → "Start the match"

${c.dim}Keep this window open while you play. Press Ctrl+C to stop (the link dies at once).${c.off}
`);
};
tunnel.stdout.on('data', onTunnelOutput);
tunnel.stderr.on('data', onTunnelOutput);

setTimeout(() => { if (!link && !stopping) fail('No link from Cloudflare after 45 s. Check your internet and try again.'); }, 45000);
