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

  get connected() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** Connect (once). Resolves when the server has said hello. */
  connect(timeoutMs = 5000) {
    if (this.connected && this.myId) return Promise.resolve();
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
