// Small inline SVG icons for the UI. They use currentColor, so they take the
// colour of the button or text they sit in.
const svg = (body, view = '0 0 24 24') =>
  `<svg class="icon" viewBox="${view}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICON = {
  play: svg('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'),
  restart: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>'),
  home: svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  book: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r="0.6" fill="currentColor"/>'),
  clock: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/>'),
  infinity: svg('<path d="M6.5 8.5C3 8.5 3 15.5 6.5 15.5S11 12 12 12s2.5 3.5 5.5 3.5 3.5-7 0-7S13 12 12 12s-2.5-3.5-5.5-3.5z"/>'),
  stones: svg('<ellipse cx="7" cy="15" rx="3.5" ry="2.6" fill="currentColor" stroke="none"/><ellipse cx="16" cy="16" rx="3" ry="2.3" fill="currentColor" stroke="none"/><ellipse cx="12" cy="9" rx="3.2" ry="2.5" fill="currentColor" stroke="none"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  grid: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  crown: svg('<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" stroke-width="1.4"/>'),
  learn: svg('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v6"/>'),
  hand: svg('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10V5.5a1.5 1.5 0 0 1 3 0V13M8 12.5V9a1.5 1.5 0 0 0-3 0v5a7 7 0 0 0 7 7h1a6 6 0 0 0 6-6v-4a1.5 1.5 0 0 0-3 0"/>'),
  // Token coin (gold, own colours)
  coin: '<svg class="icon coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#e8a325" stroke="#7a4c08" stroke-width="1.5"/><circle cx="12" cy="12" r="6.8" fill="#ffd36b" stroke="#b07a1e" stroke-width="1.2"/><path d="M12 7.6l1.3 2.8 3 .4-2.2 2.1.6 3L12 14.4l-2.7 1.5.6-3-2.2-2.1 3-.4z" fill="#b5740f"/></svg>',
  // Ketupat (woven palm-leaf parcel) for the Lucky Draw
  ketupat: '<svg class="ketupat-svg" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22 C46 12 40 6 30 4M50 22c4-10 10-16 20-18" stroke="#4f8a2b" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M50 18 86 54 50 90 14 54Z" fill="#9ccc4a" stroke="#3f6e1f" stroke-width="4" stroke-linejoin="round"/><path d="M32 36 68 72M41 27 77 63M23 45 59 81M68 36 32 72M59 27 23 63M77 45 41 81" stroke="#e8d36a" stroke-width="5" opacity=".9"/><path d="M50 18 86 54 50 90 14 54Z" fill="none" stroke="#3f6e1f" stroke-width="4" stroke-linejoin="round"/></svg>',
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="3"/>'),
  sparkle: svg('<path d="M12 2c.8 5.2 4.8 9.2 10 10-5.2.8-9.2 4.8-10 10-.8-5.2-4.8-9.2-10-10 5.2-.8 9.2-4.8 10-10z" fill="currentColor" stroke="none"/>'),
  star: svg('<path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill="currentColor" stroke-width="1.2"/>'),
};
