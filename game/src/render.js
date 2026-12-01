// render.js — everything EMBERFALL looks like: the painted Ashwood ground,
// pines and bushes and flint rocks, the firekeeper and the ash-wraiths, the
// day/night lighting with firelight cut into the dark, and a HUD drawn in the
// same hand as the world. Pure canvas, no images, no network.

import {
  VIEW_WIDTH, VIEW_HEIGHT, COLORS, BUILD_RECIPES, ITEM_LABELS, HUNGER_MAX,
} from './config.js';
import { CAMPFIRE_WARMTH } from './survival.js';
import { clamp } from './random.js';

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.time = 0;
    this.ground = this.paintGround(world);
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = VIEW_WIDTH;
    this.lightCanvas.height = VIEW_HEIGHT;
  }

  // The whole forest floor, painted once: grass gradient, dirt patches,
  // tufts, pebbles and emberflowers.
  paintGround(world) {
    const c = document.createElement('canvas');
    c.width = world.width;
    c.height = world.height;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, world.height);
    grad.addColorStop(0, '#467c49');
    grad.addColorStop(0.5, '#3c7040');
    grad.addColorStop(1, '#356636');
    g.fillStyle = grad;
    g.fillRect(0, 0, world.width, world.height);
    // A worn dirt clearing where the firekeeper wakes.
    const clearing = g.createRadialGradient(
      world.spawn.x, world.spawn.y, 20, world.spawn.x, world.spawn.y, 240,
    );
    clearing.addColorStop(0, 'rgba(109, 81, 54, 0.85)');
    clearing.addColorStop(1, 'rgba(109, 81, 54, 0)');
    g.fillStyle = clearing;
    g.fillRect(world.spawn.x - 260, world.spawn.y - 260, 520, 520);
    for (const d of world.decor) {
      if (d.kind === 'patch') {
        g.fillStyle = 'rgba(109, 81, 54, 0.16)';
        g.beginPath();
        g.ellipse(d.x, d.y, d.size, d.size * 0.62, d.x % 3, 0, Math.PI * 2);
        g.fill();
      } else if (d.kind === 'tuft') {
        g.strokeStyle = 'rgba(30, 84, 40, 0.8)';
        g.lineWidth = 2;
        for (let b = -1; b <= 1; b++) {
          g.beginPath();
          g.moveTo(d.x + b * 3, d.y);
          g.quadraticCurveTo(d.x + b * 3 + d.lean * 8, d.y - d.size * 0.6, d.x + b * 4 + d.lean * 12, d.y - d.size);
          g.stroke();
        }
      } else if (d.kind === 'pebble') {
        g.fillStyle = 'rgba(141, 146, 158, 0.55)';
        g.beginPath();
        g.ellipse(d.x, d.y, d.size, d.size * 0.7, 0, 0, Math.PI * 2);
        g.fill();
      } else if (d.kind === 'flower') {
        g.fillStyle = ['#e8b04b', '#c94f7c', '#e8e3d5'][d.hue];
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          g.beginPath();
          g.arc(d.x + Math.cos(a) * d.size * 0.7, d.y + Math.sin(a) * d.size * 0.7, d.size * 0.55, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#fff3c4';
        g.beginPath();
        g.arc(d.x, d.y, d.size * 0.4, 0, Math.PI * 2);
        g.fill();
      }
    }
    return c;
  }

  cameraFor(game) {
    const p = game.player;
    const x = clamp(p.x - VIEW_WIDTH / 2, 0, Math.max(0, game.world.width - VIEW_WIDTH));
    const y = clamp(p.y - VIEW_HEIGHT / 2, 0, Math.max(0, game.world.height - VIEW_HEIGHT));
    let sx = 0;
    let sy = 0;
    if (game.shakeTimer > 0) {
      const m = game.shakeTimer * 22;
      sx = (Math.random() - 0.5) * m;
      sy = (Math.random() - 0.5) * m;
    }
    return { x, y, w: VIEW_WIDTH, h: VIEW_HEIGHT, sx, sy };
  }

  draw(game, input) {
    const dt = 1 / 60;
    this.time += dt;
    const ctx = this.ctx;
    const cam = this.cameraFor(game);
    ctx.save();
    ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.translate(-cam.sx, -cam.sy);

    // Ground and everything standing on it, far to near.
    ctx.drawImage(this.ground, cam.x, cam.y, VIEW_WIDTH, VIEW_HEIGHT, 0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    this.drawActors(game, cam);
    this.drawParticles(game, cam);

    ctx.restore();
    this.drawLighting(game, cam);
    this.drawVignette(game);
    this.drawHud(game, input);
    if (game.mode === 'title') this.drawTitle(game);
    if (game.mode === 'over') this.drawGameOver(game);
  }

  drawActors(game, cam) {
    const ctx = this.ctx;
    const items = [];
    for (const node of game.world.visibleNodes(cam)) items.push({ y: node.y + 8, draw: () => this.drawNode(node) });
    for (const s of game.structures) items.push({ y: s.y + 10, draw: () => this.drawStructure(s, game) });
    for (const w of game.wraiths) items.push({ y: w.y + 6, draw: () => this.drawWraith(w) });
    items.push({ y: game.player.y + 8, draw: () => this.drawPlayer(game.player) });
    items.sort((a, b) => a.y - b.y);
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    for (const item of items) item.draw();
    // Build ghost preview floats above the world.
    if (game.mode === 'playing' && game.selectedBuild) this.drawBuildGhost(game);
    ctx.restore();
  }

  drawNode(node) {
    const ctx = this.ctx;
    const shakeX = node.shake > 0 ? Math.sin(node.shake * 46) * 3 * node.shake : 0;
    ctx.save();
    ctx.translate(node.x + shakeX, node.y);
    ctx.scale(node.scale, node.scale);
    if (node.kind === 'pine') this.drawPine(node);
    else if (node.kind === 'bush') this.drawBush(node);
    else this.drawRock(node);
    ctx.restore();
  }

  drawPine(node) {
    const ctx = this.ctx;
    if (node.depleted) {
      ctx.fillStyle = COLORS.trunk;
      ctx.fillRect(-7, -14, 14, 14);
      ctx.fillStyle = '#5d422a';
      ctx.beginPath();
      ctx.ellipse(0, -14, 8, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const sway = Math.sin(this.time * 0.9 + node.sway) * 2.2;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.trunk;
    ctx.fillRect(-4.5, -20, 9, 20);
    const tiers = [
      { w: 46, y: -18, c: COLORS.pineDark },
      { w: 37, y: -46, c: COLORS.pineMid },
      { w: 27, y: -72, c: COLORS.pineLight },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.c;
      ctx.beginPath();
      ctx.moveTo(sway + 0, t.y - 34);
      ctx.lineTo(sway * 0.4 - t.w / 2, t.y + 8);
      ctx.lineTo(sway * 0.4 + t.w / 2, t.y + 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(sway, -104, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  drawBush(node) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 24, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    if (node.depleted) {
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = 3;
      for (const a of [-0.7, -0.2, 0.35, 0.8]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.sin(a) * 10, -12, Math.sin(a) * 20, -20 - Math.cos(a) * 4);
        ctx.stroke();
      }
      return;
    }
    const blobs = [[-13, -8, 13], [0, -14, 16], [13, -8, 13], [-6, -4, 12], [7, -3, 11]];
    for (const [bx, by, br] of blobs) {
      ctx.fillStyle = COLORS.berryBush;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#35704a';
    for (const [bx, by, br] of [[-8, -12, 8], [6, -16, 9]]) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    if (node.berries > 0) {
      ctx.fillStyle = COLORS.berry;
      const spots = [[-12, -10], [-2, -18], [9, -8], [2, -5], [-7, -3], [13, -14]];
      for (let i = 0; i < node.berries * 3; i++) {
        ctx.beginPath();
        ctx.arc(spots[i][0], spots[i][1], 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawRock(node) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    if (node.depleted) {
      ctx.fillStyle = COLORS.rockDark;
      for (const [rx, ry, rr] of [[-9, -2, 5], [2, -3, 6], [10, -1, 4]]) {
        ctx.beginPath();
        ctx.arc(rx, ry, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    ctx.fillStyle = COLORS.rock;
    ctx.beginPath();
    ctx.moveTo(-19, 0);
    ctx.lineTo(-13, -15);
    ctx.lineTo(-3, -21);
    ctx.lineTo(9, -17);
    ctx.lineTo(18, -5);
    ctx.lineTo(16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#aeb4c2';
    ctx.beginPath();
    ctx.moveTo(-13, -15);
    ctx.lineTo(-3, -21);
    ctx.lineTo(2, -10);
    ctx.lineTo(-8, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(6, -11, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStructure(s, game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.kind === 'campfire') this.drawCampfire(s);
    else if (s.kind === 'wall') this.drawWall(s);
    else this.drawLeanTo(s, game);
    ctx.restore();
  }

  drawCampfire(s) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 30, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.rockDark;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 22, Math.sin(a) * 7 + 1, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.rotate(0.6);
    ctx.fillStyle = '#5d422a';
    ctx.fillRect(-14, -3, 28, 6);
    ctx.restore();
    ctx.save();
    ctx.rotate(-0.5);
    ctx.fillStyle = '#4a3421';
    ctx.fillRect(-13, -3, 26, 6);
    ctx.restore();
    const flick = 1 + Math.sin(this.time * 11 + s.flicker) * 0.13 + Math.sin(this.time * 23 + s.flicker * 2) * 0.07;
    const flame = (w, h, color, dy) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(-w * 0.7, -h * 0.55, 0, -h);
      ctx.quadraticCurveTo(w * 0.7, -h * 0.55, w, 0);
      ctx.quadraticCurveTo(0, h * 0.28, -w, 0);
      ctx.fill();
      void dy;
    };
    ctx.save();
    ctx.translate(0, -4);
    ctx.scale(flick, flick);
    flame(13, 34, COLORS.fireEdge, 0);
    flame(9, 25, COLORS.fireMid, 0);
    flame(5, 16, COLORS.fireCore, 0);
    ctx.restore();
  }

  drawWall(s) {
    const ctx = this.ctx;
    ctx.save();
    ctx.rotate(s.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-34, 4, 68, 7);
    for (let row = 0; row < 3; row++) {
      ctx.fillStyle = row % 2 ? '#6d5136' : '#7d5c3d';
      ctx.beginPath();
      ctx.roundRect(-33, -8 - row * 10, 66, 9, 4);
      ctx.fill();
    }
    ctx.fillStyle = '#4a3421';
    ctx.fillRect(-36, -34, 7, 38);
    ctx.fillRect(29, -34, 7, 38);
    if (s.hp < s.maxHp * 0.55) {
      ctx.strokeStyle = 'rgba(30,20,12,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-14, -28);
      ctx.lineTo(-6, -18);
      ctx.lineTo(-13, -9);
      ctx.moveTo(12, -30);
      ctx.lineTo(17, -20);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawLeanTo(s, game) {
    const ctx = this.ctx;
    void game;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 5, 46, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a3421';
    ctx.fillRect(-40, -26, 6, 30);
    ctx.fillRect(34, -26, 6, 30);
    // Slanted plank roof, high at the back, low at the front.
    ctx.save();
    ctx.rotate(0.16);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#7d5c3d' : '#6d5136';
      ctx.fillRect(-46 + i * 19, -38, 17, 34);
    }
    ctx.fillStyle = '#2e7d46';
    ctx.fillRect(-46, -40, 92, 5);
    ctx.restore();
    // The keeper's spare lantern glows inside the shelter.
    const glow = 0.75 + Math.sin(this.time * 7 + s.flicker) * 0.25;
    ctx.fillStyle = `rgba(255, 179, 71, ${0.85 * glow})`;
    ctx.beginPath();
    ctx.arc(0, -12, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2c2118';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-3.4, -19, 6.8, 8);
  }

  drawPlayer(p) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 15, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const bob = p.moving ? Math.abs(Math.sin(p.walkCycle)) * 2.4 : Math.sin(this.time * 2.2) * 0.7;
    ctx.translate(0, -bob);
    // Cloak.
    ctx.fillStyle = COLORS.cloak;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(13, -18, 12, 2);
    ctx.quadraticCurveTo(11, 11, 5, 12);
    ctx.lineTo(-5, 12);
    ctx.quadraticCurveTo(-11, 11, -12, 2);
    ctx.quadraticCurveTo(-13, -18, 0, -22);
    ctx.fill();
    ctx.fillStyle = COLORS.cloakShade;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(6, -4, 5, 12);
    ctx.lineTo(-5, 12);
    ctx.quadraticCurveTo(-4, -4, 0, -22);
    ctx.fill();
    // Hood and face.
    ctx.fillStyle = COLORS.hood;
    ctx.beginPath();
    ctx.arc(0, -20, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.skin;
    ctx.beginPath();
    ctx.arc(0, -18.5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22314f';
    const lookX = Math.cos(p.facing) * 2;
    const lookY = Math.sin(p.facing) * 1.4;
    ctx.beginPath();
    ctx.arc(-2.2 + lookX, -19 + lookY, 1.05, 0, Math.PI * 2);
    ctx.arc(2.2 + lookX, -19 + lookY, 1.05, 0, Math.PI * 2);
    ctx.fill();
    // Lantern staff, held toward the aim.
    const hx = Math.cos(p.facing) * 15;
    const hy = Math.sin(p.facing) * 11 - 4;
    ctx.strokeStyle = '#4a3421';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    const glowPulse = 0.8 + Math.sin(this.time * 6) * 0.2;
    ctx.fillStyle = `rgba(255, 199, 102, ${glowPulse})`;
    ctx.beginPath();
    ctx.arc(hx, hy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2c2118';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(hx - 3.2, hy - 4.6, 6.4, 8);
    // Hurt flash.
    if (p.hurtFlash > 0) {
      ctx.fillStyle = `rgba(226, 84, 62, ${p.hurtFlash * 1.6})`;
      ctx.beginPath();
      ctx.arc(0, -8, 17, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Swing slash, drawn in world space around the keeper.
    if (p.swinging) {
      const progress = 1 - p.swingTimer / 0.22;
      const start = p.facing - 1.15 + progress * 1.7;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = `rgba(255, 230, 170, ${0.85 * (1 - progress * 0.6)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 46, start, start + 0.75);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 54, start + 0.1, start + 0.6);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawWraith(w) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(w.x, w.y + w.bob);
    const fade = w.dying > 0 ? clamp(w.dying / 0.45, 0, 1) : 1;
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 12 - w.bob, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tattered cloak: a bell of dark cloth with a torn hem.
    ctx.fillStyle = w.hurtFlash > 0 ? '#4a4570' : COLORS.wraithBody;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(15, -20, 14, 2);
    ctx.lineTo(10, 12);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 13);
    ctx.lineTo(-5, 5);
    ctx.lineTo(-10, 12);
    ctx.lineTo(-14, 2);
    ctx.quadraticCurveTo(-15, -20, 0, -24);
    ctx.fill();
    ctx.fillStyle = COLORS.wraithTear;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(7, -12, 6, 4);
    ctx.lineTo(0, 9);
    ctx.lineTo(-6, 4);
    ctx.quadraticCurveTo(-7, -12, 0, -24);
    ctx.fill();
    // Ember eyes and a burning core.
    const eyeGlow = 0.7 + Math.sin(this.time * 5 + w.bobPhase) * 0.3;
    ctx.fillStyle = `rgba(255, 179, 71, ${eyeGlow})`;
    ctx.beginPath();
    ctx.arc(-4.4, -16, 2.3, 0, Math.PI * 2);
    ctx.arc(4.4, -16, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 120, 60, ${0.55 * eyeGlow})`;
    ctx.beginPath();
    ctx.arc(0, -4, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawParticles(game, cam) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    for (const p of game.particles.list) {
      const k = 1 - p.age / p.life;
      ctx.globalAlpha = clamp(k, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.glow ? 0.7 + k * 0.5 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawBuildGhost(game) {
    const ctx = this.ctx;
    const spot = game.buildSpot();
    const valid = game.buildSpotValid(spot.x, spot.y) && game.canAfford(game.selectedBuild);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.translate(spot.x, spot.y);
    ctx.fillStyle = valid ? 'rgba(120, 220, 130, 0.35)' : 'rgba(226, 84, 62, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = valid ? '#7ddc84' : '#e2543e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.selectedBuild === 'campfire' ? '✦' : game.selectedBuild === 'wall' ? '▦' : '⌂', 0, 7);
    ctx.restore();
  }

  // Darkness with firelight punched through it, plus a warm bloom at fires.
  drawLighting(game, cam) {
    const ctx = this.ctx;
    const dark = 1 - game.daylight;
    if (dark <= 0.02 && game.phase === 'day') return;
    const lctx = this.lightCanvas.getContext('2d');
    lctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = `rgba(9, 11, 34, ${0.18 + dark * 0.62})`;
    lctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    lctx.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, strength) => {
      const sx = x - cam.x;
      const sy = y - cam.y;
      if (sx < -r || sy < -r || sx > VIEW_WIDTH + r || sy > VIEW_HEIGHT + r) return;
      const g = lctx.createRadialGradient(sx, sy, r * 0.12, sx, sy, r);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(sx, sy, r, 0, Math.PI * 2);
      lctx.fill();
    };
    for (const s of game.structures) {
      if (s.kind === 'campfire') hole(s.x, s.y, CAMPFIRE_WARMTH * (1.14 + Math.sin(this.time * 9 + s.flicker) * 0.05), 0.96);
      if (s.kind === 'leanTo') hole(s.x, s.y, 130, 0.7);
    }
    hole(game.player.x, game.player.y, 118, 0.82);
    for (const w of game.wraiths) hole(w.x, w.y, 44, 0.35);
    ctx.drawImage(this.lightCanvas, 0, 0);
    // Warm bloom over each fire.
    if (dark > 0.1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of game.structures) {
        if (s.kind !== 'campfire') continue;
        const sx = s.x - cam.x;
        const sy = s.y - cam.y;
        const r = 120 + Math.sin(this.time * 9 + s.flicker) * 8;
        const g = ctx.createRadialGradient(sx, sy - 8, 4, sx, sy - 8, r);
        g.addColorStop(0, `rgba(255, 150, 60, ${0.20 * dark})`);
        g.addColorStop(1, 'rgba(255, 150, 60, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy - 8, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      this.drawStarsAndMoon(game, dark);
    }
  }

  drawStarsAndMoon(game, dark) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = dark * 0.9;
    ctx.fillStyle = '#dfe8ff';
    for (let i = 0; i < 60; i++) {
      const x = ((i * 173) % 1280) + Math.sin(i * 7) * 6;
      const y = (i * 89) % 300;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(this.time * 1.4 + i));
      ctx.globalAlpha = dark * tw * 0.8;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = dark;
    ctx.fillStyle = '#e9edf7';
    ctx.beginPath();
    ctx.arc(1186, 152, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(9, 11, 34, 0.92)';
    ctx.beginPath();
    ctx.arc(1175, 144, 20, 0, Math.PI * 2);
    ctx.fill();
    void game;
    ctx.restore();
  }

  drawVignette(game) {
    const ctx = this.ctx;
    const strength = game.mode === 'playing' ? 0.34 : 0.2;
    const g = ctx.createRadialGradient(
      VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.42,
      VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.86,
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(4,5,12,${strength})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }

  // ---- HUD ---------------------------------------------------------------

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 176, 75, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  bar(x, y, w, h, frac, color, label) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    if (frac > 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
      ctx.fill();
    }
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 8, y + h - 4.5);
  }

  drawHud(game, input) {
    if (game.mode === 'title') return;
    const ctx = this.ctx;
    void input;
    // Vitals, top left.
    this.panel(16, 16, 252, 86);
    this.bar(30, 30, 224, 17, game.health / 100, COLORS.health, `HEALTH ${Math.ceil(game.health)}`);
    this.bar(30, 56, 224, 17, game.hunger / HUNGER_MAX, COLORS.hunger, `HUNGER ${Math.ceil(game.hunger)}`);
    ctx.fillStyle = game.isNight && !game.warmthAt(game.player.x, game.player.y) ? '#8fc3ff' : COLORS.textDim;
    ctx.font = '12px Georgia, serif';
    ctx.fillText(
      game.isNight
        ? (game.warmthAt(game.player.x, game.player.y) ? 'Warm by the fire' : 'COLD — find firelight!')
        : game.phase === 'dusk' ? 'Dusk — night is coming' : 'Gather by day, burn by night',
      30, 94,
    );
    // Day and score, top right.
    this.panel(VIEW_WIDTH - 268, 16, 252, 86);
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 17px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Day ${game.day} · ${phaseLabel(game)}`, VIEW_WIDTH - 30, 42);
    ctx.font = '13px Georgia, serif';
    ctx.fillStyle = COLORS.textDim;
    ctx.fillText(`Wraiths banished ${game.banished} · Score ${game.score}`, VIEW_WIDTH - 30, 66);
    this.drawClockDial(game, VIEW_WIDTH - 44, 88);
    ctx.textAlign = 'left';

    // Message toast.
    if (game.messageTimer > 0 && game.message) {
      ctx.font = 'bold 17px Georgia, serif';
      const w = ctx.measureText(game.message).width + 36;
      ctx.globalAlpha = clamp(game.messageTimer, 0, 1);
      this.panel(VIEW_WIDTH / 2 - w / 2, 24, w, 34);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'center';
      ctx.fillText(game.message, VIEW_WIDTH / 2, 47);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }

    // Inventory and build bar, bottom centre.
    const items = ['wood', 'stone', 'berry', 'stew'];
    const slotW = 74;
    const totalW = items.length * slotW + 16 + 3 * 118;
    const startX = VIEW_WIDTH / 2 - totalW / 2;
    const baseY = VIEW_HEIGHT - 86;
    this.panel(startX - 10, baseY - 8, totalW + 20, 78);
    items.forEach((item, i) => {
      const x = startX + i * slotW;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(x, baseY, 64, 46, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,176,75,0.35)';
      ctx.stroke();
      this.drawItemIcon(item, x + 32, baseY + 19);
      ctx.fillStyle = COLORS.text;
      ctx.font = 'bold 14px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${game.inventory[item]}`, x + 32, baseY + 62);
      ctx.font = '9.5px Georgia, serif';
      ctx.fillStyle = COLORS.textDim;
      ctx.fillText(ITEM_LABELS[item], x + 32, baseY - 4 + 78 - 66);
      ctx.textAlign = 'left';
    });
    const buildX = startX + items.length * slotW + 16;
    Object.entries(BUILD_RECIPES).forEach(([kind, recipe], i) => {
      const x = buildX + i * 118;
      const afford = game.canAfford(kind);
      const selected = game.selectedBuild === kind;
      ctx.fillStyle = selected ? 'rgba(232,176,75,0.30)' : 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.roundRect(x, baseY, 108, 46, 8);
      ctx.fill();
      ctx.strokeStyle = selected ? COLORS.hudEdge : 'rgba(232,176,75,0.3)';
      ctx.stroke();
      ctx.fillStyle = afford ? COLORS.text : 'rgba(245,234,210,0.4)';
      ctx.font = 'bold 12.5px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${recipe.key} ${recipe.label}`, x + 54, baseY + 19);
      ctx.font = '10.5px Georgia, serif';
      ctx.fillStyle = afford ? COLORS.textDim : 'rgba(226,84,62,0.9)';
      const cost = Object.entries(recipe.cost).map(([k, n]) => `${n} ${k}`).join(' + ');
      ctx.fillText(cost, x + 54, baseY + 36);
      ctx.textAlign = 'left';
    });

    // Context hint.
    const hint = game.contextHint();
    if (hint && game.mode === 'playing') {
      ctx.font = '13.5px Georgia, serif';
      const w = ctx.measureText(hint).width + 28;
      ctx.fillStyle = 'rgba(12,14,26,0.6)';
      ctx.beginPath();
      ctx.roundRect(VIEW_WIDTH / 2 - w / 2, baseY - 44, w, 26, 13);
      ctx.fill();
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'center';
      ctx.fillText(hint, VIEW_WIDTH / 2, baseY - 26);
      ctx.textAlign = 'left';
    }
  }

  drawClockDial(game, cx, cy) {
    const ctx = this.ctx;
    // A small sun/moon dial: a dot travels the arc with the clock.
    const t = game.clock / (12 + 78 + 16 + 54);
    const angle = -Math.PI + t * Math.PI * 2;
    ctx.strokeStyle = 'rgba(232,176,75,0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = game.isNight ? '#dfe8ff' : '#ffd98a';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(angle) * 9, cy + Math.sin(angle) * 9, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  drawItemIcon(item, x, y) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    if (item === 'wood') {
      ctx.rotate(-0.5);
      ctx.fillStyle = '#6d5136';
      ctx.fillRect(-11, -3.4, 22, 6.8);
      ctx.fillStyle = '#8a6a45';
      ctx.beginPath();
      ctx.ellipse(11, 0, 3.4, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (item === 'stone') {
      ctx.fillStyle = COLORS.rock;
      ctx.beginPath();
      ctx.moveTo(-9, 5);
      ctx.lineTo(-5, -6);
      ctx.lineTo(4, -8);
      ctx.lineTo(10, 1);
      ctx.lineTo(7, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(1, -4, 2.4, 2.4);
    } else if (item === 'berry') {
      ctx.fillStyle = COLORS.berry;
      for (const [bx, by] of [[-5, 2], [4, 3], [0, -5]]) {
        ctx.beginPath();
        ctx.arc(bx, by, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#2c5e35';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.quadraticCurveTo(2, -10, 6, -11);
      ctx.stroke();
    } else {
      // A steaming bowl of ember stew.
      ctx.fillStyle = '#8a4b2a';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#e2543e';
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,234,210,0.75)';
      ctx.lineWidth = 1.6;
      for (const sx of [-4, 2]) {
        ctx.beginPath();
        ctx.moveTo(sx, -5);
        ctx.quadraticCurveTo(sx + 2, -9, sx, -13);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---- screens -------------------------------------------------------------

  drawTitle(game) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    g.addColorStop(0, 'rgba(7,8,20,0.55)');
    g.addColorStop(0.55, 'rgba(7,8,20,0.28)');
    g.addColorStop(1, 'rgba(7,8,20,0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = '22px Georgia, serif';
    ctx.fillText('· T H E   L A S T   F I R E K E E P E R ·', VIEW_WIDTH / 2, 168);
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 92px Georgia, serif';
    ctx.shadowColor = 'rgba(255, 140, 50, 0.55)';
    ctx.shadowBlur = 34;
    ctx.fillText('EMBERFALL', VIEW_WIDTH / 2, 262);
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '19px Georgia, serif';
    ctx.fillText('The Ashwood went dark a hundred years ago. One lantern still burns — yours.', VIEW_WIDTH / 2, 306);
    ctx.font = '16.5px Georgia, serif';
    ctx.fillStyle = COLORS.text;
    const lines = [
      'Gather emberwood, duskberries and flintstone while the sun is up.',
      'Build a campfire before dusk — ash-wraiths hunt anything away from firelight.',
      'WASD / arrows move · mouse aims · click or Space swings · 1 2 3 build · E berry · R stew · F cook',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW_WIDTH / 2, 356 + i * 27));
    const pulse = 0.65 + Math.sin(this.time * 3.2) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd98a';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('— click to take up the lantern —', VIEW_WIDTH / 2, 486);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  drawGameOver(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5,6,14,0.72)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 58px Georgia, serif';
    ctx.fillText('The ember fades…', VIEW_WIDTH / 2, 268);
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '19px Georgia, serif';
    ctx.fillText(`Wren kept the light for ${game.day} ${game.day === 1 ? 'day' : 'days'}`, VIEW_WIDTH / 2, 316);
    ctx.font = '17px Georgia, serif';
    ctx.fillStyle = COLORS.text;
    ctx.fillText(`Wraiths banished ${game.banished} · Gathered ${game.gatheredTotal} · Final score ${game.score}`, VIEW_WIDTH / 2, 356);
    const pulse = 0.65 + Math.sin(this.time * 3.2) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd98a';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText('— click to light it again —', VIEW_WIDTH / 2, 428);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

function phaseLabel(game) {
  const name = game.phase;
  return name === 'dawn' ? 'Dawn' : name === 'day' ? 'Daylight' : name === 'dusk' ? 'Dusk' : 'Night';
}
