import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { HandSurface } from './HandSurface.js';

/**
 * Rules for one level ("buah"). Reads input, moves stones between
 * ground / hand / air, and reports what happened through `events`.
 *
 * Flow per level:
 *   scatter   : all five stones in the fist, hand at the player's edge of the
 *               mat (slide left/right to aim). Hold Space to wind up, release
 *               to throw them onto the mat. Stronger = more spread.
 *   throwing  : the swing; the stones leave the hand partway through it.
 *   scattering: stones flying / sliding until they all come to rest.
 *               Any stone off the mat -> gather them up and scatter again.
 *   chooseIbu : click any stone on the mat to take it as the ibu (tossing stone)
 *   ready     : holding the ibu; hold & release Space to toss
 *   air       : ibu in the air; click stones on the mat to pick exactly
 *               `required` of them, then click again under the ibu to catch
 *   timbangReady : all five stones in the palm; Space to toss them all (GDD Stage 2)
 *   timbangAir   : stones in the air; right-click to flip to the back of the hand
 *                  and move under them. Stones landing on the back are kept.
 *   done      : level finished; `timbangCaught` = stones kept on the back of the hand
 *   failed    : ibu dropped, caught with too few stones picked, a stone left
 *               on the mat was touching one you picked, or timbang caught none
 *
 * Catching with zero stones picked is a free retry (no penalty), so beginners
 * can practise the toss; catching with some but not enough is a fail.
 */
export class Round {
  constructor(scene, input, level, difficulty = 0) {
    this.scene = scene;
    this.input = input;
    this.level = level;

    // Real gravity (m/s^2, positive). Higher tosses stay up longer: t = 2*sqrt(2h/g).
    this.gravity = -CONFIG.gravity;
    // Harder loops shrink how far the hand can reach to pick / catch
    const d = CONFIG.difficulty;
    this.reach = Math.max(d.minReach, 1 - difficulty * d.reachStep);
    scene.reachScale = this.reach; // so landing markers turn green at the same distance
    this.grabBuffer = 0;    // seconds left in which a recent E/click still counts

    this.phase = 'chooseIbu';
    this.tossIndex = 0;
    this.ibu = null;
    this.held = [];          // stones already secured in the hand (not the ibu)
    this.picked = [];        // stones picked during the current toss
    this.timbangCaught = 0;  // stones caught on the back of the hand (Stage 2)
    this.surface = new HandSurface(); // where each carried stone sits on the hand
    this.rejected = new Set(); // stones that didn't fit this toss (don't retry every frame)
    this.spilled = new Set();  // timbang stones that bounced off; can't be caught again
    this.score = 0;          // points earned this round, collected by Game
    this.failReason = '';
    this.events = [];        // { type: 'info' | 'good' | 'bad', text }
    this.sfx = [];           // sound names for Game to play (see core/SoundFX.js)

    this.pickedFrom = [];      // where this toss's picked stones lay: { x, z, r }
    // Tutorial: a slip-up never ends the round; Game calls retry() instead,
    // and touching another stone is only a warning (see _pick)
    this.practice = false;
    this.target = null;        // the stone a grab would take right now (for the tutorial)

    // One group per toss, plus a lone stone to use as the ibu (used directly
    // when the scatter phase is turned off, e.g. in tests)
    scene.reset([...level.picks, 1]);
    if (CONFIG.scatter.enabled) this._gather();
  }

  get required() {
    return this.level.picks[this.tossIndex] ?? 0;
  }

  /**
   * What the player should do now, for the HUD's action prompt:
   * { keys: ['Space'], text: 'Hold & release to toss', tip: '...' }.
   */
  get prompt() {
    const n = this.required;
    switch (this.phase) {
      case 'scatter': {
        const tip = {
          1: 'Medium throw, so no stones touch',
          2: 'Touching stones must be picked up as a pair',
          3: 'Bunch three stones together, keep one apart',
          4: 'Soft throw, so all the stones bunch together',
        }[this.level.id];
        return { keys: ['Space'], text: 'Hold to wind up, release to throw the stones',
          tip: `Slide left/right to aim · ${tip}` };
      }
      case 'throwing':
      case 'scattering':
        return { keys: [], text: 'The stones are rolling…' };
      case 'chooseIbu':
        return { keys: ['W'], text: 'Grab a stone to use as the ibu', tip: 'Small stones fly higher' };
      case 'ready':
        return { keys: ['Space'], text: 'Hold & release to toss the ibu',
          tip: `Then pick up ${n} ${n === 1 ? 'stone' : 'stones'} before you catch it` };
      case 'air':
        return this.picked.length < n
          ? { keys: ['W'], text: `Pick up ${n - this.picked.length} more!`, tip: 'Hold W and sweep over the stones' }
          : { keys: ['W'], text: 'Catch the red stone!', tip: 'Get your hand under it' };
      case 'timbangReady':
        return { keys: ['Space'], text: 'Timbang! Toss all five stones', tip: 'Then flip your hand with E' };
      case 'timbangAir':
        return this.scene.hand.isBackUp()
          ? { keys: [], text: 'Get the back of your hand under the stones!', tip: 'Follow the rings on the mat' }
          : { keys: ['E'], text: 'Flip your hand!' };
      default:
        return null;
    }
  }

  /** The prompt as one line of text. */
  get hint() {
    const p = this.prompt;
    return p ? [p.text, p.tip].filter(Boolean).join(' · ') : '';
  }

  update(dt = 1 / 60) {
    const { input } = this;
    // A grab is: a fresh press, holding the button (sweep / close hand as it lands),
    // or a press made a moment ago. Real falls are fast, so exact timing isn't required.
    if (input.left.pressed) this.grabBuffer = CONFIG.hand.grabBuffer;
    else this.grabBuffer = Math.max(0, this.grabBuffer - dt);
    const grab = input.left.pressed || input.left.down || this.grabBuffer > 0;
    const target = this._canPick() ? this._stoneUnderHand() : null;
    this.target = target;
    this.scene.stones.forEach((s) => s.setHighlight(s === target));
    // Solid hand while scattering; see-through once the stones are thrown
    this.scene.hand.ghost = !['scatter', 'throwing'].includes(this.phase);
    this.scene.setReticle(['chooseIbu', 'ready', 'air'].includes(this.phase), target);

    switch (this.phase) {
      case 'scatter':
        this.scene.hand.windup = input.charge; // pull back while Space is held
        if (input.tossed) this._throw(input.tossPower);
        break;

      case 'throwing':
        if (this.scene.hand.swingPhase >= CONFIG.scatter.releaseAt) this._scatter(this.throwPower);
        break;

      case 'scattering':
        if (!this.scene.hand.swinging) this.scene.hand.zLock = null; // free the hand again
        if (this.scene.stones.every((s) => s.state === 'ground')) this._scatterSettled();
        break;

      case 'chooseIbu':
        if (input.left.pressed && target) this._chooseIbu(target);
        break;

      case 'ready':
        if (input.tossed) this._toss(input.tossPower);
        break;

      case 'air':
        if (grab) {
          if (this._ibuCatchable()) this._catch();
          else if (target) this._pick(target);
        }
        if (this.ibu.onMat) this._fail('The ibu fell!');
        break;

      case 'timbangReady':
        if (input.tossed) this._timbangToss(input.tossPower);
        break;

      case 'timbangAir':
        if (input.right.pressed) { this.scene.hand.toggleFlip(); this.sfx.push('flip'); }
        this._timbangCatch();
        if (this.scene.stones.every((s) => s.state !== 'air')) this._timbangResolve();
        break;
    }

    this._updatePose();
    this._layoutHeld();
  }

  /** Does the hand hold any anak batu (stones other than the ibu)? */
  get _holdingAnak() {
    return this.surface.items.some((i) => i.stone !== this.ibu);
  }

  /**
   * Choose the finger pose from what the hand is doing, the way a player's
   * hand moves: anak batu stay clenched in the ring/little fingers while the
   * front fingers throw and catch the ibu.
   */
  _updatePose() {
    const hand = this.scene.hand;
    const anak = this._holdingAnak;
    let pose = 'relaxed';
    switch (this.phase) {
      case 'scatter':
      case 'throwing':     pose = 'fist'; break;            // all stones clenched in the fist
      case 'scattering':   pose = 'open'; break;
      case 'chooseIbu':    pose = 'relaxed'; break;
      case 'ready':        pose = anak ? 'holdAnak' : 'cupped'; break;
      case 'air':
        pose = this._ibuIncoming() ? 'receive' : (anak ? 'holdAnak' : 'relaxed');
        break;
      case 'timbangReady': pose = 'cupped'; break;           // all five loose in the palm
      case 'failed':       pose = 'open'; break;
      default:             pose = 'relaxed';
    }
    hand.setPose(pose);
  }

  /** The ibu is coming down toward the hand: time to open up and catch. */
  _ibuIncoming() {
    if (!this.ibu || this.ibu.state !== 'air' || this.ibu.velocity.y >= 0) return false;
    const p = this.ibu.mesh.position;
    const hp = this.scene.hand.base; // the palm, not where a pick-up reach has taken it
    return p.y - CONFIG.hand.height < 0.6 &&
      Math.hypot(p.x - hp.x, p.z - hp.z) < CONFIG.hand.catchRadius * 1.6;
  }

  // ---- actions -----------------------------------------------------------

  _chooseIbu(stone) {
    this.ibu = stone;
    stone.setHeld();
    this.surface.placeInPalm(stone);
    this._markGrab(stone);
    stone.setIbu(true);
    this.scene.hand.pickup(stone.mesh.position);
    this.sfx.push('pick');
    this.phase = 'ready';
    this._emit('info', 'Hold & release Space to toss');
  }

  /** Height a stone reaches for a given toss power, clamped to stay playable/visible. */
  _heightFor(stone, power, base) {
    const { minHeight, maxHeight } = CONFIG.toss;
    return Math.min(maxHeight, Math.max(minHeight, base * power * stone.heightFactor));
  }

  _toss(power = 1) {
    const hp = this.scene.hand.mesh.position;
    const g = this.gravity;
    const h = this._heightFor(this.ibu, power, CONFIG.toss.height);
    this.ibu.mesh.position.set(hp.x, CONFIG.hand.height + 0.08, hp.z);
    this.ibu.toss(0, Math.sqrt(2 * g * h), 0, -g);
    this.surface.remove(this.ibu);
    // flick the front fingers open to throw the ibu; anak batu stay clenched
    this.scene.hand.snap(this._holdingAnak ? 'release' : 'open', 0.18);
    this.picked = [];
    this.pickedFrom = [];
    this.rejected.clear();
    this.sfx.push('toss');
    this.phase = 'air';
  }

  _pick(stone) {
    const lay = { x: stone.mesh.position.x, z: stone.mesh.position.z, r: stone.radius };
    if (!this.surface.placeInPalm(stone)) {
      // No room left in the palm: the stone slips out and stays on the mat
      this.rejected.add(stone);
      this.scene.hand.pickup(lay);
      this.sfx.push('drop');
      this._emit('bad', 'Your hand is full!');
      return;
    }
    this._markGrab(stone);
    stone.setHeld();
    this.picked.push(stone);
    this.pickedFrom.push(lay);
    this.scene.hand.pickup(lay); // reach to it, turn over, grab it, come back palm-up
    this.sfx.push('pick');
    this.score += CONFIG.scoring.pick;

    // Traditional rule: you may not disturb stones you aren't taking. Once this
    // toss's stones are all picked, any stone left on the mat that was touching
    // one of them got moved by your hand.
    if (this.picked.length === this.required && this._touchedLeftover()) {
      if (this.practice) this._emit('bad', 'You touched another stone! (a fail in a real game)');
      else this._fail('You touched another stone!');
    }
  }

  /**
   * Practice only: undo a slip-up and try that step again, keeping all the
   * progress before it. A toss -> the ibu back in the hand, ready to toss
   * again (dropped stones stay on the mat). Timbang -> all five back in the
   * palm, ready to toss them again.
   */
  retry() {
    if (this.phase !== 'failed') return;
    const hand = this.scene.hand;
    hand.flipped = false;
    this.picked = [];
    this.pickedFrom = [];
    this.rejected.clear();
    this.failReason = '';
    if (this.tossIndex >= this.level.picks.length) {
      this.surface.clear();
      for (const s of this.scene.stones) { s.setHeld(); this.surface.placeInPalm(s); }
      this.spilled.clear();
      this.timbangCaught = 0;
      this.phase = 'timbangReady';
    } else {
      this.surface.remove(this.ibu);
      this.ibu.setHeld();
      if (!this.surface.placeInPalm(this.ibu)) {
        // no room: lay everything carried out again
        const carried = [...this.held, this.ibu];
        this.surface.clear();
        carried.forEach((s) => this.surface.placeInPalm(s));
      }
      this.phase = 'ready';
    }
    hand.snap('fist', 0.3);
    this._emit('info', 'Try again!');
  }

  /** Stones still waiting to be grabbed are attached now (a new pick-up starts). */
  _grabFrom() {
    for (const it of this.surface.items) delete it.grabbedFrom;
  }

  /**
   * The stone stays where it lies on the mat until the hand's fingers close
   * on it partway through the pick-up animation; then it travels with the fist.
   */
  _markGrab(stone) {
    this._grabFrom(); // a stone from an earlier sweep is already in the fist
    const it = this.surface.items.find((i) => i.stone === stone);
    if (it) it.grabbedFrom = stone.mesh.position.clone();
  }

  _touchedLeftover() {
    const k = CONFIG.scatter.touchFactor;
    return this.scene.stones.some((s) =>
      s.onMat && s !== this.ibu &&
      this.pickedFrom.some((p) =>
        Math.hypot(s.mesh.position.x - p.x, s.mesh.position.z - p.z) < (s.radius + p.r) * k));
  }

  // ---- scatter (menabur) ---------------------------------------------------

  /** All five stones back into the hand, ready to scatter. */
  _gather() {
    this.surface.clear();
    for (const s of this.scene.stones) {
      s.setHeld();
      s.setIbu(false);
      this.surface.placeInPalm(s);
    }
    // The thrower sits at the near edge of the mat: the hand slides in from
    // below the screen and stays on that edge until the throw.
    const hand = this.scene.hand;
    const edgeZ = CONFIG.mat.halfDepth - CONFIG.scatter.edgeInset;
    hand.jumpTo(hand.mesh.position.x, edgeZ + 1.2);
    hand.zLock = edgeZ;
    hand.windup = 0;
    this.phase = 'scatter';
  }

  /** Space released: start the throwing swing; stones leave mid-swing. */
  _throw(power) {
    this.throwPower = power;
    this.scene.hand.windup = 0;
    this.scene.hand.swing();
    this.phase = 'throwing';
  }

  /**
   * Throw every stone in the hand forward onto the mat. `power` comes from
   * the Space charge (minPower..maxPower) and sets how fast, and so how
   * far, they go. Each stone gets its own direction and share of the speed.
   */
  _scatter(power) {
    const { minPower, maxPower } = CONFIG.toss;
    const sc = CONFIG.scatter;
    const amount = Math.min(1, Math.max(0, (power - minPower) / (maxPower - minPower)));
    const speed = sc.minSpeed + (sc.maxSpeed - sc.minSpeed) * amount;
    for (const { stone } of this.surface.items) {
      // leave from where the stone is in the swinging fist, fanning out forward (-z)
      const a = (Math.random() * 2 - 1) * sc.angle;
      const [lo, hi] = sc.speedJitter;
      const v = speed * (lo + Math.random() * (hi - lo));
      stone.toss(Math.sin(a) * v, sc.lift * (0.5 + Math.random()), -Math.cos(a) * v);
    }
    this.surface.clear();
    this.scene.hand.snap('open', 0.35); // the fist opens and lets them go
    this.sfx.push('toss');
    this.phase = 'scattering';
  }

  _scatterSettled() {
    const off = this.scene.stones.filter((s) => !this.scene.onMat(s.mesh.position.x, s.mesh.position.z));
    if (off.length) {
      this._emit('bad', 'A stone left the mat! Scatter again');
      this.sfx.push('fail');
      this._gather();
      return;
    }
    this.phase = 'chooseIbu';
    this._emit('info', 'Choose the ibu');
  }

  _catch() {
    const n = this.picked.length;

    if (n > 0 && n < this.required) {
      this._fail(`You must pick up ${this.required} stones in one toss!`);
      return;
    }

    if (!this.surface.placeInPalm(this.ibu)) {
      // Caught, but there's no room for it: it bounces out of the hand
      this.ibu.toss(0.4, 1.2, 0, CONFIG.gravity);
      this._fail('Your hand is full, the ibu fell out!');
      return;
    }
    this.ibu.setHeld();
    this.scene.hand.snap('fist', 0.3); // close on the ibu: everything in the fist
    this.sfx.push('catch');

    if (n === 0) {
      this._emit('info', 'No stones picked up, try again');
      this.phase = 'ready';
      return;
    }

    this.held.push(...this.picked);
    this.picked = [];
    this.score += CONFIG.scoring.catch;
    this.tossIndex++;

    if (this.tossIndex >= this.level.picks.length) {
      this.phase = 'timbangReady';
      this.scene.stones.forEach((s) => s.setHighlight(false));
      this._emit('good', 'Timbang!');
      this.sfx.push('success');
    } else {
      this.phase = 'ready';
      this._emit('good', 'Caught!');
    }
  }

  /** Stage 2: throw every stone up from the palm, slightly scattered. */
  /**
   * Stage 2: throw every stone up from the palm. Each stone gets its own
   * height (shuffled share of the toss x its weight), so they fall in turn.
   */
  _timbangToss(power = 1) {
    const hp = this.scene.hand.mesh.position;
    const { height, spread, heightFactors } = CONFIG.timbang;
    const g = this.gravity;
    const shares = [...heightFactors].sort(() => Math.random() - 0.5);
    const rand = () => (Math.random() * 2 - 1) * spread;
    this.scene.stones.forEach((s, i) => {
      const h = this._heightFor(s, power * shares[i % shares.length], height);
      // launch from where the stone sat in the palm
      const spot = this.surface.items.find((it) => it.stone === s) ?? { x: 0, z: 0 };
      s.mesh.position.set(hp.x + spot.x, CONFIG.hand.height + 0.1, hp.z + spot.z);
      s.toss(rand(), Math.sqrt(2 * g * h), rand(), -g);
    });
    this.surface.clear();
    this.spilled.clear();
    this.scene.hand.snap('open', 0.25);
    this.phase = 'timbangAir';
    this.sfx.push('toss');
  }

  /**
   * A falling stone that comes down on the back of the hand stays where it
   * lands, if there's room. Landing on another stone knocks it off.
   */
  _timbangCatch() {
    const hand = this.scene.hand;
    if (!hand.isBackUp()) return;
    const hp = hand.mesh.position;
    const { catchBelow } = CONFIG.timbang;
    for (const s of this.scene.stones) {
      if (s.state !== 'air' || s.velocity.y >= 0 || this.spilled.has(s)) continue;
      const p = s.mesh.position;
      const dy = p.y - (CONFIG.hand.height + 0.1);
      if (dy > 0 || dy < -catchBelow) continue;

      const result = this.surface.landOnBack(s, p.x - hp.x, p.z - hp.z);
      if (result === 'kept') {
        s.setHeld();
        this.timbangCaught++;
        this.sfx.push('timbangCatch');
      } else if (result === 'blocked') {
        // Hit a stone already there: bounce off sideways and fall
        const away = Math.sign(p.x - hp.x) || 1;
        s.toss(away * 0.6, 1.0, (Math.random() - 0.5) * 0.4, CONFIG.gravity);
        this.spilled.add(s);
        this.sfx.push('pick');
        this._emit('bad', 'No room! A stone fell off');
      }
      // 'missed': not over the hand, keeps falling to the mat
    }
  }

  _timbangResolve() {
    const n = this.timbangCaught;
    if (n === 0) {
      this._fail('No stones on the back of your hand!');
      return;
    }
    const total = this.scene.stones.length;
    this.score += n * CONFIG.scoring.timbangPerStone;
    if (n === total) this.score += CONFIG.scoring.timbangPerfect;
    this.phase = 'done';
    this.sfx.push(n === total ? 'perfect' : 'success');
    this._emit('good', n === total ? `Perfect! ${n}/${total} stones` : `Timbang: ${n}/${total} stones`);
  }

  _fail(reason) {
    this.phase = 'failed';
    this.failReason = reason;
    this.sfx.push('fail');
    // Anything in hand that wasn't secured drops back onto the mat
    this.picked.forEach((s) => { s.toss(0, 0, 0); this.surface.remove(s); });
    this.picked = [];
    this.scene.stones.forEach((s) => s.setHighlight(false));
    this._emit('bad', reason);
  }

  // ---- queries -----------------------------------------------------------

  _canPick() {
    if (this.phase === 'chooseIbu') return true;
    return this.phase === 'air' && this.picked.length < this.required;
  }

  /** Nearest stone lying on the mat within reach of the hand, or null. */
  _stoneUnderHand() {
    const hp = this.scene.aimPoint(); // the mat under the cursor (= under the palm on screen)
    let best = null;
    let bestD = CONFIG.hand.pickRadius * this.reach;
    for (const s of this.scene.stones) {
      if (s.state !== 'ground' || s === this.ibu || this.rejected.has(s)) continue;
      const d = Math.hypot(s.mesh.position.x - hp.x, s.mesh.position.z - hp.z);
      if (d < bestD) { best = s; bestD = d; }
    }
    return best;
  }

  _ibuCatchable() {
    const ibu = this.ibu.mesh.position;
    const hp = this.scene.hand.base; // the palm under the cursor, even mid pick-up
    const { catchRadius, catchAbove, catchBelow, height } = CONFIG.hand;
    const dy = ibu.y - height; // compare to resting palm height, not the dip animation
    return (
      this.ibu.velocity.y < 0 &&
      dy <= catchAbove &&
      dy >= -catchBelow &&
      Math.hypot(ibu.x - hp.x, ibu.z - hp.z) <= catchRadius * this.reach
    );
  }

  // ---- visuals -----------------------------------------------------------

  /**
   * Keep carried stones on the hand, each at its own spot. As the fingers
   * close, palm-up stones are drawn in under them (into the fist) and sink
   * a little, so a clenched stone is wrapped by the fingers, not on show.
   * Anak batu follow the ring/little fingers, the ibu the front fingers.
   */
  _layoutHeld() {
    const hand = this.scene.hand;
    const top = 0.045; // hand surface height above its centre (palm or back)
    const FIST = { x: 0, z: -0.12 }; // where curled fingers close over the palm
    hand.mesh.updateMatrixWorld(true);
    const v = this._tmpV ??= new THREE.Vector3();
    for (const it of this.surface.items) {
      const { stone, x, z, side } = it;
      if (stone.state !== 'held') continue;

      // Being picked up: wait on the mat until the fingers close on it
      if (it.grabbedFrom) {
        if (hand.picking && !hand.grabbed) {
          stone.mesh.position.copy(it.grabbedFrom);
          continue;
        }
        delete it.grabbedFrom;
      }

      if (side === 'back') {
        // flat on the back of the hand: local -y faces up once flipped
        v.set(-x, -(top + stone.restY), z);
      } else {
        // in the palm, drawn into the fist as the fingers close
        const g = stone === this.ibu ? hand.ibuGrip : hand.anakGrip;
        const pull = 0.55 * g;
        v.set(x + (FIST.x - x) * pull, top + stone.restY - 0.03 * g, z + (FIST.z - z) * pull);
      }
      // follow the hand's turn, so a clenched stone stays in the fist palm-down
      stone.mesh.position.copy(hand.mesh.localToWorld(v));
    }
  }

  _emit(type, text) {
    this.events.push({ type, text });
  }
}
