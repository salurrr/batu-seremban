import * as THREE from 'three';
import { batikTexture, pelikatTexture } from '../utils/textures.js';

/**
 * Batu Seremban is played on the anjung (verandah) of a kampung house. Around
 * it, twenty other traditional games lie where children left them: on the
 * verandah, on the stairs, in the yard and under a tree. The title screen's
 * camera tours them one by one (tour()); the main menu looks at the mat
 * (menuShot()). In play they are muted (update(dt, true)).
 *
 * Everything is made in code (no image files).
 */

const WOOD = 0x7a4420;
const WOOD_DARK = 0x4a2812;

function canvas(size, draw) {
  if (typeof document === 'undefined') return null; // headless tests
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const shadowy = (o) => {
  o.traverse((m) => { if (m.isMesh) { m.castShadow = !m.userData.noShadow; m.receiveShadow = true; } });
  return o;
};

// ---- wind ------------------------------------------------------------------------
// One clock for everything that sways. windy() bends a material's vertices in
// the vertex shader: the higher a vertex (local y / `height`), the more it
// moves, with gusts that roll across the yard (they depend on world position).
const WIND = { value: 0 };
function windy(mat, amount = 0.15, height = 1, hang = false) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = WIND;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          wOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float wH = ${hang ? `clamp(-position.y / ${height.toFixed(3)}, 0.0, 1.0)` : `clamp(position.y / ${height.toFixed(3)}, 0.0, 1.5)`};
        float wGust = sin(uWind * 1.3 + wOrigin.x * 0.35 + wOrigin.z * 0.25) * 0.6 + 0.4;
        float wS = (sin(uWind * 2.1 + wOrigin.x * 0.8 + wOrigin.z * 0.6) + 0.5 * sin(uWind * 3.7 + wOrigin.z)) * wGust;
        transformed.x += wS * ${amount.toFixed(3)} * wH * wH;
        transformed.z += wS * ${(amount * 0.6).toFixed(3)} * wH * wH;`);
  };
  mat.customProgramCacheKey = () => `windy-${amount}-${height}-${hang}`;
  return mat;
}

// ---- congkak -----------------------------------------------------------------
function woodGrain(base = '#8a4f25') {
  return canvas(256, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(40, 18, 5, ${0.1 + Math.random() * 0.15})`;
      g.lineWidth = 1 + Math.random() * 2.5;
      const y = Math.random() * s;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.3, y + 6, s * 0.7, y - 6, s, y + 2);
      g.stroke();
    }
  });
}

function congkak() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodGrain(), roughness: 0.6 });
  if (!wood.map) wood.color.set(WOOD);
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a1407, roughness: 0.9 });

  // boat-shaped board: a rounded box stretched along x, ends lifted like a perahu
  const len = 2.1, wid = 0.5, h = 0.11;
  const shape = new THREE.Shape();
  shape.moveTo(-len / 2, 0);
  shape.quadraticCurveTo(-len / 2 + 0.05, wid / 2, -len / 2 + 0.3, wid / 2);
  shape.lineTo(len / 2 - 0.3, wid / 2);
  shape.quadraticCurveTo(len / 2 - 0.05, wid / 2, len / 2, 0);
  shape.quadraticCurveTo(len / 2 - 0.05, -wid / 2, len / 2 - 0.3, -wid / 2);
  shape.lineTo(-len / 2 + 0.3, -wid / 2);
  shape.quadraticCurveTo(-len / 2 + 0.05, -wid / 2, -len / 2, 0);
  const board = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3 }),
    wood,
  );
  board.rotation.x = -Math.PI / 2;      // lay flat, extrusion goes up
  board.position.y = 0;
  g.add(board);
  // carved ends (kepala), like the bow and stern of a boat
  for (const sx of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 10), wood);
    head.position.set(sx * (len / 2 + 0.02), h + 0.06, 0);
    head.rotation.z = -sx * 1.1;
    g.add(head);
  }

  // holes: 2 rows of 7 small ones, a big store (rumah) at each end
  const top = h + 0.026;
  const hole = new THREE.CircleGeometry(0.06, 20);
  const seedGeo = new THREE.SphereGeometry(0.018, 8, 6);
  const seedMats = [0xf1e6cf, 0xd9c7a3, 0xe8dcc0].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 }));
  const addSeeds = (x, z, n, spread) => {
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(seedGeo, seedMats[k % 3]);
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      s.position.set(x + Math.cos(a) * r, top + 0.006 + (k % 3) * 0.008, z + Math.sin(a) * r);
      s.scale.set(1, 0.7, 1.3);
      s.rotation.y = Math.random() * 3;
      g.add(s);
    }
  };
  for (let i = 0; i < 7; i++) {
    const x = -0.66 + i * 0.22;
    for (const z of [-0.12, 0.12]) {
      const m = new THREE.Mesh(hole, dark);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, top, z);
      g.add(m);
      addSeeds(x, z, 2 + ((i * 3 + (z > 0 ? 1 : 0)) % 4), 0.03);
    }
  }
  for (const sx of [-1, 1]) {
    const store = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), dark);
    store.rotation.x = -Math.PI / 2;
    store.position.set(sx * 0.86, top, 0);
    g.add(store);
    addSeeds(sx * 0.86, 0, sx < 0 ? 12 : 7, 0.07);
  }
  return shadowy(g);
}

// ---- gasing ------------------------------------------------------------------
function gasingBody(paint) {
  const g = new THREE.Group();
  // profile of a gasing jantung (heart top): wide shoulder, pointed foot
  const pts = [
    [0.001, 0], [0.012, 0.01], [0.03, 0.05], [0.09, 0.12], [0.15, 0.17],
    [0.165, 0.2], [0.15, 0.23], [0.1, 0.255], [0.035, 0.27], [0.03, 0.3], [0.001, 0.31],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: paint, roughness: 0.45 });
  if (!wood.map) wood.color.set(0xa0522d);
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32), wood));
  // iron spike and a metal rim (lilit besi) round the shoulder
  const iron = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.8, roughness: 0.35 });
  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.04, 8), iron);
  spike.rotation.x = Math.PI;
  spike.position.y = -0.005;
  g.add(spike);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.01, 8, 40), iron);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.2;
  g.add(rim);
  return g;
}

/** Painted bands so the spin shows: red, gold and green stripes. */
function gasingPaint() {
  return canvas(256, (g, s) => {
    const bands = ['#7a3a16', '#c0392b', '#f2b84b', '#7a3a16', '#2f7d4a', '#f2b84b', '#c0392b', '#7a3a16'];
    bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, (i * s) / bands.length, s, s / bands.length); });
    // diagonal marks across the bands
    g.strokeStyle = 'rgba(255, 240, 200, 0.8)';
    g.lineWidth = 6;
    for (let x = -s; x < s * 2; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + s * 0.4, s); g.stroke(); }
  });
}

function gasingString() {
  // a loose coil of cord lying beside the second top
  const pts = [];
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, a = t * Math.PI * 6, r = 0.07 + t * 0.12;
    pts.push(new THREE.Vector3(Math.cos(a) * r + t * 0.25, 0.012, Math.sin(a) * r * 0.8));
  }
  const cord = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.008, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 0.95 }),
  );
  return cord;
}

// ---- guli --------------------------------------------------------------------
function guli(color) {
  const g = new THREE.Group();
  const r = 0.045;
  // clear glass shell + a coloured twist inside: never looks like a stone
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(r, 20, 14),
    new THREE.MeshPhysicalMaterial({
      color: 0xeaf6ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.35,
      clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false,
    }),
  );
  const twist = new THREE.Mesh(
    new THREE.TorusKnotGeometry(r * 0.42, r * 0.12, 48, 6, 2, 3),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3 }),
  );
  twist.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  g.add(twist, glass);
  g.position.y = r;
  twist.castShadow = true;
  return g;
}

function chalkRing() {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.385, 48),
    new THREE.MeshBasicMaterial({ color: 0xf5f0e4, transparent: true, opacity: 0.75, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.002;
  return ring;
}

// ---- wau ---------------------------------------------------------------------
/** A wau bulan in bright colours with floral motifs, drawn on a transparent canvas. */
function wauTexture() {
  return canvas(512, (g, s) => {
    const cx = s / 2;
    const path = () => {
      g.beginPath();
      // head (kepala) and upper wings
      g.moveTo(cx, 18);
      g.bezierCurveTo(cx + 30, 40, cx + 40, 70, cx + 26, 100);
      g.bezierCurveTo(cx + 120, 70, cx + 220, 90, cx + 236, 150);
      g.bezierCurveTo(cx + 200, 190, cx + 120, 200, cx + 60, 215);
      // waist (pinggang)
      g.bezierCurveTo(cx + 40, 260, cx + 40, 290, cx + 60, 320);
      // tail: the crescent moon (bulan)
      g.bezierCurveTo(cx + 170, 330, cx + 230, 380, cx + 220, 470);
      g.bezierCurveTo(cx + 170, 420, cx + 90, 415, cx, 440);
      g.bezierCurveTo(cx - 90, 415, cx - 170, 420, cx - 220, 470);
      g.bezierCurveTo(cx - 230, 380, cx - 170, 330, cx - 60, 320);
      g.bezierCurveTo(cx - 40, 290, cx - 40, 260, cx - 60, 215);
      g.bezierCurveTo(cx - 120, 200, cx - 200, 190, cx - 236, 150);
      g.bezierCurveTo(cx - 220, 90, cx - 120, 70, cx - 26, 100);
      g.bezierCurveTo(cx - 40, 70, cx - 30, 40, cx, 18);
      g.closePath();
    };
    // body
    path();
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#e2493a');
    grad.addColorStop(0.5, '#f2b84b');
    grad.addColorStop(1, '#2f8fce');
    g.fillStyle = grad;
    g.fill();
    g.save();
    path();
    g.clip();
    // floral motifs (bunga) on the wings and tail
    const flower = (x, y, r, petal, core) => {
      g.fillStyle = petal;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        g.beginPath();
        g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.25, a, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = core;
      g.beginPath(); g.arc(x, y, r * 0.25, 0, Math.PI * 2); g.fill();
    };
    for (const sx of [-1, 1]) {
      flower(cx + sx * 150, 150, 38, '#fff4dd', '#a3261c');
      flower(cx + sx * 90, 140, 22, '#1f6b8a', '#f2b84b');
      flower(cx + sx * 140, 400, 34, '#fff4dd', '#1f4fa0');
      flower(cx + sx * 70, 380, 20, '#a3261c', '#fff4dd');
      // curling vines
      g.strokeStyle = '#2f6e2a';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(cx + sx * 40, 170);
      g.bezierCurveTo(cx + sx * 90, 200, cx + sx * 190, 190, cx + sx * 210, 160);
      g.moveTo(cx + sx * 50, 340);
      g.bezierCurveTo(cx + sx * 100, 350, cx + sx * 190, 380, cx + sx * 200, 440);
      g.stroke();
    }
    flower(cx, 265, 30, '#fff4dd', '#e2493a');
    g.restore();
    // outline and the bamboo spine
    path();
    g.lineWidth = 7;
    g.strokeStyle = '#4a2812';
    g.stroke();
    g.strokeStyle = '#c9a25e';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(cx, 18); g.lineTo(cx, 440); g.stroke();
    g.beginPath(); g.moveTo(cx - 236, 150); g.quadraticCurveTo(cx, 110, cx + 236, 150); g.stroke();
  });
}

function wau() {
  const g = new THREE.Group();
  const tex = wauTexture();
  const sail = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 2.0),
    new THREE.MeshStandardMaterial({ map: tex, transparent: !!tex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8,
      color: tex ? 0xffffff : 0xe2493a }),
  );
  sail.position.y = 1.0;
  sail.castShadow = true;
  g.add(sail);
  // busur (the humming bow) above the head, and a wooden stand holding it up
  const bamboo = new THREE.MeshStandardMaterial({ color: 0xc9a25e, roughness: 0.7 });
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.012, 6, 32, Math.PI), bamboo);
  bow.position.set(0, 1.92, 0.02);
  bow.scale.y = 0.35;
  g.add(bow);
  const tassels = [-0.5, 0.5].map((x) => {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0xe2493a }));
    t.position.set(x * 1.08, 1.83, 0.02);
    return t;
  });
  g.add(...tassels);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.9, 8), new THREE.MeshStandardMaterial({ color: WOOD_DARK }));
  post.position.set(0, 0.95, -0.08);
  g.add(post);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: WOOD_DARK }));
  foot.position.set(0, 0.025, -0.08);
  g.add(foot);
  g.userData.sail = sail;
  return shadowy(g);
}

// ---- sepak raga --------------------------------------------------------------
/** Woven rattan: diagonal strips with gaps (transparent), like a takraw ball. */
function rattanTexture() {
  return canvas(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    const n = 6, w = s / n;
    for (let d = 0; d < 2; d++) {
      for (let i = -n; i < n * 2; i++) {
        g.save();
        g.translate(i * w, 0);
        g.rotate(d ? -0.6 : 0.6);
        const grad = g.createLinearGradient(0, 0, w * 0.55, 0);
        grad.addColorStop(0, '#b9893f');
        grad.addColorStop(0.5, '#e6c27a');
        grad.addColorStop(1, '#a87830');
        g.fillStyle = grad;
        g.fillRect(0, -s, w * 0.55, s * 3);
        g.restore();
      }
    }
  });
}

function sepakRaga() {
  const tex = rattanTexture();
  if (tex) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 2); }
  const ball = new THREE.Group();
  const r = 0.2;
  ball.add(new THREE.Mesh(
    new THREE.SphereGeometry(r, 32, 20),
    new THREE.MeshStandardMaterial({ map: tex, transparent: !!tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75,
      color: tex ? 0xffffff : 0xc9a25e }),
  ));
  ball.position.y = r;
  return shadowy(ball);
}


// ---- teng-teng -----------------------------------------------------------------
/** Chalk hopscotch on the floor: 1-2-3 single, 4|5, 6, 7|8, and the round top. */
function tengTengTexture() {
  return canvas(512, (g, s) => {
    g.clearRect(0, 0, s, s);
    // the plane is 1 x 2.4 m, the canvas square, so x is stretched later: draw in a 1:2.4 box
    const W = s * (1 / 2.4) * 2.2, x0 = (s - W) / 2, cell = W / 2, rowH = s / 7.4;
    g.strokeStyle = 'rgba(250, 246, 235, 0.92)';
    g.fillStyle = 'rgba(250, 246, 235, 0.92)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    const chalk = (x, y, w, h) => {
      // two slightly offset strokes look hand-drawn
      for (const o of [0, 1.6]) { g.strokeRect(x + o, y - o, w, h); }
    };
    const rows = [[1], [2], [3], [4, 5], [6], [7, 8]];
    let n = 0;
    rows.forEach((r, i) => {
      const y = s - (i + 1) * rowH - 6;
      if (r.length === 1) chalk(x0 + cell / 2, y, cell, rowH);
      else { chalk(x0, y, cell, rowH); chalk(x0 + cell, y, cell, rowH); }
      r.forEach((num, k) => {
        n = num;
        const cx = r.length === 1 ? x0 + cell : x0 + cell / 2 + k * cell;
        g.save();
        g.translate(cx, y + rowH / 2);
        g.scale(2.4, 1); // the plane squeezes x 2.4 times more than y: pre-widen the digits
        g.font = `bold ${rowH * 0.55}px sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(num), 0, 0);
        g.restore();
      });
    });
    // the round "bulan" at the top
    g.beginPath();
    g.ellipse(x0 + cell, s - 6 * rowH - 6, cell * 0.95, rowH * 0.9, 0, Math.PI, 0);
    g.stroke();
    void n;
  });
}

function tengTeng() {
  const g = new THREE.Group();
  const tex = tengTengTexture();
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 2.4),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1,
      color: 0xffffff, opacity: tex ? 1 : 0 }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.003;
  plane.receiveShadow = true;
  g.add(plane);
  // the gundu: a piece of roof tile (genting) tossed into square 3
  const tile = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 0.02, 7),
    new THREE.MeshStandardMaterial({ color: 0xb5562e, roughness: 0.85 }),
  );
  tile.scale.set(1, 1, 0.75);
  tile.position.set(0.04, 0.01, 2.4 / 2 - (2.5 / 7.4) * 2.4);
  tile.rotation.y = 0.7;
  g.add(tile);
  return shadowy(g);
}

// ---- konda-kondi -------------------------------------------------------------
function kondaKondi() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x9c6a3a, roughness: 0.8 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
  // the long stick (kayu ibu)
  const ibu = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.8, 8), bark);
  ibu.rotation.z = Math.PI / 2;
  ibu.position.y = 0.024;
  g.add(ibu);
  // the short stick (anak), sharpened at both ends
  const anak = new THREE.Group();
  const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), wood);
  anak.add(mid);
  for (const sy of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.05, 8), wood);
    tip.position.y = sy * 0.105;
    if (sy < 0) tip.rotation.x = Math.PI;
    anak.add(tip);
  }
  anak.rotation.set(Math.PI / 2, 0, 0.9);
  anak.position.set(0.12, 0.022, 0.16);
  g.add(anak);
  return shadowy(g);
}

// ---- batu tujuh --------------------------------------------------------------
function batuTujuh() {
  const g = new THREE.Group();
  // seven flat stones / tile pieces, stacked from big to small
  const tones = [0x8d8a83, 0xa49c8e, 0x7d776d, 0xb5562e, 0x968f84, 0xa8a196, 0x857e74];
  let y = 0;
  for (let i = 0; i < 7; i++) {
    const r = 0.13 - i * 0.012, h = 0.028;
    const slab = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r * 1.05, h, 7),
      new THREE.MeshStandardMaterial({ color: tones[i], roughness: 0.9, flatShading: true }),
    );
    slab.scale.set(1, 1, 0.8);
    slab.position.set((Math.random() - 0.5) * 0.02, y + h / 2, (Math.random() - 0.5) * 0.02);
    slab.rotation.y = Math.random() * Math.PI;
    g.add(slab);
    y += h;
  }
  // the rubber ball that knocks them down
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0xd8382b, roughness: 0.45 }),
  );
  ball.position.set(0.32, 0.06, 0.18);
  g.add(ball);
  // and a selipar, the classic thrower
  const sole = new THREE.Shape();
  sole.moveTo(0, -0.13);
  sole.bezierCurveTo(0.05, -0.13, 0.05, -0.04, 0.042, 0);
  sole.bezierCurveTo(0.036, 0.05, 0.06, 0.12, 0, 0.14);
  sole.bezierCurveTo(-0.06, 0.12, -0.04, 0.05, -0.042, 0);
  sole.bezierCurveTo(-0.05, -0.04, -0.05, -0.13, 0, -0.13);
  const selipar = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.ExtrudeGeometry(sole, { depth: 0.018, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.9 }),
  );
  base.rotation.x = -Math.PI / 2;
  selipar.add(base);
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.6 });
  const strap = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.02, 0.0), new THREE.Vector3(-0.02, 0.05, -0.06),
      new THREE.Vector3(0, 0.035, -0.095), new THREE.Vector3(0.02, 0.05, -0.06), new THREE.Vector3(0.04, 0.02, 0.0),
    ]), 24, 0.008, 6),
    strapMat,
  );
  selipar.add(strap);
  selipar.position.set(-0.3, 0, 0.12);
  selipar.rotation.y = 2.4;
  g.add(selipar);
  return shadowy(g);
}

// ---- kaki hantu (tempurung) ------------------------------------------------------
function husk() {
  return canvas(128, (g, s) => {
    g.fillStyle = '#5a3414';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(${120 + Math.random() * 60}, ${70 + Math.random() * 40}, 30, ${0.25 + Math.random() * 0.4})`;
      g.lineWidth = 1;
      const x = Math.random() * s, y = Math.random() * s;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y + 6 + Math.random() * 10); g.stroke();
    }
  });
}

function kakiHantu() {
  const g = new THREE.Group();
  const tex = husk();
  const shell = new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0x5a3414, roughness: 0.95 });
  const inside = new THREE.MeshStandardMaterial({ color: 0x2a170a, roughness: 1, side: THREE.BackSide });
  const geo = new THREE.SphereGeometry(0.11, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const cord = new THREE.MeshStandardMaterial({ color: 0xd9c39a, roughness: 0.95 });
  [[-0.14, 0], [0.14, 0.06]].forEach(([x, z], i) => {
    const half = new THREE.Group();
    const dome = new THREE.Mesh(geo, shell);
    dome.scale.y = 0.75;
    const hollow = new THREE.Mesh(geo, inside);
    hollow.scale.y = 0.75;
    half.add(dome, hollow);
    // the cord goes up through the top and comes back down as a loop to hold
    const loop = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0.02, 0.2, 0.03),
        new THREE.Vector3(0.12 + i * 0.05, 0.16, 0.12), new THREE.Vector3(0.22 + i * 0.08, 0.005, 0.2),
        new THREE.Vector3(0.3 + i * 0.05, 0.005, 0.08),
      ]), 40, 0.006, 6),
      cord,
    );
    half.add(loop);
    half.position.set(x, 0, z);
    half.rotation.y = i * 0.8;
    g.add(half);
  });
  return shadowy(g);
}


// ---- layang-layang -------------------------------------------------------------
function layangLayang() {
  const g = new THREE.Group();
  const tex = canvas(256, (c, s) => {
    c.clearRect(0, 0, s, s);
    const m = s / 2;
    const quarter = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); };
    const top = [m, 4], right = [s - 4, s * 0.38], bottom = [m, s - 4], left = [4, s * 0.38], mid = [m, s * 0.38];
    quarter([top, right, mid], '#e2493a');
    quarter([top, mid, left], '#f2b84b');
    quarter([mid, right, bottom], '#2f8fce');
    quarter([left, mid, bottom], '#3f9e5a');
    c.strokeStyle = '#4a2812'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(...top); c.lineTo(...right); c.lineTo(...bottom); c.lineTo(...left); c.closePath(); c.stroke();
    c.strokeStyle = '#c9a25e'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(...top); c.lineTo(...bottom); c.moveTo(...left); c.lineTo(...right); c.stroke();
  });
  const sail = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.95),
    new THREE.MeshStandardMaterial({ map: tex, transparent: !!tex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8,
      color: tex ? 0xffffff : 0xe2493a }),
  );
  sail.rotation.x = -Math.PI / 2;
  sail.position.y = 0.01;
  g.add(sail);
  // the tail: a string with little paper bows, trailing off in a curve
  const pts = [];
  for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(new THREE.Vector3(Math.sin(t * 5) * 0.15, 0.006, 0.47 + t * 1.0)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.004, 4),
    new THREE.MeshStandardMaterial({ color: 0xf3efe6 })));
  const bowMats = [0xe2493a, 0xf2b84b, 0x2f8fce].map((c) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }));
  for (let i = 1; i <= 5; i++) {
    const p = pts[i * 5];
    const bow = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), bowMats[i % 3]);
    bow.rotation.set(-Math.PI / 2, 0, 0.3 * (i % 2 ? 1 : -1));
    bow.position.set(p.x, 0.008, p.z);
    g.add(bow);
  }
  return shadowy(g);
}

// ---- kompang -------------------------------------------------------------------
function kompang() {
  const g = new THREE.Group();
  const skin = canvas(128, (c, s) => {
    const grad = c.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    grad.addColorStop(0, '#f1e1bd');
    grad.addColorStop(0.85, '#d9bf8c');
    grad.addColorStop(1, '#8a5a32');
    c.fillStyle = grad;
    c.fillRect(0, 0, s, s);
  });
  const frame = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.15, 0.07, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x7a4420, roughness: 0.6, side: THREE.DoubleSide }),
  );
  frame.position.y = 0.035;
  g.add(frame);
  const head = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32),
    new THREE.MeshStandardMaterial({ map: skin, color: skin ? 0xffffff : 0xe8d6ae, roughness: 0.85 }));
  head.rotation.x = -Math.PI / 2;
  head.position.y = 0.071;
  g.add(head);
  // the nails (paku) holding the skin
  const nail = new THREE.SphereGeometry(0.008, 6, 4);
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.8, roughness: 0.35 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const n = new THREE.Mesh(nail, brass);
    n.position.set(Math.cos(a) * 0.17, 0.055, Math.sin(a) * 0.17);
    g.add(n);
  }
  // a second kompang leaning on the first
  const two = new THREE.Group();
  two.add(frame.clone(), head.clone());
  two.rotation.z = 1.05;
  two.position.set(0.3, 0.13, 0.05);
  g.add(two);
  return shadowy(g);
}

// ---- dam haji ------------------------------------------------------------------
function damHaji() {
  const g = new THREE.Group();
  const size = 0.6;
  const tex = canvas(256, (c, s) => {
    c.fillStyle = '#d8b27a';
    c.fillRect(0, 0, s, s);
    const pad = 24, step = (s - pad * 2) / 4;
    c.strokeStyle = '#4a2812';
    c.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      c.beginPath(); c.moveTo(pad, pad + i * step); c.lineTo(s - pad, pad + i * step); c.stroke();
      c.beginPath(); c.moveTo(pad + i * step, pad); c.lineTo(pad + i * step, s - pad); c.stroke();
    }
    // diagonals through every other square, the dam haji / alquerque pattern
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        c.beginPath();
        if ((i + j) % 2 === 0) { c.moveTo(pad + i * step, pad + j * step); c.lineTo(pad + (i + 1) * step, pad + (j + 1) * step); }
        else { c.moveTo(pad + (i + 1) * step, pad + j * step); c.lineTo(pad + i * step, pad + (j + 1) * step); }
        c.stroke();
      }
    }
    c.strokeStyle = '#7a3a16';
    c.lineWidth = 8;
    c.strokeRect(4, 4, s - 8, s - 8);
  });
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(size, 0.025, size),
    [null, null, new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0xd8b27a, roughness: 0.7 }), null, null, null]
      .map((m) => m ?? new THREE.MeshStandardMaterial({ color: 0x7a3a16, roughness: 0.7 })),
  );
  board.position.y = 0.0125;
  g.add(board);
  // the pieces: bottle caps, red against white, mid-game
  const cap = new THREE.CylinderGeometry(0.025, 0.025, 0.012, 16);
  const red = new THREE.MeshStandardMaterial({ color: 0xc0392b, metalness: 0.5, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e4da, metalness: 0.5, roughness: 0.4 });
  const step = (size - 2 * size * 24 / 256) / 4, o = -size / 2 + size * 24 / 256;
  const layout = ['RR.RR', 'R.R.R', '..W.R', 'W.W..', 'WW.WW'];
  layout.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    const m = new THREE.Mesh(cap, ch === 'R' ? red : white);
    m.position.set(o + i * step, 0.031, o + j * step);
    g.add(m);
  }));
  return shadowy(g);
}

// ---- lompat getah --------------------------------------------------------------
/** A chain of rubber bands looped into each other, lying in a wavy line. */
function getahChain() {
  const g = new THREE.Group();
  const colors = [0xe2493a, 0xf2b84b, 0x3f9e5a, 0x2f8fce, 0xd65db1];
  const mats = colors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
  const ring = new THREE.TorusGeometry(0.04, 0.0055, 6, 20);
  const n = 34;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = (t - 0.5) * 1.5;
    const z = Math.sin(t * Math.PI * 2.2) * 0.18;
    const slope = Math.cos(t * Math.PI * 2.2) * 0.18 * Math.PI * 2.2 / 1.5; // dz/dx
    const m = new THREE.Mesh(ring, mats[Math.floor(i / 2) % mats.length]);
    m.position.set(x, 0.008 + (i % 2) * 0.006, z);
    m.rotation.x = -Math.PI / 2 + (i % 2 ? 0.35 : -0.35);
    m.rotation.z = -Math.atan(slope);
    m.scale.set(1.25, 0.8, 1); // bands are stretched into ovals along the chain
    g.add(m);
  }
  return shadowy(g);
}

// ---- buah getah ----------------------------------------------------------------
function seedPattern() {
  return canvas(128, (g, s) => {
    g.fillStyle = '#6b3a17';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${30 + Math.random() * 30}, ${12 + Math.random() * 10}, 4, ${0.3 + Math.random() * 0.5})`;
      g.beginPath();
      g.ellipse(Math.random() * s, Math.random() * s, 3 + Math.random() * 10, 2 + Math.random() * 4, Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function buahGetah() {
  const g = new THREE.Group();
  const tex = seedPattern();
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, color: tex ? 0xffffff : 0x6b3a17, roughness: 0.25, clearcoat: 0.8 });
  const geo = new THREE.SphereGeometry(0.035, 16, 12);
  [[0, 0], [0.09, 0.03], [0.04, 0.1], [-0.07, 0.07], [0.15, -0.06], [-0.04, -0.09]].forEach(([x, z], i) => {
    const s = new THREE.Mesh(geo, mat);
    s.scale.set(1.15, 0.8, 1);
    s.position.set(x, 0.028, z);
    s.rotation.y = i * 1.1;
    g.add(s);
  });
  // the champion seed, tied on a string for laga
  const champ = new THREE.Mesh(geo, mat);
  champ.scale.set(1.25, 0.85, 1.1);
  champ.position.set(-0.22, 0.03, 0.05);
  g.add(champ);
  g.add(new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.05, 0.05), new THREE.Vector3(-0.3, 0.01, 0.12),
      new THREE.Vector3(-0.42, 0.005, 0.1), new THREE.Vector3(-0.5, 0.005, 0.2),
    ]), 20, 0.004, 5),
    new THREE.MeshStandardMaterial({ color: 0xece0c4, roughness: 0.9 }),
  ));
  return shadowy(g);
}

// ---- tuju tin ------------------------------------------------------------------
function tujuTin() {
  const g = new THREE.Group();
  const label = (a, b) => canvas(128, (c, s) => {
    c.fillStyle = a; c.fillRect(0, 0, s, s);
    c.fillStyle = b; c.fillRect(0, s * 0.35, s, s * 0.3);
    c.fillStyle = '#ffffff'; c.fillRect(0, s * 0.47, s, s * 0.06);
  });
  const mats = [['#c0392b', '#f2b84b'], ['#2f6fb5', '#f3efe6'], ['#3f9e5a', '#f2b84b']].map(([a, b]) => {
    const t = label(a, b);
    return new THREE.MeshStandardMaterial({ map: t, color: t ? 0xffffff : a, metalness: 0.4, roughness: 0.45 });
  });
  const rim = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.3 });
  const can = new THREE.CylinderGeometry(0.045, 0.045, 0.13, 20);
  let k = 0;
  [[3, 0], [2, 1], [1, 2]].forEach(([n, row]) => {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(can, [mats[k % 3], rim, rim]);
      k++;
      m.position.set((i - (n - 1) / 2) * 0.095, 0.065 + row * 0.13, 0);
      g.add(m);
    }
  });
  // one tin knocked over, and the ball
  const fallen = new THREE.Mesh(can, [mats[1], rim, rim]);
  fallen.rotation.set(0, 0.5, Math.PI / 2);
  fallen.position.set(0.25, 0.045, 0.15);
  g.add(fallen);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 12), new THREE.MeshStandardMaterial({ color: 0xf2b84b, roughness: 0.5 }));
  ball.position.set(-0.2, 0.055, 0.25);
  g.add(ball);
  return shadowy(g);
}

// ---- kapal terbang & bot kertas ------------------------------------------------
function kertas() {
  const g = new THREE.Group();
  const paper = new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
  // paper plane: nose at -z, two wings and a keel
  const v = [
    0, 0.05, -0.22,   -0.16, 0.06, 0.12,   0, 0.05, 0.12,
    0, 0.05, -0.22,    0, 0.05, 0.12,     0.16, 0.06, 0.12,
    0, 0.05, -0.22,    0, 0.05, 0.12,     0, 0.0, 0.12,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  const plane = new THREE.Mesh(geo, paper);
  plane.rotation.y = 0.6;
  g.add(plane);
  // paper boat: a sloped hull and a triangle sail
  const hull = new THREE.Shape();
  hull.moveTo(-0.13, 0.05); hull.lineTo(0.13, 0.05); hull.lineTo(0.08, 0); hull.lineTo(-0.08, 0); hull.closePath();
  const boat = new THREE.Group();
  const h = new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: 0.07, bevelEnabled: false }), paper);
  h.position.z = -0.035;
  boat.add(h);
  const sailShape = new THREE.Shape();
  sailShape.moveTo(-0.07, 0.05); sailShape.lineTo(0.07, 0.05); sailShape.lineTo(0, 0.14); sailShape.closePath();
  boat.add(new THREE.Mesh(new THREE.ShapeGeometry(sailShape), paper));
  boat.position.set(0.3, 0, 0.1);
  boat.rotation.y = -0.4;
  g.add(boat);
  return shadowy(g);
}

// ---- ular tangga ---------------------------------------------------------------
function ularTangga() {
  const g = new THREE.Group();
  const tex = canvas(512, (c, s) => {
    const n = 10, w = s / n;
    const cols = ['#f2b84b', '#fff4dd', '#e2493a', '#fff4dd', '#3f9e5a', '#fff4dd', '#2f8fce', '#fff4dd'];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      c.fillStyle = cols[(i + j) % 2 ? 1 : ((i + j * 3) % 4) * 2];
      c.fillRect(i * w, j * w, w, w);
    }
    c.strokeStyle = '#7a4420'; c.lineWidth = 7;
    const ladder = (x1, y1, x2, y2) => {
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), nx = (-dy / L) * 14, ny = (dx / L) * 14;
      c.beginPath(); c.moveTo(x1 + nx, y1 + ny); c.lineTo(x2 + nx, y2 + ny); c.moveTo(x1 - nx, y1 - ny); c.lineTo(x2 - nx, y2 - ny); c.stroke();
      for (let t = 0.1; t < 1; t += 0.15) { c.beginPath(); c.moveTo(x1 + dx * t + nx, y1 + dy * t + ny); c.lineTo(x1 + dx * t - nx, y1 + dy * t - ny); c.stroke(); }
    };
    ladder(80, 460, 140, 260); ladder(330, 400, 420, 150); ladder(200, 220, 230, 40);
    const snake = (pts, col) => {
      c.strokeStyle = col; c.lineWidth = 16; c.lineCap = 'round';
      c.beginPath(); c.moveTo(...pts[0]);
      for (let i = 1; i < pts.length - 1; i += 2) c.quadraticCurveTo(...pts[i], ...pts[i + 1]);
      c.stroke();
      c.fillStyle = col; c.beginPath(); c.arc(...pts[0], 14, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(pts[0][0] - 5, pts[0][1] - 4, 4, 0, Math.PI * 2); c.arc(pts[0][0] + 5, pts[0][1] - 4, 4, 0, Math.PI * 2); c.fill();
    };
    snake([[300, 60], [380, 120], [300, 180], [220, 240], [290, 320]], '#2f7d4a');
    snake([[460, 250], [400, 320], [460, 390], [500, 440], [430, 490]], '#8e2b1f');
    snake([[120, 120], [40, 180], [110, 230], [170, 280], [60, 360]], '#6b3fa0');
  });
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.012, 0.62),
    [null, null, new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0xf2b84b, roughness: 0.8 }), null, null, null]
      .map((m) => m ?? new THREE.MeshStandardMaterial({ color: 0xece4d2 })),
  );
  board.position.y = 0.006;
  g.add(board);
  // a die and two player pieces
  const die = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.4 }));
  die.position.set(0.38, 0.025, 0.1);
  die.rotation.y = 0.5;
  g.add(die);
  const pip = new THREE.SphereGeometry(0.0065, 6, 4);
  const black = new THREE.MeshStandardMaterial({ color: 0x111111 });
  [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]].forEach(([a, b]) => {
    const d = new THREE.Mesh(pip, black);
    d.position.set(a * 0.013, 0.025, b * 0.013);
    die.add(d);
  });
  [[0xe2493a, -0.12, 0.2], [0x2f8fce, 0.05, -0.15]].forEach(([col, x, z]) => {
    const piece = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.06, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }));
    piece.position.set(x, 0.042, z);
    g.add(piece);
  });
  return shadowy(g);
}

// ---- lompat tali ---------------------------------------------------------------
function lompatTali() {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 160; i++) {
    const t = i / 160, a = t * Math.PI * 5.5, r = 0.1 + t * 0.14;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0.012 + (i % 40 < 20 ? 0.004 : 0), Math.sin(a) * r * 0.85));
  }
  const end = pts[pts.length - 1];
  pts.push(new THREE.Vector3(end.x + 0.15, 0.012, end.z + 0.08));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 320, 0.01, 6),
    new THREE.MeshStandardMaterial({ color: 0xd65db1, roughness: 0.7 })));
  const handle = new THREE.CylinderGeometry(0.018, 0.018, 0.13, 10);
  const wood = new THREE.MeshStandardMaterial({ color: 0xe0a050, roughness: 0.5 });
  [[pts[0], 0.6], [pts[pts.length - 1], -0.3]].forEach(([p, r]) => {
    const h = new THREE.Mesh(handle, wood);
    h.rotation.set(Math.PI / 2, 0, r);
    h.position.set(p.x, 0.02, p.z);
    g.add(h);
  });
  return shadowy(g);
}

// ---- tarik upih ----------------------------------------------------------------
/** A pinang palm sheath (upih): one rider sits in the wide end, a friend pulls the stalk. */
function tarikUpih() {
  const g = new THREE.Group();
  const tex = canvas(256, (c, s) => {
    const grad = c.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#c9a46a');
    grad.addColorStop(1, '#9c7444');
    c.fillStyle = grad;
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      c.strokeStyle = `rgba(90, 60, 25, ${0.15 + Math.random() * 0.25})`;
      c.lineWidth = 1 + Math.random() * 2;
      const x = Math.random() * s;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (Math.random() - 0.5) * 20, s); c.stroke();
    }
  });
  // a sheet curled up at the sides, narrowing toward the stalk
  const geo = new THREE.PlaneGeometry(0.55, 1.3, 12, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const t = (y + 0.65) / 1.3;               // 0 = wide end, 1 = stalk end
    const nx = x * (1 - t * 0.55);
    const curl = (nx / 0.275) ** 2 * 0.09 * (1 - t * 0.5);
    pos.setXYZ(i, nx, y, curl + (t < 0.08 ? (0.08 - t) * 0.6 : 0)); // the wide end lifts a little
  }
  geo.computeVertexNormals();
  const sheet = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0xb8925a,
    roughness: 0.85, side: THREE.DoubleSide }));
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = 0.005;
  g.add(sheet);
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.45, 8),
    new THREE.MeshStandardMaterial({ color: 0x7d6a3a, roughness: 0.8 }));
  stalk.rotation.x = Math.PI / 2;
  stalk.position.set(0, 0.03, -0.86);
  g.add(stalk);
  return shadowy(g);
}

// ---- masak-masak ---------------------------------------------------------------
function masakMasak() {
  const g = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({ color: 0xa8502a, roughness: 0.85, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(new THREE.LatheGeometry([
    [0.001, 0], [0.05, 0.005], [0.085, 0.04], [0.09, 0.07], [0.075, 0.1], [0.06, 0.11], [0.068, 0.125],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 24), clay));
  // a coconut-shell bowl of "rice" (sand) and a leaf plate with flower "lauk"
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.07, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x5a3414, roughness: 0.95, side: THREE.DoubleSide }));
  shell.position.set(0.2, 0.07, 0.05);
  g.add(shell);
  const rice = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshStandardMaterial({ color: 0xf1e9d6, roughness: 1 }));
  rice.rotation.x = -Math.PI / 2;
  rice.position.set(0.2, 0.05, 0.05);
  g.add(rice);
  const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshStandardMaterial({ color: 0x3f8a3a, roughness: 0.7, side: THREE.DoubleSide }));
  leaf.scale.set(1.5, 1, 1);
  leaf.rotation.x = -Math.PI / 2;
  leaf.position.set(0.05, 0.004, 0.2);
  g.add(leaf);
  const petal = new THREE.SphereGeometry(0.014, 8, 6);
  [0xe2493a, 0xf2b84b, 0xe2493a, 0xffffff].forEach((col, i) => {
    const f = new THREE.Mesh(petal, new THREE.MeshStandardMaterial({ color: col }));
    f.position.set(i * 0.035, 0.012, 0.19 + (i % 2) * 0.03);
    g.add(f);
  });
  return shadowy(g);
}

/** The two gasing (one spinning, one lying with its string) as one set. */
function gasingSet() {
  const g = new THREE.Group();
  const paint = gasingPaint();
  if (paint) paint.wrapS = THREE.RepeatWrapping;
  const top = shadowy(gasingBody(paint));
  top.position.set(-0.2, 0, -0.1);
  g.add(top);
  const resting = shadowy(gasingBody(paint));
  resting.position.set(0.25, 0.14, 0.05);
  resting.rotation.set(0, 0.6, Math.PI / 2 - 0.25);
  g.add(resting);
  const cord = gasingString();
  cord.position.set(-0.05, 0, 0.3);
  cord.rotation.y = 0.4;
  g.add(cord);
  g.userData.spinner = top;
  return g;
}

/** Marbles in a chalk ring, one rolled out. */
function guliSet() {
  const ring = new THREE.Group();
  ring.add(chalkRing());
  [0x2f8fce, 0xe2493a, 0x3f9e5a, 0xf2b84b, 0x9b59b6].forEach((col, i) => {
    const m = guli(col);
    const a = i * 1.3 + 0.4, r = i === 4 ? 0.46 : 0.12 + (i % 3) * 0.08;
    m.position.x = Math.cos(a) * r;
    m.position.z = Math.sin(a) * r;
    ring.add(m);
  });
  return ring;
}

// ---- the kampung house and its yard ---------------------------------------------
// Batu Seremban is played on the anjung (raised verandah) of a kampung house.
// Around it: games on the verandah, on the stairs, in the yard below and
// under a tree, as if the children just left them there.
export const VERANDAH = { x: 4.5, back: -3.6, front: 3.6 }; // floor edges (m), mat at the centre
const GROUND = -1.3;   // the yard, below the raised verandah (floor at -0.05)
const HOLD = 4;        // s the title camera stays on each game
const FILL = 0.6;      // share of the screen (its shorter side) a game fills

function noiseTexture(base, specks, n = 900, size = 256, repeat = 1) {
  const t = canvas(size, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < n; i++) {
      g.fillStyle = specks[i % specks.length];
      g.globalAlpha = 0.15 + Math.random() * 0.35;
      g.beginPath();
      g.arc(Math.random() * s, Math.random() * s, 0.8 + Math.random() * 2.5, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  });
  if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}

function plankTexture(vertical = true, repeat = 1, warm = false) {
  const t = canvas(512, (g, s) => {
    const n = 10, w = s / n;
    for (let i = 0; i < n; i++) {
      const shade = 88 + ((i * 29) % 26);
      g.fillStyle = warm ? `rgb(${shade + 100}, ${shade + 18}, ${shade - 50})` : `rgb(${shade + 40}, ${shade + 2}, ${shade - 32})`;
      if (vertical) g.fillRect(i * w, 0, w, s); else g.fillRect(0, i * w, s, w);
      for (let k = 0; k < 10; k++) {
        g.strokeStyle = `rgba(40, 20, 8, ${0.07 + Math.random() * 0.1})`;
        g.lineWidth = 1 + Math.random() * 2;
        const o = i * w + Math.random() * w;
        g.beginPath();
        if (vertical) { g.moveTo(o, 0); g.bezierCurveTo(o + 3, s * 0.3, o - 3, s * 0.6, o, s); }
        else { g.moveTo(0, o); g.bezierCurveTo(s * 0.3, o + 3, s * 0.6, o - 3, s, o); }
        g.stroke();
      }
      g.fillStyle = 'rgba(20, 10, 4, 0.65)';
      if (vertical) g.fillRect(i * w, 0, 3, s); else g.fillRect(0, i * w, s, 3);
    }
  });
  if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, 1); }
  return t;
}

/** The house front, verandah edges, railings, posts, stairs and the yard. */
function kampungHouse() {
  const g = new THREE.Group();
  const { x: hx, back, front } = VERANDAH;
  // Rumah Melaka colours: varnished chengal in warm orange, a dark zinc roof, cream plaster stairs
  const teak = new THREE.MeshStandardMaterial({ color: 0xb8622a, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x7e3c16, roughness: 0.75 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xd6d1c6, roughness: 1 });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };

  // the yard: packed earth
  const earth = noiseTexture('#a8845a', ['#8a6236', '#c9a878', '#6e4a28', '#6f8a3a', '#7d9a44'], 3200, 256, 14);
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ map: earth, color: earth ? 0xffffff : 0xb48a5a, roughness: 1 }));
  yard.rotation.x = -Math.PI / 2;
  yard.position.y = GROUND;
  yard.receiveShadow = true;
  g.add(yard);

  // the verandah's edge boards (the floor itself is GameScene's lantai papan)
  const t = 0.12, floorY = -0.05;
  add(new THREE.BoxGeometry(hx * 2 + 0.1, t, 0.1), dark, 0, floorY - t / 2, front + 0.05);
  add(new THREE.BoxGeometry(0.1, t, front - back), dark, -hx - 0.05, floorY - t / 2, (front + back) / 2);
  add(new THREE.BoxGeometry(0.1, t, front - back), dark, hx + 0.05, floorY - t / 2, (front + back) / 2);
  // square stilts standing on concrete footings (tapak tiang)
  const footing = new THREE.BoxGeometry(0.34, 0.3, 0.34);
  const stiltGeo = new Map();
  const leg = (x, z, top = floorY - t) => {
    const h = +(top - GROUND).toFixed(3);
    if (!stiltGeo.has(h)) stiltGeo.set(h, new THREE.BoxGeometry(0.17, h, 0.17));
    add(stiltGeo.get(h), teak, x, GROUND + h / 2, z);
    add(footing, concrete, x, GROUND + 0.15, z);
  };
  for (const x of [-hx, -hx / 3, hx / 3, hx]) for (const z of [back + 0.2, 0, front - 0.05]) leg(x, z);

  // ---- the rumah ibu (main house) behind the verandah ----
  const wallTex = plankTexture(true, 4, true);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, color: wallTex ? 0xffffff : 0xb8622a, roughness: 0.75 });
  const wallH = 3.2, depthH = 6.4, bz = back - depthH;          // the house runs back from the verandah
  const W = hx * 2 + 0.4;
  add(new THREE.BoxGeometry(W, wallH, 0.15), wallMat, 0, floorY + wallH / 2, back - 0.08);       // front wall
  add(new THREE.BoxGeometry(W, wallH, 0.15), wallMat, 0, floorY + wallH / 2, bz);                 // back wall
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.15, wallH, depthH), wallMat, sx * (W / 2), floorY + wallH / 2, back - depthH / 2);
  add(new THREE.BoxGeometry(W + 0.1, 0.16, depthH + 0.1), dark, 0, floorY - 0.08, back - depthH / 2); // floor slab
  for (const x of [-hx, -hx / 3, hx / 3, hx]) for (let z = back - 1.5; z > bz; z -= 2) leg(x, z, floorY - 0.16);

  // windows: tall pintu tingkap with jerejak (bars) and a carved kerawang panel above
  const hole = new THREE.MeshStandardMaterial({ color: 0x2a1408, roughness: 0.9 });
  const kerawangTex = canvas(256, (c, s) => {
    c.fillStyle = '#c06a30';
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#2a1408';
    // cut-out flower and leaf scrolls, repeated
    for (let i = 0; i < 4; i++) {
      const cx = s / 8 + (i * s) / 4, cy = s / 2;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        c.beginPath(); c.ellipse(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, 10, 5, a, 0, Math.PI * 2); c.fill();
      }
      c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(cx + s / 8, cy - 40, 18, 6, 0.6, 0, Math.PI * 2); c.ellipse(cx + s / 8, cy + 40, 18, 6, -0.6, 0, Math.PI * 2); c.fill();
    }
  });
  const kerawang = new THREE.MeshStandardMaterial({ map: kerawangTex, color: kerawangTex ? 0xffffff : 0xc06a30, roughness: 0.6 });
  const shutter = new THREE.MeshStandardMaterial({ map: plankTexture(true, 0.6, true), color: 0xe8b090, roughness: 0.7 });
  const bar = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
  const window_ = (x, w, h, y0, door) => {
    const z = back + 0.01;
    add(new THREE.BoxGeometry(w + 0.18, h + 0.12, 0.08), dark, x, y0 + h / 2, z);
    add(new THREE.BoxGeometry(w, h, 0.09), hole, x, y0 + h / 2, z + 0.005);
    if (!door) {
      // a light curtain (langsir) behind the bars, stirring in the breeze
      const lg = new THREE.PlaneGeometry(w * 0.9, h * 0.85, 4, 6);
      lg.translate(0, -h * 0.425, 0);
      const curtain = new THREE.Mesh(lg, windy(new THREE.MeshStandardMaterial({ color: 0xf3e4c0, roughness: 1, side: THREE.DoubleSide }), 0.06, h * 0.85, true));
      curtain.position.set(x, y0 + h - 0.05, z + 0.03);
      g.add(curtain);
      for (let i = 1; i < 6; i++) { const b = add(bar, teak, x - w / 2 + (i * w) / 6, y0 + h / 2, z + 0.06); b.scale.y = h; }
      add(new THREE.BoxGeometry(w + 0.1, 0.06, 0.06), dark, x, y0 + h * 0.45, z + 0.07); // a rail across
    }
    // shutter leaves swung open
    for (const sx of [-1, 1]) {
      const leaf = add(new THREE.BoxGeometry(w / 2, h, 0.04), shutter, x + sx * (w * 0.5 + w * 0.22), y0 + h / 2, z + 0.16);
      leaf.rotation.y = sx * -0.9;
    }
    add(new THREE.BoxGeometry(w + 0.18, 0.34, 0.05), kerawang, x, y0 + h + 0.26, z + 0.02); // kerawang panel above
  };
  window_(-2.2, 1.2, 2.15, floorY, true);   // the door (two leaves)
  window_(0.6, 0.95, 1.45, floorY + 0.35);  // windows
  window_(2.75, 0.95, 1.45, floorY + 0.35);
  window_(-4.05, 0.6, 1.45, floorY + 0.35);

  // ---- the roof: corrugated zinc, dark grey, on a steep bumbung panjang ----
  const zincTex = canvas(128, (c, s) => {
    for (let y = 0; y < s; y++) {
      const k = 0.5 + 0.5 * Math.sin((y / s) * Math.PI * 2 * 8);
      const v = Math.round(58 + k * 40);
      c.fillStyle = `rgb(${v}, ${v + 2}, ${v + 7})`;
      c.fillRect(0, y, s, 1);
    }
  });
  // corrugations run down the slope: along the box's x, or (turned) along its z
  const zinc = (len, turned = false) => {
    const tx = zincTex?.clone();
    if (tx) {
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      tx.repeat.set(1, Math.max(1, Math.round(len / 0.8)));
      if (turned) { tx.center.set(0.5, 0.5); tx.rotation = Math.PI / 2; }
      tx.needsUpdate = true;
    }
    return new THREE.MeshStandardMaterial({ map: tx, color: tx ? 0xffffff : 0x4e5258, roughness: 0.55, metalness: 0.3 });
  };
  const eaveY = floorY + wallH - 0.15, ridgeY = floorY + wallH + 2.7, eaveX = W / 2 + 0.6;
  const slope = Math.hypot(eaveX, ridgeY - eaveY), ang = Math.atan2(ridgeY - eaveY, eaveX);
  const roofLen = depthH + 1.1, roofZ = back - depthH / 2 + 0.35;
  const roofMat = zinc(roofLen);
  for (const sx of [-1, 1]) {
    const r = add(new THREE.BoxGeometry(slope + 0.12, 0.06, roofLen), roofMat, sx * eaveX / 2, (eaveY + ridgeY) / 2 + 0.06, roofZ);
    r.rotation.z = -sx * ang;
    add(new THREE.BoxGeometry(0.04, 0.16, roofLen), teak, sx * (eaveX + 0.05), eaveY - 0.03, roofZ); // fascia board
  }
  add(new THREE.BoxGeometry(0.26, 0.1, roofLen + 0.04), new THREE.MeshStandardMaterial({ color: 0x3e4146, roughness: 0.5, metalness: 0.3 }),
    0, ridgeY + 0.1, roofZ); // ridge cap

  // the front gable: planks fanning out from the bottom like rays (tebar layar), in teak
  const gableTex = canvas(512, (c, s) => {
    c.fillStyle = '#9a4c20';
    c.fillRect(0, 0, s, s);
    const ox = s / 2, oy = s * 0.98;
    for (let i = 0; i < 26; i++) {
      const a = Math.PI + (i / 25) * Math.PI;
      c.strokeStyle = i % 2 ? '#d08048' : '#b8622a';
      c.lineWidth = 10;
      c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + Math.cos(a) * s, oy + Math.sin(a) * s); c.stroke();
    }
    c.fillStyle = '#7e3c16';
    c.beginPath(); c.arc(ox, oy, s * 0.1, Math.PI, 0); c.fill();
  });
  const tri = new THREE.Shape();
  tri.moveTo(-W / 2 + 0.05, 0); tri.lineTo(W / 2 - 0.05, 0); tri.lineTo(0, ridgeY - eaveY - 0.25); tri.closePath();
  const gGeo = new THREE.ShapeGeometry(tri);
  const uv = gGeo.attributes.uv, gp = gGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (gp.getX(i) + W / 2) / W, gp.getY(i) / (ridgeY - eaveY));
  const gable = add(gGeo, new THREE.MeshStandardMaterial({ map: gableTex, color: gableTex ? 0xffffff : 0xb8622a, roughness: 0.7, side: THREE.DoubleSide }),
    0, eaveY + 0.15, back - 0.02);
  gable.castShadow = false;
  add(new THREE.BoxGeometry(W - 3.2, 0.12, 0.08), dark, 0, eaveY + 0.95, back + 0.02); // alang across the gable

  // ---- papan cantik: carved boards with pointed, pierced lobes, all along the edges ----
  const scallopTex = canvas(256, (c, sz) => {
    c.clearRect(0, 0, sz, sz);
    c.fillStyle = '#c86a2e';
    c.fillRect(0, 0, sz, sz * 0.45);
    const n = 4, w = sz / n;
    for (let i = 0; i < n; i++) { // a pointed lobe hanging from each section, with a hole cut in it
      c.beginPath();
      c.moveTo(i * w, sz * 0.4);
      c.quadraticCurveTo(i * w + w * 0.1, sz * 0.95, i * w + w / 2, sz * 0.98);
      c.quadraticCurveTo(i * w + w * 0.9, sz * 0.95, (i + 1) * w, sz * 0.4);
      c.fill();
    }
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) { // a diamond pierced in each lobe, small holes along the top
      const cx = i * w + w / 2, cy = sz * 0.64;
      c.beginPath(); c.moveTo(cx, cy - w * 0.16); c.lineTo(cx + w * 0.11, cy); c.lineTo(cx, cy + w * 0.16); c.lineTo(cx - w * 0.11, cy); c.fill();
    }
    for (let i = 0; i <= n * 2; i++) { c.beginPath(); c.arc((i * w) / 2, sz * 0.2, w * 0.06, 0, Math.PI * 2); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  });
  const trim = (len, h, x, y, z, ry = 0, rz = 0) => {
    const tex = scallopTex?.clone();
    if (tex) { tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(Math.round(len / 0.5), 1); tex.needsUpdate = true; }
    const m = add(new THREE.PlaneGeometry(len, h), new THREE.MeshStandardMaterial({
      map: tex, color: tex ? 0xffffff : 0xc86a2e, transparent: !!tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }), x, y, z);
    m.rotation.set(0, ry, rz, 'YXZ');
    m.castShadow = false;
    return m;
  };
  // under the verandah's edge (not across the stairs)
  for (const sx of [-1, 1]) trim(hx - 1.1, 0.28, sx * (hx + 1.1) / 2, floorY - 0.2, front + 0.11);
  trim(front - back, 0.28, -hx - 0.11, floorY - 0.2, (front + back) / 2, Math.PI / 2);
  trim(front - back, 0.28, hx + 0.11, floorY - 0.2, (front + back) / 2, Math.PI / 2);
  // under the roof's side eaves
  trim(roofLen, 0.32, -eaveX + 0.05, eaveY - 0.27, roofZ, Math.PI / 2);
  trim(roofLen, 0.32, eaveX - 0.05, eaveY - 0.27, roofZ, Math.PI / 2);
  // along both rakes of the gable, hanging just under the roof's edge, and the barge boards over them
  for (const sx of [-1, 1]) {
    const nx = -sx * Math.sin(ang), ny = -Math.cos(ang);  // from the roof line, inwards and down
    const mx = sx * eaveX / 2, my = (eaveY + ridgeY) / 2;
    trim(slope - 0.35, 0.34, mx + nx * 0.2 - sx * 0.1, my + ny * 0.2 + 0.05, back + 0.86, 0, -sx * ang);
    const bb = add(new THREE.BoxGeometry(slope + 0.1, 0.16, 0.06), teak, mx, my + 0.1, back + 0.92);
    bb.rotation.z = -sx * ang;
  }
  // rafter ends (kasau) poking out under the eaves
  const kasau = new THREE.BoxGeometry(0.9, 0.07, 0.07);
  for (const sx of [-1, 1]) for (let z = roofZ - roofLen / 2 + 0.3; z < roofZ + roofLen / 2; z += 0.6) {
    const k = add(kasau, dark, sx * (W / 2 + 0.35), eaveY + 0.12, z);
    k.rotation.z = -sx * ang;
  }

  // ---- serambi roof: a zinc lean-to under the gable, on teak posts, with carved trim ----
  const pd = 1.15, pTop = eaveY + 0.02, pLow = eaveY - 0.5, pW = W + 0.6;
  const pAng = Math.atan2(pTop - pLow, pd), pLen = Math.hypot(pd + 0.25, pTop - pLow);
  const pz = back + pd / 2 + 0.05, py = (pTop + pLow) / 2 + 0.03;
  const porch = add(new THREE.BoxGeometry(pW, 0.05, pLen), zinc(pW, true), 0, py, pz);
  porch.rotation.x = pAng;
  const edgeZ = pz + (pLen / 2) * Math.cos(pAng), edgeY = py - (pLen / 2) * Math.sin(pAng);
  add(new THREE.BoxGeometry(pW, 0.14, 0.04), teak, 0, edgeY - 0.06, edgeZ);            // fascia
  trim(pW, 0.3, 0, edgeY - 0.28, edgeZ + 0.02);
  const postZ = back + pd - 0.1, postTop = pTop - (pTop - pLow) * ((postZ - back) / pd);
  add(new THREE.BoxGeometry(pW - 0.6, 0.12, 0.1), teak, 0, postTop - 0.06, postZ);     // the beam on the posts
  for (const x of [-hx + 0.06, -1.15, 1.15, hx - 0.06]) add(new THREE.BoxGeometry(0.15, postTop - floorY, 0.15), teak, x, (postTop + floorY) / 2, postZ);

  // ---- the house's frame shows on the walls: posts, beams, woven kelarai panels ----
  const post = new THREE.BoxGeometry(0.22, wallH + 0.2, 0.22);
  for (const x of [-W / 2, W / 2]) for (const z of [back - 0.08, bz]) add(post, teak, x, floorY + wallH / 2 + 0.05, z);
  for (const x of [-3.15, -1.25, 1.7, 3.85]) add(new THREE.BoxGeometry(0.14, wallH, 0.06), dark, x, floorY + wallH / 2, back + 0.02);
  for (const y of [floorY + 0.06, floorY + wallH - 0.08]) {
    add(new THREE.BoxGeometry(W + 0.12, 0.14, 0.08), dark, 0, y, back + 0.03);                // front beams (rasuk / alang)
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.14, depthH), dark, sx * (W / 2 + 0.06), y, back - depthH / 2);
  }
  const kelaraiTex = canvas(256, (c, sz) => {
    c.fillStyle = '#c98a50'; c.fillRect(0, 0, sz, sz);
    const n = 16, w = sz / n; // woven bamboo strips: a diamond (kelarai) twill
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const over = (Math.abs(((i + j) % 8) - 4) + Math.abs(((i - j + 64) % 8) - 4)) % 4 < 2;
      c.fillStyle = over ? '#e0a868' : '#9c5a2c';
      c.fillRect(i * w + 1, j * w + 1, w - 2, w - 2);
    }
  });
  if (kelaraiTex) { kelaraiTex.wrapS = kelaraiTex.wrapT = THREE.RepeatWrapping; kelaraiTex.repeat.set(4, 1); }
  const kelarai = new THREE.MeshStandardMaterial({ map: kelaraiTex, color: kelaraiTex ? 0xffffff : 0xc98a50, roughness: 0.9 });
  for (const sx of [-1, 1]) {
    const k = add(new THREE.PlaneGeometry(depthH - 0.6, 1.0), kelarai, sx * (W / 2 + 0.085), floorY + 0.75, back - depthH / 2);
    k.rotation.y = sx * Math.PI / 2;
    for (const z of [back - 1.6, back - 4.6]) { // side windows
      const w = add(new THREE.BoxGeometry(0.06, 1.1, 0.8), dark, sx * (W / 2 + 0.09), floorY + 1.95, z);
      w.castShadow = false;
    }
  }

  // ---- rumah dapur: the lower kitchen wing on the right, with its own roof ----
  const kx0 = W / 2, kx1 = W / 2 + 3.2, kz0 = back - 2.2, kz1 = bz + 0.4, kFloor = floorY - 0.45, kH = 2.4;
  const kcx = (kx0 + kx1) / 2, kcz = (kz0 + kz1) / 2, kw = kx1 - kx0, kd = kz0 - kz1;
  add(new THREE.BoxGeometry(kw, kH, kd), wallMat, kcx, kFloor + kH / 2, kcz);
  for (const z of [kz0 - 0.6, kz1 + 0.6]) leg(kx1 - 0.1, z, kFloor);
  const kEave = kFloor + kH - 0.1, kRidge = kEave + 1.4, kSlope = Math.hypot(kd / 2 + 0.4, kRidge - kEave), kAng = Math.atan2(kRidge - kEave, kd / 2 + 0.4);
  const kRoof = zinc(kw + 0.6, true);
  for (const sz of [-1, 1]) {
    const r = add(new THREE.BoxGeometry(kw + 0.6, 0.06, kSlope), kRoof, kcx + 0.2, (kEave + kRidge) / 2, kcz + sz * (kd / 4 + 0.1));
    r.rotation.x = sz * kAng;
  }
  const kGable = new THREE.Shape();
  kGable.moveTo(-kd / 2, 0); kGable.lineTo(kd / 2, 0); kGable.lineTo(0, kRidge - kEave); kGable.closePath();
  const kg = add(new THREE.ShapeGeometry(kGable), wallMat, kx1 + 0.01, kEave, kcz);
  kg.rotation.y = Math.PI / 2;
  add(new THREE.BoxGeometry(0.05, 1.0, 0.7), hole, kx1 + 0.03, kFloor + 1.4, kcz + 0.6);          // kitchen window
  add(new THREE.BoxGeometry(0.06, 0.12, 0.9), dark, kx1 + 0.04, kFloor + 1.95, kcz + 0.6);

  // ---- railings: flat cut-out balusters (papan larik) between a top and a bottom rail ----
  const balTex = canvas(128, (c, s) => {
    c.clearRect(0, 0, s, s);
    c.fillStyle = '#b8622a';
    // half-widths (share of the tile) down a vase-shaped baluster, top to bottom
    const prof = [[0.3, 0], [0.3, 0.08], [0.14, 0.14], [0.2, 0.22], [0.36, 0.42], [0.2, 0.62], [0.13, 0.7], [0.24, 0.76], [0.13, 0.84], [0.3, 0.92], [0.3, 1]];
    c.beginPath();
    prof.forEach(([r, y], i) => (i ? c.lineTo : c.moveTo).call(c, s / 2 - r * s, y * s));
    [...prof].reverse().forEach(([r, y]) => c.lineTo(s / 2 + r * s, y * s));
    c.fill();
    c.globalCompositeOperation = 'destination-out'; // a teardrop cut in its belly
    c.beginPath(); c.ellipse(s / 2, s * 0.42, s * 0.07, s * 0.13, 0, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'source-over';
  });
  const railPost = new THREE.BoxGeometry(0.12, 0.8, 0.12);
  const railCap = new THREE.ConeGeometry(0.11, 0.16, 4);
  railCap.rotateY(Math.PI / 4);
  const railing = (x0, z0, x1, z1, posts = [true, true]) => {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const tex = balTex?.clone();
    if (tex) { tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(Math.round(len / 0.15), 1); tex.needsUpdate = true; }
    const panel = add(new THREE.PlaneGeometry(len, 0.56), new THREE.MeshStandardMaterial({
      map: tex, color: tex ? 0xffffff : 0xb8622a, transparent: !!tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }),
    cx, floorY + 0.38, cz);
    panel.rotation.y = ry;
    add(new THREE.BoxGeometry(len, 0.05, 0.11), teak, cx, floorY + 0.68, cz).rotation.y = ry;  // top rail
    add(new THREE.BoxGeometry(len, 0.07, 0.08), teak, cx, floorY + 0.07, cz).rotation.y = ry;  // bottom rail
    const n = Math.max(1, Math.round(len / 1.8));
    for (let i = 0; i <= n; i++) {
      if ((i === 0 && !posts[0]) || (i === n && !posts[1])) continue;
      const x = x0 + (dx * i) / n, z = z0 + (dz * i) / n;
      add(railPost, teak, x, floorY + 0.4, z);
      add(railCap, dark, x, floorY + 0.88, z);
    }
  };

  // ---- tangga batu: a Melaka stair, plastered cream, flaring out at the foot ----
  const steps = 5, rise = (floorY - GROUND) / steps, run = 0.38, L = steps * run, Lw = L + 0.3, T = 0.24;
  const inner = (z) => 0.8 + 0.6 * Math.max(0, (z - front) / Lw) ** 2;   // half-width between the side walls
  const plaster = new THREE.MeshStandardMaterial({ color: 0xefe4c8, roughness: 0.9, side: THREE.DoubleSide });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0xe6e1d6, roughness: 0.85 });
  for (let i = 0; i < steps; i++) {
    const topY = floorY - (i + 1) * rise + 0.06, z0 = front + run * i;
    const a = inner(z0) - 0.01, b = inner(z0 + run) - 0.01, bulge = 0.03 + (0.09 * i) / (steps - 1);
    const sh = new THREE.Shape(); // in plan: wider at the front, the nose curving out
    sh.moveTo(-a, 0); sh.lineTo(a, 0); sh.lineTo(b, run); sh.quadraticCurveTo(0, run + bulge * 2, -b, run); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: topY - GROUND, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 12 });
    geo.rotateX(Math.PI / 2); // shape y -> forward (z), extruded downward from the tread
    add(geo, stepMat, 0, topY, z0);
  }
  // side walls: high at the verandah, sloping down in a curve, flaring out, a rounded nose at the foot
  const top0 = floorY + 0.5, top1 = GROUND + 0.42;
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const u = i / 28, z = front + u * Lw;
    pts.push({ z, x: inner(z), h: top1 + (top0 - top1) * (1 - u) ** 1.5 });
  }
  for (let k = 1; k <= 8; k++) {
    const a = (k / 8) * (Math.PI / 2), z = front + Lw + (top1 - GROUND) * Math.sin(a);
    pts.push({ z, x: inner(z), h: GROUND + (top1 - GROUND) * Math.cos(a) });
  }
  for (const sx of [-1, 1]) {
    const pos = [], idx = [];
    const strip = (fn) => { // one smooth face along the wall: a quad strip through all the points
      const base = pos.length / 3;
      pts.forEach((p) => pos.push(...fn(p).flat()));
      for (let i = 0; i < pts.length - 1; i++) { const v = base + i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    };
    strip((p) => [[sx * p.x, GROUND, p.z], [sx * p.x, p.h, p.z]]);                       // inner face
    strip((p) => [[sx * (p.x + T), p.h, p.z], [sx * (p.x + T), GROUND, p.z]]);           // outer face
    strip((p) => [[sx * p.x, p.h, p.z], [sx * (p.x + T), p.h, p.z]]);                    // top, round the nose
    const p0 = pts[0], v = pos.length / 3;                                               // the end at the verandah
    pos.push(sx * p0.x, GROUND, p0.z, sx * (p0.x + T), GROUND, p0.z, sx * (p0.x + T), p0.h, p0.z, sx * p0.x, p0.h, p0.z);
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    add(geo, plaster, 0, 0, 0);
    // a square pillar at the top of each wall, with a stepped cap
    const px = sx * (0.8 + T / 2), pz = front + 0.12, pH = floorY + 0.78 - GROUND;
    add(new THREE.BoxGeometry(T + 0.1, pH, T + 0.1), plaster, px, GROUND + pH / 2, pz);
    add(new THREE.BoxGeometry(T + 0.2, 0.06, T + 0.2), plaster, px, GROUND + pH + 0.03, pz);
    add(new THREE.BoxGeometry(T + 0.08, 0.08, T + 0.08), plaster, px, GROUND + pH + 0.1, pz);
    const cap = add(new THREE.ConeGeometry((T + 0.08) * 0.72, 0.12, 4), plaster, px, GROUND + pH + 0.2, pz);
    cap.rotation.y = Math.PI / 4;
  }

  // railings round the verandah: both sides, and the front either side of the stairs
  const ex = hx - 0.06, ez = front - 0.06, gap = 0.8 + T + 0.1;
  for (const sx of [-1, 1]) {
    railing(sx * ex, back + 0.1, sx * ex, ez);
    railing(sx * ex, ez, sx * gap, ez, [false, true]);
  }
  return g;
}

/** A shady tree in the yard: a trunk, a few branches and leafy clumps. */
function tree() {
  const g = new THREE.Group();
  const barkTex = canvas(128, (c, sz) => {
    c.fillStyle = '#5a3a22'; c.fillRect(0, 0, sz, sz);
    for (let i = 0; i < 60; i++) {
      c.strokeStyle = `rgba(${30 + Math.random() * 40}, ${18 + Math.random() * 20}, 8, 0.5)`;
      c.lineWidth = 1 + Math.random() * 3;
      const x = Math.random() * sz;
      c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 6, sz * 0.3, x - 6, sz * 0.7, x + 2, sz); c.stroke();
    }
  });
  if (barkTex) { barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; barkTex.repeat.set(2, 3); }
  const bark = new THREE.MeshStandardMaterial({ map: barkTex, color: barkTex ? 0xffffff : 0x5a3a22, roughness: 1 });
  // a gently twisting trunk that forks into three limbs
  const limb = (pts, r0, r1) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const geo = new THREE.TubeGeometry(curve, 16, 1, 8);
    const pos = geo.attributes.position;
    // taper the tube from r0 to r1 along its length
    const n = 17, ring = 9;
    for (let i = 0; i < pos.count; i++) {
      const seg = Math.floor(i / ring), t = Math.min(1, seg / (n - 1));
      const c = curve.getPointAt(t);
      const r = r0 + (r1 - r0) * t;
      pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * r, c.y + (pos.getY(i) - c.y) * r, c.z + (pos.getZ(i) - c.z) * r);
    }
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, bark));
  };
  limb([[0, 0, 0], [0.1, 1.2, 0.05], [-0.05, 2.4, 0], [0.05, 3.0, 0.05]], 0.4, 0.24);
  limb([[0.05, 2.7, 0.05], [0.6, 3.4, 0.3], [1.2, 3.9, 0.5]], 0.17, 0.06);
  limb([[0, 2.8, 0], [-0.7, 3.5, -0.2], [-1.3, 3.8, -0.4]], 0.16, 0.06);
  limb([[0, 3.0, 0], [0.1, 3.8, -0.6], [0.2, 4.4, -0.9]], 0.15, 0.05);
  // roots spreading into the ground
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    limb([[0, 0.5, 0], [Math.cos(a) * 0.45, 0.15, Math.sin(a) * 0.45], [Math.cos(a) * 0.9, -0.05, Math.sin(a) * 0.9]], 0.16, 0.03);
  }
  // the canopy: lumpy leafy clumps in three greens, lighter on top
  const canopy = new THREE.Group();
  const greens = [0x2f6a26, 0x3f7f2e, 0x4f9235, 0x5ea33d].map((c) => windy(new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }), 0.05, 1.5));
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 1.8;
    const y = 3.6 + rnd(-0.3, 1.2) - r * 0.25;
    const geo = new THREE.IcosahedronGeometry(rnd(0.55, 0.95), 2);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) { // lumpy, not a ball
      const v = new THREE.Vector3().fromBufferAttribute(pos, k);
      const n = 1 + 0.22 * Math.sin(v.x * 5.1 + i) * Math.cos(v.y * 4.3) + 0.12 * Math.sin(v.z * 7.7);
      pos.setXYZ(k, v.x * n, v.y * n * 0.8, v.z * n);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, greens[Math.min(3, Math.floor((y - 3.0) / 0.55 + Math.random()))] ?? greens[1]);
    m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    canopy.add(m);
  }
  g.add(canopy);
  g.userData.canopy = canopy;
  return shadowy(g);
}

// ---- the kampung around the house ---------------------------------------------
/** A coconut palm: a leaning ringed trunk, drooping fronds and a few coconuts. */
function coconutPalm(lean = 0.25, height = 6) {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(Math.sin(t * 1.2) * lean * height * 0.35, t * height, 0)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const ringTex = canvas(64, (c, s) => {
    c.fillStyle = '#8a7356'; c.fillRect(0, 0, s, s);
    c.fillStyle = 'rgba(60, 45, 30, 0.6)';
    for (let y = 0; y < s; y += 8) c.fillRect(0, y, s, 2);
  });
  if (ringTex) { ringTex.wrapS = ringTex.wrapT = THREE.RepeatWrapping; ringTex.repeat.set(1, 20); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.16, 8),
    new THREE.MeshStandardMaterial({ map: ringTex, color: ringTex ? 0xffffff : 0x8a7356, roughness: 1 })));
  const top = curve.getPoint(1);
  const frondTex = canvas(128, (c, s) => {
    c.clearRect(0, 0, s, s);
    c.strokeStyle = '#4f8a2e'; c.lineWidth = 3;
    for (let y = 4; y < s; y += 5) { // leaflets either side of the midrib
      c.beginPath(); c.moveTo(s / 2, y); c.lineTo(4, y + 16); c.moveTo(s / 2, y); c.lineTo(s - 4, y + 16); c.stroke();
    }
    c.strokeStyle = '#a9b65a'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(s / 2, 0); c.lineTo(s / 2, s); c.stroke();
  });
  const frondMat = windy(new THREE.MeshStandardMaterial({ map: frondTex, color: frondTex ? 0xffffff : 0x4f8a2e, alphaTest: 0.4,
    transparent: !!frondTex, side: THREE.DoubleSide, roughness: 0.9 }), 0.35, 2.6);
  for (let i = 0; i < 14; i++) {
    const geo = new THREE.PlaneGeometry(0.95, 2.4 + (i % 3) * 0.3, 1, 10);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k) + 1.3;          // 0 at the trunk .. 2.6 at the tip
      pos.setXYZ(k, pos.getX(k) * (1 - y / 3.2), y, -0.1 * y * y); // narrows, droops
    }
    geo.computeVertexNormals();
    const f = new THREE.Mesh(geo, frondMat);
    f.position.copy(top);
    // two layers: upper fronds reach up, lower ones hang
    f.rotation.set(i < 7 ? -0.75 - (i % 2) * 0.2 : -1.25 - (i % 3) * 0.12, (i / 7) * Math.PI * 2 + (i < 7 ? 0 : 0.45), 0, 'YXZ');
    f.userData.noShadow = true; // a see-through frond would cast a solid square
    g.add(f);
  }
  const nut = new THREE.SphereGeometry(0.13, 10, 8);
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x5f7a2a, roughness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const n = new THREE.Mesh(nut, nutMat);
    const a = i * 1.6;
    n.position.set(top.x + Math.cos(a) * 0.18, top.y - 0.25, Math.sin(a) * 0.18);
    g.add(n);
  }
  return shadowy(g);
}

/** A banana plant: a green stem and big wide leaves arching out. */
function bananaPlant() {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.0, 10),
    new THREE.MeshStandardMaterial({ color: 0x7a9a4a, roughness: 0.8 }));
  stem.position.y = 1.0;
  g.add(stem);
  const leafTex = canvas(128, (c, s) => {
    c.fillStyle = '#4f9a3a'; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(30, 70, 20, 0.5)'; c.lineWidth = 1.5;
    for (let y = 0; y < s; y += 6) { c.beginPath(); c.moveTo(s / 2, y); c.lineTo(0, y + 10); c.moveTo(s / 2, y); c.lineTo(s, y + 10); c.stroke(); }
    c.strokeStyle = '#c9d98a'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(s / 2, 0); c.lineTo(s / 2, s); c.stroke();
  });
  const leafMat = windy(new THREE.MeshStandardMaterial({ map: leafTex, color: leafTex ? 0xffffff : 0x4f9a3a, side: THREE.DoubleSide, roughness: 0.8 }), 0.25, 2);
  for (let i = 0; i < 7; i++) {
    const geo = new THREE.PlaneGeometry(0.75, 2.0, 1, 8);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k) + 1.0;
      pos.setXYZ(k, pos.getX(k) * Math.sin(Math.min(1, y / 2) * Math.PI) * 1.2, y, -0.12 * y * y);
    }
    geo.computeVertexNormals();
    const leaf = new THREE.Mesh(geo, leafMat);
    leaf.position.y = 1.9 + (i % 3) * 0.12;
    leaf.rotation.set(-0.7 - (i % 2) * 0.3, (i / 7) * Math.PI * 2, 0, 'YXZ');
    g.add(leaf);
  }
  return shadowy(g);
}

/** A bunga raya (hibiscus) bush: leafy clumps dotted with red flowers. */
function hibiscus() {
  const g = new THREE.Group();
  const leaf = windy(new THREE.MeshStandardMaterial({ color: 0x2f6e2a, roughness: 0.9, flatShading: true }), 0.04, 0.8);
  [[0, 0.35, 0, 0.42], [0.35, 0.3, 0.1, 0.32], [-0.32, 0.28, -0.05, 0.34], [0.05, 0.62, 0.05, 0.3]].forEach(([x, y, z, r]) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf);
    m.position.set(x, y, z);
    g.add(m);
  });
  const petal = new THREE.MeshStandardMaterial({ color: 0xd0102a, roughness: 0.5 });
  const flower = new THREE.CircleGeometry(0.07, 5);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, y = 0.25 + (i % 4) * 0.13;
    const f = new THREE.Mesh(flower, petal);
    f.position.set(Math.cos(a) * 0.42, y, Math.sin(a) * 0.36);
    f.lookAt(f.position.x * 3, y + 0.3, f.position.z * 3);
    g.add(f);
  }
  return shadowy(g);
}

/** A tempayan (glazed water jar) with a wooden lid and a coconut-shell gayung. */
function tempayan() {
  const g = new THREE.Group();
  const jar = new THREE.Mesh(new THREE.LatheGeometry([
    [0.001, 0], [0.16, 0.01], [0.27, 0.15], [0.31, 0.32], [0.27, 0.5], [0.19, 0.6], [0.17, 0.64], [0.19, 0.66],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 28),
  new THREE.MeshPhysicalMaterial({ color: 0x5a3018, roughness: 0.25, clearcoat: 0.7 }));
  g.add(jar);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0x8a5a32 }));
  lid.position.y = 0.68;
  g.add(lid);
  const gayung = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x5a3414, side: THREE.DoubleSide }));
  gayung.position.set(0.05, 0.78, 0);
  g.add(gayung);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 6), new THREE.MeshStandardMaterial({ color: 0xc9a25e }));
  handle.rotation.z = 1.3;
  handle.position.set(0.22, 0.74, 0);
  g.add(handle);
  return shadowy(g);
}


// ---- sky and life -----------------------------------------------------------------
/** A sky dome: blue overhead fading to the warm hazy horizon (the fog colour). */
function sky(horizon) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x6fb2e0) }, mid: { value: new THREE.Color(0xb9daee) }, bottom: { value: new THREE.Color(horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.25 ? mix(mid, top, smoothstep(0.25, 0.8, h)) : mix(bottom, mid, smoothstep(0.0, 0.25, h));
      gl_FragColor = vec4(c, 1.0); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 16), mat);
  dome.renderOrder = -1;
  return dome;
}

/** Soft white clouds that drift slowly across the sky. */
function clouds() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.35, fog: false, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 + Math.random() * 1.4, 1), mat);
      puff.position.set(k * 1.9 - 4, Math.random() * 0.8, (Math.random() - 0.5) * 2);
      puff.scale.y = 0.55;
      c.add(puff);
    }
    const a = (i / 9) * Math.PI * 2;
    c.position.set(Math.cos(a) * 45, 16 + Math.random() * 8, Math.sin(a) * 45);
    c.lookAt(0, c.position.y, 0);
    g.add(c);
  }
  return g;
}

/** A hen: plump body, tail, comb, beak and legs. Wanders and pecks (see update). */
function chicken(color = 0xf3ead8) {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
  const red = new THREE.MeshStandardMaterial({ color: 0xd0202a, roughness: 0.6 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe8a325, roughness: 0.6 });
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), body);
  b.scale.set(0.85, 0.85, 1.15);
  b.position.y = 0.2;
  g.add(b);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 6), body);
  tail.position.set(0, 0.3, -0.17);
  tail.rotation.x = -0.9;
  g.add(tail);
  const head = new THREE.Group();
  head.position.set(0, 0.33, 0.13);
  head.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), body));
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.07), red);
  comb.position.set(0, 0.07, 0);
  head.add(comb);
  const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), red);
  wattle.position.set(0, -0.05, 0.05);
  head.add(wattle);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 5), yellow);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.005, 0.08);
  head.add(beak);
  g.add(head);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 4), yellow);
    leg.position.set(sx * 0.05, 0.06, 0);
    g.add(leg);
  }
  g.userData.head = head;
  return shadowy(g);
}

/** A butterfly: two wing pairs that flap. */
function butterfly(color) {
  const g = new THREE.Group();
  const tex = canvas(64, (c, s) => {
    c.clearRect(0, 0, s, s);
    c.fillStyle = color;
    c.beginPath(); c.ellipse(s * 0.5, s * 0.35, s * 0.45, s * 0.3, 0.3, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(s * 0.4, s * 0.75, s * 0.3, s * 0.2, -0.3, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(20, 10, 5, 0.8)';
    c.beginPath(); c.arc(s * 0.6, s * 0.3, s * 0.07, 0, Math.PI * 2); c.fill();
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: tex ? 0xffffff : color, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
  const wings = [-1, 1].map((sx) => {
    const pivot = new THREE.Group();
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), mat);
    w.position.x = sx * 0.06;
    w.rotation.x = -Math.PI / 2;
    w.scale.x = sx;
    pivot.add(w);
    g.add(pivot);
    return pivot;
  });
  g.userData.wings = wings;
  return g;
}

/** A clothesline (ampaian) between two poles with a batik sarong and a towel. */
function ampaian() {
  const g = new THREE.Group();
  const pole = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
  for (const x of [-1.4, 1.4]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.0, 6), pole);
    p.position.set(x, 1.0, 0);
    g.add(p);
  }
  const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.4, 1.9, 0), new THREE.Vector3(0, 1.82, 0), new THREE.Vector3(1.4, 1.9, 0)]), 20, 0.008, 4),
  new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }));
  g.add(rope);
  const cloth = (tex, color, w, h, x) => {
    const mat = windy(new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : color, side: THREE.DoubleSide, roughness: 0.9 }), 0.18, h, true);
    const geo = new THREE.PlaneGeometry(w, h, 6, 8);
    geo.translate(0, -h / 2, 0); // hangs down from the rope
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 1.84, 0);
    g.add(m);
  };
  cloth(batikTexture(), 0x23356b, 0.9, 1.1, -0.6);
  cloth(pelikatTexture(), 0x5b1d24, 0.7, 0.9, 0.45);
  cloth(null, 0xf2b84b, 0.35, 0.5, 1.0);
  return shadowy(g);
}

/**
 * Grass tufts scattered over the yard (one instanced mesh, so it's cheap),
 * kept off the paths, the games and from under the house.
 */
function grassField(keepOut, count = 4200) {
  // a tuft: 5 thin curved blades, dark at the root and light at the tip
  const v = [], col = [];
  const dark = new THREE.Color(0x2e4f1a), tip = new THREE.Color(0xb7cf6a);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + i, w = 0.025, h = 0.2 + (i % 3) * 0.09;
    const bx = Math.cos(a) * 0.05, bz = Math.sin(a) * 0.05;            // root, spread a little
    const lean = 0.08 + (i % 2) * 0.05, tx = bx + Math.cos(a) * lean, tz = bz + Math.sin(a) * lean;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    // two triangles: base -> middle -> tip, bending outwards
    const mx = bx + (tx - bx) * 0.35, mz = bz + (tz - bz) * 0.35;
    v.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, mx + px * 0.6, h * 0.55, mz + pz * 0.6);
    v.push(bx - px, 0, bz - pz, mx + px * 0.6, h * 0.55, mz + pz * 0.6, mx - px * 0.6, h * 0.55, mz - pz * 0.6);
    v.push(mx - px * 0.6, h * 0.55, mz - pz * 0.6, mx + px * 0.6, h * 0.55, mz + pz * 0.6, tx, h, tz);
    const shade = (y) => dark.clone().lerp(tip, y / 0.4);
    [0, 0, 0.55 * h, 0, 0.55 * h, 0.55 * h, 0.55 * h, 0.55 * h, h].forEach((y) => { const c = shade(y); col.push(c.r, c.g, c.b); });
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  blade.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  blade.computeVertexNormals();
  const mat = windy(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.12, 0.4);
  const mesh = new THREE.InstancedMesh(blade, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const spots = [];
  let n = 0, tries = 0;
  while (n < count && tries < count * 8) {
    tries++;
    p.set((Math.random() - 0.5) * 32, GROUND, -7 + Math.random() * 24);
    if (keepOut.some((b) => b.containsPoint(p))) continue;
    // thicker towards the edges of the yard, sparse on the beaten earth near the stairs
    const near = Math.hypot(p.x / 6, (p.z - 7) / 4);
    if (near < 1 && Math.random() > near * 0.6) continue;
    q.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
    const k = 0.8 + Math.random() * 1.1 * Math.min(1.4, near);
    sc.set(k, k * (0.7 + Math.random() * 0.8), k);
    m.compose(p, q, sc);
    mesh.setMatrixAt(n, m);
    mesh.setColorAt(n, c.setHSL(0.23 + Math.random() * 0.06, 0.45 + Math.random() * 0.2, 0.5 + Math.random() * 0.2));
    if (n % 18 === 0) spots.push(p.clone());
    n++;
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  // little wildflowers among the grass (white, yellow, pink)
  const fl = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }), spots.length);
  const fc = [0xfff6e0, 0xf2d64b, 0xf29bb8, 0xffffff];
  spots.forEach((sp, i) => {
    q.setFromEuler(new THREE.Euler(-Math.PI / 2 + (Math.random() - 0.5) * 0.6, 0, Math.random() * 3));
    m.compose(new THREE.Vector3(sp.x + 0.08, sp.y + 0.16 + Math.random() * 0.1, sp.z), q, sc.set(1, 1, 1));
    fl.setMatrixAt(i, m);
    fl.setColorAt(i, c.setHex(fc[i % fc.length]));
  });
  g.add(fl);
  return g;
}

/** Put `obj` with its bottom-centre at (x, y, z), turned `ry`, in `parent`. */
function placeOn(parent, obj, x, y, z, ry = 0) {
  const wrap = new THREE.Group();
  wrap.add(obj);
  const b = new THREE.Box3().setFromObject(wrap);
  const c = b.getCenter(new THREE.Vector3());
  obj.position.x -= c.x;
  obj.position.z -= c.z;
  obj.position.y -= b.min.y;
  wrap.position.set(x, y, z);
  wrap.rotation.y = ry;
  parent.add(wrap);
  return wrap;
}

export class Surroundings {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.position.y = -0.05; // on the floor boards, not the mat
    scene.add(this.group);

    const house = kampungHouse(); // built in world heights: undo the group's -0.05
    house.position.y = 0.05;
    this.group.add(house);
    const { x: hx, back, front } = VERANDAH;
    const F = 0;        // verandah floor (the group already sits at -0.05)
    const G = GROUND + 0.05;
    const stair = (i) => ({ y: 0.06 - (i + 1) * ((-0.05 - GROUND) / 5), z: front + 0.38 * (i + 0.5) }); // top of step i

    // [maker, x, y, z, turn, view-from] in tour order. view-from: where the
    // camera looks from (unit-ish x/z), by default from the front (the yard).
    const PIECES = [
      // on the verandah, round the mat
      [congkak, -3.3, F, 0.2, Math.PI / 2],
      [damHaji, 3.1, F, -1.6, 0.2],
      [ularTangga, 3.3, F, 0.9, -0.15],
      [masakMasak, 1.9, F, -2.9, 0.4],
      [kompang, -0.4, F, -3.0, 0],
      [kertas, -3.4, F, -2.6, 0.5],
      // on the stairs
      [sepakRaga, 0.45, stair(1).y, stair(1).z, 0],
      [buahGetah, -0.4, stair(3).y, stair(3).z, 0.3],
      // in the yard
      [kakiHantu, -2.0, G, 6.5, 0.4],
      [guliSet, -1.6, G, 7.4, 0],
      [tengTeng, 2.6, G, 7.6, 0],
      [gasingSet, 0.6, G, 8.9, 0.5],
      [batuTujuh, -3.1, G, 9.4, 0.6],
      [kondaKondi, -0.6, G, 10.6, 0.3],
      [tujuTin, 3.4, G, 10.6, -0.3],
      [lompatTali, 5.4, G, 8.6, 0],
      [getahChain, 4.9, G, 6.2, 0.5],
      // under the tree
      [wau, -5.6, G, 8.95, 0.35],
      [tarikUpih, -4.1, G, 10.4, -0.5],
    ];
    const treeAt = new THREE.Vector3(-5.6, G, 8.2);
    const shade = tree();
    shade.position.copy(treeAt);
    this.group.add(shade);

    this.stops = [];
    const stop = (obj, from = FRONT) => {
      this.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const size = box.getSize(new THREE.Vector3());
      this.stops.push({ centre: sphere.center, radius: sphere.radius, flat: size.y < Math.max(size.x, size.z) * 0.3, from });
    };
    PIECES.forEach(([fn, x, y, z, ry]) => {
      const obj = fn();
      const wrap = placeOn(this.group, obj, x, y, z, ry);
      if (fn === gasingSet) this.top = obj.userData.spinner;
      if (fn === wau) this.wau = obj;
      // the verandah pieces are seen from the middle of the verandah, so the house is behind them
      const onVerandah = y === F;
      stop(wrap, onVerandah ? new THREE.Vector3(-x * 0.6, 0, -z * 0.6 + 1).normalize() : FRONT);
    });
    // and a layang-layang caught in the branches
    const kite = layangLayang();
    kite.rotation.set(1.2, 0.3, 0.2);
    stop(placeOn(this.group, kite, treeAt.x + 1.7, treeAt.y + 1.5, treeAt.z + 1.3, 0));

    // the kampung round it: palms, banana plants, hibiscus, a water jar, grass
    const decor = new THREE.Group();
    this.group.add(decor);
    const plant = (obj, x, z, ry = 0) => { obj.position.set(x, G, z); obj.rotation.y = ry; decor.add(obj); return obj; };
    plant(coconutPalm(0.3, 6.5), 7.2, 4.2, 2.8);
    plant(coconutPalm(0.22, 7.2), -8.2, 3.4, 0.3);
    plant(coconutPalm(0.35, 6.0), 8.6, 12.5, 3.6);
    plant(coconutPalm(0.25, 6.8), -1.5, 15.5, 1.2);
    plant(coconutPalm(0.3, 6.2), -9.5, 13.0, 0.8);
    plant(bananaPlant(), 6.4, -1.0, 0.5);
    plant(bananaPlant(), 7.4, 0.6, 2.0);
    plant(bananaPlant(), -6.6, -2.2, 1.0);
    plant(hibiscus(), -2.2, 4.3, 0);
    plant(hibiscus(), 2.4, 4.3, 1);
    plant(hibiscus(), 5.6, 2.0, 2);
    plant(hibiscus(), -5.4, 1.2, 0.5);
    plant(tempayan(), 2.0, 5.2, 0.4);
    plant(ampaian(), 8.6, 8.2, 0.3);
    this.canopy = shade.userData.canopy;
    // grass everywhere else: not under the house, on the stairs path or the games
    const keepOut = [
      new THREE.Box3(new THREE.Vector3(-hx - 0.5, -5, back - 6.6), new THREE.Vector3(hx + 0.5, 5, front + 0.3)), // under the house
      new THREE.Box3(new THREE.Vector3(-1.8, -5, front), new THREE.Vector3(1.8, 5, front + 2.8)),             // the stairs
      new THREE.Box3(new THREE.Vector3(treeAt.x - 0.6, -5, treeAt.z - 0.6), new THREE.Vector3(treeAt.x + 0.6, 5, treeAt.z + 0.6)),
      ...this.stops.map((st) => new THREE.Box3().setFromCenterAndSize(st.centre, new THREE.Vector3(1, 10, 1).multiplyScalar(1).add(new THREE.Vector3(st.radius * 2, 0, st.radius * 2)))),
      ...decor.children.map((o) => new THREE.Box3().setFromObject(o).expandByScalar(0.1)).filter((b) => b.max.y - b.min.y < 3),
    ];
    decor.add(grassField(keepOut));

    // sky and clouds (outside the group: never muted, only seen on the title/menu)
    scene.add(sky(0xf3dfc1));
    this.clouds = clouds();
    scene.add(this.clouds);

    // life: hens pecking round the yard, butterflies at the flowers, leaves falling
    this.keepOut = keepOut;
    this.hens = [0xf3ead8, 0x8a4a22, 0xc9783a].map((col, i) => {
      const h = chicken(col);
      h.position.set(-2 + i * 2.5, G, 11 - i);
      decor.add(h);
      return { mesh: h, target: h.position.clone(), wait: i, peck: 0 };
    });
    this.flies = [[-2.2, 4.3, '#f2b84b'], [2.4, 4.3, '#ffffff'], [5.6, 2.0, '#e2493a'], [-5.4, 1.2, '#7cc8f2']].map(([x, z, col], i) => {
      const b = butterfly(col);
      decor.add(b);
      return { mesh: b, home: new THREE.Vector3(x, G + 0.7, z), phase: i * 1.7 };
    });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x9a8a3a, side: THREE.DoubleSide, roughness: 1 });
    this.leaves = Array.from({ length: 10 }, (_, i) => {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.05), leafMat);
      decor.add(l);
      const st = { mesh: l, t: (i / 10) * 6 };
      this._dropLeaf(st, treeAt);
      return st;
    });
    this.treeAt = treeAt;
    this.yardY = G;

    // Every material, with its own colour, so play can mute them all
    this.mats = new Set();
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => this.mats.add(m));
    });
    this.mats.forEach((m) => {
      m.userData.base = m.color.clone();
      m.userData.glow = m.emissiveIntensity ?? 0;
    });
    this.mute = 0;      // 0 = full colour, 1 = quiet (in play)
    this._applied = -1;
    this.time = 0;
    this.tourTime = 0;
  }

  /**
   * Title screen camera: stops at each game in turn, slowly circling it,
   * the game in the middle of the screen and zoomed to its size (a wau from
   * further back, a few guli up close). Returns { pos, look }.
   */
  tour(dt, camera) {
    this.tourTime += dt;
    const st = this.stops[Math.floor(this.tourTime / HOLD) % this.stops.length];
    const t = this.tourTime % HOLD;
    // distance that makes the piece's bounding sphere fill FILL of the screen's shorter side
    const halfV = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    const dist = st.radius / Math.sin(Math.min(halfV, halfH) * FILL);
    // swaying a little round the view direction; higher for things lying flat
    const swing = Math.sin(this.tourTime * 0.35) * 0.3 + (t / HOLD - 0.5) * 0.2;
    const dir = st.from.clone().applyAxisAngle(UP, swing);
    const elev = st.flat ? 0.75 : 0.32;
    const pos = st.centre.clone()
      .addScaledVector(dir, Math.cos(elev) * dist)
      .addScaledVector(UP, Math.sin(elev) * dist);
    return { pos, look: st.centre.clone() };
  }

  /**
   * Main menu camera: on the batu seremban mat, breathing gently. The mat is
   * framed off-centre so the menu has room: right of it on wide screens,
   * above it on tall (portrait) ones.
   */
  menuShot(aspect) {
    const t = this.time;
    const sway = new THREE.Vector3(Math.sin(t * 0.3) * 0.12, Math.sin(t * 0.5) * 0.07, 0); // "breathing"
    if (aspect >= 1) {
      // the mat right of the menu (look left of it)
      return { pos: new THREE.Vector3(0, 3.3, 5.0).add(sway), look: new THREE.Vector3(-1.4, 0, 0) };
    }
    // portrait: the mat in the top part, the menu below (look under it)
    return { pos: new THREE.Vector3(0, 5, 7.5).add(sway), look: new THREE.Vector3(0, -1.6, 0) };
  }

  /**
   * Every frame. `quiet` (in play): fade the pieces to dim, washed-out
   * colours so the mat and the stones stand out; full colour otherwise.
   */
  _dropLeaf(st, at) {
    st.mesh.position.set(at.x + (Math.random() - 0.5) * 3, at.y + 3 + Math.random() * 1.2, at.z + (Math.random() - 0.5) * 3);
    st.spin = (Math.random() - 0.5) * 4;
    st.drift = Math.random() * Math.PI * 2;
  }

  /** Hens: walk to a spot, peck a few times, pick a new spot (not on a game). */
  _hens(dt) {
    const tmp = new THREE.Vector3();
    for (const h of this.hens) {
      const m = h.mesh, head = m.userData.head;
      if (h.wait > 0) {
        h.wait -= dt;
        h.peck += dt * 9;
        head.rotation.x = Math.max(0, Math.sin(h.peck)) * 1.1; // pecking at the ground
        if (h.wait <= 0) {
          for (let k = 0; k < 20; k++) {
            tmp.set(-7 + Math.random() * 14, this.yardY, 5.5 + Math.random() * 8);
            if (!this.keepOut.some((b) => b.containsPoint(tmp))) break;
          }
          h.target.copy(tmp);
        }
        continue;
      }
      head.rotation.x = 0;
      const d = tmp.subVectors(h.target, m.position);
      d.y = 0;
      const dist = d.length();
      if (dist < 0.05) { h.wait = 1.5 + Math.random() * 3; continue; }
      const step = Math.min(dist, dt * 0.45);
      m.position.addScaledVector(d.normalize(), step);
      const want = Math.atan2(d.x, d.z);
      m.rotation.y += Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y)) * Math.min(1, dt * 6);
      m.position.y = this.yardY + Math.abs(Math.sin(this.time * 12)) * 0.025; // little hops
    }
  }

  update(dt, quiet = false) {
    this.time += dt;
    WIND.value += dt;
    // the tree's crown and the clouds move slowly; life goes on in the yard
    this.canopy.rotation.z = Math.sin(this.time * 0.7) * 0.012;
    this.canopy.rotation.x = Math.sin(this.time * 0.53 + 1) * 0.01;
    this.clouds.rotation.y += dt * 0.004;
    this._hens(dt);
    for (const f of this.flies) {
      const t = this.time * 0.6 + f.phase;
      f.mesh.position.set(f.home.x + Math.sin(t) * 0.7, f.home.y + Math.sin(t * 2.3) * 0.25, f.home.z + Math.sin(t * 2) * 0.4);
      f.mesh.rotation.y = Math.atan2(Math.cos(t) * 0.7, Math.cos(t * 2) * 0.8);
      const flap = Math.sin(this.time * 18 + f.phase) * 0.9;
      f.mesh.userData.wings[0].rotation.z = flap;
      f.mesh.userData.wings[1].rotation.z = -flap;
    }
    for (const l of this.leaves) {
      const m = l.mesh;
      m.position.y -= dt * 0.35;
      m.position.x += Math.sin(this.time * 2 + l.drift) * dt * 0.3;
      m.rotation.set(Math.sin(this.time * 3 + l.drift) * 1.2, m.rotation.y + l.spin * dt, Math.cos(this.time * 2.5 + l.drift));
      if (m.position.y < this.yardY + 0.02) this._dropLeaf(l, this.treeAt);
    }
    this.top.rotation.y += dt * 22;
    this.top.rotation.x = Math.sin(this.time * 2.1) * 0.04;
    this.top.rotation.z = Math.cos(this.time * 2.1) * 0.04;
    this.wau.userData.sail.rotation.z = Math.sin(this.time * 0.8) * 0.02;

    const target = quiet ? 1 : 0;
    this.mute += (target - this.mute) * Math.min(1, dt * 3);
    if (Math.abs(this.mute - target) < 0.002) this.mute = target;
    if (this.mute === this._applied) return;
    this._applied = this.mute;
    const k = this.mute;
    const c = new THREE.Color();
    this.mats.forEach((m) => {
      const b = m.userData.base;
      const lum = b.r * 0.3 + b.g * 0.59 + b.b * 0.11;
      c.setRGB(b.r + (lum - b.r) * 0.7 * k, b.g + (lum - b.g) * 0.7 * k, b.b + (lum - b.b) * 0.7 * k);
      c.multiplyScalar(1 - 0.5 * k);
      // tint toward the warm floor so they sink into the background
      c.lerp(FLOOR_TINT, 0.25 * k);
      m.color.copy(c);
      if (m.emissive) m.emissiveIntensity = m.userData.glow * (1 - k);
    });
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const FRONT = new THREE.Vector3(0, 0, 1);
const FLOOR_TINT = new THREE.Color(0x5a3920);
