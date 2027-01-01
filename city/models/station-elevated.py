"""Elevated metro station: platform slab, canopy on columns, light strip, stair towers."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

CONCRETE = L.material('concrete', '#c9c6bd', roughness=0.85)
STEEL = L.material('steel', '#8f979e', roughness=0.45, metallic=0.6)
GLASS = L.material('glass', '#27333d', roughness=0.15, metallic=0.4)
DARK = L.material('dark', '#3a4048', roughness=0.7)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)
SAFETY = L.material('safety', '#e8c338', roughness=0.6)

# Platform slab, top surface at z=0.
L.box('platform', (9.5, 46, 1.2), (0, 0, -0.6), CONCRETE, bevel_width=0.12)
# Tactile safety strips along both platform edges.
L.box('safety-l', (0.4, 45.5, 0.06), (-4.0, 0, 0.03), SAFETY)
L.box('safety-r', (0.4, 45.5, 0.06), (4.0, 0, 0.03), SAFETY)
# Canopy roof on centre columns.
L.box('canopy', (11.5, 36, 0.5), (0, 0, 4.6), CONCRETE, bevel_width=0.15)
for i, y in enumerate((-14, -4.5, 4.5, 14)):
    L.box(f'column-{i}', (0.55, 0.55, 4.4), (0, y, 2.2), STEEL, bevel_width=0.06)
# Light strip under the canopy.
L.box('lightstrip', (0.35, 34, 0.12), (0, 0, 4.28), LIGHT)
# Platform screen barriers with door gaps, and a fascia band above them.
for side in (-1, 1):
    for i, y in enumerate((-18, -10.8, -3.6, 3.6, 10.8, 18)):
        L.box(f'barrier-{side}-{i}', (0.15, 6.4, 3.4), (4.3 * side, y, 1.7), GLASS)
    L.box(f'fascia-{side}', (0.5, 44, 0.6), (4.3 * side, 0, 3.6), CONCRETE, bevel_width=0.08)
# Stair / lift towers at both ends, reaching down to street level.
for i, y in enumerate((-26.5, 26.5)):
    L.box(f'tower-{i}', (5.0, 7.0, 12.0), (0, y, -6.0), CONCRETE, bevel_width=0.12)
    # Door flush on the outer tower face; top kept below the platform top so no
    # two faces end up coplanar (Cycles renders coplanar faces black).
    L.box(f'towerdoor-{i}', (2.4, 0.2, 2.6), (0, y + (3.5 if y < 0 else -3.5), -1.4), DARK)

size = L.export('station-elevated')
assert size <= 400_000, f'station-elevated.glb is {size} bytes, over the 400 kB limit'
L.preview('station-elevated', cam_loc=(22, -34, 11), target=(0, -2, 1.5), samples=24)