"""Prep for the Underground Garage scene: keep only the Bugatti Chiron parked in it. Every part
of the car shares one origin, so hide anything whose origin is elsewhere (walls, pipes, props)."""
import bpy
from mathutils import Vector

CAR = Vector((3.7, 13.6, 0.0))
kept = 0
for o in bpy.data.objects:
    keep = o.type == "MESH" and (o.matrix_world.translation - CAR).length < 0.15
    if not keep:
        if o.name in bpy.context.view_layer.objects:
            o.hide_set(True)
        o.hide_viewport = True
        o.hide_render = True
    else:
        kept += 1
print("prep garage: kept", kept, "car parts")
