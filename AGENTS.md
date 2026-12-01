# Phnom Penh 3D — agent notes

Flyable 3D model of central Phnom Penh built from real OpenStreetMap geometry.
Browser only, three.js from unpkg, no build step, no server code.

Repo: https://github.com/ThearaGithub/PhnomPenh3D
Live: https://thearagithub.github.io/PhnomPenh3D/ (GitHub Pages, `main`, repo root)

## Hard constraints

- **No build step.** Plain ES modules: `index.html` + `main.js`, three.js pinned to
  `0.169.0` through an import map. No npm, bundler, `node_modules`, or framework.
- **`file://` does not load.** Must be served over HTTP.
- Integrated GPU: keep draw calls and overdraw low. Buildings are merged into one mesh;
  do not add per-building meshes or shadow maps.
- OSM raster/satellite imagery is pre-baked into `data/tiles/` (Esri World Imagery,
  z16). Nothing may hit a tile server at runtime.
- Attribution must stay in the HUD: OSM contributors (ODbL) for the geometry,
  Esri/Maxar/Earthstar Geographics for the imagery.

## Run and verify

```powershell
cd C:\Users\MK\Desktop\PhnomPenh3D
python -m http.server 8123 --bind 127.0.0.1   # or double-click run-game.bat
# http://127.0.0.1:8123/index.html
```

Verify with agent-browser (named session, `skills get core` first):

```powershell
agent-browser open 'http://127.0.0.1:8123/index.html' --session <name>
agent-browser errors --session <name>    # must be empty
agent-browser console --session <name>   # expect: roads: 4371 verts: … / campus ground: 3 lawns, 6 ponds /
                                         #         campus trees: 480 / buildings: 12195 verts: … / landmarks placed
agent-browser screenshot out.png --session <name>
```

Syntax gate without a browser (main.js is an ES module, so check it as `.mjs`):

```powershell
Copy-Item main.js "$env:TEMP\main-check.mjs" -Force; node --check "$env:TEMP\main-check.mjs"
```

- **A screenshot taken immediately after `open` can be black even on a healthy build** —
  the first frame waits on `scene.json` (1.65 MB) and 84 tile images; on this machine
  12–18 s is normal. Wait, re-shoot, and judge by sampled average brightness, not one
  early capture.
- Black canvas **with the HUD visible** means the module threw before the first frame.
  Check `agent-browser errors`; that is how the current bug presented.
- A **fully black page including the HUD** is usually not the app: check the server is
  still alive (`Invoke-WebRequest http://127.0.0.1:8123/index.html`) — a dead
  `http.server` shows Chrome's dark error page (`ERR_CONNECTION_REFUSED`) and looks
  exactly like a render failure.
- Only re-run `node bake.js` / `node bake-tiles.js` when the raw data changes; the baked
  files are committed and the viewer never does that work at runtime.
- `data/tiles/16/` also still holds the old **84 OSM PNGs**. `main.js` only loads the
  `.jpg` set; the PNGs are unused leftovers (1.5 MB). Don't "fix" a blank floor by
  pointing the viewer back at them.
- **Close agent-browser sessions when done** (`agent-browser close --session <name>`).
  Each headed session is a whole Chrome; several left open is what fills the 8 GB machine.
- **Alignment check outside the browser:** compose the 84 JPGs into a 3072×1792 bitmap,
  project each `scene.json` ring into tile-pixel space using the same `MX`/`MZ`/`LAT0`/
  `LON0` constants, stroke the rings, and see whether they sit on roofs. Perspective
  screenshots are misleading here — parallax makes correctly placed buildings look
  shifted. Last check: sub-pixel to ~2 px, i.e. OSM footprint accuracy, no projection bug.

## Data pipeline

```
Overpass export  ->  data/city.json (10.5 MB, raw, out geom)
node bake.js     ->  data/scene.json (1.65 MB, what the viewer loads)
node bake-tiles.js -> data/tiles/ + data/tiles.json (84 Esri satellite JPGs, 12x7, z16)
```

- **ESRI MapServer path order is `/{z}/{y}/{x}`** — row before column. Using `{x}/{y}`
  silently returns the same 2.5 KB grey placeholder for every tile (that is exactly what
  happened before; the whole floor was blank grey while the code looked right). Check new
  tiles by size/content variety, not by HTTP 200.

`scene.json` shape: `{ lat0, lon0, mx, mz, buildings, roads, waters, parks, waterLines, rupp }`.

- `buildings`: `[heightMetres, ring]` — 12,195 entries
- `roads`: `[width, points]` — 4,371 entries
- `waters` / `parks`: plain point rings (55 / 449)
- `waterLines`: `[width, points]` (25)
- `rupp`: `{ name, campus, buildings, labels, ponds, lawns, paths }` — campus outline,
  indices of the footprints inside it, `{ i, name }` labels, and the campus water/grass/
  internal ways (used to place trees). See "RUPP campus" below.
- Extent: lat 11.5500–11.5850, lon 104.8880–104.9500 → about 5.1 × 3.9 km

`bake.js` projects to metres (equirectangular, `LAT0=11.5675`, `LON0=104.93`), drops
footprints with area < 8 or > 20,000 m² (this is the "oversized slab" fix, and it is in
the committed `scene.json`), and derives heights: `building:levels` where present
(~4% of buildings), otherwise footprint-area rules in `heightFor()`.

### RUPP campus

`bake.js` finds the campus polygon (`amenity=university`, way `252392612`) and treats
everything inside it separately, because the area heuristic made a one-storey hall 67 m
tall and a four-storey library a 45 m slab:

- `RUPP_FLOORS` holds curated floor counts for the named blocks (Building A/B/C/D,
  Library, Hun Sen, IFL, CJCC, CKCC, STEM, cafeteria, meeting hall).
- Unnamed campus footprints are clamped to 2–5 storeys by area.
- Their indices go into `rupp.buildings`, and `rupp.labels` carries the display names
  (the `, RUPP` suffix is stripped).

`main.js` is the whole app (`index.html` only supplies the HUD and import map), so it
runs on top-level `await fetch(...)`; any throw before `tick()` leaves a black canvas
with the HUD still drawn. Campus detail is merged into the same `city` mesh, with vertex
colours:

- a parapet band (same ring, 0.7 m) on top of each campus block;
- a stair penthouse, water tank, up to three AC boxes and an antenna (h ≥ 16 m);
- one dark glazing band per storey on each wall, pushed 0.08 m proud of the facade;
- ~480 seeded trees (trunk + icosahedron canopy) that reject points inside footprints,
  ponds or within 4.5 m of a campus path, with 6 m minimum spacing.

Campus blocks also use `RUPP_WALLS` (cream / yellowish-white, matching the painted
facades) and `RUPP_ROOFS` (grey tile) instead of the generic shophouse palette.

The campus gets its own ground layer because z16 imagery goes soft at eye level:
a `ShapeGeometry` of the campus ring at `y=0.05`, colour `0x87956b`, opacity 0.9,
`depthWrite: false`; then opaque lawn patches (`0x6f8b4c`) and ponds (`0x35636a`) at
y=0.06/0.07, with the road pass at 0.12 above them. Rings from OSM repeat their first
point at the end — `campusShape()` drops it before triangulating.

Labels are HTML `div`s in `#labels`, positioned by `project()` each frame, capped at
620 m, faded and de-overlapped by screen distance. They are not in the 3D scene.

## Rendering model

- Coordinates: `x` east, `z` south-negative (`pz()` negates latitude), `y` up.
  Rings are authored as `Vector2(x, -z)`, extruded, then `rotateX(-PI/2)` so extrude
  depth becomes `+y`.
- Every footprint is merged with `mergeGeometries` into one `Mesh` using vertex colours,
  then the source geometries are disposed. Keep that block intact.
- Spawn: over RUPP at metres (-4300, 110, -400), yaw `PI` (south), pitch `-0.30`.
- Sky is a `BackSide` sphere with a `ShaderMaterial`; its `cloudPos` uniform must exist or
  the sky renders black (already caused one outage).
- Map floor is a canvas composited from the 84 tiles and aligned to the real tile grid at
  `y=0.02`; a 20 km apron plane at `y=-1` hides the world edge.
- Roads are a second merged mesh (`roadMesh`, one extra draw call) built from `data.roads`:
  a mitered flat ribbon per way at `y = ROAD_Y = 0.12`, asphalt for streets, pale concrete
  under 3.2 m (footways), dashed centre lines on ways ≥ 11 m. Triangles must be wound
  `[left_i, right_i+1, right_i]` / `[left_i, left_i+1, right_i+1]` or the +Y normals end
  up inverted and the Lambert material renders them black; `polygonOffset` on the material
  keeps ribbons from z-fighting with the satellite plane at distance.
- Controls: `WASD`, `Space` up, `Left Shift` down, `Ctrl` sprint, click for pointer lock,
  `Esc` to release. HUD text in `index.html` must match the implementation.

## Failure history worth knowing

- **`3c3f0ce` "night mode" silently gutted the renderer.** It replaced the city-merge
  block and the `addLandmark` definition with half-written window-strip code, leaving
  references to an undefined `FLOOR` and a stray `m.scale.set(...)`. The module threw
  before `tick()`, so the page was a black screen while the diff looked plausible.
  Restored in `d3d3c7c` from `1be3571`. **There is no night mode now** — the strips were
  also positioned around the world origin, so even without the crash they would have
  piled up at (0,0) instead of on buildings.
- `index.html` no longer has `#loading`, so an unguarded
  `document.getElementById('loading').classList` throws and kills the loop (it sits
  immediately before `tick()`). Guard the lookup.
- Touch D-pad handlers write to `dir`; it must stay declared (`{x, z}`) and be folded
  into the movement vector, or every touch press throws.
- Sprint speed must be read inside `tick()`. Computed once at module top, `Ctrl` never
  works because the key set is still empty.
- GitHub Pages serves LF while the working copy is CRLF: byte sizes differ by the line
  count. Compare fetched files after normalising newlines; never conclude "not deployed"
  from a size or hash mismatch alone.
- **Mixing indexed and non-indexed geometry breaks the merge.** `ExtrudeGeometry` is
  non-indexed, `BoxGeometry` and `CylinderGeometry` are indexed, and
  `mergeGeometries()` rejects the mix at the first box (`geometry at index N … index
  attribute exists among all geometries, or in none of them`), which leaves `city` null
  and kills the module at `new THREE.Mesh(null, …)`. `paint()` therefore calls
  `toNonIndexed()` first — keep that when adding new detail primitives.

## Deploy

`git push origin main` triggers a Pages rebuild (roughly 1–2 minutes). Confirm by fetching
`https://thearagithub.github.io/PhnomPenh3D/main.js` and comparing it to the local file
with line endings normalised, then load the live URL and re-check brightness/console.

## Files

| File | Role |
| --- | --- |
| `index.html` | HUD, label layer, import map, page shell |
| `main.js` | scene, sky, floor texture, roads, merged city + campus detail, labels, fly camera |
| `bake.js` | `city.json` → `scene.json` (projection, area filter, heights, RUPP campus) |
| `bake-tiles.js` | downloads the z16 tile grid |
| `data/city.json` | raw Overpass export |
| `data/scene.json` | baked scene the viewer fetches |
| `data/tiles/`, `data/tiles.json` | 84 JPG tiles + grid coordinates |
| `run-game.bat` | server + browser launcher |
| `STATE.md` | historical build notes; lags the code — trust `main.js` |

## Features / status

| Feature | Status |
| --- | --- |
| OSM geometry, merged single-mesh city | working |
| Road ribbons, footways, dashed centre lines | working |
| Satellite floor (Esri World Imagery z16) | working |
| Footprint↔imagery alignment | verified, sub-pixel to ~2 px |
| Five landmark primitives | working |
| Fly + pointer-lock + touch controls | working |
| RUPP campus detail (heights, windows, roofs, trees, labels) | working |
| RUPP campus ground wash, lawns and pond surfaces | working |
| Area filter (bake-time) | working and deployed |
| Loading overlay | removed |
| Night mode / window strips | **removed** — see failure history |

## Next steps

1. Night windows done properly: per-building placement or a shader on world Y, not origin-centred planes.
2. Landmarks with real silhouettes instead of boxes/cones.
3. Drivable car with chase camera; collision against footprints.
4. A water surface for the Tonle Sap river — the campus ponds already have one.
