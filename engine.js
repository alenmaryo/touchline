(function (G) {
'use strict';
// Match-engine calibration (targets per match: ~2.6 goals, ~12-13 shots per team, ~0.3 penalties, ~0.05 red cards per team)
const MOMENT_GAP = 720; // at least 12 match minutes between two key moments
const MOMENT_GAP_3D = 900; // they take longer to play
const SHOT_RATE = 1.4, FINISHING = 1.55, PEN_AWARD = 0.1;
const FM = G.FM;
const { clamp, rnd, rint, pick, randn, FORMATIONS } = FM;
const L = 105, W = 68, DT = 0.2;
const { hyp, sin, exp, pow, atan2 } = FM.math; // portable: the same seed gives the same match in every browser
const ATTACKERS = { ST: 1, LW: 1, RW: 1, AM: 1 };

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hyp(px - (ax + t * dx), py - (ay + t * dy));
}
const surname = n => { const p = n.split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };

class Match {
  constructor(h, a, opts) {
    this.opts = opts || {};
    // the match is its own random source: same teams + same seed + same orders at the same ticks = same match
    this.seed = this.rng = (this.opts.seed == null ? FM.newSeed() : this.opts.seed) | 0;
    this.tick = 0;
    FM.withRng(this, () => this.init(h, a));
  }

  init(h, a) {
    this.t = 0; this.half = 1; this.state = 'play';
    this.weather = this.opts.weather || h.weather || FM.weatherOf(this.seed); this.cornerT = -99; this.ko = !!h.ko; this.pens = null;
    this.pauseT = 0; this.onResume = null; this.mode = null; this.setPiece = null;
    this.events = []; this.goals = []; this.alerts = [];
    this.added1 = rint(1, 4); this.added2 = rint(2, 6);
    this.limit1 = 2700 + this.added1 * 60;
    this.limit2 = this.limit1 + 2700 + this.added2 * 60;
    this.teams = [this.mkTeam(h, 0), this.mkTeam(a, 1)];
    this.ball = { x: L / 2, y: W / 2, px: L / 2, py: W / 2, vx: 0, vy: 0, h: 0, owner: null, flight: null };
    this.lastSide = 0; this.possSide = 0; this.lastPass = null; this.lastPasser = null;
    this.nextAI = 3000; this.dbg = { int: 0, feOpp: 0, feLoose: 0, feOk: 0, tkW: 0, tkL: 0, tkF: 0, loose: 0 };
    this.setupKickoff(this.opts.kickSide || 0);
    this.pauseT = 1.5;
    this.ev('ko', null, 'Kick-off');
  }

  mkTeam(d, side) {
    const T = {
      side, name: d.name, short: d.short, color: d.color, formation: d.formation,
      tactics: Object.assign({ mentality: 0, tempo: 0, press: 1, width: 0 }, d.tactics),
      isUser: !!d.isUser, subsLeft: 5, score: 0, players: [], used: [], benchP: d.bench.slice(), lead: d.lineup.some(p => p.sp && p.sp.includes('lead')),
      stats: { poss: 0, shots: 0, sot: 0, passes: 0, passOk: 0, tackles: 0, fouls: 0, corners: 0, yellow: 0, red: 0, saves: 0 }
    };
    d.lineup.forEach((p, i) => { const ep = this.mkEP(p, side, i, T); T.players.push(ep); T.used.push(ep); });
    return T;
  }

  mkEP(p, side, slotIdx, T) {
    const ep = {
      id: p.id, p, side, slotIdx, name: p.name, num: p.num, onPitch: true, injured: false, red: false, yc: 0,
      x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, stam: clamp(p.fit == null ? 100 : p.fit, 35, 100),
      decT: 0, tackleCD: 0, rank: 99, dribT: null, noTouch: 0,
      st: { goals: 0, assists: 0, shots: 0, sot: 0, passes: 0, passOk: 0, tackles: 0, fouls: 0, saves: 0, blocks: 0, minOn: this.t, minOff: null }
    };
    ep.day = p.h ? clamp(1 + randn() * 0.045 * (20 - p.h[2]) / 19, 0.88, 1.12) : 1; // consistency: how far today is from his usual level
    this.applyRole(ep, T ? T.formation : this.teams[side].formation, slotIdx, T);
    return ep;
  }

  applyRole(ep, formKey, slotIdx, team) {
    const slot = FORMATIONS[formKey][slotIdx];
    ep.slotIdx = slotIdx; ep.role = slot[0]; ep.slot = { x: slot[1], y: slot[2] };
    const p = ep.p, c = FM.fitPos(p, ep.role), T = team || this.teams[ep.side], w = this.weather, sp = s => p.sp && p.sp.includes(s);
    const day = (ep.side === 0 ? 1.02 : 1) * ep.day * FM.stateMul(p) * (T.lead ? 1.006 : 1);
    const m = (0.55 + 0.45 * c) * (1 + ((p.form || 6.5) - 6.5) * 0.012) * day;
    ep.sp = { air: sp('air'), dead: sp('dead'), wild: sp('wild') };
    const wet = w === 'rain' || w === 'snow', tech = sp('tech') ? (wet ? 0.98 : 1.08) : 1, strong = sp('strong') ? (wet ? 1.11 : 1.07) : 1;
    ep.pac = p.pac * m * (sp('quick') ? (w === 'snow' ? 1.02 : 1.08) : 1); ep.sho = p.sho * m; ep.pas = p.pas * m * (tech > 1 ? 1.02 : tech);
    ep.dri = p.dri * m * tech; ep.def = p.def * m * (strong > 1 ? 1.02 : 1); ep.phy = p.phy * m * strong;
    ep.tire = w === 'heat' ? (sp('strong') ? 1.3 : 1.15) : 1;
    ep.gk = p.gk * (0.55 + 0.45 * c) * day;
    ep.attacker = !!ATTACKERS[ep.role];
  }

  anchor(ep, kickoff) {
    let x = ep.slot.x, y = ep.slot.y;
    if (kickoff) x = Math.min(x, 0.47);
    return ep.side === 0 ? { x: x * L, y: y * W } : { x: (1 - x) * L, y: (1 - y) * W };
  }

  // ---------- minute / clock ----------
  minute() { return this.half === 1 ? Math.floor(this.t / 60) : 45 + Math.floor((this.t - this.limit1) / 60); }
  clockStr() {
    let m = this.minute();
    if (this.half === 1 && m >= 45) return '45+' + (m - 44);
    if (this.half === 2 && m >= 90) return '90+' + (m - 89);
    return m + '';
  }
  ev(type, side, text, extra) {
    const e = Object.assign({ type, side, text, min: this.minute(), clock: this.clockStr(), t: this.t }, extra || {});
    this.events.push(e); return e;
  }

  // ---------- setup / restarts ----------
  setupKickoff(kickSide) {
    const b = this.ball;
    for (const T of this.teams) for (const ep of T.players) {
      if (!ep.onPitch) continue;
      const a = this.anchor(ep, true);
      ep.x = a.x; ep.y = a.y; ep.vx = ep.vy = 0; ep.px = ep.x; ep.py = ep.y; ep.dribT = null;
    }
    const T = this.teams[kickSide];
    if (!T) throw new Error('bad kickSide ' + kickSide);
    let k = T.players.find(p => p.onPitch && p.role === 'ST') || T.players.find(p => p.onPitch && p.role !== 'GK') || T.players.find(p => p.onPitch);
    k.x = L / 2; k.y = W / 2; k.px = k.x; k.py = k.y;
    b.x = b.px = L / 2; b.y = b.py = W / 2; b.vx = b.vy = 0; b.flight = null; b.h = 0;
    this.mode = null; this.setPiece = 'kickoff';
    this.possess(k); k.decT = 0.2;
    this.possSide = kickSide;
    // keep opponents out of the centre circle
    for (const ep of this.teams[1 - kickSide].players) if (ep.onPitch && hyp(ep.x - L / 2, ep.y - W / 2) < 9.5) ep.x = ep.side === 0 ? L / 2 - 9.5 : L / 2 + 9.5;
  }

  startSecondHalf() {
    this.half = 2; this.state = 'play';
    this.setupKickoff(1);
    this.pauseT = 1.5;
    this.ev('ko', null, 'Second half under way');
  }

  possess(ep) {
    const b = this.ball;
    b.owner = ep; b.flight = null; b.vx = b.vy = 0;
    this.lastSide = ep.side; this.possSide = ep.side;
    ep.decT = this.interval(this.teams[ep.side]) * rnd(0.6, 1.1); ep.dribT = null;
  }

  restart(kind, side, x, y, takerOverride) {
    const T = this.teams[side];
    let taker = takerOverride;
    if (!taker) {
      if (kind === 'goalkick') taker = T.players.find(p => p.onPitch && p.role === 'GK');
      if (!taker) {
        let bd = 1e9;
        for (const p of T.players) {
          if (!p.onPitch || p.role === 'GK') continue;
          const d = hyp(p.x - x, p.y - y);
          if (d < bd) { bd = d; taker = p; }
        }
      }
      taker.x = x; taker.y = y; taker.vx = taker.vy = 0; taker.px = x; taker.py = y;
    }
    const b = this.ball; b.x = b.px = taker.x; b.y = b.py = taker.y; b.h = 0;
    this.setPiece = kind;
    this.pauseT = kind === 'corner' ? 2.8 : kind === 'goalkick' ? 2 : 1.6;
    this.possess(taker);
    this.onResume = () => { taker.decT = 0.15; if (this.wantsSet(kind, side)) this.startSet(kind, side); };
  }

  handleOut() {
    const b = this.ball, last = this.lastSide;
    b.vx = b.vy = 0;
    if (b.y < 0 || b.y > W) {
      this.restart('throw', 1 - last, clamp(b.x, 1, L - 1), b.y < 0 ? 0.3 : W - 0.3);
    } else {
      const defSide = b.x < 0 ? 0 : 1;
      if (last === defSide) {
        const as = 1 - defSide;
        this.teams[as].stats.corners++;
        const e = this.ev('corner', as, 'Corner to ' + this.teams[as].name);
        this.restart('corner', as, defSide === 0 ? 0.3 : L - 0.3, b.y < W / 2 ? 0.3 : W - 0.3);
      } else {
        this.restart('goalkick', defSide, defSide === 0 ? 5.5 : L - 5.5, W / 2);
      }
    }
  }

  // A level cup tie goes straight to penalties.
  shootout() {
    const side = T => { const on = T.players.filter(p => p.onPitch && !p.injured); return { p: FM.takers(on.map(p => p.p)), gk: (on.find(p => p.role === 'GK') || {}).p }; };
    this.pens = FM.shootout(side(this.teams[0]), side(this.teams[1]), (i, p, ok, s) => this.ev(ok ? 'pkin' : 'pkout', i, `${surname(p.name)} ${ok ? 'scores' : 'misses'}. Penalties ${s[0]}-${s[1]}`, { pid: p.id }));
    const w = this.teams[this.pens[0] > this.pens[1] ? 0 : 1]; this.ev('pens', w.side, `${w.name} win ${Math.max(...this.pens)}-${Math.min(...this.pens)} on penalties!`);
  }

  // ---------- main step ----------
  step() {
    if (this.state !== 'play') return;
    this.tick++;
    const b = this.ball;
    b.px = b.x; b.py = b.y;
    for (const T of this.teams) for (const p of T.players) { p.px = p.x; p.py = p.y; }
    this.t += DT;
    if (this.half === 1 && this.t >= this.limit1 && !this.penPending && !(b.flight && b.flight.kind === 'shot')) {
      this.state = 'halftime'; this.onResume = null; this.pauseT = 0; this.ev('ht', null, 'Half-time'); return;
    }
    if (this.half === 2 && this.t >= this.limit2 && !this.penPending && !(b.flight && b.flight.kind === 'shot')) {
      this.state = 'ended'; this.onResume = null; this.pauseT = 0; this.ev('ft', null, 'Full-time'); if (this.ko && this.teams[0].score === this.teams[1].score) this.shootout(); this.endAll(); return;
    }
    this.computeRanks();
    const live = this.pauseT <= 0;
    if (!live) {
      this.pauseT -= DT;
      this.movePlayers(DT, false);
      if (this.pauseT <= 0) { this.pauseT = 0; const f = this.onResume; this.onResume = null; if (f) f(); if (this.state !== 'play') return; }
      return;
    }
    this.teams[this.possSide].stats.poss += DT;
    this.moveBall(DT);
    if (this.pauseT > 0) return;
    this.movePlayers(DT, true);
    this.carrierLogic(DT);
    this.tackles(DT);
    if (this.t > this.nextAI) { this.nextAI += 300; this.aiManage(); }
  }

  computeRanks() {
    const b = this.ball;
    for (const T of this.teams) {
      const arr = [];
      for (const p of T.players) if (p.onPitch && p.role !== 'GK') arr.push([p, (p.x - b.x) * (p.x - b.x) + (p.y - b.y) * (p.y - b.y)]);
      arr.sort((a, c) => a[1] - c[1]);
      arr.forEach((e, i) => e[0].rank = i);
      T.minD = arr.length ? Math.sqrt(arr[0][1]) : 99;
    }
  }

  maxSpd(ep) { return (5.2 + ep.pac / 100 * 3.2) * (0.78 + 0.22 * ep.stam / 100) * (ep.injured ? 0.55 : 1); }

  // ---------- ball ----------
  moveBall(dt) {
    const b = this.ball;
    if (b.owner) {
      const o = b.owner, sp = hyp(o.vx, o.vy);
      const dx = sp > 0.5 ? o.vx / sp : (o.side ? -1 : 1), dy = sp > 0.5 ? o.vy / sp : 0;
      b.x = o.x + dx * 0.6; b.y = o.y + dy * 0.6; b.vx = o.vx; b.vy = o.vy; b.h = 0;
      return;
    }
    const f = b.flight;
    if (f) {
      const ox = b.x, oy = b.y, step = f.speed * dt, rem = f.d - f.prog;
      let ended = false;
      if (step >= rem) { b.x = f.tx; b.y = f.ty; f.prog = f.d; ended = true; }
      else { b.x += b.vx * dt; b.y += b.vy * dt; f.prog += step; }
      const k = f.d > 0 ? f.prog / f.d : 1;
      b.h = f.high ? sin(Math.PI * k) * Math.min(7, f.d * 0.12) : f.kind === 'shot' ? sin(Math.PI * k) * 1.2 : 0;
      if (f.kind === 'pass' && !ended && this.passContacts(f, ox, oy, b.x, b.y)) return;
      if (ended) { b.flight = null; b.h = 0; this.flightEnd(f); if (!b.owner && !b.flight && this.pauseT <= 0) this.checkOut(); }
      return;
    }
    // loose ball
    b.x += b.vx * dt; b.y += b.vy * dt;
    const sp = hyp(b.vx, b.vy);
    if (sp > 0) { const ns = Math.max(0, sp - 4.5 * dt - sp * 0.12 * dt); b.vx *= ns / sp; b.vy *= ns / sp; }
    b.h = 0;
    if (this.checkOut()) return;
    if (sp < 16) {
      let best = null, bs = -1;
      for (const T of this.teams) for (const p of T.players) {
        if (!p.onPitch || p.noTouch > this.t) continue;
        const d = hyp(p.x - b.x, p.y - b.y);
        if (d > 1.7) continue;
        let s = FM.random() * 30 + p.pac * 0.3 + p.phy * 0.2 + p.dri * 0.2 - d * 5;
        if (p.role === 'GK') s += 18;
        if (s > bs) { bs = s; best = p; }
      }
      if (best) { this.dbg.loose++; this.possess(best); }
    }
  }

  checkOut() {
    const b = this.ball;
    if (b.x < 0 || b.x > L || b.y < 0 || b.y > W) { this.handleOut(); return true; }
    return false;
  }

  passContacts(f, ox, oy, nx, ny) {
    const O = this.teams[1 - f.side];
    for (const opp of O.players) {
      if (!opp.onPitch || f.checked.has(opp)) continue;
      const r = segDist(opp.x, opp.y, ox, oy, nx, ny);
      const reach = 0.8 + opp.def / 100 * 0.7;
      if (r < reach) {
        f.checked.add(opp);
        const p = 0.05 + 0.2 * (opp.def / 100) - (f.high ? 0.08 : 0) + (opp.role === 'GK' ? 0.2 : 0);
        if (FM.random() < p) { this.dbg.int++; this.possess(opp); return true; }
      }
    }
    return false;
  }

  flightEnd(f) {
    const b = this.ball;
    if (f.kind === 'shot') { this.shotResolve(f); return; }
    let best = null, bs = -1;
    for (const T of this.teams) for (const p of T.players) {
      if (!p.onPitch) continue;
      const d = hyp(p.x - b.x, p.y - b.y);
      if (d > 3.3) continue;
      if (p === f.from && this.t - f.t0 < 1.2) continue;
      let s = FM.random() * 28 + p.dri * 0.25 + p.pac * 0.15 + (p === f.receiver ? 30 : 0) + (p.side === f.side ? 8 : 0) - d * 6;
      if (p.role === 'GK') s += 10;
      if (s > bs) { bs = s; best = p; }
    }
    if (best) {
      const mine = best.side === f.side;
      const ok = mine ? FM.random() < 0.92 + 0.06 * (best.dri / 100) - (f.high ? 0.12 : 0)
                      : FM.random() < 0.5 + 0.3 * best.def / 100;
      if (ok) {
        this.dbg[mine ? 'feOk' : 'feOpp']++;
        if (mine) { f.from.st.passOk++; this.teams[f.side].stats.passOk++; this.lastPass = { from: f.from, to: best, t: this.t }; }
        this.possess(best); return;
      }
    }
    this.dbg.feLoose++;
    const sp = f.speed * 0.22, d = hyp(b.vx, b.vy) || 1;
    b.vx = b.vx / d * sp; b.vy = b.vy / d * sp; this.lastSide = f.side;
  }

  launch(c, f) {
    const b = this.ball;
    b.owner = null; b.h = 0;
    f.x0 = b.x; f.y0 = b.y; f.d = Math.max(0.5, hyp(f.tx - b.x, f.ty - b.y)); f.prog = 0; f.side = c.side; f.from = c;
    f.checked = new Set(); f.t0 = this.t;
    b.vx = (f.tx - b.x) / f.d * f.speed; b.vy = (f.ty - b.y) / f.d * f.speed;
    b.flight = f;
    c.noTouch = this.t + 0.6; c.decT = 1; c.dribT = null;
    this.setPiece = null;
  }

  // ---------- players ----------
  movePlayers(dt, live) {
    const b = this.ball;
    const all = [];
    for (const T of this.teams) for (const ep of T.players) if (ep.onPitch) all.push(ep);
    for (const ep of all) {
      let tx, ty, urg = 0.6;
      if (b.owner === ep) {
        if (ep.dribT && live) { tx = ep.dribT.x; ty = ep.dribT.y; urg = 0.82; }
        else { tx = ep.x; ty = ep.y; urg = 0; }
      } else {
        const t = this.targetFor(ep);
        tx = t[0]; ty = t[1]; urg = t[2];
      }
      const dx = tx - ep.x, dy = ty - ep.y, d = hyp(dx, dy);
      const ms = this.maxSpd(ep) * urg, sp = ms * Math.min(1, d / 2.5);
      const dvx = d > 0.05 ? dx / d * sp : 0, dvy = d > 0.05 ? dy / d * sp : 0;
      let ax = dvx - ep.vx, ay = dvy - ep.vy; const al = hyp(ax, ay), acc = 9 * dt;
      if (al > acc) { ax *= acc / al; ay *= acc / al; }
      ep.vx += ax; ep.vy += ay;
      // stamina
      const spd = hyp(ep.vx, ep.vy), f = spd / (this.maxSpd(ep) + 0.01);
      const T = this.teams[ep.side].tactics;
      const drain = (0.0025 + 0.012 * f * f) * (1.25 - ep.p.phy / 200) * (1 + 0.12 * T.press + 0.1 * T.tempo) * ep.tire * dt;
      ep.stam = Math.max(5, ep.stam - drain);
    }
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      for (let j = i + 1; j < all.length; j++) {
        const c = all[j], dx = a.x - c.x, dy = a.y - c.y;
        if (dx > 1.6 || dx < -1.6 || dy > 1.6 || dy < -1.6) continue;
        const d = hyp(dx, dy);
        if (d < 1.6 && d > 0.001) { const push = (1.6 - d) * 0.25, nx = dx / d, ny = dy / d; a.x += nx * push; a.y += ny * push; c.x -= nx * push; c.y -= ny * push; }
      }
    }
    for (const ep of all) {
      ep.x = clamp(ep.x + ep.vx * dt, 0.5, L - 0.5); ep.y = clamp(ep.y + ep.vy * dt, 0.5, W - 0.5);
      if (ep.tackleCD > 0) ep.tackleCD -= dt;
    }
  }

  targetFor(ep) {
    const T = this.teams[ep.side], b = this.ball, tac = T.tactics, dir = ep.side ? -1 : 1;
    const has = this.possSide === ep.side, f = b.flight, owner = b.owner;
    if (this.mode === 'kickoff') { const a = this.anchor(ep, true); return [a.x, a.y, 0.55]; }
    if (ep.role === 'GK') return this.gkTarget(ep);
    if (f && f.kind !== 'shot') {
      if (ep === f.receiver) return [f.tx, f.ty, 1];
      if (ep.side !== f.side && ep.rank < 2 && hyp(ep.x - b.x, ep.y - b.y) < 28) return [(b.x + f.tx) / 2, (b.y + f.ty) / 2, 0.95];
    }
    if (!owner && !f && ep.rank < 2 && hyp(ep.x - b.x, ep.y - b.y) < 32) return [b.x + b.vx * 0.5, b.y + b.vy * 0.5, 1];
    if (owner && owner.side !== ep.side) {
      const k = 1 + tac.press, R = [16, 26, 38][tac.press];
      if (ep.rank < k && hyp(ep.x - owner.x, ep.y - owner.y) < R) return [owner.x + owner.vx * 0.35, owner.y + owner.vy * 0.35, 1];
    }
    return this.shapeTarget(ep, has, dir);
  }

  shapeTarget(ep, has, dir) {
    const T = this.teams[ep.side], tac = T.tactics, b = this.ball;
    const goalX = ep.side === 0 ? L : 0;
    if (this.setPiece === 'corner' && b.owner && b.owner !== ep) {
      const atk = b.owner.side, inBox = (k) => (k * 7) % 20;
      if (ep.side === atk) {
        if (ep.role !== 'LB' && ep.role !== 'RB' && ep.role !== 'DM') return [goalX - dir * (6 + (ep.slotIdx % 4) * 2.5), W / 2 + inBox(ep.slotIdx) - 10, 0.8];
      } else {
        return [atk === 0 ? L - 7 - (ep.slotIdx % 3) * 2.5 : 7 + (ep.slotIdx % 3) * 2.5, W / 2 + inBox(ep.slotIdx + 3) - 10, 0.7];
      }
    }
    const bx = ep.side === 0 ? b.x / L : 1 - b.x / L, by = ep.side === 0 ? b.y / W : 1 - b.y / W;
    const follow = { CB: .32, LB: .42, RB: .42, DM: .48, CM: .58, AM: .62, LW: .6, RW: .6, ST: .6 }[ep.role] || .4;
    const widthF = [0.85, 1, 1.15][tac.width + 1];
    let nx = ep.slot.x + (bx - 0.5) * follow + (has ? 0.05 : -0.03) + 0.05 * tac.mentality;
    if (has && ep.attacker) nx += 0.06 + 0.04 * sin(this.t * 0.35 + ep.slotIdx * 1.7);
    if (!has) nx += 0.035 * (tac.press - 1);
    nx = clamp(nx, 0.07, 0.95);
    const ny = clamp(0.5 + (ep.slot.y - 0.5) * widthF * (has ? 1.05 : 0.86) + (by - 0.5) * 0.18, 0.03, 0.97);
    let wx = ep.side === 0 ? nx * L : (1 - nx) * L, wy = ep.side === 0 ? ny * W : (1 - ny) * W;
    // defenders mark the nearest dangerous attacker goalside
    if (!has && (ep.role === 'CB' || ep.role === 'LB' || ep.role === 'RB' || ep.role === 'DM')) {
      let bd = 11, mk = null;
      for (const o of this.teams[1 - ep.side].players) {
        if (!o.onPitch || o.role === 'GK') continue;
        const d = hyp(o.x - wx, o.y - wy);
        if (d < bd) { bd = d; mk = o; }
      }
      if (mk) { wx = wx * 0.5 + (mk.x - dir * 1.8) * 0.5; wy = wy * 0.5 + mk.y * 0.5; }
    }
    return [wx, wy, has ? 0.62 : 0.68];
  }

  gkTarget(ep) {
    const b = this.ball, f = b.flight, gx = ep.side ? L : 0, d = ep.side ? -1 : 1, T = this.teams[ep.side];
    if (f && f.kind === 'shot' && f.side !== ep.side) return [gx + d * 1.2, clamp(f.ty, W / 2 - 4.5, W / 2 + 4.5), 1];
    if (!b.owner && !f) {
      const dd = hyp(ep.x - b.x, ep.y - b.y), O = this.teams[1 - ep.side];
      if (Math.abs(b.x - gx) < 18 && Math.abs(b.y - W / 2) < 21 && dd < Math.min(T.minD, O.minD) + 1.5) return [b.x, b.y, 1];
    }
    const bd = hyp(b.x - gx, b.y - W / 2);
    return [gx + d * clamp(2 + bd * 0.06, 2, 9), W / 2 + clamp((b.y - W / 2) * 0.22, -7, 7), 0.7];
  }

  // ---------- carrier decisions ----------
  carrierLogic(dt) {
    const c = this.ball.owner;
    if (!c) return;
    if (c.decT > 0.7 && !this.setPiece) {
      const nd = this.nearestOpp(c.x, c.y, c.side, true)[0];
      if (nd < 2.4) c.decT = 0.5 + FM.random() * 0.6;
    }
    c.decT -= dt;
    if (c.decT <= 0) this.decide(c);
  }

  nearestOpp(x, y, side, ignoreGK) {
    let bd = 99, near = null;
    for (const o of this.teams[1 - side].players) {
      if (!o.onPitch || (ignoreGK && o.role === 'GK')) continue;
      const d = hyp(o.x - x, o.y - y);
      if (d < bd) { bd = d; near = o; }
    }
    return [bd, near];
  }

  interval(T) { return [7, 5.4, 3.8][T.tactics.tempo + 1] * rnd(0.75, 1.3); }

  decide(c) {
    const T = this.teams[c.side], tac = T.tactics, sp = this.setPiece;
    const gx = c.side === 0 ? L : 0, gy = W / 2;
    const dG = hyp(c.x - gx, c.y - gy);
    const [nd] = this.nearestOpp(c.x, c.y, c.side, true);
    if (sp === 'kickoff') { this.setPiece = null; this.passTo(c, this.bestPass(c, nd, T, 'kickoff') || null, nd); return; }
    if (c.role !== 'GK' && dG < 31 && sp !== 'throw' && sp !== 'goalkick') {
      let ps = pow((31 - dG) / 31, 1.6) * (0.1 + 0.035 * tac.mentality + 0.05 * (c.sho / 80));
      if (dG < 12) ps = Math.max(ps, 0.14 + 0.05 * tac.mentality);
      ps *= SHOT_RATE * (c.sho > 0 ? 1 / (1 + 0.3 * c.st.shots) : 1); // players who already shot a lot look for a team-mate
      if (nd < 1.5) ps *= 0.7;
      if (FM.random() < ps) { if (this.wantsMoment(c, dG)) this.startMoment(c, dG, nd); else this.shoot(c, dG, nd); return; }
    }
    if (sp === 'corner') { this.passTo(c, this.bestPass(c, nd, T, 'corner'), nd, true); return; }
    const best = this.bestPass(c, nd, T, sp);
    let ds = 0.2 + 0.07 * Math.min(nd, 10) + 0.004 * (c.dri - 60) + (this.frontClear(c) ? 0.25 : 0);
    if (c.role === 'GK' || sp) ds = -9;
    if (best && best.s > ds) { this.passTo(c, best, nd); return; }
    this.setPiece = null;
    this.dribble(c, gx, gy);
    c.decT = this.interval(T) * 0.8;
  }

  frontClear(c) {
    const dir = c.side ? -1 : 1;
    for (const o of this.teams[1 - c.side].players) {
      if (!o.onPitch) continue;
      const dx = (o.x - c.x) * dir;
      if (dx > 0 && dx < 10 && Math.abs(o.y - c.y) < 4.5) return false;
    }
    return true;
  }

  dribble(c, gx, gy) {
    let dx = gx - c.x, dy = gy - c.y; const d = hyp(dx, dy) || 1; dx /= d; dy /= d;
    for (const o of this.teams[1 - c.side].players) {
      if (!o.onPitch) continue;
      const ox = o.x - c.x, oy = o.y - c.y, od = hyp(ox, oy);
      if (od < 9 && od > 0.1 && (ox * dx + oy * dy) / od > 0.25) { const w = (9 - od) / 9; dx -= ox / od * w * 1.2; dy -= oy / od * w * 1.2; }
    }
    const dd = hyp(dx, dy) || 1;
    c.dribT = { x: clamp(c.x + dx / dd * 10, 1, L - 1), y: clamp(c.y + dy / dd * 10, 1.5, W - 1.5) };
  }

  bestPass(c, pressure, T, sp) {
    const tac = T.tactics, dir = c.side ? -1 : 1, gx = c.side === 0 ? L : 0;
    const fw = 0.55 + 0.35 * tac.mentality + 0.2 * tac.tempo;
    let best = null;
    for (const t of T.players) {
      if (t === c || !t.onPitch) continue;
      const dd = hyp(t.x - c.x, t.y - c.y);
      if (dd < 4 && sp !== 'corner') continue;
      if (dd > 58) continue;
      const [od] = this.nearestOpp(t.x, t.y, c.side, false);
      const space = Math.min(od, 10) / 10;
      let lane = 4;
      for (const o of this.teams[1 - c.side].players) { if (!o.onPitch) continue; const s = segDist(o.x, o.y, c.x, c.y, t.x, t.y); if (s < lane) lane = s; }
      lane /= 4;
      const prog = clamp((t.x - c.x) * dir / 35, -1, 1.2);
      const dgt = hyp(t.x - gx, t.y - W / 2);
      const pen = dd < 7 ? 0.35 : dd > 32 ? (dd - 32) / 25 : 0;
      let s = 0.9 * space + 1.1 * lane + fw * prog + 0.5 * Math.max(0, 1 - dgt / 45) - pen + rnd(0, 0.3);
      if (pressure < 3 && prog < 0) s += 0.2;
      if (t === this.lastPasser) s -= 0.25;
      if (c.role === 'GK') s += (t.role === 'CB' || t.role === 'LB' || t.role === 'RB' ? 0.35 : 0) + (dd > 28 ? 0.1 * tac.tempo : 0);
      if (sp === 'corner') s = (dgt < 16 ? 2 : -1) + rnd(0, 1) + (t.attacker ? 0.4 : 0);
      if (sp === 'kickoff') s = (t.x - c.x) * dir < 0 ? 1 + rnd(0, 1) : -1;
      if (!best || s > best.s) best = { t, s };
    }
    return best;
  }

  passTo(c, best, pressure, high) {
    if (!best) { this.dribble(c, c.side === 0 ? L : 0, W / 2); c.decT = 1; return; }
    const t = best.t, dd = hyp(t.x - c.x, t.y - c.y);
    const speed = 13 + c.pas / 100 * 7 + (dd > 25 ? 4 : 0);
    const lead = clamp(dd / speed * 0.8, 0, 1.2);
    let tx = t.x + t.vx * lead, ty = t.y + t.vy * lead;
    const err = (0.3 + (100 - c.pas) / 100 * 1.4 + (pressure < 2.5 ? 0.5 : 0) + (high ? 1.2 : 0)) * (0.4 + dd / 22) * (1 + (100 - c.stam) / 200)
      * (this.weather === 'rain' ? 1.06 : this.weather === 'snow' ? 1.1 : this.weather === 'wind' && (high || dd > 24) ? 1.3 : 1) * (high && c.sp.dead ? 0.65 : 1);
    if (this.setPiece === 'corner') this.cornerT = this.t;
    tx = clamp(tx + randn() * err, 0.5, L - 0.5); ty = clamp(ty + randn() * err, 0.5, W - 0.5);
    const isHigh = !!high || dd > 24;
    this.lastPasser = c;
    c.st.passes++; this.teams[c.side].stats.passes++;
    this.launch(c, { kind: 'pass', tx, ty, speed, receiver: t, high: isHigh });
  }

  // ---------- key moments: the user takes the shot himself ----------
  // Open-play chances only (no penalties, free kicks or corners). The match freezes in state 'moment'
  // until resolveMoment() is called with the user's aim, or with null to let the player decide.
  wantsMoment(c, dG) {
    if (!this.opts.moments || this.moment || this.setPiece || c.role === 'GK') return false;
    if (!this.teams[c.side].isUser || dG > (this.opts.moments === '3d' ? 28 : 18)) return false; // in 3D he can still run with it
    if (this.t - (this.lastMoment == null ? -1e9 : this.lastMoment) < (this.opts.moments === '3d' ? MOMENT_GAP_3D : MOMENT_GAP)) return false;
    return true;
  }
  // Dead balls in 3D: every penalty, free kicks within range, and a few corners.
  wantsSet(kind, side) {
    if (this.opts.moments !== '3d' || this.opts.sets === false || this.moment || !this.teams[side].isUser || !['pen', 'free', 'corner'].includes(kind)) return false; if (kind === 'pen') return true;
    const b = this.ball, gx = side === 0 ? L : 0, d = hyp(gx - b.x, W / 2 - b.y); if (kind === 'free') return d < 33 && Math.abs(gx - b.x) > 5; return (this.corners3D || 0) < 4 && this.t - (this.lastMoment == null ? -1e9 : this.lastMoment) > 240;
  }
  startSet(kind, side, taker, auto) {
    const T = this.teams[side], good = p => (kind === 'corner' ? p.pas : p.sho * 0.65 + p.pas * 0.35) + (p.sp.dead ? 15 : 0); let c = taker; if (!c) for (const p of T.players) if (p.onPitch && p.role !== 'GK' && !p.injured && (!c || good(p) > good(c))) c = p; if (!c) return;
    const b = this.ball; if (!taker && c !== b.owner) { const o = b.owner; if (o) { o.x = c.x; o.y = c.y; o.px = o.x; o.py = o.y; } c.x = c.px = b.x; c.y = c.py = b.y; c.vx = c.vy = 0; this.possess(c); this.setPiece = kind; c.decT = 0.15; }
    this.startMoment(c, hyp((side === 0 ? L : 0) - b.x, W / 2 - b.y), 9); Object.assign(this.moment, { kind, auto: auto || null }); if (kind === 'corner') this.corners3D = (this.corners3D || 0) + 1;
  }
  startMoment(c, dG, nd) {
    const O = this.teams[1 - c.side], gk = O.players.find(p => p.onPitch && p.role === 'GK');
    const gx = c.side === 0 ? L : 0, sgn = c.side === 0 ? 1 : -1;
    // keeper offset from the goal centre, as the shooter sees it (+ = shooter's right)
    const kOff = gk ? clamp(((gk.y - W / 2) * sgn) / 3.66, -0.8, 0.8) : 0;
    const angle = clamp(((c.y - W / 2) * sgn) / 20, -1, 1);
    this.moment = { c, dG, nd, gkName: gk ? gk.name : null, gkv: gk ? gk.gk : 35, kOff, angle, minute: this.minute() };
    this.lastMoment = this.t; this.state = 'moment';
    c.vx = c.vy = 0;
    this.alerts.push({ type: 'moment' });
  }
  resolveMoment(aim) {
    const mo = this.moment; if (!mo) return null;
    this.moment = null; this.state = 'play';
    const c = mo.c; if (mo.kind) { if (mo.auto) mo.auto(); return null; } // he takes it himself
    if (!aim || !c.onPitch) { this.shoot(c, mo.dG, mo.nd); return null; }
    const T = this.teams[c.side], O = this.teams[1 - c.side], gx = c.side === 0 ? L : 0, sgn = c.side === 0 ? 1 : -1;
    const power = clamp(aim.power, 0, 1.25), over = Math.max(0, power - 0.85);
    // better finishers hit what they aim at; overhit shots and long range spray
    const sig = clamp(0.3 - c.sho * 0.0022, 0.08, 0.3) * (0.7 + mo.dG / 30) * (1 + over * 4);
    const x = aim.x + randn() * sig, h = Math.max(0, aim.h + randn() * sig * 0.8 + over * 1.6);
    let outcome;
    const pBlock = mo.nd < 2 ? 0.2 : mo.nd < 4 ? 0.08 : 0.02;
    if (FM.random() < pBlock) outcome = 'blocked';
    else if (Math.abs(x) > 1 || h > 1) outcome = 'miss';
    else {
      const corner = clamp(Math.abs(x - mo.kOff * 0.5), 0, 1.2);  // distance from where the keeper stands
      const powerF = power < 0.45 ? 0.45 + power : 1;
      const pGoal = clamp((0.08 + 0.5 * corner) * powerF * (0.35 + 0.6 * exp(-mo.dG / 20)) * pow(70 / mo.gkv, 0.6) * (0.75 + c.sho / 300), 0.03, 0.85);
      outcome = FM.random() < pGoal ? 'goal' : 'saved';
    }
    c.st.shots++; T.stats.shots++;
    if (outcome === 'goal' || outcome === 'saved') { c.st.sot++; T.stats.sot++; }
    if (outcome === 'blocked') { const [, blk] = this.nearestOpp(c.x, c.y, c.side, true); if (blk) blk.st.blocks = (blk.st.blocks || 0) + 1; }
    let tx = gx + (c.side ? -0.4 : 0.4), ty = W / 2 + sgn * clamp(x, -2.4, 2.4) * 3.66;
    if (outcome === 'blocked') { const d = hyp(gx - c.x, W / 2 - c.y) || 1, k = rnd(2, 5) / d; tx = c.x + (gx - c.x) * k; ty = c.y + (W / 2 - c.y) * k; }
    this.lastShot = { ep: c, dG: mo.dG };
    this.launch(c, { kind: 'shot', outcome, tx, ty, speed: 18 + power * 16 });
    return { outcome, x, h };
  }

  // The moment was played out in 3D (action.js): book what happened and let the match go on from there.
  resolveAction(r) {
    const mo = this.moment; if (!mo) return;
    this.moment = null; this.state = 'play'; this.setPiece = null; this.penPending = false; if (r.kind === 'pen') this.lastPass = null; if (r.header) this.cornerT = this.t + (r.time || 0);
    const side = mo.c.side, T = this.teams[side], O = this.teams[1 - side], b = this.ball, find = id => T.players.find(p => p.id === id) || O.players.find(p => p.id === id);
    const time = clamp(r.time || 0, 0, 20); this.t += time; T.stats.poss += time;
    for (const q of r.pos) { const p = find(q.id); if (p && p.onPitch) { p.x = p.px = q.x; p.y = p.py = q.y; p.vx = p.vy = 0; p.dribT = null; } }
    b.owner = null; b.flight = null; b.vx = b.vy = b.h = 0; b.x = b.px = r.ball.x; b.y = b.py = r.ball.y; this.lastSide = this.possSide = side;
    for (const q of r.passes) {
      const from = find(q.from), to = find(q.to); from.st.passes++; T.stats.passes++; this.lastPasser = from;
      if (q.ok) { from.st.passOk++; T.stats.passOk++; this.lastPass = { from, to, t: this.t }; }
    }
    for (const q of r.shots || []) { // shots that came back into play
      const p = find(q.by), k = find(q.block), gk = O.players.find(x => x.onPitch && x.role === 'GK'), S = surname(p.name); p.st.shots++; T.stats.shots++; if (k) k.st.blocks = (k.st.blocks || 0) + 1;
      if (q.outcome === 'saved') { p.st.sot++; T.stats.sot++; if (gk) { gk.st.saves++; O.stats.saves++; } this.ev('save', side, `${gk ? surname(gk.name) : 'The keeper'} can only push ${S}'s shot away.`, { pid: p.id }); }
      else if (q.wood) this.ev('miss', side, `${S} hits the ${q.wood}!`, { pid: p.id }); else this.ev('block', side, `${S}'s effort is blocked.`, { pid: p.id });
    }
    const c = find(r.hero), by = find(r.by);
    if (r.type === 'shot') {
      c.st.shots++; T.stats.shots++; if (r.outcome === 'goal' || r.outcome === 'saved') { c.st.sot++; T.stats.sot++; }
      const k = find(r.block); if (k) k.st.blocks = (k.st.blocks || 0) + 1;
      if (r.outcome !== 'blocked') { b.x = side === 0 ? L + 0.4 : -0.4; b.y = clamp(b.y, W / 2 - 12, W / 2 + 12); }
      this.lastShot = { ep: c, dG: r.dG };
      this.shotResolve({ from: c, outcome: r.outcome, wood: r.wood, side });
      if (!b.owner && !b.flight && this.pauseT <= 0) this.checkOut();
    } else if (r.type === 'foul') this.foul(by, c, true);
    else if (r.type === 'time' && r.loose) this.lastSide = O.side; // nobody has it yet
    else if (r.type === 'out') { if (r.last === 'D') this.lastSide = O.side; b.x = r.out.x; b.y = r.out.y; if (!this.checkOut()) b.vx = 0; }
    else {
      if (r.type === 'tackle') { by.st.tackles++; O.stats.tackles++; this.ev('tackle', by.side, `${surname(by.name)} wins the ball from ${surname(c.name)}.`); }
      this.possess(by); if (by.role === 'GK') { by.decT = 1.6; this.setPiece = 'goalkick'; }
    }
  }

  shotOdds(c, dG, nd) {
    const O = this.teams[1 - c.side];
    const gk = O.players.find(p => p.onPitch && p.role === 'GK');
    const gx = c.side === 0 ? L : 0;
    const a1 = atan2(W / 2 - 3.66 - c.y, gx - c.x), a2 = atan2(W / 2 + 3.66 - c.y, gx - c.x);
    const angF = clamp(Math.abs(a1 - a2) / 0.64, 0.2, 1.4);
    let pg = 0.19 * angF * exp(-dG / 8.5) * (0.55 + c.sho / 100 * 0.9) * (nd < 2 ? 0.7 : nd < 4 ? 0.88 : 1) / pow(((gk ? gk.gk : 35) / 70), 0.8);
    pg *= 0.85 + 0.15 * c.stam / 100;
    pg *= FINISHING;
    if (this.setPiece === 'free' && dG > 16) pg *= c.sp.dead ? 1.1 : 0.6;
    if (this.t - this.cornerT < 5 && dG < 18) pg *= (c.sp.air ? 1.4 : 0.97) * (O.players.some(p => p.onPitch && p.sp.air) ? 0.93 : 1.02);
    if (c.p.h && this.minute() >= 75 && Math.abs(O.score - this.teams[c.side].score) <= 1) pg *= 1 + (c.p.h[3] - 11) * 0.012; // nerve in a close finish
    return Math.min(pg, 0.6);
  }

  shoot(c, dG, nd) {
    const T = this.teams[c.side], gx = c.side === 0 ? L : 0;
    let pg = this.shotOdds(c, dG, nd);
    if (c.sp.wild) pg = Math.min(0.75, pg * (FM.random() < 0.3 ? 1.9 : 0.68));
    const r = FM.random();
    let outcome;
    if (r < pg) outcome = 'goal';
    else {
      const q = FM.random();
      const pBlock = clamp(0.22 + (nd < 3 ? 0.1 : 0) + (dG > 22 ? 0.05 : 0), 0, 0.5);
      const pSave = clamp(0.28 - 0.004 * (dG - 12), 0.12, 0.38);
      outcome = q < pBlock ? 'blocked' : q < pBlock + pSave ? 'saved' : 'miss';
    }
    let ty = W / 2, tx = gx, d = hyp(gx - c.x, W / 2 - c.y) || 1;
    if (outcome === 'goal' || outcome === 'saved') { ty = W / 2 + (FM.random() < 0.5 ? -1 : 1) * rnd(0.8, 3.3); tx = gx + (c.side ? -0.4 : 0.4); }
    else if (outcome === 'miss') { ty = W / 2 + (FM.random() < 0.5 ? -1 : 1) * rnd(4.2, 9); tx = gx + (c.side ? -0.4 : 0.4); }
    else { const k = rnd(2, 5) / d; tx = c.x + (gx - c.x) * k; ty = c.y + (W / 2 - c.y) * k; }
    c.st.shots++; T.stats.shots++;
    if (outcome === 'goal' || outcome === 'saved') { c.st.sot++; T.stats.sot++; }
    if (outcome === 'blocked') { const [, blk] = this.nearestOpp(c.x, c.y, c.side, true); if (blk) blk.st.blocks = (blk.st.blocks || 0) + 1; }
    this.lastShot = { ep: c, dG };
    this.launch(c, { kind: 'shot', outcome, tx, ty, speed: 22 + c.sho * 0.12 });
  }

  shotResolve(f) {
    const c = f.from, b = this.ball, T = this.teams[c.side], O = this.teams[1 - c.side];
    const gk = O.players.find(p => p.onPitch && p.role === 'GK');
    const dist = Math.round(this.lastShot ? this.lastShot.dG : 18);
    const S = surname(c.name);
    if (f.outcome === 'goal') { this.goal(c, dist); return; }
    if (f.outcome === 'saved') {
      if (gk) { gk.st.saves++; O.stats.saves++; }
      const txt = pick([`${S} tests ${gk ? surname(gk.name) : 'the keeper'} from ${dist}m, and it is saved.`, `Good stop by ${gk ? surname(gk.name) : 'the keeper'} to deny ${S}.`, `${S} strikes from ${dist}m but the keeper gets across.`]);
      this.ev('save', c.side, txt, { pid: c.id });
      if (gk && FM.random() < 0.62) { this.possess(gk); gk.decT = 1.6; this.setPiece = 'goalkick'; }
      else {
        b.x = c.side === 0 ? L - 0.8 : 0.8; // bring the ball back inside the pitch so the rebound is not read as out of play
        b.vx = (c.side ? 1 : -1) * rnd(3, 7); b.vy = rnd(-5, 5); this.lastSide = O.side;
        if (FM.random() < 0.3) { T.stats.corners++; this.ev('corner', c.side, 'Corner to ' + T.name); this.restart('corner', c.side, c.side === 0 ? L - 0.3 : 0.3, b.y < W / 2 ? 0.3 : W - 0.3); }
      }
      return;
    }
    if (f.outcome === 'miss') {
      this.ev('miss', c.side, f.wood ? `${S} hits the ${f.wood}!` : pick([`${S} drags a shot wide from ${dist}m.`, `${S} fires over the bar.`, `${S} shoots from ${dist}m but it flies off target.`]), { pid: c.id });
      this.lastSide = c.side; b.vx = (c.side ? -1 : 1) * 2; b.vy = 0;
      return;
    }
    this.ev('block', c.side, pick([`${S}'s effort is blocked.`, `A defender throws himself in front of ${S}'s shot.`]), { pid: c.id });
    this.lastSide = O.side; b.vx = rnd(-3, 3); b.vy = rnd(-3, 3);
    if (FM.random() < 0.22) { T.stats.corners++; this.ev('corner', c.side, 'Corner to ' + T.name); this.restart('corner', c.side, c.side === 0 ? L - 0.3 : 0.3, c.y < W / 2 ? 0.3 : W - 0.3); }
  }

  goal(c, dist) {
    const T = this.teams[c.side], O = this.teams[1 - c.side], b = this.ball, header = c.sp.air && this.t - this.cornerT < 5;
    T.score++; c.st.goals++;
    let assist = null; const lp = this.lastPass;
    if (lp && lp.to === c && lp.from !== c && this.t - lp.t < 10 && lp.from.side === c.side) { assist = lp.from; assist.st.assists++; }
    const g = { side: c.side, pid: c.id, aid: assist ? assist.id : null, min: this.minute(), clock: this.clockStr() };
    this.goals.push(g);
    const msg = `GOAL! ${c.name} ${header ? 'rises highest from the corner and scores' : 'scores'} for ${T.name}` + (dist ? ` from ${dist}m` : '') + (assist ? ` (assist ${assist.name})` : '') + `.  ${this.teams[0].score}-${this.teams[1].score}`;
    this.ev('goal', c.side, msg, { pid: c.id, aid: assist ? assist.id : null });
    b.owner = null; b.flight = null; b.vx = b.vy = 0; b.h = 0; b.x = c.side === 0 ? L + 1 : -1; b.y = W / 2;
    this.pauseT = 7; this.mode = 'kickoff'; this.setPiece = null;
    const kickSide = 1 - c.side;
    this.onResume = () => { this.mode = null; this.setupKickoff(kickSide); this.pauseT = 1.2; };
    this.lastPass = null;
  }

  // ---------- duels ----------
  tackles(dt) {
    const c = this.ball.owner;
    if (!c || this.pauseT > 0) return;
    const O = this.teams[1 - c.side], tac = O.tactics;
    for (const opp of O.players) {
      if (!opp.onPitch || opp.role === 'GK' || opp.tackleCD > 0) continue;
      const d = hyp(opp.x - c.x, opp.y - c.y);
      if (d > 1.9) continue;
      if (FM.random() > dt * 0.11 * (0.75 + 0.25 * tac.press)) continue;
      opp.tackleCD = 1.0;
      const pS = clamp(0.30 + (opp.def - c.dri) * 0.006 + (opp.stam - c.stam) * 0.001, 0.12, 0.62);
      const pF = 0.11 + 0.015 * tac.press - 0.0005 * (opp.def - 60);
      const r = FM.random();
      if (r < pS) {
        opp.st.tackles++; O.stats.tackles++; this.dbg.tkW++;
        if (FM.random() < 0.006 * FM.injMul(c.p)) this.injure(c);
        if (FM.random() < 0.72) { this.possess(opp); }
        else { const b = this.ball; b.owner = null; b.vx = rnd(-4, 4); b.vy = rnd(-4, 4); this.lastSide = opp.side; this.possSide = opp.side; opp.noTouch = this.t + 0.3; }
        if (FM.random() < 0.08) this.ev('tackle', opp.side, `${surname(opp.name)} wins the ball from ${surname(c.name)}.`);
        return;
      } else if (r < pS + pF) { this.foul(opp, c); return; }
    }
  }

  foul(def, att, given) { // given: the referee has already blown
    const DT_ = this.teams[def.side], AT = this.teams[att.side];
    const inBox = (att.side === 0 ? att.x > L - 16.5 : att.x < 16.5) && Math.abs(att.y - W / 2) < 20.15;
    // attackers spend a lot of time in the box, but referees only give a penalty for a small share of contacts there
    if (inBox && !given && FM.random() > PEN_AWARD) { def.tackleCD = 1.5; return; }
    def.st.fouls++; DT_.stats.fouls++;
    const r = FM.random(); let card = null;
    if (r < 0.002) card = 'red'; else if (r < 0.002 + (inBox ? 0.14 : 0.09)) card = 'yellow';
    if (card === 'yellow') { def.yc++; DT_.stats.yellow++; if (def.yc >= 2) { card = 'red2'; } }
    this.ev('foul', def.side, `Foul by ${surname(def.name)} on ${surname(att.name)}` + (inBox ? ' in the box!' : '.'), { pid: def.id });
    if (card === 'yellow') this.ev('yellow', def.side, `Yellow card: ${def.name} (${DT_.name}).`, { pid: def.id });
    if (card === 'red' || card === 'red2') {
      def.red = true; def.onPitch = false; def.st.minOff = this.t; DT_.stats.red++;
      this.ev('red', def.side, `RED CARD! ${def.name} (${DT_.name}) is sent off` + (card === 'red2' ? ' for a second yellow.' : '.'), { pid: def.id });
      if (DT_.isUser) this.alerts.push({ type: 'red', ep: def });
      if (def.role === 'GK') this.replaceKeeper(DT_, def);
    }
    if (FM.random() < 0.01 * FM.injMul(att.p)) this.injure(att);
    if (inBox) this.penalty(att.side, att); else this.restart('free', att.side, att.x, att.y, att);
  }

  penalty(side, fouled) {
    const T = this.teams[side], O = this.teams[1 - side];
    let taker = null;
    const pen = p => p.sho + (p.sp.dead ? 15 : 0) + (p.p.h ? p.p.h[3] - 11 : 0);
    for (const p of T.players) if (p.onPitch && p.role !== 'GK' && !p.injured && (!taker || pen(p) > pen(taker))) taker = p;
    const gk = O.players.find(p => p.onPitch && p.role === 'GK');
    const goalX = side === 0 ? L : 0, spot = side === 0 ? L - 11 : 11;
    this.ev('pen', side, `Penalty to ${T.name}! ${surname(taker.name)} steps up.`, { pid: taker.id });
    for (const tm of this.teams) for (const p of tm.players) {
      if (!p.onPitch || p === taker || p === gk) continue;
      if (Math.abs(p.x - goalX) < 20 && Math.abs(p.y - W / 2) < 21) p.x = goalX + (side === 0 ? -1 : 1) * 21;
      p.vx = p.vy = 0;
    }
    taker.x = spot + (side === 0 ? -1.2 : 1.2); taker.y = W / 2; taker.vx = taker.vy = 0;
    if (gk) { gk.x = goalX + (side === 0 ? -0.6 : 0.6); gk.y = W / 2; gk.vx = gk.vy = 0; }
    const b = this.ball; b.x = spot; b.y = W / 2; b.vx = b.vy = 0;
    this.possess(taker); this.pauseT = 3.5; this.setPiece = 'pen'; this.penPending = true;
    this.onResume = () => { if (this.wantsSet('pen', side)) this.startSet('pen', side, taker, strike); else strike(); };
    const strike = () => {
      this.penPending = false;
      const gkv = gk ? gk.gk : 35;
      const pg = clamp(0.76 * (0.9 + taker.sho / 500) / pow(gkv / 70, 0.3) + (taker.sp.dead ? 0.05 : 0) + (taker.p.h ? (taker.p.h[3] - 11) * 0.005 : 0), 0.55, 0.93);
      const r = FM.random();
      const outcome = r < pg ? 'goal' : r < pg + (1 - pg) * 0.7 ? 'saved' : 'miss';
      const ty = W / 2 + (FM.random() < 0.5 ? -1 : 1) * (outcome === 'miss' ? rnd(4.2, 7) : rnd(0.8, 3.2));
      taker.st.shots++; T.stats.shots++;
      if (outcome !== 'miss') { taker.st.sot++; T.stats.sot++; }
      this.lastShot = { ep: taker, dG: 11 };
      this.lastPass = null;
      this.launch(taker, { kind: 'shot', outcome, tx: goalX + (side === 0 ? 0.4 : -0.4), ty, speed: 24 });
    };
  }

  // a keeper who is sent off is replaced: the reserve keeper comes on for an attacker, or an outfield player goes in goal
  replaceKeeper(T, gone) {
    const slot = gone.slotIdx;
    const bk = T.subsLeft > 0 ? T.benchP.find(p => p.pos === 'GK' && p.inj <= 0 && p.susp <= 0) : null;
    const field = T.players.filter(p => p.onPitch && p.role !== 'GK');
    if (bk && field.length) {
      const out = field.slice().sort((a, b) => (b.attacker - a.attacker) || (a.p.ovr - b.p.ovr))[0];
      if (this.substitute(T.side, out.id, bk.id)) { const ep = T.players.find(p => p.id === bk.id); this.applyRole(ep, T.formation, slot); return; }
    }
    const stand = field.sort((a, b) => b.p.gk - a.p.gk)[0];
    if (stand) { this.applyRole(stand, T.formation, slot); this.ev('info', T.side, `${stand.name} goes in goal.`, { pid: stand.id }); }
  }

  injure(ep) {
    if (ep.injured || !ep.onPitch) return;
    ep.injured = true;
    const T = this.teams[ep.side];
    this.ev('injury', ep.side, `${ep.name} (${T.name}) is down injured.`, { pid: ep.id });
    if (T.isUser) { this.alerts.push({ type: 'injury', ep }); }
    else this.aiSubFor(T, ep);
  }

  // ---------- management ----------
  setTactics(side, patch) { Object.assign(this.teams[side].tactics, patch); }

  setFormation(side, key) {
    const T = this.teams[side]; T.formation = key;
    const slots = FORMATIONS[key], pl = T.players.filter(p => p.onPitch);
    const cand = [];
    pl.forEach((p, j) => slots.forEach((s, i) => cand.push([i, j, FM.fitPos(p.p, s[0]) * 100 + p.p.ovr * 0.1])));
    cand.sort((a, b) => b[2] - a[2]);
    const su = new Set(), pu = new Set();
    for (const [i, j] of cand) { if (su.has(i) || pu.has(j)) continue; su.add(i); pu.add(j); this.applyRole(pl[j], key, i); }
  }

  substitute(side, outId, inId) {
    const T = this.teams[side];
    if (T.subsLeft <= 0) return false;
    const out = T.players.find(p => p.id === outId && p.onPitch);
    const bi = T.benchP.findIndex(p => p.id === inId);
    if (!out || bi < 0) return false;
    const inP = T.benchP.splice(bi, 1)[0];
    const ep = this.mkEP(inP, side, out.slotIdx, T);
    ep.x = ep.px = out.x; ep.y = ep.py = out.y;
    ep.st.minOn = this.t;
    out.onPitch = false; out.st.minOff = this.t; out.subbed = true;
    T.players[T.players.indexOf(out)] = ep; T.used.push(ep);
    T.subsLeft--;
    if (this.ball.owner === out) { this.possess(ep); }
    this.ev('sub', side, `Substitution (${T.name}): ${inP.name} replaces ${out.name}.`, { pid: inP.id, oid: out.id });
    return true;
  }

  aiSubFor(T, out) {
    if (T.subsLeft <= 0 || !T.benchP.length) return false;
    let best = null, bs = -1;
    for (const p of T.benchP) { if (p.inj > 0 || p.susp > 0) continue; const s = FM.fitPos(p, out.role) * 100 + p.ovr * 0.3; if (s > bs) { bs = s; best = p; } }
    if (!best) return false;
    return this.substitute(T.side, out.id, best.id);
  }

  aiManage() {
    for (const T of this.teams) {
      if (T.isUser) continue;
      const m = this.minute(), diff = T.score - this.teams[1 - T.side].score;
      for (const p of T.players) if (p.onPitch && p.injured) this.aiSubFor(T, p);
      if (m >= 55 && T.subsLeft > 0 && T.used.length < 8 + (5 - T.subsLeft) + 4) {
        let tired = null;
        for (const p of T.players) if (p.onPitch && p.role !== 'GK' && p.stam < 62 && (!tired || p.stam < tired.stam)) tired = p;
        if (tired) this.aiSubFor(T, tired);
      }
      if (m >= 70 && diff < 0) T.tactics.mentality = 1;
      else if (m >= 78 && diff > 0) T.tactics.mentality = -1;
    }
  }

  // ---------- results ----------
  endAll() {
    for (const T of this.teams) for (const p of T.players) if (p.onPitch && p.st.minOff == null) p.st.minOff = this.t;
  }

  result() {
    const players = [];
    const total = this.t;
    const [h, a] = this.teams;
    for (const T of this.teams) {
      const won = T.score > this.teams[1 - T.side].score, lost = T.score < this.teams[1 - T.side].score;
      for (const ep of T.used) {
        const s = ep.st, off = s.minOff == null ? total : s.minOff;
        const mins = Math.max(0, Math.round((off - s.minOn) / 60));
        if (!mins && !ep.onPitch && ep.subbed) continue;
        const def = ep.role === 'CB' || ep.role === 'LB' || ep.role === 'RB', dm = ep.role === 'DM';
        const conceded = this.teams[1 - T.side].score;
        let r = 6.0 + s.goals * 1.0 + s.assists * 0.6 + s.tackles * (def || dm ? 0.18 : 0.12) + s.saves * 0.2 + s.sot * 0.1 + (s.blocks || 0) * 0.25;
        // defenders have few ways to earn a rating through goals, so the result at the back counts for them
        if (def && mins >= 45) r += conceded === 0 ? 0.5 : -0.12 * Math.min(conceded, 4);
        else if (dm && mins >= 45) r += conceded === 0 ? 0.25 : -0.05 * Math.min(conceded, 4);
        if (s.passes > 5) r += (s.passOk / s.passes - 0.75) * 1.2;
        r += won ? 0.3 : lost ? -0.25 : 0;
        if (ep.role === 'GK' && this.teams[1 - T.side].score === 0) r += 0.6;
        if (ep.role === 'GK') r -= this.teams[1 - T.side].score * 0.25;
        r -= ep.yc * 0.2 + (ep.red ? 1.3 : 0) + s.fouls * 0.1;
        // played to exhaustion: a tired player drags the rating down; a short cameo counts for less either way
        if (mins >= 20) r -= clamp((55 - ep.stam) / 55, 0, 1) * 0.4;
        r = 6.0 + (r - 6.0) * (0.45 + 0.55 * Math.min(1, mins / 60));
        r = clamp(Math.round(r * 10) / 10, 3, 10);
        players.push({ id: ep.id, side: T.side, mins, goals: s.goals, assists: s.assists, shots: s.shots, sot: s.sot, passes: s.passes, passOk: s.passOk, tackles: s.tackles, fouls: s.fouls, saves: s.saves, yc: ep.yc, red: ep.red, injured: ep.injured, stam: Math.round(ep.stam), rating: r });
      }
    }
    const tp = h.stats.poss + a.stats.poss || 1;
    return {
      score: [h.score, a.score], pens: this.pens, weather: this.weather, goals: this.goals, events: this.events, players,
      stats: [h, a].map(T => Object.assign({}, T.stats, { poss: Math.round(T.stats.poss / tp * 100) }))
    };
  }
}

// everything called from outside that can draw a random number runs on the match's own source
for (const k of ['step', 'startSecondHalf', 'substitute', 'setFormation', 'resolveMoment', 'resolveAction']) {
  const f = Match.prototype[k];
  Match.prototype[k] = function (a, b, c) { const old = FM.useRng(this); try { return f.call(this, a, b, c); } finally { FM.useRng(old); } };
}
FM.Match = Match;
FM.PITCH = { L, W, DT };
})(typeof globalThis !== 'undefined' ? globalThis : window);
