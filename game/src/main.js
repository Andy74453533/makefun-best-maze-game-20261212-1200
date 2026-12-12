// Lanterndeep boot: canvas, input, audio, the frame loop and state changes
// (title -> depths -> clear/win). Simulation is in world.js, drawing in
// render.js, screenshot staging in shots.js.
import { VIEW_W, VIEW_H, formatClock } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createWorld, newRun, startDepth, advanceDepth, updateWorld, say } from './world.js';
import { render } from './render.js';
import { stageShot } from './shots.js';
import { hashSeed } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const seedParam = params.get('seed');
const seed = seedParam ? hashSeed(seedParam) % 100000 : 20261212;
const shotName = params.get('shot');

const world = createWorld(seed);
const input = createInput(canvas, VIEW_W, VIEW_H);
const audio = createAudio();
const shotMode = shotName ? stageShot(world, shotName) : false;

window.__lanterndeep = { world, version: '1.0.0' };
canvas.focus();

function announce() {
  status.textContent =
    'Depth ' + (world.depth + 1) + ', time ' + formatClock(world.totalTime) +
    ', moves ' + world.totalMoves + ', shards ' + world.shardsGot +
    ' of ' + world.shards.length + ', score ' + world.score + '. ' +
    (world.message || '');
}

function handleStateKeys(pressed, click) {
  const confirm = pressed.has('enter') || pressed.has(' ') || !!click;
  if (pressed.has('m')) {
    const muted = audio.toggleMute();
    say(world, muted ? 'Sound off.' : 'Sound on.');
  }
  if (world.state === 'title' && confirm) {
    audio.unlock(); audio.startDrone(0);
    newRun(world);
    return true;
  }
  if (world.state === 'clear' && confirm) {
    advanceDepth(world);
    audio.startDrone(world.depth);
    return true;
  }
  if (world.state === 'win' && confirm) {
    newRun(world);
    return true;
  }
  if (world.state === 'over' && confirm) {
    startDepth(world, world.depth, false);
    world.state = 'playing';
    say(world, 'The lantern is relit. Three hearts, same maze — chalk your route.');
    return true;
  }
  if (world.state === 'playing') {
    if (pressed.has('p') || pressed.has('escape')) { world.state = 'paused'; return true; }
    if (pressed.has('r')) {
      startDepth(world, world.depth, false);
      world.state = 'playing';
      say(world, 'Depth restarted. The clock keeps your total honest.');
      return true;
    }
  } else if (world.state === 'paused') {
    if (pressed.has('p') || pressed.has('escape') || pressed.has('enter')) {
      world.state = 'playing';
      return true;
    }
    if (pressed.has('r')) {
      startDepth(world, world.depth, false);
      world.state = 'playing';
      return true;
    }
  }
  return false;
}

let last = performance.now();
let announceAt = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (!shotMode) {
    const pressed = new Set();
    for (const key of ['enter', ' ', 'p', 'escape', 'r', 'm', 'q', 'f']) {
      if (input.wasPressed(key)) pressed.add(key);
    }
    const click = input.takeClick();
    const consumed = handleStateKeys(pressed, world.state === 'playing' ? null : click);
    if (world.state === 'playing' && !consumed) {
      audio.unlock();
      updateWorld(world, dt, {
        move: input.moveIntent(),
        pressed,
        click,
      }, audio);
    } else {
      world.clock += dt;
      world.floaters = world.floaters.filter((f) => world.clock - f.born < 1.8);
    }
    input.endFrame();
    if (now > announceAt) { announceAt = now + 4000; announce(); }
  } else {
    world.clock += dt * 0.35;      // gentle flicker only; the scene stays staged
  }
  render(ctx, world);
  if (shotMode) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
