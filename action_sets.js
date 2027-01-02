(function (G) {
'use strict';
// Free kicks, penalties and corners in third person: an extra first act for action.js. Once the ball is struck the ordinary play takes over.
const FM = G.FM, { clamp, rnd, randn } = FM, { W } = FM.PITCH, { GW, GH, R } = FM.ACTION;
const { hypot, sin, cos, atan2, abs, min, max, PI } = Math;
const near = (a, b) => hypot(a.x - b.x, a.z - b.z), WALL = 9.15, HEAD = 1.75, BEND = 8.5;
const air = a => a.ep.phy * 0.6 + a.ep.sho * 0.15 + (a.ep.sp && a.ep.sp.air ? 18 : 0);

Object.assign(FM.Action.prototype, {
  setUp(mo) {
    const s = this.set = { k: mo.kind, live: true, curve: 0, age: 0, intent: 'shot', wall: [], ph: rnd(0, 6), mark: null }, h = this.hero, b = this.ball, A = this.A.filter(a => !a.gk && a !== h), D = this.D.filter(d => !d.gk), g = this.gk, side = b.x >= 0 ? 1 : -1;
    const put = (a, x, z) => { a.x = x; a.z = max(0.4, z); a.vx = a.vz = 0; a.cd = 0.4; a.spot = null; }, look = (a, p) => { a.face = atan2(p.x - a.x, p.z - a.z); }; this.owner = null; b.y = R; b.vx = b.vy = b.vz = 0; this.left = 5;
    const mark = (m, gap) => { let q = null, qd = 99; for (const d of D) if (!d.used) { const e = near(d, m); if (e < qd) { qd = e; q = d; } } if (!q) return; q.used = true; const e = this.toGoal(m); put(q, m.x + e.x * gap + rnd(-0.3, 0.3), m.z + e.z * gap); q.job = { k: 'mark', id: '' + m.id, m }; };
    if (s.k === 'pen') {
      b.x = 0; b.z = 11; put(h, 0.9, 14.1); if (g) { put(g, 0, 0.35); g.face = 0; }
      A.forEach((a, i) => put(a, -9 + i * 2.3 + rnd(-0.4, 0.4), i < 8 ? 17.6 + abs(i - 3.5) * 0.25 + rnd(0, 0.8) : 40)); D.forEach((d, i) => { d.used = true; put(d, -8 + i * 2.2 + rnd(-0.4, 0.4), i < 8 ? 17.2 + abs(i - 3.5) * 0.2 + rnd(0, 0.6) : 42); });
    } else if (s.k === 'free') {
      const e = this.toGoal(b), wide = abs(b.x) / max(1, b.z); b.z = max(b.z, 4); s.n = e.d > 30 || wide > 1.5 ? 2 : e.d > 25 ? 3 : e.d > 20 ? 4 : 5; put(h, b.x - e.x * 2.7 - e.z * 0.9, b.z - e.z * 2.7 + e.x * 0.9);
      const nx = side * 2.35, l = hypot(nx - b.x, b.z), ux = (nx - b.x) / l, uz = -b.z / l, big = D.slice().sort((p, q) => q.ep.phy - p.ep.phy); // the wall shields the near post
      for (let i = 0; i < s.n; i++) { const d = big[i], o = (i - (s.n - 1) / 2) * 0.58; d.used = true; put(d, b.x + ux * WALL - uz * o, b.z + uz * WALL + ux * o); d.job = { k: 'zone', i: 0, x: d.x, z: max(3, d.z - 3) }; s.wall.push(d); look(d, b); }
      const line = clamp(b.z * 0.5, 7, 15); [[-side * 2, line], [-side * 5.5, line + 0.6], [side * 4.5, line + 0.4], [-side * 9, line + 1.6], [side * 9.5, line + 2.5]].forEach((q, i) => { if (A[i]) { put(A[i], q[0] + rnd(-0.5, 0.5), q[1]); if (i < 4) mark(A[i], 0.95); } });
      A.slice(5).forEach((a, i) => put(a, -6 + i * 7, b.z + 7 + i * 4)); D.filter(d => !d.used).forEach((d, i) => put(d, [-11, 9, 0, 14, -16][i % 5], line + 3 + i)); for (const d of D) { const q = near(d, b); if (q < WALL) put(d, b.x + (d.x - b.x) / q * WALL, b.z + (d.z - b.z) / q * WALL); } if (g) { put(g, -side * 1.0, 0.7); look(g, b); }
    } else { // corner
      b.x = side * (W / 2 - 0.45); b.z = 0.45; put(h, side * (W / 2 + 0.9), 2.5);
      [[-side * 1.2, 11.6], [side * 1.6, 11], [-side * 4.4, 12.2], [side * 4.8, 10.4], [-side * 7.2, 10.8], [side * 1, 19]].forEach((q, i) => { if (A[i]) { put(A[i], q[0] + rnd(-0.5, 0.5), q[1] + rnd(-0.5, 0.5)); if (i < 5) mark(A[i], 1); } });
      A.slice(6).forEach((a, i) => put(a, -8 + i * 9, 32 + i * 6)); const rest = D.filter(d => !d.used); [[side * 3.3, 1], [0, 5], [-side * 2.6, 5.2], [side * 7, 9], [0, 17]].forEach((q, i) => { if (rest[i]) { put(rest[i], q[0], q[1]); rest[i].job = { k: 'zone', i, x: q[0], z: q[1] }; } }); if (g) put(g, -side * 0.4, 0.9);
      s.mark = { x: -side * 1.5, z: 7 };
    }
    for (const a of this.all) { if (a !== h && !s.wall.includes(a)) look(a, b); delete a.used; } look(h, s.k === 'corner' ? { x: 0, z: 8 } : { x: 0, z: 0 });
  },
  dG() { return this.toGoal(this.ball).d; },
  // nerves: the aim wanders a little, less for a good taker
  sway() { const s = this.set; if (!s || !s.live || s.k === 'corner') return { x: 0, h: 0 }; const e = this.hero.ep, k = (s.k === 'pen' ? 0.13 : 0.08) * (1.7 - (e.sho + (e.sp && e.sp.dead ? 12 : 0)) / 75) * (this.charging ? 1 : 0.5); return { x: sin(s.age * 2.3 + s.ph) * k, h: sin(s.age * 3.1 + s.ph * 2) * k * 0.9 }; },
  setSpread(p) { const s = this.set, e = this.hero.ep; return clamp(0.125 - 0.00098 * e.sho, 0.026, 0.1) * (s.k === 'pen' ? 0.6 : 0.62) * (e.sp && e.sp.dead ? 0.78 : 1) * (1 + max(0, p - 0.85) * 3) * (1 + abs(s.curve) * 0.15) * (this.wet ? 1.06 : 1); },
  kick(p, aim) { // the flight of a placed shot: start speed, bend and dip
    const s = this.set, b = this.ball, free = s.k === 'free', x = aim.x * GW, y = max(R, aim.h * GH), v = (free ? 16 : 15.5) + p * 13 + this.hero.ep.sho * 0.03, T = hypot(x - b.x, b.z) / v, g = free ? 15 : 9, ax = s.curve * BEND * (free ? 1 : 0.5); return { T, g, ax, v, vx: (x - b.x) / T - 0.5 * ax * T, vz: -b.z / T, vy: (y - b.y) / T + 0.5 * g * T, x, y };
  },
  preview() { // the line on the grass and in the air that the user sees while he aims
    const s = this.set, b = this.ball, out = []; if (!s || !s.live) return out;
    if (s.k === 'corner') { const q = this.in.look || s.mark, x = clamp(q.x, -18, 18), z = clamp(q.z, 1.5, 20), T = this.crossTime(x, z, this.charging ? this.power : 0.5); s.mark = { x, z }; for (let i = 1; i <= 26; i++) { const t = T * i / 26; out.push([b.x + (x - b.x) * i / 26, b.y + ((HEAD - b.y) / T + 4.5 * T) * t - 4.5 * t * t, b.z + (z - b.z) * i / 26]); } return out; }
    const w = this.sway(), k = this.kick(this.charging ? max(0.25, this.power) : 0.65, { x: this.in.aim.x + w.x, h: max(0, this.in.aim.h + w.h) }); for (let i = 1; i <= 22; i++) { const t = k.T * i / 22 * (s.k === 'pen' ? 0.5 : 0.72); out.push([b.x + k.vx * t + 0.5 * k.ax * t * t, b.y + k.vy * t - 0.5 * k.g * t * t, b.z + k.vz * t]); } return out;
  },
  crossTime(x, z, p) { return hypot(x - this.ball.x, z - this.ball.z) / (14.5 + min(1, p) * 8); },
  setTick(dt) {
    const s = this.set, i = this.in, h = this.hero, b = this.ball; s.age += dt;
    for (const a of this.all) if (a !== h && !a.gk) { a.vx = a.vz = 0; } if (this.gk) { const g = this.gk; if (s.k === 'pen') { const x = sin(s.age * 1.7) * 0.35; g.vx = (x - g.x) * 3; g.x += g.vx * dt; g.face = 0; } }
    if (this.state !== 'windup') {
      s.curve = clamp(s.curve + (i.side || 0) * 1.5 * dt, -1, 1);
      if (i.pass && s.k === 'free') { i.pass = false; if (this.target()) { s.intent = 'pass'; this.run(); } return; } i.pass = i.skill = false;
      if (i.charge && !this.charging) { this.charging = true; this.power = 0; this.state = 'aim'; }
      if (this.charging) { this.power = min(1.25, this.power + dt / 0.95); if (!i.charge) { const w = this.sway(); this.aim = { x: i.aim.x + w.x, h: max(0, i.aim.h + w.h) }; this.charging = false; this.run(); } }
      return;
    }
    // the run-up
    this.wind -= dt; const k = clamp(1 - this.wind / s.T, 0, 1), fx = b.x - s.ux * 0.42 + s.uz * 0.16, fz = b.z - s.uz * 0.42 - s.ux * 0.16, e = k * k * (3 - 2 * k), px = h.x, pz = h.z; h.x = s.x0 + (fx - s.x0) * e; h.z = s.z0 + (fz - s.z0) * e; h.vx = (h.x - px) / dt; h.vz = (h.z - pz) / dt;
    if (!s.swing && this.wind < 0.13) { s.swing = true; this.act(h, s.k === 'corner' ? 'pass' : 'shot', { from: s.k === 'corner' ? 0 : 2, mirror: false, rate: 1 }); } if (this.wind <= 0) this.struck();
  },
  run() { const s = this.set, h = this.hero, b = this.ball, t = s.intent === 'pass' ? this.target() : s.k === 'corner' ? s.mark : { x: this.aim.x * GW, z: 0 }, l = hypot(t.x - b.x, t.z - b.z) || 1; this.state = 'windup'; s.T = this.wind = s.k === 'pen' ? 0.62 : 0.5; s.x0 = h.x; s.z0 = h.z; s.ux = (t.x - b.x) / l; s.uz = (t.z - b.z) / l; h.face = atan2(s.ux, s.uz); },
  struck() {
    const s = this.set, b = this.ball, h = this.hero, p = this.power; s.live = false; h.vx *= 0.3; h.vz *= 0.3;
    if (s.intent === 'pass') { this.owner = h; this.pass(); return; }
    if (s.k === 'corner') { this.cross(); return; }
    const d = this.dG(), sp = this.setSpread(p), over = max(0, p - 0.85), aim = { x: this.aim.x + randn() * sp * d / GW, h: max(0.02, this.aim.h + (randn() * sp * d * 0.7 + over * d * 0.06) / GH) }, k = this.kick(p, aim);
    Object.assign(b, { vx: k.vx, vy: k.vy, vz: k.vz, ax: k.ax, g: k.g }); this.state = 'shot'; this.shot = { dG: d, x: k.x, y: k.y, t: 0, T: k.T, v: k.v, power: p, seen: new Set(), nd: 9, set: s.k };
    for (const w of s.wall) w.jump = { t: -rnd(0.02, 0.1), h: 0.2 + w.ep.phy * 0.0016 };
    if (s.k === 'pen') this.penPlan(); else this.keeperPlan();
  },
  // A penalty is too fast to wait for: he picks a side, sometimes from the way the taker looks.
  penPlan() {
    const g = this.gk, s = this.shot; if (!g) return; const q = g.ep.gk, mid = abs(s.x) < 0.9, r = FM.random(), right = r < 0.4 + q * 0.0017 - this.lv.gk * 2 + (s.power < 0.35 ? 0.12 : 0), stay = !right && r > 0.95, dir = (s.x >= 0 ? 1 : -1) * (right ? 1 : -1), x = s.x, y = s.y, on = abs(x) < GW + 0.4 && y < GH + 0.4;
    const reach = 1.62 + q * 0.0165 - max(0, s.v - 24) * 0.05 - max(0, y - 1.2) * 0.55, ok = on && (stay ? mid : right && !mid ? abs(x - g.x) < reach + 0.35 : false), t = (this.ball.z - g.z) / -this.ball.vz, save = ok && FM.random() < 0.92, go = stay ? 0 : dir * (right ? min(abs(x - g.x) * 0.72, 1.9) : 1.7);
    s.gk = { t, react: 0.02, x: right ? x : dir * 2.6, y: right ? y : rnd(0.3, 1.5), save, grab: save && s.v < 22 && FM.random() < 0.5, from: g.x, to: g.x + go, dx: stay ? 0 : right ? x - g.x : dir * 2.6, started: false, far: true, on: true };
  },

  // ---------- corners ----------
  cross() {
    const s = this.set, b = this.ball, h = this.hero, e = h.ep, p = this.power, d = hypot(s.mark.x - b.x, s.mark.z - b.z), err = (0.3 + (100 - e.pas) * 0.022) * (e.sp && e.sp.dead ? 0.7 : 1) * (1 + max(0, p - 0.85) * 2.5) * (this.wet ? 1.1 : 1);
    const x = clamp(s.mark.x + randn() * err, -24, 24), z = max(0.8, s.mark.z + randn() * err), T = this.crossTime(x, z, p); Object.assign(b, { vx: (x - b.x) / T, vz: (z - b.z) / T, vy: (HEAD - b.y) / T + 4.5 * T, ax: 0, g: 0 }); void d;
    let to = null, bt = 99; for (const a of this.A) if (!a.gk && a !== h) { const t = this.arrive(a, x, z); if (t < bt) { bt = t; to = a; } }
    this.ps = { from: h, to, x, z, t: 0, T, lob: true, cross: true, seen: new Set() }; this.passes.push({ from: h.id, to: to.id, ok: false }); this.state = 'cross'; this.hero = to; this.in.charge = false; this.in.head = false; s.hit = null; this.fliers = null; this.clock = 0;
  },
  crossTick(dt) {
    const q = this.ps, b = this.ball, s = this.set, m = q.to, left = q.T - (q.t += dt), i = this.in; i.pass = i.skill = false;
    if (i.head) { i.head = false; if (s.hit == null && left < 0.75) { s.hit = left; this.note = { n: 'h' + this.t, k: abs(left - 0.1) < 0.07 ? 'perfect' : left > 0.1 ? 'early' : 'late' }; } }
    if (!this.fliers && left < 0.27) { this.fliers = [m]; const o = this.D.filter(d => !d.gk && near(d, q) < 1.7).sort((p, r) => near(p, q) - near(r, q))[0]; if (o) this.fliers.push(o); for (const a of this.fliers) { a.face = a === m ? atan2(-a.x, -a.z) : atan2(b.x - a.x, b.z - a.z); this.act(a, 'header', { from: 7, rate: 1 }); } const g = this.gk; if (g && near(g, q) < 1.9) { this.fliers.push(g); this.act(g, 'holdHigh', { rate: 0.8, hold: true }); } }
    if (left > 0) return; this.set.done = true;
    const g = this.gk, dm = near(m, b), o = this.fliers.find(a => !a.mine && !a.gk), f = s.hit == null ? 0.35 : clamp(1 - abs(s.hit - 0.1) / 0.4, 0, 1); // how well he timed it
    const loose = (vx, vy, vz) => { Object.assign(b, { vx, vy, vz }); this.ps = null; this.state = 'loose'; this.looseT = 0; this.shot = null; };
    if (g && near(g, b) < 1.7 && FM.random() < clamp(0.45 + g.ep.gk * 0.005 + this.lv.tk, 0.4, 0.93)) { this.owner = g; this.ps = null; this.end({ type: 'held', by: g }); return; }
    if (dm > 1.35) { loose(b.vx * 0.8, b.vy, b.vz * 0.8); return; }
    if (FM.random() > (o ? clamp(0.42 + (air(m) - air(o)) * 0.007 + f * 0.33 - this.lv.tk * 0.7, 0.12, 0.92) : 0.98)) { const w = o || m, l = this.toGoal(w); loose(-l.x * rnd(5, 9) + rnd(-3, 3), rnd(3, 5), -l.z * rnd(6, 10)); this.note = { n: 'c' + this.t, k: 'cleared' }; if (o) o.stun = 0.3; m.stun = 0.35; return; }
    this.passes[this.passes.length - 1].ok = true; this.ps = null; const a = s.hit == null ? { x: (g && g.x > 0 ? -1 : 1) * 0.55, h: 0.4 } : i.aim, d = hypot(a.x * GW - b.x, b.z), sp = clamp(0.135 - air(m) * 0.0009, 0.045, 0.11) * (1.55 - f * 0.75), x = a.x * GW + randn() * sp * d, y = max(R, a.h * GH + randn() * sp * d * 0.7), v = 11.5 + f * 7 + m.ep.phy * 0.03, T = hypot(x - b.x, b.z) / v;
    Object.assign(b, { vx: (x - b.x) / T, vz: -b.z / T, vy: (y - b.y) / T + 4.5 * T, ax: 0, g: 0 }); this.hero = m; this.owner = null; this.state = 'shot'; this.shot = { dG: this.toGoal(m).d, x, y, t: 0, T, v, power: f, seen: new Set(o ? [o] : []), nd: o ? 1 : 3, set: 'header' }; this.keeperPlan();
  }
});
void cos; void PI;
})(typeof globalThis !== 'undefined' ? globalThis : window);
