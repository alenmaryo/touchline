(function (G) {
'use strict';
// Optional "real players" pool. The game ships with fictional players only; a player can load a JSON file
// (see tools/convert-transfermarkt.js) and new careers then fill the fictional clubs with those names.
const FM = G.FM;
const KEY = 'touchline-pool-v1';
const POS = new Set(['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST']);
const ALIAS = { LM: 'LW', RM: 'RW', SS: 'AM', CF: 'ST', FW: 'ST', F: 'ST', M: 'CM', MF: 'CM', D: 'CB', DF: 'CB', CD: 'CB', WB: 'LB', LWB: 'LB', RWB: 'RB', CDM: 'DM', CAM: 'AM' };
const MAX_ROWS = 6000, KEEP = 3000, MIN_OK = 60;
FM.pool = null;

function cleanName(s) {
  if (typeof s !== 'string') return '';
  s = s.replace(/[^\p{L}\p{M}\s.'’-]/gu, '').replace(/\s+/g, ' ').trim();
  return s.length >= 2 ? s.slice(0, 30) : '';
}

// Validates untrusted JSON; returns { ok, pool, rejected } or { ok:false, error }.
FM.poolValidate = function (obj) {
  if (!obj || obj.format !== 'touchline-pool' || obj.version !== 1 || !Array.isArray(obj.players)) return { ok: false, error: 'Not a Touchline player file (format "touchline-pool", version 1).' };
  const rows = obj.players.slice(0, MAX_ROWS), best = new Map(); let rejected = obj.players.length - rows.length;
  for (const r of rows) {
    const name = cleanName(r && r.name);
    let pos = r && typeof r.pos === 'string' ? r.pos.toUpperCase() : ''; pos = ALIAS[pos] || pos;
    const ovr = Math.round(+r.ovr), age = r.age == null ? 25 : Math.round(+r.age);
    if (!name || !POS.has(pos) || !(ovr >= 30 && ovr <= 97) || !(age >= 15 && age <= 45)) { rejected++; continue; }
    const pot = r.pot == null ? ovr : Math.min(99, Math.max(ovr, Math.round(+r.pot) || ovr));
    const key = name.toLowerCase(), prev = best.get(key);
    if (!prev || prev.ovr < ovr) best.set(key, { name, age, pos, ovr, pot });
  }
  const players = [...best.values()].sort((a, b) => b.ovr - a.ovr).slice(0, KEEP);
  if (players.length < MIN_OK) return { ok: false, error: 'Need at least ' + MIN_OK + ' valid players (found ' + players.length + ').' };
  const name = typeof obj.name === 'string' ? obj.name.replace(/[<>&"]/g, '').slice(0, 40) : 'Custom players';
  return { ok: true, pool: { name, players }, rejected };
};
FM.poolSet = function (obj) {
  const v = FM.poolValidate(obj); if (!v.ok) return v;
  FM.pool = v.pool;
  try { localStorage.setItem(KEY, JSON.stringify({ format: 'touchline-pool', version: 1, name: v.pool.name, players: v.pool.players })); } catch (e) { v.notSaved = true; }
  return v;
};
FM.poolLoad = function () {
  try { const j = localStorage.getItem(KEY); if (!j) return false; const v = FM.poolValidate(JSON.parse(j)); if (v.ok) { FM.pool = v.pool; return true; } } catch (e) { /* ignore */ }
  return false;
};
FM.poolClear = function () { FM.pool = null; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } };

// Decides which real player fills which squad slot of which fictional club.
// Better players go to stronger clubs; their rating is blended with the club's target so league balance is kept.
FM.poolDraft = function (teams, plan) {
  const { randn, rint, pick } = FM;
  const byPos = {}; for (const p of FM.pool.players) (byPos[p.pos] = byPos[p.pos] || []).push({ ...p, s: p.ovr + randn() * 0.8 });
  const slots = {}, leftover = [];
  for (const [pos, n] of plan) {
    const want = [];
    teams.forEach((t, i) => { for (let k = 0; k < n; k++) want.push({ i, k, target: (k === 0 ? t.q + 2.5 : t.q - 5) + randn() * 0.5 }); });
    want.sort((a, b) => b.target - a.target);
    const list = (byPos[pos] || []).sort((a, b) => b.s - a.s);
    const m = Math.min(want.length, list.length), chosen = list.slice(0, m);
    leftover.push(...list.slice(m));
    if (!m) continue;
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length, sd = (a, mu) => Math.sqrt(mean(a.map(x => (x - mu) ** 2))) || 1;
    const rs = chosen.map(c => c.ovr), ts = want.slice(0, m).map(w => w.target), mr = mean(rs), mt = mean(ts);
    const scale = Math.min(1.5, sd(ts, mt) / sd(rs, mr));
    for (let j = 0; j < m; j++) {
      const c = chosen[j], w = want[j];
      const q = 0.55 * w.target + 0.45 * (mt + (c.ovr - mr) * scale);
      slots[w.i + ':' + pos + ':' + w.k] = { name: c.name, age: c.age, q: Math.max(38, Math.min(92, Math.round(q))), pot: c.pot - c.ovr };
    }
  }
  leftover.sort(() => Math.random() - 0.5);
  return { slots, leftover };
};
FM.poolLoad();
})(typeof globalThis !== 'undefined' ? globalThis : window);
