// Headless smoke test: starts a mock GitHub, launches the app under Xvfb, plays/updates the bundled game.
// Needs: xvfb-run (Linux). Usage: npm test
const { spawn, execFileSync } = require('child_process');
const path = require('path'), fs = require('fs'), os = require('os');
const root = path.join(__dirname, '..');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'dugout-ud-')), shots = fs.mkdtempSync(path.join(os.tmpdir(), 'dugout-shots-'));
const mock = spawn(process.execPath, [path.join(__dirname, 'mock-github.js')], { stdio: 'inherit' });
setTimeout(() => {
  let out = '';
  try {
    out = execFileSync('xvfb-run', ['-a', '-s', '-screen 0 1400x900x24', path.join(root, 'node_modules/.bin/electron'), '--no-sandbox', '--disable-gpu', '--user-data-dir=' + ud, path.join(root, 'app')],
      { env: { ...process.env, DUGOUT_TEST: shots, DUGOUT_GH_API: 'http://127.0.0.1:8799', DUGOUT_GH_ZIP: 'http://127.0.0.1:8799' }, encoding: 'utf8', timeout: 120000 });
  } catch (e) { out = (e.stdout || '') + (e.stderr || ''); }
  // direct mode: `--play touchline` opens only the game, logs playtime and exits when it is closed
  let direct = '';
  try {
    execFileSync('xvfb-run', ['-a', '-s', '-screen 0 1400x900x24', path.join(root, 'node_modules/.bin/electron'), '--no-sandbox', '--disable-gpu', '--user-data-dir=' + ud + '-direct', path.join(root, 'app'), '--play', 'touchline'],
      { env: { ...process.env, DUGOUT_TEST_DIRECT: '1' }, encoding: 'utf8', timeout: 60000 });
    const lib = JSON.parse(fs.readFileSync(ud + '-direct/library.json', 'utf8'));
    direct = lib.stats.touchline && lib.stats.touchline.sessions === 1 ? 'DIRECT PLAY OK' : 'DIRECT PLAY BAD';
  } catch (e) { direct = 'DIRECT PLAY FAIL ' + e.message.split('\n')[0]; }
  out += '\n' + direct;
  mock.kill();
  const need = ['GAME TITLE Touchline', '"ok":true', 'CHECK true', 'UPDATE {"ok":true', 'RECHECK available= false', 'TITLE Touchline', 'DIRECT PLAY OK'];
  const miss = need.filter(n => !out.includes(n));
  console.log(out.split('\n').filter(l => /GAME|PLAY|CHECK|UPDATE|AFTER|RECHECK|TITLE|DIRECT/.test(l)).join('\n'));
  console.log(miss.length ? 'SMOKE FAIL, missing: ' + miss.join(' | ') : 'SMOKE OK (screenshots in ' + shots + ')');
  process.exit(miss.length ? 1 : 0);
}, 800);
