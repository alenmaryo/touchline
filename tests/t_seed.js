// Seeded randomness, save format v2 and save files: node tests/t_seed.js
const assert = require('assert');
for (const f of ['data', 'pool', 'people', 'world', 'scout', 'deals', 'club', 'engine', 'game']) require('../' + f + '.js');
const FM = globalThis.FM, store = {};
globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const run = m => { while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } return m; };
const week = S => { const prep = FM.prepareUserMatch(S); FM.finishMatchday(S, prep, run(prep.match).result()); };

t('portable math matches the built-in functions', () => {
  const m = FM.math, near = (a, b) => assert(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), a + ' vs ' + b);
  for (let i = 0; i < 20000; i++) {
    const x = (Math.random() - 0.5) * 40, y = Math.random() * 90 + 1e-9, z = (Math.random() - 0.5) * 4;
    near(m.exp(z), Math.exp(z)); near(m.log(y), Math.log(y)); near(m.sin(x), Math.sin(x)); near(m.cos(x), Math.cos(x)); near(m.atan2(z, x), Math.atan2(z, x)); near(m.pow(y, z) / Math.pow(y, z), 1); near(m.hyp(x, y), Math.hypot(x, y));
  }
});
t('no unseeded randomness or browser-dependent maths in the engine', () => {
  const src = require('fs').readFileSync(__dirname + '/../engine.js', 'utf8');
  assert(!/Math\.(random|sin|cos|tan|exp|log|pow|hypot|atan2?|cbrt)\b|\*\*/.test(src));
});
t('the same seed and orders replay the same match; another seed does not', () => {
  const S = FM.newGame(3, 'T', { seed: 7 }), prep = FM.prepareSides(S, S.fixtures[0][0], 0, () => false), js = JSON.stringify([prep.hd, prep.ad]);
  const play = (seed, order) => { const [h, a] = JSON.parse(js), m = new FM.Match(h, a, { seed }); let k = 0; while (m.state !== 'ended') { if (order && k === 5000) m.setTactics(0, { mentality: 1, tempo: 1 }); if (m.state === 'halftime') m.startSecondHalf(); m.step(); k++; } return JSON.stringify(m.result()); };
  assert.strictEqual(play(42), play(42)); assert.strictEqual(play(42, true), play(42, true));
  assert.notStrictEqual(play(42), play(43)); assert.notStrictEqual(play(42), play(42, true));
});
t('two matches stepped in turns do not disturb each other', () => {
  const S = FM.newGame(3, 'T', { seed: 7 }), mk = s => { const p = FM.prepareSides(S, S.fixtures[0][1], 0, () => false); return new FM.Match(p.hd, p.ad, { seed: s }); };
  S.rng = 1; const a = mk(1); S.rng = 1; const b = mk(1); S.rng = 1; const c = mk(2);
  run(a); while (b.state !== 'ended') { if (b.state === 'halftime') b.startSecondHalf(); if (c.state === 'halftime') c.startSecondHalf(); c.step(); b.step(); }
  assert.deepStrictEqual(a.result(), b.result());
});
t('a career with a seed is reproducible, also across save and load', () => {
  const play = reload => { let S = FM.newGame(4, 'T', { seed: 99 }); for (let i = 0; i < 4; i++) { week(S); if (reload) { FM.save(); FM.S = null; assert(FM.load()); S = FM.S; } } return FM.serialize(); };
  const a = play(false); assert.strictEqual(a, play(false)); assert.deepStrictEqual(JSON.parse(play(true)), JSON.parse(a));
});
t('a v1 save made by the previous release opens and plays on', () => {
  for (const k in store) delete store[k];
  const old = require('zlib').gunzipSync(require('fs').readFileSync(__dirname + '/save-v1.json.gz')).toString();
  store['touchline-save-v1'] = old; const before = JSON.parse(old);
  assert.strictEqual(before.v, 1); assert(FM.hasSave()); assert(FM.load());
  const S = FM.S; assert.strictEqual(S.v, 2); assert.strictEqual(S.round, before.round); assert.strictEqual(S.teams[S.user].cash, before.teams[S.user].cash);
  assert.deepStrictEqual(FM.table(S).map(r => [r.id, r.pts]), FM.table(before).map(r => [r.id, r.pts]));
  week(S); assert.strictEqual(S.round, before.round + 1);
  assert.strictEqual(store['touchline-save-v1'], old, 'the old copy is untouched'); assert(store['touchline-save-v2']);
  FM.S = null; assert(FM.load()); assert.strictEqual(FM.S.round, before.round + 1, 'the new save wins');
});
t('save files round-trip; damaged and foreign files are refused', () => {
  const S = FM.newGame(5, 'Exporter'); week(S); const f = FM.exportSave(), before = FM.serialize();
  FM.newGame(1, 'Other'); assert(FM.importSave(f).ok); assert.strictEqual(FM.S.manager, 'Exporter'); assert.deepStrictEqual(JSON.parse(FM.serialize()), JSON.parse(before));
  const keep = FM.S; const edit = fn => { const o = JSON.parse(f); fn(o); return JSON.stringify(o); };
  for (const bad of ['', '{}', 'nope', '[1]', edit(o => { o.format = 'x'; }), edit(o => { o.save.v = 9; }), edit(o => { o.save.teams = []; }), edit(o => { o.save.teams[2].c1 = 'red;x'; }), edit(o => { delete o.save.players; })]) assert.strictEqual(FM.importSave(bad).ok, false);
  assert.strictEqual(FM.S, keep);
  assert(FM.importSave(edit(o => { o.save.manager = '<img src=x>'; })).ok); assert(!/[<>]/.test(FM.S.manager));
});
console.log(n + ' tests passed');
