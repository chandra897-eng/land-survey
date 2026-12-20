// GPS source (real device or practice simulator), station averaging and screen wake lock.
import { offsetLatLon, quickDist, quickBearing } from './geo.js';

const listeners = new Set();
let watchId = null, sim = null, last = null, lastError = null;

export function onFix(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function lastFix() { return last; }
export function gpsError() { return lastError; }
export function isSimulating() { return !!sim; }
export function simulator() { return sim; }

function emit(fix) {
  last = fix; lastError = null;
  listeners.forEach(fn => { try { fn(fix); } catch (e) { console.error(e); } });
}

export function startGPS() {
  stopGPS();
  if (!('geolocation' in navigator)) { lastError = 'This browser has no GPS access.'; return; }
  watchId = navigator.geolocation.watchPosition(p => {
    const c = p.coords;
    emit({ lat: c.latitude, lon: c.longitude, acc: c.accuracy,
      alt: c.altitude, altAcc: c.altitudeAccuracy, speed: c.speed, heading: c.heading, t: p.timestamp || Date.now() });
  }, e => {
    lastError = e.code === 1 ? 'Location permission denied. Allow location for this app in Settings → Privacy → Location Services → Safari Websites.'
      : e.code === 2 ? 'GPS position unavailable — move to open sky.' : 'Waiting for GPS…';
    listeners.forEach(fn => fn(null));
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 });
}

export function stopGPS() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (sim) { sim.stop(); sim = null; }
  last = null;
}

// ---------- Practice simulator ----------
// Walks around a demo parcel with realistic consumer-GPS error (slow-wandering bias + jitter).
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

export class Simulator {
  constructor(center) {
    const shape = [[-70, -55], [65, -70], [95, 15], [30, 80], [-60, 55]];
    this.corners = shape.map(([x, y]) => offsetLatLon(center.lat, center.lon, x, y));
    this.pos = { ...this.corners[0] };
    this.target = 0; this.moving = false; this.loop = false;
    this.bx = 0; this.by = 0; this.acc = 4; this.alt = 120; this.accMin = 3; this.accMax = 7;
    this.timer = setInterval(() => this.tick(), 1000);
    setTimeout(() => this.tick(), 200);
  }
  walkTo(i) { this.target = ((i % this.corners.length) + this.corners.length) % this.corners.length; this.moving = true; }
  walkLoop() { this.loop = true; this.walkTo(1); }
  next() { this.walkTo(this.target + 1); }
  distanceToTarget() { return quickDist(this.pos, this.corners[this.target]); }
  stop() { clearInterval(this.timer); }
  tick() {
    if (this.moving) {
      const tgt = this.corners[this.target], d = quickDist(this.pos, tgt);
      const step = 1.4;
      if (d <= step) {
        this.pos = { ...tgt };
        if (this.loop && this.target !== 0) this.walkTo(this.target + 1);
        else { this.moving = false; this.loop = false; }
      } else {
        const b = quickBearing(this.pos, tgt) * Math.PI / 180;
        this.pos = offsetLatLon(this.pos.lat, this.pos.lon, Math.sin(b) * step, Math.cos(b) * step);
      }
    }
    this.bx = this.bx * 0.97 + gauss() * 0.18; this.by = this.by * 0.97 + gauss() * 0.18;
    this.acc = Math.min(this.accMax, Math.max(this.accMin, this.acc + gauss() * 0.25));
    const p = offsetLatLon(this.pos.lat, this.pos.lon, this.bx + gauss() * 0.7, this.by + gauss() * 0.7);
    emit({ lat: p.lat, lon: p.lon, acc: +this.acc.toFixed(1), alt: this.alt + gauss() * 2, altAcc: 8,
      speed: this.moving ? 1.4 : 0, heading: null, t: Date.now(), simulated: true });
  }
}

export function startSimulation(center) {
  stopGPS();
  sim = new Simulator(center);
  return sim;
}

// ---------- Station averaging ----------
// Weighted mean (w = 1/acc²) with outlier rejection; returns station statistics.
export function averageSamples(samples) {
  if (!samples.length) return null;
  const lat0 = samples[0].lat, lon0 = samples[0].lon;
  const k = Math.PI / 180 * 6371008.8, kc = k * Math.cos(lat0 * Math.PI / 180);
  const pts = samples.map(s => ({ ...s, x: (s.lon - lon0) * kc, y: (s.lat - lat0) * k }));
  const wmean = arr => {
    let sw = 0, sx = 0, sy = 0;
    arr.forEach(p => { const w = 1 / Math.max(p.acc, 1) ** 2; sw += w; sx += w * p.x; sy += w * p.y; });
    return { x: sx / sw, y: sy / sw };
  };
  let m = wmean(pts);
  let r = pts.map(p => Math.hypot(p.x - m.x, p.y - m.y));
  const med = median(r);
  const limit = Math.max(2.5 * med, 1.0);
  const kept = pts.filter((p, i) => r[i] <= limit);
  m = wmean(kept);
  const scatter = Math.sqrt(kept.reduce((s, p) => s + (p.x - m.x) ** 2 + (p.y - m.y) ** 2, 0) / kept.length);
  const alts = kept.filter(p => p.alt != null && isFinite(p.alt));
  let alt = null, altAcc = null;
  if (alts.length) {
    let sw = 0, sa = 0;
    alts.forEach(p => { const w = 1 / Math.max(p.altAcc || 10, 1) ** 2; sw += w; sa += w * p.alt; });
    alt = sa / sw; altAcc = median(alts.map(p => p.altAcc || 10));
  }
  return {
    lat: lat0 + m.y / k, lon: lon0 + m.x / kc, alt, altAcc,
    acc: median(kept.map(p => p.acc)), scatter, n: kept.length, rejected: pts.length - kept.length,
    duration: (samples[samples.length - 1].t - samples[0].t) / 1000, t: samples[0].t,
  };
}

export function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

// ---------- Recorder: averages good fixes for a set duration ----------
export class Recorder {
  constructor({ seconds, maxAcc, onProgress, onDone, onFail }) {
    Object.assign(this, { seconds, maxAcc, onProgress, onDone, onFail });
    this.samples = []; this.rejected = 0; this.start = Date.now();
    this.off = onFix(f => this.add(f));
    this.timer = setInterval(() => this.check(), 250);
  }
  add(f) {
    if (!f) return;
    if (f.acc > this.maxAcc) { this.rejected++; return; }
    this.samples.push(f);
  }
  elapsed() { return (Date.now() - this.start) / 1000; }
  check() {
    const el = this.elapsed();
    const need = Math.max(5, Math.round(this.seconds * 0.5));
    const avg = this.samples.length >= 2 ? averageSamples(this.samples) : null;
    this.onProgress?.({ elapsed: el, seconds: this.seconds, n: this.samples.length, rejected: this.rejected,
      scatter: avg?.scatter, need });
    if (el >= this.seconds && this.samples.length >= need) return this.finish(averageSamples(this.samples));
    if (el >= this.seconds * 2.5) {
      if (this.samples.length >= 5) return this.finish(averageSamples(this.samples), true);
      this.cancel(); this.onFail?.('Not enough accurate GPS readings. Move away from trees/buildings and try again.');
    }
  }
  finish(res, weak = false) { this.cancel(); res.weak = weak; res.samples = this.samples.map(s => [+s.lat.toFixed(8), +s.lon.toFixed(8), s.acc, s.t]); this.onDone?.(res); }
  cancel() { clearInterval(this.timer); this.off?.(); }
}

// ---------- Screen wake lock ----------
let wakeLock = null, wantWake = false;
export async function keepAwake(on) {
  wantWake = on;
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
  return !!wakeLock;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wantWake) keepAwake(true);
});
