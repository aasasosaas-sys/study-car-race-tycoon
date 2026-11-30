"""Image-to-3D prop (charger, pit equipment, trackside objects) → textured, decimated GLB.

Usage:
  blender --background --factory-startup --python scripts/blender/bake_prop.py -- <painted.ply> <out.glb> <size_m> [--tris 8000] [--tex 1024] [--axis height|max] [--rough 0.45] [--metal 0.2]

<painted.ply> comes from scripts/hy3d/project_colors.py (with its _proj.npz next to it).
The mesh is Hunyuan3D's +Y up / front toward +Z; the GLB keeps that (glTF +Y up), base on y = 0,
centred on x/z, scaled so its height (or largest extent) is <size_m>.
"""

import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(__file__))
import mlib as L  # noqa: E402
import ai_body as AI  # noqa: E402


def arg(name, default, cast=float):
    a = sys.argv
    return cast(a[a.index(name) + 1]) if name in a else default


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    ply, out, size = argv[0], argv[1], float(argv[2])
    tris = arg("--tris", 8000, int)
    tex_res = arg("--tex", 1024, int)
    axis = arg("--axis", "height", str)
    L.reset_scene()
    before = set(bpy.data.objects)
    bpy.ops.wm.ply_import(filepath=os.path.abspath(ply))
    src = [o for o in bpy.data.objects if o not in before][0]
    AI._attach_projection(src, os.path.splitext(os.path.abspath(ply))[0] + "_proj.npz")
    me = src.data
    n = len(me.vertices)
    co = np.empty(n * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    # file (x, y-up, z-front) → Blender (x, -z, y): Blender Z up; the glTF export maps it back to +Y up
    co = np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1)
    ext = co.max(0) - co.min(0)
    s = size / (ext[2] if axis == "height" else ext.max())
    co = (co - np.array([(co[:, 0].max() + co[:, 0].min()) / 2, (co[:, 1].max() + co[:, 1].min()) / 2, co[:, 2].min()])) * s
    me.vertices.foreach_set("co", co.ravel())
    me.update()
    src.matrix_world = Matrix.Identity(4)

    bake_mat = AI._bake_material(src, {"saturation": 1.1, "value": 0.97, "contrast": 0.08})
    dec = src.modifiers.new("dec", "DECIMATE")
    dec.ratio = min(1.0, tris / max(1, len(me.polygons)))
    dec.use_collapse_triangulate = True
    L.apply_modifiers(src)
    for u in [u for u in me.uv_layers if not u.name.startswith("src")]:
        me.uv_layers.remove(u)
    uv = me.uv_layers.new(name="UVMap")
    me.uv_layers.active = uv
    uv.active_render = True
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = src
    src.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(me)
    for f in bm.faces:
        f.select = True
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new(os.path.splitext(os.path.basename(out))[0], tex_res, tex_res, alpha=False)
    me.materials.clear()
    me.materials.append(bake_mat)
    nt = bake_mat.node_tree
    target = nt.nodes.new("ShaderNodeTexImage")
    target.image = img
    uvt = nt.nodes.new("ShaderNodeUVMap")
    uvt.uv_map = "UVMap"
    nt.links.new(uvt.outputs["UV"], target.inputs["Vector"])
    nt.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 8
    bpy.ops.object.bake(type="EMIT")
    img.pack()
    mat = bpy.data.materials.new("prop")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    t = mat.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = img
    mat.node_tree.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = arg("--rough", 0.45)
    bsdf.inputs["Metallic"].default_value = arg("--metal", 0.2)
    me.materials.clear()
    me.materials.append(mat)
    for u in [u for u in me.uv_layers if u.name.startswith("src")]:
        me.uv_layers.remove(u)
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    for name in [x.name for x in me.attributes if x.name.startswith("w") and x.name[1:].isdigit()]:
        me.attributes.remove(me.attributes[name])
    L.smooth_by_angle(src, 35)
    src.name = os.path.splitext(os.path.basename(out))[0]
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    src.select_set(True)
    kw = dict(filepath=os.path.abspath(out), export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
    try:
        bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    print(f"[prop] {out}: {len(me.polygons)} faces, {tex_res}px, size {np.ptp(co, 0).round(4)} m, {os.path.getsize(out)} bytes")


main()
