/**
 * Levels follow the traditional "buah" sequence. `picks` = how many stones
 * must be picked off the mat during each toss of the ibu.
 *
 *  GDD Stage 1 -> Buah Satu (pick one at a time)
 *  GDD Stage 3 -> Buah Dua / Tiga / Empat (progressively more per toss)
 *  GDD Stage 2 -> timbang, at the end of every level (Round.js)
 * Buah Tiga picks three stones together first, then the last one.
 */
export const LEVELS = [
  { id: 1, name: 'Buah Satu',  picks: [1, 1, 1, 1] },
  { id: 2, name: 'Buah Dua',   picks: [2, 2] },
  { id: 3, name: 'Buah Tiga',  picks: [3, 1] },
  { id: 4, name: 'Buah Empat', picks: [4] },
];
