// Embeds the icon and version info into Dugout.exe (pure JS, no Wine) and trims unused Chromium locales.
const fs = require('fs'), path = require('path');
const ResEdit = require('resedit');
const KEEP = new Set(['en-US.pak', 'tr.pak']);
module.exports = async function embed(appOutDir, version, exeName = 'Dugout.exe') {
  const loc = path.join(appOutDir, 'locales');
  if (fs.existsSync(loc)) for (const f of fs.readdirSync(loc)) if (!KEEP.has(f)) fs.rmSync(path.join(loc, f));
  const _p = require('png-to-ico'), pngToIco = _p.default || _p.imagesToIco || _p;
  const ico = await pngToIco([path.join(__dirname, '..', 'app', 'build', 'icon.png')]);
  const exePath = path.join(appOutDir, exeName);
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath));
  const res = ResEdit.NtExecutableResource.from(exe);
  const iconFile = ResEdit.Data.IconFile.from(ico);
  for (const g of ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)) ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, iconFile.icons.map(i => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  const lang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
  vi.setStringValues(lang, { ProductName: 'Dugout', FileDescription: 'Dugout Game Launcher', CompanyName: 'alenmaryo', LegalCopyright: 'MIT License', OriginalFilename: exeName, InternalName: 'Dugout' });
  const v = version.split('.').map(Number); vi.setFileVersion(v[0], v[1] || 0, v[2] || 0, 0); vi.setProductVersion(v[0], v[1] || 0, v[2] || 0, 0);
  vi.outputToResourceEntries(res.entries); res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
};
