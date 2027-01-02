(function (G) {
'use strict';
// The 3D stage for the key moments (action.js): footballers, pitch, stadium and light. action_ui.js moves the camera and reads the controls.
// three.min.js, actors.js and textures.js are only fetched when a match needs them.
const FM = G.FM, D = document, { clamp } = FM, { GW, GH, R } = FM.ACTION;
const { sin, cos, atan2, abs, min, max, hypot, PI, floor, sqrt } = Math;
const VER = ((D.currentScript && D.currentScript.src) || '').split('?')[1] || '';
const stage = FM.stage = { V: null }; let T3, DATA, TEX, V = null, lib = null;

// ---------------- loading ----------------
const script = src => new Promise((ok, bad) => { const s = D.createElement('script'); s.src = src + (VER ? '?' + VER : ''); s.onload = ok; s.onerror = () => bad(new Error(src)); D.head.appendChild(s); });
const image = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
function webgl() { try { const c = D.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }
FM.can3D = (() => { let r = null; return () => r == null ? r = webgl() : r; })();
FM.load3D = () => lib || (lib = (FM.can3D() ? Promise.all([G.THREE ? 0 : script('three.min.js'), G.TOUCHLINE_ACTORS ? 0 : script('actors.js'), G.TOUCHLINE_TEXTURES ? 0 : script('textures.js')]) : Promise.reject(new Error('no webgl')))
  .then(async () => { const t = {}; await Promise.all(Object.entries(G.TOUCHLINE_TEXTURES).map(async ([k, v]) => { t[k] = await image(v); })); TEX = t; T3 = G.THREE; DATA = G.TOUCHLINE_ACTORS; return true; }).catch(e => { lib = null; throw e; }));
FM.ready3D = () => !!(T3 && DATA && TEX);

// ---------------- footballer ----------------
const MIR = [0, 1, 2, 5, 6, 3, 4, 10, 11, 12, 7, 8, 9], SKINS = ['#eec3a4', '#dda883', '#bd8259', '#85553a', '#50321f'], HAIRS = ['#15110e', '#2b1c12', '#4b3220', '#7d5a33', '#b58a4c', '#0c0b0b'];
const GAITS = [['idle', 0, 0.5], ['jog', 3.4, 0.86], ['run', 5.2, 1.26], ['sprint', 7, 1.68]];
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), lum = c => { const v = rgb(c); return (v[0] * 299 + v[1] * 587 + v[2] * 114) / 1000; };
const shade = (c, k) => '#' + rgb(c).map(v => Math.round(clamp(v * k, 0, 255)).toString(16).padStart(2, '0')).join(''), rgba = (c, a) => `rgba(${rgb(c).join()},${a})`;
const apart = (a, b) => { const p = rgb(a), q = rgb(b); return hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// One row of the clip: [frame, x, y, z, w, frame, ...]. Writes the value at frame f into out[o..].
function keyed(row, f, n, out, o, mirror, scale) {
  const w = n + 1; let i = 0; const last = row.length - w; while (i < last && row[i + w] <= f) i += w;
  const j = min(i + w, last), a = row[i], b = row[j], k = b > a ? clamp((f - a) / (b - a), 0, 1) : 0;
  let dot = 0; if (n === 4) for (let q = 1; q <= 4; q++) dot += row[i + q] * row[j + q];
  const s = dot < 0 ? -1 : 1; let l = 0;
  for (let q = 0; q < n; q++) { let v = row[i + 1 + q] * (1 - k) + row[j + 1 + q] * k * s; if (mirror && (n === 4 ? q === 1 || q === 2 : q === 0)) v = -v; out[o + q] = v; l += v * v; }
  if (n === 4) { l = sqrt(l) || 1; for (let q = 0; q < 4; q++) out[o + q] /= l; } else for (let q = 0; q < n; q++) out[o + q] *= scale;
}
const P3 = new Float32Array(4);
// Pose = 13 quaternions and the height of the hips.
function pose(name, f, mirror, out) { const c = DATA.clips[name]; for (let j = 0; j < 13; j++) keyed(c.j[mirror ? MIR[j] : j], f, 4, out, j * 4, mirror); keyed(c.p, f, 3, P3, 0, mirror, 0.001); out[52] = P3[1]; }
function mix(a, b, k, out) {
  for (let j = 0; j < 52; j += 4) { let d = 0; for (let q = 0; q < 4; q++) d += a[j + q] * b[j + q]; const s = d < 0 ? -1 : 1; let l = 0; for (let q = 0; q < 4; q++) { const v = a[j + q] * (1 - k) + b[j + q] * k * s; out[j + q] = v; l += v * v; } l = sqrt(l) || 1; for (let q = 0; q < 4; q++) out[j + q] /= l; }
  out[52] = a[52] * (1 - k) + b[52] * k;
}
const geos = {}, HALF = 10; // bones 13 to 22 turn half as far as joints 3 to 12
function bodyGeo(style) {
  if (geos[style]) return geos[style];
  const g = new T3.BufferGeometry(), n = DATA.pos.length / 3, sk = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = {}, put = (j, v) => { if (v > 0.004) w[j] = (w[j] || 0) + v; }; for (let q = 0; q < 3; q++) put(DATA.si[i * 3 + q], DATA.sw[i * 3 + q] / 100);
    // Where two bones share a point, a bone that turns half as far takes it: cloth and skin keep their width in a deep bend.
    for (let c = 3; c < 13; c++) { const p = DATA.parent[c], a = w[c] || 0, b = w[p] || 0; if (!a || !b) continue; const h = 2 * min(a, b); delete w[c]; delete w[p]; put(c, a - h / 2); put(p, b - h / 2); put(HALF + c, h); }
    const t = Object.entries(w).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), s = t.reduce((a, e) => a + e[1], 0); t.forEach((e, q) => { sk[i * 4 + q] = +e[0]; sw[i * 4 + q] = e[1] / s; });
  }
  g.setAttribute('position', new T3.Float32BufferAttribute(DATA.pos.map(v => v / 1000), 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(DATA.nor.map(v => v / 100), 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(DATA.uv.map(v => v / 10000), 2));
  g.setAttribute('skinIndex', new T3.BufferAttribute(sk, 4)); g.setAttribute('skinWeight', new T3.BufferAttribute(sw, 4)); g.setIndex(DATA.body.concat(DATA.hair[style] || []));
  return geos[style] = g;
}
let sd = 7; const sr = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
function speckle(x, a, b, w, h, n, dark, light) { for (let i = 0; i < n; i++) { x.fillStyle = sr() < 0.5 ? dark : light; const s = 1 + sr() * 2.5; x.beginPath(); x.ellipse(a + sr() * w, b + sr() * h, s, s, 0, 0, 7); x.fill(); } }
function paintHead(x, X, Y, W, H, k) { // a cylinder: the face is in the middle; v: 0 neck .. 1 top of the head
  const px = u => X + u * W, py = v => Y + (1 - v) * H, e = W / 266, soft = (u, v, rx, ry, c, a) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); x.save(); x.translate(px(u), py(v)); x.scale(rx * W, ry * H); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); };
  const sk = k.skin, dk = shade(sk, 0.55), red = shade(sk, 0.8), ov = (u, v, rx, ry, c) => { x.fillStyle = c; x.beginPath(); x.ellipse(px(u), py(v), rx * e, ry * e, 0, 0, 7); x.fill(); };
  x.fillStyle = sk; x.fillRect(X, Y, W, H); speckle(x, X, Y, W, H, 260, rgba(dk, 0.05), 'rgba(255,225,200,.05)');
  soft(0.5, 0.2, 0.3, 0.13, dk, 0.55); for (const s of [-1, 1]) { soft(0.5 + s * 0.075, 0.5, 0.05, 0.08, '#c2583f', 0.16); soft(0.5 + s * 0.058, 0.625, 0.045, 0.06, dk, 0.5); soft(0.5 + s * 0.25, 0.56, 0.035, 0.09, dk, 0.45); soft(0.5 + s * 0.13, 0.42, 0.05, 0.14, dk, 0.2); }
  if (k.beard) { for (let i = 0; i < 620; i++) { const a = (sr() - 0.5) * 0.44, v = 0.27 + sr() * 0.24 - abs(a) * 0.02, lip = abs(a) < 0.045 && v > 0.375 && v < 0.425; if (lip || v > 0.46 && abs(a) < 0.13) continue; x.fillStyle = rgba(k.hair, k.beard * 0.6); x.fillRect(px(0.5 + a), py(v), 1.9 * e, 3.4 * e); } }
  soft(0.5, 0.5, 0.014, 0.1, '#ffe9d6', 0.25); soft(0.5 - 0.017, 0.478, 0.011, 0.018, dk, 0.8); soft(0.5 + 0.017, 0.478, 0.011, 0.018, dk, 0.8); soft(0.5, 0.465, 0.03, 0.014, dk, 0.5);
  ov(0.5, 0.404, 11.5, 2.7, shade(sk, 0.62)); ov(0.5, 0.392, 9.5, 2.5, rgba('#b0564c', 0.5)); x.fillStyle = shade(sk, 0.38); x.fillRect(px(0.5) - 11 * e, py(0.4) - 0.6 * e, 22 * e, 1.3 * e);
  for (const s of [-1, 1]) { const u = 0.5 + s * 0.058; ov(u, 0.622, 6.6, 3.1, shade(sk, 0.5)); ov(u, 0.619, 5.8, 2.5, '#efece6'); ov(u, 0.62, 2.5, 2.5, k.eyes); ov(u, 0.62, 1.2, 1.3, '#0a0807'); x.strokeStyle = shade(sk, 0.3); x.lineWidth = 1.3 * e; x.beginPath(); x.ellipse(px(u), py(0.621), 6.4 * e, 3 * e, 0, PI, 2 * PI); x.stroke();
    x.strokeStyle = rgba(k.hair, 0.85); x.lineWidth = 2.6 * e; x.lineCap = 'round'; x.beginPath(); x.moveTo(px(u - s * 0.026), py(0.672)); x.quadraticCurveTo(px(u), py(0.695), px(u + s * 0.03), py(0.668)); x.stroke(); }
  if (k.style !== 'bald') { x.fillStyle = k.hair; for (let i = 0; i < 90; i++) { const u = i / 89, a = abs(u - 0.5), v = a < 0.13 ? 0.8 : a < 0.2 ? 0.8 - (a - 0.13) * 1.7 : a < 0.27 ? 0.66 : 0.66 - (a - 0.27) * 1.5; x.fillRect(px(u) - 2 * e, py(1), 4 * e, (1 - v + (sr() - 0.5) * 0.02) * H); } } else soft(0.5, 0.86, 0.5, 0.2, k.hair, 0.3);
  void red;
}
const wardrobe = new Map(); // painted once for each player and match
function kitOf(k) { const key = [k.id, k.shirt, k.num, k.name].join('|'); let t = wardrobe.get(key); if (!t) { t = kitPicture(k); wardrobe.set(key, t); } return t; }
function kitPicture(k) {
  const S = V.touch ? 512 : 1024, u = S / 700, c = D.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }), box = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a * u, b * u, w * u, h * u); };
  x.fillStyle = k.skin; x.fillRect(0, 0, S, S); box(k.shirt, 0, 0, 700, 300); const trim = k.trim;
  if (k.look === 1) for (const o of [0, 350]) for (let i = 0; i < 5; i++) box(shade(k.shirt, lum(k.shirt) > 128 ? 0.87 : 1.3), o + 82 + i * 42, 0, 20, 300);
  if (k.look === 2) box(trim, 60, 150, 230, 34);
  if (k.look === 0) for (const o of [0, 350]) { const g = x.createLinearGradient(0, 120 * u, 0, 290 * u); g.addColorStop(0, rgba(shade(k.shirt, 0.7), 0)); g.addColorStop(1, rgba(shade(k.shirt, 0.7), 0.6)); x.fillStyle = g; x.fillRect(o * u, 120 * u, 350 * u, 170 * u); }
  for (const o of [0, 350]) { box(trim, o, 0, 9, 110); box(trim, o + 341, 0, 9, 110); box(trim, o + 74, 0, 4, 290); box(trim, o + 272, 0, 4, 290); }
  x.fillStyle = trim; x.beginPath(); x.ellipse(175 * u, 0, 36 * u, 36 * u, 0, 0, 7); x.ellipse(525 * u, 0, 34 * u, 14 * u, 0, 0, 7); x.fill(); x.fillStyle = shade(k.skin, 0.8); x.beginPath(); x.ellipse(175 * u, 0, 29 * u, 28 * u, 0, 0, 7); x.ellipse(525 * u, 0, 28 * u, 8 * u, 0, 0, 7); x.fill();
  box(k.shorts, 0, 287, 700, 112); for (const o of [0, 350]) { box(k.edge, o + 74, 287, 7, 110); box(k.edge, o + 269, 287, 7, 110); } box(k.socks, 0, 399, 380, 127); for (const y of [404, 414]) box(k.edge2, 0, y, 380, 5);
  const ink = lum(k.shirt) > 140 ? '#10161a' : '#ffffff', big = 'px "Big Shoulders Display", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = ink;
  x.font = `800 ${150 * u}${big}`; x.fillText(k.num, 525 * u, 172 * u); x.font = `800 ${34 * u}px Barlow, Arial, sans-serif`; x.fillText(k.name.toUpperCase().slice(0, 12), 525 * u, 74 * u, 180 * u); x.font = `800 ${40 * u}${big}`; x.fillText(k.num, 175 * u, 106 * u);
  x.save(); x.translate(222 * u, 74 * u); x.fillStyle = trim; x.beginPath(); x.moveTo(-11 * u, -12 * u); x.lineTo(11 * u, -12 * u); x.lineTo(11 * u, 3 * u); x.quadraticCurveTo(8 * u, 13 * u, 0, 16 * u); x.quadraticCurveTo(-8 * u, 13 * u, -11 * u, 3 * u); x.fill(); x.fillStyle = k.shirt; x.fillRect(-7 * u, -3 * u, 14 * u, 4 * u); x.restore(); // club badge
  const at = n => { const [l, b, w, h] = DATA.patch[n]; return [l * S, (1 - b - h) * S, w * S, h * S]; };
  for (const n of ['arm', 'knee']) { const r = at(n); x.fillStyle = k.skin; x.fillRect(r[0] - 4, r[1] - 4, r[2] + 8, r[3] + 8); speckle(x, ...r, 200, rgba(shade(k.skin, 0.6), 0.07), 'rgba(255,225,200,.05)'); } if (k.gk) { const r = at('arm'); x.fillStyle = k.shirt; x.fillRect(r[0] - 4, r[1] - 4, r[2] + 8, r[3] * 0.72 + 4); x.fillStyle = '#eef1f0'; x.fillRect(r[0] - 4, r[1] + r[3] * 0.7, r[2] + 8, r[3] * 0.3 + 4); x.fillStyle = '#ff7a3c'; x.fillRect(r[0] - 4, r[1] + r[3] * 0.7, r[2] + 8, r[3] * 0.06); } { const r = at('boot'); x.fillStyle = k.boot; x.fillRect(r[0] - 4, r[1] - 4, r[2] + 8, r[3] + 8); }
  for (const [n, col] of [['skin', k.skin], ['hair', k.hair], ['boot', k.boot], ['sole', '#d8dcd8']]) { const s = DATA.swatch[n]; x.fillStyle = col; x.fillRect((s[0] - 0.045) * S, (1 - s[1] - 0.028) * S, 0.09 * S, 0.056 * S); }
  { const r = at('hair'); x.fillStyle = k.hair; x.fillRect(r[0] - 6, r[1] - 6, r[2] + 12, r[3] + 12); for (let i = 0; i < 320; i++) { const a = r[0] + sr() * r[2], y = r[1] + sr() * r[3], l = (0.15 + sr() * 0.4) * r[3]; x.strokeStyle = sr() < 0.55 ? rgba(shade(k.hair, 0.45), 0.5) : rgba(shade(k.hair, 1.7), 0.3); x.lineWidth = 1.2 + sr() * 1.6; x.beginPath(); x.moveTo(a, y); x.lineTo(a + (sr() - 0.5) * 8, y + l); x.stroke(); } }
  x.globalCompositeOperation = 'multiply'; x.drawImage(TEX.shade, 0, 0, S, S); x.globalCompositeOperation = 'source-over'; { const r = at('head'); x.save(); x.beginPath(); x.rect(...r); x.clip(); paintHead(x, ...r, k); x.restore(); }
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = V.aniso; return t;
}
class Body {
  constructor(a, kit) {
    this.a = a; const style = kit.style === 'bald' ? '' : kit.style, root = this.root = new T3.Group(), bones = this.bones = DATA.offset.map(o => { const b = new T3.Bone(); b.position.set(o[0], o[1], o[2]); return b; });
    DATA.parent.forEach((p, j) => { if (p >= 0) bones[p].add(bones[j]); bones[j].quaternion.set(...DATA.bind[j].map(v => v / 10000)).normalize(); });
    for (let j = 3; j < 13; j++) { const b = bones[HALF + j] = bones[j].clone(false); bones[DATA.parent[j]].add(b); b.rest = bones[j].quaternion.clone(); }
    this.mat = new T3.MeshStandardMaterial({ map: kitOf(kit), normalMap: V.folds, normalScale: new T3.Vector2(0.9, 0.9), roughness: 0.82, envMapIntensity: 0.55 });
    this.mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vMapUv.y > 0.26 && vMapUv.y < 0.42 && vMapUv.x > 0.57) roughnessFactor = 0.95; if (vMapUv.y < 0.25) roughnessFactor = vMapUv.x > 0.45 && vMapUv.x < 0.62 ? 0.32 : 0.56; // boots and skin shine more than cloth'); }; this.mat.customProgramCacheKey = () => 'kit';
    const m = this.mesh = new T3.SkinnedMesh(bodyGeo(style), this.mat); m.frustumCulled = false; m.castShadow = V.shadows; m.receiveShadow = V.shadows; m.add(bones[0]); m.updateMatrixWorld(true); m.bind(new T3.Skeleton(bones)); root.add(m);
    const s = this.blob = new T3.Mesh(V.blobGeo, V.blobMat); s.rotation.x = -PI / 2; s.position.y = 0.03; root.add(s);
    const tall = (a.ep.p.pos === 'GK' ? 1.05 : 1) * (0.97 + (FM.hash(a.id, 'tall') >>> 0) % 7 / 100); root.scale.setScalar(tall);
    this.cur = new Float32Array(53); this.was = new Float32Array(53); this.to = new Float32Array(53); this.tmp = new Float32Array(53); this.bl = 1; this.bd = 0.12; this.ph = ((FM.hash(a.id) >>> 0) % 100) / 50; this.n = 0; this.clip = null; this.sp = 0; pose('idle', 0, false, this.cur);
  }
  gait(dt) {
    const a = this.a, v = hypot(a.vx, a.vz); this.sp += (v - this.sp) * min(1, dt * 10); const s = min(this.sp, 8.2), fwd = v > 0.3 ? (a.vx * sin(a.face) + a.vz * cos(a.face)) / v : 1;
    let i = 0; while (i < 2 && s > GAITS[i + 1][1]) i++; const A = GAITS[i], B = GAITS[i + 1], k = clamp((s - A[1]) / (B[1] - A[1]), 0, 1), stride = A[2] + (B[2] - A[2]) * k;
    this.ph += dt * (s < 0.25 ? 0.5 : max(s, 0.9) / stride) * (fwd < -0.3 ? -1 : 1); this.ph = ((this.ph % 2) + 2) % 2;
    const mir = this.ph >= 1, f = (this.ph % 1) * 24; pose(A[0], f, mir, this.to); if (k > 0.01) { pose(B[0], f, mir, this.tmp); mix(this.to, this.tmp, k, this.to); }
  }
  update(dt) {
    const a = this.a, p = a.play;
    if (p && p.n !== this.n) { this.n = p.n; this.clip = p; this.f = p.from; this.was.set(this.cur); this.bl = 0; this.bd = p.blend || 0.09; }
    if (this.clip) { const c = this.clip, n = DATA.clips[c.name].n; this.f += dt * 100 * c.rate; if (this.f >= n && !c.hold) { this.clip = null; this.was.set(this.cur); this.bl = 0; this.bd = 0.16; } else pose(c.name, min(this.f, n), c.mirror, this.to); }
    if (!this.clip) this.gait(dt);
    if (this.bl < 1) { this.bl = min(1, this.bl + dt / this.bd); const k = this.bl * this.bl * (3 - 2 * this.bl); mix(this.was, this.to, k, this.cur); } else this.cur.set(this.to);
    for (let j = 0; j < 13; j++) this.bones[j].quaternion.set(this.cur[j * 4], this.cur[j * 4 + 1], this.cur[j * 4 + 2], this.cur[j * 4 + 3]);
    for (let j = 3; j < 13; j++) { const q = this.bones[j].quaternion, h = this.bones[HALF + j], r = h.rest, k = q.dot(r) < 0 ? -1 : 1; h.quaternion.set(r.x + q.x * k, r.y + q.y * k, r.z + q.z * k, r.w + q.w * k).normalize(); }
    const up = a.up || 0; this.bones[0].position.y = DATA.offset[0][1] + this.cur[52] + up; this.blob.scale.setScalar(1 - min(0.5, up * 0.5));
    this.root.position.set(a.x, 0, a.z); this.root.rotation.y = a.face;
  }
  free() { this.mesh.skeleton.dispose(); this.mat.dispose(); V.scene.remove(this.root); }
}
const gkShirt = m => ['#f2c94c', '#4fd0ff', '#b6e23a', '#ff8a3c', '#c86bff'].map(c => [c, min(...m.teams.map(t => apart(c, t.color)))]).sort((p, q) => q[1] - p[1])[0][0]; // unlike either team
function kitFor(a, m, kits) {
  const k = kits[a.ep.side], h = FM.hash(a.id, 'look') >>> 0, gk = a.gk, c = gk ? gkShirt(m) : k.shirt, style = ['short01', 'short01', 'medium01', 'short01', 'bald', 'medium01', 'short01', 'long01'][h % 8], skin = [0, 0, 1, 1, 2, 3, 4, 1][(h >>> 4) % 8], hair = skin > 2 ? [0, 0, 5, 1][(h >>> 8) % 4] : (h >>> 8) % 6;
  return { id: a.id, gk, shirt: c, trim: gk ? '#1c2328' : k.trim, shorts: gk ? '#1c2328' : k.shorts, socks: gk ? c : k.socks, edge: gk ? c : k.edge, edge2: gk ? '#1c2328' : k.trim, look: gk ? 0 : k.look, num: a.ep.num || '', name: FM.h.surname(a.ep.name), skin: SKINS[skin], hair: HAIRS[hair], eyes: skin < 2 && h % 3 === 0 ? '#5b86a6' : skin < 2 && h % 3 === 1 ? '#6d7a4a' : '#3b2415', beard: [0, 0.25, 0, 0.5, 0.15, 0, 0.35, 0.7][(h >>> 16) % 8], style, boot: ['#1b1f23', '#eceae4', '#e2483d', '#f2c02e', '#25b6d9'][(h >>> 12) % 5] };
}
function teamKit(T) { const S = FM.S, t = S && S.teams.find(x => x.name === T.name), other = t ? (t.c1.toLowerCase() === T.color.toLowerCase() ? t.c2 : t.c1) : '#ffffff', trim = abs(lum(other) - lum(T.color)) > 40 ? other : lum(T.color) > 140 ? '#14202b' : '#f2f4f2', shorts = lum(T.color) > 200 ? shade(T.color, 0.96) : trim; return { shirt: T.color, trim, shorts, edge: shorts === trim ? T.color : trim, socks: T.color, look: (FM.hash(T.name) >>> 0) % 3 }; }

// ---------------- stadium (built once) ----------------
function picture(w, h, draw, rep, plain) { const c = D.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T3.CanvasTexture(c); if (!plain) t.colorSpace = T3.SRGBColorSpace; t.anisotropy = V.aniso; if (rep) { t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; }
function photo(img, plain) { const t = new T3.Texture(img); if (!plain) t.colorSpace = T3.SRGBColorSpace; t.wrapS = t.wrapT = T3.RepeatWrapping; t.anisotropy = V.aniso; t.needsUpdate = true; return t; }
let rs = 99; const rr = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
// Grass, mowing stripes, worn patches and the white lines are all worked out for each pixel, so they stay sharp under his feet.
const GRASS = `
uniform sampler2D tGrass; uniform vec3 uTint; uniform float uWet; uniform float uLayer; varying vec3 vW;
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
float rim(vec2 p, vec2 c, float r) { return abs(length(p - c) - r); }
float lines(vec2 p) {
  float x = abs(p.x), d = seg(vec2(x, p.y), vec2(0.), vec2(34., 0.)); d = min(d, seg(vec2(x, p.y), vec2(34., 0.), vec2(34., 105.))); d = min(d, seg(vec2(x, p.y), vec2(0., 52.5), vec2(34., 52.5)));
  d = min(d, seg(vec2(x, p.y), vec2(20.16, 0.), vec2(20.16, 16.5))); d = min(d, seg(vec2(x, p.y), vec2(0., 16.5), vec2(20.16, 16.5))); d = min(d, seg(vec2(x, p.y), vec2(9.16, 0.), vec2(9.16, 5.5))); d = min(d, seg(vec2(x, p.y), vec2(0., 5.5), vec2(9.16, 5.5)));
  if (p.y > 16.5) d = min(d, rim(p, vec2(0., 11.), 9.15)); d = min(d, rim(p, vec2(0., 52.5), 9.15)); d = min(d, max(0., length(p - vec2(0., 11.)) - .05)); if (x < 34. && p.y > 0.) d = min(d, rim(vec2(x, p.y), vec2(34., 0.), 1.));
  float f = max(fwidth(p.x), fwidth(p.y)) * .7 + .004; return clamp(.5 + (.06 - d) / f, 0., 1.) * min(1., .12 / f);
}
vec3 turf(vec2 p, float dist) {
  vec3 a = texture2D(tGrass, p / 2.3).rgb, b = texture2D(tGrass, vec2(p.y, -p.x) / 7.1 + .37).rgb, c = texture2D(tGrass, p / 29. + .13).rgb, e = texture2D(tGrass, p.yx / 67.).rgb;
  vec3 g = mix(a, b, .25 + .6 * smoothstep(5., 24., dist)); g *= .62 + 2.6 * c.g * .9 + 1.4 * (e.g - .13);
  float s = smoothstep(-.03, .03, sin(p.y * 3.14159 / 5.5) * .16); g *= mix(vec3(.74, .77, .76), vec3(1.2, 1.17, 1.08), s);
  float n = texture2D(tGrass, p / 5.3 + .7).g + texture2D(tGrass, p / 1.7).g * .5, w = exp(-pow(p.x / 3.6, 2.) - pow((p.y - .9) / 1.9, 2.)) * .95 + exp(-dot(p - vec2(0., 11.), p - vec2(0., 11.)) / 1.3) * .6 + exp(-pow(p.x / 7., 2.) - pow((p.y - 5.) / 4., 2.)) * .22;
  g = mix(g, vec3(.17, .125, .07) * (.6 + 2. * a.g), clamp(w * smoothstep(.1, .34, n) * 1.15, 0., .8)); float l = lines(p); g = mix(g, vec3(.82, .86, .82) * (.66 + 1.9 * a.g), l * .93);
  if (abs(p.x) > 36.5 || p.y < -3.4) g *= .5; float y = dot(g, vec3(.3, .6, .1)); return mix(vec3(y), g, .86) * vec3(.70, .76, .80) * uTint;
}`;
function turfMat(layer) {
  const m = new T3.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, envMapIntensity: 0.25 }); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, V.turf, { uLayer: { value: layer } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GRASS).replace('#include <map_fragment>', `float far = distance(cameraPosition, vW);
${layer ? `if (far > 12.) discard; vec2 bl = texture2D(tGrass, vW.xz / .62).rg; float hgt = bl.g * 2.1 + texture2D(tGrass, vW.zx / .41 + .3).g * 1.3; if (hgt < uLayer * 1.0 + smoothstep(5., 12., far) * 1.2) discard; vec3 tu = turf(vW.xz, far) * (.78 + uLayer * .62);` : 'vec3 tu = turf(vW.xz, far) * mix(.8, 1., smoothstep(5., 12., far));'}
diffuseColor.rgb = tu;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .74, uWet);'); }; m.customProgramCacheKey = () => 'turf' + (layer ? 1 : 0); return m;
}
function people(x, w, h, c1, c2) { // four rows of spectators, feet at the bottom of each row
  const rows = 4, rh = h / rows, n = 34, cw = w / n; for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    if (rr() < 0.1) continue; const q = rr(), c = q < 0.34 ? c1 : q < 0.46 ? c2 : ['#22303b', '#34404b', '#4b5862', '#6d757b', '#2d2a38', '#5a3434', '#31456b', '#1b1f24', '#6b5a3a', '#2f4f45'][floor(rr() * 10)], X = (i + 0.5) * cw + (rr() - 0.5) * 9, base = (r + 1) * rh, top = base - rh * (0.8 + rr() * 0.17), sk = shade(SKINS[floor(rr() * 5)], 0.95), k = 0.62 + rr() * 0.5, up = rr(), sh = top + 30, W = cw * (0.27 + rr() * 0.05);
    const g = x.createLinearGradient(X - W, 0, X + W, 0); g.addColorStop(0, shade(c, k * 0.7)); g.addColorStop(0.45, shade(c, k)); g.addColorStop(1, shade(c, k * 0.55)); x.fillStyle = g;
    x.beginPath(); x.moveTo(X - W * 0.86, base); x.lineTo(X - W, sh + 16); x.quadraticCurveTo(X - W, sh + 2, X - W * 0.45, sh - 3); x.lineTo(X + W * 0.45, sh - 3); x.quadraticCurveTo(X + W, sh + 2, X + W, sh + 16); x.lineTo(X + W * 0.86, base); x.fill(); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(X - W, base - rh * 0.16, W * 2, rh * 0.16); // lap in the shade
    x.lineCap = 'round'; x.lineWidth = 7; for (const s of [-1, 1]) { x.strokeStyle = shade(c, k * 0.8); x.beginPath(); x.moveTo(X + s * W * 0.9, sh + 6); let hx, hy; if (up < 0.13 || up < 0.22 && s > 0) { hx = X + s * W * 1.25; hy = top - 2; x.lineTo(X + s * W * 1.35, sh - 8); } else { hx = X + s * 4; hy = sh + 30; x.lineTo(X + s * W * 1.1, sh + 24); } x.lineTo(hx, hy); x.stroke(); x.fillStyle = sk; x.beginPath(); x.arc(hx, hy, 4, 0, 7); x.fill(); }
    x.fillStyle = shade(sk, 0.7); x.fillRect(X - 4, top + 18, 8, 12); x.fillStyle = sk; x.beginPath(); x.ellipse(X, top + 13, 8.6, 11, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(X + 4, top + 14, 4.4, 10, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(20,10,5,.75)'; x.fillRect(X - 5, top + 11, 3, 2); x.fillRect(X + 2, top + 11, 3, 2); x.fillRect(X - 2.5, top + 19, 5, 1.6);
    const cap = rr(); x.fillStyle = cap < 0.2 ? shade(c1, 0.8) : HAIRS[floor(rr() * 6)]; x.beginPath(); x.ellipse(X, top + 8, 9.4, 8, 0, PI, 2 * PI); x.fill(); if (cap < 0.2) x.fillRect(X - 11, top + 6, 22, 3); else x.fillRect(X - 9.2, top + 6, 2.6, 8);
    if (rr() < 0.3) { x.fillStyle = shade(c1, 0.9); x.fillRect(X - 8, sh - 7, 16, 6); x.fillRect(X + 1, sh - 4, 6, 26); x.fillStyle = shade(c2, 0.9); x.fillRect(X - 3, sh - 7, 5, 6); x.fillRect(X + 1, sh + 8, 6, 6); } // scarf
  }
}
// The classic ball: 12 pentagons among 20 hexagons, with seams.
function ballPicture() {
  const p = (1 + sqrt(5)) / 2, five = [], six = []; for (const a of [-1, 1]) for (const b of [-p, p]) five.push([0, a, b], [a, b, 0], [b, 0, a]); for (const a of [-1, 1]) for (const b of [-1, 1]) { for (const c of [-1, 1]) six.push([a, b, c]); six.push([0, a / p, b * p], [a / p, b * p, 0], [b * p, 0, a / p]); }
  const nrm = v => { const l = hypot(...v); return v.map(q => q / l); }, F = five.map(nrm), H = six.map(nrm);
  return picture(512, 256, (x, w, h) => { const im = x.createImageData(w, h), d = im.data; for (let j = 0; j < h; j++) { const th = (j + 0.5) / h * PI, y = cos(th), q = sin(th); for (let i = 0; i < w; i++) { const ph = (i + 0.5) / w * 2 * PI, X = -cos(ph) * q, Z = sin(ph) * q; let b1 = -1, b2 = -1, pent = false; for (let k = 0; k < 32; k++) { const c = k < 12 ? F[k] : H[k - 12], v = (c[0] * X + c[1] * y + c[2] * Z) - (k < 12 ? 0.0277 : 0); if (v > b1) { b2 = b1; b1 = v; pent = k < 12; } else if (v > b2) b2 = v; }
    const s = clamp((b1 - b2) / 0.012, 0, 1), c = pent ? [22, 26, 34] : [244, 245, 240], o = (j * w + i) * 4; for (let k = 0; k < 3; k++) d[o + k] = c[k] * (pent ? 0.5 + 0.5 * s : 0.45 + 0.55 * s); d[o + 3] = 255; } } x.putImageData(im, 0, 0); });
}
stage.build = function () {
  const canvas = D.createElement('canvas'), touch = matchMedia('(pointer: coarse)').matches, r = new T3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  V = stage.V = { canvas, r, touch, shadows: !touch, scene: new T3.Scene(), cam: new T3.PerspectiveCamera(55, 1, 0.1, 260), pos: new T3.Vector3(), look: new T3.Vector3(), bodies: [], aniso: min(touch ? 4 : 16, r.capabilities.getMaxAnisotropy()), cheer: { value: 0 }, time: { value: 0 } };
  const s = V.scene; r.toneMapping = T3.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = V.shadows; r.shadowMap.type = T3.PCFSoftShadowMap; s.fog = new T3.Fog('#0b141d', 70, 210);
  s.background = picture(8, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#03060b'); g.addColorStop(0.6, '#0a1420'); g.addColorStop(1, '#16242f'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  { // what shiny things reflect: a dark bowl, four banks of lamps and green below
    const e = new T3.Scene(), box = (c, k, sx, sy, sz, x, y, z) => { const m = new T3.Mesh(new T3.BoxGeometry(sx, sy, sz), new T3.MeshBasicMaterial({ color: new T3.Color(c).multiplyScalar(k), side: T3.DoubleSide })); m.position.set(x, y, z); e.add(m); }; box('#1a2733', 1, 60, 40, 60, 0, 10, 0); box('#3c5a42', 0.6, 58, 1, 58, 0, -2, 0); for (const x of [-20, 20]) for (const z of [-20, 20]) box('#fff8ea', 26, 7, 3, 7, x, 22, z); const g = new T3.PMREMGenerator(r); s.environment = g.fromScene(e, 0.03).texture; g.dispose(); }
  s.add(new T3.HemisphereLight('#cfe0f5', '#5a6a58', 0.8)); V.suns = [];
  for (const [x, z, k, cast] of [[-25, 27, 2.0, 1], [27, 22, 1.25, 1], [-28, -22, 0.9, 0], [28, -22, 0.9, 0]]) { const l = new T3.DirectionalLight('#fff4e0', k); l.userData = { x, z }; s.add(l, l.target); V.suns.push(l); if (V.shadows && cast) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); const c = l.shadow.camera; c.left = c.bottom = -16; c.right = c.top = 16; c.near = 5; c.far = 95; l.shadow.bias = -0.0005; l.shadow.normalBias = 0.025; l.shadow.radius = 3; } }
  V.folds = photo(TEX.folds, true); V.turf = { tGrass: { value: photo(TEX.grass) }, uTint: { value: new T3.Color('#ffffff') }, uWet: { value: 0 } };
  const flat = (w, h, m, y) => { const q = new T3.Mesh(new T3.PlaneGeometry(w, h), m); q.rotation.x = -PI / 2; q.position.y = y; q.receiveShadow = V.shadows; s.add(q); return q; }; V.grass = flat(100, 120, turfMat(0), 0); V.grass.position.z = 50;
  V.near = []; if (!touch) for (let i = 1; i <= 3; i++) V.near.push(flat(26, 26, turfMat(i * 0.22 + 0.05), i * 0.01)); // short blades around the camera
  // goal
  const post = new T3.MeshStandardMaterial({ color: '#f4f6f4', roughness: 0.35 }), bar = (x, y, z, len, rot, rad) => { const m = new T3.Mesh(new T3.CylinderGeometry(rad || 0.06, rad || 0.06, len, 16), post); m.position.set(x, y, z); if (rot) m.rotation.z = PI / 2; m.castShadow = V.shadows; s.add(m); return m; };
  bar(-GW - 0.06, GH / 2, 0, GH + 0.12); bar(GW + 0.06, GH / 2, 0, GH + 0.12); bar(0, GH + 0.06, 0, 2 * GW + 0.24, true); for (const k of [-1, 1]) { bar((GW + 0.06) * k, 0.03, -1, 2, false, 0.03).rotation.x = PI / 2; } bar(0, 0.03, -2, 2 * GW + 0.1, true, 0.03);
  const mesh = (w, h) => picture(128, 128, (x, a) => { x.clearRect(0, 0, a, a); x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.beginPath(); for (const q of [0, a]) { x.moveTo(q, 0); x.lineTo(q, a); x.moveTo(0, q); x.lineTo(a, q); } x.stroke(); x.fillStyle = '#fff'; for (const q of [0, a]) for (const z of [0, a]) { x.beginPath(); x.arc(q, z, 8, 0, 7); x.fill(); } }, [w / 0.13, h / 0.13]), net = (pts, w, h, n, q) => { // four corners, subdivided so that it can bulge
    const g = new T3.BufferGeometry(), v = [], u = [], ix = []; for (let j = 0; j <= q; j++) for (let i = 0; i <= n; i++) { const a = i / n, b = j / q, sag = q > 1 ? sin(b * PI) * 0.09 : 0; for (let c = 0; c < 3; c++) v.push((pts[0][c] * (1 - a) + pts[1][c] * a) * (1 - b) + (pts[3][c] * (1 - a) + pts[2][c] * a) * b + (c === 2 ? sag : 0)); u.push(a, b); }
    for (let j = 0; j < q; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } g.setAttribute('position', new T3.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ map: mesh(w, h), color: '#dfe6e4', transparent: true, opacity: 0.62, side: T3.DoubleSide, depthWrite: false })); m.renderOrder = 2; s.add(m); return m; };
  const X = GW + 0.05; V.net = net([[-X, 0, -2], [X, 0, -2], [X, GH, -0.9], [-X, GH, -0.9]], 7.4, 2.7, 24, 10); V.netBase = V.net.geometry.attributes.position.array.slice();
  net([[-X, GH, -0.9], [X, GH, -0.9], [X, GH, 0], [-X, GH, 0]], 7.4, 0.9, 1, 1); for (const k of [-1, 1]) net([[X * k, 0, -2], [X * k, 0, 0], [X * k, GH, 0], [X * k, GH, -0.9]], 1.8, 2.5, 1, 1);
  // corner flags
  for (const k of [-1, 1]) { const p = new T3.Mesh(new T3.CylinderGeometry(0.02, 0.02, 1.5, 8), post); p.position.set(34 * k, 0.75, 0); p.castShadow = V.shadows; s.add(p); const f = new T3.Mesh(new T3.PlaneGeometry(0.42, 0.3), new T3.MeshStandardMaterial({ color: '#ffc233', side: T3.DoubleSide, roughness: 0.8 })); f.position.set(34 * k + 0.21, 1.33, 0); s.add(f); }
  // stands: rows of people on concrete steps, one drawing call for each stand
  const conc = photo(TEX.concrete); V.crowdMat = new T3.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.5, side: T3.DoubleSide }); V.crowdMat.onBeforeCompile = q => { q.uniforms.uCheer = V.cheer; q.uniforms.uTime = V.time; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCheer, uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += abs(sin(uTime * 7. + position.x * 1.9 + position.z * 2.3)) * .32 * uCheer + sin(uTime * 1.3 + position.x * .8 + position.z) * .02;'); };
  const stand = (w, x, z, ry) => {
    const g = new T3.Group(), v = [], u = [], c = [], ix = [], sv = [], su = [], sc = [], si = []; let y = 1.3, d = -2.2, k = 0;
    const quad = (V4, U4, C, pv, pu, pc, pi) => { const o = pv.length / 3; for (let i = 0; i < 4; i++) { pv.push(...V4[i]); pu.push(...U4[i]); pc.push(C, C, C); } pi.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (let t = 0; t < 2; t++) { const n = t ? 15 : 13; for (let i = 0; i < n; i++, k++) { const dark = (t ? 0.42 : 0.66) * (1 - i * 0.022), cell = 8, seg2 = Math.ceil(w / cell); quad([[-w / 2, y - 0.45, d], [w / 2, y - 0.45, d], [w / 2, y, d], [-w / 2, y, d]], [[0, 0], [w / 2, 0], [w / 2, 0.2], [0, 0.2]], dark * 0.15, sv, su, sc, si); quad([[-w / 2, y, d], [w / 2, y, d], [w / 2, y, d - 0.85], [-w / 2, y, d - 0.85]], [[0, 0], [w / 2, 0], [w / 2, 0.4], [0, 0.4]], dark * 0.1, sv, su, sc, si);
        for (let q = 0; q < seg2; q++) { const a = -w / 2 + q * w / seg2, b = a + w / seg2, row = floor(rr() * 4) / 4, off = rr(), C = dark * (0.9 + rr() * 0.15), span = (b - a) / 17.5; quad([[a, y, d - 0.45], [b, y, d - 0.45], [b, y + 1.25, d - 0.45], [a, y + 1.25, d - 0.45]], [[off, row + 0.004], [off + span, row + 0.004], [off + span, row + 0.25], [off, row + 0.25]], C, v, u, c, ix); } y += t ? 0.62 : 0.48; d -= 0.85; } if (!t) { quad([[-w / 2, y - 0.4, d], [w / 2, y - 0.4, d], [w / 2, y + 2.6, d], [-w / 2, y + 2.6, d]], [[0, 0], [w / 3, 0], [w / 3, 1], [0, 1]], 0.13, sv, su, sc, si); y += 2.6; d += 0.3; } }
    quad([[-w / 2, 0, -1.9], [w / 2, 0, -1.9], [w / 2, 1.3, -1.9], [-w / 2, 1.3, -1.9]], [[0, 0], [w / 3, 0], [w / 3, 0.5], [0, 0.5]], 0.2, sv, su, sc, si);
    const geo = (pv, pu, pc, pi) => { const q = new T3.BufferGeometry(); q.setAttribute('position', new T3.Float32BufferAttribute(pv, 3)); q.setAttribute('uv', new T3.Float32BufferAttribute(pu, 2)); q.setAttribute('color', new T3.Float32BufferAttribute(pc, 3)); q.setIndex(pi); return q; };
    g.add(new T3.Mesh(geo(sv, su, sc, si), new T3.MeshBasicMaterial({ map: conc, vertexColors: true, side: T3.DoubleSide })), new T3.Mesh(geo(v, u, c, ix), V.crowdMat));
    const roof = new T3.Mesh(new T3.BoxGeometry(w, 0.5, 20), new T3.MeshBasicMaterial({ color: '#0b131b' })); roof.position.set(0, y + 4, d + 9); g.add(roof); const strip = new T3.Mesh(new T3.BoxGeometry(w, 0.16, 0.3), new T3.MeshBasicMaterial({ color: '#fff3d8', fog: false })); strip.position.set(0, y + 3.7, d + 18.9); g.add(strip); g.position.set(x, 0, z); g.rotation.y = ry; s.add(g);
  };
  stand(96, 0, -5.4, 0); stand(120, -39.5, 50, PI / 2); stand(120, 39.5, 50, -PI / 2); stand(96, 0, 111, PI);
  V.boards = []; const board = (w, x, z, ry) => { const m = new T3.Mesh(new T3.PlaneGeometry(w, 0.95), new T3.MeshBasicMaterial({ color: '#d9d9d9' })); m.position.set(x, 0.5, z); m.rotation.y = ry; s.add(m); const b = new T3.Mesh(new T3.BoxGeometry(w, 1.02, 0.12), new T3.MeshStandardMaterial({ color: '#0c1114', roughness: 0.6 })); b.position.set(x - sin(ry) * 0.08, 0.5, z - cos(ry) * 0.08); b.rotation.y = ry; s.add(b); V.boards.push([m, w]); }; board(74, 0, -4.6, 0); board(90, -38.2, 42, PI / 2); board(90, 38.2, 42, -PI / 2);
  const glow = picture(128, 128, x => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.16, 'rgba(238,245,255,.7)'); g.addColorStop(0.4, 'rgba(200,220,255,.14)'); g.addColorStop(1, 'rgba(190,215,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  for (const [x, z] of [[-40, -30], [40, -30], [-58, 30], [58, 30]]) { const mast = new T3.Mesh(new T3.BoxGeometry(9, 4.4, 0.5), new T3.MeshBasicMaterial({ color: '#10171d' })); mast.position.set(x, 37, z); mast.lookAt(0, 10, 20); s.add(mast); for (let i = 0; i < 8; i++) { const m = new T3.Sprite(new T3.SpriteMaterial({ map: glow, blending: T3.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); m.position.set(x + (i % 4) * 2.1 - 3.1, 36 + floor(i / 4) * 2.1, z + 0.8); m.scale.setScalar(7); s.add(m); } }
  V.blobGeo = new T3.CircleGeometry(0.5, 24); V.blobMat = new T3.MeshBasicMaterial({ map: picture(64, 64, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,10,4,.9)'); g.addColorStop(0.5, 'rgba(0,10,4,.45)'); g.addColorStop(1, 'rgba(0,10,4,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }), transparent: true, opacity: touch ? 0.75 : 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  V.ball = new T3.Mesh(new T3.SphereGeometry(R, 32, 20), new T3.MeshStandardMaterial({ map: ballPicture(), roughness: 0.38, envMapIntensity: 0.8 })); V.ball.castShadow = V.shadows; s.add(V.ball); V.bs = new T3.Mesh(new T3.CircleGeometry(0.19, 20), V.blobMat); V.bs.rotation.x = -PI / 2; V.bs.position.y = 0.032; s.add(V.bs);
  const mark = (c, a, b) => { const m = new T3.Mesh(new T3.RingGeometry(a, b, 48), new T3.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -PI / 2; m.position.y = 0.036; s.add(m); return m; }; V.me = mark('#ffc233', 0.4, 0.45); V.to = mark('#6ab7ff', 0.48, 0.58);
  { const N = 30, q = new T3.BufferGeometry(); q.setAttribute('position', new T3.BufferAttribute(new Float32Array(N * 3), 3)); V.dots = new T3.Points(q, new T3.PointsMaterial({ color: '#ffd25a', map: picture(32, 32, x => { x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 14, 0, 7); x.fill(); }), size: 0.24, transparent: true, opacity: 0.9, alphaTest: 0.1, depthWrite: false, toneMapped: false })); V.dots.frustumCulled = false; V.dots.visible = false; s.add(V.dots); }
  // rain falls in streaks, snow in flakes
  const N = 900, a = new Float32Array(N * 3); for (let i = 0; i < N; i++) { a[i * 3] = (rr() - 0.5) * 30; a[i * 3 + 1] = rr() * 12; a[i * 3 + 2] = -rr() * 26; } const pg = new T3.BufferGeometry(); pg.setAttribute('position', new T3.BufferAttribute(a, 3)); V.snow = new T3.Points(pg, new T3.PointsMaterial({ map: glow, color: '#eaf2fa', size: 0.1, transparent: true, opacity: 0.85, depthWrite: false }));
  const l = new Float32Array(N * 6); for (let i = 0; i < N; i++) { l[i * 6] = l[i * 6 + 3] = a[i * 3]; l[i * 6 + 1] = a[i * 3 + 1]; l[i * 6 + 4] = a[i * 3 + 1] + 0.42; l[i * 6 + 2] = l[i * 6 + 5] = a[i * 3 + 2]; l[i * 6 + 3] += 0.03; } const rg = new T3.BufferGeometry(); rg.setAttribute('position', new T3.BufferAttribute(l, 3)); V.rain = new T3.LineSegments(rg, new T3.LineBasicMaterial({ color: '#cfe0ee', transparent: true, opacity: 0.22, depthWrite: false })); for (const q of [V.snow, V.rain]) { q.frustumCulled = false; s.add(q); }
};
// Both clubs' colours on the seats and boards, the weather on the pitch.
stage.dress = function (m) {
  const key = m.teams.map(t => t.name + t.color).join() + m.weather; if (V.key === key) return; V.key = key; for (const t of wardrobe.values()) t.dispose(); wardrobe.clear(); const [c1, c2] = m.teams.map(t => t.color); rs = 99; const S = FM.S, home = S && S.teams.find(x => x.name === m.teams[0].name);
  if (V.seat) V.seat.dispose(); V.seat = picture(2048, 512, (x, w, h) => people(x, w, h, c1, home ? (home.c1.toLowerCase() === c1.toLowerCase() ? home.c2 : home.c1) : c2), [1, 1]); V.crowdMat.map = V.seat; V.crowdMat.needsUpdate = true;
  const ads = ['TOUCHLINE', m.teams[0].name.toUpperCase(), 'DUGOUT', m.teams[1].name.toUpperCase()];
  if (V.ad) V.ad.dispose(); V.ad = picture(4096, 128, (x, w, h) => { ads.forEach((t, i) => { const a = i * w / 4, col = i === 1 ? c1 : i === 3 ? c2 : i ? '#101c15' : '#ffc233'; x.fillStyle = col; x.fillRect(a, 0, w / 4, h); x.fillStyle = lum(col) > 140 ? '#10161a' : '#ffffff'; x.font = '800 92px "Big Shoulders Display", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, a + w / 8, h / 2 + 4, w / 4 - 60); }); x.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < h; y += 4) x.fillRect(0, y, w, 1); for (let q = 0; q < w; q += 4) x.fillRect(q, 0, 1, h); }, [1, 1]);
  for (const [q, w] of V.boards) { const t = V.ad.clone(); t.repeat.set(w / 30, 1); t.needsUpdate = true; if (q.material.map) q.material.map.dispose(); q.material.map = t; q.material.needsUpdate = true; }
  const w = m.weather; V.turf.uTint.value.set(w === 'rain' ? '#c8d4c6' : w === 'heat' ? '#fff0c4' : '#ffffff'); if (w === 'snow') V.turf.uTint.value.setRGB(1.5, 1.62, 1.9); V.turf.uWet.value = w === 'rain' ? 1 : 0; V.rain.visible = w === 'rain'; V.snow.visible = w === 'snow';
};
stage.weather = function (dt) {
  const q = V.rain.visible ? V.rain : V.snow.visible ? V.snow : null; if (!q) return; const p = q.geometry.attributes.position, a = p.array, v = q === V.rain ? 17 : 1.5, n = q === V.rain ? 6 : 3; for (let i = 1; i < a.length; i += n) { const d = a[i] - v * dt < 0 ? 12 - v * dt : -v * dt; a[i] += d; if (n === 6) a[i + 3] += d; } p.needsUpdate = true; q.position.set(V.cam.position.x, 0, V.cam.position.z - 2.5);
};
stage.cast = (act, match) => { const kits = match.teams.map(teamKit); sd = 7; V.bodies = act.all.filter(a => a.z < 62).map(a => { const b = new Body(a, kitFor(a, match, kits)); V.scene.add(b.root); return b; }); V.net.geometry.attributes.position.array.set(V.netBase); V.net.geometry.attributes.position.needsUpdate = true; V.cheer.value = 0; };
// Built and compiled while the teams walk out, so that the first chance starts without a hitch.
stage.warm = m => { if (!FM.ready3D()) return; if (!V) stage.build(); stage.dress(m);
  const kits = m.teams.map(teamKit), all = m.teams.flatMap(t => t.players.filter(p => p.onPitch)), next = () => { const ep = all.pop(); if (!ep || FM.actionOn() || m.state === 'ended') return; const t = kitOf(kitFor({ ep, id: ep.id, gk: ep.role === 'GK' }, m, kits)); if (V.r.initTexture) V.r.initTexture(t); setTimeout(next, 60); }; setTimeout(next, 200); // one shirt at a time, between two frames of the match
  if (V.warm) return; V.warm = true; const ep = m.teams[0].players.find(p => p.onPitch); if (!ep) return; const b = new Body({ ep, id: ep.id, gk: false, x: 0, z: 9, vx: 0, vz: 0, face: 0 }, kitFor({ ep, id: ep.id, gk: false }, m, m.teams.map(teamKit))); V.scene.add(b.root); b.update(0.01); V.r.setSize(64, 36); V.cam.position.set(0, 2, 20); V.cam.lookAt(0, 1, 0); V.cam.updateMatrixWorld(); V.r.render(V.scene, V.cam); b.free(); };
stage.light = (x, z) => { for (const l of V.suns) { l.target.position.set(x, 0, z); l.position.set(x + l.userData.x, 36, z + l.userData.z); } for (const q of V.near) { q.position.x = Math.round(V.cam.position.x); q.position.z = Math.round(V.cam.position.z - 8); } };
stage.dots = pts => { V.dots.visible = !!(pts && pts.length); if (!V.dots.visible) return; const p = V.dots.geometry.attributes.position; pts.forEach((q, i) => p.setXYZ(i, q[0], q[1], q[2])); V.dots.geometry.setDrawRange(0, pts.length); p.needsUpdate = true; };
stage.T3 = () => T3; void atan2; void max;
})(window);
