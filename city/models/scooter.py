"""Scooter with rider: step-through frame, seated rider in a helmet."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

RED = L.material('red', '#a4343c', roughness=0.4)
DARK = L.material('dark', '#23282e', roughness=0.7)
SKIN = L.material('skin', '#b98a68', roughness=0.6)
SHIRT = L.material('shirt', '#3f6f8f', roughness=0.6)
HELMET = L.material('helmet', '#e8e4da', roughness=0.3)
CHROME = L.material('chrome', '#b9bec4', roughness=0.35, metallic=0.7)

# Step-through frame: low floorboard, higher rear tail.
L.box('frame', (0.5, 1.0, 0.16), (0, 0.1, 0.42), RED, bevel_width=0.06)
L.box('tail', (0.56, 0.9, 0.5), (0, -0.7, 0.62), RED, bevel_width=0.12)
# Front shield and steering column, raked back.
L.box('shield', (0.56, 0.14, 0.9), (0, 0.68, 0.75), RED, bevel_width=0.06, rot=(math.radians(-18), 0, 0))
L.box('column', (0.14, 0.14, 0.8), (0, 0.8, 1.0), CHROME, rot=(math.radians(-18), 0, 0))
L.box('handlebar', (0.7, 0.1, 0.1), (0, 0.9, 1.32), DARK)
# Seat.
L.box('seat', (0.46, 0.8, 0.14), (0, -0.55, 0.92), DARK, bevel_width=0.05)
# Two wheels.
L.cylinder('wheel-f', 0.26, 0.14, (0, 0.95, 0.26), DARK, verts=10, rot=(0, math.pi / 2, 0))
L.cylinder('wheel-r', 0.26, 0.14, (0, -0.95, 0.26), DARK, verts=10, rot=(0, math.pi / 2, 0))
# Rider as overlapping blocks: torso from seat to shoulder, one wide bar for both arms,
# one block for both thighs and shins. Reads cleanly at miniature scale.
L.box('torso', (0.38, 0.32, 0.75), (0, -0.45, 1.25), SHIRT, bevel_width=0.08, rot=(math.radians(10), 0, 0))
L.box('head', (0.24, 0.24, 0.26), (0, -0.32, 1.72), SKIN, bevel_width=0.06)
L.box('helmet', (0.28, 0.28, 0.16), (0, -0.32, 1.86), HELMET, bevel_width=0.06)
L.box('arms', (0.66, 1.3, 0.12), (0, 0.25, 1.35), SHIRT, bevel_width=0.04, rot=(math.radians(-8), 0, 0))
L.box('thighs', (0.3, 0.5, 0.16), (0, -0.15, 0.85), SHIRT)
L.box('shins', (0.26, 0.14, 0.45), (0, 0.12, 0.6), SHIRT)

size = L.export('scooter')
assert size <= 150_000, f'scooter.glb is {size} bytes, over the 150 kB limit'
L.preview('scooter', cam_loc=(3.6, 4.2, 2.4), target=(0, 0, 0.9))