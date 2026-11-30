"""Hand-designed specs per machine archetype (based on the AI concept art in assets/source/concepts/).

Usage: python scripts/blender/gen_archetypes.py [machine-id ...]
Common parts (chassis, motor, fasteners, LOD rules) come from the machine-001 spec; each machine
defines its own body cross-sections, canopy, aero, blades, wing and decals.
Station columns: x, wb, ws, zs, cw, cz, vw, vz, sw, sz (see body_hq.half_profile).
"""

import copy
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SPECS = os.path.join(ROOT, "assets", "source", "blender", "specs")
XS = [-0.074, -0.060, -0.040, -0.022, -0.004, 0.016, 0.040, 0.058, 0.076]
KEYS = ["wb", "ws", "zs", "cw", "cz", "vw", "vz", "sw", "sz"]


def stations(rows):
    return [dict(x=x, **dict(zip(KEYS, r))) for x, r in zip(XS, rows)]


def blade(name, mat, pts, widths, thick, **kw):
    d = dict(name=name, material=mat, mirror_y=True, points=pts, widths=widths, thick=thick)
    d.update(kw)
    return d


def box(name, mat, center, size, part="aero", **kw):
    d = dict(name=name, part=part, center=center, size=size, material=mat)
    d.update(kw)
    return d


def decal(name, tex, axis, center, size, mirror=False, rot=0.0):
    return dict(name=name, texture=f"public/textures/decals/{tex}.png", axis=axis, center=center, size=size, mirror_y=mirror, rot_deg=rot)


def arch_lips():
    import math

    out = []
    for name, cx in (("arch_lip_front", 0.040), ("arch_lip_rear", -0.040)):
        pts, w = [], []
        for i in range(9):
            a = math.pi * (0.08 + 0.84 * i / 8)
            pts.append([round(cx + 0.0166 * math.cos(a), 5), 0.0368, round(0.013 + 0.0166 * math.sin(a), 5)])
            w.append(0.0008 if i in (0, 8) else 0.0030)
        out.append(dict(name=name, material="carbon", mirror_y=True, points=pts, widths=w, thick=0.0010, radial_center=[cx, 0.013]))
    return out


DESIGNS = {}

# ----------------------------------------------------------------------------- 002 wedge supercar
DESIGNS["machine-002"] = dict(
    name="Crimson Arrow",
    paint=(0.42, 0.01, 0.02), paint2=(0.9, 0.9, 0.92), anod=(0.75, 0.05, 0.05), rim=(0.88, 0.88, 0.9), rim_metallic=0.05, roller=(0.7, 0.04, 0.04),
    body=dict(
        subdiv=3, crease_scale=1.0, arch_mode="cut",
        stations=stations([
            [0.030, 0.031, 0.028, 0.028, 0.030, 0.016, 0.026, 0.008, 0.027],
            [0.035, 0.036, 0.033, 0.032, 0.036, 0.018, 0.028, 0.009, 0.029],
            [0.036, 0.037, 0.034, 0.033, 0.037, 0.019, 0.028, 0.010, 0.030],
            [0.034, 0.035, 0.030, 0.031, 0.032, 0.018, 0.026, 0.011, 0.031],
            [0.030, 0.031, 0.026, 0.027, 0.027, 0.016, 0.023, 0.010, 0.028],
            [0.027, 0.028, 0.022, 0.024, 0.023, 0.015, 0.020, 0.009, 0.024],
            [0.025, 0.026, 0.018, 0.022, 0.019, 0.013, 0.017, 0.008, 0.019],
            [0.021, 0.022, 0.014, 0.018, 0.015, 0.011, 0.013, 0.006, 0.015],
            [0.012, 0.012, 0.010, 0.010, 0.0105, 0.007, 0.0098, 0.003, 0.0100],
        ]),
        material_bands=[
            dict(material="paint2", bands=[4, 5, 6, 7], x=[-0.004, 0.08]),
            dict(material="carbon", bands=[0], x=[-0.08, 0.08]),
        ],
        cuts=[dict(name="side_intake", mirror_y=True, center=[-0.030, 0.036, 0.016], size=[0.018, 0.008, 0.005], rot_deg=[8, 0, 6], material="grille")],
        canopy=dict(style="bubble", center=[-0.019, 0.0, 0.0305], length=0.036, width=0.017, height=0.0085, front_taper=0.55, rear_taper=0.2),
        blades=[
            blade("rear_fin", "paint2", [[-0.026, 0.031, 0.037], [-0.052, 0.032, 0.045], [-0.074, 0.030, 0.047]], [0.0006, 0.011, 0.007], 0.0011, roll_deg=[-90, -90, -90]),
            blade("nose_edge", "carbon", [[0.074, 0.010], [0.058, 0.019], [0.040, 0.024], [0.020, 0.026]], [0.0005, 0.0025, 0.0028, 0.0005], 0.0008, snap=True, lift=0.0002),
        ],
        aero=[
            box("front_splitter", "carbon", [0.070, 0.0, 0.0086], [0.012, 0.030, 0.0012]),
            box("side_skirt", "carbon", [-0.010, 0.0345, 0.0090], [0.050, 0.0022, 0.0018], mirror_y=True),
            box("headlight_led", "led", [0.064, 0.0175, 0.0150], [0.010, 0.0025, 0.0009], part="body", mirror_y=True, rot_deg=[0, 18, -28]),
            box("tail_light_bar", "led", [-0.0748, 0.0, 0.0255], [0.0008, 0.040, 0.0012], part="body"),
            box("seat", "abs", [-0.020, 0.0, 0.0300], [0.012, 0.009, 0.0026], part="body", bevel=0.0006),
        ],
        decals=[
            decal("hood_number", "machine-002-number", "top", [0.030, 0.0], [0.020, 0.010]),
            decal("side_stripe", "machine-002-stripe", "side", [0.010, 0.016], [0.060, 0.006], mirror=True),
            decal("side_number", "machine-002-number", "side", [-0.048, 0.023], [0.014, 0.007], mirror=True),
        ],
    ),
    wing=dict(chord=0.014, span=0.060, aoa_deg=3, z=0.036),
)

# ----------------------------------------------------------------------------- 006 formula open-wheel
DESIGNS["machine-006"] = dict(
    name="Solar Flare",
    paint=(0.85, 0.58, 0.0), paint2=(0.02, 0.02, 0.025), anod=(0.85, 0.6, 0.02), rim=(0.03, 0.03, 0.035), rim_metallic=0.2, roller=(0.85, 0.62, 0.02),
    body=dict(
        subdiv=3, crease_scale=0.8, arch_mode="none",
        stations=stations([
            [0.016, 0.017, 0.020, 0.015, 0.021, 0.010, 0.020, 0.005, 0.022],
            [0.018, 0.019, 0.022, 0.017, 0.023, 0.011, 0.022, 0.006, 0.024],
            [0.020, 0.021, 0.023, 0.019, 0.024, 0.012, 0.023, 0.007, 0.025],
            [0.025, 0.026, 0.022, 0.023, 0.023, 0.013, 0.022, 0.007, 0.027],
            [0.026, 0.027, 0.021, 0.024, 0.022, 0.013, 0.022, 0.008, 0.030],
            [0.020, 0.021, 0.019, 0.018, 0.020, 0.011, 0.020, 0.007, 0.026],
            [0.013, 0.014, 0.016, 0.012, 0.017, 0.008, 0.017, 0.005, 0.019],
            [0.010, 0.011, 0.013, 0.009, 0.014, 0.006, 0.014, 0.004, 0.015],
            [0.006, 0.006, 0.010, 0.005, 0.0105, 0.004, 0.0102, 0.002, 0.0104],
        ]),
        material_bands=[
            dict(material="paint2", bands=[0, 1], x=[-0.08, 0.08]),
            dict(material="carbon", bands=[6, 7], x=[-0.08, -0.03]),
        ],
        cuts=[],
        canopy=dict(style="bubble", center=[0.002, 0.0, 0.0285], length=0.028, width=0.012, height=0.0065, front_taper=0.5, rear_taper=0.3),
        blades=[
            blade("halo", "paint2", [[0.012, 0.0, 0.033], [0.000, 0.0, 0.0355], [-0.012, 0.0, 0.034]], [0.0012, 0.0018, 0.0012], 0.0012, mirror_y=False),
        ],
        aero=[
            box("front_wing", "paint2", [0.069, 0.0, 0.0095], [0.013, 0.076, 0.0016], bevel=0.0003),
            box("front_wing_flap", "paint", [0.064, 0.0, 0.0112], [0.008, 0.070, 0.0012], rot_deg=[0, -12, 0], bevel=0.0002),
            box("front_endplate", "paint2", [0.068, 0.038, 0.0115], [0.016, 0.0014, 0.0070], mirror_y=True, bevel=0.0003),
            box("sidepod_intake", "grille", [-0.004, 0.0265, 0.0195], [0.006, 0.0012, 0.0045], part="body", mirror_y=True),
            box("engine_cover_fin", "paint", [-0.050, 0.0, 0.029], [0.040, 0.0014, 0.009], part="body", bevel=0.0003),
            box("tail_light", "led", [-0.0745, 0.0, 0.0185], [0.0010, 0.012, 0.0014], part="body"),
        ],
        decals=[
            decal("nose_number", "machine-006-number", "top", [0.050, 0.0], [0.014, 0.008]),
            decal("pod_bolt", "machine-006-bolt", "side", [-0.014, 0.017], [0.026, 0.010], mirror=True),
        ],
    ),
    wing=dict(chord=0.020, span=0.070, aoa_deg=10, z=0.046),
)

# ----------------------------------------------------------------------------- 010 retro muscle
DESIGNS["machine-010"] = dict(
    name="Thunder Rook",
    paint=(0.2, 0.03, 0.45), paint2=(0.88, 0.66, 0.02), anod=(0.85, 0.62, 0.05), rim=(0.88, 0.66, 0.02), rim_metallic=0.1, roller=(0.32, 0.05, 0.62),
    body=dict(
        subdiv=2, crease_scale=1.0, arch_mode="cut", sharp_angle_deg=30,
        stations=stations([
            [0.032, 0.033, 0.025, 0.032, 0.026, 0.016, 0.026, 0.008, 0.026],
            [0.035, 0.036, 0.029, 0.034, 0.031, 0.018, 0.027, 0.009, 0.027],
            [0.036, 0.037, 0.032, 0.035, 0.0355, 0.019, 0.028, 0.010, 0.028],
            [0.035, 0.036, 0.028, 0.034, 0.029, 0.019, 0.028, 0.010, 0.028],
            [0.035, 0.036, 0.028, 0.034, 0.029, 0.019, 0.028, 0.010, 0.028],
            [0.035, 0.036, 0.028, 0.034, 0.029, 0.019, 0.027, 0.010, 0.027],
            [0.036, 0.037, 0.032, 0.035, 0.0355, 0.019, 0.026, 0.010, 0.026],
            [0.035, 0.036, 0.028, 0.034, 0.029, 0.018, 0.025, 0.009, 0.025],
            [0.031, 0.032, 0.023, 0.031, 0.024, 0.016, 0.023, 0.008, 0.023],
        ]),
        material_bands=[dict(material="carbon", bands=[0], x=[-0.08, 0.08])],
        cuts=[],
        canopy=dict(style="box", center=[-0.012, 0.0, 0.0345], length=0.040, width=0.052, height=0.0135, top_scale=[0.7, 0.84], top_shift=-0.08, bevel=0.0012),
        blades=arch_lips(),
        aero=[
            box("grille", "grille", [0.0758, 0.0, 0.0175], [0.0020, 0.040, 0.0070], part="body", bevel=0.0003),
            box("headlight", "led", [0.0762, 0.0255, 0.0185], [0.0012, 0.0070, 0.0045], part="body", mirror_y=True),
            box("front_bumper", "steel", [0.0770, 0.0, 0.0115], [0.0035, 0.066, 0.0035], part="body", bevel=0.0008),
            box("hood_scoop", "paint2", [0.038, 0.0, 0.0285], [0.020, 0.014, 0.0040], part="body", bevel=0.0008),
            box("rear_bumper", "steel", [-0.0755, 0.0, 0.0125], [0.0030, 0.064, 0.0030], part="body", bevel=0.0008),
            box("tail_light", "led", [-0.0750, 0.0245, 0.0205], [0.0010, 0.0090, 0.0030], part="body", mirror_y=True),
        ],
        decals=[
            decal("hood_bolt", "machine-010-bolt", "top", [0.018, 0.0], [0.040, 0.020], rot=90),
            decal("door_number", "machine-010-number", "side", [-0.010, 0.021], [0.018, 0.009], mirror=True),
            decal("side_bolt", "machine-010-bolt", "side", [0.045, 0.019], [0.022, 0.009], mirror=True),
        ],
    ),
    wing=dict(chord=0.012, span=0.062, aoa_deg=2, z=0.033),
)


def number_side(mid, x=-0.010, z=0.021, size=(0.016, 0.008)):
    return decal("side_number", f"{mid}-number", "side", [x, z], list(size), mirror=True)


# ----------------------------------------------------------------------------- 003 armored full cowl
DESIGNS["machine-003"] = dict(
    name="Iron Bison",
    paint=(0.05, 0.055, 0.062), paint2=(0.9, 0.35, 0.03), anod=(0.9, 0.35, 0.03), metallic=0.92, rim=(0.55, 0.35, 0.15), rim_metallic=0.95, roller=(0.9, 0.35, 0.03),
    body=dict(
        subdiv=2, crease_scale=1.0, arch_mode="cut", sharp_angle_deg=32,
        stations=stations([
            [0.030, 0.031, 0.030, 0.029, 0.032, 0.017, 0.030, 0.010, 0.031],
            [0.040, 0.042, 0.035, 0.038, 0.038, 0.020, 0.031, 0.011, 0.032],
            [0.042, 0.044, 0.037, 0.040, 0.041, 0.021, 0.032, 0.012, 0.033],
            [0.040, 0.042, 0.034, 0.038, 0.036, 0.020, 0.031, 0.012, 0.034],
            [0.039, 0.041, 0.032, 0.037, 0.034, 0.019, 0.030, 0.012, 0.034],
            [0.040, 0.042, 0.034, 0.038, 0.036, 0.020, 0.030, 0.012, 0.032],
            [0.042, 0.044, 0.037, 0.040, 0.041, 0.021, 0.030, 0.011, 0.031],
            [0.034, 0.036, 0.031, 0.033, 0.034, 0.019, 0.027, 0.010, 0.028],
            [0.027, 0.028, 0.023, 0.026, 0.025, 0.016, 0.022, 0.008, 0.023],
        ]),
        material_bands=[dict(material="paint2", bands=[3], x=[-0.08, 0.08]), dict(material="carbon", bands=[0], x=[-0.08, 0.08])],
        cuts=[dict(name="armor_vent", mirror_y=True, center=[-0.012, 0.043, 0.020], size=[0.020, 0.008, 0.006], rot_deg=[0, 0, 4], material="grille")],
        canopy=dict(style="bubble", center=[-0.010, 0.0, 0.0335], length=0.040, width=0.018, height=0.0085, front_taper=0.5, rear_taper=0.3),
        blades=[
            blade("horn", "steel", [[0.020, 0.012, 0.034], [0.034, 0.016, 0.037], [0.046, 0.018, 0.042]], [0.004, 0.003, 0.0006], 0.0016),
            blade("armor_plate", "paint2", [[0.060, 0.030], [0.046, 0.038], [0.030, 0.040], [0.012, 0.039]], [0.0006, 0.006, 0.006, 0.0006], 0.0014, snap=True, lift=0.0004),
        ],
        aero=[
            box("front_guard", "steel", [0.0735, 0.0, 0.0150], [0.0060, 0.050, 0.0090], part="body", bevel=0.0010),
            box("guard_grille", "grille", [0.0768, 0.0, 0.0150], [0.0012, 0.040, 0.0060], part="body"),
            box("headlight", "led", [0.0740, 0.0255, 0.0215], [0.0030, 0.0050, 0.0020], part="body", mirror_y=True),
            box("tail_light_bar", "led", [-0.0745, 0.0, 0.0255], [0.0008, 0.044, 0.0012], part="body"),
        ],
        decals=[decal("hood_number", "machine-003-number", "top", [0.046, 0.0], [0.020, 0.010]), number_side("machine-003", x=-0.012, z=0.028)],
    ),
    wing=dict(chord=0.026, span=0.078, aoa_deg=8, z=0.042),
)

# ----------------------------------------------------------------------------- 005 spaceship teardrop
DESIGNS["machine-005"] = dict(
    name="Silver Comet",
    paint=(0.62, 0.64, 0.68), paint2=(0.03, 0.12, 0.6), anod=(0.04, 0.22, 0.95), metallic=1.0, rim=(0.04, 0.2, 0.85), rim_metallic=0.6, roller=(0.04, 0.2, 0.85),
    body=dict(
        subdiv=3, crease_scale=0.3, arch_mode="cut", sharp_angle_deg=50,
        stations=stations([
            [0.026, 0.027, 0.020, 0.022, 0.022, 0.016, 0.023, 0.009, 0.024],
            [0.033, 0.034, 0.027, 0.029, 0.029, 0.020, 0.028, 0.011, 0.029],
            [0.036, 0.037, 0.031, 0.032, 0.036, 0.022, 0.031, 0.013, 0.032],
            [0.035, 0.036, 0.029, 0.031, 0.031, 0.022, 0.032, 0.014, 0.035],
            [0.034, 0.035, 0.027, 0.030, 0.029, 0.021, 0.032, 0.014, 0.036],
            [0.034, 0.035, 0.027, 0.030, 0.029, 0.020, 0.030, 0.013, 0.033],
            [0.036, 0.037, 0.031, 0.032, 0.036, 0.019, 0.025, 0.010, 0.026],
            [0.033, 0.033, 0.024, 0.028, 0.026, 0.016, 0.019, 0.008, 0.019],
            [0.020, 0.020, 0.012, 0.016, 0.013, 0.010, 0.011, 0.004, 0.011],
        ]),
        material_bands=[dict(material="paint2", bands=[1], x=[-0.08, 0.08])],
        cuts=[],
        canopy=dict(style="bubble", center=[0.000, 0.0, 0.0300], length=0.070, width=0.030, height=0.0130, front_taper=0.55, rear_taper=0.35),
        blades=[blade("comet_streak", "paint2", [[0.072, 0.012], [0.055, 0.022], [0.035, 0.028], [0.010, 0.031], [-0.020, 0.032]], [0.0005, 0.003, 0.004, 0.003, 0.0005], 0.0007, snap=True, lift=0.0003)],
        aero=[
            box("headlight_led", "led", [0.066, 0.020, 0.0170], [0.008, 0.0022, 0.0008], part="body", mirror_y=True, rot_deg=[0, 22, -25]),
            box("tail_light_bar", "led", [-0.0745, 0.0, 0.0185], [0.0008, 0.034, 0.0012], part="body"),
        ],
        decals=[number_side("machine-005", x=-0.004, z=0.019), decal("nose_stripe", "machine-005-stripe", "top", [0.052, 0.0], [0.006, 0.030], rot=90)],
    ),
    wing=dict(chord=0.016, span=0.064, aoa_deg=2, z=0.035),
)

# ----------------------------------------------------------------------------- 007 stealth fighter
DESIGNS["machine-007"] = dict(
    name="Midnight Ghost",
    paint=(0.012, 0.012, 0.016), paint2=(0.3, 0.05, 0.55), anod=(0.4, 0.08, 0.75), metallic=0.6, rim=(0.4, 0.08, 0.75), rim_metallic=0.8, roller=(0.4, 0.08, 0.75),
    body=dict(
        subdiv=1, crease_scale=1.0, arch_mode="cut", sharp_angle_deg=20,
        stations=stations([
            [0.028, 0.030, 0.022, 0.024, 0.024, 0.014, 0.026, 0.004, 0.029],
            [0.034, 0.036, 0.026, 0.030, 0.029, 0.016, 0.029, 0.005, 0.032],
            [0.036, 0.038, 0.031, 0.034, 0.036, 0.018, 0.031, 0.006, 0.034],
            [0.036, 0.040, 0.024, 0.034, 0.026, 0.018, 0.030, 0.006, 0.035],
            [0.036, 0.041, 0.021, 0.034, 0.023, 0.017, 0.028, 0.006, 0.033],
            [0.035, 0.040, 0.022, 0.033, 0.024, 0.016, 0.025, 0.005, 0.029],
            [0.036, 0.038, 0.031, 0.034, 0.036, 0.015, 0.022, 0.004, 0.024],
            [0.032, 0.034, 0.022, 0.028, 0.024, 0.012, 0.017, 0.003, 0.018],
            [0.018, 0.020, 0.011, 0.014, 0.012, 0.008, 0.0105, 0.002, 0.0108],
        ]),
        material_bands=[dict(material="paint2", bands=[2], x=[-0.03, 0.03]), dict(material="carbon", bands=[0], x=[-0.08, 0.08])],
        cuts=[],
        canopy=dict(style="bubble", center=[0.006, 0.0, 0.0300], length=0.040, width=0.016, height=0.0070, front_taper=0.7, rear_taper=0.25),
        blades=[blade("tail_fin", "paint2", [[-0.040, 0.026, 0.034], [-0.058, 0.028, 0.042], [-0.072, 0.027, 0.044]], [0.0006, 0.010, 0.006], 0.0010, roll_deg=[-70, -70, -70])],
        aero=[
            box("delta_edge", "paint2", [-0.004, 0.0415, 0.0205], [0.034, 0.0012, 0.0012], part="body", mirror_y=True, rot_deg=[0, 0, 8]),
            box("eye_led", "led", [0.064, 0.016, 0.0150], [0.008, 0.0016, 0.0008], part="body", mirror_y=True, rot_deg=[0, 20, -30]),
        ],
        decals=[number_side("machine-007", x=-0.030, z=0.024), decal("hood_number", "machine-007-number", "top", [0.040, 0.0], [0.016, 0.008])],
    ),
    wing=dict(chord=0.018, span=0.068, aoa_deg=9, z=0.043),
)

# ----------------------------------------------------------------------------- 008 rally / off-road
DESIGNS["machine-008"] = dict(
    name="Arctic Lynx",
    paint=(0.85, 0.87, 0.9), paint2=(0.0, 0.5, 0.68), anod=(0.05, 0.55, 0.8), metallic=0.3, rim=(0.9, 0.9, 0.92), rim_metallic=0.05, roller=(0.05, 0.55, 0.75),
    body=dict(
        subdiv=2, crease_scale=1.0, arch_mode="cut", sharp_angle_deg=30,
        stations=stations([
            [0.032, 0.033, 0.028, 0.032, 0.029, 0.018, 0.029, 0.009, 0.029],
            [0.035, 0.036, 0.031, 0.035, 0.033, 0.019, 0.030, 0.010, 0.030],
            [0.036, 0.037, 0.034, 0.036, 0.037, 0.020, 0.031, 0.010, 0.031],
            [0.035, 0.036, 0.031, 0.035, 0.032, 0.020, 0.031, 0.010, 0.031],
            [0.035, 0.036, 0.031, 0.035, 0.032, 0.020, 0.031, 0.010, 0.031],
            [0.035, 0.036, 0.031, 0.035, 0.032, 0.020, 0.030, 0.010, 0.030],
            [0.036, 0.037, 0.034, 0.036, 0.037, 0.020, 0.029, 0.010, 0.029],
            [0.035, 0.036, 0.029, 0.035, 0.030, 0.019, 0.027, 0.009, 0.027],
            [0.031, 0.032, 0.022, 0.031, 0.023, 0.016, 0.022, 0.008, 0.022],
        ]),
        material_bands=[dict(material="paint2", bands=[0, 1], x=[-0.08, 0.08])],
        cuts=[],
        canopy=dict(style="box", center=[-0.006, 0.0, 0.0380], length=0.046, width=0.056, height=0.0140, top_scale=[0.82, 0.9], top_shift=-0.04, bevel=0.0014),
        blades=arch_lips(),
        aero=[
            box("roof_scoop", "paint2", [0.004, 0.0, 0.0472], [0.012, 0.012, 0.0040], part="body", bevel=0.0008),
            box("roof_led_bar", "led", [0.012, 0.0, 0.0470], [0.0030, 0.030, 0.0016], part="body"),
            box("grille", "grille", [0.0758, 0.0, 0.0175], [0.0020, 0.040, 0.0070], part="body", bevel=0.0003),
            box("skid_plate", "steel", [0.0765, 0.0, 0.0110], [0.0040, 0.050, 0.0030], part="body", bevel=0.0008),
            box("headlight", "led", [0.0762, 0.0250, 0.0195], [0.0012, 0.0060, 0.0030], part="body", mirror_y=True),
            box("mud_guard", "abs", [-0.0748, 0.0, 0.0120], [0.0020, 0.052, 0.0080], part="body", bevel=0.0004),
            box("side_skirt", "abs", [-0.002, 0.0372, 0.0110], [0.044, 0.0030, 0.0040], mirror_y=True, bevel=0.0006),
        ],
        decals=[number_side("machine-008", x=-0.006, z=0.022), decal("side_stripe", "machine-008-stripe", "side", [0.030, 0.017], [0.034, 0.005], mirror=True)],
    ),
    wing=dict(chord=0.016, span=0.064, aoa_deg=4, z=0.042),
)

# ----------------------------------------------------------------------------- 011 serpent
DESIGNS["machine-011"] = dict(
    name="Emerald Viper",
    paint=(0.01, 0.28, 0.13), paint2=(0.78, 0.56, 0.15), anod=(0.8, 0.56, 0.15), metallic=0.9, rim=(0.8, 0.56, 0.15), rim_metallic=1.0, roller=(0.05, 0.45, 0.2),
    body=dict(
        subdiv=3, crease_scale=0.5, arch_mode="cut", sharp_angle_deg=45,
        stations=stations([
            [0.028, 0.029, 0.020, 0.024, 0.022, 0.016, 0.020, 0.008, 0.021],
            [0.034, 0.035, 0.026, 0.031, 0.031, 0.019, 0.022, 0.009, 0.023],
            [0.036, 0.037, 0.031, 0.033, 0.037, 0.020, 0.023, 0.010, 0.024],
            [0.035, 0.036, 0.025, 0.031, 0.027, 0.019, 0.022, 0.011, 0.027],
            [0.034, 0.035, 0.022, 0.030, 0.023, 0.018, 0.021, 0.011, 0.029],
            [0.035, 0.036, 0.025, 0.031, 0.028, 0.018, 0.020, 0.010, 0.025],
            [0.036, 0.037, 0.031, 0.033, 0.037, 0.018, 0.019, 0.009, 0.021],
            [0.036, 0.037, 0.024, 0.032, 0.026, 0.018, 0.016, 0.008, 0.017],
            [0.030, 0.031, 0.014, 0.026, 0.015, 0.016, 0.012, 0.006, 0.012],
        ]),
        material_bands=[dict(material="paint2", bands=[3], x=[-0.08, 0.08]), dict(material="carbon", bands=[0], x=[-0.08, 0.08])],
        cuts=[],
        canopy=dict(style="bubble", center=[-0.004, 0.0, 0.0265], length=0.046, width=0.018, height=0.0095, front_taper=0.6, rear_taper=0.4),
        blades=[
            blade("snake_eye", "led", [[0.0705, 0.0150], [0.0660, 0.0215], [0.0610, 0.0255]], [0.0004, 0.0018, 0.0004], 0.0005, snap=True, lift=0.0006),
            blade("crest_spine", "paint2", [[0.030, 0.0, 0.020], [0.000, 0.0, 0.034], [-0.040, 0.0, 0.028], [-0.072, 0.0, 0.024]], [0.0008, 0.004, 0.004, 0.0008], 0.0012, mirror_y=False, roll_deg=[-90, -90, -90, -90]),
        ],
        aero=[box("tail_light_bar", "led", [-0.0745, 0.0, 0.0175], [0.0008, 0.032, 0.0012], part="body")],
        decals=[
            decal("side_scales", "machine-011-scales", "side", [-0.004, 0.019], [0.052, 0.012], mirror=True),
            decal("hood_number", "machine-011-number", "top", [0.044, 0.0], [0.016, 0.008]),
        ],
    ),
    wing=dict(chord=0.020, span=0.066, aoa_deg=5, z=0.036),
)


def from_template(template, shape, extra_blades=(), blade_paint2=(), drop_blades=(), canopy=None, decals=(), aero_extra=(), bands=None):
    """Variant of the machine-001 body (used for the aero archetypes) with stronger shaping and extras."""
    sys.path.insert(0, os.path.dirname(__file__))
    from gen_lineup import shape_stations  # noqa: E402

    b = copy.deepcopy(template["body"])
    b["stations"] = shape_stations(template["body"]["stations"], shape)
    b["blades"] = [bl for bl in b["blades"] if bl["name"] not in set(drop_blades)]
    for bl in b["blades"]:
        if bl["name"] in blade_paint2:
            bl["material"] = "paint2"
    b["blades"] += list(extra_blades)
    if canopy:
        b["canopy"].update(canopy)
    b["decals"] = list(decals)
    b["aero"] += list(aero_extra)
    if bands is not None:
        b["material_bands"] = bands + b["material_bands"]
    return b


def build(mid, d, template):
    s = copy.deepcopy(template)
    s["id"] = mid
    s["display_name"] = d["name"]
    s["root_name"] = mid.replace("machine-", "Machine_")
    s["concepts"] = f"assets/source/concepts/{mid}/hero.png"
    s["paint_color"] = list(d["paint"])
    s["paint2_color"] = list(d["paint2"])
    s["anodized_color"] = list(d["anod"])
    s["paint_metallic"] = d.get("metallic", 0.85)
    s["rim_color"] = list(d["rim"])
    s["rim_metallic"] = d.get("rim_metallic", 0.9)
    s["roller_color"] = list(d["roller"])
    s["body"] = d["body"]
    w = s["wing"]
    base_z = template["wing"]["z"]
    for k, v in d["wing"].items():
        w[k] = v
    dz = w["z"] - base_z
    w["endplate"]["outline"] = [[x, z + dz] for x, z in template["wing"]["endplate"]["outline"]]
    w["stay"]["outline"] = [[x, z + (dz if z > 0.02 else 0.0)] for x, z in template["wing"]["stay"]["outline"]]
    w["stay"]["screws"] = [[x, z + (dz if z > 0.02 else 0.0)] for x, z in template["wing"]["stay"]["screws"]]
    w["stay"]["hole"] = template["wing"]["stay"]["hole"]
    s["output"] = {"dir": f"public/models/machines/{mid}", "blend": f"assets/source/blender/{mid}.blend", "reviews": f"assets/reviews/{mid}"}
    return s


def add_template_designs(template):
    # ------------------------------------------------------------------------- 004 insect / mecha aero
    DESIGNS["machine-004"] = dict(
        name="Neon Fang",
        paint=(0.14, 0.6, 0.03), paint2=(0.02, 0.02, 0.025), anod=(0.12, 0.7, 0.1), rim=(0.03, 0.03, 0.035), rim_metallic=0.3, roller=(0.15, 0.7, 0.1),
        body=from_template(
            template, dict(fender=1.22, valley=0.75, spine=0.92, nose=0.9, tail=1.0),
            blade_paint2=("front_fender_blade", "rear_haunch_blade", "side_pod_blade", "canard_upper", "canard_lower"),
            extra_blades=[
                blade("fang", "paint2", [[0.046, 0.031, 0.026], [0.064, 0.031, 0.021], [0.078, 0.026, 0.015]], [0.007, 0.004, 0.0006], 0.0012, roll_deg=[18, 18, 18]),
                blade("dorsal_blade", "paint", [[-0.020, 0.010, 0.030], [-0.045, 0.014, 0.036], [-0.070, 0.016, 0.040]], [0.0006, 0.006, 0.004], 0.0010, roll_deg=[-60, -60, -60]),
            ],
            canopy=dict(center=[0.006, 0.0, 0.0245], length=0.062, width=0.026, height=0.0140),
            decals=[decal("hood_number", "machine-004-number", "top", [0.046, 0.0], [0.014, 0.007]), number_side("machine-004", x=-0.020, z=0.020)],
        ),
        wing=dict(chord=0.022, aoa_deg=14, z=0.046),
    )
    # ------------------------------------------------------------------------- 009 big-wing aero
    DESIGNS["machine-009"] = dict(
        name="Magma Core",
        paint=(0.85, 0.2, 0.01), paint2=(0.02, 0.02, 0.025), anod=(0.05, 0.05, 0.06), rim=(0.85, 0.6, 0.15), rim_metallic=1.0, roller=(0.05, 0.05, 0.06),
        body=from_template(
            template, dict(fender=1.08, valley=0.9, spine=1.1, nose=1.0, tail=1.15),
            blade_paint2=("side_pod_blade", "haunch_fin"),
            aero_extra=[box(f"motor_louver_{k}", "paint2", [-0.046 + k * 0.005, 0.0, 0.0335], [0.0016, 0.022, 0.0016], part="body") for k in range(4)],
            decals=[
                decal("side_flames", "machine-009-flames", "side", [0.022, 0.019], [0.056, 0.012], mirror=True),
                decal("hood_number", "machine-009-number", "top", [0.046, 0.0], [0.016, 0.008]),
            ],
        ),
        wing=dict(chord=0.028, span=0.080, aoa_deg=12, z=0.056),
    )
    # ------------------------------------------------------------------------- 012 endurance prototype
    DESIGNS["machine-012"] = dict(
        name="Royal Blitz",
        paint=(0.95, 0.66, 0.2), paint2=(0.9, 0.9, 0.92), anod=(0.95, 0.66, 0.2), metallic=1.0, rim=(0.9, 0.9, 0.92), rim_metallic=0.1, roller=(0.95, 0.66, 0.2),
        body=from_template(
            template, dict(fender=1.04, valley=0.9, spine=1.0, nose=0.9, tail=0.95),
            blade_paint2=("front_fender_blade", "rear_haunch_blade", "canopy_ring"),
            drop_blades=("haunch_fin",),
            extra_blades=[blade("shark_fin", "paint2", [[-0.018, 0.0, 0.034], [-0.040, 0.0, 0.039], [-0.060, 0.0, 0.043], [-0.072, 0.0, 0.044]],
                                [0.0008, 0.008, 0.012, 0.010], 0.0010, mirror_y=False, roll_deg=[-90, -90, -90, -90])],
            canopy=dict(center=[0.004, 0.0, 0.0250], length=0.060, width=0.024, height=0.0135),
            decals=[number_side("machine-012", x=-0.050, z=0.026), decal("nose_stripe", "machine-012-stripe", "top", [0.050, 0.0], [0.006, 0.026], rot=90)],
            bands=[dict(material="paint2", bands=[6, 7], x=[-0.08, 0.08])],
        ),
        wing=dict(chord=0.023, aoa_deg=9, z=0.042),
    )


# ----------------------------------------------------------------------------- 013 shark-nose cab-forward
# Built from the four-view reference sheet assets/source/references/machine-013/{front,side,rear,top}.png
# (chapter 4 pipeline: concept → orthographic views → SF3D proportion check → hand-built body here).
DESIGNS["machine-013"] = dict(
    name="Aurora Edge",
    paint=(0.92, 0.93, 0.95), paint2=(0.0, 0.52, 0.47), anod=(0.0, 0.55, 0.5), metallic=0.25, rim=(0.78, 0.6, 0.22), rim_metallic=1.0, roller=(0.0, 0.6, 0.55),
    body=dict(
        subdiv=3, crease_scale=1.1, arch_mode="cut",
        stations=stations([
            # x: −0.074 rear … +0.076 nose; long low cab-forward body, flat side pods, sharp shark nose
            [0.026, 0.027, 0.0283, 0.024, 0.0307, 0.014, 0.0283, 0.007, 0.0295],
            [0.033, 0.034, 0.0342, 0.03, 0.0366, 0.017, 0.0319, 0.008, 0.033],
            [0.036, 0.037, 0.0366, 0.033, 0.0389, 0.019, 0.033, 0.01, 0.0354],
            [0.035, 0.036, 0.0354, 0.032, 0.0366, 0.019, 0.033, 0.011, 0.0378],
            [0.033, 0.034, 0.0319, 0.03, 0.033, 0.018, 0.0307, 0.011, 0.0366],
            [0.03, 0.031, 0.0271, 0.027, 0.0283, 0.016, 0.026, 0.01, 0.0319],
            [0.030, 0.031, 0.0224, 0.023, 0.0236, 0.014, 0.0212, 0.008, 0.0248],
            [0.024, 0.025, 0.0165, 0.016, 0.0177, 0.01, 0.0153, 0.005, 0.0177],
            [0.006, 0.006, 0.009, 0.005, 0.0095, 0.003, 0.0090, 0.0015, 0.0092],
        ]),
        material_bands=[
            dict(material="carbon", bands=[0], x=[-0.08, 0.08]),
            dict(material="paint2", bands=[1], x=[0.040, 0.08]),
        ],
        cuts=[dict(name=f"side_slit_{k}", mirror_y=True, center=[-0.026, 0.0345, 0.0150 + 0.0042 * k], size=[0.020, 0.008, 0.0020], rot_deg=[0, 0, 0], material="grille") for k in range(3)],
        canopy=dict(style="bubble", center=[0.008, 0.0, 0.0345], length=0.056, width=0.024, height=0.0150, front_taper=0.65, rear_taper=0.3),
        blades=[
            # teal geometric stripes lying on the body
            blade("side_arrow", "paint2", [[0.046, 0.016], [0.020, 0.025], [-0.008, 0.028]], [0.0005, 0.0060, 0.0010], 0.0006, snap=True, lift=0.0002),
            blade("hood_v", "paint2", [[0.066, 0.003], [0.050, 0.007], [0.032, 0.009]], [0.0005, 0.0040, 0.0008], 0.0006, snap=True, lift=0.0002),
            blade("haunch_stripe", "paint2", [[-0.020, 0.027], [-0.045, 0.029], [-0.062, 0.022]], [0.0008, 0.0050, 0.0006], 0.0006, snap=True, lift=0.0002),
            blade("nose_edge", "carbon", [[0.075, 0.006], [0.058, 0.016], [0.040, 0.022], [0.020, 0.025]], [0.0005, 0.0022, 0.0024, 0.0005], 0.0008, snap=True, lift=0.0002),
        ],
        aero=[
            box("front_splitter", "carbon", [0.071, 0.0, 0.0084], [0.012, 0.032, 0.0012]),
            box("headlight_led", "led", [0.060, 0.0165, 0.0140], [0.012, 0.0022, 0.0008], part="body", mirror_y=True, rot_deg=[0, 16, -30]),
            box("tail_light_bar", "led", [-0.0745, 0.0, 0.0235], [0.0008, 0.036, 0.0012], part="body"),
            box("seat", "abs", [0.002, 0.0, 0.0290], [0.012, 0.009, 0.0026], part="body", bevel=0.0006),
            # second (upper) wing element of the twin wing, on the swan-neck stays
            box("wing_upper", "carbon", [-0.068, 0.0, 0.0600], [0.012, 0.060, 0.0014], rot_deg=[0, -14, 0], bevel=0.0003),
            box("wing_upper_tip", "paint2", [-0.068, 0.030, 0.0600], [0.013, 0.0016, 0.006], mirror_y=True, bevel=0.0002),
        ],
        decals=[],
    ),
    wing=dict(chord=0.016, span=0.060, aoa_deg=6, z=0.050),
)


def main():
    template = json.load(open(os.path.join(SPECS, "machine-001.json"), encoding="utf-8-sig"))
    add_template_designs(template)
    for mid in sys.argv[1:] or list(DESIGNS):
        path = os.path.join(SPECS, f"{mid}.json")
        json.dump(build(mid, DESIGNS[mid], template), open(path, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
        print("wrote", path)


if __name__ == "__main__":
    main()
