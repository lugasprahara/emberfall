// world.js — the Ashwood: a deterministic forest of choppable pines, duskberry
// bushes and flint rocks around a small spawn clearing, plus the ground
// decoration the renderer paints (tufts, pebbles, emberflowers, dirt patches).

import { WORLD_WIDTH, WORLD_HEIGHT } from './config.js';
import { mulberry32, randRange, randInt, distance } from './random.js';

export const WORLD_SEED = 20261130;

export class World {
  constructor(seed = WORLD_SEED) {
    const rng = mulberry32(seed);
    this.width = WORLD_WIDTH;
    this.height = WORLD_HEIGHT;
    this.spawn = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
    this.nodes = [];
    this.decor = [];

    this.scatterNodes(rng);
    this.scatterDecor(rng);
  }

  scatterNodes(rng) {
    const place = (kind, count, minGap) => {
      let placed = 0;
      let guard = 0;
      while (placed < count && guard < count * 60) {
        guard++;
        const x = randRange(rng, 90, this.width - 90);
        const y = randRange(rng, 90, this.height - 90);
        if (distance(x, y, this.spawn.x, this.spawn.y) < 190) continue;
        if (this.nodes.some((n) => distance(x, y, n.x, n.y) < minGap)) continue;
        this.nodes.push(makeNode(kind, x, y, rng));
        placed++;
      }
    };
    place('pine', 64, 86);
    place('bush', 26, 120);
    place('rock', 22, 130);
  }

  scatterDecor(rng) {
    for (let i = 0; i < 900; i++) {
      this.decor.push({
        kind: 'tuft',
        x: randRange(rng, 20, this.width - 20),
        y: randRange(rng, 20, this.height - 20),
        size: randRange(rng, 5, 11),
        lean: randRange(rng, -0.35, 0.35),
      });
    }
    for (let i = 0; i < 260; i++) {
      this.decor.push({
        kind: 'pebble',
        x: randRange(rng, 20, this.width - 20),
        y: randRange(rng, 20, this.height - 20),
        size: randRange(rng, 2, 5),
      });
    }
    for (let i = 0; i < 130; i++) {
      this.decor.push({
        kind: 'flower',
        x: randRange(rng, 30, this.width - 30),
        y: randRange(rng, 30, this.height - 30),
        size: randRange(rng, 3, 5),
        hue: randInt(rng, 0, 2),
      });
    }
    for (let i = 0; i < 46; i++) {
      this.decor.push({
        kind: 'patch',
        x: randRange(rng, 60, this.width - 60),
        y: randRange(rng, 60, this.height - 60),
        size: randRange(rng, 40, 130),
      });
    }
  }

  // Resource nodes the renderer must draw in y order with the actors.
  visibleNodes(camera) {
    return this.nodes.filter(
      (n) =>
        !n.depleted &&
        n.x > camera.x - 140 &&
        n.x < camera.x + camera.w + 140 &&
        n.y > camera.y - 160 &&
        n.y < camera.y + camera.h + 140,
    );
  }
}

function makeNode(kind, x, y, rng) {
  if (kind === 'pine') {
    return {
      kind, x, y, radius: 20, health: 3, maxHealth: 3,
      scale: randRange(rng, 0.85, 1.3), sway: randRange(rng, 0, Math.PI * 2),
      depleted: false, shake: 0,
    };
  }
  if (kind === 'bush') {
    return {
      kind, x, y, radius: 22, health: 1, maxHealth: 1,
      scale: randRange(rng, 0.9, 1.2), berries: 2, regrowAt: 0,
      depleted: false, shake: 0,
    };
  }
  return {
    kind, x, y, radius: 20, health: 2, maxHealth: 2,
    scale: randRange(rng, 0.85, 1.25), depleted: false, shake: 0,
  };
}

// Yield of one fully harvested node, as inventory items.
export function nodeYield(node) {
  if (node.kind === 'pine') return { wood: 3 };
  if (node.kind === 'bush') return { berry: node.berries };
  return { stone: 2 };
}
