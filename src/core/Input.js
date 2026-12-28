import { CONFIG } from '../config.js';

/**
 * Mouse / trackpad + keyboard:
 *  - move        -> hand position
 *  - left click  -> grab / catch   (or W)
 *  - right click -> flip hand to its back   (or E)
 *  - Space       -> toss: hold to charge, release to throw (longer = higher)
 * Tossing is only ever Space (or the TOSS button): moving the mouse never
 * tosses, so fast aiming can't throw the stones by accident.
 * Ctrl+click is also treated as a right click (macOS convention).
 *
 * Touch (phones / tablets):
 *  - drag a finger on the screen -> hand position (the hand sits a little
 *    above the finger so the finger doesn't hide it); touching does NOT grab
 *  - on-screen GRAB / TOSS / FLIP buttons -> press('grab' | 'toss' | 'flip', down),
 *    wired up by the UI; they behave exactly like W / Space / E
 *
 * Positions are normalized device coords (-1..1).
 * "Pressed"/"released" flags are true for exactly one frame.
 */
const TOUCH_LIFT = 0.14; // NDC: how far above the finger the hand is placed

export class Input {
  constructor(element) {
    this.el = element;
    this.pointer = { x: 0, y: 0 };
    this.left = { down: false, pressed: false, released: false };
    this.right = { down: false, pressed: false, released: false };
    this.tossed = false;  // true for one frame when a toss is released
    this.tossPower = 1;   // set together with `tossed`: minPower..maxPower
    this.chargeStart = null; // performance.now() while Space / TOSS is held
    // Phones and tablets: show the on-screen buttons
    this.isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.dragId = null;   // the finger that steers the hand

    element.addEventListener('contextmenu', (e) => e.preventDefault());
    element.addEventListener('pointermove', (e) => this._onMove(e));
    element.addEventListener('pointerdown', (e) => this._onButton(e, true));
    window.addEventListener('pointerup', (e) => this._onButton(e, false));
    window.addEventListener('pointercancel', (e) => this._onButton(e, false));
    window.addEventListener('keydown', (e) => this._onKey(e, true));
    window.addEventListener('keyup', (e) => this._onKey(e, false));
  }

  _onKey(e, isDown) {
    if (e.target.closest?.('input, textarea')) return; // typing a name / room code
    const key = e.key.toLowerCase();
    if (key === ' ') {
      e.preventDefault(); // stop page scroll / re-clicking a focused button
      if (!e.repeat) this.press('toss', isDown);
      return;
    }
    if (key === 'w') this.press('grab', isDown);
    if (key === 'e') this.press('flip', isDown);
  }

  /**
   * One place for every control, whatever triggered it (keyboard or the
   * on-screen touch buttons): 'grab' = W / left click, 'toss' = Space
   * (hold to charge, release to throw), 'flip' = E / right click.
   */
  press(action, isDown) {
    if (action === 'toss') {
      if (isDown && this.chargeStart === null) this.chargeStart = performance.now();
      if (!isDown && this.chargeStart !== null) {
        this._toss(this.charge);
        this.chargeStart = null;
      }
      return;
    }
    const btn = action === 'grab' ? this.left : action === 'flip' ? this.right : null;
    if (!btn) return;
    if (isDown && !btn.down) btn.pressed = true;
    if (!isDown && btn.down) btn.released = true;
    btn.down = isDown;
  }

  _onMove(e) {
    if (e.pointerType === 'touch' && e.pointerId !== this.dragId) return;
    const rect = this.el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    let y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    if (e.pointerType === 'touch') y = Math.min(1, y + TOUCH_LIFT);

    this.pointer.x = x;
    this.pointer.y = y;
  }

  /** 0..1 while Space / TOSS is held (for the HUD meter), else 0. */
  get charge() {
    if (this.chargeStart === null) return 0;
    return Math.min(1, (performance.now() - this.chargeStart) / 1000 / CONFIG.toss.chargeTime);
  }

  _toss(amount01) {
    const { minPower, maxPower } = CONFIG.toss;
    this.tossed = true;
    this.tossPower = minPower + (maxPower - minPower) * amount01;
  }

  _onButton(e, isDown) {
    if (e.pointerType === 'touch') {
      // A finger on the 3D view steers the hand; it never grabs.
      if (isDown && this.dragId === null && e.target === this.el) {
        this.dragId = e.pointerId;
        this._onMove(e);
      } else if (!isDown && e.pointerId === this.dragId) {
        this.dragId = null;
      }
      return;
    }
    const isRight = e.button === 2 || (e.button === 0 && e.ctrlKey);
    this.press(isRight ? 'flip' : e.button === 0 ? 'grab' : '', isDown);
  }

  /** Call once at the end of every frame to clear one-frame flags. */
  endFrame() {
    this.left.pressed = this.left.released = false;
    this.right.pressed = this.right.released = false;
    this.tossed = false;
  }
}
