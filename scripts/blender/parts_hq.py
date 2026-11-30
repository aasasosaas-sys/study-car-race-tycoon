"""Precision mechanical parts for the HQ machine pipeline (chapter 37 STEP 7).

Every builder returns Blender objects positioned in machine space, following
assets/standards/chassis_standard.json. Rotating parts (wheels, tires, rollers)
get their origin on the rotation axis so the game can spin them.
"""

import math

import bmesh
import bpy
from mathutils import Vector

import mlib as L


# ----------------------------------------------------------------------------- wheel + tire
TIRE_PROFILE = [  # (radius, axial z) closed loop, z+ = outward face
    (0.0086, -0.0041), (0.0108, -0.0045), (0.0120, -0.0044), (0.0126, -0.0039), (0.0129, -0.0031),
    (0.0130, -0.0022), (0.0130, 0.0022), (0.0129, 0.0031), (0.0126, 0.0039), (0.0120, 0.0044),
    (0.0108, 0.0045), (0.0086, 0.0041),
]
RIM_PROFILE = [  # barrel + outer lip + inner flange, closed
    (0.0078, -0.0040), (0.0089, -0.0040), (0.0089, -0.0034), (0.0084, -0.0029), (0.0084, 0.0030),
    (0.0091, 0.0035), (0.0091, 0.0043), (0.0086, 0.0045), (0.0081, 0.0041), (0.0079, 0.0030),
    (0.0076, -0.0030),
]


def _spoke(bm, a, r1, r2, w1, w2, z1, z2, t1, t2):
    d = Vector((math.cos(a), math.sin(a), 0))
    p = Vector((-math.sin(a), math.cos(a), 0))
    pts = []
    for r, w, zb, zt in ((r1, w1, z1, z1 + t1), (r2, w2, z2, z2 + t2)):
        c = d * r
        for s in (-1, 1):
            for z in (zb, zt):
                v = c + p * (w * s)
                pts.append(bm.verts.new((v.x, v.y, z)))
    # pts: inner(-,b),(-,t),(+,b),(+,t), outer same order
    i0, i1, i2, i3, o0, o1, o2, o3 = pts
    for f in ((i0, i2, i3, i1), (o0, o1, o3, o2), (i0, i1, o1, o0), (i2, o2, o3, i3), (i1, i3, o3, o1), (i0, o0, o2, i2)):
        bm.faces.new(f)


def build_wheel(tag, center, outward, M, spokes=8):
    """Returns (wheel_obj, tire_obj). outward = 'Y' (left) or '-Y' (right)."""
    tire = L.lathe(f"Tire_{tag}", TIRE_PROFILE, segments=60, closed=True, mat=M["rubber"])
    # two fine circumferential grooves
    for gz in (-0.0019, 0.0019):
        g = L.lathe("groove", [(0.0126, gz - 0.00025), (0.0135, gz - 0.00025), (0.0135, gz + 0.00025), (0.0126, gz + 0.00025)], segments=60, mat=M["rubber"])
        L.boolean(tire, g)
    L.smooth_by_angle(tire, 40)

    rim = L.lathe(f"Wheel_{tag}", RIM_PROFILE, segments=60, closed=True, mat=M["rim"])
    bm = bmesh.new()
    for k in range(spokes):
        a = 2 * math.pi * k / spokes
        for off in (-0.11, 0.11):  # twin (Y) spokes
            _spoke(bm, a + off * 0.55, 0.0024, 0.0080, 0.00055, 0.00042, 0.0012, 0.0031, 0.0014, 0.0009)
    sp = L.mesh_obj("spokes", bm, M["rim"])
    L.bevel(sp, 0.00012, 1, 30)
    hub = L.lathe("hub", [(0.0, 0.0006), (0.0029, 0.0006), (0.0029, 0.0026), (0.0024, 0.0031), (0.0, 0.0031)], segments=48, mat=M["rim"])
    nut = L.cylinder("nut", (0, 0, 0.0039), 0.0016, 0.0018, M["anodized"], verts=6, bevel_w=0.0001)
    cap = L.lathe("axlecap", [(0.0, 0.0047), (0.0008, 0.0047), (0.0008, 0.0050), (0.0, 0.0052)], segments=24, mat=M["steel"])
    wheel = L.join([rim, sp, hub, nut, cap], f"Wheel_{tag}")
    L.smooth_by_angle(wheel, 30)
    for o in (wheel, tire):
        L.orient(o, outward)
        o.location = center
    return wheel, tire


def simple_rotating_mesh(kind, axis, M, segments=20):
    """Low-poly stand-ins for LOD2 (keep the round silhouette instead of decimating spokes/webs)."""
    if kind == "tire":
        prof = [(0.0086, -0.0041), (0.0122, -0.0044), (0.0130, -0.0030), (0.0130, 0.0030), (0.0122, 0.0044), (0.0086, 0.0041)]
        mat = M["rubber"]
    elif kind == "wheel":
        prof = [(0.0003, 0.0010), (0.0030, 0.0018), (0.0086, 0.0036), (0.0091, 0.0043), (0.0086, 0.0045), (0.0030, 0.0030), (0.0003, 0.0026)]
        mat = M["alu"]
    elif kind == "mount":
        prof = [(0.0003, 0.0), (0.0024, 0.0), (0.0024, 0.0006), (0.0010, 0.0007), (0.0010, 0.0118), (0.0019, 0.0118), (0.0019, 0.0135), (0.0003, 0.0135)]
        mat = M["steel"]
    else:  # roller body
        prof = [(0.0013, -0.0021), (0.0085, -0.0021), (0.0082, 0.0), (0.0085, 0.0021), (0.0013, 0.0021)]
        mat = M["alu"]
    o = L.lathe(f"lod2_{kind}", prof, segments=segments, closed=True, mat=mat, axis=axis)
    L.smooth_by_angle(o, 50)
    return o


# ----------------------------------------------------------------------------- rollers
def _roller_body(name, r_out, M):
    h = 0.0021
    ring = L.lathe(name, [(r_out - 0.0024, -h), (r_out, -h), (r_out + 0.0001, -h + 0.0005), (r_out - 0.0003, -0.0003),
                          (r_out - 0.0003, 0.0003), (r_out + 0.0001, h - 0.0005), (r_out, h), (r_out - 0.0024, h)], segments=48, mat=M["roller"])
    web = L.lathe("web", [(0.0030, -0.00045), (r_out - 0.0022, -0.00045), (r_out - 0.0022, 0.00045), (0.0030, 0.00045)], segments=48, mat=M["roller"])
    for k in range(5):
        a = 2 * math.pi * k / 5
        rr = (0.0030 + r_out - 0.0022) / 2
        c = L.cylinder("lh", (rr * math.cos(a), rr * math.sin(a), 0), (r_out - 0.0052) * 0.42, 0.004, verts=24)
        L.boolean(web, c)
    hub = L.lathe("hubr", [(0.0013, -h), (0.0032, -h), (0.0032, h), (0.0013, h)], segments=48, mat=M["alu"])
    brg = L.lathe("bearing", [(0.0017, h), (0.0030, h), (0.0030, h + 0.0003), (0.0017, h + 0.0003)], segments=48, mat=M["anodized"])
    body = L.join([ring, web, hub, brg], name)
    L.smooth_by_angle(body, 35)
    return body


def build_roller(tag, x, y, plate_top, M):
    """Double stacked bearing roller. Returns (root_empty, [rotating parts], mount)."""
    root = L.empty(f"Roller_{tag}", (x, y, plate_top))
    z_low = 0.0006 + 0.0021
    z_up = z_low + 0.0068
    low = _roller_body(f"Roller_{tag}_lower", 0.0085, M)
    low.location = (0, 0, z_low)
    up = _roller_body(f"Roller_{tag}_upper", 0.0078, M)
    up.location = (0, 0, z_up)
    shaft = L.cylinder("shaft", (0, 0, (z_up + 0.0025) / 2), 0.00095, z_up + 0.0025, M["steel"], verts=16)
    sp1 = L.lathe("spacer1", [(0.0010, 0.0), (0.0024, 0.0), (0.0024, 0.0006), (0.0010, 0.0006)], segments=32, mat=M["anodized"])
    sp2 = L.lathe("spacer2", [(0.0010, z_low + 0.0024), (0.0026, z_low + 0.0024), (0.0022, z_up - 0.0024), (0.0010, z_up - 0.0024)], segments=32, mat=M["anodized"])
    screw = L.cap_screw("screw", (0, 0, z_up + 0.0024), M["steel"], head_r=0.0019, head_h=0.0017)
    mount = L.join([shaft, sp1, sp2, screw], f"Roller_{tag}_mount")
    L.smooth_by_angle(mount, 35)
    for o in (low, up, mount):
        o.parent = root
    return root, [low, up], mount


# ----------------------------------------------------------------------------- chassis
def build_chassis(std, spec, M):
    ch = spec["chassis"]
    floor = L.extrude_polygon("Chassis", L.rounded_rect(0, 0, 0.128, 0.058, 0.006), 0.0015, 0.0016, M["abs"])
    parts = [floor]
    for s in (1, -1):
        rail = L.box("rail", (0, s * 0.0275, 0.0068), (0.112, 0.0022, 0.0090), M["abs"], bevel_w=0.0003)
        for k in range(6):  # lightening holes in the side rails
            c = L.cylinder("rh", (-0.045 + k * 0.018, s * 0.0275, 0.0075), 0.0022, 0.006, axis="Y", verts=24)
            L.boolean(rail, c)
        parts.append(rail)
        for ax in (std["axles"]["front_x"], std["axles"]["rear_x"]):
            boss = L.cylinder("boss", (ax, s * 0.0285, std["axles"]["height_z"]), 0.0036, 0.0040, M["abs"], axis="Y", verts=32, bevel_w=0.0002)
            parts.append(boss)
    for xr in (-0.020, 0.0, 0.020):  # cross ribs under batteries
        parts.append(L.box("rib", (xr + 0.009, 0, 0.0035), (0.0015, 0.050, 0.0016), M["abs"]))
    for s in (1, -1):  # bumper arms to plates
        parts.append(L.box("arm_f", (0.060, s * 0.018, 0.0040), (0.016, 0.006, 0.0030), M["abs"], bevel_w=0.0003))
        parts.append(L.box("arm_r", (-0.060, s * 0.018, 0.0040), (0.016, 0.006, 0.0030), M["abs"], bevel_w=0.0003))
    # motor mount cradle
    parts.append(L.box("motor_mount", (spec["motor"]["x"], 0, 0.0075), (0.020, 0.030, 0.0040), M["abs"], bevel_w=0.0004))
    chassis = L.join(parts, "Chassis")
    L.smooth_by_angle(chassis, 35)
    return chassis


def _plate_outline(front=True):
    s = 1 if front else -1
    xs = [0.050, 0.060, 0.068, 0.0745, 0.0790, 0.0810, 0.0820]
    pts = [(xs[0], -0.027), (xs[1], -0.040), (xs[2], -0.0475), (xs[3], -0.0480), (xs[4], -0.0430), (xs[5], -0.030),
           (xs[6], -0.012), (xs[6], 0.012), (xs[5], 0.030), (xs[4], 0.0430), (xs[3], 0.0480), (xs[2], 0.0475), (xs[1], 0.040), (xs[0], 0.027)]
    pts = [(x * s if front else -x, y) for x, y in pts]
    if not front:
        pts = list(reversed(pts))
    return pts


def build_bumper(tag, spec, M, front=True):
    ch = spec["chassis"]
    z0 = ch["plate_z"] - ch["plate_thickness"] / 2
    rx = ch["roller_x"][0] if front else ch["roller_x"][1]
    s = 1 if front else -1
    holes = [(rx, ch["roller_y"], 0.0010), (rx, -ch["roller_y"], 0.0010)]
    for k in range(-2, 3):
        holes.append((s * 0.0775, k * 0.008, 0.0011))
    plate = L.extrude_polygon(tag, _plate_outline(front), z0, ch["plate_thickness"], M["carbon"], holes=holes)
    for sy in (1, -1):
        slot = L.stadium_cutter("slot", (s * 0.058, sy * 0.010), (s * 0.064, sy * 0.030), 0.0018, 0.01, z0)
        L.boolean(plate, slot)
    L.bevel(plate, 0.0003, 2, 30)
    L.box_uv(plate, 0.012)
    L.smooth_by_angle(plate, 35)
    return plate


# ----------------------------------------------------------------------------- wing
def _airfoil(n=28, t=0.11, m=0.04, p=0.4):
    pts_u, pts_l = [], []
    for i in range(n + 1):
        b = math.pi * i / n
        x = (1 - math.cos(b)) / 2
        yt = 5 * t * (0.2969 * math.sqrt(x) - 0.1260 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)
        yc = (m / p ** 2) * (2 * p * x - x ** 2) if x < p else (m / (1 - p) ** 2) * ((1 - 2 * p) + 2 * p * x - x ** 2)
        pts_u.append((x, yc + yt))
        pts_l.append((x, yc - yt))
    return pts_u[::-1] + pts_l[1:-1]  # TE -> LE (upper) -> TE (lower)


def build_wing(spec, M):
    w = spec["wing"]
    prof = _airfoil()
    bm = bmesh.new()
    rings = []
    n = 14
    for i in range(n + 1):
        u = -1 + 2 * i / n
        y = u * w["span"] / 2
        chord = w["chord"] * (1 - 0.12 * u * u)
        sweep = w["sweep"] * u * u
        lift = w["tip_rise"] * u * u
        ring = []
        for (px, pz) in prof:
            # inverted airfoil (downforce), leading edge at +x
            lx = -px * chord
            lz = -pz * chord
            a = math.radians(w["aoa_deg"])
            rx = lx * math.cos(a) - lz * math.sin(a)
            rz = lx * math.sin(a) + lz * math.cos(a)
            ring.append(bm.verts.new((w["le_x"] + rx - sweep, y, w["z"] + rz + lift)))
        rings.append(ring)
    m = len(prof)
    for i in range(n):
        a, b = rings[i], rings[i + 1]
        for j in range(m):
            k = (j + 1) % m
            bm.faces.new((a[j], a[k], b[k], b[j]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    main = L.mesh_obj("wing_main", bm, M["carbon"])
    L.box_uv(main, 0.010)
    L.smooth_by_angle(main, 50)

    parts = [main]

    def xz_plate(name, outline, yv, t, mat, bev=0.0003):
        bm = bmesh.new()
        f0 = [bm.verts.new((x, yv - t / 2, z)) for x, z in outline]
        f1 = [bm.verts.new((x, yv + t / 2, z)) for x, z in outline]
        bm.faces.new(f0)
        bm.faces.new(f1[::-1])
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            bm.faces.new((f0[i], f0[j], f1[j], f1[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = L.mesh_obj(name, bm, mat)
        L.bevel(o, bev, 2, 30)
        L.box_uv(o, 0.01)
        L.smooth_by_angle(o, 35)
        return o

    # endplates: blue painted outer plate + inset carbon inner plate (layered)
    ep = w["endplate"]
    outline = ep["outline"]
    cxo = sum(p[0] for p in outline) / len(outline)
    czo = sum(p[1] for p in outline) / len(outline)
    inner = [(cxo + (x - cxo) * 0.78, czo + (z - czo) * 0.70) for x, z in outline]
    for s in (1, -1):
        yv = s * (w["span"] / 2 + 0.0002)
        parts.append(xz_plate("endplate", outline, yv, 0.0012, M["paint"]))
        parts.append(xz_plate("endplate_inner", inner, yv - s * 0.0010, 0.0008, M["carbon"], 0.0002))
    # gurney flap along the trailing edge
    a = math.radians(w["aoa_deg"])
    te_x = w["le_x"] - w["chord"] * math.cos(a)
    te_z = w["z"] - w["chord"] * math.sin(a)
    g = L.box("gurney", (te_x + 0.0003, 0, te_z + 0.0011), (0.0006, w["span"] * 0.98, 0.0022), M["satin"], bevel_w=0.0001)
    parts.append(g)
    # swan-neck stays (carbon) with lightening hole + mount screws
    st = w["stay"]
    for s in (1, -1):
        bm = bmesh.new()
        t = 0.0018
        yv = s * st["y"]
        outline = st["outline"]
        f0 = [bm.verts.new((x, yv - t / 2, z)) for x, z in outline]
        f1 = [bm.verts.new((x, yv + t / 2, z)) for x, z in outline]
        bm.faces.new(f0)
        bm.faces.new(f1[::-1])
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            bm.faces.new((f0[i], f0[j], f1[j], f1[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        so = L.mesh_obj("stay", bm, M["satin"])
        hx, hz, hr = st["hole"]
        c = L.cylinder("sh", (hx, yv, hz), hr, 0.01, axis="Y", verts=24)
        L.boolean(so, c)
        L.bevel(so, 0.00025, 2, 30)
        L.smooth_by_angle(so, 35)
        parts.append(so)
        for (sx, sz) in st["screws"]:
            sc = L.cap_screw("ws", (0, 0, 0), M["steel"], head_r=0.0013, head_h=0.0010)
            L.orient(sc, "Y" if s > 0 else "-Y")
            sc.location = (sx, yv + s * t / 2, sz)
            parts.append(sc)
    return L.join(parts, "Rear_Wing")


# ----------------------------------------------------------------------------- motor, gears, batteries
def gear(name, r, teeth, thick, mat, hub_r=None):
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
    o = L.mesh_obj(name, bm, mat)
    if hub_r:
        for k in range(5):
            a = 2 * math.pi * k / 5
            rr = (hub_r + r - depth) / 2
            c = L.cylinder("gh", (rr * math.cos(a), rr * math.sin(a), 0), (r - depth - hub_r) * 0.3, thick * 3, verts=24)
            L.boolean(o, c)
    L.smooth_by_angle(o, 20)
    return o


def build_motor(spec, M):
    mo = spec["motor"]
    r, ln = mo["radius"], mo["length"]
    can = L.lathe("can", [(0.0, -ln / 2), (r * 0.92, -ln / 2), (r, -ln / 2 + 0.0008), (r, ln / 2 - 0.0008), (r * 0.94, ln / 2), (0.0, ln / 2)], segments=48, mat=M["motor"])
    for s in (1, -1):
        L.boolean(can, L.box("flat", (0, s * (r * 0.8 + 0.005), 0), (0.03, 0.01, ln + 0.01)))
    bell = L.lathe("bell", [(0.0, -ln / 2 - 0.0034), (r * 0.9, -ln / 2 - 0.0034), (r * 0.92, -ln / 2), (0.0, -ln / 2)], segments=48, mat=M["abs"])
    shaft = L.cylinder("mshaft", (0, 0, ln / 2 + 0.002), 0.0005, 0.004, M["steel"], verts=12)
    ta = L.box("term", (0.003, 0.0045, -ln / 2 - 0.0036), (0.0016, 0.004, 0.0005), M["copper"])
    tb = L.box("term", (-0.003, 0.0045, -ln / 2 - 0.0036), (0.0016, 0.004, 0.0005), M["copper"])
    motor = L.join([can, bell, shaft, ta, tb], "Motor")
    L.orient(motor, "Y")
    motor.location = (mo["x"], 0, mo["z"])
    L.smooth_by_angle(motor, 35)
    return motor


def build_gearbox(spec, std, M):
    mo = spec["motor"]
    ax = std["axles"]
    y = mo["length"] / 2 + 0.0018
    pin = gear("pinion", 0.0032, 8, 0.0028, M["brass"])
    L.orient(pin, "Y")
    pin.location = (mo["x"], y, mo["z"])
    spur_r = math.dist((mo["x"], mo["z"]), (ax["rear_x"], ax["height_z"])) - 0.0032 + 0.0005
    spur = gear("spur", spur_r, 30, 0.0024, M["gear"], hub_r=0.0022)
    L.orient(spur, "Y")
    spur.location = (ax["rear_x"], y, ax["height_z"])
    housing = L.box("housing", ((mo["x"] + ax["rear_x"]) / 2 - 0.002, y + 0.0032, 0.0135), (0.034, 0.0014, 0.020), M["satin"], bevel_w=0.0004)
    parts = [housing]
    for (sx, sz) in ((-0.050, 0.006), (-0.050, 0.021), (-0.026, 0.006), (-0.026, 0.021)):
        sc = L.cap_screw("gs", (0, 0, 0), M["steel"], head_r=0.0012, head_h=0.0009)
        L.orient(sc, "Y")
        sc.location = (sx, y + 0.0039, sz)
        parts.append(sc)
    box = L.join(parts, "Gearbox")
    # the gears stay separate children (origin on their axle) so the game can turn them
    for g, name in ((pin, "Gear_Pinion"), (spur, "Gear_Spur")):
        g.name = name
        world = g.matrix_world.copy()
        g.parent = box
        g.matrix_world = world
    return box


def build_battery(tag, y, M):
    cell = L.lathe(f"Battery_{tag}", [(0.0, -0.025), (0.0068, -0.025), (0.0072, -0.0245), (0.0072, 0.0245), (0.0068, 0.025), (0.0022, 0.025), (0.0022, 0.0262), (0.0, 0.0262)], segments=40, mat=M["battery"])
    L.orient(cell, "X")
    cell.location = (0.009, y, 0.0031 + 0.0072)
    L.smooth_by_angle(cell, 35)
    return cell


def build_fasteners(points, M):
    objs = []
    for (x, y, z) in points:
        objs.append(L.cap_screw("fs", (x, y, z), M["steel"]))
    f = L.join(objs, "Fasteners")
    L.smooth_by_angle(f, 35)
    return f
