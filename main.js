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
camera.position.set(px(104.899), 90, pz(11.5685)); // RUPP, looking east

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

// ---------- buildings ----------
const geos = [];
const wallColor = new THREE.Color();
const roofColor = new THREE.Color();

// Muted Phnom Penh palette: painted walls, terracotta / metal / concrete roofs.
const WALLS = [
  0xf3ede2, 0xe8e0d1, 0xdcd3c2, 0xf7f4ed, 0xd5ccbc,
  0xc9c1b2, 0xeadec8, 0xdfe4d9, 0xd2dde3, 0xe3d6c8,
];
const ROOFS = [
  0xb5543f, 0xc06450, 0x9e4636, 0xa8624e, 0xc98f6a,
  0x8b8d90, 0x74797d, 0x5f8e8b, 0x6d8296, 0xc9cdd0,
];
// Taller blocks read as glass and concrete instead of painted shophouse walls.
const GLASS = new THREE.Color(0x9fb2c4);

for (const [h, ring] of data.buildings) {
  if (ring.length < 3 || h < 2) continue;
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);

  const seed = Math.abs(Math.round(ring[0][0] * 7 + ring[0][1] * 13));
  wallColor.setHex(WALLS[seed % WALLS.length]);
  roofColor.setHex(ROOFS[(seed >> 3) % ROOFS.length]);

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
}

const city = new THREE.Mesh(
  mergeGeometries(geos, false),
  new THREE.MeshLambertMaterial({ vertexColors: true })
);
scene.add(city);
geos.forEach((g) => g.dispose());
console.log('buildings:', data.buildings.length, 'verts:', city.geometry.attributes.position.count);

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
let yaw = -Math.PI / 2, pitch = -0.16;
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
