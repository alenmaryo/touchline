// Screens for contracts, negotiations, loans, staff, facilities, the board's plan and the club's history (see deals.js and club.js).
(function (G) {
'use strict';
const FM = G.FM, UI = FM.UI, A = FM.actions, H = FM.h, esc = FM.esc, fmtM = FM.fmtM, D = document, ask = FM.ask;
const chip = (on, a, x, l, dis) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" ${x} ${dis ? 'disabled' : ''}>${l}</button>`;
const head = (t, sub) => `<div class="hd"><div class="sp"><h2>${t}</h2>${sub ? `<div class="mute" style="font-size:14px">${sub}</div>` : ''}</div><button class="x" data-a="closeSheet" aria-label="Close">×</button></div>`;
const stars = n => `<span class="stars" aria-label="${n} of 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
const told = r => { FM.toast(r.msg); FM.render(true); };
const shutIf = then => r => { if (r.ok) UI.sheet = null; then(r); };
const line = (l, v, c) => `<div class="kv"><span>${l}</span><b class="num ${c || ''}">${v}</b></div>`;
const sec = (t, sub) => `<div class="sec"><h2>${t}</h2>${sub ? `<span class="micro">${sub}</span>` : ''}</div>`;

// ---------- transfer window ----------
FM.windowLine = S => { if (!S.deep) return ''; const w = FM.windowOf(S); return `<div class="wnd ${w.open ? 'open' : ''}">${w.open ? `<b>${w.name} window open</b> · ${w.left === 1 ? 'closes with the next matchday' : w.left + ' matchdays left'}` : `<b>Window closed</b>${w.next ? ` · opens before matchday ${w.next}` : ' until next season'} · free agents and renewals only`}</div>`; };

// ---------- an offer to a club ----------
const swaps = S => FM.squadOf(S, S.teams[S.user]).filter(p => !p.loan && p.pre == null).sort((a, b) => b.ovr - a.ovr);
A.offerDeep = d => { const S = FM.S, p = S.players[+d.id]; UI.off = { mode: d.m || 'buy', fee: FM.view(S, p).ovr ? FM.askPrice(S, p) : r2(FM.askPrice(S, p)), sell: 0, swap: null, pick: false, share: 100, opt: 0, msg: '' }; FM.openSheet({ type: 'offer', id: p.id }); };
const readOff = () => { const o = UI.off; for (const k of ['fee', 'opt']) { const el = D.getElementById('of-' + k); if (el) { const v = parseFloat(el.value); o[k] = v >= 0 ? r2(v) : 0; } } };
A.offset = d => { readOff(); const o = UI.off, v = d.v; if (d.k === 'mode') o.mode = v; else if (d.k === 'swap') { o.swap = v === '' ? null : +v; o.pick = false; } else if (d.k === 'pick') o.pick = !o.pick; else o[d.k] = +v; o.msg = ''; FM.renderSheet(); };
FM.offerSheet = function (S, p) {
  const o = UI.off, T = S.teams[S.user], from = S.teams[p.tid], price = FM.askPrice(S, p), sw = o.swap != null && S.players[o.swap], human = FM.isHuman(S, from.id), set = (k, v, l, on) => chip(on, 'offset', `data-k="${k}" data-v="${v}"`, l);
  const fm = FM.formMul(p), why = [fm >= 1.04 ? 'good form' : fm <= 0.96 ? 'poor form' : '', FM.contractLeft(S, p) <= 0 ? 'his contract is about to end' : FM.contractLeft(S, p) === 1 ? 'short contract' : ''].filter(Boolean).join(', ');
  const money = (k, v) => `<div class="row"><input id="of-${k}" class="input" type="number" inputmode="decimal" step="0.05" min="0" value="${v}" aria-label="Millions of euros"><span class="mute">€M</span></div>`;
  return head('Offer', `${esc(p.name)} · ${esc(from.name)}${human ? ' (manager)' : ''}`) + `<div class="row" style="margin-bottom:10px">${H.posChip(p.pos)}<span class="sp mute">${p.age} years · contract ${FM.contractText(S, p)}</span>${H.rate(p)}</div>
   <div class="seg">${[['buy', 'Buy'], ['loan', 'Loan']].map(([k, l]) => `<button class="${o.mode === k ? 'on' : ''}" data-a="offset" data-k="mode" data-v="${k}">${l}</button>`).join('')}</div>
   <div class="form">${o.mode === 'buy' ? `<div class="micro">Fee · they ask for about ${fmtM(price)}${why ? ` (${why})` : ''} · you have ${fmtM(T.cash)}</div>${money('fee', o.fee)}
     <div class="chips">${[[0.9, '90%'], [1, 'Asking price'], [1.1, '110%']].map(([m, l]) => set('fee', Math.round(price * m * 20) / 20, l)).join('')}</div>
     <div class="micro">Share of his next sale for them</div><div class="chips">${[0, 10, 20, 30].map(v => set('sell', v, v ? v + '%' : 'None', o.sell === v)).join('')}</div>
     <div class="micro">Player in exchange</div><div class="chips">${sw ? `${set('swap', '', `${esc(sw.name)} ${sw.ovr} ✕`, 1)}` : set('pick', 1, o.pick ? 'Close list' : 'Add a player')}</div>
     ${o.pick ? `<div class="card flush plist" style="max-height:230px;overflow:auto">${swaps(S).map(x => `<button class="pl" data-a="offset" data-k="swap" data-v="${x.id}"><span class="n">${x.num}</span><div><div class="nm">${esc(x.name)}</div><div class="sl">${H.posChip(x.pos)}<span>${x.age}y</span><span>Value ${fmtM(x.value)}</span></div></div><div class="rt">${H.ovr(x.ovr)}</div></button>`).join('')}</div>` : ''}
     <div class="mute">A clause or a player lowers the fee they want. If they agree, you still have to agree terms with him.</div>`
    : `<div class="micro">Share of his wages you pay (${FM.view(S, p).ovr ? fmtM(p.wage) : '?'} per match)</div><div class="chips">${[40, 60, 80, 100].map(v => set('share', v, v + '%', o.share === v)).join('')}</div>
     <div class="micro">Option to buy at a fixed price (0: none)</div>${money('opt', o.opt)}
     <div class="mute">Until the end of the season. Clubs loan out players they do not need, young ones only where they get to play.</div>`}</div>
   <div class="offmsg bad">${esc(o.msg)}</div><button class="btn pri block" data-a="sendOffer" data-id="${p.id}">Send offer</button>`;
};
A.sendOffer = d => {
  readOff(); const o = UI.off, id = +d.id; o.msg = FM.mp ? 'Sending...' : ''; if (o.msg) FM.renderSheet();
  ask('bid', [id, o.mode === 'loan' ? { loan: { share: o.share, opt: o.opt } } : { fee: o.fee, sell: o.sell, swap: o.swap }], r => {
    const here = UI.sheet && UI.sheet.type === 'offer' && UI.sheet.id === id;
    if (r.ok) { FM.toast(r.msg); if (r.deal) return openDeal(r.deal); if (here) UI.sheet = null; return FM.render(true); }
    if (!here) return FM.toast(r.msg); o.msg = r.msg; if (r.counter != null) o.fee = r.counter; if (r.share) o.share = r.share; if (r.opt) o.opt = r.opt; FM.renderSheet();
  });
};

// ---------- terms with the player ----------
function openDeal(id) {
  const S = FM.S, d = (S.deals || []).find(x => x.id === id); if (!d) { if (FM.mp) setTimeout(() => { if ((FM.S.deals || []).some(x => x.id === id)) openDeal(id); }, 400); return; }
  const a = d.last || d.ask; UI.terms = { id, wage: a.wage, years: a.years, bonus: a.bonus, role: a.role, rc: d.last && d.last.rc || 0, msg: d.note || '' }; FM.openSheet({ type: 'deal', id });
}
A.openDeal = d => openDeal(+d.id);
A.talkTerms = d => ask('approach', [+d.id], r => { if (r.ok) openDeal(r.deal); else FM.toast(r.msg); });
A.term = d => { const t = UI.terms, a = FM.S.deals.find(x => x.id === t.id); if (!a) return; const k = d.k, v = +d.v; if (k === 'wage') t.wage = r3(Math.max(0.005, t.wage + v * Math.max(0.001, r3(a.ask.wage * 0.02)))); else if (k === 'bonus') t.bonus = r2(Math.max(0, t.bonus + v * Math.max(0.05, r2(Math.round(Math.max(a.ask.bonus, a.ask.wage * 8) * 2) / 20)))); else t[k] = v; FM.renderSheet(); };
FM.sheets.deal = function (s) {
  const S = FM.S, d = (S.deals || []).find(x => x.id === s.id), t = UI.terms; if (!d) return head('Talks') + `<div class="card mute">These talks are over.</div>`;
  const p = S.players[d.pid], T = S.teams[S.user], a = d.ask, bill = FM.wageBill(S, T) + t.wage - (d.kind === 'renew' ? p.wage : 0), cap = FM.wageBudget(S, T);
  const step = (k, v, n) => `<div class="stepper"><button class="btn sm" data-a="term" data-k="${k}" data-v="${-n}" aria-label="Much less">−−</button><button class="btn sm" data-a="term" data-k="${k}" data-v="-1" aria-label="Less">−</button><b class="num">${v}</b><button class="btn sm" data-a="term" data-k="${k}" data-v="1" aria-label="More">+</button><button class="btn sm" data-a="term" data-k="${k}" data-v="${n}" aria-label="Much more">++</button></div>`;
  return head({ renew: 'New contract', free: 'Free agent', pre: 'Free transfer next season', buy: 'Agree terms' }[d.kind], `${esc(p.name)} · ${p.pos} · ${p.age} years · ${FM.persona(p)}`) + `<div class="card person"><div class="micro">He asks for</div><div><b>${fmtM(a.wage)}</b> per match · <b>${a.years}</b> year${a.years > 1 ? 's' : ''} · <b>${FM.roleName(p, a.role)}</b>${a.bonus ? ` · signing bonus <b>${fmtM(a.bonus)}</b>` : ''}</div>${d.fee ? `<div class="mute">Agreed fee: ${fmtM(d.fee)}${d.sell ? `, ${d.sell}% of his next sale` : ''}</div>` : ''}<div class="row"><span class="micro">Patience</span><span class="stars">${'●'.repeat(Math.max(0, d.pat))}<i>${'●'.repeat(Math.max(0, 5 - d.pat))}</i></span><span class="sp"></span>${d.kind === 'renew' ? `<span class="mute">now ${fmtM(p.wage)}, ${FM.contractText(S, p)}</span>` : ''}</div></div>
   <div class="form"><div class="micro">Wage per match</div>${step('wage', fmtM(t.wage), 5)}<div class="micro">Length</div><div class="chips">${[1, 2, 3, 4, 5].map(v => chip(t.years === v, 'term', `data-k="years" data-v="${v}"`, v + (v > 1 ? ' years' : ' year'))).join('')}</div>
   <div class="micro">Role you promise</div><div class="chips">${[0, 1, 2, 3].map(v => chip(t.role === v, 'term', `data-k="role" data-v="${v}"`, FM.roleName(p, v))).join('')}</div><div class="mute">He will expect about ${Math.round(FM.ROLE_SHARE[t.role] * 100)}% of the minutes.</div>
   <div class="micro">Signing bonus</div>${step('bonus', fmtM(t.bonus), 5)}
   <div class="micro">Release clause</div><div class="chips">${[[0, 'None'], [1.5, ''], [2.5, ''], [4, '']].map(([m, l]) => { const v = m ? Math.round(p.value * m * 20) / 20 : 0; return chip(t.rc === v, 'term', `data-k="rc" data-v="${v}"`, l || fmtM(v)); }).join('')}</div><div class="mute">A low clause makes him agree more easily, but any club that pays it can talk to him.</div></div>
   <div class="row" style="font-size:13px;margin-top:10px"><span class="mute sp">Wage bill ${fmtM(r3(bill))} of ${fmtM(cap)}</span><span class="${T.cash < d.fee + t.bonus ? 'bad' : 'mute'}">Due now ${fmtM(r2(d.fee + t.bonus))} of ${fmtM(T.cash)}</span></div>
   <div class="offmsg ${t.ok ? '' : 'acc'}">${esc(t.msg)}</div><div class="row"><button class="btn pri sp" data-a="sendTerms">Offer these terms</button><button class="btn" data-a="endTalks" data-id="${d.id}">End talks</button></div>`;
};
A.sendTerms = () => { const t = UI.terms; ask('offerTerms', [t.id, { wage: t.wage, years: t.years, bonus: t.bonus, role: t.role, rc: t.rc }], r => { if (r.ok || r.over) { if (UI.sheet && UI.sheet.type === 'deal') UI.sheet = null; told(r); return; } t.msg = r.msg; if (r.need) t.wage = r.need; if (UI.sheet && UI.sheet.type === 'deal') FM.renderSheet(); else FM.toast(r.msg); }); };
A.endTalks = d => ask('dropDeal', [+d.id], shutIf(told));

// ---------- on the player's screen ----------
FM.contractCard = function (S, p) {
  if (p.tid < 0 || p.ce == null) return ''; const v = FM.view(S, p), mine = p.tid === S.user, L = p.loan, from = L && S.teams[L.from];
  return `<div class="card person"><div class="row"><div class="sp"><div class="micro">Contract</div><b class="${FM.contractLeft(S, p) <= 0 ? 'bad' : ''}">${FM.contractText(S, p)}</b></div><div style="text-align:right"><div class="micro">Wage</div><b class="num">${v.ovr || mine ? fmtM(p.wage) : '?'}</b></div></div>
   ${p.role != null && mine && !L ? `<div class="mute">You promised him a place as ${FM.roleName(p, p.role).toLowerCase()}.</div>` : ''}${p.rc ? `<div class="mute">Release clause: <b>${fmtM(p.rc)}</b></div>` : ''}${p.so && mine ? `<div class="mute">${esc(S.teams[p.so[0]].name)} get ${p.so[1]}% of his next fee.</div>` : ''}
   ${p.pre != null ? `<div class="bad">Joins ${esc(S.teams[p.pre].name)} next season.</div>` : ''}${L ? `<div class="acc">On loan from ${esc(from.name)} until the end of the season. ${mine ? `You pay ${L.share}% of his wages.` : ''}${L.opt ? ` Option to buy: ${fmtM(L.opt)}.` : ''}</div>` : ''}</div>`;
};
FM.playerButtons = function (S, p) {
  const b = (a, l, c, x) => `<button class="btn ${c || ''}" data-a="${a}" data-id="${p.id}" ${x || ''}>${l}</button>`, mine = p.tid === S.user, d = (S.deals || []).find(x => x.pid === p.id), open = FM.windowOf(S).open, out = p.loan && p.loan.from === S.user;
  let h = ''; if (d) h += b('openDeal', 'Continue the talks', 'pri', '').replace(`data-id="${p.id}"`, `data-id="${d.id}"`);
  if (mine && p.loan) h += p.loan.opt ? b('optbuy', `Buy him for ${fmtM(p.loan.opt)}`, 'pri') : '<div class="mute">He goes back to his club after the season.</div>';
  else if (mine) { if (!d && p.pre == null) h += b('talkTerms', 'New contract', 'pri'); h += b('listp', p.listed ? 'Off the sale list' : 'List for sale') + b('loanlist', p.ll ? 'Off the loan list' : 'List for loan') + b('payoff', `Release · ${fmtM(FM.releaseCost(S, p))}`, 'bad'); }
  else if (out) h += b('recall', open ? 'Call him back' : 'Call him back (when the window opens)', 'pri', open ? '' : 'disabled');
  else if (p.tid === -1) { if (!d) h += b('talkTerms', 'Talk about a contract', 'pri'); }
  else { if (!d) h += b('offerDeep', open ? `Make an offer · ${FM.view(S, p).ovr ? 'about ' + fmtM(FM.askPrice(S, p)) : 'price unknown'}` : 'Window closed', 'pri', open && !p.loan ? '' : 'disabled') + b('offerDeep', 'Ask for a loan', '', `data-m="loan" ${open && !p.loan ? '' : 'disabled'}`); if (!d && p.ce <= S.season && S.round >= Math.floor(FM.rounds(S) / 2) && p.pre == null && !p.loan) h += b('talkTerms', 'Sign him for free next season'); }
  return `<div class="btns">${h}</div>`;
};
A.loanlist = d => ask('toggleLoan', [+d.id], told); A.recall = d => ask('recall', [+d.id], shutIf(told)); A.optbuy = d => ask('buyOption', [+d.id], told);
let sure = 0; A.payoff = d => { if (sure !== +d.id) { sure = +d.id; FM.toast('You pay half of what is left of his contract. Tap again to release him.'); return; } sure = 0; ask('terminate', [+d.id], shutIf(told)); };
FM.dealPills = (S, p) => S.deep && p.ce != null && p.tid === S.user ? (p.loan ? '<span class="pill blue">LOAN</span>' : p.pre != null ? '<span class="pill bad">LEAVING</span>' : p.ce <= S.season && S.round >= 8 ? '<span class="pill acc">CONTRACT</span>' : '') + (p.ll ? '<span class="pill">LOAN LIST</span>' : '') : '';
FM.loanedHTML = function (S, T) { const L = FM.loanedOut(S, T); return L.length ? sec('Out on loan', `${L.length}/${FM.LOANS_OUT}`) + `<div class="card flush plist">${L.map(p => `<button class="pl" data-a="player" data-id="${p.id}"><span class="n">${p.age}</span><div><div class="nm">${esc(p.name)}</div><div class="sl">${H.posChip(p.pos)}<span>${esc(S.teams[p.tid].name)}</span><span>${Math.max(0, p.stats.apps - p.loan.a0)} matches</span>${p.ovr !== p.loan.o0 ? `<span class="${p.ovr > p.loan.o0 ? 'good' : 'bad'}">${p.ovr > p.loan.o0 ? '+' : ''}${p.ovr - p.loan.o0}</span>` : ''}</div></div><div class="rt">${H.ovr(p.ovr)}</div></button>`).join('')}</div>` : ''; };

// ---------- market ----------
FM.talksHTML = function (S) {
  const L = (S.deals || []).filter(d => S.players[d.pid]); if (!L.length) return '';
  return `<div class="stack">${L.map(d => { const p = S.players[d.pid]; return `<div class="card talk"><div class="row">${H.posChip(p.pos)}<div class="sp"><b>${esc(p.name)}</b><div class="mute">${{ buy: 'Fee agreed: ' + fmtM(d.fee), free: 'Free agent', pre: 'Free transfer next season', renew: 'New contract' }[d.kind]} · ${d.kind === 'renew' || d.kind === 'pre' ? 'this season' : `${d.exp - S.round} matchday${d.exp - S.round > 1 ? 's' : ''} left`}</div></div><button class="btn sm pri" data-a="openDeal" data-id="${d.id}">Talk</button></div></div>`; }).join('')}</div>`;
};
// extra lines and buttons on an offer for one of your players
FM.bidTerms = function (S, b) { const o = b.off; if (!o) return ''; if (o.loan) return `<div class="acc" style="font-size:14px;margin-bottom:8px">Loan until the end of the season. They pay ${o.loan.share}% of his wages${o.loan.opt ? ` and can buy him for ${fmtM(o.loan.opt)}` : ''}.</div>`; const s = o.swap != null && S.players[o.swap]; return o.sell || s ? `<div class="acc" style="font-size:14px;margin-bottom:8px">${[o.sell ? `plus ${o.sell}% of his next sale` : '', s ? `plus ${esc(s.name)} (${s.pos}, ${H.span(FM.view(S, s).ovr)})` : ''].filter(Boolean).join(', ')}</div>` : ''; };
FM.bidMore = (S, b) => S.deep && !b.human && !b.off && !b.tried ? `<div class="chips" style="margin-top:8px">${[1.1, 1.2, 1.35].map(m => { const v = Math.round(b.amount * m * 20) / 20; return chip(0, 'more', `data-id="${b.id}" data-v="${v}"`, 'Ask for ' + fmtM(v)); }).join('')}</div>` : '';
A.more = d => ask('counterBid', [+d.id, +d.v], told);

// ---------- club ----------
const TABS = [['main', 'Money'], ['staff', 'Staff'], ['board', 'Board'], ['past', 'History']];
FM.clubTabs = () => `<div class="seg">${TABS.map(([k, l]) => `<button class="${(UI.club || 'main') === k ? 'on' : ''}" data-a="clubtab" data-v="${k}">${l}</button>`).join('')}</div>`;
A.clubtab = d => { UI.club = d.v; FM.render(); };
FM.moneyHTML = function (S, T) { const c = FM.clubCosts(S, T), w = FM.wageBill(S, T), b = FM.wageBudget(S, T), dem = FM.demandOf(S, T); return `<div class="card" style="margin-top:8px"><div class="row"><span class="micro">Wage budget</span><span class="sp">${H.bar(Math.min(100, w / b * 100), w > b ? 'low' : w > b * 0.9 ? 'warn' : '')}</span><b class="num">${fmtM(w)} / ${fmtM(b)}</b></div>${line('Staff and scouts', '-' + fmtM(r3(c.staff + FM.scoutCost(S))), 'bad')}${line('Upkeep', '-' + fmtM(c.upkeep), 'bad')}${line(`Spectators (${T.seats}k seats)`, `${Math.min(T.seats, dem).toFixed(1)}k`, '')}${dem > T.seats + 0.5 ? `<div class="acc" style="font-size:13px">About ${(dem - T.seats).toFixed(1)}k more people would come if there was room.</div>` : ''}</div>`; };
FM.staffHTML = function (S, T) {
  const who = s => `<div class="sp"><b>${esc(s.name)}</b><div class="mute" style="font-size:12.5px">${stars(s.skill)} ${fmtM(s.wage)}/match</div></div>`, roles = Object.entries(FM.STAFF);
  return sec('Your staff') + `<div class="stack">${roles.map(([k, r]) => { const s = FM.staffOf(T, k); return `<div class="card scout"><div class="micro">${r.label}</div><div class="row">${s ? who(s) + `<button class="btn sm bad" data-a="firestaff" data-id="${s.id}">Dismiss</button>` : '<span class="sp acc">Nobody yet</span>'}</div><div class="mute">${r.note}.</div></div>`; }).join('')}</div>
   ${sec('Looking for a job')}<div class="card flush">${S.staffPool.length ? roles.map(([k, r]) => S.staffPool.filter(s => s.role === k).map(s => { const old = FM.staffOf(T, k), cost = r2(FM.staffFee(s) + (old ? old.wage * 10 : 0)); return `<div class="row lrow"><div class="sp"><span class="micro">${r.label}</span><div class="row">${who(s)}</div></div><button class="btn sm" data-a="hirestaff" data-id="${s.id}" ${T.cash < cost ? 'disabled' : ''}>Hire · ${fmtM(cost)}</button></div>`; }).join('')).join('') : '<div class="mute" style="padding:14px">Nobody at the moment.</div>'}</div><div class="mute" style="font-size:12.5px">New names every eight matchdays. A better known manager at a bigger club attracts better people. Hiring somebody replaces the person in that job.</div>
   ${sec('Facilities')}<div class="stack">${Object.entries(FM.FAC).map(([k, f]) => { const n = FM.facNext(T, k), b = T.build, lv = FM.facLevel(T, k); return `<div class="card scout"><div class="row"><div class="sp"><b>${f.label}</b><div class="mute">${k === 'seats' ? lv + 'k seats' : `Level ${lv}/${f.max}`} · ${f.note}</div></div>${b && b.k === k ? `<span class="pill acc">${b.left} matchday${b.left > 1 ? 's' : ''}</span>` : n ? `<button class="btn sm" data-a="build" data-k="${k}" ${b || T.cash < n.cost ? 'disabled' : ''}>${k === 'seats' ? n.to + 'k' : 'Level ' + n.to} · ${fmtM(n.cost)}</button>` : '<span class="mute">Complete</span>'}</div></div>`; }).join('')}</div><div class="mute" style="font-size:12.5px">One building site at a time. Bigger facilities cost more upkeep.</div>`;
};
A.hirestaff = d => ask('hireStaff', [+d.id], told); A.build = d => ask('buildFac', [d.k], told);
let sure2 = 0; A.firestaff = d => { if (sure2 !== +d.id) { sure2 = +d.id; FM.toast('Costs ten matchdays of his wage. Tap again to dismiss him.'); return; } sure2 = 0; ask('fireStaff', [+d.id], told); };
const goalRow = g => `<div class="row goal"><span class="${g.st > 0 ? 'good' : g.st < 0 ? 'bad' : 'mute'}">${g.st > 0 ? '✓' : g.st < 0 ? '✕' : '○'}</span><span class="sp">${esc(g.text)}</span>${!g.st && g.n > 1 && ['youth', 'stay'].includes(g.k) ? `<span class="mute num">${g.have}/${g.n}</span>` : ''}</div>`;
FM.planCard = S => S.plan ? `<div class="card"><div class="row"><span class="micro sp">Board plan</span><span class="micro">Seasons ${S.plan.from}-${S.plan.to}</span></div>${S.plan.goals.map(goalRow).join('')}</div>` : '';
FM.boardHTML = function (S, T) {
  const m = S.mstat || { w: 0, d: 0, l: 0, trophies: [] }, n = m.w + m.d + m.l;
  return sec('The board') + `<div class="card"><div class="row"><span class="micro">Confidence</span>${H.bar(S.board, S.board < 25 ? 'low' : S.board < 45 ? 'warn' : '')}<b class="num">${Math.round(S.board)}%</b></div><div class="mute" style="font-size:13px;margin-top:6px">This season: ${FM.expectation(S, S.user).toLowerCase()}.</div></div>${FM.planCard(S)}<div class="mute" style="font-size:12.5px">Goals you reach bring a bonus and confidence, missed ones cost confidence.</div>
   ${sec(esc(S.manager))}<div class="card"><div class="row"><span class="micro">Reputation</span>${H.bar(S.mrep || 0, 'blue')}<b>${FM.nameOf(S)}</b></div>${line('Matches', n)}${line('Won, drawn, lost', `${m.w} · ${m.d} · ${m.l}`)}${line('Trophies', m.trophies.length)}<div class="mute" style="font-size:13px;margin-top:6px">A better name makes players ask for a little less, brings better staff${S.mgrs ? '' : ' and job offers from bigger clubs at the end of a season'}.</div></div>`;
};
FM.pastHTML = function (S, T) {
  const k = T.book || {}, rec = [['win', 'Biggest win'], ['loss', 'Heaviest defeat'], ['goals', 'Most goals in a season'], ['buy', 'Record signing'], ['sell', 'Record sale']].filter(([x]) => k[x]), won = FM.titles(S, T.id), tr = (S.mstat && S.mstat.trophies) || [], mv = S.moves || [], ord = H.ord;
  return sec('Seasons') + `<div class="card flush">${S.history.length ? S.history.slice().reverse().map(h => `<div class="row lrow"><b>${h.season}</b><span class="sp mute">${esc((h.club || '') + (h.league ? ', ' + h.league : ''))}${h.went ? h.went > 0 ? ' ↑' : ' ↓' : ''}${h.cups && h.cups.length ? ` <b class="acc">${esc(h.cups.join(', '))}</b>` : ''}</span><b>${ord(h.pos)} · ${h.pts} pts</b></div>`).join('') : '<div class="mute" style="padding:14px">Your first season is still being written.</div>'}</div>
   ${won.length ? sec('Club titles') + `<div class="card" style="font-size:14px">${FM.titleList(won)}</div>` : ''}${tr.length ? sec('Your trophies') + `<div class="card flush">${tr.slice().reverse().map(x => `<div class="row lrow"><b>${x[0]}</b><b class="sp acc">${esc(x[1])}</b><span class="mute">${esc(x[2])}</span></div>`).join('')}</div>` : ''}
   ${rec.length ? sec('Club records') + `<div class="card flush">${rec.map(([x, l]) => `<div class="row lrow"><span class="micro" style="width:110px">${l}</span><span class="sp" style="font-size:14px">${esc(k[x][2])}</span><span class="micro">S${k[x][3]}</span></div>`).join('')}</div>` : ''}
   ${T.legends && T.legends.length ? sec('Most important players', 'matches · goals') + `<div class="card flush">${T.legends.slice(0, 12).map(l => `<div class="row lrow">${H.posChip(l[1])}<b class="sp">${esc(l[0])}</b><span class="mute" style="font-size:12.5px">${l[4] === l[5] ? 'season ' + l[4] : `${l[4]}-${l[5]}`}</span><b class="num">${l[2]} · ${l[3]}</b></div>`).join('')}</div>` : ''}
   ${mv.length ? sec('Your transfers') + `<div class="card flush">${mv.slice(0, 15).map(x => `<div class="row lrow"><span class="micro" style="width:54px">S${x[0]} MD${x[1] + 1}</span><span class="${x[2] === 'buy' ? 'good' : 'bad'}">${x[2] === 'buy' ? '→' : '←'}</span><b class="sp">${esc(x[3])} <span class="mute" style="font-weight:500">${x[6] ? esc(x[6]) : 'free agent'}</span></b><b class="num">${x[5] ? fmtM(x[5]) : 'free'}</b></div>`).join('')}</div>` : ''}`;
};

// ---------- home, season end ----------
FM.deskHTML = function (S, T) { // what needs the manager's attention
  const rows = [], add = (txt, a, x, btn) => rows.push(`<div class="alert"><div class="sp">${txt}</div><button class="btn sm" data-a="${a}" ${x}>${btn}</button></div>`), d = (S.deals || []).length, end = FM.squadOf(S, T).filter(p => p.ce <= S.season && p.pre == null && !p.loan);
  if (d) add(`${d} player${d > 1 ? 's are' : ' is'} waiting to talk terms.`, 'gotalks', '', 'Talk'); if (end.length && S.round >= 8) add(`${end.length} contract${end.length > 1 ? 's end' : ' ends'} this season.`, 'gocontracts', '', 'Show');
  return rows.join('') + FM.windowLine(S);
};
A.gotalks = () => { UI.tab = 'market'; UI.mk.tab = 'bids'; FM.render(); };
A.gocontracts = () => { UI.tab = 'squad'; UI.sq.youth = false; UI.sq.sort = 'ce'; FM.render(); };
FM.planResult = (S, sm) => sm.plan && sm.plan.length ? `<section>${sec('Board plan')}<div class="card" style="margin-top:8px">${sm.plan.map(([t, s, b]) => goalRow({ text: t, st: s }).replace('</div>', `${b ? `<b class="num good">+${fmtM(b)}</b>` : ''}</div>`)).join('')}</div></section>` : '';
FM.jobsHTML = S => S.jobs && S.jobs.length && !S.mgrs ? `<section>${sec('Job offers')}<div class="club-pick" style="margin-top:8px">${S.jobs.map(i => S.teams[i]).map(t => `<button class="club-opt" data-a="takejob" data-i="${t.id}">${H.kit(t.c1)}<div class="sp"><div class="nm">${esc(t.name)}</div><div class="sub">${esc(FM.leagueOf(S, t.id).name)} · ${FM.expectation(S, t.id)} · ${fmtM(t.cash)}</div></div><span class="acc">Accept</span></button>`).join('')}</div><div class="mute" style="font-size:13px;margin-top:6px">Accepting means leaving ${esc(S.teams[S.user].name)}. The next season starts at your new club.</div></section>` : '';
let sure3 = -1; A.takejob = (d, el) => { if (sure3 !== +d.i) { sure3 = +d.i; FM.toast(`Leave your club for ${FM.S.teams[+d.i].name}? Tap again to sign.`); return; } sure3 = -1; A.newjob(d, el); };
})(typeof globalThis !== 'undefined' ? globalThis : window);
