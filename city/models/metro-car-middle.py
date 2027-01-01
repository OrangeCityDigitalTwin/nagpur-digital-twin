"""Metro middle car: 13 m body with gangways at both ends, no cab."""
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

body_parts = []
glass_parts = []
dark_parts = []
wheel_parts = []
line_parts = []
glow_parts = []
roof_parts = []
door_pos = []
door_neg = []
doorwin_pos = []
doorwin_neg = []
door_glow_pos = []
door_glow_neg = []

# Main body.
body_parts.append(L.box('body', (2.8, 13.0, 2.6), (0, 0, 2.2), BODY, bevel_width=0.35, segments=1))
# Gangway bellows at both ends.
dark_parts.append(L.box('gangway-front', (2.45, 0.6, 2.5), (0, 6.75, 2.2), DARK, bevel_width=0.18))
dark_parts.append(L.box('gangway-back', (2.45, 0.6, 2.5), (0, -6.75, 2.2), DARK, bevel_width=0.18))

# Four double doors per side; window and glow panes between them.
door_ys = (-4.6, -1.6, 1.6, 4.6)
win_ys = ((-5.8, 1.0), (-3.1, 1.6), (0, 1.8), (3.1, 1.6), (5.8, 1.0))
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
    line_parts.append(L.box(f'line-belt-{side}', (0.1, 13.0, 0.85), (s * 1.43, 0, 1.75), LINE))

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

L.join('body', body_parts)
L.join('glasswin', glass_parts)
L.join('dark', dark_parts)
L.join('wheels', wheel_parts)
L.join('line-band', line_parts)
L.join('glowwin', glow_parts)
L.join('roof', roof_parts)
L.join('door-pos', door_pos)
L.join('door-neg', door_neg)
L.join('doorwin-pos', doorwin_pos)
L.join('doorwin-neg', doorwin_neg)
L.join('door-glow-pos', door_glow_pos)
L.join('door-glow-neg', door_glow_neg)

size = L.export('metro-car-middle')
assert size <= 150_000, f'metro-car-middle.glb is {size} bytes, over the 150 kB limit'
L.preview('metro-car-middle', cam_loc=(11, 16, 5.5), target=(0, 2.5, 1.8))