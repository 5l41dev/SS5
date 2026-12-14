// Local server for SS5 (Steam Station 5): serves the site and a small Steam API.
// Everything (account, API key, art cache) stays on this machine in DATA_DIR.
//
//   node server.js [port]          (start.bat)
//   require('./server').start(...) (Electron, electron-main.js)
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.mp4': 'video/mp4',
  '.otf': 'font/otf', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
const STEAMID64_BASE = 76561197960265728n;
const ASSET_BASE = 'https://shared.akamai.steamstatic.com/store_item_assets/';
const ART_KINDS = {
  capsule: ['library_capsule_2x', 'library_capsule', 'main_capsule', 'header'],
  hero: ['library_hero_2x', 'library_hero', 'page_background', 'hero_capsule', 'header'],
  logo: ['library_logo_2x', 'library_logo'],
  banner: ['header_2x', 'header', 'main_capsule'],
  icon: ['community_icon'],
};
// Steam runtimes, redistributables and tools that are not games.
const NOT_GAMES = new Set([228980, 1070560, 1391110, 1628350, 1493710, 1826330, 2180100, 250820, 1007, 243750, 1161040]);

let DATA_DIR = path.join(ROOT, 'data');

/* ---------------------------------------------------------------- */
/* Small helpers                                                     */
/* ---------------------------------------------------------------- */

function request(url, { method = 'GET', body = null, headers = {}, max = 20 * 1024 * 1024, redirects = 3 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method, headers: { 'User-Agent': 'ps5-ui-local/1.0', ...headers }, timeout: 20000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(request(new URL(res.headers.location, url).toString(), { headers, max, redirects: redirects - 1 }));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > max) req.destroy(new Error('Response too large'));
        else chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(file, value) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, JSON.stringify(value, null, 2));
}

const accountFile = () => path.join(DATA_DIR, 'steam-account.json'); // before several accounts (read once, then moved)
const accountsFile = () => path.join(DATA_DIR, 'steam-accounts.json');
let AUTOSTART_COMMAND = null; // set by start(): what Windows runs at sign-in

/** { active: steamid|null, accounts: [{ steamid, name, avatar, signedInAt, refreshedAt }] } */
async function loadAccounts() {
  let a = await readJson(accountsFile(), null);
  if (!a) {
    const old = await readJson(accountFile(), null);
    a = { active: old && old.steamid ? old.steamid : null, accounts: old && old.steamid ? [old] : [] };
    if (old) { await writeJson(accountsFile(), a); await fsp.rm(accountFile(), { force: true }); }
  }
  if (!Array.isArray(a.accounts)) a.accounts = [];
  if (!a.accounts.some((x) => x.steamid === a.active)) a.active = a.accounts[0] ? a.accounts[0].steamid : null;
  return a;
}
const saveAccounts = (a) => writeJson(accountsFile(), a);
const activeAccount = async () => { const a = await loadAccounts(); return a.accounts.find((x) => x.steamid === a.active) || null; };
const publicAccount = (x) => x && { steamid: x.steamid, name: x.name, avatar: x.avatar || null, signedInAt: x.signedInAt || 0 };

/* Start with Windows: the per-user Run key, as Windows' own startup apps. */
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
function reg(args) {
  return new Promise((resolve) => execFile('reg', args, { windowsHide: true }, (err, out) => resolve(err ? null : String(out))));
}
const runValue = async (name) => {
  const out = await reg(['query', RUN_KEY, '/v', name]);
  const m = out && new RegExp(`${name}\\s+REG_SZ\\s+(.+)`).exec(out);
  return m ? m[1].trim() : null;
};
async function getAutostart() {
  if (process.platform !== 'win32') return { available: false, on: false, replaceSteam: false };
  const config = await readJson(configFile(), {});
  const on = (await runValue('SS5')) !== null;
  return { available: !!AUTOSTART_COMMAND, on, replaceSteam: on && !!config.replaceSteam, steamBackground: !!config.steamBackground, psButtonOnly: !!config.psButtonOnly, phoneCompanion: !!config.phoneCompanion, phoneUrl: phoneServer ? phoneUrl(config) : '' };
}
/** Start with Windows; with replaceSteam, Steam's own start-up entry is set aside
 *  (kept in config.json to put back) and SS5 starts Steam quietly itself. */
async function setAutostart(on, replaceSteam) {
  if (process.platform !== 'win32' || !AUTOSTART_COMMAND) return getAutostart();
  const config = await readJson(configFile(), {});
  if (on) await reg(['add', RUN_KEY, '/v', 'SS5', '/t', 'REG_SZ', '/d', AUTOSTART_COMMAND, '/f']);
  else await reg(['delete', RUN_KEY, '/v', 'SS5', '/f']);
  const replace = !!on && (replaceSteam === undefined ? !!config.replaceSteam : !!replaceSteam);
  if (replace) {
    const steam = await runValue('Steam');
    if (steam) {
      config.steamRunBackup = steam;
      await reg(['delete', RUN_KEY, '/v', 'Steam', '/f']);
    }
  } else if (config.steamRunBackup) {
    await reg(['add', RUN_KEY, '/v', 'Steam', '/t', 'REG_SZ', '/d', config.steamRunBackup, '/f']);
    delete config.steamRunBackup;
  }
  config.replaceSteam = replace;
  await writeJson(configFile(), config);
  return getAutostart();
}
/** At start: an SS5 entry left from an old copy (moved or rebuilt) points here again. */
async function repairAutostart() {
  if (process.platform !== 'win32' || !AUTOSTART_COMMAND) return;
  const cur = await runValue('SS5');
  if (cur !== null && cur !== AUTOSTART_COMMAND) await reg(['add', RUN_KEY, '/v', 'SS5', '/t', 'REG_SZ', '/d', AUTOSTART_COMMAND, '/f']);
}

/* ---------- Steam itself: quietly in the background, games without its window ---------- */

const steamExe = async () => {
  const root = await steamPath();
  return root && process.platform === 'win32' ? path.join(root, 'steam.exe') : null;
};
const steamRunning = () =>
  new Promise((resolve) => execFile('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/NH'], { windowsHide: true }, (e, out) => resolve(!e && /steam\.exe/i.test(String(out)))));
/** Start Steam with no window (for "Start SS5 instead of Steam"). */
async function startSteamQuietly() {
  const exe = await steamExe();
  if (exe && !(await steamRunning())) spawn(exe, ['-silent'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
/** Start a game through Steam without bringing up Steam's window. */
async function launchGame(appid) {
  const exe = await steamExe();
  if (!exe) return launchSteamUrl(`steam://rungameid/${appid}`);
  spawn(exe, ['-silent', '-applaunch', String(appid)], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
/** The game Steam says is running now (0 when none). */
async function runningAppId() {
  if (process.platform !== 'win32') return 0;
  const out = await reg(['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID']);
  const m = out && /RunningAppID\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(out);
  return m ? parseInt(m[1], 16) : 0;
}
// Steam's windows (Tweaks): one quiet PowerShell loop hides Steam's main window
// and Big Picture, and brings install / sign-in dialogs to the front.
const KEEPER = Buffer.from('CgAkAEUAcgByAG8AcgBBAGMAdABpAG8AbgBQAHIAZQBmAGUAcgBlAG4AYwBlAD0AJwBTAGkAbABlAG4AdABsAHkAQwBvAG4AdABpAG4AdQBlACcACgBBAGQAZAAtAFQAeQBwAGUAIABAACIACgB1AHMAaQBuAGcAIABTAHkAcwB0AGUAbQA7AHUAcwBpAG4AZwAgAFMAeQBzAHQAZQBtAC4AUgB1AG4AdABpAG0AZQAuAEkAbgB0AGUAcgBvAHAAUwBlAHIAdgBpAGMAZQBzADsAdQBzAGkAbgBnACAAUwB5AHMAdABlAG0ALgBUAGUAeAB0ADsACgBwAHUAYgBsAGkAYwAgAGMAbABhAHMAcwAgAFMAVwB7AHAAdQBiAGwAaQBjACAAZABlAGwAZQBnAGEAdABlACAAYgBvAG8AbAAgAFAAKABJAG4AdABQAHQAcgAgAGgALABJAG4AdABQAHQAcgAgAGwAKQA7AAoAWwBTAHQAcgB1AGMAdABMAGEAeQBvAHUAdAAoAEwAYQB5AG8AdQB0AEsAaQBuAGQALgBTAGUAcQB1AGUAbgB0AGkAYQBsACkAXQBwAHUAYgBsAGkAYwAgAHMAdAByAHUAYwB0ACAAUgB7AHAAdQBiAGwAaQBjACAAaQBuAHQAIABMACwAVAAsAFIAdAAsAEIAOwB9AAoAWwBEAGwAbABJAG0AcABvAHIAdAAoACIAdQBzAGUAcgAzADIALgBkAGwAbAAiACkAXQBwAHUAYgBsAGkAYwAgAHMAdABhAHQAaQBjACAAZQB4AHQAZQByAG4AIABiAG8AbwBsACAARQBuAHUAbQBXAGkAbgBkAG8AdwBzACgAUAAgAHAALABJAG4AdABQAHQAcgAgAGwAKQA7AAoAWwBEAGwAbABJAG0AcABvAHIAdAAoACIAdQBzAGUAcgAzADIALgBkAGwAbAAiACkAXQBwAHUAYgBsAGkAYwAgAHMAdABhAHQAaQBjACAAZQB4AHQAZQByAG4AIABiAG8AbwBsACAASQBzAFcAaQBuAGQAbwB3AFYAaQBzAGkAYgBsAGUAKABJAG4AdABQAHQAcgAgAGgAKQA7AAoAWwBEAGwAbABJAG0AcABvAHIAdAAoACIAdQBzAGUAcgAzADIALgBkAGwAbAAiACkAXQBwAHUAYgBsAGkAYwAgAHMAdABhAHQAaQBjACAAZQB4AHQAZQByAG4AIABpAG4AdAAgAEcAZQB0AFcAaQBuAGQAbwB3AFQAZQB4AHQAKABJAG4AdABQAHQAcgAgAGgALABTAHQAcgBpAG4AZwBCAHUAaQBsAGQAZQByACAAcwAsAGkAbgB0ACAAbgApADsACgBbAEQAbABsAEkAbQBwAG8AcgB0ACgAIgB1AHMAZQByADMAMgAuAGQAbABsACIAKQBdAHAAdQBiAGwAaQBjACAAcwB0AGEAdABpAGMAIABlAHgAdABlAHIAbgAgAHUAaQBuAHQAIABHAGUAdABXAGkAbgBkAG8AdwBUAGgAcgBlAGEAZABQAHIAbwBjAGUAcwBzAEkAZAAoAEkAbgB0AFAAdAByACAAaAAsAG8AdQB0ACAAdQBpAG4AdAAgAHAAKQA7AAoAWwBEAGwAbABJAG0AcABvAHIAdAAoACIAdQBzAGUAcgAzADIALgBkAGwAbAAiACkAXQBwAHUAYgBsAGkAYwAgAHMAdABhAHQAaQBjACAAZQB4AHQAZQByAG4AIABiAG8AbwBsACAAUwBoAG8AdwBXAGkAbgBkAG8AdwAoAEkAbgB0AFAAdAByACAAaAAsAGkAbgB0ACAAYwApADsACgBbAEQAbABsAEkAbQBwAG8AcgB0ACgAIgB1AHMAZQByADMAMgAuAGQAbABsACIAKQBdAHAAdQBiAGwAaQBjACAAcwB0AGEAdABpAGMAIABlAHgAdABlAHIAbgAgAGIAbwBvAGwAIABTAGUAdABGAG8AcgBlAGcAcgBvAHUAbgBkAFcAaQBuAGQAbwB3ACgASQBuAHQAUAB0AHIAIABoACkAOwAKAFsARABsAGwASQBtAHAAbwByAHQAKAAiAHUAcwBlAHIAMwAyAC4AZABsAGwAIgApAF0AcAB1AGIAbABpAGMAIABzAHQAYQB0AGkAYwAgAGUAeAB0AGUAcgBuACAAYgBvAG8AbAAgAEcAZQB0AFcAaQBuAGQAbwB3AFIAZQBjAHQAKABJAG4AdABQAHQAcgAgAGgALABvAHUAdAAgAFIAIAByACkAOwAKAFsARABsAGwASQBtAHAAbwByAHQAKAAiAHUAcwBlAHIAMwAyAC4AZABsAGwAIgApAF0AcAB1AGIAbABpAGMAIABzAHQAYQB0AGkAYwAgAGUAeAB0AGUAcgBuACAAYgBvAG8AbAAgAEkAcwBJAGMAbwBuAGkAYwAoAEkAbgB0AFAAdAByACAAaAApADsACgBbAEQAbABsAEkAbQBwAG8AcgB0ACgAIgB1AHMAZQByADMAMgAuAGQAbABsACIAKQBdAHAAdQBiAGwAaQBjACAAcwB0AGEAdABpAGMAIABlAHgAdABlAHIAbgAgAGkAbgB0ACAARwBlAHQAUwB5AHMAdABlAG0ATQBlAHQAcgBpAGMAcwAoAGkAbgB0ACAAaQApADsAfQAKACIAQAAKACQAYgBnAD0AJABlAG4AdgA6AFMAUwA1AF8AQgBHACAALQBlAHEAIAAnADEAJwA7ACAAJABiAHAAPQAkAGUAbgB2ADoAUwBTADUAXwBCAFAAIAAtAGUAcQAgACcAMQAnADsAIAAkAHMAaABvAHcAbgA9AEAAewB9AAoAdwBoAGkAbABlACgAJAB0AHIAdQBlACkAewAKACAAIAAkAHAAaQBkAHMAPQBAAHsAfQA7ACAARwBlAHQALQBQAHIAbwBjAGUAcwBzACAAcwB0AGUAYQBtACwAcwB0AGUAYQBtAHcAZQBiAGgAZQBsAHAAZQByACAAfAAgAEYAbwByAEUAYQBjAGgALQBPAGIAagBlAGMAdAAgAHsAIAAkAHAAaQBkAHMAWwBbAHUAaQBuAHQAMwAyAF0AJABfAC4ASQBkAF0APQAxACAAfQAKACAAIAAkAHcAaQBuAHMAPQBOAGUAdwAtAE8AYgBqAGUAYwB0ACAAUwB5AHMAdABlAG0ALgBDAG8AbABsAGUAYwB0AGkAbwBuAHMALgBBAHIAcgBhAHkATABpAHMAdAAKACAAIABbAFMAVwBdADoAOgBFAG4AdQBtAFcAaQBuAGQAbwB3AHMAKAB7AHAAYQByAGEAbQAoACQAaAAsACQAbAApACAAaQBmACgAWwBTAFcAXQA6ADoASQBzAFcAaQBuAGQAbwB3AFYAaQBzAGkAYgBsAGUAKAAkAGgAKQApAHsAWwB2AG8AaQBkAF0AJAB3AGkAbgBzAC4AQQBkAGQAKAAkAGgAKQB9ADsAIAAkAHQAcgB1AGUAfQAsAFsASQBuAHQAUAB0AHIAXQA6ADoAWgBlAHIAbwApACAAfAAgAE8AdQB0AC0ATgB1AGwAbAAKACAAIABmAG8AcgBlAGEAYwBoACgAJABoACAAaQBuACAAJAB3AGkAbgBzACkAewAKACAAIAAgACAAWwB1AGkAbgB0ADMAMgBdACQAcAA9ADAAOwBbAFMAVwBdADoAOgBHAGUAdABXAGkAbgBkAG8AdwBUAGgAcgBlAGEAZABQAHIAbwBjAGUAcwBzAEkAZAAoACQAaAAsAFsAcgBlAGYAXQAkAHAAKQB8AE8AdQB0AC0ATgB1AGwAbAAKACAAIAAgACAAJABzAGIAPQBOAGUAdwAtAE8AYgBqAGUAYwB0ACAAUwB5AHMAdABlAG0ALgBUAGUAeAB0AC4AUwB0AHIAaQBuAGcAQgB1AGkAbABkAGUAcgAgADIANQA2ADsAWwBTAFcAXQA6ADoARwBlAHQAVwBpAG4AZABvAHcAVABlAHgAdAAoACQAaAAsACQAcwBiACwAMgA1ADYAKQB8AE8AdQB0AC0ATgB1AGwAbAA7ACQAdAA9ACQAcwBiAC4AVABvAFMAdAByAGkAbgBnACgAKQAKACAAIAAgACAAaQBmACgAJAB0ACAALQBlAHEAIAAnAFMAUwA1ACAALQAgAFMAdABlAGEAbQAgAFMAdABhAHQAaQBvAG4AIAA1ACcAKQB7ACQAcwBzADUAPQAkAGgAOwBjAG8AbgB0AGkAbgB1AGUAfQAKACAAIAAgACAAaQBmACgALQBuAG8AdAAgACQAcABpAGQAcwAuAEMAbwBuAHQAYQBpAG4AcwBLAGUAeQAoAFsAdQBpAG4AdAAzADIAXQAkAHAAKQAgAC0AbwByACAALQBuAG8AdAAgACQAdAApAHsAYwBvAG4AdABpAG4AdQBlAH0ACgAgACAAIAAgACQAcgA9AE4AZQB3AC0ATwBiAGoAZQBjAHQAIABTAFcAKwBSADsAWwBTAFcAXQA6ADoARwBlAHQAVwBpAG4AZABvAHcAUgBlAGMAdAAoACQAaAAsAFsAcgBlAGYAXQAkAHIAKQB8AE8AdQB0AC0ATgB1AGwAbAA7ACQAdwA9ACQAcgAuAFIAdAAtACQAcgAuAEwAOwAkAGYAdQBsAGwAPQAoACQAdwAgAC0AZwBlACAAWwBTAFcAXQA6ADoARwBlAHQAUwB5AHMAdABlAG0ATQBlAHQAcgBpAGMAcwAoADAAKQApACAALQBhAG4AZAAgACgAKAAkAHIALgBCAC0AJAByAC4AVAApACAALQBnAGUAIABbAFMAVwBdADoAOgBHAGUAdABTAHkAcwB0AGUAbQBNAGUAdAByAGkAYwBzACgAMQApACkACgAgACAAIAAgAGkAZgAoACQAdAAgAC0AbQBhAHQAYwBoACAAJwBCAGkAZwAgAFAAaQBjAHQAdQByAGUAJwAgAC0AbwByACAAKAAkAHQAIAAtAGUAcQAgACcAUwB0AGUAYQBtACcAIAAtAGEAbgBkACAAJABmAHUAbABsACkAKQB7ACAAaQBmACgAJABiAHAAKQB7AFsAUwBXAF0AOgA6AFMAaABvAHcAVwBpAG4AZABvAHcAKAAkAGgALAAwACkAfABPAHUAdAAtAE4AdQBsAGwAOwAkAGIAYQBjAGsAPQAkAHQAcgB1AGUAfQA7ACAAYwBvAG4AdABpAG4AdQBlACAAfQAKACAAIAAgACAAaQBmACgAJAB0ACAALQBtAGEAdABjAGgAIAAnAEkAbgBzAHQAYQBsAGwAfABJAG4AcwB0AGEAbAB8AFUAbgBpAG4AcwB0AGEAbABsAHwAUAB1AHIAYwBoAGEAcwBlAHwAUwBpAGcAbgAgAGkAbgB8AFMAdABlAGEAbQAgAEcAdQBhAHIAZAB8AFUAcABkAGEAdABlAHwARQBVAEwAQQB8AEEAZwByAGUAZQBtAGUAbgB0AHwARQByAHIAbwByACcAKQB7AAoAIAAgACAAIAAgACAAaQBmACgALQBuAG8AdAAgACQAcwBoAG8AdwBuAC4AQwBvAG4AdABhAGkAbgBzAEsAZQB5ACgAJABoACkAKQB7ACQAcwBoAG8AdwBuAFsAJABoAF0APQAxADsAWwBTAFcAXQA6ADoAUwBoAG8AdwBXAGkAbgBkAG8AdwAoACQAaAAsADkAKQB8AE8AdQB0AC0ATgB1AGwAbAA7AFsAUwBXAF0AOgA6AFMAZQB0AEYAbwByAGUAZwByAG8AdQBuAGQAVwBpAG4AZABvAHcAKAAkAGgAKQB8AE8AdQB0AC0ATgB1AGwAbAB9ADsAIABjAG8AbgB0AGkAbgB1AGUAIAB9AAoAIAAgACAAIABpAGYAKAAkAGIAZwAgAC0AYQBuAGQAIAAoACgAJAB0ACAALQBlAHEAIAAnAFMAdABlAGEAbQAnACAALQBhAG4AZAAgACQAdwAgAC0AZwB0ACAANwAwADAAKQAgAC0AbwByACAAJAB0ACAALQBtAGEAdABjAGgAIAAnAF4AKABGAHIAaQBlAG4AZABzACAATABpAHMAdAB8AEwAaQBzAHQAYQAgAGQAZQAgAGEAbQBpAGcAbwBzACkAJAAnACkAKQB7AFsAUwBXAF0AOgA6AFMAaABvAHcAVwBpAG4AZABvAHcAKAAkAGgALAAwACkAfABPAHUAdAAtAE4AdQBsAGwAfQAKACAAIAB9AAoAIAAgAGkAZgAoACQAYgBhAGMAawAgAC0AYQBuAGQAIAAkAHMAcwA1ACkAewBbAFMAVwBdADoAOgBTAGgAbwB3AFcAaQBuAGQAbwB3ACgAJABzAHMANQAsADkAKQB8AE8AdQB0AC0ATgB1AGwAbAA7AFsAUwBXAF0AOgA6AFMAZQB0AEYAbwByAGUAZwByAG8AdQBuAGQAVwBpAG4AZABvAHcAKAAkAHMAcwA1ACkAfABPAHUAdAAtAE4AdQBsAGwAfQA7ACQAYgBhAGMAawA9ACQAZgBhAGwAcwBlADsAJABzAHMANQA9ACQAbgB1AGwAbAAKACAAIABTAHQAYQByAHQALQBTAGwAZQBlAHAAIAAtAE0AaQBsAGwAaQBzAGUAYwBvAG4AZABzACAAMgAwADAACgB9AAoA', 'base64').toString('utf16le');
let keeper = null;
async function applyTweaks() {
  if (process.platform !== 'win32') return;
  const c = await readJson(configFile(), {});
  if (keeper) { keeper.kill(); keeper = null; }
  if (!c.steamBackground && !c.psButtonOnly) return;
  keeper = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(KEEPER, 'utf16le').toString('base64')], {
    windowsHide: true, stdio: 'ignore', env: { ...process.env, SS5_BG: c.steamBackground ? '1' : '0', SS5_BP: c.psButtonOnly ? '1' : '0' },
  });
  keeper.on('exit', () => {});
}
process.on('exit', () => keeper && keeper.kill());
let WINDOW = null; // set by electron-main: { hide, show, minimize }
const configFile = () => path.join(DATA_DIR, 'config.json');
const metaFile = () => path.join(DATA_DIR, 'steam-meta.json');

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > max) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function originOf(req) {
  return `http://${req.headers.host}`;
}

// Only this machine may call the API (the server listens on 127.0.0.1 only,
// and a page from another site can't POST to it with a matching Origin).
function sameOrigin(req) {
  const o = req.headers.origin;
  return !o || o === originOf(req);
}

/* ---------------------------------------------------------------- */
/* VDF (Valve's KeyValues text format)                               */
/* ---------------------------------------------------------------- */

function parseVdf(text) {
  const root = {};
  const stack = [root];
  const re = /"((?:[^"\\]|\\.)*)"|([{}])/g;
  let key = null;
  let m;
  while ((m = re.exec(text))) {
    if (m[2] === '{') {
      const obj = {};
      stack[stack.length - 1][key ?? ''] = obj;
      stack.push(obj);
      key = null;
    } else if (m[2] === '}') {
      stack.pop();
      if (!stack.length) break;
      key = null;
    } else {
      const s = m[1].replace(/\\\\/g, '\\').replace(/\\"/g, '"');
      if (key === null) key = s;
      else {
        stack[stack.length - 1][key] = s;
        key = null;
      }
    }
  }
  return root;
}

const lower = (obj) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k.toLowerCase(), v]));

/* ---------------------------------------------------------------- */
/* Local Steam install                                               */
/* ---------------------------------------------------------------- */

function steamPath() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      const home = process.env.HOME || '';
      const guess = [path.join(home, '.steam/steam'), path.join(home, '.local/share/Steam'), path.join(home, 'Library/Application Support/Steam')];
      return resolve(guess.find((p) => fs.existsSync(p)) || null);
    }
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true }, (err, out) => {
      const m = !err && /SteamPath\s+REG_SZ\s+(.+)/i.exec(out || '');
      const p = m ? path.normalize(m[1].trim()) : 'C:\\Program Files (x86)\\Steam';
      resolve(fs.existsSync(p) ? p : null);
    });
  });
}

async function localSteam(steamid) {
  const root = await steamPath();
  if (!root) return { found: false, installed: new Map(), played: new Map(), library: new Set(), libs: [] };
  const installed = new Map();
  const libs = new Set([root]);
  try {
    const lf = lower(parseVdf(await fsp.readFile(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8')).libraryfolders);
    for (const v of Object.values(lf)) if (v && typeof v === 'object' && v.path) libs.add(path.normalize(v.path));
  } catch {}
  for (const lib of libs) {
    const dir = path.join(lib, 'steamapps');
    let files = [];
    try {
      files = (await fsp.readdir(dir)).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
    } catch {}
    for (const f of files) {
      try {
        const st = lower(parseVdf(await fsp.readFile(path.join(dir, f), 'utf8')).AppState);
        const appid = Number(st.appid);
        const flags = Number(st.stateflags || 0);
        if (appid) {
          installed.set(appid, {
            name: st.name,
            complete: (flags & 4) === 4,
            flags,
            sizeOnDisk: Number(st.sizeondisk || 0),
            dir: st.installdir ? path.join(dir, 'common', st.installdir) : null,
            toDownload: Number(st.bytestodownload || 0),
            downloaded: Number(st.bytesdownloaded || 0),
            toStage: Number(st.bytestostage || 0),
            staged: Number(st.bytesstaged || 0),
          });
        }
      } catch {}
    }
  }
  // This account's own history on this PC: every app it has played, with time and date.
  const played = new Map();
  if (steamid) {
    const accountId = String(BigInt(steamid) - STEAMID64_BASE);
    try {
      const cfg = parseVdf(await fsp.readFile(path.join(root, 'userdata', accountId, 'config', 'localconfig.vdf'), 'utf8'));
      const steam = lower(lower(lower(lower(cfg.UserLocalConfigStore).software).valve).steam);
      for (const [id, v] of Object.entries(steam.apps || {})) {
        const a = lower(v);
        const appid = Number(id);
        if (appid && (a.lastplayed || a.playtime)) played.set(appid, { lastPlayed: Number(a.lastplayed || 0) * 1000, playtime: Number(a.playtime || 0) });
      }
    } catch {}
  }
  // Everything in the Steam client's library on this PC: it keeps a cache folder
  // of art for each app the library shows (appcache/librarycache/<appid>).
  const library = new Set();
  try {
    for (const d of await fsp.readdir(path.join(root, 'appcache', 'librarycache'), { withFileTypes: true })) {
      if (d.isDirectory() && /^\d+$/.test(d.name)) library.add(Number(d.name));
    }
  } catch {}
  return { found: true, root, installed, played, library, libs: [...libs] };
}

/* ---------------------------------------------------------------- */
/* Steam store data (names, descriptions, art paths), cached          */
/* ---------------------------------------------------------------- */

let metaCache = null;
async function loadMeta() {
  if (!metaCache) metaCache = await readJson(metaFile(), {});
  return metaCache;
}

async function storeItems(appids) {
  const meta = await loadMeta();
  const week = 7 * 24 * 3600 * 1000;
  const want = appids.filter((id) => !meta[id] || Date.now() - meta[id].fetched > week);
  for (let i = 0; i < want.length; i += 50) {
    const ids = want.slice(i, i + 50);
    const input = {
      ids: ids.map((appid) => ({ appid })),
      context: { language: 'english', country_code: 'US' },
      data_request: { include_assets: true, include_basic_info: true },
    };
    try {
      const r = await request(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);
      const items = JSON.parse(r.body.toString()).response?.store_items || [];
      for (const it of items) {
        if (!it.appid) continue;
        meta[it.appid] = {
          fetched: Date.now(),
          ok: it.success === 1,
          name: it.name || null,
          type: it.type ?? null,
          description: it.basic_info?.short_description || '',
          publisher: it.basic_info?.publishers?.[0]?.name || '',
          developer: it.basic_info?.developers?.[0]?.name || '',
          assets: it.assets || null,
        };
      }
      for (const id of ids) if (!meta[id]) meta[id] = { fetched: Date.now(), ok: false };
    } catch {}
  }
  if (want.length) await writeJson(metaFile(), meta).catch(() => {});
  return meta;
}

function assetUrls(appid, kind, m) {
  const urls = [];
  const a = m && m.assets;
  if (a && a.asset_url_format) {
    for (const key of ART_KINDS[kind] || []) {
      if (a[key]) urls.push(ASSET_BASE + a.asset_url_format.replace('${FILENAME}', a[key]));
    }
  }
  // Older apps: the classic CDN names.
  const classic = { capsule: ['library_600x900_2x.jpg', 'library_600x900.jpg', 'header.jpg'], hero: ['library_hero.jpg', 'header.jpg'], logo: ['logo.png'], banner: ['header.jpg'], icon: [] }[kind] || [];
  for (const f of classic) urls.push(`https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/${f}`);
  return urls;
}

async function art(appid, kind) {
  const dir = path.join(DATA_DIR, 'art', String(appid));
  const file = path.join(dir, kind);
  try {
    const cached = await fsp.readFile(file);
    if (cached.length) return cached;
    return null; // cached miss
  } catch {}
  const meta = (await storeItems([appid]))[appid];
  for (const url of assetUrls(appid, kind, meta)) {
    try {
      const r = await request(url);
      if (r.status === 200 && r.body.length > 200 && /^image\//.test(r.headers['content-type'] || '')) {
        await fsp.mkdir(dir, { recursive: true });
        await fsp.writeFile(file, r.body);
        return r.body;
      }
    } catch {}
  }
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(file, Buffer.alloc(0)); // remember there is none
  return null;
}

function imageType(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return 'application/octet-stream';
}

/* ---------------------------------------------------------------- */
/* Library                                                           */
/* ---------------------------------------------------------------- */

/* ---------- Phone companion: a read-only page for phones on the same Wi-Fi ----------
 * Its own server on port 5590, apart from SS5's (which only this PC can reach
 * and which can turn off the PC). It answers only GETs for the phone page and
 * its data, and only with the secret code in the address. Nothing it serves
 * can change anything on this PC. */

const PHONE_PORT = 5590;
let phoneServer = null;
// The home network's address: 192.168.x first, then 10.x and 172.16–31.x
// (VPN adapters such as Radmin or Hamachi use other ranges).
const lanIp = () => {
  const all = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) all.push(a.address);
  const rank = (ip) => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 9);
  all.sort((x, y) => rank(x) - rank(y));
  return all[0] || '127.0.0.1';
};
const phoneUrl = (config) => `http://${lanIp()}:${PHONE_PORT}/?k=${config.phoneToken}`;
async function phoneData() {
  const account = await activeAccount();
  const lib = await library().catch(() => ({ games: [] }));
  const running = await runningAppId();
  const games = lib.games.map((g) => ({ appid: g.steamAppId, name: g.name, installed: g.installed, minutes: g.steamPlaytime || 0, lastPlayed: (g.steamLastPlayed || 0) * 1000, size: g.sizeOnDisk || 0 }));
  return {
    user: account ? { name: account.name, avatar: account.avatar || null } : null,
    playing: running ? games.find((g) => g.appid === String(running)) || { appid: String(running), name: 'A game' } : null,
    games,
    totals: { games: games.length, installed: games.filter((g) => g.installed).length, minutes: games.reduce((n, g) => n + g.minutes, 0) },
    storage: await storageInfo().catch(() => null),
    pc: (() => { const u = usage(); return { cpuUsage: u.cpu, ramUsed: u.ramUsed, ramTotal: u.ramTotal }; })(),
    specs: await pcSpecs(),
    at: Date.now(),
  };
}
async function startPhone() {
  if (phoneServer) return;
  usage(); // the first CPU sample, so the phone's first read has a number
  const config = await readJson(configFile(), {});
  if (!config.phoneToken) {
    config.phoneToken = require('crypto').randomBytes(12).toString('hex');
    await writeJson(configFile(), config);
  }
  const token = config.phoneToken;
  phoneServer = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://phone');
      const ok = req.method === 'GET' && u.searchParams.get('k') === token;
      if (!ok) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('SS5: open the address shown in Settings › System › Phone Companion.'); }
      const json = (v) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
      if (u.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(await fsp.readFile(path.join(ROOT, 'phone', 'index.html')));
      }
      if (u.pathname === '/data') return json(await phoneData());
      const m = /^\/achievements\/(\d+)$/.exec(u.pathname);
      if (m) return json(await achievements(m[1], 'english'));
      res.writeHead(404); res.end();
    } catch { if (!res.headersSent) res.writeHead(500); res.end(); }
  });
  await new Promise((resolve) => { phoneServer.once('error', () => { phoneServer = null; resolve(); }); phoneServer.listen(PHONE_PORT, '0.0.0.0', resolve); });
}
function stopPhone() { if (phoneServer) { phoneServer.close(); phoneServer = null; } }

/* ---------- This PC: drives, usage and specs ---------- */

const psJson = (cmd) =>
  new Promise((resolve) =>
    execFile('powershell', ['-NoProfile', '-Command', `${cmd} | ConvertTo-Json -Compress`], { windowsHide: true, timeout: 15000 }, (e, out) => {
      try { const v = JSON.parse(String(out || 'null')); resolve(v == null ? [] : Array.isArray(v) ? v : [v]); } catch { resolve([]); }
    }));
/** Drives with their games (Settings › Storage, the Explore storage card). */
async function storageInfo() {
  const disks = await psJson("Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,VolumeName,Size,FreeSpace");
  const local = await localSteam((await activeAccount())?.steamid);
  const names = new Map((await library().catch(() => ({ games: [] }))).games.map((g) => [g.steamAppId, g]));
  const games = [];
  for (const [appid, i] of local.installed) {
    if (!i.dir) continue;
    const g = names.get(String(appid));
    games.push({ id: `steam-${appid}`, name: (g && g.name) || i.name, drive: i.dir.slice(0, 2).toUpperCase(), size: i.sizeOnDisk || 0, lastUsed: g ? g.steamLastPlayed * 1000 || 0 : 0 });
  }
  const drives = disks.map((d) => {
    const letter = String(d.DeviceID).toUpperCase();
    const mine = games.filter((g) => g.drive === letter);
    return { letter, label: d.VolumeName || '', total: Number(d.Size) || 0, free: Number(d.FreeSpace) || 0, games: mine.reduce((n, g) => n + g.size, 0), count: mine.length };
  });
  return { available: true, drives, games };
}
let cpuPrev = null;
function usage() {
  const t = os.cpus().reduce((a, c) => { for (const k in c.times) a[k === 'idle' ? 'idle' : 'busy'] += c.times[k]; return a; }, { idle: 0, busy: 0 });
  const cpu = cpuPrev ? Math.round((100 * (t.busy - cpuPrev.busy)) / Math.max(1, t.busy - cpuPrev.busy + t.idle - cpuPrev.idle)) : null;
  cpuPrev = t;
  return { cpu, ramUsed: os.totalmem() - os.freemem(), ramTotal: os.totalmem(), uptime: Math.round(os.uptime()) };
}
let specs = null;
async function pcSpecs() {
  if (!specs) {
    const gpu = await psJson('Get-CimInstance Win32_VideoController | Select-Object Name');
    specs = { cpu: ((os.cpus()[0] || {}).model || '').trim(), ram: os.totalmem(), gpu: gpu.map((g) => g.Name).filter(Boolean).join(', ') };
  }
  return specs;
}
/** Store facts for a game: price now and minimum PC requirements (no key). */
async function storeInfo(appid, cc) {
  const r = JSON.parse((await request(`https://store.steampowered.com/api/appdetails?appids=${appid}&cc=${encodeURIComponent(cc)}`)).body.toString());
  const d = r[appid]?.data || {};
  const plain = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/li>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{2,}/g, '\n').trim();
  return {
    price: d.is_free ? 'Free' : d.price_overview ? d.price_overview.final_formatted : null,
    discount: d.price_overview ? d.price_overview.discount_percent : 0,
    minimum: plain(d.pc_requirements?.minimum),
    recommended: plain(d.pc_requirements?.recommended),
    pc: await pcSpecs(),
  };
}

/* ---------- Friends without a key: the Steam client's own list on this PC, and each friend's public profile ---------- */

const xmlCache = new Map(); // steamid -> { at, data }
const avatarCache = new Map(); // hash -> image
const xmlTag = (x, tag) => {
  const m = new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(x);
  return m ? m[1].trim() : '';
};
const unhtml = (v) => String(v || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

/** A friend's public Steam profile (steamcommunity.com, no key): status, game, about, most played. */
async function publicProfile(id, maxAge = 60000) {
  const hit = xmlCache.get(id);
  if (hit && Date.now() - hit.at < maxAge) return hit.data;
  const x = (await request(`https://steamcommunity.com/profiles/${id}/?xml=1`, { max: 2 * 1024 * 1024 })).body.toString();
  if (!/<profile>/.test(x)) throw new Error('No profile');
  const online = xmlTag(x, 'onlineState');
  const game = xmlTag(x, 'inGameInfo') ? unhtml(xmlTag(xmlTag(x, 'inGameInfo'), 'gameName')) : '';
  const link = /<gameLink>.*?\/app\/(\d+)/.exec(x);
  const most = [...x.matchAll(/<mostPlayedGame>([\s\S]*?)<\/mostPlayedGame>/g)].map((m) => ({
    name: unhtml(xmlTag(m[1], 'gameName')),
    logo: xmlTag(m[1], 'gameLogo') || xmlTag(m[1], 'gameIcon'),
    appid: (/\/apps\/(\d+)\//.exec(xmlTag(m[1], 'gameLogo') || '') || [])[1] || (/\/app\/(\d+)/.exec(xmlTag(m[1], 'gameLink')) || [])[1] || null,
    hours: Number(xmlTag(m[1], 'hoursOnRecord').replace(/,/g, '')) || 0,
  }));
  const data = {
    id,
    name: unhtml(xmlTag(x, 'steamID')),
    avatar: (/([0-9a-f]{40})_full/i.exec(xmlTag(x, 'avatarFull')) || [])[1] ? `/api/steam/avatar/${/([0-9a-f]{40})_full/i.exec(xmlTag(x, 'avatarFull'))[1].toLowerCase()}` : null,
    state: online === 'in-game' ? 'online' : online === 'online' ? 'online' : 'offline',
    game: game || null,
    gameId: link ? link[1] : null,
    stateMessage: unhtml(xmlTag(x, 'stateMessage')),
    priv: xmlTag(x, 'privacyState') !== 'public',
    memberSince: unhtml(xmlTag(x, 'memberSince')),
    location: unhtml(xmlTag(x, 'location')),
    realname: unhtml(xmlTag(x, 'realname')),
    summary: unhtml(xmlTag(x, 'summary')),
    headline: unhtml(xmlTag(x, 'headline')),
    level: null,
    mostPlayed: most,
  };
  xmlCache.set(id, { at: Date.now(), data });
  return data;
}

/** The friends the Steam client keeps for this account on this PC (localconfig.vdf), with their public status. */
async function localFriendsList(account) {
  const root = await steamPath();
  const own = String(BigInt(account.steamid) - STEAMID64_BASE);
  let fr = {};
  try {
    const cfg = parseVdf(await fsp.readFile(path.join(root, 'userdata', own, 'config', 'localconfig.vdf'), 'utf8'));
    fr = lower(lower(cfg.UserLocalConfigStore).friends) || {};
  } catch {
    return { configured: true, status: 'ok', available: true, friends: [], online: 0, updated: Date.now(), source: 'local' };
  }
  const base = [];
  for (const [k, v] of Object.entries(fr)) {
    if (!/^\d+$/.test(k) || k === own || !v || typeof v !== 'object') continue;
    const f = lower(v);
    const hash = /^[0-9a-f]{40}$/i.test(f.avatar || '') && !/^0+$/.test(f.avatar) ? f.avatar : null;
    base.push({ id: String(BigInt(k) + STEAMID64_BASE), name: f.name || k, avatar: hash ? `/api/steam/avatar/${hash.toLowerCase()}` : null, state: 'offline', game: null, gameId: null });
  }
  // Their status from their public profiles, a few at a time.
  let i = 0;
  const work = async () => {
    while (i < base.length) {
      const f = base[i++];
      try {
        const p = await publicProfile(f.id);
        Object.assign(f, { name: p.name || f.name, avatar: p.avatar || f.avatar, state: p.state, game: p.game, gameId: p.gameId, stateMessage: p.stateMessage });
      } catch {}
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  base.sort((a, b) => (a.state === 'offline') - (b.state === 'offline') || !!b.game - !!a.game || a.name.localeCompare(b.name));
  return { configured: true, status: 'ok', available: true, friends: base, online: base.filter((f) => f.state !== 'offline').length, updated: Date.now(), source: 'local' };
}

/* ---------- Friends (needs the user's Steam Web API key) ---------- */

const PERSONA = { 0: 'offline', 1: 'online', 2: 'busy', 3: 'away', 4: 'snooze', 5: 'online', 6: 'online' };
async function friends() {
  const account = await activeAccount();
  const config = await readJson(configFile(), {});
  if (!account) return { configured: false, status: 'unconfigured', friends: [], online: 0 };
  if (!config.apiKey) return localFriendsList(account);
  const k = encodeURIComponent(config.apiKey);
  try {
    const fl = JSON.parse((await request(`https://api.steampowered.com/ISteamUser/GetFriendList/v1/?key=${k}&steamid=${account.steamid}&relationship=friend&format=json`)).body.toString());
    const ids = (fl.friendslist?.friends || []).map((f) => f.steamid);
    const list = [];
    for (let i = 0; i < ids.length; i += 100) {
      const ps = JSON.parse((await request(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${k}&steamids=${ids.slice(i, i + 100).join(',')}&format=json`)).body.toString());
      for (const p of ps.response?.players || []) {
        list.push({
          id: p.steamid, name: p.personaname, avatar: p.avatarfull || p.avatarmedium || null,
          state: PERSONA[p.personastate] || 'online', game: p.gameextrainfo || null, gameId: p.gameid || null,
          lastOnline: (p.lastlogoff || 0) * 1000,
        });
      }
    }
    list.sort((a, b) => (a.state === 'offline') - (b.state === 'offline') || !!b.game - !!a.game || a.name.localeCompare(b.name));
    return { configured: true, status: 'ok', available: true, friends: list, online: list.filter((f) => f.state !== 'offline').length, updated: Date.now() };
  } catch (e) {
    return { configured: true, status: 'error', friends: [], online: 0, error: 'Steam did not answer. Try again in a moment.' };
  }
}

/* ---------- Power: sleep, turn off, restart, and a turn-off timer ---------- */

function power(action) {
  if (process.platform !== 'win32') return false;
  const run = (cmd, args) => spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  if (action === 'sleep') run('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']);
  else if (action === 'shutdown') run('shutdown', ['/s', '/t', '0']);
  else if (action === 'restart') run('shutdown', ['/r', '/t', '0']);
  else return false;
  return true;
}
let offTimer = null; // { at }
function setOffTimer(minutes) {
  if (process.platform !== 'win32') return null;
  spawn('shutdown', ['/a'], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
  offTimer = null;
  if (minutes > 0) {
    // Windows itself counts down (and warns), so it works even if SS5 closes.
    setTimeout(() => spawn('shutdown', ['/s', '/t', String(Math.round(minutes * 60))], { stdio: 'ignore', windowsHide: true }), 400);
    offTimer = { at: Date.now() + minutes * 60000 };
  }
  return offTimer;
}

/* ---------- News for a game (no key needed) ---------- */

async function gameNews(appid) {
  const r = JSON.parse((await request(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${appid}&count=5&maxlength=240&format=json`)).body.toString());
  return (r.appnews?.newsitems || []).map((n) => ({ title: n.title, url: n.url, date: (n.date || 0) * 1000, text: String(n.contents || '').replace(/<[^>]+>|\[[^\]]+\]/g, '').trim(), feed: n.feedlabel || '' }));
}

/* ---------- Achievements: Steam's list, your unlocks and how rare each one is ---------- */

const achCache = new Map(); // `${steamid}|${appid}|${lang}` -> { at, data }
const xmlText = (s, tag) => {
  const m = new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(s);
  return m ? m[1].trim() : '';
};
async function achievements(appid, lang = 'english', refresh = false) {
  const account = await activeAccount();
  const steamid = account && account.steamid;
  const config = await readJson(configFile(), {});
  const key = `${steamid}|${appid}|${lang}`;
  const hit = achCache.get(key);
  if (hit && !refresh && Date.now() - hit.at < 5 * 60000) return hit.data;

  // How many Steam players have each one (no key needed).
  const rarity = new Map();
  try {
    const r = await request(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}&format=json`);
    for (const a of JSON.parse(r.body.toString()).achievementpercentages?.achievements || []) rarity.set(String(a.name).toLowerCase(), Number(a.percent));
  } catch {}

  let list = [];
  let known = false;
  let error = null;
  if (config.apiKey && steamid) {
    // With the user's own key: the full list (hidden ones included) and the unlocks.
    try {
      const k = encodeURIComponent(config.apiKey);
      const schema = JSON.parse((await request(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${k}&appid=${appid}&l=${encodeURIComponent(lang)}&format=json`)).body.toString());
      const defs = schema.game?.availableGameStats?.achievements || [];
      let mine = new Map();
      try {
        const p = JSON.parse((await request(`https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${k}&steamid=${steamid}&appid=${appid}&format=json`)).body.toString());
        if (p.playerstats?.success) {
          known = true;
          mine = new Map((p.playerstats.achievements || []).map((a) => [a.apiname, a]));
        }
      } catch {}
      list = defs.map((d) => ({
        id: d.name, name: d.displayName || d.name, desc: d.description || '', icon: d.icon || null, iconGray: d.icongray || null,
        hidden: !!d.hidden, achieved: !!mine.get(d.name)?.achieved, time: (mine.get(d.name)?.unlocktime || 0) * 1000,
      }));
    } catch (e) {
      error = 'Steam did not answer.';
    }
  }
  if (!list.length && steamid) {
    // No key: the profile's public achievements page.
    try {
      const xml = (await request(`https://steamcommunity.com/profiles/${steamid}/stats/${appid}/achievements/?xml=1&l=${encodeURIComponent(lang)}`)).body.toString();
      const items = xml.match(/<achievement\b[\s\S]*?<\/achievement>/g) || [];
      if (items.length) known = true;
      list = items.map((a) => ({
        id: xmlText(a, 'apiname'), name: xmlText(a, 'name'), desc: xmlText(a, 'description'),
        icon: xmlText(a, 'iconClosed') || null, iconGray: xmlText(a, 'iconOpen') || null, hidden: false,
        achieved: /closed="1"/.test(a), time: Number(xmlText(a, 'unlockTimestamp') || 0) * 1000,
      }));
      if (!items.length && /private/i.test(xml)) error = 'Your Steam game details are private. Make them public on Steam, or add a Steam Web API key in Settings › Users and Accounts.';
    } catch {}
  }
  for (const a of list) if (rarity.has(String(a.id).toLowerCase())) a.rarity = rarity.get(String(a.id).toLowerCase());
  const unlocked = list.filter((a) => a.achieved).length;
  const data = { appId: String(appid), known, total: list.length, unlocked, percent: list.length ? Math.floor((unlocked / list.length) * 100) : 0, list, error };
  achCache.set(key, { at: Date.now(), data });
  return data;
}

async function ownedGames(steamid, key) {
  if (!steamid || !key) return null;
  const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(key)}&steamid=${steamid}&include_appinfo=1&include_played_free_games=1&format=json`;
  const r = await request(url);
  if (r.status !== 200) throw new Error(r.status === 401 || r.status === 403 ? 'The Steam Web API key was refused.' : `Steam answered ${r.status}.`);
  return JSON.parse(r.body.toString()).response?.games || [];
}

async function library() {
  const account = await activeAccount();
  const config = await readJson(configFile(), {});
  const steamid = account && account.steamid;
  const local = await localSteam(steamid);
  const apps = new Map(); // appid -> partial game
  const put = (appid, patch) => apps.set(appid, { ...(apps.get(appid) || { appid }), ...patch });
  let ownedError = null;
  try {
    for (const g of (await ownedGames(steamid, config.apiKey)) || []) {
      put(g.appid, { name: g.name, playtime: g.playtime_forever || 0, lastPlayed: (g.rtime_last_played || 0) * 1000, owned: true });
    }
  } catch (e) {
    ownedError = String(e.message || e);
  }
  for (const appid of local.library) put(appid, { owned: true });
  for (const [appid, p] of local.played) put(appid, { playtime: Math.max(p.playtime, apps.get(appid)?.playtime || 0), lastPlayed: Math.max(p.lastPlayed, apps.get(appid)?.lastPlayed || 0) });
  for (const [appid, i] of local.installed) put(appid, { installed: i.complete, name: apps.get(appid)?.name || i.name, sizeOnDisk: i.sizeOnDisk });
  for (const id of NOT_GAMES) apps.delete(id);

  const meta = await storeItems([...apps.keys()]);
  const games = [];
  for (const a of apps.values()) {
    const m = meta[a.appid] || {};
    // type 0 is a game on the store; tools, soundtracks, videos etc. are left out.
    if (m.ok && m.type !== 0 && m.type !== null) continue;
    const name = a.name || m.name;
    if (!name) continue; // played once but unknown everywhere (delisted test apps…)
    games.push({
      id: `steam-${a.appid}`,
      name,
      source: 'steam',
      steamAppId: String(a.appid),
      category: 'game',
      installed: !!a.installed,
      sizeOnDisk: a.sizeOnDisk || 0,
      favorite: false,
      hidden: false,
      steamPlaytime: a.playtime || 0,
      steamLastPlayed: a.lastPlayed || 0,
      art: { logo: 'logo', hero: 'hero', capsule: 'capsule', banner: 'banner', icon: 'icon' },
      screenshots: [],
      meta: { description: m.description || '', publisher: m.publisher || '', developer: m.developer || '' },
    });
  }
  games.sort((x, y) => y.steamLastPlayed - x.steamLastPlayed || x.name.localeCompare(y.name));
  return { games, steamFound: local.found, hasKey: !!config.apiKey, ownedError };
}

/* ---------------------------------------------------------------- */
/* Installs: Steam does the work; its app manifests say how far along */
/* ---------------------------------------------------------------- */

const pendingInstalls = new Map(); // appid -> asked at (ms), until Steam writes its manifest
const rates = new Map(); // appid -> { t, bytes, speed }

async function downloads() {
  const local = await localSteam(null);
  const items = [];
  const now = Date.now();
  for (const [appid, i] of local.installed) {
    const updating = (i.flags & 2) === 2 || (i.flags & 1024) === 1024;
    if (i.complete && !updating) continue;
    pendingInstalls.delete(appid);
    const total = i.toDownload;
    const done = Math.min(i.downloaded, total || i.downloaded);
    const running = (i.flags & 1024) === 1024;
    // Speed: bytes since the last look, smoothed.
    const r = rates.get(appid);
    let speed = r ? r.speed : 0;
    if (r && now > r.t && done >= r.bytes) {
      const inst = ((done - r.bytes) * 1000) / (now - r.t);
      speed = r.speed ? r.speed * 0.6 + inst * 0.4 : inst;
    }
    rates.set(appid, { t: now, bytes: done, speed });
    const downloadedAll = total > 0 && done >= total;
    const installing = running && downloadedAll && i.toStage > 0 && i.staged < i.toStage;
    const status = !running ? 'paused' : installing ? 'installing' : total === 0 ? 'starting' : 'downloading';
    items.push({
      appid: String(appid),
      gameId: `steam-${appid}`,
      source: 'steam',
      install: !i.complete,
      status,
      phase: status === 'starting' ? 'preparing' : undefined,
      total,
      done,
      stageTotal: i.toStage,
      staged: i.staged,
      speed: status === 'downloading' ? Math.round(speed) : 0,
      eta: status === 'downloading' && speed > 0 ? Math.round((total - done) / speed) : 0,
      steamRunning: true,
      name: i.name,
    });
  }
  for (const [appid, at] of pendingInstalls) {
    if (now - at > 15 * 60 * 1000) { pendingInstalls.delete(appid); continue; }
    items.push({ appid: String(appid), gameId: `steam-${appid}`, source: 'steam', install: true, status: 'starting', phase: 'confirm', total: 0, done: 0, steamRunning: true });
  }
  return { items, available: local.found };
}

/* ---------------------------------------------------------------- */
/* Steam sign-in (OpenID 2.0)                                        */
/* ---------------------------------------------------------------- */

function loginUrl(origin, via) {
  const p = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': `${origin}/api/steam/return${via === 'browser' ? '?via=browser' : ''}`,
    'openid.realm': origin,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return `${STEAM_OPENID}?${p}`;
}

async function verifyReturn(origin, query) {
  if (query.get('openid.mode') !== 'id_res') throw new Error('Sign-in was cancelled.');
  if (!String(query.get('openid.return_to') || '').startsWith(`${origin}/api/steam/return`)) throw new Error('Unexpected return address.');
  if (query.get('openid.op_endpoint') !== STEAM_OPENID) throw new Error('Unexpected OpenID provider.');
  const claimed = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(query.get('openid.claimed_id') || '');
  if (!claimed) throw new Error('No Steam ID in the answer.');
  // Ask Steam itself whether this answer is genuine.
  const check = new URLSearchParams(query);
  check.set('openid.mode', 'check_authentication');
  const body = check.toString();
  const r = await request(STEAM_OPENID, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
  });
  if (!/is_valid\s*:\s*true/.test(r.body.toString())) throw new Error('Steam did not confirm the sign-in.');
  return claimed[1];
}

async function profile(steamid) {
  const out = { steamid, name: 'Player', avatar: null };
  try {
    const xml = (await request(`https://steamcommunity.com/profiles/${steamid}/?xml=1`)).body.toString();
    const tag = (t) => (new RegExp(`<${t}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${t}>`).exec(xml) || [])[1];
    out.name = (tag('steamID') || out.name).trim();
    const avatarUrl = tag('avatarFull') || tag('avatarMedium');
    if (avatarUrl && /^https:\/\/[a-z0-9.-]*steamstatic\.com\//.test(avatarUrl)) {
      const img = await request(avatarUrl, { max: 1024 * 1024 });
      if (img.status === 200) out.avatar = `data:${imageType(img.body)};base64,${img.body.toString('base64')}`;
    }
  } catch {}
  return out;
}

function launchSteamUrl(url) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

/* ---------------------------------------------------------------- */
/* HTTP                                                              */
/* ---------------------------------------------------------------- */

function donePage(title, text) {
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>SS5 - ${esc(title)}</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#0b0f1a;color:#fff;font:16px Segoe UI,Arial,sans-serif}
div{text-align:center}h1{font-weight:300;font-size:32px;margin:0 0 12px}p{opacity:.7}</style></head>
<body><div><h1>${esc(title)}</h1><p>${esc(text)}</p></div><script>setTimeout(()=>window.close(),2500)</script></body></html>`;
}

async function api(req, res, url) {
  const p = url.pathname;
  let m0;
  if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });

  // via=browser: the app sent the sign-in to the normal browser; it ends there on a short page.
  if (p === '/api/steam/login') return send(res, 302, '', 'text/plain', { Location: loginUrl(originOf(req), url.searchParams.get('via')) });

  if (p === '/api/steam/return') {
    const viaBrowser = url.searchParams.get('via') === 'browser';
    try {
      const steamid = await verifyReturn(originOf(req), url.searchParams);
      const acc = await profile(steamid);
      const a = await loadAccounts();
      const now = Date.now();
      a.accounts = [...a.accounts.filter((x) => x.steamid !== steamid), { ...acc, signedInAt: now, refreshedAt: now }];
      a.active = steamid;
      a.lastSignIn = now;
      await saveAccounts(a);
      if (viaBrowser) return send(res, 200, donePage(`Signed in as ${acc.name}`, 'You can close this tab and go back to SS5.'), 'text/html; charset=utf-8');
      return send(res, 302, '', 'text/plain', { Location: '/?steam=ok' });
    } catch (e) {
      const msg = String(e.message || e);
      if (viaBrowser) return send(res, 200, donePage('Steam sign-in failed', msg), 'text/html; charset=utf-8');
      return send(res, 302, '', 'text/plain', { Location: `/?steam=error&msg=${encodeURIComponent(msg)}` });
    }
  }

  if (p === '/api/steam/me') {
    const a = await loadAccounts();
    // Keep names and pictures as they are on Steam now (at most every few hours).
    let changed = false;
    for (const [i, x] of a.accounts.entries()) {
      if (Date.now() - (x.refreshedAt || x.signedInAt || 0) < 3 * 3600 * 1000) continue;
      const fresh = await profile(x.steamid);
      if (fresh.name !== 'Player' || fresh.avatar) a.accounts[i] = { ...x, ...fresh, avatar: fresh.avatar || x.avatar, refreshedAt: Date.now() };
      else a.accounts[i] = { ...x, refreshedAt: Date.now() };
      changed = true;
    }
    if (changed) await saveAccounts(a).catch(() => {});
    const config = await readJson(configFile(), {});
    const account = a.accounts.find((x) => x.steamid === a.active) || null;
    return send(res, 200, { account: publicAccount(account), accounts: a.accounts.map(publicAccount), lastSignIn: a.lastSignIn || 0, hasKey: !!config.apiKey });
  }

  m0 = /^\/api\/steam\/(use|remove)\/(\d{17})$/.exec(p);
  if (m0 && req.method === 'POST') {
    const a = await loadAccounts();
    if (!a.accounts.some((x) => x.steamid === m0[2])) return send(res, 404, { error: 'No such account.' });
    if (m0[1] === 'use') a.active = m0[2];
    else {
      // Forget the account in SS5: its name, picture and sign-in. (Steam itself is not affected.)
      a.accounts = a.accounts.filter((x) => x.steamid !== m0[2]);
      if (a.active === m0[2]) a.active = a.accounts[0] ? a.accounts[0].steamid : null;
    }
    await saveAccounts(a);
    return send(res, 200, { ok: true, active: a.active, count: a.accounts.length });
  }

  if (p === '/api/steam/logout' && req.method === 'POST') {
    const a = await loadAccounts();
    a.accounts = a.accounts.filter((x) => x.steamid !== a.active);
    a.active = a.accounts[0] ? a.accounts[0].steamid : null;
    await saveAccounts(a);
    return send(res, 200, { ok: true, active: a.active, count: a.accounts.length });
  }

  if (p === '/api/system/autostart') {
    if (req.method === 'POST') {
      const { on, replaceSteam } = await readBody(req);
      return send(res, 200, await setAutostart(!!on, replaceSteam));
    }
    return send(res, 200, await getAutostart());
  }

  if (p === '/api/system/tweaks' && req.method === 'POST') {
    const body = await readBody(req);
    const c = await readJson(configFile(), {});
    for (const k of ['steamBackground', 'psButtonOnly']) if (k in body) c[k] = !!body[k];
    await writeJson(configFile(), c);
    await applyTweaks();
    if (c.steamBackground) startSteamQuietly().catch(() => {});
    return send(res, 200, { steamBackground: !!c.steamBackground, psButtonOnly: !!c.psButtonOnly });
  }
  // Online status for Steam friends (Users and Accounts › Online Status).
  m0 = /^\/api\/steam\/status\/(online|busy|away|invisible|offline)$/.exec(p);
  if (m0 && req.method === 'POST') {
    launchSteamUrl(`steam://friends/status/${m0[1]}`);
    return send(res, 200, { status: m0[1] });
  }
  if (p === '/api/steam/friends') return send(res, 200, await friends());
  m0 = /^\/api\/steam\/profile\/(\d{17})$/.exec(p);
  if (m0) { try { return send(res, 200, await publicProfile(m0[1], 30000)); } catch { return send(res, 404, { error: 'This profile is private or Steam did not answer.' }); } }
  if (p === '/api/system/storage') return send(res, 200, await storageInfo());
  if (p === '/api/system/phone') {
    const config = await readJson(configFile(), {});
    if (req.method === 'POST') {
      const { on } = await readBody(req);
      config.phoneCompanion = !!on;
      await writeJson(configFile(), config);
      if (on) await startPhone(); else stopPhone();
    }
    const c = await readJson(configFile(), {});
    return send(res, 200, { on: !!phoneServer, url: phoneServer ? phoneUrl(c) : '' });
  }
  if (p === '/api/system/usage') return send(res, 200, usage());
  m0 = /^\/api\/steam\/store\/(\d+)$/.exec(p);
  if (m0) {
    const cc = /^[a-z]{2}$/i.test(url.searchParams.get('cc') || '') ? url.searchParams.get('cc') : 'pt';
    try { return send(res, 200, await storeInfo(m0[1], cc)); } catch { return send(res, 200, { error: 'The Steam Store did not answer.' }); }
  }
  // Settings backup in Documents (Settings › System › Backup).
  if (p === '/api/system/backup') {
    const file = path.join(os.homedir(), 'Documents', 'SS5 Backup.json');
    if (req.method === 'POST') {
      const body = await readBody(req, 4 * 1024 * 1024);
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.writeFile(file, JSON.stringify({ savedAt: Date.now(), data: body.data || {} }, null, 2));
      return send(res, 200, { ok: true, file });
    }
    try { return send(res, 200, JSON.parse(await fsp.readFile(file, 'utf8'))); } catch { return send(res, 404, { error: 'No backup found in Documents.' }); }
  }
  m0 = /^\/api\/steam\/friend\/(chat|profile)\/(\d{17})$/.exec(p);
  if (m0 && req.method === 'POST') {
    launchSteamUrl(m0[1] === 'chat' ? `steam://friends/message/${m0[2]}` : `steam://url/SteamIDPage/${m0[2]}`);
    return send(res, 200, { ok: true });
  }
  m0 = /^\/api\/system\/power\/(sleep|shutdown|restart)$/.exec(p);
  if (m0 && req.method === 'POST') return send(res, 200, { ok: power(m0[1]) });
  if (p === '/api/system/off-timer') {
    if (req.method === 'POST') {
      const { minutes } = await readBody(req);
      return send(res, 200, { timer: setOffTimer(Math.max(0, Math.min(600, Number(minutes) || 0))) });
    }
    return send(res, 200, { timer: offTimer && offTimer.at > Date.now() ? offTimer : null });
  }
  m0 = /^\/api\/steam\/news\/(\d+)$/.exec(p);
  if (m0) {
    try { return send(res, 200, { news: await gameNews(m0[1]) }); } catch { return send(res, 200, { news: [] }); }
  }
  // Steam's own tools for a game: uninstall and verify files (Steam asks to confirm).
  m0 = /^\/api\/steam\/(uninstall|validate)\/(\d+)$/.exec(p);
  if (m0 && req.method === 'POST') {
    launchSteamUrl(`steam://${m0[1]}/${m0[2]}`);
    return send(res, 200, { ok: true });
  }
  m0 = /^\/api\/steam\/achievements\/(\d+)$/.exec(p);
  if (m0) {
    const lang = /^[a-z]+$/.test(url.searchParams.get('lang') || '') ? url.searchParams.get('lang') : 'english';
    return send(res, 200, await achievements(m0[1], lang, url.searchParams.get('refresh') === '1'));
  }
  // Open a game's install folder in Explorer.
  m0 = /^\/api\/steam\/folder\/(\d+)$/.exec(p);
  if (m0 && req.method === 'POST') {
    const info = (await localSteam(null)).installed.get(Number(m0[1]));
    if (!info || !info.dir || !fs.existsSync(info.dir)) return send(res, 404, { error: 'This game is not installed on this PC.' });
    spawn('explorer', [info.dir], { detached: true, stdio: 'ignore' }).unref();
    if (WINDOW && WINDOW.minimize) WINDOW.minimize();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/steam/running') return send(res, 200, { appid: await runningAppId() });

  // The SS5 window (only in the app): out of the way for a game, back for the home screen.
  m0 = /^\/api\/window\/(hide|show|minimize)$/.exec(p);
  if (m0 && req.method === 'POST') {
    if (WINDOW && WINDOW[m0[1]]) WINDOW[m0[1]]();
    return send(res, 200, { ok: !!WINDOW });
  }

  if (p === '/api/steam/key' && req.method === 'POST') {
    const { key } = await readBody(req);
    const config = await readJson(configFile(), {});
    if (key === null || key === '') delete config.apiKey;
    else if (/^[0-9A-F]{32}$/i.test(String(key))) config.apiKey = String(key).toUpperCase();
    else return send(res, 400, { error: 'A Steam Web API key is 32 letters and digits.' });
    await writeJson(configFile(), config);
    return send(res, 200, { ok: true, hasKey: !!config.apiKey });
  }

  if (p === '/api/steam/games') return send(res, 200, await library());

  // Friends' pictures, fetched from Steam's avatar server (the page may only show images from here).
  let mA = /^\/api\/steam\/avatar\/([0-9a-f]{40})$/.exec(p);
  if (mA) {
    let img = avatarCache.get(mA[1]);
    if (!img) {
      try {
        const r = await request(`https://avatars.steamstatic.com/${mA[1]}_full.jpg`, { max: 1024 * 1024 });
        if (r.status === 200 && /^image\//.test(r.headers['content-type'] || '')) { img = r.body; avatarCache.set(mA[1], img); if (avatarCache.size > 500) avatarCache.delete(avatarCache.keys().next().value); }
      } catch {}
    }
    if (!img) return send(res, 404, { error: 'No picture' });
    return send(res, 200, img, imageType(img), { 'Cache-Control': 'public, max-age=86400' });
  }

  let m = /^\/api\/steam\/art\/(\d{1,10})\/(capsule|hero|logo|banner|icon)$/.exec(p);
  if (m) {
    const img = await art(Number(m[1]), m[2]);
    if (!img) return send(res, 404, { error: 'No art' });
    return send(res, 200, img, imageType(img), { 'Cache-Control': 'public, max-age=604800' });
  }

  if (p === '/api/steam/downloads') return send(res, 200, await downloads());

  m = /^\/api\/steam\/(launch|install)\/(\d{1,10})$/.exec(p);
  if (m && req.method === 'POST') {
    if (m[1] === 'install') pendingInstalls.set(Number(m[2]), Date.now());
    if (m[1] === 'launch') {
      await launchGame(m[2]);
      // The game comes to the front; SS5 steps aside (back with the PS shortcut).
      if (WINDOW && WINDOW.minimize) setTimeout(() => WINDOW.minimize(), 1500);
    } else launchSteamUrl(`steam://install/${m[2]}`);
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

async function staticFile(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  const dataDir = path.normalize(DATA_DIR + path.sep);
  // Inside the site only; never the data folder, the server or the packaging files.
  // (Checked on the path inside the site: the packaged app itself lives under dist\.)
  const inside = path.relative(ROOT, file).split(path.sep).join('/');
  if (!file.startsWith(ROOT + path.sep) || file.startsWith(dataDir) || /^(node_modules|dist|data|\.git)(\/|$)/.test(inside) || /^(server|electron-main)\.js$|^package(-lock)?\.json$/.test(inside)) {
    return send(res, 404, 'Not found', 'text/plain');
  }
  try {
    const st = await fsp.stat(file);
    if (!st.isFile()) throw new Error();
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
}

function start({ port = 5577, dataDir = null, host = '127.0.0.1', autostartCommand, windowControl = null } = {}) {
  if (dataDir) DATA_DIR = dataDir;
  WINDOW = windowControl;
  // node server.js: Windows runs start.bat (the server and the browser).
  AUTOSTART_COMMAND = autostartCommand !== undefined ? autostartCommand : `"${path.join(ROOT, 'start.bat')}"`;
  repairAutostart().catch(() => {});
  applyTweaks().catch(() => {});
  readJson(configFile(), {}).then((c) => c.phoneCompanion && startPhone()).catch(() => {});
  readJson(configFile(), {}).then((c) => c.replaceSteam && startSteamQuietly()).catch(() => {});
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else await staticFile(req, res, url);
    } catch (e) {
      if (!res.headersSent) send(res, 500, { error: String(e.message || e) });
      else res.end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

module.exports = { start };

if (require.main === module) {
  const port = Number(process.argv[2]) || 5577;
  start({ port }).then(
    () => console.log(`SS5 running at http://127.0.0.1:${port}/  (Ctrl+C to stop)`),
    (e) => {
      console.error(e.code === 'EADDRINUSE' ? `A porta ${port} ja esta ocupada.` : e);
      process.exit(1);
    }
  );
}
