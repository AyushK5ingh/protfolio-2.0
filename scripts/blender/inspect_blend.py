"""Headless Blender helper: list a .blend's objects, or export its visible meshes to .glb.

Usage (always with --disable-autoexec so scripts embedded in the .blend never run):
  blender -b --disable-autoexec <file.blend> --python export_glb.py -- list
  blender -b --disable-autoexec <file.blend> --python export_glb.py -- export <out.glb> [exclude_regex]
"""
import re
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
mode = argv[0] if argv else "list"

if mode == "list":
    rows = []
    for ob in bpy.data.objects:
        d = ob.dimensions
        rows.append((d.x * d.y * d.z, f"{ob.type:8} vis={not ob.hide_get() and not ob.hide_render!s:5} "
                                      f"dims={d.x:.2f}x{d.y:.2f}x{d.z:.2f}  {ob.name}"
                                      f"  parent={ob.parent.name if ob.parent else '-'}"))
    rows.sort(key=lambda r: -r[0])
    print(f"OBJECTS: {len(rows)}  scenes: {[s.name for s in bpy.data.scenes]}")
    for _, line in rows[:60]:
        print(line)
    sys.exit(0)

if mode == "export":
    out = argv[1]
    exclude = re.compile(argv[2], re.I) if len(argv) > 2 and argv[2] else None
    for ob in bpy.data.objects:
        if exclude and exclude.search(ob.name):
            ob.hide_set(True)
            ob.hide_render = True
        # drop non-geometry helpers from the export
        if ob.type in {"CAMERA", "LIGHT", "LIGHT_PROBE", "SPEAKER"}:
            ob.hide_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_visible=True,
        export_apply=True,  # apply modifiers (subdivision, mirror, etc.)
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )
    print(f"EXPORTED {out}")
    sys.exit(0)

print("unknown mode", mode)
sys.exit(1)
