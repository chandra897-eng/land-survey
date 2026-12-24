// "Fence and wall" screen: choose the fence, and see at once how many pillars and how much wire or block it needs.
import { FENCE_DEFAULTS, BLOCKS, SOLD_BY, fenceQuantities, fenceCost, rupees } from './fence.js';
import { fmtNum, FT } from './geo.js';

const n0 = v => fmtNum(v, 0), n1 = v => fmtNum(v, 1), n2 = v => fmtNum(v, 2);
const KIND = { wire: 'Barbed wire', mesh: 'Chain link', wall: 'Compound wall' };
const cuft = v => `${n0(v / FT ** 3)} cu ft`, both = m => `${n0(m / FT)} ft`, sqft = v => `${n0(v / FT ** 2)} sq ft`;
const wireLen = (o, m) => o.wireUnit === 'm' ? `${n0(m)} m` : both(m);      // wire and mesh, in the unit chosen on the screen
const rollOf = (o, m) => o.rollUnit === 'ft' ? `${n0(m / FT)} ft` : `${n0(m)} m (${n0(m / FT)} ft)`;      // shops print the metres on a roll

// Rows of the material list: [name, quantity, detail]
export function fenceRows(o, r, len) {
  const rows = [], wall = o.type === 'wall', plus = `includes ${n0(o.extra)}% extra`;
  rows.push([wall ? 'Wall length' : 'Fence length', both(r.run), r.gates ? `${both(r.fenced)} of boundary, less ${r.gates > 1 ? `${r.gates} gates, together` : 'a gate of'} ${len(r.gateWidth)}` : `${r.sides.length} side${r.sides.length > 1 ? 's' : ''}`]);
  if (r.posts) rows.push([wall ? 'Wall pillars' : 'Pillars', n0(r.posts), `${r.cornerPosts} at corners${r.gatePosts ? `, ${r.gatePosts} at gates` : ''}, ${n0(r.linePosts)} between. Widest gap ${len(r.widest)}`]);
  if (r.posts && !wall) rows.push(['Length of each pillar', len(r.postLength), `${len(o.height)} above ground, ${len(o.depth)} buried`]);
  if (r.stays) rows.push(['Support pillars', n0(r.stays), 'Slanting pillars that hold the corners and gates against the pull']);
  if (o.type === 'mesh') rows.push(['Chain link mesh', wireLen(o, r.meshLength), `${len(o.height)} high, ${sqft(r.meshArea)}. ${plus}${r.meshRolls ? `. ${r.meshRolls} roll${r.meshRolls > 1 ? 's' : ''} of ${rollOf(o, o.meshRoll)}` : ''}`]);
  if (r.lines) {
    rows.push(['Wire for one line', wireLen(o, r.run), '']);
    rows.push([`Wire for ${r.lines} line${r.lines > 1 ? 's' : ''}`, wireLen(o, r.wire), r.lineHeights.length ? `Lines at ${r.lineHeights.map(len).join(', ')} above ground` : 'On top of the wall']);
    rows.push(['Wire to buy', wireLen(o, r.wireBuy), `${plus}${r.rolls ? `. ${r.rolls} roll${r.rolls > 1 ? 's' : ''} of ${rollOf(o, o.roll)}` : ''}${r.kg ? `. About ${n0(r.kg)} kg` : ''}`]);
  }
  if (wall) {
    rows.push(['Blocks or bricks', n0(r.blocks), `${BLOCKS[o.block].name}. ${sqft(r.wallArea)} of wall. ${plus}`]);
    rows.push(['Plaster, both faces', sqft(r.plaster), 'Above ground only. Its cement is not counted here']);
  }
  if (r.mats.bags > .01) {
    rows.push(['Cement', `${Math.ceil(r.mats.bags - 1e-6)} bags`, wall ? '50 kg bags, for the joints (1 : 6)' : `50 kg bags, for the pillar holes (1 : 2 : 4), ${cuft(r.concrete)} of concrete`]);
    rows.push(['Sand', cuft(r.mats.sand), '']); if (r.mats.stone) rows.push(['Stone chips', cuft(r.mats.stone), '']);
  }
  return rows;
}
const LEAVES_OUT = o => o.type === 'wall' ? 'Quantities leave out: foundation concrete and footing, steel and concrete of the pillars, and plaster cement.' : 'Quantities leave out: tying wire and clips.';

// One bay seen from the front, with its measurements
function sketch(o, r, len) {
  const H = o.height, D = o.depth, S = r.widest || Math.max(o.spacing, 1), k = Math.min(165 / S, 104 / (H + D)), w = S * k, h = H * k, d = D * k, x0 = 160 - w / 2, g = 14 + h, pw = Math.max(6, .15 * k);
  let v = `<rect x="0" y="${g}" width="320" height="${d + 14}" fill="#e2cfae"/><path d="M0 ${g}H320" stroke="#6f9b45" stroke-width="3"/>`;
  if (o.type === 'wall') v += `<defs><pattern id="fb" width="${Math.max(6, .41 * k)}" height="${Math.max(5, .42 * k)}" patternUnits="userSpaceOnUse"><rect width="100%" height="100%" fill="#c9ced2"/><path d="M0 0H99M0 ${Math.max(5, .42 * k) / 2}H99M1 0V${Math.max(5, .42 * k) / 2}M${Math.max(6, .41 * k) / 2} ${Math.max(5, .42 * k) / 2}V99" stroke="#8c959c" stroke-width="1"/></pattern></defs><rect x="${x0}" y="${g - h}" width="${w}" height="${h + d}" fill="url(#fb)"/>`;
  if (o.type === 'mesh') v += `<defs><pattern id="fm" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 0L9 9M9 0L0 9" stroke="#74828f" stroke-width="1"/></pattern></defs><rect x="${x0}" y="${g - h}" width="${w}" height="${h}" fill="url(#fm)"/>`;
  r.lineHeights.forEach(y => { v += `<path d="M${x0} ${g - y * k}H${x0 + w}" stroke="#33414d" stroke-width="1.8"/>`; for (let x = x0 + 14; x < x0 + w - 6; x += 17) v += `<path d="M${x - 2.5} ${g - y * k - 3}l5 6m0 -6l-5 6" stroke="#33414d" stroke-width="1.2"/>`; });
  if (r.posts) for (const x of [x0, x0 + w]) v += `<rect x="${x - pw / 2}" y="${g - h - 2}" width="${pw}" height="${h + d + 2}" fill="#9aa4ac" stroke="#4d5963" stroke-width="1.2"/>`;
  const t = (x, y, s, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="11.5" font-weight="700" fill="#13202c">${s}</text>`;
  v += `<path d="M${x0 - 14} ${g - h}v${h}m0 0v${d}M${x0 - 18} ${g - h}h8M${x0 - 18} ${g}h8M${x0 - 18} ${g + d}h8" stroke="#0b6b50" stroke-width="1.5" fill="none"/>` + t(x0 - 20, g - h / 2 + 4, len(H), 'end') + (D ? t(x0 - 20, g + d / 2 + 4, len(D), 'end') : '');
  if (r.posts) v += t(160, g + d + 11, `${len(S)} apart`);
  return `<svg viewBox="0 0 320 ${g + d + 14}" font-family="Helvetica, Arial, sans-serif" role="img" aria-label="One bay of the fence">${v}</svg>`;
}
// The boundary from above with every pillar as a dot
function planSketch(P, o, r) {
  const xs = P.xy.map(p => p.x), ys = P.xy.map(p => p.y), a = Math.min(...xs), b = Math.max(...ys), k = Math.min(290 / (Math.max(...xs) - a), 190 / (b - Math.min(...ys))), left = (320 - (Math.max(...xs) - a) * k) / 2, dot = Math.max(.7, Math.min(2.1, (r.widest || 3) * k * .27)), at = p => [left + (p.x - a) * k, 15 + (b - p.y) * k], n = P.xy.length;
  const hgt = (b - Math.min(...ys)) * k + 30, dots = []; let v = '';
  P.xy.forEach((p, i) => {
    const A = at(p), B = at(P.xy[(i + 1) % n]), sd = r.sides.find(x => x.i === i), way = [...P.ring.filter(q => q.side === i).map(at), B],
      f = t => { const u = Math.max(0, Math.min(1, t)) * (way.length - 1), m = Math.min(Math.floor(u), way.length - 2), w = u - m; return [way[m][0] + (way[m + 1][0] - way[m][0]) * w, way[m][1] + (way[m + 1][1] - way[m][1]) * w]; };
    if (!sd) { v += `<path d="M${A}L${B}" stroke="#b7c0c4" stroke-width="2" stroke-dasharray="4 4"/>`; return; }
    const L = sd.length, run = sd.net / sd.runs; let pos = 0;
    for (let j = 0; j < sd.runs; j++) {
      v += `<path fill="none" d="M${Array.from({ length: P.lines[i].arc != null ? 13 : 2 }, (_, m, q = P.lines[i].arc != null ? 12 : 1) => f((pos + run * m / q) / L)).join('L')}" stroke="#2fbf8a" stroke-width="1"/>`;
      if (r.posts) for (let m = 0; m <= sd.bays; m++) dots.push([f((pos + run * m / sd.bays) / L), (j > 0 && m === 0) || (j < sd.runs - 1 && m === sd.bays)]);
      pos += run; if (sd.gates[j]) { v += `<path d="M${f(pos / L)}L${f((pos + sd.gates[j].width) / L)}" stroke="#e08a00" stroke-width="3"/>`; pos += sd.gates[j].width; }
    }
  });
  v += dots.map(([p, gate]) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(gate ? dot * 1.5 : dot).toFixed(2)}" fill="${gate ? '#e08a00' : '#13202c'}"/>`).join('');
  const cx = xs.length ? P.xy.map(at).reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]) : [0, 0];
  if (n <= 26) v += P.xy.map((p, i) => { const q = at(p), l = Math.hypot(q[0] - cx[0], q[1] - cx[1]) || 1; return `<text x="${q[0] + (q[0] - cx[0]) / l * 9}" y="${q[1] + (q[1] - cx[1]) / l * 9 + 3.5}" text-anchor="middle" font-size="10" font-weight="700" fill="#c00000">${P.lines[i].from}</text>`; }).join('');
  return `<svg viewBox="0 0 320 ${hgt.toFixed(0)}" font-family="Helvetica, Arial, sans-serif" role="img" aria-label="Pillars around the boundary">${v}</svg>`;
}

function costTable(c, esc) {
  return (c.rows.length ? `<table class="mini fence-list"><tbody>${c.rows.map(([a, b, v]) => `<tr><td><b>${esc(a)}</b>${b ? `<small>${esc(b)}</small>` : ''}</td><td class="r"><b>${rupees(v)}</b></td></tr>`).join('')}
    <tr class="sum"><td><b>Rough total</b><small>About ${rupees(c.perFoot)} for each foot of fence</small></td><td class="r"><b>${rupees(c.total)}</b></td></tr></tbody></table>` : '') +
    (c.missing.length ? `<p class="hint">${c.rows.length ? 'Not in this total yet' : 'Enter prices to see the cost of'}: ${esc(c.missing.join(', '))}.</p>` : '');
}

export function createFenceUI({ $, esc, toast, fmtLen, lenInputs, readLen, tapeUnit, save, shareText, makePDF }) {
  return function open(s, P) {
    const o = s.fence = { ...FENCE_DEFAULTS, ...(s.fence || {}) };
    o.gates = o.gates.filter(g => g.side < P.lines.length); o.off = o.off.filter(i => i < P.lines.length);
    if (o.perKg > 0 && !o.rollKg && o.roll > 0) { o.rollKg = +(o.roll / o.perKg).toFixed(1); o.perKg = 0; }       // older surveys kept metres per kg
    const len = m => fmtLen(m), body = $('fenceBody');
    const num = (id, label, v, unit = '', step = '1') => `<label>${label}<span class="unit-in one"><input id="${id}" type="number" inputmode="decimal" min="0" step="${step}" value="${v || ''}" placeholder="0"><i>${unit}</i></span></label>`;
    const rs = (k, label, ph = '0') => `<label>${label}<span class="unit-in one rs"><i>₹</i><input data-price="${k}" type="number" inputmode="decimal" min="0" step="any" value="${o[k] || ''}" placeholder="${ph || '0'}"></span></label>`;
    // How a roll is sold: price and unit, then the length and weight written on the roll
    const sold = (name, by, price, size, kg) => `<div class="sold"><b>${name}</b><div class="grid2">${rs(price, 'Price')}<label>for one<select data-by="${by}">${Object.entries(SOLD_BY).map(([k, t]) => `<option value="${k}" ${o[by] === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Length of one roll<span class="len-in"><input data-size="${size}" type="number" inputmode="decimal" min="0" step="any" value="${o[size] ? +(o.rollUnit === 'ft' ? o[size] / FT : o[size]).toFixed(1) : ''}" placeholder="0"><select data-ru aria-label="Unit"><option value="m" ${o.rollUnit === 'm' ? 'selected' : ''}>m</option><option value="ft" ${o.rollUnit === 'ft' ? 'selected' : ''}>ft</option></select></span></label>
      <label>Weight of one roll<span class="unit-in one"><input data-kg="${kg}" type="number" inputmode="decimal" min="0" step="any" value="${o[kg] || ''}" placeholder="0"><i>kg</i></span></label></div></div>`;
    const result = () => {
      const r = fenceQuantities(P, o); save(s);
      $('fxErr').hidden = !r.errors.length; $('fxErr').textContent = r.errors.join(' ');
      $('fxOut').hidden = !r.run; if (!r.run) return;
      const rows = fenceRows(o, r, len), main = o.type === 'wall' ? [['Blocks', n0(r.blocks)], ['Length', both(r.run)], ['Pillars', n0(r.posts)]] : [['Pillars', n0(r.posts + r.stays)], o.type === 'mesh' ? ['Mesh to buy', wireLen(o, r.meshLength)] : ['Wire to buy', wireLen(o, r.wireBuy)], ['Each pillar', len(r.postLength)]];
      const c = fenceCost(o, r); if (c.total) main[2] = ['Rough cost', rupees(c.total)];
      $('fxCost').innerHTML = costTable(c, esc);
      $('fxMain').innerHTML = main.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
      $('fxBay').innerHTML = sketch(o, r, len); $('fxPlan').innerHTML = planSketch(P, o, r);
      $('fxRows').innerHTML = rows.map(([a, b, c]) => `<tr><td><b>${esc(a)}</b>${c ? `<small>${esc(c)}</small>` : ''}</td><td class="r"><b>${esc(b)}</b></td></tr>`).join('');
      $('fxNot').textContent = LEAVES_OUT(o);
    };
    const draw = () => {
      const wall = o.type === 'wall', L = wall ? 'wallLines' : 'lines';
      body.innerHTML = `
        <div class="seg three-way">${Object.entries(KIND).map(([k, t]) => `<button data-kind="${k}" aria-selected="${k === o.type}">${t}</button>`).join('')}</div>
        <div class="fence-main" id="fxMain"></div>
        ${o.type === 'mesh' || o[L] ? `<div class="wire-unit"><span>Show ${o.type === 'mesh' ? 'mesh and wire' : 'wire'} in</span><div class="seg two-way">${[['ft', 'Feet'], ['m', 'Metres']].map(([k, t]) => `<button data-wu="${k}" aria-selected="${k === o.wireUnit}">${t}</button>`).join('')}</div></div>` : ''}
        <div class="card"><div id="fxBay"></div>
          <div class="grid2"><label>${wall ? 'Wall' : 'Pillar'} height above ground${lenInputs('fxH', o.height)}</label><label>${wall ? 'Wall below ground' : 'Pillar in the ground'}${lenInputs('fxD', o.depth)}</label>
          <label>Gap between pillars${lenInputs('fxS', o.spacing)}</label>
          <label>Lines of wire${wall ? ' on top' : ''}<span class="stepper"><button type="button" data-step="-1" aria-label="One line less">−</button><b id="fxN">${o[L]}</b><button type="button" data-step="1" aria-label="One line more">+</button></span></label></div>
          ${wall ? `<label>Wall made of<select id="fxB">${Object.entries(BLOCKS).map(([k, b]) => `<option value="${k}" ${k === o.block ? 'selected' : ''}>${b.name}</option>`).join('')}</select></label>` : `<label class="check"><input type="checkbox" id="fxStay" ${o.stays ? 'checked' : ''}> Add support pillars at corners and gates</label>`}
        </div>
        <h2 class="sec">Prices</h2>
        <div class="card"><p class="hint" style="margin-top:0">Type what your shop charges. Leave empty what you do not need.</p>
          <div class="grid2">${rs('pPost', wall ? 'One pillar' : 'One pillar')}${wall ? rs('pBlock', 'One block or brick') : o.stays ? rs('pStay', 'One support pillar', o.pPost ? String(o.pPost) : '') : ''}</div>
          ${o.type === 'mesh' ? sold('Chain link mesh', 'meshBy', 'pMesh', 'meshRoll', 'meshKg') : ''}
          ${o[L] ? sold('Barbed wire', 'wireBy', 'pWire', 'roll', 'rollKg') : ''}
          ${o.type === 'mesh' || o[L] ? `<label class="check"><input type="checkbox" id="fxWhole" ${o.wholeRolls ? 'checked' : ''}> The shop sells full rolls only</label>` : ''}
          <div class="grid2">${wall || o.concrete ? rs('pCement', 'One bag of cement') + rs('pSand', 'Sand, per cu ft') + (wall ? '' : rs('pStone', 'Stone chips, per cu ft')) : ''}${o.gates.length ? rs('pGate', 'One gate') : ''}${rs('pLabour', 'Labour, per foot of fence')}${rs('pOther', 'Transport and other')}</div></div>
        <div id="fxCost"></div>
        <h2 class="sec">Gates</h2>
        <div class="card">${o.gates.map((g, i) => `<div class="gate"><label>On side<select data-gs="${i}">${P.lines.map((l, j) => `<option value="${j}" ${j === g.side ? 'selected' : ''}>${esc(l.from)}–${esc(l.to)}</option>`).join('')}</select></label><label>Width${lenInputs('fxG' + i, g.width)}</label><button class="btn sm" data-gx="${i}" aria-label="Remove this gate">✕</button></div>`).join('')}
          <button class="btn wide" id="fxGate">Add a gate</button></div>
        <h2 class="sec">Sides to fence</h2>
        <div class="card"><p class="hint" style="margin-top:0">Untick a side that already has a wall or fence.</p><div class="sides">${P.lines.map((l, i) => `<label class="check"><input type="checkbox" data-side="${i}" ${o.off.includes(i) ? '' : 'checked'}><span>${esc(l.from)}–${esc(l.to)}<small>${len(l.arc ?? l.length)}</small></span></label>`).join('')}</div></div>
        <div class="warnbox" id="fxErr" hidden></div>
        <div id="fxOut"><h2 class="sec">What you need</h2>
          <div class="card"><div id="fxPlan"></div><p class="hint" style="margin:6px 0 0">Black dots are pillars. Gates are drawn in the middle of their side; moving one can change the count by a pillar or two.</p></div>
          <table class="mini fence-list"><tbody id="fxRows"></tbody></table><p class="hint" id="fxNot"></p>
          <div class="btn-grid"><button class="btn primary" id="fxPdf">Save list as PDF</button><button class="btn" id="fxShare">Send as text</button></div></div>
        <h2 class="sec">Extra and concrete</h2>
        <div class="card"><div class="grid2">${num('fxE', 'Extra for waste and joints', o.extra, '%')}</div>
          ${wall ? '' : `<label class="check"><input type="checkbox" id="fxC" ${o.concrete ? 'checked' : ''}> Fix the pillars in concrete</label>${o.concrete ? `<div class="grid2"><label>Pillar thickness${lenInputs('fxP', o.post)}</label><label>Width of the hole${lenInputs('fxW', o.hole)}</label></div>` : ''}`}</div>`;
      body.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { o.type = b.dataset.kind; draw(); });
      const lenOn = (key, fn, min = 0) => body.querySelectorAll(`[data-len="${key}"]`).forEach(i => i.oninput = () => { const v = readLen(key); if (v >= min && v < 1000) { fn(v); result(); } });
      lenOn('fxH', v => { o.height = v; }, .1); lenOn('fxD', v => { o.depth = v; }); lenOn('fxS', v => { o.spacing = v; }, .3);
      lenOn('fxP', v => { o.post = v; }, .01); lenOn('fxW', v => { o.hole = v; }, .01);
      o.gates.forEach((g, i) => lenOn('fxG' + i, v => { g.width = v; }, .1));
      body.querySelectorAll('[data-step]').forEach(b => b.onclick = e => { e.preventDefault(); o[L] = Math.max(o.type === 'wire' ? 1 : 0, Math.min(20, o[L] + +b.dataset.step)); draw(); });
      const n = (id, k) => { if ($(id)) $(id).oninput = e => { const v = parseFloat(e.target.value) || 0; if (v >= 0) { o[k] = k === 'extra' ? Math.min(100, v) : v; result(); } }; };
      n('fxE', 'extra');
      const amount = (sel, key, fn = v => v) => body.querySelectorAll(sel).forEach(i => i.oninput = () => { const v = parseFloat(i.value) || 0; if (v >= 0) { o[i.dataset[key]] = fn(v); if (i.dataset[key] === 'pPost') { const t = body.querySelector('[data-price="pStay"]'); if (t) t.placeholder = v || '0'; } result(); } });
      amount('[data-price]', 'price'); amount('[data-kg]', 'kg'); amount('[data-size]', 'size', v => o.rollUnit === 'ft' ? v * FT : v);
      body.querySelectorAll('[data-by]').forEach(b => b.onchange = () => { o[b.dataset.by] = b.value; result(); });
      body.querySelectorAll('[data-ru]').forEach(b => b.onchange = () => { o.rollUnit = b.value; draw(); });
      body.querySelectorAll('[data-wu]').forEach(b => b.onclick = () => { o.wireUnit = b.dataset.wu; body.querySelectorAll('[data-wu]').forEach(x => x.setAttribute('aria-selected', x === b)); result(); });
      if ($('fxWhole')) $('fxWhole').onchange = e => { o.wholeRolls = e.target.checked; result(); };
      if ($('fxB')) $('fxB').onchange = e => { o.block = e.target.value; result(); };
      if ($('fxStay')) $('fxStay').onchange = e => { o.stays = e.target.checked; draw(); };
      if ($('fxC')) $('fxC').onchange = e => { o.concrete = e.target.checked; draw(); };
      body.querySelectorAll('[data-side]').forEach(b => b.onchange = () => { const i = +b.dataset.side; o.off = o.off.filter(x => x !== i); if (!b.checked) o.off.push(i); result(); });
      body.querySelectorAll('[data-gs]').forEach(b => b.onchange = () => { o.gates[+b.dataset.gs].side = +b.value; result(); });
      body.querySelectorAll('[data-gx]').forEach(b => b.onclick = () => { o.gates.splice(+b.dataset.gx, 1); draw(); });
      $('fxGate').onclick = () => { const i = P.lines.reduce((m, l, j) => o.off.includes(j) || (l.arc ?? l.length) <= (P.lines[m] ? P.lines[m].arc ?? P.lines[m].length : 0) ? m : j, -1); if (i < 0) return toast('Choose a side to fence first.'); o.gates.push({ side: i, width: 3.6576 }); draw(); };
      const list = () => { const r = fenceQuantities(P, o); return { r, rows: fenceRows(o, r, len) }; };
      const costText = () => { const c = fenceCost(o, fenceQuantities(P, o)); return c.total ? `\nCost\n${c.rows.map(([a, b, v]) => `${a}: ${rupees(v)}${b ? ` (${b})` : ''}`).join('\n')}\nRough total: ${rupees(c.total)}\n${c.missing.length ? `Not in this total: ${c.missing.join(', ')}\n` : ''}\n` : ''; };
      $('fxShare').onclick = () => shareText(`${KIND[o.type]} for ${s.project.name || 'the plot'}`, list().rows.map(([a, b, c]) => `${a}: ${b}${c ? ` (${c})` : ''}`).join('\n') + '\n' + costText() + LEAVES_OUT(o));
      const costPdf = () => { const c = fenceCost(o, fenceQuantities(P, o)); return c.total ? `<div class="keep"><h3>Rough cost</h3><table class="tbl big"><thead><tr><th>Item</th><th>Quantity and price</th><th>Amount</th></tr></thead><tbody>${c.rows.map(([a, b, v]) => `<tr><td class="b">${esc(a)}</td><td>${esc(b)}</td><td class="r b">${rupees(v)}</td></tr>`).join('')}<tr><td class="b" colspan="2">Rough total, about ${rupees(c.perFoot)} for each foot of fence</td><td class="r b">${rupees(c.total)}</td></tr></tbody></table>${c.missing.length ? `<p class="note">Not in this total: ${esc(c.missing.join(', '))}.</p>` : ''}</div>` : ''; };
      $('fxPdf').onclick = () => { const { r, rows } = list();
        makePDF(`<div class="page sched"><div class="sch-head"><div><b>${KIND[o.type].toUpperCase()}: MATERIAL LIST</b><span>${esc(s.project.name || 'Untitled parcel')}</span></div></div>
          <h3>What is needed</h3><table class="tbl big"><thead><tr><th>Item</th><th>Quantity</th><th>Details</th></tr></thead><tbody>${rows.map(([a, b, c]) => `<tr><td class="b">${esc(a)}</td><td class="r b">${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table>
          ${costPdf()}
          <p class="note">${LEAVES_OUT(o)} Quantities are an estimate from the surveyed boundary.</p>
          <div class="fence-pics keep"><h3>One bay, and pillars around the boundary</h3><div class="pic">${sketch(o, r, len)}</div><div class="pic">${planSketch(P, o, r)}</div></div>
          <h3>Sides</h3><table class="tbl"><thead><tr><th>Side</th><th>Length</th><th>Gates</th><th>Fenced length</th><th>Gaps between pillars</th></tr></thead><tbody>${r.sides.map(x => `<tr><td class="c b">${esc(x.name)}</td><td class="r">${len(x.length)}</td><td class="c">${x.gates.length ? x.gates.map(g => len(g.width)).join(', ') : '—'}</td><td class="r">${len(x.net)}</td><td class="r">${x.runs * x.bays || '—'}</td></tr>`).join('')}</tbody></table></div>`,
          `${s.project.name || 'Plot'} - ${KIND[o.type]} material list`, 'Fence material list'); };
      result();
    };
    draw();
  };
}
