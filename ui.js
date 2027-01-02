(function (G) {
'use strict';
const FM = G.FM, D = document;
const UI = FM.UI = { screen: 'title', tab: 'home', lg: 'table', lgRound: null, mk: { tab: 'search', grp: '', pos: '', free: false, afford: false, q: '', sort: 'ovr', dir: '', nat: -1, price: 0, ovr: 0, age: 0, n: 40, open: false }, sq: { grp: '', sort: 'ovr' }, sel: null, sheet: null, setup: { tid: 3, name: '' }, m: null, ttab: 'xi' };
const A = FM.actions = {};
FM.sheets = {};
const $ = (s, r) => (r || D).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtM = FM.fmtM;
FM.esc = esc;

// real-player careers have ratings about 10 points higher, so the colour bands move up with them
const ovrCls = o => { const k = FM.S && FM.S.realPlayers ? 10 : 0; return o >= 76 + k ? 'e' : o >= 66 + k ? 'g' : o >= 56 + k ? 'o' : ''; };
const ovr = o => `<span class="ovr ${ovrCls(o)}">${o}</span>`;
// A rating as you know it: exact, a range, or a question mark
const rate = p => { const v = FM.view(FM.S, p); return v.exact ? ovr(p.ovr) : v.ovr ? `<span class="ovr rng ${ovrCls(v.mid)}">${v.ovr[0]}-${v.ovr[1]}</span>` : '<span class="ovr unk">?</span>'; };
const span = r => r ? r[0] === r[1] ? String(r[0]) : r[0] + '-' + r[1] : '?';
const potOf = p => span(FM.view(FM.S, p).pot);
const valOf = p => { const v = FM.view(FM.S, p); return v.ovr ? fmtM(p.value) : '?'; };
const posChip = p => `<span class="pos ${p}">${p}</span>`;
const kit = c => `<i class="kit" style="background:${c}"></i>`;
const dot = c => `<i class="dot" style="background:${c}"></i>`;
const fitCls = f => f >= 80 ? '' : f >= 60 ? 'warn' : 'low';
const bar = (v, cls) => `<span class="bar ${cls || ''}"><i style="width:${Math.max(2, Math.min(100, v))}%"></i></span>`;
const surname = n => { const p = n.split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };
const formChips = f => f.length ? `<span class="fm">${f.map(x => `<i class="${x}">${x}</i>`).join('')}</span>` : '<span class="mute">-</span>';
FM.ask = (...a) => ask(...a);
FM.h = { ord: n => ord(n), rate, span, potOf, valOf, fitCls, statusPills: (p, T) => statusPills(p, T), ovr, posChip, kit, dot, bar, fitCls, surname, formChips, ovrCls };

function toast(msg) {
  D.querySelectorAll('.toast').forEach(t => t.remove());
  const t = D.createElement('div'); t.className = 'toast'; t.textContent = msg; D.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
FM.toast = toast;
// Runs a change on the career, or asks the host for it in a league with friends. `then` gets { ok, msg } once it is settled.
const ask = (op, args, then) => { if (FM.mp) FM.mp.call(op, args, then); else then(FM[op](FM.S, ...args) || { ok: true }); };

// ---------- icons ----------
const ICON = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  squad: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14c3 0 5 2 5 5"/>',
  tactics: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18"/><circle cx="12" cy="12" r="3"/><path d="M8 3v3M16 3v3M8 21v-3M16 21v-3"/>',
  league: '<path d="M7 4h10v5a5 5 0 01-10 0V4z"/><path d="M7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4"/><path d="M12 14v4M8 21h8"/>',
  clear: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
  heat: '<path d="M10 13.5V5a2 2 0 014 0v8.5a4 4 0 11-4 0z"/><path d="M12 9v8"/>',
  rain: '<path d="M7 14a4 4 0 010-8 5 5 0 019.6 1A3.5 3.5 0 0117 14z"/><path d="M8 17l-1 3M12.5 17l-1 3M17 17l-1 3"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/>',
  wind: '<path d="M3 9h11a2 2 0 10-2-2M3 13h15a2 2 0 11-2 2M3 17h7"/>',
  market: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  club: '<path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 19v-6h6v6M3 19h18"/>'
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

const WX_NOTE = { clear: 'No effect on play.', rain: 'Passes are less accurate. Suits powerful players, not technical ones.', heat: 'Players tire faster.', snow: 'Passing suffers most. Suits powerful players, not quick or technical ones.', wind: 'High and long balls are hard to control.' };
FM.h.weather = (w, note) => FM.WEATHER[w] ? `<span class="wx">${icon(w)}${FM.WEATHER[w]}${note ? ' · ' + WX_NOTE[w] : ''}</span>` : '';

// ---------- render core ----------
function render(keepScroll) {
  const app = $('#app'), S = FM.S, y = window.scrollY;
  if (UI.screen !== 'title' && FM.stopDemo) FM.stopDemo();
  if (UI.screen === 'match') { FM.renderMatch(); renderSheet(); return; }
  if (FM.stopLoop) FM.stopLoop();
  if (FM.mp && UI.screen !== 'report' && UI.screen !== 'seasonEnd') { app.innerHTML = FM.mp.screen() || hubHTML(S); renderSheet(); window.scrollTo(0, keepScroll ? y : 0); return; }
  switch (UI.screen) {
    case 'mp': app.innerHTML = FM.mpMenuHTML(); break;
    case 'title': app.innerHTML = titleHTML(); FM.startDemo && FM.startDemo(); break;
    case 'setup': app.innerHTML = setupHTML(); break;
    case 'hub': app.innerHTML = hubHTML(S); break;
    case 'report': app.innerHTML = FM.reportScreen(); break;
    case 'seasonEnd': app.innerHTML = seasonEndHTML(S); break;
    case 'sacked': app.innerHTML = sackedHTML(S); break;
  }
  renderSheet();
  window.scrollTo(0, keepScroll ? y : 0);
}
FM.render = render;
function renderSheet() {
  const el = $('#sheet');
  if (!UI.sheet) { el.className = ''; el.innerHTML = ''; return; }
  const fn = FM.sheets[UI.sheet.type];
  el.innerHTML = `<div class="bk" data-a="closeSheet"></div><div class="pn" role="dialog" aria-modal="true">${fn(UI.sheet)}</div>`;
  el.className = 'open';
}
FM.renderSheet = renderSheet;
function openSheet(s) { UI.sheet = s; renderSheet(); }
FM.openSheet = openSheet;
A.closeSheet = () => { const wasManage = UI.sheet && UI.sheet.type === 'manage'; UI.sheet = null; renderSheet(); if (wasManage && FM.afterManage) FM.afterManage(); };

// ---------- title / setup ----------
const importInput = '<input id="savefile" type="file" accept=".json,application/json" hidden>';
function titleHTML() {
  return `<div class="title"><canvas id="demo"></canvas>
    <div><div class="micro acc">A football management sim</div>
    <h1>TOUCH<br><span>LINE</span></h1>
    <p>Pick a club, set the shape, and watch every match unfold live on the pitch. Manage squad, tactics, transfers and a board that is always counting.</p>
    <div class="acts">${FM.hasSave() ? `<button class="btn pri" data-a="continue">Continue career</button>` : ''}
    <button class="btn ${FM.hasSave() ? '' : 'pri'}" data-a="titleNew">New career</button>
    <button class="btn" data-a="mpMenu">Play with friends</button>
    <button class="btn ghost" data-a="importPick" style="min-height:40px;font-size:15px">Load a save file</button>${importInput}</div></div></div>`;
}
A.titleNew = () => { UI.setup.armed = false; UI.screen = 'setup'; render(); };
A.continue = () => { if (FM.load()) { enterHub(); } else toast('No save found.'); };

function poolCard() {
  const P = FM.pool, input = '<input id="poolfile" type="file" accept=".json,application/json" hidden>';
  if (!P) return `<div class="card"><div class="micro" style="margin-bottom:6px">Real players (optional)</div><div class="mute" style="font-size:13px;line-height:1.4;margin-bottom:10px">Load a player file to fill the fictional clubs with real names. Make one with <b>tools/convert-transfermarkt.js</b> (see the README). The file stays in your browser.</div><button class="btn" data-a="poolPick">Load player file</button>${input}</div>`;
  const on = UI.setup.usePool !== false;
  return `<div class="card"><div class="micro" style="margin-bottom:6px">Real players</div><div style="margin-bottom:10px"><b>${esc(P.name)}</b> <span class="mute">· ${P.players.length} players loaded</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ${on ? 'pri' : ''}" data-a="poolToggle">${on ? 'Using in new career' : 'Not used'}</button><button class="btn" data-a="poolPick">Replace file</button><button class="btn" data-a="poolRemove">Remove</button></div>${input}</div>`;
}
A.poolPick = () => { const el = $('#poolfile'); if (el) el.click(); };
A.poolToggle = () => { UI.setup.usePool = UI.setup.usePool === false; render(true); };
A.poolRemove = () => { FM.poolClear(); UI.setup.usePool = true; render(true); toast('Player file removed'); };
function setupHTML() {
  const all = FM.worldClubs(), lg = all[UI.setup.tid].lg, chip = (on, a, v, l) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" data-v="${v}">${l}</button>`;
  const rows = all.map((t, i) => {
    if (t.lg !== lg) return '';
    const k = all.filter((x, j) => x.lg === lg && j < i).length, exp = FM.LEAGUES[lg].tier === 1 ? (k < 2 ? 'Title challenge' : k < 4 ? 'Top-four finish' : k < 8 ? 'Mid-table finish' : 'Avoid relegation') : k < 2 ? 'Promotion' : k < 5 ? 'Promotion race' : k < 9 ? 'Mid-table finish' : 'Steady the ship';
    return `<button class="club-opt ${UI.setup.tid === i ? 'on' : ''}" data-a="setupPick" data-i="${i}">${kit(t.c1)}<div class="sp"><div class="nm">${esc(t.name)}</div><div class="sub">${exp} · Budget ${fmtM(Math.round((6 + t.rep * 2.2) * 10) / 10)}</div></div><div style="text-align:right"><div class="micro">Squad</div><b class="num" style="font-size:20px">${t.q}</b></div></button>`;
  }).join('');
  return `<div class="page" style="padding-bottom:110px"><div class="sec"><h2>New career</h2></div>
   <div class="card"><div class="micro" style="margin-bottom:6px">Your name</div><input id="mname" class="input" maxlength="24" placeholder="Manager name" value="${esc(UI.setup.name)}" autocomplete="off"></div>
   ${poolCard()}
   <div class="card"><div class="micro" style="margin-bottom:6px">Hidden ratings</div><div class="chips">${chip(UI.setup.fog !== false, 'setupFog', 1, 'On')}${chip(UI.setup.fog === false, 'setupFog', '', 'Off')}</div><div class="mute" style="font-size:13px;margin-top:8px">On: you see other clubs' players only as well as your scouts know them. Off: every rating is open.</div></div>
   <div class="sec"><h2>Choose your club</h2></div><div class="chips">${FM.NATIONS.map((n, i) => chip(FM.LEAGUES[lg].nat === i, 'setupLg', i * 2 + (lg % 2), n.name)).join('')}</div><div class="seg">${[0, 1].map(t => `<button class="${lg % 2 === t ? 'on' : ''}" data-a="setupLg" data-v="${lg - lg % 2 + t}">${FM.LEAGUES[lg - lg % 2 + t].name}</button>`).join('')}</div><div class="club-pick">${rows}</div>
   <div class="sticky-cta"><button class="btn pri block" data-a="setupGo" style="min-height:54px;font-size:18px">${UI.setup.armed ? 'Replace saved career and start' : 'Start as ' + esc(FM.worldClubs()[UI.setup.tid].name) + ' manager'}</button></div></div>`;
}
A.setupLg = d => { UI.setup.tid = FM.worldClubs().findIndex(t => t.lg === +d.v); render(true); };
A.setupFog = d => { UI.setup.fog = !!d.v; render(true); };
A.setupPick = (d) => { UI.setup.tid = +d.i; const y = scrollY; render(true); };
A.setupGo = () => {
  const n = ($('#mname') && $('#mname').value.trim()) || 'The Gaffer';
  UI.setup.name = n;
  if (FM.hasSave() && !UI.setup.armed) { UI.setup.armed = true; toast('This replaces your saved career. Tap again to confirm.'); render(true); return; }
  UI.setup.armed = false; FM.newGame(UI.setup.tid, n, { usePool: !!FM.pool && UI.setup.usePool !== false, world: true, fog: UI.setup.fog !== false }); FM.save(); enterHub();
};
function enterHub() { UI.screen = 'hub'; UI.tab = 'home'; UI.sel = null; UI.sheet = null; UI.lgRound = null; routeAfter(); }
function routeAfter() {
  const S = FM.S;
  if (S.phase === 'seasonEnd') UI.screen = 'seasonEnd';
  else if (S.phase === 'sacked') UI.screen = 'sacked';
  else UI.screen = 'hub';
  render();
}
FM.routeAfter = routeAfter;

// ---------- hub shell ----------
function hubHTML(S) {
  const T = S.teams[S.user];
  let body = '';
  switch (UI.tab) {
    case 'home': body = homeHTML(S, T); break;
    case 'squad': body = S.leagues && UI.sq.youth ? FM.youthHTML(S, T) : squadHTML(S, T); break;
    case 'tactics': body = tacticsHTML(S, T); break;
    case 'league': body = S.leagues && UI.lg === 'cups' ? FM.cupsHTML(S) : leagueHTML(S); break;
    case 'market': body = marketHTML(S, T); break;
    case 'club': body = clubHTML(S, T); break;
  }
  const bids = S.inbox.length;
  const bad = T.lineup.filter(id => id == null || !FM.avail(S.players[id])).length;
  const tabs = [['home', 'Home'], ['squad', 'Squad'], ['tactics', 'Tactics'], ['league', 'League'], ['market', 'Market'], ['club', 'Club']];
  const nf = FM.nextFixture(S);
  return `<header class="top">
    <div class="club">${dot(T.c1)}<span>${esc(T.short)}</span></div>
    <div class="meta"><b>Season ${S.season} · Matchday ${Math.min(S.round + 1, FM.rounds(S))}/${FM.rounds(S)}</b>${esc(S.manager)} · ${fmtM(T.cash)}</div>
    ${nf ? (FM.mp ? FM.mp.readyButton('sm') : `<button class="btn pri sm" data-a="play">Play</button>`) : ''}
  </header>
  <main class="page">${body}</main>
  <nav class="tabbar" aria-label="Main">${tabs.map(([k, l]) => `<button class="${UI.tab === k ? 'on' : ''}" data-a="nav" data-t="${k}" aria-label="${l}">${icon(k)}<span>${l}</span>${k === 'market' && bids ? `<i class="badge">${bids}</i>` : ''}${k === 'tactics' && bad ? `<i class="badge">${bad}</i>` : ''}</button>`).join('')}</nav>`;
}
A.nav = (d) => { UI.tab = d.t; UI.sel = null; render(); };

// ---------- home ----------
function homeHTML(S, T) {
  const nf = FM.nextFixture(S);
  const tab = FM.table(S), me = tab.find(r => r.id === S.user);
  let h = '';
  if (nf) {
    const m = nf.m, home = m.h === S.user, opp = S.teams[home ? m.a : m.h];
    const orow = tab.find(r => r.id === opp.id);
    const mine = FM.teamRating(S, T), ov = FM.clubView(S, opp), theirs = ov.sure ? FM.autoPick(S, opp, opp.formation).score : ov.v || opp.q, cup = FM.cupOf(S, m), pl = FM.leagueOf(S, opp.id);
    const tot = mine + theirs, star = opp.squad.map(id => S.players[id]).filter(p => FM.view(S, p).mid).sort((a, b) => FM.view(S, b).mid - FM.view(S, a).mid)[0];
    const bad = T.lineup.map((id, i) => id == null ? null : S.players[id]).filter(p => p && !FM.avail(p));
    h += `<section class="card next"><div class="micro ${cup ? 'acc' : ''}">${esc(FM.dayName(S, m, nf.round))} · ${home ? 'Home' : 'Away'}</div>
      <div class="vs"><div class="tm">${kit(home ? T.c1 : opp.c1)}<b>${esc(home ? T.short : opp.short)}</b></div><div class="mid">vs</div><div class="tm">${kit(home ? opp.c1 : T.c1)}<b>${esc(home ? opp.short : T.short)}</b></div></div>
      <div style="text-align:center;font-size:15px;margin-bottom:8px"><b>${esc(opp.name)}</b> <span class="mute">${orow ? `· ${ord(orow.pos)} · ${orow.pts} pts` : '· ' + esc(pl.name)}</span></div>
      <div class="cmp"><b class="num">${mine.toFixed(1)}</b><div class="tr"><i style="width:${mine / tot * 100}%;background:var(--acc)"></i><i style="width:${theirs / tot * 100}%;background:#5a6f62"></i></div><b class="num" style="text-align:right">${ov.sure ? '' : '~'}${theirs.toFixed(ov.sure ? 1 : 0)}</b></div>
      <div class="row" style="justify-content:space-between;font-size:13px;color:var(--mute);margin-bottom:12px"><span>Your XI</span><span>Opponent form ${formChips(orow ? orow.form : [])}</span><span>Their XI</span></div>
      <div class="mute" style="font-size:13px;margin-bottom:8px">${FM.h.weather(FM.skyOf(S, nf.round, m), true)}</div>
      ${star ? `<div style="font-size:13px;color:var(--mute);margin-bottom:12px">Danger man: <b style="color:var(--ink)">${esc(star.name)}</b> ${posChip(star.pos)} ${span(FM.view(S, star).ovr)}</div>` : ''}
      ${cup ? '<div class="mute" style="font-size:13px;margin-bottom:12px">One match decides it. Level after 90 minutes means penalties.</div>' : ''}
      ${bad.length ? `<div class="alert bad" style="margin-bottom:12px"><div class="sp">${bad.length} unavailable in your XI (${esc(bad.map(p => surname(p.name)).join(', '))})</div><button class="btn sm" data-a="autofix">Auto-fix</button></div>` : ''}
      ${FM.mp ? FM.mp.readyButton('sp') : `<div class="row"><button class="btn pri sp" data-a="play" style="min-height:52px;font-size:17px">Play match</button><button class="btn" data-a="simInstant" style="min-height:52px">Sim</button></div>`}
    </section>`;
  }
  if (!nf && FM.mp) h += `<section class="card next"><div class="micro acc">Cup night</div><div style="margin:8px 0 12px">You have no match in this cup round. Say you are ready and watch the others, or use the time for your club.</div>${FM.mp.readyButton('sp')}</section>`;
  if (S.deep) h += `<div class="stack">${FM.deskHTML(S, T)}</div>`;
  if (FM.mp) h = FM.mp.friendsCard() + h;
  h += `<section><div class="sec"><h2>${S.leagues ? esc(FM.leagueOf(S, S.user).name) : 'Standing'}</h2><span class="micro">Board confidence ${Math.round(S.board)}%</span></div>
    <div class="card flush" style="margin-top:8px">${miniTable(S, tab)}</div>
    <div class="card" style="margin-top:10px"><div class="row"><span class="micro">Board</span>${bar(S.board, S.board < 25 ? 'low' : S.board < 45 ? 'warn' : '')}<span class="num mute" style="font-size:13px">${Math.round(S.board)}%</span></div><div class="mute" style="font-size:13px;margin-top:6px">Expectation: ${FM.expectation(S, S.user)}</div></div>${S.deep ? `<div style="margin-top:10px">${FM.planCard(S)}</div>` : ''}</section>`;
  const last = S.mgrs && S.leagues ? S.lastRound.filter(r => r.cup || S.teams[r.h].lg === T.lg) : S.lastRound;
  if (last.length) {
    h += `<section><div class="sec"><h2>${last[0].cup ? 'Last cup round' : 'Last matchday'}</h2>${last[0].cup ? `<span class="micro">${esc(last[0].cup)}</span>` : ''}</div><div class="card flush" style="margin-top:8px">${last.map(r => {
      const H = S.teams[r.h], Aw = S.teams[r.a];
      return `<div class="row" style="padding:10px 14px;border-top:1px solid var(--line);${r.h === S.user || r.a === S.user ? 'background:rgba(255,194,51,.09)' : ''}"><span class="sp" style="text-align:right;font-weight:${r.h === S.user ? 800 : 500}">${esc(H.name)}</span><b class="num" style="font-family:var(--disp);font-size:22px;min-width:56px;text-align:center">${r.hg} - ${r.ag}${r.pen ? `<small class="pen">${r.pen[0]}-${r.pen[1]} pens</small>` : ''}</b><span class="sp" style="font-weight:${r.a === S.user ? 800 : 500}">${esc(Aw.name)}</span></div>`;
    }).join('').replace('border-top:1px solid var(--line);', '')}</div></section>`;
  }
  const inj = T.squad.map(id => S.players[id]).filter(p => p.inj > 0 || p.susp > 0);
  if (inj.length) h += `<section><div class="sec"><h2>Unavailable</h2></div><div class="card" style="margin-top:8px;display:flex;flex-direction:column;gap:8px">${inj.map(p => `<div class="row">${posChip(p.pos)}<b class="sp">${esc(p.name)}</b>${p.inj > 0 ? `<span class="pill bad">INJ ${p.inj}</span>` : ''}${p.susp > 0 ? `<span class="pill bad">BAN ${p.susp}</span>` : ''}</div>`).join('')}</div></section>`;
  if (S.news.length) h += `<section><div class="sec"><h2>News</h2></div><div class="card" style="margin-top:8px;display:flex;flex-direction:column;gap:10px">${S.news.slice(0, 6).map(n => `<div style="font-size:14px"><span class="micro" style="margin-right:8px;color:${n.type === 'bad' ? 'var(--bad)' : n.type === 'good' ? 'var(--good)' : n.type === 'warn' ? 'var(--acc)' : 'var(--mute)'}">MD${n.r + 1}</span>${esc(n.text)}</div>`).join('')}</div></section>`;
  return h;
}
function miniTable(S, tab) {
  const i = tab.findIndex(r => r.id === S.user);
  const from = Math.max(0, Math.min(tab.length - 5, i - 2));
  const rows = tab.slice(from, from + 5);
  return `<table class="tbl"><thead><tr><th>#</th><th>Club</th><th>P</th><th>GD</th><th>Pts</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.id === S.user ? 'me' : ''}"><td>${r.pos}</td><td><button class="tn linkbtn" data-a="clubview" data-t="${r.id}" aria-label="View squad">${dot(S.teams[r.id].c1)}${esc(S.teams[r.id].name)} <span class="mute">›</span></button></td><td>${r.p}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table>`;
}
A.autofix = () => { const S = FM.S, T = S.teams[S.user]; const n = FM.fixLineup(S, T); FM.save(); toast(n ? 'Lineup fixed.' : 'Lineup is fine.'); render(true); };

// ---------- squad ----------
const altPos = p => (p.alt || []).map(posChip).join('');
function statusPills(p, T) {
  let s = '';
  if (p.inj > 0) s += `<span class="pill bad">INJ ${p.inj}</span>`;
  if (p.susp > 0) s += `<span class="pill bad">BAN ${p.susp}</span>`;
  if (p.wants) s += `<span class="pill bad">WANTS OUT</span>`; else if (T && p.mor < 38) s += `<span class="pill bad">UNHAPPY</span>`;
  if (p.listed) s += `<span class="pill acc">FOR SALE</span>`;
  if (T) s += FM.dealPills(FM.S, p);
  if (T && T.lineup.includes(p.id)) s += `<span class="pill good">XI</span>`;
  return s;
}
function squadHTML(S, T) {
  let pl = FM.squadOf(S, T);
  if (UI.sq.grp) pl = pl.filter(p => FM.GROUP[p.pos] === UI.sq.grp);
  const key = UI.sq.sort;
  pl.sort((a, b) => key === 'pos' ? FM.POS_ORDER.indexOf(a.pos) - FM.POS_ORDER.indexOf(b.pos) || b.ovr - a.ovr : key === 'age' ? a.age - b.age : key === 'fit' ? b.fit - a.fit : key === 'form' ? b.form - a.form : key === 'mood' ? a.mor - b.mor : key === 'ce' ? (a.ce || 99) - (b.ce || 99) || b.ovr - a.ovr : b.ovr - a.ovr);
  const grp = (v, l) => `<button class="chip ${UI.sq.grp === v ? 'on' : ''}" data-a="sqgrp" data-v="${v}">${l}</button>`;
  const srt = (v, l) => `<button class="${UI.sq.sort === v ? 'on' : ''}" data-a="sqsort" data-v="${v}">${l}</button>`;
  return `<div class="sec"><h2>Squad</h2><span class="micro">${pl.length} players · Wages ${fmtM(FM.wageBill(S, T))}/match</span></div>
   ${S.leagues ? FM.squadTabs(S, T) : ''}
   <div class="chips">${grp('', 'All')}${grp('GK', 'GK')}${grp('DEF', 'DEF')}${grp('MID', 'MID')}${grp('FWD', 'FWD')}</div>
   <div class="seg">${srt('ovr', 'OVR')}${srt('pos', 'Pos')}${srt('age', 'Age')}${srt('fit', 'Fit')}${srt('form', 'Form')}${srt('mood', 'Mood')}${S.deep ? srt('ce', 'Deal') : ''}</div>
   <div class="card flush plist">${pl.map(p => `<button class="pl ${!FM.avail(p) ? 'dim' : ''}" data-a="player" data-id="${p.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)} ${statusPills(p, T)}</div><div class="sl">${posChip(p.pos)}${altPos(p)}<span>${p.age}y</span><span class="row" style="gap:4px">Fit ${bar(p.fit, fitCls(p.fit))}</span>${key === 'mood' ? `<span>${FM.moodOf(p)}</span>` : key === 'ce' ? `<span class="${p.ce <= S.season ? 'bad' : ''}">${p.loan ? 'on loan' : FM.contractText(S, p)} · ${fmtM(p.wage)}</span>` : `<span>Form ${p.form.toFixed(1)}</span>`}</div></div><div class="rt">${ovr(p.ovr)}</div></button>`).join('')}</div>${S.deep ? FM.loanedHTML(S, T) : ''}`;
}
A.sqgrp = d => { UI.sq.grp = d.v; render(true); };
A.sqsort = d => { UI.sq.sort = d.v; render(true); };
A.player = d => openSheet({ type: 'player', id: +d.id });

// Who he is: character, specialities, mood, experience and how his rating has moved.
function personHTML(S, p, mine) {
  if (!p.h) return '';
  const per = FM.persona(p), v = FM.view(S, p), past = v.exact ? (p.hist || []).slice(-6) : [];
  if (v.k < 60) return `<div class="card person"><div class="micro">Character</div><div class="mute">You do not know him well enough. Send a scout to watch him.</div></div>`;
  return `<div class="card person"><div class="row"><div class="sp"><div class="micro">Character</div><b>${per}</b></div>${mine ? `<div style="text-align:right"><div class="micro">Mood</div><b style="color:${p.mor >= 60 ? 'var(--good)' : p.mor >= 45 ? 'var(--ink)' : p.mor >= 30 ? 'var(--acc)' : 'var(--bad)'}">${FM.moodOf(p)}</b></div>` : ''}</div>
    <div class="mute">${FM.PERSONA_NOTE[per]}${mine ? ' ' + FM.moodWhy(S, p) : ''}</div>
    ${p.sp.map(k => `<div><span class="pill acc">${FM.SPECIAL[k].label}</span> <span class="mute">${FM.SPECIAL[k].note}</span></div>`).join('')}
    <div class="row"><span class="micro">Experience</span>${bar(p.xp, 'blue')}<b class="num">${Math.round(p.xp)}</b></div>
    ${past.length ? `<div class="row"><span class="micro">Rating</span><span class="num">${past.concat(p.ovr).map((v, i, a) => `<span style="color:${i && v > a[i - 1] ? 'var(--good)' : i && v < a[i - 1] ? 'var(--bad)' : 'inherit'}">${v}</span>`).join(' <span class="mute">›</span> ')}</span></div>` : ''}</div>`;
}
// What you can do for him: a new position, a mentor, a talk.
function careHTML(S, p) {
  const chip = (a, x, l, on, dis) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" data-id="${p.id}" ${x} ${dis ? 'disabled' : ''}>${l}</button>`;
  const can = p.pos === 'GK' || (p.alt || []).length >= 2 ? [] : FM.POS_ORDER.filter(k => k !== 'GK' && FM.fitPos(p, k) < 1 && !(p.alt || []).includes(k)).sort((a, b) => FM.compat(p.pos, b) - FM.compat(p.pos, a)).slice(0, 5);
  if (p.learn && !can.includes(p.learn[0])) can.push(p.learn[0]);
  const sq = FM.squadOf(S, S.teams[S.user]), men = p.men != null && S.players[p.men], taken = new Set(sq.map(x => x.men));
  const old = p.age <= 23 && !men ? sq.filter(m => FM.canMentor(m, p) && !taken.has(m.id)).sort((a, b) => b.xp - a.xp).slice(0, 6) : [], ready = FM.talkReady(S, p);
  return `${can.length ? `<div class="card person"><div class="micro">New position${p.learn ? ` · learning ${p.learn[0]} ${Math.round(p.learn[1])}%` : ''}</div>${p.learn ? bar(p.learn[1]) : ''}<div class="chips">${can.map(k => chip('learn', `data-k="${k}"`, k, p.learn && p.learn[0] === k)).join('')}${p.learn ? chip('learn', 'data-k=""', 'Stop') : ''}</div><div class="mute">Takes two to four months. He develops a little slower meanwhile.</div></div>` : ''}
   ${p.age <= 23 ? `<div class="card person"><div class="micro">Mentor</div>${men ? `<div class="row"><span class="sp"><b>${esc(men.name)}</b> <span class="mute">· ${FM.persona(men)}</span></span><button class="btn sm" data-a="mentor" data-id="${p.id}" data-m="">End</button></div>` : old.length ? `<div class="chips">${old.map(m => chip('mentor', `data-m="${m.id}"`, `${esc(surname(m.name))} · ${FM.persona(m)}`)).join('')}</div>` : '<div class="mute">Nobody free is experienced enough (27 or older).</div>'}<div class="mute">He slowly takes over his mentor's character, good or bad.</div></div>` : ''}
   <div class="card person"><div class="micro">Talk to him</div><div class="chips">${chip('talk', 'data-k="praise"', 'Praise', 0, !ready)}${chip('talk', 'data-k="promise"', p.prom ? 'Promised playing time' : 'Promise playing time', p.prom, !ready || p.prom)}${chip('talk', 'data-k="warn"', 'Demand more', 0, !ready)}</div>${ready ? '' : '<div class="mute">You spoke to him recently. Give it a few matchdays.</div>'}</div>`;
}
const told = r => { toast(r.msg || 'Done.'); render(true); };
A.learn = d => ask('setLearn', [+d.id, d.k || null], told);
A.mentor = d => ask('setMentor', [+d.id, d.m ? +d.m : null], told);
A.talk = d => ask('talk', [+d.id, d.k], told);
FM.sheets.player = function (s) {
  const S = FM.S, p = S.players[s.id]; if (!p) return '';
  const T = S.teams[S.user], mine = p.tid === S.user, v = FM.view(S, p), boy = p.tid === -2;
  const keys = p.pos === 'GK' ? [['gk', 'GK'], ['phy', 'PHY'], ['pas', 'PAS'], ['pac', 'PAC']] : [['pac', 'PAC'], ['sho', 'SHO'], ['pas', 'PAS'], ['dri', 'DRI'], ['def', 'DEF'], ['phy', 'PHY']];
  const st = p.stats, club = p.tid >= 0 ? S.teams[p.tid].name : boy ? 'Youth team' : 'Free agent', deep = S.deep && !boy;
  return `<div class="hd">${s.from != null ? `<button class="x" data-a="clubback" data-t="${s.from}" aria-label="Back to squad">‹</button>` : ''}<div class="sp"><h2>${esc(p.name)}</h2><div class="mute" style="font-size:14px">${posChip(p.pos)}${altPos(p)} &nbsp;${p.age} years · ${esc(club)}${p.nat != null ? ' · ' + FM.NATIONS[p.nat].name : ''}</div></div><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>
   <div class="row" style="align-items:flex-end;gap:18px;margin:6px 0 10px"><div><div class="micro">Overall</div><div class="big-ovr acc ${v.exact ? '' : 'rng'}">${span(v.ovr)}</div></div><div><div class="micro">Potential</div><div class="big-ovr ${v.pot && v.pot[0] === v.pot[1] ? '' : 'rng'}" style="color:var(--mute)">${span(v.pot)}</div></div><div class="sp"></div><div style="text-align:right"><div class="micro">Value</div><b class="num" style="font-size:20px">${valOf(p)}</b><div class="mute" style="font-size:12px">Wage ${v.ovr ? fmtM(p.wage) : '?'}/match</div></div></div>
   ${v.exact ? '' : `<div class="row" style="margin-bottom:8px"><span class="micro">Known</span>${bar(v.k, 'blue')}<b class="num">${Math.round(v.k)}%</b></div>`}
   ${keys.map(([k, l]) => { const a = FM.viewAttr(S, p, k), m = a ? (a[0] + a[1]) / 2 : 0; return `<div class="att"><span class="micro">${l}</span>${bar(m, m >= 75 ? '' : m >= 55 ? 'blue' : 'warn')}<b class="num" ${a && a[0] !== a[1] ? 'style="font-size:13px"' : ''}>${span(a)}</b></div>`; }).join('')}
   <div class="grid2" style="margin:12px 0"><div class="card"><div class="micro">Condition</div><div class="row" style="margin-top:6px">${bar(p.fit, fitCls(p.fit))}<b class="num">${p.fit}%</b></div><div class="mute" style="font-size:12px;margin-top:6px">Form ${p.form.toFixed(1)} ${p.inj > 0 ? '· Injured ' + p.inj : ''}${p.susp > 0 ? '· Banned ' + p.susp : ''}</div></div>
   <div class="card"><div class="micro">This season</div><div class="num" style="font-size:15px;margin-top:6px"><b>${st.apps}</b> apps · <b>${st.goals}</b> goals · <b>${st.assists}</b> ast</div><div class="mute" style="font-size:12px;margin-top:6px">Avg rating ${st.apps ? (st.rsum / st.apps).toFixed(2) : '-'}</div></div></div>
   ${deep ? FM.contractCard(S, p) : ''}
   ${S.scouts && !mine && !boy && !(p.loan && p.loan.from === S.user) ? FM.scoutCard(S, p) : ''}
   ${personHTML(S, p, mine)}
   ${mine ? `<div class="card" style="margin-bottom:10px"><div class="micro">Individual training${p.focus ? ' · ' + p.focus.toUpperCase() : ''}</div><div class="chips" style="margin-top:6px">${(p.pos === 'GK' ? [['gk', 'GK'], ['phy', 'PHY']] : [['pac', 'PAC'], ['sho', 'SHO'], ['pas', 'PAS'], ['dri', 'DRI'], ['def', 'DEF'], ['phy', 'PHY']]).map(([k, l]) => `<button class="chip ${p.focus === k ? 'on' : ''}" data-a="focus" data-id="${p.id}" data-k="${k}">${l}</button>`).join('')}${p.focus ? `<button class="chip" data-a="focus" data-id="${p.id}" data-k="">None</button>` : ''}</div></div>` : ''}
   ${mine ? careHTML(S, p) : ''}
   ${deep ? FM.playerButtons(S, p) : mine ? `<div class="row"><button class="btn sp" data-a="listp" data-id="${p.id}">${p.listed ? 'Remove from sale list' : 'List for sale'}</button><button class="btn bad" data-a="quicksell" data-id="${p.id}">Sell now ${fmtM(Math.round(Math.min(p.value * FM.formMul(p) * 0.8, p.paid != null ? p.paid : Infinity) * 20) / 20)}</button></div>`
     : boy ? `<div class="row"><button class="btn pri sp" data-a="youthUp" data-id="${p.id}">Move to the first team</button><button class="btn bad" data-a="youthOut" data-id="${p.id}">Release</button></div>`
     : `<button class="btn pri block" data-a="offer" data-id="${p.id}">Make an offer · asking ${fmtM(FM.askPrice(S, p))}</button>`}`;
};
A.listp = d => ask('toggleList', [+d.id], r => { if (!r.ok) toast(r.msg); render(true); });
A.quicksell = d => ask('quickSell', [+d.id], r => { toast(r.msg); if (r.ok) UI.sheet = null; render(true); });

// ---------- tactics ----------
const PITCH_SVG = `<svg viewBox="0 0 68 105" preserveAspectRatio="none" fill="none" stroke="rgba(255,255,255,.55)" stroke-width=".4"><rect x=".3" y=".3" width="67.4" height="104.4"/><path d="M0 52.5H68"/><circle cx="34" cy="52.5" r="9.15"/><circle cx="34" cy="52.5" r=".5" fill="rgba(255,255,255,.6)"/><rect x="13.84" y=".3" width="40.32" height="16.5"/><rect x="24.84" y=".3" width="18.32" height="5.5"/><rect x="13.84" y="88.2" width="40.32" height="16.5"/><rect x="24.84" y="99.2" width="18.32" height="5.5"/><path d="M26.69 16.8A9.15 9.15 0 0 0 41.31 16.8"/><path d="M26.69 88.2A9.15 9.15 0 0 0 41.31 88.2"/><circle cx="34" cy="11" r=".5" fill="rgba(255,255,255,.6)"/><circle cx="34" cy="94" r=".5" fill="rgba(255,255,255,.6)"/></svg>`;
function tacticsHTML(S, T) {
  const slots = FM.FORMATIONS[T.formation];
  const seg = (k, vals) => `<div><div class="micro" style="margin-bottom:5px">${vals.label}</div><div class="seg">${vals.opts.map(([v, l]) => `<button class="${T.tactics[k] === v ? 'on' : ''}" data-a="tac" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  const chips = slots.map((s, i) => {
    const id = T.lineup[i], p = id != null ? S.players[id] : null;
    if (!p) return `<button class="tchip" style="left:${s[2] * 100}%;top:${(1 - s[1]) * 100}%" data-a="slot" data-i="${i}"><span class="c" style="background:#0b1510">+</span><span class="l">${s[0]}</span></button>`;
    const c = FM.fitPos(p, s[0]);
    const sel = UI.sel && UI.sel.k === 'slot' && UI.sel.i === i;
    return `<button class="tchip ${sel ? 'sel' : ''} ${!FM.avail(p) ? 'out' : ''}" style="left:${s[2] * 100}%;top:${(1 - s[1]) * 100}%" data-a="slot" data-i="${i}"><span class="c ${c >= 1 ? '' : c >= .85 ? 'mid' : 'far'}" style="background:${T.c1};color:${FM.h.contrast ? FM.h.contrast(T.c1) : '#fff'}">${p.num}</span><span class="l">${esc(surname(p.name))}</span><span class="o">${p.ovr}</span></button>`;
  }).join('');
  const inXI = new Set(T.lineup);
  const bench = FM.squadOf(S, T).filter(p => !inXI.has(p.id)).sort((a, b) => FM.POS_ORDER.indexOf(a.pos) - FM.POS_ORDER.indexOf(b.pos) || b.ovr - a.ovr);
  const xi = T.lineup.filter(id => id != null).map(id => S.players[id]);
  const avgFit = xi.length ? Math.round(xi.reduce((a, p) => a + p.fit, 0) / xi.length) : 0;
  return `<div class="sec"><h2>Tactics</h2><span class="micro">XI rating <b class="acc num">${FM.teamRating(S, T).toFixed(1)}</b> · Fitness ${avgFit}%</span></div>
   <div class="chips">${Object.keys(FM.FORMATIONS).map(k => `<button class="chip ${T.formation === k ? 'on' : ''}" data-a="formation" data-k="${k}">${k}</button>`).join('')}</div>
   <div class="tpitch">${PITCH_SVG}${chips}</div>
   <div class="mute" style="font-size:12.5px;text-align:center">Tap a player, then another player or a reserve to swap. Amber or red ring means out of position.</div>
   <div class="row"><button class="btn sp" data-a="autopick">Auto-pick best XI</button></div>
   <div class="card" style="display:flex;flex-direction:column;gap:12px">
    ${seg('mentality', { label: 'Mentality', opts: [[-1, 'Defensive'], [0, 'Balanced'], [1, 'Attacking']] })}
    ${seg('tempo', { label: 'Tempo', opts: [[-1, 'Slow'], [0, 'Normal'], [1, 'Fast']] })}
    ${seg('press', { label: 'Pressing', opts: [[0, 'Low'], [1, 'Medium'], [2, 'High']] })}
    ${seg('width', { label: 'Width', opts: [[-1, 'Narrow'], [0, 'Normal'], [1, 'Wide']] })}
   </div>
   <div class="sec"><h2>Reserves</h2><span class="micro">${bench.length} players</span></div>
   <div class="card flush plist">${bench.map(p => `<button class="pl ${UI.sel && UI.sel.k === 'bench' && UI.sel.id === p.id ? 'sel' : ''} ${!FM.avail(p) ? 'dim' : ''}" data-a="bench" data-id="${p.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)} ${statusPills(p, null)}</div><div class="sl">${posChip(p.pos)}${altPos(p)}<span>${p.age}y</span><span class="row" style="gap:4px">Fit ${bar(p.fit, fitCls(p.fit))}</span><span>Form ${p.form.toFixed(1)}</span></div></div><div class="rt">${ovr(p.ovr)}</div></button>`).join('')}</div>`;
}
FM.h.contrast = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return (v[0] * 299 + v[1] * 587 + v[2] * 114) / 1000 > 150 ? '#0b1510' : '#fff'; };
A.formation = d => { const S = FM.S, T = S.teams[S.user]; FM.setFormation(S, T, d.k); UI.sel = null; FM.save(); render(true); };
A.tac = d => { const S = FM.S, T = S.teams[S.user]; T.tactics[d.k] = +d.v; FM.save(); render(true); };
A.autopick = () => { const S = FM.S, T = S.teams[S.user]; T.lineup = FM.autoPick(S, T, T.formation).ids; UI.sel = null; FM.save(); toast('Best available XI selected.'); render(true); };
A.slot = d => {
  const S = FM.S, T = S.teams[S.user], i = +d.i, sel = UI.sel;
  if (!sel) { UI.sel = { k: 'slot', i }; }
  else if (sel.k === 'slot') { if (sel.i !== i) { const t = T.lineup[i]; T.lineup[i] = T.lineup[sel.i]; T.lineup[sel.i] = t; FM.save(); } UI.sel = null; }
  else { T.lineup[i] = sel.id; UI.sel = null; FM.save(); }
  render(true);
};
A.bench = d => {
  const S = FM.S, T = S.teams[S.user], id = +d.id, sel = UI.sel;
  if (sel && sel.k === 'slot') { T.lineup[sel.i] = id; UI.sel = null; FM.save(); }
  else if (sel && sel.k === 'bench' && sel.id === id) UI.sel = null;
  else UI.sel = { k: 'bench', id };
  render(true);
};

// ---------- league ----------
function leagueHTML(S) {
  const tabs = FM.leagueTabs(S), lg = S.leagues ? UI.lgId != null ? UI.lgId : S.teams[S.user].lg : null, tier = S.leagues ? S.leagues[lg].tier : 0;
  let body = '';
  const tab = FM.table(S, lg), zone = r => tier === 1 && r.pos > tab.length - FM.MOVE ? 'down' : tier === 2 && r.pos <= FM.MOVE ? 'up' : tier === 1 && r.pos <= 2 ? 'euro' : '';
  if (UI.lg === 'table') {
    body = `<div class="card flush scroll-x"><table class="tbl"><thead><tr><th>#</th><th>Club</th><th>P</th><th class="hide-s">W</th><th class="hide-s">D</th><th class="hide-s">L</th><th>GD</th><th>Pts</th><th class="hide-s">Form</th></tr></thead><tbody>${tab.map(r => `<tr class="${r.id === S.user ? 'me' : ''}"><td class="${zone(r) ? 'z ' + zone(r) : ''}">${r.pos}</td><td><button class="tn linkbtn" data-a="clubview" data-t="${r.id}" aria-label="View squad">${dot(S.teams[r.id].c1)}${esc(S.teams[r.id].name)} <span class="mute">›</span></button></td><td>${r.p}</td><td class="hide-s">${r.w}</td><td class="hide-s">${r.d}</td><td class="hide-s">${r.l}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td><b>${r.pts}</b></td><td class="hide-s">${formChips(r.form)}</td></tr>`).join('')}</tbody></table></div><div class="mute" style="font-size:12.5px;text-align:center">${tier === 1 ? 'First two: Continental Cup. Last two go down. ' : tier === 2 ? 'The first two go up. ' : ''}Tap a club to see its squad.</div>`;
  } else if (UI.lg === 'fixtures') {
    const r = UI.lgRound == null ? Math.min(S.round, FM.rounds(S) - 1) : UI.lgRound;
    body = `<div class="row"><button class="btn sm" data-a="lground" data-d="-1" ${r <= 0 ? 'disabled' : ''}>‹</button><div class="sp" style="text-align:center"><b style="font-family:var(--disp);font-size:22px">MATCHDAY ${r + 1}</b></div><button class="btn sm" data-a="lground" data-d="1" ${r >= FM.rounds(S) - 1 ? 'disabled' : ''}>›</button></div>
    <div class="card flush">${S.fixtures[r].map((m, i) => {
      if (lg != null && S.teams[m.h].lg !== lg) return '';
      const H = S.teams[m.h], Aw = S.teams[m.a], mine = m.h === S.user || m.a === S.user;
      return `<button class="pl" style="grid-template-columns:1fr auto 1fr;${mine ? 'background:rgba(255,194,51,.09)' : ''}" data-a="fixture" data-r="${r}" data-i="${i}" ${m.done ? '' : 'disabled'}><span style="text-align:right;font-weight:${m.h === S.user ? 800 : 500}">${esc(H.name)}</span><b class="num" style="font-family:var(--disp);font-size:22px;min-width:64px;text-align:center">${m.done ? `${m.hg} - ${m.ag}` : '<span class="mute">v</span>'}</b><span style="font-weight:${m.a === S.user ? 800 : 500}">${esc(Aw.name)}</span></button>`;
    }).join('')}</div><div class="mute" style="font-size:12.5px;text-align:center">Tap a played match for the scorers.</div>`;
  } else {
    const sc = FM.scorers(S, 'goals', lg), as = FM.scorers(S, 'assists', lg);
    const lst = (arr, key) => arr.length ? arr.map((p, i) => `<div class="row" style="padding:9px 14px;border-top:${i ? '1px solid var(--line)' : '0'};${p.tid === S.user ? 'background:rgba(255,194,51,.09)' : ''}"><span class="mute num" style="width:18px">${i + 1}</span>${dot(S.teams[p.tid].c1)}<span class="sp"><b>${esc(p.name)}</b> <span class="mute" style="font-size:12.5px">${esc(S.teams[p.tid].short)}</span></span><b class="num" style="font-size:18px">${p.stats[key]}</b></div>`).join('') : '<div class="mute" style="padding:14px">Nothing yet.</div>';
    body = `<div class="sec"><h2>Top scorers</h2></div><div class="card flush">${lst(sc, 'goals')}</div><div class="sec"><h2>Top assists</h2></div><div class="card flush">${lst(as, 'assists')}</div>`;
  }
  return `<div class="sec"><h2>League</h2><span class="micro">Season ${S.season}</span></div><div class="seg">${tabs.map(([k, l]) => `<button class="${UI.lg === k ? 'on' : ''}" data-a="lgtab" data-v="${k}">${l}</button>`).join('')}</div>${S.leagues ? FM.leaguePick(S, lg) : ''}${body}`;
}
FM.leagueTabs = S => [['table', 'Table'], ['fixtures', 'Fixtures'], ['stats', 'Stats']].concat(S.leagues ? [['cups', 'Cups']] : []);
A.lgtab = d => { UI.lg = d.v; render(true); };
A.lground = d => { const S = FM.S; const r = UI.lgRound == null ? Math.min(S.round, FM.rounds(S) - 1) : UI.lgRound; UI.lgRound = Math.max(0, Math.min(FM.rounds(S) - 1, r + +d.d)); render(true); };
// ---------- other clubs' squads ----------
FM.sheets.club = function (s) {
  const S = FM.S, T = S.teams[s.tid]; if (!T) return '';
  const pl = FM.squadOf(S, T).sort((a, b) => FM.POS_ORDER.indexOf(a.pos) - FM.POS_ORDER.indexOf(b.pos) || FM.view(S, b).mid - FM.view(S, a).mid);
  const cv = FM.clubView(S, T), avg = cv.v ? (cv.sure ? '' : '~') + Math.round(cv.v) : '?', lg = FM.leagueOf(S, T.id), won = S.honours ? FM.titles(S, T.id) : [];
  const row = FM.table(S, lg ? lg.id : null).find(r => r.id === T.id);
  return `<div class="hd"><div class="sp"><h2>${dot(T.c1)} ${esc(T.name)}</h2><div class="mute" style="font-size:14px">${lg ? esc(lg.name) + ' · ' : ''}${row ? '#' + row.pos + ' · ' + row.pts + ' pts · ' : ''}Top-14 avg ${avg} · ${pl.length} players</div></div><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>
   ${won.length ? `<div class="card" style="margin-bottom:10px;font-size:13.5px"><span class="micro">Titles</span> ${FM.titleList(won)}</div>` : ''}
   <div class="card flush plist">${pl.map(p => `<button class="pl ${p.inj > 0 ? 'dim' : ''}" data-a="clubplayer" data-id="${p.id}" data-t="${T.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)}${p.inj > 0 ? ' <span class="mute">· injured</span>' : ''}</div><div class="sl">${posChip(p.pos)}<span>${p.age}y</span><span>Value ${valOf(p)}</span></div></div><div class="rt">${rate(p)}</div></button>`).join('')}</div>`;
};
A.clubview = d => openSheet({ type: 'club', tid: +d.t });
A.clubplayer = d => openSheet({ type: 'player', id: +d.id, from: +d.t });
A.clubback = d => openSheet({ type: 'club', tid: +d.t });
A.fixture = d => openSheet({ type: 'fixture', r: +d.r, i: +d.i });
FM.sheets.fixture = function (s) {
  const S = FM.S, m = S.fixtures[s.r][s.i], H = S.teams[m.h], Aw = S.teams[m.a];
  const line = x => `<div>${esc(surname(S.players[x.pid] ? S.players[x.pid].name : '?'))} <span class="mute">${esc(x.min)}'</span></div>`;
  const rep = S.reports[FM.reportKey(S, s.r, m)];
  return `<div class="hd"><h2>Matchday ${s.r + 1}</h2><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>
   <div class="hero-score"><div class="tn">${kit(H.c1)}${esc(H.short)}</div><div class="s">${m.hg}-${m.ag}</div><div class="tn">${kit(Aw.c1)}${esc(Aw.short)}</div></div>
   <div class="scorers"><div>${m.sc.filter(x => x.side === 0).map(line).join('') || '&nbsp;'}</div><div>${m.sc.filter(x => x.side === 1).map(line).join('') || '&nbsp;'}</div></div>
   ${rep ? `<button class="btn block" style="margin-top:14px" data-a="viewReport" data-r="${s.r}" data-i="${s.i}">Full match report</button>` : ''}`;
};
A.viewReport = d => { const S = FM.S; openSheet({ type: 'report', key: FM.reportKey(S, +d.r, S.fixtures[+d.r][+d.i]) }); };

// ---------- market ----------
function marketHTML(S, T) {
  const tabs = [['search', 'Search'], ...(S.scouts ? [['scouts', 'Scouts'], ['short', 'Shortlist']] : []), ['bids', (S.deep ? 'Talks' : 'Bids') + (S.inbox.length + (S.deals || []).length ? ' (' + (S.inbox.length + (S.deals || []).length) + ')' : '')], ['sale', S.scouts ? 'Selling' : 'For sale']];
  let body = '';
  if (UI.mk.tab === 'search') {
    const k = UI.mk, chip = (on, a, v, l) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" data-v="${v}">${l}</button>`;
    const POS = { DEF: ['CB', 'LB', 'RB'], MID: ['DM', 'CM', 'AM'], FWD: ['LW', 'RW', 'ST'] }[k.grp] || [];
    const dir = k.dir || FM.sortDir(k.sort), active = [k.pos, k.free, k.afford, k.price, k.ovr, k.age].filter(Boolean).length;
    body = `<input id="mkq" class="input" type="search" placeholder="Search by name" value="${esc(k.q)}" autocomplete="off">
     <div class="chips">${chip(!k.grp, 'mkgrp', '', 'All')}${['GK', 'DEF', 'MID', 'FWD'].map(v => chip(k.grp === v, 'mkgrp', v, v)).join('')}</div>
     ${POS.length ? `<div class="chips">${chip(!k.pos, 'mkpos', '', 'Any ' + k.grp)}${POS.map(v => chip(k.pos === v, 'mkpos', v, v)).join('')}</div>` : ''}
     ${S.leagues && S.leagues.length > 2 ? `<div class="chips">${chip(k.nat < 0, 'mknat', -1, 'Everywhere')}${FM.natsIn(S).map(i => chip(k.nat === i, 'mknat', i, FM.NATIONS[i].name)).join('')}</div>` : ''}
     <div class="row"><span class="micro">Sort</span><div class="seg sp">${[['ovr', 'OVR'], ['pot', 'POT'], ['price', 'Price'], ['age', 'Age']].map(([v, l]) => `<button class="${k.sort === v ? 'on' : ''}" data-a="mksort" data-v="${v}">${l}${k.sort === v ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</button>`).join('')}</div></div>
     <div class="mute" style="font-size:12px;margin-top:-4px">Tap the active sort again to reverse it.</div>
     <button class="btn sm block" data-a="mkopen" style="margin-top:6px">${k.open ? 'Hide filters' : 'More filters'}${active ? ' · ' + active + ' on' : ''}</button>
     ${k.open ? `<div class="card" style="margin-top:6px">
       <div class="micro">Price</div><div class="chips">${[[0, 'Any'], ['0-2', '< €2M'], ['2-10', '€2–10M'], ['10-30', '€10–30M'], ['30-0', '€30M+']].map(([v, l]) => chip(k.price === v, 'mkprice', v, l)).join('')}</div>
       <div class="micro" style="margin-top:8px">Overall</div><div class="chips">${[0, 60, 70, 75, 80, 85].map(v => chip(k.ovr === v, 'mkovr', v, v ? v + '+' : 'Any')).join('')}</div>
       <div class="micro" style="margin-top:8px">Age</div><div class="chips">${[[0, 'Any'], ['0-21', '≤ 21'], ['0-25', '≤ 25'], ['26-30', '26–30'], ['31-0', '31+']].map(([v, l]) => chip(k.age === v, 'mkage', v, l)).join('')}</div>
       <div class="chips" style="margin-top:8px">${chip(k.free, 'mkfree', 1, 'Free agents')}${chip(k.afford, 'mkafford', 1, 'I can afford')}${active ? '<button class="chip" data-a="mkreset">Clear filters</button>' : ''}</div></div>` : ''}
     <div id="mklist">${marketList(S)}</div>`;
  } else if (UI.mk.tab === 'scouts') body = FM.scoutsHTML(S);
  else if (UI.mk.tab === 'short') body = FM.shortHTML(S);
  else if (UI.mk.tab === 'bids') {
    const tbl = FM.table(S);
    const inbox = S.inbox.filter(b => S.players[b.pid] && S.teams[b.from]);
    body = (S.deep ? FM.talksHTML(S) : '') + (inbox.length ? `<div class="stack">${inbox.map(b => {
      const p = S.players[b.pid], F = S.teams[b.from], st = p.stats;
      const keys = (p.pos === 'GK' ? [['gk', 'GK'], ['phy', 'PHY']] : [['pac', 'PAC'], ['sho', 'SHO'], ['pas', 'PAS'], ['dri', 'DRI'], ['def', 'DEF'], ['phy', 'PHY']]).sort((x, y) => p[y[0]] - p[x[0]]).slice(0, 3);
      const diff = b.off && b.off.loan ? null : Math.round((b.amount / p.value - 1) * 100), fm = FM.formMul(p);
      const inXI = T.lineup.includes(p.id), row = tbl.find(r => r.id === F.id), fl = FM.leagueOf(S, F.id);
      const err = FM.canSell(S, p);
      return `<div class="card" style="margin-top:8px">
       <div class="row"><span>${dot(F.c1)}</span><b class="sp">${esc(F.name)}</b><b class="num acc" style="font-size:20px">${b.off && b.off.loan ? 'Loan' : fmtM(b.amount)}</b></div>
       <div class="mute" style="font-size:12.5px;margin:2px 0 10px">${row ? '#' + row.pos + ' in the league · ' : fl ? esc(fl.name) + ' · ' : ''}expires in ${b.exp - S.round} matchday${b.exp - S.round > 1 ? 's' : ''}</div>
       <button class="pl" style="padding:8px 0;border:0;background:none" data-a="player" data-id="${p.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)} ${inXI ? '<span class="mute" style="font-size:12px">· in your XI</span>' : ''}${p.inj > 0 ? '<span class="bad" style="font-size:12px"> · injured ' + p.inj + '</span>' : ''}</div><div class="sl">${posChip(p.pos)}<span>${p.age}y</span><span>Form ${p.form.toFixed(1)}</span><span class="row" style="gap:4px">Fit ${bar(p.fit, fitCls(p.fit))}</span></div></div><div class="rt">${ovr(p.ovr)}</div></button>
       <div class="grid2" style="margin:6px 0 10px;font-size:13px"><div><span class="micro">Potential</span> <b class="num">${potOf(p)}</b></div><div><span class="micro">Value</span> <b class="num">${fmtM(p.value)}</b> ${diff == null ? '' : `<span class="${diff >= 0 ? 'good' : 'bad'}">${diff >= 0 ? '+' : ''}${diff}%</span>`}</div>
        <div><span class="micro">This season</span> <b class="num">${st.apps}</b> apps · <b class="num">${st.goals}</b>G <b class="num">${st.assists}</b>A</div><div><span class="micro">Avg rating</span> <b class="num">${st.apps ? (st.rsum / st.apps).toFixed(1) : '-'}</b></div>
        <div><span class="micro">Best</span> ${keys.map(([k, l]) => l + ' <b class="num">' + p[k] + '</b>').join(' · ')}</div><div><span class="micro">Wage</span> <b class="num">${fmtM(p.wage)}</b>/match</div></div>
       ${FM.bidTerms(S, b)}
       <div class="mute" style="font-size:12.5px;margin-bottom:8px">${fm >= 1.04 ? 'Good form is pushing the price up (+' + Math.round((fm - 1) * 100) + '%). ' : fm <= 0.96 ? 'Poor form is pulling the price down (' + Math.round((fm - 1) * 100) + '%). ' : ''}${err ? '<span class="bad">' + esc(err) + '</span>' : ''}</div>
       <div class="row"><button class="btn pri sp" data-a="bid" data-id="${b.id}" data-v="1" ${err ? 'disabled' : ''}>Accept</button><button class="btn sp" data-a="bid" data-id="${b.id}" data-v="0">Reject</button></div>${FM.bidMore(S, b)}</div>`;
    }).join('')}</div>` : `<div class="card mute">No bids right now. List players for sale from the squad screen to attract offers.</div>`);
  } else {
    const L = FM.squadOf(S, T).filter(p => p.listed || p.ll);
    body = L.length ? `<div class="card flush plist">${L.map(p => `<button class="pl" data-a="player" data-id="${p.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${posChip(p.pos)}<span>${p.age}y</span><span>Value ${fmtM(p.value)}</span></div></div><div class="rt">${ovr(p.ovr)}</div></button>`).join('')}</div>` : `<div class="card mute">You have nobody listed. Open a player in your squad and choose "List for sale".</div>`;
  }
  return `<div class="sec"><h2>Transfers</h2><span class="micro">Budget <b class="acc num">${fmtM(T.cash)}</b> · Squad ${T.squad.length}/28</span></div>
   ${FM.windowLine(S)}
   <div class="seg">${tabs.map(([k, l]) => `<button class="${UI.mk.tab === k ? 'on' : ''}" data-a="mktab" data-v="${k}">${l}</button>`).join('')}</div>${body}`;
}
function mkFilter() {
  const k = UI.mk, rng = v => v ? String(v).split('-').map(Number) : [0, 0];
  const [p0, p1] = rng(k.price), [a0, a1] = rng(k.age);
  return { nat: k.nat, grp: k.grp, pos: k.pos, q: k.q, free: k.free, affordable: k.afford, sort: k.sort, dir: k.dir || undefined, minPrice: p0, maxPrice: p1, minOvr: k.ovr, minAge: a0, maxAge: a1 };
}
function marketList(S) {
  const all = FM.marketAll(S, mkFilter()), arr = all.slice(0, UI.mk.n);
  if (!arr.length) return '<div class="card mute">No players match.</div>';
  return `<div class="micro" style="margin:8px 2px">Showing ${arr.length} of ${all.length} players</div><div class="card flush plist">` + arr.map(p => `<button class="pl wd" data-a="player" data-id="${p.id}"><span class="n">${rate(p)}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${posChip(p.pos)}<span>${p.age}y</span><span>POT ${potOf(p)}</span><span>${p.tid >= 0 ? esc(S.teams[p.tid].short) : 'FREE'}</span></div></div><div class="rt"><b class="num">${FM.view(S, p).ovr ? fmtM(FM.askPrice(S, p)) : '?'}</b></div></button>`).join('') + '</div>'
    + (all.length > arr.length ? `<button class="btn block" data-a="mkmore" style="margin-top:8px">Show ${Math.min(40, all.length - arr.length)} more</button>` : '');
}
const mkSet = patch => { Object.assign(UI.mk, patch, { n: 40 }); render(true); };
A.mktab = d => { UI.mk.tab = d.v; render(true); };
A.mkgrp = d => mkSet({ grp: d.v, pos: '' });
A.mknat = d => mkSet({ nat: +d.v });
A.mkpos = d => mkSet({ pos: d.v });
A.mkfree = () => mkSet({ free: !UI.mk.free });
A.mkafford = () => mkSet({ afford: !UI.mk.afford });
A.mksort = d => { const k = UI.mk; if (k.sort === d.v) mkSet({ dir: (k.dir || FM.sortDir(k.sort)) === 'asc' ? 'desc' : 'asc' }); else mkSet({ sort: d.v, dir: '' }); };
A.mkprice = d => mkSet({ price: d.v === '0' ? 0 : d.v });
A.mkovr = d => mkSet({ ovr: +d.v });
A.mkage = d => mkSet({ age: d.v === '0' ? 0 : d.v });
A.mkopen = () => { UI.mk.open = !UI.mk.open; render(true); };
A.mkreset = () => mkSet({ pos: '', free: false, afford: false, price: 0, ovr: 0, age: 0 });
A.mkmore = () => { UI.mk.n += 40; const el = $('#mklist'); if (el) el.innerHTML = marketList(FM.S); };
A.bid = d => ask('answerBid', [+d.id, d.v === '1'], r => { toast(r.msg); render(true); });
A.offer = d => openSheet({ type: 'offer', id: +d.id, msg: '' });
FM.sheets.offer = function (s) {
  if (FM.S.deep) return FM.S.players[s.id].tid >= 0 ? FM.offerSheet(FM.S, FM.S.players[s.id]) : '';
  const S = FM.S, p = S.players[s.id], ask = FM.askPrice(S, p), T = S.teams[S.user];
  return `<div class="hd"><h2>Make an offer</h2><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>
   <div class="row" style="margin-bottom:10px">${posChip(p.pos)}<b class="sp">${esc(p.name)}</b>${rate(p)}</div>
   <div class="mute" style="font-size:14px;margin-bottom:10px">${p.tid >= 0 ? esc(S.teams[p.tid].name) : 'Free agent'} · asking <b class="acc">${fmtM(ask)}</b>${(() => { const m = FM.formMul(p); return m >= 1.04 ? ' <span class="acc">(+' + Math.round((m - 1) * 100) + '% good form)</span>' : m <= 0.96 ? ' <span style="color:var(--warn,#e8a33a)">(' + Math.round((m - 1) * 100) + '% poor form)</span>' : ''; })()} · your budget ${fmtM(T.cash)} · wage ${fmtM(p.wage)}/match</div>
   <div class="row" style="margin-bottom:10px"><input id="offamt" class="input" type="number" inputmode="decimal" step="0.05" min="0" value="${ask}" aria-label="Offer in millions of euros"><span class="mute">€M</span></div>
   <div class="chips" style="margin-bottom:12px">${[[0.9, '90%'], [1, 'Asking'], [1.1, '110%']].map(([m, l]) => `<button class="chip" data-a="offpreset" data-v="${Math.round(ask * m * 20) / 20}">${l} · ${fmtM(Math.round(ask * m * 20) / 20)}</button>`).join('')}</div>
   <div id="offmsg" class="mute" style="min-height:22px;margin-bottom:8px;font-size:14px">${esc(s.msg || '')}</div>
   <button class="btn pri block" data-a="doOffer" data-id="${p.id}">Submit offer</button>`;
};
A.offpreset = d => { $('#offamt').value = d.v; };
A.doOffer = d => {
  const v = parseFloat($('#offamt').value);
  if (!(v >= 0)) { $('#offmsg').textContent = 'Enter an amount.'; return; }
  const id = +d.id; $('#offmsg').textContent = FM.mp ? 'Sending the offer...' : '';
  ask('makeOffer', [id, Math.round(v * 100) / 100], r => {
    const here = UI.sheet && UI.sheet.type === 'offer' && UI.sheet.id === id;
    if (r.ok) { if (here) UI.sheet = null; toast(r.msg); render(true); return; }
    if (!here) { toast(r.msg); return; }
    $('#offmsg').textContent = r.msg; $('#offmsg').style.color = 'var(--bad)'; if (r.counter) $('#offamt').value = r.counter;
  });
};

// ---------- club ----------
function spark(arr) {
  if (arr.length < 2) return '<div class="mute" style="font-size:13px">Play a few matchdays to see the trend.</div>';
  const w = 300, h = 70, mn = Math.min(...arr), mx = Math.max(...arr), sp = mx - mn || 1;
  const pts = arr.map((v, i) => [i / (arr.length - 1) * w, h - 6 - (v - mn) / sp * (h - 14)]);
  const last = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:78px" role="img" aria-label="Cash balance by matchday"><path d="M0 ${h}L${pts.map(p => p.join(' ')).join('L')}L${w} ${h}Z" fill="rgba(255,194,51,.12)"/><polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--acc)" stroke-width="2"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="var(--acc)"/><text x="2" y="12" fill="var(--mute)" font-size="10">${fmtM(mx)}</text><text x="2" y="${h - 2}" fill="var(--mute)" font-size="10">${fmtM(mn)}</text></svg>`;
}
function clubHTML(S, T) {
  const inc = FM.income(S, T), wages = FM.wageBill(S, T);
  const ti = FM.trainInfo(T), planned = FM.squadOf(S, T).filter(p => p.focus);
  const tab = S.deep ? UI.club || 'main' : '', on = k => !S.deep || tab === k;
  if (tab === 'board') return `<div class="sec"><h2>Club</h2><span class="micro">${esc(T.name)}</span></div>${FM.clubTabs()}${FM.boardHTML(S, T)}`;
  if (tab === 'past') return `<div class="sec"><h2>Club</h2><span class="micro">${esc(T.name)}</span></div>${FM.clubTabs()}${FM.pastHTML(S, T)}`;
  const train = [['balanced', 'Balanced'], ['attacking', 'Attack'], ['defending', 'Defence'], ['passing', 'Passing'], ['fitness', 'Fitness']];
  return `<div class="sec"><h2>Club</h2><span class="micro">${esc(T.name)}</span></div>${S.deep ? FM.clubTabs() : ''}
   ${on('main') ? `<section class="card"><div class="grid2"><div><div class="micro">Cash</div><div class="num" style="font-family:var(--disp);font-weight:800;font-size:36px;line-height:1">${fmtM(T.cash)}</div></div><div><div class="micro">Per matchday</div><div class="num" style="font-size:15px;line-height:1.7"><span class="good">+${fmtM(inc.sponsor)}</span> sponsors<br><span class="good">+${fmtM(inc.gate)}</span> gate (home)<br><span class="bad">-${fmtM(wages)}</span> wages</div></div></div><div style="margin-top:12px">${spark(S.cashHist.slice(-22))}</div></section>${S.deep ? FM.moneyHTML(S, T) : ''}` : ''}
   ${on('staff') ? `<section><div class="sec"><h2>Training</h2></div><div class="card" style="margin-top:8px"><div class="micro" style="margin-bottom:6px">Team focus</div><div class="chips">${train.map(([v, l]) => `<button class="chip ${T.training === v ? 'on' : ''}" data-a="training" data-v="${v}">${l}</button>`).join('')}</div>
     <div class="micro" style="margin:14px 0 6px">Intensity</div><div class="chips">${Object.entries(FM.INTENSITY).map(([v, o]) => `<button class="chip ${ti.intensity === v ? 'on' : ''}" data-a="intensity" data-v="${v}">${o.label}</button>`).join('')}</div>
     <div class="mute" style="font-size:13px;margin-top:8px">${esc(FM.INTENSITY[ti.intensity].note)}.</div>
     <div class="mute" style="font-size:13px;margin-top:8px">Players develop every week: young ones fastest, and most of all when they play. Fitness focus speeds up recovery between matches.</div></div>
     ${S.deep ? '' : `<div class="grid2" style="margin-top:8px">
      <div class="card"><div class="micro">Coaching staff</div><div class="num" style="font-size:20px;font-weight:800;margin:4px 0">Level ${ti.coach}/${FM.COACH_MAX}</div><div class="mute" style="font-size:12.5px">+${Math.round((ti.coachMul - 1) * 100)}% progress · ${ti.slots} individual plans</div>${ti.coachCost != null ? `<button class="btn sm block" style="margin-top:8px" data-a="upCoach">Upgrade · ${fmtM(ti.coachCost)}</button>` : '<div class="mute" style="margin-top:8px;font-size:12.5px">Best staff</div>'}</div>
      <div class="card"><div class="micro">Academy</div><div class="num" style="font-size:20px;font-weight:800;margin:4px 0">Level ${ti.academy}/${FM.ACADEMY_MAX}</div><div class="mute" style="font-size:12.5px">${ti.academy ? S.leagues ? 'More and better youngsters each year, faster youth development' : 'Raises potential of players 21 and under each summer' : 'Not built yet'}</div>${ti.academyCost != null ? `<button class="btn sm block" style="margin-top:8px" data-a="upAcademy">${ti.academy ? 'Upgrade' : 'Build'} · ${fmtM(ti.academyCost)}</button>` : '<div class="mute" style="margin-top:8px;font-size:12.5px">Best academy</div>'}</div></div>`}
     <div class="mute" style="font-size:12.5px;margin-top:8px">${S.deep ? `Progress ${ti.coachMul >= 1 ? '+' : ''}${Math.round((ti.coachMul - 1) * 100)}% from staff and training ground. ` : `Staff running cost ${fmtM(ti.staff)} per match. `}${planned.length}/${ti.slots} individual plans used${planned.length ? ': ' + planned.map(p => esc(FM.h.surname(p.name)) + ' (' + p.focus.toUpperCase() + ')').join(', ') : '. Open a player in your squad to set one'}.</div></section>${S.deep ? FM.staffHTML(S, T) : ''}` : ''}
   ${!on('main') ? '' : `${FM.mp ? '' : `<section><div class="sec"><h2>Match options</h2></div><div class="card" style="margin-top:8px"><div class="row" style="flex-wrap:wrap;gap:10px"><div class="sp" style="min-width:220px"><b>Key moments</b><div class="mute" style="font-size:13px;margin-top:2px">When your team has a big chance in open play, you take over. <b>3D</b>: run with the ball, beat your man, shoot or pass. <b>2D</b>: one quick shot.</div></div><div class="chips" style="flex-wrap:nowrap">${[['3d', '3D'], ['2d', '2D'], ['off', 'Off']].map(([v, l]) => `<button class="chip ${v === (!FM.opts.moments ? 'off' : FM.opts.momentView === '2d' || !FM.can3D() ? '2d' : '3d') ? 'on' : ''}" data-a="optMoments" data-v="${v}" ${v === '3d' && !FM.can3D() ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>${FM.opts.moments && FM.opts.momentView !== '2d' && FM.can3D() ? `<div class="row" style="margin-top:12px;flex-wrap:wrap;gap:10px"><div class="sp" style="min-width:220px"><b>Difficulty in 3D</b><div class="mute" style="font-size:13px;margin-top:2px">How quick the defenders and the keeper react. Your player's own ratings count as well.</div></div><div class="chips" style="flex-wrap:nowrap">${['easy', 'normal', 'hard'].map(v => `<button class="chip ${(FM.opts.level || 'normal') === v ? 'on' : ''}" data-a="optLevel" data-v="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div><div class="row" style="margin-top:12px;flex-wrap:wrap;gap:10px"><div class="sp" style="min-width:220px"><b>Set pieces in 3D</b><div class="mute" style="font-size:13px;margin-top:2px">You take penalties, free kicks near goal and some corners yourself.</div></div><div class="chips" style="flex-wrap:nowrap">${[['1', 'On'], ['0', 'Off']].map(([v, l]) => `<button class="chip ${(FM.opts.sets !== false) === (v === '1') ? 'on' : ''}" data-a="optSets" data-v="${v}">${l}</button>`).join('')}</div></div>${S.phase === 'seasonEnd' ? '' : '<div class="row" style="margin-top:12px;flex-wrap:wrap;gap:10px"><div class="sp mute" style="font-size:13px;min-width:220px">Practice now. It does not count for your career.</div><div class="chips" style="flex-wrap:nowrap">' + [['open', 'Chance'], ['free', 'Free kick'], ['pen', 'Penalty'], ['corner', 'Corner']].map(([v, l]) => '<button class="chip" data-a="practice" data-v="' + v + '">' + l + '</button>').join('') + '</div></div>'}` : ''}</div></section>`}
   ${S.scouts && !FM.mp ? `<section><div class="sec"><h2>Hidden ratings</h2></div><div class="card" style="margin-top:8px"><div class="row"><div class="sp mute" style="font-size:13px">On: other clubs' players are only as clear as your scouts know them.</div><div class="chips" style="flex-wrap:nowrap"><button class="chip ${S.fog ? 'on' : ''}" data-a="fog" data-v="1">On</button><button class="chip ${S.fog ? '' : 'on'}" data-a="fog" data-v="">Off</button></div></div></div></section>` : ''}
   <section><div class="sec"><h2>Recent money</h2></div><div class="card flush" style="margin-top:8px">${S.ledger.slice(0, 10).map((l, i) => `<div class="row" style="padding:9px 14px;${i ? 'border-top:1px solid var(--line)' : ''}"><span class="micro" style="width:44px">MD${l.r + 1}</span><span class="sp" style="font-size:14px">${esc(l.label)}</span><b class="num ${l.amt >= 0 ? 'good' : 'bad'}">${l.amt >= 0 ? '+' : ''}${fmtM(l.amt)}</b></div>`).join('') || '<div class="mute" style="padding:14px">No transactions yet.</div>'}</div></section>
   ${S.history.length && !S.deep ? `<section><div class="sec"><h2>History</h2></div><div class="card flush" style="margin-top:8px">${S.history.map(h => `<div class="row" style="padding:9px 14px;border-top:1px solid var(--line)"><b>Season ${h.season}</b><span class="sp mute">${h.league ? esc(h.club + ', ' + h.league) + (h.went ? h.went > 0 ? ' ↑' : ' ↓' : '') + (h.cups.length ? ` <b class="acc">${esc(h.cups.join(', '))}</b>` : '') : 'Champions ' + esc(h.champion)}</span><b>${h.pos}${['th', 'st', 'nd', 'rd'][(h.pos % 10 < 4 && (h.pos < 11 || h.pos > 13)) ? h.pos % 10 : 0]} · ${h.pts} pts</b></div>`).join('')}</div></section>` : ''}
   ${FM.mp ? '<div class="row"><button class="btn sp" data-a="mpLeave">Leave the league</button></div>' : `<section><div class="sec"><h2>Save file</h2></div><div class="card" style="margin-top:8px"><div class="mute" style="font-size:13px;margin-bottom:10px">Your career is saved in this browser. Download a copy as a backup, or to carry on in another browser or on another computer.</div><div class="row"><button class="btn sp" data-a="exportSave">Download save</button><button class="btn sp" data-a="importPick">Load a save file</button></div>${importInput}</div></section>
   <div class="row"><button class="btn sp" data-a="quit">Save and quit to title</button></div>`}`}`;
}
A.intensity = d => { FM.setIntensity(FM.S, d.v); render(true); };
A.upCoach = () => ask('upgradeCoach', [], r => { toast(r.msg); render(true); });
A.upAcademy = () => ask('upgradeAcademy', [], r => { toast(r.msg); render(true); });
A.focus = d => ask('setFocus', [+d.id, d.k || null], r => { if (!r.ok) toast(r.msg); render(true); });
A.optMoments = d => { FM.setOpt('moments', d.v !== 'off'); if (d.v !== 'off') FM.setOpt('momentView', d.v); render(true); };
A.optSets = d => { FM.setOpt('sets', d.v === '1'); render(true); };
A.optLevel = d => { FM.setOpt('level', d.v); render(true); };
A.training = d => { const S = FM.S; S.teams[S.user].training = d.v; FM.save(); render(true); };
A.exportSave = () => {
  const j = FM.exportSave(), S = FM.S; if (!j) return;
  const a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([j], { type: 'application/json' }));
  a.download = `touchline-${S.teams[S.user].short.toLowerCase()}-s${S.season}-md${S.round + 1}.json`; D.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Save downloaded.');
};
let armedImport = 0;
A.importPick = () => {
  if (FM.hasSave() && Date.now() - armedImport > 6000) { armedImport = Date.now(); toast('Loading a file replaces your saved career. Tap again to choose a file.'); return; }
  const el = $('#savefile'); if (el) { el.value = ''; el.click(); }
};
A.quit = () => { FM.save(); UI.screen = 'title'; render(); };

// ---------- season end / sacked ----------
function ord(n) { return n + ['th', 'st', 'nd', 'rd'][(n % 10 < 4 && (n < 11 || n > 13)) ? n % 10 : 0]; }
function seasonEndHTML(S) {
  const sm = S.seasonSummary, champ = S.teams[sm.champion];
  return `<div class="page"><div class="sec"><h2>Season ${sm.season} complete</h2></div>
   <section class="card" style="text-align:center"><div class="micro">Champions</div><div style="display:flex;justify-content:center;margin:10px 0">${kit(champ.c1)}</div><div style="font-family:var(--disp);font-weight:900;font-size:38px;line-height:1;text-transform:uppercase">${esc(champ.name)}</div><div class="mute" style="margin-top:10px">You finished <b class="acc">${ord(sm.pos)}</b> · expected ${ord(sm.exp)}</div><div class="mute" style="margin-top:4px">Prize money <b class="good">+${fmtM(sm.prize)}</b> · Board confidence ${sm.delta >= 0 ? '+' : ''}${Math.round(sm.delta)} (now ${Math.round(S.board)}%)</div>${sm.league ? `<div style="margin-top:10px"><span class="micro">${esc(sm.league)}</span>${sm.went ? `<div class="${sm.went > 0 ? 'good' : 'bad'}" style="font-weight:800;font-size:20px">${sm.went > 0 ? 'Promoted!' : 'Relegated'}</div>` : ''}${sm.euro ? '<div class="good">You play in the Continental Cup next season.</div>' : ''}</div>` : ''}</section>
   ${S.deep ? FM.planResult(S, sm) + FM.jobsHTML(S) : ''}
   ${sm.won ? FM.winnersHTML(S, sm) : ''}
   <div class="grid2 stack">${sm.topScorer ? `<div class="card"><div class="micro">Golden boot</div><b style="font-size:18px">${esc(sm.topScorer.name)}</b><div class="mute">${sm.topScorer.goals} goals · ${esc(S.teams[sm.topScorer.tid] ? S.teams[sm.topScorer.tid].name : '')}</div></div>` : ''}${sm.best ? `<div class="card"><div class="micro">Player of the season</div><b style="font-size:18px">${esc(sm.best.name)}</b><div class="mute">avg rating ${sm.best.avg}</div></div>` : ''}</div>
   <div class="card flush scroll-x"><table class="tbl"><thead><tr><th>#</th><th>Club</th><th>P</th><th>GD</th><th>Pts</th></tr></thead><tbody>${sm.table.map(r => `<tr class="${r.id === S.user ? 'me' : ''}"><td>${r.pos}</td><td><button class="tn linkbtn" data-a="clubview" data-t="${r.id}" aria-label="View squad">${dot(S.teams[r.id].c1)}${esc(S.teams[r.id].name)} <span class="mute">›</span></button></td><td>${r.p}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table></div>
   <div class="mute" style="font-size:13px">Next season: players age and develop, veterans retire and young talent arrives.</div>
   ${FM.mp ? FM.mp.seasonButton(sm.season + 1) : `<div class="sticky-cta"><button class="btn pri block" data-a="newseason" style="min-height:54px;font-size:18px">Start season ${sm.season + 1}</button></div>`}</div>`;
}
A.newseason = () => { FM.startNextSeason(FM.S); UI.tab = 'home'; UI.lgRound = null; UI.screen = 'hub'; render(); };
function sackedHTML(S) {
  const T = S.teams[S.user];
  const opts = S.teams.filter(t => t.id !== S.user && (!S.leagues || FM.natOf(S, t.id) === FM.natOf(S, S.user))).sort((a, b) => FM.teamStr(S, a) - FM.teamStr(S, b)).slice(0, 6);
  return `<div class="page"><div class="sec"><h2>You have been sacked</h2></div><div class="card"><p style="margin:0 0 6px">The board at <b>${esc(T.name)}</b> has lost faith in you after the results this season.</p><p class="mute" style="margin:0">Your career is not over. These clubs are looking for a manager.</p></div>
   <div class="club-pick">${opts.map(t => `<button class="club-opt" data-a="newjob" data-i="${t.id}">${kit(t.c1)}<div class="sp"><div class="nm">${esc(t.name)}</div><div class="sub">${S.leagues ? esc(FM.leagueOf(S, t.id).name) + ' · ' : ''}${FM.expectation(S, t.id)}</div></div><b class="num" style="font-size:20px">${t.q}</b></button>`).join('')}</div>
   <button class="btn block" data-a="quit">Quit to title</button></div>`;
}
A.newjob = d => { FM.newJob(FM.S, +d.i); UI.tab = 'home'; UI.lgRound = null; UI.screen = 'hub'; render(); };

// ---------- inputs ----------
D.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const fn = A[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
});
D.addEventListener('change', e => {
  if (e.target.id === 'savefile' && e.target.files[0]) {
    const f = e.target.files[0]; if (f.size > 20 * 1024 * 1024) { toast('File is too large'); return; }
    f.text().then(t => { const r = FM.importSave(t); toast(r.msg); if (r.ok) enterHub(); }).catch(() => toast('Could not read the file'));
    return;
  }
  if (e.target.id !== 'poolfile' || !e.target.files[0]) return;
  const f = e.target.files[0];
  if (f.size > 8 * 1024 * 1024) { toast('File is too large (max 8 MB)'); return; }
  f.text().then(t => {
    let obj; try { obj = JSON.parse(t); } catch (err) { toast('That is not valid JSON'); return; }
    const r = FM.poolSet(obj);
    if (!r.ok) { toast(r.error); return; }
    UI.setup.usePool = true; render(true);
    toast(r.pool.players.length + ' players loaded' + (r.rejected ? ' (' + r.rejected + ' skipped)' : '') + (r.notSaved ? ' - not saved, storage is full' : ''));
  }).catch(() => toast('Could not read the file'));
});
D.addEventListener('input', e => {
  if (e.target.id === 'mkq') { UI.mk.q = e.target.value; UI.mk.n = 40; const el = $('#mklist'); if (el) el.innerHTML = marketList(FM.S); }
  if (e.target.id === 'mname') UI.setup.name = e.target.value;
});
})(typeof globalThis !== 'undefined' ? globalThis : window);
