"""Prep for jesko.blend: hide the car rig's bone-shape widgets and decimate the wheels
(each wheel is ~488k polygons of modelled tread; ~6% keeps the silhouette at site scale)."""
import bpy

for o in bpy.data.objects:
    if o.name.startswith("WGT-"):
        if o.name in bpy.context.view_layer.objects:
            o.hide_set(True)
        o.hide_viewport = True
        o.hide_render = True
    elif o.type == "MESH" and "wheel" in o.name.lower():
        m = o.modifiers.new("site_decimate", "DECIMATE")
        m.ratio = 0.06
print("prep jesko: widgets hidden, wheels decimated")
