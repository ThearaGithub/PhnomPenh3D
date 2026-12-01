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

// ---------- RUPP campus ----------
// The spawn point is RUPP, so the campus gets its own treatment: real heights
// for the named buildings, extra rooftop detail, trees and name labels.
const campusEl =
  (raw.elements || []).find((e) => e.id === 252392612 && e.geometry) ||
  (raw.elements || []).find(
    (e) => e.geometry && e.tags && /Royal University of Phnom Penh/.test(e.tags['name:en'] || '')
  );
const campus = campusEl ? ring(campusEl.geometry) : null;

function insideRing(r, x, z) {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], zi = r[i][1], xj = r[j][0], zj = r[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

function centroid(r) {
  let x = 0, z = 0;
  for (const p of r) { x += p[0]; z += p[1]; }
  return [x / r.length, z / r.length];
}

// Floors for the named campus buildings. OSM has almost no `building:levels`
// here, so the area heuristic turned a one-storey hall into a 67 m tower and a
// four-storey library into a 45 m slab. Source: campus layout + reference photos.
const RUPP_FLOORS = {
  41719944: 3,  // Meeting Hall (tall single hall)
  41719946: 0,  // pond, not a building
  41719948: 3,  // school block behind Building B
  41719949: 3,  // Building B (north)
  41719950: 3,
  41719951: 4,  // Building C
  41719952: 4,  // RUPP Library (old)
  41719955: 4,  // Building A
  41719957: 7,  // Faculty of Education (building:levels=7)
  173911031: 4, // Building D
  174025323: 5, // Building B, RUPP
  174025537: 5, // Hun Sen Building / T Building
  174400206: 6, // New Hun Sen Library
  184251890: 2, // Cafeteria
  184696953: 6, // CKCC
  220311777: 3, // Building C (IFL side)
  252392530: 4, // CJCC
  252392546: 1, // IFL Canteen
  281256381: 3, // IFL French Library
  281256382: 4, // IFL French Department
  281256383: 4, // IFL (building:levels=4)
  281256384: 3, // DMC
  804076911: 6, // RUPP STEM Building
};

const rupp = {
  name: 'Royal University of Phnom Penh',
  campus: campus,
  buildings: [], // indices into `buildings`
  labels: [],    // { i, name }
  ponds: [],
  lawns: [],
  paths: [],
};

for (const el of raw.elements || []) {
  if (el.type !== 'way' || !el.geometry) continue;
  const t = el.tags || {};
  const r = ring(el.geometry);
  const c = r.length ? centroid(r) : [0, 0];
  const onCampus = !!campus && insideRing(campus, c[0], c[1]);

  if (t.building && r.length >= 4) {
    const a = area(r);
    if (a < 8 || a > 20000) continue; // drop tiny & oversized slabs
    const lv = parseFloat(t['building:levels']);
    let h = heightFor(t, a, el.id);
    if (onCampus) {
      if (RUPP_FLOORS[el.id]) h = RUPP_FLOORS[el.id] * FLOOR;
      else if (!(lv > 0)) {
        // no level data: keep campus blocks low-rise instead of condo towers
        const floors = a > 1800 ? 5 : a > 800 ? 4 : a > 250 ? 3 : 2;
        h = floors * FLOOR;
      }
      rupp.buildings.push(buildings.length);
      if (t.name) rupp.labels.push({ i: buildings.length, name: t.name });
    }
    buildings.push([Math.round(h * 10) / 10, r]);
    continue;
  }

  if (t.highway && r.length >= 2) {
    const w = ROAD_WIDTH[t.highway] || 5;
    roads.push([w, r]);
    if (onCampus) rupp.paths.push([w, r]);
    continue;
  }

  if ((t.natural === 'water' || t.landuse === 'reservoir' || t.waterway === 'riverbank') && r.length >= 4) {
    waters.push(r);
    if (onCampus) rupp.ponds.push(r);
    continue;
  }

  if (t.waterway && r.length >= 2) {
    const w = t.waterway === 'river' ? 40 : t.waterway === 'canal' ? 14 : 6;
    waterLines.push([w, r]);
    continue;
  }

  if ((t.leisure === 'park' || t.landuse === 'grass' || t.landuse === 'recreation_ground' || t.landuse === 'cemetery') && r.length >= 4) {
    parks.push(r);
    if (onCampus && t.landuse === 'grass') rupp.lawns.push(r);
    continue;
  }
}

// Labels: keep the readable part of the name, drop the ", RUPP" noise.
for (const l of rupp.labels) {
  l.name = l.name
    .replace(/,\s*RUPP\b.*$/i, '')
    .replace(/\s*\(RUPP\)/i, '')
    .trim();
}

const out = { lat0: LAT0, lon0: LON0, mx: MX, mz: MZ, buildings, roads, waters, parks, waterLines, rupp };
fs.writeFileSync('data/scene.json', JSON.stringify(out));

const size = (fs.statSync('data/scene.json').size / 1048576).toFixed(2);
console.log(`buildings=${buildings.length} roads=${roads.length} water=${waters.length} parks=${parks.length} waterLines=${waterLines.length}`);
console.log(`rupp: ${rupp.buildings.length} buildings, ${rupp.labels.length} labels, ${rupp.ponds.length} ponds, ${rupp.lawns.length} lawns, ${rupp.paths.length} paths`);
console.log(`scene.json = ${size} MB`);
