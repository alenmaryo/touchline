// Copies the game files from the repo root into app/games/touchline so the repo keeps a single copy of the game.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const repo = path.resolve(__dirname, '..', '..'), dest = path.resolve(__dirname, '..', 'app', 'games', 'touchline');
for (const f of ['index.html', 'style.css', 'data.js', 'pool.js', 'people.js', 'world.js', 'scout.js', 'deals.js', 'club.js', 'engine.js', 'action.js', 'action_ai.js', 'action_sets.js', 'game.js', 'draft.js', 'net.js', 'ui.js', 'world_ui.js', 'club_ui.js', 'action_view.js', 'action_ui.js', 'match_ui.js', 'mp_ui.js', 'peerjs.min.js', 'three.min.js', 'actors.js', 'textures.js', 'boot.js']) fs.copyFileSync(path.join(repo, f), path.join(dest, f));
const mf = path.join(dest, 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8'));
let sha = process.env.GITHUB_SHA || ''; if (!sha) { try { sha = cp.execSync('git rev-parse HEAD', { cwd: repo }).toString().trim(); } catch (e) { /* not a git checkout */ } }
if (sha) m.sha = sha.slice(0, 7);
fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
console.log('game synced, sha', m.sha);
