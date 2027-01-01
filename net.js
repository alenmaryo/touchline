// Leagues with friends: rules and protocol, without any screen or network code (see mp_ui.js and tests/t_net.js).
//
// One browser hosts. MpHost owns the only real copy of the league; everyone, the host's own screen included, is an
// MpClient holding a copy that is kept up to date with patches. Clients never change the league: they send requests.
// Live matches are not streamed: each client gets the line-ups and a seed, then "advance to tick N" and the orders
// given on the way, and plays the same match in its own engine.
(function (G) {
'use strict';
const FM = G.FM;
const PROTO = 3, MAX_HUMANS = 8, SPEEDS = [8, 16, 32, 64], HT_MS = 20000, PAUSE_MS = 60000, PICK_MS = 45000, AI_PICK_MS = 600;
const { FORMATIONS } = FM;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const cleanName = s => String(s == null ? '' : s).replace(/[<>"`\u0000-\u001f]/g, '').trim().slice(0, 24) || 'Manager';
const quiet = fn => { const h = FM.saveHook; FM.saveHook = () => true; try { return fn(); } finally { FM.saveHook = h; } };

// ---------- a match everybody plays in step ----------
class LiveMatch {
  constructor(d) {
    const { hd, ad } = JSON.parse(JSON.stringify(d)); // own copies, identical on every computer
    this.h = d.h; this.a = d.a; this.seed = d.seed; this.key = d.key; this.day = d.day;
    this.m = new FM.Match(hd, ad, { seed: d.seed });
    this.log = []; this.queue = []; this.target = 0; this.sums = {}; this.applied = 0;
    for (const c of d.log || []) this.order(c);
  }
  order(c) { this.log.push(c); this.queue.push(c); }
  apply([, op, side, args]) {
    const m = this.m; this.applied++;
    if (op === 'h2') { if (m.state === 'halftime') m.startSecondHalf(); }
    else if (op === 'ai') m.teams[side].isUser = !args;
    else if (op === 'tac') m.setTactics(side, args);
    else if (op === 'form') m.setFormation(side, args);
    else if (op === 'sub') m.substitute(side, args[0], args[1]);
  }
  // Plays at most `max` ticks towards the target. Returns how many were played.
  advance(max) {
    const m = this.m; let n = 0;
    for (;;) {
      while (this.queue.length && this.queue[0][0] <= m.tick) this.apply(this.queue.shift());
      if (m.state !== 'play' || m.tick >= this.target || n >= max) return n;
      m.step(); n++;
      if (m.tick % 1000 === 0) this.sums[m.tick] = this.sum();
    }
  }
  sum() { const m = this.m; return FM.hash(m.rng, m.ball.x, m.ball.y, m.teams[0].score, m.teams[1].score); }
}

// ---------- league state as small pieces of JSON ----------
function pack(S) {
  FM.commitManager(S);
  const o = new Map(), skip = new Set(['players', 'teams', 'reports', 'fixtures', 'mgrs', 'user', 'rng', 'seed', '_names', '_aiMoved', ...FM.internal.MGR]);
  for (const id in S.players) o.set('p:' + id, JSON.stringify(S.players[id]));
  for (const T of S.teams) o.set('t:' + T.id, JSON.stringify(T));
  for (const k in S.reports) o.set('r:' + k, JSON.stringify(S.reports[k]));
  S.fixtures.forEach((f, i) => o.set('f:' + i, JSON.stringify(f)));
  for (const k in S) if (!skip.has(k) && S[k] !== undefined) o.set('k:' + k, JSON.stringify(S[k]));
  o.set('k:mgrs', JSON.stringify(S.mgrs.map(m => ({ tid: m.tid, manager: m.manager }))));
  for (const m of S.mgrs) o.set('m:' + m.tid, JSON.stringify(m));
  return o;
}
const PLACE = { p: 'players', t: 'teams', r: 'reports', f: 'fixtures' };
function applyPatch(S, set, del) {
  for (const key of del) { const t = key[0], id = key.slice(2); if (PLACE[t]) delete S[PLACE[t]][id]; else if (t === 'k') delete S[id]; }
  for (const key in set) {
    const t = key[0], id = key.slice(2), v = set[key];
    if (id === '__proto__') continue;
    if (t === 'm') { for (const k of FM.internal.MGR) S[k] = v[k]; S.user = v.tid; }
    else if (PLACE[t]) S[PLACE[t]][id] = v;
    else if (t === 'k') S[id] = v;
  }
  if (S.teams.length) for (const T of S.teams) if (T && !(/^#[0-9a-f]{6}$/i.test(T.c1) && /^#[0-9a-f]{6}$/i.test(T.c2))) { T.c1 = '#888888'; T.c2 = '#222222'; }
}

const setupOf = T => ({ formation: T.formation, lineup: T.lineup, tactics: T.tactics, training: T.training, intensity: T.intensity });
const TAC = { mentality: [-1, 1], tempo: [-1, 1], press: [0, 2], width: [-1, 1] };
function cleanTactics(t) { const o = {}; for (const k in TAC) if (t && int(t[k], TAC[k][0], TAC[k][1])) o[k] = t[k]; return o; }
function applySetup(S, T, d) {
  if (!d || !FORMATIONS[d.formation] || !Array.isArray(d.lineup) || d.lineup.length !== 11) return false;
  const seen = new Set(), own = new Set(T.squad);
  T.formation = d.formation;
  T.lineup = d.lineup.map(id => own.has(id) && !seen.has(id) ? (seen.add(id), id) : null);
  Object.assign(T.tactics, cleanTactics(d.tactics));
  if (['balanced', 'attacking', 'defending', 'passing', 'fitness'].includes(d.training)) T.training = d.training;
  if (Object.prototype.hasOwnProperty.call(FM.INTENSITY, d.intensity)) T.intensity = d.intensity;
  return true;
}

// ---------- host ----------
// league: a few evenings with FM.TEAMS, one division. career: one country, two divisions, everything a career has.
const lobbyClubs = o => o.mode === 'career' ? FM.worldClubs().filter(c => c.lg < 2) : FM.TEAMS;
// Requests in a shared career: [what it does, may it be a transfer]. Arguments arrive cleaned: whole numbers, known words, plain objects.
const id = v => int(v, 0, 1e9) ? v : -1, numb = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const offer = o => { o = o && typeof o === 'object' ? o : {}; const l = o.loan && typeof o.loan === 'object' ? { share: numb(o.loan.share), opt: numb(o.loan.opt) || 0 } : null; return l ? { loan: l } : { fee: numb(o.fee), sell: numb(o.sell) || 0, swap: o.swap == null ? null : id(o.swap) }; };
const terms = o => { o = o && typeof o === 'object' ? o : {}; return { wage: numb(o.wage), years: numb(o.years), bonus: numb(o.bonus) || 0, role: numb(o.role), rc: numb(o.rc) || 0 }; };
const job = j => { if (!j || typeof j !== 'object') return null; const nat = int(j.nat, -1, FM.NATIONS.length - 1) ? j.nat : -1; return j.t === 'opp' ? { t: 'opp' } : j.t === 'player' ? { t: 'player', pid: id(j.pid) } : j.t === 'nat' ? { t: 'nat', nat: Math.max(0, nat) } : { t: 'find', nat, pos: FM.POS_ORDER.includes(j.pos) ? j.pos : null, age: int(j.age, 16, 40) ? j.age : null }; };
const OPS = {
  bid: [(S, a) => FM.bid(S, id(a[0]), offer(a[1])), 1], approach: [(S, a) => FM.approach(S, id(a[0])), 1], offerTerms: [(S, a) => FM.offerTerms(S, id(a[0]), terms(a[1]))], dropDeal: [(S, a) => FM.dropDeal(S, id(a[0]))],
  counterBid: [(S, a) => FM.counterBid(S, id(a[0]), numb(a[1])), 1], toggleLoan: [(S, a) => FM.toggleLoan(S, id(a[0])), 1], buyOption: [(S, a) => FM.buyOption(S, id(a[0])), 1], recall: [(S, a) => FM.recall(S, id(a[0]))], terminate: [(S, a) => FM.terminate(S, id(a[0]))],
  hireStaff: [(S, a) => FM.hireStaff(S, id(a[0]))], fireStaff: [(S, a) => FM.fireStaff(S, id(a[0]))], buildFac: [(S, a) => FM.buildFac(S, String(a[0]))],
  promoteYouth: [(S, a) => FM.promoteYouth(S, id(a[0]))], releaseYouth: [(S, a) => FM.releaseYouth(S, id(a[0]))], hireScout: [(S, a) => FM.hireScout(S, id(a[0]))], fireScout: [(S, a) => FM.fireScout(S, id(a[0]))],
  setJob: [(S, a) => FM.setJob(S, id(a[0]), job(a[1]))], toggleShort: [(S, a) => S.players[id(a[0])] ? FM.toggleShort(S, a[0]) : { ok: false, msg: 'Player not found.' }]
};
const DEF_OPTS = { mode: 'league', fog: true, size: 8, legs: 1, equal: true, transfers: true, timer: 0, draft: 'off' };
class MpHost {
  // saved: what save() returned earlier, to carry on with a league. onSave is called when there is something new to keep.
  constructor(o) {
    o = o || {};
    this.onSave = o.onSave || (() => {}); this.now = o.now || (() => Date.now());
    this.S = null; this.opts = Object.assign({}, DEF_OPTS); this.members = []; this.stage = 'lobby'; this.live = null; this.deadline = 0; this.lastAdv = 0; this.lastT = this.now();
    if (o.saved) {
      const v = o.saved; this.S = FM.migrate(v.S); this.opts = Object.assign({}, DEF_OPTS, v.opts); this.stage = 'hub';
      this.members = v.members.map(m => ({ token: m.token, name: m.name, tid: m.tid, host: !!m.host, link: null, ready: false, sent: null, ack: 0 }));
      this.turn();
    }
  }
  save() { if (!this.S) return null; FM.commitManager(this.S); const S = Object.assign({}, this.S); delete S._names; delete S._aiMoved; return { v: 1, S, opts: this.opts, members: this.members.map(({ token, name, tid, host }) => ({ token, name, tid, host })) }; }
  get online() { return this.members.filter(m => m.link); }

  // link: { send(obj), close() }. Returns what the network layer has to call: { msg(obj), closed() }.
  connect(link, isHost) {
    const c = { link, me: null };
    return {
      msg: d => { try { this.receive(c, d, isHost); } catch (e) { if (typeof console !== 'undefined') console.error('mp message', d && d.t, e); } },
      closed: () => this.drop(c)
    };
  }
  drop(c) {
    const me = c.me; if (!me || me.link !== c.link) return;
    c.me = null; me.link = null; me.ready = false; me.sent = null;
    if (this.stage === 'lobby' && !me.host) this.members = this.members.filter(m => m !== me);
    this.orderAi(me, true);
    this.room(); this.checkReady();
  }
  receive(c, d, isHost) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') return c.me ? undefined : this.hello(c, d, isHost);
    const me = c.me; if (!me) return;
    const f = this['on_' + d.t]; if (f) f.call(this, me, d);
  }
  hello(c, d, isHost) {
    const no = msg => { c.link.send({ t: 'reject', msg }); };
    if (d.v !== PROTO) return no('You and the host have different versions of the game. Both of you: reload the page or update, then try again.');
    if (typeof d.token !== 'string' || d.token.length < 8 || d.token.length > 64) return no('Bad request.');
    let me = this.members.find(m => m.token === d.token);
    if (me) { const old = me.link; me.link = null; if (old) { old.send({ t: 'reject', msg: 'You joined from another window.' }); old.close(); } }
    else {
      if (this.stage === 'live') return no('A match is being played. Try again when it is over.');
      if (this.members.length >= Math.min(MAX_HUMANS, this.S ? this.S.teams.length : MAX_HUMANS)) return no('This league is full.');
      me = { token: d.token, tid: null, host: !!isHost, ready: false }; this.members.push(me);
    }
    me.name = cleanName(d.name); if (this.members.some(m => m !== me && m.name === me.name)) me.name = cleanName(me.name.slice(0, 21) + ' ' + (this.members.indexOf(me) + 1));
    me.link = c.link; me.sent = null; me.ack = 0; me.ready = false; c.me = me;
    c.link.send({ t: 'welcome', v: PROTO, name: me.name });
    if (this.S) { this.sync(me); this.orderAi(me, false); }
    this.room();
    if (this.stage === 'live') c.link.send(this.liveMsg());
  }

  // ---------- lobby ----------
  // In the lobby tid is an index into FM.TEAMS, afterwards a club of the league.
  on_club(me, d) {
    if (this.stage === 'lobby') { if (d.i === null) me.tid = null; else if (int(d.i, 0, lobbyClubs(this.opts).length - 1) && !this.members.some(m => m !== me && m.tid === d.i)) me.tid = d.i; }
    else if (this.stage === 'hub' && me.tid == null && int(d.i, 0, this.S.teams.length - 1) && !FM.isHuman(this.S, d.i)) {
      me.tid = d.i; quiet(() => FM.addManager(this.S, d.i, me.name)); this.changed();
    }
    this.room();
  }
  on_opts(me, d) {
    if (!me.host) return; const o = d.o || {}, n = this.opts;
    if ([0, 60, 120, 300].includes(o.timer)) n.timer = o.timer;
    if (this.stage === 'lobby') {
      if (['league', 'career'].includes(o.mode) && o.mode !== n.mode) { n.mode = o.mode; for (const m of this.members) if (m.tid >= lobbyClubs(n).length) m.tid = null; }
      if (typeof o.fog === 'boolean') n.fog = o.fog;
      if ([4, 6, 8, 12].includes(o.size)) n.size = o.size;
      if (o.legs === 1 || o.legs === 2) n.legs = o.legs;
      if (typeof o.equal === 'boolean') n.equal = o.equal;
      if (typeof o.transfers === 'boolean') n.transfers = o.transfers;
      if (['off', 'snake', 'sets'].includes(o.draft)) n.draft = o.draft;
    }
    this.room();
  }
  on_begin(me) {
    if (!me.host || this.stage !== 'lobby') return;
    if (this.opts.mode === 'career') return this.beginCareer();
    const n = Math.max(this.opts.size, this.members.length + this.members.length % 2), rnd = a => a[Math.floor(Math.random() * a.length)];
    const free = () => FM.TEAMS.map((_, i) => i).filter(i => !this.members.some(m => m.tid === i));
    for (const m of this.members) if (m.tid == null) m.tid = rnd(free());
    const clubs = this.members.map(m => m.tid); while (clubs.length < n) clubs.push(rnd(FM.TEAMS.map((_, i) => i).filter(i => !clubs.includes(i))));
    clubs.sort((a, b) => a - b);
    this.opts.size = n;
    quiet(() => {
      const shift = FM.econShift, S = FM.makeWorld(0, '', { clubs, legs: this.opts.legs, equal: this.opts.equal }); FM.econShift = shift;
      S.mgrs = []; S.news = []; if (!this.opts.transfers) S.noTransfers = true;
      this.members.forEach((m, i) => {
        m.tid = clubs.indexOf(m.tid);
        if (!i) { S.user = m.tid; S.mgrs.push({ tid: m.tid, manager: m.name, board: 60, cashHist: [], ledger: [], inbox: [], history: [], news: [], seasonSummary: null }); S.manager = m.name; FM.addNews(S, 'Welcome to ' + S.teams[m.tid].name + '.'); }
        else FM.addManager(S, m.tid, m.name);
      });
      if (this.opts.draft !== 'off') { S.draftMode = this.opts.draft; FM.startDraft(S, this.opts.draft, true); }
      this.S = S;
    });
    this.turn();
    this.stage = 'hub'; this.changed(); this.room();
  }

  beginCareer() {
    const all = lobbyClubs(this.opts), free = () => all.map((_, i) => i).filter(i => !this.members.some(m => m.tid === i)); this.opts.size = all.length; this.opts.draft = 'off'; this.opts.legs = 2;
    for (const m of this.members) if (m.tid == null) { const f = free(); m.tid = f[Math.floor(Math.random() * f.length)]; }
    quiet(() => {
      const shift = FM.econShift, S = FM.makeWorld(this.members[0].tid, this.members[0].name, { country: true, fog: this.opts.fog }); FM.econShift = shift;
      S.mgrs = [{ tid: S.user, manager: S.manager }]; if (!this.opts.transfers) S.noTransfers = true; this.S = S;
      this.members.slice(1).forEach(m => FM.addManager(S, m.tid, m.name)); FM.withRng(S, () => FM.deepen(S));
    });
    this.turn(); this.stage = 'hub'; this.changed(); this.room();
  }

  // ---------- draft ----------
  // Starts the clock for the club whose turn it is. Clubs without a manager at the table are picked for after a moment.
  turn() {
    const t = this.S && this.S.phase === 'draft' ? FM.draftTurn(this.S) : null;
    this.pickAt = t ? this.now() + (this.members.some(m => m.link && m.tid === t.tid) ? PICK_MS : AI_PICK_MS) : 0;
  }
  pick(tid, pid) {
    const r = quiet(() => FM.draftPick(this.S, tid, pid)); if (!r.ok) return r;
    this.turn(); this.changed(); this.room(); return r;
  }
  on_pick(me, d) {
    if (this.stage !== 'hub' || !this.S || this.S.phase !== 'draft' || me.tid == null) return;
    const r = int(d.id, 0, 1e9) ? this.pick(me.tid, d.id) : { ok: false, msg: 'Not possible.' };
    if (!r.ok) me.link.send({ t: 'toast', msg: r.msg });
  }

  // ---------- between matches ----------
  changed() { // after any change to the league: send everyone what is new for them, and keep it
    const all = pack(this.S);
    for (const m of this.online) this.sync(m, all);
    this.onSave();
  }
  sync(me, all) {
    all = all || pack(this.S); const old = me.sent || new Map(), set = [], del = [], now = new Map();
    for (const [k, v] of all) { if (k[0] === 'm' && k !== 'm:' + me.tid) continue; now.set(k, v); if (old.get(k) !== v) set.push(JSON.stringify(k) + ':' + v); }
    for (const k of old.keys()) if (!now.has(k)) del.push(k);
    const full = !me.sent; me.sent = now;
    if (full || set.length || del.length || me.ack !== me.ackSent) { me.ackSent = me.ack; me.link.send({ t: 'patch', full, ack: me.ack, del, set: JSON.parse('{' + set.join(',') + '}') }); }
  }
  room() {
    const at = this.pickAt || this.deadline, left = at ? Math.max(0, at - this.now()) : 0;
    this.members.forEach(m => m.link && m.link.send({ t: 'room', stage: this.stage, opts: this.opts, left, you: this.members.indexOf(m),
      members: this.members.map(x => ({ name: x.name, tid: x.tid, host: x.host, online: !!x.link, ready: x.ready })) }));
  }
  on_ready(me, d) {
    if (this.stage !== 'hub' || me.tid == null || this.S.phase !== 'season') return;
    me.ready = !!d.on;
    if (!this.members.some(m => m.ready)) this.deadline = 0;
    else if (this.opts.timer && !this.deadline) this.deadline = this.now() + this.opts.timer * 1000;
    if (!this.checkReady()) this.room();
  }
  checkReady() {
    if (this.stage !== 'hub' || !this.S || this.S.phase !== 'season') return false;
    const on = this.online.filter(m => m.tid != null);
    if (!on.length || !on.every(m => m.ready)) return false;
    this.startRound(); return true;
  }
  on_force(me) { if (me.host && this.stage === 'hub' && this.S.phase === 'season') this.startRound(); }
  on_season(me) {
    if (!me.host || this.stage !== 'hub' || this.S.phase !== 'seasonEnd') return;
    quiet(() => FM.startNextSeason(this.S)); this.changed(); this.room();
  }
  on_setup(me, d) {
    if (me.tid == null || !this.S || !int(d.seq, 1, 1e9)) return;
    me.ack = d.seq;
    if (this.stage === 'hub') applySetup(this.S, this.S.teams[me.tid], d.d);
    this.changed();
  }
  on_rpc(me, d) {
    const S = this.S, a = Array.isArray(d.a) ? d.a : [], reply = r => me.link && me.link.send({ t: 'rpc', id: d.id, r });
    if (me.tid == null || this.stage !== 'hub' || S.phase !== 'season') return reply({ ok: false, msg: 'Not possible right now.' });
    const p = int(a[0], 0, 1e9) ? S.players[a[0]] : null, own = p && p.tid === me.tid;
    const market = ['makeOffer', 'quickSell', 'answerBid'].includes(d.op);
    if (market && S.noTransfers) return reply({ ok: false, msg: 'Transfers are off in this league.' });
    const run = fn => quiet(() => FM.asManager(S, me.tid, fn));
    let r = { ok: false, msg: 'Not possible.' };
    if (d.op === 'makeOffer') { if (p && !own && Number.isFinite(a[1]) && a[1] >= 0) r = run(() => FM.makeOffer(S, p.id, Math.round(a[1] * 100) / 100)); }
    else if (d.op === 'quickSell') { if (own) r = run(() => FM.quickSell(S, p.id)); }
    else if (d.op === 'toggleList') { if (own) { run(() => FM.toggleList(S, p.id)); r = { ok: true }; } }
    else if (d.op === 'answerBid') r = run(() => FM.answerBid(S, a[0], a[1] === true));
    else if (d.op === 'setFocus') { if (own) r = run(() => FM.setFocus(S, p.id, typeof a[1] === 'string' ? a[1] : null)); }
    else if (S.deep && Object.prototype.hasOwnProperty.call(OPS, d.op)) { const o = OPS[d.op]; if (o[1] && S.noTransfers && !(d.op === 'approach' && own)) return reply({ ok: false, msg: 'Transfers are off in this league.' }); r = run(() => o[0](S, a)); }
    else if (d.op === 'talk') r = run(() => FM.talk(S, a[0], a[1]));
    else if (d.op === 'setLearn') r = run(() => FM.setLearn(S, a[0], typeof a[1] === 'string' ? a[1] : null));
    else if (d.op === 'setMentor') r = run(() => FM.setMentor(S, a[0], int(a[1], 0, 1e9) ? a[1] : null));
    else if (d.op === 'upgradeCoach') r = run(() => FM.upgradeCoach(S));
    else if (d.op === 'upgradeAcademy') r = run(() => FM.upgradeAcademy(S));
    this.changed(); reply(r);
  }

  // ---------- match night ----------
  startRound() {
    const S = this.S, round = S.round, playing = tid => this.members.some(m => m.link && m.tid === tid);
    this.deadline = 0; this.stage = 'live';
    const cup = S.cups ? FM.cupsDue(S) : []; // a cup round comes before the league matchday
    const list = quiet(() => (cup.length ? cup.flatMap(c => c.rounds[c.rounds.length - 1]) : S.fixtures[round]).filter(m => FM.isHuman(S, m.h) || FM.isHuman(S, m.a)).map(m => FM.prepareSides(S, m, round, playing)));
    this.live = { round, speed: 2, paused: false, pausedAt: 0, acc: 0, list: list.map(prep => {
      const d = { h: prep.fixture.h, a: prep.fixture.a, hd: prep.hd, ad: prep.ad, seed: prep.seed, key: FM.reportKey(S, round, prep.fixture), day: S.cups ? FM.dayName(S, prep.fixture, round) : 'Matchday ' + (round + 1) };
      return { prep, d: JSON.parse(JSON.stringify(d)), lm: new LiveMatch(d), ht: 0, go: new Set() };
    }) };
    this.lastT = this.now();
    for (const m of this.members) m.ready = false;
    this.changed(); this.room(); this.all(this.liveMsg());
  }
  all(msg) { for (const m of this.online) m.link.send(msg); }
  liveMsg() { const L = this.live; return { t: 'live', round: L.round, speed: L.speed, paused: L.paused, list: L.list.map(x => Object.assign({}, x.d, { log: x.lm.log, tick: x.lm.m.tick })) }; }
  sideOf(me) { // the live match and side a member is playing
    const L = this.live; if (!L || me.tid == null) return null;
    const i = L.list.findIndex(x => x.d.h === me.tid || x.d.a === me.tid); return i < 0 ? null : { i, x: L.list[i], side: L.list[i].d.h === me.tid ? 0 : 1 };
  }
  order(i, op, side, args) { const x = this.live.list[i], c = [x.lm.m.tick, op, side, args]; x.lm.order(c); x.lm.advance(0); this.all({ t: 'cmd', i, c }); }
  orderAi(me, on) { if (this.stage !== 'live') return; const s = this.sideOf(me); if (s && s.x.lm.m.state !== 'ended') this.order(s.i, 'ai', s.side, on); }
  on_cmd(me, d) {
    const s = this.stage === 'live' && this.sideOf(me); if (!s) return;
    const m = s.x.lm.m, T = m.teams[s.side]; if (m.state === 'ended') return;
    if (d.op === 'tac') { const t = cleanTactics(d.a); if (Object.keys(t).length) this.order(s.i, 'tac', s.side, t); }
    else if (d.op === 'form') { if (typeof d.a === 'string' && Object.prototype.hasOwnProperty.call(FORMATIONS, d.a)) this.order(s.i, 'form', s.side, d.a); }
    else if (d.op === 'sub') {
      const [out, on] = Array.isArray(d.a) ? d.a : [];
      if (T.subsLeft > 0 && T.players.some(p => p.onPitch && p.id === out) && T.benchP.some(p => p.id === on)) this.order(s.i, 'sub', s.side, [out, on]);
    } else if (d.op === 'go') { if (m.state === 'halftime') s.x.go.add(me.tid); }
  }
  on_speed(me, d) { if (me.host && this.live && int(d.s, 0, SPEEDS.length - 1)) { this.live.speed = d.s; this.adv(); } }
  on_pause(me, d) {
    const L = this.live; if (!L || me.tid == null || L.paused === !!d.on) return;
    if (d.on) { me.pauses = me.pauseRound === L.round ? me.pauses : 0; me.pauseRound = L.round; if (me.pauses >= 3) return me.link.send({ t: 'toast', msg: 'You have used your 3 pauses for this matchday.' }); me.pauses++; }
    L.paused = !!d.on; L.pausedAt = this.now(); this.all({ t: 'toast', msg: me.name + (d.on ? ' paused the matches.' : ' resumed the matches.') }); this.adv();
  }
  adv() {
    const L = this.live; this.lastAdv = this.now();
    this.all({ t: 'adv', to: L.list.map(x => x.lm.m.tick), speed: L.speed, paused: L.paused, ht: L.list.map(x => x.ht ? Math.max(0, x.ht + HT_MS - this.now()) : 0),
      sum: L.list.map(x => { const t = Math.floor(x.lm.m.tick / 1000) * 1000; return [t, x.lm.sums[t] || 0]; }) });
  }
  // call this often (every 50 ms); it copes with being called late
  tick() {
    const now = this.now(), dt = Math.min(2, Math.max(0, (now - this.lastT) / 1000)); this.lastT = now;
    if (this.stage === 'hub' && this.deadline && now >= this.deadline) { if (this.S.phase === 'season') this.startRound(); return; }
    if (this.stage === 'hub' && this.pickAt && now >= this.pickAt) { if (this.S.phase !== 'draft') { this.pickAt = 0; return; } const t = FM.draftTurn(this.S); this.pick(t.tid, FM.draftAuto(this.S, t.tid)); return; }
    const L = this.live; if (this.stage !== 'live' || !L) return;
    if (L.paused) { if (now - L.pausedAt > PAUSE_MS) { L.paused = false; this.adv(); } else if (now - this.lastAdv > 1000) this.adv(); return; }
    L.acc += dt * SPEEDS[L.speed] / FM.PITCH.DT; const n = Math.floor(L.acc); L.acc -= n;
    L.list.forEach((x, i) => {
      const m = x.lm.m;
      if (m.state === 'halftime') {
        if (!x.ht) x.ht = now;
        const here = this.online.filter(p => p.tid === x.d.h || p.tid === x.d.a);
        if (now - x.ht >= HT_MS || here.every(p => x.go.has(p.tid))) { x.ht = 0; this.order(i, 'h2', null, null); }
        return;
      }
      x.lm.target = m.tick + n; x.lm.advance(n);
    });
    if (L.list.every(x => x.lm.m.state === 'ended')) return this.endRound();
    if (now - this.lastAdv >= 100) this.adv();
  }
  endRound() {
    const L = this.live, S = this.S; this.adv();
    quiet(() => {
      for (const x of L.list) x.lm.m.teams.forEach((mt, side) => {
        const T = S.teams[side ? x.d.a : x.d.h]; if (!FM.isHuman(S, T.id) || !mt.isUser) return;
        T.tactics = Object.assign({}, mt.tactics); if (mt.formation !== T.formation) FM.setFormation(S, T, mt.formation);
      });
      FM.finishRound(S, L.list.map(x => ({ prep: x.prep, res: x.lm.m.result() })));
    });
    this.live = null; this.stage = 'hub'; this.turn();
    this.changed(); this.all({ t: 'done', round: L.round, score: L.list.map(x => x.lm.m.teams.map(T => T.score)) }); this.room();
  }
}

// ---------- client ----------
class MpClient {
  // on(event, data): 'room', 'state', 'live', 'adv', 'done', 'toast', 'reject'
  constructor(send, on, who) {
    this.send = send; this.on = on; this.who = who;
    this.S = null; this.room = null; this.live = null; this.pend = null; this.seq = 0; this.calls = new Map(); this.nextCall = 1; this.lastSetup = '';
  }
  hello() { this.pend = null; this.lastSetup = ''; this.send({ t: 'hello', v: PROTO, token: this.who.token, name: this.who.name }); }
  get me() { return this.room ? this.room.members[this.room.you] : null; }
  receive(d) {
    if (!d || typeof d !== 'object') return;
    switch (d.t) {
      case 'room': this.room = d; this.leftAt = Date.now() + d.left; this.on('room'); break;
      case 'patch': {
        if (d.full || !this.S) this.S = { players: {}, teams: [], reports: {}, fixtures: [], inbox: [], news: [], ledger: [], cashHist: [], history: [], board: 60, manager: '', seasonSummary: null, user: -1 };
        applyPatch(this.S, d.set || {}, d.del || []);
        const T = this.S.teams[this.S.user];
        if (this.pend && d.ack >= this.pend.seq) this.pend = null;
        if (T) { if (this.pend) applySetup(this.S, T, this.pend.d); this.lastSetup = JSON.stringify(setupOf(T)); }
        this.on('state'); break;
      }
      case 'live': this.live = { round: d.round, speed: d.speed, paused: d.paused, ht: [], list: d.list.map(x => { const l = new LiveMatch(x); l.target = x.tick; l.advance(1e6); return l; }) }; this.on('live'); break;
      case 'cmd': { const l = this.live && this.live.list[d.i]; if (l) l.order(d.c); break; }
      case 'adv': {
        const L = this.live; if (!L) break; L.speed = d.speed; L.paused = d.paused; L.ht = d.ht; L.htAt = Date.now();
        d.to.forEach((t, i) => { const l = L.list[i]; if (!l) return; l.target = Math.max(l.target, t); const [k, s] = d.sum[i]; if (k && l.sums[k] != null && l.sums[k] !== s) L.desync = true; });
        this.on('adv'); break;
      }
      case 'done': if (this.live) this.live.done = d; this.on('done', d); break;
      case 'rpc': { const f = this.calls.get(d.id); this.calls.delete(d.id); if (f) f(d.r || { ok: false, msg: 'No answer.' }); break; }
      case 'toast': this.on('toast', d.msg); break;
      case 'reject': this.on('reject', d.msg); break;
    }
  }
  call(op, a, then) { const id = this.nextCall++; this.calls.set(id, then); this.send({ t: 'rpc', id, op, a }); }
  // line-up, tactics and training are changed on the client's copy first, then sent
  sendSetup() {
    const T = this.S && this.S.teams[this.S.user]; if (!T) return true;
    const d = setupOf(T), j = JSON.stringify(d); if (j === this.lastSetup) return true;
    this.lastSetup = j; this.pend = { seq: ++this.seq, d: JSON.parse(j) }; this.send({ t: 'setup', seq: this.seq, d }); return true;
  }
}

// ---------- text frames ----------
// Data channels want small messages. ASCII only, so cutting anywhere is safe.
const CHUNK = 14000;
FM.net = {
  PROTO, SPEEDS, MAX_HUMANS, lobbyClubs, LiveMatch, MpHost, MpClient, cleanName,
  frames(obj) {
    const s = JSON.stringify(obj).replace(/[\u007f-\uffff]/g, c => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)), out = [];
    for (let i = 0; i < s.length; i += CHUNK) out.push((i + CHUNK >= s.length ? '.' : '+') + s.slice(i, i + CHUNK));
    return out;
  },
  // limit: most characters one message may have
  joiner(limit, on) { let buf = [], len = 0; return f => { if (typeof f !== 'string') return; len += f.length; if (len > limit) { buf = []; len = 0; return; } buf.push(f.slice(1)); if (f[0] === '.') { const s = buf.join(''); buf = []; len = 0; let o; try { o = FM.parseSafe(s); } catch (e) { return; } on(o); } }; }
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
