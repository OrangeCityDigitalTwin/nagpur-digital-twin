"""Nagpur city bus: white body, blue skirt, yellow roof band, flush glass doors."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

WHITE = L.material('white', '#e9e6df', roughness=0.4, metallic=0.1)
BLUE = L.material('blue', '#1d4e8f', roughness=0.45)
YELLOW = L.material('yellow', '#f2c230', roughness=0.5)
GLASS = L.material('glass', '#16202b', roughness=0.2, metallic=0.2)
DARK = L.material('dark', '#20242b', roughness=0.6)
WHEEL = L.material('wheel', '#15181d', roughness=0.5, metallic=0.3)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)

# Body and livery bands.
L.box('body', (2.5, 10.5, 2.5), (0, 0, 1.95), WHITE, bevel_width=0.25, segments=2)
L.box('blue-skirt', (2.54, 10.4, 0.55), (0, 0, 1.0), BLUE, bevel_width=0.06)
L.box('yellow-roof', (2.56, 10.4, 0.45), (0, 0, 2.97), YELLOW, bevel_width=0.06)
# Window band under the yellow band, windshield, rear window.
L.box('windowband', (2.52, 8.6, 0.85), (0, -0.4, 2.32), GLASS, bevel_width=0.04)
L.box('windshield', (2.2, 0.1, 0.9), (0, 5.2, 2.45), GLASS, bevel_width=0.04, rot=(math.radians(8), 0, 0))
L.box('rear-window', (2.2, 0.1, 0.8), (0, -5.25, 2.45), GLASS, bevel_width=0.04)
# Passenger doors on the right side, glass panels clear of the skirt.
for i, y in enumerate((3.2, -1.2)):
    L.box(f'door-{i}', (0.04, 1.0, 1.47), (1.25, y, 2.01), GLASS, bevel_width=0.02)
# Wheels: one front axle, twin rear axles.
for wx in (-1.05, 1.05):
    for wy in (3.4, -2.4, -3.4):
        L.cylinder(f'wheel-{wx}-{wy}', 0.5, 0.24, (wx, wy, 0.5), WHEEL, verts=12, rot=(0, math.pi / 2, 0))
# Front details and roof unit.
L.box('grille', (1.6, 0.08, 0.3), (0, 5.24, 1.0), DARK, bevel_width=0.02)
L.box('headlight-l', (0.3, 0.1, 0.16), (-0.8, 5.24, 0.85), LIGHT, bevel_width=0.02)
L.box('headlight-r', (0.3, 0.1, 0.16), (0.8, 5.24, 0.85), LIGHT, bevel_width=0.02)
L.box('roof-ac', (1.6, 2.4, 0.2), (0, -1.0, 3.3), DARK, bevel_width=0.06)

size = L.export('bus')
assert size <= 150_000, f'bus.glb is {size} bytes, over the 150 kB limit'
L.preview('bus', cam_loc=(11.0, 9.0, 4.5), target=(0, 0.5, 1.5))