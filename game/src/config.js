// Lanterndeep — shared constants: canvas layout, the five depths, palettes, scoring.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const HUD_H = 66;              // top bar: time, moves, depth, shards, score
export const MAZE_W = 892;            // maze viewport width (right panel holds the map)
export const PANEL_X = MAZE_W;        // right panel starts here
export const CELL = 46;               // world pixels per maze cell

// Each depth is bigger, darker and meaner than the last: more shards to find,
// more sentries patrolling, more spike traps, fewer compass pulses.
export const DEPTHS = [
  { name: 'The Moss Steps',    cols: 21, rows: 15, shards: 3, sentries: 1, traps: 4,  pulses: 3, braid: 0.16,
    wall: '#2e5d54', wallTop: '#4b8a76', wallDark: '#17322d', floor: '#22303a', floorAlt: '#273945',
    accent: '#ffd76a', glow: '#7fe7c4', fog: '#0a1218' },
  { name: 'The Amber Crypt',   cols: 25, rows: 17, shards: 4, sentries: 2, traps: 7,  pulses: 3, braid: 0.13,
    wall: '#6b4a26', wallTop: '#a4763e', wallDark: '#3a2712', floor: '#2c2620', floorAlt: '#352c22',
    accent: '#ffb347', glow: '#ffe29a', fog: '#120d08' },
  { name: 'The Violet Warren', cols: 29, rows: 19, shards: 4, sentries: 3, traps: 10, pulses: 2, braid: 0.11,
    wall: '#4a3568', wallTop: '#7358a3', wallDark: '#261a3d', floor: '#232030', floorAlt: '#2a2539',
    accent: '#e6b3ff', glow: '#b79aff', fog: '#0d0a16' },
  { name: 'The Ember Halls',   cols: 33, rows: 21, shards: 5, sentries: 4, traps: 13, pulses: 2, braid: 0.09,
    wall: '#6e2f28', wallTop: '#a34a3a', wallDark: '#3d1712', floor: '#2b201d', floorAlt: '#342723',
    accent: '#ffcf5c', glow: '#ff9a5c', fog: '#140a08' },
  { name: 'The Sunken Heart',  cols: 37, rows: 23, shards: 6, sentries: 5, traps: 16, pulses: 2, braid: 0.07,
    wall: '#24466e', wallTop: '#3f6ea8', wallDark: '#12263f', floor: '#1c2733', floorAlt: '#22303f',
    accent: '#ffe98a', glow: '#8ad8ff', fog: '#070e16' },
];

export const PLAYER_SPEED = 3.55;     // cells per second
export const SPRINT_MULT = 1.55;
export const SENTRY_SPEED = 1.85;     // cells per second along its patrol
export const LANTERN_RADIUS = 4.6;    // cells of bright light around the bearer
export const TRAP_PENALTY_S = 5;      // seconds a spike trap adds to the clock
export const SENTRY_PENALTY_S = 10;   // seconds a sentry catch adds
export const SHARD_SCORE = 250;
export const DEPTH_SCORE = 1000;

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ':' + String(r).padStart(2, '0');
}

export function depthConfig(index) {
  return DEPTHS[Math.min(index, DEPTHS.length - 1)];
}
