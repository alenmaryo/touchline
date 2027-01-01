// The club behind the team: staff, facilities, the board's plan, the manager's name, job offers, records and legends.
// T.staff [{ id, role: coach|assist|physio|youth, name, nat, skill 1-5, wage, until }], only for clubs run by people
// T.fac   { train: 0-3 }, T.academy 0-3 (youth centre), T.seats in thousands, T.build { k, left }
// S.plan  { from, to, goals: [{ k, n, have, text, st: 0 open, 1 met, -1 missed }] }     S.mrep 0-100 the manager's reputation
// S.mstat { w, d, l, trophies }   S.jobs clubs that want you   T.book records, T.legends [[name, pos, matches, goals, from, to]]
(function (G) {
'use strict';
const FM = G.FM, { clamp, rint, rnd, pick, randn } = FM;
const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
const NO = msg => ({ ok: false, msg }), YES = msg => ({ ok: true, msg });
const I = () => FM.internal;
const pay = (S, T, x, label) => { T.cash = r2(T.cash - x); I().ledger(S, label, -x); };

// ---------- staff ----------
FM.STAFF = {
  coach: { label: 'Head coach', max: 1, note: 'Faster development, more individual training plans' },
  assist: { label: 'Assistant', max: 1, note: 'Some extra development, new positions are learned faster' },
  physio: { label: 'Physio', max: 1, note: 'Better recovery, fewer and shorter injuries' },
  youth: { label: 'Youth coach', max: 1, note: 'Faster development in the youth team, better intakes' }
};
const WAGE = { coach: 1.3, assist: 0.8, physio: 0.7, youth: 0.8 };
function makeStaff(S, role, skill, nat) {
  const n = FM.NATIONS[nat]; skill = clamp(Math.round(skill), 1, 5);
  return { id: S.nextStaff = (S.nextStaff || 0) + 1, role, name: pick(n.first) + ' ' + pick(n.last), nat, skill, wage: r3((0.008 + 0.0075 * skill * skill / 2) * WAGE[role] * rnd(0.9, 1.1)), until: S.season + rint(1, 3) };
}
FM.staffOf = (T, role) => (T.staff || []).find(s => s.role === role);
FM.staffSkill = (T, role) => { const s = FM.staffOf(T, role); return s ? s.skill : 0; };
const sync = T => { T.coach = Math.max(1, FM.staffSkill(T, 'coach')); };
const refresh = S => { const T = S.teams[S.user], lvl = clamp(1.4 + T.rep * 0.1 + (S.mrep || 30) * 0.014, 1, 4.2); S.staffPool = ['coach', 'coach', 'assist', 'assist', 'physio', 'physio', 'youth', 'youth'].map(r => makeStaff(S, r, lvl + randn() * 1.1, FM.random() < 0.6 ? FM.natOf(S, T.id) : rint(0, 3))); };
FM.staffFee = s => r2(s.wage * 18);
FM.hireStaff = function (S, id) {
  const T = S.teams[S.user], s = (S.staffPool || []).find(x => x.id === id); if (!T.staff || !s) return NO('That person has taken another job.');
  const old = FM.staffOf(T, s.role), cost = r2(FM.staffFee(s) + (old ? old.wage * 10 : 0)); if (T.cash < cost) return NO('You need ' + FM.fmtM(cost) + ' for that.');
  pay(S, T, cost, 'Staff: ' + s.name); S.staffPool = S.staffPool.filter(x => x !== s); T.staff = T.staff.filter(x => x !== old).concat(s); s.until = Math.max(s.until, S.season + 1); sync(T); FM.save();
  return YES(`${s.name} is your new ${FM.STAFF[s.role].label.toLowerCase()}${old ? '. ' + old.name + ' leaves' : ''}.`);
};
FM.fireStaff = function (S, id) { const T = S.teams[S.user], s = (T.staff || []).find(x => x.id === id); if (!s) return NO('No such person.'); const c = r2(s.wage * 10); if (T.cash < c) return NO('You need ' + FM.fmtM(c) + ' to pay him off.'); pay(S, T, c, 'Paid off: ' + s.name); T.staff = T.staff.filter(x => x !== s); sync(T); FM.save(); return YES(s.name + ' has left.'); };
function staffSummer(S, T) {
  for (const s of T.staff.slice()) {
    if (s.skill >= 3 && FM.random() < (s.skill - 2) * 0.07 - (S.mrep || 30) * 0.0006) { const fee = r2(s.wage * 22); T.staff = T.staff.filter(x => x !== s); pay(S, T, -fee, 'Compensation: ' + s.name); FM.addNews(S, `${s.name}, your ${FM.STAFF[s.role].label.toLowerCase()}, has been lured away by a bigger club. You receive ${FM.fmtM(fee)}.`, 'bad'); continue; }
    if (s.until < S.season) { s.until = S.season + rint(1, 2); s.wage = r3(s.wage * rnd(1, 1.12)); if (s.skill < 5 && FM.random() < 0.15) { s.skill++; FM.addNews(S, `${s.name} has grown into his job: now a ${s.skill}-star ${FM.STAFF[s.role].label.toLowerCase()}.`, 'good'); } }
  }
  sync(T); refresh(S);
}

// ---------- facilities ----------
const COST = { train: [5, 10, 18], youth: [4, 8, 13] }, TIME = { train: 6, youth: 8, seats: 10 };
FM.FAC = { train: { label: 'Training ground', max: 3, note: 'Your players develop faster' }, youth: { label: 'Youth centre', max: 3, note: 'More and better youngsters each year, faster youth development' }, seats: { label: 'Stadium', note: 'Room for more spectators' } };
const SEAT = 0.096; // income per thousand spectators at a home match
FM.demandOf = function (S, T) { // how many thousand people would come, by the club's name, its place in the table and the mood around it
  const tab = FM.table(S, T.lg), n = tab.length, pos = tab.findIndex(r => r.id === T.id), early = Math.min(1, S.round / 6);
  return r2((6 + T.rep * 3.2) * clamp(1.02 + early * 0.22 * (0.5 - pos / (n - 1)) * 2 * 0.8, 0.8, 1.25));
};
FM.gateOf = (S, T) => r2(Math.min(T.seats, FM.demandOf(S, T)) * SEAT);
FM.facLevel = (T, k) => k === 'youth' ? T.academy || 0 : k === 'train' ? (T.fac ? T.fac.train : 0) : T.seats;
FM.facNext = function (T, k) { // { cost, weeks, to }
  if (k === 'seats') { const add = Math.max(2, Math.round(T.seats * 0.2)); return T.seats + add > 90 ? null : { cost: r2(add * 2.4), weeks: TIME.seats, to: T.seats + add }; }
  const l = FM.facLevel(T, k); return l >= 3 ? null : { cost: COST[k][l], weeks: TIME[k], to: l + 1 };
};
FM.buildFac = function (S, k) {
  const T = S.teams[S.user]; if (!T.staff || !Object.prototype.hasOwnProperty.call(FM.FAC, k)) return NO('Not possible.'); if (T.build) return NO('The builders are still busy.');
  const n = FM.facNext(T, k); if (!n) return NO('There is nothing left to improve.'); if (T.cash < n.cost) return NO('You need ' + FM.fmtM(n.cost) + ' for that.');
  pay(S, T, n.cost, 'Building: ' + FM.FAC[k].label); T.build = { k, left: n.weeks, to: n.to }; FM.save(); return YES(`Work begins. Ready in ${n.weeks} matchdays.`);
};
const upkeep = T => r3((T.fac ? T.fac.train : 0) * 0.02 + (T.academy || 0) * 0.02 + T.seats * 0.0016);
FM.clubCosts = (S, T) => ({ staff: r3((T.staff || []).reduce((s, x) => s + x.wage, 0)), upkeep: upkeep(T) });
FM.tvMoney = (S, T) => S.leagues && S.leagues[T.lg].tier === 2 ? r2(1.2 + T.rep * 0.5) : r2(3 + T.rep * 0.5);

// ---------- every matchday, for every manager ----------
FM.clubWeek = function (S, T, mine, theirs) {
  const m = S.mstat = S.mstat || { w: 0, d: 0, l: 0, trophies: [] }; m[mine > theirs ? 'w' : mine < theirs ? 'l' : 'd']++;
  if (T.build && --T.build.left <= 0) { const b = T.build; delete T.build; if (b.k === 'seats') T.seats = b.to; else if (b.k === 'youth') T.academy = b.to; else T.fac.train = b.to; FM.addNews(S, `${FM.FAC[b.k].label}: the work is finished.`, 'good'); }
  if (S.round % 8 === 7) refresh(S);
};
FM.healMul = (S, p) => { const T = S.teams[p.tid]; return T && T.staff ? 1 - 0.07 * FM.staffSkill(T, 'physio') : 1; };
FM.logResult = function (S, T, opp, a, b, name) { const k = T.book = T.book || {}, d = a - b; if (d > 0 && (!k.win || d > k.win[0] || d === k.win[0] && a > k.win[1])) k.win = [d, a, `${a}-${b} against ${opp.name}`, S.season]; if (d < 0 && (!k.loss || -d > k.loss[0])) k.loss = [-d, b, `${a}-${b} against ${opp.name}`, S.season]; };
FM.logDeal = function (S, kind, p, fee, other) { const T = S.teams[S.user], k = T.book = T.book || {}; if (fee > 0 && (!k[kind] || fee > k[kind][0])) k[kind] = [fee, 0, `${p.name}, ${FM.fmtM(fee)}${other ? (kind === 'buy' ? ' from ' : ' to ') + other.name : ''}`, S.season]; (S.moves = S.moves || []).unshift([S.season, S.round, kind, p.name, p.pos, fee, other ? other.name : '']); if (S.moves.length > 40) S.moves.length = 40; };
// Adds this season to what each player has done for the club. Before statistics are cleared and before anybody leaves.
FM.bookSeason = function (S) {
  for (const T of S.teams) if (FM.isHuman(S, T.id)) {
    const k = T.book = T.book || {}, L = T.legends = T.legends || [];
    for (const id of T.squad) { const p = S.players[id], s = p.stats; if (!s.apps || p.loan) continue; const t = p.tot = p.tot || [0, 0, S.season]; t[0] += s.apps; t[1] += s.goals;
      if (s.goals && (!k.goals || s.goals > k.goals[0])) k.goals = [s.goals, 0, `${p.name}, ${s.goals}`, S.season];
      const i = L.findIndex(x => x[6] === p.id), row = [p.name, p.pos, t[0], t[1], t[2], S.season, p.id]; if (i >= 0) L[i] = row; else L.push(row); }
    L.sort((a, b) => b[2] + b[3] * 1.5 - a[2] - a[3] * 1.5); L.splice(25);
  }
};

// ---------- the board's plan ----------
const PLAN = 3;
FM.makePlan = function (S) {
  const T = S.teams[S.user], l = S.leagues[T.lg], rank = FM.expectedRank(S, S.user), goals = [], add = (k, n, text) => goals.push({ k, n, have: 0, text, st: 0 });
  if (l.tier === 2) { if (rank <= 6) add('up', 1, 'Win promotion'); else add('top', 6, 'Finish in the top six'); }
  else if (rank <= 2) add('title', 1, `Win the ${l.name}`); else if (rank <= 6) add('top', 2, 'Qualify for the Continental Cup (top two)'); else if (rank <= 9) add('top', 6, 'Finish in the top six'); else add('stay', PLAN, 'Stay up every season');
  const more = [['youth', 3, 'Give three players of 21 or younger 12 matches in a season'], ['money', Math.round(8 + T.rep * 3), ''], ['cup', 1, `Reach the semi-final of the ${FM.NATIONS[l.nat].cup}`]];
  more[1][2] = `Have ${FM.fmtM(more[1][1])} in the bank at the end`; const i = rint(0, 2), j = (i + rint(1, 2)) % 3; add(...more[i]); add(...more[j]);
  S.plan = { from: S.season, to: S.season + PLAN - 1, goals };
};
// At the end of a season; tab: final table, went: 1 up, -1 down
function planSeason(S, pos, went) {
  const P = S.plan, T = S.teams[S.user]; if (!P) return null; const last = S.season >= P.to, out = [];
  for (const g of P.goals) {
    if (g.st) continue;
    if (g.k === 'up' && went > 0 || g.k === 'title' && pos === 1 || g.k === 'top' && pos <= g.n) g.st = 1;
    else if (g.k === 'stay') { if (went < 0) g.st = -1; else if (++g.have >= g.n) g.st = 1; }
    else if (g.k === 'youth') { g.have = Math.max(g.have, T.squad.filter(id => { const p = S.players[id]; return p.age <= 21 && p.stats.apps >= 12; }).length); if (g.have >= g.n) g.st = 1; }
    else if (g.k === 'cup') { const c = S.cups.find(c => c.nat === S.leagues[T.lg].nat), semi = c && c.rounds[3]; if (semi && semi.some(m => m.h === T.id || m.a === T.id)) g.st = 1; }
    else if (g.k === 'money' && last) g.st = T.cash >= g.n ? 1 : -1;
    if (last && !g.st) g.st = -1;
    if (g.st) { const bonus = g.st > 0 ? r2(0.8 + T.rep * 0.25) : 0; if (bonus) pay(S, T, -bonus, 'Board bonus'); S.board = clamp(S.board + (g.st > 0 ? 10 : -12), 0, 100); S.mrep = r2(clamp(S.mrep + (g.st > 0 ? 2 : -2), 0, 100)); out.push([g.text, g.st, bonus]); }
  }
  if (last || went && P.goals[0].st) S.planDone = true; // promotion or relegation changes what can be asked
  return out;
}

// ---------- the manager's name, and who wants him ----------
FM.nameOf = S => { const m = S.mrep || 0; return m >= 85 ? 'World class' : m >= 65 ? 'Continental' : m >= 45 ? 'National' : m >= 25 ? 'Regional' : 'Unknown'; };
// Before the next season is drawn. Returns what the summary screen shows.
FM.clubSeasonEnd = function (S, pos, went) {
  const T = S.teams[S.user], tier = S.leagues[T.lg].tier, exp = FM.expectedRank(S, S.user), m = S.mstat = S.mstat || { w: 0, d: 0, l: 0, trophies: [] }, cups = S.cups.filter(c => c.w === S.user);
  S.mrep = r2(clamp((S.mrep == null ? 30 : S.mrep) + clamp(exp - pos, -6, 6) * 0.9 + (pos === 1 ? (tier === 1 ? 8 : 3) : 0) + (went > 0 ? 3 : went < 0 ? -6 : 0) + cups.reduce((s, c) => s + (c.kind === 'con' ? 10 : 5), 0) + (T.rep * 7.5 - (S.mrep || 30)) * 0.04, 0, 100));
  if (pos === 1) m.trophies.push([S.season, S.leagues[T.lg].name, T.name]); for (const c of cups) m.trophies.push([S.season, c.name, T.name]);
  const plan = planSeason(S, pos, went); S.jobs = [];
  if (!S.mgrs) { // clubs that fell short of what they expected look for somebody better
    const c = S.teams.filter(t => t.id !== S.user && t.rep > T.rep + 0.4 && t.rep <= 1.2 + S.mrep / 7.2).map(t => { const tab = FM.table(S, t.lg); return [t, tab.findIndex(r => r.id === t.id) + 1 - FM.expectedRank(S, t.id) + FM.random() * 3]; }).filter(x => x[1] > 2).sort((a, b) => b[1] + b[0].rep * 0.4 - a[1] - a[0].rep * 0.4);
    S.jobs = c.slice(0, 3).map(x => x[0].id);
  }
  return plan;
};
// Everything a person needs at a club: staff, facilities, plan. Called for a new career, a new job and a new member of a league.
FM.setupClub = function (S) {
  const T = S.teams[S.user], nat = FM.natOf(S, T.id);
  if (!T.staff) { T.staff = [makeStaff(S, 'coach', T.coach || 1, nat), makeStaff(S, 'physio', 1 + T.rep / 5, nat)]; T.staff[0].skill = clamp(T.coach || 1, 1, 5); T.fac = { train: T.coach > 1 ? 1 : Math.min(2, Math.floor(T.rep / 5)) }; if (T.seats == null) T.seats = Math.round(6 + T.rep * 3.2); }
  S.deals = []; if (S.mrep == null) S.mrep = r2(clamp(8 + T.rep * 4.5, 8, 62)); S.mstat = S.mstat || { w: 0, d: 0, l: 0, trophies: [] }; S.jobs = [];
  sync(T); refresh(S); FM.makePlan(S);
};
FM.leaveClub = function (S, T) { for (const k of ['staff', 'fac', 'build', 'book', 'legends']) delete T[k]; for (const id of T.squad) { const p = S.players[id]; delete p.tot; delete p.listed; delete p.ll; delete p.focus; } T.listed = []; T.coach = Math.max(1, T.coach || 1); };
FM.clubSummer = function (S, T) { if (T.staff) staffSummer(S, T); if (!S.plan || S.planDone || S.season > S.plan.to) { delete S.planDone; FM.makePlan(S); FM.addNews(S, `The board's plan until season ${S.plan.to}: ${S.plan.goals.map(g => g.text.toLowerCase().replace(/€/g, '€')).join('; ')}.`, 'info'); } };
// Turns a career with a world into one with contracts, staff and plans. Safe to call on any save.
FM.deepen = function (S) {
  if (!S.leagues || S.deep) return false; S.deep = 1; FM.startContracts(S);
  I().eachManager(S, () => FM.setupClub(S)); return true;
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
