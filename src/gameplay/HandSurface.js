import { CONFIG } from '../config.js';

/**
 * What the hand is carrying, and where on the hand each stone sits.
 *
 * The hand has a limited footprint (CONFIG.handSurface): the cupped palm when
 * palm-up, the flat back of the hand plus fingers when flipped. Stones are
 * discs of their real radius and may not overlap, so how many fit depends on
 * the stones' sizes and where they land, not on a fixed number.
 *
 *  - Palm: a new stone rolls into the free spot nearest the centre of the cup.
 *    If there is no room, it can't be held and falls (overflow).
 *  - Back: a stone stays where it lands. It may settle a little to a nearby
 *    free spot; if it lands on another stone or off the edge, it falls.
 *
 * Positions are offsets (x, z) from the hand's centre in metres.
 */
export class HandSurface {
  constructor() {
    this.items = []; // { stone, x, z }
  }

  static radius(stone) {
    return CONFIG.stoneRadius * stone.size;
  }

  get count() {
    return this.items.length;
  }

  has(stone) {
    return this.items.some((i) => i.stone === stone);
  }

  clear() {
    this.items = [];
  }

  remove(stone) {
    this.items = this.items.filter((i) => i.stone !== stone);
  }

  /** Is a stone of radius r centred at (x, z) on the given side's footprint? */
  static onFootprint(side, x, z, r) {
    const f = CONFIG.handSurface[side];
    const m = r * (1 - f.overhang); // how much of the stone must be over the hand
    return x >= f.minX + m && x <= f.maxX - m && z >= f.minZ + m && z <= f.maxZ - m;
  }

  _isFree(x, z, r, ignore = null) {
    const gap = CONFIG.handSurface.contactGap;
    return this.items.every(
      (i) => i.stone === ignore || Math.hypot(i.x - x, i.z - z) >= (r + HandSurface.radius(i.stone)) * gap
    );
  }

  /** Free spot on `side` nearest to (px, pz), searched within `maxDist`. */
  _nearestFree(side, px, pz, r, maxDist = Infinity) {
    const f = CONFIG.handSurface[side];
    const step = 0.01;
    let best = null;
    let bestD = maxDist;
    for (let x = f.minX; x <= f.maxX + 1e-9; x += step) {
      for (let z = f.minZ; z <= f.maxZ + 1e-9; z += step) {
        const d = Math.hypot(x - px, z - pz);
        if (d > bestD) continue;
        if (!HandSurface.onFootprint(side, x, z, r) || !this._isFree(x, z, r)) continue;
        best = { x, z };
        bestD = d;
      }
    }
    return best;
  }

  /**
   * Put a stone in the cupped palm. If there's no gap for it, the stones
   * already there shift around (like closing your hand) to try to make room.
   * Returns false only if it truly doesn't fit: that's an overflow.
   */
  placeInPalm(stone) {
    const c = CONFIG.handSurface.palm.center;
    const spot = this._nearestFree('palm', c[0], c[1], HandSurface.radius(stone));
    if (spot) {
      this.items.push({ stone, side: 'palm', ...spot });
      return true;
    }
    return this._repackPalm([...this.items.map((i) => i.stone), stone]);
  }

  /** Try to fit all `stones` in the palm, biggest first then a few shuffles. */
  _repackPalm(stones) {
    const before = this.items;
    const c = CONFIG.handSurface.palm.center;
    const orders = [[...stones].sort((a, b) => b.size - a.size)];
    for (let k = 0; k < 24; k++) orders.push([...stones].sort(() => Math.random() - 0.5));

    for (const order of orders) {
      this.items = [];
      const ok = order.every((s) => {
        const spot = this._nearestFree('palm', c[0], c[1], HandSurface.radius(s));
        if (spot) this.items.push({ stone: s, side: 'palm', ...spot });
        return !!spot;
      });
      if (ok) return true;
    }
    this.items = before; // nothing fits: keep the old arrangement
    return false;
  }

  /**
   * A stone coming down onto the back of the hand at offset (x, z).
   * Returns 'kept', 'blocked' (hit another stone, no room to settle) or 'missed'.
   */
  landOnBack(stone, x, z) {
    const r = HandSurface.radius(stone);
    if (!HandSurface.onFootprint('back', x, z, r)) return 'missed';
    const spot = this._isFree(x, z, r)
      ? { x, z }
      : this._nearestFree('back', x, z, r, CONFIG.handSurface.settle);
    if (!spot) return 'blocked';
    this.items.push({ stone, side: 'back', ...spot });
    return 'kept';
  }
}
