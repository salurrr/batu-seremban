# Batu Seremban

A 3D browser game of the traditional Malay five-stones game.

**Play it:** https://salurrr.github.io/batu-seremban/ (Online rooms run on https://batu-seremban-zldn.onrender.com, free plan: the first visitor after 15 idle minutes waits ~1 minute while it wakes up)

Update the live page after a change: `npm run deploy`


## Online multiplayer

Turn-based, 2–4 players, like the real game: when you slip up or finish a buah
(including timbang), the turn passes on. Watchers see the active player's hand and
stones live. First to clear Buah Empat wins.

### Host from this laptop, friends join with a link

One command (keep the window open while you play):

```bash
npm run online
```

It builds the game, starts the server, opens a Cloudflare tunnel, keeps the Mac awake, and
prints a link like `https://some-random-words.trycloudflare.com` (already copied to the clipboard).

- **Friends** open that link. **You (the host)** open http://localhost:8787 (same server and rooms).
- Play → Online → one player **Creates a room** and shares the 4-letter code, the others **Join**,
  the host picks the match length and presses **Start**.
- **Ctrl+C** stops everything; the link stops working at once. The link is new every time.
- Needs `cloudflared` once: `brew install cloudflared`.
- Only the game is reachable: the server sends files from `dist/` only and listens on
  127.0.0.1 (the tunnel is the only way in). Limits: 4 players/room, 50 rooms,
  8 connections per address, 60 messages/s per player, 16 KB per message.

### Developing

`npm run server` (rooms only) + `npm run dev` (Vite forwards `/ws` to the server), then open
http://localhost:5173 in two windows.

Files: `server/server.js` (web host, rooms, turns, relay), `src/net/` (connection, snapshots, online flow).
