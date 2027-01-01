"""Vidhan Bhavan, Nagpur: the Maharashtra state assembly — a long civic building with a central portico and dome."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

SAND = L.material('sandstone', '#c8b394', roughness=0.8)
WHITE = L.material('trim', '#e8e2d2', roughness=0.7)
DARK = L.material('glass', '#26313a', roughness=0.3, metallic=0.2)
ROOF = L.material('roof', '#8a8378', roughness=0.75)

# Main block: 70 m along X, 26 m deep, 14 m tall, front towards +Y (glTF -Z).
L.box('main', (70, 26, 14), (0, 0, 7), SAND, bevel_width=0.2, segments=2)
# Ground arcade: columns along the front.
for i in range(14):
    x = -32.5 + i * 5
    L.box(f'arcade-col-{i}', (1.6, 1.6, 6), (x, 13.8, 3), WHITE, bevel_width=0.06)
L.box('arcade-roof', (72, 4, 1.2), (0, 13, 6.6), WHITE, bevel_width=0.08)
# Window bands on the front face.
for i in range(12):
    x = -30.25 + i * 5.5
    L.box(f'window-{i}', (2.6, 0.6, 3.4), (x, 13.2, 10.2), DARK, bevel_width=0.04)
# Central portico with a dark recessed entrance and a dome above.
L.box('portico', (16, 6, 10), (0, 12, 5), SAND, bevel_width=0.15)
L.box('entrance', (6, 1.0, 6), (0, 15.2, 3), DARK, bevel_width=0.06)
L.box('entrance-col-l', (1.0, 1.0, 6.5), (-3.4, 15.2, 3.25), WHITE, bevel_width=0.05)
L.box('entrance-col-r', (1.0, 1.0, 6.5), (3.4, 15.2, 3.25), WHITE, bevel_width=0.05)
L.cylinder('dome-drum', 6.4, 2.0, (0, 0, 14.8), WHITE, verts=20)
L.sphere('dome', 6.0, (0, 0, 15.6), WHITE, segments=20, rings=12, scale=(1, 1, 0.7))
L.sphere('finial', 0.5, (0, 0, 20.2), WHITE, segments=10, rings=8)
# Flat roof slab and a parapet band, tops kept above the main block top.
L.box('roof-slab', (70.5, 26.5, 0.8), (0, 0, 14.2), ROOF, bevel_width=0.1)
L.box('parapet', (71, 27, 1.0), (0, 0, 15.0), WHITE, bevel_width=0.08)
# Side wings slightly lower.
for side in (-1, 1):
    L.box(f'wing-{side}', (12, 20, 10), (side * 41, 0, 5), SAND, bevel_width=0.15)
    L.box(f'wing-roof-{side}', (13, 21, 0.7), (side * 41, 0, 10.3), ROOF, bevel_width=0.06)

size = L.export('vidhan-bhavan')
assert size <= 400_000, f'vidhan-bhavan.glb is {size} bytes, over the 400 kB limit'
L.preview('vidhan-bhavan', cam_loc=(44, 62, 30), target=(0, 0, 9), samples=32)