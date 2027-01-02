#!/usr/bin/env python3
"""Builds textures.js: grass, cloth folds, knees, arms and boots from the Gameplay Football data (public domain).

  python3 tools/build_textures.py football/third_party/gfootball_engine/data/media textures.js        (needs Pillow and numpy)

They are kept as data: addresses in a script, so that they also load from disk in the launcher.
"""
import base64, io, json, sys
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
load = lambda f, mode='RGB': Image.open(SRC + '/' + f + '.bmp').convert(mode)
def pack(im, q, fmt='JPEG'):
    b = io.BytesIO(); im.save(b, fmt, quality=q, **({'subsampling': 0} if fmt == 'JPEG' else {})); return 'data:image/%s;base64,' % fmt.lower() + base64.b64encode(b.getvalue()).decode()
def normals(h, k):  # height (0..1, tiles) to a normal map
    dx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; n = np.dstack([dx, dy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return n
img = lambda n: Image.fromarray(np.uint8(np.clip(n * .5 + .5, 0, 1) * 255))
S, out = 1024, {}
# grass: the large-scale light and dark is taken out, so that it repeats without a pattern
g = load('textures/pitch/seamlessgrass08').resize((S, S), Image.LANCZOS); a = np.asarray(g, float); wide = np.tile(a, (3, 3, 1)); low = np.asarray(Image.fromarray(np.uint8(wide)).filter(ImageFilter.GaussianBlur(60)), float)[S:2 * S, S:2 * S]
a = np.clip(a - low + a.mean((0, 1)), 0, 255); a = np.clip((a - a.mean()) * 1.25 + a.mean(), 0, 255); grass = Image.fromarray(np.uint8(a)); out['grass'] = pack(grass.resize((768, 768), Image.LANCZOS), 78)
# players: folds of the kit where they were, details of skin and boots in the bottom quarter (same places as PATCH in build_actors.py)
PATCH = {'arm': (.02, .02, .2, .21), 'knee': (.24, .02, .2, .21), 'boot': (.46, .02, .15, .21)}
n = np.asarray(load('objects/players/textures/kit_UVWnormal').resize((S, S)), float) / 127.5 - 1
yy, xx = np.mgrid[0:S, 0:S]; knit = (np.sin(xx * np.pi / 2.5) * np.sin(yy * np.pi / 2.5 + (xx // 5 % 2) * 1.57)) * .05; cloth = yy < S * .75; n[..., 0] += np.where(cloth, knit, 0); n[..., 1] += np.where(cloth, np.roll(knit, 1, 0), 0)
def put(name, im):
    l, b, w, h = PATCH[name]; x0, y1, W, H = round(l * S), round((1 - b) * S), round(w * S), round(h * S); return x0, y1 - H, W, H, np.asarray(im.convert('RGB').resize((W, H), Image.LANCZOS), float)
for name, f, k in (('arm', 'arm_normal', 1), ('knee', 'knee_normal', .8)):
    x, y, w, h, m = put(name, load('objects/players/textures/' + f)); m = m / 127.5 - 1; m[..., :2] *= k; n[y:y + h, x:x + w] = m
n /= np.maximum(1e-3, np.linalg.norm(n, axis=2, keepdims=True)); out['folds'] = pack(img(n), 84)
# the same folds as soft shadows, to multiply over the painted kit (bottom quarter: lines of the boot, knee and arm)
soft = np.asarray(img(n).filter(ImageFilter.GaussianBlur(1.6)), float) / 127.5 - 1; sh = np.clip(1 - (1 - soft[..., 2]) * 2.2 + soft[..., 1] * .28 - np.abs(soft[..., 0]) * .18, .45, 1.12)
x, y, w, h, m = put('boot', load('objects/players/textures/shoe')); sh[y:y + h, x:x + w] = np.clip(m.mean(2) / 90, .55, 1.12)
out['shade'] = pack(Image.fromarray(np.uint8(np.clip(sh / 1.12, 0, 1) * 255)), 82)
out['concrete'] = pack(load('textures/concrete/concrete.wall01a').resize((256, 256), Image.LANCZOS), 70)
with open(OUT, 'w') as f: f.write('// Made by tools/build_textures.py from Gameplay Football (public domain). Do not edit by hand.\n(typeof globalThis !== \'undefined\' ? globalThis : window).TOUCHLINE_TEXTURES = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print({k: len(v) // 1024 for k, v in out.items()}, 'KB')
for k, v in out.items(): open('/tmp/gh/out_%s.jpg' % k, 'wb').write(base64.b64decode(v.split(',')[1]))
