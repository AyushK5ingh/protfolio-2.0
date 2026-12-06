"""Headless Blender: group wheel parts under Wheel_XX empties, merge static meshes per material,
then export visible geometry to .glb.  Run with --disable-autoexec.
  blender -b --disable-autoexec in.blend --python optimize_export.py -- <out.glb>
"""
import re
import sys
from collections import defaultdict

import bpy
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else None
scene = bpy.context.scene

def mats(o):
    return " ".join(m.name for m in o.data.materials if m) if o.type == "MESH" else ""

def center(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return sum(pts, Vector()) / 8

def size(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return (max(p.x for p in pts) - min(p.x for p in pts),
            max(p.y for p in pts) - min(p.y for p in pts),
            max(p.z for p in pts) - min(p.z for p in pts))

meshes = [o for o in scene.objects if o.type == "MESH" and o.visible_get()]
print("visible meshes:", len(meshes))

# 1) apply modifiers so joining never drops them
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.convert(target="MESH")

# 2) wheels: pivot = biggest rim per quadrant; members = wheel-ish parts near that pivot
all_pts = [center(o) for o in meshes]
cx = (max(p.x for p in all_pts) + min(p.x for p in all_pts)) / 2
cy = (max(p.y for p in all_pts) + min(p.y for p in all_pts)) / 2
rim_re = re.compile(r"\brims?\b", re.I)
wheel_re = re.compile(r"rubber|tire|tyre|rim|brake", re.I)
quad = lambda p: ("F" if p.y < cy else "R") + ("L" if p.x < cx else "R")  # labels are arbitrary; loader re-derives front
rims = defaultdict(list)
for o in meshes:
    m = mats(o)
    if rim_re.search(m) and "logo" not in m.lower():
        rims[quad(center(o))].append(o)
members = set()
for q, rs in rims.items():
    big = max(rs, key=lambda o: max(size(o)))
    pivot, reach = center(big), max(size(big)) * 0.75
    hub = bpy.data.objects.new(f"Wheel_{q}", None)
    scene.collection.objects.link(hub)
    hub.location = pivot
    bpy.context.view_layer.update()
    for o in meshes:
        if o in members or not wheel_re.search(mats(o)):
            continue
        if (center(o) - pivot).length < reach:
            mw = o.matrix_world.copy()
            o.parent = hub
            o.matrix_world = mw
            members.add(o)
    print(f"Wheel_{q}: {sum(1 for o in members if o.parent == hub)} parts")

# 3) merge everything else that shares a single material into one object
groups = defaultdict(list)
for o in meshes:
    if o in members or len(o.data.materials) != 1:
        continue
    groups[mats(o)].append(o)
joined = 0
for name, obs in groups.items():
    if len(obs) < 2:
        continue
    for o in obs:  # unparent (keep transform) so the join is clean
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    with bpy.context.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs, selected_editable_objects=obs):
        bpy.ops.object.join()
    obs[0].name = f"Static_{name}"
    joined += len(obs) - 1
print("merged away:", joined, "objects")

for o in scene.objects:
    if o.type in {"CAMERA", "LIGHT", "LIGHT_PROBE", "SPEAKER"}:
        o.hide_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_visible=True, export_apply=True,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False)
print("EXPORTED", out)
