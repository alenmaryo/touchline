// The world around a career: four countries with two divisions each, promotion and relegation, cups and youth intakes.
// S.leagues  [{ id, nat, tier, name }], T.lg the club's league. A career without S.leagues is one single league (leagues with friends).
// S.cups     knock-out cups: at[k] is the matchday before which round k is played, rounds[k] its ties, w the winner
// S.honours  [season, kind id, club id] of every title won; S.euro the clubs qualified for the next Continental Cup
// T.youth    ids of the youth team. Those players have tid -2 and yt = their club, so nothing else in the game touches them.
(function (G) {
'use strict';
const FM = G.FM, { clamp, rint, rnd, pick, randn } = FM;
const r2 = x => Math.round(x * 100) / 100;
const W = s => s.split(' ');

// off: how strong the country's clubs are, youth: how good its talents are
FM.NATIONS = [
  { name: 'Avalon', code: 'AVA', off: 0, youth: 0, cup: 'Avalon Cup',
    first: W('Liam Noah Jack Harry Callum Rory Connor Alfie Declan Daniel Oscar Theo Ethan Mason Logan Owen Finn Archie Freddie George Charlie Toby Lewis Ryan Kieran Sean Aidan Cillian Jamie Euan Fraser Angus Rhys Dylan Gareth Evan Joel Max Reece Tyler Marcus Nathan Ellis Harvey Louis Jude Ben Sam Adam Luke'),
    last: W('Smith Walker Hughes Doyle Murphy Carter Bennett Fletcher Hayes Martin Turner Cooper Ward Brooks Barnes Holt Marsh Pearce Reid Grant Sinclair Burns Craig Kerr Lennox Byrne Nolan Quinn Keane Walsh Brady Foley Morgan Price Powell Griffiths Vaughan Bevan Lowe Sutton Ashby Thorne Hartley Rowe Dixon Webb Palmer Chapman Hudson Fox Stone Rhodes Whitlock Garner Mercer Tate') },
  { name: 'Solmara', code: 'SOL', off: -1, youth: 3, cup: 'Copa Solmara',
    first: W('Mateo Diego Rafael Joao Tiago Pablo Sergio Marco Matteo Andre Enzo Gabriel Lucas Thiago Hugo Alvaro Iker Javier Carlos Bruno Luca Leandro Nicolas Santiago Emiliano Facundo Renato Caio Davi Vitor Gustavo Felipe Ruben Dario Lorenzo Alessio Simone Davide Nuno Goncalo Adrian Raul Ivan Jorge Cesar Hector Joaquin Martin Samuel Miguel'),
    last: W('Silva Santos Costa Pereira Almeida Garcia Lopez Navarro Ortega Romero Rossi Bianchi Moretti Conti Ferreira Ramos Moreno Vega Castillo Herrera Molina Delgado Iglesias Serrano Fuentes Cabrera Rojas Medina Aguilar Peralta Sosa Acosta Benitez Carvalho Teixeira Barbosa Nogueira Tavares Pinto Ribeiro Greco Marino Galli Lombardi Fontana Ricci Esposito Colombo Vidal Prieto Blanco Soler Campos Nieto Duarte Matos') },
  { name: 'Nordheim', code: 'NOR', off: -3, youth: 0, cup: 'Nordheim Pokal',
    first: W('Jonas Felix Leon Elias Kai Sven Erik Lars Anton Pavel Jakub Milan Stefan Niklas Lukas Moritz Paul Emil Oskar Henrik Magnus Mikkel Rasmus Anders Bjorn Nils Axel Gustav Viktor Filip Tomas Marek Ondrej Piotr Kacper Szymon Mateusz Daan Sem Bram Thijs Jesse Luuk Timo Jannik Florian Maximilian Fabian Joel Simon'),
    last: W('Schmidt Becker Hoffmann Keller Jansen Bakker Visser Lindqvist Nilsen Eriksson Larsen Novak Weber Wagner Schulz Richter Krause Vogel Brandt Lorenz Kuhn Berg Holm Dahl Lund Strand Solberg Hansen Pedersen Madsen Kristensen Nyberg Sandberg Ekstrom Forsberg Hedlund Mulder Smit Dekker Hendriks Kuiper Postma Svoboda Dvorak Cerny Kowalski Nowak Wojcik Lewicki Zielinski Kruger Neumann Hartmann Frank Seidel Ziegler') },
  { name: 'Levantia', code: 'LEV', off: -5, youth: 2, cup: 'Levantia Cup',
    first: W('Arda Emre Kerem Yusuf Mert Omar Karim Youssef Idris Kofi Kwame Tariq Samir Marko Luka Nikola Dmitri Ivan Stefan Burak Can Deniz Efe Kaan Ozan Serkan Tolga Umut Baris Hakan Amine Bilal Hamza Ismail Khalil Mehdi Nabil Rachid Zakaria Musa Sadio Cheikh Moussa Ibrahim Abdou Emeka Chidi Tunde Dejan Goran'),
    last: W('Kaya Demir Yilmaz Celik Aksoy Horvat Kovac Petrov Ivanov Volkov Sokolov Okafor Mensah Toure Diallo Traore Arslan Aydin Bulut Cetin Dogan Erdem Gunes Kilic Koc Ozturk Polat Sahin Tekin Turan Yavuz Haddad Mansour Benali Ziani Bouzid Amrani Saidi Rahmani Hosseini Cisse Keita Camara Ndiaye Sarr Mbaye Boateng Owusu Adeyemi Balogun Jovanovic Markovic Popovic Babic Peric Marinov') }
];
// Leagues: id = country * 2 + (0 first division, 1 second division)
FM.LEAGUES = [
  { nat: 0, tier: 1, name: 'Avalon Premier' }, { nat: 0, tier: 2, name: 'Avalon Second' },
  { nat: 1, tier: 1, name: 'Liga Solmara' }, { nat: 1, tier: 2, name: 'Liga Solmara 2' },
  { nat: 2, tier: 1, name: 'Nordheim Bund' }, { nat: 2, tier: 2, name: 'Nordheim Bund 2' },
  { nat: 3, tier: 1, name: 'Levantia Super' }, { nat: 3, tier: 2, name: 'Levantia First' }
].map((l, id) => Object.assign({ id }, l));
const CLUBS = [null, // league 0 is FM.TEAMS
  'Millbrook Town MIL #2a5caa #ffffff|Oakhurst County OAK #f0c419 #1b1b1b|Westbourne WES #a11d33 #ffffff|Elmswick Vale ELM #2e8b57 #ffffff|Brackenford BRA #f47b20 #ffffff|Highmere Orient HIG #7b2d8b #ffffff|Larkhill Athletic LAR #58b7e6 #0b2545|Dunmoor Celtic DUN #117a4b #f2f2f2|Penrose United PEN #c0392b #111111|Coldwater Swifts COL #203864 #f2c14e|Ashgrove Victoria ASH #f5f5f5 #a11d33|Tidewell Harriers TID #14a3a3 #111111',
  'Real Montesol MON #f4f4f4 #5b2a86|Atletico Puerto Blanco PUE #c8102e #ffffff|Deportivo Valmora VLM #f39c12 #111111|Santa Lucena SLU #004d98 #ffffff|Sporting Riofrio RIO #0b8f4d #ffffff|Union Castelar CAS #7a0019 #f2c14e|Racing Marbella Alta RMA #4aa3df #ffffff|Estrella del Sur ESS #d4212b #ffd200|Porto Serrano PSE #1a3f8b #ffffff|Villaroca CF VIL #ffd100 #0b2545|Inter Palmera IPA #ef6aa3 #111111|Juventud Olivar JOL #5d8a1e #ffffff',
  'Gimnasia Tordera GTO #6fb1e0 #111111|CD Almagra ALM #9b1b30 #ffffff|Costa Brisa CBR #13b5b1 #ffffff|Norte Alameda NAL #e35205 #ffffff|San Telmo STE #f2f2f2 #0057b8|Rayo Campillo RCA #e10600 #ffffff|Miramar Unidos MIR #003da5 #ffd100|Cerro Dorado CDO #c99700 #111111|Boa Vista do Mar BVM #1d1d1b #ffffff|Las Palomas LPA #8e44ad #ffffff|Nueva Aurora NAU #ff7f50 #111111|Torre Vieja Norte TVN #2c7a4b #ffffff',
  'Eisenstadt 04 EIS #d50000 #ffffff|Nordhaven FC NHV #0a3d91 #ffffff|Bergheim Union BEU #ffdd00 #111111|FK Storvik STV #f2f2f2 #0a7e3c|Lindenau SV LIN #1b7f3b #ffffff|Ajkerdam AJK #b5121b #ffffff|Slavia Hradov SLH #e4002b #f5f5f5|Falkenburg FAL #111111 #ffcc00|Oresund BK ORE #41b6e6 #ffffff|Wisla Gdynowo WGD #21409a #ffffff|Rotterhaven RTH #ff6a13 #ffffff|Tannenwald TSV TAN #0e6655 #ffffff',
  'Kaltenbach KAL #8b0000 #ffffff|IF Snowdal SNO #cfe8f7 #0a3d91|Zeedijk ZEE #f58220 #111111|Grunwald 09 GRU #3f8f3a #ffffff|Polonia Lesna PLE #d7263d #ffffff|Fjordby FJO #14539a #ffd100|Steinfurt Rot STF #c62828 #111111|Viborg Nord VIB #00897b #ffffff|Brno Vale BRN #6a1b9a #ffffff|Hoogveen HOO #fbc02d #1a237e|Kiruna Stal KIR #455a64 #ffffff|Moorwerder MOO #5d4037 #ffffff',
  'Bogazkent SK BOG #f7b500 #8b0000|Anadolu Yildiz AYI #d32f2f #ffffff|Karadag Spor KDA #111111 #f5f5f5|Al Nahr NAH #0d47a1 #ffd54f|Dinamo Zagora DZA #1565c0 #ffffff|Atlas Marjane ATM #2e7d32 #ffffff|Crvena Reka CRV #c4161c #ffffff|Sahil United SAU #26a69a #ffffff|Gold Coast Stars GCS #ffc107 #111111|Izmirna IZM #7b1fa2 #ffffff|Etoile Dakaria EDA #00acc1 #ffffff|Pyramid City PYR #ef6c00 #ffffff',
  'Toros Gucu TOR #bf360c #ffffff|Ege Deniz EGE #039be5 #ffffff|Bosna Stari BST #1a237e #f2c14e|Kasbah Tangara KTA #ad1457 #ffffff|Lagoon Eagles LGE #43a047 #ffffff|Halab Union HAL #6d4c41 #ffffff|Ankyra Demir ANK #546e7a #ffd54f|Volta Kings VOL #fbc02d #0b2545|Sarajka SAR #880e4f #ffffff|Nil Delta NIL #00796b #ffffff|Trabzan Firtina TRF #5e0b24 #64b5f6|Oasis Riad OAR #9e9d24 #111111'
];
const Q2 = [61, 60, 59, 58, 57, 56, 55, 54, 53, 52, 51, 50];
let clubs = null;
// All 96 clubs. The first twelve are the original league, so old careers keep their club numbers.
FM.worldClubs = function () {
  if (clubs) return clubs;
  clubs = [];
  FM.LEAGUES.forEach(l => {
    if (!l.id) { FM.TEAMS.forEach(t => clubs.push(Object.assign({ lg: 0 }, t))); return; }
    CLUBS[l.id].split('|').forEach((x, i) => {
      const a = x.split(' '), c2 = a.pop(), c1 = a.pop(), short = a.pop(), top = FM.TEAMS[i];
      clubs.push({ lg: l.id, name: a.join(' '), short, c1, c2, rep: l.tier === 1 ? r2(Math.max(1, top.rep + FM.NATIONS[l.nat].off * 0.4)) : r2(1.5 - i * 0.1), q: (l.tier === 1 ? top.q : Q2[i]) + FM.NATIONS[l.nat].off });
    });
  });
  return clubs;
};
const natOf = (S, tid) => S.leagues ? S.leagues[S.teams[tid].lg].nat : 0;
FM.natOf = natOf;
FM.leagueOf = (S, tid) => S.leagues && S.teams[tid] ? S.leagues[S.teams[tid].lg] : null;
FM.clubsIn = (S, lg) => S.leagues && lg != null ? S.teams.filter(T => T.lg === lg) : S.teams;

// ---------- seasons ----------
FM.worldFixtures = function (S) {
  const out = [];
  for (const l of S.leagues) {
    const ids = FM.clubsIn(S, l.id).map(T => T.id);
    FM.internal.makeFixtures(ids.length).forEach((ms, r) => { out[r] = (out[r] || []).concat(ms.map(m => Object.assign(m, { h: ids[m.h], a: ids[m.a] }))); });
  }
  return out;
};
const MOVE = 2; // clubs that go up and down
FM.MOVE = MOVE;
// Titles and who moves, once every league has finished. Returns the league tables.
FM.closeWorldSeason = function (S) {
  const tabs = S.leagues.map(l => FM.table(S, l.id));
  S.honours = S.honours || [];
  tabs.forEach((t, i) => S.honours.push([S.season, i, t[0].id]));
  if (S.honours.length > 600) S.honours.splice(0, S.honours.length - 600);
  S.move = S.leagues.map((l, i) => l.tier === 1 ? { down: tabs[i].slice(-MOVE).map(r => r.id) } : { up: tabs[i].slice(0, MOVE).map(r => r.id) });
  S.euro = S.leagues.filter(l => l.tier === 1).flatMap(l => tabs[l.id].slice(0, 2).map(r => r.id));
  return tabs;
};
// Promotion, relegation and slowly moving club sizes; before the new fixtures are drawn.
FM.moveClubs = function (S, tabs) {
  tabs.forEach((t, i) => { const l = S.leagues[i]; t.forEach((r, k) => {
    const T = S.teams[r.id], goal = l.tier === 1 ? [12, 11, 9, 8, 7, 6, 5.5, 5, 4, 3, 2, 1.5][k] + FM.NATIONS[l.nat].off * 0.4 : 1.8 - k * 0.12;
    T.rep = r2(clamp(T.rep + (goal - T.rep) * 0.12, 0.3, 12)); T.q = Math.round(clamp(T.q + (FM.teamStr(S, T) - T.q) * 0.3, 44, 88));
  }); });
  (S.move || []).forEach((m, i) => { for (const id of m.down || []) S.teams[id].lg = i + 1; for (const id of m.up || []) S.teams[id].lg = i - 1; });
  delete S.move;
};

// ---------- cups ----------
const NAT_AT = [2, 5, 9, 14, 19], CON_AT = [7, 12, 20];
const NAT_NAME = ['First round', 'Round of 16', 'Quarter-final', 'Semi-final', 'Final'];
const PRIZE = { nat: [0.2, 0.4, 0.8, 1.2, 3], con: [1.5, 2.5, 6] };
FM.cupRound = (c, k) => c.kind === 'nat' ? NAT_NAME[k] : NAT_NAME[k + 2];
const tie = (h, a, cup) => ({ h, a, cup, done: false, hg: 0, ag: 0, sc: [] });
function draw(S, ids, cup) {
  const a = ids.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rint(0, i); [a[i], a[j]] = [a[j], a[i]]; }
  const out = [], tier = id => S.leagues[S.teams[id].lg].tier;
  for (let i = 0; i < a.length; i += 2) { const swap = tier(a[i]) < tier(a[i + 1]); out.push(swap ? tie(a[i + 1], a[i], cup) : tie(a[i], a[i + 1], cup)); } // the smaller club plays at home
  return out;
}
FM.makeCups = function (S) {
  const nats = [...new Set(S.leagues.map(l => l.nat))];
  S.cups = nats.map(i => { const n = FM.NATIONS[i];
    const byRep = S.teams.filter(T => natOf(S, T.id) === i).sort((a, b) => S.leagues[a.lg].tier - S.leagues[b.lg].tier || b.rep - a.rep).map(T => T.id);
    return { id: 'n' + i, kind: 'nat', nat: i, name: n.cup, at: NAT_AT, bye: byRep.slice(0, 8), rounds: [draw(S, byRep.slice(8), 'n' + i)], w: null };
  });
  if (nats.length < FM.NATIONS.length) return; // no Continental Cup inside one country
  const e = (S.euro || FM.NATIONS.flatMap((n, i) => S.teams.filter(T => T.lg === i * 2).sort((a, b) => b.rep - a.rep).slice(0, 2).map(T => T.id))).filter(id => S.teams[id]);
  S.cups.push({ id: 'c', kind: 'con', name: 'Continental Cup', at: CON_AT, rounds: [draw(S, e, 'c')], w: null });
};
const open = c => c.w == null && !c.rounds[c.rounds.length - 1][0].done;
FM.cupsDue = S => (S.cups || []).filter(c => open(c) && c.at[c.rounds.length - 1] <= S.round);
FM.cupOf = (S, m) => m.cup && S.cups.find(c => c.id === m.cup);
FM.cupTie = function (S, tid) {
  for (const c of FM.cupsDue(S)) { const ms = c.rounds[c.rounds.length - 1], idx = ms.findIndex(m => m.h === tid || m.a === tid); if (idx >= 0) return { round: S.round, idx, m: ms[idx], cup: c }; }
  return null;
};
// "Avalon Cup · Semi-final" or "Matchday 5"
FM.dayName = function (S, m, round) { const c = FM.cupOf(S, m); if (!c) return 'Matchday ' + (round + 1); const k = c.rounds.findIndex(ms => ms.includes(m)); return c.name + ' · ' + FM.cupRound(c, k < 0 ? c.rounds.length - 1 : k); };
FM.winnerOf = m => !m.done ? null : m.hg !== m.ag ? (m.hg > m.ag ? m.h : m.a) : m.pen ? (m.pen[0] > m.pen[1] ? m.h : m.a) : null;
// Five penalties each, then sudden death. a, b: { p: takers best first, gk }. each(side, player, scored, score) is told about every kick.
FM.shootout = function (a, b, each) {
  const s = [0, 0], T = [a, b];
  for (let k = 0; k < 40; k++) {
    for (const i of [0, 1]) {
      const p = T[i].p[k % T[i].p.length], gk = T[1 - i].gk, nerve = p.h ? (p.h[3] - 11) * 0.008 : 0;
      const ok = FM.random() < clamp(0.74 + (p.sho - 60) * 0.002 + nerve + (p.sp && p.sp.includes('dead') ? 0.05 : 0) - ((gk ? gk.gk : 35) - 65) * 0.003, 0.45, 0.93);
      if (ok) s[i]++; if (each) each(i, p, ok, s);
      if (k < 5) { const left = [4 - k, i ? 4 - k : 5 - k]; if (s[0] > s[1] + left[1] || s[1] > s[0] + left[0]) return s; }
    }
    if (k >= 4 && s[0] !== s[1]) return s;
  }
  s[FM.random() < 0.5 ? 0 : 1]++; return s;
};
FM.takers = (ps) => ps.filter(p => p.pos !== 'GK').sort((x, y) => y.sho + (y.h ? y.h[3] : 11) - x.sho - (x.h ? x.h[3] : 11));
// Plays the due cup round. `played` holds the ties that ran in the match engine.
FM.finishCupDay = function (S, played) {
  const I = FM.internal, due = FM.cupsDue(S), live = new Set(played.map(x => x.prep.fixture)), ms = due.flatMap(c => c.rounds[c.rounds.length - 1]);
  for (const m of ms) if (!live.has(m)) { I.aiSetup(S, S.teams[m.h], S.teams[m.a]); I.aiSetup(S, S.teams[m.a], S.teams[m.h]); }
  for (const m of ms) for (const tid of [m.h, m.a]) for (const id of S.teams[tid].squad) { const p = S.players[id]; if (p.susp > 0) p.susp--; }
  for (const x of played) { FM.applyUserResult(S, x.prep, x.res); if (x.res.pens) x.prep.fixture.pen = x.res.pens; }
  for (const m of ms) if (!live.has(m)) FM.quickSim(S, m);
  for (const m of ms) if (m.hg === m.ag && !m.pen) { const side = tid => { const xi = S.teams[tid].lineup.map(id => S.players[id]).filter(Boolean); return { p: FM.takers(xi), gk: xi.find(p => p.pos === 'GK') }; }; m.pen = FM.shootout(side(m.h), side(m.a)); }
  for (const p of Object.values(S.players)) if (p.tid >= 0 && p.fit < 100) p.fit = Math.min(100, Math.round(p.fit + 14 + 0.1 * (100 - p.fit))); // midweek: only a few days until the next match
  for (const c of due) {
    const k = c.rounds.length - 1, last = k === c.at.length - 1, now = c.rounds[k], win = now.map(FM.winnerOf);
    for (const m of now) for (const tid of [m.h, m.a]) {
      const T = S.teams[tid], won = FM.winnerOf(m) === tid, money = r2((won ? PRIZE[c.kind][k] : PRIZE[c.kind][k] * 0.3) + (m.h === tid ? FM.income(S, T).gate * 0.7 : 0)); T.cash = r2(T.cash + money);
      for (const id of T.lineup) { const p = S.players[id]; if (p) p.xp = r2(Math.min(100, p.xp + (last ? 2.5 : 1) * (1 - p.xp / 110))); } // knock-out matches teach more than league ones
      if (FM.isHuman(S, tid)) FM.asManager(S, tid, () => {
        I.ledger(S, c.name, money); const opp = S.teams[m.h === tid ? m.a : m.h], how = `${m.hg}-${m.ag}${m.pen ? ` (${m.pen[0]}-${m.pen[1]} on penalties)` : ''}`;
        S.board = clamp(S.board + (won ? (last ? 10 : 1.5) : FM.teamStr(S, T) > FM.teamStr(S, opp) + 4 ? -2 : 0), 0, 100);
        FM.addNews(S, won ? last ? `You have won the ${c.name}! ${how} against ${opp.name}.` : `You beat ${opp.name} ${how} and reach the ${FM.cupRound(c, k + 1).toLowerCase()} of the ${c.name}.` : `You are out of the ${c.name}: ${how} against ${opp.name}.`, won ? 'good' : 'bad');
      });
    }
    if (!S.mgrs) for (const m of now) if (!live.has(m) && !(m.h === S.user || m.a === S.user)) m.sc = [];
    if (last) { c.w = win[0]; (S.honours = S.honours || []).push([S.season, c.id, win[0]]); if (!FM.isHuman(S, win[0])) I.shout(S, `${S.teams[win[0]].name} win the ${c.name}.`, 'info'); }
    else c.rounds.push(draw(S, k === 0 && c.bye ? win.concat(c.bye) : win, c.id));
  }
  if (S.mgrs) { S.lastRound = ms.map(m => ({ h: m.h, a: m.a, hg: m.hg, ag: m.ag, pen: m.pen, cup: FM.dayName(S, m) })); return; }
  const mine = ms.filter(m => m.h === S.user || m.a === S.user); if (mine.length) S.lastRound = due.find(c => c.id === mine[0].cup).rounds.find(r => r.includes(mine[0])).map(m => ({ h: m.h, a: m.a, hg: m.hg, ag: m.ag, pen: m.pen, cup: FM.dayName(S, m) }));
};
// Cup rounds without you are played in the background.
FM.runCups = function (S) { let n = 0; while (n++ < 9 && FM.cupsDue(S).length && !FM.humansOf(S).some(t => FM.cupTie(S, t))) FM.finishCupDay(S, []); };
FM.titles = (S, tid) => (S.honours || []).filter(h => h[2] === tid).map(h => ({ season: h[0], name: typeof h[1] === 'number' ? S.leagues[h[1]].name : h[1] === 'c' ? 'Continental Cup' : FM.NATIONS[+h[1][1]].cup, big: h[1] === 'c' || typeof h[1] === 'number' && S.leagues[h[1]].tier === 1 }));

// ---------- youth ----------
const INTAKE = 14; FM.INTAKE = INTAKE; FM.YOUTH_MAX = 12;
function talent(S, T, golden) {
  const n = FM.NATIONS[natOf(S, T.id)], ac = T.academy || 0, pos = pick(['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST']), sh = S.realPlayers ? 10 : 0;
  const ceil = 55 + T.rep * 0.9 + FM.staffSkill(T, 'youth') * 0.7 + ac * 2.5 + n.youth + (golden ? 5 : 0) + randn() * 6.5 + (FM.random() < 0.03 ? rint(8, 14) : 0) + sh;
  const pot = Math.round(clamp(ceil, 46, 94)), q = Math.round(clamp(pot - rnd(12, 24), 32, 72));
  const p = FM.makePlayer(S, pos, q, rint(16, 17), 0, null, natOf(S, T.id)); p.pot = Math.max(pot, p.ovr); p.value = FM.calcValue(p); p.mw = 0.5; S.players[p.id] = p; return p;
}
// Once a season every club takes in its new youngsters. Yours join the youth team; computer clubs keep the best for the squad.
FM.youthDay = function (S) {
  const golden = new Set(); FM.NATIONS.forEach((n, i) => { if (FM.random() < 0.07) { golden.add(i); FM.internal.shout(S, `Scouts speak of a golden generation in ${n.name} this year.`, 'info'); } });
  for (const T of S.teams) {
    const human = FM.isHuman(S, T.id), g = golden.has(natOf(S, T.id));
    if (human) {
      const n = clamp(rint(3, 4) + Math.floor((T.academy || 0) * 0.7), 3, 6), got = Array.from({ length: n }, () => talent(S, T, g));
      T.youth = T.youth || []; for (const p of got) { p.tid = -2; p.yt = T.id; p.num = 0; T.youth.push(p.id); }
      FM.asManager(S, T.id, () => FM.addNews(S, `Youth intake: ${n} youngsters join your youth team. ${got.slice().sort((a, b) => b.pot - a.pot)[0].name} is the one the coaches talk about.`, 'good'));
    } else for (let k = FM.random() < 0.75 ? 2 : 1; k > 0; k--) {
      const p = talent(S, T, g); FM.internal.addToTeam(S, T, p);
      if (T.squad.length > 26) FM.internal.trim(S, T, p);
    }
  }
};
const mine = (S, pid) => { const p = S.players[pid]; return p && p.tid === -2 && p.yt === S.user ? p : null; };
FM.promoteYouth = function (S, pid) {
  const p = mine(S, pid), T = S.teams[S.user]; if (!p) return { ok: false, msg: 'Not in your youth team.' };
  if (T.squad.length >= 28) return { ok: false, msg: 'Your squad is full (28).' };
  T.youth = T.youth.filter(id => id !== p.id); delete p.yt; p.yc = T.id; FM.internal.addToTeam(S, T, p); p.mor = Math.max(p.mor, 75); FM.addNews(S, `${p.name} moves up from the youth team.`, 'good'); FM.save();
  return { ok: true, msg: p.name + ' joins the first team.' };
};
FM.releaseYouth = function (S, pid) {
  const p = mine(S, pid), T = S.teams[S.user]; if (!p) return { ok: false, msg: 'Not in your youth team.' };
  T.youth = T.youth.filter(id => id !== p.id); delete p.yt; p.tid = -1; if (S.deep) FM.toFree(S, p); p.releasedBy = T.id; p.releasedSeason = S.season; FM.save(); return { ok: true, msg: p.name + ' has been released.' };
};
// Before a new season: nobody stays in the youth team past 19, and there is room for twelve.
FM.youthSummer = function (S) {
  for (const T of S.teams) if (T.youth) {
    const ps = T.youth.map(id => S.players[id]).filter(Boolean).sort((a, b) => b.pot - a.pot), out = ps.filter((p, i) => p.age >= 20 || i >= FM.YOUTH_MAX);
    if (!FM.isHuman(S, T.id)) { for (const p of ps) { delete p.yt; p.tid = -1; if (S.deep) FM.toFree(S, p); } delete T.youth; continue; }
    for (const p of out) { delete p.yt; p.tid = -1; if (S.deep) FM.toFree(S, p); } T.youth = ps.filter(p => !out.includes(p)).map(p => p.id);
    if (out.length) FM.asManager(S, T.id, () => FM.addNews(S, `Left the youth team: ${out.map(p => p.name).join(', ')}.`, 'warn'));
  }
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
