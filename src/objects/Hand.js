import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG } from '../config.js';
import { palmTexture, hennaTexture, batikTexture, batikSleeveTexture, pelikatTexture, songketTexture, leatherTexture,
  awanLaratTexture, flameTexture, pelikatGloveTexture, songketGlowTexture, awanGoldTexture, awanGoldGlowTexture,
  haloTexture, flameArmTexture } from '../utils/textures.js';

const DIP_TIME = 0.18;   // seconds for the reach-down-and-back animation
const DIP_DEPTH = 0.45;  // how far the hand dips toward the mat
const PICK_TIME = 0.34;  // seconds for a full pick-up: turn over, grab, come back
const PICK_DEPTH = 0.5;  // how low the hand goes to grab a stone off the mat
const GRAB_AT = 0.38;    // point in the pick-up where the open fingers clench

// Skin patterns, made once and shared (see gameplay/skins.js)
const PATTERNS = { henna: hennaTexture, batik: batikTexture, batikSleeve: batikSleeveTexture, pelikat: pelikatTexture, songket: songketTexture, leather: leatherTexture,
  awan: awanLaratTexture, flame: flameTexture, pelikatGlove: pelikatGloveTexture, songketGlow: songketGlowTexture,
  awanGold: awanGoldTexture, awanGoldGlow: awanGoldGlowTexture, halo: haloTexture, flameArm: flameArmTexture };
const patternCache = {};
const pattern = (name) => {
  if (!(name in patternCache)) patternCache[name] = PATTERNS[name]?.() ?? null;
  return patternCache[name];
};
const DEFAULT_LOOK = { skin: 0xc98b62, nail: 0xf1cfc0, rough: 0.55 };
const FX_COUNT = 110; // particles for Legend skins
// Particle styles: twinkle = sparkle in place, rise = drift up and fade; mix = share that rise
const FX = {
  glint:   { rate: 14, kind: 'twinkle', life: { twinkle: [0.35, 0.65] }, up: [0, 0], color: [1, 0.9, 0.55] },
  embers:  { rate: 30, kind: 'rise', life: { rise: [0.8, 1.6] }, up: [0.25, 0.55], color: [1, 0.45, 0.08] },
  // Semangat Pelita: the whole hand and forearm ablaze, sparks in red, orange and yellow
  blaze:   { rate: 110, kind: 'rise', on: 'handArm', life: { rise: [0.45, 1] }, up: [0.3, 0.75],
    colors: [[1, 0.12, 0.02], [1, 0.4, 0.04], [1, 0.62, 0.06], [1, 0.85, 0.15]], size: 0.05 },
  aura:    { rate: 16, kind: 'rise', life: { rise: [1, 1.6] }, up: [0.12, 0.24], color: [0.9, 0.12, 0.05] },
  royal:   { rate: 34, mix: 0.45, life: { twinkle: [0.3, 0.6], rise: [1, 1.8] }, up: [0.1, 0.25], color: [1, 0.82, 0.35] },
  songket: { rate: 12, kind: 'twinkle', on: 'sleeve', life: { twinkle: [0.3, 0.55] }, up: [0, 0], color: [1, 0.85, 0.45] },
};

/** Soft round dot for particles (null in headless tests). */
function dotTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// How much each finger joint bends at full curl (radians): knuckle, middle, tip
const JOINT_CURL = [0.9, 1.1, 0.7];

/**
 * Hand poses as per-finger curl, 0 = straight, 1 = tight fist.
 * Order: [index, middle, ring, little, thumb].
 *
 * They follow how people actually play: the "anak batu" already picked are
 * kept clenched by the ring and little fingers, while the index and middle
 * fingers (with the thumb) open and close to throw and catch the ibu.
 */
export const POSES = {
  open:     [0, 0, 0, 0, 0],                 // throw / release everything
  relaxed:  [0.15, 0.15, 0.18, 0.2, 0.1],    // empty hand
  cupped:   [0.35, 0.35, 0.4, 0.45, 0.3],    // stones resting loose in the palm
  fist:     [1, 1, 1, 1, 0.9],               // everything clenched
  holdAnak: [0.45, 0.55, 1, 1, 0.5],         // anak batu clenched, ibu sitting on top
  release:  [0, 0.05, 1, 1, 0.25],           // flick the ibu up, keep the anak batu
  receive:  [0.08, 0.12, 1, 1, 0.15],        // open front fingers to catch, anak still held
};

/**
 * Procedural right hand built from primitives (no model file needed).
 *
 * Layout: palm centred on the origin, fingers point away from the camera (-z),
 * forearm runs toward the camera (+z). Palm-up by default; flipping rolls the
 * whole group around z so the back of the hand (with nails) faces up.
 *
 * Each finger is a chain of three segments on nested pivots, so bending a
 * joint also carries the segments after it, like a real finger.
 */
const GHOST_OPACITY = 0.35; // how see-through the hand is during play
const OUTLINE = { color: 0x3b1f0e, opacity: 0.9, width: 0.007 }; // see-through hand's silhouette (m)

/**
 * Silhouette line for the see-through hand: every skin part gets a slightly
 * fattened copy (pushed out along its normals). The stencil buffer keeps only
 * the rim outside the hand (the hand marks its pixels first), and draws each
 * rim pixel once, so overlapping fingers don't make dark spots or inner lines.
 */
function outlineMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(OUTLINE.color) },
      opacity: { value: 0 },
      width: { value: OUTLINE.width },
    },
    vertexShader: /* glsl */ `
      uniform float width;
      void main() {
        // push out along the normal in view space, so scaled parts stay even
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * vec4(p.xyz + n * width, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float opacity;
      void main() { gl_FragColor = vec4(color, opacity); }`,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    stencilWrite: true,
    stencilRef: 0,
    stencilFunc: THREE.EqualStencilFunc,      // only where nothing of the hand is yet
    stencilZPass: THREE.IncrementStencilOp,   // and only once per pixel
  });
}

export class Hand {
  /** Reflections for metal skins (set by GameScene once there is a renderer). */
  static envMap = null;

  constructor() {
    this.mesh = new THREE.Group();

    this.skin = new THREE.MeshPhysicalMaterial({
      color: 0xc98b62,
      roughness: 0.55,
      sheen: 0.6,
      sheenColor: new THREE.Color(0xffc4a3),
      sheenRoughness: 0.5,
    });
    const nailMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1cfc0, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2,
    });
    this.nailMat = nailMat;

    this._buildPalm();
    this._buildForearm();

    // Fingers: x position at the knuckle, knuckle z (the knuckle line arcs),
    // segment lengths, base radius, and a small fan angle.
    this.fingers = [
      { x: 0.135,  z: -0.185, lens: [0.095, 0.06, 0.05],  r: 0.034, yaw: -0.06 }, // index
      { x: 0.045,  z: -0.2,   lens: [0.105, 0.07, 0.055], r: 0.035, yaw: -0.01 }, // middle
      { x: -0.045, z: -0.193, lens: [0.1, 0.065, 0.052],  r: 0.033, yaw: 0.04 },  // ring
      { x: -0.13,  z: -0.17,  lens: [0.08, 0.05, 0.045],  r: 0.029, yaw: 0.1 },   // little
    ].map((f) => this._buildFinger(f, nailMat));

    // Thumb: starts low on the palm by the wrist, splays out and forward
    this.thumb = this._buildFinger(
      { x: 0.17, z: 0.02, lens: [0.08, 0.065, 0.055], r: 0.04, yaw: -0.75 },
      nailMat
    );
    this.thumb.pivots[0].rotation.z = 0.35; // turn the thumb pad toward the palm

    this.mesh.traverse((o) => { if (o.isMesh && o.material !== this.palmFaceMat) o.castShadow = true; });

    // See-through ("ghost") once play starts, so the stones under the hand
    // stay visible. Solid during the opening scatter (setGhost).
    this.ghost = false;
    this.opacity = 1;
    for (const m of [this.skin, this.armMat, this.nailMat, this.palmFaceMat]) Hand._handMaterial(m);
    this.accMats = [];      // materials of the current skin's sleeve / bangles / ring
    this.palmFaceOn = true; // palm creases (hidden under gloves, gold, …)
    this.outlineMat = outlineMaterial();
    this.outlineMat.visible = false;
    const parts = [];
    this.mesh.traverse((o) => { if (o.isMesh) parts.push(o); });
    for (const o of parts) {
      o.renderOrder = 10; // the hand first …
      if (o.material !== this.skin && o.material !== this.armMat) continue;
      const rim = new THREE.Mesh(o.geometry, this.outlineMat);
      rim.renderOrder = 11; // … then its outline
      o.add(rim);
    }

    this.target = new THREE.Vector2();
    this.base = new THREE.Vector3(0, CONFIG.hand.height, 0); // where the hand follows the pointer
    this.zLock = null;   // number: hand held at this z (the mat's edge while scattering)
    this.windup = 0;     // 0..1 how far the throw is wound back (set while Space is held)
    this._windup = 0;    // smoothed
    this.swingTimer = 0;
    this.flipped = false;
    this.dipTimer = 0;
    this.pickTimer = 0;
    this.curls = [...POSES.relaxed];   // current per-finger curl
    this.pose = POSES.relaxed;         // what the fingers are moving toward
    this.snapPose = null;              // short override (a grab or a throw)
    this.snapTimer = 0;
    this.time = Math.random() * 10;

    // Legend skins: particles in world space (added to the scene on first use)
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FX_COUNT * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FX_COUNT * 3), 3));
    this.fxPoints = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.035, map: dotTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.fxPoints.frustumCulled = false;
    this.fxPoints.renderOrder = 12;
    this.fxParts = Array.from({ length: FX_COUNT }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.fx = null;
    this._fxSpawn = 0;
  }

  /** Shared setup for every material that is part of the hand (see-through + outline stencil). */
  static _handMaterial(m) {
    m.transparent = true;
    // mark the hand's pixels so the outline is drawn only around it
    m.stencilWrite = true;
    m.stencilRef = 1;
    m.stencilFunc = THREE.AlwaysStencilFunc;
    m.stencilZPass = THREE.ReplaceStencilOp;
    return m;
  }

  // ---- skins --------------------------------------------------------------------

  /** Dress the hand in a skin from gameplay/skins.js. */
  applySkin(skin) {
    const L = { ...DEFAULT_LOOK, ...(skin?.look ?? {}) };
    this.skinId = skin?.id ?? 'biasa';
    const metal = L.metal ?? 0;
    const map = L.map ? pattern(L.map) : null;

    // Skin material
    const s = this.skin;
    s.map = map;
    s.color.set(map ? 0xffffff : L.skin);
    s.metalness = metal ? 0.75 : 0;
    s.roughness = L.rough;
    s.sheen = metal || map ? 0 : 0.6;
    s.envMap = metal ? Hand.envMap : null;
    s.envMapIntensity = 1.2;
    s.emissive.set(L.emissive ?? 0x000000);
    s.emissiveMap = L.emissiveMap ? pattern(L.emissiveMap) : null; // only the pattern glows
    s.emissiveIntensity = L.emissiveIntensity ?? 0;
    s.needsUpdate = true;
    this.baseEmissive = s.emissiveIntensity;
    this.nailMat.color.set(L.nail);
    this.palmFaceOn = !L.hidePalm;
    // Forearm: same as the hand, except under a glove (bare skin from the wrist)
    this.armMat.copy(s);
    if (L.armMap) { // its own tiling of the pattern (the arm is long)
      this.armMat.map = pattern(L.armMap);
      if (L.emissiveMap) this.armMat.emissiveMap = this.armMat.map;
    }
    if (L.glove) {
      const a = this.armMat;
      a.map = null;
      a.color.set(DEFAULT_LOOK.skin);
      a.metalness = 0;
      a.roughness = DEFAULT_LOOK.rough;
      a.sheen = 0.6;
      a.envMap = null;
      a.emissiveIntensity = 0;
      a.emissiveMap = null;
      a.needsUpdate = true;
    }
    this.outlineMat.uniforms.color.value.set(L.outline ?? OUTLINE.color);

    this.shimmer = null;
    if (this.halo) { this.halo.material.dispose(); this.halo.removeFromParent(); this.halo = null; }

    // Accessories: rebuilt for each skin
    if (this.accessories) {
      this.accessories.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      this.accessories.removeFromParent();
    }
    (this.accExtras ?? []).forEach((o) => { o.geometry.dispose(); o.removeFromParent(); }); // ring on the finger
    this.accExtras = [];
    this.accMats.forEach((m) => m.dispose());
    this.accMats = [];
    this.accessories = new THREE.Group();
    this.mesh.add(this.accessories);
    const mat = (opts) => {
      const m = Hand._handMaterial(new THREE.MeshStandardMaterial({ roughness: 0.5, ...opts }));
      if (opts.metalness) { m.envMap = Hand.envMap; m.roughness = opts.roughness ?? 0.28; }
      this.accMats.push(m);
      return m;
    };
    const add = (mesh, parent = this.accessories) => {
      mesh.renderOrder = 10;
      mesh.castShadow = true;
      parent.add(mesh);
      if (parent !== this.accessories && !this.accessories.getObjectById(parent.id)) this.accExtras.push(mesh);
      return mesh;
    };
    // Forearm: radius ~0.13 at the wrist, flattened (like the arm mesh)
    const onArm = (mesh, z) => {
      mesh.position.set(-0.01, -0.005, z);
      mesh.scale.y = 0.64;
      return mesh;
    };

    if (L.sleeve) {
      const len = L.sleeve.short ? 0.36 : 1.15;
      const tex = pattern(L.sleeve.tex);
      const geo = new THREE.CylinderGeometry(0.142, 0.135, len, 28, 1, true);
      const sleeve = add(new THREE.Mesh(geo, mat({ map: tex, color: tex ? 0xffffff : 0x7a3020, roughness: 0.8, side: THREE.DoubleSide })));
      sleeve.rotation.x = Math.PI / 2;
      sleeve.scale.set(1, 1, 0.66);
      sleeve.position.set(-0.01, -0.005, 0.3 + len / 2);
      if (L.sleeve.glow) { // gold threads that catch the light (updateFx)
        const m = sleeve.material;
        m.emissive.set(L.sleeve.glow.color);
        m.emissiveMap = pattern(L.sleeve.glow.map);
        this.shimmer = { mat: m, base: L.sleeve.glow.intensity ?? 1 };
      }
      if (L.sleeve.studs) { // two rings of copper studs around the bracer
        const studMat = mat({ color: L.sleeve.studs, metalness: 1 });
        for (const z of [0.36, 0.6]) {
          const ring = add(onArm(new THREE.Group(), z));
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            const stud = add(new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), studMat), ring);
            stud.position.set(Math.cos(a) * 0.145, Math.sin(a) * 0.145, 0);
          }
        }
      }
      if (L.sleeve.cuff) {
        const c = L.sleeve.cuff;
        add(onArm(new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.016, 10, 36),
          mat({ color: c.color, metalness: c.metal ?? 0 })), 0.3));
      }
    }
    for (const b of L.bangles ?? []) {
      if (b.beads) {
        const ring = add(onArm(new THREE.Group(), b.z));
        const n = 18;
        const beadMats = b.beads.map((col) => mat({ color: col, roughness: 0.25 }));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const bead = add(new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), beadMats[i % beadMats.length]), ring);
          bead.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0);
        }
      } else {
        add(onArm(new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.013, 10, 36),
          mat({ color: b.color, metalness: b.metal ?? 0 })), b.z));
      }
    }
    // A warrior's red cloth tied round the wrist; the two loose ends sway (updateFx)
    this.ribbons = [];
    if (L.ribbon) {
      const cloth = mat({ color: L.ribbon, roughness: 0.9, side: THREE.DoubleSide });
      add(onArm(new THREE.Mesh(new THREE.TorusGeometry(0.143, 0.02, 8, 36), cloth), 0.7));
      for (const side of [-1, 1]) {
        const pivot = add(new THREE.Group());
        pivot.position.set(side * 0.13, -0.02, 0.7);
        const geo = new THREE.PlaneGeometry(0.05, 0.26);
        geo.translate(0, -0.13, 0); // hang from the top edge
        const tail = add(new THREE.Mesh(geo, cloth), pivot);
        tail.rotation.y = Math.PI / 2;
        this.ribbons.push({ pivot, side, phase: Math.random() * 6 });
      }
    }

    if (L.ring) {
      // on the index finger's first segment (follows it as the finger curls)
      const seg = this.fingers[0].pivots[0];
      const band = add(new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 24),
        mat({ color: L.ring.color, metalness: 1 })), seg);
      band.position.set(0, 0, -0.065);
      band.scale.y = 0.86;
      if (L.ring.gem) {
        const gem = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.016),
          mat({ color: L.ring.gem, roughness: 0.1, emissive: L.ring.gem, emissiveIntensity: 0.35 })), seg);
        gem.position.set(0, -0.044, -0.065); // on the back of the finger
      }
    }

    // Legend halo: a soft glow around the hand
    if (L.halo) {
      const h = new THREE.Sprite(new THREE.SpriteMaterial({
        map: pattern('halo'), color: L.halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      h.userData = { base: 0.55, size: 0.95 };
      h.position.set(0, 0, -0.08);
      h.renderOrder = 9;
      this.mesh.add(h);
      this.halo = h;
    }

    // Particles (on the hand) and the Legend toss effect (on thrown stones, scene/TossFx.js)
    this.fx = L.fx ?? null;
    this.tossFx = L.tossFx ?? null;
    this.fxParts.forEach((p) => { p.life = 0; p.c = null; });
  }

  /** Legend sparkles / embers, every frame in every view (world space). */
  updateFx(dt) {
    for (const r of this.ribbons ?? []) { // cloth ends sway with the hand's movement
      r.pivot.rotation.x = 0.25 + Math.sin(this.time * 2.2 + r.phase) * 0.18;
      r.pivot.rotation.z = r.side * (0.25 + Math.sin(this.time * 1.7 + r.phase) * 0.12);
    }
    // Glows: the flame flickers, gold breathes, songket's threads catch the light now and then
    if (this.baseEmissive) {
      const k = this.fx === 'embers' || this.fx === 'blaze' ? 0.85 + 0.15 * Math.sin(this.time * 5 + Math.sin(this.time * 13))
        : this.fx === 'royal' ? 0.55 + 0.45 * Math.sin(this.time * 2) ** 2 : 1;
      this.skin.emissiveIntensity = this.baseEmissive * k;
      if (this.armMat.emissiveMap || this.armMat.emissiveIntensity) this.armMat.emissiveIntensity = this.baseEmissive * k;
    }
    if (this.shimmer) {
      const wave = (Math.sin(this.time * 1.6) * 0.5 + 0.5) ** 3;
      this.shimmer.mat.emissiveIntensity = this.shimmer.base * (0.35 + 0.65 * wave);
    }
    if (this.halo) {
      const h = this.halo;
      h.material.opacity = h.userData.base * (0.75 + 0.25 * Math.sin(this.time * 2.4)) * this.opacity; // fainter in play
      h.scale.setScalar(h.userData.size * (1 + 0.05 * Math.sin(this.time * 1.7)));
    }

    const pts = this.fxPoints;
    if (!pts.parent && this.mesh.parent) this.mesh.parent.add(pts);
    pts.visible = !!this.fx && this.mesh.visible;
    if (!pts.visible) return;
    const style = FX[this.fx] ?? FX.embers;
    pts.material.size = style.size ?? 0.035;
    const pos = pts.geometry.attributes.position;
    const col = pts.geometry.attributes.color;
    this._fxSpawn += dt * style.rate;
    const local = new THREE.Vector3();
    for (let i = 0; i < FX_COUNT; i++) {
      const p = this.fxParts[i];
      if (p.life <= 0 && this._fxSpawn >= 1) {
        this._fxSpawn -= 1;
        p.kind = style.mix ? (Math.random() < style.mix ? 'rise' : 'twinkle') : style.kind;
        if (style.on === 'handArm' && Math.random() < 0.55) { // along the forearm
          const a = Math.random() * Math.PI * 2;
          local.set(Math.cos(a) * 0.13 - 0.01, Math.sin(a) * 0.085, 0.2 + Math.random() * 1.1);
        } else if (style.on === 'sleeve') { // on the songket sleeve's surface
          const a = Math.random() * Math.PI * 2;
          local.set(Math.cos(a) * 0.15 - 0.01, Math.sin(a) * 0.095, 0.32 + Math.random() * 0.95);
        } else { // somewhere over the hand / wrist
          local.set((Math.random() - 0.5) * 0.32, (Math.random() - 0.3) * 0.08, -0.3 + Math.random() * 0.75);
        }
        p.p.copy(this.mesh.localToWorld(local));
        const [lo, hi] = style.life[p.kind];
        p.max = p.life = lo + Math.random() * (hi - lo);
        const up = p.kind === 'twinkle' ? 0 : style.up[0] + Math.random() * (style.up[1] - style.up[0]);
        p.v.set((Math.random() - 0.5) * 0.08, up, (Math.random() - 0.5) * 0.08);
        p.c = style.colors ? style.colors[Math.floor(Math.random() * style.colors.length)] : style.color;
      }
      let bright = 0;
      if (p.life > 0) {
        p.life -= dt;
        p.p.addScaledVector(p.v, dt);
        const t = Math.max(0, p.life / p.max); // 1 -> 0
        bright = p.kind === 'twinkle' ? Math.sin(t * Math.PI) : t * t;
      }
      pos.setXYZ(i, p.p.x, p.p.y, p.p.z);
      const c = p.c ?? style.color ?? style.colors[0];
      col.setXYZ(i, bright * c[0], bright * c[1], bright * c[2]);
    }
    pos.needsUpdate = col.needsUpdate = true;
  }


  /**
   * Skins screen: the hand turns slowly palm-up / palm-down so both sides
   * can be seen. `x` = where it sits (left of the panel on wide screens).
   */
  showcase(dt, x = 0) {
    this.time += dt;
    this.flipped = false;
    this.ghost = false;
    this.updateGhost(1);
    this.mesh.position.set(x, 0.55 + Math.sin(this.time * 1.3) * 0.02, 0.05);
    this.mesh.rotation.set(-0.25, Math.sin(this.time * 0.5) * 0.35, (1 - Math.cos(this.time * 0.6)) * 0.5 * Math.PI);
    const k = Math.min(1, dt * 6);
    this.curls = this.curls.map((c, i) => c + (POSES.relaxed[i] - c) * k);
    this._applyFingers();
  }

  _buildPalm() {
    // Rounded block, narrowed toward the wrist and thinned toward the fingers
    const geo = new RoundedBoxGeometry(0.36, 0.085, 0.38, 4, 0.04);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);                       // -0.19 (fingers) .. +0.19 (wrist)
      const t = (z + 0.19) / 0.38;                 // 0 at fingers, 1 at wrist
      pos.setX(i, pos.getX(i) * (1 - 0.18 * t));
      pos.setY(i, pos.getY(i) * (0.85 + 0.2 * t));
    }
    geo.computeVertexNormals();
    this.mesh.add(new THREE.Mesh(geo, this.skin));

    // Thumb mound (thenar) on the thumb side near the wrist
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), this.skin);
    mound.scale.set(0.9, 0.5, 1.2);
    mound.position.set(0.1, 0.012, 0.08);
    this.mesh.add(mound);

    // Lighter palm skin with creases, only visible palm-up
    this.palmFaceMat = new THREE.MeshStandardMaterial({
      map: palmTexture(), color: 0xe9b997, transparent: true, roughness: 0.7,
      polygonOffset: true, polygonOffsetFactor: -2,
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.34), this.palmFaceMat);
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.046;
    this.mesh.add(face);
  }

  _buildForearm() {
    const geo = new THREE.CylinderGeometry(0.105, 0.13, 1.4, 24, 1);
    // Own material: a glove skin covers the hand but leaves the arm bare
    this.armMat = this.skin.clone();
    const arm = new THREE.Mesh(geo, this.armMat);
    arm.rotation.x = Math.PI / 2;
    arm.scale.set(1, 1, 0.62);                    // flatter than round, like a wrist
    arm.position.set(-0.01, -0.005, 0.18 + 0.7);
    this.mesh.add(arm);
  }

  _buildFinger({ x, z, lens, r, yaw }, nailMat) {
    const root = new THREE.Group();
    root.position.set(x, 0.005, z);
    root.rotation.y = yaw;
    this.mesh.add(root);

    const pivots = [];
    let parent = root;
    lens.forEach((len, i) => {
      const radius = r * (1 - i * 0.12);         // taper toward the tip
      const pivot = new THREE.Group();
      parent.add(pivot);

      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(radius, len, 4, 10), this.skin);
      seg.rotation.x = Math.PI / 2;               // lay the capsule along -z
      seg.position.z = -len / 2;
      seg.scale.set(1, 1, 0.85);                  // slightly flattened, like a real finger
      pivot.add(seg);

      // next joint sits at the end of this segment
      const next = new THREE.Group();
      next.position.z = -len;
      pivot.add(next);

      if (i === lens.length - 1) {
        // Nail on the back of the tip (underneath while palm-up)
        const nail = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.85, 14), nailMat);
        nail.scale.set(1, 1.3, 1);
        nail.rotation.x = Math.PI / 2;
        nail.position.set(0, -radius * 0.86, -len * 0.45);
        pivot.add(nail);
      }

      pivots.push(pivot);
      parent = next;
    });

    return { root, pivots };
  }

  reset() {
    this.flipped = false;
    this.dipTimer = 0;
    this.pickTimer = 0;
    this.curls = [...POSES.relaxed];
    this.pose = POSES.relaxed;
    this.snapPose = null;
    this.snapTimer = 0;
    this.mesh.position.set(0, CONFIG.hand.height, 0);
    this.base.set(0, CONFIG.hand.height, 0);
    this.zLock = null;
    this.windup = this._windup = 0;
    this.swingTimer = 0;
    this.mesh.rotation.set(0, 0, 0);
  }

  setTarget(x, z) {
    this.target.set(x, z);
  }

  /** Put the hand somewhere at once (no smoothing), e.g. off-screen to slide in. */
  jumpTo(x, z) {
    this.base.set(x, CONFIG.hand.height, z);
    this.mesh.position.set(x, CONFIG.hand.height, z);
  }

  toggleFlip() {
    this.flipped = !this.flipped;
  }

  /** The pose the fingers should settle into (name from POSES). */
  setPose(name) {
    this.pose = POSES[name] ?? POSES.relaxed;
  }

  /** Briefly force a pose (e.g. snap shut on a catch), then go back to setPose's. */
  snap(name, seconds = 0.2) {
    this.snapPose = POSES[name];
    this.snapTimer = seconds;
  }

  /** How clenched the fingers holding the anak batu are (ring + little), 0..1. */
  get anakGrip() {
    return (this.curls[2] + this.curls[3]) / 2;
  }

  /** How closed the front fingers holding the ibu are (index + middle), 0..1. */
  get ibuGrip() {
    return (this.curls[0] + this.curls[1]) / 2;
  }

  /** True once the flip animation has (mostly) turned the back of the hand up. */
  isBackUp() {
    return this.flipped && Math.abs(this.mesh.rotation.z - Math.PI) < 0.4;
  }

  /**
   * Pick a stone up off the mat the way a player does: turn the hand over
   * (palm down), reach down with the fingers open, clench around the stone,
   * then come back up turning palm-up again, ready to catch.
   */
  /** Reach down (to the stone at `at` {x, z}, if given) and grab. */
  pickup(at = null) {
    this.pickTimer = PICK_TIME;
    this.pickAt = at ? { x: at.x, z: at.z } : null;
  }

  get picking() {
    return this.pickTimer > 0;
  }

  /** 0..1 through the current pick-up (1 when not picking). */
  get pickPhase() {
    return this.picking ? 1 - this.pickTimer / PICK_TIME : 1;
  }

  /** True once the fingers have closed on the stone being picked up. */
  get grabbed() {
    return this.pickPhase >= GRAB_AT;
  }

  /** Throwing swing: from the wound-back position, sweep forward and up. */
  swing() {
    this.swingTimer = CONFIG.scatter.swingTime;
  }

  get swinging() {
    return this.swingTimer > 0;
  }

  /** 0..1 through the throwing swing (1 when not swinging). */
  get swingPhase() {
    return this.swinging ? 1 - this.swingTimer / CONFIG.scatter.swingTime : 1;
  }

  /** Quick reach down to the mat with a grab (visual only). */
  dip() {
    this.dipTimer = DIP_TIME;
  }

  /** Fade toward see-through while `ghost` and over the mat. Call every frame. */
  updateGhost(dt) {
    const p = this.mesh.position;
    const overMat = Math.abs(p.x) < CONFIG.mat.halfWidth + 0.25 && Math.abs(p.z) < CONFIG.mat.halfDepth + 0.25;
    const to = this.ghost && overMat ? GHOST_OPACITY : 1;
    this.opacity += (to - this.opacity) * Math.min(1, dt * 8);
    if (Math.abs(this.opacity - to) < 0.005) this.opacity = to;
    for (const m of [this.skin, this.armMat, this.nailMat, ...this.accMats]) m.opacity = this.opacity;
    this.palmFaceMat.opacity = this.palmFaceOn ? this.opacity : 0;
    // Solid: normal depth. See-through: don't hide the stones behind / inside it
    const solid = this.opacity > 0.99;
    for (const m of [this.skin, this.armMat, this.nailMat, ...this.accMats]) m.depthWrite = solid;
    // Outline fades in with the see-through look
    const ghost01 = (1 - this.opacity) / (1 - GHOST_OPACITY);
    this.outlineMat.uniforms.opacity.value = OUTLINE.opacity * ghost01;
    this.outlineMat.visible = ghost01 > 0.02;
  }

  update(dt) {
    this.time += dt;
    this.updateGhost(dt);
    const k = CONFIG.hand.followSmoothing;
    const prevX = this.mesh.position.x;
    // Follow the pointer; while scattering the hand stays at the mat's edge
    // and can only slide left/right along it.
    const tz = this.zLock ?? this.target.y;
    const tx = this.zLock === null ? this.target.x
      : THREE.MathUtils.clamp(this.target.x, -CONFIG.mat.halfWidth + 0.3, CONFIG.mat.halfWidth - 0.3);
    this.base.x += (tx - this.base.x) * k;
    this.base.z += (tz - this.base.z) * k;

    // Throw: wind back while charging, then swing forward on release
    const sc = CONFIG.scatter;
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    const sp = this.swingPhase;
    const swing = this.swinging ? Math.sin(Math.PI * sp) : 0;            // 0 -> 1 -> 0
    const windTo = this.swinging ? this._windup * (1 - smooth(0, 0.35, sp)) : this.windup;
    this._windup += (windTo - this._windup) * Math.min(1, dt * (this.swinging ? 30 : 10));
    const backZ = this._windup * sc.windupBack - swing * sc.swingForward;
    const liftY = this._windup * 0.12 + swing * 0.15;
    // wrist cocked back while winding up, snapping forward through the swing
    this.mesh.rotation.x = -0.55 * this._windup + 0.45 * swing;

    this.mesh.position.x = this.base.x;
    this.mesh.position.z = this.base.z + backZ;

    this.dipTimer = Math.max(0, this.dipTimer - dt);
    const dipPhase = this.dipTimer / DIP_TIME; // 1 -> 0
    const dip = Math.sin(dipPhase * Math.PI) * DIP_DEPTH;

    // Pick-up: "down" goes 0 -> 1 (turned over, at the mat) -> 0 (back up)
    this.pickTimer = Math.max(0, this.pickTimer - dt);
    const p = this.pickPhase;
    const down = this.picking ? smooth(0, 0.3, p) * (1 - smooth(0.62, 1, p)) : 0;
    // ... and over to the stone: on screen the palm sits above where you aim,
    // so the hand reaches across to the stone, then comes back
    if (this.picking && this.pickAt) {
      this.mesh.position.x += (this.pickAt.x - this.base.x) * down;
      this.mesh.position.z += (this.pickAt.z - this.base.z) * down;
    }
    this.mesh.position.y = CONFIG.hand.height - Math.max(dip, down * PICK_DEPTH) + liftY;

    // Roll toward palm-up / back-of-hand, plus a slight lean into sideways motion
    const lean = THREE.MathUtils.clamp((this.mesh.position.x - prevX) * -4, -0.2, 0.2);
    if (this.picking) {
      // turn the palm to face the mat while reaching down, and back again
      this.mesh.rotation.z = Math.PI * down + lean * (1 - down);
    } else {
      const targetRotZ = (this.flipped ? Math.PI : 0) + lean;
      this.mesh.rotation.z += (targetRotZ - this.mesh.rotation.z) * Math.min(1, dt * 12);
    }

    // Fingers move toward the current pose. A pick-up wins (open to reach,
    // then clench), then a snap (grab / throw); on the back of the hand they
    // lie flat so stones can sit there.
    this.snapTimer = Math.max(0, this.snapTimer - dt);
    let target = this.snapTimer > 0 ? this.snapPose : this.pose;
    if (this.flipped) target = POSES.open;
    if (this.picking) target = p < GRAB_AT ? POSES.open : POSES.fist;
    for (let i = 0; i < 5; i++) {
      const closing = target[i] > this.curls[i];
      const rate = this.picking ? 34 : closing ? 26 : 16; // clench fast, open a little slower
      this.curls[i] += (target[i] - this.curls[i]) * Math.min(1, dt * rate);
    }

    this._applyFingers();
  }

  /** Set finger curls directly (used to mirror another player's hand online). */
  setCurls(curls) {
    this.curls = curls;
    this._applyFingers();
  }

  _applyFingers() {
    this.fingers.forEach((f, i) => {
      const idle = this.flipped ? 0 : Math.sin(this.time * 1.3 + i * 0.9) * 0.03; // subtle life
      f.pivots.forEach((p, j) => { p.rotation.x = (this.curls[i] + idle) * JOINT_CURL[j]; });
    });
    // Thumb folds across the palm rather than straight up
    const t = this.curls[4];
    this.thumb.pivots.forEach((p, j) => {
      p.rotation.x = t * JOINT_CURL[j] * 0.6;
      if (j > 0) p.rotation.y = t * 0.5;
    });
  }
}
