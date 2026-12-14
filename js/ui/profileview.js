// Your profile, the PS5 way: a big header (picture, name, online status), tabs
// for Overview, Games, Friends and Shared (L1 / R1 to switch), the most played
// game's artwork behind it. Edit Profile changes the name, picture and About Me
// shown in SS5 (for a Steam account, only in SS5: Steam keeps its own).
import { escapeHtml } from '../util.js';
import { icon } from '../icons.js';
import { api, state, playtimeOf, lastActive, artUrl, emit } from '../state.js';
import { mountOverlay } from './overlay.js';
import { avatarHtml } from './avatar.js';
import { achievementsFor, openAchievements } from './achievements.js';
import { optionsMenu, textDialog, confirmDialog } from './dialogs.js';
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

const fmtH = (min) => (min >= 60 ? `${Math.round(min / 60)} ${t('hours')}` : `${Math.round(min)} min`);
const pic = (g) => artUrl(g, 'grid') || artUrl(g, 'capsule') || artUrl(g, 'icon') || (g.steamAppId ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.steamAppId}/capsule_184x69.jpg` : '');
const games = () => state.games.filter((g) => !g.hidden);

/** Edit Profile: name, picture and About Me, for any profile (Steam ones too). */
export async function editProfile(p, anchor = null) {
  const steam = /^steam-\d{17}$/.test(p.id);
  const ovr = profileOverrides()[p.id] || {};
  await optionsMenu({
    title: t('Edit Profile'),
    anchor,
    items: [
      { label: 'Change Name…', icon: 'edit', hint: p.name, run: async () => {
        const name = await textDialog({ title: 'Profile Name', value: p.name, capitalize: true });
        if (!name || !name.trim()) return;
        if (steam) setOverride(p.id, { name: name.trim() });
        await updateProfile(p.id, { name: name.trim() });
      } },
      { label: 'Choose Picture…', icon: 'image', run: async () => {
        const url = await pickProfileImage(p.id);
        if (url && steam) setOverride(p.id, { image: url });
      } },
      { label: ovr.about ? 'Edit About Me' : 'Add About Me', icon: 'info', run: async () => {
        const v = await textDialog({ title: 'About Me', value: ovr.about || '', placeholder: 'A few words about you' });
        if (v != null) { setOverride(p.id, { about: v.trim().slice(0, 200) }); emit('settings', 'profileAbout'); }
      } },
      steam && (ovr.name || ovr.image) ? { label: 'Use My Steam Name and Picture', icon: 'steam', run: async () => {
        if (!(await confirmDialog({ title: 'Go back to your Steam profile?', message: 'SS5 shows your Steam name and picture again.', confirmLabel: 'Reset' }))) return;
        setOverride(p.id, { name: null, image: null });
        location.reload();
      } } : null,
    ].filter(Boolean),
  });
}

/** The profile screen. */
export function openProfile(startTab = 0) {
  const me = profiles().find((p) => p.id === activeProfileId()) || profiles()[0];
  const about = (profileOverrides()[me.id] || {}).about || '';
  const all = games();
  const byPlay = all.filter((g) => playtimeOf(g) > 0).sort((a, b) => playtimeOf(b) - playtimeOf(a));
  const recent = all.filter((g) => lastActive(g)).sort((a, b) => lastActive(b) - lastActive(a)).slice(0, 12);
  const bgGame = byPlay[0] || all[0];
  const el = document.createElement('div');
  el.className = 'pf-screen';
  let langName = navigator.language || 'en';
  try { langName = new Intl.DisplayNames(['en'], { type: 'language' }).of(navigator.language) || langName; } catch {}
  el.innerHTML = `
    <div class="pf-bg" style="${bgGame ? `background-image:url('${escapeHtml(artUrl(bgGame, 'hero') || '')}')` : ''}"></div>
    <div class="pf-head">
      <div class="pf-avwrap">${avatarHtml('pf-av', me)}<i class="pf-dot"></i></div>
      <div class="pf-names"><h1>${escapeHtml(me.name)}</h1><span><em>${escapeHtml(state.settings.profileName || me.name)}</em> &nbsp;|&nbsp; ${icon('gamepad')} ${escapeHtml(t('Online on SS5'))}</span></div>
      <div class="pf-lang">${icon('eye')} ${escapeHtml(langName)}</div>
    </div>
    <div class="pf-navrow">
      <nav class="pf-tabs">${TABS.map((x, i) => `<button class="pf-tab" data-i="${i}">${escapeHtml(t(x))}</button>`).join('')}</nav>
      <div class="pf-tools">
        <button class="pf-tool" data-tool="friends">${icon('user')}<small>${escapeHtml(t('Friends'))}</small></button>
        <button class="pf-tool" data-tool="edit">${icon('edit')}<small>${escapeHtml(t('Edit Profile'))}</small></button>
        <button class="pf-tool" data-tool="settings">${icon('sliders')}<small>${escapeHtml(t('Profile Settings'))}</small></button>
      </div>
    </div>
    <div class="pf-body"></div>
    <div class="pf-hint">${icon('psUser')}<span>${escapeHtml(t('Utilities'))}</span><kbd>L1</kbd>/<kbd>R1</kbd><span>${escapeHtml(t('Switch Tabs'))}</span></div>`;
  const body = el.querySelector('.pf-body');
  let tab = startTab;
  let items = [];
  let sel = -1; // -1 = the tab row is focused
  let tool = -1; // >= 0: one of the buttons right of the tabs
  let trophyTotals = null;
  let friends = null;

  const focus = () => {
    el.querySelectorAll('.focused').forEach((x) => x.classList.remove('focused'));
    el.querySelectorAll('.pf-tab').forEach((x, i) => x.classList.toggle('on', i === tab));
    const tgt = tool >= 0 ? el.querySelectorAll('.pf-tool')[tool] : sel < 0 ? el.querySelectorAll('.pf-tab')[tab] : items[sel];
    if (tgt) { tgt.classList.add('focused'); tgt.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }
  };

  const card = (cls, inner) => `<div class="pf-card ${cls}" tabindex="-1">${inner}</div>`;
  function render() {
    if (tab === 0) {
      const tt = trophyTotals;
      const covers = all.slice(0, 3).map((g) => `<img src="${escapeHtml(pic(g))}" alt="">`).join('');
      const fr = friends?.friends || [];
      const pts = tt ? tt.bronze * 15 + tt.silver * 30 + tt.gold * 90 + tt.platinum * 300 : 0;
      const level = Math.max(1, Math.floor(Math.sqrt(pts / 6)) + 1);
      body.innerHTML = `<div class="pf-overview">
        ${card('pf-c-trophy', `<div class="pf-tlevel"><img src="assets/trophies/level.png" alt=""><b>${tt ? level : '…'}</b></div>
          <div class="pf-grades">${['platinum', 'gold', 'silver', 'bronze'].map((k) => `<span class="pf-g"><img src="assets/trophies/${k}.png" alt="${k}">${tt ? tt[k] : '…'}</span>`).join('')}</div>
          <div class="pf-foot">${escapeHtml(t('Trophies earned'))}:<b>${tt ? tt.earned : '…'}</b></div>`)}
        ${card('pf-c-acc', `<div class="pf-acc"><svg viewBox="0 0 160 84" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"><path d="M24 26 43 37v22L24 70 5 59V37z"/><path d="M24 43c-4-5-11-1-7 5l7 7 7-7c4-6-3-10-7-5z" stroke-width="2.6"/><path d="M136 26l19 11v22l-19 11-19-11V37z"/><path d="M126 50h20M130 50c2-6 10-8 14-2M134 44l2-6" stroke-width="2.6"/><path d="M80 4l30 17v34L80 72 50 55V21z" fill="#0f1014"/><circle cx="80" cy="34" r="11"/><path d="M80 28l2 4 4 .5-3 3 .8 4-3.8-2-3.8 2 .8-4-3-3 4-.5z" fill="currentColor" stroke="none"/><path d="M73 44v14l7-5 7 5V44"/></svg></div><div class="pf-foot pf-foot-c">${escapeHtml(t('No accolades earned yet'))}</div>`)}
        ${card('pf-c-games', `<div class="pf-covers">${covers}</div><div class="pf-foot">${escapeHtml(t('Games'))}:<b>${all.length}</b></div>`)}
        ${card('pf-c-friends', `<div class="pf-faces">${fr.slice(0, 4).map((f) => (f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="">` : '<i></i>')).join('')}</div><div class="pf-foot">${escapeHtml(t('Friends'))}:<b>${friends ? fr.length : '…'}</b></div>`)}
      </div>
      <div class="pf-about-h">${escapeHtml(t('About'))}</div><div class="pf-about">${escapeHtml(about || t('Add a few words about you with Edit Profile.'))}</div>`;
      items = [...body.querySelectorAll('.pf-card')];
      items[0].onclick = () => (tab = 1, sel = -1, render());
      items[1].onclick = () => {};
      items[2].onclick = () => (tab = 1, sel = -1, render());
      items[3].onclick = () => (tab = 2, sel = -1, render());
    } else if (tab === 1) {
      body.innerHTML = `<div class="pf-list-head"><span>${escapeHtml(t('Recently played'))}</span><span>${escapeHtml(t('Trophy summary'))}</span></div><div class="pf-list">${(recent.length ? recent : all.slice(0, 12)).map((g) => `<div class="pf-row" data-id="${escapeHtml(g.id)}"><img src="${escapeHtml(pic(g))}" alt=""><div class="pf-rname"><b>${escapeHtml(g.name)}</b><small>${lastActive(g) ? `${escapeHtml(t('Played'))}: ${new Date(lastActive(g)).toLocaleDateString()}` : ''}${playtimeOf(g) ? ` &nbsp;|&nbsp; ${escapeHtml(t('Total play hours'))}: ${Math.round(playtimeOf(g) / 60)}` : ''}</small></div><div class="pf-stat"><small>${escapeHtml(t('Progress'))}</small><b class="pf-prog">—</b></div><div class="pf-stat"><small>${escapeHtml(t('Earned'))}</small><b class="pf-earn">—</b></div></div>`).join('')}</div>`;
      items = [...body.querySelectorAll('.pf-row')];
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
      const fr = friends?.friends || [];
      body.innerHTML = fr.length
        ? `<div class="pf-friends">${fr.map((f) => `<div class="pf-friend" data-id="${escapeHtml(f.id)}">${f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="">` : '<i class="pf-noface"></i>'}<em class="pf-st ${escapeHtml(f.state)}"></em><b>${escapeHtml(f.name)}</b><small>${escapeHtml(f.game ? f.game : f.state === 'offline' ? t('Offline') : t('Online'))}</small></div>`).join('')}</div>`
        : `<div class="pf-empty"><h3>${escapeHtml(friends ? t('No friends to show') : t('Loading…'))}</h3><p>${escapeHtml(friends?.error || t('Your Steam friends appear here.'))}</p></div>`;
      items = [...body.querySelectorAll('.pf-friend')];
      items.forEach((x) => (x.onclick = () => api.steamFriendOpen?.('profile', x.dataset.id)));
    } else {
      body.innerHTML = `<div class="pf-empty"><h3>${escapeHtml(t('Nothing shared yet'))}</h3><p>${escapeHtml(t('Screenshots and clips you capture appear in the Media Gallery.'))}</p><button class="pf-btn">${icon('gallery')} ${escapeHtml(t('Go to Media Gallery'))}</button></div>`;
      items = [body.querySelector('.pf-btn')];
      items[0].onclick = () => { ctl.close(); emit('open-view', { name: 'gallery' }); };
    }
    if (sel >= items.length) sel = items.length - 1;
    focus();
  }

  const cols = () => (tab === 0 ? 4 : tab === 2 ? 4 : 1);
  const ctl = mountOverlay(el, (a) => {
    if (a === 'back') { sfx.back?.(); ctl.close(); return true; }
    if (a === 'l1' || a === 'r1') { tab = (tab + (a === 'r1' ? 1 : TABS.length - 1)) % TABS.length; sel = -1; tool = -1; sfx.move?.(); render(); return true; }
    const c = cols();
    const nTools = el.querySelectorAll('.pf-tool').length;
    if (tool >= 0) {
      if (a === 'left') tool = tool ? tool - 1 : (tab = TABS.length - 1, -1);
      else if (a === 'right') tool = Math.min(nTools - 1, tool + 1);
      else if (a === 'down' && items.length) { tool = -1; sel = 0; }
      else if (a === 'confirm') { runTool(el.querySelectorAll('.pf-tool')[tool].dataset.tool); return true; }
    } else if (sel < 0) {
      if (a === 'left') tab = Math.max(0, tab - 1), render();
      else if (a === 'right') { if (tab < TABS.length - 1) { tab++; render(); } else tool = 0; }
      else if ((a === 'down' || a === 'confirm') && items.length) sel = 0;
    } else {
      if (a === 'up') sel = sel - c < 0 ? -1 : sel - c;
      else if (a === 'down') sel = Math.min(items.length - 1, sel + c);
      else if (a === 'left' && sel % c) sel -= 1;
      else if (a === 'right' && sel % c < c - 1 && sel + 1 < items.length) sel += 1;
      else if (a === 'confirm') { items[sel]?.click(); return true; }
    }
    sfx.move?.();
    focus();
    return true;
  }, { dimApp: true });
  el.querySelectorAll('.pf-tab').forEach((b) => (b.onclick = () => { tab = Number(b.dataset.i); sel = -1; render(); }));
  function runTool(k) {
    if (k === 'edit') editProfile(me, el.querySelector('[data-tool="edit"]')).then(() => { ctl.close(); openProfile(tab); });
    else if (k === 'friends') { tab = 2; tool = -1; sel = -1; render(); }
    else if (k === 'settings') { ctl.close(); emit('open-view', { name: 'settings', params: { category: 'users' } }); }
  }
  el.querySelectorAll('.pf-tool').forEach((b, i) => (b.onclick = () => { tool = i; runTool(b.dataset.tool); }));
  render();

  // Friends and trophy totals load in the background.
  api.steamFriends?.().then((f) => { friends = f || { friends: [] }; if (tab === 0 || tab === 2) render(); }).catch(() => { friends = { friends: [] }; });
  const sample = byPlay.filter((g) => g.source === 'steam').slice(0, 15);
  Promise.all(sample.map((g) => achievementsFor(g).catch(() => null))).then((list) => {
    const tt = { earned: 0, total: 0, platinum: 0, gold: 0, silver: 0, bronze: 0 };
    for (const d of list) {
      if (!d || !d.total) continue;
      tt.earned += d.unlocked; tt.total += d.total;
      if (d.unlocked === d.total) tt.platinum++;
      for (const a of d.list || []) if (a.achieved) tt[typeof a.rarity === 'number' ? (a.rarity < 10 ? 'gold' : a.rarity < 35 ? 'silver' : 'bronze') : 'bronze']++;
    }
    trophyTotals = tt;
    if (tab === 0 && !ctl.closed) render();
  });
  return ctl;
}
