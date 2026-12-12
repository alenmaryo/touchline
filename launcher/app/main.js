'use strict';
// Dugout launcher - main process.
// Library, playtime tracking, isolated per-game storage, GitHub-based game updates.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const AdmZip = require('adm-zip');

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,40}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const MAX_UPDATE_BYTES = 60 * 1024 * 1024;

if (!app.requestSingleInstanceLock()) { app.quit(); }
// "Dugout.exe --play <id>" (used by the game's desktop shortcut) starts the game directly, without the launcher window.
function playArg(argv) {
  const i = argv.findIndex(a => a === '--play' || a.startsWith('--play='));
  if (i < 0) return null;
  const id = argv[i].includes('=') ? argv[i].split('=')[1] : argv[i + 1];
  return typeof id === 'string' && ID_RE.test(id) ? id : null;
}
app.setAppUserModelId('dev.alenmaryo.dugout');

let userData, LIB_FILE, UPD_DIR;
let lib = { settings: { lang: 'tr', minimizeOnPlay: true, gameFullscreen: false, autoCheck: true }, stats: {}, custom: [] };
let mainWin = null;
const running = new Map(); // id -> { win, start }

// ---------- persistence ----------
function loadLib() {
  try {
    const j = JSON.parse(fs.readFileSync(LIB_FILE, 'utf8'));
    lib = { settings: { ...lib.settings, ...(j.settings || {}) }, stats: j.stats || {}, custom: Array.isArray(j.custom) ? j.custom : [] };
  } catch (e) { /* first run or unreadable: keep defaults */ }
}
function saveLib() {
  try {
    fs.mkdirSync(path.dirname(LIB_FILE), { recursive: true });
    const tmp = LIB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(lib, null, 1));
    fs.renameSync(tmp, LIB_FILE);
  } catch (e) { console.error('saveLib failed', e); }
}
const stat = id => (lib.stats[id] = lib.stats[id] || { playtime: 0, sessions: 0, lastPlayed: 0, favorite: false });

// ---------- game discovery ----------
function readManifest(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    if (!m || !ID_RE.test(m.id) || !m.name) return null;
    m.entry = m.entry || 'index.html';
    if (m.repo && !REPO_RE.test(m.repo)) delete m.repo;
    return m;
  } catch (e) { return null; }
}
function insideDir(dir, rel) {
  const full = path.resolve(dir, rel);
  return full.startsWith(path.resolve(dir) + path.sep) ? full : null;
}
function discover() {
  const games = new Map();
  const bundled = path.join(__dirname, 'games');
  let names = [];
  try { names = fs.readdirSync(bundled); } catch (e) { /* none */ }
  for (const n of names) {
    const dir = path.join(bundled, n), m = readManifest(dir);
    if (!m) continue;
    const upd = path.join(UPD_DIR, m.id);
    const useUpd = fs.existsSync(path.join(upd, m.entry));
    games.set(m.id, { ...m, dir: useUpd ? upd : dir, source: 'bundled', updated: useUpd });
  }
  for (const c of lib.custom) {
    if (!ID_RE.test(c.id) || games.has(c.id) || !fs.existsSync(path.join(c.dir, c.entry))) continue;
    games.set(c.id, { id: c.id, name: c.name, tagline: c.tagline || '', description: '', version: '', accent: c.accent || '#6ea8ff', entry: c.entry, dir: c.dir, source: 'custom', genre: [], window: { width: 1280, height: 800 } });
  }
  return games;
}
function publicGame(g) {
  const s = stat(g.id);
  const { dir, ...rest } = g;
  return { ...rest, ...s, version: s.version || g.version, sha: s.sha || g.sha || '', running: running.has(g.id) };
}

// ---------- windows ----------
function createMain() {
  mainWin = new BrowserWindow({
    width: 1180, height: 740, minWidth: 920, minHeight: 600,
    frame: false, backgroundColor: '#0b0e13', show: false, title: 'Dugout',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWin.webContents.on('will-navigate', e => e.preventDefault());
  mainWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWin.on('closed', () => { mainWin = null; });
  mainWin.on('maximize', () => send('win:max', true));
  mainWin.on('unmaximize', () => send('win:max', false));
}
function send(ch, payload) { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(ch, payload); }

function play(id) {
  const g = discover().get(id);
  if (!g) return { ok: false, error: 'not-found' };
  const cur = running.get(id);
  if (cur) { if (cur.win.isMinimized()) cur.win.restore(); cur.win.focus(); return { ok: true, already: true }; }
  const entry = insideDir(g.dir, g.entry);
  if (!entry || !fs.existsSync(entry)) return { ok: false, error: 'missing-entry' };
  const w = g.window || {};
  const win = new BrowserWindow({
    width: w.width || 1280, height: w.height || 800, minWidth: w.minWidth || 360, minHeight: w.minHeight || 480,
    title: g.name, backgroundColor: '#05080a', autoHideMenuBar: true, show: false,
    fullscreen: !!lib.settings.gameFullscreen,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { partition: 'persist:game-' + id, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  win.setMenuBarVisibility(false);
  const ses = win.webContents.session;
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:/.test(url)) shell.openExternal(url); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(entry);
  const rec = { win, start: Date.now() };
  running.set(id, rec);
  win.on('closed', () => {
    running.delete(id);
    const secs = Math.max(0, Math.round((Date.now() - rec.start) / 1000));
    const s = stat(id); s.playtime += secs; s.sessions += 1; s.lastPlayed = Date.now(); saveLib();
    send('game:state', { id, running: false, game: publicGame(discover().get(id) || g) });
    if (lib.settings.minimizeOnPlay && mainWin && !mainWin.isDestroyed()) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); }
    if (!mainWin) app.quit();
  });
  send('game:state', { id, running: true });
  if (lib.settings.minimizeOnPlay && mainWin && !mainWin.isDestroyed()) mainWin.minimize();
  return { ok: true };
}

// ---------- updates (GitHub) ----------
const GH_API = process.env.DUGOUT_TEST && process.env.DUGOUT_GH_API || 'https://api.github.com';
const GH_ZIP = process.env.DUGOUT_TEST && process.env.DUGOUT_GH_ZIP || 'https://codeload.github.com';
const GH_HEADERS = { 'User-Agent': 'Dugout-Launcher', Accept: 'application/vnd.github+json' };
async function checkUpdate(id) {
  const g = discover().get(id);
  if (!g || !g.repo) return { ok: false, error: 'no-repo' };
  try {
    const r = await fetch(`${GH_API}/repos/${g.repo}/commits?sha=${encodeURIComponent(g.branch || 'main')}&per_page=8`, { headers: GH_HEADERS, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { ok: false, error: 'http-' + r.status };
    const list = await r.json();
    const commits = list.map(c => ({ sha: c.sha.slice(0, 7), full: c.sha, message: String(c.commit.message).split('\n')[0].slice(0, 140), date: c.commit.author && c.commit.author.date, author: (c.commit.author && c.commit.author.name) || '' }));
    const installed = (stat(id).sha || g.sha || '').slice(0, 7);
    const latest = commits[0];
    // up to date when the installed commit is the newest one; treat unknown installed commits as "update available"
    return { ok: true, installed, latest, commits, available: !!latest && latest.sha !== installed };
  } catch (e) { return { ok: false, error: 'offline' }; }
}
async function applyUpdate(id) {
  if (running.has(id)) return { ok: false, error: 'running' };
  const g = discover().get(id);
  if (!g || !g.repo) return { ok: false, error: 'no-repo' };
  const chk = await checkUpdate(id);
  if (!chk.ok) return chk;
  try {
    const r = await fetch(`${GH_ZIP}/${g.repo}/zip/${chk.latest.full}`, { headers: { 'User-Agent': 'Dugout-Launcher' }, signal: AbortSignal.timeout(60000) });
    if (!r.ok) return { ok: false, error: 'http-' + r.status };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_UPDATE_BYTES) return { ok: false, error: 'too-large' };
    const zip = new AdmZip(buf);
    const tmp = path.join(UPD_DIR, '.tmp-' + id);
    fs.rmSync(tmp, { recursive: true, force: true });
    let files = 0;
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      const rel = e.entryName.split('/').slice(1).join('/'); // strip "<repo>-<sha>/"
      if (!rel || rel.startsWith('.git') || rel.startsWith('tests/')) continue;
      const dest = insideDir(tmp, rel);
      if (!dest) continue; // zip-slip guard
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.getData());
      files++;
    }
    if (!files || !fs.existsSync(path.join(tmp, g.entry))) { fs.rmSync(tmp, { recursive: true, force: true }); return { ok: false, error: 'bad-package' }; }
    const final = path.join(UPD_DIR, id), old = final + '.old';
    fs.rmSync(old, { recursive: true, force: true });
    if (fs.existsSync(final)) fs.renameSync(final, old);
    try { fs.renameSync(tmp, final); } catch (e) { if (fs.existsSync(old)) fs.renameSync(old, final); throw e; }
    fs.rmSync(old, { recursive: true, force: true });
    const s = stat(id); s.sha = chk.latest.sha; s.version = chk.latest.sha; s.updatedAt = Date.now(); saveLib();
    return { ok: true, sha: chk.latest.sha };
  } catch (e) { return { ok: false, error: 'failed' }; }
}

// ---------- IPC ----------
const okId = id => typeof id === 'string' && ID_RE.test(id);
function handlers() {
  ipcMain.handle('lib:list', () => ({ games: [...discover().values()].map(publicGame), settings: lib.settings, versions: { app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome }, dataDir: userData }));
  ipcMain.handle('game:play', (_e, id) => okId(id) ? play(id) : { ok: false });
  ipcMain.handle('game:favorite', (_e, id) => { if (!okId(id)) return; const s = stat(id); s.favorite = !s.favorite; saveLib(); return s.favorite; });
  ipcMain.handle('game:check', (_e, id) => okId(id) ? checkUpdate(id) : { ok: false });
  ipcMain.handle('game:update', (_e, id) => okId(id) ? applyUpdate(id) : { ok: false });
  ipcMain.handle('game:folder', (_e, id) => { const g = okId(id) && discover().get(id); if (g) shell.openPath(g.dir); });
  ipcMain.handle('game:reset-saves', async (_e, id) => {
    if (!okId(id) || running.has(id)) return { ok: false, error: 'running' };
    const { session } = require('electron');
    await session.fromPartition('persist:game-' + id).clearStorageData();
    return { ok: true };
  });
  ipcMain.handle('game:add', async () => {
    const r = await dialog.showOpenDialog(mainWin, { title: 'Oyun klasörünü seç / Choose a game folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const dir = r.filePaths[0];
    const man = readManifest(dir);
    const entry = (man && man.entry) || 'index.html';
    if (!fs.existsSync(path.join(dir, entry))) return { ok: false, error: 'no-entry' };
    let id = (man && man.id) || path.basename(dir).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'game';
    if (!ID_RE.test(id)) id = 'game';
    const all = discover();
    let n = 1, base = id; while (all.has(id)) id = base + '-' + (++n);
    lib.custom.push({ id, name: (man && man.name) || path.basename(dir), tagline: (man && man.tagline) || '', accent: (man && man.accent) || undefined, dir, entry });
    saveLib();
    return { ok: true, id };
  });
  ipcMain.handle('game:remove', (_e, id) => { if (!okId(id) || running.has(id)) return { ok: false }; lib.custom = lib.custom.filter(c => c.id !== id); delete lib.stats[id]; saveLib(); return { ok: true }; });
  ipcMain.handle('settings:set', (_e, patch) => {
    const allowed = { lang: v => v === 'tr' || v === 'en', minimizeOnPlay: v => typeof v === 'boolean', gameFullscreen: v => typeof v === 'boolean', autoCheck: v => typeof v === 'boolean' };
    for (const k of Object.keys(patch || {})) if (allowed[k] && allowed[k](patch[k])) lib.settings[k] = patch[k];
    saveLib(); return lib.settings;
  });
  ipcMain.handle('app:open-data', () => shell.openPath(userData));
  ipcMain.handle('win:action', (e, a) => {
    const w = BrowserWindow.fromWebContents(e.sender); if (!w) return;
    if (a === 'min') w.minimize(); else if (a === 'max') (w.isMaximized() ? w.unmaximize() : w.maximize()); else if (a === 'close') w.close();
    return w.isMaximized();
  });
}

app.on('second-instance', (_e, argv) => {
  const id = playArg(argv);
  if (id && play(id).ok) return;
  if (!mainWin) createMain();
  if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus();
});
app.whenReady().then(() => {
  userData = app.getPath('userData');
  LIB_FILE = path.join(userData, 'library.json');
  UPD_DIR = path.join(userData, 'games');
  fs.mkdirSync(UPD_DIR, { recursive: true });
  loadLib(); handlers();
  Menu.setApplicationMenu(null);
  const direct = playArg(process.argv);
  if (direct && play(direct).ok) {
    if (process.env.DUGOUT_TEST_DIRECT) setTimeout(() => { const r = running.get(direct); if (r) r.win.close(); }, 3000);
    return; // game only; the launcher opens on demand (second instance) or via its own shortcut
  }
  createMain();
  if (process.env.DUGOUT_TEST) runSelfTest();
});

// Headless self-test used by CI/dev: DUGOUT_TEST=<output dir>
async function runSelfTest() {
  const out = process.env.DUGOUT_TEST; fs.mkdirSync(out, { recursive: true });
  const shot = async (wc, name) => fs.writeFileSync(path.join(out, name), (await wc.capturePage()).toPNG());
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(2500); await shot(mainWin.webContents, '1_home.png');
  await mainWin.webContents.executeJavaScript("document.querySelector('[data-go=\"g:touchline\"]').click()"); await wait(2500);
  await shot(mainWin.webContents, '2_game.png');
  const r = play('touchline'); await wait(2500);
  const gw = running.get('touchline') && running.get('touchline').win;
  if (gw) { await shot(gw.webContents, '3_gamewin.png'); console.log('GAME TITLE', await gw.webContents.executeJavaScript('document.title + " | " + !!window.FM')); gw.close(); }
  await wait(800);
  console.log('PLAY', JSON.stringify(r), 'STATS', JSON.stringify(lib.stats.touchline));
  await mainWin.webContents.executeJavaScript("document.querySelector('[data-go=settings]').click()"); await wait(500);
  await shot(mainWin.webContents, '4_settings.png');
  const c = await checkUpdate('touchline'); console.log('CHECK', c.ok, c.error || (c.latest && c.latest.sha), c.available);
  if (process.env.DUGOUT_GH_API) {
    const u = await applyUpdate('touchline'); console.log('UPDATE', JSON.stringify(u));
    const g = discover().get('touchline'); console.log('AFTER', g.updated, g.dir, fs.existsSync(path.join(g.dir, 'index.html')), fs.existsSync(path.join(g.dir, 'tests')), JSON.stringify(publicGame(g).sha));
    const c2 = await checkUpdate('touchline'); console.log('RECHECK available=', c2.available);
    const r2 = play('touchline'); await wait(1500); console.log('PLAY-UPDATED', JSON.stringify(r2)); const w2 = running.get('touchline'); if (w2) console.log('TITLE', await w2.win.webContents.executeJavaScript('document.title')); if (w2) w2.win.close(); await wait(500);
  }
  app.exit(0);
}
app.on('window-all-closed', () => app.quit());
