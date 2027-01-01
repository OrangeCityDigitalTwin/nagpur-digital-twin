"""City car: silver hatchback, four wheels, raked windshield, small headlights."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

SILVER = L.material('silver', '#cfd4da', roughness=0.35, metallic=0.35)
GLASS = L.material('glass', '#1b2733', roughness=0.12, metallic=0.5)
DARK = L.material('dark', '#2b3038', roughness=0.7)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)

# Main body: 1.75 m wide, 4.3 m long, sill at 0.35 m, top at 1.35 m.
L.box('body', (1.75, 4.3, 1.0), (0, 0, 0.85), SILVER, bevel_width=0.2)
# Cabin greenhouse overlapping the body top so there is no seam.
L.box('cabin', (1.68, 2.8, 0.5), (0, -0.2, 1.42), SILVER, bevel_width=0.18)
# Raked windshield and rear glass at the cabin edges.
L.box('windshield', (1.5, 0.1, 0.55), (0, 1.0, 1.4), GLASS, bevel_width=0.04, rot=(math.radians(22), 0, 0))
L.box('rear-glass', (1.5, 0.1, 0.5), (0, -1.6, 1.42), GLASS, bevel_width=0.04, rot=(math.radians(-16), 0, 0))
# Side glass bands.
for side, x in (('l', -0.8), ('r', 0.8)):
    L.box(f'glass-{side}', (0.08, 1.8, 0.4), (x, -0.3, 1.45), GLASS, bevel_width=0.03)
# Bumpers and headlights.
L.box('bumper-f', (1.7, 0.16, 0.3), (0, 2.14, 0.55), DARK, bevel_width=0.05)
L.box('bumper-r', (1.7, 0.16, 0.3), (0, -2.14, 0.55), DARK, bevel_width=0.05)
L.box('headlight-l', (0.34, 0.1, 0.16), (-0.6, 2.16, 0.78), LIGHT, bevel_width=0.03)
L.box('headlight-r', (0.34, 0.1, 0.16), (0.6, 2.16, 0.78), LIGHT, bevel_width=0.03)
# Four wheels.
for wx in (-0.82, 0.82):
    for wy in (-1.35, 1.35):
        L.cylinder(f'wheel-{wx}-{wy}', 0.32, 0.22, (wx, wy, 0.32), DARK, verts=10, rot=(0, math.pi / 2, 0))

size = L.export('car')
assert size <= 150_000, f'car.glb is {size} bytes, over the 150 kB limit'
L.preview('car', cam_loc=(6.5, 7.5, 3.4), target=(0, 0, 0.9))