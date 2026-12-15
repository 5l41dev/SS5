// More launcher extras: night light, color filters, reduce motion, high contrast,
// bedtime and daily-limit reminders, a summary when a game closes, offline and
// battery alerts, the shortcut sheet (press ?) and a small secret.
import { state, on } from './state.js';
import { toast } from './ui/toast.js';

const root = document.documentElement;
const S = () => state.settings || {};

/* ---------- Night light, color filters, reduce motion, high contrast ---------- */

const FILTERS = {
  protanopia: '0.567,0.433,0,0,0 0.558,0.442,0,0,0 0,0.242,0.758,0,0 0,0,0,1,0',
  deuteranopia: '0.625,0.375,0,0,0 0.7,0.3,0,0,0 0,0.3,0.7,0,0 0,0,0,1,0',
  tritanopia: '0.95,0.05,0,0,0 0,0.433,0.567,0,0 0,0.475,0.525,0,0 0,0,0,1,0',
};
const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
svg.setAttribute('style', 'position:absolute;width:0;height:0');
svg.innerHTML = Object.entries(FILTERS).map(([k, v]) => `<filter id="ss5-${k}"><feColorMatrix type="matrix" values="${v}"/></filter>`).join('');
document.addEventListener('DOMContentLoaded', () => document.body.append(svg));
if (document.body) document.body.append(svg);

const night = document.createElement('div');
night.className = 'ss5-night';
const addNight = () => document.body && !night.isConnected && document.body.append(night);

function nightOn() {
  const m = S().nightLight || 'off';
  if (m === 'on') return true;
  if (m !== 'auto') return false;
  const h = new Date().getHours();
  return h >= 21 || h < 7;
}

let lastLook = '';
function applyLook() {
  addNight();
  const f = S().colorFilter || 'off';
  const key = [nightOn(), f, !!S().reduceMotion, !!S().highContrast].join();
  if (key === lastLook) return;
  lastLook = key;
  night.classList.toggle('on', nightOn());
  const filter = f === 'grayscale' ? 'grayscale(1)' : FILTERS[f] ? `url(#ss5-${f})` : '';
  document.body.style.filter = [filter, S().highContrast ? 'contrast(1.25) saturate(1.1)' : ''].filter(Boolean).join(' ');
  root.classList.toggle('ss5-reduce-motion', !!S().reduceMotion);
  root.classList.toggle('ss5-high-contrast', !!S().highContrast);
}
setInterval(applyLook, 500);

/* ---------- Bedtime and daily limit ---------- */

const todayKey = () => new Date().toDateString();
let bedtimeShown = '';
let limitShown = '';
function reminders() {
  const bed = Number(S().bedtimeHour || 0);
  const now = new Date();
  if (bed && now.getHours() === bed % 24 && now.getMinutes() < 5 && bedtimeShown !== todayKey()) {
    bedtimeShown = todayKey();
    toast({ title: 'It’s getting late', body: `It’s ${bed % 24}:00. Time to wrap up soon?`, icon: 'moon', kind: 'system' });
  }
  const limit = Number(S().dailyLimitMinutes || 0);
  if (limit && limitShown !== todayKey()) {
    let rec = {};
    try { rec = JSON.parse(localStorage.getItem('ss5-playtime-today') || '{}'); } catch {}
    if (rec.day === todayKey() && rec.ms >= limit * 60000) {
      limitShown = todayKey();
      toast({ title: 'Daily play time reached', body: `You've played ${Math.floor(rec.ms / 60000)} minutes today.`, icon: 'clock', kind: 'system' });
    }
  }
}
setInterval(reminders, 30000);

/* ---------- Session summary when a game closes ---------- */

const started = {};
setInterval(() => { for (const id of state.running || []) if (!started[id]) started[id] = state.runningSince?.[id] || Date.now(); }, 2000);
on('game-exited', (e) => {
  const id = e && e.id;
  const since = started[id];
  delete started[id];
  if (!since || S().sessionSummary === false) return;
  const min = Math.round((Date.now() - since) / 60000);
  if (min < 1) return;
  const g = state.games.find((x) => x.id === id);
  toast({ title: g ? g.name : 'Game closed', body: `You played for ${min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`}.`, icon: 'clock', gameId: g ? g.id : null, kind: 'game' });
});

/* ---------- Offline / online and battery ---------- */

window.addEventListener('offline', () => toast({ title: 'No internet connection', body: 'Steam features come back when you are online.', icon: 'wifi', kind: 'system' }));
window.addEventListener('online', () => toast({ title: 'Back online', icon: 'wifi', kind: 'system' }));

let battery = null;
let lowShown = 100;
navigator.getBattery?.().then((b) => {
  battery = b;
  const check = () => {
    const pct = Math.round(b.level * 100);
    if (b.charging) { lowShown = 100; return; }
    for (const at of [20, 10]) if (pct <= at && lowShown > at) { lowShown = at; toast({ title: 'Battery low', body: `${pct}% left. Plug in your PC.`, icon: 'power', kind: 'system' }); }
  };
  b.addEventListener('levelchange', check);
  b.addEventListener('chargingchange', check);
  check();
}).catch(() => {});
/** "Battery 54%" for laptops, empty on desktops. */
export function batteryText() {
  if (!battery || (battery.level === 1 && battery.charging && battery.chargingTime === 0)) return '';
  return `<span class="ex-dim">Battery ${Math.round(battery.level * 100)}%${battery.charging ? ' ⚡' : ''}</span>`;
}

/* ---------- Shortcut sheet (press ?) ---------- */

let sheet = null;
const KEYS = [
  ['Arrows / D-pad', 'Move'], ['Enter / ✕', 'Select'], ['Esc / ○', 'Back'], ['F1 / PS', 'Control Center'],
  ['Ctrl+Alt+Home', 'Back to SS5 from a game'], ['F2 / O / Options', 'Options'], ['Q, E / L1, R1', 'Switch tabs'], ['S or /', 'Search'], ['T', 'Tools'], ['C', 'Big clock'], ['H', 'Photo mode'], ['R', 'Game roulette'], ['W', 'Year in review'], ['M', 'Mute sounds'], ['?', 'This list'],
];
export function toggleShortcuts() {
  if (sheet) { sheet.remove(); sheet = null; return; }
  sheet = document.createElement('div');
  sheet.className = 'ss5-keys';
  sheet.innerHTML = `<div class="k-box"><h2>Shortcuts</h2>${KEYS.map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('')}<p>Press any key to close</p></div>`;
  document.body.append(sheet);
}
window.addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '');
  if (sheet) { e.preventDefault(); e.stopPropagation(); toggleShortcuts(); return; }
  if (!typing && e.key === '?') { e.preventDefault(); e.stopPropagation(); toggleShortcuts(); }
}, true);

/* ---------- A secret: ↑ ↑ ↓ ↓ ← → ← → B A ---------- */

const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let pos = 0;
window.addEventListener('keydown', (e) => {
  pos = e.key === CODE[pos] || e.key.toLowerCase() === CODE[pos] ? pos + 1 : e.key === CODE[0] ? 1 : 0;
  if (pos === CODE.length) { pos = 0; confetti(); }
});
export function confetti() {
  const box = document.createElement('div');
  box.className = 'ss5-confetti';
  const colors = ['#2f7cf6', '#ef4444', '#22c55e', '#f59e0b', '#ec4899', '#fff'];
  box.innerHTML = Array.from({ length: 90 }, () => `<i style="left:${Math.random() * 100}%;background:${colors[Math.floor(Math.random() * colors.length)]};animation-delay:${Math.random() * 0.8}s;animation-duration:${2 + Math.random() * 1.5}s"></i>`).join('');
  document.body.append(box);
  toast({ title: 'Achievement unlocked', body: 'You found the secret.', icon: 'trophy', kind: 'system' });
  setTimeout(() => box.remove(), 4500);
}
