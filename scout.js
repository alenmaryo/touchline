// What you know about players, and the scouts who find out more.
// S.fog    ratings of other clubs' players are hidden behind ranges
// S.know   player id -> [ability, potential], 0-100, only what goes beyond the basic knowledge below
// S.scouts [{ id, name, nat, judge, pot, wage, job }], judge and pot 1-5     S.scoutPool scouts for hire
// S.reps   reports, newest first     S.short shortlisted player ids
(function (G) {
'use strict';
const FM = G.FM, { clamp, rint, pick, randn } = FM;
const r2 = x => Math.round(x * 100) / 100;
const NO = msg => ({ ok: false, msg }), YES = msg => ({ ok: true, msg });
FM.SCOUT_MAX = 4;

// ---------- knowledge ----------
// Everybody knows something: most about your own division, little about foreign ones, a bit more about famous players.
function base(S, p) {
  if (p.tid === S.user || p.yt === S.user || p.loan && p.loan.from === S.user) { const c = S.teams[S.user].coach || 1; return [100, 55 + c * 7]; }
  const fame = p.ovr >= (S.realPlayers ? 84 : 76) ? 22 : p.ovr >= (S.realPlayers ? 78 : 70) ? 8 : 0;
  if (p.tid < 0) return [30, 10];
  const T = S.teams[p.tid], me = S.teams[S.user], nat = FM.natOf(S, p.tid) === FM.natOf(S, S.user);
  const k = (T.lg === me.lg ? 58 : nat ? 34 : 8) + fame; return [k, k * 0.5];
}
FM.knows = function (S, p) { const b = base(S, p), k = S.know[p.id]; return k ? [Math.max(b[0], k[0]), Math.max(b[1], k[1])] : b; };
FM.learnAbout = function (S, p, amt, potAmt, cap, potCap) {
  if (p.tid === S.user || p.tid < -1) return; const k = FM.knows(S, p);
  S.know[p.id] = [Math.max(k[0], Math.min(cap, k[0] + amt)), Math.max(k[1], Math.min(potCap, k[1] + potAmt))].map(Math.round);
};
// A range that always holds the true value but is not centred on it. The offset belongs to the player, so it does not jump about.
const range = (S, p, v, w, salt) => { const f = ((FM.hash(S.sky, p.id, salt) >>> 0) % 1000) / 1000, lo = v - Math.round(f * w); return [Math.max(20, lo), Math.min(99, lo + w)]; };
const EXACT = p => ({ k: 100, kp: 100, exact: true, ovr: [p.ovr, p.ovr], pot: [p.pot, p.pot], mid: p.ovr, midP: p.pot });
// What the manager sees: { k, kp, exact, ovr: [lo, hi] or null, pot: [lo, hi] or null, mid, midP }. mid is 0 when nothing is known.
FM.view = function (S, p) {
  if (!S.fog || !S.know) return EXACT(p);
  const [k, kp] = FM.knows(S, p), exact = k >= 95;
  const ovr = exact ? [p.ovr, p.ovr] : k < 20 ? null : range(S, p, p.ovr, Math.round((100 - k) * 0.2), 'o');
  let pot = p.age >= 24 ? ovr : kp < 20 ? null : range(S, p, p.pot, Math.max(2, Math.round((100 - kp) * 0.24)), 'p'); // from 24 on everybody can see that this is it
  if (pot && ovr && p.age < 24) pot = [Math.max(pot[0], ovr[0]), Math.max(pot[1], ovr[1])];
  return { k, kp, exact, ovr, pot, mid: ovr ? (ovr[0] + ovr[1]) / 2 : 0, midP: pot ? (pot[0] + pot[1]) / 2 : ovr ? ovr[1] : 0 };
};
// One attribute: exact, a range, or null
FM.viewAttr = function (S, p, key) {
  const k = !S.fog || !S.know ? 100 : FM.knows(S, p)[0];
  return k >= 95 ? [p[key], p[key]] : k < 45 ? null : range(S, p, p[key], Math.round((100 - k) * 0.28), key);
};
// Average of a club's best eleven as far as you know it, with ~ when it is a guess
FM.clubView = function (S, T) {
  const v = FM.squadOf(S, T).map(p => FM.view(S, p)).filter(x => x.mid).sort((a, b) => b.mid - a.mid).slice(0, 14), sure = v.length >= 14 && v.every(x => x.exact);
  return { sure, v: v.length < 8 ? null : v.reduce((s, x) => s + x.mid, 0) / v.length };
};

// ---------- scouts ----------
function makeScout(S, nat, lvl) {
  const n = FM.NATIONS[nat], near = () => clamp(Math.round(lvl + randn() * 0.9), 1, 5), judge = near(), pot = near();
  return { id: S.nextScout = (S.nextScout || 0) + 1, name: pick(n.first) + ' ' + pick(n.last), nat, judge, pot, wage: r2(0.01 + 0.006 * (judge + pot)), fee: r2(0.1 + 0.05 * (judge * judge + pot * pot) / 2), job: null, found: [] };
}
FM.startScouting = function (S, fog) {
  S.fog = !!fog; S.know = {}; S.reps = []; S.short = []; S.scoutPool = []; S.scouts = [makeScout(S, FM.natOf(S, S.user), 2)]; S.nextRep = 1; refreshPool(S);
};
const refreshPool = S => { S.scoutPool = FM.NATIONS.map((_, i) => makeScout(S, i, clamp(1.6 + S.teams[S.user].rep * 0.16 + FM.random() * 1.2, 1, 4.5))); };
FM.newScoutDept = function (S) { S.know = {}; S.reps = []; S.scouts = [makeScout(S, FM.natOf(S, S.user), 2)]; refreshPool(S); }; // you leave your scouts behind when you change clubs
FM.scoutCost = S => r2(S.scouts.reduce((s, x) => s + x.wage, 0));
FM.hireScout = function (S, id) {
  const T = S.teams[S.user], x = S.scoutPool.find(s => s.id === id); if (!x) return NO('That scout has taken another job.');
  if (S.scouts.length >= FM.SCOUT_MAX) return NO('You can employ ' + FM.SCOUT_MAX + ' scouts at most.');
  if (T.cash < x.fee) return NO('You need ' + FM.fmtM(x.fee) + ' for that.');
  T.cash = r2(T.cash - x.fee); FM.internal.ledger(S, 'Scout: ' + x.name, -x.fee); S.scoutPool = S.scoutPool.filter(s => s !== x); S.scouts.push(x); FM.save(); return YES(x.name + ' joins your staff.');
};
FM.fireScout = function (S, id) { if (S.scouts.length <= 1) return NO('Keep at least one scout.'); S.scouts = S.scouts.filter(s => s.id !== id); FM.save(); return YES('He leaves your staff.'); };
// job: { t: 'nat', nat } | { t: 'find', nat (-1 anywhere), pos, age } | { t: 'player', pid } | { t: 'opp' } | null
FM.setJob = function (S, id, job) {
  const x = S.scouts.find(s => s.id === id); if (!x) return NO('No such scout.');
  if (job && job.t === 'player') { const p = S.players[job.pid]; if (!p) return NO('Player not found.'); for (const o of S.scouts) if (o.job && o.job.t === 'player' && o.job.pid === job.pid) return NO(o.name + ' is already watching him.'); }
  x.job = job ? Object.assign({ since: S.round, n: 0 }, job) : null; x.found = []; FM.save(); return YES(job ? x.name + ' is on his way.' : x.name + ' is waiting for a job.');
};
FM.jobText = function (S, j) {
  if (!j) return 'No assignment'; if (j.t === 'opp') return 'Watching your next opponent';
  if (j.t === 'player') return 'Watching ' + (S.players[j.pid] ? S.players[j.pid].name : 'a player');
  const where = j.nat >= 0 ? FM.NATIONS[j.nat].name : 'all four countries';
  return j.t === 'nat' ? 'Exploring ' + where : `Looking for ${j.pos || 'players'}${j.age ? ' up to ' + j.age : ''} in ${where}`;
};
FM.toggleShort = function (S, pid) { if (S.short.includes(pid)) S.short = S.short.filter(i => i !== pid); else { if (S.short.length >= 40) return NO('Your shortlist is full.'); S.short.push(pid); } FM.save(); return YES(S.short.includes(pid) ? 'Added to your shortlist.' : 'Removed from your shortlist.'); };

// 1 to 5: how much a player would help you, going only by what is known about him
FM.advice = function (S, p) {
  const v = FM.view(S, p); if (!v.mid) return 0;
  const me = FM.squadOf(S, S.teams[S.user]).filter(x => x.pos === p.pos || (x.alt || []).includes(p.pos)).map(x => x.ovr).sort((a, b) => b - a), need = { CB: 2, CM: 2, ST: 2 }[p.pos] || 1;
  const now = v.mid - (me[need - 1] || 45), later = p.age <= 23 ? v.midP - (me[need - 1] || 45) - 4 : -20;
  return clamp(Math.round(3 + Math.max(now, later) / 3.5), 1, 5);
};
function report(S, x, title, pids, text) {
  S.reps.unshift({ id: S.nextRep++, r: S.round, season: S.season, by: x.name, title, pids: pids || [], text: text || '', isNew: true }); if (S.reps.length > 25) S.reps.length = 25;
}
FM.playerNote = function (S, p) { // strengths and weaknesses in words
  const keys = p.pos === 'GK' ? ['gk', 'phy', 'pas'] : FM.ATTRS, w = FM.OVR_W[p.pos], N = { gk: 'goalkeeping', pac: 'pace', sho: 'finishing', pas: 'passing', dri: 'dribbling', def: 'defending', phy: 'strength' };
  const s = keys.slice().sort((a, b) => p[b] - p[a]), weak = keys.filter(k => w[k] >= 0.1).sort((a, b) => p[a] - p[b])[0];
  return `Best at ${N[s[0]]}${p.pos === 'GK' ? '' : ' and ' + N[s[1]]}${weak && weak !== s[0] && weak !== s[1] && p[weak] < p.ovr - 4 ? ', ' + N[weak] + ' could be better' : ''}.`;
};
function opponent(S, x) {
  const nf = S.round + 1 < S.fixtures.length && S.fixtures[S.round + 1].find(m => m.h === S.user || m.a === S.user); if (!nf) return;
  const T = S.teams[nf.h === S.user ? nf.a : nf.h], P = FM.squadOf(S, T); for (const p of P) FM.learnAbout(S, p, 8 + x.judge * 3, 4 + x.pot * 2, 60 + x.judge * 7, 50 + x.pot * 6);
  const xi = FM.autoPick(S, T, T.formation).ids.map((id, i) => [S.players[id], FM.FORMATIONS[T.formation][i][0]]).filter(a => a[0]), av = g => { const a = xi.filter(([, r]) => g.includes(r)).map(([p, r]) => FM.slotScore(p, r)); return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0; };
  const parts = [['defence', av(['GK', 'CB', 'LB', 'RB'])], ['midfield', av(['DM', 'CM', 'AM'])], ['attack', av(['LW', 'RW', 'ST'])]].sort((a, b) => b[1] - a[1]), out = P.filter(p => !FM.avail(p));
  const sides = [['left', xi.find(a => a[1] === 'LB')], ['right', xi.find(a => a[1] === 'RB')]].filter(a => a[1]).sort((a, b) => FM.slotScore(...a[1]) - FM.slotScore(...b[1]))[0], st = T.style;
  report(S, x, 'Next opponent: ' + T.name, xi.map(a => a[0]).sort((a, b) => b.form * 3 + b.ovr - a.form * 3 - a.ovr).slice(0, 3).map(p => p.id),
    `They usually line up ${T.formation}, ${st.press === 2 ? 'press high' : st.press === 0 ? 'sit back' : 'press in midfield'}${st.tempo > 0 ? ' and play fast' : st.tempo < 0 ? ' and slow the game down' : ''}. Their ${parts[0][0]} is the strongest part of the team, their ${parts[2][0]} the weakest.${sides ? ` The ${sides[0]} side of their defence is the one to attack.` : ''}${out.length ? ` Missing: ${out.map(p => p.name).join(', ')}.` : ' Everybody is available.'}`);
}
// Every league matchday
FM.scoutWeek = function (S, played) {
  // you see what you play against
  for (const x of played || []) for (const l of x.res.players) { const p = S.players[l.id]; if (p && p.tid !== S.user && l.mins >= 30) FM.learnAbout(S, p, 10, 4, 80, 50); }
  if (S.round % 8 === 7) refreshPool(S);
  const all = Object.values(S.players);
  let n = 0;
  for (const x of S.scouts) {
    const j = x.job; if (!j) continue; j.n++; const before = S.reps.length ? S.reps[0].id : 0;
    const cap = 60 + x.judge * 7, pcap = 50 + x.pot * 8, home = j.nat === x.nat ? 1.35 : 1, up = (10 + x.judge * 4) * home, pup = (7 + x.pot * 4) * home;
    if (j.t === 'opp') opponent(S, x);
    else if (j.t === 'player') {
      const p = S.players[j.pid]; if (!p || p.tid === S.user || p.tid < -1) { x.job = null; continue; }
      FM.learnAbout(S, p, up * 1.5, pup * 1.5, cap, pcap); const k = FM.knows(S, p);
      if (j.n >= 4 || k[0] >= cap && (k[1] >= pcap || p.age >= 24)) { report(S, x, 'Report on ' + p.name, [p.id], FM.playerNote(S, p) + ' ' + FM.PERSONA_NOTE[FM.persona(p)]); x.job = null; }
    } else {
      const pool = all.filter(p => (p.tid >= 0 && p.tid !== S.user || p.tid === -1) && (j.nat < 0 || (p.tid >= 0 ? FM.natOf(S, p.tid) : p.nat) === j.nat) && (!j.pos || p.pos === j.pos) && (!j.age || p.age <= j.age));
      if (!pool.length) { report(S, x, 'Nothing found', [], 'Nobody there fits what you are looking for.'); x.job = null; continue; }
      if (j.t === 'nat') {
        for (let i = 0; i < 9 + x.judge * 2; i++) FM.learnAbout(S, pick(pool), up, pup, cap, pcap);
        if (j.n % 3 === 0) { // the best he has come across and not told you about yet
          const top = pool.filter(p => FM.knows(S, p)[0] >= 40 && !x.found.includes(p.id) && FM.wouldJoin(S, p, S.teams[S.user])).map(p => [p, FM.advice(S, p) * 10 + FM.view(S, p).midP * 0.2]).sort((a, b) => b[1] - a[1]).slice(0, 4).map(a => a[0].id);
          if (top.length) { x.found = x.found.concat(top).slice(-60); report(S, x, 'News from ' + (j.nat < 0 ? 'abroad' : FM.NATIONS[j.nat].name), top, 'The most interesting players of the last three weeks.'); }
        }
      } else {
        if (j.n === 1) { const young = j.age && j.age <= 23; x.found = pool.map(p => [p, (young ? p.pot * 0.7 + p.ovr * 0.3 : p.ovr) + randn() * (9 - 1.4 * (young ? x.pot : x.judge))]).filter(a => S.teams[S.user].cash * 1.6 + 1 >= FM.askPrice(S, a[0]) && FM.wouldJoin(S, a[0], S.teams[S.user])).sort((a, b) => b[1] - a[1]).slice(0, 5).map(a => a[0].id); }
        for (const id of x.found) if (S.players[id]) FM.learnAbout(S, S.players[id], up * 1.2, pup * 1.2, cap, pcap);
        if (j.n >= 3) { const f = x.found.filter(id => S.players[id] && S.players[id].tid !== S.user); report(S, x, FM.jobText(S, j).replace('Looking for', 'Found:'), f, f.length ? 'These are the ones I would look at first.' : 'Nobody you could pay for would come to a club like yours.'); x.job = null; x.found = []; }
      }
    }
    if (S.reps.length && S.reps[0].id !== before) n++;
  }
  if (n) FM.addNews(S, n > 1 ? `${n} new scout reports are waiting for you.` : `New scout report: ${S.reps[0].title}.`, 'info');
  for (const id in S.know) if (!S.players[id]) delete S.know[id];
  S.short = S.short.filter(id => S.players[id] && S.players[id].tid !== S.user);
};
// Knowledge fades over the summer
FM.scoutSummer = function (S) { for (const id in S.know) { const k = S.know[id]; if (!S.players[id]) delete S.know[id]; else S.know[id] = [Math.round(k[0] * 0.8), Math.round(k[1] * 0.8)]; } S.short = S.short.filter(id => S.players[id]); refreshPool(S); };
})(typeof globalThis !== 'undefined' ? globalThis : window);
