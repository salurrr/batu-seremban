/**
 * Background music, synthesized with Web Audio like the sound effects (no
 * audio files). Traditional Malay / Nusantara flavour, all in the same
 * C pentatonic (C D E G A) as the effect bells so nothing clashes.
 *
 * Moods (picked by Game from the current screen):
 *  - 'menu' : slow gamelan cycle: saron melody, bonang echoes, kenong,
 *             ketuk, kempul and a big gong at the start of every cycle
 *  - 'play' : quiet interlocking caklempong. Instruments join as the level
 *             goes up: Buah Dua + gendang, Buah Tiga + rebana,
 *             Buah Empat + seruling (setLayers)
 *  - tense  : last 10 s of a timer: tempo up and kompang (setTense)
 *  - stingers: a short joget phrase for a win, a low gong for a loss, then
 *             the next mood starts (stinger)
 *
 * It shares the AudioContext of SoundFX but has its own volume (setVolume).
 * Browsers only allow sound after a click / key press, so the music starts
 * on the first one.
 */

// C pentatonic degrees -> semitones; degree 5 is the next octave's C
const PENTA_ST = [0, 2, 4, 7, 9];
const C4 = 261.63;
const note = (deg, base = C4) => {
  const oct = Math.floor(deg / 5);
  const st = PENTA_ST[((deg % 5) + 5) % 5] + 12 * oct;
  return base * 2 ** (st / 12);
};

const LOOKAHEAD = 0.15; // s of notes scheduled ahead
const TICK_MS = 25;

export class Music {
  constructor(sfx, volume = 0.5) {
    this.sfx = sfx;        // SoundFX: owns the AudioContext and a noise buffer
    this.volume = volume;
    this.ctx = null;
    this.mood = null;      // what's playing now
    this.wanted = 'menu';  // what should play (set before the first click too)
    this.layers = 0;       // 0..3 extra instruments in 'play'
    this.activeLayers = 0; // layers latched at the start of a bar
    this.tense = false;
    this.ducked = false;
    this.resumeAt = 0;     // after a stinger: ctx time the next mood starts

    const unlock = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      this._start();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', () => this._applyVolume());
  }

  // ---- control (called by Game) -----------------------------------------------

  setMood(mood) {
    // Same mood (or it's already queued after a stinger): keep playing
    if (this.wanted === mood && (this.mood === mood || this.resumeAt)) return;
    this.wanted = mood;
    this.resumeAt = 0; // a new screen cuts a stinger short
    if (this.ctx) this._switch(mood);
  }

  /** Short win / lose phrase, then `then` starts. */
  stinger(kind, then = 'menu') {
    this.wanted = then;
    if (!this.ctx) return;
    this.mood = null; // silence the loop while the stinger plays
    const t = this.ctx.currentTime + 0.05;
    const len = kind === 'win' ? this._joget(t) : this._lament(t);
    this.resumeAt = t + len;
  }

  /** How many extra instruments join in 'play' (0 = Buah Satu … 3 = Buah Empat). */
  setLayers(n) {
    this.layers = Math.max(0, Math.min(3, n | 0));
  }

  setTense(on) {
    this.tense = !!on;
  }

  /** Quieter behind the pause menu. */
  setDucked(on) {
    if (this.ducked === !!on) return;
    this.ducked = !!on;
    this._applyVolume();
  }

  setVolume(v) {
    this.volume = v;
    this._applyVolume();
  }

  // ---- engine -----------------------------------------------------------------

  _start() {
    if (this.ctx) return;
    const ctx = this.sfx._ensure();
    if (!ctx) return;
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(ctx.destination);
    this._applyVolume(2); // gentle fade-in
    this._switch(this.wanted);
    setInterval(() => this._schedule(), TICK_MS);
  }

  _applyVolume(fade = 0.3) {
    if (!this.bus) return;
    const v = document.hidden ? 0 : this.volume * (this.ducked ? 0.35 : 1);
    const now = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(v, now, fade / 3);
  }

  _switch(mood) {
    this.mood = mood;
    this.step = 0;
    this.activeLayers = this.layers;
    if (this.ctx) this.next = this.ctx.currentTime + 0.1;
  }

  _schedule() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (this.resumeAt && now >= this.resumeAt - 0.1) {
      this.resumeAt = 0;
      this._switch(this.wanted);
    }
    const mood = MOODS[this.mood];
    if (!mood) return;
    if (this.next < now - 0.3) this.next = now + 0.05; // tab was asleep: don't burst
    while (this.next < now + LOOKAHEAD) {
      const s = this.step;
      if (s % 16 === 0) this.activeLayers = this.layers; // new instruments join on a bar
      if (this.volume > 0 && !document.hidden) mood.step(this, s, this.next);
      const rate = this.tense ? mood.tenseRate : 1;
      this.next += 60 / (mood.bpm * rate) / 2; // one step = an eighth note
      this.step++;
    }
  }

  // ---- instruments ------------------------------------------------------------

  _env(t, peak, decay, attack = 0.004) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.bus);
    return g;
  }

  _osc(t, freq, peak, decay, type = 'sine', attack) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(this._env(t, peak, decay, attack));
    o.start(t);
    o.stop(t + decay + 0.1);
    return o;
  }

  _hit(t, peak, decay, type, freq, q = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.sfx.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(this._env(t, peak, decay, 0.002));
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
  }

  /** Saron / bonang: bronze key, slightly inharmonic. */
  metal(t, freq, peak, decay = 1.2) {
    this._osc(t, freq, peak, decay);
    this._osc(t, freq * 2.76, peak * 0.2, decay * 0.35);
    this._osc(t, freq * 1.003, peak * 0.4, decay); // slow shimmer (beating)
  }

  /** Caklempong: small kettle gong, bright and short. */
  cak(t, freq, peak) {
    this._osc(t, freq, peak, 0.55);
    this._osc(t, freq * 2.02, peak * 0.3, 0.25, 'triangle');
    this._osc(t, freq * 4.1, peak * 0.08, 0.1);
  }

  /** Gong ageng (big) / kempul (small hanging gong) / kenong (pot gong). */
  gong(t, freq, peak, decay) {
    const o = this._osc(t, freq, peak, decay, 'sine', 0.02);
    o.frequency.exponentialRampToValueAtTime(freq * 0.985, t + decay);
    this._osc(t, freq * 1.008, peak * 0.6, decay, 'sine', 0.02); // the gong's wobble
    this._osc(t, freq * 2.01, peak * 0.35, decay * 0.6, 'sine', 0.01);
    this._osc(t, freq * 2.98, peak * 0.12, decay * 0.3);
    this._hit(t, peak * 0.15, 0.08, 'lowpass', 400); // mallet
  }

  /** Ketuk: dull, damped little gong. */
  ketuk(t, peak) {
    this._osc(t, note(3, 130.81), peak, 0.12);
    this._hit(t, peak * 0.3, 0.04, 'bandpass', 900, 2);
  }

  /** Gendang / rebana / kompang: low open "dung"/"bum" or a sharp "tak"/"pak". */
  drumLow(t, peak, from = 170, to = 85, decay = 0.3) {
    const o = this._osc(t, from, peak, decay);
    o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.6);
    this._hit(t, peak * 0.25, 0.05, 'lowpass', 600);
  }

  drumSlap(t, peak, freq = 1800, decay = 0.07) {
    this._hit(t, peak, decay, 'bandpass', freq, 1.4);
    this._osc(t, freq * 0.18, peak * 0.3, 0.05, 'triangle');
  }

  /** Seruling (bamboo flute): soft attack, vibrato, a breath of noise. */
  flute(t, freq, peak, len) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(freq * 0.985, t);
    o.frequency.linearRampToValueAtTime(freq, t + 0.08); // slide into the note
    const vib = this.ctx.createOscillator();
    const vibAmt = this.ctx.createGain();
    vib.frequency.value = 5.2;
    vibAmt.gain.setValueAtTime(0, t);
    vibAmt.gain.linearRampToValueAtTime(freq * 0.008, t + len * 0.5);
    vib.connect(vibAmt).connect(o.frequency);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.09);
    g.gain.setValueAtTime(peak, t + len * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.25);
    o.connect(g).connect(this.bus);
    for (const n of [o, vib]) { n.start(t); n.stop(t + len + 0.3); }
    this._hit(t, peak * 0.25, len * 0.5, 'bandpass', freq * 2, 3); // breath
  }

  // ---- stingers ---------------------------------------------------------------

  /** Win: a quick joget run on caklempong with rebana, ending on a gong. */
  _joget(t) {
    const run = [2, 3, 4, 5, 6, 5, 6, 7, 8, 7, 8, 10];
    run.forEach((d, i) => this.cak(t + i * 0.11, note(d), 0.1));
    [0, 0.33, 0.55, 0.88, 1.1].forEach((d, i) =>
      (i % 2 ? this.drumSlap(t + d, 0.12) : this.drumLow(t + d, 0.2, 130, 75)));
    const end = t + run.length * 0.11 + 0.05;
    [5, 7, 10].forEach((d) => this.metal(end, note(d), 0.07, 2));
    this.gong(end, 98, 0.3, 3.5);
    return 3.6;
  }

  /** Lose: a falling kempul and a low gong, then quiet for a moment. */
  _lament(t) {
    this.gong(t, note(2, 130.81), 0.18, 1.6);
    this.gong(t + 0.6, note(0, 130.81), 0.18, 2);
    this.gong(t + 1.3, 87.31, 0.32, 4);
    return 5;
  }
}

// ---- moods ------------------------------------------------------------------------

// Gamelan balungan (core melody), one note per beat, 16 beats = one gong cycle
const BALUNGAN = [2, 3, 2, 1, 2, 1, 0, -1, 0, 1, 2, 4, 3, 2, 1, 0];
// Caklempong: low line on the beat, high line answering between the beats
const CAK_LOW = [0, 2, 4, 2, 3, 2, 1, 2, 0, 2, 4, 5, 4, 3, 2, 1];
const CAK_HIGH = [7, 6, 7, 5];
// Seruling phrase over 64 steps: [step, degree, length in steps]
const SULING = [[0, 9, 6], [8, 8, 4], [12, 7, 4], [16, 9, 8], [26, 10, 5],
  [32, 9, 4], [36, 7, 4], [40, 8, 8], [48, 7, 4], [52, 6, 4], [56, 5, 7]];

const MOODS = {
  menu: {
    bpm: 66,
    tenseRate: 1,
    step(m, s, t) {
      const i = s % 32;
      const dur = 60 / 66 / 2;
      if (i === 0) m.gong(t, 98, 0.32, 5);                 // gong ageng
      if (i === 16) m.gong(t, 130.81, 0.16, 2.5);          // kempul
      if (i === 8 || i === 24) m.gong(t, note(3), 0.07, 1.4); // kenong
      if (i % 8 === 4) m.ketuk(t, 0.07);
      if (i % 2 === 0) {
        m.metal(t, note(BALUNGAN[i / 2]), 0.11);           // saron
      } else if (Math.random() < 0.75) {
        // bonang: echoes the coming note an octave up, sometimes doubled
        const d = BALUNGAN[((i + 1) / 2) % 16] + 5;
        m.metal(t, note(d), 0.035, 0.6);
        if (Math.random() < 0.3) m.metal(t + dur / 2, note(d), 0.025, 0.5);
      }
    },
  },

  play: {
    bpm: 92,
    tenseRate: 1.3,
    step(m, s, t) {
      const i = s % 32;
      const bar = s % 16;
      const half = 60 / (92 * (m.tense ? 1.3 : 1)) / 4; // a sixteenth

      if (i === 0) m.gong(t, 98, 0.16, 4);
      if (i % 2 === 0) m.cak(t, note(CAK_LOW[i / 2]), 0.06);
      else m.cak(t, note(CAK_HIGH[((i - 1) / 2) % 4]), 0.035);

      const L = m.activeLayers;
      if (L >= 1) { // gendang
        if ([0, 6, 8, 11].includes(bar)) m.drumLow(t, 0.16);
        if ([4, 12, 14].includes(bar)) m.drumSlap(t, 0.06, 1400);
      }
      if (L >= 2) { // rebana
        if (bar === 0 || bar === 10) m.drumLow(t, 0.12, 120, 70, 0.4);
        if ([3, 7, 12, 15].includes(bar)) m.drumSlap(t, 0.05, 2600, 0.05);
      }
      if (L >= 3) { // seruling
        const k = s % 64;
        const n = SULING.find((p) => p[0] === k);
        if (n) m.flute(t, note(n[1]), 0.045, n[2] * half * 2 * 0.9);
      }
      if (m.tense) { // kompang: interlocking slaps, driving the clock
        if ([0, 2, 3, 5, 6].includes(s % 8)) m.drumSlap(t, 0.07, 2200, 0.05);
        if (s % 2 === 0) m.drumSlap(t + half, 0.035, 3000, 0.04);
      }
    },
  },
};
