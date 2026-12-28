/**
 * WebSocket connection to the Batu Seremban server (server/server.js).
 *
 * Server address: VITE_SERVER_URL if set at build time (e.g. wss://my-app.onrender.com),
 * otherwise <the page's own address>/ws, which the Vite dev server forwards to
 * the game server (see vite.config.js). So friends only need the game's link.
 */
export class NetClient {
  constructor() {
    this.ws = null;
    this.myId = null;
    this.handlers = {};
  }

  get url() {
    const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined;
    if (env?.VITE_SERVER_URL) return env.VITE_SERVER_URL;
    // Same address as the page: the Vite dev server forwards /ws to the game server
    const secure = location.protocol === 'https:';
    return `${secure ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  /** A separate server (set at build time), e.g. on Render: it may be asleep. */
  get remote() {
    const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined;
    return !!env?.VITE_SERVER_URL;
  }

  /**
   * Free hosts put an idle server to sleep; the first request wakes it, which
   * can take up to a minute. Knock on its web address until it answers.
   */
  async wake(limitMs = 90000) {
    const http = this.url.replace(/^ws/, 'http').replace(/\/ws$/, '/health');
    const end = Date.now() + limitMs;
    while (Date.now() < end) {
      try {
        const res = await fetch(http, { cache: 'no-store' });
        if (res.ok) return;
      } catch { /* still starting */ }
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error('server asleep');
  }

  get connected() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** Connect (once). Resolves when the server has said hello. */
  async connect(timeoutMs = 10000) {
    if (this.connected && this.myId) return;
    if (this.remote) await this.wake();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, timeoutMs);
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.t === 'welcome') {
          this.myId = msg.id;
          clearTimeout(timer);
          resolve();
        }
        this.handlers[msg.t]?.(msg);
      };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('connect failed')); };
      ws.onclose = () => {
        clearTimeout(timer);
        const wasMe = this.ws === ws;
        if (wasMe) { this.ws = null; this.myId = null; }
        if (wasMe) this.handlers.close?.();
      };
    });
  }

  on(type, fn) {
    this.handlers[type] = fn;
  }

  send(t, data = {}) {
    if (this.connected) this.ws.send(JSON.stringify({ t, ...data }));
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    this.myId = null;
    ws?.close();
  }
}
