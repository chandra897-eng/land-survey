// Survey report: A4 boundary plan (SVG, drawn to scale on the UTM grid) + coordinate & line schedules.
import { AREA_UNITS, FT, fmtBearing, fmtAngle, fmtLatLonDMS, fmtNum, toUTM, quickDist, ACC_TO_SIGMA, SIGMA_TO_R95, dms } from './geo.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SCALES = [100, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];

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
export function fmtDist(m, unit) { return unit === 'ft' ? `${fmtNum(m / FT, 2)} ft` : `${fmtNum(m, 2)} m`; }

function niceStep(range, target = 5) {
  const opts = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  return opts.find(v => range / v <= target) || 5000;
}

// ---------- Plan sheet ----------
function planSVG(survey, P, terrain, cfg, Ad) {
  const W = 172, H = 240;                                 // mm; fits A4 inside iPhone print margins at true scale
  const frame = { x: 0.5, y: 0.5, w: W - 1, h: H - 1 };
  const header = { y: 0.5, h: 13 };
  const draw = { x: 9, y: 22, w: W - 18, h: 139 };        // drawing area (with room for grid labels)
  const strip = { y: 168, h: 15 };
  const tb = { y: 183, h: H - 183.5 };

  const E = P.utm.map(u => u.E), N = P.utm.map(u => u.N);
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
  s += `<defs><clipPath id="clipDraw"><rect x="${draw.x}" y="${draw.y}" width="${draw.w}" height="${draw.h}"/></clipPath>
    <pattern id="hatch" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.4" stroke="#1f4e79" stroke-width="0.12" opacity="0.35"/></pattern></defs>`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`;
  s += `<rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" fill="none" stroke="#000" stroke-width="0.7"/>`;
  // Header
  s += `<line x1="0.5" y1="${header.h}" x2="${W - 0.5}" y2="${header.h}" stroke="#000" stroke-width="0.35"/>`;
  s += `<text x="4" y="6.2" font-size="4.6" font-weight="700" letter-spacing="0.3">BOUNDARY SURVEY PLAN</text>`;
  s += `<text x="4" y="10.6" font-size="2.5" fill="#333">GNSS perimeter survey · ${esc(survey.project.name || 'Untitled parcel')}</text>`;
  s += `<text x="${W - 4}" y="6.2" font-size="3" text-anchor="end" font-weight="700">${drawingNo(survey)}</text>`;
  s += `<text x="${W - 4}" y="10.6" font-size="2.3" text-anchor="end" fill="#333">Scale 1:${denom.toLocaleString()} on A4</text>`;

  // Grid
  const gStep = niceStep(Math.max(wE, wN), 6);
  s += `<g clip-path="url(#clipDraw)">`;
  for (let e = Math.ceil(e0 / gStep) * gStep; e <= e1; e += gStep) s += `<line x1="${X(e)}" y1="${draw.y}" x2="${X(e)}" y2="${draw.y + draw.h}" stroke="#9fb3c8" stroke-width="0.12" stroke-dasharray="0.8 0.8"/>`;
  for (let n = Math.ceil(n0 / gStep) * gStep; n <= n1; n += gStep) s += `<line x1="${draw.x}" y1="${Y(n)}" x2="${draw.x + draw.w}" y2="${Y(n)}" stroke="#9fb3c8" stroke-width="0.12" stroke-dasharray="0.8 0.8"/>`;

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
  const pp = P.utm.map(u => [X(u.E), Y(u.N)]);
  if (Ad?.corrected_) {
    const rp = Ad.raw.map(st => { const u = toUTM(st.lat, st.lon, P.zone); return [X(u.E), Y(u.N)]; });
    s += `<polygon points="${rp.map(p => p.join(',')).join(' ')}" fill="none" stroke="#6b7785" stroke-width="0.3" stroke-dasharray="1.2 0.8"/>`;
  }
  s += `<polygon points="${pp.map(p => p.join(',')).join(' ')}" fill="url(#hatch)" stroke="#c00000" stroke-width="0.55" stroke-linejoin="round"/>`;
  // Centre of area (not the mean of the corners, which drifts towards closely spaced ones)
  let cA = 0, cx = 0, cy = 0;
  pp.forEach((p, i) => { const q = pp[(i + 1) % pp.length], w = p[0] * q[1] - q[0] * p[1]; cA += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w; });
  cx /= 3 * cA; cy /= 3 * cA;

  // Line annotations: grid bearing + ground distance, placed outside the parcel
  P.lines.forEach((ln, i) => {
    const a = pp[i], b = pp[(i + 1) % pp.length];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - cx) ** 2 + (my - cy) ** 2) { nx = -nx; ny = -ny; }
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    if (len < 7) return;                                    // too short to letter on the plan: see the line schedule
    const fs = len < 14 ? 1.6 : 2.1;
    const o1 = 1.6, o2 = o1 + fs + 0.6;
    const t1 = [mx + nx * o1, my + ny * o1], t2 = len < 14 ? t1 : [mx + nx * o2, my + ny * o2];
    // keep reading order: bearing nearer the line
    if (len >= 14) s += `<text x="${t1[0]}" y="${t1[1]}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${ang.toFixed(2)} ${t1[0]} ${t1[1]})" fill="#000" stroke="#fff" stroke-width="0.7" paint-order="stroke">${fmtBearing(ln.gridBearing)}</text>`;
    s += `<text x="${t2[0]}" y="${t2[1]}" font-size="${fs}" font-weight="700" text-anchor="middle" dominant-baseline="middle" transform="rotate(${ang.toFixed(2)} ${t2[0]} ${t2[1]})" fill="#000" stroke="#fff" stroke-width="0.7" paint-order="stroke">${fmtDist(ln.length, cfg.distUnit)}</text>`;
  });

  // Stations
  pp.forEach((p, i) => {
    const st = survey.stations[i];
    let dx = p[0] - cx, dy = p[1] - cy; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    s += `<circle cx="${p[0]}" cy="${p[1]}" r="0.9" fill="#fff" stroke="#c00000" stroke-width="0.35"/><circle cx="${p[0]}" cy="${p[1]}" r="0.25" fill="#c00000"/>`;
    s += `<text x="${p[0] + dx * 3.6}" y="${p[1] + dy * 3.6}" font-size="2.9" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#c00000" stroke="#fff" stroke-width="0.8" paint-order="stroke">${esc(st.id)}</text>`;
  });

  // Area label: centred in the widest clear band of the parcel
  const spans = y => { const xs = []; pp.forEach((p, i) => { const q = pp[(i + 1) % pp.length]; if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1])); });
    xs.sort((m, n) => m - n); const o = []; for (let i = 0; i + 1 < xs.length; i += 2) o.push([xs[i], xs[i + 1]]); return o; };
  const minY = Math.min(...pp.map(p => p[1])), maxY = Math.max(...pp.map(p => p[1]));
  let lx = cx, ly = cy, best = -Infinity;
  for (let y = minY; y <= maxY; y += (maxY - minY) / 80 || 1) {
    let c = spans(y);
    for (const dy of [-4.5, -2, 2, 4.5]) c = c.flatMap(u => spans(y + dy).map(v => [Math.max(u[0], v[0]), Math.min(u[1], v[1])]).filter(v => v[1] > v[0]));
    for (const [l, r] of c) { const score = r - l - 0.1 * Math.abs(y - cy); if (score > best) { best = score; lx = (l + r) / 2; ly = y; } }
  }
  const prim = cfg.primaryArea;
  s += `<g text-anchor="middle" stroke="#fff" stroke-width="0.9" paint-order="stroke">
    <text x="${lx}" y="${ly - 1.2}" font-size="3.4" font-weight="700" fill="#1f4e79">AREA ${fmtArea(P.area, prim).toUpperCase()}</text>
    <text x="${lx}" y="${ly + 3}" font-size="2.3" fill="#1f4e79">${fmtArea(P.area, 'sqm')} · ${fmtArea(P.area, 'sqft')}</text></g>`;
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

  const barM = niceStep(wE * 0.3, 1.5) * 1, segs = 4, segM = barM / segs;
  const bx = draw.x + 5, by = draw.y + draw.h - 9;
  s += `<rect x="${bx - 2}" y="${by - 5}" width="${barM * k + 14}" height="12" fill="#fff" opacity="0.85"/>`;
  for (let i = 0; i < segs; i++) s += `<rect x="${bx + i * segM * k}" y="${by}" width="${segM * k}" height="1.4" fill="${i % 2 ? '#fff' : '#000'}" stroke="#000" stroke-width="0.2"/>`;
  for (let i = 0; i <= segs; i++) s += `<text x="${bx + i * segM * k}" y="${by + 4}" font-size="1.7" text-anchor="middle">${fmtNum(i * segM, segM < 1 ? 1 : 0)}</text>`;
  s += `<text x="${bx + barM * k + 2}" y="${by + 4}" font-size="1.7">m</text>`;
  s += `<text x="${bx}" y="${by - 1.6}" font-size="1.9" font-weight="700">SCALE 1:${denom.toLocaleString()}</text>`;

  const lg = { x: draw.x + draw.w - 46, y: draw.y + draw.h - 21 };
  s += `<g font-size="1.8"><rect x="${lg.x}" y="${lg.y}" width="44" height="19" fill="#fff" stroke="#000" stroke-width="0.2"/>
    <text x="${lg.x + 2}" y="${lg.y + 3.4}" font-weight="700">LEGEND</text>
    <line x1="${lg.x + 2}" y1="${lg.y + 6.5}" x2="${lg.x + 9}" y2="${lg.y + 6.5}" stroke="#c00000" stroke-width="0.55"/><text x="${lg.x + 11}" y="${lg.y + 7.1}">${Ad?.corrected_ ? "Corrected boundary" : "Surveyed boundary"}</text>
    <circle cx="${lg.x + 5.5}" cy="${lg.y + 10.3}" r="0.9" fill="#fff" stroke="#c00000" stroke-width="0.35"/><text x="${lg.x + 11}" y="${lg.y + 10.9}">GNSS station (averaged)</text>
    <line x1="${lg.x + 2}" y1="${lg.y + 14}" x2="${lg.x + 9}" y2="${lg.y + 14}" stroke="#a0642b" stroke-width="0.3"/><text x="${lg.x + 11}" y="${lg.y + 14.6}">${terrain?.contours ? `Contour (${terrain.contours.interval} m, DEM)` : 'Contours not available'}</text>
    <text x="${lg.x + 2}" y="${lg.y + 17.8}" font-size="1.5" fill="#334">Grid bearings, ground distances. Short lines: see schedule</text></g>`;
  if (Ad?.corrected_) s += `<g font-size="1.8"><rect x="${lg.x}" y="${lg.y - 6}" width="44" height="6" fill="#fff" stroke="#000" stroke-width="0.2"/>
    <line x1="${lg.x + 2}" y1="${lg.y - 3}" x2="${lg.x + 9}" y2="${lg.y - 3}" stroke="#6b7785" stroke-width="0.3" stroke-dasharray="1.2 0.8"/><text x="${lg.x + 11}" y="${lg.y - 2.4}">As measured (GPS only)</text></g>`;

  // Area / summary strip
  const units = cfg.areaUnits.filter(u => u !== prim).slice(0, Ad?.corrected_ ? 3 : 4);
  const cells = [
    [Ad?.corrected_ ? 'CORRECTED AREA' : 'AREA', fmtArea(P.area, prim)],
    ...(Ad?.corrected_ ? [['GPS-ONLY AREA', fmtArea(Ad.Praw.area, prim)]] : []),
    ...units.map(u => [AREA_UNITS[u].label.toUpperCase(), fmtArea(P.area, u)]),
    ['PERIMETER', fmtDist(P.perimeter, cfg.distUnit)],
    ['AREA UNCERTAINTY (95%)', `± ${fmtArea(P.sigmaArea * 1.96, prim)} (${(P.sigmaArea * 1.96 / P.area * 100).toFixed(1)}%)`],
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
  const p = survey.project;
  const rows = [
    [['PROJECT', p.name || '—', 2], ['DRAWING NO.', drawingNo(survey), 1]],
    [['CLIENT / OWNER', p.client || '—', 1], ['LOCATION', p.location || '—', 1], ['SURVEY / PLOT NO.', p.surveyNo || '—', 1]],
    [['DATUM', 'WGS 84 (GNSS)', 1], ['PROJECTION', `UTM Zone ${P.zone}${P.hemi}`, 1], ['INSTRUMENT', instrument(survey), 1]],
    [['DATE OF SURVEY', fmtDate(surveySpan(survey).start), 1], ['TIME OF SURVEY (IST, UTC+05:30)', fmtSpanIST(survey), 2]],
  ];
  const rh = tb.h / rows.length;
  s += `<rect x="0.5" y="${tb.y}" width="${W - 1}" height="${tb.h}" fill="none" stroke="#000" stroke-width="0.35"/>`;
  rows.forEach((row, ri) => {
    const y = tb.y + ri * rh;
    if (ri) s += `<line x1="0.5" y1="${y}" x2="${W - 0.5}" y2="${y}" stroke="#000" stroke-width="0.2"/>`;
    const units = row.reduce((a, c) => a + c[2], 0); let x = 0.5;
    row.forEach(([label, val, span], ci) => {
      const w = (W - 1) * span / units;
      if (ci) s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + rh}" stroke="#000" stroke-width="0.2"/>`;
      if (ri === 0 && ci === 0 && cfg.company) {
        s += `<text x="${x + 2}" y="${y + rh / 2 + 1.5}" font-size="4" font-weight="700">${esc(cfg.company)}</text>`;
      } else {
        s += `<text x="${x + 1.6}" y="${y + 3.4}" font-size="1.6" fill="#445">${esc(label)}</text>`;
        s += `<text x="${x + 1.6}" y="${y + rh - 2.6}" font-size="2.6" font-weight="600">${esc(truncate(val, Math.floor(w / 1.45)))}</text>`;
      }
      x += w;
    });
  });
  if (survey.practice) s += watermarkSVG(W, H);
  s += `</svg>`;
  return { svg: s, denom };
}

function instrument(s) { return s.practice ? 'Simulated GPS (practice)' : `${s.device || 'Smartphone'} GNSS (consumer grade)`; }
function deviceText(s) { const d = s.practice ? 'GPS simulator (practice mode)' : (s.device || 'smartphone'); return (/^[aeiouAEIOU]/.test(d) ? 'an ' : 'a ') + d; }
function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function watermarkSVG(W, H) {
  return `<text x="${W / 2}" y="${H / 2}" font-size="13" font-weight="800" fill="#c00000" opacity="0.13" text-anchor="middle" transform="rotate(-35 ${W / 2} ${H / 2})">PRACTICE · SIMULATED GPS</text>`;
}

// ---------- Schedules ----------
const medianAcc = st => { const a = st.map(x => x.acc).sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : 0; };

export function buildReport(survey, P, terrain, cfg, Ad) {
  const { svg, denom } = planSVG(survey, P, terrain, cfg, Ad);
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

  let h = `<div class="page plan-page">${svg}</div>`;
  h += `<div class="page sched">${survey.practice ? '<div class="wm">PRACTICE · SIMULATED GPS</div>' : ''}`;
  h += head('SURVEY SCHEDULES');

  h += `<h3>1. Station coordinate schedule</h3>
  <table class="tbl"><thead><tr><th>Stn</th><th>Latitude</th><th>Longitude</th><th>Easting (m)</th><th>Northing (m)</th><th>Elev. (m)</th><th>Int. angle</th><th>±95% (m)</th><th>Obs.</th></tr></thead><tbody>`;
  st.forEach((s, i) => {
    const u = P.utm[i];
    const elev = dem ? fmtNum(dem[i], 1) : s.alt != null ? fmtNum(s.alt, 1) + '*' : '—';
    h += `<tr><td class="c b">${esc(s.id)}</td><td>${fmtLatLonDMS(s.lat, true)}<small>${s.lat.toFixed(7)}</small></td><td>${fmtLatLonDMS(s.lon, false)}<small>${s.lon.toFixed(7)}</small></td>
      <td class="r">${fmtNum(u.E, 2)}</td><td class="r">${fmtNum(u.N, 2)}</td><td class="r">${elev}</td><td class="r">${fmtAngle(P.angles[i])}</td>
      <td class="r">${fmtNum(r95(s), 1)}${s.weak ? ' ⚠' : ''}</td><td class="r">${s.added ? '—' : s.n || 1}</td></tr>`;
  });
  h += `</tbody><tfoot><tr><td colspan="6" class="r">Sum of interior angles</td><td class="r">${fmtAngle(P.angleSum)}</td><td colspan="2" class="l">theory ${fmtAngle(P.angleSumTheory)}</td></tr></tfoot></table>
  <p class="note">Elevations: ${dem ? 'from public digital elevation model (DEM) at each station' : '* GNSS-derived height (low accuracy, ±10 m or worse)'}. ±95% = horizontal position uncertainty at 95% confidence derived from device-reported accuracy.</p>`;

  h += `<div class="${P.lines.length <= 36 ? 'keep' : ''}"><h3>2. Boundary line schedule</h3>
  <table class="tbl"><thead><tr><th>Line</th><th>Grid bearing (WCB)</th><th>True bearing</th><th>Ground distance (m)</th><th>Ground distance (ft)</th><th>Grid distance (m)</th></tr></thead><tbody>`;
  P.lines.forEach(l => {
    h += `<tr><td class="c b">${esc(l.from)}–${esc(l.to)}</td><td class="c">${fmtBearing(l.gridBearing)}</td><td class="c">${fmtBearing(l.bearing)}</td>
      <td class="r b">${fmtNum(l.length, 2)}</td><td class="r">${fmtNum(l.length / FT, 2)}</td><td class="r">${fmtNum(l.gridLength, 2)}</td></tr>`;
  });
  h += `</tbody><tfoot><tr><td colspan="3" class="r">Perimeter</td><td class="r b">${fmtNum(P.perimeter, 2)}</td><td class="r">${fmtNum(P.perimeter / FT, 2)}</td><td></td></tr></tfoot></table></div>`;

  h += `<div class="two"><div><h3>3. Area statement</h3><table class="tbl"><tbody>`;
  ['sqm', 'ha', 'acre', 'sqft', 'sqyd', 'cent', 'gunta'].forEach(u => {
    h += `<tr><td>${AREA_UNITS[u].label}</td><td class="r ${u === cfg.primaryArea ? 'b' : ''}">${fmtNum(areaIn(P.area, u), u === 'ha' || u === 'acre' ? 4 : 2)}</td></tr>`;
  });
  h += `<tr><td>Uncertainty (95%)</td><td class="r">± ${fmtNum(P.sigmaArea * 1.96, 1)} m² (${(P.sigmaArea * 1.96 / P.area * 100).toFixed(2)}%)</td></tr></tbody></table></div>`;

  h += `<div><h3>4. Survey quality</h3><table class="tbl kv"><tbody>
    <tr><td>Method</td><td>${survey.method === 'walk' ? 'Continuous boundary walk, simplified' : 'Static occupation of each corner, averaged'}</td></tr>
    <tr><td>Stations / observations</td><td>${st.length} / ${totalReadings}</td></tr>
    ${survey.method !== 'walk' ? `<tr><td>Occupation time</td><td>${survey.cornerSeconds || '—'} s per station</td></tr>` : ''}
    <tr><td>Device accuracy (median)</td><td>± ${fmtNum(medAcc, 1)} m</td></tr>
    <tr><td>Mean scatter of readings</td><td>${fmtNum(avgScatter, 2)} m RMS</td></tr>
    <tr><td>Closure check</td><td>${closure ? `${fmtNum(closure.dist, 2)} m at ${esc(st[0].id)} · 1 : ${Math.round(P.perimeter / Math.max(closure.dist, 0.01)).toLocaleString()}` : survey.method === 'walk' && survey.walkGap != null ? `start–end gap ${fmtNum(survey.walkGap, 2)} m` : 'not observed'}</td></tr>
    <tr><td>Geometry check</td><td>${P.selfIntersecting ? '⚠ boundary lines cross' : 'Simple polygon (no crossing lines)'}</td></tr>
    ${weak.length ? `<tr><td>Weak stations</td><td>⚠ ${weak.join(', ')} (fewer readings than planned)</td></tr>` : ''}
    <tr><td>Date and time of survey</td><td>${fmtDate(surveySpan(survey).start)}, ${fmtSpanIST(survey)}</td></tr>
  </tbody></table></div></div>`;

  let sec = 5;
  if (Ad?.corrected_) {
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
    <li>Coordinates are WGS 84 geographic, observed with the GNSS receiver of ${esc(deviceText(survey))} on ${fmtDate(surveySpan(survey).start)}. Grid coordinates are UTM Zone ${P.zone}${P.hemi} (scale factor at parcel ${P.scaleFactor.toFixed(6)}).</li>
    <li>Plan bearings are grid bearings (whole-circle, clockwise from grid north). True north is ${fmtAngle(Math.abs(P.convergence))} ${-P.convergence >= 0 ? 'east' : 'west'} of grid north at the parcel centre.</li>
    <li>Distances are ground (ellipsoidal) distances computed by Vincenty's inverse formula on the WGS 84 ellipsoid. Area is computed by the coordinate method on a transverse Mercator projection centred on the parcel (scale 1.0), equal to the ellipsoidal area.</li>
    <li>Position accuracy is that of consumer-grade GNSS (median device-reported accuracy ±${fmtNum(medianAcc(Ad ? Ad.raw : survey.stations), 1)} m during this survey). Each station is a weighted mean of repeated readings with outliers rejected; the stated uncertainties are derived from device-reported accuracy and propagated to the area.</li>
    ${terrain ? '<li>Contours and elevations are derived from a public digital elevation model, not field-observed levels, and are indicative only.</li>' : ''}
    <li>This plan is a measurement record. It is not a cadastral or legal boundary survey and does not establish title. Where legal boundaries or precise dimensions are required, a licensed surveyor using survey-grade (RTK/total station) equipment should verify.</li>
    ${Ad?.corrected_ ? '<li>The plan and schedules show the corrected survey. The uncorrected GNSS boundary is drawn dashed for comparison; both areas are stated in the corrections section.</li>' : ''}
    ${survey.project.notes ? `<li>Field notes: ${esc(survey.project.notes)}</li>` : ''}
  </ol>`;

  h += `<div class="cert"><div><span>Date of survey</span><b>${fmtDate(surveySpan(survey).start)}</b></div><div><span>Time of survey (IST, UTC+05:30)</span><b>${fmtSpanIST(survey)}</b></div></div>`;
  h += `<div class="foot">Generated by Land Survey (offline web app) · ${fmtDateTime(Date.now())} · Plan scale 1:${denom.toLocaleString()} when printed on A4 at 100%</div>`;
  h += `</div></div>`;
  return h;
}

function median(a) { const s = [...a].filter(v => v != null).sort((x, y) => x - y); if (!s.length) return 0; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
export { quickDist };
