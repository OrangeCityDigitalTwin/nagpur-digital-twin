"""Sitabuldi Fort hill, Nagpur: a small rocky hill with the ruined fort walls and a gate on top."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

ROCK = L.material('rock', '#8a7a5e', roughness=0.95)
ROCK_DARK = L.material('rock-dark', '#6f6249', roughness=0.95)
WALL = L.material('wall', '#9c8a68', roughness=0.9)
GREEN = L.material('green', '#5d7042', roughness=0.9)

# The hill: two stacked cones make a craggy silhouette, 44 m across, 23 m tall.
L.cylinder('hill-lower', 22, 10, (0, 0, 5), ROCK, verts=12)
L.cylinder('hill-upper', 13, 14, (0, 0, 16), ROCK, verts=10)
L.sphere('rock-cap', 6, (0, 0, 22.5), ROCK_DARK, segments=12, rings=8, scale=(1, 1, 0.6))
# Terraces: flat ledges cut into the slope.
L.cylinder('terrace', 15.5, 1.2, (0, 0, 10.4), ROCK_DARK, verts=12)
# Fort walls around the summit: boxes on a circle just outside the hill side,
# each turned to face the tangent, with a gap at the front (+Y) for the gate.
for i in range(14):
    a = math.pi * 2 * i / 14
    if i == 3 or i == 4:
        continue  # gate gap centred at +pi/2
    gx, gy = 12.5 * math.cos(a), 12.5 * math.sin(a)
    L.box(f'wall-{i}', (3.4, 2.2, 4.5), (gx, gy, 23.5), WALL, bevel_width=0.08, rot=(0, 0, a + math.pi / 2))
# The gate: two towers flanking the gap, and a small shrine behind them.
gate_a = math.pi / 2
gx, gy = 12.5 * math.cos(gate_a), 12.5 * math.sin(gate_a)
L.box('gate-tower-a', (2.6, 2.6, 7), (gx + 2.6, gy, 24.5), WALL, bevel_width=0.1)
L.box('gate-tower-b', (2.6, 2.6, 7), (gx - 2.6, gy, 24.5), WALL, bevel_width=0.1)
L.box('shrine', (4, 3, 4), (0, 0, 26), WALL, bevel_width=0.08)
L.sphere('shrine-finial', 0.5, (0, 0, 28.4), WALL, segments=8, rings=6)
# Scree and green patches at the foot.
for i in range(8):
    a = math.pi * 2 * i / 8 + 0.4
    r = 24 + (i % 3) * 3
    L.sphere(f'scrc-{i}', 2.2 + (i % 3), (r * math.cos(a), r * math.sin(a), 0.8), GREEN if i % 2 == 0 else ROCK_DARK, segments=8, rings=6, scale=(1.4, 1, 0.5))

size = L.export('sitabuldi-fort')
assert size <= 400_000, f'sitabuldi-fort.glb is {size} bytes, over the 400 kB limit'
L.preview('sitabuldi-fort', cam_loc=(40, 52, 30), target=(0, 0, 13), samples=32)