"""Shared Blender helpers for the HQ machine pipeline (chapter 37).

Conventions: meters, +X forward, +Y left, +Z up. Origin = ground, midway between axles.
All generated textures are written to public/textures/ so GLB exports can embed them.
"""

import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TEX_DIR = os.path.join(ROOT, "public", "textures")


def log(msg):
    print(f"[mlib] {msg}", flush=True)


# ----------------------------------------------------------------------------- scene
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = "METRIC"
    return s


def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.01
    e.location = loc
    return link(e, parent)


def mesh_obj(name, bm, mat=None, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    link(o, parent)
    if mat is not None:
        o.data.materials.append(mat)
    return o


def select_only(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def apply_modifiers(o):
    select_only(o)
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def apply_transform(o, loc=False, rot=True, scale=True):
    select_only(o)
    bpy.ops.object.transform_apply(location=loc, rotation=rot, scale=scale)


def join(objs, name):
    objs = [o for o in objs if o is not None]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def boolean(target, cutter, op="DIFFERENCE", keep=False):
    """Boolean with a safety net: Blender's exact solver sometimes wipes the whole mesh (seen on the
    bumper plates). Then the float solver is tried, and if that fails too the cut is skipped."""
    before = target.data.copy()
    n0 = len(target.data.vertices)
    dims0 = target.dimensions.copy()
    for solver in ("EXACT", "FLOAT", "FAST"):
        m = target.modifiers.new("bool", "BOOLEAN")
        m.operation = op
        try:
            m.solver = solver
        except TypeError:
            target.modifiers.remove(m)
            continue
        m.object = cutter
        if hasattr(m, "material_mode"):
            m.material_mode = "TRANSFER"
        apply_modifiers(target)
        n1 = len(target.data.vertices)
        d1 = target.dimensions
        # a cut must not wipe the mesh or change its outer size (a broken solve shrinks or explodes it)
        same_size = all(d1[i] >= dims0[i] * 0.6 - 1e-6 and d1[i] <= dims0[i] * 1.02 + 1e-6 for i in range(3))
        if op == "UNION" or (n1 >= max(4, n0 * 0.3) and same_size):
            break
        print(f"[mlib] boolean {solver} on {target.name} left {n1}/{n0} vertices, retrying")
        broken = target.data
        target.data = before.copy()
        bpy.data.meshes.remove(broken)
    else:
        print(f"[mlib] boolean on {target.name} skipped (all solvers failed)")
    bpy.data.meshes.remove(before)
    if not keep:
        bpy.data.objects.remove(cutter, do_unlink=True)


def bevel(o, width, segments=2, angle_deg=30, limit="ANGLE"):
    m = o.modifiers.new("bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = limit
    if limit == "ANGLE":
        m.angle_limit = math.radians(angle_deg)
    m.miter_outer = "MITER_ARC"
    apply_modifiers(o)


def smooth_by_angle(o, angle_deg=35):
    """Smooth shading with sharp edges above the angle (works for GLB export)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    lim = math.radians(angle_deg)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = e.is_manifold and e.calc_face_angle(0.0) < lim
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def triangulate(o):
    m = o.modifiers.new("tri", "TRIANGULATE")
    m.keep_custom_normals = True
    apply_modifiers(o)


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def set_material(o, mat):
    o.data.materials.clear()
    o.data.materials.append(mat)


# ----------------------------------------------------------------------------- primitives
def lathe(name, profile, segments=64, closed=True, mat=None, axis="Z", center=(0, 0, 0), parent=None):
    """Revolve a (radius, height) profile around local Z, then orient to `axis`."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    if closed:
        edges.append(bm.edges.new((verts[-1], verts[0])))
    geom = verts + edges
    bmesh.ops.spin(bm, geom=geom, cent=(0, 0, 0), axis=(0, 0, 1), dvec=(0, 0, 0), angle=2 * math.pi, steps=segments, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, mat, parent)
    orient(o, axis)
    o.location = center
    return o


def orient(o, axis):
    if axis == "Y":
        o.rotation_euler = (math.radians(-90), 0, 0)  # local +Z -> world +Y
    elif axis == "-Y":
        o.rotation_euler = (math.radians(90), 0, 0)
    elif axis == "X":
        o.rotation_euler = (0, math.radians(90), 0)
    apply_transform(o, rot=True, scale=True)


def box(name, center, size, mat=None, rot=(0, 0, 0), bevel_w=0.0, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    apply_transform(o, rot=False, scale=True)
    if mat is not None:
        set_material(o, mat)
    if bevel_w:
        bevel(o, bevel_w, 2)
    if parent is not None:
        o.parent = parent
    return o


def cylinder(name, center, radius, depth, mat=None, axis="Z", verts=48, bevel_w=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    orient(o, axis)
    o.location = center
    if mat is not None:
        set_material(o, mat)
    if bevel_w:
        bevel(o, bevel_w, 2)
    return o


def extrude_polygon(name, pts2d, z0, thickness, mat=None, holes=()):
    """Flat plate from a 2D outline in the XY plane (counter-clockwise), extruded along +Z."""
    bm = bmesh.new()
    bot = [bm.verts.new((x, y, z0)) for x, y in pts2d]
    f = bm.faces.new(bot)
    res = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [v for v in res["geom"] if isinstance(v, bmesh.types.BMVert)]
    for v in top:
        v.co.z += thickness
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, mat)
    for (hx, hy, hr) in holes:
        c = cylinder("hole", (hx, hy, z0 + thickness / 2), hr, thickness * 4, verts=24)
        boolean(o, c)
    return o


def rounded_rect(cx, cy, lx, ly, r, n=6):
    pts = []
    corners = [(cx + lx / 2 - r, cy + ly / 2 - r, 0), (cx - lx / 2 + r, cy + ly / 2 - r, 90), (cx - lx / 2 + r, cy - ly / 2 + r, 180), (cx + lx / 2 - r, cy - ly / 2 + r, 270)]
    for (x, y, a0) in corners:
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((x + r * math.cos(a), y + r * math.sin(a)))
    return pts


def stadium_cutter(name, p0, p1, radius, depth, z):
    """Slot cutter between two XY points."""
    c0 = cylinder(name, (p0[0], p0[1], z), radius, depth, verts=24)
    c1 = cylinder(name + "b", (p1[0], p1[1], z), radius, depth, verts=24)
    mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, z)
    length = math.dist(p0, p1)
    ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    b = box(name + "c", mid, (length, radius * 2, depth), rot=(0, 0, ang))
    return join([c0, c1, b], name)


def cap_screw(name, pos, mat, head_r=0.0019, head_h=0.0016, direction="Z", socket_mat=None):
    """Socket-head cap screw head (visible part) with hex socket."""
    prof = [(0.0, 0.0), (head_r, 0.0), (head_r, head_h * 0.8), (head_r * 0.85, head_h), (0.0, head_h)]
    o = lathe(name, prof, segments=32, closed=True, mat=mat, axis="Z")
    hexc = cylinder("hex", (0, 0, head_h), head_r * 0.5, head_h, verts=6)
    boolean(o, hexc)
    if direction == "-Z":
        o.rotation_euler = (math.pi, 0, 0)
        apply_transform(o)
    o.location = pos
    apply_transform(o, loc=True)
    return o


# ----------------------------------------------------------------------------- UVs
def box_uv(o, scale=0.01):
    """Per-face box projection (world space), good enough for tiling material textures."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uv = bm.loops.layers.uv.verify()
    mw = o.matrix_world
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal)
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            co = mw @ l.vert.co
            if ax == 0:
                l[uv].uv = (co.y / scale, co.z / scale)
            elif ax == 1:
                l[uv].uv = (co.x / scale, co.z / scale)
            else:
                l[uv].uv = (co.x / scale, co.y / scale)
    bm.to_mesh(o.data)
    bm.free()


# ----------------------------------------------------------------------------- textures
def _save_image(name, arr, non_color=False):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(arr[..., :3], 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    os.makedirs(TEX_DIR, exist_ok=True)
    img.filepath_raw = os.path.join(TEX_DIR, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    return img


def _height_to_normal(h, strength):
    gy, gx = np.gradient(h)
    nx, ny, nz = -gx * strength, -gy * strength, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], -1)


def carbon_textures(size=1024, cells=16):
    n = size // cells
    y, x = np.mgrid[0:size, 0:size]
    cx, cy = x // n, y // n
    fx, fy = (x % n) / n, (y % n) / n
    twill = ((cx + cy) // 2) % 2
    tow_h = np.sin(fy * math.pi) ** 0.6
    tow_v = np.sin(fx * math.pi) ** 0.6
    fiber_h = 0.85 + 0.15 * np.sin(fy * math.pi * 14) ** 2
    fiber_v = 0.85 + 0.15 * np.sin(fx * math.pi * 14) ** 2
    height = np.where(twill == 0, tow_h * fiber_h, tow_v * fiber_v)
    sheen = np.where(twill == 0, 0.55 + 0.45 * tow_h, 0.35 + 0.35 * tow_v)
    val = 0.018 + 0.075 * sheen
    base = np.stack([val, val * 1.03, val * 1.1], -1)
    normal = _height_to_normal(height, 2.5)
    return _save_image("carbon_twill_base", base), _save_image("carbon_twill_normal", normal, True)


def flake_normal(size=512, seed=7):
    rng = np.random.default_rng(seed)
    h = rng.random((size, size)).astype(np.float32)
    return _save_image("paint_flake_normal", _height_to_normal(h, 0.35), True)


def rubber_normal(size=512, seed=11):
    rng = np.random.default_rng(seed)
    h = rng.random((size, size)).astype(np.float32)
    k = np.ones(5) / 5
    h = np.apply_along_axis(lambda r: np.convolve(r, k, "same"), 0, h)
    h = np.apply_along_axis(lambda r: np.convolve(r, k, "same"), 1, h)
    return _save_image("rubber_micro_normal", _height_to_normal(h, 6.0), True)


def machined_normal(size=512):
    y, x = np.mgrid[0:size, 0:size]
    h = (np.sin(y * 0.9) * 0.5 + 0.5) * 0.6 + np.random.default_rng(3).random((size, size)) * 0.4
    return _save_image("alu_machined_normal", _height_to_normal(h.astype(np.float32), 0.6), True)


# ----------------------------------------------------------------------------- materials
def pbr(name, color, metallic=0.0, roughness=0.5, coat=0.0, coat_rough=0.03, base_tex=None, normal_tex=None,
        normal_strength=1.0, emission=None, emission_strength=0.0, transmission=0.0, ior=1.45):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    b = nt.nodes.get("Principled BSDF")
    vals = {"Base Color": tuple(color) + (1.0,), "Metallic": metallic, "Roughness": roughness,
            "Coat Weight": coat, "Coat Roughness": coat_rough, "Transmission Weight": transmission, "IOR": ior}
    if emission:
        vals["Emission Color"] = tuple(emission) + (1.0,)
        vals["Emission Strength"] = emission_strength
    for k, v in vals.items():
        if k in b.inputs:
            b.inputs[k].default_value = v
    if base_tex is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = base_tex
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if normal_tex is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = normal_tex
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    mat.diffuse_color = tuple(color) + (1.0,)
    mat.metallic = metallic
    mat.roughness = roughness
    return mat


def honeycomb_textures(size=512, cells=12):
    """Hexagonal grille: dark base with bright cell walls + matching normal map."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    s = size / cells
    # axial hex grid distance
    q = (x * math.sqrt(3) / 3 - y / 3) / (s / 2)
    r = (y * 2 / 3) / (s / 2)
    cx, cz = q, r
    cy = -cx - cz
    rx, ry, rz = np.round(cx), np.round(cy), np.round(cz)
    dx, dy, dz = np.abs(rx - cx), np.abs(ry - cy), np.abs(rz - cz)
    d = np.maximum(np.maximum(dx, dy), dz)  # 0 at cell center, ~0.5 at wall
    wall = np.clip((d - 0.36) / 0.14, 0, 1)
    height = 1.0 - wall
    base_v = 0.012 + 0.09 * wall
    base = np.stack([base_v, base_v * 1.02, base_v * 1.08], -1)
    return _save_image("grille_honeycomb_base", base), _save_image("grille_honeycomb_normal", _height_to_normal(height, 4.0), True)


def build_materials(paint_color=(0.006, 0.035, 0.30), paint2_color=(0.85, 0.86, 0.88), anodized_color=(0.04, 0.22, 0.95), paint_metallic=0.85,
                    rim_color=None, rim_metallic=0.9, roller_color=None):
    cb, cn = carbon_textures()
    flake = flake_normal()
    rub = rubber_normal()
    mach = machined_normal()
    hb, hn = honeycomb_textures()
    return {
        "grille": pbr("grille_honeycomb", (0.03, 0.03, 0.035), metallic=0.6, roughness=0.45, base_tex=hb, normal_tex=hn, normal_strength=0.8),
        "paint": pbr("paint_main", paint_color, metallic=paint_metallic, roughness=0.34, coat=1.0, coat_rough=0.02, normal_tex=flake, normal_strength=0.12),
        "paint2": pbr("paint_secondary", paint2_color, metallic=0.6, roughness=0.3, coat=1.0, coat_rough=0.02, normal_tex=flake, normal_strength=0.08),
        "carbon": pbr("carbon_fiber", (0.05, 0.05, 0.055), metallic=0.25, roughness=0.32, coat=1.0, coat_rough=0.03, base_tex=cb, normal_tex=cn, normal_strength=0.35),
        "alu": pbr("aluminum_machined", (0.91, 0.92, 0.93), metallic=1.0, roughness=0.24, normal_tex=mach, normal_strength=0.15),
        "anodized": pbr("aluminum_anodized", anodized_color, metallic=1.0, roughness=0.3),
        "rim": pbr("wheel_rim", rim_color or (0.91, 0.92, 0.93), metallic=rim_metallic if rim_color else 1.0, roughness=0.3 if rim_color else 0.24, normal_tex=None if rim_color else mach, normal_strength=0.15),
        "roller": pbr("roller_body", roller_color or (0.91, 0.92, 0.93), metallic=0.85 if roller_color else 1.0, roughness=0.3, normal_tex=mach, normal_strength=0.12),
        "steel": pbr("steel_screw", (0.72, 0.73, 0.75), metallic=1.0, roughness=0.3),
        "rubber": pbr("rubber_tire", (0.022, 0.022, 0.024), metallic=0.0, roughness=0.82, normal_tex=rub, normal_strength=0.4),
        "abs": pbr("abs_black", (0.022, 0.023, 0.026), metallic=0.0, roughness=0.5),
        "satin": pbr("satin_black_metal", (0.03, 0.031, 0.034), metallic=0.7, roughness=0.42),
        "glass": pbr("canopy_smoke", (0.05, 0.065, 0.09), metallic=0.0, roughness=0.02, coat=1.0, coat_rough=0.0, transmission=0.65, ior=1.5),
        "led": pbr("led_white_blue", (0.7, 0.85, 1.0), roughness=0.2, emission=(0.55, 0.8, 1.0), emission_strength=5.0),
        "brass": pbr("brass", (0.82, 0.62, 0.3), metallic=1.0, roughness=0.3),
        "gear": pbr("gear_pom_white", (0.86, 0.85, 0.8), roughness=0.45),
        "motor": pbr("motor_can_steel", (0.68, 0.69, 0.71), metallic=1.0, roughness=0.33),
        "battery": pbr("battery_wrap", (0.02, 0.1, 0.5), metallic=0.3, roughness=0.35, coat=0.6),
        "copper": pbr("copper", (0.86, 0.44, 0.24), metallic=1.0, roughness=0.32),
        "red": pbr("anodized_red", (0.6, 0.02, 0.02), metallic=1.0, roughness=0.3),
    }
