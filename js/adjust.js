// Survey corrections: corner offsets, manual (map) positions, boundary offset and a weighted
// least-squares adjustment that combines GNSS positions with tape-measured side lengths.
// Produces both the raw (as-observed) parcel and the corrected parcel.
import * as G from './geo.js';

const D2R = Math.PI / 180;
export const MANUAL_SIGMA = 2.0;          // m, placing a corner on satellite imagery (registration + judgement)
export const COMPASS_SIGMA_DEG = 6;       // phone compass direction uncertainty
export const tapeSigma = d => 0.03 + d / 2000;   // m, tape/known length: 3 cm + 1:2000

export const parcelOpts = s => s.method === 'walk' ? { corrLen: 25 } : {};

// Station position after its own correction (manual placement wins over offset).
export function stationCorrected(s) {
  const base = s.acc * G.ACC_TO_SIGMA;
  if (s.manual) return { lat: s.manual.lat, lon: s.manual.lon, sigma: MANUAL_SIGMA, how: 'manual' };
  if (s.offset && s.offset.dist > 0) {
    const b = s.offset.bearing * D2R, d = s.offset.dist;
    const p = G.offsetLatLon(s.lat, s.lon, d * Math.sin(b), d * Math.cos(b));
    const offErr = Math.hypot(0.05 * d, d * Math.sin(COMPASS_SIGMA_DEG * D2R));
    return { lat: p.lat, lon: p.lon, sigma: Math.hypot(base, offErr), how: 'offset' };
  }
  return { lat: s.lat, lon: s.lon, sigma: base, how: null };
}

// Parallel (mitred) offset of a closed polygon. d > 0 moves every side outward by d metres.
export function offsetPolygon(xy, d) {
  const n = xy.length, ccw = G.shoelace(xy) > 0;
  const normal = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    return ccw ? { x: dy / L, y: -dx / L } : { x: -dy / L, y: dx / L }; };
  return xy.map((p, i) => {
    const n1 = normal(xy[(i - 1 + n) % n], p), n2 = normal(p, xy[(i + 1) % n]);
    const k = Math.max(0.25, 1 + n1.x * n2.x + n1.y * n2.y);   // limit very sharp spikes
    return { x: p.x + d * (n1.x + n2.x) / k, y: p.y + d * (n1.y + n2.y) / k };
  });
}

// Symmetric positive-definite solve / inverse (Cholesky).
function cholesky(A) {
  const n = A.length, L = A.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (s <= 0) throw new Error('Adjustment is singular'); L[i][i] = Math.sqrt(s); }
    else L[i][j] = s / L[j][j];
  }
  return L;
}
function cholSolve(L, b) {
  const n = L.length, y = new Float64Array(n), x = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
  return x;
}

// Gauss–Newton least squares: unknowns are station plane coordinates.
// Observations: each station's (x, y) with its sigma; each taped side length with tapeSigma.
export function leastSquares(xy0, sigmas, tapes) {
  const n = xy0.length, m = 2 * n;
  const X = new Float64Array(m);
  xy0.forEach((p, i) => { X[2 * i] = p.x; X[2 * i + 1] = p.y; });
  let N, L;
  for (let iter = 0; iter < 15; iter++) {
    N = Array.from({ length: m }, () => new Float64Array(m));
    const u = new Float64Array(m);
    xy0.forEach((p, i) => {
      const w = 1 / sigmas[i] ** 2;
      N[2 * i][2 * i] += w; N[2 * i + 1][2 * i + 1] += w;
      u[2 * i] += w * (p.x - X[2 * i]); u[2 * i + 1] += w * (p.y - X[2 * i + 1]);
    });
    tapes.forEach(({ a: j, b: k, d }) => {
      const dx = X[2 * j] - X[2 * k], dy = X[2 * j + 1] - X[2 * k + 1], D = Math.hypot(dx, dy) || 1e-9;
      const a = [dx / D, dy / D, -dx / D, -dy / D], idx = [2 * j, 2 * j + 1, 2 * k, 2 * k + 1];
      const w = 1 / tapeSigma(d) ** 2, r = d - D;
      for (let p = 0; p < 4; p++) { u[idx[p]] += w * a[p] * r; for (let q = 0; q < 4; q++) N[idx[p]][idx[q]] += w * a[p] * a[q]; }
    });
    L = cholesky(N);
    const dX = cholSolve(L, u);
    let mx = 0;
    for (let t = 0; t < m; t++) { X[t] += dX[t]; mx = Math.max(mx, Math.abs(dX[t])); }
    if (mx < 1e-6) break;
  }
  const xy = Array.from({ length: n }, (_, i) => ({ x: X[2 * i], y: X[2 * i + 1] }));
  // Covariance = N⁻¹ (column by column)
  const C = Array.from({ length: m }, (_, c) => { const e = new Float64Array(m); e[c] = 1; return cholSolve(L, e); });
  return { xy, C };
}

function areaSigmaFromCov(xy, C) {
  const n = xy.length, s = G.shoelace(xy) > 0 ? 1 : -1, g = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const p = xy[(i - 1 + n) % n], q = xy[(i + 1) % n];
    g[2 * i] = s * (q.y - p.y) / 2; g[2 * i + 1] = s * (p.x - q.x) / 2;
  }
  let v = 0;
  for (let a = 0; a < 2 * n; a++) { let t = 0; for (let b = 0; b < 2 * n; b++) t += C[a][b] * g[b]; v += g[a] * t; }
  return Math.sqrt(Math.max(v, 0));
}

function unproject(plane, x, y, guess) {
  let lat = guess.lat, lon = guess.lon;
  for (let k = 0; k < 6; k++) {
    const p = plane.project(lat, lon);
    const r = G.offsetLatLon(lat, lon, x - p.x, y - p.y); lat = r.lat; lon = r.lon;
  }
  return { lat, lon };
}

export function hasCorrections(s) {
  return !!(s.boundaryOffset || Object.keys(s.tapes || {}).length || s.stations.some(x => x.manual || (x.offset && x.offset.dist > 0)));
}

// Main entry: raw and corrected results for a survey.
export function adjustSurvey(s) {
  const raw = s.stations;
  if (!raw || raw.length < 3) return null;
  const opts = parcelOpts(s);
  const Praw = G.computeParcel(raw, opts);
  if (!hasCorrections(s)) return { raw, corrected: raw, Praw, P: Praw, corrected_: false, tapes: [], shifts: raw.map(() => 0), notes: [] };

  const plane = G.localPlane(raw);
  const step1 = raw.map(stationCorrected);
  let xy = step1.map(p => plane.project(p.lat, p.lon));
  let sig = step1.map(p => p.sigma);
  const notes = [];
  const nOff = step1.filter(p => p.how === 'offset').length, nMan = step1.filter(p => p.how === 'manual').length;
  if (nOff) notes.push(`${nOff} corner${nOff > 1 ? 's' : ''} corrected by measured offset`);
  if (nMan) notes.push(`${nMan} corner${nMan > 1 ? 's' : ''} positioned manually on the satellite image`);

  if (s.boundaryOffset) {
    xy = offsetPolygon(xy, s.boundaryOffset);
    notes.push(`Boundary moved ${Math.abs(s.boundaryOffset).toFixed(2)} m ${s.boundaryOffset > 0 ? 'outward (surveyed inside the boundary)' : 'inward (surveyed outside the boundary)'}`);
  }

  // Keys: "3" = side from station 3 to the next; "d0-2" = diagonal between stations 0 and 2.
  const nSt = raw.length;
  const tapeList = Object.entries(s.tapes || {}).map(([k, d]) => {
    const m = /^d(\d+)-(\d+)$/.exec(k);
    return m ? { key: k, a: +m[1], b: +m[2], d: +d, diag: true } : { key: k, a: +k, b: (+k + 1) % nSt, d: +d, i: +k, diag: false };
  }).filter(t => t.d > 0 && t.a < nSt && t.b < nSt && t.a !== t.b);
  let C = null;
  if (tapeList.length) {
    const r = leastSquares(xy, sig, tapeList);
    xy = r.xy; C = r.C;
    sig = xy.map((_, i) => Math.sqrt((C[2 * i][2 * i] + C[2 * i + 1][2 * i + 1]) / 2));
    const nd = tapeList.filter(t => t.diag).length, ns = tapeList.length - nd;
    notes.push(`Least-squares adjustment with ${[ns ? `${ns} measured side${ns > 1 ? 's' : ''}` : '', nd ? `${nd} diagonal${nd > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')}`);
  }

  const corrected = raw.map((st, i) => {
    const ll = unproject(plane, xy[i].x, xy[i].y, step1[i]);
    return { ...st, lat: ll.lat, lon: ll.lon, acc: sig[i] / G.ACC_TO_SIGMA, corrected: true };
  });
  const P = G.computeParcel(corrected, opts);
  if (C) P.sigmaArea = areaSigmaFromCov(xy, C);
  else {
    // sigma from corrected station sigmas (diagonal propagation already done in computeParcel via acc)
  }
  const geod = (st, a, b) => G.inverse(st[a].lat, st[a].lon, st[b].lat, st[b].lon).s;
  const tapes = tapeList.map(t => ({ line: `${raw[t.a].id}–${raw[t.b].id}${t.diag ? ' (diagonal)' : ''}`, key: t.key, diag: t.diag, measured: t.d,
    gps: t.diag ? geod(raw, t.a, t.b) : Praw.lines[t.i].length, adjusted: t.diag ? geod(corrected, t.a, t.b) : P.lines[t.i].length }));
  const shifts = raw.map((st, i) => G.inverse(st.lat, st.lon, corrected[i].lat, corrected[i].lon).s);
  return { raw, corrected, Praw, P, corrected_: true, tapes, shifts, notes };
}
