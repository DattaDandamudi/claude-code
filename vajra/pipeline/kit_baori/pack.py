"""Merge every part_*.blend into one raw GLB.  run.sh pack.py   (then pack.sh compresses it)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset(); sc = bpy.context.scene; ORDER = ['part_tiers', 'part_pavilion', 'part_well', 'part_ring', 'part_mouth', 'part_rest']; seen = set()
for f in ORDER:
    if not os.path.exists(f'{SCRATCH}/{f}.blend'): print('skip', f); continue
    with bpy.data.libraries.load(f'{SCRATCH}/{f}.blend') as (a, b): b.objects = [n for n in a.objects if n.split('.')[0] not in seen]
    for o in b.objects: sc.collection.objects.link(o); seen.add(o.name.split('.')[0]) if o.parent is None else None
canon = {}
for m in sorted(bpy.data.materials, key=lambda m: m.name): canon.setdefault(m.name.split('.')[0], m)
for me in bpy.data.meshes:
    for i, m in enumerate(me.materials): me.materials[i] = canon[m.name.split('.')[0]] if m else canon[RED]
for m in [m for m in bpy.data.materials if m not in canon.values()]: bpy.data.materials.remove(m)
for k, m in canon.items(): m.name = k
for o in sc.objects: o.hide_render = False; o.hide_set(False)
bpy.ops.export_scene.gltf(filepath=SCRATCH + '/raw.glb', export_format='GLB', export_yup=True, export_apply=False, export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
print('pieces', sorted(seen)); print('raw MB', round(os.path.getsize(SCRATCH + '/raw.glb') / 1e6, 1))
