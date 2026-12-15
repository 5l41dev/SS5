// Tools and little extras: a PS5-style Tools hub (T) with clocks, timers, a
// year in review, a game roulette, small games to play with the pad, and
// photo mode; plus snow in December, New Year fireworks, a greeting and game
// of the day at start, wellness reminders, quiet hours, play-time milestones,
// a cursor that hides itself and a mute key. Set in Settings › Extras.
import { state, on, setSetting, playtimeOf, lastActive, artUrl, isInstalled } from './state.js';
import { h, escapeHtml, fmtPlaytime } from './util.js';
import { mountOverlay, topOverlay } from './ui/overlay.js';
import { toast } from './ui/toast.js';
import { icon } from './icons.js';
import { sfx } from './sound.js';
import { textDialog } from './ui/dialogs.js';

const S = () => state.settings || {};
const games = () => state.games.filter((g) => (g.category || 'game') === 'game' && !g.hidden);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const pad = (n) => String(n).padStart(2, '0');
const hm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* ---------------- A full-screen panel with a title, used by every tool ---------------- */

function panel(title, body, handle = () => false, { wide = false, onClose } = {}) {
  const el = h('div', { class: `overlay x3-panel${wide ? ' wide' : ''}` },
    h('div', { class: 'x3-head' }, h('h1', { text: title })),
    h('div', { class: 'x3-body' }, body),
    h('div', { class: 'x3-foot', html: '<span class="x3-k">○</span> Back' }));
  const o = mountOverlay(el, (a, m) => {
    if (handle(a, m) === true) return;
    if (a === 'back') { sfx.back(); o.close(); }
  }, { onClose });
  sfx.open();
  return o;
}

/** Moves focus around a grid of buttons with the arrows; ✕ clicks. */
function gridNav(items, cols, start = 0) {
  let i = start;
  const set = (n, silent) => {
    items[i]?.classList.remove('focused');
    i = n;
    items[i].classList.add('focused');
    items[i].scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    if (!silent) sfx.move();
  };
  set(i, true);
  items.forEach((el, n) => el.addEventListener('mouseenter', () => i !== n && set(n)));
  return (a) => {
    const r = Math.floor(i / cols), c = i % cols;
    let n = i;
    if (a === 'left') n = c > 0 ? i - 1 : i;
    else if (a === 'right') n = c < cols - 1 && i + 1 < items.length ? i + 1 : i;
    else if (a === 'up') n = r > 0 ? i - cols : i;
    else if (a === 'down') n = i + cols < items.length ? i + cols : i;
    else if (a === 'confirm') { sfx.select(); items[i].click(); return true; }
    else return false;
    if (n === i) sfx.bump(); else set(n);
    return true;
  };
}

/* ---------------- The Tools hub ---------------- */

const TOOLS = [
  ['Year in Review', 'trophy', 'Your 2026 in games', () => yearInReview()],
  ['Game Roulette', 'refresh', 'Spin for something to play', () => roulette()],
  ['Backlog Pick', 'library', 'A game you’ve never played', () => backlogPick()],
  ['Library Facts', 'info', 'Numbers about your games', () => libraryFacts()],
  ['Most Played', 'star', 'Your top 10, as a chart', () => mostPlayed()],
  ['Played Today', 'clock', 'Today’s play time', () => playedToday()],
  ['Big Clock', 'clock', 'The time, across the screen', () => bigClock()],
  ['World Clocks', 'globe', 'The time around the world', () => worldClocks()],
  ['Calendar', 'calendar', 'This month', () => calendar()],
  ['Countdowns', 'sparkle', 'Christmas and New Year', () => countdowns()],
  ['Stopwatch', 'clock', 'With laps', () => stopwatch()],
  ['Timer', 'bell', 'Rings when it’s done', () => timer()],
  ['Focus Timer', 'moon', '25 minutes on, 5 off', () => focusTimer()],
  ['Breathe', 'accessibility', 'One calm minute', () => breathe()],
  ['Coin Flip', 'circle', 'Heads or tails', () => coinFlip()],
  ['Dice', 'grid', 'Roll one or two', () => dice()],
  ['Random Number', 'tag', 'From 1 to 100', () => randomNumber()],
  ['Team Picker', 'friends', 'Split players into two teams', () => teamPicker()],
  ['Scoreboard', 'trophy', 'Keep score for two', () => scoreboard()],
  ['Rock Paper Scissors', 'gamepad', 'Against SS5', () => rps()],
  ['Tic-Tac-Toe', 'grid', 'Against SS5', () => ticTacToe()],
  ['Memory', 'sparkle', 'Repeat the arrows', () => memory()],
  ['Reaction Test', 'play', 'How fast are you?', () => reaction()],
  ['Quick Note', 'edit', 'A note that stays', () => quickNote()],
  ['Photo Mode', 'camera', 'Hide everything but the art', () => photoMode()],
  ['Screen Test', 'display', 'Check for dead pixels', () => screenTest()],
  ['Tip of the Day', 'info', 'Something you might not know', () => tipToast(true)],
];

export function openTools() {
  if (document.querySelector('.x3-hub')) return;
  const cards = TOOLS.map(([label, ic, desc, run]) =>
    h('button', { class: 'x3-card fx', onclick: () => run() },
      h('span', { class: 'x3-ic', html: icon(ic) }), h('b', { text: label }), h('small', { text: desc })));
  const nav = gridNav(cards, 5);
  const o = panel('Tools', h('div', { class: 'x3-grid' }, cards), (a) => nav(a), { wide: true });
  o.el.classList.add('x3-hub');
}

/* ---------------- Your library ---------------- */

function yearInReview() {
  const year = new Date().getFullYear();
  const all = games();
  const played = all.filter((g) => new Date(lastActive(g)).getFullYear() === year);
  const total = all.reduce((s, g) => s + playtimeOf(g), 0);
  const top = played.filter(playtimeOf).sort((a, b) => playtimeOf(b) - playtimeOf(a)).slice(0, 5);
  const fav = top[0];
  const never = all.filter((g) => !playtimeOf(g)).length;
  const pct = all.length ? Math.round(((all.length - never) / all.length) * 100) : 0;
  const byMonth = new Array(12).fill(0);
  played.forEach((g) => byMonth[new Date(lastActive(g)).getMonth()]++);
  const best = byMonth.indexOf(Math.max(...byMonth));
  const body = h('div', { class: 'x3-yir' },
    fav ? h('div', { class: 'x3-yir-hero', style: { backgroundImage: artUrl(fav, 'hero') ? `url("${artUrl(fav, 'hero')}")` : '' } },
      h('div', {}, h('small', { text: `Your game of ${year}` }), h('b', { text: fav.name }), h('span', { text: `${fmtPlaytime(playtimeOf(fav))} played` }))) : null,
    h('div', { class: 'x3-stats' },
      stat(played.length, `games played in ${year}`), stat(fmtPlaytime(total), 'play time, all time'),
      stat(`${pct}%`, 'of your library played'), stat(played.length ? MONTHS[best] : '–', 'your busiest month')),
    h('div', { class: 'x3-list' }, h('h3', { text: 'Your top 5' }),
      ...top.map((g, n) => h('div', { class: 'x3-row' }, h('i', { text: String(n + 1) }), h('span', { text: g.name }), h('b', { text: fmtPlaytime(playtimeOf(g)) })))));
  panel(`${year} in Review`, body, () => false, { wide: true });
}
const stat = (v, l) => h('div', { class: 'x3-stat' }, h('b', { text: String(v) }), h('span', { text: l }));

function roulette(pool = games().filter(isInstalled), title = 'Game Roulette') {
  if (!pool.length) return toast({ title: 'No games to spin', icon: 'info' });
  const art = h('div', { class: 'x3-spin-art' });
  const name = h('b', { class: 'x3-spin-name' });
  const hint = h('p', { class: 'x3-dim', text: 'Spinning…' });
  let done = false;
  const show = (g) => { art.style.backgroundImage = artUrl(g, 'capsule') || artUrl(g, 'hero') ? `url("${artUrl(g, 'capsule') || artUrl(g, 'hero')}")` : ''; name.textContent = g.name; };
  const spin = () => {
    done = false; hint.textContent = 'Spinning…';
    let delay = 50;
    const step = () => {
      show(pick(pool)); sfx.move();
      delay *= 1.12;
      if (delay < 420) setTimeout(step, delay);
      else { const g = pick(pool); show(g); sfx.notify(); done = true; hint.textContent = '✕ Spin again'; }
    };
    step();
  };
  panel(title, h('div', { class: 'x3-spin' }, art, name, hint), (a) => { if (a === 'confirm' && done) { spin(); return true; } });
  spin();
}

function backlogPick() {
  const never = games().filter((g) => isInstalled(g) && !playtimeOf(g));
  roulette(never.length ? never : games().filter(isInstalled), 'Backlog Pick');
}

function libraryFacts() {
  const all = games();
  const inst = all.filter(isInstalled);
  const pt = all.map(playtimeOf);
  const total = pt.reduce((a, b) => a + b, 0);
  const longest = all.slice().sort((a, b) => b.name.length - a.name.length)[0];
  const oldest = all.filter((g) => lastActive(g)).sort((a, b) => lastActive(a) - lastActive(b))[0];
  const letters = {};
  all.forEach((g) => { const l = (g.name[0] || '#').toUpperCase(); letters[l] = (letters[l] || 0) + 1; });
  const topLetter = Object.entries(letters).sort((a, b) => b[1] - a[1])[0];
  const facts = [
    [all.length, 'games in your library'], [inst.length, 'installed on this PC'],
    [fmtPlaytime(total), 'played in total'], [`${Math.round(total / 60 / 24)} days`, 'if you played non-stop'],
    [all.length ? fmtPlaytime(total / all.length) : '0h', 'average per game'], [all.filter((g) => playtimeOf(g) >= 6000).length, 'games over 100 hours'],
    [topLetter ? topLetter[0] : '–', 'most common first letter'], [all.filter((g) => g.favorite).length, 'favorites'],
  ];
  const body = h('div', {}, h('div', { class: 'x3-stats four' }, ...facts.map(([v, l]) => stat(v, l))),
    longest ? h('p', { class: 'x3-dim', text: `Longest name: ${longest.name}` }) : null,
    oldest ? h('p', { class: 'x3-dim', text: `Waiting longest for you: ${oldest.name}, last played ${new Date(lastActive(oldest)).toLocaleDateString()}` }) : null);
  panel('Library Facts', body, () => false, { wide: true });
}

function mostPlayed() {
  const top = games().slice().sort((a, b) => playtimeOf(b) - playtimeOf(a)).filter(playtimeOf).slice(0, 10);
  const max = playtimeOf(top[0] || {}) || 1;
  const body = h('div', { class: 'x3-bars' }, ...top.map((g) => h('div', { class: 'x3-bar' },
    h('span', { text: g.name }), h('div', {}, h('i', { style: { width: `${(playtimeOf(g) / max) * 100}%` } })), h('b', { text: fmtPlaytime(playtimeOf(g)) }))));
  panel('Most Played', top.length ? body : h('p', { class: 'x3-dim', text: 'Play something first.' }), () => false, { wide: true });
}

function playedToday() {
  let rec = {};
  try { rec = JSON.parse(localStorage.getItem('ss5-playtime-today') || '{}'); } catch {}
  const ms = rec.day === new Date().toDateString() ? rec.ms || 0 : 0;
  const recent = games().filter((g) => new Date(lastActive(g)).toDateString() === new Date().toDateString());
  panel('Played Today', h('div', { class: 'x3-center' }, h('div', { class: 'x3-huge', text: fmtPlaytime(ms / 60000) }),
    h('p', { class: 'x3-dim', text: recent.length ? `Today: ${recent.map((g) => g.name).join(', ')}` : 'No games yet today.' })));
}

/* ---------------- Time ---------------- */

function ticking(el, fn, ms = 250) {
  fn();
  const t = setInterval(fn, ms);
  return () => clearInterval(t);
}

function bigClock() {
  const time = h('div', { class: 'x3-clock' });
  const date = h('div', { class: 'x3-clock-date' });
  const stop = ticking(time, () => {
    const d = new Date();
    time.innerHTML = `${hm(d)}<small>${pad(d.getSeconds())}</small>`;
    date.textContent = `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  });
  const o = panel('', h('div', { class: 'x3-center' }, time, date), () => false, { onClose: stop });
  o.el.classList.add('x3-bare');
}

function worldClocks() {
  const zones = [['Lisbon', 'Europe/Lisbon'], ['London', 'Europe/London'], ['New York', 'America/New_York'], ['Los Angeles', 'America/Los_Angeles'], ['São Paulo', 'America/Sao_Paulo'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney'], ['Dubai', 'Asia/Dubai']];
  const cells = zones.map(([n]) => h('div', { class: 'x3-stat' }, h('b'), h('span', { text: n })));
  const stop = ticking(null, () => zones.forEach(([, z], i) => {
    try { cells[i].firstChild.textContent = new Date().toLocaleTimeString('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit' }); } catch { cells[i].firstChild.textContent = '–'; }
  }), 1000);
  panel('World Clocks', h('div', { class: 'x3-stats four' }, cells), () => false, { wide: true, onClose: stop });
}

function calendar() {
  let at = new Date(); at.setDate(1);
  const box = h('div', { class: 'x3-cal' });
  const draw = () => {
    const today = new Date();
    const first = (at.getDay() + 6) % 7;
    const days = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
    box.innerHTML = `<h2>${MONTHS[at.getMonth()]} ${at.getFullYear()}</h2><div class="x3-cal-g">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<i>${d}</i>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: days }, (_, n) => {
      const isToday = today.getFullYear() === at.getFullYear() && today.getMonth() === at.getMonth() && today.getDate() === n + 1;
      return `<span class="${isToday ? 'today' : ''}">${n + 1}</span>`;
    }).join('')}</div><p class="x3-dim">◀ ▶ Change month</p>`;
  };
  draw();
  panel('Calendar', box, (a) => {
    if (a === 'left' || a === 'right' || a === 'l1' || a === 'r1') { at.setMonth(at.getMonth() + (a === 'left' || a === 'l1' ? -1 : 1)); sfx.move(); draw(); return true; }
  });
}

function until(month, day) {
  const now = new Date();
  let t = new Date(now.getFullYear(), month, day);
  if (t < now && !(t.toDateString() === now.toDateString())) t = new Date(now.getFullYear() + 1, month, day);
  return t;
}
function countdowns() {
  const rows = [['Christmas', 11, 25], ['New Year', 0, 1], ['Halloween', 9, 31], ['Summer', 5, 21]].map(([n, m, d]) => [n, until(m, d)]);
  const cells = rows.map(([n]) => h('div', { class: 'x3-stat' }, h('b'), h('span', { text: n })));
  const stop = ticking(null, () => rows.forEach(([, t], i) => {
    const ms = t - Date.now();
    if (ms <= 0) { cells[i].firstChild.textContent = 'Today!'; return; }
    const d = Math.floor(ms / 864e5), hh = Math.floor(ms / 36e5) % 24, mm = Math.floor(ms / 6e4) % 60, ss = Math.floor(ms / 1e3) % 60;
    cells[i].firstChild.textContent = `${d}d ${pad(hh)}:${pad(mm)}:${pad(ss)}`;
  }), 1000);
  panel('Countdowns', h('div', { class: 'x3-stats four' }, cells), () => false, { wide: true, onClose: stop });
}

const fmtMs = (ms) => { const s = Math.floor(ms / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}.${pad(Math.floor((ms % 1000) / 10))}`; };

function stopwatch() {
  let start = 0, acc = 0, running = false;
  const laps = [];
  const big = h('div', { class: 'x3-huge mono' });
  const list = h('div', { class: 'x3-laps' });
  const now = () => acc + (running ? performance.now() - start : 0);
  const stop = ticking(null, () => (big.textContent = fmtMs(now())), 33);
  panel('Stopwatch', h('div', { class: 'x3-center' }, big, h('p', { class: 'x3-dim', text: '✕ Start / Stop   △ Lap   □ Reset' }), list), (a) => {
    if (a === 'confirm') { if (running) { acc = now(); running = false; } else { start = performance.now(); running = true; } sfx.select(); return true; }
    if (a === 'y' && running) { laps.unshift(now()); list.innerHTML = laps.slice(0, 6).map((l, i) => `<div>Lap ${laps.length - i}<b>${fmtMs(l)}</b></div>`).join(''); sfx.move(); return true; }
    if (a === 'x') { acc = 0; running = false; laps.length = 0; list.innerHTML = ''; sfx.back(); return true; }
  }, { onClose: stop });
}

let timerEnd = 0;
function timer() {
  const presets = [1, 3, 5, 10, 15, 30, 45, 60];
  const big = h('div', { class: 'x3-huge mono' });
  const btns = presets.map((m) => h('button', { class: 'x3-chip fx', text: `${m} min`, onclick: () => { timerEnd = Date.now() + m * 60000; sfx.select(); } }));
  const nav = gridNav(btns, 8);
  const stop = ticking(null, () => {
    const left = Math.max(0, timerEnd - Date.now());
    big.textContent = timerEnd ? fmtMs(left).slice(0, 5) : '00:00';
  }, 250);
  panel('Timer', h('div', { class: 'x3-center' }, big, h('div', { class: 'x3-chips' }, btns), h('p', { class: 'x3-dim', text: 'Keeps running when you close this. □ Cancel' })),
    (a) => { if (a === 'x') { timerEnd = 0; sfx.back(); return true; } return nav(a); }, { wide: true, onClose: stop });
}
setInterval(() => {
  if (timerEnd && Date.now() >= timerEnd) { timerEnd = 0; toast({ title: 'Time’s up', body: 'Your timer has finished.', icon: 'bell', kind: 'system' }); }
}, 1000);

const focus = { end: 0, phase: 'focus', round: 0 };
export const focusing = () => focus.end > Date.now() && focus.phase === 'focus';
function focusTimer() {
  const big = h('div', { class: 'x3-huge mono' });
  const what = h('p', { class: 'x3-dim' });
  const ring = h('div', { class: 'x3-ring' });
  const stop = ticking(null, () => {
    if (!focus.end) { big.textContent = '25:00'; what.textContent = '✕ Start focusing'; ring.style.setProperty('--p', 0); return; }
    const left = Math.max(0, focus.end - Date.now());
    const len = (focus.phase === 'focus' ? 25 : 5) * 60000;
    big.textContent = fmtMs(left).slice(0, 5);
    what.textContent = `${focus.phase === 'focus' ? 'Focus' : 'Break'} · round ${focus.round}${S().focusQuiet !== false && focus.phase === 'focus' ? ' · notifications are quiet' : ''}   □ Stop`;
    ring.style.setProperty('--p', 1 - left / len);
  }, 500);
  panel('Focus Timer', h('div', { class: 'x3-center' }, h('div', { class: 'x3-ringwrap' }, ring, big), what), (a) => {
    if (a === 'confirm' && !focus.end) { Object.assign(focus, { end: Date.now() + 25 * 60000, phase: 'focus', round: 1 }); sfx.select(); return true; }
    if (a === 'x') { focus.end = 0; sfx.back(); return true; }
  }, { onClose: stop });
}
setInterval(() => {
  if (!focus.end || Date.now() < focus.end) return;
  if (focus.phase === 'focus') { Object.assign(focus, { phase: 'break', end: Date.now() + 5 * 60000 }); toast({ title: 'Take a 5-minute break', body: `Round ${focus.round} done.`, icon: 'moon', kind: 'system' }); }
  else { Object.assign(focus, { phase: 'focus', end: Date.now() + 25 * 60000, round: focus.round + 1 }); toast({ title: 'Back to focus', body: `Round ${focus.round}.`, icon: 'clock', kind: 'system' }); }
}, 1000);

function breathe() {
  const ball = h('div', { class: 'x3-breath' });
  const word = h('p', { class: 'x3-breath-word' });
  let n = 0;
  const stop = ticking(null, () => { const ph = n++ % 3; word.textContent = ['Breathe in', 'Hold', 'Breathe out'][ph]; ball.dataset.ph = ph; }, 4000);
  panel('Breathe', h('div', { class: 'x3-center' }, ball, word), () => false, { onClose: stop });
}

/* ---------------- Fun ---------------- */

function coinFlip() {
  const coin = h('div', { class: 'x3-coin', text: '?' });
  const flip = () => { coin.classList.remove('go'); void coin.offsetWidth; coin.classList.add('go'); sfx.move(); setTimeout(() => { coin.textContent = Math.random() < 0.5 ? 'Heads' : 'Tails'; sfx.notify(); }, 900); };
  panel('Coin Flip', h('div', { class: 'x3-center' }, coin, h('p', { class: 'x3-dim', text: '✕ Flip' })), (a) => { if (a === 'confirm') { flip(); return true; } });
  flip();
}

const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
function dice() {
  let two = false;
  const box = h('div', { class: 'x3-dice' });
  const total = h('p', { class: 'x3-dim' });
  const roll = () => {
    let k = 0;
    const t = setInterval(() => {
      const r = Array.from({ length: two ? 2 : 1 }, () => 1 + Math.floor(Math.random() * 6));
      box.innerHTML = r.map((v) => `<span>${FACES[v - 1]}</span>`).join('');
      if (++k > 10) { clearInterval(t); sfx.notify(); total.textContent = `${r.reduce((a, b) => a + b, 0)}  ·  ✕ Roll  △ ${two ? 'One die' : 'Two dice'}`; } else sfx.tick?.();
    }, 70);
  };
  panel('Dice', h('div', { class: 'x3-center' }, box, total), (a) => {
    if (a === 'confirm') { roll(); return true; }
    if (a === 'y') { two = !two; roll(); return true; }
  });
  roll();
}

function randomNumber() {
  const big = h('div', { class: 'x3-huge' });
  const go = () => { big.textContent = String(1 + Math.floor(Math.random() * 100)); sfx.notify(); };
  go();
  panel('Random Number', h('div', { class: 'x3-center' }, big, h('p', { class: 'x3-dim', text: 'From 1 to 100  ·  ✕ Again' })), (a) => { if (a === 'confirm') { go(); return true; } });
}

function teamPicker() {
  let n = 4;
  const box = h('div', { class: 'x3-teams' });
  const draw = () => {
    const p = Array.from({ length: n }, (_, i) => `Player ${i + 1}`).sort(() => Math.random() - 0.5);
    const a = p.slice(0, Math.ceil(n / 2)), b = p.slice(Math.ceil(n / 2));
    box.innerHTML = `<div class="blue"><h3>Blue team</h3>${a.map((x) => `<div>${x}</div>`).join('')}</div><div class="red"><h3>Red team</h3>${b.map((x) => `<div>${x}</div>`).join('')}</div>`;
  };
  draw();
  panel('Team Picker', h('div', { class: 'x3-center' }, box, h('p', { class: 'x3-dim', text: '◀ ▶ Number of players  ·  ✕ Shuffle' })), (a) => {
    if (a === 'left' || a === 'right') { n = Math.max(2, Math.min(12, n + (a === 'left' ? -1 : 1))); sfx.move(); draw(); return true; }
    if (a === 'confirm') { sfx.select(); draw(); return true; }
  });
}

function scoreboard() {
  const sc = [0, 0];
  let side = 0;
  const box = h('div', { class: 'x3-score' });
  const draw = () => (box.innerHTML = sc.map((v, i) => `<div class="${i === side ? 'on' : ''} p${i}"><span>Player ${i + 1}</span><b>${v}</b></div>`).join(''));
  draw();
  panel('Scoreboard', h('div', { class: 'x3-center' }, box, h('p', { class: 'x3-dim', text: '◀ ▶ Pick a player  ·  ✕ +1  ·  □ −1  ·  △ Reset' })), (a) => {
    if (a === 'left' || a === 'right') side = a === 'left' ? 0 : 1;
    else if (a === 'confirm') sc[side]++;
    else if (a === 'x') sc[side] = Math.max(0, sc[side] - 1);
    else if (a === 'y') sc[0] = sc[1] = 0;
    else return;
    sfx.move(); draw(); return true;
  });
}

function rps() {
  const names = ['Rock', 'Paper', 'Scissors'];
  const emo = ['✊', '✋', '✌️'];
  const score = [0, 0];
  const btns = names.map((n, i) => h('button', { class: 'x3-chip big fx', html: `<span>${emo[i]}</span>${n}`, onclick: () => play(i) }));
  const out = h('p', { class: 'x3-rps-out', text: 'Choose' });
  const sb = h('p', { class: 'x3-dim' });
  const play = (me) => {
    const cpu = Math.floor(Math.random() * 3);
    const r = (me - cpu + 3) % 3;
    if (r === 1) score[0]++; else if (r === 2) score[1]++;
    out.textContent = `${emo[me]} vs ${emo[cpu]}  ·  ${r === 0 ? 'Draw' : r === 1 ? 'You win' : 'SS5 wins'}`;
    sb.textContent = `You ${score[0]} – ${score[1]} SS5`;
    r === 1 ? sfx.notify() : sfx.neutral?.();
  };
  const nav = gridNav(btns, 3);
  panel('Rock Paper Scissors', h('div', { class: 'x3-center' }, h('div', { class: 'x3-chips' }, btns), out, sb), nav);
}

function ticTacToe() {
  let b = Array(9).fill(''), over = false;
  const cells = b.map((_, i) => h('button', { class: 'x3-ttt-c fx', onclick: () => move(i) }));
  const msg = h('p', { class: 'x3-dim', text: 'You are ✕' });
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const win = (p) => LINES.some((l) => l.every((i) => b[i] === p));
  const draw = () => cells.forEach((c, i) => (c.textContent = b[i] === 'x' ? '✕' : b[i] === 'o' ? '○' : ''));
  const cpu = () => {
    const free = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    const tryFor = (p) => free.find((i) => { b[i] = p; const w = win(p); b[i] = ''; return w; });
    let i = tryFor('o') ?? tryFor('x') ?? (b[4] ? undefined : 4) ?? pick(free);
    b[i] = 'o';
  };
  const end = (t) => { over = true; msg.textContent = `${t}  ·  △ Play again`; sfx.notify(); };
  const move = (i) => {
    if (over || b[i]) return sfx.bump();
    b[i] = 'x';
    if (win('x')) { draw(); return end('You win!'); }
    if (b.every(Boolean)) { draw(); return end('Draw'); }
    cpu(); draw();
    if (win('o')) end('SS5 wins');
    else if (b.every(Boolean)) end('Draw');
  };
  const nav = gridNav(cells, 3, 4);
  panel('Tic-Tac-Toe', h('div', { class: 'x3-center' }, h('div', { class: 'x3-ttt' }, cells), msg), (a) => {
    if (a === 'y') { b = Array(9).fill(''); over = false; draw(); msg.textContent = 'You are ✕'; return true; }
    return nav(a);
  });
}

function memory() {
  const DIRS = ['up', 'right', 'down', 'left'];
  const ARROWS = { up: '▲', right: '▶', down: '▼', left: '◀' };
  const pads = DIRS.map((d) => h('div', { class: `x3-mem-p ${d}`, text: ARROWS[d] }));
  const msg = h('p', { class: 'x3-dim', text: 'Watch, then repeat with the arrows' });
  let seq = [], at = 0, showing = true, alive = true;
  const flash = (d) => { const p = pads[DIRS.indexOf(d)]; p.classList.add('lit'); setTimeout(() => p.classList.remove('lit'), 350); sfx.move(); };
  const next = () => {
    seq.push(pick(DIRS)); at = 0; showing = true; msg.textContent = `Level ${seq.length}`;
    seq.forEach((d, i) => setTimeout(() => alive && flash(d), 700 + i * 600));
    setTimeout(() => { showing = false; msg.textContent = `Level ${seq.length} · your turn`; }, 700 + seq.length * 600);
  };
  next();
  panel('Memory', h('div', { class: 'x3-center' }, h('div', { class: 'x3-mem' }, pads), msg), (a) => {
    if (DIRS.includes(a)) {
      if (showing) return true;
      flash(a);
      if (a !== seq[at]) { msg.textContent = `Game over at level ${seq.length}  ·  ✕ Try again`; showing = true; seq = []; sfx.bump(); return true; }
      if (++at === seq.length) { showing = true; setTimeout(next, 700); }
      return true;
    }
    if (a === 'confirm' && !seq.length) { next(); return true; }
    return a === 'confirm';
  }, { onClose: () => (alive = false) });
}

function reaction() {
  const box = h('div', { class: 'x3-react', text: 'Press ✕ to start' });
  let state2 = 'idle', t0 = 0, timer2 = 0, best = Number(localStorage.getItem('ss5-reaction-best') || 0);
  const msg = h('p', { class: 'x3-dim', text: best ? `Best: ${best} ms` : '' });
  panel('Reaction Test', h('div', { class: 'x3-center' }, box, msg), (a) => {
    if (a !== 'confirm') return;
    if (state2 === 'idle' || state2 === 'done') {
      state2 = 'wait'; box.className = 'x3-react wait'; box.textContent = 'Wait for green…';
      timer2 = setTimeout(() => { state2 = 'go'; box.className = 'x3-react go'; box.textContent = 'Now!'; t0 = performance.now(); }, 1200 + Math.random() * 2500);
    } else if (state2 === 'wait') { clearTimeout(timer2); state2 = 'done'; box.className = 'x3-react'; box.textContent = 'Too soon! ✕ Again'; sfx.bump(); }
    else if (state2 === 'go') {
      const ms = Math.round(performance.now() - t0);
      state2 = 'done'; box.className = 'x3-react'; box.textContent = `${ms} ms`;
      if (!best || ms < best) { best = ms; localStorage.setItem('ss5-reaction-best', ms); }
      msg.textContent = `Best: ${best} ms  ·  ✕ Again`; sfx.notify();
    }
    return true;
  }, { onClose: () => clearTimeout(timer2) });
}

async function quickNote() {
  const v = await textDialog({ title: 'Quick Note', value: localStorage.getItem('ss5-note') || '', okLabel: 'Save' });
  if (v == null) return;
  localStorage.setItem('ss5-note', v);
  toast({ title: 'Note saved', body: v.slice(0, 80), icon: 'edit', kind: 'system' });
}

/* ---------------- Screen ---------------- */

export function photoMode() {
  if (document.documentElement.classList.contains('x3-photo')) return;
  const tools = document.querySelector('.x3-hub');
  document.documentElement.classList.add('x3-photo');
  const el = h('div', { class: 'overlay x3-photo-hint', text: 'Photo mode · any button to come back' });
  const o = mountOverlay(el, () => o.close(), { onClose: () => document.documentElement.classList.remove('x3-photo') });
  setTimeout(() => el.classList.add('gone'), 2500);
  if (tools) tools.style.visibility = 'hidden';
  o.el.addEventListener('click', () => o.close());
  const restore = () => tools && (tools.style.visibility = '');
  const oc = o.close; o.close = (r) => { restore(); oc(r); };
}

function screenTest() {
  const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#000000', '#808080'];
  let i = 0;
  const el = h('div', { class: 'overlay x3-screen-test' });
  const paint = () => (el.style.background = colors[i]);
  paint();
  const o = mountOverlay(el, (a) => {
    if (a === 'back') return o.close();
    i = (i + 1) % colors.length; paint();
  });
  el.append(h('p', { text: 'Look for dots that stay the wrong colour. Any button: next colour · ○ Back' }));
}

/* ---------------- Snow and fireworks ---------------- */

let snow = null;
function seasonal() {
  const now = new Date();
  const want = S().seasonalEffects !== false && now.getMonth() === 11 && !document.documentElement.classList.contains('ss5-reduce-motion');
  if (want && !snow) {
    snow = h('div', { class: 'x3-snow' });
    snow.innerHTML = Array.from({ length: 60 }, () => {
      const s = 0.3 + Math.random() * 0.7;
      return `<i style="left:${Math.random() * 100}%;width:${s}rem;height:${s}rem;opacity:${0.3 + Math.random() * 0.5};animation-duration:${10 + Math.random() * 14}s,${3 + Math.random() * 4}s;animation-delay:-${Math.random() * 20}s,-${Math.random() * 4}s"></i>`;
    }).join('');
    document.body.append(snow);
  } else if (!want && snow) { snow.remove(); snow = null; }
  // New Year: fireworks at midnight.
  if (S().seasonalEffects !== false && now.getMonth() === 0 && now.getDate() === 1 && now.getHours() === 0 && now.getMinutes() < 1 && !fireworksShown) { fireworksShown = true; fireworks(true); }
}
let fireworksShown = false;
export function fireworks(newYear = false) {
  const box = h('div', { class: 'x3-fw' });
  const colors = ['#2f7cf6', '#ef4444', '#22c55e', '#f59e0b', '#ec4899', '#fff'];
  for (let k = 0; k < 8; k++) {
    const x = 10 + Math.random() * 80, y = 15 + Math.random() * 40, c = pick(colors), d = k * 0.5;
    box.innerHTML += Array.from({ length: 24 }, (_, j) => `<i style="left:${x}%;top:${y}%;background:${c};--a:${(j / 24) * 360}deg;animation-delay:${d}s"></i>`).join('');
  }
  document.body.append(box);
  if (newYear) toast({ title: 'Happy New Year!', body: `Welcome to ${new Date().getFullYear()}.`, icon: 'sparkle', kind: 'system' });
  setTimeout(() => box.remove(), 6000);
}

/* ---------------- At start: greeting, game of the day, tip ---------------- */

const TIPS = [
  'Press T anywhere for Tools: clocks, timers, games and your year in review.',
  'Press ? to see every keyboard shortcut.',
  'Press H for photo mode: everything but the art disappears.',
  'Set your status to Busy in your profile to stop friend pop-ups.',
  'Rate games and write notes from a game’s page.',
  'The Phone Companion shows your library on your phone, read-only.',
  'Settings › Accessibility has night light and colour filters.',
  'Press R for the game roulette when you can’t pick.',
];
function tipToast(force) {
  toast({ title: 'Tip', body: pick(TIPS), icon: 'info', kind: 'system', sound: !!force });
}

let greeted = false;
function greet() {
  if (greeted || !state.games.length) return;
  greeted = true;
  const hr = new Date().getHours();
  const part = hr < 5 ? 'Up late' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const name = state.settings.profileName || state.info?.user || '';
  if (S().greeting !== false) toast({ title: `${part}${name ? `, ${name}` : ''}`, body: `${DAYS[new Date().getDay()]}, ${hm()}`, icon: 'sun', kind: 'system', sound: false });
  if (S().gameOfDay !== false) {
    const pool = games().filter(isInstalled);
    if (pool.length) {
      const d = new Date(); const seed = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
      const g = pool[seed % pool.length];
      setTimeout(() => toast({ title: 'Game of the day', body: g.name, gameId: g.id, icon: 'star', kind: 'game', sound: false }), 6000);
    }
  }
  if (S().startupTips) setTimeout(() => tipToast(false), 12000);
}

/* ---------------- Reminders and milestones ---------------- */

const last = {};
function every(key, mins) {
  if (!mins) return false;
  const now = Date.now();
  if (!last[key]) { last[key] = now; return false; }
  if (now - last[key] >= mins * 60000) { last[key] = now; return true; }
  return false;
}
let chimed = '';
function reminders() {
  const s = S();
  if (every('water', Number(s.waterReminder || 0))) toast({ title: 'Drink some water', body: 'Staying hydrated keeps you sharp.', icon: 'info', kind: 'system' });
  if (every('eyes', s.eyeRest ? 20 : 0)) toast({ title: 'Rest your eyes', body: 'Look at something 6 metres away for 20 seconds.', icon: 'eye', kind: 'system' });
  if (every('stretch', s.stretchReminder ? 60 : 0)) toast({ title: 'Time to stretch', body: 'Stand up and move for a minute.', icon: 'accessibility', kind: 'system' });
  const d = new Date();
  if (s.hourlyChime && d.getMinutes() === 0 && chimed !== d.toDateString() + d.getHours()) {
    chimed = d.toDateString() + d.getHours();
    toast({ title: `It’s ${hm(d)}`, icon: 'clock', kind: 'system' });
  }
}

/** Quiet hours (Settings › Extras) or a running focus timer: pop-ups come silent. */
export function quietNow() {
  const s = S();
  if (focusing() && s.focusQuiet !== false) return true;
  const from = Number(s.quietFrom ?? -1), to = Number(s.quietTo ?? -1);
  if (from < 0 || to < 0 || from === to) return false;
  const hr = new Date().getHours();
  return from < to ? hr >= from && hr < to : hr >= from || hr < to;
}

const MILESTONES = [10, 50, 100, 250, 500, 1000];
function milestones() {
  if (S().milestones === false || !state.games.length) return;
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem('ss5-milestones') || 'null'); } catch {}
  const first = !seen;
  seen = seen || {};
  let known;
  try { known = new Set(JSON.parse(localStorage.getItem('ss5-known-games') || 'null')); } catch {}
  for (const g of games()) {
    const hrs = playtimeOf(g) / 60;
    const m = MILESTONES.filter((x) => hrs >= x).pop() || 0;
    if (!first && m > (seen[g.id] || 0)) toast({ title: `${m} hours in ${g.name}`, body: 'A new play time milestone.', icon: 'trophy', gameId: g.id, kind: 'game' });
    seen[g.id] = m;
    if (known && known.size && !known.has(g.id)) toast({ title: 'New in your library', body: g.name, icon: 'library', gameId: g.id, kind: 'library', sound: false });
  }
  localStorage.setItem('ss5-milestones', JSON.stringify(seen));
  localStorage.setItem('ss5-known-games', JSON.stringify(state.games.map((g) => g.id)));
}

/* ---------------- Cursor, keys ---------------- */

let cursorT = 0;
window.addEventListener('pointermove', () => {
  document.documentElement.classList.remove('x3-nocursor');
  clearTimeout(cursorT);
  if (S().hideCursor !== false) cursorT = setTimeout(() => document.documentElement.classList.add('x3-nocursor'), 3000);
}, { passive: true });

const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') || document.querySelector('.okb-overlay');
const HOTKEYS = { t: openTools, c: bigClock, h: photoMode, r: () => roulette(), w: yearInReview };
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || typing() || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'm') {
    const on = state.settings.uiSounds === false;
    setSetting('uiSounds', on);
    toast({ title: on ? 'Sounds on' : 'Sounds muted', icon: on ? 'volume' : 'mute', kind: 'system', sound: false });
    return;
  }
  if (!HOTKEYS[k] || S().hotkeys === false) return;
  // Only from the home screen and its menus, not over a game's own text box.
  if (document.querySelector('.boot, .welcome, .setup')?.offsetParent) return;
  e.preventDefault(); e.stopPropagation();
  HOTKEYS[k]();
}, true);

/* ---------------- Start ---------------- */

setInterval(seasonal, 5000);
setInterval(reminders, 20000);
setInterval(milestones, 60000);
on('games', () => setTimeout(greet, 4000));
setTimeout(() => { seasonal(); greet(); milestones(); }, 8000);
