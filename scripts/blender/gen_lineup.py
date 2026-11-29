"""Generate HQ build specs for the machine lineup from the machine-001 template.

Usage: python scripts/blender/gen_lineup.py [machine-id ...]
Writes assets/source/blender/specs/<id>.json. Shape parameters scale the template's
cross-section heights; liveries choose which body bands use the secondary paint.
"""

import copy
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SPECS = os.path.join(ROOT, "assets", "source", "blender", "specs")
ZB = 0.008

# idx: 0 tail, 1, 2 rear axle, 3, 4, 5, 6 front axle, 7, 8 nose
LINEUP = {
    "machine-002": dict(name="Crimson Arrow", blade_paint2=["front_fender_blade", "rear_haunch_blade"], paint=(0.36, 0.006, 0.012), paint2=(0.86, 0.86, 0.88), anod=(0.75, 0.06, 0.06),
                        shape=dict(fender=0.94, valley=1.0, spine=0.95, nose=0.84, tail=0.95), canopy=dict(dx=0.004, length=0.060, height=0.0112),
                        livery=["paint2_spine"], wing=dict(chord=0.020, aoa_deg=4, z=0.0385)),
    "machine-003": dict(name="Iron Bison", blade_paint2=["arch_lip_front", "arch_lip_rear"], paint=(0.05, 0.055, 0.062), paint2=(0.82, 0.22, 0.02), anod=(0.85, 0.32, 0.03), metallic=0.92,
                        shape=dict(fender=1.08, valley=0.9, spine=1.0, nose=1.06, tail=1.08), canopy=dict(dx=-0.004, length=0.047, height=0.0112),
                        livery=["paint2_fender_top"], wing=dict(chord=0.026, aoa_deg=6, z=0.036)),
    "machine-004": dict(name="Neon Fang", blade_paint2=["front_fender_blade", "rear_haunch_blade", "side_pod_blade"], paint=(0.12, 0.55, 0.03), paint2=(0.02, 0.02, 0.025), anod=(0.12, 0.7, 0.1),
                        shape=dict(fender=1.2, valley=0.78, spine=0.95, nose=0.9, tail=1.0), canopy=dict(width=0.019, length=0.052),
                        livery=["paint2_spine", "paint2_skirt"], wing=dict(chord=0.022, aoa_deg=14, z=0.046)),
    "machine-005": dict(name="Silver Comet", drop_blades=["front_fender_blade", "fender_carbon_layer", "rear_haunch_blade", "haunch_fin", "hood_chevron"], paint=(0.6, 0.62, 0.66), paint2=(0.02, 0.1, 0.5), anod=(0.04, 0.22, 0.95), metallic=1.0,
                        shape=dict(fender=0.95, valley=1.05, spine=1.02, nose=0.82, tail=0.92), canopy=dict(dx=0.002, length=0.064),
                        livery=["paint2_spine"], wing=dict(chord=0.017, aoa_deg=3, z=0.035)),
    "machine-006": dict(name="Solar Flare", drop_blades=["canard_upper", "canard_lower", "haunch_fin"], blade_paint2=["front_fender_blade", "rear_haunch_blade"], paint=(0.78, 0.5, 0.0), paint2=(0.02, 0.02, 0.025), anod=(0.05, 0.05, 0.06),
                        shape=dict(fender=1.0, valley=0.95, spine=0.9, nose=0.95, tail=0.9), canopy=dict(length=0.050, height=0.0115),
                        livery=["paint2_fender_top"], wing=dict(chord=0.019, aoa_deg=6)),
    "machine-007": dict(name="Midnight Ghost", blade_paint2=["front_fender_blade", "rear_haunch_blade", "canopy_ring"], paint=(0.012, 0.012, 0.016), paint2=(0.25, 0.03, 0.45), anod=(0.4, 0.08, 0.75), metallic=0.7,
                        shape=dict(fender=0.98, valley=0.95, spine=1.0, nose=1.0, tail=1.0), canopy=dict(),
                        livery=["paint2_skirt", "paint2_fender_top"], wing=dict(z=0.044, aoa_deg=11)),
    "machine-008": dict(name="Arctic Lynx", drop_blades=["haunch_fin", "hood_chevron", "rear_haunch_blade"], blade_paint2=["front_fender_blade", "canopy_ring"], paint=(0.8, 0.82, 0.85), paint2=(0.0, 0.45, 0.6), anod=(0.05, 0.55, 0.8), metallic=0.3,
                        shape=dict(fender=0.94, valley=1.05, spine=0.98, nose=0.9, tail=0.95), canopy=dict(dx=0.003),
                        livery=["paint2_spine"], wing=dict(chord=0.019, aoa_deg=4, z=0.036)),
    "machine-009": dict(name="Magma Core", blade_paint2=["side_pod_blade", "haunch_fin"], paint=(0.8, 0.18, 0.01), paint2=(0.02, 0.02, 0.025), anod=(0.05, 0.05, 0.06),
                        shape=dict(fender=1.08, valley=0.9, spine=1.1, nose=1.0, tail=1.15), canopy=dict(height=0.014),
                        livery=["paint2_skirt"], wing=dict(chord=0.025, aoa_deg=10, z=0.045)),
    "machine-010": dict(name="Thunder Rook", blade_paint2=["front_fender_blade", "rear_haunch_blade"], paint=(0.18, 0.03, 0.4), paint2=(0.8, 0.6, 0.02), anod=(0.8, 0.55, 0.15),
                        shape=dict(fender=1.1, valley=0.95, spine=1.04, nose=1.04, tail=1.08), canopy=dict(width=0.024),
                        livery=["paint2_fender_top"], wing=dict(chord=0.024, aoa_deg=8)),
    "machine-011": dict(name="Emerald Viper", drop_blades=["haunch_fin"], blade_paint2=["front_fender_blade", "canopy_ring"], paint=(0.01, 0.25, 0.12), paint2=(0.75, 0.55, 0.15), anod=(0.8, 0.55, 0.15),
                        shape=dict(fender=0.9, valley=0.92, spine=0.92, nose=0.86, tail=0.92), canopy=dict(height=0.0105, length=0.058),
                        livery=["paint2_spine"], wing=dict(chord=0.021, aoa_deg=5, z=0.035)),
    "machine-012": dict(name="Royal Blitz", blade_paint2=["front_fender_blade", "rear_haunch_blade", "canopy_ring"], paint=(0.95, 0.66, 0.2), paint2=(0.86, 0.86, 0.88), anod=(0.86, 0.86, 0.88), metallic=1.0,
                        shape=dict(fender=1.06, valley=0.88, spine=1.0, nose=0.92, tail=1.0), canopy=dict(),
                        livery=["paint2_spine", "paint2_skirt"], wing=dict(chord=0.023, aoa_deg=9, z=0.042)),
}

FENDER_IDX = (1, 2, 3, 5, 6, 7)
AXLE_IDX = (2, 6)


def scale_z(z, s):
    return ZB + (z - ZB) * s


def shape_stations(stations, sh):
    out = copy.deepcopy(stations)
    for i, st in enumerate(out):
        if i in FENDER_IDX:
            st["zs"] = scale_z(st["zs"], sh.get("fender", 1.0))
            st["cz"] = scale_z(st["cz"], sh.get("fender", 1.0))
        st["vz"] = scale_z(st["vz"], sh.get("valley", 1.0))
        st["sz"] = scale_z(st["sz"], sh.get("spine", 1.0))
        region = sh.get("nose", 1.0) if i >= 7 else sh.get("tail", 1.0) if i <= 1 else 1.0
        for k in ("zs", "cz", "vz", "sz"):
            st[k] = scale_z(st[k], region)
        if i in AXLE_IDX:  # keep the wheel arches closed at the top (arch top is at z = 0.0288)
            st["cz"] = max(st["cz"], 0.0355)
            st["zs"] = max(st["zs"], 0.0315)
        # keep the profile ordered: valley below crest, spine above valley
        st["vz"] = min(st["vz"], st["cz"] - 0.002)
        st["sz"] = max(st["sz"], st["vz"] + 0.0005)
    return out


def livery_rules(livery):
    rules = []
    if "paint2_fender_top" in livery:
        rules.append({"material": "paint2", "bands": [3], "x": [-0.08, 0.08]})
    if "paint2_spine" in livery:
        rules.append({"material": "paint2", "bands": [6, 7], "x": [-0.08, 0.08]})
    if "paint2_skirt" in livery:
        rules.append({"material": "paint2", "bands": [0], "x": [-0.08, 0.08]})
    return rules


def build(mid, d, template):
    s = copy.deepcopy(template)
    s["id"] = mid
    s["display_name"] = d["name"]
    s["root_name"] = mid.replace("machine-", "Machine_")
    s["concepts"] = None
    s["paint_color"] = list(d["paint"])
    s["paint2_color"] = list(d["paint2"])
    s["anodized_color"] = list(d["anod"])
    s["paint_metallic"] = d.get("metallic", 0.85)
    b = s["body"]
    b["stations"] = shape_stations(template["body"]["stations"], d["shape"])
    b["material_bands"] = livery_rules(d["livery"]) + template["body"]["material_bands"]
    drop = set(d.get("drop_blades", []))
    b["blades"] = [bl for bl in b["blades"] if bl["name"] not in drop]
    for bl in b["blades"]:
        if bl["name"] in d.get("blade_paint2", []):
            bl["material"] = "paint2"
    cp = b["canopy"]
    c = d["canopy"]
    cp["center"] = [cp["center"][0] + c.get("dx", 0.0), 0.0, cp["center"][2] + (c.get("height", cp["height"]) - cp["height"]) * 0.3]
    for k in ("length", "width", "height"):
        if k in c:
            cp[k] = c[k]
    w = s["wing"]
    for k, v in d["wing"].items():
        w[k] = v
    # endplates / stays follow the wing height
    dz = w["z"] - template["wing"]["z"]
    w["endplate"]["outline"] = [[x, z + dz] for x, z in template["wing"]["endplate"]["outline"]]
    st = w["stay"]
    st["outline"] = [[x, z + (dz if z > 0.02 else 0.0)] for x, z in template["wing"]["stay"]["outline"]]
    st["screws"] = [[x, z + (dz if z > 0.02 else 0.0)] for x, z in template["wing"]["stay"]["screws"]]
    s["parts_meta"] = template["parts_meta"]
    s["output"] = {"dir": f"public/models/machines/{mid}", "blend": f"assets/source/blender/{mid}.blend", "reviews": f"assets/reviews/{mid}"}
    return s


def main():
    template = json.load(open(os.path.join(SPECS, "machine-001.json"), encoding="utf-8-sig"))
    ids = sys.argv[1:] or list(LINEUP)
    for mid in ids:
        spec = build(mid, LINEUP[mid], template)
        path = os.path.join(SPECS, f"{mid}.json")
        json.dump(spec, open(path, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
        print("wrote", path)


if __name__ == "__main__":
    main()
