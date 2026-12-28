import * as THREE from 'three';

/**
 * Procedural textures drawn on a canvas, so the kampung look (GDD 5.0)
 * needs no image files. Replace with real photos in public/assets/textures later.
 */

function canvasTexture(size, draw, repeat = 1) {
  if (typeof document === 'undefined') return null; // headless tests
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  return tex;
}

/** Woven mengkuang mat: alternating over/under strips in two straw tones. */
export function tikarTexture() {
  return canvasTexture(512, (g, size) => {
    const n = 16;
    const w = size / n;
    const tones = ['#c9a25e', '#b38443', '#d8b878'];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const horizontal = (i + j) % 2 === 0;
        g.fillStyle = tones[(i * 3 + j * 7) % tones.length];
        g.fillRect(i * w, j * w, w, w);
        // shading line suggests which strip is on top
        g.strokeStyle = 'rgba(80, 50, 20, 0.35)';
        g.lineWidth = 2;
        g.beginPath();
        if (horizontal) { g.moveTo(i * w, j * w + 1); g.lineTo((i + 1) * w, j * w + 1); }
        else            { g.moveTo(i * w + 1, j * w); g.lineTo(i * w + 1, (j + 1) * w); }
        g.stroke();
      }
    }
    // red woven border pattern, common on decorated tikar
    g.fillStyle = '#8e2b1f';
    for (let i = 0; i < n; i += 2) {
      g.fillRect(i * w, 0, w, w * 0.5);
      g.fillRect(i * w + w, size - w * 0.5, w, w * 0.5);
    }
  });
}

/** Wooden floor boards (lantai papan) running left to right. */
export function papanTexture() {
  return canvasTexture(512, (g, size) => {
    const boards = 8;
    const h = size / boards;
    for (let b = 0; b < boards; b++) {
      const shade = 90 + ((b * 37) % 30);
      g.fillStyle = `rgb(${shade + 40}, ${shade}, ${shade - 40})`;
      g.fillRect(0, b * h, size, h);
      // grain
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(50, 28, 10, ${0.08 + Math.random() * 0.1})`;
        g.lineWidth = 1 + Math.random() * 2;
        const y = b * h + Math.random() * h;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(size * 0.3, y + 4, size * 0.6, y - 4, size, y);
        g.stroke();
      }
      // gap between boards
      g.fillStyle = 'rgba(30, 15, 5, 0.7)';
      g.fillRect(0, b * h, size, 3);
    }
  }, 3);
}

/**
 * Palm skin overlay: soft lighter centre fading to transparent at the edges,
 * with the three main creases. Canvas top = fingers, bottom = wrist.
 */
export function palmTexture() {
  return canvasTexture(256, (g, size) => {
    g.clearRect(0, 0, size, size);
    const grad = g.createRadialGradient(size / 2, size * 0.55, size * 0.1, size / 2, size * 0.5, size * 0.5);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.7)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);

    g.strokeStyle = 'rgba(140, 80, 55, 0.55)';
    g.lineCap = 'round';
    const line = (w, pts) => {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(pts[0] * size, pts[1] * size);
      g.bezierCurveTo(pts[2] * size, pts[3] * size, pts[4] * size, pts[5] * size, pts[6] * size, pts[7] * size);
      g.stroke();
    };
    // Heart line (under the fingers), head line (across), life line (around the thumb mound).
    // The thumb is on the right side of the texture (+x).
    line(3, [0.12, 0.28, 0.35, 0.22, 0.6, 0.3, 0.82, 0.24]);
    line(3, [0.15, 0.45, 0.4, 0.38, 0.6, 0.42, 0.85, 0.36]);
    line(3.5, [0.82, 0.36, 0.6, 0.5, 0.58, 0.75, 0.68, 0.95]);
  });
}

// ---- hand skins (gameplay/skins.js) ------------------------------------------------

/** Inai (henna): warm skin with orange-brown vines, dots and petals. */
export function hennaTexture() {
  return canvasTexture(256, (g, s) => {
    g.fillStyle = '#c98b62';
    g.fillRect(0, 0, s, s);
    g.strokeStyle = '#8a3a16';
    g.fillStyle = '#8a3a16';
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { // vines with curls
      const y0 = (k + 0.5) * (s / 3);
      g.beginPath();
      g.moveTo(0, y0);
      for (let x = 0; x <= s; x += 32) g.quadraticCurveTo(x + 16, y0 + (x / 32 % 2 ? 18 : -18), x + 32, y0);
      g.stroke();
      for (let x = 16; x < s; x += 64) { // petals
        for (let a = 0; a < 5; a++) {
          g.beginPath();
          g.ellipse(x + Math.cos(a * 1.257) * 9, y0 - 26 + Math.sin(a * 1.257) * 9, 6, 3, a * 1.257, 0, Math.PI * 2);
          g.stroke();
        }
      }
    }
    for (let i = 0; i < 70; i++) { g.beginPath(); g.arc((i * 53) % s, (i * 97) % s, 2, 0, 7); g.fill(); }
  }, 2);
}

/**
 * Batik: flowers and leaves drawn with canting lines. Default = the indigo
 * glove; `c` swaps the colours (e.g. the cream sleeve that goes with it).
 */
const BATIK_INDIGO = { bg: '#23356b', petal: '#f3e4c0', heart: '#c0582a', line: '#7f9fd6' };
export function batikTexture(c = BATIK_INDIGO) {
  return canvasTexture(256, (g, s) => {
    g.fillStyle = c.bg;
    g.fillRect(0, 0, s, s);
    const flower = (cx, cy, r) => {
      g.fillStyle = c.petal;
      for (let a = 0; a < 6; a++) {
        g.beginPath();
        g.ellipse(cx + Math.cos(a * 1.047) * r, cy + Math.sin(a * 1.047) * r, r * 0.75, r * 0.4, a * 1.047, 0, 7);
        g.fill();
      }
      g.fillStyle = c.heart;
      g.beginPath(); g.arc(cx, cy, r * 0.55, 0, 7); g.fill();
      g.strokeStyle = c.bg; g.lineWidth = 2;
      g.beginPath(); g.arc(cx, cy, r * 0.3, 0, 7); g.stroke();
    };
    g.strokeStyle = c.line; g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      g.beginPath(); g.moveTo(0, i * 48 + 10); g.bezierCurveTo(80, i * 48 - 30, 170, i * 48 + 50, s, i * 48 + 10); g.stroke();
    }
    [[60, 60, 22], [190, 70, 16], [128, 160, 26], [40, 210, 16], [215, 215, 20]].forEach(([x, y, r]) => flower(x, y, r));
    g.fillStyle = c.petal;
    for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 71) % s, (i * 37) % s, 2.2, 0, 7); g.fill(); }
  }, 2);
}

/** The Sarung Batik sleeve: cream cloth with indigo flowers (the glove's colours swapped). */
export function batikSleeveTexture() {
  return batikTexture({ bg: '#efe0bd', petal: '#23356b', heart: '#c0582a', line: '#b9a37a' });
}

/** Kain pelikat: woven plaid checks (maroon ground with green, cream, gold and navy bands by default). */
const PELIKAT_MAROON = { bg: '#5b1d24', bands: ['rgba(26, 82, 58, 0.85)', 'rgba(243, 228, 192, 0.8)', 'rgba(26, 82, 58, 0.85)',
  'rgba(242, 184, 75, 0.85)', 'rgba(20, 30, 70, 0.7)'] };
export function pelikatTexture(c = PELIKAT_MAROON) {
  return canvasTexture(256, (g, s) => {
    g.fillStyle = c.bg;
    g.fillRect(0, 0, s, s);
    const bands = [[0, 40], [64, 10], [96, 40], [160, 6], [192, 40]].map(([o, w], i) => [o, w, c.bands[i]]);
    for (const [o, w, c] of bands) { g.fillStyle = c; g.fillRect(o, 0, w, s); g.fillRect(0, o, s, w); }
    g.strokeStyle = 'rgba(0, 0, 0, 0.12)'; g.lineWidth = 1;
    for (let i = 0; i < s; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke(); } // twill weave
  }, 2);
}

/** Songket: deep maroon silk woven with gold diamonds (pucuk rebung). */
export function songketTexture(bg = '#6e1020', gold = '#e8b64a') {
  return canvasTexture(256, (g, s) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, s, s);
    g.fillStyle = gold;
    g.strokeStyle = gold;
    g.lineWidth = 3;
    const cell = 64;
    for (let y = 0; y < s; y += cell) {
      for (let x = 0; x < s; x += cell) {
        const cx = x + cell / 2, cy = y + cell / 2;
        g.beginPath(); g.moveTo(cx, cy - 26); g.lineTo(cx + 26, cy); g.lineTo(cx, cy + 26); g.lineTo(cx - 26, cy); g.closePath(); g.stroke();
        g.beginPath(); g.moveTo(cx, cy - 12); g.lineTo(cx + 12, cy); g.lineTo(cx, cy + 12); g.lineTo(cx - 12, cy); g.closePath(); g.fill();
        g.fillRect(x, y, 4, 4);
      }
    }
    g.fillRect(0, 0, s, 5); g.fillRect(0, s / 2 - 2, s, 4);
  }, 2);
}

/** Pahlawan bracer: dark tooled leather with stitching. */
export function leatherTexture() {
  return canvasTexture(256, (g, s) => {
    g.fillStyle = '#5a3520';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,220,180'}, ${Math.random() * 0.08})`;
      g.fillRect(Math.random() * s, Math.random() * s, 3, 3);
    }
    g.strokeStyle = '#d9b27a'; g.lineWidth = 3; g.setLineDash([10, 8]);
    [30, 226].forEach((y) => { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); });
    g.setLineDash([]);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, 128); g.lineTo(64, 90); g.lineTo(128, 128); g.lineTo(192, 90); g.lineTo(256, 128); g.stroke();
  }, 1);
}

/** Pahlawan: bold awan larat (cloud scroll) war paint over sun-darkened skin. */
const AWAN_WARRIOR = { bg: '#b87a52', line: '#4a1a0c', inner: '#a3261c' };
export function awanLaratTexture(c = AWAN_WARRIOR) {
  return canvasTexture(256, (g, s) => {
    g.fillStyle = c.bg;
    g.fillRect(0, 0, s, s);
    const scroll = (x, y, r, dir) => { // a spiral curling into itself, with a leaf tail
      g.beginPath();
      for (let a = 0; a < Math.PI * 3.2; a += 0.15) {
        const rr = r * (1 - a / (Math.PI * 3.6));
        g.lineTo(x + Math.cos(a * dir) * rr, y + Math.sin(a * dir) * rr);
      }
      g.stroke();
      g.beginPath();
      g.moveTo(x + r, y);
      g.quadraticCurveTo(x + r * 1.8, y + r * 1.2 * dir, x + r * 2.6, y + r * 0.4);
      g.stroke();
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = c.line;
    g.lineWidth = 7;
    [[50, 50, 26, 1], [180, 70, 22, -1], [110, 150, 30, 1], [40, 205, 20, -1], [200, 200, 26, 1]].forEach((a) => scroll(...a));
    g.strokeStyle = c.inner; // inner line, like the painted edge of the motif
    g.lineWidth = 2.5;
    [[50, 50, 26, 1], [180, 70, 22, -1], [110, 150, 30, 1], [40, 205, 20, -1], [200, 200, 26, 1]].forEach((a) => scroll(...a));
  }, 1);
}

/** Semangat Pelita: tongues of flame licking up over the hand (also its glow map). */
export function flameTexture() {
  return canvasTexture(256, (g, s) => {
    const bg = g.createLinearGradient(0, s, 0, 0);
    bg.addColorStop(0, '#ff9a2e');
    bg.addColorStop(1, '#ffc35a');
    g.fillStyle = bg;
    g.fillRect(0, 0, s, s);
    const flame = (x, base, w, h, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x - w, base);
      g.bezierCurveTo(x - w, base - h * 0.5, x - w * 0.2, base - h * 0.6, x, base - h);
      g.bezierCurveTo(x + w * 0.3, base - h * 0.55, x + w, base - h * 0.45, x + w, base);
      g.closePath();
      g.fill();
    };
    for (let row = 0; row < 3; row++) {        // rows of flames, wrapping (the texture repeats)
      const base = s - row * (s / 3) + 20;
      for (let i = 0; i < 6; i++) {
        const x = i * (s / 5) + (row % 2) * (s / 10);
        flame(x, base, 22, 70 + ((i * 37 + row * 11) % 30), '#e2380e');
        flame(x + 3, base, 13, 48 + ((i * 23) % 18), '#ff7a1a');
        flame(x + 4, base, 6, 26, '#ffd21a'); // yellow heart (no white: it washed out when lit)
      }
    }
  }, 2);
}

/** The same flames for the forearm, tiled more along its length so they don't stretch. */
export function flameArmTexture() {
  const t = flameTexture();
  t?.repeat.set(3, 5);
  return t;
}

// ---- variants for gloves, glow maps and the Legend skins ----------------------------

/** Lengan Pelikat glove: the same weave in green with maroon bands (the sleeve's colours swapped). */
export const pelikatGloveTexture = () => pelikatTexture({ bg: '#1a523a', bands: ['rgba(91, 29, 36, 0.85)',
  'rgba(243, 228, 192, 0.8)', 'rgba(91, 29, 36, 0.85)', 'rgba(242, 184, 75, 0.85)', 'rgba(20, 30, 70, 0.6)'] });

/** Songket glow map: only the gold threads (black = no glow). */
export const songketGlowTexture = () => songketTexture('#000000', '#ffd36b');

/** Emas Kesultanan: gold leaf engraved with awan larat. */
export const awanGoldTexture = () => awanLaratTexture({ bg: '#e9b13b', line: '#7a4c0c', inner: '#fff1c2' });

/** Glow map for the gold hand: the engraved scrolls shine. */
export const awanGoldGlowTexture = () => awanLaratTexture({ bg: '#000000', line: '#5a3a00', inner: '#ffe08a' });

/** Soft round glow (a halo behind a Legend hand). */
export function haloTexture() {
  return canvasTexture(128, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    grad.addColorStop(0.4, 'rgba(255, 255, 255, 0.35)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
}
