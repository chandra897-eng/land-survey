// Offline map areas: download satellite imagery + elevation tiles into the phone's cache.
import { areas, saveAreas } from './store.js';

export const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const PLACES_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
export const ROADS_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';
export const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TILE_CACHE = 'ls-tiles-v1';
export const MIN_ZOOM = 12;
export const DEM_ZOOMS = [10, 14];
const MAX_TILES = 12000;

// Downloads a map tile. On the first visit the offline helper takes over while the page loads and can cut a download off, so it is tried again.
export async function fetchTile(url) {
  for (let i = 0; ; i++) {
    let r = null; try { r = await fetch(url, { mode: 'cors' }); } catch (e) { if (i > 2 || !navigator.onLine) throw e; }
    if (r && (r.ok || i > 2 || !navigator.onLine || (r.status < 500 && r.status !== 429))) return r;
    await new Promise(ok => setTimeout(ok, 500 * (i + 1)));
  }
}

export const lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
export const lat2y = (lat, z) => {
  const r = lat * Math.PI / 180;
  return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z);
};
const fill = (t, z, x, y) => t.replace('{z}', z).replace('{x}', x).replace('{y}', y);

// All tile URLs for an area: satellite imagery up to maxZoom, labels (places + roads) up to 18, elevation.
export function tileUrls(bbox, maxZoom = 19) {
  const urls = [];
  const add = (tpl, z0, z1) => {
    for (let z = z0; z <= z1; z++) {
      const x0 = lon2x(bbox.west, z), x1 = lon2x(bbox.east, z);
      const y0 = lat2y(bbox.north, z), y1 = lat2y(bbox.south, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(fill(tpl, z, x, y));
    }
  };
  add(IMAGERY_URL, MIN_ZOOM, maxZoom);
  add(PLACES_URL, MIN_ZOOM, Math.min(18, maxZoom));
  add(ROADS_URL, MIN_ZOOM, Math.min(18, maxZoom));
  add(DEM_URL, DEM_ZOOMS[0], DEM_ZOOMS[1]);
  return urls;
}

// Number of tiles tileUrls() would list, worked out without listing them: a whole-world view has billions.
export function countTiles(bbox, maxZoom = 19) {
  const n = (z0, z1) => { let t = 0; for (let z = z0; z <= z1; z++) t += Math.max(0, lon2x(bbox.east, z) - lon2x(bbox.west, z) + 1) * Math.max(0, lat2y(bbox.south, z) - lat2y(bbox.north, z) + 1); return t; };
  const img = n(MIN_ZOOM, maxZoom), lbl = 2 * n(MIN_ZOOM, Math.min(18, maxZoom)), dem = n(DEM_ZOOMS[0], DEM_ZOOMS[1]);
  return { img, lbl, dem, all: img + lbl + dem };
}

// Highest detail level (zoom) that keeps the download within the limit; bigger areas get slightly less detail.
export function bestZoom(bbox) {
  for (let z = 19; z >= 16; z--) if (countTiles(bbox, z).all <= MAX_TILES) return z;
  return null;
}

export function estimate(bbox) {
  const z = bestZoom(bbox), { img, lbl, dem, all } = countTiles(bbox, z || 16);
  return { count: all, zoom: z, mb: (img * 22 + lbl * 6 + dem * 75) / 1024, tooBig: !z };
}

export async function downloadArea(name, bbox, onProgress, signal) {
  const zoom = bestZoom(bbox);
  if (!zoom) throw new Error('Area too large. Zoom in to a smaller area.');
  const urls = tileUrls(bbox, zoom);
  const cache = await caches.open(TILE_CACHE);
  let done = 0, failed = 0, bytes = 0, i = 0;
  const worker = async () => {
    while (i < urls.length) {
      if (signal?.aborted) throw new Error('Download cancelled');
      const url = urls[i++];
      let ok = false;
      const hit = await cache.match(url, { ignoreVary: true });
      if (hit) { ok = true; bytes += +(hit.headers.get('content-length') || 20000); }
      for (let attempt = 0; !ok && attempt < 3; attempt++) {
        try {
          const res = await fetch(url, { mode: 'cors', signal });
          if (res.ok || res.status === 404) {
            if (res.ok) {
              const blob = await res.clone().blob(); bytes += blob.size;
              await cache.put(url, res);
            }
            ok = true;
          }
        } catch (e) { if (signal?.aborted) throw e; await new Promise(r => setTimeout(r, 400 * (attempt + 1))); }
      }
      if (!ok) failed++;
      done++;
      onProgress?.({ done, total: urls.length, failed, bytes });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const list = areas().filter(a => a.name !== name);
  list.unshift({ name, bbox, zoom, tiles: urls.length, failed, bytes, date: Date.now() });
  saveAreas(list);
  return { total: urls.length, failed, bytes };
}

export async function deleteArea(name) {
  const list = areas(), target = list.find(a => a.name === name);
  if (!target) return;
  const keep = new Set(list.filter(a => a.name !== name).flatMap(a => tileUrls(a.bbox, a.zoom || 19)));
  const cache = await caches.open(TILE_CACHE);
  await Promise.all(tileUrls(target.bbox, target.zoom || 19).filter(u => !keep.has(u)).map(u => cache.delete(u)));
  saveAreas(list.filter(a => a.name !== name));
}

export function areaCovering(lat, lon) {
  return areas().find(a => lat <= a.bbox.north && lat >= a.bbox.south && lon >= a.bbox.west && lon <= a.bbox.east);
}

// Place search (OpenStreetMap Nominatim, with Photon as fallback). Only used when the user searches.
export async function searchPlace(q) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=${encodeURIComponent(navigator.language || 'en')}&q=${encodeURIComponent(q)}`);
    if (r.ok) { const d = await r.json(); return d.map(p => ({ name: p.display_name, lat: +p.lat, lon: +p.lon, bbox: p.boundingbox?.map(Number) })); }
  } catch {}
  const r = await fetch(`https://photon.komoot.io/api/?limit=6&q=${encodeURIComponent(q)}`);
  const d = await r.json();
  return d.features.map(f => { const p = f.properties; return { name: [p.name, p.city || p.county, p.state, p.country].filter(Boolean).join(', '),
    lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], bbox: p.extent ? [p.extent[3], p.extent[1], p.extent[0], p.extent[2]] : null }; });
}

export async function placeName(lat, lon) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=${encodeURIComponent(navigator.language || 'en')}&lat=${lat}&lon=${lon}`);
    const d = await r.json(), a = d.address || {};
    return a.village || a.hamlet || a.suburb || a.town || a.city_district || a.city || a.county || null;
  } catch { return null; }
}
