#!/usr/bin/env python3
"""
Writes the five block diagrams of docs/diagrams as self-contained animated SVG
(SMIL only, no script, all text at least 16 units, text never fades).

Run from the repository root:
    python3 docs/diagrams/make.py
It writes docs/diagrams/*.svg and copies them to city/public/diagrams/ for the app.
"""
import os
import shutil

W, H = 1280, 720
INK = '#3b2f2a'
INK_SOFT = '#6b5d55'
PAPER = '#fdf8f2'
FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif"

ACCENT = '#c2410c'
AQUA = '#0e7490'
GREEN = '#15803d'
PLUM = '#7e22ce'
SLATE = '#64748b'

# Strong tinted node palettes: fill, stroke
NODE = {
    'orange': ('#ffedd5', '#c2410c'),
    'aqua': ('#cffafe', '#0e7490'),
    'green': ('#dcfce7', '#15803d'),
    'purple': ('#f3e8ff', '#7e22ce'),
    'slate': ('#e2e8f0', '#475569'),
    'rose': ('#ffe4e6', '#be123c'),
}

# 24x24 stroke icons, drawn with stroke only
ICONS = {
    'database': 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3z M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3',
    'gear': 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M19.1 4.9L17 7 M7 17l-2.1 2.1',
    'files': 'M8 3h8l4 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M16 3v4h4 M9 12h8 M9 16h5',
    'cloud': 'M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.4-1.6A4 4 0 0 1 17 18z',
    'browser': 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M2 9h20 M5 6.5h.01 M7.5 6.5h.01 M10 6.5h.01',
    'cube': 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
    'train': 'M6 3h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M4 9h16 M8 12h.01 M16 12h.01 M7 19l-2 3 M17 19l2 3 M9 19h6',
    'people': 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16.5 11.5a3 3 0 1 0 2-5.6 M17 20a6.5 6.5 0 0 0-2.5-5',
    'disk': 'M4 4h13l3 3v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M8 4v5h8V4 M9 21v-6h6v6',
    'pencil': 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z M14.5 5.5l3 3',
    'star': 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z',
    'chat': 'M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M7 8h10 M7 12h6',
    'shield': 'M12 2l8 3v6c0 5-3.4 8.4-8 11-4.6-2.6-8-6-8-11V5z M8.5 12l2.5 2.5 4.5-4.5',
    'map': 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z M9 4v14 M15 6v14',
    'globe': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9 M12 3c-2.5 2.4-3.8 5.4-3.8 9s1.3 6.6 3.8 9',
    'pin': 'M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'sun': 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 1.5v2.5 M12 20v2.5 M1.5 12h2.5 M20 12h2.5 M4.2 4.2l1.8 1.8 M18 18l1.8 1.8 M19.8 4.2L18 6 M6 18l-1.8 1.8',
}

def icon_svg(name, x, y, color, scale=1.15):
    d = ICONS[name]
    return (f'<g transform="translate({x:.0f} {y:.0f}) scale({scale})" fill="none" stroke="{color}" '
            f'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
            f'<path d="{d}"/></g>')

def node(x, y, w, h, title, subtitle, icon, palette, title_size=19):
    fill, stroke = NODE[palette]
    parts = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{fill}" stroke="{stroke}" stroke-width="2.5"/>',
               icon_svg(icon, x + 14, y + (h - 24 * 1.15) / 2, stroke)]
    cx = x + 14 + int(24 * 1.15) + 14
    parts.append(f'<text x="{cx}" y="{y + 32}" font-family="{FONT}" font-size="{title_size}" font-weight="700" fill="{INK}">{title}</text>')
    parts.append(f'<text x="{cx}" y="{y + 60}" font-family="{FONT}" font-size="16" fill="{INK_SOFT}">{subtitle}</text>')
    return '\n'.join(parts)

def arrow(path, num, badge, color=ACCENT, dashed=False, dots=True, width=7):
    dash = ' stroke-dasharray="14 10"' if dashed else ''
    marker = 'arrow' + color[1:]
    s = [f'<path d="{path}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round"{dash} marker-end="url(#{marker})"/>']
    if dots:
        for i in range(3):
            s.append(f'<circle r="5" fill="#fff" stroke="{color}" stroke-width="2">'
                     f'<animateMotion dur="2.7s" begin="{i * 0.9:.1f}s" repeatCount="indefinite" path="{path}"/></circle>')
    bx, by = badge
    s.append(f'<circle cx="{bx}" cy="{by}" r="15" fill="#fff" stroke="{color}" stroke-width="3"/>'
             f'<text x="{bx}" y="{by + 6}" text-anchor="middle" font-family="{FONT}" font-size="16" font-weight="700" fill="{color}">{num}</text>')
    return '\n'.join(s)

def markers():
    out = []
    for c in (ACCENT, AQUA, GREEN, PLUM, SLATE):
        out.append(f'<marker id="arrow{c[1:]}" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">'
                   f'<path d="M1 1 L11 6 L1 11 z" fill="{c}"/></marker>')
    return '\n'.join(out)

def header(title, badge_text, badge_color):
    return '\n'.join([
        f'<rect x="16" y="16" width="{W - 32}" height="{H - 32}" rx="24" fill="none" stroke="{INK}" stroke-opacity="0.12" stroke-width="2"/>',
        f'<text x="40" y="56" font-family="{FONT}" font-size="26" font-weight="700" fill="{INK}">{title}</text>',
        f'<rect x="{W - 330}" y="30" width="290" height="36" rx="18" fill="{badge_color}" opacity="0.15"/>'
        f'<text x="{W - 185}" y="54" text-anchor="middle" font-family="{FONT}" font-size="17" font-weight="600" fill="{badge_color}">{badge_text}</text>',
    ])

def svg_doc(desc, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{desc}">\n'
            f'<title>{desc}</title>\n'
            f'<rect width="{W}" height="{H}" fill="{PAPER}"/>\n'
            f'<defs>{markers()}</defs>\n'
            + body + '\n</svg>\n')

def write(name, desc, body):
    doc = svg_doc(desc, body)
    with open(os.path.join('docs/diagrams', name), 'w', encoding='utf-8') as f:
        f.write(doc)
    shutil.copy(os.path.join('docs/diagrams', name), os.path.join('city/public/diagrams', name))
    print('wrote', name)

# ---------------------------------------------------------------- phase 1: files only
def phase1():
    b = [header('Phase 1 · how this city is made', 'Built, working today', ACCENT)]
    w, h = 360, 96
    xs = [30, 460, 890]
    ys = [120, 340, 560]
    row1 = [
        ('Open data', 'streets and buildings, open', 'database', 'green'),
        ('Tile maker', 'cuts the city into tiles', 'gear', 'orange'),
        ('Static files', 'small files, no database', 'files', 'slate'),
    ]
    row2 = [  # right to left
        ('three.js', 'draws the 3D city', 'cube', 'orange'),
        ('Your browser', 'a worker builds the city', 'browser', 'purple'),
        ('Free web host', 'hands the files to you', 'cloud', 'aqua'),
    ]
    for i, (t, s, ic, pal) in enumerate(row1):
        b.append(node(xs[i], ys[0], w, h, t, s, ic, pal))
    for i, (t, s, ic, pal) in enumerate(row2):
        b.append(node(xs[2 - i], ys[1], w, h, t, s, ic, pal))
    b.append(node(xs[0], ys[2], w, h, 'Simulation', 'trains, traffic, people, light', 'train', 'aqua'))
    b.append(node(xs[1], ys[2], w, h, 'Local storage', 'your notes stay here', 'disk', 'green'))
    # arrows 1-2 across row 1
    for i in range(2):
        xa = xs[i] + w + 8
        xb = xs[i + 1] - 8
        b.append(arrow(f'M {xa} {ys[0] + h / 2} L {xb} {ys[0] + h / 2}', i + 1, ((xa + xb) / 2, ys[0] + h / 2 - 26), ACCENT))
    # arrow 3: static files down to free web host (right column)
    b.append(arrow(f'M {xs[2] + w / 2} {ys[0] + h + 8} L {xs[2] + w / 2} {ys[1] - 8}', 3, (xs[2] + w / 2 + 28, (ys[0] + h + ys[1]) / 2), ACCENT))
    # arrows 4-5 across row 2, right to left
    for i in range(2):
        xa = xs[2 - i] - 8
        xb = xs[1 - i] + w + 8
        b.append(arrow(f'M {xa} {ys[1] + h / 2} L {xb} {ys[1] + h / 2}', i + 4, ((xa + xb) / 2, ys[1] + h / 2 - 26), ACCENT))
    # arrow 6: three.js down to simulation (left column)
    b.append(arrow(f'M {xs[0] + w / 2} {ys[1] + h + 8} L {xs[0] + w / 2} {ys[2] - 8}', 6, (xs[0] + w / 2 + 28, (ys[1] + h + ys[2]) / 2), ACCENT))
    # arrow 7: simulation to local storage
    xa = xs[0] + w + 8
    xb = xs[1] - 8
    b.append(arrow(f'M {xa} {ys[2] + h / 2} L {xb} {ys[2] + h / 2}', 7, ((xa + xb) / 2, ys[2] + h / 2 - 26), ACCENT))
    b.append(f'<text x="{xs[2]}" y="{ys[2] + 40}" font-family="{FONT}" font-size="17" fill="{INK_SOFT}">No server needed: open data in, a playable city out,</text>'
             f'<text x="{xs[2]}" y="{ys[2] + 66}" font-family="{FONT}" font-size="17" fill="{INK_SOFT}">all inside this one browser.</text>')
    write('phase-1-files-only.svg', 'Block diagram of phase one: open data, tile maker, static files, free web host, browser with worker, three.js, simulation, local storage', '\n'.join(b))

# ---------------------------------------------------------------- phase 2: open live data
def phase2():
    b = [header('Phase 2 · open live data', 'Planned, not built', AQUA)]
    w, h = 320, 96
    xs = [90, 480, 870]
    ys = [120, 370, 580]
    src = [
        ('Open map feeds', 'changes in the open map, daily', 'globe', 'green'),
        ('Open transit data', 'timetables and positions', 'train', 'aqua'),
        ('Weather feed', 'the sky above the city', 'sun', 'orange'),
    ]
    for i, (t, s, ic, pal) in enumerate(src):
        b.append(node(xs[i], ys[0], w, h, t, s, ic, pal))
        b.append(arrow(f'M {xs[i] + w / 2} {ys[0] + h + 8} L {xs[1] + w / 2 + (i - 1) * 60} {ys[1] - 8}',
                       i + 1, ((xs[i] + w / 2 + xs[1] + w / 2 + (i - 1) * 60) / 2, (ys[0] + h + ys[1]) / 2), AQUA, dashed=True))
    b.append(node(xs[1], ys[1], w, h, 'Refresh station', 'reads the feeds on a schedule', 'gear', 'purple'))
    b.append(node(xs[1], ys[2], w, h, 'Live city update', 'the twin follows the real city', 'map', 'slate'))
    b.append(arrow(f'M {xs[1] + w / 2} {ys[1] + h + 8} L {xs[1] + w / 2} {ys[2] - 8}', 4,
                   (xs[1] + w / 2 + 28, (ys[1] + h + ys[2]) / 2), AQUA, dashed=True))
    b.append(f'<text x="40" y="680" font-family="{FONT}" font-size="17" fill="{INK_SOFT}">The city would follow open feeds instead of waiting for a new tile build.</text>')
    write('phase-2-open-live-data.svg', 'Block diagram of phase two, planned: open map, transit and weather feeds feed a refresh station that updates the live city', '\n'.join(b))

# ---------------------------------------------------------------- phase 3: community
def phase3():
    b = [header('Phase 3 · the community', 'Planned, not built', PLUM)]
    w, h = 320, 88
    xs = [40, 500, 920]
    ys = [110, 235, 360, 485]
    src = [
        ('You', 'walk, look, correct what you know', 'people', 'orange'),
        ('Open data edits', 'small honest changes', 'pencil', 'green'),
        ('Photos and places', 'landmarks, names, streets', 'star', 'aqua'),
        ('Feedback', 'what is wrong or missing', 'chat', 'slate'),
    ]
    for i, (t, s, ic, pal) in enumerate(src):
        b.append(node(xs[0], ys[i], w, h, t, s, ic, pal, title_size=18))
    b.append(node(xs[1], 200, w, 100, 'Community hub', 'one open place for all of it', 'globe', 'purple'))
    b.append(node(xs[2], 200, w, 100, 'Review', 'many eyes before it lands', 'shield', 'rose'))
    for i in range(4):
        b.append(arrow(f'M {xs[0] + w + 8} {ys[i] + h / 2} L {xs[1] - 6} {250 + (i - 1.5) * 28}',
                       i + 1, ((xs[0] + w + xs[1]) / 2, (ys[i] + 250) / 2 - 24), PLUM, dashed=True))
    b.append(arrow(f'M {xs[1] + w + 8} 250 L {xs[2] - 8} 250', 5, ((xs[1] + w + xs[2]) / 2, 222), PLUM, dashed=True))
    b.append(arrow(f'M {xs[2] + w / 2} 308 C {xs[2] + w / 2} 640, {xs[0] + w / 2} 640, {xs[0] + w / 2} {ys[3] + h - 2}',
                   6, (640, 616), PLUM, dashed=True))
    b.append(f'<text x="40" y="690" font-family="{FONT}" font-size="17" fill="{INK_SOFT}">Every visitor can improve the twin: changes, photos and feedback, reviewed openly.</text>')
    write('phase-3-community.svg', 'Block diagram of phase three, planned: people, edits, photos and feedback meet at a community hub and a review before updating the city', '\n'.join(b))

# ---------------------------------------------------------------- phase 4: city platform
def phase4():
    b = [header('Phase 4 · a city platform', 'Planned, not built', GREEN)]
    w, h = 320, 96
    xs = [90, 480, 870]
    ys = [120, 370, 580]
    src = [
        ('Open city data', 'the city opens what it can', 'database', 'green'),
        ('Transit and traffic', 'official numbers, opened', 'train', 'aqua'),
        ('Public services', 'maps anyone may build on', 'globe', 'orange'),
    ]
    out = [
        ('Other cities', 'the same recipe, elsewhere', 'map', 'slate'),
        ('Developers', 'apps and research', 'people', 'rose'),
        ('Everyone', 'a twin of your own city', 'pin', 'aqua'),
    ]
    for i, (t, s, ic, pal) in enumerate(src):
        b.append(node(xs[i], ys[0], w, h, t, s, ic, pal))
        b.append(arrow(f'M {xs[i] + w / 2} {ys[0] + h + 8} L {xs[1] + w / 2 + (i - 1) * 60} {ys[1] - 8}',
                       i + 1, ((xs[i] + w / 2 + xs[1] + w / 2 + (i - 1) * 60) / 2, (ys[0] + h + ys[1]) / 2), GREEN, dashed=True))
    b.append(node(xs[1], ys[1], w, h, 'Open platform', 'one door for every builder', 'shield', 'purple'))
    for i, (t, s, ic, pal) in enumerate(out):
        b.append(node(xs[i], ys[2], w, h, t, s, ic, pal))
        b.append(arrow(f'M {xs[1] + w / 2 + (i - 1) * 60} {ys[1] + h + 8} L {xs[i] + w / 2} {ys[2] - 8}',
                       i + 4, ((xs[1] + w / 2 + (i - 1) * 60 + xs[i] + w / 2) / 2, (ys[1] + h + ys[2]) / 2), GREEN, dashed=True))
    b.append(f'<text x="40" y="690" font-family="{FONT}" font-size="17" fill="{INK_SOFT}">A city that shares its data openly, and a twin for every city.</text>')
    write('phase-4-city-platform.svg', 'Block diagram of phase four, planned: open city data, transit and services meet at an open platform that reaches other cities, developers and everyone', '\n'.join(b))

# ---------------------------------------------------------------- overall future
def overall():
    b = [header('The whole future', 'One open twin for every city', ACCENT)]
    cx, cy = W / 2, H / 2 - 10
    w, h = 320, 104
    b.append(node(int(cx - w / 2), int(cy - h / 2), w, h, 'Orange City twin', 'Nagpur, in your browser', 'cube', 'orange', title_size=21))
    corners = [
        (200, 180, 'Phase 1 · files only', 'built and working today', 'files', 'green', True),
        (1080, 180, 'Phase 2 · live data', 'planned, not built', 'globe', 'aqua', False),
        (200, 580, 'Phase 3 · community', 'planned, not built', 'people', 'purple', False),
        (1080, 580, 'Phase 4 · platform', 'planned, not built', 'map', 'slate', False),
    ]
    for i, (x, y, title, sub, icon, palette, built) in enumerate(corners):
        color = ACCENT if built else SLATE
        b.append(node(x - w // 2, y - h // 2, w, h, title, sub, icon, palette, title_size=18))
        dx, dy = cx - x, cy - y
        dist = (dx * dx + dy * dy) ** 0.5
        ux, uy = dx / dist, dy / dist
        x0, y0 = x + ux * (w / 2 + 14), y + uy * (h / 2 + 14)
        x1, y1 = cx - ux * (w / 2 + 20), cy - uy * (h / 2 + 20)
        b.append(arrow(f'M {x0:.0f} {y0:.0f} L {x1:.0f} {y1:.0f}', i + 1,
                       ((x0 + x1) / 2 + uy * 28, (y0 + y1) / 2 - ux * 28), color, dashed=not built))
    b.append(f'<text x="40" y="700" font-family="{FONT}" font-size="17" fill="{INK_SOFT}">Every phase feeds the same twin: a city you can open, walk and learn from, anywhere.</text>')
    write('overall-future.svg', 'Block diagram of the whole future: the built files-only phase, and the planned live data, community and platform phases, all feeding one open city twin', '\n'.join(b))

if __name__ == '__main__':
    os.makedirs('docs/diagrams', exist_ok=True)
    os.makedirs('city/public/diagrams', exist_ok=True)
    phase1()
    phase2()
    phase3()
    phase4()
    overall()