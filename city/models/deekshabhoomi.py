"""Deekshabhoomi, Nagpur: the great white Buddhist stupa with its golden spire."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

WHITE = L.material('white', '#f4f1e6', roughness=0.55)
GOLD = L.material('gold', '#d9a441', roughness=0.35, metallic=0.5)
BASE = L.material('base', '#cfc9ba', roughness=0.7)
DARK = L.material('dark', '#3d4348', roughness=0.6)

# Stepped circular plinth.
L.cylinder('plinth-outer', 17, 1.2, (0, 0, 0.6), BASE, verts=28)
L.cylinder('plinth-inner', 14.5, 1.0, (0, 0, 1.7), WHITE, verts=28)
# Colonnade: 24 slim columns around the plaza edge.
for i in range(24):
    a = math.pi * 2 * i / 24
    L.box(f'column-{i}', (0.9, 0.9, 5.5), (15.7 * math.cos(a), 15.7 * math.sin(a), 4.95), WHITE, bevel_width=0.05)
L.cylinder('colonnade-ring', 15.9, 0.5, (0, 0, 7.9), WHITE, verts=28)
# Drum lifting the dome above the colonnade line, front towards +Y.
L.cylinder('drum', 11.5, 3.0, (0, 0, 3.7), WHITE, verts=28)
# The great dome, slightly flattened.
L.sphere('dome', 10.5, (0, 0, 5.0), WHITE, segments=28, rings=16, scale=(1.0, 1.0, 0.75))
# Golden spire: stacked tapering drums into a finial ball.
L.cylinder('spire-base', 1.8, 1.4, (0, 0, 12.6), GOLD, verts=12)
L.cylinder('spire-1', 1.3, 1.4, (0, 0, 14.0), GOLD, verts=12)
L.cylinder('spire-2', 0.9, 1.4, (0, 0, 15.4), GOLD, verts=10)
L.cylinder('spire-3', 0.55, 1.2, (0, 0, 16.7), GOLD, verts=10)
L.sphere('finial', 0.5, (0, 0, 17.8), GOLD, segments=10, rings=8)
# Dark entrance portal on the front (+Y) side, protruding past the drum, with a white frame.
L.box('portal-frame', (6.0, 1.8, 5.6), (0, 11.5, 2.8), WHITE, bevel_width=0.08)
L.box('portal', (4.2, 1.6, 4.6), (0, 11.5, 2.3), DARK, bevel_width=0.1)

size = L.export('deekshabhoomi')
assert size <= 400_000, f'deekshabhoomi.glb is {size} bytes, over the 400 kB limit'
L.preview('deekshabhoomi', cam_loc=(38, 36, 18), target=(0, 0, 8), samples=32)