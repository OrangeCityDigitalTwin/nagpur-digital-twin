"""Zero Mile Stone, Nagpur: the small British survey stone on a stepped platform."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

STONE = L.material('stone', '#9d9278', roughness=0.85)
BRONZE = L.material('bronze', '#6f5a3a', roughness=0.5, metallic=0.6)

# Stepped platform.
L.box('step-lower', (4.6, 3.6, 0.35), (0, 0, 0.175), STONE, bevel_width=0.05)
L.box('step-upper', (3.6, 2.6, 0.3), (0, 0, 0.5), STONE, bevel_width=0.04)
# The tapered survey stone itself, front towards +Y (glTF -Z).
L.cylinder('pillar', 0.34, 1.7, (0, 0, 1.5), STONE, verts=8, bevel_width=0.03)
L.cylinder('pillar-cap', 0.24, 0.5, (0, 0, 2.45), STONE, verts=8, bevel_width=0.02)
# A small bronze plaque on the front face.
L.box('plaque', (0.5, 0.08, 0.34), (0, 0.31, 1.5), BRONZE, bevel_width=0.02)
# Low ring wall around the platform, each stone turned to face the tangent.
for i in range(10):
    a = math.pi * 2 * i / 10
    L.box(f'ring-{i}', (0.55, 0.4, 0.8), (3.1 * math.cos(a), 2.5 * math.sin(a), 0.4), STONE, bevel_width=0.04, rot=(0, 0, a + math.pi / 2))

size = L.export('zero-mile-stone')
assert size <= 400_000, f'zero-mile-stone.glb is {size} bytes, over the 400 kB limit'
L.preview('zero-mile-stone', cam_loc=(5.5, 7.5, 3.5), target=(0, 0, 1.4), samples=32)