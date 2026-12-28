import { MODES } from '../gameplay/modes.js';
import { LEVELS } from '../gameplay/levels.js';
import { ICON } from './icons.js';
import { EMOTES } from './emotes.js';
import { SKINS, RARITY, GACHA, skinById, gachaChance } from '../gameplay/skins.js';

/**
 * DOM-based UI overlay. Each screen is a function returning an HTML string;
 * buttons use data-action attributes handled in one click listener.
 */
export class UIManager {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.shownScore = 0;   // HUD score animates toward the real score
    this.lastScore = 0;
    this.lastPrompt = '';
    this.skinSel = null;   // skin picked on the Skins screen (previewed on the hand)
    this.gacha = null;     // Lucky Draw in progress: { phase: 'shake' | 'reveal', result }

    // Emote bubbles live outside the screens, so a screen redraw (lobby
    // updates, turn changes) doesn't wipe them: mine bottom-left, others top-right
    this.emoteLayer = document.createElement('div');
    this.emoteLayer.id = 'emote-layer';
    this.emoteLayer.innerHTML = '<div class="emote-col theirs"></div><div class="emote-col mine"></div>';
    document.body.appendChild(this.emoteLayer);

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      btn.blur(); // so Space (toss) can't re-press a focused button
      game.audio.play('click');
      this.handleAction(btn.dataset.action, btn.dataset);
    });

    // soft tick when hovering menu buttons, like most game menus
    root.addEventListener('pointerover', (e) => {
      const btn = e.target.closest('button:not([disabled])');
      if (btn && btn !== this._hovered) game.audio.play('hover');
      this._hovered = btn;
    });

    // On-screen GRAB / TOSS / FLIP (phones): pressed while the finger is down
    root.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-touch]');
      if (!b) return;
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      b.classList.add('held');
      game.input.press(b.dataset.touch, true);
    });
    const release = (e) => {
      const b = e.target.closest?.('[data-touch]');
      if (!b || !b.classList.contains('held')) return;
      b.classList.remove('held');
      game.input.press(b.dataset.touch, false);
    };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);

    root.addEventListener('change', (e) => {
      const key = e.target.dataset?.setting;
      if (!key) return;
      game.saveSettings({ [key]: Number(e.target.value) });
      if (key === 'volume') game.audio.play('catch'); // preview the new level
    });
    root.addEventListener('input', (e) => {
      const key = e.target.dataset?.setting;
      const out = key && this.root.querySelector(`[data-out="${key}"]`);
      if (out) out.textContent = fmtSetting(key, e.target.value);
    });

    // Title screen: any click / tap / key opens the main menu
    const leaveTitle = () => {
      if (game.state !== 'title') return;
      game.audio.play('click');
      game.setState('menu', { fromTitle: true });
    };
    window.addEventListener('pointerdown', leaveTitle);

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (game.state === 'title') { leaveTitle(); return; }
      if (e.target.closest?.('input')) {
        // Enter in the name / code boxes = the obvious button
        if (e.key === 'Enter') this.root.querySelector(e.target.dataset.enter ?? '')?.click();
        return;
      }
      // Online: 1-4 send an emote
      const emote = EMOTES[Number(e.key) - 1];
      if (emote && game.online?.room && ['playing', 'lobby', 'onlineResult'].includes(game.state)) {
        game.online.sendEmote(emote.id);
        return;
      }
      const inGame = ['playing', 'paused', 'result'].includes(game.state);
      if (e.key.toLowerCase() === 'r' && inGame) {
        game.audio.play('click');
        game.restart();
        return;
      }
      if (e.key !== 'Escape') return;
      // Esc = back on the menu screens
      const back = { menu: 'title', skins: 'menu', modeSelect: 'menu', levelSelect: 'modeSelect', options: 'menu', info: 'menu', howTo: 'menu', online: 'modeSelect' };
      if (back[game.state]) { game.audio.play('click'); game.setState(back[game.state]); return; }
      if (game.state === 'playing') game.setState('paused');
      else if (game.state === 'paused') game.setState('playing', { mode: game.mode });
    });
  }

  /** A player's emote pops up in a speech bubble (theirs top-right, mine bottom-left). */
  showEmote(emote, name, mine) {
    const col = this.emoteLayer.querySelector(mine ? '.mine' : '.theirs');
    // one bubble per player: a new emote replaces their last one
    col.querySelector(`[data-who="${CSS.escape(name)}"]`)?.remove();
    const el = document.createElement('div');
    el.className = `emote-bubble ${mine ? 'mine' : 'theirs'}`;
    el.dataset.who = name;
    el.innerHTML = `
      <div class="emote-face">${emote.face}</div>
      <div class="emote-words">
        ${mine ? '' : `<span class="emote-name">${esc(name)}</span>`}
        <span class="emote-text">${esc(emote.text)}</span>
      </div>`;
    col.appendChild(el);
    while (col.children.length > 3) col.firstElementChild.remove();
    setTimeout(() => el.classList.add('out'), 2400);
    setTimeout(() => el.remove(), 2800);
  }

  /** Grey out the emote button while it can't be used again yet. */
  emoteCooldown(seconds) {
    const dock = this.root.querySelector('.emote-dock');
    if (!dock) return;
    dock.classList.add('cooling');
    clearTimeout(this._emoteCool);
    this._emoteCool = setTimeout(() => this.root.querySelector('.emote-dock')?.classList.remove('cooling'), seconds * 1000);
  }

  /** Lucky Draw: the ketupat shakes for a moment, then opens to show what came out. */
  _gachaDraw() {
    const g = this.game;
    if (this.gacha) return;
    const result = g.wallet.draw();
    if (!result) return this.toast('Not enough tokens', 'bad');
    // Rarer = longer suspense (and a glowing ketupat that hints at it)
    const tier = result.skin?.rarity ?? 'none';
    const wait = { legend: 2600, epic: 1900 }[tier] ?? 1300;
    this.gacha = { phase: 'shake', result, tier };
    this.refresh();
    for (let ms = 0; ms < wait - 200; ms += tier === 'legend' ? 180 : 250) setTimeout(() => g.audio.play('flip'), ms);
    if (tier === 'epic' || tier === 'legend') setTimeout(() => g.audio.play('gachaRiser'), wait - 950);
    setTimeout(() => {
      if (!this.gacha) return;
      this.gacha.phase = 'reveal';
      if (result.skin) {
        this.skinSel = result.skin.id;
        g.scene.hand.applySkin(result.skin);
      }
      g.audio.play(tier === 'legend' ? 'gachaLegend' : tier === 'epic' ? 'gachaEpic'
        : result.kind === 'new' ? 'perfect' : result.kind === 'dupe' ? 'success' : 'timbangCatch');
      this.refresh();
    }, wait);
  }

  /** Re-draw the current screen (online lobby / errors change while it's open). */
  refresh() {
    if (this.game.state === 'playing') return; // the HUD updates itself every frame
    const active = document.activeElement;
    const typing = active?.matches?.('input') ? { sel: active.dataset.field, val: active.value } : null;
    this.show(this.game.state, this._payload);
    if (typing) {
      const el = this.root.querySelector(`[data-field="${typing.sel}"]`);
      if (el) { el.value = typing.val; el.focus(); }
    }
  }

  show(state, payload) {
    if (state === 'skins' && this._lastState !== 'skins') { this.skinSel = null; this.gacha = null; }
    this._lastState = state;
    this._payload = payload;
    if (state !== 'playing' && state !== 'paused') { // tutorial messages still waiting: drop them
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
      this._toastQueue = [];
    }
    const screen = SCREENS[state];
    this.root.className = `state-${state}`;
    this.root.innerHTML = screen ? screen(payload, this.game) : '';
    this.root.querySelectorAll('.panel').forEach(splitPanel);
    if (state === 'playing') {
      this.lastPrompt = '';
      this.shownScore = this.lastScore = this.game.session?.score ?? 0;
      this.updateHud(this.game, 0);
    }
    if (state === 'result') this._animateResult(payload);
    // Fresh from the title: the menu fades in once the camera has reached the
    // mat, and its buttons ignore clicks until then (so the click that left
    // the title can't land on one)
    const arrive = state === 'menu' && payload?.fromTitle && this.root.querySelector('.menu-screen');
    if (arrive) {
      this._payload = { ...payload, fromTitle: false }; // a later refresh shows the menu at once
      arrive.classList.add('arrive');
      setTimeout(() => arrive.classList.add('ready'), 1300);
    }
  }

  handleAction(action, data) {
    const g = this.game;
    switch (action) {
      case 'goto':   return g.setState(data.target);
      case 'start':  return g.startMode(data.mode, Number(data.level ?? 0));
      case 'resetProgress':
        if (confirm('Reset all progress and best scores?')) { g.resetProgress(); g.setState('options'); }
        return;
      case 'resume': return g.setState('playing', { mode: g.mode });
      case 'replay':
      case 'restart': return g.restart();
      case 'pause':   return g.setState('paused');
      case 'next':   return g.nextLevel();

      // online
      case 'goOnline':   return g.goOnline();
      case 'createRoom': return g.online.create(this._field('name'));
      case 'joinRoom':   return g.online.join(this._field('code'), this._field('name'));
      case 'startMatch': return g.online.start();
      case 'setMatch':   return g.online.setMatchMinutes(data.min);
      case 'leaveRoom':  return g.online?.leave();
      // skins
      case 'selectSkin':
        this.skinSel = data.skin;
        g.scene.hand.applySkin(skinById(data.skin)); // try it on
        return this.refresh();
      case 'equipSkin':
        if (g.wallet.equip(data.skin)) { g.audio.play('star'); this.toast('Equipped!', 'good'); }
        return this.refresh();
      case 'buySkin':
        if (g.wallet.buy(data.skin)) {
          g.wallet.equip(data.skin);
          g.audio.play('perfect');
          this.toast(`${skinById(data.skin).name} is yours!`, 'good');
        }
        return this.refresh();
      case 'gachaDraw': return this._gachaDraw();
      case 'gachaClose':
        this.gacha = null;
        return this.refresh();
      case 'emoteMenu':  return this.root.querySelector('.emote-dock')?.classList.toggle('open');
      case 'emote':
        this.root.querySelector('.emote-dock')?.classList.remove('open');
        return g.online?.sendEmote(data.emote);
      case 'copyCode':
        if (!navigator.clipboard) return this.toast(`Room code: ${g.online?.room?.code}`, 'info');
        navigator.clipboard.writeText(g.online?.room?.code ?? '');
        return this.toast('Room code copied', 'info');
    }
  }

  _field(name) {
    return this.root.querySelector(`[data-field="${name}"]`)?.value ?? '';
  }

  // ---- in-game HUD --------------------------------------------------------

  updateHud(game, dt = 1 / 60) {
    const h = game.hudData();
    if (!h) return;
    const session = { time: h.time, score: h.score };
    const round = { level: h.level, tossIndex: h.tossIndex, phase: h.phase, prompt: h.prompt };
    const $ = (id) => this.root.querySelector('#' + id);
    const set = (id, text) => {
      const el = $(id);
      if (el && el.textContent !== text) el.textContent = text;
    };

    // Timer: counts down in Time Attack (and turns red near the end)
    const t = Math.max(0, session.time);
    const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
    const counting = !!game.mode?.timeLimit || !!game.online;
    set('hud-timer', clock(counting ? Math.ceil(t) : t));
    $('hud-time')?.classList.toggle('urgent', counting && t <= 10);
    if (game.online) {
      const m = game.online.matchLeft;
      set('hud-match-timer', clock(Math.ceil(m)));
      $('hud-match')?.classList.toggle('urgent', m <= 60);
    }

    // Online: everyone's progress, whose turn it is
    const list = $('hud-players');
    if (list && game.online?.room) {
      const room = game.online.room;
      const k = JSON.stringify([room.turnId, room.players]);
      if (list.dataset.key !== k) {
        list.dataset.key = k;
        list.innerHTML = playerRows(room, game.online.myId, true);
      }
    }

    // Score rolls up, with a "+N" popup when points are earned
    if (session.score !== this.lastScore) {
      const gain = session.score - this.lastScore;
      if (gain > 0) this._scorePopup(`+${gain}`);
      this.lastScore = session.score;
      const box = $('hud-score-box');
      if (box) {
        box.classList.remove('bump');
        void box.offsetWidth; // restart the bump animation
        box.classList.add('bump');
      }
    }
    this.shownScore += (session.score - this.shownScore) * Math.min(1, dt * 10);
    if (Math.abs(session.score - this.shownScore) < 0.5) this.shownScore = session.score;
    set('hud-score', String(Math.round(this.shownScore)));

    // Level card: name + one pip per toss, then the timbang pip
    set('hud-level', round.level.name);
    const pips = $('hud-pips');
    if (pips) {
      const timbang = round.phase.startsWith('timbang') || round.phase === 'done';
      const k = `${round.level.id}-${round.tossIndex}-${timbang}`;
      if (pips.dataset.key !== k) {
        pips.dataset.key = k;
        pips.innerHTML = round.level.picks.map((n, i) => {
          const cls = i < round.tossIndex || timbang ? 'done' : i === round.tossIndex ? 'now' : '';
          return `<span class="pip ${cls}" title="Toss ${i + 1}: pick up ${n}">${n}</span>`;
        }).join('') + `<span class="pip timbang ${timbang ? 'now' : ''}" title="Timbang">T</span>`;
      }
    }

    // Action prompt with key caps
    const p = this._forDevice(round.prompt);
    const key = JSON.stringify(p);
    if (key !== this.lastPrompt) {
      this.lastPrompt = key;
      const el = $('prompt');
      if (el) {
        el.innerHTML = p ? `
          <div class="prompt-main">${p.keys.map(game.input.isTouch ? touchCap : keycap).join('')}<span>${esc(p.text)}</span></div>
          ${p.tip ? `<div class="prompt-tip">${esc(p.tip)}</div>` : ''}` : '';
        el.classList.toggle('hidden', !p);
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
      }
    }

    // Tutorial coach: what this step teaches
    const coach = $('coach');
    if (coach && game.tutorial) {
      // A finished step: the card steps aside for the "Nice!", then shows the next step
      const tut = game.tutorial;
      if (tut.shown !== tut.step) {
        coach.classList.add('wait');
        if (!this._toastBusy()) tut.shown = tut.step;
      }
      if (tut.shown === tut.step) coach.classList.remove('wait');
      const v = tut.view(game.input.isTouch);
      const k = `${v.index}-${v.text}`;
      if (coach.dataset.key !== k) {
        coach.dataset.key = k;
        coach.innerHTML = `
          <div class="coach-head">${ICON.learn}<span>Step ${v.index + 1} of ${v.total}</span></div>
          <div class="coach-dots">${Array.from({ length: v.total }, (_, i) =>
            `<i class="${i < v.index ? 'done' : i === v.index ? 'now' : ''}"></i>`).join('')}</div>
          <h3>${esc(v.title)}</h3>
          <p>${this._keysIn(v.text)}</p>
          ${v.tip ? `<p class="coach-tip">${this._keysIn(v.tip)}</p>` : ''}`;
        coach.classList.remove('pop');
        void coach.offsetWidth;
        coach.classList.add('pop');
      }
    }

    // Throw-power meter while Space is held
    const meter = $('charge');
    if (meter) {
      const c = game.input.charge;
      const show = c > 0 && ['scatter', 'ready', 'timbangReady'].includes(round.phase);
      meter.classList.toggle('show', show);
      meter.querySelector('.charge-fill').style.width = `${Math.round(c * 100)}%`;
    }
  }

  _scorePopup(text) {
    const box = this.root.querySelector('#hud-score-box');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'score-pop';
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  /** On phones, say "GRAB / TOSS / FLIP" where the text mentions W / Space / E. */
  _touchText(text) {
    if (!this.game.input.isTouch || !text) return text;
    return text.replace(/\b(W|E|Space)\b/g, (k) => ({ W: 'GRAB', E: 'FLIP', Space: 'TOSS' }[k]));
  }

  /** Tutorial text: escaped, with {W} / {Space} / {E} drawn as key caps (or touch buttons). */
  _keysIn(text) {
    const cap = this.game.input.isTouch ? touchCap : keycap;
    return esc(text).replace(/\{(W|E|Space)\}/g, (_, k) => cap(k));
  }

  _forDevice(p) {
    return p && { ...p, text: this._touchText(p.text), tip: this._touchText(p.tip) };
  }

  /** Big floating feedback, e.g. "Caught!" or "The ibu fell!" */
  toast(text, type = 'info') {
    // Tutorial: one message at a time, each in turn, never several at once
    if (this.game.tutorial) {
      text = this._touchText(text);
      this._toastQueue = (this._toastQueue ?? []).filter((q) => q.text !== text);
      this._toastQueue.push({ text, type });
      if (this._toastQueue.length > 3) this._toastQueue.shift();
      if (!this._toastTimer) this._nextToast();
      return;
    }
    this._showToast(text, type);
  }

  /** Is a tutorial message showing, or waiting its turn? */
  _toastBusy() {
    return !!this._toastTimer || !!this._toastQueue?.length;
  }

  _nextToast() {
    const next = this._toastQueue?.shift();
    if (!next) { this._toastTimer = null; return; }
    this.root.querySelectorAll('.toast-stack .toast').forEach((t) => t.remove());
    this._showToast(next.text, next.type);
    this._toastTimer = setTimeout(() => this._nextToast(), 1100);
  }

  _showToast(text, type) {
    // Toasts that arrive together stack in one column instead of overlapping
    let stack = this.root.querySelector('.toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      this.root.appendChild(stack);
    }
    text = this._touchText(text);
    // the same words again: restart that toast rather than showing it twice
    [...stack.children].filter((t) => t.textContent === text).forEach((t) => t.remove());
    while (stack.children.length >= 3) stack.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = `toast toast-${['good', 'bad', 'info'].includes(type) ? type : 'info'}`;
    el.textContent = text;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }

  // ---- result screen ------------------------------------------------------

  /** Stars pop in one by one with a chime, then the score counts up. */
  _animateResult({ stars = 0, score = 0 }) {
    this.root.querySelectorAll('.result-stars .star').forEach((el, i) => {
      if (i >= stars) return;
      setTimeout(() => {
        if (!el.isConnected) return;
        el.classList.add('on');
        this.game.audio.play('star');
      }, 450 + i * 380);
    });
    const out = this.root.querySelector('#result-score');
    if (!out) return;
    const start = performance.now();
    const dur = 900;
    const step = (now) => {
      if (!out.isConnected) return;
      const k = Math.min(1, (now - start) / dur);
      out.textContent = String(Math.round(score * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

// ---- helpers --------------------------------------------------------------

const keycap = (k) => `<kbd class="cap ${k.length > 1 ? 'wide' : ''}">${esc(k)}</kbd>`;

// On phones the prompt names the on-screen button instead of the key
const TOUCH_NAME = { W: 'Grab', Space: 'Toss', E: 'Flip' };
const touchCap = (k) => `<kbd class="cap wide touch">${esc(TOUCH_NAME[k] ?? k)}</kbd>`;

const starRow = (n, cls = '') =>
  `<div class="star-row ${cls}">${[0, 1, 2].map((i) => `<span class="star ${i < n ? 'on' : ''}">${ICON.star}</span>`).join('')}</div>`;

function fmtSetting(key, v) {
  return key === 'volume' || key === 'music' ? `${Math.round(v * 100)}%` : `${Number(v).toFixed(1)}×`;
}

/**
 * Wrap a panel's content in a scrollable body and move its closing
 * "Back" / "Main Menu" button into a footer that never scrolls, so the
 * button is always reachable and never covers the text.
 */
function splitPanel(panel) {
  const last = panel.lastElementChild;
  const back = last && last.matches('button.secondary') ? last : null;
  const body = document.createElement('div');
  body.className = 'panel-body';
  [...panel.childNodes].filter((n) => n !== back).forEach((n) => body.appendChild(n));
  panel.prepend(body);
  if (back) {
    const footer = document.createElement('div');
    footer.className = 'panel-footer';
    footer.appendChild(back);
    panel.appendChild(footer);
  }
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** One row per player: name, level progress, score; the current turn highlighted. */
function playerRows(room, myId, compact = false) {
  const lv = room.levelCount ?? LEVELS.length;
  return room.players.map((p) => {
    const turn = room.turnId === p.id;
    const levelName = p.level >= lv ? 'Finished!' : LEVELS[p.level]?.name ?? '';
    const bar = Array.from({ length: lv }, (_, i) => `<i class="${i < p.level ? 'on' : ''}"></i>`).join('');
    return `
      <div class="player-row ${turn ? 'turn' : ''} ${p.id === myId ? 'me' : ''}">
        <span class="player-name">${turn ? ICON.play : ''}${esc(p.name)}${p.id === myId ? ' <small>(you)</small>' : ''}${room.hostId === p.id && !compact ? ` <small class="host">${ICON.crown} host</small>` : ''}</span>
        ${room.started || compact ? `<span class="player-level">${levelName}</span><span class="player-bar">${bar}</span>` : ''}
        <span class="player-score">${p.score}</span>
      </div>`;
  }).join('');
}

/** Online: the emote button with its picker (keys 1-4 work too). */
const emoteDock = () => `
  <div class="emote-dock">
    <div class="emote-picker">
      ${EMOTES.map((e, i) => `
        <button class="emote-choice" data-action="emote" data-emote="${e.id}" title="${esc(e.text)} (${i + 1})">
          ${e.face}<span>${esc(e.text)}</span><kbd class="cap">${i + 1}</kbd>
        </button>`).join('')}
    </div>
    <button class="emote-toggle" data-action="emoteMenu" title="Emotes (1-4)">${EMOTES[0].face}</button>
  </div>`;

/** "+25 tokens" line on result screens. */
const tokenGain = (n, note = '') => (n ? `
  <p class="token-gain">${ICON.coin} +${n} tokens${note ? ` <small>${esc(note)}</small>` : ''}</p>` : '');

/** A skin's colours as a round swatch for its card. */
const swatch = (skin) => {
  const c = skin.swatch;
  const stops = c.map((col, i) => `${col} ${Math.round((i / c.length) * 100)}% ${Math.round(((i + 1) / c.length) * 100)}%`).join(', ');
  return `<span class="skin-swatch" style="background: conic-gradient(${stops})"></span>`;
};

/** Skins screen: the button under the selected skin (equip / buy / how to get it). */
function skinAction(skin, game) {
  const w = game.wallet;
  if (w.equipped === skin.id) return `<button disabled>${ICON.hand} Equipped</button>`;
  if (w.owns(skin.id)) return `<button class="big" data-action="equipSkin" data-skin="${skin.id}">${ICON.hand} Equip</button>`;
  if (skin.rarity === 'normal') return '<p class="center muted">Win it in the Lucky Draw below.</p>';
  const short = skin.price - w.tokens;
  return `<button class="big" data-action="buySkin" data-skin="${skin.id}" ${short > 0 ? 'disabled' : ''}>
      Buy ${ICON.coin} ${skin.price}</button>
    <p class="center muted">${short > 0 ? `You need ${short} more tokens, or try` : 'Or try'} your luck in the Lucky Draw (${pct(gachaChance(skin.rarity))}).</p>`;
}

const pct = (x) => `${Math.round(x * 1000) / 10}%`;

/** Lucky Draw overlay: shaking ketupat, then what came out (Epic / Legend get their own show). */
function gachaOverlay(ui) {
  const gs = ui.gacha;
  if (!gs) return '';
  if (gs.phase === 'shake') {
    return `<div class="gacha-overlay teaser-${gs.tier}"><div class="gacha-ketupat shaking">${ICON.ketupat}</div><p class="gacha-wait">Opening…</p></div>`;
  }
  const r = gs.result;
  const s = r.skin;
  const tier = gs.tier;
  const special = tier === 'epic' || tier === 'legend';
  const title = r.kind === 'new' ? 'New skin!' : r.kind === 'dupe' ? 'Already yours' : 'Empty this time';
  const rnd = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
  // Epic: a burst of violet sparkles. Legend: gold sparkles plus a rain of coins.
  const sparkles = special ? Array.from({ length: tier === 'legend' ? 34 : 26 }, (_, i) =>
    `<i class="spark" style="--a:${(i * 360) / (tier === 'legend' ? 34 : 26) + Math.random() * 8}deg; --d:${rnd(28, 48)}vmin; --t:${rnd(0, 0.25)}s; --s:${rnd(0.6, 1.4)}">${ICON.sparkle}</i>`).join('') : '';
  const coins = tier === 'legend' ? Array.from({ length: 28 }, () =>
    `<i class="coin-drop" style="--x:${rnd(0, 100)}vw; --t:${rnd(0.1, 1.6)}s; --dur:${rnd(1.6, 2.8)}s; --r:${rnd(-540, 540)}deg">${ICON.coin}</i>`).join('') : '';
  return `
    <div class="gacha-overlay reveal tier-${tier}">
      ${special ? '<div class="gacha-flash"></div><div class="gacha-rays"></div><div class="gacha-rays two"></div>' : ''}
      <div class="gacha-fx">${sparkles}${coins}</div>
      <div class="gacha-card ${r.kind} ${special ? `card-${tier}` : ''}" style="--rar: ${s ? RARITY[s.rarity].color : '#8a5a32'}">
        <div class="gacha-burst"></div>
        ${tier === 'legend' ? '<div class="gacha-shine"></div>' : ''}
        ${special ? `<div class="gacha-tier-banner">${tier === 'legend' ? `${ICON.crown} LEGEND ${ICON.crown}` : `${ICON.sparkle} EPIC ${ICON.sparkle}`}</div>` : ''}
        <h3>${title}</h3>
        ${s ? `${swatch(s)}<strong>${esc(s.name)}</strong><span class="rarity-tag" style="--rar: ${RARITY[s.rarity].color}">${RARITY[s.rarity].name}</span>`
          : `<div class="gacha-ketupat open">${ICON.ketupat}</div>`}
        ${r.refund ? `<p>${ICON.coin} +${r.refund} tokens back</p>` : ''}
        <div class="gacha-buttons">
          ${r.kind === 'new' ? `<button class="big" data-action="equipSkin" data-skin="${s.id}">${ICON.hand} Equip</button>` : ''}
          <button data-action="gachaClose">OK</button>
        </div>
      </div>
    </div>`;
}

const backBtn = (target) =>
  `<button class="secondary" data-action="goto" data-target="${target}">${ICON.back} Back</button>`;

// Static hosting (GitHub Pages) has no game server: no Online mode there
const NO_ONLINE = !!import.meta.env?.VITE_NO_ONLINE;

const MODE_ICON = { tutorial: ICON.learn, classic: ICON.stones, timeAttack: ICON.clock, endless: ICON.infinity, online: ICON.globe };

// ---- screens --------------------------------------------------------------

const SCREENS = {
  // Title: just the tour of the traditional games, and a quiet hint
  title: () => `
    <div class="title-screen">
      <p class="title-hint">${'ontouchstart' in window ? 'Tap' : 'Press'} anywhere to start</p>
    </div>`,

  menu: (_, game) => `
    <div class="menu-screen">
      <div class="logo">
        <div class="logo-stones">${'<i></i>'.repeat(5)}</div>
        <h1>Batu<br>Seremban</h1>
        <p class="tagline">The traditional Malaysian stone game</p>
      </div>
      <nav class="menu-buttons">
        <button class="big" data-action="goto" data-target="modeSelect">${ICON.play} Play</button>
        <button class="${game.progress.tutorialDone ? '' : 'tutorial-new'}" data-action="start" data-mode="tutorial">
          ${ICON.learn} Tutorial${game.progress.tutorialDone ? '' : '<em class="badge">New? Start here</em>'}
        </button>
        <button data-action="goto" data-target="skins">${ICON.hand} Skins <em class="badge coin-badge">${ICON.coin} ${game.wallet.tokens}</em></button>
        <button data-action="goto" data-target="howTo">${ICON.book} How to Play</button>
        <button data-action="goto" data-target="options">${ICON.gear} Settings</button>
        <button data-action="goto" data-target="info">${ICON.info} About the Game</button>
      </nav>
      <footer class="credit">BITE2523 Webgame Development · Group S1G1</footer>
    </div>`,

  modeSelect: (_, game) => `
    <div class="panel wide">
      <h2 class="panel-title">Choose a Mode</h2>
      <div class="mode-grid">
      ${Object.values(MODES).filter((m) => !m.tutorial && !(m.online && NO_ONLINE)).map((m) => {
        const classic = m.id === 'classic';
        const attrs = classic ? 'data-action="goto" data-target="levelSelect"'
          : m.online ? 'data-action="goOnline"'
          : `data-action="start" data-mode="${m.id}"`;
        const best = classic
          ? `${LEVELS.reduce((a, l) => a + game.starsFor(`classic-${l.id}`), 0)} / ${LEVELS.length * 3} ${ICON.star}`
          : m.online ? '2–4 players'
          : `Best: ${game.bestFor(m.id)}`;
        return `
        <button class="mode-card" ${attrs}>
          <span class="mode-icon">${MODE_ICON[m.id]}</span>
          <strong>${m.name}</strong>
          <span class="mode-desc">${m.description}</span>
          <em class="mode-best">${best}</em>
        </button>`;
      }).join('')}
      </div>
      ${backBtn('menu')}
    </div>`,

  levelSelect: (_, game) => `
    <div class="panel wide">
      <h2 class="panel-title">Classic · Choose a Level</h2>
      <div class="level-grid">
        ${LEVELS.map((l, i) => {
          const locked = i >= game.progress.unlocked;
          const best = game.bestFor(`classic-${l.id}`);
          return `
          <button class="level-card ${locked ? 'locked' : ''}" ${locked ? 'disabled' : ''}
            data-action="start" data-mode="classic" data-level="${i}">
            <span class="level-num">${locked ? ICON.lock : l.id}</span>
            <strong>${l.name}</strong>
            <span class="level-sub">${locked ? 'Clear the previous level' : `Pick up ${l.picks.join(' + ')}`}</span>
            ${locked ? '' : starRow(game.starsFor(`classic-${l.id}`), 'small')}
            ${!locked && best ? `<em>Best: ${best}</em>` : ''}
          </button>`;
        }).join('')}
      </div>
      ${backBtn('modeSelect')}
    </div>`,

  skins: (_, game) => {
    const w = game.wallet;
    const sel = skinById(game.ui.skinSel ?? w.equipped);
    const rar = RARITY[sel.rarity];
    return `
    <div class="panel skins-panel">
      <h2 class="panel-title">Hand Skins</h2>
      <div class="token-row">
        <span class="token-chip">${ICON.coin} <b>${w.tokens}</b> tokens</span>
        <small class="muted">Win levels &amp; matches to earn more</small>
      </div>
      <div class="skin-grid">
        ${SKINS.map((s) => `
          <button class="skin-card ${s.id === sel.id ? 'selected' : ''} ${w.owns(s.id) ? 'owned' : 'locked'}"
            style="--rar: ${RARITY[s.rarity].color}" data-action="selectSkin" data-skin="${s.id}" title="${esc(s.name)}">
            ${swatch(s)}
            <span class="skin-name">${esc(s.name)}</span>
            <span class="skin-tag">${w.equipped === s.id ? `${ICON.check} On`
              : w.owns(s.id) ? 'Owned'
              : s.price ? `${ICON.coin}${s.price}` : 'Draw'}</span>
          </button>`).join('')}
      </div>
      <div class="skin-detail" style="--rar: ${rar.color}">
        <div class="skin-detail-head"><strong>${esc(sel.name)}</strong><span class="rarity-tag">${rar.name}</span></div>
        <p>${esc(sel.desc)}</p>
        ${skinAction(sel, game)}
      </div>
      <div class="gacha-box">
        <div class="gacha-icon">${ICON.ketupat}</div>
        <div class="gacha-info">
          <h3>Lucky Draw</h3>
          <p class="gacha-odds">
            <span style="--rar:${RARITY.normal.color}">${pct(gachaChance('normal'))} Normal</span>
            <span style="--rar:${RARITY.epic.color}">${pct(gachaChance('epic'))} Epic</span>
            <span style="--rar:${RARITY.legend.color}">${pct(gachaChance('legend'))} Legend</span>
            <span style="--rar:#8a5a32">${pct(1 - GACHA.chance)} +${GACHA.consolation} tokens</span>
          </p>
          <small class="muted">Duplicate: tokens back (${GACHA.dupeRefund.normal} / ${GACHA.dupeRefund.epic} / ${GACHA.dupeRefund.legend}) · A skin guaranteed within ${w.pityLeft + 1} draw${w.pityLeft ? 's' : ''}</small>
        </div>
        <button class="big" data-action="gachaDraw" ${w.tokens < GACHA.cost || game.ui.gacha ? 'disabled' : ''}>Draw ${ICON.coin} ${GACHA.cost}</button>
      </div>
      ${backBtn('menu')}
    </div>
    ${gachaOverlay(game.ui)}`;
  },

  options: (_, game) => `
    <div class="panel">
      <h2 class="panel-title">Settings</h2>
      <label class="setting">
        <span>Sound effects <output data-out="volume">${fmtSetting('volume', game.settings.volume)}</output></span>
        <input type="range" min="0" max="1" step="0.1" value="${game.settings.volume}" data-setting="volume" />
      </label>
      <label class="setting">
        <span>Music <output data-out="music">${fmtSetting('music', game.settings.music)}</output></span>
        <input type="range" min="0" max="1" step="0.1" value="${game.settings.music}" data-setting="music" />
      </label>
      <button class="danger" data-action="resetProgress">Reset progress &amp; best scores</button>
      ${backBtn('menu')}
    </div>`,

  howTo: () => `
    <div class="panel wide howto">
      <h2 class="panel-title">How to Play</h2>
      <table class="keys">
        <tr><th>Action</th><th>Trackpad + keyboard</th><th>Mouse</th></tr>
        <tr><td>Move hand</td><td>Move your finger on the trackpad</td><td>Move the mouse</td></tr>
        <tr><td>Grab / catch</td><td>${keycap('W')} or tap</td><td>Left click</td></tr>
        <tr><td>Toss</td><td>Hold &amp; release ${keycap('Space')}</td><td>Hold &amp; release ${keycap('Space')}</td></tr>
        <tr><td>Flip hand</td><td>${keycap('E')}</td><td>Right click</td></tr>
        <tr><td>Pause</td><td colspan="2">${keycap('Esc')}</td></tr>
        <tr><td>Restart</td><td colspan="2">${keycap('R')} or the ${ICON.restart} button at the top right</td></tr>
      </table>
      <ol class="steps">
        <li><b>Scatter.</b> All five stones start in your fist. Hold &amp; release ${keycap('Space')} to scatter them:
          a soft throw keeps them bunched together, a strong throw spreads them wide (but they may leave the mat,
          and you'll have to scatter again). Where your hand is when you throw also decides where they go.</li>
        <li><b>Choose the mother stone (ibu).</b> Move your hand over any stone (it lights up) and press ${keycap('W')}.
          It turns red.</li>
        <li><b>Toss.</b> Hold ${keycap('Space')} and release. The longer you hold, the higher it flies
          (more time to pick up). <b>Small</b> stones are lighter and fly higher than big ones,
          so choose your ibu wisely!</li>
        <li><b>Pick up &amp; catch.</b> Stones fall at real speed (gravity 10 m/s²), so be quick:
          <b>hold ${keycap('W')}</b>, sweep your hand over the stones to scoop them up, then bring your hand
          back under the red stone. It's caught automatically when it reaches your hand (the ring turns green).</li>
        <li>Repeat until every stone is picked up. Buah Satu: 1 stone per toss, Buah Dua: 2, and so on.</li>
        <li><b>Timbang.</b> Hold &amp; release ${keycap('Space')} to toss all the stones, then press ${keycap('E')}
          right away to flip your hand. Each stone flies to a different height and falls in turn;
          follow the rings on the mat. Every stone left on the back of your hand scores points.</li>
      </ol>
      <div class="callout">
        <b>You lose if</b> the red stone hits the mat, you pick up fewer stones than needed, or you
        <b>touch another stone</b>: a stone touching the one you pick up may not be left on the mat.
        So Buah Satu needs a wide scatter, and Buah Empat needs a tight one.
      </div>
      <div class="callout gold">
        <b>Stars:</b> <span class="stars-inline">${ICON.star}</span> clear the level · <span class="stars-inline">${ICON.star.repeat(2)}</span> keep 3+ stones in timbang · <span class="stars-inline">${ICON.star.repeat(3)}</span> a perfect 5/5 timbang
      </div>
      <button class="big" data-action="start" data-mode="tutorial">${ICON.learn} Try the Tutorial</button>
      ${backBtn('menu')}
    </div>`,

  info: () => `
    <div class="panel wide info">
      <h2 class="panel-title">About Batu Seremban</h2>
      <p>Batu Seremban is a traditional Malay game played with five small stones.
      It was played on the veranda or wooden floor of kampung houses, often by girls,
      using river pebbles, rubber seeds or little cloth pouches filled with sand or rice.</p>
      <h3>How it's played</h3>
      <p>The player scatters all five stones, chooses one as the <b>batu ibu</b> (mother stone)
      and tosses it. Before it comes down, the player must pick up stones from the floor and
      catch the ibu with the same hand. The rounds get harder:
      <b>buah satu</b> (one at a time), <b>buah dua</b> (two), <b>buah tiga</b> (three)
      and <b>buah empat</b> (four).</p>
      <p>At the end of a round comes <b>timbang</b>: all the stones are tossed and caught
      on the back of the hand. The number of stones that stay there is the score.</p>
      <h3>Why it matters</h3>
      <p>The game trains hand-eye coordination, dexterity and patience, and it is a heritage
      that connects generations. Similar games exist around the world, but Batu Seremban
      remains part of Malaysia's cultural identity.</p>
      <p class="note">Rules and round names vary between states and villages.</p>
      ${backBtn('menu')}
    </div>`,

  playing: ({ mode }, game) => `
    <div class="hud-card hud-left">
      <div class="hud-mode">${MODE_ICON[mode.id]} ${mode.name}</div>
      <div class="hud-level" id="hud-level"></div>
      <div class="pips" id="hud-pips"></div>
    </div>
    ${mode.online ? '<div class="hud-card hud-players" id="hud-players"></div>' : ''}
    ${mode.tutorial ? '' : `<div class="hud-clocks">
      <div class="hud-card hud-time" id="hud-time">${ICON.clock}${mode.online ? '<small>Turn</small>' : ''}<span id="hud-timer">0:00</span></div>
      ${mode.online ? '<div class="hud-card hud-time match" id="hud-match"><small>Match</small><span id="hud-match-timer">0:00</span></div>' : ''}
    </div>`}
    <div class="hud-right">
      ${mode.tutorial ? '' : `<div class="hud-card score-box" id="hud-score-box">
        <span class="label">Score</span><span class="value" id="hud-score">0</span>
      </div>`}
      ${mode.online ? '' : `<button class="icon-btn" data-action="restart" title="Restart (R)">${ICON.restart}</button>`}
      <button class="icon-btn" data-action="pause" title="${mode.online ? 'Menu' : 'Pause'} (Esc)">${ICON.pause}</button>
    </div>
    ${mode.tutorial ? '<div class="hud-card coach" id="coach"></div>' : ''}
    ${mode.online ? emoteDock() : ''}
    <div class="action-stack">
      <div class="charge" id="charge">
        <div class="charge-track"><div class="charge-fill"></div></div>
        <div class="charge-labels"><span>Soft</span><span>Throw power</span><span>Strong</span></div>
      </div>
      ${mode.tutorial ? '' : '<div class="prompt hidden" id="prompt"></div>'}
    </div>
    ${game.input.isTouch ? `
    <div class="touch-pad">
      <button class="touch-btn flip" data-touch="flip">${ICON.restart}<span>Flip</span></button>
      <button class="touch-btn toss" data-touch="toss">${ICON.next}<span>Toss</span></button>
      <button class="touch-btn grab" data-touch="grab">${ICON.stones}<span>Grab</span></button>
    </div>
    <div class="touch-hint">Drag on the screen to move your hand</div>` : `
    <div class="legend">
      ${keycap('W')} Grab ${keycap('Space')} Toss ${keycap('E')} Flip ${keycap('R')} Restart ${keycap('Esc')} Pause
    </div>`}`,

  paused: (_, game) => game.online ? `
    <div class="panel narrow">
      <h2 class="panel-title">Menu</h2>
      <p class="center">The match keeps going while this is open.</p>
      <button class="big" data-action="resume">${ICON.play} Back to the game</button>
      <button class="secondary" data-action="leaveRoom">${ICON.back} Leave the match</button>
    </div>` : `
    <div class="panel narrow">
      <h2 class="panel-title">Paused</h2>
      <button class="big" data-action="resume">${ICON.play} Resume</button>
      <button data-action="restart">${ICON.restart} Restart</button>
      <button class="secondary" data-action="goto" data-target="menu">${ICON.home} Main Menu</button>
    </div>`,

  result: ({ mode, level, score, levels, success, message, canNext, best, newBest, tutorial, tokens }) => tutorial ? `
    <div class="panel result win">
      <div class="result-banner">Tutorial Complete!</div>
      <div class="result-sub">You're ready to play Batu Seremban</div>
      ${message ? `<p class="result-msg">${message}</p>` : ''}
      ${tokenGain(tokens, tokens ? 'Spend them on hand skins!' : '')}
      <div class="result-buttons">
        <button class="big" data-action="start" data-mode="classic" data-level="0">${ICON.play} Play Buah Satu</button>
        <button data-action="replay">${ICON.restart} Tutorial Again</button>
      </div>
      <button class="secondary" data-action="goto" data-target="menu">${ICON.home} Main Menu</button>
    </div>` : `
    <div class="panel result ${success ? 'win' : 'lose'}">
      <div class="result-banner">${success ? (level ? 'Level Clear!' : 'Well Played!') : 'Failed'}</div>
      <div class="result-sub">${mode.name}${level ? ` · ${level.name}` : ''}</div>
      ${level && success ? `<div class="result-stars">${[0, 1, 2].map(() => `<span class="star">${ICON.star}</span>`).join('')}</div>` : ''}
      ${message ? `<p class="result-msg">${message}</p>` : ''}
      <div class="result-score"><span class="label">Score</span><span id="result-score">0</span></div>
      ${newBest ? `<p class="new-best">${ICON.star} New best! ${ICON.star}</p>` : `<p class="result-best">Best: ${best}</p>`}
      ${level ? '' : `<p class="result-best">Levels cleared: ${levels}</p>`}
      ${tokenGain(tokens)}
      <div class="result-buttons">
        ${canNext ? `<button class="big" data-action="next">Next Level ${ICON.next}</button>` : ''}
        <button data-action="replay">${ICON.restart} Play Again</button>
        ${level ? `<button data-action="goto" data-target="levelSelect">${ICON.grid} Levels</button>` : ''}
      </div>
      <button class="secondary" data-action="goto" data-target="menu">${ICON.home} Main Menu</button>
    </div>`,

  online: (_, game) => {
    const o = game.online;
    return `
    <div class="panel">
      <h2 class="panel-title">Play Online</h2>
      <p class="center">Take turns with up to 3 friends, like the real game: when you slip up or your
        turn clock runs out, the turn passes on and you try the same buah again next time.
        First to clear Buah Empat wins, or whoever is furthest ahead when the match clock ends.</p>
      <label class="field">Your name
        <input data-field="name" data-enter="[data-action=createRoom]" maxlength="16" placeholder="e.g. Siti" value="${esc(o.name)}" />
      </label>
      <button class="big" data-action="createRoom" ${o.busy ? 'disabled' : ''}>${ICON.users} Create a room</button>
      <div class="or"><span>or join a friend</span></div>
      <div class="join-row">
        <input data-field="code" data-enter="[data-action=joinRoom]" maxlength="4" placeholder="CODE" class="code-input" />
        <button data-action="joinRoom" ${o.busy ? 'disabled' : ''}>Join</button>
      </div>
      ${o.busy ? `<p class="center muted">${o.net.remote ? 'Connecting… (the first time can take up to a minute while the server wakes up)' : 'Connecting…'}</p>` : ''}
      ${o.error ? `<div class="callout">${esc(o.error)}</div>` : ''}
      ${backBtn('modeSelect')}
    </div>`;
  },

  lobby: (_, game) => {
    const o = game.online;
    const room = o.room;
    const enough = room.players.length >= 2;
    return `
    <div class="panel">
      <h2 class="panel-title">Waiting Room</h2>
      <p class="center muted">Share this code with your friends:</p>
      <button class="room-code" data-action="copyCode" title="Copy">${room.code} ${ICON.copy}</button>
      <div class="player-list">${playerRows(room, o.myId)}</div>
      <p class="center muted">${room.players.length}/4 players</p>
      <div class="match-length">
        <span>Match length</span>
        <div class="seg">${[5, 10, 15].map((m) => o.isHost
          ? `<button class="${room.matchMinutes === m ? 'on' : ''}" data-action="setMatch" data-min="${m}">${m} min</button>`
          : `<span class="${room.matchMinutes === m ? 'on' : ''}">${m} min</span>`).join('')}</div>
        <small class="muted">Turn limit: Buah Satu 60s · Buah Dua 50s · Buah Tiga 50s · Buah Empat 40s</small>
      </div>
      ${o.isHost
        ? `<button class="big" data-action="startMatch" ${enough ? '' : 'disabled'}>${ICON.play} ${enough ? 'Start the match' : 'Waiting for players…'}</button>`
        : '<p class="center">Waiting for the host to start…</p>'}
      ${o.error ? `<div class="callout">${esc(o.error)}</div>` : ''}
      <button class="secondary" data-action="leaveRoom">${ICON.back} Leave room</button>
    </div>
    ${emoteDock()}`;
  },

  onlineResult: (_, game) => {
    const o = game.online;
    const room = o.room;
    const winner = room.players.find((p) => p.id === room.winnerId);
    const ranked = { ...room, turnId: null, players: [...room.players].sort((a, b) => b.level - a.level || b.score - a.score) };
    const iWon = winner?.id === o.myId && !room.draw;
    const reason = {
      cleared: `${esc(winner?.name ?? '?')} cleared Buah Empat first!`,
      time: room.draw ? 'Time! Level and score are tied.' : 'Time! The player furthest ahead wins.',
      left: 'Everyone else left the match.',
    }[room.endReason] ?? '';
    return `
    <div class="panel result ${iWon || room.draw ? 'win' : 'lose'}">
      <div class="result-banner">${room.draw ? "It's a Draw!" : iWon ? 'You Win!' : `${esc(winner?.name ?? '?')} Wins!`}</div>
      <div class="result-sub">${ICON.crown} Online match · Room ${room.code}</div>
      ${reason ? `<p class="result-msg center">${reason}</p>` : ''}
      <div class="player-list">${playerRows(ranked, o.myId, true)}</div>
      ${tokenGain(o.lastReward)}
      <div class="result-buttons">
        ${o.isHost && room.players.length >= 2 ? `<button class="big" data-action="startMatch">${ICON.restart} Play again</button>`
          : '<p class="center muted">Waiting for the host…</p>'}
      </div>
      <button class="secondary" data-action="leaveRoom">${ICON.back} Leave room</button>
    </div>
    ${emoteDock()}`;
  },
};
