import * as THREE from 'three';
import { Input } from './Input.js';
import { GameScene } from '../scene/GameScene.js';
import { UIManager } from '../ui/UIManager.js';
import { MODES } from '../gameplay/modes.js';
import { LEVELS } from '../gameplay/levels.js';
import { Round } from '../gameplay/Round.js';
import { CONFIG } from '../config.js';
import { Storage } from '../utils/storage.js';
import { SoundFX } from './SoundFX.js';
import { Music } from './Music.js';
import { OnlineGame } from '../net/OnlineGame.js';
import { Tutorial } from '../gameplay/Tutorial.js';
import { Wallet } from '../gameplay/Wallet.js';
import { REWARDS } from '../gameplay/skins.js';

const TRANSITION_DELAY = 1.2; // seconds to let the player see a success/fail before moving on

/**
 * Top-level orchestrator: owns the renderer, the main loop, input,
 * the 3D scene and the DOM UI, and switches between app states.
 *
 * States: 'menu' | 'modeSelect' | 'levelSelect' | 'options' | 'info' | 'howTo' |
 *         'playing' | 'paused' | 'result' | online: 'online' | 'lobby' | 'onlineResult'
 *
 * A "session" is one run of a mode; it holds score, current level and timer.
 * A Round (gameplay/Round.js) is one level inside a session.
 */
export class Game {
  constructor({ canvasRoot, uiRoot }) {
    this.canvasRoot = canvasRoot;
    this.state = 'menu';
    this.mode = null;
    this.session = null;
    this.round = null;
    this.pending = null; // { time, fn } delayed transition after a round ends
    this.online = null;  // OnlineGame while playing online
    this.tutorial = null; // Tutorial while playing the tutorial
    this.settings = Storage.load('settings', { volume: 0.8, music: 0.5 });
    // unlocked = how many Classic levels can be chosen; best = high score per key
    this.progress = Storage.load('progress', { unlocked: 1, best: {}, stars: {} });

    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true }) // stencil: the hand's outline;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    canvasRoot.appendChild(this.renderer.domElement);

    this.audio = new SoundFX(this.settings.volume);
    this.music = new Music(this.audio, this.settings.music);
    this.clock = new THREE.Clock();
    this.input = new Input(this.renderer.domElement);
    this.scene = new GameScene(this.renderer, this.input);
    this.wallet = new Wallet(); // tokens + hand skins
    this.scene.hand.applySkin(this.wallet.equippedSkin);
    this.ui = new UIManager(uiRoot, this);

    window.addEventListener('resize', () => this.onResize());
    this.onResize();
  }

  start() {
    this.setState('title');
    this.renderer.setAnimationLoop(() => this.tick());
  }

  setState(state, payload = {}) {
    this.state = state;
    // Menus show the mat from a slowly circling camera; play uses the fixed view
    const inGame = ['playing', 'paused', 'result'].includes(state);
    // Skins screen: a close-up of the hand; leaving it puts my skin back on
    if (state === 'skins') this.scene.setView('preview');
    else {
      if (this.scene.view === 'preview') this.scene.hand.applySkin(this.wallet.equippedSkin);
      // title screen: the camera tours the traditional games
      this.scene.setView(inGame ? 'play' : state === 'title' ? 'tour' : 'menu');
    }
    this.ui.show(state, payload);
    // No mouse arrow over the game while playing: the hand and the aim ring
    // show where you point. Menus, pause and results get it back.
    document.body.classList.toggle('in-play', state === 'playing');
    this._musicFor(state, payload);
  }

  /** Gamelan in the menus, caklempong in play, a joget / gong for results. */
  _musicFor(state, payload) {
    if (state === 'playing' || state === 'paused') return this.music.setMood('play');
    if (state === 'result') return this.music.stinger(payload.success ? 'win' : 'lose');
    if (state === 'onlineResult') {
      const room = this.online?.room;
      const won = room && (room.draw || room.winnerId === this.online.myId);
      return this.music.stinger(won ? 'win' : 'lose');
    }
    this.music.setMood('menu');
  }

  /** Every frame: level -> extra instruments, last 10 s -> kompang. */
  _syncMusic() {
    const inGame = this.state === 'playing' || this.state === 'paused';
    let left = Infinity;
    if (inGame && this.online) {
      left = this.online.room?.started ? this.online.turnLeft : Infinity;
      this.music.setLayers(this.online.activePlayer?.level ?? 0);
    } else if (inGame && this.session) {
      if (this.mode?.timeLimit) left = this.session.time;
      this.music.setLayers(this.session.levelIndex);
    }
    this.music.setTense(inGame && left > 0 && left <= 10);
    this.music.setDucked(this.state === 'paused');
  }

  // ---- online -------------------------------------------------------------

  goOnline() {
    this.online ??= new OnlineGame(this);
    this.setState(this.online.room ? 'lobby' : 'online');
  }

  leaveOnline() {
    this.online = null;
    this.scene.hand.applySkin(this.wallet.equippedSkin);
    this.round = null;
    this.session = null;
    this.setState('menu');
  }

  /** What the HUD shows: my own round, or the player I'm watching online. */
  hudData() {
    if (this.online && !this.online.myTurn) return this.online.hudData();
    if (!this.round || !this.session) return null;
    return {
      level: this.round.level,
      tossIndex: this.round.tossIndex,
      phase: this.round.phase,
      score: this.session.score,
      time: this.online ? this.online.turnLeft : this.session.time,
      prompt: this.round.prompt,
    };
  }

  // ---- session / level flow ----------------------------------------------

  startMode(modeId, levelIndex = 0) {
    this.mode = MODES[modeId];
    this.session = {
      levelIndex,
      difficulty: 0,
      score: 0,
      levelStartScore: 0,
      levelsCompleted: 0,
      time: this.mode.timeLimit ?? 0, // counts down in Time Attack, up otherwise
      tokens: 0,                      // earned this run (shown on the result screen)
    };
    this.startLevel();
  }

  get currentLevel() {
    if (this.mode?.level) return this.mode.level; // the tutorial's own level
    return LEVELS[this.session.levelIndex % LEVELS.length];
  }

  startLevel() {
    this.pending = null;
    // Classic scores each level on its own; other modes accumulate
    if (this.mode.id === 'classic') this.session.score = this.session.tokens = 0;
    this.session.levelStartScore = this.session.score;
    this.scene.hand.applySkin(this.wallet.equippedSkin);
    this.round = new Round(this.scene, this.input, this.currentLevel, this.session.difficulty);
    // Tutorial: slip-ups are retried, not lost, and a coach explains each step
    this.round.practice = !!this.mode.tutorial;
    this.tutorial = this.mode.tutorial ? new Tutorial() : null;
    this.setState('playing', { mode: this.mode });
  }

  /**
   * Restart button / R key. Classic: this level again from the scatter.
   * Time Attack & Endless: the whole run again (fresh timer and score).
   */
  restart() {
    if (!this.mode || this.online) return; // no restarts in an online match
    this.input.chargeStart = null; // drop any half-charged Space press
    if (this.mode.id === 'classic') this.replayLevel();
    else this.startMode(this.mode.id);
  }

  /** Classic "Main Semula": same level, score rolled back to its start. */
  replayLevel() {
    this.session.score = this.session.levelStartScore;
    this.startLevel();
  }

  nextLevel() {
    this.session.levelIndex++;
    // After finishing every buah once, loop with a faster toss
    if (this.session.levelIndex % LEVELS.length === 0) this.session.difficulty++;
    this.startLevel();
  }

  endRound(result) {
    this.pending = null;
    const record = this._record(result.success, result.stars ?? 0);
    if (record.newBest) this.audio.play('record');
    this.setState('result', {
      mode: this.mode,
      level: this.mode.id === 'classic' ? this.currentLevel : null,
      score: this.session.score,
      levels: this.session.levelsCompleted,
      tokens: this.session.tokens ?? 0,
      ...record,
      ...result,
    });
  }

  /** Save high score (and unlock the next Classic level). Returns { best, newBest }. */
  _record(success, stars = 0) {
    const classic = this.mode.id === 'classic';
    const key = classic ? `classic-${this.currentLevel.id}` : this.mode.id;
    const prev = this.progress.best[key] ?? 0;
    const counts = !classic || success; // a failed Classic level doesn't set a record
    const newBest = counts && this.session.score > prev;
    if (newBest) this.progress.best[key] = this.session.score;
    if (classic && success) {
      this.progress.unlocked = Math.min(LEVELS.length,
        Math.max(this.progress.unlocked, this.session.levelIndex + 2));
    }
    if (classic && success) {
      this.progress.stars ??= {};
      this.progress.stars[key] = Math.max(this.progress.stars[key] ?? 0, stars);
    }
    Storage.save('progress', this.progress);
    return { best: Math.max(prev, newBest ? this.session.score : 0), newBest };
  }

  bestFor(key) {
    return this.progress.best[key] ?? 0;
  }

  starsFor(key) {
    return this.progress.stars?.[key] ?? 0;
  }

  resetProgress() {
    this.progress = { unlocked: 1, best: {}, stars: {} };
    Storage.save('progress', this.progress);
  }

  _onRoundDone() {
    this.session.score += CONFIG.scoring.levelClear;
    this.session.levelsCompleted++;
    if (this.online) return this.online.endTurn(true);
    if (this.tutorial) return this._after(() => this._finishTutorial());

    // 1 star for clearing, +1 for 3+ stones in timbang, +1 for a perfect 5/5
    const caught = this.round.timbangCaught;
    const perfect = caught >= this.scene.stones.length;
    const stars = 1 + (caught >= 3 ? 1 : 0) + (perfect ? 1 : 0);
    this._earnForLevel(stars, perfect);

    if (this.mode.id === 'classic') {
      const isLast = this.session.levelIndex >= LEVELS.length - 1;
      this._after(() =>
        this.endRound({
          success: true,
          stars,
          message: `${isLast ? 'Congratulations! Every buah cleared.' : `${this.currentLevel.name} cleared!`}`
            + ` Timbang: ${this.round.timbangCaught}/${this.scene.stones.length} stones.`,
          canNext: !isLast,
        })
      );
    } else {
      this._after(() => this.nextLevel());
    }
  }

  _onRoundFailed(reason) {
    if (this.online) return this.online.endTurn(false);
    if (this.tutorial) return this._after(() => this.round?.retry()); // just try that step again
    if (this.mode.id === 'timeAttack') {
      // Lose the level's progress but keep the clock running
      this._after(() => this.replayLevel());
    } else {
      this._after(() => this.endRound({ success: false, message: reason, canNext: false }));
    }
  }

  /** Tokens for a cleared level: base + stars (Classic) + perfect timbang + first win today. */
  _earnForLevel(stars, perfect) {
    let n = REWARDS.levelClear + (this.mode.id === 'classic' ? REWARDS.perStar * stars : 0)
      + (perfect ? REWARDS.perfect : 0);
    n = this.wallet.earn(n) + this.wallet.firstWinBonus();
    this.session.tokens = (this.session.tokens ?? 0) + n;
    this.ui.toast(`+${n} tokens`, 'good');
  }

  _finishTutorial() {
    const first = !this.progress.tutorialDone;
    const tokens = first ? this.wallet.earn(REWARDS.tutorial) : 0;
    this.progress.tutorialDone = true;
    Storage.save('progress', this.progress);
    this.setState('result', {
      mode: this.mode,
      tutorial: true,
      tokens,
      success: true,
      score: this.session.score,
      message: `You know every move now. Timbang: ${this.round.timbangCaught}/${this.scene.stones.length} stones.`,
    });
  }

  _after(fn) {
    this.pending = { time: TRANSITION_DELAY, fn };
  }

  // ---- settings ----------------------------------------------------------

  saveSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.audio.setVolume(this.settings.volume);
    this.music.setVolume(this.settings.music);
    Storage.save('settings', this.settings);
  }

  // ---- loop --------------------------------------------------------------

  tick() {
    const dt = Math.min(this.clock.getDelta(), 1 / 30); // clamp big frame gaps
    // Online play keeps running behind the pause menu: the others are waiting
    if (this.state === 'playing' || (this.online && this.state === 'paused')) this._updatePlaying(dt);
    this._syncMusic();
    this.scene.updateCamera(dt);
    this.input.endFrame();
    this.scene.render();
  }

  _updatePlaying(dt) {
    const s = this.session;
    if (!s) return;

    // Online, someone else's turn: just mirror what they're doing
    if (this.online && !this.online.myTurn) {
      this.online.spectate(dt);
      this.ui.updateHud(this, dt);
      return;
    }
    if (!this.round) return;

    // Timer
    if (this.mode.timeLimit) {
      const before = Math.ceil(s.time);
      s.time -= dt;
      if (Math.ceil(s.time) < before && before <= 10 && s.time > 0) this.audio.play('tick');
      if (s.time <= 0) {
        s.time = 0;
        this.audio.play('timeUp');
        this.endRound({ success: true, message: "Time's up!", canNext: false });
        return;
      }
    } else {
      s.time += dt;
    }

    this.scene.update(dt);

    const round = this.round;
    const before = round.phase;
    this.online?.checkClock(round); // online: the turn clock can end my turn
    round.update(dt); // no-op for rules once done/failed, but keeps held stones on the palm

    // Collect points the round earned this frame
    if (round.score) {
      s.score += round.score;
      round.score = 0;
    }
    const toasts = round.events.splice(0);
    const sfx = round.sfx.splice(0);
    if (this.scene.landings) sfx.push('drop');
    toasts.forEach((e) => this.ui.toast(e.text, e.type));
    sfx.forEach((name) => this.audio.play(name));
    this.online?.relayFx(sfx, toasts);
    if (this.tutorial?.update(round, { sfx }, dt)) {
      this.audio.play('star');
      if (!this.tutorial.finished) this.ui.toast('Nice!', 'good');
    }

    if (before !== round.phase) {
      if (round.phase === 'done') this._onRoundDone();
      if (round.phase === 'failed') this._onRoundFailed(round.failReason);
    }

    if (this.pending) {
      this.pending.time -= dt;
      if (this.pending.time <= 0) {
        const fn = this.pending.fn;
        this.pending = null;
        fn();
        return;
      }
    }

    this.online?.afterMyFrame(dt);
    this.ui.updateHud(this, dt);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.scene.resize(w, h);
  }
}
