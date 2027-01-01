"""Auto rickshaw: three wheels, yellow body with a green canopy, one round headlight."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

YELLOW = L.material('yellow', '#e6b32a', roughness=0.5)
GREEN = L.material('green', '#2f6b46', roughness=0.55)
GLASS = L.material('glass', '#202a33', roughness=0.15, metallic=0.4)
DARK = L.material('dark', '#23282e', roughness=0.7)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)

# Lower body tub, nose towards +Y.
L.box('body', (1.42, 2.5, 0.9), (0, -0.25, 0.75), YELLOW, bevel_width=0.12)
# Front cowl, small so the front wheel shows under it.
L.box('cowl', (0.8, 0.8, 0.5), (0, 1.05, 0.6), YELLOW, bevel_width=0.16)
# Canopy roof over the passenger cabin.
L.box('roof', (1.44, 1.8, 0.3), (0, -0.45, 1.42), GREEN, bevel_width=0.12)
# Windshield across the cabin front, raked back.
L.box('windshield', (1.24, 0.08, 0.6), (0, 0.5, 1.1), GLASS, bevel_width=0.03, rot=(math.radians(-12), 0, 0))
# Canopy pillars: two at the open front corners, two at the rear.
for side, x in (('l', -0.62), ('r', 0.62)):
    L.box(f'pillar-f-{side}', (0.08, 0.08, 0.55), (x, 0.35, 1.0), DARK)
    L.box(f'pillar-r-{side}', (0.08, 0.08, 0.55), (x, -1.25, 1.0), DARK)
# Rear bench inside the cabin.
L.box('bench', (1.2, 0.8, 0.35), (0, -0.9, 0.95), DARK)
# One round headlight on the cowl.
L.cylinder('headlight', 0.14, 0.1, (0, 1.42, 0.75), LIGHT, verts=10, rot=(math.radians(90), 0, 0))
# Three wheels: one front under the cowl, two rear.
L.cylinder('wheel-f', 0.27, 0.18, (0, 1.15, 0.27), DARK, verts=10, rot=(0, math.pi / 2, 0))
L.cylinder('wheel-rl', 0.3, 0.2, (-0.72, -1.0, 0.3), DARK, verts=10, rot=(0, math.pi / 2, 0))
L.cylinder('wheel-rr', 0.3, 0.2, (0.72, -1.0, 0.3), DARK, verts=10, rot=(0, math.pi / 2, 0))

size = L.export('auto-rickshaw')
assert size <= 150_000, f'auto-rickshaw.glb is {size} bytes, over the 150 kB limit'
L.preview('auto-rickshaw', cam_loc=(4.5, 5.5, 2.6), target=(0, 0, 0.9))