// Build a portable Windows x64 package of Dugout from any OS (no Wine needed).
const { packager } = require('@electron/packager');
const ResEdit = require('resedit');
const _p = require('png-to-ico'); const pngToIco = _p.default || _p.imagesToIco || _p;
const fs = require('fs'), path = require('path');
const KEEP_LOCALES = new Set(['en-US.pak', 'tr.pak']);
(async () => {
  const pkg = JSON.parse(fs.readFileSync('app/package.json', 'utf8'));
  const out = path.resolve('dist');
  fs.rmSync(out, { recursive: true, force: true });
  const [dir] = await packager({
    dir: 'app', out, platform: 'win32', arch: 'x64', overwrite: true, asar: false, name: 'Dugout', prune: true,
    ignore: [/^\/build\/icon\.svg$/, /\/\.git/, /^\/node_modules\/\.bin/],
    appVersion: pkg.version
  });
  // trim unused Chromium locales (keeps English + Turkish)
  const loc = path.join(dir, 'locales');
  for (const f of fs.readdirSync(loc)) if (!KEEP_LOCALES.has(f)) fs.rmSync(path.join(loc, f));
  // embed icon + version info into the exe
  const exePath = path.join(dir, 'Dugout.exe');
  const ico = await pngToIco(['app/build/icon.png']);
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath));
  const res = ResEdit.NtExecutableResource.from(exe);
  const iconFile = ResEdit.Data.IconFile.from(ico);
  for (const g of ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, iconFile.icons.map(i => i.data));
  }
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  const lang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
  vi.setStringValues(lang, { ProductName: 'Dugout', FileDescription: 'Dugout Game Launcher', CompanyName: 'alenmaryo', LegalCopyright: 'MIT License', OriginalFilename: 'Dugout.exe', InternalName: 'Dugout' });
  vi.setFileVersion(...pkg.version.split('.').map(Number), 0); vi.setProductVersion(...pkg.version.split('.').map(Number), 0);
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log('BUILT', dir);
})().catch(e => { console.error('BUILD FAIL', e); process.exit(1); });
