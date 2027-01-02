(function (G) {
'use strict';
const FM = G.FM, UI = FM.UI, A = FM.actions, D = document;
const $ = (s, r) => (r || D).querySelector(s);
const esc = FM.esc, H = FM.h, fmtM = FM.fmtM;
const { L, W, DT } = FM.PITCH;
const MARG = 3;
const SPEEDS = [8, 16, 32, 64, 1500], SPLAB = ['1×', '2×', '4×', '8×', 'Max'];
const clamp = FM.clamp;

// ---------------- renderer ----------------
function mkGeom(cw, ch, portrait, dy) {
  const ww = (portrait ? W : L) + 2 * MARG, hh = (portrait ? L : W) + 2 * MARG;
  const s = Math.min(cw / ww, ch / hh);
  const ox = (cw - ww * s) / 2 + MARG * s, oy = (ch - hh * s) / 2 + MARG * s + (dy || 0);
  return {
    portrait, s, ox, oy, cw, ch,
    X: (x, y) => portrait ? ox + y * s : ox + x * s,
    Y: (x, y) => portrait ? oy + (L - x) * s : oy + y * s,
    inv: (px, py) => portrait ? { x: L - (py - oy) / s, y: (px - ox) / s } : { x: (px - ox) / s, y: (py - oy) / s }
  };
}
function bestOrientation(aw, ah) {
  const sl = Math.min(aw / (L + 2 * MARG), ah / (W + 2 * MARG)), sp = Math.min(aw / (W + 2 * MARG), ah / (L + 2 * MARG));
  return sp >= sl;
}
function sizeCanvas(cv, cw, ch) {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  cv._dpr = dpr;
}
function lum(c) { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return (v[0] * 299 + v[1] * 587 + v[2] * 114) / 1000; }
function gkColor(c) { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return (v[0] > 200 && v[1] > 150 && v[2] < 120) ? '#4fd0ff' : '#f2c94c'; }

function drawPitch(ctx, g) {
  ctx.fillStyle = '#12301f'; ctx.fillRect(-MARG - 20, -MARG - 20, L + 2 * MARG + 40, W + 2 * MARG + 40);
  const n = 14, sw = L / n;
  for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? '#1c5c37' : '#1f6b3f'; ctx.fillRect(i * sw, 0, sw + 0.05, W); }
  ctx.strokeStyle = 'rgba(255,255,255,.78)'; ctx.lineWidth = 0.3; ctx.lineJoin = 'round';
  ctx.strokeRect(0, 0, L, W);
  ctx.beginPath(); ctx.moveTo(L / 2, 0); ctx.lineTo(L / 2, W); ctx.stroke();
  ctx.beginPath(); ctx.arc(L / 2, W / 2, 9.15, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(L / 2, W / 2, 0.4, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fill();
  for (const s of [0, 1]) {
    const x0 = s ? L : 0, d = s ? -1 : 1;
    ctx.strokeRect(s ? L - 16.5 : 0, W / 2 - 20.16, 16.5, 40.32);
    ctx.strokeRect(s ? L - 5.5 : 0, W / 2 - 9.16, 5.5, 18.32);
    ctx.beginPath(); ctx.arc(x0 + d * 11, W / 2, 0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x0 + d * 11, W / 2, 9.15, s ? Math.PI - 0.9273 : -0.9273, s ? Math.PI + 0.9273 : 0.9273); ctx.stroke();
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.fillRect(s ? L : -2.4, W / 2 - 3.66, 2.4, 7.32); ctx.strokeRect(s ? L : -2.4, W / 2 - 3.66, 2.4, 7.32); ctx.restore();
  }
}

function drawMatch(cv, match, g, alpha, opt) {
  const ctx = cv.getContext('2d'), dpr = cv._dpr || 1, s = g.s;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  if (g.portrait) ctx.setTransform(0, -s * dpr, s * dpr, 0, g.ox * dpr, (g.oy + L * s) * dpr);
  else ctx.setTransform(s * dpr, 0, 0, s * dpr, g.ox * dpr, g.oy * dpr);
  drawPitch(ctx, g);
  const b = match.ball, bx = b.px + (b.x - b.px) * alpha, by = b.py + (b.y - b.py) * alpha;
  const f = b.flight;
  if (f && f.kind === 'pass') { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 0.2; ctx.setLineDash([0.8, 0.8]); ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.tx, f.ty); ctx.stroke(); ctx.restore(); }
  const r = Math.max(1.3, 6.5 / s);
  const pl = [];
  for (const T of match.teams) {
    const col = T.color, gc = gkColor(col);
    for (const p of T.players) {
      if (!p.onPitch) continue;
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      const isGK = p.role === 'GK', fill = isGK ? gc : col;
      ctx.beginPath(); ctx.arc(x, y + 0.25, r, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 0.28; ctx.strokeStyle = lum(fill) > 170 ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.85)'; ctx.stroke();
      if (p.injured) { ctx.beginPath(); ctx.arc(x, y, r + 0.5, 0, 7); ctx.strokeStyle = '#ff6a5a'; ctx.lineWidth = 0.3; ctx.stroke(); }
      pl.push([p, x, y, fill, r]);
    }
  }
  const owner = b.owner;
  if (owner) {
    const o = pl.find(e => e[0] === owner);
    if (o) { ctx.beginPath(); ctx.arc(o[1], o[2], r + 0.8, 0, 7); ctx.strokeStyle = '#ffc233'; ctx.lineWidth = 0.38; ctx.stroke(); }
  }
  if (opt.sel) { const o = pl.find(e => e[0] === opt.sel); if (o) { ctx.beginPath(); ctx.arc(o[1], o[2], r + 1.3, 0, 7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.3; ctx.stroke(); } }
  // ball (ground shadow in world space)
  ctx.beginPath(); ctx.arc(bx, by, Math.max(0.7, 3.4 / s), 0, 7); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
  // screen-space: numbers, labels, ball
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fs = Math.max(8, r * s * 1.05);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${fs}px Barlow, system-ui, sans-serif`;
  for (const [p, x, y, fill] of pl) {
    ctx.fillStyle = lum(fill) > 150 ? '#0b1510' : '#ffffff';
    ctx.fillText(p.num, g.X(x, y), g.Y(x, y) + 0.5);
  }
  const bh = b.h || 0, bxs = g.X(bx, by), bys = g.Y(bx, by) - bh * s * 0.7, br = Math.max(3.4, 0.8 * s);
  ctx.beginPath(); ctx.arc(bxs, bys, br, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#111'; ctx.stroke();
  const lab = (p, x, y, col) => {
    const t = FM.h.surname(p.name), px = g.X(x, y), py = g.Y(x, y) - r * s - 8;
    ctx.font = `700 ${Math.max(10, s * 1.6)}px Barlow, system-ui, sans-serif`;
    const w = ctx.measureText(t).width + 10;
    ctx.fillStyle = 'rgba(9,17,13,.82)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(px - w / 2, py - 9, w, 17, 6) : ctx.rect(px - w / 2, py - 9, w, 17); ctx.fill();
    ctx.fillStyle = col; ctx.fillText(t, px, py);
  };
  if (owner) { const o = pl.find(e => e[0] === owner); if (o) lab(owner, o[1], o[2], '#ffc233'); }
  if (opt.sel && opt.sel !== owner) { const o = pl.find(e => e[0] === opt.sel); if (o) lab(opt.sel, o[1], o[2], '#fff'); }
}

// ---------------- title demo ----------------
const demo = { m: null, acc: 0 };
FM.startDemo = function () {
  const cv = $('#demo'); if (!cv) return;
  demo.cv = cv; demo.acc = 0;
  const w = FM.makeWorld(0, '');
  const a = w.teams[0], b = w.teams[1];
  FM.setFormation(w, a, '4-3-3'); FM.setFormation(w, b, '4-4-2');
  const hd = FM.teamData(w, a, false), ad = FM.teamData(w, b, false);
  const [hc, ac] = FM.kitColors(w, a, b); hd.color = hc; ad.color = ac;
  demo.m = new FM.Match(hd, ad);
  demo.size = () => { const cw = cv.clientWidth, ch = cv.clientHeight; sizeCanvas(cv, cw, ch); demo.g = mkGeom(cw, ch, bestOrientation(cw, ch * 0.62), -ch * 0.14); };
  demo.size();
};
FM.stopDemo = function () { demo.m = null; };
function demoFrame(dt) {
  const m = demo.m; if (!m || !demo.cv || !demo.cv.isConnected) return;
  demo.acc += dt * 20;
  let n = 0;
  while (demo.acc >= DT && n < 40) { if (m.state === 'halftime') m.startSecondHalf(); if (m.state === 'ended') { FM.startDemo(); return; } m.step(); demo.acc -= DT; n++; }
  if (demo.acc > DT * 3) demo.acc %= DT;
  drawMatch(demo.cv, m, demo.g, Math.min(1, demo.acc / DT), {});
}
window.addEventListener('resize', () => { if (demo.m && demo.size && UI.screen === 'title') demo.size(); layout(); });
window.addEventListener('orientationchange', () => setTimeout(() => { if (demo.m && demo.size && UI.screen === 'title') demo.size(); layout(); }, 250));

// ---------------- match shell ----------------
// '3d': run and shoot in third person; true: the quick 2D shot; false: the players decide. Without WebGL 3D falls back to 2D.
const momentMode = () => !FM.opts.moments ? false : FM.opts.momentView !== '2d' && FM.can3D() ? '3d' : true;
function startMatch() {
  const S = FM.S, prep = FM.prepareUserMatch(S);
  prep.match.opts.moments = momentMode(); if (prep.match.opts.moments === '3d') FM.load3D().then(() => setTimeout(() => { try { if (UI.m && UI.m.match === prep.match && !FM.actionOn()) FM.stage.warm(prep.match); } catch (e) { console.warn(e); } }, 300)).catch(() => {});
  UI.m = { prep, match: prep.match, speed: 1, paused: false, acc: 0, hold: 0, evIdx: 0, tab: 'feed', started: false, over: false, ht: false, sel: null, feed: [], hudT: 0, clk: '', flashT: 0, geom: null };
  UI.screen = 'match'; UI.sheet = null;
  FM.render();
}
A.play = () => startMatch();

FM.renderMatch = function () {
  const M = UI.m, S = FM.S, m = M.match, T0 = m.teams[0], T1 = m.teams[1];
  $('#app').innerHTML = `<div class="mt">
   <div class="sb"><div class="t">${H.kit(T0.color)}<b>${esc(T0.short)}</b></div><div class="sc"><span id="s0">${T0.score}</span><small id="clk">${m.clockStr()}'</small><span id="s1">${T1.score}</span></div><div class="t r">${H.kit(T1.color)}<b>${esc(T1.short)}</b></div></div>
   ${M.mp ? '<div class="mpbar" id="mpbar"></div>' : ''}
   <div class="mgrid">
    <div class="pitchcol"><div class="pitchwrap"><canvas id="pc" aria-label="Match pitch"></canvas><div id="ovl"></div><div id="pinfo"></div><div id="boxes"></div>${m.weather !== 'clear' ? `<div class="wxbadge">${H.weather(m.weather)}</div>` : ''}</div>
     <div class="ctl"><button class="btn" id="bpause" data-a="mpause">Pause</button><div class="sp1">${SPLAB.slice(0, M.mp ? 4 : 5).map((l, i) => `<button class="${M.speed === i ? 'on' : ''}" data-a="mspeed" data-i="${i}">${l}</button>`).join('')}</div><button class="btn" data-a="manage" id="bman" ${M.mp && !M.mine ? 'disabled' : ''}>Manage</button></div></div>
    <div class="side"><div class="mtabs">${[['feed', 'Live'], ['stats', 'Stats'], ['squad', M.mp && !M.mine ? 'Home team' : 'My team']].map(([k, l]) => `<button class="${M.tab === k ? 'on' : ''}" data-a="mtab" data-v="${k}">${l}</button>`).join('')}</div><div id="mpanel"></div></div>
   </div></div>`;
  const cv = $('#pc');
  cv.addEventListener('click', onCanvasTap);
  if (M.mp) FM.mp.matchBar();
  layout(); renderPanel(); syncCtl();
  if (M.mp) { FM.mp.overlay(true); return; }
  if (!M.started) showPre(); else if (M.over) showFT(); else if (m.state === 'halftime') showHT(); else if (m.state === 'moment') showMoment();
};

function layout() {
  const M = UI.m, cv = $('#pc'); if (!M || !cv || UI.screen !== 'match') return;
  const col = $('.pitchcol'), sb = $('.sb'), ctl = $('.ctl');
  const wide = window.innerWidth >= 760, strip = $('#mpbar') ? $('#mpbar').offsetHeight : 0;
  const aw = wide ? col.clientWidth - 8 : window.innerWidth;
  let ah;
  if (wide) ah = window.innerHeight - sb.offsetHeight - ctl.offsetHeight - strip - 8;
  else ah = Math.max(260, Math.min(window.innerHeight - sb.offsetHeight - ctl.offsetHeight - strip - 190, window.innerHeight * 0.64));
  const portrait = bestOrientation(aw, ah);
  const ww = (portrait ? W : L) + 2 * MARG, hh = (portrait ? L : W) + 2 * MARG;
  const sc = Math.min(aw / ww, ah / hh), cw = Math.floor(ww * sc), ch = Math.floor(hh * sc);
  sizeCanvas(cv, cw, ch);
  M.geom = mkGeom(cw, ch, portrait);
  drawNow(1);
}
FM.layoutMatch = layout;

function drawNow(alpha) {
  const M = UI.m; if (!M || !M.geom) return;
  drawMatch($('#pc'), M.match, M.geom, alpha, { sel: M.sel });
}

function onCanvasTap(e) {
  const M = UI.m, cv = e.currentTarget, r = cv.getBoundingClientRect();
  const w = M.geom.inv(e.clientX - r.left, e.clientY - r.top);
  let best = null, bd = 4;
  for (const T of M.match.teams) for (const p of T.players) { if (!p.onPitch) continue; const d = Math.hypot(p.x - w.x, p.y - w.y); if (d < bd) { bd = d; best = p; } }
  M.sel = best === M.sel ? null : best;
  updateInfo(); if (M.paused || M.hold > 0 || UI.sheet) drawNow(1);
}
function updateInfo() {
  const M = UI.m, el = $('#pinfo'); if (!el) return;
  const p = M.sel;
  if (!p || !p.onPitch) { M.sel = null; el.innerHTML = ''; return; }
  const T = M.match.teams[p.side];
  el.innerHTML = `<div class="pinfo">${H.kit(T.color).replace('class="kit"', 'class="dot"')}<b>${esc(p.name)}</b>${H.posChip(p.p.pos)}<span class="sp"></span><span>Stamina <b class="num">${Math.round(p.stam)}%</b></span><span>OVR <b>${FM.S && FM.S.players[p.id] ? H.span(FM.view(FM.S, FM.S.players[p.id]).ovr) : p.p.ovr}</b></span></div>`;
}

function syncCtl() {
  const M = UI.m, b = $('#bpause'); if (!b) return;
  b.textContent = M.paused ? 'Play' : 'Pause';
  b.disabled = !M.started || M.over;
  document.querySelectorAll('.sp1 button').forEach((x, i) => x.classList.toggle('on', i === M.speed));
}
A.mpause = () => { const M = UI.m; if (M.mp) return FM.mp.pause(); M.paused = !M.paused; syncCtl(); drawNow(1); };
A.mspeed = d => { const M = UI.m; if (M.mp) return FM.mp.speed(+d.i); M.speed = +d.i; syncCtl(); };
A.mtab = d => { const M = UI.m; M.tab = d.v; document.querySelectorAll('.mtabs button').forEach(b => b.classList.toggle('on', b.dataset.v === d.v)); renderPanel(); };

function box(html) { const o = $('#ovl'); if (html && o) { o.innerHTML = ''; clearTimeout(UI.m && UI.m.flashT); } $('#boxes').innerHTML = html ? `<div class="ovlbox">${html}</div>` : ''; }
function showPre() {
  const M = UI.m, S = FM.S, p = M.prep, m = M.match, you = m.teams[p.userSide], opp = m.teams[1 - p.userSide];
  const mine = FM.teamRating(S, S.teams[S.user]), oppT = S.teams[S.user === p.hT.id ? p.aT.id : p.hT.id], ov = FM.clubView(S, oppT), theirs = ov.sure ? FM.autoPick(S, oppT, opp.formation).score : ov.v;
  box(`<div class="micro">${esc(FM.dayName(S, p.fixture, p.round))} · ${p.userSide === 0 ? 'Home' : 'Away'}</div>
   <h2>${esc(m.teams[0].name)}<br><span class="mute" style="font-size:.6em">vs</span><br>${esc(m.teams[1].name)}</h2>
   <div class="mute" style="font-size:14px">You: ${you.formation} · rating ${mine.toFixed(1)} &nbsp;|&nbsp; They: ${opp.formation} · ${ov.sure ? theirs.toFixed(1) : theirs ? '~' + Math.round(theirs) : '?'}</div>
   <div class="mute" style="font-size:14px">${H.weather(m.weather, true)}</div>
   <div class="row" style="flex-wrap:wrap;justify-content:center"><button class="btn pri" data-a="kickoff" style="min-height:52px;padding:0 28px;font-size:18px">Kick off</button><button class="btn" data-a="manage">Tactics</button><button class="btn ghost" data-a="leaveMatch">Back</button></div>`);
}
A.kickoff = () => { const M = UI.m; M.started = true; M.paused = false; box(''); syncCtl(); };
A.leaveMatch = () => { UI.m = null; UI.screen = 'hub'; FM.render(); };

function showHT() {
  const M = UI.m, m = M.match; M.ht = true; M.paused = true; syncCtl();
  const st = m.teams.map(T => T.stats), tp = st[0].poss + st[1].poss || 1;
  box(`<div class="micro">Half-time</div><h2>${esc(m.teams[0].short)} ${m.teams[0].score} - ${m.teams[1].score} ${esc(m.teams[1].short)}</h2>
   <div class="mute" style="font-size:14px">Possession ${Math.round(st[0].poss / tp * 100)}% - ${Math.round(st[1].poss / tp * 100)}% · Shots ${st[0].shots} - ${st[1].shots}</div>
   <div class="row" style="flex-wrap:wrap;justify-content:center"><button class="btn" data-a="manage">Manage team</button><button class="btn pri" data-a="secondHalf" style="min-height:48px;padding:0 24px">Start second half</button></div>`);
}
A.secondHalf = () => { const M = UI.m; M.match.startSecondHalf(); M.ht = false; M.paused = false; box(''); syncCtl(); };
function showFT() {
  const M = UI.m, m = M.match; M.over = true; syncCtl();
  if (!M.res) M.res = finalize();
  box(`<div class="micro">Full-time</div><h2>${esc(m.teams[0].name)} ${m.teams[0].score}<br>${esc(m.teams[1].name)} ${m.teams[1].score}</h2>${m.pens ? `<div class="acc" style="font-weight:800;font-size:18px">${esc(m.teams[m.pens[0] > m.pens[1] ? 0 : 1].name)} win ${Math.max(...m.pens)}-${Math.min(...m.pens)} on penalties</div>` : ''}<button class="btn pri" data-a="toReport" style="min-height:52px;padding:0 28px;font-size:18px">Match report</button>`);
}
function finalize() {
  const M = UI.m, S = FM.S, T = S.teams[S.user], et = M.match.teams[M.prep.userSide];
  T.tactics = Object.assign({}, et.tactics);
  if (et.formation !== T.formation) FM.setFormation(S, T, et.formation);
  return M.match.result();
}
A.toReport = () => { const M = UI.m; if (!M.res) M.res = finalize(); UI.screen = 'report'; FM.render(); };

A.simInstant = () => {
  const S = FM.S, prep = FM.prepareUserMatch(S), m = prep.match;
  m.teams.forEach(t => t.isUser = false);
  let g = 0;
  while (m.state !== 'ended' && g++ < 90000) { if (m.state === 'halftime') m.startSecondHalf(); m.step(); }
  UI.m = { prep, match: m, speed: 1, paused: true, started: true, over: true, feed: [], tab: 'feed', evIdx: 0 };
  UI.m.res = m.result(); UI.screen = 'report'; FM.render();
};

// ---------------- loop ----------------
let raf = 0, last = 0;
function frame(ts) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ts - (last || ts)) / 1000); last = ts;
  if (UI.screen === 'match' && UI.m && UI.m.geom) matchFrame(dt);
  else if (UI.screen === 'title') demoFrame(dt);
}
FM.startLoop = () => { if (!raf) raf = requestAnimationFrame(frame); };
D.addEventListener('visibilitychange', () => { if (D.hidden && UI.m && !UI.m.mp && UI.m.started && !UI.m.over && !UI.m.paused) { UI.m.paused = true; syncCtl(); } });

function matchFrame(dt) {
  const M = UI.m, m = M.match;
  if (M.mp) return FM.mp.frame(M, dt);
  if (M.action) return;
  m.opts.moments = M.speed < 4 && momentMode(); m.opts.sets = FM.opts.sets !== false; // no key moments at Max speed
  const running = M.started && !M.paused && !UI.sheet && !M.over && m.state === 'play';
  if (running) {
    if (M.hold > 0) M.hold -= dt * 1000;
    else {
      M.acc += dt * SPEEDS[M.speed];
      let n = 0; const cap = M.speed === 4 ? 320 : 90;
      while (M.acc >= DT && n < cap && m.state === 'play') { m.step(); M.acc -= DT; n++; if (handleEvents(M)) break; }
      if (M.acc > DT) M.acc %= DT;
    }
  }
  if (m.state === 'halftime' && !M.ht) { handleEvents(M); showHT(); }
  if (m.state === 'ended' && !M.over) { handleEvents(M); showFT(); }
  const still = !running || M.hold > 0;
  drawNow(still ? 1 : clamp(M.acc / DT, 0, 1));
  const cs = m.clockStr() + "'";
  if (cs !== M.clk) { M.clk = cs; const el = $('#clk'); if (el) el.textContent = cs; }
  M.hudT += dt;
  if (M.hudT > 0.5) { M.hudT = 0; if (M.tab !== 'feed') renderPanel(); updateInfo(); }
}

function feedHTML(e) { return `<div class="fe ${e.type}"><span class="mn">${e.type === 'ko' ? '' : esc(e.clock) + "'"}</span><span>${esc(e.text)}</span></div>`; }
function handleEvents(M) {
  const m = M.match, S = FM.S; let stop = false;
  for (; M.evIdx < m.events.length; M.evIdx++) {
    const e = m.events[M.evIdx];
    M.feed.push(e);
    if (e.type === 'goal') {
      $('#s0').textContent = m.teams[0].score; $('#s1').textContent = m.teams[1].score;
      const p = S.players[e.pid];
      flash('GOAL!', p ? p.name : '');
      M.hold = M.speed >= 3 || M.mp ? 0 : 2400; stop = true;
      try { navigator.vibrate && navigator.vibrate(e.side === M.prep.userSide ? [60, 40, 60] : 40); } catch (x) {}
    } else if (e.type === 'red') { flash('RED CARD', e.text.replace(/^RED CARD! /, '').split(' (')[0]); M.hold = M.speed >= 3 || M.mp ? 0 : 1600; stop = true; }
    else if (e.type === 'pen') { flash('PENALTY', e.text.split('!')[0]); M.hold = M.speed >= 3 || M.mp ? 0 : 1200; }
  }
  while (m.alerts.length) {
    const a = m.alerts.shift();
    if (a.type === 'moment') { stop = true; showMoment(); continue; }
    if (M.mp) { if (a.type === 'injury' && M.mine && a.ep.side === M.prep.userSide) FM.toast(`${a.ep.name} is injured. Use Manage to replace him.`); continue; }
    if (a.type === 'injury' && !M.over) { M.paused = true; syncCtl(); stop = true; FM.openSheet({ type: 'manage', tab: 'subs', msg: `${a.ep.name} is injured. Make a substitution or play on.` }); }
  }
  if (M.tab === 'feed') renderPanel();
  return stop;
}
FM.matchTools = { box, handleEvents, drawNow, renderPanel, updateInfo, syncCtl, layout };
// ---------------- key moment: aim and shoot ----------------
// Goal seen from the shooter. Aim units: x = -1 left post .. +1 right post, h = 0 ground .. 1 crossbar.
const GX = 150, GW = 100, GY = 120, GH = 67, HOLD_MS = 900, WAIT_MS = 9000;
function showMoment() {
  const M = UI.m, m = M.match, mo = m.moment; if (!mo) return;
  if (m.opts.moments === '3d' && !M.flat) {
    if (FM.ready3D()) { start3D(M); return; }
    if (!M.loading) { // the 3D files are still on their way: wait a moment, then fall back to the 2D shot
      M.loading = true; flash('BIG CHANCE', 'Loading'); let over = false;
      const go = ok => { if (over) return; over = true; M.loading = false; if (UI.m !== M || m.state !== 'moment') return; if (!ok) M.flat = true; showMoment(); };
      FM.load3D().then(() => go(true), () => go(false)); setTimeout(() => go(false), 6000);
    }
    return;
  }
  const wrap = $('.pitchwrap'); if (!wrap) return;
  let el = $('#moment'); if (!el) { el = D.createElement('div'); el.id = 'moment'; wrap.appendChild(el); }
  const c = mo.c, kx = GX + mo.kOff * 0.5 * GW;
  el.innerHTML = `<div class="mom">
    <div class="mom-hd"><span class="micro">${mo.minute}' · Big chance</span><b>${esc(c.name)}</b><span class="mute">Shooting ${Math.round(c.sho)} · ${Math.round(mo.dG)}m</span></div>
    <svg id="momsvg" viewBox="0 0 300 150" aria-label="Aim your shot: press where to shoot, hold for power, release">
      <rect x="0" y="0" width="300" height="150" fill="#123a24"/><rect x="0" y="${GY}" width="300" height="30" fill="#17502f"/>
      <g stroke="rgba(255,255,255,.18)" stroke-width="1">${Array.from({ length: 9 }, (_, i) => `<line x1="${GX - GW + i * 25}" y1="${GY - GH}" x2="${GX - GW + i * 25}" y2="${GY}"/>`).join('')}${Array.from({ length: 3 }, (_, i) => `<line x1="${GX - GW}" y1="${GY - GH + (i + 1) * GH / 4}" x2="${GX + GW}" y2="${GY - GH + (i + 1) * GH / 4}"/>`).join('')}</g>
      <path d="M${GX - GW} ${GY} V${GY - GH} H${GX + GW} V${GY}" fill="none" stroke="#fff" stroke-width="4"/>
      <g opacity=".95"><rect x="${kx - 9}" y="${GY - 50}" width="18" height="34" rx="6" fill="#f2c94c"/><circle cx="${kx}" cy="${GY - 57}" r="7" fill="#e9c7a3"/><rect x="${kx - 22}" y="${GY - 48}" width="44" height="7" rx="3.5" fill="#f2c94c"/><rect x="${kx - 8}" y="${GY - 17}" width="6" height="17" fill="#222"/><rect x="${kx + 2}" y="${GY - 17}" width="6" height="17" fill="#222"/></g>
      <g id="momaim" style="display:none"><circle r="9" fill="none" stroke="#fff" stroke-width="2"/><circle id="mompow" r="9" fill="none" stroke="var(--acc)" stroke-width="4" stroke-dasharray="0 100" transform="rotate(-90)"/></g>
    </svg>
    <div class="mom-bar"><div class="mom-sweet"></div><div id="mombar"></div></div>
    <div class="mom-ft"><span class="mute" id="momhint">Press where to shoot, hold for power, release.</span><button class="btn sm" data-a="momAuto">Let him shoot</button></div>
  </div>`;
  const svg = $('#momsvg'), aimG = $('#momaim'), pw = $('#mompow'), bar = $('#mombar');
  let t0 = 0, aim = null, raf2 = 0;
  const toAim = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * 300, py = (e.clientY - r.top) / r.height * 150; return { px, py, x: (px - GX) / GW, h: clamp((GY - py) / GH, 0, 2) }; };
  const power = () => Math.min(1.25, (performance.now() - t0) / HOLD_MS);
  const draw = () => { if (!aim) return; const p = power(); aimG.setAttribute('transform', `translate(${aim.px} ${aim.py})`); pw.setAttribute('stroke-dasharray', `${Math.min(1, p) * 56.5} 100`); pw.setAttribute('stroke', p > 0.85 ? '#ff6a5a' : p >= 0.45 ? '#43d17a' : 'var(--acc)'); bar.style.width = Math.min(100, p / 1.25 * 100) + '%'; bar.style.background = p > 0.85 ? '#ff6a5a' : p >= 0.45 ? '#43d17a' : 'var(--acc)'; raf2 = requestAnimationFrame(draw); };
  svg.onpointerdown = e => { e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch (x) {} aim = toAim(e); t0 = performance.now(); aimG.style.display = ''; clearTimeout(M.momT); cancelAnimationFrame(raf2); draw(); };
  svg.onpointermove = e => { if (aim) { const a = toAim(e); aim.px = a.px; aim.py = a.py; aim.x = a.x; aim.h = a.h; } };
  svg.onpointerup = e => { if (!aim) return; const p = power(); cancelAnimationFrame(raf2); finishMoment({ x: aim.x, h: aim.h, power: p }); };
  svg.onpointercancel = () => { aim = null; cancelAnimationFrame(raf2); aimG.style.display = 'none'; };
  clearTimeout(M.momT); M.momT = setTimeout(() => finishMoment(null), WAIT_MS);
  drawNow(1);
}
function start3D(M) {
  const m = M.match; M.action = true; M.acc = 0; const o = $('#ovl'); if (o) o.innerHTML = '';
  const end = r => { M.action = false; if (UI.m !== M || m.state !== 'moment') return; if (r) m.resolveAction(r); else m.resolveMoment(null); drawNow(1); };
  try { FM.startAction(m, end); } catch (e) { console.error(e); FM.stopAction(); M.action = false; M.flat = true; showMoment(); }
}
// One chance from a made-up match, on a copy of the career: nothing in it counts.
FM.practice = (done, kind) => FM.load3D().then(() => {
  if (FM.actionOn()) return; let m = null;
  for (let g = 0; g < 40 && !m; g++) {
    const mine = FM.S, j = FM.serialize(), S = j ? JSON.parse(j) : FM.newGame(0, ''); FM.S = mine; S.rng = FM.newSeed(); const x = FM.prepareUserMatch(S).match; x.seed = x.rng = FM.newSeed(); x.opts.sets = false; x.opts.moments = kind && kind !== 'open' ? false : '3d'; // another match every time
    if (kind && kind !== 'open') { // straight to a dead ball
      const u = x.teams.findIndex(t => t.isUser), r = (a, b) => a + Math.random() * (b - a), L = FM.PITCH.L, W = FM.PITCH.W; for (let i = 0; i < 900 && x.state === 'play'; i++) x.step(); while (x.pauseT > 0 && x.state === 'play') x.step(); x.opts.moments = '3d'; x.opts.sets = true; x.lastMoment = null; x.corners3D = 0;
      const d = r(18, 28); if (kind === 'pen') x.penalty(u, null); else if (kind === 'free') x.restart('free', u, u === 0 ? L - d : d, W / 2 + r(-13, 13)); else x.restart('corner', u, u === 0 ? L - 0.3 : 0.3, Math.random() < 0.5 ? 0.3 : W - 0.3); for (let i = 0; i < 60 && x.state === 'play'; i++) x.step(); if (x.state === 'moment' && x.moment.kind) m = x; continue;
    }
    while (x.state !== 'ended' && x.state !== 'moment') { if (x.state === 'halftime') x.startSecondHalf(); x.step(); }
    if (x.state === 'moment') m = x;
  }
  if (!m) throw new Error('no chance'); FM.startAction(m, r => done && done(r));
}).catch(e => { console.error(e); FM.stopAction(); FM.toast('Practice is not possible right now.'); });
A.practice = d => FM.practice(null, d.v);
function finishMoment(aim) {
  const M = UI.m; if (!M) return; clearTimeout(M.momT);
  const el = $('#moment'); if (el) el.remove();
  if (M.match.state === 'moment') M.match.resolveMoment(aim);
  M.acc = 0;
}
A.momAuto = () => finishMoment(null);

function flash(big, small) {
  const o = $('#ovl'); if (!o) return;
  o.innerHTML = `<div class="flash">${esc(big)}<small>${esc(small)}</small></div>`;
  const M = UI.m; clearTimeout(M.flashT); M.flashT = setTimeout(() => { const o2 = $('#ovl'); if (o2) o2.innerHTML = ''; }, 2200);
}

// ---------------- panels ----------------
function statBar(label, a, b, pct) {
  const tot = (a + b) || 1, t0 = UI.m.match.teams[0].color, t1 = UI.m.match.teams[1].color;
  return `<div class="sbar"><div class="c">${label}</div><b class="l">${a}${pct ? '%' : ''}</b><div class="tr"><i style="width:${a / tot * 100}%;background:${t0}"></i><i style="width:${b / tot * 100}%;background:${t1}"></i></div><b class="r">${b}${pct ? '%' : ''}</b></div>`;
}
function renderPanel() {
  const M = UI.m, el = $('#mpanel'); if (!M || !el) return;
  const m = M.match, S = FM.S;
  if (M.tab === 'feed') {
    const items = M.feed.filter(e => e.type !== 'tackle' || true).slice(-80).reverse();
    el.innerHTML = items.length ? items.map(feedHTML).join('') : '<div class="mute" style="padding:14px 0">Waiting for kick-off.</div>';
  } else if (M.tab === 'stats') {
    const st = m.teams.map(T => T.stats), tp = st[0].poss + st[1].poss || 1, p0 = Math.round(st[0].poss / tp * 100);
    el.innerHTML = statBar('Possession', p0, 100 - p0, true) + statBar('Shots', st[0].shots, st[1].shots) + statBar('On target', st[0].sot, st[1].sot) + statBar('Corners', st[0].corners, st[1].corners) + statBar('Fouls', st[0].fouls, st[1].fouls) + statBar('Yellow cards', st[0].yellow, st[1].yellow) + statBar('Saves', st[0].saves, st[1].saves);
  } else {
    const T = m.teams[M.prep.userSide];
    const rows = T.players.filter(p => p.onPitch).sort((a, b) => a.slotIdx - b.slotIdx);
    el.innerHTML = `<div class="micro" style="margin:6px 0">On the pitch · ${T.subsLeft} substitutions left</div>` + rows.map(p => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)"><span class="mute num" style="width:24px">${p.num}</span>${H.posChip(p.role)}<b class="sp" style="font-weight:600">${esc(p.name)}</b>${p.yc ? '<span class="pill acc">YC</span>' : ''}${p.injured ? '<span class="pill bad">INJ</span>' : ''}${p.st.goals ? `<span class="pill good">${p.st.goals}G</span>` : ''}<span style="width:70px">${H.bar(p.stam, H.fitCls(p.stam))}</span><b class="num" style="width:34px;text-align:right;font-size:13px">${Math.round(p.stam)}</b></div>`).join('');
  }
}

// ---------------- manage sheet ----------------
A.manage = () => { FM.openSheet({ type: 'manage', tab: UI.m.started ? 'subs' : 'tactics', msg: '' }); };
FM.afterManage = () => { renderPanel(); drawNow(1); };
FM.sheets.manage = function (s) {
  const M = UI.m, m = M.match, side = M.prep.userSide, T = m.teams[side];
  const tabs = `<div class="seg" style="margin-bottom:12px"><button class="${s.tab === 'subs' ? 'on' : ''}" data-a="mgtab" data-v="subs">Substitutions (${T.subsLeft})</button><button class="${s.tab === 'tactics' ? 'on' : ''}" data-a="mgtab" data-v="tactics">Tactics</button></div>`;
  let body = '';
  if (s.tab === 'tactics') {
    const seg = (k, label, opts) => `<div><div class="micro" style="margin-bottom:5px">${label}</div><div class="seg">${opts.map(([v, l]) => `<button class="${T.tactics[k] === v ? 'on' : ''}" data-a="mtac" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    body = `<div class="chips" style="margin-bottom:12px">${Object.keys(FM.FORMATIONS).map(k => `<button class="chip ${T.formation === k ? 'on' : ''}" data-a="mform" data-k="${k}">${k}</button>`).join('')}</div>
     <div style="display:flex;flex-direction:column;gap:12px">${seg('mentality', 'Mentality', [[-1, 'Defensive'], [0, 'Balanced'], [1, 'Attacking']])}${seg('tempo', 'Tempo', [[-1, 'Slow'], [0, 'Normal'], [1, 'Fast']])}${seg('press', 'Pressing', [[0, 'Low'], [1, 'Medium'], [2, 'High']])}${seg('width', 'Width', [[-1, 'Narrow'], [0, 'Normal'], [1, 'Wide']])}</div>`;
  } else {
    const xi = T.players.filter(p => p.onPitch).sort((a, b) => a.slotIdx - b.slotIdx);
    const out = s.out;
    body = `<div class="micro" style="margin-bottom:6px">${out ? 'Choose who comes on' : 'Tap the player to take off'}</div>
     ${T.subsLeft <= 0 ? '<div class="alert">No substitutions left.</div>' : ''}
     <div class="card flush plist">${xi.map(p => `<button class="pl ${out === p.id ? 'sel' : ''}" data-a="msubout" data-id="${p.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)} ${p.injured ? '<span class="pill bad">INJ</span>' : ''}${p.yc ? '<span class="pill acc">YC</span>' : ''}</div><div class="sl">${H.posChip(p.role)}<span class="row" style="gap:4px">Stamina ${H.bar(p.stam, H.fitCls(p.stam))}</span></div></div><div class="rt"><b class="num">${Math.round(p.stam)}%</b>${H.ovr(p.p.ovr)}</div></button>`).join('')}</div>
     ${out ? `<div class="micro" style="margin:14px 0 6px">Substitutes</div><div class="card flush plist">${T.benchP.map(p => `<button class="pl" data-a="msubin" data-id="${p.id}"><span class="n">${p.num}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${H.posChip(p.pos)}<span>${p.age}y</span><span>Fit ${p.fit}%</span></div></div><div class="rt">${H.ovr(p.ovr)}</div></button>`).join('') || '<div class="mute" style="padding:14px">Bench is empty.</div>'}</div>` : ''}`;
  }
  return `<div class="hd"><h2>Manage team</h2><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>${s.msg ? `<div class="alert bad" style="margin-bottom:12px">${esc(s.msg)}</div>` : ''}${tabs}${body}`;
};
A.mgtab = d => { UI.sheet.tab = d.v; UI.sheet.out = null; FM.renderSheet(); };
A.mtac = d => {
  const M = UI.m, side = M.prep.userSide; if (M.mp) return FM.mp.order('tac', { [d.k]: +d.v });
  M.match.setTactics(side, { [d.k]: +d.v }); FM.renderSheet();
};
A.mform = d => { const M = UI.m; if (M.mp) return FM.mp.order('form', d.k); M.match.setFormation(M.prep.userSide, d.k); FM.renderSheet(); };
A.msubout = d => { UI.sheet.out = UI.sheet.out === +d.id ? null : +d.id; FM.renderSheet(); };
A.msubin = d => {
  if (UI.m.mp) { FM.mp.order('sub', [UI.sheet.out, +d.id]); UI.sheet.out = null; return; }
  const M = UI.m, ok = M.match.substitute(M.prep.userSide, UI.sheet.out, +d.id);
  if (ok) { FM.toast('Substitution made.'); UI.sheet.out = null; UI.sheet.msg = ''; handleEvents(M); }
  FM.renderSheet();
};

// ---------------- report ----------------
function reportBody(data, forSheet) {
  const S = FM.S, Hm = S.teams[data.h], Aw = S.teams[data.a];
  const colors = FM.kitColors(S, Hm, Aw);
  const pname = id => S.players[id] ? S.players[id].name : '?';
  const goals = data.events.filter(e => e.type === 'goal');
  const line = e => `<div>${esc(pname(e.pid))} <span class="mute">${esc(e.clock)}'</span>${e.aid ? `<div class="mute" style="font-size:12px">ast. ${esc(FM.h.surname(pname(e.aid)))}</div>` : ''}</div>`;
  const st = data.stats;
  const bar = (label, a, b, pct) => { const tot = (a + b) || 1; return `<div class="sbar"><div class="c">${label}</div><b class="l">${a}${pct ? '%' : ''}</b><div class="tr"><i style="width:${a / tot * 100}%;background:${colors[0]}"></i><i style="width:${b / tot * 100}%;background:${colors[1]}"></i></div><b class="r">${b}${pct ? '%' : ''}</b></div>`; };
  const acc = s => s.passes ? Math.round(s.passOk / s.passes * 100) : 0;
  const mine = data.players.filter(p => p.side === (S.user === data.h ? 0 : 1)).sort((a, b) => b.rating - a.rating);
  const all = data.players.slice().sort((a, b) => b.rating - a.rating || b.goals - a.goals);
  const motm = all[0];
  const key = data.events.filter(e => ['goal', 'yellow', 'red', 'sub', 'injury', 'pen', 'pkin', 'pkout', 'pens'].includes(e.type));
  return `<section class="card"><div class="hero-score"><div class="tn">${H.kit(colors[0])}${esc(Hm.name)}</div><div class="s">${data.score[0]}-${data.score[1]}${data.pens ? `<small class="pen">${data.pens[0]}-${data.pens[1]} pens</small>` : ''}</div><div class="tn">${H.kit(colors[1])}${esc(Aw.name)}</div></div>
   <div class="scorers"><div>${goals.filter(e => e.side === 0).map(line).join('') || '&nbsp;'}</div><div>${goals.filter(e => e.side === 1).map(line).join('') || '&nbsp;'}</div></div>${data.weather ? `<div class="mute" style="font-size:13px;margin-top:10px;text-align:center">${H.weather(data.weather)}</div>` : ''}</section>
   ${motm ? `<section class="card"><div class="micro">Man of the match</div><div class="row" style="margin-top:6px"><b class="sp" style="font-size:18px">${esc(pname(motm.id))}</b><span class="ovr e" style="min-width:48px">${motm.rating.toFixed(1)}</span></div></section>` : ''}
   <section class="card">${bar('Possession', st[0].poss, st[1].poss, true)}${bar('Shots', st[0].shots, st[1].shots)}${bar('On target', st[0].sot, st[1].sot)}${bar('Pass accuracy', acc(st[0]), acc(st[1]), true)}${bar('Tackles', st[0].tackles, st[1].tackles)}${bar('Corners', st[0].corners, st[1].corners)}${bar('Fouls', st[0].fouls, st[1].fouls)}${bar('Yellow cards', st[0].yellow, st[1].yellow)}</section>
   <section><div class="sec"><h2>Your players</h2></div><div class="card flush plist" style="margin-top:8px">${mine.map(l => { const p = S.players[l.id]; return p ? `<div class="pl" style="grid-template-columns:1fr auto"><div><div class="nm">${esc(p.name)} ${l.goals ? `<span class="pill good">${l.goals} goal${l.goals > 1 ? 's' : ''}</span>` : ''}${l.assists ? `<span class="pill good">${l.assists} ast</span>` : ''}${l.yc ? '<span class="pill acc">YC</span>' : ''}${l.red ? '<span class="pill bad">RED</span>' : ''}${l.injured ? '<span class="pill bad">INJ</span>' : ''}</div><div class="sl">${H.posChip(p.pos)}<span>${l.mins} min</span><span>${l.shots} sh</span><span>${l.tackles} tk</span>${l.saves ? `<span>${l.saves} sv</span>` : ''}</div></div><span class="ovr ${l.rating >= 8 ? 'e' : l.rating >= 6.8 ? 'g' : l.rating >= 6 ? 'o' : ''}" style="min-width:44px">${l.rating.toFixed(1)}</span></div>` : ''; }).join('')}</div></section>
   <section><div class="sec"><h2>Key moments</h2></div><div class="card" style="margin-top:8px">${key.map(feedHTML).join('') || '<span class="mute">A quiet game.</span>'}</div></section>`;
}
FM.sheets.report = function (s) {
  const S = FM.S, data = S.reports[s.key];
  if (!data) return '<div class="hd"><h2>Report</h2><button class="x" data-a="closeSheet">×</button></div><div class="mute">Report not available.</div>';
  return `<div class="hd"><h2>Match report</h2><button class="x" data-a="closeSheet" aria-label="Close">×</button></div><div style="display:flex;flex-direction:column;gap:12px">${reportBody(data, true)}</div>`;
};
FM.reportScreen = function () {
  const M = UI.m, p = M.prep, res = M.res;
  if (M.mp) return FM.mp.report(reportBody);
  const data = { score: res.score, weather: res.weather, pens: res.pens, events: res.events.filter(e => e.type !== 'tackle'), stats: res.stats, players: res.players, h: p.hT.id, a: p.aT.id };
  return `<div class="page" style="padding-bottom:110px"><div class="sec"><h2>Full-time</h2><span class="micro">${esc(FM.dayName(FM.S, p.fixture, p.round))}</span></div>${reportBody(data)}<div class="sticky-cta"><button class="btn pri block" data-a="reportContinue" style="min-height:54px;font-size:18px">Continue</button></div></div>`;
};
A.reportContinue = () => {
  if (FM.mp) return FM.mp.toHub();
  const M = UI.m, S = FM.S;
  FM.finishMatchday(S, M.prep, M.res);
  UI.m = null; UI.tab = 'home'; UI.sheet = null; UI.lgRound = null;
  FM.routeAfter();
};

window.addEventListener('resize', () => { if (UI.screen === 'match') layout(); });
D.addEventListener('keydown', e => {
  if (UI.screen !== 'match' || !UI.m) return;
  if (e.code === 'Space' && UI.m.started && !UI.m.over) { e.preventDefault(); A.mpause(); }
  if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) A.mspeed({ i: +e.code.slice(5) - 1 });
});
})(typeof globalThis !== 'undefined' ? globalThis : window);
