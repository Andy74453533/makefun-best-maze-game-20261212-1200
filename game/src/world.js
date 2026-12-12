// Lanterndeep world: run state, depth setup, movement and collision, sentries,
// traps, gates, tools (chalk, compass pulse, sprint) and scoring.
// Rendering lives in render.js; this file only simulates.
import {
  DEPTHS, depthConfig, PLAYER_SPEED, SPRINT_MULT, SENTRY_SPEED,
  LANTERN_RADIUS, TRAP_PENALTY_S, SENTRY_PENALTY_S, SHARD_SCORE, DEPTH_SCORE,
  CELL, MAZE_W, VIEW_H, HUD_H,
} from './config.js';
import { makeRng, shuffled, cellHash } from './random.js';
import { generateMaze, bfsDistances, bfsPath, farCells, cellIndex, openNeighbours } from './maze.js';

export function createWorld(seed) {
  const world = {
    seed: seed || 1,
    state: 'title',           // title | playing | paused | clear | win | over
    depth: 0,
    totalTime: 0,
    totalMoves: 0,
    score: 0,
    bestTime: loadBest(),
    message: '',
    messageUntil: 0,
    floaters: [],
    particles: [],
    shake: 0,
    clock: 0,                 // wall-clock seconds for animation
  };
  startDepth(world, 0, true);
  return world;
}

function loadBest() {
  try {
    const v = Number(window.localStorage.getItem('lanterndeep-best'));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch (err) { return 0; }
}
function saveBest(seconds) {
  try { window.localStorage.setItem('lanterndeep-best', String(Math.floor(seconds))); } catch (err) { /* private mode */ }
}

export function newRun(world) {
  world.depth = 0;
  world.totalTime = 0;
  world.totalMoves = 0;
  world.score = 0;
  startDepth(world, 0, false);
  world.state = 'playing';
  say(world, 'Find every sun-shard, then reach the EXIT.');
}

export function startDepth(world, depth, forTitle) {
  const cfg = depthConfig(depth);
  world.depth = depth;
  world.cfg = cfg;
  const rng = makeRng(world.seed * 1000 + depth * 77 + 13);
  world.rng = rng;
  world.maze = generateMaze(cfg.cols, cfg.rows, rng, cfg.braid);
  const start = { x: 0, y: cfg.rows - 1 };
  world.start = start;

  // The exit is the single farthest cell from the entrance by corridor distance.
  const dist = bfsDistances(world.maze, start.x, start.y);
  let exit = start, best = -1;
  for (const c of world.maze.cells) {
    const d = dist[cellIndex(cfg.cols, c.x, c.y)];
    if (d > best) { best = d; exit = { x: c.x, y: c.y }; }
  }
  world.exit = exit;
  world.exitDistance = best;

  // Sun-shards hide in far corners, away from each other and from the exit.
  const shardCells = farCells(world.maze, start.x, start.y, cfg.shards + 2, 5, rng)
    .filter((c) => !(c.x === exit.x && c.y === exit.y))
    .slice(0, cfg.shards);
  world.shards = shardCells.map((c) => ({ x: c.x, y: c.y, taken: false }));
  world.shardsGot = 0;

  const occupied = new Set([start, exit, ...shardCells].map((c) => cellIndex(cfg.cols, c.x, c.y)));
  const freeCells = shuffled(rng, world.maze.cells.filter((c) =>
    !occupied.has(cellIndex(cfg.cols, c.x, c.y)) &&
    dist[cellIndex(cfg.cols, c.x, c.y)] > 6));

  world.traps = freeCells.slice(0, cfg.traps).map((c) => ({ x: c.x, y: c.y, sprung: false }));
  world.oils = freeCells.slice(cfg.traps, cfg.traps + 2).map((c) => ({ x: c.x, y: c.y, taken: false }));

  // Portcullis gates on some passages: they cycle open and shut, so the
  // shortest route is not always open when you arrive.
  world.gates = [];
  const gateCandidates = shuffled(rng, world.maze.cells.filter((c) =>
    dist[cellIndex(cfg.cols, c.x, c.y)] > 5 && (!c.e || !c.s)));
  for (const c of gateCandidates) {
    if (world.gates.length >= 2 + depth) break;
    const dir = !c.e && (c.s || rng() < 0.5) ? 'e' : 's';
    if (world.gates.some((g) => Math.abs(g.x - c.x) + Math.abs(g.y - c.y) < 6)) continue;
    world.gates.push({ x: c.x, y: c.y, dir, phase: rng() * 7 });
  }

  // Sentries patrol a corridor route between two distant cells.
  world.sentries = [];
  const patrolEnds = farCells(world.maze, start.x, start.y, cfg.sentries * 2 + 2, 6, rng)
    .filter((c) => !(c.x === exit.x && c.y === exit.y));
  for (let i = 0; i < cfg.sentries; i++) {
    const a = patrolEnds[i * 2 % patrolEnds.length] || exit;
    const b = patrolEnds[(i * 2 + 3) % patrolEnds.length] || start;
    const path = bfsPath(world.maze, a.x, a.y, b.x, b.y) || [a, b];
    world.sentries.push({
      path, leg: 0, t: rng() * Math.max(1, path.length - 1),
      x: a.x + 0.5, y: a.y + 0.5, dir: 1, alert: 0,
    });
  }

  world.player = {
    x: start.x + 0.5, y: start.y + 0.5,
    cellX: start.x, cellY: start.y,
    facing: 1, moving: false, stepAcc: 0,
    stamina: 1, invulnUntil: 0, slowUntil: 0, lanternBoostUntil: 0,
  };
  world.camera = { x: world.player.x, y: world.player.y };
  world.explored = new Set();
  world.chalk = [];               // {x, y} cell marks the player dropped
  world.pulses = cfg.pulses;
  world.pulseUntil = 0;
  world.hearts = 3;
  world.depthTime = 0;
  world.depthMoves = 0;
  world.path = null;              // click-to-move route (cell centres)
  world.seenExit = false;
  world.lastClear = null;
  revealAround(world);
  if (forTitle) world.state = 'title';
}

export function say(world, text, seconds) {
  world.message = text;
  world.messageUntil = world.clock + (seconds || 4.5);
}

function floater(world, x, y, text, color) {
  world.floaters.push({ x, y, text, color, born: world.clock });
}

function burst(world, x, y, color, n) {
  for (let i = 0; i < (n || 16); i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 0.6 + Math.random() * 2.2;
    world.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
      born: world.clock, life: 0.5 + Math.random() * 0.6, color,
      size: 2 + Math.random() * 3,
    });
  }
}

export function lanternRadius(world) {
  const boosted = world.clock < world.player.lanternBoostUntil;
  return LANTERN_RADIUS + (boosted ? 2.1 : 0);
}

// The map fills in: every cell the lantern light reaches along corridors
// (BFS distance, so light does not leak through walls) becomes explored.
export function revealAround(world, extraRadius) {
  const p = world.player;
  const dist = bfsDistances(world.maze, p.cellX, p.cellY);
  const reach = Math.round(lanternRadius(world)) + (extraRadius || 0);
  for (const c of world.maze.cells) {
    const d = dist[cellIndex(world.maze.cols, c.x, c.y)];
    if (d >= 0 && d <= reach) world.explored.add(cellIndex(world.maze.cols, c.x, c.y));
  }
  const exitDist = dist[cellIndex(world.maze.cols, world.exit.x, world.exit.y)];
  if (exitDist >= 0 && exitDist <= reach + 2) world.seenExit = true;
}

export function gateOpen(world, gate) {
  const cycle = (world.clock + gate.phase) % 7;
  return cycle < 4.2;             // open 4.2s, shut 2.8s
}

// Wall segments (as thin boxes in cell units) around a point, for collision.
function wallBoxes(world, px, py) {
  const boxes = [];
  const cx = Math.floor(px), cy = Math.floor(py);
  const T = 0.09;
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= world.maze.cols || y >= world.maze.rows) {
        boxes.push({ x0: x, y0: y, x1: x + 1, y1: y + 1 });
        continue;
      }
      const c = world.maze.cells[cellIndex(world.maze.cols, x, y)];
      if (c.n) boxes.push({ x0: x - T, y0: y - T, x1: x + 1 + T, y1: y + T });
      if (c.s) boxes.push({ x0: x - T, y0: y + 1 - T, x1: x + 1 + T, y1: y + 1 + T });
      if (c.w) boxes.push({ x0: x - T, y0: y - T, x1: x + T, y1: y + 1 + T });
      if (c.e) boxes.push({ x0: x + 1 - T, y0: y - T, x1: x + 1 + T, y1: y + 1 + T });
    }
  }
  for (const g of world.gates) {
    if (gateOpen(world, g)) continue;
    if (Math.abs(g.x - cx) > 1 || Math.abs(g.y - cy) > 1) continue;
    if (g.dir === 'e') boxes.push({ x0: g.x + 1 - T, y0: g.y - T, x1: g.x + 1 + T, y1: g.y + 1 + T });
    else boxes.push({ x0: g.x - T, y0: g.y + 1 - T, x1: g.x + 1 + T, y1: g.y + 1 + T });
  }
  return boxes;
}

function collide(world, p, radius) {
  for (let iter = 0; iter < 3; iter++) {
    for (const b of wallBoxes(world, p.x, p.y)) {
      const nearX = Math.max(b.x0, Math.min(p.x, b.x1));
      const nearY = Math.max(b.y0, Math.min(p.y, b.y1));
      let dx = p.x - nearX, dy = p.y - nearY;
      const d2 = dx * dx + dy * dy;
      if (d2 >= radius * radius) continue;
      if (d2 < 1e-9) {
        // Centre inside the box: push out along the smallest penetration.
        const left = p.x - b.x0, right = b.x1 - p.x, top = p.y - b.y0, bottom = b.y1 - p.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) p.x = b.x0 - radius;
        else if (m === right) p.x = b.x1 + radius;
        else if (m === top) p.y = b.y0 - radius;
        else p.y = b.y1 + radius;
      } else {
        const d = Math.sqrt(d2);
        p.x = nearX + (dx / d) * radius;
        p.y = nearY + (dy / d) * radius;
      }
    }
  }
}

export function screenToCell(world, px, py) {
  const cam = cameraPixels(world);
  const wx = (px - MAZE_W / 2 + cam.x) / CELL;
  const wy = (py - (HUD_H + (VIEW_H - HUD_H) / 2) + cam.y) / CELL;
  return { x: Math.floor(wx), y: Math.floor(wy), wx, wy };
}

export function cameraPixels(world) {
  return { x: world.camera.x * CELL, y: world.camera.y * CELL };
}

function addPenalty(world, seconds, label, x, y) {
  world.depthTime += seconds;
  world.totalTime += seconds;
  floater(world, x, y, label + ' +' + seconds + 's', '#ff8a7a');
}

function onEnterCell(world, audio) {
  const p = world.player;
  world.depthMoves++;
  world.totalMoves++;
  revealAround(world);

  for (const shard of world.shards) {
    if (!shard.taken && shard.x === p.cellX && shard.y === p.cellY) {
      shard.taken = true;
      world.shardsGot++;
      world.score += SHARD_SCORE;
      burst(world, p.x, p.y, world.cfg.accent, 22);
      floater(world, p.x, p.y - 0.6, 'SUN-SHARD ' + world.shardsGot + '/' + world.shards.length, world.cfg.accent);
      audio.shard(world.shardsGot);
      if (world.shardsGot >= world.shards.length) {
        say(world, 'Every shard found — the EXIT is unlocked! Follow the gold beacon.');
        audio.unlockExit();
        world.seenExit = true;
      } else {
        say(world, 'Sun-shard ' + world.shardsGot + ' of ' + world.shards.length + '. The exit stays locked.');
      }
    }
  }
  for (const oil of world.oils) {
    if (!oil.taken && oil.x === p.cellX && oil.y === p.cellY) {
      oil.taken = true;
      p.lanternBoostUntil = world.clock + 14;
      revealAround(world);
      floater(world, p.x, p.y - 0.6, 'LANTERN FLARES BRIGHT', '#ffe9a8');
      audio.oil();
    }
  }
  for (const trap of world.traps) {
    if (!trap.sprung && trap.x === p.cellX && trap.y === p.cellY) {
      trap.sprung = true;
      p.slowUntil = world.clock + 1.3;
      world.shake = Math.max(world.shake, 0.35);
      world.score = Math.max(0, world.score - 50);
      addPenalty(world, TRAP_PENALTY_S, 'SPIKES', p.x, p.y - 0.7);
      burst(world, p.x, p.y, '#ff8a7a', 12);
      say(world, 'Spike trap! +' + TRAP_PENALTY_S + 's on the clock. Wrong turns cost time here.');
      audio.trap();
    }
  }
  if (p.cellX === world.exit.x && p.cellY === world.exit.y) {
    if (world.shardsGot >= world.shards.length) clearDepth(world, audio);
    else {
      say(world, 'The EXIT is sealed: ' + (world.shards.length - world.shardsGot) +
        ' sun-shard(s) still hidden in the maze.');
      audio.bump();
    }
  }
}

function clearDepth(world, audio) {
  const par = world.exitDistance * 2.2 + world.shards.length * 25;
  const timeBonus = Math.max(0, Math.round((par - world.depthTime) * 4));
  const gained = DEPTH_SCORE + timeBonus;
  world.score += gained;
  world.lastClear = {
    depth: world.depth, name: world.cfg.name,
    time: world.depthTime, moves: world.depthMoves,
    shards: world.shardsGot, gained, timeBonus,
  };
  burst(world, world.player.x, world.player.y, world.cfg.accent, 40);
  if (world.depth >= DEPTHS.length - 1) {
    world.state = 'win';
    if (!world.bestTime || world.totalTime < world.bestTime) {
      world.bestTime = world.totalTime;
      saveBest(world.totalTime);
    }
    audio.gameWin();
  } else {
    world.state = 'clear';
    audio.levelClear();
  }
}

export function advanceDepth(world) {
  startDepth(world, world.depth + 1, false);
  world.state = 'playing';
  say(world, 'Depth ' + (world.depth + 1) + ': ' + world.cfg.name +
    ' — ' + world.shards.length + ' shards, ' + world.sentries.length + ' sentries.');
}

function caughtBySentry(world, audio) {
  const p = world.player;
  world.hearts--;
  world.score = Math.max(0, world.score - 150);
  world.shake = 0.6;
  addPenalty(world, SENTRY_PENALTY_S, 'CAUGHT', p.x, p.y - 0.8);
  burst(world, p.x, p.y, '#ff6b5e', 24);
  audio.caught();
  if (world.hearts <= 0) {
    world.state = 'over';
    say(world, 'The sentries snuff your lantern out.');
    return;
  }
  // Dragged back to your last chalk mark (or the entrance): chalk is insurance.
  const home = world.chalk.length ? world.chalk[world.chalk.length - 1] : world.start;
  p.x = home.x + 0.5; p.y = home.y + 0.5;
  p.cellX = home.x; p.cellY = home.y;
  p.invulnUntil = world.clock + 2.5;
  world.path = null;
  world.camera.x = p.x; world.camera.y = p.y;
  revealAround(world);
  say(world, 'Caught! +' + SENTRY_PENALTY_S + 's, dragged back to ' +
    (world.chalk.length ? 'your last chalk mark' : 'the entrance') +
    '. Hearts left: ' + world.hearts + '.');
}

function updateSentries(world, dt, audio) {
  const p = world.player;
  for (const s of world.sentries) {
    const total = Math.max(1, s.path.length - 1);
    // Wardens quicken a little each depth, and hurry when they have your scent.
    const pace = SENTRY_SPEED * (1 + world.depth * 0.07) * (1 + s.alert * 0.35);
    s.t += (pace * dt) * s.dir;
    if (s.t >= total) { s.t = total; s.dir = -1; }
    if (s.t <= 0) { s.t = 0; s.dir = 1; }
    const i = Math.min(total - 1, Math.floor(s.t));
    const frac = s.t - i;
    const a = s.path[i], b = s.path[i + 1] || a;
    s.x = a.x + 0.5 + (b.x - a.x) * frac;
    s.y = a.y + 0.5 + (b.y - a.y) * frac;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    s.alert = d < 2.6 ? Math.min(1, s.alert + dt * 2) : Math.max(0, s.alert - dt);
    if (d < 0.52 && world.clock > p.invulnUntil && world.state === 'playing') {
      caughtBySentry(world, audio);
      return;
    }
  }
}

// One simulation step. intent: {move:{x,y,active,sprint}, pressed:Set, click:{x,y}|null}
export function updateWorld(world, dt, intent, audio) {
  world.clock += dt;
  world.shake = Math.max(0, world.shake - dt * 1.6);
  world.floaters = world.floaters.filter((f) => world.clock - f.born < 1.8);
  world.particles = world.particles.filter((pt) => world.clock - pt.born < pt.life);
  for (const pt of world.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 2.4 * dt;
  }

  if (world.state !== 'playing') return;
  world.depthTime += dt;
  world.totalTime += dt;

  const p = world.player;

  if (intent.pressed.has(' ')) {
    if (!world.chalk.some((c) => c.x === p.cellX && c.y === p.cellY)) {
      world.chalk.push({ x: p.cellX, y: p.cellY });
      floater(world, p.x, p.y - 0.6, 'CHALK MARK', '#cfe8ff');
      audio.chalk();
    }
  }
  if (intent.pressed.has('q') || intent.pressed.has('f')) {
    if (world.pulses > 0) {
      world.pulses--;
      world.pulseUntil = world.clock + 4.5;
      revealAround(world, 4);
      world.seenExit = true;
      floater(world, p.x, p.y - 0.7, 'COMPASS PULSE', world.cfg.glow);
      say(world, 'Compass pulse: the map blooms and the EXIT arrow shows. ' +
        world.pulses + ' pulse(s) left.');
      audio.pulse();
    } else {
      say(world, 'No compass pulses left on this depth.');
      audio.bump();
    }
  }

  if (intent.click) {
    const cell = screenToCell(world, intent.click.x, intent.click.y);
    if (cell.x >= 0 && cell.y >= 0 && cell.x < world.maze.cols && cell.y < world.maze.rows &&
        intent.click.x < MAZE_W) {
      const path = bfsPath(world.maze, p.cellX, p.cellY, cell.x, cell.y);
      if (path && path.length > 1) {
        world.path = path.slice(1);
        floater(world, cell.x + 0.5, cell.y + 0.2, '✦', '#ffffff');
      }
    }
  }

  let vx = 0, vy = 0;
  const sprinting = intent.move.sprint && p.stamina > 0.02 && intent.move.active;
  if (intent.move.active) {
    world.path = null;                       // keys always override the mouse route
    vx = intent.move.x; vy = intent.move.y;
  } else if (world.path && world.path.length) {
    const target = world.path[0];
    const tx = target.x + 0.5, ty = target.y + 0.5;
    const dx = tx - p.x, dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.08) world.path.shift();
    else { vx = dx / d; vy = dy / d; }
  }

  if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 0.34);
  else p.stamina = Math.min(1, p.stamina + dt * 0.22);

  const slow = world.clock < p.slowUntil ? 0.45 : 1;
  const speed = PLAYER_SPEED * (sprinting ? SPRINT_MULT : 1) * slow;
  p.moving = vx !== 0 || vy !== 0;
  if (p.moving) {
    if (vx !== 0) p.facing = vx > 0 ? 1 : -1;
    const beforeX = p.x, beforeY = p.y;
    p.x += vx * speed * dt;
    p.y += vy * speed * dt;
    collide(world, p, 0.3);
    const travelled = Math.hypot(p.x - beforeX, p.y - beforeY);
    p.stepAcc += travelled;
    if (p.stepAcc > 0.46) { p.stepAcc = 0; audio.step(sprinting); }
    if (travelled < speed * dt * 0.25 && intent.move.active) {
      if (!p.bumpAt || world.clock - p.bumpAt > 0.4) { p.bumpAt = world.clock; audio.bump(); }
    }
    const cellX = Math.floor(p.x), cellY = Math.floor(p.y);
    if (cellX !== p.cellX || cellY !== p.cellY) {
      p.cellX = cellX; p.cellY = cellY;
      onEnterCell(world, audio);
    }
  }

  updateSentries(world, dt, audio);

  // Camera eases after the bearer, clamped so the maze fills the viewport.
  const viewCellsX = MAZE_W / CELL, viewCellsY = (VIEW_H - HUD_H) / CELL;
  const tx = clamp(p.x, viewCellsX / 2 - 0.5, world.maze.cols - viewCellsX / 2 + 0.5);
  const ty = clamp(p.y, viewCellsY / 2 - 0.5, world.maze.rows - viewCellsY / 2 + 0.5);
  const k = 1 - Math.pow(0.0015, dt);
  world.camera.x += (tx - world.camera.x) * k;
  world.camera.y += (ty - world.camera.y) * k;
}

export function clamp(v, lo, hi) {
  if (hi < lo) return (lo + hi) / 2;
  return Math.max(lo, Math.min(hi, v));
}

export function exploredShare(world) {
  return world.explored.size / (world.maze.cols * world.maze.rows);
}

export function isExplored(world, x, y) {
  return world.explored.has(cellIndex(world.maze.cols, x, y));
}

export { cellHash, openNeighbours };
