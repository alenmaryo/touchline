# Touchline

A mobile-first, 2D football (soccer) manager game that runs entirely in the browser. No build step, no dependencies.

Pick a club from 12 fictional teams, set your formation and lineup, and watch your matches play out live on a 2D pitch. Manage a 22-round season: tactics, substitutions, transfers, finances and board confidence (you can get sacked).

## Download (Windows)

Get `Touchline-Setup.exe` from the [latest release](../../releases/latest) and double-click it. It installs the Dugout launcher and the game automatically (per-user, no admin rights) and puts two shortcuts on the desktop: **Dugout** (the launcher) and **Touchline** (starts the game directly). Uninstall from Settings > Apps. The installer is unsigned, so SmartScreen may warn: choose *More info*, then *Run anyway*.

To publish a new build: open the **Actions** tab, pick **Build Windows installer** and press **Run workflow** (or push a tag like `v1.2.0`). The launcher and installer source are in [`launcher/`](launcher).

## Play in the browser

Open `index.html` in any modern browser, or serve the folder:

```
python3 -m http.server 8000
```

Saves are stored in your browser's localStorage.

## Features

- Tick-based 2D match engine: 22 players, shots, tackles, fouls, cards, penalties, corners, injuries, substitutions
- Formations (4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 5-3-2, 4-1-4-1) and live tactics
- Statistical simulation for AI-vs-AI matches
- Transfer market, finances, player progression, retirements and regens
- Multi-season career with autosave

## Files

- `data.js` – teams, formations, player rating helpers
- `engine.js` – match simulation
- `game.js` – world, season loop, transfers, saves
- `ui.js`, `match_ui.js` – screens and canvas match renderer
- `boot.js` – startup
- `tests/run.js` – assertion tests with a seeded RNG (`node tests/run.js`); `t_*.js` are stat-printing calibration scripts

## License

MIT
