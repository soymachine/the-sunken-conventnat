"""
Ready the generated ironclad (Magnific, Tripo low-poly engine) for the game, after tools/prepare_ship.py and
tools/flatten_colors.py: removes the turret that came fused to the foredeck (its drum and gun, found as loose parts
around x 0.23..0.37) so tools/refit_guns.py --turret can put a turning one in its place, and marks the funnel's
mouth with an empty named `funnel_mouth`, where the game makes the smoke rise.

    python tools/refit_ironclad.py -- IN.glb OUT.glb
"""
import bpy, bmesh, sys
src, dst = sys.argv[sys.argv.index('--')+1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
# components by shared position (UV seams split vertices)
key=lambda v:(round(v.co.x,4),round(v.co.y,4),round(v.co.z,4))
par={}
def find(a):
    while par.setdefault(a,a)!=a: par[a]=par[par[a]]; a=par[a]
    return a
for e in bm.edges:
    a,b=find(key(e.verts[0])),find(key(e.verts[1]))
    if a!=b: par[a]=b
comps={}
for v in bm.verts: comps.setdefault(find(key(v)),[]).append(v)
kill=[]
for vs in comps.values():
    xs=[v.co.x for v in vs]; ys=[v.co.y for v in vs]; zs=[v.co.z for v in vs]
    cx=(min(xs)+max(xs))/2; cy=(min(ys)+max(ys))/2
    if 0.23<cx<0.37 and abs(cy)<0.03 and min(zs)>0.012 and max(zs)>0.045:
        print('remove', len(vs), [round(min(xs),3),round(max(xs),3),round(min(zs),3),round(max(zs),3)]); kill+=vs
bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(o.data); bm.free()
vs=[v.co for v in o.data.vertices]; top=max(v.z for v in vs); f=[v for v in vs if v.z>top-0.003]
e=bpy.data.objects.new('funnel_mouth',None); bpy.context.scene.collection.objects.link(e)
e.location=(sum(v.x for v in f)/len(f), sum(v.y for v in f)/len(f), top); print('funnel', tuple(e.location))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85, export_extras=True)
