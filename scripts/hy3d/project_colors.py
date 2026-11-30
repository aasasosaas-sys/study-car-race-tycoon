"""Paint a generated body mesh with the colours of one or more concept images of the same design.

For each image:
 1. find its camera: the projected mesh silhouette must match the image's alpha mask
    (grid search over azimuth / elevation, then Nelder-Mead over all camera parameters)
 2. per vertex: visible (z-buffer) and how squarely it faces that camera
Sources = every image directly + every image mirrored (the car is left/right symmetric). Each vertex takes
the source that sees it most squarely. Whatever no source sees (underside, insides) takes the nearest colour.

Usage: python scripts/hy3d/project_colors.py <body.glb> <out.ply> <image1.png> [image2.png ...]
Writes <out>.json (cameras, coverage) and <out>_proj.npz (per-vertex image coordinates + chosen source)
for the sharp texture bake in Blender (scripts/blender/ai_body.py).
"""

import json
import os
import sys

import numpy as np
import trimesh
from PIL import Image
from scipy.optimize import minimize
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(__file__))
from shape import remove_white_bg  # noqa: E402

W_FIT = 256  # silhouette fitting resolution
MIRROR_PENALTY = 0.85  # prefer a direct view over a mirrored one


def rot(az, el, roll):
    ca, sa = np.cos(az), np.sin(az)
    ce, se = np.cos(el), np.sin(el)
    cr, sr = np.cos(roll), np.sin(roll)
    ry = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])
    rx = np.array([[1, 0, 0], [0, ce, -se], [0, se, ce]])
    rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return rz @ rx @ ry


def project(v, p, w, h):
    """p = az, el, roll, dist, focal (× width), cx, cy (fractions). Returns pixel x, y and depth."""
    az, el, roll, dist, f, cx, cy = p
    c = v @ rot(az, el, roll).T
    z = np.maximum(dist - c[:, 2], 1e-3)
    return cx * w + f * w * c[:, 0] / z, cy * h - f * w * c[:, 1] / z, z


def silhouette(v, p, w, h):
    x, y, _ = project(v, p, w, h)
    m = np.zeros((h, w), bool)
    ok = (x >= 0) & (x < w) & (y >= 0) & (y < h)
    m[y[ok].astype(int), x[ok].astype(int)] = True
    for _ in range(2):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    return m


def iou(a, b):
    return (a & b).sum() / max(1, (a | b).sum())


def suppress_highlights(img):
    """Studio reflections on coloured paint would be baked in as white blotches. Where a pixel is bright and
    grey but its neighbourhood is clearly coloured, take the neighbourhood's colour (white paint stays white)."""
    from scipy.ndimage import median_filter

    a = np.asarray(img).astype(np.float32) / 255
    rgb = a[..., :3]
    mx, mn = rgb.max(2), rgb.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    med = np.stack([median_filter(rgb[..., c], size=17) for c in range(3)], 2)
    mmx, mmn = med.max(2), med.min(2)
    msat = (mmx - mmn) / np.maximum(mmx, 1e-4)
    hl = (mx > 0.72) & (sat < 0.3) & (msat > 0.35)
    out = rgb.copy()
    out[hl] = med[hl]
    res = np.concatenate([out, a[..., 3:]], 2)
    return Image.fromarray((res * 255).astype(np.uint8), "RGBA"), float(hl.mean())


def load_rgba(path):
    img = Image.open(path)
    if not (img.mode == "RGBA" and np.asarray(img.getchannel("A")).min() < 250):
        img = remove_white_bg(img)
    img, share = suppress_highlights(img.convert("RGBA"))
    clean = os.path.splitext(path)[0] + "_clean.png"
    img.save(clean)  # the bake reads this cleaned copy
    print(f"{os.path.basename(path)}: highlights replaced on {share * 100:.1f}% of pixels", flush=True)
    return img, clean


def fit_camera(v, img):
    W, H = img.size
    h_fit = int(round(H * W_FIT / W))
    mask = np.asarray(img.getchannel("A").resize((W_FIT, h_fit))) > 128
    sub = v[np.random.default_rng(0).choice(len(v), min(40000, len(v)), replace=False)]
    ys, xs = np.nonzero(mask)
    best = (-1, None)
    for az in np.radians(np.arange(0, 360, 10)):
        for el in np.radians(np.arange(0, 76, 7.5)):
            p = np.array([az, el, 0.0, 4.0, 1.6, 0.5, 0.5])
            x, _, _ = project(sub, p, W_FIT, h_fit)
            p[4] *= (xs.max() - xs.min()) / max(1e-6, x.max() - x.min())
            x, y, _ = project(sub, p, W_FIT, h_fit)
            p[5] += (xs.mean() - x.mean()) / W_FIT
            p[6] += (ys.mean() - y.mean()) / h_fit
            sc = iou(silhouette(sub, p, W_FIT, h_fit), mask)
            if sc > best[0]:
                best = (sc, p)

    def loss(q):
        return -iou(silhouette(sub, q, W_FIT, h_fit), mask)

    p = best[1]
    for scale in (np.array([0.08, 0.06, 0.04, 0.5, 0.1, 0.02, 0.02]), np.array([0.02, 0.02, 0.01, 0.2, 0.03, 0.005, 0.005])):
        r = minimize(loss, p, method="Nelder-Mead", options={"initial_simplex": np.vstack([p] + [p + np.eye(7)[i] * scale[i] for i in range(7)]), "maxiter": 1500, "xatol": 1e-4, "fatol": 1e-5})
        p = r.x
    return p, -loss(p)


def view_scores(v, normals, p, img):
    """Per vertex: pixel coords and a score (facing cosine if visible, else 0)."""
    W, H = img.size
    rgba = np.asarray(img).astype(np.float32) / 255
    x, y, z = project(v, p, W, H)
    xi, yi = np.round(x).astype(int), np.round(y).astype(int)
    inside = (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
    zbuf = np.full((H, W), np.inf)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            xx, yy = np.clip(xi + dx, 0, W - 1), np.clip(yi + dy, 0, H - 1)
            np.minimum.at(zbuf, (yy[inside], xx[inside]), z[inside])
    facing = (normals @ rot(*p[:3]).T)[:, 2]
    ok = inside.copy()
    ok[inside] &= z[inside] <= zbuf[yi[inside], xi[inside]] + 0.012
    ok[inside] &= rgba[yi[inside], xi[inside], 3] > 0.9
    score = np.where(ok & (facing > 0.15), facing, 0.0)
    col = np.zeros((len(v), 3), np.float32)
    col[ok] = rgba[yi[ok], xi[ok], :3]
    return x / W, 1 - y / H, score, col


def main():
    mesh_path, out_path, *img_paths = sys.argv[1:]
    mesh = trimesh.load(mesh_path, force="mesh")
    v = np.asarray(mesh.vertices, float)
    normals = np.asarray(mesh.vertex_normals, float)
    cx = (v[:, 0].min() + v[:, 0].max()) / 2
    mir = v.copy()
    mir[:, 0] = 2 * cx - mir[:, 0]
    mir_n = normals * np.array([-1, 1, 1])
    tree = cKDTree(v)
    dm, jm = tree.query(mir)
    mirror_ok = dm < 0.01

    sources = []  # (image path, u, v, score, colour)
    cams = []
    for path in img_paths:
        img, clean = load_rgba(path)
        p, fit = fit_camera(v, img)
        cams.append({"image": os.path.relpath(path).replace("\\", "/"), "azimuth_deg": float(np.degrees(p[0])), "elevation_deg": float(np.degrees(p[1])), "roll_deg": float(np.degrees(p[2])), "dist": float(p[3]), "focal_w": float(p[4]), "cx": float(p[5]), "cy": float(p[6]), "silhouette_iou": float(fit)})
        print(f"{path}: IoU {fit:.3f} az/el {np.degrees(p[0]):.1f}/{np.degrees(p[1]):.1f}", flush=True)
        if sources and fit < 0.75:
            # an extra view whose body differs too much from the mesh would paint colours in the wrong places
            print(f"  skipped (silhouette match below 0.75)", flush=True)
            cams[-1]["skipped"] = True
            continue
        u, w_, s, c = view_scores(v, normals, p, img)
        sources.append((os.path.abspath(clean), u, w_, s, c))
        # mirrored: the mirror image of each vertex, as seen by this camera (usable where that point is visible)
        um, wm, sm, cm = view_scores(mir, mir_n, p, img)
        sources.append((os.path.abspath(clean), um, wm, np.where(mirror_ok, sm * MIRROR_PENALTY, 0.0), cm))

    scores = np.stack([s[3] for s in sources], 1)
    best = scores.argmax(1)
    seen = scores.max(1) > 0
    col = np.zeros((len(v), 3), np.float32)
    for k, s in enumerate(sources):
        sel = seen & (best == k)
        col[sel] = s[4][sel]
    _, kk = cKDTree(v[seen]).query(v[~seen])
    col[~seen] = col[seen][kk]

    mesh.visual = trimesh.visual.ColorVisuals(mesh, vertex_colors=np.concatenate([(col * 255).astype(np.uint8), np.full((len(v), 1), 255, np.uint8)], 1))
    mesh.export(out_path)
    weights = np.zeros_like(scores, dtype=np.float32)
    weights[np.arange(len(v)), best] = seen
    np.savez_compressed(
        os.path.splitext(out_path)[0] + "_proj.npz",
        uv=np.stack([np.stack([s[1], s[2]], 1) for s in sources]).astype(np.float32),  # (S, N, 2)
        w=weights.T,  # (S, N)
        images=np.array([s[0] for s in sources]),
    )
    info = {"cameras": cams, "source_share": [float(((best == k) & seen).mean()) for k in range(len(sources))], "unseen_share": float((~seen).mean())}
    json.dump(info, open(os.path.splitext(out_path)[0] + ".json", "w"), indent=2)
    print(json.dumps(info))


if __name__ == "__main__":
    main()
