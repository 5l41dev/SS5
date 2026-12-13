![SS5](image.png)

# SS5 — Steam Station 5

**Version:** 1.0.0 · **Launcher developers:** 5l41 and Blue Sally

SS5 is a Windows game dashboard with a controller-first interface inspired by console home screens. It brings a Steam library, game pages, store browsing, settings and media features into one app. The frontend is plain JavaScript and CSS; Electron provides the desktop window, and a local Node.js server connects it to Steam and Windows features.

## Get started

### Requirements

- Windows
- Node.js (required to run from source or build the desktop app)
- Steam for Steam sign-in, library and store functions

### Run in a browser

Double-click `start.bat`. It starts the local server at `http://127.0.0.1:5577/` and opens SS5 in your browser. Close the command window to stop the server.

Alternatively, run `npm install` once and then `npm run serve` from this folder.

### Build the Windows app

Double-click `build.bat`, or run `npm install` followed by `npm run build`. The packaged app is created under `dist/SS5-win32-x64/SS5.exe`. Keep the whole packaged folder together when moving or sharing the build.

To start the Electron app from source after installing dependencies, run `npm start`.

## What’s in SS5

- Home screen with Games and Media tabs, a configurable game row, Explore cards, search and Steam Store access.
- Game Library with sorting, filtering, game pages, a random installed-game picker and an Add Games menu for folders or game files. Its selected tab and filters are remembered.
- Steam sign-in, multiple local profiles, library refresh and an optional Steam Web API key.
- Store browsing, downloads and game launch actions connected to Steam when available.
- Control Center with game, library, notification, search, sound, screen, settings and power controls. Notifications can be silenced with Do Not Disturb, and game-linked alerts can open their game page.
- Create menu and Media Gallery for supported screenshots and video captures.
- Settings for language, font, design, startup, Home, sound, notifications, screen size, controllers and storage.
- PS5 menu sounds: moving, selecting, going back and the start-up in two sets (`sounds/menu-ps5/`, `sounds/menu-ps5-v2/`, picked in Settings › Sound › Menu Sounds), and the PS5 notification sound for every pop-up (`sounds/ps5-notification.mp3`).
- Optional integrations and sources that depend on the feature being enabled and its service or device being available.

Open **Settings › User Guide** inside the launcher for setup steps, controls and current limitations. Keep that guide updated whenever a user-visible feature, workflow, shortcut or setting changes.

See [41 launcher feature ideas](docs/feature-ideas.md) for what shipped in the latest polish update and possible directions for later updates.

## Screenshots

These 15-second animated previews are based on the supplied SS5 captures. The account avatar and profile details have been blurred in the affected images.

| Screen | Preview |
|---|---|
| Cold boot | ![Cold boot animation](docs/screenshots/boot.gif) |
| Home screen | ![Home screen with game artwork](docs/screenshots/home.gif) |
| Game page | ![Game page with Play and activity](docs/screenshots/game-hub.gif) |
| Game Library | ![Game Library grid](docs/screenshots/library.gif) |
| Settings menu | ![Settings menu](docs/screenshots/settings.gif) |
| Welcome | ![Welcome screen with profile details blurred](docs/screenshots/welcome.gif) |

## Project layout

```text
SS5/
├── assets/                 App logo, game artwork and other assets
├── config/                 Browser-mode defaults and catalog data
├── css/                    Screen and component styles
├── data/                   Local runtime settings and cache
├── docs/
│   ├── engineering-notes/  Reverse-engineering crawl notes
│   └── third-party-notices.md
├── fonts/                  Interface fonts
├── js/
│   ├── locales/            Translations
│   ├── ui/                 Reusable UI controls and components
│   └── views/              Home, library, settings and other screens
├── media/                  Themes, boot visuals and manifests
├── sounds/                 UI sounds and sound themes
├── dist/                   Packaged Windows builds
├── electron-main.js        Electron desktop entry point
├── index.html              Frontend shell
├── server.js               Local server and Steam API routes
└── package.json            App metadata and development commands
```

`data/`, `dist/` and `node_modules/` are local/generated folders. They are not required in source control. A build made with `build.bat` gets a new, empty Electron profile ID and saves its later settings/accounts under `%APPDATA%/SS5-build-profiles/`. This keeps developer accounts out of the build without deleting them. Running Electron from source uses its normal per-user profile; browser mode uses `data/` in this project folder.

## How the app is organized

- `js/app.js` starts the app, registers screens and connects shared input and state.
- `js/state.js` holds shared app state and the event bus.
- `js/views/` contains full screens, including the in-app User Guide in `guide.js`.
- `js/ui/` contains shared tiles, overlays, dialogs, file browser and other components.
- `js/sound.js` loads and plays UI sounds and music; `js/input.js` handles keyboard and controller input.
- `server.js` serves the frontend on localhost and handles local Steam integration routes.
- `electron-main.js` creates the Windows desktop window and opens external links safely.

Keep files in their existing feature folders when adding code. Put browser defaults and static browser config in `config/`, project documentation in `docs/`, reusable interface pieces in `js/ui/`, and full screens in `js/views/`.

## Local data and connected services

SS5’s local server listens on the loopback address, so it is available only on this PC. Preferences, profiles and cached library data are stored locally. Steam receives requests when you sign in or use Steam library and store features. Other integrations contact their service only when you use them. Keep API keys and account credentials private.

## Credits

The SS5 launcher is developed by **5l41** and **Blue Sally**. SS5 is a fan-made project and is not affiliated with Sony Interactive Entertainment or Valve. Steam names, images and game information belong to their respective owners. Third-party source notices are retained in `docs/third-party-notices.md` and in the source files where required.
