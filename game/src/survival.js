// survival.js — the rules of EMBERFALL: the day/night clock, hunger and
// health, gathering, building, cooking, and the ash-wraiths that hunt the
// firekeeper once the light fails. Rendering lives in render.js; this file
// only decides what is true.

import {
  PHASES, DAY_LENGTH, PLAYER_SPEED, SWING_RANGE, SWING_ARC, SWING_COOLDOWN,
  SWING_DAMAGE, HUNGER_MAX, HUNGER_DRAIN_PER_SECOND, STARVE_DAMAGE_PER_SECOND,
  BERRY_HUNGER, STEW_HUNGER, STEW_HEALTH, FIRE_HEAL_PER_SECOND,
  COLD_DAMAGE_PER_SECOND, WRAITH_SPEED, WRAITH_DAMAGE, WRAITH_LIGHT_FEAR,
  BUILD_RECIPES,
} from './config.js';
import { World, nodeYield } from './world.js';
import { Player, Wraith, Particles, overlaps, keepInside } from './entities.js';
import { mulberry32, clamp, distance, angleDelta } from './random.js';

export const CAMPFIRE_WARMTH = 195;
export const LEANTO_WARMTH = 130;

export class Game {
  constructor() {
    this.rng = mulberry32(987654321);
    this.world = new World();
    this.player = new Player(this.world.spawn.x, this.world.spawn.y);
    this.particles = new Particles();
    this.wraiths = [];
    this.structures = [];
    this.inventory = { wood: 0, stone: 0, berry: 0, stew: 0 };
    this.health = 100;
    this.hunger = HUNGER_MAX;
    this.mode = 'title'; // 'title' | 'playing' | 'over'
    this.day = 1;
    this.clock = PHASES[0].seconds + 6; // start a few seconds into the day
    this.selectedBuild = null;
    this.banished = 0;
    this.gatheredTotal = 0;
    this.spawnTimer = 0;
    this.message = '';
    this.messageTimer = 0;
    this.shakeTimer = 0;
  }

  // ---- clock ------------------------------------------------------------

  get phase() {
    let t = this.clock;
    for (const p of PHASES) {
      if (t < p.seconds) return p.name;
      t -= p.seconds;
    }
    return 'dawn';
  }

  get phaseProgress() {
    let t = this.clock;
    for (const p of PHASES) {
      if (t < p.seconds) return t / p.seconds;
      t -= p.seconds;
    }
    return 0;
  }

  // 0 at deep night, 1 at full day: drives sky light and wraith burning.
  get daylight() {
    const name = this.phase;
    const k = this.phaseProgress;
    if (name === 'day') return 1;
    if (name === 'night') return 0;
    if (name === 'dawn') return k;
    return 1 - k; // dusk
  }

  get isNight() {
    return this.phase === 'night';
  }

  advanceClock(dt) {
    const before = this.phase;
    this.clock += dt;
    if (this.clock >= DAY_LENGTH) {
      this.clock -= DAY_LENGTH;
    }
    const after = this.phase;
    if (before === 'night' && after === 'dawn') {
      this.day++;
      for (const node of this.world.nodes) {
        if (node.kind === 'bush' && node.depleted) {
          node.depleted = false;
          node.berries = 2;
          node.health = 1;
        }
      }
      this.showMessage(`Day ${this.day} — the Ashwood stirs again`);
    }
    if (before === 'dusk' && after === 'night') {
      this.showMessage('Night falls. Stay near the fire.');
    }
  }

  // ---- helpers ----------------------------------------------------------

  showMessage(text, seconds = 3.2) {
    this.message = text;
    this.messageTimer = seconds;
  }

  get score() {
    return (this.day - 1) * 100 + this.banished * 15 + this.gatheredTotal * 2;
  }

  nearestCampfire(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const s of this.structures) {
      if (s.kind !== 'campfire') continue;
      const d = distance(x, y, s.x, s.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best ? { structure: best, dist: bestDist } : null;
  }

  warmthAt(x, y) {
    for (const s of this.structures) {
      if (s.kind === 'campfire' && distance(x, y, s.x, s.y) < CAMPFIRE_WARMTH) return true;
      if (s.kind === 'leanTo' && distance(x, y, s.x, s.y) < LEANTO_WARMTH) return true;
    }
    return false;
  }

  canAfford(kind) {
    const cost = BUILD_RECIPES[kind].cost;
    return Object.entries(cost).every(([item, n]) => this.inventory[item] >= n);
  }

  placeStructure(kind, x, y, angle = 0) {
    const hp = kind === 'wall' ? 40 : kind === 'leanTo' ? 90 : 60;
    const structure = { kind, x, y, angle, hp, maxHp: hp, flicker: this.rng() * 10 };
    this.structures.push(structure);
    return structure;
  }

  buildAt(kind, x, y, angle) {
    if (!this.canAfford(kind)) return false;
    for (const [item, n] of Object.entries(BUILD_RECIPES[kind].cost)) {
      this.inventory[item] -= n;
    }
    this.placeStructure(kind, x, y, angle);
    this.particles.burst(x, y, 10, this.rng, { color: '#ffd98a', speedMax: 60, life: 0.5 });
    this.showMessage(`${BUILD_RECIPES[kind].label} built`);
    return true;
  }

  buildSpot() {
    const reach = 62;
    return {
      x: this.player.x + Math.cos(this.player.facing) * reach,
      y: this.player.y + Math.sin(this.player.facing) * reach,
    };
  }

  buildSpotValid(x, y) {
    if (x < 50 || y < 50 || x > this.world.width - 50 || y > this.world.height - 50) return false;
    if (distance(x, y, this.player.x, this.player.y) < 34) return false;
    return !this.structures.some((s) => distance(x, y, s.x, s.y) < 46);
  }

  // ---- player actions ---------------------------------------------------

  trySwing() {
    const p = this.player;
    if (p.swingCooldown > 0) return;
    p.swingTimer = 0.22;
    p.swingCooldown = SWING_COOLDOWN;

    // Wraiths first: a swing that connects with a threat always lands.
    let hitSomething = false;
    for (const w of this.wraiths) {
      if (w.dying > 0) continue;
      const d = distance(p.x, p.y, w.x, w.y);
      if (d > SWING_RANGE + w.radius) continue;
      if (Math.abs(angleDelta(p.facing, Math.atan2(w.y - p.y, w.x - p.x))) > SWING_ARC / 2) continue;
      w.health -= SWING_DAMAGE;
      w.hurtFlash = 0.18;
      hitSomething = true;
      this.particles.burst(w.x, w.y, 7, this.rng, { color: '#ffb347', speedMax: 90, life: 0.4 });
      if (w.health <= 0) this.banish(w);
    }
    if (hitSomething) return;

    // Otherwise the swing works the nearest resource node in the arc.
    let target = null;
    let targetDist = Infinity;
    for (const node of this.world.nodes) {
      if (node.depleted) continue;
      const d = distance(p.x, p.y, node.x, node.y);
      if (d > SWING_RANGE + node.radius) continue;
      if (Math.abs(angleDelta(p.facing, Math.atan2(node.y - p.y, node.x - p.x))) > SWING_ARC / 2 + 0.25) continue;
      if (d < targetDist) {
        targetDist = d;
        target = node;
      }
    }
    if (!target) return;
    target.health -= 1;
    target.shake = 0.25;
    this.particles.burst(target.x, target.y - 10, 6, this.rng, {
      color: target.kind === 'pine' ? '#7fae5a' : target.kind === 'bush' ? '#c94f7c' : '#c9cedb',
      speedMax: 70, life: 0.45,
    });
    if (target.health > 0) return;
    const yields = nodeYield(target);
    for (const [item, n] of Object.entries(yields)) {
      this.inventory[item] += n;
      this.gatheredTotal += n;
    }
    target.depleted = true;
    const label = target.kind === 'pine' ? 'Emberwood' : target.kind === 'bush' ? 'Duskberries' : 'Flintstone';
    this.showMessage(`Gathered ${label}`, 1.6);
  }

  banish(wraith) {
    wraith.dying = 0.45;
    wraith.dead = true;
    this.banished++;
    this.particles.burst(wraith.x, wraith.y, 18, this.rng, {
      color: '#ffb347', speedMax: 120, life: 0.7, glow: true,
    });
  }

  eatBerry() {
    if (this.inventory.berry <= 0) return;
    this.inventory.berry--;
    this.hunger = clamp(this.hunger + BERRY_HUNGER, 0, HUNGER_MAX);
    this.showMessage('You eat a duskberry', 1.4);
  }

  eatStew() {
    if (this.inventory.stew <= 0) return;
    this.inventory.stew--;
    this.hunger = clamp(this.hunger + STEW_HUNGER, 0, HUNGER_MAX);
    this.health = clamp(this.health + STEW_HEALTH, 0, 100);
    this.showMessage('Warm ember stew. Better.', 1.6);
  }

  cookStew() {
    const near = this.nearestCampfire(this.player.x, this.player.y);
    if (!near || near.dist > CAMPFIRE_WARMTH) {
      this.showMessage('You need a campfire to cook', 1.8);
      return;
    }
    if (this.inventory.berry < 2) {
      this.showMessage('Cooking takes 2 duskberries', 1.8);
      return;
    }
    this.inventory.berry -= 2;
    this.inventory.stew++;
    this.particles.burst(near.structure.x, near.structure.y - 14, 10, this.rng, {
      color: '#ff9c3f', speedMax: 40, life: 0.8, rise: 30, glow: true,
    });
    this.showMessage('Ember stew cooked', 1.6);
  }

  // ---- wraiths ----------------------------------------------------------

  spawnWraiths(dt) {
    if (!this.isNight) return;
    this.spawnTimer -= dt;
    const cap = 2 + this.day;
    if (this.spawnTimer > 0 || this.wraiths.length >= cap) return;
    this.spawnTimer = 3.4;
    const angle = this.rng() * Math.PI * 2;
    const dist = 640 + this.rng() * 220;
    const x = clamp(this.player.x + Math.cos(angle) * dist, 60, this.world.width - 60);
    const y = clamp(this.player.y + Math.sin(angle) * dist, 60, this.world.height - 60);
    this.wraiths.push(new Wraith(x, y, this.rng));
  }

  updateWraiths(dt) {
    const p = this.player;
    for (const w of this.wraiths) {
      w.update(dt);
      if (w.dying > 0) {
        w.dying -= dt;
        continue;
      }
      // Daylight burns them; firelight wounds and repels them.
      if (this.daylight > 0.55) {
        this.banish(w);
        continue;
      }
      const fire = this.nearestCampfire(w.x, w.y);
      if (fire && fire.dist < WRAITH_LIGHT_FEAR) {
        w.health -= 9 * dt;
        if (w.health <= 0) {
          this.banish(w);
          continue;
        }
        const away = Math.atan2(w.y - fire.structure.y, w.x - fire.structure.x);
        w.x += Math.cos(away) * WRAITH_SPEED * 0.8 * dt;
        w.y += Math.sin(away) * WRAITH_SPEED * 0.8 * dt;
        continue;
      }
      // Walls block the way: a wraith chews through instead of passing.
      let blocked = false;
      for (const s of this.structures) {
        if (s.kind !== 'wall') continue;
        if (distance(w.x, w.y, s.x, s.y) < 40) {
          blocked = true;
          if (w.attackCooldown <= 0) {
            w.attackCooldown = 0.8;
            s.hp -= 6;
            this.particles.burst(s.x, s.y, 4, this.rng, { color: '#a9805a', speedMax: 50, life: 0.35 });
            if (s.hp <= 0) this.structures.splice(this.structures.indexOf(s), 1);
          }
        }
      }
      if (blocked) continue;
      const toward = Math.atan2(p.y - w.y, p.x - w.x);
      w.x += Math.cos(toward) * WRAITH_SPEED * w.speedJitter * dt;
      w.y += Math.sin(toward) * WRAITH_SPEED * w.speedJitter * dt;
      keepInside(w, this.world.width, this.world.height, 30);
      if (overlaps(w, p) && w.attackCooldown <= 0) {
        w.attackCooldown = 0.9;
        this.health -= WRAITH_DAMAGE;
        p.hurtFlash = 0.3;
        this.shakeTimer = 0.18;
        this.particles.burst(p.x, p.y, 8, this.rng, { color: '#e2543e', speedMax: 80, life: 0.4 });
      }
    }
    // A banished wraith lingers only while its burst plays out (dying > 0).
    this.wraiths = this.wraiths.filter((w) => !w.dead || w.dying > 0);
  }

  // ---- the frame --------------------------------------------------------

  update(dt, input, aimWorld) {
    if (this.messageTimer > 0) this.messageTimer -= dt;
    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    this.particles.update(dt);
    for (const node of this.world.nodes) if (node.shake > 0) node.shake -= dt;

    if (this.mode !== 'playing') return;

    this.advanceClock(dt);

    const move = input.moveVector();
    const p = this.player;
    p.x += move.x * PLAYER_SPEED * dt;
    p.y += move.y * PLAYER_SPEED * dt;
    keepInside(p, this.world.width, this.world.height, 40);
    p.update(dt, move, aimWorld.x, aimWorld.y);

    for (const press of input.takePresses()) {
      if (press === '1') this.selectedBuild = this.selectedBuild === 'campfire' ? null : 'campfire';
      else if (press === '2') this.selectedBuild = this.selectedBuild === 'wall' ? null : 'wall';
      else if (press === '3') this.selectedBuild = this.selectedBuild === 'leanTo' ? null : 'leanTo';
      else if (press === 'escape') this.selectedBuild = null;
      else if (press === 'e') this.eatBerry();
      else if (press === 'r') this.eatStew();
      else if (press === 'f') this.cookStew();
      else if (press === ' ') this.trySwing();
    }
    for (const click of input.takeClicks()) {
      void click;
      if (this.selectedBuild) {
        const spot = this.buildSpot();
        if (this.buildSpotValid(spot.x, spot.y)) {
          if (this.buildAt(this.selectedBuild, spot.x, spot.y, p.facing)) {
            if (!input.keys.has('shift')) this.selectedBuild = null;
          } else {
            this.showMessage('Not enough materials', 1.6);
          }
        } else {
          this.showMessage('No room to build there', 1.4);
        }
      } else {
        this.trySwing();
      }
    }

    // Hunger, cold, firelight: the survival triangle.
    this.hunger = clamp(this.hunger - HUNGER_DRAIN_PER_SECOND * dt, 0, HUNGER_MAX);
    if (this.hunger <= 0) this.health -= STARVE_DAMAGE_PER_SECOND * dt;
    const warm = this.warmthAt(p.x, p.y);
    if (this.isNight && !warm) this.health -= COLD_DAMAGE_PER_SECOND * dt;
    if (warm) this.health = clamp(this.health + FIRE_HEAL_PER_SECOND * dt, 0, 100);

    this.spawnWraiths(dt);
    this.updateWraiths(dt);

    // Ambient life: campfire embers, night fireflies.
    for (const s of this.structures) {
      if (s.kind === 'campfire' && this.rng() < dt * 9) {
        this.particles.spawn(s.x + (this.rng() - 0.5) * 14, s.y - 8, {
          vx: (this.rng() - 0.5) * 12, vy: -26 - this.rng() * 22,
          life: 0.9, size: 2.2, color: '#ffb347', glow: true,
        });
      }
    }

    if (this.health <= 0) {
      this.health = 0;
      this.mode = 'over';
    }
  }

  // What the HUD should hint at right now, from context.
  contextHint() {
    if (this.mode !== 'playing') return '';
    if (this.selectedBuild) {
      const recipe = BUILD_RECIPES[this.selectedBuild];
      const cost = Object.entries(recipe.cost).map(([k, n]) => `${n} ${k}`).join(' + ');
      return `Placing ${recipe.label} (${cost}) — click to build, Esc to cancel`;
    }
    const p = this.player;
    const near = this.nearestCampfire(p.x, p.y);
    if (near && near.dist < CAMPFIRE_WARMTH && this.inventory.berry >= 2) {
      return 'F: cook ember stew (2 berries) · E: eat berry · R: eat stew';
    }
    for (const node of this.world.nodes) {
      if (node.depleted) continue;
      if (distance(p.x, p.y, node.x, node.y) < SWING_RANGE + node.radius) {
        return node.kind === 'pine' ? 'Click or Space: chop emberwood'
          : node.kind === 'bush' ? 'Click or Space: gather duskberries'
          : 'Click or Space: chip flintstone';
      }
    }
    if (this.isNight && !this.warmthAt(p.x, p.y)) return 'Cold bites — get back to firelight';
    return 'WASD move · mouse aim · 1/2/3 build · E/R eat · F cook';
  }
}
