"""Transparent 3/4 hero render (trimmed to the machine afterwards with Pillow, 12 px margin) of a machine for the home screen (composited over the garage photo).

blender --background --factory-startup --python scripts/blender/render_hero.py -- <machine.glb> <out.webp> [--size 1024x640]
"""
import math
import os
import sys

import bpy
from mathutils import Vector


def area(name, loc, target, energy, color=(1, 1, 1), size=0.4):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.color, ld.size = energy, color, size
    o = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    glb, out = os.path.abspath(argv[0]), os.path.abspath(argv[1])
    w, h = (int(x) for x in (argv[argv.index("--size") + 1] if "--size" in argv else "1024x640").split("x"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    lo = Vector((min(v[i] for o in objs for v in [o.matrix_world @ Vector(c) for c in o.bound_box]) for i in range(3)))
    hi = Vector((max(v[i] for o in objs for v in [o.matrix_world @ Vector(c) for c in o.bound_box]) for i in range(3)))
    c = (lo + hi) / 2
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "AgX" if "AgX" in [v.identifier for v in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.06, 0.08, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.15
    sc.world = world
    t = (c.x, c.y, lo.z + 0.012)
    area("key", (0.25, -0.25, 0.3), t, 12, (1, 0.98, 0.95), 0.35)
    area("fill", (-0.3, -0.2, 0.15), t, 5, (0.6, 0.75, 1.0), 0.5)
    area("rim", (-0.15, 0.35, 0.25), t, 10, (0.5, 0.7, 1.0), 0.3)
    area("top", (0, 0, 0.5), t, 6, (1, 1, 1), 0.8)
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 70
    cam_d.clip_start = 0.002
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    # front-left three-quarter, nose toward the lower right of the frame
    cam.location = (c.x + 0.24, c.y - 0.30, c.z + 0.15)
    cam.rotation_euler = (Vector(t) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.update()
    bpy.ops.view3d.camera_to_view_selected() if False else None
    # fit: frame the bounding box with a margin
    span = max(hi.x - lo.x, hi.y - lo.y) * 1.25
    cam_d.sensor_fit = "HORIZONTAL"
    dist = (cam.location - Vector(t)).length
    cam_d.lens = cam_d.sensor_width * dist / (span * 1.15)
    sc.render.image_settings.file_format = "WEBP"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.quality = 88
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print("[hero]", out)


main()
