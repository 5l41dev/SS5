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
  el.innerHTML = `
    <div class="pf-bg" style="${bgGame ? `background-image:url('${escapeHtml(artUrl(bgGame, 'hero') || '')}')` : ''}"></div>
    <div class="pf-head">
      ${avatarHtml('pf-av', me)}<i class="pf-dot"></i>
      <div class="pf-names"><h1>${escapeHtml(me.name)}</h1><span>${escapeHtml(t('Online on SS5'))}${about ? ` &nbsp;|&nbsp; ${escapeHtml(about)}` : ''}</span></div>
      <div class="pf-tools"><button class="pf-tool" data-tool="edit">${icon('edit')}<small>${escapeHtml(t('Edit Profile'))}</small></button></div>
    </div>
    <nav class="pf-tabs">${TABS.map((x, i) => `<button class="pf-tab" data-i="${i}">${escapeHtml(t(x))}</button>`).join('')}</nav>
    <div class="pf-body"></div>
    <div class="pf-hint"><span>L1 / R1 ${escapeHtml(t('Switch Tabs'))}</span></div>`;
  const body = el.querySelector('.pf-body');
  let tab = startTab;
  let items = [];
  let sel = -1; // -1 = the tab row is focused
  let trophyTotals = null;
  let friends = null;

  const focus = () => {
    el.querySelectorAll('.focused').forEach((x) => x.classList.remove('focused'));
    el.querySelectorAll('.pf-tab').forEach((x, i) => x.classList.toggle('on', i === tab));
    const tgt = sel < 0 ? el.querySelectorAll('.pf-tab')[tab] : sel === items.length ? el.querySelector('.pf-tool') : items[sel];
    if (tgt) { tgt.classList.add('focused'); tgt.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }
  };

  const card = (cls, inner) => `<div class="pf-card ${cls}" tabindex="-1">${inner}</div>`;
  function render() {
    if (tab === 0) {
      const tt = trophyTotals;
      const covers = all.slice(0, 3).map((g) => `<img src="${escapeHtml(pic(g))}" alt="">`).join('');
      const fr = friends?.friends || [];
      body.innerHTML = `<div class="pf-overview">
        ${card('pf-c-trophy', `<div class="pf-tlevel">${icon('trophy')}<b>${tt ? tt.earned : '…'}</b><span class="pf-bar"><i style="width:${tt && tt.total ? Math.round((100 * tt.earned) / tt.total) : 0}%"></i></span><small>${tt && tt.total ? Math.round((100 * tt.earned) / tt.total) : 0}%</small></div>
          <div class="pf-grades">${['platinum', 'gold', 'silver', 'bronze'].map((k) => `<span class="pf-g ${k}"><i></i>${tt ? tt[k] : '…'}</span>`).join('')}</div>
          <div class="pf-foot">${escapeHtml(t('Trophies earned'))}:<b>${tt ? tt.earned : '…'}</b></div>`)}
        ${card('pf-c-most', `<div class="pf-most">${byPlay.slice(0, 3).map((g) => `<div><img src="${escapeHtml(pic(g))}" alt=""><span>${escapeHtml(g.name)}<small>${fmtH(playtimeOf(g))}</small></span></div>`).join('') || `<span class="pf-dim">${escapeHtml(t('Nothing played yet'))}</span>`}</div><div class="pf-foot">${escapeHtml(t('Most played'))}</div>`)}
        ${card('pf-c-games', `<div class="pf-covers">${covers}</div><div class="pf-foot">${escapeHtml(t('Games'))}:<b>${all.length}</b></div>`)}
        ${card('pf-c-friends', `<div class="pf-faces">${fr.slice(0, 4).map((f) => (f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="">` : '<i></i>')).join('')}</div><div class="pf-foot">${escapeHtml(t('Friends'))}:<b>${friends ? fr.length : '…'}</b></div>`)}
      </div>`;
      items = [...body.querySelectorAll('.pf-card')];
      items[0].onclick = () => (tab = 1, sel = -1, render());
      items[1].onclick = () => (tab = 1, sel = -1, render());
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
    if (a === 'l1' || a === 'r1') { tab = (tab + (a === 'r1' ? 1 : TABS.length - 1)) % TABS.length; sel = -1; sfx.move?.(); render(); return true; }
    const c = cols();
    if (sel < 0) {
      if (a === 'left' || a === 'right') { tab = (tab + (a === 'right' ? 1 : TABS.length - 1)) % TABS.length; render(); }
      else if (a === 'down' && items.length) sel = 0;
      else if (a === 'up') sel = items.length; // Edit Profile
      else if (a === 'confirm') { if (items.length) sel = 0; }
    } else if (sel === items.length) {
      if (a === 'down') sel = -1;
      else if (a === 'confirm') editProfile(me, el.querySelector('.pf-tool')).then(() => { ctl.close(); openProfile(); });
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
  el.querySelector('.pf-tool').onclick = () => editProfile(me, el.querySelector('.pf-tool')).then(() => { ctl.close(); openProfile(); });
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
