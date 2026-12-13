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
