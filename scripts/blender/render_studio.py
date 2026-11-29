"""Garage-style review renders for chapter 37 STEP 14 (EEVEE, light on VRAM).

Builds a dark studio: curved backdrop, polished dark floor, metal display plinth,
large soft boxes + key/fill/rim lights. Writes assets/reviews/<machine>/after-*.png and
public/.../thumbnail.webp.
"""

import math
import os

import bpy
from mathutils import Vector

import mlib as L


def _area(name, loc, target, energy, color, size, shape="RECTANGLE", size_y=None):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.color = energy, color
    ld.shape = shape
    ld.size = size
    if size_y:
        ld.size_y = size_y
    o = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def build_studio(garage=False):
    floor_m = L.pbr("studio_floor", (0.018, 0.019, 0.022), metallic=0.2, roughness=0.28, coat=0.6)
    back_m = L.pbr("studio_backdrop", (0.016, 0.017, 0.021), roughness=0.75)
    plinth_m = L.pbr("plinth_metal", (0.10, 0.105, 0.115), metallic=1.0, roughness=0.42)
    ring_m = L.pbr("plinth_led", (0.3, 0.6, 1.0), emission=(0.25, 0.55, 1.0), emission_strength=6.0)
    objs = []
    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, -0.006))
    objs.append(bpy.context.active_object)
    L.set_material(objs[-1], floor_m)
    # curved backdrop (cyclorama)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.9, depth=1.2, location=(0, 0, 0.5))
    cyc = bpy.context.active_object
    L.set_material(cyc, back_m)
    for p in cyc.data.polygons:
        p.use_smooth = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.flip_normals()
    bpy.ops.object.mode_set(mode="OBJECT")
    objs.append(cyc)
    # display plinth with subtle LED ring
    pl = L.lathe("plinth", [(0.0, -0.006), (0.135, -0.006), (0.138, -0.0045), (0.138, -0.001), (0.134, 0.0), (0.0, 0.0)], segments=128, mat=plinth_m)
    led = L.lathe("plinth_led", [(0.1385, -0.0042), (0.1392, -0.0042), (0.1392, -0.0030), (0.1385, -0.0030)], segments=128, mat=ring_m)
    objs += [pl, led]
    if garage:
        shelf_m = L.pbr("shelf", (0.05, 0.052, 0.058), metallic=0.8, roughness=0.4)
        tool_m = L.pbr("tools", (0.5, 0.52, 0.55), metallic=1.0, roughness=0.3)
        for i, x in enumerate((-0.35, -0.12, 0.12, 0.35)):
            for z in (0.12, 0.24, 0.36):
                objs.append(L.box("shelf", (x, 0.55, z), (0.2, 0.08, 0.006), shelf_m))
            for k in range(5):
                objs.append(L.box("tool", (x - 0.08 + k * 0.04, 0.54, 0.25 + 0.01 * (k % 2)), (0.008, 0.008, 0.02 + 0.01 * (k % 3)), tool_m))
        strip = L.pbr("garage_led", (0.4, 0.7, 1.0), emission=(0.3, 0.6, 1.0), emission_strength=10.0)
        objs.append(L.box("led_strip", (0, 0.6, 0.46), (1.0, 0.004, 0.004), strip))
    scene = bpy.context.scene
    _area("softbox_top", (0.0, 0.0, 0.45), (0, 0, 0), 8.0, (1.0, 1.0, 1.0), 0.6, size_y=0.35)
    _area("key", (0.35, -0.32, 0.30), (0, 0, 0.015), 9.0, (1.0, 0.98, 0.95), 0.30)
    _area("fill", (-0.10, -0.45, 0.10), (0, 0, 0.015), 3.0, (0.85, 0.9, 1.0), 0.45)
    _area("rim_blue", (-0.40, 0.30, 0.18), (0, 0, 0.02), 10.0, (0.35, 0.55, 1.0), 0.25)
    _area("rim_white", (0.30, 0.40, 0.15), (0, 0, 0.02), 5.0, (1.0, 1.0, 1.0), 0.25)
    world = bpy.data.worlds.new("studio_world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.035, 0.038, 0.048, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            pass
    ee = scene.eevee
    for attr, val in (("taa_render_samples", 64), ("use_raytracing", True), ("use_shadows", True), ("use_gtao", True)):
        if hasattr(ee, attr):
            try:
                setattr(ee, attr, val)
            except Exception:
                pass
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.view_settings.exposure = 0.0
    return objs


def render_reviews(spec, root, objs, M):
    scene = bpy.context.scene
    review_dir = os.path.join(L.ROOT, spec["output"]["reviews"])
    os.makedirs(review_dir, exist_ok=True)
    studio = build_studio(garage=False)
    cam_d = bpy.data.cameras.new("review_cam")
    cam_d.clip_start = 0.002
    cam_d.clip_end = 20.0
    cam = bpy.data.objects.new("review_cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000

    def shot(name, loc, target=(0, 0, 0.016), lens=60):
        cam_d.lens = lens
        cam.location = loc
        cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(review_dir, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print(f"[render] {scene.render.filepath}", flush=True)

    shot("after-front-quarter", (0.235, -0.19, 0.12))
    shot("after-rear-quarter", (-0.24, -0.18, 0.115))
    shot("after-side", (0.0, -0.36, 0.022), lens=55)
    shot("after-top", (0.0, -0.0005, 0.42), target=(0, 0, 0), lens=50)
    bpy.context.view_layer.update()
    wfl = objs["Wheel_FL"].matrix_world.translation.copy()
    shot("after-wheel-closeup", (wfl.x + 0.03, wfl.y + 0.06, wfl.z + 0.012), target=tuple(wfl), lens=60)
    rfl = objs["Roller_FL"].matrix_world.translation.copy()
    shot("after-roller-closeup", (rfl.x + 0.04, rfl.y + 0.035, rfl.z + 0.03), target=(rfl.x, rfl.y, rfl.z + 0.008), lens=60)
    # bottom view: hide studio floor/plinth
    for o in studio:
        o.hide_render = True
    shot("after-bottom", (0.0, -0.0005, -0.40), target=(0, 0, 0), lens=50)
    for o in studio:
        o.hide_render = False
    # garage hero: replace the studio set (avoid doubled lights)
    for o in list(bpy.data.objects):
        if o.type == "LIGHT" or o in studio:
            bpy.data.objects.remove(o, do_unlink=True)
    build_studio(garage=True)
    shot("after-garage", (0.30, -0.26, 0.15), lens=45)
    # thumbnail
    scene.render.resolution_x, scene.render.resolution_y = 640, 400
    scene.render.image_settings.file_format = "WEBP"
    cam_d.lens = 60
    cam.location = (0.235, -0.19, 0.12)
    cam.rotation_euler = (Vector((0, 0, 0.016)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(L.ROOT, spec["output"]["dir"], "thumbnail.webp")
    bpy.ops.render.render(write_still=True)
    scene.render.image_settings.file_format = "PNG"
