# Phnom Penh 3D — state

Real OpenStreetMap geometry of central Phnom Penh, rendered in three.js.
No build step; plain ES modules from CDN.

## Run

Double-click **`run-game.bat`** — starts the local server and opens the game.
Close the minimised "Phnom Penh 3D server" window to stop it.

Or manually:

```bash
cd C:/Users/MK/Desktop/PhnomPenh3D
python -m http.server 8123
# open http://127.0.0.1:8123/index.html
```

## Files

| File | Role |
| --- | --- |
| `data/city.json` | raw Overpass export (11 MB) — buildings, roads, water, parks. Keep or re-fetch. |
| `data/scene.json` | baked, metre-projected scene (1.65 MB) — what the viewer loads |
| `bake.js` | `node bake.js` — city.json → scene.json (heights, widths, projection) |
| `bake-tiles.js` | `node bake-tiles.js` — downloads OSM raster tiles (z16, 12x7 grid) |
| `data/tiles/` | 84 PNG tiles, 1.8 MB — the map floor texture |
| `data/tiles.json` | tile grid coords |
| `run-game.bat` | double-click launcher (server + browser) |
| `index.html` | HUD + import map (three 0.169.0) |
| `main.js` | scene build: extruded buildings, road ribbons, water, parks, fly camera |
| `shot1.jpg` | screenshot of current state |

## Area

bbox lat 11.5500–11.5850, lon 104.8880–104.9500 → about 5.1 × 3.9 km.
Origin at 11.5675 / 104.9300 (Sisowath Quay / Royal Palace).
12,197 buildings, 4,371 road segments, 55 water polygons, 449 park polygons.

Spawn: Royal University of Phnom Penh (11.5685, 104.8990), 90 m up, yaw -PI/2
facing east toward the river centre. Camera math lives at the top of `main.js`.

## Verified

- Loads, renders, 12,197 buildings merged into one draw call. Landmarks added as 5 separate meshes. Touch controls added.
- File served fine; screenshot confirms real street layout.
- Fixes already in: colour variation per building, ordinary shophouse heights.

## Rendering (v2)

- Ground = OSM raster tiles composited on a canvas into one texture, aligned to the
  real tile grid, so roads/labels line up with the extruded buildings.
- Gradient sky sphere (follows the camera) + daylight hemi/sun lighting.
- Buildings are desaturated grey boxes; road ribbons/water/parks were removed because
  the map texture already draws them.

## Rendering (v3)

- Landmarks: 5 low-poly shapes (Wat Phnom, Independence Monument, Central Market dome, Royal Palace spires, Sisowath Quay riverside) placed at metre positions.
- Map floor = OSM raster tiles z16, 12×7 grid, aligned to the real tile grid.
- Sky gradient sphere follows the camera; daylight hemi + sun lighting.
- Buildings are desaturated grey boxes; one oversized slab still needs an area filter.

## Rendering (v4)

- Landmarks: 5 low-poly shapes placed at metre positions.
- Touch controls: drag-to-look + on-screen D-pad (up/down/left/right) + Ctrl sprint.
- Map floor = OSM raster tiles z16, 12×7 grid, aligned to the real tile grid.
- Sky gradient sphere follows the camera; daylight hemi + sun lighting.
- Buildings are desaturated grey boxes; one oversized slab still needs an area filter.

## Rendering (v5)

- Touch controls: drag-to-look + on-screen D-pad (up/down/left/right) + Ctrl sprint.
- Minecraft-style movement: WASD moves forward/back/left/right relative to camera yaw, Space up/Shift down.
- Sky shader: gradient + orbiting sun + rotating cloud layer passed as uniform to the sky material.
- Map floor = OSM raster tiles z16, 12×7 grid, aligned to the real tile grid.
- Landmarks: 5 low-poly shapes placed at metre positions.
- One oversized slab still needs an area filter in .

## Rendering (v6)

- Touch controls: drag-to-look + on-screen D-pad (up/down/left/right) + Ctrl sprint.
- Minecraft-style movement: WASD moves forward/back/left/right relative to camera yaw, Space up/Shift down.
- Sky shader: gradient + orbiting sun + rotating cloud layer (uniform ).
- Map floor = OSM raster tiles z16, 12×7 grid, aligned to the real tile grid.
- Landmarks: 5 low-poly shapes placed at metre positions.
- Black-screen bug fixed: added missing  uniform to sky ShaderMaterial.
- One oversized slab still needs an area filter in .

## Rendering (v7)

- Collision: point-in-polygon test against building footprints — camera stops at walls.
- Touch controls: drag-to-look + on-screen D-pad (up/down/left/right) + Ctrl sprint.
- Minecraft-style movement: WASD moves forward/back/left/right relative to camera yaw, Space up/Shift down.
- Sky shader: gradient + orbiting sun + rotating cloud layer (uniform ).
- Map floor = OSM raster tiles z16, 12×7 grid, aligned to the real tile grid (Z-fighting fixed: apron at y=-1).
- Landmarks: 5 low-poly shapes placed at metre positions.
- One oversized slab still needs an area filter in .

## Rendering (v8)

- Collision: removed — camera flies smoothly (no point-in-polygon test).
- Touch controls: drag-to-look + on-screen D-pad (up/down/left/right) + Ctrl sprint.
- Minecraft-style movement: WASD moves forward/back/left/right relative to camera yaw.
- Space: jump up fixed amount once per press.
- Shift: crouch down fixed amount once per press.
- Sky shader: gradient + orbiting sun + rotating cloud layer (uniform ).
- Map floor = OSM raster tiles z16, 12×7 grid, aligned to the real tile grid (Z-fighting fixed: apron at y=-1).
- Landmarks: 5 low-poly shapes placed at metre positions.
- One oversized slab still needs an area filter in .

## Known issues

- One oversized white slab near the start camera position — a building polygon that
  spans far beyond its block. Filter by footprint area (cap at ~20,000 m²) or drop
  polygons whose bbox spans > 300 m.
- No collision — camera flies through buildings (intended for now).
- Flat lighting, no windows yet; night mode with window shader not started.
- Water/river edge is approximate; Tonle Sap polygons are clipped by the bbox.

## Next steps (in order)

1. Filter the oversized slab, re-bake.
2. Landmarks from primitives: Wat Phnom, Independence Monument, Central Market dome,
   Royal Palace spires, Sisowath Quay riverside.
3. Car with arcade handling + chase camera (third person, rigid body = no animation).
4. Collision against building footprints (2D polygon test per frame).
5. Night mode: window stripes on world Y via shader.
6. Then: traffic (motos/tuk-tuks), signage, expand bbox or stream districts.

## Notes

- OSM data is ODbL — attribution is in the HUD, keep it.
- Height data was only present on ~4% of buildings (751/19,092 in the wider box),
  so heights come from footprint-area rules in `bake.js`.
- Overpass endpoints are flaky (502s); retry with backoff, the loop that worked is
  overpass-api.de → lz4 → kumi.
