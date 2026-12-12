#!/usr/bin/env node
// Converts the open transfermarkt-datasets "players.csv" (or players.csv.gz) into a Touchline player file.
//
//   node tools/convert-transfermarkt.js players.csv.gz out.json [--leagues GB1,ES1,L1,IT1,FR1,TR1] [--top 1500] [--season 2025] [--name "My league"]
//
// Dataset: https://github.com/dcaribou/transfermarkt-datasets (CC0). It has market values, not skill ratings,
// so the rating (ovr) is estimated from market value and age. The output file is meant for your own use:
// load it in the game's New career screen. Please do not publish real-player data in a public repository.
'use strict';
const fs = require('fs'), zlib = require('zlib');

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f.length || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const SUB = { 'goalkeeper': 'GK', 'centre-back': 'CB', 'left-back': 'LB', 'right-back': 'RB', 'defensive midfield': 'DM', 'central midfield': 'CM', 'attacking midfield': 'AM',
  'left midfield': 'LW', 'right midfield': 'RW', 'left winger': 'LW', 'right winger': 'RW', 'second striker': 'AM', 'centre-forward': 'ST', 'sweeper': 'CB' };
const GROUP = { goalkeeper: 'GK', defender: 'CB', midfield: 'CM', attack: 'ST' };
const mapPos = (sub, grp) => SUB[(sub || '').trim().toLowerCase()] || GROUP[(grp || '').trim().toLowerCase()] || null;

// market value (EUR millions) -> rating on Touchline's scale (piecewise linear between anchors)
const ANCHORS = [[0.05, 46], [0.25, 55], [0.6, 60], [1.5, 65], [4, 70], [10, 75], [25, 80], [60, 85], [120, 89], [200, 92]];
function valueToOvr(m) {
  if (m <= ANCHORS[0][0]) return ANCHORS[0][1];
  for (let i = 1; i < ANCHORS.length; i++) if (m <= ANCHORS[i][0]) {
    const [x0, y0] = ANCHORS[i - 1], [x1, y1] = ANCHORS[i];
    return y0 + (y1 - y0) * (Math.log(m) - Math.log(x0)) / (Math.log(x1) - Math.log(x0));
  }
  return ANCHORS[ANCHORS.length - 1][1];
}

function convert(csv, opt = {}) {
  const rows = parseCSV(csv); const head = rows.shift().map(h => h.trim().toLowerCase());
  const col = n => head.indexOf(n);
  const C = { name: col('name'), sub: col('sub_position'), pos: col('position'), dob: col('date_of_birth'), val: col('market_value_in_eur'), lg: col('current_club_domestic_competition_id'), last: col('last_season') };
  if (C.name < 0 || C.val < 0 || (C.sub < 0 && C.pos < 0)) throw new Error('Unexpected columns. Need: name, position/sub_position, market_value_in_eur (from transfermarkt-datasets players.csv).');
  const now = opt.now ? new Date(opt.now) : new Date(), leagues = opt.leagues && opt.leagues.length ? new Set(opt.leagues.map(s => s.toUpperCase())) : null;
  const season = opt.season || (now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1);
  const players = [];
  for (const r of rows) {
    if (r.length < head.length - 2) continue;
    const valM = (parseFloat(r[C.val]) || 0) / 1e6; if (valM <= 0) continue;
    if (C.last >= 0 && r[C.last] && +r[C.last] < season - 1) continue;           // retired / inactive
    if (leagues && C.lg >= 0 && !leagues.has((r[C.lg] || '').toUpperCase())) continue;
    const pos = mapPos(C.sub >= 0 ? r[C.sub] : '', C.pos >= 0 ? r[C.pos] : ''); if (!pos) continue;
    const dob = new Date(r[C.dob]); const age = isNaN(dob) ? 25 : Math.floor((now - dob) / 31557600000);
    if (age < 15 || age > 45) continue;
    let base = valueToOvr(valM), ovr = base, pot = base;
    if (age <= 22) ovr = base - (23 - age) * 1.6;        // young players' value includes potential
    else if (age >= 31) ovr = base + Math.min(6, (age - 30) * 0.9); // old players' value is discounted for age
    ovr = Math.max(40, Math.min(94, Math.round(ovr))); pot = Math.max(ovr, Math.min(96, Math.round(pot)));
    players.push({ name: r[C.name], age, pos, ovr, pot: age <= 23 ? pot : ovr, _v: valM });
  }
  players.sort((a, b) => b._v - a._v);
  const top = players.slice(0, opt.top || 1500).map(({ _v, ...p }) => p);
  return { format: 'touchline-pool', version: 1, name: opt.name || 'Transfermarkt ' + now.toISOString().slice(0, 7), players: top };
}
module.exports = { convert, parseCSV, valueToOvr };

if (require.main === module) {
  const a = process.argv.slice(2), flag = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a.splice(i, 2)[1] : d; };
  const leagues = flag('leagues', ''), top = +flag('top', 1500), season = flag('season'), name = flag('name');
  const [inp, out] = a;
  if (!inp || !out) { console.error('usage: node tools/convert-transfermarkt.js players.csv[.gz] out.json [--leagues GB1,ES1] [--top 1500] [--season 2025] [--name "..."]'); process.exit(1); }
  let buf = fs.readFileSync(inp); if (inp.endsWith('.gz')) buf = zlib.gunzipSync(buf);
  const res = convert(buf.toString('utf8'), { leagues: leagues ? leagues.split(',') : null, top, season: season ? +season : undefined, name });
  fs.writeFileSync(out, JSON.stringify(res));
  const by = {}; for (const p of res.players) by[p.pos] = (by[p.pos] || 0) + 1;
  console.log('wrote', out, res.players.length, 'players', JSON.stringify(by));
}
