"""Metro car, middle car: 13 m body with gangways at both ends, no cab."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

BODY = L.material('body', '#e9eaee', roughness=0.32, metallic=0.18)
GLASS = L.material('glass', '#1b2733', roughness=0.12, metallic=0.5)
DARK = L.material('dark', '#2b3038', roughness=0.7)
WHEEL = L.material('wheel', '#14171c', roughness=0.5, metallic=0.3)
STRIPE = L.material('stripe', '#b8bec7', roughness=0.4, metallic=0.2)

# Main body.
L.box('body', (2.8, 13.0, 2.6), (0, 0, 2.2), BODY, bevel_width=0.3, segments=1)
# Gangway bellows at both ends.
L.box('gangway-front', (2.4, 0.7, 2.4), (0, 6.7, 2.2), DARK, bevel_width=0.18)
L.box('gangway-back', (2.4, 0.7, 2.4), (0, -6.7, 2.2), DARK, bevel_width=0.18)
# Side window bands and cab-less side windows.
L.box('window-l', (0.12, 12.2, 0.95), (-1.38, -0.4, 2.6), GLASS, bevel_width=0.04)
L.box('window-r', (0.12, 12.2, 0.95), (1.38, -0.4, 2.6), GLASS, bevel_width=0.04)
# Line-colour stripe under the windows; the scene tints it per line.
L.box('stripe-l', (0.08, 12.4, 0.3), (-1.42, 0, 1.75), STRIPE)
L.box('stripe-r', (0.08, 12.4, 0.3), (1.42, 0, 1.75), STRIPE)
# Two doors per side, separate nodes so the scene can slide them open.
for side, x in (('l', -1.42), ('r', 1.42)):
    for i, y in enumerate((-3.6, 1.4)):
        L.box(f'door-{side}{i + 1}', (0.16, 1.35, 2.2), (x, y, 2.2), BODY, bevel_width=0.06)
        L.box(f'doorwin-{side}{i + 1}', (0.1, 0.85, 0.8), (x + (0.05 if x > 0 else -0.05), y, 2.65), GLASS)
        # Dark well behind each door: revealed when the door slides open.
        L.box(f'doorwell-{side}{i + 1}', (0.1, 1.2, 1.9), (x - (0.08 if x > 0 else -0.08), y, 2.2), DARK)
# Underframe and bogies.
L.box('skirt', (2.6, 12.4, 0.55), (0, 0, 0.78), DARK, bevel_width=0.1)
for by in (-4.3, 4.3):
    L.box(f'bogie-{by}', (2.2, 2.4, 0.55), (0, by, 0.45), DARK, bevel_width=0.08)
    for wx in (-1.02, 1.02):
        for wy in (by - 0.85, by + 0.85):
            L.cylinder(f'wheel-{wx}-{wy}', 0.42, 0.22, (wx, wy, 0.42), WHEEL, verts=8, rot=(0, math.pi / 2, 0))
# Roof air conditioning.
L.box('ac', (2.0, 3.2, 0.28), (0, -1.5, 3.55), STRIPE, bevel_width=0.08)

size = L.export('metro-car-middle')
assert size <= 150_000, f'metro-car-middle.glb is {size} bytes, over the 150 kB limit'
L.preview('metro-car-middle', cam_loc=(11, 16, 5.5), target=(0, 2.5, 1.8))