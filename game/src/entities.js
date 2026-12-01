// entities.js — the firekeeper, the ash-wraiths that come at night, and the
// little particle system (embers, leaves, hit sparks, gather motes) that
// makes hits and pickups read at a glance.

import { PLAYER_RADIUS, WRAITH_RADIUS, WRAITH_HEALTH } from './config.js';
import { clamp, distance } from './random.js';

export class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.radius = PLAYER_RADIUS;
    this.facing = -Math.PI / 2; // aim direction, radians
    this.walkCycle = 0;
    this.moving = false;
    this.swingTimer = 0; // time left in the current swing animation
    this.swingCooldown = 0;
    this.hurtFlash = 0;
  }

  update(dt, move, aimX, aimY) {
    this.moving = move.x !== 0 || move.y !== 0;
    if (this.moving) this.walkCycle += dt * 11;
    this.facing = Math.atan2(aimY - this.y, aimX - this.x);
    if (this.swingTimer > 0) this.swingTimer -= dt;
    if (this.swingCooldown > 0) this.swingCooldown -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
  }

  get swinging() {
    return this.swingTimer > 0;
  }
}

export class Wraith {
  constructor(x, y, rng) {
    this.x = x;
    this.y = y;
    this.radius = WRAITH_RADIUS;
    this.health = WRAITH_HEALTH;
    this.speedJitter = 0.85 + rng() * 0.4;
    this.bobPhase = rng() * Math.PI * 2;
    this.attackCooldown = 0;
    this.hurtFlash = 0;
    this.dead = false;
    this.dying = 0; // >0 while the dawn-burn / banish burst plays out
  }

  update(dt) {
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    this.bobPhase += dt * 3.2;
  }

  get bob() {
    return Math.sin(this.bobPhase) * 3;
  }
}

export class Particles {
  constructor() {
    this.list = [];
  }

  spawn(x, y, options) {
    this.list.push({
      x, y,
      vx: options.vx ?? 0,
      vy: options.vy ?? 0,
      life: options.life ?? 0.6,
      age: 0,
      size: options.size ?? 3,
      color: options.color ?? '#ffd98a',
      gravity: options.gravity ?? 0,
      drag: options.drag ?? 0,
      glow: options.glow ?? false,
    });
  }

  burst(x, y, count, rng, options) {
    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2;
      const speed = (options.speedMin ?? 20) + rng() * ((options.speedMax ?? 70) - (options.speedMin ?? 20));
      this.spawn(x, y, {
        ...options,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (options.rise ?? 0),
        life: (options.life ?? 0.6) * (0.6 + rng() * 0.7),
        size: (options.size ?? 3) * (0.6 + rng() * 0.8),
      });
    }
  }

  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.drag) {
        p.vx *= 1 - p.drag * dt;
        p.vy *= 1 - p.drag * dt;
      }
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }
}

export function overlaps(a, b, pad = 0) {
  return distance(a.x, a.y, b.x, b.y) < a.radius + b.radius + pad;
}

export function keepInside(entity, width, height, margin) {
  entity.x = clamp(entity.x, margin, width - margin);
  entity.y = clamp(entity.y, margin, height - margin);
}
