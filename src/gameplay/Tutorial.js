/**
 * Guided first game for new players. It runs a normal Round (in practice
 * mode: a slip-up is retried, never lost) on a short level, and walks the
 * player through it one step at a time. Each step explains one control and
 * finishes when the player has actually done it.
 *
 * Step text uses {W} / {Space} / {E} for keys; the UI draws them as key caps
 * (or as the on-screen button names on phones).
 */

/** One pick, one pick, then two together, then timbang: every move once. */
export const TUTORIAL_LEVEL = { id: 0, name: 'Tutorial', picks: [1, 1, 2] };

const AIM_TIME = 0.6; // s a stone must be targeted to finish the "aim" step

const STEPS = [
  {
    title: 'Throw the stones',
    text: 'All five stones start in your hand. Hold {Space} to wind up, then let go to throw them onto the mat.',
    tip: 'Slide left / right to aim. Hold longer for a stronger throw.',
    done: (r) => !['scatter', 'throwing', 'scattering'].includes(r.phase),
  },
  {
    title: 'Your hand',
    text: 'Your hand is see-through now, so you can see the stones under it. Move it over a stone: the ring turns gold when the stone is ready to grab.',
    touchText: 'Your hand is see-through now, so you can see the stones under it. Drag your finger to move it over a stone: the ring turns gold when the stone is ready to grab.',
    done: (r, t) => t.aimed >= AIM_TIME || r.phase !== 'chooseIbu',
  },
  {
    title: 'Choose the ibu',
    text: 'The ibu is the stone you toss. Put your palm over any stone and press {W} to take it.',
    tip: 'Smaller stones fly higher.',
    done: (r) => r.phase !== 'chooseIbu',
  },
  {
    title: 'Toss and catch',
    text: 'Practice first: hold {Space} and let go to toss the ibu up, then keep your palm under it and press {W} to catch it.',
    tip: 'The ring under a falling stone turns green when it will land in your hand.',
    done: (r, t, frame) => frame.sfx.includes('catch') || r.tossIndex >= 1,
  },
  {
    title: 'Pick up a stone',
    text: 'Now the real move: toss the ibu, and while it is in the air put your palm over a stone and press {W}. Then catch the ibu.',
    tip: "Don't touch the other stones: in a real game that's a fail.",
    done: (r) => r.tossIndex >= 1,
  },
  {
    title: 'Once more',
    text: 'Well done! Do it again: toss, grab one stone, catch the ibu.',
    done: (r) => r.tossIndex >= 2,
  },
  {
    title: 'Two at once',
    text: 'Last toss: take BOTH remaining stones in one go. Hold {W} and sweep your palm over the two stones, then catch the ibu.',
    tip: 'This is how Buah Dua, Tiga and Empat work: more stones in one toss.',
    done: (r) => r.tossIndex >= 3,
  },
  {
    title: 'Timbang',
    text: 'All five stones are in your palm. Hold {Space} and let go to toss them all up.',
    done: (r) => r.phase === 'timbangAir' || r.phase === 'done',
  },
  {
    title: 'Catch on the back of your hand',
    text: 'Quick! Press {E} to flip your hand, then move under the stones so they land on the back of it.',
    tip: 'Every stone you keep is worth points. Keep all five for a bonus.',
    done: (r) => r.phase === 'done',
  },
];

export class Tutorial {
  constructor() {
    this.step = 0;
    this.shown = 0;      // the step on the coach card: catches up after the "Nice!" (UIManager)
    this.aimed = 0;      // seconds a stone has been targeted (step "Your hand")
    this.finished = false;
  }

  get total() {
    return STEPS.length;
  }

  /** What the coach card shows. */
  view(isTouch) {
    const i = Math.min(this.shown, STEPS.length - 1);
    const s = STEPS[i];
    return {
      index: i,
      total: STEPS.length,
      title: s.title,
      text: (isTouch && s.touchText) || s.text,
      tip: s.tip ?? '',
    };
  }

  /**
   * Every frame on the tutorial round. `frame.sfx` = the sounds the round made
   * this frame (a catch shows up there). Returns true when a step was finished.
   */
  update(round, frame, dt) {
    if (this.finished || !round) return false;
    if (round.phase === 'chooseIbu' && round.target) this.aimed += dt;
    let advanced = false;
    // A player may do two steps at once (e.g. pick a stone on the practice toss)
    while (this.step < STEPS.length && STEPS[this.step].done(round, this, frame)) {
      this.step++;
      advanced = true;
    }
    if (this.step >= STEPS.length) this.finished = true;
    return advanced;
  }
}
