"""Futala Lake promenade: a wide curved walk with a raised striped curb, grass
terraces with shrubs and people, old iron lamps, and the lake with a round deck."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L

L.new_scene()

STONE = L.material('stone', '#b8ab97', roughness=0.85)
STONE_DARK = L.material('stone-dark', '#4a4640', roughness=0.8)
STONE2 = L.material('stone-light', '#c9bfa8', roughness=0.85)
IRON = L.material('iron', '#3a3d42', roughness=0.5, metallic=0.4)
LAMP = L.material('lamp-glow', '#ffd9a0', roughness=0.5, emission=2.5)
GRASS = L.material('grass', '#5d7a44', roughness=0.95)
SHRUB = L.material('shrub', '#4a6b3c', roughness=0.95)
AGAVE = L.material('agave', '#6f8f5a', roughness=0.9)
BENCH = L.material('bench', '#7a5a3a', roughness=0.85)
WATER = L.material('water', '#4a7d99', roughness=0.15, metallic=0.1)
CLOTH = [L.material(f'cloth-{i}', c, roughness=0.85) for i, c in enumerate(
    ('#d94f30', '#3b6ea8', '#e8e4d8', '#4a5560'))]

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
    # Paving alternates two stone tones in bands, hinting at the patterned deck.
    L.box(f'walk-{i}', (seg, 12.0, 0.25), (t, y, 0.125), STONE if (i // 2) % 2 == 0 else STONE2, bevel_width=0.03, rot=rot)
    # Raised striped curb between the walk and the bank, light and dark blocks.
    L.box(f'curb-{i}', (seg, 0.7, 1.0), (t, y + 6.4, 0.5), STONE if i % 2 == 0 else STONE_DARK, bevel_width=0.02, rot=rot)
    # Stepped grass terraces rise behind the curb in coarse steps of three segments.
    if i % 3 == 0:
        L.box(f'terrace-low-{i}', (seg * 3, 3.2, 1.4), (t, y + 8.0, 0.8), GRASS, rot=rot)
        L.box(f'terrace-high-{i}', (seg * 3, 3.2, 3.2), (t, y + 10.6, 1.7), GRASS, rot=rot)
        # Shrubs and agave rosettes planted on the bank, as in the reference photo.
        for k, dx in enumerate((-2.5, 0.5)):
            L.sphere(f'shrub-{i}-{k}', 1.1, (t + dx, y + 10.6, 3.6), SHRUB, segments=8, rings=6, scale=(1.0, 0.8, 0.9))
        if i % 6 == 0:
            for k in range(3):
                a = k * math.pi / 1.5 + 0.4
                L.box(f'agave-{i}-{k}', (0.16, 0.16, 1.4), (t + 2.2, y + 10.4, 3.8), AGAVE, rot=(0.45 * math.cos(a), 0.45 * math.sin(a), 0))
        # A few people on the high terrace, as in the reference photo.
        if i in (3, 9, 12):
            L.box(f'person-body-{i}', (0.5, 0.35, 1.1), (t + 1.2, y + 10.6, 3.85), CLOTH[i % 4], rot=rot)
            L.sphere(f'person-head-{i}', 0.22, (t + 1.2, y + 10.6, 4.62), CLOTH[(i + 2) % 4], segments=8, rings=6)
    # Old iron lamp posts with two glowing heads on the terrace, every third segment.
    if i % 3 == 1:
        L.cylinder(f'lamp-post-{i}', 0.14, 3.4, (t, y + 8.0, 3.2), IRON, verts=8)
        L.box(f'lamp-arm-{i}', (1.6, 0.12, 0.12), (t, y + 8.0, 4.8), IRON, rot=rot)
        for j, dx in enumerate((-0.6, 0.6)):
            L.sphere(f'lamp-head-{i}-{j}', 0.22, (t + dx, y + 8.0, 4.65), LAMP, segments=8, rings=6)
    # Two wooden benches on the walk for rest.
    if i in (5, 11):
        L.box(f'bench-seat-{i}', (1.8, 0.5, 0.12), (t, y + 4.6, 0.55), BENCH, rot=rot)
        L.box(f'bench-back-{i}', (1.8, 0.12, 0.5), (t, y + 4.95, 0.8), BENCH, rot=rot)
        for dx in (-0.7, 0.7):
            L.box(f'bench-leg-{i}-{int(dx)}', (0.12, 0.4, 0.4), (t + dx, y + 4.6, 0.3), BENCH, rot=rot)

# The lake with a low stone parapet at its near edge and a round viewing deck,
# and a continuous retaining wall on the far shore.
L.box('lake', (70, 30, 0.3), (0, -20, 0.15), WATER, bevel_width=0.03)
L.box('parapet', (56, 0.9, 1.2), (0, -6.6, 0.6), STONE, bevel_width=0.03)
L.cylinder('deck-rim', 6.2, 0.35, (16, -9, 0.2), STONE, verts=24)
L.cylinder('deck', 5.5, 0.6, (16, -9, 0.35), STONE2, verts=24)
L.box('far-wall', (70, 1.6, 2.0), (0, -34.5, 1.0), STONE_DARK, bevel_width=0.04)
L.box('far-coping', (70, 2.0, 0.3), (0, -34.5, 2.1), STONE, bevel_width=0.02)

size = L.export('futala-promenade')
assert size <= 400_000, f'futala-promenade.glb is {size} bytes, over the 400 kB landmark limit'
L.preview('futala-promenade', cam_loc=(30, -34, 16), target=(0, 0, 1), samples=32)