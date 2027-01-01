"""Nagpur Junction (DRM office): the colonial railway headquarters with a central clock tower."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

BRICK = L.material('sandstone', '#c9a76e', roughness=0.85)
WHITE = L.material('stone', '#ded6c4', roughness=0.7)
DARK = L.material('glass', '#161d26', roughness=0.3, metallic=0.2)
ROOF = L.material('roof', '#6a747a', roughness=0.6)
GOLD = L.material('gold', '#d9b25a', roughness=0.4, metallic=0.5)
GREEN = L.material('loco-green', '#2e5d3a', roughness=0.5, metallic=0.3)
BLACK = L.material('loco-black', '#23262b', roughness=0.45, metallic=0.35)

# Long building block: 64 m along X, 18 m deep, 15 m tall, front towards +Y (glTF -Z).
L.box('main', (64, 18, 15), (0, 0, 7.5), BRICK, bevel_width=0.1, segments=1)
# Stone plinth and cornice (cornice top raised above the main block top so the
# faces are not coplanar, which renders black).
L.box('plinth', (65, 19, 2), (0, 0, 1), WHITE, bevel_width=0.08)
L.box('cornice', (65, 19, 1), (0, 0, 14.7), WHITE, bevel_width=0.06)
# Arcade of arches along the front, kept shallow so the facade stays flat.
for i in range(10):
    x = -27 + i * 6
    L.box(f'arcade-{i}', (3.4, 0.6, 6.0), (x, 9.0, 3.5), DARK)
# Window rows on the front and back: dark openings with a white sill under each.
for row_z in (8.5, 12.0):
    for i in range(11):
        x = -27.5 + i * 5.5
        L.box(f'win-f-{i}-{row_z}', (2.0, 0.4, 2.4), (x, 9.05, row_z), DARK)
        L.box(f'win-b-{i}-{row_z}', (2.0, 0.4, 2.4), (x, -9.05, row_z), DARK)
        L.box(f'sill-f-{i}-{row_z}', (2.4, 0.5, 0.25), (x, 9.1, row_z - 1.3), WHITE)
        L.box(f'sill-b-{i}-{row_z}', (2.4, 0.5, 0.25), (x, -9.1, row_z - 1.3), WHITE)
# Central clock tower rising above the roof line.
L.box('tower', (10, 12, 26), (0, 0, 13), BRICK, bevel_width=0.08)
L.box('tower-cap', (11, 13, 1.2), (0, 0, 26.4), WHITE, bevel_width=0.08)
# Stepped gable crowning the tower: three shrinking tiers with a gold finial.
L.box('gable-1', (9, 11, 1.4), (0, 0, 27.7), BRICK, bevel_width=0.06)
L.box('gable-2', (6.5, 8.5, 1.4), (0, 0, 29.1), BRICK, bevel_width=0.06)
L.box('gable-3', (4.0, 6.0, 1.3), (0, 0, 30.45), BRICK, bevel_width=0.05)
L.sphere('tower-finial', 0.7, (0, 0, 31.7), GOLD, segments=8, rings=6)
# Name board under the clock: a light plaque on the front face of the tower.
L.box('nameboard', (8.6, 0.4, 1.6), (0, 6.4, 19.5), WHITE, bevel_width=0.04)
# Clock faces on three sides of the tower: front (+Y) and both ends.
for side in ((0, 6.2), (6.2, 0), (-6.2, 0)):
    rot = (math.pi / 2, 0, 0) if side[0] == 0 else (0, math.pi / 2, 0)
    L.cylinder(f'clock-{side[0]}-{side[1]}', 1.6, 0.3, (side[0], side[1], 23.5), WHITE, verts=12, rot=rot)
# Main entrance portal at the front, with a white frame.
L.box('entrance', (4, 0.8, 5), (0, 9.2, 2.5), DARK, bevel_width=0.08)
L.box('entrance-col-l', (0.8, 0.8, 6), (-2.6, 9.2, 3), WHITE, bevel_width=0.05)
L.box('entrance-col-r', (0.8, 0.8, 6), (2.6, 9.2, 3), WHITE, bevel_width=0.05)

# Green-black steam locomotive standing on a short stretch of track in front (+Y).
L.box('track-l', (30, 0.18, 0.25), (0, 14.6, 0.12), DARK)
L.box('track-r', (30, 0.18, 0.25), (0, 17.4, 0.12), DARK)
L.box('loco-frame', (10, 3.0, 1.2), (0, 16, 1.0), BLACK)
L.cylinder('loco-boiler', 1.2, 8.0, (-1.5, 16, 2.4), BLACK, verts=10, rot=(0, math.pi / 2, 0))
L.cylinder('loco-chimney', 0.5, 1.8, (-4.6, 16, 3.9), BLACK, verts=8)
L.sphere('loco-dome', 0.6, (-1.0, 16, 3.6), GREEN, segments=8, rings=6)
L.box('loco-cab', (3.0, 3.2, 3.0), (3.4, 16, 2.9), GREEN)
L.box('loco-cab-roof', (3.6, 3.8, 0.3), (3.4, 16, 4.5), BLACK)
L.box('loco-tender', (4.5, 3.2, 2.6), (7.8, 16, 2.1), GREEN)
L.box('loco-catcher', (1.8, 2.6, 1.8), (-6.4, 16, 1.3), BLACK, rot=(0, -0.45, 0))
for wx in (-4.5, -1.5, 1.5, 3.4, 7.0):
    L.cylinder(f'loco-wheel-{wx}', 0.7, 3.2, (wx, 16, 0.7), BLACK, verts=8, rot=(math.pi / 2, 0, 0))

size = L.export('nagpur-junction')
assert size <= 250_000, f'nagpur-junction.glb is {size} bytes, over the 250 kB limit'
L.preview('nagpur-junction', cam_loc=(40, 58, 26), target=(0, 0, 13), samples=32)