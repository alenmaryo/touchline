(function (G) {
'use strict';
// Draws action.js in 3D from behind the player and reads keyboard, mouse and touch.
// three.min.js and actors.js are only fetched when a match needs them.
const FM = G.FM, UI = FM.UI, D = document, esc = FM.esc, { clamp } = FM, { GW, GH, R } = FM.ACTION;
const { sin, cos, atan2, abs, min, max, hypot, PI, exp, floor } = Math;
const VER = ((D.currentScript && D.currentScript.src) || '').split('?')[1] || '';
let T3, DATA, lib = null, V = null, run = null;

// ---------------- loading ----------------
const script = src => new Promise((ok, bad) => { const s = D.createElement('script'); s.src = src + (VER ? '?' + VER : ''); s.onload = ok; s.onerror = () => bad(new Error(src)); D.head.appendChild(s); });
function webgl() { try { const c = D.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }
FM.can3D = (() => { let r = null; return () => r == null ? r = webgl() : r; })();
FM.load3D = () => lib || (lib = (FM.can3D() ? Promise.all([G.THREE ? 0 : script('three.min.js'), G.TOUCHLINE_ACTORS ? 0 : script('actors.js')]) : Promise.reject(new Error('no webgl'))).then(() => { T3 = G.THREE; DATA = G.TOUCHLINE_ACTORS; return true; }).catch(e => { lib = null; throw e; }));
FM.ready3D = () => !!(T3 && DATA);

// ---------------- footballer ----------------
const MIR = [0, 1, 2, 5, 6, 3, 4, 10, 11, 12, 7, 8, 9], SKINS = ['#f0cdb2', '#e3b894', '#c99368', '#96623f', '#5f3b25'], HAIRS = ['#15110e', '#2b1c12', '#4b3220', '#7d5a33', '#c9a05c', '#0c0b0b'];
const GAITS = [['idle', 0, 0.5], ['jog', 3.4, 0.86], ['run', 5.2, 1.26], ['sprint', 7, 1.68]];
const lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return (v[0] * 299 + v[1] * 587 + v[2] * 114) / 1000; };
const shade = (c, k) => '#' + [1, 3, 5].map(i => Math.round(clamp(parseInt(c.slice(i, i + 2), 16) * k, 0, 255)).toString(16).padStart(2, '0')).join('');
// One row of the clip: [frame, x, y, z, w, frame, ...]. Writes the quaternion at frame f into out[o..o+3].
function keyed(row, f, n, out, o, mirror, scale) {
  const w = n + 1; let i = 0; const last = row.length - w; while (i < last && row[i + w] <= f) i += w;
  const j = min(i + w, last), a = row[i], b = row[j], k = b > a ? clamp((f - a) / (b - a), 0, 1) : 0;
  let dot = 0; if (n === 4) for (let q = 1; q <= 4; q++) dot += row[i + q] * row[j + q];
  const s = dot < 0 ? -1 : 1; let l = 0;
  for (let q = 0; q < n; q++) { let v = row[i + 1 + q] * (1 - k) + row[j + 1 + q] * k * s; if (mirror && (n === 4 ? q === 1 || q === 2 : q === 0)) v = -v; out[o + q] = v; l += v * v; }
  if (n === 4) { l = Math.sqrt(l) || 1; for (let q = 0; q < 4; q++) out[o + q] /= l; } else for (let q = 0; q < n; q++) out[o + q] *= scale;
}
const P3 = new Float32Array(4);
// Pose = 13 quaternions and the height of the hips.
function pose(name, f, mirror, out) { const c = DATA.clips[name]; for (let j = 0; j < 13; j++) keyed(c.j[mirror ? MIR[j] : j], f, 4, out, j * 4, mirror); keyed(c.p, f, 3, P3, 0, mirror, 0.001); out[52] = P3[1]; }
function mix(a, b, k, out) {
  for (let j = 0; j < 52; j += 4) { let d = 0; for (let q = 0; q < 4; q++) d += a[j + q] * b[j + q]; const s = d < 0 ? -1 : 1; let l = 0; for (let q = 0; q < 4; q++) { const v = a[j + q] * (1 - k) + b[j + q] * k * s; out[j + q] = v; l += v * v; } l = Math.sqrt(l) || 1; for (let q = 0; q < 4; q++) out[j + q] /= l; }
  out[52] = a[52] * (1 - k) + b[52] * k;
}
const geos = {};
function bodyGeo(style) {
  if (geos[style]) return geos[style];
  const g = new T3.BufferGeometry(), n = DATA.pos.length / 3, sk = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { sk[i * 4] = DATA.si[i * 2]; sk[i * 4 + 1] = DATA.si[i * 2 + 1]; sw[i * 4] = DATA.sw[i * 2] / 100; sw[i * 4 + 1] = DATA.sw[i * 2 + 1] / 100; }
  g.setAttribute('position', new T3.Float32BufferAttribute(DATA.pos.map(v => v / 1000), 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(DATA.nor.map(v => v / 100), 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(DATA.uv.map(v => v / 10000), 2));
  g.setAttribute('skinIndex', new T3.BufferAttribute(sk, 4)); g.setAttribute('skinWeight', new T3.BufferAttribute(sw, 4)); g.setIndex(DATA.body.concat(DATA.hair[style] || []));
  return geos[style] = g;
}
function kitPicture(k) {
  const S = 512, u = S / 700, c = D.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), box = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a * u, b * u, w * u, h * u); };
  box(k.shirt, 0, 0, 700, 300); const trim = k.trim;
  for (const o of [0, 350]) { box(trim, o, 0, 9, 110); box(trim, o + 341, 0, 9, 110); }
  if (k.look === 1) for (const o of [0, 350]) for (let i = 0; i < 4; i++) box(shade(k.shirt, lum(k.shirt) > 128 ? 0.86 : 1.35), o + 88 + i * 50, 0, 24, 300);
  if (k.look === 2) box(trim, 60, 150, 230, 34);
  x.fillStyle = trim; x.beginPath(); x.ellipse(175 * u, 0, 34 * u, 34 * u, 0, 0, 7); x.ellipse(525 * u, 0, 32 * u, 12 * u, 0, 0, 7); x.fill();
  box(k.shorts, 0, 287, 700, 112); box(trim, 74, 287, 6, 110); box(trim, 270, 287, 6, 110); box(k.socks, 0, 399, 380, 127); box(trim, 0, 399, 380, 16);
  const ink = lum(k.shirt) > 140 ? '#10161a' : '#ffffff'; x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 ${150 * u}px "Big Shoulders Display", Impact, sans-serif`; x.fillText(k.num, 525 * u, 172 * u); x.font = `800 ${38 * u}px Barlow, Arial, sans-serif`; x.fillText(k.name.toUpperCase().slice(0, 12), 525 * u, 76 * u, 190 * u);
  x.font = `800 ${46 * u}px "Big Shoulders Display", Impact, sans-serif`; x.fillText(k.num, 175 * u, 112 * u);
  const sw = (n, col) => { const s = DATA.swatch[n]; x.fillStyle = col; x.fillRect((s[0] - 0.06) * S, (1 - s[1] - 0.06) * S, 0.12 * S, 0.12 * S); }; sw('skin', k.skin); sw('hair', k.hair); sw('boot', k.boot); sw('sole', '#d8dcd8');
  const [fx, fy, fw, fh] = DATA.face, X = v => (fx + fw * v) * S, Y = v => (1 - fy - fh * v) * S; // v: 0 chin .. 1 top of the head
  x.fillStyle = k.skin; x.fillRect(X(-0.1), Y(1.1), fw * 1.2 * S, fh * 1.2 * S); x.fillStyle = k.hair; if (k.style !== 'bald') x.fillRect(X(-0.1), Y(1.1), fw * 1.2 * S, fh * 0.24 * S);
  for (const s of [0.34, 0.66]) { x.fillStyle = '#f4f4f0'; x.fillRect(X(s) - 5, Y(0.56) - 2, 10, 5); x.fillStyle = '#1a1512'; x.fillRect(X(s) - 2, Y(0.56) - 2, 4, 5); x.fillStyle = k.hair; x.fillRect(X(s) - 6, Y(0.63), 12, 2.5); }
  x.fillStyle = shade(k.skin, 0.72); x.fillRect(X(0.5) - 2.5, Y(0.5), 5, 8); x.fillStyle = shade(k.skin, 0.6); x.fillRect(X(0.5) - 7, Y(0.27), 14, 3);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 4; return t;
}
class Body {
  constructor(a, kit) {
    this.a = a; const style = kit.style === 'bald' ? '' : kit.style, root = this.root = new T3.Group(), bones = this.bones = DATA.offset.map(o => { const b = new T3.Bone(); b.position.set(o[0], o[1], o[2]); return b; });
    DATA.parent.forEach((p, j) => { if (p >= 0) bones[p].add(bones[j]); DATA.bind[j] && bones[j].quaternion.set(...DATA.bind[j].map(v => v / 10000)).normalize(); });
    this.mat = new T3.MeshLambertMaterial({ map: kitPicture(kit) }); const m = this.mesh = new T3.SkinnedMesh(bodyGeo(style), this.mat); m.frustumCulled = false; m.castShadow = V.shadows; m.add(bones[0]); m.updateMatrixWorld(true); m.bind(new T3.Skeleton(bones)); root.add(m);
    if (!V.shadows) { const s = new T3.Mesh(V.blobGeo, V.blobMat); s.rotation.x = -PI / 2; s.position.y = 0.012; root.add(s); }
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
    if (p && p.n !== this.n) { this.n = p.n; this.clip = p; this.f = p.from; this.was.set(this.cur); this.bl = 0; this.bd = 0.09; }
    if (this.clip) { const c = this.clip, n = DATA.clips[c.name].n; this.f += dt * 100 * c.rate; if (this.f >= n && !c.hold) { this.clip = null; this.was.set(this.cur); this.bl = 0; this.bd = 0.16; } else pose(c.name, min(this.f, n), c.mirror, this.to); }
    if (!this.clip) this.gait(dt);
    if (this.bl < 1) { this.bl = min(1, this.bl + dt / this.bd); const k = this.bl * this.bl * (3 - 2 * this.bl); mix(this.was, this.to, k, this.cur); } else this.cur.set(this.to);
    for (let j = 0; j < 13; j++) this.bones[j].quaternion.set(this.cur[j * 4], this.cur[j * 4 + 1], this.cur[j * 4 + 2], this.cur[j * 4 + 3]);
    this.bones[0].position.y = DATA.offset[0][1] + this.cur[52];
    this.root.position.set(a.x, 0, a.z); this.root.rotation.y = a.face;
  }
  free() { this.mesh.skeleton.dispose(); this.mat.map.dispose(); this.mat.dispose(); V.scene.remove(this.root); }
}

// ---------------- stadium (built once) ----------------
function picture(w, h, draw, rep) { const c = D.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; }
let rs = 99; const rr = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
function build() {
  const canvas = D.createElement('canvas'), touch = matchMedia('(pointer: coarse)').matches, r = new T3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  V = { canvas, r, touch, shadows: !touch, scene: new T3.Scene(), cam: new T3.PerspectiveCamera(55, 1, 0.1, 260), pos: new T3.Vector3(), look: new T3.Vector3(), bodies: [] };
  const s = V.scene; s.background = new T3.Color('#070d14'); s.fog = new T3.Fog('#0a131b', 60, 170); r.shadowMap.enabled = V.shadows; r.shadowMap.type = T3.PCFSoftShadowMap;
  s.add(V.hemi = new T3.HemisphereLight('#dfe9ff', '#3f6b4a', 1.55)); const sun = V.sun = new T3.DirectionalLight('#fff6e2', 2.1); sun.position.set(-22, 38, 26); s.add(sun, sun.target);
  if (V.shadows) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.near = 5; c.far = 90; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; }
  // grass: mown stripes with a fine grain, lines on top
  const turf = picture(512, 512, (x, w, h) => { x.fillStyle = '#2c7a41'; x.fillRect(0, 0, w, h / 2); x.fillStyle = '#348a4b'; x.fillRect(0, h / 2, w, h / 2); for (let i = 0; i < 15000; i++) { x.fillStyle = `rgba(${rr() < 0.5 ? '12,48,22' : '122,190,110'},${0.05 + rr() * 0.12})`; x.fillRect(rr() * w, rr() * h, 1 + rr() * 1.5, 2 + rr() * 5); } }, [8, 8]);
  const grass = V.grass = new T3.Mesh(new T3.PlaneGeometry(88, 88), new T3.MeshLambertMaterial({ map: turf })); grass.rotation.x = -PI / 2; grass.position.set(0, 0, 36); grass.receiveShadow = true; s.add(grass);
  const white = new T3.MeshBasicMaterial({ color: '#e6efe6', transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const line = (x0, z0, x1, z1) => { const m = new T3.Mesh(new T3.PlaneGeometry(abs(x1 - x0) || 0.12, abs(z1 - z0) || 0.12), white); m.rotation.x = -PI / 2; m.position.set((x0 + x1) / 2, 0.006, (z0 + z1) / 2); s.add(m); };
  line(-34, 0, 34, 0); for (const k of [-1, 1]) { line(34 * k, 0, 34 * k, 80); line(20.16 * k, 0, 20.16 * k, 16.5); line(9.16 * k, 0, 9.16 * k, 5.5); } line(-20.16, 16.5, 20.16, 16.5); line(-9.16, 5.5, 9.16, 5.5); line(-34, 52.5, 34, 52.5);
  const ring = (rad, x, z, from, len, w) => { const m = new T3.Mesh(new T3.RingGeometry(rad - (w || 0.12), rad, 64, 1, from, len), white); m.rotation.x = -PI / 2; m.position.set(x, 0.006, z); s.add(m); };
  ring(9.15, 0, 11, -PI / 2 - 0.9273, 1.8546); ring(0.2, 0, 11, 0, 7, 0.2); ring(9.15, 0, 52.5, 0, 7); ring(1, -34, 0, -PI / 2, PI / 2); ring(1, 34, 0, PI, PI / 2);
  // goal
  const post = new T3.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555' }), bar = (x, y, z, len, rot) => { const m = new T3.Mesh(new T3.CylinderGeometry(0.06, 0.06, len, 12), post); m.position.set(x, y, z); if (rot) m.rotation.z = PI / 2; m.castShadow = V.shadows; s.add(m); };
  bar(-GW - 0.06, GH / 2, 0, GH + 0.12); bar(GW + 0.06, GH / 2, 0, GH + 0.12); bar(0, GH + 0.06, 0, 2 * GW + 0.24, true);
  const mesh = (w, h) => picture(64, 64, (x, a, b) => { x.clearRect(0, 0, a, b); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 5; x.strokeRect(0, 0, a, b); }, [w / 0.2, h / 0.2]), net = (pts, w, h, n, q) => { // four corners, subdivided so that it can bulge
    const g = new T3.BufferGeometry(), v = [], u = [], ix = []; for (let j = 0; j <= q; j++) for (let i = 0; i <= n; i++) { const a = i / n, b = j / q; for (let c = 0; c < 3; c++) v.push((pts[0][c] * (1 - a) + pts[1][c] * a) * (1 - b) + (pts[3][c] * (1 - a) + pts[2][c] * a) * b); u.push(a, b); }
    for (let j = 0; j < q; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } g.setAttribute('position', new T3.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ map: mesh(w, h), transparent: true, opacity: 0.5, side: T3.DoubleSide, depthWrite: false })); s.add(m); return m; };
  const X = GW + 0.05; V.net = net([[-X, 0, -2], [X, 0, -2], [X, GH, -0.9], [-X, GH, -0.9]], 7.4, 2.7, 24, 10); V.netBase = V.net.geometry.attributes.position.array.slice();
  net([[-X, GH, -0.9], [X, GH, -0.9], [X, GH, 0], [-X, GH, 0]], 7.4, 0.9, 1, 1); for (const k of [-1, 1]) net([[X * k, 0, -2], [X * k, 0, 0], [X * k, GH, 0], [X * k, GH, -0.9]], 1.8, 2.5, 1, 1);
  // stands, boards, floodlights
  const crowd = V.crowd = (w, h) => picture(512, 256, (x, a, b) => { x.fillStyle = '#0c141b'; x.fillRect(0, 0, a, b); for (let y = 0; y < 16; y++) for (let i = 0; i < 52; i++) { if (rr() < 0.1) continue; const q = rr(), c = q < 0.3 ? V.c1 || '#8a97a3' : q < 0.42 ? V.c2 || '#c9d1d6' : ['#26323c', '#3a4650', '#55606a', '#7c868c', '#2b2a35'][floor(rr() * 5)]; const px = i * 9.9 + (y % 2) * 5 + rr() * 2, py = y * 16; x.fillStyle = c; x.fillRect(px, py + 6, 8, 9); x.fillStyle = SKINS[floor(rr() * 5)]; x.fillRect(px + 2, py + 1, 4, 5); } }, [w, h]);
  V.stands = []; const stand = (w, x, z, ry) => { const g = new T3.Group(); for (let t = 0; t < 2; t++) { const m = new T3.Mesh(new T3.PlaneGeometry(w, 13), new T3.MeshBasicMaterial({ color: t ? '#525c66' : '#8a949d' })); m.rotation.x = -0.95 + t * 0.18; m.position.set(0, 4.6 + t * 9.4, -5.5 - t * 10); g.add(m); V.stands.push([m, w / 19]); const lip = new T3.Mesh(new T3.BoxGeometry(w, 1.1, 0.4), new T3.MeshBasicMaterial({ color: '#131d26' })); lip.position.set(0, 9.3 + t * 9.6, -10.3 - t * 10.4); g.add(lip); } const roof = new T3.Mesh(new T3.BoxGeometry(w, 0.5, 16), new T3.MeshBasicMaterial({ color: '#0b1219' })); roof.position.set(0, 23.5, -18); g.add(roof); g.position.set(x, 0, z); g.rotation.y = ry; s.add(g); };
  stand(86, 0, -7, 0); stand(110, -41, 44, PI / 2); stand(110, 41, 44, -PI / 2);
  V.boards = []; const board = (w, x, z, ry) => { const m = new T3.Mesh(new T3.PlaneGeometry(w, 0.95), new T3.MeshBasicMaterial({ color: '#ffffff' })); m.position.set(x, 0.5, z); m.rotation.y = ry; s.add(m); V.boards.push([m, w]); }; board(72, 0, -5, 0); board(80, -38.5, 36, PI / 2); board(80, 38.5, 36, -PI / 2);
  const glow = picture(128, 128, x => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(235,244,255,.75)'); g.addColorStop(1, 'rgba(190,215,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  for (const [x, z] of [[-36, -22], [36, -22], [-50, 30], [50, 30]]) for (let i = 0; i < 4; i++) { const m = new T3.Sprite(new T3.SpriteMaterial({ map: glow, blending: T3.AdditiveBlending, depthWrite: false, fog: false })); m.position.set(x + i * 2.4 - 3.6, 30, z); m.scale.setScalar(8); s.add(m); }
  V.blobGeo = new T3.CircleGeometry(0.34, 20); V.blobMat = new T3.MeshBasicMaterial({ color: '#04140a', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const skin = picture(256, 128, (x, w, h) => { x.fillStyle = '#fbfbf7'; x.fillRect(0, 0, w, h); x.fillStyle = '#15191c'; for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { const cx = (i + (j % 2) * 0.5) * w / 5 + 12, cy = (j + 0.5) * h / 3; x.beginPath(); for (let k = 0; k < 5; k++) x.lineTo(cx + cos(k * 1.2566) * 12, cy + sin(k * 1.2566) * 11); x.fill(); } });
  V.ball = new T3.Mesh(new T3.SphereGeometry(R, 20, 14), new T3.MeshLambertMaterial({ map: skin, emissive: '#333333' })); V.ball.castShadow = V.shadows; s.add(V.ball); V.bs = new T3.Mesh(new T3.CircleGeometry(0.15, 16), V.blobMat); V.bs.rotation.x = -PI / 2; V.bs.position.y = 0.014; s.add(V.bs);
  const mark = (c, a, b) => { const m = new T3.Mesh(new T3.RingGeometry(a, b, 40), new T3.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -PI / 2; m.position.y = 0.02; s.add(m); return m; }; V.me = mark('#ffc233', 0.4, 0.46); V.to = mark('#6ab7ff', 0.48, 0.6);
  const drops = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) { drops[i * 3] = (rr() - 0.5) * 36; drops[i * 3 + 1] = rr() * 12; drops[i * 3 + 2] = -rr() * 30; } const dg = new T3.BufferGeometry(); dg.setAttribute('position', new T3.BufferAttribute(drops, 3)); V.drops = new T3.Points(dg, new T3.PointsMaterial({ map: glow, color: '#dfeaf5', size: 0.05, transparent: true, opacity: 0.75, depthWrite: false })); V.drops.frustumCulled = false; s.add(V.drops);
}
// Both clubs' colours on the seats and boards, the weather on the pitch.
function dress(m, side) {
  const key = m.teams.map(t => t.name + t.color).join() + m.weather; if (V.key === key) return; V.key = key; V.c1 = m.teams[0].color; V.c2 = m.teams[1].color; rs = 99;
  if (V.seat) V.seat.dispose(); V.seat = V.crowd(1, 1); for (const [q, n] of V.stands) { const t = V.seat.clone(); t.repeat.set(n, 1); t.needsUpdate = true; if (q.material.map) q.material.map.dispose(); q.material.map = t; q.material.needsUpdate = true; }
  const ads = ['TOUCHLINE', m.teams[0].name.toUpperCase(), 'DUGOUT', m.teams[1].name.toUpperCase()];
  if (V.ad) V.ad.dispose(); V.ad = picture(2048, 64, (x, w, h) => { ads.forEach((t, i) => { const a = i * w / 4, col = i === 1 ? V.c1 : i === 3 ? V.c2 : i ? '#101c15' : '#ffc233'; x.fillStyle = col; x.fillRect(a, 0, w / 4, h); x.fillStyle = lum(col) > 140 ? '#10161a' : '#ffffff'; x.font = '800 44px "Big Shoulders Display", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, a + w / 8, h / 2 + 2, w / 4 - 30); }); }, [1, 1]);
  for (const [q, w] of V.boards) { const t = V.ad.clone(); t.repeat.set(w / 30, 1); t.needsUpdate = true; if (q.material.map) q.material.map.dispose(); q.material.map = t; q.material.needsUpdate = true; }
  const w = m.weather; V.grass.material.color.set(w === 'snow' ? '#c9dbd6' : w === 'rain' ? '#b6c6b8' : w === 'heat' ? '#fff3cf' : '#ffffff'); V.drops.visible = w === 'rain' || w === 'snow'; V.drops.material.size = w === 'snow' ? 0.09 : 0.045; V.wet = w; void side;
}
function kitFor(a, m, teamKits) {
  const T = m.teams[a.ep.side], k = teamKits[a.ep.side], h = FM.hash(a.id, 'look') >>> 0, gk = a.gk, c = gk ? gkShirt(m) : k.shirt, style = ['short01', 'short01', 'medium01', 'short01', 'bald', 'medium01', 'short01', 'long01'][h % 8]; void T;
  return { shirt: c, trim: gk ? '#1c2328' : k.trim, shorts: gk ? '#1c2328' : k.shorts, socks: gk ? c : k.socks, look: gk ? 0 : k.look, num: a.ep.num || '', name: FM.h.surname(a.ep.name), skin: SKINS[[0, 0, 1, 1, 2, 3, 4, 1][(h >>> 4) % 8]], hair: HAIRS[(h >>> 8) % 6], style, boot: ['#16191c', '#e8e8e4', '#e2483d', '#f2c02e'][(h >>> 12) % 4] };
}
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), apart = (a, b) => { const p = rgb(a), q = rgb(b); return hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const gkShirt = m => ['#f2c94c', '#4fd0ff', '#b6e23a', '#ff8a3c', '#c86bff'].map(c => [c, min(...m.teams.map(t => apart(c, t.color)))]).sort((p, q) => q[1] - p[1])[0][0]; // unlike either team
function teamKit(T) { const S = FM.S, t = S && S.teams.find(x => x.name === T.name), other = t ? (t.c1.toLowerCase() === T.color.toLowerCase() ? t.c2 : t.c1) : '#ffffff', trim = Math.abs(lum(other) - lum(T.color)) > 40 ? other : lum(T.color) > 140 ? '#14202b' : '#f2f4f2'; return { shirt: T.color, trim, shorts: lum(T.color) > 200 ? shade(T.color, 0.96) : trim, socks: T.color, look: (FM.hash(T.name) >>> 0) % 3 }; }

// ---------------- the scene while it is played ----------------
const KEYS = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 's', ShiftRight: 's' };
FM.startAction = function (match, done) {
  if (!V) build();
  const act = new FM.Action(match, { level: FM.opts.level }), el = D.createElement('div'); el.id = 'action'; el.className = V.touch ? 'touch' : '';
  const ep = act.hero.ep, mo = match.moment; dress(match, act.side);
  el.innerHTML = `<div class="ax-top"><div class="ax-who"><span class="micro">${mo.minute}' · ${esc(match.teams[0].short)} ${match.teams[0].score}-${match.teams[1].score} ${esc(match.teams[1].short)}</span><b id="axname">${esc(ep.name)}</b><span class="ax-st" id="axst"></span></div><button class="btn sm" id="axskip">Let him play</button></div>
   <div class="ax-time"><i id="axtime"></i></div>
   <svg id="axaim" width="120" height="120" viewBox="-60 -60 120 120"><circle id="axsp" r="20" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.75)" stroke-width="1.5" stroke-dasharray="4 4"/><circle r="3" fill="#fff"/><circle id="axpw" r="30" fill="none" stroke="#43d17a" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 400" transform="rotate(-90)"/></svg>
   <div id="axto"></div><div id="axmsg"></div><div id="axstart"><b>Your chance!</b><span>${V.touch ? 'Left thumb runs. Press the goal where you want to shoot, hold for power, release.' : 'Move to start. Aim with the mouse, hold the button for power, release to shoot.'}</span></div>
   ${V.touch ? '<div id="axstick"><i></i></div><div class="ax-btns"><button id="axskill">Skill</button><button id="axpass">Pass</button></div>' : '<div class="ax-keys"><span><kbd>W A S D</kbd> run</span><span><kbd>Shift</kbd> sprint</span><span><kbd>Mouse</kbd> aim, hold, shoot</span><span><kbd>Space</kbd> pass</span><span><kbd>E</kbd> skill</span></div>'}
   <div id="axpause" hidden><b>Paused</b><button class="btn pri" id="axgo">Play on</button></div>`;
  el.prepend(V.canvas); D.body.appendChild(el); D.documentElement.classList.add('ax-on');
  const $ = id => el.querySelector('#' + id), kits = match.teams.map(teamKit); V.bodies = act.all.filter(a => a.z < 62).map(a => { const b = new Body(a, kitFor(a, match, kits)); V.scene.add(b.root); return b; });
  V.net.geometry.attributes.position.array.set(V.netBase); V.net.geometry.attributes.position.needsUpdate = true;
  run = { act, el, $, keys: {}, mouse: null, aim: null, stick: null, wait: 0, last: 0, paused: false, over: false, yaw: null, raf: 0, shown: null, hero: act.hero, done };
  const X = run, on = (t, e, f, o) => { t.addEventListener(e, f, o); X.off.push(() => t.removeEventListener(e, f, o)); }; X.off = [];
  on(G, 'resize', size); on(G, 'keydown', e => { if (KEYS[e.code]) { X.keys[KEYS[e.code]] = true; e.preventDefault(); } else if (e.code === 'Space') { if (!e.repeat) act.in.pass = true; e.preventDefault(); } else if ((e.code === 'KeyE' || e.code === 'KeyQ') && !e.repeat) act.in.skill = true; else if (e.code === 'Escape' || e.code === 'KeyP') pause(!X.paused); });
  on(G, 'keyup', e => { if (KEYS[e.code]) X.keys[KEYS[e.code]] = false; }); on(G, 'blur', () => { X.keys = {}; }); on(D, 'visibilitychange', () => { if (D.hidden) pause(true); });
  const c = V.canvas; on(el, 'contextmenu', e => e.preventDefault());
  on(c, 'pointerdown', e => {
    e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (x) {} const w = innerWidth, h = innerHeight;
    if (e.pointerType === 'touch' && !X.stick && e.clientX < w * 0.5 && e.clientY > h * 0.5) { X.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, mx: 0, my: 0 }; const s = $('axstick'); if (s) { s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.style.opacity = 1; } return; }
    if (e.button === 2) { act.in.skill = true; return; } if (e.button) return;
    X.aim = { id: e.pointerId }; X.mouse = { x: e.clientX, y: e.clientY }; aimAt(); act.in.charge = true;
  });
  on(c, 'pointermove', e => { const s = X.stick; if (s && s.id === e.pointerId) { const dx = e.clientX - s.x, dy = e.clientY - s.y, l = hypot(dx, dy) || 1, k = min(1, l / 46); s.mx = dx / l * k; s.my = dy / l * k; s.run = l > 40; const i = $('axstick') && $('axstick').firstElementChild; if (i) i.style.transform = `translate(${s.mx * 40}px,${s.my * 40}px)`; return; } if (e.pointerType === 'touch' && !(X.aim && X.aim.id === e.pointerId)) return; X.mouse = { x: e.clientX, y: e.clientY }; });
  const up = e => { if (X.stick && X.stick.id === e.pointerId) { X.stick = null; const s = $('axstick'); if (s) s.style.opacity = 0; return; } if (X.aim && X.aim.id === e.pointerId) { X.aim = null; aimAt(); act.in.charge = false; } }; on(c, 'pointerup', up); on(c, 'pointercancel', up);
  for (const [id, k] of [['axpass', 'pass'], ['axskill', 'skill']]) { const b = $(id); if (b) on(b, 'pointerdown', e => { e.preventDefault(); act.in[k] = true; }); }
  on($('axskip'), 'click', () => { if (act.state === 'ready' || act.state === 'play') close(true); }); on($('axgo'), 'click', () => pause(false));
  size(); camera(0, true); who(); X.raf = requestAnimationFrame(loop);
};
FM.stopAction = () => { if (run) { run.done = null; close(true); } const e = D.getElementById('action'); if (e) e.remove(); D.documentElement.classList.remove('ax-on'); };
FM.actionOn = () => !!run;
function pause(v) { const X = run; if (!X || X.act.state === 'over') return; X.paused = v; X.keys = {}; X.$('axpause').hidden = !v; X.last = 0; }
function size() { const w = innerWidth, h = innerHeight; V.r.setPixelRatio(min(V.touch ? 1.75 : 2, devicePixelRatio || 1) * (V.q || 1)); V.r.setSize(w, h); V.cam.aspect = w / h; const want = 64 * PI / 180; V.fov = clamp(2 * Math.atan(Math.tan(want / 2) / V.cam.aspect) * 180 / PI, 44, 66); V.cam.fov = V.fov; V.cam.updateProjectionMatrix(); }
function who() { const e = run.act.hero.ep; run.$('axname').textContent = e.name; run.$('axst').innerHTML = `<span>PAC <b>${Math.round(e.pac)}</b></span><span>DRI <b>${Math.round(e.dri)}</b></span><span>SHO <b>${Math.round(e.sho)}</b></span><span>PAS <b>${Math.round(e.pas)}</b></span>`; }
function close(auto) {
  const X = run; if (!X) return; run = null; cancelAnimationFrame(X.raf); X.off.forEach(f => f()); V.bodies.forEach(b => b.free()); V.bodies = []; X.el.remove(); D.documentElement.classList.remove('ax-on');
  if (X.done) X.done(auto ? null : X.act.report());
}
const ray = { v: null }, tmp = { a: null, b: null };
function aimAt() { // where the line of sight through the pointer meets the goal, and where it meets the grass
  const X = run, a = X.act; if (!X.mouse) { a.in.look = null; return; } const v = ray.v || (ray.v = new T3.Vector3()), o = V.cam.position; v.set(X.mouse.x / innerWidth * 2 - 1, 1 - X.mouse.y / innerHeight * 2, 0.5).unproject(V.cam).sub(o).normalize();
  if (v.z < -0.02) { const k = -o.z / v.z; a.in.aim = { x: clamp((o.x + v.x * k) / GW, -2, 2), h: clamp((o.y + v.y * k) / GH, 0, 1.7) }; }
  const g = v.y < -0.03 ? min(60, -o.y / v.y) : 60; a.in.look = { x: o.x + v.x * g, z: max(-2, o.z + v.z * g) };
}
function camera(dt, snap) {
  const X = run, a = X.act, h = a.hero, b = a.ball, o = V.cam, g = Math.atan2(-h.x, -max(h.z, 4)); // looks from behind him to the goal
  if (X.yaw == null || snap) X.yaw = g; let d = g - X.yaw; if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; X.yaw += d * (1 - exp(-4 * dt));
  const fx = sin(X.yaw), fz = cos(X.yaw), flying = a.state === 'shot' || a.state === 'over' && a.res.type === 'shot', p = tmp.a || (tmp.a = new T3.Vector3()), l = tmp.b || (tmp.b = new T3.Vector3()), back = innerWidth < innerHeight ? 6 : 4.3;
  p.set(h.x - fx * back - fz * 0.85, 2.35, h.z - fz * back + fx * 0.85); if (flying) { if (!X.stand) X.stand = p.clone().setY(2.5); p.copy(X.stand); } l.set(h.x + fx * 9, 1.05, h.z + fz * 9); if (flying) l.set(b.x * 0.55 + l.x * 0.45, min(2, b.y * 0.5 + 0.6), max(-1, b.z * 0.55 + l.z * 0.45));
  if (snap) { V.pos.copy(p); V.look.copy(l); } else { const k = 1 - exp(-(a.state === 'pass' ? 3 : X.fly > 0 ? 5 : 9) * dt), q = 1 - exp(-7 * dt); V.pos.lerp(p, k); V.look.lerp(l, q); } if (X.fly > 0) X.fly -= dt;
  o.position.copy(V.pos); o.lookAt(V.look); const f = V.fov - (a.charging ? min(1, a.power) * 5 : 0) - (flying ? 4 : 0); if (abs(o.fov - f) > 0.05) { o.fov += (f - o.fov) * min(1, dt * 8); o.updateProjectionMatrix(); } o.updateMatrixWorld();
  V.sun.target.position.set(h.x * 0.5, 0, h.z * 0.5); V.sun.position.set(h.x * 0.5 - 20, 38, h.z * 0.5 + 24);
}
const WORDS = { goal: ['GOAL!', 'good'], saved: ['SAVED', 'bad'], blocked: ['BLOCKED', 'bad'], miss: ['WIDE', 'bad'], tackle: ['TACKLED', 'bad'], smother: ['KEEPER!', 'bad'], intercept: ['CUT OUT', 'bad'], out: ['OUT', 'bad'], foul: ['FOUL!', 'good'], time: ['PLAY ON', ''] };
function project(x, y, z) { const v = ray.p || (ray.p = new T3.Vector3()); v.set(x, y, z).project(V.cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, ok: v.z < 1 }; }
function loop(ts) {
  const X = run; if (!X) return; X.raf = requestAnimationFrame(loop); const a = X.act, gone = X.last ? min(0.5, (ts - X.last) / 1000) : 0, dt = min(0.05, gone); X.last = ts; if (X.paused) return;
  // a slow computer or phone gets a softer picture, then no shadows
  X.ms = (X.ms || 16) * 0.95 + (ts - (X.prev || ts)) * 0.05; X.prev = ts; if ((X.fr = (X.fr || 0) + 1) > 45 && X.ms > 27 && (V.q || 1) > 0.5) { V.q = (V.q || 1) * 0.75; X.fr = 0; if (V.q < 0.6) V.sun.castShadow = false; size(); }
  // controls: the stick moves him as the camera sees it
  const k = X.keys, s = X.stick; let mx = (k.r ? 1 : 0) - (k.l ? 1 : 0), my = (k.u ? 1 : 0) - (k.d ? 1 : 0); if (s) { mx = s.mx; my = -s.my; } const fx = sin(X.yaw), fz = cos(X.yaw);
  a.in.mx = fx * my - fz * mx; a.in.mz = fz * my + fx * mx; if (abs(a.in.mx) + abs(a.in.mz) < 0.05) a.in.mx = a.in.mz = 0; a.in.sprint = !!(k.s || s && s.run); aimAt();
  if (a.state === 'ready') { X.wait += gone; if (X.wait > 12) { close(true); return; } } else if (!X.going) { X.going = true; X.$('axstart').classList.add('gone'); }
  a.step(dt * (a.charging ? 0.62 : a.state === 'over' && a.res.outcome === 'goal' && a.after < 0.5 ? 0.6 : 1)); // time slows a little while he aims
  if (a.hero !== X.hero) { X.hero = a.hero; X.fly = 0.7; who(); }
  draw(a, dt); hud(a); if (a.done) close(false);
}
function draw(a, dt) {
  for (const b of V.bodies) { b.update(dt); b.root.visible = b.a === a.hero || hypot(b.a.x - V.cam.position.x, b.a.z - V.cam.position.z) > 2.3; } const q = a.ball, m = V.ball, px = m.position.x, pz = m.position.z; m.position.set(q.x, q.y, q.z); const dx = q.x - px, dz = q.z - pz, l = hypot(dx, dz);
  if (l > 1e-4 && l < 2) { const ax = tmp.ax || (tmp.ax = new T3.Vector3()); ax.set(dz / l, 0, -dx / l); m.rotateOnWorldAxis(ax, l / R); }
  V.bs.position.x = q.x; V.bs.position.z = q.z; V.bs.visible = !V.shadows; const h = a.hero, live = a.state !== 'over' && a.state !== 'shot'; V.me.visible = live; V.me.position.x = h.x; V.me.position.z = h.z;
  if (a.net && a.net.hit && dt) { const w = a.net.hit, t = a.t - w.t, amp = 0.75 * exp(-t * 3.2) * Math.abs(cos(t * 9)) + 0.12 * exp(-t), pos = V.net.geometry.attributes.position, B = V.netBase; for (let i = 0; i < B.length; i += 3) { const g = exp(-((B[i] - w.x) ** 2 + (B[i + 1] - w.y) ** 2) * 0.9); pos.array[i + 2] = B[i + 2] - g * amp; } pos.needsUpdate = true; }
  if (V.drops.visible) { const arr = V.drops.geometry.attributes.position.array, v = V.wet === 'snow' ? 1.6 : 16; for (let i = 1; i < arr.length; i += 3) { arr[i] -= v * dt; if (arr[i] < 0) arr[i] += 12; } V.drops.geometry.attributes.position.needsUpdate = true; V.drops.position.set(V.cam.position.x, 0, V.cam.position.z - 3.5); }
  camera(dt); V.to.visible = false; if (a.state === 'play' || a.state === 'ready') { const t = a.target(); if (t) { V.to.visible = true; V.to.position.x = t.x; V.to.position.z = t.z; } run.tgt = t; } else run.tgt = null;
  V.r.render(V.scene, V.cam);
}
function hud(a) {
  const X = run, $ = X.$, live = a.state === 'play' || a.state === 'ready', bar = $('axtime'); bar.style.width = clamp(a.left / FM.ACTION.TIME, 0, 1) * 100 + '%'; bar.className = a.left < 2.2 ? 'low' : '';
  const aim = $('axaim'), show = live && (a.charging || X.mouse && !V.touch); aim.style.display = show ? '' : 'none';
  if (show) { // the dashed ring is how far off the shot may land
    const i = a.in.aim, p = project(i.x * GW, i.h * GH, 0), q = project(i.x * GW + 1, i.h * GH, 0), m = hypot(q.x - p.x, q.y - p.y), d = hypot(i.x * GW - a.ball.x, a.ball.z), r = clamp(a.spread(a.charging ? a.power : 0) * d * m * 1.15, 7, 56); aim.style.transform = `translate(${p.x - 60}px,${p.y - 60}px)`; $('axsp').setAttribute('r', r);
    const w = $('axpw'), P = a.charging ? a.power : 0, rr = r + 7; w.setAttribute('r', rr); w.setAttribute('stroke-dasharray', `${min(1, P) * 2 * PI * rr} 999`); w.setAttribute('stroke', P > 0.85 ? '#ff6a5a' : P >= 0.4 ? '#43d17a' : '#ffc233');
  }
  const t = X.tgt, lab = $('axto'); if (t) { const p = project(t.x, 2.15 * 0.95, t.z); lab.style.display = p.ok ? '' : 'none'; lab.style.transform = `translate(${clamp(p.x, 50, innerWidth - 50)}px,${clamp(p.y, 60, innerHeight - 60)}px) translate(-50%,-100%)`; const n = FM.h.surname(t.ep.name); if (lab.textContent !== n) lab.textContent = n; } else lab.style.display = 'none';
  const sk = $('axskill'); if (sk) sk.classList.toggle('wait', a.feintCD > 0);
  if (a.state === 'over' && X.shown !== a.res) { X.shown = a.res; const r = a.res, w = r.type === 'shot' ? r.wood ? [r.wood === 'bar' ? 'OFF THE BAR' : 'OFF THE POST', 'bad'] : r.outcome === 'miss' && r.high ? ['OVER', 'bad'] : WORDS[r.outcome] : WORDS[r.type], e = $('axmsg'); e.innerHTML = `<b class="${w[1]}">${w[0]}</b>${r.outcome === 'goal' ? `<span>${esc(a.hero.ep.name)} · ${Math.round(r.dG)}m</span>` : ''}`; e.className = 'on'; try { navigator.vibrate && navigator.vibrate(r.outcome === 'goal' ? [60, 40, 60] : 30); } catch (x) {} }
}
// for tests and screenshots
FM._action = () => ({ run, V, loop });
})(window);
