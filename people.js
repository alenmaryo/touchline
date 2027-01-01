// Players as people: hidden personality, specialities, experience, morale, weekly development, new positions, mentoring.
// p.h   [professionalism, ambition, consistency, pressure, loyalty, injury proneness], 1-20, never shown as numbers
// p.sp  specialities (keys of FM.SPECIAL)      p.xp  experience 0-100        p.mor morale 0-100
// p.mw  share of recent match minutes 0-1      p.lm  minutes this matchday   p.dev progress towards the next attribute point
// p.alt learned positions, p.learn [position, 0-100], p.men mentor's id, p.hist rating at the end of each past season
(function (G) {
'use strict';
const FM = G.FM, { clamp, rint, pick, randn, rnd } = FM;
const PRO = 0, AMB = 1, CON = 2, PRS = 3, LOY = 4, INJ = 5;
const r2 = x => Math.round(x * 100) / 100;

FM.SPECIAL = {
  quick: { label: 'Quick', note: 'Extra pace, less of it in snow' },
  tech: { label: 'Technical', note: 'Better on the ball, worse in rain and snow' },
  air: { label: 'Aerial', note: 'Dangerous from corners, and hard to beat there' },
  strong: { label: 'Powerful', note: 'Wins more duels, most of all in rain and snow. Tires faster in heat' },
  wild: { label: 'Unpredictable', note: 'Shots go either way: brilliant or wasted' },
  dead: { label: 'Dead-ball specialist', note: 'Takes penalties, free kicks and corners better' },
  lead: { label: 'Leader', note: 'Lifts the whole team while he is on the pitch' }
};
const LIKES = { GK: ['lead'], CB: ['air', 'air', 'strong', 'lead', 'quick'], LB: ['quick', 'quick', 'dead', 'tech', 'strong'], RB: ['quick', 'quick', 'dead', 'tech', 'strong'], DM: ['strong', 'strong', 'lead', 'air', 'tech'], CM: ['tech', 'dead', 'lead', 'strong', 'wild'], AM: ['tech', 'tech', 'dead', 'wild', 'quick'], LW: ['quick', 'quick', 'tech', 'wild', 'dead'], RW: ['quick', 'quick', 'tech', 'wild', 'dead'], ST: ['air', 'quick', 'strong', 'wild', 'tech'] };

FM.initPerson = function (p) {
  if (p.h) return p;
  p.h = Array.from({ length: 6 }, () => clamp(Math.round(11 + randn() * 3.6), 1, 20));
  p.sp = [];
  const n = p.pos === 'GK' ? (FM.random() < 0.12 ? 1 : 0) : FM.random() < 0.08 ? 2 : FM.random() < 0.42 ? 1 : 0;
  while (p.sp.length < n) { const s = pick(LIKES[p.pos]); if (!p.sp.includes(s)) p.sp.push(s); }
  p.xp = clamp(Math.round((p.age - 17) * 4 + randn() * 6), 0, 85); p.mor = clamp(Math.round(58 + randn() * 6), 35, 80); p.mw = 0.4; p.dev = 0;
  return p;
};
FM.persona = function (p) {
  const h = p.h; if (!h) return 'Balanced';
  if (h[PRO] >= 16 && h[CON] >= 12) return 'Model professional';
  if (h[PRO] <= 5) return 'Casual';
  if (h[AMB] >= 16) return 'Driven';
  if (h[LOY] >= 17) return 'Loyal';
  if (h[PRS] <= 5) return 'Nervous';
  if (h[PRS] >= 16) return 'Ice cool';
  if (h[CON] <= 5) return 'Inconsistent';
  if (h[PRO] >= 15) return 'Professional';
  if (h[CON] >= 16) return 'Steady';
  if (h[AMB] <= 5) return 'Easy-going';
  return 'Balanced';
};
FM.PERSONA_NOTE = { 'Model professional': 'Develops fast, rarely has a bad day and sets an example.', Professional: 'Trains well and develops faster than most.', Casual: 'Needs a push. Develops slowly.', Driven: 'Wants to reach the top, and to play.', Loyal: 'Stays patient when things go wrong.', Nervous: 'Struggles when it matters most.', 'Ice cool': 'At his best under pressure.', Inconsistent: 'Superb one week, invisible the next.', Steady: 'You know what you get.', 'Easy-going': 'Happy with what he has.', Balanced: 'No strong traits either way.' };
FM.moodOf = p => { const m = p.mor == null ? 58 : p.mor; return m >= 75 ? 'Delighted' : m >= 60 ? 'Happy' : m >= 45 ? 'Content' : m >= 30 ? 'Unsettled' : 'Unhappy'; };

// ---------- how a player's state shows on the pitch ----------
FM.stateMul = p => p.h ? 1 + (p.mor - 58) * 0.0006 + (p.xp - 40) * 0.0003 : 1;
FM.injMul = p => p.h ? 0.5 + p.h[INJ] / 22 : 1;
// How well a player fits a role: 1 is natural. Learned positions count as natural, one being learned moves towards it.
FM.fitPos = function (p, role) {
  if (p.pos === role || p.alt && p.alt.includes(role)) return 1;
  const c = FM.compat(p.pos, role); return p.learn && p.learn[0] === role ? c + (1 - c) * p.learn[1] / 100 * 0.6 : c;
};
FM.WEATHER = { clear: 'Clear', rain: 'Rain', heat: 'Heat', snow: 'Snow', wind: 'Wind' };
FM.weatherOf = seed => { const x = (FM.hash(seed, 'weather') >>> 0) % 100; return x < 52 ? 'clear' : x < 76 ? 'rain' : x < 87 ? 'heat' : x < 93 ? 'snow' : 'wind'; };

// The forecast for a fixture. It comes from its own number, so friends in a league can see it without knowing the match seeds.
FM.skyOf = (S, round, m) => FM.weatherOf(FM.hash(S.sky, S.season, round, m.h, m.a));

// ---------- development ----------
const GROW = { 16: 0.62, 17: 0.62, 18: 0.6, 19: 0.56, 20: 0.5, 21: 0.44, 22: 0.36, 23: 0.3, 24: 0.24, 25: 0.18, 26: 0.14, 27: 0.1, 28: 0.07, 29: 0.05 };
const FADE = [0.06, 0.1, 0.16, 0.24, 0.32, 0.42, 0.5]; // from 30, keepers from 33
const TEAM_FOCUS = { attacking: ['sho', 'dri', 'pac'], defending: ['def', 'phy'], passing: ['pas', 'dri'], fitness: ['phy', 'pac'] };
FM.growthRate = function (p, mul) { // attribute points per week; negative once he is past his peak
  const pro = p.h[PRO], gap = p.pot - p.ovr, over = p.age - (p.pos === 'GK' ? 33 : 30);
  if (over >= 0) return -1.2 * FADE[Math.min(over, 6)] * (1.3 - pro / 11 * 0.3);
  if (gap <= 0) return 0;
  return 0.7 * (GROW[p.age] || 0.05) * (0.55 + 0.45 * Math.min(1, gap / 8)) * (0.65 + pro / 11 * 0.35) * (0.45 + 0.85 * p.mw) * mul * (p.learn ? 0.75 : 1);
};
function weighted(keys, w) { let t = 0; for (const k of keys) t += w(k); let r = FM.random() * t; for (const k of keys) { r -= w(k); if (r <= 0) return k; } return keys[keys.length - 1]; }
function develop(p, mul, focus) {
  p.dev += FM.growthRate(p, mul); const W = FM.OVR_W[p.pos], old = p.ovr;
  const keys = p.pos === 'GK' ? ['gk', 'phy'] : FM.ATTRS;
  while (p.dev >= 1) {
    p.dev--; if (p.ovr >= p.pot) { p.dev = 0; break; }
    const own = p.focus && keys.includes(p.focus) && p[p.focus] < 95 && FM.random() < 0.55;
    const k = own ? p.focus : weighted(keys, k => p[k] >= 95 ? 0.001 : (W[k] || 0.03) + (focus && focus.includes(k) ? 0.15 : 0));
    if (p[k] < 96) p[k]++; FM.internal.refreshPlayer(p);
  }
  while (p.dev <= -1) { p.dev++; const k = weighted(keys, k => k === 'pac' ? 3 : k === 'phy' || k === 'gk' ? 2 : k === 'dri' ? 1.5 : 1); if (p[k] > 20) p[k]--; FM.internal.refreshPlayer(p); }
  p.dev = r2(p.dev); return p.ovr - old;
}
const mulOf = (S, T) => { if (!T) return 0.8; if (!FM.isHuman(S, T.id)) return 1.15; const i = FM.trainInfo(T); return i.coachMul * (FM.INTENSITY[i.intensity] || FM.INTENSITY.normal).gain; };

// ---------- every matchday ----------
const wants = (p, rank) => p.role != null && p.loan == null ? Math.max(FM.ROLE_SHARE[p.role], FM.ROLE_SHARE[p.role] * 0.4 + 0.5 * usual(p, rank)) : usual(p, rank);
const usual = (p, rank) => (rank < 11 ? 0.72 : rank < 16 ? 0.38 : rank < 20 ? 0.16 : 0.04) * (p.age <= 20 ? 0.6 : 1) * (0.8 + p.h[AMB] / 55); // share of the minutes a player of his standing expects
FM.moodWhy = function (S, p) {
  const T = S.teams[p.tid]; if (!T || !p.h) return '';
  if (p.wants) return 'He wants to leave the club.'; if (p.inj > 0) return 'He is injured and cannot wait to play again.';
  const rank = T.squad.map(id => S.players[id]).sort((a, b) => b.ovr - a.ovr).indexOf(p), w = wants(p, rank);
  return p.mw < w - 0.25 ? 'He expects to play much more.' : p.mw < w - 0.08 ? 'He would like to play a little more.' : p.mw > w + 0.15 ? 'He enjoys all the minutes he is getting.' : 'He is fine with his playing time.';
};
FM.peopleWeek = function (S, results) { // results: club id -> 1 win, 0 draw, -1 defeat
  for (const T of S.teams) {
    const human = FM.isHuman(S, T.id), mul = mulOf(S, T), focus = human ? TEAM_FOCUS[T.training] : null, res = results[T.id] || 0;
    const say = (text, type) => { if (human) FM.asManager(S, T.id, () => FM.addNews(S, text, type)); };
    const sq = T.squad.map(id => S.players[id]).sort((a, b) => b.ovr - a.ovr);
    sq.forEach((p, rank) => {
      const min = Math.min(1, (p.lm || 0) / 90); p.lm = 0; if (p.inj <= 0) p.mw = r2(p.mw * 0.85 + min * 0.15);
      if (min) p.xp = r2(Math.min(100, p.xp + min * 0.9 * (1 - p.xp / 110)));
      const up = develop(p, mul, focus); if (up > 0) say(`${p.name} has improved (${p.ovr} OVR).`, 'good');
      // morale: playing time against what a player of his standing expects, and results
      const want = wants(p, rank);
      const gap = p.inj > 0 ? 0 : p.mw - want, target = 60 + clamp(gap * 55, -34, 16) * (gap < 0 ? 1.25 - p.h[LOY] / 40 : 1);
      p.mor = r2(clamp(p.mor + (target - p.mor) * 0.1 + res * 1.1, 1, 100));
      if (p.prom && S.season * 100 + S.round >= p.prom) { delete p.prom; if (p.mw >= 0.5) { p.mor = Math.min(100, p.mor + 6); say(`${p.name} is glad you kept your promise of playing time.`, 'good'); } else { p.mor = Math.max(1, p.mor - 22); say(`You promised ${p.name} playing time and did not keep it. He is angry.`, 'bad'); } }
      if (human && !p.wants && p.mor < 28 && !p.loan) { p.wants = true; say(`${p.name} is unhappy and wants to leave.`, 'bad'); } else if (p.wants && p.mor > 45) { delete p.wants; say(`${p.name} has settled again and no longer wants to leave.`, 'good'); }
      if (p.learn) {
        p.learn[1] = r2(p.learn[1] + (4 + p.h[PRO] * 0.25 + (T.coach || 1) + FM.staffSkill(T, 'assist') * 0.7) * (0.4 + 0.75 * FM.compat(p.pos, p.learn[0])));
        if (p.learn[1] >= 100) { (p.alt = p.alt || []).push(p.learn[0]); say(`${p.name} can now play ${p.learn[0]} as a natural position.`, 'good'); delete p.learn; }
      }
      if (p.men != null) {
        const m = S.players[p.men]; if (!m || m.tid !== p.tid || p.age > 23) delete p.men;
        else { p.xp = r2(Math.min(100, p.xp + 0.25)); for (const k of [PRO, AMB, PRS]) if (p.h[k] !== m.h[k] && FM.random() < 0.09) { const was = FM.persona(p); p.h[k] += Math.sign(m.h[k] - p.h[k]); const now = FM.persona(p); if (now !== was) say(`${p.name} is changing under ${m.name}: ${was.toLowerCase()} to ${now.toLowerCase()}.`, 'info'); } }
      }
    });
  }
  for (const p of Object.values(S.players)) if (p.tid === -2) { const T = S.teams[p.yt]; p.mw = 0.5; develop(p, T ? 0.9 + 0.15 * (T.academy || 0) + 0.07 * FM.staffSkill(T, 'youth') : 0.9, null); } // youth team: matches of their own, the academy is their coach
    else if (p.tid < 0) { p.mw = r2(p.mw * 0.85); develop(p, 0.8, null); }
};

// ---------- between seasons ----------
FM.peopleSummer = function (S) {
  for (const p of Object.values(S.players)) {
    if (p.tid >= 0) { (p.hist = p.hist || []).push(p.ovr); if (p.hist.length > 15) p.hist.shift(); }
    // a talent who trains well and plays can outgrow his forecast; one who does neither falls short of it
    if (p.age <= 23 && p.pot > p.ovr) {
      const c = (p.h[PRO] - 11) * 0.025 + (p.mw - 0.45) * 0.8;
      if (c > 0 && FM.random() < c * 0.6) p.pot = Math.min(96, p.pot + 1); else if (c < 0 && FM.random() < -c * 2) p.pot = Math.max(p.ovr, p.pot - rint(1, 3));
    }
    p.age++; const mul = mulOf(S, S.teams[p.tid]); for (let i = 0; i < 8; i++) develop(p, mul, null);
    p.mor = r2(p.mor + (60 - p.mor) * 0.5); delete p.prom; delete p.wants; delete p.tk;
    if (p.pot < p.ovr) p.pot = p.ovr;
  }
};

// ---------- what a manager can do ----------
const mine = (S, pid) => { const p = S.players[pid]; return p && p.tid === S.user ? p : null; };
const NO = msg => ({ ok: false, msg }), YES = msg => ({ ok: true, msg });
FM.setLearn = function (S, pid, pos) {
  const p = mine(S, pid); if (!p) return NO('Not your player.');
  if (!pos) { delete p.learn; FM.save(); return YES('Position training stopped.'); }
  if (p.pos === 'GK' || pos === 'GK' || !FM.POS_ORDER.includes(pos) || pos === p.pos || p.alt && p.alt.includes(pos)) return NO('That position does not make sense for him.');
  if (p.alt && p.alt.length >= 2) return NO('He already plays three positions.');
  p.learn = [pos, 0]; FM.save(); return YES(p.name + ' starts learning ' + pos + '.');
};
FM.canMentor = (m, p) => m.id !== p.id && m.age >= 27 && m.xp >= 40 && m.tid === p.tid;
FM.setMentor = function (S, pid, mid) {
  const p = mine(S, pid); if (!p) return NO('Not your player.');
  if (mid == null) { delete p.men; FM.save(); return YES('Mentoring ended.'); }
  const m = mine(S, mid), sq = FM.squadOf(S, S.teams[S.user]); if (!m || !FM.canMentor(m, p)) return NO('A mentor has to be 27 or older and experienced.');
  if (p.age > 23) return NO('Only players of 23 and under take a mentor.');
  if (sq.some(x => x.men === mid && x !== p)) return NO(m.name + ' already looks after someone.');
  if (sq.filter(x => x.men != null && x !== p).length >= 3) return NO('Three mentoring pairs are the most your staff can follow.');
  p.men = mid; FM.save(); return YES(m.name + ' takes ' + p.name + ' under his wing.');
};
FM.talkReady = (S, p) => p.tk == null || S.season * 100 + S.round >= p.tk;
FM.talk = function (S, pid, kind) {
  const p = mine(S, pid); if (!p) return NO('Not your player.'); if (!FM.talkReady(S, p)) return NO('You spoke to him recently. Give it a few matchdays.');
  const now = S.season * 100 + S.round, move = d => { p.mor = r2(clamp(p.mor + d, 1, 100)); };
  let msg;
  if (kind === 'praise') { if (p.form >= 6.7) { move(9); msg = 'He is delighted that you noticed.'; } else if (p.form >= 6.2) { move(3); msg = 'He thanks you, a little surprised.'; } else { move(-3); msg = 'He knows he has not been playing well, and your praise rings hollow.'; } }
  else if (kind === 'promise') { if (p.prom) return NO('You have already promised him playing time.'); move(12); p.prom = now + 5; msg = 'He takes your word for it: about half the minutes over the next five matchdays.'; }
  else if (kind === 'warn') { if (p.form < 6.3 && p.h[PRO] >= 10) { move(-3); p.dev = r2(p.dev + 0.8); msg = 'He accepts it and promises to work harder.'; } else if (p.form < 6.3) { move(-12); msg = 'He takes it badly.'; } else { move(-10); msg = 'He does not understand what he has done wrong.'; } }
  else return NO('Not possible.');
  p.tk = now + 4; FM.save(); return YES(p.name + ': ' + msg);
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
