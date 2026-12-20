// Synthesised sound effects (Web Audio) — no external audio files needed.
let ctx = null;
let muted = localStorage.getItem('tal:muted') === '1';
const listeners = new Set();

let master = null;
const duckers = new Set();

// iPhones silence Web Audio when the ring/silent switch is on silent. Declaring
// media playback makes the effects behave like a video instead (Safari 16.4+).
try {
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
} catch {
  /* not supported */
}

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // Boost everything, with a compressor so overlapping effects do not clip.
    master = ctx.createGain();
    master.gain.value = 2.6;
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  }
  // iOS also uses "interrupted", e.g. after a call or switching apps.
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// Browsers only start audio from a completed gesture. On touch screens that is
// pointerup / touchend / click, NOT pointerdown. The listeners stay attached
// because phones suspend audio again whenever the tab goes to the background.
const unlock = () => {
  if (!ctx || ctx.state !== 'running') ac();
};
['pointerup', 'touchend', 'click', 'keydown'].forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));

// Lower the music for a moment so an important effect can be heard over it.
const duck = (ms) => {
  if (!muted) duckers.forEach((l) => l(ms));
};

function tone({ freq = 440, type = 'sine', dur = 0.15, gain = 0.15, at = 0, slide = 0 }) {
  const c = ac();
  if (!c || muted || c.state !== 'running') return;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur = 0.08, gain = 0.3, at = 0) {
  const c = ac();
  if (!c || muted || c.state !== 'running') return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = c.createBufferSource();
  const g = c.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(g).connect(master);
  src.start(c.currentTime + at);
}

export const sound = {
  bid() {
    tone({ freq: 660, type: 'triangle', dur: 0.09, gain: 0.12 });
    tone({ freq: 990, type: 'triangle', dur: 0.12, gain: 0.1, at: 0.07 });
  },
  myBid() {
    tone({ freq: 523, type: 'square', dur: 0.08, gain: 0.06 });
    tone({ freq: 784, type: 'square', dur: 0.14, gain: 0.06, at: 0.08 });
  },
  tick() {
    duck(1300);
    tone({ freq: 1200, type: 'sine', dur: 0.05, gain: 0.08 });
  },
  sold() {
    duck(3000);
    // gavel: two knocks then a brass fanfare
    noise(0.07, 0.5);
    tone({ freq: 140, type: 'sine', dur: 0.12, gain: 0.35 });
    noise(0.07, 0.5, 0.18);
    tone({ freq: 140, type: 'sine', dur: 0.12, gain: 0.35, at: 0.18 });
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'sawtooth', dur: 0.35, gain: 0.06, at: 0.4 + i * 0.09 }));
  },
  unsold() {
    duck(1500);
    tone({ freq: 330, type: 'sawtooth', dur: 0.35, gain: 0.07, slide: -160 });
  },
  start() {
    duck(1500);
    [392, 523, 659].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.25, gain: 0.1, at: i * 0.12 }));
  },
  win() {
    duck(4000);
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.3, gain: 0.1, at: i * 0.14 }));
  },
  error() {
    tone({ freq: 180, type: 'square', dur: 0.12, gain: 0.06 });
  },
  onDuck(fn) {
    duckers.add(fn);
    return () => duckers.delete(fn);
  },
  isMuted: () => muted,
  setMuted(v) {
    muted = v;
    localStorage.setItem('tal:muted', v ? '1' : '0');
    listeners.forEach((l) => l(v));
    if (!v) sound.bid(); // audible confirmation
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
