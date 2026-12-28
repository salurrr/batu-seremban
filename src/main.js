import { Game } from './core/Game.js';

const game = new Game({
  canvasRoot: document.getElementById('game-canvas'),
  uiRoot: document.getElementById('ui-root'),
});

game.start();

// Handy for debugging in the browser console.
window.__game = game;
