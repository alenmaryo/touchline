// Leagues with friends: connections (PeerJS / WebRTC) and screens. The rules live in net.js.
(function (G) {
'use strict';
const FM = G.FM, UI = FM.UI, A = FM.actions, D = document, N = FM.net, H = FM.h, esc = FM.esc;
const $ = s => D.querySelector(s);
const SITE = 'https://alenmaryo.github.io/touchline/';
const HOST_KEY = 'touchline-mp-host', ME_KEY = 'touchline-mp-me';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { /* nothing to do */ } } };
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', CODE_LEN = 6;
const rndText = (n, abc) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => abc[x % abc.length]).join('');
const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
const me = () => { let v = store.get(ME_KEY); if (!v || !v.token) { v = { token: rndText(24, ALPHA), name: '' }; store.set(ME_KEY, v); } return v; };
const peerId = code => 'touchline-' + N.PROTO + '-' + code;
const menu = { mode: 'join', code: '', busy: '', err: '' };

// ?join=CODE opens the join screen; ?peer=host:port uses your own PeerServer instead of the public one
const query = new URLSearchParams(location.search);
FM.mpJoinLink = () => { const c = cleanCode(query.get('join')); if (c.length !== CODE_LEN) return false; menu.code = c; menu.mode = 'join'; return true; };
function peerOptions() {
  const m = /^([\w.-]+):(\d+)$/.exec(query.get('peer') || ''); if (!m) return {};
  return { host: m[1], port: +m[2], path: '/', secure: location.protocol === 'https:', config: { iceServers: [] } };
}
let lib = null;
const loadPeer = () => lib || (lib = new Promise((ok, bad) => { if (G.Peer) return ok(G.Peer); const s = D.createElement('script'); s.src = 'peerjs.min.js'; s.onload = () => ok(G.Peer); s.onerror = () => { lib = null; bad(new Error('load')); }; D.head.appendChild(s); }));
const ERR = {
  'peer-unavailable': 'No open league with that code. Check the code, and that the host has the game open.',
  'network': 'Cannot reach the matchmaking server. Check your internet connection.', 'server-error': 'The matchmaking server is not answering. Try again in a minute.',
  'socket-error': 'Cannot reach the matchmaking server. Check your internet connection.', 'socket-closed': 'Cannot reach the matchmaking server. Check your internet connection.',
  'browser-incompatible': 'This browser cannot connect to other players (WebRTC is missing or switched off).', 'load': 'Could not load the connection library. Reload the page and try again.'
};
const errText = e => ERR[e && (e.type || e.message)] || 'Could not connect. Try again.';

// One connection as { send(obj), close() }, with a heartbeat: silent for 15 s means gone.
function wire(conn, limit, onMsg, onGone) {
  let up = true, heard = Date.now(), beat = 0;
  const gone = () => { if (!up) return; up = false; clearInterval(beat); try { conn.close(); } catch (e) { /* already closed */ } onGone(); };
  const join = N.joiner(limit, onMsg);
  conn.on('data', f => { heard = Date.now(); if (up && f !== '~') join(f); });
  conn.on('close', gone); conn.on('error', gone);
  beat = setInterval(() => { if (Date.now() - heard > 15000) return gone(); try { conn.send('~'); } catch (e) { gone(); } }, 3000);
  return { send: o => { if (up) try { for (const f of N.frames(o)) conn.send(f); } catch (e) { gone(); } }, close: () => setTimeout(gone, 300) };
}

// ---------- hosting ----------
// The host's own screen is a client too, connected directly.
async function openHost(saved) {
  const Peer = await loadPeer();
  const code = saved ? saved.code : rndText(CODE_LEN, ALPHA);
  const peer = await new Promise((ok, bad) => {
    const p = new Peer(peerId(code), Object.assign({ debug: 0 }, peerOptions()));
    p.on('open', () => ok(p)); p.on('error', e => bad(e));
  });
  let saveT = 0; const keep = () => { saveT = 0; const v = host.save(); if (v) { v.code = code; if (!store.set(HOST_KEY, v) && !X.warned) { X.warned = true; FM.toast('Browser storage is full: this league cannot be saved.'); } } };
  const host = new N.MpHost({ saved, onSave: () => { if (!saveT) saveT = setTimeout(keep, 400); } });
  const X = session(code, true);
  const link = host.connect({ send: o => { const j = JSON.stringify(o); queueMicrotask(() => X.cl && X.cl.receive(FM.parseSafe(j))); }, close: () => {} }, true);
  X.cl = client(X, o => { const j = JSON.stringify(o); queueMicrotask(() => link.msg(JSON.parse(j))); });
  peer.on('connection', conn => {
    if (Object.keys(peer.connections).length > N.MAX_HUMANS * 3) return conn.close();
    conn.on('open', () => { const h = {}; const w = wire(conn, 65536, o => h.l.msg(o), () => h.l.closed()); h.l = host.connect(w, false); });
  });
  peer.on('disconnected', () => { if (FM.mp === X) setTimeout(() => { if (FM.mp === X && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000); });
  peer.on('error', () => {}); // running games do not need the matchmaking server
  const timer = setInterval(() => host.tick(), 50), flush = () => { if (saveT) { clearTimeout(saveT); keep(); } };
  addEventListener('pagehide', flush);
  X.host = host; X.end = () => { clearInterval(timer); flush(); removeEventListener('pagehide', flush); host.all({ t: 'reject', msg: 'The host closed the league.' }); setTimeout(() => peer.destroy(), 600); };
  FM.mp = X; X.begin(); return X;
}

// ---------- joining ----------
function dial(peer, code) {
  return new Promise((ok, bad) => {
    const conn = peer.connect(peerId(code), { serialization: 'raw', reliable: true });
    const t = setTimeout(() => bad(Object.assign(new Error('No route to the host. One of you may be behind a strict firewall: try another network, such as a phone hotspot.'), { own: true })), 15000);
    const fail = e => { clearTimeout(t); peer.off('error', fail); bad(e); };
    peer.on('error', fail); conn.on('open', () => { clearTimeout(t); peer.off('error', fail); ok(conn); });
  });
}
async function openJoin(code) {
  const Peer = await loadPeer(); let peer = null, w = null, ended = false;
  const X = session(code, false);
  const connect = async () => {
    if (peer) peer.destroy();
    peer = await new Promise((ok, bad) => { const p = new Peer(undefined, Object.assign({ debug: 0 }, peerOptions())); p.on('open', () => ok(p)); p.on('error', bad); });
    const conn = await dial(peer, code);
    w = wire(conn, 3e7, o => X.cl.receive(o), lost); X.cl.hello();
  };
  const lost = async () => {
    if (ended || X.refused) return;
    for (let i = 0; i < 40 && !ended; i++) {
      X.note('Connection lost. Trying to get back in...');
      try { await connect(); X.note(''); return; } catch (e) { await new Promise(r => setTimeout(r, 3000)); }
    }
    if (!ended) { X.leave(); menu.err = 'The connection to the host was lost.'; FM.render(); }
  };
  X.cl = client(X, o => w && w.send(o));
  X.end = () => { ended = true; if (w) w.close(); setTimeout(() => peer && peer.destroy(), 400); };
  try {
    const answer = new Promise((ok, bad) => { X.answer = (e, msg) => e === 'room' ? ok() : bad(Object.assign(new Error(msg), { own: true })); });
    answer.catch(() => {}); await connect();
    await Promise.race([answer, new Promise((_, bad) => setTimeout(() => bad(Object.assign(new Error('The host does not answer. Try again.'), { own: true })), 10000))]);
  } catch (e) { X.end(); throw e; }
  FM.mp = X; X.begin(); return X;
}

// ---------- one league on this screen ----------
function client(X, send) { return new N.MpClient(send, (e, d) => X.on(e, d), me()); }
function session(code, isHost) {
  const X = { code, isHost, cl: null, host: null, view: 0, refused: false };
  const T = FM.matchTools;
  X.begin = () => {
    X.solo = FM.S; FM.S = null; FM.saveHook = () => X.cl.sendSetup(); UI.screen = 'hub'; UI.tab = 'home'; UI.sheet = null; UI.m = null;
    if (isHost) X.cl.hello(); // a guest said hello when the line opened
    X.clock = setInterval(everyHalfSecond, 500); X.keepAwake(true); FM.render();
  };
  X.leave = () => {
    if (FM.mp !== X) return; FM.mp = null; FM.saveHook = undefined; clearInterval(X.clock); X.end(); X.keepAwake(false); X.note('');
    FM.S = X.solo; UI.m = null; UI.sheet = null; UI.screen = 'mp'; menu.busy = ''; FM.render();
  };
  X.note = msg => { let el = $('.mpnote'); if (!msg) { if (el) el.remove(); return; } if (!el) { el = D.createElement('div'); el.className = 'mpnote'; D.body.appendChild(el); } el.textContent = msg; };
  X.keepAwake = async on => { try { if (on && navigator.wakeLock) X.lock = await navigator.wakeLock.request('screen'); else if (X.lock) { X.lock.release(); X.lock = null; } } catch (e) { /* not important */ } };
  X.call = (op, a, then) => X.cl.call(op, a, then);
  // which screen fits the league right now (a report stays open until its reader closes it)
  X.route = () => { const S = X.cl.S, end = S && S.user >= 0 && S.phase === 'seasonEnd'; if (end && UI.screen === 'hub') UI.screen = 'seasonEnd'; else if (!end && UI.screen === 'seasonEnd') { UI.screen = 'hub'; UI.tab = 'home'; UI.lgRound = null; } };
  X.refresh = () => { // redraw without disturbing what is being typed or pointed at
    if (FM.mp !== X || UI.screen === 'match') return;
    X.route();
    const at = X.cl.room && X.cl.room.stage === 'lobby' ? 'lobby' : X.cl.S && X.cl.S.phase === 'draft' ? 'draft' : UI.screen; if (at !== X.at) { X.at = at; FM.render(); return; } // a new screen starts at the top
    const f = D.activeElement; if (UI.sheet && ['offer', 'deal', 'terms'].includes(UI.sheet.type) || f && (f.id === 'mkq' || f.id === 'offamt')) return;
    const s = $('#sheet .pn'), y = s ? s.scrollTop : 0; FM.render(true); const s2 = $('#sheet .pn'); if (s2) s2.scrollTop = y;
  };
  X.on = (e, d) => {
    if (X.answer && (e === 'room' || e === 'reject')) { X.answer(e, d); X.answer = null; }
    if (e === 'reject') { X.refused = true; menu.err = d; if (FM.mp === X) X.leave(); return; }
    if (e === 'toast') return FM.toast(d);
    if (e === 'state') { FM.S = X.cl.S; if (FM.S.phase === 'season' && FM.S.inbox.length > (X.bids || 0)) FM.toast('New transfer bid.'); X.bids = FM.S.inbox.length; const dl = (FM.S.deals || []).length; if (dl > (X.deals || 0) && !(UI.sheet && UI.sheet.type === 'deal')) FM.toast('A player is waiting to talk terms.'); X.deals = dl; }
    if (FM.mp !== X) return;
    if (e === 'live') return X.watch(X.mineAt(), true);
    if (e === 'adv') return X.sync();
    if (e === 'done') { for (const l of X.cl.live.list) l.target = Infinity; if (UI.screen !== 'match') return X.refresh(); return; }
    if (e === 'room' || e === 'state') { if (X.cl.live && !X.cl.live.done) return; X.refresh(); }
  };

  // ---------- screens outside a match ----------
  X.screen = () => {
    const R = X.cl.room, S = X.cl.S; if (!R) return '<div class="page"><div class="card mute">Connecting...</div></div>';
    if (R.stage === 'lobby') return lobbyHTML(R);
    if (!S) return '<div class="page"><div class="card mute">Loading the league...</div></div>';
    FM.S = S;
    if (S.user < 0 || !S.teams[S.user]) return lateHTML(R, S);
    if (S.phase === 'draft') return draftHTML(R, S);
    return null;
  };
  X.link = () => (location.protocol.startsWith('http') ? location.origin + location.pathname : SITE) + '?join=' + code;
  const people = R => R.members.map((m, i) => `<div class="mem"><i class="led ${m.online ? 'on' : ''}"></i><b class="sp">${esc(m.name)}${i === R.you ? ' <span class="mute">(you)</span>' : ''}</b>${m.host ? '<span class="pill acc">HOST</span>' : ''}${clubTag(R, m)}</div>`).join('');
  const clubTag = (R, m) => { if (m.tid == null) return '<span class="mute" style="font-size:13px">choosing a club</span>'; const t = R.stage === 'lobby' ? N.lobbyClubs(R.opts)[m.tid] : X.cl.S && X.cl.S.teams[m.tid]; return t ? `<span class="row" style="gap:6px;font-size:14px">${H.dot(t.c1)}${esc(t.name)}</span>` : ''; };
  const invite = () => `<div class="card" style="text-align:center"><div class="micro">Invite code</div><div class="code" style="margin:8px 0 10px">${code}</div><div class="row"><button class="btn sp" data-a="mpCopy">Copy invite link</button>${navigator.share ? '<button class="btn sp" data-a="mpShare">Share</button>' : ''}</div></div>`;
  function lobbyHTML(R) {
    const mine = R.members[R.you], o = R.opts, dis = mine.host ? '' : 'disabled';
    const seg = (k, label, opts) => `<div><div class="micro" style="margin-bottom:5px">${label}</div><div class="seg">${opts.map(([v, l]) => `<button class="${o[k] === v ? 'on' : ''}" data-a="mpOpt" data-k="${k}" data-v='${JSON.stringify(v)}' ${dis}>${l}</button>`).join('')}</div></div>`;
    const by = i => R.members.find(m => m.tid === i), car = o.mode === 'career', n = car ? 12 : Math.max(o.size, R.members.length), rounds = car ? 22 : (n + n % 2 - 1) * o.legs, clubs = N.lobbyClubs(o);
    return `<div class="page" style="padding-bottom:110px"><div class="sec"><h2>League lobby</h2><button class="btn sm" data-a="mpLeave">Leave</button></div>
     ${invite()}
     <div class="card"><div class="micro">Managers · ${R.members.length}/${N.MAX_HUMANS}</div>${people(R)}</div>
     <div class="card" style="display:flex;flex-direction:column;gap:12px">
      ${seg('mode', 'What to play', [['league', 'Quick league'], ['career', 'Shared career']])}
      <div class="mute" style="font-size:13px">${o.mode === 'career' ? 'One country with two divisions and 24 clubs, over as many seasons as you like: promotion, a cup, youth teams, scouts, contracts, loans, staff. You can stop after any matchday and go on another evening.' : 'One small division for an evening or two, with the simple transfer market.'}</div>
      ${o.mode === 'career' ? seg('fog', 'Hidden ratings', [[true, 'On'], [false, 'Off']]) : `${seg('size', 'Clubs in the league', [[4, '4'], [6, '6'], [8, '8'], [12, '12']])}
      ${seg('legs', 'Against each club', [[1, 'Once'], [2, 'Home and away']])}
      ${seg('equal', 'Squads', [[true, 'Equal strength'], [false, 'As in the career']])}
      ${seg('draft', 'Draft', [['off', 'No draft'], ['snake', 'Open pool'], ['sets', 'Sets']])}
      <div class="mute" style="font-size:13px">${{ off: 'Every club keeps its own squad.', snake: 'Squads start empty. You pick in turns from one big pool, under a spending cap, and again for three picks at mid-season.', sets: 'Like the open pool, but small sets of players are dealt one after another. Faster, with fewer names to compare.' }[o.draft]}</div>`}
      ${seg('transfers', 'Transfers', [[true, 'On'], [false, 'Off']])}
      ${seg('timer', 'Time to get ready, once somebody is', [[0, 'No limit'], [60, '1 min'], [120, '2 min'], [300, '5 min']])}
      <div class="mute" style="font-size:13px">${rounds} matchdays${car ? ' a season, plus the cup' : ''}, about ${rounds * 5} minutes at normal match speed${car || o.draft === 'off' ? '' : ', plus about ' + Math.max(5, Math.round(16 * R.members.length * 15 / 60)) + ' for the draft'}. Computer managers run the other clubs.${mine.host ? '' : ' Only the host can change these.'}</div></div>
     <div class="sec"><h2>Choose your club</h2></div><div class="club-pick">${clubs.map((t, i) => { const w = by(i); return `${car && i % 12 === 0 ? `<div class="micro" style="grid-column:1/-1;margin-top:8px">${FM.LEAGUES[t.lg].name}</div>` : ''}<button class="club-opt ${w && w === mine ? 'on' : ''}" data-a="mpClub" data-i="${i}" ${w && w !== mine ? 'disabled' : ''}>${H.kit(t.c1)}<div class="sp"><div class="nm">${esc(t.name)}</div><div class="sub">${w ? esc(w.name) : !car && (o.equal || o.draft !== 'off') ? 'Free' : 'Free · squad ' + t.q}</div></div></button>`; }).join('')}</div>
     <div class="sticky-cta">${mine.host ? `<button class="btn pri block" data-a="mpBegin" style="min-height:54px;font-size:18px">${R.members.length < 2 ? 'Start alone against computers' : car ? 'Start the career' : 'Start the league'}</button>` : '<div class="card mute" style="text-align:center">Waiting for the host to start.</div>'}</div></div>`;
  }
  // ---------- draft room ----------
  const DF = { grp: '', arm: 0 };
  X.draftSet = p => { Object.assign(DF, p); FM.render(true); };
  X.draftTap = id => { if (DF.arm === id) { DF.arm = 0; X.cl.send({ t: 'pick', id }); } else DF.arm = id; FM.render(true); };
  function draftHTML(R, S) {
    const d = S.draft, t = FM.draftTurn(S), T = S.teams[S.user], mine = t.tid === S.user, n = d.order.length, max = FM.draftMax(S, S.user);
    const who = tid => { const g = R.members.find(x => x.tid === tid); return g ? g.name : S.teams[tid].name; };
    const have = {}; T.squad.forEach(id => { const g = FM.GROUP[S.players[id].pos]; have[g] = (have[g] || 0) + 1; });
    const next = []; for (let i = d.n; i < Math.min(d.n + 7, n * d.rounds); i++) { const r = Math.floor(i / n), k = i % n; next.push(d.order[r % 2 ? n - 1 - k : k]); }
    const open = FM.draftOpen(S).map(id => S.players[id]).filter(p => !DF.grp || FM.GROUP[p.pos] === DF.grp).sort((a, b) => b.ovr - a.ovr || a.age - b.age);
    const key = p => (p.pos === 'GK' ? [['gk', 'GK'], ['phy', 'PHY']] : [['pac', 'PAC'], ['sho', 'SHO'], ['pas', 'PAS'], ['dri', 'DRI'], ['def', 'DEF'], ['phy', 'PHY']]).sort((x, y) => p[y[0]] - p[x[0]]).slice(0, 3).map(([k, l]) => l + ' ' + p[k]).join(' · ');
    return `<div class="page"><div class="sec"><h2>${d.first ? 'Draft' : 'Mid-season draft'}</h2><button class="btn sm" data-a="mpLeave">Leave</button></div>
     <section class="card ${mine ? 'turn' : ''}"><div class="row"><div class="sp"><div class="micro">Round ${t.round + 1} of ${d.rounds}${d.mode === 'sets' ? ' · set ' + (t.set + 1) + ' of ' + d.sets.length : ''}</div><div style="font-family:var(--disp);font-weight:900;font-size:28px;line-height:1.1;text-transform:uppercase">${mine ? 'Your pick' : esc(who(t.tid)) + ' to pick'}</div></div><b class="num acc" id="mpleft" style="font-family:var(--disp);font-size:30px">${left(R)}</b></div>
      <div class="chips" style="margin-top:10px" aria-label="Next picks">${next.map((tid, i) => `<span class="pill ${tid === S.user ? 'acc' : ''}">${i ? '' : '▸ '}${esc(who(tid))}</span>`).join('')}</div></section>
     <section class="card"><div class="grid2"><div><div class="micro">Budget left</div><b class="num" style="font-size:22px">${FM.fmtM(Math.max(0, d.cap - (d.spent[S.user] || 0)))}</b></div><div><div class="micro">Most for one pick</div><b class="num" style="font-size:22px">${FM.fmtM(Math.max(0, max))}</b></div></div>
      <div class="mute" style="font-size:13px;margin-top:8px">${d.first ? `${T.squad.length} of ${d.rounds} picked` : `${FM.draftLeft(S, S.user)} picks left`} · ${['GK', 'DEF', 'MID', 'FWD'].map(g => g + ' ' + (have[g] || 0)).join(' · ')}</div>
      ${T.squad.length ? `<button class="btn sm block" style="margin-top:8px" data-a="clubview" data-t="${S.user}">Show my squad</button>` : ''}</section>
     ${d.picks.length ? `<div class="card" style="padding:10px 14px;font-size:13.5px">${d.picks.slice(-3).reverse().map(([tid, pid]) => `<div>${H.dot(S.teams[tid].c1)} <b>${esc(who(tid))}</b> <span class="mute">took</span> ${esc(S.players[pid].name)} <span class="mute">${S.players[pid].pos} ${S.players[pid].ovr}</span></div>`).join('')}</div>` : ''}
     <div class="chips">${['', 'GK', 'DEF', 'MID', 'FWD'].map(g => `<button class="chip ${DF.grp === g ? 'on' : ''}" data-a="draftGrp" data-v="${g}">${g || 'All'}</button>`).join('')}</div>
     <div class="card flush plist">${open.slice(0, 60).map(p => { const no = mine && FM.draftCan(S, S.user, p.id), arm = DF.arm === p.id; return `<button class="pl ${no ? 'dim' : ''} ${arm ? 'sel' : ''}" data-a="draftTap" data-id="${p.id}" ${mine && !no ? '' : 'disabled'}><span class="n">${H.ovr(p.ovr)}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${H.posChip(p.pos)}<span>${p.age}y</span><span>POT ${p.pot}</span><span>${key(p)}</span></div></div><div class="rt">${arm && mine ? '<span class="btn pri sm">Pick him</span>' : `<b class="num">${FM.fmtM(FM.draftCost(p))}</b>`}</div></button>`; }).join('') || '<div class="mute" style="padding:14px">Nobody left here.</div>'}</div></div>`;
  }
  const lateHTML = (R, S) => `<div class="page"><div class="sec"><h2>Take over a club</h2><button class="btn sm" data-a="mpLeave">Leave</button></div><div class="card mute">The league is on matchday ${S.round + 1}. Pick a club that has no human manager yet.</div>
     <div class="club-pick">${(S.leagues ? S.leagues.flatMap(l => FM.table(S, l.id)) : FM.table(S)).map(r => { const t = S.teams[r.id], h = FM.isHuman(S, t.id); return `<button class="club-opt" data-a="mpClub" data-i="${t.id}" ${h ? 'disabled' : ''}>${H.kit(t.c1)}<div class="sp"><div class="nm">${esc(t.name)}</div><div class="sub">${h ? 'Taken' : (S.leagues ? esc(S.leagues[t.lg].name) + ' · ' : '') + 'Place ' + r.pos + ' · ' + r.pts + ' pts'}</div></div></button>`; }).join('')}</div></div>`;
  X.readyButton = cls => {
    const R = X.cl.room, m = R.members[R.you], big = cls === 'sp';
    if (R.stage === 'live') return `<button class="btn pri ${big ? 'block' : 'sm'}" data-a="mpWatch" ${big ? 'style="min-height:52px;font-size:17px"' : ''}>Back to the match</button>`;
    return `<button class="btn ${m.ready ? '' : 'pri'} ${big ? 'block' : 'sm'}" data-a="mpReady" ${big ? 'style="min-height:52px;font-size:17px"' : ''}>${m.ready ? (big ? 'Ready. Tap to take it back' : 'Ready') : (big ? 'I am ready' : 'Ready?')}</button>`;
  };
  X.friendsCard = () => {
    const R = X.cl.room, S = X.cl.S, on = R.members.filter(m => m.online && m.tid != null), k = on.filter(m => m.ready).length;
    return `<section class="card"><div class="row"><span class="micro sp">Friends · code <b class="acc" style="user-select:all">${code}</b></span><span class="micro" id="mpleft">${left(R)}</span></div>
      ${R.members.map((m, i) => `<div class="mem"><i class="led ${m.online ? 'on' : ''}"></i><b>${esc(m.name)}</b><span class="mute sp" style="font-size:13px">${m.tid != null && S.teams[m.tid] ? esc(S.teams[m.tid].name) : ''}</span>${!m.online ? '<span class="pill">AWAY</span>' : m.ready ? '<span class="pill good">READY</span>' : '<span class="pill">NOT READY</span>'}</div>`).join('')}
      <div class="row" style="margin-top:8px"><span class="mute sp" style="font-size:13px">${k} of ${on.length} ready. The matchday starts when everyone is.</span>${isHost && k < on.length ? '<button class="btn sm" data-a="mpForce">Start now</button>' : ''}<button class="btn sm" data-a="mpCopy">Invite</button></div></section>`;
  };
  const left = R => { if (!R.left) return ''; const s = Math.max(0, Math.ceil((X.cl.leftAt - Date.now()) / 1000)); if (X.cl.S && X.cl.S.phase === 'draft') return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); return 'Starts in ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const everyHalfSecond = () => { const el = $('#mpleft'); if (el && X.cl.room) el.textContent = left(X.cl.room); if (UI.screen === 'match') X.overlay(); };
  X.seasonButton = n => `<div class="sticky-cta">${isHost ? `<button class="btn pri block" data-a="mpSeason" style="min-height:54px;font-size:18px">Start season ${n}</button>` : '<div class="card mute" style="text-align:center;margin-bottom:8px">Waiting for the host to start the next season.</div>'}<button class="btn block" data-a="mpLeave" style="margin-top:8px">Leave the league</button></div>`;

  // ---------- match night ----------
  X.mineAt = () => { const L = X.cl.live, u = X.cl.S ? X.cl.S.user : -1; return Math.max(0, L.list.findIndex(l => l.h === u || l.a === u)); };
  X.watch = (i, fresh) => {
    const L = X.cl.live, l = L && L.list[i], S = X.cl.S; if (!l || !S) return; FM.S = S; X.view = i;
    const mine = l.h === S.user || l.a === S.user, old = UI.m;
    UI.m = { mp: true, mine, l, prep: { hT: S.teams[l.h], aT: S.teams[l.a], round: L.round, userSide: l.a === S.user ? 1 : 0 }, match: l.m, speed: L.speed, paused: L.paused, acc: 0, hold: 0, evIdx: l.m.events.length, tab: old && old.mp && !fresh ? old.tab : 'feed', started: true, over: false, sel: null, feed: l.m.events.slice(), hudT: 0, clk: '', geom: null };
    l.m.alerts.length = 0; UI.sheet = null; UI.screen = 'match'; FM.render();
  };
  X.sync = () => { const M = UI.m, L = X.cl.live; if (UI.screen !== 'match' || !M || !M.mp) return; if (M.speed !== L.speed || M.paused !== L.paused) { M.speed = L.speed; M.paused = L.paused; T.syncCtl(); } };
  X.pause = () => X.cl.send({ t: 'pause', on: !X.cl.live.paused });
  X.speed = s => { if (isHost) X.cl.send({ t: 'speed', s }); else FM.toast('The host sets the match speed.'); };
  X.order = (op, a) => X.cl.send({ t: 'cmd', op, a });
  X.matchBar = () => {
    const el = $('#mpbar'), L = X.cl.live, S = X.cl.S; if (!el || !L) return;
    const h = L.list.map((l, i) => `<button class="${i === X.view ? 'on' : ''}" data-a="mpView" data-i="${i}">${l.h === S.user || l.a === S.user ? '<i>●</i> ' : ''}${esc(S.teams[l.h].short)} ${l.m.teams[0].score}-${l.m.teams[1].score} ${esc(S.teams[l.a].short)}</button>`).join('');
    if (h !== X.barHTML || !el.innerHTML) { X.barHTML = h; el.innerHTML = h; }
  };
  // Follows the host: a little faster when behind, much faster when far behind (after a break or a late join).
  X.frame = (M, dt) => {
    const L = X.cl.live, rate = N.SPEEDS[L.speed] / FM.PITCH.DT;
    L.list.forEach((l, i) => {
      const gap = (L.done ? 1e9 : l.target) - l.m.tick, shown = i === X.view;
      if (gap <= 0) { if (shown) M.acc = Math.min(M.acc, 1); l.advance(0); return; }
      const jump = gap > rate * 3 || D.hidden;
      l.acc = (l.acc || 0) + dt * rate * (jump ? 25 : gap > rate * 0.5 ? 1.5 : gap < rate * 0.08 ? 0.7 : 1);
      const n = Math.min(Math.floor(l.acc), jump ? 3000 : 400); l.acc = l.acc - Math.floor(l.acc); if (n) l.advance(n);
      if (shown) M.acc = l.acc;
    });
    const m = M.match; T.handleEvents(M); X.matchBar();
    T.drawNow(m.state === 'play' && !L.paused ? Math.min(1, M.acc) : 1);
    const cs = m.clockStr() + "'"; if (cs !== M.clk) { M.clk = cs; const el = $('#clk'); if (el) el.textContent = cs; }
    M.hudT += dt; if (M.hudT > 0.5) { M.hudT = 0; if (M.tab !== 'feed') T.renderPanel(); T.updateInfo(); }
    if (M.l.applied !== M.applied) { M.applied = M.l.applied; // an order has just taken effect on this screen
      if (UI.sheet && UI.sheet.type === 'manage') FM.renderSheet(); T.renderPanel(); }
    const key = X.stateKey(); if (key !== X.boxKey) X.overlay();
  };
  X.stateKey = () => { const L = X.cl.live; return [X.view, UI.m.match.state, !!L.done, L.list.every(l => l.m.state === 'ended'), L.paused].join(); };
  X.overlay = force => {
    const L = X.cl.live, M = UI.m; if (!L || !M || !M.mp || !$('#boxes')) return;
    const m = M.match, st = m.state, sc = `${esc(m.teams[0].short)} ${m.teams[0].score} - ${m.teams[1].score} ${esc(m.teams[1].short)}`; let h = '';
    if (st === 'ended') h = `<div class="micro">Full-time</div><h2>${sc}</h2>${m.pens ? `<div class="acc" style="font-weight:800">${esc(m.teams[m.pens[0] > m.pens[1] ? 0 : 1].name)} win ${Math.max(...m.pens)}-${Math.min(...m.pens)} on penalties</div>` : ''}` + (L.done && L.list.every(l => l.m.state === 'ended') ? '<button class="btn pri" data-a="mpReport" style="min-height:52px;padding:0 28px;font-size:18px">Match report</button>' : '<div class="mute" style="font-size:14px">The other matches are still going. Watch them from the bar at the top.</div>');
    else if (L.paused) h = '<div class="micro">Paused</div><div class="mute" style="font-size:14px">Any manager can resume. It goes on by itself after a minute.</div>' + (M.mine ? '<div class="row" style="justify-content:center"><button class="btn" data-a="manage">Manage team</button><button class="btn pri" data-a="mpause">Resume</button></div>' : '');
    else if (st === 'halftime') { const s = L.ht && L.ht[X.view] ? Math.max(0, Math.ceil((L.ht[X.view] - (Date.now() - L.htAt)) / 1000)) : 0;
      h = `<div class="micro">Half-time${s ? ' · ' + s + ' s' : ''}</div><h2>${sc}</h2>` + (M.mine ? `<div class="row" style="flex-wrap:wrap;justify-content:center"><button class="btn" data-a="manage">Manage team</button><button class="btn pri" data-a="mpGo" ${M.went ? 'disabled' : ''}>${M.went ? 'Waiting for the other bench' : 'Ready for the second half'}</button></div>` : ''); }
    if (st === 'play') M.went = false;
    const key = X.stateKey(); if (!force && h === X.boxHTML && key === X.boxKey) return;
    X.boxHTML = h; X.boxKey = key; T.box(h);
  };
  X.report = body => {
    const L = X.cl.live, l = L.list[X.view], S = X.cl.S, data = S.reports[l.key];
    return `<div class="page" style="padding-bottom:110px"><div class="sec"><h2>Full-time</h2><span class="micro">${esc(l.day || '')}</span></div>${L.desync ? '<div class="alert">Your view of a match drifted from the host. The host\'s results count.</div>' : ''}${data ? body(data) : '<div class="card mute">Report not available.</div>'}<div class="sticky-cta"><button class="btn pri block" data-a="reportContinue" style="min-height:54px;font-size:18px">Continue</button></div></div>`;
  };
  X.toHub = () => { UI.m = null; UI.sheet = null; UI.tab = 'home'; UI.lgRound = null; UI.screen = 'hub'; X.route(); FM.render(); };
  return X;
}

// ---------- menu ----------
FM.mpMenuHTML = () => {
  const saved = store.get(HOST_KEY), v = me(), b = menu.busy ? 'disabled' : '';
  return `<div class="page"><div class="sec"><h2>Play with friends</h2><button class="btn sm" data-a="mpBack">Back</button></div>
   <div class="card mute" style="font-size:14px">One of you hosts a league and sends the code to the others, up to ${N.MAX_HUMANS} managers. Everybody plays in the browser, on any computer or phone. The host has to keep the game open while you play. Your career stays as it is.</div>
   ${menu.err ? `<div class="alert bad" role="alert">${esc(menu.err)}</div>` : ''}
   <div class="card"><div class="micro" style="margin-bottom:6px">Your name</div><input id="mpname" class="input" maxlength="24" placeholder="Manager name" value="${esc(v.name)}" autocomplete="off"></div>
   <div class="card"><div class="micro" style="margin-bottom:6px">Join a league</div><div class="row"><input id="mpcode" class="input sp" maxlength="8" placeholder="CODE" value="${esc(menu.code)}" autocomplete="off" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.14em;font-weight:700"><button class="btn pri" data-a="mpJoin" ${b}>${menu.busy === 'join' ? 'Connecting...' : 'Join'}</button></div></div>
   <div class="card"><div class="micro" style="margin-bottom:6px">Host a league</div><button class="btn block" data-a="mpHost" ${b}>${menu.busy === 'host' ? 'Opening...' : 'Create a league'}</button>
   ${saved && saved.S ? `<button class="btn block" data-a="mpResume" style="margin-top:8px" ${b}>${menu.busy === 'resume' ? 'Opening...' : 'Reopen your league'}</button><div class="mute" style="font-size:12.5px;margin-top:6px">Season ${+saved.S.season}, matchday ${+saved.S.round + 1}. Same code as before (${esc(saved.code)}). Creating a new league replaces it.</div>` : ''}</div></div>`;
};
const go = async (what, fn) => {
  if (menu.busy) return; const v = me(), el = $('#mpname'), nm = el ? el.value.trim() : v.name;
  if (!nm) { menu.err = 'Enter your name first.'; FM.render(true); return; }
  store.set(ME_KEY, { token: v.token, name: N.cleanName(nm) }); menu.busy = what; menu.err = ''; FM.render(true);
  try { await fn(); menu.busy = ''; } catch (e) {
    menu.busy = ''; menu.err = what === 'resume' && e && e.type === 'unavailable-id' ? 'The old code is still in use. Close other windows of the game, wait a minute and try again.' : e && e.own ? e.message : errText(e); FM.render(true);
  }
};
A.mpMenu = () => { menu.err = ''; UI.screen = 'mp'; FM.render(); };
A.mpBack = () => { menu.err = ''; UI.screen = 'title'; FM.render(); };
A.mpHost = () => go('host', () => openHost(null));
A.mpResume = () => go('resume', () => openHost(store.get(HOST_KEY)));
A.mpJoin = () => { const c = cleanCode($('#mpcode').value); menu.code = c; if (c.length !== CODE_LEN) { menu.err = 'The code has ' + CODE_LEN + ' letters and digits.'; FM.render(true); return; } go('join', () => openJoin(c)); };
let leaveAt = 0;
A.mpLeave = () => { const X = FM.mp; if (!X) return; if (Date.now() - leaveAt > 5000) { leaveAt = Date.now(); FM.toast(X.isHost ? 'This closes the league for everyone. You can reopen it later. Tap again to leave.' : 'Tap again to leave. You can come back with the same code.'); return; } leaveAt = 0; X.leave(); };
const say = o => FM.mp && FM.mp.cl.send(o);
A.mpClub = d => say({ t: 'club', i: +d.i });
A.draftGrp = d => FM.mp.draftSet({ grp: d.v });
A.draftTap = d => FM.mp.draftTap(+d.id);
A.mpOpt = d => say({ t: 'opts', o: { [d.k]: JSON.parse(d.v) } });
A.mpBegin = () => say({ t: 'begin' });
A.mpReady = () => { const X = FM.mp, m = X.cl.me; say({ t: 'ready', on: !m.ready }); };
A.mpForce = () => say({ t: 'force' });
A.mpSeason = () => say({ t: 'season' });
A.mpGo = () => { UI.m.went = true; say({ t: 'cmd', op: 'go' }); FM.mp.overlay(); };
A.mpView = d => FM.mp.watch(+d.i);
A.mpWatch = () => FM.mp.cl.live && !FM.mp.cl.live.done && FM.mp.watch(FM.mp.view);
A.mpReport = () => { UI.screen = 'report'; UI.sheet = null; FM.render(); };
A.mpCopy = () => { const l = FM.mp.link(); (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(() => FM.toast('Invite link copied.')).catch(() => FM.toast('Send this code: ' + FM.mp.code)); };
A.mpShare = () => navigator.share({ title: 'Touchline', text: 'Join my Touchline league. Code: ' + FM.mp.code, url: FM.mp.link() }).catch(() => {});
D.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'mpcode') A.mpJoin(); });
D.addEventListener('visibilitychange', () => { if (!D.hidden && FM.mp) FM.mp.keepAwake(true); });
window.addEventListener('beforeunload', e => { if (FM.mp && FM.mp.isHost && FM.mp.cl.room && FM.mp.cl.room.members.length > 1) e.preventDefault(); });
})(window);
