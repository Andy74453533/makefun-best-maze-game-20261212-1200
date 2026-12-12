// Keyboard and mouse input, translated into plain intents the world consumes.
// The game never reads raw events outside this file.
export function createInput(canvas, viewW, viewH) {
  const held = new Set();
  const pressed = new Set();       // one-shot keys, consumed each frame
  let click = null;                // {x, y} in canvas pixels, one-shot
  let mouse = { x: viewW / 2, y: viewH / 2, down: false };

  const GAME_KEYS = new Set([
    'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ',
    'w', 'a', 's', 'd', 'q', 'e', 'f', 'r', 'p', 'm', 'shift', 'enter', 'escape',
  ]);

  function onKeyDown(ev) {
    const key = ev.key.toLowerCase();
    if (GAME_KEYS.has(key)) ev.preventDefault();
    if (!ev.repeat) pressed.add(key);
    held.add(key);
  }
  function onKeyUp(ev) {
    held.delete(ev.key.toLowerCase());
  }
  function toCanvas(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) * (viewW / rect.width),
      y: (ev.clientY - rect.top) * (viewH / rect.height),
    };
  }
  function onPointerDown(ev) {
    canvas.focus();
    const p = toCanvas(ev);
    mouse = { x: p.x, y: p.y, down: true };
    click = p;
  }
  function onPointerMove(ev) {
    const p = toCanvas(ev);
    mouse.x = p.x; mouse.y = p.y;
  }
  function onPointerUp() { mouse.down = false; }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  return {
    // Movement intent for this frame: -1..1 on each axis, plus sprint.
    moveIntent() {
      let x = 0, y = 0;
      if (held.has('a') || held.has('arrowleft')) x -= 1;
      if (held.has('d') || held.has('arrowright')) x += 1;
      if (held.has('w') || held.has('arrowup')) y -= 1;
      if (held.has('s') || held.has('arrowdown')) y += 1;
      const len = Math.hypot(x, y) || 1;
      return { x: x / len, y: y / len, active: x !== 0 || y !== 0, sprint: held.has('shift') };
    },
    wasPressed(key) { return pressed.has(key); },
    takeClick() { const c = click; click = null; return c; },
    get mouse() { return mouse; },
    endFrame() { pressed.clear(); },
  };
}
