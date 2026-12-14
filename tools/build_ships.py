# Build the fleet from scratch in Blender, in the game's format (see public/models/README.md):
# hull exactly 1.0 long and centred, bow towards +X, waterline at height 0, the deck height in the hull node's
# extras, colours per face (COLOR_0), a deck gun with the nodes `cannon` > `barrel` > `muzzle`, the merchantman's
# cargo as `crate_0`..`crate_2` (stern to bow), and the ironclad's funnel mouth as an empty named `funnel`.
#
#   blender -b --python tools/build_ships.py -- <kind> out.glb
#   kinds: line frigate ironclad schooner cutter merchant
#
# Units are hull lengths. Blender is Z-up; the glTF exporter turns it to Y-up.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

KIND, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- palette ----------
# The game reads COLOR_0 as linear light (as glTF says): the palette is written in sRGB and converted here.
def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def rgb(h): return tuple(lin(((h >> s) & 255) / 255) for s in (16, 8, 0)) + (1.0,)
C = {
    'bottom': 0x221812, 'hull': 0x4a2f1b, 'band': 0x9a6a32, 'wale': 0x261a11, 'rail': 0x2f1f13,
    'deck': 0x4a3220, 'inner': 0x573b23, 'port': 0x16100b, 'wood': 0x3b2616, 'spar': 0x4a3220,
    'canvas': 0xf1e6cb, 'canvas2': 0xe2d3b1, 'rope': 0x2b2117, 'wax': 0x8c2f1b, 'iron': 0x3d3d3b,
    'brass': 0xb08d3c, 'window': 0x2a3a3c, 'roof': 0x4a3020,
    'black': 0x1d1915, 'ochre': 0xa8783a, 'copper': 0x5a3a26, 'gilt': 0x9a7a38,
    'tan': 0x9a6e40, 'tan2': 0x7e5a34, 'crate': 0x8a6a3a, 'crate2': 0x5e4426,
    'iron2': 0x4c4d4f, 'iron4': 0x63635e, 'iron3': 0x2c2d2f, 'funnel': 0x1a1a1a, 'ring': 0x55544f, 'bore': 0x0a0908, 'carriage': 0x7a3a22,
}
C = {k: rgb(v) for k, v in C.items()}
KEY = lambda key: (lambda c, n: key)

def colour(me, fn):
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for p in me.polygons:
        c = C[fn(p.center, p.normal)]
        for li in p.loop_indices: attr.data[li].color = c
    me.color_attributes.active_color = attr

def obj(name, bm, fn=KEY('wood'), parent=None, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    colour(me, fn)
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o

def box(name, centre, size, key, parent=None, taper=None):
    """A box; `taper` (0..1) narrows its top in Y, for casemates and roofs."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    if taper:
        for v in bm.verts:
            if v.co.z > 0: v.co.y *= 1 - taper
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.translate(bm, vec=centre, verts=bm.verts)
    return obj(name, bm, KEY(key) if isinstance(key, str) else key, parent)

def rod(name, a, b, r, key, segs=8, r2=None, parent=None):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r2 if r2 is not None else r, depth=(b - a).length)
    q = (b - a).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ q, verts=bm.verts)
    return obj(name, bm, KEY(key) if isinstance(key, str) else key, parent)

def disc(name, centre, r, h, key, segs=16, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=h)
    bmesh.ops.translate(bm, vec=centre, verts=bm.verts)
    return obj(name, bm, KEY(key) if isinstance(key, str) else key, parent)

def smooth(e0, e1, x):
    t = min(1, max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)

# ---------- the hull ----------
class Hull:
    """A hull lofted from stations. u runs 0 at the transom to 1 at the stem; sections are sampled at fixed depths
    below the rail so painted strakes come out as clean bands, then round to the keel."""
    def __init__(s, B, deck, rail, keel_z=-0.068, rise=0.024, bow_rise=0.012, full=(0.44, 0.44), pinch=0.32,
                 bow_exp=2.1, forefoot=(0.72, 0.168), counter=0.05, tumble=0.0, poop=None, fc=None,
                 bands=(), flat=0.55, stem_post=0.25, castle_key=None):
        s.__dict__.update(locals()); del s.__dict__['s']
    def half_beam(s, u):
        f0, f1 = s.full
        if u < f0: return s.B * (1 - s.pinch * ((f0 - u) / f0) ** 2)
        if u <= f1: return s.B
        return s.B * max(0.0, 1 - ((u - f1) / (1 - f1)) ** s.bow_exp) ** 0.62
    def keel(s, u):
        z = s.keel_z
        a, h = s.forefoot
        if u > a: z += ((u - a) / (1 - a)) ** 2.2 * h
        if u < 0.08: z += (0.08 - u) / 0.08 * s.counter
        return z
    def castle(s, u):
        """How much the deck and rail rise over the poop (aft) and the forecastle (forward)."""
        r = 0.0
        if s.poop: r += s.poop[1] * (1 - smooth(s.poop[0] - 0.012, s.poop[0] + 0.012, u))
        if s.fc: r += s.fc[1] * smooth(s.fc[0] - 0.012, s.fc[0] + 0.012, u)
        return r
    def deck_z(s, u): return s.deck + s.castle(u)
    def sheer(s, u):
        """The rail's sweep without the raised poop and forecastle: the strakes, wales and gun ports follow it, so they
        run unbroken from stem to stern instead of stepping up where the castles rise."""
        return s.deck + s.rail + s.rise * ((u - 0.5) / 0.5) ** 2 + (s.bow_rise * ((u - 0.75) / 0.25) ** 2 if u > 0.75 else 0)
    def top(s, u): return s.sheer(u) + s.castle(u)
    def width(s, u, z):
        """Half-width of the section at station u and height z."""
        zt, zk, b = s.top(u), s.keel(u), s.half_beam(u)
        if zt - zk < 1e-6: return 0.0
        t = min(1.0, max(0.0, (zt - z) / (zt - zk)))
        y = b * max(0.0, 1 - t ** 2.2) ** s.flat
        y *= 1 - s.tumble * max(0.0, (0.3 - t) / 0.3) ** 1.3
        if u > 0.985: y *= s.stem_post
        return y
    def band(s, u, z):
        if z < -0.0008: return 'bottom'
        d = s.sheer(u) - z
        if d < -0.0005: return s.castle_key or s.bands[0][2]   # the bulwark raised over the poop and forecastle
        for d0, d1, k in s.bands:
            if d0 <= d < d1: return k
        return 'hull'

def build_hull(H, NS=48):
    depths = sorted({round(d, 5) for d0, d1, _ in H.bands for d in (d0, d1)} | {0.0})
    dmax = depths[-1]
    bm = bmesh.new()
    rings = []
    for i in range(NS + 1):
        u = i / NS
        x = u - 0.5
        zt, zk, zh = H.top(u), H.keel(u), H.sheer(u)
        zs = [zt] + [zh - d for d in depths]   # the castle's bulwark above the sheer (no height where there is none)
        z1 = zh - dmax
        zw = min(max(0.0, zk), z1)
        zs += [z1 + (zw - z1) * k / 3 for k in (1, 2, 3)]
        n2 = 10
        zs += [zw + (zk - zw) * (1 - math.cos(k / n2 * math.pi / 2)) for k in range(1, n2 + 1)]
        zs = [max(zk, z) for z in zs]
        for k in range(1, len(zs)): zs[k] = min(zs[k], zs[k - 1])
        port = [bm.verts.new((x, -H.width(u, z), z)) for z in zs]
        star = [bm.verts.new((x, H.width(u, z), z)) for z in reversed(zs[:-1])]
        rings.append(port + star)
    K = len(rings[0])
    for i in range(NS):
        for j in range(K - 1):
            try: bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]))
            except ValueError: pass
    bm.faces.new(list(reversed(rings[0])))   # the transom
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    hull = obj('hull', bm, lambda c, n: 'hull' if c.x < -0.499 else H.band(c.x + 0.5, c.z), smooth=False)

    # Inside the bulwarks, the rail's cap and the deck.
    bm = bmesh.new()
    T = 0.006
    def pts(u):
        zt, zd = H.top(u), H.deck_z(u)
        yo = H.width(u, zt)
        yt = max(0.0, yo - T); yd = max(0.0, H.width(u, zd) - T)
        return yo, yt, yd, zt, zd
    cols = []
    for i in range(NS + 1):
        u = min(i / NS, 0.992)
        x = u - 0.5
        yo, yt, yd, zt, zd = pts(u)
        cols.append([bm.verts.new(v) for v in ((x, -yo, zt), (x, -yt, zt), (x, -yd, zd), (x, yd, zd), (x, yt, zt), (x, yo, zt))])
    for i in range(NS):
        for j, key in ((0, 'rail'), (1, 'inner'), (2, 'deck'), (3, 'inner'), (4, 'rail')):
            f = bm.faces.new((cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]))
            f.material_index = ('rail', 'inner', 'deck').index(key)
    o = obj('decks', bm, KEY('deck'))
    col = o.data.color_attributes['Col']
    for p in o.data.polygons:
        for li in p.loop_indices: col.data[li].color = C[('rail', 'inner', 'deck')[p.material_index]]
    return hull

# ---------- sails ----------
def sail(name, corners, belly=0.022, way=(0, 1, 0), nu=10, nv=12, panels=6, vertical=False):
    """A sail from four corners (tack, head, peak, clew) or three (tack, head, clew), bellied along `way`, in panels.
    `vertical` sews the cloths up and down (square sails) instead of along the luff."""
    cs = [Vector(c) for c in corners]
    if len(cs) == 3: cs = [cs[0], cs[1], cs[1], cs[2]]
    tack, head, peak, clew = cs
    way = Vector(way)
    bm = bmesh.new()
    grid = []
    for i in range(nu + 1):
        u = i / nu
        row = []
        for j in range(nv + 1):
            v = j / nv
            p = tack.lerp(clew, u).lerp(head.lerp(peak, u), v)
            p += way * belly * math.sin(math.pi * u) * (0.35 + 0.65 * math.sin(math.pi * min(1, v * 0.9 + 0.08)))
            row.append(bm.verts.new(p))
        grid.append(row)
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
            f.material_index = (i * panels // nu) % 2
    o = obj(name, bm, KEY('canvas'), smooth=True)
    col = o.data.color_attributes['Col']
    for p in o.data.polygons:
        for li in p.loop_indices: col.data[li].color = C['canvas2' if p.material_index % 2 else 'canvas']
    s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0016
    return o

def pennant(name, at, length=0.13, h=0.022, key='wax'):
    bm = bmesh.new()
    at = Vector(at)
    top, bot = [], []
    for i in range(9):
        t = i / 8
        y = 0.012 * math.sin(t * math.pi * 2.2) * t
        top.append(bm.verts.new(at + Vector((-t * length, y, 0))))
        bot.append(bm.verts.new(at + Vector((-t * length, y, -h * (1 - t * 0.7)))))
    for i in range(8): bm.faces.new((top[i], top[i + 1], bot[i + 1], bot[i]))
    o = obj(name, bm, KEY(key))
    s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0015

def ensign(name, at, w=0.05, h=0.032):
    """A square flag at the stern, flying aft: red with a pale canton."""
    bm = bmesh.new()
    at = Vector(at)
    n = 6
    top, bot = [], []
    for i in range(n + 1):
        t = i / n
        y = 0.008 * math.sin(t * math.pi * 1.6) * t
        top.append(bm.verts.new(at + Vector((-t * w, y, 0))))
        bot.append(bm.verts.new(at + Vector((-t * w, y, -h))))
    for i in range(n): bm.faces.new((top[i], top[i + 1], bot[i + 1], bot[i]))
    o = obj(name, bm, lambda c, n_: 'canvas' if (c - at).x > -w * 0.42 and (c - at).z > -h * 0.5 else 'wax')
    s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0015

# ---------- masts and rigs ----------
class Mast:
    def __init__(m, name, x, foot, top, rake=0.0):
        m.name, m.x, m.foot, m.top, m.rake = name, x, foot, top, math.radians(rake)
    def at(m, z, dx=0.0): return Vector((m.x - (z - m.foot) * math.tan(m.rake) + dx, 0, z))

BRACE = math.radians(-24)   # yards braced round off the beam, so the square sails show their faces to the camera above

def square_mast(H, name, u, top, w, sails=3, rake=0.0, r=0.0095):
    """A square-rigged mast: lower mast, topmast and topgallant, with a top and crosstrees, three yards and the
    sails hung from them (course, topsail, topgallant), bellied forward."""
    x = u - 0.5
    m = Mast(name, x, H.deck_z(u), top, rake)
    d = m.foot
    c1, c2 = d + (top - d) * 0.5, d + (top - d) * 0.8
    rod(f'{name}_lower', m.at(d), m.at(c1 + 0.012), r, 'spar', r2=r * 0.85)
    rod(f'{name}_top', m.at(c1 - 0.02), m.at(c2 + 0.01), r * 0.6, 'spar', r2=r * 0.5)
    rod(f'{name}_tg', m.at(c2 - 0.015), m.at(top), r * 0.38, 'spar', r2=r * 0.25)
    box(f'{name}_platform', m.at(c1), (0.034, 0.05, 0.004), 'wood')
    box(f'{name}_trees', m.at(c2), (0.018, 0.032, 0.003), 'wood')
    yards = [(c1 - 0.025, w), (c2 - 0.022, w * 0.78), (top - 0.03, w * 0.56)]
    # Bracing turns every yard and its sail about the mast, a little more on the upper ones.
    def braced(p, k):
        c = m.at(p.z)
        a = BRACE * (1 + 0.08 * k)
        d = Vector((p.x - c.x, p.y, 0))
        return Vector((c.x + d.x * math.cos(a) - d.y * math.sin(a), d.x * math.sin(a) + d.y * math.cos(a), p.z))
    for k, (z, hw) in enumerate(yards):
        a = m.at(z, 0.007)
        rod(f'{name}_yard{k}', braced(a + Vector((0, -hw, 0)), k), braced(a + Vector((0, hw, 0)), k), 0.0042 - k * 0.0008, 'spar', r2=0.003 - k * 0.0006)
    feet = [(d + 0.04, w * 0.96), (yards[0][0] + 0.012, w * 0.94), (yards[1][0] + 0.01, w * 0.74)]
    first = 3 - sails
    for k in range(first, 3):
        (zt, wt), (zf, wf) = yards[k], feet[k]
        ht, hf = m.at(zt - 0.004, 0.012), m.at(zf, 0.012)
        a = BRACE * (1 + 0.08 * k)
        sail(f'{name}_sail{k}', [braced(p, k) for p in (hf + Vector((0, -wf, 0)), ht + Vector((0, -wt * 0.97, 0)), ht + Vector((0, wt * 0.97, 0)), hf + Vector((0, wf, 0)))],
             belly=0.02 - k * 0.004, way=(math.cos(a), math.sin(a), 0), nu=10, nv=8, panels=8 - 2 * k)
    m.c1, m.c2 = c1, c2
    return m

def gaff_rig(m, foot_z, head_z, boom_end_x, gaff_end, name, topsail_to=None):
    """A fore-and-aft sail on a boom and a gaff abaft mast `m`, and optionally a gaff topsail above it."""
    a, g = m.at(foot_z), m.at(head_z)
    b = Vector((boom_end_x, 0, foot_z - 0.01))
    rod(f'{name}_boom', a, b, 0.0055, 'spar', r2=0.004)
    rod(f'{name}_gaff', g, gaff_end, 0.0045, 'spar', r2=0.0032)
    ge = Vector(gaff_end)
    sail(f'{name}_sail', [a + Vector((-0.005, 0, 0.008)), g + Vector((-0.006, 0, -0.004)), ge + Vector((0.01, 0, -0.006)), b + Vector((0.012, 0, 0.008))])
    if topsail_to:
        sail(f'{name}_topsail', [m.at(head_z + 0.02), m.at(topsail_to - 0.03), ge + Vector((0.03, 0, 0.0))], belly=0.012, nu=6, nv=8, panels=4)

def headsails(stays):
    """Stays from mastheads to the bow, each with a sail along it: (top, tack, clew)."""
    for k, (top, tack, clew, frac) in enumerate(stays):
        top, tack = Vector(top), Vector(tack)
        rod(f'stay_{k}', top, tack, 0.0013, 'rope', segs=4)
        if clew is not None:
            sail(f'jib_{k}', [tack + (top - tack).normalized() * 0.015, tack.lerp(top, frac), clew], belly=0.016, nu=8, nv=10, panels=4)

def shrouds(H, m, at_z, n=2, spread=0.025):
    u0 = m.x + 0.5
    top = m.at(at_z)
    for side in (-1, 1):
        for k in range(n):
            dx = -spread * (k - (n - 1) / 2) - 0.01
            u = u0 + dx
            rod(f'shroud_{m.name}_{side}_{k}', top + Vector((0, side * 0.006, 0)), (m.x + dx, side * H.width(u, H.top(u)) * 1.04, H.top(u)), 0.0011, 'rope', segs=4)
        box(f'chains_{m.name}_{side}', (m.x - 0.005, side * (H.width(u0, H.top(u0) - 0.01) + 0.004), H.top(u0) - 0.01), (0.05, 0.005, 0.005), 'wood')

# ---------- the deck gun ----------
def lathe(name, profile, keys, segs=16, parent=None):
    """A turned shape along +X: profile [(x, r)], keys[i] colours the band from point i to i+1; both ends capped."""
    bm = bmesh.new()
    rings = [[bm.verts.new((x, r * math.cos(a), r * math.sin(a))) for a in (2 * math.pi * k / segs for k in range(segs))] for x, r in profile]
    band = bm.faces.layers.int.new('band')
    for i in range(len(rings) - 1):
        for k in range(segs):
            f = bm.faces.new((rings[i][k], rings[i][(k + 1) % segs], rings[i + 1][(k + 1) % segs], rings[i + 1][k]))
            f[band] = i
    f = bm.faces.new(list(reversed(rings[0]))); f[band] = -1
    f = bm.faces.new(rings[-1]); f[band] = -2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bands = [f[band] for f in bm.faces]
    o = obj(name, bm, KEY('iron'), parent=parent, smooth=True)
    col = o.data.color_attributes['Col']
    for p, b in zip(o.data.polygons, bands):
        k = keys[0] if b == -1 else keys[-1] if b == -2 else keys[b]
        for li in p.loop_indices: col.data[li].color = C[k]
    return o

# The long gun of the wooden ships: a cast-iron barrel with its reinforce rings, muzzle swell and cascabel, on a
# truck carriage (stepped cheeks, axletrees, four trucks, a quoin under the breech), on a pivot ring set in the deck.
# Drawn at one size and scaled so it reads the same on every ship: `ship_len` is the ship's length in squares.
BARREL = [(-0.0262, 0.0), (-0.0262, 0.0016), (-0.0248, 0.0026), (-0.0232, 0.0026), (-0.0226, 0.0016), (-0.0214, 0.0042),
          (-0.0208, 0.0068), (-0.0196, 0.0074), (-0.0188, 0.0074), (-0.0184, 0.0069), (-0.004, 0.0066), (-0.004, 0.0062),
          (-0.0032, 0.0065), (-0.0024, 0.0062), (0.0096, 0.0057), (0.0104, 0.006), (0.0112, 0.0054), (0.0296, 0.0046),
          (0.032, 0.0048), (0.0344, 0.0058), (0.0362, 0.006), (0.0368, 0.0053), (0.0368, 0.0026)]
BARREL_KEYS = ['iron'] * 5 + ['iron', 'ring', 'ring', 'ring', 'iron', 'iron', 'ring', 'ring', 'iron', 'ring', 'ring', 'iron',
               'iron', 'iron', 'ring', 'ring', 'iron', 'bore']
MUZZLE_X = 0.0368

def surface_z(x, y=0.0, above=0.4):
    """The height of the first deck-like surface straight below (x, y): casts down past rigging, sails and spars."""
    dg = bpy.context.evaluated_depsgraph_get()
    o = Vector((x, y, above))
    while True:
        hit, loc, n, i, ob, m = scene.ray_cast(dg, o, Vector((0, 0, -1)))
        if not hit: raise ValueError(f'no surface below {x}, {y}')
        if n.z > 0.7 and not any(w in ob.name for w in ('sail', 'mast', 'yard', 'spar', 'stay', 'shroud', 'bowsprit', 'boom', 'gaff', 'rope', 'jib', 'flag', 'pennant', 'ensign')):
            return loc.z
        o = loc - Vector((0, 0, 1e-4))

def deck_gun(at, turret=False, ship_len=3, raised=0.0):
    """`raised`: a wooden platform this high (hull lengths) under the pivot ring, so the gun clears a tall bulwark."""
    at = Vector(at)
    pivot = bpy.data.objects.new('cannon', None); scene.collection.objects.link(pivot)
    if turret:
        # A monitor's revolving turret: a riveted iron drum with a bevelled roof plate and a sighting hood, one gun
        # port facing ahead, and a heavy smoothbore (the Dahlgren "soda bottle") run well out of it.
        R, Hd = 0.036, 0.03
        pivot.location = at
        drum_key = lambda c, n: 'iron3' if n.z > 0.5 else 'iron4'
        disc('cannon_turret', (0, 0, Hd / 2), R, Hd, drum_key, segs=24, parent=pivot)
        for z in (0.0035, Hd - 0.0035):                                  # riveted bands round the drum
            disc(f'turret_band_{z}', (0, 0, z), R + 0.0012, 0.003, 'iron3', segs=24, parent=pivot)
        rod('turret_roof', (0, 0, Hd), (0, 0, Hd + 0.004), R * 0.98, lambda c, n: 'iron4' if n.z > 0.5 else 'iron3', segs=24, r2=R * 0.84, parent=pivot)
        box('turret_hood', (-0.008, 0, Hd + 0.008), (0.016, 0.014, 0.008), lambda c, n: 'iron3' if n.z > 0.5 else 'iron2', parent=pivot, taper=0.2)
        for side in (-1, 1):
            box(f'turret_slit_{side}', (-0.008, side * 0.0072, Hd + 0.009), (0.01, 0.001, 0.0018), 'window', parent=pivot)
        box('turret_port', (R - 0.001, 0, Hd * 0.5), (0.006, 0.016, 0.014), 'port', parent=pivot)
        barrel = bpy.data.objects.new('barrel', None); scene.collection.objects.link(barrel)
        barrel.parent = pivot; barrel.location = (0, 0, Hd * 0.5)
        DAHLGREN = [(0.012, 0.0), (0.012, 0.004), (0.016, 0.0072), (0.026, 0.0076), (0.036, 0.0068), (0.046, 0.0056),
                    (0.06, 0.005), (0.07, 0.0049), (0.0712, 0.0058), (0.0748, 0.0058), (0.0748, 0.0028)]
        lathe('cannon_barrel', DAHLGREN, ['iron', 'iron', 'iron', 'iron', 'iron', 'iron', 'iron', 'ring', 'ring', 'bore'], segs=16, parent=barrel)
        muzzle = bpy.data.objects.new('muzzle', None); scene.collection.objects.link(muzzle)
        muzzle.parent = barrel; muzzle.location = (0.0748, 0, 0)
        return
    g = 0.25 / (0.063 * 0.94 * ship_len)   # the barrel is about a quarter of a square long on every ship
    if raised:
        disc('gun_platform', at + Vector((0, 0, raised / 2)), 0.031 * g, raised, lambda c, n: 'deck' if n.z > 0.5 else 'wood', segs=8)
        disc('gun_platform_lip', at + Vector((0, 0, raised - 0.0006)), 0.0322 * g, 0.0012, 'rail', segs=8)
        at = at + Vector((0, 0, raised))
    # The pivot ring in the deck: a wooden disc with a brass rail round it.
    disc('gun_turntable', at + Vector((0, 0, 0.0018 * g)), 0.027 * g, 0.0036 * g, 'wood', segs=24)
    disc('gun_ring', at + Vector((0, 0, 0.0038 * g)), 0.0275 * g, 0.0008 * g, 'brass', segs=24)
    disc('gun_ring_in', at + Vector((0, 0, 0.0039 * g)), 0.024 * g, 0.0009 * g, 'wood', segs=24)
    pivot.location = at + Vector((0, 0, 0.0042 * g))
    pivot.scale = (g, g, g)
    # The carriage, in the pivot's frame (barrel along +X, deck at z = 0).
    bm = bmesh.new()
    def add_box(c, s):
        v = bmesh.ops.create_cube(bm, size=1.0)['verts']
        bmesh.ops.scale(bm, vec=s, verts=v); bmesh.ops.translate(bm, vec=c, verts=v)
    # Cheeks: stepped down towards the breech, one each side.
    STEPS = [(0.0165, 0.0225), (0.0045, 0.0185), (-0.0065, 0.0148), (-0.0165, 0.0112), (-0.0225, 0.0082)]
    for side in (-1, 1):
        prev = 0.0185
        for x0, z1 in STEPS:
            x1 = prev
            add_box(((x0 + x1) / 2, side * 0.0092, (0.0036 + z1) / 2), (x1 - x0, 0.0034, z1 - 0.0036))
            prev = x0
    add_box((0.0145, 0, 0.0052), (0.0052, 0.0188, 0.0036))        # front axletree
    add_box((-0.019, 0, 0.0052), (0.0052, 0.0188, 0.0036))        # rear axletree
    add_box((-0.0005, 0, 0.0048), (0.026, 0.015, 0.0022))         # the bed
    add_box((-0.016, 0, 0.0083), (0.009, 0.0085, 0.0034))         # the quoin under the breech
    carriage = obj('cannon_carriage', bm, KEY('carriage'), parent=pivot)
    # Trucks (wooden wheels) with iron hubs, and the iron capsquares over the trunnions.
    for x, r in ((0.0145, 0.0046), (-0.019, 0.0041)):
        for side in (-1, 1):
            rod(f'truck_{x}_{side}', (x, side * 0.0108, r), (x, side * 0.0142, r), r, 'spar', segs=14, parent=pivot)
            rod(f'hub_{x}_{side}', (x, side * 0.0141, r), (x, side * 0.0149, r), r * 0.35, 'iron', segs=8, parent=pivot)
    for side in (-1, 1):
        rod(f'capsquare_{side}', (-0.002, side * 0.0092, 0.0228), (0.002, side * 0.0092, 0.0228), 0.0022, 'iron', segs=10, parent=pivot)
        rod(f'ringbolt_{side}', (0.017, side * 0.011, 0.012), (0.017, side * 0.0125, 0.012), 0.0014, 'iron', segs=6, parent=pivot)
    # The barrel turns on its trunnions; the game pushes `barrel` back along X for the recoil.
    barrel = bpy.data.objects.new('barrel', None); scene.collection.objects.link(barrel)
    barrel.parent = pivot; barrel.location = (0, 0, 0.0222)
    lathe('cannon_barrel', BARREL, BARREL_KEYS, segs=18, parent=barrel)
    rod('trunnions', (0, -0.0094, 0), (0, 0.0094, 0), 0.0021, 'iron', segs=10, parent=barrel)
    muzzle = bpy.data.objects.new('muzzle', None); scene.collection.objects.link(muzzle)
    muzzle.parent = barrel; muzzle.location = (MUZZLE_X, 0, 0)

# ---------- shared details ----------
def gunports(H, depth, us, size=(0.022, 0.016), key='port', lids=None):
    for side in (-1, 1):
        for k, u in enumerate(us):
            z = H.sheer(u) - depth
            y = side * (H.width(u, z) + 0.0015)
            box(f'port_{depth}_{side}_{k}', (u - 0.5, y, z), (size[0], 0.004, size[1]), key)
            if lids: box(f'lid_{depth}_{side}_{k}', (u - 0.5, y + side * 0.003, z + size[1] / 2 + 0.004), (size[0] * 1.05, 0.003, 0.007), lids)

def stern(H, rows, gallery=False, key='window'):
    """Windows across the transom, in rows (depth below the taffrail, count), on a painted stern board, and quarter
    galleries: a glazed box on each quarter with a gilt cap above and a drop below."""
    zt = H.top(0)
    board = next((k for _, _, k in H.bands if k in ('ochre', 'tan', 'band')), None)
    if board:
        z0, z1 = zt - rows[-1][0] - 0.016, zt - 0.003
        w = min(H.width(0.0, z) for z in (z0, z1, (z0 + z1) / 2))
        box('stern_board', (-0.5006, 0, (z0 + z1) / 2), (0.0012, 1.84 * w, z1 - z0), board)
    for r, (depth, n) in enumerate(rows):
        z = zt - depth
        w = H.width(0.0, z)
        for k in range(n):
            y = -w * 0.8 + 1.6 * w * (k + 0.5) / n
            box(f'stern_win_{r}_{k}', (-0.501, y, z), (0.004, 1.2 * w / n, 0.012), key)
        box(f'stern_rail_{r}', (-0.502, 0, z - 0.011), (0.004, w * 1.7, 0.003), 'gilt')
    if gallery:
        body = board or 'gilt'
        for side in (-1, 1):
            z = zt - rows[0][0]
            u = 0.04
            x = u - 0.5 + 0.02
            y = side * (H.width(u, z) + 0.006)
            box(f'gallery_{side}', (x, y, z - 0.004), (0.05, 0.012, 0.03), body)
            for k in range(3):
                box(f'gallery_win_{side}_{k}', (x - 0.016 + k * 0.016, y + side * 0.0062, z - 0.002), (0.011, 0.0012, 0.013), key)
            rod(f'gallery_sill_{side}', (x - 0.025, y + side * 0.0066, z - 0.0105), (x + 0.025, y + side * 0.0066, z - 0.0105), 0.0012, 'gilt', segs=5)
            box(f'gallery_cap_{side}', (x, y, z + 0.0145), (0.052, 0.013, 0.007), 'gilt', taper=0.5)
            box(f'gallery_drop_{side}', (x, y, z - 0.0225), (0.048, 0.012, 0.007), 'gilt', taper=-0.6)

def figure_rudder(H):
    box('rudder', (-0.506, 0, (H.keel(0) + H.top(0) * 0.6) / 2), (0.014, 0.006, H.top(0) * 0.6 - H.keel(0)), 'wood')

def bowsprit(H, end, start_u=0.97):
    s = Vector((start_u - 0.5, 0, H.top(start_u) - 0.01))
    rod('bowsprit', s, end, 0.0065, 'spar', r2=0.0038)
    return s


# ---------- fittings (0.55.0) ----------
def boat(name, c, L, W, D, key='tan', along=(1, 0, 0), keel_rise=0.3):
    """A ship's boat: a lofted open shell with a pointed bow and a small transom, a floor and two thwarts.
    `c` is the middle of her keel; `along` the way her bow points (in the XY plane)."""
    c, a = Vector(c), Vector(along).normalized()
    side = Vector((-a.y, a.x, 0))
    def P(x, y, z): return c + a * x + side * y + Vector((0, 0, z))
    bm = bmesh.new()
    n, rings = 10, []
    for i in range(n + 1):
        t = i / n
        hw = W / 2 * ((0.72 + 0.28 * (t / 0.45) ** 0.5) if t < 0.45 else max(0.0, 1 - ((t - 0.45) / 0.55) ** 2) ** 0.55)
        z0 = D * keel_rise * t ** 3
        x = -L / 2 + L * t
        rings.append([bm.verts.new(P(x, y, z)) for y, z in ((-hw, D), (-hw * 0.82, D * 0.38 + z0 * 0.5), (0, z0), (hw * 0.82, D * 0.38 + z0 * 0.5), (hw, D))])
    for i in range(n):
        for j in range(4):
            try: bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]))
            except ValueError: pass
    bm.faces.new(rings[0])                                                    # the transom
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = obj(name, bm, KEY(key))
    s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0012
    # Her floor (the inside, seen from above) and two thwarts across her.
    bm = bmesh.new()
    ring = []
    for i in range(1, n):
        t = i / n
        hw = W / 2 * ((0.72 + 0.28 * (t / 0.45) ** 0.5) if t < 0.45 else max(0.0, 1 - ((t - 0.45) / 0.55) ** 2) ** 0.55) * 0.8
        ring.append((-L / 2 + L * t, hw))
    vs = [bm.verts.new(P(x, -y, D * 0.5)) for x, y in ring] + [bm.verts.new(P(x, y, D * 0.5)) for x, y in reversed(ring)]
    bm.faces.new(vs)
    obj(f'{name}_floor', bm, KEY('inner'))
    for t in (0.3, 0.6):
        x = -L / 2 + L * t
        bm = bmesh.new()
        hw = W / 2 * 0.92
        q = [bm.verts.new(P(x + dx, y, D * 0.82)) for dx, y in ((-L * 0.03, -hw), (L * 0.03, -hw), (L * 0.03, hw), (-L * 0.03, hw))]
        bm.faces.new(q)
        o = obj(f'{name}_thwart_{t}', bm, KEY('wood'))
        s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0015

def chocks(c, L, W, along=(1, 0, 0), h=0.008):
    """Two cradles a boat rests in on deck."""
    c, a = Vector(c), Vector(along).normalized()
    for t in (-0.28, 0.28):
        p = c + a * (L * t)
        box(f'chock_{p.x:.3f}_{p.y:.3f}', p + Vector((0, 0, h / 2)), (0.006 if abs(a.x) > 0.5 else W * 1.1, W * 1.1 if abs(a.x) > 0.5 else 0.006, h), 'wood')

def anchor(name, top, side, s, stock_key='wood'):
    """An anchor hung flat against the bow from its cathead: `top` is its ring, `side` the side it hangs on, `s` its
    shank's length. Shank, stock across it at the top, two arms ending in flukes."""
    top = Vector(top)
    foot = top + Vector((0, 0, -s))
    rod(f'{name}_shank', top, foot, s * 0.045, 'iron3', segs=6)
    rod(f'{name}_stock', top + Vector((0, -side * s * 0.02, -s * 0.12)) + Vector((0, side * s * 0.3, 0)), top + Vector((0, 0, -s * 0.12)) + Vector((0, -side * s * 0.3, 0)),
        s * 0.04, stock_key, segs=6)
    rod(f'{name}_ring', top + Vector((0, 0, s * 0.04)), top + Vector((0, 0, -s * 0.02)), s * 0.07, 'iron3', segs=8)
    for dx in (-1, 1):
        tip = foot + Vector((dx * s * 0.34, 0, s * 0.3))
        rod(f'{name}_arm_{dx}', foot + Vector((0, 0, s * 0.02)), tip, s * 0.04, 'iron3', segs=6)
        box(f'{name}_fluke_{dx}', foot.lerp(tip, 0.82) + Vector((0, 0, 0)), (s * 0.14, s * 0.03, s * 0.16), 'iron3')

def catheads(H, u, s, stock_key='wood', reach=0.028):
    """A cathead jutting out over each bow at the rail, with an anchor catted beneath it."""
    zt = H.top(u)
    for side in (-1, 1):
        y = side * H.width(u, zt)
        rod(f'cathead_{side}', (u - 0.5 - 0.004, y * 0.8, zt - 0.004), (u - 0.5 + 0.006, y + side * reach, zt + 0.002), 0.0042, 'wood', segs=6)
        yz = H.width(u, zt - s * 0.6)
        anchor(f'anchor_{side}', (u - 0.5 + 0.004, side * max(yz + 0.004, H.width(u, zt) + reach * 0.6), zt - 0.004), side, s, stock_key)

def head(H, figure='gilt', rails='wood'):
    """The beakhead under the bowsprit: a knee of the head carried forward of the stem, a figurehead on its tip, and
    a pair of head rails sweeping back to the bows."""
    zt = H.top(1.0)
    x0 = 0.497
    bm = bmesh.new()
    prof = [(x0, zt - 0.064), (x0 + 0.012, zt - 0.05), (x0 + 0.036, zt - 0.016), (x0 + 0.04, zt - 0.006), (x0, zt - 0.006)]
    t = 0.0045
    f = [bm.verts.new((x, -t, z)) for x, z in prof]; b = [bm.verts.new((x, t, z)) for x, z in prof]
    bm.faces.new(f); bm.faces.new(list(reversed(b)))
    for i in range(len(prof)):
        j = (i + 1) % len(prof)
        bm.faces.new((f[i], f[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj('head_knee', bm, KEY('wood'))
    rod('figurehead', (x0 + 0.03, 0, zt - 0.026), (x0 + 0.044, 0, zt - 0.002), 0.0062, figure, segs=8, r2=0.0045)
    disc('figurehead_head', (x0 + 0.045, 0, zt + 0.001), 0.0048, 0.007, figure, segs=8)
    for side in (-1, 1):
        for dz in (0.0, 0.014):
            a = Vector((x0 + 0.034, side * 0.004, zt - 0.012 - dz))
            u = 0.935
            b = Vector((u - 0.5, side * H.width(u, zt - 0.012 - dz) * 0.98, zt - 0.01 - dz))
            m = a.lerp(b, 0.5) + Vector((0, side * 0.006, -0.004))
            rod(f'headrail_{side}_{dz}_a', a, m, 0.0018, rails, segs=5)
            rod(f'headrail_{side}_{dz}_b', m, b, 0.0018, rails, segs=5)

def lanterns(H, n=3, size=0.012):
    """Stern lanterns on the taffrail: a glazed body under a gilt cap."""
    zt = H.top(0.0)
    w = H.width(0.0, zt)
    ys = [0.0] if n == 1 else [-w * 0.7, 0.0, w * 0.7]
    for k, y in enumerate(ys):
        z = zt + size * (1.0 if y == 0 else 0.6)
        rod(f'lantern_post_{k}', (-0.498, y, zt - 0.004), (-0.503, y, z - size * 0.45), size * 0.12, 'gilt', segs=5)
        box(f'lantern_{k}', (-0.503, y, z), (size * 0.75, size * 0.75, size), lambda c, n_: 'gilt' if abs(n_.z) > 0.5 else 'ochre', taper=0.25)
        rod(f'lantern_cap_{k}', (-0.503, y, z + size * 0.5), (-0.503, y, z + size * 0.85), size * 0.42, 'gilt', segs=8, r2=0.0005)

def nettings(H, u0, u1, r=0.0042, n=12):
    """Hammocks stowed along the rails of the waist: a pale roll of canvas on each side, as men-of-war carried them."""
    for side in (-1, 1):
        pts = []
        for i in range(n + 1):
            u = u0 + (u1 - u0) * i / n
            zt = H.top(u)
            pts.append(Vector((u - 0.5, side * (H.width(u, zt) - 0.0035), zt + r * 0.8)))
        for i in range(n):
            rod(f'netting_{side}_{i}', pts[i], pts[i + 1], r, 'canvas2', segs=6)

def bulkheads(H, doors=2):
    """The breastwork across the deck where the poop and the forecastle rise: a planked front with doors and a rail."""
    for edge, face in (((H.poop[0] + 0.012) if H.poop else None, 1), ((H.fc[0] - 0.012) if H.fc else None, -1)):
        if edge is None: continue
        zd = H.deck_z(edge)
        hgt = H.deck_z(edge - face * 0.03) - zd
        w = H.width(edge, zd + hgt) - 0.006
        x = edge - 0.5
        box(f'bulkhead_{face}', (x, 0, zd + hgt / 2), (0.004, 2 * w, hgt), 'inner')
        for k in range(doors):
            y = (-0.5 + (k + 0.5) / doors) * w
            box(f'door_{face}_{k}', (x + face * 0.0024, y, zd + hgt * 0.42), (0.0012, w * 0.22, hgt * 0.7), 'port')
        rod(f'breastrail_{face}', (x, -w, zd + hgt + 0.004), (x, w, zd + hgt + 0.004), 0.0018, 'gilt', segs=5)
        for k in range(7):
            y = (-1 + 2 * k / 6) * w * 0.98
            rod(f'baluster_{face}_{k}', (x, y, zd + hgt), (x, y, zd + hgt + 0.004), 0.0009, 'gilt', segs=4)

def spritsail_rig(H, start, end, yard_w):
    """Under the bowsprit: a spritsail yard across it, and a dolphin striker with its martingale stays."""
    s, e = Vector(start), Vector(end)
    p = s.lerp(e, 0.42)
    rod('spritsail_yard', p + Vector((0, -yard_w, -0.008)), p + Vector((0, yard_w, -0.008)), 0.0032, 'spar', r2=0.0024)
    q = s.lerp(e, 0.55)
    box('bowsprit_cap', q, (0.006, 0.016, 0.014), 'wood')
    foot = q + Vector((0, 0, -0.05))
    rod('dolphin_striker', q, foot, 0.0022, 'spar', segs=6)
    rod('martingale', foot, e, 0.0009, 'rope', segs=4)
    rod('bobstay', foot, Vector((0.49, 0, H.top(1.0) - 0.06)), 0.0011, 'rope', segs=4)

def backstays(H, m, at_z, n=2, aft=0.07):
    """Topmast backstays: from the topmast head down and aft to the ship's side."""
    top = m.at(at_z)
    for side in (-1, 1):
        for k in range(n):
            x = m.x - aft - k * 0.022
            u = x + 0.5
            rod(f'backstay_{m.name}_{side}_{k}', top + Vector((0, side * 0.004, 0)), (x, side * H.width(u, H.top(u)) * 1.02, H.top(u)), 0.0009, 'rope', segs=4)

def deadeyes(H, m, n=3, spread=0.025):
    """The deadeyes in the chains, where each shroud is set up."""
    u0 = m.x + 0.5
    for side in (-1, 1):
        for k in range(n):
            dx = -spread * (k - (n - 1) / 2) - 0.01
            u = u0 + dx
            zt = H.top(u)
            rod(f'deadeye_{m.name}_{side}_{k}', (m.x + dx, side * (H.width(u, zt) * 1.04), zt - 0.002), (m.x + dx, side * (H.width(u, zt) * 1.04 + 0.0025), zt - 0.002), 0.0032, 'black', segs=8)

# ======================================================================================================
# The ships
# ======================================================================================================
gun_at = None
extra_keep = set()

def schooner():
    H = Hull(B=0.084, deck=0.083, rail=0.021, bands=[(0, 0.012, 'inner'), (0.012, 0.02, 'wale'), (0.02, 0.042, 'band'), (0.042, 0.05, 'wale')])
    hull = build_hull(H)
    gunports(H, 0.031, (0.3, 0.46, 0.62), size=(0.026, 0.016), key='port', lids='wax')
    stern(H, [(0.034, 3)]); figure_rudder(H)
    box('cabin', (-0.33, 0, H.deck + 0.018), (0.12, 0.08, 0.036), lambda c, n: 'roof' if n.z > 0.5 else 'inner')
    box('skylight', (-0.33, 0, H.deck + 0.04), (0.04, 0.03, 0.012), lambda c, n: 'window' if n.z > 0.5 else 'wood')
    box('hatch', (0.28, 0, H.deck + 0.008), (0.06, 0.05, 0.016), lambda c, n: 'port' if n.z > 0.5 else 'wood')
    rod('tiller', (-0.47, 0, H.deck + 0.03), (-0.41, 0, H.deck + 0.025), 0.003, 'wood')
    rod('windlass', (0.4, -0.03, H.deck + 0.012), (0.4, 0.03, H.deck + 0.012), 0.008, 'wood', segs=10)
    fore, main = Mast('fore', 0.17, H.deck, 0.60, 6), Mast('main', -0.09, H.deck, 0.66, 6)
    for m in (fore, main):
        rod(f'mast_{m.name}', m.at(m.foot), m.at(m.top - 0.14), 0.0095, 'spar', r2=0.0078)
        rod(f'topmast_{m.name}', m.at(m.top - 0.17), m.at(m.top), 0.0055, 'spar', r2=0.0035)
        rod(f'cap_{m.name}', m.at(m.top - 0.15), m.at(m.top - 0.135), 0.012, 'wood')
    gaff_rig(main, H.deck + 0.06, 0.48, -0.6, (-0.4, 0, 0.6), 'main', topsail_to=main.top)
    gaff_rig(fore, H.deck + 0.06, 0.44, -0.035, (-0.01, 0, 0.55), 'fore')
    end = Vector((0.9, 0, 0.18)); bowsprit(H, end)
    ft, mt = fore.at(fore.top - 0.15), main.at(main.top - 0.15)
    headsails([(ft, end, Vector((0.42, 0, 0.17)), 0.8), (ft, Vector((0.49, 0, 0.115)), Vector((0.27, 0, 0.14)), 0.78), (mt, ft + Vector((0, 0, -0.02)), None, 0)])
    for m in (fore, main): shrouds(H, m, m.top - 0.15); deadeyes(H, m, n=2)
    backstays(H, main, main.top - 0.01, n=1, aft=0.09)
    pennant('flag_main', main.at(main.top)); pennant('flag_fore', fore.at(fore.top), length=0.1)
    ensign('ensign', (-0.395, 0, 0.594), w=0.04, h=0.026)                  # at the main gaff's peak
    catheads(H, 0.9, 0.032, reach=0.016)
    deck_gun((0.04, 0, H.deck), ship_len=3)
    return hull, H

def cutter():
    # Deep, beamy and short: one tall mast well forward, a huge gaff mainsail on a boom over the stern, a long bowsprit.
    H = Hull(B=0.118, deck=0.105, rail=0.02, keel_z=-0.1, rise=0.03, bow_rise=0.02, full=(0.38, 0.5), pinch=0.38,
             forefoot=(0.68, 0.2), counter=0.06, bands=[(0, 0.012, 'rail'), (0.012, 0.022, 'band'), (0.022, 0.03, 'wale')])
    hull = build_hull(H)
    stern(H, [(0.03, 2)]); figure_rudder(H)
    gunports(H, 0.04, (0.32, 0.5), size=(0.024, 0.016), key='port', lids='wax')
    box('companion', (-0.25, 0, H.deck + 0.014), (0.07, 0.06, 0.028), lambda c, n: 'roof' if n.z > 0.5 else 'inner')
    box('hatch', (0.3, 0, H.deck + 0.008), (0.06, 0.06, 0.016), lambda c, n: 'port' if n.z > 0.5 else 'wood')
    rod('tiller', (-0.48, 0, H.deck + 0.03), (-0.39, 0, H.deck + 0.024), 0.004, 'wood')
    m = Mast('main', 0.12, H.deck, 0.86, 3)
    rod('mast', m.at(m.foot), m.at(0.62), 0.012, 'spar', r2=0.009)
    rod('topmast', m.at(0.58), m.at(m.top), 0.0065, 'spar', r2=0.004)
    rod('cap', m.at(0.6), m.at(0.62), 0.015, 'wood')
    box('trees', m.at(0.6), (0.02, 0.04, 0.003), 'wood')
    gaff_rig(m, H.deck + 0.07, 0.56, -0.66, (-0.38, 0, 0.74), 'main', topsail_to=m.top)
    end = Vector((1.0, 0, 0.17)); bowsprit(H, end, 0.96)
    t1, t2 = m.at(0.6), m.at(0.5)
    headsails([(t1, end, Vector((0.48, 0, 0.18)), 0.82), (t2, Vector((0.49, 0, 0.14)), Vector((0.24, 0, 0.17)), 0.84)])
    shrouds(H, m, 0.6, n=3); deadeyes(H, m, n=3)
    backstays(H, m, m.top - 0.02, n=1, aft=0.16)
    pennant('flag', m.at(m.top), length=0.12)
    ensign('ensign', (-0.375, 0, 0.734), w=0.042, h=0.027)                 # at the gaff's peak
    catheads(H, 0.86, 0.036, reach=0.018)
    deck_gun((-0.13, 0, H.deck), ship_len=2)
    return hull, H

def frigate():
    H = Hull(B=0.096, deck=0.072, rail=0.024, keel_z=-0.062, rise=0.018, full=(0.36, 0.5), pinch=0.3, tumble=0.12,
             poop=(0.22, 0.014), fc=(0.86, 0.01),
             bands=[(0, 0.009, 'black'), (0.009, 0.033, 'ochre'), (0.033, 0.04, 'black'), (0.04, 0.05, 'black')])
    C['hull'] = C['black']
    hull = build_hull(H)
    gunports(H, 0.021, [0.17 + k * 0.055 for k in range(12)], size=(0.016, 0.013), key='black')
    stern(H, [(0.02, 5), (0.04, 4)], gallery=True); figure_rudder(H)
    box('hatch', (0.06, 0, H.deck + 0.006), (0.05, 0.045, 0.012), lambda c, n: 'port' if n.z > 0.5 else 'wood')
    box('hatch2', (0.32, 0, H.deck + 0.006), (0.04, 0.04, 0.012), lambda c, n: 'port' if n.z > 0.5 else 'wood')
    disc('capstan', (-0.08, 0, H.deck + 0.01), 0.012, 0.02, 'wood', segs=10)
    disc('wheel', (-0.36, 0, H.deck_z(0.1) + 0.02), 0.014, 0.004, 'wood', segs=12)
    chocks((0.18, 0, H.deck), 0.1, 0.036); boat('boat', (0.18, 0, H.deck + 0.008), 0.1, 0.038, 0.016)
    fore = square_mast(H, 'fore', 0.78, 0.52, 0.12, rake=2)
    main = square_mast(H, 'main', 0.52, 0.59, 0.135, rake=3)
    mizz = square_mast(H, 'mizzen', 0.26, 0.46, 0.09, sails=2, rake=4, r=0.008)
    gaff_rig(mizz, H.deck_z(0.26) + 0.05, mizz.c1 - 0.05, -0.62, (-0.36, 0, mizz.c1 + 0.02), 'spanker')
    end = Vector((0.82, 0, 0.2)); bs = bowsprit(H, end)
    headsails([(fore.at(fore.c2), end, Vector((0.36, 0, 0.21)), 0.7), (fore.at(fore.c1), Vector((0.5, 0, H.top(1) - 0.005)), Vector((0.3, 0, 0.16)), 0.75),
               (main.at(main.c1), fore.at(fore.foot + 0.03), None, 0), (mizz.at(mizz.c1), main.at(main.c1 - 0.1), None, 0)])
    for m in (fore, main, mizz): shrouds(H, m, m.c1, n=3); deadeyes(H, m); backstays(H, m, m.c2)
    spritsail_rig(H, bs, end, 0.045); head(H); catheads(H, 0.94, 0.04); lanterns(H, 1); bulkheads(H)
    nettings(H, 0.25, 0.85)
    pennant('flag', main.at(main.top), length=0.14)
    rod('ensign_staff', (-0.505, 0, H.top(0)), (-0.53, 0, H.top(0) + 0.07), 0.002, 'spar', segs=6)
    ensign('ensign', (-0.53, 0, H.top(0) + 0.068))
    deck_gun((0.37, 0, surface_z(0.37)), ship_len=4, raised=0.012)    # on the forecastle, clear of the courses
    return hull, H

def line():
    H = Hull(B=0.1, deck=0.096, rail=0.022, keel_z=-0.075, rise=0.016, full=(0.34, 0.5), pinch=0.28, tumble=0.18,
             poop=(0.24, 0.018), fc=(0.85, 0.012), bow_rise=0.008,
             bands=[(0, 0.009, 'black'), (0.009, 0.031, 'ochre'), (0.031, 0.04, 'black'), (0.04, 0.062, 'ochre'), (0.062, 0.07, 'black')])
    C['hull'] = C['black']
    hull = build_hull(H)
    gunports(H, 0.02, [0.15 + k * 0.054 for k in range(13)], size=(0.015, 0.013), key='black')
    gunports(H, 0.051, [0.13 + k * 0.054 for k in range(14)], size=(0.016, 0.014), key='black')
    stern(H, [(0.016, 6), (0.036, 6), (0.056, 5)], gallery=True); figure_rudder(H)
    box('hatch', (0.0, 0, H.deck + 0.006), (0.05, 0.05, 0.012), lambda c, n: 'port' if n.z > 0.5 else 'wood')
    box('hatch2', (0.3, 0, H.deck + 0.006), (0.04, 0.045, 0.012), lambda c, n: 'port' if n.z > 0.5 else 'wood')
    disc('capstan', (-0.1, 0, H.deck + 0.012), 0.014, 0.024, 'wood', segs=10)
    disc('wheel', (-0.34, 0, H.deck_z(0.1) + 0.022), 0.016, 0.004, 'wood', segs=12)
    chocks((0.16, 0, H.deck), 0.11, 0.04); boat('boat', (0.16, 0, H.deck + 0.008), 0.11, 0.042, 0.018)
    for side in (-1, 1):  # the quarterdeck's rail of gilt
        box(f'qrail_{side}', (-0.36, side * H.width(0.14, H.top(0.14)) * 0.92, H.top(0.14) + 0.004), (0.2, 0.003, 0.004), 'gilt')
    fore = square_mast(H, 'fore', 0.78, 0.5, 0.13, rake=2)
    main = square_mast(H, 'main', 0.52, 0.56, 0.145, rake=3, r=0.011)
    mizz = square_mast(H, 'mizzen', 0.27, 0.45, 0.1, sails=2, rake=4, r=0.0085)
    gaff_rig(mizz, H.deck_z(0.27) + 0.05, mizz.c1 - 0.05, -0.64, (-0.38, 0, mizz.c1 + 0.02), 'spanker')
    end = Vector((0.78, 0, 0.21)); bs = bowsprit(H, end)
    headsails([(fore.at(fore.c2), end, Vector((0.36, 0, 0.22)), 0.7), (fore.at(fore.c1), Vector((0.5, 0, H.top(1) - 0.005)), Vector((0.3, 0, 0.17)), 0.75),
               (main.at(main.c1), fore.at(fore.foot + 0.03), None, 0), (mizz.at(mizz.c1), main.at(main.c1 - 0.1), None, 0)])
    for m in (fore, main, mizz): shrouds(H, m, m.c1, n=3); deadeyes(H, m); backstays(H, m, m.c2)
    spritsail_rig(H, bs, end, 0.05); head(H); catheads(H, 0.95, 0.045); lanterns(H, 3); bulkheads(H)
    nettings(H, 0.27, 0.84)
    pennant('flag', main.at(main.top), length=0.15)
    pennant('flag_fore', fore.at(fore.top), length=0.1)
    rod('ensign_staff', (-0.505, 0, H.top(0)), (-0.53, 0, H.top(0) + 0.08), 0.002, 'spar', segs=6)
    ensign('ensign', (-0.53, 0, H.top(0) + 0.078), w=0.06, h=0.038)
    deck_gun((0.38, 0, surface_z(0.38)), ship_len=5, raised=0.014)    # on the forecastle, clear of the courses
    return hull, H

def merchant():
    # A broad, bluff merchantman: high poop and forecastle, two masts square-rigged, the cargo stacked amidships.
    H = Hull(B=0.15, deck=0.068, rail=0.022, keel_z=-0.085, rise=0.02, full=(0.3, 0.6), pinch=0.26, bow_exp=1.7,
             forefoot=(0.76, 0.12), tumble=0.1, poop=(0.27, 0.04), fc=(0.84, 0.028), flat=0.45,
             bands=[(0, 0.01, 'rail'), (0.01, 0.024, 'tan'), (0.024, 0.031, 'wale'), (0.031, 0.05, 'tan2'), (0.05, 0.057, 'wale')])
    hull = build_hull(H)
    gunports(H, 0.04, (0.4, 0.6), size=(0.02, 0.014), key='port')
    stern(H, [(0.02, 4), (0.042, 3)], gallery=True, key='window'); figure_rudder(H)
    box('poop_house', (-0.4, 0, H.deck_z(0.1) + 0.014), (0.08, 0.1, 0.028), lambda c, n: 'roof' if n.z > 0.5 else 'tan')
    disc('wheel', (-0.33, 0, H.deck_z(0.1) + 0.02), 0.014, 0.004, 'wood', segs=12)
    # The cargo: three lashed stacks of crates, one over each hull section from stern to bow.
    for i, x in enumerate((-0.15, 0.02, 0.19)):
        bm = bmesh.new()
        for dx, dy, dz, s in ((0, -0.03, 0, 0.05), (0, 0.03, 0, 0.05), (0.006, 0, 0.05, 0.046)):
            t = bmesh.ops.create_cube(bm, size=1.0)['verts']
            bmesh.ops.scale(bm, vec=(s, s * 1.1, s), verts=t)
            bmesh.ops.translate(bm, vec=(x + dx, dy, H.deck + s / 2 + dz), verts=t)
        obj(f'crate_{i}', bm, lambda c, n: 'crate2' if abs(n.z) < 0.5 and (abs(n.x) > 0.5) else 'crate')
        extra_keep.add(f'crate_{i}')
    fore = square_mast(H, 'fore', 0.7, 0.6, 0.15, rake=1)
    main = square_mast(H, 'main', 0.42, 0.66, 0.165, rake=3, r=0.011)
    gaff_rig(main, H.deck_z(0.3) + 0.05, main.c1 - 0.04, -0.58, (-0.34, 0, main.c1 + 0.03), 'spanker')
    end = Vector((0.78, 0, 0.21)); bs = bowsprit(H, end, 0.95)
    headsails([(fore.at(fore.c2), end, Vector((0.38, 0, 0.22)), 0.7), (fore.at(fore.c1), Vector((0.47, 0, H.top(0.97))), Vector((0.32, 0, 0.17)), 0.75),
               (main.at(main.c1), fore.at(fore.foot + 0.03), None, 0)])
    for m in (fore, main): shrouds(H, m, m.c1, n=3); deadeyes(H, m); backstays(H, m, m.c2)
    spritsail_rig(H, bs, end, 0.05); head(H, figure='canvas2', rails='tan2'); catheads(H, 0.92, 0.042); lanterns(H, 1); bulkheads(H)
    pennant('flag', main.at(main.top), length=0.12, key='band')
    rod('ensign_staff', (-0.505, 0, H.top(0)), (-0.53, 0, H.top(0) + 0.07), 0.002, 'spar', segs=6)
    ensign('ensign', (-0.53, 0, H.top(0) + 0.068))
    deck_gun((0.36, 0, H.deck_z(0.86)), ship_len=3)
    return hull, H

def ironclad():
    # A casemate ironclad: a long low iron hull awash, a sloped armoured citadel with gun ports, a tall funnel, a
    # pilot house, and a revolving turret on the citadel's roof (the deck gun).
    C['hull'] = C['iron']; C['deck'] = C['iron2']; C['rail'] = C['iron3']; C['inner'] = C['iron3']
    H = Hull(B=0.098, deck=0.03, rail=0.006, keel_z=-0.055, rise=0.006, bow_rise=0.004, full=(0.32, 0.6), pinch=0.55,
             bow_exp=1.6, forefoot=(0.9, 0.02), counter=0.0, flat=0.5, stem_post=0.4,
             bands=[(0, 0.006, 'iron3'), (0.006, 0.013, 'iron'), (0.013, 0.02, 'iron3')])
    hull = build_hull(H)
    figure_rudder(H)
    deck = H.deck + 0.003
    box('casemate', (-0.04, 0, deck + 0.032), (0.48, 0.15, 0.064), lambda c, n: 'iron3' if n.z > 0.9 else 'iron2', taper=0.32)
    # Bevel the ends: two sloped faces fore and aft.
    for side, x in ((1, 0.2), (-1, -0.28)):
        bm = bmesh.new()
        v = [bm.verts.new(p) for p in ((x, -0.075, deck), (x, 0.075, deck), (x - side * 0.0, 0.051, deck + 0.064), (x - side * 0.0, -0.051, deck + 0.064),
                                       (x + side * 0.045, -0.06, deck), (x + side * 0.045, 0.06, deck))]
        for f in ((v[0], v[1], v[2], v[3]),): pass
        bm.faces.new((v[4], v[5], v[2], v[3]) if side > 0 else (v[3], v[2], v[5], v[4]))
        bm.faces.new((v[0], v[4], v[3])); bm.faces.new((v[5], v[1], v[2]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        obj(f'casemate_end_{side}', bm, KEY('iron2'))
    for side in (-1, 1):
        for k, x in enumerate((-0.2, -0.08, 0.04, 0.14)):
            box(f'cport_{side}_{k}', (x, side * 0.064, deck + 0.03), (0.018, 0.012, 0.016), 'port')
    box('grating', (-0.04, 0, deck + 0.0645), (0.4, 0.08, 0.002), 'iron')
    for k in range(9):
        box(f'bolt_{k}', (-0.22 + k * 0.045, 0, deck + 0.066), (0.003, 0.09, 0.002), 'iron3')
    box('pilot', (-0.2, 0, deck + 0.08), (0.04, 0.04, 0.03), lambda c, n: 'iron3' if n.z > 0.5 else 'iron2', taper=0.15)
    for side in (-1, 1): box(f'slit_{side}', (-0.2, side * 0.0205, deck + 0.088), (0.03, 0.002, 0.004), 'window')
    fx = -0.02
    disc('funnel', (fx, 0, deck + 0.064 + 0.075), 0.022, 0.15, lambda c, n: 'iron3' if n.z > 0.5 else 'funnel', segs=18)
    disc('funnel_band', (fx, 0, deck + 0.064 + 0.12), 0.0232, 0.018, 'wax', segs=18)
    disc('funnel_lip', (fx, 0, deck + 0.064 + 0.148), 0.025, 0.006, 'iron3', segs=18)
    mouth = bpy.data.objects.new('funnel_mouth', None); scene.collection.objects.link(mouth)
    mouth.location = (fx, 0, deck + 0.064 + 0.152)
    extra_keep.add('funnel_mouth')
    for side in (-1, 1):  # ventilators
        rod(f'vent_{side}', (-0.1, side * 0.05, deck + 0.064), (-0.1, side * 0.05, deck + 0.1), 0.006, 'iron2', segs=10)
        rod(f'vent_head_{side}', (-0.1, side * 0.05, deck + 0.1), (-0.09, side * 0.05, deck + 0.106), 0.009, 'wax', segs=10)
    rod('flagstaff', (-0.46, 0, H.top(0.04)), (-0.46, 0, H.top(0.04) + 0.12), 0.0025, 'spar', segs=6)
    ensign('ensign', (-0.46, 0, H.top(0.04) + 0.118), w=0.06, h=0.036)
    rod('jackstaff', (0.47, 0, H.top(0.97)), (0.47, 0, H.top(0.97) + 0.06), 0.002, 'spar', segs=6)
    for side in (-1, 1):  # the low iron rail at the bow and stern
        for x0, x1 in ((0.25, 0.44), (-0.45, -0.3)):
            u0, u1 = x0 + 0.5, x1 + 0.5
            rod(f'rail_{side}_{x0}', (x0, side * H.width(u0, H.top(u0)) * 0.9, H.top(u0) + 0.012), (x1, side * H.width(u1, H.top(u1)) * 0.9, H.top(u1) + 0.012), 0.0012, 'iron3', segs=4)
    # Armour: the seams between the iron plates along the casemate's sloped sides.
    for side in (-1, 1):
        for f in (0.22, 0.75):
            y, z = side * (0.075 - 0.024 * f + 0.0004), deck + 0.064 * f
            rod(f'plate_seam_{side}_{f}', (-0.272, y, z), (0.192, y, z), 0.0007, 'iron3', segs=4)
        for k in range(7):
            x = -0.26 + k * 0.073
            rod(f'plate_butt_{side}_{k}', (x, side * 0.0753, deck + 0.002), (x, side * 0.0514, deck + 0.0625), 0.0006, 'iron3', segs=4)
    # The funnel's guys, bollards and hatches on the open deck, an anchor at each hawse, and two boats in davits.
    for k, (dx, dy) in enumerate(((0.06, 0.05), (0.06, -0.05), (-0.06, 0.05), (-0.06, -0.05))):
        rod(f'funnel_guy_{k}', (fx, 0, deck + 0.064 + 0.11), (fx + dx, dy, deck + 0.065), 0.0007, 'iron3', segs=4)
    for x in (0.4, 0.3, -0.33, -0.42):
        for side in (-1, 1):
            u = x + 0.5
            y = side * H.width(u, H.top(u)) * 0.72
            disc(f'bollard_{x}_{side}_a', (x - 0.006, y, deck + 0.006), 0.0045, 0.012, 'iron3', segs=8)
            disc(f'bollard_{x}_{side}_b', (x + 0.006, y, deck + 0.006), 0.0045, 0.012, 'iron3', segs=8)
    box('hatch_fwd', (0.27, 0, deck + 0.004), (0.035, 0.03, 0.008), lambda c, n: 'port' if n.z > 0.5 else 'iron3')
    box('hatch_aft', (-0.36, 0, deck + 0.004), (0.03, 0.03, 0.008), lambda c, n: 'port' if n.z > 0.5 else 'iron3')
    for side in (-1, 1):
        u = 0.93
        y = H.width(u, H.top(u))
        rod(f'hawse_chain_{side}', (u - 0.5, side * y * 0.6, deck + 0.002), (u - 0.5 - 0.05, side * 0.012, deck + 0.002), 0.0018, 'iron3', segs=4)
        anchor(f'anchor_{side}', (u - 0.5, side * (y + 0.004), H.top(u) - 0.002), side, 0.03, stock_key='iron3')
    for side in (-1, 1):
        x = -0.36
        u = x + 0.5
        y = side * (H.width(u, H.top(u)) + 0.02)
        boat(f'davit_boat_{side}', (x, y, H.top(u) + 0.012), 0.09, 0.03, 0.013, key='tan2')
        for dx in (-0.034, 0.034):
            yd = side * H.width(u + dx, H.top(u + dx)) * 0.96
            a, b = Vector((x + dx, yd, H.top(u + dx))), Vector((x + dx, yd, H.top(u + dx) + 0.05))
            rod(f'davit_{side}_{dx}', a, b, 0.0016, 'iron3', segs=5)
            rod(f'davit_arm_{side}_{dx}', b, Vector((x + dx * 0.9, y, b.z + 0.004)), 0.0016, 'iron3', segs=5)
            rod(f'davit_fall_{side}_{dx}', Vector((x + dx * 0.9, y, b.z + 0.004)), Vector((x + dx * 0.9, y, H.top(u) + 0.025)), 0.0006, 'rope', segs=4)
    deck_gun((0.115, 0, deck + 0.065), turret=True)
    return hull, H

hull, H = {'schooner': schooner, 'cutter': cutter, 'frigate': frigate, 'line': line, 'merchant': merchant, 'ironclad': ironclad}[KIND]()

# ---------- one mesh for everything that does not move ----------
keep = {'cannon', 'barrel', 'muzzle'} | extra_keep
# The gun's parts become two meshes: what turns with the pivot (carriage), and what recoils (barrel).
for parent, into in (('cannon', 'cannon_carriage'), ('barrel', 'cannon_barrel')):  # a turret's drum is `cannon_turret`
    parts = [o for o in scene.objects if o.type == 'MESH' and o.parent and o.parent.name == parent]
    if len(parts) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts: o.select_set(True)
        bpy.context.view_layer.objects.active = scene.objects.get(into) or scene.objects.get('cannon_turret')
        bpy.ops.object.join()
statics = [o for o in scene.objects if o.type == 'MESH' and o.name not in keep and o.parent is None]
for o in statics:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
bpy.ops.object.select_all(action='DESELECT')
for o in statics: o.select_set(True)
bpy.context.view_layer.objects.active = hull
bpy.ops.object.join()
hull.name = 'geometry_0'
# The deck height the game stands things on, the hull's length, and that this model brings its own decks.
hull['deck'] = H.deck; hull['hull'] = 1.0; hull['clean'] = 1

tris = 0
dg = bpy.context.evaluated_depsgraph_get()
for o in scene.objects:
    if o.type == 'MESH': tris += sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).data.polygons)
print(KIND, 'triangles', tris)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_apply=True, export_vertex_color='ACTIVE', use_selection=False)
