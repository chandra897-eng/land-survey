// File exports: CSV (coordinate schedule), DXF (AutoCAD, UTM metres), KML, GPX, GeoJSON.
import { toUTM, fmtBearing, FT, offsetLatLon, outline } from './geo.js';
import { letter, describe } from './features.js';
import { nextTo, nextName, nextNo, sideLine, sideWords } from './beside.js';

const xmlEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const safeName = s => (s.project.name || 'survey').replace(/[^\w\-]+/g, '_').slice(0, 40) + '_' + s.id;

export function toCSV(survey, P, terrain) {
  const rows = [['Station', 'Latitude', 'Longitude', `Easting_UTM${P.zone}${P.hemi}`, 'Northing', 'Elevation_DEM_m', 'Elevation_GNSS_m', 'Accuracy_m', 'Observations']];
  survey.stations.forEach((s, i) => rows.push([s.id, s.lat.toFixed(8), s.lon.toFixed(8), P.utm[i].E.toFixed(3), P.utm[i].N.toFixed(3),
    terrain ? terrain.stationElev[i].toFixed(2) : '', s.alt != null ? s.alt.toFixed(2) : '', (s.acc || 0).toFixed(2), s.n || 1]));
  rows.push([]);
  rows.push(['Line', 'Grid_bearing', 'True_bearing', 'Ground_distance_m', 'Ground_distance_ft', ...(P.curves.length ? ['Along_curve_m'] : [])]);
  P.lines.forEach(l => rows.push([`${l.from}-${l.to}`, fmtBearing(l.gridBearing), fmtBearing(l.bearing), l.length.toFixed(3), (l.length / FT).toFixed(3), ...(l.arc != null ? [l.arc.toFixed(3)] : [])]));
  if (P.curves.length) { rows.push([], ['Curve', 'Straight_m', 'Along_curve_m', 'Radius_m', 'Area_beyond_straight_line_m2']); P.curves.forEach(c => rows.push([c.name, c.chord.toFixed(3), c.arc.toFixed(3), c.radius ? c.radius.toFixed(2) : '', c.extra.toFixed(2)])); }
  rows.push([]);
  const Ad = survey.adjustment;
  if (Ad) {
    rows.push(['Values above are CORRECTED. Corrections: ' + Ad.notes.join('; ')]);
    rows.push(['Area_m2_corrected', P.area.toFixed(2)], ['Area_acres_corrected', (P.area / 4046.8564224).toFixed(5)], ['Area_ha_corrected', (P.area / 10000).toFixed(5)], ['Perimeter_m_corrected', P.perimeter.toFixed(3)]);
    rows.push(['Area_m2_GPS_only', Ad.Praw.area.toFixed(2)], ['Area_acres_GPS_only', (Ad.Praw.area / 4046.8564224).toFixed(5)], ['Perimeter_m_GPS_only', Ad.Praw.perimeter.toFixed(3)]);
    rows.push([]);
    rows.push(['Station', 'Latitude_GPS_only', 'Longitude_GPS_only', 'Accuracy_m', 'Correction', 'Moved_m']);
    Ad.raw.forEach((r, i) => rows.push([r.id, r.lat.toFixed(8), r.lon.toFixed(8), (r.acc || 0).toFixed(2),
      r.manual ? 'placed on map' : r.offset?.dist > 0 ? `offset ${r.offset.dist.toFixed(2)} m @ ${r.offset.bearing.toFixed(0)} deg` : '', Ad.shifts[i].toFixed(3)]));
    if (Ad.tapes.length) {
      rows.push([], ['Side', 'Tape_m', 'Tape_ft', 'GPS_only_m', 'Adjusted_m']);
      Ad.tapes.forEach(t => rows.push([t.line, t.measured.toFixed(3), (t.measured / FT).toFixed(3), t.gps.toFixed(3), t.adjusted.toFixed(3)]));
      if (Ad.tally) rows.push(['Tape_total_m', Ad.tally.tapeSum.toFixed(3)], ...(Ad.tally.complete ? [['Gap_before_adjustment_m', Ad.tally.gap.toFixed(3)]] : []), ['Tallied', Ad.tally.ok ? 'yes' : 'no']);
    }
  } else rows.push(['Area_m2', P.area.toFixed(2)], ['Area_acres', (P.area / 4046.8564224).toFixed(5)], ['Area_ha', (P.area / 10000).toFixed(5)], ['Perimeter_m', P.perimeter.toFixed(3)]);
  const beside = nextTo(survey);
  if (beside.length) rows.push([], ['Side', 'Direction', 'Length_m', 'Next_to', 'Kind', 'Survey_or_plot_no'], ...beside.map(g => [g.name, g.dir, g.length.toFixed(3), nextName(g.e), g.e.kind, g.e.no]), ...sideWords(survey).map(t => [t]));
  const objs = describe(survey);
  if (objs.length) {
    rows.push([], ['Object_no', 'Type', 'Name', 'Latitude', 'Longitude', 'Easting', 'Northing', 'Width_or_diameter_m', 'Depth_m', 'Length_m', 'Area_m2', 'Fall_m', 'To_boundary_m', 'Boundary_side', 'Position_from', 'Front_faces_deg', 'Steps', 'Trench_depth_m']);
    objs.forEach((o, i) => { const c = o.c || o.pts[0], u = toUTM(c.lat, c.lon, P.zone), n = (v, d = 3) => v == null ? '' : v.toFixed(d);
      rows.push([i + 1, o.t.name, o.f.name || '', c.lat.toFixed(8), c.lon.toFixed(8), n(u.E), n(u.N), n(o.w ?? (o.wide && o.f.w)), o.t.geom === 'rect' ? n(o.l) : '', n(o.length), n(o.area, 2), o.f.type === 'slope' ? n(o.f.fall) : '', n(o.set?.d), o.set?.side || '', o.side ? `side ${o.side}, ${o.f.on.at.toFixed(3)} from ${o.f.on.a}` : o.along ? `boundary ${o.along} (${o.f.along.where})` : o.f.src === 'walk' ? 'GPS walk' : o.f.of ? 'tape along path' : o.pts ? 'map' : o.f.gaps ? 'tape to boundary' : o.f.tie ? `tape ${o.f.tie.a} ${o.f.tie.da.toFixed(3)} / ${o.f.tie.b} ${o.f.tie.db.toFixed(3)}` : o.f.src || 'map', o.t.geom === 'rect' ? n(o.f.rot ?? 180, 1) : '', o.f.n || '', n(o.f.deep)]); });
  }
  const cut = objs.map((o, i) => [o, i + 1]).filter(([o]) => o.sides); if (cut.length) rows.push([], ['Object_no', 'Object', 'Object_side', 'Length_m', 'Length_ft', 'Length_from'], ...cut.flatMap(([o, n]) => o.sides.map(x => [n, o.name, x.name.replace('–', '-') + (x.diagonal ? ' across' : ''), x.len.toFixed(3), (x.len / FT).toFixed(3), { tape: 'tape', opposite: 'tape on opposite side', marked: 'marked corners', entered: 'as drawn' }[x.how]])));
  const far = objs.flatMap((o, i) => (o.gaps || []).map(g => [i + 1, o.name, g.corner || 'edge', g.side.replace('–', '-'), g.d.toFixed(3), (g.d / FT).toFixed(3)])); if (far.length) rows.push([], ['Object_no', 'Object', 'From_corner', 'To_boundary_side', 'Distance_m', 'Distance_ft'], ...far);
  return { name: safeName(survey) + '.csv', type: 'text/csv', data: rows.map(r => r.map(csvCell).join(',')).join('\r\n') };
}

// AutoCAD R12 ASCII DXF — opens in AutoCAD, Civil 3D, BricsCAD, QGIS, etc. Units: metres (UTM).
export function toDXF(survey, P, terrain) {
  const out = [];
  const g = (code, val) => out.push(String(code), String(val));
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, 7);
  [['BOUNDARY', 1], ['STATIONS', 1], ['TEXT', 7], ['CONTOURS', 30], ['BUILDINGS', 5], ['TREES', 3], ['FEATURES', 6]].forEach(([n, c]) => { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, 'CONTINUOUS'); });
  g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  const elev = i => terrain ? terrain.stationElev[i] : (survey.stations[i].alt ?? 0);
  g(0, 'POLYLINE'); g(8, 'BOUNDARY'); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 1);
  P.ringUtm.forEach(u => { g(0, 'VERTEX'); g(8, 'BOUNDARY'); g(10, u.E.toFixed(4)); g(20, u.N.toFixed(4)); g(30, 0); });
  g(0, 'SEQEND'); g(8, 'BOUNDARY');
  const th = Math.max(0.5, Math.sqrt(P.area) / 60);
  P.utm.forEach((u, i) => {
    g(0, 'POINT'); g(8, 'STATIONS'); g(10, u.E.toFixed(4)); g(20, u.N.toFixed(4)); g(30, elev(i).toFixed(3));
    g(0, 'TEXT'); g(8, 'TEXT'); g(10, (u.E + th * 0.6).toFixed(3)); g(20, (u.N + th * 0.6).toFixed(3)); g(30, 0); g(40, th.toFixed(2)); g(1, survey.stations[i].id);
  });
  P.lines.forEach((l, i) => {
    if (l.arc != null) return;
    const a = P.utm[i], b = P.utm[(i + 1) % P.utm.length];
    let ang = Math.atan2(b.N - a.N, b.E - a.E) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    g(0, 'TEXT'); g(8, 'TEXT'); g(10, ((a.E + b.E) / 2).toFixed(3)); g(20, ((a.N + b.N) / 2).toFixed(3)); g(30, 0);
    g(40, (th * 0.7).toFixed(2)); g(50, ang.toFixed(3)); g(72, 1); g(11, ((a.E + b.E) / 2).toFixed(3)); g(21, ((a.N + b.N) / 2).toFixed(3)); g(31, 0);
    g(1, `${fmtBearing(l.gridBearing).replace(/[°′″]/g, m => ({ '°': '%%d', '′': "'", '″': '"' }[m]))}  ${l.length.toFixed(2)}m`);
  });
  P.curves.forEach(c => { const q = P.ringUtm.filter(u => c.sides.includes(u.side)), m = q[Math.floor(q.length / 2)];
    g(0, 'TEXT'); g(8, 'TEXT'); g(10, m.E.toFixed(3)); g(20, m.N.toFixed(3)); g(30, 0); g(40, (th * 0.7).toFixed(2)); g(1, `Curve ${c.name.replace('–', '-')}  ${c.arc.toFixed(2)}m`); });
  nextTo(survey).forEach(x => { const at = x.at && toUTM(x.at.lat, x.at.lon, P.zone), q = sideLine(x.sides, survey.stations).map(p => toUTM(p.lat, p.lon, P.zone)), m = q[q.length >> 1], n = q[(q.length >> 1) - 1], L = Math.hypot(m.E - n.E, m.N - n.N) || 1, ccw = P.ringUtm.reduce((a, u, i, r) => { const v = r[(i + 1) % r.length]; return a + u.E * v.N - v.E * u.N; }, 0) > 0 ? 1 : -1, d = th * 3.5;
    g(0, 'TEXT'); g(8, 'TEXT'); g(10, (at ? at.E : (m.E + n.E) / 2 + (m.N - n.N) / L * ccw * d).toFixed(3)); g(20, (at ? at.N : (m.N + n.N) / 2 - (m.E - n.E) / L * ccw * d).toFixed(3)); g(30, 0); g(40, (th * 0.8).toFixed(2)); g(1, [nextName(x.e), nextNo(x.e)].filter(Boolean).join(', ').replace(/[\r\n]+/g, ' ')); });
  describe(survey).forEach((o, i) => {
    const layer = o.pts ? 'FEATURES' : o.t.cat === 'tree' ? 'TREES' : 'BUILDINGS', U = p => toUTM(p.lat, p.lon, P.zone), pts = o.ring || o.pts, c = U(o.c || o.pts[0]);
    if (pts) {
      g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, o.t.geom === 'line' ? 0 : 1);
      pts.map(U).forEach(u => { g(0, 'VERTEX'); g(8, layer); g(10, u.E.toFixed(4)); g(20, u.N.toFixed(4)); g(30, 0); });
      g(0, 'SEQEND'); g(8, layer);
    } else { g(0, 'CIRCLE'); g(8, layer); g(10, c.E.toFixed(4)); g(20, c.N.toFixed(4)); g(30, 0); g(40, (o.w / 2).toFixed(4)); }
    g(0, 'TEXT'); g(8, layer); g(10, c.E.toFixed(3)); g(20, c.N.toFixed(3)); g(30, 0); g(40, (th * 0.6).toFixed(2));
    g(1, `${i + 1} ${o.name}${o.grade ? ` 1 in ${(100 / o.grade).toFixed(0)}` : ''}`.replace(/[\r\n]+/g, ' '));
    (o.lines || []).forEach(x => { const a = U(x.from), b = U(x.to); g(0, 'LINE'); g(8, layer); g(10, a.E.toFixed(3)); g(20, a.N.toFixed(3)); g(30, 0); g(11, b.E.toFixed(3)); g(21, b.N.toFixed(3)); g(31, 0); });
    if (o.corners) o.corners.map(U).forEach((u, j) => { g(0, 'TEXT'); g(8, layer); g(10, u.E.toFixed(3)); g(20, u.N.toFixed(3)); g(30, 0); g(40, (th * 0.4).toFixed(2)); g(1, letter(j)); });
  });
  if (terrain?.contours) {
    terrain.contours.levels.forEach(lv => lv.lines.forEach(line => {
      g(0, 'POLYLINE'); g(8, 'CONTOURS'); g(66, 1); g(10, 0); g(20, 0); g(30, lv.level); g(70, 0);
      line.forEach(([gi, gj]) => { const ll = terrain.grid.toLatLon(gi, gj), u = toUTM(ll.lat, ll.lon, P.zone);
        g(0, 'VERTEX'); g(8, 'CONTOURS'); g(10, u.E.toFixed(3)); g(20, u.N.toFixed(3)); g(30, lv.level); });
      g(0, 'SEQEND'); g(8, 'CONTOURS');
    }));
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return { name: safeName(survey) + `_UTM${P.zone}${P.hemi}.dxf`, type: 'application/dxf', data: out.join('\r\n') };
}

// Outline of an object as a ring of positions (round things as 24 sides). KML colours are blue-green-red.
const ringOf = o => o.ring || (o.t.geom === 'poly' ? o.pts : o.c ? Array.from({ length: 24 }, (_, i) => offsetLatLon(o.c.lat, o.c.lon, Math.cos(i * Math.PI / 12) * o.w / 2, Math.sin(i * Math.PI / 12) * o.w / 2)) : null);
const kmlColor = o => { const c = (o.t.color || (o.t.cat === 'tree' ? '#3d8b37' : o.f.type === 'house' ? '#c9673d' : '#8796a5')).slice(1); return c.slice(4) + c.slice(2, 4) + c.slice(0, 2); };

export function toKML(survey, P) {
  const st = survey.stations;
  const ring = outline(st), coords = [...ring, ring[0]].map(s => `${s.lon.toFixed(8)},${s.lat.toFixed(8)},0`).join(' ');
  const data = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xmlEsc(survey.project.name || 'Survey')}</name>
<Style id="b"><LineStyle><color>ff0000ff</color><width>3</width></LineStyle><PolyStyle><color>330000ff</color></PolyStyle></Style>
<Placemark><name>${xmlEsc(survey.project.name || 'Parcel')}</name><description>Area ${P.area.toFixed(1)} m² (${(P.area / 4046.8564224).toFixed(4)} acres), perimeter ${P.perimeter.toFixed(2)} m</description><styleUrl>#b</styleUrl>
<Polygon><outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
${st.map(s => `<Placemark><name>${xmlEsc(s.id)}</name><Point><coordinates>${s.lon.toFixed(8)},${s.lat.toFixed(8)},0</coordinates></Point></Placemark>`).join('\n')}
${describe(survey).map((o, i) => { const c = p => `${p.lon.toFixed(8)},${p.lat.toFixed(8)},0`, r = ringOf(o);
    return `<Placemark><name>${xmlEsc(`${i + 1} ${o.name}`)}</name><Style><LineStyle><color>ff${kmlColor(o)}</color><width>2</width></LineStyle><PolyStyle><color>99${kmlColor(o)}</color></PolyStyle></Style>${o.t.geom === 'line' ? `<LineString><coordinates>${o.pts.map(c).join(' ')}</coordinates></LineString>` : `<Polygon><outerBoundaryIs><LinearRing><coordinates>${[...r, r[0]].map(c).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`}</Placemark>`; }).join('\n')}
</Document></kml>`;
  return { name: safeName(survey) + '.kml', type: 'application/vnd.google-earth.kml+xml', data };
}

export function toGPX(survey) {
  const st = survey.stations;
  const data = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Land Survey" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xmlEsc(survey.project.name || 'Survey')}</name><time>${new Date(survey.created).toISOString()}</time></metadata>
${st.map(s => `<wpt lat="${s.lat.toFixed(8)}" lon="${s.lon.toFixed(8)}">${s.alt != null ? `<ele>${s.alt.toFixed(2)}</ele>` : ''}<name>${xmlEsc(s.id)}</name></wpt>`).join('\n')}
${describe(survey).map((o, i) => { const c = o.c || o.pts[0]; return `<wpt lat="${c.lat.toFixed(8)}" lon="${c.lon.toFixed(8)}"><name>${xmlEsc(`${i + 1} ${o.name}`)}</name></wpt>`; }).join('\n')}
<trk><name>Boundary</name><trkseg>${(r => [...r, r[0]])(outline(st)).map(s => `<trkpt lat="${s.lat.toFixed(8)}" lon="${s.lon.toFixed(8)}"></trkpt>`).join('')}</trkseg></trk>
${survey.track?.length ? `<trk><name>Walked track</name><trkseg>${survey.track.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}"><time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('')}</trkseg></trk>` : ''}
</gpx>`;
  return { name: safeName(survey) + '.gpx', type: 'application/gpx+xml', data };
}

export function toGeoJSON(survey, P) {
  const st = survey.stations;
  const fc = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: survey.project.name, area_m2: +P.area.toFixed(2), area_acres: +(P.area / 4046.8564224).toFixed(5), perimeter_m: +P.perimeter.toFixed(3), surveyed: new Date(survey.created).toISOString() },
      geometry: { type: 'Polygon', coordinates: [(r => [...r, r[0]])(outline(st)).map(s => [+s.lon.toFixed(8), +s.lat.toFixed(8)])] } },
    ...st.map((s, i) => ({ type: 'Feature', properties: { station: s.id, accuracy_m: s.acc, observations: s.n || 1, easting: +P.utm[i].E.toFixed(3), northing: +P.utm[i].N.toFixed(3) },
      geometry: { type: 'Point', coordinates: [+s.lon.toFixed(8), +s.lat.toFixed(8)] } })),
    ...describe(survey).map((o, i) => { const c = p => [+p.lon.toFixed(8), +p.lat.toFixed(8)];
      return { type: 'Feature', properties: { object: i + 1, type: o.t.name, name: o.f.name || null, width_m: o.w, depth_m: o.t.geom === 'rect' ? o.l : undefined, area_m2: o.area && +o.area.toFixed(2), length_m: o.length && +o.length.toFixed(3), fall_m: o.f.fall, position_from: o.f.tie ? 'tape' : o.f.src },
        geometry: o.t.geom === 'line' ? { type: 'LineString', coordinates: o.pts.map(c) } : o.c && !o.ring ? { type: 'Point', coordinates: c(o.c) } : { type: 'Polygon', coordinates: [[...(o.ring || o.pts), (o.ring || o.pts)[0]].map(c)] } }; }),
  ] };
  return { name: safeName(survey) + '.geojson', type: 'application/geo+json', data: JSON.stringify(fc, null, 1) };
}

export async function shareFile({ name, type, data }) {
  const file = new File([data], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  return downloadFile({ name, type, data });
}
export function downloadFile({ name, type, data }) {
  const url = URL.createObjectURL(new File([data], name, { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
