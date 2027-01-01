"""Car: smooth sedan body with a full glass canopy — glass all around."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

BODY = L.material('body', '#e6e8ea', roughness=0.3, metallic=0.3)
GLASS = L.material('glass', '#16202b', roughness=0.12, metallic=0.5)
DARK = L.material('dark', '#20242b', roughness=0.6)
WHEEL = L.material('wheel', '#15181d', roughness=0.5, metallic=0.3)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)
TAIL = L.material('tail', '#d93a2f', roughness=0.4, emission=0.6)

# Smooth body shell with a dark glass canopy over the cabin: glass all around.
L.box('body', (1.8, 4.4, 0.72), (0, 0, 0.66), BODY, bevel_width=0.3, segments=2)
L.box('glasshouse', (1.7, 2.4, 0.55), (0, -0.15, 1.14), GLASS, bevel_width=0.24, segments=2)
# Wheels tucked inside the body width.
for wx in (-0.72, 0.72):
    for wy in (-1.35, 1.35):
        L.cylinder(f'wheel-{wx}-{wy}', 0.31, 0.18, (wx, wy, 0.31), WHEEL, verts=12, rot=(0, math.pi / 2, 0))
# Head and tail lights.
for sx in (-0.55, 0.55):
    L.box(f'headlight-{"l" if sx < 0 else "r"}', (0.34, 0.1, 0.14), (sx, 2.16, 0.66), LIGHT, bevel_width=0.02)
    L.box(f'tail-{"l" if sx < 0 else "r"}', (0.3, 0.1, 0.12), (sx, -2.16, 0.66), TAIL, bevel_width=0.02)
# Grille and bumpers front and back.
L.box('grille', (1.0, 0.06, 0.12), (0, 2.17, 0.5), DARK, bevel_width=0.02)
L.box('bumper-front', (1.7, 0.1, 0.16), (0, 2.15, 0.38), DARK, bevel_width=0.03)
L.box('bumper-rear', (1.7, 0.1, 0.16), (0, -2.15, 0.38), DARK, bevel_width=0.03)

size = L.export('car')
assert size <= 150_000, f'car.glb is {size} bytes, over the 150 kB limit'
L.preview('car', cam_loc=(5.0, 4.6, 2.2), target=(0, 0, 0.9))