# Dugout

A small, personal game launcher (Steam/Epic style) built with Electron and plain JavaScript. No framework, no build step for the UI.

**Features**
- Game library with cover art, favorites, search, last played and playtime tracking
- Each game runs in its own window with isolated storage (saves never mix between games)
- Update games straight from a GitHub repo (`manifest.json` -> `repo`), with a changelog feed
- Add any local HTML game folder ("Add game")
- Turkish / English UI, settings (minimize while playing, fullscreen, auto-check)

## Run / build
```
npm install
npm install --omit=dev --prefix app
npm start                # run the launcher
npm test                 # headless smoke test (Linux, needs xvfb)
npm run build            # dist/Dugout-win32-x64 (portable Windows build, works from Linux/macOS/Windows)
npm run setup            # dist/Touchline-Setup.exe (needs NSIS: apt install nsis / choco install nsis)
npm run dist             # both
```
The installer puts `Dugout` and `Touchline` shortcuts on the desktop; `Dugout.exe --play touchline` starts a game directly. The GitHub Actions workflow in the repo root builds and publishes the installer for free.

## Adding a game
Put a folder under `app/games/<id>/` containing the game and a `manifest.json`:
```json
{ "id": "mygame", "name": "My Game", "tagline": "...", "description": {"tr": "...", "en": "..."},
  "version": "1.0.0", "accent": "#6ea8ff", "entry": "index.html", "repo": "owner/repo", "branch": "main",
  "genre": ["Puzzle"], "window": { "width": 1280, "height": 800 } }
```
or use **Add game** in the launcher and pick any folder with an `index.html`.

## Data
Library and playtime: `%APPDATA%/Dugout/library.json`. Updated games: `%APPDATA%/Dugout/games/<id>/`.

The Windows build is unsigned, so SmartScreen may warn on first run ("More info" -> "Run anyway").

License: MIT
