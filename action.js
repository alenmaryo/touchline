(function (G) {
'use strict';
// A key moment in third person: for a few seconds the user runs with the ball himself, then shoots or passes.
// This file is only the play on the grass: no screen, no 3D. action_ui.js draws it and reads the controls.
//
// Ground plan, as the attacker sees it: the goal line is z = 0 and the pitch is z > 0, x = 0 is the middle of the goal, x > 0 is to his right, y is height.
const FM = G.FM, { clamp, rnd, randn } = FM, { L, W } = FM.PITCH;
const { hypot, sin, cos, atan2, abs, min, max, sign, PI } = Math;
const STEP = 1 / 60, GW = 3.66, GH = 2.44, R = 0.12, GRAV = 9;
const TIME = 8, TIME_PASS = 2.5, TIME_CAP = 11, CHARGE = 0.8;
const LEVELS = {
  easy: { spd: 0.9, tk: -0.14, gk: 0.05, calm: 1.4 },
  normal: { spd: 0.97, tk: 0, gk: 0, calm: 1 },
  hard: { spd: 1.05, tk: 0.14, gk: -0.05, calm: 0.6 }
};
const near = (a, b) => hypot(a.x - b.x, a.z - b.z);
const turn = (from, to, by) => { let d = (to - from) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return from + clamp(d, -by, by); };
const toScene = (side, x, y) => ({ z: side === 0 ? L - x : x, x: (y - W / 2) * (side === 0 ? 1 : -1) });
const toPitch = (side, p) => ({ x: clamp(side === 0 ? L - p.z : p.z, 0.5, L - 0.5), y: clamp(W / 2 + p.x * (side === 0 ? 1 : -1), 0.5, W - 0.5) });

class Action {
  constructor(match, opts) {
    const mo = match.moment, side = mo.c.side; opts = opts || {};
    this.match = match; this.side = side; this.lv = LEVELS[opts.level] || LEVELS.normal;
    this.rng = FM.hash(match.seed, 'action', match.tick) | 0; // the same chance gives the same defenders
    this.wet = match.weather === 'rain' || match.weather === 'snow';
    this.t = 0; this.left = TIME; this.state = 'ready'; this.after = 0; this.power = 0; this.charging = false; this.passes = []; this.shots = []; this.note = null; this.res = null; this.done = false; this.n = 0;
    this.in = { mx: 0, mz: 0, sprint: false, aim: { x: 0, h: 0.3 }, charge: false, pass: false, skill: false, look: null };
    this.all = []; this.A = []; this.D = [];
    for (const T of match.teams) for (const ep of T.players) {
      if (!ep.onPitch) continue;
      const p = toScene(side, ep.x, ep.y), mine = T.side === side;
      const a = { id: ep.id, ep, mine, gk: ep.role === 'GK', x: p.x, z: p.z, vx: 0, vz: 0, face: mine ? PI : 0, max: match.maxSpd(ep), cd: rnd(0.2, 0.7), stun: 0, lunge: null, play: null };
      this.all.push(a); (mine ? this.A : this.D).push(a);
      if (ep === mo.c) this.hero = a;
    }
    this.gk = this.D.find(a => a.gk) || null;
    const h = this.hero; h.z = max(h.z, 3);
    for (const d of this.D) { // room for a first touch
      const gap = near(d, h), need = d.gk ? 4 : 2.7;
      if (gap < need) { const ux = gap > 0.05 ? (d.x - h.x) / gap : 0, uz = gap > 0.05 ? (d.z - h.z) / gap : -1; d.x = h.x + ux * need; d.z = max(0.6, h.z + uz * need); }
    }
    const g = this.toGoal(h); h.face = atan2(g.x, g.z); for (const d of this.D) d.face = atan2(h.x - d.x, h.z - d.z);
    this.ball = { x: h.x + g.x * 0.5, y: R, z: h.z + g.z * 0.5, vx: 0, vy: 0, vz: 0 };
    this.owner = h; this.touch = 0; this.feint = null; this.feintCD = 0; this.heavy = 0; this.kind = mo.kind || null; this.set = null;
    if (mo.kind) { const p = toScene(side, match.ball.x, match.ball.y); this.ball.x = p.x; this.ball.z = p.z; const o = FM.useRng(this); try { this.setUp(mo); } finally { FM.useRng(o); } } // action_sets.js
  }
  toGoal(a) { const d = hypot(a.x, a.z) || 1; return { x: -a.x / d, z: -a.z / d, d }; }
  act(a, name, o) { a.play = Object.assign({ n: ++this.n, name, mirror: false, rate: 1, from: 0, hold: false }, o); }
  nearest(a, list) { let b = null, bd = 99; for (const o of list) if (!o.gk) { const d = near(a, o); if (d < bd) { bd = d; b = o; } } return [bd, b]; }

  // ---------- one frame ----------
  step(dt) {
    if (this.done) return;
    const old = FM.useRng(this);
    try { this.acc = (this.acc || 0) + min(dt, 0.1); while (this.acc >= STEP && !this.done) { this.acc -= STEP; this.tick(STEP); } } finally { FM.useRng(old); }
  }
  tick(dt) {
    const i = this.in;
    for (const a of this.all) if (a.jump) { a.jump.t += dt; const k = a.jump.t / 0.62; a.up = k > 0 && k < 1 ? sin(k * PI) * a.jump.h : 0; if (k >= 1) a.jump = null; }
    if (this.set && this.set.live) { this.setTick(dt); return; }
    if (this.state === 'ready') { if (i.mx || i.mz || i.charge || i.pass || i.skill) this.state = 'play'; else return; }
    this.t += dt;
    if (this.state === 'over') { this.after += dt; this.moveAll(dt); this.moveBall(dt); if (this.after > (this.res.type === 'shot' ? 2.1 : 1.3)) this.done = true; return; }
    if (this.state === 'play') this.left -= dt;
    for (const a of this.all) { if (a.cd > 0) a.cd -= dt; if (a.stun > 0) a.stun -= dt; }
    if (this.feintCD > 0) this.feintCD -= dt; if (this.heavy > 0) this.heavy -= dt;
    if (this.state === 'play') this.control(dt); else if (this.state === 'loose') this.chase(dt); else if (this.state === 'cross') this.crossTick(dt);
    this.moveAll(dt);
    if (this.state === 'play') { this.defend(dt); if (this.state === 'play' && this.left <= 0 && !this.charging) this.end({ type: 'time', by: this.hero }); }
    if (this.state === 'windup' && (this.wind -= dt) <= 0) this.strike();
    this.moveBall(dt);
  }
  end(res) { if (this.res) return; this.res = res; this.state = 'over'; this.charging = false; if (res.type !== 'shot' && res.type !== 'time') this.owner = ['tackle', 'smother', 'intercept', 'clear', 'held'].includes(res.type) ? res.by : this.owner; }

  // ---------- the user's man ----------
  spread(power) { // standard deviation of a shot, in metres for each metre of distance
    if (this.set && this.set.live) return this.setSpread(power);
    const c = this.hero, e = c.ep, nd = this.nearest(c, this.D)[0];
    return clamp(0.125 - 0.00098 * e.sho, 0.026, 0.1) * (nd < 1.6 ? 1.35 : nd < 2.6 ? 1.12 : 1) * (hypot(c.vx, c.vz) > 6 ? 1.15 : 1) * (1 + max(0, power - 0.85) * 3) * (this.wet ? 1.06 : 1) * (1 + (100 - e.stam) / 400);
  }
  control(dt) {
    const i = this.in, c = this.hero, e = c.ep;
    let m = hypot(i.mx, i.mz); const mx = m > 1 ? i.mx / m : i.mx, mz = m > 1 ? i.mz / m : i.mz; m = min(1, m);
    if (this.feint) {
      const f = this.feint; f.t -= dt; c.vx = f.vx; c.vz = f.vz; if (f.t <= 0) this.feint = null;
    } else {
      const top = c.max * (i.sprint ? 0.91 : 0.66) * (this.charging ? 0.8 : 1), acc = (i.sprint ? 10 : 13) + e.dri * 0.05;
      let ax = mx * top - c.vx, az = mz * top - c.vz; const al = hypot(ax, az), lim = acc * dt; if (al > lim) { ax *= lim / al; az *= lim / al; }
      c.vx += ax; c.vz += az;
    }
    const sp = hypot(c.vx, c.vz);
    if (sp > 0.6) c.face = turn(c.face, atan2(c.vx, c.vz), 11 * dt); else if (this.charging) { const g = this.toGoal(c); c.face = turn(c.face, atan2(g.x, g.z), 8 * dt); }
    if (i.skill) { i.skill = false; this.skill(mx, mz); }
    if (i.pass) { i.pass = false; if (!this.charging) { this.pass(); return; } }
    if (i.charge && !this.charging) { this.charging = true; this.power = 0; }
    if (this.charging) { this.power = min(1.25, this.power + dt / CHARGE); if (!i.charge) this.release(); }
  }
  chase(dt) { // nobody has the ball: the user runs for it, or his man does it alone
    const i = this.in, c = this.hero, m = hypot(i.mx, i.mz); i.pass = i.skill = false; this.looseT += dt;
    if (c.stun > 0) { c.vx *= 1 - 5 * dt; c.vz *= 1 - 5 * dt; return; }
    if (m > 0.1) this.go(c, c.x + i.mx / m * 3, c.z + i.mz / m * 3, c.max, dt); else { const q = this.meet(c); this.go(c, q.x, q.z, c.max * 0.9, dt); }
  }
  skill(mx, mz) {
    if (this.feintCD > 0 || this.charging || this.feint) return;
    const c = this.hero, e = c.ep, [nd, d] = this.nearest(c, this.D), fx = sin(c.face), fz = cos(c.face), rx = -fz, rz = fx; // r = his right
    let s = mx * rx + mz * rz; if (abs(s) < 0.3) s = d ? -((d.x - c.x) * rx + (d.z - c.z) * rz) : 1; s = s >= 0 ? 1 : -1;
    const fwd = clamp(hypot(c.vx, c.vz), 2.5, 5.5);
    this.feint = { t: 0.34, vx: rx * s * 5 + fx * fwd * 0.75, vz: rz * s * 5 + fz * fwd * 0.75 }; this.feintCD = 1.7;
    this.act(c, 'feint', { mirror: s > 0, rate: 1.35 });
    if (!d || nd > 3.3) return;
    if (FM.random() < clamp(0.4 + e.dri * 0.0062 - (d.ep.def - 60) * 0.003 - this.lv.tk * 0.6, 0.35, 0.96)) { d.stun = rnd(0.75, 1.1); d.cd = 1.2; d.lunge = null; this.act(d, 'stumble', { mirror: s < 0, rate: 0.9 }); this.beat = (this.beat || 0) + 1; }
    else this.heavy = 0.7;
  }
  release() {
    this.charging = false; this.in.charge = false; const c = this.hero, run = hypot(c.vx, c.vz);
    this.state = 'windup'; this.wind = 0.11; this.aim = { x: this.in.aim.x, h: this.in.aim.h };
    this.act(c, run > 5.6 ? 'shotRun' : run > 1.5 ? 'shot' : 'shotIdle', { from: run > 1.5 ? 4 : 14, mirror: c.x > 0, rate: 1 });
    c.face = atan2(this.aim.x * GW - c.x, -c.z);
  }
  strike() {
    const c = this.hero, b = this.ball, p = this.power, s = this.spread(p), d = hypot(this.aim.x * GW - b.x, b.z), over = max(0, p - 0.85);
    const x = this.aim.x * GW + randn() * s * d, y = max(R, this.aim.h * GH + randn() * s * d * 0.7 + over * d * 0.075), v = 13 + p * 11 + c.ep.sho * 0.03;
    const dd = hypot(x - b.x, b.z), T = dd / v;
    b.vx = (x - b.x) / T; b.vz = -b.z / T; b.vy = (y - b.y) / T + 0.5 * GRAV * T;
    this.owner = null; this.state = 'shot'; this.shot = { dG: this.toGoal(c).d, x, y, t: 0, T, v, power: p, seen: new Set(), nd: this.nearest(c, this.D)[0] };
    this.keeperPlan();
  }
  // Can he get there? Reaction, then a dive; what is left over is the length of his arms.
  keeperPlan() {
    const g = this.gk, b = this.ball, s = this.shot; if (!g || b.z <= g.z + 0.3) return;
    const q = g.ep.gk, t = (b.z - g.z) / -b.vz, ax = b.ax || 0, x = b.x + b.vx * t + 0.5 * ax * t * t, y = b.y + b.vy * t - 0.5 * (b.g || GRAV) * t * t, dx = x - g.x, free = s.set === 'free';
    const react = max(0, 0.225 - q * 0.0023 + this.lv.gk + FM.random() * 0.07 + (free ? 0.16 + abs(ax) * 0.012 : 0)), go = max(0, t - react), v = (2.1 + q * 0.055) * (free ? 0.55 : 1); // he sees a free kick late, past the wall
    const moved = min(abs(dx), v * max(0, go - 0.05)), ext = min(1, go * 4.5);
    let gap = abs(dx) - moved - 0.36 - ext + (y > 1.95 ? 0.3 + (y - 1.95) * 0.6 : 0) + (free ? max(0, y - 1.3) * 0.5 : 0) + (y < 0.4 && abs(dx) < 1.2 ? 0.1 : 0);
    if (go < 0.06 && abs(dx) > 0.5) gap = 9;
    const on = abs(x) < GW + 0.5 && y < GH + 0.5, save = on && (gap <= 0 ? FM.random() < 0.95 - max(0, s.v - 23) * 0.02 : gap < 0.3 ? FM.random() < 0.4 * (1 - gap / 0.3) : false);
    const far = abs(dx) > 1.15, hit = save ? (dx > 0 ? moved : -moved) : sign(dx) * min(moved, max(0, abs(dx) - 0.5));
    s.gk = { t, react, x, y, save, grab: save && gap < -0.35 && s.v < 24, from: g.x, to: g.x + (abs(dx) < 0.45 ? dx * 0.6 : hit), dx, started: false, far, on: on || abs(x) < GW + 2.2 };
  }

  // ---------- passing ----------
  mates() { return this.A.filter(a => !a.gk && a !== this.hero && near(a, this.hero) < 34); }
  target() { // the team-mate closest to where the user looks
    const c = this.hero, k = this.in.look; let best = null, bs = -9;
    const lx = k ? k.x - c.x : sin(c.face), lz = k ? k.z - c.z : cos(c.face), ll = hypot(lx, lz) || 1;
    for (const a of this.mates()) { const d = near(a, c); if (d < 2.5) continue; const s = ((a.x - c.x) * lx + (a.z - c.z) * lz) / d / ll - d * 0.008; if (s > bs) { bs = s; best = a; } }
    return best;
  }
  pass() {
    const c = this.hero, t = this.target(), b = this.ball; if (!t) return;
    const d0 = near(t, b), lane = min(...this.D.map(d => this.laneGap(d, b, t))), lob = lane < 1 && d0 > 7, v = lob ? 13.5 + c.ep.pas * 0.02 : 13 + c.ep.pas * 0.07;
    let T = d0 / v; const ld = min(1, T) * 0.95; let x = t.x + t.vx * ld, z = t.z + t.vz * ld; const err = (0.25 + (100 - c.ep.pas) * 0.012) * (0.35 + d0 / 22) * (this.nearest(c, this.D)[0] < 2 ? 1.3 : 1);
    x = clamp(x + randn() * err, -W / 2 + 0.5, W / 2 - 0.5); z = max(0.8, z + randn() * err);
    const dd = max(0.5, hypot(x - b.x, z - b.z)); T = dd / v;
    b.vx = (x - b.x) / T; b.vz = (z - b.z) / T; b.vy = lob ? 0.5 * GRAV * T : 0;
    this.owner = null; this.state = 'pass'; this.ps = { from: c, to: t, x, z, t: 0, T, lob, seen: new Set() }; this.beat = 0;
    c.face = atan2(b.vx, b.vz); this.act(c, hypot(c.vx, c.vz) > 1 ? 'pass' : 'passIdle', { from: hypot(c.vx, c.vz) > 1 ? 3 : 27, rate: 1.1 });
    this.passes.push({ from: c.id, to: t.id, ok: false });
  }
  laneGap(d, a, b) { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, k = clamp(((d.x - a.x) * dx + (d.z - a.z) * dz) / l, 0, 1); return k > 0.95 ? 9 : hypot(d.x - a.x - dx * k, d.z - a.z - dz * k); }

  // ---------- everybody else ----------
  go(a, x, z, top, dt, face) {
    const dx = x - a.x, dz = z - a.z, d = hypot(dx, dz), v = top * min(1, d / 1.2), ux = d > 0.05 ? dx / d : 0, uz = d > 0.05 ? dz / d : 0;
    let ax = ux * v - a.vx, az = uz * v - a.vz; const al = hypot(ax, az), lim = 12 * dt; if (al > lim) { ax *= lim / al; az *= lim / al; }
    a.vx += ax; a.vz += az;
    const sp = hypot(a.vx, a.vz); if (face != null) a.face = turn(a.face, face, 9 * dt); else if (sp > 0.5) a.face = turn(a.face, atan2(a.vx, a.vz), 9 * dt);
  }
  moveAll(dt) {
    const h = this.hero; this.think(dt); // action_ai.js
    if (this.state !== 'play' && this.state !== 'over' && this.state !== 'loose' && this.state !== 'cross') { const k = this.state === 'windup' ? 1.5 : 2.6; h.vx *= 1 - k * dt; h.vz *= 1 - k * dt; }
    // bodies do not overlap
    for (let i = 0; i < this.all.length; i++) for (let j = i + 1; j < this.all.length; j++) {
      const p = this.all[i], q = this.all[j], dx = p.x - q.x, dz = p.z - q.z; if (dx > 0.75 || dx < -0.75 || dz > 0.75 || dz < -0.75) continue;
      const d = hypot(dx, dz); if (d >= 0.75 || d < 0.001) continue;
      const k = (0.75 - d) * 0.5, w = clamp(0.5 + (q.ep.phy - p.ep.phy) / 120, 0.2, 0.8); p.x += dx / d * k * w * 1.6; p.z += dz / d * k * w * 1.6; q.x -= dx / d * k * (1 - w) * 1.6; q.z -= dz / d * k * (1 - w) * 1.6;
    }
    for (const a of this.all) { a.x = clamp(a.x + a.vx * dt, -W / 2 + 0.4, W / 2 - 0.4); a.z = clamp(a.z + a.vz * dt, a === h ? 0.5 : 0.3, L); }
  }
  dive(g, p) {
    const a = abs(p.dx), y = p.y, rate = (n, at) => clamp(at / 100 / max(0.08, p.t - p.react), 0.85, 2.6);
    let name, at, left = true; // left: the clip goes to the keeper's own left (+x) before mirroring
    if (a < 0.45) { [name, at] = y > 2 ? ['holdHigh', 12] : y > 1 ? ['holdTrunk', 10] : y > 0.4 ? ['holdKnee', 9] : ['holdLow', 14]; this.act(g, name, { rate: rate(name, at), hold: true }); return; }
    if (y < 0.55) [name, at] = p.far ? ['diveLow', 36] : ['catchLow', 36];
    else { left = false; [name, at] = y > 1.75 ? ['diveHigh', 31] : y > 1.2 ? ['diveTrunk', 31] : p.far ? ['diveMid', 31] : ['catchMid', 17]; }
    const from = name === 'catchMid' ? 0 : 10; this.act(g, name, { mirror: left ? p.dx < 0 : p.dx > 0, from, rate: rate(name, at - from), hold: true });
  }

  // ---------- duels ----------
  chance(d) {
    const h = this.hero, run = hypot(h.vx, h.vz), back = ((d.x - h.x) * sin(h.face) + (d.z - h.z) * cos(h.face)) / (near(d, h) || 1) < -0.3;
    return clamp(0.5 + (d.ep.def - h.ep.dri) * 0.007 + this.lv.tk + (run > 6 ? 0.1 : 0) + (this.heavy > 0 ? 0.25 : 0) - (this.feint ? 0.55 : 0) - (back ? 0.12 : 0), 0.05, 0.9);
  }
  defend(dt) {
    const h = this.hero, b = this.ball, g = this.gk;
    for (const d of this.D) {
      if (d.gk || d.stun > 0 || d.lunge || d.cd > 0) continue;
      const gap = near(d, b), front = (d.x - h.x) * sin(h.face) + (d.z - h.z) * cos(h.face);
      const body = near(d, h), slow = hypot(h.vx, h.vz) < 3.5, open = this.wave > 0.55 || this.heavy > 0 || slow || gap < 0.95;
      if (d.job && d.job.k === 'mark' && gap > 1.1) continue;
      if (gap < 1.45 && open && !this.feint || slow && body < 1.05 && gap < 1.7) { d.lunge = { t: 0, hit: 0.13, len: 0.4, v: 4.2, slide: false }; this.act(d, 'poke', { rate: 0.85, mirror: FM.random() < 0.5 }); d.face = atan2(b.x - d.x, b.z - d.z); }
      else if (front < 0.5 && gap < 2.7 && hypot(h.vx, h.vz) > 4.5 && this.toGoal(h).d < 24 && FM.random() < dt * (this.toGoal(h).d < 17 ? 1.5 : 0.8)) { d.lunge = { t: 0, hit: 0.26, len: 0.75, v: d.max * 1.06, slide: true }; this.act(d, 'slide', { from: 8, rate: 1, hold: true }); d.face = atan2(b.x + h.vx * 0.25 - d.x, b.z + h.vz * 0.25 - d.z); }
    }
    if (g && g.cd <= 0 && near(g, b) < 1.7) {
      g.cd = 0.9; g.face = atan2(b.x - g.x, b.z - g.z);
      if (FM.random() < clamp(0.55 + (g.ep.gk - h.ep.dri) * 0.006 + this.lv.tk - (this.feint ? 0.35 : 0), 0.1, 0.9)) { this.act(g, 'smother', { from: 6, rate: 1.1, hold: true }); this.end({ type: 'smother', by: g }); }
      else { this.act(g, 'smother', { from: 6, rate: 1.1, hold: true }); g.stun = 1.1; g.cd = 2; }
    }
  }
  lunge(d, dt) {
    const l = d.lunge, b = this.ball, h = this.hero; l.t += dt;
    const k = l.slide ? max(0.2, 1 - l.t / 0.9) : 1 - l.t / l.len * 0.6; d.vx = sin(d.face) * l.v * k; d.vz = cos(d.face) * l.v * k;
    if (!l.tried && l.t >= l.hit && this.state === 'play') {
      l.tried = true; const reach = l.slide ? 1.25 : 1.15, through = !l.slide && near(d, b) >= reach && near(d, b) < 1.6 && near(d, h) < 1.1;
      if (near(d, b) < reach || through) {
        if (FM.random() < this.chance(d) + (l.slide ? 0.05 : 0) - (through ? 0.18 : 0)) { this.act(h, l.slide ? 'trip' : 'bump', { from: 6, hold: l.slide }); this.end({ type: 'tackle', by: d }); }
        else if (FM.random() < (l.slide ? 0.09 : through ? 0.07 : 0.03)) { this.act(h, 'trip', { from: 4, hold: true }); this.end({ type: 'foul', by: d, on: h }); }
      }
    }
    if (l.t >= l.len) { d.lunge = null; d.stun = l.slide ? 0.9 : 0.45; d.cd = (l.slide ? 1.8 : 1) * this.lv.calm + rnd(0, 0.5); }
  }

  // ---------- ball ----------
  moveBall(dt) {
    const b = this.ball, h = this.hero;
    if (this.owner) {
      const o = this.owner, sp = hypot(o.vx, o.vz);
      if (o.gk && this.res) { b.x += (o.x + sin(o.face) * 0.5 - b.x) * 0.2; b.z += (o.z + cos(o.face) * 0.5 - b.z) * 0.2; b.y += (0.3 - b.y) * 0.2; return; }
      if (this.res && this.res.type === 'foul') { b.x += b.vx * dt; b.z += b.vz * dt; b.vx *= 0.97; b.vz *= 0.97; return; }
      this.touch += dt * (1.2 + sp * 0.42); // he pushes the ball on with every other step
      const wave = this.wave = 0.5 + 0.5 * sin(this.touch * 2 * PI), off = 0.42 + sp * 0.045 + wave * sp * 0.05 + (this.heavy > 0 ? 0.45 : 0), k = 1 - Math.exp(-16 * dt), px = b.x, pz = b.z;
      b.x += (o.x + sin(o.face) * off - b.x) * k; b.z += (o.z + cos(o.face) * off - b.z) * k; b.z = max(0.15, b.z); b.y += (R - b.y) * k; b.vx = (b.x - px) / dt; b.vz = (b.z - pz) / dt; b.vy = 0;
      return;
    }
    if (b.held) { const g = this.gk; b.x += (g.x + b.held - b.x) * 0.25; b.y += (0.35 - b.y) * 0.05; return; }
    const ox = b.x, oz = b.z, oy = b.y;
    b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; const shot = this.state === 'shot'; if (shot && b.ax) b.vx += b.ax * dt; if (b.y > R || b.vy > 0) b.vy -= (shot && b.g || GRAV) * dt;
    if (b.y < R) { b.y = R; b.vy = b.vy < -1 ? -b.vy * 0.5 : 0; const k = this.state === 'over' ? 2.5 : this.state === 'loose' ? 0.9 : 0; b.vx *= 1 - k * dt; b.vz *= 1 - k * dt; }
    if (this.net) { // inside the goal
      const w = this.net; b.vx *= 1 - 5 * dt; if (b.z < -1.75) { b.z = -1.75; b.vz *= -0.12; w.hit = w.hit || { x: b.x, y: b.y, t: this.t }; } if (abs(b.x) > GW - 0.15) { b.x = sign(b.x) * (GW - 0.15); b.vx *= -0.1; } if (b.y > GH - 0.2) { b.y = GH - 0.2; b.vy = 0; } return;
    }
    if (this.state === 'shot') this.shotFlight(ox, oy, oz);
    else if (this.state === 'pass') this.passFlight(dt);
    else if (this.state === 'loose') this.looseBall(dt);
    void h;
  }
  // A save, a block or the woodwork is not the end: the ball is there for whoever gets to it first.
  rebound(res, note) {
    this.ball.ax = this.ball.g = 0; this.shots.push(res); this.note = { n: this.shots.length, k: note }; this.shot = null; this.ps = null; this.state = 'loose'; this.looseT = 0; this.charging = false; this.in.charge = false; this.owner = null;
    this.hero.stun = 0.25; if (res.outcome === 'saved' && this.gk) { this.gk.stun = rnd(0.75, 1.05) - this.gk.ep.gk * 0.003; this.gk.up = false; } if (this.shots.length > 3 || this.t > 15) this.end({ type: 'time', by: this.hero, loose: true });
  }
  looseBall(dt) {
    const b = this.ball; let who = null, wd = 9;
    for (const a of this.all) { if (a.stun > 0 || a.lunge) continue; const q = near(a, b), r = a.gk && !a.mine ? 1.25 : 0.85; if (q < r && b.y < (a.gk ? 2.2 : 1.1) && q / r < wd && this.looseT > 0.12) { wd = q / r; who = a; } }
    if (who && who.mine) { this.take(who); return; }
    if (who) { this.owner = who; this.act(who, who.gk ? 'smother' : 'pass', { from: who.gk ? 6 : 3, rate: 1.1, hold: who.gk }); this.end({ type: who.gk ? 'held' : 'clear', by: who }); return; }
    if (b.z < 0 || abs(b.x) > W / 2) { this.end({ type: 'out', last: this.shots.length ? this.shots[this.shots.length - 1].wood ? 'A' : 'D' : this.note && this.note.k === 'cleared' ? 'D' : 'A' }); return; }
    if (this.looseT > 3.5) this.end({ type: 'time', by: this.hero, loose: true });
  }
  take(a) { // an attacker has it: he is the user's man now
    const b = this.ball; this.ps = null; this.hero = a; this.owner = a; this.state = 'play'; this.left = clamp(max(this.left, 0) + (this.shots.length ? 0.8 : TIME_PASS), 1.8, max(1.8, TIME_CAP - this.t)); this.feint = null; this.feintCD = 0.3; this.heavy = 0; b.vy = 0; for (const d of this.D) d.cd = max(d.cd, this.shots.length ? 0.25 : 0.35);
  }
  shotFlight(ox, oy, oz) {
    const b = this.ball, s = this.shot, c = this.hero; s.t += STEP;
    for (const d of this.D) { // a body in the way
      if (d.gk || s.seen.has(d) || d.stun > 0.3) continue;
      const q = hypot(d.x - b.x, d.z - b.z), st = q > 0.5; if (q > 0.85 || b.y > (st ? 0.9 : 1.78 + (d.up || 0)) || b.y < (d.up || 0) - 0.1) continue; if (st && s.t < 0.12) continue; // the last bit with a stretched leg
      s.seen.add(d); if (FM.random() > (this.set && this.set.wall.includes(d) ? st ? 0 : 1 : clamp(0.5 + d.ep.def * 0.004, 0.5, 0.9) * (st ? 0.4 : 1))) continue;
      b.vx = b.vx * -0.15 + rnd(-3, 3); b.vz *= -rnd(0.12, 0.3); b.vy = rnd(1, 3.5); this.act(d, st ? 'pokeSide' : 'bump', { rate: 1.3 }); this.rebound({ type: 'shot', outcome: 'blocked', by: c, block: d, dG: s.dG, nd: s.nd }, 'blocked'); return;
    }
    const p = s.gk;
    if (p && !p.past && b.z <= this.gk.z + 0.15) {
      p.past = true;
      if (p.save) {
        if (p.grab) { b.held = clamp(p.x - this.gk.x, -0.7, 0.7); b.vx = b.vy = b.vz = 0; }
        else { b.vx = sign(p.dx || 1) * rnd(4, 8); b.vz = rnd(1, 5); b.vy = rnd(0.5, 3); }
        const r = { type: 'shot', outcome: 'saved', by: c, grab: p.grab, dG: s.dG, nd: s.nd }; if (p.grab) this.end(r); else this.rebound(r, 'saved'); return;
      }
    }
    if (b.z > 0) return;
    const k = oz / (oz - b.z), x = ox + (b.x - ox) * k, y = oy + (b.y - oy) * k, ax = abs(x);
    if (ax < GW - R * 0.6 && y < GH - R * 0.6) { this.net = { x, y }; this.act(c, 'joy', { rate: 1 }); this.end({ type: 'shot', outcome: 'goal', by: c, x, y, dG: s.dG, nd: s.nd }); return; }
    const post = abs(ax - GW) < 0.17 && y < GH + 0.1, bar = abs(y - GH) < 0.17 && ax < GW + 0.1;
    if (post || bar) { b.z = 0.15; b.vz = abs(b.vz) * 0.45; if (bar) b.vy = y > GH ? 3 : -3; if (post) b.vx = -b.vx * 0.5 + sign(x) * (ax > GW ? 3 : -3); this.rebound({ type: 'shot', outcome: 'miss', wood: post ? 'post' : 'bar', by: c, dG: s.dG, nd: s.nd }, post ? 'post' : 'bar'); return; }
    this.act(c, 'sad', {}); this.end({ type: 'shot', outcome: 'miss', wood: null, high: y >= GH, by: c, x, y, dG: s.dG, nd: s.nd });
  }
  passFlight(dt) {
    const b = this.ball, q = this.ps; q.t += dt;
    for (const d of this.D) {
      if (q.seen.has(d) || d.stun > 0) continue;
      if (near(d, b) > (d.gk ? 1.3 : 0.85) || b.y > (d.gk ? 2.3 : 1.7)) continue;
      q.seen.add(d); if (d.gk || FM.random() < clamp(0.4 + d.ep.def * 0.005, 0.4, 0.92)) { this.act(d, d.gk ? 'holdTrunk' : 'poke', { rate: 1.2 }); this.owner = d; this.end({ type: 'intercept', by: d }); return; }
    }
    for (const a of this.A) {
      if (a === q.from || a.gk || near(a, b) > 1.05 || b.y > 1.9) continue;
      const P = this.passes[this.passes.length - 1]; P.to = a.id; P.ok = true; this.take(a);
      return;
    }
    if (q.t > q.T && b.y <= R + 0.01) { b.vx *= 1 - 1.4 * dt; b.vz *= 1 - 1.4 * dt; q.x = b.x + b.vx * 0.3; q.z = max(0.5, b.z + b.vz * 0.3); }
    if (b.z < 0 || abs(b.x) > W / 2) { this.end({ type: 'out', last: 'A' }); return; }
    if (q.t > 4) this.end({ type: 'time', by: this.hero, loose: true });
  }

  // ---------- what the match needs to know ----------
  report() {
    const r = this.res || { type: 'time', by: this.hero }, b = toPitch(this.side, this.ball);
    return { kind: this.kind, header: !!(this.shot && this.shot.set === 'header'), type: r.type, outcome: r.outcome, wood: r.wood, high: r.high, grab: r.grab, dG: r.dG, nd: r.nd, by: (r.by || this.hero).id, hero: this.hero.id, block: r.block && r.block.id, loose: !!r.loose, last: r.last, shots: this.shots.map(q => ({ by: q.by.id, outcome: q.outcome, wood: q.wood, block: q.block && q.block.id, dG: q.dG })), time: this.t, passes: this.passes, out: r.type === 'out' && { x: this.side === 0 ? L - this.ball.z : this.ball.z, y: W / 2 + this.ball.x * (this.side === 0 ? 1 : -1) }, ball: b, pos: this.all.map(a => Object.assign({ id: a.id, mine: a.mine }, toPitch(this.side, a))) };
  }
}
FM.Action = Action;
FM.ACTION = { GW, GH, R, TIME, LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : window);
