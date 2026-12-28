/**
 * All sound effects are synthesized with the Web Audio API, so the game ships
 * with no audio files. Replace any entry in SOUNDS with a sample later
 * (public/assets/audio) if the team records real stone sounds.
 *
 * Browsers only allow audio after a user gesture; the context is created
 * lazily on the first play() call, which always follows a click or key press.
 */
export class SoundFX {
  constructor(volume = 0.8) {
    this.volume = volume;
    this.ctx = null;
  }

  _ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);

      // One second of white noise, reused by every noisy sound
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  play(name) {
    if (this.volume <= 0) return;
    const ctx = this._ensure();
    const fn = Object.hasOwn(SOUNDS, name) ? SOUNDS[name] : null;
    if (ctx && fn) fn(this, ctx.currentTime);
  }

  // ---- building blocks ---------------------------------------------------

  /** Gain node with a fast attack and exponential decay. */
  _env(t, peak, decay, attack = 0.003) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.master);
    return g;
  }

  _tone(t, freq, peak, decay, type = 'sine') {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(this._env(t, peak, decay));
    o.start(t);
    o.stop(t + decay + 0.05);
    return o;
  }

  _noise(t, peak, decay, filterType, freq, q = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    src.connect(f).connect(this._env(t, peak, decay));
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
    return f;
  }

  /** Stone-on-stone "klak": bright filtered click plus a short ping. */
  clack(t, pitch = 1, peak = 0.5) {
    const j = 0.9 + Math.random() * 0.2;
    this._noise(t, peak, 0.04, 'bandpass', 2800 * pitch * j, 6);
    this._tone(t, 1900 * pitch * j, peak * 0.35, 0.06, 'triangle');
  }

  /** Soft "buk" of a stone landing on the mat. */
  thud(t, peak = 0.6) {
    this._noise(t, peak, 0.12, 'lowpass', 350);
    const o = this._tone(t, 140, peak * 0.6, 0.12);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
  }

  /**
   * A cartoon voice syllable: a buzzy tone (pitch f0 -> f1) shaped by vowel
   * formants (bandpass filters, moving from `from` to `to` Hz).
   */
  voice(t, f0, f1, dur, from, to = from, peak = 0.3) {
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.015);
    g.gain.setValueAtTime(peak, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master);
    from.forEach((f, i) => {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 6;
      bp.frequency.setValueAtTime(f, t);
      bp.frequency.exponentialRampToValueAtTime(to[i], t + dur);
      o.connect(bp).connect(g);
    });
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Gamelan-like bell: fundamental plus an inharmonic partial. */
  bell(t, freq, peak = 0.3, decay = 0.9) {
    this._tone(t, freq, peak, decay);
    this._tone(t, freq * 2.76, peak * 0.25, decay * 0.5);
    this._tone(t, freq * 5.4, peak * 0.08, decay * 0.25);
  }
}

// Pentatonic notes (C D E G A) give a traditional, never-sour sound.
const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

const SOUNDS = {
  // UI
  click: (a, t) => a._tone(t, 900, 0.18, 0.05, 'triangle'),

  // Gameplay
  pick: (a, t) => a.clack(t, 1, 0.5),
  catch: (a, t) => { a.clack(t, 0.8, 0.6); a.clack(t + 0.025, 1.1, 0.3); },
  timbangCatch: (a, t) => a.clack(t, 0.65, 0.45),
  drop: (a, t) => a.thud(t),

  toss: (a, t) => {
    const f = a._noise(t, 0.25, 0.28, 'bandpass', 500, 1.5);
    f.frequency.exponentialRampToValueAtTime(1800, t + 0.25);
  },
  flip: (a, t) => {
    const f = a._noise(t, 0.15, 0.15, 'bandpass', 1200, 2);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.15);
  },

  // Feedback
  success: (a, t) => [0, 2, 4].forEach((n, i) => a.bell(t + i * 0.11, PENTA[n], 0.25)),
  perfect: (a, t) => PENTA.forEach((f, i) => a.bell(t + i * 0.08, f, 0.22, 1.2)),
  record:  (a, t) => [3, 4, 5, 5].forEach((n, i) => a.bell(t + i * 0.14, PENTA[n], 0.25, 1.2)),
  fail: (a, t) => {
    a.bell(t, 392, 0.3, 0.6);
    a.bell(t + 0.22, 293.66, 0.3, 1.0);
  },
  tick: (a, t) => a._tone(t, 1400, 0.12, 0.04, 'square'),
  star: (a, t) => { a.bell(t, PENTA[4], 0.28, 1.0); a.clack(t, 1.4, 0.25); },
  hover: (a, t) => a._tone(t, 1300, 0.04, 0.03, 'sine'),
  // Online emotes (src/ui/emotes.js)
  emote_haha: (a, t) => { // "ha-ha-ha-ha-ha!", each a little lower
    for (let i = 0; i < 6; i++) {
      const s = t + i * 0.12 + (i === 0 ? 0 : 0.02);
      a._noise(s, 0.12, 0.04, 'bandpass', 1800, 1.5);           // the breathy "h"
      const f = 360 - i * 18;
      a.voice(s + 0.025, f * 1.06, f * 0.94, 0.085, [800, 1250], [760, 1200], 0.55);
    }
  },
  emote_wow: (a, t) => { // "wooo-ah": the vowel opens up as the pitch rises and falls
    a.voice(t, 210, 330, 0.28, [320, 800], [700, 1150], 0.5);
    a.voice(t + 0.28, 330, 230, 0.32, [700, 1150], [800, 1250], 0.5);
  },
  emote_gg: (a, t) => [2, 4, 5].forEach((n, i) => a.bell(t + i * 0.12, PENTA[n], 0.25, 1.1)),
  emote_oops: (a, t) => { // a "boing" sliding down, then a little wobble
    const o = a._tone(t, 760, 0.3, 0.4, 'triangle');
    o.frequency.exponentialRampToValueAtTime(240, t + 0.35);
    const w = a._tone(t + 0.38, 300, 0.2, 0.3, 'sine');
    w.frequency.setValueAtTime(300, t + 0.38);
    w.frequency.linearRampToValueAtTime(260, t + 0.45);
    w.frequency.linearRampToValueAtTime(290, t + 0.52);
    w.frequency.linearRampToValueAtTime(250, t + 0.62);
  },
  // Lucky Draw
  gachaRiser: (a, t) => { // rising whoosh before an Epic / Legend opens
    const o = a._tone(t, 220, 0.12, 0.9, 'triangle');
    o.frequency.exponentialRampToValueAtTime(1100, t + 0.85);
    const f = a._noise(t, 0.12, 0.9, 'bandpass', 400, 2);
    f.frequency.exponentialRampToValueAtTime(4000, t + 0.85);
  },
  gachaEpic: (a, t) => { // magical: a quick shimmering run up, then a high chord
    [0, 2, 4, 5, 7, 9].forEach((n, i) => a.bell(t + i * 0.06, PENTA[n % 6] * (n >= 6 ? 2 : 1), 0.18, 0.7));
    const f = a._noise(t, 0.15, 0.6, 'highpass', 6000);
    f.frequency.exponentialRampToValueAtTime(9000, t + 0.5);
    [PENTA[2] * 2, PENTA[4] * 2, PENTA[5] * 2].forEach((fq) => a.bell(t + 0.45, fq, 0.16, 1.6));
    a.bell(t + 0.45, 130.81, 0.25, 2);
  },
  gachaLegend: (a, t) => { // royal: big gong, kompang roll, gamelan fanfare twice, sparkles
    a.bell(t, 65.4, 0.5, 4);
    a.bell(t, 98, 0.3, 3);
    for (let i = 0; i < 10; i++) a._noise(t + i * 0.045, 0.06 + i * 0.012, 0.05, 'bandpass', 2200, 1.4);
    const fan = [0, 2, 4, 5, 4, 5];
    fan.forEach((n, i) => a.bell(t + 0.45 + i * 0.1, PENTA[n], 0.24, 0.9));
    [PENTA[0] * 2, PENTA[2] * 2, PENTA[4] * 2, PENTA[5] * 2].forEach((fq) => a.bell(t + 1.1, fq, 0.2, 2.2));
    for (let i = 0; i < 8; i++) a._tone(t + 1.2 + i * 0.07, 2600 + (i % 3) * 700, 0.05, 0.25, 'sine');
  },
  timeUp: (a, t) => [0, 0.18, 0.36].forEach((d) => a.bell(t + d, 440, 0.3, 0.5)),
};
