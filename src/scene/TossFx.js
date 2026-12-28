import * as THREE from 'three';

/**
 * Legend skins' toss effects: whenever a stone leaves the hand it bursts
 * with the skin's theme, trails it through the air with a glow, and pops
 * again when it's caught or lands.
 *
 *  - 'fire' (Semangat Pelita): flames burst from the stone, it flies as a
 *    fireball with a trail of red / orange / yellow sparks rising off it
 *  - 'gold' (Emas Kesultanan): a ring of gold sparkles, the stone glows like
 *    a gold coin and leaves twinkling gold dust that drifts down
 *
 * Works from the stones' state alone (air or not), so watchers in an online
 * match see it too.
 */
const MAX = 420;

const STYLES = {
  fire: {
    size: 0.075,
    colors: [[1, 0.1, 0.02], [1, 0.32, 0.03], [1, 0.55, 0.05], [1, 0.8, 0.12]],
    glow: 0xff5a10, glowSize: 0.36,
    trailRate: 90, trailLife: [0.25, 0.55], trailVel: 0.12, rise: 0.6, twinkle: false,
    burst: 26, burstSpeed: [0.6, 1.3], burstLife: [0.35, 0.7],
  },
  gold: {
    size: 0.05,
    colors: [[1, 0.85, 0.35], [1, 0.95, 0.7], [1, 0.72, 0.18]],
    glow: 0xffc94d, glowSize: 0.3,
    trailRate: 70, trailLife: [0.5, 1.0], trailVel: 0.05, rise: -0.15, twinkle: true,
    burst: 30, burstSpeed: [0.5, 1.0], burstLife: [0.5, 0.9],
  },
};

function softDot() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class TossFx {
  constructor(scene) {
    this.dot = softDot();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.06, map: this.dot, vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 13;
    scene.add(this.points);
    this.parts = Array.from({ length: MAX }, () => ({
      life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), c: [0, 0, 0], twinkle: false,
    }));
    this.next = 0;     // ring-buffer index for new particles
    this.glows = [];   // one glow sprite per stone
    this.wasAir = new Map();
    this.carry = new Map(); // fractional trail particles per stone
    this.scene = scene;
    this.time = 0;
  }

  _spawn(pos, vel, life, color, twinkle) {
    const p = this.parts[this.next];
    this.next = (this.next + 1) % MAX;
    p.p.copy(pos);
    p.v.copy(vel);
    p.max = p.life = life;
    p.c = color;
    p.twinkle = twinkle;
  }

  _burst(pos, st, scale = 1) {
    const v = new THREE.Vector3();
    const n = Math.round(st.burst * scale);
    for (let i = 0; i < n; i++) {
      // spread out in all directions, mostly sideways and up
      v.set(Math.random() - 0.5, Math.random() * 0.8 - 0.1, Math.random() - 0.5).normalize();
      v.multiplyScalar(st.burstSpeed[0] + Math.random() * (st.burstSpeed[1] - st.burstSpeed[0]));
      const life = st.burstLife[0] + Math.random() * (st.burstLife[1] - st.burstLife[0]);
      this._spawn(pos, v, life, st.colors[Math.floor(Math.random() * st.colors.length)], st.twinkle);
    }
  }

  _glow(i) {
    if (!this.glows[i]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      s.renderOrder = 12;
      this.scene.add(s);
      this.glows[i] = s;
    }
    return this.glows[i];
  }

  /** Every frame. `style` = the hand skin's toss effect ('fire' | 'gold' | null). */
  update(dt, stones, style, active = true) {
    this.time += dt;
    const st = active ? STYLES[style] : null;
    const tmp = new THREE.Vector3();
    const vel = new THREE.Vector3();

    stones.forEach((s, i) => {
      const air = s.state === 'air';
      const was = this.wasAir.get(s) ?? false;
      this.wasAir.set(s, air);
      const pos = s.mesh.position;
      const glow = this._glow(i);
      glow.visible = !!st && air;
      if (!st) return;
      if (air && !was) this._burst(pos, st, 1);        // leaves the hand
      if (!air && was) this._burst(pos, st, 0.5);      // caught / lands
      if (!air) return;

      // glow around the flying stone (a fireball / a gold coin), flickering
      glow.material.color.set(st.glow);
      const flick = style === 'fire' ? 0.85 + 0.15 * Math.sin(this.time * 30 + i * 2) : 0.9 + 0.1 * Math.sin(this.time * 8 + i);
      glow.scale.setScalar(st.glowSize * flick);
      glow.position.copy(pos);
      glow.material.opacity = 0.9;

      // trail
      let n = (this.carry.get(s) ?? 0) + st.trailRate * dt;
      for (; n >= 1; n--) {
        tmp.set(pos.x + (Math.random() - 0.5) * 0.05, pos.y + (Math.random() - 0.5) * 0.05, pos.z + (Math.random() - 0.5) * 0.05);
        vel.set((Math.random() - 0.5) * st.trailVel, st.rise * (0.5 + Math.random()), (Math.random() - 0.5) * st.trailVel);
        const life = st.trailLife[0] + Math.random() * (st.trailLife[1] - st.trailLife[0]);
        this._spawn(tmp, vel, life, st.colors[Math.floor(Math.random() * st.colors.length)], st.twinkle);
      }
      this.carry.set(s, n);
    });

    // move and fade every particle
    const pos = this.points.geometry.attributes.position;
    const col = this.points.geometry.attributes.color;
    if (st) this.points.material.size = st.size;
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const p = this.parts[i];
      let b = 0;
      if (p.life > 0) {
        any = true;
        p.life -= dt;
        p.p.addScaledVector(p.v, dt);
        p.v.multiplyScalar(1 - Math.min(1, dt * 2.5)); // air drag
        const t = Math.max(0, p.life / p.max);          // 1 -> 0
        b = p.twinkle ? t * (0.6 + 0.4 * Math.sin(this.time * 25 + i)) : t * t;
      }
      pos.setXYZ(i, p.p.x, p.p.y, p.p.z);
      col.setXYZ(i, b * p.c[0], b * p.c[1], b * p.c[2]);
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.points.visible = any;
  }
}
