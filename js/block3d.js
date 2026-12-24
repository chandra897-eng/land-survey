// The land as a solid block: satellite photo on the ground, cut earth at the sides, buildings, trees, and raised field edges.
// Ground heights come from the elevation model; field edges are far too small for it and are added from what was marked and taped.
import * as G from './geo.js';
import { describe, heightAt } from './features.js';
import { highOf, lookOf } from './symbols.js';
import { nextTo, nextName, sideLine, facing } from './beside.js';
import { IMAGERY_URL, fetchTile } from './offline.js';

const TEX = 2048, MESH = 400;
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------- Ground photo ----------
async function tile(z, x, y) {
  const r = await fetchTile(IMAGERY_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok) return null;
  const b = await r.blob(); if (b.size === 2521) return null;                       // the server's "no photo here" picture
  return createImageBitmap(b);
}
const merc = (lat, lon) => { const r = lat * Math.PI / 180; return [(lon + 180) / 360, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2]; };
async function photo(ctx, nw, se) {
  const [x0, y0] = merc(nw.lat, nw.lon), [x1, y1] = merc(se.lat, se.lon);
  for (let z = 19; z >= 15; z--) {
    const n = 2 ** z, jobs = []; let miss = 0;
    if ((x1 - x0) * n * 256 > TEX * 1.6 && z > 15) continue;
    for (let x = Math.floor(x0 * n); x <= Math.floor(x1 * n); x++) for (let y = Math.floor(y0 * n); y <= Math.floor(y1 * n); y++) jobs.push(tile(z, x, y).catch(() => null).then(img => ({ img, x, y })));
    const got = await Promise.all(jobs); got.forEach(g => { if (!g.img) miss++; });
    if (miss) continue;
    const kx = ctx.canvas.width / (x1 - x0), ky = ctx.canvas.height / (y1 - y0); ctx.imageSmoothingQuality = 'high';
    got.forEach(({ img, x, y }) => ctx.drawImage(img, (x / n - x0) * kx, (y / n - y0) * ky, kx / n + .6, ky / n + .6));
    return true;
  }
  return false;
}

// ---------- Everything that does not depend on the viewing angle ----------
// parts: several blocks of one land, [{ sc, level, name }], each lifted to its own height
export async function buildBlock(survey, terrain, parts) {
  const all = parts || [{ sc: survey, level: null }], st = all.flatMap(p => p.sc.stations), pl = G.localPlane(st), at = p => { const q = pl.project(p.lat, p.lon); return [q.x, q.y]; };
  const rings = all.map(p => G.outline(p.sc.stations).map(at)), objs = all.flatMap(p => describe(p.sc)), way = parts ? objs.filter(o => o.f.type === 'steps').flatMap(o => o.pts.map(at)) : [], ring = [...rings.flat(), ...way], xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max(6, Math.min(34, Math.max(x1 - x0, y1 - y0) * .18)); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(x1 - x0, (y1 - y0) * .6), h = Math.max(y1 - y0, w * .6), span = Math.max(w, h);
  x0 = cx - w / 2; y1 = cy + h / 2;
  const nx = Math.round(MESH * w / span) + 1, ny = Math.round(MESH * h / span) + 1, cell = w / (nx - 1);
  const mLat = 110574, a = at({ lat: pl.lat0 + 100 / mLat, lon: pl.lon0 })[1] / (100 / mLat), b = at({ lat: pl.lat0, lon: pl.lon0 + 100 / mLat })[0] / (100 / mLat);     // metres per degree here
  const ll = (x, y) => ({ lat: pl.lat0 + y / a, lon: pl.lon0 + x / b });

  // Ground: the elevation model, softened over its own cell size so that its steps do not show
  let base = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = ll(x0 + i * cell, y1 - j * cell), v = terrain.grid.sample(p.lat, p.lon); base[j * nx + i] = Number.isFinite(v) ? v : terrain.stats?.mean ?? 0; }
  const blur = (src, n, m, stepIn, stepOut, r) => { const out = new Float32Array(src.length); for (let k = 0; k < m; k++) { let sum = 0; const g = i => src[k * stepOut + Math.max(0, Math.min(n - 1, i)) * stepIn]; for (let i = -r; i <= r; i++) sum += g(i); for (let i = 0; i < n; i++) { out[k * stepOut + i * stepIn] = sum / (2 * r + 1); sum += g(i + r + 1) - g(i - r); } } return out; };
  const R = Math.max(1, Math.min(60, Math.round(7 / cell))); for (let t = 0; t < 3; t++) base = blur(blur(base, nx, ny, 1, nx, R), ny, nx, nx, 1, R);

  const spot = (g, x, y) => { const u = Math.max(0, Math.min(nx - 1.001, (x - x0) / cell)), v = Math.max(0, Math.min(ny - 1.001, (y1 - y) / cell)), i = u | 0, j = v | 0, l = j * nx + i; return (g[l] * (1 - u + i) + g[l + 1] * (u - i)) * (1 - v + j) + (g[l + nx] * (1 - u + i) + g[l + nx + 1] * (u - i)) * (v - j); };
  // Blocks with a height of their own: level inside, and the ground between them runs from one to the next as a bank
  let stands = () => null;
  if (all.some(p => p.level != null)) {
    const P = all.map((p, i) => { const q = rings[i]; return { q, level: p.level, size: Math.abs(q.reduce((s, a, k) => s + a[0] * q[(k + 1) % q.length][1] - q[(k + 1) % q.length][0] * a[1], 0)), dem: q.reduce((s, a) => s + spot(base, ...a), 0) / q.length }; });
    const known = P.filter(p => p.level != null), zero = known.reduce((s, p) => s + p.dem - p.level, 0) / known.length;
    const far = (q, x, y) => { let d = Infinity, inn = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [ax, ay] = q[j], [bx, by] = q[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2); if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inn = !inn; } return inn ? 0 : Math.sqrt(d); };
    P.sort((a, b) => a.size - b.size);                       // a small block inside a large one keeps its own height
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell, y = y1 - j * cell, l = j * nx + i, g = base[l]; let sw = 0, sz = 0, own = null;
      for (const p of P) { const d = far(p.q, x, y), z = p.level == null ? g : zero + p.level + (g - p.dem) * smooth(d / 12); if (d < cell * .5) { own = z; break; } const k = 1 / (d * d); sw += k; sz += k * z; }
      base[l] = own ?? sz / sw;
    }
    stands = ([x, y]) => { let best = null; for (const p of known) { const d = far(p.q, x, y); if (d < 3 && (!best || d < best.d - .01)) best = { d, z: zero + p.level }; } return best?.z ?? null; };
  }
  // Stairs run evenly from the ground at one end to the ground at the other, and the ground under them follows
  objs.filter(o => o.f.type === 'steps').forEach(o => {
    const q = o.pts.map(at), za = stands(q[0]) ?? spot(base, ...q[0]), zb = stands(q.at(-1)) ?? spot(base, ...q.at(-1)), run = [0]; for (let i = 1; i < q.length; i++) run.push(run[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
    const L = run.at(-1) || 1, half = Math.max((o.wide || 1.2) / 2, span * .005), sh = cell * 2; o.flight = { q, run, L, za, zb, half }; const D = new Map();
    for (let k = 1; k < q.length; k++) { const [ax, ay] = q[k - 1], dx = q[k][0] - ax, dy = q[k][1] - ay, m = half + sh, L2 = dx * dx + dy * dy; if (!L2) continue;
      for (let j = Math.max(0, Math.floor((y1 - Math.max(ay, q[k][1]) - m) / cell)); j <= Math.min(ny - 1, Math.ceil((y1 - Math.min(ay, q[k][1]) + m) / cell)); j++) for (let i = Math.max(0, Math.floor((Math.min(ax, q[k][0]) - m - x0) / cell)); i <= Math.min(nx - 1, Math.ceil((Math.max(ax, q[k][0]) + m - x0) / cell)); i++) {
        const px = x0 + i * cell - ax, py = y1 - j * cell - ay, t = (px * dx + py * dy) / L2; if (t < 0 || t > 1) continue; const d = Math.hypot(px - dx * t, py - dy * t), id = j * nx + i; if (d < m && (!D.has(id) || d < D.get(id)[0])) D.set(id, [d, run[k - 1] + t * (run[k] - run[k - 1])]); } }
    D.forEach(([d, s], id) => { const f = 1 - smooth((d - half) / sh), z = za + (zb - za) * s / L; base[id] += (z - base[id]) * f; });
  });

  // Raised edges: a rounded ridge, or a step whose level runs out softly into the fields on both sides
  const edge = new Float32Array(nx * ny); let low = Infinity;
  objs.filter(o => o.f.type === 'bund').forEach(o => {
    const q = o.pts.map(at), hi = highOf(o.f), half = (o.wide || .6) / 2, sh = Math.max(half * (hi ? 1 : .8), cell * 1.3), core = Math.max(half, cell * .7), far = hi ? Math.max(10, sh * 2.5) : core + sh, run = [0]; q.forEach((p, i) => { if (i) run.push(run[i - 1] + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1])); }); low = Math.min(low, o.high);
    const D = new Map();
    for (let k = 1; k < q.length; k++) { const [ax, ay] = q[k - 1], dx = q[k][0] - ax, dy = q[k][1] - ay, L2 = dx * dx + dy * dy; if (!L2) continue; const L = Math.sqrt(L2);
      const i0 = Math.max(0, Math.floor((Math.min(ax, q[k][0]) - far - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, q[k][0]) + far - x0) / cell)), j0 = Math.max(0, Math.floor((y1 - Math.max(ay, q[k][1]) - far) / cell)), j1 = Math.min(ny - 1, Math.ceil((y1 - Math.min(ay, q[k][1]) + far) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = x0 + i * cell - ax, py = y1 - j * cell - ay, u = (px * dx + py * dy) / L2, t = Math.max(0, Math.min(1, u)), d = Math.hypot(px - dx * t, py - dy * t), id = j * nx + i, was = D.get(id);
        if (d <= far && (!was || d < was[0])) D.set(id, [d, (dx * py - dy * px) / L, (run[k - 1] + t * L) / run.at(-1)]); }
    }
    D.forEach(([d, side, along], id) => { const H = heightAt(o.heights, along);
      if (!hi) { edge[id] = Math.max(edge[id], H * (1 - smooth((d - core) / sh))); return; }
      const across = d > 1e-6 ? Math.min(1, Math.abs(side) / d) : 1, s = Math.max(-1, Math.min(1, side * hi / sh));           // beyond its ends a step fades away
      edge[id] += H / 2 * s * across * (1 - smooth(d / far));
    });
  });
  let zmin = Infinity, zmax = -Infinity; for (const v of base) { zmin = Math.min(zmin, v); zmax = Math.max(zmax, v); }

  // Photo with everything flat painted on it, so that it lies on the ground exactly
  const cv = document.createElement('canvas'); cv.width = Math.round(TEX * w / span); cv.height = Math.round(TEX * h / span);
  const c = cv.getContext('2d'); c.fillStyle = '#86ad5c'; c.fillRect(0, 0, cv.width, cv.height);
  const pic = await photo(c, ll(x0, y1), ll(x0 + w, y1 - h));
  if (pic) { c.globalCompositeOperation = 'soft-light'; c.fillStyle = 'rgba(255,255,235,.55)'; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = 'source-over'; }
  const k = cv.width / w, T = p => [(p[0] - x0) * k, (y1 - p[1]) * k], trace = (pts, close) => { c.beginPath(); pts.map(T).forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); if (close) c.closePath(); };
  const line = (pts, col, m, dash = [], close) => { trace(pts, close); c.setLineDash(dash.map(d => d * k)); c.strokeStyle = col; c.lineWidth = m * k; c.stroke(); c.setLineDash([]); };
  c.lineJoin = 'round';
  all.forEach((p, i) => { if (p.sc.ground === 'grass') { trace(rings[i], true); c.fillStyle = pic ? 'rgba(120,175,75,.38)' : '#9bc56b'; c.fill(); } });
  const flat = { lawn: 'rgba(120,185,70,.75)', garden: 'rgba(95,150,70,.6)', pond: '#4a9fd0' }, slab = { pool: '#49b4e0', parking: '#8d9399', court: '#4f9a6a', play: '#d9b46a', crop: '#7a9a45' };
  objs.forEach(o => {
    const t = o.f.type; if (o.t.geom === 'poly' && flat[t]) { trace(o.pts.map(at), true); c.fillStyle = flat[t]; c.fill(); line(o.pts.map(at), 'rgba(40,70,40,.7)', span * .0016, [], true); }
    if (o.ring && slab[t]) { trace(o.ring.map(at), true); c.fillStyle = slab[t]; c.fill(); line(o.ring.map(at), '#fff', span * .002, [], true); }
  });
  const lw = m => Math.max(m, span * .005);
  objs.filter(o => o.t.geom === 'line').forEach(o => { const q = o.pts.map(at), t = o.f.type, m = lw(o.wide || .4); c.lineCap = 'round';
    if (t === 'path') { line(q, '#8a6d45', m * 1.3); line(q, '#ead7ae', m); } else if (t === 'road') { line(q, '#555d66', m); line(q, '#fff', m * .07, [m * .5, m * .4]); }
    else if (t === 'trench' || t === 'stream') { line(q, '#6b4d2c', m * 1.6); line(q, '#46b0ee', m); } else if (t === 'steps') { line(q, '#e4e7ea', m * 1.2); c.lineCap = 'butt'; line(q, '#59626b', m * 1.2, [span * .0018, span * .0035]); }
    else if (t === 'bund' && !o.heights.same) {                  // the earth colour fades with the height
      const run = [0]; q.forEach((p, i) => { if (i) run.push(run[i - 1] + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1])); }); const L = run.at(-1) || 1, n = 40, on = s => { let i = 1; while (i < q.length - 1 && run[i] < s) i++; const u = (s - run[i - 1]) / ((run[i] - run[i - 1]) || 1); return [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * u, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * u]; }; c.lineCap = 'butt';
      for (let i = 0; i < n; i++) { const a = Math.min(1, heightAt(o.heights, (i + .5) / n) / (o.high * .4)), z = [on(L * i / n), on(L * (i + 1) / n)], wd = Math.min(o.wide, 1.2); c.globalAlpha = .55 * a; line(z, '#8d6433', Math.max(wd * 1.5, cell * 2.6)); c.globalAlpha = .7 * a; line(z, '#dcb77e', Math.max(wd * .7, cell)); } c.globalAlpha = 1; }
    else if (t === 'bund') { c.globalAlpha = .55; line(q, '#8d6433', Math.max(o.wide * 1.5, cell * 2.6)); c.globalAlpha = .7; line(q, '#dcb77e', Math.max(o.wide * .7, cell)); c.globalAlpha = 1; }
    else if (['wall', 'fence', 'culvert'].includes(t)) line(q, t === 'wall' ? '#8f4a30' : '#3a4149', span * .003); });
  c.lineCap = 'round'; rings.forEach(q => { line(q, 'rgba(255,255,255,.9)', span * .0095, [], true); line(q, '#e01818', span * .006, [], true); });

  // Names on poles, pins on the corners
  const seen = new Set(), names = [...all.flatMap(({ sc }) => { const st = sc.stations; return nextTo(sc, false).filter(g => !parts || g.e?.kind !== 'same').map(g => { const p = g.at ? at(g.at) : (() => { const q = sideLine(g.sides, st).map(at); let L = 0; const run = q.map((p, i) => (L += i ? Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) : 0)), i = Math.max(1, run.findIndex(v => v >= L / 2)), t = (L / 2 - run[i - 1]) / ((run[i] - run[i - 1]) || 1), f = facing(g.sides, st) * Math.PI / 180; return [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t + Math.sin(f) * pad * .55, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t + Math.cos(f) * pad * .55]; })(); return { p, text: nextName(g.e) }; }); }).filter(n => !parts || !seen.has(n.text) && seen.add(n.text)),
    ...(parts || []).map((p, i) => ({ p: at(p.mid), text: p.label, own: true, main: true })),
    ...objs.filter(o => o.building || ['pool', 'well', 'pond', 'temple'].includes(o.f.type)).map(o => ({ p: o.c ? at(o.c) : at(o.pts[0]), text: o.name, own: true }))]
    .filter(n => n.p[0] > x0 && n.p[0] < x0 + w && n.p[1] < y1 && n.p[1] > y1 - h);
  // A joined land is first seen from its low side, looking up to the high blocks
  const hs = (parts || []).filter(p => p.level != null).sort((a, b) => a.level - b.level), [p0, p1] = [hs[0], hs.at(-1)].map(p => p && at(p.mid)), view = hs.length > 1 && hs.at(-1).level > hs[0].level ? { az: Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) * 180 / Math.PI + 28, el: 34 } : {};
  return { view, nx, ny, cell, x0, y1, w, h, cx, cy, span, base, edge, low, zmin, zmax, photo: cv, hasPhoto: !!pic, objs, at, names, pins: (parts ? [] : st).filter(p => !p.curve).map(p => ({ id: p.id, p: at(p) })) };
}
// The height scale that shows this land best, and how much more a low field edge needs so that it can be seen
export const bestScale = B => [1, 2, 3, 5].find(e => (B.zmax - B.zmin) * e > B.span * .11) || 5;
export const edgeScale = (B, ex) => B.low < Infinity ? Math.max(1, Math.min(8, Math.round(B.span * .013 / (B.low * ex) * 2) / 2)) : 1;

// ---------- Triangles: position 3, normal 3, colour 3 + kind, u, v ----------
function meshOf(B, ex) {
  const { nx, ny, cell, x0, y1, cx, cy } = B, ke = edgeScale(B, ex) * ex, Z = new Float32Array(nx * ny); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < Z.length; i++) { Z[i] = (B.base[i] - B.zmin) * ex + B.edge[i] * ke; lo = Math.min(lo, Z[i]); hi = Math.max(hi, Z[i]); }
  const S = 12, V = new Float32Array(nx * ny * S), I = new Uint32Array((nx - 1) * (ny - 1) * 6); let n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const l = j * nx + i, gx = (Z[j * nx + Math.min(nx - 1, i + 1)] - Z[j * nx + Math.max(0, i - 1)]) / (2 * cell), gy = (Z[Math.max(0, j - 1) * nx + i] - Z[Math.min(ny - 1, j + 1) * nx + i]) / (2 * cell), m = Math.hypot(gx, gy, 1);
    V.set([x0 + i * cell - cx, y1 - j * cell - cy, Z[l], -gx / m, -gy / m, 1 / m, 1, 1 - Math.min(1, Math.abs(B.edge[l]) * 12), 1, 1, i / (nx - 1), j / (ny - 1)], l * S);
    if (i < nx - 1 && j < ny - 1) { I.set([l, l + nx, l + 1, l + 1, l + nx, l + nx + 1], n); n += 6; }
  }
  const zAt = (x, y) => { const u = Math.max(0, Math.min(nx - 1.001, (x + cx - x0) / cell)), v = Math.max(0, Math.min(ny - 1.001, (y1 - y - cy) / cell)), i = u | 0, j = v | 0, a = u - i, b = v - j, l = j * nx + i; return (Z[l] * (1 - a) + Z[l + 1] * a) * (1 - b) + (Z[l + nx] * (1 - a) + Z[l + nx + 1] * a) * b; };
  const out = [], tri = (a, b, c, col, kind = 0, uv = [[0, 0], [0, 0], [0, 0]]) => {
    const u = b.map((v, i) => v - a[i]), v = c.map((q, i) => q - a[i]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = Math.hypot(...N) || 1;
    [a, b, c].forEach((p, i) => out.push(...p, N[0] / m, N[1] / m, N[2] / m, ...col, kind, ...uv[i])); };
  const quad = (a, b, c, d, col, kind, uv) => { tri(a, b, c, col, kind, uv && [uv[0], uv[1], uv[2]]); tri(a, c, d, col, kind, uv && [uv[0], uv[2], uv[3]]); };

  // Cut earth: bands follow the ground above them
  const thick = B.span * .13, bottom = lo - thick, rim = [];
  for (let i = 0; i < nx; i += 2) rim.push([i, ny - 1]); rim.push([nx - 1, ny - 1]); for (let j = ny - 1; j >= 0; j -= 2) rim.push([nx - 1, j]); rim.push([nx - 1, 0]); for (let i = nx - 1; i >= 0; i -= 2) rim.push([i, 0]); rim.push([0, 0]); for (let j = 0; j < ny; j += 2) rim.push([0, j]); rim.push([0, ny - 1]);
  let run = 0;
  for (let k = 1; k < rim.length; k++) { const [a, b] = [rim[k - 1], rim[k]].map(([i, j]) => [x0 + i * cell - cx, y1 - j * cell - cy, Z[j * nx + i]]), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue; const s0 = run / thick, s1 = (run += L) / thick;
    quad([a[0], a[1], bottom], [b[0], b[1], bottom], b, a, [1, 1, 1], 2, [[s0, (a[2] - bottom) / thick], [s1, (b[2] - bottom) / thick], [s1, 0], [s0, 0]]); }

  // Buildings and trees, true to size on the ground
  const up = Math.min(1.6, Math.max(1, ex * .6));
  B.objs.forEach(o => {
    const t = o.f.type;
    if (o.flight) {                                            // treads one above the other, each a block of stone
      const { q, run, L, za, zb, half } = o.flight, H = v => (v - B.zmin) * ex, n = Math.max(4, Math.min(60, Math.floor(L / (B.span * .0045)) || 4, o.f.n || Math.round(Math.abs(zb - za) / .17) || 12));
      const on = s => { let k = 1; while (k < q.length - 1 && run[k] < s) k++; const f = (s - run[k - 1]) / ((run[k] - run[k - 1]) || 1), dx = q[k][0] - q[k - 1][0], dy = q[k][1] - q[k - 1][1], m = Math.hypot(dx, dy) || 1; return [q[k - 1][0] + dx * f - cx, q[k - 1][1] + dy * f - cy, dx / m, dy / m]; };
      for (let i = 0; i < n; i++) {
        const a = on(L * i / n), b = on(L * (i + 1) / n), up = Math.max(H(za + (zb - za) * i / n), H(za + (zb - za) * (i + 1) / n)) + B.span * .0012, dn = up - Math.abs(H(zb) - H(za)) / n - B.span * .006, P = (e, s, z) => [e[0] - e[3] * half * s, e[1] + e[2] * half * s, z], top = hex(i % 2 ? '#f3f1ea' : '#d5d1c6'), side = hex('#a39c8c');
        const [A, Q, R, S] = [P(a, 1, up), P(a, -1, up), P(b, -1, up), P(b, 1, up)], low = v => [v[0], v[1], dn];
        quad(A, Q, R, S, top); [[A, Q], [Q, R], [R, S], [S, A]].forEach(([u, v]) => quad(low(u), low(v), v, u, side));
      }
      return;
    }
    if (o.ring && !['pool', 'parking', 'court', 'play', 'crop', 'septic'].includes(t)) {
      const q = o.ring.map(B.at).map(p => [p[0] - cx, p[1] - cy]), g = q.map(p => zAt(...p)), floor = Math.min(...g) - .3, tall = { hotel: 9, hall: 5.5, temple: 4, tank: 2, toilet: 2.3 }[t] || 3, top = Math.max(...g) + tall * up, n = q.length;
      const area = q.reduce((s, p, i) => s + p[0] * q[(i + 1) % n][1] - q[(i + 1) % n][0] * p[1], 0); if (area < 0) q.reverse();
      const wall = hex({ temple: '#e8c98f', tank: '#9fb6c4', shed: '#b9c4cc', cattle: '#c2b08d', cottage: '#d6b98a' }[t] || '#efe6d6');
      q.forEach((p, i) => { const r = q[(i + 1) % n]; quad([...p, floor], [...r, floor], [...r, top], [...p, top], wall); });
      const mid = [q.reduce((s, p) => s + p[0], 0) / n, q.reduce((s, p) => s + p[1], 0) / n], over = q.map(p => [mid[0] + (p[0] - mid[0]) * 1.07, mid[1] + (p[1] - mid[1]) * 1.07, top]);
      if (n === 4 && !['room', 'toilet', 'tank', 'shop', 'hotel', 'other'].includes(t)) {        // hipped roof, ridge along the longer side; a temple gets a tower
        const col = hex({ shed: '#6f8797', cattle: '#7c93a3', cottage: '#b08a4a', temple: '#d9a441' }[t] || '#c4552d'), l0 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), l1 = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]), s = l0 >= l1 ? 0 : 1, W = over.map((_, i) => over[(i + s) % 4]), rise = Math.min(l0, l1) * (t === 'temple' ? .9 : .32) * up, keep = t === 'temple' ? 0 : Math.max(0, 1 - Math.min(l0, l1) / Math.max(l0, l1));
        const e = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = e(W[3], W[0]), m1 = e(W[1], W[2]), r0 = [mid[0] + (m0[0] - mid[0]) * keep, mid[1] + (m0[1] - mid[1]) * keep, top + rise], r1 = [mid[0] + (m1[0] - mid[0]) * keep, mid[1] + (m1[1] - mid[1]) * keep, top + rise];
        quad(W[0], W[1], r1, r0, col); quad(W[2], W[3], r0, r1, col); tri(W[1], W[2], r1, col); tri(W[3], W[0], r0, col);
      } else { const col = hex({ tank: '#4aa3d6' }[t] || (/house|resto|hall/.test(t) ? '#c4552d' : '#c9ccd0')), pts = q.map(p => [...p, top]); earcut(pts).forEach(([a, b, c]) => tri(pts[a], pts[b], pts[c], col)); }
    } else if (o.c && o.t.geom === 'round') {
      const [X, Y] = B.at(o.c).map((v, i) => v - [cx, cy][i]), z = zAt(X, Y), r = Math.max(o.w / 2, B.span * .004);
      if (o.t.cat !== 'tree') { const tall = { rtank: 1.8, well: .9, gazebo: 2.6, pole: 7, light: 5 }[t] || 1, rr = ['pole', 'light', 'tap', 'bore', 'stone'].includes(t) ? B.span * .0025 : r, col = hex({ well: '#a9a296', gazebo: '#57ada2', stone: '#c23a2a' }[t] || '#aeb9bf'), lid = hex({ rtank: '#3fa0dc', well: '#2f7fb8', gazebo: '#3f8f86' }[t] || '#7d878d'); tube(X, Y, z - .3, z + tall * up, rr, rr, col, 14); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, b = (i + 1) / 14 * 6.2832, zt = z + tall * up; tri([X + Math.cos(a) * rr, Y + Math.sin(a) * rr, zt], [X + Math.cos(b) * rr, Y + Math.sin(b) * rr, zt], [X, Y, zt + (t === 'gazebo' ? r * .6 : 0)], lid); } return; }
      const palm = ['coconut', 'areca', 'palmyra', 'banana'].includes(t), small = ['shrub', 'flower', 'coffee', 'pepper'].includes(t), H = (t === 'banana' ? 2 : palm ? r * 1.7 + 2 : small ? 0 : r * .7 + .8) * up, look = lookOf(o.f), green = hex({ jack: '#2f6b33', mango: '#437f33', neem: '#5c9a55', teak: '#7da84f', cashew: '#5a953f', ficus: '#1f5a3a', bamboo: '#8fb552', flower: '#d9709a', banana: '#8cc63f' }[t] || ['#4a9440', '#8fb83f', '#4f8f3c', '#33907a', '#3f8a55', '#d2643a', '#9d6cb8', '#a0ad55', '#2a6a48', '#e58fb0', '#74ad45', '#e3b532', '#63a03c', '#3b8a78', '#a5b5ad', '#59a354', '#c44a40', '#93b63f', '#4b93bd', '#a5764a'][look.startsWith('own:') ? +look.slice(4) % 20 : 0]);
      if (H) tube(X, Y, z - .3, z + H, r * .1 + .08, r * .07 + .05, hex('#7a5a36'), 6);
      if (palm) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + X, c = Math.cos(a), s = Math.sin(a), wd = r * .2, p = (d, zz, e) => [X + c * d - s * e, Y + s * d + c * e, z + H + zz], col = i % 2 ? green : green.map(v => v * .82); quad(p(0, 0, 0), p(r * .5, r * .28, -wd), p(r, -r * .3, 0), p(r * .5, r * .28, wd), col); }
      else blob(X, Y, z + H + r * .62, r, r * .78, green);
    }
  });
  function tube(X, Y, za, zb, ra, rb, col, n) { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; quad([X + Math.cos(a) * ra, Y + Math.sin(a) * ra, za], [X + Math.cos(b) * ra, Y + Math.sin(b) * ra, za], [X + Math.cos(b) * rb, Y + Math.sin(b) * rb, zb], [X + Math.cos(a) * rb, Y + Math.sin(a) * rb, zb], col); } }
  function blob(X, Y, Zc, r, rz, col) { const m = 9, k = 5, p = (i, j) => { const a = i / m * 6.2832, b = -1.1 + j / k * 2.67, wob = 1 + .09 * Math.sin(i * 2.4 + j * 1.7 + X); return [X + Math.cos(a) * Math.cos(b) * r * wob, Y + Math.sin(a) * Math.cos(b) * r * wob, Zc + Math.sin(b) * rz]; }; for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) { const s = .86 + .2 * j / k + ((i + j) % 2) * .05; quad(p(i, j), p((i + 1) % m, j), p((i + 1) % m, j + 1), p(i, j + 1), col.map(v => Math.min(1, v * s))); } }
  // Soft shadow under the block
  const e = B.span * .22, sx = B.w / 2, sy = B.h / 2, zb = bottom - B.span * .004;
  const shade = []; { const keep = out.length; quad([-sx - e, -sy - e, zb], [sx + e, -sy - e, zb], [sx + e, sy + e, zb], [-sx - e, sy + e, zb], [sx / e, sy / e, 0], 3, [[-sx / e - 1, -sy / e - 1], [sx / e + 1, -sy / e - 1], [sx / e + 1, sy / e + 1], [-sx / e - 1, sy / e + 1]]); shade.push(...out.splice(keep)); }
  return { V, I, solid: new Float32Array(out), shade: new Float32Array(shade), zAt, lo, hi, bottom };
}
// Triangles of a simple outline (ear clipping), for flat roofs of any shape. Outline runs anticlockwise.
function earcut(p) {
  const id = p.map((_, i) => i), out = [], area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let guard = 0;
  while (id.length > 3 && guard++ < 999) { let cut = false;
    for (let i = 0; i < id.length; i++) { const [a, b, c] = [id.at(i - 1), id[i], id[(i + 1) % id.length]]; if (area(p[a], p[b], p[c]) <= 0) continue; if (id.some(q => q !== a && q !== b && q !== c && area(p[a], p[b], p[q]) >= 0 && area(p[b], p[c], p[q]) >= 0 && area(p[c], p[a], p[q]) >= 0)) continue; out.push([a, b, c]); id.splice(i, 1); cut = true; break; }
    if (!cut) break; }
  if (id.length === 3) out.push([...id]); return out;
}

// ---------- Drawing ----------
const VS = `attribute vec3 p; attribute vec3 n; attribute vec4 c; attribute vec2 u; uniform mat4 M; varying vec3 N; varying vec4 C; varying vec2 U; void main(){ N=n; C=c; U=u; gl_Position=M*vec4(p,1.); }`;
const FS = `precision highp float; varying vec3 N; varying vec4 C; varying vec2 U; uniform sampler2D T; uniform vec3 L;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  if(C.a>2.5){ vec2 d=max(abs(U)-C.rg,0.); float s=1.-clamp(length(d),0.,1.); gl_FragColor=vec4(0.,0.,0.,.5*s*s); return; }
  if(C.a>1.5){ float d=U.y+.05*sin(U.x*2.1)+.03*sin(U.x*5.3+1.)+.05*(ns(U*vec2(5.,16.))-.5), g=ns(U*vec2(60.,90.)), f=ns(U*vec2(9.,55.));
    vec3 a=vec3(.62,.29,.13), b=vec3(.86,.75,.58), col=mix(vec3(.36,.22,.12),a,smoothstep(.02,.07,d)); col=mix(col,b,smoothstep(.24,.34,d)); col=mix(col,vec3(.74,.48,.28),smoothstep(.5,.57,d)*.8); col=mix(col,b*.95,smoothstep(.62,.68,d)*.7); col=mix(col,a*1.04,smoothstep(.78,.86,d));
    col*=.84+.2*f+.12*g; col=mix(col,vec3(.72,.69,.64),step(.83,g)*smoothstep(.55,.9,d)*.7); float s=.78+.22*abs(N.y)+.06*N.x; gl_FragColor=vec4(col*s,1.); return; }
  vec3 m=normalize(N); float k=dot(m,L); if(C.a<.5) k=abs(k)*.4+max(k,0.)*.6;
  if(C.a>.5){ vec3 t=texture2D(T,U).rgb; float flatk=L.z; float s=clamp(1.+(k-flatk)*1.15,.58,1.5); t=mix(vec3(dot(t,vec3(.3,.59,.11))),t,1.18)*1.08; t=mix(t,vec3(.60,.41,.25)*(.86+.28*ns(U*vec2(260.,260.))),smoothstep(.10,.30,1.-m.z)*.72*C.g); gl_FragColor=vec4(t*s,1.); return; }
  gl_FragColor=vec4(C.rgb*(.5+.62*k),1.); }`;
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

export function createBlock(canvas, B, opts = {}) {
  const glc = document.createElement('canvas'), gl = glc.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false }) || glc.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
  if (!gl || (!(window.WebGL2RenderingContext && gl instanceof WebGL2RenderingContext) && !gl.getExtension('OES_element_index_uint'))) throw new Error('no 3D');
  const S = { az: opts.az ?? B.view.az ?? 24, el: opts.el ?? B.view.el ?? 32, zoom: 1, ox: 0, oy: 0, ex: opts.ex ?? bestScale(B) }; let M, dead = false;
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); ['p', 'n', 'c', 'u'].forEach((a, i) => gl.bindAttribLocation(pr, i, a)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('shader'); gl.useProgram(pr);
  const bufs = { V: gl.createBuffer(), I: gl.createBuffer(), solid: gl.createBuffer(), shade: gl.createBuffer() }, uM = gl.getUniformLocation(pr, 'M'), uL = gl.getUniformLocation(pr, 'L');
  const tx = gl.createTexture(), max = gl.getParameter(gl.MAX_TEXTURE_SIZE), p2 = document.createElement('canvas'); p2.width = p2.height = Math.min(2048, max); p2.getContext('2d').drawImage(B.photo, 0, 0, p2.width, p2.height);
  gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p2); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); p2.width = 0;
  const load = () => { M = meshOf(B, S.ex); for (const k of ['V', 'solid', 'shade']) { gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k]); gl.bufferData(gl.ARRAY_BUFFER, M[k], gl.STATIC_DRAW); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.I); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.I, gl.STATIC_DRAW); M.count = [M.I.length, M.solid.length / 12, M.shade.length / 12]; M.V = M.I = M.solid = M.shade = null; };
  const use = b => { gl.bindBuffer(gl.ARRAY_BUFFER, b); [3, 3, 4, 2].reduce((o, n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 48, o * 4); return o + n; }, 0); };
  function draw(W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), paper = null) {
    if (dead || !W || !H) return; const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; } if (glc.width !== pw || glc.height !== ph) { glc.width = pw; glc.height = ph; }
    const az = S.az * Math.PI / 180, el = S.el * Math.PI / 180, ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), mid = (M.bottom + M.hi) / 2, fov = 26 * Math.PI / 180, asp = W / H, f = 1 / Math.tan(fov / 2), rad = Math.hypot(B.w, B.h) / 2;
    const eye = p => [ca * p[0] - sa * p[1], sa * se * p[0] + ca * se * p[1] + ce * (p[2] - mid), -sa * ce * p[0] - ca * ce * p[1] + se * (p[2] - mid)], box = [-1, 1].flatMap(a => [-1, 1].flatMap(b => [M.bottom, M.hi + B.span * .1].map(z => eye([a * B.w / 2, b * B.h / 2, z]))));
    // As close as the block, its names and its pins allow
    const dist = Math.max(...box.map(q => Math.max(Math.abs(q[0]) * f / asp / .95, Math.abs(q[1]) * f / .88) + q[2])) / S.zoom, near = Math.max(dist - rad * 1.6, dist * .02), farr = dist * 4 + rad * 2;
    // x right, y up on screen, z towards the eye
    const X = [ca, -sa, 0], Y = [sa * se, ca * se, ce], Q = [-sa * ce, -ca * ce, se], view = new Float32Array([X[0], Y[0], Q[0], 0, X[1], Y[1], Q[1], 0, X[2], Y[2], Q[2], 0, -mid * X[2], -mid * Y[2], -mid * Q[2] - dist, 1]);
    const proj = new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, -S.ox, -S.oy, (farr + near) / (near - farr), -1, 0, 0, 2 * farr * near / (near - farr), 0]), PV = mul(proj, view);
    const sun = [X[0] * -.62 + Y[0] * .2 + Q[0] * .1, X[1] * -.62 + Y[1] * .2 + Q[1] * .1, .62], sl = Math.hypot(...sun);       // light from the upper left of the viewer, low enough to show small edges
    gl.viewport(0, 0, pw, ph); gl.clearColor(1, 1, 1, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(pr); gl.uniformMatrix4fv(uM, false, PV); gl.uniform3f(uL, ...sun.map(v => v / sl));
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); use(bufs.shade); gl.drawArrays(gl.TRIANGLES, 0, M.count[2]); gl.depthMask(true); gl.disable(gl.BLEND);
    use(bufs.V); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.I); gl.drawElements(gl.TRIANGLES, M.count[0], gl.UNSIGNED_INT, 0); use(bufs.solid); gl.drawArrays(gl.TRIANGLES, 0, M.count[1]);
    const c = canvas.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, pw, ph); if (paper) { c.fillStyle = paper; c.fillRect(0, 0, pw, ph); } c.drawImage(glc, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const u = Math.max(.8, Math.min(1.5, W / 420, H / 360)), px = ([x, y], up = 0) => { const a = x - B.cx, b = y - B.cy, z = M.zAt(a, b) + up, q = [0, 1, 3].map(r => PV[r] * a + PV[4 + r] * b + PV[8 + r] * z + PV[12 + r]); return [(q[0] / q[2] * .5 + .5) * W, (.5 - q[1] / q[2] * .5) * H, q[2]]; };
    label(c, u, px, W, H); compass(c, W, u, px);
  }
  function label(c, u, px, W, H) {
    const placed = [[W - 44 * u, 0, W, 46 * u]]; c.lineJoin = 'round'; c.textBaseline = 'middle'; c.textAlign = 'center';
    B.pins.map(p => ({ ...p, q: px(p.p) })).sort((a, b) => b.q[2] - a.q[2]).forEach(({ id, q: [x, y] }) => { const r = 7.5 * u; c.fillStyle = '#d8201a'; c.strokeStyle = '#7d0c08'; c.lineWidth = .8 * u; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - r * .3, y - r, x - r * .92, y - r * 1.75); c.arc(x, y - r * 2.1, r, Math.PI - .35, .35); c.quadraticCurveTo(x + r * .3, y - r, x, y); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y - r * 2.1, r * .7, 0, 7); c.fill(); c.fillStyle = '#7d0c08'; c.font = `700 ${(id.length > 1 ? 7.5 : 9.5) * u}px Arial, sans-serif`; c.fillText(id, x, y - r * 2.05); placed.push([x - r, y - r * 3.1, x + r, y]); });
    c.font = `600 ${10.5 * u}px Arial, sans-serif`;
    B.names.map(n => ({ ...n, q: px(n.p) })).filter(n => n.q[0] > 0 && n.q[0] < W && n.q[1] > 0 && n.q[1] < H).sort((a, b) => a.q[1] - b.q[1]).forEach(n => {
      const t = n.text.length > (n.main ? 44 : 24) ? n.text.slice(0, n.main ? 43 : 23) + '…' : n.text, tw = c.measureText(t).width + 9 * u, th = 15 * u; let [x, y] = n.q; const xx = Math.max(tw / 2 + 2, Math.min(W - tw / 2 - 2, x)); let rise = (n.main ? 38 : 26) * u, box;
      for (let k = 0; k < 9; k++, rise += 13 * u) { box = [xx - tw / 2, y - rise - th, xx + tw / 2, y - rise]; if (!placed.some(b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) break; }
      if (box[1] < 2) { box[1] = 2; box[3] = 2 + th; } placed.push(box);
      c.strokeStyle = '#8f8a80'; c.lineWidth = 1.1 * u; c.beginPath(); c.moveTo(x, y); c.lineTo(Math.max(box[0] + 3, Math.min(box[2] - 3, x)), box[3]); c.stroke(); c.fillStyle = '#8f8a80'; c.beginPath(); c.arc(x, y, 1.8 * u, 0, 7); c.fill();
      c.fillStyle = n.main ? '#1b2a41' : n.own ? 'rgba(255,255,255,.95)' : 'rgba(205,201,188,.96)'; c.fillRect(box[0], box[1], tw, th); c.strokeStyle = '#a7a295'; c.lineWidth = .6 * u; c.strokeRect(box[0], box[1], tw, th); c.fillStyle = n.main ? '#fff' : '#26241f'; c.fillText(t, xx, box[1] + th / 2 + .5); });
  }
  function compass(c, W, u, px) { const a = px([B.cx, B.cy]), b = px([B.cx, B.cy + B.h * .2]), g = Math.atan2(b[0] - a[0], a[1] - b[1]); c.save(); c.translate(W - 24 * u, 26 * u); c.fillStyle = 'rgba(255,255,255,.88)'; c.beginPath(); c.arc(0, 0, 17 * u, 0, 7); c.fill(); c.strokeStyle = '#1b2a41'; c.lineWidth = u; c.stroke(); c.rotate(g); c.fillStyle = '#c4201a'; c.beginPath(); c.moveTo(0, -8 * u); c.lineTo(4.5 * u, 8 * u); c.lineTo(0, 5 * u); c.lineTo(-4.5 * u, 8 * u); c.closePath(); c.fill(); c.font = `700 ${8 * u}px Arial, sans-serif`; c.fillStyle = '#1b2a41'; c.textAlign = 'center'; c.fillText('N', 0, -11.5 * u); c.restore(); }

  let wait = 0; const soon = () => { if (!wait) wait = requestAnimationFrame(() => { wait = 0; draw(); }); };
  if (opts.touch !== false) {
    const on = new Map(); let was = null; const look = () => { const p = [...on.values()]; return p.length > 1 ? { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } : p[0] && { ...p[0] }; };
    // Zoom keeps the spot under the fingers (or the mouse) where it is, and two fingers also move the picture
    const near = (by, from, to) => { const r = canvas.getBoundingClientRect(), n = p => [(p.x - r.left) / r.width * 2 - 1, 1 - (p.y - r.top) / r.height * 2], [ax, ay] = n(from), [bx, by2] = n(to), z = Math.max(.7, Math.min(12, S.zoom * by)), k = z / S.zoom, m = Math.max(0, z - .6) * 1.2, c = v => Math.max(-m, Math.min(m, v)); S.zoom = z; S.ox = c(bx - (ax - S.ox) * k); S.oy = c(by2 - (ay - S.oy) * k); if (z < 1) S.ox = S.oy = 0; };
    canvas.style.touchAction = 'none';
    canvas.onpointerdown = e => { on.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch {} was = look(); };
    canvas.onpointermove = e => { if (!on.has(e.pointerId)) return; on.set(e.pointerId, { x: e.clientX, y: e.clientY }); const n = look(); if (n.d && was?.d) near(n.d / was.d, was, n); else if (!n.d && was && !was.d) { S.az = (S.az + (n.x - was.x) * .4) % 360; S.el = Math.max(8, Math.min(88, S.el + (n.y - was.y) * .3)); } was = n; soon(); };
    canvas.onpointerup = canvas.onpointercancel = e => { on.delete(e.pointerId); was = look() || null; };
    canvas.onwheel = e => { e.preventDefault(); const p = { x: e.clientX, y: e.clientY }; near(Math.exp(-e.deltaY * .0015), p, p); soon(); };
  }
  load(); draw();
  return { draw, state: S, scale: ex => { S.ex = ex; load(); draw(); }, free: () => { dead = true; gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
// A still picture for the report
export function blockPicture(B, W = 860, H = 700, ex) {
  const cv = document.createElement('canvas'), v = createBlock(cv, B, { touch: false, ex });
  v.draw(W, H, 2, '#fff'); const url = cv.toDataURL('image/jpeg', .92); v.free(); cv.width = 0; return { url, w: W, h: H, ex: v.state.ex, edge: B.low < Infinity ? edgeScale(B, v.state.ex) * v.state.ex : 0, low: B.low, hasPhoto: B.hasPhoto };
}
