// Declarative settings tree: categories → sections → items.

import { toggleShortcuts } from '../extras2.js';
import { openTools, photoMode, fireworks } from '../extras3.js';
import { api, state, refreshInfo, pushNotification, setSetting, isInstalled } from '../state.js';
import { fmtBytes, escapeHtml } from '../util.js';
import { confirmDialog, optionsMenu, infoDialog, textDialog } from '../ui/dialogs.js';
import { openControllerTest } from '../extras.js';
import { update, loadUpdate, checkUpdate, downloadUpdate, installUpdate, updateStatus } from '../updates.js';
import { ytdlp, loadYtdlp } from '../thememusic.js';
import { AVATARS } from '../ui/avatar.js';
import { guideCategory } from './guide.js';
import { openSoundStore } from './soundstore.js';
import { withBuiltinPacks } from '../sound.js';
import { exploreBackgroundList, exploreBackgrounds } from '../ps5media.js';
import { APPEARANCES, appearance, designBannerOn } from '../appearance.js';
import { openGallery } from './gallery.js';
import { emit, on } from '../state.js';
import { LANGUAGES } from '../i18n.js';
import { activeProfileId, pickProfileImage, updateProfile } from '../profiles.js';
import { connectedPads } from '../input.js';
import { refreshDualsense, modelName, powerLabel, batteryText, connectionLabel } from '../dualsense.js';
import { loadStorage, loadCaptureSize, storageItems } from './storage.js';
import { browseFiles, addGameFolder, addGameFiles, showFolder } from '../ui/filebrowser.js';
import { loadEmulators, emulatorItems } from './emulators.js';
import { loadEncoders, encoderItems } from './captureEncoders.js';
import {
  sys,
  setVolume,
  setMute,
  setBrightness,
  setNightLight,
  loadHdr,
  setHdr,
  hdrDisplays,
  loadBluetooth,
  setBluetooth,
  connectDevice,
  unpairDevice,
  startScan,
  stopScan,
  pairDevice,
  deviceIcon,
  deviceStatus,
  loadOutputs,
  outputLabel,
  outputIcon,
  setOutput,
  loadInputs,
  inputIcon,
  setInput,
} from '../system.js';
import { party, loadDiscord, discordSetup, discordConnect, discordDisconnect, discordForget, statusText } from '../discord.js';
import { steam, loadFriends, setFriendsKey, forgetFriendsKey } from '../steamfriends.js';
import { t } from '../i18n.js';

const onOff = (key, label, desc) => ({ type: 'toggle', key, label, desc });
// A switch that is on until it is turned off (Extras).
const onByDefault = (key, label, desc) => ({ type: 'toggle', key, label, desc, get: () => state.settings[key] !== false, set: (v) => setSetting(key, v) });


let gpuMenuBusy = false;
async function chooseLauncherGpu(anchor) {
  if (gpuMenuBusy) return;
  gpuMenuBusy = true;
  try {
    const current = await api.getGpuPreference();
    if (!current.supported) {
      await infoDialog({ title: 'Launcher GPU', html: escapeHtml(t('GPU preference selection is available on Windows only.')) });
      return;
    }
    const choice = await optionsMenu({
      title: 'Launcher GPU',
      anchor,
      index: current.preference,
      items: ['Let Windows decide', 'Power saving', 'High performance'].map((label, id) => ({
        id, label, checked: id === current.preference,
      })),
    });
    if (!choice || choice.id === current.preference) return;
    await api.setGpuPreference(choice.id);
    await infoDialog({
      title: 'GPU preference saved',
      html: escapeHtml(t('Fully close and reopen the launcher to apply this change. Keep Hardware Acceleration enabled to use GPU rendering. This setting applies to the launcher, not your games.')),
    });
  } catch (error) {
    const msg = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    await infoDialog({ title: 'Could not change GPU preference', html: escapeHtml(t(msg)) });
  } finally {
    gpuMenuBusy = false;
  }
}

function deviceMenu(d, anchor) {
  const items = [];
  if (d.audio) {
    items.push(
      d.connected
        ? { label: 'Disconnect', icon: 'close', run: () => connectDevice(d, false) }
        : { label: 'Connect', icon: 'link', run: () => connectDevice(d, true) }
    );
  } else {
    items.push({
      label: d.connected ? 'Connected' : 'Turn the device on to connect it',
      icon: d.connected ? 'check' : 'info',
      disabled: true,
    });
  }
  items.push({
    label: 'Forget Device',
    icon: 'trash',
    danger: true,
    run: async () => {
      if (await confirmDialog({ title: t('Forget {name}?', { name: d.name }), message: 'You will need to pair it again to use it with this PC.', confirmLabel: 'Forget', danger: true })) {
        await unpairDevice(d);
      }
    },
  });
  return optionsMenu({ title: d.name, anchor, items });
}

function discordItems() {
  const st = party.state;
  const items = [{ type: 'info', label: 'Status', value: statusText(st), valueClass: st && st.status === 'ready' ? 'ok' : '' }];
  items.push(
    {
      type: 'text',
      label: 'Client ID',
      placeholder: 'From the Discord Developer Portal',
      get: () => (party.state && party.state.clientId) || '',
      set: (v) => discordSetup({ clientId: v }),
    },
    {
      type: 'text',
      label: 'Client Secret',
      secret: true,
      placeholder: 'From the Discord Developer Portal',
      get: () => (party.state && party.state.configured ? 'saved-secret' : ''),
      set: (v) => (v ? discordSetup({ secret: v }) : null),
    }
  );
  if (st && st.configured) {
    if (st.status === 'ready') items.push({ type: 'action', icon: 'close', label: 'Disconnect', run: () => discordDisconnect() });
    else if (st.status === 'connecting' || st.status === 'authorizing') items.push({ type: 'action', icon: 'party', label: 'Connecting…', disabled: true });
    else items.push({ type: 'action', icon: 'link', label: st.authorized ? 'Reconnect to Discord' : 'Connect to Discord', run: () => discordConnect() });
  }
  items.push({ type: 'action', icon: 'external', label: 'Open Discord Developer Portal', run: () => api.openExternal('https://discord.com/developers/applications') });
  if (st && st.configured) {
    items.push({
      type: 'action',
      icon: 'trash',
      label: 'Remove Discord Setup',
      danger: true,
      run: async () => {
        if (await confirmDialog({ title: 'Remove the Discord setup?', message: 'The Client ID, secret and sign-in are deleted from this PC.', confirmLabel: 'Remove', danger: true })) await discordForget();
      },
    });
  }
  items.push({
    type: 'note',
    label:
      'One-time setup: in the Discord Developer Portal create a New Application (any name). Under OAuth2, copy the Client ID and reset/copy the Client Secret, and add the redirect http://localhost. Enter both here and choose Connect — Discord asks you to authorize the launcher. Only you can use this application, which is what lets it control your voice.',
  });
  return items;
}

/** Download yt-dlp (its progress shows in Settings › Sound › Game Theme Music). True once it's there. */
async function downloadYtdlp() {
  try {
    ytdlp.state = await api.ytdlpInstall();
    return true;
  } catch (err) {
    pushNotification({ error: true, title: 'Can’t download yt-dlp', body: String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), icon: 'info', kind: 'system', template: 'A' });
    return false;
  }
}

/** Turn game theme music on (downloading yt-dlp first if it isn't there) or off. */
async function setThemeMusic(on) {
  if (!on) return setSetting('themeMusic', false);
  if (!(ytdlp.state && ytdlp.state.installed)) {
    const ok = await confirmDialog({
      title: 'Download yt-dlp?',
      message: 'Theme music is found on YouTube with yt-dlp, a free open-source program. It is downloaded once from its GitHub page (about 17 MB) and kept up to date by the launcher. Each game’s music is downloaded the first time it plays.',
      confirmLabel: 'Download',
    });
    if (!ok || !(await downloadYtdlp())) return;
  }
  await setSetting('themeMusic', true);
}

/** Settings › Sound › Game Theme Music. */
function themeMusicItems() {
  const y = ytdlp.state;
  const installed = !!(y && y.installed);
  const items = [
    { type: 'toggle', label: 'Game Theme Music', desc: 'Play a game’s theme music when you select it.', get: () => state.settings.themeMusic === true && installed, set: (v) => setThemeMusic(v), disabled: !!(y && y.installing) },
    { type: 'range', key: 'themeMusicVolume', label: 'Theme Music Volume', min: 0, max: 100, step: 5, unit: '%' },
  ];
  if (y && y.installing) items.push({ type: 'info', label: 'yt-dlp', value: t('Downloading… {p}%', { p: Math.round((y.progress || 0) * 100) }) });
  else if (!installed) {
    // The program theme music needs, without turning the music on yet (the switch above does that).
    items.push({ type: 'action', icon: 'download', label: 'Download yt-dlp', value: (y && y.error) || 'About 17 MB', run: () => downloadYtdlp() });
  } else {
    items.push(
      { type: 'info', label: 'yt-dlp', value: y.version || '' },
      {
        type: 'action',
        icon: 'trash',
        label: 'Remove yt-dlp',
        run: async () => {
          if (!(await confirmDialog({ title: 'Remove yt-dlp?', message: 'Game theme music turns off. Turning it on again downloads yt-dlp again.', confirmLabel: 'Remove', danger: true }))) return;
          await setSetting('themeMusic', false);
          ytdlp.state = await api.ytdlpRemove();
        },
      }
    );
  }
  // Every installed game's theme, found and downloaded now instead of when it's first selected.
  const f = ytdlp.fetch;
  if (installed) items.push(onOff('themeMusicNewGames', 'Get Theme Music for New Games', 'Download the theme music of games as they’re added to your library.'));
  if (installed && f && f.running) {
    items.push(
      { type: 'info', label: 'Getting Theme Music', value: t('{done} of {total}', { done: f.done, total: f.total }) + (f.current ? ` · ${f.current}` : '') },
      { type: 'action', icon: 'close', label: f.stopping ? 'Stopping…' : 'Stop', disabled: f.stopping, run: () => api.themeStopFetch() }
    );
  } else if (installed) {
    const count = state.games.filter((g) => isInstalled(g) && g.category !== 'media').length;
    items.push({
      type: 'action',
      icon: 'download',
      label: 'Get Theme Music for All Games',
      value: f && f.total ? t('{found} of {total} found', { found: f.found, total: f.total }) : t('{n} installed games', { n: count }),
      run: () => {
        api.themeFetchAll().catch(() => {});
      },
    });
  }
  if (ytdlp.cacheSize) {
    items.push({
      type: 'action',
      icon: 'trash',
      label: 'Delete Downloaded Theme Music',
      value: fmtBytes(ytdlp.cacheSize),
      run: async () => {
        await api.themeClearCache();
        await loadYtdlp();
      },
    });
  }
  items.push({
    type: 'note',
    label:
      'A game’s theme plays while it’s selected on Home or in its game hub. It’s found on YouTube with yt-dlp, and each song is downloaded once (the launcher keeps up to 1 GB of them). It pauses while another app plays media, and the menu music waits while it plays. Choose another video or your own file in a game’s Options › Theme Music.',
  });
  return items;
}

/** Settings › System › System Software: this launcher's updates from its GitHub Releases page. */
function updateItems() {
  const s = update.state;
  const l = s && s.latest;
  const busy = s && (s.status === 'checking' || s.status === 'downloading' || s.status === 'installing');
  const items = [
    { type: 'info', label: 'Current Version', value: (s && s.current) || state.info.version || '' },
    {
      type: 'action',
      icon: 'refresh',
      label: 'Check for Updates',
      value: updateStatus(s),
      valueClass: s && s.status === 'none' ? 'ok' : '',
      disabled: !!busy,
      run: () => checkUpdate(),
      desc:
        s && s.kind === 'portable' && s.installable
          ? 'Updates come from the Releases page on GitHub. This copy runs from the zip: to install one, the launcher closes, the new files are unpacked over this folder and the launcher starts again. Your settings, library and captures stay.'
          : s && !s.installable
            ? 'Updates come from the Releases page on GitHub. This copy runs from the zip, so a new version is downloaded from there and unpacked over it.'
            : 'Updates come from the Releases page on GitHub. To install one, the launcher closes, the update installs in the background and the launcher starts again. Your settings, library and captures stay.',
    },
  ];
  if (l && (s.status === 'available' || s.status === 'downloading' || s.status === 'error')) {
    items.push({
      type: 'action',
      icon: 'download',
      label: s.installable ? t('Download and Install {v}', { v: l.version }) : t('Download {v} from GitHub', { v: l.version }),
      value: l.size ? `${Math.round(l.size / 1048576)} MB` : '',
      disabled: s.status === 'downloading',
      run: () => downloadUpdate(),
    });
  }
  if (s && s.status === 'ready') {
    items.push({
      type: 'action',
      icon: 'restart',
      label: 'Restart and Install',
      run: async () => {
        if (await confirmDialog({ title: t('Install {v}?', { v: l.version }), message: 'The launcher will close and update, then start again. Your settings and library stay.', confirmLabel: 'Restart and Install' })) installUpdate();
      },
    });
  }
  if (l && l.notes) {
    items.push({
      type: 'action',
      icon: 'info',
      label: t('What’s New in {v}', { v: l.version }),
      run: () => infoDialog({ title: l.name || l.version, html: l.notes.split('\n').map((line) => `<p>${line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])}</p>`).join('') }),
    });
  }
  items.push(onOff('autoUpdateCheck', 'Check for Updates Automatically', 'The launcher will regularly check for the latest version, and let you know when an update is available.'));
  return items;
}

function steamFriendsItems() {
  const st = steam.state;
  const status = !st || !st.configured
    ? 'Not set up'
    : st.status === 'ready'
      ? st.self
        ? t('{name} · {n} friends', { name: st.self.name, n: st.friends.length })
        : t('{n} friends', { n: st.friends.length })
      : st.status === 'loading' || st.status === 'idle'
        ? 'Loading…'
        : st.error || 'Not connected';
  const items = [
    { type: 'info', label: 'Status', value: status, valueClass: st && st.status === 'ready' && !st.error ? 'ok' : '' },
    st && st.source === 'local' ? { type: 'info', label: 'Friends List', value: 'Private: read from Steam on this PC' } : null,
    {
      type: 'text',
      label: 'Steam Web API Key',
      secret: true,
      placeholder: '32 letters and numbers',
      get: () => (steam.state && steam.state.configured ? 'saved-key' : ''),
      set: (v) => (v ? setFriendsKey({ key: v }) : null),
    },
    { type: 'action', icon: 'edit', label: 'Paste Key from Clipboard', run: () => setFriendsKey({ fromClipboard: true }) },
    { type: 'action', icon: 'external', label: 'Open the Steam API Key Page', run: () => api.openExternal('https://steamcommunity.com/dev/apikey') },
  ];
  if (st && st.configured) {
    items.push(
      { type: 'action', icon: 'refresh', label: 'Refresh Friends', run: () => loadFriends({ refresh: true }) },
      {
        type: 'action',
        icon: 'trash',
        label: 'Remove Steam Friends',
        danger: true,
        run: async () => {
          if (await confirmDialog({ title: 'Remove Steam Friends?', message: 'The Steam Web API key is deleted from this PC.', confirmLabel: 'Remove', danger: true })) await forgetFriendsKey();
        },
      }
    );
  }
  items.push({
    type: 'note',
    label:
      'One-time setup for the Friends list in Social: open the Steam API Key page, sign in with your Steam account, register a key (any domain name, for example localhost) and copy it here, or paste it from the clipboard. The launcher only reads which friends are online and what they play with it; it is stored encrypted on this PC. Messages, joining and profiles open in Steam.',
  });
  return items.filter(Boolean);
}

function outputItems() {
  const list = sys.outputs;
  if (list === null) return [{ type: 'header', label: 'Looking for playback devices', busy: true }];
  if (!list.length) return [{ type: 'info', label: 'Playback devices', value: 'None found' }];
  return [
    { type: 'header', label: 'Play Sound Through' },
    ...list.map((d) => ({
      type: 'action',
      icon: outputIcon(d),
      label: outputLabel(d).name,
      value: d.default ? 'In Use' : outputLabel(d).sub,
      valueClass: d.default ? 'ok' : '',
      run: async () => {
        if (d.default) return;
        try {
          await setOutput(d.id);
        } catch (err) {
          pushNotification({ error: true, title: "Can't switch the output device", body: String(err.message || err), icon: 'info', template: 'A' });
        }
      },
    })),
    { type: 'note', label: 'This is the Windows default playback device. Games and apps that follow the default device switch with it.' },
  ];
}

// The PS5's Sound › Microphone: its Input Device.
function inputItems() {
  const list = sys.inputs;
  if (list === null) return [{ type: 'header', label: 'Looking for microphones', busy: true }];
  if (!list.length) return [{ type: 'info', label: 'Microphones', value: 'None found' }];
  return [
    { type: 'header', label: 'Input Device' },
    ...list.map((d) => ({
      type: 'action',
      icon: inputIcon(d),
      label: outputLabel(d).name,
      value: d.default ? 'In Use' : outputLabel(d).sub,
      valueClass: d.default ? 'ok' : '',
      run: async () => {
        if (d.default) return;
        try {
          await setInput(d.id);
        } catch (err) {
          pushNotification({ error: true, title: "Can't switch the input device", body: String(err.message || err), icon: 'info', template: 'A' });
        }
      },
    })),
    { type: 'note', label: 'This is the Windows default recording device. Voice chat in games and apps that follow the default device switches with it.' },
  ];
}

/* DualSense info ---------------------------------------------------- */
// The same details DualSense Client shows on its device page.
function dualsenseItems() {
  const pads = (state.dualsense || []).filter((p) => p.model !== 'xbox');
  if (!pads.length) return [{ type: 'info', label: 'No DualSense connected', value: 'Connect it with USB or Bluetooth' }];
  const yes = (v, on, off) => (v === undefined ? 'Unknown' : v ? on : off);
  const items = [];
  pads.forEach((p, i) => {
    const fw = p.firmware || {};
    items.push(
      { type: 'header', label: pads.length > 1 ? `${t(modelName(p))} ${i + 1}` : modelName(p) },
      { type: 'info', label: 'Connection', value: connectionLabel(p) },
      { type: 'info', label: 'Controller MAC', value: p.mac || 'Unknown' },
      { type: 'info', label: 'Battery Level', value: batteryText(p) },
      { type: 'info', label: 'Power State', value: p.power ? powerLabel(p) : 'Unknown' },
      { type: 'info', label: 'Polling Rate', value: p.rate ? `${p.rate} Hz` : 'Measuring…' },
      { type: 'header', label: 'Connection Status' },
      { type: 'info', label: 'Headphones', value: yes(p.headphones, 'Connected', 'Not connected') },
      { type: 'info', label: 'Microphone', value: yes(p.mic, 'Connected', 'Not connected') },
      { type: 'info', label: 'Microphone Muted', value: yes(p.micMuted, 'Yes', 'No') },
      { type: 'info', label: 'USB Data', value: yes(p.usbData, 'Active', 'Inactive') },
      { type: 'info', label: 'USB Power', value: yes(p.usbPower, 'Connected', 'Not connected') },
      { type: 'header', label: 'Firmware' }
    );
    if (!p.firmware) items.push({ type: 'info', label: 'Firmware Version', value: 'Unknown' });
    else
      items.push(
        { type: 'info', label: 'Firmware Version', value: fw.version },
        { type: 'info', label: 'Update Version', value: fw.update },
        { type: 'info', label: 'Hardware', value: fw.generation ? t('Generation {n}', { n: fw.generation }) : 'Unknown' },
        { type: 'info', label: 'Model Revision', value: fw.revision },
        { type: 'info', label: 'Build Date', value: fw.buildDate },
        { type: 'info', label: 'Build Time', value: fw.buildTime },
        { type: 'info', label: 'SBL Firmware', value: fw.sbl },
        { type: 'info', label: 'DSP Firmware', value: fw.dsp },
        { type: 'info', label: 'MCU Firmware', value: fw.mcu }
      );
  });
  items.push({ type: 'action', icon: 'refresh', label: 'Read Again', run: () => refreshDualsense() });
  return items;
}

/* Controller passthrough ------------------------------------------- */
function passthroughItems() {
  if (!state.settings.controllerPassthrough) return [];
  const st = state.passthrough;
  let value = 'Starting…';
  let cls = '';
  let note = null;
  if (st) {
    if (st.hidhide === 'missing') {
      value = 'HidHide not installed';
      note = 'Install HidHide (see User Guide › Controller in Games), then turn this off and on again.';
    } else if (st.hidhide === 'denied') {
      value = 'HidHide refused access';
      note = 'HidHide only lets administrators change it on this PC. Hide your DualSense in the HidHide app yourself and add the launcher\'s syshelper.exe under Applications.';
    } else if (st.viiper === 'nodriver') {
      value = 'USB/IP driver missing';
      note = 'The virtual controller needs the usbip-win2 driver. Install VIIPER, which brings it (see User Guide › Controller in Games), then turn this off and on again.';
    } else if (st.viiper === 'missing') {
      value = 'libVIIPER is missing';
      note = 'This copy of the launcher came without libVIIPER.dll, which makes the virtual controller. Reinstall the launcher.';
    } else if (st.realGame) {
      value = 'Paused for this game';
      note = t('{name} uses the real controller, so passthrough is off while it runs. The game is paused whenever a menu is open instead.', { name: st.realGame });
    } else if (st.enabled) {
      value = st.devices ? t(st.devices === 1 ? '1 controller' : '{n} controllers', { n: st.devices }) : 'Waiting for a controller';
      cls = st.devices ? 'ok' : '';
      note = 'Games now see a virtual DualSense that goes quiet while the quick menu or the launcher is in front. What games send it reaches your controller: rumble, adaptive triggers, lights, HD haptics and the controller speaker. Your controller reconnects by itself once when this turns on, so games that had it open switch over.';
    } else if (st.error) value = st.error;
    // Programs on HidHide's own list still read the real controller (double input).
    if (st.enabled && st.allowed && st.allowed.length) {
      note = t('These programs are allowed in HidHide and still see your real controller, so games can get double input: {list}. Remove them in the HidHide app under Applications, then turn this off and on.', { list: st.allowed.join(', ') });
    } else if (st.enabled && st.inverse) {
      note = 'HidHide is set to Inverse application cover, so other programs can still see your real controller. Turn that off in the HidHide app.';
    } else if (st.enabled && st.error) {
      note = st.error;
    }
  }
  return [
    { type: 'info', label: 'Controller Passthrough', value, valueClass: cls, desc: note },
    st && st.enabled && st.xbox ? { type: 'note', label: 'Xbox controllers: games that read them through XInput get a virtual Xbox controller that goes quiet while a menu is open. Games using Windows.Gaming.Input or GameInput still see your Xbox controller (Windows doesn’t let it be hidden from them), but they ignore it while a menu is in front. A game that was already running when this turned on keeps your Xbox controller until you restart it.' } : null,
    {
      type: 'choice',
      key: 'passthroughEmulation',
      label: 'Emulate DualSense As',
      options: [
        { value: 'dualsense', label: 'DualSense' },
        { value: 'dualshock4', label: 'DualShock 4' },
        { value: 'xbox360', label: 'Xbox Controller' },
      ],
      desc: 'A game can have its own: Options › Emulated Controller on the game.',
    },
  ];
}

/* Sound themes ------------------------------------------------------ */
let packList = null;
async function loadPacks() {
  try {
    packList = await withBuiltinPacks(await api.soundPacks());
  } catch {
    packList = [];
  }
  emit('soundpacks');
}
on('soundpacks-changed', () => loadPacks());

// UI sounds come as files named after the Steam Deck sounds, or (newer packs)
// as "mappings" from those names to the pack's own files.
const isUiPack = (p) => p.ui || p.files.some((f) => /^(deck_ui_|confirmation_|bumper_end)/i.test(f)) || Object.keys(p.mappings || {}).length > 0;
const isMusicPack = (p) => !!p.music;

/** Sound Effects / Home Screen Music: the theme in use (a drop-down), browsing, removing. */
function packChoiceItems(kind) {
  const music = kind === 'music';
  const key = music ? 'musicPack' : 'soundPack';
  const items = music
    ? [onOff('ambient', 'Home Screen Music', 'Play background music while you’re in the launcher.'), { type: 'range', key: 'ambientVolume', label: 'Music Volume', min: 0, max: 100, step: 5, unit: '%' }]
    : [onOff('uiSounds', 'Sound Effects', 'Play sounds when you move around and select items.'), { type: 'range', key: 'uiVolume', label: 'Interface Volume', min: 0, max: 100, step: 5, unit: '%' }];
  if (packList === null) {
    items.push({ type: 'header', label: 'Looking for sound themes', busy: true });
    return items;
  }
  const packs = packList.filter(music ? isMusicPack : isUiPack);
  const builtin = music ? 'Generated Ambient Music' : 'Built-in Sounds';
  const current = () => packs.find((p) => p.id === state.settings[key]) || null;
  items.push({
    type: 'action',
    icon: music ? 'music' : 'volume',
    label: music ? 'Music' : 'Sound Theme',
    value: current() ? current().name : builtin,
    run: async (el) => {
      const cur = current();
      const choice = await optionsMenu({
        title: music ? 'Music' : 'Sound Theme',
        anchor: el,
        index: cur ? packs.indexOf(cur) + 1 : 0,
        items: [
          { id: null, label: builtin, checked: !cur },
          ...packs.map((p) => ({ id: p.id, label: p.name, hint: p.author, checked: cur === p })),
        ],
      });
      if (!choice || choice.id === (cur ? cur.id : null)) return;
      await setSetting(key, choice.id);
      if (music && choice.id && !state.settings.ambient) await setSetting('ambient', true);
    },
  });
  items.push({ type: 'action', icon: 'download', label: music ? 'Browse Menu Music…' : 'Browse Sound Themes…', run: () => openSoundStore({ kind: music ? 'Music' : 'Audio' }) });
  const removable = packs.filter((p) => !p.builtin);
  if (removable.length) {
    items.push({
      type: 'action',
      icon: 'trash',
      label: music ? 'Delete Menu Music…' : 'Delete a Sound Theme…',
      run: async (el) => {
        const choice = await optionsMenu({
          title: music ? 'Delete Menu Music' : 'Delete a Sound Theme',
          anchor: el,
          items: removable.map((p) => ({ id: p.id, label: p.name, hint: p.author, icon: 'trash' })),
        });
        const p = choice && removable.find((x) => x.id === choice.id);
        if (!p) return;
        const both = isUiPack(p) && isMusicPack(p);
        const ok = await confirmDialog({
          title: t('Delete {name}?', { name: p.name }),
          message: both ? 'This pack has both interface sounds and menu music; both are deleted.' : 'You can download it again from the store.',
          confirmLabel: 'Delete',
          danger: true,
        });
        if (!ok) return;
        await api.removeSoundPack(p.id);
        await loadPacks();
      },
    });
  }
  const install = (from) => async () => {
    const picked = await browseFiles(from === 'folder' ? { title: 'Choose a Sound Pack Folder', mode: 'folder', key: 'sounds' } : { title: 'Choose a Sound Pack', mode: 'file', exts: ['zip'], key: 'sounds' });
    if (!picked) return;
    const p = await api.installSoundPack(from, picked);
    if (!p) return;
    await loadPacks();
    await setSetting(isUiPack(p) ? 'soundPack' : 'musicPack', p.id);
  };
  items.push(
    { type: 'action', icon: 'file', label: 'Install from a .zip File…', run: install('zip') },
    { type: 'action', icon: 'folderPlus', label: 'Install from a Folder…', run: install('folder') },
    {
      type: 'note',
      label: music
        ? 'Menu music packs are Steam Deck Audio Loader packs from deckthemes.com. It plays on the home screen once you have picked your profile.'
        : 'Sound themes are Steam Deck Audio Loader packs from deckthemes.com. Sounds a theme leaves out keep the built-in ones.',
    }
  );
  return items;
}

function bluetoothItems() {
  const bt = sys.bt;
  if (!bt) return [{ type: 'header', label: 'Looking for Bluetooth', busy: true }];
  if (!bt.available) {
    return [
      { type: 'info', label: 'Bluetooth', value: 'No adapter found' },
      { type: 'note', label: bt.error || 'Plug in a Bluetooth adapter or turn Bluetooth on in Windows.' },
    ];
  }
  const items = [{ type: 'toggle', label: 'Bluetooth', icon: 'bluetooth', get: () => !!(sys.bt && sys.bt.on), set: (v) => setBluetooth(v) }];
  if (!bt.on) {
    items.push({ type: 'note', label: 'Turn Bluetooth on to use wireless controllers, headphones and speakers.' });
    return items;
  }
  items.push({ type: 'header', label: 'Paired Devices' });
  if (!bt.devices.length) items.push({ type: 'note', label: 'No paired devices yet. Open “Add a Device” to pair one.' });
  for (const d of bt.devices) {
    items.push({
      type: 'action',
      icon: deviceIcon(d),
      label: d.name,
      value: deviceStatus(d),
      valueClass: d.busy ? 'busy' : d.connected ? 'ok' : '',
      run: (el) => deviceMenu(d, el),
    });
  }
  items.push({ type: 'action', icon: 'refresh', label: 'Refresh', run: () => loadBluetooth() });
  return items;
}

function scanItems() {
  if (sys.bt && sys.bt.available && !sys.bt.on) {
    return [{ type: 'note', label: 'Bluetooth is off. Turn it on under “Devices” first.' }];
  }
  const sc = sys.btScan;
  const scanning = !!(sc && sc.scanning);
  const devs = (sc && sc.devices) || [];
  const items = [{ type: 'header', label: scanning ? 'Searching for devices' : 'Nearby devices', busy: scanning }];
  for (const d of devs) {
    items.push({
      type: 'action',
      icon: deviceIcon(d),
      label: d.name,
      value: d.busy || 'Pair',
      valueClass: d.busy ? 'busy' : '',
      run: () => pairDevice(d),
    });
  }
  if (!devs.length) {
    items.push({
      type: 'note',
      label: scanning ? 'Put your device in pairing mode — it will show up here.' : sc && sc.error ? sc.error : 'No devices found. Make sure the device is in pairing mode.',
    });
  }
  items.push({ type: 'action', icon: 'search', label: scanning ? 'Searching…' : 'Search Again', disabled: scanning, run: () => startScan() });
  return items;
}

const NOTIFY_WHEN = [
  { value: 'always', label: 'Always Show' },
  { value: 'notInGame', label: 'Hide During Games' },
  { value: 'never', label: "Don't Show" },
];
const NOTIFY_KINDS = [
  { id: 'discord', label: 'Discord Messages', icon: 'party' },
  { id: 'party', label: 'Party and Voice Chat', icon: 'mic' },
  { id: 'controller', label: 'Controllers', icon: 'gamepad' },
  { id: 'game', label: 'Game Sessions', icon: 'play' },
  { id: 'trophy', label: 'Achievements', icon: 'trophy' },
  { id: 'capture', label: 'Captures', icon: 'fCaptures' },
  { id: 'downloads', label: 'Downloads', icon: 'download' },
  { id: 'library', label: 'Library and Artwork', icon: 'library' },
  { id: 'system', label: 'System', icon: 'settings' },
];

/* Captures (recording through OBS) ---------------------------------- */
function captureStatus() {
  const c = state.capture;
  if (!c) return { value: 'Checking…', cls: '' };
  if (c.installed === false) return { value: 'OBS Studio is not installed', cls: '' };
  if (!state.settings.captureEnabled) return { value: 'Off', cls: '' };
  if (c.status === 'starting') return { value: 'Starting OBS…', cls: 'busy' };
  if (c.status === 'ready') return { value: c.replay ? t('Keeping the last {n}', { n: lengthLabel(state.settings.captureClipLength) }) : 'Ready', cls: 'ok' };
  if (c.status === 'idle' || c.status === 'off') return { value: 'Starts with your next game', cls: '' };
  return { value: c.error || 'Not available', cls: '' };
}

function lengthLabel(s) {
  s = Number(s) || 60;
  return s >= 60 ? t(s === 60 ? '1 minute' : '{n} minutes', { n: s / 60 }) : t('{n} seconds', { n: s });
}

const loadCapture = () =>
  api
    .captureState()
    .then((s) => {
      state.capture = s;
      emit('capture-state', s);
    })
    .catch(() => {});

function capturesCategory() {
  return {
    id: 'captures',
    label: 'Captures',
    icon: 'fCaptures',
    desc: 'Clips, screenshots and recordings with OBS',
    sections: [
      {
        label: 'Recording',
        onEnter: loadCapture,
        items: () => {
          const st = captureStatus();
          const items = [
            onOff('captureEnabled', 'Record Gameplay', 'OBS Studio runs silently in the background while you play and keeps the last moments ready to save.'),
            { type: 'info', label: 'OBS Studio', value: st.value, valueClass: st.cls },
          ];
          if (state.capture && state.capture.installed === false) {
            items.push({ type: 'action', icon: 'external', label: 'Download OBS Studio', run: () => api.openExternal('https://obsproject.com/download') });
          }
          items.push(
            {
              type: 'choice',
              key: 'captureClipLength',
              label: 'Recent Gameplay Length',
              options: [15, 30, 60, 180, 300, 600].map((v) => ({ value: v, label: lengthLabel(v) })),
            },
            onOff('captureCreateButton', 'Create Button Opens Capture Menu', 'Press the Create button on your controller to open the capture menu.'),
            { type: 'action', icon: 'gallery', label: 'Open Media Gallery', run: () => openGallery() },
            {
              type: 'note',
              label: 'Press the Create button (or Ctrl+Alt+End) in a game to save recent gameplay, take a screenshot or start a recording. The game keeps running. The launcher uses its own OBS profile and scene collection, so your own OBS setup stays as it is. Longer recent gameplay uses more memory.',
            }
          );
          return items;
        },
      },
      {
        label: 'Video',
        items: () => [
          {
            type: 'choice',
            key: 'captureResolution',
            label: 'Resolution',
            options: [
              { value: 0, label: 'Same as Screen' },
              { value: 2160, label: '2160p (4K)' },
              { value: 1440, label: '1440p' },
              { value: 1080, label: '1080p' },
              { value: 720, label: '720p' },
            ],
          },
          { type: 'choice', key: 'captureFps', label: 'Frame Rate', options: [30, 60, 120].map((v) => ({ value: v, label: t('{n} fps', { n: v }) })) },
        ],
      },
      { label: 'Encoder and Quality', items: encoderItems, onEnter: () => loadEncoders() },
      {
        label: 'Audio',
        items: () => [
          onOff('captureGameAudioOnly', 'Game Audio Only', 'Off: everything you hear on the PC is recorded (music, voice chat…).'),
          onOff('captureMic', 'Include Microphone', 'Record your microphone’s audio along with the game’s.'),
        ],
      },
      {
        label: 'Screenshots',
        items: () => [{ type: 'choice', key: 'captureShotFormat', label: 'Screenshot Format', options: [{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }] }],
      },
      {
        label: 'Save Location',
        onEnter: loadCapture,
        items: () => [
          { type: 'info', label: 'Folder', value: (state.capture && state.capture.dir) || '…' },
          {
            type: 'action',
            icon: 'folder',
            label: 'Change Folder…',
            run: async () => {
              const dir = await browseFiles({ title: 'Choose Where Captures Are Saved', mode: 'folder', start: await api.captureDir() });
              if (dir) await api.capturePickDir(dir).then(loadCapture);
            },
          },
          { type: 'action', icon: 'folder', label: 'Open Folder', run: async () => showFolder('Captures', await api.captureDir()) },
        ],
      },
    ],
  };
}

function notificationsCategory() {
  return {
    id: 'notifications',
    label: 'Notifications',
    icon: 'bell',
    desc: 'Pop-ups, and which ones you see when',
    sections: [
      {
        label: 'Pop-Ups',
        items: () => [
          onOff('doNotDisturb', 'Do Not Disturb', 'Silence pop-ups and controller alerts. Notifications stay in the Control Center history.'),
          onOff('notifPopups', 'Allow Pop-Up Notifications', 'Show notifications in pop-ups when they arrive.'),
          onOff('notifPreview', 'Show Preview', 'Show a preview of notification details in pop-ups.'),
          onOff('notifSounds', 'Notification Sounds', 'Play a sound when a notification appears.'),
          {
            type: 'choice',
            key: 'notifDuration',
            label: 'Display Time',
            options: [
              { value: 'short', label: 'Short' },
              { value: 'default', label: 'Default' },
              { value: 'long', label: 'Long' },
              { value: 'xlong', label: 'Extra Long' },
            ],
          },
          {
            type: 'action',
            icon: 'bell',
            label: 'Show a Test Notification',
            run: () => pushNotification({ title: 'Steam Station 5', body: 'This is how notifications look.', icon: 'bell', kind: 'system' }),
          },
          { type: 'note', label: 'Select which pop-ups you want to see, and when you want to see them. While a game is running, pop-ups appear over the game. Everything is still listed under Notifications in the quick menu.' },
          ...NOTIFY_KINDS.map((k) => ({ type: 'choice', key: `notif_${k.id}`, label: k.label, icon: k.icon, options: NOTIFY_WHEN })),
        ],
      },
    ],
  };
}

// SS5's own settings: only what SS5 actually does. (Everything else the old
// launcher had, from Discord to OBS capture, is gone.)
async function steamKeyAction() {
  const key = await textDialog({ title: 'Steam Web API Key', placeholder: '32 letters and numbers', secret: true, okLabel: 'Save' });
  if (key === null || key === undefined) return;
  const r = await fetch('/api/steam/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.trim() }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return infoDialog({ title: 'Key not saved', html: escapeHtml(t(j.error || 'Try again.')) });
  pushNotification({ title: 'Steam Station 5', body: key.trim() ? 'Key saved. Your library is being read again.' : 'Key removed.', icon: 'check', kind: 'system' });
  api.scan();
}

export function buildSchema(router) {
  const games = () => state.games.filter((g) => g.category !== 'media');
  const cats = [
    guideCategory(router),
    {
      id: 'accessibility',
      label: 'Accessibility',
      icon: 'accessibility',
      desc: 'Display, colors, motion and reminders',
      sections: [
        {
          label: 'Comfort and Accessibility',
          items: () => [
            { type: 'choice', key: 'nightLight', label: 'Night Light', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }, { value: 'auto', label: 'From 21:00 to 7:00' }], desc: 'Warmer colors that are easier on the eyes at night.' },
            { type: 'choice', key: 'colorFilter', label: 'Color Filter', options: [{ value: 'off', label: 'Off' }, { value: 'grayscale', label: 'Grayscale' }, { value: 'protanopia', label: 'Red-Weak (Protanopia)' }, { value: 'deuteranopia', label: 'Green-Weak (Deuteranopia)' }, { value: 'tritanopia', label: 'Blue-Weak (Tritanopia)' }], desc: 'Changes the colors of SS5 to suit how you see them.' },
            onOff('reduceMotion', 'Reduce Motion', 'Turns off animations and slides.'),
            onOff('highContrast', 'High Contrast', 'Stronger colors and a clear outline on what you select.'),
            { type: 'choice', key: 'bedtimeHour', label: 'Bedtime Reminder', options: [{ value: 0, label: 'Off' }, { value: 22, label: '22:00' }, { value: 23, label: '23:00' }, { value: 24, label: 'Midnight' }, { value: 1, label: '1:00' }], desc: 'A notification at this time to remind you it is late.' },
            { type: 'choice', key: 'dailyLimitMinutes', label: 'Daily Play Limit', options: [{ value: 0, label: 'Off' }, { value: 60, label: '1 hour' }, { value: 120, label: '2 hours' }, { value: 180, label: '3 hours' }, { value: 240, label: '4 hours' }], desc: 'A notification once you have played this long today.' },
            onOff('sessionSummary', 'Play Session Summary', 'When a game closes, a notification says how long you played.'),
            { type: 'action', icon: 'keyboard', label: 'Keyboard Shortcuts', desc: 'Shows every shortcut. You can also press ? anywhere.', run: () => toggleShortcuts() },
          ],
        },
      ],
    },
    {
      id: 'users',
      label: 'Users and Accounts',
      icon: 'fUsers',
      desc: 'Your Steam accounts on this PC',
      sections: [
        {
          label: 'Steam Accounts',
          items: () => [
            { type: 'info', label: 'Signed In As', value: state.settings.profileName || '' },
            { type: 'action', icon: 'user', label: 'View Profile', desc: 'Your trophies, most played games, games and friends, as on a PS5.', run: () => import('../ui/profileview.js').then((m) => m.openProfile()) },
            { type: 'action', icon: 'edit', label: 'Edit Profile', desc: 'Change your name, picture and About Me in SS5. Steam keeps its own.', run: () => import('../ui/profileview.js').then(async (m) => { const p = await import('../profiles.js'); const me = p.profiles().find((x) => x.id === p.activeProfileId()); if (me) m.editProfile(me); }) },
            {
              type: 'choice',
              key: 'steamStatus',
              label: 'Online Status',
              options: [
                { value: 'online', label: 'Online' },
                { value: 'busy', label: 'Busy' },
                { value: 'invisible', label: 'Appear Offline' },
              ],
              desc: 'What your Steam friends see. Steam changes it in the background, without opening its window.',
            },
            { type: 'action', icon: 'user', label: 'Add Another Account', desc: 'Opens the Steam sign-in. Every account you add gets its own user on the welcome screen.', run: () => { location.href = '/api/steam/login'; } },
            {
              type: 'action',
              icon: 'logout',
              label: 'Remove This Account',
              desc: 'Forgets the account you are using now on this PC. Nothing changes on Steam.',
              danger: true,
              run: async () => {
                if (!(await confirmDialog({ title: 'Remove this account?', message: 'Its sign-in, name and picture are deleted from this PC.', confirmLabel: 'Remove', danger: true }))) return;
                await fetch('/api/steam/logout', { method: 'POST' });
                location.href = '/';
              },
            },
            { type: 'note', label: 'Your name and picture come from Steam unless you change them with Edit Profile. To switch accounts, go back to the welcome screen from the Power menu.' },
          ],
        },
        {
          label: 'Steam Library',
          items: () => [
            { type: 'action', icon: 'refresh', label: 'Refresh Library', desc: 'Reads your games from Steam again: new purchases, installs and removals.', run: () => api.scan() },
            { type: 'action', icon: 'edit', label: 'Steam Web API Key', desc: 'Optional. With your own key, SS5 also lists games you have never opened on this PC. The key stays on this PC.', run: steamKeyAction },
            { type: 'action', icon: 'external', label: 'Get a Key', run: () => window.open('https://steamcommunity.com/dev/apikey') },
          ],
        },
      ],
    },
    {
      id: 'extras',
      label: 'Extras',
      icon: 'sparkle',
      desc: 'Tools, reminders and little surprises',
      sections: [
        {
          label: 'Tools',
          items: () => [
            { type: 'action', icon: 'grid', label: 'Open Tools', desc: 'Clocks, timers, your year in review, a game roulette and small games. Press T anywhere.', run: () => openTools() },
            { type: 'action', icon: 'camera', label: 'Photo Mode', desc: 'Hides everything but the background art. Press H anywhere.', run: () => photoMode() },
            onByDefault('hotkeys', 'Tool Shortcut Keys', 'T Tools, C big clock, H photo mode, R roulette, W year in review, M mute.'),
          ],
        },
        {
          label: 'When SS5 Starts',
          items: () => [
            onByDefault('greeting', 'Greeting', 'Good morning, afternoon or evening, with the day and time.'),
            onByDefault('gameOfDay', 'Game of the Day', 'One of your installed games, a different one each day.'),
            onOff('startupTips', 'Tips', 'A tip about SS5 each time it starts.'),
          ],
        },
        {
          label: 'Reminders',
          items: () => [
            { type: 'choice', key: 'waterReminder', get: () => state.settings.waterReminder ?? 0, label: 'Drink Water', options: [{ value: 0, label: 'Off' }, { value: 30, label: 'Every 30 minutes' }, { value: 60, label: 'Every hour' }, { value: 120, label: 'Every 2 hours' }] },
            onOff('eyeRest', 'Rest Your Eyes', 'Every 20 minutes: look far away for 20 seconds.'),
            onOff('stretchReminder', 'Stretch', 'Every hour: stand up and move.'),
            onOff('hourlyChime', 'Hourly Chime', 'A notification on the hour.'),
            onByDefault('milestones', 'Play Time Milestones', 'When a game reaches 10, 50, 100, 250, 500 or 1000 hours, and when a new game joins your library.'),
          ],
        },
        {
          label: 'Quiet Hours',
          items: () => [
            { type: 'choice', key: 'quietFrom', get: () => state.settings.quietFrom ?? -1, label: 'Quiet From', options: [{ value: -1, label: 'Off' }, ...[20, 21, 22, 23, 0].map((v) => ({ value: v, label: `${String(v).padStart(2, '0')}:00` }))], desc: 'Notifications come without a sound in these hours.' },
            { type: 'choice', key: 'quietTo', get: () => state.settings.quietTo ?? -1, label: 'Quiet Until', options: [{ value: -1, label: 'Off' }, ...[6, 7, 8, 9, 10].map((v) => ({ value: v, label: `${String(v).padStart(2, '0')}:00` }))] },
            onByDefault('focusQuiet', 'Quiet While Focusing', 'The Focus Timer in Tools keeps notifications silent.'),
          ],
        },
        {
          label: 'Look and Feel',
          items: () => [
            onByDefault('seasonalEffects', 'Seasonal Effects', 'Snow in December and fireworks at midnight on New Year.'),
            onByDefault('hideCursor', 'Hide the Mouse Pointer', 'The pointer disappears after 3 seconds without moving.'),
            { type: 'action', icon: 'sparkle', label: 'Fireworks', desc: 'Why wait for New Year?', run: () => fireworks() },
          ],
        },
      ],
    },
    {
      id: 'system',
      label: 'System',
      icon: 'fSystem',
      desc: 'Language, design and startup',
      sections: [
        {
          label: 'Language',
          items: () => [
            { type: 'choice', key: 'language', label: 'Language', icon: 'globe', options: LANGUAGES, desc: 'SS5 reloads in the language you pick. Game names and descriptions come from Steam as they are.' },
            { type: 'choice', key: 'font', label: 'Font', icon: 'palette', options: [{ value: 'sst', label: 'Console' }, { value: 'system', label: 'Windows' }] },
          ],
        },
        {
          label: 'Appearance',
          items: () => [
            {
              type: 'choice',
              key: 'appearance',
              label: 'Design',
              options: APPEARANCES.map((a) => ({ value: a.value, label: a.label })),
              desc: 'Pick the look of the home screen and menus.',
              preview: (v) => [`media/ps5theme/${v}-preview.png`, `media/ps5theme/${v}-preview-list.png`],
            },
          ],
        },
        {
          label: 'Startup',
          items: () => [
            onOff('launchAtStartup', 'Start with Windows', 'SS5 opens by itself when you sign in to Windows.'),
            state.settings.launchAtStartup
              ? onOff('startInsteadOfSteam', 'Start SS5 Instead of Steam', 'Steam no longer opens its own window when the PC starts: SS5 opens, and starts Steam quietly in the background. Turn it off to put Steam’s start-up back as it was.')
              : null,
          ],
        },
        {
          label: 'Idle and Breaks',
          items: () => [
            { type: 'choice', key: 'screensaverMinutes', label: 'Screensaver', options: [{ value: 0, label: 'Off' }, { value: 3, label: 'After 3 minutes' }, { value: 5, label: 'After 5 minutes' }, { value: 10, label: 'After 10 minutes' }, { value: 20, label: 'After 20 minutes' }], desc: 'When SS5 is left alone, your games’ artwork slowly fills the screen. Any button brings SS5 back.' },
            { type: 'choice', key: 'accentColor', label: 'Accent Color', options: [{ value: 'blue', label: 'Blue' }, { value: 'purple', label: 'Purple' }, { value: 'red', label: 'Red' }, { value: 'green', label: 'Green' }, { value: 'orange', label: 'Orange' }, { value: 'pink', label: 'Pink' }], desc: 'The color of buttons, bars and highlights.' },
            { type: 'choice', key: 'textSize', label: 'Interface Size', options: [{ value: 1, label: 'Standard' }, { value: 1.1, label: 'Large' }, { value: 1.2, label: 'Extra Large' }], desc: 'Makes the whole interface bigger: text, tiles and menus.' },
            onOff('readAloud', 'Read Aloud', 'SS5 says the name of what you select, with Windows’ voice.'),
            { type: 'choice', key: 'breakReminderHours', label: 'Break Reminder', options: [{ value: 0, label: 'Off' }, { value: 1, label: 'Every hour' }, { value: 2, label: 'Every 2 hours' }, { value: 3, label: 'Every 3 hours' }], desc: 'A notification suggests a break after you play this long.' },
          ],
        },
        {
          label: 'Notifications and Power',
          items: () => [
            onOff('doNotDisturb', 'Do Not Disturb', 'No pop-ups. Notifications still go to the list in the Control Center.'),
            onOff('friendAlerts', 'Friend Alerts', 'A notification when a Steam friend comes online or starts a game. Needs a Steam Web API key.'),
            { type: 'choice', key: 'offTimerMinutes', label: 'Turn Off PC In', options: [{ value: 0, label: 'Off' }, { value: 30, label: '30 minutes' }, { value: 60, label: '1 hour' }, { value: 90, label: '1 hour 30 minutes' }, { value: 120, label: '2 hours' }], desc: 'Windows turns the PC off after this time, even if SS5 is closed. Set it to Off to cancel.' },
          ],
        },
        {
          label: 'Phone Companion',
          items: () => [
            onOff('phoneCompanion', 'Phone Companion', 'See your games, play time, trophies and PC on your phone, on the same Wi-Fi. Only for looking: nothing on the phone can start games or change this PC.'),
            state.settings.phoneCompanion && state.settings.phoneUrl ? { type: 'info', label: 'Open on Your Phone', value: state.settings.phoneUrl } : null,
            state.settings.phoneCompanion ? { type: 'note', label: 'Type this address in your phone’s browser. Keep it private: the code at the end is the key. The first time, Windows may ask to allow SS5 on private networks: allow it.' } : null,
          ],
        },
        {
          label: 'Backup and Controller',
          items: () => [
            { type: 'action', icon: 'download', label: 'Back Up Settings', desc: 'Saves your settings, ratings and notes to Documents › SS5 Backup.json.', run: async () => { try { const r = await api.backupSettings(); pushNotification({ title: 'Settings backed up', body: r.file || '', icon: 'check' }); } catch { pushNotification({ title: 'Backup failed', body: 'The local server did not answer.', icon: 'info' }); } } },
            { type: 'action', icon: 'refresh', label: 'Restore Settings', desc: 'Brings back the settings, ratings and notes from Documents › SS5 Backup.json. SS5 restarts.', run: async () => { if (!(await confirmDialog({ title: 'Restore settings?', message: 'Your current settings are replaced by the backup.', confirmLabel: 'Restore' }))) return; try { await api.restoreSettings(); location.reload(); } catch (e) { pushNotification({ title: 'Nothing to restore', body: String(e.message || e), icon: 'info' }); } } },
            { type: 'action', icon: 'gamepad', label: 'Test Controller', desc: 'Shows every button, trigger and stick as you press it. Press Options (≡) or Esc to finish.', run: () => openControllerTest() },
          ],
        },
        {
          label: 'Tweaks',
          items: () => [
            onOff('steamBackground', 'Keep Steam in the Background', 'Steam’s own windows never come to the front: they are hidden as soon as they open. Install, sign-in and purchase windows still pop up so you can confirm them.'),
            onOff('psButtonOnly', 'PS Button Goes to SS5', 'When Steam answers the PS button with Big Picture, SS5 closes it and comes back to the front itself.'),
          ],
        },
        {
          label: 'Startup Screens',
          items: () => [
            onOff('coldBoot', 'Startup Animation', 'Play the particles and light before the welcome screen.'),
            onOff('welcomeScreen', 'Ask Who Is Playing', 'Show the welcome screen with your accounts every time SS5 starts.'),
          ],
        },
      ],
    },
    {
      id: 'storage',
      label: 'Storage',
      icon: 'fStorage',
      desc: 'Your library on this PC',
      sections: [
        {
          label: 'Library',
          items: () => [
            { type: 'info', label: 'Games in Your Library', value: String(games().length) },
            { type: 'info', label: 'Installed', value: String(games().filter((g) => isInstalled(g)).length) },
            { type: 'note', label: 'Games are installed and removed by Steam. Install a game from its page in the Game Library; uninstall it from Steam.' },
          ],
        },
      ],
    },
    {
      id: 'sound',
      label: 'Sound',
      icon: 'fSound',
      desc: 'Menu sounds and music',
      sections: [
        {
          label: 'Sound',
          items: () => [
            {
              type: 'choice',
              key: 'menuSounds',
              label: 'Menu Sounds',
              options: [
                { value: 'ps5', label: 'PS5' },
                { value: 'ps5v2', label: 'PS5 V2' },
              ],
              desc: 'The sounds for moving, selecting, going back and starting up.',
            },
            onOff('uiSounds', 'Play Menu Sounds', 'A sound for each move and selection.'),
            { type: 'range', key: 'uiVolume', label: 'Menu Sound Volume', min: 0, max: 100, step: 5, unit: '%' },
            onOff('ambient', 'Background Music', 'Music while you are on the home screen.'),
            { type: 'range', key: 'ambientVolume', label: 'Music Volume', min: 0, max: 100, step: 5, unit: '%' },
          ],
        },
      ],
    },
    notificationsCategory(),
    {
      id: 'screen',
      label: 'Screen and Video',
      icon: 'fScreen',
      desc: 'Full screen, size and motion',
      sections: [
        {
          label: 'Screen',
          items: () => [
            onOff('fullscreen', 'Full Screen', 'F11 switches it at any time.'),
            { type: 'choice', key: 'uiScale', label: 'Interface Size', options: [80, 90, 100, 110, 125].map((n) => ({ value: n, label: `${n}%` })) },
            onOff('reduceMotion', 'Reduce Motion', 'Fewer and shorter animations.'),
          ],
        },
      ],
    },
    {
      id: 'accessories',
      label: 'Accessories',
      icon: 'fAccessories',
      desc: 'Controllers and keys',
      sections: [
        {
          label: 'Controllers',
          items: () => {
            const pads = connectedPads();
            return [
              { type: 'header', label: 'Connected' },
              ...(pads.length ? pads.map((p) => ({ type: 'info', label: p.id.replace(/\s*\(.*\)\s*$/, '') || 'Controller', value: p.kind === 'ps' ? 'PlayStation' : 'Xbox' })) : [{ type: 'info', label: 'No controller found', value: 'Press any button on it' }]),
              { type: 'choice', key: 'prompts', label: 'Button Icons', options: [{ value: 'auto', label: 'Match My Controller' }, { value: 'ps', label: 'PlayStation' }, { value: 'xbox', label: 'Xbox' }, { value: 'keyboard', label: 'Keyboard' }] },
              onOff('vibration', 'Vibration', 'A short buzz as you move around the menus.'),
            ];
          },
        },
        {
          label: 'Keys and Buttons',
          items: () => [
            { type: 'header', label: 'Controller' },
            { type: 'info', label: 'Control Center', value: 'PS / Guide' },
            { type: 'info', label: 'Options', value: 'Options / Menu' },
            { type: 'info', label: 'Games and Media', value: 'L1 / R1' },
            { type: 'header', label: 'Keyboard' },
            { type: 'info', label: 'Control Center', value: 'Home or F1' },
            { type: 'info', label: 'Options', value: 'O' },
            { type: 'info', label: 'Search', value: 'S' },
            { type: 'info', label: 'Full Screen', value: 'F11' },
          ],
        },
      ],
    },
    {
      id: 'home',
      label: 'Home Screen',
      icon: 'fHome',
      desc: 'Games row, background and clock',
      sections: [
        {
          label: 'Games Row',
          items: () => [
            { type: 'choice', key: 'homeCount', label: 'How Many Games', options: [6, 8, 10, 12, 15, 20, 30].map((n) => ({ value: n, label: String(n) })) },
            { type: 'choice', key: 'homeSort', label: 'Sort By', options: [{ value: 'recent', label: 'Last Played' }, { value: 'name', label: 'Name' }, { value: 'playtime', label: 'Time Played' }, { value: 'added', label: 'Newest First' }] },
          ],
        },
        {
          label: 'Background',
          items: () => [
            { type: 'choice', key: 'background', label: 'Background', options: [{ value: 'animated', label: 'Moving' }, { value: 'static', label: 'Still' }, { value: 'off', label: 'Black' }] },
            onOff('heroMotion', 'Slow Zoom', 'The selected game’s art slowly moves closer.'),
          ],
        },
        {
          label: 'Explore Background',
          items: () => {
            const backgrounds = exploreBackgroundList();
            return backgrounds.length
              ? [{
                  type: 'choice',
                  key: 'exploreBackground',
                  label: 'Background',
                  desc: 'Choose the artwork shown behind Explore on Home. Use Default to follow the selected Home design.',
                  options: [
                    { value: '', label: 'Default' },
                    ...backgrounds.map((b) => ({ value: b.id, label: b.label })),
                  ],
                }]
              : [{ type: 'note', label: 'No Explore backgrounds are available.' }];
          },
          onEnter: () => exploreBackgrounds().then(() => emit('settings', 'exploreBackground')),
        },
        {
          label: 'Clock',
          items: () => [onOff('showClock', 'Show Clock', 'The time in the top-right corner.'), onOff('clock24', '24-Hour Time', 'For example 18:30 instead of 6:30 PM.')],
        },
      ],
    },
    {
      id: 'about',
      label: 'About',
      icon: 'fAbout',
      desc: 'Version and project information',
      sections: [
        {
          label: 'SS5',
          items: () => [
            { type: 'info', label: 'Steam Station 5', value: state.info.version },
            { type: 'note', label: 'SS5 is a fan-made home screen for your Steam games. It is not made by, or connected to, Sony Interactive Entertainment or Valve. Game names, pictures and descriptions come from Steam.' },
            { type: 'note', label: 'Launcher developers: 5l41 and Blue Sally.' },
          ],
        },
      ],
    },
    {
      id: 'credits',
      label: 'Credits',
      icon: 'fAbout',
      desc: 'The people who developed SS5',
      sections: [
        {
          label: 'Launcher Developers',
          items: () => [
            { type: 'info', label: '5l41', value: 'Launcher developer' },
            { type: 'info', label: 'Blue Sally', value: 'Launcher developer' },
          ],
        },
      ],
    },
  ];
  return cats;
}

// The first-time setup (views/setup.js) shows some of the same rows.
export { discordItems, themeMusicItems, packChoiceItems, loadPacks };
