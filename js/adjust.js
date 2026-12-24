// Survey corrections: corner offsets, manual (map) positions, boundary offset and a weighted
// least-squares adjustment that combines GNSS positions with tape-measured side lengths.
// Produces both the raw (as-observed) parcel and the corrected parcel.
import { obstacles, blocked } from './features.js';
import * as G from './geo.js';

const D2R = Math.PI / 180;
export const MANUAL_SIGMA = 2.0;          // m, placing a corner on satellite imagery (registration + judgement)
export const COMPASS_SIGMA_DEG = 6;       // phone compass direction uncertainty
export const tapeSigma = d => 0.03 + d / 2000;   // m, tape/known length: 3 cm + 1:2000

// Largest believable difference (m) between a taped side and its GPS length before we ask for a re-check.
export const sideLimit = (a, b) => Math.max(3, 0.67 * Math.hypot(a.acc || 0, b.acc || 0) * G.ACC_TO_SIGMA);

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

// Gauss–Newton with step halving. Tape weights are tightened in stages (continuation) so that short sides and
// weak GPS cannot throw the solution off before the shape has settled. Unknowns are station plane coordinates.
// Observations: each station's (x, y) with its sigma; each taped side length with tapeSigma.
// start: shape to begin from instead of the GPS one, refined without the settling stages.
export function leastSquares(xy0, sigmas, tapes, start) {
  const n = xy0.length, m = 2 * n;
  const X = new Float64Array(m);
  (start || xy0).forEach((p, i) => { X[2 * i] = p.x; X[2 * i + 1] = p.y; });
  let L;
  const cost = (Y, relax) => {
    let c = 0;
    xy0.forEach((p, i) => { c += ((p.x - Y[2 * i]) ** 2 + (p.y - Y[2 * i + 1]) ** 2) / sigmas[i] ** 2; });
    tapes.forEach(({ a, b, d }) => { c += ((d - Math.hypot(Y[2 * a] - Y[2 * b], Y[2 * a + 1] - Y[2 * b + 1])) / (tapeSigma(d) * relax)) ** 2; });
    return c;
  };
  for (const relax of tapes.length && !start ? [100, 30, 10, 3, 1] : [1]) for (let iter = 0; iter < 60; iter++) {
    const N = Array.from({ length: m }, () => new Float64Array(m));
    const u = new Float64Array(m);
    xy0.forEach((p, i) => {
      const w = 1 / sigmas[i] ** 2;
      N[2 * i][2 * i] += w; N[2 * i + 1][2 * i + 1] += w;
      u[2 * i] += w * (p.x - X[2 * i]); u[2 * i + 1] += w * (p.y - X[2 * i + 1]);
    });
    tapes.forEach(({ a: j, b: k, d }) => {
      const dx = X[2 * j] - X[2 * k], dy = X[2 * j + 1] - X[2 * k + 1], D = Math.hypot(dx, dy) || 1e-9;
      const a = [dx / D, dy / D, -dx / D, -dy / D], idx = [2 * j, 2 * j + 1, 2 * k, 2 * k + 1];
      const w = 1 / (tapeSigma(d) * relax) ** 2, r = d - D;
      for (let p = 0; p < 4; p++) { u[idx[p]] += w * a[p] * r; for (let q = 0; q < 4; q++) N[idx[p]][idx[q]] += w * a[p] * a[q]; }
    });
    L = cholesky(N);
    const dX = cholSolve(L, u), c0 = cost(X, relax);
    let f = 1, Y;
    for (;; f /= 2) { Y = X.map((v, t) => v + f * dX[t]); if (cost(Y, relax) <= c0 || f < 1e-4) break; }
    let mx = 0;
    for (let t = 0; t < m; t++) { mx = Math.max(mx, Math.abs(Y[t] - X[t])); X[t] = Y[t]; }
    if (mx < (relax > 1 ? 1e-3 : 1e-6)) break;
  }
  const xy = Array.from({ length: n }, (_, i) => ({ x: X[2 * i], y: X[2 * i + 1] }));
  // Covariance = N⁻¹ (column by column)
  const C = Array.from({ length: m }, (_, c) => { const e = new Float64Array(m); e[c] = 1; return cholSolve(L, e); });
  return { xy, C };
}

function areaSigmaFromCov(xy, C, curve) {
  if (curve.some(Boolean)) {                                       // curved sides: how the area reacts to each peg, by small steps
    const n = xy.length, area = q => Math.abs(G.shoelace(G.curveRing(q, curve))), h = .01, g = new Float64Array(2 * n);
    for (let t = 0; t < 2 * n; t++) { const at = d => area(xy.map((p, i) => i !== t >> 1 ? p : t % 2 ? { x: p.x, y: p.y + d } : { x: p.x + d, y: p.y })); g[t] = (at(h) - at(-h)) / (2 * h); }
    let v = 0; for (let a = 0; a < 2 * n; a++) for (let b = 0; b < 2 * n; b++) v += g[a] * C[a][b] * g[b];
    return Math.sqrt(Math.max(v, 0));
  }
  const n = xy.length, s = G.shoelace(xy) > 0 ? 1 : -1, g = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const p = xy[(i - 1 + n) % n], q = xy[(i + 1) % n];
    g[2 * i] = s * (q.y - p.y) / 2; g[2 * i + 1] = s * (p.x - q.x) / 2;
  }
  let v = 0;
  for (let a = 0; a < 2 * n; a++) { let t = 0; for (let b = 0; b < 2 * n; b++) t += C[a][b] * g[b]; v += g[a] * t; }
  return Math.sqrt(Math.max(v, 0));
}

export function hasCorrections(s) {
  return !!(s.boundaryOffset || Object.keys(s.tapes || {}).length || s.stations.some(x => x.bend || x.manual || (x.offset && x.offset.dist > 0)));
}

// With only some lengths taped the shape can still bend, and the usual formula is then too hopeful. So the survey is repeated
// on paper: the same corners with fresh GPS and tape errors, adjusted again. How far the area moves is how well it is known.
function areaSpread(s, st, step1, list, P) {
  let seed = 20261; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  let q = 0; const N = 24;
  for (let r = 0; r < N; r++) {
    const stations = st.map((p, i) => ({ id: p.id, curve: p.curve, bend: p.bend, acc: step1[i].sigma / G.ACC_TO_SIGMA, ...G.offsetLatLon(p.lat, p.lon, gs() * step1[i].sigma, gs() * step1[i].sigma) }));
    const tapes = Object.fromEntries(list.map(t => { const d = G.inverse(st[t.a].lat, st[t.a].lon, st[t.b].lat, st[t.b].lon).s; return [t.key, Math.max(.01, d + gs() * tapeSigma(d))]; }));
    q += (adjustSurvey({ method: s.method, stations, tapes }, true).P.area - P.area) ** 2;
  }
  return Math.sqrt(q / N);
}

// Main entry: raw and corrected results for a survey.
const MISFIT = 14;                          // about 3.7 sigma for a single check
export function adjustSurvey(s, probe = false) {
  const raw = s.stations;
  if (!raw || raw.length < 3) return null;
  const opts = parcelOpts(s);
  const Praw = G.computeParcel(raw, opts);
  if (!hasCorrections(s)) return { raw, corrected: raw, Praw, P: Praw, corrected_: false, tapes: [], tally: null, shifts: raw.map(() => 0), notes: [] };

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

  // The bend goes outwards or inwards as the surveyor saw it: a peg that GPS put on the wrong side of the straight line is mirrored.
  const ccw = G.shoelace(xy) > 0; let turned = 0;
  G.curvesOf(raw).forEach(c => {
    const want = raw[c.from].bend; if (!want || c.from === c.to) return;
    const a = xy[c.from], b = xy[c.to], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9, out = (ccw ? 1 : -1) * (want === 'in' ? -1 : 1);
    c.pegs.forEach(j => { const d = (dy * (xy[j].x - a.x) - dx * (xy[j].y - a.y)) / L * out;          // + = on the side the surveyor saw
      if (d < 0) { xy[j] = { x: xy[j].x - 2 * d * out * dy / L, y: xy[j].y + 2 * d * out * dx / L }; turned++; } });
  });
  if (turned) notes.push(`${turned} curve point${turned > 1 ? 's' : ''} moved to the side the curve bends to`);

  // Keys: "3" = side from station 3 to the next; "d0-2" = diagonal between stations 0 and 2.
  const nSt = raw.length;
  const tapeList = Object.entries(s.tapes || {}).map(([k, d]) => {
    const m = /^d(\d+)-(\d+)$/.exec(k);
    if (m && +m[1] === 0 && +m[2] === nSt - 1 && !(s.tapes[nSt - 1] > 0)) return { key: k, a: nSt - 1, b: 0, d: +d, i: nSt - 1, diag: false };   // first to last corner is a side
    return m ? { key: k, a: +m[1], b: +m[2], d: +d, diag: true } : { key: k, a: +k, b: (+k + 1) % nSt, d: +d, i: +k, diag: false };
  }).filter(t => t.d > 0 && t.a < nSt && t.b < nSt && t.a !== t.b);
  // Tally: walk the taped lengths along the GPS directions; the gap back at the start is the misclosure.
  let tally = null;
  if (tapeList.some(t => !t.diag)) {
    const bySide = new Map(tapeList.filter(t => !t.diag).map(t => [t.i, t.d]));
    let gx = 0, gy = 0, tapeSum = 0, gpsSum = 0; const missing = [], flagged = [];
    for (let i = 0; i < nSt; i++) {
      const p = xy[i], q = xy[(i + 1) % nSt], L = Math.hypot(q.x - p.x, q.y - p.y) || 1e-9, d = bySide.get(i);
      const line = `${raw[i].id}–${raw[(i + 1) % nSt].id}`;
      if (d == null) { missing.push(line); gx += q.x - p.x; gy += q.y - p.y; continue; }
      gx += (q.x - p.x) * d / L; gy += (q.y - p.y) * d / L; tapeSum += d; gpsSum += L;
      if (Math.abs(d - L) > sideLimit(raw[i], raw[(i + 1) % nSt])) flagged.push({ line, i, measured: d, gps: L });
    }
    tally = { sides: nSt, taped: bySide.size, missing, flagged, tapeSum, gpsSum, gap: Math.hypot(gx, gy), complete: !missing.length };
  }
  let C = null;
  if (tapeList.length) {
    let r = leastSquares(xy, sig, tapeList);
    // Tape lengths fit equally well with a peg folded in or out. Where the bend direction is known, folded pegs are turned back.
    const bent = G.curvesOf(raw).filter(c => raw[c.from].bend && c.from !== c.to);
    for (let round = 0; round < 12 && bent.length; round++) {
      const q = r.xy.map(p => ({ ...p })); let bad = false;
      for (const c of bent) for (const j of c.pegs) {
        const a = q[(j - 1 + nSt) % nSt], b = q[(j + 1) % nSt], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9;
        const d = (dy * (q[j].x - a.x) - dx * (q[j].y - a.y)) / L * (ccw ? 1 : -1) * (raw[c.from].bend === 'in' ? -1 : 1);
        if (d >= -.02) continue;
        const k = 2 * d * (ccw ? 1 : -1) * (raw[c.from].bend === 'in' ? -1 : 1) / L; q[j] = { x: q[j].x - k * dy, y: q[j].y + k * dx }; bad = true;
      }
      if (!bad) break;
      r = leastSquares(xy, sig, tapeList, q);
    }
    xy = r.xy; C = r.C;
    sig = xy.map((_, i) => Math.sqrt((C[2 * i][2 * i] + C[2 * i + 1][2 * i + 1]) / 2));
    const nd = tapeList.filter(t => t.diag).length, ns = tapeList.length - nd;
    notes.push(`Least-squares adjustment with ${[ns ? `${ns} measured side${ns > 1 ? 's' : ''}` : '', nd ? `${nd} diagonal${nd > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')}`);
  }

  const corrected = raw.map((st, i) => {
    const ll = G.unproject(plane, xy[i].x, xy[i].y, step1[i]);
    return { ...st, lat: ll.lat, lon: ll.lon, acc: sig[i] / G.ACC_TO_SIGMA, corrected: true };
  });
  const P = G.computeParcel(corrected, opts);
  let linear = C ? P.sigmaArea = areaSigmaFromCov(xy, C, raw.map(x => !!x.curve)) : P.sigmaArea;
  if (C && !probe && nSt <= 30 && 1.96 * linear > .004 * P.area && 1.96 * linear < .1 * P.area) P.sigmaArea = Math.max(linear, areaSpread(s, corrected, step1, tapeList, P));
  const geod = (st, a, b) => G.inverse(st[a].lat, st[a].lon, st[b].lat, st[b].lon).s;
  const tapes = tapeList.map(t => ({ line: `${raw[t.a].id}–${raw[t.b].id}${t.diag ? ' (diagonal)' : ''}`, key: t.key, diag: t.diag, measured: t.d,
    gps: t.diag ? geod(raw, t.a, t.b) : Praw.lines[t.i].length, adjusted: t.diag ? geod(corrected, t.a, t.b) : P.lines[t.i].length }));
  if (tally) {
    // A length that cannot be fitted means the taped sides (or diagonals) contradict each other.
    tally.unfit = tapes.filter(t => Math.abs(t.adjusted - t.measured) > 3 * tapeSigma(t.measured)).map(t => t.line);
    // All lengths together: slips spread over many lengths, so the sum of the misfits is tested as well as each one.
    const misfit = list => list.reduce((q, t) => q + ((t.adjusted - t.measured) / tapeSigma(t.measured)) ** 2, 0);
    tally.suspects = [];
    if ((tally.misfit = misfit(tapes)) > MISFIT && !probe) {
      const tries = tapes.map(t => { const { [t.key]: _, ...rest } = s.tapes, R = adjustSurvey({ ...s, tapes: rest }, true), now = R.tapes.reduce((q, x) => q + ((x.adjusted - x.measured) / tapeSigma(x.measured)) ** 2, 0);
        const i = [t.key].map(k => DIAG.exec(k)).map(q => q ? [+q[1], +q[2]] : [+t.key, (+t.key + 1) % nSt])[0]; return { line: t.line, key: t.key, now, should: geod(R.corrected, ...i), measured: t.measured }; });
      const best = Math.min(...tries.map(t => t.now)), good = tries.filter(t => t.now < Math.max(4, best * 1.5)).map(t => ({ ...t, off: Math.abs(t.measured - t.should) }));
      const gps = new Map(tapes.map(t => [t.key, Math.abs(t.measured - t.gps)]));
      tally.suspects = good.sort((x, y) => gps.get(y.key) - gps.get(x.key)).slice(0, 4);
    }
    // Enough lines across the plot check each other, so a difference from GPS no longer means a wrong tape reading.
    tally.proven = !tally.unfit.length && tally.misfit <= MISFIT && tally.complete && nSt > 3 && tapes.filter(t => t.diag).length >= nSt - 2;
    if (tally.proven) tally.flagged = [];
    tally.ok = tally.complete && !tally.flagged.length && !tally.unfit.length && tally.misfit <= MISFIT;
  }
  const shifts = raw.map((st, i) => G.inverse(st.lat, st.lon, corrected[i].lat, corrected[i].lon).s);
  return { raw, corrected, Praw, P, linear, corrected_: true, tapes, tally, shifts, notes };
}

// ---- Editing corners after the survey. Tape lengths are keyed by corner index, so they are re-keyed here. ----
const DIAG = /^d(\d+)-(\d+)$/;
function rekey(tapes, n, side, idx) {
  const out = {};
  for (const [k, d] of Object.entries(tapes || {})) {
    const m = DIAG.exec(k);
    if (!m) { const j = side(+k); if (j != null) out[j] = d; continue; }
    const a = idx(+m[1]), b = idx(+m[2]);
    if (a == null || b == null) continue;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (hi - lo === 1) out[lo] ??= d;                    // the diagonal has become a side
    else if (lo === 0 && hi === n - 1) out[hi] ??= d;
    else out[`d${lo}-${hi}`] = d;
  }
  return out;
}

// Which tape entry holds the length between two corners: a side, or a diagonal.
export const pairKey = (a, b, n) => { const lo = Math.min(a, b), hi = Math.max(a, b); return hi - lo === 1 ? String(lo) : lo === 0 && hi === n - 1 ? String(hi) : `d${lo}-${hi}`; };
// Lengths taped along a slope keep what was read on the tape, so the slope can be set or changed at any time.
const rekeyAll = (s, ...how) => { s.tapes = rekey(s.tapes, ...how); if (s.slopes) s.slopes = rekey(s.slopes, ...how); };
export function setTape(s, key, d, info) {
  s.tapes = s.tapes || {}; if (s.slopes) delete s.slopes[key];
  if (d === 0) delete s.tapes[key]; else { s.tapes[key] = d; if (info) (s.slopes = s.slopes || {})[key] = { ...info, flat: d }; }
}
// The slope of a length, unless the length itself was changed since.
export const slopeOf = (s, key) => { const q = s.slopes?.[key]; return q && Math.abs(q.flat - s.tapes?.[key]) < .003 ? q : null; };
export const tidyTapes = s => rekeyAll(s, s.stations.length, j => j, j => j);
// The tape guide. Given every side, which straight lines across the plot fix the area best? Each step takes the line that
// lowers the area's uncertainty most (from the least-squares covariance), so long lines square across to a curve win over
// lines that run along it. Lines leaving the plot, and lines the person could not measure (s.noTape), are left out.
const SHOWS = .02;                         // enough for a slip of about 1 m (3 ft) to stand out
export const FEW_GOAL = .02, SIDE_EASE = 1.3; // short list: area known to 2% (95%), usually far better; a side is easier to tape than a line across
export const PLAN_GOAL = .005;             // area known to 0.5% (95%) or better
export function tapePlan(s, Ad = adjustSurvey(s)) {
  const st = Ad.corrected, n = st.length, flags = st.map(x => !!x.curve);
  if (s.method === 'walk' || n > 30) return null;
  const pl = G.localPlane(st), xy = st.map(p => pl.project(p.lat, p.lon)), ring = G.curveRing(xy, flags), m = 2 * n, tapes = s.tapes || {};
  const area = q => Math.abs(G.shoelace(G.curveRing(q, flags))), A0 = area(xy), g = new Float64Array(m), h = .01;
  for (let t = 0; t < m; t++) { const at = d => area(xy.map((p, i) => i !== t >> 1 ? p : t % 2 ? { x: p.x, y: p.y + d } : { x: p.x + d, y: p.y })); g[t] = (at(h) - at(-h)) / (2 * h); }
  let C = Array.from({ length: m }, (_, i) => { const r = new Float64Array(m); r[i] = stationCorrected(s.stations[i >> 1]).sigma ** 2; return r; });
  const row = (a, b) => { const dx = xy[a].x - xy[b].x, dy = xy[a].y - xy[b].y, D = Math.hypot(dx, dy) || 1e-9; return { D, k: [2 * a, 2 * a + 1, 2 * b, 2 * b + 1], v: [dx / D, dy / D, -dx / D, -dy / D] }; };
  const Cv = r => C.map(c => r.k.reduce((q, k, j) => q + c[k] * r.v[j], 0)), dot = (r, u) => r.k.reduce((q, k, j) => q + u[k] * r.v[j], 0);
  const add = (a, b) => { const r = row(a, b), u = Cv(r), w = dot(r, u) + tapeSigma(r.D) ** 2; C = C.map((c, i) => c.map((v, j) => v - u[i] * u[j] / w)); };
  const gain = (a, b) => { const r = row(a, b), u = Cv(r); return u.reduce((q, v, i) => q + v * g[i], 0) ** 2 / (dot(r, u) + tapeSigma(r.D) ** 2); };
  const sigma = () => { let v = 0; for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) v += g[a] * C[a][b] * g[b]; return Math.sqrt(Math.max(0, v)); };
  const inside = p => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i].y > p.y) !== (ring[j].y > p.y) && p.x < (ring[j].x - ring[i].x) * (p.y - ring[i].y) / (ring[j].y - ring[i].y) + ring[i].x) c = !c; return c; };
  const line = (a, b, more) => ({ a, b, key: pairKey(a, b, n), length: Math.hypot(xy[a].x - xy[b].x, xy[a].y - xy[b].y), measured: tapes[pairKey(a, b, n)] || null, ...more });
  const full = !!s.fullTape, steps = xy.map((_, i) => line(i, (i + 1) % n, { side: true })).filter(t => full || t.measured);
  const no = new Set(s.noTape || []); steps.forEach(t => { if (no.has(t.key) && !t.measured) t.skipped = true; else add(t.a, t.b); });
  for (const [k, d] of Object.entries(tapes)) { const q = DIAG.exec(k); if (q && d > 0 && +q[2] < n) { add(+q[1], +q[2]); steps.push(line(+q[1], +q[2])); } }
  const free = [], walls = obstacles(s.features, st, pl);
  if (!full) for (let i = 0; i < n; i++) if (!(tapes[i] > 0) && !no.has(String(i))) free.push([i, (i + 1) % n, true]);
  for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) {
    const key = pairKey(a, b, n); if (!key.startsWith('d') || tapes[key] > 0 || no.has(key)) continue;
    if ([.1, .3, .5, .7, .9].every(t => inside({ x: xy[a].x + (xy[b].x - xy[a].x) * t, y: xy[a].y + (xy[b].y - xy[a].y) * t })) && !blocked(xy[a], xy[b], walls)) free.push([a, b]);
  }
  const take = more => {
    let best = null; free.forEach((f, i) => { const v = gain(f[0], f[1]) * (f[2] ? SIDE_EASE : 1) / (1 + Math.hypot(xy[f[0]].x - xy[f[1]].x, xy[f[0]].y - xy[f[1]].y) / 90); if (!best || v > best.v) best = { v, i }; });
    if (!best) return false; const [f] = free.splice(best.i, 1); add(f[0], f[1]); steps.push(line(f[0], f[1], f[2] ? { side: true } : more)); return true;
  };
  // Enough lines to make the shape rigid where that is few, then more until the goal.
  const cross = () => steps.length - n, rigid = Math.min(n - 3, 8);
  const hope = Math.max(1, Ad.P.sigmaArea / Math.max(1e-9, Ad.linear || Ad.P.sigmaArea));      // how much too hopeful the formula is here
  if (!full) while (steps.length < 2 * n && 1.96 * hope * sigma() / A0 > FEW_GOAL && take()) ;
  else while (n > 3 && (cross() < rigid || (cross() < n && 1.96 * sigma() / A0 > PLAN_GOAL)) && take()) ;
  // Check lines: chosen so that a slip in any one length shows up. free share = how much of a slip the other lengths would reveal.
  for (let c = 0; full && c < 3 && n > 3; c++) {
    const all = steps.filter(t => !t.skipped).map(t => { const q = row(t.a, t.b), u = Cv(q), v = tapeSigma(q.D) ** 2; return { u, v, q: dot(q, u) }; });
    if (all.every(t => 1 - t.q / t.v > SHOWS)) break;
    let best = null;
    free.forEach((f, i) => { const q = row(...f), w = dot(q, Cv(q)) + tapeSigma(q.D) ** 2, v = all.reduce((x, t) => x + Math.min(SHOWS * 2, 1 - (t.q - dot(q, t.u) ** 2 / w) / t.v), 0); if (!best || v > best.v) best = { v, i }; });
    if (!best) break;
    const [f] = free.splice(best.i, 1); add(...f); steps.push(line(...f, { check: true }));
  }
  const left = steps.filter(t => !t.measured && !t.skipped);
  return { steps, left, full, walls: walls.length, skipped: no.size, done: steps.filter(t => t.measured).length, after: 1.96 * sigma(), small: 1.96 * Ad.P.sigmaArea / A0 <= FEW_GOAL, now: 1.96 * Ad.P.sigmaArea, area: A0 };
}

// New corner halfway along side i (i → i+1); the user then drags it into place.
export function insertStation(s, i) {
  const n = s.stations.length, a = s.stations[i], b = s.stations[(i + 1) % n];
  const Ad = adjustSurvey(s), ca = Ad.corrected[i], cb = Ad.corrected[(i + 1) % n];
  const mid = (p, q) => ({ lat: (p.lat + q.lat) / 2, lon: (p.lon + q.lon) / 2 });
  const base = a.id.replace(/\d+$/, ''); let k = 1;
  while (s.stations.some(x => x.id === base + k)) k++;
  const onCurve = !!(a.curve || b.curve);
  s.stations.splice(i + 1, 0, { ...(onCurve ? { curve: true } : {}), id: base + k, ...mid(a, b), acc: Math.max(a.acc, b.acc), n: 0, added: true, manual: mid(ca, cb) });
  rekeyAll(s, n + 1, j => j === i ? null : j > i ? j + 1 : j, j => j > i ? j + 1 : j);
  return i + 1;
}
export function deleteStation(s, i) {
  const n = s.stations.length;
  if (n <= 3) throw new Error('At least 3 corners are needed.');
  s.stations.splice(i, 1);
  rekeyAll(s, n - 1, j => j === i || j === (i - 1 + n) % n ? null : j > i ? j - 1 : j, j => j === i ? null : j > i ? j - 1 : j);
}

// Turns the straight side i into a curve with `count` pegs spread along it. Its tape length stays, as the straight line between the ends.
export function curveSide(s, i, count = 3) {
  const d = s.tapes?.[i], a = s.stations[i], b = s.stations[(i + 1) % s.stations.length];
  const Ad = adjustSurvey(s), A = Ad.corrected[i], B = Ad.corrected[(i + 1) % s.stations.length], n = s.stations.length + count;
  const mix = (p, q, t) => ({ lat: p.lat + (q.lat - p.lat) * t, lon: p.lon + (q.lon - p.lon) * t });
  const base = a.id.replace(/\d+$/, ''); let k = 1; const pegs = [];
  for (let j = 1; j <= count; j++) { while (s.stations.some(x => x.id === base + k)) k++; pegs.push({ id: base + k++, curve: true, ...mix(a, b, j / (count + 1)), acc: Math.max(a.acc, b.acc), n: 0, added: true, manual: mix(A, B, j / (count + 1)) }); }
  s.stations.splice(i + 1, 0, ...pegs);
  const mv = j => j > i ? j + count : j;
  rekeyAll(s, n, j => j === i ? null : mv(j), mv);
  if (d > 0) s.tapes[pairKey(i, (i + count + 1) % n, n)] = d;
}
