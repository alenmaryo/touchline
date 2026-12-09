// Assertion tests: node tests/run.js   (uses a seeded RNG so failures are reproducible)
const assert = require('assert');
let seed = 12345; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
require('../data.js'); require('../engine.js'); require('../game.js');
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
  for (let k = 0; k < 10; k++) {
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

t('two-season smoke run', () => {
  const S = FM.newGame(2, 'T');
  for (let s = 0; s < 2; s++) {
    for (let r = 0; r < FM.ROUNDS; r++) { const prep = FM.prepareUserMatch(S), m = prep.match; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } FM.finishMatchday(S, prep, m.result()); if (S.phase === 'sacked') return; }
    FM.startNextSeason(S);
  }
});
console.log(n + ' tests passed');
