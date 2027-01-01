"""Vidhan Bhavan, Nagpur: the Maharashtra state assembly — a long civic building with a central portico and dome."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

SAND = L.material('red-brick', '#a05240', roughness=0.85)
WHITE = L.material('trim', '#e8e2d2', roughness=0.7)
DARK = L.material('glass', '#26313a', roughness=0.3, metallic=0.2)
ROOF = L.material('roof', '#3f5c46', roughness=0.7)
GRASS = L.material('lawn', '#5d7a44', roughness=0.95)
TRUNK = L.material('trunk', '#5a4632', roughness=0.9)
FOLIAGE = L.material('foliage', '#31513a', roughness=0.9)

# Main block: 70 m along X, 26 m deep, 14 m tall, front towards +Y (glTF -Z).
L.box('main', (70, 26, 14), (0, 0, 7), SAND, bevel_width=0.1, segments=1)
# Ground arcade: columns along the front.
for i in range(14):
    x = -32.5 + i * 5
    L.box(f'arcade-col-{i}', (1.6, 1.6, 6), (x, 13.8, 3), WHITE)
L.box('arcade-roof', (72, 4, 1.2), (0, 13, 6.6), WHITE)
# Window bands on the front face.
for i in range(12):
    x = -30.25 + i * 5.5
    L.box(f'window-{i}', (2.6, 0.6, 3.4), (x, 13.2, 10.2), DARK)
# Central portico with a dark recessed entrance and a dome above.
L.box('portico', (16, 6, 10), (0, 12, 5), SAND, bevel_width=0.08)
L.box('entrance', (6, 1.0, 6), (0, 15.2, 3), DARK)
L.box('entrance-col-l', (1.0, 1.0, 6.5), (-3.4, 15.2, 3.25), WHITE)
L.box('entrance-col-r', (1.0, 1.0, 6.5), (3.4, 15.2, 3.25), WHITE)
L.cylinder('dome-drum', 6.4, 2.0, (0, 0, 14.8), WHITE, verts=14)
L.sphere('dome', 6.0, (0, 0, 15.6), WHITE, segments=14, rings=9, scale=(1, 1, 0.7))
L.sphere('finial', 0.5, (0, 0, 20.2), WHITE, segments=8, rings=6)
# Flat roof slab and a parapet band, tops kept above the main block top.
L.box('roof-slab', (70.5, 26.5, 0.8), (0, 0, 14.2), ROOF)
L.box('parapet', (71, 27, 1.0), (0, 0, 15.0), WHITE)
# Green pitched roof: two sloped slabs meeting at a central ridge.
for side in (-1, 1):
    L.box(f'roof-pitch-{side}', (70.5, 15, 0.5), (0, side * 6.9, 15.6), ROOF, rot=(-side * 0.24, 0, 0))
# Side wings slightly lower.
for side in (-1, 1):
    L.box(f'wing-{side}', (12, 20, 10), (side * 41, 0, 5), SAND, bevel_width=0.08)
    L.box(f'wing-roof-{side}', (13, 21, 0.7), (side * 41, 0, 10.3), ROOF)
# Lawn in front, an entrance path, flower beds and two rows of tall, narrow trees.
L.box('lawn', (86, 30, 0.15), (0, 27, 0.075), GRASS)
L.box('entrance-path', (6, 26, 0.12), (0, 29, 0.1), WHITE)
FLOW_RED = L.material('flower-red', '#b5493a', roughness=0.9)
FLOW_YELLOW = L.material('flower-yellow', '#e8c338', roughness=0.9)
for i, (fx, fy, fmat) in enumerate(((-10, 24, FLOW_RED), (10, 24, FLOW_RED), (-24, 32, FLOW_YELLOW), (24, 32, FLOW_YELLOW))):
    L.box(f'flowerbed-{i}', (10, 3, 0.2), (fx, fy, 0.1), fmat)
for i, x in enumerate((-34, -26, -18, 18, 26, 34)):
    L.cylinder(f'tree-trunk-{i}', 0.35, 4.0, (x, 34, 2.0), TRUNK, verts=6)
    L.sphere(f'tree-top-{i}', 1.8, (x, 34, 5.2), FOLIAGE, segments=8, rings=6, scale=(0.75, 0.75, 1.9))
for i, x in enumerate((-30, -12, 12, 30)):
    L.cylinder(f'tree-back-{i}', 0.35, 4.0, (x, 40, 2.0), TRUNK, verts=6)
    L.sphere(f'tree-back-top-{i}', 1.8, (x, 40, 5.2), FOLIAGE, segments=8, rings=6, scale=(0.75, 0.75, 1.9))

size = L.export('vidhan-bhavan')
assert size <= 250_000, f'vidhan-bhavan.glb is {size} bytes, over the 250 kB limit'
L.preview('vidhan-bhavan', cam_loc=(44, 62, 30), target=(0, 0, 9), samples=32)