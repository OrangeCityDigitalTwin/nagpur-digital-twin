# Orange City Digital Twin — Nagpur in 3D

An open digital twin of Nagpur, India, running entirely in the browser: real building outlines, streets and metro stations from open map data, with simulated trains, traffic, people and light of the real time of day. No sign-in, no server, no database — only static files, served from any static web host.

![Nagpur in 3D](docs/pictures/cover.svg)

## Run it

```sh
npm install        # dependencies (Node 24 or newer)
npm run build      # type-check, then build city/
npm run preview    # serve the build at http://localhost:4173
npm test          # unit tests
npm run dev       # development server
```

The build is a static site: `npm run build` writes everything needed into `city/dist/`, which any static file host can serve. Quality drops itself automatically on slow devices; append `?q=low` to the address to start in low quality.

## What is inside

- **Real**: 470,952 building outlines, 35,108 roads, 678 landmarks and 71 places from [OpenStreetMap](https://www.openstreetmap.org), Overture Maps Foundation, Google Open Buildings (CC BY 4.0) and Microsoft. Metro lines and station positions from [Maha Metro](https://mahametro.co.in). Heights are estimated where no survey data exists — the app always says so.
- **Simulated**: trains running every ten minutes from 06:00 to 22:00, road traffic, people, weather, tickets and fare. Everything that is simulated is labelled as such in the app and in the Learn tab.
- **Accessible**: full keyboard use, screen-reader names, a list view of stations and departures that works without the 3D picture, 200% zoom, reduced-motion support, English with Marathi names.

## Data sources and licence

| Source | What it provides | Licence |
|---|---|---|
| [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | building outlines, roads, places, landmarks | ODbL |
| [Overture Maps Foundation](https://overturemaps.org) | building outlines and heights | ODbL |
| [Google Open Buildings](https://sites.research.google/open-buildings/) | building heights | CC BY 4.0 |
| [Microsoft](https://github.com/microsoft/GlobalMLBuildingFootprints) | building outlines | ODbL |
| [Maha Metro](https://mahametro.co.in) | metro lines and station positions | public information |

See `docs/DATA.md` for the exact file formats of everything under `city/public/data/`.

## Contribute

This project is a small team effort; issues and pull requests are welcome at [github.com/orangecitydigitaltwin](https://github.com/orangecitydigitaltwin). Start with `docs/ARCHITECTURE.md` (how the three parts join through one contract) and `docs/DESIGN-SYSTEM.md` (how the interface is meant to look and behave). Notes of the builders live in `docs/PROGRESS.md`.

## Licence

The code is MIT licensed — see `LICENSE`. Map data © OpenStreetMap contributors and Overture Maps Foundation contributors, ODbL; building heights from Google Open Buildings, CC BY 4.0; building outlines from Microsoft, ODbL.