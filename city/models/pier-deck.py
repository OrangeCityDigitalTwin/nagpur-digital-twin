"""A viaduct deck segment: slab, parapets, rails, OLE mast, and one stretchable pier."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _lib as L
import bpy

CONCRETE = L.material('concrete', '#c9c6bd', roughness=0.85)
STEEL = L.material('steel', '#8f979e', roughness=0.45, metallic=0.6)
DARK = L.material('dark', '#3a4048', roughness=0.7)

# Deck slab, top surface at z=0.
L.box('deck', (8.6, 30, 1.4), (0, 0, -0.7), CONCRETE, bevel_width=0.15)
# Parapets both sides.
L.box('parapet-l', (0.45, 30, 1.1), (-4.05, 0, 0.55), CONCRETE, bevel_width=0.08)
L.box('parapet-r', (0.45, 30, 1.1), (4.05, 0, 0.55), CONCRETE, bevel_width=0.08)
# Rails, lifted 2 cm so their base never sits coplanar with the deck top.
L.box('rail-l', (0.14, 30, 0.16), (-0.75, 0, 0.10), STEEL)
L.box('rail-r', (0.14, 30, 0.16), (0.75, 0, 0.10), STEEL)
# OLE mast on the left parapet.
L.box('ole-mast', (0.14, 0.14, 3.2), (-3.9, -7.5, 2.6), STEEL)
L.box('ole-arm', (1.8, 0.1, 0.1), (-3.1, -7.5, 3.9), STEEL)
# Pier column, origin at the deck underside so the scene can stretch it downward.
pier = L.box('pier', (3.2, 3.2, 12), (0, 0, -7.4), CONCRETE, bevel_width=0.1)
bpy.context.scene.cursor.location = (0, 0, -1.4)
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
cap = L.box('pier-cap', (5.6, 5.6, 1.6), (0, 0, -12.6), CONCRETE, bevel_width=0.12)
cap.parent = pier

size = L.export('pier-deck')
assert size <= 400_000, f'pier-deck.glb is {size} bytes, over the 400 kB limit'
# No ground plane: it would hide the pier, which only makes sense in the city scene.
L.preview('pier-deck', cam_loc=(22, -28, 3), target=(0, -1, -6), samples=24, ground=False)