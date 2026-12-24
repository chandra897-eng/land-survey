// "Add to the plan" screen: place houses, temples, trees, slopes and lines on the surveyed land.
import * as G from './geo.js';
import * as GPS from './gps.js';
import * as F from './features.js';
import { CATS, TYPES, typeOf, drawSymbol, iconSVG, lettering } from './symbols.js';

const esc0 = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const $ = id => document.getElementById(id);
const FACES = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
const metresPerPx = (lat, z) => 156543.03392804097 * Math.cos(lat * Math.PI / 180) / 2 ** z;

// Draws every object of a survey into a Leaflet layer group. Reused by the result map.
export function drawFeatures(map, group, survey, { selected, draggable = false, onPick, onMove, onVertex } = {}) {
  group.clearLayers();
  const z = map.getZoom(), marks = {};
  if (survey.ground === 'grass') L.polygon(G.outline(survey.stations).map(p => [p.lat, p.lon]), { stroke: false, fillOpacity: .62, className: 'grass-fill', interactive: false }).addTo(group);
  const tag = (p, f, dy) => { if (z >= 18) L.marker([p.lat, p.lon], { interactive: false, zIndexOffset: 300, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="obj-tag" style="top:${dy}px">${esc0(lettering(f))}</div>` }) }).addTo(group); };
  [...(survey.features || [])].sort((a, b) => (a.type === 'gate') - (b.type === 'gate')).forEach(f => {
    const t = TYPES[f.type]; if (!t) return;
    const sel = f.id === selected, pick = onPick ? () => onPick(f.id) : null;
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
      else if (f.type === 'gate') { add({ color: '#fff', weight: 9, lineCap: 'butt' }); add({ color: '#0b6b50', weight: 4, lineCap: 'butt' }); f.pts.forEach(p => L.circleMarker([p.lat, p.lon], { radius: 4.5, color: '#fff', weight: 1.5, fillColor: t.color, fillOpacity: 1, interactive: false }).addTo(group)); }
      else if (f.type === 'power') { add({ color: '#fff', weight: 5 }); add({ color: t.color, weight: 3, dashArray: '10 5' }); }
      else if (f.type === 'fence') { add({ color: '#fff', weight: 4 }); add({ color: t.color, weight: 3, dashArray: '2 7' }); }
      else if (f.type === 'slope') {
        add({ color: '#fff', weight: 6 }); add({ color: t.color, weight: 3.5 });
        const e = f.pts.at(-1), s0 = f.pts[0], b = G.quickBearing(s0, e);
        L.marker([e.lat, e.lon], { interactive: false, icon: L.divIcon({ className: '', iconSize: [22, 22], html: `<svg width="22" height="22" viewBox="-11 -11 22 22" style="transform:rotate(${b}deg)"><path d="M0 -4L7 9H-7Z" fill="${t.color}" stroke="#fff" stroke-width="1.5"/></svg>` }) }).addTo(group);
      } else { add({ color: '#fff', weight: 6 }); add({ color: t.color, weight: 4 }); }
      if (f.type === 'mark' && !f.name) tag({ lat: f.pts.reduce((a, p) => a + p.lat, 0) / f.pts.length, lon: f.pts.reduce((a, p) => a + p.lon, 0) / f.pts.length }, { type: 'mark', name: 'Tap to choose' }, -8);
      else tag(t.geom === 'poly' ? { lat: f.pts.reduce((a, p) => a + p.lat, 0) / f.pts.length, lon: f.pts.reduce((a, p) => a + p.lon, 0) / f.pts.length } : { lat: (f.pts[0].lat + f.pts[1].lat) / 2, lon: (f.pts[0].lon + f.pts[1].lon) / 2 }, f, 8);
      if (pick) add({ color: '#000', weight: 28, opacity: 0, fill: false });                    // wide strip, easy to tap with a finger
      if (sel && onVertex) f.pts.forEach((p, i) => {
        L.marker([p.lat, p.lon], { draggable: true, zIndexOffset: 900, icon: L.divIcon({ className: '', iconSize: [30, 30], html: '<div class="vtx"></div>' }) }).addTo(group)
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
      icon: L.divIcon({ className: 'obj', iconSize: [px, px], html: `<svg width="${px}" height="${px}" viewBox="${-vb / 2} ${-vb / 2} ${vb} ${vb}"><g transform="rotate(${rot})">${halo}${drawSymbol(f.type, w, l, f.shape)}${dot}</g></svg>` }) }).addTo(group);
    tag(c, f, (t.geom === 'rect' ? Math.max(...F.footprint(f, survey.stations).map(p => (c.lat - p.lat) * 110600)) : l / 2) / mpp * k + 4);
    if (pick) m.on('click', pick);
    if (draggable && sel) m.on('dragend', e => { const q = e.target.getLatLng(); onMove(f.id, { lat: q.lat, lon: q.lng }); });
    marks[f.id] = m;
  });
  return marks;
}

export function createObjectsUI({ makeMap, modal, confirmBox, toast, esc, save, stationsOf, fmtLen, unit, readTape, lenInputs }) {
  let map, group, base, me, live = null, s, st, mode, cat = 'build', sel = null, draft = null, onDone, off = null, rec = null, recent = [], ghostZoom;
  const sheet = () => $('objSheet');
  const ringOf = () => G.outline(st).map(p => [p.lat, p.lon]);
  const find = id => s.features.find(f => f.id === id);
  const persist = () => save(s);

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
  function fit() {
    const b = L.latLngBounds(ringOf()), m = $('mapObjects').getBoundingClientRect(), p = sheet().getBoundingClientRect(), side = p.width < m.width - 40;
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
    warn(); drawFeatures(map, group, { ...s, stations: st }, { selected: sel, draggable: mode !== 'place', onPick: mode === 'place' ? null : id => select(id),
      onMove: (id, c) => { const f = find(id), a = F.anchorFromCentre(f, c); delete f.tie; delete f.gaps; f.lat = a.lat; f.lon = a.lon; delete f.acc; f.src = 'map'; persist(); select(id); },
      onVertex: (id, i, p) => { const f = find(id); if (f.type === 'gate' && f.on) { const o = F.onBoundary(p, st), L = F.sideLength(o.a, st); f.on = { a: o.a, w: f.on.w, at: Math.max(0, Math.min(L - f.on.w, o.at - (i ? f.on.w : 0))) }; } else { if (!i) delete f.from; f.pts[i] = p; } F.settle(s.features, st); persist(); select(id); } });
    if (draft?.pts?.length) {
      const c = TYPES[draft.type].color;
      L.polyline(draft.pts.map(p => [p.lat, p.lon]), { color: '#fff', weight: 6, interactive: false }).addTo(group);
      L.polyline(draft.pts.map(p => [p.lat, p.lon]), { color: c, weight: 4, interactive: false }).addTo(group);
      draft.pts.forEach(p => L.marker([p.lat, p.lon], { interactive: false, icon: L.divIcon({ className: '', iconSize: [30, 30], html: '<div class="vtx"></div>' }) }).addTo(group));
    }
    live = null; if (mode === 'place' && draft?.pts?.length) { const q = draft.pts.at(-1), c = focusLL(); live = L.polyline([[q.lat, q.lon], [c.lat, c.lon]], { color: '#ffd400', weight: 2.5, dashArray: '5 6', interactive: false }).addTo(group); }
    ghost();
  }
  function ghost() {
    const g = $('objGhost'); g.hidden = mode !== 'place'; if (g.hidden) return;
    const p = focusPx(), t = TYPES[draft.type]; g.style.left = p.x + 'px'; g.style.top = p.y + 'px';
    if (t.geom === 'line' || t.geom === 'poly') { $('objGhostSym').innerHTML = ''; return; }
    const { w, l } = F.dims(draft), mpp = metresPerPx(focusLL().lat, map.getZoom()), px = Math.max(34, Math.hypot(w, l) * 1.16 / mpp), vb = Math.max(w, l) / mpp < 24 ? Math.hypot(w, l) * 1.16 : px * mpp;
    $('objGhostSym').innerHTML = `<svg width="${px}" height="${px}" viewBox="${-vb / 2} ${-vb / 2} ${vb} ${vb}"><g transform="rotate(${t.geom === 'rect' ? (draft.rot ?? 180) - 180 : 0})">${drawSymbol(draft.type, w, l, draft.shape)}</g></svg>`;
  }

  // ---- Sheet: menu ----
  function menu() {
    const spot = focusLL(); mode = 'menu'; sel = null; draft = null;
    const list = s.features;
    sheet().innerHTML = `<div class="sheet-head"><div><div class="step-k">After the boundary</div><div class="step-t">Add to the plan</div></div><button class="btn sm" id="oDone">Done</button></div>
      <div class="btn-grid"><button class="btn primary big" id="oMark">Mark a building</button><button class="btn big" id="oGate">Add a gate</button></div>
      <p class="hint" style="margin:8px 0 12px">Mark the corners of a house, pool or lawn, then choose what it is. The picture takes the size and shape you marked. For a gate, give the side and its distance from a corner, then add the road that leads to it. For trees, or to type a size, pick from below.</p>
      <div class="seg" role="tablist">${Object.entries(CATS).map(([k, n]) => `<button role="tab" aria-selected="${k === cat}" data-cat="${k}">${n}</button>`).join('')}</div>
      <div class="obj-grid">${Object.entries(TYPES).filter(([, t]) => t.cat === cat).map(([k, t]) => `<button data-type="${k}">${iconSVG(k, 46)}<span>${t.name}</span></button>`).join('')}</div>
      ${s.ground === 'grass' ? `<h2 class="sec">Ground</h2><div class="obj-list"><button id="oGround">${iconSVG('lawn', 28)}<span>Grass, full boundary</span></button></div>` : ''}
      ${list.length ? `<h2 class="sec">On this plan (${list.length})</h2><div class="obj-list">${list.map(f => `<button data-pick="${f.id}">${iconSVG(f.type, 28)}<span>${esc(f.name || typeOf(f).name)}</span></button>`).join('')}</div>` : ''}`;
    $('oDone').onclick = () => onDone();
    if ($('oGround')) $('oGround').onclick = askGrass;
    $('oGate').onclick = addGate;
    $('oMark').onclick = () => start('mark');
    sheet().querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; menu(); });
    sheet().querySelectorAll('[data-type]').forEach(b => b.onclick = () => b.dataset.type === 'lawn' ? askGrass() : b.dataset.type === 'gate' ? addGate() : start(b.dataset.type));
    sheet().querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const f = find(b.dataset.pick); select(f.id); centreOn(f.pts ? f.pts[0] : F.centre(f, st)); });
    sheet().scrollTop = 0; centreOn(spot); redraw();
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
  // The way in: a road or path that begins in the middle of the gate and is drawn outwards from there.
  async function wayIn(g) {
    const t = await modal('<h3>What leads to this gate?</h3><p>It starts at the gate. Then mark points along it, as far as you want to show.</p>', [{ label: 'Road', value: 'road', cls: 'primary' }, { label: 'Footpath', value: 'path' }, { label: 'Cancel', value: null }]); if (!t) return;
    start(t); draft.from = g.id; draft.pts = [F.middle(g.pts)]; centreOn(draft.pts[0], Math.max(19, map.getZoom())); placeSheet(); redraw();
  }

  // ---- Sheet: placing ----
  function start(type, like) {
    const t = TYPES[type];
    draft = { type, ...(like || {}), id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) };
    delete draft.from; delete draft.tie; delete draft.gaps; delete draft.name; delete draft.at; delete draft.acc;
    if (t.geom === 'rect') { draft.w ??= t.w; draft.l ??= t.l; draft.rot ??= 180; } else if (t.geom === 'round') draft.d ??= t.d; else draft.pts = [];
    mode = 'place'; sel = null; const at = focusLL();
    placeSheet(); centreOn(F.isInside(at, st) ? at : L.latLngBounds(ringOf()).getCenter(), Math.max(type === 'mark' ? 20 : 19, map.getZoom()));
    redraw();
  }
  // Close to the first point of the line being drawn: join to it. On a boundary corner: use that corner exactly.
  const px = p => map.latLngToContainerPoint([p.lat, p.lon]).distanceTo(focusPx());
  const nearStart = () => draft?.pts?.length >= 3 && TYPES[draft.type].max !== 2 && px(draft.pts[0]) < 26;
  const nearCorner = () => { const c = st.map(p => ({ p, d: px(p) })).sort((a, b) => a.d - b.d)[0]; return c && c.d < 20 ? c.p : null; };
  function hereLabel() {
    const b = $('pHere'); if (!b || !draft?.pts) return;
    const mark = draft.type === 'mark', join = nearStart(), c = !join && nearCorner();
    b.textContent = join ? `Join to the first ${mark ? 'corner' : 'point'} and finish` : (mark ? 'Mark this corner' : 'Add this point') + (c ? ` at ${c.id}` : '');
    b.classList.toggle('ok', join); b.classList.toggle('primary', !join);
  }
  function here() {
    if (!draft.pts) return put(focusLL(), 'map');
    if (nearStart()) return commit(true);
    const p = nearCorner() || focusLL(), q = draft.pts.at(-1);
    if (q && G.inverse(p.lat, p.lon, q.lat, q.lon).s < .15) return toast('This is the same spot as the last point. Move the map first.');
    put(p, 'map');
  }
  function placeSheet() {
    const t = TYPES[draft.type], line = !!draft.pts, n = draft.pts?.length || 0, slope = draft.type === 'slope';
    const need = t.geom === 'poly' ? 3 : 2;
    const mark = draft.type === 'mark', side = n ? G.inverse(draft.pts[n - 1].lat, draft.pts[n - 1].lon, focusLL().lat, focusLL().lon).s : 0;
    const head = mark ? ['Mark the front-left corner', 'Now the front-right corner', 'Now the next corner', 'Now the next corner'][n] || `Corner ${n + 1}, or finish` : line ? (slope ? (n ? 'Now mark the low end' : 'Mark the high end of the slope') : n ? `Mark point ${n + 1}` : 'Mark the first point') : `Place: ${t.name}`;
    sheet().innerHTML = `<div class="sheet-head"><div class="obj-title">${iconSVG(draft.type, 40)}<div class="step-t">${head}</div></div><button class="btn sm" id="pCancel">Cancel</button></div>
      ${mark ? `<p class="hint">${n < 2 ? 'Start with the front side, where the door is. ' : n >= 4 ? 'Go on for an L-shape or a curved edge. ' : ''}Move the map until the cross is on the corner. <b id="pLen">${n ? `From the last corner: ${fmtLen(side)}` : ''}</b></p>` : `<p class="hint">Move the map until the ${line ? 'cross is on the spot' : 'object is where it should be'}. On a computer you can also click the spot.</p>`}
      <div class="actions"><button class="btn primary big span" id="pHere">${mark ? 'Mark this corner' : line ? 'Add this point' : 'Place here'}</button>
        ${line && t.max !== 2 && n >= need ? `<button class="btn ${t.geom === 'line' ? '' : 'ok span'}" id="pEnd">${mark ? `Finish (${n} corners)` : `Finish (${n} points)`}</button>${t.geom === 'line' && n >= 3 ? '<button class="btn" id="pJoin">Join to first point</button>' : ''}` : ''}
        <button class="btn" id="pGps">${t.geom === 'rect' ? 'Use GPS at a corner' : 'Use GPS where I stand'}</button>
        ${line ? `<button class="btn" id="pUndo" ${n ? '' : 'disabled'}>Undo point</button>` : '<button class="btn" id="pTape">Tape from 2 corners</button>'}</div>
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
  function commit(join = false) { stopRec(); const f = draft; if (f.pts) tidy(f, join); if (f.type === 'mark' && !F.fitRect(f.pts)) return toast('These corners lie on one line. Undo one and mark it again.', 4000); draft = null; s.features.push(f); persist(); select(f.id); }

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
    if (rect && !await confirmBox('Stand at the front-left corner', 'Face the front of the building. Stand at its <b>left front corner</b> and hold the phone still for 10 seconds.', 'I am there')) return;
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
      <p>Measure from two boundary corners to ${rect ? 'the <b>front-left corner</b> of the building (left when you face its front)' : 'the middle of the object'}. Hold the tape level.</p>
      <div class="tie"><label>From corner<select id="xA">${opt(t0?.a || near[0])}</select></label><label>Tape length${lenInputs('xDa', t0?.da)}</label></div>
      <div class="tie"><label>From corner<select id="xB">${opt(t0?.b || near[1])}</select></label><label>Tape length${lenInputs('xDb', t0?.db)}</label></div>
      <div class="warnbox" id="xMsg" hidden></div>`, [{ label: 'Cancel', value: false }, { label: 'Place it', value: true, cls: 'primary', check }]);
    return await p ? out : null;
  }

  // ---- Distance from the building to one or two sides of the boundary or compound wall ----
  async function gapDialog(f) {
    const ways = st.map((p, i) => ({ id: p.id, name: `${p.id}–${st[(i + 1) % st.length].id}` })), pl = G.localPlane(st), g0 = f.gaps;
    const c = F.centre(f, st), C = pl.project(c.lat, c.lon), xy = st.map(p => pl.project(p.lat, p.lon));
    const far = i => { const a = xy[i], b = xy[(i + 1) % xy.length], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((C.x - a.x) * dx + (C.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(C.x - a.x - t * dx, C.y - a.y - t * dy); };
    const az = i => Math.atan2(xy[(i + 1) % xy.length].y - xy[i].y, xy[(i + 1) % xy.length].x - xy[i].x), order = ways.map((_, i) => i).sort((a, b) => far(a) - far(b)), one = order[0], two = order.find(i => Math.abs(Math.sin(az(i) - az(one))) > .5) ?? -1;
    const opt = (v, none) => (none ? '<option value="">None</option>' : '') + ways.map(w => `<option value="${esc(w.id)}" ${w.id === v ? 'selected' : ''}>${esc(w.name)}</option>`).join('');
    let out = null;
    const check = () => {
      const say = m => { $('xMsg').hidden = false; $('xMsg').textContent = m; return false; }, gaps = [];
      for (const [side, key] of [['gA', 'xGa'], ['gB', 'xGb']]) { const a = $(side).value, d = readTape(key); if (!a || !(d > 0)) continue; gaps.push({ a, d }); }
      if (!gaps.length) return say('Enter at least one distance.');
      if (gaps.length === 2 && gaps[0].a === gaps[1].a) return say('Pick two different sides.');
      const r = F.fromGaps(f, gaps, st);
      if (!r || r.off > .05) return say('These two distances do not fit together. Pick two sides that meet at a corner, and check the size and direction of the building.');
      if (!F.isInside(F.centre({ ...f, tie: null, gaps: null, lat: r.p.lat, lon: r.p.lon }, st), st)) return say('This would put the building outside the boundary. Check the side and the distance.');
      out = { gaps, lat: r.p.lat, lon: r.p.lon, src: 'tape' }; return true;
    };
    const p = modal(`<h3>Distance to the compound wall</h3>
      <p>Measure from the building's <b>nearest wall</b> straight across to the boundary, square to it. Two sides that meet at a corner fix the exact place. One side also helps.</p>
      <div class="tie"><label>Side<select id="gA">${opt(g0?.[0]?.a ?? ways[one].id)}</select></label><label>Distance${lenInputs('xGa', g0?.[0]?.d)}</label></div>
      <div class="tie"><label>Second side<select id="gB">${opt(g0 ? g0[1]?.a : ways[two]?.id, true)}</select></label><label>Distance${lenInputs('xGb', g0?.[1]?.d)}</label></div>
      <p class="hint">The distance is to the surveyed line. If that line is the outer face of the compound wall and you measured from its inner face, add the thickness of the wall.</p>
      <div class="warnbox" id="xMsg" hidden></div>`, [{ label: 'Cancel', value: false }, { label: 'Place it', value: true, cls: 'primary', check }]);
    return await p ? out : null;
  }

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
      sheet().querySelectorAll('[data-as]').forEach(b => b.onclick = () => {
        const g = F.retype(f, b.dataset.as, st); if (!g) return toast('This outline is too thin. Drag its corners apart first.');
        s.features[s.features.indexOf(f)] = g; persist(); select(id);
      });
      $('cLater').onclick = () => fresh ? menu() : select(id);
      if ($('cDel')) $('cDel').onclick = async () => { if (!await confirmBox('Delete this outline?', 'Its marked corners will be removed from the plan.', 'Delete', 'danger')) return; s.features = s.features.filter(x => x.id !== id); persist(); menu(); };
    };
    paint(); sheet().scrollTop = 0; centreOn(spot); redraw();
  }

  // ---- Sheet: edit ----
  function select(id) {
    const f = find(id); if (!f) return menu();
    if (f.type === 'mark') return choose(id);
    const spot = focusLL(); mode = 'edit'; sel = id; draft = null;
    const t = typeOf(f), [o] = F.describe({ features: [f], stations: st }), row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    let info = '';
    if (o.set) info = row(o.set.inside ? 'To boundary' : 'Outside or on boundary', `${fmtLen(o.set.d)} (${esc(o.set.side)})`);
    if (f.src === 'gps') info += row('Placed by GPS', `±${f.acc} m`); else if (f.gaps) info += row('Measured to', f.gaps.map(g => `${esc(g.a)}–${esc(st[(st.findIndex(p => p.id === g.a) + 1) % st.length].id)}: ${fmtLen(g.d)}`).join(', ')); else if (f.tie) info += row('Taped from', `${esc(f.tie.a)} and ${esc(f.tie.b)}`);
    if (o.side) info += row('On side', `${esc(o.side)}, ${fmtLen(f.on.at)} from ${esc(f.on.a)}`) + row('Width', fmtLen(f.on.w)); else if (o.length) info += row(t.geom === 'poly' ? 'Around' : 'Length', fmtLen(o.length));
    if (f.from) info += row('Starts at', esc(find(f.from)?.name || 'the gate'));
    if (o.area) info += row('Size', `${G.fmtNum(o.area / G.FT ** 2, 0)} sq ft`);
    if (o.grade) info += row('Steepness', `${o.grade.toFixed(1)}%, 1 in ${(100 / o.grade).toFixed(1)}`);
    sheet().innerHTML = `<div class="sheet-head"><div class="obj-title">${iconSVG(f.type, 40)}<input id="eN" value="${esc(f.name || '')}" placeholder="${esc(t.name)}" aria-label="Name"></div><button class="btn sm danger trash" id="eDel" aria-label="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg></button><button class="btn primary sm" id="eOk">OK</button></div>
      ${t.geom === 'rect' ? `<div class="tie even"><label>Front width${lenInputs('eW', F.dims(f).w)}</label><label>Depth${lenInputs('eL', F.dims(f).l)}</label></div>
        <div class="lbl">Front faces <b id="eDeg">${Math.round(f.rot ?? 180)}°</b></div><div class="faces">${FACES.map(([n, a]) => `<button data-face="${a}" class="${Math.round(f.rot ?? 180) === a ? 'on' : ''}">${n}</button>`).join('')}</div>
        <input type="range" id="eR" min="0" max="359" step="1" value="${Math.round(f.rot ?? 180)}" aria-label="Turn">
        <label class="inline">Line up with side<select id="eA"><option value="">Choose</option>${st.map((p, i) => `<option value="${i}">${esc(p.id)}–${esc(st[(i + 1) % st.length].id)}</option>`).join('')}</select></label>`
      : t.geom === 'round' ? `<label>${t.size || 'Width of the leaves (spread)'}${lenInputs('eW', F.dims(f).w)}</label>`
      : t.w ? `<label>Width of the ${t.name.toLowerCase()}, if measured${lenInputs('eW', f.w)}</label>`
      : f.type === 'gate' ? '<div class="btn-grid"><button class="btn primary" id="eGate">Change place or width</button><button class="btn" id="eWay">Add road or path to it</button></div>'
      : f.type === 'slope' ? `<label>Height drop from top to bottom, if measured${lenInputs('eF', f.fall)}</label>` : ''}
      <div class="warnbox" id="eWarn" hidden></div>
      <div class="facts">${info}</div>
      <p class="hint">Drag ${f.type === 'gate' ? 'a round handle along the boundary' : f.pts ? 'the round handles' : 'it on the map'} to move it.</p>
      ${f.pts ? '' : `<button class="btn wide" id="eGap" style="margin-bottom:8px">${f.gaps ? 'Change distance to compound wall' : 'Distance to compound wall (optional)'}</button>`}
      <div class="actions three">${f.pts ? '' : `<button class="btn" id="eTape">${f.tie ? 'Change tape' : 'Tape it'}</button>`}${f.tie ? '<button class="btn" id="eFlip">Other side</button>' : ''}${f.type === 'slope' ? '<button class="btn" id="eRev">Reverse</button>' : ''}
        ${t.geom === 'line' && t.max !== 2 && f.pts.length > 2 ? `<button class="btn" id="eJoin">${f.closed ? 'Open the ends' : 'Join the ends'}</button>` : ''}${t.geom === 'line' && !f.closed ? '' : '<button class="btn" id="eAs">Change type</button>'}<button class="btn" id="eMore">Add another</button></div>`;
    const upd = fn => { fn(); persist(); select(id); };
    $('eOk').onclick = () => { document.activeElement?.blur(); menu(); };
    $('eN').onchange = e => { f.name = e.target.value.trim(); persist(); };
    const len = (key, fn) => sheet().querySelectorAll(`[data-len="${key}"]`).forEach(i => i.onchange = () => {
      const v = readTape(key); if (!(v >= 0)) return toast('Enter a number.'); fn(v); persist(); redraw(); facts(f); });
    if (t.geom === 'rect') {
      len('eW', v => { if (v > 0) { f.w = v; if (f.marked) delete f.marked.w; } }); len('eL', v => { if (v > 0) { f.l = v; if (f.marked) delete f.marked.l; } });
      const turn = a => { f.rot = Math.round(G.norm360(a) * 10) / 10; $('eDeg').textContent = Math.round(f.rot) + '°'; $('eR').value = f.rot;
        sheet().querySelectorAll('[data-face]').forEach(b => b.classList.toggle('on', +b.dataset.face === Math.round(f.rot))); redraw(); };
      sheet().querySelectorAll('[data-face]').forEach(b => b.onclick = () => { turn(+b.dataset.face); persist(); facts(f); });
      $('eR').oninput = e => turn(+e.target.value); $('eR').onchange = () => { persist(); facts(f); };
      // Lining up picks the direction closest to the present one, so the front does not jump around.
      $('eA').onchange = e => { if (e.target.value === '') return; const i = +e.target.value, a = st[i], b = st[(i + 1) % st.length], br = G.inverse(a.lat, a.lon, b.lat, b.lon).az1;
        const cur = f.rot ?? 180, best = [0, 90, 180, 270].map(k => G.norm360(br + k)).sort((x, y) => Math.abs((x - cur + 540) % 360 - 180) - Math.abs((y - cur + 540) % 360 - 180))[0]; turn(best); persist(); facts(f); };
    } else if (t.geom === 'round') len('eW', v => { if (v > 0) { f.d = v; delete f.marked; } });
    else if (t.w) len('eW', v => { if (v > 0) f.w = v; });
    else if (f.type === 'slope') len('eF', v => { f.fall = v; });
    if ($('eGate')) $('eGate').onclick = async () => { const g = await gateDialog(f.on, f.name); if (g) { f.on = g.on; if (g.name) f.name = g.name; else delete f.name; F.settle(s.features, st); upd(() => {}); centreOn(F.middle(f.pts)); } };
    if ($('eWay')) $('eWay').onclick = () => wayIn(f);
    if ($('eGap')) $('eGap').onclick = async () => { const r = await gapDialog(f); if (r) { delete f.acc; delete f.tie; upd(() => Object.assign(f, r)); centreOn(F.centre(f, st)); } };
    if ($('eTape')) $('eTape').onclick = async () => { const r = await tapeDialog(f); if (r) { delete f.acc; delete f.gaps; upd(() => Object.assign(f, r)); centreOn(F.centre(f, st)); } };
    if ($('eFlip')) $('eFlip').onclick = () => upd(() => { f.tie.side *= -1; Object.assign(f, F.anchor(f, st)); });
    if ($('eRev')) $('eRev').onclick = () => upd(() => f.pts.reverse());
    if ($('eJoin')) $('eJoin').onclick = () => upd(() => { if (f.closed) delete f.closed; else tidy(f, true); });
    if ($('eAs')) $('eAs').onclick = () => choose(id);
    $('eMore').onclick = () => { if (f.type === 'gate') return addGate(); const { w, l, rot, d, shape } = f; start(f.type, JSON.parse(JSON.stringify({ w, l, rot, d, shape }))); };
    $('eDel').onclick = async () => { if (!await confirmBox('Delete this object?', `${esc(f.name || t.name)} will be removed from the plan.`, 'Delete', 'danger')) return; s.features = s.features.filter(x => x.id !== id); F.settle(s.features, st); persist(); menu(); };
    sheet().scrollTop = 0; centreOn(spot); redraw();
  }
  function facts(f) {          // refresh the figures without rebuilding the inputs being typed in
    const box = sheet().querySelector('.facts'); if (!box) return;
    const [o] = F.describe({ features: [f], stations: st }), row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    box.innerHTML = (o.set ? row(o.set.inside ? 'To boundary' : 'Outside or on boundary', `${fmtLen(o.set.d)} (${esc(o.set.side)})`) : '') + (o.side ? row('On side', `${esc(o.side)}, ${fmtLen(f.on.at)} from ${esc(f.on.a)}`) + row('Width', fmtLen(f.on.w)) : o.length ? row('Length', fmtLen(o.length)) : '') +
      (o.area ? row('Size', `${G.fmtNum(o.area / G.FT ** 2, 0)} sq ft`) : '') + (o.grade ? row('Steepness', `${o.grade.toFixed(1)}%, 1 in ${(100 / o.grade).toFixed(1)}`) : '');
  }

  return {
    open(survey, done) {
      s = survey; s.features = s.features || []; st = stationsOf(s); F.settle(s.features, st); onDone = done; recent = [];
      if (!map) {
        map = makeMap('mapObjects', { zoomControl: false }); L.control.zoom({ position: 'topleft' }).addTo(map);
        base = L.layerGroup().addTo(map); group = L.layerGroup().addTo(map);
        map.on('zoomend', () => redraw()); map.on('resize', () => ghost());
        map.on('move', () => { hereLabel(); const e = $('pLen'), q = draft?.pts?.at(-1); if (e && q) { const c = focusLL(); e.textContent = `From the last corner: ${fmtLen(G.inverse(q.lat, q.lon, c.lat, c.lon).s)}`; live?.setLatLngs([[q.lat, q.lon], [c.lat, c.lon]]); } });
        map.on('click', e => { if (mode === 'place') centreOn({ lat: e.latlng.lat, lon: e.latlng.lng }); else if (mode === 'edit') menu(); });
        // More below: shows that the panel goes on, and scrolls it with a tap.
        const el = sheet(), more = $('objMore'), see = () => { more.hidden = mode !== 'menu' || el.scrollHeight - el.clientHeight - el.scrollTop < 24; };
        el.addEventListener('scroll', see, { passive: true }); new MutationObserver(see).observe(el, { childList: true }); map.on('resize', see);
        more.onclick = () => el.scrollBy({ top: el.clientHeight * .7, behavior: 'smooth' });
        for (const k of ['touchstart', 'touchmove']) el.addEventListener(k, e => e.stopPropagation(), { passive: true });   // the map must never see swipes made on the panel
        $('objLocate').onclick = () => { startGps(); const f = recent.at(-1); if (f) centreOn(f, Math.max(19, map.getZoom())); else toast('Finding your position…'); };
      }
      map.setView(ringOf()[0], 18, { animate: false }); map.invalidateSize({ animate: false }); menu(); fit(); redraw();
    },
    close() { stopRec();
      if (mode === 'place' && draft?.pts?.length >= (TYPES[draft.type].geom === 'line' ? 2 : 3) && (draft.type !== 'mark' || F.fitRect(draft.pts))) { tidy(draft, false); s.features.push(draft); persist(); }   // leaving the page keeps the drawing
      draft = null; off?.(); off = null; me?.remove(); me = null; GPS.stopGPS(); mode = 'menu'; },
  };
}
