// Draft: every club starts empty and picks from a common pool, in snake order and under a spending cap.
// mode 'snake': the whole pool is open. mode 'sets': small sets are dealt one after another, everybody picks from the open one.
(function (G) {
'use strict';
const FM = G.FM, { rint, pick, randn, clamp } = FM, I = FM.internal;
const ROUNDS = 16, MID_ROUNDS = 3;
const NEED = { GK: 2, CB: 3, LB: 1, RB: 1, DM: 1, CM: 3, AM: 1, LW: 1, RW: 1, ST: 2 }; // 16 players that cover every formation
const BAG = Object.entries(NEED).flatMap(([p, n]) => Array(n).fill(p));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rint(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const r2 = x => Math.round(x * 100) / 100;

FM.draftCost = p => p.value;
// first: the opening draft, which replaces every squad. Otherwise the smaller mid-season draft.
FM.startDraft = function (S, mode, first) {
  const n = S.teams.length, rounds = first ? ROUNDS : MID_ROUNDS;
  if (first) { S.players = {}; S._names = null; for (const T of S.teams) { T.squad = []; T.lineup = new Array(11).fill(null); T.listed = []; } }
  const per = Math.max(1, Math.floor(16 / n)), dealt = mode === 'sets' ? Math.ceil(rounds / per) : 1;
  const size = mode === 'sets' ? n * per + 4 : Math.ceil(n * rounds * 1.5), sets = [];
  let bag = [];
  for (let s = 0; s < dealt; s++) {
    const set = [];
    for (let i = 0; i < size; i++) {
      if (!bag.length) bag = shuffle(BAG.slice());
      const p = FM.makePlayer(S, bag.pop(), clamp(Math.round(65 + randn() * 7), 48, 84)); S.players[p.id] = p; set.push(p.id);
    }
    sets.push(set);
  }
  const all = sets.flat().map(id => FM.draftCost(S.players[id])).sort((a, b) => b - a).slice(0, n * rounds);
  const order = first ? shuffle(S.teams.map(T => T.id)) : FM.table(S).map(r => r.id).reverse(); // mid-season: the last club picks first
  S.draft = { mode, first: !!first, rounds, per, order, n: 0, sets, cap: r2(Math.ceil(all.reduce((a, b) => a + b, 0) / n)), spent: {}, picks: [] };
  S.phase = 'draft';
};
FM.draftTurn = S => { const d = S.draft, n = d.order.length, r = Math.floor(d.n / n), k = d.n % n; return d.n >= n * d.rounds ? null : { round: r, tid: d.order[r % 2 ? n - 1 - k : k], set: d.mode === 'sets' ? Math.floor(r / d.per) : 0 }; };
FM.draftOpen = function (S) { const t = FM.draftTurn(S); if (!t) return []; const gone = new Set(S.draft.picks.map(x => x[1])); return S.draft.sets[t.set].filter(id => !gone.has(id)); };
FM.draftLeft = (S, tid) => S.draft.rounds - S.draft.picks.filter(x => x[0] === tid).length;
// Money for the next pick: what is left, minus a small reserve for each pick after it.
FM.draftMax = (S, tid) => r2(S.draft.cap - (S.draft.spent[tid] || 0) - 0.5 * (FM.draftLeft(S, tid) - 1));
FM.draftCan = function (S, tid, pid) {
  const t = FM.draftTurn(S); if (!t || t.tid !== tid) return 'It is not your turn.';
  const open = FM.draftOpen(S); if (!open.includes(pid)) return 'He is not available.';
  const max = FM.draftMax(S, tid), cost = id => FM.draftCost(S.players[id]);
  if (cost(pid) <= max) return null;
  return cost(pid) <= Math.min(...open.map(cost)) ? null : 'You cannot afford him: ' + FM.fmtM(Math.max(0, max)) + ' at most for this pick.'; // the cheapest one is always allowed
};
FM.draftPick = function (S, tid, pid) {
  const err = FM.draftCan(S, tid, pid); if (err) return { ok: false, msg: err };
  const p = S.players[pid], d = S.draft; I.addToTeam(S, S.teams[tid], p);
  d.spent[tid] = r2((d.spent[tid] || 0) + FM.draftCost(p)); d.picks.push([tid, pid]); d.n++;
  if (!FM.draftTurn(S)) finish(S);
  return { ok: true, msg: p.name + ' joins ' + S.teams[tid].name + '.' };
};
// The pick a computer manager makes, also used when somebody's time runs out.
FM.draftAuto = function (S, tid) {
  const T = S.teams[tid], have = {}; for (const id of T.squad) { const q = S.players[id].pos; have[q] = (have[q] || 0) + 1; }
  const left = FM.draftLeft(S, tid), pace = Math.max(1, FM.draftMax(S, tid) / left), can = FM.draftOpen(S).filter(id => !FM.draftCan(S, tid, id)).map(id => S.players[id]);
  const score = p => { const miss = S.draft.first ? NEED[p.pos] - (have[p.pos] || 0) : 0, c = FM.draftCost(p); return p.ovr + (p.pot - p.ovr) * 0.15 + (miss > 0 ? 7 + (have[p.pos] ? 0 : 3) : S.draft.first ? -14 : 0) - (p.pos === 'GK' && have.GK ? 4 : 0) - Math.max(0, c / pace - 1.8) * 6; };
  let best = null, bs = -1e9; for (const p of can) { const s = score(p); if (s > bs) { bs = s; best = p; } }
  return best && best.id;
};
function finish(S) {
  const d = S.draft; S.phase = 'season';
  for (const T of S.teams) {
    if (d.first) { I.fillSquad(S, T); T.squad.forEach(id => { S.players[id].num = 0; }); FM.squadOf(S, T).sort((a, b) => b.ovr - a.ovr).forEach(p => { I.assignNum(S, T, p); }); }
    if (d.first || !FM.isHuman(S, T.id)) T.lineup = FM.autoPick(S, T, T.formation).ids;
  }
  if (d.first) FM.setExpectations(S);
  I.shout(S, d.first ? 'The draft is over. Set your line-up for the first matchday.' : 'The mid-season draft is over.', 'good');
  S.lastDraft = { first: d.first, picks: d.picks }; delete S.draft;
}
for (const k of ['startDraft', 'draftPick']) { const f = FM[k]; FM[k] = (S, ...a) => FM.withRng(S, () => f(S, ...a)); }
})(typeof globalThis !== 'undefined' ? globalThis : window);
