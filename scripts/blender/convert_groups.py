"""Replace custom shader-group materials (which glTF can't export) with a Principled BSDF that
carries the group's colour / roughness / metalness / coat / emission. Material names are kept."""
import re
import bpy

def first(group, names, kind):
    for s in group.inputs:
        if s.name.strip().lower() in names and not s.is_linked and hasattr(s, "default_value"):
            v = s.default_value
            if kind == "rgba" and hasattr(v, "__len__") and len(v) == 4:
                return tuple(v)
            if kind == "float" and isinstance(v, float):
                return v
    return None

def convert(m):
    nt = m.node_tree
    g = next((n for n in nt.nodes if n.type == "GROUP"), None)
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if not g or not out or any(n.type == "BSDF_PRINCIPLED" for n in nt.nodes):
        return False
    name = m.name.lower()
    color = first(g, {"color", "light color", "base color"}, "rgba")
    rough = first(g, {"roughness"}, "float")
    coat_r = first(g, {"clearcoat roughness"}, "float")
    glow = first(g, {"luminosity", "strength", "light intensity"}, "float")
    metal, coat = 0.0, 0.0
    if re.search(r"alumin|chrome|rims?\b|satin metallic|brake disc|metal", name):
        metal = 1.0
        base = 0.08 if re.search(r"black|dark", name) else 0.25 if "blue" in name else 0.82
        color = color or ((base, base, base * 1.02, 1) if "blue" not in name else (0.05, 0.12, 0.3, 1))
        rough = rough if rough is not None else (0.05 if "chrome" in name else 0.3 if "rim" in name else 0.45)
    if "carpaint" in name or "paint" in name:
        metal, coat = 0.55, 1.0
        rough = 0.32
    if "carbon" in name:
        color, rough, coat = (0.03, 0.03, 0.035, 1), 0.35, 1.0
    if "leather" in name:
        color = color or (0.92, 0.84, 0.71, 1)
        rough = rough if rough is not None else 0.65
    if "alcantara" in name:
        rough = 0.95
    if "rubber" in name:
        color, rough = color or (0.02, 0.02, 0.02, 1), rough if rough is not None else 0.7
    color = color or (0.6, 0.6, 0.6, 1)
    rough = 0.5 if rough is None else rough

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_r if coat_r is not None else 0.08
    if glow is not None and glow > 1:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = min(glow, 6.0)
    for l in list(out.inputs["Surface"].links):
        nt.links.remove(l)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return True

converted = [m.name for m in bpy.data.materials if m.use_nodes and convert(m)]
print("CONVERTED", len(converted), "materials:", ", ".join(converted)[:400])
