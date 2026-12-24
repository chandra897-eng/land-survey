// Several surveyed blocks as one land: each block with its height, one plan, and a link that carries the whole survey.
import * as G from './geo.js';
import { describe, isInside } from './features.js';
import { LINE_W, drawSymbol, lineSVG, areaSVG, lookOf, highOf } from './symbols.js';
import { fmtTape, fmtArea, fmtDist, plotLocation } from './report.js';
import { cleanSurvey } from './store.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const MAX_BLOCKS = 12, MAX_APART = 1500;      // metres from end to end that one drawing can still show
export const blockName = (p, i) => p.sc.project.name || `Block ${i + 1}`;
const short = m => fmtTape(Math.abs(m)).replace(/ 0(\.0)? in$/, '').replace(/^0 ft (?=.)/, '');
export const levelText = m => m == null ? 'Not given' : Math.abs(m) < .003 ? 'Zero level' : `${short(m)} ${m > 0 ? 'above' : 'below'}`;

// Blocks that lie inside another one are part of its area and are not added again
export function totals(parts) {
  const inn = parts.map((p, i) => parts.findIndex((q, j) => j !== i && q.P.area > p.P.area && p.sc.stations.every(s => isInside(s, q.sc.stations))));
  return { inside: inn, area: parts.reduce((a, p, i) => a + (inn[i] < 0 ? p.P.area : 0), 0) };
}
export function apart(list) {                       // greatest distance across all the corners
  const st = list.flat(), pl = G.localPlane(st), q = st.map(p => pl.project(p.lat, p.lon)), r = k => Math.max(...q.map(p => p[k])) - Math.min(...q.map(p => p[k]));
  return Math.hypot(r('x'), r('y'));
}
// Stairs, with the blocks at their two ends
export function stairs(parts) {
  const near = p => { let best = null; parts.forEach((b, i) => { const d = isInside(p, b.sc.stations) ? 0 : Math.min(...G.outline(b.sc.stations).map((a, k, r) => { const c = r[(k + 1) % r.length], pl = G.localPlane([a, c]), A = pl.project(a.lat, a.lon), B = pl.project(c.lat, c.lon), P = pl.project(p.lat, p.lon), dx = B.x - A.x, dy = B.y - A.y, t = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(P.x - A.x - dx * t, P.y - A.y - dy * t); })); if (!best || d < best.d) best = { i, d }; }); return best && best.d < 8 ? best.i : -1; };
  return parts.flatMap(p => describe(p.sc).filter(o => o.f.type === 'steps').map(o => {
    const a = near(o.pts[0]), b = near(o.pts.at(-1)), up = a >= 0 && b >= 0 && a !== b && parts[a].level != null && parts[b].level != null ? Math.abs(parts[a].level - parts[b].level) : null;
    return { o, a, b, up };
  }));
}

// ---------- The joined plan ----------
const SCALES = [100, 200, 250, 500, 1000, 1250, 1500, 2000, 2500, 5000, 10000, 20000];
const TINT = ['#dcebd0', '#fbe3c8', '#d6e6f5', '#f3d9e6', '#e9e2f6', '#f6efbf'];
export function joinedPlan(name, parts, cfg) {
  const W = 172, H = 240, D = { x: 5, y: 17, w: 162, h: 118 }, st = parts.flatMap(p => p.sc.stations), pl = G.localPlane(st), pr = p => { const q = pl.project(p.lat, p.lon); return [q.x, q.y]; };
  const flights = stairs(parts), all = [...parts.flatMap(p => G.outline(p.sc.stations)), ...flights.flatMap(f => f.o.pts)].map(pr), lo = k => Math.min(...all.map(p => p[k])), hi = k => Math.max(...all.map(p => p[k]));
  const scale = SCALES.find(s => (hi(0) - lo(0)) * 1000 / s < D.w - 34 && (hi(1) - lo(1)) * 1000 / s < D.h - 26) || SCALES.at(-1), k = 1000 / scale, mx = (lo(0) + hi(0)) / 2, my = (lo(1) + hi(1)) / 2, T = p => { const q = pr(p); return [D.x + D.w / 2 + (q[0] - mx) * k, D.y + D.h / 2 + 3 - (q[1] - my) * k]; };
  const path = (q, o) => `<polygon points="${q.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ')}" ${o}/>`, { inside, area } = totals(parts);
  let s = '', names = ''; const put = [];
  const order = parts.map((_, i) => i).sort((a, b) => parts[b].P.area - parts[a].P.area);
  order.forEach(i => { s += path(G.outline(parts[i].sc.stations).map(T), `fill="${TINT[i % 6]}" stroke="none"`); });
  parts.forEach(p => { const rank = { poly: 0, line: 1, rect: 2, round: 3 };
    describe(p.sc).sort((a, b) => rank[a.t.geom] - rank[b.t.geom] || (a.f.type === 'steps') - (b.f.type === 'steps')).forEach(o => {
      if (o.pts) { const q = o.pts.map(T); s += o.t.geom === 'poly' ? areaSVG(o.f.type, q) : lineSVG(o.f.type, q, o.wide ? Math.max(.4, o.wide * k / LINE_W[o.f.type]) : 1, o.f.type === 'bund' ? highOf(o.f) : o.f.flow ?? 1); return; }
      const c = T(o.c), g = Math.max(1, 2.6 / (Math.max(o.w, o.l) * k)); let rot = 0; if (o.ring) { const a = (o.f.rot ?? 180) * Math.PI / 180, q = T(G.offsetLatLon(o.c.lat, o.c.lon, Math.sin(a) * 10, Math.cos(a) * 10)); rot = Math.atan2(c[0] - q[0], q[1] - c[1]) * 180 / Math.PI; }
      s += `<g transform="translate(${c[0].toFixed(2)} ${c[1].toFixed(2)}) rotate(${rot.toFixed(1)}) scale(${(k * g).toFixed(4)})">${drawSymbol(lookOf(o.f), o.w, o.l, o.f.shape)}</g>`; }); });
  order.forEach(i => { s += path(G.outline(parts[i].sc.stations).map(T), 'fill="none" stroke="#c00000" stroke-width=".55" stroke-linejoin="round"'); });
  // Each block gets its number in a circle, and its name beside it where there is room. All names stand in the table.
  const rects = parts.map(p => { const q = G.outline(p.sc.stations).map(T), a = q.map(v => v[0]), b = q.map(v => v[1]); return [Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)]; }), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], inBox = a => a[0] > D.x + 1 && a[2] < D.x + D.w - 1 && a[1] > D.y + 1 && a[3] < D.y + D.h - 1, dot = (x, y) => [x - 3, y - 3, x + 3, y + 3];
  put.push([W - 21, D.y, W - 5, D.y + 21], [5, D.y + D.h - 11, 22 + 40, D.y + D.h]);
  const spots = parts.map((p, i) => { const b = rects[i], my = (b[1] + b[3]) / 2; let at = T(plotLocation(p.sc.stations)); if (b[2] - b[0] < 45) { const free = [[b[2] + 4, my], [b[0] - 4, my]].find(q => inBox(dot(...q)) && !rects.some((r, j) => j !== i && hit(dot(...q), r)) && !put.some(r => hit(dot(...q), r))); if (free) at = free; } put.push(dot(...at)); return at; });
  parts.forEach((p, i) => {
    const [x, y] = spots[i], t = blockName(p, i).slice(0, 28), h = p.level == null ? '' : levelText(p.level), w = Math.max(t.length * 1.5, h.length * 1.35) + 3;
    const box = [[x + 4, y - 3.4], [x - 4 - w, y - 3.4], [x - w / 2, y + 3.6], [x - w / 2, y - 10.4]].map(([a, b]) => [a, b, a + w, b + 6.8]).find(b => inBox(b) && !put.some(q => hit(b, q)) && !rects.some((r, j) => (j !== i || r[2] - r[0] < 45) && hit(b, r)));
    if (box) { const [bx, by] = box; put.push(box); names += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="6.8" fill="#fff" fill-opacity=".9" stroke="#8a97a5" stroke-width=".15"/><text x="${(bx + 1.5).toFixed(1)}" y="${(by + (h ? 2.9 : 4.2)).toFixed(1)}" font-size="2.6" font-weight="700">${esc(t)}</text>${h ? `<text x="${(bx + 1.5).toFixed(1)}" y="${(by + 5.8).toFixed(1)}" font-size="2.3" fill="#334">${h}</text>` : ''}`; }
    names += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.7" fill="#1b2a41"/><text x="${x.toFixed(1)}" y="${(y + 1.1).toFixed(1)}" font-size="${i > 8 ? 2.6 : 3.1}" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text>`;
  });
  const bar = [5, 10, 20, 25, 50, 100, 200, 500].find(m => m * k > 24) || 1000, unit = cfg.primaryArea, sq = m => fmtArea(m, 'sqft');
  const cols = [8, 16, 66, 95, 122, 149], th = ['No.', 'Block', 'Height', 'Area', 'Area', 'Perimeter'], y0 = 146, rh = Math.min(6.6, 72 / (parts.length + 2));
  const row = (c, y, b) => c.map((t, j) => `<text x="${cols[j]}" y="${(y + rh / 2 + .9).toFixed(1)}" font-size="2.45" ${b ? 'font-weight="700"' : ''}>${esc(t)}</text>`).join('');
  let y = y0; let tb = `<rect x="5" y="${y}" width="162" height="${rh}" fill="#1b2a41"/>` + th.map((t, j) => `<text x="${cols[j]}" y="${(y + rh / 2 + .9).toFixed(1)}" font-size="2.45" font-weight="700" fill="#fff">${t}</text>`).join('');
  parts.forEach((p, i) => { y += rh; tb += `<rect x="5" y="${y.toFixed(1)}" width="162" height="${rh}" fill="${i % 2 ? '#fff' : '#f2f6fa'}" stroke="#8a97a5" stroke-width=".15"/>` + row([`${i + 1}`, blockName(p, i).slice(0, 32) + (inside[i] >= 0 ? ` (in ${inside[i] + 1})` : ''), levelText(p.level), fmtArea(p.P.area, unit), sq(p.P.area), fmtDist(p.P.perimeter, cfg.distUnit)], y); });
  y += rh; tb += `<rect x="5" y="${y.toFixed(1)}" width="162" height="${rh}" fill="#e3ebf3" stroke="#8a97a5" stroke-width=".15"/>` + row(['', 'Total', '', fmtArea(area, unit), sq(area), ''], y, true); y += rh + 6;
  const notes = [...flights.slice(0, 6).map(f => { const at = i => i < 0 ? '' : `block ${i + 1}`; return `Stairs${f.a >= 0 && f.b >= 0 && f.a !== f.b ? ` between ${at(f.a)} and ${at(f.b)}` : ''}: ${[f.o.f.n && `${f.o.f.n} steps`, `${fmtTape(f.o.length)} long`, f.up && `${short(f.up)} difference in height`].filter(Boolean).join(', ')}`; }),
    parts.some(p => p.level != null) ? 'Heights of the blocks are measured on site from one chosen zero level.' : '', inside.some(i => i >= 0) ? 'A block that lies inside another one is not added to the total again.' : '', 'Each block has its own boundary plan and schedules on the following sheets.'].filter(Boolean);
  return `<svg class="plan-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Helvetica, Arial, sans-serif"><defs><clipPath id="clipJoin"><rect x="${D.x}" y="${D.y}" width="${D.w}" height="${D.h}"/></clipPath></defs><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" fill="#fff" stroke="#000" stroke-width=".7"/><line x1=".5" y1="13.5" x2="${W - .5}" y2="13.5" stroke="#000" stroke-width=".35"/>
    <text x="4" y="6.3" font-size="4.4" font-weight="700" letter-spacing=".25">JOINED LAND PLAN</text><text x="4" y="11" font-size="2.5" fill="#334">${esc(name.slice(0, 60))} · ${parts.length} blocks</text><text x="${W - 4}" y="11" font-size="2.5" text-anchor="end" fill="#334">Scale 1:${scale.toLocaleString()} on A4</text>
    <rect x="${D.x}" y="${D.y}" width="${D.w}" height="${D.h}" fill="#fff" stroke="#000" stroke-width=".25"/><g clip-path="url(#clipJoin)">${s}${names}</g>
    <g transform="translate(${W - 13} ${D.y + 13})"><circle r="6.4" fill="#fff" stroke="#1b2a41" stroke-width=".3"/><path d="M0-5L2 4.2L0 2.8L-2 4.2Z" fill="#c4201a"/><text y="-7.4" font-size="3" font-weight="700" text-anchor="middle">N</text></g>
    <g transform="translate(9 ${D.y + D.h - 5})"><rect x="-2" y="-5" width="${(bar * k + 14).toFixed(1)}" height="8.4" fill="#fff"/><rect width="${(bar * k / 2).toFixed(2)}" height="1.6" fill="#000"/><rect width="${(bar * k).toFixed(2)}" height="1.6" fill="none" stroke="#000" stroke-width=".25"/><text y="-1.2" font-size="2.2">0</text><text x="${(bar * k).toFixed(2)}" y="-1.2" font-size="2.2" text-anchor="middle">${bar} m (${Math.round(bar / G.FT)} ft)</text></g>
    ${tb}${notes.slice(0, Math.max(1, Math.floor((236 - y) / 4) + 1)).map((t, i) => `<text x="6" y="${(y + i * 4).toFixed(1)}" font-size="2.35" fill="#334">${esc(t)}</text>`).join('')}
    ${parts.some(p => p.sc.practice) ? `<text x="${W / 2}" y="${H / 2}" font-size="13" font-weight="800" fill="#c00000" opacity=".13" text-anchor="middle" transform="rotate(-35 ${W / 2} ${H / 2})">PRACTICE · SIMULATED GPS</text>` : ''}</svg>`;
}
export function joinedView(name, parts, v) {
  const W = 172, H = 240, w = 164, h = w * v.h / v.w, rows = [...parts.map((p, i) => [`Block ${i + 1}: ${blockName(p, i).slice(0, 26)}`, `${levelText(p.level)}, ${fmtArea(p.P.area, 'sqft')}`]), ['Heights in the picture', `${v.ex > 1 ? `Drawn ${v.ex} times larger` : 'True to scale'}${v.edge ? `; edges and banks ${v.edge} times` : ''}`]], top = 20 + h + 5, rh = Math.min(7.4, 62 / rows.length);
  return `<svg class="plan-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Helvetica, Arial, sans-serif"><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" fill="#fff" stroke="#000" stroke-width=".7"/><line x1=".5" y1="13.5" x2="${W - .5}" y2="13.5" stroke="#000" stroke-width=".35"/>
    <text x="4" y="6.3" font-size="4.4" font-weight="700" letter-spacing=".25">TOPOGRAPHIC VIEW</text><text x="4" y="11" font-size="2.5" fill="#334">All blocks in 3D · ${esc(name.slice(0, 60))}</text><text x="${W - 4}" y="11" font-size="2.5" text-anchor="end" fill="#334">Not to scale</text><image href="${v.url}" x="4" y="17" width="${w}" height="${h}"/>
    ${rows.map(([a, b], i) => `<rect x="9" y="${(top + i * rh).toFixed(1)}" width="${W - 18}" height="${rh}" fill="${i % 2 ? '#fff' : '#f2f6fa'}" stroke="#8a97a5" stroke-width=".2"/><text x="12" y="${(top + (i + .5) * rh + .9).toFixed(1)}" font-size="2.6" fill="#334">${esc(a)}</text><text x="78" y="${(top + (i + .5) * rh + .9).toFixed(1)}" font-size="2.6" font-weight="700">${esc(b)}</text>`).join('')}
    <text x="9" y="${(top + rows.length * rh + 5).toFixed(1)}" font-size="2.1" fill="#334">Red lines: surveyed boundaries. Heights of the blocks are as measured on site; the ground around them comes from a public elevation model and is indicative only.</text>
    <text x="9" y="${(top + rows.length * rh + 8.6).toFixed(1)}" font-size="2.1" fill="#334">${v.hasPhoto ? 'Ground picture: Esri, Maxar, Earthstar Geographics.' : ''}</text></svg>`;
}

// ---------- The link: the survey itself is packed behind the # sign, which browsers never send to a server ----------
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const LIMIT = 4e6;
async function pump(bytes, stream) {
  const rd = new Blob([bytes]).stream().pipeThrough(stream).getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > LIMIT) { rd.cancel(); throw new Error('too large'); } out.push(value); }
  const u = new Uint8Array(n); let at = 0; out.forEach(c => { u.set(c, at); at += c.length; }); return u;
}
function slim(s, people) {
  const c = JSON.parse(JSON.stringify(s, (k, v) => k === 'track' ? [] : (k === 'lat' || k === 'lon') && typeof v === 'number' ? +v.toFixed(9) : v));
  delete c.fence; if (!people) { const { name, location } = c.project || {}; c.project = { name, location }; delete c.beside; delete c.besideAt; }
  return c;
}
export async function packLink(base, name, blocks, units, people = true) {       // blocks: [{ s, level }]
  const text = new TextEncoder().encode(JSON.stringify({ v: 1, name, units, blocks: blocks.map(b => ({ level: b.level ?? null, s: slim(b.s, people) })) }));
  return `${base}#v=${typeof CompressionStream === 'function' ? '1' + b64(await pump(text, new CompressionStream('deflate'))) : '0' + b64(text)}`;
}
export async function readLink(hash) {
  const t = /^#v=([01])([\w-]+)$/.exec(hash); if (!t) return null;
  const raw = unb64(t[2]), d = JSON.parse(new TextDecoder().decode(t[1] === '1' ? await pump(raw, new DecompressionStream('deflate')) : raw)), num = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000;
  const blocks = (Array.isArray(d?.blocks) ? d.blocks.slice(0, MAX_BLOCKS) : []).map(b => ({ s: cleanSurvey(b?.s), level: num(b?.level) ? b.level : null })).filter(b => b.s && b.s.stations.length > 2 && b.s.stations.length < 2000);
  if (!blocks.length) throw new Error('empty'); const u = d.units || {}, area = k => Object.hasOwn(G.AREA_UNITS, k);
  return { name: String(d.name ?? '').slice(0, 80), blocks, units: { distUnit: u.distUnit === 'ft' ? 'ft' : 'm', tapeUnit: u.tapeUnit === 'm' ? 'm' : 'ft', ...(area(u.primaryArea) ? { primaryArea: u.primaryArea } : {}), ...(Array.isArray(u.areaUnits) && u.areaUnits.every(area) && u.areaUnits.length ? { areaUnits: u.areaUnits } : {}) } };
}
