"""Shared helpers for the city models: materials, bevelled primitives, GLB export, preview renders.

Every model script ends with export(NAME) and preview(NAME, ...). Run from the repo root:
  blender -b --python-exit-code 1 --python city/models/NAME.py
Units are metres, Blender Z is up; the glTF export converts to +Y up with the model front towards -Z.
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, os.pardir, 'public', 'models')
PREVIEW_DIR = os.path.join(HERE, 'preview')


def new_scene():
    """An empty metric scene, ready for one model."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    return scene


def color(hex_str):
    """'#f97316' -> (r, g, b) floats."""
    s = hex_str.lstrip('#')
    return tuple(int(s[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def material(name, hex_str, roughness=0.6, metallic=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    c = (*color(hex_str), 1.0)
    bsdf.inputs['Base Color'].default_value = c
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if emission > 0.0:
        bsdf.inputs['Emission Color'].default_value = c
        bsdf.inputs['Emission Strength'].default_value = emission
    mat.diffuse_color = c
    return mat


def bevel(obj, width, segments=1):
    """Round the edges of a mesh object in place."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=width, offset_type='OFFSET', profile=0.5, segments=segments, affect='EDGES')
    bm.to_mesh(obj.data)
    bm.free()


def box(name, size, loc, mat=None, bevel_width=0.0, segments=1, rot=(0.0, 0.0, 0.0)):
    """A box of the given size, centred at loc, with optional bevelled edges."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_width > 0.0:
        bevel(obj, bevel_width, segments)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def sphere(name, radius, loc, mat=None, segments=16, rings=8, scale=(1.0, 1.0, 1.0), rot=(0.0, 0.0, 0.0)):
    """A sphere, optionally scaled non-uniformly (a dome: scale z < 1)."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def arch(name, span, length, thick, segments, loc, mat):
    """A segmented arch: boxes laid along a circular arc spanning X, rising in Z."""
    objs = []
    r = span / 2.0
    for i in range(segments):
        # Angle from pi (left springing) to 0 (right springing), over the top.
        a = math.pi * (1.0 - i / (segments - 1))
        cx = r * math.cos(a)
        cz = r * math.sin(a)
        seg_len = span / segments * 1.3
        obj = box(f'{name}-{i}', (seg_len, length, thick), (cx, 0, cz), mat, bevel_width=0.02)
        obj.rotation_euler = (0, -(a + math.pi / 2), 0)
        objs.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    joined.location = loc
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    joined.location = loc
    return joined


def cylinder(name, radius, depth, loc, mat=None, verts=10, rot=(0.0, 0.0, 0.0), bevel_width=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel_width > 0.0:
        bevel(obj, bevel_width, 1)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def join(name, objs):
    """Join mesh objects that share one material into a single node.

    The scene bakes one color per mesh, so boxes may only be joined when they
    carry the same material; fewer nodes also keeps the GLB small.
    """
    if len(objs) < 2:
        return objs[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def export(name):
    """Write city/public/models/NAME.glb and report its size."""
    # The city uses no textures, so UV coordinates are dead weight in the GLB.
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            for uv in list(obj.data.uv_layers):
                obj.data.uv_layers.remove(uv)
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_animations=False, export_cameras=False, export_lights=False,
    )
    size = os.path.getsize(path)
    print(f'exported {path} ({size} bytes)')
    return size


def preview(name, cam_loc=(10.0, -12.0, 6.0), target=(0.0, 0.0, 1.5), res=(640, 480), samples=24, ground=True):
    """Render a small Cycles CPU picture to city/models/preview/NAME.png (call after export)."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'

    # A light sky so shadows read.
    world = scene.world
    if world is None:
        world = bpy.data.worlds.new('World')
        scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.75, 0.78, 0.82, 1.0)
    bg.inputs[1].default_value = 0.8

    old_sun = bpy.data.objects.get('Sun')
    if old_sun is not None:
        bpy.data.objects.remove(old_sun)
    sun_data = bpy.data.lights.new('Sun', type='SUN')
    sun_data.energy = 3.0
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new('Sun', sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(-25), math.radians(35))
    scene.collection.objects.link(sun)

    if ground:
        ground_mat = material('ground', '#b9bdb4', roughness=0.9)
        # Keep the ground top just below z=0: a surface exactly coplanar with the
        # model's own top face renders black in Cycles.
        box('ground', (60, 60, 0.1), (0, 0, -0.08), ground_mat)
    else:
        # A second preview call in the same script would still see the first ground.
        old = bpy.data.objects.get('ground')
        if old is not None:
            bpy.data.objects.remove(old)

    cam_data = bpy.data.cameras.new('Camera')
    cam = bpy.data.objects.new('Camera', cam_data)
    cam.location = cam_loc
    direction = Vector(target) - Vector(cam_loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene.render.filepath = os.path.join(PREVIEW_DIR, name + '.png')
    bpy.ops.render.render(write_still=True)
    print(f'preview written to {scene.render.filepath}')