// Geometry of objects placed on a survey: positions (also from two taped distances), footprints, setbacks, summaries.
import * as G from './geo.js';
import { TYPES, typeOf, isBuilding } from './symbols.js';

const D2R = Math.PI / 180;
const dirs = rot => { const r = rot * D2R, f = { x: Math.sin(r), y: Math.cos(r) }; return { f, right: { x: -f.y, y: f.x } }; };   // f = the way the front faces
export const dims = f => { const t = typeOf(f); return t.geom === 'rect' ? { w: f.w || t.w, l: f.l || t.l } : { w: f.d || t.d, l: f.d || t.d }; };

// Intersection of two taped distances from corners a and b. side = +1 left of a→b, -1 right. null when they cannot meet.
export function fromTies(a, b, da, db, side) {
  const pl = G.localPlane([a, b]), A = pl.project(a.lat, a.lon), B = pl.project(b.lat, b.lon);
  const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
  if (!(d > 0.05)) return null;
  const x = (da * da - db * db + d * d) / (2 * d); let h2 = da * da - x * x;
  if (h2 < 0) { if (Math.min(Math.abs(da + db - d), Math.abs(Math.abs(da - db) - d)) > 0.3) return null; h2 = 0; }
  const h = Math.sqrt(h2) * side, k = Math.max(-da, Math.min(da, x));
  return G.offsetLatLon(a.lat, a.lon, dx / d * k - dy / d * h, dy / d * k + dx / d * h);
}

// Moves an object so that its nearest wall is at the measured distance from one or two sides of the boundary.
// Returns { p: new reference point, off: largest difference left (m) }.
export function fromGaps(f, gaps, stations) {
  const bare = { ...f, gaps: null }, p0 = anchor(bare, stations), pl = G.localPlane(stations), ring = G.outline(stations), xy = ring.map(q => pl.project(q.lat, q.lon)), n = xy.length;
  const rect = typeOf(f).geom === 'rect', r = rect ? 0 : dims(f).w / 2, pts = (rect ? footprint(bare, stations) : [centre(bare, stations)]).map(q => pl.project(q.lat, q.lon)), inw = G.shoelace(xy) > 0 ? 1 : -1, t = { x: 0, y: 0 };
  const walls = gaps.map(g => { const k = stations.findIndex(q => q.id === g.a); if (k < 0) return null;
    const segs = []; for (let i = 0; i < n; i++) if (ring[i].side === k) segs.push([xy[i], xy[(i + 1) % n]]);
    return { d: g.d, segs }; }).filter(w => w && w.segs.length);
  if (!walls.length) return null;
  // distance is + on the inside of the boundary; a straight side counts as a full line, as when the tape is held square to the wall
  const near = w => { let best = null;
    for (const [a, b] of w.segs) { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9, nx = -dy / L * inw, ny = dx / L * inw;
      for (const q of pts) { const vx = q.x + t.x - a.x, vy = q.y + t.y - a.y, u = (vx * dx + vy * dy) / L, d = vx * nx + vy * ny;
        const o = w.segs.length === 1 ? 0 : Math.max(0, -u, u - L), e = Math.hypot(d, o) * (d < 0 ? -1 : 1); if (!best || Math.abs(e) + (e < 0 && !o ? -1e6 : 0) < best.k) best = { k: Math.abs(e) + (e < 0 && !o ? -1e6 : 0), e, nx, ny }; } }
    return best; };
  let off = 0;
  for (let q = 0; q < 200; q++) { off = 0; for (const w of walls) { const b = near(w), m = w.d + r - b.e; off = Math.max(off, Math.abs(m)); t.x += b.nx * m; t.y += b.ny * m; } if (off < .001) break; }
  return { p: G.offsetLatLon(p0.lat, p0.lon, t.x, t.y), off };
}
// Buildings and other solid things that a tape cannot pass through, as rings in the given plane.
export function obstacles(features, stations, pl) {
  return (features || []).filter(f => TYPES[f.type] && (f.type === 'mark' ? f.pts?.length > 2 : solid(f))).map(f => (f.type === 'mark' ? f.pts : outline(f, stations)).map(p => pl.project(p.lat, p.lon)));
}
export const blocked = (a, b, rings) => rings.some(r => inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r) || r.some((p, i) => { const q = r[(i + 1) % r.length], s = (u, v, w) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x); return s(a, b, p) * s(a, b, q) < 0 && s(p, q, a) * s(p, q, b) < 0; }));

// ---- Gates stand on the boundary: f.on = { a: corner the side starts at, at: distance from it (m), w: width (m) } ----
const sidePts = (a, stations) => { const k = stations.findIndex(s => s.id === a); if (k < 0) return null; const ring = G.outline(stations), pts = ring.filter(p => p.side === k); pts.push(stations[(k + 1) % stations.length]); return pts; };
export const sideLength = (a, stations) => { const p = sidePts(a, stations); return p ? lineLength(p) : 0; };
export function gatePts(on, stations) {
  const p = sidePts(on.a, stations); if (!p) return null;
  const L = lineLength(p), at = d => { let u = Math.max(0, Math.min(L, d)); for (let i = 1; i < p.length; i++) { const s = G.inverse(p[i - 1].lat, p[i - 1].lon, p[i].lat, p[i].lon).s; if (u <= s || i === p.length - 1) { const t = s ? Math.min(1, u / s) : 0; return { lat: p[i - 1].lat + (p[i].lat - p[i - 1].lat) * t, lon: p[i - 1].lon + (p[i].lon - p[i - 1].lon) * t }; } u -= s; } };
  return [at(on.at), at(on.at + on.w)];
}
// The place on the boundary closest to a point: { a, at, d }
export function onBoundary(p, stations) {
  const pl = G.localPlane(stations), P0 = pl.project(p.lat, p.lon); let best = null;
  stations.forEach(s => { const q = sidePts(s.id, stations).map(x => pl.project(x.lat, x.lon)); let run = 0;
    for (let i = 1; i < q.length; i++) { const dx = q[i].x - q[i - 1].x, dy = q[i].y - q[i - 1].y, L = Math.hypot(dx, dy) || 1e-9, t = Math.max(0, Math.min(1, ((P0.x - q[i - 1].x) * dx + (P0.y - q[i - 1].y) * dy) / L / L)), d = Math.hypot(P0.x - q[i - 1].x - t * dx, P0.y - q[i - 1].y - t * dy); if (!best || d < best.d) best = { a: s.id, at: run + t * L, d }; run += L; } });
  return best;
}
// ---- A trench along the boundary: f.along = { a, b: from corner a forward to corner b, where: 'out' | 'in' | 'on' } ----
export function alongSides(a, b, stations) { const i = stations.findIndex(s => s.id === a), j = stations.findIndex(s => s.id === b), out = []; if (i < 0 || j < 0 || i === j) return out; for (let k = i; k !== j; k = (k + 1) % stations.length) out.push(k); return out; }
export function alongPts(al, w, stations) {
  const sides = alongSides(al.a, al.b, stations); if (!sides.length) return null;
  const ring = G.outline(stations), pl = G.localPlane(stations), line = [...sides.flatMap(k => ring.filter(p => p.side === k)), stations[(sides.at(-1) + 1) % stations.length]].map(p => pl.project(p.lat, p.lon)).filter((p, i, q) => !i || Math.hypot(p.x - q[i - 1].x, p.y - q[i - 1].y) > .01);
  const ccw = G.shoelace(ring.map(p => pl.project(p.lat, p.lon))) > 0 ? 1 : -1, off = (al.where === 'in' ? 1 : al.where === 'on' ? 0 : -1) * w / 2 * ccw;      // + is to the left of the line
  const nrm = i => { const p = line[i], q = line[i + 1], L = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: -(q.y - p.y) / L, y: (q.x - p.x) / L }; };
  return line.map((p, i) => { const u = nrm(Math.max(0, i - 1)), v = nrm(Math.min(line.length - 2, i)), k = off / Math.max(.4, (1 + u.x * v.x + u.y * v.y)); return G.offsetLatLon(pl.lat0, pl.lon0, p.x + (u.x + v.x) * k, p.y + (u.y + v.y) * k); });
}
// A smooth line through all the points, for ways and water that bend.
export function spline(pts, n = 8) {
  if (pts.length < 3) return pts;
  const c = Math.cos(pts[0].lat * D2R), q = pts.map(p => [p.lon * c, p.lat]), d = q.slice(1).map((p, i) => Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) || 1e-12), e = q.length - 1;
  const v = i => [0, 1].map(k => (q[i + 1][k] - q[i][k]) / d[i]), t = q.map((_, i) => i === 0 ? v(0) : i === e ? v(e - 1) : [0, 1].map(k => (v(i - 1)[k] * d[i] + v(i)[k] * d[i - 1]) / (d[i] + d[i - 1]))), out = [];
  for (let i = 0; i < e; i++) for (let j = 0; j < n; j++) { const u = j / n, u2 = u * u, u3 = u2 * u, z = [0, 1].map(k => (2 * u3 - 3 * u2 + 1) * q[i][k] + (u3 - 2 * u2 + u) * d[i] * t[i][k] + (3 * u2 - 2 * u3) * q[i + 1][k] + (u3 - u2) * d[i] * t[i + 1][k]); out.push({ lat: z[1], lon: z[0] / c }); }
  return [...out, { lat: pts[e].lat, lon: pts[e].lon }];
}
// The part of a line between two distances from its start
export function cut(pts, a, b) {
  const out = []; let run = 0; const mix = (p, q, t) => ({ lat: p.lat + (q.lat - p.lat) * t, lon: p.lon + (q.lon - p.lon) * t });
  for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], s = G.inverse(p.lat, p.lon, q.lat, q.lon).s, last = i === pts.length - 1; if (!s) continue;
    if (!out.length && (a <= run + s || last)) out.push(mix(p, q, Math.max(0, Math.min(1, (a - run) / s))));
    if (out.length) { if (b <= run + s || last) { out.push(mix(p, q, Math.max(0, Math.min(1, (b - run) / s)))); break; } out.push({ lat: q.lat, lon: q.lon }); }
    run += s; }
  return out;
}
// A way that ends close to the boundary is joined to it there, and runs from the land outwards.
export function joinLand(f, stations, limit) {
  const o = [f.pts[0], f.pts.at(-1)].map(p => onBoundary(p, stations)), last = o[1].d < o[0].d, m = last ? o[1] : o[0]; if (m.d > limit) return false;
  if (last) f.pts.reverse();
  const [to] = gatePts({ a: m.a, at: m.at, w: 0 }, stations), p0 = f.pts[0], dy = to.lat - p0.lat, dx = to.lon - p0.lon, fade = Math.max(1, m.d * 5); let run = 0;
  f.pts = f.pts.map((p, i, q) => { if (i) run += G.inverse(q[i - 1].lat, q[i - 1].lon, p.lat, p.lon).s; const k = Math.max(0, 1 - run / fade); return { lat: p.lat + dy * k, lon: p.lon + dx * k }; });
  f.meet = { a: m.a, at: m.at }; return last ? 'turned' : true;
}
// Turns the readings of a walk into a clean line: averaged, then only the points that shape it.
export function cleanWalk(fixes, tol = 1) {
  const n = fixes.length, avg = fixes.map((_, i) => { const r = Math.min(2, i, n - 1 - i); let w = 0, a = 0, o = 0; for (let k = i - r; k <= i + r; k++) { const g = 1 / Math.max(1, fixes[k].acc) ** 2; w += g; a += g * fixes[k].lat; o += g * fixes[k].lon; } return { lat: a / w, lon: o / w }; });
  const pl = G.localPlane(avg), q = avg.map(p => pl.project(p.lat, p.lon)), keep = new Set([0, n - 1]);
  const go = (i, j) => { let m = 0, k = -1; const dx = q[j].x - q[i].x, dy = q[j].y - q[i].y, LL = dx * dx + dy * dy; for (let t = i + 1; t < j; t++) { const u = LL ? Math.max(0, Math.min(1, ((q[t].x - q[i].x) * dx + (q[t].y - q[i].y) * dy) / LL)) : 0, d = Math.hypot(q[t].x - q[i].x - u * dx, q[t].y - q[i].y - u * dy); if (d > m) { m = d; k = t; } } if (m > tol) { keep.add(k); go(i, k); go(k, j); } };
  go(0, n - 1); const run = [0]; for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y));
  return { pts: [...keep].sort((a, b) => a - b).map(i => avg[i]), share: run.map(r => r / (run[n - 1] || 1)) };
}
export const middle = pts => ({ lat: (pts[0].lat + pts[1].lat) / 2, lon: (pts[0].lon + pts[1].lon) / 2 });
// Gates follow the boundary when it is corrected, and a road that starts at a gate follows the gate.
export function settle(features, stations) {
  (features || []).forEach(f => { if (f.type === 'gate' && f.on) { const p = gatePts(f.on, stations); if (p) f.pts = p; } });
  (features || []).forEach(f => { if (!f.along) return; const p = alongPts(f.along, f.w || typeOf(f).w, stations); if (!p) { delete f.along; return; }        // its corner was deleted: it stays where it was
    f.pts = [...(f.pre?.length ? spline([...f.pre, p[0]]).slice(0, -1) : []), ...p, ...(f.post?.length ? spline([p.at(-1), ...f.post]).slice(1) : [])]; if (f.flow === -1) f.pts.reverse(); });
  (features || []).forEach(f => { if (f.meet && f.pts?.length) { const p = gatePts({ ...f.meet, w: 0 }, stations); if (p) f.pts[0] = p[0]; else delete f.meet; } });
  (features || []).forEach(f => { if (f.from && f.pts?.length) { const g = features.find(x => x.id === f.from && x.type === 'gate'); if (g?.pts) f.pts[0] = middle(g.pts); else delete f.from; } });
  (features || []).forEach(f => { if (!f.of) return; const h = features.find(x => x.id === f.of.id && x.pts); if (!h) { delete f.of; return; } const p = cut(linePts(h), f.of.at, f.of.at + f.of.len); if (p.length > 1) f.pts = f.of.up ? p.reverse() : p; });
}

// Reference point of an object. Taped objects follow their corners when the boundary is corrected later.
export function anchor(f, stations) {
  if (f.gaps) { const g = fromGaps(f, f.gaps, stations); if (g && g.off < .05) return g.p; }
  if (f.tie) {
    const a = stations.find(s => s.id === f.tie.a), b = stations.find(s => s.id === f.tie.b);
    const p = a && b && fromTies(a, b, f.tie.da, f.tie.db, f.tie.side);
    if (p) return p;
  }
  return { lat: f.lat, lon: f.lon };
}
// Centre of a rect or round object. at = 'k' means the reference point is the front-left corner.
export function centre(f, stations) {
  const p = anchor(f, stations);
  if (f.at !== 'k' || typeOf(f).geom !== 'rect') return p;
  const { w, l } = dims(f), d = dirs(f.rot ?? 180);
  return G.offsetLatLon(p.lat, p.lon, -d.f.x * l / 2 + d.right.x * w / 2, -d.f.y * l / 2 + d.right.y * w / 2);
}
export function anchorFromCentre(f, c) {
  if (f.at !== 'k' || typeOf(f).geom !== 'rect') return c;
  const { w, l } = dims(f), d = dirs(f.rot ?? 180);
  return G.offsetLatLon(c.lat, c.lon, d.f.x * l / 2 - d.right.x * w / 2, d.f.y * l / 2 - d.right.y * w / 2);
}
// Footprint corners: front-left, front-right, back-right, back-left.
export function footprint(f, stations) {
  const c = centre(f, stations), { w, l } = dims(f), d = dirs(f.rot ?? 180);
  if (f.shape) return f.shape.map(([u, v]) => G.offsetLatLon(c.lat, c.lon, v * l * d.f.x + u * w * d.right.x, v * l * d.f.y + u * w * d.right.y));
  return [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => G.offsetLatLon(c.lat, c.lon, a * d.f.x * l / 2 + b * d.right.x * w / 2, a * d.f.y * l / 2 + b * d.right.y * w / 2));
}
// Points of a line as drawn: a joined line ends where it began.
export const linePts = f => f.closed ? [...f.pts, f.pts[0]] : f.smooth && !f.along ? spline(f.pts) : f.pts;
export const lineLength = pts => pts.slice(1).reduce((a, p, i) => a + G.inverse(pts[i].lat, pts[i].lon, p.lat, p.lon).s, 0);

const inside = (p, xy) => { let c = false; for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) if ((xy[i].y > p.y) !== (xy[j].y > p.y) && p.x < (xy[j].x - xy[i].x) * (p.y - xy[i].y) / (xy[j].y - xy[i].y) + xy[i].x) c = !c; return c; };
export function isInside(p, stations) { const pl = G.localPlane(stations); return inside(pl.project(p.lat, p.lon), G.outline(stations).map(s => pl.project(s.lat, s.lon))); }

// Shortest distance from an object to the boundary, and the side it is measured to.
export function setback(f, stations) {
  const pl = G.localPlane(stations), ring = G.outline(stations), xy = ring.map(s => pl.project(s.lat, s.lon)), n = xy.length;
  const pts = (typeOf(f).geom === 'rect' ? footprint(f, stations) : [centre(f, stations)]).map(p => pl.project(p.lat, p.lon));
  const seg = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); };
  let best = { d: Infinity, side: '' };
  for (let i = 0; i < n; i++) {
    const a = xy[i], b = xy[(i + 1) % n], k = ring[i].side, name = `${stations[k].id}–${stations[(k + 1) % stations.length].id}`;
    pts.forEach(p => { const d = seg(p, a, b); if (d < best.d) best = { d, side: name }; });
    if (pts.length > 1) pts.forEach((p, k) => { const d = seg(a, p, pts[(k + 1) % pts.length]); if (d < best.d) best = { d, side: name }; });
  }
  return { ...best, inside: pts.every(p => inside(p, xy)) };
}

export function polyArea(pts) { const pl = G.localPlane(pts); return Math.abs(G.shoelace(pts.map(p => pl.project(p.lat, p.lon)))); }

// Turns a marked outline (first two points = the front) into a building of type rect: size, direction and, when it
// is not a plain rectangle, its shape in fractions of the width and depth.
export function fitRect(pts) {
  const pl = G.localPlane(pts), xy = pts.map(p => pl.project(p.lat, p.lon)), n = xy.length;
  let sx = 0, sy = 0, area = 0, cx = 0, cy = 0;
  xy.forEach((p, i) => {
    const q = xy[(i + 1) % n], dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy), a = Math.atan2(dy, dx) * 4, c = p.x * q.y - q.x * p.y;
    sx += L * Math.cos(a); sy += L * Math.sin(a); area += c / 2; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  });
  if (Math.abs(area) < 0.05) return null;
  const base = Math.atan2(sy, sx) / 4, e = { x: xy[1].x - xy[0].x, y: xy[1].y - xy[0].y }, s = area > 0 ? 1 : -1;
  const out = Math.atan2(-e.x * s, e.y * s);                                   // outward from the first side
  const ang = base + Math.round((out - base) / (Math.PI / 2)) * Math.PI / 2, f = { x: Math.cos(ang), y: Math.sin(ang) }, r = { x: -f.y, y: f.x };
  const uv = xy.map(p => [p.x * r.x + p.y * r.y, p.x * f.x + p.y * f.y]);
  const len = (i, j) => Math.hypot(xy[i].x - xy[j].x, xy[i].y - xy[j].y);
  let w, l, u0, v0, shape = null;
  const square = n === 4 && [0, 1, 2, 3].every(i => { const a = xy[(i + 3) % 4], b = xy[i], c = xy[(i + 1) % 4], d = Math.abs(((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / (len((i + 3) % 4, i) * len(i, (i + 1) % 4) || 1)); return d < 0.26; });
  if (square) {                                                                // four near-right angles: opposite sides are averaged
    w = (len(0, 1) + len(2, 3)) / 2; l = (len(1, 2) + len(3, 0)) / 2;
    u0 = uv.reduce((a, p) => a + p[0], 0) / 4; v0 = uv.reduce((a, p) => a + p[1], 0) / 4;
  } else {
    const us = uv.map(p => p[0]), vs = uv.map(p => p[1]), a = Math.min(...us), b = Math.max(...us), c = Math.min(...vs), d = Math.max(...vs);
    w = b - a; l = d - c; u0 = (a + b) / 2; v0 = (c + d) / 2;
    shape = uv.map(p => [+((p[0] - u0) / w).toFixed(4), +((p[1] - v0) / l).toFixed(4)]);
  }
  const c = G.offsetLatLon(pl.lat0, pl.lon0, u0 * r.x + v0 * f.x, u0 * r.y + v0 * f.y);
  return { ...c, w: +w.toFixed(3), l: +l.toFixed(3), rot: +G.norm360(90 - ang * 180 / Math.PI).toFixed(1), shape };
}
// Gives an object another use and fits the new picture to the place and size it already has.
export function retype(f, type, stations) {
  const from = typeOf(f).geom, to = TYPES[type].geom, name = f.name;
  if (from === to && to === 'rect') { f.type = type; return f; }
  const ring = from === 'rect' ? footprint(f, stations) : from === 'round' ? footprint({ ...f, type: 'other', at: undefined, w: f.d, l: f.d, rot: 180 }, stations) : f.pts;
  const o = { id: f.id, type, src: f.src }; if (f.acc) o.acc = f.acc; if (name) o.name = name;
  if (to === 'poly') o.pts = ring.map(p => ({ lat: p.lat, lon: p.lon }));
  else {
    const r = fitRect(ring); if (!r) return null;
    o.lat = r.lat; o.lon = r.lon;
    if (to === 'rect') { o.w = r.w; o.l = r.l; o.rot = r.rot; if (r.shape) o.shape = r.shape; } else o.d = +((r.w + r.l) / 2).toFixed(3);
    o.marked = to === 'rect' ? { w: 1, l: 1 } : { w: 1 };
  }
  return o;
}

// Everything the report and the exports need, in one list.
// Names of other buildings or structures that take up the same ground as f (trees and ground areas may overlap).
const solid = f => { const t = typeOf(f); return t.geom === 'rect' || (t.geom === 'round' && t.cat !== 'tree'); };
function outline(f, st) {
  const c = centre(f, st), r = typeOf(f).geom === 'rect' ? footprint(f, st) : Array.from({ length: 16 }, (_, i) => G.offsetLatLon(c.lat, c.lon, dims(f).w / 2 * Math.cos(i * .3927), dims(f).w / 2 * Math.sin(i * .3927)));
  return r.map(p => ({ lat: c.lat + (p.lat - c.lat) * .97, lon: c.lon + (p.lon - c.lon) * .97 }));       // walls may touch
}
const cross = (a, b, c, d) => { const s = (p, q, r) => (q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
export function clashes(f, features, st) {
  if (!solid(f)) return [];
  const A = outline(f, st);
  return features.filter(g => {
    if (g.id === f.id || !TYPES[g.type] || !solid(g)) return false;
    const B = outline(g, st);
    return isInside(A[0], B) || isInside(B[0], A) || A.some((p, i) => B.some((q, j) => cross(p, A[(i + 1) % A.length], q, B[(j + 1) % B.length])));
  });
}
export function describe(survey) {
  return (survey.features || []).filter(f => TYPES[f.type]).map(f => {
    const t = typeOf(f), o = { f, t, name: f.name || t.name, building: isBuilding(f) };
    if (t.geom === 'line' || t.geom === 'poly') {
      o.pts = t.geom === 'line' ? linePts(f) : f.pts; o.length = lineLength(t.geom === 'poly' ? [...f.pts, f.pts[0]] : o.pts);
      if (t.geom === 'poly') o.area = polyArea(f.pts);
      if (f.type === 'gate' && f.on) { const k = survey.stations.findIndex(s => s.id === f.on.a); if (k >= 0) { o.side = `${f.on.a}–${survey.stations[(k + 1) % survey.stations.length].id}`; o.length = f.on.w; } }
      if (t.w) o.wide = f.w || t.w;
      if (f.along) o.along = f.along.rev ? `${f.along.b}–${f.along.a}` : `${f.along.a}–${f.along.b}`;
      if (f.meet) { const k = survey.stations.findIndex(s => s.id === f.meet.a); if (k >= 0) o.meets = `${f.meet.a}–${survey.stations[(k + 1) % survey.stations.length].id}`; }
      if (f.type === 'steps' && f.n > 0 && f.rise > 0) o.drop = f.n * f.rise;
      if (f.type === 'slope' && f.fall > 0) o.grade = f.fall / o.length * 100;
    } else {
      o.c = centre(f, survey.stations); Object.assign(o, dims(f));
      if (t.geom === 'rect') { o.ring = footprint(f, survey.stations); o.area = f.shape ? polyArea(o.ring) : o.w * o.l; }
      o.set = setback(f, survey.stations);
    }
    return o;
  });
}
