"""Build common mechanical parts and assemble a full machine around a body GLB.

Usage:
  blender --background --factory-startup --python scripts/blender/assemble_machine.py -- <machine_spec.json> [--render]

Parts are built procedurally from assets/standards/chassis_standard.json:
  chassis tub, carbon front/rear plates, guide rollers, wheels (tire + spoked rim), motor, pinion, spur gear.
Each part is a separately named object so the game can swap parts.
Outputs: full machine GLB, .blend, optional garage-style preview renders.
"""

import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
spec = json.load(open(os.path.join(ROOT, argv[0]), encoding="utf-8-sig"))
std = json.load(open(os.path.join(ROOT, spec["standard"]), encoding="utf-8-sig"))
do_render = "--render" in argv


def log(m):
    print(f"[assemble] {m}", flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------------ materials
def principled(name, color, metallic=0.0, roughness=0.5, coat=0.0, emission=None, strength=0.0, image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    b = nt.nodes.get("Principled BSDF")
    sets = {"Base Color": tuple(color) + (1,), "Metallic": metallic, "Roughness": roughness, "Coat Weight": coat}
    if emission:
        sets["Emission Color"] = tuple(emission) + (1,)
        sets["Emission Strength"] = strength
    for k, v in sets.items():
        if k in b.inputs:
            b.inputs[k].default_value = v
    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    mat.diffuse_color = tuple(color) + (1,)
    return mat


def carbon_image(size=512, cells=8):
    """Procedural 2x2 twill carbon weave texture, saved as PNG next to the GLB textures."""
    n = size // cells
    y, x = np.mgrid[0:size, 0:size]
    cx, cy = (x // n), (y // n)
    fx, fy = (x % n) / n, (y % n) / n
    twill = ((cx + cy) // 2) % 2  # 2x2 twill diagonal
    # tow direction shading: horizontal vs vertical strands
    strand_h = 0.5 + 0.5 * np.cos((fy - 0.5) * math.pi) ** 2
    strand_v = 0.5 + 0.5 * np.cos((fx - 0.5) * math.pi) ** 2
    shade = np.where(twill == 0, strand_h * (0.75 + 0.25 * np.sin(fx * math.pi)), strand_v * (0.75 + 0.25 * np.sin(fy * math.pi)))
    val = 0.025 + 0.11 * shade
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0] = val
    rgba[..., 1] = val * 1.02
    rgba[..., 2] = val * 1.08
    rgba[..., 3] = 1.0
    img = bpy.data.images.new("carbon_weave", size, size, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(ROOT, "public", "textures", "carbon_weave_512.png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    return img


M = {
    "carbon": principled("carbon", (0.05, 0.05, 0.055), metallic=0.3, roughness=0.3, coat=1.0, image=carbon_image()),
    "chassis": principled("chassis_plastic", (0.03, 0.032, 0.036), roughness=0.55),
    "alu": principled("aluminum", (0.86, 0.87, 0.89), metallic=0.9, roughness=0.26),
    "anodized": principled("anodized_blue", (0.02, 0.12, 0.75), metallic=1.0, roughness=0.25),
    "tire": principled("tire_rubber", (0.018, 0.018, 0.02), roughness=0.85),
    "motor_can": principled("motor_can", (0.70, 0.71, 0.73), metallic=1.0, roughness=0.3),
    "motor_cap": principled("motor_endbell", (0.04, 0.04, 0.045), roughness=0.5),
    "brass": principled("brass", (0.80, 0.60, 0.28), metallic=1.0, roughness=0.3),
    "gear": principled("gear_plastic", (0.85, 0.84, 0.78), roughness=0.45),
    "copper": principled("copper", (0.85, 0.42, 0.22), metallic=1.0, roughness=0.3),
}


# ------------------------------------------------------------------ helpers
def finish(o, mat, name, bevel=0.0, smooth_angle=30):
    o.name = name
    o.data.materials.clear()
    o.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        m = o.modifiers.new("bevel", "BEVEL")
        m.width = bevel
        m.segments = 2
        m.limit_method = "ANGLE"
        bpy.ops.object.modifier_apply(modifier=m.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = (not e.is_manifold) is False and e.calc_face_angle(0) < math.radians(smooth_angle)
    bm.to_mesh(o.data)
    bm.free()
    return o


def box(center, size, mat, name, bevel=0.0003, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    return finish(o, mat, name, bevel)


def cyl(center, radius, depth, mat, name, axis="Z", verts=48, bevel=0.0002):
    rot = {"X": (0, math.radians(90), 0), "Y": (math.radians(90), 0, 0), "Z": (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center, rotation=rot)
    o = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return finish(o, mat, name, bevel)


def cut(target, cutter):
    m = target.modifiers.new("cut", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.solver = "EXACT"
    m.object = cutter
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def planar_uv(o, scale=0.012):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops:
            co = o.matrix_world @ l.vert.co
            l[uv].uv = (co.x / scale, co.y / scale)
    bm.to_mesh(o.data)
    bm.free()


def gear(center, r, teeth, thick, mat, name, axis="Y", hub_r=None):
    """Spur gear: star profile extruded along local Z, then rotated to axis."""
    bm = bmesh.new()
    depth = r * 0.12
    pts = []
    for i in range(teeth * 4):
        a = 2 * math.pi * i / (teeth * 4)
        rr = r if (i % 4) in (1, 2) else r - depth
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    bot = [bm.verts.new((x, y, -thick / 2)) for x, y in pts]
    top = [bm.verts.new((x, y, thick / 2)) for x, y in pts]
    bm.faces.new(bot[::-1])
    bm.faces.new(top)
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.location = center
    o.rotation_euler = {"X": (0, math.radians(90), 0), "Y": (math.radians(90), 0, 0), "Z": (0, 0, 0)}[axis]
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    # lightening holes
    if hub_r:
        for k in range(5):
            a = 2 * math.pi * k / 5
            off = Vector((math.cos(a), 0, math.sin(a))) * (hub_r + (r - depth - hub_r) / 2) if axis == "Y" else Vector((0, 0, 0))
            c = cyl(Vector(center) + off, (r - depth - hub_r) * 0.32, thick * 3, mat, "tmp", axis=axis, verts=24, bevel=0)
            cut(o, c)
    return finish(o, mat, name, 0, smooth_angle=20)


# ------------------------------------------------------------------ chassis
ax = std["axles"]
zA = ax["height_z"]
parts = []

tub = box((0.0, 0.0, 0.0052), (0.128, 0.058, 0.0072), M["chassis"], "chassis_tub", bevel=0.0008)
parts.append(tub)

ch = spec["chassis"]
for tag, (x0, x1) in (("front", ch["front_plate_x"]), ("rear", ch["rear_plate_x"])):
    w = ch["plate_width"]
    xc, lx = (x0 + x1) / 2, abs(x1 - x0)
    plate = box((xc, 0, ch["plate_z"]), (lx, w, ch["plate_thickness"]), M["carbon"], f"plate_{tag}", bevel=0.0004)
    # lightening slots
    for sy in (-1, 1):
        for k in range(2):
            sx = xc + (k - 0.5) * lx * 0.42
            c = cyl((sx, sy * w * 0.24, ch["plate_z"]), 0.0028, 0.01, M["carbon"], "tmp", verts=24, bevel=0)
            cut(plate, c)
    planar_uv(plate)
    parts.append(plate)

# guide rollers + stays
for tag, x in (("front", ch["roller_x"][0]), ("rear", ch["roller_x"][1])):
    for side in (1, -1):
        y = side * ch["roller_y"]
        rz = ch["plate_z"] + ch["plate_thickness"] / 2
        r = ch["roller_radius"]
        ring = cyl((x, y, rz + 0.0035), r, 0.0042, M["alu"], f"roller_{tag}_{'L' if side > 0 else 'R'}", verts=48, bevel=0.0004)
        # groove
        grv = cyl((x, y, rz + 0.0035), r + 0.001, 0.0008, M["alu"], "tmp", verts=48, bevel=0)
        inner = cyl((x, y, rz + 0.0035), r - 0.0007, 0.0012, M["alu"], "tmp2", verts=48, bevel=0)
        cut(grv, inner)
        cut(ring, grv)
        bearing = cyl((x, y, rz + 0.0059), r * 0.55, 0.0012, M["anodized"], f"roller_cap_{tag}_{side}", verts=32, bevel=0.0002)
        screw = cyl((x, y, rz + 0.0072), 0.0016, 0.0016, M["alu"], f"roller_screw_{tag}_{side}", verts=6, bevel=0.0002)
        spacer = cyl((x, y, rz + 0.0007), r * 0.45, 0.0014, M["anodized"], f"roller_spacer_{tag}_{side}", verts=32, bevel=0.0002)
        parts += [join([ring, bearing, screw, spacer], f"roller_{tag}_{'L' if side > 0 else 'R'}")]

# wheels
tire_r = std["tire"]["diameter"] / 2
tire_w = std["tire"]["width"]
for tag, x in (("front", ax["front_x"]), ("rear", ax["rear_x"])):
    for side in (1, -1):
        y = side * std["track"] / 2
        t = cyl((x, y, zA), tire_r, tire_w, M["tire"], "tire", axis="Y", verts=64, bevel=0.0012)
        # tread grooves
        for g in (-0.0022, 0.0022):
            ring = cyl((x, y + g, zA), tire_r + 0.001, 0.0006, M["tire"], "tmp", axis="Y", verts=64, bevel=0)
            inner = cyl((x, y + g, zA), tire_r - 0.0004, 0.002, M["tire"], "tmp2", axis="Y", verts=64, bevel=0)
            cut(ring, inner)
            cut(t, ring)
        face_y = y + side * (tire_w / 2 - 0.0012)
        rim_r = tire_r * 0.64
        # recess the tire face where the rim sits
        rec = cyl((x, face_y + side * 0.002, zA), rim_r, 0.004, M["tire"], "tmp", axis="Y", verts=64, bevel=0)
        cut(t, rec)
        barrel = cyl((x, y + side * 0.0006, zA), rim_r, tire_w - 0.0026, M["alu"], "rim_barrel", axis="Y", verts=64, bevel=0.0003)
        lip = cyl((x, face_y, zA), rim_r, 0.0008, M["alu"], "rim_lip", axis="Y", verts=64, bevel=0.0002)
        cut(lip, cyl((x, face_y, zA), rim_r * 0.86, 0.002, M["alu"], "tmp", axis="Y", verts=64, bevel=0))
        spokes = []
        for k in range(6):
            a = 2 * math.pi * k / 6 + (0.15 if tag == "rear" else 0)
            cx, cz = x + math.cos(a) * rim_r * 0.5, zA + math.sin(a) * rim_r * 0.5
            s = box((cx, face_y - side * 0.0003, cz), (rim_r * 0.95, 0.0012, 0.0016), M["alu"], "spoke", bevel=0.0002, rot=(0, -a, 0))
            spokes.append(s)
        hub = cyl((x, face_y + side * 0.0002, zA), rim_r * 0.28, 0.0016, M["anodized"], "hub", axis="Y", verts=6, bevel=0.0002)
        wheel_rim = join([barrel, lip, hub] + spokes, f"rim_{tag}_{'L' if side > 0 else 'R'}")
        t.name = f"tire_{tag}_{'L' if side > 0 else 'R'}"
        parts += [t, wheel_rim]
    shaft = cyl((x, 0, zA), 0.0012, std["track"] - 0.004, M["alu"], f"axle_{tag}", axis="Y", verts=16, bevel=0)
    parts.append(shaft)

# motor + gears (rear, transverse motor in the body opening)
mo = spec["motor"]
mx, mz = mo["x"], mo["z"]
can = cyl((mx, 0, mz), mo["radius"], mo["length"], M["motor_can"], "motor_can", axis="Y", verts=48, bevel=0.0005)
for sy in (-1, 1):  # flats on the can like a real toy motor
    c = box((mx, 0, mz + sy * (mo["radius"] * 0.8 + 0.005)), (0.03, mo["length"] + 0.01, 0.01), M["motor_can"], "tmp", bevel=0)
    cut(can, c)
endbell = cyl((mx, -mo["length"] / 2 - 0.0016, mz), mo["radius"] * 0.92, 0.0034, M["motor_cap"], "motor_endbell", axis="Y", verts=48, bevel=0.0004)
term_a = box((mx + 0.003, -mo["length"] / 2 - 0.0036, mz + 0.004), (0.0016, 0.0006, 0.004), M["copper"], "terminal_a", bevel=0.0001)
term_b = box((mx - 0.003, -mo["length"] / 2 - 0.0036, mz + 0.004), (0.0016, 0.0006, 0.004), M["copper"], "terminal_b", bevel=0.0001)
vents = []
for k in range(4):
    a = math.radians(30 + k * 40)
    v = box((mx + math.cos(a) * mo["radius"] * 0.98, 0.002, mz + math.sin(a) * mo["radius"] * 0.6), (0.0012, mo["length"] * 0.5, 0.0005), M["motor_cap"], "vent", bevel=0)
    vents.append(v)
motor = join([can, endbell, term_a, term_b] + vents, "motor")
parts.append(motor)
pin_y = mo["length"] / 2 + 0.0018
pinion = gear((mx, pin_y, mz), 0.0032, 8, 0.0028, M["brass"], "pinion", axis="Y")
parts.append(pinion)
spur_r = math.dist((mx, mz), (ax["rear_x"], zA)) - 0.0032 + 0.0005
spur = gear((ax["rear_x"], pin_y, zA), spur_r, 30, 0.0024, M["gear"], "spur_gear", axis="Y", hub_r=0.0022)
parts.append(spur)

# ------------------------------------------------------------------ body
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, spec["body_glb"]))
body_objs = [o for o in bpy.context.selected_objects if o.type == "MESH"]
for o in body_objs:
    o.name = "body"
parts += body_objs

# ------------------------------------------------------------------ validation
allpts = [o.matrix_world @ v.co for o in parts for v in o.data.vertices]
lo = Vector((min(p.x for p in allpts), min(p.y for p in allpts), min(p.z for p in allpts)))
hi = Vector((max(p.x for p in allpts), max(p.y for p in allpts), max(p.z for p in allpts)))
size = hi - lo
tris = 0
for o in parts:
    tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
lim = std["limits"]
probs = [n for n, v, l in (("length", size.x, lim["length"]), ("width", size.y, lim["width"]), ("height", size.z, lim["height"])) if v > l + 1e-6]
log(f"objects={len(parts)} tris~{tris} size_mm=({size.x*1000:.1f}, {size.y*1000:.1f}, {size.z*1000:.1f}) min_z_mm={lo.z*1000:.2f}")
log("validation: " + ("OK" if not probs else "over limit: " + ", ".join(probs)))

# ------------------------------------------------------------------ export
out = spec["output"]
glb = os.path.join(ROOT, out["glb"])
os.makedirs(os.path.dirname(glb), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
for o in parts:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True)
log(f"wrote {glb} ({os.path.getsize(glb)} bytes)")

# ------------------------------------------------------------------ garage render
if do_render:
    floor_mat = principled("workbench", (0.03, 0.032, 0.038), metallic=0.5, roughness=0.32)
    bpy.ops.mesh.primitive_plane_add(size=1.2, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.data.materials.append(floor_mat)
    # grid lines on the bench
    grid_mat = principled("grid", (0.08, 0.1, 0.14), roughness=0.4, emission=(0.1, 0.25, 0.6), strength=0.15)
    for i in range(-12, 13):
        box((i * 0.025, 0, 0.00005), (0.0004, 0.6, 0.0001), grid_mat, "grid_x", bevel=0)
        box((0, i * 0.025, 0.00005), (0.6, 0.0004, 0.0001), grid_mat, "grid_y", bevel=0)
    led = principled("led", (0.3, 0.6, 1.0), emission=(0.25, 0.55, 1.0), strength=25)
    wall_mat = principled("wall", (0.015, 0.016, 0.02), metallic=0.6, roughness=0.4)
    box((0, 0.30, 0.15), (1.2, 0.01, 0.30), wall_mat, "wall", bevel=0)
    box((-0.30, 0, 0.15), (0.01, 1.2, 0.30), wall_mat, "wall2", bevel=0)
    for z in (0.06, 0.16):
        box((0, 0.294, z), (1.0, 0.003, 0.004), led, "led_strip", bevel=0)
        box((-0.294, 0, z), (0.003, 1.0, 0.004), led, "led_strip2", bevel=0)
    box((0.12, -0.18, 0.0015), (0.25, 0.003, 0.002), led, "led_bench", bevel=0)

    def area(name, loc, energy, color, size):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy, ld.color, ld.size = energy, color, size
        o = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 0.015)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    area("key", (0.22, -0.22, 0.30), 3.5, (1, 1, 1), 0.2)
    area("rim", (-0.25, 0.22, 0.12), 4.0, (0.3, 0.55, 1.0), 0.2)
    area("top", (0, 0, 0.35), 1.2, (0.9, 0.95, 1.0), 0.5)
    area("front_fill", (0.30, 0.05, 0.06), 0.8, (0.8, 0.9, 1.0), 0.2)
    area("side_soft", (0.05, -0.30, 0.05), 1.6, (0.9, 0.95, 1.0), 0.35)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.045, 0.05, 0.065, 1)
    scene.world = world
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            pass
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 55
    cam = bpy.data.objects.new("cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    target = Vector((0.0, 0.0, 0.016))
    prefix = os.path.join(ROOT, out["preview_prefix"])
    os.makedirs(os.path.dirname(prefix), exist_ok=True)
    for name, loc in {"hero": (0.21, -0.17, 0.12), "rear34": (-0.22, -0.16, 0.11), "top": (0.02, -0.06, 0.30), "side": (0.0, -0.33, 0.03)}.items():
        cam.location = loc
        cam.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
        log(f"render {scene.render.filepath}")

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, out["blend"]))
log("saved blend")
