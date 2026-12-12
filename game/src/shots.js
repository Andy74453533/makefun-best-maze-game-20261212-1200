// Screenshot staging: ?shot=cover|deep|title|clear puts the real game into a
// representative moment (explored map, shards, sentry, HUD) so the entry's
// screenshots are honest renders of play, taken headlessly.
import { bfsPath, bfsDistances, cellIndex } from './maze.js';
import { startDepth, revealAround, say } from './world.js';
import { CELL, MAZE_W, VIEW_H, HUD_H } from './config.js';
import { clamp } from './world.js';

function exploreAlong(world, path, upto, radius) {
  for (let i = 0; i < upto; i += 2) {
    const c = path[i];
    const dist = bfsDistances(world.maze, c.x, c.y);
    for (const cell of world.maze.cells) {
      const d = dist[cellIndex(world.maze.cols, cell.x, cell.y)];
      if (d >= 0 && d <= radius) world.explored.add(cellIndex(world.maze.cols, cell.x, cell.y));
    }
  }
}

function placePlayer(world, cell) {
  const p = world.player;
  p.x = cell.x + 0.5; p.y = cell.y + 0.5;
  p.cellX = cell.x; p.cellY = cell.y;
  const viewX = MAZE_W / CELL, viewY = (VIEW_H - HUD_H) / CELL;
  world.camera.x = clamp(p.x, viewX / 2 - 0.5, world.maze.cols - viewX / 2 + 0.5);
  world.camera.y = clamp(p.y, viewY / 2 - 0.5, world.maze.rows - viewY / 2 + 0.5);
  revealAround(world);
}

function solutionPath(world) {
  return bfsPath(world.maze, world.start.x, world.start.y, world.exit.x, world.exit.y) || [];
}

function stageCover(world) {
  // Mid-run on Depth 1: map half-filled, two shards in hand, the locked EXIT
  // in sight with its beacon, a warden closing in behind.
  startDepth(world, 0, false);
  world.state = 'playing';
  const path = solutionPath(world);
  const nearExit = Math.max(4, path.length - 7);
  exploreAlong(world, path, path.length, 5);
  // She has also hunted two shards, so those detours are on the map too.
  for (const shard of world.shards.slice(0, 2)) {
    const detour = bfsPath(world.maze, world.start.x, world.start.y, shard.x, shard.y) || [];
    exploreAlong(world, detour, detour.length, 4);
  }
  placePlayer(world, path[nearExit]);
  world.chalk = [path[6], path[14], path[22], path[Math.max(0, nearExit - 8)]]
    .filter(Boolean).map((c) => ({ x: c.x, y: c.y }));
  world.shards.forEach((s, i) => { s.taken = i < 2; });
  world.shardsGot = 2;
  world.seenExit = true;
  world.totalTime = 107; world.depthTime = 107;
  world.totalMoves = 138; world.depthMoves = 138;
  world.score = 500;
  world.hearts = 3; world.pulses = 2;
  if (world.sentries[0]) {
    const behind = path[Math.max(0, nearExit - 5)];
    world.sentries[0].x = behind.x + 0.5;
    world.sentries[0].y = behind.y + 0.5;
    world.sentries[0].alert = 0.75;
  }
  say(world, 'One sun-shard left — the EXIT stays locked until you find it.', 999);
}

function stageDeep(world) {
  // Depth 4, the Ember Halls: compass pulse burning, spikes sprung, two
  // wardens on the map and only two hearts left.
  startDepth(world, 3, false);
  world.state = 'playing';
  const path = solutionPath(world);
  const mid = Math.floor(path.length * 0.55);
  exploreAlong(world, path, mid + 6, 4);
  placePlayer(world, path[mid]);
  world.chalk = [path[8], path[20], path[34], path[Math.max(0, mid - 10)]]
    .filter(Boolean).map((c) => ({ x: c.x, y: c.y }));
  world.shards.forEach((s, i) => { s.taken = i < 3; });
  world.shardsGot = 3;
  world.seenExit = true;
  world.totalTime = 512; world.depthTime = 176;
  world.totalMoves = 486; world.depthMoves = 171;
  world.score = 3650;
  world.hearts = 2; world.pulses = 1;
  world.pulseUntil = world.clock + 999;
  if (world.traps[0]) {
    const t = path[Math.max(0, mid - 3)];
    world.traps[0].x = t.x; world.traps[0].y = t.y; world.traps[0].sprung = true;
    world.explored.add(cellIndex(world.maze.cols, t.x, t.y));
  }
  world.sentries.forEach((s, i) => {
    const c = path[Math.max(0, mid - 6 - i * 9)] || path[0];
    s.x = c.x + 0.5; s.y = c.y + 0.5; s.alert = i === 0 ? 0.9 : 0.3;
  });
  say(world, 'Compass pulse: the gold arrow points to the EXIT. Mind the wardens!', 999);
}

function stageTitle(world) {
  startDepth(world, 0, true);
  const path = solutionPath(world);
  exploreAlong(world, path, Math.floor(path.length * 0.7), 4);
  placePlayer(world, path[Math.floor(path.length * 0.35)]);
  world.seenExit = true;
  world.totalTime = 0; world.totalMoves = 0; world.score = 0;
}

function stageClear(world) {
  startDepth(world, 1, false);
  const path = solutionPath(world);
  exploreAlong(world, path, path.length, 4);
  placePlayer(world, world.exit);
  world.shards.forEach((s) => { s.taken = true; });
  world.shardsGot = world.shards.length;
  world.seenExit = true;
  world.totalTime = 289; world.depthTime = 142;
  world.totalMoves = 301; world.depthMoves = 164;
  world.score = 2750;
  world.lastClear = {
    depth: 1, name: world.cfg.name, time: 142, moves: 164,
    shards: world.shards.length, gained: 1320, timeBonus: 320,
  };
  world.state = 'clear';
}

export function stageShot(world, name) {
  world.clock = 12.5;
  if (name === 'cover') stageCover(world);
  else if (name === 'deep') stageDeep(world);
  else if (name === 'title') stageTitle(world);
  else if (name === 'clear') stageClear(world);
  else return false;
  return true;
}
