// Assertion tests: node tests/run.js   (uses a seeded RNG so failures are reproducible)
const assert = require('assert');
let seed = 12345; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
require('../data.js'); require('../pool.js'); require('../people.js'); require('../world.js'); require('../scout.js'); require('../deals.js'); require('../club.js'); require('../engine.js'); require('../game.js');
const FM = globalThis.FM;
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };

t('buy free agent then quick-sell never makes a profit', () => {
  const S = FM.newGame(3, 'T'); const u = S.teams[S.user];
  const p = Object.values(S.players).find(x => x.tid === -1);
  const cash0 = u.cash, ask = FM.askPrice(S, p);
  assert(FM.makeOffer(S, p.id, ask).ok);
  assert(FM.quickSell(S, p.id).ok);
  assert(u.cash <= cash0 + 1e-6, 'cash grew: ' + (u.cash - cash0));
});

t('half-time and full-time clear pending restarts', () => {
  for (let k = 0; k < 40; k++) {
    const S = FM.newGame(3, 'T'); const prep = FM.prepareUserMatch(S), m = prep.match;
    let guard = 0;
    while (m.state !== 'ended' && guard++ < 100000) {
      if (m.state === 'halftime') { assert.strictEqual(m.onResume, null); assert(!m.penPending); m.startSecondHalf(); }
      m.step();
    }
    assert.strictEqual(m.state, 'ended'); assert.strictEqual(m.onResume, null); assert(!m.penPending);
  }
});

t('saved shots stay in play (not every rebound is a corner)', () => {
  let saves = 0, corners = 0;
  for (let k = 0; k < 80; k++) {
    const S = FM.newGame(k % 12, 'T'); const m = FM.prepareUserMatch(S).match;
    while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); }
    for (const T of m.teams) { saves += T.stats.saves; corners += T.stats.corners; }
  }
  assert(saves > 20, 'too few saves: ' + saves);
  assert(corners < saves * 0.9, `corners ${corners} vs saves ${saves}`);
});

t('AI injuries last the full number of matches', () => {
  const S = FM.newGame(3, 'T'); const prep = FM.prepareUserMatch(S);
  const other = S.fixtures[S.round].find(f => f !== prep.fixture);
  const p = S.players[S.teams[other.h].squad[0]]; p.inj = 1;
  const m = prep.match; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); }
  FM.finishMatchday(S, prep, m.result());
  assert.strictEqual(p.inj, 0);
});

t('save/load round-trips and rejects other save versions', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const S = FM.newGame(5, 'Saver'); assert(FM.save()); FM.S = null; assert(FM.load()); assert.strictEqual(FM.S.manager, 'Saver');
  const bad = JSON.parse(FM.serialize()); bad.v = 99; assert.strictEqual(FM.load(JSON.stringify(bad)), false);
  globalThis.localStorage = { getItem() { return null; }, setItem() { throw new Error('quota'); }, removeItem() {} };
  assert.strictEqual(FM.save(), false);
});

// ---- real-player pool (synthetic names only) ----
const { convert, valueToOvr } = require('../tools/convert-transfermarkt.js');
function fakeCSV(n) {
  const subs = ['Goalkeeper', 'Centre-Back', 'Left-Back', 'Right-Back', 'Defensive Midfield', 'Central Midfield', 'Attacking Midfield', 'Left Winger', 'Right Winger', 'Centre-Forward'];
  const out = ['player_id,name,last_season,date_of_birth,sub_position,position,current_club_domestic_competition_id,market_value_in_eur'];
  for (let i = 0; i < n; i++) out.push([i, `"Pl${[...String(i)].map(d => 'abcdefghij'[d]).join('')}, Testson"`, 2026, `${1990 + (i % 15)}-05-01`, subs[i % subs.length], 'Midfield', i % 3 ? 'GB1' : 'XX9', Math.round(100000 * Math.exp((i % 40) / 6))].join(','));
  out.push('900,Retired Guy,2015,1980-01-01,Centre-Back,Defender,GB1,5000000');
  return out.join('\n');
}
const poolJSON = () => convert(fakeCSV(700), { leagues: ['GB1'], now: '2026-12-01', top: 400 });

t('converter: parses quotes, filters league/inactive, maps positions and ratings', () => {
  const j = poolJSON();
  assert.strictEqual(j.format, 'touchline-pool'); assert(j.players.length > 100);
  assert(j.players.every(p => p.name !== 'Retired Guy' && p.ovr >= 40 && p.ovr <= 94));
  assert(j.players.some(p => /^Pl[a-j]+, Testson$/.test(p.name)), 'quoted names with commas survive');
  assert(valueToOvr(100) > valueToOvr(5) && valueToOvr(5) > valueToOvr(0.3));
});

t('pool validation rejects bad files and cleans names', () => {
  assert.strictEqual(FM.poolValidate({}).ok, false);
  assert.strictEqual(FM.poolValidate({ format: 'touchline-pool', version: 1, players: [{ name: 'A', pos: 'ST', ovr: 70 }] }).ok, false);
  const j = poolJSON(); j.players.push({ name: '<script>alert(1)</script>', pos: 'ST', ovr: 99, age: 20 }, { name: 'Bad Pos', pos: 'XX', ovr: 70 }, { name: 'Low Ovr', pos: 'ST', ovr: 5 });
  const v = FM.poolValidate(j); assert(v.ok); assert(v.rejected >= 2);
  assert(v.pool.players.every(p => !/[<>]/.test(p.name)));
});

t('new career with a pool uses real names, keeps league balance and is saved/loaded', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  assert(FM.poolSet(poolJSON()).ok);
  FM.pool = null; assert(FM.poolLoad(), 'pool reloads from storage');
  const S = FM.newGame(3, 'T', { usePool: true });
  const real = Object.values(S.players).filter(p => p.name.includes('Testson'));
  assert(real.length > 150, 'real players used: ' + real.length);
  const q = S.teams.map(T => T.squad.map(id => S.players[id].ovr).sort((a, b) => b - a).slice(0, 11).reduce((a, b) => a + b, 0) / 11);
  // averaged over several careers: a single one can land a little under the typical gap of 6
  let gap = 0; for (let i = 0; i < 10; i++) { const W = FM.makeWorld(3, 'T', { usePool: true }), str = T => FM.squadOf(W, T).map(p => p.ovr).sort((a, b) => b - a).slice(0, 11).reduce((a, b) => a + b, 0) / 11; gap += (str(W.teams[0]) - str(W.teams[11])) / 10; }
  assert(gap > 5, 'strongest club is clearly stronger than weakest: ' + gap);
  assert(Math.max(...q) < 90 && Math.min(...q) > 45, 'ratings stay in range: ' + q.map(x => x.toFixed(0)));
  for (const T of S.teams) assert(T.squad.length === 22 && T.lineup.filter(Boolean).length === 11);
  assert(new Set(Object.values(S.players).map(p => p.name)).size === Object.keys(S.players).length, 'names are unique');
  assert.strictEqual(S.realPlayers, true);
  const off = FM.newGame(3, 'T'); assert.strictEqual(Object.values(off.players).filter(p => p.name.includes('Testson')).length, 0);
  assert(FM.save() && FM.load());
  FM.poolClear(); assert.strictEqual(FM.pool, null);
});

t('a pool career plays through two seasons', () => {
  FM.poolSet(poolJSON());
  const S = FM.newGame(1, 'T', { usePool: true });
  for (let s = 0; s < 2; s++) {
    for (let r = 0; r < FM.ROUNDS; r++) { const prep = FM.prepareUserMatch(S), m = prep.match; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } FM.finishMatchday(S, prep, m.result()); if (S.phase === 'sacked') return; }
    FM.startNextSeason(S);
  }
  FM.poolClear();
});

t('two-season smoke run', () => {
  const S = FM.newGame(2, 'T');
  for (let s = 0; s < 2; s++) {
    for (let r = 0; r < FM.ROUNDS; r++) { const prep = FM.prepareUserMatch(S), m = prep.match; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } FM.finishMatchday(S, prep, m.result()); if (S.phase === 'sacked') return; }
    FM.startNextSeason(S);
  }
});
t('released players cannot be re-signed in the same season', () => {
  const S = FM.newGame(5, 'T'), U = S.teams[5], p = S.players[U.squad.find(i => S.players[i].pos === 'CM')];
  assert(FM.quickSell(S, p.id).ok); assert(!FM.makeOffer(S, p.id, FM.askPrice(S, p)).ok);
});

t('bids for a player bought this season are capped', () => {
  const S = FM.newGame(5, 'T'), fa = Object.values(S.players).filter(p => p.tid === -1).sort((a, b) => b.value - a.value)[0];
  const ask = FM.askPrice(S, fa); assert(FM.makeOffer(S, fa.id, ask).ok); FM.toggleList(S, fa.id);
  for (let i = 0; i < 12 && !S.inbox.some(b => b.pid === fa.id); i++) { const prep = FM.prepareUserMatch(S), m = prep.match; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } FM.finishMatchday(S, prep, m.result()); }
  for (const b of S.inbox.filter(b => b.pid === fa.id)) assert(b.amount <= Math.max(ask * 1.25, ask + 0.5) + 0.05, 'bid ' + b.amount + ' paid ' + ask);
});

t('bids are cleared at season start and a blocked bid is kept', () => {
  const S = FM.newGame(5, 'T'), U = S.teams[5], gk = U.squad.find(i => S.players[i].pos === 'GK');
  S.inbox.push({ id: 900, pid: gk, from: 0, amount: 1, exp: 5 });
  assert(!FM.answerBid(S, 900, true).ok); assert(S.inbox.some(b => b.id === 900));
  S.round = FM.ROUNDS; FM.startNextSeason(S); assert.strictEqual(S.inbox.length, 0);
});

t('empty line-up slots survive save and load', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const S = FM.newGame(5, 'T'); S.teams[3].lineup[4] = null; FM.save(); assert(FM.load()); assert.strictEqual(FM.S.teams[3].lineup[4], null);
});

t('opponent adjustment follows the result', () => {
  assert(FM.oppAdj(10, 3, 0) > 0); assert.strictEqual(FM.oppAdj(-10, 3, 0), 0);
  assert(FM.oppAdj(-10, 0, 1) < 0); assert.strictEqual(FM.oppAdj(10, 0, 1), 0);
});

t('training stops at potential', () => {
  const S = FM.newGame(5, 'T'), U = S.teams[5], y = S.players[U.squad[3]]; y.age = 22; y.pot = y.ovr; U.intensity = 'high'; U.coach = 5;
  for (let i = 0; i < 10; i++) { const prep = FM.prepareUserMatch(S), m = prep.match; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } FM.finishMatchday(S, prep, m.result()); }
  assert(y.ovr <= y.pot, y.ovr + ' > ' + y.pot);
});
t('key moments freeze the match and resume after the shot', () => {
  const S = FM.newGame(0, 'T'), prep = FM.prepareUserMatch(S), m = prep.match; m.opts.moments = true;
  let n = 0;
  while (m.state !== 'ended') {
    if (m.state === 'halftime') m.startSecondHalf();
    if (m.state === 'moment') { n++; assert(m.moment.c.side === prep.userSide && !m.setPiece); const t = m.t; m.step(); assert.strictEqual(m.t, t, 'clock must not run during a moment'); m.resolveMoment(n % 2 ? { x: 0.8, h: 0.4, power: 0.7 } : null); assert.strictEqual(m.state, 'play'); continue; }
    m.step();
  }
  assert(n >= 1 && n <= 9, 'moments ' + n);
  const m2 = FM.prepareUserMatch(FM.newGame(1, 'T')).match; let g = 0; while (m2.state !== 'ended' && g++ < 90000) { if (m2.state === 'halftime') m2.startSecondHalf(); assert(m2.state !== 'moment'); m2.step(); }
});
console.log(n + ' tests passed');
