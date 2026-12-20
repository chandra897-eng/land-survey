// Land Survey — app controller: navigation, guided survey flow, results, offline maps, settings.
import * as G from './geo.js';
import * as GPS from './gps.js';
import * as S from './store.js';
import * as OFF from './offline.js';
import * as T from './terrain.js';
import * as R from './report.js';
import * as X from './export.js';

const APP_VERSION = '1.1.0';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let cfg = S.settings();
const stack = [];
const terrainCache = new Map();

// ---------------- UI helpers ----------------
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms);
}
function modal(html, buttons = [{ label: 'OK', value: true, cls: 'primary' }]) {
  return new Promise(res => {
    $('modalCard').innerHTML = html + `<div class="btn-grid mt">${buttons.map((b, i) =>
      `<button class="btn ${b.cls || ''} ${buttons.length % 2 && i === buttons.length - 1 ? 'span' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`;
    $('modal').hidden = false;
    $('modalCard').querySelectorAll('[data-i]').forEach(btn => btn.onclick = () => {
      $('modal').hidden = true; res(buttons[+btn.dataset.i].value);
    });
  });
}
const confirmBox = (title, text, ok = 'OK', cls = 'primary') =>
  modal(`<h3>${esc(title)}</h3><p>${text}</p>`, [{ label: 'Cancel', value: false }, { label: ok, value: true, cls }]);

const VIEWS = { home: 'Land Survey', offline: 'Offline maps', new: 'New survey', survey: 'Survey', result: 'Survey result', report: 'Survey report', settings: 'Settings' };
function show(name, { title, replace = false, data } = {}) {
  if (replace) stack.pop();
  stack.push({ name, title: title || VIEWS[name], data });
  render();
}
function render() {
  const top = stack[stack.length - 1];
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + top.name));
  $('title').textContent = top.title;
  $('btnBack').hidden = stack.length <= 1;
  $('gpsPill').hidden = !(top.name === 'survey');
  window.scrollTo(0, 0);
  ({ home: renderHome, offline: renderOffline, new: renderNew, survey: () => {}, result: () => renderResult(top.data),
     report: () => renderReport(top.data), settings: renderSettings })[top.name]?.();
}
async function back() {
  const top = stack[stack.length - 1];
  if (top.name === 'survey' && run && run.phase !== 'done') {
    const ok = await confirmBox('Pause survey?', 'Your recorded corners are saved on this phone. You can continue this survey later from the Home screen.', 'Pause');
    if (!ok) return;
    endRun();
  }
  if (stack.length > 1) { stack.pop(); render(); }
}
$('btnBack').onclick = back;

// Walked tracks: GPS errors are correlated over ~25 m of walking, so neighbouring points are not independent.
const parcelOpts = s => s.method === 'walk' ? { corrLen: 25 } : {};
const stationLabel = k => k < 26 ? String.fromCharCode(65 + k) : String.fromCharCode(64 + Math.floor(k / 26)) + String.fromCharCode(65 + k % 26);

function makeMap(el, opts = {}) {
  const m = L.map(el, { zoomControl: false, maxZoom: 21, attributionControl: true, ...opts });
  L.tileLayer(OFF.IMAGERY_URL, { maxNativeZoom: 19, maxZoom: 21, crossOrigin: true,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }).addTo(m);
  // Place names and roads on top of the satellite image (like a "hybrid" view).
  m.createPane('labels'); m.getPane('labels').style.zIndex = 350; m.getPane('labels').style.pointerEvents = 'none';
  const lbl = { maxNativeZoom: 18, maxZoom: 21, crossOrigin: true, pane: 'labels', opacity: 0.9 };
  L.tileLayer(OFF.ROADS_URL, lbl).addTo(m);
  L.tileLayer(OFF.PLACES_URL, lbl).addTo(m);
  m.attributionControl.setPrefix(false);
  return m;
}
function lastPos() { try { return JSON.parse(localStorage.getItem('ls.lastpos')); } catch { return null; } }
GPS.onFix(f => {
  if (!f) { $('gpsText').textContent = GPS.gpsError() || 'No GPS'; $('gpsPill').className = 'gps-pill bad'; return; }
  if (!f.simulated) localStorage.setItem('ls.lastpos', JSON.stringify({ lat: f.lat, lon: f.lon, t: f.t }));
  $('gpsText').textContent = `${f.simulated ? 'SIM ' : ''}±${f.acc < 10 ? f.acc.toFixed(1) : Math.round(f.acc)} m`;
  $('gpsPill').className = 'gps-pill ' + (f.acc <= 5 ? 'ok' : f.acc <= cfg.maxAcc ? 'warn' : 'bad');
});

function shapeThumb(stations) {
  if (!stations || stations.length < 3) return '<svg class="shape" viewBox="0 0 48 48"></svg>';
  const pl = G.localPlane(stations), xy = stations.map(s => pl.project(s.lat, s.lon));
  const xs = xy.map(p => p.x), ys = xy.map(p => p.y), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const k = 36 / Math.max(w, h, 1), ox = (48 - w * k) / 2 - Math.min(...xs) * k, oy = (48 - h * k) / 2 + Math.max(...ys) * k;
  return `<svg class="shape" viewBox="0 0 48 48"><polygon points="${xy.map(p => `${(ox + p.x * k).toFixed(1)},${(oy - p.y * k).toFixed(1)}`).join(' ')}" fill="rgba(31,78,121,.18)" stroke="#1f4e79" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

// ---------------- HOME ----------------
async function renderHome() {
  const list = S.surveys();
  const prog = list.filter(s => s.status === 'progress');
  $('resumeCard').innerHTML = prog.map(s => `<div class="card"><div class="row gap"><div style="flex:1"><b>${esc(s.project.name || 'Untitled survey')}</b>
    <div class="hint" style="margin:2px 0 0">In progress · ${s.method === 'walk' ? `${s.track?.length || 0} track points` : `${s.stations.length} corner${s.stations.length === 1 ? '' : 's'} recorded`} · ${R.fmtDateTime(s.created)}</div></div>
    <button class="btn primary sm" data-resume="${s.id}" style="flex:0">Continue</button></div></div>`).join('');
  $('resumeCard').querySelectorAll('[data-resume]').forEach(b => b.onclick = () => startRun(S.getSurvey(b.dataset.resume)));

  const done = list.filter(s => s.status === 'complete');
  $('surveyList').innerHTML = done.length ? done.map(s => {
    const P = G.computeParcel(s.stations, parcelOpts(s));
    return `<button class="survey-item" data-id="${s.id}">${shapeThumb(s.stations)}<div class="meta"><b>${esc(s.project.name || 'Untitled survey')}</b>
      <small>${R.fmtDate(s.created)} · ${s.stations.length} stations ${s.practice ? '<span class="badge practice">Practice</span>' : ''}</small></div>
      <div class="area">${P ? R.fmtArea(P.area, cfg.primaryArea) : '—'}</div></button>`;
  }).join('') : `<div class="empty">No surveys yet. Tap <b>New survey</b> to measure your first parcel.<br><br>Tip: turn on <b>Practice mode</b> to try it at home with simulated GPS.</div>`;
  $('surveyList').querySelectorAll('[data-id]').forEach(b => b.onclick = () => show('result', { data: b.dataset.id }));

  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const swReady = !!navigator.serviceWorker?.controller;
  const areas = S.areas(), mb = areas.reduce((a, x) => a + (x.bytes || 0), 0) / 1048576;
  const item = (ok, title, sub) => `<div class="ri"><span class="ic ${ok ? 'y' : 'n'}">${ok ? '✓' : '!'}</span><div><b>${title}</b><small>${sub}</small></div></div>`;
  $('readiness').innerHTML = `<div class="sec" style="margin-top:0">Ready for offline fieldwork</div>` +
    item(swReady, swReady ? 'App saved for offline use' : 'App not yet saved offline', swReady ? 'Opens without internet.' : 'Reload once while online to finish saving the app.') +
    item(standalone, standalone ? 'Installed on Home Screen' : 'Add to Home Screen', standalone ? 'Keeps your maps and surveys stored reliably.' : 'In Safari tap Share → Add to Home Screen, then open it from the icon.') +
    item(areas.length > 0, areas.length ? `${areas.length} offline map area${areas.length > 1 ? 's' : ''} (${mb.toFixed(0)} MB)` : 'No offline maps yet', areas.length ? areas.map(a => esc(a.name)).join(', ') : 'Before going to a site with no network, download its map in Offline maps.');
}
$('btnNew').onclick = () => show('new');
$('btnOffline').onclick = () => show('offline');
$('btnSettings').onclick = () => show('settings');

// ---------------- OFFLINE MAPS ----------------
let mapOff, offAbort = null;
function frameBBox() {
  const mapRect = $('mapOffline').getBoundingClientRect(), r = $('frameBox').getBoundingClientRect();
  const nw = mapOff.containerPointToLatLng([r.left - mapRect.left, r.top - mapRect.top]);
  const se = mapOff.containerPointToLatLng([r.right - mapRect.left, r.bottom - mapRect.top]);
  return { north: nw.lat, west: nw.lng, south: se.lat, east: se.lng };
}
function updateEstimate() {
  if (offAbort) return;
  const b = frameBBox(), z = mapOff.getZoom();
  const wKm = G.quickDist({ lat: b.north, lon: b.west }, { lat: b.north, lon: b.east }) / 1000;
  const hKm = G.quickDist({ lat: b.north, lon: b.west }, { lat: b.south, lon: b.west }) / 1000;
  const est = OFF.estimate(b);
  const tooFar = z < 12;
  const detail = est.zoom >= 19 ? 'best detail' : est.zoom === 18 ? 'high detail' : 'medium detail';
  $('offEstimate').innerHTML = tooFar ? 'Zoom in until the box covers your land (and a little around it).'
    : est.tooBig ? `Box: <b>${wKm.toFixed(1)} × ${hKm.toFixed(1)} km</b> — <b style="color:var(--bad)">too large, zoom in a little</b>`
    : `Box: <b>${wKm.toFixed(2)} × ${hKm.toFixed(2)} km</b> · ${detail} · about <b>${Math.max(1, est.mb).toFixed(0)} MB</b>`;
  $('btnDownload').disabled = tooFar || est.tooBig;
}
let offDot = null;
function showMeOnOffline(lat, lon, acc) {
  if (!offDot) {
    offDot = { c: L.circle([lat, lon], { radius: acc, color: '#1a73e8', weight: 1, fillOpacity: 0.12 }).addTo(mapOff),
      m: L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18] }), interactive: false }).addTo(mapOff) };
  } else { offDot.c.setLatLng([lat, lon]).setRadius(acc); offDot.m.setLatLng([lat, lon]); }
}
function locateOffline(quiet) {
  if (!quiet) toast('Finding your location…');
  navigator.geolocation.getCurrentPosition(p => {
    const { latitude: lat, longitude: lon, accuracy } = p.coords;
    localStorage.setItem('ls.lastpos', JSON.stringify({ lat, lon, t: Date.now() }));
    showMeOnOffline(lat, lon, accuracy);
    mapOff.setView([lat, lon], 17);
  }, () => {
    if (!quiet) toast('Could not get your location. Allow location for this app, or search for a place.');
    else if (!S.areas().length && !lastPos()) $('offEstimate').innerHTML = 'Search for your village or town above, or tap <b>My location</b>.';
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}
function renderOffline() {
  if (!mapOff) {
    mapOff = makeMap('mapOffline');
    const lp = lastPos();
    if (lp) mapOff.setView([lp.lat, lp.lon], 17); else mapOff.setView([20, 0], 2);
    mapOff.on('moveend zoomend', updateEstimate);
    mapOff._areaLayer = L.layerGroup().addTo(mapOff);
  }
  locateOffline(true); // open straight at the current GPS position
  setTimeout(() => { mapOff.invalidateSize(); updateEstimate(); }, 60);
  renderAreaList();
}
function renderAreaList() {
  const list = S.areas();
  mapOff._areaLayer.clearLayers();
  list.forEach(a => L.rectangle([[a.bbox.south, a.bbox.west], [a.bbox.north, a.bbox.east]], { color: '#34d17a', weight: 2, fill: false, dashArray: '6 4' })
    .bindTooltip(a.name).addTo(mapOff._areaLayer));
  $('areaList').innerHTML = list.length ? `<div class="sec">Saved areas</div>` + list.map((a, i) => `<div class="area-item"><div><b>${esc(a.name)}</b>
    <small>${((a.bytes || 0) / 1048576).toFixed(1)} MB · ${a.tiles} tiles${a.failed ? ` · ${a.failed} missing` : ''} · ${R.fmtDate(a.date)}</small></div>
    <div class="row gap"><button class="btn sm" data-view="${i}">View</button><button class="btn sm danger" data-del="${i}">Delete</button></div></div>`).join('') : '';
  $('areaList').querySelectorAll('[data-view]').forEach(b => b.onclick = () => { const a = list[+b.dataset.view]; mapOff.fitBounds([[a.bbox.south, a.bbox.west], [a.bbox.north, a.bbox.east]]); });
  $('areaList').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const a = list[+b.dataset.del];
    if (!await confirmBox('Delete offline area?', `Remove the saved map for “${esc(a.name)}” from this phone? Your surveys are not affected.`, 'Delete', 'danger')) return;
    await OFF.deleteArea(a.name); renderAreaList(); toast('Offline area deleted');
  });
}
$('btnDownload').onclick = async () => {
  if (offAbort) { offAbort.abort(); return; }
  if (!navigator.onLine) return toast('You are offline. Connect to the internet to download maps.');
  const bbox = frameBBox();
  let name = $('offName').value.trim();
  if (!name) { const c = mapOff.getCenter(); name = (await OFF.placeName(c.lat, c.lng)) || `Area ${S.areas().length + 1}`;
    if (S.areas().some(a => a.name === name)) name += ` ${S.areas().length + 1}`; }
  offAbort = new AbortController();
  $('btnDownload').textContent = 'Cancel'; $('offProgress').hidden = false;
  try {
    const res = await OFF.downloadArea(name, bbox, p => {
      $('offProgress').firstElementChild.style.width = (p.done / p.total * 100) + '%';
      $('offEstimate').innerHTML = `Downloading <b>${p.done.toLocaleString()} / ${p.total.toLocaleString()}</b> tiles · ${(p.bytes / 1048576).toFixed(1)} MB${p.failed ? ` · ${p.failed} failed` : ''}`;
    }, offAbort.signal);
    S.requestPersistence();
    toast(res.failed ? `Saved “${name}” (${res.failed} tiles could not be downloaded)` : `Saved “${name}” for offline use`, 3500);
    $('offName').value = '';
  } catch (e) { toast(e.message || 'Download failed'); }
  offAbort = null; $('btnDownload').textContent = 'Download this area'; $('offProgress').hidden = true;
  renderAreaList(); updateEstimate();
};
$('btnLocate').onclick = () => locateOffline(false);
async function runSearch() {
  const q = $('offSearch').value.trim(), box = $('searchResults');
  if (!q) { box.hidden = true; return; }
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) { mapOff.setView([+m[1], +m[2]], 17); box.hidden = true; $('offSearch').blur(); return; }
  if (!navigator.onLine) { box.hidden = false; box.innerHTML = '<div class="muted">Search needs internet. You can still type coordinates like 12.9716, 77.5946</div>'; return; }
  box.hidden = false; box.innerHTML = '<div class="muted">Searching…</div>';
  try {
    const res = await OFF.searchPlace(q);
    box.innerHTML = res.length ? res.map((r, i) => `<button data-i="${i}">${esc(r.name)}</button>`).join('') : '<div class="muted">No places found. Try a nearby town or district name.</div>';
    box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
      const r = res[+b.dataset.i];
      if (r.bbox && r.bbox[1] - r.bbox[0] < 0.05) mapOff.fitBounds([[r.bbox[0], r.bbox[2]], [r.bbox[1], r.bbox[3]]]);
      else mapOff.setView([r.lat, r.lon], 16);
      box.hidden = true; $('offSearch').blur();
    });
  } catch { box.innerHTML = '<div class="muted">Search is not available right now.</div>'; }
}
$('offSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
$('offSearch').addEventListener('search', runSearch);

// ---------------- NEW SURVEY ----------------
let method = 'corner';
function renderNew() {
  $('fSurveyor').value = cfg.surveyor || '';
  $('fPractice').checked = !!cfg.practice;
  document.querySelectorAll('#methodChoice .secs').forEach(e => e.textContent = cfg.cornerSeconds);
  ['fName', 'fClient', 'fSurveyNo', 'fLocation', 'fNotes'].forEach(id => $(id).value = '');
}
document.querySelectorAll('#methodChoice .opt').forEach(b => b.onclick = () => {
  method = b.dataset.v;
  document.querySelectorAll('#methodChoice .opt').forEach(o => o.classList.toggle('sel', o === b));
});
$('btnStart').onclick = () => {
  const s = {
    id: S.newId(), created: Date.now(), status: 'progress', method, practice: $('fPractice').checked,
    cornerSeconds: cfg.cornerSeconds, maxAcc: cfg.maxAcc,
    device: /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Smartphone',
    project: { name: $('fName').value.trim(), client: $('fClient').value.trim(), surveyNo: $('fSurveyNo').value.trim(),
      location: $('fLocation').value.trim(), surveyor: $('fSurveyor').value.trim(), notes: $('fNotes').value.trim() },
    stations: [], track: [], walkCorners: {},
  };
  if (s.project.surveyor && !cfg.surveyor) { cfg.surveyor = s.project.surveyor; S.saveSettings(cfg); }
  S.saveSurvey(s);
  stack.pop(); // replace "new" with "survey"
  startRun(s);
};

// ---------------- SURVEY RUN ----------------
let run = null, mapSurvey;
async function startRun(survey) {
  show('survey', { title: survey.project.name || 'Survey', data: survey.id });
  if (!mapSurvey) {
    mapSurvey = makeMap('mapSurvey');
    mapSurvey.on('dragstart', () => { if (run) { run.follow = false; $('btnFollow').classList.remove('on'); } });
  }
  const lp = lastPos(), area = S.areas()[0];
  const startView = survey.stations[0] || lp || (area ? { lat: (area.bbox.north + area.bbox.south) / 2, lon: (area.bbox.east + area.bbox.west) / 2 } : null);
  mapSurvey.setView(startView ? [startView.lat, startView.lon] : [20, 0], startView ? 18 : 2);
  setTimeout(() => mapSurvey.invalidateSize(), 60);
  if (run?.layers) run.layers.remove();
  run = { survey, phase: 'warmup', follow: true, goodStreak: 0, recorder: null, layers: L.layerGroup().addTo(mapSurvey), actSig: '' };
  run.stnLayer = L.layerGroup().addTo(run.layers);
  run.poly = L.polyline([], { color: '#ff3b3b', weight: 3 }).addTo(run.layers);
  run.closing = L.polyline([], { color: '#ff3b3b', weight: 2, dashArray: '6 6', opacity: 0.8 }).addTo(run.layers);
  run.toMe = L.polyline([], { color: '#fff', weight: 2, dashArray: '4 6' }).addTo(run.layers);
  run.trackLine = L.polyline(survey.track.map(p => [p[0], p[1]]), { color: '#33a6ff', weight: 3 }).addTo(run.layers);
  run.accCircle = L.circle([0, 0], { radius: 1, color: '#1a73e8', weight: 1, fillOpacity: 0.12 }).addTo(run.layers);
  run.me = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18] }), interactive: false, zIndexOffset: 1000 }).addTo(run.layers);
  drawStations();
  $('btnFollow').classList.add('on');

  if (survey.practice) {
    const center = survey.simCenter || lp || startView || { lat: 38.4040, lon: -122.3610 };
    survey.simCenter = center; S.saveSurvey(survey);
    const sim = GPS.startSimulation(center);
    const k = survey.method === 'walk' ? 0 : survey.stations.length;
    if (k > 0) { sim.pos = { ...sim.corners[(k - 1) % sim.corners.length] }; sim.walkTo(k); }
    mapSurvey.setView([center.lat, center.lon], 18);
  } else GPS.startGPS();
  run.off = GPS.onFix(onRunFix);
  const awake = await GPS.keepAwake(true);
  run.awake = awake;
  updateGuide();
}
function endRun() {
  if (!run) return;
  run.recorder?.cancel(); run.off?.(); GPS.stopGPS(); GPS.keepAwake(false);
  run.phase = 'done';
}
// Keep the position dot in the visible part of the map (above the guidance sheet).
function panAboveSheet(f) {
  const sheetH = document.querySelector('#v-survey .sheet').offsetHeight;
  const pt = mapSurvey.project([f.lat, f.lon]).add([0, sheetH / 2]);
  mapSurvey.panTo(mapSurvey.unproject(pt), { animate: true, duration: 0.5 });
}
$('btnFollow').onclick = () => { if (!run) return; run.follow = !run.follow; $('btnFollow').classList.toggle('on', run.follow); const f = GPS.lastFix(); if (run.follow && f) panAboveSheet(f); };

function onRunFix(f) {
  if (!run || run.phase === 'done') return;
  if (f) {
    run.me.setLatLng([f.lat, f.lon]); run.accCircle.setLatLng([f.lat, f.lon]).setRadius(f.acc);
    if (run.follow) panAboveSheet(f);
    run.goodStreak = f.acc <= cfg.maxAcc ? run.goodStreak + 1 : 0;
    if (run.phase === 'warmup' && run.goodStreak >= 3) { run.phase = 'ready'; if (navigator.vibrate) navigator.vibrate(80); }
    if (run.phase === 'walking' && f.acc <= cfg.maxAcc) {
      const tr = run.survey.track, lastP = tr[tr.length - 1];
      if (!lastP || G.quickDist({ lat: lastP[0], lon: lastP[1] }, f) >= 1.0) {
        tr.push([+f.lat.toFixed(8), +f.lon.toFixed(8), f.acc, f.t, 0]);
        run.trackLine.addLatLng([f.lat, f.lon]);
        if (tr.length % 10 === 0) S.saveSurvey(run.survey);
      }
    }
    const st = run.survey.stations;
    if (st.length && run.survey.method !== 'walk') run.toMe.setLatLngs([[st[st.length - 1].lat, st[st.length - 1].lon], [f.lat, f.lon]]);
  }
  updateGuide();
}

function drawStations() {
  const s = run.survey, st = s.stations;
  run.stnLayer.clearLayers();
  st.forEach(p => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="stn-label">${esc(p.id)}</div>`, iconSize: null, iconAnchor: [9, 10] }) }).addTo(run.stnLayer));
  run.poly.setLatLngs(st.map(p => [p.lat, p.lon]));
  run.closing.setLatLngs(st.length >= 3 ? [[st[st.length - 1].lat, st[st.length - 1].lon], [st[0].lat, st[0].lon]] : []);
  if (s.method === 'walk') {
    run.stnLayer.clearLayers();
    s.track.forEach((p, i) => { if (p[4]) L.circleMarker([p[0], p[1]], { radius: 6, color: '#fff', weight: 2, fillColor: '#ff3b3b', fillOpacity: 1 }).addTo(run.stnLayer); });
  }
}

function setActions(list) {
  const sig = list.map(a => a.id + a.label).join('|');
  const box = $('actions');
  if (sig !== run.actSig) {
    run.actSig = sig;
    box.innerHTML = list.map(a => `<button class="btn ${a.cls || ''} ${a.span ? 'span' : ''}" data-a="${a.id}">${esc(a.label)}</button>`).join('');
    list.forEach(a => box.querySelector(`[data-a="${a.id}"]`).onclick = a.on);
  }
  list.forEach(a => { const b = box.querySelector(`[data-a="${a.id}"]`); if (b) { b.disabled = !!a.disabled; b.onclick = a.on; } });
}
function guide(k, t, d) { $('stepK').textContent = k; $('stepT').textContent = t; $('stepD').innerHTML = d; }

function updateGuide() {
  if (!run) return;
  const s = run.survey, f = GPS.lastFix(), st = s.stations, sim = GPS.simulator();
  const fresh = f && Date.now() - f.t < 6000;
  const good = fresh && f.acc <= cfg.maxAcc;
  const accTxt = f ? `±${f.acc.toFixed(1)} m` : '—';
  const nextId = stationLabel(st.length);
  $('recBox').hidden = !(run.phase === 'recording' || run.phase === 'closure-recording' || run.phase === 'walk-corner');
  const simNote = (txt) => sim ? `<br><span class="badge practice">Practice</span> ${txt}` : '';
  const pauseBtn = { id: 'pause', label: 'Pause', on: back };

  // live stats overlay
  let live = '';
  if (s.method !== 'walk' && st.length) {
    if (f) live += `From ${st[st.length - 1].id}: <b>${G.quickDist(st[st.length - 1], f).toFixed(1)} m</b><br>`;
    if (st.length >= 3) { const P = G.computeParcel(st, parcelOpts(run.survey)); live += `Area: <b>${R.fmtArea(P.area, cfg.primaryArea)}</b> (${st.length} corners)`; }
    else live += `${st.length} corner${st.length > 1 ? 's' : ''} recorded`;
  } else if (s.method === 'walk' && s.track.length > 1) {
    const tr = s.track; let d = 0; for (let i = 1; i < tr.length; i++) d += G.quickDist({ lat: tr[i - 1][0], lon: tr[i - 1][1] }, { lat: tr[i][0], lon: tr[i][1] });
    live = `Walked <b>${R.fmtDist(d, cfg.distUnit)}</b><br>${tr.length} points`;
    run.walked = d;
  }
  $('liveStats').innerHTML = live;

  const ph = run.phase;
  if (ph === 'warmup') {
    guide('Getting ready', 'Waiting for an accurate GPS position',
      `Stand in the open, away from trees and walls. Hold the phone flat, screen facing up.<br>Accuracy now: <b>${accTxt}</b> (need ±${cfg.maxAcc} m or better).` +
      (GPS.gpsError() ? `<br><b style="color:var(--bad)">${esc(GPS.gpsError())}</b>` : '') +
      (!navigator.onLine ? '<br>No network: the first GPS fix can take 1–3 minutes. That is normal.' : '') +
      (!run.awake ? '<br><b>Tip:</b> set Settings → Display → Auto-Lock to <b>Never</b> during the survey.' : ''));
    return setActions([{ id: 'wait', label: 'Waiting for GPS…', cls: 'span', disabled: true, on: () => {} }, pauseBtn]);
  }

  if (s.method === 'walk') return walkGuide({ f, good, accTxt, sim, simNote, pauseBtn });

  if (ph === 'ready') {
    if (!st.length) guide('Corner A', 'Stand exactly on the first corner',
      `Choose any corner of the boundary (a boundary stone or peg is ideal). Hold the phone directly above the mark and keep still, then tap <b>Record corner A</b>. Accuracy: <b>${accTxt}</b>.` + simNote('Simulated GPS is at corner A.'));
    else {
      const d = f ? G.quickDist(st[st.length - 1], f) : 0;
      guide(`Corner ${nextId}`, `Walk to corner ${nextId}`,
        `Follow the boundary to the next point where it <b>changes direction</b> and stand on it. You are <b>${d.toFixed(1)} m</b> from ${st[st.length - 1].id}. Accuracy: <b>${accTxt}</b>.` +
        (st.length >= 3 ? `<br>All corners done? Tap <b>Finish</b>.` : '') +
        simNote(sim && sim.moving ? `Walking to the next corner… ${sim.distanceToTarget().toFixed(0)} m to go.` : sim ? 'Arrived — tap Record.' : ''));
    }
    return setActions([
      { id: 'rec', label: `Record corner ${nextId}`, cls: 'primary big span', disabled: !good, on: () => startRecording('station') },
      ...(st.length ? [{ id: 'undo', label: `Undo ${st[st.length - 1].id}`, on: undoStation }] : []),
      ...(st.length >= 3 ? [{ id: 'fin', label: 'Finish', cls: 'ok', on: () => { run.phase = 'closure-prompt'; sim?.walkTo(0); updateGuide(); } }] : []),
      pauseBtn,
    ]);
  }
  if (ph === 'recording' || ph === 'closure-recording') {
    const which = ph === 'closure-recording' ? `${st[0].id} (closure check)` : nextId;
    guide(`Recording corner ${which}`, 'Keep still…', 'Hold the phone steady over the mark. Averaging GPS readings.');
    return setActions([{ id: 'cancel', label: 'Cancel', cls: 'span', on: () => { run.recorder?.cancel(); run.phase = ph === 'closure-recording' ? 'closure-prompt' : 'ready'; updateGuide(); } }]);
  }
  if (ph === 'closure-prompt') {
    const d = f ? G.quickDist(st[0], f) : 0;
    guide('Closure check (recommended)', `Return to corner ${st[0].id}`,
      `Measuring the first corner again shows how far the GPS drifted during the survey. This check is printed on the survey report. You are <b>${d.toFixed(1)} m</b> from ${st[0].id}.` +
      simNote(sim && sim.moving ? `Walking back to A… ${sim.distanceToTarget().toFixed(0)} m to go.` : sim ? 'Arrived at A.' : ''));
    return setActions([
      { id: 'close', label: `Record ${st[0].id} again`, cls: 'primary big span', disabled: !good, on: () => startRecording('closure') },
      { id: 'skip', label: 'Skip check', on: () => finishSurvey() },
      { id: 'more', label: 'Add more corners', on: () => { run.phase = 'ready'; sim?.walkTo(st.length); updateGuide(); } },
    ]);
  }
}

function walkGuide({ f, good, accTxt, sim, simNote, pauseBtn }) {
  const s = run.survey, tr = s.track, ph = run.phase;
  if (ph === 'ready') {
    guide('Walk the boundary', 'Stand at a corner to begin',
      `Walk slowly along the boundary line, keeping the phone flat. At sharp corners tap <b>Mark corner</b> and stand still for a few seconds. Accuracy: <b>${accTxt}</b>.`);
    return setActions([{ id: 'go', label: 'Start walking', cls: 'primary big span', disabled: !good, on: () => {
      run.phase = 'walking'; if (f) { tr.push([+f.lat.toFixed(8), +f.lon.toFixed(8), f.acc, f.t, 1]); run.trackLine.addLatLng([f.lat, f.lon]); }
      sim?.walkLoop(); S.saveSurvey(s); updateGuide(); } }, pauseBtn]);
  }
  if (ph === 'walking') {
    const start = tr[0] ? { lat: tr[0][0], lon: tr[0][1] } : null;
    const dStart = start && f ? G.quickDist(start, f) : 999;
    const back = run.walked > 40 && dStart < Math.max(6, (f?.acc || 5) * 1.5);
    guide(back ? 'Nearly done' : 'Walking boundary', back ? "You're back at the start" : 'Walk slowly along the boundary',
      back ? 'Tap <b>Finish</b> to close the boundary and calculate the area.'
        : `Keep to the boundary line. Tap <b>Mark corner</b> at each sharp corner. Start point is <b>${dStart < 999 ? dStart.toFixed(0) : '—'} m</b> away. Accuracy: <b>${accTxt}</b>${!good ? ' — <b style="color:var(--bad)">poor, points are being skipped</b>' : ''}.` +
        simNote('The simulator walks around a demo field.'));
    return setActions([
      { id: 'mark', label: 'Mark corner', cls: back ? '' : 'primary', disabled: !good, on: () => startRecording('walk-corner') },
      { id: 'fin', label: 'Finish', cls: back ? 'ok big' : 'ok', disabled: tr.length < 5, on: () => finishSurvey() },
      pauseBtn,
    ]);
  }
  if (ph === 'walk-corner') {
    guide('Marking corner', 'Stand still on the corner…', 'Averaging a few seconds of GPS readings.');
    return setActions([{ id: 'cancel', label: 'Cancel', cls: 'span', on: () => { run.recorder?.cancel(); run.phase = 'walking'; updateGuide(); } }]);
  }
}

function startRecording(kind) {
  const s = run.survey, sim = GPS.simulator();
  const seconds = kind === 'walk-corner' ? 8 : s.cornerSeconds || cfg.cornerSeconds;
  run.phase = kind === 'closure' ? 'closure-recording' : kind === 'walk-corner' ? 'walk-corner' : 'recording';
  const wasMoving = sim?.moving; if (sim && kind === 'walk-corner') sim.moving = false;
  run.recorder = new GPS.Recorder({
    seconds, maxAcc: cfg.maxAcc,
    onProgress: p => {
      $('ring').style.setProperty('--p', Math.min(100, p.elapsed / p.seconds * 100));
      $('ringTxt').textContent = Math.max(0, Math.ceil(p.seconds - p.elapsed));
      $('recInfo').innerHTML = `<b>${p.n}</b> good readings${p.scatter != null ? ` · spread <b>${p.scatter.toFixed(1)} m</b>` : ''}` +
        (p.rejected ? `<br>${p.rejected} rejected (poor accuracy)` : '') + (p.elapsed > p.seconds ? '<br>Waiting for more good readings…' : '');
    },
    onDone: res => {
      run.recorder = null;
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      if (kind === 'station') {
        const id = stationLabel(s.stations.length);
        s.stations.push({ id, ...res });
        S.saveSurvey(s); drawStations();
        toast(`Corner ${id} saved · ±${res.acc.toFixed(1)} m · ${res.n} readings${res.weak ? ' (weak)' : ''}`);
        run.phase = 'ready'; sim?.next();
      } else if (kind === 'closure') {
        const A = s.stations[0], d = G.inverse(A.lat, A.lon, res.lat, res.lon).s;
        s.closure = { lat: res.lat, lon: res.lon, acc: res.acc, n: res.n, dist: d, samples: res.samples };
        S.saveSurvey(s);
        toast(`Closure: ${d.toFixed(2)} m from ${A.id}`);
        finishSurvey();
        return;
      } else {
        const tr = s.track; tr.push([+res.lat.toFixed(8), +res.lon.toFixed(8), res.acc, res.t, 1]);
        s.walkCorners[tr.length - 1] = { acc: res.acc, n: res.n, scatter: res.scatter, alt: res.alt, altAcc: res.altAcc, samples: res.samples };
        run.trackLine.addLatLng([res.lat, res.lon]); S.saveSurvey(s); drawStations();
        toast('Corner marked'); run.phase = 'walking'; if (sim && wasMoving) sim.moving = true;
      }
      updateGuide();
    },
    onFail: msg => { run.recorder = null; toast(msg, 4000); run.phase = kind === 'closure' ? 'closure-prompt' : kind === 'walk-corner' ? 'walking' : 'ready'; if (sim && wasMoving) sim.moving = true; updateGuide(); },
  });
  $('ring').style.setProperty('--p', 0); $('ringTxt').textContent = seconds; $('recInfo').innerHTML = 'Starting…';
  updateGuide();
}

async function undoStation() {
  const s = run.survey, last = s.stations[s.stations.length - 1];
  if (!await confirmBox(`Remove corner ${last.id}?`, 'The last recorded corner will be deleted so you can record it again.', 'Remove', 'danger')) return;
  s.stations.pop(); S.saveSurvey(s); drawStations();
  GPS.simulator()?.walkTo(s.stations.length);
  updateGuide();
}

function simplifyWalk(s) {
  // Smooth GPS jitter with a centred moving average (marked corners stay exact), then simplify.
  const raw = s.track, W = 2;
  const tr = raw.map((p, i) => {
    if (p[4]) return p;
    let la = 0, lo = 0, n = 0;
    for (let k = Math.max(0, i - W); k <= Math.min(raw.length - 1, i + W); k++) { la += raw[k][0]; lo += raw[k][1]; n++; }
    return [la / n, lo / n, p[2], p[3], 0];
  });
  const pl = G.localPlane(tr.map(p => ({ lat: p[0], lon: p[1] })));
  const xy = tr.map(p => pl.project(p[0], p[1]));
  const tol = Math.min(4, Math.max(1.5, GPS.median(tr.map(p => p[2])) * 0.6));
  const keep = new Set([0, tr.length - 1]);
  tr.forEach((p, i) => { if (p[4]) keep.add(i); });
  const forced = [...keep].sort((a, b) => a - b);
  const dp = (i, j) => {
    let maxD = 0, idx = -1;
    const a = xy[i], b = xy[j], L = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((b.x - a.x) * (a.y - xy[k].y) - (a.x - xy[k].x) * (b.y - a.y)) / L;
      if (d > maxD) { maxD = d; idx = k; }
    }
    if (maxD > tol) { keep.add(idx); dp(i, idx); dp(idx, j); }
  };
  for (let k = 0; k < forced.length - 1; k++) dp(forced[k], forced[k + 1]);
  let idx = [...keep].sort((a, b) => a - b);
  const first = tr[idx[0]];
  while (idx.length > 3) {
    const last = tr[idx[idx.length - 1]];
    if (G.quickDist({ lat: first[0], lon: first[1] }, { lat: last[0], lon: last[1] }) < Math.max(tol * 3, 5)) idx.pop(); else break;
  }
  const lastP = raw[raw.length - 1], firstRaw = raw[0];
  s.walkGap = G.inverse(firstRaw[0], firstRaw[1], lastP[0], lastP[1]).s;
  return idx.map((i, k) => {
    const p = tr[i], c = s.walkCorners?.[i];
    return { id: stationLabel(k), lat: p[0], lon: p[1], acc: c ? c.acc : p[2], n: c ? c.n : 1, scatter: c ? c.scatter : 0, alt: c?.alt ?? null, t: p[3], fromWalk: !c };
  });
}

async function finishSurvey() {
  const s = run.survey;
  if (s.method === 'walk') {
    if (s.track.length < 5) return toast('Not enough track points yet.');
    s.stations = simplifyWalk(s);
  }
  if (s.stations.length < 3) return toast('At least 3 corners are needed.');
  s.status = 'complete'; s.completed = Date.now();
  S.saveSurvey(s);
  endRun();
  show('result', { replace: true, data: s.id });
}

// ---------------- RESULT ----------------
let mapResult;
async function loadTerrain(s) {
  if (terrainCache.has(s.id)) return terrainCache.get(s.id);
  const t = await Promise.race([T.analyse(s.stations), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))]);
  terrainCache.set(s.id, t);
  return t;
}
function renderResult(id) {
  const s = S.getSurvey(id);
  if (!s) { stack.pop(); return render(); }
  $('title').textContent = s.project.name || 'Survey result';
  const P = G.computeParcel(s.stations, parcelOpts(s));
  if (!mapResult) mapResult = makeMap('mapResult', { zoomControl: true });
  setTimeout(() => mapResult.invalidateSize(), 50);
  if (mapResult._lg) mapResult._lg.remove();
  const lg = mapResult._lg = L.layerGroup().addTo(mapResult);
  const ll = s.stations.map(p => [p.lat, p.lon]);
  L.polygon(ll, { color: '#ff3b3b', weight: 3, fillOpacity: 0.12 }).addTo(lg);
  s.stations.forEach((p, i) => {
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="stn-label">${esc(p.id)}</div>`, iconSize: null, iconAnchor: [9, 10] }) }).addTo(lg);
    const q = s.stations[(i + 1) % s.stations.length];
    if (s.stations.length <= 40) L.marker([(p.lat + q.lat) / 2, (p.lon + q.lon) / 2], { icon: L.divIcon({ className: '', html: `<div class="len-label">${R.fmtDist(P.lines[i].length, cfg.distUnit)}</div>`, iconSize: null, iconAnchor: [24, 9] }), interactive: false }).addTo(lg);
  });
  mapResult.fitBounds(L.latLngBounds(ll), { padding: [40, 40] });

  const prim = cfg.primaryArea, other = cfg.areaUnits.filter(u => u !== prim);
  const r95 = st => st.acc * G.ACC_TO_SIGMA * G.SIGMA_TO_R95;
  const medAcc = GPS.median(s.stations.map(x => x.acc));
  let notes = '';
  if (s.practice) notes += `<div class="warnbox"><b>Practice survey.</b> Made with simulated GPS — not a real measurement. The report is watermarked.</div>`;
  if (P.selfIntersecting) notes += `<div class="warnbox"><b>Boundary lines cross each other.</b> Corners may have been recorded out of order. The area is not reliable — survey again, going round the boundary in one direction.</div>`;
  const weak = s.stations.filter(x => x.weak);
  if (weak.length) notes += `<div class="warnbox">Corners ${weak.map(x => x.id).join(', ')} had fewer good readings than planned (poor GPS).</div>`;
  if (s.closure) {
    const okC = s.closure.dist <= Math.max(3, medAcc * 1.5);
    notes += `<div class="${okC ? 'okbox' : 'warnbox'}"><b>Closure check ${okC ? 'passed' : 'high'}:</b> re-measured ${s.stations[0].id} was ${s.closure.dist.toFixed(2)} m from the first reading (1 : ${Math.round(P.perimeter / Math.max(s.closure.dist, 0.01)).toLocaleString()}).${okC ? '' : ' GPS conditions changed during the survey; consider re-surveying in more open conditions.'}</div>`;
  }

  $('resultBody').innerHTML = `
    <div class="area-hero"><div class="k">Area ${s.practice ? '<span class="badge practice">Practice</span>' : ''}</div>
      <div class="v">${R.fmtArea(P.area, prim)}</div>
      <div class="pm">± ${R.fmtArea(P.sigmaArea * 1.96, prim)} (95%) · Perimeter ${R.fmtDist(P.perimeter, cfg.distUnit)} · ${s.stations.length} stations</div>
      <div class="units">${other.map(u => `<div>${G.AREA_UNITS[u].label}<b>${G.fmtNum(R.areaIn(P.area, u), u === 'ha' || u === 'acre' ? 4 : u === 'sqm' || u === 'sqft' ? 0 : 2)}</b></div>`).join('')}</div>
    </div>
    ${notes}
    <div class="btn-grid mt"><button class="btn primary big span" id="rReport">View survey report (PDF)</button></div>
    <h2 class="sec">Boundary lines</h2>
    <table class="mini"><thead><tr><th>Line</th><th>Bearing (grid)</th><th class="r">Length</th></tr></thead><tbody>
      ${P.lines.map(l => `<tr><td><b>${esc(l.from)}–${esc(l.to)}</b></td><td>${G.fmtBearing(l.gridBearing)}</td><td class="r">${R.fmtDist(l.length, cfg.distUnit)}</td></tr>`).join('')}
    </tbody></table>
    <h2 class="sec">Stations</h2>
    <table class="mini"><thead><tr><th>Stn</th><th>Latitude, longitude</th><th class="r">±95%</th><th class="r">Obs.</th></tr></thead><tbody>
      ${s.stations.map(x => `<tr><td><b>${esc(x.id)}</b></td><td>${x.lat.toFixed(7)}, ${x.lon.toFixed(7)}</td><td class="r">${r95(x).toFixed(1)} m</td><td class="r">${x.n || 1}</td></tr>`).join('')}
    </tbody></table>
    <h2 class="sec">Topography</h2>
    <div id="terrainBox"><p class="hint">Loading elevation data…</p></div>
    <h2 class="sec">Export</h2>
    <div class="btn-grid">
      <button class="btn" data-x="dxf">DXF (AutoCAD)</button><button class="btn" data-x="csv">CSV (coordinates)</button>
      <button class="btn" data-x="kml">KML (Google Earth)</button><button class="btn" data-x="gpx">GPX (Garmin)</button>
      <button class="btn span" data-x="geojson">GeoJSON (GIS)</button>
    </div>
    <h2 class="sec">Manage</h2>
    <div class="btn-grid"><button class="btn" id="rEdit">Edit details</button><button class="btn danger" id="rDel">Delete survey</button></div>`;
  $('rReport').onclick = () => show('report', { data: s.id });
  $('rEdit').onclick = () => editDetails(s);
  $('rDel').onclick = async () => {
    if (!await confirmBox('Delete survey?', `“${esc(s.project.name || 'Untitled survey')}” will be permanently removed from this phone. Export a backup first if you may need it.`, 'Delete', 'danger')) return;
    S.deleteSurvey(s.id); toast('Survey deleted'); back();
  };
  $('resultBody').querySelectorAll('[data-x]').forEach(b => b.onclick = async () => {
    let t = null; try { t = await loadTerrain(s); } catch {}
    const f = { dxf: X.toDXF, csv: X.toCSV, kml: X.toKML, gpx: X.toGPX, geojson: X.toGeoJSON }[b.dataset.x](s, P, t);
    const r = await X.shareFile(f); if (r === 'downloaded') toast(`Saved ${f.name}`);
  });

  loadTerrain(s).then(t => {
    if (S.getSurvey(id) == null || stack[stack.length - 1].data !== id) return;
    const st = t.stats;
    const cl = L.layerGroup().addTo(lg);
    t.contours.levels.forEach(lv => {
      const major = Math.abs(lv.level / (st.interval * 5) - Math.round(lv.level / (st.interval * 5))) < 1e-6;
      lv.lines.forEach(line => L.polyline(line.map(([i, j]) => { const p = t.grid.toLatLon(i, j); return [p.lat, p.lon]; }),
        { color: '#ffd27a', weight: major ? 2 : 1, opacity: major ? 0.95 : 0.7, interactive: false }).addTo(cl));
    });
    $('terrainBox').innerHTML = `
      <div class="units" style="margin-top:0">
        <div>Lowest<b>${st.min.toFixed(1)} m</b></div><div>Highest<b>${st.max.toFixed(1)} m</b></div><div>Relief<b>${(st.max - st.min).toFixed(1)} m</b></div>
        <div>Avg. slope<b>${st.slopeMean.toFixed(1)}%</b></div><div>Max slope<b>${st.slopeMax.toFixed(1)}%</b></div><div>Contours<b>${st.interval} m</b></div>
      </div>
      <div class="tabs3d"><button class="btn sm" data-ex="1">×1</button><button class="btn sm" data-ex="2">×2</button><button class="btn sm primary" data-ex="3">×3</button><button class="btn sm" data-ex="5">×5</button><button class="btn sm" data-ex="10">×10</button></div>
      <canvas class="terrain3d" id="cv3d"></canvas>
      <p class="hint">Contours (yellow on the map) and the 3D model come from a public elevation model (~${t.grid.sourceRes.toFixed(0)} m grid). They show the lie of the land; they are not field-measured levels.</p>`;
    const v = T.render3D($('cv3d'), t, s.stations, { ex: 3 });
    $('terrainBox').querySelectorAll('[data-ex]').forEach(b => b.onclick = () => {
      $('terrainBox').querySelectorAll('[data-ex]').forEach(x => x.classList.toggle('primary', x === b)); v.setExaggeration(+b.dataset.ex); });
  }).catch(() => {
    const box = $('terrainBox'); if (!box) return;
    box.innerHTML = `<div class="warnbox">Elevation data is not available ${navigator.onLine ? 'right now' : 'offline for this place'}. Download this area in <b>Offline maps</b> while you have internet, or open this survey again when online.</div>`;
  });
}

async function editDetails(s) {
  const p = s.project;
  const f = (id, label, v) => `<label>${label}<input id="${id}" value="${esc(v)}"></label>`;
  const ok = await modal(`<h3>Survey details</h3>${f('eName', 'Project / parcel name', p.name)}${f('eClient', 'Owner / client', p.client)}
    ${f('eNo', 'Survey / plot no.', p.surveyNo)}${f('eLoc', 'Location', p.location)}${f('eBy', 'Surveyed by', p.surveyor)}
    <label>Notes<textarea id="eNotes" rows="2">${esc(p.notes)}</textarea></label>`, [{ label: 'Cancel', value: false }, { label: 'Save', value: true, cls: 'primary' }]);
  if (!ok) return;
  Object.assign(p, { name: $('eName').value.trim(), client: $('eClient').value.trim(), surveyNo: $('eNo').value.trim(),
    location: $('eLoc').value.trim(), surveyor: $('eBy').value.trim(), notes: $('eNotes').value.trim() });
  S.saveSurvey(s); renderResult(s.id); toast('Details saved');
}

// ---------------- REPORT ----------------
async function renderReport(id) {
  const s = S.getSurvey(id), P = G.computeParcel(s.stations, parcelOpts(s));
  $('report').innerHTML = '<p class="hint" style="padding:20px">Preparing report…</p>';
  let t = null; try { t = await loadTerrain(s); } catch {}
  $('report').innerHTML = R.buildReport(s, P, t, cfg);
  document.title = `${s.project.name || 'Survey'} — ${R.drawingNo(s)}`;
}
$('btnPrint').onclick = () => window.print();
window.addEventListener('afterprint', () => { document.title = 'Land Survey'; });

// ---------------- SETTINGS ----------------
async function renderSettings() {
  const opt = (v, cur, label) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
  const est = await S.storageEstimate();
  $('settingsBody').innerHTML = `
    <h2 class="sec">Report</h2>
    <label>Default surveyor name<input id="sSurveyor" value="${esc(cfg.surveyor)}"></label>
    <label>Firm / company name (title block)<input id="sCompany" value="${esc(cfg.company)}" placeholder="optional"></label>
    <h2 class="sec">Units</h2>
    <div class="grid2">
      <label>Distances<select id="sDist">${opt('m', cfg.distUnit, 'Metres')}${opt('ft', cfg.distUnit, 'Feet')}</select></label>
      <label>Main area unit<select id="sArea">${Object.entries(G.AREA_UNITS).map(([k, u]) => opt(k, cfg.primaryArea, u.label)).join('')}</select></label>
    </div>
    <h2 class="sec">Accuracy</h2>
    <div class="grid2">
      <label>Time on each corner<select id="sSecs">${[15, 30, 60, 90, 120].map(v => opt(v, cfg.cornerSeconds, v + ' seconds')).join('')}</select></label>
      <label>Required GPS accuracy<select id="sAcc">${[5, 8, 10, 15, 20].map(v => opt(v, cfg.maxAcc, '±' + v + ' m or better')).join('')}</select></label>
    </div>
    <p class="hint">Longer corner times give steadier averages. 60 s per corner is a good choice when accuracy matters most.</p>
    <label class="check"><input type="checkbox" id="sPractice" ${cfg.practice ? 'checked' : ''}> Practice mode on by default</label>
    <h2 class="sec">Backup</h2>
    <p class="hint">Surveys are stored only on this phone. Export a backup file (to Files, iCloud Drive or email) regularly.</p>
    <div class="btn-grid"><button class="btn" id="sExport">Export backup</button><button class="btn" id="sImport">Import backup</button></div>
    <input type="file" id="sFile" accept=".json,application/json" hidden>
    <h2 class="sec">About</h2>
    <div class="card" style="font-size:14px;line-height:1.5">
      <b>Land Survey ${APP_VERSION}</b><br>
      GPS works without mobile network: the phone receives satellites directly. Without network, the first position can take 1–3 minutes.<br><br>
      Typical accuracy with an iPhone in open sky is 2–5 m per reading. Averaging at each corner and a closure check give the best results this hardware can deliver. For legal boundaries use a licensed surveyor with RTK equipment.<br><br>
      Storage used: ${est ? (est.usage / 1048576).toFixed(1) + ' MB' : 'unknown'}${est?.quota ? ` of ${(est.quota / 1073741824).toFixed(1)} GB` : ''}.<br>
      Imagery © Esri, Maxar, Earthstar Geographics. Elevation: Terrain Tiles (AWS Open Data). Map library: Leaflet.
    </div>`;
  const save = () => {
    cfg = { ...cfg, surveyor: $('sSurveyor').value.trim(), company: $('sCompany').value.trim(), distUnit: $('sDist').value,
      primaryArea: $('sArea').value, cornerSeconds: +$('sSecs').value, maxAcc: +$('sAcc').value, practice: $('sPractice').checked };
    S.saveSettings(cfg);
  };
  $('settingsBody').querySelectorAll('input,select').forEach(el => el.addEventListener('change', save));
  $('sExport').onclick = async () => { const r = await X.shareFile({ name: `land-survey-backup-${S.newId()}.json`, type: 'application/json', data: S.exportBackup() }); if (r === 'downloaded') toast('Backup saved'); };
  $('sImport').onclick = () => $('sFile').click();
  $('sFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const n = S.importBackup(await file.text()); toast(`Imported ${n} survey${n === 1 ? '' : 's'}`); } catch (err) { toast(err.message); }
    e.target.value = '';
  };
}

// ---------------- Boot ----------------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(() => {
    navigator.serviceWorker.ready.then(() => { if (stack[stack.length - 1]?.name === 'home') renderHome(); });
  }).catch(e => console.warn('SW registration failed', e));
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (stack[stack.length - 1]?.name === 'home') renderHome(); if (!reloaded) { reloaded = true; } });
}
window.addEventListener('online', () => stack[stack.length - 1]?.name === 'home' && renderHome());
show('home');
