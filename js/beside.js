// What lies next to each side of the land: the owner, a road, water... Kept in survey.beside, by the corner a side starts at.
import * as G from './geo.js';

export const NEXT_TO = { owner: 'Someone’s land', road: 'Road', path: 'Path or lane', water: 'Stream, canal or trench', govt: 'Government land', forest: 'Forest', same: 'My other land' };
const PLAIN = { road: 'Road', path: 'Path', water: 'Water channel', govt: 'Government land', forest: 'Forest', same: 'Same owner' };
const WIND = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// "Land of Gopalakrishna"; a name typed as "Gopalakrishna Property" stays as it is.
export const nextName = e => !e ? '' : e.name ? (e.kind === 'owner' && !/propert|land|estate|farm|plot|house|temple/i.test(e.name) ? `Land of ${e.name}` : e.name) : e.kind === 'owner' ? 'Neighbour’s land' : PLAIN[e.kind];
export const nextNo = e => e?.no ? `${/[a-z]{2}/i.test(e.no) ? '' : 'Sy. No. '}${e.no}` : '';

// Sides from corner to corner. A curved side counts as one.
export function corners(st) {
  const c = st.map((_, i) => i).filter(i => !st[i].curve); if (c.length < 2) return [];
  return c.map((i, j) => { const k = c[(j + 1) % c.length], sides = []; for (let q = i; q !== k; q = (q + 1) % st.length) sides.push(q); return { a: st[i].id, b: st[k].id, sides }; });
}
export function sideLine(sides, st) { const ring = G.outline(st); return [...sides.flatMap(k => ring.filter(p => p.side === k)), st[(sides.at(-1) + 1) % st.length]]; }
const lengthOf = pts => pts.slice(1).reduce((s, p, i) => s + G.inverse(pts[i].lat, pts[i].lon, p.lat, p.lon).s, 0);
// Outward direction of a run of sides, as a compass bearing
export function facing(sides, st) {
  const pl = G.localPlane(st), xy = st.map(p => pl.project(p.lat, p.lon)), ccw = G.shoelace(xy) > 0 ? 1 : -1, a = xy[sides[0]], b = xy[(sides.at(-1) + 1) % st.length];
  return G.norm360(Math.atan2((b.y - a.y) * ccw, -(b.x - a.x) * ccw) * 180 / Math.PI);
}
export const wind = az => WIND[Math.round(az / 45) % 8];

// Sides that follow each other and have the same neighbour, joined into one run: [{ a, b, sides, e, length, dir }]
export function nextTo(survey, all = false) {
  const st = survey.stations, out = [];
  corners(st).forEach(c => { const e = survey.beside?.[c.a] || null, q = out.at(-1); if (q && e && JSON.stringify(q.e) === JSON.stringify(e)) { q.b = c.b; q.sides.push(...c.sides); } else out.push({ ...c, sides: [...c.sides], e }); });
  if (out.length > 1 && out[0].e && JSON.stringify(out[0].e) === JSON.stringify(out.at(-1).e)) { const l = out.pop(); out[0].a = l.a; out[0].sides.unshift(...l.sides); }
  return out.filter(g => all || g.e).map(g => ({ ...g, at: g.e && survey.besideAt?.[g.a] || null, name: g.a === g.b ? 'All sides' : `${g.a}–${g.b}`, length: lengthOf(sideLine(g.sides, st)), dir: g.a === g.b ? '' : wind(facing(g.sides, st)) }));
}
// North, south, east and west as land papers state them, worked out from the sides
export function fourSides(survey) {
  const st = survey.stations, out = {};
  const C = corners(st).map(c => ({ az: facing(c.sides, st), e: survey.beside?.[c.a] })), far = (c, i) => Math.abs((c.az - i * 90 + 540) % 360 - 180);
  ['north', 'east', 'south', 'west'].forEach((k, i) => { let on = C.filter(c => far(c, i) <= 45); if (!on.length) on = C.filter(c => far(c, i) <= 65).sort((a, b) => far(a, i) - far(b, i)).slice(0, 1);      // a side facing south-east also closes the east
    on.forEach(({ e }) => { if (!e) return; const t = [nextName(e), nextNo(e)].filter(Boolean).join(', '); (out[k] ||= []).includes(t) || out[k].push(t); }); });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('; ')]));
}

// The same as sentences, by the compass: "North side of the property (A–B) belongs to Pandu, Sy. No. 14."
export function sideWords(survey) {
  const st = survey.stations, C = corners(st).map(c => ({ ...c, az: facing(c.sides, st), e: survey.beside?.[c.a] })), far = (c, i) => Math.abs((c.az - i * 90 + 540) % 360 - 180), p = survey.project || {};
  const IS = { road: 'is a road', path: 'is a path', water: 'is a water channel', govt: 'is government land', forest: 'is forest', same: 'is other land of the same owner' };
  const say = e => e.kind !== 'owner' ? IS[e.kind] + (e.name && e.name.toLowerCase() !== PLAIN[e.kind].toLowerCase() ? ` (${e.name})` : '') + (e.no ? `, ${nextNo(e)}` : '') : e.name ? `belongs to ${e.name.replace(/^land of /i, '')}${e.no ? `, ${nextNo(e)}` : ''}` : e.no ? `belongs to the owner of ${nextNo(e)}` : 'belongs to a neighbour';
  return ['North', 'East', 'South', 'West'].map((k, i) => {
    if (p[k.toLowerCase()]) return `${k} side of the property: ${p[k.toLowerCase()]}`;
    let on = C.filter(c => far(c, i) <= 45); if (!on.length) on = C.filter(c => far(c, i) <= 65).sort((a, b) => far(a, i) - far(b, i)).slice(0, 1);
    const by = []; on.filter(c => c.e).forEach(c => { const t = say(c.e), q = by.find(x => x.t === t), l = q?.n.at(-1); if (!q) by.push({ t, n: [[c.a, c.b]] }); else if (l[1] === c.a) l[1] = c.b; else if (q.n[0][0] === c.b) q.n[0][0] = c.a; else q.n.push([c.a, c.b]); });
    if (!by.length) return ''; const names = x => x.n.map(v => v.join('–')).join(', ');
    return by.length === 1 ? `${k} side of the property (${names(by[0])}) ${by[0].t}` : `${k} side of the property ${by.map((x, j) => `${j && x.t.startsWith('belongs to ') && by[j - 1].t.startsWith('belongs to ') ? x.t.slice(11) : x.t} (${names(x)})`).join(' and ')}`;
  }).filter(Boolean);
}

// Small drawing of the plot with some sides marked, so it is clear which side is meant
export function plotSketch(st, hot, colour = '#f08a00') {
  const pl = G.localPlane(st), ring = G.outline(st), q = ring.map(p => pl.project(p.lat, p.lon)), xs = q.map(p => p.x), ys = q.map(p => p.y), W = 280, H = 170, m = 26;
  const k = Math.min((W - 2 * m) / Math.max(1, Math.max(...xs) - Math.min(...xs)), (H - 2 * m) / Math.max(1, Math.max(...ys) - Math.min(...ys))), cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const at = p => { const u = pl.project(p.lat, p.lon); return [W / 2 + (u.x - cx) * k, H / 2 - (u.y - cy) * k]; }, d = a => 'M' + a.map(p => at(p).map(v => v.toFixed(1)).join(' ')).join('L');
  return `<svg class="plot-sketch" viewBox="0 0 ${W} ${H}" role="img" aria-label="The plot with the side marked"><path d="${d(ring)}Z" fill="#e4f1e9" stroke="#c2413b" stroke-width="2.2" stroke-linejoin="round"/>
    ${hot.length ? `<path d="${d(sideLine(hot, st))}" fill="none" stroke="${colour}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    ${st.filter(p => !p.curve).map(p => { const [x, y] = at(p), dx = x - W / 2, dy = y - H / 2, L = Math.hypot(dx, dy) || 1; return `<circle cx="${x}" cy="${y}" r="3" fill="#c2413b"/><text x="${x + dx / L * 13}" y="${y + dy / L * 13}" font-size="13" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#14202e">${esc(p.id)}</text>`; }).join('')}
    <path d="M${W - 14} 30V8M${W - 19} 15L${W - 14} 7L${W - 9} 15" fill="none" stroke="#14202e" stroke-width="2"/><text x="${W - 14}" y="42" font-size="11" font-weight="700" text-anchor="middle" fill="#14202e">N</text></svg>`;
}

// Goes round the land and asks, side by side. Returns true when the last side was reached.
export async function askNeighbours(s, st, { modal, save, fmtLen, from }) {
  const C = corners(st); if (!C.length) return false;
  s.beside = s.beside || {};
  let i = Math.max(0, C.findIndex(c => c.a === from)); const first = i, trail = [];
  while (i < C.length) {
    const c = C[i], e = s.beside[c.a] || { kind: 'owner', name: '', no: '' }, known = !!s.beside[c.a];
    let far = i; while (known && far + 1 < C.length && JSON.stringify(s.beside[C[far + 1].a]) === JSON.stringify(e)) far++;
    const run = k => C.slice(i, k + 1).flatMap(x => x.sides), used = [...new Set(Object.values(s.beside).map(x => x.name).filter(Boolean))];
    let got = null;
    const say = m => { nextMsg().hidden = false; nextMsg().textContent = m; return false; }, el = id => document.getElementById(id), nextMsg = () => el('nMsg');
    const check = () => { const v = { kind: el('nKind').value, name: el('nName').value.trim(), no: el('nNo').value.trim() };
      if (v.kind === 'owner' && !v.name && !v.no) return say('Enter the owner’s name or the plot number. If you do not know, tap Not known.'); got = v; return true; };
    const p = modal(`<div class="step-k">Side ${i + 1} of ${C.length}</div><h3>What is next to side <span id="nSide"></span>?</h3><div id="nPic"></div><p class="hint" id="nDir" style="margin:2px 0 8px"></p>
      <label>Next to it is<select id="nKind">${Object.entries(NEXT_TO).map(([k, t]) => `<option value="${k}" ${k === e.kind ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label><span id="nLab"></span><input id="nName" list="nUsed" value="${esc(e.name)}" autocomplete="off"></label><datalist id="nUsed">${used.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <label>Its plot or survey number<input id="nNo" value="${esc(e.no)}" autocomplete="off"></label>
      ${i + 1 < C.length ? `<label>The same all the way to corner<select id="nTo">${C.slice(i).map((x, k) => `<option value="${i + k}" ${i + k === far ? 'selected' : ''}>${esc(x.b)}${k ? '' : ' (this side only)'}</option>`).join('')}</select></label>` : ''}
      <div class="warnbox" id="nMsg" hidden></div>`,
    [...(trail.length ? [{ label: 'Back', value: 'back' }] : []), { label: 'Not known', value: 'skip' }, { label: 'Stop here', value: 'stop' }, { label: 'Save', value: 'save', cls: 'primary', check }]);
    const paint = () => { const k = el('nTo') ? +el('nTo').value : i, sides = run(k); el('nSide').textContent = `${c.a}–${C[k].b}`; el('nPic').innerHTML = plotSketch(st, sides);
      el('nDir').textContent = `Marked in orange: ${c.a !== C[k].b ? `${wind(facing(sides, st)).toLowerCase()} side, ` : ''}${fmtLen(lengthOf(sideLine(sides, st)))}`; el('nLab').textContent = el('nKind').value === 'owner' ? 'Owner’s name' : 'Name (optional)'; };
    paint(); el('nKind').onchange = paint; if (el('nTo')) el('nTo').onchange = paint;
    const a = await p, to = el('nTo') ? +el('nTo').value : i;
    if (a === 'stop') return false;
    if (a === 'back') { i = trail.pop(); continue; }
    trail.push(i);
    if (a === 'skip') { delete s.beside[c.a]; i++; } else { for (let k = i; k <= to; k++) s.beside[C[k].a] = { ...got }; i = to + 1; }
    save(s); if (from && i > first) return true;
  }
  return true;
}
