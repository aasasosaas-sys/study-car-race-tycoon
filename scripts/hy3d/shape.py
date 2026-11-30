"""Image → 3D body shape with Tencent Hunyuan3D-2mini (shape only; runs locally on an 8 GB GPU).

Usage (from the repo root):
  tools/.venv-sf3d/Scripts/python.exe scripts/hy3d/shape.py <image.png> <out.glb> [--seed 0] [--steps 50] [--octree 384]

The white studio background is removed by flood-filling from the borders (no extra model download).
Hunyuan3D 2.0 is licensed under the Tencent Hunyuan 3D 2.0 Community License (tools/Hunyuan3D-2/LICENSE);
outputs are not model derivatives. Not available in the EU, UK and South Korea.
"""

import argparse
import json
import os
import sys
import time

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "Hunyuan3D-2"))


def remove_white_bg(img: Image.Image, tol: int = 18) -> Image.Image:
    """Alpha = everything not connected to the border through near-white pixels."""
    rgb = np.asarray(img.convert("RGB")).astype(np.int16)
    h, w, _ = rgb.shape
    white = (rgb.min(axis=2) > 255 - tol) & (np.ptp(rgb, axis=2) < tol)
    bg = np.zeros((h, w), bool)
    stack = [(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)] + [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)]
    while stack:
        y, x = stack.pop()
        if y < 0 or y >= h or x < 0 or x >= w or bg[y, x] or not white[y, x]:
            continue
        bg[y, x] = True
        stack.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = img.convert("RGBA")
    out.putalpha(alpha)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("out")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--steps", type=int, default=50)
    ap.add_argument("--octree", type=int, default=384)
    a = ap.parse_args()

    import torch
    from hy3dgen.shapegen import DegenerateFaceRemover, FloaterRemover, Hunyuan3DDiTFlowMatchingPipeline

    img = Image.open(a.image)
    # images with a real alpha channel are used as they are; opaque ones (also RGBA files) get the white removed
    has_alpha = img.mode == "RGBA" and np.asarray(img.getchannel("A")).min() < 250
    rgba = img if has_alpha else remove_white_bg(img)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    rgba.save(os.path.splitext(a.out)[0] + "_input.png")

    t0 = time.time()
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained("tencent/Hunyuan3D-2mini", subfolder="hunyuan3d-dit-v2-mini", use_safetensors=True)
    torch.cuda.reset_peak_memory_stats()
    t1 = time.time()
    mesh = pipe(image=rgba, num_inference_steps=a.steps, octree_resolution=a.octree, num_chunks=20000, generator=torch.manual_seed(a.seed), output_type="trimesh")[0]
    mesh = FloaterRemover()(mesh)
    mesh = DegenerateFaceRemover()(mesh)
    t2 = time.time()
    mesh.export(a.out)
    info = {
        "tool": "Tencent Hunyuan3D-2mini (hunyuan3d-dit-v2-mini, shape only)",
        "license": "Tencent Hunyuan 3D 2.0 Community License (territory excludes EU/UK/South Korea); outputs are not model derivatives",
        "input": os.path.relpath(a.image, ROOT).replace("\\", "/"),
        "seed": a.seed,
        "steps": a.steps,
        "octree_resolution": a.octree,
        "load_s": round(t1 - t0, 1),
        "infer_s": round(t2 - t1, 1),
        "peak_vram_gb": round(torch.cuda.max_memory_allocated() / 1e9, 2),
        "vertices": int(len(mesh.vertices)),
        "faces": int(len(mesh.faces)),
        "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    json.dump(info, open(os.path.splitext(a.out)[0] + ".json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
