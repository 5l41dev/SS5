// SS5's own interface sounds, synthesised from scratch (no recordings, no
// samples from anywhere): soft glassy tones and airy sweeps in the spirit of a
// console menu. Writes sounds/ss5/*.wav (48 kHz, 16-bit, mono) and
// sounds/ss5/pack.json. The file names follow the PS5 theme's, so the same
// sound map (js/sound.js PACK_SOUNDS) plays them.
//
//   node scripts/make-ss5-sounds.js

'use strict';
const fs = require('fs');
const path = require('path');

const RATE = 48000;
const OUT = path.join(__dirname, '..', 'sounds', 'ss5');

/* ---------- building blocks ---------- */

const buf = (sec) => new Float32Array(Math.ceil(sec * RATE));

/** A tone: freq (Hz, or [from, to] glide), with an attack/decay envelope. */
function tone(out, { at = 0, freq, dur, gain = 0.3, attack = 0.004, shape = 'sine', bell = 0, curve = 6 }) {
  const [f0, f1] = Array.isArray(freq) ? freq : [freq, freq];
  const start = Math.floor(at * RATE);
  const n = Math.floor(dur * RATE);
  let ph = 0;
  let ph2 = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    const t = i / n;
    const f = f0 * Math.pow(f1 / f0, t);
    ph += (2 * Math.PI * f) / RATE;
    ph2 += (2 * Math.PI * f * 2.76) / RATE; // inharmonic partial: a glassy "bell"
    const env = Math.min(1, i / (attack * RATE)) * Math.exp(-curve * t);
    let s = shape === 'tri' ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph);
    s += bell * Math.sin(ph2) * Math.exp(-curve * 2.5 * t);
    out[start + i] += s * env * gain;
  }
}

/** Filtered noise: a breath of air, band swept from `from` to `to` Hz. */
function air(out, { at = 0, dur, gain = 0.1, from = 800, to = 5000, seed = 1 }) {
  const start = Math.floor(at * RATE);
  const n = Math.floor(dur * RATE);
  let x = seed * 9973;
  let lp = 0;
  let hp = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    x = (x * 16807) % 2147483647;
    const w = (x / 2147483647) * 2 - 1;
    const t = i / n;
    const fc = from * Math.pow(to / from, t);
    const a = Math.min(0.99, (2 * Math.PI * fc) / RATE);
    lp += a * (w - lp); // low-pass at fc
    hp += 0.02 * (lp - hp); // take the very lows off
    const env = Math.sin(Math.PI * Math.min(1, t * 1.6)) ** 2 * (1 - t);
    out[start + i] += (lp - hp) * env * gain;
  }
}

/** A small room: four feedback combs and two all-passes (Schroeder). */
function reverb(dry, { mix = 0.18, size = 1 } = {}) {
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ d: Math.floor(d * size), b: new Float32Array(Math.floor(d * size)), i: 0 }));
  const alls = [225, 556].map((d) => ({ d, b: new Float32Array(d), i: 0 }));
  const out = new Float32Array(dry.length + RATE * 0.6);
  for (let n = 0; n < out.length; n++) {
    const x = n < dry.length ? dry[n] : 0;
    let s = 0;
    for (const c of combs) {
      const y = c.b[c.i];
      c.b[c.i] = x + y * 0.78;
      c.i = (c.i + 1) % c.d;
      s += y;
    }
    s *= 0.25;
    for (const a of alls) {
      const y = a.b[a.i];
      const v = s + y * 0.5;
      a.b[a.i] = v;
      a.i = (a.i + 1) % a.d;
      s = y - v * 0.5;
    }
    out[n] = x + s * mix;
  }
  return out;
}

/** Trim the silent tail, fade the last few ms, peak to `peak`. */
function finish(x, peak = 0.7) {
  let end = x.length;
  while (end > 1 && Math.abs(x[end - 1]) < 1e-4) end--;
  const y = x.slice(0, end);
  const fade = Math.min(y.length, Math.floor(0.01 * RATE));
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= i / fade;
  let max = 0;
  for (const v of y) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < y.length; i++) y[i] *= peak / max;
  return y;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/* ---------- the sounds ---------- */

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note -> Hz

const SOUNDS = {
  // Moving the focus: a tiny glass tick.
  focus_move: (o) => (tone(o, { freq: 2350, dur: 0.05, gain: 0.25, bell: 0.4, curve: 9 }), tone(o, { freq: 1175, dur: 0.04, gain: 0.12, curve: 10 })),
  focus_move_in_keyboard: (o) => tone(o, { freq: 2790, dur: 0.035, gain: 0.22, bell: 0.3, curve: 10 }),
  // Selecting: a short rising pair, bright and friendly.
  enter: (o) => (tone(o, { freq: NOTE(84), dur: 0.16, gain: 0.26, bell: 0.35 }), tone(o, { at: 0.045, freq: NOTE(91), dur: 0.26, gain: 0.24, bell: 0.3, curve: 5 })),
  // Going back: the same idea, falling and softer.
  cancel: (o) => (tone(o, { freq: NOTE(88), dur: 0.12, gain: 0.2, bell: 0.2 }), tone(o, { at: 0.04, freq: NOTE(81), dur: 0.22, gain: 0.18, bell: 0.15, curve: 6 })),
  // Nowhere to go: a muted low knock.
  cannot_move_focus: (o) => (tone(o, { freq: [260, 180], dur: 0.09, gain: 0.35, shape: 'tri', curve: 8 }), air(o, { dur: 0.05, gain: 0.05, from: 400, to: 900 })),
  // Dialogs and menus: a breath of air with a soft tone on top.
  open_dialog: (o) => (air(o, { dur: 0.28, gain: 0.14, from: 600, to: 4200, seed: 3 }), tone(o, { at: 0.05, freq: NOTE(86), dur: 0.3, gain: 0.14, bell: 0.4, curve: 5 })),
  open_option_menu: (o) => (air(o, { dur: 0.2, gain: 0.12, from: 900, to: 5200, seed: 5 }), tone(o, { at: 0.03, freq: NOTE(89), dur: 0.18, gain: 0.12, bell: 0.3, curve: 7 })),
  close_option_menu: (o) => (air(o, { dur: 0.18, gain: 0.1, from: 4200, to: 900, seed: 6 }), tone(o, { freq: NOTE(84), dur: 0.14, gain: 0.08, curve: 8 })),
  // The control centre: a wide upward sweep, and back down when it closes.
  open_control_center: (o) => {
    air(o, { dur: 0.42, gain: 0.16, from: 500, to: 6000, seed: 7 });
    [72, 79, 84].forEach((n, i) => tone(o, { at: 0.06 + i * 0.035, freq: NOTE(n), dur: 0.4, gain: 0.1, bell: 0.25, curve: 4 }));
  },
  close_control_center: (o) => {
    air(o, { dur: 0.32, gain: 0.13, from: 5000, to: 600, seed: 8 });
    [84, 79].forEach((n, i) => tone(o, { at: i * 0.04, freq: NOTE(n), dur: 0.25, gain: 0.08, curve: 6 }));
  },
  // Switching tabs (Games / Media): a quick swish.
  change_space: (o) => (air(o, { dur: 0.22, gain: 0.16, from: 1200, to: 7000, seed: 9 }), tone(o, { at: 0.08, freq: NOTE(93), dur: 0.12, gain: 0.08, bell: 0.4, curve: 8 })),
  // Switches and boxes: up for on, down for off.
  switch_on: (o) => (tone(o, { freq: NOTE(86), dur: 0.06, gain: 0.22, curve: 9 }), tone(o, { at: 0.035, freq: NOTE(93), dur: 0.1, gain: 0.22, bell: 0.3, curve: 8 })),
  switch_off: (o) => (tone(o, { freq: NOTE(91), dur: 0.06, gain: 0.2, curve: 9 }), tone(o, { at: 0.035, freq: NOTE(84), dur: 0.1, gain: 0.18, curve: 8 })),
  checkbox_on: (o) => tone(o, { freq: NOTE(91), dur: 0.09, gain: 0.22, bell: 0.4, curve: 8 }),
  checkbox_off: (o) => tone(o, { freq: NOTE(84), dur: 0.08, gain: 0.18, curve: 9 }),
  yes_in_dialog: (o) => [84, 88, 91].forEach((n, i) => tone(o, { at: i * 0.05, freq: NOTE(n), dur: 0.22, gain: 0.18, bell: 0.3, curve: 5 })),
  no_in_dialog: (o) => [86, 81].forEach((n, i) => tone(o, { at: i * 0.06, freq: NOTE(n), dur: 0.2, gain: 0.16, curve: 6 })),
  // Something wrong: two low, soft notes.
  error: (o) => [64, 61].forEach((n, i) => tone(o, { at: i * 0.11, freq: NOTE(n), dur: 0.22, gain: 0.3, shape: 'tri', curve: 6 })),
  open_error_dialog: (o) => (air(o, { dur: 0.2, gain: 0.08, from: 500, to: 2500, seed: 11 }), [66, 62].forEach((n, i) => tone(o, { at: 0.03 + i * 0.1, freq: NOTE(n), dur: 0.25, gain: 0.26, shape: 'tri', curve: 5 }))),
  error_toasts_something_is_broken: (o) => [67, 63].forEach((n, i) => tone(o, { at: i * 0.09, freq: NOTE(n), dur: 0.25, gain: 0.25, shape: 'tri', bell: 0.1, curve: 5 })),
  // Notifications: a little sparkle.
  informative_toasts_something_to_read: (o) => [88, 95, 100].forEach((n, i) => tone(o, { at: i * 0.07, freq: NOTE(n), dur: 0.4, gain: 0.15, bell: 0.45, curve: 5 })),
  interactive_toasts_something_to_do: (o) => [91, 96, 91, 100].forEach((n, i) => tone(o, { at: i * 0.06, freq: NOTE(n), dur: 0.35, gain: 0.14, bell: 0.4, curve: 5 })),
  // Trophies: an arpeggio, the platinum one longer and higher.
  trophy_toast: (o) => [79, 84, 88, 91, 96].forEach((n, i) => tone(o, { at: i * 0.06, freq: NOTE(n), dur: 0.6, gain: 0.13, bell: 0.4, curve: 4 })),
  platinum_trophy_toast: (o) => {
    [79, 84, 88, 91, 96, 100, 103].forEach((n, i) => tone(o, { at: i * 0.07, freq: NOTE(n), dur: 0.9, gain: 0.12, bell: 0.45, curve: 3 }));
    air(o, { at: 0.1, dur: 0.9, gain: 0.06, from: 2000, to: 9000, seed: 13 });
  },
  // Typing on the on-screen keyboard.
  text_input: (o) => tone(o, { freq: 1980, dur: 0.04, gain: 0.2, bell: 0.3, curve: 10 }),
  backspace: (o) => tone(o, { freq: [1700, 1250], dur: 0.05, gain: 0.18, curve: 10 }),
  open_osk: (o) => (air(o, { dur: 0.2, gain: 0.1, from: 800, to: 4500, seed: 15 }), tone(o, { at: 0.04, freq: NOTE(88), dur: 0.14, gain: 0.1, curve: 7 })),
  change_panel: (o) => tone(o, { freq: NOTE(90), dur: 0.08, gain: 0.16, bell: 0.3, curve: 8 }),
  slider_level_meter: (o) => tone(o, { freq: 1500, dur: 0.035, gain: 0.18, curve: 10 }),
  take_screenshot: (o) => (air(o, { dur: 0.12, gain: 0.25, from: 3000, to: 8000, seed: 17 }), tone(o, { at: 0.02, freq: NOTE(96), dur: 0.1, gain: 0.1, curve: 8 })),
  // Home coming up and signing in: a slow, warm swell.
  open_home: (o) => {
    [60, 67, 72, 76].forEach((n, i) => tone(o, { at: i * 0.05, freq: NOTE(n), dur: 1.2, gain: 0.1, attack: 0.12, bell: 0.15, curve: 3 }));
    air(o, { dur: 0.8, gain: 0.08, from: 400, to: 3000, seed: 19 });
  },
  login: (o) => {
    [64, 71, 76, 83].forEach((n, i) => tone(o, { at: i * 0.08, freq: NOTE(n), dur: 1.0, gain: 0.11, attack: 0.03, bell: 0.3, curve: 3.5 }));
    air(o, { at: 0.05, dur: 0.7, gain: 0.07, from: 600, to: 5000, seed: 21 });
  },
  log_out: (o) => [83, 76, 71, 64].forEach((n, i) => tone(o, { at: i * 0.08, freq: NOTE(n), dur: 0.7, gain: 0.1, bell: 0.2, curve: 4 })),
};

fs.mkdirSync(OUT, { recursive: true });
const files = [];
for (const [name, make] of Object.entries(SOUNDS)) {
  const dry = buf(2);
  make(dry);
  const long = /home|login|log_out|trophy|control_center/.test(name);
  const file = `${name}.wav`;
  fs.writeFileSync(path.join(OUT, file), wav(finish(reverb(dry, { mix: long ? 0.3 : 0.16, size: long ? 1.2 : 0.8 }))));
  files.push(file);
}
fs.writeFileSync(
  path.join(OUT, 'pack.json'),
  JSON.stringify({ name: 'SS5', author: 'SS5 (synthesised by scripts/make-ss5-sounds.js)', ui: files }, null, 2) + '\n'
);
console.log(`${files.length} sounds in ${path.relative(process.cwd(), OUT)}`);
