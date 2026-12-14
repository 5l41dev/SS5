// Settings › User Guide: handbook for the features currently exposed by SS5.
// Update these topics whenever a user-facing screen, workflow or setting changes.

import { api } from '../state.js';
import { addGameFolder } from '../ui/filebrowser.js';

const step = (n, label) => ({ type: 'step', n, label });
const note = (label) => ({ type: 'note', label });
const head = (label) => ({ type: 'header', label });

export function guideCategory(router) {
  const go = (category, section) => () => router.open('settings', { category, section });
  return {
    id: 'guide',
    readable: true,
    label: 'User’s Guide, Health and Safety, and Other Information',
    icon: 'fGuide',
    desc: 'A practical guide to SS5 and the features in this build',
    sections: [
      {
        label: 'Welcome',
        items: () => [
          head('Your SS5 handbook'),
          note('SS5 is a Windows game dashboard with a controller-first interface. This guide describes the screens and settings available in this build. Choose a topic on the left, or use an action to jump to the related screen.'),
          head('First launch'),
          step(1, 'Sign in with Steam on the welcome screen, or continue without an account.'),
          step(2, 'Choose a user if the welcome screen appears. SS5 can remember multiple Steam profiles on this PC.'),
          step(3, 'Open Game Library to browse the games SS5 has found. Select a title to see its page and available actions.'),
          step(4, 'Open Settings to adjust the interface, sound, screen size and controller prompts.'),
          { type: 'action', icon: 'library', label: 'Open Game Library', run: () => router.open('library') },
          { type: 'action', icon: 'settings', label: 'Open Settings', run: () => router.open('settings') },
        ],
      },
      {
        label: 'Navigation and Controls',
        items: () => [
          head('Move around SS5'),
          note('Use a controller, keyboard or mouse. Button hints follow the controller style selected in Settings › Accessories › Controllers.'),
          head('Controller shortcuts'),
          { type: 'info', label: 'Control Center', value: 'PS / Guide' },
          { type: 'info', label: 'Options', value: 'Options / Menu' },
          { type: 'info', label: 'Switch Games and Media tabs', value: 'L1 / R1' },
          head('Keyboard shortcuts'),
          { type: 'info', label: 'Control Center', value: 'Home or F1' },
          { type: 'info', label: 'Options', value: 'O' },
          { type: 'info', label: 'Search', value: 'S' },
          { type: 'info', label: 'Full Screen', value: 'F11' },
          { type: 'info', label: 'Create menu while in a game', value: 'Ctrl + Alt + End' },
          note('Use the arrow keys to move focus and Enter to select. Escape goes back. Text-entry fields provide an on-screen keyboard when a controller is being used.'),
          { type: 'action', icon: 'gamepad', label: 'Controller and key settings', run: go('accessories', 'Keys and Buttons') },
        ],
      },
      {
        label: 'Steam Accounts',
        items: () => [
          head('Sign in and switch users'),
          note('Steam sign-in is optional. When signed in, SS5 can show your Steam profile and read the library information available to this PC.'),
          step(1, 'Open Settings › Users and Accounts to see the active Steam profile.'),
          step(2, 'Choose Add Another Account to sign in to another Steam profile on this PC.'),
          step(3, 'Use the Power menu to return to the welcome screen and select a different profile.'),
          step(4, 'Use Remove This Account to forget the active profile on this PC. This does not change the Steam account itself.'),
          head('Library refresh'),
          note('Settings › Users and Accounts › Steam Library contains Refresh Library. An optional Steam Web API key can include games the account has not played on this PC. The key is stored locally; keep it private.'),
          { type: 'action', icon: 'settings', label: 'Users and Accounts', run: go('users') },
          { type: 'action', icon: 'external', label: 'Get a Steam Web API key', run: () => api.openExternal('https://steamcommunity.com/dev/apikey') },
        ],
      },
      {
        label: 'Game Library and Play',
        items: () => [
          head('Find and launch games'),
          note('Game Library shows the titles SS5 has detected for the current user. Use the tabs, sort and filters to find a game. Your selected tab and filters are remembered. Surprise Me opens a random installed game from the current view; Favorites First keeps starred games at the top.'),
          step(1, 'Select a tile to open its game page and review the available actions.'),
          step(2, 'Choose Play for a game that is ready to launch. Steam games are handed to the Steam client.'),
          step(3, 'For a Steam game that is not installed, choose Install. Steam manages the download and installation.'),
          step(4, 'Use the Options menu on a game tile for the actions available to that title. The Add Games menu can also add a folder or selected game files.'),
          note('The Storage page shows library and installed-game counts. Install and uninstall Steam games through their game page or Steam.'),
          { type: 'action', icon: 'library', label: 'Open Game Library', run: () => router.open('library') },
          { type: 'action', icon: 'folderPlus', label: 'Add a Game Folder…', run: () => addGameFolder() },
          { type: 'action', icon: 'settings', label: 'Open Storage', run: go('storage') },
          { type: 'action', icon: 'download', label: 'Open Downloads', run: () => router.open('downloads') },
        ],
      },
      {
        label: 'Home and Store',
        items: () => [
          head('Home screen'),
          note('Home has Games and Media tabs, a game row, the selected game’s artwork and dashboard cards. Settings › Home Screen controls the number and order of games, Home background, Explore background, slow zoom and clock. Find the Explore choice under Settings › Home Screen › Explore Background.'),
          step(1, 'Use the Games tab to browse your game row and open Explore or the Store tile when available.'),
          step(2, 'Use the Media tab for media controls and currently playing content reported by Windows.'),
          step(3, 'Open Search from the magnifying glass or press S. Search looks through game names and available store details.'),
          head('Steam Store'),
          note('When Steam is available, the Store view shows Steam store content. Steam handles account purchases and transactions.'),
          { type: 'action', icon: 'settings', label: 'Home Screen Settings', run: go('home') },
          { type: 'action', icon: 'search', label: 'Search games', run: () => router.openSearch() },
        ],
      },
      {
        label: 'Control Center',
        items: () => [
          head('Quick controls while you play'),
          note('Press PS / Guide, Home or F1 to open Control Center. Its cards provide quick access to the current game, Game Library, notifications, search, sound, screen options, settings and power. Open Notifications to toggle Do Not Disturb; pop-ups and controller alerts are silenced while the history remains available.'),
          step(1, 'Move between cards with the controller or keyboard.'),
          step(2, 'Open a card to view its controls. Sound includes menu sound settings and available system audio controls.'),
          step(3, 'Choose Settings to open the full settings screen, or Power to return to the welcome screen or exit.'),
          step(4, 'Press Back or Escape to close the menu and return to what you were doing.'),
          note('If PS / Guide does not open Control Center, Steam or Windows Game Bar may have claimed that button. Test after closing the other app, then check its controller shortcut settings.'),
        ],
      },
      {
        label: 'Sound and Screen',
        items: () => [
          head('Sound'),
          note('Settings › Sound controls menu sound effects, their volume, home-screen music and music volume. The supplied PS5-style clips play for navigation, selection, back, pop-ups, profile sign-in and notifications. Menu Sound Volume and the sound toggle apply to them too.'),
          head('Screen and motion'),
          note('Settings › Screen and Video controls full-screen mode, interface size and Reduce Motion. Press F11 to toggle full screen at any time.'),
          step(1, 'If text or controls look too small, increase Interface Size in Screen and Video.'),
          step(2, 'If animations feel distracting, enable Reduce Motion.'),
          step(3, 'If you want a simpler background, choose Still or Black in Home Screen settings.'),
          { type: 'action', icon: 'settings', label: 'Sound Settings', run: go('sound') },
          { type: 'action', icon: 'settings', label: 'Screen and Video Settings', run: go('screen') },
          { type: 'action', icon: 'settings', label: 'Home Screen Settings', run: go('home') },
        ],
      },
      {
        label: 'Personalize SS5',
        items: () => [
          head('Settings available in this build'),
          { type: 'info', label: 'System', value: 'Language, font, design and startup options' },
          { type: 'info', label: 'Home Screen', value: 'Game row, sorting, background and clock' },
          { type: 'info', label: 'Accessories', value: 'Connected controllers, button icons and vibration' },
          { type: 'info', label: 'Sound', value: 'Menu sound effects and background music' },
          { type: 'info', label: 'Screen and Video', value: 'Full screen, interface size and motion' },
          { type: 'info', label: 'Storage', value: 'Game counts for this PC' },
          head('Language and appearance'),
          note('Choose a language, Console or Windows font, and an available design in Settings › System. SS5 reloads after a language change.'),
          { type: 'action', icon: 'settings', label: 'System Settings', run: go('system') },
          { type: 'action', icon: 'settings', label: 'Accessories Settings', run: go('accessories') },
        ],
      },
      {
        label: 'Privacy and Troubleshooting',
        items: () => [
          head('Local data and connected services'),
          note('SS5 runs locally on this PC. Preferences, Steam profile information and cached library data are stored on this PC. Steam receives requests for sign-in, library and store features you use. See Steam’s privacy information for its handling of account data.'),
          note('A Steam Web API key is a personal credential. Keep it private and remove it from Settings if you no longer want SS5 to use it.'),
          head('If a game is missing or will not start'),
          step(1, 'Check that Steam is running and signed in to the account that owns the game.'),
          step(2, 'Use Refresh Library in Settings › Users and Accounts › Steam Library.'),
          step(3, 'Check whether the game is installed. Steam handles installs and updates.'),
          step(4, 'If controller input or the Guide button behaves unexpectedly, reconnect the controller and check Settings › Accessories. Steam or Windows Game Bar may use the Guide button.'),
          head('About this project'),
          note('SS5 is a fan-made dashboard and is not affiliated with Sony Interactive Entertainment or Valve. Steam names, images and descriptions come from Steam. See Settings › About and docs/third-party-notices.md for project and source notices.'),
          { type: 'action', icon: 'settings', label: 'Open About', run: go('about') },
        ],
      },
    ],
  };
}
