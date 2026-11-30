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

## Features status (live site verification via agent-browser)

| Feature | Status | Evidence |
|---------|--------|----------|
| **Loading screen removed** | ✅ **Deployed** | 0 occurrences of `id="loading"` in HTML; instant start ~0.4s |
| **Night mode window stripes** | ✅ **Deployed** | 3 `windowMeshes` in deployed `main.js`; window strips on buildings h > 30m |
| **Area filter (drop oversized buildings)** | ❌ **Not deployed** | 0 `area(` in deployed `main.js`; present in local commit `1be3571`; drops 2 slabs >20000 m² |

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

1. Overpass query (bbox Lat 11.5500–11.5850, Lon 104.8880–104.9500, buildings / highways / water / parks, `out geom`) → `data/city.json`. Endpoints are flaky: retry with backoff across `overpass-api.de`, `lz4.overpass-api.de`, `overpass.kumi.systems`.
2. `node bake.js` — projects lat/lon to metres (`LAT0=11.5675, LON0=104.93`, equirectangular), derives heights, writes compact arrays.
3. `node bake-tiles.js` — z16 tiles for the same bbox.
4. `main.js` composites tiles onto a canvas, aligns the plane to the real tile grid, extrudes every footprint, merges into one draw call.

Current extent: **12,195 buildings** (2 oversized slabs filtered by area filter), 4,371 roads, ~5.1 × 3.9 km.

Only ~4% of Phnom Penh buildings carry `building:levels`, so `bake.js` derives height from footprint area (small house 2–4 floors, shophouse row 3–7, condo 8–21, big block 12–37) plus `building:levels` where present.

## Conventions

- Coordinates: `x` east, `z` **south-negative** (`pz()` negates latitude), `y` up.
  Building shapes are authored as `Vector2(x, -z)`, then `ExtrudeGeometry` + `rotateX(-PI/2)` so depth becomes `+y`.
- Spawn: RUPP, 11.5685 / 104.8990, 90 m up, yaw `-PI/2` (east).
- Controls: `WASD` fly, `Space` up, `Left Shift` down, `Ctrl` fast, click to look, `Esc` release. HUD in `index.html` and the README table must match.
- Lighting: hemi + one directional sun, no shadow maps (integrated GPU).
- Sky is a gradient shader sphere that copies the camera position each frame.

## Known issues

- Area filter exists locally but **not deployed** to GitHub Pages (2 oversized slabs >20000 m² not removed yet)
- No collision; camera passes through buildings.
- Flat roofs, no windows (night mode adds window strips only).

## Next steps

1. **Deploy area filter** — re-bake with area filter, commit, push to GitHub Pages (trigger Pages rebuild). This will remove 2 oversized slabs and make all 3 features active on the live site.
2. Landmarks from primitives: Wat Phnom, Independence Monument, Central Market dome, Royal Palace spires, Sisowath Quay.
3. Drivable car, third person (rigid body — no animation work).
4. Collision against building footprints (2D polygon test).
5. Night windows via shader on world Y (already deployed).

## Build and run

```powershell
# Stop YASB while testing
& 'C:\Program Files\YASB\yasbc.exe' stop

# Build
& 'C:\Users\MK\Desktop\GnomeBar\build.ps1'

# Run
Start-Process 'C:\Users\MK\Desktop\GnomeBar\GnomeBar.exe'

# Restore YASB later
& 'C:\Program Files\YASB\yasbc.exe' start
```

Compiler: `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`

References: WPF assemblies, `System.Xaml`, `System.dll`, `System.Core.dll`, `System.Windows.Forms.dll`, `System.Drawing.dll`. All resolved by `build.ps1`.

Check errors:

```powershell
if (Test-Path "$env:LOCALAPPDATA\GnomeBar\error.log") {
    Get-Content "$env:LOCALAPPDATA\GnomeBar\error.log" -Tail 40
}
```

## Verification recipes

### Work area

```powershell
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v); }
'@
[Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
```

Expected with GnomeBar at 26 DIP: `{X=0,Y=32,Width=1920,Height=1048}`.

### Screenshots

Set PerMonitorV2 awareness before `CopyFromScreen`; otherwise captures are scaled to 1536 width. Existing artifacts are in `%TEMP%\gnomebar-*.png`.

### Fullscreen auto-hide

- `%TEMP%\fstest.exe`: borderless WinForms form covering the primary screen, 8-second timer.
- Launch, click inside, wait ~1 s; bar hides. After closure, bar returns.
- If missing, recompile `%TEMP%\fstest.cs` with `csc.exe`.

### Tray icon

- May be in taskbar overflow.
- UI Automation finds it by name `GnomeBar` (`SystemTray.NormalButton`, or a `ListItem` in the overflow flyout).
- Right-click opens the dark menu; "Hide bar" restores work area to `{0,0,1920,1080}`.

### Preview regeneration (privacy-safe)

- `%TEMP%\bgtest.exe`: borderless WinForms window, 1920×620, dark gradient with faint blue/mauve circles. Not topmost; too short to trigger fullscreen hide.
- Launch, click to focus, click status area (~`x=1790`, `y=16` at 32 px bar height), capture top 500 px, save to `GnomeBar\preview.png`, close `bgtest.exe`.
- If missing, recompile `%TEMP%\bgtest.cs`.
- Avoids exposing browser/chat content.

### Agent-browser workflow (mandatory)

- `agent-browser skills get core` **first** — do not guess flags or selectors.
- `agent-browser snapshot -i` **before** acting on any page.
- Click by `@ref` from snapshot, never by hand-written CSS or guessed coordinates.
- Re-snapshot after any navigation; stale refs fail with "no longer loaded".
- Screenshot after each meaningful action to confirm pixels changed.
- Two failed attempts on one approach = stop and report. Do not retry selector variants.
- Use `agent-browser skills get core` for version-matched guidance.
- Use a named session per task: `agent-browser session id --scope worktree --prefix task`, then `--session <name>` on every command.
- Kill Chrome by PID politely; never `taskkill /F /IM chrome.exe`.