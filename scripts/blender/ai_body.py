"""Body shell from an image-to-3D mesh (Hunyuan3D-2mini) painted from its concept image.

spec["ai_body"] = {
  "mesh": "assets/source/raw-3d/<id>/hy3d/body_painted.ply",   # vertex colours from scripts/hy3d/project_colors.py
  "length": 0.150,           # body length [m]
  "half_width": 0.0375,      # body half width [m] (y is scaled separately so the tyres sit in the arches)
  "arch_top": 0.0295,        # height of the arch peaks above the ground [m] (tyre top = 0.026)
  "tris": [60000, 14000, 4000],
  "texture": [2048, 1024, 512],
  "roughness": 0.32, "clearcoat": 1.0
}
Pipeline: import → orient (+X nose, +Z up; the end with the wing is the rear) → find the two wheel arches
from the side profile and map them onto the axles → scale/lift → cut tyre clearance → decimate →
Smart UV → bake the vertex colours of the dense mesh into a texture (Cycles, selected-to-active).
"""

import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

import mlib as L

_SOURCE = {}


def _import_source(spec, std):
    """Dense, oriented, scaled source mesh with vertex colours (cached per run)."""
    if "src" in _SOURCE:
        return _SOURCE["src"]
    a = spec["ai_body"]
    path = os.path.join(L.ROOT, a["mesh"])
    before = set(bpy.data.objects)
    bpy.ops.wm.ply_import(filepath=path)
    src = [o for o in bpy.data.objects if o not in before][0]
    src.name = "AI_Body_Source"
    me = src.data
    n = len(me.vertices)
    co = np.empty(n * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    _attach_projection(src, os.path.splitext(path)[0] + "_proj.npz")
    # Hunyuan3D outputs are +Y up (glTF convention; the PLY importer keeps the file's axes).
    ui = {"x": 0, "y": 1, "z": 2}[a.get("up_axis", "y")]
    ext = co.max(0) - co.min(0)
    others = [i for i in range(3) if i != ui]
    li = max(others, key=lambda i: ext[i])
    wi = [i for i in others if i != li][0]
    c = (co.max(0) + co.min(0)) / 2
    p = co - c
    x, y, z = p[:, li].copy(), p[:, wi].copy(), p[:, ui].copy()
    # rear = the end whose top is highest (the wing)
    front_top = z[x > 0.6 * x.max()].max()
    rear_top = z[x < 0.6 * x.min()].max()
    if front_top > rear_top:
        x = -x
        y = -y  # a half turn about the up axis, not a mirror
    # handedness: the new (x, y, z) must be a rotation of the file axes
    basis = np.zeros((3, 3))
    basis[0, li] = 1
    basis[1, wi] = 1
    basis[2, ui] = 1
    if np.linalg.det(basis) < 0:
        y = -y
    # scale: length, width separately
    sx = a["length"] / (x.max() - x.min())
    x = x * sx
    y = y * (a["half_width"] / np.abs(y).max())
    z = z * sx
    # wheel arches: along the side skirts, the body bottom rises at the arches
    # only the lower half of the side skirts (the wing's end plates are also far out to the side)
    side = (np.abs(y) > 0.7 * np.abs(y).max()) & (z < z.min() + 0.5 * (z.max() - z.min()))
    bins = np.linspace(x.min(), x.max(), 121)
    bottom = np.full(120, np.nan)
    for i in range(120):
        sel = side & (x >= bins[i]) & (x < bins[i + 1])
        if sel.any():
            bottom[i] = z[sel].min()
    mid = (bins[:-1] + bins[1:]) / 2
    prof = np.nan_to_num(bottom, nan=np.nanmin(bottom))
    k = np.ones(5) / 5
    prof = np.convolve(prof, k, mode="same")
    span = x.max() - x.min()
    front = (mid > x.min() + 0.55 * span) & (mid < x.max() - 0.06 * span)
    rear = (mid < x.min() + 0.45 * span) & (mid > x.min() + 0.06 * span)
    xf = mid[front][np.argmax(prof[front])]
    xr = mid[rear][np.argmax(prof[rear])]
    ax = std["axles"]
    # map arch centres onto the axles (x only), keep the length within the standard
    s2 = (ax["front_x"] - ax["rear_x"]) / (xf - xr)
    s2 = float(np.clip(s2, 0.85, 1.15))
    s2 = min(s2, a.get("max_length", 0.150) / (x.max() - x.min()))
    s2 = max(s2, a.get("min_length", 0.140) / (x.max() - x.min()))
    x = (x - (xf + xr) / 2) * s2 + (ax["front_x"] + ax["rear_x"]) / 2
    arch_peak = (prof[front].max() + prof[rear].max()) / 2
    z = z - arch_peak + a.get("arch_top", 0.0275)
    # skirts down to the chassis sides: the lowest band of the shell is stretched down so no gap shows
    # between the body and the chassis (the arches are recut for the tyres afterwards)
    zb = a.get("skirt_bottom", 0.0075)
    zbot = z.min()
    band = a.get("skirt_band", 0.008)
    if zbot > zb:
        low = z < zbot + band
        z = np.where(low, zb + (z - zbot) * ((zbot + band - zb) / band), z)
    # stay inside the standard's box: height (squash only what is above the arches) and length
    top = a.get("max_top", 0.062)
    at = a.get("arch_top", 0.0275)
    if z.max() > top:
        k = (top - at) / (z.max() - at)
        z = np.where(z > at, at + (z - at) * k, z)
    half_len = std["limits"]["length"] / 2 - 0.0005
    over = max(x.max(), -x.min())
    if over > half_len:
        x = x * (half_len / over)
    co2 = np.stack([x, y, z], 1)
    me.vertices.foreach_set("co", co2.ravel())
    me.update()
    src.matrix_world = Matrix.Identity(4)
    print(f"[ai_body] arches at x={xf:.4f}/{xr:.4f} → axles (x-scale {s2:.3f}); size {np.ptp(co2, 0) * 1000}")
    # tyre clearance: cut cylinders around each wheel (exact boolean on the watertight mesh)
    dec = src.modifiers.new("pre", "DECIMATE")
    dec.ratio = min(1.0, a.get("source_tris", 160000) / max(1, len(me.polygons)))
    L.apply_modifiers(src)
    tr = std["tire"]["diameter"] / 2 + 0.0022
    for xx in (ax["front_x"], ax["rear_x"]):
        for s in (1, -1):
            cyl = L.cylinder("clear", (xx, s * (std["track"] / 2), ax["height_z"]), tr, std["tire"]["width"] + 0.006, None, axis="Y", verts=48)
            L.boolean(src, cyl)
    src.hide_render = True
    src.hide_viewport = True
    _SOURCE["src"] = src
    return src


def _attach_projection(src, npz_path):
    """UV maps 'src0..' (where each vertex appears in each source image, mirrored sources included) and
    float point attributes 'w0..' (1 for the source chosen for that vertex). Vertex order matches the PLY."""
    if not os.path.exists(npz_path):
        return
    d = np.load(npz_path)
    me = src.data
    n = len(me.vertices)
    uvs, ws, images = d["uv"], d["w"], [str(s) for s in d["images"]]
    assert uvs.shape[1] == n, f"projection data has {uvs.shape[1]} vertices, mesh {n}"
    li = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", li)
    for k in range(len(images)):
        uv = me.uv_layers.new(name=f"src{k}")
        uv.data.foreach_set("uv", uvs[k][li].ravel())
        w = me.attributes.new(f"w{k}", "FLOAT", "POINT")
        w.data.foreach_set("value", ws[k].astype(np.float32))
    _SOURCE["images"] = images


def _bake_material(src, a):
    """Emission = the chosen source image through its projection UVs, else the filled vertex colour."""
    m = bpy.data.materials.new("ai_bake_src")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    fill = nt.nodes.new("ShaderNodeVertexColor")
    names = [c.name for c in src.data.color_attributes]
    fill.layer_name = names[0] if names else ""
    col = fill.outputs["Color"]
    for k, path in enumerate(_SOURCE.get("images", [])):
        img = bpy.data.images.load(path, check_existing=True)
        uvn = nt.nodes.new("ShaderNodeUVMap")
        uvn.uv_map = f"src{k}"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.interpolation = "Cubic"
        tex.extension = "EXTEND"
        nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
        w = nt.nodes.new("ShaderNodeAttribute")
        w.attribute_name = f"w{k}"
        # keep source boundaries narrow
        ramp = nt.nodes.new("ShaderNodeMapRange")
        ramp.inputs["From Min"].default_value = 0.35
        ramp.inputs["From Max"].default_value = 0.65
        nt.links.new(w.outputs["Fac"], ramp.inputs["Value"])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        nt.links.new(ramp.outputs["Result"], mix.inputs["Factor"])
        nt.links.new(col, mix.inputs["A"])
        nt.links.new(tex.outputs["Color"], mix.inputs["B"])
        col = mix.outputs["Result"]
    # the concept images carry studio highlights: restore some saturation and contrast
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = a.get("saturation", 1.2)
    hsv.inputs["Value"].default_value = a.get("value", 1.0)
    nt.links.new(col, hsv.inputs["Color"])
    bc = nt.nodes.new("ShaderNodeBrightContrast")
    bc.inputs["Contrast"].default_value = a.get("contrast", 0.12)
    nt.links.new(hsv.outputs["Color"], bc.inputs["Color"])
    nt.links.new(bc.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m


def build_ai_body(spec, std, M, lod=0):
    a = spec["ai_body"]
    src = _import_source(spec, std)
    bake_mat = _bake_material(src, a)
    body = src.copy()
    body.data = src.data.copy()
    body.name = "Body"
    if body.name not in bpy.context.collection.objects:
        bpy.context.collection.objects.link(body)
    body.hide_render = False
    body.hide_viewport = False
    body.modifiers.clear()
    target = a.get("ultra_tris", 400000) if lod == "ultra" else a["tris"][lod]
    dec = body.modifiers.new("dec", "DECIMATE")
    dec.ratio = min(1.0, target / max(1, len(body.data.polygons)))
    dec.use_collapse_triangulate = True
    L.apply_modifiers(body)
    # bake UVs (new map, active for baking and export)
    me = body.data
    # stray layers (e.g. the clearance cylinders bring a "UVMap") would take the name and the export slot
    for u in [u for u in me.uv_layers if not u.name.startswith("src")]:
        me.uv_layers.remove(u)
    bake_uv = me.uv_layers.new(name="UVMap")
    me.uv_layers.active = bake_uv
    bake_uv.active_render = True
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(me)
    for f in bm.faces:
        f.select = True
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    res = a.get("ultra_texture", 4096) if lod == "ultra" else a["texture"][lod]
    img = bpy.data.images.new(f"{spec['id']}_livery_lod{lod}", res, res, alpha=False)
    # bake: the body's own projection UVs read the concept image; result goes to the UVMap texture
    me.materials.clear()
    me.materials.append(bake_mat)
    target_node = bake_mat.node_tree.nodes.new("ShaderNodeTexImage")
    target_node.image = img
    uvt = bake_mat.node_tree.nodes.new("ShaderNodeUVMap")
    uvt.uv_map = "UVMap"
    bake_mat.node_tree.links.new(uvt.outputs["UV"], target_node.inputs["Vector"])
    bake_mat.node_tree.nodes.active = target_node
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    try:
        scene.cycles.device = "GPU"
    except Exception:
        pass
    bake = scene.render.bake
    bake.use_selected_to_active = False
    bake.margin = 8
    bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="EMIT")
    scene.render.engine = prev_engine
    img.pack()
    bake_mat.node_tree.nodes.remove(target_node)
    bake_mat.node_tree.nodes.remove(uvt)
    # final material and clean-up of the helper layers
    mat = bpy.data.materials.new("body_livery")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = a.get("roughness", 0.32)
    bsdf.inputs["Metallic"].default_value = a.get("metallic", 0.1)
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = a.get("clearcoat", 1.0)
        bsdf.inputs["Coat Roughness"].default_value = 0.06
    me.materials.clear()
    me.materials.append(mat)
    for uvl in [u for u in me.uv_layers if u.name.startswith("src")]:
        me.uv_layers.remove(uvl)
    for attr in list(me.color_attributes):
        me.color_attributes.remove(attr)
    for name in [x.name for x in me.attributes if x.name.startswith("w") and x.name[1:].isdigit()]:
        me.attributes.remove(me.attributes[name])
    L.smooth_by_angle(body, 35)
    print(f"[ai_body] LOD{lod}: {len(body.data.polygons)} faces, texture {res}px")
    return body, None
