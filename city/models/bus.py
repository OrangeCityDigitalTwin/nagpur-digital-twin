"""City bus: 10.5 m single-deck, cream body with a blue skirt and stripe."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

CREAM = L.material('cream', '#ece7d8', roughness=0.45)
BLUE = L.material('blue', '#1d4e89', roughness=0.5)
GLASS = L.material('glass', '#1b2733', roughness=0.12, metallic=0.5)
DARK = L.material('dark', '#23282e', roughness=0.7)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)

# Main body, nose towards +Y, sill at 0.55 m.
L.box('body', (2.5, 10.5, 2.5), (0, 0, 1.95), CREAM, bevel_width=0.22)
# Blue skirt and stripe under the windows.
L.box('skirt', (2.54, 10.5, 0.7), (0, 0, 0.8), BLUE, bevel_width=0.1)
L.box('stripe-l', (0.04, 9.6, 0.28), (-1.24, -0.4, 1.35), BLUE)
L.box('stripe-r', (0.04, 9.6, 0.28), (1.24, -0.4, 1.35), BLUE)
# Window band on both sides, almost flush with the body side.
L.box('win-l', (0.08, 8.4, 0.85), (-1.22, -0.7, 2.45), GLASS, bevel_width=0.03)
L.box('win-r', (0.08, 8.4, 0.85), (1.22, -0.7, 2.45), GLASS, bevel_width=0.03)
# Windshield and destination display.
L.box('windshield', (2.2, 0.12, 1.1), (0, 5.24, 2.5), GLASS, bevel_width=0.05)
L.box('display', (1.7, 0.1, 0.32), (0, 5.26, 3.05), DARK)
# Two passenger doors on the kerb side (+X).
for i, y in enumerate((3.4, -1.6)):
    L.box(f'door-{i}', (0.1, 1.2, 2.0), (1.22, y, 1.9), GLASS, bevel_width=0.04)
# Headlights.
L.box('headlight-l', (0.36, 0.1, 0.18), (-0.85, 5.26, 0.95), LIGHT, bevel_width=0.03)
L.box('headlight-r', (0.36, 0.1, 0.18), (0.85, 5.26, 0.95), LIGHT, bevel_width=0.03)
# Six wheels.
for wx in (-1.05, 1.05):
    for wy in (3.3, -2.4, -3.4):
        L.cylinder(f'wheel-{wx}-{wy}', 0.5, 0.26, (wx, wy, 0.5), DARK, verts=10, rot=(0, math.pi / 2, 0))
# Roof air conditioning.
L.box('ac', (1.8, 3.4, 0.22), (0, -1.0, 3.28), CREAM, bevel_width=0.06)

size = L.export('bus')
assert size <= 150_000, f'bus.glb is {size} bytes, over the 150 kB limit'
L.preview('bus', cam_loc=(10, 14, 6), target=(0, 0, 1.6))