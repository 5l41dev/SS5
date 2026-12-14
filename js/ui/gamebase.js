// The Game Base, full screen: what the PS5 opens from the Game Base card's
// "view all" button. Tabs Parties, Friends, Friend Requests and Search, Create
// Party and settings at the right, and your friends as a grid of cards. Laid
// out from a PS5 capture (1920 x 1080: 1rem = 10px).

import { escapeHtml, bump } from '../util.js';
import { icon } from '../icons.js';
import { emit } from '../state.js';
import { mountOverlay } from './overlay.js';
import { optionsMenu, textDialog } from './dialogs.js';
import { renderHints, glyph } from './glyphs.js';
import { pressRing } from './focusfx.js';
import { steam, loadFriends, friendsList, onlineCount, openFriend } from '../steamfriends.js';
import { sfx } from '../sound.js';
import { t } from '../i18n.js';

const TABS = ['Parties', 'Friends', 'Friend Requests', 'Search'];
const CONSOLE = '<img class="gbx-console" src="assets/icons/console.png" alt="">';
const SORT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v15M2.5 15.5 6 19l3.5-3.5M12 6h9M12 11h7M12 16h5"/></svg>';

let open = null;
export function openGameBase(startTab = 1) {
  if (open && !open.closed) return open;
  let tab = startTab;
  let zone = 'grid'; // 'tabs' | 'tools' | 'sort' | 'grid'
  let tool = 0;
  let sel = 0;
  let items = [];
  let sort = 'online';
  let query = '';

  const el = document.createElement('div');
  el.className = 'overlay gbx-screen';
  el.innerHTML = `
    <div class="gbx-stage">
      <h1 class="gbx-title">${escapeHtml(t('Game Base'))}</h1>
      <nav class="gbx-tabs">${TABS.map((x, i) => `<button class="gbx-tab fx" data-i="${i}">${escapeHtml(t(x))}<sup class="gbx-badge"></sup></button>`).join('')}</nav>
      <div class="gbx-tools">
        <button class="gbx-create fx">${escapeHtml(t('Create Party'))}<i class="gbx-tri">${glyph('y')}</i></button>
        <button class="gbx-set fx">${icon('sliders')}</button>
      </div>
      <button class="gbx-sort fx">${SORT_ICON}</button>
      <div class="gbx-head"><span class="gbx-count"></span><span class="gbx-sortby"></span></div>
      <div class="gbx-body"></div>
    </div>
    <div class="gbx-hints"></div>`;
  const tabEls = [...el.querySelectorAll('.gbx-tab')];
  const toolEls = [el.querySelector('.gbx-create'), el.querySelector('.gbx-set')];
  const sortEl = el.querySelector('.gbx-sort');
  const body = el.querySelector('.gbx-body');
  renderHints(el.querySelector('.gbx-hints'), [[['l1', 'r1'], 'Switch Tabs']]);

  const sorted = () => {
    const q = query.toLowerCase();
    const list = friendsList().filter((f) => !q || f.name.toLowerCase().includes(q));
    const rank = (f) => (f.game ? 0 : f.state === 'offline' ? 2 : 1);
    return list.sort((a, b) => (sort === 'online' ? rank(a) - rank(b) : 0) || a.name.localeCompare(b.name));
  };

  function badges() {
    const n = onlineCount();
    tabEls[1].querySelector('.gbx-badge').innerHTML = n ? `<i class="gbx-dot"></i>${n > 99 ? '99+' : n}` : '';
  }

  function card(f) {
    const off = f.state === 'offline' && !f.game;
    const sub = f.game ? `${CONSOLE}<span>${escapeHtml(f.game)}</span>` : off ? `<span>${escapeHtml(t('Offline'))}</span>` : `${CONSOLE}<span>${escapeHtml(t('Online'))}</span>`;
    return `<div class="gbx-card fx" data-id="${escapeHtml(f.id)}"><span class="gbx-pic">${f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="">` : '<i class="gbx-noface"></i>'}${off ? '' : '<em class="gbx-st"></em>'}</span><b>${escapeHtml(f.name)}</b><small>${sub}</small></div>`;
  }

  function render(animate = false) {
    const head = el.querySelector('.gbx-head');
    el.classList.toggle('gbx-friends', tab === 1 || tab === 3);
    tabEls.forEach((x, i) => x.classList.toggle('on', i === tab));
    badges();
    const st = steam.state;
    if (tab === 1 || tab === 3) {
      const list = sorted();
      head.querySelector('.gbx-count').textContent = tab === 3 ? (query ? t('Results for “{q}”: {n}', { q: query, n: list.length }) : t('Search for players by name')) : `${t('All friends')}: ${list.length}`;
      head.querySelector('.gbx-sortby').textContent = tab === 1 ? `${t('Sort by')}: ${t(sort === 'online' ? 'Online - Offline' : 'Alphabetical')}` : '';
      if (tab === 3 && !query) {
        body.innerHTML = `<div class="gbx-empty"><button class="gbx-btn fx">${icon('search')}<span>${escapeHtml(t('Search for Players'))}</span></button></div>`;
        items = [body.querySelector('.gbx-btn')];
        items[0].onclick = search;
      } else if (!list.length) {
        body.innerHTML = `<div class="gbx-empty"><h3>${escapeHtml(!st ? t('Loading…') : st.error || t('No friends to show'))}</h3></div>`;
        items = [];
      } else {
        body.innerHTML = `<div class="gbx-grid">${list.map(card).join('')}</div>`;
        items = [...body.querySelectorAll('.gbx-card')];
        items.forEach((c) => (c.onclick = () => friendMenu(friendsList().find((f) => f.id === c.dataset.id), c)));
      }
    } else {
      head.querySelector('.gbx-count').textContent = '';
      head.querySelector('.gbx-sortby').textContent = '';
      const [title, text, btn] = tab === 0
        ? ['No parties', 'Start a voice chat with your friends from Create Party.', 'Create Party']
        : ['No friend requests', 'Steam keeps your friend requests. Open Steam Friends to answer them.', 'Open Steam Friends'];
      body.innerHTML = `<div class="gbx-empty"><h3>${escapeHtml(t(title))}</h3><p>${escapeHtml(t(text))}</p><button class="gbx-btn fx"><span>${escapeHtml(t(btn))}</span></button></div>`;
      items = [body.querySelector('.gbx-btn')];
      items[0].onclick = () => (tab === 0 ? createParty() : openFriend('friends'));
    }
    if (animate) body.firstElementChild?.classList.add('gbx-swap');
    if (sel >= items.length) sel = Math.max(0, items.length - 1);
    if (zone === 'grid' && !items.length) zone = 'tabs';
    focus();
  }

  const focusEl = () => (zone === 'tabs' ? tabEls[tab] : zone === 'tools' ? toolEls[tool] : zone === 'sort' ? sortEl : items[sel]);
  function focus() {
    el.querySelectorAll('.focused').forEach((x) => x.classList.remove('focused'));
    const f = focusEl();
    if (!f) return;
    f.classList.add('focused');
    if (zone === 'grid') {
      const b = body.getBoundingClientRect();
      const r = f.getBoundingClientRect();
      if (r.bottom > b.bottom - 10) body.scrollBy({ top: r.bottom - b.bottom + 30, behavior: 'smooth' });
      else if (r.top < b.top + 10) body.scrollBy({ top: r.top - b.top - 30, behavior: 'smooth' });
    }
  }

  function switchTab(i) {
    if (i === tab) return;
    tab = i;
    sel = 0;
    sfx.move();
    render(true);
  }

  async function search() {
    const v = await textDialog({ title: 'Search for Players', value: query, placeholder: 'Name' });
    if (v === null) return;
    query = v.trim();
    tab = 3;
    zone = 'grid';
    sel = 0;
    render(true);
  }

  function createParty() {
    ctl.close();
    emit('open-quick', { id: 'party', tab: 'party' });
  }

  async function sortMenu() {
    const c = await optionsMenu({ anchor: sortEl, items: [['online', 'Online - Offline'], ['name', 'Alphabetical']].map(([value, label]) => ({ value, label, checked: sort === value })) });
    if (c && c.value !== sort) { sort = c.value; tab = 1; sel = 0; render(true); }
  }

  async function friendMenu(f, anchor) {
    if (!f) return;
    const items = [{ id: 'profile', label: 'View Profile', icon: 'user' }, { id: 'message', label: 'Send Message', icon: 'chat' }];
    if (f.game && f.lobby) items.push({ id: 'join', label: t('Join {game}', { game: f.game }), icon: 'gamepad' });
    const c = await optionsMenu({ title: f.name, anchor, items });
    if (!c) return;
    if (c.id === 'profile') import('./profileview.js').then((m) => m.openFriendProfile(f));
    else openFriend(c.id, f.id);
  }

  const cols = 4;
  const edge = (dir) => { bump(focusEl(), dir); sfx.bump(); };
  const ctl = mountOverlay(el, (a) => {
    if (a === 'back') { sfx.back(); ctl.close(); return true; }
    if (a === 'l1' || a === 'r1') { switchTab((tab + (a === 'r1' ? 1 : TABS.length - 1)) % TABS.length); return true; }
    if (a === 'y') { pressRing(); sfx.select(); createParty(); return true; }
    if (a === 'options') { sortMenu(); return true; }
    const before = focusEl();
    if (zone === 'tabs') {
      if (a === 'left') tab ? switchTab(tab - 1) : edge('left');
      else if (a === 'right') tab < TABS.length - 1 ? switchTab(tab + 1) : ((zone = 'tools'), (tool = 0));
      else if (a === 'down' || a === 'confirm') items.length ? ((zone = 'grid'), (sel = 0)) : edge('down');
      else edge('up');
    } else if (zone === 'tools') {
      if (a === 'left') tool ? tool-- : (zone = 'tabs');
      else if (a === 'right') tool < 1 ? tool++ : edge('right');
      else if (a === 'down') items.length ? ((zone = 'grid'), (sel = Math.min(items.length - 1, cols - 1))) : edge('down');
      else if (a === 'confirm') { pressRing(); sfx.select(); tool ? (ctl.close(), emit('open-view', { name: 'settings', params: { category: 'users', section: 'Steam Friends' } })) : createParty(); return true; }
      else edge('up');
    } else if (zone === 'sort') {
      if (a === 'right' || a === 'down') items.length ? ((zone = 'grid'), (sel = 0)) : edge(a);
      else if (a === 'up') zone = 'tabs';
      else if (a === 'confirm') { pressRing(); sfx.select(); sortMenu(); return true; }
      else edge(a);
    } else {
      const c = el.classList.contains('gbx-friends') && items[0]?.classList.contains('gbx-card') ? cols : 1;
      if (a === 'up') sel - c < 0 ? (zone = 'tabs') : (sel -= c);
      else if (a === 'down') sel + c < items.length ? (sel += c) : edge('down');
      else if (a === 'left') sel % c ? sel-- : tab === 1 ? (zone = 'sort') : edge('left');
      else if (a === 'right') sel % c < c - 1 && sel + 1 < items.length ? sel++ : edge('right');
      else if (a === 'confirm') { pressRing(); sfx.select(); const it = items[sel]; setTimeout(() => it?.click(), 120); return true; }
    }
    if (focusEl() !== before) { sfx.move(); focus(); }
    return true;
  }, { closeDelay: 340 });
  open = ctl;
  tabEls.forEach((b, i) => (b.onclick = () => { zone = 'tabs'; switchTab(i); focus(); }));
  toolEls[0].onclick = createParty;
  toolEls[1].onclick = () => { ctl.close(); emit('open-view', { name: 'settings', params: { category: 'users', section: 'Steam Friends' } }); };
  sortEl.onclick = sortMenu;
  sfx.open();
  render();
  el.querySelector('.gbx-body > *')?.classList.add('gbx-enter');
  const onFriends = () => { if (!ctl.closed && (tab === 1 || tab === 3)) render(); else if (!ctl.closed) badges(); };
  loadFriends().then(onFriends);
  return ctl;
}
