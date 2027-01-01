// Leagues with friends over a simulated network with delay: node tests/t_net.js
const assert = require('assert');
for (const f of ['data', 'pool', 'people', 'world', 'scout', 'deals', 'club', 'engine', 'game', 'draft', 'net']) require('../' + f + '.js');
const FM = globalThis.FM, { MpHost, MpClient, frames, joiner } = FM.net;
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };

// a virtual clock with links that deliver after a delay, in order
function world() {
  const w = { now: 1000, q: [], errors: [] };
  w.at = (ms, f) => { w.q.push([w.now + ms, w.q.length + Math.random() * 0, f]); };
  w.host = new MpHost({ now: () => w.now, onSave: () => { w.saves = (w.saves || 0) + 1; } });
  w.join = (name, delay, isHost, token) => {
    const c = { name, ev: [], toasts: [] };
    let up = true, h; const inC = joiner(1e8, o => c.cl.receive(o)), inH = joiner(65536, o => h.msg(o));
    const pipe = (dst, o) => { for (const f of frames(o)) { assert(f.length <= 14001 && /^[\x00-\x7e]*$/.test(f)); w.at(delay, () => up && dst(f)); } };
    h = w.host.connect({ send: o => pipe(inC, o), close: () => { up = false; } }, isHost);
    c.cl = new MpClient(o => pipe(inH, o), (e, d) => { c.ev.push(e); if (e === 'toast' || e === 'reject') c.toasts.push(d); }, { name, token: token || 'token-' + name + '-123' });
    c.cut = () => { up = false; h.closed(); }; c.raw = o => pipe(inH, o); c.hostMsg = h;
    c.cl.hello(); return c;
  };
  w.run = (ms, each) => {
    for (const end = w.now + ms; w.now < end;) {
      w.now += 50;
      for (;;) { let k = -1; w.q.forEach((e, i) => { if (e[0] <= w.now && (k < 0 || e[0] < w.q[k][0])) k = i; }); if (k < 0) break; const e = w.q.splice(k, 1)[0]; e[2](); }
      w.host.tick(); if (each) each();
    }
  };
  return w;
}
const same = (w, c) => { // the client's copy equals the host's league, apart from other managers' private books
  FM.commitManager(w.host.S); const S = w.host.S, V = c.cl.S, norm = o => JSON.parse(JSON.stringify(o));
  for (const k of ['players', 'reports']) assert.deepStrictEqual(norm(V[k]), norm(S[k]), c.name + ' ' + k);
  for (const k of ['teams', 'fixtures', 'lastRound']) assert.deepStrictEqual(norm(V[k]), norm(S[k]), c.name + ' ' + k);
  const m = S.mgrs.find(m => m.tid === V.user); for (const k of ['board', 'ledger', 'inbox', 'news', 'cashHist']) assert.deepStrictEqual(norm(V[k]), norm(m[k]), c.name + ' ' + k);
  assert.strictEqual(V.round, S.round); assert(V.mgrs.every(m => Object.keys(m).length === 2), 'other managers stay private');
};
const pump = cs => () => { for (const c of cs) if (c.cl.live) for (const l of c.cl.live.list) l.advance(1e6); };
function league(opts) {
  const w = world(); const a = w.join('Ana', 0, true), b = w.join('Bob', 80), c = w.join('Çağrı', 250); w.run(1000);
  a.cl.send({ t: 'opts', o: Object.assign({ size: 4, legs: 1 }, opts) }); a.cl.send({ t: 'club', i: 2 }); b.cl.send({ t: 'club', i: 7 }); w.run(600);
  a.cl.send({ t: 'begin' }); w.run(1000); return { w, a, b, c, all: [a, b, c] };
}
const ready = (w, cs) => { for (const c of cs) c.cl.send({ t: 'ready', on: true }); w.run(600); };
const playOut = (w, cs, each) => { let g = 0; while (w.host.stage === 'live' && g++ < 400) w.run(1000, () => { pump(cs)(); each && each(); }); assert.strictEqual(w.host.stage, 'hub'); w.run(1000, pump(cs)); };

t('lobby: names, clubs and settings', () => {
  const w = world(), a = w.join('Ana', 0, true), b = w.join('Bob', 100), c = w.join('Bob', 100, false, 'another-token'); w.run(500);
  assert.deepStrictEqual(w.host.members.map(m => m.name), ['Ana', 'Bob', 'Bob 3']); assert(w.host.members[0].host && !w.host.members[1].host);
  b.cl.send({ t: 'club', i: 5 }); w.run(300); c.cl.send({ t: 'club', i: 5 }); c.cl.send({ t: 'opts', o: { size: 12 } }); c.cl.send({ t: 'begin' }); w.run(300);
  assert.strictEqual(w.host.members[1].tid, 5); assert.strictEqual(w.host.members[2].tid, null, 'a club can be taken once'); assert.strictEqual(w.host.opts.size, 8); assert.strictEqual(w.host.stage, 'lobby', 'only the host starts');
  c.cut(); assert.strictEqual(w.host.members.length, 2);
  const old = w.join('Old', 0); old.raw({ t: 'hello', v: 0, token: 'xxxxxxxxxx' }); w.run(100);
});
t('three friends play a mini league to the end and always see the same matches', () => {
  const { w, a, b, c, all } = league({ equal: true }); const S = w.host.S;
  assert.strictEqual(S.teams.length, 4); assert.strictEqual(S.fixtures.length, 3); assert.strictEqual(S.mgrs.length, 3); all.forEach(x => same(w, x));
  assert.strictEqual(b.cl.S.teams[b.cl.S.user].name, FM.TEAMS[7].name); assert.strictEqual(c.cl.S.manager, 'Çağrı');
  while (S.phase === 'season') {
    ready(w, [a, b]); assert.strictEqual(w.host.stage, 'hub', 'waits for everyone'); ready(w, [c]); assert.strictEqual(w.host.stage, 'live');
    let step = 0;
    playOut(w, all, () => {
      step++; for (const x of all) { const L = x.cl.live, i = L.list.findIndex(l => l.h === x.cl.S.user || l.a === x.cl.S.user), side = L.list[i].h === x.cl.S.user ? 0 : 1, T = L.list[i].m.teams[side]; if (step % 700 === 60) { x.cl.send({ t: 'cmd', op: 'sub', a: [T.players.find(p => p.onPitch && p.role !== 'GK').id, T.benchP.length ? T.benchP[T.benchP.length - 1].id : 0] }); x.cl.send({ t: 'cmd', op: 'tac', a: { mentality: 1, press: 2 } }); } if (step === 900) x.cl.send({ t: 'cmd', op: 'form', a: '3-5-2' }); }
    });
    for (const x of all) {
      assert(!x.cl.live.desync, 'checksums agree'); assert(x.cl.live.list.every(l => l.m.state === 'ended'));
      assert.deepStrictEqual(x.cl.live.list.map(l => l.m.teams.map(T => T.score)), x.cl.live.done.score); same(w, x);
    }
    assert(all.some(x => x.cl.live.list.some(l => l.log.some(o => o[1] === 'sub'))), 'orders were given');
  }
  assert.strictEqual(S.phase, 'seasonEnd'); all.forEach(x => assert(x.cl.S.seasonSummary && x.cl.S.seasonSummary.champion != null));
  b.cl.send({ t: 'season' }); w.run(500); assert.strictEqual(S.season, 1, 'only the host starts a season'); a.cl.send({ t: 'season' }); w.run(1000); assert.strictEqual(S.season, 2); all.forEach(x => same(w, x));
});
t('leaving in the middle of a match and coming back', () => {
  const { w, a, b, c } = league(); ready(w, [a, b, c]); assert.strictEqual(w.host.stage, 'live'); w.run(40000, pump([a, b, c]));
  b.cut(); const s = w.host.live.list.find(x => x.d.h === w.host.members[1].tid || x.d.a === w.host.members[1].tid); assert(s.lm.log.some(o => o[1] === 'ai' && o[3] === true), 'the assistant takes over');
  w.run(20000, pump([a, c])); const b2 = w.join('Bob', 80, false, 'token-Bob-123'); w.run(1000, pump([a, b2, c])); assert(b2.cl.live, 'rejoins the running match'); assert.strictEqual(b2.cl.S.user, w.host.members[1].tid);
  playOut(w, [a, b2, c]); for (const x of [a, b2, c]) { assert(!x.cl.live.desync); assert.deepStrictEqual(x.cl.live.list.map(l => l.m.teams.map(T => T.score)), x.cl.live.done.score); same(w, x); }
  b2.cut(); ready(w, [a, c]); assert.strictEqual(w.host.stage, 'live', 'someone who is away does not hold up the others');
});
t('pause, speed, half-time and the ready timer', () => {
  const { w, a, b, c, all } = league({ timer: 60 }); b.cl.send({ t: 'ready', on: true }); w.run(59000); assert.strictEqual(w.host.stage, 'hub'); assert(a.cl.room.left > 0); w.run(3000); assert.strictEqual(w.host.stage, 'live', 'the timer starts the matchday');
  c.cl.send({ t: 'pause', on: true }); w.run(600); const k = w.host.live.list[0].lm.m.tick; w.run(20000); assert.strictEqual(w.host.live.list[0].lm.m.tick, k); w.run(45000); assert(w.host.live.list[0].lm.m.tick > k, 'a pause ends by itself');
  for (let i = 0; i < 4; i++) { c.cl.send({ t: 'pause', on: true }); w.run(600); c.cl.send({ t: 'pause', on: false }); w.run(600); } assert(c.toasts.some(m => /3 pauses/.test(m)));
  b.cl.send({ t: 'speed', s: 0 }); w.run(300); assert.strictEqual(w.host.live.speed, 2); a.cl.send({ t: 'speed', s: 3 }); w.run(300); assert.strictEqual(w.host.live.speed, 3);
  playOut(w, all);
});
t('transfers between friends, and only with consent', () => {
  const { w, a, b } = league(); const S = w.host.S, A = S.teams[a.cl.S.user], B = S.teams[b.cl.S.user]; let r; B.cash = A.cash = 200; w.host.changed(); w.run(500);
  const p = B.squad.map(id => S.players[id]).filter(p => p.pos === 'CM')[0], total = A.cash + B.cash;
  a.cl.call('makeOffer', [p.id, 5], x => { r = x; }); w.run(500); assert(r.ok, r.msg); assert.strictEqual(p.tid, B.id, 'an offer alone moves nobody'); assert.strictEqual(b.cl.S.inbox.length, 1); assert.strictEqual(a.cl.S.inbox.length, 0);
  b.cl.call('answerBid', [b.cl.S.inbox[0].id, false], x => { r = x; }); w.run(500); assert.strictEqual(p.tid, B.id); assert(a.cl.S.news.some(x => /rejected your offer/.test(x.text)));
  a.cl.call('makeOffer', [p.id, 12.5], () => {}); w.run(500); b.cl.call('answerBid', [b.cl.S.inbox[0].id, true], x => { r = x; }); w.run(500);
  assert(r.ok, r.msg); assert.strictEqual(p.tid, A.id); assert(A.squad.includes(p.id) && !B.squad.includes(p.id)); assert(Math.abs(A.cash + B.cash - total) < 1e-6); assert.strictEqual(A.cash, 187.5); same(w, a); same(w, b);
  const f = Object.values(S.players).find(p => p.tid === -1); a.cl.call('makeOffer', [f.id, 50], x => { r = x; }); w.run(500); assert(r.ok && f.tid === A.id);
});
t('the host refuses everything that is not the sender\'s business', () => {
  const { w, a, b, c } = league(); const S = w.host.S, before = () => { FM.commitManager(S); return JSON.stringify([S.players, S.teams, S.fixtures, S.mgrs, S.round]); }, x = before(), A = S.teams[a.cl.S.user]; let bad = 0;
  const err = console.error; console.error = () => { bad++; };
  const own = A.squad[0], junk = [null, 1, 'x', [], {}, { t: 'x' }, { t: 'constructor' }, { t: 'hello' }, { t: 'club', i: A.id }, { t: 'force' }, { t: 'begin' }, { t: 'season' }, { t: 'speed', s: 1 }, { t: 'opts', o: { timer: 60 } }, { t: 'opts' }, { t: 'setup' }, { t: 'setup', seq: 1, d: { formation: 'constructor', lineup: [] } }, { t: 'setup', seq: 2, d: null }, { t: 'cmd', op: 'sub', a: [1, 2] },
    { t: 'rpc', id: 1, op: 'quickSell', a: [own] }, { t: 'rpc', id: 2, op: 'toggleList', a: [own] }, { t: 'rpc', id: 3, op: 'setFocus', a: [own, 'pac'] }, { t: 'rpc', id: 4, op: 'makeOffer', a: [own, -5] }, { t: 'rpc', id: 5, op: 'makeOffer', a: [own, 'NaN'] }, { t: 'rpc', id: 6, op: 'makeOffer', a: [own, 1e12] }, { t: 'rpc', id: 7, op: 'startNextSeason' }, { t: 'rpc', id: 8, op: 'answerBid', a: [999, true] }, { t: 'rpc', id: 9 }, { t: 'rpc', id: 10, op: 'talk', a: [own, 'promise'] }, { t: 'rpc', id: 11, op: 'setLearn', a: [own, 'CM'] }, { t: 'rpc', id: 12, op: 'setMentor', a: [own, A.squad[1]] }, { t: 'rpc', id: 13, op: 'talk', a: ['__proto__', 'x'] }, { t: 'rpc', id: 14, op: 'setLearn', a: [S.teams[b.cl.S.user].squad.find(i => S.players[i].pos !== 'GK'), '__proto__'] }];
  for (const j of junk) b.raw(j); w.run(1500); console.error = err;
  assert.strictEqual(before(), x); assert.strictEqual(w.host.stage, 'hub'); assert.strictEqual(w.host.opts.timer, 0); assert.strictEqual(bad, 0, 'nothing threw');
  const T = S.teams[b.cl.S.user], good = T.lineup.slice(); b.raw({ t: 'setup', seq: 5, d: { formation: '4-4-2', lineup: [own, own, ...good.slice(2)], tactics: { mentality: 99, tempo: 1, x: 1 }, training: 'constructor', intensity: 'high' } }); w.run(500);
  assert.deepStrictEqual(T.lineup.slice(0, 2), [null, null]); assert.strictEqual(T.tactics.mentality, 0); assert.strictEqual(T.tactics.tempo, 1); assert.strictEqual(T.tactics.x, undefined); assert.strictEqual(T.training, 'balanced'); assert.strictEqual(T.intensity, 'high');
});
t('talks, mentors, new positions and the forecast work for a guest', () => {
  const { w, b, c } = league(); const S = w.host.S, T = S.teams[b.cl.S.user], sq = FM.squadOf(S, T).filter(p => p.pos !== 'GK'), kid = sq[0], old = sq[1]; kid.age = 19; kid.pos = 'LB'; old.age = 31; old.xp = 70; w.host.changed(); w.run(300); let r;
  b.cl.call('setLearn', [kid.id, 'CB'], x => { r = x; }); w.run(500); assert(r.ok, r.msg); b.cl.call('setMentor', [kid.id, old.id], x => { r = x; }); w.run(500); assert(r.ok, r.msg); b.cl.call('talk', [kid.id, 'promise'], x => { r = x; }); w.run(500); assert(r.ok, r.msg);
  const seen = b.cl.S.players[kid.id]; assert.deepStrictEqual([seen.learn, seen.men, seen.prom != null], [['CB', 0], old.id, true]); b.cl.call('talk', [kid.id, 'praise'], x => { r = x; }); w.run(500); assert(!r.ok); same(w, b); same(w, c);
  const nf = FM.nextFixture(b.cl.S); assert.strictEqual(b.cl.S.seed, undefined); assert.strictEqual(FM.skyOf(b.cl.S, nf.round, nf.m), FM.skyOf(S, nf.round, nf.m));
});
t('quick line-up changes on a slow line are not undone by late answers', () => {
  const { w, c } = league(); const S = c.cl.S, T = () => c.cl.S.teams[c.cl.S.user]; c.cl.sendSetup();
  T().tactics.mentality = 1; c.cl.sendSetup(); w.run(150); T().tactics.tempo = -1; c.cl.sendSetup(); w.run(150); T().tactics.width = 1; c.cl.sendSetup();
  w.run(1500, () => { assert.strictEqual(T().tactics.mentality, 1); assert.strictEqual(T().tactics.tempo, -1); assert.strictEqual(T().tactics.width, 1); }); assert.strictEqual(c.cl.pend, null); same(w, c);
});
t('a hosted league can be saved, reopened and joined late', () => {
  const { w, a, b, c } = league({ size: 6 }); ready(w, [a, b, c]); playOut(w, [a, b, c]); assert(w.saves > 0);
  const j = JSON.stringify(w.host.save()), w2 = world(); assert(j.length < 1.5e6, 'size ' + j.length); w2.host = new MpHost({ now: () => w2.now, saved: JSON.parse(j) });
  const a2 = w2.join('Ana', 0, true), b2 = w2.join('Bob', 50), d = w2.join('Deniz', 50); w2.run(500); assert.strictEqual(w2.host.S.round, 1); assert.strictEqual(a2.cl.S.user, a.cl.S.user); same(w2, a2); same(w2, b2);
  assert.strictEqual(d.cl.S.user, -1); d.cl.send({ t: 'club', i: a2.cl.S.user }); w2.run(300); assert.strictEqual(d.cl.S.user, -1); const fr = w2.host.S.teams.find(T => !FM.isHuman(w2.host.S, T.id)).id; d.cl.send({ t: 'club', i: fr }); w2.run(500); assert.strictEqual(d.cl.S.user, fr); same(w2, d);
  ready(w2, [a2, b2, d]); playOut(w2, [a2, b2, d]); same(w2, d);
});
for (const mode of ['snake', 'sets']) t('draft league (' + mode + '): order, cap, clock, full season with a second draft', () => {
  const { w, a, b, c, all } = league({ size: 6, draft: mode }), S = w.host.S; assert.strictEqual(S.phase, 'draft'); all.forEach(x => same(w, x));
  a.cl.send({ t: 'ready', on: true }); a.cl.send({ t: 'force' }); w.run(300); assert.strictEqual(w.host.stage, 'hub', 'no matches during a draft');
  let mine = 0, guard = 0, late = false;
  while (S.phase === 'draft' && guard++ < 4000) {
    const t = FM.draftTurn(S), x = all.find(x => x.cl.S.user === t.tid);
    if (x && x !== c) { w.run(400); if (S.phase !== 'draft' || FM.draftTurn(S).tid !== t.tid) continue; const open = FM.draftOpen(x.cl.S), other = all.find(y => y !== x), len = S.draft.picks.length; other.cl.send({ t: 'pick', id: open[0] }); x.cl.send({ t: 'pick', id: S.draft.picks.length ? S.draft.picks[0][1] : 1e8 }); w.run(300); assert.strictEqual(S.draft.picks.length, len, 'out of turn and taken players are refused'); const id = FM.draftAuto(x.cl.S, t.tid); x.cl.send({ t: 'pick', id }); w.run(200); assert.strictEqual(S.players[id].tid, t.tid); mine++; }
    else { if (x) late = true; w.run(1000); }
  }
  w.run(1000); assert.strictEqual(S.phase, 'season'); assert.strictEqual(mine, 32); assert(late, 'the clock picked for a manager who did nothing');
  for (const T of S.teams) { assert(T.squad.length >= 18 && T.squad.length <= 26, 'squad ' + T.squad.length); assert(T.squad.filter(id => S.players[id].pos === 'GK').length >= 2); assert(T.lineup.every(id => id != null)); }
  assert.strictEqual(new Set(S.teams.flatMap(T => T.squad)).size, S.teams.reduce((s, T) => s + T.squad.length, 0), 'nobody is in two squads');
  const str = S.teams.map(T => FM.teamStr(S, T)); assert(Math.max(...str) - Math.min(...str) < 9, 'squads are comparable: ' + str.map(x => x.toFixed(1))); all.forEach(x => same(w, x));
  let mid = 0; while (S.phase !== 'seasonEnd') { if (S.phase === 'draft') { mid++; assert(!S.draft.first); let g = 0; while (S.phase === 'draft' && g++ < 200) w.run(5000); assert.strictEqual(S.round, 3); } ready(w, all); playOut(w, all); }
  assert.strictEqual(mid, 1); all.forEach(x => same(w, x));
});
t('playing with friends leaves the career alone', () => {
  const S = FM.newGame(3, 'Solo', { seed: 1 }), j = FM.serialize(), e = FM.econShift; const { w, a, b, c } = league(); ready(w, [a, b, c]); playOut(w, [a, b, c]);
  assert.strictEqual(FM.S, S); assert.strictEqual(FM.serialize(), j); assert.strictEqual(FM.econShift, e); assert.strictEqual(FM.saveHook, undefined);
});
const x0 = S => S.teams.some(T => T.squad.length < 16);
t('shared career: two divisions, cup nights, scouts, contracts, loans and staff for everyone, over two seasons', () => {
  const w = world(), a = w.join('Ana', 0, true), b = w.join('Bob', 60), c = w.join('Cem', 120), all = [a, b, c]; w.run(600); b.cl.send({ t: 'club', i: 20 }); w.run(300); assert.strictEqual(w.host.members[1].tid, null, 'not in a quick league'); a.cl.send({ t: 'opts', o: { mode: 'career' } }); w.run(300);
  a.cl.send({ t: 'club', i: 3 }); b.cl.send({ t: 'club', i: 20 }); c.cl.send({ t: 'club', i: 5 }); w.run(600); a.cl.send({ t: 'begin' }); w.run(2000); const S = w.host.S; assert.strictEqual(S.teams.length, 24); assert.strictEqual(S.leagues.length, 2); assert.strictEqual(S.cups.length, 1); all.forEach(x => same(w, x));
  for (const x of all) { const V = x.cl.S; assert(V.plan && V.scouts.length === 1 && V.staffPool.length === 8 && V.teams[V.user].staff && V.know && V.seed === undefined); assert(Object.values(V.players).some(p => !FM.view(V, p).exact)); } assert(!S.teams[0].staff, 'computer clubs have no staff list'); assert.notStrictEqual(b.cl.S.scouts[0].id, c.cl.S.scouts[0].id);
  const call = (x, op, ...args) => { let r; x.cl.call(op, args, v => { r = v; }); w.run(600); assert(r, op + ': no answer'); return r; };
  // scouting and staff belong to one manager
  assert(call(b, 'setJob', b.cl.S.scouts[0].id, { t: 'find', nat: 0, pos: 'ST', age: 23 }).ok); assert(b.cl.S.scouts[0].job && !c.cl.S.scouts[0].job); S.teams[20].cash = S.teams[3].cash = S.teams[5].cash = 150; w.host.changed(); w.run(500); assert(call(b, 'hireStaff', b.cl.S.staffPool[0].id).ok); assert(call(b, 'buildFac', 'youth').ok && S.teams[20].build);
  // one friend buys from another: offer, yes, terms
  const p = FM.squadOf(S, S.teams[5]).find(p => p.pos !== 'GK' && FM.wouldJoin(S, p, S.teams[3]) && !p.pre); let r = call(a, 'bid', p.id, { fee: 20, sell: 10 }); assert(r.ok && r.sent, r.msg); assert.strictEqual(c.cl.S.inbox[0].off.sell, 10); assert(call(c, 'answerBid', c.cl.S.inbox[0].id, true).ok); assert.strictEqual(p.tid, 5); const d = a.cl.S.deals[0]; assert(d && d.pid === p.id && !c.cl.S.deals.length); const t0 = Object.assign({}, d.ask, { wage: d.ask.wage * 1.02 }); r = call(a, 'offerTerms', d.id, t0); assert(r.ok, r.msg); assert(p.tid === 3 && S.teams[5].cash === 170 && S.teams[3].cash < 131); all.forEach(x => same(w, x));
  // and borrows from one
  const l = FM.squadOf(S, S.teams[5]).filter(p => p.pos !== 'GK').pop(); assert(call(b, 'bid', l.id, { loan: { share: 60, opt: 0 } }).ok); assert(call(c, 'answerBid', c.cl.S.inbox[0].id, true).ok); assert(l.tid === 20 && l.loan.from === 5 && c.cl.S.teams[5].out.length === 1);
  // nonsense changes nothing
  const before = JSON.stringify(S.teams); for (const [op, ...x] of [['bid', '__proto__', {}], ['bid', p.id, { fee: 'x' }], ['offerTerms', 1, null], ['setJob', 1, { t: 'player', pid: '__proto__' }], ['buildFac', 'constructor'], ['toggleShort', 'x'], ['hireStaff', -4], ['recall', l.id], ['newJob', 1], ['deepen'], ['promoteYouth', p.id], ['terminate', S.teams[0].squad[0]]]) assert(!call(a, op, ...x).ok, op); assert.strictEqual(JSON.stringify(S.teams), before);
  let cups = 0, nights = 0, days = 0; const cs = all; while (S.season < 3 && days++ < 70) {
    if (S.phase === 'seasonEnd') { assert(S.cups[0].w != null && cs.every(x => Array.isArray(x.cl.S.seasonSummary.plan))); assert(!x0(S)); a.cl.send({ t: 'season' }); w.run(1500); cs.forEach(x => same(w, x)); continue; }
    const cup = FM.cupsDue(S).length, round = S.round; ready(w, cs); assert.strictEqual(w.host.stage, 'live'); if (cup) { cups++; nights += w.host.live.list.length; assert(/Cup/.test(a.cl.live.list[0].day)); } a.cl.send({ t: 'speed', s: 3 }); playOut(w, cs); assert.strictEqual(S.round, cup ? round : round + 1); for (const l of b.cl.live.list) assert(S.reports[l.key], l.key); assert(cs.every(x => !x.cl.live.desync)); if (days % 9 === 0) cs.forEach(x => same(w, x)); }
  assert(cups >= 3 && S.season === 3, cups + ' cup nights'); assert(S.mgrs.every(m => m.history.length === 2)); cs.forEach(x => same(w, x));
  const copy = JSON.parse(JSON.stringify(w.host.save())); const h2 = new MpHost({ saved: copy }); assert(h2.S.deep && h2.S.mgrs.length === 3);
});
console.log(n + ' tests passed');
