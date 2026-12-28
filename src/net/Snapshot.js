/**
 * Live view of another player's turn.
 *
 * The player whose turn it is sends a compact snapshot of their scene ~20
 * times a second (capture). Everyone else applies it to their own scene
 * (RemoteView), easing toward each new snapshot so the motion stays smooth
 * between packets.
 */

const r3 = (v) => Math.round(v * 1000) / 1000;

/** What the active player sends: hand pose, every stone, and the HUD state. */
export function capture(scene, round, session) {
  const h = scene.hand;
  const m = h.mesh;
  return {
    h: [r3(m.position.x), r3(m.position.y), r3(m.position.z), r3(m.rotation.x), r3(m.rotation.z),
      ...h.curls.map(r3)],
    hf: h.flipped ? 1 : 0,
    s: scene.stones.map((s) => {
      const p = s.mesh.position, r = s.mesh.rotation;
      const flags = (s.isIbu ? 1 : 0) | (s.material.emissiveIntensity > 0 ? 2 : 0) | (s.state === 'air' ? 4 : 0);
      return [r3(p.x), r3(p.y), r3(p.z), r3(r.x), r3(r.y), r3(r.z), s.size, flags];
    }),
    lv: round.level.id,
    ti: round.tossIndex,
    ph: round.phase,
    sc: session.score,
    pr: round.prompt?.text ?? '',
  };
}

const PHASES = ['scatter', 'throwing', 'scattering', 'chooseIbu', 'ready', 'air',
  'timbangReady', 'timbangAir', 'done', 'failed'];

/** A finite number clamped to [lo, hi], or the fallback. */
function num(v, lo, hi, fallback = 0) {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

/**
 * Snapshots come from another player's browser, so nothing in them is
 * trusted: wrong shapes are dropped, numbers are clamped to sane ranges,
 * strings are limited and later shown as plain text only.
 */
export function sanitize(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.h) || !Array.isArray(s.s)) return null;
  if (s.h.length < 10 || s.s.length > 5) return null;
  return {
    h: s.h.slice(0, 10).map((v, i) => (i < 3 ? num(v, -5, 5) : i < 5 ? num(v, -7, 7) : num(v, 0, 1))),
    hf: s.hf ? 1 : 0,
    s: s.s.map((d) => (Array.isArray(d) && d.length >= 8
      ? [num(d[0], -5, 5), num(d[1], -1, 5), num(d[2], -5, 5), num(d[3], -50, 50), num(d[4], -50, 50),
        num(d[5], -50, 50), num(d[6], 0.5, 1.5, 1), num(d[7], 0, 7) | 0]
      : null)).filter(Boolean),
    lv: num(s.lv, 1, 4, 1) | 0,
    ti: num(s.ti, 0, 4) | 0,
    ph: PHASES.includes(s.ph) ? s.ph : 'scatter',
    sc: num(s.sc, 0, 1e6) | 0,
    pr: typeof s.pr === 'string' ? s.pr.slice(0, 80) : '',
  };
}

export class RemoteView {
  constructor(scene) {
    this.scene = scene;
    this.snap = null;
    this.fresh = false;
    scene.hand.mesh.visible = true;
  }

  /** Accept a snapshot only if it's well-formed; numbers are clamped, text is cut short. */
  set(raw) {
    const snap = sanitize(raw);
    if (!snap) return;
    this.snap = snap;
    this.fresh = true;
  }

  update(dt) {
    const s = this.snap;
    if (!s) return;
    const { hand, stones } = this.scene;
    const k = Math.min(1, dt * 18);
    const first = this.fresh && !this._seen;
    this._seen = true;

    // Hand
    const m = hand.mesh;
    const lerp = (a, b) => (first ? b : a + (b - a) * k);
    m.position.set(lerp(m.position.x, s.h[0]), lerp(m.position.y, s.h[1]), lerp(m.position.z, s.h[2]));
    m.rotation.x = lerp(m.rotation.x, s.h[3]);
    m.rotation.z = lerp(m.rotation.z, s.h[4]);
    hand.flipped = !!s.hf;
    hand.ghost = !['scatter', 'throwing'].includes(s.ph);
    hand.updateGhost(dt);
    hand.setCurls(hand.curls.map((c, i) => lerp(c, s.h[5 + i])));

    // Stones
    s.s.forEach((d, i) => {
      const st = stones[i];
      if (!st) return;
      const p = st.mesh.position;
      const far = Math.hypot(p.x - d[0], p.y - d[1], p.z - d[2]) > 0.6; // teleport, don't glide
      if (first || far) p.set(d[0], d[1], d[2]);
      else p.set(p.x + (d[0] - p.x) * k, p.y + (d[1] - p.y) * k, p.z + (d[2] - p.z) * k);
      st.mesh.rotation.set(d[3], d[4], d[5]);
      if (st.size !== d[6]) {
        st.size = d[6];
        st.mesh.scale.setScalar(d[6]);
      }
      st.setIbu(!!(d[7] & 1));
      st.setHighlight(!!(d[7] & 2));
      st.state = d[7] & 4 ? 'air' : 'ground'; // drives the landing rings
    });
    this.scene._updateMarkers();
  }
}

