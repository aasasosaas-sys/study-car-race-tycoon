"""HQ body: subdivision-surface body built from a lofted control cage (chapter 37 STEP 6).

The cage is a coarse loft of 9-point half cross-sections. Character lines carry edge
creases so Catmull-Clark subdivision gives smooth curved panels with crisp edges.
Openings (wheel arches, intakes, vents), canopy bubble and aero parts are added after.
"""

import math
import os

import bmesh
import bpy
from mathutils import Vector

import mlib as L

# half-profile point index -> crease on the longitudinal edge through that point
PROFILE_CREASE = {0: 1.0, 1: 0.9, 3: 1.0, 4: 0.55, 5: 0.75, 6: 0.9}


def half_profile(st, zb):
    """9 points (y, z) from bottom-outer to centerline."""
    return [
        (st["wb"], zb),                                   # P0 bottom edge
        (st["wb"] + 0.0012, zb + 0.0028),                  # P1 side-skirt lip
        (st["ws"] + 0.0010, zb + 0.58 * (st["zs"] - zb)),  # P2 side bulge
        (st["ws"], st["zs"]),                              # P3 shoulder blade (sharp)
        (st["cw"], st["cz"]),                              # P4 fender crest
        (st["vw"], st["vz"]),                              # P5 valley floor
        (st["sw"], st["sz"]),                              # P6 spine edge
        (st["sw"] * 0.55, st["sz"] + 0.0012),              # P7 spine top
        (0.0, st["sz"] + 0.0016),                          # P8 centerline
    ]


BLADE_SECTION = [(-0.5, 0.0), (-0.25, 0.7), (0.25, 1.0), (0.5, 0.15), (0.25, -0.25), (-0.25, -0.25)]


def build_blade(spec_b, M, body=None, side=1, subdiv=1):
    """Thin tapered panel lofted along a path. With "snap", each point is projected onto
    the body surface (ray cast from above) and oriented to the local surface normal, so
    the blade reads as a layered panel sitting on the bodywork."""
    pts = spec_b["points"]
    widths = spec_b["widths"]
    thick = spec_b.get("thick", 0.0014)
    lift = spec_b.get("lift", 0.0003)
    rolls = spec_b.get("roll_deg", [0.0] * len(pts))
    frames = []
    bvh = None
    if spec_b.get("snap") and body is not None:
        from mathutils.bvhtree import BVHTree
        bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    for i, p in enumerate(pts):
        if spec_b.get("snap") and body is not None:
            x, y = p[0], side * p[1]
            ok = False
            for k in range(12):  # body tips shrink under subdivision: step inward until we hit
                xx = x - math.copysign(0.0005 * k, x) if abs(x) > 0.06 else x
                yy = y - math.copysign(0.0005 * k, y) if k and abs(x) <= 0.06 else y
                loc, nrm, _, _ = bvh.ray_cast(Vector((xx, yy, 0.2)), Vector((0, 0, -1)))
                ok = loc is not None
                if ok:
                    break
            if not ok:
                bb = [body.matrix_world @ Vector(v) for v in body.bound_box]
                raise RuntimeError(f"blade {spec_b.get('name')} point {i} ({x:.4f},{y:.4f}) missed the body; body verts={len(body.data.vertices)} loc={tuple(body.location)} bbox_min={min(v.x for v in bb):.4f},{min(v.y for v in bb):.4f},{min(v.z for v in bb):.4f} max={max(v.x for v in bb):.4f},{max(v.y for v in bb):.4f},{max(v.z for v in bb):.4f}")
            pos = loc + nrm * lift
            up = nrm.normalized()
        else:
            pos = Vector((p[0], side * p[1], p[2]))
            if "radial_center" in spec_b:  # e.g. wheel-arch lips: up = away from the axle
                cx, cz = spec_b["radial_center"]
                up = Vector((pos.x - cx, 0.0, pos.z - cz)).normalized()
            else:
                up = Vector((0, 0, 1))
        frames.append([pos, up])
    rings = []
    bm = bmesh.new()
    n = len(frames)
    for i, (pos, up) in enumerate(frames):
        a = frames[max(i - 1, 0)][0]
        b = frames[min(i + 1, n - 1)][0]
        t = (b - a).normalized()
        up = (up - t * up.dot(t)).normalized()
        s = up.cross(t).normalized() * side  # outward direction (mirrored per side)
        roll = math.radians(rolls[i])
        s, up = (s * math.cos(roll) + up * math.sin(roll)), (up * math.cos(roll) - s * math.sin(roll))
        w = widths[i]
        ring = []
        for (u, v) in BLADE_SECTION:
            co = pos + s * (u * w) + up * (v * thick)
            ring.append(bm.verts.new(co))
        rings.append(ring)
    m = len(BLADE_SECTION)
    for i in range(n - 1):
        for j in range(m):
            k = (j + 1) % m
            bm.faces.new((rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = L.mesh_obj(spec_b.get("name", "blade"), bm, M[spec_b.get("material", "paint")])
    if subdiv:
        sub = o.modifiers.new("sub", "SUBSURF")
        sub.levels = subdiv
        L.apply_modifiers(o)
    L.box_uv(o, 0.012)
    L.smooth_by_angle(o, 40)
    return o


_DECAL_MATS = {}


def decal_material(path):
    """Image sticker with alpha-mask (exports as glTF alphaMode MASK)."""
    if path in _DECAL_MATS:
        return _DECAL_MATS[path]
    img = bpy.data.images.load(os.path.join(L.ROOT, path), check_existing=True)
    mat = bpy.data.materials.new("decal_" + os.path.splitext(os.path.basename(path))[0])
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    rnd = nt.nodes.new("ShaderNodeMath")
    rnd.operation = "ROUND"
    nt.links.new(tex.outputs["Alpha"], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.3
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
    if hasattr(mat, "blend_method"):
        try:
            mat.blend_method = "CLIP"
        except Exception:
            pass
    _DECAL_MATS[path] = mat
    return mat


def build_decal(d, body, side=1, nu=12, nv=6):
    """Project a rectangular sticker onto the body surface.
    axis "top": center [x, y], u = +y (reads from the front), v = -x.
    axis "side": center [x, z] on the +Y side (mirrored for the other side); text reads correctly from outside."""
    from mathutils.bvhtree import BVHTree

    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    w, h = d["size"]
    rot = math.radians(d.get("rot_deg", 0.0))
    bm = bmesh.new()
    # name it like the body's UV map, otherwise the UVs are dropped when the decal is joined into the body
    uv_layer = bm.loops.layers.uv.new("UVMap")
    grid = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            u, v = i / nu - 0.5, j / nv - 0.5
            lu, lv = u * w, v * h
            ru, rv = lu * math.cos(rot) - lv * math.sin(rot), lu * math.sin(rot) + lv * math.cos(rot)
            if d["axis"] == "top":
                cx, cy = d["center"]
                origin = Vector((cx - rv, side * (cy + ru * side), 0.2))
                direction = Vector((0, 0, -1))
            else:
                cx, cz = d["center"]
                # left side (+Y): text runs toward -X; right side: toward +X
                origin = Vector((cx - ru * side, side * 0.2, cz + rv))
                direction = Vector((0, -side, 0))
            loc, nrm, _, _ = bvh.ray_cast(origin, direction)
            if loc is None:
                bm.free()
                return None
            row.append(bm.verts.new(loc + nrm * d.get("lift", 0.0007)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for loop, (ii, jj) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                loop[uv_layer].uv = (ii / nu, jj / nv)
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    if bm.faces[0].normal.dot(direction) > 0:  # face the outside (opposite the projection ray)
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    o = L.mesh_obj(d.get("name", "decal"), bm, decal_material(d["texture"]))
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def band_of(i, n_half):
    return i if i < n_half - 1 else (2 * (n_half - 1) - 1 - i)


LOD_SETTINGS = {0: dict(subdiv=3, blades=True, blade_sub=1, canopy=(48, 24)), 1: dict(subdiv=2, blades=True, blade_sub=0, canopy=(32, 16)), 2: dict(subdiv=1, blades=False, blade_sub=0, canopy=(16, 8))}


def build_body(spec, std, M, lod=0):
    ls = LOD_SETTINGS[lod]
    b = spec["body"]
    zb = std["body"]["bottom_z"]
    stations = b["stations"]
    NH = 9
    ring_len = NH * 2 - 1
    bm = bmesh.new()
    crease = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
    rings = []
    for st in stations:
        hp = half_profile(st, zb)
        pts = hp + [(-y, z) for (y, z) in reversed(hp[:-1])]
        rings.append([bm.verts.new((st["x"], y, z)) for (y, z) in pts])
    mats = list(M.keys())

    def mat_for(x_mid, band):
        for rule in b["material_bands"]:
            if band in rule["bands"] and rule["x"][0] <= x_mid <= rule["x"][1]:
                return rule["material"]
        return "paint"

    used = []
    for s in range(len(rings) - 1):
        r0, r1 = rings[s], rings[s + 1]
        x_mid = (stations[s]["x"] + stations[s + 1]["x"]) / 2
        for i in range(ring_len - 1):
            f = bm.faces.new((r0[i], r1[i], r1[i + 1], r0[i + 1]))
            name = mat_for(x_mid, band_of(i, NH))
            if name not in used:
                used.append(name)
            f.material_index = used.index(name)
    for ring in (rings[0], rings[-1]):
        f = bm.faces.new(ring)
        f.material_index = used.index("paint") if "paint" in used else 0
    boundary = [e for e in bm.edges if e.is_boundary]
    res = bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
    if "abs" not in used:
        used.append("abs")
    for f in res["faces"]:
        f.material_index = used.index("abs")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # creases on longitudinal character lines + end-cap / bottom outlines
    for s in range(len(rings) - 1):
        for i in range(ring_len):
            hi = band_of(i, NH) if i < NH else ring_len - 1 - i
            hi = i if i < NH else ring_len - 1 - i
            c = min(1.0, PROFILE_CREASE.get(hi, 0.0) * b.get("crease_scale", 1.0))
            if c:
                e = bm.edges.get((rings[s][i], rings[s + 1][i]))
                if e:
                    e[crease] = c
    for ring in (rings[0], rings[-1]):
        for i in range(ring_len):
            e = bm.edges.get((ring[i], ring[(i + 1) % ring_len]))
            if e:
                e[crease] = 0.8
    for e in bm.edges:
        if all(abs(v.co.z - zb) < 1e-6 for v in e.verts):
            e[crease] = 1.0

    body = L.mesh_obj("Body", bm)
    for name in used:
        body.data.materials.append(M[name])

    levels = min(b.get("subdiv", 3), ls["subdiv"])
    if levels > 0:  # 0 = keep the faceted cage (stealth designs)
        sub = body.modifiers.new("subsurf", "SUBSURF")
        sub.levels = levels
        sub.render_levels = levels
        sub.boundary_smooth = "PRESERVE_CORNERS"
        L.apply_modifiers(body)

    # ---------------------------------------------------------------- openings
    arch = std["wheel_arch"]
    # "none": open-wheel bodies stay inside the track, no arches are cut
    for axn in (("front_x", "rear_x") if b.get("arch_mode", "cut") != "none" else ()):
        x = std["axles"][axn]
        for s in (1, -1):
            c = L.cylinder("arch", (x, s * (arch["inner_y"] + 0.015), std["axles"]["height_z"]), arch["radius"], 0.030, M["abs"], axis="Y", verts=64)
            L.boolean(body, c)
    for cut in b.get("cuts", []):
        sides = (1, -1) if cut.get("mirror_y") else (1,)
        for s in sides:
            cx, cy, cz = cut["center"]
            rd = cut.get("rot_deg", [0, 0, 0])
            c = L.box("cut", (cx, s * cy, cz), cut["size"], M[cut.get("material", "carbon")],
                      rot=(math.radians(rd[0]) * s, math.radians(rd[1]), math.radians(rd[2]) * s), bevel_w=cut.get("bevel", 0.0))
            L.boolean(body, c)

    L.box_uv(body, 0.012)
    L.smooth_by_angle(body, b.get("sharp_angle_deg", 38))
    parts = [body]

    # ---------------------------------------------------------------- layered blades
    for bl in (b.get("blades", []) if ls["blades"] else []):
        for s in ((1, -1) if bl.get("mirror_y") else (1,)):
            o = build_blade(bl, M, body=body, side=s, subdiv=ls["blade_sub"])
            parts.append(o)

    # ---------------------------------------------------------------- canopy bubble
    cp = b["canopy"]
    style = cp.get("style", "bubble")
    if style == "bubble":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=ls["canopy"][0], ring_count=ls["canopy"][1], radius=1.0, location=(0, 0, 0))
        can = bpy.context.active_object
        for v in can.data.vertices:
            x, y, z = v.co
            taper = 1.0 - cp["front_taper"] * max(0.0, x) - cp["rear_taper"] * max(0.0, -x)
            v.co = Vector((x * cp["length"] / 2, y * cp["width"] / 2 * taper, z * cp["height"] * (0.6 + 0.4 * taper)))
        can.location = cp["center"]
        can.name = "Canopy"
        L.apply_transform(can, loc=True)
        L.set_material(can, M["glass"])
        bpy.ops.object.shade_smooth()
        parts += [can]
    elif style == "box":
        # upright "greenhouse" cabin (retro / rally): box whose top is pulled in, glass all round
        bm2 = bmesh.new()
        bmesh.ops.create_cube(bm2, size=1.0)
        top_x, top_y = cp.get("top_scale", [0.7, 0.8])
        for v in bm2.verts:
            if v.co.z > 0:
                v.co.x = v.co.x * top_x + cp.get("top_shift", -0.1)
                v.co.y *= top_y
            v.co.x *= cp["length"]
            v.co.y *= cp["width"]
            v.co.z *= cp["height"]
        can = L.mesh_obj("Canopy", bm2, M["glass"])
        can.location = cp["center"]
        L.apply_transform(can, loc=True)
        L.bevel(can, cp.get("bevel", 0.0012), 3, 30)
        L.smooth_by_angle(can, 30)
        roof = L.box("roof", (cp["center"][0] + cp.get("top_shift", -0.1) * cp["length"], 0, cp["center"][2] + cp["height"] / 2 + 0.0006),
                     (cp["length"] * top_x * 0.92, cp["width"] * top_y * 0.95, 0.0016), M["paint"], bevel_w=0.0005)
        L.smooth_by_angle(roof, 35)
        parts += [can, roof]

    # ---------------------------------------------------------------- decals (stickers projected onto the body)
    for d in (b.get("decals", []) if lod < 2 else []):
        for s in ((1, -1) if d.get("mirror_y") else (1,)):
            o = build_decal(d, body, s)
            if o is not None:
                parts.append(o)

    # ---------------------------------------------------------------- aero + lights
    aero = []
    for a in b.get("aero", []):
        if lod >= 2 and max(a["size"]) < 0.012:  # small details are invisible at LOD2 distances
            continue
        sides = (1, -1) if a.get("mirror_y") else (1,)
        for s in sides:
            cx, cy, cz = a["center"]
            rd = a.get("rot_deg", [0, 0, 0])
            o = L.box(a.get("name", "aero"), (cx, s * cy, cz), a["size"], M[a.get("material", "carbon")],
                      rot=(math.radians(rd[0]) * s, math.radians(rd[1]), math.radians(rd[2]) * s), bevel_w=a.get("bevel", 0.0002))
            if a.get("material", "carbon") == "carbon":
                L.box_uv(o, 0.012)
            L.smooth_by_angle(o, 35)
            (parts if a.get("part", "aero") == "body" else aero).append(o)
    body = L.join(parts, "Body")
    aero_obj = L.join(aero, "Aero_Parts") if aero else None
    return body, aero_obj
