"""Auto rickshaw: three wheels, round cabin, open sides, yellow body with green roof."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

GREEN = L.material('green', '#2c7a4b', roughness=0.45, metallic=0.1)
YELLOW = L.material('yellow', '#f2c230', roughness=0.5)
BLACK = L.material('black', '#20242b', roughness=0.6)
GLASS = L.material('glass', '#1a222c', roughness=0.15, metallic=0.4)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)

# Front wheel with a green hood above it, the wheel itself left visible.
L.cylinder('wheel-front', 0.28, 0.16, (0, 1.05, 0.28), BLACK, verts=12, rot=(0, math.pi / 2, 0))
L.box('hood', (0.72, 0.85, 0.32), (0, 0.95, 0.72), GREEN, bevel_width=0.15, segments=2)
L.box('grille', (0.44, 0.06, 0.18), (0, 1.35, 0.6), BLACK, bevel_width=0.02)
L.box('headlight', (0.14, 0.1, 0.12), (0, 1.36, 0.82), LIGHT, bevel_width=0.02)
# Floor pan and rear wheels.
L.box('floor', (1.3, 2.0, 0.12), (0, -0.2, 0.44), YELLOW, bevel_width=0.04)
for sx in (-1, 1):
    L.cylinder(f'wheel-rear-{sx}', 0.24, 0.18, (sx * 0.62, -0.85, 0.24), BLACK, verts=12, rot=(0, math.pi / 2, 0))
# Open sides: belt rail low, four thin pillars, roof resting on them.
for sx in (-1, 1):
    L.box(f'belt-{sx}', (0.09, 1.6, 0.2), (sx * 0.62, -0.3, 0.75), YELLOW, bevel_width=0.04)
    L.box(f'pillar-front-{sx}', (0.07, 0.09, 0.75), (sx * 0.6, 0.42, 1.05), BLACK, bevel_width=0.02)
    L.box(f'pillar-rear-{sx}', (0.07, 0.09, 0.75), (sx * 0.6, -1.05, 1.05), BLACK, bevel_width=0.02)
L.box('roof', (1.4, 1.95, 0.14), (0, -0.3, 1.5), GREEN, bevel_width=0.07, segments=2)
# Windshield, dashboard, rear panel and bench seat.
L.box('windshield', (0.85, 0.06, 0.42), (0, 0.5, 1.02), GLASS, bevel_width=0.02, rot=(math.radians(20), 0, 0))
L.box('dashboard', (0.9, 0.35, 0.12), (0, 0.42, 0.95), YELLOW, bevel_width=0.04)
L.box('rear', (1.24, 0.1, 0.8), (0, -1.15, 0.92), YELLOW, bevel_width=0.04)
L.box('seat', (1.0, 0.4, 0.1), (0, -0.75, 0.72), BLACK, bevel_width=0.04)
L.box('seat-back', (1.0, 0.1, 0.4), (0, -1.02, 0.95), BLACK, bevel_width=0.04)

size = L.export('auto-rickshaw')
assert size <= 150_000, f'auto-rickshaw.glb is {size} bytes, over the 150 kB limit'
L.preview('auto-rickshaw', cam_loc=(3.6, 3.0, 1.6), target=(0, 0, 0.85))