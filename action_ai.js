(function (G) {
'use strict';
// How the other 21 think in a key moment (action.js): who closes the ball down, who covers, who marks, where team-mates run, what the keeper does.
// Jobs are handed out five times a second and people stick to them; each man then does his own job every frame.
const FM = G.FM, { clamp, rnd } = FM, { L, W } = FM.PITCH, { GW } = FM.ACTION;
const { hypot, sin, cos, atan2, abs, min, max, sign, exp, PI } = Math;
const near = (a, b) => hypot(a.x - b.x, a.z - b.z), to = (a, b) => atan2(b.x - a.x, b.z - a.z);

Object.assign(FM.Action.prototype, {
  topOf(a) { return a.max * (a.mine ? 1 : this.lv.spd); },
  // seconds he needs to a point, counting the turn he has to make first
  arrive(a, x, z) { const dx = x - a.x, dz = z - a.z, d = hypot(dx, dz), top = this.topOf(a); if (d < 0.3) return 0; return d / top + (top - (a.vx * dx + a.vz * dz) / d) / 26 + max(0, a.stun); },
  // where the man on the ball is heading: part of it is how he runs now, part is the goal
  heading() { const h = this.hero, g = this.toGoal({ x: h.x - clamp(h.x, -2, 2), z: h.z }), sp = hypot(h.vx, h.vz), k = sp > 2 ? 0.45 : 0; let x = g.x + (sp ? h.vx / sp : 0) * k, z = g.z + (sp ? h.vz / sp : 0) * k; const l = hypot(x, z) || 1; return { x: x / l, z: z / l, sp }; },
  // the first point on his way where this defender can be before him
  cutOff(d, u) { const h = this.hero, v = max(4.8, u.sp), end = this.toGoal(h).d; for (let s = 0.8; s < end; s += 0.8) { const x = h.x + u.x * s, z = h.z + u.z * s; if (z < 1) break; if (this.arrive(d, x, z) + 0.08 < s / v) return { s, x, z }; } return { s: 40 + near(d, h), x: h.x * 0.2, z: 2.5 }; },
  // soonest meeting with a ball nobody has
  meet(a) { const b = this.ball, p = this.state === 'pass' || this.state === 'cross' ? this.ps : null; for (let t = 0; t <= 2.6; t += 0.1) { const k = p ? min(t, max(0, p.T - p.t) + 0.5) : (1 - exp(-0.9 * t)) / 0.9, x = clamp(b.x + b.vx * k, -W / 2, W / 2), z = max(0.4, b.z + b.vz * k); if (b.y + b.vy * t - 4.5 * t * t > 2 && t < 0.5) continue; if (this.arrive(a, x, z) - 0.12 <= t) return { t, x, z }; } const k = p ? max(0, p.T - p.t) : 1; return { t: 3 + near(a, b) / 8, x: clamp(b.x + b.vx * k, -W / 2, W / 2), z: max(0.4, b.z + b.vz * k) }; },

  think(dt) {
    this.clock = (this.clock || 0) - dt; if (this.clock <= 0 || this.seenState !== this.state || this.seenHero !== this.hero) { this.clock = 0.2; this.seenState = this.state; this.seenHero = this.hero; this.jobs(); }
    if (this.state === 'over') { this.aftermath(dt); return; }
    for (const d of this.D) if (!d.gk) this.defender(d, dt);
    if (this.gk) this.keeper(dt);
    for (const a of this.A) { if (a.gk) this.go(a, 0, L - 14, 2, dt); else if (a !== this.hero || this.state === 'cross') this.mate(a, dt); }
  },

  // ---------- handing out the jobs ----------
  jobs() {
    const h = this.hero, g = this.toGoal(h), u = this.heading(), field = this.D.filter(d => !d.gk), free = new Set(field), loose = this.state === 'pass' || this.state === 'loose' || this.state === 'cross';
    const mates = this.A.filter(a => !a.gk && a !== h);
    const give = (d, job, o) => { free.delete(d); d.was = d.job; d.job = Object.assign({ k: job }, o); };
    const best = (cost, key) => { let b = null, bc = 1e9; for (const d of free) { const c = cost(d) - (d.job && d.job.k + (d.job.id || '') === key ? 0.35 : 0) + (d.stun > 0 ? d.stun * 1.5 : 0) + (d.lunge ? 0.4 : 0); if (c < bc) { bc = c; b = d; } } return b; };
    if (loose) { for (let i = 0; i < 2; i++) { const d = best(d => this.meet(d).t, 'ball'); if (d) give(d, 'ball'); } for (const a of this.A) a.chase = false; mates.concat(this.state === 'loose' ? [h] : []).map(a => [this.meet(a).t, a]).sort((p, q) => p[0] - q[0]).slice(0, 2).forEach(p => { p[1].chase = true; }); }
    else {
      for (const a of this.A) a.chase = false;
      for (const d of field) d.cut = this.cutOff(d, u);
      const slow = u.sp < 3, press = best(d => slow ? this.arrive(d, h.x, h.z) : d.cut.s / max(4.8, u.sp) + near(d, h) * 0.02, 'press'); if (press) give(press, 'press');
      const cover = best(d => { const k = min(5, g.d * 0.45); return this.arrive(d, h.x + g.x * k, h.z + g.z * k); }, 'cover'); if (cover) give(cover, slow && near(cover, h) < 7 && this.toGoal(cover).d < g.d + 3 ? 'double' : 'cover');
    }
    // then the middle of the box, the dangerous men, and the rest of the box
    const zones = [[0, 8], [-4.5, 6.5], [4.5, 6.5], [0, 13.5]], zone = i => { const q = zones[i], x = q[0] + clamp(this.ball.x * 0.22, -3, 3), z = clamp(min(q[1], g.d * 0.55 + 1), 3, 14), d = best(d => this.arrive(d, x, z), 'zone' + i); if (d) give(d, 'zone', { id: '' + i, i, x, z }); };
    const danger = mates.filter(a => a.z < 34).map(a => [this.toGoal(a).d + (a.z < this.line() - 0.5 ? 12 : 0), a]).sort((p, q) => p[0] - q[0]); if (g.d < 34) zone(0);
    for (const [q, m] of danger.slice(0, 4)) { if (q > 30) break; const d = best(d => this.arrive(d, m.x, m.z), 'mark' + m.id); if (d) give(d, 'mark', { id: '' + m.id, m }); }
    for (const i of [1, 2, 3]) if (free.size) zone(i); for (const d of [...free]) give(d, 'back', { x: clamp(d.x, -14, 14) * 0.8, z: clamp(h.z - 2, 8, 30) });
  },
  line() { const b = this.D.map(d => d.z).sort((p, q) => p - q); return min(b[1] == null ? 0 : b[1], this.ball.z); }, // offside line

  // ---------- defenders ----------
  defender(d, dt) {
    const h = this.hero, b = this.ball, j = d.job || { k: 'back', x: d.x, z: d.z }, top = this.topOf(d), g = this.toGoal(h);
    if (d.lunge) { this.lunge(d, dt); return; }
    if (d.stun > 0) { d.vx *= 1 - 4 * dt; d.vz *= 1 - 4 * dt; return; }
    const gap = near(d, h), facing = gap < 7 ? to(d, b) : null, goalside = (d.x - h.x) * g.x + (d.z - h.z) * g.z;
    if ((this.charging || this.state === 'windup' || this.state === 'shot') && gap < 7 && goalside > 0.2 && j.k !== 'mark') { // get in the way of the shot
      const ax = (this.charging ? this.in.aim.x * 0.5 : this.aim ? this.aim.x : 0) * GW, dx = ax - b.x, dz = -b.z, l = hypot(dx, dz) || 1, k = clamp(((d.x - b.x) * dx + (d.z - b.z) * dz) / l, 0.9, 6); this.go(d, b.x + dx / l * k, b.z + dz / l * k, top, dt, to(d, b)); return;
    }
    if (j.k === 'ball') { const m = this.meet(d); this.go(d, m.x, m.z, top, dt); return; }
    if (j.k === 'press') {
      const sp = hypot(h.vx, h.vz), shield = sp < 3.2 && (d.x - h.x) * (b.x - h.x) + (d.z - h.z) * (b.z - h.z) < 0;
      if (shield && gap < 3) { // he hides the ball: go round him, on the shorter side
        const bx = b.x - h.x, bz = b.z - h.z, bl = hypot(bx, bz) || 1, s = (d.x - h.x) * -bz + (d.z - h.z) * bx > 0 ? 1 : -1; this.go(d, h.x + bx / bl * 0.35 - bz / bl * s * 0.95, h.z + bz / bl * 0.35 + bx / bl * s * 0.95, top, dt, to(d, b)); return;
      }
      if (goalside < 0.3 || gap > 6) { const c = d.cut || h; this.go(d, c.x, c.z, top, dt, gap < 3 ? facing : null); d.near = 0; return; } // beaten or far away: run to where he will be
      d.near = (d.near || 0) + dt; const helped = this.D.some(o => o !== d && !o.gk && o.stun <= 0 && near(o, h) < 7 && this.toGoal(o).d < g.d - 1), brave = g.d < 17 || helped || d.near > 1 || sp < 3;
      const off = brave ? 0.8 : clamp(1.2 + sp * 0.2, 1.4, 2.6), inside = h.x > 1 ? -1 : h.x < -1 ? 1 : 0; // stay between him and the goal, a little to the inside
      this.go(d, h.x + h.vx * 0.3 + g.x * off + inside * 0.3, h.z + h.vz * 0.3 + g.z * off, top, dt, facing); return;
    }
    if (j.k === 'double') { const o = this.D.find(q => q.job && q.job.k === 'press'), px = o ? b.x - o.x : g.x, pz = o ? b.z - o.z : g.z, l = hypot(px, pz) || 1; this.go(d, b.x + px / l * 0.9, b.z + pz / l * 0.9, top, dt, facing); return; }
    if (j.k === 'cover') { const k = min(5, g.d * 0.45); this.go(d, h.x + h.vx * 0.3 + g.x * k, max(1.5, h.z + h.vz * 0.3 + g.z * k), top, dt, facing); return; }
    if (j.k === 'mark') { // goal-side and a step towards the ball
      const m = j.m, e = this.toGoal(m), q = near(m, b) || 1, loose = m.z > 24 ? 2.4 : 1.1; this.go(d, m.x + m.vx * 0.25 + e.x * loose + (b.x - m.x) / q * 0.6, max(1, m.z + m.vz * 0.25 + e.z * loose + (b.z - m.z) / q * 0.6), top, dt, near(d, m) < 3 ? to(d, b) : null); return;
    }
    this.go(d, j.x, j.z, top * (hypot(j.x - d.x, j.z - d.z) > 4 ? 1 : 0.6), dt, hypot(j.x - d.x, j.z - d.z) < 2.5 ? to(d, b) : null);
  },

  // ---------- team-mates: run into space, stay onside, keep out of the shot ----------
  mate(a, dt) {
    const h = this.hero, b = this.ball;
    if (this.state === 'cross' && a === this.ps.to) { const q = this.ps; this.go(a, q.x, q.z, a.max, dt, null); return; }
    if (this.state === 'pass' && this.ps && a === this.ps.to || a.chase) { const m = this.meet(a); this.go(a, m.x, m.z, a.max, dt, near(a, b) < 2.5 ? to(a, b) : null); return; }
    const line = this.line(); a.idea = (a.idea == null ? rnd(0, 0.3) : a.idea) - dt;
    if (!a.spot || a.idea <= 0 || a.spot.z < line - 0.6) { a.idea = rnd(0.3, 0.5); a.spot = this.space(a, line); }
    const s = a.spot, d = hypot(s.x - a.x, s.z - a.z), off = a.z < line - 0.1;
    this.go(a, s.x, off ? max(s.z, line + 0.5) : s.z, a.max * (off || d > 5 ? 1 : d > 2 ? 0.8 : 0.5), dt, d < 1.5 ? to(a, b) : null); void h;
  },
  space(a, line) {
    const h = this.hero, b = this.ball, goal = { x: 0, z: 0 }; let best = null, bs = -1e9; const others = this.A.filter(o => o !== a && !o.gk && o !== h);
    const look = (x, z, keep) => {
      if (z < line + 0.25 || abs(x) > 31 || z > 60) return; const p = { x, z }, go = this.arrive(a, x, z); if (go > 3) return;
      let open = 6, lane = 3; for (const d of this.D) { const q = hypot(d.x + d.vx * 0.3 - x, d.z + d.vz * 0.3 - z); if (q < open) open = q; const g = this.laneGap(d, b, p); if (g < lane) lane = g; }
      const gd = hypot(x, z), face = z / (gd || 1); let s = open * 0.9 + lane * 1.3 + 9 * exp(-gd / 13) * (0.35 + 0.65 * face) - go * 1.3 + (keep ? 0.9 : 0);
      for (const o of others) { const q = o.spot ? near(o.spot, p) : near(o, p); if (q < 6) s -= (6 - q) * 0.8; } const hd = near(h, p); if (hd < 6) s -= (6 - hd) * 1.2; if (hd > 26) s -= (hd - 26) * 0.4;
      if (z < h.z && this.laneGap(p, b, goal) < 1.9) s -= 5; if (s > bs) { bs = s; best = p; }
    };
    if (a.spot) look(a.spot.x, a.spot.z, true); look(a.x, a.z);
    for (const x of [-20, -14, -9, -5.5, -2.5, 2.5, 5.5, 9, 14, 20]) for (const z of [5.5, 8.5, 12, 16, 21]) look(x, z); for (const x of [-12, -7, 7, 12]) for (const z of [-3, 3, 8]) look(h.x + x, h.z + z); for (const q of [-5, 5]) { look(a.x + q, a.z); look(a.x, a.z + q); look(a.x + q, a.z - 4); }
    return best || { x: a.x, z: max(a.z, line + 0.6) };
  },

  // ---------- keeper ----------
  keeper(dt) {
    const g = this.gk, b = this.ball, s = this.shot, top = this.topOf(g);
    if (s && s.gk && this.state === 'shot') { // the shot is away
      const p = s.gk; p.clock = (p.clock || 0) + dt;
      if (p.clock < p.react || !p.on) { g.vx *= 0.9; g.vz *= 0.9; return; }
      if (!p.started) { p.started = true; this.dive(g, p); }
      const k = clamp((p.clock - p.react) / max(0.05, p.t - p.react), 0, 1.6), e = k < 1 ? sin(k * PI / 2) : 1 + (k - 1) * 0.12;
      g.x = p.from + (p.to - p.from) * e; g.vx = g.vz = 0; g.face = 0; return;
    }
    if (g.stun > 0) { g.vx *= 1 - 6 * dt; g.vz *= 1 - 6 * dt; if (g.stun < 0.45 && !g.up) { g.up = true; this.act(g, 'idle', { rate: 0.4, blend: 0.45 }); } return; }
    g.up = false;
    if (this.state === 'pass' || this.state === 'loose' || this.state === 'cross') { // come for it only when he is clearly first
      const m = this.meet(g), rival = min(...this.A.filter(a => !a.gk && (this.state === 'loose' || a !== this.ps.from) && (this.state !== 'cross' || a === this.ps.to)).map(a => this.meet(a).t)); if (hypot(m.x, m.z) < 14 && m.t + 0.15 < rival) { this.go(g, m.x, m.z, top, dt, to(g, b)); return; }
      const o = this.state !== 'loose' ? this.ps : b, d = hypot(o.x, o.z) || 1, out = clamp(0.8 + d * 0.07, 0.8, 2.4); this.go(g, o.x / d * out, max(0.5, o.z / d * out), top * 0.9, dt, to(g, b)); return;
    }
    const d = hypot(b.x, b.z) || 1, h = this.hero, cover = this.D.some(a => !a.gk && a.stun <= 0 && near(a, h) < 9 && this.toGoal(a).d < d - 0.6 && this.laneGap(a, b, { x: 0, z: 0 }) < 2.4);
    const out = !cover && d < 19 ? clamp(d * 0.48, 1.2, 7) : clamp(0.9 + d * 0.07, 0.9, 2.6), set = this.charging || this.state === 'windup'; g.out = g.out == null ? hypot(g.x, g.z) : g.out + clamp(out - g.out, -2.2 * dt, 6 * dt); // alone with him: come out and make the goal small; stand still when he shoots
    this.go(g, b.x / d * g.out, max(0.5, b.z / d * g.out), set ? 1.6 : !cover && d < 19 ? max(5.6, top * 0.85) : 4.6, dt, to(g, b));
  },

  // ---------- when it is over nobody freezes ----------
  aftermath(dt) {
    const r = this.res, b = this.ball, h = this.hero, goal = r.outcome === 'goal', won = ['tackle', 'intercept', 'clear'].includes(r.type) ? r.by : null;
    this.all.forEach((a, i) => {
      if (a.stun > 0 || a.lunge) { a.lunge = null; a.vx *= 1 - 4 * dt; a.vz *= 1 - 4 * dt; return; }
      if (a === this.gk && (r.by === a || this.shot)) { a.vx *= 0.9; a.vz *= 0.9; return; }
      if (a === won) { this.go(a, a.x * 0.9 + (a.x > 0 ? 2 : -2), a.z + 9, a.max * 0.72, dt); return; }
      if (goal && a === h) { a.vx *= 1 - 3 * dt; a.vz *= 1 - 3 * dt; return; }
      if (goal && a.mine && !a.gk) { const w = i * 2.4; if (!a.party) { a.party = true; this.act(a, 'cheer', { rate: 0.9 }); } this.go(a, h.x + sin(w) * 1.5, h.z + 0.6 + abs(cos(w)) * 1.5, a.max * 0.75, dt, near(a, h) < 2.4 ? to(a, h) : null); return; }
      if (won && a.mine && near(a, won) < 12) { this.go(a, won.x + won.vx * 0.5, won.z + 2, a.max * 0.7, dt); return; }
      const up = goal || r.type === 'foul' ? 0.6 : 2; this.go(a, a.x * 0.97, a.z + up * 2, up, dt, goal || r.type === 'foul' || r.type === 'shot' ? to(a, b) : null);
    });
  }
});
void sign;
})(typeof globalThis !== 'undefined' ? globalThis : window);
