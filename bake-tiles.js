// Download ESRI World Imagery tiles covering the scene bbox -> data/tiles/{z}/{x}/{y}.jpg
// Free tier, requires attribution: "Tiles © Esri" -- see https://www.arcgis.com/en/home/search.html
const fs = require('fs');
const path = require('path');

const Z = 16;
const B = { s: 11.55, w: 104.888, n: 11.585, e: 104.95 };

const lon2x = (lon) => ((lon + 180) / 360) * 2 ** Z;
const lat2y = (lat) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z;
};

const x0 = Math.floor(lon2x(B.w));
const x1 = Math.floor(lon2x(B.e));
const y0 = Math.floor(lat2y(B.n));
const y1 = Math.floor(lat2y(B.s));

const dir = path.join('data', 'tiles', String(Z));
fs.mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let got = 0, skipped = 0, failed = 0;
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const file = path.join(dir, `${x}_${y}.jpg`);
      if (fs.existsSync(file) && fs.statSync(file).size > 500) { skipped++; continue; }
      // ESRI MapServer path order is /tile/{z}/{row=y}/{col=x}
      const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${y}/${x}`;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'PhnomPenh3D/1.0 (local viewer)' } });
        if (!res.ok) { failed++; continue; }
        fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        got++;
      } catch (e) {
        failed++;
      }
      await sleep(120);
    }
  }
  fs.writeFileSync(
    path.join('data', 'tiles.json'),
    JSON.stringify({ z: Z, x0, y0, x1, y1, cols: x1 - x0 + 1, rows: y1 - y0 + 1 })
  );
  console.log(`tiles: got=${got} skipped=${skipped} failed=${failed} grid=${x1 - x0 + 1}x${y1 - y0 + 1}`);
})();