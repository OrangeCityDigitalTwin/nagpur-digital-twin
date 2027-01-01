"""Elevated metro station: two platforms, curved roof, stair towers, concourse."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

CONCRETE = L.material('concrete', '#d5ccbb', roughness=0.85)
STEEL = L.material('steel', '#8f979e', roughness=0.45, metallic=0.6)
GLASS = L.material('glass', '#27333d', roughness=0.15, metallic=0.4)
# The real station roofs are white with a line-colour band; the scene tints eave/fascia.
ROOF_WHITE = L.material('roof-white', '#f2efe7', roughness=0.55)
# Clear balustrade glass along the platform edges.
BALUSTRADE = L.material('balustrade', '#bcd6de', roughness=0.1, metallic=0.2)
DARK = L.material('dark', '#47505a', roughness=0.7)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)
SAFETY = L.material('safety', '#f2c53d', roughness=0.6)


def curved_roof(name, span, height, thick, length, loc, mat, segments=18):
    """A shallow curved canopy: a flattened semicircular profile extruded along Y."""
    bm = bmesh.new()
    r = span / 2.0
    outer = []
    inner = []
    for i in range(segments + 1):
        a = math.pi * i / segments
        x = r * math.cos(a)
        z = height * math.sin(a)
        o0 = bm.verts.new((x, -length / 2, z))
        o1 = bm.verts.new((x, length / 2, z))
        i0 = bm.verts.new((x, -length / 2, z - thick))
        i1 = bm.verts.new((x, length / 2, z - thick))
        outer.append((o0, o1))
        inner.append((i0, i1))
    for i in range(segments):
        bm.faces.new((outer[i][0], outer[i + 1][0], outer[i + 1][1], outer[i][1]))
        bm.faces.new((inner[i][1], inner[i + 1][1], inner[i + 1][0], inner[i][0]))
        bm.faces.new((outer[i][0], inner[i][0], inner[i + 1][0], outer[i + 1][0]))
        bm.faces.new((outer[i][1], outer[i + 1][1], inner[i + 1][1], inner[i][1]))
    bm.faces.new((outer[0][0], inner[0][0], inner[0][1], outer[0][1]))
    bm.faces.new((outer[-1][0], outer[-1][1], inner[-1][1], inner[-1][0]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def drop_to_platform_level(obj):
    """Move a joined tower group's origin to platform level, vertices hanging below,
    so the scene can scale the group down to the station's height."""
    obj.data.transform(Matrix.Translation((0, 0, obj.location.z)))
    obj.location = (obj.location.x, obj.location.y, 0)


# Two platforms, one per side of the track, top surface at z=0.
L.box('platform-l', (4.4, 46, 1.2), (-4.6, 0, -0.6), CONCRETE, bevel_width=0.12)
L.box('platform-r', (4.4, 46, 1.2), (4.6, 0, -0.6), CONCRETE, bevel_width=0.12)
# Tactile safety strips along the inner platform edges: wider and brighter yellow,
# plus a yellow line on the platform face so the edge reads from the track.
L.box('safety-l', (0.5, 45.5, 0.06), (-2.6, 0, 0.03), SAFETY)
L.box('safety-r', (0.5, 45.5, 0.06), (2.6, 0, 0.03), SAFETY)
L.box('edgeline-l', (0.08, 45.5, 0.5), (-2.36, 0, -0.3), SAFETY)
L.box('edgeline-r', (0.08, 45.5, 0.5), (2.36, 0, -0.3), SAFETY)
# Glass balustrades with a steel handrail along both platform edges.
L.box('balustrade-l', (0.1, 45.5, 1.05), (-2.45, 0, 0.6), BALUSTRADE)
L.box('balustrade-r', (0.1, 45.5, 1.05), (2.45, 0, 0.6), BALUSTRADE)
L.box('handrail-l', (0.14, 45.5, 0.08), (-2.45, 0, 1.16), STEEL)
L.box('handrail-r', (0.14, 45.5, 0.08), (2.45, 0, 1.16), STEEL)
# Platform walls hang 12 m below the deck, scaled by the scene down to the street.
for side, sx in (('l', -4.6), ('r', 4.6)):
    drop_to_platform_level(L.box(f'towers-wall-{side}', (4.0, 45.5, 11.96), (sx, 0, -6.02), CONCRETE))
# Curved roof over both platforms, springing at z=3.2, plus columns at the platform edges.
SPRING = 3.2
ROOF_H = 3.2
curved_roof('roof', 17.5, ROOF_H, 0.7, 44, (0, 0, SPRING), ROOF_WHITE)
# Roof underside at the column line x=+-6.6: spring + height * sin(a), cos(a) = 6.6/8.75.
col_z = SPRING + ROOF_H * math.sqrt(1 - (6.6 / 8.75) ** 2)
for i, y in enumerate((-14, -4.5, 4.5, 14)):
    L.box(f'column-l-{i}', (0.4, 0.4, col_z), (-6.6, y, col_z / 2), STEEL, bevel_width=0.05)
    L.box(f'column-r-{i}', (0.4, 0.4, col_z), (6.6, y, col_z / 2), STEEL, bevel_width=0.05)
# Light strip under the roof centre.
L.box('lightstrip', (0.35, 34, 0.12), (0, 0, SPRING + ROOF_H - 0.7 - 0.12), LIGHT)
# Concourse slabs joining both platforms at each end, with a name band above.
for i, y in enumerate((21.5, -21.5)):
    # Tops deliberately sit a few cm below the platform top: exactly coplanar faces
    # z-fight into black patches in renders.
    L.box(f'concourse-{i}', (17.5, 5, 0.8), (0, y, -0.42), CONCRETE, bevel_width=0.1)
    L.box(f'fascia-{i}', (17.6, 0.5, 0.9), (0, y + (2.6 if y > 0 else -2.6), 3.4), DARK, bevel_width=0.06)
    # Glass entrance screen under the fascia, with a lit sign band above it.
    fy = y + (2.6 if y > 0 else -2.6)
    L.box(f'glasswall-{i}', (16.5, 0.2, 2.3), (0, fy, 1.5), GLASS)
    L.box(f'signglow-{i}', (16.5, 0.3, 0.55), (0, fy + (0.2 if y > 0 else -0.2), 2.5), LIGHT)
    drop_to_platform_level(L.box(f'towers-sup-{i}', (17.6, 4.6, 11.96), (0, y, -6.02), CONCRETE))
# Stair towers at both ends: open stairwells (roof slab, outer and back walls, visible
# steps) scaled by the scene down to street level, plus a street door on each back wall.
for i, y in enumerate((27.5, -27.5)):
    s = 1 if y > 0 else -1
    for side, sx in (('l', -4.6), ('r', 4.6)):
        # Wall faces kept just inside the roof slab edges: coplanar faces z-fight.
        parts = [L.box(f'tower-{i}-{side}-roof', (5.5, 9, 0.5), (sx, y, -0.33), CONCRETE, bevel_width=0.08),
                 L.box(f'tower-{i}-{side}-wall', (0.3, 9, 11.6), (sx + (2.5 if sx > 0 else -2.5), y, -6.2), CONCRETE),
                 L.box(f'tower-{i}-{side}-back', (5.3, 0.3, 11.6), (sx, y + s * 4.35, -6.2), CONCRETE)]
        for step in range(12):
            parts.append(L.box(f'tower-{i}-{side}-step-{step}', (3.6, 0.9, 0.9), (sx, s * (24.5 + step * 0.6), -0.55 - step * 0.97), CONCRETE, bevel_width=0.04))
        drop_to_platform_level(L.join(f'towers-{i}-{side}', parts))
        L.box(f'towers-{i}-{side}-door', (2.4, 0.3, 2.6), (sx, s * 32.0, -10.6), DARK)
        # Glass lift shaft beside the stair tower, with its own street-level door.
        lift_x = sx + (5.0 if sx > 0 else -5.0)
        drop_to_platform_level(L.box(f'towers-{i}-{side}-lift', (3.0, 3.2, 11.96), (lift_x, y, -6.02), GLASS))
        L.box(f'towers-{i}-{side}-lift-door', (2.0, 0.3, 2.4), (lift_x, s * 29.3, -10.6), DARK)
# Eave band around the roof edge.
L.box('eave-l', (0.3, 44, 0.6), (-8.75, 0, 3.2), DARK)
L.box('eave-r', (0.3, 44, 0.6), (8.75, 0, 3.2), DARK)

size = L.export('station-elevated')
assert size <= 400_000, f'station-elevated.glb is {size} bytes, over the 400 kB limit'
L.preview('station-elevated', cam_loc=(42, -46, 16), target=(0, 0, 2), samples=24)
L.preview('station-elevated-end', cam_loc=(16, -52, 4), target=(0, -24, -2), samples=24, ground=False)