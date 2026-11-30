# Phnom Penh 3D

**Play it: https://thearagithub.github.io/PhnomPenh3D/**

### Landmarks now visible
Wat Phnom, Independence Monument, Central Market dome, Royal Palace spires, and Sisowath Quay riverside are placed at metre positions throughout the city.

### Touch controls
Desktop: WASD + click-to-look + Shift down / Ctrl fast.
Mobile: drag to look + D-pad buttons (↑ ↓ ← →) + Ctrl for fast.

Central Phnom Penh, rebuilt from real OpenStreetMap data and flyable in the browser.
12,197 buildings and 4,371 road segments extruded at 1:1 scale, over the actual map
tiles of the city — about 5.1 × 3.9 km, from RUPP east to the Tonle Sap river.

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

You spawn at the Royal University of Phnom Penh, looking east toward the river.

## How the city is made

| Step | Command | Output |
| --- | --- | --- |
| fetch OSM data | Overpass query in `bake.js` header | `data/city.json` (11 MB) |
| bake geometry | `node bake.js` | `data/scene.json` (1.7 MB) |
| fetch map tiles | `node bake-tiles.js` | `data/tiles/` (84 tiles, z16) |
| view | open `index.html` | — |

Heights are not in the OSM data for ~96% of buildings, so `bake.js` derives them from
footprint area (shophouse rows low, big blocks tall) plus the `building:levels` tag
where present.

## Not done yet

- Collision — the camera flies through buildings
- Landmarks (Wat Phnom, Independence Monument, Central Market, Royal Palace)
- Cars, traffic, night lighting
- One oversized building polygon near the west edge needs an area filter

## Data

Building/road geometry © [OpenStreetMap](https://www.openstreetmap.org/copyright)
contributors, available under the [ODbL](https://opendatacommons.org/licenses/odbl/).
Map tiles © OpenStreetMap contributors. Attribution is shown in the game HUD and must
stay if you redistribute this.
