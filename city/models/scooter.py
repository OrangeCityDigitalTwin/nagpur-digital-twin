"""Scooter with a rider: seated posture, arms bent to the bar, helmet on."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

BODY = L.material('body', '#c94040', roughness=0.35, metallic=0.2)
BLACK = L.material('black', '#20242b', roughness=0.6)
SHIRT = L.material('shirt', '#3b6ea8', roughness=0.6)
PANTS = L.material('pants', '#2b3038', roughness=0.7)
HELMET = L.material('helmet', '#e8e8e8', roughness=0.35, metallic=0.2)
LIGHT = L.material('light', '#fff3d6', roughness=0.3, emission=2.0)

# Wheels, floorboard, rear cowl.
L.cylinder('wheel-rear', 0.24, 0.14, (0, -0.78, 0.24), BLACK, verts=12, rot=(0, math.pi / 2, 0))
L.cylinder('wheel-front', 0.22, 0.12, (0, 0.82, 0.22), BLACK, verts=12, rot=(0, math.pi / 2, 0))
L.box('floorboard', (0.4, 0.85, 0.1), (0, 0.1, 0.42), BODY, bevel_width=0.04)
L.box('cowl', (0.48, 0.85, 0.42), (0, -0.7, 0.52), BODY, bevel_width=0.14, segments=2)
L.box('seat', (0.38, 0.5, 0.13), (0, -0.5, 0.82), BLACK, bevel_width=0.05)
# Front shield and handlebar.
L.box('shield', (0.42, 0.12, 0.55), (0, 0.6, 0.7), BODY, bevel_width=0.06, rot=(math.radians(12), 0, 0))
L.cylinder('handlebar', 0.03, 0.52, (0, 0.55, 0.98), BLACK, verts=8, rot=(0, math.pi / 2, 0))
L.box('headlight', (0.12, 0.08, 0.1), (0, 0.66, 0.92), LIGHT, bevel_width=0.02)
# Rider: pelvis on the seat, torso up, helmet resting on the shoulders.
L.box('rider-pelvis', (0.26, 0.24, 0.16), (0, -0.45, 0.93), PANTS, bevel_width=0.04)
L.box('rider-torso', (0.28, 0.2, 0.4), (0, -0.42, 1.22), SHIRT, bevel_width=0.05, rot=(math.radians(7), 0, 0))
L.sphere('rider-helmet', 0.135, (0, -0.38, 1.56), HELMET, segments=12, rings=8)
L.box('rider-visor', (0.16, 0.07, 0.09), (0, -0.25, 1.56), BLACK)
for sx in (-1, 1):
    # Arm bent at the elbow: upper arm from the shoulder, forearm to the bar grip.
    L.box(f'rider-upperarm-{sx}', (0.08, 0.43, 0.08), (sx * 0.18, -0.2, 1.28), SHIRT, bevel_width=0.02, rot=(math.radians(-22), 0, 0))
    L.box(f'rider-forearm-{sx}', (0.075, 0.58, 0.075), (sx * 0.22, 0.275, 1.1), SHIRT, bevel_width=0.02, rot=(math.radians(-20), 0, 0))
    # Thigh forward along the seat, shin down to the floorboard.
    L.box(f'rider-thigh-{sx}', (0.1, 0.5, 0.11), (sx * 0.11, -0.2, 0.8), PANTS, bevel_width=0.03)
    L.box(f'rider-shin-{sx}', (0.09, 0.11, 0.45), (sx * 0.13, 0.08, 0.55), PANTS, bevel_width=0.03)

size = L.export('scooter')
assert size <= 150_000, f'scooter.glb is {size} bytes, over the 150 kB limit'
L.preview('scooter', cam_loc=(2.4, 2.2, 1.5), target=(0, 0, 0.85))