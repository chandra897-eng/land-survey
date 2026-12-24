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

// Reference point of an object. Taped objects follow their corners when the boundary is corrected later.
export function anchor(f, stations) {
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
  return [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => G.offsetLatLon(c.lat, c.lon, a * d.f.x * l / 2 + b * d.right.x * w / 2, a * d.f.y * l / 2 + b * d.right.y * w / 2));
}
export const lineLength = pts => pts.slice(1).reduce((a, p, i) => a + G.inverse(pts[i].lat, pts[i].lon, p.lat, p.lon).s, 0);

const inside = (p, xy) => { let c = false; for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) if ((xy[i].y > p.y) !== (xy[j].y > p.y) && p.x < (xy[j].x - xy[i].x) * (p.y - xy[i].y) / (xy[j].y - xy[i].y) + xy[i].x) c = !c; return c; };
export function isInside(p, stations) { const pl = G.localPlane(stations); return inside(pl.project(p.lat, p.lon), stations.map(s => pl.project(s.lat, s.lon))); }

// Shortest distance from an object to the boundary, and the side it is measured to.
export function setback(f, stations) {
  const pl = G.localPlane(stations), xy = stations.map(s => pl.project(s.lat, s.lon)), n = xy.length;
  const pts = (typeOf(f).geom === 'rect' ? footprint(f, stations) : [centre(f, stations)]).map(p => pl.project(p.lat, p.lon));
  const seg = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); };
  let best = { d: Infinity, side: '' };
  for (let i = 0; i < n; i++) {
    const a = xy[i], b = xy[(i + 1) % n], name = `${stations[i].id}–${stations[(i + 1) % n].id}`;
    pts.forEach(p => { const d = seg(p, a, b); if (d < best.d) best = { d, side: name }; });
    if (pts.length > 1) pts.forEach((p, k) => { const d = seg(a, p, pts[(k + 1) % pts.length]); if (d < best.d) best = { d, side: name }; });
  }
  return { ...best, inside: pts.every(p => inside(p, xy)) };
}

export function polyArea(pts) { const pl = G.localPlane(pts); return Math.abs(G.shoelace(pts.map(p => pl.project(p.lat, p.lon)))); }

// Everything the report and the exports need, in one list.
export function describe(survey) {
  return (survey.features || []).filter(f => TYPES[f.type]).map(f => {
    const t = typeOf(f), o = { f, t, name: f.name || t.name, building: isBuilding(f) };
    if (t.geom === 'line' || t.geom === 'poly') {
      o.pts = f.pts; o.length = lineLength(t.geom === 'poly' ? [...f.pts, f.pts[0]] : f.pts);
      if (t.geom === 'poly') o.area = polyArea(f.pts);
      if (f.type === 'slope' && f.fall > 0) o.grade = f.fall / o.length * 100;
    } else {
      o.c = centre(f, survey.stations); Object.assign(o, dims(f));
      if (t.geom === 'rect') { o.ring = footprint(f, survey.stations); o.area = o.w * o.l; }
      o.set = setback(f, survey.stations);
    }
    return o;
  });
}
