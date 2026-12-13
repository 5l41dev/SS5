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
