# Data reference

All data lives under `city/public/data/`. It is generated, shipped as static files, and fetched by the app at runtime. **Do not edit it by hand** — it is produced by the tile maker and committed as-is.

## Coordinates and units

- Local metres, origin at **Sitabuldi** (21.14178 N, 79.0823 E): x east, z south.
- In `tiles/` and `base.json`, coordinates are in **decimetres** (metres × 10). In `places.json` and `metro.json` they are whole metres.
- A polyline is a flat array: `x0, z0, dx, dz, dx, dz, ...` — the first point absolute, the rest as steps from the previous point.
- A polygon (ring) is the same encoding, not closed; the app closes it.

## Files

### `index.json`
`origin` (name, lat, lon), `tileSize` (1000 m), `kinds`, `counts` (`buildings`, `roads`, `trees`, `places`, `landmarks`), `heightsEstimated` share, and `tiles`: a map `"col_row" → [buildings, roads, trees]` so the app knows what is in each tile before loading it. Tile `col,row` covers x from `col*1000` to `+1000` metres, same for z.

### `tiles/col_row.json`
- `b`: buildings — `[height, kind, heightKnown, ...ring points]`. `heightKnown` 0 = estimated, 1 = mapped; kind 2 marks heights from open building data.
- `r`: roads — `[class, width, oneway, bridge, nameIndex, ...line points]`, class 0 = highway … 4 = lane; `nameIndex` points into `names.json`.
- `t`: trees — `[x, z]` pairs, whole metres.

### `base.json`
- `water`, `park`, `forest`, `apron`: `[name, ...ring]`.
- `river`, `runway`: `[width, ...line]`.
- `rail`: line.
- `major`: simplified roads like `r`, used for the far view.

### `names.json`
Road names by index, first entry empty.

### `places.json`
- `places`: `[name, Marathi name, x, z, type]` — neighbourhoods and districts (71).
- `landmarks`: `[name, Marathi name, x, z, type]` — landmarks (678), e.g. Zero Mile Stone, Deekshabhoomi.
- `buildings`: `[name, x, z, height in m, kind]` — named buildings (437).

### `metro.json`
`credit`, and `lines`: each with `id` (`orange`, `aqua`), `name`, `color`, `lengthKm`, `points` `[x, z, km]`, and `stations` with `id`, `name`, `nameMr`, `lat`, `lon`, `km`, `opened`, `layout`, `interchange`, `x`, `z`. Orange Line: 18 stations, 18.924 km (Khapri → Automotive Square). Aqua Line: 20 stations, 17.444 km (Prajapati Nagar → Lokmanya Nagar). Sitabuldi is the interchange.

## Simulation

Trains, traffic, people, weather and tickets are simulated in the app, not stored in files: trains run every ten minutes from 06:00 to 22:00 on both lines, and tickets are play money kept in `localStorage` on the visitor's own device only.

## Credits and licence

Building outlines, roads, places and landmarks: © OpenStreetMap contributors (ODbL). Building heights from Google Open Buildings (CC BY 4.0) and Microsoft (ODbL), through Overture Maps Foundation (ODbL). Metro lines and station positions from Maha Metro public information.