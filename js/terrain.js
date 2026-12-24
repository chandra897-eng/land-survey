// Terrain: elevation grid from Terrarium DEM tiles, contour generation, slope stats, 3D view.
import { DEM_URL, fetchTile, lon2x, lat2y } from './offline.js';
import { localPlane, outline } from './geo.js';

const tileCache = new Map();
const DEM_ZOOM = 14;

async function loadTile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const p = (async () => {
    const url = DEM_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const res = await fetchTile(url);
    if (!res.ok) throw new Error('DEM tile ' + res.status);
    const bmp = await createImageBitmap(await res.blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, 256, 256).data;
    const e = new Float32Array(256 * 256);
    for (let i = 0; i < e.length; i++) e[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    return e;
  })();
  tileCache.set(key, p);
  p.catch(() => tileCache.delete(key));
  return p;
}

// Elevation sampler in fractional pixel space at DEM_ZOOM.
function pixelCoords(lat, lon) {
  const n = 2 ** DEM_ZOOM, r = lat * Math.PI / 180;
  return { px: (lon + 180) / 360 * n * 256, py: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n * 256 };
}

export async function elevationGrid(bbox, nx = 90) {
  const z = DEM_ZOOM;
  const x0 = lon2x(bbox.west, z), x1 = lon2x(bbox.east, z), y0 = lat2y(bbox.north, z), y1 = lat2y(bbox.south, z);
  const tiles = {};
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tiles[`${x}/${y}`] = await loadTile(z, x, y);
  const at = (gx, gy) => {
    const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256);
    const t = tiles[`${tx}/${ty}`];
    if (!t) return NaN;
    return t[(Math.min(255, Math.max(0, Math.floor(gy - ty * 256)))) * 256 + Math.min(255, Math.max(0, Math.floor(gx - tx * 256)))];
  };
  const sample = (lat, lon) => {
    const { px, py } = pixelCoords(lat, lon);
    const fx = px - 0.5, fy = py - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), dx = fx - ix, dy = fy - iy;
    const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
    return a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + c * (1 - dx) * dy + d * dx * dy;
  };
  const latMid = (bbox.north + bbox.south) / 2;
  const wM = (bbox.east - bbox.west) * 111320 * Math.cos(latMid * Math.PI / 180), hM = (bbox.north - bbox.south) * 110574;
  const ny = Math.max(10, Math.round(nx * hM / wM));
  const z_ = new Float32Array(nx * ny);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const lat = bbox.north - (bbox.north - bbox.south) * j / (ny - 1);
    const lon = bbox.west + (bbox.east - bbox.west) * i / (nx - 1);
    const v = sample(lat, lon); z_[j * nx + i] = v;
    if (isFinite(v)) { min = Math.min(min, v); max = Math.max(max, v); }
  }
  const toLatLon = (i, j) => ({ lat: bbox.north - (bbox.north - bbox.south) * j / (ny - 1), lon: bbox.west + (bbox.east - bbox.west) * i / (nx - 1) });
  const pixelM = 156543.03392 * Math.cos(latMid * Math.PI / 180) / 2 ** z;
  return { nx, ny, z: z_, min, max, bbox, sample, toLatLon, cellW: wM / (nx - 1), cellH: hM / (ny - 1), sourceRes: pixelM };
}

export function niceInterval(relief) {
  const opts = [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100];
  return opts.find(v => relief / v <= 14) || 100;
}

// Marching squares → joined polylines (grid coordinates), per level.
export function contours(grid, interval) {
  const { nx, ny, z } = grid;
  const levels = [];
  for (let L = Math.ceil(grid.min / interval) * interval; L <= grid.max; L += interval) levels.push(+L.toFixed(3));
  const out = [];
  for (const L of levels) {
    const segs = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = z[j * nx + i], b = z[j * nx + i + 1], c = z[(j + 1) * nx + i + 1], d = z[(j + 1) * nx + i];
      if (![a, b, c, d].every(isFinite)) continue;
      const idx = (a >= L) << 3 | (b >= L) << 2 | (c >= L) << 1 | (d >= L);
      if (idx === 0 || idx === 15) continue;
      const lerp = (v1, v2) => (L - v1) / (v2 - v1);
      const T = [i + lerp(a, b), j], R = [i + 1, j + lerp(b, c)], B = [i + lerp(d, c), j + 1], Lf = [i, j + lerp(a, d)];
      const center = (a + b + c + d) / 4 >= L;
      const table = {
        1: [[Lf, B]], 2: [[B, R]], 3: [[Lf, R]], 4: [[T, R]], 5: center ? [[Lf, T], [B, R]] : [[Lf, B], [T, R]],
        6: [[T, B]], 7: [[Lf, T]], 8: [[Lf, T]], 9: [[T, B]], 10: center ? [[T, R], [Lf, B]] : [[Lf, T], [B, R]],
        11: [[T, R]], 12: [[Lf, R]], 13: [[B, R]], 14: [[Lf, B]],
      };
      table[idx].forEach(s => segs.push(s));
    }
    out.push({ level: L, lines: joinSegments(segs) });
  }
  return { interval, levels: out };
}

function joinSegments(segs) {
  const key = p => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
  const map = new Map();
  segs.forEach((s, i) => { for (const p of s) { const k = key(p); if (!map.has(k)) map.set(k, []); map.get(k).push(i); } });
  const used = new Uint8Array(segs.length), lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [segs[i][0], segs[i][1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const end = dir ? line[line.length - 1] : line[0];
        const next = (map.get(key(end)) || []).find(k => !used[k]);
        if (next == null) break;
        used[next] = 1;
        const s = segs[next], other = key(s[0]) === key(end) ? s[1] : s[0];
        dir ? line.push(other) : line.unshift(other);
      }
    }
    if (line.length >= 3) lines.push(chaikin(line));
  }
  return lines;
}

function chaikin(pts) {
  if (pts.length < 4) return pts;
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    out.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function bboxAround(stations, padFrac = 0.35, minPadM = 40) {
  let n = -90, s = 90, e = -180, w = 180;
  stations.forEach(p => { n = Math.max(n, p.lat); s = Math.min(s, p.lat); e = Math.max(e, p.lon); w = Math.min(w, p.lon); });
  const latPad = Math.max((n - s) * padFrac, minPadM / 110574);
  const lonPad = Math.max((e - w) * padFrac, minPadM / (111320 * Math.cos((n + s) / 2 * Math.PI / 180)));
  return { north: n + latPad, south: s - latPad, east: e + lonPad, west: w - lonPad };
}

// Only the ground heights, for several blocks at once
export const groundOnly = async stations => ({ grid: await elevationGrid(bboxAround(stations, .25, 45)) });

// Terrain analysis for a parcel: elevations at stations + statistics inside polygon.
export async function analyse(stations) {
  const bbox = bboxAround(stations);
  const grid = await elevationGrid(bbox);
  const plane = localPlane(stations);
  const poly = outline(stations).map(s => plane.project(s.lat, s.lon));
  const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    if ((poly[i].y > y) !== (poly[j].y > y) && x < (poly[j].x - poly[i].x) * (y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; } return c; };
  let n = 0, sum = 0, mn = Infinity, mx = -Infinity, slopeSum = 0, slopeMax = 0;
  const { nx, ny, z } = grid;
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const ll = grid.toLatLon(i, j), p = plane.project(ll.lat, ll.lon);
    if (!inside(p.x, p.y)) continue;
    const v = z[j * nx + i];
    const gx = (z[j * nx + i + 1] - z[j * nx + i - 1]) / (2 * grid.cellW), gy = (z[(j + 1) * nx + i] - z[(j - 1) * nx + i]) / (2 * grid.cellH);
    const slope = Math.hypot(gx, gy) * 100;
    n++; sum += v; mn = Math.min(mn, v); mx = Math.max(mx, v); slopeSum += slope; slopeMax = Math.max(slopeMax, slope);
  }
  const stationElev = stations.map(s => grid.sample(s.lat, s.lon));
  if (!n) { mn = Math.min(...stationElev); mx = Math.max(...stationElev); sum = stationElev.reduce((a, b) => a + b, 0); n = stationElev.length; }
  const relief = grid.max - grid.min;
  const interval = niceInterval(relief);
  return { grid, contours: contours(grid, interval), stationElev,
    stats: { min: mn, max: mx, mean: sum / n, slopeMean: n ? slopeSum / n : 0, slopeMax, interval, relief } };
}

// ---------- 3D view (canvas, painter's algorithm) ----------
export function render3D(canvas, terrain, stations, opts = {}) {
  const state = { az: opts.az ?? 35, el: opts.el ?? 35, ex: opts.ex ?? 3, dragging: null };
  const { grid } = terrain;
  const step = Math.max(1, Math.round(grid.nx / 60));
  const plane = localPlane(stations);
  const pts = [], cols = Math.floor((grid.nx - 1) / step) + 1, rows = Math.floor((grid.ny - 1) / step) + 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = c * step, j = r * step, ll = grid.toLatLon(i, j), p = plane.project(ll.lat, ll.lon);
    pts.push({ x: p.x, y: p.y, z: grid.z[j * grid.nx + i] });
  }
  const boundary = [];
  const ring = outline(stations);
  ring.forEach((s, k) => {
    const t = ring[(k + 1) % ring.length];
    for (let u = 0; u <= 1; u += 0.05) {
      const lat = s.lat + (t.lat - s.lat) * u, lon = s.lon + (t.lon - s.lon) * u, p = plane.project(lat, lon);
      boundary.push({ x: p.x, y: p.y, z: grid.sample(lat, lon) });
    }
  });
  const zMid = (grid.min + grid.max) / 2;
  const span = Math.max(...pts.map(p => Math.max(Math.abs(p.x), Math.abs(p.y)))) || 1;

  function draw() {
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#dfe9f3'); g.addColorStop(1, '#f7f9fb');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const az = state.az * Math.PI / 180, el = state.el * Math.PI / 180, scale = Math.min(W, H) * 0.42 / span;
    const proj = p => {
      const x = p.x * Math.cos(az) - p.y * Math.sin(az), y = p.x * Math.sin(az) + p.y * Math.cos(az);
      const zz = (p.z - zMid) * state.ex;
      return { sx: W / 2 + x * scale, sy: H * 0.55 - (y * Math.sin(el) + zz * Math.cos(el)) * scale, depth: y * Math.cos(el) - zz * Math.sin(el) };
    };
    const P = pts.map(proj), quads = [];
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      const pa = pts[a], pb = pts[b], pd = pts[d];
      const ux = pb.x - pa.x, uy = pb.y - pa.y, uz = (pb.z - pa.z) * state.ex, vx = pd.x - pa.x, vy = pd.y - pa.y, vz = (pd.z - pa.z) * state.ex;
      let nx_ = uy * vz - uz * vy, ny_ = uz * vx - ux * vz, nz_ = ux * vy - uy * vx; const nl = Math.hypot(nx_, ny_, nz_) || 1;
      nx_ /= nl; ny_ /= nl; nz_ /= nl; if (nz_ < 0) { nx_ = -nx_; ny_ = -ny_; nz_ = -nz_; }
      const light = Math.max(0.25, 0.55 * nz_ + 0.45 * (-0.5 * nx_ + 0.6 * ny_ + 0.6 * nz_));
      const h = ((pa.z + pb.z + pd.z + pts[e].z) / 4 - grid.min) / Math.max(1, grid.max - grid.min);
      quads.push({ idx: [a, b, e, d], depth: (P[a].depth + P[e].depth) / 2, light, h });
    }
    quads.sort((q1, q2) => q2.depth - q1.depth);
    for (const q of quads) {
      const [r, g2, b] = hypso(q.h);
      ctx.fillStyle = `rgb(${r * q.light | 0},${g2 * q.light | 0},${b * q.light | 0})`;
      ctx.beginPath(); q.idx.forEach((k, n) => n ? ctx.lineTo(P[k].sx, P[k].sy) : ctx.moveTo(P[k].sx, P[k].sy));
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6; ctx.stroke();
    }
    ctx.strokeStyle = '#d7263d'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.beginPath();
    boundary.forEach((p, k) => { const s = proj({ ...p, z: p.z + 0.3 }); k ? ctx.lineTo(s.sx, s.sy) : ctx.moveTo(s.sx, s.sy); });
    ctx.closePath(); ctx.stroke();
    ctx.font = '600 12px -apple-system, system-ui, sans-serif'; ctx.textAlign = 'center';
    stations.forEach(s => {
      const p = plane.project(s.lat, s.lon), q = proj({ x: p.x, y: p.y, z: grid.sample(s.lat, s.lon) });
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q.sx, q.sy, 4, 0, 7); ctx.fill(); ctx.strokeStyle = '#d7263d'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#111'; ctx.fillText(s.id, q.sx, q.sy - 9);
    });
    // north arrow
    const na = proj({ x: 0, y: span * 0.15, z: zMid }), nb = proj({ x: 0, y: 0, z: zMid });
    const ang = Math.atan2(na.sx - nb.sx, -(na.sy - nb.sy));
    ctx.save(); ctx.translate(W - 30, 34); ctx.rotate(ang);
    ctx.fillStyle = '#1b2a41'; ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(7, 10); ctx.lineTo(0, 5); ctx.lineTo(-7, 10); ctx.closePath(); ctx.fill();
    ctx.rotate(-ang); ctx.fillText('N', 0, 26); ctx.restore();
    ctx.fillStyle = '#4a5568'; ctx.textAlign = 'left'; ctx.font = '11px -apple-system, system-ui, sans-serif';
    ctx.fillText(`Vertical exaggeration ×${state.ex}  ·  drag to rotate`, 10, H - 10);
  }
  const down = e => { state.dragging = { x: e.clientX, y: e.clientY, az: state.az, el: state.el }; canvas.setPointerCapture(e.pointerId); };
  const move = e => { if (!state.dragging) return; const d = state.dragging;
    state.az = d.az + (e.clientX - d.x) * 0.5; state.el = Math.min(85, Math.max(10, d.el + (e.clientY - d.y) * 0.3)); draw(); };
  const up = () => { state.dragging = null; };
  canvas.onpointerdown = down; canvas.onpointermove = move; canvas.onpointerup = up; canvas.onpointercancel = up;
  canvas.style.touchAction = 'none';
  draw();
  return { draw, setExaggeration: v => { state.ex = v; draw(); } };
}

function hypso(h) {
  const stops = [[0, [86, 140, 84]], [0.35, [150, 175, 100]], [0.65, [205, 185, 125]], [1, [165, 120, 85]]];
  for (let i = 1; i < stops.length; i++) if (h <= stops[i][0]) {
    const [h0, c0] = stops[i - 1], [h1, c1] = stops[i], t = (h - h0) / (h1 - h0);
    return c0.map((v, k) => v + (c1[k] - v) * t);
  }
  return stops[stops.length - 1][1];
}
