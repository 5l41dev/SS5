// Before the console starts: sign in through Steam (OpenID, verified by the
// local server). There is no way in without a Steam account. Nothing leaves
// this PC but the sign-in itself, which happens on steamcommunity.com.
const params = new URLSearchParams(location.search);

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter(Boolean));
  return e;
};

const STEAM_ICON =
  '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M31.9 2C16.2 2 3.3 14.1 2.1 29.5l16 6.6a8.5 8.5 0 0 1 4.8-1.5h.5l7.1-10.3v-.1a11.3 11.3 0 1 1 11.3 11.3h-.3l-10.1 7.2v.4a8.5 8.5 0 0 1-16.8 1.9L3.1 40.3C6.6 52.8 18.2 62 31.9 62a30 30 0 0 0 0-60zM20.8 47.5l-3.7-1.5a6.4 6.4 0 1 0 3.5-8.7l3.8 1.6a4.7 4.7 0 1 1-3.6 8.6zm28.5-23.4a7.5 7.5 0 1 0-15 0 7.5 7.5 0 0 0 15 0zm-13.1 0a5.6 5.6 0 1 1 11.2 0 5.6 5.6 0 0 1-11.2 0z"/></svg>';

async function me() {
  try {
    const r = await fetch('/api/steam/me');
    return r.ok ? await r.json() : { offline: true };
  } catch {
    return { offline: true };
  }
}

function start() {
  document.querySelector('.steam-gate')?.remove();
  if (location.search) history.replaceState(null, '', location.pathname);
  import('./app.js');
}

function shell(...content) {
  const gate = el('div', { class: 'steam-gate' }, el('div', { class: 'sg-light' }), el('div', { class: 'sg-card' }, ...content));
  document.body.append(gate);
  requestAnimationFrame(() => gate.classList.add('in'));
  return gate;
}

/** The app opened Steam's sign-in in the normal browser: wait for it to come back. */
function waitingScreen(since) {
  const gate = shell(
    el('div', { class: 'sg-title', text: 'Sign in through Steam' }),
    el('div', { class: 'sg-sub', text: 'Steam’s sign-in page is open in your browser. Sign in there; SS5 carries on by itself when you are done.' }),
    el('div', { class: 'sg-spinner' }),
    el('button', { class: 'sg-btn sg-primary', text: 'Open the Sign-In Page Again', onclick: () => (location.href = '/api/steam/login') }),
    el('button', { class: 'sg-btn sg-ghost', text: 'Cancel', onclick: () => (location.href = '/?steam=login') })
  );
  gate.querySelector('.sg-primary').focus();
  const poll = async () => {
    const info = await me();
    if (info.lastSignIn && info.lastSignIn > since) return (location.href = '/?steam=ok');
    setTimeout(poll, 1500);
  };
  poll();
}

function loginScreen(error, canGoBack = false) {
  const gate = shell(
    el('div', { class: 'sg-title', text: 'Welcome to Steam Station 5' }),
    el('div', { class: 'sg-sub', text: 'Sign in with your Steam account to bring your games to the home screen.' }),
    error ? el('div', { class: 'sg-error', text: error }) : null,
    el('button', {
      class: 'sg-btn sg-steam',
      onclick: () => {
        location.href = '/api/steam/login';
      },
    }),
    canGoBack ? el('button', { class: 'sg-btn sg-ghost', text: 'Back', onclick: () => (location.href = '/') }) : null,
    el('div', { class: 'sg-note', text: 'You sign in on steamcommunity.com. Your account and settings are saved only on this PC.' })
  );
  const btn = gate.querySelector('.sg-steam');
  btn.innerHTML = `${STEAM_ICON}<span>Sign in through Steam</span>`;
  btn.focus();
}

function offlineScreen() {
  shell(
    el('div', { class: 'sg-title', text: 'Steam Station 5' }),
    el('div', { class: 'sg-error', text: 'The local server is not running, so you cannot sign in.' }),
    el('div', { class: 'sg-sub', text: 'Open SS5.exe, or start.bat to use it in the browser.' })
  );
}

function signedInScreen(info) {
  const acc = info.account;
  const keyInput = el('input', { class: 'sg-input', type: 'password', placeholder: info.hasKey ? 'Key saved (type a new one to replace it)' : 'Steam Web API key (optional)', autocomplete: 'off', spellcheck: 'false' });
  const msg = el('div', { class: 'sg-error', hidden: '' });
  const go = async () => {
    const key = keyInput.value.trim();
    if (key) {
      const r = await fetch('/api/steam/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
      if (!r.ok) {
        msg.textContent = (await r.json().catch(() => ({}))).error || 'That key was not accepted.';
        msg.hidden = false;
        return;
      }
      // The library is read when the page loads: load it again with the key.
      sessionStorage.setItem('ps5ui.gatePassed', '1');
      location.replace('/');
      return;
    }
    start();
  };
  keyInput.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  const avatar = acc.avatar ? el('img', { class: 'sg-avatar', src: acc.avatar, alt: '' }) : el('div', { class: 'sg-avatar', text: (acc.name || '?')[0] });
  const gate = shell(
    avatar,
    el('div', { class: 'sg-title', text: `Signed in as ${acc.name}` }),
    el('div', {
      class: 'sg-sub',
      text: 'Installed games and the games you have played on this PC appear on the home screen. For your whole Steam library, add your own Steam Web API key (steamcommunity.com/dev/apikey). It is kept only on this PC.',
    }),
    keyInput,
    msg,
    el('button', { class: 'sg-btn sg-primary', text: 'Continue', onclick: go }),
    el('button', {
      class: 'sg-btn sg-ghost',
      text: 'Use a different account',
      onclick: async () => {
        await fetch(`/api/steam/remove/${acc.steamid}`, { method: 'POST' });
        location.href = '/api/steam/login';
      },
    })
  );
  gate.querySelector('.sg-primary').focus();
}

(async () => {
  const state = params.get('steam');
  if (sessionStorage.getItem('ps5ui.gatePassed') === '1') {
    sessionStorage.removeItem('ps5ui.gatePassed');
    return start();
  }
  const info = await me();
  // Opened without server.js (a plain static server, or the file directly): sign-in can't work.
  if (info.offline) return offlineScreen();
  const has = !!info.account;
  if (state === 'waiting') return waitingScreen(Number(params.get('t')) || Date.now());
  if (state === 'ok' && has) return signedInScreen(info);
  if (state === 'error') return loginScreen(params.get('msg') || 'Steam sign-in failed.', has);
  if (has && state !== 'login') return start();
  loginScreen(null, has);
})();
