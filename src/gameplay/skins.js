/**
 * Hand skins. Traditional Malay looks, all made in code (objects/Hand.js
 * applySkin draws them). Ids must match SKINS in server/server.js.
 *
 * Rarity:
 *  - basic  : everyone has it
 *  - normal : only from the Lucky Draw (gacha)
 *  - epic / legend : bought with tokens in the shop
 *
 * look: skin = skin colour (or map = a pattern from utils/textures.js),
 *       metal / rough / emissive = material, nail = nail colour,
 *       glove = the pattern covers the hand only (the forearm stays bare skin),
       sleeve = a cloth / leather sleeve on the forearm,
 *       bangles = rings around the wrist, ring = a ring on the index finger,
 *       fx = 'glint' / 'royal' (gold sparkles + dust) / 'songket' (sparkling threads) / 'embers' / 'aura',
 *       halo = soft glow around the hand, sleeve.glow = threads that shimmer,
 *       tossFx = Legend only: 'fire' / 'gold' on every stone that is thrown (scene/TossFx.js),
 *       ribbon = a cloth tied round the forearm with swaying ends, emissiveMap = pattern that glows,
 *       outline = silhouette colour
 */
export const RARITY = {
  basic:  { name: 'Basic',  color: '#c8b89a' },
  normal: { name: 'Normal', color: '#6cc551' },
  epic:   { name: 'Epic',   color: '#b36cff' },
  legend: { name: 'Legend', color: '#ffb02e' },
};

export const SKINS = [
  {
    id: 'biasa', name: 'Tangan Biasa', rarity: 'basic',
    desc: 'Your own two hands. Every champion starts here.',
    look: {},
    swatch: ['#c98b62', '#e9b997'],
  },
  // ---- Normal: Lucky Draw only ----
  {
    id: 'inai', name: 'Inai', rarity: 'normal',
    desc: 'Henna vines and petals, like on a wedding day.',
    look: { map: 'henna', nail: 0xb5481f },
    swatch: ['#c98b62', '#8a3a16'],
  },
  {
    id: 'manik', name: 'Gelang Manik', rarity: 'normal',
    desc: 'A string of bright beads around the wrist.',
    look: { bangles: [{ z: 0.24, beads: ['#e2493a', '#f2b84b', '#2f8fce', '#f3e4c0', '#3f9e5a'] }] },
    swatch: ['#c98b62', '#e2493a', '#2f8fce'],
  },
  {
    id: 'batik', name: 'Sarung Batik', rarity: 'normal',
    desc: 'A glove of hand-drawn indigo batik flowers, with a matching batik sleeve.',
    look: {
      map: 'batik', glove: true, nail: 0x23356b, rough: 0.8, hidePalm: true, outline: 0x0e1633,
      bangles: [{ z: 0.2, color: 0x23356b }], // the glove's hem at the wrist
      sleeve: { tex: 'batikSleeve', cuff: { color: 0x23356b } }, // cream batik with indigo flowers
    },
    swatch: ['#23356b', '#f3e4c0'],
  },
  {
    id: 'pelikat', name: 'Lengan Pelikat', rarity: 'normal',
    desc: 'A sleeve of checked kain pelikat with a matching green pelikat glove, straight from the surau.',
    look: {
      map: 'pelikatGlove', glove: true, rough: 0.85, nail: 0x1a523a, hidePalm: true, outline: 0x0c2a1c,
      bangles: [{ z: 0.2, color: 0xf2b84b }],                 // the glove's gold hem
      sleeve: { tex: 'pelikat', cuff: { color: 0xf2b84b } },
    },
    swatch: ['#5b1d24', '#1a523a', '#f3e4c0'],
  },
  // ---- Epic: shop ----
  {
    id: 'songket', name: 'Lengan Songket', rarity: 'epic', price: 300,
    desc: 'Royal maroon songket whose gold threads shimmer and sparkle, with a golden cuff and an emerald ring.',
    look: {
      sleeve: { tex: 'songket', cuff: { color: 0xe8b64a, metal: 1 }, glow: { map: 'songketGlow', color: 0xffc94d, intensity: 1.1 } },
      nail: 0xe8b64a, ring: { color: 0xe8b64a, gem: 0x2fbf71 }, fx: 'songket',
    },
    swatch: ['#6e1020', '#e8b64a'],
  },
  {
    id: 'pahlawan', name: 'Tangan Pahlawan', rarity: 'epic', price: 300,
    desc: 'Awan larat war paint, a studded leather bracer, copper bands and the red cloth of a hulubalang. A red spirit rises from it.',
    look: {
      map: 'awan', rough: 0.6,
      sleeve: { tex: 'leather', short: true, studs: 0xc9874a }, ribbon: 0xa3261c,
      bangles: [{ z: 0.26, color: 0xb87333, metal: 1 }, { z: 0.68, color: 0xb87333, metal: 1 }],
      outline: 0x3a0e06, fx: 'aura',
    },
    swatch: ['#5a3520', '#b87333'],
  },
  // ---- Legend: shop ----
  {
    id: 'sultan', name: 'Emas Kesultanan', rarity: 'legend', price: 800,
    desc: 'Pure gold engraved with glowing awan larat, a ruby ring, a royal halo and a shower of gold dust. Tossed stones shine like gold coins.',
    look: {
      map: 'awanGold', emissiveMap: 'awanGoldGlow', emissive: 0xffc94d, emissiveIntensity: 0.7,
      metal: 1, rough: 0.25, nail: 0xfff1c2, hidePalm: true, outline: 0x6b4300,
      ring: { color: 0xfff1c2, gem: 0xd0102a }, bangles: [{ z: 0.24, color: 0xfff1c2, metal: 1 }],
      fx: 'royal', halo: 0xffc94d, tossFx: 'gold',
    },
    swatch: ['#f0b93a', '#d0102a', '#fff1c2'],
  },
  {
    id: 'pelita', name: 'Semangat Pelita', rarity: 'legend', price: 800,
    desc: 'Glows like an oil lamp on a Raya night, covered in living flames and trailing sparks. Tossed stones fly as fireballs.',
    look: {
      map: 'flame', emissiveMap: 'flame', armMap: 'flameArm', emissive: 0xff5a10, emissiveIntensity: 0.5,
      rough: 0.4, nail: 0xffc23a, hidePalm: true, outline: 0x7a2200, fx: 'blaze', tossFx: 'fire',
    },
    swatch: ['#ffa040', '#ff6a00', '#fff0a0'],
  },
];

export const SKIN_IDS = SKINS.map((s) => s.id);
export const skinById = (id) => SKINS.find((s) => s.id === id) ?? SKINS[0];

// ---- Lucky Draw (gacha) ----
// 50% a skin, 50% no skin. When a skin comes out, its rarity is picked by
// `odds` (so overall: 35% Normal, 10% Epic, 5% Legend). Epic / Legend can
// still be bought in the shop too.
export const GACHA = {
  cost: 50,        // tokens per draw
  chance: 0.5,     // chance of any skin
  odds: { normal: 0.7, epic: 0.2, legend: 0.1 }, // share of skin draws
  consolation: 10, // tokens back when no skin comes out
  pity: 3,         // after this many misses in a row, the next draw always gives a skin
  dupeRefund: { normal: 25, epic: 150, legend: 400 }, // tokens back for a skin you already have
};
/** Overall chance (0..1) of a rarity per draw, for the odds shown to players. */
export const gachaChance = (rarity) => GACHA.chance * (GACHA.odds[rarity] ?? 0);

// ---- Token rewards ----
export const REWARDS = {
  levelClear: 10,   // any level cleared
  perStar: 5,       // Classic: per star
  perfect: 10,      // timbang 5/5
  firstWinToday: 20,
  tutorial: 50,     // once
  onlineWin: 30,
  onlineDraw: 20,
  onlinePlay: 10,   // finishing an online match without winning
};
