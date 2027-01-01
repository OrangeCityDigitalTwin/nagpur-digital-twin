"""Orange market stall: wooden counter, striped awning, crates of oranges and a sign board."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

WOOD = L.material('wood', '#8a5a33', roughness=0.8)
WOOD_DARK = L.material('wood-dark', '#5f3d22', roughness=0.85)
STRIPE_A = L.material('stripe-a', '#f97316', roughness=0.6)
STRIPE_B = L.material('stripe-b', '#f6e7d2', roughness=0.6)
ORANGE = L.material('orange', '#f97316', roughness=0.45)
LEAF = L.material('leaf', '#3f7a3a', roughness=0.75)

# Counter and its skirt boards, bevelled once for a soft silhouette.
wood = [
    L.box('counter', (2.4, 1.0, 0.12), (0, 0, 1.0), WOOD),
    L.box('counter-front', (2.4, 0.08, 0.7), (0, 0.5, 0.62), WOOD_DARK),
    L.box('counter-back', (2.4, 0.08, 0.7), (0, -0.5, 0.62), WOOD_DARK),
]
L.join('counter', wood)
legs = [L.box(f'leg-{sx}', (0.12, 0.9, 0.62), (sx * 1.1, 0, 0.31), WOOD_DARK) for sx in (-1, 1)]
posts = [L.box(f'post-{sx}-{sy}', (0.1, 0.1, 2.2), (sx * 1.15, sy * 0.45, 1.1), WOOD) for sx in (-1, 1) for sy in (-1, 1)]
L.join('legs', legs)
L.join('posts', posts)
# Awning: alternating orange and cream stripes, sloped towards the street (+y).
stripe_w = 2.5 / 7
awning_a = []
awning_b = []
for i in range(7):
    x = -1.25 + stripe_w * (i + 0.5)
    (awning_a if i % 2 == 0 else awning_b).append(
        L.box(f'awning-{i}', (stripe_w, 1.5, 0.08), (x, 0.15, 2.3), STRIPE_A if i % 2 == 0 else STRIPE_B,
              rot=(math.radians(-14), 0, 0)))
L.join('awning-a', awning_a)
L.join('awning-b', awning_b)
# Sign board on the front, facing the street.
L.box('sign', (1.6, 0.06, 0.5), (0, 0.52, 1.75), STRIPE_B)
L.box('sign-post', (0.06, 0.06, 0.6), (0, 0.52, 1.4), WOOD_DARK)

# Crates of oranges on the counter and one on the ground.
crate_spots = [(0.0, 0.0, 1.2), (-0.8, 0.15, 1.2), (0.85, -0.2, 0.25)]
crates = []
fruit_light = []
fruit_deep = []
for ci, (cx, cy, cz) in enumerate(crate_spots):
    crates.append(L.box(f'crate-{ci}', (0.7, 0.5, 0.25), (cx, cy, cz + 0.12), WOOD_DARK))
    for i in range(4):
        fx = cx - 0.21 + (i % 2) * 0.42
        fy = cy - 0.12 + (i // 2) * 0.24
        (fruit_light if (ci + i) % 2 == 0 else fruit_deep).append(
            L.sphere(f'crate-fruit-{ci}-{i}', 0.11, (fx, fy, cz + 0.3), ORANGE, segments=6, rings=4))
L.join('crates', crates)
L.join('crate-fruit-light', fruit_light)
L.join('crate-fruit-deep', fruit_deep)
# A leafy sprig in the middle crate for colour.
L.sphere('sprig', 0.14, (0.0, 0.0, 1.5), LEAF, segments=6, rings=4, scale=(1.4, 1.0, 0.6))

size = L.export('orange-market-stall')
assert size <= 55_000, f'orange-market-stall.glb is {size} bytes, over the 55 kB limit'
L.preview('orange-market-stall', cam_loc=(4.2, 4.6, 2.6), target=(0, 0, 1.2))