// Efectos de sonido sintetizados con Web Audio API (sin archivos externos).

const MUTE_KEY = 'minamix.muted';

let ctx = null;
let master = null;
let muted = false;
let cascadeAt = 0;

try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  muted = false;
}

function ensureContext() {
  if (ctx) return ctx;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  ctx = new AudioCtx();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.32;
  master.connect(ctx.destination);
  return ctx;
}

export function unlockAudio() {
  const c = ensureContext();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
  document.addEventListener('keydown', unlockAudio, { once: true });
}

function tone({ freq = 440, dur = 0.08, type = 'sine', gain = 0.18, when = 0, slideTo = null }) {
  if (muted) return;
  const c = ensureContext();
  if (!c || !master) return;
  const t0 = c.currentTime + when;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

function noiseBurst({ dur = 0.35, gain = 0.25, when = 0 } = {}) {
  if (muted) return;
  const c = ensureContext();
  if (!c || !master) return;
  const length = Math.floor(c.sampleRate * dur);
  const buffer = c.createBuffer(1, length, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const falloff = 1 - i / length;
    data[i] = (Math.random() * 2 - 1) * falloff * falloff;
  }
  const src = c.createBufferSource();
  src.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1200, c.currentTime + when);
  filter.frequency.exponentialRampToValueAtTime(160, c.currentTime + when + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(gain, c.currentTime + when);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + when + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start(c.currentTime + when);
}

export const sfx = {
  dig() {
    tone({ freq: 220, slideTo: 140, dur: 0.055, type: 'triangle', gain: 0.12 });
  },
  cascade(count = 3) {
    const now = performance.now();
    if (now - cascadeAt < 45) return;
    cascadeAt = now;
    const notes = [392, 494, 587, 698, 784, 988];
    const n = Math.min(notes.length, Math.max(2, Math.round(Math.log2(count + 1))));
    for (let i = 0; i < n; i++) {
      tone({ freq: notes[i], dur: 0.07, type: 'sine', gain: 0.09, when: i * 0.035 });
    }
  },
  flag(on) {
    tone({ freq: on ? 660 : 440, dur: 0.05, type: 'square', gain: 0.06 });
    tone({ freq: on ? 990 : 330, dur: 0.07, type: 'sine', gain: 0.08, when: 0.04 });
  },
  explode() {
    noiseBurst({ dur: 0.5, gain: 0.32 });
    tone({ freq: 120, slideTo: 32, dur: 0.5, type: 'sawtooth', gain: 0.2 });
    tone({ freq: 60, slideTo: 24, dur: 0.6, type: 'sine', gain: 0.22, when: 0.02 });
  },
  win() {
    const melody = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    melody.forEach((freq, i) => {
      tone({ freq, dur: 0.22, type: 'triangle', gain: 0.14, when: i * 0.11 });
      tone({ freq: freq / 2, dur: 0.24, type: 'sine', gain: 0.08, when: i * 0.11 });
    });
  },
  hint() {
    tone({ freq: 880, dur: 0.09, type: 'sine', gain: 0.12 });
    tone({ freq: 1320, dur: 0.14, type: 'sine', gain: 0.1, when: 0.07 });
  },
  mismatch() {
    tone({ freq: 160, dur: 0.07, type: 'square', gain: 0.05 });
  },
};

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Silencioso.
  }
  if (master) master.gain.value = muted ? 0 : 0.32;
  if (!muted) sfx.dig();
  return muted;
}
