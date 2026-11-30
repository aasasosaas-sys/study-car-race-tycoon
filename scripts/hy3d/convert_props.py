"""Image-to-3D props: concept image → Hunyuan3D-2mini shape → colours projected → textured GLB.

Usage (repo root): py -3.10 scripts/hy3d/convert_props.py [id ...]   (no ids = all in PROPS)
Images: assets/source/concepts/props/<id>.png → public/models/props/<id>.glb
"""

import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PY_HY = os.path.join(ROOT, "tools", ".venv-sf3d", "Scripts", "python.exe")
BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"

# id: (size [m], measured along "height" or "max", triangles, texture px, roughness, metallic)
PROPS = {
    "charger-basic": (0.055, "max", 4000, 512, 0.5, 0.1),
    "charger-auto": (0.08, "max", 7000, 1024, 0.4, 0.4),
    "charger-rapid": (0.09, "max", 7000, 1024, 0.35, 0.5),
    "charger-dual": (0.10, "max", 7000, 1024, 0.4, 0.3),
    "charger-dual-rapid": (0.10, "max", 7000, 1024, 0.35, 0.5),
    "station-twin": (0.42, "max", 10000, 1024, 0.35, 0.5),
    "start-gate": (0.36, "height", 9000, 1024, 0.35, 0.5),
    "lap-tower": (0.45, "height", 6000, 1024, 0.4, 0.4),
    "tool-cart": (0.22, "height", 8000, 1024, 0.45, 0.4),
    "motor": (0.03, "max", 5000, 512, 0.3, 0.7),
}


def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    out = "\n".join(l for l in (r.stdout + r.stderr).splitlines() if l.startswith(("[prop]", "{", "Traceback", "  File")) or "IoU" in l or "Error" in l)
    print(out[-2000:], flush=True)
    if r.returncode != 0:
        raise SystemExit("failed")


def main():
    bake_only = "--bake-only" in sys.argv
    ids = [a for a in sys.argv[1:] if not a.startswith("--")] or list(PROPS)
    for pid in ids:
        img = os.path.join(ROOT, "assets", "source", "concepts", "props", f"{pid}.png")
        if not os.path.exists(img):
            print(f"skip {pid}: no image yet", flush=True)
            continue
        size, axis, tris, tex, rough, metal = PROPS[pid]
        out = os.path.join(ROOT, "assets", "source", "raw-3d", "props", pid)
        print(f"===== {pid}", flush=True)
        if not bake_only:
            run([PY_HY, os.path.join(ROOT, "scripts", "hy3d", "shape.py"), img, os.path.join(out, "body.glb")])
        if not bake_only or not os.path.exists(os.path.join(out, "body_painted.ply")):
            run([PY_HY, os.path.join(ROOT, "scripts", "hy3d", "project_colors.py"), os.path.join(out, "body.glb"), os.path.join(out, "body_painted.ply"), img])
        run([BLENDER, "--background", "--factory-startup", "--python", os.path.join(ROOT, "scripts", "blender", "bake_prop.py"), "--",
             os.path.join(out, "body_painted.ply"), os.path.join(ROOT, "public", "models", "props", f"{pid}.glb"), str(size),
             "--axis", axis, "--tris", str(tris), "--tex", str(tex), "--rough", str(rough), "--metal", str(metal)])


if __name__ == "__main__":
    main()
