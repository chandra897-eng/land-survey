// Fence and compound wall quantities and cost, worked out from the surveyed boundary. Never part of the survey report.
const FT = .3048;
export const FENCE_DEFAULTS = {
  type: 'wire', height: 1.524, depth: 0.6096, spacing: 2.4384, lines: 3, wallLines: 0, extra: 5, roll: 200, perKg: 0, meshRoll: 15,
  stays: true, concrete: true, post: 0.1524, hole: 0.3048, block: 'b6', off: [], gates: [],
  postKind: 'rcc', meshKind: 'chain', cross: false, guys: 3,
  // Precast wall: rows of slabs, one slab's height and thickness, rows hidden below the ground
  rows: 5, slabH: FT, slabT: .0508, below: 0,
  sheetW: 1.0668, rails: 3,
  // Block wall: foundation, belt beams, pillars cast on site
  trench: .4572, bed: .1016, beams: 1, beamH: .1524, col: .2286, pad: .6096, onSite: true, plaster: true, paint: true,
  // Weight of one roll (kg), units, and prices in rupees. 0 = not entered.
  rollKg: 0, meshKg: 0, rollUnit: 'm', wireUnit: 'ft', wireBy: 'kg', meshBy: 'roll', wholeRolls: true,
  priceBy: 'items', pRate: 0, tax: 0, items: [],
  pPost: 0, pStay: 0, pGatePost: 0, pWire: 0, pMesh: 0, pGuy: 0, pTie: 0, pTight: 0, pArm: 0, pSlab: 0, pSheet: 0, pPipe: 0, pScrew: 0, pBlock: 0,
  pCement: 0, pSand: 0, pStone: 0, pSteel: 0, pPaint: 0, pDig: 0, pGate: 0, pFix: 0, pLabour: 0, pOther: 0,
};
export const KINDS = { wire: 'Barbed wire', mesh: 'Chain link', precast: 'Cement slabs', wall: 'Block wall', sheet: 'Metal sheet' };
export const POSTS = { rcc: 'Cement (RCC) pillars', stone: 'Stone pillars', steel: 'Steel angle posts', pipe: 'Steel pipe posts', wood: 'Wooden posts' };
export const MESHES = { chain: 'Chain link mesh', weld: 'Welded mesh' };
export const SOLD_BY = { kg: 'kg', roll: 'roll', m: 'metre', ft: 'foot' };
export const PRICE_BY = { items: 'Item by item', ft: 'One price for each foot of fence', sqft: 'One price for each sq ft of fence' };
// Sizes without the 10 mm joint: length, height, thickness (m)
export const BLOCKS = {
  b4: { name: 'Concrete block, 4 inch wall', s: [.4, .2, .1] }, b6: { name: 'Concrete block, 6 inch wall', s: [.4, .2, .15] }, b8: { name: 'Concrete block, 8 inch wall', s: [.4, .2, .2] },
  r4: { name: 'Red brick, 4½ inch wall', s: [.23, .075, .11] }, r9: { name: 'Red brick, 9 inch wall', s: [.23, .075, .11], double: true },
};
const J = .01, up = v => Math.ceil(v - 1e-6);
export const isWire = o => o.type === 'wire' || o.type === 'mesh';                 // the others carry wire only on top
export const linesKey = o => isWire(o) ? 'lines' : 'wallLines';
export const heightOf = o => o.type === 'precast' ? o.rows * o.slabH : o.height;

// Splits a side at its gates. A gate without a position of its own stands evenly spaced.
function splitSide(length, gates) {
  const w = gates.reduce((a, g) => a + g.width, 0), run = (length - w) / (gates.length + 1); let pos = 0;
  const placed = gates.map(g => { const at = g.at > 0 ? g.at : pos + run; pos += run + g.width; return { ...g, start: at }; }).sort((a, b) => a.start - b.start);
  const segs = []; let from = 0, bad = false;
  for (const g of placed) { if (g.start < from - .01 || g.start + g.width > length + .01) bad = true; segs.push({ from, len: Math.max(0, g.start - from) }); from = g.start + g.width; }
  segs.push({ from, len: Math.max(0, length - from) });
  return { placed, segs, bad };
}

export function fenceQuantities(P, opt) {
  const o = { ...FENCE_DEFAULTS, ...opt }, n = P.lines.length, ends = new Set(), gates = o.gates.filter(g => g.width > 0), height = heightOf(o);
  const r = { sides: [], errors: [], gatePosts: 0, linePosts: 0, run: 0, gateWidth: 0, fenced: 0, widest: 0, height, slabs: 0, cut: 0, sheets: 0, runs: 0, cross: 0 };
  const posts = !(o.type === 'wall' && !(o.spacing > 0)), slab = o.type === 'precast', slabRows = o.rows + o.below;
  P.lines.forEach((q, i) => {
    const l = { ...q, length: q.arc ?? q.length };                 // a curved side is fenced around the bend
    if (o.off.includes(i)) return;
    const g = gates.filter(x => x.side === i), gw = g.reduce((a, x) => a + x.width, 0), net = l.length - gw;
    if (net <= 0) { r.errors.push(`The gates on side ${l.from}–${l.to} are wider than the side.`); return; }
    const { placed, segs, bad } = splitSide(l.length, g);
    if (bad) { r.errors.push(`Two gates on side ${l.from}–${l.to} overlap, or one stands past the end. Check their distances.`); return; }
    let bays = 0;
    for (const s of segs) {
      if (s.len < .05) { s.bays = 0; r.gatePosts -= posts ? 1 : 0; continue; }                     // the gate hangs on the corner pillar
      // Slabs have a fixed length, so whole bays come first and the last one is cut. Other fences share the length evenly, up to 2% wider.
      s.bays = posts ? Math.max(1, up(s.len / o.spacing - (slab ? .003 : .02))) : 0; bays += s.bays; r.runs++;
      if (posts) { const w = slab ? Math.min(o.spacing, s.len) : s.len / s.bays; r.widest = Math.max(r.widest, w); r.linePosts += s.bays - 1; if (o.cross) r.cross += s.bays * 2 * Math.hypot(s.len / s.bays, height); }
      if (slab) { r.slabs += s.bays * slabRows; if (o.spacing * s.bays - s.len > .05) r.cut += slabRows; }
      if (o.type === 'sheet') r.sheets += up(s.len / o.sheetW);
    }
    r.sides.push({ i, name: `${l.from}–${l.to}`, length: l.length, net, bays, segs, gates: placed });
    ends.add(i); ends.add((i + 1) % n);
    r.gatePosts += posts ? 2 * g.length : 0; r.gates = (r.gates || 0) + g.length; r.run += net; r.gateWidth += gw; r.fenced += l.length;
  });
  r.gates = r.gates || 0; r.cornerPosts = posts ? ends.size : 0;
  r.posts = r.cornerPosts + r.gatePosts + r.linePosts; r.postLength = height + o.depth;
  // Stay pillars: two where the fence turns or ends at a corner, one at each gate pillar
  const on = i => !o.off.includes((i + n) % n), turns = i => on(i) && on(i - 1) && Math.abs(P.angles[i] - 180) < 20;
  r.stays = isWire(o) && o.stays ? [...ends].reduce((a, i) => a + (turns(i) ? 0 : on(i) && on(i - 1) ? 2 : 1), 0) + r.gatePosts : 0;
  const k = 1 + o.extra / 100;
  r.lines = o[linesKey(o)]; r.crossWire = o.type === 'wire' ? r.cross : 0;
  r.wire = r.run * r.lines + r.crossWire; r.wireBuy = r.wire * k; r.rolls = o.roll > 0 ? up(r.wireBuy / o.roll) : 0;
  r.kg = o.rollKg > 0 && o.roll > 0 ? (o.wholeRolls ? r.rolls * o.rollKg : r.wireBuy / o.roll * o.rollKg) : o.perKg > 0 ? r.wireBuy / o.perKg : 0;
  r.lineHeights = isWire(o) ? Array.from({ length: r.lines }, (_, i) => (i + 1) * (height - .05) / r.lines) : [];
  r.ties = r.posts * r.lines; r.tight = r.runs * r.lines; r.arms = !isWire(o) && r.lines ? r.posts : 0;
  if (o.type === 'mesh') {
    r.meshLength = r.run * k; r.meshArea = r.run * height; r.meshRolls = o.meshRoll > 0 ? up(r.meshLength / o.meshRoll) : 0;
    r.guy = r.run * o.guys * k; r.guyKg = r.guy * .065; r.ties += r.posts * (up(height / FT) + 1) + r.runs * 0; r.tight += r.runs * o.guys;      // 3.25 mm wire weighs 65 g/m
  }
  if (slab) { r.slabsBuy = up(r.slabs * k); r.slabKg = o.spacing * o.slabH * o.slabT * 2400; r.tonnes = r.slabsBuy * r.slabKg / 1000; }
  if (o.type === 'sheet') { r.sheetsBuy = up(r.sheets * k); r.pipe = r.run * o.rails * k; r.pipes = up(r.pipe / 6.096); r.screws = up(r.sheets * o.rails * 4 * k); }
  r.area = r.run * height;
  // Concrete and mortar. Dry volume of the parts; cement 1440 kg/m³ in 50 kg bags.
  const m = r.mats = { bags: 0, sand: 0, stone: 0, steel: 0, parts: [] };
  const mix = (name, v, dry, c, s, a) => { if (!(v > 0)) return; const u = v * k * dry / (c + s + a), bags = u * c * 1440 / 50; m.bags += bags; m.sand += u * s; m.stone += u * a; m.parts.push([name, bags]); };
  if (o.type === 'wall') {
    const b = BLOCKS[o.block], t = b.double ? b.s[2] * 2 + J : b.s[2], H = height + o.depth, beam = Math.min(o.beams * o.beamH, H);
    r.wallArea = r.run * (H - beam); r.thick = t;
    r.perM2 = (b.double ? 2 : 1) / ((b.s[0] + J) * (b.s[1] + J));
    const count = r.wallArea * r.perM2; r.blocks = up(count * k);
    r.mortar = Math.max(0, r.wallArea * t - count * b.s[0] * b.s[1] * b.s[2]); mix('joints', r.mortar, 1.33, 1, 6, 0);
    r.plaster = o.plaster ? 2 * r.run * height : 0; mix('plaster', r.plaster * .012, 1.6, 1, 5, 0);                 // 12 mm, both faces
    r.paint = o.paint ? 2 * r.run * height / FT ** 2 / 55 * k : 0;                                                    // two coats, 55 sq ft to a litre
    mix('foundation bed', r.run * o.trench * o.bed, 1.54, 1, 4, 8);
    r.beam = beam * t * r.run; mix('belt beams', r.beam, 1.54, 1, 1.5, 3);
    r.dig = r.run * o.trench * (o.depth + o.bed);
    const bar = d => d * d / 162;                                                                                      // kg per metre, d in mm
    if (r.beam) m.steel += k * o.beams * r.run * (4 * bar(10) + Math.max(.3, 2 * (o.beamH + t) - .2) / .2 * bar(8));
    if (r.posts && o.onSite) {
      const padH = o.pad > 0 ? .3 : 0; r.pillarConcrete = r.posts * (o.col ** 2 * H + o.pad ** 2 * padH); mix('pillars', r.pillarConcrete, 1.54, 1, 1.5, 3);
      m.steel += k * r.posts * (4 * (H + padH + .3) * bar(10) + H / .15 * Math.max(.3, 4 * (o.col - .08) + .1) * bar(8));
      r.dig += r.posts * Math.max(0, o.pad ** 2 * (o.depth + padH) - o.pad * Math.min(o.pad, o.trench) * o.depth);
    }
  } else if (r.posts) {
    r.dig = (r.posts + r.stays) * Math.PI / 4 * o.hole ** 2 * o.depth;
    if (o.concrete) { r.concrete = (r.posts + r.stays) * Math.max(0, Math.PI / 4 * o.hole ** 2 - o.post ** 2) * o.depth; mix('pillar holes', r.concrete, 1.54, 1, 2, 4); }
  }
  if (r.cornerPosts + r.linePosts === 0 && !r.run) r.errors.push('Choose at least one side.');
  return r;
}

const num = (v, d = 0) => v.toLocaleString('en-IN', { maximumFractionDigits: d });
export const rupees = v => '₹' + Math.round(v).toLocaleString('en-IN');
const cuft = v => v / FT ** 3;

// Everything to buy or pay for, one line each: k = price key, qty in the unit it is priced in, show = quantity in words.
export function bill(o, r, len) {
  const out = [], plus = `includes ${num(o.extra, 1)}% extra`, wu = m => o.wireUnit === 'm' ? `${num(m)} m` : `${num(m / FT)} ft`, s = (n, a, b = a + 's') => `${num(n)} ${n === 1 ? a : b}`;
  const add = (k, name, qty, unit, show, why = '', like) => { if (qty > 0) out.push({ k, name, qty, unit, show, why, like }); };
  const size = m => o.rollUnit === 'ft' ? `${num(m / FT)} ft` : `${num(m)} m (${num(m / FT)} ft)`;
  const roll = (k, name, length, one, rolls, kg, by, why) => {
    const buy = o.wholeRolls && one > 0 ? rolls * one : length, need = by === 'kg' && !(kg > 0) ? 'Enter the weight of one roll' : by === 'roll' && !(one > 0) ? 'Enter the length of one roll' : '';
    const q = by === 'kg' ? kg : by === 'roll' ? rolls : by === 'm' ? buy : buy / FT;
    out.push({ k, name, qty: q || 0, need, unit: SOLD_BY[by], show: wu(length), why: `${why}. ${plus}${rolls ? `. ${s(rolls, 'roll')} of ${size(one)}` : ''}${kg ? `, about ${num(kg)} kg` : ''}` });
  };
  const wall = o.type === 'wall', site = wall && o.onSite, line = r.cornerPosts + r.linePosts;
  if (r.posts && !site) {
    add('pPost', wall ? 'Wall pillars' : POSTS[o.postKind], line, 'pillar', num(line), `${r.cornerPosts} at corners, ${num(r.linePosts)} between. ${len(r.postLength)} long: ${len(r.height)} above ground, ${len(o.depth)} buried. Widest gap ${len(r.widest)}`);
    add('pGatePost', 'Gate pillars', r.gatePosts, 'pillar', num(r.gatePosts), 'Two for each gate, one if it hangs on a corner', 'pPost');
    add('pStay', 'Support pillars', r.stays, 'pillar', num(r.stays), 'Slanting pillars that hold the corners and gates against the pull', 'pPost');
  }
  if (o.type === 'precast') add('pSlab', 'Cement slabs', r.slabsBuy, 'slab', num(r.slabsBuy), `${len(o.spacing)} long, ${len(o.slabH)} high, ${len(o.slabT)} thick. ${o.rows + o.below} rows${o.below ? `, ${o.below} below ground` : ''}. ${plus}.${r.cut ? ` ${num(r.cut)} must be cut or ordered shorter.` : ''} Each about ${num(r.slabKg)} kg, together ${num(r.tonnes, 1)} tonnes`);
  if (o.type === 'sheet') {
    add('pSheet', 'Metal sheets', r.sheetsBuy, 'sheet', num(r.sheetsBuy), `Each covers ${len(o.sheetW)}, ${len(r.height)} high. ${plus}`);
    add('pPipe', 'Cross pipes', r.pipe / FT, 'foot', `${num(r.pipe / FT)} ft`, `${o.rails} rows. ${s(r.pipes, 'pipe')} of 20 ft. ${plus}`);
    add('pScrew', 'Screws for the sheets', r.screws, 'screw', num(r.screws), '4 on each sheet at each pipe');
  }
  if (o.type === 'mesh') {
    roll('pMesh', MESHES[o.meshKind], r.meshLength, o.meshRoll, r.meshRolls, o.meshRoll > 0 && o.meshKg > 0 ? (o.wholeRolls ? r.meshRolls : r.meshLength / o.meshRoll) * o.meshKg : 0, o.meshBy, `${len(r.height)} high, ${num(r.meshArea / FT ** 2)} sq ft`);
    add('pGuy', 'Plain wire to hold the mesh', r.guyKg, 'kg', wu(r.guy), `${s(o.guys, 'line')}, about ${num(r.guyKg)} kg of 10 gauge wire. ${plus}`);
  }
  if (r.lines || r.crossWire) roll('pWire', 'Barbed wire', r.wireBuy, o.roll, r.rolls, r.kg, o.wireBy, [r.lines ? `${s(r.lines, 'line')} of ${wu(r.run)}` : '', r.crossWire ? `cross wires ${wu(r.crossWire)}` : '', r.lineHeights.length ? `at ${r.lineHeights.map(len).join(', ')} above ground` : r.lines ? 'on top of the wall' : ''].filter(Boolean).join(', '));
  add('pArm', 'Angle arms for the top wire', r.arms, 'arm', num(r.arms), 'One on each pillar');
  add('pTie', 'Clips or tying wire', r.ties, 'clip', num(r.ties), o.type === 'mesh' ? 'Mesh tied at every foot of each pillar, and each wire once' : 'One where each line meets a pillar');
  add('pTight', 'Wire tighteners', r.tight, 'piece', num(r.tight), 'One for each line on each straight run. Leave out if your fitter pulls by hand');
  if (wall) add('pBlock', 'Blocks or bricks', r.blocks, 'piece', num(r.blocks), `${BLOCKS[o.block].name}. ${num(r.wallArea / FT ** 2)} sq ft of wall. ${plus}`);
  const m = r.mats;
  if (m.bags > .01) {
    add('pCement', 'Cement', up(m.bags), 'bag', s(up(m.bags), 'bag'), `50 kg bags. ${m.parts.map(([a, b]) => `${a} ${num(b, 1)}`).join(', ')}`);
    add('pSand', 'Sand', cuft(m.sand), 'cu ft', `${num(cuft(m.sand))} cu ft`, `About ${num(cuft(m.sand) / 100, 1)} units of 100 cu ft`);
    add('pStone', 'Stone chips (jelly)', cuft(m.stone), 'cu ft', `${num(cuft(m.stone))} cu ft`, `About ${num(cuft(m.stone) / 100, 1)} units of 100 cu ft`);
  }
  add('pSteel', 'Steel bars', m.steel, 'kg', `${num(m.steel)} kg`, `${[site && r.posts ? 'Pillars' : '', r.beam ? 'belt beams' : ''].filter(Boolean).join(' and ')}: four 10 mm bars with 8 mm rings`);
  add('pPaint', 'Paint', r.paint, 'litre', `${num(r.paint || 0)} litres`, 'Two coats on both faces');
  add('pDig', 'Digging', cuft(r.dig || 0), 'cu ft', `${num(cuft(r.dig || 0))} cu ft`, wall ? `Trench ${len(o.trench)} wide${site && r.posts ? ' and pillar pits' : ''}` : `${num(r.posts + r.stays)} holes, ${len(o.hole)} wide and ${len(o.depth)} deep`);
  add('pFix', 'Labour for each pillar', r.posts + r.stays, 'pillar', num(r.posts + r.stays), site ? 'Casting and curing' : 'Standing it straight and fixing it');
  add('pLabour', 'Labour along the fence', r.run / FT, 'foot', `${num(r.run / FT)} ft`, wall ? 'Building, plaster and paint' : 'Fixing wire, mesh, slabs or sheets');
  return out;
}

// Cost from the quantities and the prices entered. rows: [name, how it was worked out, amount]; missing: what still needs a price.
export function fenceCost(o, r, len = m => `${num(m / FT, 1)} ft`) {
  const rows = [], missing = [], many = (u, q) => q === 1 ? u : u === 'foot' ? 'ft' : u === 'metre' ? 'm' : /^(kg|cu ft)$/.test(u) ? u : u + 's', amounts = {};
  if (o.priceBy === 'items') bill(o, r, len).forEach(b => {
    const price = o[b.k] || (b.like ? o[b.like] : 0);
    if (!(price > 0)) return missing.push(b.name.toLowerCase());
    if (b.need) return missing.push(`${b.name.toLowerCase()} (${b.need.toLowerCase()})`);
    const dp = b.unit === 'kg' ? 1 : 0, q = Math.max(+b.qty.toFixed(dp), dp ? .1 : 1);          // priced exactly as printed, so the sum can be checked by hand
    amounts[b.k] = Math.round(q * price); rows.push([b.name, `${num(q, dp)} ${many(b.unit, q)} × ₹${num(price, 2)}`, amounts[b.k]]);
  });
  else {
    const ft = o.priceBy === 'ft', q = Math.round(ft ? r.run / FT : r.area / FT ** 2);
    if (o.pRate > 0) rows.push([`${KINDS[o.type]}, supplied and fixed`, `${num(q)} ${ft ? 'ft' : 'sq ft'} × ₹${num(o.pRate, 2)}`, Math.round(q * o.pRate)]); else missing.push('the contractor’s price');
  }
  r.sides.forEach(x => x.gates.forEach(g => { const price = g.price || o.pGate; if (price > 0) rows.push([`Gate on ${x.name}`, `${len(g.width)} wide`, price]); else missing.push(`gate on ${x.name}`); }));
  if (o.pOther > 0) rows.push(['Transport and other', '', o.pOther]);
  o.items.forEach(x => { const q = x.qty > 0 ? x.qty : 1; if (x.price > 0) rows.push([x.name || 'Other item', `${num(q, 2)} × ₹${num(x.price, 2)}`, Math.round(q * x.price)]); else if (x.name) missing.push(x.name); });
  const net = rows.reduce((q, x) => q + x[2], 0), tax = Math.round(net * (o.tax || 0) / 100); if (tax) rows.push(['Tax (GST)', `${num(o.tax, 1)}% of ${rupees(net)}`, tax]);
  const total = net + tax;
  return { rows, missing, total, amounts, perFoot: r.run > 0 ? total / (r.run / FT) : 0 };
}
