"""Fruit cart on two big wheels: basket of oranges, parasol and a handle to push it."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

WOOD = L.material('wood', '#96683c', roughness=0.8)
WOOD_DARK = L.material('wood-dark', '#63422a', roughness=0.85)
METAL = L.material('metal', '#8f979e', roughness=0.4, metallic=0.6)
ORANGE = L.material('orange', '#f97316', roughness=0.45)
ORANGE_DEEP = L.material('orange-deep', '#e2580a', roughness=0.5)
CANOPY = L.material('canopy', '#f97316', roughness=0.55)
CANOPY_IN = L.material('canopy-in', '#f6e7d2', roughness=0.55)

# Two big wheels with hubs, joined into one node.
wheels = []
for sx in (-1, 1):
    wheels.append(L.cylinder(f'wheel-{sx}', 0.55, 0.1, (sx * 0.72, 0, 0.55), WOOD_DARK, verts=12, rot=(0, math.pi / 2, 0)))
    wheels.append(L.cylinder(f'hub-{sx}', 0.12, 0.14, (sx * 0.74, 0, 0.55), METAL, verts=8, rot=(0, math.pi / 2, 0)))
L.join('wheels', wheels)

# Cart body: floor, side boards, front and back boards, push handle.
body = [
    L.box('floor', (1.3, 1.6, 0.1), (0, 0, 0.78), WOOD),
    L.box(f'side--1', (0.08, 1.6, 0.5), (-0.65, 0, 1.05), WOOD),
    L.box('side-1', (0.08, 1.6, 0.5), (0.65, 0, 1.05), WOOD),
    L.box('front', (1.3, 0.08, 0.5), (0, 0.8, 1.05), WOOD),
    L.box('back', (1.3, 0.08, 0.4), (0, -0.8, 1.0), WOOD),
    L.cylinder('handle', 0.04, 1.1, (0, -1.15, 1.0), WOOD_DARK, verts=8, rot=(math.radians(70), 0, 0)),
]
L.join('body', body)

# Parasol: a flat canopy on a pole, orange outside and cream inside.
L.cylinder('pole', 0.04, 1.5, (0.35, -0.3, 1.9), METAL, verts=8)
L.cylinder('canopy', 1.1, 0.16, (0.35, -0.3, 2.6), CANOPY, verts=10)
L.cylinder('canopy-in', 0.95, 0.1, (0.35, -0.3, 2.5), CANOPY_IN, verts=10)

# Two baskets of oranges on the cart.
crates = [
    L.box('basket-1', (0.55, 0.55, 0.22), (-0.25, 0.3, 0.95), WOOD_DARK, bevel_width=0.02),
    L.box('basket-2', (0.5, 0.5, 0.2), (0.3, -0.35, 0.92), WOOD_DARK, bevel_width=0.02),
]
L.join('crates', crates)
spot = [(-0.4, 0.15, 1.1), (-0.1, 0.35, 1.1), (-0.3, 0.5, 1.1), (0.15, -0.2, 1.05), (0.4, -0.45, 1.05), (0.2, -0.55, 1.05)]
fruit_light = []
fruit_deep = []
for i, (fx, fy, fz) in enumerate(spot):
    (fruit_light if i % 2 == 0 else fruit_deep).append(
        L.sphere(f'fruit-{i}', 0.12, (fx, fy, fz), ORANGE if i % 2 == 0 else ORANGE_DEEP, segments=6, rings=4))
L.join('fruit-light', fruit_light)
L.join('fruit-deep', fruit_deep)

size = L.export('fruit-cart')
assert size <= 45_000, f'fruit-cart.glb is {size} bytes, over the 45 kB limit'
L.preview('fruit-cart', cam_loc=(3.4, 3.6, 2.4), target=(0, 0, 1.3))