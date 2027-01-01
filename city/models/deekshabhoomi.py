"""Deekshabhoomi, Nagpur: the great white Buddhist stupa with its golden spire."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

WHITE = L.material('white', '#f4f1e6', roughness=0.55)
GOLD = L.material('gold', '#d9a441', roughness=0.35, metallic=0.5)
BASE = L.material('base', '#cfc9ba', roughness=0.7)
DARK = L.material('dark', '#3d4348', roughness=0.6)

# Stepped circular plinth.
L.cylinder('plinth-outer', 17, 1.2, (0, 0, 0.6), BASE, verts=28)
L.cylinder('plinth-inner', 14.5, 1.0, (0, 0, 1.7), WHITE, verts=28)
# Colonnade: 24 slim columns around the plaza edge.
for i in range(24):
    a = math.pi * 2 * i / 24
    L.box(f'column-{i}', (0.9, 0.9, 5.5), (15.7 * math.cos(a), 15.7 * math.sin(a), 4.95), WHITE, bevel_width=0.05)
L.cylinder('colonnade-ring', 15.9, 0.5, (0, 0, 7.9), WHITE, verts=28)
# Drum lifting the dome above the colonnade line, front towards +Y.
L.cylinder('drum', 11.5, 3.0, (0, 0, 3.7), WHITE, verts=28)
# The great dome, slightly flattened.
L.sphere('dome', 10.5, (0, 0, 5.0), WHITE, segments=28, rings=16, scale=(1.0, 1.0, 0.75))
# Golden spire: stacked tapering drums into a finial ball.
L.cylinder('spire-base', 1.8, 1.4, (0, 0, 12.6), GOLD, verts=12)
L.cylinder('spire-1', 1.3, 1.4, (0, 0, 14.0), GOLD, verts=12)
L.cylinder('spire-2', 0.9, 1.4, (0, 0, 15.4), GOLD, verts=10)
L.cylinder('spire-3', 0.55, 1.2, (0, 0, 16.7), GOLD, verts=10)
L.sphere('finial', 0.5, (0, 0, 17.8), GOLD, segments=10, rings=8)
# Small umbrella (chhatri cap) over the finial: a shallow gold cone.
import bpy
bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=1.5, radius2=0.05, depth=0.9, location=(0, 0, 17.2))
umb = bpy.context.active_object
umb.name = 'umbrella-cap'
umb.data.materials.append(GOLD)
# Dark entrance portal on the front (+Y) side, protruding past the drum, with a white frame.
L.box('portal-frame', (6.0, 1.8, 5.6), (0, 11.5, 2.8), WHITE, bevel_width=0.08)
L.box('portal', (4.2, 1.6, 4.6), (0, 11.5, 2.3), DARK, bevel_width=0.1)
# Straight approach path from the gate to the portal, with a simple gate at the far end.
L.box('path', (5.0, 34, 0.25), (0, 29, 0.125), BASE, bevel_width=0.03)
for sx in (-3.0, 3.0):
    L.box(f'gate-post-{int(sx)}', (0.9, 0.9, 5.0), (sx, 44.5, 2.5), WHITE, bevel_width=0.05)
L.box('gate-lintel', (8.4, 1.1, 1.0), (0, 44.5, 5.4), WHITE, bevel_width=0.05)
# Ring of colored prayer flags on slim poles around the plaza edge.
FLAG_COLORS = ('#e04a3a', '#e8c338', '#3f6fb5', '#f2efe7', '#3f7a4d')
for i in range(12):
    a = math.pi * 2 * i / 12 + math.pi / 12
    fx, fy = 19.5 * math.cos(a), 19.5 * math.sin(a)
    L.cylinder(f'flag-pole-{i}', 0.09, 4.6, (fx, fy, 2.3), DARK, verts=6)
    L.box(f'flag-cloth-{i}', (0.06, 1.6, 1.0), (fx, fy + (0.8 * math.cos(a + math.pi / 2)), 4.1),
          L.material(f'flag-{i % 5}', FLAG_COLORS[i % 5], roughness=0.8))
# Low lawn ring to read as a maintained site from far.
L.cylinder('lawn', 21.5, 0.12, (0, 0, 0.06), L.material('lawn-green', '#5d7a44', roughness=0.9), verts=32)

size = L.export('deekshabhoomi')
assert size <= 250_000, f'deekshabhoomi.glb is {size} bytes, over the 250 kB limit'
L.preview('deekshabhoomi', cam_loc=(38, 36, 18), target=(0, 0, 8), samples=32)