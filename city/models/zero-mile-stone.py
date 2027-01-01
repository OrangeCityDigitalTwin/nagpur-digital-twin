"""Zero Mile Stone, Nagpur: the small British survey stone on a stepped platform."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

STONE = L.material('stone', '#9d9278', roughness=0.85)
BRONZE = L.material('bronze', '#6f5a3a', roughness=0.5, metallic=0.6)

# Stepped platform, three tiers so the monument reads from a distance.
L.box('step-lower', (5.2, 4.2, 0.4), (0, 0, 0.2), STONE, bevel_width=0.05)
L.box('step-mid', (4.4, 3.4, 0.4), (0, 0, 0.6), STONE, bevel_width=0.05)
L.box('step-upper', (3.6, 2.6, 0.4), (0, 0, 1.0), STONE, bevel_width=0.04)
# The tapered survey stone itself, front towards +Y (glTF -Z), raised on the tiers.
L.cylinder('pillar', 0.4, 2.4, (0, 0, 2.4), STONE, verts=8, bevel_width=0.03)
L.cylinder('pillar-cap', 0.28, 0.5, (0, 0, 3.85), STONE, verts=8, bevel_width=0.02)
# A small bronze plaque on the front face.
L.box('plaque', (0.5, 0.08, 0.4), (0, 0.36, 2.4), BRONZE, bevel_width=0.02)
# Two stone lamps at the plaza corners, glowing warm at night.
LAMP = L.material('lamp-glow', '#ffd9a0', roughness=0.5, emission=2.0)
for lx, ly in ((-6.0, -1.0), (18.0, 11.0)):
    L.cylinder(f'lamp-post-{int(lx)}', 0.14, 3.2, (lx, ly, 1.6), STONE, verts=8)
    L.sphere(f'lamp-head-{int(lx)}', 0.3, (lx, ly, 3.4), LAMP, segments=8, rings=6)
# Low ring wall around the platform, each stone turned to face the tangent.
for i in range(10):
    a = math.pi * 2 * i / 10
    L.box(f'ring-{i}', (0.55, 0.4, 0.8), (3.1 * math.cos(a), 2.5 * math.sin(a), 0.4), STONE, bevel_width=0.04, rot=(0, 0, a + math.pi / 2))

# Plaza slab tying the pillar and the horse group together.
L.box('plaza', (26, 14, 0.15), (6, 5, 0.075), STONE, bevel_width=0.03)
# Group of four tan horse figures rearing and galloping beside the pillar.
HORSE = L.material('horse', '#9a7a55', roughness=0.8)

def horse(name, x, y, yaw):
    c, s = math.cos(yaw), math.sin(yaw)
    def P(lx, ly, z):
        return (x + lx * c - ly * s, y + lx * s + ly * c, z)
    L.box(f'{name}-body', (2.0, 0.7, 0.9), P(0, 0, 1.55), HORSE, bevel_width=0.05, rot=(0, 0, yaw))
    L.box(f'{name}-neck', (0.55, 0.45, 1.3), P(1.2, 0, 2.1), HORSE, bevel_width=0.04, rot=(0, -0.6, yaw))
    L.box(f'{name}-head', (0.85, 0.4, 0.45), P(1.75, 0, 2.75), HORSE, bevel_width=0.04, rot=(0, -0.15, yaw))
    L.box(f'{name}-tail', (0.2, 0.2, 0.9), P(-1.05, 0, 1.6), HORSE, bevel_width=0.03, rot=(0, 0.5, yaw))
    for j, (lx, ly) in enumerate(((-0.75, -0.24), (-0.75, 0.24), (0.75, -0.24), (0.75, 0.24))):
        L.box(f'{name}-leg-{j}', (0.22, 0.22, 1.1), P(lx, ly, 0.55), HORSE, bevel_width=0.03, rot=(0, 0, yaw))

horse('horse-a', 4.5, 8.5, 0.35)
horse('horse-b', 8.0, 10.0, -0.2)
horse('horse-c', 11.5, 7.5, 2.9)
horse('horse-d', 15.0, 9.5, 0.1)

size = L.export('zero-mile-stone')
assert size <= 250_000, f'zero-mile-stone.glb is {size} bytes, over the 250 kB limit'
L.preview('zero-mile-stone', cam_loc=(26, 24, 11), target=(5, 4, 2), samples=32)