(function (G) {
'use strict';
const FM = G.FM = G.FM || {};

FM.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// ---------- seeded randomness ----------
// Any object with an integer `rng` field is a random source (a career, a match). FM.withRng(src, fn) makes it the
// current source while fn runs; the state lives in the object, so it is saved with a career and replays exactly.
let src = null;
FM.random = () => {
  if (!src) return Math.random();
  src.rng = (src.rng + 0x6D2B79F5) | 0;
  let t = src.rng; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
FM.useRng = s => { const old = src; src = s; return old; };
FM.withRng = (s, fn) => { const old = src; src = s; try { return fn(); } finally { src = old; } };
FM.newSeed = () => Math.floor(Math.random() * 4294967296) | 0;
FM.hash = (...xs) => { let h = 2166136261; for (const c of xs.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return h ^ (h >>> 12); };

// ---------- portable math ----------
// Browsers may round exp, log, sin, pow and hypot differently in the last digit, and one digit is enough to turn the
// same seed into a different match. These use only + - * / and sqrt, which every browser computes identically.
const LN2 = 0.6931471805599453, PI = Math.PI;
const mexp = x => {
  if (x > 700) x = 700; if (x < -700) return 0;
  const k = Math.round(x / LN2), r = x - k * LN2; let s = 1;
  for (let i = 14; i > 0; i--) s = 1 + s * r / i;
  for (let i = 0; i < k; i++) s *= 2; for (let i = 0; i > k; i--) s *= 0.5;
  return s;
};
const mlog = x => {
  if (!(x > 0)) return -Infinity;
  let k = 0; while (x > 1.4142135623730951) { x *= 0.5; k++; } while (x < 0.7071067811865476) { x *= 2; k--; }
  const z = (x - 1) / (x + 1), q = z * z; let s = 0;
  for (let i = 23; i > 0; i -= 2) s = s * q + 1 / i;
  return 2 * z * s + k * LN2;
};
const msin = x => {
  x -= 2 * PI * Math.floor(x / (2 * PI) + 0.5);
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const q = x * x; let s = 1;
  for (let i = 19; i > 1; i -= 2) s = 1 - s * q / (i * (i - 1));
  return x * s;
};
const matan = z => {
  if (z < 0) return -matan(-z); if (z > 1) return PI / 2 - matan(1 / z);
  z = z / (1 + Math.sqrt(1 + z * z)); z = z / (1 + Math.sqrt(1 + z * z));
  const q = z * z; let s = 0; for (let i = 25; i > 0; i -= 2) s = 1 / i - q * s;
  return 4 * z * s;
};
FM.math = {
  exp: mexp, log: mlog, sin: msin, cos: x => msin(x + PI / 2),
  pow: (a, b) => a > 0 ? mexp(b * mlog(a)) : 0,
  atan2: (y, x) => x > 0 ? matan(y / x) : x < 0 ? matan(y / x) + (y >= 0 ? PI : -PI) : y > 0 ? PI / 2 : y < 0 ? -PI / 2 : 0,
  hyp: (x, y) => Math.sqrt(x * x + y * y)
};

FM.rnd = (a, b) => a + FM.random() * (b - a);
FM.rint = (a, b) => Math.floor(a + FM.random() * (b - a + 1));
FM.pick = a => a[Math.floor(FM.random() * a.length)];
FM.randn = () => { let u = 0, v = 0; while (!u) u = FM.random(); while (!v) v = FM.random(); return Math.sqrt(-2 * mlog(u)) * msin(2 * PI * (v + 0.25)); };

FM.FIRST = ['Liam','Mateo','Luca','Noah','Arda','Emre','Kerem','Yusuf','Mert','Jonas','Felix','Hugo','Leon','Theo','Oscar','Ivan','Marko','Luka','Andre','Diego','Rafael','Joao','Tiago','Pablo','Sergio','Marco','Matteo','Nico','Elias','Ruben','Kai','Omar','Karim','Youssef','Idris','Kofi','Kwame','Tariq','Samir','Daniel','Jack','Harry','Callum','Rory','Connor','Alfie','Declan','Sven','Erik','Lars','Anton','Pavel','Dmitri','Jakub','Milan','Stefan','Nikola','Dario','Enzo','Gabriel','Lucas','Thiago','Bruno','Hakan','Cem','Baris','Deniz','Yannick','Marcus','Tomas'];
FM.LAST = ['Kaya','Demir','Yilmaz','Celik','Aksoy','Schmidt','Becker','Hoffmann','Keller','Rossi','Bianchi','Moretti','Conti','Silva','Santos','Costa','Pereira','Almeida','Garcia','Lopez','Navarro','Ortega','Romero','Dupont','Moreau','Laurent','Girard','Martin','Smith','Walker','Hughes','Doyle','Murphy','Carter','Bennett','Fletcher','Hayes','Novak','Horvat','Kovac','Petrov','Ivanov','Volkov','Sokolov','Jansen','De Vries','Bakker','Visser','Lindqvist','Nilsen','Eriksson','Larsen','Okafor','Mensah','Diallo','Traore','Camara','Toure','Haddad','Nasser','Mansour','Farouk','Reyes','Torres','Vargas','Mendes','Ribeiro','Ferreira','Lang','Vogel','Brandt','Kruger','Weber','Zielinski','Nowak','Kowalski','Popescu','Dragan','Markovic','Jovanovic','Stojanovic','Lund','Holm','Berg','Dahl','Moss','Rhodes','Quinn','Stone','Marsh'];

// q = typical quality of the starting XI, rep = club size (1..12)
FM.TEAMS = [
  { name: 'Kingsfield City',     short: 'KIN', c1: '#6cc4f0', c2: '#ffffff', rep: 12, q: 76 },
  { name: 'Northgate United',    short: 'NOR', c1: '#d7263d', c2: '#ffffff', rep: 11, q: 74 },
  { name: 'Ironbridge Athletic', short: 'IRO', c1: '#f2f2f2', c2: '#111111', rep: 9,  q: 72 },
  { name: 'Harbour Rovers',      short: 'HAR', c1: '#1f4fd8', c2: '#ffffff', rep: 8,  q: 70 },
  { name: 'Redmoor Town',        short: 'RED', c1: '#8c1c3a', c2: '#f2c14e', rep: 7,  q: 69 },
  { name: 'Alder Park',          short: 'ALD', c1: '#1e9e57', c2: '#ffffff', rep: 6,  q: 67 },
  { name: 'Valley Albion',       short: 'VAL', c1: '#f2a900', c2: '#111111', rep: 6,  q: 66 },
  { name: 'Stonebay Wanderers',  short: 'STO', c1: '#0e8a8a', c2: '#ffffff', rep: 5,  q: 64 },
  { name: 'Crowhill Rangers',    short: 'CRO', c1: '#6a3fb5', c2: '#ffffff', rep: 4,  q: 63 },
  { name: 'Saltmarsh Dynamo',    short: 'SAL', c1: '#e8630a', c2: '#111111', rep: 3,  q: 61 },
  { name: 'Fenwick Borough',     short: 'FEN', c1: '#3a3f47', c2: '#e5e5e5', rep: 2,  q: 59 },
  { name: 'Thornwick Forest',    short: 'THO', c1: '#d6459c', c2: '#ffffff', rep: 1,  q: 57 }
];

// slots: [role, x, y]  x: 0 own goal -> 1 opponent goal, y: 0 = attacker's left touchline
FM.FORMATIONS = {
  '4-4-2':   [['GK',.04,.5],['LB',.22,.12],['CB',.2,.37],['CB',.2,.63],['RB',.22,.88],['LW',.5,.1],['CM',.45,.38],['CM',.45,.62],['RW',.5,.9],['ST',.73,.38],['ST',.73,.62]],
  '4-3-3':   [['GK',.04,.5],['LB',.22,.12],['CB',.2,.37],['CB',.2,.63],['RB',.22,.88],['CM',.42,.28],['DM',.36,.5],['CM',.42,.72],['LW',.7,.14],['ST',.78,.5],['RW',.7,.86]],
  '4-2-3-1': [['GK',.04,.5],['LB',.22,.12],['CB',.2,.37],['CB',.2,.63],['RB',.22,.88],['DM',.36,.38],['DM',.36,.62],['LW',.6,.12],['AM',.6,.5],['RW',.6,.88],['ST',.78,.5]],
  '3-5-2':   [['GK',.04,.5],['CB',.2,.25],['CB',.18,.5],['CB',.2,.75],['LB',.45,.07],['CM',.42,.32],['DM',.35,.5],['CM',.42,.68],['RB',.45,.93],['ST',.74,.38],['ST',.74,.62]],
  '5-3-2':   [['GK',.04,.5],['LB',.28,.07],['CB',.2,.28],['CB',.18,.5],['CB',.2,.72],['RB',.28,.93],['CM',.42,.3],['DM',.4,.5],['CM',.42,.7],['ST',.74,.38],['ST',.74,.62]],
  '4-1-4-1': [['GK',.04,.5],['LB',.22,.12],['CB',.2,.37],['CB',.2,.63],['RB',.22,.88],['DM',.34,.5],['LW',.55,.1],['CM',.5,.37],['CM',.5,.63],['RW',.55,.9],['ST',.78,.5]]
};

const NEAR = {
  CB: { LB: .88, RB: .88, DM: .88 },
  LB: { RB: .9, CB: .85, LW: .85, DM: .8 },
  RB: { LB: .9, CB: .85, RW: .85, DM: .8 },
  DM: { CM: .95, CB: .85, LB: .8, RB: .8 },
  CM: { DM: .95, AM: .95, LW: .82, RW: .82 },
  AM: { CM: .95, LW: .92, RW: .92, ST: .9 },
  LW: { RW: .9, AM: .92, ST: .88, LB: .82, CM: .82 },
  RW: { LW: .9, AM: .92, ST: .88, RB: .82, CM: .82 },
  ST: { AM: .9, LW: .88, RW: .88 }
};
FM.compat = (pp, role) => pp === role ? 1 : (pp === 'GK' || role === 'GK') ? 0.25 : ((NEAR[pp] && NEAR[pp][role]) || 0.7);

FM.GROUP = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', DM: 'MID', CM: 'MID', AM: 'MID', LW: 'FWD', RW: 'FWD', ST: 'FWD' };
FM.POS_ORDER = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];

FM.OVR_W = {
  GK: { gk: .9, phy: .1 },
  CB: { def: .5, phy: .3, pac: .1, pas: .1 },
  LB: { def: .35, pac: .25, pas: .2, phy: .1, dri: .1 },
  RB: { def: .35, pac: .25, pas: .2, phy: .1, dri: .1 },
  DM: { def: .4, pas: .25, phy: .25, dri: .1 },
  CM: { pas: .35, def: .2, dri: .2, phy: .15, sho: .1 },
  AM: { pas: .3, dri: .3, sho: .25, pac: .15 },
  LW: { pac: .3, dri: .3, sho: .2, pas: .2 },
  RW: { pac: .3, dri: .3, sho: .2, pas: .2 },
  ST: { sho: .45, pac: .2, dri: .15, phy: .15, pas: .05 }
};
FM.PROFILE = {
  GK: { gk: 8, pac: -25, sho: -40, pas: -15, dri: -30, def: -30, phy: -5 },
  CB: { gk: -60, pac: -6, sho: -28, pas: -8, dri: -18, def: 8, phy: 8 },
  LB: { gk: -60, pac: 5, sho: -18, pas: 0, dri: -3, def: 2, phy: -2 },
  RB: { gk: -60, pac: 5, sho: -18, pas: 0, dri: -3, def: 2, phy: -2 },
  DM: { gk: -60, pac: -6, sho: -12, pas: 3, dri: -6, def: 6, phy: 5 },
  CM: { gk: -60, pac: -3, sho: -5, pas: 7, dri: 2, def: -3, phy: 0 },
  AM: { gk: -60, pac: 0, sho: 4, pas: 8, dri: 8, def: -22, phy: -8 },
  LW: { gk: -60, pac: 10, sho: 2, pas: 0, dri: 9, def: -25, phy: -10 },
  RW: { gk: -60, pac: 10, sho: 2, pas: 0, dri: 9, def: -25, phy: -10 },
  ST: { gk: -60, pac: 4, sho: 9, pas: -8, dri: 2, def: -32, phy: 2 }
};
FM.ATTRS = ['pac', 'sho', 'pas', 'dri', 'def', 'phy'];

FM.calcOvr = (p, pos) => {
  const w = FM.OVR_W[pos || p.pos]; let s = 0;
  for (const k in w) s += p[k] * w[k];
  return Math.round(s);
};
// smooth age curve (17..36) instead of big steps between ages
const AGE_MUL = [1.5, 1.47, 1.43, 1.4, 1.35, 1.28, 1.22, 1.17, 1.13, 1.09, 1.05, 1.0, 0.94, 0.86, 0.76, 0.64, 0.52, 0.42, 0.33, 0.25];
const valueAt = (p, shift) => {
  let v = 0.4 * mexp((p.ovr - shift - 50) / 8);
  const a = p.age;
  v *= AGE_MUL[Math.max(17, Math.min(36, a)) - 17];
  if (a <= 23 && p.pot > p.ovr) v *= 1 + (p.pot - p.ovr) * 0.02;
  return Math.max(0.05, Math.round(v * 20) / 20);
};
// Real-player careers (ratings ~17 higher): transfer prices drop by 6 points only, wages by the full 17,
// so stars stay expensive but a squad of them is still payable.
FM.calcValue = p => valueAt(p, FM.econShift ? 6 : 0);
// unrounded worth on the wage scale; unlike fees, wages do not fall much with age
FM.calcValueWage = p => 0.4 * mexp((p.ovr - (FM.econShift || 0) - 50) / 17) * (p.age <= 18 ? 0.5 : p.age <= 20 ? 0.7 : p.age <= 22 ? 0.85 : p.age >= 34 ? 0.75 : p.age >= 32 ? 0.9 : 1);
FM.calcWage = p => Math.max(0.02, Math.round(valueAt(p, FM.econShift || 0) * 0.02 * 100) / 100);

FM.fmtM = v => {
  if (v == null) return '-';
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 100) return s + '€' + a.toFixed(0) + 'M';
  if (a >= 10) return s + '€' + a.toFixed(1) + 'M';
  if (a >= 1) return s + '€' + a.toFixed(2) + 'M';
  return s + '€' + Math.round(a * 1000) + 'k';
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
