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
export function importBackup(text) {
  const data = JSON.parse(text);
  if (data.app !== 'land-survey' || !Array.isArray(data.surveys)) throw new Error('Not a Land Survey backup file.');
  const all = surveys(), ids = new Set(all.map(s => s.id));
  let added = 0;
  data.surveys.forEach(s => { if (!ids.has(s.id)) { all.push(s); added++; } });
  all.sort((a, b) => (b.created || 0) - (a.created || 0));
  write(KEY_SURVEYS, all);
  return added;
}

export async function requestPersistence() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}
export async function storageEstimate() {
  try { return await navigator.storage.estimate(); } catch { return null; }
}
