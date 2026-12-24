// Top-view symbols for objects on the land. Drawn as plain SVG, in metres, centred on (0,0), front of buildings at +y.
// geom: rect = w × l footprint, round = diameter, line / poly = list of points.
export const CATS = { build: 'Buildings', tree: 'Trees and plants', land: 'Land and lines' };
export const TYPES = {
  house:   { cat: 'build', geom: 'rect', name: 'Tiled house', w: 9.144, l: 7.62 },
  temple:  { cat: 'build', geom: 'rect', name: 'Temple', w: 6.096, l: 9.144 },
  room:    { cat: 'build', geom: 'rect', name: 'Room, flat roof', w: 3.6576, l: 3.048 },
  toilet:  { cat: 'build', geom: 'rect', name: 'Washroom', w: 1.524, l: 1.8288 },
  shed:    { cat: 'build', geom: 'rect', name: 'Sheet-roof shed', w: 6.096, l: 3.6576 },
  tank:    { cat: 'build', geom: 'rect', name: 'Water tank', w: 3.048, l: 3.048 },
  well:    { cat: 'build', geom: 'round', name: 'Open well', d: 3.6576, size: 'Diameter' },
  bore:    { cat: 'build', geom: 'round', name: 'Borewell', d: 0.6, size: 'Diameter' },
  pole:    { cat: 'build', geom: 'round', name: 'Electric pole', d: 0.6, size: 'Diameter' },
  jack:    { cat: 'tree', geom: 'round', name: 'Jackfruit tree', d: 9 },
  mango:   { cat: 'tree', geom: 'round', name: 'Mango tree', d: 9 },
  coconut: { cat: 'tree', geom: 'round', name: 'Coconut palm', d: 7 },
  areca:   { cat: 'tree', geom: 'round', name: 'Areca palm', d: 3 },
  palmyra: { cat: 'tree', geom: 'round', name: 'Palmyra palm', d: 5 },
  banana:  { cat: 'tree', geom: 'round', name: 'Banana plant', d: 3 },
  bamboo:  { cat: 'tree', geom: 'round', name: 'Bamboo', d: 4 },
  tree:    { cat: 'tree', geom: 'round', name: 'Other tree', d: 6 },
  shrub:   { cat: 'tree', geom: 'round', name: 'Shrub or plant', d: 1.5 },
  flower:  { cat: 'tree', geom: 'round', name: 'Flower plant', d: 1.2 },
  crop:    { cat: 'tree', geom: 'rect', name: 'Vegetable bed', w: 6.096, l: 6.096 },
  slope:   { cat: 'land', geom: 'line', name: 'Slope', color: '#b3541e', max: 2 },
  path:    { cat: 'land', geom: 'line', name: 'Footpath', color: '#a58f6f' },
  road:    { cat: 'land', geom: 'line', name: 'Road', color: '#59636e' },
  fence:   { cat: 'land', geom: 'line', name: 'Fence', color: '#444b54' },
  wall:    { cat: 'land', geom: 'line', name: 'Compound wall', color: '#8f4a30' },
  power:   { cat: 'land', geom: 'line', name: 'Power line', color: '#d08a00' },
  stream:  { cat: 'land', geom: 'line', name: 'Stream or drain', color: '#2b7fc2' },
  pond:    { cat: 'land', geom: 'poly', name: 'Pond', color: '#2b7fc2', fill: '#a9d4f0' },
  garden:  { cat: 'land', geom: 'poly', name: 'Garden or other area', color: '#4d8f3a', fill: '#cfe6bd' },
};
export const typeOf = f => TYPES[f.type] || TYPES.tree;
export const isBuilding = f => typeOf(f).cat === 'build' && typeOf(f).geom === 'rect';

const n2 = v => +v.toFixed(3);
const P = a => a.map(p => n2(p[0]) + ' ' + n2(p[1])).join('L');
const poly = (a, fill, extra = '') => `<path d="M${P(a)}Z" fill="${fill}" ${extra}/>`;
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// One roof plane between the eave (a→b) and the ridge (d→c), with staggered tile courses.
function tiledFace(a, b, c, d, fill, u) {
  const len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const depth = len(lerp(a, b, .5), lerp(d, c, .5)), rows = Math.max(3, Math.min(9, Math.round(depth / u)));
  let path = '';
  for (let r = 0; r < rows; r++) {
    const l0 = lerp(a, d, r / rows), r0 = lerp(b, c, r / rows), l1 = lerp(a, d, (r + 1) / rows), r1 = lerp(b, c, (r + 1) / rows);
    if (r) path += `M${P([l0, r0])}`;
    const cols = Math.max(1, Math.min(24, Math.round(len(l0, r0) / (u * .8))));
    for (let k = 0; k < cols; k++) { const t = (k + (r % 2 ? .5 : 1)) / cols; if (t < .99) path += `M${P([lerp(l0, r0, t), lerp(l1, r1, t)])}`; }
  }
  return poly([a, b, c, d], fill) + `<path d="${path}" fill="none" stroke="#7e3216" stroke-opacity=".55" stroke-width="${n2(u * .1)}"/>`;
}
function house(w, l) {
  const x = w / 2, y = l / 2, m = Math.min(w, l), u = m / 9, h = m / 2, A = [-x, -y], B = [x, -y], C = [x, y], D = [-x, y];
  const R1 = w >= l ? [-x + h, 0] : [0, -y + h], R2 = w >= l ? [x - h, 0] : [0, y - h];
  const f = w >= l ? [[A, B, R2, R1, '#c9673d'], [B, C, R2, R2, '#b4532c'], [C, D, R1, R2, '#d97b4e'], [D, A, R1, R1, '#bd5a32']]
    : [[A, B, R1, R1, '#c9673d'], [B, C, R2, R1, '#b4532c'], [C, D, R2, R2, '#d97b4e'], [D, A, R1, R2, '#bd5a32']];
  return f.map(q => tiledFace(...q, u)).join('') +
    `<path d="M${P([A, R1, D])}M${P([B, w >= l ? R2 : R1])}M${P([C, R2])}${w >= l ? '' : `M${P([D, R2])}`}M${P([R1, R2])}" fill="none" stroke="#f0b08d" stroke-width="${n2(u * .32)}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<rect x="${n2(-x)}" y="${n2(-y)}" width="${n2(w)}" height="${n2(l)}" fill="none" stroke="#6e2a12" stroke-width="${n2(u * .22)}"/>` + door(y, m);
}
// Small mark showing the front of a building.
const door = (y, m) => `<path d="M${P([[-m * .1, y], [m * .1, y], [0, y + m * .11]])}Z" fill="#14202e"/>`;
function temple(w, l) {
  const x = w / 2, y = l / 2, m = Math.min(w, l), s = Math.min(w, l * .62), cy = -y + s / 2, k = m * .012;
  const st = `stroke="#6b5330" stroke-width="${n2(k)}"`;
  const sq = (h, c) => `<rect x="${n2(-h)}" y="${n2(cy - h)}" width="${n2(2 * h)}" height="${n2(2 * h)}" fill="${c}" ${st}/>`;
  let o = `<rect x="${n2(-x)}" y="${n2(-y)}" width="${n2(w)}" height="${n2(l)}" fill="#dcc79c" ${st}/>`;
  // Pillared hall in front
  const top = cy + s / 2, hall = y - top;
  if (hall > 0) {
    const hw = x * .82;
    o += `<rect x="${n2(-hw)}" y="${n2(top)}" width="${n2(2 * hw)}" height="${n2(hall * .88)}" fill="#efe0bd" ${st}/>`;
    for (let r = 0; r < 3; r++) for (const c of [-1, -.42, .42, 1]) o += `<circle cx="${n2(c * hw * .84)}" cy="${n2(top + hall * (.16 + r * .27))}" r="${n2(m * .028)}" fill="#a58350" ${st}/>`;
    o += `<rect x="${n2(-m * .07)}" y="${n2(top)}" width="${n2(m * .14)}" height="${n2(y - top)}" fill="#c9ad74"/>`;
  }
  // Stepped tower over the sanctum
  const h = s / 2;
  ['#c9a765', '#d7b877', '#e3c88c', '#eed8a4'].forEach((c, i) => {
    const q = h * (.94 - i * .19); o += sq(q, c);
    const r = h * .075 * (1 - i * .12);
    for (const a of [-1, 1]) for (const b of [-1, 1]) o += `<circle cx="${n2(a * (q - r * 1.3))}" cy="${n2(cy + b * (q - r * 1.3))}" r="${n2(r)}" fill="#a9803f" ${st}/>`;
    for (const [a, b] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) o += `<rect x="${n2(a * (q - r) - r)}" y="${n2(cy + b * (q - r) - r)}" width="${n2(2 * r)}" height="${n2(2 * r)}" fill="#b98f4b" ${st}/>`;
  });
  for (let i = 0; i < 8; i++) o += `<ellipse cx="0" cy="${n2(-h * .17)}" rx="${n2(h * .075)}" ry="${n2(h * .12)}" transform="translate(0 ${n2(cy)}) rotate(${i * 45})" fill="#c4553a" ${st}/>`;
  return o + `<circle cx="0" cy="${n2(cy)}" r="${n2(h * .11)}" fill="#f4b41a" stroke="#8a5a00" stroke-width="${n2(k)}"/><circle cx="0" cy="${n2(cy)}" r="${n2(h * .045)}" fill="#fff3c4"/>` + door(y, m);
}
function room(w, l) {
  const m = Math.min(w, l), p = m * .09, k = n2(m * .025), sw = w * .34, sl = l * .3;
  let o = `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l)}" fill="#9aa3ad" stroke="#3b444f" stroke-width="${k}"/>` +
    `<rect x="${n2(-w / 2 + p)}" y="${n2(-l / 2 + p)}" width="${n2(w - 2 * p)}" height="${n2(l - 2 * p)}" fill="#dfe3e7" stroke="#6d7782" stroke-width="${n2(k * .6)}"/>` +
    `<rect x="${n2(w / 2 - p - sw)}" y="${n2(-l / 2 + p)}" width="${n2(sw)}" height="${n2(sl)}" fill="#c3cad1" stroke="#6d7782" stroke-width="${n2(k * .6)}"/>`;
  let d = ''; for (let i = 1; i < 6; i++) d += `M${n2(w / 2 - p - sw + sw * i / 6)} ${n2(-l / 2 + p)}v${n2(sl)}`;
  return o + `<path d="${d}" stroke="#6d7782" stroke-width="${n2(k * .5)}"/>` + door(l / 2, m);
}
function shed(w, l) {
  const m = Math.min(w, l), k = n2(m * .02), N = Math.max(8, Math.min(30, Math.round(w / m * 12))); let d = '';
  for (let i = 1; i < N; i++) d += `M${n2(-w / 2 + w * i / N)} ${n2(-l / 2)}v${n2(l)}`;
  return `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l / 2)}" fill="#7fa3b8"/><rect x="${n2(-w / 2)}" y="0" width="${n2(w)}" height="${n2(l / 2)}" fill="#9dbccd"/>` +
    `<path d="${d}" stroke="#557a90" stroke-width="${k}"/><path d="M${n2(-w / 2)} 0h${n2(w)}" stroke="#e6f0f5" stroke-width="${n2(k * 2.4)}"/>` +
    `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l)}" fill="none" stroke="#35556a" stroke-width="${n2(k * 1.4)}"/>` + door(l / 2, m);
}
function tank(w, l) {
  const m = Math.min(w, l), p = m * .1; let d = '';
  for (let i = 1; i < 5; i++) { const y = -l / 2 + p + (l - 2 * p) * i / 5, q = (w - 2 * p) / 8; d += `M${n2(-w / 2 + p + q)} ${n2(y)}q${n2(q)} ${n2(-m * .06)} ${n2(2 * q)} 0t${n2(2 * q)} 0t${n2(2 * q)} 0`; }
  return `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l)}" fill="#aab3bb" stroke="#4a545e" stroke-width="${n2(m * .025)}"/><rect x="${n2(-w / 2 + p)}" y="${n2(-l / 2 + p)}" width="${n2(w - 2 * p)}" height="${n2(l - 2 * p)}" fill="#5fb0e5"/><path d="${d}" fill="none" stroke="#e2f3fd" stroke-width="${n2(m * .025)}"/>`;
}
function crop(w, l) {
  const N = Math.max(3, Math.min(10, Math.round(w / Math.min(w, l) * 5))), k = w / N; let o = `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l)}" fill="#b98f63" stroke="#7a5a38" stroke-width="${n2(k * .08)}"/>`;
  const M = Math.max(3, Math.min(14, Math.round(l / k * 1.4)));
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) o += `<circle cx="${n2(-w / 2 + k * (i + .5))}" cy="${n2(-l / 2 + l * (j + .5) / M)}" r="${n2(Math.min(k * .34, l / M * .5))}" fill="${(i + j) % 2 ? '#5c9b3d' : '#74b34f'}"/>`;
  return o;
}

// ---- Round symbols, drawn in a 100-unit box ----
function blob(r, n, depth, ph = 0) {
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = ph + i / n * 6.28318, b = ph + (i - .5) / n * 6.28318, p = [Math.cos(a) * r * (1 - depth), Math.sin(a) * r * (1 - depth)], c = [Math.cos(b) * r * (1 + depth), Math.sin(b) * r * (1 + depth)];
    d += i ? `Q${n2(c[0])} ${n2(c[1])} ${n2(p[0])} ${n2(p[1])}` : `M${n2(p[0])} ${n2(p[1])}`;
  }
  return d + 'Z';
}
const canopy = (c, n) => `<path d="${blob(44, n, .11)}" fill="${c[0]}" stroke="${c[3]}" stroke-width="1.6"/><path d="${blob(31, n - 2, .13, .4)}" fill="${c[1]}"/><path d="${blob(17, 6, .16, .9)}" fill="${c[2]}"/>`;
const ring = (n, r, f, ph = 0) => Array.from({ length: n }, (_, i) => { const a = ph + i / n * 6.28318; return f(Math.cos(a) * r, Math.sin(a) * r, a * 57.2958, i); }).join('');
function frond(len, wid, cuts) {          // palm leaf along +x with a few clean leaflet cuts
  const up = [], dn = [];
  for (let i = 0; i <= cuts; i++) {
    const t = i / cuts, h = wid * Math.sin(Math.PI * Math.pow(Math.min(t, .97), .7)), x = 3 + t * len;
    up.push([x, -h]); dn.unshift([x, h]);
    if (i && i < cuts) { up.push([x - len * .035, -h * .55]); dn.unshift([x - len * .035, h * .55]); }
  }
  return `M${P([...up, ...dn])}Z`;
}
const palm = (n, len, wid, teeth, a, b, rib) => { const d = frond(len, wid, teeth);
  return ring(n, 0, (x, y, g, i) => `<g transform="rotate(${n2(g)})"><path d="${d}" fill="${i % 2 ? a : b}" stroke="#24491d" stroke-width=".7"/><path d="M4 0H${len}" stroke="${rib}" stroke-width="1.2"/></g>`, .2); };
const ROUND = {
  jack: () => canopy(['#2c6430', '#3d8039', '#5a9c46', '#1b4420'], 11) + ring(5, 25, (x, y, g) => `<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="8" ry="5.4" transform="rotate(${n2(g)} ${n2(x)} ${n2(y)})" fill="#cdb83e" stroke="#75691b" stroke-width="1.2" stroke-dasharray="1.3 1"/>`, .5),
  mango: () => canopy(['#3f7d2f', '#549a3a', '#74b64c', '#27521d'], 13) + ring(9, 27, (x, y) => `<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="3.6" ry="4.8" fill="#f39c1f" stroke="#a85c07" stroke-width=".9"/>`, .2),
  coconut: () => palm(9, 45, 9, 7, '#4f9440', '#67ad4c', '#c9d98a') + ring(5, 7.5, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="4.4" fill="#a8762f" stroke="#5d3c10" stroke-width="1"/>`) + '<circle r="4" fill="#6b4a22"/>',
  areca: () => palm(7, 45, 7.5, 5, '#2f8a62', '#45a578', '#d3ecb9') + ring(6, 7, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="3.2" fill="#f07c1c" stroke="#8d3f04" stroke-width=".8"/>`) + '<circle r="3.4" fill="#d9cf9a"/>',
  banana: () => ring(7, 0, (x, y, g, i) => `<g transform="rotate(${n2(g)})"><path d="M3 0C12 -15 36 -14 48 0C36 14 12 15 3 0Z" fill="${i % 2 ? '#8cc63f' : '#a5d65a'}" stroke="#4d7d1c" stroke-width="1.1"/><path d="M4 0H46M15 0l4 -9M24 0l4 -10M33 0l3 -8M15 0l4 9M24 0l4 10M33 0l3 8" fill="none" stroke="#e7f5bd" stroke-width="1.1"/></g>`, .15) + '<circle r="6" fill="#d9c24c" stroke="#7d6a14" stroke-width="1"/>',
  palmyra: () => ring(9, 0, (x, y, g, i) => `<g transform="rotate(${n2(g)})"><path d="M4 0L30 -17L36 -10L43 -9L41 -3L47 0L41 3L43 9L36 10L30 17Z" fill="${i % 2 ? '#6c9a3b' : '#86b34c'}" stroke="#3a5a1c" stroke-width="1"/><path d="M6 0H42M8 0L34 -9M8 0L34 9" stroke="#d3e3a4" stroke-width="1"/></g>`) + ring(4, 6.5, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="4.6" fill="#4a2b3f" stroke="#26141f" stroke-width="1"/>`, .4),
  bamboo: () => `<path d="${blob(43, 10, .1)}" fill="#b9d58a" stroke="#6f9440" stroke-width="1.6"/>` + ring(12, 27, (x, y, g) => `<path d="M-13 0Q0 -6 15 0Q0 6 -13 0Z" transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(g + 35)})" fill="#5f9132"/>`) + ring(6, 13, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="5" fill="#e6d36a" stroke="#8a7a22" stroke-width="1.6"/><circle cx="${n2(x)}" cy="${n2(y)}" r="1.8" fill="#8a7a22"/>`, .3),
  tree: () => canopy(['#4a8540', '#619e50', '#82b96a', '#2d5627'], 9) + '<circle r="3.6" fill="#6b4a22"/>',
  shrub: () => `<path d="${blob(40, 7, .2)}" fill="#7fae45" stroke="#4b6f22" stroke-width="2.4"/><path d="${blob(20, 6, .2, .5)}" fill="#a3cb67"/>`,
  flower: () => `<path d="${blob(42, 8, .16)}" fill="#6ca548" stroke="#3f6b27" stroke-width="2.2"/>` + ring(5, 23, (x, y) => ring(5, 6, (a, b) => `<circle cx="${n2(x + a)}" cy="${n2(y + b)}" r="5" fill="#e85d8a"/>`) + `<circle cx="${n2(x)}" cy="${n2(y)}" r="4" fill="#ffd34d"/>`),
  well: () => `<circle r="47" fill="#a9a296" stroke="#4d483f" stroke-width="2"/>` + ring(16, 0, (x, y, g) => `<path d="M34 0H47" transform="rotate(${n2(g)})" stroke="#5d574c" stroke-width="2"/>`) + '<circle r="33" fill="#2f7fb8" stroke="#3b362d" stroke-width="2.4"/><path d="M-20 -6q10 -7 20 0t20 0M-16 10q8 -6 16 0t16 0" fill="none" stroke="#bfe3f7" stroke-width="3"/>',
  bore: () => '<circle r="46" fill="#fff" stroke="#1d5f92" stroke-width="7"/><circle r="22" fill="#2b7fc2"/><path d="M-46 0H46M0 -46V46" stroke="#1d5f92" stroke-width="5"/>',
  pole: () => '<circle r="46" fill="#fff" stroke="#14202e" stroke-width="6"/><path d="M8 -32L-18 6H0L-8 32L18 -6H0Z" fill="#e0a100" stroke="#14202e" stroke-width="3" stroke-linejoin="round"/>',
};
// Washroom seen from above: floor tiles, toilet with cistern, wash basin.
function toilet(w, l) {
  const m = Math.min(w, l), k = m * .03, p = m * .07, W = w - 2 * p, H = l - 2 * p; let g = '';
  for (let x = -W / 2 + m * .16; x < W / 2; x += m * .16) g += `M${n2(x)} ${n2(-H / 2)}v${n2(H)}`;
  for (let y = -H / 2 + m * .16; y < H / 2; y += m * .16) g += `M${n2(-W / 2)} ${n2(y)}h${n2(W)}`;
  const st = `stroke="#33546b" stroke-width="${n2(k)}"`, tx = -W / 2 + m * .27, ty = -H / 2, bx = W / 2 - m * .2, by = -H / 2 + m * .2;
  return `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l)}" fill="#4f7b96"/><rect x="${n2(-W / 2)}" y="${n2(-H / 2)}" width="${n2(W)}" height="${n2(H)}" fill="#d5ebf5"/><path d="${g}" stroke="#a9cfe0" stroke-width="${n2(k * .6)}"/>` +
    `<rect x="${n2(tx - m * .19)}" y="${n2(ty + m * .02)}" width="${n2(m * .38)}" height="${n2(m * .15)}" rx="${n2(m * .03)}" fill="#fff" ${st}/><ellipse cx="${n2(tx)}" cy="${n2(ty + m * .39)}" rx="${n2(m * .16)}" ry="${n2(m * .22)}" fill="#fff" ${st}/><ellipse cx="${n2(tx)}" cy="${n2(ty + m * .4)}" rx="${n2(m * .09)}" ry="${n2(m * .13)}" fill="#8cc7e2"/>` +
    `<circle cx="${n2(bx)}" cy="${n2(by)}" r="${n2(m * .15)}" fill="#fff" ${st}/><circle cx="${n2(bx)}" cy="${n2(by)}" r="${n2(m * .085)}" fill="#8cc7e2"/>` + door(l / 2, m);
}
const RECT = { house, temple, toilet, room, shed, tank, crop };

// Inner SVG for a rect or round object, in metres.
export function drawSymbol(type, w, l) {
  if (RECT[type]) return RECT[type](w, l);
  return `<g transform="scale(${n2(w / 100)})">${(ROUND[type] || ROUND.tree)()}</g>`;
}
export const roundInner = type => (ROUND[type] || ROUND.tree)();

// Line work in sheet units. pts = [[x,y],...], u = pen size (1 = 1 mm on the plan).
export function lineSVG(type, pts, u = 1) {
  const c = TYPES[type].color, d = 'M' + P(pts), cap = 'stroke-linecap="round"';
  const S = (w, col = c, x = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${n2(w * u)}" stroke-linejoin="round" ${x}/>`;
  const at = step => { const o = []; let next = step / 2, run = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (L && next <= run + L) { const p = lerp(a, b, (next - run) / L); o.push([p[0], p[1], Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.2958]); next += step; } run += L; } return o; };
  if (type === 'path') return S(1.9, c, cap) + S(1.4, '#efe3cb', cap) + S(.3, c, `${cap} stroke-dasharray="0 ${n2(1.4 * u)}"`);
  if (type === 'road') return S(2.8) + S(.25, '#fff', `stroke-dasharray="${n2(1.4 * u)} ${n2(1.1 * u)}"`);
  if (type === 'wall') return S(1.1) + S(.7, '#d08a68') + S(.7, c, `stroke-dasharray="${n2(.18 * u)} ${n2(1.3 * u)}"`);
  if (type === 'stream') return S(1.3, c, cap) + S(.7, '#a9d4f0', cap);
  if (type === 'fence') return S(.35) + at(2.6 * u).map(q => `<rect x="${n2(-.45 * u)}" y="${n2(-.45 * u)}" width="${n2(.9 * u)}" height="${n2(.9 * u)}" transform="translate(${n2(q[0])} ${n2(q[1])}) rotate(${n2(q[2])})" fill="#fff" stroke="${c}" stroke-width="${n2(.28 * u)}"/>`).join('');
  if (type === 'power') return S(.4, c, `stroke-dasharray="${n2(1.8 * u)} ${n2(.8 * u)}"`) + at(9 * u).map(q => `<g transform="translate(${n2(q[0])} ${n2(q[1])}) scale(${n2(.036 * u)})">${ROUND.pole()}</g>`).join('');
  if (type === 'slope') {          // arrow pointing downhill, wide at the top
    const a = pts[0], b = pts.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / L, y = (b[1] - a[1]) / L, h = Math.min(3 * u, L * .4), w = h * .5;
    const Q = (f, s) => [b[0] - x * f - y * s, b[1] - y * f + x * s];
    let t = ''; for (let k = 0; k < 3; k++) { const f = L - (L - h) * k * .22, s = w * (1 - k * .25); t += `M${P([Q(f, s), Q(f, -s)])}`; }
    return `<path d="M${P([a, Q(h * .8, 0)])}${t}" stroke="${c}" stroke-width="${n2(.5 * u)}" fill="none" ${cap}/><path d="M${P([b, Q(h, w), Q(h, -w)])}Z" fill="${c}"/>`;
  }
  return S(.6);
}
export function areaSVG(type, pts, u = 1) {
  const t = TYPES[type]; return `<path d="M${P(pts)}Z" fill="${t.fill}" fill-opacity=".85" stroke="${t.color}" stroke-width="${n2(.5 * u)}" stroke-linejoin="round"/>`;
}

// Small standalone picture for menus, legends and tables.
export function iconSVG(type, px = 44) {
  const t = TYPES[type] || TYPES.tree; let v;
  if (t.geom === 'rect') { const k = 88 / Math.max(t.w, t.l); v = `<g transform="scale(${n2(k)})">${drawSymbol(type, t.w, t.l)}</g>`; }
  else if (t.geom === 'round') v = roundInner(type);
  else if (t.geom === 'poly') v = `<path d="M-38 -14Q-20 -42 10 -34T42 4T8 34T-34 20Z" fill="${t.fill}" stroke="${t.color}" stroke-width="5"/>`;
  else v = lineSVG(type, type === 'slope' ? [[-36, -30], [36, 30]] : type === 'stream' ? [[-42, 12], [-24, -8], [-4, 6], [16, 10], [42, -14]] : type === 'path' ? [[-40, 24], [-12, 10], [10, -8], [40, -22]] : [[-46, 0], [46, 0]], { slope: 11, fence: 13, wall: 20, power: 11 }[type] || 10);
  return `<svg class="sym" width="${px}" height="${px}" viewBox="-50 -50 100 100" aria-hidden="true">${v}</svg>`;
}
// Every object is named on the plan, so nobody has to guess what a picture means.
export const lettering = f => f.name || { room: 'Room', shed: 'Shed', coconut: 'Coconut', areca: 'Areca', palmyra: 'Palmyra', jack: 'Jackfruit', mango: 'Mango', banana: 'Banana', tree: 'Tree', shrub: 'Plant', flower: 'Flowers', stream: 'Stream', garden: 'Garden', well: 'Well', pole: 'Pole', path: 'Path', wall: 'Wall' }[f.type] || typeOf(f).name;
