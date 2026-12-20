// Offline map areas: download satellite imagery + elevation tiles into the phone's cache.
import { areas, saveAreas } from './store.js';

export const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TILE_CACHE = 'ls-tiles-v1';
export const IMAGERY_ZOOMS = [12, 19];
export const DEM_ZOOMS = [10, 14];
const MAX_TILES = 8000;

export const lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
export const lat2y = (lat, z) => {
  const r = lat * Math.PI / 180;
  return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z);
};
const fill = (t, z, x, y) => t.replace('{z}', z).replace('{x}', x).replace('{y}', y);

export function tileUrls(bbox) {
  const urls = [];
  const add = (tpl, [z0, z1]) => {
    for (let z = z0; z <= z1; z++) {
      const x0 = lon2x(bbox.west, z), x1 = lon2x(bbox.east, z);
      const y0 = lat2y(bbox.north, z), y1 = lat2y(bbox.south, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(fill(tpl, z, x, y));
    }
  };
  add(IMAGERY_URL, IMAGERY_ZOOMS);
  add(DEM_URL, DEM_ZOOMS);
  return urls;
}

export function estimate(bbox) {
  const urls = tileUrls(bbox);
  const dem = urls.filter(u => u.includes('terrarium')).length;
  const img = urls.length - dem;
  return { count: urls.length, mb: (img * 22 + dem * 75) / 1024, tooBig: urls.length > MAX_TILES };
}

export async function downloadArea(name, bbox, onProgress, signal) {
  const urls = tileUrls(bbox);
  if (urls.length > MAX_TILES) throw new Error(`Area too large (${urls.length} tiles). Zoom in to a smaller area.`);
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
  list.unshift({ name, bbox, tiles: urls.length, failed, bytes, date: Date.now() });
  saveAreas(list);
  return { total: urls.length, failed, bytes };
}

export async function deleteArea(name) {
  const list = areas(), target = list.find(a => a.name === name);
  if (!target) return;
  const keep = new Set(list.filter(a => a.name !== name).flatMap(a => tileUrls(a.bbox)));
  const cache = await caches.open(TILE_CACHE);
  await Promise.all(tileUrls(target.bbox).filter(u => !keep.has(u)).map(u => cache.delete(u)));
  saveAreas(list.filter(a => a.name !== name));
}

export function areaCovering(lat, lon) {
  return areas().find(a => lat <= a.bbox.north && lat >= a.bbox.south && lon >= a.bbox.west && lon <= a.bbox.east);
}
