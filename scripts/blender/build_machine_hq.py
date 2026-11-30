"""Build, assemble, LOD and export the HQ machine (chapter 37 STEP 6-11, 14).

Usage:
  blender --background --factory-startup --python scripts/blender/build_machine_hq.py -- <machine_spec.json> [--render] [--no-lod]

Outputs (from spec "output"):
  machine-lod0.glb / machine-lod1.glb / machine-lod2.glb, metadata.json, thumbnail.webp, .blend,
  review renders in assets/reviews/<machine>/after-*.png
"""

import json
import math
import os
import sys
import time

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import mlib as L  # noqa: E402
import parts_hq as P  # noqa: E402
import body_hq as B  # noqa: E402
import ai_body as AI  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
spec = json.load(open(os.path.join(L.ROOT, argv[0]), encoding="utf-8-sig"))
std = json.load(open(os.path.join(L.ROOT, spec["standard"]), encoding="utf-8-sig"))
DO_RENDER = "--render" in argv
DO_LOD = "--no-lod" not in argv
# --ultra: only the PC "ultra" model (dense image-to-3D body, 4K livery, full-detail parts) → machine-ultra.glb
ULTRA = "--ultra" in argv
if ULTRA:
    DO_LOD = False
    DO_RENDER = False
    spec.setdefault("ai_body", {})
    spec["ai_body"]["source_tris"] = spec["ai_body"].get("ultra_source_tris", 2000000)
T0 = time.time()


def log(m):
    print(f"[hq] {m}", flush=True)


scene = L.reset_scene()
M = L.build_materials(
    tuple(spec.get("paint_color", (0.006, 0.035, 0.30))),
    tuple(spec.get("paint2_color", (0.85, 0.86, 0.88))),
    tuple(spec.get("anodized_color", (0.04, 0.22, 0.95))),
    spec.get("paint_metallic", 0.85),
    tuple(spec["rim_color"]) if spec.get("rim_color") else None,
    spec.get("rim_metallic", 0.9),
    tuple(spec["roller_color"]) if spec.get("roller_color") else None,
)
ax = std["axles"]
ch = spec["chassis"]
plate_top = ch["plate_z"] + ch["plate_thickness"] / 2

root = L.empty(spec["root_name"])
objs = {}


def add(name, o, parent=root):
    o.parent = parent
    objs[name] = o
    return o


add("Chassis", P.build_chassis(std, spec, M))
add("Front_Bumper", P.build_bumper("Front_Bumper", spec, M, front=True))
add("Rear_Bumper", P.build_bumper("Rear_Bumper", spec, M, front=False))
add("Motor", P.build_motor(spec, M))
add("Gearbox", P.build_gearbox(spec, std, M))
add("Battery_Left", P.build_battery("Left", 0.0075, M))
add("Battery_Right", P.build_battery("Right", -0.0075, M))
log(f"mechanical core done ({time.time()-T0:.0f}s)")

for tag, x, side in (("FL", ax["front_x"], 1), ("FR", ax["front_x"], -1), ("RL", ax["rear_x"], 1), ("RR", ax["rear_x"], -1)):
    w, t = P.build_wheel(tag, (x, side * std["track"] / 2, ax["height_z"]), "Y" if side > 0 else "-Y", M)
    add(f"Wheel_{tag}", w)
    add(f"Tire_{tag}", t)
for tag, x, side in (("FL", ch["roller_x"][0], 1), ("FR", ch["roller_x"][0], -1), ("RL", ch["roller_x"][1], 1), ("RR", ch["roller_x"][1], -1)):
    r, rot_parts, mount = P.build_roller(tag, x, side * ch["roller_y"], plate_top, M)
    add(f"Roller_{tag}", r)
log(f"wheels + rollers done ({time.time()-T0:.0f}s)")


def make_body(lod=0):
    """Hand-designed lofted body, or an image-to-3D body shell (its wing is part of the shell)."""
    if spec.get("ai_body"):
        return AI.build_ai_body(spec, std, M, lod=lod)
    return B.build_body(spec, std, M, lod=lod)


if not spec.get("ai_body"):
    add("Rear_Wing", P.build_wing(spec, M))
body, aero = make_body("ultra" if ULTRA else 0)
add("Body", body)
if aero:
    add("Aero_Parts", aero)
add("Fasteners", P.build_fasteners([tuple(p) for p in spec["fasteners"]], M))
log(f"body + wing done ({time.time()-T0:.0f}s)")

# ----------------------------------------------------------------------------- metadata
META = spec["parts_meta"]


def bbox_mm(o):
    pts = []
    for ob in [o] + list(o.children_recursive):
        if ob.type == "MESH":
            pts += [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    if not pts:
        return [0, 0, 0]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return [round((hi - lo)[i] * 1000, 2) for i in range(3)]


def all_meshes():
    return [o for o in root.children_recursive if o.type == "MESH"]


def total_tris():
    return sum(L.tri_count(o) for o in all_meshes())


parts_meta = []
for name, o in objs.items():
    key = name.split("_")[0] if name not in META else name
    m = dict(META.get(name) or META.get(key) or {})
    m.update({"id": f"{spec['id']}.{name}", "object": name, "position_m": [round(v, 5) for v in o.matrix_world.translation], "dimensions_mm": bbox_mm(o)})
    parts_meta.append(m)
    for k, v in m.items():
        if isinstance(v, (int, float, str)):
            o[k] = v

# ----------------------------------------------------------------------------- validation
pts = [ob.matrix_world @ v.co for ob in all_meshes() for v in ob.data.vertices]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
size = hi - lo
lim = std["limits"]
problems = [n for n, v, l in (("length", size.x, lim["length"]), ("width", size.y, lim["width"]), ("height", size.z, lim["height"])) if v > l + 1e-6]
tire_bottom = min((objs["Tire_FL"].matrix_world @ v.co).z for v in objs["Tire_FL"].data.vertices)
if abs(tire_bottom) > 0.0003:
    problems.append(f"tire not on ground (min z {tire_bottom*1000:.2f}mm)")
lod0_tris = total_tris()
log(f"LOD0 tris={lod0_tris} size_mm=({size.x*1000:.1f}, {size.y*1000:.1f}, {size.z*1000:.1f}) validation={'OK' if not problems else problems}")

out = spec["output"]
out_dir = os.path.join(L.ROOT, out["dir"])
os.makedirs(out_dir, exist_ok=True)


def export(path):
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for o in root.children_recursive:
        o.select_set(True)
    kw = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_extras=True, export_yup=True)
    try:
        bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    return os.path.getsize(path)


if ULTRA:
    size_b = export(os.path.join(out_dir, "machine-ultra.glb"))
    mpath = os.path.join(out_dir, "metadata.json")
    meta0 = json.load(open(mpath, encoding="utf-8")) if os.path.exists(mpath) else {}
    meta0.setdefault("lods", {})["ultra"] = {"file": "machine-ultra.glb", "triangles": lod0_tris, "bytes": size_b}
    json.dump(meta0, open(mpath, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    log(f"exported ULTRA tris={lod0_tris} bytes={size_b}")
    sys.exit(0)

blend_path = os.path.join(L.ROOT, out["blend"])
os.makedirs(os.path.dirname(blend_path), exist_ok=True)
# no .blend1 backups: renaming them sometimes fails on Windows (file briefly locked) and aborts the build
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
lod_info = {"lod0": {"file": "machine-lod0.glb", "triangles": lod0_tris, "bytes": export(os.path.join(out_dir, "machine-lod0.glb"))}}
log(f"exported LOD0 {lod_info['lod0']}")

# ----------------------------------------------------------------------------- renders
if DO_RENDER:
    import render_studio as R  # noqa: E402

    R.render_reviews(spec, root, objs, M)
    log(f"renders done ({time.time()-T0:.0f}s)")

# ----------------------------------------------------------------------------- LODs
if DO_LOD:
    PROTECT = ("Wheel_", "Tire_", "Roller_")

    def decimate_all(target, protect_ratio=0.4, skip_small=0):
        """Round rotating parts keep `protect_ratio`; the rest absorbs the remaining budget."""
        meshes = [o for o in all_meshes() if o.name not in ("Body", "Aero_Parts")]
        prot = [o for o in meshes if o.name.startswith(PROTECT)]
        others = [o for o in meshes if o not in prot]
        p_tris = sum(L.tri_count(o) for o in prot)
        o_tris = sum(L.tri_count(o) for o in others if L.tri_count(o) >= skip_small)
        fixed = sum(L.tri_count(o) for o in all_meshes() if o.name in ("Body", "Aero_Parts"))
        ro = max(0.08, min(1.0, (target - fixed - p_tris * protect_ratio) / max(o_tris, 1)))
        for o, r in [(o, ro) for o in others] + [(o, protect_ratio) for o in prot]:
            if r >= 0.999 or (skip_small and L.tri_count(o) < skip_small):
                continue
            d = o.modifiers.new("dec", "DECIMATE")
            d.ratio = r
            d.use_collapse_triangulate = True
            L.apply_modifiers(o)

    def rebuild_body(lod):
        """Swap Body/Aero for a body rebuilt from the cage at lower subdivision (keeps the silhouette)."""
        props = {}
        for name in ("Body", "Aero_Parts"):
            o = objs.pop(name, None)
            if o:
                props[name] = {k: o[k] for k in o.keys() if not k.startswith("_")}
                bpy.data.objects.remove(o, do_unlink=True)
        nb, na = make_body(lod)
        for name, o in (("Body", nb), ("Aero_Parts", na)):
            if o is None:
                continue
            o.parent = root
            objs[name] = o
            for k, v in props.get(name, {}).items():
                o[k] = v
    def swap_standins(kinds, segments):
        for o in all_meshes():
            n = o.name
            kind = None
            if n.startswith("Tire_"):
                kind, axis = "tire", ("Y" if n[-1] == "L" else "-Y")
            elif n.startswith("Wheel_"):
                kind, axis = "wheel", ("Y" if n[-1] == "L" else "-Y")
            elif n.startswith("Roller_") and (n.endswith("_lower") or n.endswith("_upper")):
                kind, axis = "roller", "Z"
            elif n.startswith("Roller_") and n.endswith("_mount"):
                kind, axis = "mount", "Z"
            if not kind or kind not in kinds:
                continue
            tmp = P.simple_rotating_mesh(kind, axis, M, segments=segments)
            old = o.data
            o.data = tmp.data
            bpy.data.objects.remove(tmp, do_unlink=True)
            bpy.data.meshes.remove(old)

    rebuild_body(1)
    swap_standins({"roller", "mount"}, 24)
    decimate_all(spec["lod"]["lod1_target"], protect_ratio=0.45, skip_small=300)
    lod_info["lod1"] = {"file": "machine-lod1.glb", "triangles": total_tris(), "bytes": export(os.path.join(out_dir, "machine-lod1.glb"))}
    log(f"exported LOD1 {lod_info['lod1']}")
    # LOD2: drop fine detail parts, then decimate harder
    for name in spec["lod"]["lod2_remove"]:
        o = objs.get(name)
        if o:
            for ch_ in list(o.children_recursive) + [o]:
                bpy.data.objects.remove(ch_, do_unlink=True)
            objs.pop(name, None)
    rebuild_body(2)
    swap_standins({"roller", "mount", "wheel", "tire"}, 10)
    decimate_all(spec["lod"]["lod2_target"], protect_ratio=1.0)
    lod_info["lod2"] = {"file": "machine-lod2.glb", "triangles": total_tris(), "bytes": export(os.path.join(out_dir, "machine-lod2.glb"))}
    log(f"exported LOD2 {lod_info['lod2']}")

meta = {
    "id": spec["id"],
    "name": spec.get("display_name", spec["id"]),
    "status": spec.get("status", "in-progress"),
    "standard": spec["standard"],
    "units": "meters (glTF, +Y up, +X forward)",
    "size_mm": [round(size[i] * 1000, 1) for i in range(3)],
    "lods": lod_info,
    "parts": parts_meta,
    "rotating_parts": {"wheels": [f"Wheel_{t}" for t in ("FL", "FR", "RL", "RR")], "tires": [f"Tire_{t}" for t in ("FL", "FR", "RL", "RR")],
                       "rollers": [f"Roller_{t}_{p}" for t in ("FL", "FR", "RL", "RR") for p in ("lower", "upper")], "wheel_axis": "Y (glTF: -Z)", "roller_axis": "Z (glTF: Y)"},
    "paintable_materials": [] if spec.get("ai_body") else ["paint_main", "paint_secondary"],
    "source": {"blend": out["blend"], "spec": argv[0], "scripts": ["scripts/blender/build_machine_hq.py", "scripts/blender/body_hq.py", "scripts/blender/parts_hq.py", "scripts/blender/mlib.py"],
               "concepts": "assets/source/concepts/machine-001/"},
    "license": ("Body shell generated with Tencent Hunyuan3D-2mini (Tencent Hunyuan 3D 2.0 Community License; outputs are not model derivatives), painted from an OpenAI-generated concept image; chassis and parts procedural." if spec.get("ai_body") else "Original procedural model created in this project. Concept images generated with OpenAI image generation (ChatGPT subscription)."),
    "validation": problems or "OK",
    "build_seconds": round(time.time() - T0, 1),
}
with open(os.path.join(out_dir, "metadata.json"), "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=2)
log(f"metadata written; total {time.time()-T0:.0f}s")
