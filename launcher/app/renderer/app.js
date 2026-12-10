'use strict';
// Dugout launcher UI (vanilla JS, no build step).
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TXT = {
  tr: {
    library: 'Kütüphane', settings: 'Ayarlar', games: 'OYUNLAR', search: 'Oyun ara…', addGame: 'Oyun ekle', play: 'OYNA', running: 'ÇALIŞIYOR · ÖNE GETİR',
    playtime: 'Oynama süresi', lastPlayed: 'Son oynanan', version: 'Sürüm', sessions: 'Oturum', never: 'Hiç', today: 'Bugün', yesterday: 'Dün', daysAgo: n => n + ' gün önce',
    about: 'Hakkında', info: 'Bilgi', developer: 'Geliştirici', genre: 'Tür', source: 'Kaynak', bundled: 'Yerleşik', custom: 'Özel (klasör)', updated: 'Güncellenmiş',
    news: 'Son değişiklikler', checkUpd: 'Güncellemeleri denetle', checking: 'Denetleniyor…', upToDate: 'Güncel', updateAvail: 'Güncelle', updating: 'İndiriliyor…', newVer: 'Yeni sürüm',
    offline: 'Sunucuya ulaşılamadı (çevrimdışı olabilirsin).', failed: 'İşlem başarısız oldu.', updDone: 'Güncellendi: ', closeFirst: 'Önce oyunu kapat.', noRepo: 'Bu oyun için güncelleme kaynağı yok.',
    openFolder: 'Oyun klasörünü aç', favorite: 'Favorilere ekle', unfavorite: 'Favorilerden çıkar', resetSaves: 'Kayıtlı verileri sıfırla', remove: 'Kütüphaneden kaldır',
    resetQ: 'Kayıtlı veriler silinsin mi?', resetD: 'Bu oyunun tüm kayıtları (kariyer, ayarlar) kalıcı olarak silinir.', cancel: 'Vazgeç', confirm: 'Sil', removeD: 'Oyun kütüphaneden kalkar. Klasördeki dosyalar silinmez.',
    resetDone: 'Kayıtlı veriler silindi.', added: 'Oyun eklendi.', noEntry: 'Klasörde index.html bulunamadı.', recent: 'Devam et', all: 'Tüm oyunlar', favs: 'Favoriler',
    emptyLib: 'Henüz oyun yok. Soldaki "Oyun ekle" ile index.html içeren bir klasör seç.', noResult: 'Eşleşen oyun yok.',
    sGeneral: 'Genel', lang: 'Dil', langD: 'Launcher arayüzü dili.', minimize: 'Oyun açılınca launcher\'ı küçült', minimizeD: 'Oyun kapanınca launcher geri gelir.', fs: 'Oyunları tam ekran aç', fsD: 'Oyun içinde F11 ile de geçiş yapabilirsin.',
    autoCheck: 'Açılışta güncellemeleri denetle', autoCheckD: 'GitHub\'dan yeni sürüm olup olmadığına bakar.', sData: 'Veri', dataD: 'Kütüphane, oyun süreleri ve oyun kayıtları burada tutulur.', openData: 'Klasörü aç', sAbout: 'Hakkında', saved: 'Kayıtlar her oyun için ayrı, yalıtılmış depolamada tutulur.', playedFor: 'toplam'
  },
  en: {
    library: 'Library', settings: 'Settings', games: 'GAMES', search: 'Search games…', addGame: 'Add game', play: 'PLAY', running: 'RUNNING · BRING TO FRONT',
    playtime: 'Playtime', lastPlayed: 'Last played', version: 'Version', sessions: 'Sessions', never: 'Never', today: 'Today', yesterday: 'Yesterday', daysAgo: n => n + ' days ago',
    about: 'About', info: 'Info', developer: 'Developer', genre: 'Genre', source: 'Source', bundled: 'Bundled', custom: 'Custom (folder)', updated: 'Updated',
    news: 'Latest changes', checkUpd: 'Check for updates', checking: 'Checking…', upToDate: 'Up to date', updateAvail: 'Update', updating: 'Downloading…', newVer: 'New version',
    offline: 'Could not reach the server (you may be offline).', failed: 'Something went wrong.', updDone: 'Updated: ', closeFirst: 'Close the game first.', noRepo: 'This game has no update source.',
    openFolder: 'Open game folder', favorite: 'Add to favorites', unfavorite: 'Remove from favorites', resetSaves: 'Reset saved data', remove: 'Remove from library',
    resetQ: 'Delete saved data?', resetD: 'All saves for this game (career, settings) will be permanently deleted.', cancel: 'Cancel', confirm: 'Delete', removeD: 'The game is removed from the library. Files in the folder are not deleted.',
    resetDone: 'Saved data deleted.', added: 'Game added.', noEntry: 'No index.html found in that folder.', recent: 'Continue', all: 'All games', favs: 'Favorites',
    emptyLib: 'No games yet. Use "Add game" on the left and pick a folder containing index.html.', noResult: 'No matching games.',
    sGeneral: 'General', lang: 'Language', langD: 'Launcher interface language.', minimize: 'Minimize launcher while playing', minimizeD: 'The launcher returns when the game closes.', fs: 'Start games fullscreen', fsD: 'You can also toggle with F11 in-game.',
    autoCheck: 'Check for updates on start', autoCheckD: 'Looks for new versions on GitHub.', sData: 'Data', dataD: 'Library, playtime and game saves are kept here.', openData: 'Open folder', sAbout: 'About', saved: 'Saves are kept in separate, isolated storage per game.', playedFor: 'total'
  }
};
const S = { games: [], settings: { lang: 'tr' }, versions: {}, dataDir: '', page: 'home', filter: '', chk: {}, busy: {}, menu: false };
const t = () => TXT[S.settings.lang] || TXT.tr;
const find = id => S.games.find(g => g.id === id);

// ---------- helpers ----------
function fmtTime(sec) {
  const tr = S.settings.lang === 'tr', h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h) return tr ? `${h} sa ${m} dk` : `${h}h ${m}m`;
  if (m) return tr ? `${m} dk` : `${m} min`;
  return sec ? (tr ? '<1 dk' : '<1 min') : (tr ? '0 dk' : '0 min');
}
function fmtAgo(ts) {
  if (!ts) return t().never;
  const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86400000);
  return d <= 0 ? t().today : d === 1 ? t().yesterday : t().daysAgo(d);
}
function fmtDate(iso) { try { return new Date(iso).toLocaleDateString(S.settings.lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }
function desc(g) { const d = g.description; return !d ? '' : typeof d === 'string' ? d : (d[S.settings.lang] || d.en || d.tr || ''); }
function toast(msg, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = msg; $('#toasts').appendChild(el); setTimeout(() => el.remove(), 3800); }
function confirmDlg(title, text, okLabel) {
  return new Promise(res => {
    const m = $('#modal'); m.hidden = false;
    m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="r"><button class="btn" data-r="0">${esc(t().cancel)}</button><button class="btn" style="background:#e5484d;border-color:transparent" data-r="1">${esc(okLabel)}</button></div></div>`;
    const done = v => { m.hidden = true; m.innerHTML = ''; res(v); };
    m.onclick = e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (e.target === m) done(false); };
  });
}
const initials = n => n.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

// ---------- generated cover art ----------
function art(g, kind) {
  const a = g.accent || '#6ea8ff';
  const wide = kind === 'wide';
  const W = wide ? 1200 : 300, H = wide ? 360 : 400, id = 'a' + g.id.replace(/[^a-z0-9]/g, '') + kind;
  if (g.art === 'pitch') {
    const cx = wide ? W * 0.72 : W / 2, cy = wide ? H / 2 : H * 0.42, sc = wide ? 1.15 : 1;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d2a1b"/><stop offset="1" stop-color="#061510"/></linearGradient>
      <radialGradient id="${id}r" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${a}" stop-opacity=".55"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient>
      <pattern id="${id}s" width="${wide ? 120 : 60}" height="10" patternUnits="userSpaceOnUse"><rect width="${wide ? 60 : 30}" height="10" fill="#fff" opacity=".035"/></pattern></defs>
      <rect width="${W}" height="${H}" fill="url(#${id}g)"/><rect width="${W}" height="${H}" fill="url(#${id}s)"/>
      <circle cx="${cx}" cy="${cy}" r="${190 * sc}" fill="url(#${id}r)"/>
      <g fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2"><circle cx="${cx}" cy="${cy}" r="${70 * sc}"/><line x1="${cx}" y1="0" x2="${cx}" y2="${H}"/>
      <rect x="${cx - 150 * sc}" y="${H - 90 * sc}" width="${300 * sc}" height="${130 * sc}"/><rect x="${cx - 150 * sc}" y="${-40 * sc}" width="${300 * sc}" height="${130 * sc}"/></g>
      <circle cx="${cx}" cy="${cy}" r="${9 * sc}" fill="${a}"/></svg>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}" stop-opacity=".9"/><stop offset="1" stop-color="#0b0e13"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#${id})"/><text x="50%" y="55%" text-anchor="middle" font-family="Bahnschrift,Segoe UI,sans-serif" font-weight="800" font-size="${wide ? 180 : 120}" fill="#fff" fill-opacity=".85">${esc(initials(g.name))}</text></svg>`;
}
const icon = g => `<div class="ic" style="background:${esc(g.accent || '#6ea8ff')}">${art(g, 'icon')}</div>`;

// ---------- sidebar ----------
const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  cog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7z"/></svg>'
};
function renderSide() {
  const q = S.filter.trim().toLowerCase();
  const list = S.games.filter(g => !q || g.name.toLowerCase().includes(q)).sort((a, b) => (b.favorite - a.favorite) || a.name.localeCompare(b.name));
  $('#side').innerHTML = `
    <button class="nav-i ${S.page === 'home' ? 'on' : ''}" data-go="home">${ICONS.home}${esc(t().library)}</button>
    <button class="nav-i ${S.page === 'settings' ? 'on' : ''}" data-go="settings">${ICONS.cog}${esc(t().settings)}</button>
    <div class="sec-h"><span>${esc(t().games)}</span><span>${S.games.length}</span></div>
    <div class="search">${ICONS.search}<input id="q" placeholder="${esc(t().search)}" value="${esc(S.filter)}" autocomplete="off" spellcheck="false"></div>
    <div id="glist">${list.map(g => `<button class="g-i ${S.page === 'g:' + g.id ? 'on' : ''}" data-go="g:${esc(g.id)}">${icon(g)}<div class="tx"><div class="nm">${esc(g.name)}</div><div class="sb">${g.running ? '● ' + esc(t().running.split(' · ')[0]) : esc(fmtTime(g.playtime))}</div></div>${g.running ? '<span class="dot"></span>' : S.chk[g.id] && S.chk[g.id].available ? '<span class="upd-dot" title="' + esc(t().newVer) + '"></span>' : ''}</button>`).join('')}</div>
    <button class="add-btn" data-act="add">${ICONS.plus}${esc(t().addGame)}</button>`;
  const qi = $('#q'); if (qi) qi.oninput = e => { S.filter = e.target.value; const p = e.target.selectionStart; renderSide(); const n = $('#q'); n.focus(); n.setSelectionRange(p, p); };
}

// ---------- pages ----------
function pageHome() {
  const q = S.filter.trim().toLowerCase();
  const list = S.games.filter(g => !q || g.name.toLowerCase().includes(q));
  const recent = [...S.games].filter(g => g.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0] || S.games[0];
  if (!S.games.length) return `<div class="page"><h1>${esc(t().library)}</h1><div class="empty" style="margin-top:20px">${esc(t().emptyLib)}</div></div>`;
  return `<div class="page">
    ${recent && !q ? `<h2>${esc(t().recent)}</h2><div class="hero" style="--acc:${esc(recent.accent)}"><div class="art">${art(recent, 'wide')}</div><div class="in">
      <div class="kick">${esc(recent.tagline || '')}</div><h1>${esc(recent.name)}</h1>
      <div class="actions" style="margin:14px 0 0"><button class="btn play ${recent.running ? 'run' : ''}" data-act="play" data-id="${esc(recent.id)}">${ICONS.play}${esc(recent.running ? t().running : t().play)}</button>
      <button class="btn" data-go="g:${esc(recent.id)}">${esc(t().about)}</button><span class="muted" style="margin-left:8px">${esc(fmtTime(recent.playtime))} · ${esc(fmtAgo(recent.lastPlayed))}</span></div></div></div><div style="height:26px"></div>` : ''}
    <h2>${esc(t().all)}</h2>
    ${list.length ? `<div class="grid">${list.map(g => `<button class="gc" data-go="g:${esc(g.id)}"><div class="cv">${art(g, 'card')}</div><div class="tx"><div class="nm">${esc(g.name)}</div><div class="sb">${esc(g.tagline || '')}${g.tagline ? ' · ' : ''}${esc(fmtTime(g.playtime))}</div></div></button>`).join('')}</div>` : `<div class="empty">${esc(t().noResult)}</div>`}
  </div>`;
}

function pageGame(g) {
  const c = S.chk[g.id], busy = S.busy[g.id];
  const updBtn = !g.repo ? '' : busy === 'upd' ? `<button class="btn upd" disabled><span class="spin"></span>${esc(t().updating)}</button>`
    : c && c.available ? `<button class="btn upd" data-act="update" data-id="${esc(g.id)}">${ICONS.down}${esc(t().updateAvail)} · ${esc(c.latest.sha)}</button>`
    : busy === 'chk' ? `<button class="btn" disabled><span class="spin"></span>${esc(t().checking)}</button>`
    : `<button class="btn" data-act="check" data-id="${esc(g.id)}">${c && c.ok ? '✓ ' + esc(t().upToDate) : esc(t().checkUpd)}</button>`;
  const feed = c && c.ok ? `<div class="card"><h2>${esc(t().news)}</h2><div class="feed">${c.commits.map(x => `<div class="row"><span class="sha">${esc(x.sha)}</span><div><div class="m">${esc(x.message)}</div><div class="d">${esc(fmtDate(x.date))}</div></div></div>`).join('')}</div></div>` : '';
  return `<div class="page" style="--acc:${esc(g.accent)}">
    <div class="hero"><div class="art">${art(g, 'wide')}</div><div class="in"><div class="kick">${esc(((g.genre || []).join(' · ') || g.tagline || '').toUpperCase())}</div><h1>${esc(g.name)}${c && c.available ? `<span class="badge">${esc(t().newVer.toUpperCase())}</span>` : ''}</h1><div class="tag">${esc(g.tagline || '')}</div></div></div>
    <div class="actions">
      <button class="btn play ${g.running ? 'run' : ''}" data-act="play" data-id="${esc(g.id)}">${ICONS.play}${esc(g.running ? t().running : t().play)}</button>
      ${updBtn}<span class="spacer"></span>
      <div class="rel"><button class="btn icon" data-act="menu" aria-label="Menu">${ICONS.dots}</button>
      ${S.menu ? `<div class="menu"><button data-act="fav" data-id="${esc(g.id)}">${esc(g.favorite ? t().unfavorite : t().favorite)}</button><button data-act="folder" data-id="${esc(g.id)}">${esc(t().openFolder)}</button><hr><button class="warn" data-act="reset" data-id="${esc(g.id)}">${esc(t().resetSaves)}</button>${g.source === 'custom' ? `<button class="warn" data-act="remove" data-id="${esc(g.id)}">${esc(t().remove)}</button>` : ''}</div>` : ''}</div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">${esc(t().playtime)}</div><div class="v">${esc(fmtTime(g.playtime))}</div></div>
      <div class="stat"><div class="k">${esc(t().lastPlayed)}</div><div class="v">${esc(fmtAgo(g.lastPlayed))}</div></div>
      <div class="stat"><div class="k">${esc(t().sessions)}</div><div class="v">${g.sessions || 0}</div></div>
      <div class="stat"><div class="k">${esc(t().version)}</div><div class="v" style="font-size:18px;padding-top:3px">${esc(g.version || '-')}</div></div>
    </div>
    <div class="cols"><div class="card"><h2>${esc(t().about)}</h2><p>${esc(desc(g) || g.tagline || '')}</p>
      <div class="chips">${(g.genre || []).map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>
      <div class="kv">${g.developer ? `<span>${esc(t().developer)}</span><span>${esc(g.developer)}</span>` : ''}<span>${esc(t().source)}</span><span>${esc(g.source === 'custom' ? t().custom : t().bundled)}${g.updated ? ' · ' + esc(t().updated) : ''}</span>${g.repo ? `<span>GitHub</span><span>${esc(g.repo)}</span>` : ''}</div></div>
      ${feed || `<div class="card"><h2>${esc(t().news)}</h2><p class="muted">${g.repo ? esc(t().checkUpd) + '…' : esc(t().noRepo)}</p></div>`}</div></div>`;
}

function tg(key, on) { return `<button class="tg ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-set="${key}"></button>`; }
function pageSettings() {
  const s = S.settings, v = S.versions;
  return `<div class="page"><h1 style="margin-bottom:18px">${esc(t().settings)}</h1>
    <div class="card" style="margin-bottom:18px"><h2>${esc(t().sGeneral)}</h2>
      <div class="set"><div class="t"><b>${esc(t().lang)}</b><span>${esc(t().langD)}</span></div><select id="lang"><option value="tr" ${s.lang === 'tr' ? 'selected' : ''}>Türkçe</option><option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option></select></div>
      <div class="set"><div class="t"><b>${esc(t().minimize)}</b><span>${esc(t().minimizeD)}</span></div>${tg('minimizeOnPlay', s.minimizeOnPlay)}</div>
      <div class="set"><div class="t"><b>${esc(t().fs)}</b><span>${esc(t().fsD)}</span></div>${tg('gameFullscreen', s.gameFullscreen)}</div>
      <div class="set"><div class="t"><b>${esc(t().autoCheck)}</b><span>${esc(t().autoCheckD)}</span></div>${tg('autoCheck', s.autoCheck)}</div></div>
    <div class="card" style="margin-bottom:18px"><h2>${esc(t().sData)}</h2><div class="set"><div class="t"><b>${esc(t().dataD)}</b><span style="user-select:text">${esc(S.dataDir)}</span><br><span>${esc(t().saved)}</span></div><button class="btn" data-act="data">${esc(t().openData)}</button></div></div>
    <div class="card"><h2>${esc(t().sAbout)}</h2><div class="kv" style="margin-top:0"><span>Dugout</span><span>${esc(v.app)}</span><span>Electron</span><span>${esc(v.electron)}</span><span>Chromium</span><span>${esc(v.chrome)}</span></div></div></div>`;
}

function render() {
  document.documentElement.lang = S.settings.lang;
  renderSide();
  let g = null, html;
  if (S.page.startsWith('g:')) { g = find(S.page.slice(2)); if (!g) S.page = 'home'; }
  html = S.page === 'settings' ? pageSettings() : g ? pageGame(g) : pageHome();
  const main = $('#main'), y = main.scrollTop;
  main.innerHTML = html; main.scrollTop = y;
  const acc = g ? g.accent : '#ffc233';
  document.documentElement.style.setProperty('--acc', acc);
}

// ---------- actions ----------
async function refresh() { const r = await dugout.list(); S.games = r.games; S.settings = r.settings; S.versions = r.versions; S.dataDir = r.dataDir; }
async function check(id, silent) {
  S.busy[id] = 'chk'; if (!silent) render();
  const r = await dugout.check(id); delete S.busy[id];
  if (r.ok) S.chk[id] = r; else if (!silent) toast(r.error === 'offline' ? t().offline : r.error === 'no-repo' ? t().noRepo : t().failed, true);
  render();
}
async function doUpdate(id) {
  S.busy[id] = 'upd'; render();
  const r = await dugout.update(id); delete S.busy[id];
  if (r.ok) { toast(t().updDone + r.sha); delete S.chk[id]; await refresh(); check(id, true); }
  else toast(r.error === 'running' ? t().closeFirst : r.error === 'offline' ? t().offline : t().failed, true);
  render();
}

document.addEventListener('click', async e => {
  const w = e.target.closest('[data-win]');
  if (w) { dugout.win(w.dataset.win); return; }
  const go = e.target.closest('[data-go]');
  if (go) { S.page = go.dataset.go; S.menu = false; render(); $('#main').scrollTop = 0; return; }
  const set = e.target.closest('[data-set]');
  if (set) { const k = set.dataset.set; S.settings = await dugout.setSettings({ [k]: !S.settings[k] }); render(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) { if (S.menu) { S.menu = false; render(); } return; }
  const id = a.dataset.id, act = a.dataset.act;
  if (act !== 'menu' && S.menu) S.menu = false;
  if (act === 'menu') { S.menu = !S.menu; render(); }
  else if (act === 'play') { const r = await dugout.play(id); if (!r.ok) toast(t().failed, true); }
  else if (act === 'check') check(id);
  else if (act === 'update') doUpdate(id);
  else if (act === 'fav') { await dugout.favorite(id); await refresh(); render(); }
  else if (act === 'folder') dugout.openFolder(id);
  else if (act === 'data') dugout.openData();
  else if (act === 'reset') { if (await confirmDlg(t().resetQ, t().resetD, t().confirm)) { const r = await dugout.resetSaves(id); toast(r.ok ? t().resetDone : t().closeFirst, !r.ok); } render(); }
  else if (act === 'remove') { if (await confirmDlg(t().remove + '?', t().removeD, t().confirm)) { await dugout.removeGame(id); await refresh(); S.page = 'home'; } render(); }
  else if (act === 'add') {
    const r = await dugout.addGame();
    if (r.ok) { await refresh(); S.page = 'g:' + r.id; toast(t().added); render(); }
    else if (!r.canceled) toast(r.error === 'no-entry' ? t().noEntry : t().failed, true);
  }
});
document.addEventListener('change', async e => { if (e.target.id === 'lang') { S.settings = await dugout.setSettings({ lang: e.target.value }); render(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.menu) { S.menu = false; render(); } });

dugout.onGameState(async p => { await refresh(); render(); if (!p.running) { const g = find(p.id); if (g && g.sessions) { /* session ended */ } } });
dugout.onMaximize(() => {});

(async function boot() {
  await refresh(); render();
  if (S.settings.autoCheck) for (const g of S.games) if (g.repo) check(g.id, true);
})();
