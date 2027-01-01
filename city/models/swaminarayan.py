"""Swaminarayan Mandir: pink sandstone with many small towers and golden light at night."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

PINK = L.material('pink-sandstone', '#cf9d92', roughness=0.8)
PINK_LIGHT = L.material('pink-light', '#e0b3aa', roughness=0.75)
GOLD = L.material('gold', '#d9a441', roughness=0.35, metallic=0.5)
GLOW = L.material('window-glow', '#ffd9a0', roughness=0.5, emission=1.5)
DARK = L.material('dark', '#4a3a36', roughness=0.7)
HEDGE = L.material('hedge', '#4f6b3f', roughness=0.95)

# Broad base platform: wide enough to swallow the plain tile box this landmark replaces.
L.box('base', (72, 36, 3), (0, 0, 1.5), PINK, bevel_width=0.1, segments=2)
L.box('base-cornice', (74, 38, 0.6), (0, 0, 3.3), PINK_LIGHT, bevel_width=0.05)
# Main hall, 16 m tall so it covers the old 13.3 m box.
L.box('hall', (56, 24, 13), (0, 0, 9.5), PINK, bevel_width=0.12, segments=2)
# Central shikhara: stacked tapering drums with a golden crown and finial.
L.cylinder('shikhara-1', 7.0, 6.0, (0, 0, 19.0), PINK_LIGHT, verts=16)
L.cylinder('shikhara-2', 5.5, 5.0, (0, 0, 24.5), PINK_LIGHT, verts=14)
L.cylinder('shikhara-3', 4.0, 4.0, (0, 0, 29.0), PINK_LIGHT, verts=12)
L.sphere('shikhara-crown', 2.6, (0, 0, 32.0), GOLD, segments=12, rings=8, scale=(1, 1, 1.2))
L.cylinder('shikhara-finial', 0.3, 3.0, (0, 0, 35.0), GOLD, verts=8)
L.sphere('shikhara-light', 0.7, (0, 0, 37.0), GLOW, segments=8, rings=6)
# Many small towers along the roof edges and at the corners.
TOWER_X = (-24, -16, -8, 8, 16, 24)
for ty in (10.0, -10.0):
    for i, x in enumerate(TOWER_X):
        L.cylinder(f'tower-{int(ty)}-{i}', 1.5, 5.0, (x, ty, 18.5), PINK_LIGHT, verts=10)
        L.sphere(f'tower-crown-{int(ty)}-{i}', 1.1, (x, ty, 21.8), GOLD, segments=8, rings=6)
        L.cylinder(f'tower-finial-{int(ty)}-{i}', 0.15, 1.2, (x, ty, 23.0), GOLD, verts=6)
for cx in (-26.0, 26.0):
    for cy in (9.0, -9.0):
        L.cylinder(f'corner-tower-{int(cx)}-{int(cy)}', 1.3, 4.0, (cx, cy, 18.0), PINK_LIGHT, verts=10)
        L.sphere(f'corner-crown-{int(cx)}-{int(cy)}', 1.0, (cx, cy, 20.8), GOLD, segments=8, rings=6)
# Golden windows that glow at night, on the front, back and both sides.
for x in (-21, -14, 14, 21):
    L.box(f'win-front-{x}', (2.4, 0.5, 3.4), (x, 12.2, 8.0), GLOW)
    L.box(f'win-back-{x}', (2.4, 0.5, 3.4), (x, -12.2, 8.0), GLOW)
for y in (-6.0, 6.0):
    L.box(f'win-side-{int(y)}-p', (0.5, 2.4, 3.4), (28.2, y, 8.0), GLOW)
    L.box(f'win-side-{int(y)}-n', (0.5, 2.4, 3.4), (-28.2, y, 8.0), GLOW)
# Entrance portal and the staircase up to the base.
L.box('entrance', (6, 1.5, 7), (0, 12.4, 6.5), DARK, bevel_width=0.08)
for i in range(4):
    L.box(f'step-{i}', (18 - i * 3, 2.4, 0.5), (0, 22.5 - i * 1.3, 0.25 + i * 0.5), PINK_LIGHT, bevel_width=0.03)
# Low hedges around the platform.
L.box('hedge-back', (72, 1.6, 1.2), (0, -19.0, 0.6), HEDGE, bevel_width=0.05)
for sx in (-24.0, 24.0):
    L.box(f'hedge-front-{int(sx)}', (24, 1.6, 1.2), (sx, 19.0, 0.6), HEDGE, bevel_width=0.05)
for sx in (-36.5, 36.5):
    L.box(f'hedge-side-{int(sx)}', (1.6, 32, 1.2), (sx, 0, 0.6), HEDGE, bevel_width=0.05)

size = L.export('swaminarayan')
assert size <= 250_000, f'swaminarayan.glb is {size} bytes, over the 250 kB limit'
L.preview('swaminarayan', cam_loc=(60, 75, 30), target=(0, 10, 12), samples=32)