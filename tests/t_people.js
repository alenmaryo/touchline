// Personality, morale, development, positions, mentoring, weather: node tests/t_people.js
const assert = require('assert');
for (const f of ['data', 'pool', 'people', 'world', 'scout', 'deals', 'club', 'engine', 'game']) require('../' + f + '.js');
const FM = globalThis.FM, store = {};
globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const run = m => { while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); m.step(); } return m; };
const week = S => { const prep = FM.prepareUserMatch(S); FM.finishMatchday(S, prep, run(prep.match).result()); };
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
// a talent followed for one season of weeks, without matches
const grow = (o, weeks) => { const S = FM.makeWorld(0, 'x', { seed: 5 }); return FM.withRng(S, () => { const out = []; for (let i = 0; i < 40; i++) { const p = FM.makePlayer(S, 'CM', 60, 18); p.pot = 80; p.h = [11, 11, 11, 11, 11, 11]; p.mw = 0.5; Object.assign(p, JSON.parse(JSON.stringify(o))); p.tid = -1; S.players = { [p.id]: p }; S.teams = []; const a = p.ovr; for (let w = 0; w < (weeks || 30); w++) { p.mw = o.mw == null ? 0.5 : o.mw; FM.peopleWeek(S, {}); } out.push(p.ovr - a); } return avg(out); }); };

t('every player has a personality, also after loading an old career', () => {
  store['touchline-save-v1'] = require('zlib').gunzipSync(require('fs').readFileSync(__dirname + '/save-v1.json.gz')).toString(); assert(FM.load());
  for (const S of [FM.S, FM.newGame(3, 'T')]) for (const p of Object.values(S.players)) { assert.strictEqual(p.h.length, 6); assert(p.h.every(x => x >= 1 && x <= 20)); assert(p.mor > 0 && p.xp >= 0 && FM.PERSONA_NOTE[FM.persona(p)]); assert(p.sp.every(s => FM.SPECIAL[s])); }
  week(FM.S);
});
t('development: playing time and professionalism matter, and the peak passes', () => {
  const bench = grow({ mw: 0 }), plays = grow({ mw: 0.9 }), pro = grow({ mw: 0.9, h: [19, 11, 11, 11, 11, 11] }), lazy = grow({ mw: 0.9, h: [3, 11, 11, 11, 11, 11] }), old = grow({ age: 33, pot: 60 });
  assert(bench > 0.2 && plays > bench * 1.8, bench + ' -> ' + plays); assert(pro > plays * 1.15 && lazy < plays * 0.9, [lazy, plays, pro].join()); assert(old < -0.8, 'old ' + old);
});
t('ratings stay balanced over ten seasons', () => {
  const S = FM.makeWorld(0, 'x', { seed: 9 }); S.mgrs = []; const keep = FM.commitManager, str = () => avg(S.teams.map(T => FM.teamStr(S, T))), first = str();
  for (let y = 0; y < 10; y++) { while (S.round < S.fixtures.length) FM.finishRound(S, []); FM.startNextSeason(S); for (const T of S.teams) assert(T.squad.length >= 18 && T.squad.length <= 30, 'squad ' + T.squad.length); }
  assert(Math.abs(str() - first) < 4.5, first + ' -> ' + str()); const o = S.teams.flatMap(T => FM.squadOf(S, T)); assert(o.filter(p => p.ovr >= 80).length < 30); assert(o.every(p => p.hist == null || p.hist.length <= 15));
});
t('morale follows playing time; a broken promise hurts, a kept one helps', () => {
  const S = FM.newGame(4, 'T', { seed: 3 }), T = S.teams[4], sq = FM.squadOf(S, T).sort((a, b) => b.ovr - a.ovr), star = sq[0], other = sq[1];
  star.h = [11, 15, 11, 11, 5, 5]; star.mor = other.mor = 60; star.mw = 0; other.mw = 0.95; const w = m => { for (const p of [[star, 0], [other, 90]]) p[0].lm = p[1]; FM.withRng(S, () => FM.peopleWeek(S, {})); S.round++; };
  assert(FM.talk(S, star.id, 'promise').ok); assert(star.mor > 70); assert(!FM.talk(S, star.id, 'praise').ok, 'not every week');
  for (let i = 0; i < 6; i++) w(); assert(star.mor < 45, 'broken promise ' + star.mor); assert(S.news.some(x => /did not keep it/.test(x.text)));
  for (let i = 0; i < 12; i++) w(); assert(star.wants && star.mor < 30, 'mor ' + star.mor); assert(other.mor > 60, 'other ' + other.mor); assert(S.news.some(x => /wants to leave/.test(x.text)));
  other.tk = null; other.mw = 0.9; const m0 = other.mor; assert(FM.talk(S, other.id, 'promise').ok); for (let i = 0; i < 6; i++) w(); assert(S.news.some(x => /kept your promise/.test(x.text)) && other.mor >= m0);
});
t('learning a position takes months and then counts everywhere', () => {
  const S = FM.newGame(4, 'T', { seed: 3 }), T = S.teams[4], p = FM.squadOf(S, T).find(p => p.pos === 'LB'), cb = FM.slotScore(p, 'CB');
  assert(!FM.setLearn(S, p.id, 'LB').ok && !FM.setLearn(S, p.id, 'GK').ok && !FM.setLearn(S, p.id, '__proto__').ok); assert(!FM.setLearn(S, S.teams[0].squad[0], 'CB').ok);
  assert(FM.setLearn(S, p.id, 'CB').ok); let k = 0; while (p.learn && k++ < 60) FM.withRng(S, () => FM.peopleWeek(S, {})); assert(k >= 6 && k <= 20, 'weeks ' + k); assert.deepStrictEqual(p.alt, ['CB']); assert.strictEqual(FM.fitPos(p, 'CB'), 1); assert(FM.slotScore(p, 'CB') > cb * 1.08);
});
t('a mentor changes a youngster, within the rules', () => {
  const S = FM.newGame(4, 'T', { seed: 3 }), sq = FM.squadOf(S, S.teams[4]), kid = sq[5], old = sq[6]; kid.age = 18; old.age = 31; old.xp = 60; kid.h = [4, 8, 10, 5, 10, 10]; old.h = [19, 15, 15, 17, 15, 5];
  assert(!FM.setMentor(S, old.id, kid.id).ok && !FM.setMentor(S, kid.id, kid.id).ok); assert(FM.setMentor(S, kid.id, old.id).ok); const o2 = sq[7]; o2.age = 19; assert(!FM.setMentor(S, o2.id, old.id).ok, 'one each');
  FM.withRng(S, () => { for (let i = 0; i < 44; i++) FM.peopleWeek(S, {}); }); assert(kid.h[0] >= 6, 'professionalism ' + kid.h[0]); assert(kid.h[3] > 5);
});
t('weather comes from the seed, is spread out, and the forecast is right', () => {
  const c = {}; for (let i = 0; i < 4000; i++) { const w = FM.weatherOf(i * 7919); c[w] = (c[w] || 0) + 1; } assert.strictEqual(Object.keys(c).length, 5); assert(c.clear > 1800 && c.snow > 120);
  const S = FM.newGame(4, 'T', { seed: 3 }), nf = FM.nextFixture(S), f = FM.skyOf(S, nf.round, nf.m), prep = FM.prepareUserMatch(S); assert.strictEqual(prep.match.weather, f); assert.strictEqual(run(prep.match).result().weather, f);
});
t('state and specialities change what a player does on the pitch', () => {
  const S = FM.makeWorld(0, 'x', { seed: 2, equal: true }), pr = FM.prepareSides(S, S.fixtures[0][0], 0, () => false), st = pr.hd.lineup.find(p => p.pos === 'ST'); for (const p of pr.hd.lineup.concat(pr.ad.lineup)) p.sp = [];
  const at = (edit, f, w) => { const old = JSON.stringify(st); edit(st); const m = new FM.Match(pr.hd, pr.ad, { seed: 7, weather: w || 'clear' }), ep = m.teams[0].players.find(e => e.id === st.id); ep.x = 95; ep.y = 34; const v = f(m, ep); Object.assign(st, JSON.parse(old)); return v; };
  const none = p => { p.sp = []; p.mor = 60; }, w = (sp, mor) => p => { p.sp = sp; p.mor = mor == null ? 60 : mor; }, odds = (m, e) => m.shotOdds(e, 10, 3), corner = (m, e) => { m.cornerT = m.t; return m.shotOdds(e, 10, 3); }, free = (m, e) => { m.setPiece = 'free'; return m.shotOdds(e, 22, 5); };
  assert(at(w([], 95), odds) > at(w([], 10), odds) * 1.02); assert(at(w(['air']), corner) > at(none, corner) * 1.3); assert(at(w(['dead']), free) > at(none, free) * 1.5);
  assert(at(w(['quick']), (m, e) => e.pac) > at(none, (m, e) => e.pac) * 1.05); assert(at(w(['strong']), (m, e) => e.phy, 'rain') > at(w(['strong']), (m, e) => e.phy, 'clear')); assert(at(w(['tech']), (m, e) => e.dri, 'rain') < at(none, (m, e) => e.dri, 'rain'));
});
t('results stay in the usual range', () => {
  let g = 0; for (let i = 0; i < 200; i++) { const S = FM.makeWorld(0, 'x', { seed: i, equal: true }), pr = FM.prepareSides(S, S.fixtures[0][0], 0, () => false), m = run(new FM.Match(pr.hd, pr.ad, { seed: i })); g += m.teams[0].score + m.teams[1].score; } assert(g / 200 > 1.9 && g / 200 < 3, 'goals ' + g / 200);
});
console.log(n + ' tests passed');
