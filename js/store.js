// Local persistence: surveys, settings, offline area index (all on the phone).
import { NEXT_TO } from './beside.js';
import { cleanQuote } from './quote.js';
import { FENCE_DEFAULTS, KINDS, POSTS, MESHES, SOLD_BY, PRICE_BY, BLOCKS } from './fence.js';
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

// Surveys joined into one land: { id, name, blocks: [{ id, level }] }, level in metres above the chosen zero, or null
const KEY_JOINS = 'ls.joins.v1';
export const joins = () => read(KEY_JOINS, []);
export const saveJoin = j => write(KEY_JOINS, [j, ...joins().filter(x => x.id !== j.id)]);
export const deleteJoin = id => write(KEY_JOINS, joins().filter(x => x.id !== id));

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
function cleanFence(f, n, inner = false) {
  if (!f || typeof f !== 'object') return null;
  const o = {}, side = i => Number.isInteger(i) && i >= 0 && i < n, pos = v => num(v) && v > 0 && v < 1e9 ? v : 0;
  for (const [k, v] of Object.entries(FENCE_DEFAULTS)) if (k in f && !Array.isArray(v) && typeof f[k] === typeof v && (typeof v !== 'number' || (num(f[k]) && f[k] >= 0 && f[k] < (/^p[A-Z]/.test(k) ? 1e9 : 1e5)))) o[k] = f[k];
  for (const [k, list] of [['type', KINDS], ['block', BLOCKS], ['postKind', POSTS], ['meshKind', MESHES], ['wireBy', SOLD_BY], ['meshBy', SOLD_BY], ['priceBy', PRICE_BY], ['rollUnit', { m: 1, ft: 1 }], ['wireUnit', { m: 1, ft: 1 }]]) if (k in o && !Object.hasOwn(list, o[k])) delete o[k];
  if ('spacing' in o && !(o.spacing >= .3) && o.spacing !== 0) delete o.spacing;
  for (const k of ['slabH', 'sheetW']) if (k in o && !(o[k] >= .05)) delete o[k];
  for (const k of ['lines', 'wallLines', 'rows', 'below', 'guys', 'rails', 'beams']) if (k in o) o[k] = Math.min(20, Math.round(o[k]));
  o.off = Array.isArray(f.off) ? f.off.filter(side) : [];
  o.gates = Array.isArray(f.gates) ? f.gates.filter(g => g && side(g.side) && num(g.width) && g.width > 0).map(g => ({ side: g.side, width: g.width, at: pos(g.at), price: pos(g.price), ...(typeof g.sg === 'string' && /^\w{1,40}$/.test(g.sg) ? { sg: g.sg } : {}) })).slice(0, 20) : [];
  o.items = Array.isArray(f.items) ? f.items.filter(x => x && typeof x === 'object').map(x => ({ name: String(x.name ?? '').slice(0, 80), qty: pos(x.qty), price: pos(x.price) })).slice(0, 30) : [];
  if (!inner) o.more = Array.isArray(f.more) ? f.more.slice(0, 5).map(x => cleanFence(x, n, true)).filter(Boolean) : [];
  const q = inner ? null : cleanQuote(f.quote); if (q) o.quote = q;
  return o;
}
// Joins of a line to the boundary, to another line, and its parts beyond the boundary
function cleanLine(f, pt) {
  const id = v => typeof v === 'string' && v.length < 41, d = v => num(v) && v >= 0;
  for (const k of ['n', 'rise', 'deep']) if (k in f && !(num(f[k]) && f[k] >= 0 && f[k] < 1e5)) delete f[k];
  if (f.smooth !== true) delete f.smooth; if (f.type !== 'bund' || !['l', 'r'].includes(f.high)) delete f.high;
  if ('hs' in f && !(f.type === 'bund' && Array.isArray(f.hs) && f.hs.length > 1 && f.hs.length < 11 && f.hs.every(v => num(v) && v >= 0 && v < 100) && f.hs.some(v => v > 0))) delete f.hs;
  if (![1, 0, -1].includes(f.flow)) delete f.flow;
  if (f.along && !(id(f.along.a) && id(f.along.b) && ['out', 'in', 'on'].includes(f.along.where))) delete f.along;
  if (f.meet && !(id(f.meet.a) && d(f.meet.at))) delete f.meet;
  if (f.of && !(/^\w{1,40}$/.test(f.of.id) && d(f.of.at) && num(f.of.len) && f.of.len > 0)) delete f.of;
  for (const k of ['pre', 'post']) if (k in f && !(Array.isArray(f[k]) && f[k].every(pt))) delete f[k];
  return true;
}
// Tape lengths of the sides and diagonals of an object: { "0": m, "0-2": m }
function cleanTapes(f) {
  if (f.mir !== true) delete f.mir; if (!/^\w{1,20}$/.test(f.as ?? '')) delete f.as;
  if (!('tapes' in f)) return; const n = f.pts?.length || f.shape?.length || 4, q = f.tapes && typeof f.tapes === 'object' ? f.tapes : {}, o = {};
  for (const [k, v] of Object.entries(q)) { const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(k); if (m && +m[1] < n && (m[2] == null || (+m[2] < n && +m[2] > +m[1])) && num(v) && v > 0 && v < 1e4) o[k] = v; }
  if (Object.keys(o).length) f.tapes = o; else delete f.tapes;
}
export function cleanSurvey(s) {
  if (!s || typeof s !== 'object' || !/^[\w-]{1,60}$/.test(s.id) || !Array.isArray(s.stations) || !s.stations.every(p => p && num(p.lat) && num(p.lon))) return null;
  s.project = s.project && typeof s.project === 'object' ? s.project : {};
  s.stations.forEach(p => { if (p.curve !== true) delete p.curve; if (p.bend !== 'in' && p.bend !== 'out') delete p.bend; p.id = String(p.id); if (!num(p.acc)) p.acc = 0; });
  s.track = Array.isArray(s.track) ? s.track : [];
  if (s.slopes) { const q = s.slopes; s.slopes = {}; if (typeof q === 'object') for (const [k, v] of Object.entries(q)) if (/^(\d+|d\d+-\d+)$/.test(k) && v && num(v.flat) && num(v.along)) s.slopes[k] = { flat: v.flat, along: v.along, ...(num(v.rise) ? { rise: v.rise } : {}), ...(num(v.deg) ? { deg: v.deg } : {}), ...(v.pieces === true ? { pieces: true } : {}) }; }
  if (s.fullTape !== true) delete s.fullTape;
  if (s.noTape && !(Array.isArray(s.noTape) && s.noTape.every(k => /^(\d+|d\d+-\d+)$/.test(k)))) delete s.noTape;
  const pt = p => p && num(p.lat) && num(p.lon);
  if (s.ground !== 'grass') delete s.ground;
  if (s.besideAt) { const q = s.besideAt; s.besideAt = {}; if (typeof q === 'object') for (const [k, v] of Object.entries(q)) if (v && k.length < 41 && pt(v)) s.besideAt[k] = { lat: v.lat, lon: v.lon }; }
  if (s.beside) { const q = s.beside; s.beside = {}; if (typeof q === 'object') for (const [k, v] of Object.entries(q)) if (v && Object.hasOwn(NEXT_TO, v.kind) && k.length < 41) s.beside[k] = { kind: v.kind, name: String(v.name ?? '').slice(0, 80), no: String(v.no ?? '').slice(0, 40) }; }
  s.fence = cleanFence(s.fence, s.stations.length); if (!s.fence) delete s.fence;
  s.features = (Array.isArray(s.features) ? s.features : []).filter(f => f && /^\w{1,40}$/.test(f.id) && (Array.isArray(f.pts) ? f.pts.length > 1 && f.pts.every(pt) : pt(f)))
    .map(f => { for (const k of ['w', 'l', 'd', 'rot', 'acc', 'fall']) if (k in f && !num(f[k])) delete f[k]; if (f.shape && !(Array.isArray(f.shape) && f.shape.length > 2 && f.shape.every(p => Array.isArray(p) && num(p[0]) && num(p[1])))) delete f.shape; if (f.closed !== true) delete f.closed; if (f.gaps && !(Array.isArray(f.gaps) && f.gaps.length && f.gaps.length < 7 && f.gaps.every(g => g && typeof g.a === 'string' && num(g.d) && g.d >= 0 && (g.c == null || (Number.isInteger(g.c) && g.c >= 0 && g.c < 200)) && (g.c == null) === (f.gaps[0].c == null)))) delete f.gaps; if (f.on && !(typeof f.on === 'object' && typeof f.on.a === 'string' && num(f.on.at) && f.on.at >= 0 && num(f.on.w) && f.on.w > 0)) delete f.on; if (f.type !== 'tree' || !f.name || !Number.isInteger(f.look) || f.look < 0 || f.look > 59) delete f.look; cleanLine(f, pt); cleanTapes(f); if (f.hideGaps !== true || !f.gaps) delete f.hideGaps; if ('from' in f && !/^\w{1,40}$/.test(f.from)) delete f.from; return f; });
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
