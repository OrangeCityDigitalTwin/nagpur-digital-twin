"""Orange tree of Nagpur: tapered trunk, round canopy and fruit hanging in it."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

BARK = L.material('bark', '#6b4a2f', roughness=0.85)
LEAF = L.material('leaf', '#3f7a3a', roughness=0.75)
LEAF_DARK = L.material('leaf-dark', '#2f5c2c', roughness=0.8)
ORANGE = L.material('orange', '#f97316', roughness=0.45)
ORANGE_DEEP = L.material('orange-deep', '#e2580a', roughness=0.5)

# Trunk: two stacked tapered cylinders so the silhouette is not a plain pipe.
trunk = [
    L.cylinder('trunk-low', 0.26, 1.6, (0, 0, 0.8), BARK, verts=8),
    L.cylinder('trunk-up', 0.18, 1.4, (0.06, 0, 2.1), BARK, verts=8, rot=(0.0, 0.12, 0.0)),
    L.cylinder('branch', 0.08, 1.1, (0.45, 0, 2.6), BARK, verts=6, rot=(0.0, 0.9, 0.0)),
]
L.join('trunk', trunk)

# Canopy: three overlapping spheres, light on top and dark below.
canopy = [
    L.sphere('canopy-main', 1.5, (0, 0, 3.4), LEAF, segments=10, rings=6, scale=(1.0, 1.0, 0.85)),
    L.sphere('canopy-top', 0.9, (-0.35, -0.2, 4.1), LEAF, segments=8, rings=5, scale=(1.0, 1.0, 0.75)),
]
L.join('canopy', canopy)
L.sphere('canopy-side', 1.0, (0.85, 0.25, 3.0), LEAF_DARK, segments=8, rings=5, scale=(1.0, 1.0, 0.8))

# Fruit: small spheres sitting ON the canopy surface so the orange dots read from the street.
FRUIT_R = 0.18
fruits = []
for k in range(9):
    theta = k * 0.72 + 0.4
    phi = -0.45 - 0.4 * (k % 3)
    d = (math.cos(phi) * math.cos(theta), math.cos(phi) * math.sin(theta), math.sin(phi))
    p = (d[0] * (1.5 + FRUIT_R * 0.6), d[1] * (1.5 + FRUIT_R * 0.6), 3.4 + d[2] * (1.275 + FRUIT_R * 0.6))
    fruits.append(L.sphere(f'fruit-{k}', FRUIT_R, p, ORANGE if k % 2 == 0 else ORANGE_DEEP, segments=6, rings=4))
for k in range(2):
    theta = k * 2.4 + 0.9
    p = (0.85 + math.cos(theta) * 1.06, 0.25 + math.sin(theta) * 1.06, 3.0 - 0.25 + k * 0.35)
    fruits.append(L.sphere(f'fruit-side-{k}', FRUIT_R, p, ORANGE if k == 0 else ORANGE_DEEP, segments=6, rings=4))
L.join('fruit-light', [f for i, f in enumerate(fruits) if i % 2 == 0])
L.join('fruit-deep', [f for i, f in enumerate(fruits) if i % 2 == 1])

size = L.export('orange-tree')
assert size <= 50_000, f'orange-tree.glb is {size} bytes, over the 50 kB limit'
L.preview('orange-tree', cam_loc=(6.5, -6.0, 4.2), target=(0, 0, 2.4))