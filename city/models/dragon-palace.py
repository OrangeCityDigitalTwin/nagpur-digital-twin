"""Dragon Palace Temple, Kamptee: a white hall under a wide pale blue roof, with steps and a pond."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

WHITE = L.material('white', '#f2efe7', roughness=0.6)
BLUE = L.material('roof-blue', '#a9c6da', roughness=0.5)
DARK = L.material('dark', '#2c3a44', roughness=0.5)
GOLD = L.material('gold', '#d9b25a', roughness=0.4, metallic=0.5)
STONE = L.material('stone', '#cfc6b2', roughness=0.8)
WATER = L.material('water', '#4a7d99', roughness=0.15, metallic=0.1)

# Plinth, steps up to the hall (front towards +Y), and the pond beyond.
L.box('plinth', (40, 30, 1.2), (0, 2, 0.6), STONE, bevel_width=0.05)
for i in range(3):
    L.box(f'step-{i}', (14 - i * 2.4, 2.6, 0.4), (0, 20.5 - i * 1.3, 0.2 + i * 0.4), STONE, bevel_width=0.03)
# Main white hall with a wide pale blue hipped roof.
L.box('hall', (34, 22, 12), (0, 0, 7.2), WHITE, bevel_width=0.12, segments=2)
for side in (-1, 1):
    L.box(f'roof-slope-{side}', (38, 13, 0.6), (0, side * 5.9, 14.6), BLUE, bevel_width=0.05, rot=(-side * 0.3, 0, 0))
L.box('roof-ridge', (38.5, 2, 0.9), (0, 0, 16.4), BLUE, bevel_width=0.04)
L.sphere('roof-finial', 0.6, (0, 0, 17.3), GOLD, segments=10, rings=8)
for sx in (-18.8, 18.8):
    L.sphere(f'roof-corner-finial-{int(sx)}', 0.45, (sx, 0, 15.6), GOLD, segments=8, rings=6)
# Front: dark entrance and a row of arched windows.
L.box('entrance', (5, 1.2, 6.5), (0, 11.2, 4.45), DARK, bevel_width=0.06)
for i, x in enumerate((-12.5, -6.5, 6.5, 12.5)):
    L.box(f'winwin-{i}', (2.6, 0.6, 3.6), (x, 11.1, 3.0), DARK)
    L.box(f'winlintel-{i}', (3.0, 0.7, 0.5), (x, 11.1, 5.0), DARK)
# Side windows, plain rectangles on the east and west walls.
for sx in (-17.1, 17.1):
    for j, y in enumerate((-6.0, 0.0, 6.0)):
        L.box(f'sidewin-{int(sx)}-{j}', (0.6, 2.2, 3.2), (sx, y, 3.6), DARK, bevel_width=0.03)
# Pond with a stone rim in front of the steps.
L.box('pond-rim', (20, 10, 0.25), (0, 26, 0.12), STONE, bevel_width=0.04)
L.box('pond-water', (18, 8, 0.3), (0, 26, 0.15), WATER, bevel_width=0.03)
# Low compound wall with a gate, an approach path and four corner trees so the
# temple reads as a walled site rather than a box alone in an empty lot.
GREEN = L.material('tree', '#31513a', roughness=0.9)
TRUNK = L.material('trunk', '#5a4632', roughness=0.9)
L.box('wall-back', (52, 1.2, 1.6), (0, -16, 0.8), STONE, bevel_width=0.04)
for sx in (-26, 26):
    L.box(f'wall-side-{int(sx)}', (1.2, 50, 1.6), (sx, 9, 0.8), STONE, bevel_width=0.04)
for sx in (-14, 14):
    L.box(f'wall-front-{int(sx)}', (18, 1.2, 1.6), (sx, 34, 0.8), STONE, bevel_width=0.04)
for sx in (-5.5, 5.5):
    L.box(f'gate-post-{int(sx)}', (1.5, 1.5, 3.2), (sx, 34, 1.6), STONE, bevel_width=0.05)
L.box('approach-path', (6, 14, 0.12), (0, 41, 0.06), STONE, bevel_width=0.03)
for tx, ty in ((-20, -10), (20, -10), (-20, 26), (20, 26)):
    L.cylinder(f'tree-trunk-{int(tx)}-{int(ty)}', 0.3, 3.0, (tx, ty, 1.5), TRUNK, verts=8)
    L.sphere(f'tree-top-{int(tx)}-{int(ty)}', 2.2, (tx, ty, 4.2), GREEN, segments=10, rings=8, scale=(0.85, 0.85, 1.3))

size = L.export('dragon-palace')
assert size <= 250_000, f'dragon-palace.glb is {size} bytes, over the 250 kB limit'
L.preview('dragon-palace', cam_loc=(42, 48, 22), target=(0, 6, 6), samples=32)