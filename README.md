# Phnom Penh 3D

**Play it: https://thearagithub.github.io/PhnomPenh3D/**

### Landmarks now visible
Wat Phnom, Independence Monument, Central Market dome, Royal Palace spires, and Sisowath Quay riverside are placed at metre positions throughout the city.

### Touch controls
Desktop: WASD + click-to-look + Shift down / Ctrl fast.
Mobile: drag to look + D-pad buttons (↑ ↓ ← →) + Ctrl for fast.

Central Phnom Penh, rebuilt from real OpenStreetMap data and flyable in the browser.
12,195 buildings and 4,371 road segments extruded at 1:1 scale over Esri satellite
imagery of the city — about 5.1 × 3.9 km, from RUPP east to the Tonle Sap river.

No build step. three.js loads from a CDN.

## Run

Double-click **`run-game.bat`** (starts a local server and opens the game), or:

```bash
python -m http.server 8123
# http://127.0.0.1:8123/index.html
```

`file://` will not work — ES modules need a server.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` | fly |
| `Space` | up |
| `Left Shift` | down |
| `Ctrl` | fast |
| click | capture mouse to look |
| `Esc` | release mouse |

You spawn above the Royal University of Phnom Penh (RUPP), looking south across the
campus. The campus is the detailed part of the map: real storey counts, ribbon windows,
parapets and rooftop plant, street trees, and floating name labels for the library,
faculties and the IFL/CJCC/CKCC blocks.

## RUPP campus

The spawn area gets extra treatment because the generic area-height heuristic turned a
one-storey hall into a 67 m tower. `bake.js` keeps a curated floor table for the named
campus buildings, clamps unknown campus blocks to 2–5 storeys, and writes a `rupp`
section into `scene.json`:

- `campus` — the university boundary polygon (used to place trees and to pick the blocks
  that get detail);
- `buildings` — indices into `buildings` for every footprint inside the campus;
- `labels` — `{ i, name }` for the named blocks;
- `ponds`, `lawns`, `paths` — the campus water, grass and internal ways, used to keep
  trees off the ponds and paths.

The campus also gets its own **ground layer**, because the z16 satellite goes soft at eye
level: a 90% green wash over the whole boundary, the OSM lawns and ponds on top of it
(lighter green / dark teal), and the footways from the road pass above those. The wash is
translucent, so the photo still shows through as texture.

Campus blocks use a separate cream/yellowish-white wall palette (they are painted cream in
reality, not the grey the generic palette gave them) with grey tiled roofs.

`main.js` adds, all merged into the same single mesh: a parapet band, stair penthouse,
water tank, AC boxes and an antenna per campus block, one dark glazing band per storey on
each wall, and ~480 seeded trees that avoid footprints, ponds and paths. Labels are plain
HTML positioned by `project()` in `tick()`, capped at 620 m and de-overlapped.

## How the city is made

| Step | Command | Output |
| --- | --- | --- |
| fetch OSM data | Overpass query in `bake.js` header | `data/city.json` (11 MB) |
| bake geometry | `node bake.js` | `data/scene.json` (1.7 MB) |
| fetch satellite tiles | `node bake-tiles.js` | `data/tiles/` (84 tiles, z16) |
| view | open `index.html` | — |

Heights are not in the OSM data for ~96% of buildings, so `bake.js` derives them from
footprint area (shophouse rows low, big blocks tall) plus the `building:levels` tag
where present. The RUPP campus overrides that with a curated floor table and a low-rise
clamp, because the area rule made a one-storey hall taller than a hotel.

## Roads

All 4,371 OSM road segments are drawn as flat ribbons over the imagery, widths taken
from the highway class (16 m trunk down to 2 m footway). Wide roads (≥ 11 m) get dashed
centre lines; footways under 3.2 m are pale concrete instead of asphalt. Everything is
merged into one mesh with `polygonOffset` so it sits just above the satellite plane
without z-fighting.

## Not done yet

- Collision — the camera flies through buildings
- Cars, traffic, night lighting

## Data

Building/road geometry © [OpenStreetMap](https://www.openstreetmap.org/copyright)
contributors, available under the [ODbL](https://opendatacommons.org/licenses/odbl/).
Satellite imagery © Esri, Maxar, Earthstar Geographics, fetched once by `bake-tiles.js`.
Both attributions are shown in the game HUD and must stay if you redistribute this.
