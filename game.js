(function (G) {
'use strict';
const FM = G.FM;
const { clamp, rnd, rint, pick, randn, FORMATIONS, compat, calcOvr, calcValue, calcWage, POS_ORDER } = FM;
const ROUNDS = 22;
FM.ROUNDS = ROUNDS;
const roundsOf = S => (S.fixtures && S.fixtures.length) || ROUNDS;
FM.rounds = roundsOf;

// ---------- managers ----------
// A career has one human (S.user). A league with friends has S.mgrs: one entry per human club, each with its own board,
// ledger, inbox and news. The fields below always describe S.user; asManager swaps another manager in while fn runs.
const MGR = ['manager', 'board', 'cashHist', 'ledger', 'inbox', 'history', 'news', 'seasonSummary', 'deals', 'plan', 'planDone', 'mrep', 'mstat', 'moves', 'staffPool', 'jobs', 'know', 'scouts', 'scoutPool', 'reps', 'short'];
const mgrOf = (S, tid) => S.mgrs && S.mgrs.find(m => m.tid === tid);
const isHuman = (S, tid) => S.mgrs ? !!mgrOf(S, tid) : tid === S.user;
const humansOf = S => S.mgrs ? S.mgrs.map(m => m.tid) : [S.user];
FM.isHuman = isHuman; FM.humansOf = humansOf;
FM.commitManager = S => { const m = mgrOf(S, S.user); if (m) for (const k of MGR) m[k] = S[k]; };
function swapManager(S, tid) { if (S.user === tid) return; const m = mgrOf(S, tid); if (!m) throw new Error('no manager ' + tid); FM.commitManager(S); for (const k of MGR) S[k] = m[k]; S.user = tid; }
FM.asManager = function (S, tid, fn) { const old = S.user; swapManager(S, tid); try { return fn(); } finally { swapManager(S, old); } };
const eachManager = (S, fn) => humansOf(S).forEach(tid => FM.asManager(S, tid, () => fn(S.teams[tid])));
FM.addManager = function (S, tid, name) {
  S.mgrs.push({ tid, manager: name, board: 60, cashHist: [], ledger: [], inbox: [], history: [], news: [], seasonSummary: null });
  FM.asManager(S, tid, () => { FM.fixLineup(S, S.teams[tid]); if (S.leagues) { FM.startScouting(S, S.fog); if (S.deep) FM.setupClub(S); } addNews(S, 'Welcome to ' + S.teams[tid].name + '. The board expects ' + expectation(S, tid).toLowerCase() + '.'); });
};

const NUM_PREF = { GK: [1, 13, 25], CB: [4, 5, 15, 6, 24], LB: [3, 14, 23], RB: [2, 12, 22], DM: [6, 16, 18, 24], CM: [8, 10, 17, 20], AM: [10, 21, 8], LW: [11, 19, 7], RW: [7, 20, 17], ST: [9, 22, 18, 23] };
const SQUAD_PLAN = [['GK', 2], ['CB', 4], ['LB', 2], ['RB', 2], ['DM', 2], ['CM', 3], ['AM', 2], ['LW', 1], ['RW', 1], ['ST', 3]];
const MIN_PLAN = { GK: 2, CB: 3, LB: 1, RB: 1, DM: 1, CM: 2, AM: 1, LW: 1, RW: 1, ST: 2 };

// ---------- players ----------
// nat: the country a name comes from (careers with a world only)
function uniqueName(S, nat) {
  const first = nat != null ? FM.NATIONS[nat].first : FM.FIRST, last = nat != null ? FM.NATIONS[nat].last : FM.LAST;
  for (let i = 0; i < 50; i++) {
    const n = pick(first) + ' ' + pick(last);
    if (!S._names) { S._names = new Set(Object.values(S.players).map(p => p.name)); }
    if (!S._names.has(n)) { S._names.add(n); return n; }
  }
  return pick(first) + ' ' + pick(last);
}

function makePlayer(S, pos, q, age, potBoost, name, nat) {
  if (S.leagues) nat = nat != null && FM.random() < 0.8 ? nat : rint(0, FM.NATIONS.length - 1); else nat = null;
  const id = S.nextPid++;
  age = age || clamp(Math.round(randn() * 4 + 25.5), 17, 37);
  if (name && !S._names) S._names = new Set(Object.values(S.players).map(p => p.name));
  if (name) S._names.add(name);
  const p = { id, name: name || uniqueName(S, nat), age, pos, fit: 100, form: 6.5, formHist: [], inj: 0, susp: 0, ycAcc: 0, tid: -1, num: 0, listed: false, askMult: rnd(1, 1.12), stats: { apps: 0, goals: 0, assists: 0, rsum: 0, mins: 0, yc: 0, rc: 0 } };
  const pr = FM.PROFILE[pos];
  for (const k of ['pac', 'sho', 'pas', 'dri', 'def', 'phy', 'gk']) p[k] = clamp(Math.round(q + pr[k] + randn() * 4), 20, 96);
  for (let i = 0; i < 2; i++) {
    const d = q - calcOvr(p, pos);
    const keys = pos === 'GK' ? ['gk', 'phy'] : ['pac', 'sho', 'pas', 'dri', 'def', 'phy'];
    for (const k of keys) p[k] = clamp(Math.round(p[k] + d), 20, 96);
  }
  p.ovr = calcOvr(p, pos);
  p.pot = age <= 23 ? p.ovr + Math.round((Math.max(2, 14 - (age - 17) * 2) + (potBoost || 0)) * FM.math.pow(FM.random(), 1.8)) /* big talents are rare */ : p.ovr;
  p.value = calcValue(p); p.wage = calcWage(p); if (nat != null) p.nat = nat;
  return FM.initPerson(p);
}
FM.makePlayer = makePlayer;

function refreshPlayer(p) {
  p.ovr = calcOvr(p, p.pos); p.value = calcValue(p); if (p.ce == null) p.wage = calcWage(p); // a contract fixes the wage
}

function assignNum(S, team, p) {
  const used = new Set(team.squad.map(id => S.players[id].num));
  for (const n of NUM_PREF[p.pos]) if (!used.has(n)) { p.num = n; return; }
  let n = 26; while (used.has(n)) n++;
  p.num = n;
}

// stays: he keeps his contract (loans)
function addToTeam(S, team, p, stays) {
  if (S.deep && !stays) { p.tid = team.id; FM.joined(S, team, p); }
  p.tid = team.id; p.listed = false;
  if (!team.squad.includes(p.id)) team.squad.push(p.id);
  assignNum(S, team, p);
}

function removeFromTeam(S, team, p) {
  team.squad = team.squad.filter(id => id !== p.id);
  team.lineup = team.lineup.map(id => id === p.id ? null : id);
  team.listed = (team.listed || []).filter(id => id !== p.id);
  p.listed = false;
}

// ---------- world ----------
const ECON_SHIFT = 17;
function setEcon(S) { FM.econShift = S.realPlayers ? ECON_SHIFT : 0; if (S.realPlayers && S.econ !== 2) { for (const p of Object.values(S.players)) { p.value = calcValue(p); if (p.ce == null) p.wage = calcWage(p); delete p.paid; } S.econ = 2; } }
// opts: usePool; for leagues with friends also seed, clubs (indexes into FM.TEAMS), legs (1 or 2), equal (same strength for all)
FM.makeWorld = function (userTid, manager, opts) {
  const country = !!(opts && opts.country), world = country || !!(opts && opts.world), pool = opts && opts.usePool && FM.pool ? world ? worldPool(country) : FM.poolDraft(FM.TEAMS, SQUAD_PLAN) : null;
  FM.econShift = pool ? ECON_SHIFT : 0;
  const seed = opts && opts.seed != null ? opts.seed | 0 : FM.newSeed();
  const S = { v: 2, seed, rng: seed, sky: FM.hash(seed, 'sky'), season: 1, round: 0, phase: 'season', user: userTid, manager: manager || 'Manager', nextPid: 1, nextBid: 1, players: {}, teams: [], fixtures: [], reports: {}, news: [], inbox: [], board: 60, cashHist: [], ledger: [], history: [], lastRound: [], seasonSummary: null, realPlayers: !!pool, econ: pool ? 2 : undefined };
  if (world) S.leagues = FM.LEAGUES.slice(0, country ? 2 : 8).map(l => Object.assign({}, l)); else S.single = true; // single: stays one league for good
  return FM.withRng(S, () => fillWorld(S, userTid, pool, opts || {}));
};
// Real players go to the four first divisions first, what is left to the second divisions.
function worldPool(country) {
  const all = country ? FM.worldClubs().filter(c => c.lg < 2) : FM.worldClubs(), slots = {}; let left = null;
  for (const tier of [1, 2]) {
    const idx = all.map((_, i) => i).filter(i => FM.LEAGUES[all[i].lg].tier === tier), d = FM.poolDraft(idx.map(i => all[i]), SQUAD_PLAN, left);
    for (const k in d.slots) { const [i, ...rest] = k.split(':'); slots[idx[i] + ':' + rest.join(':')] = d.slots[k]; } left = d.leftover;
  }
  return { slots, leftover: left };
}
function addClub(S, d, i, pool) {
  const T = { id: i, name: d.name, short: d.short, c1: d.c1, c2: d.c2, rep: d.rep, q: d.q, cash: Math.round((6 + d.rep * 2.2) * 10) / 10,
    formation: pick(['4-4-2', '4-3-3', '4-2-3-1', '4-4-2', '4-3-3']), tactics: { mentality: 0, tempo: 0, press: 1, width: 0 },
    squad: [], lineup: [], listed: [], training: 'balanced', intensity: 'normal', coach: 1, academy: 0, style: { press: pick([0, 1, 1, 2]), tempo: pick([-1, 0, 0, 1]), width: pick([-1, 0, 0, 1]) } };
  if (S.leagues) { T.lg = d.lg; T.academy = Math.min(3, Math.floor(d.rep / 4)); }
  S.teams.push(T); const nat = S.leagues ? S.leagues[d.lg].nat : null, up = S.realPlayers && S.leagues ? 10 : 0; // invented players next to real ones, whose ratings are higher
  for (const [pos, n] of SQUAD_PLAN) for (let k = 0; k < n; k++) {
    const real = pool && pool.slots[i + ':' + pos + ':' + k];
    const q = up + (k === 0 ? d.q + rnd(0, 5) : d.q - 5 + randn() * 3.5);
    const p = real ? makePlayer(S, pos, real.q, real.age, 0, real.name) : makePlayer(S, pos, clamp(Math.round(q), 38, 90), null, 0, null, nat);
    if (real) { if (real.age <= 23) p.pot = p.ovr + Math.max(0, real.pot); p.value = calcValue(p); p.wage = calcWage(p); delete p.nat; }
    S.players[p.id] = p; addToTeam(S, T, p);
  }
}
function fillWorld(S, userTid, pool, opts) {
  const clubs = S.leagues ? FM.worldClubs().filter(c => c.lg < S.leagues.length) : (opts.clubs || FM.TEAMS.map((_, i) => i)).map(i => opts.equal ? Object.assign({}, FM.TEAMS[i], { rep: 6, q: 68 }) : FM.TEAMS[i]);
  if (opts.legs === 1) S.legs = 1;
  clubs.forEach((d, i) => addClub(S, d, i, pool));
  // free agents
  for (let i = 0; i < (S.leagues ? S.teams.length + 14 : 34); i++) {
    const pos = pick(POS_ORDER);
    const j = pool ? pool.leftover.findIndex(x => x.pos === pos && x.ovr <= 68) : -1, real = j >= 0 ? pool.leftover.splice(j, 1)[0] : null;
    const p = real ? makePlayer(S, pos, real.ovr, real.age, 0, real.name) : makePlayer(S, pos, rint(42, 63)); S.players[p.id] = p;
  }
  for (let i = 0; i < (S.leagues ? 2 + S.teams.length / 8 : 6); i++) {
    const pos = pick(['CM', 'AM', 'LW', 'RW', 'ST', 'CB', 'LB', 'RB', 'DM']);
    const p = makePlayer(S, pos, rint(46, 56), rint(17, 19), 12); p.pot = Math.max(p.pot, rint(70, 82)); p.value = calcValue(p); p.wage = calcWage(p); S.players[p.id] = p;
  }
  S.teams.forEach(T => { T.lineup = FM.autoPick(S, T, T.formation).ids; });
  if (S.leagues) { S.fixtures = FM.worldFixtures(S); FM.makeCups(S); FM.startScouting(S, opts.fog !== false); } else S.fixtures = makeFixtures(S.teams.length, S.legs);
  setExpectations(S); if (!opts.country) FM.deepen(S); // friends first take their seats
  addNews(S, 'Welcome to ' + S.teams[userTid].name + '. The board expects ' + expectation(S, userTid).toLowerCase() + '.');
  return S;
}
// A career from before there was a world: its league becomes the first division of Avalon and the rest of the world appears around it.
FM.expandWorld = function (S) {
  if (S.leagues || S.mgrs || S.single || S.teams.length !== FM.TEAMS.length) return false;
  S.leagues = FM.LEAGUES.map(l => Object.assign({}, l)); S.teams.forEach(T => { T.lg = 0; });
  FM.worldClubs().forEach((d, i) => { if (i >= 12) { addClub(S, d, i, null); const T = S.teams[i]; T.lineup = FM.autoPick(S, T, T.formation).ids; } });
  FM.startScouting(S, true);
  addNews(S, 'The world has opened up: four countries, eight leagues, cups, a youth team, scouts, contracts and staff. Two clubs go down every season.', 'good');
  return true;
};
FM.newGame = function (userTid, manager, opts) { FM.S = FM.makeWorld(userTid, manager, opts); return FM.S; };

function makeFixtures(n, legs) {
  const ids = [...Array(n).keys()]; for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(FM.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const ms = [];
    for (let i = 0; i < n / 2; i++) {
      let a = ids[i], b = ids[n - 1 - i];
      if (i === 0 ? r % 2 === 1 : i % 2 === 1) { const t = a; a = b; b = t; }
      ms.push({ h: a, a: b, done: false, hg: 0, ag: 0, sc: [] });
    }
    rounds.push(ms);
    ids.splice(1, 0, ids.pop());
  }
  if (legs === 1) return rounds;
  const second = rounds.map(ms => ms.map(m => ({ h: m.a, a: m.h, done: false, hg: 0, ag: 0, sc: [] })));
  return rounds.concat(second);
}

// Squad strength: average of the 14 best players. Used for the board's expectations and match-by-match judgement.
FM.teamStr = (S, T) => { const a = T.squad.map(id => S.players[id].ovr).sort((x, y) => y - x).slice(0, 14); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; };
const lgOf = (S, tid) => S.leagues ? S.teams[tid].lg : null;
const liveRank = (S, tid) => FM.clubsIn(S, lgOf(S, tid)).map(t => ({ id: t.id, s: FM.teamStr(S, t) })).sort((a, b) => b.s - a.s).findIndex(x => x.id === tid) + 1;
// expectations are set at the start of a season and then held, so buying players mid-season does not move the target
function setExpectations(S) { S.expRank = {}; for (const t of S.teams) S.expRank[t.id] = liveRank(S, t.id); }
FM.setExpectations = setExpectations;
function expectation(S, tid) {
  const rank = Math.ceil(FM.expectedRank(S, tid) * 12 / FM.clubsIn(S, lgOf(S, tid)).length); // thresholds are written for a 12-club league
  if (S.leagues && S.leagues[S.teams[tid].lg].tier === 2) return rank <= 2 ? 'Promotion' : rank <= 5 ? 'Promotion race' : rank <= 9 ? 'Mid-table finish' : 'Steady the ship';
  if (S.leagues && rank > 8) return 'Avoid relegation';
  return rank <= 2 ? 'Title challenge' : rank <= 4 ? 'Top-four finish' : rank <= 8 ? 'Mid-table finish' : 'Avoid the bottom places';
}
FM.expectation = expectation;
FM.expectedRank = (S, tid) => (S.expRank && S.expRank[tid]) || liveRank(S, tid);

function addNews(S, text, type) {
  S.news.unshift({ r: S.round, season: S.season, text, type: type || 'info' });
  if (S.news.length > 40) S.news.length = 40;
}
FM.addNews = addNews;
const shout = (S, text, type) => eachManager(S, () => addNews(S, text, type)); // news every human should see

// ---------- squad helpers ----------
FM.avail = p => p.inj <= 0 && p.susp <= 0;
FM.squadOf = (S, T) => T.squad.map(id => S.players[id]);

function slotScore(p, role) {
  const base = p.pos === role ? p.ovr : calcOvr(p, role) * FM.fitPos(p, role);
  return base * FM.stateMul(p) * (0.85 + 0.15 * p.fit / 100) * (1 + (p.form - 6.5) * 0.012);
}
FM.slotScore = slotScore;

FM.autoPick = function (S, T, formKey, includeUnavail) {
  const slots = FORMATIONS[formKey];
  const pl = T.squad.map(id => S.players[id]).filter(p => includeUnavail || FM.avail(p));
  const cand = [];
  pl.forEach(p => slots.forEach((s, i) => cand.push([i, p, slotScore(p, s[0]) + (p.pos === s[0] ? 1.5 : 0)])));
  cand.sort((a, b) => b[2] - a[2]);
  const su = new Set(), pu = new Set(), ids = new Array(11).fill(null);
  let total = 0;
  for (const [i, p, sc] of cand) { if (su.has(i) || pu.has(p.id)) continue; su.add(i); pu.add(p.id); ids[i] = p.id; total += sc; }
  return { ids, score: total / 11 };
};

FM.teamRating = function (S, T) {
  const slots = FORMATIONS[T.formation]; let s = 0, n = 0;
  T.lineup.forEach((id, i) => { if (id != null) { const p = S.players[id]; s += slotScore(p, slots[i][0]); n++; } });
  return n ? s / n : 0;
};

FM.fixLineup = function (S, T) {
  const slots = FORMATIONS[T.formation];
  const used = new Set(T.lineup.filter(id => id != null && S.players[id] && T.squad.includes(id) && FM.avail(S.players[id])));
  let changed = 0;
  const lineup = T.lineup.map(id => (id != null && used.has(id)) ? id : null);
  lineup.forEach((id, i) => {
    if (id != null) return;
    let best = null, bs = -1;
    for (const pid of T.squad) { const p = S.players[pid]; if (used.has(pid) || !FM.avail(p)) continue; const s = slotScore(p, slots[i][0]); if (s > bs) { bs = s; best = p; } }
    if (!best) for (const pid of T.squad) { if (!used.has(pid)) { best = S.players[pid]; break; } }
    if (best) { lineup[i] = best.id; used.add(best.id); changed++; }
  });
  T.lineup = lineup;
  return changed;
};

FM.setFormation = function (S, T, key) {
  T.formation = key;
  // reassign current XI to new slots as well as possible
  const slots = FORMATIONS[key], cur = T.lineup.filter(id => id != null).map(id => S.players[id]);
  const cand = [];
  cur.forEach((p, j) => slots.forEach((s, i) => cand.push([i, j, slotScore(p, s[0])])));
  cand.sort((a, b) => b[2] - a[2]);
  const su = new Set(), pu = new Set(), ids = new Array(11).fill(null);
  for (const [i, j] of cand) { if (su.has(i) || pu.has(j)) continue; su.add(i); pu.add(j); ids[i] = cur[j].id; }
  T.lineup = ids;
  FM.fixLineup(S, T);
};

FM.benchOf = function (S, T, lineupIds) {
  const set = new Set(lineupIds);
  const rest = T.squad.map(id => S.players[id]).filter(p => !set.has(p.id) && FM.avail(p)).sort((a, b) => b.ovr - a.ovr);
  const gk = rest.find(p => p.pos === 'GK');
  const bench = [];
  if (gk) bench.push(gk);
  for (const p of rest) { if (bench.length >= 7) break; if (!bench.includes(p)) bench.push(p); }
  return bench;
};

// ---------- table ----------
// lg: which league, in a career with a world; the one you play in if left out
FM.table = function (S, lg) {
  if (S.leagues && lg == null) lg = lgOf(S, S.user);
  const rows = FM.clubsIn(S, lg).map(T => ({ id: T.id, name: T.name, short: T.short, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] })), at = {}; rows.forEach(r => { at[r.id] = r; });
  S.fixtures.forEach(ms => ms.forEach(m => {
    if (!m.done || !at[m.h]) return;
    const h = at[m.h], a = at[m.a];
    h.p++; a.p++; h.gf += m.hg; h.ga += m.ag; a.gf += m.ag; a.ga += m.hg;
    if (m.hg > m.ag) { h.w++; a.l++; h.pts += 3; h.form.push('W'); a.form.push('L'); }
    else if (m.hg < m.ag) { a.w++; h.l++; a.pts += 3; h.form.push('L'); a.form.push('W'); }
    else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('D'); a.form.push('D'); }
  }));
  rows.forEach(r => { r.gd = r.gf - r.ga; r.form = r.form.slice(-5); });
  rows.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.name.localeCompare(b.name));
  rows.forEach((r, i) => r.pos = i + 1);
  return rows;
};

FM.scorers = function (S, key, lg) {
  if (S.leagues && lg == null) lg = lgOf(S, S.user);
  const arr = Object.values(S.players).filter(p => p.tid >= 0 && p.stats[key] > 0 && (lg == null || S.teams[p.tid].lg === lg));
  arr.sort((a, b) => b.stats[key] - a.stats[key] || a.stats.apps - b.stats.apps);
  return arr.slice(0, 10);
};

FM.nextFixture = function (S) {
  if (S.round >= roundsOf(S)) return null;
  const cup = S.cups && FM.cupTie(S, S.user); if (cup) return cup;
  if (S.mgrs && S.cups && FM.cupsDue(S).length) return null; // friends still have a cup tie to play
  const ms = S.fixtures[S.round];
  const idx = ms.findIndex(m => m.h === S.user || m.a === S.user);
  return { round: S.round, idx, m: ms[idx] };
};

// ---------- tactics for AI ----------
function aiSetup(S, T, opp) {
  let best = null;
  const keys = [T.formation, pick(Object.keys(FORMATIONS)), pick(Object.keys(FORMATIONS))];
  for (const k of keys) { const r = FM.autoPick(S, T, k); if (!best || r.score > best.r.score) best = { k, r }; }
  T.formation = best.k; T.lineup = best.r.ids;
  const diff = FM.teamRating(S, T) - FM.teamRating(S, opp);
  T.tactics = { mentality: diff > 5 ? 1 : diff < -5 ? -1 : 0, tempo: T.style.tempo, press: T.style.press, width: T.style.width };
}

// ---------- user match ----------
FM.teamData = teamData;
function teamData(S, T, isUser) {
  const lineup = T.lineup.map(id => S.players[id]);
  const bench = FM.benchOf(S, T, T.lineup);
  const kit = { color: T.c1, name: T.name, short: T.short, formation: T.formation, tactics: T.tactics, lineup, bench, isUser };
  return kit;
}

function colorDist(a, b) {
  const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
FM.kitColors = function (S, hT, aT) {
  let ac = aT.c1;
  if (colorDist(hT.c1, ac) < 110) { ac = aT.c2; if (colorDist(hT.c1, ac) < 110) ac = colorDist(hT.c1, '#ffffff') > 120 ? '#ffffff' : '#111111'; }
  return [hT.c1, ac];
};

FM.matchSeed = (S, m, round) => FM.hash(S.seed, S.season, round, m.h, m.a, ...(m.cup ? [m.cup] : []));
FM.reportKey = (S, round, m) => S.season + ':' + (m.cup || '') + round + (S.mgrs ? ':' + m.h : '');
// Line-ups and match data for one fixture. `playing(tid)` says which clubs are run by a human in this match.
FM.prepareSides = function (S, m, round, playing) {
  const hT = S.teams[m.h], aT = S.teams[m.a];
  for (const T of [hT, aT]) if (isHuman(S, T.id)) {
    const fixed = FM.fixLineup(S, T);
    if (fixed) FM.asManager(S, T.id, () => addNews(S, `${fixed} unavailable player${fixed > 1 ? 's were' : ' was'} replaced in your XI.`, 'warn'));
  }
  if (!isHuman(S, hT.id)) aiSetup(S, hT, aT);
  if (!isHuman(S, aT.id)) aiSetup(S, aT, hT);
  const hd = teamData(S, hT, playing(hT.id)), ad = teamData(S, aT, playing(aT.id));
  const [hc, ac] = FM.kitColors(S, hT, aT);
  hd.color = hc; ad.color = ac; hd.weather = FM.skyOf(S, round, m); if (m.cup) hd.ko = true;
  return { hd, ad, seed: FM.matchSeed(S, m, round), hT, aT, round, fixture: m };
};
FM.prepareUserMatch = function (S) {
  const nf = FM.nextFixture(S), prep = FM.prepareSides(S, nf.m, nf.round, tid => tid === S.user);
  prep.match = new FM.Match(prep.hd, prep.ad, { seed: prep.seed });
  prep.idx = nf.idx; prep.userSide = nf.m.h === S.user ? 0 : 1;
  return prep;
};

// ---------- applying results ----------
function injuryLength() { const r = FM.random(); return r < 0.6 ? rint(1, 2) : r < 0.88 ? rint(3, 5) : r < 0.98 ? rint(6, 9) : rint(10, 16); }

// beating a stronger side earns a bonus, losing to a weaker one costs; a draw counts half either way
FM.oppAdj = (qDiff, mine, theirs) => { const d = clamp(qDiff / 40, -0.3, 0.3); return mine > theirs ? Math.max(0, d) : mine < theirs ? Math.min(0, d) : d * 0.5; };
function applyPlayerLine(S, p, line) {
  const st = p.stats;
  p.lm = (p.lm || 0) + line.mins;
  st.apps++; st.goals += line.goals; st.assists += line.assists; st.mins += line.mins; st.rsum += line.rating; st.yc += line.yc; if (line.red) st.rc++;
  p.formHist.push(line.rating); if (p.formHist.length > 5) p.formHist.shift();
  p.form = Math.round(p.formHist.reduce((a, b) => a + b, 0) / p.formHist.length * 10) / 10;
  p.fit = clamp(Math.round(Math.min(line.stam, p.fit) - 3 * line.mins / 90), 20, 100);
  if (line.injured) p.inj = Math.max(1, Math.round(injuryLength() * FM.healMul(S, p)));
  if (line.red) p.susp = Math.max(p.susp, FM.random() < 0.15 ? 2 : 1);
  if (line.yc) { p.ycAcc += line.yc; if (p.ycAcc >= 5) { p.ycAcc = 0; p.susp = Math.max(p.susp, 1); } }
}

FM.applyUserResult = function (S, prep, res) {
  const m = prep.fixture;
  m.done = true; m.hg = res.score[0]; m.ag = res.score[1];
  m.sc = res.goals.map(g => ({ pid: g.pid, aid: g.aid, min: g.clock, side: g.side }));
  m.rep = true;
  S.reports[FM.reportKey(S, prep.round, m)] = { score: res.score, pens: res.pens || undefined, day: m.cup ? FM.dayName(S, m) : undefined, weather: res.weather, events: res.events.filter(e => e.type !== 'tackle' && e.type !== 'ko'), stats: res.stats, players: res.players, h: prep.hT.id, a: prep.aT.id };
  const str = {}; for (const T of [prep.hT, prep.aT]) str[T.id] = FM.teamStr(S, T);
  for (const line of res.players) {
    const p = S.players[line.id]; if (!p) continue;
    // result against a stronger / weaker side counts for more / less
    const own = S.teams[p.tid], opp = S.teams[line.side === 0 ? prep.aT.id : prep.hT.id];
    const [mg, tg] = line.side === 0 ? [res.score[0], res.score[1]] : [res.score[1], res.score[0]];
    const adj = FM.oppAdj(str[opp.id] - str[own.id], mg, tg);
    line.rating = clamp(Math.round((line.rating + adj) * 10) / 10, 3, 10);
    applyPlayerLine(S, p, line);
  }
  // players who stayed on the bench are not touched
};

function quickRatings(S, T) {
  const slots = FORMATIONS[T.formation];
  let a = 0, aw = 0, d = 0, dw = 0;
  const AW = { ST: 1, LW: .9, RW: .9, AM: .85, CM: .55, DM: .3, LB: .35, RB: .35, CB: .12, GK: 0 };
  const DW = { CB: 1, LB: .8, RB: .8, DM: .8, CM: .45, AM: .2, LW: .12, RW: .12, ST: .08, GK: 1.4 };
  T.lineup.forEach((id, i) => {
    const p = S.players[id]; if (!p) return;
    const role = slots[i][0], e = slotScore(p, role);
    a += AW[role] * e; aw += AW[role]; d += DW[role] * e; dw += DW[role];
  });
  return { att: a / aw, def: d / dw };
}

function poisson(l) { let L = FM.math.exp(-l), k = 0, p = 1; do { k++; p *= FM.random(); } while (p > L); return k - 1; }

function pickWeighted(arr, wf) {
  let tot = 0; const ws = arr.map(x => { const w = Math.max(0.01, wf(x)); tot += w; return w; });
  let r = FM.random() * tot;
  for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; }
  return arr[arr.length - 1];
}

FM.quickSim = function (S, m) {
  const hT = S.teams[m.h], aT = S.teams[m.a];
  const rh = quickRatings(S, hT), ra = quickRatings(S, aT);
  const mh = hT.tactics.mentality, ma = aT.tactics.mentality;
  const K = 45, B = 1.3;
  let lh = B * FM.math.exp((rh.att - ra.def) / K) * 1.1 * (1 + 0.08 * mh - 0.05 * ma);
  let la = B * FM.math.exp((ra.att - rh.def) / K) * 0.92 * (1 + 0.08 * ma - 0.05 * mh);
  const hg = Math.min(8, poisson(lh)), ag = Math.min(8, poisson(la));
  m.done = true; m.hg = hg; m.ag = ag; m.sc = [];
  const sh = FM.teamStr(S, hT), sa = FM.teamStr(S, aT);
  const SW = { ST: 6, LW: 4, RW: 4, AM: 3.5, CM: 1.6, DM: .6, LB: .5, RB: .5, CB: .7, GK: 0 };
  const AWt = { AM: 4, LW: 4, RW: 4, CM: 3, ST: 2, DM: 1.2, LB: 2, RB: 2, CB: .4, GK: 0.05 };
  for (const [T, n, side] of [[hT, hg, 0], [aT, ag, 1]]) {
    const slots = FORMATIONS[T.formation];
    const xi = T.lineup.map((id, i) => ({ p: S.players[id], role: slots[i][0] })).filter(x => x.p);
    for (let g = 0; g < n; g++) {
      const sc = pickWeighted(xi, x => SW[x.role] * FM.math.pow(x.p.sho / 60, 2));
      let as = null;
      if (FM.random() < 0.7) as = pickWeighted(xi.filter(x => x !== sc), x => AWt[x.role] * FM.math.pow(x.p.pas / 60, 2));
      m.sc.push({ pid: sc.p.id, aid: as ? as.p.id : null, min: rint(1, 90) + '', side });
      sc.p.stats.goals++; if (as) as.p.stats.assists++;
    }
    for (const x of xi) {
      const p = x.p; p.stats.apps++; p.stats.mins += 90; p.lm = (p.lm || 0) + 90;
      // computer-played matches also give a rating, so form (and prices) move for every club's players
      const mine = n, theirs = side === 0 ? ag : hg, res = mine > theirs ? 0.3 : mine < theirs ? -0.25 : 0;
      const gl = m.sc.filter(z => z.side === side && z.pid === p.id).length, as = m.sc.filter(z => z.side === side && z.aid === p.id).length;
      const oq = side === 0 ? sa : sh, myq = side === 0 ? sh : sa;
      let rt = 6.0 + randn() * 0.45 + gl * 1.0 + as * 0.6 + res + FM.oppAdj(oq - myq, mine, theirs);
      if (x.role === 'GK') rt += theirs === 0 ? 0.6 : -0.25 * theirs;
      else if (x.role === 'CB' || x.role === 'LB' || x.role === 'RB') rt += theirs === 0 ? 0.5 : -0.12 * Math.min(theirs, 4);
      else if (x.role === 'DM') rt += theirs === 0 ? 0.25 : -0.05 * Math.min(theirs, 4);
      rt = clamp(Math.round(rt * 10) / 10, 3, 10);
      p.stats.rsum += rt; p.formHist.push(rt); if (p.formHist.length > 5) p.formHist.shift();
      p.form = Math.round(p.formHist.reduce((a, b) => a + b, 0) / p.formHist.length * 10) / 10;
      p.fit = clamp(Math.round(p.fit - rnd(20, 34) * (1.1 - p.phy / 200)), 20, 100);
      if (FM.random() < 0.006 * FM.injMul(p)) p.inj = injuryLength();
      if (FM.random() < 0.012) { p.stats.yc++; p.ycAcc++; if (p.ycAcc >= 5) { p.ycAcc = 0; p.susp = 1; } }
      if (FM.random() < 0.001) { p.susp = 1; p.stats.rc++; }
    }
  }
  if (S.leagues && !S.mgrs && !m.cup && S.teams[m.h].lg !== S.teams[S.user].lg) m.sc = []; // keeps saves small
  m.sc.sort((a, b) => parseInt(a.min) - parseInt(b.min));
};

// ---------- finances ----------
FM.income = function (S, T) {
  return { sponsor: Math.round((0.5 + 0.12 * T.rep) * 100) / 100, gate: T.seats != null && T.staff ? FM.gateOf(S, T) : Math.round((0.9 + 0.3 * T.rep) * 100) / 100 };
};
// For players on loan the borrower pays his share and the owner the rest.
FM.wageBill = (S, T) => Math.round((T.squad.reduce((s, id) => { const p = S.players[id]; return s + (p.loan ? p.wage * p.loan.share / 100 : p.wage); }, 0) + (T.out || []).reduce((s, id) => { const p = S.players[id]; return s + (p && p.loan && p.loan.from === T.id ? p.wage * (1 - p.loan.share / 100) : 0); }, 0)) * 1000) / 1000;

function ledger(S, label, amt) {
  S.ledger.unshift({ r: S.round, season: S.season, label, amt: Math.round(amt * 100) / 100 });
  if (S.ledger.length > 80) S.ledger.length = 80;
}

// ---------- matchday ----------
FM.finishMatchday = (S, prep, res) => FM.finishRound(S, [{ prep, res }]);
// played: the fixtures that ran in the match engine, one per human match. All others are simulated here.
FM.finishRound = function (S, played) {
  if (S.cups && FM.cupsDue(S).length) { FM.finishCupDay(S, played); FM.runCups(S); FM.save(); return; }
  const ms = S.fixtures[S.round], live = new Set(played.map(x => x.prep.fixture));
  // 1. AI line-ups are picked while this round's injuries/suspensions still count
  for (const m of ms) {
    if (live.has(m)) continue;
    aiSetup(S, S.teams[m.h], S.teams[m.a]); aiSetup(S, S.teams[m.a], S.teams[m.h]);
  }
  // 2. tick injuries/suspensions (before new ones are applied)
  for (const p of Object.values(S.players)) { if (p.inj > 0) p.inj--; if (p.susp > 0) p.susp--; }
  // 3. played results, then the other matches
  for (const x of played) FM.applyUserResult(S, x.prep, x.res);
  for (const m of ms) if (!live.has(m)) FM.quickSim(S, m);
  S.lastRound = ms.filter(m => !S.leagues || S.mgrs || S.teams[m.h].lg === S.teams[S.user].lg).map(m => ({ h: m.h, a: m.a, hg: m.hg, ag: m.ag }));
  // 4. recovery
  const boost = {};
  for (const tid of humansOf(S)) { const T = S.teams[tid]; boost[tid] = (T.training === 'fitness' ? 6 : 0) + (INTENSITY[T.intensity || 'normal'] || INTENSITY.normal).fit + (T.staff ? 1.3 * FM.staffSkill(T, 'physio') : 0); }
  for (const p of Object.values(S.players)) p.fit = Math.min(100, Math.round(p.fit + 24 + 0.2 * (100 - p.fit) + (boost[p.tid] || 0)));
  // 5-8. money, training, board and news of every human club
  eachManager(S, user => { const x = played.find(x => x.prep.fixture.h === user.id || x.prep.fixture.a === user.id); if (x) managerWeek(S, user, x.prep.fixture, x.res); });
  const won = {}; for (const m of ms) { won[m.h] = Math.sign(m.hg - m.ag); won[m.a] = -won[m.h]; }
  FM.peopleWeek(S, won);
  // 9. computer clubs run the same books as you: sponsors, home gate, wages
  for (const m of ms) for (const tid of [m.h, m.a]) {
    if (isHuman(S, tid)) continue; const t = S.teams[tid], inc = FM.income(S, t);
    t.cash = Math.round((t.cash + inc.sponsor + (m.h === tid ? inc.gate : 0) - FM.wageBill(S, t)) * 100) / 100;
  }
  // 9b. winter transfer window at the halfway point
  if (S.deep) { const w = FM.windowOf(S); if (w.open && S.round) aiTransfers(S, 1, w.left === 1 ? 0.55 : 0.8); } // a few every matchday of a window, more on deadline day
  else if (S.round === Math.floor(roundsOf(S) / 2) - 1) aiTransfers(S, 1);
  // 10. bids
  if (!S.noTransfers) eachManager(S, () => genBids(S));
  if (S.deep) eachManager(S, () => FM.dealsWeek(S));
  if (S.scouts) eachManager(S, () => FM.scoutWeek(S, played.filter(x => x.prep.fixture.h === S.user || x.prep.fixture.a === S.user)));
  S.round++;
  if (S.leagues) { if (S.round === FM.INTAKE) FM.youthDay(S); if (S.round >= roundsOf(S)) FM.closeWorldSeason(S); else FM.runCups(S); }
  if (S.draftMode && FM.startDraft && S.round === Math.ceil(roundsOf(S) / 2) && S.round < roundsOf(S)) FM.startDraft(S, S.draftMode, false);
  if (S.round >= roundsOf(S)) eachManager(S, () => endSeasonSummary(S));
  else if (!S.mgrs && S.board <= 0 && S.round >= 6) S.phase = 'sacked';
  else eachManager(S, () => { if (S.board < 22) addNews(S, 'The board is losing patience with results.', 'bad'); });
  FM.save();
};
function managerWeek(S, user, fx, res) {
  const inc = FM.income(S, user), wages = FM.wageBill(S, user), home = fx.h === user.id;
  const cc = S.deep ? FM.clubCosts(S, user) : null, staff = (cc ? cc.staff : FM.trainInfo(user).staff) + (S.scouts ? FM.scoutCost(S) : 0);
  let net = inc.sponsor - wages - staff; ledger(S, 'Sponsors', inc.sponsor); ledger(S, 'Wages', -wages); if (staff > 0) ledger(S, S.scouts ? 'Staff and scouts' : 'Coaches and academy', -staff);
  if (cc && cc.upkeep) { net -= cc.upkeep; ledger(S, 'Upkeep of ground and facilities', -cc.upkeep); }
  if (home) { net += inc.gate; ledger(S, 'Gate receipts', inc.gate); }
  user.cash = Math.round((user.cash + net) * 100) / 100;
  S.cashHist.push(user.cash);
  trainUser(S, user);
  const my = home ? [fx.hg, fx.ag] : [fx.ag, fx.hg], opp = S.teams[home ? fx.a : fx.h];
  const expct = 1 / (1 + FM.math.exp(-((FM.teamStr(S, user) - FM.teamStr(S, opp)) + (home ? 2 : -2)) / 6));
  const val = my[0] > my[1] ? 1 : my[0] === my[1] ? 0.5 : 0;
  S.board = clamp(S.board + (val - expct) * 4, 0, 100);
  if (S.deep) { FM.clubWeek(S, user, my[0], my[1]); FM.logResult(S, user, opp, my[0], my[1]); }
  for (const id of user.squad) {
    const p = S.players[id];
    if (p.inj > 0 && res.players.some(l => l.id === id && l.injured)) addNews(S, `${p.name} is injured and will miss ${p.inj} match${p.inj > 1 ? 'es' : ''}.`, 'bad');
    if (p.susp > 0 && res.players.some(l => l.id === id && l.red)) addNews(S, `${p.name} is suspended for ${p.susp} match${p.susp > 1 ? 'es' : ''}.`, 'bad');
  }
}

// ---------- training ----------
const INTENSITY = {
  low:    { label: 'Light',  gain: 0.6, fit: 4,  inj: 0,     note: 'slow progress, extra recovery, no training injuries' },
  normal: { label: 'Normal', gain: 1,   fit: 0,  inj: 0,     note: 'standard progress' },
  high:   { label: 'Hard',   gain: 1.7, fit: -6, inj: 0.012, note: 'fast progress, less recovery, small injury risk each week' }
};
FM.INTENSITY = INTENSITY;
const COACH_COST = [3, 6, 10, 15], ACADEMY_COST = [4, 8, 13];
FM.COACH_MAX = 5; FM.ACADEMY_MAX = 3;
FM.trainInfo = function (T) {
  const coach = T.coach || 1, academy = T.academy || 0;
  if (T.staff) { const as = FM.staffSkill(T, 'assist'), tr = T.fac ? T.fac.train : 0; return { coach, academy, intensity: T.intensity || 'normal', slots: 2 + Math.floor(coach / 2) + (as >= 3 ? 1 : 0), coachCost: null, academyCost: null, staff: 0, coachMul: (FM.staffSkill(T, 'coach') ? 1 : 0.85) + 0.12 * (coach - 1) + 0.03 * as + 0.07 * tr }; }
  return { coach, academy, intensity: T.intensity || 'normal', slots: 2 + Math.floor(coach / 2),
    coachCost: coach < FM.COACH_MAX ? COACH_COST[coach - 1] : null, academyCost: academy < FM.ACADEMY_MAX ? ACADEMY_COST[academy] : null,
    staff: Math.round((0.03 * (coach - 1) + 0.04 * academy) * 100) / 100, coachMul: 1 + 0.15 * (coach - 1) };
};
FM.setIntensity = function (S, v) { if (INTENSITY[v]) { S.teams[S.user].intensity = v; FM.save(); } };
FM.upgradeCoach = function (S) {
  const T = S.teams[S.user], i = FM.trainInfo(T); if (S.deep) return { ok: false, msg: 'Hire a better coach instead.' }; if (i.coachCost == null) return { ok: false, msg: 'Your coaching staff is already the best.' };
  if (T.cash < i.coachCost) return { ok: false, msg: 'You need ' + FM.fmtM(i.coachCost) + ' for that.' };
  T.cash = Math.round((T.cash - i.coachCost) * 100) / 100; T.coach = i.coach + 1; ledger(S, 'Coaching staff upgrade', -i.coachCost); FM.save();
  return { ok: true, msg: 'Coaching staff upgraded to level ' + T.coach + '.' };
};
FM.upgradeAcademy = function (S) {
  const T = S.teams[S.user], i = FM.trainInfo(T); if (S.deep) return FM.buildFac(S, 'youth'); if (i.academyCost == null) return { ok: false, msg: 'Your academy is already the best.' };
  if (T.cash < i.academyCost) return { ok: false, msg: 'You need ' + FM.fmtM(i.academyCost) + ' for that.' };
  T.cash = Math.round((T.cash - i.academyCost) * 100) / 100; T.academy = i.academy + 1; ledger(S, 'Academy upgrade', -i.academyCost); FM.save();
  return { ok: true, msg: 'Academy upgraded to level ' + T.academy + '.' };
};
// one attribute a player trains on his own; limited by the coaching staff
FM.setFocus = function (S, pid, key) {
  const T = S.teams[S.user], p = S.players[pid]; if (!p || p.tid !== S.user) return { ok: false, msg: 'Not your player.' };
  if (!key) { delete p.focus; FM.save(); return { ok: true, msg: 'Individual plan removed.' }; }
  const valid = p.pos === 'GK' ? ['gk', 'phy'] : FM.ATTRS; if (!valid.includes(key)) return { ok: false, msg: 'That does not suit this position.' };
  const used = T.squad.filter(id => S.players[id].focus && id !== pid).length, slots = FM.trainInfo(T).slots;
  if (used >= slots) return { ok: false, msg: 'All ' + slots + ' individual plans are taken. Upgrade your coaches for more.' };
  p.focus = key; FM.save(); return { ok: true, msg: 'Training plan set.' };
};
// hard training brings knocks; the progress itself is in people.js
function trainUser(S, T) {
  const it = INTENSITY[T.intensity] || INTENSITY.normal; if (!it.inj) return;
  for (const id of T.squad) { const p = S.players[id]; if (p.inj <= 0 && FM.random() < it.inj * FM.injMul(p) * FM.healMul(S, p)) { p.inj = rint(1, 3); addNews(S, `${p.name} picked up a knock in training (${p.inj} match${p.inj > 1 ? 'es' : ''}).`, 'warn'); } }
}

// ---------- end of season ----------
const prizeFor = (S, lg, pos, n) => Math.round((1 + (n - pos) * 0.85) * (S.leagues && S.leagues[lg].tier === 2 ? 0.45 : 1) * 10) / 10;
function endSeasonSummary(S) {
  const tab = FM.table(S), user = S.teams[S.user];
  const pos = tab.find(r => r.id === S.user).pos;
  const lg = lgOf(S, S.user), prize = prizeFor(S, lg, pos, tab.length);
  const exp = FM.expectedRank(S, S.user);
  const mv = S.move && S.move[lg], went = mv ? (mv.up || []).includes(S.user) ? 1 : (mv.down || []).includes(S.user) ? -1 : 0 : 0;
  const delta = clamp((exp - pos) * 3, -15, 15) + (pos === 1 ? 10 : went > 0 ? 8 : went < 0 ? -12 : 0);
  S.board = clamp(S.board + delta, 0, 100);
  user.cash = Math.round((user.cash + prize) * 100) / 100;
  ledger(S, 'Prize money', prize);
  const top = FM.scorers(S, 'goals')[0];
  const rated = Object.values(S.players).filter(p => p.tid >= 0 && p.stats.apps >= 8 && (lg == null || S.teams[p.tid].lg === lg)).sort((a, b) => b.stats.rsum / b.stats.apps - a.stats.rsum / a.stats.apps)[0];
  S.seasonSummary = { season: S.season, table: tab, pos, prize, exp, delta, champion: tab[0].id, topScorer: top ? { id: top.id, name: top.name, goals: top.stats.goals, tid: top.tid } : null, best: rated ? { id: rated.id, name: rated.name, avg: Math.round(rated.stats.rsum / rated.stats.apps * 100) / 100, tid: rated.tid } : null };
  if (S.leagues) Object.assign(S.seasonSummary, { league: S.leagues[lg].name, went, euro: S.euro.includes(S.user), won: S.leagues.map((l, i) => [l.name, S.honours.filter(h => h[0] === S.season && h[1] === i).map(h => h[2])[0]]).concat(S.cups.map(c => [c.name, c.w])) });
  S.history.push(Object.assign({ season: S.season, pos, pts: tab.find(r => r.id === S.user).pts, champion: S.teams[tab[0].id].name }, S.leagues ? { league: S.leagues[lg].name, club: user.name, went, cups: S.cups.filter(c => c.w === S.user).map(c => c.name) } : {}));
  if (S.deep) S.seasonSummary.plan = FM.clubSeasonEnd(S, pos, went);
  S.phase = S.board < 12 && !S.mgrs ? 'sacked' : 'seasonEnd';
}

FM.startNextSeason = function (S) {
  const tabs = S.leagues ? S.leagues.map(l => FM.table(S, l.id)) : [FM.table(S)];
  if (S.deep) { if (!S.newHere) FM.bookSeason(S); delete S.newHere; FM.contractSummer(S); } // who leaves, who stays, who comes back from loan
  const all = Object.values(S.players);
  FM.peopleSummer(S);
  for (const p of all) {
    delete p.paid; delete p.lm;
    p.fit = 100; p.inj = 0; p.susp = 0; p.ycAcc = 0; p.form = 6.5; p.formHist = [];
    p.stats = { apps: 0, goals: 0, assists: 0, rsum: 0, mins: 0, yc: 0, rc: 0 };
    p.askMult = rnd(1, 1.12);
  }
  // academy: the user's youngest players can raise their ceiling
  eachManager(S, U => { const ac = (U && U.academy) || 0; if (ac) for (const id of U.squad) { const p = S.players[id]; if (p && p.age <= 21 && FM.random() < 0.22 * ac) { const up = rint(1, 2); p.pot = Math.min(96, p.pot + up); addNews(S, `${p.name}'s potential rose by ${up} thanks to your academy.`, 'good'); } } });
  // retirements
  for (const p of all) {
    if (p.age >= 35 && FM.random() < (p.age - 33) * 0.22 || p.age >= 39) {
      const T = S.teams[p.tid]; if (T) removeFromTeam(S, T, p);
      delete S.players[p.id];
    }
  }
  S._names = null;
  // free-agent pool refresh
  const fas = Object.values(S.players).filter(p => p.tid === -1);
  fas.filter(p => p.age >= 33 || p.ovr < 44 && !(S.leagues && p.age <= 20)).forEach(p => delete S.players[p.id]);
  if (S.leagues) fas.filter(p => S.players[p.id]).sort((a, b) => b.ovr + (b.age <= 21 ? (b.pot - b.ovr) * 0.6 : 0) - a.ovr - (a.age <= 21 ? (a.pot - a.ovr) * 0.6 : 0)).slice(S.teams.length + 34).forEach(p => delete S.players[p.id]);
  for (let i = 0; i < (S.leagues ? 6 + S.teams.length / 4 : 12); i++) { const p = makePlayer(S, pick(POS_ORDER), rint(42, 62)); S.players[p.id] = p; }
  for (let i = 0; i < 4; i++) { const p = makePlayer(S, pick(['CM', 'AM', 'LW', 'RW', 'ST', 'CB', 'DM']), rint(46, 56), rint(17, 19), 12); p.pot = Math.max(p.ovr, FM.random() < 0.12 ? rint(80, 88) : rint(62, 77)); p.value = calcValue(p); S.players[p.id] = p; }
  const grown = FM.expandWorld(S), fresh = new Set(grown ? S.teams.slice(12).map(T => T.id) : []); // clubs that have just appeared did not play last season
  if (S.scouts && !grown) eachManager(S, () => FM.scoutSummer(S));
  if (S.leagues && !grown) { FM.youthSummer(S); FM.moveClubs(S, tabs); }
  // refill squads
  for (const T of S.teams) fillSquad(S, T);
  S._aiMoved = new Set(); if (!S.deep) { aiTransfers(S, 2); }
  for (const k of Object.keys(S.reports)) if (!k.startsWith((S.season + 1) + ':')) delete S.reports[k];
  eachManager(S, () => { S.inbox = []; if (S.deep) { S.deals = []; S.jobs = []; } });
  S.season++; S.round = 0;
  if (S.deep) { aiTransfers(S, 2); FM.aiLoans(S); } else FM.deepen(S); S.phase = 'season'; if (S.leagues) { S.fixtures = FM.worldFixtures(S); FM.makeCups(S); } else S.fixtures = makeFixtures(S.teams.length, S.legs); S.lastRound = []; eachManager(S, () => { S.seasonSummary = null; });
  // a club sitting on far more money than it needs spends a share of it on facilities and staff
  for (const t of S.teams) if (!isHuman(S, t.id)) { const cap = S.deep ? 6 + t.rep * 4.5 : S.leagues ? 6 + t.rep * 7 : 25 + t.rep * 6; if (t.cash > cap) t.cash = Math.round((cap + (t.cash - cap) * (S.leagues ? 0.3 : 0.5)) * 100) / 100; }
  for (const t of S.teams) if (!isHuman(S, t.id) && !fresh.has(t.id)) { const i = tabs.findIndex(x => x.some(r => r.id === t.id)), pos = tabs[i].findIndex(r => r.id === t.id) + 1, prize = prizeFor(S, i, pos, tabs[i].length); t.cash = Math.round((t.cash + (S.deep ? FM.tvMoney(S, t) : 3 + t.rep * 0.5) + prize) * 100) / 100; }
  eachManager(S, user => { const tv = S.deep ? FM.tvMoney(S, user) : Math.round((3 + user.rep * 0.5) * 10) / 10; user.cash = Math.round((user.cash + tv) * 100) / 100; ledger(S, 'TV revenue', tv); });
  for (const T of S.teams) { if (!isHuman(S, T.id)) { FM.setFormation(S, T, T.formation); T.lineup = FM.autoPick(S, T, T.formation).ids; } }
  humansOf(S).forEach(tid => FM.fixLineup(S, S.teams[tid]));
  setExpectations(S);
  if (S.deep) eachManager(S, user => FM.clubSummer(S, user));
  eachManager(S, user => addNews(S, `Season ${S.season} begins. The board expects ${expectation(S, user.id).toLowerCase()}.`));
  FM.save();
};

function fillSquad(S, T) {
  const counts = {};
  T.squad.forEach(id => { const p = S.players[id]; counts[p.pos] = (counts[p.pos] || 0) + 1; });
  for (const pos in MIN_PLAN) {
    while ((counts[pos] || 0) < MIN_PLAN[pos]) {
      const q = clamp(Math.round(T.q - 6 + randn() * 3), 38, 88);
      const p = makePlayer(S, pos, q, rint(17, 21), 3, null, S.leagues && FM.natOf(S, T.id)); S.players[p.id] = p; addToTeam(S, T, p); counts[pos] = (counts[pos] || 0) + 1;
    }
  }
  let guard = 0;
  while (T.squad.length < 19 && guard++ < 10) {
    const pos = pick(['CB', 'CM', 'ST', 'LW', 'RW', 'DM', 'LB', 'RB', 'AM']);
    const p = makePlayer(S, pos, clamp(Math.round(T.q - 6 + randn() * 3), 38, 88), rint(17, 22), 3, null, S.leagues && FM.natOf(S, T.id));
    S.players[p.id] = p; addToTeam(S, T, p);
  }
}

FM.newJob = function (S, tid) {
  if (S.deep) { FM.leaveClub(S, S.teams[S.user]); S.deals = []; if (S.phase === 'sacked') S.mrep = Math.max(0, (S.mrep || 30) - 8); }
  S.user = tid; S.board = 45; S.phase = S.round >= roundsOf(S) ? 'seasonEnd' : 'season'; S.inbox = [];
  const T = S.teams[tid];
  if (S.deep) { if (S.phase === 'seasonEnd') FM.aiRenew(S, T); delete S.plan; FM.setupClub(S); if (S.phase === 'seasonEnd') { delete S.plan; S.newHere = true; } }
  if (S.phase === 'seasonEnd') { FM.startNextSeason(S); }
  if (S.leagues) { FM.fixLineup(S, T); FM.runCups(S); if (S.scouts) FM.newScoutDept(S); }
  addNews(S, 'You are the new manager of ' + T.name + '.');
  FM.save();
};

// ---------- computer clubs' transfers ----------
// Each club looks at its weakest starter and buys a clearly better player for that position if it can pay the fee
// and still afford the wages. Your players are never taken this way (clubs bid for them through your inbox).
// In a career with a world a player does not step down: the club he joins may only be a little smaller than his own.
// Unhappy players and those who are not in demand at home are less choosy, ambitious ones more.
FM.wouldJoin = function (S, p, T) {
  if (!S.leagues) return true;
  const own = S.teams[p.tid]; if (!own) return p.ovr <= FM.teamStr(S, T) + 9 || p.age >= 31;
  const better = own.squad.filter(id => S.players[id].ovr > p.ovr).length;
  return own.rep - T.rep <= 1 + (20 - p.h[1]) * 0.1 + (p.wants ? 3 : 0) + (better >= 18 ? 6 : better >= 13 ? 3 : better >= 9 ? 1 : 0);
};
// skip: how likely a club is to sit a round out
function aiTransfers(S, maxBuys, skip) {
  const done = [];
  const order = S.teams.filter(t => !isHuman(S, t.id));
  for (let i = order.length - 1; i > 0; i--) { const j = rint(0, i); [order[i], order[j]] = [order[j], order[i]]; }
  if (S.leagues) order.sort((a, b) => b.rep + (b.id * 7 % 5) * 0.3 - a.rep - (a.id * 7 % 5) * 0.3); // the big clubs choose first
  for (let k = 0; k < maxBuys; k++) for (const T of order) {
    if (S.leagues && FM.random() < (skip == null ? 0.35 : skip)) continue;
    const slots = FORMATIONS[T.formation], xi = FM.autoPick(S, T, T.formation, true).ids;
    // starters from weakest to strongest; the first position where a clear upgrade is affordable gets it
    const spots = [];
    xi.forEach((id, i) => { if (id == null) return; const p = S.players[id], role = slots[i][0]; spots.push({ role, v: calcOvr(p, role) * FM.fitPos(p, role) }); });
    spots.sort((a, b) => a.v - b.v);
    const inc = FM.income(S, T), wages = FM.wageBill(S, T);
    const room = S.deep ? FM.wageBudget(S, T) - wages - 0.6 : inc.sponsor + inc.gate / 2 - wages;              // money left per match after wages
    let best = null;
    if (S.deep && FM.random() < 0.3) { // some money goes into the future: a talent who may outgrow the team
      const goal = FM.teamStr(S, T) + 3;
      for (const p of Object.values(S.players)) { if (p.age > 20 || p.pot < goal || p.loan || p.pre != null || p.tid < -1 || p.tid === T.id || p.tid >= 0 && (isHuman(S, p.tid) || S.teams[p.tid].squad.length <= 18) || best && p.pot <= best.p.pot) continue; const price = FM.askPrice(S, p); if (price <= T.cash * 0.35 && FM.wouldJoin(S, p, T)) best = { p, price, seller: p.tid >= 0 ? S.teams[p.tid] : null }; }
    }
    if (!best) for (const weak of spots) {
      for (const p of Object.values(S.players)) {
        if (p.pos !== weak.role || p.loan || p.pre != null || p.tid < -1 || p.tid >= 0 && isHuman(S, p.tid) || p.tid === T.id || p.age > 31 || !FM.avail(p) || p.ovr < weak.v + 3) continue;
        if (S._aiMoved && S._aiMoved.has(p.id)) continue;
        const seller = p.tid >= 0 ? S.teams[p.tid] : null;
        if (seller && (seller.squad.length <= 18 || p.pos === 'GK' && seller.squad.filter(id => S.players[id].pos === 'GK').length <= 2)) continue;
        const price = FM.askPrice(S, p);
        if (price > T.cash * 0.6 || T.cash - price < 3 || room - p.wage < -0.6) continue;
        if (!FM.wouldJoin(S, p, T)) continue;
        if (!best || p.ovr > best.p.ovr || p.ovr === best.p.ovr && price < best.price) best = { p, price, seller };
      }
      if (best) break;
    }
    if (!best) continue;
    const { p, price, seller } = best;
    if (seller) { seller.cash = Math.round((seller.cash + price - (p.so ? FM.paySellOn(S, p, seller, price) : 0)) * 100) / 100; removeFromTeam(S, seller, p); fillSquad(S, seller); seller.lineup = FM.autoPick(S, seller, seller.formation).ids; }
    T.cash = Math.round((T.cash - price) * 100) / 100; addToTeam(S, T, p); delete p.paid;
    trim(S, T, p);
    T.lineup = FM.autoPick(S, T, T.formation).ids;
    (S._aiMoved = S._aiMoved || new Set()).add(p.id);
    done.push({ p, T, seller, price });
  }
  if (S.scouts) for (const d of done) if (S.short.includes(d.p.id)) addNews(S, `${d.p.name} from your shortlist has joined ${d.T.name}.`, 'warn');
  const near = S.leagues ? done.filter((d, i) => !i || [d.T, d.seller].some(t => t && t.lg === S.teams[S.user].lg)) : done;
  near.sort((a, b) => b.price - a.price).slice(0, 4).forEach(d => shout(S, `${d.T.name} signed ${d.p.name} (${d.p.pos}${S.fog ? '' : ', ' + d.p.ovr})${d.seller ? ' from ' + d.seller.name : ''} for ${FM.fmtM(d.price)}.`, 'info'));
  if (done.length > 4) shout(S, `${done.length - 4} more transfers between other clubs.`, 'info');
  return done.length;
}
FM.aiTransfers = aiTransfers;

// ---------- transfers ----------
// An oversized squad releases its weakest player, but never `keep`, never its last two keepers and no real talents.
function trim(S, T, keep) {
  while (T.squad.length > 26) {
    const gks = T.squad.filter(id => S.players[id].pos === 'GK').length, v = x => x.ovr + (S.leagues && x.age <= 21 ? (x.pot - x.ovr) * 0.6 : 0);
    const w = T.squad.map(id => S.players[id]).filter(x => x !== keep && !x.loan && !(x.pos === 'GK' && gks <= 2)).sort((x, y) => v(x) - v(y))[0];
    if (!w) break; removeFromTeam(S, T, w); if (S.deep) FM.toFree(S, w); else w.tid = -1;
  }
}
function isStar(S, p) {
  const T = S.teams[p.tid]; if (!T) return false;
  const top = T.squad.map(id => S.players[id]).sort((a, b) => b.ovr - a.ovr).slice(0, 3);
  return top.includes(p);
}
// Recent form moves prices: a player in great form (avg rating ~8) costs up to 25% more, one in poor form (~5) up to 15% less.
FM.formMul = p => clamp(1 + ((p.form == null ? 6.5 : p.form) - 6.5) * 0.1, 0.85, 1.25);
FM.askPrice = function (S, p) {
  if (p.tid < 0) return Math.max(0.05, Math.round(p.value * 0.2 * FM.formMul(p) * 100) / 100);
  const v = p.value * FM.formMul(p) * p.askMult * (isStar(S, p) ? 1.4 : 1) * (p.ce == null ? 1 : [0.5, 0.82, 1, 1.05, 1.1][clamp(p.ce - S.season, 0, 4)]); // a short contract makes him cheaper
  return Math.round((p.rc && p.rc < v ? p.rc : v) * 20) / 20;
};

// Transfer search. Returns every match, sorted; callers page through it.
// f: grp, pos, q, free, affordable, minPrice, maxPrice, minOvr, minAge, maxAge, sort (ovr|pot|price|age|value), dir (asc|desc)
const DEF_DIR = { ovr: 'desc', pot: 'desc', value: 'desc', price: 'asc', age: 'asc' };
FM.sortDir = key => DEF_DIR[key] || 'desc';
FM.marketAll = function (S, f) {
  f = f || {};
  const price = new Map(), pr = p => { let v = price.get(p.id); if (v == null) { v = FM.askPrice(S, p); price.set(p.id, v); } return v; };
  const cash = S.teams[S.user].cash;
  let arr = Object.values(S.players).filter(p => p.tid !== S.user && p.tid >= -1);
  const seen = S.fog ? new Map(arr.map(p => [p.id, FM.view(S, p)])) : null, mid = seen ? p => seen.get(p.id).mid : p => p.ovr, midP = seen ? p => seen.get(p.id).midP : p => p.pot; // what you know, not what is true
  if (f.nat != null && f.nat >= 0) arr = arr.filter(p => p.tid >= 0 ? FM.natOf(S, p.tid) === f.nat : p.nat === f.nat);
  if (f.known) arr = arr.filter(p => mid(p) > 0);
  if (f.grp) arr = arr.filter(p => FM.GROUP[p.pos] === f.grp);
  if (f.pos) arr = arr.filter(p => p.pos === f.pos);
  if (f.q) { const q = f.q.toLowerCase(); arr = arr.filter(p => p.name.toLowerCase().includes(q)); }
  if (f.free) arr = arr.filter(p => p.tid === -1);
  if (f.minOvr) arr = arr.filter(p => mid(p) >= f.minOvr);
  if (f.minAge) arr = arr.filter(p => p.age >= f.minAge);
  if (f.maxAge) arr = arr.filter(p => p.age <= f.maxAge);
  if (f.minPrice) arr = arr.filter(p => pr(p) >= f.minPrice);
  if (f.maxPrice) arr = arr.filter(p => pr(p) <= f.maxPrice);
  if (f.affordable) arr = arr.filter(p => pr(p) <= cash);
  const key = f.sort || 'ovr', sgn = (f.dir || FM.sortDir(key)) === 'asc' ? 1 : -1;
  const val = { ovr: mid, pot: midP, age: p => p.age, value: p => p.value, price: pr }[key] || mid;
  arr.sort((a, b) => sgn * (val(a) - val(b)) || mid(b) - mid(a) || a.id - b.id);
  return arr;
};
FM.market = (S, f) => FM.marketAll(S, f).slice(0, (f && f.limit) || 40);

FM.makeOffer = function (S, pid, amount) {
  if (S.deep) return FM.bid(S, pid, { fee: amount });
  const p = S.players[pid], user = S.teams[S.user];
  if (!p || p.tid < -1) return { ok: false, msg: 'Player not found.' };
  if (user.squad.length >= 28) return { ok: false, msg: 'Your squad is full (28). Sell someone first.' };
  const ask = FM.askPrice(S, p);
  const seller = p.tid >= 0 ? S.teams[p.tid] : null;
  if (p.tid === -1 && p.releasedBy === S.user && p.releasedSeason === S.season) return { ok: false, msg: 'You released ' + p.name + ' this season. He will not come back until next season.' };
  if (amount > user.cash + 1e-9) return { ok: false, msg: 'You cannot afford that offer.' };
  if (seller && seller !== user && isHuman(S, seller.id)) {
    // another human owns him: the offer goes to that manager's inbox and he decides
    FM.asManager(S, seller.id, () => {
      S.inbox = S.inbox.filter(b => !(b.pid === p.id && b.from === user.id));
      S.inbox.push({ id: S.nextBid++, pid: p.id, from: user.id, amount, exp: S.round + 2, human: true });
      addNews(S, `${user.name} offer ${FM.fmtM(amount)} for ${p.name}.`, 'info');
    });
    FM.save();
    return { ok: true, msg: `Offer sent. ${seller.name} have until matchday ${Math.min(S.round + 2, roundsOf(S))} to answer.` };
  }
  if (seller) {
    if (seller.squad.length <= 17) return { ok: false, msg: seller.name + ' will not sell: their squad is too thin.' };
    if (p.pos === 'GK' && seller.squad.filter(id => S.players[id].pos === 'GK').length <= 1) return { ok: false, msg: seller.name + ' need their goalkeeper.' };
  }
  if (!FM.wouldJoin(S, p, user)) return { ok: false, msg: `${p.name} is not interested in joining a club of your size.` };
  if (amount + 1e-9 < ask) {
    if (amount >= ask * 0.88) return { ok: false, msg: `${seller ? seller.name : 'The player'} will accept ${FM.fmtM(ask)}.`, counter: ask };
    return { ok: false, msg: 'Offer rejected. It is far below the asking price.' };
  }
  user.cash = Math.round((user.cash - amount) * 100) / 100;
  ledger(S, 'Signing: ' + p.name, -amount);
  if (seller) { seller.cash += amount; removeFromTeam(S, seller, p); fillSquad(S, seller); seller.lineup = FM.autoPick(S, seller, seller.formation).ids; }
  addToTeam(S, user, p); p.fit = Math.max(p.fit, 80); p.paid = amount;
  addNews(S, `Signed ${p.name} (${p.pos}, ${p.ovr}) for ${FM.fmtM(amount)}.`, 'good');
  FM.save();
  return { ok: true, msg: `${p.name} has signed for you.` };
};

// any: also outside the transfer window
FM.canSell = function (S, p, any) {
  const user = S.teams[S.user];
  if (p.loan) return 'He is only on loan at your club.'; if (p.pre != null) return 'He has already signed with another club.';
  if (S.deep && !any && !FM.windowOf(S).open) return 'The transfer window is closed.';
  if (user.squad.length <= 16) return 'Your squad needs at least 16 players.';
  if (p.pos === 'GK' && user.squad.filter(id => S.players[id].pos === 'GK').length <= 2) return 'You need at least two goalkeepers.';
  return null;
};

function sellTo(S, p, tid, amount) {
  const user = S.teams[S.user], buyer = tid >= 0 ? S.teams[tid] : null;
  const cut = p.so ? FM.paySellOn(S, p, user, amount) : 0;
  removeFromTeam(S, user, p);
  user.cash = Math.round((user.cash + amount - cut) * 100) / 100;
  ledger(S, 'Sale: ' + p.name, amount); if (cut) ledger(S, 'Sell-on share: ' + p.name, -cut);
  if (S.deep && buyer) FM.logDeal(S, 'sell', p, amount, buyer);
  if (buyer) {
    buyer.cash = Math.round((buyer.cash - amount) * 100) / 100; addToTeam(S, buyer, p);
    if (isHuman(S, buyer.id)) FM.asManager(S, buyer.id, () => { p.paid = amount; ledger(S, 'Signing: ' + p.name, -amount); addNews(S, `${user.name} accepted your offer. ${p.name} has signed for ${FM.fmtM(amount)}.`, 'good'); });
    // an oversized squad releases its weakest player, but never the man just bought and never its last two keepers
    else trim(S, buyer, p);
    if (!isHuman(S, buyer.id)) buyer.lineup = FM.autoPick(S, buyer, buyer.formation).ids;
  } else { p.tid = -1; p.releasedBy = S.user; p.releasedSeason = S.season; }
  FM.fixLineup(S, user);
  addNews(S, `Sold ${p.name} for ${FM.fmtM(amount)}.`, 'info');
}

FM.toggleList = function (S, pid) { const p = S.players[pid]; p.listed = !p.listed; const T = S.teams[S.user]; T.listed = T.squad.filter(id => S.players[id].listed); FM.save(); };

FM.quickSell = function (S, pid) {
  if (S.deep) return FM.terminate(S, pid);
  const p = S.players[pid], err = FM.canSell(S, p);
  if (err) return { ok: false, msg: err };
  // a quick sale never pays more than was paid for the player this season (no buy-and-flip loop)
  const amt = Math.round(Math.min(p.value * FM.formMul(p) * 0.8, p.paid != null ? p.paid : Infinity) * 20) / 20;
  sellTo(S, p, -1, amt); FM.save();
  return { ok: true, msg: `${p.name} sold for ${FM.fmtM(amt)}.` };
};

function genBids(S) {
  S.inbox = S.inbox.filter(b => b.exp > S.round && S.players[b.pid] && S.players[b.pid].tid === S.user);
  const user = S.teams[S.user]; if (S.deep && !FM.windowOf(S).open) { S.inbox = []; return; }
  const own = user.squad.map(id => S.players[id]).filter(p => !p.loan && p.pre == null), listed = own.filter(p => p.listed);
  const stars = own.sort((a, b) => b.ovr - a.ovr).slice(0, 4);
  const tryBid = (p, mult) => {
    if (S.inbox.some(b => b.pid === p.id)) return;
    let amount = (S.deep ? FM.askPrice(S, p) / p.askMult / (isStar(S, p) ? 1.25 : 1) : p.value * FM.formMul(p)) * mult;
    // no buy-cheap-sell-dear loop inside one season: clubs pay at most 25% over what you paid (or +0.5M)
    if (p.paid != null) amount = Math.min(amount, Math.max(p.paid * 1.25, p.paid + 0.5));
    amount = Math.round(amount * 20) / 20;
    // the buyer must want him (reputation) and be able to pay (cash)
    const buyers = S.teams.filter(t => !isHuman(S, t.id) && t.rep * 1.3 + 4 >= p.value * 0.5 && t.cash >= amount && FM.wouldJoin(S, p, t));
    if (!buyers.length) return;
    const t = pick(buyers);
    S.inbox.push({ id: S.nextBid++, pid: p.id, from: t.id, amount, exp: S.round + 3 });
  };
  for (const p of listed) if (FM.random() < 0.4) tryBid(p, rnd(0.85, 1.15));
  for (const p of own) if (p.wants && !p.listed && FM.random() < 0.25) tryBid(p, rnd(0.85, 1.15));
  for (const p of stars) if (!p.listed && FM.random() < 0.04) tryBid(p, rnd(1.25, 1.6));
  if (S.inbox.length) addNews(S, `You have ${S.inbox.length} transfer bid${S.inbox.length > 1 ? 's' : ''} waiting.`, 'info');
}

FM.answerBid = function (S, bidId, accept) {
  const b = S.inbox.find(x => x.id === bidId); if (!b) return { ok: false, msg: 'That bid has expired.' };
  const drop = () => { S.inbox = S.inbox.filter(x => x !== b); };
  if (!accept) {
    if (b.human && S.players[b.pid] && isHuman(S, b.from)) { const n = S.teams[S.user].name; FM.asManager(S, b.from, () => addNews(S, `${n} rejected your offer for ${S.players[b.pid].name}.`, 'warn')); }
    drop(); FM.save(); return { ok: true, msg: 'Bid rejected.' }; }
  const p = S.players[b.pid];
  if (!p || p.tid !== S.user || !S.teams[S.user].squad.includes(p.id)) { drop(); FM.save(); return { ok: false, msg: 'That player is no longer in your squad.' }; }
  if (S.deep && (b.off || b.human)) return FM.answerOffer(S, b, p, drop);
  const err = FM.canSell(S, p);
  if (err) return { ok: false, msg: err }; // the bid stays: free a slot and accept it later
  if (S.teams[b.from].cash + 1e-9 < b.amount) { drop(); FM.save(); return { ok: false, msg: S.teams[b.from].name + ' can no longer afford this bid.' }; }
  if (isHuman(S, b.from) && S.teams[b.from].squad.length >= 28) return { ok: false, msg: S.teams[b.from].name + ' have no room in their squad right now.' };
  drop();
  sellTo(S, p, b.from, b.amount); FM.save();
  return { ok: true, msg: `${p.name} sold to ${S.teams[b.from].name} for ${FM.fmtM(b.amount)}.` };
};

// ---------- options (kept apart from the career save) ----------
const OPT_KEY = 'touchline-opts';
FM.opts = (() => { try { return Object.assign({ moments: true }, JSON.parse(localStorage.getItem(OPT_KEY) || '{}')); } catch (e) { return { moments: true }; } })();
FM.setOpt = (k, v) => { FM.opts[k] = v; try { localStorage.setItem(OPT_KEY, JSON.stringify(FM.opts)); } catch (e) {} };

// ---------- save / load ----------
// v2 adds a seed and the state of the random source. A v1 save is upgraded on load and its old copy is left in place.
const KEY = 'touchline-save-v2', KEY_V1 = 'touchline-save-v1';
FM.serialize = () => { if (!FM.S || FM.saveHook) return null; const s = Object.assign({}, FM.S); delete s._names; delete s._aiMoved; return JSON.stringify(s); };
FM.save = function () {
  if (FM.saveHook) return FM.saveHook(); // a league with friends is saved by its host, never over the career
  try { const j = FM.serialize(); if (j) localStorage.setItem(KEY, j); return true; }
  catch (e) {
    if (!FM.saveWarned && FM.toast) { FM.saveWarned = true; FM.toast('Could not save: browser storage is full or blocked. Progress will be lost on reload.'); }
    return false;
  }
};
const stored = () => localStorage.getItem(KEY) || localStorage.getItem(KEY_V1);
FM.hasSave = function () { try { return !!stored(); } catch (e) { return false; } };
FM.migrate = function (S) {
  if (!S || typeof S !== 'object') return null;
  if (S.v === 1) { S.v = 2; S.seed = FM.newSeed(); }
  if (S.v !== 2) return null;
  if (!Number.isInteger(S.seed)) S.seed = FM.newSeed();
  if (!Number.isInteger(S.rng)) S.rng = S.seed;
  if (!Number.isInteger(S.sky)) S.sky = FM.hash(S.seed, 'sky');
  if (S.players) FM.withRng(S, () => { for (const p of Object.values(S.players)) FM.initPerson(p); if (S.leagues && !S.deep && S.phase !== 'seasonEnd') { setEcon(S); FM.deepen(S); } }); // careers from before players had a personality, and from before contracts
  return S;
};
// Text from a file or from another player's browser: no character that could turn a name into markup survives.
FM.parseSafe = text => JSON.parse(text, (k, v) => typeof v === 'string' ? v.replace(/[<>"`]/g, '') : v);

// ---------- save files ----------
FM.exportSave = () => { const j = FM.serialize(); return j && '{"format":"touchline-save","version":2,"save":' + j + '}'; };
FM.importSave = function (text) {
  const bad = msg => ({ ok: false, msg });
  let f; try { f = FM.parseSafe(text); } catch (e) { return bad('That file is not a Touchline save.'); }
  if (!f || f.format !== 'touchline-save' || !f.save) return bad('That file is not a Touchline save.');
  const S = FM.migrate(f.save); if (!S) return bad('That save was made by a newer version of the game.');
  try {
    if (S.mgrs || S.leagues && (S.leagues.length !== FM.LEAGUES.length || S.teams.some(T => !S.leagues[T.lg]) || !Array.isArray(S.cups) || !Array.isArray(S.scouts))) throw 0;
    FM.table(S); FM.teamStr(S, S.teams[S.user]); FM.nextFixture(S); FM.repairSave(S);
    for (const T of S.teams) if (!FORMATIONS[T.formation] || T.lineup.length !== 11 || !/^#[0-9a-f]{6}$/i.test(T.c1) || !/^#[0-9a-f]{6}$/i.test(T.c2)) throw 0;
    for (const p of Object.values(S.players)) if (!POS_ORDER.includes(p.pos) || !Number.isFinite(p.ovr)) throw 0;
  } catch (e) { return bad('That save file is damaged.'); }
  setEcon(S); FM.S = S; FM.save();
  return { ok: true, msg: 'Career loaded.' };
};
// Repairs saves where squad lists and player.tid disagree (a player's own tid is the truth). Returns how many fixes were made.
FM.repairSave = function (S) {
  let n = 0;
  for (const T of S.teams) {
    const keep = [], seen = new Set();
    for (const id of T.squad) { const p = S.players[id]; if (p && p.tid === T.id && !seen.has(id)) { keep.push(id); seen.add(id); } else n++; }
    T.squad = keep;
    T.lineup = T.lineup.map(id => id == null || id === false ? null : seen.has(id) ? id : (n++, null));
  }
  for (const p of Object.values(S.players)) if (p.tid >= 0) { const T = S.teams[p.tid]; if (T && !T.squad.includes(p.id)) { T.squad.push(p.id); n++; } }
  if (S.deep) for (const T of S.teams) if (T.out) T.out = T.out.filter(id => S.players[id] && S.players[id].loan && S.players[id].loan.from === T.id);
  if (n) FM.fixLineup(S, S.teams[S.user]);
  return n;
};
FM.load = function (json) {
  try { const j = json || stored(); if (!j) return false; const S = FM.migrate(JSON.parse(j)); if (!S) return false; setEcon(S); try { FM.repairSave(S); } catch (e) { /* keep going with the save as it is */ } FM.S = S; return true; } catch (e) { return false; }
};
FM.clearSave = function () { try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_V1); } catch (e) {} };

// used by the other modules of the game
FM.internal = { addToTeam, removeFromTeam, fillSquad, assignNum, ledger, refreshPlayer, shout, eachManager, makeFixtures, aiSetup, trim, sellTo, uniqueName, MIN_PLAN, SQUAD_PLAN, MGR };

// everything that changes a career draws from the career's own random source
for (const k of ['prepareSides', 'finishRound', 'startNextSeason', 'newJob', 'makeOffer', 'quickSell', 'answerBid', 'addManager', 'hireScout', 'promoteYouth', 'approach', 'bid', 'offerTerms', 'terminate', 'recall', 'buyOption', 'hireStaff']) {
  const f = FM[k]; FM[k] = (S, ...a) => FM.withRng(S, () => f(S, ...a));
}
})(typeof globalThis !== 'undefined' ? globalThis : window);
