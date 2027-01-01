# Design system

The interface is a warm, paper-white miniature over the 3D city: one orange accent, dark ink, no glass effects, no neon. The city stays visible — panels are only as tall as their content, controls are small floating chips and a slim rail.

## Tokens

Defined in `city/src/ui/ui.css`, used everywhere:

| Token | Value | Use |
|---|---|---|
| `--c-bg` | `#f5f1e9` | page behind the city |
| `--c-surface` | `#fffdfa` | panels, chips, cards |
| `--c-surface-2` | `#f3ede2` | hover tint |
| `--c-ink` | `#241a12` | primary text |
| `--c-ink-soft` | `#4d443c` | secondary text |
| `--c-ink-faint` | `#6b625a` | hints, muted text |
| `--c-border` / `--c-border-strong` | `#e5dcd0` / `#cbbfae` | hairlines |
| `--c-accent` | `#c2410c` | the single orange (buttons, focus ring) |
| `--c-accent-soft` / `--c-accent-text` | `#f6e3d4` / `#9a3412` | selected tint and accent text |
| `--c-focus` | `#c2410c` | focus outline |
| `--radius-panel` | `18px` | panel corner radius |
| `--sheet-peek` | `90px` | phone bottom-sheet peek height |

Font: the system stack (ui-sans-serif, Segoe/Roboto, Noto Sans Devanagari for Marathi) — no downloaded fonts, so the app works offline.

## Layout

- **Desktop (≥ 768px):** one panel on the left, only as tall as its content; a small **Explore** button top-left opens a popover (view mode, weather, layers, about); the time card top-right folds to a clock chip and train count until clicked; a slim vertical rail on the right edge holds compass, zoom in/out, locate, full screen, share, and info.
- **Phone (< 768px):** only two chips on top — the clock and an Explore chip. The panel becomes a bottom sheet, closed to about 90 px (`--sheet-peek`), opened by pulling up; the right rail is hidden and its tools move into the Explore popover.
- Info cards for picks float near the right edge; the © OpenStreetMap credit stays in a corner at all times.

## Interaction

- Touch targets at least 40 px on phones; hover only ever tints.
- The time card expands into the full time/speed controls; Explore opens a modal popover closed by Escape or outside click.
- The trip planner offers three one-click example trips; tickets appear after a trip is planned or under a small **Tickets** link.
- Keyboard: `T` trip planner · `S` stations · `C` city · `L` learn · `/` focuses station search · `Esc` closes · `+`/`−` zoom. This list lives in the info dialog, not in the panel.

## Accessibility

- Skip link to the trip planner; visible focus ring (`--c-focus`).
- Every icon button carries an accessible name; icons are lucide, never decorative emoji.
- `prefers-reduced-motion` removes animation; quality drops automatically on slow devices (`?q=low`).
- 200 % zoom: the phone layout reflows from the 767 px breakpoint.
- **No 3D required:** `NoWebGL.tsx` renders a searchable list of all stations with next departures, so the service works without the picture.

## Diagrams

Block diagrams (`docs/diagrams/`, shown in the Learn tab) are self-contained SVG: SMIL animation only, no script, text at least 16 units, tinted groups, numbered thick arrows with moving dots. Phases 2–4 and the overall future diagram are marked "planned, not built".