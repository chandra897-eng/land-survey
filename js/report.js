// Survey report: A4 boundary plan (SVG, drawn to scale on the UTM grid) + coordinate & line schedules.
import { offsetLatLon, AREA_UNITS, FT, fmtBearing, fmtAngle, fmtLatLonDMS, fmtNum, toUTM, quickDist, ACC_TO_SIGMA, SIGMA_TO_R95, dms, outline } from './geo.js';
import { letter, describe, isInside } from './features.js';
import { LINE_W, drawSymbol, iconSVG, lineSVG, areaSVG, groundSVG, lookOf, treeKey, highOf } from './symbols.js';
import { nextTo, nextName, nextNo, sideLine, fourSides, sideWords } from './beside.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SCALES = [100, 200, 250, 500, 1000, 1250, 1500, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];

// All report dates and times are Indian Standard Time (UTC+05:30), whatever the phone's time zone.
const IST = 'Asia/Kolkata';
export function fmtTime(t) {
  return new Date(t).toLocaleTimeString('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
}
// Field time span of the survey: first to last GNSS reading (falls back to when the survey was created).
export function surveySpan(survey) {
  const ts = [];
  (survey.stations || []).forEach(st => (st.samples || []).forEach(x => x[3] && ts.push(x[3])));
  (survey.closure?.samples || []).forEach(x => x[3] && ts.push(x[3]));
  (survey.track || []).forEach(x => x[3] && ts.push(x[3]));
  if (!ts.length) return { start: survey.created, end: survey.created };
  return { start: Math.min(...ts), end: Math.max(...ts) };
}
export function fmtSpanIST(survey) {
  const { start, end } = surveySpan(survey);
  const a = fmtTime(start), b = fmtTime(end);
  return fmtDate(start) !== fmtDate(end) ? `${fmtDateTime(start)} – ${fmtDateTime(end)}` : `${a === b ? a : `${a} – ${b}`} IST`;
}
export function fmtDate(t) {
  return new Date(t).toLocaleDateString('en-GB', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' });
}
export function fmtDateTime(t) {
  return new Date(t).toLocaleString('en-GB', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) + ' IST';
}
export function drawingNo(s) { return `LS-${s.id}`; }

export function areaIn(m2, unit) { return m2 / AREA_UNITS[unit].m2; }
export function fmtArea(m2, unit) {
  const v = areaIn(m2, unit);
  const dp = unit === 'sqm' || unit === 'sqft' || unit === 'sqyd' ? 1 : unit === 'ha' || unit === 'acre' ? 4 : 2;
  return `${fmtNum(v, dp)} ${AREA_UNITS[unit].short}`;
}
// Feet and inches (to 0.1 in), e.g. 103 ft 5.3 in
export function toFtIn(m) {
  const t = Math.round(m / FT * 120);           // tenths of an inch
  return { ft: Math.floor(t / 120), inch: (t % 120) / 10 };
}
export function fmtTape(m, unit = 'ft') {
  if (unit === 'm') return `${fmtNum(m, 2)} m`;
  const v = toFtIn(Math.abs(m)); return `${v.ft.toLocaleString('en-IN')} ft ${v.inch} in`;
}
// Height of a raised edge, also when it changes along the line: 3 ft to 2 ft to 0 ft
export const shortTape = m => m < .003 ? '0 ft' : fmtTape(m).replace(/ 0(\.0)? in$/, '').replace(/^0 ft (?=.)/, '');
export const highText = q => q.same ? shortTape(q.max) : (q.h.length < 5 ? q.h : [q.h[0], q.h[q.h.length >> 1], q.h.at(-1)]).map(shortTape).join(' to ');
export function fmtDist(m, unit) { return unit === 'ft' ? `${fmtNum(m / FT, 2)} ft` : `${fmtNum(m, 2)} m`; }

function niceStep(range, target = 5) {
  const opts = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  return opts.find(v => range / v <= target) || 5000;
}

// ---------- Plan sheet ----------
function planSVG(survey, P, terrain, cfg, Ad, detail, band = 0) {         // detail = positions to enlarge (second sheet); band = height kept free under the drawing for the legend
  const work = cfg.copy === 'working', both = work && Ad?.corrected_;   // the official copy shows the final boundary only
  const W = 172, H = 240;                                 // mm; fits A4 inside iPhone print margins at true scale
  const frame = { x: 0.5, y: 0.5, w: W - 1, h: H - 1 };
  const header = { y: 0.5, h: 13 };
  const draw = { x: 9, y: 22, w: W - 18, h: 139 - band };        // drawing area (with room for grid labels)
  const strip = { y: 168, h: 15 };
  const tb = { y: 183, h: H - 183.5 };

  const ext0 = detail || P.ringUtm, E = ext0.map(u => u.E), N = ext0.map(u => u.N), way = detail?.way, id = way ? 'W' : detail ? 'D' : '';
  const minE = Math.min(...E), maxE = Math.max(...E), minN = Math.min(...N), maxN = Math.max(...N);
  const cE = (minE + maxE) / 2, cN = (minN + maxN) / 2;
  const ext = Math.max(maxE - minE, (maxN - minN) * draw.w / draw.h, 1);
  const extN = Math.max(maxN - minN, (maxE - minE) * draw.h / draw.w, 1);
  const denom = SCALES.find(s => ext * 1000 / s <= draw.w * 0.72 && extN * 1000 / s <= draw.h * 0.72) || SCALES[SCALES.length - 1];
  const k = 1000 / denom; // mm per metre
  const X = e => draw.x + draw.w / 2 + (e - cE) * k;
  const Y = n => draw.y + draw.h / 2 - (n - cN) * k;
  const wE = draw.w / k, wN = draw.h / k;
  const e0 = cE - wE / 2, e1 = cE + wE / 2, n0 = cN - wN / 2, n1 = cN + wN / 2;

  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="plan-svg" font-family="Helvetica, Arial, sans-serif">`;
  s += `<defs><clipPath id="clipDraw${id}"><rect x="${draw.x}" y="${draw.y}" width="${draw.w}" height="${draw.h}"/></clipPath>
    <pattern id="hatch${id}" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.4" stroke="#1f4e79" stroke-width="0.12" opacity="0.35"/></pattern></defs>`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`;
  s += `<rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" fill="none" stroke="#000" stroke-width="0.7"/>`;
  // Header
  s += `<line x1="0.5" y1="${header.h}" x2="${W - 0.5}" y2="${header.h}" stroke="#000" stroke-width="0.35"/>`;
  s += `<text x="4" y="6.2" font-size="4.6" font-weight="700" letter-spacing="0.3">${way ? 'LAND AND ACCESS PLAN' : detail ? 'SITE DETAIL PLAN' : 'BOUNDARY SURVEY PLAN'}</text>`;
  s += `<text x="4" y="10.6" font-size="2.5" fill="#333">${way ? 'The way to the land, and the water beside it' : detail ? 'Enlarged view of the objects on the plot' : `Prepared from ${methodText(survey)}`} · ${esc(survey.project.name || 'Untitled parcel')}</text>`;
  s += `<text x="${W - 4}" y="6.2" font-size="3" text-anchor="end" font-weight="700">${drawingNo(survey)}${detail ? ` / ${detail.no || 2}` : ''}</text>`;
  s += `<text x="${W - 4}" y="10.6" font-size="2.3" text-anchor="end" fill="#333">Scale 1:${denom.toLocaleString()} on A4${detail ? ` · object ${detail.nos.length > 1 ? 'numbers as in the' : 'number as in the'} schedule` : ''}</text>`;

  // Grid
  const gStep = niceStep(Math.max(wE, wN), 6);
  s += `<g clip-path="url(#clipDraw${id})">`;
  for (let e = Math.ceil(e0 / gStep) * gStep; e <= e1; e += gStep) s += `<line x1="${X(e)}" y1="${draw.y}" x2="${X(e)}" y2="${draw.y + draw.h}" stroke="#9fb3c8" stroke-width="0.12" stroke-dasharray="0.8 0.8"/>`;
  for (let n = Math.ceil(n0 / gStep) * gStep; n <= n1; n += gStep) s += `<line x1="${draw.x}" y1="${Y(n)}" x2="${draw.x + draw.w}" y2="${Y(n)}" stroke="#9fb3c8" stroke-width="0.12" stroke-dasharray="0.8 0.8"/>`;

  if (survey.ground === 'grass') s += groundSVG(P.ringUtm.map(u => [X(u.E), Y(u.N)]));
  // Contours
  if (terrain?.contours) {
    const ci = terrain.contours.interval, idx = ci * 5;
    terrain.contours.levels.forEach(lv => {
      const major = Math.abs(lv.level / idx - Math.round(lv.level / idx)) < 1e-6;
      lv.lines.forEach((line, li) => {
        const pts = line.map(([gi, gj]) => { const ll = terrain.grid.toLatLon(gi, gj), u = toUTM(ll.lat, ll.lon, P.zone); return [X(u.E), Y(u.N)]; });
        s += `<polyline points="${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')}" fill="none" stroke="#a0642b" stroke-width="${major ? 0.32 : 0.14}" opacity="${major ? 0.85 : 0.6}"/>`;
        if ((major || terrain.contours.levels.length < 8) && pts.length > 12 && li % 2 === 0) {
          const m = Math.floor(pts.length / 2), a = pts[m - 2], b = pts[m + 2];
          let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
          s += `<text x="${pts[m][0]}" y="${pts[m][1]}" font-size="1.7" fill="#8a4f1c" text-anchor="middle" dominant-baseline="middle" transform="rotate(${ang.toFixed(1)} ${pts[m][0]} ${pts[m][1]})" stroke="#fff" stroke-width="0.6" paint-order="stroke">${fmtNum(lv.level, ci < 1 ? 2 : 0)}</text>`;
        }
      });
    });
  }

  // Parcel
  const pp = P.ringUtm.map(u => [X(u.E), Y(u.N)]), ps = P.utm.map(u => [X(u.E), Y(u.N)]);      // boundary as drawn; corners and curve points
  if (both) {
    const rp = outline(Ad.raw).map(st => { const u = toUTM(st.lat, st.lon, P.zone); return [X(u.E), Y(u.N)]; });
    s += `<polygon points="${rp.map(p => p.join(',')).join(' ')}" fill="none" stroke="#6b7785" stroke-width="0.3" stroke-dasharray="1.2 0.8"/>`;
  }
  s += `<polygon points="${pp.map(p => p.join(',')).join(' ')}" fill="${survey.ground === 'grass' ? 'none' : `url(#hatch${id})`}" stroke="#c00000" stroke-width="0.55" stroke-linejoin="round"/>`;
  // Centre of area (not the mean of the corners, which drifts towards closely spaced ones)
  let cA = 0, cx = 0, cy = 0;
  pp.forEach((p, i) => { const q = pp[(i + 1) % pp.length], w = p[0] * q[1] - q[0] * p[1]; cA += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w; });
  cx /= 3 * cA; cy /= 3 * cA;

  // Objects inside the parcel: areas, lines, buildings, trees, then their names
  const objs = describe(survey), xy = p => { const u = toUTM(p.lat, p.lon, P.zone); return [X(u.E), Y(u.N)]; };
  const boxes = [], names = [], marks = [], order = { poly: 0, line: 1, rect: 2, round: 3 };
  [...objs].sort((a, b) => order[a.t.geom] - order[b.t.geom] || (TOP[a.f.type] || 0) - (TOP[b.f.type] || 0)).forEach(o => {
    const no = objs.indexOf(o) + 1, f = o.f;
    if (o.pts) {
      const q = o.pts.map(xy), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
      if (o.t.geom === 'poly') s += areaSVG(f.type, q); else s += o.wide ? lineSVG(f.type, q, Math.max(.45, o.wide * k / LINE_W[f.type]), f.type === 'bund' ? highOf(f) : f.flow ?? 1) : lineSVG(f.type, q);
      if (o.heights && !o.heights.same) {                       // the height at each point where it changes
        const run = [0]; q.forEach((p, i) => { if (i) run.push(run[i - 1] + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1])); }); const L = run.at(-1), H = o.heights, few = H.h.length > 5 ? [0, H.h.length >> 1, H.h.length - 1] : H.h.map((_, i) => i);
        few.forEach(n => { let i = 1; while (i < q.length - 1 && run[i] < H.at[n] * L) i++; const a = q[i - 1], b = q[i], u = (H.at[n] * L - run[i - 1]) / ((run[i] - run[i - 1]) || 1), D = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = shortTape(H.h[n]), hw = t.length * .55, on = side => [a[0] + (b[0] - a[0]) * u + (b[1] - a[1]) / D * side * 3.4, a[1] + (b[1] - a[1]) * u - (b[0] - a[0]) / D * side * 3.4], busy = p => marks.some(m => Math.abs(m[0] - p[0]) < m[2] + hw + .5 && Math.abs(m[1] - p[1]) < 3.6), hi = highOf(f) >= 0 ? 1 : -1, [x, y] = busy(on(hi)) && !busy(on(-hi)) ? on(-hi) : on(hi); marks.push([x, y, hw]);
          s += `<text x="${x.toFixed(2)}" y="${(y + .7).toFixed(2)}" font-size="2" font-weight="700" fill="#6b4218" stroke="#fff" stroke-width=".5" paint-order="stroke" text-anchor="middle">${t}</text>`; boxes.push([x - hw, y - 1.2, x + hw, y + 1.2]); });
      }
      const mid = o.t.geom === 'poly' ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : (() => { const i = Math.floor((q.length - 1) / 2); return [(q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2]; })();
      const own = o.t.geom === 'poly' ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null;
      if (o.t.geom === 'line') {                              // a road may run off the sheet: name it on the part that is drawn
        const inBox = ([x, y]) => x > draw.x + 6 && x < draw.x + draw.w - 6 && y > draw.y + 4 && y < draw.y + draw.h - 4, see = [];
        for (let i = 0; i + 1 < q.length; i++) for (let j = 0; j <= 20; j++) see.push([q[i][0] + (q[i + 1][0] - q[i][0]) * j / 20, q[i][1] + (q[i + 1][1] - q[i][1]) * j / 20]);
        const ok = see.filter(inBox); if (!inBox(mid) && ok.length) [mid[0], mid[1]] = ok[ok.length >> 1];
      }
      const r0 = o.wide ? Math.max(1.6, Math.max(.45, o.wide * k / LINE_W[f.type]) * LINE_W[f.type] / 2 + .8) : 1.6, some = own ? null : (() => { const run = [0]; q.forEach((p, i) => { if (i) run.push(run[i - 1] + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1])); }); const L = run.at(-1); return [.5, .35, .65, .2, .8, .1, .9].map(t => { const i = Math.max(1, run.findIndex(v => v >= t * L)), u = (t * L - run[i - 1]) / ((run[i] - run[i - 1]) || 1); return [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * u, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * u]; }); })();
      names.push({ no, o, x: mid[0], y: mid[1], hw: r0, hh: r0, own, some });
      if (own) boxes.push(own);
      else for (let i = 0; i + 1 < q.length; i++) { const L = Math.max(1, Math.ceil(Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]) / 2)); for (let j = 0; j <= L; j++) { const x = q[i][0] + (q[i + 1][0] - q[i][0]) * j / L, y = q[i][1] + (q[i + 1][1] - q[i][1]) * j / L; boxes.push([x - .8, y - .8, x + .8, y + .8]); } }
      return;
    }
    const c = xy(o.c), big = Math.max(o.w, o.l) * k, g = Math.max(1, 3.4 / big);        // very small things are enlarged so they can be seen
    let rot = 0, hw = big * g / 2, hh = hw;
    if (o.ring) {
      const r = o.ring.map(xy), a = (f.rot ?? 180) * Math.PI / 180, q = xy(offsetLatLon(o.c.lat, o.c.lon, Math.sin(a) * 10, Math.cos(a) * 10)); rot = Math.atan2(c[0] - q[0], q[1] - c[1]) * 180 / Math.PI;      // the way its front faces
      hw = Math.max(...r.map(p => Math.abs(p[0] - c[0]))) * g; hh = Math.max(...r.map(p => Math.abs(p[1] - c[1]))) * g;
    }
    s += `<g transform="translate(${c[0].toFixed(3)} ${c[1].toFixed(3)}) rotate(${rot.toFixed(2)}) scale(${(k * g).toFixed(5)})">${drawSymbol(lookOf(f), o.w, o.l, f.shape)}</g>`;
    boxes.push([c[0] - hw, c[1] - hh, c[0] + hw, c[1] + hh]);
    names.push({ no, o, x: c[0], y: c[1], hw, hh });
  });
  // Small letters a, b, c … at the corners of each building, and the length of its walls
  let abc = ''; const solidBoxes = [...boxes];
  objs.forEach(o => { if (!o.corners || o.corners.length > 26) return; const q = o.corners.map(xy), n = q.length, own = [Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))], mx = (own[0] + own[2]) / 2, my = (own[1] + own[3]) / 2, ccw = q.reduce((a, p, i) => { const r = q[(i + 1) % n]; return a + p[0] * r[1] - r[0] * p[1]; }, 0) > 0 ? 1 : -1;
    const sheetHas = ([x, y]) => x > draw.x + 1.5 && x < draw.x + draw.w - 1.5 && y > draw.y + 1.5 && y < draw.y + draw.h - 1.5, free = b => !solidBoxes.some(z => (Math.abs(z[0] - own[0]) > .01 || Math.abs(z[1] - own[1]) > .01) && b[0] < z[2] && b[2] > z[0] && b[1] < z[3] && b[3] > z[1]) && !boxes.slice(solidBoxes.length).some(z => b[0] < z[2] && b[2] > z[0] && b[1] < z[3] && b[3] > z[1]);
    if (Math.max(own[2] - own[0], own[3] - own[1]) < 7) return;
    const out = (i, j) => { const a = q[i], b = q[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / L * ccw, -(b[0] - a[0]) / L * ccw, L]; };
    q.forEach((p, i) => { const a = out((i + n - 1) % n, i), b = out(i, (i + 1) % n), x = a[0] + b[0], y = a[1] + b[1], L = Math.hypot(x, y), [ux, uy] = L > .2 ? [x / L, y / L] : [b[0], b[1]], at = [p[0] + ux * 1.35, p[1] + uy * 1.35], box = [at[0] - .75, at[1] - .75, at[0] + .75, at[1] + .75]; if (!sheetHas(at)) return; boxes.push(box); abc += `<text x="${at[0].toFixed(2)}" y="${at[1].toFixed(2)}" font-size="1.7" font-weight="700">${letter(i)}</text>`; });
    o.sides.forEach((sd, i) => { if (sd.diagonal) return; const j = (i + 1) % n, [nx, ny, L] = out(i, j), txt = fmtDist(sd.len, cfg.distUnit), w = txt.length * .74; if (L < w + 2.4) return; const mid = !i && o.t.geom === 'rect' && L > w * 2 + 6 ? .27 : .5, x = q[i][0] + (q[j][0] - q[i][0]) * mid + nx * 1.3, y = q[i][1] + (q[j][1] - q[i][1]) * mid + ny * 1.3; let g = Math.atan2(q[j][1] - q[i][1], q[j][0] - q[i][0]) * 180 / Math.PI; if (g > 90) g -= 180; if (g < -90) g += 180;
      const c = Math.abs(Math.cos(g / 57.2958)), s1 = Math.abs(Math.sin(g / 57.2958)), hw = (w * c + 1.3 * s1) / 2, hh = (w * s1 + 1.3 * c) / 2, bits = [-.4, -.2, 0, .2, .4].map(t => [x + (q[j][0] - q[i][0]) / L * w * t - .8, y + (q[j][1] - q[i][1]) / L * w * t - .8, x + (q[j][0] - q[i][0]) / L * w * t + .8, y + (q[j][1] - q[i][1]) / L * w * t + .8]); if (!sheetHas([x - hw, y - hh]) || !sheetHas([x + hw, y + hh]) || !bits.every(free)) return;
      boxes.push(...bits); abc += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="1.35" transform="rotate(${g.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})">${txt}</text>`; }); });
  // Measured distances from the corners to the boundary, as dimension lines
  let dims = '', dimTxt = ''; const reach = [];
  objs.flatMap(o => o.lines || []).forEach(g => { const a = xy(g.from), b0 = xy(g.to), b = [...b0], cut = [[0, draw.x + 1.2, draw.x + draw.w - 1.2], [1, draw.y + 1.2, draw.y + draw.h - 1.2]].reduce((t, [i, lo, hi]) => b0[i] < lo ? Math.min(t, (lo - a[i]) / (b0[i] - a[i])) : b0[i] > hi ? Math.min(t, (hi - a[i]) / (b0[i] - a[i])) : t, 1); if (cut <= 0) return; if (cut < 1) { b[0] = a[0] + (b0[0] - a[0]) * cut; b[1] = a[1] + (b0[1] - a[1]) * cut; } const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1.5) return; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, inn = ([x, y]) => x > draw.x + 1 && x < draw.x + draw.w - 1 && y > draw.y + 1 && y < draw.y + draw.h - 1; if (!inn(a) || !inn(b)) return;
    const tip = ([x, y], d) => `M${(x - ux * d - uy * .45).toFixed(2)} ${(y - uy * d + ux * .45).toFixed(2)}L${x.toFixed(2)} ${y.toFixed(2)}L${(x - ux * d + uy * .45).toFixed(2)} ${(y - uy * d - ux * .45).toFixed(2)}`, h = Math.min(1.3, L / 3);
    dims += `<path d="M${a.map(v => v.toFixed(2)).join(' ')}L${b.map(v => v.toFixed(2)).join(' ')}${tip(b, h)}${tip(a, -h)}"/>`; for (let d = 0; d <= L; d += .8) { const p = [a[0] + ux * d, a[1] + uy * d]; reach.push([...p, .9]); }
    const txt = fmtDist(g.d, cfg.distUnit) + (cut < 1 ? ` to ${g.side}` : ''), w = txt.length * .74; let t = Math.atan2(uy, ux) * 180 / Math.PI; if (t > 90) t -= 180; if (t < -90) t += 180; let best = null;
    if (L > w + 1.5) for (const v of [.5, .35, .65]) for (const sd of [1, -1]) { const x = a[0] + ux * L * v - uy * 1.05 * sd, y = a[1] + uy * L * v + ux * 1.05 * sd, bits = [-.4, -.2, 0, .2, .4].map(q => [x + ux * w * q - .7, y + uy * w * q - .7, x + ux * w * q + .7, y + uy * w * q + .7]), n = bits.filter(z => boxes.some(q => z[0] < q[2] && z[2] > q[0] && z[1] < q[3] && z[3] > q[1])).length; if (!best || n < best.n) best = { n, x, y, bits }; }
    if (best && best.n < 2) { boxes.push(...best.bits); best.bits.forEach(z => reach.push([z[0] + .7, z[1] + .7, 1])); dimTxt += `<text x="${best.x.toFixed(2)}" y="${best.y.toFixed(2)}" font-size="1.35" font-weight="600" transform="rotate(${t.toFixed(2)} ${best.x.toFixed(2)} ${best.y.toFixed(2)})">${txt}</text>`; } });
  reach.forEach(([x, y]) => boxes.push([x - .3, y - .3, x + .3, y + .3]));
  if (dims) s += `<g fill="none" stroke="#7a1070" stroke-width="0.22">${dims}</g><g fill="#7a1070" text-anchor="middle" dominant-baseline="central" stroke="#fff" stroke-width="0.5" stroke-linejoin="round" paint-order="stroke">${dimTxt}</g>`;
  if (abc) s += `<g fill="#1f4e79" text-anchor="middle" dominant-baseline="central" stroke="#fff" stroke-width="0.5" stroke-linejoin="round" paint-order="stroke">${abc}</g>`;
  // The length of a side slides along it, or goes inside, when a gate or road is in its way.
  const inWay = objs.filter(o => o.t.geom === 'line').flatMap(o => { const q = o.pts.map(xy), r = o.wide ? o.wide * k / 2 + .4 : o.side ? Math.max(1.2, o.length * k * .45) : 1.2, out = []; q.slice(1).forEach((b, i) => { const a = q[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .8)); for (let j = 0; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, r]); }); return out; }).concat(reach);
  // Legend and scale bar stand in their usual corners, and move along the frame when the land, a path or a trench runs there.
  // Names of neighbours that were placed by hand come first, everything else keeps clear of them
  const nextRows = g => { const words = nextName(g.e).split(' '), rows = ['']; words.forEach(w => { if (rows.at(-1) && (rows.at(-1) + ' ' + w).length > 24) rows.push(w); else rows[rows.length - 1] = (rows.at(-1) + ' ' + w).trim(); }); if (g.e.no) rows.push(nextNo(g.e)); return { rows, w: Math.max(...rows.map(r => r.length)) * 2.3 * .57 + .6, h: rows.length * 2.3 * 1.2 + .4 }; }, byHand = new Map();
  nextTo(survey).forEach(g => { if (!g.at) return; const p = xy(g.at), { w, h } = nextRows(g); if (detail && !(p[0] > draw.x && p[0] < draw.x + draw.w && p[1] > draw.y && p[1] < draw.y + draw.h)) return;
    const put = (v, lo, hi) => Math.max(lo, Math.min(hi, v)); let x = put(p[0], draw.x + w / 2 + 1, draw.x + draw.w - w / 2 - 1), y = put(p[1], draw.y + h / 2 + 1, draw.y + draw.h - h / 2 - 1); if (x + w / 2 > draw.x + draw.w - 21 && y - h / 2 < draw.y + 31) x = draw.x + draw.w - 22 - w / 2;
    const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; boxes.push(box); byHand.set(g.a, { x, y, box }); });
  // The legend explains every line and picture that is on this sheet: [drawing at the left end of its row, words]
  const line = (col, w, x = '') => (a, y) => `<line x1="${a}" y1="${y}" x2="${a + 7}" y2="${y}" stroke="${col}" stroke-width="${w}" ${x}/>`, on = ([x, y]) => x > draw.x && x < draw.x + draw.w && y > draw.y && y < draw.y + draw.h, kinds = new Map();
  objs.forEach(o => { const q = o.pts ? o.pts.map(xy) : [xy(o.c)], seen = q.some(on) || q.slice(1).some((b, i) => { for (let t = .1; t < 1; t += .1) if (on([q[i][0] + (b[0] - q[i][0]) * t, q[i][1] + (b[1] - q[i][1]) * t])) return true; }); if (!seen) return; const pic = lookOf(o.f), id = o.f.look >= 0 ? pic + treeKey(o.f.name) : pic, was = kinds.get(id); if (was) was.n++; else kinds.set(id, { pic, n: 1, name: o.f.look >= 0 ? o.f.name : o.t.name }); });
  const key = [[line('#c00000', .55), both ? 'Corrected boundary' : 'Surveyed boundary'], [(a, y) => `<circle cx="${a + 3.5}" cy="${y}" r="0.9" fill="#fff" stroke="#c00000" stroke-width="0.35"/>`, work ? 'GNSS station (averaged)' : 'Boundary corner'],
    ...(both ? [[line('#6b7785', .3, 'stroke-dasharray="1.2 0.8"'), 'As measured (GPS only)']] : []),
    ...(work || terrain?.contours ? [[terrain?.contours ? line('#a0642b', .3) : () => '', terrain?.contours ? `Contour (${terrain.contours.interval} m, DEM)` : 'Contours not available']] : []),
    ...(survey.ground === 'grass' ? [[(a, y) => groundSVG([[a, y - 1.5], [a + 7, y - 1.5], [a + 7, y + 1.5], [a, y + 1.5]], .7), 'Grass']] : []),
    ...[...kinds.values()].map(({ pic, n, name }) => [(a, y) => `<g transform="translate(${(a + 3.5).toFixed(2)} ${y.toFixed(2)}) scale(.037)">${iconSVG(pic).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`, truncate(name, 24) + (n > 1 ? ` (${n})` : '')]),
    ...(kinds.size ? [[(a, y) => `<text x="${a + 3.5}" y="${(y + .62).toFixed(2)}" font-weight="600" text-anchor="middle">1, 2, 3</text>`, 'Number in object schedule']] : []),
    ...(dims ? [[(a, y) => `<path d="M${a} ${y}H${a + 7}M${a + 1.1} ${y - .45}L${a} ${y}L${a + 1.1} ${y + .45}M${a + 5.9} ${y - .45}L${a + 7} ${y}L${a + 5.9} ${y + .45}" fill="none" stroke="#7a1070" stroke-width="0.22"/>`, 'Taped distance to boundary']] : [])];
  const northBox = [draw.x + draw.w - 21, draw.y, draw.x + draw.w, draw.y + 31];
  const busy = [...inWay.map(p => [...p, 1]), ...pp.flatMap((b, i) => { const a = pp.at(i - 1), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); return Array.from({ length: n }, (_, j) => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, 6.5, 2]); })];
  const freeSpot = (w, h, x0, y0, shut) => {
    const L = draw.x + 2, R = draw.x + draw.w - w - 2, T = draw.y + 2, B = draw.y + draw.h - h - 2, at = [[x0, y0]];
    for (let t = 0; t <= 1.001; t += .05) at.push([L + (R - L) * t, B], [L + (R - L) * t, T], [L, T + (B - T) * t], [R, T + (B - T) * t]);
    for (let u = 0; u <= 1.001; u += .1) for (let t = .05; t < 1; t += .05) at.push([L + (R - L) * u, T + (B - T) * t, 200]);
    let best = null;
    at.forEach(([x, y, far = 0]) => { const q = [x, y, x + w, y + h], cut = z => z[0] < q[2] && z[2] > q[0] && z[1] < q[3] && z[3] > q[1]; if (shut.some(cut)) return;
      const n = busy.reduce((t, [a, b, r, c]) => t + (a + r > q[0] && a - r < q[2] && b + r > q[1] && b - r < q[3] ? c : 0), 0) + boxes.filter(cut).length * 20, cost = n * 1000 + far + Math.hypot(x - x0, y - y0); if (!best || cost < best.cost) best = { x, y, cost }; });
    return best || { x: x0, y: y0, cost: 1e9 };
  };
  // One column where it fits, else two or three, else lower rows
  let leg = null; for (const [cols, rh] of [[1, 4.2], [2, 4.2], [3, 4.2], [2, 3.7], [3, 3.7]]) { if (cols > 1 && key.length < cols * 3) continue; const rows = Math.ceil(key.length / cols), cw = cols === 1 ? 42 : 39, w = cols * cw + 2, h = 4.6 + rows * rh + 3.4; if (h > draw.h - 6 || w > draw.w - 4) continue; const at = freeSpot(w, h, draw.x + draw.w - w - 2, draw.y + draw.h - 2 - h, [northBox]); if (!leg || at.cost < leg.at.cost - 300) leg = { cols, rows, rh, cw, w, h, at }; if (at.cost < 1000) break; }
  // No free place on the drawing: the legend gets a strip of its own below it
  if (detail && !way && leg.at.cost >= 1000) { key.length = 0; leg = { cols: 1, rows: 0, rh: 0, cw: 0, w: 37, h: 6, at: freeSpot(37, 6, draw.x + draw.w - 39, draw.y + draw.h - 8, [northBox]) }; }      // the enlarged sheet keeps its size: the same pictures are explained on sheet 1
  else if (band || leg.at.cost >= 1000) { const cw = (draw.w - 2) / 4, rows = Math.ceil(key.length / 4), h = 8 + rows * 4.2; if (h + 5.5 > band + .01) return planSVG(survey, P, terrain, cfg, Ad, detail, h + 5.5); leg = { cols: 4, rows, rh: 4.2, cw, w: draw.w, h, at: { x: draw.x, y: draw.y + draw.h + 5 } }; }
  const legAt = leg.at, legBox = [legAt.x - 1, legAt.y - 1, legAt.x + leg.w + 1, legAt.y + leg.h + 1];
  let barM, barW, barAt = null; for (const part of [.3, .2, .12]) { const m = niceStep(wE * part, 1.5), w = m * k + 14, at = freeSpot(w, 12, draw.x + 3, draw.y + draw.h - 14, [northBox, legBox]); if (!barAt || at.cost < barAt.cost - 300) { barM = m; barW = w; barAt = at; } if (at.cost < 1000) break; }
  const barBox = [barAt.x, barAt.y, barAt.x + barW, barAt.y + 12];
  const letters = ps.map(p => { const dl = Math.hypot(p[0] - cx, p[1] - cy) || 1; return [p[0] + (p[0] - cx) / dl * 3.6, p[1] + (p[1] - cy) / dl * 3.6, 1]; });
  const spot = (a, b, L, nx, ny) => {
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, half = L < 14 ? 3.6 : 6, best = { n: Infinity };
    for (const [side, e] of [[1, 0], [-1, 0], [-1, 2.5], [-1, 4.5]]) for (const t of [.5, .4, .6, .3, .7, .2, .8]) {
      if (t !== .5 && (t * L < half + 1 || (1 - t) * L < half + 1)) continue;
      const x = a[0] + ux * t * L, y = a[1] + uy * t * L, o = (L < 14 ? 1.6 : 2.95) + e, h = L < 14 ? 1 : 2.4;
      const n = inWay.concat(letters).filter(p => Math.abs((p[0] - x) * ux + (p[1] - y) * uy) < half + p[2] && Math.abs((p[0] - x) * nx * side + (p[1] - y) * ny * side - o) < h + p[2]).length;
      if (n < best.n) Object.assign(best, { n, x: x + nx * side * e, y: y + ny * side * e, side });
    }
    return best;
  };
  // Numbers go where they cover nothing
  const fixed = [], pad = (x, y, q) => fixed.push([x - q, y - q, x + q, y + q]);
  ps.forEach(p => { const dl = Math.hypot(p[0] - cx, p[1] - cy) || 1; pad(p[0], p[1], 1); pad(p[0] + (p[0] - cx) / dl * 3.6, p[1] + (p[1] - cy) / dl * 3.6, 1.6); });
  pp.forEach((p, i) => {
    const q = pp[(i + 1) % pp.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
    for (let d = 0; d <= L; d += 1.2) pad(p[0] + ux * d, p[1] + uy * d, .5);
    const out = (p[0] + q[0]) / 2 - uy - cx, oy = (p[1] + q[1]) / 2 + ux - cy, sg = out ** 2 + oy ** 2 < ((p[0] + q[0]) / 2 - cx) ** 2 + ((p[1] + q[1]) / 2 - cy) ** 2 ? -1 : 1;
    if (L >= 7) for (let d = -Math.min(8, L / 2); d <= Math.min(8, L / 2); d += 1.2) for (const o of L < 14 ? [1.6] : [1.6, 4.3]) { const m = spot(p, q, L, -uy * sg, ux * sg); pad(m.x + ux * d - uy * sg * m.side * o, m.y + uy * d + ux * sg * m.side * o, 1); }
  });
  const curveAt = c => {
    const q = P.ringUtm.filter(u => c.sides.includes(u.side)).map(u => [X(u.E), Y(u.N)]); if (c.arc * k < 7) return null;
    // where the bend has most room, away from the letters
    let best = null; q.forEach((p, i) => { if (i < 2 || i > q.length - 3) return; const gap = Math.min(...ps.map(s => Math.hypot(s[0] - p[0], s[1] - p[1]))) - Math.abs(i / q.length - .5) * 3; if (!best || gap > best.gap) best = { gap, i }; });
    if (!best) return null; const p = q[best.i], u = q[best.i - 1], v = q[best.i + 1]; let ang = Math.atan2(v[1] - u[1], v[0] - u[0]) * 180 / Math.PI, l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nx = -(v[1] - u[1]) / l, ny = (v[0] - u[0]) / l;
    if ((p[0] + nx - cx) ** 2 + (p[1] + ny - cy) ** 2 < (p[0] - cx) ** 2 + (p[1] - cy) ** 2) { nx = -nx; ny = -ny; }
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    return { x: p[0] + nx * 6.2, y: p[1] + ny * 6.2, ang, txt: `Curve ${c.name}: ${fmtDist(c.arc, cfg.distUnit)}` };
  };
  P.curves.map(curveAt).filter(Boolean).forEach(({ x, y, ang, txt }) => { const h = txt.length * .53, c = Math.cos(ang / 57.2958), n = Math.sin(ang / 57.2958); for (let d = -h; d <= h; d += 1.2) pad(x + c * d, y + n * d, 1); });
  // Neighbours: written outside the side they belong to
  const over = (b, q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1], furn = [northBox, legBox, barBox];
  let nextTxt = '';
  nextTo(survey).forEach(g => {
    const q = sideLine(g.sides, survey.stations).map(xy), seen = q.some(p => p[0] > draw.x && p[0] < draw.x + draw.w && p[1] > draw.y && p[1] < draw.y + draw.h); const hand = byHand.get(g.a); if (detail && !way && !seen && !hand) return;
    const fs = 2.3, { rows, w, h } = nextRows(g), run = [0]; q.forEach((p, i) => { if (i) run.push(run[i - 1] + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1])); });
    const L = run.at(-1); let best = hand || null;
    if (!hand) for (const d of [7, 9, 11, 14, 18, 23, 5, 3]) for (const t of [.5, .4, .6, .3, .7, .2, .8, .1, .9]) {
      const i = Math.max(1, run.findIndex(v => v >= t * L)), a = q[i - 1], b = q[i], l = run[i] - run[i - 1] || 1, u = (t * L - run[i - 1]) / l, s1 = cA > 0 ? 1 : -1, nx = (b[1] - a[1]) / l * s1, ny = -(b[0] - a[0]) / l * s1, o = d + Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2;
      const x0 = a[0] + (b[0] - a[0]) * u + nx * o, y0 = a[1] + (b[1] - a[1]) * u + ny * o, x = Math.max(draw.x + w / 2 + 1, Math.min(draw.x + draw.w - w / 2 - 1, x0)), y = Math.max(draw.y + h / 2 + 1, Math.min(draw.y + draw.h - h / 2 - 1, y0)), box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      const bad = boxes.concat(fixed, furn, inWay.map(p => [p[0] - p[2], p[1] - p[2], p[0] + p[2], p[1] + p[2]])).filter(z => over(box, z)).length * 10 + furn.filter(z => over(box, z)).length * 80 + Math.abs(d - 7) + Math.abs(t - .5) * 6 + Math.hypot(x - x0, y - y0) * 3;
      if (!best || bad < best.bad) best = { bad, x, y, box };
    }
    if (!hand) boxes.push(best.box); nextTxt += rows.map((r, i) => `<text x="${best.x.toFixed(2)}" y="${(best.y - h / 2 + fs * (.75 + i * 1.2)).toFixed(2)}" font-size="${i === rows.length - 1 && g.e.no ? 2 : fs}">${esc(r)}</text>`).join('');
  });
  if (nextTxt) s += `<g fill="#0b5c3b" font-weight="700" text-anchor="middle" dominant-baseline="central" stroke="#fff" stroke-width="0.6" stroke-linejoin="round" paint-order="stroke">${nextTxt}</g>`;
  const hits = (b, own) => b[0] < draw.x + 1 || b[2] > draw.x + draw.w - 1 || b[1] < draw.y + 1 || b[3] > draw.y + draw.h - 1 || furn.some(q => over(b, q)) || boxes.concat(fixed).some(q => q !== own && b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  let lettered = '';
  names.forEach(n => {
    const put = (txt, fs) => {
      const w = txt.length * fs * .56 + .4, h = fs * 1.05;
      for (const [x, y] of [...(n.own && w < (n.own[2] - n.own[0]) * .7 ? [[n.x, n.y]] : []), ...(n.some ? [0, 2, 4] : n.o.corners ? [0, 1.8, 3] : [0]).flatMap(g => [[n.x, n.y], ...(n.some || [])].flatMap(([a, c]) => [[a, c + n.hh + h * .62 + g], [a, c - n.hh - h * .62 - g], [a + n.hw + w / 2 + .5 + g, c], [a - n.hw - w / 2 - .5 - g, c]]))]) {
        const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        if (hits(b, x === n.x && y === n.y ? n.own : null)) continue;
        boxes.push(b); lettered += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${fs}" font-weight="600">${esc(txt)}</text>`; return true;
      }
      return false;
    };
    if (!put(String(n.no), 1.8))      // the legend says what a picture is, the schedule what belongs to its number
      lettered += `<text x="${n.x.toFixed(2)}" y="${n.y.toFixed(2)}" font-size="1.8" font-weight="700">${n.no}</text>`;
  });
  if (lettered) s += `<g fill="#111" text-anchor="middle" dominant-baseline="central" stroke="#fff" stroke-width="0.55" stroke-linejoin="round" paint-order="stroke">${lettered}</g>`;

  // Line annotations: grid bearing + ground distance, placed outside the parcel
  P.lines.forEach((ln, i) => {
    if (ln.arc != null) return;                              // curves get one label of their own
    const a = ps[i], b = ps[(i + 1) % ps.length];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - cx) ** 2 + (my - cy) ** 2) { nx = -nx; ny = -ny; }
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    const at = spot(a, b, len, nx, ny), lx = at.x, ly = at.y; nx *= at.side; ny *= at.side;
    if (len < 7) return;                                    // too short to letter on the plan: see the line schedule
    const fs = len < 14 ? 1.6 : 2.1;
    const o1 = 1.6, o2 = o1 + fs + 0.6;
    const t1 = [lx + nx * o1, ly + ny * o1], t2 = len < 14 ? t1 : [lx + nx * o2, ly + ny * o2];
    // keep reading order: bearing nearer the line
    if (len >= 14) s += `<text x="${t1[0]}" y="${t1[1]}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${ang.toFixed(2)} ${t1[0]} ${t1[1]})" fill="#000" stroke="#fff" stroke-width="0.7" paint-order="stroke">${fmtBearing(ln.gridBearing)}</text>`;
    s += `<text x="${t2[0]}" y="${t2[1]}" font-size="${fs}" font-weight="700" text-anchor="middle" dominant-baseline="middle" transform="rotate(${ang.toFixed(2)} ${t2[0]} ${t2[1]})" fill="#000" stroke="#fff" stroke-width="0.7" paint-order="stroke">${fmtDist(ln.length, cfg.distUnit)}</text>`;
  });

  P.curves.map(curveAt).filter(Boolean).forEach(({ x, y, ang, txt }) => {
    s += `<text x="${x}" y="${y}" font-size="1.9" font-weight="700" text-anchor="middle" dominant-baseline="middle" transform="rotate(${ang.toFixed(2)} ${x} ${y})" stroke="#fff" stroke-width="0.7" paint-order="stroke">${esc(txt)}</text>`;
  });

  // Stations
  ps.forEach((p, i) => {
    const st = survey.stations[i];
    let dx = p[0] - cx, dy = p[1] - cy; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    if (st.curve) { s += `<circle cx="${p[0]}" cy="${p[1]}" r="0.55" fill="#fff" stroke="#c00000" stroke-width="0.3"/><text x="${p[0] + dx * 2.6}" y="${p[1] + dy * 2.6}" font-size="1.8" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#c00000" stroke="#fff" stroke-width="0.6" paint-order="stroke">${esc(st.id)}</text>`; return; }
    s += `<circle cx="${p[0]}" cy="${p[1]}" r="0.9" fill="#fff" stroke="#c00000" stroke-width="0.35"/><circle cx="${p[0]}" cy="${p[1]}" r="0.25" fill="#c00000"/>`;
    s += `<text x="${p[0] + dx * 3.6}" y="${p[1] + dy * 3.6}" font-size="2.9" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#c00000" stroke="#fff" stroke-width="0.8" paint-order="stroke">${esc(st.id)}</text>`;
  });

  // Area label: centred in the widest clear band of the parcel
  const spans = y => { const xs = []; pp.forEach((p, i) => { const q = pp[(i + 1) % pp.length]; if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1])); });
    xs.sort((m, n) => m - n); const o = []; for (let i = 0; i + 1 < xs.length; i += 2) o.push([xs[i], xs[i + 1]]); return o; };
  const minY = Math.min(...pp.map(p => p[1])), maxY = Math.max(...pp.map(p => p[1]));
  let lx = cx, ly = cy, best = -Infinity, room = 0;
  for (let y = minY; y <= maxY; y += (maxY - minY) / 80 || 1) {
    let c = spans(y);
    for (const dy of [-4.5, -2, 2, 4.5]) c = c.flatMap(u => spans(y + dy).map(v => [Math.max(u[0], v[0]), Math.min(u[1], v[1])]).filter(v => v[1] > v[0]));
    boxes.forEach(b => { if (y + 4.6 > b[1] && y - 4.6 < b[3]) c = c.flatMap(([l, r]) => [[l, Math.min(r, b[0] - 1)], [Math.max(l, b[2] + 1), r]].filter(v => v[1] > v[0])); });
    for (const [l, r] of c) { const score = r - l - 0.1 * Math.abs(y - cy); if (score > best) { best = score; room = r - l; lx = (l + r) / 2; ly = y; } }
  }
  const prim = cfg.primaryArea;
  const fit = objs.length ? Math.min(1, room / 37) : 1;           // among many trees it is written smaller, or only in the strip below the plan
  if (!detail && fit > .62) s += `<g text-anchor="middle" stroke="#fff" stroke-width="0.9" paint-order="stroke">
    <text x="${lx}" y="${ly - 1.2}" font-size="${(3.4 * fit).toFixed(2)}" font-weight="700" fill="#1f4e79">AREA ${fmtArea(P.area, prim).toUpperCase()}</text>
    <text x="${lx}" y="${ly + 3}" font-size="${(2.3 * fit).toFixed(2)}" fill="#1f4e79">${fmtArea(P.area, 'sqm')} · ${fmtArea(P.area, 'sqft')}</text></g>`;
  s += `</g>`;

  // Drawing frame + grid labels
  s += `<rect x="${draw.x}" y="${draw.y}" width="${draw.w}" height="${draw.h}" fill="none" stroke="#000" stroke-width="0.3"/>`;
  for (let e = Math.ceil(e0 / gStep) * gStep; e <= e1; e += gStep) {
    if (X(e) < draw.x + 6 || X(e) > draw.x + draw.w - 6) continue;
    s += `<text x="${X(e)}" y="${draw.y - 1.4}" font-size="1.8" text-anchor="middle" fill="#334">${Math.round(e).toLocaleString('en-US')} E</text>`;
    s += `<text x="${X(e)}" y="${draw.y + draw.h + 3.2}" font-size="1.8" text-anchor="middle" fill="#334">${Math.round(e).toLocaleString('en-US')} E</text>`;
  }
  for (let n = Math.ceil(n0 / gStep) * gStep; n <= n1; n += gStep) {
    if (Y(n) < draw.y + 8 || Y(n) > draw.y + draw.h - 8) continue;
    s += `<text x="${draw.x - 1.4}" y="${Y(n)}" font-size="1.8" text-anchor="middle" fill="#334" transform="rotate(-90 ${draw.x - 1.4} ${Y(n)})">${Math.round(n).toLocaleString('en-US')} N</text>`;
    s += `<text x="${draw.x + draw.w + 2.6}" y="${Y(n)}" font-size="1.8" text-anchor="middle" fill="#334" transform="rotate(-90 ${draw.x + draw.w + 2.6} ${Y(n)})">${Math.round(n).toLocaleString('en-US')} N</text>`;
  }
  s += `<text x="${draw.x}" y="${draw.y - 5}" font-size="2" fill="#334">UTM Zone ${P.zone}${P.hemi} · WGS 84 · grid interval ${gStep} m</text>`;

  // North arrow (grid north) + scale bar + legend, inside drawing area
  const na = { x: draw.x + draw.w - 12, y: draw.y + 16 };
  s += `<g><circle cx="${na.x}" cy="${na.y}" r="7" fill="#fff" stroke="#000" stroke-width="0.25"/>
    <polygon points="${na.x},${na.y - 9} ${na.x + 2.6},${na.y + 3.5} ${na.x},${na.y + 1.6}" fill="#000"/>
    <polygon points="${na.x},${na.y - 9} ${na.x - 2.6},${na.y + 3.5} ${na.x},${na.y + 1.6}" fill="#fff" stroke="#000" stroke-width="0.25"/>
    <text x="${na.x}" y="${na.y - 10.2}" font-size="3" font-weight="700" text-anchor="middle">N</text>
    <text x="${na.x}" y="${na.y + 10.5}" font-size="1.7" text-anchor="middle">GRID NORTH</text></g>`;
  const conv = -P.convergence; const cv = dms(Math.abs(conv));
  s += `<text x="${na.x}" y="${na.y + 13}" font-size="1.5" text-anchor="middle" fill="#334">True N ${cv.d}°${String(cv.m).padStart(2, '0')}′${String(Math.round(cv.s)).padStart(2, '0')}″ ${conv >= 0 ? 'E' : 'W'} of Grid N</text>`;

  const segs = 4, segM = barM / segs;
  const bx = barAt.x + 2, by = barAt.y + 5;
  s += `<rect x="${bx - 2}" y="${by - 5}" width="${barW}" height="12" fill="#fff" opacity="0.85"/>`;
  for (let i = 0; i < segs; i++) s += `<rect x="${bx + i * segM * k}" y="${by}" width="${segM * k}" height="1.4" fill="${i % 2 ? '#fff' : '#000'}" stroke="#000" stroke-width="0.2"/>`;
  for (let i = 0; i <= segs; i++) s += `<text x="${bx + i * segM * k}" y="${by + 4}" font-size="1.7" text-anchor="middle">${fmtNum(i * segM, segM % 1 ? 1 : 0)}</text>`;
  s += `<text x="${bx + barM * k + 2}" y="${by + 4}" font-size="1.7">m</text>`;
  s += `<text x="${bx}" y="${by - 1.6}" font-size="1.9" font-weight="700">SCALE 1:${denom.toLocaleString()}</text>`;

  const legend = !key.length ? `<g font-size="1.8"><rect x="${legAt.x}" y="${legAt.y}" width="${leg.w}" height="${leg.h}" fill="#fff" stroke="#000" stroke-width="0.2"/><text x="${legAt.x + 2}" y="${legAt.y + 3.7}"><tspan font-weight="700">LEGEND</tspan>: see sheet 1</text></g>` : `<g font-size="1.8"><rect x="${legAt.x}" y="${legAt.y}" width="${leg.w}" height="${leg.h}" fill="#fff" stroke="#000" stroke-width="0.2"/><text x="${legAt.x + 2}" y="${legAt.y + 3.4}" font-weight="700">LEGEND</text>
    ${key.map(([pic, txt], i) => { const x = legAt.x + 2 + Math.floor(i / leg.rows) * leg.cw, y = legAt.y + 4.6 + (i % leg.rows + .5) * leg.rh; return `${pic(x, y)}<text x="${(x + 9).toFixed(2)}" y="${(y + .62).toFixed(2)}">${esc(txt)}</text>`; }).join('')}
    <text x="${legAt.x + 2}" y="${legAt.y + leg.h - 1.2}" font-size="1.5" fill="#334">Grid bearings, ground distances. Short lines: see schedule</text></g>`; s += legend;

  // Area / summary strip
  const units = cfg.areaUnits.filter(u => u !== prim).slice(0, both ? 3 : work ? 4 : 5);
  const cells = [
    [both ? 'CORRECTED AREA' : 'AREA', fmtArea(P.area, prim)],
    ...(both ? [['GPS-ONLY AREA', fmtArea(Ad.Praw.area, prim)]] : []),
    ...units.map(u => [AREA_UNITS[u].label.toUpperCase(), fmtArea(P.area, u)]),
    ['PERIMETER', fmtDist(P.perimeter, cfg.distUnit)],
    ...(work ? [['AREA UNCERTAINTY (95%)', `± ${fmtArea(P.sigmaArea * 1.96, prim)} (${(P.sigmaArea * 1.96 / P.area * 100).toFixed(1)}%)`]] : []),
  ];
  const cw = (W - 1) / cells.length;
  s += `<rect x="0.5" y="${strip.y}" width="${W - 1}" height="${strip.h}" fill="#f2f6fa" stroke="#000" stroke-width="0.35"/>`;
  cells.forEach(([l, v], i) => {
    const x = 0.5 + i * cw;
    if (i) s += `<line x1="${x}" y1="${strip.y}" x2="${x}" y2="${strip.y + strip.h}" stroke="#000" stroke-width="0.2"/>`;
    s += `<text x="${x + 1.6}" y="${strip.y + 4}" font-size="1.6" fill="#445">${esc(l)}</text>`;
    s += `<text x="${x + 1.6}" y="${strip.y + 10}" font-size="${i === 0 ? 3.2 : 2.3}" font-weight="700" fill="${i === 0 ? '#1f4e79' : '#000'}">${esc(v)}</text>`;
  });

  // Title block
  const p = survey.project, loc = plotLocation(survey.stations);
  const rows = [
    [['PROJECT', p.name || '—', 2], ['DRAWING NO.', drawingNo(survey), 1]],
    [['CLIENT / OWNER', p.client || '—', 1], ['LOCATION', [p.location, p.taluk, p.district].filter(Boolean).join(', ') || '—', 1], ['SURVEY / PLOT NO.', `${p.surveyNo || '—'}${p.khata ? ` · Khata ${p.khata}` : ''}`, 1]],
    [['DATUM', 'WGS 84', 1], ['PROJECTION', `UTM Zone ${P.zone}${P.hemi}`, 1], work ? ['INSTRUMENT', instrument(survey), 1] : ['METHOD', survey.practice ? 'Simulated (practice)' : methodText(survey), 1]],
    [['DATE OF SURVEY', fmtDate(surveySpan(survey).start), 1], ['TIME OF SURVEY (IST, UTC+05:30)', fmtSpanIST(survey), 2]],
    [[`LOCATION COORDINATES, ${loc.at.toUpperCase()} (LATITUDE, LONGITUDE · WGS 84)`, `${loc.dms}   (${loc.text})`, 1, loc]],
  ];
  const rh = tb.h / rows.length;
  s += `<rect x="0.5" y="${tb.y}" width="${W - 1}" height="${tb.h}" fill="none" stroke="#000" stroke-width="0.35"/>`;
  rows.forEach((row, ri) => {
    const y = tb.y + ri * rh;
    if (ri) s += `<line x1="0.5" y1="${y}" x2="${W - 0.5}" y2="${y}" stroke="#000" stroke-width="0.2"/>`;
    const units = row.reduce((a, c) => a + c[2], 0); let x = 0.5;
    row.forEach(([label, val, span, link], ci) => {
      const w = (W - 1) * span / units;
      if (ci) s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + rh}" stroke="#000" stroke-width="0.2"/>`;
      if (ri === 0 && ci === 0 && cfg.company) {
        s += `<text x="${x + 2}" y="${y + rh / 2 + 1.5}" font-size="4" font-weight="700">${esc(cfg.company)}</text>`;
      } else {
        s += `<text x="${x + 1.6}" y="${y + 3.4}" font-size="1.6" fill="#445">${esc(label)}</text>`;
        const dx = link ? 4.2 : 0;
        if (link) s += `<g data-link="${esc(link.url)}" data-text="${esc(link.text)}"><rect x="${x}" y="${y}" width="${w}" height="${rh}" fill="none"/><path transform="translate(${x + 3.1} ${y + rh - 2.2})" d="M0 0C-.7-1.1-1.4-1.8-1.4-2.8a1.4 1.4 0 0 1 2.8 0C1.4-1.8.7-1.1 0 0z" fill="#c00000"/><circle cx="${x + 3.1}" cy="${y + rh - 5}" r=".5" fill="#fff"/></g>`;
        s += `<text x="${x + 1.6 + dx}" y="${y + rh - 2.6}" font-size="${val.length > w / 1.45 ? 2 : 2.6}" font-weight="600">${esc(truncate(val, Math.floor(w / (val.length > w / 1.45 ? 1.12 : 1.45))))}</text>`;
      }
      x += w;
    });
  });
  if (survey.practice) s += watermarkSVG(W, H);
  s += `</svg>`;
  return { svg: s, denom };
}

const sidesTaped = s => Object.keys(s.tapes || {}).filter(k => /^\d+$/.test(k) && s.tapes[k] > 0 && +k < s.stations.length).length;
const methodText = s => s.practice ? 'simulated positions' : Object.values(s.tapes || {}).some(v => v > 0) ? 'GNSS and tape measurement' : 'GNSS positioning';
const cap = t => t[0].toUpperCase() + t.slice(1);
function instrument(s) { return s.practice ? 'Simulated GPS (practice)' : `${s.device || 'Smartphone'} GNSS (consumer grade)`; }
function deviceText(s) { const d = s.practice ? 'GPS simulator (practice mode)' : (s.device || 'smartphone'); return (/^[aeiouAEIOU]/.test(d) ? 'an ' : 'a ') + d; }
function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function watermarkSVG(W, H) {
  return `<text x="${W / 2}" y="${H / 2}" font-size="13" font-weight="800" fill="#c00000" opacity="0.13" text-anchor="middle" transform="rotate(-35 ${W / 2} ${H / 2})">PRACTICE · SIMULATED GPS</text>`;
}

// Where the plot is: the centre of its area, or its first corner when that centre falls outside (an L-shaped plot).
export function plotLocation(stations) {
  const o = stations[0], q = outline(stations).map(p => [p.lon - o.lon, p.lat - o.lat]); let a = 0, x = 0, y = 0;
  q.forEach(([x1, y1], i) => { const [x2, y2] = q[(i + 1) % q.length], c = x1 * y2 - x2 * y1; a += c; x += (x1 + x2) * c; y += (y1 + y2) * c; });
  const c = { lat: o.lat + y / (3 * a), lon: o.lon + x / (3 * a) }, mid = isInside(c, stations), p = mid ? c : o, text = `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
  return { lat: p.lat, lon: p.lon, at: mid ? 'centre of plot' : `corner ${o.id}`, text, dms: `${fmtLatLonDMS(p.lat, true)}, ${fmtLatLonDMS(p.lon, false)}`,
    url: `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lon.toFixed(6)}` };
}

// What lies on the four sides, as land papers state it
const f0 = o => ['stone', 'light', 'power'].includes(o.f.type);          // small things that belong on the line
const sidesOf = v => { const p = v.project, by = fourSides(v), q = Object.fromEntries(['north', 'south', 'east', 'west'].map(k => [k, p[k] || by[k]])); return Object.values(q).some(Boolean) ? `<tr><td>Bounded by</td><td>${Object.keys(q).filter(k => q[k]).map(k => `<b>${cap(k)}:</b> ${esc(q[k])}`).join('<br>')}</td></tr>` : ''; };
const TOP = { path: 1, road: 1, steps: 2, gate: 3 };                   // drawn over other lines

// ---------- Schedules ----------
const medianAcc = st => { const a = st.map(x => x.acc).sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : 0; };

function viewSVG(survey, terrain, v) {
  const W = 172, H = 240, w = 164, h = w * v.h / v.w, y = 24, t = terrain.stats, edges = describe(survey).filter(o => o.f.type === 'bund'), rows = [['Highest ground in the plot', `${fmtNum(t.max, 1)} m above sea level`], ['Lowest ground in the plot', `${fmtNum(t.min, 1)} m above sea level`], ['Difference in height', `${fmtNum(t.max - t.min, 1)} m (${fmtTape(t.max - t.min)})`], ['Average slope', `${fmtNum(t.slopeMean, 1)} %`],
    ...(edges.length ? [['Raised edges and banks', `${edges.length}, ${[...new Set(edges.map(o => highText(o.heights)))].slice(0, 3).join(' / ')} high, ${fmtTape(edges.reduce((a, o) => a + o.length, 0))} long in all`]] : []), ['Heights in the picture', `${v.ex > 1 ? `Drawn ${v.ex} times larger` : 'True to scale'}${v.edge ? `; edges and banks ${v.edge} times` : ''}`]], top = y + h + 9, rh = 9;
  return `<svg class="plan-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Helvetica, Arial, sans-serif"><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" fill="#fff" stroke="#000" stroke-width=".7"/><line x1=".5" y1="13.5" x2="${W - .5}" y2="13.5" stroke="#000" stroke-width=".35"/>
    <text x="4" y="6.3" font-size="4.4" font-weight="700" letter-spacing=".25">TOPOGRAPHIC VIEW</text><text x="4" y="11" font-size="2.5" fill="#334">The land and its surroundings in 3D · ${esc(truncate(survey.project.name || 'Untitled parcel', 50))}</text><text x="${W - 4}" y="6.6" font-size="3" font-weight="700" text-anchor="end">${esc(drawingNo(survey))}</text><text x="${W - 4}" y="11" font-size="2.5" text-anchor="end" fill="#334">Not to scale</text>
    <image href="${v.url}" x="4" y="${y - 4}" width="${w}" height="${h}"/>
    ${rows.map(([a, b], i) => `<rect x="9" y="${top + i * rh}" width="${W - 18}" height="${rh}" fill="${i % 2 ? '#fff' : '#f2f6fa'}" stroke="#8a97a5" stroke-width=".2"/><text x="12" y="${top + i * rh + 5.6}" font-size="2.7" fill="#334">${esc(a)}</text><text x="72" y="${top + i * rh + 5.6}" font-size="2.7" font-weight="700">${esc(b)}</text>`).join('')}
    <text x="9" y="${top + rows.length * rh + 5}" font-size="2.1" fill="#334">Red line: surveyed boundary. Ground heights come from a public elevation model and are indicative only.${edges.length ? ' Edges and banks are as marked and measured on site.' : ''}</text>
    <text x="9" y="${top + rows.length * rh + 8.6}" font-size="2.1" fill="#334">${v.hasPhoto ? 'Ground picture: Esri, Maxar, Earthstar Geographics.' : ''}</text>${survey.practice ? watermarkSVG(W, H) : ''}</svg>`;
}

export function buildReport(survey, P, terrain, cfg, Ad) {
  const work = cfg.copy === 'working', taped = sidesTaped(survey), loc = plotLocation(survey.stations);
  const { svg, denom } = planSVG(survey, P, terrain, cfg, Ad);
  const objs = describe(survey), U = p => toUTM(p.lat, p.lon, P.zone);
  const mm = key => { const v = P.ringUtm.map(u => u[key]); return (Math.min(...v) + Math.max(...v)) / 2; }, midE = mm('E'), midN = mm('N');
  let sheet2 = null;
  if (objs.length) {
    const pts = objs.filter(o => !o.wide || objs.every(q => q.wide)).flatMap(o => (o.pts || o.ring || [o.c]).map(U).flatMap(u => { const q = o.pts || o.ring ? 0 : o.w / 2; return [{ E: u.E - q, N: u.N - q }, { E: u.E + q, N: u.N + q }]; }));
    pts.nos = objs.map((_, i) => i + 1);
    const d = planSVG(survey, P, terrain, cfg, Ad, pts);
    if (d.denom <= denom * 0.8) sheet2 = d;                 // only when it really shows more
  }
  // The way to the land and water that run off the main sheet get a sheet of their own, which shows all of them
  let sheetWay = null; const ways = objs.filter(o => o.t.geom === 'line' && o.wide && o.f.type !== 'bund');
  if (ways.length) {
    const off = ways.flatMap(o => o.pts.map(U)).some(u => !P.ringUtm.length || Math.abs(u.E - midE) * 1000 / denom > 76 || Math.abs(u.N - midN) * 1000 / denom > 68);
    if (off) { const pts = [...P.ringUtm, ...ways.flatMap(o => o.pts.map(U))]; pts.way = true; pts.nos = objs.map((_, i) => i + 1); pts.no = sheet2 ? 3 : 2; sheetWay = planSVG(survey, P, terrain, cfg, Ad, pts); }
  }
  const st = survey.stations;
  const r95 = s => (s.acc || 0) * ACC_TO_SIGMA * SIGMA_TO_R95;
  const du = cfg.distUnit;
  const closure = survey.closure;
  const medAcc = median((Ad ? Ad.raw : st).map(s => s.acc));
  const avgScatter = st.reduce((a, s) => a + (s.scatter || 0), 0) / st.length;
  const totalReadings = st.reduce((a, s) => a + (s.added ? 0 : s.n || 1), 0);
  const weak = st.filter(s => s.weak).map(s => s.id);
  const dem = terrain?.stationElev;

  const head = (title) => `<div class="sch-head"><div><b>${esc(title)}</b><span>${esc(survey.project.name || 'Untitled parcel')}</span></div><div>${drawingNo(survey)}</div></div>`;

  // The land as a block, on a sheet of its own
  const v3 = cfg.view, viewSheet = v3 ? `<div class="page plan-page">${viewSVG(survey, terrain, v3)}</div>` : '';
  let h = `<div class="page plan-page">${svg}</div>${sheet2 ? `<div class="page plan-page">${sheet2.svg}</div>` : ''}${sheetWay ? `<div class="page plan-page">${sheetWay.svg}</div>` : ''}${viewSheet}`;
  h += `<div class="page sched">${survey.practice ? '<div class="wm">PRACTICE · SIMULATED GPS</div>' : ''}`;
  h += head('SURVEY SCHEDULES');

  h += `<h3>1. Station coordinate schedule</h3>
  <table class="tbl"><thead><tr><th>Stn</th><th>Latitude</th><th>Longitude</th><th>Easting (m)</th><th>Northing (m)</th>${work || dem ? '<th>Elev. (m)</th>' : ''}<th>Int. angle</th>${work ? '<th>±95% (m)</th><th>Obs.</th>' : ''}</tr></thead><tbody>`;
  st.forEach((s, i) => {
    const u = P.utm[i];
    const elev = dem ? fmtNum(dem[i], 1) : s.alt != null ? fmtNum(s.alt, 1) + '*' : '—';
    h += `<tr><td class="c b">${esc(s.id)}</td><td>${fmtLatLonDMS(s.lat, true)}<small>${s.lat.toFixed(7)}</small></td><td>${fmtLatLonDMS(s.lon, false)}<small>${s.lon.toFixed(7)}</small></td>
      <td class="r">${fmtNum(u.E, 2)}</td><td class="r">${fmtNum(u.N, 2)}</td>${work || dem ? `<td class="r">${elev}</td>` : ''}<td class="r">${fmtAngle(P.angles[i])}</td>
      ${work ? `<td class="r">${fmtNum(r95(s), 1)}${s.weak ? ' ⚠' : ''}</td><td class="r">${s.added ? '—' : s.n || 1}</td>` : ''}</tr>`;
  });
  h += `</tbody><tfoot><tr><td colspan="${work || dem ? 6 : 5}" class="r">Sum of interior angles</td><td class="r">${fmtAngle(P.angleSum)}</td>${work ? `<td colspan="2" class="l">theory ${fmtAngle(P.angleSumTheory)}</td>` : ''}</tr></tfoot></table>
  ${work ? `<p class="note">Elevations: ${dem ? 'from public digital elevation model (DEM) at each station' : '* GNSS-derived height (low accuracy, ±10 m or worse)'}. ±95% = horizontal position uncertainty at 95% confidence derived from device-reported accuracy.</p>` : dem ? '<p class="note">Elevations are from a public digital elevation model.</p>' : ''}`;

  h += `<div class="${P.lines.length <= 36 ? 'keep' : ''}"><h3>2. Boundary line schedule</h3>
  <table class="tbl"><thead><tr><th>Line</th><th>Grid bearing (WCB)</th><th>True bearing</th><th>Ground distance (m)</th><th>Ground distance (ft)</th><th>Grid distance (m)</th>${P.curves.length ? '<th>Along curve (m)</th>' : ''}${taped ? '<th>Length by</th>' : ''}</tr></thead><tbody>`;
  P.lines.forEach((l, i) => {
    h += `<tr><td class="c b">${esc(l.from)}–${esc(l.to)}</td><td class="c">${fmtBearing(l.gridBearing)}</td><td class="c">${fmtBearing(l.bearing)}</td>
      <td class="r b">${fmtNum(l.length, 2)}</td><td class="r">${fmtNum(l.length / FT, 2)}</td><td class="r">${fmtNum(l.gridLength, 2)}</td>${P.curves.length ? `<td class="r">${l.arc != null ? fmtNum(l.arc, 2) : '—'}</td>` : ''}${taped ? `<td class="c">${survey.tapes[i] > 0 ? 'Tape' : 'GNSS'}</td>` : ''}</tr>`;
  });
  h += `</tbody><tfoot><tr><td colspan="3" class="r">Perimeter${P.curves.length ? ' (along the curves)' : ''}</td><td class="r b">${fmtNum(P.perimeter, 2)}</td><td class="r">${fmtNum(P.perimeter / FT, 2)}</td><td colspan="${1 + !!P.curves.length + !!taped}"></td></tr></tfoot></table></div>`;
  if (P.curves.length) h += `<div class="keep"><table class="tbl" style="margin-top:8px"><thead><tr><th>Curved side</th><th>Points on the curve</th><th>Straight across (m)</th><th>Along curve (m)</th><th>Along curve (ft)</th><th>Radius (m)</th><th>Area beyond straight line (m²)</th></tr></thead><tbody>
    ${P.curves.map(c => `<tr><td class="c b">${esc(c.name)}</td><td class="c">${c.pegs.map(j => esc(st[j].id)).join(', ')}</td><td class="r">${fmtNum(c.chord, 2)}</td><td class="r b">${fmtNum(c.arc, 2)}</td><td class="r">${fmtNum(c.arc / FT, 2)}</td><td class="r">${c.radius && c.radius < 2000 ? fmtNum(c.radius, 2) : '—'}</td><td class="r">${c.extra >= 0 ? '+' : '−'}${fmtNum(Math.abs(c.extra), 2)}</td></tr>`).join('')}
    </tbody></table><p class="note">Curved sides are drawn as circular arcs through the points on the curve. Distances in the line schedule are straight, from point to point. The area is measured to the curve.</p></div>`;

  h += `<div class="two"><div><h3>3. Area statement</h3><table class="tbl"><tbody>`;
  ['sqm', 'ha', 'acre', 'sqft', 'sqyd', 'cent', 'gunta'].forEach(u => {
    h += `<tr><td>${AREA_UNITS[u].label}</td><td class="r ${u === cfg.primaryArea ? 'b' : ''}">${fmtNum(areaIn(P.area, u), u === 'ha' || u === 'acre' ? 4 : 2)}</td></tr>`;
  });
  h += `${work ? `<tr><td>Uncertainty (95%)</td><td class="r">± ${fmtNum(P.sigmaArea * 1.96, 1)} m² (${(P.sigmaArea * 1.96 / P.area * 100).toFixed(2)}%)</td></tr>` : ''}</tbody></table></div>`;

  if (!work) h += `<div><h3>4. Survey particulars</h3><table class="tbl kv"><tbody>
    <tr><td>Method</td><td>${cap(methodText(survey))}</td></tr>
    <tr><td>Boundary corners</td><td>${st.filter(x => !x.curve).length}${P.curves.length ? `, and ${st.filter(x => x.curve).length} points on curves` : ''}</td></tr>
    ${taped ? `<tr><td>Sides measured by tape</td><td>${taped} of ${st.length}</td></tr>` : ''}
    <tr><td>Perimeter</td><td>${fmtNum(P.perimeter, 2)} m (${fmtNum(P.perimeter / FT, 2)} ft)</td></tr>
    <tr><td>Boundary figure</td><td>${P.selfIntersecting ? '⚠ boundary lines cross' : 'Closed, no crossing lines'}</td></tr>
    <tr><td>Datum and projection</td><td>WGS 84, UTM Zone ${P.zone}${P.hemi}</td></tr>
    ${survey.ground === 'grass' ? '<tr><td>Ground cover</td><td>Grass</td></tr>' : ''}
    ${sidesOf(survey)}<tr><td>Location (${loc.at})</td><td data-link="${esc(loc.url)}">${loc.dms}<br>${loc.text}</td></tr>
    <tr><td>Date and time of survey</td><td>${fmtDate(surveySpan(survey).start)}, ${fmtSpanIST(survey)}</td></tr>
  </tbody></table></div></div>`;
  else h += `<div><h3>4. Survey quality</h3><table class="tbl kv"><tbody>
    <tr><td>Method</td><td>${survey.method === 'walk' ? 'Continuous boundary walk, simplified' : 'Static occupation of each corner, averaged'}</td></tr>
    <tr><td>Stations / observations</td><td>${st.length} / ${totalReadings}</td></tr>
    ${survey.method !== 'walk' ? `<tr><td>Occupation time</td><td>${survey.cornerSeconds || '—'} s per station</td></tr>` : ''}
    <tr><td>Device accuracy (median)</td><td>± ${fmtNum(medAcc, 1)} m</td></tr>
    <tr><td>Mean scatter of readings</td><td>${fmtNum(avgScatter, 2)} m RMS</td></tr>
    <tr><td>Closure check</td><td>${closure ? `${fmtNum(closure.dist, 2)} m at ${esc(st[0].id)} · 1 : ${Math.round(P.perimeter / Math.max(closure.dist, 0.01)).toLocaleString()}` : survey.method === 'walk' && survey.walkGap != null ? `start–end gap ${fmtNum(survey.walkGap, 2)} m` : 'not observed'}</td></tr>
    <tr><td>Geometry check</td><td>${P.selfIntersecting ? '⚠ boundary lines cross' : 'Simple polygon (no crossing lines)'}</td></tr>
    ${weak.length ? `<tr><td>Weak stations</td><td>⚠ ${weak.join(', ')} (fewer readings than planned)</td></tr>` : ''}
    ${sidesOf(survey)}<tr><td>Location (${loc.at})</td><td data-link="${esc(loc.url)}">${loc.dms}<br>${loc.text}</td></tr>
    <tr><td>Date and time of survey</td><td>${fmtDate(surveySpan(survey).start)}, ${fmtSpanIST(survey)}</td></tr>
  </tbody></table></div></div>`;

  let sec = 5; const beside = nextTo(survey);
  if (beside.length) h += `<div class="keep"><h3>${sec++}. Adjoining land</h3><table class="tbl"><thead><tr><th>Side</th><th>Direction</th><th>Length (m)</th><th>Length (ft)</th><th>Owner or use</th><th>Survey / plot no.</th></tr></thead><tbody>
    ${nextTo(survey, true).map(g => `<tr><td class="c b">${esc(g.name)}</td><td>${g.dir}</td><td class="r">${fmtNum(g.length, 2)}</td><td class="r">${fmtNum(g.length / FT, 2)}</td><td><b>${g.e ? esc(nextName(g.e)) : 'Not stated'}</b></td><td>${g.e?.no ? esc(g.e.no) : '—'}</td></tr>`).join('')}</tbody></table>${sideWords(survey).length ? `<ul class="note" style="margin:6px 0 4px;padding-left:16px;font-size:9.5px;line-height:1.5;color:#111">${sideWords(survey).map(t => `<li>${esc(t)}${/[.]$/.test(t) ? '' : '.'}</li>`).join('')}</ul>` : ''}</div>`;
  if (work && Ad?.corrected_) {
    const R0 = Ad.Praw, d = P.area - R0.area;
    h += `<h3>${sec++}. Corrections and comparison</h3>
    <table class="tbl"><thead><tr><th></th><th>As measured (GPS only)</th><th>Corrected</th><th>Difference</th></tr></thead><tbody>
      <tr><td>Area (m²)</td><td class="r">${fmtNum(R0.area, 1)}</td><td class="r b">${fmtNum(P.area, 1)}</td><td class="r">${d >= 0 ? '+' : '−'}${fmtNum(Math.abs(d), 1)} (${(d / R0.area * 100).toFixed(2)}%)</td></tr>
      <tr><td>Area (${AREA_UNITS[cfg.primaryArea].short})</td><td class="r">${fmtNum(areaIn(R0.area, cfg.primaryArea), 4)}</td><td class="r b">${fmtNum(areaIn(P.area, cfg.primaryArea), 4)}</td><td class="r">${fmtNum(areaIn(d, cfg.primaryArea), 4)}</td></tr>
      <tr><td>Perimeter (m)</td><td class="r">${fmtNum(R0.perimeter, 2)}</td><td class="r b">${fmtNum(P.perimeter, 2)}</td><td class="r">${fmtNum(P.perimeter - R0.perimeter, 2)}</td></tr>
      <tr><td>Area uncertainty (95%)</td><td class="r">± ${fmtNum(R0.sigmaArea * 1.96, 1)} m²</td><td class="r b">± ${fmtNum(P.sigmaArea * 1.96, 1)} m²</td><td></td></tr>
    </tbody></table>
    <ul class="note" style="margin:6px 0 4px;padding-left:16px">${Ad.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
    <table class="tbl"><thead><tr><th>Stn</th><th>Correction applied</th><th>Measured position (lat, long)</th><th>Moved (m)</th></tr></thead><tbody>
      ${Ad.raw.map((r, i) => `<tr><td class="c b">${esc(r.id)}</td><td>${r.added ? 'Added after survey, positioned on satellite image' : r.manual ? 'Positioned on satellite image' : r.offset?.dist > 0 ? `Offset ${fmtNum(r.offset.dist, 2)} m at ${fmtBearing(r.offset.bearing)} (${r.offset.method === 'compass' ? 'compass' : 'entered'})` : r.instant ? 'Instant mark' : 'GNSS average'}${Ad.tapes.length || survey.boundaryOffset ? ' + adjustment' : ''}</td>
        <td>${r.lat.toFixed(7)}, ${r.lon.toFixed(7)}</td><td class="r">${fmtNum(Ad.shifts[i], 2)}</td></tr>`).join('')}
    </tbody></table>
`;
    if (Ad.tapes.length) {
      const t = Ad.tally, sgn = v => (v < 0 ? '−' : '+') + fmtNum(Math.abs(v), 2);
      h += `<div class="${Ad.tapes.length <= 36 ? 'keep' : ''}"><h3>${sec++}. Tape measurements and tally</h3>
      <table class="tbl"><thead><tr><th>Side</th><th>Tape (ft, in)</th><th>Tape (m)</th><th>GPS only (m)</th><th>Tape − GPS (m)</th><th>Adjusted (m)</th></tr></thead><tbody>
      ${Ad.tapes.map(x => `<tr><td class="c b">${esc(x.line)}</td><td class="r">${fmtTape(x.measured)}</td><td class="r">${fmtNum(x.measured, 2)}</td><td class="r">${fmtNum(x.gps, 2)}</td><td class="r">${sgn(x.measured - x.gps)}</td><td class="r b">${fmtNum(x.adjusted, 2)}</td></tr>`).join('')}
      </tbody></table>
      ${t ? `<table class="tbl kv" style="margin-top:6px"><tbody>
        <tr><td>Sides taped</td><td>${t.taped} of ${t.sides}${t.missing.length ? ` (not taped: ${t.missing.map(esc).join(', ')})` : ''}</td></tr>
        <tr><td>Total of taped sides</td><td>${fmtTape(t.tapeSum)} (${fmtNum(t.tapeSum, 2)} m); GPS for the same sides ${fmtNum(t.gpsSum, 2)} m</td></tr>
        ${t.complete ? `<tr><td>Gap at ${esc(Ad.raw[0].id)} before adjustment</td><td>${fmtTape(t.gap)} (${fmtNum(t.gap, 2)} m) · 1 : ${Math.round(t.tapeSum / Math.max(t.gap, 0.01)).toLocaleString()}</td></tr>` : ''}
        <tr><td>Tally</td><td><b>${t.ok ? 'Tallied: every side equals its taped length and the boundary closes' : 'Not complete'}</b>${t.flagged.length ? `. Re-measure ${t.flagged.map(x => esc(x.line)).join(', ')} (tape and GPS differ a lot)` : ''}${t.unfit.length ? `. Lengths that contradict each other: ${t.unfit.map(esc).join(', ')}` : ''}</td></tr>
      </tbody></table>` : ''}
      <p class="note">The gap is found by laying the taped lengths along the GPS directions${t && !t.complete ? ', using GPS lengths for sides not taped' : ''}. Corners are then fitted by weighted least squares: GPS positions weighted by their uncertainty, taped lengths by ±(3 cm + 1:2000). Taped lengths fix the sides; the angles between them still come from GPS.</p></div>`;
    }
  }
  if (objs.length) {
    const ftin = m => `${fmtTape(m)}<small>${fmtNum(m, 2)} m</small>`;
    const size = o => o.t.geom === 'rect' ? `${fmtTape(o.w)} × ${fmtTape(o.l)}<small>${fmtNum(o.w, 2)} × ${fmtNum(o.l, 2)} m · ${fmtNum(o.area / FT ** 2, 0)} sq ft${o.f.marked?.w || o.f.marked?.l ? ' · from marked corners' : ''}</small>`
      : o.t.geom === 'round' ? `${fmtTape(o.w)} ${o.t.cat === 'tree' ? 'spread' : 'across'}<small>${fmtNum(o.w, 2)} m</small>`
      : o.t.geom === 'poly' ? `${fmtNum(o.area / FT ** 2, 0)} sq ft<small>${fmtNum(o.area, 1)} m²</small>`
      : o.side ? `${fmtTape(o.length)} wide<small>${fmtNum(o.length, 2)} m</small>` : `${o.f.type === 'steps' && o.f.n ? `${o.f.n} steps, ` : ''}${o.high ? `${o.heights.same ? fmtTape(o.high) : highText(o.heights)} high, ` : ''}${o.wide && o.f.w ? `${fmtTape(o.f.w)} wide, ` : ''}${o.f.deep ? `${fmtTape(o.f.deep)} deep, ` : ''}${fmtTape(o.length)} long<small>${['path', 'road', 'steps'].includes(o.f.type) ? (o.drop ? `${fmtTape(o.drop)} high in all` : '') : `${fmtNum(o.length, 2)} m`}${o.grade ? ` · fall ${fmtNum(o.f.fall, 2)} m, ${fmtNum(o.grade, 1)}%` : f0(o)}</small>`;
    const f0 = o => o.f.type === 'slope' ? ' · fall not measured' : '';
    const how = (f, gs) => f.gaps ? (gs?.length ? `Tape to side${new Set(gs.map(g => g.a)).size > 1 ? 's' : ''} ${[...new Set(gs.map(g => g.side))].map(esc).join(' and ')}` : 'Tape to boundary') : !work ? (f.tie ? `Tape from ${esc(f.tie.a)} and ${esc(f.tie.b)}` : f.src === 'gps' ? 'GNSS' : 'Site image') : f.tie ? `Tape from ${esc(f.tie.a)} (${fmtTape(f.tie.da)}) and ${esc(f.tie.b)} (${fmtTape(f.tie.db)})` : f.src === 'gps' ? `GPS, ±${fmtNum(f.acc || 0, 1)} m` : 'On satellite image';
    const roof = objs.filter(o => o.building);
    h += `<h3>${sec++}. Objects on the plan</h3>
    <table class="tbl objs"><thead><tr><th>No.</th><th></th><th>Object</th><th>Size</th><th>Nearest boundary</th><th>Position from</th></tr></thead><tbody>
    ${objs.map((o, i) => `<tr><td class="c b">${i + 1}</td><td class="c">${iconSVG(lookOf(o.f), 22)}</td><td><b>${esc(o.name)}</b>${o.f.name && !(o.f.look >= 0) ? `<small>${esc(o.t.name)}</small>` : ''}</td><td>${size(o)}</td>
      <td>${o.set ? `${ftin(o.set.d)}<small>to side ${esc(o.set.side)}${o.set.inside || f0(o) ? '' : ', outside or crossing'}</small>` : o.side ? `On side ${esc(o.side)}<small>${ftin(o.f.on.at)} from ${esc(o.f.on.a)}</small>` : o.along ? `Beside ${esc(o.along)}<small>${{ out: 'outside the boundary', in: 'inside the boundary', on: 'on the boundary line' }[o.f.along.where]}</small>` : o.meets ? `Meets side ${esc(o.meets)}<small>${fmtTape(o.f.meet.at)} from ${esc(o.f.meet.a)}</small>` : o.f.of ? 'On the path' : '—'}</td><td>${o.side ? 'Tape along the side' : o.along ? 'The boundary' : o.f.of && o.f.src === 'tape' ? 'Tape along the path' : o.f.src === 'walk' ? `Walked with GNSS${work && o.f.acc ? `, ±${fmtNum(o.f.acc, 1)} m` : ''}` : o.pts && !o.gaps ? (work ? 'Points marked on the map' : 'Site image') : how(o.f, o.gaps)}</td></tr>`).join('')}
    ${roof.length ? `<tr class="b"><td colspan="3" class="r">Ground covered by buildings</td><td colspan="3" class="l">${fmtNum(roof.reduce((a, o) => a + o.area, 0) / FT ** 2, 0)} sq ft (${fmtNum(roof.reduce((a, o) => a + o.area, 0), 1)} m²), ${(roof.reduce((a, o) => a + o.area, 0) / P.area * 100).toFixed(1)}% of the plot</td></tr>` : ''}</tbody></table>
    <p class="note">Buildings and tree spreads are drawn to scale; objects too small to see at 1:${denom.toLocaleString()} are enlarged. ${sheet2 ? `The site detail plan shows them at 1:${sheet2.denom.toLocaleString()}. ` : ''}${sheetWay ? `The land and access plan shows the whole way at 1:${sheetWay.denom.toLocaleString()}. ` : ''}The black mark on a building is its front. Sizes are as entered by tape, or taken from the marked corners where stated.${work ? ' Positions from GPS or the satellite image can be out by several metres, so distances to the boundary are only as good as the position; taped positions are the most exact.' : objs.some(o => !o.f.tie) ? ' Positions not taken by tape are approximate.' : ''}</p>`;
    const cut = objs.map((o, i) => ({ o, no: i + 1 })).filter(x => (x.o.sides && x.o.sides.length < 41) || x.o.lines?.length), by = { tape: 'Tape', opposite: 'Tape on the opposite side', marked: work ? 'Corners marked on the map' : 'Site image', entered: 'As drawn' };
    if (cut.length) h += `<h3>${sec++}. Measurements of the objects</h3><table class="tbl"><thead><tr><th>No.</th><th>Side</th><th>Length (m)</th><th>Length (ft in)</th><th>Length from</th></tr></thead><tbody>${cut.map(({ o, no }) => `<tr><td class="c b">${no}</td><td colspan="4"><b>${esc(o.name)}</b>${o.area ? ` · ${fmtNum(o.area / FT ** 2, 0)} sq ft (${fmtNum(o.area, 1)} m²)` : ''}</td></tr>${(o.sides?.length < 41 ? o.sides : []).map(x => `<tr><td class="c">${no}</td><td class="c b">${x.name}${x.diagonal ? '<small>across</small>' : ''}</td><td class="r">${fmtNum(x.len, 2)}</td><td class="r">${fmtTape(x.len)}</td><td>${by[x.how]}</td></tr>`).join('')}${(o.lines || []).map(x => `<tr><td class="c">${no}</td><td class="c b">${x.corner ? `${x.corner} to ` : 'Edge to '}${esc(x.side)}</td><td class="r">${fmtNum(x.d, 2)}</td><td class="r">${fmtTape(x.d)}</td><td>Tape, square to the boundary</td></tr>`).join('')}`).join('')}</tbody></table>
    <p class="note">Small letters a, b, c are the corners of each object, as on the plan. Capital letters are the corners of the boundary.${objs.some(o => o.lines?.length) ? ' “a to C–D” is the distance from corner a straight across to side C–D.' : ''}</p>`;
  }
  if (terrain?.stats) {
    const t = terrain.stats;
    h += `<h3>${sec++}. Terrain summary</h3><table class="tbl kv"><tbody>
      <tr><td>Elevation within parcel</td><td>min ${fmtNum(t.min, 1)} m · mean ${fmtNum(t.mean, 1)} m · max ${fmtNum(t.max, 1)} m (relief ${fmtNum(t.max - t.min, 1)} m)</td></tr>
      <tr><td>Slope</td><td>average ${fmtNum(t.slopeMean, 1)}% · steepest ${fmtNum(t.slopeMax, 1)}%</td></tr>
      <tr><td>Contour interval</td><td>${t.interval} m (index contour every ${t.interval * 5} m)</td></tr>
      <tr><td>Elevation source</td><td>Terrain Tiles (Mapzen/AWS Open Data; SRTM, NED, others), grid ≈ ${fmtNum(terrain.grid.sourceRes, 1)} m. Heights above mean sea level.</td></tr>
    </tbody></table>`;
  }

  const n0 = sec;
  h += `<div class="keep"><h3>${n0}. Notes</h3><ol class="notes">
    <li>Coordinates are WGS 84 geographic${work ? `, observed with the GNSS receiver of ${esc(deviceText(survey))}` : ', surveyed'} on ${fmtDate(surveySpan(survey).start)}. Grid coordinates are UTM Zone ${P.zone}${P.hemi} (scale factor at parcel ${P.scaleFactor.toFixed(6)}).</li>
    <li>Plan bearings are grid bearings (whole-circle, clockwise from grid north). True north is ${fmtAngle(Math.abs(P.convergence))} ${-P.convergence >= 0 ? 'east' : 'west'} of grid north at the parcel centre.</li>
    <li>Distances are ground (ellipsoidal) distances computed by Vincenty's inverse formula on the WGS 84 ellipsoid. Area is computed by the coordinate method on a transverse Mercator projection centred on the parcel (scale 1.0), equal to the ellipsoidal area.</li>
    ${work ? `<li>Position accuracy is that of consumer-grade GNSS (median device-reported accuracy ±${fmtNum(medianAcc(Ad ? Ad.raw : survey.stations), 1)} m during this survey). Each station is a weighted mean of repeated readings with outliers rejected; the stated uncertainties are derived from device-reported accuracy and propagated to the area.</li>` : ''}
    ${terrain ? '<li>Contours and elevations are derived from a public digital elevation model, not field-observed levels, and are indicative only.</li>' : ''}
    ${work ? `<li>This plan is a measurement record. It is not a cadastral or legal boundary survey and does not establish title. Where legal boundaries or precise dimensions are required, a licensed surveyor using survey-grade (RTK/total station) equipment should verify.</li>` : '<li>This plan is a measurement record of the boundary as shown on site. It is not a certified cadastral survey and does not by itself establish title.</li>'}
    ${work && Ad?.corrected_ ? '<li>The plan and schedules show the corrected survey. The uncorrected GNSS boundary is drawn dashed for comparison; both areas are stated in the corrections section.</li>' : ''}
    ${survey.project.notes ? `<li>Field notes: ${esc(survey.project.notes)}</li>` : ''}
  </ol>`;

  h += `<div class="cert"><div><span>Date of survey</span><b>${fmtDate(surveySpan(survey).start)}</b></div><div><span>Time of survey (IST, UTC+05:30)</span><b>${fmtSpanIST(survey)}</b></div></div>`;
  h += `<div class="foot">Plan scale is 1:${denom.toLocaleString()} when printed on A4 at 100%</div>`;
  h += `</div></div>`;
  return h;
}

function median(a) { const s = [...a].filter(v => v != null).sort((x, y) => x - y); if (!s.length) return 0; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
export { quickDist };
