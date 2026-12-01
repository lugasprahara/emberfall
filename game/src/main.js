// main.js — boots EMBERFALL: wires the canvas, input, game state and
// renderer into a loop, handles the title / game-over clicks, and reads the
// ?scene= staging parameters the maker uses to take the entry's screenshots
// (title, day, dusk, night, over). Staging only poses the real game state;
// every frame is rendered by the same code a player sees.

import { VIEW_WIDTH, VIEW_HEIGHT, PHASES } from './config.js';
import { Game } from './survival.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Wraith } from './entities.js';

const canvas = document.getElementById('game-canvas');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;

const game = new Game();
const renderer = new Renderer(canvas, game.world);
const input = new Input(canvas);

const params = new URLSearchParams(window.location.search);
const scene = params.get('scene');
if (scene) stageScene(scene, game);

// Clicks that start or restart the run; in play they are swings and builds,
// which the Game handles itself from the same queue — so on the title and
// game-over screens we drain the queue here first.
canvas.addEventListener('mousedown', () => {
  if (game.mode === 'title') {
    game.mode = 'playing';
    game.showMessage('Day 1 — gather before dusk');
  } else if (game.mode === 'over') {
    restart();
  }
});

function restart() {
  const fresh = new Game();
  fresh.mode = 'playing';
  Object.assign(game, fresh);
  game.showMessage('Day 1 — gather before dusk');
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const cam = renderer.cameraFor(game);
  const aimWorld = {
    x: input.mouseX + cam.x,
    y: input.mouseY + cam.y,
  };
  game.update(dt, input, aimWorld);
  renderer.draw(game, input);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- screenshot staging ---------------------------------------------------

function setClock(game, phaseName, progress) {
  let t = 0;
  for (const p of PHASES) {
    if (p.name === phaseName) {
      game.clock = t + p.seconds * progress;
      return;
    }
    t += p.seconds;
  }
}

function stockCamp(game) {
  // A camp a player would have by the first dusk: fire, palisade, lean-to.
  const s = game.world.spawn;
  game.placeStructure('campfire', s.x + 66, s.y + 30, 0);
  game.placeStructure('wall', s.x - 30, s.y + 118, 0);
  game.placeStructure('wall', s.x + 62, s.y + 118, 0);
  game.placeStructure('leanTo', s.x - 128, s.y - 66, 0);
  game.player.x = s.x + 6;
  game.player.y = s.y + 58;
}

function stageScene(name, game) {
  const s = game.world.spawn;
  if (name === 'title') {
    stockCamp(game);
    setClock(game, 'dusk', 0.45);
    game.inventory = { wood: 6, stone: 3, berry: 4, stew: 1 };
    game.mode = 'title';
    return;
  }
  game.mode = 'playing';
  if (name === 'day') {
    stockCamp(game);
    setClock(game, 'day', 0.42);
    game.inventory = { wood: 7, stone: 4, berry: 3, stew: 1 };
    game.hunger = 82;
    game.player.facing = -0.5;
    game.showMessage('Day 1 — the Ashwood provides', 999);
    return;
  }
  if (name === 'dusk') {
    stockCamp(game);
    setClock(game, 'dusk', 0.5);
    game.inventory = { wood: 2, stone: 1, berry: 5, stew: 0 };
    game.hunger = 64;
    game.player.x = s.x + 30;
    game.player.y = s.y + 44;
    game.player.facing = 0.7;
    game.showMessage('Dusk — cook before the dark', 999);
    return;
  }
  if (name === 'night') {
    stockCamp(game);
    setClock(game, 'night', 0.4);
    game.inventory = { wood: 4, stone: 2, berry: 1, stew: 1 };
    game.health = 76;
    game.hunger = 54;
    game.day = 2;
    game.banished = 3;
    game.gatheredTotal = 21;
    game.player.facing = 2.6;
    game.player.swingTimer = 0.14;
    const rng = game.rng;
    const spots = [
      { x: s.x - 250, y: s.y - 120 },
      { x: s.x - 190, y: s.y + 150 },
      { x: s.x + 265, y: s.y - 60 },
    ];
    for (const spot of spots) game.wraiths.push(new Wraith(spot.x, spot.y, rng));
    game.showMessage('Night 2 — they come for the light', 999);
    return;
  }
  if (name === 'over') {
    stockCamp(game);
    setClock(game, 'night', 0.7);
    game.day = 4;
    game.banished = 11;
    game.gatheredTotal = 47;
    game.health = 0;
    game.mode = 'over';
  }
}
