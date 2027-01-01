# Architecture

The app is one static site. No server code runs at runtime: the browser downloads HTML, JavaScript and data files, and everything else — the 3D city, the simulation, the trip planning — happens in the tab.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Build | Vite 8, TypeScript (strict) | fast rebuilds, static output |
| UI | React 19, Tailwind 4, lucide-react icons | components and accessible controls |
| 3D | three 0.188 | one renderer for city, trains and traffic |
| Tests | vitest | planner, timetable and unit tests |
| Hosting | any static file host | the build is plain files |

## The three parts and the contract

`city/src/contract.ts` is the fixed boundary between three independently written parts. Nothing imports across parts except through this file.

```
main.tsx / App.tsx
 ├── world/  createWorld(canvas): World      3D city, cameras, picking
 ├── transit/ createTransit(world): Transit  trains, stations, trip planner
 └── ui/     <Ui world transit />            panels, tickets, keyboard, phone layout
```

- **`world/`** builds the scene from tiles: `tiles.ts` loads tile JSON, `tileWorker.ts` builds geometry off the main thread, `builders.ts` turns outlines into meshes (instanced windows, roofs, water tanks), `sky.ts`, `weather.ts`, `lamps.ts` handle light, and `quality.ts` keeps the frame budget. It exposes camera modes (`orbit`, `fly`, `walk`, `ride`, `tour`), layers, weather and the pick handler.
- **`transit/`** owns the moving city: `timetable.ts` (trains every ten minutes, 06:00–22:00), `path.ts` (lines and points), `planner.ts` (multi-leg trips with transfers), `traffic.ts` (cars, autos, scooters, buses on real roads), `scene.ts` (viaduct, stations, people).
- **`ui/`** is pure React: `Ui.tsx` (tabs, keyboard, share URL), `TopBar.tsx` (Explore popover, time card, right rail), `Panel.tsx` (desktop panel / phone bottom sheet), `TripPlanner.tsx`, `StationsTab.tsx`, `CityTab.tsx`, `LearnTab.tsx`, `TicketSection.tsx`, `InfoCard.tsx`, and `NoWebGL.tsx` — a plain list view of stations and departures for when the 3D view is unavailable.

`App.tsx` boots the world and transit, and renders `NoWebGL` if WebGL is missing or the world fails to load.

## Performance rules

- The first view transfers under 4 MB compressed; detail streams in around the camera.
- Geometry for tiles is built in a worker with typed arrays; near tiles get detail, far tiles are merged simple blocks.
- Draw calls stay near 250: merge per tile, instance repeated objects (windows, trees, vehicles).
- Quality steps itself down on slow devices; `?q=low` starts in low quality.

## Data flow

Static JSON files under `city/public/data/` (see `DATA.md`) are fetched at runtime; `metro.json` drives both the 3D viaduct and the trip planner, and `index.json` + `tiles/` drive the city. Trips are planned client-side by `planner.ts` from the same station list. Tickets are simulated and stored in `localStorage` only — nothing leaves the device.

## Diagrams

The five block diagrams in `docs/diagrams/` (also served from `city/public/diagrams/`) show how a request becomes the city you see, and how the project grows in its planned phases. They are self-contained SVG with SMIL animation, no script, and are shown in the Learn tab. Phases 2 to 4 are marked "planned, not built".