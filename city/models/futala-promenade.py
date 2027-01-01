"""Futala Lake promenade: a curved stone walk with old iron lamps and a low wall."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

STONE = L.material('stone', '#b8ab97', roughness=0.85)
STONE_DARK = L.material('stone-dark', '#4a4640', roughness=0.8)
IRON = L.material('iron', '#3a3d42', roughness=0.5, metallic=0.4)
LAMP = L.material('lamp-glow', '#ffd9a0', roughness=0.5, emission=2.5)
GRASS = L.material('grass', '#5d7a44', roughness=0.95)
AGAVE = L.material('agave', '#6f8f5a', roughness=0.9)
BENCH = L.material('bench', '#7a5a3a', roughness=0.85)

# A gentle arc of walkway segments; the water side is -Y (the model is placed so
# that side faces the lake), and the land side curves up behind the walk.
N = 15
TOTAL = 56.0
seg = TOTAL / (N - 1) * 1.12
for i in range(N):
    t = (i / (N - 1) - 0.5) * TOTAL
    y = 3.2 * (t / 28.0) ** 2
    slope = math.atan(t / 122.5)
    rot = (0, 0, slope)
    L.box(f'walk-{i}', (seg, 4.5, 0.25), (t, y, 0.125), STONE, bevel_width=0.03, rot=rot)
    # Low wall on the water side, alternating dark and light stones.
    wall = STONE_DARK if i % 2 == 0 else STONE
    L.box(f'wall-{i}', (seg, 0.55, 0.85), (t, y - 2.3, 0.42), wall, bevel_width=0.02, rot=rot)
    # Grassy bank behind the walk.
    L.box(f'grass-{i}', (seg, 3.2, 0.16), (t, y + 3.6, 0.08), GRASS, rot=rot)
    # Old iron lamp posts with two glowing heads, every third segment.
    if i % 3 == 1:
        L.cylinder(f'lamp-post-{i}', 0.11, 3.4, (t, y - 2.3, 2.1), IRON, verts=8)
        L.box(f'lamp-arm-{i}', (1.3, 0.12, 0.12), (t, y - 2.3, 3.6), IRON, rot=rot)
        for j, dx in enumerate((-0.55, 0.55)):
            L.sphere(f'lamp-head-{i}-{j}', 0.22, (t + dx, y - 2.3, 3.45), LAMP, segments=8, rings=6)
    # Agave rosettes on the bank, scattered along the walk.
    if i % 4 == 2 or i % 5 == 3:
        for k in range(4):
            a = k * math.pi / 2 + 0.4
            L.box(f'agave-{i}-{k}', (0.16, 0.16, 1.5),
                  (t + 0.8, y + 3.8, 0.9), AGAVE, rot=(0.45 * math.cos(a), 0.45 * math.sin(a), 0))
    # Two wooden benches on the grass for rest.
    if i in (5, 11):
        L.box(f'bench-seat-{i}', (1.8, 0.5, 0.12), (t, y + 3.4, 0.55), BENCH, rot=rot)
        L.box(f'bench-back-{i}', (1.8, 0.12, 0.5), (t, y + 3.75, 0.8), BENCH, rot=rot)
        for dx in (-0.7, 0.7):
            L.box(f'bench-leg-{i}-{int(dx)}', (0.12, 0.4, 0.4), (t + dx, y + 3.4, 0.3), BENCH, rot=rot)

size = L.export('futala-promenade')
assert size <= 250_000, f'futala-promenade.glb is {size} bytes, over the 250 kB limit'
L.preview('futala-promenade', cam_loc=(30, -34, 16), target=(0, 0, 1), samples=32)