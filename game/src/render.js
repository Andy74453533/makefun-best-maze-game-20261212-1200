// Lanterndeep rendering: the lantern-lit maze, the filling map, the HUD and
// the title / clear / win panels. Everything is drawn with canvas shapes —
// stone walls with bevels and moss, torch flicker, a gold EXIT beacon.
import {
  VIEW_W, VIEW_H, HUD_H, MAZE_W, PANEL_X, CELL, DEPTHS, formatClock,
} from './config.js';
import { cellIndex } from './maze.js';
import { cellHash } from './random.js';
import { gateOpen, exploredShare, isExplored, lanternRadius, clamp } from './world.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px ' + FONT;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill, stroke) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

// World cell coords -> maze viewport pixels.
function projector(world) {
  const camX = world.camera.x * CELL;
  const camY = world.camera.y * CELL;
  const shakeX = world.shake ? (Math.random() - 0.5) * world.shake * 14 : 0;
  const shakeY = world.shake ? (Math.random() - 0.5) * world.shake * 14 : 0;
  return {
    x: (wx) => wx * CELL - camX + MAZE_W / 2 + shakeX,
    y: (wy) => wy * CELL - camY + HUD_H + (VIEW_H - HUD_H) / 2 + shakeY,
  };
}

function lightAt(world, cx, cy) {
  // 1 inside the lantern's heart, fading to a dim memory of explored stone.
  const p = world.player;
  const d = Math.hypot(cx + 0.5 - p.x, cy + 0.5 - p.y);
  const r = lanternRadius(world);
  if (d < r * 0.55) return 1;
  if (d < r) return 1 - 0.42 * ((d - r * 0.55) / (r * 0.45));
  return 0.52;
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function drawFloorAndWalls(ctx, world, proj) {
  const cfg = world.cfg;
  const maze = world.maze;
  const x0 = Math.max(0, Math.floor(world.camera.x - MAZE_W / CELL / 2) - 1);
  const x1 = Math.min(maze.cols - 1, Math.ceil(world.camera.x + MAZE_W / CELL / 2) + 1);
  const y0 = Math.max(0, Math.floor(world.camera.y - (VIEW_H - HUD_H) / CELL / 2) - 1);
  const y1 = Math.min(maze.rows - 1, Math.ceil(world.camera.y + (VIEW_H - HUD_H) / CELL / 2) + 1);

  // Floors first (only explored stone is drawn; the rest is darkness).
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!isExplored(world, x, y)) continue;
      const px = proj.x(x), py = proj.y(y);
      const light = lightAt(world, x, y);
      const base = (x + y) % 2 === 0 ? cfg.floor : cfg.floorAlt;
      ctx.fillStyle = shade(base, 0.55 + light * 0.75);
      ctx.fillRect(px, py, CELL + 1, CELL + 1);
      // Worn tile seams and the odd crack, stable per cell.
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
      const h = cellHash(x, y, world.depth);
      if (h > 0.78) {
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.35 * light) + ')';
        ctx.beginPath();
        ctx.moveTo(px + CELL * h * 0.6, py + 6);
        ctx.lineTo(px + CELL * 0.5, py + CELL * 0.55);
        ctx.lineTo(px + CELL * (1 - h * 0.5), py + CELL - 6);
        ctx.stroke();
      }
      if (h < 0.16) {   // puddle sheen
        ctx.fillStyle = 'rgba(150,200,230,' + (0.10 * light) + ')';
        ctx.beginPath();
        ctx.ellipse(px + CELL / 2, py + CELL * 0.62, CELL * 0.3, CELL * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Chalk trail: pale arrows the player dropped to remember a route.
  for (const c of world.chalk) {
    if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
    const px = proj.x(c.x + 0.5), py = proj.y(c.y + 0.5);
    ctx.strokeStyle = 'rgba(210,235,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px - 9, py + 7); ctx.lineTo(px, py - 9); ctx.lineTo(px + 9, py + 7);
    ctx.moveTo(px - 6, py + 1); ctx.lineTo(px + 6, py + 1);
    ctx.stroke();
  }

  // Click-to-move route dots.
  if (world.path) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (const step of world.path) {
      ctx.beginPath();
      ctx.arc(proj.x(step.x + 0.5), proj.y(step.y + 0.5), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawTrapsAndPickups(ctx, world, proj, x0, x1, y0, y1);

  // Walls as raised stone blocks with a lit top edge, drawn per wall side.
  const T = 11;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!isExplored(world, x, y)) continue;
      const cell = maze.cells[cellIndex(maze.cols, x, y)];
      const px = proj.x(x), py = proj.y(y);
      const light = lightAt(world, x, y);
      const sides = [];
      if (cell.n) sides.push([px - T / 2, py - T / 2, CELL + T, T]);
      if (cell.s) sides.push([px - T / 2, py + CELL - T / 2, CELL + T, T]);
      if (cell.w) sides.push([px - T / 2, py - T / 2, T, CELL + T]);
      if (cell.e) sides.push([px + CELL - T / 2, py - T / 2, T, CELL + T]);
      for (const [wx, wy, ww, wh] of sides) {
        ctx.fillStyle = shade(cfg.wallDark, 0.5 + light * 0.6);
        ctx.fillRect(wx, wy + 3, ww, wh);                    // drop shadow side
        ctx.fillStyle = shade(cfg.wall, 0.5 + light * 0.8);
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = shade(cfg.wallTop, 0.45 + light * 0.95);
        if (ww > wh) ctx.fillRect(wx, wy, ww, 4);
        else ctx.fillRect(wx, wy, 4, wh);
        // Brick seams.
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.3 * light + 0.1) + ')';
        ctx.lineWidth = 1;
        const seams = Math.floor(Math.max(ww, wh) / 16);
        for (let i = 1; i < seams; i++) {
          ctx.beginPath();
          if (ww > wh) { ctx.moveTo(wx + i * 16, wy + 1); ctx.lineTo(wx + i * 16, wy + wh - 1); }
          else { ctx.moveTo(wx + 1, wy + i * 16); ctx.lineTo(wx + ww - 1, wy + i * 16); }
          ctx.stroke();
        }
      }
      // Moss tufts on some wall tops.
      const mh = cellHash(x, y, world.depth + 31);
      if (mh > 0.72 && (cell.n || cell.w)) {
        ctx.fillStyle = 'rgba(96,180,110,' + (0.5 * light) + ')';
        ctx.beginPath();
        ctx.arc(px + CELL * mh, py + (cell.n ? 2 : CELL * mh), 5 + mh * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Wall torches: a bracket flame on occasional explored walls.
      if (cell.n && cellHash(x, y, world.depth + 57) > 0.86) {
        drawTorch(ctx, world, px + CELL / 2, py + 12, light);
      }
    }
  }
  drawGates(ctx, world, proj);
  drawExit(ctx, world, proj);   // last, so its label is never buried under stone
}

function drawTorch(ctx, world, x, y, light) {
  const flick = 0.85 + Math.sin(world.clock * 11 + x * 0.7) * 0.15;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 52 * flick);
  glow.addColorStop(0, 'rgba(255,190,90,' + (0.35 * light) + ')');
  glow.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, 52 * flick, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2a18';
  ctx.fillRect(x - 2, y, 4, 12);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.ellipse(x, y - 4 * flick, 4.5, 8 * flick, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff0c0';
  ctx.beginPath();
  ctx.ellipse(x, y - 2, 2, 4.5 * flick, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGates(ctx, world, proj) {
  for (const g of world.gates) {
    if (!isExplored(world, g.x, g.y)) continue;
    const open = gateOpen(world, g);
    const cycle = (world.clock + g.phase) % 7;
    const closing = !open || cycle > 3.6;      // warn before it shuts
    const lift = open ? clamp((4.2 - cycle) / 0.5, 0, 1) : clamp((cycle - 4.2) / 0.4, 0, 1);
    const drop = open ? (1 - lift) : lift;     // 0 raised, 1 fully down
    const ex = g.dir === 'e' ? g.x + 1 : g.x + 0.5;
    const ey = g.dir === 'e' ? g.y + 0.5 : g.y + 1;
    const px = proj.x(ex), py = proj.y(ey);
    const span = CELL * 0.92;
    ctx.save();
    ctx.translate(px, py);
    if (g.dir === 's') ctx.rotate(Math.PI / 2);
    ctx.fillStyle = closing ? '#8a5a3a' : '#5a6a72';
    ctx.fillRect(-7, -span / 2, 14, 8);
    ctx.fillRect(-7, span / 2 - 8, 14, 8);
    const bars = 5;
    for (let i = 0; i < bars; i++) {
      const by = -span / 2 + 6 + i * ((span - 12) / (bars - 1));
      const len = 6 + drop * (CELL * 0.34);
      ctx.fillStyle = closing && drop < 1 ? '#c98a4a' : '#9fb4bc';
      ctx.fillRect(-len / 2, by - 2.5, len, 5);
      if (drop > 0.6) {
        ctx.beginPath();
        ctx.moveTo(len / 2, by - 4); ctx.lineTo(len / 2 + 7, by); ctx.lineTo(len / 2, by + 4);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawTrapsAndPickups(ctx, world, proj, x0, x1, y0, y1) {
  const cfg = world.cfg;
  for (const trap of world.traps) {
    if (trap.x < x0 || trap.x > x1 || trap.y < y0 || trap.y > y1) continue;
    if (!isExplored(world, trap.x, trap.y)) continue;
    const px = proj.x(trap.x), py = proj.y(trap.y);
    const light = lightAt(world, trap.x, trap.y);
    ctx.fillStyle = shade('#4a3436', 0.5 + light * 0.8);
    roundRect(ctx, px + 7, py + 7, CELL - 14, CELL - 14, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,120,100,' + (0.35 + light * 0.4) + ')';
    ctx.lineWidth = 2;
    ctx.stroke();
    const up = trap.sprung ? 13 : 6 + Math.sin(world.clock * 2.4 + trap.x) * 1.5;
    ctx.fillStyle = trap.sprung ? '#d8dee2' : '#8d9aa2';
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const sx = px + 14 + i * 10, sy = py + CELL - 12 - j * 4;
        ctx.beginPath();
        ctx.moveTo(sx - 3.5, sy); ctx.lineTo(sx, sy - up); ctx.lineTo(sx + 3.5, sy);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  for (const oil of world.oils) {
    if (oil.taken || !isExplored(world, oil.x, oil.y)) continue;
    const px = proj.x(oil.x + 0.5), py = proj.y(oil.y + 0.5) + Math.sin(world.clock * 3 + oil.x) * 2;
    ctx.fillStyle = '#7a4a1e';
    roundRect(ctx, px - 7, py - 9, 14, 18, 5); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(px, py - 1, 4.5, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'OIL', px, py + 17, 10, 'rgba(255,220,150,0.9)', 'center', 800);
  }
  for (const shard of world.shards) {
    if (shard.taken) continue;
    const near = Math.hypot(shard.x + 0.5 - world.player.x, shard.y + 0.5 - world.player.y) < 6;
    if (!isExplored(world, shard.x, shard.y) && !near) continue;
    const px = proj.x(shard.x + 0.5);
    const py = proj.y(shard.y + 0.5) + Math.sin(world.clock * 2.6 + shard.x * 1.7) * 3;
    const pulse = 1 + Math.sin(world.clock * 4 + shard.y) * 0.12;
    const glow = ctx.createRadialGradient(px, py, 2, px, py, 40 * pulse);
    glow.addColorStop(0, 'rgba(255,215,106,0.55)');
    glow.addColorStop(1, 'rgba(255,215,106,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(px, py, 40 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.sin(world.clock * 1.8 + shard.x) * 0.25);
    ctx.fillStyle = cfg.accent;
    ctx.beginPath();
    ctx.moveTo(0, -15 * pulse); ctx.lineTo(9 * pulse, 0); ctx.lineTo(0, 15 * pulse); ctx.lineTo(-9 * pulse, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.moveTo(0, -15 * pulse); ctx.lineTo(9 * pulse, 0); ctx.lineTo(0, 2); ctx.lineTo(-9 * pulse, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, 'SHARD', px, py + 26, 11, 'rgba(255,230,160,0.95)', 'center', 800);
  }
}

function drawExit(ctx, world, proj) {
  const ex = world.exit;
  const unlocked = world.shardsGot >= world.shards.length;
  const px = proj.x(ex.x + 0.5), py = proj.y(ex.y + 0.5);
  if (px < -90 || px > MAZE_W + 90 || py < HUD_H - 90 || py > VIEW_H + 90) return;
  // Beacon of light so the way out is findable the moment it is seen.
  const beam = ctx.createLinearGradient(px, py - 130, px, py);
  beam.addColorStop(0, unlocked ? 'rgba(255,225,130,0)' : 'rgba(150,180,220,0)');
  beam.addColorStop(1, unlocked ? 'rgba(255,225,130,0.4)' : 'rgba(150,180,220,0.22)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(px - 26, py + 16); ctx.lineTo(px - 7, py - 130);
  ctx.lineTo(px + 7, py - 130); ctx.lineTo(px + 26, py + 16);
  ctx.closePath(); ctx.fill();

  const glow = ctx.createRadialGradient(px, py, 4, px, py, 74);
  glow.addColorStop(0, unlocked ? 'rgba(255,220,120,0.65)' : 'rgba(140,175,220,0.4)');
  glow.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(px, py, 74, 0, Math.PI * 2); ctx.fill();

  // Stone arch with a swirling portal.
  ctx.fillStyle = shade(world.cfg.wall, 1.15);
  roundRect(ctx, px - 24, py - 30, 48, 52, 20); ctx.fill();
  ctx.fillStyle = unlocked ? '#ffe9a8' : '#33465e';
  roundRect(ctx, px - 16, py - 23, 32, 45, 15); ctx.fill();
  ctx.save();
  roundRect(ctx, px - 16, py - 23, 32, 45, 15); ctx.clip();
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = unlocked
      ? 'rgba(255,180,60,' + (0.75 - i * 0.15) + ')'
      : 'rgba(140,180,230,' + (0.6 - i * 0.12) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const rr = 6 + i * 6;
    const a0 = world.clock * (1.6 - i * 0.25) + i;
    ctx.arc(px, py - 1, rr, a0, a0 + Math.PI * 1.35);
    ctx.stroke();
  }
  ctx.restore();
  if (!unlocked) {
    // Padlock + shard count on the sealed door.
    ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(px, py - 8, 7, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#e8b64c';
    roundRect(ctx, px - 9, py - 8, 18, 15, 3); ctx.fill();
    ctx.fillStyle = '#5a3d10';
    ctx.beginPath(); ctx.arc(px, py - 1, 3, 0, Math.PI * 2); ctx.fill();
  }
  // The label is part of the game: the way out must read at a glance.
  const label = unlocked ? '★ EXIT ★' : 'EXIT · LOCKED ' + world.shardsGot + '/' + world.shards.length;
  ctx.font = '800 19px ' + FONT;
  const w = ctx.measureText(label).width + 22;
  const labelY = Math.max(HUD_H + 8, py - 66);   // never slide under the HUD
  const labelX = clamp(px, w / 2 + 6, MAZE_W - w / 2 - 6);
  panel(ctx, labelX - w / 2, labelY, w, 30, unlocked ? 'rgba(84,58,8,0.92)' : 'rgba(16,28,44,0.92)',
    unlocked ? '#ffd76a' : '#7fa8cc');
  text(ctx, label, labelX, labelY + 16, 19, unlocked ? '#ffe9a8' : '#cfe4f8', 'center', 800);
}

function drawSentries(ctx, world, proj) {
  for (const s of world.sentries) {
    const cellX = Math.floor(s.x), cellY = Math.floor(s.y);
    const d = Math.hypot(s.x - world.player.x, s.y - world.player.y);
    if (!isExplored(world, cellX, cellY) && d > 5.5) continue;
    const px = proj.x(s.x), py = proj.y(s.y);
    if (px < -60 || px > MAZE_W + 60 || py < HUD_H - 60 || py > VIEW_H + 60) continue;
    const bob = Math.sin(world.clock * 6 + s.x * 3) * 2;
    // Lantern-red glow and a warning ring when it has your scent.
    const glow = ctx.createRadialGradient(px, py, 2, px, py, 46);
    glow.addColorStop(0, 'rgba(255,90,70,' + (0.3 + s.alert * 0.3) + ')');
    glow.addColorStop(1, 'rgba(255,90,70,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(px, py, 46, 0, Math.PI * 2); ctx.fill();
    if (s.alert > 0.15) {
      ctx.strokeStyle = 'rgba(255,110,90,' + s.alert + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 24 + Math.sin(world.clock * 8) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(px, py + 17, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
    // Hooded warden: dark robe, pale mask, red lantern.
    ctx.fillStyle = '#2a2136';
    ctx.beginPath();
    ctx.moveTo(px - 14, py + 18 + bob * 0.3);
    ctx.quadraticCurveTo(px - 13, py - 12 + bob, px, py - 19 + bob);
    ctx.quadraticCurveTo(px + 13, py - 12 + bob, px + 14, py + 18 + bob * 0.3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#463a5c';
    ctx.beginPath(); ctx.arc(px, py - 9 + bob, 10.5, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath(); ctx.ellipse(px, py - 5 + bob, 7.5, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c63a2e';
    ctx.beginPath(); ctx.arc(px - 3.2, py - 7 + bob, 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(px + 3.2, py - 7 + bob, 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a4a6e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + 10, py + 2 + bob); ctx.lineTo(px + 17, py + 8 + bob); ctx.stroke();
    ctx.fillStyle = '#ff5a44';
    roundRect(ctx, px + 13, py + 7 + bob, 9, 12, 3); ctx.fill();
    ctx.fillStyle = '#ffd0a8';
    ctx.beginPath(); ctx.arc(px + 17.5, py + 13 + bob, 2.6, 0, Math.PI * 2); ctx.fill();
    if (s.alert > 0.5) text(ctx, '!', px, py - 34 + bob, 24, '#ff8a7a', 'center', 900);
  }
}

function drawPlayer(ctx, world, proj) {
  const p = world.player;
  const px = proj.x(p.x), py = proj.y(p.y);
  const invuln = world.clock < p.invulnUntil;
  if (invuln && Math.floor(world.clock * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  const bob = p.moving ? Math.abs(Math.sin(world.clock * 10)) * 3 : Math.sin(world.clock * 2.2) * 1.2;
  // Lantern light pool.
  const r = lanternRadius(world) * CELL;
  const light = ctx.createRadialGradient(px, py, 10, px, py, r);
  light.addColorStop(0, 'rgba(255,214,130,0.34)');
  light.addColorStop(0.55, 'rgba(255,190,100,0.13)');
  light.addColorStop(1, 'rgba(255,180,90,0)');
  ctx.fillStyle = light;
  ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(px, py + 18, 14, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak, hood, face, scarf — a small lantern-bearer.
  const f = p.facing;
  ctx.fillStyle = '#1f6f66';
  ctx.beginPath();
  ctx.moveTo(px - 13, py + 19);
  ctx.quadraticCurveTo(px - 14, py - 10 - bob, px, py - 18 - bob);
  ctx.quadraticCurveTo(px + 14, py - 10 - bob, px + 13, py + 19);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2a8a7e';
  ctx.beginPath(); ctx.arc(px, py - 10 - bob, 11, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.ellipse(px + f * 1.5, py - 6 - bob, 7.5, 8.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#24303a';
  ctx.beginPath(); ctx.arc(px + f * 4.2, py - 7 - bob, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8b64c';
  roundRect(ctx, px - 8, py + 1 - bob, 16, 6, 3); ctx.fill();   // scarf
  // Lantern held out front, swinging as she walks.
  const swing = p.moving ? Math.sin(world.clock * 10) * 3 : Math.sin(world.clock * 2.2) * 1.5;
  const lx = px + f * 17, ly = py + 8 - bob + swing;
  ctx.strokeStyle = '#f2c79b'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(px + f * 8, py + 4 - bob); ctx.lineTo(lx, ly - 6); ctx.stroke();
  ctx.fillStyle = '#3a2f1c';
  roundRect(ctx, lx - 7, ly - 8, 14, 18, 4); ctx.fill();
  ctx.fillStyle = '#ffd76a';
  roundRect(ctx, lx - 4.5, ly - 5, 9, 12, 3); ctx.fill();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath(); ctx.arc(lx, ly + 1, 2.8, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;

  // Compass pulse: a gold arrow at the lantern pointing to the exit.
  if (world.clock < world.pulseUntil) {
    const dx = world.exit.x + 0.5 - p.x, dy = world.exit.y + 0.5 - p.y;
    const a = Math.atan2(dy, dx);
    const ax = px + Math.cos(a) * 52, ay = py + Math.sin(a) * 52;
    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(a);
    ctx.fillStyle = world.cfg.accent;
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, 'EXIT', ax, ay - 22, 13, world.cfg.accent, 'center', 900);
  }
}

function drawParticlesAndFloaters(ctx, world, proj) {
  for (const pt of world.particles) {
    const age = (world.clock - pt.born) / pt.life;
    ctx.globalAlpha = Math.max(0, 1 - age);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(proj.x(pt.x), proj.y(pt.y), pt.size * (1 - age * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of world.floaters) {
    const age = world.clock - f.born;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.8);
    text(ctx, f.text, proj.x(f.x), proj.y(f.y) - age * 34, 19, f.color, 'center', 900);
  }
  ctx.globalAlpha = 1;
}

function drawMazeView(ctx, world) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  ctx.clip();
  ctx.fillStyle = world.cfg.fog;
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  const proj = projector(world);
  drawFloorAndWalls(ctx, world, proj);
  drawSentries(ctx, world, proj);
  drawPlayer(ctx, world, proj);
  drawParticlesAndFloaters(ctx, world, proj);
  // Darkness vignette at the lantern's edge.
  const px = proj.x(world.player.x), py = proj.y(world.player.y);
  const r = lanternRadius(world) * CELL * 1.18;
  const vig = ctx.createRadialGradient(px, py, r * 0.42, px, py, r);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,6,10,0.44)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,215,106,0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, HUD_H + 1, MAZE_W - 2, VIEW_H - HUD_H - 2);
}

// The map that fills as you go: explored corridors light up cell by cell,
// unexplored maze stays dark, you are the white dot, the exit a gold star.
function drawMinimap(ctx, world) {
  const x = PANEL_X + 18, y = HUD_H + 16, w = VIEW_W - PANEL_X - 36, h = 318;
  panel(ctx, x, y, w, h, 'rgba(10,17,24,0.94)', 'rgba(255,215,106,0.4)');
  text(ctx, 'MAP — fills as you explore', x + 16, y + 24, 19, '#ffe9a8', 'left', 900);
  text(ctx, Math.round(exploredShare(world) * 100) + '%', x + w - 16, y + 24, 19, world.cfg.glow, 'right', 900);

  const maze = world.maze;
  const mapX = x + 14, mapY = y + 44, mapW = w - 28, mapH = h - 84;
  const cw = mapW / maze.cols, ch = mapH / maze.rows;
  ctx.fillStyle = '#060b10';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!isExplored(world, cx, cy)) continue;
      const cell = maze.cells[cellIndex(maze.cols, cx, cy)];
      const px = mapX + cx * cw, py = mapY + cy * ch;
      ctx.fillStyle = shade(world.cfg.floorAlt, 1.7);
      ctx.fillRect(px, py, cw + 0.5, ch + 0.5);
      ctx.strokeStyle = shade(world.cfg.wallTop, 1.05);
      ctx.lineWidth = Math.max(1.4, cw * 0.22);
      ctx.beginPath();
      if (cell.n) { ctx.moveTo(px, py); ctx.lineTo(px + cw, py); }
      if (cell.s) { ctx.moveTo(px, py + ch); ctx.lineTo(px + cw, py + ch); }
      if (cell.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + ch); }
      if (cell.e) { ctx.moveTo(px + cw, py); ctx.lineTo(px + cw, py + ch); }
      ctx.stroke();
    }
  }
  // Chalk marks, shards, traps you have seen.
  ctx.fillStyle = '#cfe8ff';
  for (const c of world.chalk) {
    ctx.beginPath();
    ctx.arc(mapX + (c.x + 0.5) * cw, mapY + (c.y + 0.5) * ch, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const shard of world.shards) {
    if (shard.taken || !isExplored(world, shard.x, shard.y)) continue;
    ctx.fillStyle = world.cfg.accent;
    const px = mapX + (shard.x + 0.5) * cw, py = mapY + (shard.y + 0.5) * ch;
    ctx.beginPath();
    ctx.moveTo(px, py - 5); ctx.lineTo(px + 4, py); ctx.lineTo(px, py + 5); ctx.lineTo(px - 4, py);
    ctx.closePath(); ctx.fill();
  }
  for (const s of world.sentries) {
    const cx = Math.floor(s.x), cy = Math.floor(s.y);
    if (!isExplored(world, cx, cy)) continue;
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath();
    ctx.arc(mapX + s.x * cw, mapY + s.y * ch, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Exit marker once seen (or after a compass pulse).
  if (world.seenExit) {
    const px = mapX + (world.exit.x + 0.5) * cw, py = mapY + (world.exit.y + 0.5) * ch;
    const unlocked = world.shardsGot >= world.shards.length;
    ctx.fillStyle = unlocked ? '#ffd76a' : '#9fc4e8';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? 8 : 3.6;
      const vx = px + Math.cos(a) * rr, vy = py + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
    }
    ctx.closePath(); ctx.fill();
    text(ctx, 'EXIT', px, py - 15, 12, unlocked ? '#ffd76a' : '#9fc4e8', 'center', 900);
  }
  // Player dot with a soft ring.
  const px = mapX + world.player.x * cw, py = mapY + world.player.y * ch;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(px, py, 7 + Math.sin(world.clock * 4) * 1.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();

  // Legend under the map.
  const ly = y + h - 20;
  text(ctx, '● you    ★ exit    ◆ shard    ● sentry    ● chalk', x + w / 2, ly, 13.5, '#b9cbd8', 'center', 700);
}

function drawSidePanel(ctx, world) {
  const x = PANEL_X + 18, w = VIEW_W - PANEL_X - 36;
  let y = HUD_H + 16 + 318 + 14;
  panel(ctx, x, y, w, 150, 'rgba(10,17,24,0.94)', 'rgba(127,231,196,0.3)');
  text(ctx, 'OBJECTIVE', x + 16, y + 22, 16, world.cfg.glow, 'left', 900);
  const left = world.shards.length - world.shardsGot;
  const lines = left > 0
    ? ['Collect ' + left + ' more shard' + (left === 1 ? '' : 's') + ' — unlock the EXIT.',
       'Sentries cost +' + 10 + 's and a heart. Spikes +' + 5 + 's.']
    : ['EXIT unlocked — reach the gold portal!', 'Every second and move still counts.'];
  text(ctx, lines[0], x + 16, y + 48, 16, '#eef6fb', 'left', 700);
  text(ctx, lines[1], x + 16, y + 72, 15, '#b9cbd8', 'left', 600);
  // Hearts, pulses, stamina.
  let hx = x + 16;
  for (let i = 0; i < 3; i++) {
    text(ctx, i < world.hearts ? '♥' : '♡', hx, y + 102, 24, i < world.hearts ? '#ff7a6e' : '#54626e', 'left', 900);
    hx += 28;
  }
  text(ctx, '◎ pulses ' + world.pulses, hx + 12, y + 102, 17, world.cfg.accent, 'left', 800);
  text(ctx, '✎ chalk ' + world.chalk.length, hx + 118, y + 102, 17, '#cfe8ff', 'left', 800);
  text(ctx, 'STAMINA', x + 16, y + 130, 12, '#8fa6b5', 'left', 800);
  ctx.fillStyle = '#1c2a34';
  roundRect(ctx, x + 92, y + 124, w - 108, 11, 5); ctx.fill();
  ctx.fillStyle = world.player.stamina > 0.25 ? '#7fe7c4' : '#ffb347';
  roundRect(ctx, x + 92, y + 124, (w - 108) * world.player.stamina, 11, 5); ctx.fill();

  y += 164;
  panel(ctx, x, y, w, VIEW_H - y - 14, 'rgba(10,17,24,0.9)', 'rgba(255,255,255,0.14)');
  text(ctx, 'CONTROLS', x + 16, y + 20, 15, '#ffe9a8', 'left', 900);
  const rows = [
    'WASD / arrows — move    Click — walk there',
    'Shift — sprint    Space — chalk mark',
    'Q — compass pulse    P — pause    M — mute',
  ];
  rows.forEach((row, i) => text(ctx, row, x + 16, y + 44 + i * 21, 14.5, '#c7d6e2', 'left', 600));
}

function drawHud(ctx, world) {
  ctx.fillStyle = '#0b141c';
  ctx.fillRect(0, 0, VIEW_W, HUD_H);
  ctx.fillStyle = world.cfg.accent;
  ctx.fillRect(0, HUD_H - 3, VIEW_W, 3);
  text(ctx, 'LANTERNDEEP', 18, 24, 24, '#ffe9a8', 'left', 900);
  text(ctx, 'Depth ' + (world.depth + 1) + '/' + DEPTHS.length + ' · ' + world.cfg.name,
    18, 50, 15, world.cfg.glow, 'left', 700);

  const stats = [
    ['TIME', formatClock(world.totalTime), '#ffffff'],
    ['MOVES', String(world.totalMoves), '#ffffff'],
    ['SHARDS', world.shardsGot + '/' + world.shards.length, world.cfg.accent],
    ['SCORE', String(world.score), '#7fe7c4'],
    ['BEST', world.bestTime ? formatClock(world.bestTime) : '—', '#b9cbd8'],
  ];
  let x = 408;
  for (const [label, value, color] of stats) {
    text(ctx, label, x, 19, 13, '#8fa6b5', 'left', 800);
    text(ctx, value, x, 46, 27, color, 'left', 900);
    x += label === 'SHARDS' ? 128 : 148;
  }
  const unlocked = world.shardsGot >= world.shards.length;
  const tag = unlocked ? 'EXIT OPEN ★' : 'EXIT LOCKED';
  ctx.font = '900 18px ' + FONT;
  const tw = ctx.measureText(tag).width + 26;
  panel(ctx, VIEW_W - tw - 16, 14, tw, 38, unlocked ? 'rgba(84,58,8,0.95)' : 'rgba(22,38,56,0.95)',
    unlocked ? '#ffd76a' : '#5a7a99');
  text(ctx, tag, VIEW_W - tw / 2 - 16, 34, 18, unlocked ? '#ffe9a8' : '#a9c6e2', 'center', 900);

  if (world.message && world.clock < world.messageUntil && world.state === 'playing') {
    ctx.font = '700 18px ' + FONT;
    const mw = Math.min(MAZE_W - 40, ctx.measureText(world.message).width + 36);
    panel(ctx, (MAZE_W - mw) / 2, VIEW_H - 52, mw, 38, 'rgba(8,14,20,0.88)', 'rgba(255,215,106,0.45)');
    text(ctx, world.message, MAZE_W / 2, VIEW_H - 32, 18, '#f4ecd8', 'center', 700);
  }
}

function drawTitle(ctx, world) {
  // The live maze glows behind a translucent title card.
  ctx.fillStyle = 'rgba(4,9,14,0.55)';
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  const w = 640, h = 470, x = (MAZE_W - w) / 2, y = HUD_H + (VIEW_H - HUD_H - h) / 2;
  panel(ctx, x, y, w, h, 'rgba(8,16,23,0.94)', 'rgba(255,215,106,0.65)');
  text(ctx, '🏮', MAZE_W / 2, y + 52, 44, '#ffd76a', 'center', 900);
  text(ctx, 'LANTERNDEEP', MAZE_W / 2, y + 108, 58, '#ffe9a8', 'center', 900);
  text(ctx, '— The Sunken Maze —', MAZE_W / 2, y + 146, 24, world.cfg.glow, 'center', 700);
  const lines = [
    'Five drowned depths. One lantern. A map that fills as you go.',
    'Collect every ◆ sun-shard to unlock the ★ EXIT,',
    'beat the clock and the move counter, and mind the wardens:',
    'a wrong turn costs time — spikes +5s, a sentry +10s and a heart.',
  ];
  lines.forEach((line, i) => text(ctx, line, MAZE_W / 2, y + 188 + i * 27, 19, '#e6f0f7', 'center', 600));
  const controls = [
    'WASD / arrows or click a corridor — move',
    'Shift sprint · Space chalk mark · Q compass pulse',
    'P pause · R restart depth · M mute',
  ];
  controls.forEach((line, i) => text(ctx, line, MAZE_W / 2, y + 316 + i * 25, 17, '#a9c6d8', 'center', 600));
  const pulse = 0.75 + Math.sin(world.clock * 3.2) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click to descend', MAZE_W / 2, y + h - 38, 24, '#ffd76a', 'center', 900);
  ctx.globalAlpha = 1;
}

function statRows(ctx, cx, y, rows) {
  rows.forEach(([label, value], i) => {
    text(ctx, label, cx - 150, y + i * 36, 20, '#a9c6d8', 'left', 700);
    text(ctx, value, cx + 150, y + i * 36, 24, '#ffffff', 'right', 900);
  });
}

function drawClear(ctx, world) {
  ctx.fillStyle = 'rgba(4,9,14,0.6)';
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  const c = world.lastClear || { time: 0, moves: 0, gained: 0, timeBonus: 0, name: '' };
  const w = 560, h = 430, x = (MAZE_W - w) / 2, y = HUD_H + (VIEW_H - HUD_H - h) / 2;
  panel(ctx, x, y, w, h, 'rgba(8,16,23,0.95)', 'rgba(255,215,106,0.7)');
  text(ctx, '★ DEPTH CLEARED ★', MAZE_W / 2, y + 54, 40, '#ffe9a8', 'center', 900);
  text(ctx, c.name + ' — the lantern climbs on', MAZE_W / 2, y + 94, 20, world.cfg.glow, 'center', 700);
  statRows(ctx, MAZE_W / 2, y + 148, [
    ['TIME (depth)', formatClock(c.time)],
    ['MOVES (depth)', String(c.moves)],
    ['MAP EXPLORED', Math.round(exploredShare(world) * 100) + '%'],
    ['TIME BONUS', '+' + c.timeBonus],
    ['DEPTH SCORE', '+' + c.gained],
    ['TOTAL SCORE', String(world.score)],
  ]);
  const pulse = 0.75 + Math.sin(world.clock * 3.2) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER for Depth ' + (world.depth + 2), MAZE_W / 2, y + h - 36, 23, '#ffd76a', 'center', 900);
  ctx.globalAlpha = 1;
}

function drawWin(ctx, world) {
  ctx.fillStyle = 'rgba(4,9,14,0.62)';
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  const w = 600, h = 450, x = (MAZE_W - w) / 2, y = HUD_H + (VIEW_H - HUD_H - h) / 2;
  panel(ctx, x, y, w, h, 'rgba(10,18,14,0.96)', 'rgba(255,215,106,0.85)');
  text(ctx, '☀ YOU REACH THE SUN ☀', MAZE_W / 2, y + 56, 40, '#ffe9a8', 'center', 900);
  text(ctx, 'All five depths escaped — the Sunken Maze lets you go.', MAZE_W / 2, y + 98, 19, '#bfe8d4', 'center', 700);
  statRows(ctx, MAZE_W / 2, y + 152, [
    ['TOTAL TIME', formatClock(world.totalTime)],
    ['TOTAL MOVES', String(world.totalMoves)],
    ['FINAL SCORE', String(world.score)],
    ['BEST TIME', world.bestTime ? formatClock(world.bestTime) : '—'],
  ]);
  const pulse = 0.75 + Math.sin(world.clock * 3.2) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER to descend again', MAZE_W / 2, y + h - 38, 23, '#ffd76a', 'center', 900);
  ctx.globalAlpha = 1;
}

function drawOver(ctx, world) {
  ctx.fillStyle = 'rgba(12,4,6,0.66)';
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  const w = 560, h = 360, x = (MAZE_W - w) / 2, y = HUD_H + (VIEW_H - HUD_H - h) / 2;
  panel(ctx, x, y, w, h, 'rgba(18,8,10,0.95)', 'rgba(255,122,110,0.7)');
  text(ctx, 'THE LANTERN GOES OUT', MAZE_W / 2, y + 60, 38, '#ffb0a4', 'center', 900);
  text(ctx, 'The wardens of ' + world.cfg.name + ' caught you three times.', MAZE_W / 2, y + 104, 19, '#e8cfc8', 'center', 700);
  statRows(ctx, MAZE_W / 2, y + 156, [
    ['TIME SO FAR', formatClock(world.totalTime)],
    ['MOVES', String(world.totalMoves)],
    ['SCORE', String(world.score)],
  ]);
  text(ctx, 'Press ENTER to retry this depth', MAZE_W / 2, y + h - 38, 23, '#ffd76a', 'center', 900);
}

function drawPaused(ctx, world) {
  ctx.fillStyle = 'rgba(4,9,14,0.55)';
  ctx.fillRect(0, HUD_H, MAZE_W, VIEW_H - HUD_H);
  panel(ctx, MAZE_W / 2 - 220, 300, 440, 150, 'rgba(8,16,23,0.94)', 'rgba(255,215,106,0.6)');
  text(ctx, 'PAUSED', MAZE_W / 2, 352, 42, '#ffe9a8', 'center', 900);
  text(ctx, 'P to resume · R to restart depth', MAZE_W / 2, 402, 19, '#c7d6e2', 'center', 700);
}

export function render(ctx, world) {
  ctx.fillStyle = '#070d13';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawMazeView(ctx, world);
  drawMinimap(ctx, world);
  drawSidePanel(ctx, world);
  drawHud(ctx, world);
  if (world.state === 'title') drawTitle(ctx, world);
  else if (world.state === 'clear') drawClear(ctx, world);
  else if (world.state === 'win') drawWin(ctx, world);
  else if (world.state === 'over') drawOver(ctx, world);
  else if (world.state === 'paused') drawPaused(ctx, world);
}
