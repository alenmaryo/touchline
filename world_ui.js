// Screens for a career with a world: leagues of other countries, cups, youth team, scouts and shortlist.
(function (G) {
'use strict';
const FM = G.FM, UI = FM.UI, A = FM.actions, H = FM.h, esc = FM.esc, fmtM = FM.fmtM;
const chip = (on, a, x, l, dis) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" ${x} ${dis ? 'disabled' : ''}>${l}</button>`;
const head = (t, sub) => `<div class="hd"><div class="sp"><h2>${t}</h2>${sub ? `<div class="mute" style="font-size:14px">${sub}</div>` : ''}</div><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>`;
const done = r => { FM.toast(r.msg); FM.render(true); }, ask = FM.ask, closing = r => { if (r.ok) UI.sheet = null; done(r); };
FM.natsIn = S => S.leagues ? [...new Set(S.leagues.map(l => l.nat))] : [];
const stars = (n, of) => `<span class="stars" aria-label="${n} of ${of || 5}">${'★'.repeat(n)}<i>${'★'.repeat((of || 5) - n)}</i></span>`;
const ago = (S, r) => r.season !== S.season ? 'last season' : 'MD' + (r.r + 1);

// ---------- youth ----------
FM.squadTabs = (S, T) => `<div class="seg"><button class="${UI.sq.youth ? '' : 'on'}" data-a="sqteam" data-v="">First team</button><button class="${UI.sq.youth ? 'on' : ''}" data-a="sqteam" data-v="1">Youth team${T.youth && T.youth.length ? ' (' + T.youth.length + ')' : ''}</button></div>`;
A.sqteam = d => { UI.sq.youth = !!d.v; FM.render(); };
FM.youthHTML = function (S, T) {
  const ps = (T.youth || []).map(id => S.players[id]).sort((a, b) => FM.view(S, b).midP - FM.view(S, a).midP), left = FM.INTAKE - S.round;
  return `<div class="sec"><h2>Squad</h2><span class="micro">${ps.length}/${FM.YOUTH_MAX} youngsters</span></div>${FM.squadTabs(S, T)}
   ${ps.length ? `<div class="card flush plist">${ps.map(p => `<button class="pl" data-a="player" data-id="${p.id}"><span class="n">${p.age}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${H.posChip(p.pos)}<span>${FM.persona(p)}</span></div></div><div class="rt"><span class="micro">POT ${H.potOf(p)}</span>${H.ovr(p.ovr)}</div></button>`).join('')}</div>` : '<div class="card mute">Nobody here yet.</div>'}
   <div class="mute" style="font-size:13px">${left > 0 ? `This year's intake arrives after matchday ${FM.INTAKE}.` : `The next intake arrives after matchday ${FM.INTAKE} of next season.`} A better academy brings more and better youngsters. They develop here until you move them up, and leave when they turn 20.</div>`;
};
A.youthUp = d => ask('promoteYouth', [+d.id], closing);
let sure = 0;
A.youthOut = d => { if (sure !== +d.id) { sure = +d.id; FM.toast('Tap again to release him for good.'); return; } sure = 0; ask('releaseYouth', [+d.id], closing); };

// ---------- leagues ----------
FM.leaguePick = (S, lg) => `${FM.natsIn(S).length > 1 ? `<div class="chips">${FM.NATIONS.map((n, i) => chip(S.leagues[lg].nat === i, 'lgpick', `data-v="${i * 2 + lg % 2}"`, n.name)).join('')}</div>` : ''}<div class="seg">${[0, 1].map(t => `<button class="${lg % 2 === t ? 'on' : ''}" data-a="lgpick" data-v="${lg - lg % 2 + t}">${S.leagues[lg - lg % 2 + t].name}</button>`).join('')}</div>`;
A.lgpick = d => { UI.lgId = +d.v; FM.render(true); };
FM.titleList = won => { const c = new Map(); for (const w of won) c.set(w.name, (c.get(w.name) || []).concat(w.season)); return [...c].map(([n, s]) => `<b class="acc">${esc(n)}</b> <span class="mute">${s.length > 4 ? s.length + '×' : 'season ' + s.join(', ')}</span>`).join(' · '); };
FM.winnersHTML = (S, sm) => `<section><div class="sec"><h2>Around the world</h2></div><div class="card flush" style="margin-top:8px">${sm.won.map(([n, id], i) => id == null ? '' : `<div class="row" style="padding:9px 14px;${i ? 'border-top:1px solid var(--line)' : ''}"><span class="sp mute" style="font-size:13.5px">${esc(n)}</span>${H.dot(S.teams[id].c1)}<b>${esc(S.teams[id].name)}</b></div>`).join('')}</div></section>`;

// ---------- cups ----------
FM.cupsHTML = function (S) {
  const c = S.cups.find(x => x.id === UI.cup) || S.cups.find(x => x.nat === FM.natOf(S, S.user)), next = c.w == null ? c.at[c.rounds.length - 1] : null;
  const line = (m, k, i) => { const w = FM.winnerOf(m), nm = (id, r) => `<span style="${r ? 'text-align:right;' : ''}font-weight:${w === id ? 800 : 500};${m.done && w !== id ? 'color:var(--mute)' : ''}">${esc(S.teams[id].name)}</span>`;
    return `<button class="pl" style="grid-template-columns:1fr auto 1fr;${m.h === S.user || m.a === S.user ? 'background:rgba(255,194,51,.09)' : ''}" data-a="cuptie" data-c="${c.id}" data-k="${k}" data-i="${i}">${nm(m.h, 1)}<b class="num" style="font-family:var(--disp);font-size:20px;min-width:64px;text-align:center">${m.done ? `${m.hg} - ${m.ag}${m.pen ? `<small class="pen">${m.pen[0]}-${m.pen[1]} pens</small>` : ''}` : '<span class="mute">v</span>'}</b>${nm(m.a)}</button>`; };
  return `<div class="sec"><h2>League</h2><span class="micro">Season ${S.season}</span></div><div class="seg">${FM.leagueTabs(S).map(([k, l]) => `<button class="${UI.lg === k ? 'on' : ''}" data-a="lgtab" data-v="${k}">${l}</button>`).join('')}</div>
   ${S.cups.length < 2 ? '' : `<div class="chips">${S.cups.map(x => chip(x === c, 'cuppick', `data-v="${x.id}"`, x.kind === 'con' ? 'Continental' : FM.NATIONS[x.nat].name)).join('')}</div>`}
   ${c.w != null ? `<section class="card" style="text-align:center"><div class="micro">${esc(c.name)} winners</div><div style="display:flex;justify-content:center;margin:8px 0">${H.kit(S.teams[c.w].c1)}</div><div style="font-family:var(--disp);font-weight:900;font-size:30px;line-height:1;text-transform:uppercase">${esc(S.teams[c.w].name)}</div></section>` : `<div class="mute" style="font-size:13px">${esc(c.name)}: the ${FM.cupRound(c, c.rounds.length - 1).toLowerCase()} is played after matchday ${next}.${c.kind === 'con' ? ' The first two of every first division qualify.' : c.rounds.length === 1 ? ' The eight biggest clubs join in the round of 16.' : ''}</div>`}
   ${c.rounds.map((ms, k) => [ms, k]).reverse().map(([ms, k]) => `<section><div class="sec"><h2>${FM.cupRound(c, k)}</h2></div><div class="card flush" style="margin-top:8px">${ms.map((m, i) => line(m, k, i)).join('')}</div></section>`).join('')}`;
};
A.cuppick = d => { UI.cup = d.v; FM.render(true); };
A.cuptie = d => FM.openSheet({ type: 'cuptie', c: d.c, k: +d.k, i: +d.i });
FM.sheets.cuptie = function (s) {
  const S = FM.S, c = S.cups.find(x => x.id === s.c), m = c.rounds[s.k][s.i], a = S.teams[m.h], b = S.teams[m.a], key = FM.reportKey(S, c.at[s.k], m);
  const line = x => `<div>${esc(H.surname(S.players[x.pid] ? S.players[x.pid].name : '?'))} <span class="mute">${esc(x.min)}'</span></div>`, side = (T, r) => `<button class="tn linkbtn" data-a="clubview" data-t="${T.id}">${H.kit(T.c1)}${esc(T.short)}</button>`;
  return head(esc(c.name), FM.cupRound(c, s.k)) + `<div class="hero-score">${side(a)}<div class="s">${m.done ? `${m.hg}-${m.ag}${m.pen ? `<small class="pen">${m.pen[0]}-${m.pen[1]} pens</small>` : ''}` : 'v'}</div>${side(b)}</div>
   <div class="scorers"><div>${m.sc.filter(x => x.side === 0).map(line).join('') || '&nbsp;'}</div><div>${m.sc.filter(x => x.side === 1).map(line).join('') || '&nbsp;'}</div></div>
   ${S.reports[key] ? `<button class="btn block" style="margin-top:14px" data-a="cupreport" data-k="${key}">Full match report</button>` : ''}`;
};
A.cupreport = d => FM.openSheet({ type: 'report', key: d.k });

// ---------- scouting ----------
const prow = (S, p) => { const T = p.tid >= 0 ? S.teams[p.tid] : null, adv = FM.advice(S, p); return `<button class="pl wd" data-a="player" data-id="${p.id}"><span class="n">${H.rate(p)}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${H.posChip(p.pos)}<span>${p.age}y</span><span>POT ${H.potOf(p)}</span><span>${T ? esc(T.short) : 'FREE'}</span></div></div><div class="rt">${adv ? stars(adv) : ''}</div></button>`; };
FM.scoutsHTML = function (S) {
  const x = s => `Knows ${esc(FM.NATIONS[s.nat].name)}<br><span class="nw">Ability ${stars(s.judge)}</span> <span class="nw">Potential ${stars(s.pot)}</span>`;
  return `<div class="sec"><h2>Your scouts</h2><span class="micro">${S.scouts.length}/${FM.SCOUT_MAX} · ${fmtM(FM.scoutCost(S))}/match</span></div>
   ${S.scouts.map(s => `<div class="card scout"><div class="row"><div class="sp"><b>${esc(s.name)}</b><div class="mute">${x(s)}</div></div><button class="btn sm ${s.job ? '' : 'pri'}" data-a="scoutjob" data-id="${s.id}">${s.job ? 'Change' : 'Send out'}</button></div><div class="${s.job ? '' : 'acc'}" style="font-size:13.5px">${esc(FM.jobText(S, s.job))}</div></div>`).join('')}
   <div class="sec"><h2>Reports</h2></div>
   ${S.reps.length ? S.reps.slice(0, UI.reps || 6).map(r => `<div class="card scout"><div class="row"><b class="sp">${esc(r.title)}</b><span class="micro">${ago(S, r)}</span></div><div class="mute">${esc(r.text)} <span style="white-space:nowrap">${esc(r.by)}</span></div>${r.pids.some(id => S.players[id]) ? `<div class="card flush plist">${r.pids.map(id => S.players[id]).filter(Boolean).map(p => prow(S, p)).join('')}</div>` : ''}</div>`).join('') + (S.reps.length > (UI.reps || 6) ? '<button class="btn block" data-a="repmore">Older reports</button>' : '') : '<div class="card mute">No reports yet. Send a scout out and play on: he reports after a few matchdays.</div>'}
   <div class="mute" style="font-size:12.5px">Stars next to a player say how much he would help you, as far as your scouts can tell.</div>
   <div class="sec"><h2>Scouts for hire</h2></div>
   <div class="card flush">${S.scoutPool.map((s, i) => `<div class="row" style="padding:10px 14px;${i ? 'border-top:1px solid var(--line)' : ''}"><div class="sp"><b>${esc(s.name)}</b><div class="mute" style="font-size:12.5px">${x(s)}<br>${fmtM(s.wage)}/match</div></div><button class="btn sm" data-a="scouthire" data-id="${s.id}" ${S.scouts.length >= FM.SCOUT_MAX ? 'disabled' : ''}>Hire · ${fmtM(s.fee)}</button></div>`).join('') || '<div class="mute" style="padding:14px">Nobody is looking for a job right now.</div>'}</div>`;
};
A.repmore = () => { UI.reps = 25; FM.render(true); };
A.scouthire = d => ask('hireScout', [+d.id], done);
A.scoutfire = d => ask('fireScout', [+d.id], closing);
A.scoutjob = d => { const j = FM.S.scouts.find(s => s.id === +d.id).job || {}; UI.job = { t: j.t && j.t !== 'player' ? j.t : 'find', nat: j.nat != null ? j.nat : -1, pos: j.pos || '', age: j.age || 0 }; FM.openSheet({ type: 'scoutjob', id: +d.id }); };
FM.sheets.scoutjob = function (s) {
  const S = FM.S, x = S.scouts.find(y => y.id === s.id), j = UI.job; if (!x) return '';
  const set = (k, v, l) => chip(j[k] === v, 'jobset', `data-k="${k}" data-v="${v}"`, l), nats = FM.natsIn(S).map(i => set('nat', i, FM.NATIONS[i].name + (i === x.nat ? ' ★' : ''))).join('');
  const note = { find: 'Three matchdays, then a list of up to five players who would come and whom you could pay for.', nat: 'He gets to know the players there week by week and tells you about the best every three matchdays, until you call him back.', opp: 'Before every match: how they play, their key men and where they are weak.' }[j.t];
  return head(esc(x.name), 'Knows ' + esc(FM.NATIONS[x.nat].name)) + `<div class="person"><div class="micro">Assignment</div><div class="chips">${set('t', 'find', 'Find a player')}${set('t', 'nat', 'Explore a country')}${set('t', 'opp', 'Watch opponents')}</div><div class="mute">${note}</div>
   ${j.t !== 'opp' ? `<div class="micro">Where</div><div class="chips">${j.t === 'find' ? set('nat', -1, 'Everywhere') : ''}${nats}</div>` : ''}
   ${j.t === 'find' ? `<div class="micro">Position</div><div class="chips">${set('pos', '', 'Any')}${FM.POS_ORDER.map(p => set('pos', p, p)).join('')}</div><div class="micro">Age</div><div class="chips">${[[0, 'Any'], [19, 'Up to 19'], [21, 'Up to 21'], [23, 'Up to 23'], [27, 'Up to 27']].map(([v, l]) => set('age', v, l)).join('')}</div>` : ''}</div>
   <div class="row" style="margin-top:14px"><button class="btn pri sp" data-a="jobgo" data-id="${x.id}" ${j.t === 'nat' && j.nat < 0 ? 'disabled' : ''}>Send him</button>${x.job ? `<button class="btn" data-a="jobstop" data-id="${x.id}">Call back</button>` : ''}${S.scouts.length > 1 ? `<button class="btn bad" data-a="scoutfire" data-id="${x.id}">Dismiss</button>` : ''}</div>
   <div class="mute" style="font-size:13px;margin-top:10px">To have one player watched, open him and choose a scout there.</div>`;
};
A.jobset = d => { UI.job[d.k] = d.k === 'nat' || d.k === 'age' ? +d.v : d.v; FM.renderSheet(); };
A.jobgo = d => { const j = UI.job, job = j.t === 'opp' ? { t: 'opp' } : j.t === 'nat' ? { t: 'nat', nat: j.nat } : { t: 'find', nat: j.nat, pos: j.pos || null, age: j.age || null }; ask('setJob', [+d.id, job], closing); };
A.jobstop = d => ask('setJob', [+d.id, null], closing);
// on another club's player
FM.scoutCard = function (S, p) {
  const on = S.scouts.find(s => s.job && s.job.t === 'player' && s.job.pid === p.id), short = S.short.includes(p.id), v = FM.view(S, p), adv = FM.advice(S, p);
  return `<div class="card person"><div class="row"><div class="sp"><div class="micro">Scouting</div>${adv ? `${stars(adv)} <span class="mute">for your team</span>` : '<span class="mute">Unknown quality</span>'}</div><button class="chip ${short ? 'on' : ''}" data-a="shortlist" data-id="${p.id}">${short ? 'On your shortlist' : 'Add to shortlist'}</button></div>
   ${v.k >= 60 && S.fog ? `<div class="mute">${esc(FM.playerNote(S, p))}</div>` : ''}
   ${v.k >= 40 && !FM.wouldJoin(S, p, S.teams[S.user]) ? '<div class="bad" style="font-size:13px">He is not interested in a club of your size.</div>' : ''}
   ${on ? `<div>${esc(on.name)} is watching him.</div>` : S.fog && v.k < 95 ? `<div class="micro">Have him watched by</div><div class="chips">${S.scouts.map(s => chip(0, 'watch', `data-id="${p.id}" data-s="${s.id}"`, esc(H.surname(s.name)) + (s.job ? ' (busy)' : ''))).join('')}</div>` : ''}</div>`;
};
A.watch = d => ask('setJob', [+d.s, { t: 'player', pid: +d.id }], done);
A.shortlist = d => ask('toggleShort', [+d.id], done);
A.fog = d => { FM.S.fog = !!d.v; FM.save(); FM.render(true); };
FM.shortHTML = S => { const ps = S.short.map(id => S.players[id]).filter(p => p && p.tid !== S.user); return ps.length ? `<div class="card flush plist">${ps.map(p => prow(S, p)).join('')}</div><div class="mute" style="font-size:13px">You get news when one of them changes clubs.</div>` : '<div class="card mute">Empty. Open a player and add him to your shortlist to keep an eye on him.</div>'; };
})(typeof globalThis !== 'undefined' ? globalThis : window);
