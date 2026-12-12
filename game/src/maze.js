// Maze generation and pathfinding.
// A recursive-backtracker carves a perfect maze on a cell grid (walls are the
// four sides of each cell), then "braiding" knocks through a share of dead-end
// walls so loops exist: a wrong turn can be escaped, but it still costs time.
import { shuffled } from './random.js';

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
];

export function cellIndex(cols, x, y) { return y * cols + x; }

export function generateMaze(cols, rows, rng, braidShare) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, n: true, e: true, s: true, w: true, seen: false });
    }
  }
  const at = (x, y) => cells[cellIndex(cols, x, y)];
  const stack = [at(0, 0)];
  at(0, 0).seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!at(nx, ny).seen) options.push({ d, next: at(nx, ny) });
    }
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur[d.wall] = false;
    next[d.opp] = false;
    next.seen = true;
    stack.push(next);
  }
  // Braid: open some dead ends into loops. Fewer loops on deeper levels,
  // so later mazes punish a wrong turn harder.
  let braided = 0;
  for (const cell of shuffled(rng, cells)) {
    const walls = DIRS.filter((d) => cell[d.wall]);
    if (walls.length !== 3) continue;              // only true dead ends
    if (rng() > braidShare * 4) continue;
    const inner = walls.filter((d) => {
      const nx = cell.x + d.dx, ny = cell.y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows;
    });
    if (!inner.length) continue;
    const d = inner[Math.floor(rng() * inner.length)];
    cell[d.wall] = false;
    at(cell.x + d.dx, cell.y + d.dy)[d.opp] = false;
    braided++;
  }
  return { cols, rows, cells, braided };
}

export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze.cols, x, y)];
  const out = [];
  for (const d of DIRS) {
    if (cell[d.wall]) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push({ x: nx, y: ny, dx: d.dx, dy: d.dy });
  }
  return out;
}

// Breadth-first distances from one cell to everywhere (the maze graph is
// unweighted, so BFS is exact). Used to place the exit and shards far away,
// and to route click-to-move and sentry patrols.
export function bfsDistances(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[cellIndex(maze.cols, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist[cellIndex(maze.cols, cur.x, cur.y)];
    for (const n of openNeighbours(maze, cur.x, cur.y)) {
      const i = cellIndex(maze.cols, n.x, n.y);
      if (dist[i] !== -1) continue;
      dist[i] = d0 + 1;
      queue.push(n);
    }
  }
  return dist;
}

export function bfsPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [{ x: sx, y: sy }];
  prev[cellIndex(maze.cols, sx, sy)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur.x === tx && cur.y === ty) break;
    for (const n of openNeighbours(maze, cur.x, cur.y)) {
      const i = cellIndex(maze.cols, n.x, n.y);
      if (prev[i] !== -2) continue;
      prev[i] = cellIndex(maze.cols, cur.x, cur.y);
      queue.push(n);
    }
  }
  const target = cellIndex(maze.cols, tx, ty);
  if (prev[target] === -2) return null;
  const path = [];
  let at = target;
  while (at !== -1) {
    path.push({ x: at % maze.cols, y: Math.floor(at / maze.cols) });
    at = prev[at];
  }
  path.reverse();
  return path;
}

// Cells sorted farthest-first from a start, with a minimum separation between
// picks, so shards and the exit reward real exploration of different corners.
export function farCells(maze, sx, sy, count, minGap, rng) {
  const dist = bfsDistances(maze, sx, sy);
  const ranked = maze.cells
    .map((c) => ({ x: c.x, y: c.y, d: dist[cellIndex(maze.cols, c.x, c.y)] }))
    .filter((c) => c.d > 4)
    .sort((a, b) => b.d - a.d);
  const picks = [];
  // Take from the far band with jitter so runs differ but stay demanding.
  const band = ranked.slice(0, Math.max(count * 14, 40));
  for (const cand of shuffled(rng, band)) {
    if (picks.length >= count) break;
    if (picks.every((p) => Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) >= minGap)) {
      picks.push(cand);
    }
  }
  for (const cand of ranked) {
    if (picks.length >= count) break;
    if (!picks.some((p) => p.x === cand.x && p.y === cand.y)) picks.push(cand);
  }
  return picks;
}

export function deadEnds(maze) {
  return maze.cells.filter((c) => [c.n, c.e, c.s, c.w].filter(Boolean).length === 3);
}
