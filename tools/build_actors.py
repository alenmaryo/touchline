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
def bones(v):
    out = []
    near = min(weights, key=lambda k: sum((a - b) ** 2 for a, b in zip(k, v)))  # the two files differ in the last digit
    for c in weights[near]:
        n = round(c * 255); j = n // 10; w = (n - j * 10) / 9
        if w > .01: out.append([min(j, 12), w])
    s = sum(w for _, w in out); return [(j, w / s) for j, w in out]
# One 512px picture per player: the kit as in the original layout, and swatches in its empty bottom strip.
SW = {'skin': (.06, .06), 'hair': (.20, .06), 'boot': (.34, .06), 'sole': (.48, .06)}
FACE = (.60, .02, .18, .20)  # left, bottom, width, height of the painted face
pos, nor, uv, si, sw, index = [], [], [], [], [], []
lookup = {}
def add(p, n, t, b):
    k = (key(p), tuple(round(x, 2) for x in n), tuple(round(x, 4) for x in t))
    if k not in lookup:
        lookup[k] = len(pos) // 3
        pos.extend(round(x * 1000) for x in axis(p)); nor.extend(round(x * 100) for x in axis(n)); uv.extend(round(x * 10000) for x in t)
        b = (b + [(0, 0), (0, 0)])[:2] if len(b) < 2 else sorted(b, key=lambda e: -e[1])[:2]
        s = b[0][1] + b[1][1]; si.extend([b[0][0], b[1][0]]); sw.extend([round(b[0][1] / s * 100), 100 - round(b[0][1] / s * 100)])
    return lookup[k]
def normal(a, b, c):
    u = [b[i] - a[i] for i in range(3)]; v = [c[i] - a[i] for i in range(3)]
    return (u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0])
unit = lambda n: tuple(x / (math.sqrt(sum(y * y for y in n)) or 1) for x in n)
body = ase(SRC + '/objects/players/models/fullbody.ase'); smooth = {}
for g in body:
    for f in g['f']:
        n = normal(*[g['v'][i] for i in f])
        for i in f:
            s = smooth.setdefault((g['mat'] in (3, 5, 6), key(g['v'][i])), [0, 0, 0])
            for k in range(3): s[k] += n[k]
head = [v for g in body if g['name'] == 'head' for v in g['v']]
hx = max(abs(v[0]) for v in head); hz0 = min(v[2] for v in head); hz1 = max(v[2] for v in head)
for g in body:
    for f, tf in zip(g['f'], g['tf']):
        fn = unit(normal(*[g['v'][i] for i in f])); tri = []
        for a, t in zip(f, tf):
            v = g['v'][a]
            if g['mat'] == 7: q = g['t'][t]
            elif g['name'] == 'head' and fn[1] < -.15: q = (FACE[0] + FACE[2] * (v[0] / hx * .5 + .5), FACE[1] + FACE[3] * (v[2] - hz0) / (hz1 - hz0))
            else: q = SW['boot' if g['mat'] == 2 else 'sole' if g['mat'] == 4 else 'skin']
            tri.append(add(v, unit(smooth[(g['mat'] in (3, 5, 6), key(v))]), q, bones(v)))
        index.extend(tri)
# hair sits on the neck joint; one list of triangles for each style
base, _ = anim(SRC + '/animations/base.anim.util')
gp, gq = [], []
for j, name in enumerate(JOINTS):
    q = tuple(base[name][0][1:5])
    if PARENT[j] < 0: gp.append(OFFSET[j]); gq.append(q)
    else:
        P = PARENT[j]; r = qrot(gq[P], OFFSET[j]); gp.append(tuple(gp[P][i] + r[i] for i in range(3))); gq.append(qmul(gq[P], q))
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
        for f in g['f']: hair[style].extend(add(w(g['v'][i]), qrot(gq[2], unit(ns[i])), SW['hair'], [(2, 1)]) for i in f)
q4 = lambda q: [round(q[0] * 10000), round(q[2] * 10000), round(-q[1] * 10000), round(q[3] * 10000)]
clips = {}
for name, path in CLIPS.items():
    rows, touch = anim(SRC + '/animations/' + path + '.anim')
    c = {'n': rows['player'][-1][0], 'p': [x for k in rows['player'] for x in [k[0]] + [round(v * 1000) for v in axis(k[1:])]], 'j': [[x for k in rows[j] for x in [k[0]] + q4(k[1:])] for j in JOINTS]}
    if touch: c['hit'] = [touch[0]] + [round(v, 3) for v in axis(touch[1:])]
    clips[name] = c
data = {'parent': PARENT, 'offset': [[round(x, 4) for x in axis(o)] for o in OFFSET], 'bind': [q4(base[j][0][1:5]) for j in JOINTS], 'pos': pos, 'nor': nor, 'uv': uv, 'si': si, 'sw': sw, 'body': index, 'hair': hair, 'face': FACE, 'swatch': SW, 'clips': clips}
with open(OUT, 'w') as f:
    f.write('// Made by tools/build_actors.py from Gameplay Football (Bastiaan Konings Schuiling, public domain). Do not edit by hand.\n')
    f.write("(typeof globalThis !== 'undefined' ? globalThis : window).TOUCHLINE_ACTORS = " + json.dumps(data, separators=(',', ':')) + ';\n')
print(len(pos) // 3, 'vertices', len(index) // 3, 'triangles', {k: len(v) // 3 for k, v in hair.items()}, len(clips), 'clips')
