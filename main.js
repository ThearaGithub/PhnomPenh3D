import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LAT0 = 11.5675, LON0 = 104.93;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const MZ = 110540;
const px = (lon) => (lon - LON0) * MX;
const pz = (lat) => -(lat - LAT0) * MZ;

const HORIZON = 0xcfe0ee;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON, 500, 3600);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 12000);
camera.position.set(-4300, 110, -400); // over the RUPP campus

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

// ---------- sky ----------
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(6000, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x3f7fc4) },
      bottom: { value: new THREE.Color(HORIZON) },
      cloudPos: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; uniform vec2 cloudPos; varying vec3 vPos;
      void main(){
        float h = clamp(normalize(vPos).y * 1.6 + 0.15, 0.0, 1.0);
        gl_FragColor = vec4(mix(bottom, top, pow(h, 0.85)), 1.0);
      }`,
  })
);
scene.add(sky);

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xdcecff, 0x4a4d52, 1.15));
const sun = new THREE.DirectionalLight(0xfff2df, 1.5);
sun.position.set(-900, 1100, 700);
scene.add(sun);

const data = await fetch('./data/scene.json').then((r) => r.json());
const tiles = await fetch('./data/tiles.json').then((r) => r.json());
const rupp = data.rupp;

// ---------- map floor ----------
const lon2x = (lon) => ((lon + 180) / 360) * 2 ** tiles.z;
const xForLon = (n) => (n / 2 ** tiles.z) * 360 - 180;
const latForY = (n) => {
  const n2 = Math.PI - (2 * Math.PI * n) / 2 ** tiles.z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n2) - Math.exp(-n2)));
};

const west = xForLon(tiles.x0);
const east = xForLon(tiles.x1 + 1);
const north = latForY(tiles.y0);
const south = latForY(tiles.y1 + 1);

const canvas = document.createElement('canvas');
canvas.width = tiles.cols * 256;
canvas.height = tiles.rows * 256;
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#e8e4dc';
ctx.fillRect(0, 0, canvas.width, canvas.height);

await Promise.all(
  Array.from({ length: tiles.cols * tiles.rows }, (_, i) => {
    const cx = i % tiles.cols;
    const cy = Math.floor(i / tiles.cols);
    const img = new Image();
    img.src = `./data/tiles/${tiles.z}/${tiles.x0 + cx}_${tiles.y0 + cy}.jpg`;
    return img.decode().then(
      () => ctx.drawImage(img, cx * 256, cy * 256),
      () => {}
    );
  })
);

const mapTex = new THREE.CanvasTexture(canvas);
mapTex.colorSpace = THREE.SRGBColorSpace;
mapTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
mapTex.minFilter = THREE.LinearMipmapLinearFilter;

const w = px(east) - px(west);
const d = pz(south) - pz(north);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(w, d),
  new THREE.MeshLambertMaterial({ map: mapTex })
);
floor.rotation.x = -Math.PI / 2;
floor.position.set((px(east) + px(west)) / 2, 0.02, (pz(south) + pz(north)) / 2);
scene.add(floor);

// keep the world from ending in a hard edge
const apron = new THREE.Mesh(
  new THREE.PlaneGeometry(20000, 20000),
  new THREE.MeshLambertMaterial({ color: 0xb9c6b4 })
);
apron.rotation.x = -Math.PI / 2;
apron.position.y = -1;
scene.add(apron);

// ---------- roads ----------
// OSM centre lines turned into flat ribbons: asphalt for streets, pale concrete
// for footways, dashed centre lines on the wide roads. One merged mesh.
const ROAD_Y = 0.12;
const roadGeos = [];
const asphalt = new THREE.Color();

const ribbon = (pts, half, y, color) => {
  const n = pts.length;
  if (n < 2) return;
  const segN = [];
  for (let i = 0; i < n - 1; i++) {
    let dx = pts[i + 1][0] - pts[i][0];
    let dz = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dz);
    if (len < 0.05) { dx = 0; dz = 0; } else { dx /= len; dz /= len; }
    segN.push([-dz, dx]);
  }
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = segN[Math.max(0, i - 1)];
    const b = segN[Math.min(segN.length - 1, i)];
    let nx = a[0] + b[0], nz = a[1] + b[1];
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl; nz /= nl;
    const m = half / Math.max(0.4, nx * b[0] + nz * b[1]); // miter, clamped
    left.push([pts[i][0] + nx * m, pts[i][1] + nz * m]);
    right.push([pts[i][0] - nx * m, pts[i][1] - nz * m]);
  }
  const positions = new Float32Array((n - 1) * 18);
  const normals = new Float32Array((n - 1) * 18);
  const uvs = new Float32Array((n - 1) * 12);
  const colors = new Float32Array((n - 1) * 18);
  let p = 0, u = 0;
  for (let i = 0; i < n - 1; i++) {
    const quad = [left[i], right[i + 1], right[i], left[i], left[i + 1], right[i + 1]];
    for (const [x, z] of quad) {
      positions[p] = x; positions[p + 1] = y; positions[p + 2] = z;
      normals[p + 1] = 1;
      colors[p] = color.r; colors[p + 1] = color.g; colors[p + 2] = color.b;
      p += 3;
    }
    for (let k = 0; k < 6; k++) { uvs[u++] = 0; uvs[u++] = 0; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  roadGeos.push(g);
};

// Dashed centre line, walked by distance so the gaps stay regular around curves.
const dashes = (pts, y, color) => {
  const PERIOD = 14, DASH = 5, W = 0.16;
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[i + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len, uz = dz / len;
    for (let d = (PERIOD - (s % PERIOD)) % PERIOD; d + DASH <= len; d += PERIOD) {
      const ax = x1 + ux * d, az = z1 + uz * d;
      const bx = x1 + ux * (d + DASH), bz = z1 + uz * (d + DASH);
      ribbon([[ax, az], [bx, bz]], W, y, color);
    }
    s += len;
  }
};

const PATH_COLOR = new THREE.Color(0xa8a399);
const MARK_COLOR = new THREE.Color(0xd8d2c2);

for (const [width, pts] of data.roads) {
  if (!pts || pts.length < 2) continue;
  if (width <= 3.2) {
    ribbon(pts, width / 2, 0, PATH_COLOR);
    continue;
  }
  const major = width >= 11;
  const minor = width >= 7;
  asphalt.setHex(major ? 0x55585c : minor ? 0x5c5f63 : 0x676a6d);
  const j = 0.94 + ((Math.abs(Math.round(pts[0][0] * 3 + pts[0][1] * 7)) % 9) / 100);
  asphalt.multiplyScalar(j);
  ribbon(pts, width / 2, 0, asphalt);
  if (width >= 11) dashes(pts, 0.05, MARK_COLOR);
}

const roadMesh = new THREE.Mesh(
  mergeGeometries(roadGeos, false),
  new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })
);
roadMesh.position.y = ROAD_Y;
scene.add(roadMesh);
roadGeos.forEach((g) => g.dispose());
console.log('roads:', data.roads.length, 'verts:', roadMesh.geometry.attributes.position.count);

// ---------- RUPP ground ----------
// The satellite is only z16, so it goes soft at eye level. The campus gets its own
// ground layer: a soft green wash over the boundary (the photo still shows through),
// the lawns and ponds on top, and the footways from the road pass above those.
const campusShape = (ring) => {
  const pts = ring.slice();
  const last = pts[pts.length - 1];
  if (pts.length > 3 && Math.hypot(pts[0][0] - last[0], pts[0][1] - last[1]) < 0.01) pts.pop();
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
};

if (rupp && rupp.campus && rupp.campus.length >= 3) {
  const base = new THREE.Mesh(
    new THREE.ShapeGeometry(campusShape(rupp.campus)),
    new THREE.MeshLambertMaterial({
      color: 0x87956b,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.05;
  base.renderOrder = 2;
  scene.add(base);

  const groundGeos = [];
  const flatPatch = (ring, y, color) => {
    const g = new THREE.ShapeGeometry(campusShape(ring));
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = color.r;
      col[i * 3 + 1] = color.g;
      col[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    groundGeos.push(g);
  };

  const LAWN = new THREE.Color(0x6f8b4c);
  const WATER = new THREE.Color(0x35636a);
  for (const r of rupp.lawns || []) if (r.length >= 3) flatPatch(r, 0.06, LAWN);
  for (const r of rupp.ponds || []) if (r.length >= 3) flatPatch(r, 0.07, WATER);

  if (groundGeos.length) {
    const ground = new THREE.Mesh(
      mergeGeometries(groundGeos, false),
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );
    scene.add(ground);
    groundGeos.forEach((g) => g.dispose());
    console.log('campus ground:', rupp.lawns.length, 'lawns,', rupp.ponds.length, 'ponds');
  }
}

// ---------- buildings ----------
const geos = [];
const wallColor = new THREE.Color();
const roofColor = new THREE.Color();

// Muted Phnom Penh palette: painted walls, terracotta / metal / concrete roofs.
const WALLS = [
  0xf3ede2, 0xe8e0d1, 0xdcd3c2, 0xf7f4ed, 0xd5ccbc,
  0xc9c1b2, 0xeadec8, 0xefe7cf, 0xe7e2d2, 0xe3d6c8,
];
const ROOFS = [
  0xb5543f, 0xc06450, 0x9e4636, 0xa8624e, 0xc98f6a,
  0x8b8d90, 0x74797d, 0x5f8e8b, 0x6d8296, 0xc9cdd0,
];
// Taller blocks read as glass and concrete instead of painted shophouse walls.
const GLASS = new THREE.Color(0x9fb2c4);

// RUPP's blocks are cream / yellowish-white with grey tiled roofs, not the pale
// grey the generic palette gives them.
const RUPP_WALLS = [
  0xf3e7c6, 0xeee0b8, 0xf7efd9, 0xe9d9b0, 0xf1e4c0, 0xe4d2a6, 0xf5ead0,
];
const RUPP_ROOFS = [
  0x8f9295, 0x9aa0a2, 0x7b8084, 0xa8a39a, 0xb06a52, 0x8d8477,
];

// ---------- detail helpers (all merged into the same mesh) ----------
const paint = (g0, c) => {
  const g = g0.index ? g0.toNonIndexed() : g0;
  if (g !== g0) g0.dispose();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geos.push(g);
};

const box = (w, hh, d, x, y, z, c) => {
  const g = new THREE.BoxGeometry(w, hh, d);
  g.translate(x, y + hh / 2, z);
  paint(g, c);
};

const mulberry32 = (a) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const insideRing = (r, x, z) => {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], zi = r[i][1], xj = r[j][0], zj = r[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};

const distToParts = (r, x, z, closed) => {
  let best = Infinity;
  const n = r.length;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [x1, z1] = r[i];
    const [x2, z2] = r[(i + 1) % n];
    const dx = x2 - x1, dz = z2 - z1;
    const len = dx * dx + dz * dz;
    let t = len ? ((x - x1) * dx + (z - z1) * dz) / len : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
    if (d < best) best = d;
  }
  return best;
};

const CONCRETE = new THREE.Color(0xcdc8bb);
const DARK_CONCRETE = new THREE.Color(0x9b988f);
const STEEL = new THREE.Color(0x8d989e);
const GLASS_BAND = new THREE.Color(0x64788a);

// Ribbon windows: a thin band per storey pushed just proud of each wall, so the
// campus blocks read as buildings instead of blank extrusions.
const addCampusWindows = (ring, h) => {
  if (h < 6) return;
  let signed = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    signed += x1 * z2 - x2 * z1;
  }
  const ccw = signed > 0;
  for (let lvl = 1; lvl * 3.2 < h - 1.6; lvl++) {
    const y = lvl * 3.2 - 1.0;
    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i];
      const [x2, z2] = ring[(i + 1) % ring.length];
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 3 || len > 80) continue;
      let nx = dz / len, nz = -dx / len;
      if (!ccw) { nx = -nx; nz = -nz; }
      const g = new THREE.BoxGeometry(len + 0.12, 0.88, 0.14);
      g.rotateY(Math.atan2(-dz, dx));
      g.translate((x1 + x2) / 2 + nx * 0.08, y, (z1 + z2) / 2 + nz * 0.08);
      paint(g, GLASS_BAND);
    }
  }
};

// Roof detail for the campus blocks: a parapet band, stair penthouse, water
// tank, a few AC units, and an antenna on the taller buildings. Still one mesh.
const addCampusDetail = (ring, h, seed) => {
  addCampusWindows(ring, h);
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const band = new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: false, curveSegments: 1 });
  band.rotateX(-Math.PI / 2);
  band.translate(0, h, 0);
  paint(band, CONCRETE);

  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const [x, z] of ring) {
    if (x < minx) minx = x;
    if (x > maxx) maxx = x;
    if (z < minz) minz = z;
    if (z > maxz) maxz = z;
  }
  const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
  const w = maxx - minx, d = maxz - minz;
  if (w < 9 || d < 8) return;

  const pw = Math.min(6, Math.max(2.6, w * 0.22));
  const pd = Math.min(5, Math.max(2.2, d * 0.22));
  box(pw, 2.9, pd, cx, h + 0.7, cz, DARK_CONCRETE);

  const tank = new THREE.CylinderGeometry(1, 1, 2, 8);
  tank.translate(cx + pw * 0.35, h + 0.7 + 2.9 + 0.2, cz + pd * 0.3);
  paint(tank, STEEL);

  const rand = mulberry32(seed | 0);
  if (w > 14 && d > 12) {
    for (let k = 0; k < 3; k++) {
      box(1.4, 0.8, 1.0, cx + (rand() - 0.5) * w * 0.55, h + 0.7, cz + (rand() - 0.5) * d * 0.55, STEEL);
    }
  }
  if (h >= 16) {
    const ant = new THREE.CylinderGeometry(0.09, 0.09, 6, 4);
    ant.translate(cx - w * 0.3, h + 0.7 + 3, cz - d * 0.3);
    paint(ant, STEEL);
  }
};

// Campus trees: broadleaf street trees, packed into the lawns between the
// buildings and kept off the ponds, paths and roofs.
const addCampusTrees = () => {
  if (!rupp || !rupp.campus || rupp.campus.length < 3) return;
  const campus = rupp.campus;
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const [x, z] of campus) {
    if (x < minx) minx = x;
    if (x > maxx) maxx = x;
    if (z < minz) minz = z;
    if (z > maxz) maxz = z;
  }
  const buildings = rupp.buildings.map((i) => data.buildings[i][1]);
  const ponds = rupp.ponds || [];
  const paths = (rupp.paths || []).map((p) => p[1]);

  const rand = mulberry32(20261130);
  const CELL = 6;
  const grid = new Map();
  const near = (x, z) => {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const bucket = grid.get((gx + i) + ',' + (gz + j));
        if (!bucket) continue;
        for (const [px2, pz2] of bucket) if (Math.hypot(px2 - x, pz2 - z) < 6) return true;
      }
    }
    return false;
  };
  const remember = (x, z) => {
    const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push([x, z]);
  };

  const greens = [0x4a7a3d, 0x588a45, 0x3f6b35, 0x6b8f4a, 0x517d3f].map((c) => new THREE.Color(c));
  const bark = new THREE.Color(0x6b5844);
  let placed = 0;

  for (let tries = 0; tries < 40000 && placed < 480; tries++) {
    const x = minx + rand() * (maxx - minx);
    const z = minz + rand() * (maxz - minz);
    if (!insideRing(campus, x, z)) continue;
    if (near(x, z)) continue;
    let ok = true;
    for (const r of buildings) if (distToParts(r, x, z, true) < 4) { ok = false; break; }
    if (!ok) continue;
    for (const r of ponds) if (insideRing(r, x, z) || distToParts(r, x, z, true) < 3) { ok = false; break; }
    if (!ok) continue;
    for (const r of paths) if (distToParts(r, x, z, false) < 4.5) { ok = false; break; }
    if (!ok) continue;

    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 3, 5);
    trunk.translate(x, 1.5, z);
    paint(trunk, bark);

    const canopy = new THREE.IcosahedronGeometry(1, 0);
    canopy.scale(2.3 + rand() * 0.9, 2 + rand() * 1, 2.3 + rand() * 0.9);
    canopy.translate(x, 3.8 + rand() * 0.5, z);
    paint(canopy, greens[Math.floor(rand() * greens.length)]);

    remember(x, z);
    placed++;
  }
  console.log('campus trees:', placed);
};

const campusSet = new Set(rupp ? rupp.buildings : []);

for (let bi = 0; bi < data.buildings.length; bi++) {
  const [h, ring] = data.buildings[bi];
  if (ring.length < 3 || h < 2) continue;
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);

  const seed = Math.abs(Math.round(ring[0][0] * 7 + ring[0][1] * 13));
  const inCampus = campusSet.has(bi);
  if (inCampus) {
    wallColor.setHex(RUPP_WALLS[seed % RUPP_WALLS.length]);
    roofColor.setHex(RUPP_ROOFS[(seed >> 3) % RUPP_ROOFS.length]);
  } else {
    wallColor.setHex(WALLS[seed % WALLS.length]);
    roofColor.setHex(ROOFS[(seed >> 3) % ROOFS.length]);
  }

  const tint = h > 45 ? Math.min(0.45, (h - 45) / 150) : 0;
  if (tint > 0) wallColor.lerp(GLASS, tint);
  const jitter = 0.94 + ((seed % 11) / 100);
  wallColor.multiplyScalar(jitter);
  roofColor.multiplyScalar(jitter);

  const count = g.attributes.position.count;
  const nrm = g.attributes.normal;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // roof caps get the roof colour, walls keep the wall colour
    const c = nrm.getY(i) > 0.6 ? roofColor : wallColor;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geos.push(g);

  if (campusSet.has(bi)) addCampusDetail(ring, h, seed);
}

addCampusTrees();

const city = new THREE.Mesh(
  mergeGeometries(geos, false),
  new THREE.MeshLambertMaterial({ vertexColors: true })
);
scene.add(city);
geos.forEach((g) => g.dispose());
console.log('buildings:', data.buildings.length, 'verts:', city.geometry.attributes.position.count);

// ---------- campus labels ----------
const labelLayer = document.getElementById('labels');
const labels = (rupp && rupp.labels ? rupp.labels : []).map(({ i, name }) => {
  const [h, ring] = data.buildings[i];
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  x /= ring.length;
  z /= ring.length;
  const el = document.createElement('div');
  el.textContent = name;
  if (labelLayer) labelLayer.appendChild(el);
  return { el, pos: new THREE.Vector3(x, h + 5, z) };
});
const labelV = new THREE.Vector3();

const updateLabels = () => {
  if (!labels.length) return;
  camera.updateMatrixWorld();
  const shown = [];
  const ordered = labels
    .map((l) => ({ l, dist: camera.position.distanceTo(l.pos) }))
    .sort((a, b) => a.dist - b.dist);
  for (const { l, dist } of ordered) {
    labelV.copy(l.pos).project(camera);
    const onScreen = labelV.z < 1 && Math.abs(labelV.x) < 0.9 && Math.abs(labelV.y) < 0.9;
    if (!onScreen || dist > 620) {
      l.el.style.opacity = 0;
      continue;
    }
    const x = (labelV.x * 0.5 + 0.5) * innerWidth;
    const y = (-labelV.y * 0.5 + 0.5) * innerHeight;
    const half = l.el.offsetWidth / 2 + 6;
    if (x - half < 4 || x + half > innerWidth - 4 || y < 18 || y > innerHeight - 96) {
      l.el.style.opacity = 0;
      continue;
    }
    let clear = true;
    for (const p of shown) {
      if (Math.abs(p[0] - x) < p[2] + half && Math.abs(p[1] - y) < 24) { clear = false; break; }
    }
    if (!clear) {
      l.el.style.opacity = 0;
      continue;
    }
    shown.push([x, y, half]);
    l.el.style.left = x.toFixed(0) + 'px';
    l.el.style.top = y.toFixed(0) + 'px';
    l.el.style.opacity = Math.max(0, Math.min(1, (620 - dist) / 160)).toFixed(2);
  }
};

// ---------- landmarks (low‑poly primitives, metre positions) ----------
const addLandmark = (geometry, material, lat, lon, scl) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(px(lon), scl, pz(lat));
  m.scale.set(scl, scl, scl);
  scene.add(m);
};

// Wat Phnom – temple on a hill
addLandmark(
  new THREE.BoxGeometry(80, 120, 80),
  new THREE.MeshLambertMaterial({ color: 0xc9a67b, flatShading: true }),
  11.5624, 104.9257, 1.2
);
// Independence Monument – naga stupa
addLandmark(
  new THREE.ConeGeometry(60, 140, 16),
  new THREE.MeshLambertMaterial({ color: 0x8fbfc9, flatShading: true }),
  11.5680, 104.9304, 1.2
);
// Central Market – dome
addLandmark(
  new THREE.OctahedronGeometry(90, 0),
  new THREE.MeshLambertMaterial({ color: 0xffe5b4, flatShading: true }),
  11.5613, 104.9304, 1.0
);
// Royal Palace – spires (two tapering boxes)
const palace = new THREE.Group();
const p1 = new THREE.Mesh(new THREE.BoxGeometry(70, 180, 70),
  new THREE.MeshLambertMaterial({ color: 0x8fbfc9, flatShading: true }));
p1.position.set(px(104.9350), 90, pz(11.5680));
const p2 = new THREE.Mesh(new THREE.BoxGeometry(50, 120, 50),
  new THREE.MeshLambertMaterial({ color: 0x8fbfc9, flatShading: true }));
p2.position.set(px(104.9350), 60, pz(11.5680));
p2.rotation.z = Math.PI / 4;
palace.add(p1);
palace.add(p2);
palace.position.set(px(104.9350), 75, pz(11.5680));
scene.add(palace);
// Sisowath Quay – riverside (a long thin box following the river bend)
addLandmark(
  new THREE.BoxGeometry(400, 10, 20),
  new THREE.MeshLambertMaterial({ color: 0x8fb9a8, flatShading: true }),
  11.5580, 104.9400, 1.0
);

console.log('landmarks placed');

// ---------- fly camera ----------
let yaw = Math.PI, pitch = -0.30;
const keys = new Set();
const dir = { x: 0, z: 0 }; // touch D-pad state
let touchId = null;
const drag = { start: { x: 0, y: 0 }, delta: { x: 0, y: 0 } };

// --- pointer lock (desktop) ---
renderer.domElement.addEventListener('click', () => renderer.domElement.requestPointerLock());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  yaw -= e.movementX * 0.0022;
  pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.0022));
});
addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== renderer.domElement) {
    // pointer unlocked — fall back to touch controls
    document.body.style.userSelect = 'none';
  } else {
    document.body.style.userSelect = 'auto';
  }
});

// --- touch (mobile) ---
const addTouch = () => {
  const dpad = document.createElement('div');
  dpad.style.position = 'absolute';
  dpad.style.bottom = '120px';
  dpad.style.left = 'calc(50% - 80px)';
  dpad.style.width = '160px';
  dpad.style.height = '160px';
  dpad.style.background = 'rgba(10,12,14,.7)';
  dpad.style.borderRadius = '50%';
  dpad.style.touchAction = 'none';
  dpad.style.userSelect = 'none';
  dpad.style.transition = 'opacity .2s';
  // up
  const du = document.createElement('div');
  du.style.position = 'absolute';
  du.style.top = '4px';
  du.style.left = '80px';
  du.style.width = '40px';
  du.style.height = '40px';
  du.style.background = 'rgba(255,255,255,.3)';
  du.style.borderRadius = '50';
  du.onmousedown = du.ontouchstart = (e) => { e.preventDefault(); dir.z -= 1; };
  du.onmouseup = du.onmouseout = du.onmouseleave = () => { dir.z += 1; };
  dpad.append(du);
  // down
  const dd = du.cloneNode(true);
  dd.style.top = 'unset';
  dd.style.bottom = '4px';
  dd.style.left = '80px';
  dd.onmousedown = dd.ontouchstart = (e) => { e.preventDefault(); dir.z += 1; };
  dd.onmouseup = dd.onmouseout = dd.onmouseleave = () => { dir.z -= 1; };
  dpad.append(dd);
  // left
  const dl = du.cloneNode(true);
  dl.style.top = '80px';
  dl.style.left = '4px';
  dl.onmousedown = dl.ontouchstart = (e) => { e.preventDefault(); dir.x -= 1; };
  dl.onmouseup = dl.onmouseout = dl.onmouseleave = () => { dir.x += 1; };
  dpad.append(dl);
  // right
  const dr = dl.cloneNode(true);
  dr.style.top = '80px';
  dr.style.left = 'unset';
  dr.style.right = '4px';
  dr.onmousedown = dr.ontouchstart = (e) => { e.preventDefault(); dir.x += 1; };
  dr.onmouseup = dr.onmouseout = dr.onmouseleave = () => { dir.x -= 1; };
  dpad.append(dr);
  document.body.append(dpad);

  // touch rotate
  const onTouchStart = (e) => {
    touchId = e.changedTouches ? e.changedTouches[0].identifier : null;
    drag.start = { x: e.clientX, y: e.clientY };
  };
  const onTouchMove = (e) => {
    if (touchId === null) return;
    const t = e.changedTouches ? e.changedTouches.find(t => t.identifier === touchId) : null;
    if (!t) return;
    drag.delta.x = t.clientX - drag.start.x;
    drag.delta.y = t.clientY - drag.start.y;
    yaw -= drag.delta.x * 0.0022;
    pitch = Math.max(-1.5, Math.min(1.5, pitch - drag.delta.y * 0.0022));
    drag.start = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = () => { touchId = null; };
  addEventListener('touchstart', onTouchStart);
  addEventListener('touchmove', onTouchMove);
  addEventListener('touchend', onTouchEnd);
  addEventListener('pointerup', onTouchEnd);
  addEventListener('pointercancel', onTouchEnd);
};

// --- keyboard (desktop + fallback) ---
addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));

// --- fast / sprint ---
let speed = 90;

const clock = new THREE.Clock();
const move = new THREE.Vector3();

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);

  // rotate camera from pointer / drag
  camera.rotation.set(pitch, yaw, 0, 'YXZ');

  // sprint is read every frame so Ctrl works while moving
  speed = (keys.has('ControlLeft') || keys.has('ControlRight')) ? 420 : 90;

  // movement relative to camera yaw (Minecraft-style)
  move.set(0, 0, 0);
  if (keys.has('KeyW')) move.z -= 1; // forward
  if (keys.has('KeyS')) move.z += 1; // backward
  if (keys.has('KeyA')) move.x -= 1; // left
  if (keys.has('KeyD')) move.x += 1; // right
  if (keys.has('Space')) move.y += 1; // up
  if (keys.has('ShiftLeft')) move.y -= 1; // down
  move.x += dir.x; // touch D-pad
  move.z += dir.z;
  // apply the camera's rotation to the movement vector so W always goes where you look
  move.applyEuler(camera.rotation);
  camera.position.addScaledVector(move, speed * dt);

  // sun position orbits slowly
  const sunTheta = performance.now() / 3000;
  sun.position.set(900 * Math.sin(sunTheta), 600, 900 * Math.cos(sunTheta));

  // simple cloud shader: rotating noise layer in the sky
  const cloudPos = camera.position.clone().add(new THREE.Vector3(0, 200, 0));
  const cloudUv = new THREE.Vector2(cloudPos.x * 0.008 + performance.now() / 10000, cloudPos.z * 0.008 - performance.now() / 10000);
  sky.material.uniforms.cloudPos.value = cloudUv;

  updateLabels();

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const loadingEl = document.getElementById('loading');
if (loadingEl) loadingEl.classList.add('hide');
tick();
