<div align="center">

<img src="image.png" alt="SS5" width="120">

# SS5 — Steam Station 5

**A console-style home screen for your Steam library on Windows.**
Pick up a controller, sit on the couch, and use your PC like a console.

`v1.0.3` · Windows · Electron + Node.js · by **5l41** and **Blue Sally**

![Home screen](docs/screenshots/home.webp)

</div>

---

## The tour

Every clip is a real recording of the launcher at 1280 px and 10 fps. Nothing is mocked up; friends' names and pictures are blurred.

### Boot
The start-up animation, left alone for 15 seconds with no input.

![Boot](docs/screenshots/boot.webp)

### Welcome
Pick who is playing, just like a console profile screen.

![Welcome](docs/screenshots/welcome.webp)

### Home
Your games in one row, with big artwork and Play one button away.

![Home](docs/screenshots/home.webp)

### Explore
The Explore cards: greeting, playtime, trophies, storage, friends, recently played, news, today's play, this week's stats and live PC usage.

![Explore](docs/screenshots/explore.webp)

### Control Center
Press the PS button (or `Ctrl+Alt+Home`) from anywhere for games, notifications, sound, power and more.

![Control Center](docs/screenshots/control-center.webp)

### Game Base
Your Steam friends in the Control Center, online first, and the full-screen Game Base with Parties, Friends, Friend Requests and Search, laid out like the PS5's.

![Game Base](docs/screenshots/game-base.webp)

### Profile
Your PS5-style profile: trophy level, most played, games, friends and About Me, with a banner from your favourite game. Change your online status (Online, Busy, Appear Offline), your name, picture and banner, and open your friends' profiles.

![Profile](docs/screenshots/profile.webp)

![Online status](docs/screenshots/profile-status.jpg)

### Game Library
Your whole collection in a grid, with sorting, filters and favorites.

![Game Library](docs/screenshots/library.webp)

### Settings
Everything is adjustable: look, sound, startup, notifications, controllers, tweaks and the phone companion.

![Settings](docs/screenshots/settings.webp)

---

## Features

**Console feel**
- Fully usable with a DualSense or Xbox controller. Mouse cursor and PC tooltips hide until you touch the mouse or keyboard.
- PS button / `Ctrl+Alt+Home` takes you back to SS5, even while a game runs. Optional tweak stops Steam Big Picture from grabbing the PS button.
- Games launch without the Steam window popping up. SS5 fades out into the game and shows **Playing** when you come back.
- Start with Windows, optionally **instead of Steam**. Steam can be kept quietly in the background.
- PS5-style menu and notification sounds, accent colors, interface size, read aloud, screensaver and break reminders.

**Your games**
- Steam library with playtime, size on disk, ratings and personal notes per game.
- Steam achievements shown as trophies with bronze / silver / gold / platinum grades based on global rarity.
- Price and PC requirements, latest news, community and guides, open game folder, verify files and uninstall.
- Random game picker, weekly stats, today's playtime and storage overview.

**Social and system**
- Steam friends with online and in-game alerts, chat and profile shortcuts. **No Web API key needed**: SS5 reads the friends list Steam keeps on your PC and each friend's public profile.
- **Game Base** in the Control Center: friends online first, then offline, with their game, as on the PS5.
- **Profiles like the PS5**: your own (Overview, Games, Friends, Shared tabs, trophy level, About Me, banner, View Profile Picture, sort your games) and your friends' (status, most played, member since, About, Send Message).
- Online status with the PS5's three: Online, Busy (works as Do Not Disturb) and Appear Offline. Shows **Playing** with the game while one runs.
- Do Not Disturb, sleep / restart / shut down, and a "turn off the PC in…" timer.
- Controller test, settings backup and restore.

**Phone Companion**
- A read-only PS5-style page for your phone (home, library, trophies, PC stats) on your home Wi-Fi. Turn it on in **Settings › System › Phone Companion** and open the address it shows. It is protected by a private code and can never launch, change or delete anything.

## Get started

**Requirements:** Windows, [Node.js](https://nodejs.org), and Steam.

| Want to… | Do this |
|---|---|
| Build the app | Double-click `build.bat` → run `dist/SS5-win32-x64/SS5.exe` |
| Run from source | `npm install` then `npm start` |
| Try it in a browser | Double-click `start.bat` (opens `http://127.0.0.1:5577/`) |

Keep the whole `dist/SS5-win32-x64/` folder together when moving the build. Open **Settings › User Guide** inside the launcher for controls and setup steps.

## Controls

| Controller | Keyboard | Action |
|---|---|---|
| D-pad / stick | Arrow keys | Move |
| ✕ / A | Enter | Select |
| ○ / B | Esc / Backspace | Back |
| PS / Guide | F1 / `Ctrl+Alt+Home` | Control Center / back to SS5 |
| Options | F2 / O | Game options |
| L1 / R1 | Q / E | Switch tabs |

## Privacy

SS5 runs a local server on `127.0.0.1`, so it is only reachable from your PC. Settings, profiles and library cache stay on your computer. Steam is contacted only for sign-in, library, store, friends and achievement features. The optional Phone Companion is read-only, only on your local network, and needs its private code. Keep your Steam Web API key private.

## Project layout

```text
SS5/
├── assets/            Logo and artwork
├── config/            Browser-mode defaults and catalog data
├── css/               Styles
├── docs/              Feature ideas and README recordings
├── fonts/             Interface fonts
├── js/
│   ├── ui/            Shared components (tiles, dialogs, trophies, Explore)
│   └── views/         Full screens (home, library, settings, store…)
├── media/             Themes and boot visuals
├── phone/             Phone Companion page
├── sounds/            UI sounds
├── electron-main.js   Desktop window, PS-button shortcut
├── server.js          Local server: Steam, Windows and phone routes
└── package.json
```

`data/`, `dist/` and `node_modules/` are generated locally and are not in source control.

## Credits

Developed by **5l41** and **Blue Sally**. The original UI code comes from **arisqz** (gamesimu.com) under the MIT license.

Some layout details (the profile menu order, Play Game, the Settings list) were checked against [PS5 Interactive UI](https://www.figma.com/community/file/1059509432545988663/ps5-interactive-ui) by Jarrett Harris (CC BY 4.0).

SS5 is a fan project and is not affiliated with Sony Interactive Entertainment or Valve. Steam names, images and game information belong to their owners.
