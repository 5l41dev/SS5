// Your profile, the PS5 way (measured on a PS5 capture at 1080p; css/overlays.css
// .pf-*): a banner across the top fading into the page, the picture, name and
// online ID, tabs for Overview, Games, Friends and Shared (L1 / R1) with the
// Add Friend, Edit Profile and Profile Settings buttons on their right, and the
// Overview's four cards with About under them. It comes in as the trophy list
// does (the screen behind fades and shrinks, this one fades in and grows) and
// uses the PS5 focus ring (.fx, ui/focusfx.js).
//
// Edit Profile changes the name, picture, banner and About Me shown in SS5 (for
// a Steam account only in SS5: Steam keeps its own).
import { escapeHtml, bump } from '../util.js';
import { icon } from '../icons.js';
import { api, state, playtimeOf, lastActive, artUrl, emit } from '../state.js';
import { mountOverlay } from './overlay.js';
import { avatarHtml } from './avatar.js';
import { achievementsFor, openAchievements } from './achievements.js';
import { optionsMenu, textDialog, confirmDialog } from './dialogs.js';
import { renderHints } from './glyphs.js';
import { pressRing } from './focusfx.js';
import { statusMenu, statusDot, currentStatus } from './status.js';
import { profiles, activeProfileId, updateProfile, pickProfileImage } from '../profiles.js';
import { sfx } from '../sound.js';
import { t } from '../i18n.js';

const TABS = ['Overview', 'Games', 'Friends', 'Shared'];
const OVR_KEY = 'ss5-profile-overrides';

export function profileOverrides() {
  try { return JSON.parse(localStorage.getItem(OVR_KEY) || '{}'); } catch { return {}; }
}
function setOverride(id, patch) {
  const all = profileOverrides();
  all[id] = { ...(all[id] || {}), ...patch };
  for (const k of Object.keys(all[id])) if (all[id][k] == null || all[id][k] === '') delete all[id][k];
  localStorage.setItem(OVR_KEY, JSON.stringify(all));
}

const fmtH = (min) => (min >= 60 ? `${Math.round(min / 60)} ${t('hours')}` : `${Math.max(1, Math.round(min))} ${t('minutes')}`);
const pic = (g) => artUrl(g, 'grid') || artUrl(g, 'capsule') || artUrl(g, 'icon') || (g.steamAppId ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.steamAppId}/library_600x900.jpg` : '');
const games = () => state.games.filter((g) => !g.hidden);
const byPlaytime = () => games().filter((g) => playtimeOf(g) > 0).sort((a, b) => playtimeOf(b) - playtimeOf(a));

// Small icons drawn the PS5's way (thin, white).
const SVG = {
  lock: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="7" width="10" height="7.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>',
  console: '<img class="pf-console" src="assets/icons/console.png" alt="">',
  addFriend: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="10" cy="7.5" r="4.2"/><path d="M2.5 20.5c.4-4.4 3.6-7 7.5-7s5.4 1.3 6.4 3.1L15 20.5z"/><circle cx="19" cy="18.5" r="3.2"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M15.5 4.5l4 4L9 19l-5 1 1-5z"/><path d="M13.5 6.5l4 4"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M3 7h10M17 7h4M3 17h4M11 17h10"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>',
  gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="15" height="12" rx="1.5"/><path d="M6 21h15V9"/><path d="M6 14l3.5-3.5 3 3 2-2 2.5 2.5"/></svg>',
};

/* ---------- Banner ---------- */

/** The banner's picture for a profile: a game's art, a picture of yours, or the most played game's. */
export function bannerUrl(p) {
  const b = (profileOverrides()[p.id] || {}).banner;
  if (b === 'none') return '';
  if (b && b.startsWith('data:image/')) return b;
  if (b && b.startsWith('game:')) {
    const g = state.games.find((x) => x.id === b.slice(5));
    if (g) return artUrl(g, 'hero') || '';
  }
  const g = byPlaytime()[0] || games().find((x) => artUrl(x, 'hero'));
  return g ? artUrl(g, 'hero') || '' : '';
}

/** A picture from this PC, made 1920 × 1080 at most (kept on this PC with the profile). */
function pickBannerFile() {
  return new Promise((resolve) => {
    const el = document.createElement('input');
    el.type = 'file';
    el.accept = 'image/png,image/jpeg,image/webp';
    el.hidden = true;
    el.onchange = () => {
      const f = el.files && el.files[0];
      el.remove();
      if (!f) return resolve(null);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1920 / img.width, 1080 / img.height);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(null);
      img.src = URL.createObjectURL(f);
    };
    document.body.append(el);
    el.click();
  });
}

export async function bannerMenu(p, anchor = null) {
  const cur = (profileOverrides()[p.id] || {}).banner || 'auto';
  const mark = (v) => (cur === v || (v === 'game' && cur.startsWith('game:')) || (v === 'picture' && cur.startsWith('data:')) ? 'check' : 'circle');
  const c = await optionsMenu({
    title: t('Banner'),
    anchor,
    items: [
      { value: 'auto', label: 'Most Played Game', icon: mark('auto') },
      { value: 'game', label: 'Choose a Game…', icon: mark('game'), submenu: true },
      { value: 'picture', label: 'Choose a Picture…', icon: mark('picture') },
      { value: 'none', label: 'No Banner', icon: mark('none') },
    ],
  });
  if (!c) return false;
  if (c.value === 'auto' || c.value === 'none') setOverride(p.id, { banner: c.value === 'auto' ? null : 'none' });
  else if (c.value === 'picture') {
    const url = await pickBannerFile();
    if (!url) return false;
    try { setOverride(p.id, { banner: url }); } catch { return false; }
  } else {
    const list = games().filter((g) => artUrl(g, 'hero')).sort((a, b) => playtimeOf(b) - playtimeOf(a) || a.name.localeCompare(b.name)).slice(0, 80);
    const g = await optionsMenu({ title: t('Choose a Game'), anchor, items: list.map((x) => ({ value: x.id, label: x.name, icon: cur === `game:${x.id}` ? 'check' : 'gamepad' })) });
    if (!g) return false;
    setOverride(p.id, { banner: `game:${g.value}` });
  }
  emit('profile-banner', p.id);
  return true;
}

/** Edit Profile: name, picture, banner and About Me, for any profile (Steam ones too). */
export async function editProfile(p, anchor = null) {
  const steam = /^steam-\d{17}$/.test(p.id);
  const ovr = profileOverrides()[p.id] || {};
  let changed = false;
  await optionsMenu({
    title: t('Edit Profile'),
    anchor,
    items: [
      { label: 'Change Name…', icon: 'edit', hint: p.name, run: async () => {
        const name = await textDialog({ title: 'Profile Name', value: p.name, capitalize: true });
        if (!name || !name.trim()) return;
        if (steam) setOverride(p.id, { name: name.trim() });
        await updateProfile(p.id, { name: name.trim() });
        changed = true;
      } },
      { label: 'Choose Picture…', icon: 'image', run: async () => {
        const url = await pickProfileImage(p.id);
        if (url && steam) setOverride(p.id, { image: url });
        changed = changed || !!url;
      } },
      { label: 'Change Banner', icon: 'gallery', submenu: true, run: async () => { changed = (await bannerMenu(p, anchor)) || changed; } },
      { label: ovr.about ? 'Edit About Me' : 'Add About Me', icon: 'info', run: async () => {
        const v = await textDialog({ title: 'About Me', value: ovr.about || '', placeholder: 'A few words about you' });
        if (v != null) { setOverride(p.id, { about: v.trim().slice(0, 200) }); changed = true; emit('settings', 'profileAbout'); }
      } },
      steam && (ovr.name || ovr.image) ? { label: 'Use My Steam Name and Picture', icon: 'steam', run: async () => {
        if (!(await confirmDialog({ title: 'Go back to your Steam profile?', message: 'SS5 shows your Steam name and picture again.', confirmLabel: 'Reset' }))) return;
        setOverride(p.id, { name: null, image: null });
        location.reload();
      } } : null,
    ].filter(Boolean),
  });
  return changed;
}

/* ---------- The profile screen ---------- */

const me = () => profiles().find((p) => p.id === activeProfileId()) || profiles()[0];

let open = null;
export function openProfile(startTab = 0) {
  if (open && !open.closed) return open;
  const all = games();
  const byPlay = byPlaytime();
  const recent = all.filter((g) => lastActive(g)).sort((a, b) => lastActive(b) - lastActive(a)).slice(0, 15);
  let langName = navigator.language || 'en';
  try { langName = new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(navigator.language) || langName; } catch {}
  langName = langName.charAt(0).toUpperCase() + langName.slice(1);

  const el = document.createElement('div');
  el.className = 'overlay pf-screen';
  el.innerHTML = `
    <div class="pf-bg"></div>
    <div class="pf-stage">
    <div class="pf-head"></div>
    <div class="pf-lang">${SVG.lock}<span>${escapeHtml(langName)}</span></div>
    <nav class="pf-tabs">${TABS.map((x, i) => `<button class="pf-tab fx" data-i="${i}">${escapeHtml(t(x))}</button>`).join('')}</nav>
    <div class="pf-tools">
      <button class="pf-tool fx" data-tool="status">${SVG.addFriend}<small>${escapeHtml(t('Online Status'))}</small></button>
      <button class="pf-tool fx" data-tool="edit">${SVG.pencil}<small>${escapeHtml(t('Edit Profile'))}</small></button>
      <button class="pf-tool fx" data-tool="settings">${SVG.sliders}<small>${escapeHtml(t('Profile Settings'))}</small></button>
    </div>
    <div class="pf-body"><div class="pf-page"></div></div>
    </div>
    <div class="pf-hints"></div>
    <div class="pf-pop-dim"></div>`;
  const bg = el.querySelector('.pf-bg');
  const head = el.querySelector('.pf-head');
  const body = el.querySelector('.pf-body');
  const tabEls = [...el.querySelectorAll('.pf-tab')];
  const toolEls = [...el.querySelectorAll('.pf-tool')];
  renderHints(el.querySelector('.pf-hints'), [['y', 'Utilities'], [['l1', 'r1'], 'Switch Tabs']]);

  let tab = startTab;
  let zone = 'tabs'; // 'tabs' | 'tools' | 'body'
  let tool = 0;
  let sel = 0;
  let items = [];
  let trophyTotals = null;
  let aboveAbout = 0;
  let pop = null;
  let friends = null;
  let playing = null; // the game running now (the PS5 shows it under your name)
  let gameSort = 'recent';

  function paintHead() {
    const p = me();
    const about = (profileOverrides()[p.id] || {}).about || '';
    const url = bannerUrl(p);
    bg.style.backgroundImage = url ? `url("${url.replace(/"/g, '%22')}")` : '';
    bg.classList.toggle('none', !url);
    const st = currentStatus();
    head.innerHTML = `<div class="pf-avwrap fx">${avatarHtml('pf-av', p)}${statusDot(st, 'pf-dot')}</div>
      <div class="pf-names"><h1>${escapeHtml(p.name)}</h1><div class="pf-sub"><em>${escapeHtml(state.settings.profileName || p.name)}</em><span class="pf-sep"></span>${st === 'invisible' ? `<span class="pf-online">${escapeHtml(t('Appearing offline'))}</span>` : `${SVG.console}<span class="pf-online">${playing ? `${escapeHtml(t('Playing'))} <b class="pf-playing">${escapeHtml(playing.name)}</b>` : escapeHtml(t(st === 'busy' ? 'Busy' : 'Online on SS5'))}</span>`}</div></div>`;
    el.querySelector('.pf-about-text')?.replaceChildren(document.createTextNode(about || t('Add a few words about you with Edit Profile.')));
  }

  const focusEl = () => (zone === 'head' ? head.querySelector('.pf-avwrap') : zone === 'tabs' ? tabEls[tab] : zone === 'tools' ? toolEls[tool] : items[sel]);
  function focus(scroll = true) {
    el.querySelectorAll('.focused').forEach((x) => x.classList.remove('focused'));
    tabEls.forEach((x, i) => x.classList.toggle('on', i === tab));
    const f = focusEl();
    // The About box is under the fold: the whole page goes up to show it (as the PS5's does).
    el.classList.toggle('pf-down', !!f && f.classList.contains('pf-about'));
    if (!f) return;
    f.classList.add('focused');
    if (scroll && zone === 'body' && !f.classList.contains('pf-about')) {
      const page = body.getBoundingClientRect();
      const bottom = Math.min(page.bottom, innerHeight);
      const r = f.getBoundingClientRect();
      if (r.bottom > bottom - 20) body.scrollBy({ top: r.bottom - bottom + 40, behavior: 'smooth' });
      else if (r.top < page.top + 10) body.scrollBy({ top: r.top - page.top - 30, behavior: 'smooth' });
    }
  }

  const card = (cls, inner) => `<div class="pf-card fx ${cls}">${inner}</div>`;
  function overview() {
    const tt = trophyTotals;
    const pts = tt ? tt.bronze * 15 + tt.silver * 30 + tt.gold * 90 + tt.platinum * 300 : 0;
    const lv = Math.sqrt(pts / 6) + 1;
    const level = Math.floor(lv);
    const pct = Math.floor((lv - level) * 100);
    const fr = friends?.friends || [];
    const about = (profileOverrides()[me().id] || {}).about || '';
    return `<div class="pf-overview">
      ${card('pf-c-trophy', `<div class="pf-tlevel"><img src="assets/trophies/level.png" alt=""><b>${tt ? level : '–'}</b><span class="pf-lvbar"><small>${tt ? pct : 0}%</small><i><u style="width:${tt ? pct : 0}%"></u></i></span></div>
        <div class="pf-grades">${['platinum', 'gold', 'silver', 'bronze'].map((k) => `<span class="pf-g"><img src="assets/trophies/${k}.png" alt="">${tt ? tt[k] : '–'}</span>`).join('')}</div>
        <div class="pf-foot"><span>${escapeHtml(t('Trophies earned'))}:</span><b>${tt ? tt.earned : '–'}</b></div>`)}
      ${card('pf-c-most', `<div class="pf-most">${byPlay.slice(0, 3).map((g) => `<div class="pf-mrow"><img src="${escapeHtml(pic(g))}" alt=""><span><b>${escapeHtml(g.name)}</b><small>${escapeHtml(fmtH(playtimeOf(g)))}</small></span></div>`).join('') || `<span class="pf-dim">${escapeHtml(t('Nothing played yet'))}</span>`}</div><div class="pf-foot"><b>${escapeHtml(t('Most played'))}</b></div>`)}
      ${card('pf-c-games', `<div class="pf-covers">${(recent.length ? recent : all).slice(0, 3).map((g) => `<img src="${escapeHtml(pic(g))}" alt="">`).join('')}</div><div class="pf-foot"><span>${escapeHtml(t('Games'))}:</span><b>${all.length}</b></div>`)}
      ${card('pf-c-friends', `<div class="pf-faces">${fr.slice(0, 4).map((f) => (f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="">` : '<i></i>')).join('')}</div><div class="pf-foot"><span>${escapeHtml(t('Friends'))}:</span><b>${friends ? fr.length : '–'}</b></div>`)}
    </div>
    <div class="pf-about-h">${escapeHtml(t('About'))}</div><div class="pf-about fx"><span class="pf-about-text">${escapeHtml(about || t('Add a few words about you with Edit Profile.'))}</span></div>`;
  }

  function render(animate = false) {
    const page = document.createElement('div');
    page.className = 'pf-page';
    if (tab === 0) {
      page.innerHTML = overview();
      items = [...page.querySelectorAll('.pf-card'), page.querySelector('.pf-about')];
      const go = (i) => () => switchTab(i);
      [go(1), go(1), go(1), go(2), openAbout].forEach((f, i) => (items[i].onclick = f));
    } else if (tab === 1) {
      const list = gameSort === 'time' ? byPlay.filter((g) => playtimeOf(g)).slice(0, 30)
        : gameSort === 'name' ? all.filter((g) => lastActive(g) || playtimeOf(g)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 30)
        : recent.length ? recent : all.slice(0, 15);
      const sortName = { recent: 'Recently played', time: 'Play time', name: 'Alphabetical' }[gameSort];
      page.innerHTML = `<div class="pf-list-head"><span>${escapeHtml(t(sortName))}</span><span>${escapeHtml(t('Trophy summary'))}</span></div><div class="pf-list">${list.map((g) => `<div class="pf-row fx fx-in" data-id="${escapeHtml(g.id)}"><img src="${escapeHtml(pic(g))}" alt=""><div class="pf-rname"><b>${escapeHtml(g.name)}</b><small>${lastActive(g) ? `${escapeHtml(t('Played'))}: ${escapeHtml(new Date(lastActive(g)).toLocaleDateString())}` : escapeHtml(t('Not played yet'))}${playtimeOf(g) ? ` <i>|</i> ${escapeHtml(t('Total play hours'))}: ${Math.round(playtimeOf(g) / 60)}` : ''}</small></div><div class="pf-stat"><small>${escapeHtml(t('Progress'))}</small><b class="pf-prog">–</b></div><div class="pf-stat"><small>${escapeHtml(t('Earned'))}</small><b class="pf-earn">–</b></div></div>`).join('')}</div>`;
      items = [...page.querySelectorAll('.pf-row')];
      items.forEach((row) => {
        const g = state.games.find((x) => x.id === row.dataset.id);
        row.onclick = () => g && openAchievements(g);
        achievementsFor(g).then((d) => {
          if (!d || !d.total) return;
          row.querySelector('.pf-prog').textContent = `${d.percent}%`;
          row.querySelector('.pf-earn').textContent = `${d.unlocked}/${d.total}`;
        });
      });
    } else if (tab === 2) {
      const rank = (f) => (f.game ? 0 : f.state === 'offline' ? 2 : 1);
      const fr = [...(friends?.friends || [])].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
      const onl = fr.filter((f) => f.state !== 'offline').length;
      page.innerHTML = fr.length
        ? `<div class="pf-list-head"><span>${escapeHtml(t('Online'))}: ${onl} <i class="pf-dimsep">/</i> ${fr.length}</span></div><div class="pf-friends">${fr.map((f) => `<div class="pf-friend fx" data-id="${escapeHtml(f.id)}"><span class="pf-fpic">${f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="">` : '<i class="pf-noface"></i>'}<em class="pf-st ${escapeHtml(f.state)}"></em></span><b>${escapeHtml(f.name)}</b><small>${f.state === 'offline' ? '' : SVG.console}${escapeHtml(f.game ? f.game : f.state === 'offline' ? t('Offline') : t('Online on Steam'))}</small></div>`).join('')}</div>`
        : `<div class="pf-empty"><h3>${escapeHtml(friends ? t('No friends to show') : t('Loading…'))}</h3><p>${escapeHtml(friends?.error || t('Your Steam friends appear here.'))}</p></div>`;
      items = [...page.querySelectorAll('.pf-friend')];
      items.forEach((x) => (x.onclick = () => openFriendProfile(fr.find((f) => f.id === x.dataset.id))));
    } else {
      page.innerHTML = `<div class="pf-empty"><h3>${escapeHtml(t('Nothing shared yet'))}</h3><p>${escapeHtml(t('Media you’ve captured will appear here.'))}</p><button class="pf-btn fx">${SVG.gallery}<span>${escapeHtml(t('Go to Media Gallery'))}</span></button></div>`;
      items = [page.querySelector('.pf-btn')];
      items[0].onclick = () => { ctl.close(); emit('open-view', { name: 'gallery' }); };
    }
    if (animate) page.classList.add('pf-swap');
    body.replaceChildren(page);
    body.scrollTop = 0;
    if (sel >= items.length) sel = Math.max(0, items.length - 1);
    if (zone === 'body' && !items.length) zone = 'tabs';
    focus(false);
  }

  function switchTab(i) {
    if (i === tab) return;
    tab = i;
    sel = 0;
    zone = 'tabs';
    sfx.tab ? sfx.tab() : sfx.move();
    render(true);
  }

  async function runTool(k) {
    const p = me();
    if (k === 'edit') { if (await editProfile(p, toolEls[1])) { paintHead(); if (tab === 0) render(); } }
    else if (k === 'status') { if (await statusMenu(toolEls[0])) paintHead(); }
    else if (k === 'settings') { ctl.close(); emit('open-view', { name: 'settings', params: { category: 'users' } }); }
  }

  async function utilities() {
    sfx.open();
    const p = me();
    await optionsMenu({
      title: t('Utilities'),
      anchor: focusEl(),
      items: [
        tab === 1 ? { label: 'Sort By', icon: 'sliders', submenu: true, run: sortMenu } : null,
        { label: 'View Profile Picture', icon: 'user', run: openPicture },
        { label: 'Edit Profile', icon: 'edit', run: () => runTool('edit') },
        { label: 'Change Banner', icon: 'gallery', run: async () => { if (await bannerMenu(p, focusEl())) paintHead(); } },
        { label: 'Profile Settings', icon: 'settings', run: () => runTool('settings') },
      ].filter(Boolean),
    });
  }
  async function sortMenu() {
    const c = await optionsMenu({
      anchor: focusEl(),
      items: [['recent', 'Recently played'], ['time', 'Play time'], ['name', 'Alphabetical']].map(([value, label]) => ({ value, label, checked: gameSort === value })),
    });
    if (c && c.value !== gameSort) { gameSort = c.value; sel = 0; render(true); }
  }

  /* About, opened: the box grows from where it is to the middle of the screen, over the page dimmed and a little blurred. */
  /* Your picture, big (the PS5 lets you look at it): grows from the avatar, over the page dimmed. */
  function openPicture() {
    const src = head.querySelector('.pf-av');
    if (!src || pop) return;
    pop = document.createElement('div');
    pop.className = 'pf-pop-wrap';
    pop.innerHTML = `<div class="pf-pop pf-pic"><div class="pf-pic-img">${avatarHtml('pf-bigav', me())}</div><b>${escapeHtml(me().name)}</b><div class="pf-pop-hints"></div></div>`;
    pop.dataset.src = 'picture';
    const box = pop.firstChild;
    renderHints(box.querySelector('.pf-pop-hints'), [['y', 'Change'], ['back', 'Back']]);
    el.append(pop);
    flip(box, src.getBoundingClientRect());
    void box.offsetWidth;
    el.classList.add('pf-popped');
    box.classList.add('in');
    box.style.transform = '';
    sfx.open();
  }
  async function changePicture() {
    const p = me();
    const url = await pickProfileImage(p.id).catch(() => null);
    if (!url) return;
    if (/^steam-\d{17}$/.test(p.id)) setOverride(p.id, { image: url });
    closeAbout();
    paintHead();
  }

  function openAbout() {
    const src = el.querySelector('.pf-about');
    if (!src || pop) return;
    const text = (profileOverrides()[me().id] || {}).about || '';
    pop = document.createElement('div');
    pop.className = 'pf-pop-wrap';
    pop.innerHTML = `<div class="pf-pop"><div class="pf-pop-h">${escapeHtml(t('About'))}</div><div class="pf-pop-text"></div><div class="pf-pop-hints"></div></div>`;
    const box = pop.firstChild;
    box.querySelector('.pf-pop-text').textContent = text || t('Nothing here yet. Press Triangle to write a few words about you.');
    renderHints(box.querySelector('.pf-pop-hints'), [['y', 'Edit'], ['back', 'Back']]);
    el.append(pop);
    flip(box, src.getBoundingClientRect());
    void box.offsetWidth;
    el.classList.add('pf-popped');
    box.classList.add('in');
    box.style.transform = '';
    sfx.open();
  }
  /** Puts the box where `from` is (its transform), so taking the transform away grows it into place. */
  function flip(box, from) {
    const prev = box.style.transform;
    box.style.transition = 'none';
    box.style.transform = '';
    const to = box.getBoundingClientRect();
    box.style.transform = prev;
    box.style.transformOrigin = '0 0';
    box.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
    void box.offsetWidth;
    box.style.transition = '';
  }
  function closeAbout() {
    if (!pop) return;
    const w = pop;
    pop = null;
    const box = w.firstChild;
    const src = w.dataset.src === 'picture' ? head.querySelector('.pf-av') : el.querySelector('.pf-about');
    el.classList.remove('pf-popped');
    box.classList.remove('in');
    box.classList.add('out');
    if (src) {
      const from = src.getBoundingClientRect();
      const to = box.getBoundingClientRect();
      box.style.transformOrigin = '0 0';
      box.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
    }
    setTimeout(() => w.remove(), 340);
  }
  async function editAbout() {
    const p = me();
    const cur = (profileOverrides()[p.id] || {}).about || '';
    const v = await textDialog({ title: 'About Me', value: cur, placeholder: 'A few words about you' });
    if (v == null) return;
    setOverride(p.id, { about: v.trim().slice(0, 200) });
    const txt = v.trim() || t('Add a few words about you with Edit Profile.');
    el.querySelector('.pf-about-text')?.replaceChildren(document.createTextNode(txt));
    pop?.querySelector('.pf-pop-text')?.replaceChildren(document.createTextNode(v.trim() || t('Nothing here yet. Press Triangle to write a few words about you.')));
  }

  const cols = () => (tab === 0 || tab === 2 ? 4 : 1);
  const edge = (dir) => { bump(focusEl(), dir); sfx.bump(); };
  const ctl = mountOverlay(el, (a) => {
    if (pop) {
      if (a === 'back' || a === 'confirm') { sfx.back(); closeAbout(); }
      else if (a === 'y' || a === 'options') pop.dataset.src === 'picture' ? changePicture() : editAbout();
      return true;
    }
    if (a === 'back') { sfx.back(); ctl.close(); return true; }
    if (a === 'l1' || a === 'r1') { switchTab((tab + (a === 'r1' ? 1 : TABS.length - 1)) % TABS.length); return true; }
    if (a === 'y' || a === 'options') { utilities(); return true; }
    const before = focusEl();
    if (zone === 'tabs') {
      if (a === 'left') tab > 0 ? switchTab(tab - 1) : edge('left');
      else if (a === 'right') { if (tab < TABS.length - 1) switchTab(tab + 1); else { zone = 'tools'; tool = 0; } }
      else if (a === 'down' || a === 'confirm') { if (items.length) { zone = 'body'; sel = 0; } else edge('down'); }
      else if (a === 'up') zone = 'head';
    } else if (zone === 'head') {
      if (a === 'down') zone = 'tabs';
      else if (a === 'confirm') { pressRing(); sfx.select(); setTimeout(openPicture, 120); return true; }
      else edge(a === 'left' || a === 'right' || a === 'up' ? a : 'up');
    } else if (zone === 'tools') {
      if (a === 'left') { if (tool) tool--; else zone = 'tabs'; }
      else if (a === 'right') tool < toolEls.length - 1 ? tool++ : edge('right');
      else if (a === 'down') { if (items.length) { zone = 'body'; sel = Math.min(items.length - 1, cols() - 1); } else edge('down'); }
      else if (a === 'up') edge('up');
      else if (a === 'confirm') { pressRing(); sfx.select(); runTool(toolEls[tool].dataset.tool); return true; }
    } else {
      const c = cols();
      const onAbout = tab === 0 && items[sel]?.classList.contains('pf-about');
      if (onAbout && a === 'up') sel = aboveAbout;
      else if (onAbout && a === 'down') edge('down');
      else if (tab === 0 && a === 'down' && sel < 4) { aboveAbout = sel; sel = 4; }
      else if (a === 'up') { if (sel - c < 0) zone = 'tabs'; else sel -= c; }
      else if (a === 'down') sel + c < items.length ? (sel += c) : (Math.floor(sel / c) < Math.floor((items.length - 1) / c) ? (sel = items.length - 1) : edge('down'));
      else if (a === 'left') sel % c ? sel-- : edge('left');
      else if (a === 'right') sel % c < c - 1 && sel + 1 < items.length ? sel++ : edge('right');
      else if (a === 'confirm') { pressRing(); sfx.select(); const it = items[sel]; setTimeout(() => it?.click(), 120); return true; }
    }
    if (focusEl() !== before) { sfx.move(); focus(); }
    return true;
  }, {
    closeDelay: 340,
    onClose: () => {
      document.body.classList.remove('pf-open');
      document.body.classList.add('pf-back');
      setTimeout(() => { if (!document.body.classList.contains('pf-open')) document.body.classList.remove('pf-back'); }, 460);
    },
  });
  open = ctl;
  document.body.classList.remove('pf-back');
  document.body.classList.add('pf-open');
  tabEls.forEach((b, i) => (b.onclick = () => { zone = 'tabs'; switchTab(i); focus(); }));
  toolEls.forEach((b, i) => (b.onclick = () => { zone = 'tools'; tool = i; focus(); runTool(b.dataset.tool); }));
  sfx.open();
  paintHead();
  render();
  head.addEventListener('click', (e) => { if (e.target.closest('.pf-avwrap')) openPicture(); });
  // What's running now, as the PS5 shows under your name.
  const watchPlaying = async () => {
    const run = (await api.gamesRunning?.().catch(() => [])) || [];
    const g = run[0] && state.games.find((x) => x.id === run[0].id);
    if ((g?.id || null) !== (playing?.id || null)) { playing = g || null; paintHead(); }
  };
  watchPlaying();
  const playTimer = setInterval(() => (ctl.closed ? clearInterval(playTimer) : watchPlaying()), 4000);
  el.querySelector('.pf-page')?.classList.add('pf-enter');

  // Friends and trophy totals load in the background.
  api.steamFriends?.().then((f) => { friends = f || { friends: [] }; if (!ctl.closed && (tab === 0 || tab === 2)) render(); }).catch(() => { friends = { friends: [] }; });
  const sample = byPlay.filter((g) => g.source === 'steam').slice(0, 15);
  Promise.all(sample.map((g) => achievementsFor(g).catch(() => null))).then((list) => {
    const tt = { earned: 0, total: 0, platinum: 0, gold: 0, silver: 0, bronze: 0 };
    for (const d of list) {
      if (!d || !d.total) continue;
      tt.earned += d.unlocked;
      tt.total += d.total;
      if (d.unlocked === d.total) tt.platinum++;
      for (const a of d.list || []) if (a.achieved) tt[typeof a.rarity === 'number' ? (a.rarity < 10 ? 'gold' : a.rarity < 35 ? 'silver' : 'bronze') : 'bronze']++;
    }
    trophyTotals = tt;
    if (!ctl.closed && tab === 0) render();
  });
  return ctl;
}

/* ---------- A friend's profile (their public Steam profile, PS5 layout) ---------- */

const art = (appid, kind) => `/api/steam/art/${appid}/${kind}`;
const SVG_CHAT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5C3 4.1 4.1 3 5.5 3h9C15.9 3 17 4.1 17 5.5v6c0 1.4-1.1 2.5-2.5 2.5H9l-4 3.5V14h0c-1.1-.2-2-1.2-2-2.5z"/><path d="M19 8.5c1.1.2 2 1.2 2 2.5v5c0 1.3-.9 2.3-2 2.5v3l-3.6-3H11c-1 0-1.9-.6-2.3-1.5H15c2.2 0 4-1.8 4-4z" opacity=".75"/></svg>';
const SVG_STEAM = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-9.96 9.1l5.36 2.2a2.8 2.8 0 0 1 1.6-.5h.15l2.4-3.47V9.3a3.8 3.8 0 1 1 3.8 3.8h-.09l-3.4 2.44v.13a2.85 2.85 0 0 1-5.65.53L2.4 14.9A10 10 0 1 0 12 2zm-4.3 15.2-1.23-.5a2.13 2.13 0 1 0 1.15-2.9l1.27.52a1.57 1.57 0 1 1-1.2 2.9zm9.5-7.9a2.53 2.53 0 1 0-2.53 2.53 2.53 2.53 0 0 0 2.53-2.53zm-4.42 0a1.9 1.9 0 1 1 1.9 1.9 1.9 1.9 0 0 1-1.9-1.9z"/></svg>';

let friendOpen = null;
/** Opens a Steam friend's profile, laid out as the PS5 shows another player's. `f`: { id, name, avatar, state, game }. */
export async function openFriendProfile(f) {
  if (!f || !/^\d{17}$/.test(String(f.id))) return null;
  if (friendOpen && !friendOpen.closed) return friendOpen;
  let p = { ...f, mostPlayed: [] };
  const el = document.createElement('div');
  el.className = 'overlay pf-screen pf-friendview';
  el.innerHTML = `
    <div class="pf-bg none"></div>
    <div class="pf-stage">
    <div class="pf-head"></div>
    <nav class="pf-tabs"><button class="pf-tab fx on" data-i="0">${escapeHtml(t('Overview'))}</button><button class="pf-tab fx" data-i="1">${escapeHtml(t('Games'))}</button></nav>
    <div class="pf-tools">
      <button class="pf-tool fx" data-tool="message">${SVG_CHAT}<small>${escapeHtml(t('Send Message'))}</small></button>
      <button class="pf-tool fx" data-tool="steam">${SVG_STEAM}<small>${escapeHtml(t('View on Steam'))}</small></button>
    </div>
    <div class="pf-body"><div class="pf-page"></div></div>
    </div>
    <div class="pf-hints"></div>`;
  const bg = el.querySelector('.pf-bg');
  const head = el.querySelector('.pf-head');
  const body = el.querySelector('.pf-body');
  const tabEls = [...el.querySelectorAll('.pf-tab')];
  const toolEls = [...el.querySelectorAll('.pf-tool')];
  renderHints(el.querySelector('.pf-hints'), [[['l1', 'r1'], 'Switch Tabs'], ['back', 'Back']]);
  let tab = 0, zone = 'tabs', tool = 0, sel = 0, items = [], loading = true, failed = '';

  const statusLine = () => (p.game ? `${t('Playing')} <b class="pf-playing">${escapeHtml(p.game)}</b>` : escapeHtml(p.state === 'offline' ? (p.stateMessage && !/^offline$/i.test(p.stateMessage) ? p.stateMessage : t('Offline')) : t('Online on Steam')));
  function paintHead() {
    const banner = p.gameId || p.mostPlayed[0]?.appid;
    if (banner) { bg.style.backgroundImage = `url("${art(banner, 'hero')}")`; bg.classList.remove('none'); }
    const st = p.game || p.state !== 'offline' ? 'online' : 'invisible';
    head.innerHTML = `<div class="pf-avwrap"><span class="avatar pf-av">${p.avatar ? `<img class="av-img" src="${escapeHtml(p.avatar)}" alt="">` : `<span class="av-initial">${escapeHtml((p.name || '?')[0].toUpperCase())}</span>`}</span>${p.state === 'offline' && !p.game ? '' : statusDot(st, 'pf-dot')}</div>
      <div class="pf-names"><h1>${escapeHtml(p.name || '')}</h1><div class="pf-sub">${p.realname ? `<em>${escapeHtml(p.realname)}</em><span class="pf-sep"></span>` : ''}${p.state === 'offline' && !p.game ? '' : SVG.console}<span class="pf-online">${statusLine()}</span></div></div>`;
  }
  const card = (cls, inner) => `<div class="pf-card fx ${cls}">${inner}</div>`;
  function render(animate = false) {
    const page = document.createElement('div');
    page.className = 'pf-page';
    const mp = p.mostPlayed || [];
    const cover = (g) => art(g.appid, 'capsule');
    if (tab === 0) {
      const hours = mp.reduce((n, g) => n + g.hours, 0);
      page.innerHTML = `<div class="pf-overview">
        ${card('pf-c-status', `<div class="pf-fstate">${p.game && p.gameId ? `<img src="${escapeHtml(cover({ appid: p.gameId }))}" alt="">` : `<span class="pf-bigdot ${p.state === 'offline' && !p.game ? 'off' : ''}"></span>`}<b>${statusLine()}</b></div><div class="pf-foot"><b>${escapeHtml(t('Status'))}</b></div>`)}
        ${card('pf-c-most', `<div class="pf-most">${mp.slice(0, 3).map((g) => `<div class="pf-mrow"><img src="${escapeHtml(g.appid ? cover(g) : g.logo)}" alt=""><span><b>${escapeHtml(g.name)}</b><small>${escapeHtml(t('{n} hours', { n: Math.round(g.hours * 10) / 10 }))}</small></span></div>`).join('') || `<span class="pf-dim">${escapeHtml(loading ? t('Loading…') : p.priv ? t('This profile is private') : t('Nothing played recently'))}</span>`}</div><div class="pf-foot"><b>${escapeHtml(t('Most played'))}</b></div>`)}
        ${card('pf-c-games', `<div class="pf-covers">${mp.filter((g) => g.appid).slice(0, 3).map((g) => `<img src="${escapeHtml(cover(g))}" alt="">`).join('')}</div><div class="pf-foot"><span>${escapeHtml(t('Hours played'))}:</span><b>${loading ? '–' : Math.round(hours * 10) / 10}</b></div>`)}
        ${card('pf-c-since', `<div class="pf-since">${SVG_STEAM}${p.location ? `<small>${escapeHtml(p.location)}</small>` : ''}</div><div class="pf-foot"><span>${escapeHtml(t('Member since'))}:</span><b>${escapeHtml(p.memberSince || '–')}</b></div>`)}
      </div>
      <div class="pf-about-h">${escapeHtml(t('About'))}</div><div class="pf-about"><span class="pf-about-text">${escapeHtml(failed || p.summary || p.headline || (loading ? t('Loading…') : t('No about yet.')))}</span></div>`;
      items = [...page.querySelectorAll('.pf-card')];
      items.forEach((c) => (c.onclick = () => switchTab(1)));
    } else {
      page.innerHTML = `<div class="pf-list-head"><span>${escapeHtml(t('Most played'))}</span></div><div class="pf-list">${mp.map((g) => `<div class="pf-row fx fx-in"><img src="${escapeHtml(g.appid ? cover(g) : g.logo)}" alt=""><div class="pf-rname"><b>${escapeHtml(g.name)}</b><small>${escapeHtml(t('Total play hours'))}: ${Math.round(g.hours * 10) / 10}</small></div></div>`).join('') || `<div class="pf-empty"><h3>${escapeHtml(p.priv ? t('This profile is private') : t('No games to show'))}</h3></div>`}</div>`;
      items = [...page.querySelectorAll('.pf-row')];
    }
    if (animate) page.classList.add('pf-swap');
    body.replaceChildren(page);
    if (sel >= items.length) sel = Math.max(0, items.length - 1);
    if (zone === 'body' && !items.length) zone = 'tabs';
    focus();
  }
  const focusEl = () => (zone === 'tabs' ? tabEls[tab] : zone === 'tools' ? toolEls[tool] : items[sel]);
  function focus() {
    el.querySelectorAll('.focused').forEach((x) => x.classList.remove('focused'));
    tabEls.forEach((x, i) => x.classList.toggle('on', i === tab));
    focusEl()?.classList.add('focused');
  }
  function switchTab(i) { if (i === tab) return; tab = i; sel = 0; zone = 'tabs'; sfx.move(); render(true); }
  function runTool(k) { api.steamFriendsOpen?.(k === 'message' ? 'message' : 'profile', p.id); }
  const edge = (dir) => { bump(focusEl(), dir); sfx.bump(); };
  const cols = () => (tab === 0 ? 4 : 1);
  const ctl = mountOverlay(el, (a) => {
    if (a === 'back') { sfx.back(); ctl.close(); return true; }
    if (a === 'l1' || a === 'r1') { switchTab(tab ? 0 : 1); return true; }
    const before = focusEl();
    if (zone === 'tabs') {
      if (a === 'left') tab ? switchTab(0) : edge('left');
      else if (a === 'right') { if (!tab) switchTab(1); else { zone = 'tools'; tool = 0; } }
      else if (a === 'down' || a === 'confirm') items.length ? ((zone = 'body'), (sel = 0)) : edge('down');
      else edge('up');
    } else if (zone === 'tools') {
      if (a === 'left') tool ? tool-- : (zone = 'tabs');
      else if (a === 'right') tool < toolEls.length - 1 ? tool++ : edge('right');
      else if (a === 'down') items.length ? ((zone = 'body'), (sel = Math.min(items.length - 1, cols() - 1))) : edge('down');
      else if (a === 'confirm') { pressRing(); sfx.select(); runTool(toolEls[tool].dataset.tool); return true; }
      else edge('up');
    } else {
      const c = cols();
      if (a === 'up') sel - c < 0 ? (zone = 'tabs') : (sel -= c);
      else if (a === 'down') sel + c < items.length ? (sel += c) : edge('down');
      else if (a === 'left') sel % c ? sel-- : edge('left');
      else if (a === 'right') sel % c < c - 1 && sel + 1 < items.length ? sel++ : edge('right');
      else if (a === 'confirm') { pressRing(); sfx.select(); const it = items[sel]; setTimeout(() => it?.click(), 120); return true; }
    }
    if (focusEl() !== before) { sfx.move(); focus(); }
    return true;
  }, {
    closeDelay: 340,
    onClose: () => {
      document.body.classList.remove('pf-open');
      document.body.classList.add('pf-back');
      setTimeout(() => { if (!document.body.classList.contains('pf-open')) document.body.classList.remove('pf-back'); }, 460);
    },
  });
  friendOpen = ctl;
  document.body.classList.remove('pf-back');
  document.body.classList.add('pf-open');
  tabEls.forEach((b, i) => (b.onclick = () => { zone = 'tabs'; switchTab(i); focus(); }));
  toolEls.forEach((b, i) => (b.onclick = () => { zone = 'tools'; tool = i; focus(); runTool(b.dataset.tool); }));
  sfx.open();
  paintHead();
  render();
  el.querySelector('.pf-page')?.classList.add('pf-enter');
  try {
    const r = await fetch(`/api/steam/profile/${p.id}`);
    const d = await r.json();
    if (!r.ok) failed = t(d.error || 'This profile is private.');
    else p = { ...p, ...d, avatar: d.avatar || p.avatar, name: d.name || p.name };
  } catch { failed = t('Steam did not answer. Try again in a moment.'); }
  loading = false;
  if (!ctl.closed) { paintHead(); render(); }
  return ctl;
}
