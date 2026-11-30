# Phnom Penh 3D — agent notes

A flyable 3D model of central Phnom Penh, built from real OpenStreetMap data.
Browser only, three.js from a CDN, no build step, no server code.

Repo: https://github.com/ThearaGithub/PhnomPenh3D
Live: https://thearagithub.github.io/PhnomPenh3D/ (GitHub Pages, `main` / root)

## Hard constraints

- **No build step.** Plain ES modules in `index.html` + `main.js`, three.js pinned at
  `0.169.0` via an import map. No npm, no bundler, no `node_modules`, no framework.
- **`file://` does not work** — ES modules need an HTTP server. Use `run-game.bat` or
  `python -m http.server 8123`.
- Keep asset sizes sane; the whole folder is ~15 MB and one ground texture is built
  from 84 tiles at load.
- OSM tile servers are for light personal use. Fine locally; do not build anything that
  hits `tile.openstreetmap.org` at runtime or at scale.
- OSM data is ODbL — attribution stays in the HUD and README.

## Files

| File | Role |
| --- | --- |
| `index.html` | HUD, loading overlay, import map |
| `main.js` | everything: sky, map floor, buildings, fly camera |
| `bake.js` | `node bake.js` — `data/city.json` → `data/scene.json` |
| `bake-tiles.js` | `node bake-tiles.js` — downloads the z16 tile grid |
| `data/city.json` | raw Overpass export, 11 MB, needed by `bake.js` |
| `data/scene.json` | baked scene, 1.7 MB, what the viewer loads |
| `data/tiles/` + `tiles.json` | 84 PNG tiles + grid coords |
| `run-game.bat` | double-click launcher (server + browser) |
| `STATE.md` | current state and next steps |
| `README.md` | user-facing docs |

## Data pipeline

1. Overpass query (bbox Lat 11.5500–11.5850, Lon 104.8880–104.9500, buildings /
   highways / water / parks, `out geom`) → `data/city.json`. Endpoints are flaky:
   retry with backoff across `overpass-api.de`, `lz4.overpass-api.de`,
   `overpass.kumi.systems`.
2. `node bake.js` — projects lat/lon to metres (`LAT0=11.5675, LON0=104.93`,
   equirectangular), derives heights, writes compact arrays.
3. `node bake-tiles.js` — z16 tiles for the same bbox.
4. `main.js` composites tiles onto a canvas, aligns the plane to the real tile grid,
   extrudes every footprint, merges into one draw call.

Current extent: **12,197 buildings, 4,371 roads, ~5.1 × 3.9 km.**

Only ~4% of Phnom Penh buildings carry `building:levels`, so `bake.js` derives height
from footprint area (small house 2–4 floors, shophouse row 3–7, condo 8–21,
big block 12–37) plus `building:levels` where present.

## Conventions

- Coordinates: `x` east, `z` **south-negative** (`pz()` negates latitude), `y` up.
  Building shapes are authored as `Vector2(x, -z)`, then `ExtrudeGeometry` +
  `rotateX(-PI/2)` so depth becomes `+y`.
- Spawn: RUPP, 11.5685 / 104.8990, 90 m up, yaw `-PI/2` (east).
- Controls: `WASD` fly, `Space` up, `Left Shift` down, `Ctrl` fast, click to look,
  `Esc` release. HUD in `index.html` and the README table must match.
- Lighting: hemi + one directional sun, no shadow maps (integrated GPU).
- Sky is a gradient shader sphere that copies the camera position each frame.

## Known issues

- One oversized white slab near the west edge — a building polygon spanning far beyond
  its block. Fix: cap footprint area or drop polygons with a >300 m bbox.
- No collision; camera passes through buildings.
- Flat roofs, no windows, no night mode.

## Next steps

1. Area filter, re-bake.
2. Landmarks from primitives: Wat Phnom, Independence Monument, Central Market dome,
   Royal Palace spires, Sisowath Quay.
3. Drivable car, third person (rigid body — no animation work).
4. Collision against building footprints (2D polygon test).
5. Night windows via shader on world Y.

## Ship

```bash
git add -A && git commit -m "..." && git push origin main
```

Pages rebuilds in ~30 s; check with
`gh api repos/ThearaGithub/PhnomPenh3D/pages/builds/latest --jq .status`.
