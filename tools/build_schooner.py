# Build the schooner from scratch in Blender, in the game's format (see public/models/README.md):
# hull exactly 1.0 long and centred, bow towards +X, waterline at height 0, the deck height in the hull node's
# extras, colours per face (COLOR_0), and a deck gun with the nodes `cannon` > `barrel` > `muzzle`.
#
#   blender -b --python tools/build_schooner.py -- out.glb
#
# Units are hull lengths. Blender is Z-up; the glTF exporter turns it to Y-up.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

out = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- palette (in the colours of the rest of the fleet) ----------
def rgb(h): return tuple(((h >> s) & 255) / 255 for s in (16, 8, 0)) + (1.0,)
C = {
    'bottom': rgb(0x221812), 'hull': rgb(0x4a2f1b), 'band': rgb(0x9a6a32), 'wale': rgb(0x261a11), 'rail': rgb(0x2f1f13),
    'deck': rgb(0x4a3220), 'inner': rgb(0x573b23), 'port': rgb(0x16100b), 'wood': rgb(0x3b2616), 'spar': rgb(0x4a3220),
    'canvas': rgb(0xd8c8a2), 'canvas2': rgb(0xc7b48c), 'rope': rgb(0x2b2117), 'wax': rgb(0x8c2f1b), 'iron': rgb(0x3d3d3b),
    'brass': rgb(0xb08d3c), 'window': rgb(0x2a3a3c), 'roof': rgb(0x4a3020),
}

def colour(me, fn):
    """Give each face one colour, chosen by fn(face centre, face normal) -> palette key."""
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for p in me.polygons:
        c = C[fn(p.center, p.normal)]
        for li in p.loop_indices: attr.data[li].color = c
    me.color_attributes.active_color = attr

def obj(name, bm, fn=lambda c, n: 'wood', parent=None, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    colour(me, fn)
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o

# ---------- the hull: lofted from stations, fine at the bow, a flat transom aft ----------
B = 0.084            # widest half-beam
def half_beam(u):    # u: 0 at the transom, 1 at the stem
    if u < 0.44: return B * (1 - 0.32 * ((0.44 - u) / 0.44) ** 2)
    return B * max(0.0, 1 - ((u - 0.44) / 0.56) ** 2.1) ** 0.62
def keel(u):         # the bottom: rises into a curved forefoot at the bow, a little under the counter aft
    z = -0.068
    if u > 0.72: z += ((u - 0.72) / 0.28) ** 2.2 * 0.168
    if u < 0.08: z += (0.08 - u) / 0.08 * 0.05
    return z
def sheer(u):        # the deck edge: higher at the ends
    return 0.078 + 0.024 * ((u - 0.5) / 0.5) ** 2 + (0.012 * ((u - 0.75) / 0.25) ** 2 if u > 0.75 else 0)
RAIL = 0.026         # bulwark height above the deck edge
DECK_Z = 0.083

NS, NA = 40, 18      # stations along, points around each half-section
bm = bmesh.new()
row = bm.faces.layers.int.new('row')   # which strake a face belongs to, counted from the gunwale down
rings = []
for i in range(NS + 1):
    u = i / NS
    x = u - 0.5
    b, zk, zt = half_beam(u), keel(u), sheer(u) + RAIL
    ring = []
    for j in range(-NA, NA + 1):
        a = j / NA * math.pi / 2                  # -90° port gunwale, 0 keel, +90° starboard gunwale
        h = (1 - math.cos(a)) ** 0.62            # full, round-bilged sections
        y = b * math.copysign(abs(math.sin(a)) ** 0.55, a)
        if u > 0.985: y *= 0.25                  # the stem is a narrow post
        ring.append(bm.verts.new((x, y, zk + (zt - zk) * h)))
    rings.append(ring)
for i in range(NS):
    for j in range(2 * NA):
        f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]))
        f[row] = min(j, 2 * NA - 1 - j)         # 0 at the gunwale on either side
tf = bm.faces.new(list(reversed(rings[0])))      # the transom
tf[row] = 99
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
# Cut the hull at the waterline, so the dark bottom ends in a clean line.
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1))
rows = {f.index: f[row] for f in bm.faces} if False else None
STRAKES = {0: 'rail', 1: 'inner', 2: 'inner', 3: 'wale', 4: 'band', 5: 'band'}
face_rows = [f[row] for f in bm.faces]
me_tmp_centres = None
def hull_colour(c, n, r):
    if c.z < 0.0005: return 'bottom'
    if r == 99: return 'hull'
    return STRAKES.get(r, 'hull')
me = bpy.data.meshes.new('hull'); bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
for p, r in zip(me.polygons, face_rows):
    for li in p.loop_indices: attr.data[li].color = C[hull_colour(p.center, p.normal, r)]
me.color_attributes.active_color = attr
hull = bpy.data.objects.new('hull', me); scene.collection.objects.link(hull)
sol = hull.modifiers.new('thick', 'SOLIDIFY'); sol.thickness = 0.005; sol.offset = 1
hull['deck'] = DECK_Z
hull['hull'] = 1.0

# The deck: a plank floor inside the bulwarks, its edge following the hull.
bm = bmesh.new()
pts = []
for i in range(NS + 1):
    u = i / NS
    if u > 0.97: continue
    w = half_beam(u) * 0.96
    pts.append((u - 0.5, w))
left = [bm.verts.new((x, -w, DECK_Z)) for x, w in pts]
right = [bm.verts.new((x, w, DECK_Z)) for x, w in pts]
for k in range(len(pts) - 1):
    bm.faces.new((left[k], left[k + 1], right[k + 1], right[k]))
deck = obj('deck', bm, lambda c, n: 'deck')

# ---------- small boxes and rods ----------
def box(name, centre, size, key, parent=None, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if rot: bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=centre, verts=bm.verts)
    return obj(name, bm, (lambda c, n: key) if isinstance(key, str) else key, parent)

def rod(name, a, b, r, key, segs=8, r2=None, parent=None):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r2 if r2 is not None else r, depth=(b - a).length)
    q = (b - a).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ q, verts=bm.verts)
    return obj(name, bm, lambda c, n: key, parent)

# Gunports along the painted band: dark squares with a red lid hinged above.
for side in (-1, 1):
    for k, u in enumerate((0.3, 0.46, 0.62)):
        x = u - 0.5
        y = side * (half_beam(u) + 0.002)
        box(f'port_{side}_{k}', (x, y, 0.036), (0.028, 0.004, 0.018), 'port')
        box(f'lid_{side}_{k}', (x, y + side * 0.003, 0.052), (0.03, 0.003, 0.008), 'wax')
# Stern windows on the transom, and a rudder.
for k in (-1, 0, 1):
    box(f'stern_win_{k}', (-0.501, k * 0.022, 0.07), (0.004, 0.014, 0.014), 'window')
box('rudder', (-0.506, 0, 0.012), (0.014, 0.006, 0.1), 'wood')
# Deck furniture: a cabin aft with a skylight, a hatch amidships, the tiller.
box('cabin', (-0.33, 0, DECK_Z + 0.018), (0.12, 0.08, 0.036), lambda c, n: 'roof' if n.z > 0.5 else 'inner')
box('skylight', (-0.33, 0, DECK_Z + 0.04), (0.04, 0.03, 0.012), lambda c, n: 'window' if n.z > 0.5 else 'wood')
box('hatch', (0.28, 0, DECK_Z + 0.008), (0.06, 0.05, 0.016), lambda c, n: 'port' if n.z > 0.5 else 'wood')
rod('tiller', (-0.47, 0, DECK_Z + 0.03), (-0.41, 0, DECK_Z + 0.025), 0.003, 'wood')
rod('windlass', (0.4, -0.03, DECK_Z + 0.012), (0.4, 0.03, DECK_Z + 0.012), 0.008, 'wood', segs=10)

# ---------- spars: two raked masts with topmasts, booms and gaffs, a long bowsprit ----------
RAKE = math.radians(6)
def along(x0, z0, z):  # a point up a raked mast
    return (x0 - (z - z0) * math.tan(RAKE), 0, z)
MASTS = {'fore': (0.17, 0.60), 'main': (-0.09, 0.66)}
spars = {}
for m, (x0, top) in MASTS.items():
    rod(f'mast_{m}', along(x0, DECK_Z, DECK_Z), along(x0, DECK_Z, top - 0.14), 0.0095, 'spar', r2=0.0078)
    rod(f'topmast_{m}', along(x0, DECK_Z, top - 0.17), along(x0, DECK_Z, top), 0.0055, 'spar', r2=0.0035)
    rod(f'cap_{m}', along(x0, DECK_Z, top - 0.15), along(x0, DECK_Z, top - 0.135), 0.012, 'wood')
    spars[m] = (x0, top)
# Booms and gaffs (the gaff peaks up aft).
def boom_gaff(m, foot_z, head_z, boom_end_x, gaff_end, rig):
    x0 = spars[m][0]
    a = along(x0, DECK_Z, foot_z); g = along(x0, DECK_Z, head_z)
    rod(f'boom_{m}', a, (boom_end_x, 0, foot_z - 0.01), 0.0055, 'spar', r2=0.004)
    rod(f'gaff_{m}', g, gaff_end, 0.0045, 'spar', r2=0.0032)
    rig[m] = (a, g, (boom_end_x, 0, foot_z - 0.01), gaff_end)
rig = {}
boom_gaff('main', DECK_Z + 0.06, 0.48, -0.6, (-0.4, 0, 0.6), rig)
boom_gaff('fore', DECK_Z + 0.06, 0.44, -0.035, (-0.01, 0, 0.55), rig)
BOWSPRIT = ((0.47, 0, 0.11), (0.9, 0, 0.18))
rod('bowsprit', BOWSPRIT[0], BOWSPRIT[1], 0.0065, 'spar', r2=0.004)

# ---------- sails: cloth with a belly to leeward, sewn in panels ----------
WIND = 1  # the sails fill towards +Y
def sail(name, corners, belly=0.022, nu=10, nv=12, panels=6):
    """A sail from four corners (tack, head, peak, clew) or three (tack, head, clew), bellied and in panels."""
    cs = [Vector(c) for c in corners]
    if len(cs) == 3: cs = [cs[0], cs[1], cs[1], cs[2]]
    tack, head, peak, clew = cs
    bm = bmesh.new()
    grid = []
    for i in range(nu + 1):
        u = i / nu                      # luff (0) to leech (1)
        row = []
        for j in range(nv + 1):
            v = j / nv                  # foot (0) to head (1)
            foot = tack.lerp(clew, u); top = head.lerp(peak, u)
            p = foot.lerp(top, v)
            p.y += WIND * belly * math.sin(math.pi * u) * (0.35 + 0.65 * math.sin(math.pi * min(1, v * 0.9 + 0.08)))
            row.append(bm.verts.new(p))
        grid.append(row)
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
            f.material_index = (i * panels // nu) % 2
    me_fn = {}
    o = obj(name, bm, lambda c, n: 'canvas', smooth=True)
    # Panels: alternate cloths a shade apart, as sewn canvas reads from afar.
    col = o.data.color_attributes['Col']
    for p in o.data.polygons:
        k = 'canvas2' if p.material_index % 2 else 'canvas'
        for li in p.loop_indices: col.data[li].color = C[k]
    s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0016
    return o
a, g, b, p = rig['main']
sail('sail_main', [(a[0] - 0.005, 0, a[2] + 0.008), (g[0] - 0.006, 0, g[2] - 0.004), (p[0] + 0.01, 0, p[2] - 0.006), (b[0] + 0.012, 0, b[2] + 0.008)])
a, g, b, p = rig['fore']
sail('sail_fore', [(a[0] - 0.005, 0, a[2] + 0.008), (g[0] - 0.006, 0, g[2] - 0.004), (p[0] + 0.01, 0, p[2] - 0.006), (b[0] + 0.012, 0, b[2] + 0.008)])
# A main gaff topsail between the gaff and the topmast.
mx, mtop = spars['main']
sail('sail_topsail', [along(mx, DECK_Z, 0.5), along(mx, DECK_Z, mtop - 0.03), (-0.37, 0, 0.6)], belly=0.012, nu=6, nv=8, panels=4)
# Headsails on the stays: a jib from the bowsprit's end, a staysail from the stem.
fx, ftop = spars['fore']
fore_top = Vector(along(fx, DECK_Z, ftop - 0.15))
jib_tack, stem = Vector(BOWSPRIT[1]) - Vector((0.03, 0, 0.004)), Vector((0.49, 0, 0.115))
sail('sail_jib', [jib_tack, jib_tack.lerp(fore_top, 0.8) + Vector((0, 0, -0.004)), (0.42, 0, 0.17)], belly=0.016, nu=8, nv=10, panels=4)
sail('sail_stay', [stem, stem.lerp(fore_top, 0.78), (0.27, 0, 0.14)], belly=0.014, nu=8, nv=10, panels=4)

# ---------- rigging: stays and shrouds as thin dark lines ----------
mx_top = Vector(along(mx, DECK_Z, mtop - 0.15))
rod('stay_fore', fore_top, BOWSPRIT[1], 0.0013, 'rope', segs=4)
rod('stay_inner', fore_top, stem, 0.0013, 'rope', segs=4)
rod('stay_main', mx_top, fore_top + Vector((0, 0, -0.02)), 0.0013, 'rope', segs=4)
for m, top in (('fore', fore_top), ('main', mx_top)):
    x0 = spars[m][0]
    for side in (-1, 1):
        for dx in (-0.01, 0.02):
            u = x0 + 0.5 - dx
            y = side * half_beam(u) * 1.04
            rod(f'shroud_{m}_{side}_{dx}', top + Vector((0, side * 0.006, 0)), (x0 - dx, y, sheer(u) + RAIL), 0.0012, 'rope', segs=4)
        box(f'chains_{m}_{side}', (x0 + 0.005, side * (half_beam(x0 + 0.5) + 0.004), sheer(x0 + 0.5) + 0.012), (0.05, 0.005, 0.006), 'wood')

# ---------- pennants: long swallow-tailed streamers at the mastheads, flying to leeward ----------
def pennant(name, at, length=0.13, h=0.022):
    bm = bmesh.new()
    at = Vector(at)
    n = 8
    top, bot = [], []
    for i in range(n + 1):
        t = i / n
        x = -t * length
        y = WIND * 0.012 * math.sin(t * math.pi * 2.2) * t
        hh = h * (1 - t * 0.7)
        top.append(bm.verts.new(at + Vector((x, y, 0))))
        bot.append(bm.verts.new(at + Vector((x, y, -hh))))
    for i in range(n):
        bm.faces.new((top[i], top[i + 1], bot[i + 1], bot[i]))
    o = obj(name, bm, lambda c, n_: 'wax')
    s = o.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.0015
pennant('flag_main', along(mx, DECK_Z, mtop))
pennant('flag_fore', along(fx, DECK_Z, ftop), length=0.1)

# ---------- the deck gun: a swivel on a turntable between the masts ----------
GUN = Vector((0.04, 0, DECK_Z))
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.026, radius2=0.026, depth=0.006)
bmesh.ops.translate(bm, vec=GUN + Vector((0, 0, 0.003)), verts=bm.verts)
obj('gun_turntable', bm, lambda c, n: 'wood')
pivot = bpy.data.objects.new('cannon', None); scene.collection.objects.link(pivot)
pivot.location = GUN + Vector((0, 0, 0.006))
carriage = box('cannon_carriage', (0, 0, 0.008), (0.03, 0.022, 0.014), lambda c, n: 'wood', parent=pivot)
barrel = bpy.data.objects.new('barrel', None); scene.collection.objects.link(barrel)
barrel.parent = pivot; barrel.location = (0, 0, 0.02)
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.0075, radius2=0.0055, depth=0.05)
bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'), verts=bm.verts)
bmesh.ops.translate(bm, vec=(0.012, 0, 0), verts=bm.verts)
gun = obj('cannon_barrel', bm, lambda c, n: 'iron', parent=barrel)
muzzle = bpy.data.objects.new('muzzle', None); scene.collection.objects.link(muzzle)
muzzle.parent = barrel; muzzle.location = (0.037, 0, 0)

# ---------- one mesh for everything that does not move (the gun keeps its own nodes) ----------
gun_parts = {'cannon', 'barrel', 'muzzle', 'cannon_carriage', 'cannon_barrel'}
dg = bpy.context.evaluated_depsgraph_get()
for o in list(scene.objects):
    if o.type == 'MESH' and o.modifiers:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers): bpy.ops.object.modifier_apply({'object': o}, modifier=m.name) if False else None
statics = [o for o in scene.objects if o.type == 'MESH' and o.name not in gun_parts]
for o in statics:
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
bpy.ops.object.select_all(action='DESELECT')
for o in statics: o.select_set(True)
bpy.context.view_layer.objects.active = hull
bpy.ops.object.join()
hull.name = 'geometry_0'
hull['deck'] = DECK_Z; hull['hull'] = 1.0

# ---------- export ----------
tris = 0
dg = bpy.context.evaluated_depsgraph_get()
for o in scene.objects:
    if o.type == 'MESH':
        tris += sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).data.polygons)
print('triangles', tris)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_extras=True, export_apply=True, export_vertex_color='ACTIVE', use_selection=False)
