#!/usr/bin/env python3
"""Builds actors.js (the 3D footballer and his animations) from the Gameplay Football data.

  git clone --depth 1 https://github.com/google-research/football
  python3 tools/build_actors.py football/third_party/gfootball_engine/data/media actors.js

Gameplay Football was written by Bastiaan Konings Schuiling and released into the public domain (Unlicense).
Its axes are x = left, -y = forward, z = up. The game uses x = left, y = up, z = forward.
"""
import json, math, re, sys
SRC, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
JOINTS = ['body', 'middle', 'neck', 'left_shoulder', 'left_elbow', 'right_shoulder', 'right_elbow', 'left_thigh', 'left_knee', 'left_ankle', 'right_thigh', 'right_knee', 'right_ankle']
PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 8, 0, 10, 11]
OFFSET = [(0, 0, .96), (0, 0, .15), (0, -.03, .5), (.16, -.01, .48), (-.01, 0, -.33), (-.16, -.01, .48), (.01, 0, -.33), (.087, 0, -.01), (0, 0, -.42), (0, -.04, -.44), (-.087, 0, -.01), (0, 0, -.42), (0, -.04, -.44)]
CLIPS = {
    'idle': 'templates/idleD000', 'jog': 'templates/dribbleD000', 'run': 'templates/walkD000', 'sprint': 'templates/sprintD000', 'back': 'movement/idle/180_accel', 'side': 'movement/idle/090_accel',
    'touch': 'ballcontrol/sprint/000', 'touchRun': 'ballcontrol/walk/000',
    'shot': 'shot/walk/010_short', 'shotRun': 'shot/sprint/010_close', 'shotIdle': 'shot/idle/020', 'header': 'shot/walk/angled/D045_20_header',
    'pass': 'pass/walk/000_short', 'passIdle': 'pass/idle/000', 'feint': 'ballcontrol/walk/045_accel_2step',
    'poke': 'interfere/walk/000_stretch', 'pokeSide': 'interfere/idle/000_side', 'slide': 'sliding/sprint/000', 'slideIdle': 'sliding/idle/000',
    'trip': 'trip/trip_t3/sprint/000', 'stumble': 'trip/trip_t2/dribble/000_accel', 'bump': 'trip/trip_t1/sprint/000_sidebump',
    'diveLow': 'deflect/idle/090_ground_deflect_far', 'diveMid': 'deflect/idle/090_midheight_deflect_far', 'diveTrunk': 'deflect/idle/090_trunk_deflect_far', 'diveHigh': 'deflect/idle/090_high_deflect_far', 'catchLow': 'deflect/idle/090_ground_holdball_close', 'catchMid': 'deflect/idle/090_midheight_holdball_close',
    'holdLow': 'deflect/idle/000_ground_holdball', 'holdKnee': 'deflect/idle/000_kneeheight_holdball', 'holdTrunk': 'deflect/idle/000_trunk_holdball', 'holdHigh': 'deflect/idle/000_high_holdball', 'tipOver': 'deflect/idle/000_high_deflect_far', 'smother': 'deflect/sprint/000_ground_holdball',
    'joy': 'celebration/happy_extreme/000_decel_decel', 'cheer': 'celebration/happy_normal/000', 'sad': 'celebration/sad_normal/000',
}
def anim(path):
    rows = {}; touch = None
    for line in open(path, encoding='latin1').read().split('\n'):
        f = line.strip().split(',')
        if f[0] == 'extension' and f[1] == 'football': touch = [int(f[2]), float(f[3]), float(f[4]), float(f[5])]
        if f[0] in JOINTS or f[0] == 'player':
            n = 4 if f[0] == 'player' else 5; v = f[1:]
            rows[f[0]] = [[int(float(v[i]))] + [float(x) for x in v[i + 1:i + n]] for i in range(0, len(v) - n + 1, n)]
    return rows, touch
axis = lambda v: (v[0], v[2], -v[1])
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return (aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz)
def qrot(q, v):
    r = qmul(qmul(q, (v[0], v[1], v[2], 0)), (-q[0], -q[1], -q[2], q[3])); return r[:3]
# ---- meshes
def ase(path):
    geoms, g = [], None
    for line in open(path, encoding='latin1'):
        f = line.split()
        if not f: continue
        k = f[0]
        if k == '*GEOMOBJECT': g = dict(name='', v=[], f=[], t=[], tf=[], c=[], cf=[], mat=0); geoms.append(g)
        elif g is None: continue
        elif k == '*NODE_NAME': g['name'] = f[1].strip('"')
        elif k == '*MESH_VERTEX': g['v'].append(tuple(float(x) for x in f[2:5]))
        elif k == '*MESH_FACE':
            m = re.search(r'A:\s*(\d+)\s*B:\s*(\d+)\s*C:\s*(\d+)', line); g['f'].append(tuple(int(x) for x in m.groups()))
        elif k == '*MESH_TVERT': g['t'].append((float(f[2]), float(f[3])))
        elif k == '*MESH_TFACE': g['tf'].append(tuple(int(x) for x in f[2:5]))
        elif k == '*MESH_VERTCOL': g['c'].append(tuple(float(x) for x in f[2:5]))
        elif k == '*MESH_CFACE': g['cf'].append(tuple(int(x) for x in f[2:5]))
        elif k == '*MATERIAL_REF': g['mat'] = int(f[1])
    return geoms
key = lambda v: tuple(round(x, 3) for x in v)
weights = {}
for g in ase(SRC + '/objects/players/models/fullbody2.ase'):
    for f, cf in zip(g['f'], g['cf']):
        for a, c in zip(f, cf): weights[key(g['v'][a])] = g['c'][c]
cloth = {}
def bones(v):
    if key(v) in cloth: return cloth[key(v)]
    out = []
    near = min(weights, key=lambda k: sum((a - b) ** 2 for a, b in zip(k, v)))  # the two files differ in the last digit
    for c in weights[near]:
        n = round(c * 255); j = n // 10; w = (n - j * 10) / 9
        if w > .01: out.append([min(j, 12), w])
    s = sum(w for _, w in out); return [(j, w / s) for j, w in out]
MIRROR = [0, 1, 2, 5, 6, 3, 4, 10, 11, 12, 7, 8, 9]
def tailor(geoms):
    """Ties the shirt to the bones again. In the original data part of the left sleeve hangs on the neck, and raised arms pull the name on the back along."""
    near = {}; w = {}; ramp = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
    for g in geoms:
        if g['mat'] != 7: continue
        for f in g['f']:
            k = [key(g['v'][i]) for i in f]
            for a in k:
                if a[2] > 1.05: near.setdefault(a, set()).update(b for b in k if b != a and b[2] > 1.05)
    for g in geoms:  # inner seam of the shorts: each side goes with its own leg, so that the thighs do not come through
        if g['name'] != 'body': continue
        for v in map(key, g['v']):
            if .65 < v[2] < 1 and {j for j, _ in bones(v)} == {7, 10}: r = ramp(abs(v[0]), -.045, .045); cloth[v] = [(7 if v[0] > 0 else 10, r), (10 if v[0] > 0 else 7, 1 - r)]
    right = [k for k in near if k[0] <= 0]
    for k in near:
        q = min(right, key=lambda r: (r[0] + abs(k[0])) ** 2 + (r[1] - k[1]) ** 2 + (r[2] - k[2]) ** 2); d = {}
        for j, x in bones(q):
            if j == 2 and abs(k[0]) > .09: j = 1
            if j == 5: y = x * ramp(abs(k[0]), .1, .21); d[1] = d.get(1, 0) + x - y; x = y
            j = MIRROR[j] if k[0] > 0 else j; d[j] = d.get(j, 0) + x
        w[k] = d
    for _ in range(2):
        nw = {}
        for k, d in w.items():
            e = {j: x * .5 for j, x in d.items()}; m = near[k] or {k}
            for b in m:
                for j, x in w[b].items(): e[j] = e.get(j, 0) + x * .5 / len(m)
            nw[k] = e
        w = nw
    for k, d in w.items():
        t = sorted(d.items(), key=lambda e: -e[1])[:3]; s = sum(x for _, x in t); cloth[k] = [(j, x / s) for j, x in t]
# One picture per player: the kit as in the original layout, and in its empty bottom quarter arm, knee, boot and head.
SW = {'skin': (.94, .215), 'hair': (.94, .155), 'boot': (.94, .095), 'sole': (.94, .035)}  # plain colours, centre of each
PATCH = {'arm': (.02, .02, .2, .21), 'knee': (.24, .02, .2, .21), 'boot': (.46, .02, .15, .21), 'head': (.63, .02, .26, .21), 'hair': (.58, .27, .4, .14)}  # left, bottom, width, height
pos, nor, uv, si, sw, index = [], [], [], [], [], []
lookup = {}
def add(p, n, t, b):
    k = (key(p), tuple(round(x, 2) for x in n), tuple(round(x, 4) for x in t))
    if k not in lookup:
        lookup[k] = len(pos) // 3
        pos.extend(round(x * 1000, 1) for x in axis(p)); nor.extend(round(x * 100) for x in axis(n)); uv.extend(round(x * 10000) for x in t)
        b = (sorted(b, key=lambda e: -e[1]) + [(0, 0)] * 3)[:3]; s = sum(w for _, w in b); r = [round(w / s * 100) for _, w in b]; r[0] = 100 - r[1] - r[2]
        si.extend(j for j, _ in b); sw.extend(r)
    return lookup[k]
def normal(a, b, c):
    u = [b[i] - a[i] for i in range(3)]; v = [c[i] - a[i] for i in range(3)]
    return (u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0])
unit = lambda n: tuple(x / (math.sqrt(sum(y * y for y in n)) or 1) for x in n)
plus = lambda a, b, k=1: tuple(x + y * k for x, y in zip(a, b)); dot = lambda a, b: sum(x * y for x, y in zip(a, b)); half = lambda a, b: tuple((x + y) / 2 for x, y in zip(a, b))
def blend(a, b):
    w = {}
    for j, k in a + b: w[j] = w.get(j, 0) + k / 2
    return list(w.items())
# Each triangle becomes four that follow the curve its normals describe (the edge points of a PN triangle), so that arms and shoulders are round.
def curve(P, N, T, B):
    def mid(i, j):
        d = plus(P[j], P[i], -1); wi, wj = dot(d, N[i]), -dot(d, N[j])
        p = tuple((P[i][k] + P[j][k]) / 2 - (wi * N[i][k] + wj * N[j][k]) / 8 for k in range(3)); return p, unit(half(N[i], N[j])), half(T[i], T[j]), blend(B[i], B[j])
    v = [(P[i], N[i], T[i], B[i]) for i in range(3)] + [mid(0, 1), mid(1, 2), mid(2, 0)]; k = [add(*x) for x in v]
    for t in ((0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5)): index.extend(k[i] for i in t)
inside = lambda r, t: (r[0] + r[2] * min(1, max(0, t[0])), r[1] + r[3] * min(1, max(0, t[1])))
body = ase(SRC + '/objects/players/models/fullbody.ase'); smooth = {}; tailor(body)
for g in body:
    for f in g['f']:
        n = normal(*[g['v'][i] for i in f])
        for i in f:
            s = smooth.setdefault((g['mat'] in (3, 5, 6), key(g['v'][i])), [0, 0, 0])
            for k in range(3): s[k] += n[k]
for g in body:
    if g['name'] == 'head': continue
    for f, tf in zip(g['f'], g['tf']):
        P = [g['v'][i] for i in f]; N = [unit(smooth[(g['mat'] in (3, 5, 6), key(v))]) for v in P]; T = [g['t'][t] for t in tf]; m = g['mat']
        if m != 7: T = [inside(PATCH[{3: 'knee', 5: 'arm', 2: 'boot'}[m]], t) if m in (3, 5, 2) else SW['sole' if m == 4 else 'skin'] for t in T]
        curve(P, N, T, [bones(v) for v in P])
print({g['name']: (g['mat'], len(g['f'])) for g in body})
# hair sits on the neck joint; one list of triangles for each style
base, _ = anim(SRC + '/animations/base.anim.util')
gp, gq = [], []
for j, name in enumerate(JOINTS):
    q = tuple(base[name][0][1:5])
    if PARENT[j] < 0: gp.append(OFFSET[j]); gq.append(q)
    else:
        P = PARENT[j]; r = qrot(gq[P], OFFSET[j]); gp.append(tuple(gp[P][i] + r[i] for i in range(3))); gq.append(qmul(gq[P], q))
# the more detailed head and neck, wrapped in a cylinder for the painted face (front in the middle)
r = PATCH['head']
place = lambda v: tuple(gp[2][i] + qrot(gq[2], v)[i] for i in range(3))
for g in ase(SRC + '/objects/players/models/head.ase'):
    if g['name'] == 'hair': continue
    ns = {}
    for f in g['f']:
        n = normal(*[g['v'][i] for i in f])
        for i in f:
            s = ns.setdefault(key(g['v'][i]), [0, 0, 0])
            for k in range(3): s[k] += n[k]
    for f in g['f']:
        P = [g['v'][i] for i in f]; U = [math.atan2(v[0], -(v[1] + .02)) / (2 * math.pi) for v in P]
        if max(U) - min(U) > .5: U = [u + 1 if u < 0 else u for u in U]
        T = [(r[0] + r[2] * min(1, max(0, (u + .5))), r[1] + r[3] * min(1, max(0, (v[2] + .04) / .32))) for u, v in zip(U, P)]
        curve([place(v) for v in P], [qrot(gq[2], unit(ns[key(v)])) for v in P], T, [[(2, 1)]] * 3)
hair = {}
for style in ['short01', 'medium01', 'long01']:
    hair[style] = []
    for g in ase(SRC + '/objects/players/hairstyles/' + style + '.ase'):
        ns = {}
        for f in g['f']:
            n = normal(*[g['v'][i] for i in f])
            for i in f:
                s = ns.setdefault(i, [0, 0, 0])
                for k in range(3): s[k] += n[k]
        w = lambda v: tuple(gp[2][i] + qrot(gq[2], v)[i] for i in range(3))
        r = PATCH['hair']
        for f in g['f']:
            U = [math.atan2(g['v'][i][0], -g['v'][i][1]) / (2 * math.pi) for i in f]
            if max(U) - min(U) > .5: U = [u + 1 if u < 0 else u for u in U]
            whole = len(index); curve([w(plus(tuple(c * .965 for c in g['v'][i]), (0, 0, .004))) for i in f], [qrot(gq[2], unit(ns[i])) for i in f], [(r[0] + r[2] * min(1, max(0, u + .5)), r[1] + r[3] * min(1, max(0, (g['v'][i][2] - .05) / .24))) for u, i in zip(U, f)], [[(2, 1)]] * 3)
            hair[style].extend(index[whole:]); del index[whole:]
q4 = lambda q: [round(q[0] * 10000), round(q[2] * 10000), round(-q[1] * 10000), round(q[3] * 10000)]
clips = {}
for name, path in CLIPS.items():
    rows, touch = anim(SRC + '/animations/' + path + '.anim')
    c = {'n': rows['player'][-1][0], 'p': [x for k in rows['player'] for x in [k[0]] + [round(v * 1000) for v in axis(k[1:])]], 'j': [[x for k in rows[j] for x in [k[0]] + q4(k[1:])] for j in JOINTS]}
    if touch: c['hit'] = [touch[0]] + [round(v, 3) for v in axis(touch[1:])]
    clips[name] = c
data = {'parent': PARENT, 'offset': [[round(x, 4) for x in axis(o)] for o in OFFSET], 'bind': [q4(base[j][0][1:5]) for j in JOINTS], 'pos': pos, 'nor': nor, 'uv': uv, 'si': si, 'sw': sw, 'body': index, 'hair': hair, 'patch': PATCH, 'swatch': SW, 'clips': clips}
with open(OUT, 'w') as f:
    f.write('// Made by tools/build_actors.py from Gameplay Football (Bastiaan Konings Schuiling, public domain). Do not edit by hand.\n')
    f.write("(typeof globalThis !== 'undefined' ? globalThis : window).TOUCHLINE_ACTORS = " + json.dumps(data, separators=(',', ':')) + ';\n')
print(len(pos) // 3, 'vertices', len(index) // 3, 'triangles', {k: len(v) // 3 for k, v in hair.items()}, len(clips), 'clips')
