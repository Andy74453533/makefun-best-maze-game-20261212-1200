// All sound is synthesised with WebAudio: soft stone footsteps, shard chimes,
// a low drone that deepens per level, and a finish swell. No audio files.
export function createAudio() {
  let ctx = null;
  let master = null;
  let droneNodes = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, dur, type, gain, slideTo, delay) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain || 0.15, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, gain, filterFreq) {
    if (!ensure()) return;
    const n = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq || 700;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start();
  }

  return {
    unlock() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    step(sprint) { noiseBurst(0.07, sprint ? 0.05 : 0.032, 520); },
    bump() { tone(82, 0.09, 'triangle', 0.06, 55); },
    chalk() { noiseBurst(0.12, 0.06, 2600); },
    pulse() { tone(660, 0.5, 'sine', 0.12, 1320); tone(990, 0.6, 'sine', 0.06, 1980, 0.08); },
    shard(count) {
      const base = 523 * Math.pow(1.122, count);   // rising pentatonic-ish chime
      tone(base, 0.35, 'sine', 0.16);
      tone(base * 1.5, 0.45, 'sine', 0.1, null, 0.07);
      tone(base * 2, 0.55, 'triangle', 0.06, null, 0.14);
    },
    unlockExit() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.5, 'triangle', 0.13, null, i * 0.11)); },
    trap() { tone(180, 0.22, 'sawtooth', 0.1, 70); noiseBurst(0.16, 0.09, 1800); },
    caught() { tone(220, 0.4, 'square', 0.08, 110); tone(110, 0.55, 'triangle', 0.14, 55, 0.05); },
    oil() { tone(440, 0.25, 'sine', 0.1, 880); },
    levelClear() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.6, 'triangle', 0.14, null, i * 0.13)); },
    gameWin() { [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.8, 'triangle', 0.14, null, i * 0.16)); },
    startDrone(depth) {
      if (!ensure() || droneNodes) return;
      const base = 55 * Math.pow(0.94, depth);
      const oscA = ctx.createOscillator(); oscA.type = 'sine'; oscA.frequency.value = base;
      const oscB = ctx.createOscillator(); oscB.type = 'triangle'; oscB.frequency.value = base * 1.5;
      const g = ctx.createGain(); g.gain.value = 0.035;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.015;
      lfo.connect(lfoGain); lfoGain.connect(g.gain);
      oscA.connect(g); oscB.connect(g); g.connect(master);
      oscA.start(); oscB.start(); lfo.start();
      droneNodes = { oscA, oscB, lfo, g };
    },
  };
}
