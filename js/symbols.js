// Top-view symbols for objects on the land. Drawn as plain SVG, in metres, centred on (0,0), front of buildings at +y.
// geom: rect = w × l footprint, round = diameter, line / poly = list of points.
export const CATS = { build: 'Buildings', resort: 'Resort', tree: 'Plants', land: 'Land' };
export const TYPES = {
  house:   { cat: 'build', geom: 'rect', name: 'Tiled house', w: 9.144, l: 7.62 },
  temple:  { cat: 'build', geom: 'rect', name: 'Temple', w: 6.096, l: 9.144 },
  room:    { cat: 'build', geom: 'rect', name: 'Room, flat roof', w: 3.6576, l: 3.048 },
  toilet:  { cat: 'build', geom: 'rect', name: 'Washroom', w: 1.524, l: 1.8288 },
  shed:    { cat: 'build', geom: 'rect', name: 'Sheet-roof shed', w: 6.096, l: 3.6576 },
  tank:    { cat: 'build', geom: 'rect', name: 'Water tank', w: 3.048, l: 3.048 },
  rtank:   { cat: 'build', geom: 'round', name: 'Round water tank', d: 1.8288, size: 'Width across' },
  shop:    { cat: 'build', geom: 'rect', name: 'Shop', w: 3.6576, l: 3.6576 },
  other:   { cat: 'build', geom: 'rect', name: 'Other building', w: 6.096, l: 6.096 },
  cattle:  { cat: 'build', geom: 'rect', name: 'Cattle shed', w: 6.096, l: 4.572 },
  septic:  { cat: 'build', geom: 'rect', name: 'Septic tank', w: 3.048, l: 1.8288 },
  well:    { cat: 'build', geom: 'round', name: 'Open well', d: 3.6576, size: 'Diameter' },
  bore:    { cat: 'build', geom: 'round', name: 'Borewell', d: 0.6, size: 'Diameter' },
  pole:    { cat: 'build', geom: 'round', name: 'Electric pole', d: 0.6, size: 'Diameter' },
  light:   { cat: 'build', geom: 'round', name: 'Street light', d: 0.6, size: 'Diameter' },
  tap:     { cat: 'build', geom: 'round', name: 'Water tap', d: 0.6, size: 'Diameter' },
  pool:    { cat: 'resort', geom: 'rect', name: 'Swimming pool', w: 12.192, l: 6.096 },
  resto:   { cat: 'resort', geom: 'rect', name: 'Restaurant', w: 12.192, l: 9.144 },
  cottage: { cat: 'resort', geom: 'rect', name: 'Thatched cottage', w: 6.096, l: 6.096 },
  hotel:   { cat: 'resort', geom: 'rect', name: 'Hotel or office block', w: 18.288, l: 10.668 },
  hall:    { cat: 'resort', geom: 'rect', name: 'Function hall', w: 12.192, l: 18.288 },
  gazebo:  { cat: 'resort', geom: 'round', name: 'Gazebo', d: 4.572, size: 'Diameter' },
  parking: { cat: 'resort', geom: 'rect', name: 'Parking', w: 15.24, l: 5.4864 },
  court:   { cat: 'resort', geom: 'rect', name: 'Sports court', w: 6.096, l: 13.4112 },
  play:    { cat: 'resort', geom: 'rect', name: 'Children’s play area', w: 9.144, l: 7.62 },
  lawn:    { cat: 'resort', geom: 'poly', name: 'Grass, lawn', color: '#5f9d3f', fill: '#a9d67c' },
  jack:    { cat: 'tree', geom: 'round', name: 'Jackfruit tree', d: 9 },
  mango:   { cat: 'tree', geom: 'round', name: 'Mango tree', d: 9 },
  coconut: { cat: 'tree', geom: 'round', name: 'Coconut palm', d: 7 },
  areca:   { cat: 'tree', geom: 'round', name: 'Areca palm', d: 3 },
  palmyra: { cat: 'tree', geom: 'round', name: 'Palmyra palm', d: 5 },
  banana:  { cat: 'tree', geom: 'round', name: 'Banana plant', d: 3 },
  bamboo:  { cat: 'tree', geom: 'round', name: 'Bamboo', d: 4 },
  neem:    { cat: 'tree', geom: 'round', name: 'Neem tree', d: 8 },
  teak:    { cat: 'tree', geom: 'round', name: 'Teak tree', d: 5 },
  cashew:  { cat: 'tree', geom: 'round', name: 'Cashew tree', d: 7 },
  ficus:   { cat: 'tree', geom: 'round', name: 'Ficus tree', d: 10 },
  coffee:  { cat: 'tree', geom: 'round', name: 'Coffee plant', d: 1.8 },
  pepper:  { cat: 'tree', geom: 'round', name: 'Pepper vine', d: 1.5 },
  tree:    { cat: 'tree', geom: 'round', name: 'Other tree', d: 5 },
  shrub:   { cat: 'tree', geom: 'round', name: 'Shrub or plant', d: 1.5 },
  flower:  { cat: 'tree', geom: 'round', name: 'Flower plant', d: 1.2 },
  crop:    { cat: 'tree', geom: 'rect', name: 'Vegetable bed', w: 6.096, l: 6.096 },
  gate:    { cat: 'land', geom: 'line', name: 'Gate', color: '#1f2a36', max: 2 },
  slope:   { cat: 'land', geom: 'line', name: 'Slope', color: '#b3541e', max: 2 },
  bund:    { cat: 'land', geom: 'line', name: 'Raised edge or bank', color: '#7a4f22', w: 0.6096 },
  road:    { cat: 'land', geom: 'line', name: 'Road', color: '#59636e', w: 3.6576 },
  path:    { cat: 'land', geom: 'line', name: 'Footpath', color: '#a58f6f', w: 1.2192 },
  steps:   { cat: 'land', geom: 'line', name: 'Steps', color: '#59626b', w: 1.2192 },
  trench:  { cat: 'land', geom: 'line', name: 'Water trench', color: '#2b8fd0', w: 0.6096 },
  stone:   { cat: 'land', geom: 'round', name: 'Boundary stone', d: 0.5, size: 'Width' },
  culvert: { cat: 'land', geom: 'line', name: 'Culvert or bridge', color: '#6b5b4a', max: 2 },
  fence:   { cat: 'land', geom: 'line', name: 'Fence', color: '#444b54' },
  wall:    { cat: 'land', geom: 'line', name: 'Compound wall', color: '#8f4a30' },
  power:   { cat: 'land', geom: 'line', name: 'Power line', color: '#d08a00' },
  stream:  { cat: 'land', geom: 'line', name: 'Stream or drain', color: '#2b7fc2' },
  pond:    { cat: 'land', geom: 'poly', name: 'Pond', color: '#2b7fc2', fill: '#a9d4f0' },
  garden:  { cat: 'land', geom: 'poly', name: 'Garden or other area', color: '#4d8f3a', fill: '#cfe6bd' },
  mark:    { cat: '', geom: 'poly', name: 'Marked outline', color: '#1f2a36', fill: '#ffe88a' },     // measured, not yet given a use
};
export const typeOf = f => TYPES[f.type] || TYPES.tree;
const NOT_ROOFED = ['pool', 'parking', 'court', 'play', 'tank', 'crop'];
export const isBuilding = f => typeOf(f).geom === 'rect' && !NOT_ROOFED.includes(f.type);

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
  rtank: () => '<circle r="47" fill="#c9d1d4" stroke="#4d565b" stroke-width="3"/><circle r="38" fill="#3fa0dc" stroke="#4d565b" stroke-width="2"/><path d="M-22 -8q11 -8 22 0t22 0M-18 12q9 -7 18 0t18 0" fill="none" stroke="#d9f0ff" stroke-width="3.4"/>',
  gazebo: () => { const v = Array.from({ length: 8 }, (_, i) => [Math.cos((i + .5) * .7854) * 47, Math.sin((i + .5) * .7854) * 47]); return v.map((p, i) => poly([[0, 0], p, v[(i + 1) % 8]], i % 2 ? '#3f8f86' : '#57ada2', 'stroke="#1d4f49" stroke-width="1.6" stroke-linejoin="round"')).join('') + '<circle r="8" fill="#f4d58a" stroke="#1d4f49" stroke-width="2"/>'; },
  light: () => '<circle r="46" fill="#fff" stroke="#14202e" stroke-width="6"/><path d="M-8 34V-14Q-8 -30 14 -30" fill="none" stroke="#14202e" stroke-width="7" stroke-linecap="round"/><path d="M4 -24H30L24 -8H10Z" fill="#ffc928" stroke="#14202e" stroke-width="3"/><path d="M-20 34H6" stroke="#14202e" stroke-width="7" stroke-linecap="round"/>',
  tap: () => '<circle r="46" fill="#fff" stroke="#1d5f92" stroke-width="6"/><path d="M-30 -6H10Q24 -6 24 10V14H10V8H-30Z" fill="#8e9aa3" stroke="#14202e" stroke-width="3"/><path d="M-10 -6V-18M-22 -20H4" stroke="#14202e" stroke-width="6" stroke-linecap="round"/><path d="M17 20Q26 32 17 36Q8 32 17 20Z" fill="#2b7fc2"/>',
  stone: () => '<circle r="46" fill="#fff" stroke="#c00000" stroke-width="6"/><path d="M-18 26V-14Q0 -34 18 -14V26Z" fill="#b9bfc3" stroke="#14202e" stroke-width="4"/><path d="M-9 -4L9 12M9 -4L-9 12" stroke="#c00000" stroke-width="5"/>',
  neem: () => canopy(['#3c7a45', '#5a9a58', '#86bb74', '#234d2a'], 15) + '<circle r="3.4" fill="#5d4526"/>',
  teak: () => canopy(['#5b8f3a', '#7dad4c', '#a4cc6a', '#38601f'], 6) + '<circle r="4" fill="#8a6a3c"/>',
  cashew: () => canopy(['#4d8a3c', '#6aa64b', '#93c468', '#2d5a22'], 11) + ring(7, 27, (x, y, g) => `<path transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(g)})" d="M-4 -5Q6 -5 5 5Q-6 5 -4 -5Z" fill="#e4572e" stroke="#8c2c12" stroke-width="1"/>`, .3),
  ficus: () => canopy(['#1f5a3a', '#2f7a4c', '#4d9a63', '#103822'], 17) + ring(12, 36, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="2.6" fill="#c9a26a" stroke="#5d3c10" stroke-width=".9"/>`) + ring(7, 0, (x, y, g) => `<path d="M5 0Q13 -4 21 0" transform="rotate(${n2(g)})" fill="none" stroke="#8a6a3c" stroke-width="2.6" stroke-linecap="round"/>`) + '<circle r="6.5" fill="#8a6a3c" stroke="#4a3010" stroke-width="1.2"/>',
  coffee: () => canopy(['#2f6b3a', '#478a4a', '#6cab60', '#1d4526'], 9) + ring(9, 24, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="3.4" fill="#c62f2f" stroke="#7a1414" stroke-width=".8"/>`, .2),
  pepper: () => canopy(['#3a7d4d', '#559a5f', '#7dbb7a', '#22502f'], 7) + ring(6, 22, (x, y, g) => `<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="7" ry="2.4" transform="rotate(${n2(g)} ${n2(x)} ${n2(y)})" fill="#a9c94a" stroke="#4a6414" stroke-width=".8"/>`, .4),
  bore: () => '<circle r="46" fill="#fff" stroke="#1d5f92" stroke-width="7"/><circle r="22" fill="#2b7fc2"/><path d="M-46 0H46M0 -46V46" stroke="#1d5f92" stroke-width="5"/>',
  pole: () => '<circle r="46" fill="#fff" stroke="#14202e" stroke-width="6"/><path d="M8 -32L-18 6H0L-8 32L18 -6H0Z" fill="#e0a100" stroke="#14202e" stroke-width="3" stroke-linejoin="round"/>',
};
// ---- Pictures kept ready for trees the user names. Not shown in any menu: a new name takes the next free one. ----
const dots = (n, r, z, f, st, ph = 0) => ring(n, r, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="${z}" fill="${f}" stroke="${st}" stroke-width="1"/>`, ph);
const leaves = (n, d, a, b, st, ph = 0) => ring(n, 0, (x, y, g, i) => `<path d="${d}" transform="rotate(${n2(g)})" fill="${i % 2 ? a : b}" stroke="${st}" stroke-width="1.2" stroke-linejoin="round"/>`, ph);
const bloom = (n, r, z, f, mid, ph = 0) => ring(n, r, (x, y) => ring(5, z, (a, b) => `<circle cx="${n2(x + a)}" cy="${n2(y + b)}" r="${n2(z * .8)}" fill="${f}"/>`) + `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(z * .6)}" fill="${mid}"/>`, ph);
const G1 = ['#3d8039', '#5a9c46', '#86bd62', '#1f4a22'], G2 = ['#6f9a2e', '#8fb83f', '#b7d668', '#41601a'], G3 = ['#1f6b57', '#33907a', '#66b8a0', '#0f3f33'], G4 = ['#7d8f3a', '#a0ad55', '#c6cd85', '#4c5820'];
const SPARE = [
  () => leaves(14, 'M4 0Q24 -8 46 0Q24 8 4 0Z', '#3f8f3a', '#6bb04c', '#1f4a22') + leaves(9, 'M3 0Q14 -6 26 0Q14 6 3 0Z', '#8ccb62', '#a7da7c', '#2f6b2a', .2) + '<circle r="4" fill="#6b4a22"/>',
  () => canopy(G2, 10) + dots(8, 27, 5, '#f7c51e', '#8f6a05', .3),
  () => canopy(G1, 12) + dots(6, 25, 6, '#d8322c', '#7a1410', .2) + dots(1, 0, 6, '#d8322c', '#7a1410'),
  () => canopy(G3, 8) + bloom(6, 27, 4.4, '#ffffff', '#f7c51e', .4),
  () => leaves(8, 'M2 0L20 -13L46 0L20 13Z', '#2f7a4c', '#4d9a63', '#123d25') + dots(1, 0, 8, '#e6a02c', '#7a4c08'),
  () => canopy(['#c1502e', '#dc7440', '#f0a05c', '#742a14'], 13) + '<circle r="4" fill="#5d3c10"/>',
  () => canopy(['#7c4a9a', '#9d6cb8', '#c49fd8', '#48265e'], 11) + dots(7, 26, 3.4, '#f0e2f7', '#48265e', .3),
  () => canopy(G4, 7) + ring(8, 27, (x, y, g) => `<path d="M-9 0H9" transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(g + 90)})" stroke="#6b3f1c" stroke-width="4" stroke-linecap="round"/>`, .2),
  () => `<path d="${blob(43, 20, .06)}" fill="#174f36" stroke="#0a2c1d" stroke-width="1.6"/>` + ring(16, 0, (x, y, g) => `<path d="M6 0H40" transform="rotate(${n2(g)})" stroke="#5fae7a" stroke-width="2.2"/>`) + '<circle r="24" fill="none" stroke="#5fae7a" stroke-width="2.2"/><circle r="5" fill="#b9dfae"/>',
  () => canopy(['#d9759a', '#ec9ab8', '#f8c6d7', '#8c3a5a'], 10) + dots(6, 24, 3.4, '#fff', '#8c3a5a', .2),
  () => leaves(6, 'M2 0Q8 -22 30 -19Q46 -10 46 0Q46 10 30 19Q8 22 2 0Z', '#5f9a35', '#7fb84a', '#33591a') + '<circle r="7" fill="#d9e8a5" stroke="#33591a" stroke-width="1.2"/>',
  () => canopy(['#d6a321', '#ecc343', '#f8df86', '#805d0a'], 9) + '<circle r="4.5" fill="#6b4a22"/>',
  () => canopy(G1, 6) + ring(5, 25, (x, y) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="7.4" fill="#b9d86a" stroke="#4d6b16" stroke-width="1.2"/><path d="M${n2(x - 5)} ${n2(y)}H${n2(x + 5)}" stroke="#4d6b16" stroke-width="1"/>`, .6),
  () => canopy(G3, 14) + ring(6, 26, (x, y, g) => `<path d="M-7 0Q0 -7 7 0Q0 7 -7 0Z" transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(g)})" fill="#6a2c70" stroke="#34123a" stroke-width="1"/>`, .1),
  () => `<path d="${blob(43, 9, .12)}" fill="#8a9a94" stroke="#46544f" stroke-width="1.8"/><path d="${blob(29, 8, .14, .3)}" fill="#afbdb6"/>` + dots(9, 20, 2.6, '#46544f', '#46544f', .1),
  () => leaves(5, 'M2 0L14 -15L24 -11L32 -19L36 -8L47 0L36 8L32 19L24 11L14 15Z', '#4a9a4e', '#69b45e', '#1f5a2a', .3) + '<circle r="5" fill="#d8322c" stroke="#7a1410" stroke-width="1"/>',
  () => canopy(['#a3271f', '#c8443a', '#e57a6c', '#5a100b'], 8) + bloom(5, 24, 3.8, '#ffd9d2', '#ffd34d', .5),
  () => canopy(G2, 16) + '<circle r="26" fill="none" stroke="#41601a" stroke-width="2.4" stroke-dasharray="5 4"/><circle r="12" fill="#41601a"/>',
  () => canopy(['#2f6f9a', '#4b93bd', '#8cc3de', '#173f5a'], 12) + dots(8, 25, 3.4, '#f7f3c8', '#173f5a', .2),
  () => canopy(['#8a5a33', '#ab7a4b', '#d0a673', '#4e2f17'], 10) + leaves(7, 'M8 0Q18 -7 30 0Q18 7 8 0Z', '#5a9c46', '#86bd62', '#1f4a22'),
];
export const SPARES = SPARE.length;
// What to draw for an object: 'own:3' is spare picture 3. Past the last one they start again with a white ring.
export const lookOf = f => f.type === 'tree' && f.look >= 0 ? 'own:' + f.look : f.type;
const own = k => { const n = +k.slice(4); return SPARE[n % SPARES]() + (n < SPARES ? '' : `<circle r="${n < 2 * SPARES ? 38 : 32}" fill="none" stroke="#fff" stroke-width="4"/>`); };
// 'Curry leaf tree', 'curry  leaf' and 'Curry-Leaf plant' are the same tree
export const treeKey = n => { const k = String(n || '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim(); return k.replace(/ (tree|trees|plant|plants|palm)$/, '') || k; };
const KNOWN = new Map(Object.entries(TYPES).filter(([k, t]) => t.cat === 'tree' && !['tree', 'shrub', 'flower', 'crop'].includes(k)).map(([k, t]) => [treeKey(t.name), k]));
for (const [n, k] of [['jack', 'jack'], ['jack fruit', 'jack'], ['pepper', 'pepper'], ['black pepper', 'pepper'], ['arecanut', 'areca'], ['areca nut', 'areca'], ['betel nut', 'areca'], ['cashewnut', 'cashew'], ['cashew nut', 'cashew']]) KNOWN.set(n, k);
export const knownTree = n => KNOWN.get(treeKey(n));
// Trees the user named, one of each, newest survey first
export function ownTrees(lists) { const m = new Map(); lists.forEach(l => (l || []).forEach(f => { if (f.type === 'tree' && f.look >= 0 && f.name && !m.has(treeKey(f.name))) m.set(treeKey(f.name), { name: f.name, look: f.look, d: f.d }); })); return m; }
// The picture for a name: the one it has on this plan or on another survey, else one that nobody uses yet
export function lookFor(name, here, others = []) {
  const k = treeKey(name), mine = ownTrees([here]), all = ownTrees([here, ...others]), used = new Set([...mine.values()].map(t => t.look)), taken = new Set([...all.values()].map(t => t.look));
  if (mine.has(k)) return mine.get(k).look;
  if (all.has(k) && !used.has(all.get(k).look)) return all.get(k).look;
  for (const no of [taken, used]) for (let i = 0; i < SPARES; i++) if (!no.has(i)) return i;
  for (let i = SPARES; i < 3 * SPARES; i++) if (!used.has(i)) return i;
  return used.size % SPARES;
}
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
const box = (w, l, fill, st, k, x = 0, y = 0, r = 0) => `<rect x="${n2(x - w / 2)}" y="${n2(y - l / 2)}" width="${n2(w)}" height="${n2(l)}" rx="${n2(r)}" fill="${fill}" stroke="${st}" stroke-width="${n2(k)}"/>`;
function pool(w, l) {
  const m = Math.min(w, l), k = m * .02, p = m * .1, W = w - 2 * p, H = l - 2 * p, along = w >= l; let d = '', c = '';
  for (let i = -.42; i < .45; i += .28) for (let j = -.36; j < .4; j += .24) { const a = m * .055; d += `M${n2(i * W - 2 * a)} ${n2((j + (i * 10 % 2) * .03) * H)}q${n2(a)} ${n2(-a)} ${n2(2 * a)} 0t${n2(2 * a)} 0`; }
  const u = m * .1; for (let x = -w / 2 + u; x < w / 2 - u * .5; x += u) c += `M${n2(x)} ${n2(-l / 2)}v${n2(p)}M${n2(x)} ${n2(l / 2 - p)}v${n2(p)}`; for (let y = -l / 2 + u; y < l / 2 - u * .5; y += u) c += `M${n2(-w / 2)} ${n2(y)}h${n2(p)}M${n2(w / 2 - p)} ${n2(y)}h${n2(p)}`;
  const steps = [1, .72, .44].map((s, i) => along ? box(W * .16 * s, H * .5 * s, ['#8fdcf0', '#b4e9f6', '#dbf6fc'][i], '#1d8fb5', k * .6, -W / 2 + W * .08 * s, 0) : box(W * .5 * s, H * .16 * s, ['#8fdcf0', '#b4e9f6', '#dbf6fc'][i], '#1d8fb5', k * .6, 0, -H / 2 + H * .08 * s)).join('');
  return box(w, l, '#eadfca', '#9b8867', k) + `<path d="${c}" stroke="#c9b893" stroke-width="${n2(k * .6)}"/>` + box(W, H, '#35b7e0', '#1779a0', k * 1.6) + steps + `<path d="${d}" fill="none" stroke="#c9f0fb" stroke-width="${n2(k * 1.2)}" stroke-linecap="round"/>`;
}
// Tables with chairs under a cut-away roof
function resto(w, l) {
  const m = Math.min(w, l), k = m * .018, p = m * .07, kit = w * .24, W = w - 2 * p - kit, H = l - 2 * p, nx = Math.max(1, Math.round(W / (m * .42))), ny = Math.max(1, Math.round(H / (m * .42)));
  let o = box(w, l, '#8c4a2f', '#4f2613', k) + box(w - 2 * p, l - 2 * p, '#f3dfc0', '#b98d5c', k * .7) + box(kit, H, '#c7ccd1', '#6d7782', k * .7, w / 2 - p - kit / 2) + [-.25, .05, .3].map(t => `<circle cx="${n2(w / 2 - p - kit / 2)}" cy="${n2(t * H)}" r="${n2(kit * .2)}" fill="#3f474f"/>`).join('');
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = -w / 2 + p + W * (i + .5) / nx, y = -H / 2 + H * (j + .5) / ny, r = m * .085;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) o += box(r * .85, r * .85, '#3c7d6b', '#1f4c40', k * .5, x + a * r * 1.5, y + b * r * 1.5, r * .2);
    o += `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}" fill="#fff" stroke="#8c4a2f" stroke-width="${n2(k)}"/><circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r * .45)}" fill="#e9732f"/>`;
  }
  return o + door(l / 2, m);
}
function cottage(w, l) {
  const x = w / 2, y = l / 2, m = Math.min(w, l), k = m * .015; let d = '', e = '';
  for (let i = 0; i < 64; i++) { const t = i / 64 * 4, s = Math.floor(t), q = (t - s) * 2 - 1, p = [[q * x, -y], [x, q * y], [-q * x, y], [-x, -q * y]][s]; d += `M${n2(p[0] * .1)} ${n2(p[1] * .1)}L${n2(p[0] * (i % 2 ? .98 : .9))} ${n2(p[1] * (i % 2 ? .98 : .9))}`; }
  for (const f of [.36, .64]) e += `M${n2(-x * f)} ${n2(-y * f)}H${n2(x * f)}V${n2(y * f)}H${n2(-x * f)}Z`;
  return box(w, l, '#d9b25f', '#7b5a1e', k * 1.6) + `<path d="${d}" stroke="#a27a2e" stroke-width="${n2(k)}"/><path d="${e}" fill="none" stroke="#8c6724" stroke-width="${n2(k * 1.3)}"/><path d="M${n2(-x)} ${n2(-y)}L${n2(x)} ${n2(y)}M${n2(x)} ${n2(-y)}L${n2(-x)} ${n2(y)}" stroke="#f1d793" stroke-width="${n2(k * 1.8)}"/>` + box(m * .16, m * .16, '#7b5a1e', '#5a4012', k) + door(y, m);
}
function hotel(w, l) {
  const m = Math.min(w, l), k = m * .018, p = m * .06; let o = box(w, l, '#5d6f82', '#26323f', k * 1.3) + box(w - 2 * p, l - 2 * p, '#c9d3dc', '#7d8c9b', k * .7);
  const n = Math.max(2, Math.round(w / m * 2));
  for (let i = 0; i < n; i++) { const x = -w / 2 + p + (w - 2 * p) * (i + .5) / n; o += box(m * .2, m * .16, '#eef2f5', '#55636f', k * .8, x, -l * .24) + `<circle cx="${n2(x)}" cy="${n2(-l * .24)}" r="${n2(m * .055)}" fill="none" stroke="#55636f" stroke-width="${n2(k)}"/>`; }
  const g = (w - 2 * p) * .7, G = l * .26; o += box(g, G, '#24466b', '#132a44', k, 0, l * .16); let d = '';
  for (let i = 1; i < 8; i++) d += `M${n2(-g / 2 + g * i / 8)} ${n2(l * .16 - G / 2)}v${n2(G)}`;
  return o + `<path d="${d}M${n2(-g / 2)} ${n2(l * .16)}h${n2(g)}" stroke="#7fb0dc" stroke-width="${n2(k * .7)}"/>` + door(l / 2, m);
}
function hall(w, l) {
  const m = Math.min(w, l), k = m * .015, p = m * .05, W = w - 2 * p, H = l - 2 * p, st = H * .2; let o = box(w, l, '#6b3f63', '#38203a', k * 1.4) + box(W, H, '#f0e2e6', '#a98aa4', k * .7) + box(W * .72, st, '#c98a3c', '#7a4e16', k, 0, -H / 2 + st / 2) + box(W * .72, st * .16, '#b3262e', '#7a1118', k * .5, 0, -H / 2 + st * .1);
  const N = Math.max(3, Math.round(H * .62 / (m * .11)));
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) o += box(W * .36, m * .05, '#9c3f6c', '#5f1f40', k * .5, s * W * .23, -H / 2 + st + H * .08 + H * .66 * (i + .5) / N, m * .012);
  return o + door(l / 2, m);
}
function car(x, y, s, c) { return `<g transform="translate(${n2(x)} ${n2(y)}) scale(${n2(s)})"><rect x="-.9" y="-2.1" width="1.8" height="4.2" rx=".5" fill="${c}" stroke="#1b232c" stroke-width=".12"/><path d="M-.65 -.95Q0 -1.3 .65 -.95L.55 -.3H-.55ZM-.55 1.15H.55L.65 1.6Q0 1.8 -.65 1.6Z" fill="#cfe4f2"/></g>`; }
function parking(w, l) {
  const across = w >= l, a = across ? w : l, b = across ? l : w, n = Math.max(1, Math.round(a / Math.max(2.5, b * .48))), k = Math.min(w, l) * .02, bay = a / n, s = Math.min(bay / 2.4, b / 5); let d = '', c = '';
  for (let i = 0; i <= n; i++) d += `M${n2(-a / 2 + bay * i)} ${n2(-b / 2)}V${n2(b * .42)}`;
  for (let i = 0; i < n; i++) if (n < 3 || i % 3 !== 1) c += car(-a / 2 + bay * (i + .5), -b * .02, s, ['#d8473c', '#f2f4f6', '#3b7dc4', '#f0b429'][i % 4]);
  return box(w, l, '#5b646e', '#2c333a', k) + `<g transform="rotate(${across ? 0 : 90})"><path d="${d}" stroke="#fff" stroke-width="${n2(k * 1.4)}"/>${c}</g>`;
}
function court(w, l) {
  const k = Math.min(w, l) * .02, up = l >= w, a = up ? w : l, b = up ? l : w, A = a * .84, B = b * .86;
  return box(w, l, '#2f8f6b', '#17553d', k) + `<g transform="rotate(${up ? 0 : 90})">` + box(A, B, '#3f78c2', '#fff', k * 1.3) + `<path d="M${n2(-A * .4)} ${n2(-B / 2)}V${n2(B / 2)}M${n2(A * .4)} ${n2(-B / 2)}V${n2(B / 2)}M${n2(-A / 2)} ${n2(-B * .16)}H${n2(A / 2)}M${n2(-A / 2)} ${n2(B * .16)}H${n2(A / 2)}M0 ${n2(-B / 2)}V${n2(-B * .16)}M0 ${n2(B / 2)}V${n2(B * .16)}" stroke="#fff" stroke-width="${n2(k)}"/><path d="M${n2(-a * .48)} 0H${n2(a * .48)}" stroke="#14202e" stroke-width="${n2(k * 1.8)}"/></g>`;
}
function play(w, l) {
  const m = Math.min(w, l), k = m * .02, X = w / 2, Y = l / 2;
  return box(w, l, '#f1d9a0', '#a9853f', k * 1.3, 0, 0, m * .05) +
    `<g transform="translate(${n2(-X * .45)} ${n2(-Y * .3)})">` + box(m * .22, m * .22, '#d8473c', '#7c1c15', k) + box(m * .13, m * .42, '#f6c430', '#98700a', k, 0, m * .32, m * .05) + '</g>' +
    `<g transform="translate(${n2(X * .42)} ${n2(-Y * .35)})"><path d="M${n2(-m * .22)} 0H${n2(m * .22)}M${n2(-m * .22)} ${n2(-m * .1)}V${n2(m * .1)}M${n2(m * .22)} ${n2(-m * .1)}V${n2(m * .1)}M${n2(-m * .09)} 0V${n2(m * .1)}M${n2(m * .09)} 0V${n2(m * .1)}" stroke="#2f6fb4" stroke-width="${n2(k * 1.6)}"/>` + box(m * .11, m * .05, '#1d4a7c', '#0e2a49', k * .4, -m * .09, m * .12) + box(m * .11, m * .05, '#1d4a7c', '#0e2a49', k * .4, m * .09, m * .12) + '</g>' +
    `<g transform="translate(${n2(X * .4)} ${n2(Y * .42)})"><circle r="${n2(m * .17)}" fill="#46a06a" stroke="#1f5c39" stroke-width="${n2(k)}"/><path d="M${n2(-m * .17)} 0H${n2(m * .17)}M0 ${n2(-m * .17)}V${n2(m * .17)}" stroke="#fff" stroke-width="${n2(k)}"/></g>`;
}
function shop(w, l) {
  const m = Math.min(w, l), k = m * .02, a = l * .24, n = Math.max(4, Math.round(w / m * 6)); let o = box(w, l, '#d5dadf', '#4b5661', k * 1.3) + box(w * .86, (l - a) * .8, '#eef1f3', '#97a2ac', k * .7, 0, -a / 2);
  for (let i = 0; i < n; i++) o += `<rect x="${n2(-w / 2 + w * i / n)}" y="${n2(l / 2 - a)}" width="${n2(w / n)}" height="${n2(a)}" fill="${i % 2 ? '#fff' : '#e2483d'}"/>`;
  return o + `<rect x="${n2(-w / 2)}" y="${n2(l / 2 - a)}" width="${n2(w)}" height="${n2(a)}" fill="none" stroke="#7c1c15" stroke-width="${n2(k)}"/>` + door(l / 2, m);
}
function other(w, l) {
  const m = Math.min(w, l), k = m * .025; let d = ''; const s = m * .2;
  for (let c = -(w + l) / 2 + s; c < (w + l) / 2; c += s) { const x0 = Math.max(-w / 2, c - l / 2), x1 = Math.min(w / 2, c + l / 2); if (x1 > x0) d += `M${n2(x0)} ${n2(c - x0)}L${n2(x1)} ${n2(c - x1)}`; }
  return box(w, l, '#e8e3f0', '#4a4160', k * 1.4) + `<path d="${d}" stroke="#a79dbd" stroke-width="${n2(k * .6)}"/>` + box(w, l, 'none', '#4a4160', k * 1.4) + door(l / 2, m);
}
const RECT = { cattle: shed, septic, house, temple, toilet, room, shed, tank, crop, pool, resto, cottage, hotel, hall, parking, court, play, shop, other };

// Inner SVG for a rect or round object, in metres.
// shape = marked outline in fractions of w and l; the picture is cut to it (L-shaped houses, curved pools).
function septic(w, l) { const u = Math.min(w, l); return `<rect x="${n2(-w / 2)}" y="${n2(-l / 2)}" width="${n2(w)}" height="${n2(l)}" fill="#c3c9c6" stroke="#4d565b" stroke-width="${n2(u * .05)}"/><path d="M0 ${n2(-l / 2)}V${n2(l / 2)}" stroke="#4d565b" stroke-width="${n2(u * .04)}"/>${[-1, 1].map(s => `<circle cx="${n2(s * w / 4)}" r="${n2(u * .19)}" fill="#8e989d" stroke="#4d565b" stroke-width="${n2(u * .04)}"/>`).join('')}`; }
let clipId = 0;
export function drawSymbol(type, w, l, shape) {
  if (RECT[type]) {
    const pic = RECT[type](w, l); if (!shape) return pic;
    const id = 'cut' + (++clipId), d = `M${P(shape.map(p => [p[0] * w, p[1] * l]))}Z`;
    return `<defs><clipPath id="${id}"><path d="${d}"/></clipPath></defs><g clip-path="url(#${id})">${pic}</g><path d="${d}" fill="none" stroke="#1f2a36" stroke-width="${n2(Math.min(w, l) * .03)}" stroke-linejoin="round"/>`;
  }
  return `<g transform="scale(${n2(w / 100)})">${roundInner(type)}</g>`;
}
export const roundInner = type => type.startsWith('own:') ? own(type) : (ROUND[type] || ROUND.tree)();

// Line work in sheet units. pts = [[x,y],...], u = pen size (1 = 1 mm on the plan).
// Widths of the drawn lines, in units of u, so that a line can be drawn at its real width
export const LINE_W = { road: 2.8, path: 1.9, trench: 2.2, steps: 2.4, bund: 1.3 };
export function lineSVG(type, pts, u = 1, flow = 1) {
  const c = TYPES[type].color, d = 'M' + P(pts), cap = 'stroke-linecap="round"';
  const S = (w, col = c, x = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${n2(w * u)}" stroke-linejoin="round" ${x}/>`;
  const at = step => { const o = []; let next = step / 2, run = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (L && next <= run + L) { const p = lerp(a, b, (next - run) / L); o.push([p[0], p[1], Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.2958]); next += step; } run += L; } return o; };
  if (type === 'path') return S(1.9, c, cap) + S(1.4, '#efe3cb', cap) + S(.3, c, `${cap} stroke-dasharray="0 ${n2(1.4 * u)}"`);
  if (type === 'road') return S(2.8) + S(.25, '#fff', `stroke-dasharray="${n2(1.4 * u)} ${n2(1.1 * u)}"`);
  if (type === 'wall') return S(1.1) + S(.7, '#d08a68') + S(.7, c, `stroke-dasharray="${n2(.18 * u)} ${n2(1.3 * u)}"`);
  if (type === 'trench') {         // earth banks, running water with ripples, arrows the way it flows
    const mark = (step, d2, w, skip) => at(step * u).filter((_, i) => !skip || i % skip === skip - 1).map(q => `<path transform="translate(${n2(q[0])} ${n2(q[1])}) rotate(${n2(q[2])}) scale(${n2(u)})" d="${d2}" fill="none" stroke="#fff" stroke-width="${w}" ${cap} stroke-linejoin="round"/>`).join('');
    return S(2.2, '#7b5a38') + S(1.55, '#3fa0dc') + S(.5, '#8fd0f5', `stroke-dasharray="${n2(2.2 * u)} ${n2(1.7 * u)}"`) + mark(2.6, 'M-1.1 .3Q-.8 -.25 -.4 .1T.4 .1T1.1 -.1', .2) + (flow ? mark(7.8, 'M-.6 -.55L.35 0L-.6 .55', .34) : '');
  }
  if (type === 'steps') {          // treads across the way, arrow pointing down
    const b = pts.at(-1), a = pts.at(-2) || b, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / L, y = (b[1] - a[1]) / L, h = 1.5 * u, Q = (f, t) => [b[0] - x * f - y * t, b[1] - y * f + x * t];
    return S(2.4) + S(2, '#eceff1') + S(2, c, `stroke-dasharray="${n2(.2 * u)} ${n2(.7 * u)}"`) + S(.3, '#b3341e') + `<path d="M${P([b, Q(h, h * .5), Q(h, -h * .5)])}Z" fill="#b3341e"/>`;
  }
  if (type === 'bund') {           // earth ridge; the short strokes point down: to both sides, or to the lower side only (flow 1: left is higher, -1: right)
    const tick = (q, s2, i) => `<path transform="translate(${n2(q[0])} ${n2(q[1])}) rotate(${n2(q[2])}) scale(${n2(u)})" d="M0 ${n2(.6 * s2)}V${n2((i % 2 ? 1.2 : 1.9) * s2)}" stroke="${c}" stroke-width=".28"/>`;
    return at(1.1 * u).map((q, i) => (flow >= 0 ? tick(q, 1, i) : '') + (flow <= 0 ? tick(q, -1, i) : '')).join('') + S(1.3, c, cap) + S(.75, '#d8b07a', cap);
  }
  if (type === 'culvert') return S(2.6) + S(1.7, '#d9cdb8') + S(.25, c, `stroke-dasharray="${n2(.3 * u)} ${n2(.9 * u)}"`);
  if (type === 'gate') {           // the opening in the boundary, its two pillars and two leaves standing open
    const a = pts[0], b = pts.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / L, y = (b[1] - a[1]) / L, h = Math.max(L / 2, 1.2 * u), leaf = (p, s) => `M${P([p, [p[0] + x * s * h * .5 - y * h * .87, p[1] + y * s * h * .5 + x * h * .87]])}`;
    const post = p => `<rect x="${n2(p[0] - .6 * u)}" y="${n2(p[1] - .6 * u)}" width="${n2(1.2 * u)}" height="${n2(1.2 * u)}" fill="${c}"/>`;
    return S(1.1, '#fff') + `<path d="${leaf(a, 1)}${leaf(b, -1)}" stroke="#0b6b50" stroke-width="${n2(.45 * u)}" fill="none" ${cap}/>` + post(a) + post(b);
  }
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
  const t = TYPES[type], d = `M${P(pts)}Z`;
  if (type === 'mark') return `<path d="${d}" fill="${t.fill}" fill-opacity=".5" stroke="${t.color}" stroke-width="${n2(.45 * u)}" stroke-dasharray="${n2(1.6 * u)} ${n2(.9 * u)}" stroke-linejoin="round"/>`;
  if (type === 'lawn') { const id = 'lawn' + (++clipId), g = n2(3.4 * u); return `<defs><pattern id="${id}" width="${g}" height="${g}" patternUnits="userSpaceOnUse"><path d="M${n2(.6 * u)} ${n2(1.3 * u)}l${n2(-.25 * u)} ${n2(-.7 * u)}m${n2(.25 * u)} ${n2(.7 * u)}v${n2(-.9 * u)}m0 ${n2(.9 * u)}l${n2(.3 * u)} ${n2(-.7 * u)}M${n2(2.3 * u)} ${n2(3 * u)}l${n2(-.25 * u)} ${n2(-.7 * u)}m${n2(.25 * u)} ${n2(.7 * u)}v${n2(-.9 * u)}m0 ${n2(.9 * u)}l${n2(.3 * u)} ${n2(-.7 * u)}" stroke="#3f7d2a" stroke-width="${n2(.17 * u)}" fill="none" stroke-linecap="round"/></pattern></defs><path d="${d}" fill="${t.fill}"/><path d="${d}" fill="url(#${id})" stroke="${t.color}" stroke-width="${n2(.5 * u)}" stroke-linejoin="round"/>`; }
  return `<path d="M${P(pts)}Z" fill="${t.fill}" fill-opacity=".85" stroke="${t.color}" stroke-width="${n2(.5 * u)}" stroke-linejoin="round"/>`;
}

// Grass over the whole plot, drawn under everything else.
export function groundSVG(pts, u = 1) { return areaSVG('lawn', pts, u).replaceAll('fill="#a9d67c"', 'fill="#d3ebb9"').replaceAll('stroke="#3f7d2a"', 'stroke="#7fb562"').replaceAll('stroke="#5f9d3f"', 'stroke="none"'); }

// Small standalone picture for menus, legends and tables.
export function iconSVG(type, px = 44) {
  const t = TYPES[type] || TYPES.tree; let v;
  if (t.geom === 'rect') { const k = 88 / Math.max(t.w, t.l); v = `<g transform="scale(${n2(k)})">${drawSymbol(type, t.w, t.l)}</g>`; }
  else if (t.geom === 'round') v = roundInner(type);
  else if (type === 'lawn' || type === 'mark') v = areaSVG(type, [[-42, -20], [-10, -38], [38, -30], [42, 22], [4, 38], [-36, 28]], 7);
  else if (t.geom === 'poly') v = `<path d="M-38 -14Q-20 -42 10 -34T42 4T8 34T-34 20Z" fill="${t.fill}" stroke="${t.color}" stroke-width="5"/>`;
  else v = lineSVG(type, type === 'slope' ? [[-36, -30], [36, 30]] : type === 'trench' ? [[-46, 14], [-22, -6], [4, 4], [24, 8], [46, -10]] : type === 'stream' ? [[-42, 12], [-24, -8], [-4, 6], [16, 10], [42, -14]] : type === 'path' ? [[-40, 24], [-12, 10], [10, -8], [40, -22]] : type === 'bund' ? [[-40, 18], [-16, 0], [12, -6], [40, 6]] : type === 'gate' ? [[-34, -10], [34, -10]] : [[-46, 0], [46, 0]], { slope: 11, fence: 13, wall: 20, power: 11, gate: 9, trench: 15, steps: 17, bund: 13 }[type] || 10, type === 'bund' ? 0 : 1);
  return `<svg class="sym" width="${px}" height="${px}" viewBox="-50 -50 100 100" aria-hidden="true">${v}</svg>`;
}
// Every object is named on the map in the app; the printed plan has a legend instead.
export const lettering = f => f.name || { room: 'Room', shed: 'Shed', coconut: 'Coconut', areca: 'Areca', palmyra: 'Palmyra', jack: 'Jackfruit', mango: 'Mango', banana: 'Banana', tree: 'Tree', shrub: 'Plant', flower: 'Flowers', stream: 'Stream', garden: 'Garden', well: 'Well', pole: 'Pole', path: 'Path', wall: 'Wall', neem: 'Neem', teak: 'Teak', cashew: 'Cashew', ficus: 'Ficus', coffee: 'Coffee', pepper: 'Pepper', septic: 'Septic', cattle: 'Cattle', light: 'Light', trench: 'Water trench', steps: 'Steps', stone: 'Stone', bund: 'Field edge', culvert: 'Culvert' }[f.type] || typeOf(f).name;
// Which side of a raised edge is higher, seen along the way it was drawn: 1 left, -1 right, 0 neither
export const highOf = f => f.high === 'l' ? 1 : f.high === 'r' ? -1 : 0;
