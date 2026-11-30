// Bake raw Overpass data into a compact, metre-projected scene file.
// Usage: node bake.js
const fs = require('fs');

const raw = JSON.parse(fs.readFileSync('data/city.json', 'utf8'));

// Origin: centre of the slice (Sisowath Quay / Royal Palace area)
const LAT0 = 11.5675;
const LON0 = 104.9300;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const MZ = 110540;

const px = (lon) => (lon - LON0) * MX;
const pz = (lat) => -(lat - LAT0) * MZ;

function ring(geom) {
  const out = [];
  for (const p of geom) {
    const x = Math.round(px(p.lon) * 10) / 10;
    const z = Math.round(pz(p.lat) * 10) / 10;
    const last = out[out.length - 1];
    if (!last || Math.hypot(x - last[0], z - last[1]) > 0.4) out.push([x, z]);
  }
  return out;
}

function area(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, z1] = r[i];
    const [x2, z2] = r[(i + 1) % r.length];
    a += x1 * z2 - x2 * z1;
  }
  return Math.abs(a) / 2;
}

const FLOOR = 3.2;

function heightFor(tags, a, id) {
  const lv = parseFloat(tags['building:levels']);
  if (lv > 0) return Math.min(lv, 60) * FLOOR;

  const kind = tags.building || '';
  const seed = Math.abs(id * 2654435761 % 1000) / 1000;

  let floors;
  if (a > 2000) floors = 12 + Math.floor(seed * 26);        // mall / big block
  else if (a > 900) floors = 8 + Math.floor(seed * 14);      // condo tower
  else if (a > 400) floors = 4 + Math.floor(seed * 8);
  else if (a > 120) floors = 3 + Math.floor(seed * 5);       // shophouse row
  else floors = 2 + Math.floor(seed * 3);                    // small house

  if (kind === 'apartment' || kind === 'office' || kind === 'hotel') floors += 4;
  return floors * FLOOR;
}

const ROAD_WIDTH = {
  motorway: 16, trunk: 15, primary: 14, secondary: 11, tertiary: 9,
  residential: 7, unclassified: 6, service: 4.5, living_street: 6,
  pedestrian: 8, footway: 2.2, path: 2, steps: 3, cycleway: 2.5,
};

const buildings = [];
const roads = [];
const waters = [];
const parks = [];
const waterLines = [];

for (const el of raw.elements || []) {
  if (el.type !== 'way' || !el.geometry) continue;
  const t = el.tags || {};
  const r = ring(el.geometry);

  if (t.building && r.length >= 4) {
    const a = area(r);
    if (a < 8 || a > 20000) continue; // drop tiny & oversized slabs
    buildings.push([Math.round(heightFor(t, a, el.id) * 10) / 10, r]);
    continue;
}

  if (t.highway && r.length >= 2) {
    const w = ROAD_WIDTH[t.highway] || 5;
    roads.push([w, r]);
    continue;
  }

  if ((t.natural === 'water' || t.landuse === 'reservoir' || t.waterway === 'riverbank') && r.length >= 4) {
    waters.push(r);
    continue;
  }

  if (t.waterway && r.length >= 2) {
    const w = t.waterway === 'river' ? 40 : t.waterway === 'canal' ? 14 : 6;
    waterLines.push([w, r]);
    continue;
  }

  if ((t.leisure === 'park' || t.landuse === 'grass' || t.landuse === 'recreation_ground' || t.landuse === 'cemetery') && r.length >= 4) {
    parks.push(r);
    continue;
  }
}

const out = { lat0: LAT0, lon0: LON0, mx: MX, mz: MZ, buildings, roads, waters, parks, waterLines };
fs.writeFileSync('data/scene.json', JSON.stringify(out));

const size = (fs.statSync('data/scene.json').size / 1048576).toFixed(2);
console.log(`buildings=${buildings.length} roads=${roads.length} water=${waters.length} parks=${parks.length} waterLines=${waterLines.length}`);
console.log(`scene.json = ${size} MB`);
