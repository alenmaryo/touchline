# Touchline

A mobile-first, 2D football (soccer) manager game that runs entirely in the browser. No build step, no dependencies.

Pick a club from 12 fictional teams, set your formation and lineup, and watch your matches play out live on a 2D pitch. Manage a 22-round season: tactics, substitutions, transfers, finances and board confidence (you can get sacked).

## Download (Windows)

Get `Touchline-Setup.exe` from the [latest release](../../releases/latest) and double-click it. It installs the Dugout launcher and the game automatically (per-user, no admin rights) and puts two shortcuts on the desktop: **Dugout** (the launcher) and **Touchline** (starts the game directly). Uninstall from Settings > Apps. The installer is unsigned, so SmartScreen may warn: choose *More info*, then *Run anyway*.

To publish a new build: open the **Actions** tab, pick **Build Windows installer** and press **Run workflow** (or push a tag like `v1.2.0`). The launcher and installer source are in [`launcher/`](launcher).

## Real players (optional)

The game ships with fictional players only. You can fill the 12 fictional clubs with real names from your own file:

1. Download `players.csv.gz` from [transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets) (CC0).
2. Convert it: `node tools/convert-transfermarkt.js players.csv.gz my-players.json --leagues GB1,ES1,L1,IT1,FR1,TR1 --top 1500`
3. In the game, open **New career**, press **Load player file** and pick `my-players.json`.

Better players go to stronger clubs and ratings are blended with each club's strength, so the league stays balanced. The dataset has market values, not skill ratings, so ratings are estimated from value and age. The file stays in your browser (localStorage); existing careers are not affected. Please keep real-player data out of public repositories.

File format: `{"format":"touchline-pool","version":1,"name":"...","players":[{"name":"...","age":25,"pos":"ST","ovr":78,"pot":80}]}` with `pos` one of GK, CB, LB, RB, DM, CM, AM, LW, RW, ST.

## Play in the browser

Open `index.html` in any modern browser, or serve the folder:

```
python3 -m http.server 8000
```

Saves are stored in your browser's localStorage.

To move a career to another browser or computer, use **Club > Save file > Download save** and load the file there.

## Play with friends

**Play with friends** on the title screen opens a league for up to 8 managers. One player hosts and sends the invite link or the 6-character code; everyone else opens the link in a browser on any computer or phone.

- The host picks the league size (4, 6, 8 or 12 clubs), one or two rounds, equal or normal squads, transfers and an optional ready timer. Computer managers run the remaining clubs.
- **Draft** (optional): squads start empty and managers pick 16 players each in snake order, under a spending cap, with 45 seconds per pick. The pool is either fully open or dealt in small sets. Three more picks follow at mid-season, with the last club picking first.
- A matchday starts when everyone is ready. All matches with a human manager run at the same time; you can watch any of them, change tactics and make substitutions while they run. Each manager has 3 pauses per matchday.
- The host chooses between a **quick league** (one small division, optionally with a draft) and a **shared career** (one country, two divisions with 24 clubs, cup, youth, scouts, contracts, loans and staff, season after season).
- Offers for a friend's player go to that friend, who accepts or rejects them.
- If you lose the connection, the assistant takes over your team until you are back. The host's browser saves the league, so it can be reopened later with the same code.

There is no game server: browsers connect to each other with WebRTC. The free public [PeerJS](https://peerjs.com) server is used only to find each other. The host has to keep the game open. To use your own matchmaking server, for example on a LAN, run `npx peerjs --port 9000` and add `?peer=HOST:9000` to the address on every computer. On an `https` page the server needs TLS as well, so serve the game folder over plain `http` in that case.

## Features

- Tick-based 2D match engine: 22 players, shots, tackles, fouls, cards, penalties, corners, injuries, substitutions
- Formations (4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 5-3-2, 4-1-4-1) and live tactics
- Statistical simulation for AI-vs-AI matches
- Players with character: personality, specialities, experience and morale. They develop week by week, depending on age, playing time and professionalism
- Teach a player a new position, give a youngster a mentor, talk to your players and keep your promises
- Four fictional countries with two divisions each (96 clubs), promotion and relegation, a cup in every country and a Continental Cup, with penalty shoot-outs
- A youth intake every season and a youth team of your own
- Other clubs' players are only as clear as you know them: send scouts to explore a country, find a type of player, watch one man or your next opponent (can be switched off)
- Big chances in third person, seen from behind your player in 3D: run with the ball, beat your man, shoot or pass; rebounds stay in play. You also take penalties, free kicks (with a wall and a bending ball) and corners yourself. Three levels, keyboard and mouse or touch, with a quick 2D shot for those who prefer it
- Weather that changes how a match plays, with a forecast before you pick the team
- Contracts, and transfers in two steps: first a fee with the club (sell-on share, a player in exchange), then wage, length, role and release clause with the player. Free transfers, summer and winter windows, loans both ways
- A wage budget, staff you hire, a training ground, youth centre and stadium you build, a three-year plan from the board, job offers, club records and legends
- Retirements and regens
- Multi-season career with autosave

## Files

- `data.js` – teams, formations, player rating helpers
- `pool.js` – optional real-player file loader
- `tools/` – converter for real-player data
- `engine.js` – match simulation
- `game.js` – world, season loop, transfers, saves
- `people.js` – personality, specialities, morale, development, mentoring, weather
- `world.js` – countries, leagues, promotion, cups, penalty shoot-outs, youth teams
- `scout.js` – what you know about players, scouts and their reports
- `deals.js` – contracts, transfer windows, negotiations, loans
- `club.js` – staff, facilities, board plan, reputation, records
- `draft.js` – the draft: pool, order, spending cap and computer picks
- `net.js` – leagues with friends: host, client and protocol, without any network or screen code
- `mp_ui.js` – connections (PeerJS) and screens for leagues with friends; `peerjs.min.js` is PeerJS 1.5.5 (MIT)
- `ui.js`, `world_ui.js`, `club_ui.js`, `match_ui.js` – screens and canvas match renderer
- `action.js` – the key moment in third person: running, skill moves, shots, passes and the ball, without any screen code; `action_ai.js` – how defenders, team-mates and keeper think; `action_sets.js` – free kicks, penalties and corners
- `action_view.js` – the 3D stage: footballers, pitch, stadium, light; `action_ui.js` – camera and controls
- `three.min.js` is Three.js r160 (MIT). `actors.js` (the 3D footballer and his animations) and `textures.js` (grass, cloth folds, skin and boots) are made by `tools/build_actors.py` and `tools/build_textures.py` from [Gameplay Football](https://github.com/google-research/football/tree/master/third_party/gfootball_engine) by Bastiaan Konings Schuiling (public domain). They are only loaded when a match needs them
- `boot.js` – startup
- `tests/run.js` – assertion tests with a seeded RNG (`node tests/run.js`); `t_seed.js` covers replays and save files, `t_people.js` players and their development, `t_world.js` leagues, cups, youth and scouting, `t_deals.js` contracts, loans, staff and the board, `t_net.js` leagues with friends over a simulated network, `t_action.js` the chances and dead balls in third person; the other `t_*.js` are stat-printing calibration scripts

## License

MIT
