// Launcher extras: the screensaver (game art after a few idle minutes) and the
// break reminder (after a long session). Both are set in Settings › System.
import { state } from './state.js';
import { lastAction } from './input.js';
import { toast } from './ui/toast.js';
import { artUrl } from './state.js';

let saver = null;
let lastMouse = performance.now();
window.addEventListener('pointermove', () => (lastMouse = performance.now()), { passive: true });

const idleMs = () => performance.now() - Math.max(lastAction().at || 0, lastMouse);

function startSaver() {
  const pool = state.games.filter((g) => g.installed !== false && !g.hidden);
  if (!pool.length) return;
  saver = document.createElement('div');
  saver.className = 'ss5-saver';
  saver.innerHTML = '<div class="ss5-saver-img a"></div><div class="ss5-saver-img b"></div><div class="ss5-saver-info"><b></b><span></span></div>';
  document.body.append(saver);
  let flip = false;
  const next = () => {
    const g = pool[Math.floor(Math.random() * pool.length)];
    const img = saver.querySelector(flip ? '.a' : '.b');
    const other = saver.querySelector(flip ? '.b' : '.a');
    img.style.backgroundImage = `url("${artUrl(g, 'hero')}")`;
    img.classList.add('on');
    other.classList.remove('on');
    saver.querySelector('.ss5-saver-info b').textContent = g.name;
    flip = !flip;
  };
  const clock = () => (saver.querySelector('.ss5-saver-info span').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  next();
  clock();
  saver._t = [setInterval(next, 12000), setInterval(clock, 10000)];
  void saver.offsetWidth; // apply the start state, so the fade-in runs
  saver.classList.add('show');
}

/** Any press or mouse move ends the screensaver; the press itself is used up. */
export function endScreensaver() {
  if (!saver) return false;
  const s = saver;
  saver = null;
  s._t.forEach(clearInterval);
  s.classList.remove('show');
  setTimeout(() => s.remove(), 700);
  return true;
}

let breakShownFor = null;
function tick() {
  const mins = Number(state.settings.screensaverMinutes || 0);
  const away = state.window.focused === false || state.running.size > 0 || document.visibilityState !== 'visible';
  if (saver && idleMs() < 1000) endScreensaver();
  else if (!saver && mins > 0 && !away && idleMs() > mins * 60000) startSaver();

  const hours = Number(state.settings.breakReminderHours || 0);
  if (hours > 0) {
    for (const id of state.running) {
      const since = state.runningSince[id];
      const key = `${id}:${since}:${Math.floor((Date.now() - since) / (hours * 3600000))}`;
      if (since && Date.now() - since >= hours * 3600000 && breakShownFor !== key) {
        breakShownFor = key;
        const g = state.games.find((x) => x.id === id);
        toast({ title: 'Time for a break?', body: `You've been playing ${g ? g.name : 'for a while'} for ${Math.floor((Date.now() - since) / 3600000)} h.`, icon: 'clock', kind: 'system' });
      }
    }
  }
}

export function initExtras() {
  setInterval(tick, 1000);
}

/* ---------- Interface size, read aloud and today's play time ---------- */

let lastSize = null;
function applySize() {
  const z = Number(state.settings.textSize || 1);
  if (z !== lastSize) {
    lastSize = z;
    document.documentElement.style.zoom = z === 1 ? '' : String(z);
  }
}

let lastSpoken = null;
function readAloud() {
  if (!state.settings.readAloud || !window.speechSynthesis) return;
  const el = document.querySelector('.focused');
  if (!el || el === lastSpoken) return;
  lastSpoken = el;
  const text = (el.getAttribute('aria-label') || el.querySelector('.tt-name, .set-label, .qp-label, .ach-name, .ex-head')?.textContent || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!text) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

/** Minutes played today, kept per day on this PC (from the running games). */
const TODAY_KEY = 'ss5-playtime-today';
export function playedTodayMinutes() {
  const day = new Date().toDateString();
  let rec;
  try { rec = JSON.parse(localStorage.getItem(TODAY_KEY) || '{}'); } catch { rec = {}; }
  if (rec.day !== day) rec = { day, ms: 0 };
  return Math.floor(rec.ms / 60000);
}
let lastCount = performance.now();
function countPlay() {
  const now = performance.now();
  const dt = now - lastCount;
  lastCount = now;
  if (!state.running.size) return;
  const day = new Date().toDateString();
  let rec;
  try { rec = JSON.parse(localStorage.getItem(TODAY_KEY) || '{}'); } catch { rec = {}; }
  if (rec.day !== day) rec = { day, ms: 0 };
  rec.ms += Math.min(dt, 60000);
  localStorage.setItem(TODAY_KEY, JSON.stringify(rec));
}

setInterval(() => { applySize(); readAloud(); }, 250);
setInterval(countPlay, 15000);

/* ---------- Accent color (idea 85) ---------- */

const ACCENTS = { blue: ['#2f7cf6', '#0f5bd8'], purple: ['#8b5cf6', '#6d28d9'], red: ['#ef4444', '#b91c1c'], green: ['#22c55e', '#15803d'], orange: ['#f59e0b', '#c2410c'], pink: ['#ec4899', '#be185d'] };
let lastAccent = null;
function applyAccent() {
  const a = ACCENTS[state.settings.accentColor] ? state.settings.accentColor : 'blue';
  if (a === lastAccent) return;
  lastAccent = a;
  document.documentElement.style.setProperty('--blue', ACCENTS[a][0]);
  document.documentElement.style.setProperty('--blue-2', ACCENTS[a][1]);
}
setInterval(applyAccent, 300);

/* ---------- This week's play time (idea 97) ---------- */

const WEEK_KEY = 'ss5-playtime-days';
function days() {
  try { return JSON.parse(localStorage.getItem(WEEK_KEY) || '{}'); } catch { return {}; }
}
/** Minutes per day for the last 7 days, oldest first: [{ day: 'Mon', min }]. */
export function lastWeek() {
  const d = days();
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400000);
    const k = date.toISOString().slice(0, 10);
    out.push({ day: date.toLocaleDateString([], { weekday: 'short' }).replace('.', '').slice(0, 3), min: Math.floor((d[k] || 0) / 60000) });
  }
  return out;
}
let lastWeekCount = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(now - lastWeekCount, 60000);
  lastWeekCount = now;
  if (!state.running.size) return;
  const d = days();
  const k = new Date().toISOString().slice(0, 10);
  d[k] = (d[k] || 0) + dt;
  for (const key of Object.keys(d)) if (Date.now() - new Date(key).getTime() > 30 * 86400000) delete d[key];
  localStorage.setItem(WEEK_KEY, JSON.stringify(d));
}, 15000);

/* ---------- Controller test (idea 80) ---------- */

const PAD_NAMES = ['✕ / A', '○ / B', '□ / X', '△ / Y', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right', 'PS'];
let tester = null;
export function openControllerTest() {
  if (tester) return;
  tester = document.createElement('div');
  tester.className = 'ss5-padtest';
  tester.innerHTML = `<div class="pt-box"><h2>Controller Test</h2><p class="pt-pad">Press any button on the controller.</p><div class="pt-btns">${PAD_NAMES.map((n, i) => `<span data-b="${i}">${n}</span>`).join('')}</div><div class="pt-sticks"><div class="pt-stick"><i></i></div><div class="pt-stick"><i></i></div></div><p class="pt-hint">Options (≡) or Esc to finish</p></div>`;
  document.body.append(tester);
  const els = [...tester.querySelectorAll('[data-b]')];
  const sticks = [...tester.querySelectorAll('.pt-stick i')];
  let closeHeld = false;
  const loop = () => {
    if (!tester) return;
    const pad = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
    if (pad) {
      tester.querySelector('.pt-pad').textContent = pad.id.replace(/\(.*?\)/g, '').trim() || 'Controller';
      pad.buttons.forEach((b, i) => {
        if (!els[i]) return;
        els[i].classList.toggle('on', b.pressed || b.value > 0.15);
        els[i].style.setProperty('--v', String(b.value));
      });
      [[0, 1], [2, 3]].forEach(([x, y], s) => (sticks[s].style.transform = `translate(${(pad.axes[x] || 0) * 2.2}rem, ${(pad.axes[y] || 0) * 2.2}rem)`));
      if (pad.buttons[9]?.pressed) closeHeld = true;
      else if (closeHeld) return closeControllerTest();
    }
    requestAnimationFrame(loop);
  };
  loop();
}
function closeControllerTest() {
  tester?.remove();
  tester = null;
}

/** Called first for every press: the screensaver and the controller test use them up. */
export function consumeAction(action) {
  if (endScreensaver()) return true;
  if (tester) {
    if (action === 'back' && !navigator.getGamepads?.()?.some(Boolean)) closeControllerTest();
    return true;
  }
  return false;
}
window.addEventListener('keydown', (e) => { if (tester && e.key === 'Escape') closeControllerTest(); }, true);
