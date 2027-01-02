(function (G) {
'use strict';
// Plays a key moment (action.js) on the 3D stage (action_view.js): camera behind the player, controls, and what is written over the picture.
const FM = G.FM, D = document, esc = FM.esc, { clamp } = FM, { GW, GH, R } = FM.ACTION, stage = FM.stage;
const { sin, cos, abs, min, max, hypot, PI, exp } = Math;
let T3, V = null, run = null;

// ---------------- the scene while it is played ----------------
const KEYS = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 's', ShiftRight: 's' };
const TOUCH = { open: 'Left thumb runs. Press the goal where you want to shoot, hold for power, release.', free: 'Press where you want to shoot, hold for power, release. Left thumb sideways bends the ball. Pass plays it short.', pen: 'Press your corner, hold for power, release. The aim shakes a little: wait for the right moment.', corner: 'Press where the cross should land, hold for power, release. Then tap the goal when the rings meet to head it.' };
const MOUSE = { open: 'Move to start. Aim with the mouse, hold the button for power, release to shoot.', free: 'Aim with the mouse, hold for power, release. A and D bend the ball. Space passes instead.', pen: 'Pick your corner, hold for power, release. The aim shakes a little: wait for the right moment.', corner: 'Point where the cross should land, hold for power, release. Then aim at goal and click when the rings meet.' };
const NAMES = { open: 'Your chance!', free: 'Free kick', pen: 'Penalty', corner: 'Corner' };
const HELP = { open: [['W A S D', 'run'], ['Shift', 'sprint'], ['Mouse', 'aim, hold, shoot'], ['Space', 'pass'], ['E', 'skill']], free: [['Mouse', 'aim, hold, shoot'], ['A D', 'bend'], ['Space', 'pass']], pen: [['Mouse', 'aim, hold, shoot']], corner: [['Mouse', 'aim the cross, hold, release'], ['Click', 'header, when the rings meet']] };
FM.startAction = function (match, done) {
  if (!stage.V) stage.build(); V = stage.V; T3 = stage.T3();
  const act = new FM.Action(match, { level: FM.opts.level }), el = D.createElement('div'); el.id = 'action'; el.className = V.touch ? 'touch' : '';
  const ep = act.hero.ep, mo = match.moment, kind = mo.kind || 'open'; stage.dress(match);
  el.innerHTML = `<div class="ax-top"><div class="ax-who"><span class="micro">${mo.minute}' · ${esc(match.teams[0].short)} ${match.teams[0].score}-${match.teams[1].score} ${esc(match.teams[1].short)}</span><b id="axname">${esc(ep.name)}</b><span class="ax-st" id="axst"></span></div><button class="btn sm" id="axskip">Let him play</button></div>
   <div class="ax-time"><i id="axtime"></i></div>
   <svg id="axaim" width="120" height="120" viewBox="-60 -60 120 120"><circle id="axsp" r="20" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.75)" stroke-width="1.5" stroke-dasharray="4 4"/><circle r="3" fill="#fff"/><circle id="axpw" r="30" fill="none" stroke="#43d17a" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 400" transform="rotate(-90)"/></svg>
   <div id="axto"></div><div id="axmsg"></div><div id="axnote"></div><div id="axbend" hidden><i></i></div><div id="axstart"><b>${NAMES[kind]}${kind === 'free' ? ` · ${Math.round(mo.dG)}m` : ''}</b><span>${(V.touch ? TOUCH : MOUSE)[kind]}</span></div>
   ${V.touch ? '<div id="axstick"><i></i></div><div class="ax-btns"><button id="axskill">Skill</button><button id="axpass">Pass</button></div>' : '<div class="ax-keys" id="axkeys"></div>'}
   <div id="axpause" hidden><b>Paused</b><button class="btn pri" id="axgo">Play on</button></div>`;
  el.prepend(V.canvas); D.body.appendChild(el); D.documentElement.classList.add('ax-on');
  const $ = id => el.querySelector('#' + id); stage.cast(act, match);
  run = { act, el, $, keys: {}, mouse: null, aim: null, stick: null, wait: 0, last: 0, paused: false, over: false, yaw: null, raf: 0, shown: null, hero: act.hero, done, kind, mode: null, note: null };
  const X = run, on = (t, e, f, o) => { t.addEventListener(e, f, o); X.off.push(() => t.removeEventListener(e, f, o)); }; X.off = [];
  on(G, 'resize', size); on(G, 'keydown', e => { if (KEYS[e.code]) { X.keys[KEYS[e.code]] = true; e.preventDefault(); } else if (e.code === 'Space') { if (!e.repeat) { if (act.state === 'cross') act.in.head = true; else act.in.pass = true; } e.preventDefault(); } else if ((e.code === 'KeyE' || e.code === 'KeyQ') && !e.repeat) act.in.skill = true; else if (e.code === 'Escape' || e.code === 'KeyP') pause(!X.paused); });
  on(G, 'keyup', e => { if (KEYS[e.code]) X.keys[KEYS[e.code]] = false; }); on(G, 'blur', () => { X.keys = {}; }); on(D, 'visibilitychange', () => { if (D.hidden) pause(true); });
  const c = V.canvas; on(el, 'contextmenu', e => e.preventDefault());
  on(c, 'pointerdown', e => {
    e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (x) {} const w = innerWidth, h = innerHeight;
    if (act.state === 'cross' && !e.button) { X.mouse = { x: e.clientX, y: e.clientY }; aimAt(); act.in.head = true; return; }
    if (e.pointerType === 'touch' && !X.stick && kind !== 'pen' && !(act.set && act.set.live && kind === 'corner') && e.clientX < w * 0.5 && e.clientY > h * 0.5) { X.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, mx: 0, my: 0 }; const s = $('axstick'); if (s) { s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.style.opacity = 1; } return; }
    if (e.button === 2) { act.in.skill = true; return; } if (e.button) return;
    X.aim = { id: e.pointerId }; X.mouse = { x: e.clientX, y: e.clientY }; aimAt(); act.in.charge = true;
  });
  on(c, 'pointermove', e => { const s = X.stick; if (s && s.id === e.pointerId) { const dx = e.clientX - s.x, dy = e.clientY - s.y, l = hypot(dx, dy) || 1, k = min(1, l / 46); s.mx = dx / l * k; s.my = dy / l * k; s.run = l > 40; const i = $('axstick') && $('axstick').firstElementChild; if (i) i.style.transform = `translate(${s.mx * 40}px,${s.my * 40}px)`; return; } if (e.pointerType === 'touch' && !(X.aim && X.aim.id === e.pointerId)) return; X.mouse = { x: e.clientX, y: e.clientY }; });
  const up = e => { if (X.stick && X.stick.id === e.pointerId) { X.stick = null; const s = $('axstick'); if (s) s.style.opacity = 0; return; } if (X.aim && X.aim.id === e.pointerId) { X.aim = null; X.up = true; } }; on(c, 'pointerup', up); on(c, 'pointercancel', up);
  for (const [id, k] of [['axpass', 'pass'], ['axskill', 'skill']]) { const b = $(id); if (b) on(b, 'pointerdown', e => { e.preventDefault(); act.in[k] = true; }); }
  on($('axskip'), 'click', () => { if (['ready', 'aim', 'play'].includes(act.state)) close(!act.shots.length && !act.passes.length && !act.kind || ['ready', 'aim'].includes(act.state)); }); on($('axgo'), 'click', () => pause(false));
  size(); camera(0, true); who(); X.raf = requestAnimationFrame(loop);
};
FM.stopAction = () => { if (run) { run.done = null; close(true); } const e = D.getElementById('action'); if (e) e.remove(); D.documentElement.classList.remove('ax-on'); };
FM.actionOn = () => !!run;
function pause(v) { const X = run; if (!X || X.act.state === 'over') return; X.paused = v; X.keys = {}; X.$('axpause').hidden = !v; X.last = 0; }
function size() { const w = innerWidth, h = innerHeight; V.r.setPixelRatio(min(V.touch ? 1.75 : 2, devicePixelRatio || 1) * (V.q || 1)); V.r.setSize(w, h); V.cam.aspect = w / h; const want = 64 * PI / 180; V.fov = clamp(2 * Math.atan(Math.tan(want / 2) / V.cam.aspect) * 180 / PI, 44, 66); V.cam.fov = V.fov; V.cam.updateProjectionMatrix(); }
function who() { const e = run.act.hero.ep; run.$('axname').textContent = e.name; run.$('axst').innerHTML = `<span>PAC <b>${Math.round(e.pac)}</b></span><span>DRI <b>${Math.round(e.dri)}</b></span><span>SHO <b>${Math.round(e.sho)}</b></span><span>PAS <b>${Math.round(e.pas)}</b></span>`; }
function close(auto) {
  const X = run; if (!X) return; run = null; cancelAnimationFrame(X.raf); X.off.forEach(f => f()); V.bodies.forEach(b => b.free()); V.bodies = []; X.el.remove(); D.documentElement.classList.remove('ax-on');
  if (X.done) X.done(auto ? null : X.act.report());
}
const ray = { v: null }, tmp = { a: null, b: null };
function aimAt() { // where the line of sight through the pointer meets the goal, and where it meets the grass
  const X = run, a = X.act; if (!X.mouse) { a.in.look = null; return; } const v = ray.v || (ray.v = new T3.Vector3()), o = V.cam.position; v.set(X.mouse.x / innerWidth * 2 - 1, 1 - X.mouse.y / innerHeight * 2, 0.5).unproject(V.cam).sub(o).normalize();
  if (v.z < -0.02) { const k = -o.z / v.z; a.in.aim = { x: clamp((o.x + v.x * k) / GW, -2, 2), h: clamp((o.y + v.y * k) / GH, 0, 1.7) }; }
  const g = v.y < -0.03 ? min(60, -o.y / v.y) : 60; a.in.look = { x: o.x + v.x * g, z: max(-2, o.z + v.z * g) };
}
function camera(dt, snap) {
  const X = run, a = X.act, h = a.hero, b = a.ball, o = V.cam, set = a.set && a.set.live ? a.set : null, at = set ? b : h, g = set && set.k === 'corner' ? Math.atan2(-b.x * 0.94, 7.5) : Math.atan2(-at.x, -max(at.z, 4)); // looks from behind him to the goal
  if (X.yaw == null || snap) X.yaw = g; let d = g - X.yaw; if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; X.yaw += d * (1 - exp(-4 * dt));
  const fx = sin(X.yaw), fz = cos(X.yaw), flying = a.state === 'shot' || a.state === 'over' && a.res.type === 'shot', p = tmp.a || (tmp.a = new T3.Vector3()), l = tmp.b || (tmp.b = new T3.Vector3()), tall = innerWidth < innerHeight, back = (tall ? 6 : 4.3) + (set ? set.k === 'corner' ? 1.6 : set.k === 'pen' ? 2.2 : 1.2 : 0), off = set ? set.k === 'pen' ? -1 : set.k === 'free' ? -0.95 : -0.5 : 0.85;
  p.set(at.x - fx * back - fz * off, set ? set.k === 'corner' ? 4.6 : 1.9 : a.state === 'cross' ? 2.7 : 2.35, at.z - fz * back + fx * off); if (!flying) X.stand = null; if (flying) { if (!X.stand) X.stand = p.clone().setY(2.5); p.copy(X.stand); } l.set(at.x + fx * 9, set ? 1.5 : 1.05, at.z + fz * 9); if (set && set.k === 'corner') l.set(b.x > 0 ? 1 : -1, 0.4, 7.5); if (a.state === 'cross') l.set(l.x * 0.75 + b.x * 0.25, 1.3, l.z * 0.75 + b.z * 0.25); if (flying) l.set(b.x * 0.55 + l.x * 0.45, min(2, b.y * 0.5 + 0.6), max(-1, b.z * 0.55 + l.z * 0.45));
  if (snap) { V.pos.copy(p); V.look.copy(l); } else { const k = 1 - exp(-(a.state === 'pass' ? 3 : a.state === 'cross' ? 4.5 : X.fly > 0 ? 5 : 9) * dt), q = 1 - exp(-7 * dt); V.pos.lerp(p, k); V.look.lerp(l, q); } if (X.fly > 0) X.fly -= dt;
  o.position.copy(V.pos); o.lookAt(V.look); const mid = hypot(at.x, at.z), f = V.fov - (a.charging ? min(1, a.power) * 5 : 0) - (flying ? 4 : 0) - (set && set.k === 'corner' ? 15 : set && set.k === 'free' ? clamp((mid - 16) * 0.6, 0, 7) : 0); if (abs(o.fov - f) > 0.05) { o.fov += (f - o.fov) * min(1, dt * 8); o.updateProjectionMatrix(); } o.updateMatrixWorld();
  stage.light((a.state === 'cross' ? 0 : at.x) * 0.6, (a.state === 'cross' ? 8 : at.z) * 0.6);
}
const WORDS = { goal: ['GOAL!', 'good'], saved: ['SAVED', 'bad'], blocked: ['BLOCKED', 'bad'], miss: ['WIDE', 'bad'], tackle: ['TACKLED', 'bad'], smother: ['KEEPER!', 'bad'], intercept: ['CUT OUT', 'bad'], out: ['OUT', 'bad'], foul: ['FOUL!', 'good'], clear: ['CLEARED', 'bad'], held: ['KEEPER!', 'bad'], time: ['PLAY ON', ''] };
const NOTES = { saved: 'Saved! Loose ball', blocked: 'Blocked! Loose ball', post: 'Off the post!', bar: 'Off the bar!', cleared: 'Headed away', perfect: 'Perfect timing', early: 'Too early', late: 'Too late' };
function project(x, y, z) { const v = ray.p || (ray.p = new T3.Vector3()); v.set(x, y, z).project(V.cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, ok: v.z < 1 }; }
function loop(ts) {
  const X = run; if (!X) return; X.raf = requestAnimationFrame(loop); const a = X.act, gone = X.last ? min(0.5, (ts - X.last) / 1000) : 0, dt = min(0.05, gone); X.last = ts; if (X.paused) return;
  // a slow computer or phone gets a softer picture, then no shadows
  X.fr = (X.fr || 0) + 1; if (X.fr > 15) X.ms = (X.ms || 16) * 0.95 + min(120, ts - (X.prev || ts)) * 0.05; X.prev = ts; if (X.fr > 70 && X.ms > 27 && (V.q || 1) > 0.5) { V.q = (V.q || 1) * 0.75; X.fr = 16; X.ms = 16; if (V.q < 0.8) V.near.forEach(q => { q.visible = false; }); if (V.q < 0.6) V.suns.forEach(l => { l.castShadow = false; }); size(); }
  // controls: the stick moves him as the camera sees it
  const k = X.keys, s = X.stick; let mx = (k.r ? 1 : 0) - (k.l ? 1 : 0), my = (k.u ? 1 : 0) - (k.d ? 1 : 0); if (s) { mx = s.mx; my = -s.my; } const fx = sin(X.yaw), fz = cos(X.yaw);
  a.in.mx = fx * my - fz * mx; a.in.mz = fz * my + fx * mx; if (abs(a.in.mx) + abs(a.in.mz) < 0.05) a.in.mx = a.in.mz = 0; a.in.side = mx; a.in.sprint = !!(k.s || s && s.run); aimAt();
  if (a.state === 'ready') { X.wait += gone; if (X.wait > (X.kind === 'open' ? 12 : 25)) { close(true); return; } } else if (!X.going) { X.going = true; X.$('axstart').classList.add('gone'); }
  a.step(dt * (a.charging && !(a.set && a.set.live) ? 0.62 : a.state === 'cross' && a.ps.T - a.ps.t < 0.6 ? 0.6 : a.state === 'over' && a.res.outcome === 'goal' && a.after < 0.5 ? 0.6 : 1)); // time slows a little while he aims
  if (X.up) { X.up = false; a.in.charge = false; } // after the step, so that even a click between two frames counts
  if (a.hero !== X.hero) { X.hero = a.hero; X.fly = 0.7; who(); }
  draw(a, dt); hud(a); if (a.done) close(false);
}
function draw(a, dt) {
  for (const b of V.bodies) { b.update(dt); b.root.visible = b.a === a.hero || hypot(b.a.x - V.cam.position.x, b.a.z - V.cam.position.z) > 2.3; } const q = a.ball, m = V.ball, px = m.position.x, pz = m.position.z; m.position.set(q.x, q.y, q.z); const dx = q.x - px, dz = q.z - pz, l = hypot(dx, dz);
  if (l > 1e-4 && l < 2) { const ax = tmp.ax || (tmp.ax = new T3.Vector3()); ax.set(dz / l, 0, -dx / l); m.rotateOnWorldAxis(ax, l / R); }
  V.bs.position.x = q.x; V.bs.position.z = q.z; V.bs.scale.setScalar(1 + q.y * 0.5); V.bs.visible = q.y < 1.6; const h = a.hero, set = a.set && a.set.live && a.state !== 'windup' ? a.set : null, live = a.state !== 'over' && a.state !== 'shot' && !(a.set && a.set.live); V.me.visible = live; V.me.position.x = h.x; V.me.position.z = h.z;
  if (a.net && a.net.hit && dt) { const w = a.net.hit, t = a.t - w.t, amp = 0.75 * exp(-t * 3.2) * Math.abs(cos(t * 9)) + 0.12 * exp(-t), pos = V.net.geometry.attributes.position, B = V.netBase; for (let i = 0; i < B.length; i += 3) { const g = exp(-((B[i] - w.x) ** 2 + (B[i + 1] - w.y) ** 2) * 0.9); pos.array[i + 2] = B[i + 2] - g * amp; } pos.needsUpdate = true; }
  stage.weather(dt); V.time.value += dt; V.cheer.value += ((a.state === 'over' && a.res.outcome === 'goal' ? 1 : a.charging || a.state === 'shot' ? 0.25 : 0.05) - V.cheer.value) * min(1, dt * 5);
  camera(dt); V.to.visible = false; V.to.scale.setScalar(1); stage.dots(set ? a.preview() : null, a.set && a.set.k);
  if (set && set.k === 'corner' && set.mark) { V.to.visible = true; V.to.position.x = set.mark.x; V.to.position.z = set.mark.z; V.to.scale.setScalar(2.4); }
  if (a.state === 'cross') { const q = a.ps, k = max(0, q.T - 0.1 - q.t) / q.T; V.to.visible = true; V.to.position.x = h.x; V.to.position.z = h.z; V.to.scale.setScalar(0.87 * (1 + 3.4 * k)); run.tgt = null; } else if (a.state === 'play' || (a.state === 'ready' || a.state === 'aim') && (!a.kind || a.kind === 'free')) { const t = a.target(); if (t) { V.to.visible = true; V.to.position.x = t.x; V.to.position.z = t.z; } run.tgt = t; } else run.tgt = null;
  V.r.render(V.scene, V.cam);
}
function hud(a) {
  const X = run, $ = X.$, set = a.set && a.set.live ? a.set : null, live = ['play', 'ready', 'aim', 'cross'].includes(a.state) && !(set && set.k === 'corner'), mode = a.state === 'play' || a.state === 'loose' ? 'open' : X.kind, bar = $('axtime'); bar.style.width = clamp(a.left / FM.ACTION.TIME, 0, 1) * 100 + '%'; bar.className = a.left < 2.2 ? 'low' : ''; bar.parentNode.style.opacity = set || a.state === 'cross' ? 0 : 1;
  if (mode !== X.mode) { X.mode = mode; const e = $('axkeys'); if (e) e.innerHTML = HELP[mode].map(([q, w]) => `<span><kbd>${q}</kbd> ${w}</span>`).join(''); const s1 = $('axskill'), s2 = $('axpass'); if (s1) s1.style.display = mode === 'open' ? '' : 'none'; if (s2) s2.style.display = mode === 'open' || mode === 'free' ? '' : 'none'; }
  const bend = $('axbend'); bend.hidden = !(set && set.k === 'free' && a.state !== 'windup'); if (!bend.hidden) bend.firstElementChild.style.left = 50 + set.curve * 46 + '%';
  if (a.note && X.note !== a.note.n) { X.note = a.note.n; const e = $('axnote'); e.textContent = NOTES[a.note.k] || ''; e.className = ''; void e.offsetWidth; e.className = 'on'; }
  const aim = $('axaim'), show = live && (a.charging || X.mouse && (!V.touch || a.state === 'cross')); aim.style.display = show ? '' : 'none';
  if (show) { // the dashed ring is how far off the shot may land
    const w0 = a.sway(), i = { x: a.in.aim.x + w0.x, h: max(0, a.in.aim.h + w0.h) }, p = project(i.x * GW, i.h * GH, 0), q = project(i.x * GW + 1, i.h * GH, 0), m = hypot(q.x - p.x, q.y - p.y), d = hypot(i.x * GW - a.ball.x, a.ball.z), r = clamp(a.spread(a.charging ? a.power : 0) * d * m * 1.15, 7, 56); aim.style.transform = `translate(${p.x - 60}px,${p.y - 60}px)`; $('axsp').setAttribute('r', r);
    const w = $('axpw'), P = a.charging ? a.power : 0, rr = r + 7; w.setAttribute('r', rr); w.setAttribute('stroke-dasharray', `${min(1, P) * 2 * PI * rr} 999`); w.setAttribute('stroke', P > 0.85 ? '#ff6a5a' : P >= 0.4 ? '#43d17a' : '#ffc233');
  }
  const t = X.tgt, lab = $('axto'); if (t) { const p = project(t.x, 2.15 * 0.95, t.z); lab.style.display = p.ok ? '' : 'none'; lab.style.transform = `translate(${clamp(p.x, 50, innerWidth - 50)}px,${clamp(p.y, 60, innerHeight - 60)}px) translate(-50%,-100%)`; const n = FM.h.surname(t.ep.name); if (lab.textContent !== n) lab.textContent = n; } else lab.style.display = 'none';
  const sk = $('axskill'); if (sk) sk.classList.toggle('wait', a.feintCD > 0);
  if (a.state === 'over' && X.shown !== a.res) { X.shown = a.res; const r = a.res, w = r.type === 'shot' ? r.wood ? [r.wood === 'bar' ? 'OFF THE BAR' : 'OFF THE POST', 'bad'] : r.outcome === 'miss' && r.high ? ['OVER', 'bad'] : WORDS[r.outcome] : WORDS[r.type], e = $('axmsg'); e.innerHTML = `<b class="${w[1]}">${w[0]}</b>${r.outcome === 'goal' ? `<span>${esc(a.hero.ep.name)} · ${Math.round(r.dG)}m</span>` : ''}`; e.className = 'on'; try { navigator.vibrate && navigator.vibrate(r.outcome === 'goal' ? [60, 40, 60] : 30); } catch (x) {} }
}
// for tests and screenshots
FM._action = () => ({ run, V, loop });
})(window);
