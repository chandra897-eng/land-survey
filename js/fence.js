// Fence and compound wall quantities, worked out from the surveyed boundary. Never part of the survey report.
export const FENCE_DEFAULTS = {
  type: 'wire', height: 1.524, depth: 0.6096, spacing: 2.4384, lines: 3, wallLines: 0, extra: 5, roll: 200, perKg: 0, meshRoll: 15,
  stays: true, concrete: true, post: 0.1524, hole: 0.3048, block: 'b6', off: [], gates: [],
  // Weight of one roll (kg), unit the rolls are sold in, and prices in rupees. 0 = not entered.
  rollKg: 0, meshKg: 0, rollUnit: 'm', wireUnit: 'ft', wireBy: 'kg', meshBy: 'roll', wholeRolls: true,
  pPost: 0, pStay: 0, pWire: 0, pMesh: 0, pBlock: 0, pCement: 0, pSand: 0, pStone: 0, pGate: 0, pLabour: 0, pOther: 0,
};
export const SOLD_BY = { kg: 'kg', roll: 'roll', m: 'metre', ft: 'foot' };
// Sizes without the 10 mm joint: length, height, thickness (m)
export const BLOCKS = {
  b4: { name: 'Concrete block, 4 inch wall', s: [.4, .2, .1] }, b6: { name: 'Concrete block, 6 inch wall', s: [.4, .2, .15] }, b8: { name: 'Concrete block, 8 inch wall', s: [.4, .2, .2] },
  r4: { name: 'Red brick, 4½ inch wall', s: [.23, .075, .11] }, r9: { name: 'Red brick, 9 inch wall', s: [.23, .075, .11], double: true },
};
const J = .01, up = v => Math.ceil(v - 1e-6);

export function fenceQuantities(P, opt) {
  const o = { ...FENCE_DEFAULTS, ...opt }, n = P.lines.length, ends = new Set(), gates = o.gates.filter(g => g.width > 0);
  const r = { sides: [], errors: [], gatePosts: 0, linePosts: 0, run: 0, gateWidth: 0, fenced: 0, widest: 0 };
  const posts = !(o.type === 'wall' && !(o.spacing > 0));
  P.lines.forEach((q, i) => {
    const l = { ...q, length: q.arc ?? q.length };                 // a curved side is fenced around the bend
    if (o.off.includes(i)) return;
    const g = gates.filter(x => x.side === i), gw = g.reduce((a, x) => a + x.width, 0), net = l.length - gw;
    if (net <= 0) { r.errors.push(`The gates on side ${l.from}–${l.to} are wider than the side.`); return; }
    const runs = g.length + 1, len = net / runs, bays = posts ? Math.max(1, up(len / o.spacing - .02)) : 0;       // up to 2% wider rather than one more pillar
    r.sides.push({ i, name: `${l.from}–${l.to}`, length: l.length, net, bays, runs, gates: g });
    ends.add(i); ends.add((i + 1) % n);
    r.gatePosts += 2 * g.length; r.linePosts += posts ? runs * (bays - 1) : 0; r.run += net; r.gateWidth += gw; r.fenced += l.length;
    if (posts) r.widest = Math.max(r.widest, len / bays);
  });
  r.gates = r.gatePosts / 2; r.cornerPosts = posts ? ends.size : 0; if (!posts) r.gatePosts = 0;
  r.posts = r.cornerPosts + r.gatePosts + r.linePosts; r.postLength = o.height + o.depth;
  // Stay pillars: two where the fence turns or ends at a corner, one at each gate pillar
  const on = i => !o.off.includes((i + n) % n), turns = i => on(i) && on(i - 1) && Math.abs(P.angles[i] - 180) < 20;
  r.stays = o.type !== 'wall' && o.stays ? [...ends].reduce((a, i) => a + (turns(i) ? 0 : on(i) && on(i - 1) ? 2 : 1), 0) + r.gatePosts : 0;
  const k = 1 + o.extra / 100;
  r.lines = o.type === 'wall' ? o.wallLines : o.lines;
  r.wire = r.run * r.lines; r.wireBuy = r.wire * k; r.rolls = o.roll > 0 ? up(r.wireBuy / o.roll) : 0; r.kg = o.rollKg > 0 && o.roll > 0 ? (o.wholeRolls ? r.rolls * o.rollKg : r.wireBuy / o.roll * o.rollKg) : o.perKg > 0 ? r.wireBuy / o.perKg : 0;
  r.lineHeights = o.type === 'wall' ? [] : Array.from({ length: r.lines }, (_, i) => (i + 1) * (o.height - .05) / r.lines);
  if (o.type === 'mesh') { r.meshLength = r.run * k; r.meshArea = r.run * o.height; r.meshRolls = o.meshRoll > 0 ? up(r.meshLength / o.meshRoll) : 0; }
  const mix = (v, dry, c, s, a) => { const u = v * dry / (c + s + a); return { bags: u * c * 1440 / 50, sand: u * s, stone: u * a }; };      // cement 1440 kg/m³, 50 kg bags
  const m = r.mats = { bags: 0, sand: 0, stone: 0 }, add = x => { m.bags += x.bags; m.sand += x.sand; m.stone += x.stone; };
  if (o.type === 'wall') {
    const b = BLOCKS[o.block], t = b.double ? b.s[2] * 2 + J : b.s[2], H = o.height + o.depth;
    r.wallArea = r.run * H; r.thick = t;
    r.perM2 = (b.double ? 2 : 1) / ((b.s[0] + J) * (b.s[1] + J));
    const count = r.wallArea * r.perM2; r.blocks = up(count * k);
    r.mortar = Math.max(0, r.wallArea * t - count * b.s[0] * b.s[1] * b.s[2]); add(mix(r.mortar * k, 1.33, 1, 6, 0));
    r.plaster = 2 * r.run * o.height;
  }
  if (o.concrete && r.posts && o.type !== 'wall') {
    r.concrete = (r.posts + r.stays) * Math.max(0, Math.PI / 4 * o.hole ** 2 - o.post ** 2) * o.depth; add(mix(r.concrete * k, 1.54, 1, 2, 4));
  }
  if (r.cornerPosts + r.linePosts === 0 && !r.run) r.errors.push('Choose at least one side.');
  return r;
}

// Cost from the quantities and the prices entered. rows: [name, how it was worked out, amount]; missing: what still needs a price.
const num = (v, d = 0) => v.toLocaleString('en-IN', { maximumFractionDigits: d });
export const rupees = v => '₹' + Math.round(v).toLocaleString('en-IN');
export function fenceCost(o, r) {
  const rows = [], missing = [], each = (name, qty, unit, price, d = 0) => { if (!(qty > 0)) return; if (price > 0) rows.push([name, `${num(qty, d)} ${unit} × ₹${num(price, 2)}`, qty * price]); else missing.push(name.toLowerCase()); };
  const roll = (name, len, size, rolls, kg, by, price) => {
    if (!(len > 0)) return;
    if (!(price > 0)) return missing.push(name.toLowerCase());
    const buy = o.wholeRolls && size > 0 ? rolls * size : len;
    if (by === 'kg' && !(kg > 0)) return missing.push(`${name.toLowerCase()} (enter the weight of one roll)`);
    if (by === 'roll' && !(size > 0)) return missing.push(`${name.toLowerCase()} (enter the length of one roll)`);
    each(name, by === 'kg' ? kg : by === 'roll' ? rolls : by === 'm' ? buy : buy / .3048, by === 'kg' ? 'kg' : by === 'roll' ? (rolls === 1 ? 'roll' : 'rolls') : by === 'm' ? 'm' : 'ft', price, by === 'kg' ? 1 : 0);
  };
  each(o.type === 'wall' ? 'Wall pillars' : 'Pillars', r.posts, 'pillars', o.pPost);
  each('Support pillars', r.stays, 'pillars', o.pStay || o.pPost);
  if (o.type === 'mesh') roll('Chain link mesh', r.meshLength, o.meshRoll, r.meshRolls, o.meshRoll > 0 && o.meshKg > 0 ? (o.wholeRolls ? r.meshRolls : r.meshLength / o.meshRoll) * o.meshKg : 0, o.meshBy, o.pMesh);
  if (r.lines) roll('Barbed wire', r.wireBuy, o.roll, r.rolls, r.kg, o.wireBy, o.pWire);
  if (o.type === 'wall') each('Blocks or bricks', r.blocks, 'pieces', o.pBlock);
  if (r.mats.bags > .01) { each('Cement', Math.ceil(r.mats.bags - 1e-6), 'bags', o.pCement); each('Sand', r.mats.sand / .3048 ** 3, 'cu ft', o.pSand); each('Stone chips', r.mats.stone / .3048 ** 3, 'cu ft', o.pStone); }
  each('Gates', r.gates, r.gates === 1 ? 'gate' : 'gates', o.pGate);
  each('Labour', r.run / .3048, 'ft of fence', o.pLabour);
  if (o.pOther > 0) rows.push(['Transport and other', '', o.pOther]);
  const total = rows.reduce((q, x) => q + x[2], 0);
  return { rows, missing, total, perFoot: r.run > 0 ? total / (r.run / .3048) : 0 };
}
