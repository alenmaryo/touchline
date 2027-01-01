// Countries, promotion, cups, youth, scouting: node tests/t_world.js
const assert = require('assert'), fs = require('fs'), zlib = require('zlib');
for (const f of ['data', 'pool', 'people', 'world', 'scout', 'deals', 'club', 'engine', 'game']) require('../' + f + '.js');
const FM = globalThis.FM, store = {};
globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const run = m => { while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } return m; };
const day = S => { S.board = 60; const prep = FM.prepareUserMatch(S); FM.finishMatchday(S, prep, run(prep.match).result()); };
const skip = S => { S.board = 60; FM.finishRound(S, []); }, season = S => { while (S.round < S.fixtures.length) skip(S); };
const sound = S => { for (const T of S.teams) { assert(T.squad.length >= 16 && T.squad.length <= 28, T.name + ' ' + T.squad.length); for (const id of T.squad) assert.strictEqual(S.players[id].tid, T.id); assert(T.squad.filter(id => S.players[id].pos === 'GK').length >= 1); for (const id of T.youth || []) assert(S.players[id].tid === -2 && S.players[id].yt === T.id); }
  const all = S.teams.flatMap(T => T.squad); assert.strictEqual(new Set(all).size, all.length); for (const l of S.leagues) assert.strictEqual(FM.clubsIn(S, l.id).length, 12); };
const W = (tid, seed, o) => FM.S = FM.makeWorld(tid, 'T', Object.assign({ seed, world: true }, o));

t('four countries, eight leagues, every club plays every matchday in its own league', () => {
  const S = W(14, 1); assert.strictEqual(S.teams.length, 96); sound(S); assert.strictEqual(S.fixtures.length, 22);
  for (const ms of S.fixtures) { assert.strictEqual(ms.length, 48); assert.strictEqual(new Set(ms.flatMap(m => [m.h, m.a])).size, 96); for (const m of ms) assert.strictEqual(S.teams[m.h].lg, S.teams[m.a].lg); }
  assert.strictEqual(FM.table(S).length, 12); assert(FM.table(S).some(r => r.id === 14)); assert(FM.table(S, 6).every(r => S.teams[r.id].lg === 6));
});
t('a season: titles, promotion and relegation, cups all decided, same seed same world', () => {
  const S = W(14, 2), lg = S.teams.map(T => T.lg); season(S); assert.strictEqual(S.phase, 'seasonEnd'); assert(S.cups.every(c => c.w != null)); assert.strictEqual(S.honours.length, 13);
  const tabs = S.leagues.map(l => FM.table(S, l.id)); FM.startNextSeason(S); sound(S);
  for (let i = 0; i < 8; i += 2) { for (const r of tabs[i].slice(-2)) assert.strictEqual(S.teams[r.id].lg, i + 1); for (const r of tabs[i + 1].slice(0, 2)) assert.strictEqual(S.teams[r.id].lg, i); }
  assert.strictEqual(S.teams.filter((T, i) => T.lg !== lg[i]).length, 16); const e = S.cups[4].rounds[0].flatMap(m => [m.h, m.a]).sort(), q = [0, 2, 4, 6].flatMap(i => tabs[i].slice(0, 2).map(r => r.id)).sort(); assert.deepStrictEqual(e, q);
  const S2 = W(14, 2); season(S2); FM.startNextSeason(S2); assert.strictEqual(JSON.stringify(S2.teams), JSON.stringify(S.teams));
});
t('cup ties: right number of clubs, a winner every time, penalties only after a draw', () => {
  let pens = 0, ties = 0; for (let s = 0; s < 4; s++) { const S = W(20, 30 + s); season(S); for (const c of S.cups) { assert.deepStrictEqual(c.rounds.map(r => r.length), c.kind === 'nat' ? [8, 8, 4, 2, 1] : [4, 2, 1]); let alive = null; c.rounds.forEach(r => { const ids = r.flatMap(m => [m.h, m.a]); assert.strictEqual(new Set(ids).size, ids.length); if (alive) for (const w of alive) assert(ids.includes(w)); alive = r.map(m => { ties++; if (m.pen) { pens++; assert(m.hg === m.ag && m.pen[0] !== m.pen[1]); } const w = FM.winnerOf(m); assert(w === m.h || w === m.a); return w; }); }); assert.strictEqual(alive[0], c.w); } }
  assert(pens > ties * 0.12 && pens < ties * 0.5, pens + ' of ' + ties);
});
t('your cup matches run in the engine, with a shoot-out when level, and replay the same', () => {
  let cups = 0, pens = 0; for (let s = 0; s < 14 && pens < 2; s++) { const S = W(20, 50 + s); for (let i = 0; i < 6; i++) { const nf = FM.nextFixture(S); if (!nf.cup) { skip(S); continue; }
    cups++; const at = JSON.stringify(S), a = run(FM.prepareUserMatch(S).match).result(), rng = JSON.parse(at); S.rng = rng.rng; S.teams.forEach((T, j) => { for (const k of ['formation', 'lineup', 'tactics']) T[k] = rng.teams[j][k]; }); const prep = FM.prepareUserMatch(S), b = run(prep.match).result(); assert.deepStrictEqual(a.score, b.score); assert.deepStrictEqual(a.pens, b.pens); assert.strictEqual(!!b.pens, b.score[0] === b.score[1]);
    if (b.pens) { pens++; assert(Math.abs(b.pens[0] - b.pens[1]) >= 1); assert(b.events.some(e => e.type === 'pens')); }
    const r = S.round, key = FM.reportKey(S, nf.round, nf.m); FM.finishMatchday(S, prep, b); assert.strictEqual(S.round, r, 'the league waits'); assert(nf.m.done && S.reports[key]); assert(S.lastRound[0].cup); break; } }
  assert(cups >= 5 && pens >= 1, cups + ' ' + pens);
});
t('league tables ignore cup results', () => { const S = W(20, 77); for (let i = 0; i < 8; i++) skip(S); for (const l of S.leagues) for (const r of FM.table(S, l.id)) assert.strictEqual(r.p, S.round); });
t('youth: intake, promotion to the first team, release, and out at 20', () => {
  const S = W(3, 5); while (S.round < FM.INTAKE) skip(S); const T = S.teams[3], y = T.youth.slice(); assert(y.length >= 3 && y.length <= 6); assert(!FM.marketAll(S, {}).some(p => p.tid === -2)); assert(!FM.makeOffer(S, y[0], 99).ok);
  const p = S.players[y[0]]; assert(p.age <= 17 && p.pot > p.ovr); assert(FM.promoteYouth(S, y[0]).ok && p.tid === 3 && T.squad.includes(p.id)); assert(!FM.promoteYouth(S, y[0]).ok && !FM.promoteYouth(S, T.squad[0]).ok); assert(FM.releaseYouth(S, y[1]).ok && S.players[y[1]].tid === -1);
  S.players[y[2]].age = 19; const o = S.players[y[2]].ovr; season(S); assert(S.players[y[2]].ovr >= o); FM.startNextSeason(S); assert(!T.youth.includes(y[2])); sound(S);
  let best = 0; for (let s = 0; s < 6; s++) { const X = W(3, 200 + s); X.teams[3].academy = s % 2 ? 3 : 0; while (X.round < FM.INTAKE) skip(X); const v = X.teams[3].youth.reduce((a, i) => a + X.players[i].pot, 0) / X.teams[3].youth.length; best += s % 2 ? v : -v; } assert(best > 6, 'academy ' + best);
});
t('hidden ratings: ranges hold the truth, shrink with scouting and leak nothing in searches', () => {
  const S = W(3, 9); let unk = 0, w0 = 0; const far = [];
  for (const p of Object.values(S.players)) { const v = FM.view(S, p); if (p.tid === 3) { assert(v.exact); continue; } assert(!v.exact); if (!v.ovr) { unk++; far.push(p); } else { assert(v.ovr[0] <= p.ovr && p.ovr <= v.ovr[1]); w0 += v.ovr[1] - v.ovr[0]; } if (v.pot) assert(v.pot[0] <= p.pot && p.pot <= v.pot[1], v.pot + ' ' + p.pot); }
  assert(unk > 900, 'unknown ' + unk); const list = FM.marketAll(S, { sort: 'ovr' }); for (let i = 1; i < list.length; i++) assert(FM.view(S, list[i - 1]).mid >= FM.view(S, list[i]).mid); assert(FM.marketAll(S, { minOvr: 60 }).every(p => FM.view(S, p).ovr));
  const p = far[0]; assert(FM.setJob(S, S.scouts[0].id, { t: 'player', pid: p.id }).ok); for (let i = 0; i < 5; i++) skip(S); const v = FM.view(S, p); assert(v.ovr && v.k >= 60 && v.ovr[1] - v.ovr[0] <= 8, JSON.stringify(v)); assert(S.reps.some(r => r.pids.includes(p.id))); assert.strictEqual(S.scouts[0].job, null);
  S.fog = false; assert(FM.view(S, far[1]).exact);
});
t('scouts: search, country, opponent, hiring', () => {
  const S = W(3, 10), id = S.scouts[0].id; S.teams[3].cash = 50; const x = S.scoutPool[2]; assert(FM.hireScout(S, x.id).ok && S.scouts.length === 2); assert(!FM.hireScout(S, x.id).ok); assert(FM.setJob(S, id, { t: 'find', nat: 2, pos: 'ST', age: 23 }).ok); FM.setJob(S, x.id, { t: 'opp' });
  for (let i = 0; i < 5; i++) skip(S); const f = S.reps.find(r => /^Found/.test(r.title)); assert(f && f.pids.length); for (const i of f.pids) { const p = S.players[i]; assert(p.pos === 'ST' && p.age <= 23); }
  assert(S.reps.filter(r => /^Next opponent/.test(r.title)).length >= 4); FM.setJob(S, id, { t: 'nat', nat: 1 }); const know = Object.keys(S.know).length; for (let i = 0; i < 7; i++) skip(S); assert(Object.keys(S.know).length > know + 20); assert(S.reps.some(r => /^News from Solmara/.test(r.title)));
  assert(FM.toggleShort(S, f.pids[0]).ok && S.short.length === 1); assert(FM.fireScout(S, id).ok && !FM.fireScout(S, x.id).ok);
});
t('stars do not join small clubs', () => { const S = W(23, 11), star = FM.squadOf(S, S.teams[0]).sort((a, b) => b.ovr - a.ovr)[0]; S.teams[23].cash = 500; const r = FM.makeOffer(S, star.id, 400); assert(!r.ok && /not interested/.test(r.msg)); });
t('an old career opens up to the world at the next season; friends\' leagues stay as they are', () => {
  delete store['touchline-save-v2']; store['touchline-save-v1'] = zlib.gunzipSync(fs.readFileSync(__dirname + '/save-v1.json.gz')).toString(); assert(FM.load()); const S = FM.S, me = S.user, name = S.teams[me].name; assert(!S.leagues); season(S); FM.startNextSeason(S);
  assert.strictEqual(S.teams.length, 96); assert.strictEqual(S.teams[me].name, name); assert.strictEqual(S.teams[me].lg, 0); sound(S); season(S); FM.startNextSeason(S); sound(S); assert(FM.load(FM.serialize())); const f = FM.exportSave(); assert(FM.importSave(f).ok); assert(!FM.importSave(f.replace('"lg":0', '"lg":77')).ok);
  const M = FM.makeWorld(0, 'x', { seed: 1 }); season(M); FM.startNextSeason(M); assert(!M.leagues && M.teams.length === 12);
});
t('losing your job and taking over another club works in the middle of a season', () => { const S = W(3, 12); for (let i = 0; i < 6; i++) skip(S); FM.newJob(S, 17); assert.strictEqual(S.user, 17); assert(FM.table(S).some(r => r.id === 17)); day(S); season(S); FM.startNextSeason(S); sound(S); });
t('real players fill the first divisions first', () => {
  const pos = FM.POS_ORDER, rows = Array.from({ length: 1500 }, (_, i) => ({ name: 'Real ' + String.fromCharCode(65 + i % 26) + String.fromCharCode(97 + (i / 26 | 0) % 26) + String.fromCharCode(97 + (i / 676 | 0)), pos: pos[i % 10], ovr: 90 - (i / 60 | 0), age: 20 + i % 14 })); assert(FM.poolSet({ format: 'touchline-pool', version: 1, players: rows }).ok);
  const S = W(3, 13, { usePool: true }), real = T => T.squad.filter(i => /^Real /.test(S.players[i].name)).length; for (const T of S.teams) if (T.lg % 2 === 0) assert(real(T) >= 15, T.name + real(T)); const str = i => FM.clubsIn(S, i).reduce((a, T) => a + FM.teamStr(S, T), 0) / 12; assert(str(0) > str(1) + 4 && Math.abs(str(0) - str(2)) < 3, [0, 1, 2, 3].map(str).join()); season(S); FM.startNextSeason(S); sound(S); FM.poolClear();
});
t('ten seasons: divisions keep their distance, squads and the save stay in bounds', () => {
  const S = W(3, 14); for (let y = 0; y < 10; y++) { season(S); FM.startNextSeason(S); sound(S); } const a = i => FM.clubsIn(S, i).reduce((s, T) => s + FM.teamStr(S, T), 0) / 12; for (let i = 0; i < 8; i += 2) assert(a(i) > a(i + 1) + 3, i + ': ' + a(i) + ' ' + a(i + 1)); assert(Math.abs(a(0) - 67) < 4); assert(FM.serialize().length < 2e6, 'size'); assert(S.teams.flatMap(T => FM.squadOf(S, T)).filter(p => p.ovr >= 80).length < 75);
});
console.log(n + ' tests passed');
