// Online status, the PS5's three (its status menu: a tick on the one in use, a
// green dot, an orange dot with a bar, a dotted ring). Steam does the work:
// Online, Busy and Invisible ("Appear Offline").
import { state, setSetting } from '../state.js';
import { optionsMenu } from './dialogs.js';

export const STATUSES = [
  { value: 'online', label: 'Online' },
  { value: 'busy', label: 'Busy' },
  { value: 'invisible', label: 'Appear Offline' },
];

/** The status in use (older choices count as the nearest of the three). */
export function currentStatus() {
  const s = state.settings.steamStatus;
  return s === 'busy' || s === 'away' ? 'busy' : s === 'invisible' || s === 'offline' ? 'invisible' : 'online';
}

export function statusLabel(v = currentStatus()) {
  return (STATUSES.find((x) => x.value === v) || STATUSES[0]).label;
}

/** The status mark: a dot, a dot with a bar, or a dotted ring. */
export function statusDot(v = currentStatus(), cls = '') {
  if (v === 'invisible') return `<span class="st-dot st-invisible ${cls}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="3.1 3.1"/></svg></span>`;
  return `<span class="st-dot st-${v} ${cls}"></span>`;
}

/** The PS5's status menu; resolves with the new status (or null). */
export async function statusMenu(anchor = null, side = 'below-right') {
  const cur = currentStatus();
  const c = await optionsMenu({
    anchor,
    side,
    index: STATUSES.findIndex((x) => x.value === cur),
    items: STATUSES.map((x) => ({ value: x.value, label: x.label, checked: x.value === cur, prefix: statusDot(x.value, 'pom-dot') })),
  });
  if (!c || c.value === cur) return null;
  await setSetting('steamStatus', c.value);
  return c.value;
}
