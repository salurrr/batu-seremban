/**
 * Online emotes: a little pebble character ("Si Batu") pulling faces, with a
 * word in a speech bubble and a synthesized sound (SoundFX 'emote_<id>').
 * The ids must match EMOTES in server/server.js.
 */

const INK = '#4a2c17';
// A pebble, slightly lopsided, with a soft shine
const pebble = `
  <path d="M50 10C79 9 93 30 91 55C89 81 70 93 47 91C22 89 7 72 9 49C11 25 25 11 50 10Z"
    fill="#e8d6ae" stroke="${INK}" stroke-width="3.5"/>
  <path d="M28 22C36 16 48 14 58 16" stroke="#fff8e6" stroke-width="5" stroke-linecap="round" fill="none" opacity=".8"/>
  <ellipse cx="26" cy="60" rx="7" ry="4.5" fill="#f08a7a" opacity=".55"/>
  <ellipse cx="75" cy="60" rx="7" ry="4.5" fill="#f08a7a" opacity=".55"/>`;

const face = (inner) =>
  `<svg viewBox="0 0 100 100" aria-hidden="true">${pebble}${inner}</svg>`;

export const EMOTES = [
  {
    id: 'haha',
    text: 'HAHA!',
    face: face(`
      <path d="M27 44q8-10 16 0M57 44q8-10 16 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M28 55Q50 92 72 55Z" fill="#7a2318" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M31 57H69" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="50" cy="73" rx="10" ry="6" fill="#e2493a"/>
      <path d="M19 47q-6 8-2 13q5 3 7-4z" fill="#7cc8f2"/>
      <path d="M81 47q6 8 2 13q-5 3-7-4z" fill="#7cc8f2"/>`),
  },
  {
    id: 'wow',
    text: 'Wah!',
    face: face(`
      <path d="M26 30l14-5M60 25l14 5" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="36" cy="45" r="9" fill="#fff" stroke="${INK}" stroke-width="3"/>
      <circle cx="64" cy="45" r="9" fill="#fff" stroke="${INK}" stroke-width="3"/>
      <circle cx="37" cy="46" r="4" fill="${INK}"/><circle cx="65" cy="46" r="4" fill="${INK}"/>
      <ellipse cx="50" cy="70" rx="8" ry="10" fill="#7a2318" stroke="${INK}" stroke-width="3"/>
      <path d="M86 18l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#ffd27a"/>`),
  },
  {
    id: 'gg',
    text: 'Good game!',
    face: face(`
      <path d="M27 46q8-9 16 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none"/>
      <circle cx="64" cy="43" r="5" fill="${INK}"/>
      <path d="M32 60q18 18 36 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none"/>
      <g transform="translate(70 62) rotate(-12)">
        <rect x="0" y="10" width="20" height="18" rx="4" fill="#f2b84b" stroke="${INK}" stroke-width="3"/>
        <path d="M4 10V2q0-5 5-4q4 1 3 6l-1 6" fill="#f2b84b" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      </g>`),
  },
  {
    id: 'oops',
    text: 'Alamak!',
    face: face(`
      <path d="M27 36l14 5M73 36l-14 5" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="36" cy="48" r="4.5" fill="${INK}"/><circle cx="64" cy="48" r="4.5" fill="${INK}"/>
      <path d="M32 70q6-7 12 0t12 0t12 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M80 14q-9 12-6 19q4 6 10 1q4-6-4-20z" fill="#7cc8f2" stroke="${INK}" stroke-width="2.5"/>`),
  },
];

export const EMOTE_IDS = EMOTES.map((e) => e.id);
export const EMOTE_COOLDOWN = 1.5; // s, same as the server
