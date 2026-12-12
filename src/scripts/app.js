// 謙哥的實戰基地｜台灣空間資料互動展示站 — MapLibre 3D 用戶端（全部資料為靜態 GeoJSON）
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const BASE = (document.body.dataset.base || '/').replace(/\/?$/, '/');
const dataUrl = (f) => BASE + 'data/' + f;   // 相對於 Astro base，子路徑 /twgeo-demo/ 也正確
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const fmt = (v, d = 0) => (v == null || Number.isNaN(v)) ? '—' : Number(v).toLocaleString('zh-TW', { maximumFractionDigits: d, minimumFractionDigits: d });
window.__demo = { ready: false, errors: [] };

const NLSC = 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}';
const METRICS = {
  service_gap_score: { label: '服務缺口分數', unit: '分', d: 1 },
  address_count: { label: '門牌數', unit: '筆', d: 0 },
  nearest_hospital_m: { label: '最近醫院距離', unit: 'm', d: 0 },
  nearest_clinic_m: { label: '最近診所距離', unit: 'm', d: 0 },
};
const PALETTE = ['#fff1c9', '#fdc879', '#f99151', '#e4572e', '#9e1f3f'];
const CAM = {
  s1: { center: [121.54, 25.02], zoom: 10.25, pitch: 55, bearing: -18 },
  s1flat: { pitch: 0, bearing: 0 },
  T101: { center: [121.5645, 25.0335], zoom: 14.7, pitch: 45, bearing: -15 },
  DX: { center: [121.5155, 25.0136], zoom: 14.9, pitch: 45, bearing: 10 },
  TSP: { center: [121.552, 25.033], zoom: 13.1, pitch: 40, bearing: 0 },
  t101: { center: [121.5645, 25.0335], zoom: 15.6, pitch: 62, bearing: 32 },
  xinyi: { center: [121.572, 25.032], zoom: 13.9, pitch: 55, bearing: -25 },
};

const state = { scene: 1, metric: 'service_gap_score', is3d: true, base: true, district: '', markers: [] };
let villages, districts, routing, stats, buildings, breaks = {};

const map = new maplibregl.Map({
  container: 'map',
  style: {
    version: 8,
    sources: { nlsc: { type: 'raster', tiles: [NLSC], tileSize: 256, maxzoom: 19,
      attribution: '底圖 © <a href="https://maps.nlsc.gov.tw/" target="_blank" rel="noopener">內政部國土測繪中心 NLSC</a>' } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#dfe6ea' } },
      { id: 'nlsc', type: 'raster', source: 'nlsc', paint: { 'raster-opacity': 0.82, 'raster-saturation': -0.35 } },
    ],
  },
  ...CAM.s1,
  maxPitch: 75,
  attributionControl: { compact: false, customAttribution:
    '村里／門牌／設施 OGDL-TW-1.0｜路網、建物 © OpenStreetMap contributors（ODbL）' },
});
window.__demo.map = map;
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
map.on('error', (e) => {   // 圖磚離線時只降級為底色，不中斷互動
  const msg = (e && e.error && e.error.message) || String(e);
  window.__demo.errors.push(msg);
  if (e && e.sourceId === 'nlsc') setStatus('NLSC 底圖暫時無法載入，已改用離線底色（資料圖層不受影響）');
  else console.warn('[map]', msg);
});
function setStatus(t) { $('#status').textContent = t; }

function quantileBreaks(vals) {
  const s = vals.filter((v) => v != null).sort((a, b) => a - b);
  return [0.2, 0.4, 0.6, 0.8].map((q) => s[Math.floor(q * (s.length - 1))]);
}
function colorExpr(metric) {
  const b = breaks[metric];
  return ['step', ['get', metric], PALETTE[0], b[0], PALETTE[1], b[1], PALETTE[2], b[2], PALETTE[3], b[3], PALETTE[4]];
}
function heightExpr(metric) {
  const vals = villages.features.map((f) => f.properties[metric]);
  const max = Math.max(...vals);
  const scale = metric === 'address_count' ? 9000 : 6000;
  return ['+', 60, ['*', scale / max, ['to-number', ['get', metric], 0]]];
}

async function load() {
  const get = (f) => fetch(dataUrl(f)).then((r) => { if (!r.ok) throw new Error(f + ' HTTP ' + r.status); return r.json(); });
  [villages, districts, routing, stats, buildings] = await Promise.all([
    get('villages_service_gap.geojson'), get('districts.json'), get('pgrouting_layers.geojson'),
    get('pgrouting_stats.json'), get('xinyi_buildings_3d.geojson')]);
  for (const m of Object.keys(METRICS)) breaks[m] = quantileBreaks(villages.features.map((f) => f.properties[m]));
}

function addLayers() {
  map.addSource('villages', { type: 'geojson', data: villages, promoteId: 'village_code' });
  map.addLayer({ id: 'v-fill', type: 'fill', source: 'villages', paint: { 'fill-color': colorExpr(state.metric), 'fill-opacity': 0.78 } });
  map.addLayer({ id: 'v-3d', type: 'fill-extrusion', source: 'villages', paint: {
    'fill-extrusion-color': colorExpr(state.metric), 'fill-extrusion-height': heightExpr(state.metric),
    'fill-extrusion-opacity': 0.88 } });
  map.addLayer({ id: 'v-line', type: 'line', source: 'villages', paint: { 'line-color': '#5a3a2a', 'line-width': 0.4, 'line-opacity': 0.5 } });
  map.addLayer({ id: 'v-hl', type: 'line', source: 'villages', filter: ['==', ['get', 'district_name'], '__none__'],
    paint: { 'line-color': '#14324a', 'line-width': 2.2 } });

  map.addSource('routing', { type: 'geojson', data: routing });
  const zoneColor = ['match', ['get', 'kind'], 'walk5', '#1b9e77', 'walk10', '#66c2a5', 'circle500', '#7570b3', '#999'];
  map.addLayer({ id: 'z-fill', type: 'fill', source: 'routing', filter: ['==', ['get', 'layer'], 'zone'],
    paint: { 'fill-color': zoneColor, 'fill-opacity': ['match', ['get', 'kind'], 'circle500', 0.08, 'walk10', 0.25, 0.4] } });
  map.addLayer({ id: 'z-line', type: 'line', source: 'routing', filter: ['==', ['get', 'layer'], 'zone'],
    paint: { 'line-color': zoneColor, 'line-width': 2.2, 'line-dasharray': ['match', ['get', 'kind'], 'circle500', ['literal', [3, 2]], ['literal', [1, 0]]] } });
  const routeColor = ['match', ['get', 'kind'], 'tsp', '#d95f02', 'drive:TPE→T101', '#e7298a', 'walk:TPE→T101', '#1b9e77', 'drive:BQ→T101', '#3366cc', 'walk:BQ→T101', '#33a02c', '#666'];
  map.addLayer({ id: 'r-casing', type: 'line', source: 'routing', filter: ['==', ['get', 'layer'], 'route'],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 7 } });
  map.addLayer({ id: 'r-line', type: 'line', source: 'routing', filter: ['==', ['get', 'layer'], 'route'],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': routeColor, 'line-width': 4 } });
  map.addLayer({ id: 'pts', type: 'circle', source: 'routing', filter: ['in', ['get', 'layer'], ['literal', ['stop', 'poi']]],
    paint: { 'circle-radius': 6, 'circle-color': ['match', ['get', 'layer'], 'poi', '#f28c28', '#14324a'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });

  map.addSource('bldg', { type: 'geojson', data: buildings });
  map.addLayer({ id: 'b-3d', type: 'fill-extrusion', source: 'bldg', paint: {
    'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'h'], 0, '#d7e3ec', 15, '#9fbdd6', 40, '#4f86b8', 100, '#f28c28', 300, '#c2185b', 508, '#7b1fa2'],
    'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'mh'], 'fill-extrusion-opacity': 0.92 } });
}

const SCENE_LAYERS = { 1: ['v-fill', 'v-3d', 'v-line', 'v-hl'], 2: ['z-fill', 'z-line', 'r-casing', 'r-line', 'pts'], 3: ['b-3d'] };
function vis(id, on) { map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }

function applyScene1Mode() {
  vis('v-fill', state.scene === 1 && !state.is3d);
  vis('v-3d', state.scene === 1 && state.is3d);
}
function routingFilters() {
  const zones = $$('input[data-zone]').filter((i) => i.checked).map((i) => i.dataset.zone);
  const routes = $$('input[data-route]').filter((i) => i.checked).map((i) => i.dataset.route);
  const zf = ['all', ['==', ['get', 'layer'], 'zone'], ['in', ['get', 'kind'], ['literal', zones]]];
  const rf = ['all', ['==', ['get', 'layer'], 'route'], ['in', ['get', 'kind'], ['literal', routes]]];
  map.setFilter('z-fill', zf); map.setFilter('z-line', zf);
  map.setFilter('r-casing', rf); map.setFilter('r-line', rf);
  const showStops = routes.includes('tsp');
  map.setFilter('pts', ['any', ['==', ['get', 'layer'], 'poi'], ['all', ['==', ['get', 'layer'], 'stop'], ['literal', showStops]]]);
  placeMarkers();
}
function clearMarkers() { state.markers.forEach((m) => m.remove()); state.markers = []; }
function placeMarkers() {
  clearMarkers();
  if (state.scene !== 2) return;
  const showStops = $('input[data-route="tsp"]').checked;
  for (const f of routing.features) {
    const p = f.properties;
    if (p.layer !== 'poi' && !(p.layer === 'stop' && showStops)) continue;
    const el = document.createElement('div');
    el.className = 'mk' + (p.layer === 'poi' ? ' poi' : '');
    el.textContent = p.layer === 'poi' ? p.label : '第' + p.visit_order + '站';
    el.title = p.layer === 'poi' ? p.label : p.name;
    state.markers.push(new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -8] }).setLngLat(f.geometry.coordinates).addTo(map));
  }
}

function setScene(n, fly = true) {
  state.scene = n;
  $$('.scene-btn').forEach((b) => b.classList.toggle('active', +b.dataset.scene === n));
  $$('.scene-ui').forEach((s) => s.classList.toggle('hidden', +s.dataset.for !== n));
  for (const [k, ids] of Object.entries(SCENE_LAYERS)) ids.forEach((id) => vis(id, +k === n));
  applyScene1Mode();
  if (n === 2) routingFilters(); else clearMarkers();
  renderLegend(); renderKpi();
  if (fly) {
    const cam = n === 1 ? (state.district ? null : CAM.s1) : n === 2 ? CAM.T101 : CAM.t101;
    if (cam) map.flyTo({ ...cam, pitch: state.is3d ? cam.pitch : 0, duration: 2200, essential: true });
    else zoomDistrict(state.district);
  }
}

function renderLegend() {
  const el = $('#legend');
  if (state.scene === 1) {
    const m = METRICS[state.metric], b = breaks[state.metric];
    const lab = (i) => i === 0 ? '＜ ' + fmt(b[0], m.d) : i === 4 ? '≥ ' + fmt(b[3], m.d) : fmt(b[i - 1], m.d) + ' – ' + fmt(b[i], m.d);
    el.innerHTML = '<h3>圖例：' + m.label + '（' + m.unit + '，五分位）</h3>' +
      PALETTE.map((c, i) => '<div class="row"><span class="sw" style="background:' + c + '"></span>' + lab(i) + '</div>').join('') +
      '<p class="note">3D 柱高與指標值成正比。分數＝100 ×（0.40 PR(門牌數) + 0.25 PR(最近診所) + 0.20 PR(最近醫院) + 0.15 PR(最近超商)），PR 為 1,512 村里內百分位（延伸實戰 03）。</p>';
  } else if (state.scene === 2) {
    const rows = [['sw', '#1b9e77', '步行 5 分鐘等時圈'], ['sw', '#66c2a5', '步行 10 分鐘等時圈'], ['sw', '#7570b3', '500 m 直線圓（虛線）'],
      ['ln', '#e7298a', '開車 台北車站→台北101'], ['ln', '#1b9e77', '步行 台北車站→台北101'], ['ln', '#3366cc', '開車 板橋站→台北101'], ['ln', '#d95f02', '10 店 TSP 真實路線']];
    el.innerHTML = '<h3>圖例</h3>' + rows.map(([t, c, l]) => '<div class="row"><span class="' + t + '" style="' + (t === 'sw' ? 'background:' : 'border-color:') + c + '"></span>' + l + '</div>').join('') +
      '<p class="note">步行 4.8 km/h；等時圈＝pgr_drivingDistance 可達頂點 → ST_ConcaveHull。開車為自由車流速度，未含號誌與壅塞。</p>';
  } else {
    const st = [[0, '#d7e3ec', '0'], [15, '#9fbdd6', '15 m'], [40, '#4f86b8', '40 m'], [100, '#f28c28', '100 m'], [300, '#c2185b', '300 m'], [508, '#7b1fa2', '508 m（台北101）']];
    el.innerHTML = '<h3>圖例：建物高度</h3>' + st.map(([, c, l]) => '<div class="row"><span class="sw" style="background:' + c + '"></span>' + l + '</div>').join('') +
      '<p class="note">只含 OSM 封閉 way 建物（multipolygon relation 未納入），覆蓋率依 OSM 貢獻者而定。</p>';
  }
}

function median(a) { const s = a.filter((v) => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; }
function renderKpi() {
  const el = $('#kpi');
  if (state.scene === 1) {
    const feats = villages.features.filter((f) => !state.district || f.properties.district_name === state.district.split('|')[1] && f.properties.county_name === state.district.split('|')[0]);
    const P = feats.map((f) => f.properties);
    const sum = (k) => P.reduce((a, p) => a + (p[k] || 0), 0);
    const top = [...P].sort((a, b) => b.service_gap_score - a.service_gap_score)[0];
    const m = METRICS[state.metric];
    el.innerHTML = '<h3>' + (state.district ? state.district.replace('|', ' ') : '雙北全區') + ' 即時摘要</h3><div class="kpis">' +
      '<div class="kpi"><div class="v">' + fmt(P.length) + '</div><div class="k">村里數</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(sum('address_count')) + '</div><div class="k">門牌數</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(sum('clinic_count')) + ' / ' + fmt(sum('hospital_count')) + '</div><div class="k">診所 / 醫院</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(median(P.map((p) => p[state.metric])), m.d) + '</div><div class="k">' + m.label + ' 中位數（' + m.unit + '）</div></div>' +
      '</div><p class="note">缺口最高：' + top.district_name + ' ' + top.village_name + '（' + fmt(top.service_gap_score, 1) + ' 分，最近診所 ' + fmt(top.nearest_clinic_m) + ' m）</p>';
  } else if (state.scene === 2) {
    const z = stats.zones, t = stats.tsp;
    const row = (code, k, name) => '<tr><td>' + name + '</td><td>' + fmt(z[code + '/' + k].km2, 3) + '</td><td>' + fmt(z[code + '/' + k].addr) + '</td></tr>';
    el.innerHTML = '<h3>實測對比（pgRouting 3.7.3）</h3><table class="cmp"><tr><th>範圍</th><th>km²</th><th>門牌</th></tr>' +
      row('T101', 'circle500', '101・500 m 圓') + row('T101', 'walk5', '101・步行 5 分') + row('T101', 'walk10', '101・步行 10 分') +
      row('DX', 'circle500', '頂溪・500 m 圓') + row('DX', 'walk5', '頂溪・步行 5 分') + row('DX', 'walk10', '頂溪・步行 10 分') + '</table>' +
      '<p class="note">台北101 的 500 m 圓內有 ' + stats.circle_not_reach_walk10.T101 + ' 筆門牌步行 10 分鐘到不了；5 分鐘步行範圍只有 500 m 圓的 16 %（101）～30 %（頂溪）。</p>' +
      '<p class="note"><b>10 店 TSP：</b>' + t.order + '，真實路線 ' + fmt(t.route_m) + ' m／' + t.route_min + ' 分；直覺順序 ' + t.naive_min + ' 分；直線環狀 ' + fmt(t.straight_loop_m) + ' m。</p>';
  } else {
    const P = buildings.features.map((f) => f.properties);
    const cnt = (s) => P.filter((p) => p.src === s).length;
    const tall = [...P].filter((p) => p.name).sort((a, b) => b.h - a.h).slice(0, 4);
    el.innerHTML = '<h3>信義區 OSM 建物</h3><div class="kpis">' +
      '<div class="kpi"><div class="v">' + fmt(P.length) + '</div><div class="k">建物棟數</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(Math.max(...P.map((p) => p.h))) + ' m</div><div class="k">最高（台北101）</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(cnt('height') + cnt('levels')) + '</div><div class="k">有高度／樓層標籤</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(cnt('default')) + '</div><div class="k">預設 3.5 m</div></div></div>' +
      '<p class="note">有名稱的最高建物：' + tall.map((p) => p.name + ' ' + fmt(p.h, 1) + ' m').join('、') + '</p>';
  }
}

function zoomDistrict(key) {
  if (!key) { map.setFilter('v-hl', ['==', ['get', 'district_name'], '__none__']); return map.flyTo({ ...CAM.s1, pitch: state.is3d ? CAM.s1.pitch : 0, duration: 1800 }); }
  const [county, town] = key.split('|');
  const d = districts.find((x) => x.county_name === county && x.district_name === town);
  map.setFilter('v-hl', ['all', ['==', ['get', 'county_name'], county], ['==', ['get', 'district_name'], town]]);
  const b = new maplibregl.LngLatBounds();
  villages.features.filter((f) => f.properties.county_name === county && f.properties.district_name === town)
    .forEach((f) => f.geometry.coordinates.flat(f.geometry.type === 'MultiPolygon' ? 2 : 1).forEach((c) => b.extend(c)));
  const cam = map.cameraForBounds(b, { padding: 60 }) || { center: [d.centroid_lon, d.centroid_lat], zoom: 12.5 };
  map.flyTo({ ...cam, pitch: state.is3d ? 50 : 0, bearing: state.is3d ? -15 : 0, duration: 2000 });
}

function popupHtml(title, rows) {
  return '<div class="pop"><h4>' + title + '</h4><table>' + rows.map(([k, v]) => '<tr><td>' + k + '</td><td>' + v + '</td></tr>').join('') + '</table></div>';
}
function bindPopups() {
  const vClick = (e) => {
    const p = e.features[0].properties;
    new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(popupHtml(p.county_name + p.district_name + ' ' + p.village_name, [
      ['服務缺口分數', fmt(p.service_gap_score, 1)], ['門牌數', fmt(p.address_count)], ['門牌密度（/km²）', fmt(p.address_per_km2, 1)],
      ['面積（km²）', fmt(p.area_km2, 3)], ['設施總數', fmt(p.total_facilities)], ['超商／診所／醫院', p.cvs_count + '／' + p.clinic_count + '／' + p.hospital_count],
      ['最近超商（m）', fmt(p.nearest_cvs_m)], ['最近診所（m）', fmt(p.nearest_clinic_m)], ['最近醫院（m）', fmt(p.nearest_hospital_m)]])).addTo(map);
  };
  map.on('click', 'v-fill', vClick); map.on('click', 'v-3d', vClick);
  map.on('click', 'b-3d', (e) => {
    const p = e.features[0].properties;
    const src = { height: 'OSM height 標籤', levels: 'building:levels × 3.2 m', default: '無標籤，預設 1 層 3.5 m' }[p.src];
    new maplibregl.Popup().setLngLat(e.lngLat).setHTML(popupHtml(p.name || '（未命名建物）', [
      ['高度', fmt(p.h, 1) + ' m'], ['樓層', fmt(p.lv)], ['高度來源', src], ['OSM way', '<a href="https://www.openstreetmap.org/way/' + p.id + '" target="_blank" rel="noopener">' + p.id + '</a>']])).addTo(map);
  });
  map.on('click', 'z-fill', (e) => {
    const p = e.features[0].properties, s = stats.zones[p.code + '/' + p.kind];
    new maplibregl.Popup().setLngLat(e.lngLat).setHTML(popupHtml((p.code === 'T101' ? '台北101' : '頂溪站') + '・' + p.label, [['面積（km²）', fmt(s.km2, 3)], ['範圍內門牌', fmt(s.addr)]])).addTo(map);
  });
  map.on('click', 'r-line', (e) => {
    const p = e.features[0].properties;
    const rows = p.meters ? [['距離', fmt(p.meters) + ' m'], ['時間', fmt(p.seconds / 60, 1) + ' 分']] : [['真實路線', fmt(stats.tsp.route_m) + ' m'], ['時間', stats.tsp.route_min + ' 分']];
    new maplibregl.Popup().setLngLat(e.lngLat).setHTML(popupHtml(p.label, rows)).addTo(map);
  });
  for (const id of ['v-fill', 'v-3d', 'b-3d', 'z-fill', 'r-line']) {
    map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
  }
}

function bindUi() {
  $$('.scene-btn').forEach((b) => b.addEventListener('click', () => setScene(+b.dataset.scene)));
  $('#metric').addEventListener('change', (e) => {
    state.metric = e.target.value;
    map.setPaintProperty('v-fill', 'fill-color', colorExpr(state.metric));
    map.setPaintProperty('v-3d', 'fill-extrusion-color', colorExpr(state.metric));
    map.setPaintProperty('v-3d', 'fill-extrusion-height', heightExpr(state.metric));
    renderLegend(); renderKpi();
  });
  const sel = $('#district');
  for (const d of [...districts].sort((a, b) => (a.county_name + a.district_name).localeCompare(b.county_name + b.district_name, 'zh-Hant'))) {
    const o = document.createElement('option'); o.value = d.county_name + '|' + d.district_name;
    o.textContent = d.county_name + ' ' + d.district_name + '（平均缺口 ' + d.avg_service_gap_score + '）'; sel.appendChild(o);
  }
  sel.addEventListener('change', (e) => { state.district = e.target.value; zoomDistrict(state.district); renderKpi(); });
  $$('input[data-zone],input[data-route]').forEach((i) => i.addEventListener('change', routingFilters));
  $$('.chip[data-site]').forEach((c) => c.addEventListener('click', () => {
    $$('.chip[data-site]').forEach((x) => x.classList.toggle('active', x === c));
    const cam = CAM[c.dataset.site];
    map.flyTo({ ...cam, pitch: state.is3d ? cam.pitch : 0, duration: 2000 });
  }));
  $$('.chip[data-cam]').forEach((c) => c.addEventListener('click', () => {
    $$('.chip[data-cam]').forEach((x) => x.classList.toggle('active', x === c));
    if (c.dataset.cam === 'orbit') return orbit();
    map.flyTo({ ...CAM[c.dataset.cam], duration: 2200 });
  }));
  $('#toggle3d').addEventListener('click', () => {
    state.is3d = !state.is3d;
    $('#toggle3d').textContent = state.is3d ? '2D' : '3D';
    applyScene1Mode();
    map.easeTo({ pitch: state.is3d ? 55 : 0, bearing: state.is3d ? map.getBearing() || -18 : 0, duration: 1200 });
  });
  $('#toggleBase').addEventListener('click', () => {
    state.base = !state.base; vis('nlsc', state.base);
    $('#toggleBase').textContent = '底圖：' + (state.base ? '開' : '關');
  });
}
function orbit() {
  map.flyTo({ ...CAM.t101, duration: 1200 });
  map.once('moveend', () => {
    const start = map.getBearing(); let t0;
    const step = (ts) => { t0 = t0 || ts; const k = (ts - t0) / 9000; if (k > 1) return;
      map.setBearing(start + 360 * k); requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

// 讓 headless 驗證與分享連結可直接指定場景：?scene=2&site=DX
function applyQuery() {
  const q = new URLSearchParams(location.search);
  const sc = +q.get('scene') || 1;
  if (q.get('metric') && METRICS[q.get('metric')]) { $('#metric').value = q.get('metric'); $('#metric').dispatchEvent(new Event('change')); }
  setScene(sc, false);
  const cam = sc === 1 ? CAM.s1 : sc === 2 ? (CAM[q.get('site')] || CAM.T101) : (CAM[q.get('cam')] || CAM.t101);
  map.jumpTo(cam);
  if (q.get('district')) { $('#district').value = q.get('district'); state.district = q.get('district'); zoomDistrict(state.district); renderKpi(); }
}

Promise.all([load(), new Promise((r) => map.on('load', r))]).then(() => {
  addLayers(); bindUi(); bindPopups(); applyQuery();
  map.once('idle', () => { window.__demo.ready = true; });
}).catch((err) => { console.error(err); setStatus('資料載入失敗：' + err.message); });
