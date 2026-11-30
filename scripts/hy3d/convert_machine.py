"""Turn a machine's body-only concept image(s) into its game model (image → 3D → paint → Blender → GLB).

Usage (repo root): py -3.10 scripts/hy3d/convert_machine.py machine-002 [machine-003 ...] [--skip-shape]

Per machine:
  1. scripts/hy3d/shape.py on assets/source/concepts/<id>/body-shell.png   → assets/source/raw-3d/<id>/hy3d/body.glb
  2. scripts/hy3d/project_colors.py with body-shell.png (+ body-shell-rear.png if present)
  3. spec assets/source/blender/specs/<id>-ai.json = <id>.json + "ai_body"
  4. Blender build_machine_hq.py → public/models/machines/<id>/ (LOD0-2, metadata, thumbnail, review renders)
Stops at the first failure.
"""

import json
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PY_HY = os.path.join(ROOT, "tools", ".venv-sf3d", "Scripts", "python.exe")
BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
AI_DEFAULTS = {"length": 0.142, "max_length": 0.150, "half_width": 0.0375, "arch_top": 0.0275, "tris": [60000, 14000, 4000], "texture": [2048, 1024, 512], "roughness": 0.3, "metallic": 0.05, "clearcoat": 1.0}


def run(cmd):
    print("$", " ".join(os.path.relpath(c, ROOT) if os.path.isabs(c) and c.startswith(ROOT) else c for c in cmd), flush=True)
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    tail = "\n".join(l for l in (r.stdout + r.stderr).splitlines() if l.startswith(("[hq]", "[ai_body]", "[mlib]", "{", "Traceback", "  File", "Error")) or "IoU" in l)
    print(tail[-3000:], flush=True)
    if r.returncode != 0:
        raise SystemExit(f"failed: {cmd[1] if len(cmd) > 1 else cmd[0]}")
    return r


# machines that only exist as image-to-3D bodies: colours of the shared parts and body fit
NEW_MACHINES = {
    "machine-014": {"display_name": "Terra Crawler", "rim": [0.03, 0.03, 0.035], "roller": [0.95, 0.42, 0.05], "anod": [0.95, 0.42, 0.05], "ai": {"arch_top": 0.033, "half_width": 0.039}},
    "machine-015": {"display_name": "Dune Striker", "rim": [0.9, 0.9, 0.92], "roller": [0.95, 0.4, 0.02], "anod": [0.95, 0.4, 0.02], "ai": {"arch_top": 0.031, "half_width": 0.0385}},
    "machine-016": {"display_name": "Rust Runner", "rim": [0.85, 0.86, 0.88], "roller": [0.92, 0.88, 0.75], "anod": [0.1, 0.6, 0.6], "ai": {"arch_top": 0.030}},
    "machine-017": {"display_name": "Storm Rider", "rim": [0.85, 0.86, 0.88], "roller": [0.8, 0.05, 0.05], "anod": [0.8, 0.05, 0.05], "ai": {}},
    "machine-018": {"display_name": "Blaze Hornet", "rim": [0.8, 0.62, 0.2], "roller": [0.03, 0.03, 0.035], "anod": [0.03, 0.03, 0.035], "ai": {}},
    "machine-019": {"display_name": "Frost Phantom", "rim": [0.9, 0.9, 0.92], "roller": [0.5, 0.75, 0.95], "anod": [0.5, 0.75, 0.95], "ai": {}},
    "machine-020": {"display_name": "Sand Viper", "rim": [0.03, 0.03, 0.035], "roller": [0.75, 0.6, 0.4], "anod": [0.75, 0.6, 0.4], "ai": {"arch_top": 0.032, "half_width": 0.039}},
    "machine-021": {"display_name": "Neon Surge", "rim": [0.03, 0.03, 0.035], "roller": [0.9, 0.1, 0.7], "anod": [0.9, 0.1, 0.7], "ai": {}},
    "machine-022": {"display_name": "Iron Titan", "rim": [0.03, 0.03, 0.035], "roller": [0.8, 0.05, 0.05], "anod": [0.8, 0.05, 0.05], "ai": {"arch_top": 0.033, "half_width": 0.039}},
    "machine-023": {"display_name": "Azure Wing", "rim": [0.1, 0.25, 0.85], "roller": [0.9, 0.9, 0.92], "anod": [0.9, 0.9, 0.92], "ai": {}},
    "machine-024": {"display_name": "Crimson Fury", "rim": [0.9, 0.9, 0.92], "roller": [0.95, 0.8, 0.05], "anod": [0.95, 0.8, 0.05], "ai": {}},
    "machine-025": {"display_name": "Mud Bulldog", "rim": [0.03, 0.03, 0.035], "roller": [0.95, 0.42, 0.05], "anod": [0.95, 0.42, 0.05], "ai": {"arch_top": 0.033, "half_width": 0.039}},
    "machine-026": {"display_name": "Solar Arrow", "rim": [0.85, 0.68, 0.2], "roller": [0.85, 0.68, 0.2], "anod": [0.85, 0.68, 0.2], "ai": {}},
    "machine-027": {"display_name": "Ghost Ronin", "rim": [0.03, 0.03, 0.035], "roller": [0.75, 0.05, 0.05], "anod": [0.75, 0.05, 0.05], "ai": {}},
    "machine-028": {"display_name": "Coral Breeze", "rim": [0.9, 0.9, 0.92], "roller": [0.92, 0.88, 0.75], "anod": [0.92, 0.88, 0.75], "ai": {}},
    "machine-029": {"display_name": "Thunder Hawk", "rim": [0.6, 0.4, 0.2], "roller": [0.95, 0.45, 0.05], "anod": [0.95, 0.45, 0.05], "ai": {}},
    "machine-030": {"display_name": "Quantum Pulse", "rim": [0.9, 0.9, 0.92], "roller": [0.1, 0.6, 0.6], "anod": [0.1, 0.6, 0.6], "ai": {}},
    "machine-031": {"display_name": "Rally Comet", "rim": [0.9, 0.9, 0.92], "roller": [0.1, 0.3, 0.9], "anod": [0.1, 0.3, 0.9], "ai": {}},
    "machine-032": {"display_name": "Obsidian King", "rim": [0.85, 0.68, 0.2], "roller": [0.03, 0.03, 0.035], "anod": [0.03, 0.03, 0.035], "ai": {}},
}


def new_machine_spec(mid, specs):
    """Shared chassis / parts spec for a new machine, derived from machine-013's."""
    n = NEW_MACHINES[mid]
    s = json.load(open(os.path.join(specs, "machine-013.json"), encoding="utf-8-sig"))
    num = mid.split("-")[1]
    s.update({"id": mid, "display_name": n["display_name"], "root_name": f"Machine_{num}", "concepts": f"assets/source/concepts/{mid}/hero.png",
              "rim_color": n["rim"], "roller_color": n["roller"], "anodized_color": n["anod"]})
    s["output"] = {"dir": f"public/models/machines/{mid}", "blend": f"assets/source/blender/{mid}.blend", "reviews": f"assets/reviews/{mid}"}
    s["ai_body"] = {**AI_DEFAULTS, **n["ai"]}
    return s


def convert(mid, skip_shape=False):
    concept = os.path.join(ROOT, "assets", "source", "concepts", mid)
    # a re-lit copy with fewer reflections (same design) is preferred when it exists
    front = next(p for p in (os.path.join(concept, "body-shell-diffuse.png"), os.path.join(concept, "body-shell.png")) if os.path.exists(p) or p.endswith("body-shell.png"))
    if not os.path.exists(front):
        raise SystemExit(f"{mid}: no body-shell.png yet")
    out = os.path.join(ROOT, "assets", "source", "raw-3d", mid, "hy3d")
    glb = os.path.join(out, "body.glb")
    if not (skip_shape and os.path.exists(glb)):
        run([PY_HY, os.path.join(ROOT, "scripts", "hy3d", "shape.py"), front, glb])
    images = [front] + [p for p in [os.path.join(concept, "body-shell-rear.png")] if os.path.exists(p)]
    run([PY_HY, os.path.join(ROOT, "scripts", "hy3d", "project_colors.py"), glb, os.path.join(out, "body_painted.ply"), *images])
    specs = os.path.join(ROOT, "assets", "source", "blender", "specs")
    base = os.path.join(specs, f"{mid}.json")
    if os.path.exists(base):
        spec = json.load(open(base, encoding="utf-8-sig"))
    else:
        spec = new_machine_spec(mid, specs)
    prev = {}
    ai_path = os.path.join(specs, f"{mid}-ai.json")
    if os.path.exists(ai_path):
        prev = json.load(open(ai_path, encoding="utf-8-sig")).get("ai_body", {})
    spec["ai_body"] = {**AI_DEFAULTS, **spec.get("ai_body", {}), **prev, "mesh": f"assets/source/raw-3d/{mid}/hy3d/body_painted.ply"}
    spec["output"]["blend"] = f"assets/source/blender/{mid}-ai.blend"
    json.dump(spec, open(ai_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    run([BLENDER, "--background", "--factory-startup", "--python", os.path.join(ROOT, "scripts", "blender", "build_machine_hq.py"), "--", os.path.relpath(ai_path, ROOT).replace("\\", "/"), "--render"])


def ultra(mid):
    """PC ultra model: finer shape (octree 512), dense body, 4K livery → machine-ultra.glb (run after the normal build)."""
    concept = os.path.join(ROOT, "assets", "source", "concepts", mid)
    front = next(p for p in (os.path.join(concept, "body-shell-diffuse.png"), os.path.join(concept, "body-shell.png")) if os.path.exists(p) or p.endswith("body-shell.png"))
    out = os.path.join(ROOT, "assets", "source", "raw-3d", mid, "hy3d-ultra")
    glb = os.path.join(out, "body.glb")
    if not os.path.exists(glb):
        run([PY_HY, os.path.join(ROOT, "scripts", "hy3d", "shape.py"), front, glb, "--octree", "512"])
    images = [front] + [p for p in [os.path.join(concept, "body-shell-rear.png")] if os.path.exists(p)]
    run([PY_HY, os.path.join(ROOT, "scripts", "hy3d", "project_colors.py"), glb, os.path.join(out, "body_painted.ply"), *images])
    specs = os.path.join(ROOT, "assets", "source", "blender", "specs")
    spec = json.load(open(os.path.join(specs, f"{mid}-ai.json"), encoding="utf-8-sig"))
    spec["ai_body"]["mesh"] = f"assets/source/raw-3d/{mid}/hy3d-ultra/body_painted.ply"
    up = os.path.join(specs, f"{mid}-ultra.json")
    json.dump(spec, open(up, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    run([BLENDER, "--background", "--factory-startup", "--python", os.path.join(ROOT, "scripts", "blender", "build_machine_hq.py"), "--", os.path.relpath(up, ROOT).replace("\\", "/"), "--ultra"])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    for mid in args:
        print(f"===== {mid}", flush=True)
        if "--ultra" in sys.argv:
            ultra(mid)
        else:
            convert(mid, skip_shape="--skip-shape" in sys.argv)


if __name__ == "__main__":
    main()
