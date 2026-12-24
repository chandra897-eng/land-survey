// Statement of a fence, side by side: boundary, gates, one line of wire, all lines, and the place of every pillar.
import { fenceQuantities, fenceCost, isWire, linesKey, rupees } from './fence.js';
import { fmtNum, FT } from './geo.js';

const cm = v => Math.round(v * 100) / 100, M = v => `${fmtNum(v, 2)} m`, F = v => `${fmtNum(v / FT, 1)} ft`;
const WIND = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
// The compass side of the land on which a boundary line lies
function sideOf(xy, i) {
  const n = xy.length, turn = xy.reduce((s, p, k) => { const q = xy[(k + 1) % n]; return s + p.x * q.y - q.x * p.y; }, 0) > 0 ? 1 : -1, a = xy[i], b = xy[(i + 1) % n];
  return WIND[Math.round(((Math.atan2((b.y - a.y) * turn, -(b.x - a.x) * turn) * 180 / Math.PI + 360) % 360) / 45) % 8];
}
// Lengths are rounded to the centimetre first, so the printed figures add up by hand.
export function statement(P, o, r) {
  const n = P.lines.length, on = i => r.sides.some(s => s.i === i), slab = o.type === 'precast', posts = r.posts > 0;
  const sides = r.sides.map(s => {
    const [a, b] = s.name.split('–'), length = cm(s.length), gate = cm(s.gates.reduce((q, g) => q + g.width, 0)), net = cm(length - gate), places = [], gaps = [];
    let cross = 0, slabs = 0, sheets = 0;
    if (posts) places.push({ at: 0, kind: `Corner ${a}` });
    s.segs.forEach((g, j) => {
      const last = j === s.segs.length - 1;
      if (g.len < .05) { if (posts && j && !last) places.push({ at: g.from, kind: 'Gate' }); return; }
      const step = slab ? o.spacing : g.len / (g.bays || 1);
      if (posts) { gaps.push(cm(Math.min(step, g.len))); for (let k = j ? 0 : 1; k <= g.bays - (last ? 1 : 0); k++) places.push({ at: g.from + Math.min(g.len, k * step), kind: (j && !k) || k === g.bays ? 'Gate' : '' }); }
      if (o.cross && o.type === 'wire' && posts) cross += g.bays * 2 * Math.hypot(g.len / g.bays, r.height);
      if (slab) slabs += g.bays * (o.rows + o.below); if (o.type === 'sheet') sheets += Math.ceil(g.len / o.sheetW - 1e-6);
    });
    if (posts) places.push({ at: s.length, kind: `Corner ${b}`, next: on((s.i + 1) % n) });      // that pillar is counted with the next side
    places.forEach((p, k) => { p.no = k + 1; });
    return { name: s.name, a, b, dir: sideOf(P.xy, s.i), curved: P.lines[s.i].arc != null, length, gate, gates: s.gates, net, wire: cm(net * r.lines), cross: cm(cross), guy: o.type === 'mesh' ? cm(net * o.guys) : 0, slabs, sheets, gaps: [...new Set(gaps)], pillars: places.filter(p => !p.next).length, places };
  });
  const sum = k => cm(sides.reduce((q, s) => q + s[k], 0));
  return { sides, lines: r.lines, total: Object.fromEntries(['length', 'gate', 'net', 'wire', 'cross', 'guy', 'slabs', 'sheets', 'pillars'].map(k => [k, sum(k)])) };
}
// What one, two, three… lines of barbed wire need and cost
export function lineChoices(P, o, len) {
  const key = linesKey(o), top = Math.max(5, Math.min(8, o[key] + 1));
  return Array.from({ length: top }, (_, i) => { const f = { ...o, [key]: i + 1 }, r = fenceQuantities(P, f), c = fenceCost(f, r, len); return { n: i + 1, wire: cm(cm(r.run) * (i + 1) + r.crossWire), buy: r.wireBuy, rolls: r.rolls, cost: c.amounts.pWire || 0, total: c.total, now: o[key] === i + 1 }; });
}
const two = v => `${M(v)}<small>${F(v)}</small>`, gapText = s => s.gaps.map(g => fmtNum(g, 2)).join(' / ');
// Columns that this kind of fence needs
const columns = (o, t) => [['Boundary', s => two(s.length)], ['Gates', s => s.gate ? two(s.gate) : '—'], [t.lines ? 'Fence, one line' : 'Fence', s => two(s.net)],
  ...(t.lines ? [['Lines', (s, sum) => sum ? '' : `× ${t.lines}`], ['Barbed wire', s => two(s.wire)]] : []), ...(t.total.cross ? [['Cross wires', s => two(s.cross)]] : []), ...(t.total.guy ? [['Plain wire', s => `${two(s.guy)}`]] : []),
  ...(t.total.slabs ? [['Slabs', s => fmtNum(s.slabs, 0)]] : []), ...(t.total.sheets ? [['Sheets', s => fmtNum(s.sheets, 0)]] : []), ...(t.total.pillars ? [['Pillars', s => s.pillars], ['Gap', (s, sum) => sum ? '' : `${gapText(s)} m`]] : [])];
export function sidesHTML(o, r, t, esc) {
  const c = columns(o, t), wire = t.lines || t.total.cross, all = cm(t.total.wire + t.total.cross);
  return `<div class="keep"><table class="tbl sides-t"><thead><tr><th>Side</th>${c.map(([h]) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${t.sides.map(s => `<tr><td class="b">${esc(s.name)}<small>${s.dir} side${s.curved ? ', curved' : ''}</small></td>${c.map(([, f]) => `<td class="r">${f(s)}</td>`).join('')}</tr>`).join('')}<tr class="tf"><td class="b">Total</td>${c.map(([, f]) => `<td class="r b">${f(t.total, true)}</td>`).join('')}</tr></tbody></table>
    <p class="note">${wire ? `<b>Barbed wire:</b> ${t.lines ? `one line ${M(t.total.net)} × ${t.lines} line${t.lines > 1 ? 's' : ''} = ${M(t.total.wire)}` : ''}${t.total.cross ? `${t.lines ? ' + ' : ''}cross wires ${M(t.total.cross)} = ${M(all)}` : ''}. With ${fmtNum(o.extra, 1).replace(/\.0$/, '')}% extra for waste and joints, about ${fmtNum(r.wireBuy, 0)} m (${fmtNum(r.wireBuy / FT, 0)} ft)${r.rolls ? `, ${r.rolls} roll${r.rolls > 1 ? 's' : ''} of ${fmtNum(o.roll, 0)} m` : ''}.` : ''}${t.total.guy ? ` <b>Plain wire:</b> ${o.guys} lines to hold the mesh.` : ''}${t.total.pillars ? ` <b>Pillars:</b> gate pillars are included, and a corner pillar shared by two sides is counted once.${r.stays ? ` ${r.stays} support pillars are extra.` : ''}` : ''}${r.lineHeights.length ? ` <b>Lines above ground:</b> ${r.lineHeights.map(h => M(h)).join(', ')}.` : ''}</p></div>`;
}
// Every pillar with its distance from the first corner of the side, six in a row
export function placesHTML(t, esc) {
  return t.sides.filter(s => s.places.length).map(s => { const rows = []; for (let i = 0; i < s.places.length; i += 6) rows.push(s.places.slice(i, i + 6));
    return `<h3>Side ${esc(s.name)}: pillars measured from corner ${esc(s.a)}</h3><table class="tbl places"><tbody>${rows.map(q => `<tr>${q.map(p => `<td><b>${p.no}.</b> ${M(p.at)}<small>${F(p.at)}${p.kind ? `, <b>${esc(p.kind)}</b>` : ''}</small></td>`).join('')}${'<td></td>'.repeat(6 - q.length)}</tr>`).join('')}</tbody></table>`; }).join('')
    + (t.sides.some(s => s.places.length) ? `<p class="note">Distances are to the middle of each pillar, along the boundary${t.sides.some(s => s.curved) ? ' and around its curves' : ''}. The last pillar of a side is the corner where the next side begins.</p>` : '');
}
export function screenHTML(o, r, t, choices, esc) {
  const row = s => `<tr><td><b>${esc(s.name)}</b><small>${s.dir} side${s.curved ? ', curved' : ''}</small></td><td class="r"><b>${M(s.net)}</b><small>${F(s.net)}${s.gate ? `. Boundary ${M(s.length)}, gate ${M(s.gate)}` : ''}</small>${t.lines ? `<small>× ${t.lines} line${t.lines > 1 ? 's' : ''} = <b>${M(s.wire)}</b> wire</small>` : ''}${s.pillars ? `<small>${s.pillars} pillars, ${gapText(s)} m apart</small>` : ''}</td></tr>`;
  return `<table class="mini fence-list"><tbody>${t.sides.map(row).join('')}<tr class="sum"><td><b>All sides</b></td><td class="r"><b>${M(t.total.net)}</b><small>${F(t.total.net)}</small>${t.lines ? `<small>× ${t.lines} = <b>${M(t.total.wire)}</b> wire</small>` : ''}${t.total.pillars ? `<small>${t.total.pillars} pillars${r.stays ? ` and ${r.stays} support pillars` : ''}</small>` : ''}</td></tr></tbody></table>
    ${choices.length ? `<h3>Barbed wire for 1, 2, 3 or more lines</h3><table class="mini fence-list"><tbody>${choices.map(c => `<tr class="${c.now ? 'sum' : ''}"><td><b>${c.n} line${c.n > 1 ? 's' : ''}</b>${c.now ? '<small>Chosen now</small>' : ''}</td><td class="r"><b>${M(c.wire)}</b><small>To buy: ${fmtNum(c.buy, 0)} m${c.rolls ? `, ${c.rolls} roll${c.rolls > 1 ? 's' : ''}` : ''}</small>${c.cost ? `<small>Wire ${rupees(c.cost)}, whole fence ${rupees(c.total)}</small>` : ''}</td></tr>`).join('')}</tbody></table><p class="hint">To change it, use − and + at <b>${isWire(o) ? 'Barbed wire lines' : 'Barbed wire lines on top'}</b> above.</p>` : ''}
    ${t.total.pillars ? `<details class="slope" id="fxPlaces"><summary>Distance of every pillar</summary>${t.sides.map(s => `<p style="margin:10px 0 2px"><b>Side ${esc(s.name)}</b>, from corner ${esc(s.a)}</p><p class="hint" style="margin:0">${s.places.map(p => `<b>${p.no}.</b> ${M(p.at)}${p.kind ? ` (${esc(p.kind)})` : ''}`).join(' · ')}</p>`).join('')}</details>` : ''}`;
}
