// "Fence and wall" screen: choose the fence, and see at once what it needs and what it costs.
import { FENCE_DEFAULTS, KINDS, POSTS, MESHES, BLOCKS, SOLD_BY, PRICE_BY, isWire, linesKey, fenceQuantities, fenceCost, bill, rupees } from './fence.js';
import { fmtNum, FT } from './geo.js';
import { newQuote, quoteHTML } from './quote.js';
import { statement, lineChoices, sidesHTML, placesHTML, screenHTML } from './statement.js';

const n0 = v => fmtNum(v, 0), both = m => `${n0(m / FT)} ft`;
const wireLen = (o, m) => o.wireUnit === 'm' ? `${n0(m)} m` : both(m);      // wire and mesh, in the unit chosen on the screen
const LEAVES_OUT = o => o.type === 'wall' ? 'Sizes and steel here are the usual ones, for an estimate. On soft or sloping ground, or for a wall above 6 ft, ask an engineer.' : o.type === 'precast' ? 'Slab and pillar sizes differ from maker to maker. Ask for theirs and type them in.' : 'Quantities are an estimate from the surveyed boundary.';

// One bay seen from the front, with its measurements
function sketch(o, r, len) {
  const H = r.height, D = o.depth, S = r.widest || Math.max(o.spacing, 1), k = Math.min(165 / S, 104 / (H + D)), w = S * k, h = H * k, d = D * k, x0 = 160 - w / 2, g = 14 + h, pw = Math.max(6, .15 * k);
  let v = `<rect x="0" y="${g}" width="320" height="${d + 14}" fill="#e2cfae"/><path d="M0 ${g}H320" stroke="#6f9b45" stroke-width="3"/>`;
  if (o.type === 'wall') v += `<defs><pattern id="fb" width="${Math.max(6, .41 * k)}" height="${Math.max(5, .42 * k)}" patternUnits="userSpaceOnUse"><rect width="100%" height="100%" fill="#c9ced2"/><path d="M0 0H99M0 ${Math.max(5, .42 * k) / 2}H99M1 0V${Math.max(5, .42 * k) / 2}M${Math.max(6, .41 * k) / 2} ${Math.max(5, .42 * k) / 2}V99" stroke="#8c959c" stroke-width="1"/></pattern></defs><rect x="${x0}" y="${g - h}" width="${w}" height="${h + d}" fill="url(#fb)"/>`;
  if (o.type === 'precast') for (let y = 0; y < o.rows + o.below; y++) { const top = g - h + y * o.slabH * k; v += `<rect x="${x0}" y="${top}" width="${w}" height="${o.slabH * k}" fill="${y < o.rows ? '#c9ced2' : '#aab2b8'}" stroke="#7d868d" stroke-width="1.2"/>`; }
  if (o.type === 'sheet') { for (let x = 0; x < w; x += o.sheetW * k) v += `<rect x="${x0 + x}" y="${g - h}" width="${Math.min(o.sheetW * k, w - x)}" height="${h}" fill="#8fb2c6" stroke="#4e7387" stroke-width="1"/>`; for (let x = 5; x < w; x += 6) v += `<path d="M${x0 + x} ${g - h}v${h}" stroke="#6d95ab" stroke-width="1"/>`; for (let y = 0; y < o.rails; y++) v += `<path d="M${x0} ${g - h * (y + .5) / o.rails}h${w}" stroke="#33414d" stroke-width="2"/>`; }
  if (o.cross && o.type === 'wire') v += `<path d="M${x0} ${g}L${x0 + w} ${g - h}M${x0} ${g - h}L${x0 + w} ${g}" stroke="#33414d" stroke-width="1.3"/>`;
  if (o.type === 'mesh') v += `<defs><pattern id="fm" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 0L9 9M9 0L0 9" stroke="#74828f" stroke-width="1"/></pattern></defs><rect x="${x0}" y="${g - h}" width="${w}" height="${h}" fill="url(#fm)"/>`;
  if (!isWire(o)) for (let y = 1; y <= r.lines; y++) v += `<path d="M${x0} ${g - h - y * 4 - 1}H${x0 + w}" stroke="#33414d" stroke-width="1.5" stroke-dasharray="7 2"/>`;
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
    const L = sd.length;
    sd.segs.forEach((g, j) => {
      const c = P.lines[i].arc != null ? 12 : 1, step = o.type === 'precast' ? o.spacing : g.len / (g.bays || 1);
      if (g.len > .01) v += `<path fill="none" d="M${Array.from({ length: c + 1 }, (_, m) => f((g.from + g.len * m / c) / L)).join('L')}" stroke="#2fbf8a" stroke-width="1"/>`;
      if (r.posts) for (let m = 0; m <= g.bays; m++) dots.push([f((g.from + Math.min(g.len, m * step)) / L), (j > 0 && m === 0) || (j < sd.segs.length - 1 && m === g.bays)]);
      const q = sd.gates[j]; if (q) v += `<path d="M${f(q.start / L)}L${f((q.start + q.width) / L)}" stroke="#e08a00" stroke-width="3"/>`;
    });
  });
  v += dots.map(([p, gate]) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(gate ? dot * 1.5 : dot).toFixed(2)}" fill="${gate ? '#e08a00' : '#13202c'}"/>`).join('');
  const cx = xs.length ? P.xy.map(at).reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]) : [0, 0];
  if (n <= 26) v += P.xy.map((p, i) => { const q = at(p), l = Math.hypot(q[0] - cx[0], q[1] - cx[1]) || 1; return `<text x="${q[0] + (q[0] - cx[0]) / l * 9}" y="${q[1] + (q[1] - cx[1]) / l * 9 + 3.5}" text-anchor="middle" font-size="10" font-weight="700" fill="#c00000">${P.lines[i].from}</text>`; }).join('');
  return `<svg viewBox="0 0 320 ${hgt.toFixed(0)}" font-family="Helvetica, Arial, sans-serif" role="img" aria-label="Pillars around the boundary">${v}</svg>`;
}

const rowsHTML = (c, esc) => c.rows.map(([a, b, v]) => `<tr><td><b>${esc(a)}</b>${b ? `<small>${esc(b)}</small>` : ''}</td><td class="r"><b>${rupees(v)}</b></td></tr>`).join('');

export function createFenceUI({ $, esc, toast, fmtLen, lenInputs, readLen, save, shareText, makePDF, modal, surveys }) {
  let cur = 0;
  return function open(s, P) {
    const N = P.lines.length, len = m => fmtLen(m), body = $('fenceBody');
    const fresh = !s.fence, whole = s.fence = { ...FENCE_DEFAULTS, ...(s.fence || {}) };
    whole.more = whole.more || [];
    const all = () => [whole, ...whole.more], names = i => `Fence ${i + 1}`;
    all().forEach((f, i) => { if (i) whole.more[i - 1] = f = { ...FENCE_DEFAULTS, ...f }; f.gates = (f.gates || []).filter(g => g.side < N); f.off = (f.off || []).filter(x => x < N); f.items = f.items || [];
      if (f.perKg > 0 && !f.rollKg && f.roll > 0) { f.rollKg = +(f.roll / f.perKg).toFixed(1); f.perKg = 0; } });       // older surveys kept metres per kg
    // Gates marked on the plan belong here too; their place and width are changed on the plan.
    const plan = (s.features || []).filter(f => f.type === 'gate' && f.on), old = all().flatMap(f => f.gates.filter(g => g.sg));
    all().forEach(f => { f.gates = f.gates.filter(g => !g.sg); });
    plan.forEach(f => { const side = P.lines.findIndex(l => l.from === f.on.a); if (side < 0) return; const host = all().find(x => !x.off.includes(side)) || whole;
      host.gates.push({ side, width: f.on.w, at: f.on.at, sg: f.id, price: old.find(g => g.sg === f.id)?.price || 0 }); });
    if (cur >= all().length) cur = 0;
    let o = all()[cur], sig = '';
    const kinds = Object.entries(KINDS);
    const num = (k, label, unit = '', step = 'any') => `<label>${label}<span class="unit-in one"><input data-num="${k}" type="number" inputmode="decimal" min="0" step="${step}" value="${o[k] || ''}" placeholder="0"><i>${unit}</i></span></label>`;
    const step = (k, label, min = 0, max = 20) => `<label>${label}<span class="stepper"><button type="button" data-st="${k}" data-d="-1" data-min="${min}" data-max="${max}" aria-label="One less">−</button><b>${o[k]}</b><button type="button" data-st="${k}" data-d="1" data-min="${min}" data-max="${max}" aria-label="One more">+</button></span></label>`;
    const size = (k, label) => `<label>${label}${lenInputs('fx_' + k, o[k])}</label>`;
    const pick = (k, label, list) => `<label>${label}<select data-pick="${k}">${Object.entries(list).map(([v, t]) => `<option value="${v}" ${v === o[k] ? 'selected' : ''}>${esc(t.name || t)}</option>`).join('')}</select></label>`;
    const tick = (k, label) => `<label class="check"><input type="checkbox" data-tick="${k}" ${o[k] ? 'checked' : ''}> ${label}</label>`;
    // How a roll is sold, and the length and weight written on it
    const roll = (name, by, one, kg) => `<div class="sold"><b>${name}</b><div class="grid2">${pick(by, 'Sold by the', SOLD_BY)}
      <label>Weight of one roll<span class="unit-in one"><input data-num="${kg}" type="number" inputmode="decimal" min="0" step="any" value="${o[kg] || ''}" placeholder="0"><i>kg</i></span></label>
      <label>Length of one roll<span class="len-in"><input data-size="${one}" type="number" inputmode="decimal" min="0" step="any" value="${o[one] ? +(o.rollUnit === 'ft' ? o[one] / FT : o[one]).toFixed(1) : ''}" placeholder="0"><select data-ru aria-label="Unit"><option value="m" ${o.rollUnit === 'm' ? 'selected' : ''}>m</option><option value="ft" ${o.rollUnit === 'ft' ? 'selected' : ''}>ft</option></select></span></label></div></div>`;
    const per = b => ({ foot: 'for 1 ft', metre: 'for 1 m', kg: 'for 1 kg', 'cu ft': 'for 1 cu ft', litre: 'for 1 litre' }[b.unit] || `for one ${b.unit}`);
    const billHTML = list => list.map(b => `<div class="bill"><div class="bill-t"><b>${esc(b.name)}</b><b class="q" data-q="${b.k}"></b></div><small data-w="${b.k}"></small>
        ${o.priceBy === 'items' ? `<div class="bill-p"><span class="unit-in one rs"><i>₹</i><input data-price="${b.k}" type="number" inputmode="decimal" min="0" step="any" value="${o[b.k] || ''}" placeholder="${b.like && o[b.like] ? o[b.like] : '0'}" aria-label="Price of ${esc(b.name)}"></span><span class="per">${per(b)}</span><b class="a" data-a="${b.k}"></b></div>` : ''}</div>`).join('');
    const total = list => list.reduce((q, f) => q + fenceCost(f, fenceQuantities(P, f), len).total, 0);

    const result = () => {
      const r = fenceQuantities(P, o); save(s);
      $('fxErr').hidden = !r.errors.length; $('fxErr').textContent = r.errors.join(' ');
      $('fxOut').hidden = !r.run; $('fxMain').hidden = !r.run; if (!r.run) return;
      const list = bill(o, r, len), c = fenceCost(o, r, len), q = k => list.find(b => b.k === k)?.qty || 0;
      const lead = { wire: ['Wire to buy', wireLen(o, r.wireBuy)], mesh: ['Mesh to buy', wireLen(o, r.meshLength || 0)], precast: ['Slabs', n0(q('pSlab'))], wall: ['Blocks', n0(q('pBlock'))], sheet: ['Sheets', n0(q('pSheet'))] }[o.type];
      $('fxMain').innerHTML = [['Pillars', n0(r.posts + r.stays)], lead, c.total ? [c.missing.length ? 'Cost so far' : 'Rough cost', rupees(c.total)] : ['Fence length', both(r.run)]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
      $('fxBay').innerHTML = sketch(o, r, len); $('fxPlan').innerHTML = planSketch(P, o, r);
      const now = o.priceBy + list.map(b => b.k + b.unit).join();
      if (now !== sig) { sig = now; $('fxBill').innerHTML = billHTML(list);
        $('fxBill').querySelectorAll('[data-price]').forEach(i => i.oninput = () => { const v = parseFloat(i.value) || 0; if (v < 0) return; o[i.dataset.price] = v; if (i.dataset.price === 'pPost') ['pStay', 'pGatePost'].forEach(k => { const t = $('fxBill').querySelector(`[data-price="${k}"]`); if (t) t.placeholder = v || '0'; }); result(); }); }
      list.forEach(b => { $('fxBill').querySelector(`[data-q="${b.k}"]`).textContent = b.show; $('fxBill').querySelector(`[data-w="${b.k}"]`).textContent = b.why; const a = $('fxBill').querySelector(`[data-a="${b.k}"]`); if (a) { a.textContent = c.amounts[b.k] ? rupees(c.amounts[b.k]) : b.need && o[b.k] ? b.need : ''; a.classList.toggle('need', !!b.need); } });
      $('fxLen').textContent = `${both(r.run)} to fence${r.gates ? `, after ${r.gates === 1 ? 'a gate' : `${r.gates} gates`} of ${len(r.gateWidth)} in all` : ''}. ${n0(r.area / FT ** 2)} sq ft of fence.`;
      $('fxCost').innerHTML = (c.rows.length ? `<table class="mini fence-list"><tbody>${rowsHTML(c, esc)}<tr class="sum"><td><b>${c.missing.length ? 'Total so far' : 'Rough total'}</b><small>About ${rupees(c.perFoot)} for each foot of fence</small></td><td class="r"><b>${rupees(c.total)}</b></td></tr>
        ${whole.more.length ? `<tr class="sum"><td><b>All ${all().length} fences together</b></td><td class="r"><b>${rupees(total(all()))}</b></td></tr>` : ''}</tbody></table>` : '') + (c.missing.length ? `<p class="hint">${c.rows.length ? 'Not in this total, no price yet' : 'Enter prices to see the cost of'}: ${esc(c.missing.join(', '))}.</p>` : '');
      // The same boundary with every kind of fence, at the prices entered so far
      if ($('fxCmp').open) $('fxCmpT').innerHTML = `<table class="mini fence-list"><tbody>${kinds.map(([k, t]) => { const x = { ...o, type: k, priceBy: 'items' }, q2 = fenceQuantities(P, x), k2 = fenceCost(x, q2, len), main = { wire: 'pWire', mesh: 'pMesh', precast: 'pSlab', wall: 'pBlock', sheet: 'pSheet' }[k];
        return `<tr><td><b>${t}</b><small>${n0(q2.posts + q2.stays)} pillars${k2.missing.length ? `, ${k2.missing.length} prices missing` : ''}</small></td><td class="r"><b>${k2.amounts[main] ? rupees(k2.total) + (k2.missing.length ? ' +' : '') : 'No price yet'}</b></td></tr>`; }).join('')}</tbody></table>`;
      const open = $('fxPlaces')?.open; $('fxSides').innerHTML = screenHTML(o, r, statement(P, o, r), r.lines || isWire(o) ? lineChoices(P, o, len) : [], esc); if (open) $('fxPlaces').open = true;
      $('fxNot').textContent = LEAVES_OUT(o);
    };

    const sizes = () => {
      const t = o.type, wall = t === 'wall', L = linesKey(o), top = `Barbed wire lines${isWire(o) ? '' : ' on top'}`;
      if (t === 'precast') return `<div class="grid2">${step('rows', 'Rows of slabs above ground', 1, 15)}${step('below', 'Rows below ground', 0, 4)}${size('spacing', 'Slab length = pillar gap')}${size('slabH', 'Height of one slab')}${size('slabT', 'Slab thickness')}${size('depth', 'Pillar in the ground')}${step(L, top)}</div>`;
      return `<div class="grid2">${size('height', `${wall ? 'Wall' : t === 'sheet' ? 'Sheet' : 'Pillar'} height above ground`)}${size('depth', wall ? 'Wall below ground' : 'Pillar in the ground')}${size('spacing', 'Gap between pillars')}${step(L, top, t === 'wire' && !o.cross ? 1 : 0)}
        ${t === 'mesh' ? pick('meshKind', 'Mesh', MESHES) + step('guys', 'Plain wires to hold it', 0, 6) : ''}${t === 'sheet' ? size('sheetW', 'Width one sheet covers') + step('rails', 'Rows of cross pipe', 1, 6) : ''}</div>
        ${wall ? pick('block', 'Wall made of', BLOCKS) + `<details class="slope"><summary>Foundation, pillars and finish</summary><div class="grid2">${size('trench', 'Trench width')}${size('bed', 'Concrete bed under the wall')}${step('beams', 'Concrete belt beams', 0, 3)}${size('beamH', 'Height of one beam')}${o.onSite ? size('col', 'Pillar thickness') + size('pad', 'Pillar footing, each side') : ''}</div>${tick('onSite', 'Cast the pillars on site')}${tick('plaster', 'Plaster both faces')}${tick('paint', 'Paint both faces')}</details>` : ''}`;
    };
    const draw = () => {
      sig = ''; const wall = o.type === 'wall', wires = isWire(o) || o[linesKey(o)] > 0;
      body.innerHTML = `
        ${whole.more.length ? `<div class="chips">${all().map((f, i) => `<button data-fence="${i}" class="${i === cur ? 'on' : ''}">${names(i)}: ${KINDS[f.type]}</button>`).join('')}</div>` : ''}
        <div class="kinds">${kinds.map(([k, t]) => `<button data-kind="${k}" aria-selected="${k === o.type}">${t}</button>`).join('')}</div>
        <div class="fence-main" id="fxMain"></div>
        ${o.type === 'mesh' || wires ? `<div class="wire-unit"><span>Show ${o.type === 'mesh' ? 'mesh and wire' : 'wire'} in</span><div class="seg two-way">${[['ft', 'Feet'], ['m', 'Metres']].map(([k, t]) => `<button data-wu="${k}" aria-selected="${k === o.wireUnit}">${t}</button>`).join('')}</div></div>` : ''}
        <div class="card"><div id="fxBay"></div>${sizes()}
          ${wall ? '' : pick('postKind', 'Pillars', POSTS)}
          ${o.type === 'wire' ? tick('cross', 'Two cross wires (X) between pillars') : ''}${isWire(o) ? tick('stays', 'Support pillars at corners and gates') : ''}
          ${wall ? '' : tick('concrete', 'Fix the pillars in concrete') + `<div class="grid2">${size('hole', 'Width of the hole')}${o.concrete ? size('post', 'Pillar thickness') : ''}</div>`}
        </div>
        <h2 class="sec">Gates</h2>
        <div class="card">${o.gates.map((g, i) => `<div class="gate-box"><div class="gate"><label>On side<select data-gs="${i}" ${g.sg ? 'disabled' : ''}>${P.lines.map((l, j) => `<option value="${j}" ${j === g.side ? 'selected' : ''}>${esc(l.from)}–${esc(l.to)}</option>`).join('')}</select></label><label>Width${g.sg ? `<b class="fixed">${len(g.width)}</b>` : lenInputs('fxG' + i, g.width)}</label>${g.sg ? '<span></span>' : `<button class="btn sm" data-gx="${i}" aria-label="Remove this gate">✕</button>`}</div>
            <div class="grid2"><label>From corner ${esc(P.lines[g.side].from)}${g.sg ? `<b class="fixed">${len(g.at)}</b>` : lenInputs('fxA' + i, g.at)}</label><label>Price of this gate<span class="unit-in one rs"><i>₹</i><input data-gp="${i}" type="number" inputmode="decimal" min="0" step="any" value="${g.price || ''}" placeholder="${o.pGate || 0}"></span></label></div>${g.sg ? '<p class="hint">Marked on the plan. Move it there, under Add to the plan.</p>' : ''}</div>`).join('')}
          <button class="btn wide" id="fxGate">Add a gate</button><p class="hint">To show a gate on the survey, mark it under <b>Add to the plan</b>. It then appears here by itself.</p></div>
        <h2 class="sec">Sides to fence</h2>
        <div class="card"><p class="hint" style="margin-top:0">Untick a side that already has a wall, or that gets another kind of fence.</p><div class="sides">${P.lines.map((l, i) => { const other = all().findIndex((f, j) => j !== cur && !f.off.includes(i)); return `<label class="check"><input type="checkbox" data-side="${i}" ${o.off.includes(i) ? '' : 'checked'}><span>${esc(l.from)}–${esc(l.to)}<small>${len(l.arc ?? l.length)}${o.off.includes(i) && other >= 0 ? `, ${names(other)}` : ''}</small></span></label>`; }).join('')}</div>
          <div class="btn-grid"><button class="btn ${cur ? '' : 'span'}" id="fxAdd">Another kind of fence for other sides</button>${cur ? `<button class="btn danger" id="fxDel">Remove ${names(cur)}</button>` : ''}</div></div>
        <div class="warnbox" id="fxErr" hidden></div>
        <div id="fxOut"><h2 class="sec">Materials and prices</h2>
          <p class="hint" id="fxLen"></p>
          <div class="card">${pick('priceBy', 'How will you pay?', PRICE_BY)}${o.priceBy !== 'items' ? `<label>Contractor’s price, ${o.priceBy === 'ft' ? 'each foot' : 'each sq ft'}, with material and fixing<span class="unit-in one rs"><i>₹</i><input data-num="pRate" type="number" inputmode="decimal" min="0" step="any" value="${o.pRate || ''}" placeholder="0"></span></label>` : ''}
            ${o.type === 'mesh' ? roll(MESHES[o.meshKind], 'meshBy', 'meshRoll', 'meshKg') : ''}${wires || (o.cross && o.type === 'wire') ? roll('Barbed wire', 'wireBy', 'roll', 'rollKg') : ''}${o.type === 'mesh' || wires ? tick('wholeRolls', 'The shop sells full rolls only') : ''}
            <div class="grid2">${num('extra', 'Extra for waste and joints', '%')}</div></div>
          <div class="card" id="fxBill"></div>
          <div class="card"><b>Your own items</b><p class="hint" style="margin:4px 0">Anything not listed: name board, lights, water, cleaning the line…</p>
            ${o.items.map((x, i) => `<div class="own"><input data-on="${i}" value="${esc(x.name || '')}" placeholder="Item" aria-label="Item"><input data-oq="${i}" type="number" inputmode="decimal" min="0" step="any" value="${x.qty || ''}" placeholder="Qty" aria-label="Quantity"><input data-op="${i}" type="number" inputmode="decimal" min="0" step="any" value="${x.price || ''}" placeholder="₹ each" aria-label="Price each"><button class="btn sm" data-ox="${i}" aria-label="Remove">✕</button></div>`).join('')}
            <button class="btn wide" id="fxOwn">Add an item</button>
            <div class="grid2">${num('pOther', 'Transport and other', '₹')}${num('tax', 'Tax (GST)', '%')}</div></div>
          <h2 class="sec">Each side in detail</h2><div class="card" id="fxSides"></div>
          <h2 class="sec">Rough cost</h2><div id="fxCost"></div>
          <details class="slope" id="fxCmp"><summary>Compare all kinds of fence</summary><div id="fxCmpT"></div><p class="hint">Uses the prices you have entered. A + means some prices are still missing.</p></details>
          <h2 class="sec">Pillars around the boundary</h2><div class="card"><div id="fxPlan"></div><p class="hint" style="margin:6px 0 0">Black dots are pillars, orange lines are gates.</p></div>
          <p class="hint" id="fxNot"></p>
          <div class="btn-grid"><button class="btn primary big span" id="fxQuote">Make a quote (PDF)</button><button class="btn" id="fxPdf">Save list as PDF</button><button class="btn" id="fxShare">Send as text</button></div><p class="hint">The sizes, prices and quote details are saved with this survey.</p></div>`;
      const on = (sel, ev, fn) => body.querySelectorAll(sel).forEach(e => { e[ev] = x => fn(e, x); }), val = e => Math.max(0, parseFloat(e.value) || 0);
      const lenOn = (key, fn, min = 0) => on(`[data-len="${key}"]`, 'oninput', () => { const v = readLen(key); if (v >= min && v < 1000) { fn(v); result(); } });
      on('[data-kind]', 'onclick', e => { o.type = e.dataset.kind; const y = scrollY; draw(); scrollTo(0, y); });
      on('[data-fence]', 'onclick', e => { cur = +e.dataset.fence; o = all()[cur]; draw(); });
      on('[data-wu]', 'onclick', e => { o.wireUnit = e.dataset.wu; body.querySelectorAll('[data-wu]').forEach(x => x.setAttribute('aria-selected', x === e)); result(); });
      for (const [k, min] of Object.entries({ height: .1, depth: 0, spacing: .3, slabH: .05, slabT: .01, sheetW: .1, trench: 0, bed: 0, beamH: .02, col: .05, pad: 0, post: .01, hole: .01 })) lenOn('fx_' + k, v => { o[k] = v; }, min);
      on('[data-num]', 'oninput', e => { o[e.dataset.num] = e.dataset.num === 'extra' || e.dataset.num === 'tax' ? Math.min(100, val(e)) : val(e); result(); });
      on('[data-size]', 'oninput', e => { o[e.dataset.size] = o.rollUnit === 'ft' ? val(e) * FT : val(e); result(); });
      on('[data-ru]', 'onchange', e => { o.rollUnit = e.value; draw(); });
      on('[data-pick]', 'onchange', e => { o[e.dataset.pick] = e.value; draw(); });
      on('[data-tick]', 'onchange', e => { o[e.dataset.tick] = e.checked; const open = body.querySelector('details.slope')?.open; draw(); if (open && wall) body.querySelector('details.slope').open = true; });
      on('[data-st]', 'onclick', (e, x) => { x.preventDefault(); const k = e.dataset.st, was = o[k], now = Math.max(+e.dataset.min, Math.min(+e.dataset.max, was + +e.dataset.d)); o[k] = now; e.parentElement.querySelector('b').textContent = now; if (!was !== !now && k === linesKey(o)) draw(); else result(); });
      o.gates.forEach((g, i) => { if (g.sg) return; lenOn('fxG' + i, v => { g.width = v; }, .1); lenOn('fxA' + i, v => { g.at = v; }); });
      on('[data-gs]', 'onchange', e => { o.gates[+e.dataset.gs].side = +e.value; draw(); });
      on('[data-gx]', 'onclick', e => { o.gates.splice(+e.dataset.gx, 1); draw(); });
      on('[data-gp]', 'oninput', e => { o.gates[+e.dataset.gp].price = val(e); result(); });
      on('[data-side]', 'onchange', e => { const i = +e.dataset.side; o.off = o.off.filter(x => x !== i); if (!e.checked) o.off.push(i); else all().forEach((f, j) => { if (j !== cur && !f.off.includes(i)) f.off.push(i); }); result(); });
      on('[data-on]', 'oninput', e => { o.items[+e.dataset.on].name = e.value; result(); });
      on('[data-oq]', 'oninput', e => { o.items[+e.dataset.oq].qty = val(e); result(); });
      on('[data-op]', 'oninput', e => { o.items[+e.dataset.op].price = val(e); result(); });
      on('[data-ox]', 'onclick', e => { o.items.splice(+e.dataset.ox, 1); draw(); });
      $('fxOwn').onclick = () => { o.items.push({ name: '', qty: 1, price: 0 }); draw(); body.querySelector(`[data-on="${o.items.length - 1}"]`).focus(); };
      $('fxCmp').ontoggle = () => result();
      $('fxAdd').onclick = () => { if (all().length >= 6) return toast('Six kinds are the most.'); const used = P.lines.map((_, i) => all().some(f => !f.off.includes(i)));
        const f = { ...JSON.parse(JSON.stringify(o)), more: undefined, gates: [], items: [], pOther: 0, quote: undefined, type: o.type === 'wire' ? 'precast' : 'wire', off: used.map((u, i) => u ? i : -1).filter(i => i >= 0) }; delete f.more;
        whole.more.push(f); cur = all().length - 1; o = f; draw(); scrollTo(0, 0); toast(used.every(Boolean) ? 'Tick the sides for this fence. They move over from the other one.' : 'This fence takes the sides that were left.', 4500); };
      if ($('fxDel')) $('fxDel').onclick = () => { whole.more.splice(cur - 1, 1); cur = 0; o = whole; draw(); scrollTo(0, 0); toast('Removed. Tick its sides again if this fence should cover them.', 4000); };
      $('fxGate').onclick = () => { const i = P.lines.reduce((m, l, j) => o.off.includes(j) || (l.arc ?? l.length) <= (P.lines[m] ? P.lines[m].arc ?? P.lines[m].length : 0) ? m : j, -1); if (i < 0) return toast('Choose a side to fence first.'); o.gates.push({ side: i, width: 3.6576, at: 0, price: 0 }); draw(); };
      const parts = () => all().map((f, i) => { const r = fenceQuantities(P, f); return { f, r, i, t: statement(P, f, r), list: bill(f, r, len), c: fenceCost(f, r, len) }; }).filter(x => x.r.run), title = x => `${whole.more.length ? names(x.i) + ': ' : ''}${KINDS[x.f.type]}`, sum = p => p.length > 1 && p.some(x => x.c.total) ? rupees(p.reduce((q, x) => q + x.c.total, 0)) : '';
      $('fxQuote').onclick = async () => {
        const p = parts(), miss = [...new Set(p.flatMap(x => x.c.missing))];
        if (p.some(x => x.r.errors.length)) return toast('First correct the gates. See the note above the material list.', 4500);
        if (!p.length || p.some(x => !(x.c.total > 0))) return toast(whole.more.length ? 'Enter prices for each fence first.' : 'Enter the prices first. You find them under Materials and prices.', 4500);
        const q = whole.quote = { ...newQuote(s, surveys()), ...(whole.quote || {}) }; save(s);
        const t = (k, label, type = 'text', more = '') => `<label>${label}<input data-qt="${k}" type="${type}" value="${esc(q[k] || '')}" ${more}></label>`, n = (k, label, unit) => `<label>${label}<span class="unit-in one"><input data-qn="${k}" type="number" inputmode="numeric" min="0" value="${q[k] || ''}" placeholder="0"><i>${unit}</i></span></label>`, area = (k, label, max, hint = '') => `<label>${label}<textarea data-qt="${k}" rows="2" maxlength="${max}" placeholder="${hint}">${esc(q[k] || '')}</textarea></label>`;
        const wait = modal(`<h3>Fencing quote</h3><p>Total <b>${rupees(p.reduce((a, x) => a + x.c.total, 0))}</b>. Leave out anything you do not need.</p>${miss.length ? `<div class="warnbox">No price yet, so the quote says it is not included: ${esc(miss.join(', '))}.</div>` : ''}
          <h2 class="sec">Quote for</h2>${t('to', 'Customer name', 'text', 'maxlength="80"')}${t('toPhone', 'Phone', 'tel', 'maxlength="30"')}${area('toPlace', 'Address', 160)}
          <h2 class="sec">Quote from</h2>${t('by', 'Your name or business', 'text', 'maxlength="80"')}${t('byPhone', 'Phone', 'tel', 'maxlength="30"')}${area('byPlace', 'Address', 160)}${t('gst', 'GSTIN, if you have one', 'text', 'maxlength="20" autocapitalize="characters"')}
          <h2 class="sec">Dates and payment</h2><div class="grid2">${t('no', 'Quote number', 'text', 'maxlength="30"')}${t('date', 'Date', 'date')}${n('valid', 'Price valid for', 'days')}${n('days', 'Work takes', 'days')}${n('adv', 'Advance', '%')}</div>
          ${area('note', 'Notes', 600, 'For example: water and power given by the owner')}
          <label class="check"><input type="checkbox" data-qc="total" ${q.total ? 'checked' : ''}> Show only the total, not the price of each item</label><label class="check"><input type="checkbox" data-qc="list" ${q.list === false ? '' : 'checked'}> Add the list of materials</label><label class="check"><input type="checkbox" data-qc="sides" ${q.sides === false ? '' : 'checked'}> Add the length and wire of each side</label><label class="check"><input type="checkbox" data-qc="places" ${q.places === false ? '' : 'checked'}> Add the distance of every pillar</label>`,
        [{ label: 'Close', value: false }, { label: 'Make the PDF', value: true, cls: 'primary' }]);
        const card = $('modalCard'), each = (sel, ev, fn) => card.querySelectorAll(sel).forEach(e => { e[ev] = () => { fn(e); save(s); }; });      // kept while typing, also when closed
        each('[data-qt]', 'oninput', e => { q[e.dataset.qt] = e.value; }); each('[data-qn]', 'oninput', e => { q[e.dataset.qn] = Math.min(e.dataset.qn === 'adv' ? 100 : 999, Math.round(Math.max(0, parseFloat(e.value) || 0))); }); each('[data-qc]', 'onchange', e => { q[e.dataset.qc] = e.checked; }); card.scrollTop = 0;
        if (!await wait) return;
        makePDF(quoteHTML(s, q, p, { esc, len, detail: x => (q.sides === false ? '' : sidesHTML(x.f, x.r, x.t, esc)) , places: x => q.places === false ? '' : placesHTML(x.t, esc), pics: x => [sketch(x.f, x.r, len), planSketch(P, x.f, x.r)] }), `Fencing quote ${q.no || ''} ${q.to || s.project.name || ''}`, `Fencing quote ${q.no || ''}`);
      };
      $('fxShare').onclick = () => { const p = parts(); shareText(`Fence for ${s.project.name || 'the plot'}`, p.map(x => `${title(x)}, ${both(x.r.run)}\n${x.list.map(b => `${b.name}: ${b.show}${b.why ? ` (${b.why})` : ''}`).join('\n')}${x.c.total ? `\n\nCost\n${x.c.rows.map(([a, b, v]) => `${a}: ${rupees(v)}${b ? ` (${b})` : ''}`).join('\n')}\nRough total: ${rupees(x.c.total)}` : ''}${x.c.missing.length ? `\nNo price yet: ${x.c.missing.join(', ')}` : ''}`).join('\n\n') + (sum(p) ? `\n\nAll fences together: ${sum(p)}` : '')); };
      $('fxPdf').onclick = () => { const p = parts();
        makePDF(p.map(x => `<div class="page sched"><div class="sch-head"><div><b>${title(x).toUpperCase()}</b><span>${esc(s.project.name || 'Untitled parcel')}</span></div></div>
          <h3>What is needed</h3><table class="tbl big"><thead><tr><th>Item</th><th>Quantity</th><th>Details</th></tr></thead><tbody><tr><td class="b">Fence length</td><td class="r b">${both(x.r.run)}</td><td>${x.r.sides.length} side${x.r.sides.length > 1 ? 's' : ''}, ${n0(x.r.area / FT ** 2)} sq ft of fence${x.r.gates ? `, without ${x.r.gates} gate${x.r.gates > 1 ? 's' : ''} of ${len(x.r.gateWidth)} in all` : ''}</td></tr>${x.list.map(b => `<tr><td class="b">${esc(b.name)}</td><td class="r b">${esc(b.show)}</td><td>${esc(b.why)}</td></tr>`).join('')}</tbody></table>
          ${x.c.rows.length ? `<div class="keep"><h3>Rough cost</h3><table class="tbl big"><thead><tr><th>Item</th><th>Quantity and price</th><th>Amount</th></tr></thead><tbody>${x.c.rows.map(([a, b, v]) => `<tr><td class="b">${esc(a)}</td><td>${esc(b)}</td><td class="r b">${rupees(v)}</td></tr>`).join('')}<tr><td class="b" colspan="2">${x.c.missing.length ? 'Total so far' : 'Rough total'}, about ${rupees(x.c.perFoot)} for each foot of fence</td><td class="r b">${rupees(x.c.total)}</td></tr>${x === p.at(-1) && sum(p) ? `<tr><td class="b" colspan="2">All fences together</td><td class="r b">${sum(p)}</td></tr>` : ''}</tbody></table>${x.c.missing.length ? `<p class="note">Not in this total, no price yet: ${esc(x.c.missing.join(', '))}.</p>` : ''}</div>` : ''}
          <p class="note">${LEAVES_OUT(x.f)}</p>
          <div class="fence-pics keep"><h3>One bay, and pillars around the boundary</h3><div class="pic">${sketch(x.f, x.r, len)}</div><div class="pic">${planSketch(P, x.f, x.r)}</div></div>
          <h3>Statement of each side</h3>${sidesHTML(x.f, x.r, x.t, esc)}${placesHTML(x.t, esc)}</div>`).join(''),
          `${s.project.name || 'Plot'} - fence material list`, 'Fence material list'); };
      result();
    };
    draw();
  };
}
