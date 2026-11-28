"""Render quick preview images of a GLB with Blender in background mode.

Usage:
  blender --background --factory-startup --python scripts/blender/render_preview.py -- <input.glb> <output_prefix>

Writes <output_prefix>_front34.png, <output_prefix>_side.png, <output_prefix>_top.png.
Uses the Workbench engine (texture colors, no GPU path tracing) so it is light on VRAM.
"""

import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
src, prefix = argv[0], argv[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise SystemExit("no mesh objects imported")

# bounding box of all meshes in world space
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
center = (lo + hi) / 2
radius = (hi - lo).length / 2

tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
print(f"[preview] objects={len(meshes)} tris={tris} size={tuple(round(v, 4) for v in (hi - lo))}")

scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "TEXTURE"
scene.display.shading.show_cavity = True
scene.render.resolution_x = 1024
scene.render.resolution_y = 768
scene.render.film_transparent = False
world = bpy.data.worlds.new("bg")
scene.world = world
world.color = (0.92, 0.92, 0.94)

cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 50
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam

views = {
    "front34": (math.radians(35), math.radians(25)),
    "side": (math.radians(90), math.radians(5)),
    "top": (math.radians(0), math.radians(85)),
}
dist = radius / math.tan(math.radians(18)) * 1.15
for name, (yaw, pitch) in views.items():
    d = Vector((math.cos(pitch) * math.sin(yaw), -math.cos(pitch) * math.cos(yaw), math.sin(pitch)))
    cam.location = center + d * dist
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = f"{prefix}_{name}.png"
    bpy.ops.render.render(write_still=True)
    print(f"[preview] wrote {scene.render.filepath}")
