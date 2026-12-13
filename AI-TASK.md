# SS5 — briefing for an AI assistant

Read this whole file before you change anything. The first part explains the
project. The second part is your task. The third part lists the rules.

---

## 1. What SS5 is

**SS5 — Steam Station 5** is a PS5-style launcher for a PC's **Steam** library.
It looks and feels like the PS5 home screen, but every game comes from the
user's Steam account. It runs as a Windows app (Electron) or in a normal browser.

What it does today:

- **Sign-in:** the user signs in with Steam (OpenID), and can have several
  accounts. In the app, the sign-in happens in the user's normal browser.
- **Library:** the whole Steam library, read from Steam's own files
  (`appcache/librarycache`) plus artwork. Uninstalled games only show in the
  Game Library.
- **Install and Play:** both go through Steam. Install shows its progress in
  SS5. Play starts the game quietly (`steam.exe -silent -applaunch <appid>`):
  SS5 fades to black and minimises, shows the game as **Playing** (from
  Steam's `RunningAppID`), and comes back when the game closes.
- **PS button on the keyboard:** **Ctrl+Alt+Home**. In a game it brings SS5
  back to the home screen; in SS5 it goes back to the game.
- **Settings › System:**
  - *Start with Windows*, with the sub-option *Start SS5 Instead of Steam*.
  - *Tweaks*: *Keep Steam in the Background*, and *PS Button Goes to SS5*
    (hides Big Picture). Both are done by a hidden PowerShell loop that the
    server starts.
- **Sounds:** PS5 menu sounds (sets PS5 and PS5 V2), the PS5 startup sound,
  and a PS5 notification sound for pop-ups.
- **Console look:** the mouse cursor, Windows tooltips and scrollbars are
  hidden unless the mouse is used. Full controller support.

The original UI code came from **arisqz** (gamesimu.com) under the MIT
license; see `LICENSE`. Keep that credit.

## 2. Where things are

The repository is `C:\Users\5l41\Desktop\other github projects\SS5`.

- **Git:** branch `main`, remote `origin` = https://github.com/5l41dev/SS5
  (private).
- **Requirements:** Node.js and npm. `node_modules` is already installed
  (Electron included).

| Path | What it is |
|---|---|
| `server.js` | The local Node server, on port 5577; the app tries 5577–5580. It serves the files, plus the `/api/...` endpoints for Steam sign-in, library, install, launch, running game, Start with Windows and Tweaks. It also holds the Steam window keeper, which is an encoded PowerShell script. |
| `electron-main.js` | The Electron window (full screen), the Ctrl+Alt+Home global shortcut, and minimise/restore for games. |
| `index.html` | The single page. |
| `js/app.js` | The page starts here: boot, router and window state. |
| `js/browser-bridge.js` | `window.api`: settings, the library, launching, the running-game poll and notifications. It talks to `server.js`. |
| `js/views/` | The screens: `home.js`, `hub.js` (a game's page), `library.js`, `settings.js` plus `settingsSchema.js` (every setting), `quickmenu.js` (Control Center), `boot.js`, and others. |
| `js/ui/` | Shared UI parts: `coldboot.js` (the startup animation), `gamehub.js`, `toast.js` (notifications), `focusfx.js`, `dialogs.js`, and others. |
| `js/sound.js` | Sound themes and the PS5 menu sounds. |
| `js/input.js` | Keyboard, mouse and controller input; hides the PC parts of the UI. |
| `css/` | Styles. |
| `config/browser-defaults.json` | Default settings. |
| `sounds/`, `media/`, `fonts/`, `assets/` | Sounds, images, fonts and the app icon. |
| `start.bat` | Runs the server and opens the browser at http://127.0.0.1:5577/. |
| `build.bat` | Builds `dist\SS5-win32-x64\SS5.exe`. `dist/` is ignored by git. |
| `README.md` | The project page on GitHub. Its first line shows `image.png`. |
| `image.png` | The current README picture. |

**Running it:**

- In a browser: `node server.js 5577`, then open http://127.0.0.1:5577/.
- As the app: `.\node_modules\.bin\electron .`
- The user's data (Steam accounts, config) is kept locally, in Electron's
  userData folder or in `data/`. It never goes to a server.

**Moving around the UI with the keyboard:**

| Key | Action |
|---|---|
| Arrow keys | Move |
| Enter | Select |
| Esc / Backspace | Back |
| Home | Control Center |

The boot goes: cold boot animation, then press Enter, then the welcome screen
(pick a user with Enter), then the home screen.

---

## 3. Your task: screenshots for the README

Take clear, good-looking screenshots of the app and put them in `README.md`.

1. **Start the app** with `node server.js 5577` in the background, and open
   http://127.0.0.1:5577/. Use a 1920×1080 window, or 1600×900 at least.
   Wait for each animation to finish before you capture.
2. **Capture these screens** and save them as PNG in a new folder,
   `docs/screenshots/`:
   - `home.png`: the home screen with game tiles, focused on a game that has
     artwork.
   - `game-hub.png`: a game's page, with Play, artwork and activity.
   - `library.png`: the Game Library grid.
   - `control-center.png`: the Control Center (press Home).
   - `settings-tweaks.png`: Settings › System, showing Startup and Tweaks.
   - `welcome.png`: the welcome screen where you pick a user.
   - `boot.png` (optional): the cold boot animation at its brightest.
3. **Privacy first.** Before saving each picture, look at it. If it shows the
   user's real Steam name, profile picture, friends, e-mail or Steam ID,
   don't publish it like that. Blur or crop that part, or pick another view.
   If you're not sure, ask the user before pushing.
4. **Keep the files small.** Each PNG should be under about 1.5 MB. If one is
   bigger, scale it to 1600 px wide or compress it.
5. **Update `README.md`:**
   - Keep `image.png` at the top, unless one of your new pictures is clearly
     better; then use that one and delete `image.png`.
   - Add a **"Screenshots"** section after "What's in SS5". Each picture gets
     a short caption, for example *Home screen*, *A game's page*,
     *Game Library*, *Control Center*, *Settings › Tweaks*.
   - Use relative paths, like `docs/screenshots/home.png`.
6. **Check your work.** Open `README.md` and make sure every image path
   exists and is spelled exactly the same, upper and lower case included.
7. **Stop what you started.** Stop the server and any browser or Electron
   window you opened, and only those.

---

## 4. Rules for every change you make

- **Commit and push every change to GitHub** (`git push origin main`).
  - Each commit message needs a short **summary line** and a **description**:
    a few lines saying what changed and why.
  - End each commit message with this line:
    `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Don't break what works.** After a change, open the app and check the
  screens you touched. Look at the browser console for errors.
- **Never type the user's Steam password** or any other credential. Signing
  in is the user's job.
- **Don't download or add copyrighted material from third-party sites**, such
  as Sony sound rips or PlayStation logos. Files the user gives you are fine.
- **Keep the MIT credit** to arisqz in `LICENSE` and in the README.
- **Don't commit:** `node_modules/`, `dist/`, user data (`data/` contents,
  config with accounts), or secrets such as `.env` files and API keys.
- **When you finish, tell the user:**
  - what you changed;
  - which commit(s) you pushed;
  - anything you couldn't do, and why.
