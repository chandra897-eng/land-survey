// Land Survey — app controller: navigation, guided survey flow, results, offline maps, settings.
import * as PDF from './pdf.js';
import { nextTo, nextName, nextNo, askNeighbours, sideWords } from './beside.js';
import { settle } from './features.js';
import { createFenceUI } from './fence-ui.js';
import * as G from './geo.js';
import * as GPS from './gps.js';
import * as S from './store.js';
import * as OFF from './offline.js';
import * as T from './terrain.js';
import { buildBlock, createBlock, blockPicture, bestScale, edgeScale } from './block3d.js';
import * as J from './join.js';
import * as R from './report.js';
import * as X from './export.js';
import * as A from './adjust.js';
import { createObjectsUI, drawFeatures } from './objects-ui.js';
import { iconSVG, typeOf, lookOf } from './symbols.js';

const APP_VERSION = '1.18.0';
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
      const chk = buttons[+btn.dataset.i].check;
      if (chk && !chk()) return;                 // keep the dialog open until the entry is valid
      $('modal').hidden = true; res(buttons[+btn.dataset.i].value);
    });
  });
}
const confirmBox = (title, text, ok = 'OK', cls = 'primary') =>
  modal(`<h3>${esc(title)}</h3><p>${text}</p>`, [{ label: 'Cancel', value: false }, { label: ok, value: true, cls }]);

const VIEWS = { home: 'Land Survey', offline: 'Offline maps', new: 'New survey', survey: 'Survey', result: 'Survey result', report: 'Survey report', objects: 'Add to the plan', fence: 'Fence and wall', join: 'Joined land', joinEdit: 'Join surveys', shared: 'Shared survey', transfer: 'Move surveys', settings: 'Settings' };
function show(name, { title, replace = false, data } = {}) {
  if (replace) stack.pop();
  stack.push({ name, title: title || VIEWS[name], data });
  render();
}
function render() {
  document.body.style.overflow = '';
  const top = stack[stack.length - 1];
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + top.name));
  $('title').textContent = top.title;
  $('btnBack').hidden = stack.length <= 1;
  $('gpsPill').hidden = !['survey', 'objects'].includes(top.name) || (top.name === 'objects' && !GPS.lastFix());
  $('btnUpdate').hidden = !['home', 'settings'].includes(top.name);
  if (top.name !== 'objects') objectsUI?.close();
  window.scrollTo(0, 0);
  ({ home: renderHome, offline: renderOffline, new: renderNew, survey: () => {}, result: () => renderResult(top.data),
     report: () => renderReport(top.data), settings: renderSettings, objects: () => renderObjects(top.data), fence: () => renderFence(top.data), transfer: renderTransfer, join: () => renderJoin(top.data), joinEdit: () => renderJoinEdit(top.data), shared: () => renderShared(top.data) })[top.name]?.();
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
const parcelOpts = A.parcelOpts;
const stationLabel = k => k < 26 ? String.fromCharCode(65 + k) : String.fromCharCode(64 + Math.floor(k / 26)) + String.fromCharCode(65 + k % 26);

// Satellite photo layer. Where no photo exists at close zoom (or it was not downloaded), it enlarges the next
// coarser one. The map server answers with one fixed 2,521-byte "not available" picture in that case.
const PhotoLayer = L.TileLayer.extend({
  createTile(co, done) {
    const cv = L.DomUtil.create('canvas', 'leaflet-tile'); cv.width = cv.height = 256;
    (async () => {
      const z = this._getZoomForUrl();
      for (let up = 0; up <= 5 && z - up >= 0; up++) {
        const n = 2 ** up, x = Math.floor(co.x / n), y = Math.floor(co.y / n);
        let img; try {
          const r = await fetch(L.Util.template(this._url, { z: z - up, x, y }), { mode: 'cors' });
          if (!r.ok) continue;
          const b = await r.blob(); if (b.size === 2521) continue;
          img = await new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(b); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(); }; i.src = u; });
        } catch { continue; }
        const q = 256 / n, c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
        c.drawImage(img, (co.x - x * n) * q, (co.y - y * n) * q, q, q, 0, 0, 256, 256);
        cv.complete = true; return done(null, cv);
      }
      cv.complete = true; done(new Error('no photo'), cv);
    })();
    return cv;
  },
});
function makeMap(el, opts = {}) {
  const m = L.map(el, { zoomControl: false, maxZoom: 21, attributionControl: true, ...opts });
  new PhotoLayer(OFF.IMAGERY_URL, { maxNativeZoom: 19, maxZoom: 21,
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
  if (stack[stack.length - 1]?.name === 'objects') $('gpsPill').hidden = false;
  if (!f) { $('gpsText').textContent = GPS.gpsError() || 'No GPS'; $('gpsPill').className = 'gps-pill bad'; return; }
  if (!f.simulated) localStorage.setItem('ls.lastpos', JSON.stringify({ lat: f.lat, lon: f.lon, t: f.t }));
  $('gpsText').textContent = `${f.simulated ? 'SIM ' : ''}±${stack.at(-1)?.name === 'objects' ? `${Math.max(1, Math.round(f.acc / G.FT))} ft` : `${f.acc < 10 ? f.acc.toFixed(1) : Math.round(f.acc)} m`}`;
  $('gpsPill').className = 'gps-pill ' + (f.acc <= 5 ? 'ok' : f.acc <= cfg.maxAcc ? 'warn' : 'bad');
});

function shapeThumb(stations) {
  if (!stations || stations.length < 3) return '<svg class="shape" viewBox="0 0 48 48"></svg>';
  const pl = G.localPlane(stations), xy = G.outline(stations).map(s => pl.project(s.lat, s.lon));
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
    let P = null; try { P = A.adjustSurvey(s)?.P; } catch {}
    return `<button class="survey-item" data-id="${s.id}">${shapeThumb(s.stations)}<div class="meta"><b>${esc(s.project.name || 'Untitled survey')}</b>
      <small>${R.fmtDate(s.created)} · ${s.stations.length} corners${s.features?.length ? ` · ${s.features.length} object${s.features.length > 1 ? 's' : ''}` : ''} ${s.practice ? '<span class="badge practice">Practice</span>' : ''}</small></div>
      <div class="area">${P ? R.fmtArea(P.area, cfg.primaryArea) : '—'}</div></button>`;
  }).join('') : `<div class="empty">No surveys yet. Tap <b>New survey</b> to measure your first parcel.<br><br>Tip: turn on <b>Practice mode</b> to try it at home with simulated GPS.</div>`;
  $('surveyList').querySelectorAll('[data-id]').forEach(b => b.onclick = () => show('result', { data: b.dataset.id }));

  const js = S.joins().map(j => ({ j, parts: joinParts(j) })).filter(x => x.parts.length);
  $('joinBox').innerHTML = done.length < 2 && !js.length ? '' : `<h2 class="sec">Joined land</h2>${js.map(({ j, parts }) => `<button class="survey-item" data-join="${esc(j.id)}">${shapeThumb(parts[0].sc.stations)}<div class="meta"><b>${esc(j.name || 'Joined land')}</b><small>${parts.length} block${parts.length > 1 ? 's' : ''}</small></div><div class="area">${R.fmtArea(J.totals(parts).area, cfg.primaryArea)}</div></button>`).join('')}
    <button class="btn wide" id="btnJoin">Join surveys into one land</button><p class="hint">For land on different levels, or with separate parts. You get one 3D view, one PDF and one link.</p>`;
  $('joinBox').querySelectorAll('[data-join]').forEach(b => b.onclick = () => show('join', { data: b.dataset.join }));
  if ($('btnJoin')) $('btnJoin').onclick = () => show('joinEdit', { data: null });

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
$('btnTransfer').onclick = () => show('transfer');

// ---------------- OBJECTS ON THE PLAN ----------------
let objectsUI = null;
// Length inputs in the user's tape unit. readLen returns metres.
const lenInputs = (key, m, fixed) => {
  const u = fixed || cfg.tapeUnit, free = !fixed, v = m > 0 ? R.toFtIn(m) : null, f = (p, val, ph) => `<span class="unit-in"><input data-len="${key}" data-p="${p}" type="number" inputmode="decimal" step="any" min="0" value="${val}" aria-label="${ph}"><i>${ph}</i></span>`;
  return `<span class="len-in"${free ? ' data-free' : ''}>${u === 'ft' ? f('a', v ? v.ft : '', 'ft') + f('b', v ? v.inch : '', 'in') : f('a', m > 0 ? +m.toFixed(3) : '', 'm') + (free ? f('b', '', 'in').replace('class="unit-in"', 'class="unit-in" hidden') : '')}</span>`;
};
// Feet + inches or metres, wherever lengths are typed. What was typed already is converted, and nothing has to be entered again.
const unitSeg = () => `<div class="unit-pick"><div class="seg two-way">${[['ft', 'Feet + inches'], ['m', 'Metres']].map(([k, n]) => `<button type="button" data-unit="${k}" aria-selected="${k === cfg.tapeUnit}">${n}</button>`).join('')}</div><p class="hint" data-unit-eg>${unitEg()}</p></div>`;
const unitEg = () => cfg.tapeUnit === 'ft' ? 'For 5 feet 6 inches type <b>5</b> ft and <b>6</b> in.' : 'For 5 feet 6 inches tap <b>Feet + inches</b>.';
function setUnit(u) {
  if (u === cfg.tapeUnit) return; const all = [...document.querySelectorAll('.len-in[data-free]')].map(h => { const [a, b] = h.querySelectorAll('input'); return { a, b, m: readTape(a, b, cfg.tapeUnit) }; });
  cfg.tapeUnit = u; S.saveSettings(cfg);
  all.forEach(({ a, b, m }) => { const v = m > 0 ? R.toFtIn(m) : null, ft = u === 'ft'; a.value = m > 0 ? (ft ? v.ft : +m.toFixed(3)) : ''; b.value = v && ft ? v.inch : ''; a.nextElementSibling.textContent = u; a.setAttribute('aria-label', u); b.parentElement.hidden = !ft; });
  document.querySelectorAll('[data-unit]').forEach(x => x.setAttribute('aria-selected', x.dataset.unit === u)); document.querySelectorAll('[data-unit-eg]').forEach(x => { x.innerHTML = unitEg(); });
}
document.addEventListener('click', e => { const b = e.target.closest?.('[data-unit]'); if (b) { setUnit(b.dataset.unit); document.dispatchEvent(new Event('tapeunit')); } });
const readLen = (key, u = cfg.tapeUnit) => readTape(document.querySelector(`[data-len="${key}"][data-p="a"]`), document.querySelector(`[data-len="${key}"][data-p="b"]`), u);
let objTodo = null;
function renderObjects(id) {
  const s = S.getSurvey(id); if (!s) return back();
  objectsUI = objectsUI || createObjectsUI({ makeMap, unitSeg, modal: (html, b) => modal(html.includes('data-free') ? html.replace('</h3>', `</h3>${unitSeg()}`) : html, b), confirmBox, toast, esc, save: S.saveSurvey, stationsOf: x => correctedView(x).sc.stations,
    fmtLen: m => R.fmtTape(m, cfg.tapeUnit), fmtFt: m => R.fmtTape(m, 'ft'), readTape: readLen, lenInputs });
  const todo = objTodo; objTodo = null; objectsUI.open(s, back, todo);
}

// ---------------- FENCE AND WALL ----------------
let fenceUI = null;
function renderFence(id) {
  const s = S.getSurvey(id); if (!s) return back();
  fenceUI = fenceUI || createFenceUI({ $, esc, toast, lenInputs: (k, m) => lenInputs(k, m, 'ft'), readLen: k => readLen(k, 'ft'), fmtLen: m => R.fmtTape(m, 'ft'), save: S.saveSurvey, shareText, modal, surveys: S.surveys,
    makePDF: (html, name, foot) => savePDF(PDF.layoutPages(html, foot), name) });
  fenceUI(s, correctedView(s).P);
}
async function shareText(title, text) {
  if (navigator.share) { try { await navigator.share({ title, text: `${title}\n${text}` }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${title}\n${text}`); toast('List copied. Paste it into a message.'); } catch { modal(`<h3>${esc(title)}</h3><textarea rows="12" readonly>${esc(text)}</textarea>`); }
}
// Makes the PDF, then hands it over. A phone only opens its share sheet straight after a tap, so there it asks for one.
let making = false;
async function savePDF(pages, title) {
  if (making) return; making = true;
  try {
    const blob = await PDF.pagesToPDF(pages, title, (i, n) => toast(`Making the PDF, sheet ${i} of ${n}…`, 20000)); toast('PDF ready', 1200);
    const file = { name: `${title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Survey'}.pdf`, type: 'application/pdf', data: blob };
    if (matchMedia('(pointer: coarse)').matches && !await modal(`<h3>Your PDF is ready</h3><p>${pages.length} A4 sheet${pages.length > 1 ? 's' : ''}. Tap below, then choose Save to Files, Print, WhatsApp or Mail.</p>`, [{ label: 'Close', value: false }, { label: 'Share or save', value: true, cls: 'primary', check: () => { X.shareFile(file).then(r => { if (r === 'downloaded') toast(`Saved ${file.name}`); }); return true; } }])) return;
    if (!matchMedia('(pointer: coarse)').matches) { X.downloadFile(file); toast(`Saved ${file.name}`); }
  } catch (e) { console.error(e); toast('Could not make the PDF: ' + e.message, 5000); } finally { making = false; }
}

// ---------------- MOVE SURVEYS BETWEEN PHONE AND COMPUTER ----------------
const fileSafe = t => (t || 'survey').replace(/[^\w\-]+/g, '_').slice(0, 40);
async function sendSurveys(list) {
  if (!list.length) return toast('There are no surveys to send yet.');
  const name = list.length === 1 ? `${fileSafe(list[0].project.name)}_${list[0].id}.json` : `land-surveys-${S.newId()}.json`;
  const r = await X.shareFile({ name, type: 'application/json', data: S.exportSurveys(list) });
  if (r === 'downloaded') toast(`Saved ${name} to your downloads`, 4000);
}
async function openSurveyFile(file) {
  if (!file) return;
  if (run && run.phase !== 'done') return toast('Finish or pause the survey first.');
  try {
    const r = S.readBackup(await file.text()), n = a => `${a.length} survey${a.length === 1 ? '' : 's'}`;
    let put = r.fresh;
    if (r.newer.length && await confirmBox('Replace with the newer version?', `The file has later changes to ${r.newer.map(s => `<b>${esc(s.project.name || 'Untitled survey')}</b>`).join(', ')}. The version on this device will be replaced.`, 'Replace')) put = [...put, ...r.newer];
    if (put.length) { try { S.putSurveys(put); } catch { throw new Error('This device has no room left for these surveys. Delete old ones and try again.'); } }
    toast(put.length ? `Opened ${n(put)}` : r.same.length ? 'These surveys are already here, and nothing in the file is newer.' : r.bad ? 'The surveys in this file could not be read.' : 'No surveys were added.', 4500);
    if (put.length === 1 && put[0].status === 'complete') { stack.length = 1; show('result', { data: put[0].id }); }
    else if (put.length) { stack.length = 1; render(); }
  } catch (e) { toast(e.message, 4500); }
}
function renderTransfer() {
  const list = S.surveys();
  $('transferBody').innerHTML = `<div class="card flat"><div class="step-k">On this device</div><h3>Send surveys</h3>
      <p class="hint">Makes a file you can pass on by AirDrop, email, WhatsApp or iCloud Drive.</p>
      ${list.length ? `<div class="pick-list">${list.map(s => `<label class="check"><input type="checkbox" value="${esc(s.id)}" checked><span><b>${esc(s.project.name || 'Untitled survey')}</b><small>${R.fmtDate(s.created)}</small></span></label>`).join('')}</div>
      <button class="btn primary big wide mt" id="tSend">Send selected</button>` : '<p class="hint">No surveys saved on this device yet.</p>'}</div>
    <div class="card flat"><div class="step-k">On the other device</div><h3>Open a survey file</h3>
      <p class="hint">On your computer, open <b>${esc(location.host + location.pathname.replace(/index\.html$/, ''))}</b>, come to this page and choose the file. You can also drop it anywhere on the window.</p>
      <button class="btn big wide" id="tOpen">Choose file</button></div>
    <p class="hint">The file goes only where you send it. To bring your changes back to the phone, send the file from the computer the same way.</p>`;
  if ($('tSend')) $('tSend').onclick = () => { const ids = [...$('transferBody').querySelectorAll('input:checked')].map(x => x.value); ids.length ? sendSurveys(list.filter(s => ids.includes(s.id))) : toast('Select at least one survey.'); };
  $('tOpen').onclick = () => $('surveyFile').click();
}
$('surveyFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; await openSurveyFile(f); };
window.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
window.addEventListener('drop', e => { document.body.classList.remove('dropping'); if (e.dataTransfer?.files?.length) { e.preventDefault(); openSurveyFile(e.dataTransfer.files[0]); } });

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
  $('fTape').checked = !!cfg.tapeMode; $('fTapeRow').hidden = method === 'walk';
  document.querySelectorAll('#methodChoice .secs').forEach(e => e.textContent = cfg.cornerSeconds);
  ['fName', 'fClient', 'fSurveyNo', 'fLocation', 'fNotes'].forEach(id => $(id).value = '');
}
document.querySelectorAll('#methodChoice .opt').forEach(b => b.onclick = () => {
  method = b.dataset.v;
  document.querySelectorAll('#methodChoice .opt').forEach(o => o.classList.toggle('sel', o === b));
  $('fTapeRow').hidden = method === 'walk';
});
$('btnStart').onclick = () => {
  const s = {
    id: S.newId(), created: Date.now(), status: 'progress', method, practice: $('fPractice').checked,
    cornerSeconds: cfg.cornerSeconds, maxAcc: cfg.maxAcc,
    device: /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Smartphone',
    project: { name: $('fName').value.trim(), client: $('fClient').value.trim(), surveyNo: $('fSurveyNo').value.trim(),
      location: $('fLocation').value.trim(), surveyor: $('fSurveyor').value.trim(), notes: $('fNotes').value.trim(), ...landDetails('fx') },
    stations: [], track: [], walkCorners: {}, tapes: {}, tapeMode: method !== 'walk' && $('fTape').checked,
  };
  if (method !== 'walk' && cfg.tapeMode !== s.tapeMode) { cfg.tapeMode = s.tapeMode; S.saveSettings(cfg); }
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
  run = { survey, phase: 'warmup', follow: true, goodStreak: 0, recorder: null, layers: L.layerGroup().addTo(mapSurvey), actSig: '',
    accLimit: cfg.maxAcc, warmStart: Date.now(), recent: [], pendingOffset: null };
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
  const sh = document.querySelector('#v-survey .sheet'), side = innerWidth >= 900;      // on a computer the sheet is on the right
  const pt = mapSurvey.project([f.lat, f.lon]).add(side ? [sh.offsetWidth / 2, 0] : [0, sh.offsetHeight / 2]);
  mapSurvey.panTo(mapSurvey.unproject(pt), { animate: true, duration: 0.5 });
}
$('btnFollow').onclick = () => { if (!run) return; run.follow = !run.follow; $('btnFollow').classList.toggle('on', run.follow); const f = GPS.lastFix(); if (run.follow && f) panAboveSheet(f); };

function onRunFix(f) {
  if (!run || run.phase === 'done') return;
  if (f) {
    run.me.setLatLng([f.lat, f.lon]); run.accCircle.setLatLng([f.lat, f.lon]).setRadius(f.acc);
    if (run.follow) panAboveSheet(f);
    run.goodStreak = f.acc <= run.accLimit ? run.goodStreak + 1 : 0;
    run.recent.push(f); while (run.recent.length && f.t - run.recent[0].t > 10000) run.recent.shift();
    if (run.phase === 'warmup' && run.goodStreak >= 3) { run.phase = 'ready'; if (navigator.vibrate) navigator.vibrate(80); }
    if (run.phase === 'walking' && f.acc <= run.accLimit) {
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
  st.forEach(p => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="stn-label ${p.curve ? 'peg' : ''}">${esc(p.id)}</div>`, iconSize: null, iconAnchor: [9, 10] }) }).addTo(run.stnLayer));
  const ring = G.outline(st), last = st.length - 1, ll = p => [p.lat, p.lon];
  run.poly.setLatLngs(st.length >= 3 ? [...ring.filter(p => p.side < last), st[last]].map(ll) : st.map(ll));
  run.closing.setLatLngs(st.length >= 3 ? [...ring.filter(p => p.side === last), st[0]].map(ll) : []);
  if (s.method === 'walk') {
    run.stnLayer.clearLayers();
    s.track.forEach((p, i) => { if (p[4]) L.circleMarker([p[0], p[1]], { radius: 6, color: '#fff', weight: 2, fillColor: '#ff3b3b', fillOpacity: 1 }).addTo(run.stnLayer); });
  }
}

// The next point: a corner (A, B, C…) or, inside a curve, a numbered point after the last corner (A1, A2…).
function nextPoint(s) {
  const st = s.stations, used = id => st.some(x => x.id === id); let k = st.filter(x => !x.curve).length;
  if (!s.curving || !st.length) { while (used(stationLabel(k))) k++; return { id: stationLabel(k) }; }
  let i = st.length - 1; while (i > 0 && st[i].curve) i--;
  let j = st.length - i; while (used(st[i].id + j)) j++;
  return { id: st[i].id + j, curve: true };
}
// The curve that ends at the last recorded point, as corner indices (null when the last side is straight).
function openCurve(st) { const e = st.length - 1; let i = e - 1; while (i > 0 && st[i].curve) i--; return e >= 2 && st[e - 1].curve ? { from: i, last: e } : null; }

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

// Live area with the tapes so far; recomputed only when corners or tapes change.
function liveParcel(s) {
  const key = s.stations.length + JSON.stringify(s.tapes || {}) + s.stations[s.stations.length - 1].lat;
  if (run.liveKey !== key) { run.liveKey = key; try { run.liveP = A.adjustSurvey(s).P; } catch { run.liveP = G.computeParcel(s.stations, parcelOpts(s)); } }
  return run.liveP;
}

function updateGuide() {
  if (!run) return;
  const s = run.survey, f = GPS.lastFix(), st = s.stations, sim = GPS.simulator();
  const fresh = f && Date.now() - f.t < 6000;
  const good = fresh && f.acc <= run.accLimit;
  const usable = fresh && f.acc <= 60;            // weak but still worth recording (with a warning)
  const weak = fresh && f.acc > cfg.maxAcc;
  const accTxt = f ? `±${f.acc.toFixed(1)} m` : '—';
  const waited = (Date.now() - run.warmStart) / 1000;
  const acceptWeak = () => { run.accLimit = Math.max(cfg.maxAcc, Math.ceil(f.acc * 1.5)); run.goodStreak = 3; if (run.phase === 'warmup') run.phase = 'ready'; updateGuide(); };
  const weakTxt = weak ? `<br><b style="color:var(--warn,#b26a00)">Weak GPS (±${Math.round(f.acc)} m).</b> Keep still for the full time at each corner. Measure the sides with a tape so the lengths are right.` : '';
  const offTxt = weakTxt + (run.pendingOffset ? `<br><b>Offset:</b> corner is ${R.fmtDist(run.pendingOffset.dist, cfg.distUnit)} away at ${G.fmtBearing(run.pendingOffset.bearing)} from where you stand.` : '');
  const np = nextPoint(s), nextId = np.id, word = np.curve ? 'curve point' : 'corner';
  $('recBox').hidden = !(run.phase === 'recording' || run.phase === 'closure-recording' || run.phase === 'walk-corner');
  const simNote = (txt) => sim ? `<br><span class="badge practice">Practice</span> ${txt}` : '';
  const pauseBtn = { id: 'pause', label: 'Pause', on: back };

  // live stats overlay
  let live = '';
  if (s.method !== 'walk' && st.length) {
    if (f) live += `From ${st[st.length - 1].id}: <b>${G.quickDist(st[st.length - 1], f).toFixed(1)} m</b><br>`;
    if (st.length >= 3) { const P = liveParcel(s); live += `Area: <b>${R.fmtArea(P.area, cfg.primaryArea)}</b> (${st.length} corners)`; }
    else live += `${st.length} corner${st.length > 1 ? 's' : ''} recorded`;
    const tp = Object.values(s.tapes || {});
    if (tp.length) live += `<br>Tape: <b>${R.fmtTape(tp.reduce((a, b) => a + b, 0), cfg.tapeUnit)}</b> (${tp.length} side${tp.length > 1 ? 's' : ''})`;
  } else if (s.method === 'walk' && s.track.length > 1) {
    const tr = s.track; let d = 0; for (let i = 1; i < tr.length; i++) d += G.quickDist({ lat: tr[i - 1][0], lon: tr[i - 1][1] }, { lat: tr[i][0], lon: tr[i][1] });
    live = `Walked <b>${R.fmtDist(d, cfg.distUnit)}</b><br>${tr.length} points`;
    run.walked = d;
  }
  $('liveStats').innerHTML = live;

  const ph = run.phase;
  if (ph === 'warmup') {
    const stuck = waited > 30 && f && f.acc > cfg.maxAcc;
    guide('Getting ready', 'Waiting for an accurate GPS position',
      `Stand in the open, away from trees and walls. Hold the phone flat, screen facing up.<br>Accuracy now: <b>${accTxt}</b> (target ±${cfg.maxAcc} m or better).` +
      (GPS.gpsError() ? `<br><b style="color:var(--bad)">${esc(GPS.gpsError())}</b>` : '') +
      (f && f.acc > 100 ? '<br><b style="color:var(--bad)">Very low accuracy:</b> turn on <b>Precise Location</b>: iPhone Settings → Privacy &amp; Security → Location Services → Safari Websites → Precise Location ON.' : '') +
      (stuck && f.acc <= 100 ? `<br><b>Still ±${Math.round(f.acc)} m?</b> Walk to the most open spot, wait 1–2 minutes, and check <b>Precise Location</b> is on for Safari Websites. You can also continue now — every corner will be averaged and the report states the accuracy.` : '') +
      (!navigator.onLine ? '<br>No network: the first GPS fix can take 1–3 minutes. That is normal.' : '') +
      (!run.awake ? '<br><b>Tip:</b> set Settings → Display → Auto-Lock to <b>Never</b> during the survey.' : ''));
    return setActions([
      ...(usable && (waited > 30 || weak) ? [{ id: 'weak', label: `Continue with ±${Math.round(f.acc)} m`, cls: 'primary span', on: acceptWeak }]
        : [{ id: 'wait', label: 'Waiting for GPS…', cls: 'span', disabled: true, on: () => {} }]),
      pauseBtn]);
  }

  if (s.method === 'walk') return walkGuide({ f, good, usable, acceptWeak, accTxt, sim, simNote, pauseBtn });

  if (ph === 'ready') {
    // Back near the first corner: offer to join the last corner to it, so A is not marked twice.
    const dA = st.length >= 3 && usable && !sim?.moving ? G.quickDist(st[0], f) : 1e9, ownCurve = np.curve && st.filter(x => !x.curve).length < 2, lim = Math.max(5, Math.min(12, f?.acc || 5));
    run.nearA = dA < (run.nearA ? lim * 1.5 : lim);
    if (run.nearA && !ownCurve) {
      const z = st[st.length - 1].id, a = st[0].id;
      guide('All corners done?', `You are back near corner ${a}`,
        `Finish joins <b>${z}</b> to <b>${a}</b> with a ${st.at(-1).curve ? 'curve' : 'straight side'}. Don't mark ${a} again. You are <b>${dA.toFixed(1)} m</b> from ${a}.<br>Is there one more ${word} here, before ${a}? Then record ${nextId}.` + offTxt);
      return setActions([
        { id: 'join', label: `Finish: join ${z} to ${a}`, cls: 'ok big span', on: () => { run.pendingOffset = null; finishSurvey(); } },
        { id: 'rec', label: `Record ${word} ${nextId}`, on: () => { if (!good) acceptWeak(); startRecording('station'); } },
        { id: 'now', label: `Mark ${nextId} now`, on: () => markNow() },
        { id: 'chk', label: `Check ${a} again`, on: () => { run.phase = 'closure-prompt'; run.pendingOffset = null; updateGuide(); } },
        { id: 'off', label: run.pendingOffset ? `Offset ${R.fmtDist(run.pendingOffset.dist, cfg.distUnit)} ✓` : 'Not on corner?', on: () => openOffset() },
        tapeAction(st.length - 2), { id: 'undo', label: `Undo ${z}`, on: undoStation }, pauseBtn]);
    }
    if (!st.length) guide('Corner A', 'Stand exactly on the first corner',
      `Choose any corner of the boundary (a boundary stone or peg is ideal). Hold the phone directly above the mark and keep still, then tap <b>Record corner A</b>. Accuracy: <b>${accTxt}</b>.` +
      `<br>Can't stand on the corner (wall, tree, water)? Tap <b>Not on corner?</b>. Blue dot right on your spot? <b>Mark now</b> records instantly.` + offTxt + simNote('Simulated GPS is at corner A.'));
    else if (np.curve) {
      const z = st[st.length - 1], d = f ? G.quickDist(z, f) : 0;
      guide(`Curved side`, `Go to curve point ${nextId}`,
        `Follow the bend and put a peg or stone <b>on the boundary</b>, about 3 to 5 m (10 to 15 ft) on, closer where it bends sharply. Stand on it and record. You are <b>${d.toFixed(1)} m</b> from ${z.id}. Accuracy: <b>${accTxt}</b>.` +
        (z.curve ? '<br>Is the next point where the curve ends? Tap <b>Curve ends at the next corner</b>.' : '') + offTxt);
    } else {
      const d = f ? G.quickDist(st[st.length - 1], f) : 0;
      guide(`Corner ${nextId}`, `Walk to corner ${nextId}`,
        `Follow the boundary to ${st.at(-1).curve ? 'the point where the <b>curve ends</b>' : 'the next point where it <b>changes direction</b>'} and stand on it.${s.tapeMode ? ` Tape the distance from ${st[st.length - 1].id} as you go.` : ''} You are <b>${d.toFixed(1)} m</b> from ${st[st.length - 1].id}. Accuracy: <b>${accTxt}</b>.` +
        (!st.at(-1).curve ? '<br>Is this side round? Tap <b>Curve starts</b>.' : '') + (st.length >= 3 ? `<br>All corners done? Tap <b>Finish</b>.` : '') + offTxt +
        simNote(sim && sim.moving ? `Walking to the next corner… ${sim.distanceToTarget().toFixed(0)} m to go.` : sim ? 'Arrived — tap Record.' : ''));
    }
    return setActions([
      { id: 'rec', label: good ? `Record ${word} ${nextId}` : usable ? `Record ${nextId} (weak GPS ±${Math.round(f.acc)} m)` : 'Waiting for GPS…',
        cls: 'primary big span', disabled: !usable, on: () => { if (!good) acceptWeak(); startRecording('station'); } },
      { id: 'now', label: 'Mark now', disabled: !usable, on: () => markNow() },
      { id: 'off', label: run.pendingOffset ? `Offset ${R.fmtDist(run.pendingOffset.dist, cfg.distUnit)} ✓` : 'Not on corner?', on: () => openOffset() },
      ...(np.curve ? [{ id: 'cend', cls: 'span', label: st.at(-1).curve ? 'Curve ends at the next corner' : 'Not a curve', on: () => { delete s.curving; S.saveSurvey(s); updateGuide(); } }]
        : st.length ? [{ id: 'curve', cls: 'span', label: st.at(-1).curve ? 'Curve goes on: add another point' : `Curve starts at ${st.at(-1).id}`, on: () => { s.curving = true; S.saveSurvey(s); updateGuide(); } }] : []),
      ...(st.length >= 2 ? [tapeAction(st.length - 2)] : []),
      ...(st.length ? [{ id: 'undo', label: `Undo ${st[st.length - 1].id}`, on: undoStation }] : []),
      ...(st.length >= 3 ? [{ id: 'fin', label: 'Finish', cls: 'ok', on: () => { run.phase = 'closure-prompt'; run.pendingOffset = null; sim?.walkTo(0); updateGuide(); } }] : []),
      pauseBtn,
    ]);
  }
  if (ph === 'recording' || ph === 'closure-recording') {
    const which = ph === 'closure-recording' ? `${st[0].id} (closure check)` : nextId;
    guide(`Recording ${ph === 'closure-recording' ? 'corner' : word} ${which}`, 'Keep still…', 'Hold the phone steady over the mark. Averaging GPS readings.');
    return setActions([{ id: 'cancel', label: 'Cancel', cls: 'span', on: () => { run.recorder?.cancel(); run.phase = ph === 'closure-recording' ? 'closure-prompt' : 'ready'; updateGuide(); } }]);
  }
  if (ph === 'closure-prompt') {
    const d = f ? G.quickDist(st[0], f) : 0;
    guide('Closure check (recommended)', `Return to corner ${st[0].id}`,
      `Measuring the first corner again shows how far the GPS drifted during the survey. This check is printed on the survey report.${s.tapeMode ? ` Tape the last side, <b>${st[st.length - 1].id}–${st[0].id}</b>, too: it closes the tally.` : ''} You are <b>${d.toFixed(1)} m</b> from ${st[0].id}.` +
      simNote(sim && sim.moving ? `Walking back to A… ${sim.distanceToTarget().toFixed(0)} m to go.` : sim ? 'Arrived at A.' : ''));
    return setActions([
      { id: 'close', label: `Record ${st[0].id} again`, cls: 'primary big span', disabled: !usable, on: () => { if (!good) acceptWeak(); startRecording('closure'); } },
      tapeAction(st.length - 1),
      { id: 'skip', label: `Finish: join ${st[st.length - 1].id} to ${st[0].id}`, cls: 'ok', on: () => finishSurvey() },
      { id: 'more', label: 'Add more corners', on: () => { run.phase = 'ready'; sim?.walkTo(st.length); updateGuide(); } },
    ]);
  }
}

function walkGuide({ f, good, usable, acceptWeak, accTxt, sim, simNote, pauseBtn }) {
  const s = run.survey, tr = s.track, ph = run.phase;
  if (ph === 'ready') {
    guide('Walk the boundary', 'Stand at a corner to begin',
      `Walk slowly along the boundary line, keeping the phone flat. At sharp corners tap <b>Mark corner</b> and stand still for a few seconds. Accuracy: <b>${accTxt}</b>.`);
    return setActions([{ id: 'go', label: good ? 'Start walking' : usable ? `Start walking (weak GPS ±${Math.round(f.acc)} m)` : 'Waiting for GPS…', cls: 'primary big span', disabled: !usable, on: () => { if (!good) acceptWeak();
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
      { id: 'mark', label: 'Mark corner', cls: back ? '' : 'primary', disabled: !usable, on: () => { if (!good) acceptWeak(); startRecording('walk-corner'); } },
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
    seconds, maxAcc: run.accLimit,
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
        const pt = nextPoint(s), id = pt.id;
        addStation({ ...pt, ...res });
        toast(`${pt.curve ? 'Curve point' : 'Corner'} ${id} saved · ±${res.acc.toFixed(1)} m · ${res.n} readings${res.weak ? ' (weak)' : ''}`);
        run.phase = 'ready'; sim?.next(); promptTape();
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

// Instant capture: average of the last few seconds of fixes (the blue dot is on the spot right now).
async function markNow() {
  const s = run.survey, now = Date.now();
  const lim = Math.max(run.accLimit, 25);
  let pts = run.recent.filter(f => now - f.t <= 5000 && f.acc <= lim);
  if (!pts.length) { const f = GPS.lastFix(); if (!f) return toast('No GPS position yet.'); pts = [f]; }
  const res = GPS.averageSamples(pts);
  res.samples = pts.map(p => [+p.lat.toFixed(8), +p.lon.toFixed(8), p.acc, p.t]);
  res.instant = true;
  const last = s.stations.at(-1), gap = last && !run.pendingOffset ? G.inverse(last.lat, last.lon, res.lat, res.lon).s : 99;
  if (gap < 1 && !await confirmBox(`Mark ${last.id} twice?`, `You are only ${R.fmtDist(gap, cfg.distUnit)} from ${last.id}. Mark another point here?`, 'Mark it')) return;
  if (!run || run.survey !== s) return;
  const pt = nextPoint(s), id = pt.id;
  addStation({ ...pt, ...res });
  if (navigator.vibrate) navigator.vibrate(60);
  toast(`${pt.curve ? 'Curve point' : 'Corner'} ${id} marked instantly · ±${res.acc.toFixed(1)} m · ${res.n} reading${res.n > 1 ? 's' : ''}`);
  GPS.simulator()?.next();
  updateGuide(); promptTape();
}

function addStation(st) {
  const s = run.survey, n = s.stations.length;
  if (n && s.tapes) delete s.tapes[n - 1];      // a closing side taped earlier no longer exists
  s.stations.push({ ...st, ...(run.pendingOffset ? { offset: run.pendingOffset } : {}) });
  run.pendingOffset = null;
  S.saveSurvey(s); drawStations();
}

// ---- Tape measurements ----
const sideName = (s, i) => `${s.stations[i].id}–${s.stations[(i + 1) % s.stations.length].id}`;
function tapeAction(i) {
  const s = run.survey, d = s.tapes?.[i];
  return { id: 'tape', cls: 'span', label: d ? `Tape ${sideName(s, i)}: ${R.fmtTape(d, cfg.tapeUnit)} ✓` : `Enter tape length ${sideName(s, i)}`, on: () => editTape(s, i) };
}
// After each point: the length of the side just finished, then which way a finished curve bends. Lines across the plot come in the tape guide.
async function promptTape() {
  const r = run, s = r.survey, st = s.stations, n = st.length, c = openCurve(st);
  if (s.tapeMode && n >= 2) await editTape(s, n - 2, 'Later');
  if (run !== r || st.length !== n) return;
  if (run === r && st.length === n && c && !st[c.last].curve) await askBend(s, c.from, st[c.last].id);
}
// Tape cannot tell a curve that bulges out from one that bulges in, so the person says which it is.
async function askBend(s, from, toId) {
  const v = await modal(`<h3>Which way does the curve ${esc(s.stations[from].id)}–${esc(toId)} bend?</h3><p>Think of a straight line from ${esc(s.stations[from].id)} to ${esc(toId)}. Is your land bigger or smaller than that line?</p>`,
    [{ label: 'Outwards (land is bigger)', value: 'out', cls: 'primary' }, { label: 'Inwards (land is smaller)', value: 'in' }, { label: 'Both ways / not sure', value: 'no' }]);
  if (!v) return;
  if (v === 'no') delete s.stations[from].bend; else s.stations[from].bend = v;
  S.saveSurvey(s); if (run && run.phase !== 'done') updateGuide();
}
const editTape = (s, i, cancelLabel) => tapePair(s, i, (i + 1) % s.stations.length, cancelLabel, i);
async function tapePair(s, ia, ib, cancelLabel = 'Cancel', i = `d${Math.min(ia, ib)}-${Math.max(ia, ib)}`) {
  const a = s.stations[ia], b = s.stations[ib], straight = a.curve || b.curve || typeof i === 'string';
  const pa = A.stationCorrected(a), pb = A.stationCorrected(b);
  const d = await askTape({ title: `${straight ? 'Straight line' : 'Tape length'} ${a.id} to ${b.id}`, straight, value: s.tapes?.[i], slope: A.slopeOf(s, i), gps: G.inverse(pa.lat, pa.lon, pb.lat, pb.lon).s, limit: A.sideLimit(a, b), cancelLabel });
  if (d == null) return false;
  s.tapes = s.tapes || {};
  A.setTape(s, i, d, askTape.info);
  S.saveSurvey(s);
  if (run && run.phase !== 'done') updateGuide();
  return true;
}

// Reads a feet + inches (or metres) pair of inputs. Returns metres, 0 when empty, NaN when invalid.
function readTape(big, small, unit) {
  const v = x => { const t = String(x?.value ?? '').trim().replace(',', '.'); return t === '' ? 0 : Number(t); };
  if ([big, small].some(x => x?.validity?.badInput)) return NaN;
  const x = v(big), y = unit === 'ft' ? v(small) : 0;
  return x < 0 || y < 0 ? NaN : +(unit === 'ft' ? (x + y / 12) * G.FT : x).toFixed(4);
}
// Tape dialog. Resolves to metres, 0 = remove, null = not entered.
// Long line: GPS leads the person from corner to corner and says where each stick goes, so a short tape can go stick to stick.
// Standing on the first corner cancels most of the GPS error: the same shift is applied to every reading after it.
async function walkLine(s, a, b, D) {
  const u = cfg.tapeUnit, f = m => u === 'ft' ? `${Math.round(m / G.FT)} ft` : `${m.toFixed(1)} m`, opts = u === 'ft' ? [50, 100, 165].map(v => v * G.FT) : [15, 30, 50];
  let len = opts.includes(cfg.reach) ? cfg.reach : opts[1], n = 1, k = 0, shift = null, rec = null, near = [];
  const pl = G.localPlane([a, b]), A0 = pl.project(a.lat, a.lon), B0 = pl.project(b.lat, b.lon), L = Math.hypot(B0.x - A0.x, B0.y - A0.y), ux = (B0.x - A0.x) / L, uy = (B0.y - A0.y) / L;
  const count = () => { n = Math.max(2, Math.ceil(D / len - 1e-6)); };
  const p = modal(`<h3>${esc(a.id)} to ${esc(b.id)}, about ${f(D)}</h3><div id="wBody"></div>`, [{ label: 'Close', value: false }, { label: 'All sticks placed: enter length', value: true, cls: 'primary' }]);
  const start = () => { count(); $('wBody').innerHTML = `<p class="hint">Your tape is</p><div class="row gap">${opts.map((o, i) => `<button class="btn sm ${o === len ? 'primary' : ''}" type="button" data-o="${i}">${f(o)}</button>`).join('')}</div>
      <p>${D <= len ? 'Your tape reaches in one pull, so a stick is only to keep it straight. ' : ''}You need <b>${n - 1} stick${n > 2 ? 's' : ''}</b> on the way, one every <b>${f(D / n)}</b>.</p>
      <ol class="hint"><li>Put a tall pole with a bright cloth at <b>${esc(b.id)}</b>.</li><li>Stand on <b>${esc(a.id)}</b>, hold still and tap Start.</li><li>Walk towards ${esc(b.id)}. The app says where each stick goes.</li><li>Look back along the sticks and move any that is out of line, then tape from stick to stick.</li></ol>
      <button class="btn primary big wide" type="button" id="wGo">I am at ${esc(a.id)}: Start</button><p class="hint" id="wMsg"></p>`;
    $('wBody').querySelectorAll('[data-o]').forEach(x => x.onclick = () => { len = cfg.reach = opts[+x.dataset.o]; S.saveSettings(cfg); start(); });
    $('wGo').onclick = () => { $('wGo').disabled = true; if (s.practice) { const sim = GPS.startSimulation(a); sim.corners = [a, b]; sim.pos = { lat: a.lat, lon: a.lon }; } else GPS.startGPS(); GPS.keepAwake(true);
      rec = new GPS.Recorder({ seconds: 10, maxAcc: 25, onProgress: q => { if ($('wMsg')) $('wMsg').textContent = `Hold still… ${Math.min(10, Math.floor(q.elapsed))} of 10 seconds. ${GPS.gpsError() || ''}`; },
        onDone: r => { rec = null; const q = pl.project(r.lat, r.lon); shift = { x: A0.x - q.x, y: A0.y - q.y }; k = 1; GPS.simulator()?.walkTo(1); live(); }, onFail: m => { rec = null; $('wGo').disabled = false; $('wMsg').textContent = m; } }); }; };
  const live = () => { $('wBody').innerHTML = `<div class="next-tape"><small id="wT"></small><b id="wD">…</b><span id="wS"></span></div><div id="wPic"></div><p class="hint" id="wAcc"></p>
      <button class="btn primary big wide" type="button" id="wPut"></button><p class="hint">GPS brings you close. Use your eyes for the final spot: the stick must stand in line between ${esc(a.id)} and the pole at ${esc(b.id)}.</p>`;
    $('wPut').onclick = () => { k++; if (k >= n) { $('wBody').innerHTML = `<div class="okbox"><b>All ${n - 1} sticks are placed ✓</b> Check that they stand in one line. Then tape from ${esc(a.id)} to the first stick, and on to ${esc(b.id)}. Enter each piece with <b>Add another piece</b>.</div>`; return; } show1(); };
    show1(); };
  const show1 = () => { if (!$('wPut')) return; $('wT').textContent = `Stick ${k} of ${n - 1}`; $('wPut').textContent = `Stick ${k} placed`;
    if (!near.length) return;
    const x = near.reduce((q, v) => q + v.x, 0) / near.length + shift.x - A0.x, y = near.reduce((q, v) => q + v.y, 0) / near.length + shift.y - A0.y;
    const go = L * k / n - (x * ux + y * uy), side = x * uy - y * ux;                   // side + = right of the line when facing b
    $('wD').textContent = Math.abs(go) < 1 ? 'Stop here' : go > 0 ? `Go ahead ${f(go)}` : `Go back ${f(-go)}`;
    $('wS').textContent = Math.abs(side) < 1 ? 'You are on the line' : `Step ${f(Math.abs(side))} to the ${side > 0 ? 'left' : 'right'}`;
    $('wAcc').textContent = `Facing ${b.id}. GPS ±${near.at(-1).acc.toFixed(0)} m, less after starting at ${a.id}.`;
    const X = 60 + Math.max(-45, Math.min(45, side * 6)), Y = 20 + Math.max(0, Math.min(90, go * 3));
    $('wPic').innerHTML = `<svg viewBox="0 0 120 130" style="display:block;height:150px;margin:0 auto" role="img" aria-label="You and the next stick"><path d="M60 4V126" stroke="#13202c" stroke-width="2" stroke-dasharray="5 4"/><path d="M60 8v16M52 24h16" stroke="#c00000" stroke-width="4" stroke-linecap="round"/><circle cx="${X}" cy="${Y}" r="8" fill="#1677ff" stroke="#fff" stroke-width="3"/></svg>`; };
  const off = GPS.onFix(q => { if (!q || !shift) return; near.push({ ...pl.project(q.lat, q.lon), acc: q.acc }); near = near.slice(-3); show1(); });
  start();
  const v = await p; rec?.cancel(); off(); GPS.stopGPS(); GPS.keepAwake(false); return v;
}
async function askTape({ title, value, gps, limit, straight, slope = null, open = false, source = 'GPS says', cancelLabel = 'Cancel' }) {
  let parts = 0, warned = null, result = null, rise = slope?.rise || 0, deg = slope?.deg || 0, stopTilt = null, sloped = false;
  askTape.info = null; if (slope && !slope.pieces) value = slope.along;
  const flat = d => deg > 0 ? d * Math.cos(deg * Math.PI / 180) : rise > 0 ? (rise < d ? Math.sqrt(d * d - rise * rise) : NaN) : d;      // tape along a slope → level distance
  const unit = () => cfg.tapeUnit;
  const fill = m => { const v = R.toFtIn(m || 0); $('tA').value = m ? (unit() === 'ft' ? v.ft : m.toFixed(2)) : ''; if ($('tB')) $('tB').value = m && unit() === 'ft' && v.inch ? v.inch : ''; };
  const draw = m => {
    const u = unit();
    $('tIn').innerHTML = `<label>${u === 'ft' ? 'Feet' : 'Metres'}<input id="tA" type="number" inputmode="decimal" step="any" min="0"></label>` +
      (u === 'ft' ? '<label>Inches<input id="tB" type="number" inputmode="decimal" step="any" min="0"></label>' : '');
    $('modalCard').querySelectorAll('[data-u]').forEach(b => b.classList.toggle('primary', b.dataset.u === u));
    $('tGps').textContent = `${source} about ${R.fmtTape(gps, u)}.`;
    $('tSum').textContent = parts ? `Added so far: ${R.fmtTape(parts, u)}. Enter the next piece.` : '';
    fill(m); $('tIn').oninput = showFlat; slopeIn(); showFlat();
  };
  const say = t => { $('tMsg').hidden = !t; $('tMsg').textContent = t || ''; };
  const read = () => readTape($('tA'), $('tB'), unit());
  const showFlat = () => { const d = read(), f = flat(d); $('tFlat').textContent = !(rise > 0 || deg > 0) ? '' : !(d > 0) ? 'Now enter the tape length above.' : !(f > 0) ? 'The height cannot be more than the tape length.' : `Level distance: ${R.fmtTape(f, unit())}. This is what is saved.`; };
  const slopeIn = () => { $('tRise').innerHTML = `One end is higher by${lenInputs('tH', rise)}`; $('tRise').querySelectorAll('input').forEach(i => i.oninput = () => { rise = readLen('tH') || 0; if (rise > 0) { deg = 0; $('tDeg').value = ''; } showFlat(); }); };
  const check = () => {
    const d = flat(read()), tot = +(parts + d).toFixed(4);
    if (!(d >= 0) || !(tot > 0)) { say('Enter the measured length.'); return false; }
    if (Math.abs(tot - gps) > limit && warned !== tot) {
      warned = tot;
      say(`You entered ${R.fmtTape(tot, unit())}, but ${source === 'GPS says' ? source : 'the app expects'} about ${R.fmtTape(gps, unit())}. Check the tape and the number. If it is right, tap Save again.`);
      return false;
    }
    result = tot; stopTilt?.(); const on = rise > 0 || deg > 0;
    askTape.info = parts ? (sloped || on ? { along: tot, pieces: true } : null) : on ? { along: read(), ...(deg > 0 ? { deg } : { rise }) } : null; return true;
  };
  const p = modal(`<h3>${esc(title)}</h3>
    <div class="row gap"><button class="btn sm" type="button" data-u="ft">Feet + inches</button><button class="btn sm" type="button" data-u="m">Metres</button></div>
    <div class="grid2" id="tIn"></div>
    <p id="tSum" class="hint"></p>
    <button class="btn sm wide" type="button" id="tMore">+ Side longer than the tape? Add another piece</button>
    <details class="slope" ${open || slope ? 'open' : ''}><summary>Does the ground go up or down here?</summary>
      <p class="hint">Pull the tape straight from point to point, up the slope. Then give <b>one</b> of these and the app works out the level distance.</p>
      <label id="tRise"></label>
      <label>Or the slope of the tape<span class="unit-in one"><input id="tDeg" type="number" inputmode="decimal" step="any" min="0" max="60"><i>°</i></span></label>
      <button class="btn sm wide" type="button" id="tTilt">Read the slope with this phone</button>
      <p class="hint" id="tTiltMsg">Lay the phone on the tight tape, long side along it, screen up, then tap.</p>
      <p class="hint"><b id="tFlat"></b></p>
      <p class="hint">If there is a hump or a dip on the way, measure to the top first, tap <b>Add another piece</b>, then go on. Each piece has its own slope.</p></details>
    <p class="hint"><span id="tGps"></span> Hold the tape tight and level, or use the slope help above${straight ? ', <b>straight from point to point</b>, not around the bend' : ''}.</p>
    <div class="warnbox" id="tMsg" hidden></div>`,
    [{ label: cancelLabel, value: null }, ...(value ? [{ label: 'Remove', value: 0, cls: 'danger' }] : []), { label: 'Save', value: 'save', cls: 'primary', check }]);
  draw(value); if (deg > 0) { $('tDeg').value = +deg.toFixed(1); showFlat(); }
  $('tDeg').oninput = () => { deg = Math.min(60, parseFloat($('tDeg').value) || 0); if (deg > 0) { rise = 0; slopeIn(); } showFlat(); };
  $('tTilt').onclick = async () => {
    const msg = t => { if ($('tTiltMsg')) $('tTiltMsg').textContent = t; }, none = 'This phone did not give its tilt. Use the height instead, or the Level in the Measure app.';
    try { if (window.DeviceOrientationEvent?.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return msg('Motion access was not allowed. Type the height or the degrees instead.'); } catch { return msg(none); }
    stopTilt?.(); const got = [], on = e => { if (e.beta != null) got.push(e.beta); };
    window.addEventListener('deviceorientation', on); msg('Hold still…');
    const t = setTimeout(() => { stopTilt?.(); if (got.length < 3) return msg(none); const v = GPS.median(got.slice(got.length >> 1).map(Math.abs)); if (v > 60) return msg('Lay the phone flat on the tape, screen up, and tap again.'); $('tDeg').value = v.toFixed(1); $('tDeg').oninput(); msg(`Slope ${v.toFixed(1)}°.`); }, 2500);
    stopTilt = () => { clearTimeout(t); window.removeEventListener('deviceorientation', on); stopTilt = null; };
  };
  $('modalCard').querySelectorAll('[data-u]').forEach(b => b.onclick = () => { const m = read(); cfg.tapeUnit = b.dataset.u; S.saveSettings(cfg); draw(m > 0 ? m : 0); });
  $('tMore').onclick = () => { const d = flat(read()); if (!(d > 0)) return say('Enter the first piece, then tap this.'); parts = +(parts + d).toFixed(4); say(''); sloped = sloped || rise > 0 || deg > 0; rise = deg = 0; $('tDeg').value = ''; draw(0); $('tA').focus(); };
  const v = await p; stopTilt?.();
  return v === 'save' ? result : v;
}

// Compass (iPhone needs a permission tap). Calls back with magnetic heading in degrees.
async function startCompass(cb) {
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    const r = await DeviceOrientationEvent.requestPermission();
    if (r !== 'granted') throw new Error('Compass permission was not given.');
  }
  const h = e => { let hd = e.webkitCompassHeading; if (hd == null && e.absolute && e.alpha != null) hd = 360 - e.alpha; if (hd != null && isFinite(hd)) cb(hd); };
  window.addEventListener('deviceorientation', h, true); window.addEventListener('deviceorientationabsolute', h, true);
  return () => { window.removeEventListener('deviceorientation', h, true); window.removeEventListener('deviceorientationabsolute', h, true); };
}

// Ask for "corner is X m away in direction Y" (from where the phone is). Returns {dist (m), bearing (true °)} or null.
async function askOffset(initial = {}, { compass = true, title = 'Corner offset' } = {}) {
  const ft = cfg.distUnit === 'ft', f = ft ? 1 / G.FT : 1;
  const dirs = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
  let stopCompass = null, heading = null;
  const p = modal(`<h3>${esc(title)}</h3>
    <p>Stand where you can (with good GPS) and tell the app where the real corner is from you.</p>
    <label>Distance to the corner (${ft ? 'feet' : 'metres'})<input id="oDist" type="number" inputmode="decimal" step="0.1" min="0" value="${initial.dist ? (initial.dist * f).toFixed(2) : ''}"></label>
    <label>Direction to the corner (bearing °, 0 = north)<input id="oBear" type="number" inputmode="decimal" step="1" min="0" max="360" value="${initial.bearing != null ? Math.round(initial.bearing) : ''}"></label>
    ${compass ? `<button class="btn wide" id="oCompass" type="button">🧭 Point phone at the corner &amp; capture</button><div class="hint" id="oHead"></div>` : ''}
    <div class="dir-grid">${dirs.map(([n, b]) => `<button class="btn sm" type="button" data-b="${b}">${n}</button>`).join('')}</div>`,
    [{ label: 'Cancel', value: false }, ...(initial.dist ? [{ label: 'Remove offset', value: 'remove', cls: 'danger' }] : []), { label: 'Save', value: true, cls: 'primary' }]);
  $('modalCard').querySelectorAll('[data-b]').forEach(b => b.onclick = () => { $('oBear').value = b.dataset.b; });
  const cbtn = $('oCompass');
  if (cbtn) cbtn.onclick = async () => {
    if (heading != null && stopCompass) { $('oBear').value = Math.round(G.norm360(heading + (cfg.declination || 0))); $('oHead').textContent = 'Direction captured.'; return; }
    try {
      stopCompass = await startCompass(hd => { heading = hd; $('oHead').innerHTML = `Compass: <b>${Math.round(G.norm360(hd + (cfg.declination || 0)))}°</b> — hold the phone flat, top edge pointing at the corner, then tap the button again.`; });
      cbtn.textContent = '🧭 Capture this direction';
      setTimeout(() => { if (heading == null) $('oHead').textContent = 'No compass reading on this device — type the bearing or pick a direction.'; }, 2500);
    } catch (e) { $('oHead').textContent = e.message; }
  };
  const v = await p;
  stopCompass?.();
  if (v === 'remove') return { remove: true };
  if (!v) return null;
  const dist = parseFloat($('oDist').value) / f, bearing = parseFloat($('oBear').value);
  if (!(dist > 0) || !isFinite(bearing)) { toast('Enter both a distance and a direction.'); return null; }
  return { dist, bearing: G.norm360(bearing), method: heading != null ? 'compass' : 'entered' };
}

async function openOffset() {
  const r = await askOffset(run.pendingOffset || {});
  if (!r) return;
  run.pendingOffset = r.remove ? null : r;
  run.actSig = ''; updateGuide();
  if (!r.remove) toast('Offset saved — now record or mark this corner.');
}

async function undoStation() {
  const s = run.survey, last = s.stations[s.stations.length - 1];
  if (!await confirmBox(`Remove ${last.id}?`, 'The last recorded point will be deleted so you can record it again.', 'Remove', 'danger')) return;
  const n = s.stations.length;
  for (const k of Object.keys(s.tapes || {})) if (+k >= n - 2 || k.endsWith(`-${n - 1}`)) delete s.tapes[k];
  s.stations.pop(); if (last.curve || s.stations.at(-1)?.curve) s.curving = true; else delete s.curving;
  S.saveSurvey(s); drawStations();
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
  if (s.tapeMode && !s.tapes?.[s.stations.length - 1]) {
    run.phase = 'closure-prompt'; updateGuide();
    await editTape(s, s.stations.length - 1, 'Skip');
    if (!run || run.survey !== s) return;
  }
  if (s.stations.at(-1).curve) {                                  // the last curve runs into the first corner
    const c = G.curvesOf(s.stations).find(x => x.to === 0), n = s.stations.length;
    if (c && c.from !== 0) {
      if (!s.stations[c.from].bend) { await askBend(s, c.from, s.stations[0].id); if (!run || run.survey !== s) return; }
    }
  }
  delete s.curving; A.tidyTapes(s);
  s.status = 'complete'; s.completed = Date.now();
  S.saveSurvey(s);
  endRun();
  show('result', { replace: true, data: s.id });
  if (await modal('<h3>The boundary is finished</h3><p>Next, whose land is beside yours? The app goes round the plot side by side, shows which side it means, and asks for the owner and the plot number. They are written on the plan.</p>', [{ label: 'Later', value: false }, { label: 'Start', value: true, cls: 'primary' }])) askNext(S.getSurvey(s.id));
}
// Asks who is next to each side; with a corner given, only for the side that starts there.
async function askNext(s, from) { if (!s) return; await askNeighbours(s, correctedView(s).sc.stations, { modal, save: S.saveSurvey, fmtLen: m => R.fmtTape(m, cfg.tapeUnit), from }); renderResult(s.id, true); }

// ---------------- RESULT ----------------
let mapResult, dragMode = false, guideOpen = false;
// The corrected survey (same object shape as a survey, stations moved to their corrected positions).
function correctedView(s) {
  const Ad = A.adjustSurvey(s); settle(s.features, Ad.corrected);
  return { Ad, sc: { ...s, stations: Ad.corrected, adjustment: Ad.corrected_ ? Ad : null }, P: Ad.P };
}
async function loadTerrain(sc) {
  const key = sc.id + ':' + sc.stations.map(p => p.lat.toFixed(6) + ',' + p.lon.toFixed(6)).join(';');
  if (terrainCache.has(key)) return terrainCache.get(key);
  const t = await Promise.race([T.analyse(sc.stations), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))]);
  terrainCache.set(key, t);
  return t;
}
function tallyBox(t, s) {
  if (!t) return '<div class="warnbox" style="margin-top:0">No tape lengths entered yet. The area is from GPS only.</div>';
  const f = m => R.fmtTape(m, cfg.tapeUnit), diff = t.tapeSum - t.gpsSum;
  const rows = `<table class="mini"><tbody>
    <tr><td>Sides taped</td><td class="r"><b>${t.taped} of ${t.sides}</b></td></tr>
    <tr><td>Tape total</td><td class="r"><b>${f(t.tapeSum)}</b></td></tr>
    <tr><td>GPS total, same sides</td><td class="r">${f(t.gpsSum)} (${diff >= 0 ? '+' : '−'}${f(diff)})</td></tr>
    ${t.complete ? `<tr><td>Gap back at ${esc(s.stations[0].id)} before adjusting</td><td class="r">${f(t.gap)}</td></tr><tr><td>Gap after adjusting</td><td class="r"><b>0</b></td></tr>` : ''}</tbody></table>`;
  const list = a => a.map(esc).join(', ');
  if (t.ok) return `<div class="okbox" style="margin-top:0"><b>Tallied ✓</b> All sides match your tape and the boundary closes at ${esc(s.stations[0].id)}.</div>${rows}`;
  if (!t.complete && !s.fullTape && !t.flagged.length && !t.unfit.length && !t.suspects?.length) return `<div class="okbox" style="margin-top:0"><b>No disagreement found.</b> Sides without a tape length are worked out from the other lengths and GPS.</div>${rows}`;
  return `<div class="warnbox" style="margin-top:0"><b>Not tallied yet.</b>${s.fullTape && t.missing.length ? `<br>Still to tape: <b>${list(t.missing)}</b>.` : ''}` +
    (t.flagged.length ? `<br>Measure again, tape and GPS differ a lot: ${t.flagged.map(x => `<b>${esc(x.line)}</b> (tape ${f(x.measured)}, GPS ${f(x.gps)})`).join(', ')}.` : '') +
    (t.suspects?.length ? '<br>Some lengths do not agree. See the <b>tape guide</b> above for which to measure again.' : '') +
    (t.unfit.length ? `<br>These lengths cannot all be true together: <b>${list(t.unfit)}</b>.` : '') + `</div>${rows}`;
}
function renderResult(id, keepView = false) {
  const s = S.getSurvey(id);
  if (!s) { stack.pop(); return render(); }
  $('title').textContent = s.project.name || 'Survey result';
  const { Ad, sc, P } = correctedView(s);
  const Praw = Ad.Praw, corr = Ad.corrected_;
  if (!mapResult) mapResult = makeMap('mapResult', { zoomControl: true });
  setTimeout(() => mapResult.invalidateSize(), 50);
  if (mapResult._lg) mapResult._lg.remove();
  const lg = mapResult._lg = L.layerGroup().addTo(mapResult);
  const ll = G.outline(sc.stations).map(p => [p.lat, p.lon]);
  if (corr) L.polygon(G.outline(s.stations).map(p => [p.lat, p.lon]), { color: '#ffffff', weight: 2, dashArray: '6 6', fill: false, opacity: 0.9, interactive: false }).addTo(lg);
  L.polygon(ll, { color: '#ff3b3b', weight: 3, fillOpacity: 0.12, interactive: false }).addTo(lg);
  sc.stations.forEach((p, i) => {
    const mk = L.marker([p.lat, p.lon], { draggable: dragMode, autoPan: true,
      icon: L.divIcon({ className: '', html: `<div class="stn-label ${dragMode ? 'drag' : ''} ${p.curve ? 'peg' : ''}">${esc(p.id)}</div>`, iconSize: null, iconAnchor: [9, 10] }) }).addTo(lg);
    if (dragMode) mk.on('dragend', e => {
      const q = e.target.getLatLng(); readForm();
      s.stations[i].manual = { lat: q.lat, lon: q.lng };
      S.saveSurvey(s); renderResult(id, true); toast(`Corner ${p.id} moved — corrected area updated`);
    });
    const q = sc.stations[(i + 1) % sc.stations.length];
    if (sc.stations.length <= 40 && P.lines[i].arc == null) L.marker([(p.lat + q.lat) / 2, (p.lon + q.lon) / 2], { icon: L.divIcon({ className: '', html: `<div class="len-label">${R.fmtDist(P.lines[i].length, cfg.distUnit)}</div>`, iconSize: null, iconAnchor: [24, 9] }), interactive: false }).addTo(lg);
  });
  const outl = P.curves.length ? G.outline(sc.stations) : [];
  P.curves.forEach(c => { const q = c.sides.flatMap(i => outl.filter(p => p.side === i)), m = q[Math.floor(q.length / 2)];
    L.marker([m.lat, m.lon], { icon: L.divIcon({ className: '', html: `<div class="len-label">⌒ ${R.fmtDist(c.arc, cfg.distUnit)}</div>`, iconSize: null, iconAnchor: [24, 26] }), interactive: false }).addTo(lg); });
  const fg = L.layerGroup().addTo(lg), drawF = () => drawFeatures(mapResult, fg, sc);
  if (mapResult._df) mapResult.off('zoomend', mapResult._df);
  mapResult._df = drawF; mapResult.on('zoomend', drawF);
  if (!keepView) mapResult.fitBounds(L.latLngBounds(ll), { padding: [40, 40] });

  drawF();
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
  const diff = P.area - Praw.area;
  const compare = corr ? `<div class="compare">
      <div><span>As measured (GPS only)</span><b>${R.fmtArea(Praw.area, prim)}</b><small>± ${R.fmtArea(Praw.sigmaArea * 1.96, prim)}</small></div>
      <div class="hl"><span>Corrected</span><b>${R.fmtArea(P.area, prim)}</b><small>± ${R.fmtArea(P.sigmaArea * 1.96, prim)}</small></div>
      <div><span>Difference</span><b>${diff >= 0 ? '+' : '−'}${R.fmtArea(Math.abs(diff), prim)}</b><small>${(diff / Praw.area * 100).toFixed(2)}%</small></div>
    </div><ul class="corr-notes">${Ad.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '';

  const ft = cfg.distUnit === 'ft', uf = ft ? 1 / G.FT : 1, ul = ft ? 'ft' : 'm';
  const tapes = s.tapes || {}, tu = cfg.tapeUnit;
  const tapeIn = (k, d) => {
    const v = d ? R.toFtIn(d) : null, f = (part, val, ph) => `<input class="tape" data-i="${k}" data-p="${part}" type="number" inputmode="decimal" step="any" min="0" value="${val}" placeholder="${ph}" aria-label="${ph}">`;
    return `<span class="tape-in">${tu === 'ft' ? f('a', v ? v.ft : '', 'ft') + f('b', v && v.inch ? v.inch : '', 'in') : f('a', d ? d.toFixed(2) : '', 'm')}</span>`;
  };
  // Curved sides and the straight lines that fix their shape and the shape of the whole plot
  const curveBox = P.curves.map(c => {
    const from = s.stations[c.from];
    return `<div class="curve-box"><b>Curved side ${esc(c.name)}</b>
      <p class="hint">Around the bend <b>${R.fmtDist(c.arc, cfg.distUnit)}</b>, straight across <b>${R.fmtDist(c.chord, cfg.distUnit)}</b>${c.radius && c.radius < 1000 ? `, radius ${R.fmtDist(c.radius, cfg.distUnit)}` : ''}. The curve ${c.extra >= 0 ? 'adds' : 'takes away'} <b>${G.fmtNum(Math.abs(c.extra) / G.FT ** 2, 0)} sq ft</b>.</p>
      ${c.from === c.to ? '' : `<div class="seg three" role="group" aria-label="Bend">${[['out', 'Bends out'], ['in', 'Bends in'], ['', 'Not sure']].map(([v, t]) => `<button type="button" aria-selected="${(from.bend || '') === v}" data-bend="${c.from}" data-v="${v}">${t}</button>`).join('')}</div>`}
      </div>`; }).join('');
  // The tape guide: which lengths to measure, in order, with the distance to expect
  const about = m => tu === 'ft' ? `${Math.round(m / G.FT)} ft` : `${m.toFixed(1)} m`;
  const plan = A.tapePlan(s, Ad), next = plan?.left[0], sus = Ad.tally?.suspects || [], nm = t => `${esc(s.stations[t.a].id)}–${esc(s.stations[t.b].id)}`;
  const guideBox = !plan ? '' : `<h2 class="sec">Tape guide</h2><div class="card flat guide-card">
      <div class="bar"><i style="width:${Math.round(plan.done / Math.max(1, plan.done + plan.left.length) * 100)}%"></i></div>
      <p class="hint" style="margin:6px 0 10px"><b>${plan.done} of ${plan.done + plan.left.length}</b> lengths measured${plan.full ? ' (full check)' : ''}.${sus.length ? '' : ` Area known to <b>± ${R.fmtArea(P.sigmaArea * 1.96, 'sqft')}</b>`}${next && !sus.length ? `, about ± ${R.fmtArea(plan.after, 'sqft')} when all are done` : ''}${sus.length ? '' : '.'}</p>
      ${sus.length ? `<div class="warnbox" style="margin-top:0"><b>These lengths do not agree with each other.</b> Measure ${sus.length > 1 ? 'one of these' : 'this one'} again:${sus.map(x => `<br><b>${esc(x.line)}</b>: you entered ${R.fmtTape(x.measured, tu)}, the others say about ${about(x.should)} <button class="btn sm" data-step="${x.key}" style="margin-top:6px">Measure again</button>`).join('')}</div>` : ''}
      ${next ? `<div class="next-tape"><small>${next.side ? 'Next: along the boundary, straight from point to point' : next.check ? 'Next: check line, to catch a wrong reading' : 'Next: straight across the plot'}</small><b>${esc(s.stations[next.a].id)} → ${esc(s.stations[next.b].id)}</b><span>about ${about(next.length)}</span></div>
      <div class="btn-grid"><button class="btn primary big span" data-step="${next.key}">Enter length ${nm(next)}</button><button class="btn" id="gMap">Show on the map</button><button class="btn" id="gNo">Can't measure this</button>${next.length > 15 ? '<button class="btn span" id="gWalk">Long line? Guide me along it</button>' : ''}</div>`
        : sus.length ? '' : `<div class="okbox" style="margin-top:0"><b>${!plan.done ? 'No tape needed ✓' : plan.skipped && !plan.small && !plan.full ? 'Done, with some lines left out.' : plan.full ? 'Nothing is missing ✓' : 'Enough lengths ✓'}</b> ${!plan.done ? 'This plot is large enough for GPS alone to give the area within 2%.' : `${plan.done} lengths measured${Ad.tally?.ok ? ', and they all agree with each other' : ''}.`}</div>`}
      <details ${guideOpen ? 'open' : ''} id="gList" ${plan.steps.length ? '' : 'hidden'}><summary>All lengths in order</summary><div class="steps">${plan.steps.filter(t => !t.skipped).map((t, i) => `<button data-step="${t.key}" class="${t.measured ? 'done' : t === next ? 'now' : ''}"><i>${t.measured ? '✓' : i + 1}</i><b>${nm(t)}</b><span>${t.measured ? R.fmtTape(t.measured, tu) : `about ${about(t.length)}`}${t.check ? ' · check' : ''}</span></button>`).join('')}</div></details>
      ${next ? `<p class="hint">${plan.walls ? `The lines go around the ${plan.walls > 1 ? `${plan.walls} buildings` : 'building'} on your plan.` : 'Is a house in the way? Mark it on the plan above first, and the lines will go around it.'}</p>` : ''}
      ${sus.length ? '' : plan.full ? '<button class="btn sm" id="gFull" style="margin-top:8px">Use the short list instead</button>' : !next ? '<p class="hint"><b>Submitting this plan?</b> The area is good, but a side you did not tape can be some feet out on the drawing. The full check adds every side and a few check lines, so the side lengths are exact and a wrong reading is found more surely.</p><button class="btn sm" id="gFull">Add the full check</button>' : ''}
      ${plan.skipped ? '<button class="btn sm" id="gBack" style="margin-top:8px">Bring back lines I could not measure</button>' : ''}
    </div>`;
  // Slopes can be set at any time, for every length already measured
  const slopeRow = t => { const q = A.slopeOf(s, t.key), less = q && !q.pieces ? q.along - q.flat : 0; return `<button data-slope="${t.key}"><b>${esc(t.line.replace(' (diagonal)', ''))}</b><span>${q ? q.pieces ? 'levelled piece by piece' : `${q.deg ? `${+q.deg.toFixed(1)}°` : `${R.fmtTape(q.rise, tu)} higher`}, −${R.fmtTape(less, tu)}` : 'level'}</span></button>`; };
  const slopeBox = !Ad.tapes.length ? '' : `<h2 class="sec">Slope correction</h2><div class="card flat guide-card"><p class="hint" style="margin-top:0">A plan shows level distances. If the ground went up or down where you taped, tap that line and give its slope. The area is corrected at once.</p>
      <div class="steps">${Ad.tapes.map(slopeRow).join('')}</div></div>`;
  if (plan) plan.steps.filter(t => !t.side).forEach(t => {
    const a = sc.stations[t.a], b = sc.stations[t.b], now = t === next;
    L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { color: now ? '#ffd400' : '#39e06f', weight: now ? 5 : 2, opacity: t.measured ? .9 : now ? 1 : .55, dashArray: t.measured || now ? null : '4 7', interactive: false }).addTo(lg);
  });
  if (next) { const a = sc.stations[next.a], b = sc.stations[next.b];
    if (next.side) L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { color: '#ffd400', weight: 5, interactive: false }).addTo(lg);
    L.marker([(a.lat + b.lat) / 2, (a.lon + b.lon) / 2], { zIndexOffset: 900, interactive: false, icon: L.divIcon({ className: '', html: `<div class="len-label next">${nm(next)}: ${about(next.length)}</div>`, iconSize: null, iconAnchor: [44, 11] }) }).addTo(lg); }
  const corrRows = s.stations.map((x, i) => {
    const what = x.added ? 'Added after survey' : x.manual ? 'Placed on map' : x.offset?.dist > 0 ? `Offset ${R.fmtDist(x.offset.dist, cfg.distUnit)} @ ${Math.round(x.offset.bearing)}°` : x.instant ? 'Marked instantly' : '—';
    return `<tr><td><b>${esc(x.id)}</b></td><td>${what}</td><td class="r">${corr ? Ad.shifts[i].toFixed(2) + ' m' : '—'}</td><td class="r"><button class="btn sm" data-edit="${i}">Edit</button></td></tr>`;
  }).join('');

  $('resultBody').innerHTML = `
    <div class="area-hero"><div class="k">${corr ? 'Corrected area' : 'Area'} ${s.practice ? '<span class="badge practice">Practice</span>' : ''}</div>
      <div class="v">${R.fmtArea(P.area, prim)}</div>
      <div class="pm">± ${R.fmtArea(P.sigmaArea * 1.96, prim)} (95%) · Perimeter ${R.fmtDist(P.perimeter, cfg.distUnit)} · ${s.stations.length} stations</div>
      <div class="units">${other.map(u => `<div>${G.AREA_UNITS[u].label}<b>${G.fmtNum(R.areaIn(P.area, u), u === 'ha' || u === 'acre' ? 4 : u === 'sqm' || u === 'sqft' ? 0 : 2)}</b></div>`).join('')}</div>
      ${compare}
    </div>
    ${notes}
    <div class="btn-grid mt"><button class="btn primary big span" id="rReport">View survey report (PDF)</button><button class="btn span" id="rLink">Share a link with 3D and report</button></div>

    <h2 class="sec">Around the land</h2>
    <div class="card flat around">${nextTo(sc, true).map(g => `<button data-next="${esc(g.a)}"><b>${esc(g.name)}</b><span>${g.e ? `${esc(nextName(g.e))}${g.e.no ? `<small>${esc(nextNo(g.e))}</small>` : ''}` : '<em>Who is next to it?</em>'}</span><small>${esc(g.dir)}</small></button>`).join('')}
      ${nextTo(sc).length ? `<ul class="words">${sideWords(sc).map(t => `<li>${esc(t)}</li>`).join('')}</ul><p class="hint">Directions come from the compass by themselves. To move a name on the plan, open <b>Add to the plan</b> and drag it.</p>` : ''}
      <button class="btn ${s.beside && Object.keys(s.beside).length ? '' : 'primary'} wide" id="rNext">${s.beside && Object.keys(s.beside).length ? 'Go round all sides again' : 'Enter the neighbours'}</button>
      <div class="btn-grid"><button class="btn" id="rWay">${iconSVG('path', 28)} Add pathway</button><button class="btn" id="rTrench">${iconSVG('trench', 28)} Add water trench</button></div></div>

    <h2 class="sec">Rooms, trees and slopes</h2>
    <div class="card flat add-card">
      ${s.features?.length ? `<div class="obj-list">${Object.entries(s.features.reduce((a, f) => { const k = lookOf(f) + (f.look >= 0 ? f.name : ''); (a[k] ??= { f, n: 0 }).n++; return a; }, {})).map(([, { f, n }]) => `<span>${iconSVG(lookOf(f), 30)}${esc(f.look >= 0 ? f.name : typeOf(f).name)}${n > 1 ? ` × ${n}` : ''}</span>`).join('')}</div>`
        : `<div class="add-pics">${['house', 'temple', 'pool', 'resto', 'coconut', 'banana'].map(k => iconSVG(k, 44)).join('')}</div><p class="hint">Go back into the plot, mark the corners of each building, and choose what it is. Add pools, lawns, trees and slopes too.</p>`}
      <button class="btn primary wide" id="rObj">${s.features?.length ? 'Add or change objects' : 'Add to the plan'}</button>
      <label class="check"><input type="checkbox" id="rGrass" ${s.ground === 'grass' ? 'checked' : ''}> Grass over the whole plot</label>
    </div>

    ${guideBox}
    ${slopeBox}

    <h2 class="sec">Fence or compound wall</h2>
    <div class="card flat"><p class="hint" style="margin-top:0">Works out the pillars, wire, mesh or blocks for this boundary. It is only for you and is never printed on the survey.</p>
      <button class="btn wide" id="rFence">${s.fence ? 'Open fence list' : 'Calculate the fence'}</button></div>

    <h2 class="sec">Tape measurements and tally</h2>
    <div class="card corr">
      ${tallyBox(Ad.tally, s)}
      <p class="hint">Enter or change any side, then tap <b>Update tally</b>. The corners move so that each side has exactly your tape length and the boundary closes.</p>
      <div class="row gap"><button class="btn sm ${tu === 'ft' ? 'primary' : ''}" data-tu="ft">Feet + inches</button><button class="btn sm ${tu === 'm' ? 'primary' : ''}" data-tu="m">Metres</button></div>
      <table class="mini tapes"><thead><tr><th>Side</th><th class="r">GPS</th><th class="r">Tape ${tu === 'ft' ? '(ft, in)' : '(m)'}</th></tr></thead><tbody>
        ${Praw.lines.map((l, i) => `<tr class="${Ad.tally?.flagged.some(f => f.i === i) ? 'bad' : ''}"><td><b>${esc(l.from)}–${esc(l.to)}</b></td><td class="r">${R.fmtTape(l.length, tu)}</td><td class="r">${tapeIn(i, tapes[i])}</td></tr>`).join('')}
      </tbody></table>
      ${curveBox}
      <b class="mt" style="display:block;font-size:14px">Cross measurements</b>
      <p class="hint">Side lengths alone do not fix the angles between them. A tape across the plot, between two corners that are not neighbours, improves the area most.</p>
      <table class="mini tapes"><tbody>
        ${Object.entries(tapes).filter(([k]) => k.startsWith('d')).map(([k, d]) => { const [a, b] = k.slice(1).split('-').map(Number);
          return `<tr><td><b>${esc(s.stations[a]?.id)}–${esc(s.stations[b]?.id)}</b></td><td class="r">${tapeIn(k, d)}</td><td class="r"><button class="btn sm" data-deldiag="${k}">✕</button></td></tr>`; }).join('')}
      </tbody></table>
      ${s.stations.length >= 4 ? `<div class="row gap" style="margin-top:6px">
        <select id="rDa">${s.stations.map((x, i) => `<option value="${i}">${esc(x.id)}</option>`).join('')}</select> to
        <select id="rDb">${s.stations.map((x, i) => `<option value="${i}" ${i === 2 ? 'selected' : ''}>${esc(x.id)}</option>`).join('')}</select>
        <button class="btn sm" id="rDadd" type="button">Enter length</button></div>` : ''}
      <button class="btn primary wide mt" data-apply>Update tally</button>
    </div>

    <h2 class="sec">Adjust the corner points</h2>
    <div class="card corr">
      <p class="hint" style="margin-top:0">The report shows both the measured and the corrected survey.</p>
      <b>1. Corners</b>
      <p class="hint">Drag a corner onto a boundary mark on the satellite image. Tap <b>Edit</b> to enter an offset, add a corner you missed, make a side round, or delete a corner.</p>
      <button class="btn wide ${dragMode ? 'primary' : ''}" id="rDrag">${dragMode ? '✓ Done moving corners' : '✥ Drag corners on the map'}</button>
      <table class="mini" style="margin-top:10px"><thead><tr><th>Stn</th><th>Correction</th><th class="r">Moved</th><th></th></tr></thead><tbody>${corrRows}</tbody></table>

      <b class="mt" style="display:block">2. Walked inside / outside the boundary</b>
      <p class="hint">If you walked along a fence or hedge some distance from the true line, enter that distance. The whole boundary is moved by it.</p>
      <div class="row gap">
        <select id="rBoSide"><option value="1" ${(s.boundaryOffset || 0) >= 0 ? 'selected' : ''}>I was inside by</option><option value="-1" ${(s.boundaryOffset || 0) < 0 ? 'selected' : ''}>I was outside by</option></select>
        <input id="rBo" type="number" inputmode="decimal" step="0.1" min="0" placeholder="0" value="${s.boundaryOffset ? (Math.abs(s.boundaryOffset) * uf).toFixed(2) : ''}" style="max-width:110px">
        <span>${ul}</span>
      </div>

      <div class="btn-grid mt"><button class="btn primary" data-apply>Apply corrections</button><button class="btn" id="rReset" ${corr ? '' : 'disabled'}>Reset all</button></div>
    </div>

    <h2 class="sec">Boundary lines ${corr ? '(corrected)' : ''}</h2>
    <table class="mini"><thead><tr><th>Line</th><th>Bearing (grid)</th><th class="r">Length</th>${corr ? '<th class="r">GPS only</th>' : ''}</tr></thead><tbody>
      ${P.lines.map((l, i) => `<tr><td><b>${esc(l.from)}–${esc(l.to)}</b></td><td>${G.fmtBearing(l.gridBearing)}</td><td class="r">${R.fmtDist(l.length, cfg.distUnit)}${l.arc != null ? `<br><small>⌒ ${R.fmtDist(l.arc, cfg.distUnit)}</small>` : ''}</td>${corr ? `<td class="r">${R.fmtDist(Praw.lines[i].length, cfg.distUnit)}</td>` : ''}</tr>`).join('')}
    </tbody></table>
    <h2 class="sec">Stations ${corr ? '(corrected)' : ''}</h2>
    <table class="mini"><thead><tr><th>Stn</th><th>Latitude, longitude</th><th class="r">±95%</th><th class="r">Obs.</th></tr></thead><tbody>
      ${sc.stations.map(x => `<tr><td><b>${esc(x.id)}</b></td><td>${x.lat.toFixed(7)}, ${x.lon.toFixed(7)}</td><td class="r">${r95(x).toFixed(1)} m</td><td class="r">${x.n || 1}</td></tr>`).join('')}
    </tbody></table>
    <h2 class="sec">Topography</h2>
    <div id="terrainBox"><p class="hint">Loading elevation data…</p></div>
    <h2 class="sec">Export ${corr ? '(corrected survey)' : ''}</h2>
    <div class="btn-grid">
      <button class="btn" data-x="dxf">DXF (AutoCAD)</button><button class="btn" data-x="csv">CSV (coordinates)</button>
      <button class="btn" data-x="kml">KML (Google Earth)</button><button class="btn" data-x="gpx">GPX (Garmin)</button>
      <button class="btn span" data-x="geojson">GeoJSON (GIS)</button>
    </div>
    <h2 class="sec">Manage</h2>
    <div class="btn-grid"><button class="btn span" id="rSend">Send to computer or phone</button><button class="btn" id="rEdit">Edit details</button><button class="btn danger" id="rDel">Delete survey</button></div>`;
  $('rReport').onclick = () => { if (!readForm()) return; S.saveSurvey(s); show('report', { data: s.id }); };
  const goObj = t => { if (!readForm()) return; S.saveSurvey(s); dragMode = false; objTodo = t; show('objects', { data: s.id }); };
  $('rWay').onclick = () => goObj('way'); $('rTrench').onclick = () => goObj('trench'); $('rNext').onclick = () => { if (readForm()) askNext(s); };
  $('resultBody').querySelectorAll('[data-next]').forEach(b => b.onclick = () => { if (readForm()) askNext(s, b.dataset.next); });
  $('rFence').onclick = () => { if (!readForm()) return; S.saveSurvey(s); show('fence', { data: s.id }); };
  $('rGrass').onchange = e => { if (!readForm()) return; if (e.target.checked) s.ground = 'grass'; else delete s.ground; S.saveSurvey(s); renderResult(id, true); };
  $('rEdit').onclick = () => editDetails(s);
  $('rLink').onclick = () => { if (!readForm()) return; S.saveSurvey(s); shareLink(s.project.name || 'Land survey', [{ s, level: null }]); };
  $('rObj').onclick = () => { if (!readForm()) return; S.saveSurvey(s); dragMode = false; show('objects', { data: s.id }); };
  $('rSend').onclick = () => { if (!readForm()) return; S.saveSurvey(s); sendSurveys([S.getSurvey(s.id)]); };
  $('rDrag').onclick = () => { if (!readForm()) return; S.saveSurvey(s); dragMode = !dragMode; renderResult(id, true); if (dragMode) { toast('Drag a corner label to the exact boundary mark'); $('mapResult').scrollIntoView({ behavior: 'smooth' }); } };
  $('resultBody').querySelectorAll('[data-edit]').forEach(b => b.onclick = async () => {
    if (!readForm()) return;
    const i = +b.dataset.edit, st = s.stations[i], nx = s.stations[(i + 1) % s.stations.length];
    const act = await modal(`<h3>Corner ${esc(st.id)}</h3><p>Deleting or adding a corner also clears the tape length of the side it changes. Measure that side again.</p>`,
      [{ label: `Add ${P.lines[i].arc != null ? 'curve point' : 'corner'} after ${st.id}`, value: 'add' }, ...(P.lines[i].arc == null ? [{ label: `Make side ${st.id}–${nx.id} a curve`, value: 'bend' }] : []), { label: st.curve ? 'Make it a corner' : 'Make it a curve point', value: 'peg' }, { label: 'Enter offset', value: 'offset' }, { label: `Delete ${st.id}`, value: 'del', cls: 'danger' }, { label: 'Cancel', value: null }]);
    if (act === 'add') {
      delete s.noTape; const k = A.insertStation(s, i); dragMode = true;
      S.saveSurvey(s); renderResult(id, true); toast(`Corner ${s.stations[k].id} added between ${st.id} and ${nx.id}. Drag it into place.`, 4500);
      $('mapResult').scrollIntoView({ behavior: 'smooth' });
    } else if (act === 'bend') {
      delete s.noTape; A.curveSide(s, i); S.saveSurvey(s); await askBend(s, i, nx.id); dragMode = true; renderResult(id, true);
      toast(`3 points added between ${st.id} and ${nx.id}. Drag them onto the bend.`, 5000); $('mapResult').scrollIntoView({ behavior: 'smooth' });
    } else if (act === 'peg') {
      if (st.curve) delete st.curve; else { st.curve = true; delete st.bend; }
      S.saveSurvey(s); renderResult(id, true); toast(st.curve ? `${st.id} is now a point on a curve` : `${st.id} is now a corner`);
    } else if (act === 'del') {
      if (s.stations.length <= 3) return toast('At least 3 corners are needed.');
      if (!await confirmBox(`Delete corner ${esc(st.id)}?`, 'Its GPS readings are removed from this survey. This cannot be undone.', 'Delete', 'danger')) return;
      delete s.noTape; A.deleteStation(s, i); S.saveSurvey(s); renderResult(id, true); toast(`Corner ${st.id} deleted`);
    } else if (act === 'offset') {
      const r = await askOffset(st.offset || {}, { compass: false, title: `Corner ${st.id}: offset from where GPS was recorded` });
      if (!r) return;
      if (r.remove) delete st.offset; else { st.offset = r; delete st.manual; }
      S.saveSurvey(s); renderResult(id, true); toast('Corrected area updated');
    }
  });
  if (s.stations.some(x => x.manual && !x.added)) {
    $('rDrag').insertAdjacentHTML('afterend', '<button class="btn wide" id="rClearMan" style="margin-top:8px">Undo map placements</button>');
    $('rClearMan').onclick = () => { s.stations.forEach(x => { if (!x.added) delete x.manual; }); S.saveSurvey(s); renderResult(id, true); };
  }
  // Copies tape and boundary entries from the screen into the survey. False when an entry is not a number.
  const readForm = () => {
    const boEl = $('rBo');
    if (boEl.value !== boEl.defaultValue || +$('rBoSide').value !== ((s.boundaryOffset || 0) < 0 ? -1 : 1)) {
      const v = parseFloat(boEl.value); s.boundaryOffset = v > 0 ? +(v / uf * +$('rBoSide').value).toFixed(3) : 0;
    }
    const t = { ...tapes };
    for (const a of $('resultBody').querySelectorAll('input.tape[data-p="a"]')) {
      const k = a.dataset.i, b = a.parentElement.querySelector('[data-p="b"]');
      if (a.value === a.defaultValue && (!b || b.value === b.defaultValue) && !a.validity.badInput && !b?.validity.badInput) continue;   // untouched: keep the exact stored value
      const d = readTape(a, b, tu);
      if (!(d >= 0)) { toast('One of the tape lengths is not a number.'); a.focus(); return false; }
      if (d > 0) t[k] = d; else delete t[k];
    }
    s.tapes = t; return true;
  };
  const apply = msg => { if (!readForm()) return; try { A.adjustSurvey(s); } catch (e) { return toast('Could not apply: ' + e.message); } S.saveSurvey(s); renderResult(id, true); if (msg) toast(msg); };
  $('resultBody').querySelectorAll('[data-apply]').forEach(b => b.onclick = () => apply('Area and tally updated'));
  $('resultBody').querySelectorAll('[data-step]').forEach(b => b.onclick = async () => {
    const t = plan.steps.find(x => x.key === b.dataset.step); if (!t || !readForm()) return;
    const A0 = s.stations[t.a], B0 = s.stations[t.b];
    const d = await askTape({ title: `${A0.id} to ${B0.id}`, straight: !t.side || A0.curve || B0.curve, value: s.tapes[t.key], slope: A.slopeOf(s, t.key), source: 'Expected', gps: sus.find(x => x.key === t.key)?.should ?? t.length, limit: A.sideLimit(A0, B0) });
    if (d == null) return;
    A.setTape(s, t.key, d, askTape.info);
    S.saveSurvey(s); renderResult(id, true);
  });
  $('resultBody').querySelectorAll('[data-slope]').forEach(b => b.onclick = async () => {
    if (!readForm()) return; const k = b.dataset.slope, m = /^d(\d+)-(\d+)$/.exec(k), i = m ? +m[1] : +k, j = m ? +m[2] : (+k + 1) % s.stations.length, A0 = s.stations[i], B0 = s.stations[j], q = A.slopeOf(s, k);
    if (q?.pieces && !await confirmBox('Already levelled', 'This line was measured in pieces, each with its own slope. To change it, measure all its pieces again.', 'Measure again')) return;
    const d = await askTape({ title: `Slope of ${A0.id} to ${B0.id}`, straight: A0.curve || B0.curve, value: q?.pieces ? 0 : s.tapes[k], slope: q?.pieces ? null : q, open: true, gps: Ad.tapes.find(t => t.key === k).adjusted, source: 'Level distance now', limit: A.sideLimit(A0, B0) });
    if (d == null) return; A.setTape(s, k, d, askTape.info); S.saveSurvey(s); renderResult(id, true);
  });
  if ($('gList')) $('gList').ontoggle = e => { guideOpen = e.target.open; };
  if ($('gMap')) $('gMap').onclick = () => { mapResult.fitBounds(L.latLngBounds(ll), { padding: [24, 24] }); scrollTo({ top: 0, behavior: 'smooth' }); };
  if ($('gNo')) $('gNo').onclick = () => { if (!readForm()) return; s.noTape = [...(s.noTape || []), next.key]; S.saveSurvey(s); renderResult(id, true); toast(next.side ? 'Left out. GPS is used for this side.' : 'Left out. The next best line is shown.'); };
  if ($('gFull')) $('gFull').onclick = () => { if (!readForm()) return; if (s.fullTape) delete s.fullTape; else s.fullTape = true; S.saveSurvey(s); renderResult(id, true); };
  if ($('gWalk')) $('gWalk').onclick = async () => { if (await walkLine(s, sc.stations[next.a], sc.stations[next.b], next.length)) $('resultBody').querySelector(`.guide-card .btn[data-step="${next.key}"]`)?.click(); };
  if ($('gBack')) $('gBack').onclick = () => { if (!readForm()) return; delete s.noTape; S.saveSurvey(s); renderResult(id, true); };
  $('resultBody').querySelectorAll('[data-bend]').forEach(b => b.onclick = () => { if (!readForm()) return; const x = s.stations[+b.dataset.bend]; if (b.dataset.v) x.bend = b.dataset.v; else delete x.bend; S.saveSurvey(s); renderResult(id, true); });
  $('resultBody').querySelectorAll('[data-tu]').forEach(b => b.onclick = () => { if (!readForm()) return; cfg.tapeUnit = b.dataset.tu; S.saveSettings(cfg); S.saveSurvey(s); renderResult(id, true); });
  if ($('rDadd')) $('rDadd').onclick = async () => {
    const a = +$('rDa').value, b = +$('rDb').value, n = s.stations.length;
    if (a === b || (a + 1) % n === b || (b + 1) % n === a) return toast('Pick two corners that are not next to each other.');
    if (!readForm()) return;
    const k = `d${Math.min(a, b)}-${Math.max(a, b)}`, A0 = Ad.corrected[a], B0 = Ad.corrected[b];
    const d = await askTape({ title: `Tape length ${s.stations[a].id} to ${s.stations[b].id}`, value: s.tapes[k], slope: A.slopeOf(s, k), gps: G.inverse(A0.lat, A0.lon, B0.lat, B0.lon).s, limit: A.sideLimit(s.stations[a], s.stations[b]) });
    if (d == null) return;
    A.setTape(s, k, d, askTape.info);
    S.saveSurvey(s); renderResult(id, true); toast('Area and tally updated');
  };
  $('resultBody').querySelectorAll('[data-deldiag]').forEach(b => b.onclick = () => { if (!readForm()) return; delete s.tapes[b.dataset.deldiag]; S.saveSurvey(s); renderResult(id, true); });
  $('rReset').onclick = async () => {
    if (!await confirmBox('Reset corrections?', 'All offsets, map placements, the boundary offset and <b>all tape lengths</b> will be removed. The GPS measurements stay, and so do corners you added or deleted.', 'Reset', 'danger')) return;
    s.stations.forEach(x => { if (!x.added) delete x.manual; delete x.offset; delete x.bend; }); s.boundaryOffset = 0; s.tapes = {}; delete s.noTape;
    S.saveSurvey(s); renderResult(id, true);
  };
  $('rDel').onclick = async () => {
    if (!await confirmBox('Delete survey?', `“${esc(s.project.name || 'Untitled survey')}” will be permanently removed from this phone. Export a backup first if you may need it.`, 'Delete', 'danger')) return;
    S.deleteSurvey(s.id); toast('Survey deleted'); back();
  };
  $('resultBody').querySelectorAll('[data-x]').forEach(b => b.onclick = async () => {
    let t = null; try { t = await loadTerrain(sc); } catch {}
    const f = { dxf: X.toDXF, csv: X.toCSV, kml: X.toKML, gpx: X.toGPX, geojson: X.toGeoJSON }[b.dataset.x](sc, P, t);
    const r = await X.shareFile(f); if (r === 'downloaded') toast(`Saved ${f.name}`);
  });

  loadTerrain(sc).then(t => {
    if (S.getSurvey(id) == null || stack[stack.length - 1].data !== id || mapResult._lg !== lg) return;
    const st = t.stats;
    const cl = L.layerGroup().addTo(lg);
    t.contours.levels.forEach(lv => {
      const major = Math.abs(lv.level / (st.interval * 5) - Math.round(lv.level / (st.interval * 5))) < 1e-6;
      lv.lines.forEach(line => L.polyline(line.map(([i, j]) => { const p = t.grid.toLatLon(i, j); return [p.lat, p.lon]; }),
        { color: '#ffd27a', weight: major ? 2 : 1, opacity: major ? 0.95 : 0.7, interactive: false }).addTo(cl));
    });
    clear3D('terrainBox');
    $('terrainBox').innerHTML = `
      <div class="units" style="margin-top:0">
        <div>Lowest<b>${st.min.toFixed(1)} m</b></div><div>Highest<b>${st.max.toFixed(1)} m</b></div><div>Relief<b>${(st.max - st.min).toFixed(1)} m</b></div>
        <div>Avg. slope<b>${st.slopeMean.toFixed(1)}%</b></div><div>Max slope<b>${st.slopeMax.toFixed(1)}%</b></div><div>Contours<b>${st.interval} m</b></div>
      </div>
      ${box3D()}
      <button class="btn wide" id="rBund">${iconSVG('bund', 30)} Mark a raised edge or slope</button>
      <p class="hint">Drops and edges of a few feet are too low for GPS and satellite heights. Mark them once and they stand up in the 3D view. The height may change along the line, for example from 3 feet to 0.</p>`;
    $('rBund').onclick = () => { if (!readForm()) return; S.saveSurvey(s); dragMode = false; objTodo = 'bund'; show('objects', { data: s.id }); };
    show3D(sc, t).catch(() => { const v = T.render3D($('cv3d'), t, sc.stations, { ex: 3 }); $('b3Wait').hidden = true; $('b3Note').textContent = 'Drag to turn it.'; $('terrainBox').querySelectorAll('[data-ex]').forEach(b => b.onclick = () => v.setExaggeration(+b.dataset.ex)); });
  }).catch(() => {
    const box = $('terrainBox'); if (!box) return;
    box.innerHTML = `<div class="warnbox">Elevation data is not available ${navigator.onLine ? 'right now' : 'offline for this place'}. Download this area in <b>Offline maps</b> while you have internet, or open this survey again when online.</div>`;
  });
}

let block = null;
const feetHigh = m => R.fmtTape(m, 'ft').replace(/ 0 in$/, '').replace(/^0 ft /, '');
const box3D = () => `<div class="block3d" id="b3d"><canvas id="cv3d"></canvas><button class="btn sm" id="b3Full">Full screen</button><p id="b3Wait">Preparing the 3D view…</p></div>
      <div class="tabs3d"><span>Height</span>${[1, 2, 3, 5].map(e => `<button class="btn sm" data-ex="${e}">×${e}</button>`).join('')}</div>
      <p class="hint" id="b3Note"></p>`;
// Only one page at a time may hold these ids
const clear3D = keep => { block?.free(); block = null; for (const id of ['terrainBox', 'joinBody', 'sharedBody']) if (id !== keep && $(id)?.querySelector('#b3d')) $(id).innerHTML = ''; };
async function show3D(sc, t, parts) {
  const box = $('b3d'), cv = $('cv3d'), B = await buildBlock(sc, t, parts); if (!box.isConnected) return;
  block?.free(); block = createBlock(cv, B); $('b3Wait').hidden = true;
  const own = parts?.some(p => p.level != null), bs = box.parentElement.querySelectorAll('[data-ex]');
  const note = () => { const ex = block.state.ex, e = edgeScale(B, ex) * ex; bs.forEach(b => b.classList.toggle('primary', +b.dataset.ex === ex));
    $('b3Note').innerHTML = `Drag to turn, pinch to zoom, move it with two fingers. Heights are drawn ${ex > 1 ? `<b>${ex} times</b> larger` : 'true to scale'}${B.low < Infinity ? `, and the edges you marked <b>${e} times</b>, so that ${feetHigh(B.low)} can be seen` : ''}. ${B.hasPhoto ? '' : 'The satellite picture could not be loaded. '}${own ? 'The blocks stand at the heights entered. ' : ''}${t.grid.flat ? `Ground heights could not be loaded, so the ${own ? 'surroundings are' : 'land is'} drawn flat.` : `The ${own ? 'ground around them' : 'ground'} comes from a public elevation model (about ${t.grid.sourceRes.toFixed(0)} m grid), not from levels measured on the site.`}`; };
  bs.forEach(b => b.onclick = () => { block.scale(+b.dataset.ex); note(); }); note();
  $('b3Full').onclick = () => { const on = box.classList.toggle('full'); $('b3Full').textContent = on ? 'Close' : 'Full screen'; document.body.style.overflow = on ? 'hidden' : ''; block.draw(); };
}
window.addEventListener('resize', () => { if ($('cv3d')?.isConnected) block?.draw(); });

// ---------------- SEVERAL BLOCKS AS ONE LAND ----------------
const asParts = list => list.map(({ s, level }, i) => { const { Ad, sc, P } = correctedView(s), p = { s, sc, Ad, P, level: level ?? null }; const l = R.plotLocation(sc.stations); p.mid = { lat: l.lat, lon: l.lon }; p.label = `${i + 1} ${J.blockName(p, i)}${p.level == null ? '' : ` · ${J.levelText(p.level)}`}`; return p; });
const joinParts = j => asParts((j?.blocks || []).map(b => ({ s: S.getSurvey(b.id), level: b.level })).filter(b => b.s?.status === 'complete'));
const grounds = new Map();
async function joinGround(parts) {
  const st = parts.flatMap(p => p.sc.stations), key = st.map(p => p.lat.toFixed(6) + p.lon.toFixed(6)).join(); if (grounds.has(key)) return grounds.get(key);
  try { const t = await Promise.race([T.groundOnly(st), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000))]); grounds.set(key, t); return t; }
  catch (e) { console.warn('ground heights', e); return { grid: { flat: true, sample: () => 0, sourceRes: 0 } }; }
}
// The page of a joined land, and of a survey opened from a link
function landPage(el, name, parts, buttons) {
  const sum = J.totals(parts), many = parts.length > 1; clear3D(el);
  $(el).innerHTML = `<h2 class="sec" style="margin-top:4px">${esc(name)}</h2><div class="area-hero"><div class="k">${many ? 'Total area' : 'Area'}</div><div class="v">${R.fmtArea(sum.area, cfg.primaryArea)}</div><div class="pm">${R.fmtArea(sum.area, 'sqft')}${many ? ` in ${parts.length} blocks` : ''}</div></div>
    <div class="land3d">${box3D()}</div>
    ${many ? `<div class="blocks">${parts.map((p, i) => `<div><i>${i + 1}</i><span><b>${esc(J.blockName(p, i))}</b><small>${J.levelText(p.level) === 'Not given' ? 'Height not given' : J.levelText(p.level)}${sum.inside[i] >= 0 ? `, lies inside block ${sum.inside[i] + 1}` : ''}</small></span><em>${R.fmtArea(p.P.area, cfg.primaryArea)}<small>${R.fmtArea(p.P.area, 'sqft')}</small></em></div>`).join('')}</div>` : ''}
    ${buttons}`;
  const top = stack.at(-1); joinGround(parts).then(t => stack.at(-1) === top && show3D(parts[0].sc, t, many ? parts : undefined)).catch(e => { console.warn(e); if ($('b3Wait')) $('b3Wait').textContent = 'The 3D view does not work in this browser. The report below has everything else.'; });
}
function renderJoin(id) {
  const j = S.joins().find(x => x.id === id), parts = joinParts(j); if (!parts.length) { S.deleteJoin(id); return back(); }
  const name = j.name || 'Joined land', use = parts.map(p => ({ s: p.s, level: p.level }));
  landPage('joinBody', name, parts, `<div class="btn-grid mt"><button class="btn primary big span" id="jRep">View the report of all blocks (PDF)</button><button class="btn big span" id="jLink">Share a link with 3D and report</button></div>
    <h2 class="sec">Add to this land</h2><div class="btn-grid"><button class="btn" id="jEdit">Add a block or change heights</button><button class="btn" id="jStair">${iconSVG('steps', 26)} Add stairs</button></div>
    <p class="hint">Stairs join the levels in the 3D view. Mark them from the top step to the bottom step.</p><button class="btn wide" id="jDel">Separate the blocks</button><p class="hint">Separating keeps every survey.</p>`);
  $('jRep').onclick = () => show('report', { data: { name, parts } });
  $('jLink').onclick = () => shareLink(name, use);
  $('jEdit').onclick = () => show('joinEdit', { data: id });
  $('jStair').onclick = async () => {
    const at = parts.length < 2 ? parts[0].s.id : await modal(`<h3>Stairs</h3><label>Which block are the stairs at?<select id="jAt">${parts.map((p, i) => `<option value="${i}">${i + 1}. ${esc(J.blockName(p, i))}</option>`).join('')}</select></label><p class="hint">For stairs between two blocks choose either one. They are drawn on that block's plan, and in the joined plan and 3D view.</p>`, [{ label: 'Cancel', value: false }, { label: 'Next', value: true, cls: 'primary' }]) && parts[+$('jAt').value].s.id;
    if (at) { objTodo = 'stairs'; show('objects', { data: at }); } };
  $('jDel').onclick = async () => { if (await confirmBox('Separate the blocks?', 'The joined land is removed. All its surveys stay as they are.', 'Separate')) { S.deleteJoin(id); back(); } };
}
let draftJoin = null;
function renderJoinEdit(id) {
  const old = S.joins().find(x => x.id === id), list = S.surveys().filter(s => s.status === 'complete'), d = draftJoin?.id === id ? draftJoin : null; draftJoin = null;
  const now = new Map((d || old)?.blocks.map(b => [b.id, b.level]) || []), side = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'zero';
  $('joinEditBody').innerHTML = `<label>Name of the whole land<input id="jName" value="${esc((d || old)?.name)}" placeholder="e.g. Family land"></label>
    <h2 class="sec">1. Choose one place as zero</h2><p class="hint">Pick a place everyone knows, such as the road or the yard of the house. Every height is counted from there.</p>
    <h2 class="sec">2. Tick the blocks and give their heights</h2><p class="hint">Blocks on the same level stay flat to each other. Between different heights the 3D view draws a slope.</p>
    <div class="join-list">${list.map(s => { const on = now.has(s.id), v = now.get(s.id); return `<div class="join-row" data-s="${esc(s.id)}"><label class="check"><input type="checkbox" ${on ? 'checked' : ''}><span><b>${esc(s.project.name || 'Untitled survey')}</b><small>${R.fmtDate(s.created)} · ${s.stations.length} corners</small></span></label>
      <div class="join-h" ${on ? '' : 'hidden'}><select aria-label="Height of this block">${[['', 'Height not known'], ['zero', 'Same level as zero'], ['up', 'Above zero by'], ['down', 'Below zero by']].map(([k, t]) => `<option value="${k}" ${side(v) === k ? 'selected' : ''}>${t}</option>`).join('')}</select><div class="join-m" ${v ? '' : 'hidden'}>${lenInputs('jh' + s.id, Math.abs(v || 0), 'ft')}</div></div></div>`; }).join('')}</div>
    <div class="warnbox" id="jMsg" hidden></div><button class="btn primary big wide mt" id="jSave">${old ? 'Save' : 'Join these blocks'}</button><button class="btn wide" id="jNew">Survey one more block</button><p class="hint">Survey it like any other land. When it is finished, come back here and tick it.</p>`;
  const rows = [...document.querySelectorAll('.join-row')], say = m => { $('jMsg').hidden = false; $('jMsg').textContent = m; $('jMsg').scrollIntoView({ block: 'center' }); return null; };
  rows.forEach(row => { const c = row.querySelector('[type=checkbox]'), sel = row.querySelector('select'); c.onchange = () => { row.querySelector('.join-h').hidden = !c.checked; }; sel.onchange = () => { row.querySelector('.join-m').hidden = !['up', 'down'].includes(sel.value); }; });
  const read = strict => { const blocks = [];
    for (const row of rows) { if (!row.querySelector('[type=checkbox]').checked) continue; const k = row.querySelector('select').value, m = readLen('jh' + row.dataset.s, 'ft'), nm = row.querySelector('b').textContent;
      if (strict && ['up', 'down'].includes(k) && !(m > 0 && m < 900)) return say(`Enter how many feet ${nm} lies ${k === 'up' ? 'above' : 'below'} zero.`);
      blocks.push({ id: row.dataset.s, level: k === 'zero' ? 0 : k === 'up' && m > 0 ? m : k === 'down' && m > 0 ? -m : null }); }
    return blocks; };
  $('jSave').onclick = () => {
    const blocks = read(true); if (!blocks) return; if (blocks.length < 2) return say('Tick at least two surveys.'); if (blocks.length > J.MAX_BLOCKS) return say(`One joined land can have up to ${J.MAX_BLOCKS} blocks.`);
    const far = J.apart(blocks.map(b => S.getSurvey(b.id).stations)); if (far > J.MAX_APART) return say(`These surveys lie ${(far / 1000).toFixed(1)} km apart. Only blocks near each other can be joined.`);
    const j = { id: old?.id || 'j' + Date.now().toString(36), name: $('jName').value.trim(), blocks }; S.saveJoin(j);
    stack.pop(); if (old) render(); else show('join', { data: j.id });
  };
  $('jNew').onclick = () => { draftJoin = { id, name: $('jName').value, blocks: read(false) || [] }; show('new'); };
}
function renderShared(d) {
  const parts = asParts(d.blocks), name = d.name || 'Land survey';
  landPage('sharedBody', name, parts, `<div class="btn-grid mt"><button class="btn primary big span" id="sRep">Open the full survey report</button></div><p class="hint">The report can be saved as a PDF. Someone shared this survey with you; your changes do not reach them.</p>`);
  $('sRep').onclick = () => show('report', { data: { name, parts } });
}
const linkBase = () => location.origin + location.pathname.replace(/index\.html$/, '');
async function shareLink(name, blocks) {
  let links; const units = { distUnit: cfg.distUnit, primaryArea: cfg.primaryArea, areaUnits: cfg.areaUnits, tapeUnit: cfg.tapeUnit };
  try { links = await Promise.all([true, false].map(p => J.packLink(linkBase(), name, blocks, units, p))); } catch { return toast('The link could not be made on this phone.'); }
  const send = async () => {
    const url = links[$('lkNames').checked ? 0 : 1];
    if (navigator.share) { try { await navigator.share({ title: name, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it into a message.', 3500); } catch { modal(`<h3>Copy this link</h3><textarea rows="6" readonly>${esc(url)}</textarea>`); }
  };
  await modal(`<h3>Share a link</h3><p>Whoever opens it sees the 3D view and the full report, on any phone or computer. They need internet, but no app.</p>
    <label class="check"><input type="checkbox" id="lkNames" checked> Include owner, survey numbers and neighbours</label>
    <div class="warnbox"><b>Send it only to people who may see this land.</b> The link holds the exact place and boundary. Anyone who gets it can open it, and it cannot be taken back. Later changes need a new link.</div>`,
  [{ label: 'Cancel', value: false }, { label: 'Share link', value: true, cls: 'primary', check: () => { send(); return true; } }]);
}
async function openLink() {
  if (!location.hash.startsWith('#v=')) return false;
  try { const d = await J.readLink(location.hash); if (!d) throw new Error('bad'); asParts(d.blocks); cfg = { ...cfg, ...d.units }; stack.length = 0; document.title = d.name || 'Shared survey'; show('shared', { data: d }); return true; }
  catch (e) { console.warn(e); toast('This link is not complete. Ask for it to be sent again.', 6000); return false; }
}
window.addEventListener('hashchange', () => { if (!surveying()) openLink(); });

const landDetails = pre => Object.fromEntries([['khata', 'Khata'], ['taluk', 'Taluk'], ['district', 'Dist'], ['north', 'N'], ['south', 'S'], ['east', 'E'], ['west', 'W']].map(([k, id]) => [k, $(pre + id).value.trim()]));
async function editDetails(s) {
  const p = s.project;
  const f = (id, label, v) => `<label>${label}<input id="${id}" value="${esc(v)}"></label>`;
  const ok = await modal(`<h3>Survey details</h3>${f('eName', 'Project / parcel name', p.name)}${f('eClient', 'Owner / client', p.client)}
    ${f('eNo', 'Survey / plot no.', p.surveyNo)}${f('eLoc', 'Village or place', p.location)}<div class="grid2"><label>Khata / patta no.<input id="exKhata" value="${esc(p.khata)}"></label><label>Taluk<input id="exTaluk" value="${esc(p.taluk)}"></label></div><label>District and state<input id="exDist" value="${esc(p.district)}"></label>
        <p class="hint">Leave these four empty to use the neighbours you entered side by side.</p>
        <div class="grid2"><label>North<input id="exN" value="${esc(p.north)}"></label><label>South<input id="exS" value="${esc(p.south)}"></label><label>East<input id="exE" value="${esc(p.east)}"></label><label>West<input id="exW" value="${esc(p.west)}"></label></div>${f('eBy', 'Surveyed by', p.surveyor)}
    <label>Notes<textarea id="eNotes" rows="2">${esc(p.notes)}</textarea></label>`, [{ label: 'Cancel', value: false }, { label: 'Save', value: true, cls: 'primary' }]);
  if (!ok) return;
  Object.assign(p, { name: $('eName').value.trim(), client: $('eClient').value.trim(), surveyNo: $('eNo').value.trim(),
    location: $('eLoc').value.trim(), surveyor: $('eBy').value.trim(), notes: $('eNotes').value.trim(), ...landDetails('ex') });
  S.saveSurvey(s); renderResult(s.id); toast('Details saved');
}

// ---------------- REPORT ----------------
async function renderReport(id) {
  if (typeof id === 'object') return renderLandReport(id);
  const s = S.getSurvey(id), { Ad, sc, P } = correctedView(s);
  $('report').innerHTML = '<p class="hint" style="padding:20px">Preparing report…</p>';
  let t = null, view = null; try { t = await loadTerrain(sc); } catch {}
  const picture = async () => { if (view || !t || cfg.view3d === false) return; try { view = blockPicture(await buildBlock(sc, t)); } catch {} };
  await picture(); if (stack.at(-1).name !== 'report' || stack.at(-1).data !== id) return;
  $('rep3d').checked = cfg.view3d !== false; $('rep3d').onchange = async e => { cfg.view3d = e.target.checked; S.saveSettings(cfg); await picture(); draw(); };
  const draw = () => {
    const work = copyKind === 'working', name = `${s.project.name || 'Survey'} - ${work ? 'working copy' : 'boundary plan'}`;
    reportPages = PDF.layoutPages(R.buildReport(sc, P, t, { ...cfg, copy: copyKind, view: cfg.view3d === false ? null : view }, Ad), `${s.project.name ? s.project.name + ' · ' : ''}${R.drawingNo(s)}`); reportPages.title = name;
    $('report').replaceChildren(...reportPages); fitPages();
    document.querySelectorAll('[data-copy]').forEach(b => b.setAttribute('aria-selected', b.dataset.copy === copyKind));
    $('copyHint').textContent = work ? 'For you: accuracy, GPS-only comparison and tape tally.' : 'For submitting: final boundary, sizes and area.';
  };
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { copyKind = b.dataset.copy; draw(); });
  draw();
  document.title = `${s.project.name || 'Survey'} — ${R.drawingNo(s)}`;
}
// One report for all the blocks: joined plan, joined 3D view, then the sheets of each block
async function renderLandReport(d) {
  const { name, parts } = d, many = parts.length > 1, here = () => stack.at(-1).name === 'report' && stack.at(-1).data === d;
  $('report').innerHTML = '<p class="hint" style="padding:20px">Preparing report…</p>';
  const ts = await Promise.all(parts.map(p => loadTerrain(p.sc).catch(() => null))); let view = null;
  const picture = async () => { if (view || cfg.view3d === false) return; try { const g = await joinGround(parts); if (many || !g.grid.flat) view = blockPicture(await buildBlock(parts[0].sc, g, many ? parts : undefined)); } catch (e) { console.warn(e); } };
  await picture(); if (!here()) return;
  const sheet = svg => `<div class="page plan-page">${svg}</div>`;
  const draw = () => {
    const work = copyKind === 'working', c = { ...cfg, copy: copyKind }, v = cfg.view3d === false ? null : view;
    const html = (many ? sheet(J.joinedPlan(name, parts, c)) + (v ? sheet(J.joinedView(name, parts, v)) : '') : '') + parts.map((p, i) => R.buildReport(p.sc, p.P, ts[i], { ...c, view: many || !ts[i] ? null : v }, p.Ad)).join('');
    reportPages = PDF.layoutPages(html, name); reportPages.title = `${name} - ${work ? 'working copy' : many ? 'joined plan' : 'boundary plan'}`;
    $('report').replaceChildren(...reportPages); fitPages();
    document.querySelectorAll('[data-copy]').forEach(b => b.setAttribute('aria-selected', b.dataset.copy === copyKind));
    $('copyHint').textContent = `${work ? 'For you: accuracy, GPS-only comparison and tape tally.' : 'For submitting: final boundary, sizes and area.'}${many ? ` ${reportPages.length} sheets for ${parts.length} blocks.` : ''}`;
  };
  $('rep3d').checked = cfg.view3d !== false; $('rep3d').onchange = async e => { cfg.view3d = e.target.checked; if (stack[0].name !== 'shared') S.saveSettings(cfg); await picture(); if (here()) draw(); };
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { copyKind = b.dataset.copy; draw(); });
  draw(); document.title = name;
}
let copyKind = 'official', reportPages = [];
const fitPages = () => { const w = $('report').clientWidth - 20; if (w > 0) $('report').style.setProperty('--z', Math.min(1.25, w / 794).toFixed(4)); };
window.addEventListener('resize', fitPages);
$('btnPrint').onclick = () => reportPages.length && savePDF(reportPages, reportPages.title);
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
      <label>Required GPS accuracy<select id="sAcc">${[5, 8, 10, 15, 20, 25, 30].map(v => opt(v, cfg.maxAcc, '±' + v + ' m or better')).join('')}</select></label>
    </div>
    <p class="hint">Longer corner times give steadier averages. 60 s per corner is a good choice when accuracy matters most. If your phone rarely gets below ±10 m, use ±20 m: readings are weighted by accuracy and the report states it honestly.</p>
    <label>Magnetic declination for the compass (° east positive)<input id="sDecl" type="number" step="0.1" value="${cfg.declination || 0}"></label>
    <p class="hint">India ≈ 0° to −1°; look up your area on a declination map if you use corner offsets far from India.</p>
    <label class="check"><input type="checkbox" id="sPractice" ${cfg.practice ? 'checked' : ''}> Practice mode on by default</label>
    <h2 class="sec">Backup</h2>
    <p class="hint">Surveys are stored only on this device. Save a backup file (to Files, iCloud Drive or email) regularly.</p>
    <div class="btn-grid"><button class="btn" id="sExport">Save backup</button><button class="btn" id="sImport">Open backup</button></div>
    <h2 class="sec">About</h2>
    <div class="card" style="font-size:14px;line-height:1.5">
      <div class="row gap" style="margin-bottom:8px"><b style="flex:1">Land Survey ${APP_VERSION}</b><button class="btn sm" id="sUpdate" style="flex:0 0 auto">Check for update</button></div>
      GPS works without mobile network: the phone receives satellites directly. Without network, the first position can take 1–3 minutes.<br><br>
      Typical accuracy with an iPhone in open sky is 2–5 m per reading. Averaging at each corner and a closure check give the best results this hardware can deliver. For legal boundaries use a licensed surveyor with RTK equipment.<br><br>
      Storage used: ${est ? (est.usage / 1048576).toFixed(1) + ' MB' : 'unknown'}${est?.quota ? ` of ${(est.quota / 1073741824).toFixed(1)} GB` : ''}.<br>
      Imagery © Esri, Maxar, Earthstar Geographics. Elevation: Terrain Tiles (AWS Open Data). Map library: Leaflet.
    </div>`;
  const save = () => {
    cfg = { ...cfg, surveyor: $('sSurveyor').value.trim(), company: $('sCompany').value.trim(), distUnit: $('sDist').value,
      primaryArea: $('sArea').value, cornerSeconds: +$('sSecs').value, maxAcc: +$('sAcc').value, practice: $('sPractice').checked,
      declination: parseFloat($('sDecl').value) || 0, accChosen: cfg.accChosen || +$('sAcc').value !== 20 };
    S.saveSettings(cfg);
  };
  $('settingsBody').querySelectorAll('input,select').forEach(el => el.addEventListener('change', save));
  $('sExport').onclick = async () => { const r = await X.shareFile({ name: `land-survey-backup-${S.newId()}.json`, type: 'application/json', data: S.exportBackup() }); if (r === 'downloaded') toast('Backup saved'); };
  $('sImport').onclick = () => $('surveyFile').click();
  $('sUpdate').onclick = checkUpdate;
}

// ---------------- Boot ----------------
// Updates: the service worker fetches a new version by itself; the round-arrow button checks at once and applies it.
let swReg = null, updateReady = false, checking = false;
const onHome = () => stack[stack.length - 1]?.name === 'home';
const surveying = () => run && run.phase !== 'done';
function markUpdate() { updateReady = true; $('btnUpdate').classList.add('new'); $('btnUpdate').setAttribute('aria-label', 'Update ready. Tap to update'); }
async function checkUpdate() {
  if (updateReady) return location.reload();
  if (checking) return;
  if (!swReg) return toast('Updates are not available in this browser. Reload the page instead.');
  if (!navigator.onLine) return toast('No internet. Connect once to check for an update.');
  checking = true; $('btnUpdate').classList.add('spin');
  try {
    await swReg.update();
    const w = swReg.installing || swReg.waiting;
    if (w) {
      toast('Downloading the new version…', 20000);
      await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('slow')), 60000), f = () => { if (w.state === 'activated') { clearTimeout(t); ok(); } else if (w.state === 'redundant') { clearTimeout(t); no(new Error('failed')); } }; w.addEventListener('statechange', f); f(); });
      return location.reload();
    }
    toast(`You have the latest version (${APP_VERSION}).`);
  } catch { toast('Could not check for an update. Try again with a better connection.'); }
  finally { checking = false; $('btnUpdate').classList.remove('spin'); }
}
$('btnUpdate').onclick = checkUpdate;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(r => {
    swReg = r;
    navigator.serviceWorker.ready.then(() => { if (onHome()) renderHome(); });
  }).catch(e => console.warn('SW registration failed', e));
  // A new version took over: reload straight away on the home screen, never in the middle of work.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { if (onHome()) renderHome(); return; }
    if (checking) return;                        // checkUpdate reloads by itself
    markUpdate();
    if (onHome() && !surveying() && $('modal').hidden) { toast('App updated. Reloading…'); setTimeout(() => { if (onHome() && !surveying()) location.reload(); }, 800); }
  });
  // A Home Screen app can stay open for days: look for a new version whenever it comes back to the front.
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine && swReg && Date.now() - lastCheck > 300000) { lastCheck = Date.now(); swReg.update().catch(() => {}); } });
}
window.addEventListener('online', () => stack[stack.length - 1]?.name === 'home' && renderHome());
openLink().then(ok => { if (!ok) show('home'); });
