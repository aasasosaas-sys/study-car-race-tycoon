"""Build a machine body shell procedurally in Blender (background mode).

Usage:
  blender --background --factory-startup --python scripts/blender/build_body.py -- <body_spec.json> [--render]

The body spec lists cross-section stations (rear -> front) and material bands.
Dimensions follow assets/standards/chassis_standard.json (meters, +X forward, +Y left, +Z up).

Outputs (paths come from the spec "output" block):
  - .blend source file
  - .glb (modifiers applied)
  - optional preview renders (with placeholder wheels that are NOT exported)
"""

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
spec_path = os.path.join(ROOT, argv[0])
do_render = "--render" in argv

with open(spec_path, encoding="utf-8-sig") as f:
    spec = json.load(f)
with open(os.path.join(ROOT, spec["standard"]), encoding="utf-8-sig") as f:
    std = json.load(f)

ZB = std["body"]["bottom_z"]


def log(msg):
    print(f"[build_body] {msg}", flush=True)


# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0


# ---------------------------------------------------------------- materials
def make_material(name, cfg):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    values = {
        "Base Color": tuple(cfg["color"]) + (1.0,),
        "Metallic": cfg.get("metallic", 0.0),
        "Roughness": cfg.get("roughness", 0.5),
        "Coat Weight": cfg.get("coat", 0.0),
        "Coat Roughness": cfg.get("coat_roughness", 0.05),
    }
    if "emission" in cfg:
        values["Emission Color"] = tuple(cfg["emission"]) + (1.0,)
        values["Emission Strength"] = cfg.get("emission_strength", 5.0)
    for key, val in values.items():
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = val
    mat.diffuse_color = tuple(cfg["color"]) + (1.0,)
    mat.metallic = cfg.get("metallic", 0.0)
    mat.roughness = cfg.get("roughness", 0.5)
    return mat


mat_names = list(spec["materials"].keys())
materials = {n: make_material(f"{spec['id']}_{n}", c) for n, c in spec["materials"].items()}
mat_index = {n: i for i, n in enumerate(mat_names)}


# ---------------------------------------------------------------- loft shell
def half_profile(st):
    """Half cross-section points (y, z) from bottom-outer to centerline top."""
    wb, ws, zs, wi, zd, wc, zc = (st[k] for k in ("wb", "ws", "zs", "wi", "zd", "wc", "zc"))
    flare = st.get("flare", 0.0015)
    return [
        (wb, ZB),  # P0 bottom outer
        (wb + flare, ZB + st.get("z1", 0.007)),  # P1 lower side bulge
        (ws, zs),  # P2 shoulder edge
        (ws - st.get("crest_in", 0.005), zs + st.get("crest_up", 0.0015)),  # P3 fender crest
        (wi, zd),  # P4 deck valley
        (wc, zc - st.get("canopy_drop", 0.004)),  # P5 canopy side
        (0.0, zc),  # P6 centerline top
    ]


def resample_stations(src, steps):
    """Catmull-Rom resample of station parameters for smooth longitudinal curves."""
    keys = [k for k in src[0] if isinstance(src[0][k], (int, float))]
    for st in src:
        for k in ("flare", "z1", "crest_in", "crest_up", "canopy_drop"):
            st.setdefault(k, {"flare": 0.0015, "z1": 0.007, "crest_in": 0.005, "crest_up": 0.0015, "canopy_drop": 0.004}[k])
    keys = sorted(set(keys) | {"flare", "z1", "crest_in", "crest_up", "canopy_drop"})
    n = len(src)
    out = []
    for s in range(n - 1):
        p0, p1, p2, p3 = src[max(s - 1, 0)], src[s], src[s + 1], src[min(s + 2, n - 1)]
        for k in range(steps):
            t = k / steps
            t2, t3 = t * t, t * t * t
            st = {}
            for key in keys:
                a, b, c, d = p0[key], p1[key], p2[key], p3[key]
                st[key] = 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
            out.append(st)
    out.append(dict(src[-1]))
    return out


stations = resample_stations(spec["stations"], spec.get("resample_steps", 4))
NP = 7  # half-profile points
ring_len = NP * 2 - 1  # mirrored, centerline shared

bm = bmesh.new()
rings = []
for st in stations:
    hp = half_profile(st)
    pts = [(y, z) for (y, z) in hp] + [(-y, z) for (y, z) in reversed(hp[:-1])]
    rings.append([bm.verts.new((st["x"], y, z)) for (y, z) in pts])
bm.verts.ensure_lookup_table()


def band_material(seg_index, x_mid, band):
    """Return material name for profile band `band` (0..5 from bottom) at station segment."""
    for rule in spec["material_bands"]:
        if band in rule["bands"] and rule["x"][0] <= x_mid <= rule["x"][1]:
            return rule["material"]
    return "paint"


for s in range(len(rings) - 1):
    a, b = rings[s], rings[s + 1]
    x_mid = (stations[s]["x"] + stations[s + 1]["x"]) / 2
    for i in range(ring_len - 1):
        f = bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
        band = i if i < NP - 1 else (ring_len - 2 - i)
        f.material_index = mat_index[band_material(s, x_mid, band)]

# end caps (front reversed for outward normals is fixed by recalc below)
for ring in (rings[0], rings[-1]):
    f = bm.faces.new(ring)
    f.material_index = mat_index["paint"]

# bottom: fill the remaining boundary loop
boundary = [e for e in bm.edges if e.is_boundary]
res = bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
for f in res["faces"]:
    f.material_index = mat_index[spec.get("bottom_material", "paint")]

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

mesh = bpy.data.meshes.new(f"{spec['id']}_body")
bm.to_mesh(mesh)
bm.free()
body = bpy.data.objects.new(f"{spec['id']}_body", mesh)
scene.collection.objects.link(body)
for n in mat_names:
    body.data.materials.append(materials[n])


# ---------------------------------------------------------------- helpers
def add_box(name, center, size, rot=(0, 0, 0), material="paint"):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(materials[material])
    return o


def apply_all_modifiers(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def boolean(target, cutter, op):
    mod = target.modifiers.new(f"bool_{cutter.name}", "BOOLEAN")
    mod.operation = op
    mod.solver = "EXACT"
    mod.object = cutter
    if hasattr(mod, "material_mode"):
        mod.material_mode = "TRANSFER"
    apply_all_modifiers(target)
    bpy.data.objects.remove(cutter, do_unlink=True)


# ---------------------------------------------------------------- wheel arches
arch = std["wheel_arch"]
for ax_name in ("front_x", "rear_x"):
    x = std["axles"][ax_name]
    for side in (1, -1):
        y_in = arch["inner_y"]
        length = 0.03
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=48,
            radius=arch["radius"],
            depth=length,
            location=(x, side * (y_in + length / 2), std["axles"]["height_z"]),
            rotation=(math.radians(90), 0, 0),
        )
        cyl = bpy.context.active_object
        cyl.name = f"arch_{ax_name}_{side}"
        cyl.data.materials.append(materials[spec.get("arch_material", "paint")])
        boolean(body, cyl, "DIFFERENCE")

# ---------------------------------------------------------------- spoiler
sp = spec.get("spoiler")
if sp:
    parts = []
    tilt = math.radians(sp.get("tilt_deg", -8))
    parts.append(add_box("wing", sp["wing_center"], sp["wing_size"], rot=(0, tilt, 0), material=sp.get("material", "paint")))
    for side in (1, -1):
        c = sp["endplate_center"]
        parts.append(add_box(f"endplate_{side}", (c[0], side * c[1], c[2]), sp["endplate_size"], material=sp.get("endplate_material", sp.get("material", "paint"))))
        s = sp["stay_center"]
        parts.append(add_box(f"stay_{side}", (s[0], side * s[1], s[2]), sp["stay_size"], material=sp.get("stay_material", "paint")))
    for p in parts:
        mod = p.modifiers.new("bevel", "BEVEL")
        mod.width = 0.0004
        mod.segments = 2
        apply_all_modifiers(p)
    # join into body
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()

# ---------------------------------------------------------------- extras (lights, intakes, fins, openings)
for i, ex in enumerate(spec.get("extras", [])):
    sides = (1, -1) if ex.get("mirror_y") else (1,)
    for side in sides:
        c = ex["center"]
        rd = ex.get("rot_deg", [0, 0, 0])
        rot = (math.radians(rd[0]) * side, math.radians(rd[1]), math.radians(rd[2]) * side)
        o = add_box(f"extra_{i}_{side}", (c[0], side * c[1], c[2]), ex["size"], rot=rot, material=ex.get("material", "paint"))
        if ex.get("bevel"):
            m = o.modifiers.new("bevel", "BEVEL")
            m.width = ex["bevel"]
            m.segments = 2
            apply_all_modifiers(o)
        if ex.get("op", "union") == "difference":
            boolean(body, o, "DIFFERENCE")
        else:
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            body.select_set(True)
            bpy.context.view_layer.objects.active = body
            bpy.ops.object.join()

# ---------------------------------------------------------------- finishing
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.context.view_layer.objects.active = body

# smooth shading with sharp character lines (marked on quads/ngons first, then triangulate)
sharp_angle = math.radians(spec.get("sharp_angle_deg", 22))
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
for f in bm.faces:
    f.smooth = True
for e in bm.edges:
    if not e.is_manifold:
        e.smooth = False
        continue
    e.smooth = e.calc_face_angle(0.0) < sharp_angle
bm.to_mesh(body.data)
bm.free()
body.data.update()
tri = body.modifiers.new("tri", "TRIANGULATE")
apply_all_modifiers(body)

# validation
pts = [body.matrix_world @ v.co for v in body.data.vertices]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
size = hi - lo
tris = len(body.data.polygons)
log(f"tris={tris} size_mm=({size.x*1000:.1f}, {size.y*1000:.1f}, {size.z*1000:.1f}) z_range_mm=({lo.z*1000:.1f}, {hi.z*1000:.1f})")
lim = std["limits"]
problems = []
if size.x > std["body"]["max_length"] + 1e-6:
    problems.append(f"length {size.x*1000:.1f}mm > {std['body']['max_length']*1000}mm")
if size.y > lim["width"]:
    problems.append("width over limit")
if hi.z > lim["height"]:
    problems.append("height over limit")
log("validation: " + ("OK" if not problems else "; ".join(problems)))

# ---------------------------------------------------------------- outputs
out = spec["output"]
blend_path = os.path.join(ROOT, out["blend"])
glb_path = os.path.join(ROOT, out["glb"])
os.makedirs(os.path.dirname(blend_path), exist_ok=True)
os.makedirs(os.path.dirname(glb_path), exist_ok=True)

bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True, export_apply=True)
log(f"wrote {glb_path} ({os.path.getsize(glb_path)} bytes)")

# ---------------------------------------------------------------- preview render (placeholder wheels, not exported)
if do_render:
    wheel_mat = make_material("placeholder_tire", {"color": [0.02, 0.02, 0.02], "roughness": 0.8})
    rim_mat = make_material("placeholder_rim", {"color": [0.6, 0.62, 0.65], "metallic": 1.0, "roughness": 0.3})
    r = std["tire"]["diameter"] / 2
    w = std["tire"]["width"]
    for ax_name in ("front_x", "rear_x"):
        for side in (1, -1):
            loc = (std["axles"][ax_name], side * std["track"] / 2, std["axles"]["height_z"])
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=w, location=loc, rotation=(math.radians(90), 0, 0))
            t = bpy.context.active_object
            t.name = "PLACEHOLDER_tire"
            t.data.materials.append(wheel_mat)
            bpy.ops.object.shade_smooth()
            bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r * 0.62, depth=w + 0.0006, location=loc, rotation=(math.radians(90), 0, 0))
            h = bpy.context.active_object
            h.name = "PLACEHOLDER_rim"
            h.data.materials.append(rim_mat)

    # ground
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_material("ground", {"color": [0.035, 0.037, 0.042], "roughness": 0.35, "metallic": 0.2}))

    # lights
    def area(name, loc, energy, color, size):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo_ = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo_)
        lo_.location = loc
        lo_.rotation_euler = (Vector((0, 0, 0.02)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    area("key", (0.25, -0.25, 0.30), 4.0, (1.0, 1.0, 1.0), 0.25)
    area("rim_blue", (-0.30, 0.20, 0.15), 3.0, (0.35, 0.55, 1.0), 0.2)
    area("fill", (0.10, 0.30, 0.10), 1.0, (0.85, 0.9, 1.0), 0.3)
    area("top", (0.0, 0.0, 0.35), 1.5, (1.0, 1.0, 1.0), 0.4)

    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.014, 0.02, 1)
    scene.world = world

    for engine in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 800
    try:
        scene.view_settings.view_transform = "AgX"
    except TypeError:
        pass

    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 50
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    target = Vector((0.0, 0.0, 0.018))
    views = {"front34": (0.24, -0.21, 0.14), "rear34": (-0.25, -0.20, 0.13), "side": (0.0, -0.36, 0.035), "top": (0.0, -0.001, 0.36)}
    prefix = os.path.join(ROOT, out["preview_prefix"])
    os.makedirs(os.path.dirname(prefix), exist_ok=True)
    for name, loc in views.items():
        cam.location = loc
        cam.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
        log(f"render {scene.render.filepath}")

    # keep placeholders out of the saved source file
    for o in list(scene.objects):
        if o.name.startswith("PLACEHOLDER") or o.name in ("cam",):
            bpy.data.objects.remove(o, do_unlink=True)

bpy.ops.wm.save_as_mainfile(filepath=blend_path)
log(f"wrote {blend_path}")
