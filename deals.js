// Contracts, transfer windows, two-step negotiations and loans. Only in careers with a world (S.deep); leagues with
// friends in a single division keep the simple market of game.js.
// p.ce   season after which the contract ends      p.wage what he earns under it (in careers without contracts it follows his rating)
// p.role promised role, index into FM.ROLES        p.rc   release clause        p.so [club, share] of the next fee owed to a former club
// p.pre  club he joins for free next season        p.loan { from, share, opt, until }: on loan at p.tid; T.out lists a club's loaned-out players
// S.deals talks with players: { id, pid, kind: buy|free|pre|renew, from, fee, sell, swap, exp, pat, ask: { wage, years, bonus, role } }
(function (G) {
'use strict';
const FM = G.FM, { clamp, rint, rnd, pick } = FM;
const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
const NO = (msg, o) => Object.assign({ ok: false, msg }, o), YES = (msg, o) => Object.assign({ ok: true, msg }, o);
const I = () => FM.internal, now = S => S.season * 100 + S.round;
FM.ROLES = ['Backup', 'Rotation', 'First team', 'Key player'];
FM.ROLE_SHARE = [0.05, 0.33, 0.6, 0.78]; // share of the minutes that goes with it
FM.LOANS_IN = 4; FM.LOANS_OUT = 6; FM.YEARS_MAX = 5;
const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : null;

// ---------- windows ----------
// Summer: before matchdays 1-4. Winter: three matchdays from the halfway point.
const SUMMER = 4, WINTER = 3;
FM.windowOf = function (S) {
  if (!S.deep) return { open: true };
  const n = FM.rounds(S), half = Math.floor(n / 2), r = S.round;
  if (r < SUMMER) return { open: true, name: 'Summer', left: SUMMER - r };
  if (r >= half && r < half + WINTER) return { open: true, name: 'Winter', left: half + WINTER - r };
  return { open: false, next: r < half ? half + 1 : null }; // next: the matchday before which it opens again
};
const SHUT = S => { const w = FM.windowOf(S); return 'The transfer window is closed' + (w.next ? ` until matchday ${w.next}.` : ' until next season.') + ' You can still sign free agents and renew contracts.'; };

// ---------- wages ----------
// What a player of this quality earns at a club of his level
FM.baseWage = p => Math.max(0.006, r3(FM.calcValueWage(p) * 0.108));
const size = (S, T) => clamp(0.86 + T.rep * 0.022, 0.86, 1.13);
FM.defaultContract = function (S, T, p, years) {
  p.ce = S.season + (years != null ? years : p.age >= 33 ? rint(0, 1) : rint(1, 4)) ; p.wage = Math.max(0.006, r3(FM.baseWage(p) * size(S, T) * rnd(0.92, 1.08)));
  delete p.role; delete p.rc; delete p.pre;
};
FM.joined = function (S, T, p) { delete p.loan; delete p.ll; delete p.tot; delete p.nt; FM.defaultContract(S, T, p, p.age >= 33 ? rint(0, 1) : rint(1, 3)); };
FM.toFree = function (S, p) { p.tid = -1; for (const k of ['ce', 'role', 'rc', 'pre', 'so', 'loan', 'll', 'tot', 'wants']) delete p[k]; p.wage = FM.baseWage(p); };
// Everything a club earns in an average matchday: what the board builds its wage budget on
FM.regularIncome = function (S, T) { const i = FM.income(S, T), tier = S.leagues[T.lg].tier; return i.sponsor + i.gate / 2 + (FM.tvMoney(S, T) + (tier === 1 ? 5 : 2)) / FM.rounds(S); };
FM.wageBudget = (S, T) => r2(FM.regularIncome(S, T) * 0.85 + Math.max(0, T.cash) * 0.008);
FM.contractLeft = (S, p) => p.ce == null ? null : p.ce - S.season; // 0: ends with this season
FM.contractText = (S, p) => p.ce == null ? '-' : p.ce <= S.season ? 'ends this season' : `until season ${p.ce}`;

// ---------- talks with the player ----------
const roleAt = (S, p, T) => { const n = T.squad.filter(id => id !== p.id && S.players[id].ovr > p.ovr).length; return n < 4 ? 3 : n < 11 ? 2 : n < 17 ? 1 : 0; };
FM.roleName = (p, i) => i === 0 && p.age <= 20 ? 'Prospect' : FM.ROLES[i];
function termsAsk(S, p, T, kind) {
  const h = p.h, own = S.teams[p.tid], amb = h[1], loy = h[4];
  const role = Math.min(3, roleAt(S, p, T) + (amb >= 15 ? 1 : 0));
  let w = FM.baseWage(p) * size(S, T) * (0.88 + amb * 0.014);
  if (kind === 'renew') w *= 1.06 - loy * 0.012 + (p.mor < 45 ? 0.12 : p.mor > 70 ? -0.05 : 0);
  else if (own) w *= 1 + clamp((own.rep - T.rep) * 0.05, -0.1, 0.25); // stepping down costs extra, stepping up is worth something
  w *= 1 - clamp(((S.mrep || 30) - 30) * 0.0012, -0.03, 0.08); // a famous manager has to pay a little less
  if (p.age < 31 && p.ce != null) w = Math.max(w, p.wage * (kind === 'renew' ? 0.98 : 1.03));
  const years = p.age <= 22 && amb >= 13 ? 3 : p.age <= 27 ? 4 : p.age <= 30 ? 3 : p.age <= 33 ? 2 : 1;
  const bonus = kind === 'renew' ? 0 : r2(p.value * (kind === 'free' || kind === 'pre' ? 0.12 : 0.03));
  return { wage: r3(w), years, bonus, role };
}
// How an offer compares with what he asks for; 1 means exactly that.
FM.offerWorth = function (S, d, o) {
  const p = S.players[d.pid], a = d.ask, n = FM.rounds(S), amb = p.h[1];
  let u = (o.wage * n * o.years + o.bonus) / (a.wage * n * o.years + a.bonus);
  u += o.role > a.role ? (o.role - a.role) * 0.04 : (o.role - a.role) * 0.11 * (0.6 + amb / 25);
  u -= Math.abs(o.years - a.years) * 0.03;
  if (o.rc) { const x = o.rc / Math.max(0.1, p.value); u += x <= 1.6 ? 0.07 : x <= 2.5 ? 0.04 : x <= 4 ? 0.015 : 0; }
  return u;
};
const limit = (S, d) => 0.93 + ((FM.hash(S.sky, d.pid, 'limit') >>> 0) % 60) / 1000; // the point he will not go below is his secret
function openDeal(S, p, kind, o) {
  S.deals = (S.deals || []).filter(x => x.pid !== p.id);
  const d = Object.assign({ id: S.nextBid++, pid: p.id, kind, from: p.tid, fee: 0, sell: 0, swap: null, exp: S.round + 3, pat: p.h[4] >= 14 ? 5 : 4, ask: termsAsk(S, p, S.teams[S.user], kind), note: '' }, o);
  S.deals.push(d); return d;
}
// Starts talks without a fee: a renewal, a free agent, or a player elsewhere whose contract runs out.
FM.approach = function (S, pid) {
  const p = S.players[pid], T = S.teams[S.user]; if (!S.deep || !p || p.tid < -1) return NO('Not possible.');
  if (p.nt > now(S)) return NO(`${p.name} does not want to talk again so soon.`);
  const own = p.tid === S.user;
  if (own && p.loan || !own && p.loan) return NO('He is on loan. His own club decides.');
  if (p.pre != null) return NO(`${p.name} has already signed with ${S.teams[p.pre].name} for next season.`);
  let kind = own ? 'renew' : p.tid === -1 ? 'free' : 'pre';
  if (own && p.ce - S.season >= 4) return NO('His contract is long enough already.');
  if (kind === 'free' && p.releasedBy === S.user && p.releasedSeason === S.season) return NO('You released ' + p.name + ' this season. He will not come back until next season.');
  if (kind === 'free' && T.squad.length >= 28) return NO('Your squad is full (28).');
  if (kind === 'pre' && !(p.ce <= S.season && S.round >= Math.floor(FM.rounds(S) / 2))) return NO('He is under contract. Make his club an offer.');
  if (!own && !FM.wouldJoin(S, p, T)) return NO(`${p.name} is not interested in joining a club of your size.`);
  if (own && p.mor < 20 && p.h[4] < 15) return NO(`${p.name} is too unhappy to talk about a new contract.`);
  const d = openDeal(S, p, kind, kind === 'pre' || kind === 'renew' ? { exp: FM.rounds(S) } : null); FM.save(); return YES(`${p.name} is ready to talk.`, { deal: d.id });
};
FM.dropDeal = function (S, id) { S.deals = (S.deals || []).filter(d => d.id !== id); FM.save(); return YES('Talks ended.'); };
// o: { wage, years, bonus, role, rc }
FM.offerTerms = function (S, id, o) {
  const d = (S.deals || []).find(x => x.id === id), T = S.teams[S.user]; if (!d || !o || typeof o !== 'object') return NO('Those talks are over.');
  const p = S.players[d.pid], close = () => { S.deals = S.deals.filter(x => x !== d); FM.save(); };
  if (!p || p.tid !== d.from) { close(); return NO('He has moved on in the meantime.'); }
  const t = { wage: num(o.wage, 0.001, 50), years: num(o.years, 1, FM.YEARS_MAX), bonus: num(o.bonus == null ? 0 : o.bonus, 0, 500), role: num(o.role, 0, 3), rc: o.rc ? num(o.rc, 0.05, 2000) : 0 };
  if (t.wage == null || t.years == null || t.bonus == null || t.role == null || t.rc == null) return NO('That offer is not complete.');
  t.wage = r3(t.wage); t.bonus = r2(t.bonus); t.years = Math.round(t.years); t.role = Math.round(t.role); t.rc = r2(t.rc);
  if (d.kind === 'buy' && !FM.windowOf(S).open) { close(); return NO(SHUT(S)); }
  if (d.kind !== 'renew' && d.kind !== 'pre' && T.squad.length - (d.swap != null ? 1 : 0) >= 28) return NO('Your squad is full (28). Make room first.');
  if (T.cash + 1e-9 < d.fee + t.bonus) return NO(`You cannot pay that: ${FM.fmtM(r2(d.fee + t.bonus))} in fees and bonus.`);
  const bill = FM.wageBill(S, T) + t.wage - (d.kind === 'renew' ? p.wage : 0), cap = FM.wageBudget(S, T);
  if (bill > cap && t.wage > (d.kind === 'renew' ? p.wage * 1.02 : 0)) return NO(`The board refuses: your wage bill would be ${FM.fmtM(r2(bill))} per match, the limit is ${FM.fmtM(cap)}.`);
  const u = FM.offerWorth(S, d, t), lim = limit(S, d);
  if (u >= lim) { const e = complete(S, d, t); if (e) return NO(e); S.deals = S.deals.filter(x => x !== d); FM.save(); return YES(d.kind === 'renew' ? `${p.name} signs until season ${p.ce}.` : d.kind === 'pre' ? `${p.name} will join you next season.` : `${p.name} has signed for you.`, { done: true }); }
  const near = u >= lim - 0.13; d.pat -= near ? 1 : 2;
  if (d.pat <= 0) { p.nt = now(S) + 6; close(); if (d.kind === 'renew') p.mor = Math.max(1, r2(p.mor - 6)); return NO(`${p.name} breaks off the talks.`, { over: true }); }
  const n = FM.rounds(S), a = d.ask, missing = (lim + 1) / 2 - u, need = r3(t.wage + missing * (a.wage * n * t.years + a.bonus) / (n * t.years));
  const why = t.role < a.role && missing < 0.2 ? `He sees himself as ${FM.roleName(p, a.role).toLowerCase()}.` : Math.abs(t.years - a.years) >= 2 ? `He would rather sign for ${a.years} year${a.years > 1 ? 's' : ''}.` : '';
  d.note = near ? `Close. With everything else as it is, he would sign for ${FM.fmtM(need)} per match. ${why}` : `That is far from what he has in mind. ${why}`; d.last = t; FM.save();
  return NO(d.note.trim(), { near, need: near ? need : undefined });
};
function sellOn(S, p, seller, fee) { // a former club's share of this fee
  if (!p.so) return 0; const [tid, pct] = p.so, T = S.teams[tid]; delete p.so; if (!T || T === seller || fee <= 0) return 0;
  const cut = r2(fee * pct / 100); T.cash = r2(T.cash + cut);
  if (FM.isHuman(S, tid)) FM.asManager(S, tid, () => { I().ledger(S, 'Sell-on: ' + p.name, cut); FM.addNews(S, `${p.name} has been sold for ${FM.fmtM(fee)}. Your sell-on clause brings you ${FM.fmtM(cut)}.`, 'good'); });
  return cut;
}
FM.paySellOn = sellOn;
// Moves p from his club to T for `fee`; the other side's books, line-up and news included.
function leave(S, p, T, fee) {
  const seller = S.teams[p.tid]; if (!seller) return;
  const cut = sellOn(S, p, seller, fee), human = FM.isHuman(S, seller.id); seller.cash = r2(seller.cash + fee - cut); I().removeFromTeam(S, seller, p);
  if (human) FM.asManager(S, seller.id, () => { I().ledger(S, 'Sale: ' + p.name, r2(fee - cut)); FM.addNews(S, `${p.name} joins ${T.name} for ${FM.fmtM(fee)}.`, 'info'); FM.logDeal(S, 'sell', p, fee, T); FM.fixLineup(S, seller); });
  else { I().fillSquad(S, seller); seller.lineup = FM.autoPick(S, seller, seller.formation).ids; }
}
function complete(S, d, t) {
  const p = S.players[d.pid], T = S.teams[S.user], from = S.teams[d.from], sign = (add) => { p.ce = S.season + t.years - 1 + add; p.wage = t.wage; p.role = t.role; if (t.rc) p.rc = t.rc; else delete p.rc; p.mor = r2(clamp(p.mor + 8, 1, 100)); delete p.wants; };
  const pay = (x, l) => { if (x) { T.cash = r2(T.cash - x); I().ledger(S, l, -x); } };
  if (d.kind === 'renew') { const was = p.ce; sign(1); p.ce = Math.max(p.ce, was); pay(t.bonus, 'Bonus: ' + p.name); FM.addNews(S, `${p.name} has signed a new contract until season ${p.ce}.`, 'good'); return null; }
  if (d.kind === 'pre') { p.pre = S.user; p.preT = t; pay(t.bonus, 'Bonus: ' + p.name); FM.addNews(S, `${p.name} will join you from ${from.name} on a free transfer next season.`, 'good'); return null; }
  const sw = d.swap != null ? S.players[d.swap] : null;
  if (d.swap != null && (!sw || sw.tid !== S.user || sw.loan)) return 'The player you offered in exchange is no longer yours.';
  if (from && from.squad.length <= 16 && !sw) return from.name + ' cannot let anyone go any more.';
  if (from) leave(S, p, T, d.fee);
  pay(d.fee, 'Signing: ' + p.name); pay(t.bonus, 'Bonus: ' + p.name);
  if (sw) { I().removeFromTeam(S, T, sw); I().addToTeam(S, from, sw); if (!FM.isHuman(S, from.id)) { I().trim(S, from, sw); from.lineup = FM.autoPick(S, from, from.formation).ids; } FM.addNews(S, `${sw.name} goes to ${from.name} as part of the deal.`, 'info'); }
  I().addToTeam(S, T, p); sign(0); if (!FM.windowOf(S).open && p.ce < S.season) p.ce = S.season; if (d.sell && from) p.so = [from.id, d.sell];
  p.fit = Math.max(p.fit, 80); p.paid = d.fee; FM.fixLineup(S, T); FM.logDeal(S, 'buy', p, d.fee, from);
  FM.addNews(S, `Signed ${p.name} (${p.pos}, ${p.ovr})${from ? ' from ' + from.name : ''}${d.fee ? ' for ' + FM.fmtM(d.fee) : ' on a free transfer'}.`, 'good'); return null;
}

// ---------- talks with the club ----------
// What an offer is worth to the seller. Nobody takes a percentage or a player at full value.
const sellWorth = (p, pct) => p.value * pct / 100 * (p.age <= 20 ? 1 : p.age <= 23 ? 0.75 : p.age <= 26 ? 0.4 : 0.15);
function swapWorth(S, sw, seller) { const r = seller.squad.filter(id => S.players[id].ovr > sw.ovr).length; return FM.askPrice(S, sw) * (r < 11 ? 0.9 : r < 17 ? 0.7 : sw.age <= 21 ? 0.6 : 0.35); }
// o: { fee, sell, swap } or { loan: { share, opt } }
FM.bid = function (S, pid, o) {
  const p = S.players[pid], T = S.teams[S.user]; if (!p || p.tid < -1 || !o || typeof o !== 'object') return NO('Player not found.');
  if (p.tid === S.user) return NO('He is already yours.');
  if (p.tid === -1) return FM.approach(S, pid);
  const seller = S.teams[p.tid], human = FM.isHuman(S, seller.id);
  if (!FM.windowOf(S).open) return NO(SHUT(S));
  if (p.loan) return NO(`${p.name} is only on loan at ${seller.name}.`);
  if (p.pre != null) return NO(`${p.name} has already signed with another club for next season.`);
  if (p.nt > now(S)) return NO(`${p.name} does not want to talk to you again so soon.`);
  if (o.loan) return loanBid(S, p, seller, human, o.loan);
  const fee = num(o.fee, 0, 5000), sell = num(o.sell == null ? 0 : o.sell, 0, 40); if (fee == null || sell == null) return NO('That is not an offer.');
  let sw = null; if (o.swap != null) { sw = S.players[o.swap]; if (!sw || sw.tid !== S.user || sw.loan) return NO('You cannot offer that player.'); if (!FM.wouldJoin(S, sw, seller)) return NO(`${sw.name} does not want to go to ${seller.name}.`); const e = FM.canSell(S, sw, true); if (e) return NO(e); }
  if (fee > T.cash + 1e-9) return NO('You cannot afford that offer.');
  if (!sw && T.squad.length >= 28) return NO('Your squad is full (28). Sell someone first.');
  if (!FM.wouldJoin(S, p, T)) return NO(`${p.name} is not interested in joining a club of your size.`);
  const off = { fee: r2(fee), sell: Math.round(sell), swap: sw ? sw.id : null };
  if (human) { toHuman(S, p, seller, off); return YES(`Offer sent. ${seller.name} have until matchday ${Math.min(S.round + 2, FM.rounds(S))} to answer.`, { sent: true }); }
  const clause = p.rc && fee >= p.rc;
  if (!clause) {
    if (seller.squad.length <= 17 && !sw) return NO(seller.name + ' will not sell: their squad is too thin.');
    if (p.pos === 'GK' && seller.squad.filter(id => S.players[id].pos === 'GK').length <= 1) return NO(seller.name + ' need their goalkeeper.');
    const ask = FM.askPrice(S, p), extra = sellWorth(p, off.sell) + (sw ? swapWorth(S, sw, seller) : 0), worth = fee + extra;
    if (worth + 1e-9 < ask) { const c = Math.max(0, Math.ceil((ask - extra) * 20) / 20); return worth >= ask * 0.8 ? NO(`${seller.name} want ${FM.fmtM(c)}${extra ? ' on top of that' : ''}.`, { counter: c }) : NO('Offer rejected. It is far below what they want.'); }
  }
  const d = openDeal(S, p, 'buy', off); FM.save();
  return YES(`${seller.name} accept${clause ? ': you have met the release clause' : ''}. Now agree terms with ${p.name}.`, { deal: d.id });
};
function toHuman(S, p, seller, off) {
  const me = S.teams[S.user];
  FM.asManager(S, seller.id, () => {
    S.inbox = S.inbox.filter(b => !(b.pid === p.id && b.from === me.id)); S.inbox.push({ id: S.nextBid++, pid: p.id, from: me.id, amount: off.fee || 0, off, exp: S.round + 2, human: true });
    FM.addNews(S, off.loan ? `${me.name} would like to have ${p.name} on loan.` : `${me.name} offer ${FM.fmtM(off.fee)} for ${p.name}.`, 'info');
  }); FM.save();
}

// ---------- loans ----------
const loansIn = (S, T) => T.squad.filter(id => S.players[id].loan).length;
FM.loanedOut = (S, T) => (T.out || []).map(id => S.players[id]).filter(p => p && p.loan && p.loan.from === T.id);
function startLoan(S, p, owner, T, l) {
  I().removeFromTeam(S, owner, p); p.loan = { from: owner.id, share: clamp(Math.round(l.share), 0, 100), opt: l.opt ? r2(l.opt) : 0, until: S.season, a0: p.stats.apps, o0: p.ovr }; delete p.ll; delete p.men; delete p.focus;
  I().addToTeam(S, T, p, true); (owner.out = (owner.out || []).filter(id => id !== p.id)).push(p.id);
  for (const X of [owner, T]) if (FM.isHuman(S, X.id)) FM.fixLineup(S, X); else { I().fillSquad(S, X); X.lineup = FM.autoPick(S, X, X.formation).ids; }
}
const loanText = (p, l) => `wages paid by the borrower: ${l.share}%${l.opt ? ', option to buy for ' + FM.fmtM(l.opt) : ''}`;
function loanBid(S, p, seller, human, l) {
  const T = S.teams[S.user], share = num(l.share, 0, 100), opt = num(l.opt == null ? 0 : l.opt, 0, 2000); if (share == null || opt == null) return NO('That is not an offer.');
  if (T.squad.length >= 28) return NO('Your squad is full (28).'); if (loansIn(S, T) >= FM.LOANS_IN) return NO(`You can have ${FM.LOANS_IN} players on loan at most.`);
  if (p.ce <= S.season && !human) return NO('His contract ends this season, so they will not loan him out.');
  if (FM.wageBill(S, T) + p.wage * share / 100 > FM.wageBudget(S, T)) return NO('The board refuses: your wage budget does not allow it.');
  const off = { share, opt };
  if (human) { toHuman(S, p, seller, { fee: 0, loan: off }); return YES(`Loan offer sent to ${seller.name}.`, { sent: true }); }
  const r = seller.squad.filter(id => S.players[id].ovr > p.ovr).length, t = T.squad.filter(id => S.players[id].ovr > p.ovr).length;
  if (r < 11) return NO(`${seller.name} need him themselves.`); if (seller.squad.length <= 18) return NO(seller.name + ' will not loan: their squad is too thin.');
  if (p.pos === 'GK' && seller.squad.filter(id => S.players[id].pos === 'GK').length <= 2) return NO(seller.name + ' need their goalkeepers.');
  if (seller.rep - T.rep > 7 && t > 3) return NO(`${p.name} does not see how that would help him.`);
  if (p.age <= 22 && t > 15) return NO(`${seller.name} want him to play, and he would not at your club.`);
  const need = (p.age <= 21 ? 40 : 70) + (r < 15 ? 25 : 0) - (t < 11 ? 15 : 0);
  if (share < Math.min(100, need)) return NO(`${seller.name} want you to pay at least ${Math.min(100, need)}% of his wages.`, { share: Math.min(100, need) });
  const ask = FM.askPrice(S, p), min = r2(ask * (p.age <= 22 ? 1.5 : 1.15)); if (opt && opt < min) return NO(`An option to buy would have to be at least ${FM.fmtM(min)}.`, { opt: min });
  startLoan(S, p, seller, T, off); FM.addNews(S, `${p.name} joins on loan from ${seller.name} until the end of the season.`, 'good'); FM.save();
  return YES(`${p.name} joins you on loan.`, { done: true });
}
FM.toggleLoan = function (S, pid) { const p = S.players[pid]; if (!p || p.tid !== S.user || p.loan) return NO('Not possible.'); p.ll = !p.ll; if (!p.ll) delete p.ll; FM.save(); return YES(p.ll ? 'Clubs can now ask to have him on loan.' : 'Off the loan list.'); };
FM.buyOption = function (S, pid) {
  const p = S.players[pid], T = S.teams[S.user]; if (!p || p.tid !== S.user || !p.loan || !p.loan.opt) return NO('There is no option to buy.');
  if (T.cash < p.loan.opt) return NO('You need ' + FM.fmtM(p.loan.opt) + ' for that.'); const fee = p.loan.opt, O = S.teams[p.loan.from];
  const w = r3(Math.max(p.wage, FM.baseWage(p) * size(S, T))); if (FM.wageBill(S, T) + w - p.wage * p.loan.share / 100 > FM.wageBudget(S, T)) return NO('The board refuses: your wage budget does not allow it.');
  const cut = sellOn(S, p, O, fee); T.cash = r2(T.cash - fee); I().ledger(S, 'Signing: ' + p.name, -fee); O.cash = r2(O.cash + fee - cut); O.out = (O.out || []).filter(id => id !== p.id); delete p.loan; p.ce = S.season + 3; p.wage = w; p.paid = fee; FM.logDeal(S, 'buy', p, fee, O);
  if (FM.isHuman(S, O.id)) FM.asManager(S, O.id, () => { I().ledger(S, 'Sale: ' + p.name, r2(fee - cut)); FM.addNews(S, `${T.name} take up their option and buy ${p.name} for ${FM.fmtM(fee)}.`, 'info'); });
  FM.addNews(S, `${p.name} stays for good: you take up the option for ${FM.fmtM(fee)}.`, 'good'); FM.save(); return YES(`${p.name} is yours until season ${p.ce}.`);
};
function backFromLoan(S, p) {
  const B = S.teams[p.tid], O = S.teams[p.loan.from], l = p.loan; I().removeFromTeam(S, B, p); delete p.loan; const ce = p.ce, w = p.wage, role = p.role, rc = p.rc, tot = p.tot;
  I().addToTeam(S, O, p, true); p.ce = ce; p.wage = w; if (role != null) p.role = role; if (rc) p.rc = rc; if (tot) p.tot = tot; O.out = (O.out || []).filter(id => id !== p.id);
  if (FM.isHuman(S, O.id)) FM.asManager(S, O.id, () => { const g = p.ovr - l.o0; FM.addNews(S, `${p.name} is back from his loan at ${B.name}: ${Math.max(0, p.stats.apps - l.a0)} matches${g ? `, rating ${g > 0 ? 'up' : 'down'} ${Math.abs(g)} to ${p.ovr}` : ''}.`, 'info'); });
  if (FM.isHuman(S, B.id)) FM.asManager(S, B.id, () => FM.addNews(S, `${p.name} has gone back to ${O.name}.`, 'info'));
  return B;
}
FM.recall = function (S, pid) {
  const p = S.players[pid]; if (!p || !p.loan || p.loan.from !== S.user) return NO('He is not one of your loaned players.'); if (!FM.windowOf(S).open) return NO('You can only recall him while the transfer window is open.');
  if (S.teams[S.user].squad.length >= 28) return NO('Your squad is full (28).'); const B = backFromLoan(S, p); if (FM.isHuman(S, B.id)) FM.fixLineup(S, B); else { I().fillSquad(S, B); B.lineup = FM.autoPick(S, B, B.formation).ids; } FM.save(); return YES(p.name + ' is back.');
};
FM.endLoans = function (S) {
  for (const p of Object.values(S.players)) if (p.loan) {
    const B = S.teams[p.tid], O = S.teams[p.loan.from]; if (!B || !O) { FM.toFree(S, p); continue; }
    if (p.loan.opt && !FM.isHuman(S, B.id) && B.cash > p.loan.opt * 1.3 && B.squad.filter(id => S.players[id].ovr > p.ovr).length < 9 && FM.wouldJoin(S, p, B)) {
      const fee = p.loan.opt, cut = sellOn(S, p, O, fee); B.cash = r2(B.cash - fee); O.cash = r2(O.cash + fee - cut); O.out = (O.out || []).filter(id => id !== p.id); FM.joined(S, B, p);
      if (FM.isHuman(S, O.id)) FM.asManager(S, O.id, () => { I().ledger(S, 'Sale: ' + p.name, r2(fee - cut)); FM.logDeal(S, 'sell', p, fee, B); FM.addNews(S, `${B.name} take up their option and buy ${p.name} for ${FM.fmtM(fee)}.`, 'info'); }); continue;
    }
    backFromLoan(S, p);
  }
  for (const T of S.teams) delete T.out;
};

// ---------- your own players ----------
// Ending a contract early costs part of what is left of it.
FM.releaseCost = (S, p) => r2(p.wage * ((p.ce - S.season) * FM.rounds(S) + FM.rounds(S) - S.round) * 0.5);
FM.terminate = function (S, pid) {
  const p = S.players[pid], T = S.teams[S.user]; if (!p || p.tid !== S.user) return NO('Not your player.'); if (p.loan) return NO('He is only on loan.');
  const e = FM.canSell(S, p, true); if (e) return NO(e); const c = FM.releaseCost(S, p); if (T.cash < c) return NO('You need ' + FM.fmtM(c) + ' to pay him off.');
  T.cash = r2(T.cash - c); I().ledger(S, 'Paid off: ' + p.name, -c); I().removeFromTeam(S, T, p); FM.toFree(S, p); p.releasedBy = S.user; p.releasedSeason = S.season; FM.fixLineup(S, T); FM.addNews(S, `${p.name} has left by mutual consent.`, 'info'); FM.save(); return YES(`${p.name} has left. You paid ${FM.fmtM(c)}.`);
};
// A computer club's offer can be pushed up, within what the player is worth to them.
FM.counterBid = function (S, id, amount) {
  const b = S.inbox.find(x => x.id === id), a = num(amount, 0.01, 5000); if (!b || b.human || b.off || a == null) return NO('Not possible.');
  if (b.tried) return NO('They have made their last offer.'); const F = S.teams[b.from], top = b.amount * (1.05 + ((FM.hash(S.sky, b.id, 'top') >>> 0) % 30) / 100);
  if (a <= b.amount) return NO('They already offer that.');
  if (a <= top && F.cash >= a) { b.amount = r2(a); b.tried = true; FM.save(); return YES(`${F.name} agree to ${FM.fmtM(b.amount)}.`); }
  if (a <= top * 1.3) { b.amount = r2(Math.min(F.cash, (b.amount + top) / 2)); b.tried = true; FM.save(); return NO(`Too much for them. Their last offer is ${FM.fmtM(b.amount)}.`); }
  S.inbox = S.inbox.filter(x => x !== b); FM.save(); return NO(`${F.name} break off the talks.`);
};

// Saying yes to an offer with terms attached: a loan, or another manager's offer, which then needs the player's word.
FM.answerOffer = function (S, b, p, drop) {
  const T = S.teams[S.user], F = S.teams[b.from], off = b.off || { fee: b.amount, sell: 0, swap: null }, e = FM.canSell(S, p); if (e) return NO(e);
  if (off.loan) {
    if (F.squad.length >= 28 || loansIn(S, F) >= FM.LOANS_IN) { drop(); return NO(F.name + ' have no room any more.'); } if (FM.loanedOut(S, T).length >= FM.LOANS_OUT) return NO(`You can have ${FM.LOANS_OUT} players out on loan at most.`);
    drop(); startLoan(S, p, T, F, off.loan); FM.addNews(S, `${p.name} goes to ${F.name} on loan until the end of the season (${loanText(p, off.loan)}).`, 'info');
    if (b.human) FM.asManager(S, F.id, () => FM.addNews(S, `${T.name} agree: ${p.name} joins you on loan.`, 'good')); FM.save(); return YES(`${p.name} goes to ${F.name} on loan.`);
  }
  if (F.cash + 1e-9 < off.fee) { drop(); return NO(F.name + ' can no longer afford this bid.'); }
  drop(); FM.asManager(S, F.id, () => { openDeal(S, p, 'buy', { fee: off.fee, sell: off.sell, swap: off.swap }); FM.addNews(S, `${T.name} accept your offer for ${p.name}. Now agree terms with him.`, 'good'); }); FM.save();
  return YES(`Accepted. ${F.name} now talk to ${p.name}.`);
};

// ---------- the computer's side ----------
// Once per matchday, for every human club: loan offers, release clauses, other clubs after expiring contracts, reminders
FM.dealsWeek = function (S) {
  const T = S.teams[S.user], n = FM.rounds(S), half = Math.floor(n / 2), w = FM.windowOf(S), ai = S.teams.filter(t => !FM.isHuman(S, t.id)), P = FM.squadOf(S, T);
  S.deals = (S.deals || []).filter(d => d.exp > S.round && S.players[d.pid] && S.players[d.pid].tid === d.from && (d.kind !== 'buy' || w.open));
  if (w.open && !S.noTransfers) {
    for (const p of P) if (p.ll && !p.loan && p.ce > S.season && FM.random() < 0.5 && !S.inbox.some(b => b.pid === p.id)) {
      const c = ai.filter(t => t.squad.length < 27 && loansIn(S, t) < FM.LOANS_IN && T.rep - t.rep < 8 && t.squad.filter(id => S.players[id].ovr > p.ovr).length < 14 && t.squad.filter(id => S.players[id].ovr > p.ovr).length > 2); if (!c.length) continue;
      const t = pick(c), share = clamp(Math.round((rnd(30, 110)) / 10) * 10, 20, 100); S.inbox.push({ id: S.nextBid++, pid: p.id, from: t.id, amount: 0, exp: S.round + 3, off: { fee: 0, loan: { share, opt: FM.random() < 0.3 ? r2(FM.askPrice(S, p) * rnd(1, 1.3)) : 0 } } });
      FM.addNews(S, `${t.name} ask to have ${p.name} on loan.`, 'info');
    }
    for (const p of P) if (p.rc && !p.loan && p.rc <= p.value * 1.15 && FM.random() < 0.08) {
      const t = pick(ai.filter(t => t.cash > p.rc * 1.2 && t.rep > T.rep - 1 && FM.wouldJoin(S, p, t)).concat(null)); if (!t || P.length <= 16) continue;
      const fee = p.rc; t.cash = r2(t.cash - fee); leave(S, p, t, fee); I().addToTeam(S, t, p); I().trim(S, t, p); t.lineup = FM.autoPick(S, t, t.formation).ids; FM.addNews(S, `${t.name} have paid the release clause of ${p.name}.`, 'bad');
    }
  }
  if (S.round >= half + 2) for (const p of P) if (p.ce <= S.season && p.pre == null && !p.loan && !S.deals.some(d => d.pid === p.id) && p.age < 34 && FM.random() < 0.05 + (p.h[1] - p.h[4]) * 0.004) {
    const c = ai.filter(t => t.rep >= T.rep - 2 && FM.wouldJoin(S, p, t) && t.squad.filter(id => S.players[id].ovr > p.ovr).length < 14); if (!c.length) continue;
    const t = pick(c); p.pre = t.id; delete p.preT; FM.addNews(S, `${p.name} has agreed to join ${t.name} on a free transfer next season.`, 'bad');
  }
  const end = P.filter(p => p.ce <= S.season && p.pre == null && !p.loan);
  if (end.length && [half, n - 6, n - 2].includes(S.round + 1)) FM.addNews(S, `Contracts ending this season: ${end.map(p => p.name).join(', ')}. ${S.round + 1 === n - 2 ? 'Last chance to renew.' : 'Other clubs may talk to them.'}`, 'warn');
  const nx = Object.assign({}, S, { round: S.round + 1 }), w2 = FM.windowOf(nx);
  if (w2.open && !w.open) FM.addNews(S, `The ${w2.name.toLowerCase()} transfer window is open for ${w2.left} matchdays.`, 'info'); else if (w2.open && w2.left === 1) FM.addNews(S, 'Deadline day: the transfer window closes with the next matchday.', 'warn'); else if (w.open && !w2.open) FM.addNews(S, 'The transfer window has closed.', 'info');
};
// Young players without a place go out on loan to the second division of their country
FM.aiLoans = function (S) {
  for (const O of S.teams) {
    if (FM.isHuman(S, O.id) || S.leagues[O.lg].tier !== 1 || O.squad.length < 22 || FM.random() < 0.4) continue;
    const sq = FM.squadOf(S, O).sort((a, b) => b.ovr - a.ovr), p = sq.slice(15).filter(x => x.age <= 21 && x.pos !== 'GK' && !x.loan && x.ce > S.season && x.pot >= x.ovr + 4)[0]; if (!p) continue;
    const c = S.teams.filter(t => !FM.isHuman(S, t.id) && t.lg === O.lg + 1 && t.squad.length < 25 && loansIn(S, t) < 2 && t.squad.filter(id => S.players[id].ovr > p.ovr).length < 13); if (c.length) startLoan(S, p, O, pick(c), { share: 100, opt: 0 });
  }
};
// A computer club decides about contracts that run out
FM.aiRenew = function (S, T) {
  const sq = FM.squadOf(S, T).filter(p => !p.loan).sort((a, b) => b.ovr - a.ovr);
  sq.forEach((p, i) => {
    if (p.ce > S.season || p.pre != null) return; const keep = i < 20 && p.age < 35 || p.age <= 21, goes = FM.random() < clamp(0.1 + (p.h[1] - p.h[4]) * 0.008 + (p.mor < 40 ? 0.15 : 0), 0.02, 0.4);
    if (keep && !goes) FM.defaultContract(S, T, p, p.age >= 32 ? 1 : rint(1, 4)); else { I().removeFromTeam(S, T, p); FM.toFree(S, p); }
  });
};
// Before a new season. Runs while S.season is still the old one.
FM.contractSummer = function (S) {
  FM.endLoans(S);
  for (const T of S.teams) if (!FM.isHuman(S, T.id)) FM.aiRenew(S, T);
  for (const p of Object.values(S.players)) {
    if (p.tid < 0) { delete p.pre; delete p.preT; continue; } const T = S.teams[p.tid];
    if (p.pre != null) {
      const N = S.teams[p.pre], t = p.preT, human = N && FM.isHuman(S, N.id); delete p.pre; delete p.preT; I().removeFromTeam(S, T, p); if (FM.isHuman(S, T.id)) FM.asManager(S, T.id, () => FM.addNews(S, `${p.name} leaves for ${N.name} at the end of his contract.`, 'info'));
      if (!N || N.squad.length >= 28) { FM.toFree(S, p); continue; }
      I().addToTeam(S, N, p); if (human && t) { p.ce = S.season + t.years; p.wage = t.wage; p.role = t.role; if (t.rc) p.rc = t.rc; FM.asManager(S, N.id, () => { FM.logDeal(S, 'buy', p, 0, T); FM.addNews(S, `${p.name} arrives on a free transfer.`, 'good'); }); } else { p.ce = S.season + rint(1, 4); I().trim(S, N, p); }
    } else if (p.ce <= S.season) { I().removeFromTeam(S, T, p); FM.toFree(S, p); if (FM.isHuman(S, T.id)) FM.asManager(S, T.id, () => FM.addNews(S, `${p.name}'s contract has run out. He leaves for free.`, 'bad')); }
  }
};
// Contracts for a career that had none yet
FM.startContracts = function (S) {
  for (const p of Object.values(S.players)) if (p.tid >= 0) { if (p.ce == null) FM.defaultContract(S, S.teams[p.tid], p, p.age >= 33 ? rint(0, 1) : pick([0, 1, 1, 2, 2, 3, 3])); } else if (p.tid === -1) p.wage = FM.baseWage(p);
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
