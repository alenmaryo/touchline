// Builds Touchline-Setup.exe (NSIS) from dist/Dugout-win32-x64. Needs makensis: `apt install nsis` / `choco install nsis`.
// Set MAKENSIS to override the binary. Works on Linux, macOS and Windows (no Wine).
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'app', 'package.json'), 'utf8')).version;
function findMakensis() {
  if (process.env.MAKENSIS) return { bin: process.env.MAKENSIS };
  for (const bin of ['makensis', 'C:\\Program Files (x86)\\NSIS\\makensis.exe', 'C:\\Program Files\\NSIS\\makensis.exe']) {
    if (spawnSync(bin, ['-VERSION']).status === 0) return { bin };
  }
  // fallback: NSIS tools cached by electron-builder, if present
  const c = path.join(os.homedir(), '.cache', 'electron-builder');
  if (fs.existsSync(c)) for (const d of fs.readdirSync(c).filter(x => x.startsWith('nsis-3'))) for (const v of fs.readdirSync(path.join(c, d))) {
    const nd = path.join(c, d, v), bin = path.join(nd, process.platform === 'darwin' ? 'mac' : 'linux', 'makensis');
    if (fs.existsSync(bin)) return { bin, env: { NSISDIR: nd, NSISCONFDIR: nd } };
  }
  return null;
}
const m = findMakensis();
if (!m) { console.error('makensis not found. Install NSIS (apt install nsis / choco install nsis) or set MAKENSIS.'); process.exit(1); }
const src = path.join(root, 'dist', 'Dugout-win32-x64'), out = path.join(root, 'dist', 'Touchline-Setup.exe');
if (!fs.existsSync(path.join(src, 'Dugout.exe'))) { console.error('Run `npm run build` first.'); process.exit(1); }
const r = spawnSync(m.bin, ['-V2', `-DVERSION=${version}`, `-DSRC=${src}`, `-DOUT=${out}`, `-DICON=${path.join(root, 'app', 'build', 'icon.ico')}`, path.join(root, 'installer', 'installer.nsi')], { stdio: 'inherit', env: { ...process.env, ...(m.env || {}) } });
if (r.status !== 0) process.exit(r.status || 1);
console.log('SETUP', out, (fs.statSync(out).size / 1048576).toFixed(1) + ' MB');
