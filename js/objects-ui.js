// "Add to the plan" screen: place houses, temples, trees, slopes and lines on the surveyed land.
import * as G from './geo.js';
import * as GPS from './gps.js';
import * as F from './features.js';
import { wind, nextTo, nextName, nextNo, sideLine, facing, plotSketch, askNeighbours } from './beside.js';
import { CATS, TYPES, typeOf, drawSymbol, iconSVG, lettering, lookOf, lookFor, knownTree, ownTrees, treeKey } from './symbols.js';
import { surveys } from './store.js';
import { highText } from './report.js';

const esc0 = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const $ = id => document.getElementById(id);
const FACES = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
const LAYER = { gate: 3, steps: 2, path: 1, road: 1 };                      // what is drawn on top of what
const ROUND_TAPE = ['rtank', 'well', 'gazebo'];                          // easier to tape around than across
const BENDS = ['path', 'road', 'stream', 'trench', 'bund'];                       // lines that may curve, and can be recorded by walking
const metresPerPx = (lat, z) => 156543.03392804097 * Math.cos(lat * Math.PI / 180) / 2 ** z;

// Draws every object of a survey into a Leaflet layer group. Reused by the result map.
export function drawFeatures(map, group, survey, { selected, fmt, draggable = false, onPick, onMove, onVertex, onNext } = {}) {
  group.clearLayers();
  const z = map.getZoom(), marks = {};
  if (survey.ground === 'grass') L.polygon(G.outline(survey.stations).map(p => [p.lat, p.lon]), { stroke: false, fillOpacity: .62, className: 'grass-fill', interactive: false }).addTo(group);
  // Small letters at the corners of a building, and its lengths while it is open
  const abc = (f, sel) => { if (!F.hasCorners(f) || !(sel || z >= 20)) return; const c = F.cornersOf(f, survey.stations), n = c.length, m = { lat: c.reduce((a, p) => a + p.lat, 0) / n, lon: c.reduce((a, p) => a + p.lon, 0) / n }, mpp = metresPerPx(m.lat, z), size = F.lineLength([...c, c[0]]) / mpp;
    if (size < (sel ? 60 : 130)) return; const put = (p, d, html) => { const b = G.quickBearing(m, p) * Math.PI / 180; L.marker([p.lat, p.lon], { interactive: false, zIndexOffset: 850, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="abc" style="left:${(Math.sin(b) * d).toFixed(1)}px;top:${(-Math.cos(b) * d).toFixed(1)}px">${html}</div>` }) }).addTo(group); };
    if (n < 27) c.forEach((p, i) => put(p, 13, `<b>${F.letter(i)}</b>`));
    if (sel && fmt) F.sidesOf(f, survey.stations).forEach((s, i) => { if (s.diagonal) return; const p = c[i], q = c[(i + 1) % n]; if (s.len / mpp > 58) put(F.middle([p, q]), 15, `<i class="${s.how === 'tape' ? 'taped' : ''}">${fmt(s.len)}</i>`); }); };
  const reach = (f, sel) => { if (!f.gaps || f.hideGaps || !(sel || z >= 20)) return; F.gapLines(f, survey.stations).forEach(g => { L.polyline([[g.from.lat, g.from.lon], [g.to.lat, g.to.lon]], { color: '#ff5cf4', weight: 2.5, dashArray: '6 4', interactive: false }).addTo(group);
    if (sel && fmt) { const m = F.middle([g.from, g.to]); L.marker([m.lat, m.lon], { interactive: false, zIndexOffset: 840, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="abc"><i class="reach">${fmt(g.d)}</i></div>` }) }).addTo(group); } }); };
  const tag = (p, f, dy) => { if (z >= 18) L.marker([p.lat, p.lon], { interactive: false, zIndexOffset: 300, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="obj-tag" style="top:${dy}px">${esc0(lettering(f))}</div>` }) }).addTo(group); };
  if (z >= 17) nextTo(survey).forEach(g => {                                    // names of the neighbours, clear of the boundary or where they were dragged to
    const l = sideLine(g.sides, survey.stations), half = F.lineLength(l) / 2, m = F.cut(l, half, half + .01)[0], b = facing(g.sides, survey.stations) * Math.PI / 180, r = 34 * metresPerPx(m.lat, z), p = g.at || G.offsetLatLon(m.lat, m.lon, Math.sin(b) * r, Math.cos(b) * r);
    const k = L.marker([p.lat, p.lon], { interactive: !!onNext, draggable: !!onNext, bubblingMouseEvents: false, zIndexOffset: onNext ? 900 : 250, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="next-tag${onNext ? ' move' : ''}" style="transform:translate(${g.at ? '-50%,-50%' : `${(-50 + Math.sin(b) * 50).toFixed(0)}%,${(-50 - Math.cos(b) * 50).toFixed(0)}%`})">${esc0(nextName(g.e))}${g.e.no ? `<small>${esc0(nextNo(g.e))}</small>` : ''}</div>` }) }).addTo(group);
    if (onNext) { k.on('click', () => onNext(g)); k.on('dragend', () => { const t = k.getElement().firstElementChild.getBoundingClientRect(), o = map.getContainer().getBoundingClientRect(), q = map.containerPointToLatLng([t.left + t.width / 2 - o.left, t.top + t.height / 2 - o.top]); onNext(g, { lat: q.lat, lon: q.lng }); }); } });
  [...(survey.features || [])].sort((a, b) => (LAYER[a.type] || 0) - (LAYER[b.type] || 0)).forEach(f => {
    const t = TYPES[f.type]; if (!t) return;
    const sel = f.id === selected, pick = onPick ? () => onPick(f.id) : null; reach(f, sel);
    if (t.geom === 'line' || t.geom === 'poly') {
      const ll = (t.geom === 'line' ? F.linePts(f) : f.pts).map(p => [p.lat, p.lon]);
      const base = { interactive: !!pick, bubblingMouseEvents: false };
      const wide = t.w ? Math.max(5, (f.w || t.w) / metresPerPx(f.pts[0].lat, z)) : 0;             // roads and paths at their real width
      if (sel) (t.geom === 'poly' ? L.polygon : L.polyline)(ll, { color: '#ffd400', weight: wide + 11, opacity: .8, fill: false, interactive: false }).addTo(group);
      const add = o => { const y = (t.geom === 'poly' ? L.polygon : L.polyline)(ll, { ...base, ...o }).addTo(group); if (pick) y.on('click', pick); };
      if (f.type === 'mark') add({ color: '#fff', weight: 3.5, dashArray: '8 6', fillColor: t.fill, fillOpacity: .45 });
      else if (t.geom === 'poly') add({ color: t.color, weight: 2.5, fillColor: t.fill, fillOpacity: .6 });
      else if (f.type === 'path') { add({ color: t.color, weight: wide + 3 }); add({ color: '#efe6d4', weight: wide }); }
      else if (f.type === 'road') { add({ color: t.color, weight: wide }); add({ color: '#fff', weight: 1.5, dashArray: '8 7' }); }
      else if (f.type === 'trench' || f.type === 'steps') {
        const wet = f.type === 'trench';
        add({ color: wet ? '#7b5a38' : t.color, weight: wide + (wet ? 4 : 3), lineCap: 'butt' }); add({ color: wet ? '#3fa0dc' : '#eceff1', weight: wide, lineCap: 'butt' });
        if (wet) add({ color: '#d9f0ff', weight: Math.max(2, wide * .35), dashArray: '9 13', className: f.flow === 0 ? '' : 'water-flow', lineCap: 'round' }); else add({ color: t.color, weight: wide, dashArray: '2 6', lineCap: 'butt' });
        if (!wet || f.flow !== 0) { const all = F.linePts(f), len = F.lineLength(all); (wet ? [.33, .8] : [.97]).forEach(k => { const [p, q] = F.cut(all, len * k - Math.min(1, len * .03), len * k); if (!q) return;
          L.marker([q.lat, q.lon], { interactive: false, zIndexOffset: 100, icon: L.divIcon({ className: '', iconSize: [18, 18], html: `<svg width="18" height="18" viewBox="-11 -11 22 22" style="transform:rotate(${G.quickBearing(p, q)}deg)"><path d="M0 -8L7 7L0 3L-7 7Z" fill="${wet ? '#0d5f9c' : '#b3341e'}" stroke="#fff" stroke-width="1.6"/></svg>` }) }).addTo(group); }); }
      }
      else if (f.type === 'bund') { add({ color: '#fff', weight: wide + 6, opacity: .8 }); add({ color: t.color, weight: wide + 3 }); add({ color: '#e7c48f', weight: Math.max(2, wide), dashArray: '7 5', lineCap: 'butt' }); }
      else if (f.type === 'gate') { add({ color: '#fff', weight: 9, lineCap: 'butt' }); add({ color: '#0b6b50', weight: 4, lineCap: 'butt' }); f.pts.forEach(p => L.circleMarker([p.lat, p.lon], { radius: 4.5, color: '#fff', weight: 1.5, fillColor: t.color, fillOpacity: 1, interactive: false }).addTo(group)); }
      else if (f.type === 'power') { add({ color: '#fff', weight: 5 }); add({ color: t.color, weight: 3, dashArray: '10 5' }); }
      else if (f.type === 'fence') { add({ color: '#fff', weight: 4 }); add({ color: t.color, weight: 3, dashArray: '2 7' }); }
      else if (f.type === 'slope') {
        add({ color: '#fff', weight: 6 }); add({ color: t.color, weight: 3.5 });
        const e = f.pts.at(-1), s0 = f.pts[0], b = G.quickBearing(s0, e);
        L.marker([e.lat, e.lon], { interactive: false, icon: L.divIcon({ className: '', iconSize: [22, 22], html: `<svg width="22" height="22" viewBox="-11 -11 22 22" style="transform:rotate(${b}deg)"><path d="M0 -4L7 9H-7Z" fill="${t.color}" stroke="#fff" stroke-width="1.5"/></svg>` }) }).addTo(group);
      } else { add({ color: '#fff', weight: 6 }); add({ color: t.color, weight: 4 }); }
      if (f.type === 'mark' && !f.name) tag({ lat: f.pts.reduce((a, p) => a + p.lat, 0) / f.pts.length, lon: f.pts.reduce((a, p) => a + p.lon, 0) / f.pts.length }, { type: 'mark', name: 'Tap to choose' }, -8);
      else tag(t.geom === 'poly' ? { lat: f.pts.reduce((a, p) => a + p.lat, 0) / f.pts.length, lon: f.pts.reduce((a, p) => a + p.lon, 0) / f.pts.length } : (() => { const q = F.linePts(f), h = F.lineLength(q) / 2; return F.cut(q, h, h + .01)[0]; })(), f, 8);
      if (pick) add({ color: '#000', weight: 28, opacity: 0, fill: false });                    // wide strip, easy to tap with a finger
      if (!(sel && onVertex)) abc(f, sel);
      if (sel && onVertex && !f.along && !f.of) f.pts.forEach((p, i) => {
        L.marker([p.lat, p.lon], { draggable: true, zIndexOffset: 900, icon: L.divIcon({ className: '', iconSize: [30, 30], html: `<div class="vtx">${t.geom === 'poly' ? F.letter(i) : f.type === 'bund' && f.pts.length < 11 ? i + 1 : ''}</div>` }) }).addTo(group)
          .on('dragend', e => { const q = e.target.getLatLng(); onVertex(f.id, i, { lat: q.lat, lon: q.lng }); });
      });
      return;
    }
    const c = F.centre(f, survey.stations), { w, l } = F.dims(f), mpp = metresPerPx(c.lat, z);
    const min = t.geom === 'rect' ? 12 : 26, k = Math.max(1, min * mpp / Math.max(w, l));       // keep small things visible
    const D = Math.hypot(w, l) * 1.16, px = Math.max(t.geom === 'rect' ? 18 : 34, D / mpp * k), vb = px * mpp / k;
    const rot = t.geom === 'rect' ? (f.rot ?? 180) - 180 : 0;
    const halo = sel ? (t.geom === 'rect' ? `<rect x="${-w / 2}" y="${-l / 2}" width="${w}" height="${l}" fill="none" stroke="#ffd400" stroke-width="${vb * .09}"/>` : `<circle r="${w / 2}" fill="none" stroke="#ffd400" stroke-width="${vb * .1}"/>`) : '';
    const dot = sel && f.at === 'k' && t.geom === 'rect' ? `<circle cx="${-w / 2}" cy="${l / 2}" r="${vb * .055}" fill="#d23c3c" stroke="#fff" stroke-width="${vb * .02}"/>` : '';
    const m = L.marker([c.lat, c.lon], { draggable: draggable && sel, interactive: !!pick, zIndexOffset: sel ? 800 : t.geom === 'rect' ? 0 : 200,
      icon: L.divIcon({ className: 'obj', iconSize: [px, px], html: `<svg width="${px}" height="${px}" viewBox="${-vb / 2} ${-vb / 2} ${vb} ${vb}"><g transform="rotate(${rot})">${halo}${drawSymbol(lookOf(f), w, l, f.shape)}${dot}</g></svg>` }) }).addTo(group);
    tag(c, f, (t.geom === 'rect' ? Math.max(...F.footprint(f, survey.stations).map(p => (c.lat - p.lat) * 110600)) : l / 2) / mpp * k + 4);
    abc(f, sel);
    if (pick) m.on('click', pick);
    if (draggable && sel) m.on('dragend', e => { const q = e.target.getLatLng(); onMove(f.id, { lat: q.lat, lon: q.lng }); });
    marks[f.id] = m;
  });
  return marks;
}

export function createObjectsUI({ makeMap, unitSeg, modal, confirmBox, toast, esc, save, stationsOf, fmtLen, fmtFt, unit, readTape, lenInputs }) {
  let map, group, base, me, live = null, s, st, mode, cat = 'build', sel = null, draft = null, onDone, off = null, rec = null, recent = [], ghostZoom;
  const sheet = () => $('objSheet');
  const ringOf = () => G.outline(st).map(p => [p.lat, p.lon]);
  const find = id => s.features.find(f => f.id === id);
  const persist = () => save(s);
  const accFt = m => `±${Math.max(1, Math.round(m / G.FT))} ft`, inFt = f => ['path', 'road', 'steps', 'bund'].includes(f.type);      // paths and steps are always in feet
  const WAY = f => f.type === 'path' || f.type === 'road', uid = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  let trk = null;

  // Centre of the part of the map that the sheet does not cover.
  function focusPx() {
    const m = $('mapObjects').getBoundingClientRect(), p = sheet().getBoundingClientRect();
    return p.width < m.width - 40 ? L.point((p.left - m.left) / 2, m.height / 2) : L.point(m.width / 2, (p.top - m.top) / 2);
  }
  const focusLL = () => { const q = map.containerPointToLatLng(focusPx()); return { lat: q.lat, lon: q.lng }; };
  function centreOn(p, zoom = map.getZoom()) {
    const size = map.getSize(), f = focusPx(), q = map.project([p.lat, p.lon ?? p.lng], zoom).add([size.x / 2 - f.x, size.y / 2 - f.y]);
    map.setView(map.unproject(q, zoom), zoom, { animate: false });
  }
  function fit(more = []) {
    const b = L.latLngBounds([...ringOf(), ...more.map(p => [p.lat, p.lon])]), m = $('mapObjects').getBoundingClientRect(), p = sheet().getBoundingClientRect(), side = p.width < m.width - 40;
    map.fitBounds(b, { paddingTopLeft: [30, 40], paddingBottomRight: side ? [p.width + 30, 40] : [30, m.height - (p.top - m.top) + 24], animate: false });
  }

  function warn() {
    const f = mode === 'edit' && find(sel), e = $('eWarn'); if (!f || !e) return;
    const c = f.pts ? [] : F.clashes(f, s.features, st); e.hidden = !c.length;
    e.textContent = c.length ? `This overlaps ${c.map(g => g.name || typeOf(g).name).join(', ')}. Drag it clear, or check the sizes.` : '';
  }
  // Grass can cover everything inside the boundary, or only a part.
  async function askGrass() {
    const on = s.ground === 'grass';
    const a = await modal(`<h3>Where should the grass go?</h3><p>Full boundary covers the whole plot. Buildings, pools and trees always stay on top of it.</p>`,
      [on ? { label: 'Remove full boundary grass', value: 'off', cls: 'danger' } : { label: 'Full boundary', value: 'all', cls: 'primary' }, { label: 'Only a part, I will mark it', value: 'part' }, { label: 'Cancel', value: null }]);
    if (a === 'part') return start('lawn');
    if (!a) return;
    if (a === 'all') s.ground = 'grass'; else delete s.ground;
    persist(); menu(); toast(a === 'all' ? 'Grass covers the whole plot' : 'Grass removed');
  }
  function redraw() {
    base.clearLayers();
    L.polygon(ringOf(), { color: '#ff3b3b', weight: 3, fillOpacity: .05, interactive: false }).addTo(base);
    st.forEach(p => L.marker([p.lat, p.lon], { interactive: false, icon: L.divIcon({ className: '', html: `<div class="stn-label">${esc(p.id)}</div>`, iconSize: null, iconAnchor: [9, 10] }) }).addTo(base));
    warn(); drawFeatures(map, group, { ...s, stations: st }, { selected: sel, fmt: fmtLen, draggable: mode !== 'place', onNext: mode === 'menu' ? nextMoved : null, onPick: mode === 'place' ? null : id => select(id),
      onMove: (id, c) => { const f = find(id), a = F.anchorFromCentre(f, c); delete f.tie; delete f.gaps; f.lat = a.lat; f.lon = a.lon; delete f.acc; f.src = 'map'; persist(); select(id); },
      onVertex: (id, i, p) => { const f = find(id); if (f.type === 'gate' && f.on) { const o = F.onBoundary(p, st), L = F.sideLength(o.a, st); f.on = { a: o.a, w: f.on.w, at: Math.max(0, Math.min(L - f.on.w, o.at - (i ? f.on.w : 0))) }; } else { if (!i) { delete f.from; delete f.meet; } delete f.gaps; f.pts[i] = p; if (f.tapes) F.applyTapes(f, f.tapes, st); if (!i && WAY(f)) F.joinLand(f, st, Math.max(.5, 14 * metresPerPx(p.lat, map.getZoom()))); } F.settle(s.features, st); persist(); select(id); } });
    if (draft?.pts?.length) {
      const c = TYPES[draft.type].color;
      const dl = F.linePts(draft).map(p => [p.lat, p.lon]);
      L.polyline(dl, { color: '#fff', weight: 6, interactive: false }).addTo(group);
      L.polyline(dl, { color: c, weight: 4, interactive: false }).addTo(group);
      draft.pts.forEach((p, i) => L.marker([p.lat, p.lon], { interactive: false, icon: L.divIcon({ className: '', iconSize: [30, 30], html: `<div class="vtx">${TYPES[draft.type].geom === 'poly' ? F.letter(i) : draft.type === 'bund' ? i + 1 : ''}</div>` }) }).addTo(group));
    }
    live = null; if (mode === 'place' && draft?.pts?.length) { const q = draft.pts.at(-1), c = focusLL(); live = L.polyline([[q.lat, q.lon], [c.lat, c.lon]], { color: '#ffd400', weight: 2.5, dashArray: '5 6', interactive: false }).addTo(group); }
    ghost();
  }
  function ghost() {
    const g = $('objGhost'); g.hidden = mode !== 'place'; if (g.hidden) return;
    const p = focusPx(), t = TYPES[draft.type]; g.style.left = p.x + 'px'; g.style.top = p.y + 'px';
    if (t.geom === 'line' || t.geom === 'poly') { $('objGhostSym').innerHTML = ''; return; }
    const { w, l } = F.dims(draft), mpp = metresPerPx(focusLL().lat, map.getZoom()), px = Math.max(34, Math.hypot(w, l) * 1.16 / mpp), vb = Math.max(w, l) / mpp < 24 ? Math.hypot(w, l) * 1.16 : px * mpp;
    $('objGhostSym').innerHTML = `<svg width="${px}" height="${px}" viewBox="${-vb / 2} ${-vb / 2} ${vb} ${vb}"><g transform="rotate(${t.geom === 'rect' ? (draft.rot ?? 180) - 180 : 0})">${drawSymbol(lookOf(draft), w, l, draft.shape)}</g></svg>`;
  }

  // ---- Sheet: menu ----
  // The name of a neighbour: dragged to a new place, or tapped
  async function nextMoved(g, to) {
    s.besideAt = s.besideAt || {};
    if (to) { if (F.isInside(to, st)) { redraw(); return toast('That is inside your land. Drop the name outside the boundary.', 3500); } s.besideAt[g.a] = to; persist(); redraw(); return toast('Name moved. The plan and the PDF use this place.'); }
    const a = await modal(`<h3>${esc(nextName(g.e))}</h3><p>${esc([g.dir && `${g.dir} side`, g.name, nextNo(g.e)].filter(Boolean).join(' · '))}</p><p class="hint">To move the name, hold it on the map and drag it to where you want it.</p>`, [{ label: 'Close', value: '' }, ...(g.at ? [{ label: 'Automatic place', value: 'auto' }] : []), { label: 'Change details', value: 'edit', cls: 'primary' }]);
    if (a === 'auto') { delete s.besideAt[g.a]; persist(); redraw(); } else if (a === 'edit') { await askNeighbours(s, st, { modal, save, fmtLen, from: g.a }); menu(); }
  }
  function menu() {
    const spot = focusLL(); mode = 'menu'; sel = null; draft = null;
    const list = s.features;
    sheet().innerHTML = `<div class="sheet-head"><div><div class="step-k">After the boundary</div><div class="step-t">Add to the plan</div></div><button class="btn sm" id="oDone">Done</button></div>
      <div class="btn-grid tasks"><button class="btn" id="oNext">${iconSVG('stone', 30)}<span>Neighbours</span></button><button class="btn" id="oWay">${iconSVG('path', 30)}<span>Pathway</span></button><button class="btn" id="oTrench">${iconSVG('trench', 30)}<span>Water trench</span></button><button class="btn" id="oGate">${iconSVG('gate', 30)}<span>Gate</span></button></div>
      ${nextTo({ ...s, stations: st }).length ? '<p class="hint" style="margin:0 0 10px">Drag a <b>neighbour’s name</b> on the map to place it where you want. Tap it to change it.</p>' : ''}
      <button class="btn primary big wide" id="oMark">Add a building</button>
      <p class="hint" style="margin:8px 0 12px">Say what it is, mark its corners <b>a, b, c, d</b>, then enter the tape length of each side. The capital letters A, B, C stay for the boundary. For trees, pick from below.</p>
      <div class="seg" role="tablist">${Object.entries(CATS).map(([k, n]) => `<button role="tab" aria-selected="${k === cat}" data-cat="${k}">${n}</button>`).join('')}</div>
      <div class="obj-grid">${Object.entries(TYPES).filter(([, t]) => t.cat === cat).map(([k, t]) => `<button data-type="${k}">${iconSVG(k, 46)}<span>${t.name}</span></button>`).join('')}${cat === 'tree' ? [...ownTrees([s.features]).values()].map(t => `<button data-own="${esc(t.name)}">${iconSVG(lookOf({ type: 'tree', look: t.look }), 46)}<span>${esc(t.name)}</span></button>`).join('') : ''}</div>
      ${s.ground === 'grass' ? `<h2 class="sec">Ground</h2><div class="obj-list"><button id="oGround">${iconSVG('lawn', 28)}<span>Grass, full boundary</span></button></div>` : ''}
      ${list.length ? `<h2 class="sec">On this plan (${list.length})</h2>${list.some(f => f.gaps) ? `<label class="check" style="margin:0 0 10px"><input type="checkbox" id="oLines" ${list.some(f => f.gaps && !f.hideGaps) ? 'checked' : ''}> Show distances to the boundary on the plan and PDF</label>` : ''}<div class="obj-list">${list.map(f => `<button data-pick="${f.id}">${iconSVG(lookOf(f), 28)}<span>${esc(f.name || typeOf(f).name)}</span></button>`).join('')}</div>` : ''}`;
    $('oDone').onclick = () => onDone();
    if ($('oGround')) $('oGround').onclick = askGrass;
    $('oGate').onclick = addGate; $('oNext').onclick = neighbours; $('oWay').onclick = () => addWay(); $('oTrench').onclick = () => trench();
    $('oMark').onclick = addWhat;
    if ($('oLines')) $('oLines').onchange = e => { list.forEach(f => { if (!f.gaps) return; if (e.target.checked) delete f.hideGaps; else f.hideGaps = true; }); persist(); redraw(); };
    sheet().querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; menu(); });
    sheet().querySelectorAll('[data-own]').forEach(b => b.onclick = () => { const t = treeOf(b.dataset.own); start(t.type, t.like); });
    sheet().querySelectorAll('[data-type]').forEach(b => b.onclick = () => b.dataset.type === 'lawn' ? askGrass() : b.dataset.type === 'gate' ? addGate() : b.dataset.type === 'trench' ? trench() : b.dataset.type === 'bund' ? addBund() : ['path', 'road'].includes(b.dataset.type) ? addWay(b.dataset.type) : begin(b.dataset.type));
    sheet().querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const f = find(b.dataset.pick); select(f.id); centreOn(f.pts ? f.pts[0] : F.centre(f, st)); });
    sheet().scrollTop = 0; centreOn(spot); redraw();
  }

  // ---- What is being added? Then its corners, then its tape lengths. ----
  function addWhat() {
    const spot = focusLL(); mode = 'edit'; sel = null; draft = null; let tab = ['build', 'resort'].includes(cat) ? cat : 'build';
    const paint = () => {
      sheet().innerHTML = `<div class="sheet-head"><div class="step-t">What are you adding?</div><button class="btn sm" id="wBack">Back</button></div>
        <div class="seg">${[['build', CATS.build], ['resort', CATS.resort], ['land', CATS.land]].map(([k, n]) => `<button aria-selected="${k === tab}" data-cat="${k}">${n}</button>`).join('')}</div>
        <div class="obj-grid">${Object.entries(TYPES).filter(([, t]) => t.cat === tab && t.geom !== 'line').map(([k, t]) => `<button data-new="${k}">${iconSVG(k, 46)}<span>${t.name}</span></button>`).join('')}</div>
        <div class="actions"><button class="btn span" id="wLater">Mark the corners first, choose later</button></div>`;
      sheet().querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { tab = b.dataset.cat; paint(); });
      sheet().querySelectorAll('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'lawn' ? askGrass() : begin(b.dataset.new));
      $('wBack').onclick = menu; $('wLater').onclick = () => start('mark');
    };
    paint(); sheet().scrollTop = 0; centreOn(spot); redraw();
  }
  // ---- A tree that is not in the list: it gets a name, and the name gets a picture of its own ----
  const others = () => surveys().filter(x => x.id !== s.id).map(x => x.features);
  // What a typed name stands for: a tree from the list, one named before, or a new one with a free picture
  const treeOf = name => { const n = name.replace(/\s+/g, ' ').trim().slice(0, 40), k = knownTree(n), had = ownTrees([s.features, ...others()]).get(treeKey(n)); return k ? { type: k } : { type: 'tree', like: { name: had?.name || n[0].toUpperCase() + n.slice(1), look: lookFor(n, s.features, others()), ...(had?.d > 0 ? { d: had.d } : {}) } }; };
  async function whichTree() {
    const had = [...ownTrees([s.features, ...others()]).values()]; let name = '';
    const p = modal(`<h3>Which tree is it?</h3><p>Type its name. The app gives it a picture of its own, and the same name always gets the same picture.</p>
      <label>Name of the tree<input id="tName" maxlength="40" autocomplete="off" autocapitalize="sentences" placeholder="Curry leaf tree"></label><div class="warnbox" id="tMsg" hidden>Type the name of the tree first.</div>
      ${had.length ? `<h2 class="sec">Your trees</h2><div class="obj-list tree-pick">${had.map((t, i) => `<button data-had="${i}">${iconSVG(lookOf({ type: 'tree', look: t.look }), 28)}<span>${esc(t.name)}</span></button>`).join('')}</div>` : ''}`,
      [{ label: 'Cancel', value: null }, { label: 'Next', value: 'ok', cls: 'primary', check: () => { name = $('tName').value.trim(); $('tMsg').hidden = !!treeKey(name); return !!treeKey(name); } }]);
    const next = () => $('modalCard').querySelector('[data-i="1"]').click();
    $('modalCard').querySelectorAll('[data-had]').forEach(b => b.onclick = () => { $('tName').value = had[+b.dataset.had].name; next(); });
    $('tName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
    if (!await p) return null; const t = treeOf(name); if (t.type !== 'tree') toast(`${TYPES[t.type].name} is in the list, so its own picture is used`, 3500); return t;
  }
  async function begin(type) {
    if (type === 'tree') { const t = await whichTree(); if (t) start(t.type, t.like); return; }
    const t = TYPES[type]; if (t.geom !== 'rect' || t.cat === 'tree') return start(type);
    const a = await modal(`<h3>${esc(t.name)}</h3><p><b>Mark its corners</b> on the map or with GPS. They get small letters a, b, c, d. Then you enter the tape length of each side.</p><p>For a small plain rectangle you can also <b>place the picture</b> and enter its sides.</p>`,
      [{ label: 'Place the picture', value: 'put' }, { label: 'Mark its corners', value: 'mark', cls: 'primary' }, { label: 'Cancel', value: null, cls: 'span' }]);
    if (a === 'put') start(type); else if (a === 'mark') { start('mark'); draft.as = type; placeSheet(); }
  }
  // The outline of an object with its letters; the side being typed is orange
  function outlineSketch(f, hot) {
    const c = F.cornersOf(f, st), pl = G.localPlane(c), q = c.map(p => pl.project(p.lat, p.lon)), xs = q.map(p => p.x), ys = q.map(p => p.y), W = 280, H = 170, m = 28, k = Math.min((W - 2 * m) / Math.max(.3, Math.max(...xs) - Math.min(...xs)), (H - 2 * m) / Math.max(.3, Math.max(...ys) - Math.min(...ys)));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, at = q.map(p => [W / 2 + (p.x - cx) * k, H / 2 - (p.y - cy) * k]), n = at.length, line = (i, j) => `M${at[i].map(v => v.toFixed(1)).join(' ')}L${at[j].map(v => v.toFixed(1)).join(' ')}`;
    let h = ''; if (hot != null) { const [i, j] = hot.split('-').map(Number); h = `<path d="${line(i, j ?? (i + 1) % n)}" stroke="#f08a00" stroke-width="7" stroke-linecap="round" ${j == null ? '' : 'stroke-dasharray="1 11"'}/>`; }
    return `<svg class="plot-sketch" viewBox="0 0 ${W} ${H}" role="img" aria-label="The outline with its corner letters"><path d="M${at.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}Z" fill="#e6edf5" stroke="#1f4e79" stroke-width="2.2" stroke-linejoin="round"/>${h}
      ${n < 27 ? at.map(([x, y], i) => { const dx = x - W / 2, dy = y - H / 2, L = Math.hypot(dx, dy) || 1; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#1f4e79"/><text x="${(x + dx / L * 14).toFixed(1)}" y="${(y + dy / L * 14).toFixed(1)}" font-size="15" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#1f4e79">${F.letter(i)}</text>`; }).join('') : ''}</svg>`;
  }
  // ---- Tape lengths of one object, side by side ----
  async function measure(f, fresh) {
    const n = F.cornersOf(f, st).length, rect = typeOf(f).geom === 'rect', plain = rect && !f.shape, name = f.name || typeOf(f).name, t = f.tapes || {}, now = Object.fromEntries(F.sidesOf(f, st).map(x => [x.k, x.len]));
    const cross = n === 4 ? ['0-2', '1-3'] : Array.from({ length: Math.max(0, n - 3) }, (_, i) => `0-${i + 2}`), sides = Array.from({ length: n }, (_, i) => String(i));
    const field = k => `<label class="side-in" data-side="${k}"><span><b>${F.tapeName(k, n)}</b>${k === '0' && rect ? ' front' : ''}</span>${lenInputs('m' + k, t[k])}</label>`;
    let fit = null, tapes = {}, asked = '';
    const read = () => { const o = {}; [...sides, ...cross].forEach(k => { const v = readTape('m' + k); if (v > 0) o[k] = v; }); return o; };
    const say = m => { $('mMsg').hidden = !m; $('mMsg').textContent = m || ''; if (m) $('mMsg').scrollIntoView({ block: 'nearest' }); return false; };
    const check = () => {
      tapes = read(); if (!Object.keys(tapes).length) { if (Object.keys(t).length) { fit = 'clear'; return true; } return say('Enter at least one length.'); }
      fit = F.fitTapes(f, tapes, st); const worst = fit.off[0], key = JSON.stringify(tapes);
      if (Math.abs(worst.by) > Math.max(.03, tapes[worst.k] * .003)) {
        // The one to blame: the lengths meet without it, and it is the furthest from what was marked
        const bad = Object.keys(tapes).filter(k => { const { [k]: _, ...rest } = tapes, q = Object.keys(rest).length ? F.fitTapes(f, rest, st) : null; return !q || (Math.abs(q.off[0].by) < .03 && !q.crossed); }).sort((a, b) => Math.abs(Math.log(tapes[b] / (now[b] || tapes[b]))) - Math.abs(Math.log(tapes[a] / (now[a] || tapes[a]))))[0] || worst.k;
        return say(`These lengths cannot meet. Measure ${F.tapeName(bad, n)} again first (${fmtLen(tapes[bad])}), and check feet and inches.`); }
      if (fit.crossed) return say('With these lengths the walls would cross each other. Check each length and its letters.');
      if (asked === key) return true; asked = key;
      const odd = Object.entries(tapes).find(([k, v]) => now[k] && !(t[k] > 0) && f.marked && (v / now[k] > 1.8 || v / now[k] < .55) && Math.abs(v - now[k]) > 2);
      const say2 = []; if (odd) say2.push(`${F.tapeName(odd[0], n)} is ${fmtLen(now[odd[0]])} on the picture and ${fmtLen(odd[1])} by tape.`);
      if (fit.bent && Math.abs(fit.bent.deg - 90) > 5 && !cross.some(k => tapes[k])) say2.push(`With these lengths corner ${fit.bent.name} is ${Math.round(fit.bent.deg)}°, not square. Check them, or tape ${F.tapeName(cross[0], n)} across.`);
      return say2.length ? say(`${say2.join(' ')} If this is right, tap Save again.`) : true;
    };
    const p = modal(`<h3>${esc(name)}: tape lengths</h3><p>${plain ? `Measure along each wall. For a plain rectangle <b>a–b</b> and <b>b–c</b> are enough.` : 'Measure from letter to letter. Leave a side empty if you cannot measure it.'}</p>
      <div id="mPic">${outlineSketch(f)}</div><div class="side-list">${sides.map(field).join('')}</div>
      ${cross.length ? `<details class="slope" ${cross.some(k => t[k]) ? 'open' : ''}><summary>Across the corners (optional)</summary><p class="hint">${rect ? 'Walls are taken as square. If they are not, tape across from corner to corner' : 'The sides alone do not fix the shape. Tape across from corner to corner'} and the angles come out right too.</p><div class="side-list">${cross.map(field).join('')}</div></details>` : ''}
      <div class="warnbox" id="mMsg" hidden></div>`, [{ label: fresh ? 'Later' : 'Cancel', value: false }, { label: 'Save', value: true, cls: 'primary', check }]);
    document.querySelectorAll('[data-side]').forEach(l => l.querySelectorAll('input').forEach(i => { const show = () => { let g = f; try { const o = read(), r = Object.keys(o).length && F.fitTapes(f, o, st); if (r && Math.abs(r.off[0].by) < .1 && !r.crossed) g = { ...f, ...r.set }; } catch {} $('mPic').innerHTML = outlineSketch(g, l.dataset.side); }; i.onfocus = show; i.oninput = () => { say(''); show(); }; }));
    if (!await p) return false;
    if (fit === 'clear') delete f.tapes; else F.applyTapes(f, tapes, st, fit);
    F.settle(s.features, st);
    persist(); select(f.id); if (!fresh) toast(fit === 'clear' ? 'Tape lengths removed' : 'Drawn to the tape lengths'); return true;
  }

  // ---- Gates: on a side, at a taped distance from its first corner ----
  async function gateDialog(on, name = '') {
    const opt = st.map((p, i) => `<option value="${esc(p.id)}" ${p.id === on.a ? 'selected' : ''}>${esc(p.id)}–${esc(st[(i + 1) % st.length].id)}</option>`).join(''); let out = null;
    const check = () => { const say = m => { $('xMsg').hidden = false; $('xMsg').textContent = m; return false; };
      const a = $('gSide').value, w = readTape('gW'), at = readTape('gAt') || 0, L = F.sideLength(a, st);
      if (!(w > .3)) return say('Enter the width of the gate.');
      if (at + w > L + .02) return say(`Side ${a} is ${fmtLen(L)} long, so the gate would stand past its end. Check the distance and the width.`);
      out = { on: { a, at: Math.min(at, Math.max(0, L - w)), w }, name: $('gName').value.trim() }; return true; };
    const p = modal(`<h3>Gate</h3><p>Measure along the boundary from the first corner of the side to the nearest gate pillar.</p>
      <label>On side<select id="gSide">${opt}</select></label><label><span id="gFrom">From corner ${esc(on.a)} to the gate</span>${lenInputs('gAt', on.at)}</label><label>Width of the gate${lenInputs('gW', on.w)}</label>
      <label>Name (optional)<input id="gName" value="${esc(name)}" placeholder="Main gate"></label><div class="warnbox" id="xMsg" hidden></div>`, [{ label: 'Cancel', value: false }, { label: 'Save gate', value: true, cls: 'primary', check }]);
    $('gSide').onchange = e => { $('gFrom').textContent = `From corner ${e.target.value} to the gate`; };
    return await p ? out : null;
  }
  async function addGate() {
    const q = F.onBoundary(focusLL(), st), w = 3.6576, L = F.sideLength(q.a, st), g = await gateDialog({ a: q.a, at: Math.max(0, Math.min(L - w, q.at - w / 2)), w }); if (!g) return;
    const f = { id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), type: 'gate', src: 'tape', on: g.on, pts: F.gatePts(g.on, st) }; if (g.name) f.name = g.name;
    s.features.push(f); persist(); centreOn(F.middle(f.pts), Math.max(19, map.getZoom())); select(f.id);
  }
  // ---- Neighbours: asked side by side, with a small drawing of the side ----
  async function neighbours() { const ok = await askNeighbours(s, st, { modal, save, fmtLen }), n = nextTo({ ...s, stations: st }, true), left = n.filter(g => !g.e).length; menu(); toast(ok || !left ? left ? `Saved. ${left} side${left > 1 ? 's' : ''} not known yet.` : 'All sides have a neighbour. Drag a name on the map to move it.' : 'Saved so far. Tap Neighbours to go on.', 3500); }

  // ---- The way to the land: walk it, or mark it on the picture ----
  async function addWay(type = 'path') {
    const a = await modal(`<h3>Pathway to the land</h3><p><b>Walking it is the easiest way when it bends or has steps.</b> Start where the path meets your land, walk to the house or road, and the app draws every bend. You can also walk it the other way.</p><p><b>Stairs on the way?</b> The phone cannot feel them. Tap <b>Stairs start here</b> at the first step and <b>Stairs end here</b> at the last one.</p>
      <label>What is it?<select id="wT"><option value="path" ${type === 'path' ? 'selected' : ''}>Footpath</option><option value="road" ${type === 'road' ? 'selected' : ''}>Road</option></select></label><label>Width, if measured${lenInputs('wW', 0, 'ft')}</label>`,
    [{ label: 'Mark it on the map', value: 'draw' }, { label: 'Walk it', value: 'walk', cls: 'primary' }, { label: 'Cancel', value: null }]);
    if (!a) return; const t = $('wT').value, w = readTape('wW', 'ft');
    if (a === 'walk') return walk(t, w > 0 ? w : undefined);
    start(t); if (w > 0) draft.w = w; toast('Begin where the path meets the land. Add a point at every bend; the line is drawn smooth.', 5000);
  }
  // ---- Stairs from one level of the land to another, marked from the top to the bottom ----
  async function addStairs() {
    const a = await modal(`<h3>Stairs</h3><p>Mark the <b>top step first</b>, then the bottom step, with a point at every bend between them. They may lie outside the boundary.</p>
      <label>How many steps?<input id="kN" type="number" inputmode="numeric" min="1" step="1"></label><label>Width of the stairs${lenInputs('kW', 4 * G.FT, 'ft')}</label><label>Height of one step (optional)${lenInputs('kR', 0, 'ft')}</label>`,
    [{ label: 'Cancel', value: false }, { label: 'Mark on the map', value: true, cls: 'primary' }]);
    if (!a) return; const n = Math.round(+$('kN').value), w = readTape('kW', 'ft'), r = readTape('kR', 'ft');
    start('steps'); if (n > 0 && n < 5000) draft.n = n; if (w > 0) draft.w = w; if (r > 0) draft.rise = r; toast('Put the cross on the top step.', 5000);
  }
  // ---- A raised field edge (bund): too low for GPS or satellite heights, so it is marked and gets its height by tape ----
  async function addBund() {
    const p = modal(`<h3>Raised edge, drop or slope</h3><p>Mark the line from one end to the other, with a point at every bend. Mark each one as a line of its own. The 3D view then shapes the ground there.</p>
      <label>Its height<select id="bV"><option value="">The same all along</option><option value="1">Changes along the line, or fades to 0</option></select></label>
      <label id="bOne">How high is it?${lenInputs('bH', G.FT, 'ft')}</label><p class="hint" id="bMany" hidden>Mark a point wherever you know the height. After the line is finished, the app asks for the height at each point.</p>
      <label>How wide is it?${lenInputs('bW', 2 * G.FT, 'ft')}</label><p class="hint">For a slope: from its top to its foot, measured level.</p><div class="warnbox" id="bMsg" hidden>Enter the height.</div>`,
    [{ label: 'Walk along it', value: 'walk', check: bundOk }, { label: 'Mark it on the map', value: 'draw', cls: 'primary', check: bundOk }, { label: 'Cancel', value: null }]);
    $('bV').onchange = e => { $('bOne').hidden = !!e.target.value; $('bMany').hidden = !e.target.value; }; const a = await p;
    if (!a) return; vary = !!$('bV').value; const like = { rise: readTape('bH', 'ft') || G.FT, w: readTape('bW', 'ft') || 2 * G.FT };
    if (a === 'walk') walk('bund', like.w, like.rise); else { start('bund', like); draft.rise = like.rise; vary = !!$('bV')?.value; toast(vary ? 'Put the cross on one end. Add a point wherever the height changes.' : 'Put the cross on one end of the edge. The satellite picture often shows it as a line.', 5000); }
  }
  let vary = false;             // the edge being marked gets a height at each of its points
  // Heights along an edge, point by point, with a small drawing of the line
  async function heightsDialog(f) {
    const n = F.heightSpots(f), pts = n === f.pts.length, old = F.heights(f), had = !!f.hs && f.hs.length === n, line = F.linePts(f), L = F.lineLength(line), where = i => pts ? (() => { const g = F.heights({ ...f, hs: Array(n).fill(1) }).at[i]; return g; })() : i / (n - 1);
    const pl = G.localPlane(line), q = line.map(p => pl.project(p.lat, p.lon)), xs = q.map(p => p.x), ys = q.map(p => p.y), k = Math.min(240 / (Math.max(...xs) - Math.min(...xs) || 1), 104 / (Math.max(...ys) - Math.min(...ys) || 1)), mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2, at = p => { const z = pl.project(p.lat, p.lon); return [150 + (z.x - mx) * k, 70 - (z.y - my) * k]; };
    const spots = Array.from({ length: n }, (_, i) => at(pts ? f.pts[i] : F.cut(line, L * i / (n - 1), L * i / (n - 1) + .01)[0])), name = i => i === 0 ? 'Start' : i === n - 1 && !f.closed ? 'End' : pts ? 'Point' : ['', 'A quarter along', 'Halfway', 'Three quarters along'][i];
    const raw = i => [...document.querySelectorAll(`[data-len="hh${i}"]`)].map(e => e.value.trim()); let hs = null;
    const check = () => { const v = Array.from({ length: n }, (_, i) => raw(i).every(x => !x) ? null : readTape('hh' + i, 'ft')), say = m => { $('hMsg').hidden = false; $('hMsg').textContent = m; return false; };
      if (v.some(x => x != null && !(x >= 0 && x < 100))) return say('One of the heights is not right. Enter feet and inches.'); const have = v.map((x, i) => x == null ? -1 : i).filter(i => i >= 0);
      if (!have.some(i => v[i] > 0)) return say('Enter the height for at least one point.'); if (have.length < 2) return say('Enter the height for at least two points. Where it fades out, enter 0.');
      hs = v.map((x, i) => { if (x != null) return x; const a = have.filter(j => j < i).at(-1), b = have.find(j => j > i); if (a == null) return v[b]; if (b == null) return v[a]; return v[a] + (v[b] - v[a]) * (where(i) - where(a)) / ((where(b) - where(a)) || 1); }); return true; };
    const p = modal(`<h3>Height at each point</h3><p>How high is the edge or drop there? Enter <b>0</b> where it fades out. A point left empty is worked out from the ones beside it.</p>
      <svg viewBox="0 0 300 140" style="width:100%;height:auto;background:#eef4f1;border-radius:14px"><polyline points="${line.map(p => at(p).map(v => v.toFixed(1)).join()).join(' ')}" fill="none" stroke="#9a6a34" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>${spots.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10" fill="#1b2a41"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text>`).join('')}<text x="288" y="16" font-size="11" font-weight="700" text-anchor="end">North up</text></svg>
      <div class="side-list">${spots.map((_, i) => `<label class="side-in"><span><b>${i + 1}</b> ${name(i)}</span>${lenInputs('hh' + i, had ? f.hs[i] : 0, 'ft')}</label>`).join('')}</div><div class="warnbox" id="hMsg" hidden></div>`,
    [{ label: f.hs ? 'Cancel' : 'Same height all along', value: false }, { label: 'Save heights', value: true, cls: 'primary', check }]);
    if (had) f.hs.forEach((v, i) => { if (v < .003) document.querySelector(`[data-len="hh${i}"][data-p="a"]`).value = 0; });
    if (!await p) return false; f.hs = hs.map(v => +v.toFixed(4)); f.rise = Math.max(...f.hs); return true;
  }
  const bundOk = () => { const ok = !!$('bV')?.value || readTape('bH', 'ft') > 0; $('bMsg').hidden = ok; return ok; };
  const highNames = f => { const p = F.linePts(f), b = G.quickBearing(p[0], p.at(-1)); return { l: wind(G.norm360(b - 90)).toLowerCase(), r: wind(G.norm360(b + 90)).toLowerCase() }; };
  async function highSide(f) {
    const n = highNames(f), a = await modal('<h3>Is the ground higher on one side?</h3><p>At a drop or slope, one side lies higher than the other. A simple raised edge has the same level on both sides.</p>',
      [{ label: `Higher on the ${n.l} side`, value: 'l' }, { label: `Higher on the ${n.r} side`, value: 'r' }, { label: 'Same level on both sides', value: '', cls: 'primary' }]);
    if (a) f.high = a; else delete f.high;
  }
  function walk(type, w, rise) {
    mode = 'walk'; sel = null; draft = null; trk = { type, w, rise, on: false, fixes: [], steps: [], line: L.polyline([], { color: '#ffd400', weight: 5, interactive: false }).addTo(map) };
    startGps(); GPS.keepAwake(true); trk.off = GPS.onFix(f => { if (f) onWalk(f); }); walkSheet(); redraw();
  }
  function onWalk(f) {
    if (!trk) return; trk.acc = f.acc;
    const q = trk.fixes.at(-1);
    if (trk.on && f.acc <= 30 && (!q || G.quickDist(q, f) >= 1.5)) { trk.fixes.push({ lat: f.lat, lon: f.lon, acc: f.acc }); trk.line.addLatLng([f.lat, f.lon]); }
    if (trk.on || !trk.seen) { trk.seen = true; centreOn(f, Math.max(19, map.getZoom())); }
    if ($('wLen')) { $('wLen').textContent = fmtFt(F.lineLength(trk.fixes)); $('wAcc').textContent = accFt(f.acc); $('wAcc').classList.toggle('bad', f.acc > 12); $('wGo').disabled = false; }
  }
  function walkSheet() {
    const up = trk.steps.at(-1), open = up && up.j == null, began = trk.fixes.length > 0, way = WAY(trk);
    sheet().innerHTML = `<div class="sheet-head"><div class="obj-title">${iconSVG(trk.type, 40)}<div class="step-t">${!began && !trk.on ? 'Stand at one end of it' : open ? 'Go to the last step' : trk.on ? 'Walk along the middle' : 'Paused'}</div></div><button class="btn sm" id="wX">Cancel</button></div>
      <div class="facts"><div><span>Walked</span><b id="wLen">${fmtFt(F.lineLength(trk.fixes))}</b></div><div><span>GPS</span><b id="wAcc">${trk.acc ? accFt(trk.acc) : 'Finding…'}</b></div>${way ? `<div><span>Stairs</span><b>${trk.steps.filter(x => x.j != null).map(x => x.n ? `${x.n} steps` : 'Marked').join(', ') || 'None'}</b></div>` : ''}</div>
      <div class="actions"><button class="btn ${trk.on ? '' : 'primary'} big ${trk.on || began ? '' : 'span'}" id="wGo" ${trk.acc ? '' : 'disabled'}>${trk.on ? 'Pause' : began ? 'Go on' : 'Start walking'}</button>
        ${began || trk.on ? '<button class="btn primary big" id="wEnd">Finish</button>' : ''}
        ${way && trk.on ? `<button class="btn big span ${open ? 'ok' : ''}" id="wStep">${iconSVG('steps', 30)} ${open ? 'Stairs end here' : 'Stairs start here'}</button>` : ''}</div>
      ${way ? `<p class="hint" style="margin:10px 0 0"><b>${open ? 'Count the steps as you go. At the last one tap Stairs end here.' : trk.on ? 'At a staircase, tap Stairs start here on the first step.' : 'At a staircase, a button here marks where the steps start and end.'}</b></p>` : ''}
      <p class="hint" style="margin:10px 0 0">Hold the phone up in front of you and walk slowly. Under thick trees GPS can be out by 10 to 30 feet; you can drag any bend into place afterwards.</p>`;
    $('wX').onclick = async () => { if (trk.fixes.length > 3 && !await confirmBox('Throw away this walk?', 'The path you walked will not be saved.', 'Throw away', 'danger')) return; endWalk(); menu(); };
    $('wGo').onclick = () => { trk.on = !trk.on; if (trk.on && GPS.isSimulating()) GPS.simulator().walkLoop(); walkSheet(); };
    if ($('wEnd')) $('wEnd').onclick = async () => { const T = trk; if (open && !await stairsEnd()) return; if (trk !== T) return; const f = saveWalk(); if (!f) return; persist(); if (f.type === 'bund') { if (vary) await heightsDialog(f); vary = false; await highSide(f); } else await askSteps(f); persist(); select(f.id); fit(f.pts); };
    if ($('wStep')) $('wStep').onclick = () => { const i = Math.max(0, trk.fixes.length - 1); if (open) return stairsEnd(); trk.steps.push({ i }); walkSheet(); };
  }
  // At the last step: how many there were and which way they went, while it is still fresh
  async function stairsEnd() {
    const T = trk, x = T.steps.at(-1), j = Math.max(0, T.fixes.length - 1); let a = null;
    const check = () => { const n = Math.round(+$('zN').value || 0), len = readTape('zL', 'ft'), rise = readTape('zR', 'ft'); if (!(n > 0)) { $('zMsg').hidden = false; return false; }
      a = { n, down: $('zD').value === 'down', ...(len > 0 ? { tape: len } : {}), ...(rise > 0 ? { rise } : {}) }; return true; };
    const p = await modal(`<h3>Stairs</h3><label>How many steps did you count?<input id="zN" type="number" inputmode="numeric" min="1" step="1"></label>
      <label>Which way did you go?<select id="zD"><option value="down">Down the steps</option><option value="up">Up the steps</option></select></label>
      <label>Length along the steps, if taped (optional)${lenInputs('zL', 0, 'ft')}</label><label>Height of one step (optional)${lenInputs('zR', 0, 'ft')}</label>
      <div class="warnbox" id="zMsg" hidden>Enter how many steps there are.</div>`, [{ label: 'Not the end yet', value: null }, { label: 'Not stairs', value: 'no' }, { label: 'Save stairs', value: 'yes', cls: 'primary', check }]);
    if (trk !== T || !p) return false; if (p === 'no') T.steps.pop(); else Object.assign(x, a, { j }); walkSheet(); return true;
  }
  function endWalk() { trk?.off?.(); trk?.line.remove(); trk = null; GPS.keepAwake(false); }
  let flights = [];
  function saveWalk() {
    const T = trk; if (T.fixes.length < 3 || F.lineLength(T.fixes) < 3) { toast('Walk a little further first.'); return null; }
    const c = F.cleanWalk(T.fixes), f = { id: uid(), type: T.type, src: 'walk', smooth: true, acc: +GPS.median(T.fixes.map(x => x.acc)).toFixed(1), pts: c.pts }; if (T.w) f.w = T.w; if (T.rise) f.rise = T.rise;
    const r = BENDS.includes(T.type) && !['trench', 'stream', 'bund'].includes(T.type) ? F.joinLand(f, st, 10) : null;
    s.features.push(f); const len = F.lineLength(F.linePts(f));
    flights = T.steps.map(x => { let a = c.share[x.i], b = c.share[x.j ?? T.fixes.length - 1]; if (r === 'turned') [a, b] = [1 - b, 1 - a]; 
      // Taped, or as walked. Where the GPS did not notice the walk, one foot for each step.
      const walked = (b - a) * len, long = Math.min(len, x.tape || (walked > .6 ? walked : (x.n || 0) * G.FT)), at = Math.max(0, Math.min(len - long, x.tape || walked <= .6 ? (a + b) / 2 * len - long / 2 : a * len));
      return { at, len: long, ...(x.n ? { n: x.n, rise: x.rise, up: x.down === (r === 'turned') } : {}) }; }).filter(x => x.len > .3);
    endWalk(); if (r === false) toast('This path does not reach the land yet. Drag its nearest end to the boundary.', 5000); return f;
  }
  const flight = (f, x) => ({ id: uid(), type: 'steps', src: 'walk', of: { id: f.id, at: x.at, len: x.len, ...(x.up ? { up: true } : {}) }, ...(x.n ? { n: x.n } : {}), ...(x.rise ? { rise: x.rise } : {}), ...(f.w ? { w: f.w } : {}), pts: F.cut(F.linePts(f), x.at, x.at + x.len) });
  async function askSteps(host) {
    const all = flights; flights = [];
    for (const x of all) { const q = x.n ? flight(host, x) : await stepsDialog(host, x, all.length > 1 ? all.indexOf(x) + 1 : 0); if (q) s.features.push(q); }
    if (!all.length) await anyStairs(host); F.settle(s.features, st);
  }
  // A finished footpath without stairs: ask once, so that they are not forgotten
  async function anyStairs(host) {
    if (host.type !== 'path' || !await modal('<h3>Are there stairs on this path?</h3><p>If there are, enter how many steps and where they begin. You can also add them later: tap the path, then <b>Add steps on this path</b>.</p>', [{ label: 'No stairs', value: false }, { label: 'Add stairs', value: true, cls: 'primary' }])) return;
    const q = await stepsDialog(host, null); if (q) s.features.push(q);
  }
  // Steps lie on a path: how far along it they begin, how long they are, how many, and which way they go down.
  async function stepsDialog(host, x, no = 0, old) {
    const L = F.lineLength(F.linePts(host)); let out = null, k = old?.of || x || {};
    const check = () => { const say = m => { $('xMsg').hidden = false; $('xMsg').textContent = m; return false; }, at = readTape('sAt', 'ft') || 0, len = readTape('sLen', 'ft'), n = Math.round(+$('sN').value || 0), rise = readTape('sR', 'ft');
      if (!(len > 0)) return say('Enter the length of the steps along the path.'); if (at + len > L + .05) return say(`The path is ${fmtFt(L)} long. The steps would end past it.`);
      out = { ...(old || { id: uid(), type: 'steps', src: host.src === 'walk' && x ? 'walk' : 'tape' }), of: { id: host.id, at, len: Math.min(len, L - at), ...($('sD').value === 'up' ? { up: true } : {}) }, pts: F.cut(F.linePts(host), at, at + len) };
      if (n > 0) out.n = n; else delete out.n; if (rise > 0) out.rise = rise; else delete out.rise; if (host.w && !out.w) out.w = host.w; return true; };
    return await modal(`<h3>Steps${no ? ` (${no})` : ''}</h3><p>${host.meet || host.from ? 'The path begins at your land.' : 'Measure from the first end of the path.'}</p>
      <label>How many steps?<input id="sN" type="number" inputmode="numeric" min="0" step="1" value="${old?.n || ''}"></label>
      <label>Walking away from the land, they go<select id="sD"><option value="down">Down</option><option value="up" ${k.up ? 'selected' : ''}>Up</option></select></label>
      <label>From the start of the path to the first step${lenInputs('sAt', k.at, 'ft')}</label><label>Length of all the steps along the path${lenInputs('sLen', k.len, 'ft')}</label><label>Height of one step (optional)${lenInputs('sR', old?.rise, 'ft')}</label>
      <div class="warnbox" id="xMsg" hidden></div>`, [{ label: 'Cancel', value: false }, { label: 'Save steps', value: true, cls: 'primary', check }]) ? out : null;
  }

  // ---- Water trench: along the boundary from one corner to another, or drawn anywhere ----
  async function trench(old) {
    const ids = st.map(p => p.id), opt = v => ids.map(i => `<option ${i === v ? 'selected' : ''}>${esc(i)}</option>`).join(''), near = F.onBoundary(focusLL(), st).a, was = old?.along, al = was ? { a: was.rev ? was.b : was.a, b: was.rev ? was.a : was.b, where: was.where } : { a: near, b: ids[(ids.indexOf(near) + 1) % ids.length], where: 'out' }; let out = null;
    const len = (a, b) => F.alongSides(a, b, st).reduce((q, k) => q + F.sideLength(ids[k], st), 0), route = (a, b) => [a, ...F.alongSides(a, b, st).map(k => ids[(k + 1) % ids.length])].filter((x, i, q) => i === 0 || i === q.length - 1 || !st[ids.indexOf(x)].curve);
    const check = () => { const say = m => { $('xMsg').hidden = false; $('xMsg').textContent = m; return false; }, a = $('tA').value, b = $('tB').value, w = readTape('tW'), deep = readTape('tD');
      if (a === b) return say('Pick two different corners.'); if (!(w > 0)) return say('Enter the width of the trench.');
      const back = $('tWay').value === 'back', fl = +$('tF').value;           // kept in the order of the boundary; the flow is kept from the first corner chosen
      out = { ...(old || { id: uid(), type: 'trench', src: 'tape' }), w, along: { a: back ? b : a, b: back ? a : b, where: $('tP').value, ...(back ? { rev: true } : {}) }, flow: fl * (back ? -1 : 1) || 0 }; if (deep > 0) out.deep = deep; else delete out.deep; if (old && (old.along?.a !== out.along.a || old.along?.b !== out.along.b)) { delete out.pre; delete out.post; } return true; };
    const p = modal(`<h3>Water trench</h3><p>Choose the corners between which it runs beside your land.</p><div id="tPic"></div>
      <div class="tie even"><label>From corner<select id="tA">${opt(al.a)}</select></label><label>To corner<select id="tB">${opt(al.b)}</select></label></div>
      <label>Which way round?<select id="tWay"><option value="on"></option><option value="back"></option></select></label>
      <div class="tie even"><label>Width${lenInputs('tW', old?.w || .6096)}</label><label>Depth (optional)${lenInputs('tD', old?.deep)}</label></div>
      <label>Where is it?<select id="tP">${[['out', 'Just outside the boundary'], ['in', 'Inside your land, along the boundary'], ['on', 'On the boundary line itself']].map(([v, t]) => `<option value="${v}" ${v === al.where ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>The water flows<select id="tF"><option value="1"></option><option value="-1" ${old?.flow === (was?.rev ? 1 : -1) ? 'selected' : ''}></option><option value="0" ${old?.flow === 0 ? 'selected' : ''}>Not known</option></select></label><div class="warnbox" id="xMsg" hidden></div>`,
    [...(old ? [] : [{ label: 'Draw or walk it instead', value: 'draw' }]), { label: 'Cancel', value: null }, { label: 'Save trench', value: 'save', cls: 'primary', check }]);
    const paint = () => { const a = $('tA').value, b = $('tB').value, W = $('tWay'), F1 = $('tF'), back = W.value === 'back'; F1.options[0].textContent = `From ${a} towards ${b}`; F1.options[1].textContent = `From ${b} towards ${a}`;
      W.options[0].textContent = `${route(a, b).join(' → ')}, ${fmtLen(len(a, b))}`; W.options[1].textContent = `${route(b, a).reverse().join(' → ')}, ${fmtLen(len(b, a))}`; $('tPic').innerHTML = plotSketch(st, back ? F.alongSides(b, a, st) : F.alongSides(a, b, st), '#2b8fd0'); };
    const pick = () => { $('tWay').value = len($('tB').value, $('tA').value) < len($('tA').value, $('tB').value) ? 'back' : 'on'; paint(); };
    if (was) { $('tWay').value = was.rev ? 'back' : 'on'; paint(); } else pick(); $('tA').onchange = $('tB').onchange = pick; $('tWay').onchange = paint;
    const r = await p; if (!r) return;
    if (r === 'draw') { const w = readTape('tW'), a = await modal('<h3>Water trench</h3><p>Mark it in the direction the water flows. A corner of the land is caught when the cross is close to it.</p>', [{ label: 'Mark it on the map', value: 'draw' }, { label: 'Walk along it', value: 'walk', cls: 'primary' }, { label: 'Cancel', value: null }]); if (a === 'walk') walk('trench', w); else if (a) { start('trench'); if (w > 0) draft.w = w; } return; }
    if (old) s.features[s.features.indexOf(old)] = out; else s.features.push(out);
    out.pts = [st[0], st[1]]; F.settle(s.features, st); persist(); select(out.id); fit(out.pts);
  }
  // A trench along the land often runs on past the corner: more points are added to that end.
  function runOn(f, end) { start('trench'); draft.host = f.id; draft.end = end; draft.w = f.w; const p = f.flow === -1 ? [...f.pts].reverse() : f.pts; draft.pts = [{ ...(end === 'post' ? p.at(-1) : p[0]) }]; centreOn(draft.pts[0], Math.max(19, map.getZoom())); placeSheet(); redraw(); toast('Now mark where it goes on, point by point.', 4000); }

  // The way in: a road or path that begins in the middle of the gate and is drawn outwards from there.
  async function wayIn(g) {
    const t = await modal('<h3>What leads to this gate?</h3><p>It starts at the gate. Then mark points along it, as far as you want to show.</p>', [{ label: 'Road', value: 'road', cls: 'primary' }, { label: 'Footpath', value: 'path' }, { label: 'Cancel', value: null }]); if (!t) return;
    start(t); draft.from = g.id; delete draft.meet; draft.pts = [F.middle(g.pts)]; centreOn(draft.pts[0], Math.max(19, map.getZoom())); placeSheet(); redraw();
  }

  // ---- Sheet: placing ----
  function start(type, like) {
    const t = TYPES[type];
    draft = { type, ...(like || {}), id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) };
    delete draft.from; delete draft.tie; delete draft.gaps; delete draft.hideGaps; if (!(like?.look >= 0)) { delete draft.name; delete draft.look; } delete draft.at; delete draft.acc; delete draft.tapes; delete draft.mir;
    if (t.geom === 'rect') { draft.w ??= t.w; draft.l ??= t.l; draft.rot ??= 180; } else if (t.geom === 'round') draft.d ??= t.d; else { draft.pts = []; for (const k of ['meet', 'along', 'of', 'pre', 'post', 'n', 'rise', 'flow', 'deep', 'smooth', 'hs']) delete draft[k]; if (BENDS.includes(type)) draft.smooth = true; }
    mode = 'place'; sel = null; const at = focusLL();
    placeSheet(); centreOn(F.isInside(at, st) ? at : L.latLngBounds(ringOf()).getCenter(), Math.max(type === 'mark' ? 20 : 19, map.getZoom()));
    redraw();
  }
  // Close to the first point of the line being drawn: join to it. On a boundary corner: use that corner exactly.
  const px = p => map.latLngToContainerPoint([p.lat, p.lon]).distanceTo(focusPx());
  const nearStart = () => draft?.pts?.length >= 3 && TYPES[draft.type].max !== 2 && px(draft.pts[0]) < 26;
  const nearCorner = () => { const c = st.map(p => ({ p, d: px(p) })).sort((a, b) => a.d - b.d)[0]; return c && c.d < 20 ? c.p : null; };
  // The first point of a path: caught by the boundary when the cross is close to it
  const nearLand = () => { if (!draft?.pts || draft.pts.length || !['path', 'road'].includes(draft.type)) return null; const m = F.onBoundary(focusLL(), st); return m.d / metresPerPx(focusLL().lat, map.getZoom()) < 26 ? m : null; };
  function hereLabel() {
    const b = $('pHere'); if (!b || !draft?.pts) return;
    const mark = draft.type === 'mark', join = nearStart(), c = !join && nearCorner();
    b.textContent = join ? `Join to the first ${mark ? 'corner' : 'point'} and finish` : (mark ? 'Mark this corner' : 'Add this point') + (c ? ` at ${c.id}` : nearLand() ? ' on the boundary' : '');
    b.classList.toggle('ok', join); b.classList.toggle('primary', !join);
  }
  function here() {
    if (!draft.pts) return put(focusLL(), 'map');
    if (nearStart()) return commit(true);
    const m = !nearCorner() && nearLand(), p = nearCorner() || (m ? F.gatePts({ a: m.a, at: m.at, w: 0 }, st)[0] : focusLL()), q = draft.pts.at(-1);
    if (q && G.inverse(p.lat, p.lon, q.lat, q.lon).s < .15) return toast('This is the same spot as the last point. Move the map first.');
    put(p, 'map');
  }
  function placeSheet() {
    const t = TYPES[draft.type], line = !!draft.pts, n = draft.pts?.length || 0, slope = draft.type === 'slope';
    const need = t.geom === 'poly' ? 3 : 2;
    const mark = draft.type === 'mark', side = n ? G.inverse(draft.pts[n - 1].lat, draft.pts[n - 1].lon, focusLL().lat, focusLL().lon).s : 0;
    const head = mark ? `Corner ${F.letter(n)}${n === 0 ? ', front left' : n === 1 ? ', front right' : n > 3 ? ', or finish' : ''}` : t.geom === 'poly' ? `Corner ${F.letter(n)}${n >= 3 ? ', or finish' : ''}` : line ? (slope ? (n ? 'Now mark the low end' : 'Mark the high end of the slope') : n ? `Mark point ${n + 1}` : 'Mark the first point') : `Place: ${esc(draft.name || t.name)}`;
    sheet().innerHTML = `<div class="sheet-head"><div class="obj-title">${iconSVG(draft.as || lookOf(draft), 40)}<div>${mark || t.geom === 'poly' ? `<div class="step-k">${esc(TYPES[draft.as || draft.type].name)}</div>` : ''}<div class="step-t">${head}</div></div></div><button class="btn sm" id="pCancel">Cancel</button></div>
      ${mark ? `<p class="hint">${n < 2 ? 'Start with the front side, where the door is. ' : n >= 4 ? 'Go on for an L-shape or a curved edge. ' : ''}Move the map until the cross is on the corner. <b id="pLen">${n ? `From corner ${F.letter(n - 1)}: ${fmtLen(side)}` : ''}</b></p>` : `<p class="hint">Move the map until the ${line ? 'cross is on the spot' : 'object is where it should be'}. On a computer you can also click the spot.</p>`}
      <div class="actions"><button class="btn primary big span" id="pHere">${mark ? 'Mark this corner' : line ? 'Add this point' : 'Place here'}</button>
        ${line && t.max !== 2 && n >= need ? `<button class="btn ${t.geom === 'line' ? '' : 'ok span'}" id="pEnd">${mark ? `Finish (${n} corners)` : `Finish (${n} points)`}</button>${t.geom === 'line' && n >= 3 ? '<button class="btn" id="pJoin">Join to first point</button>' : ''}` : ''}
        <button class="btn" id="pGps">${t.geom === 'rect' ? 'Use GPS at a corner' : 'Use GPS where I stand'}</button>
        ${line ? `<button class="btn" id="pUndo" ${n > (draft.host || draft.from ? 1 : 0) ? '' : 'disabled'}>Undo point</button>` : '<button class="btn" id="pTape">Tape from 2 corners</button>'}</div>
      ${t.geom === 'rect' ? '<p class="hint" style="margin:10px 0 0">For a small building, tape from two corners is much more exact than GPS.</p>' : ''}`;
    $('pCancel').onclick = async () => {
      if (line && n >= need) { const a = await modal('<h3>Keep what you have drawn?</h3>', [{ label: 'Throw away', value: 'no', cls: 'danger' }, { label: 'Keep it', value: 'yes', cls: 'primary' }]); if (a === 'yes') return commit(); }
      stopRec(); menu();
    };
    hereLabel();
    $('pHere').onclick = here;
    $('pGps').onclick = gpsHere;
    if ($('pTape')) $('pTape').onclick = async () => { const r = await tapeDialog(draft); if (r) { Object.assign(draft, r); commit(); } };
    if ($('pUndo')) $('pUndo').onclick = () => { draft.pts.pop(); placeSheet(); redraw(); };
    if ($('pEnd')) $('pEnd').onclick = () => commit();
    if ($('pJoin')) $('pJoin').onclick = () => commit(true);
  }
  function put(p, src, acc) {
    if (draft.pts) { draft.pts.push({ lat: p.lat, lon: p.lon }); if (src === 'gps') { draft.src = 'gps'; draft.acc = +Math.max(draft.acc || 0, acc).toFixed(1); } if (draft.pts.length === TYPES[draft.type].max) return commit(); placeSheet(); return redraw(); }
    Object.assign(draft, { lat: p.lat, lon: p.lon, src });
    if (src === 'gps') { draft.acc = +acc.toFixed(1); if (TYPES[draft.type].geom === 'rect') draft.at = 'k'; }
    commit();
  }
  // A last point set again on the first one is dropped, so the shape closes without a double point.
  function tidy(f, join) {
    const again = f.pts.length > 3 && G.inverse(f.pts[0].lat, f.pts[0].lon, f.pts.at(-1).lat, f.pts.at(-1).lon).s < (join ? 1 : .3);
    if (again) f.pts.pop();
    if (TYPES[f.type].geom === 'line' && (join || again) && f.pts.length > 2) f.closed = true;
  }
  async function commit(join = false) { stopRec(); const f = draft; if (f.pts && !f.host) tidy(f, join);
    if (f.host) { const h = find(f.host), more = f.pts.slice(1); if (h && more.length) { if (f.end === 'post') h.post = more; else h.pre = more.reverse(); F.settle(s.features, st); persist(); } return select(f.host); }
    if (WAY(f) && !f.from && !f.closed) F.joinLand(f, st, .5); if (f.type === 'mark' && !F.fitRect(f.pts)) return toast('These corners lie on one line. Undo one and mark it again.', 4000); draft = null; const g = named(f); s.features.push(g); persist(); select(g.id); if (g.type === 'bund') { if (vary) await heightsDialog(g); vary = false; await highSide(g); persist(); return select(g.id); } if (WAY(g)) { await anyStairs(g); F.settle(s.features, st); persist(); return select(g.id); } ask(g); }
  // An outline marked for a known use becomes that object at once.
  const named = f => { const as = f.as; delete f.as; return f.type === 'mark' && TYPES[as] && F.retype(f, as, st) || f; };

  function startGps() {
    if (off) return;
    if (s.practice) GPS.startSimulation(s.simCenter || st[0]); else GPS.startGPS();
    off = GPS.onFix(f => {
      if (!f) { if (GPS.gpsError()) toast(GPS.gpsError()); return; }
      recent.push(f); if (recent.length > 30) recent.shift();
      if (!me) me = L.marker([f.lat, f.lon], { interactive: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18] }) }).addTo(map);
      me.setLatLng([f.lat, f.lon]);
    });
  }
  function stopRec() { rec?.cancel(); rec = null; }
  async function gpsHere() {
    if (rec) return;
    const rect = TYPES[draft.type].geom === 'rect';
    if (rect && !await confirmBox('Stand at the front-left corner', 'Face the front of the building. Stand at its <b>left front corner, a,</b> and hold the phone still for 10 seconds.', 'I am there')) return;
    startGps(); if (mode !== 'place') return;
    const b = $('pGps'); b.disabled = true; b.textContent = 'Reading GPS…';
    rec = new GPS.Recorder({ seconds: 10, maxAcc: 60,
      onProgress: p => { if ($('pGps')) $('pGps').textContent = `Keep still… ${Math.max(0, Math.ceil(p.seconds - p.elapsed))} s`; },
      onDone: async r => { rec = null; if (mode !== 'place') return;
        const a = draft.pts?.length >= 3 && TYPES[draft.type].max !== 2 && draft.pts[0], d = a ? G.inverse(a.lat, a.lon, r.lat, r.lon).s : 1e9;
        if (d < Math.max(3, Math.min(10, r.acc)) && await confirmBox('Back at the first point?', `You are ${fmtLen(d)} from where you started. Join the last point to it and finish?`, 'Join and finish')) return commit(true);
        if (mode !== 'place') return; put(r, 'gps', r.acc); centreOn(r); toast(`Marked with GPS, ±${r.acc.toFixed(1)} m. Drag it if the picture shows it elsewhere.`, 4500); },
      onFail: m => { rec = null; toast(m, 4000); if (mode === 'place') placeSheet(); } });
  }

  // ---- Two taped distances from boundary corners ----
  async function tapeDialog(f) {
    const rect = typeOf(f).geom === 'rect', t0 = f.tie;
    const near = [...st].map(p => ({ p, d: G.quickDist(p, f.lat != null ? F.anchor(f, st) : focusLL()) })).sort((a, b) => a.d - b.d).map(x => x.p.id);
    const opt = v => st.map(p => `<option ${p.id === v ? 'selected' : ''}>${esc(p.id)}</option>`).join('');
    let out = null;
    const check = () => {
      const say = m => { $('xMsg').hidden = false; $('xMsg').textContent = m; return false; };
      const a = st.find(p => p.id === $('xA').value), b = st.find(p => p.id === $('xB').value), da = readTape('xDa'), db = readTape('xDb');
      if (a === b) return say('Pick two different corners.');
      if (!(da > 0) || !(db > 0)) return say('Enter both tape lengths.');
      const L1 = F.fromTies(a, b, da, db, 1), R1 = F.fromTies(a, b, da, db, -1);
      if (!L1) return say(`These lengths cannot meet: ${a.id} and ${b.id} are ${fmtLen(G.inverse(a.lat, a.lon, b.lat, b.lon).s)} apart. Check both.`);
      const il = F.isInside(L1, st), ir = F.isInside(R1, st), c = focusLL();
      const side = il !== ir ? (il ? 1 : -1) : G.quickDist(L1, c) <= G.quickDist(R1, c) ? 1 : -1, p = side > 0 ? L1 : R1;
      out = { tie: { a: a.id, b: b.id, da, db, side }, lat: p.lat, lon: p.lon, src: 'tape', ...(rect ? { at: 'k' } : {}) };
      return true;
    };
    const p = modal(`<h3>Tape from 2 corners</h3>
      <p>Measure from two boundary corners to ${rect ? `the <b>front-left corner</b> of the building${F.hasCorners(f) && !f.shape ? ` (corner <b>${f.mir ? 'b' : 'a'}</b>, left when you face its front)` : ' (left when you face its front)'}` : 'the middle of the object'}. Hold the tape level.</p>
      <div class="tie"><label>From corner<select id="xA">${opt(t0?.a || near[0])}</select></label><label>Tape length${lenInputs('xDa', t0?.da)}</label></div>
      <div class="tie"><label>From corner<select id="xB">${opt(t0?.b || near[1])}</select></label><label>Tape length${lenInputs('xDb', t0?.db)}</label></div>
      <div class="warnbox" id="xMsg" hidden></div>`, [{ label: 'Cancel', value: false }, { label: 'Place it', value: true, cls: 'primary', check }]);
    return await p ? out : null;
  }

  // ---- Where does it stand? Distances from its corners to at least two sides of the boundary ----
  function gapSketch(f, lines, hot) {
    const round = typeOf(f).geom === 'round', c = round ? Array.from({ length: 24 }, (_, i) => { const m = F.centre(f, st), r = F.dims(f).w / 2; return G.offsetLatLon(m.lat, m.lon, r * Math.cos(i * .2618), r * Math.sin(i * .2618)); }) : F.cornersOf(f, st), pl = G.localPlane(st), xy = p => { const u = pl.project(p.lat, p.lon); return [u.x, -u.y]; };
    const Q = c.map(xy), E = lines.map(l => [xy(l.from), xy(l.to)]), all = [...Q, ...E.flat()], xs = all.map(p => p[0]), ys = all.map(p => p[1]), W = 300, H = 200, m = 34, k = Math.min((W - 2 * m) / Math.max(2, Math.max(...xs) - Math.min(...xs)), (H - 2 * m) / Math.max(2, Math.max(...ys) - Math.min(...ys))), cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const at = ([x, y]) => [W / 2 + (x - cx) * k, H / 2 + (y - cy) * k], P = a => a.map(p => at(p).map(v => v.toFixed(1)).join(' ')).join('L'), mid = Q.reduce((a, p) => [a[0] + p[0] / Q.length, a[1] + p[1] / Q.length], [0, 0]), M = at(mid), seen = new Set();
    const text = (x, y, t, col, size) => `<text x="${Math.max(12, Math.min(W - 12, x)).toFixed(1)}" y="${Math.max(9, Math.min(H - 9, y)).toFixed(1)}" font-size="${size}" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${col}" stroke="#f4f7f6" stroke-width="3" paint-order="stroke">${esc(t)}</text>`;
    return `<svg class="plot-sketch gap-sketch" viewBox="0 0 ${W} ${H}" role="img" aria-label="The building and the sides of the boundary, with the distances to measure"><path d="M${P(G.outline(st).map(xy))}Z" fill="#e4f1e9" stroke="#c2413b" stroke-width="3" stroke-linejoin="round"/><path d="M${P(Q)}Z" fill="#cfdbe8" stroke="#1f4e79" stroke-width="2"/>
      ${E.map(([a, b], i) => { const p = at(a), q = at(b), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, x = (q[0] - p[0]) / L, y = (q[1] - p[1]) / L, h = [q[0] - x * 8, q[1] - y * 8]; return `<g stroke="${i === hot ? '#f08a00' : '#c21fb8'}" fill="none" stroke-width="${i === hot ? 4 : 2.4}"><path d="M${p.map(v => v.toFixed(1)).join(' ')}L${q.map(v => v.toFixed(1)).join(' ')}M${(h[0] - y * 5).toFixed(1)} ${(h[1] + x * 5).toFixed(1)}L${q.map(v => v.toFixed(1)).join(' ')}L${(h[0] + y * 5).toFixed(1)} ${(h[1] - x * 5).toFixed(1)}"/></g>`; }).join('')}
      ${lines.map((l, i) => { if (seen.has(l.side)) return ''; seen.add(l.side); const p = at(E[i][0]), q = at(E[i][1]), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return text(q[0] + (q[0] - p[0]) / L * 17, q[1] + (q[1] - p[1]) / L * 17, l.side, '#c2413b', 13); }).join('')}
      ${round || Q.length > 26 ? '' : Q.map((p, i) => { const [x, y] = at(p), dx = M[0] - x, dy = M[1] - y, L = Math.hypot(dx, dy) || 1; return text(x + dx / L * Math.min(11, L * .5), y + dy / L * Math.min(11, L * .5), F.letter(i), '#1f4e79', 13).replace(/#f4f7f6/, '#cfdbe8'); }).join('')}</svg>`;
  }
  async function gapDialog(f, fresh) {
    const round = typeOf(f).geom === 'round', name = f.name || typeOf(f).name, ways = st.map((p, i) => ({ id: p.id, name: `${p.id}–${st[(i + 1) % st.length].id}` })), pl = G.localPlane(st), xy = st.map(p => pl.project(p.lat, p.lon)), g0 = f.gaps || [];
    const pts = round ? [F.centre(f, st)] : F.cornersOf(f, st), Q = pts.map(p => pl.project(p.lat, p.lon)), C = { x: Q.reduce((a, p) => a + p.x, 0) / Q.length, y: Q.reduce((a, p) => a + p.y, 0) / Q.length };
    const far = (i, P = C) => { const a = xy[i], b = xy[(i + 1) % xy.length], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((P.x - a.x) * dx + (P.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(P.x - a.x - t * dx, P.y - a.y - t * dy); }, idx = id => ways.findIndex(w => w.id === id);
    // How far past the end of a side the spot straight across lies: there the tape cannot be held square to it (bent sides follow their curve)
    const past = (i, P) => { const a = xy[i], b = xy[(i + 1) % xy.length], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, u = ((P.x - a.x) * dx + (P.y - a.y) * dy) / L; return G.outline(st).filter(p => p.side === i).length > 1 ? 0 : Math.max(0, -u, u - L); }, open = i => Q.some(p => past(i, p) < .3) ? 0 : 1;
    const az = i => Math.atan2(xy[(i + 1) % xy.length].y - xy[i].y, xy[(i + 1) % xy.length].x - xy[i].x), order = ways.map((_, i) => i).sort((a, b) => open(a) - open(b) || far(a) - far(b)), used = [...new Set(g0.map(g => g.a))].filter(a => idx(a) >= 0), one = used[0] != null ? idx(used[0]) : order[0], two = used[1] != null ? idx(used[1]) : order.find(i => i !== one && Math.abs(Math.sin(az(i) - az(one))) > .5) ?? order.find(i => i !== one);
    // The corner closest to a side, and the next one along it
    const pair = i => { const u = az(i), run = p => p.x * Math.cos(u) + p.y * Math.sin(u), o = Q.map((p, k) => k).sort((a, b) => far(i, Q[a]) - far(i, Q[b])), span = Math.max(...Q.map(run)) - Math.min(...Q.map(run)); return [o[0], o.find(k => Math.abs(run(Q[k]) - run(Q[o[0]])) > span * .4) ?? o[1]].sort((a, b) => a - b); };
    const nearest = i => Q.map((p, k) => k).sort((a, b) => far(i, Q[a]) - far(i, Q[b]))[0];
    const opt = v => ways.map((w, i) => `<option value="${esc(w.id)}" ${i === v ? 'selected' : ''}>${esc(w.name)}</option>`).join(''), cor = v => pts.map((_, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${F.letter(i)}</option>`).join('');
    const of = (i, k) => g0.filter(g => idx(g.a) === i)[k], p1 = pair(one), p2 = [nearest(two), ...pair(two)].filter((c, i, q) => q.indexOf(c) === i), rows = [{ k: 'G1', s: 'gA', g: of(one, 0), c: p1[0] }, ...(round ? [] : [{ k: 'G2', s: 'gA', g: of(one, 1), c: p1[1] }]), { k: 'G3', s: 'gB', g: of(two, 0), c: p2[0] }, ...(!round && of(two, 1) ? [{ k: 'G4', s: 'gB', g: of(two, 1), c: p2[1] }] : [])];
    const row = r => `<div class="side-in gap-in" data-row="${r.k}">${round ? '<span><b>Its wall</b></span>' : `<select data-c="${r.k}" aria-label="Corner">${cor(r.g?.c ?? r.c)}</select>`}${lenInputs(r.k, r.g?.d)}</div>`;
    let out = null, asked = ''; const say = m => { $('xMsg').hidden = !m; $('xMsg').textContent = m || ''; if (m) $('xMsg').scrollIntoView({ block: 'nearest' }); return false; };
    const read = () => rows.map(r => ({ ...(round ? {} : { c: +document.querySelector(`[data-c="${r.k}"]`).value }), a: $(r.s).value, d: readTape(r.k), k: r.k }));
    const solve = gaps => { if (!round) return F.placeByCorners(f, gaps, st); const r = F.fromGaps(f, gaps, st); return r && { off: r.off, set: { lat: r.p.lat, lon: r.p.lon }, moved: G.quickDist(r.p, F.centre(f, st)) }; };
    const show = hot => { const all = read(), gaps = all.filter(g => g.d > 0).map(({ k, ...g }) => g); let g = f; if (gaps.length) try { const r = solve(gaps); if (r && r.off < .1) g = { ...f, gaps: null, tie: null, ...r.set }; } catch {}
      const lines = all.map(({ k, ...x }) => F.gapLines(g, st, [x])[0]).filter(Boolean); $('xPic').innerHTML = gapSketch(g, lines, hot); };
    const check = () => {
      const all = read(); if (all.some(g => Number.isNaN(g.d))) return say('Enter numbers only.'); const gaps = all.filter(g => g.d > 0).map(({ k, ...g }) => g), sides = new Set(gaps.map(g => g.a));
      if ($('gA').value === $('gB').value) return say('Pick two different sides of the boundary.');
      if (!gaps.length) return say('Enter the distances first.');
      if (sides.size < 2) return say(`One side is not enough: it could still slide along that side. Measure to side ${ways[idx([$('gA').value, $('gB').value].find(a => !sides.has(a)))].name} too.`);
      if (new Set(gaps.map(g => g.a + g.c)).size < gaps.length) return say('The same corner is measured twice to one side. Pick two different corners.');
      const u = [...sides].map(idx); if (u.length === 2 && Math.abs(Math.sin(az(u[0]) - az(u[1]))) < .17) return say('These two sides run in the same direction, so the place along them stays open. Pick a side that meets the first one at a corner.');
      const r = solve(gaps); if (!r || r.off > .05) return say(round ? 'These two distances do not fit together. Check both, and the size.' : 'These distances do not fit this building. The two corners cannot differ more than the wall between them is long. Check the letters, the lengths, and feet and inches.');
      const g = { ...f, tie: null, gaps: null, ...r.set }, key = JSON.stringify(gaps); if (!F.isInside(F.centre ? (round || f.pts ? (f.pts ? g.pts[0] : F.centre(g, st)) : F.centre(g, st)) : f, st)) return say('This would put it outside the boundary. Check the sides and the distances.');
      if (asked !== key) { asked = key; const w = [], C2 = (round ? [F.centre(g, st)] : F.cornersOf(g, st)).map(p => pl.project(p.lat, p.lon)), out2 = gaps.find(x => past(idx(x.a), C2[x.c ?? 0]) > .5); if (out2) w.push(`Straight across from ${round ? 'it' : `corner ${F.letter(out2.c)}`} is past the end of side ${ways[idx(out2.a)].name}, so it is hard to measure there. Better pick another side.`); if (r.moved > 12) w.push(`This moves it ${fmtLen(r.moved)} from where you marked it.`); if (Math.abs(r.turn || 0) > 25) w.push(`This turns it by ${Math.round(Math.abs(r.turn))}°.`); if (w.length) return say(`${w.join(' ')} Check the letters and sides. If it is right, tap Place it again.`); }
      out = { gaps, src: 'tape', ...r.set }; return true;
    };
    const p = modal(`<h3>${esc(name)}: distance to the boundary</h3><p>Measure straight across to <b>at least 2 sides</b>, square to the boundary.${round ? '' : ' Two corners to the first side also show which way it stands.'}</p><div id="xPic"></div>
      <label class="side-of">To side<select id="gA">${opt(one)}</select></label>${round ? '' : '<div class="lbl">From corner</div>'}<div class="side-list">${rows.filter(r => r.s === 'gA').map(row).join('')}</div>
      <label class="side-of">To second side<select id="gB">${opt(two)}</select></label>${round ? '' : '<div class="lbl">From corner</div>'}<div class="side-list">${rows.filter(r => r.s === 'gB').map(row).join('')}</div>
      <p class="hint">The distance is to the surveyed line. If you measure from the inner face of a compound wall and the line is on its outer face, add the thickness of the wall.</p>
      <div class="warnbox" id="xMsg" hidden></div>`, [{ label: fresh ? 'Later' : 'Cancel', value: false }, { label: 'Place it', value: true, cls: 'primary', check }]);
    show(); rows.forEach((r, i) => document.querySelectorAll(`[data-row="${r.k}"] input, [data-row="${r.k}"] select`).forEach(x => { x.onfocus = () => show(i); x.oninput = () => { say(''); show(i); }; }));
    [['gA', one], ['gB', two]].forEach(([id]) => { $(id).onchange = () => { if (!round) { const v = idx($(id).value), q = id === 'gA' ? pair(v) : [nearest(v), ...pair(v)].filter((c, i, w) => w.indexOf(c) === i); rows.filter(r => r.s === id).forEach((r, i) => { document.querySelector(`[data-c="${r.k}"]`).value = q[i]; }); } say(''); show(); }; });
    if (!await p) return null; return out;
  }
  async function placeIt(f, fresh) { const r = await gapDialog(f, fresh); if (!r) return; delete f.acc; delete f.tie; Object.assign(f, r); F.settle(s.features, st); persist(); select(f.id); centreOn(f.pts ? f.pts[0] : F.centre(f, st)); redraw(); toast('Placed by the measured distances'); }
  // A new object: first its tape lengths, then where it stands
  const PLACED = ['rtank', 'well', 'bore', 'gazebo'];
  async function ask(g) { if (F.hasCorners(g)) await measure(g, true); if (!g.tie && (F.hasCorners(g) || PLACED.includes(g.type)) && find(g.id)) await placeIt(g, true); }

  // ---- Sheet: what is this? ----
  function choose(id) {
    const f = find(id), fresh = f.type === 'mark', r = f.pts ? F.fitRect(f.pts) : F.dims(f), spot = focusLL();
    mode = 'edit'; sel = id; draft = null; let tab = fresh ? 'build' : typeOf(f).cat;
    const paint = () => {
      const fits = Object.entries(TYPES).filter(([k, t]) => t.cat === tab && t.geom !== 'line' && k !== f.type);
      sheet().innerHTML = `<div class="sheet-head"><div><div class="step-t">What is this?</div><div class="hint" style="margin:2px 0 0">${r ? `Marked size ${fmtLen(r.w)} × ${fmtLen(r.l)}` : ''}</div></div><button class="btn sm" id="cLater">${fresh ? 'Decide later' : 'Back'}</button></div>
        <div class="seg">${Object.entries(CATS).map(([k, n]) => `<button aria-selected="${k === tab}" data-cat="${k}">${n}</button>`).join('')}</div>
        <div class="obj-grid">${fits.map(([k, t]) => `<button data-as="${k}">${iconSVG(k, 46)}<span>${t.name}</span></button>`).join('')}</div>
        ${fresh ? '<div class="actions"><button class="btn danger span" id="cDel">Delete this outline</button></div>' : ''}`;
      sheet().querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { tab = b.dataset.cat; paint(); });
      sheet().querySelectorAll('[data-as]').forEach(b => b.onclick = async () => {
        const as = b.dataset.as === 'tree' ? await whichTree() : { type: b.dataset.as }; if (!as) return;
        const g = F.retype(f, as.type, st); if (!g) return toast('This outline is too thin. Drag its corners apart first.');
        if (as.like) { g.name = as.like.name; g.look = as.like.look; }
        s.features[s.features.indexOf(f)] = g; persist(); select(id); if (fresh) ask(g);
      });
      $('cLater').onclick = () => fresh ? menu() : select(id);
      if ($('cDel')) $('cDel').onclick = async () => { if (!await confirmBox('Delete this outline?', 'Its marked corners will be removed from the plan.', 'Delete', 'danger')) return; s.features = s.features.filter(x => x.id !== id && x.of?.id !== id); persist(); menu(); };
    };
    paint(); sheet().scrollTop = 0; centreOn(spot); redraw();
  }

  // ---- Sheet: edit ----
  function select(id) {
    const f = find(id); if (!f) return menu();
    if (f.type === 'mark') return choose(id);
    const spot = focusLL(); mode = 'edit'; sel = id; draft = null;
    const t = typeOf(f), [o] = F.describe({ features: [f], stations: st }), row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    let info = ''; const lu = inFt(f) ? 'ft' : undefined, fl = lu ? fmtFt : fmtLen;
    if (o.set) info = row(o.set.inside ? 'To boundary' : 'Outside or on boundary', `${fmtLen(o.set.d)} (${esc(o.set.side)})`);
    if (f.src === 'gps') info += row('Placed by GPS', `±${f.acc} m`); else if (f.gaps) info += row('Measured to', F.gapLines(f, st).map(g => `${g.corner ? `${g.corner} to ` : ''}${esc(g.side)}: ${fmtLen(g.d)}`).join('<br>')); else if (f.tie) info += row('Taped from', `${esc(f.tie.a)} and ${esc(f.tie.b)}`);
    if (o.side) info += row('On side', `${esc(o.side)}, ${fmtLen(f.on.at)} from ${esc(f.on.a)}`) + row('Width', fmtLen(f.on.w)); else if (o.length) info += row(t.geom === 'poly' ? 'Around' : 'Length', fl(o.length));
    if (o.along) info += row('Beside', `${esc(o.along)}, ${{ out: 'outside', in: 'inside', on: 'on the line' }[f.along.where]}`);
    if (o.meets) info += row('Meets the land', `${esc(o.meets)}, ${fl(f.meet.at)} from ${esc(f.meet.a)}`);
    if (f.src === 'walk') info += row('Walked with GPS', accFt(f.acc));
    if (f.n) info += row('Steps', `${f.n}${o.drop ? `, ${fl(o.drop)} high in all` : ''}`);
    if (o.heights && !o.heights.same) info += row('Height', highText(o.heights));
    if (f.from) info += row('Starts at', esc(find(f.from)?.name || 'the gate'));
    if (o.area) info += row('Size', `${G.fmtNum(o.area / G.FT ** 2, 0)} sq ft`);
    if (o.grade) info += row('Steepness', `${o.grade.toFixed(1)}%, 1 in ${(100 / o.grade).toFixed(1)}`);
    sheet().innerHTML = `<div class="sheet-head"><div class="obj-title">${iconSVG(lookOf(f), 40)}<input id="eN" value="${esc(f.name || '')}" placeholder="${esc(t.name)}" aria-label="Name"></div><button class="btn sm danger trash" id="eDel" aria-label="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg></button><button class="btn primary sm" id="eOk">OK</button></div>
      ${o.sides && (o.sides.length > 4 || t.geom === 'poly' || f.shape || f.tapes) ? `<div class="sides">${sideRows(o)}</div>` : ''}${o.sides ? `<button class="btn primary wide" id="eAbc" style="margin-bottom:8px">${f.tapes ? 'Change tape lengths' : 'Enter tape lengths a, b, c'}</button>` : ''}
      ${t.geom === 'rect' ? `${f.shape || f.tapes ? '' : `<div class="tie even"><label>${o.sides ? 'a–b, front' : 'Front width'}${lenInputs('eW', F.dims(f).w)}</label><label>${o.sides ? 'b–c, side' : 'Depth'}${lenInputs('eL', F.dims(f).l)}</label></div>`}
        <div class="lbl">Front faces <b id="eDeg">${Math.round(f.rot ?? 180)}°</b></div><div class="faces">${FACES.map(([n, a]) => `<button data-face="${a}" class="${Math.round(f.rot ?? 180) === a ? 'on' : ''}">${n}</button>`).join('')}</div>
        <input type="range" id="eR" min="0" max="359" step="1" value="${Math.round(f.rot ?? 180)}" aria-label="Turn">
        <label class="inline">Line up with side<select id="eA"><option value="">Choose</option>${st.map((p, i) => `<option value="${i}">${esc(p.id)}–${esc(st[(i + 1) % st.length].id)}</option>`).join('')}</select></label>`
      : t.geom === 'round' ? `<label>${t.size || 'Width of the leaves (spread)'}${lenInputs('eW', F.dims(f).w)}</label>${ROUND_TAPE.includes(f.type) ? `<label>Or tape around it${lenInputs('eC', F.dims(f).w * Math.PI)}</label>` : ''}`
      : t.w ? `<label>Width of the ${t.name.toLowerCase()}, if measured${lenInputs('eW', f.w, lu)}</label>${f.type === 'steps' && !f.of ? `<div class="tie even"><label>How many steps<input id="eSn" type="number" inputmode="numeric" min="0" value="${f.n || ''}"></label><label>Height of one${lenInputs('eSr', f.rise, lu)}</label></div>` : ''}
        ${BENDS.includes(f.type) && !f.along && f.pts.length > 2 ? `<label class="check"><input type="checkbox" id="eSm" ${f.smooth ? 'checked' : ''}> Draw the bends smooth</label>` : ''}
        ${f.type === 'bund' ? `${f.hs ? '' : `<label>Height${lenInputs('eSr', f.rise, 'ft')}</label>`}<button class="btn ${f.hs ? 'primary' : ''} wide" id="eHs">${f.hs ? 'Change the heights' : 'Height changes along the line'}</button>${f.hs ? '<button class="btn wide" id="eH1" style="margin-top:8px">Use one height all along</button>' : ''}<label>Which side is higher?<select id="eHi"><option value="">Same level on both sides</option>${Object.entries(highNames(f)).map(([k, n]) => `<option value="${k}" ${f.high === k ? 'selected' : ''}>The ${n} side</option>`).join('')}</select></label>` : ''}
        ${WAY(f) ? '<button class="btn primary wide" id="eSteps">Add steps on this path</button>' : f.of && find(f.of.id) ? '<button class="btn primary wide" id="eSteps">Change place or number</button>' : ''}
        ${f.along ? `<div class="btn-grid"><button class="btn primary span" id="eTr">Change corners, depth or flow</button>${['pre', 'post'].map(k => f[k]?.length ? `<button class="btn" data-less="${k}">Remove the part past ${esc(k === 'pre' ? f.along.a : f.along.b)}</button>` : `<button class="btn" data-on="${k}">It goes on past ${esc(k === 'pre' ? f.along.a : f.along.b)}</button>`).join('')}</div>` : f.type === 'trench' ? '<button class="btn wide" id="eFl">Turn the flow around</button>' : ''}`
      : f.type === 'gate' ? '<div class="btn-grid"><button class="btn primary" id="eGate">Change place or width</button><button class="btn" id="eWay">Add road or path to it</button></div>'
      : f.type === 'slope' ? `<label>Height drop from top to bottom, if measured${lenInputs('eF', f.fall)}</label>` : ''}
      <div class="warnbox" id="eWarn" hidden></div>
      <div class="facts">${info}</div>
      <p class="hint">${f.along ? 'It stays beside the boundary, also when the corners are corrected.' : f.of ? 'The steps stay on their path.' : `Drag ${f.type === 'gate' ? 'a round handle along the boundary' : f.pts ? 'the round handles' : 'it on the map'} to move it.`}</p>
      ${f.pts && !o.sides ? '' : `<button class="btn wide" id="eGap" style="margin-bottom:8px">${f.gaps ? 'Change distances to the boundary' : 'Distance to the boundary, 2 sides'}</button>${f.gaps ? `<label class="check" style="margin:0 0 10px"><input type="checkbox" id="eLines" ${f.hideGaps ? '' : 'checked'}> Show these distances on the plan and PDF</label>` : ''}`}
      <div class="actions three">${f.pts ? '' : `<button class="btn" id="eTape">${f.tie ? 'Change tape' : 'Tape it'}</button>`}${f.tie ? '<button class="btn" id="eFlip">Other side</button>' : ''}${f.type === 'slope' ? '<button class="btn" id="eRev">Reverse</button>' : ''}
        ${t.geom === 'line' && t.max !== 2 && f.pts.length > 2 && !f.along && !f.of && !f.meet && !f.from && !['steps', 'trench'].includes(f.type) ? `<button class="btn" id="eJoin">${f.closed ? 'Open the ends' : 'Join the ends'}</button>` : ''}${t.geom === 'line' && !f.closed ? '' : '<button class="btn" id="eAs">Change type</button>'}<button class="btn" id="eMore">Add another</button></div>`;
    if (sheet().querySelector('.len-in[data-free]')) sheet().querySelector('.sheet-head').insertAdjacentHTML('afterend', unitSeg());
    const upd = fn => { fn(); persist(); select(id); };
    $('eOk').onclick = () => { document.activeElement?.blur(); menu(); };
    $('eN').onchange = e => {
      const n = e.target.value.trim(); if (f.type !== 'tree') { f.name = n; return persist(); }
      if (!treeKey(n)) { delete f.name; delete f.look; } else if (treeKey(n) === treeKey(f.name) && f.look >= 0) f.name = n;
      else { delete f.look; delete f.name; const t = treeOf(n); f.type = t.type; if (t.like) { f.name = t.like.name; f.look = t.like.look; } }
      persist(); redraw(); e.target.value = f.name || ''; const pic = sheet().querySelector('.obj-title svg'); if (pic) pic.outerHTML = iconSVG(lookOf(f), 40);
      if (f.type !== 'tree') setTimeout(() => { if (mode === 'edit' && sel === f.id) select(f.id); }, 300);      // after a tap on a button has gone through
    };
    const len = (key, fn) => sheet().querySelectorAll(`[data-len="${key}"]`).forEach(i => i.onchange = () => {
      const v = readTape(key, lu); if (!(v >= 0)) return toast('Enter a number.'); fn(v); persist(); redraw(); facts(f); });
    if (t.geom === 'rect') {
      const one = (k, v) => { if (!(v > 0)) return; if (o.sides) F.applyTapes(f, { ...f.tapes, [k]: v }, st), F.settle(s.features, st); else f[k ? 'l' : 'w'] = v; };
      len('eW', v => one(0, v)); len('eL', v => one(1, v));
      const turn = a => { if (f.gaps?.[0]?.c != null) f.gaps = f.gaps.filter((g, i, q) => q.findIndex(x => x.a === g.a) === i);      // turned by hand: one distance for each side stays
        f.rot = Math.round(G.norm360(a) * 10) / 10; $('eDeg').textContent = Math.round(f.rot) + '°'; $('eR').value = f.rot;
        sheet().querySelectorAll('[data-face]').forEach(b => b.classList.toggle('on', +b.dataset.face === Math.round(f.rot))); F.settle(s.features, st); redraw(); };
      sheet().querySelectorAll('[data-face]').forEach(b => b.onclick = () => { turn(+b.dataset.face); persist(); facts(f); });
      $('eR').oninput = e => turn(+e.target.value); $('eR').onchange = () => { persist(); facts(f); };
      // Lining up picks the direction closest to the present one, so the front does not jump around.
      $('eA').onchange = e => { if (e.target.value === '') return; const i = +e.target.value, a = st[i], b = st[(i + 1) % st.length], br = G.inverse(a.lat, a.lon, b.lat, b.lon).az1;
        const cur = f.rot ?? 180, best = [0, 90, 180, 270].map(k => G.norm360(br + k)).sort((x, y) => Math.abs((x - cur + 540) % 360 - 180) - Math.abs((y - cur + 540) % 360 - 180))[0]; turn(best); persist(); facts(f); };
    } else if (t.geom === 'round') { const other = (k, v) => { const b = lenInputs(k, v), h = document.createElement('div'); h.innerHTML = b; sheet().querySelectorAll(`[data-len="${k}"]`).forEach((i, j) => { i.value = h.querySelectorAll('input')[j].value; }); };
      len('eW', v => { if (v > 0) { f.d = v; delete f.marked; other('eC', v * Math.PI); } }); len('eC', v => { if (v > 0) { f.d = v / Math.PI; delete f.marked; other('eW', f.d); } }); }
    else if (t.w) { len('eW', v => { if (v > 0) f.w = v; else delete f.w; F.settle(s.features, st); }); len('eSr', v => { if (v > 0) f.rise = v; else delete f.rise; }); if ($('eSn')) $('eSn').onchange = e => { const v = Math.round(+e.target.value); upd(() => { if (v > 0) f.n = v; else delete f.n; }); }; }
    else if (f.type === 'slope') len('eF', v => { f.fall = v; });
    if ($('eHs')) $('eHs').onclick = async () => { if (await heightsDialog(f)) upd(() => {}); };
    if ($('eH1')) $('eH1').onclick = () => upd(() => { delete f.hs; });
    if ($('eHi')) $('eHi').onchange = e => { if (e.target.value) f.high = e.target.value; else delete f.high; persist(); redraw(); };
    if ($('eAbc')) $('eAbc').onclick = () => measure(f);
    if ($('eGate')) $('eGate').onclick = async () => { const g = await gateDialog(f.on, f.name); if (g) { f.on = g.on; if (g.name) f.name = g.name; else delete f.name; F.settle(s.features, st); upd(() => {}); centreOn(F.middle(f.pts)); } };
    if ($('eSm')) $('eSm').onchange = e => upd(() => { if (e.target.checked) f.smooth = true; else delete f.smooth; F.settle(s.features, st); });
    if ($('eSteps')) $('eSteps').onclick = async () => { const host = f.of ? find(f.of.id) : f, q = await stepsDialog(host, null, 0, f.of ? f : undefined); if (!q) return; if (f.of) s.features[s.features.indexOf(f)] = q; else s.features.push(q); F.settle(s.features, st); persist(); select(q.id); };
    if ($('eTr')) $('eTr').onclick = () => trench(f);
    if ($('eFl')) $('eFl').onclick = () => upd(() => f.pts.reverse());
    sheet().querySelectorAll('[data-on]').forEach(b => b.onclick = () => runOn(f, b.dataset.on)); sheet().querySelectorAll('[data-less]').forEach(b => b.onclick = () => upd(() => { delete f[b.dataset.less]; F.settle(s.features, st); }));
    if ($('eWay')) $('eWay').onclick = () => wayIn(f);
    if ($('eGap')) $('eGap').onclick = () => placeIt(f);
    if ($('eLines')) $('eLines').onchange = e => { if (e.target.checked) delete f.hideGaps; else f.hideGaps = true; persist(); redraw(); };
    if ($('eTape')) $('eTape').onclick = async () => { const r = await tapeDialog(f); if (r) { delete f.acc; delete f.gaps; upd(() => Object.assign(f, r)); centreOn(F.centre(f, st)); } };
    if ($('eFlip')) $('eFlip').onclick = () => upd(() => { f.tie.side *= -1; Object.assign(f, F.anchor(f, st)); });
    if ($('eRev')) $('eRev').onclick = () => upd(() => f.pts.reverse());
    if ($('eJoin')) $('eJoin').onclick = () => upd(() => { if (f.closed) delete f.closed; else tidy(f, true); });
    if ($('eAs')) $('eAs').onclick = () => choose(id);
    $('eMore').onclick = () => { if (f.type === 'gate') return addGate(); if (f.type === 'trench') return trench(); if (f.type === 'bund') { const { w, rise, hs } = f; start('bund', { w }); draft.rise = rise; vary = !!hs; return; } if (WAY(f)) return addWay(f.type); const { w, l, rot, d, shape } = f; start(f.type, JSON.parse(JSON.stringify({ w, l, rot, d, shape, ...(f.look >= 0 ? { name: f.name, look: f.look } : {}) }))); };
    $('eDel').onclick = async () => { if (!await confirmBox('Delete this object?', `${esc(f.name || t.name)}${s.features.some(x => x.of?.id === id) ? ' and the steps on it' : ''} will be removed from the plan.`, 'Delete', 'danger')) return; s.features = s.features.filter(x => x.id !== id && x.of?.id !== id); F.settle(s.features, st); persist(); menu(); };
    sheet().scrollTop = 0; centreOn(spot); redraw();
  }
  const sideRows = o => o.sides.slice(0, 30).map(x => `<div class="${x.how}"><b>${x.name}</b><span>${fmtLen(x.len)}</span><small>${{ tape: 'tape', opposite: 'opposite', marked: 'as marked', entered: '' }[x.how]}${x.diagonal ? ', across' : ''}</small></div>`).join('');
  function facts(f) {          // refresh the figures without rebuilding the inputs being typed in
    const box = sheet().querySelector('.facts'); if (!box) return;
    const [o] = F.describe({ features: [f], stations: st }), row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    box.innerHTML = (o.set ? row(o.set.inside ? 'To boundary' : 'Outside or on boundary', `${fmtLen(o.set.d)} (${esc(o.set.side)})`) : '') + (o.side ? row('On side', `${esc(o.side)}, ${fmtLen(f.on.at)} from ${esc(f.on.a)}`) + row('Width', fmtLen(f.on.w)) : o.length ? row('Length', (inFt(f) ? fmtFt : fmtLen)(o.length)) : '') +
      (o.area ? row('Size', `${G.fmtNum(o.area / G.FT ** 2, 0)} sq ft`) : '') + (o.grade ? row('Steepness', `${o.grade.toFixed(1)}%, 1 in ${(100 / o.grade).toFixed(1)}`) : '');
  }

  return {
    open(survey, done, todo) {
      s = survey; s.features = s.features || []; st = stationsOf(s); F.settle(s.features, st); onDone = done; recent = [];
      if (!map) {
        map = makeMap('mapObjects', { zoomControl: false }); L.control.zoom({ position: 'topleft' }).addTo(map);
        base = L.layerGroup().addTo(map); group = L.layerGroup().addTo(map);
        map.on('zoomend', () => redraw()); map.on('resize', () => ghost());
        map.on('move', () => { hereLabel(); const e = $('pLen'), q = draft?.pts?.at(-1); if (e && q) { const c = focusLL(); e.textContent = `From corner ${F.letter(draft.pts.length - 1)}: ${fmtLen(G.inverse(q.lat, q.lon, c.lat, c.lon).s)}`; live?.setLatLngs([[q.lat, q.lon], [c.lat, c.lon]]); } });
        map.on('click', e => { if (mode === 'place') centreOn({ lat: e.latlng.lat, lon: e.latlng.lng }); else if (mode === 'edit') menu(); });
        // More below: shows that the panel goes on, and scrolls it with a tap.
        const el = sheet(), more = $('objMore'), see = () => { more.hidden = mode !== 'menu' || el.scrollHeight - el.clientHeight - el.scrollTop < 24; };
        el.addEventListener('scroll', see, { passive: true }); new MutationObserver(see).observe(el, { childList: true }); map.on('resize', see);
        more.onclick = () => el.scrollBy({ top: el.clientHeight * .7, behavior: 'smooth' });
        for (const k of ['touchstart', 'touchmove']) el.addEventListener(k, e => e.stopPropagation(), { passive: true });   // the map must never see swipes made on the panel
        document.addEventListener('tapeunit', () => { if (mode === 'edit' && sel && $('modal').hidden && !$('v-objects')?.hidden) select(sel); });
        $('objLocate').onclick = () => { startGps(); const f = recent.at(-1); if (f) centreOn(f, Math.max(19, map.getZoom())); else toast('Finding your position…'); };
      }
      map.setView(ringOf()[0], 18, { animate: false }); map.invalidateSize({ animate: false }); menu(); fit(); redraw();
      ({ way: () => addWay(), trench: () => trench(), bund: () => addBund(), stairs: () => addStairs(), next: neighbours })[todo]?.();
    },
    close() { stopRec(); if (trk) { if (trk.fixes.length > 4) { trk.steps.forEach(x => { x.j ??= trk.fixes.length - 1; }); const f = saveWalk(); if (f) flights.forEach(x => s.features.push(flight(f, x))); flights = []; F.settle(s.features, st); persist(); } else endWalk(); }
      if (mode === 'place' && draft?.host) { if (draft.pts.length > 1) commit(); }
      else if (mode === 'place' && draft?.pts?.length >= (TYPES[draft.type].geom === 'line' ? 2 : 3) && (draft.type !== 'mark' || F.fitRect(draft.pts))) { tidy(draft, false); s.features.push(named(draft)); persist(); }   // leaving the page keeps the drawing
      draft = null; off?.(); off = null; me?.remove(); me = null; GPS.stopGPS(); mode = 'menu'; },
  };
}
