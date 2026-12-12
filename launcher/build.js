// Build a portable Windows x64 package of Dugout from any OS (no Wine needed).
const { packager } = require('@electron/packager');
const fs = require('fs'), path = require('path');
(async () => {
  const pkg = JSON.parse(fs.readFileSync('app/package.json', 'utf8'));
  const out = path.resolve('dist');
  fs.rmSync(out, { recursive: true, force: true });
  const [dir] = await packager({
    dir: 'app', out, platform: 'win32', arch: 'x64', overwrite: true, asar: false, name: 'Dugout', prune: true,
    ignore: [/^\/build\/icon\.svg$/, /\/\.git/, /^\/node_modules\/\.bin/],
    appVersion: pkg.version
  });
  await require('./scripts/embed-exe')(dir, pkg.version);
  console.log('BUILT', dir);
})().catch(e => { console.error('BUILD FAIL', e); process.exit(1); });
