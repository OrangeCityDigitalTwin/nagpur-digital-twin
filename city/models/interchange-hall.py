"""The Sitabuldi interchange hall: a 24 m stone and glass hall that wraps the blank
tile block beside the station, with a west entrance, glass curtain wall, canopy and
a lit sign band. The name board is added at runtime in props.ts."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

STONE = L.material('stone', '#c8b096', roughness=0.8)
STONE_LIGHT = L.material('stone-light', '#d8d2c4', roughness=0.75)
STEEL = L.material('steel', '#8f979e', roughness=0.45, metallic=0.6)
DARK = L.material('dark', '#47505a', roughness=0.7)
# Warm lit interior glass: reads as glowing at night, tinted glass by day.
GLASS = L.material('hallglass', '#27404a', roughness=0.15, metallic=0.3, emission=0.35)
SIGN = L.material('sign', '#ffd9a0', roughness=0.4, emission=1.6)

# Main volume: 26 x 36 x 24 m, wrapping the 22.9 m tile block inside it.
L.box('hall-body', (26, 36, 24), (0, 0, 12), STONE, bevel_width=0.25)
# Parapet band at the roof line.
L.box('hall-parapet', (26.4, 36.4, 0.8), (0, 0, 24.2), DARK, bevel_width=0.1)
# Rooftop mechanical deck: walkway strips, HVAC units, skylights, a plant room and a
# cooling tower, so the broad roof reads as working infrastructure from above.
L.box('roof-walkway-a', (24, 2.2, 0.15), (0, 0, 24.7), STONE_LIGHT)
L.box('roof-walkway-b', (2.2, 34, 0.15), (4, 0, 24.7), STONE_LIGHT)
L.box('hvac-a', (3.2, 2.2, 1.6), (-8, 12, 25.4), STEEL, bevel_width=0.08)
L.box('hvac-b', (2.6, 2.0, 1.3), (-3, -13, 25.3), STEEL, bevel_width=0.08)
L.box('hvac-c', (3.0, 2.4, 1.8), (8, 8, 25.5), STEEL, bevel_width=0.08)
L.box('hvac-d', (2.4, 2.0, 1.2), (9, -9, 25.2), STEEL, bevel_width=0.08)
L.box('skylight-a', (10, 2.4, 0.5), (-4, 4, 24.9), GLASS)
L.box('skylight-b', (8, 2.0, 0.5), (5, -4, 24.9), GLASS)
L.box('plant-room', (4, 3, 2.6), (0, 14, 25.9), STONE, bevel_width=0.1)
L.cylinder('cooling-tower', 1.6, 2.2, (-9, -8, 25.7), DARK, verts=12)
L.cylinder('cooling-rim', 1.7, 0.3, (-9, -8, 26.9), STEEL, verts=12)
# West curtain wall and entrance portal, facing the station.
L.box('curtain-wall', (0.6, 30, 15), (-13.2, 0, 9.5), GLASS)
L.box('entrance-portal', (1.2, 9, 5.5), (-13.3, 0, 2.75), DARK)
L.box('door-l', (0.5, 1.6, 3.2), (-13.7, -1.0, 1.6), GLASS)
L.box('door-r', (0.5, 1.6, 3.2), (-13.7, 1.0, 1.6), GLASS)
# Canopy on two steel columns, with a lit sign band above the doors.
L.box('canopy', (5, 12, 0.5), (-15.5, 0, 6.2), STONE_LIGHT, bevel_width=0.1)
L.box('canopy-column-l', (0.35, 0.35, 6), (-17.6, -5.2, 3.1), STEEL)
L.box('canopy-column-r', (0.35, 0.35, 6), (-17.6, 5.2, 3.1), STEEL)
L.box('sign-band', (1.0, 11, 1.4), (-13.6, 0, 7.6), SIGN)
# Vertical fins give the west facade rhythm.
for i, y in enumerate((-12, -6, 6, 12)):
    L.box(f'fin-{i}', (0.5, 0.5, 16), (-13.3, y, 9), STONE_LIGHT, bevel_width=0.06)
# East face: the long wall beside the station gets its own entrance, glass
# curtain, grand stair and escalator, so it never reads as blank stone.
L.box('curtain-east', (0.6, 28, 8), (13.2, 0, 12), GLASS)
L.box('portal-east', (1.2, 9, 5.5), (13.3, 0, 2.75), DARK)
L.box('door-east-l', (0.5, 1.6, 3.2), (13.7, -1.0, 1.6), GLASS)
L.box('door-east-r', (0.5, 1.6, 3.2), (13.7, 1.0, 1.6), GLASS)
# Raised porch in front of the portal, reached by a grand stair and escalator.
L.box('porch-east', (4, 12, 2.4), (15.5, 0, 1.2), STONE_LIGHT, bevel_width=0.1)
for i in range(6):
    L.box(f'step-east-{i}', (0.8, 12, 0.4), (17.9 + i * 0.8, 0, 2.2 - i * 0.4), STONE_LIGHT, bevel_width=0.04)
L.box('escalator-east', (8.4, 1.6, 0.5), (19.6, -4.6, 1.5), STEEL, rot=(0, math.radians(-17), 0))
L.box('escalator-rail-l', (8.6, 0.15, 1.1), (19.6, -5.5, 2.1), STEEL, rot=(0, math.radians(-17), 0))
L.box('escalator-rail-r', (8.6, 0.15, 1.1), (19.6, -3.7, 2.1), STEEL, rot=(0, math.radians(-17), 0))
# Window bands on the side faces.
L.box('window-north-a', (20, 0.3, 1.4), (0, 18.2, 8), GLASS)
L.box('window-north-b', (20, 0.3, 1.4), (0, 18.2, 15), GLASS)
L.box('window-south-a', (20, 0.3, 1.4), (0, -18.2, 8), GLASS)
L.box('window-south-b', (20, 0.3, 1.4), (0, -18.2, 15), GLASS)
# Paved forecourt and two planters at the entrance.
L.box('forecourt', (8, 16, 0.12), (-17, 0, 0.06), STONE_LIGHT)
L.box('planter-l', (2, 2, 0.8), (-16, -6, 0.4), STONE, bevel_width=0.08)
L.box('planter-r', (2, 2, 0.8), (-16, 6, 0.4), STONE, bevel_width=0.08)

size = L.export('interchange-hall')
assert size <= 250_000, f'interchange-hall.glb is {size} bytes, over the 250 kB limit'
L.preview('interchange-hall', cam_loc=(-42, -34, 20), target=(0, 0, 10), samples=24)