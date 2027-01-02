"""A viaduct deck segment: slab, parapets, rails, overhead line, and one stretchable pier."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L
import bpy

CONCRETE = L.material('concrete', '#d5ccbb', roughness=0.85)
STEEL = L.material('steel', '#8f979e', roughness=0.45, metallic=0.6)
# The line colour band along the deck edge: the scene tints meshes named stripe*
# with the line colour, so the viaduct reads as orange or aqua from afar.
LINE = L.material('line', '#b8bec7', roughness=0.4, metallic=0.2)
# The light-blue pier head band of the real viaduct photos.
PIER_HEAD = L.material('pier-head', '#a9c6d8', roughness=0.5)

# Deck slab, top surface at z=0.
L.box('deck', (8.6, 30, 1.4), (0, 0, -0.7), CONCRETE, bevel_width=0.15)
# Parapets both sides, with the line-colour band on their top edge.
L.box('parapet-l', (0.45, 30, 1.1), (-4.05, 0, 0.55), CONCRETE, bevel_width=0.08)
L.box('parapet-r', (0.45, 30, 1.1), (4.05, 0, 0.55), CONCRETE, bevel_width=0.08)
L.box('stripe-l', (0.5, 30, 0.22), (-4.05, 0, 1.2), LINE, bevel_width=0.04)
L.box('stripe-r', (0.5, 30, 0.22), (4.05, 0, 1.2), LINE, bevel_width=0.04)
# Rails, lifted 2 cm so their base never sits coplanar with the deck top.
L.box('rail-l', (0.14, 30, 0.16), (-0.75, 0, 0.10), STEEL)
L.box('rail-r', (0.14, 30, 0.16), (0.75, 0, 0.10), STEEL)
# Sleepers under the rails: without them the deck reads as one smooth slab, but
# dark 2 m ticks read as a ruler at a distance. Softer grey, narrower and every
# 2.5 m so the deck keeps its texture without the contrast.
SLEEPER = L.material('sleeper', '#9a938a', roughness=0.8)
for i in range(12):
    L.box(f'sleeper-{i}', (1.9, 0.2, 0.09), (0, -13.75 + i * 2.5, 0.05), SLEEPER)
# Overhead line: a mast on the left parapet, a cantilever arm reaching over the
# track, and the contact wire strung along the deck. Deck segments are placed
# every <=30 m, so consecutive wires overlap and read as one continuous line.
# The wire clears the train roof (top at 3.73 + 0.16 rail rise) and passes
# under the station canopy (springing 1.1 m above the deck).
# A 5 cm wire is sub-pixel beyond a few metres, so the electrification never read:
# the wire is thicker and hangs from droppers under the raised arm, the way a real
# cantilever carries it, so the line is visible from the street and the ride camera.
L.box('ole-mast', (0.16, 0.16, 4.2), (-3.9, -7.5, 3.1), STEEL)
L.box('ole-arm', (4.4, 0.12, 0.12), (-1.8, -7.5, 5.0), STEEL)
L.box('ole-wire', (0.09, 30, 0.07), (0, 0, 4.9), STEEL)
for i, dx in enumerate((-3.4, -2.2, -1.0)):
    L.box(f'ole-drop-{i}', (0.05, 0.05, 0.22), (dx, -7.5, 4.94), STEEL)
# Pier column, origin at the deck underside so the scene can stretch it downward.
pier = L.box('pier', (3.2, 3.2, 12), (0, 0, -7.4), CONCRETE, bevel_width=0.1)
bpy.context.scene.cursor.location = (0, 0, -1.4)
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
cap = L.box('pier-cap', (5.6, 5.6, 1.6), (0, 0, -12.6), CONCRETE, bevel_width=0.12)
cap.parent = pier
# Light-blue pier head band, just under the deck (not parented: it must not stretch).
L.box('pier-head', (3.6, 3.6, 1.2), (0, 0, -2.0), PIER_HEAD, bevel_width=0.08)

size = L.export('pier-deck')
assert size <= 400_000, f'pier-deck.glb is {size} bytes, over the 400 kB limit'
# No ground plane: it would hide the pier, which only makes sense in the city scene.
L.preview('pier-deck', cam_loc=(24, -30, 6), target=(0, 0, -5), samples=24, ground=False)