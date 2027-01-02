"""Metro head car with cab: 13 m body, nose towards +Y (front -Z after export).

Boxes that share one material are joined into a single node at the end: the scene
bakes one color per mesh, and fewer nodes keeps the GLB under the size limit.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

BODY = L.material('body', '#e9edf2', roughness=0.3, metallic=0.25)
GLASS = L.material('glass', '#131a24', roughness=0.15, metallic=0.45)
DARK = L.material('dark', '#232830', roughness=0.7)
WHEEL = L.material('wheel', '#15181d', roughness=0.5, metallic=0.3)
LINE = L.material('line', '#b8bec7', roughness=0.4, metallic=0.2)
ROOF = L.material('roof', '#c6cad2', roughness=0.5, metallic=0.2)
GLOW = L.material('glowwarm', '#ffd9a0', roughness=0.4, emission=1.6)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)


body_parts = []
glass_parts = []
dark_parts = []
wheel_parts = []
line_parts = []
glow_parts = []
light_parts = []
roof_parts = []
door_pos = []
door_neg = []
doorwin_pos = []
doorwin_neg = []
door_glow_pos = []
door_glow_neg = []

# Body and smooth nose.
body_parts.append(L.box('body', (2.8, 12.2, 2.6), (0, -0.4, 2.2), BODY, bevel_width=0.35, segments=1))
body_parts.append(L.box('nose', (2.7, 1.9, 2.55), (0, 6.15, 2.2), BODY, bevel_width=0.6, segments=2))
# One large dark windscreen over the whole front, raked back.
glass_parts.append(L.box('windshield', (2.52, 0.24, 1.45), (0, 6.95, 2.72), GLASS, bevel_width=0.06, rot=(math.radians(15), 0, 0)))
# Destination display above the windscreen.
dark_parts.append(L.box('display', (1.8, 0.16, 0.34), (0, 6.9, 3.3), DARK))
# Headlights low on the nose.
light_parts.append(L.box('headlight-l', (0.34, 0.16, 0.24), (-0.82, 7.02, 1.3), LIGHT, bevel_width=0.03))
light_parts.append(L.box('headlight-r', (0.34, 0.16, 0.24), (0.82, 7.02, 1.3), LIGHT, bevel_width=0.03))
# Line-colour band across the front, under the windscreen.
line_parts.append(L.box('line-front', (2.6, 0.3, 0.8), (0, 7.05, 1.75), LINE, bevel_width=0.04))

# Four double doors per side; window and glow panes between them.
door_ys = (-4.9, -2.0, 0.9, 3.8)
win_ys = ((-6.05, 0.8), (-3.45, 1.6), (-0.55, 1.6), (2.4, 1.5))
for side, s in (('l', -1), ('r', 1)):
    for i, y in enumerate(door_ys):
        x = s * 1.46
        panel = L.box(f'door-{side}{i + 1}', (0.16, 1.4, 2.1), (x, y, 2.15), LINE, bevel_width=0.05)
        (door_pos if y < 0 else door_neg).append(panel)
        for w, dy in (('a', -0.33), ('b', 0.33)):
            win = L.box(f'doorwin-{side}{i + 1}{w}', (0.1, 0.55, 0.75), (x + s * 0.06, y + dy, 2.65), GLASS)
            (doorwin_pos if y < 0 else doorwin_neg).append(win)
            glow = L.box(f'door-glow-{side}{i + 1}{w}', (0.08, 0.4, 0.55), (x + s * 0.08, y + dy, 2.65), GLOW)
            (door_glow_pos if y < 0 else door_glow_neg).append(glow)
        # Dark well behind each door: revealed when the door slides open.
        dark_parts.append(L.box(f'doorwell-{side}{i + 1}', (0.14, 1.35, 2.0), (s * 1.38, y, 2.15), DARK))
    for i, (y, ln) in enumerate(win_ys):
        glass_parts.append(L.box(f'window-{side}{i}', (0.1, ln, 0.9), (s * 1.41, y, 2.75), GLASS))
        glow_parts.append(L.box(f'glow-{side}{i}', (0.06, ln - 0.3, 0.6), (s * 1.44, y, 2.75), GLOW))
    # One continuous line-colour beltline along the side, readable from far away.
    line_parts.append(L.box(f'line-belt-{side}', (0.1, 12.2, 0.85), (s * 1.43, -0.4, 1.75), LINE))
    glass_parts.append(L.box(f'cabwin-{side}', (0.1, 1.2, 0.85), (s * 1.41, 5.2, 2.7), GLASS))
    glow_parts.append(L.box(f'glow-cab-{side}', (0.06, 0.95, 0.6), (s * 1.44, 5.2, 2.7), GLOW))

# Skirt, bogies and wheels.
dark_parts.append(L.box('skirt', (2.62, 12.3, 0.5), (0, -0.2, 0.85), DARK, bevel_width=0.12))
for by in (-4.3, 4.3):
    dark_parts.append(L.box(f'bogie-{by}', (2.3, 2.5, 0.5), (0, by, 0.42), DARK, bevel_width=0.08))
    for wx in (-1.04, 1.04):
        for wy in (by - 0.85, by + 0.85):
            wheel_parts.append(L.cylinder(f'wheel-{wx}-{wy}', 0.42, 0.24, (wx, wy, 0.42), WHEEL, verts=10, rot=(0, math.pi / 2, 0)))
# Roof units.
roof_parts.append(L.box('roof-ac1', (2.15, 2.8, 0.26), (0, -1.2, 3.6), ROOF, bevel_width=0.08))
roof_parts.append(L.box('roof-ac2', (1.7, 1.7, 0.24), (0, 2.4, 3.58), ROOF, bevel_width=0.08))
dark_parts.append(L.box('roof-antenna', (0.16, 2.6, 0.14), (0, -4.6, 3.56), DARK))
# Single-arm pantograph reaching the viaduct overhead line: the contact wire runs
# 4.9 m above the deck and the rails sit 0.16 m above it, so the contact bar tops
# out at 4.75 m in car space, just under the wire. Kept low-profile so it clears
# the station canopies on the platforms.
dark_parts.append(L.box('panto-base', (1.6, 1.4, 0.12), (0, 2.6, 3.62), DARK))
dark_parts.append(L.box('panto-arm-lower', (0.1, 0.95, 0.1), (0, 2.9, 3.9), DARK, rot=(math.radians(32), 0, 0)))
dark_parts.append(L.box('panto-arm-upper', (0.1, 0.88, 0.1), (0, 3.675, 4.375), DARK, rot=(math.radians(31), 0, 0)))
dark_parts.append(L.box('panto-contact', (1.7, 0.12, 0.1), (0, 4.1, 4.62), DARK))
# Gangway bellows at the rear.
dark_parts.append(L.box('gangway', (2.45, 0.6, 2.5), (0, -6.75, 2.2), DARK, bevel_width=0.18))

L.join('body', body_parts)
L.join('glasswin', glass_parts)
L.join('dark', dark_parts)
L.join('wheels', wheel_parts)
L.join('line-band', line_parts)
L.join('glowwin', glow_parts)
L.join('headlight', light_parts)
L.join('roof', roof_parts)
L.join('door-pos', door_pos)
L.join('door-neg', door_neg)
L.join('doorwin-pos', doorwin_pos)
L.join('doorwin-neg', doorwin_neg)
L.join('door-glow-pos', door_glow_pos)
L.join('door-glow-neg', door_glow_neg)

size = L.export('metro-car-head')
assert size <= 150_000, f'metro-car-head.glb is {size} bytes, over the 150 kB limit'
L.preview('metro-car-head', cam_loc=(11, 16, 5.5), target=(0, 2.5, 1.8))