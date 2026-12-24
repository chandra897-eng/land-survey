// Geodesy for land survey: WGS84 ellipsoid, Vincenty inverse, Transverse Mercator / UTM,
// polygon area, bearings, interior angles and error propagation.

export const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
const D2R = Math.PI / 180, R2D = 180 / Math.PI;

// ---------- Units ----------
export const FT = 0.3048; // international foot (m)
export const AREA_UNITS = {
  sqm:     { label: 'Square metres',  short: 'm²',    m2: 1 },
  ha:      { label: 'Hectares',       short: 'ha',    m2: 10000 },
  acre:    { label: 'Acres',          short: 'ac',    m2: 4046.8564224 },
  sqft:    { label: 'Square feet',    short: 'ft²',   m2: FT * FT },
  sqyd:    { label: 'Square yards',   short: 'yd²',   m2: 0.83612736 },
  cent:    { label: 'Cents',          short: 'cents', m2: 40.468564224 },
  gunta:   { label: 'Guntas',         short: 'gunta', m2: 101.17141056 },
};

// ---------- Vincenty inverse (distance + azimuths on the ellipsoid) ----------
export function inverse(lat1, lon1, lat2, lon2) {
  const { a, f } = WGS84, b = a * (1 - f);
  const L = (lon2 - lon1) * D2R;
  const U1 = Math.atan((1 - f) * Math.tan(lat1 * D2R));
  const U2 = Math.atan((1 - f) * Math.tan(lat2 * D2R));
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1), sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
  let λ = L, λp, iter = 0, sinσ, cosσ, σ, sinα, cos2α, cos2σm, sinλ, cosλ;
  do {
    sinλ = Math.sin(λ); cosλ = Math.cos(λ);
    const t1 = cosU2 * sinλ, t2 = cosU1 * sinU2 - sinU1 * cosU2 * cosλ;
    sinσ = Math.sqrt(t1 * t1 + t2 * t2);
    if (sinσ === 0) return { s: 0, az1: 0, az2: 0 };
    cosσ = sinU1 * sinU2 + cosU1 * cosU2 * cosλ;
    σ = Math.atan2(sinσ, cosσ);
    sinα = cosU1 * cosU2 * sinλ / sinσ;
    cos2α = 1 - sinα * sinα;
    cos2σm = cos2α !== 0 ? cosσ - 2 * sinU1 * sinU2 / cos2α : 0;
    const C = f / 16 * cos2α * (4 + f * (4 - 3 * cos2α));
    λp = λ;
    λ = L + (1 - C) * f * sinα * (σ + C * sinσ * (cos2σm + C * cosσ * (-1 + 2 * cos2σm * cos2σm)));
  } while (Math.abs(λ - λp) > 1e-12 && ++iter < 200);
  const u2 = cos2α * (a * a - b * b) / (b * b);
  const A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const Δσ = B * sinσ * (cos2σm + B / 4 * (cosσ * (-1 + 2 * cos2σm * cos2σm) -
    B / 6 * cos2σm * (-3 + 4 * sinσ * sinσ) * (-3 + 4 * cos2σm * cos2σm)));
  const s = b * A * (σ - Δσ);
  const az1 = Math.atan2(cosU2 * sinλ, cosU1 * sinU2 - sinU1 * cosU2 * cosλ);
  const az2 = Math.atan2(cosU1 * sinλ, -sinU1 * cosU2 + cosU1 * sinU2 * cosλ);
  return { s, az1: norm360(az1 * R2D), az2: norm360(az2 * R2D) };
}

export function norm360(d) { d %= 360; return d < 0 ? d + 360 : d; }

// ---------- Transverse Mercator (Krüger 6th-order series, Karney 2011) ----------
const n_ = WGS84.f / (2 - WGS84.f);
const e_ = Math.sqrt(WGS84.f * (2 - WGS84.f));
const A_ = WGS84.a / (1 + n_) * (1 + n_ ** 2 / 4 + n_ ** 4 / 64 + n_ ** 6 / 256);
const α_ = (n => [0,
  1/2*n - 2/3*n**2 + 5/16*n**3 + 41/180*n**4 - 127/288*n**5 + 7891/37800*n**6,
  13/48*n**2 - 3/5*n**3 + 557/1440*n**4 + 281/630*n**5 - 1983433/1935360*n**6,
  61/240*n**3 - 103/140*n**4 + 15061/26880*n**5 + 167603/181440*n**6,
  49561/161280*n**4 - 179/168*n**5 + 6601661/7257600*n**6,
  34729/80640*n**5 - 3418889/1995840*n**6,
  212378941/319334400*n**6])(n_);

export function tmForward(lat, lon, lon0, k0 = 1) {
  const φ = lat * D2R, λ = (lon - lon0) * D2R;
  const cosλ = Math.cos(λ), sinλ = Math.sin(λ), tanλ = Math.tan(λ);
  const τ = Math.tan(φ);
  const σ = Math.sinh(e_ * Math.atanh(e_ * τ / Math.sqrt(1 + τ * τ)));
  const τp = τ * Math.sqrt(1 + σ * σ) - σ * Math.sqrt(1 + τ * τ);
  const ξp = Math.atan2(τp, cosλ);
  const ηp = Math.asinh(sinλ / Math.sqrt(τp * τp + cosλ * cosλ));
  let ξ = ξp, η = ηp, pp = 1, qp = 0;
  for (let j = 1; j <= 6; j++) {
    ξ += α_[j] * Math.sin(2 * j * ξp) * Math.cosh(2 * j * ηp);
    η += α_[j] * Math.cos(2 * j * ξp) * Math.sinh(2 * j * ηp);
    pp += 2 * j * α_[j] * Math.cos(2 * j * ξp) * Math.cosh(2 * j * ηp);
    qp += 2 * j * α_[j] * Math.sin(2 * j * ξp) * Math.sinh(2 * j * ηp);
  }
  const x = k0 * A_ * η, y = k0 * A_ * ξ;
  const γ = Math.atan(τp / Math.sqrt(1 + τp * τp) * tanλ) + Math.atan2(qp, pp);
  const sinφ = Math.sin(φ);
  const k = k0 * Math.sqrt(1 - e_ * e_ * sinφ * sinφ) * Math.sqrt(1 + τ * τ) /
    Math.sqrt(τp * τp + cosλ * cosλ) * (A_ / WGS84.a) * Math.sqrt(pp * pp + qp * qp);
  return { x, y, convergence: γ * R2D, scale: k };
}

export function utmZone(lat, lon) {
  let zone = Math.floor((lon + 180) / 6) + 1;
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32; // Norway
  if (lat >= 72 && lat < 84) {                                   // Svalbard
    if (lon >= 0 && lon < 9) zone = 31; else if (lon >= 9 && lon < 21) zone = 33;
    else if (lon >= 21 && lon < 33) zone = 35; else if (lon >= 33 && lon < 42) zone = 37;
  }
  return zone;
}

export function toUTM(lat, lon, forceZone) {
  const zone = forceZone || utmZone(lat, lon);
  const lon0 = (zone - 1) * 6 - 180 + 3;
  const r = tmForward(lat, lon, lon0, 0.9996);
  const south = lat < 0;
  return { E: r.x + 500000, N: r.y + (south ? 10000000 : 0), zone, hemi: south ? 'S' : 'N',
    convergence: r.convergence, scale: r.scale };
}

// ---------- Local plane (TM centred on the parcel, k0 = 1) ----------
// Distortion is < 0.1 ppm for parcels a few km across, so plane geometry == ground geometry.
export function localPlane(points) {
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lon0 = points.reduce((s, p) => s + p.lon, 0) / points.length;
  const o = tmForward(lat0, lon0, lon0, 1);
  return {
    lat0, lon0,
    project: (lat, lon) => { const r = tmForward(lat, lon, lon0, 1); return { x: r.x - o.x, y: r.y - o.y }; },
  };
}

export function shoelace(xy) {
  let s = 0;
  for (let i = 0; i < xy.length; i++) {
    const a = xy[i], b = xy[(i + 1) % xy.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2; // signed: + = counter-clockwise
}

export function segmentsIntersect(p1, p2, p3, p4) {
  const d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function isSelfIntersecting(xy) {
  const n = xy.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
    if (segmentsIntersect(xy[i], xy[(i + 1) % n], xy[j], xy[(j + 1) % n])) return true;
  }
  return false;
}

// Convert a device "horizontal accuracy" (≈68 % radius) to a per-axis standard deviation.
export const ACC_TO_SIGMA = 1 / 1.515;
export const SIGMA_TO_R95 = 2.4477;

// ---------- Full parcel computation ----------
// ---------- Curved sides ----------
// A station with curve: true is a peg on a bend, not a corner. The boundary runs through the pegs as circular arcs:
// at each peg the bend is that of the circle through it and its two neighbours, blended from peg to peg. Pegs on a true
// circle give that circle exactly. xy = plane points in order; returns the ring as drawn, each point with its side.
export function curveRing(xy, curve) {
  const n = xy.length, out = [], at = i => xy[(i + n) % n], bend = xy.map((b, i) => {
    if (!curve[i]) return null;
    const a = at(i - 1), c = at(i + 1), k = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(c.x - a.x, c.y - a.y);
    return k > 1e-9 ? 2 * ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / k : 0;                  // + = turns left
  });
  const arc = (k, c, t) => {                                                                               // along the chord, to its left
    const s = Math.max(-.87, Math.min(.87, k * c / 2)); if (Math.abs(s) < 1e-6) return [c * t, 0];
    const f = Math.asin(s), r = c / 2 / s, h = f * (2 * t - 1); return [r * (Math.sin(h) + s), r * (Math.cos(f) - Math.cos(h))];
  };
  for (let i = 0; i < n; i++) {
    const p = xy[i], q = at(i + 1), k0 = bend[i], k1 = bend[(i + 1) % n]; out.push({ x: p.x, y: p.y, side: i });
    if (k0 == null && k1 == null) continue;
    const dx = q.x - p.x, dy = q.y - p.y, c = Math.hypot(dx, dy), a = k0 ?? k1, b = k1 ?? k0;
    if (c < 1e-6) continue;
    const m = Math.max(4, Math.min(40, Math.ceil(2 * Math.asin(Math.min(.87, Math.max(Math.abs(a), Math.abs(b)) * c / 2)) / .0175)));     // a point about every degree
    for (let j = 1; j < m; j++) {
      const t = j / m, A = arc(a, c, t), B = arc(b, c, t), u = (A[0] * (1 - t) + B[0] * t) / c, v = (A[1] * (1 - t) + B[1] * t) / c;
      out.push({ x: p.x + dx * u - dy * v, y: p.y + dy * u + dx * v, side: i });
    }
  }
  return out;
}
export function unproject(plane, x, y, guess) {
  let lat = guess.lat, lon = guess.lon;
  for (let k = 0; k < 6; k++) { const p = plane.project(lat, lon), r = offsetLatLon(lat, lon, x - p.x, y - p.y); lat = r.lat; lon = r.lon; }
  return { lat, lon };
}
// The boundary as drawn, in latitude and longitude: the corners themselves unless some sides are curved.
export function outline(stations) {
  if (stations.length < 3 || !stations.some(s => s.curve)) return stations.map((s, side) => ({ lat: s.lat, lon: s.lon, side }));
  const pl = localPlane(stations);
  return curveRing(stations.map(s => pl.project(s.lat, s.lon)), stations.map(s => !!s.curve)).map(p => ({ ...unproject(pl, p.x, p.y, stations[p.side]), side: p.side }));
}
// Every curved side as corner indices: from, pegs, to, and the straight pieces (sides) between them.
export function curvesOf(stations) {
  const n = stations.length, out = [];
  stations.forEach((s, i) => {
    if (s.curve || !stations[(i + 1) % n]?.curve) return;
    const pegs = []; let j = (i + 1) % n; while (stations[j].curve) { pegs.push(j); j = (j + 1) % n; }
    if (j === i && n - pegs.length > 1) return;
    out.push({ from: i, pegs, to: j, sides: [i, ...pegs], name: `${s.id}–${stations[j].id}` });
  });
  return out;
}

export function computeParcel(stations, opts = {}) {
  const n = stations.length;
  if (n < 3) return null;
  const plane = localPlane(stations);
  const xy = stations.map(s => plane.project(s.lat, s.lon));
  const flags = stations.map(s => !!s.curve), curved = flags.some(Boolean), ring = curved ? curveRing(xy, flags) : xy.map((p, side) => ({ ...p, side }));
  const signed = shoelace(ring);
  const area = Math.abs(signed);
  const ccw = signed > 0;
  const zone = utmZone(plane.lat0, plane.lon0);

  const lines = [];
  let perimeter = 0;
  for (let i = 0; i < n; i++) {
    const a = stations[i], b = stations[(i + 1) % n];
    const inv = inverse(a.lat, a.lon, b.lat, b.lon);
    const ua = toUTM(a.lat, a.lon, zone), ub = toUTM(b.lat, b.lon, zone);
    const gridBearing = norm360(Math.atan2(ub.E - ua.E, ub.N - ua.N) * R2D);
    let arc = null;                                            // length around the bend; `length` is always the straight line between the pegs
    if (flags[i] || flags[(i + 1) % n]) { const r = ring.filter(p => p.side === i), e = xy[(i + 1) % n]; arc = 0; r.forEach((p, j) => { const q = r[j + 1] || e; arc += Math.hypot(q.x - p.x, q.y - p.y); }); }
    perimeter += arc ?? inv.s;
    lines.push({ arc, from: a.id, to: b.id, length: inv.s, bearing: inv.az1, gridBearing,
      gridLength: Math.hypot(ub.E - ua.E, ub.N - ua.N) });
  }

  const angles = xy.map((p, i) => {
    const prev = xy[(i - 1 + n) % n], next = xy[(i + 1) % n];
    const a1 = Math.atan2(prev.y - p.y, prev.x - p.x), a2 = Math.atan2(next.y - p.y, next.x - p.x);
    let ang = ccw ? a1 - a2 : a2 - a1;
    ang = ((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return ang * R2D;
  });

  // Area standard deviation by first-order propagation: dA/dx_i = (y_{i+1} - y_{i-1}) / 2 etc.
  let varA = 0;
  for (let i = 0; i < n; i++) {
    const prev = xy[(i - 1 + n) % n], next = xy[(i + 1) % n];
    const σ = (stations[i].acc || 5) * ACC_TO_SIGMA;
    varA += σ * σ * ((next.y - prev.y) ** 2 + (next.x - prev.x) ** 2) / 4;
  }
  // Correlated errors (walked track): inflate variance by points-per-correlation-length.
  if (opts.corrLen) { const meanSeg = perimeter / n; if (meanSeg < opts.corrLen) varA *= opts.corrLen / meanSeg; }
  const sigmaArea = Math.sqrt(varA);

  const utm = stations.map(s => toUTM(s.lat, s.lon, zone));
  const cx = xy.reduce((s, p) => s + p.x, 0) / n, cy = xy.reduce((s, p) => s + p.y, 0) / n;
  const alts = stations.map(s => s.alt).filter(v => v != null && isFinite(v));
  const meanAlt = alts.length ? alts.reduce((a, b) => a + b, 0) / alts.length : null;
  const centre = toUTM(plane.lat0, plane.lon0, zone);
  const ringUtm = curved ? outline(stations).map(p => ({ ...toUTM(p.lat, p.lon, zone), side: p.side })) : utm.map((u, side) => ({ ...u, side }));
  const curves = curvesOf(stations).map(c => {
    const pts = ring.filter(p => c.sides.includes(p.side)), i0 = pts.findIndex(p => p.side === c.from), run = [...pts.slice(i0), ...pts.slice(0, i0), xy[c.to]];
    const turn = c.pegs.map(j => { const a = xy[(j - 1 + n) % n], b = xy[j], d = xy[(j + 1) % n]; return 2 * ((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(d.x - b.x, d.y - b.y) * Math.hypot(d.x - a.x, d.y - a.y)); });
    const one = turn.every(t => t > 0) || turn.every(t => t < 0), extra = shoelace(run) * (signed > 0 ? 1 : -1);
    return { ...c, chord: Math.hypot(xy[c.to].x - xy[c.from].x, xy[c.to].y - xy[c.from].y), arc: c.sides.reduce((a, i) => a + lines[i].arc, 0),
      radius: one ? turn.length / Math.abs(turn.reduce((a, b) => a + b, 0)) : null, extra, mid: run[Math.floor(run.length / 2)] };
  });

  return {
    ring, ringUtm, curves, area, perimeter, sigmaArea, ccw, lines, angles, xy, utm, zone,
    hemi: plane.lat0 < 0 ? 'S' : 'N', centroidXY: { x: cx, y: cy },
    centre: { lat: plane.lat0, lon: plane.lon0 },
    convergence: centre.convergence, scaleFactor: centre.scale,
    angleSum: angles.reduce((a, b) => a + b, 0), angleSumTheory: (n - 2) * 180,
    selfIntersecting: isSelfIntersecting(ring), meanAlt,
  };
}

// ---------- Formatting ----------
export function dms(deg, secDp = 0) {
  const sign = deg < 0 ? -1 : 1; deg = Math.abs(deg);
  let d = Math.floor(deg), m = Math.floor((deg - d) * 60);
  let s = (deg - d - m / 60) * 3600;
  s = +s.toFixed(secDp);
  if (s >= 60) { s -= 60; m += 1; }
  if (m >= 60) { m -= 60; d += 1; }
  return { sign, d, m, s };
}

export function fmtBearing(deg) {
  const v = dms(norm360(deg));
  if (v.d === 360) v.d = 0;
  return `${String(v.d).padStart(3, '0')}°${String(v.m).padStart(2, '0')}′${String(v.s).padStart(2, '0')}″`;
}

export function fmtAngle(deg) {
  const v = dms(deg);
  return `${v.d}°${String(v.m).padStart(2, '0')}′${String(v.s).padStart(2, '0')}″`;
}

export function fmtLatLonDMS(val, isLat) {
  const v = dms(val, 2);
  const h = isLat ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'W');
  return `${v.d}°${String(v.m).padStart(2, '0')}′${v.s.toFixed(2).padStart(5, '0')}″ ${h}`;
}

export function quadrantBearing(deg) {
  deg = norm360(deg);
  let ns, ew, a;
  if (deg <= 90) { ns = 'N'; ew = 'E'; a = deg; }
  else if (deg <= 180) { ns = 'S'; ew = 'E'; a = 180 - deg; }
  else if (deg <= 270) { ns = 'S'; ew = 'W'; a = deg - 180; }
  else { ns = 'N'; ew = 'W'; a = 360 - deg; }
  return `${ns} ${fmtAngle(a)} ${ew}`;
}

export function fmtNum(v, dp = 2) {
  return v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

// Small-distance helpers for live guidance (metres, local equirectangular).
export function quickDist(a, b) {
  const R = 6371008.8, φ = (a.lat + b.lat) / 2 * D2R;
  const dx = (b.lon - a.lon) * D2R * Math.cos(φ) * R, dy = (b.lat - a.lat) * D2R * R;
  return Math.hypot(dx, dy);
}
export function quickBearing(a, b) {
  const φ = (a.lat + b.lat) / 2 * D2R;
  return norm360(Math.atan2((b.lon - a.lon) * Math.cos(φ), b.lat - a.lat) * R2D);
}
export function offsetLatLon(lat, lon, dx, dy) {
  // Ellipsoidal radii of curvature (WGS 84), so short offsets are true to the millimetre.
  const e2 = 0.00669437999014, a = 6378137, k = 1 - e2 * Math.sin(lat * D2R) ** 2;
  const M = a * (1 - e2) / k ** 1.5, N = a / Math.sqrt(k);
  return { lat: lat + dy / M * R2D, lon: lon + dx / (N * Math.cos(lat * D2R)) * R2D };
}
