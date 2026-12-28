import { NetClient } from './NetClient.js';
import { capture, RemoteView } from './Snapshot.js';
import { LEVELS } from '../gameplay/levels.js';
import { MODES } from '../gameplay/modes.js';
import { Round } from '../gameplay/Round.js';
import { Storage } from '../utils/storage.js';
import { EMOTES, EMOTE_COOLDOWN } from '../ui/emotes.js';
import { REWARDS, skinById } from '../gameplay/skins.js';

const SNAP_INTERVAL = 0.05; // s between snapshots sent while it's my turn (20 / s)
const RESULT_PAUSE = 1200;  // ms to show how my turn ended before the next one starts

/**
 * Online multiplayer for one Game: talks to the server, follows the room,
 * and switches between playing my turn and watching someone else's.
 *
 * Screens it drives: 'online' (name + create/join), 'lobby' (waiting room),
 * 'playing' (my turn or watching), 'onlineResult' (winner + standings).
 */
export class OnlineGame {
  constructor(game) {
    this.game = game;
    this.net = new NetClient();
    this.room = null;
    this.remote = null;       // RemoteView while watching
    this.snapTimer = 0;
    this.turnId = null;
    this.error = '';
    this.busy = false;
    this.name = Storage.load('online', { name: '' }).name;

    this.net.on('room', ({ room }) => this._onRoom(room));
    this.net.on('snap', ({ d }) => this.remote?.set(d)); // RemoteView.set checks it
    this.net.on('fx', ({ d }) => this._onFx(d));
    this.net.on('error', ({ msg }) => this._showError(msg));
    this.net.on('notice', ({ msg }) => {
      this.game.ui.toast(String(msg).slice(0, 60), 'bad');
      this.game.audio.play('timeUp');
    });
    this.turnDeadline = 0;  // performance.now() time the current turn ends (from the server's clock)
    this.matchDeadline = 0;
    this.timedOut = false;
    this.endedMine = false; // my turn just ended: hold the result on screen a moment
    this.beginTimer = null;
    this.net.on('close', () => this._onDisconnect());
    this.net.on('emote', ({ from, e }) => this._onEmote(from, e));
    this.lastEmote = 0; // performance.now() of my last emote
  }

  get myId() {
    return this.net.myId;
  }

  get me() {
    return this.room?.players.find((p) => p.id === this.myId) ?? null;
  }

  get isHost() {
    return this.room?.hostId === this.myId;
  }

  get myTurn() {
    return !!this.room?.started && this.room.turnId === this.myId;
  }

  get activePlayer() {
    return this.room?.players.find((p) => p.id === this.room.turnId) ?? null;
  }

  // ---- lobby actions --------------------------------------------------------

  async create(name) {
    if (await this._connect(name)) this.net.send('create', { name: this.name, skin: this.game.wallet.equipped });
  }

  async join(code, name) {
    if (!code || code.trim().length < 4) return this._showError('Enter the 4-letter room code.');
    if (await this._connect(name)) this.net.send('join', { code: code.trim().toUpperCase(), name: this.name, skin: this.game.wallet.equipped });
  }

  start() {
    this.net.send(this.room?.winnerId ? 'rematch' : 'start');
  }

  /** Host only, in the lobby: 5 / 10 / 15 minute match. */
  setMatchMinutes(minutes) {
    this.net.send('settings', { minutes: Number(minutes) });
  }

  /** Seconds left in the current turn / the whole match (server clock). */
  get turnLeft() {
    return Math.max(0, (this.turnDeadline - performance.now()) / 1000);
  }

  get matchLeft() {
    return Math.max(0, (this.matchDeadline - performance.now()) / 1000);
  }

  /** Tokens once per finished match: win / draw / just for playing. */
  _reward(room) {
    if (!this.inMatch) return; // only for a match I actually played in
    this.inMatch = false;
    const n = room.draw ? REWARDS.onlineDraw : room.winnerId === this.myId ? REWARDS.onlineWin : REWARDS.onlinePlay;
    this.lastReward = this.game.wallet.earn(n);
  }

  // ---- emotes ---------------------------------------------------------------

  /** Send an emote to everyone in the room (shown to me when the server echoes it). */
  sendEmote(id) {
    if (!this.room || !EMOTES.some((e) => e.id === id)) return;
    const now = performance.now();
    if (now - this.lastEmote < EMOTE_COOLDOWN * 1000) return;
    this.lastEmote = now;
    this.net.send('emote', { e: id });
    this.game.ui.emoteCooldown(EMOTE_COOLDOWN);
  }

  _onEmote(from, id) {
    const emote = EMOTES.find((e) => e.id === id); // only known emotes, drawn from our own art
    const player = this.room?.players.find((p) => p.id === from);
    if (!emote || !player) return;
    this.game.ui.showEmote(emote, player.name, from === this.myId);
    this.game.audio.play(`emote_${emote.id}`);
  }

  leave() {
    clearTimeout(this.beginTimer);
    this.net.send('leave');
    this.net.close();
    this.room = null;
    this.remote = null;
    this.game.leaveOnline();
  }

  async _connect(name) {
    this.name = (name || '').trim().slice(0, 16) || 'Player';
    Storage.save('online', { name: this.name });
    this.error = '';
    this.busy = true;
    this.game.ui.refresh();
    try {
      await this.net.connect();
      return true;
    } catch {
      this._showError(this.net.remote
        ? "Can't reach the online server right now. Please try again in a minute."
        : `Can't reach the game server at ${this.net.url}. Is it running? (npm run server)`);
      return false;
    } finally {
      this.busy = false;
    }
  }

  _showError(msg) {
    this.error = msg;
    if (['online', 'lobby'].includes(this.game.state)) this.game.ui.refresh();
    else this.game.ui.toast(msg, 'bad');
  }

  _onDisconnect() {
    if (!this.room) return;
    this.room = null;
    this.remote = null;
    this.error = 'Lost connection to the server.';
    this.game.setState('online');
  }

  // ---- room updates ---------------------------------------------------------

  _onRoom(room) {
    const prevTurn = this.turnId;
    const wasStarted = this.room?.started;
    this.room = room;
    this.error = '';
    const now = performance.now();
    this.turnDeadline = now + (room.turnLeft || 0);
    this.matchDeadline = now + (room.matchLeft || 0);
    clearTimeout(this.beginTimer);

    if (room.winnerId) {
      this.turnId = null;
      this._reward(room);
      // let the last turn's result show for a moment first
      const show = () => this.game.setState('onlineResult');
      if (this.endedMine) this.beginTimer = setTimeout(show, RESULT_PAUSE); else show();
      this.endedMine = false;
      return;
    }
    if (room.started) this.inMatch = true; // tokens at the end of this match
    if (!room.started) {
      this.turnId = null;
      if (this.game.state === 'lobby') this.game.ui.refresh();
      else this.game.setState('lobby');
      return;
    }
    // Started: a new turn (or the game just began)
    if (!wasStarted || room.turnId !== prevTurn || !['playing', 'paused'].includes(this.game.state)) {
      this.turnId = room.turnId;
      // If my own turn just ended, keep "Caught!/Time's up" on screen briefly
      if (this.endedMine && wasStarted) this.beginTimer = setTimeout(() => this._beginTurn(), RESULT_PAUSE);
      else this._beginTurn();
      this.endedMine = false;
    } else {
      this.game.ui.refresh(); // scores / players changed
    }
  }

  _beginTurn() {
    const g = this.game;
    const active = this.activePlayer;
    g.mode = MODES.online;
    g.pending = null;
    this.timedOut = false;
    this._lastTick = null;
    g.session = { levelIndex: active.level, difficulty: 0, score: active.score, levelStartScore: active.score,
      levelsCompleted: active.level, time: 0 };

    // Everyone sees the hand skin of whoever is playing
    g.scene.hand.applySkin(skinById(active.skin));

    if (this.myTurn) {
      this.remote = null;
      g.round = new Round(g.scene, g.input, LEVELS[Math.min(active.level, LEVELS.length - 1)]);
      g.setState('playing', { mode: g.mode });
      g.ui.toast('Your turn!', 'good');
      g.audio.play('success');
    } else {
      g.round = null;
      g.scene.reset();
      this.remote = new RemoteView(g.scene);
      g.setState('playing', { mode: g.mode });
      g.ui.toast(`${active.name}'s turn`, 'info');
    }
  }

  // ---- during play ----------------------------------------------------------

  /** Watching someone else: mirror their latest snapshot. */
  spectate(dt) {
    this.game.session.time += dt;
    this.remote?.update(dt);
  }

  /** My turn: send a snapshot every SNAP_INTERVAL. */
  afterMyFrame(dt) {
    this.snapTimer -= dt;
    if (this.snapTimer > 0 || !this.game.round) return;
    this.snapTimer = SNAP_INTERVAL;
    this.net.send('snap', { d: capture(this.game.scene, this.game.round, this.game.session) });
  }

  /** My sounds and messages, so the watchers hear and see them too. */
  relayFx(sfx, toasts) {
    if (sfx.length || toasts.length) this.net.send('fx', { d: { sfx, toasts } });
  }

  _onFx(d) {
    if (this.myTurn || !d || typeof d !== 'object') return;
    const list = (v) => (Array.isArray(v) ? v : []);
    list(d.sfx).slice(0, 12).forEach((n) => { if (typeof n === 'string') this.game.audio.play(n); });
    list(d.toasts).slice(0, 4).forEach((t) => {
      if (t && typeof t.text === 'string') this.game.ui.toast(t.text.slice(0, 60), String(t.type)); // shown as plain text
    });
  }

  /**
   * My level ended (cleared incl. timbang, a mistake, or my turn clock ran
   * out): tell the server right away, so it counts before the server's own
   * clock does. The next turn starts after a short pause (see _onRoom).
   */
  endTurn(cleared) {
    this.endedMine = true;
    this.net.send('turnEnd', { cleared, score: this.game.session.score });
  }

  /**
   * Every frame on my turn: count down, tick in the last 10 s, and stop the
   * round when the turn clock runs out (same as a slip-up).
   */
  checkClock(round) {
    if (!round || this.timedOut || ['done', 'failed'].includes(round.phase)) return;
    const left = this.turnLeft;
    const sec = Math.ceil(left);
    if (sec <= 10 && sec > 0 && sec !== this._lastTick) {
      this._lastTick = sec;
      this.game.audio.play('tick');
    }
    if (left <= 0) {
      this.timedOut = true;
      this.game.audio.play('timeUp');
      round._fail("Time's up!");
    }
  }

  /** HUD data while watching: from the active player's latest snapshot. */
  hudData() {
    const s = this.remote?.snap;
    const active = this.activePlayer;
    const level = LEVELS.find((l) => l.id === s?.lv) ?? LEVELS[Math.min(active?.level ?? 0, LEVELS.length - 1)];
    return {
      level,
      tossIndex: s?.ti ?? 0,
      phase: s?.ph ?? 'scatter',
      score: s?.sc ?? active?.score ?? 0,
      time: this.turnLeft,
      prompt: { keys: [], text: `Watching ${active?.name ?? '…'} play`, tip: s?.pr || '' },
    };
  }
}
