// config.js — every tuning number and colour of EMBERFALL in one place.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;

export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 1700;

// One full day: dawn, day, dusk, night. Seconds per phase.
export const PHASES = [
  { name: 'dawn', seconds: 12 },
  { name: 'day', seconds: 78 },
  { name: 'dusk', seconds: 16 },
  { name: 'night', seconds: 54 },
];
export const DAY_LENGTH = PHASES.reduce((sum, p) => sum + p.seconds, 0);

export const PLAYER_SPEED = 178;
export const PLAYER_RADIUS = 14;
export const SWING_RANGE = 74;
export const SWING_ARC = 1.9; // radians, centred on the aim direction
export const SWING_COOLDOWN = 0.34;
export const SWING_DAMAGE = 12;

export const HUNGER_MAX = 100;
export const HUNGER_DRAIN_PER_SECOND = 100 / 165; // an empty belly in ~3 minutes
export const STARVE_DAMAGE_PER_SECOND = 2.4;
export const BERRY_HUNGER = 18;
export const STEW_HUNGER = 55;
export const STEW_HEALTH = 12;
export const FIRE_HEAL_PER_SECOND = 2.2;
export const COLD_DAMAGE_PER_SECOND = 1.6;

export const WRAITH_HEALTH = 30;
export const WRAITH_SPEED = 62;
export const WRAITH_DAMAGE = 9;
export const WRAITH_RADIUS = 16;
export const WRAITH_LIGHT_FEAR = 150; // px from a lit campfire: they will not cross

// What each build costs, in inventory items.
export const BUILD_RECIPES = {
  campfire: { label: 'Campfire', key: '1', cost: { wood: 5, stone: 3 } },
  wall: { label: 'Palisade', key: '2', cost: { wood: 3 } },
  leanTo: { label: 'Lean-to', key: '3', cost: { wood: 8, stone: 4 } },
};

export const ITEM_LABELS = {
  wood: 'Emberwood',
  stone: 'Flintstone',
  berry: 'Duskberry',
  stew: 'Ember stew',
};

// Palette: deep indigo night against warm amber firelight.
export const COLORS = {
  grassDay: '#3f7a44',
  grassDusk: '#4a6b3f',
  dirt: '#6d5136',
  pineDark: '#173d27',
  pineMid: '#1f5636',
  pineLight: '#2e7d46',
  trunk: '#4a3421',
  berryBush: '#2c5e35',
  berry: '#c94f7c',
  rock: '#8d929e',
  rockDark: '#5d626e',
  fireCore: '#ffd98a',
  fireMid: '#ff9c3f',
  fireEdge: '#e2543e',
  cloak: '#31456e',
  cloakShade: '#22314f',
  hood: '#e8b04b',
  skin: '#f2c99a',
  wraithBody: '#1c1a2e',
  wraithTear: '#37335c',
  wraithEye: '#ffb347',
  hudPanel: 'rgba(12, 14, 26, 0.72)',
  hudEdge: '#e8b04b',
  text: '#f5ead2',
  textDim: '#b9ac8f',
  health: '#e2543e',
  hunger: '#e8a33d',
};
