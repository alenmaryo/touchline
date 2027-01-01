// The key moment in third person (action.js): node tests/t_action.js
const assert = require('assert');
let seed = 4242; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const f of ['data', 'pool', 'people', 'world', 'scout', 'deals', 'club', 'engine', 'action', 'game']) require('../' + f + '.js');
const FM = globalThis.FM; let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const DT = 1 / 60;
function chance(club, pick) { // the first big chance of a new match
  for (let g = 0; g < 80; g++) { const S = FM.newGame(club, 'T'), prep = FM.prepareUserMatch(S), m = prep.match; m.opts.moments = '3d'; while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); if (m.state === 'moment') { if (!pick || pick(m.moment)) return { S, prep, m }; m.resolveMoment(null); } m.step(); } }
  throw new Error('no chance found');
}
const run = (a, f, max = 2400) => { let g = 0; while (!a.done && g++ < max) { f && f(a); a.step(DT); } assert(a.done, 'the scene must end: ' + a.state); return a.report(); };
const alone = a => { for (const d of a.D) if (!d.gk) { d.x = 30; d.z = 90; d.cd = 99; } };
const rest = m => { while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); if (m.state === 'moment') m.resolveMoment(null); m.step(); } return m.result(); };
const shoot = (a, aim, power) => a => { a.in.mz = a.state === 'ready' ? -1 : 0; if (a.state === 'play') { a.in.aim = aim; a.in.charge = !a.charging || a.power < power; } };

t('the scene waits for the user, and both ends of the pitch look the same to him', () => {
  for (const side of [0, 1]) {
    const { m } = chance(3, mo => mo.c.side === side), a = new FM.Action(m), h = a.hero; for (let i = 0; i < 120; i++) a.step(DT); assert.strictEqual(a.state, 'ready'); assert.strictEqual(a.t, 0);
    assert(Math.abs(Math.hypot(h.x, h.z) - m.moment.dG) < 0.6, 'distance to goal'); assert(a.gk.z < 20 && a.gk.z < h.z + 3, 'their keeper is at this end'); const back = a.report().pos.find(p => p.id === h.id); assert(Math.hypot(back.x - h.ep.x, back.y - h.ep.y) < 3.1);
  }
});
t('he runs where he is told, faster when sprinting, and never leaves the pitch', () => {
  const far = [0, 1].map(sprint => { const { m } = chance(2, mo => mo.dG > 15), a = new FM.Action(m); alone(a); a.gk.z = 0.6; a.hero.ep.pac = 75; a.hero.max = m.maxSpd(a.hero.ep); a.hero.z = 40; a.hero.x = 0; let z = 0; for (let i = 0; i < 90; i++) { a.in.mz = -1; a.in.sprint = !!sprint; a.step(DT); } z = 40 - a.hero.z; assert(Math.hypot(a.ball.x - a.hero.x, a.ball.z - a.hero.z) < 2, 'the ball stays with him'); return z; });
  assert(far[1] > far[0] * 1.15, far.join(' ')); const { m } = chance(2), a = new FM.Action(m); alone(a); a.gk.x = 20; for (let i = 0; i < 500; i++) { a.in.mx = 1; a.in.mz = -1; a.in.sprint = true; a.step(DT); } assert(a.hero.x <= 34 && a.hero.z >= 0.4);
});
t('a shot into the corner past a beaten keeper is a goal, and the match counts it once', () => {
  const { m, prep } = chance(4, mo => mo.dG > 10), a = new FM.Action(m), T = m.teams[prep.userSide], s0 = T.score, sh = T.stats.shots, tm = m.t; alone(a); a.hero.x = 1; a.hero.z = 11; a.ball.x = 1; a.ball.z = 10.5; a.gk.x = 3; a.spread = () => 0.001; a.keeperPlan = () => {};
  const r = run(a, shoot(a, { x: -0.8, h: 0.4 }, 0.6)); assert.strictEqual(r.type + r.outcome, 'shotgoal'); m.resolveAction(r); assert.strictEqual(T.score, s0 + 1); assert.strictEqual(T.stats.shots, sh + 1); assert.strictEqual(m.state, 'play'); assert(m.t > tm && m.t < tm + 15);
  const g = m.goals[m.goals.length - 1]; assert.strictEqual(g.pid, r.hero); const res = rest(m); assert(res.score[prep.userSide] >= s0 + 1);
});
t('wide, high and against the post', () => {
  for (const [aim, want] of [[{ x: 1.6, h: 0.3 }, r => !r.wood && !r.high], [{ x: 0.2, h: 1.5 }, r => r.high], [{ x: 1.0, h: 0.3 }, r => r.wood === 'post'], [{ x: -0.3, h: 1.0 }, r => r.wood === 'bar']]) {
    const { m } = chance(5), a = new FM.Action(m); alone(a); a.hero.x = 0; a.hero.z = 12; a.ball.x = 0; a.ball.z = 11.5; a.gk.x = -3; a.spread = () => 0.0001; a.keeperPlan = () => {}; const r = run(a, shoot(a, aim, 0.6)); assert.strictEqual(r.outcome, 'miss'); assert(want(r), JSON.stringify([aim, r.wood, r.high])); m.resolveAction(r);
    const e = m.events[m.events.length - 1]; assert(m.events.slice(-2).some(x => x.type === 'miss'), e.type); if (r.wood) assert(m.events.slice(-2).some(x => /hits the/.test(x.text)));
  }
});
t('a pass hands the controls to the team-mate, and his goal gets the assist', () => {
  let ok = 0; for (let k = 0; k < 12 && !ok; k++) { const { m } = chance(k % 12), a = new FM.Action(m), from = a.hero; alone(a); a.gk.z = 0.6; const b = a.A.find(x => !x.gk && x !== from); from.x = -6; from.z = 16; a.ball.x = -6; a.ball.z = 15.5; b.x = 5; b.z = 14; for (const o of a.A) if (o !== b && o !== from) { o.x = -30; o.z = 60; } a.in.look = { x: 5, z: 14 }; a.in.mz = -0.2; a.step(DT); a.in.pass = true; let g = 0; while (a.hero === from && !a.done && g++ < 400) a.step(DT); if (a.hero !== b) continue; ok = 1;
    assert(a.passes[0].ok && a.left > 1.7); a.spread = () => 0.001; a.keeperPlan = () => {}; const r = run(a, shoot(a, { x: 0.5, h: 0.4 }, 0.6)); assert.strictEqual(r.outcome, 'goal'); const p0 = from.ep.st.passes; m.resolveAction(r); assert.strictEqual(from.ep.st.passes, p0 + 1); const g1 = m.goals[m.goals.length - 1]; assert.strictEqual(g1.pid, b.id); assert.strictEqual(g1.aid, from.id); }
  assert(ok, 'no pass arrived');
});
t('a skill move at the right moment beats most defenders, good dribblers more often', () => {
  const beat = dri => { let c = 0; for (let k = 0; k < 150; k++) { const a = new FM.Action(base.m); a.rng = k * 7919; alone(a); const d = a.D.find(x => !x.gk); a.hero.ep.dri = dri; d.ep.def = 70; d.x = a.hero.x; d.z = a.hero.z - 2; d.cd = 0.1; a.in.mz = -1; a.in.skill = true; a.step(DT * 2); if (d.stun > 0) c++; } return c / 150; };
  const base = chance(1), lo = beat(50), hi = beat(88); assert(lo > 0.45 && hi < 0.99 && hi > lo + 0.1, lo + ' ' + hi);
});
t('time runs out: play goes on with the ball at his feet', () => {
  const { m } = chance(6), a = new FM.Action(m); alone(a); a.gk.z = 0.6; a.gk.cd = 99; const r = run(a, a => { a.in.mz = a.t < 0.2 ? 1 : 0; }); assert.strictEqual(r.type, 'time'); assert(r.time > 7.9 && r.time < 9.5, r.time); m.resolveAction(r); assert.strictEqual(m.ball.owner.id, r.hero); assert.strictEqual(m.state, 'play'); rest(m);
});
t('whatever happens, the match goes on and its books stay right', () => {
  const seen = {}; for (let k = 0; k < 40; k++) { const S = FM.newGame(k % 12, 'T'), prep = FM.prepareUserMatch(S), m = prep.match; m.opts.moments = '3d'; let c = 0;
    while (m.state !== 'ended') { if (m.state === 'halftime') m.startSecondHalf(); if (m.state === 'moment') { c++; const a = new FM.Action(m, { level: ['easy', 'normal', 'hard'][k % 3] }); let w = Math.random() * 3; const aim = { x: Math.random() * 2.4 - 1.2, h: Math.random() }; const r = run(a, a => { const g = a.toGoal(a.hero); a.in.mx = g.x; a.in.mz = g.z; a.in.sprint = true; if (Math.random() < 0.01) a.in.skill = true; if (Math.random() < 0.006) a.in.pass = true; if (a.state === 'play' && a.t > w) { a.in.aim = aim; a.in.charge = !a.charging || a.power < 0.6; } else if (a.state !== 'play') a.in.charge = false; }); seen[r.type + (r.outcome || '')] = 1; for (const p of r.pos) assert(p.x >= 0.5 && p.x <= 104.5 && p.y >= 0.5 && p.y <= 67.5); m.resolveAction(r); continue; } m.step(); }
    assert(c <= 9, 'moments ' + c); const res = m.result(); for (const s of [0, 1]) { const ps = res.players.filter(p => p.side === s), st = res.stats[s]; assert.strictEqual(ps.reduce((q, p) => q + p.goals, 0), res.score[s]); assert.strictEqual(ps.reduce((q, p) => q + p.shots, 0), st.shots); assert.strictEqual(ps.reduce((q, p) => q + p.passes, 0), st.passes); assert(st.sot <= st.shots && st.passOk <= st.passes); } assert.strictEqual(res.goals.length, res.score[0] + res.score[1]); FM.finishMatchday(S, prep, res); }
  for (const k of ['shotgoal', 'shotsaved', 'shotmiss', 'shotblocked', 'tackle', 'smother', 'intercept']) assert(seen[k], 'never seen: ' + k + ' of ' + Object.keys(seen));
});
t('a foul in the box is a penalty, outside it a free kick', () => {
  for (const [z, kind] of [[10, 'pen'], [22, 'free']]) { const { m } = chance(7), a = new FM.Action(m); a.hero.x = 2; a.hero.z = z; a.ball.x = 2; a.ball.z = z; a.state = 'play'; const d = a.D.find(x => !x.gk); a.end({ type: 'foul', by: d, on: a.hero }); const f = d.ep.st.fouls; m.resolveAction(a.report()); assert.strictEqual(d.ep.st.fouls, f + 1); if (d.ep.onPitch) assert.strictEqual(m.setPiece, kind); rest(m); }
});
console.log(n + ' tests passed');
