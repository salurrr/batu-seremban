import { TUTORIAL_LEVEL } from './Tutorial.js';

// Game modes from GDD 3.0. Numbers are placeholders until the team decides.
export const MODES = {
  classic: {
    id: 'classic',
    name: 'Classic',
    description: 'Level by level, each harder with more stones to pick up.',
    timeLimit: null,
    endless: false,
  },
  timeAttack: {
    id: 'timeAttack',
    name: 'Time Attack',
    description: 'Clear as many levels as you can before time runs out.',
    timeLimit: 120, // seconds (TBD)
    endless: false,
  },
  online: {
    id: 'online',
    name: 'Online',
    description: 'Play with friends over the internet, taking turns like the real game.',
    timeLimit: null,
    endless: false,
    online: true,
  },
  // Not in the mode list: started from the main menu ("Tutorial")
  tutorial: {
    id: 'tutorial',
    name: 'Tutorial',
    description: 'Learn to play, one step at a time.',
    timeLimit: null,
    endless: false,
    tutorial: true,
    level: TUTORIAL_LEVEL,
  },
  endless: {
    id: 'endless',
    name: 'Endless',
    description: 'Play until you make a mistake. Score by levels and points.',
    timeLimit: null,
    endless: true,
  },
};
