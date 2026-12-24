// Local persistence: surveys, settings, offline area index (all on the phone).
const KEY_SURVEYS = 'ls.surveys.v1', KEY_SETTINGS = 'ls.settings.v1', KEY_AREAS = 'ls.areas.v1';

const DEFAULT_SETTINGS = {
  distUnit: 'm', primaryArea: 'acre', areaUnits: ['acre', 'sqft', 'sqm', 'ha', 'cent', 'gunta'],
  maxAcc: 20, cornerSeconds: 30, surveyor: '', company: '', practice: false, declination: 0, tapeMode: true, tapeUnit: 'ft',
};

const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const settings = () => {
  const stored = read(KEY_SETTINGS, {});
  if (!stored.accChosen) delete stored.maxAcc;   // older versions defaulted to ±10 m, too strict for many phones
  return { ...DEFAULT_SETTINGS, ...stored };
};
export const saveSettings = s => write(KEY_SETTINGS, s);

export const surveys = () => read(KEY_SURVEYS, []);
export const getSurvey = id => surveys().find(s => s.id === id);
export function saveSurvey(s) {
  const all = surveys(), i = all.findIndex(x => x.id === s.id);
  s.updated = Date.now();
  if (i >= 0) all[i] = s; else all.unshift(s);
  write(KEY_SURVEYS, all);
}
export const deleteSurvey = id => write(KEY_SURVEYS, surveys().filter(s => s.id !== id));

export const areas = () => read(KEY_AREAS, []);
export const saveAreas = a => write(KEY_AREAS, a);

export function newId() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function exportBackup() {
  return JSON.stringify({ app: 'land-survey', version: 1, exported: new Date().toISOString(),
    settings: settings(), surveys: surveys() }, null, 1);
}
// One survey (or all of them) as a file that opens on another phone or computer.
export function exportSurveys(list) {
  return JSON.stringify({ app: 'land-survey', version: 2, exported: new Date().toISOString(), surveys: list });
}
const num = v => typeof v === 'number' && Number.isFinite(v);
function cleanSurvey(s) {
  if (!s || typeof s !== 'object' || !/^[\w-]{1,60}$/.test(s.id) || !Array.isArray(s.stations) || !s.stations.every(p => p && num(p.lat) && num(p.lon))) return null;
  s.project = s.project && typeof s.project === 'object' ? s.project : {};
  s.stations.forEach(p => { p.id = String(p.id); if (!num(p.acc)) p.acc = 0; });
  s.track = Array.isArray(s.track) ? s.track : [];
  const pt = p => p && num(p.lat) && num(p.lon);
  s.features = (Array.isArray(s.features) ? s.features : []).filter(f => f && /^\w{1,40}$/.test(f.id) && (Array.isArray(f.pts) ? f.pts.length > 1 && f.pts.every(pt) : pt(f)))
    .map(f => { for (const k of ['w', 'l', 'd', 'rot', 'acc', 'fall']) if (k in f && !num(f[k])) delete f[k]; if (f.shape && !(Array.isArray(f.shape) && f.shape.length > 2 && f.shape.every(p => Array.isArray(p) && num(p[0]) && num(p[1])))) delete f.shape; return f; });
  return s;
}
// Reads a file and sorts its surveys into new ones, newer versions of ones already here, and ones to leave alone.
export function readBackup(text) {
  let data; try { data = JSON.parse(text); } catch { throw new Error('This is not a Land Survey file.'); }
  if (data?.app !== 'land-survey' || !Array.isArray(data.surveys)) throw new Error('This is not a Land Survey file.');
  const have = new Map(surveys().map(s => [s.id, s])), out = { fresh: [], newer: [], same: [], bad: 0 };
  data.surveys.forEach(raw => {
    const s = cleanSurvey(raw); if (!s) { out.bad++; return; }
    const h = have.get(s.id);
    (!h ? out.fresh : (s.updated || 0) > (h.updated || 0) ? out.newer : out.same).push(s);
  });
  return out;
}
export function putSurveys(list) {
  const m = new Map(surveys().map(s => [s.id, s])); list.forEach(s => m.set(s.id, s));
  write(KEY_SURVEYS, [...m.values()].sort((a, b) => (b.created || 0) - (a.created || 0)));
}

export async function requestPersistence() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}
export async function storageEstimate() {
  try { return await navigator.storage.estimate(); } catch { return null; }
}
