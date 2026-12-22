import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { createIcons, icons } from 'lucide';
import {
  G_GRAVITY,
  normalizeVi,
  parseCoordOrGoogleMapsUrl,
  formatCoord,
  haversineKm,
  pointInRings,
  formatVnNum,
  classifySeismic,
  classifyLightning,
  windZoneColor,
  seismicColor,
  lightningColor,
  reverseGeocode,
} from './geo.js';
import {
  fmtClimateVal,
  renderClimateChartSVG,
  renderWindRoseSection,
  renderStationMonthlyTable,
  buildStationCsv,
  renderAppendixBContent,
} from './climate.js';

const ATLAS_MAPS = [
  { fig: 'Hình 2.1', title: 'Bản đồ phân vùng khí hậu xây dựng trên lãnh thổ Việt Nam', file: '/maps/hinh-2-1-khi-hau.jpg' },
  { fig: 'Hình 2.2', title: 'Bản đồ phân bố mạng lưới trạm khí tượng trên lãnh thổ Việt Nam', file: '/maps/hinh-2-2-tram-khi-tuong.jpg' },
  { fig: 'Hình 3.1', title: 'Bản đồ thủy triều ở Biển Đông', file: '/maps/hinh-3-1-thuy-trieu.jpg' },
  { fig: 'Hình 3.2', title: 'Bản đồ nước dâng do bão lớn nhất vùng ven biển Việt Nam (tần suất 5%)', file: '/maps/hinh-3-2-nuoc-dang-bao.jpg' },
  { fig: 'Hình 3.3', title: 'Bản đồ chấn tâm động đất và đứt gãy hoạt động lãnh thổ Việt Nam', file: '/maps/hinh-3-3-chan-tam-dong-dat.jpg' },
  { fig: 'Hình 3.4', title: 'Bản đồ phân vùng độ muối khí quyển trên lãnh thổ Việt Nam', file: '/maps/hinh-3-4-do-muoi-khi-quyen.jpg' },
  { fig: 'Hình 4.1', title: 'Bản đồ mật độ sét đánh trung bình năm lãnh thổ Việt Nam', file: '/maps/hinh-4-1-mat-do-set.jpg' },
  { fig: 'Hình 5.1', title: 'Bản đồ phân vùng áp lực gió trên lãnh thổ Việt Nam', file: '/maps/hinh-5-1-ap-luc-gio.jpg' },
  { fig: 'Hình 6.1', title: 'Bản đồ phân vùng đỉnh gia tốc nền tham chiếu agR (chu kỳ lặp 500 năm, nền A)', file: '/maps/hinh-6-1-gia-toc-nen-agr.jpg' },
  { fig: 'Hình 6.2', title: 'Bản đồ phân vùng động đất theo phổ phản ứng chu kỳ ngắn Ss', file: '/maps/hinh-6-2-pho-phan-ung-ss.jpg' },
  { fig: 'Hình 6.3', title: 'Bản đồ phân vùng động đất theo phổ phản ứng chu kỳ dài S1', file: '/maps/hinh-6-3-pho-phan-ung-s1.jpg' },
];

const state = {
  provinces: [],
  provinceMap: new Map(),
  communes: [],
  communeMap: new Map(),
  stations: [],
  stationMap: new Map(),
  windRoses: {},
  appendixB: null,
  geomCache: new Map(),
  selectedCommune: null,
  selectedPoint: null,
  matchInfo: null,
  nearestStations: [],
  activeNearestStationIdx: 0,
  showStationsOnMap: false,
  climateView: {
    stationId: null,
    group: 'temp',
    windRoseMonth: -1,
  },
  appBView: {
    subTab: 'b1',
  },
  compareIds: [],
  basemap: 'gmaps_road',
  choropleth: 'none',
  settings: {
    googleApiKey: '',
    coordFormat: 'dd',
    autoReverseGeocode: true,
  },
  table: {
    filtered: [],
    page: 1,
    pageSize: 50,
  },
};

let map = null;
let tileLayers = {};
let activeTileLayer = null;
let provinceOutlineLayer = null;
let choroplethLayer = null;
let selectedBoundaryLayer = null;
let stationsLayer = null;
let stationConnectorLayer = null;
let activeMarker = null;
let toastTimer = null;

function $(id) {
  return document.getElementById(id);
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2800);
}

function loadSavedState() {
  try {
    const savedSettings = JSON.parse(localStorage.getItem('qcvn02_settings') || '{}');
    Object.assign(state.settings, savedSettings);
    const savedCompare = JSON.parse(localStorage.getItem('qcvn02_compare') || '[]');
    if (Array.isArray(savedCompare)) state.compareIds = savedCompare;
  } catch {
    // ignore storage errors
  }
}

function persistSettings() {
  try {
    localStorage.setItem('qcvn02_settings', JSON.stringify(state.settings));
  } catch {
    // ignore
  }
}

function persistCompare() {
  try {
    localStorage.setItem('qcvn02_compare', JSON.stringify(state.compareIds));
  } catch {
    // ignore
  }
}

async function decodeEmbeddedJson(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const text = await new Response(stream).text();
    return JSON.parse(text);
  }
  throw new Error('Trình duyệt không hỗ trợ DecompressionStream (cần Chrome/Edge/Firefox/Safari hiện đại).');
}

function resolveAtlasAsset(filePath) {
  const embedded = window.__QCVN02_EMBEDDED__;
  if (embedded?.maps?.[filePath]) {
    return embedded.maps[filePath];
  }
  return filePath.startsWith('/') ? `.${filePath}` : filePath;
}

async function fetchProvinceGeoms(provId) {
  if (state.geomCache.has(provId)) return state.geomCache.get(provId);
  const key = String(provId).padStart(2, '0');
  const embedded = window.__QCVN02_EMBEDDED__;
  if (embedded?.geoms?.[key]) {
    const data = await decodeEmbeddedJson(embedded.geoms[key]);
    state.geomCache.set(provId, data);
    return data;
  }
  const res = await fetch(`./data/geoms/${key}.json`);
  if (!res.ok) return {};
  const data = await res.json();
  state.geomCache.set(provId, data);
  return data;
}

function ringsToLatLngs(rings) {
  return rings.map((ring) => ring.map(([lng, lat]) => [lat, lng]));
}

/**
 * Exact coordinate lookup:
 * 1. BBox filter across all 3,321 communes
 * 2. Load candidate province polygons & run exact Point-in-Polygon (ray casting)
 * 3. If outside land (sea/border), return nearest commune by Haversine distance
 */
async function lookupByCoordinate(lat, lng) {
  const candidates = [];
  for (const c of state.communes) {
    if (!c.bb) continue;
    const [minLng, minLat, maxLng, maxLat] = c.bb;
    if (lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat) {
      candidates.push(c);
    }
  }

  // Group candidates by province so we fetch only needed province geom files
  const provIds = [...new Set(candidates.map((c) => c.p))];
  await Promise.all(provIds.map((pid) => fetchProvinceGeoms(pid)));

  for (const c of candidates) {
    const geoms = state.geomCache.get(c.p);
    const rings = geoms?.[c.id];
    if (rings && pointInRings(lng, lat, rings)) {
      return {
        commune: c,
        exact: true,
        distanceKm: haversineKm(lat, lng, c.lat, c.lng),
      };
    }
  }

  // Nearest commune fallback (for coastal/sea/border coordinates)
  let best = null;
  let bestDist = Infinity;
  for (const c of state.communes) {
    if (c.lat == null || c.lng == null) continue;
    const d = haversineKm(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  if (best) {
    await fetchProvinceGeoms(best.p);
  }
  return {
    commune: best,
    exact: false,
    distanceKm: bestDist,
  };
}

function findNearbyCommunes(commune, count = 4) {
  const list = [];
  for (const c of state.communes) {
    if (c.id === commune.id || c.lat == null || c.lng == null) continue;
    // Fast rough box filter (~0.6 deg ~ 65km) unless island
    if (Math.abs(c.lat - commune.lat) > 0.8 || Math.abs(c.lng - commune.lng) > 0.8) continue;
    const dist = haversineKm(commune.lat, commune.lng, c.lat, c.lng);
    list.push({ c, dist });
  }
  // Fallback for remote islands (Hoang Sa, Truong Sa, Bach Long Vi, Con Dao...)
  if (list.length < count) {
    for (const c of state.communes) {
      if (c.id === commune.id || c.lat == null) continue;
      const dist = haversineKm(commune.lat, commune.lng, c.lat, c.lng);
      list.push({ c, dist });
    }
  }
  list.sort((a, b) => a.dist - b.dist);
  return list.slice(0, count);
}

/* ================= MAP INITIALIZATION ================= */
function initMap() {
  map = L.map('map', {
    center: [16.05, 107.2],
    zoom: 6,
    zoomControl: false,
    preferCanvas: true,
  });

  tileLayers = {
    gmaps_road: L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&hl=vi&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 20,
      attribution: '© Google Maps • QCVN 02:2022/BXD (SĐ 01:2026)',
    }),
    gmaps_hybrid: L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&hl=vi&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 20,
      attribution: '© Google Satellite • QCVN 02:2022/BXD (SĐ 01:2026)',
    }),
    gmaps_terrain: L.tileLayer('https://mt{s}.google.com/vt/lyrs=p&hl=vi&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 20,
      attribution: '© Google Terrain • QCVN 02:2022/BXD (SĐ 01:2026)',
    }),
    vector: null,
  };

  activeTileLayer = tileLayers.gmaps_road;
  activeTileLayer.addTo(map);

  // Draw crisp national 34-province vector boundary layer (always helpful & works offline!)
  provinceOutlineLayer = L.layerGroup().addTo(map);
  renderProvinceOutlines();

  choroplethLayer = L.layerGroup().addTo(map);
  selectedBoundaryLayer = L.layerGroup().addTo(map);
  stationConnectorLayer = L.layerGroup().addTo(map);
  stationsLayer = L.layerGroup().addTo(map);

  map.on('mousemove', (e) => {
    const { lat, lng } = e.latlng;
    $('cursor-coords').innerHTML = `<i data-lucide="mouse-pointer-2"></i><span>${formatCoord(lat, lng, state.settings.coordFormat)}</span>`;
    createIcons({ icons, root: $('cursor-coords') });
  });

  map.on('click', async (e) => {
    const { lat, lng } = e.latlng;
    await selectByCoordinate(lat, lng, true);
  });
}

function findNearestStations(lat, lng, count = 3) {
  if (!state.stations.length) return [];
  return state.stations
    .map((s) => ({ station: s, dist: haversineKm(lat, lng, s.lat, s.lng) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, count);
}

function renderStationsOverlay() {
  if (!stationsLayer) return;
  stationsLayer.clearLayers();
  if (!state.showStationsOnMap) {
    renderStationConnector();
    return;
  }
  const activeSt = state.nearestStations[state.activeNearestStationIdx]?.station;
  for (const s of state.stations) {
    const isActive = activeSt && s.id === activeSt.id;
    const marker = L.circleMarker([s.lat, s.lng], {
      radius: isActive ? 7.5 : 5,
      color: '#ffffff',
      weight: isActive ? 2.2 : 1.5,
      fillColor: isActive ? '#0d9488' : '#0f766e',
      fillOpacity: isActive ? 1 : 0.85,
    });
    const tAnn = s.c?.a2?.[12];
    const rAnn = s.c?.a25?.[12];
    marker.bindTooltip(
      `<strong>Trạm ${s.n}</strong> (${s.prov})<br/>Cao độ: ${s.elev != null ? formatVnNum(s.elev, 1) + ' m' : '—'}` +
        `${tAnn != null ? ` • T<sub>TB</sub>: ${formatVnNum(tAnn, 1)}°C` : ''}` +
        `${rAnn != null ? ` • Mưa: ${Math.round(rAnn)} mm` : ''}` +
        `${s.hasWR ? '<br/><em>Có bảng Hoa gió A.16</em>' : ''}`,
      { sticky: true }
    );
    marker.on('click', (ev) => {
      L.DomEvent.stopPropagation(ev);
      selectByCoordinate(s.lat, s.lng, true);
    });
    marker.addTo(stationsLayer);
  }
  renderStationConnector();
}

function renderStationConnector() {
  if (!stationConnectorLayer) return;
  stationConnectorLayer.clearLayers();
  if (!state.showStationsOnMap || !state.selectedPoint) return;
  const activeEntry = state.nearestStations[state.activeNearestStationIdx];
  if (!activeEntry) return;
  const { station, dist } = activeEntry;
  L.polyline(
    [
      [state.selectedPoint.lat, state.selectedPoint.lng],
      [station.lat, station.lng],
    ],
    {
      color: '#0d9488',
      weight: 2,
      dashArray: '6 6',
      opacity: 0.85,
      interactive: false,
    }
  )
    .bindTooltip(`Trạm ${station.n} (${dist.toFixed(1)} km)`)
    .addTo(stationConnectorLayer);
}

function renderProvinceOutlines() {
  if (!provinceOutlineLayer) return;
  provinceOutlineLayer.clearLayers();
  const isVectorOnly = state.basemap === 'vector';
  for (const p of state.provinces) {
    if (!p.rings?.length) continue;
    const poly = L.polygon(ringsToLatLngs(p.rings), {
      color: isVectorOnly ? '#334155' : '#0f4c81',
      weight: isVectorOnly ? 1.2 : 0.9,
      opacity: isVectorOnly ? 0.85 : 0.35,
      fillColor: isVectorOnly ? '#e2ecf5' : '#0f4c81',
      fillOpacity: isVectorOnly ? 0.65 : 0.02,
      interactive: false,
    });
    poly.addTo(provinceOutlineLayer);
  }
}

function setBasemap(key) {
  state.basemap = key;
  document.querySelectorAll('.seg-btn[data-basemap]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.basemap === key);
  });
  if (activeTileLayer) {
    map.removeLayer(activeTileLayer);
    activeTileLayer = null;
  }
  if (tileLayers[key]) {
    activeTileLayer = tileLayers[key];
    activeTileLayer.addTo(map);
  }
  renderProvinceOutlines();
}

async function renderProvinceChoropleth(provId) {
  choroplethLayer.clearLayers();
  const legendEl = $('map-legend');
  if (state.choropleth === 'none' || !provId) {
    legendEl.hidden = true;
    return;
  }

  const geoms = await fetchProvinceGeoms(provId);
  const provCommunes = state.communes.filter((c) => c.p === provId);
  const prov = state.provinceMap.get(provId);

  for (const c of provCommunes) {
    const rings = geoms[c.id];
    if (!rings?.length) continue;
    let fill = '#1976a5';
    let tipVal = '';
    if (state.choropleth === 'wind') {
      fill = windZoneColor(c.wz);
      tipVal = `Vùng ${c.wz} (W₀=${c.w0} daN/m²)`;
    } else if (state.choropleth === 'seismic') {
      fill = seismicColor(c.agR);
      tipVal = `agR = ${formatVnNum(c.agR, 2)}×g`;
    } else if (state.choropleth === 'lightning') {
      fill = lightningColor(c.ng);
      tipVal = `Ng = ${formatVnNum(c.ng, 1)} lần/km²/năm`;
    }

    const poly = L.polygon(ringsToLatLngs(rings), {
      color: '#ffffff',
      weight: 0.9,
      opacity: 0.85,
      fillColor: fill,
      fillOpacity: 0.48,
    });
    poly.bindTooltip(`<strong>${c.n}</strong><br/>${tipVal}`, { sticky: true });
    poly.on('click', (ev) => {
      L.DomEvent.stopPropagation(ev);
      selectByCoordinate(ev.latlng.lat, ev.latlng.lng, false);
    });
    poly.addTo(choroplethLayer);
  }

  // Render floating legend
  let title = '';
  let items = [];
  if (state.choropleth === 'wind') {
    title = `Phân vùng gió — ${prov?.name || ''}`;
    items = [
      ['I (65)', windZoneColor('I')],
      ['II (95)', windZoneColor('II')],
      ['III (125)', windZoneColor('III')],
      ['IV (155)', windZoneColor('IV')],
      ['V (185)', windZoneColor('V')],
    ];
  } else if (state.choropleth === 'seismic') {
    title = `Đỉnh gia tốc nền agR — ${prov?.name || ''}`;
    items = [
      ['≤0,03g', '#2b9348'],
      ['0,04–0,06g', '#80b918'],
      ['0,07–0,10g', '#f4a261'],
      ['0,11–0,14g', '#e76f51'],
      ['>0,14g', '#b91c1c'],
    ];
  } else if (state.choropleth === 'lightning') {
    title = `Mật độ sét Ng (lần/km²/năm) — ${prov?.name || ''}`;
    items = [
      ['≤5,5', '#3b82f6'],
      ['5,6–8,5', '#0ea5e9'],
      ['8,6–11,5', '#f59e0b'],
      ['11,6–14', '#ea580c'],
      ['>14', '#dc2626'],
    ];
  }
  legendEl.innerHTML = `
    <div class="legend-title">${title}</div>
    <div class="legend-items">
      ${items.map(([lbl, col]) => `<span class="legend-chip"><span class="legend-swatch" style="background:${col}"></span>${lbl}</span>`).join('')}
    </div>
  `;
  legendEl.hidden = false;
}

function placePinAndBoundary(lat, lng, commune, fitView = false) {
  if (activeMarker) {
    activeMarker.setLatLng([lat, lng]);
  } else {
    const pinIcon = L.divIcon({
      className: 'qcvn-pin-wrapper',
      html: `<div class="qcvn-pin"><div class="qcvn-pin-ring"></div><div class="qcvn-pin-inner"></div></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    activeMarker = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(map);
    activeMarker.on('dragend', async () => {
      const pos = activeMarker.getLatLng();
      await selectByCoordinate(pos.lat, pos.lng, false);
    });
  }

  selectedBoundaryLayer.clearLayers();
  const geoms = state.geomCache.get(commune.p);
  const rings = geoms?.[commune.id];
  if (rings?.length) {
    const highlight = L.polygon(ringsToLatLngs(rings), {
      color: '#0f4c81',
      weight: 2.6,
      opacity: 1,
      fillColor: '#1d72b8',
      fillOpacity: 0.2,
      interactive: false,
    }).addTo(selectedBoundaryLayer);

    if (fitView) {
      map.fitBounds(highlight.getBounds(), { padding: [52, 52], maxZoom: 13 });
    }
  } else if (fitView) {
    map.setView([lat, lng], 12);
  }
}

let geocodeSeq = 0;

function triggerReverseGeocode(lat, lng) {
  const mySeq = ++geocodeSeq;
  $('res-geocode-text').textContent = '';
  $('res-geocode-row').hidden = true;
  if (!state.settings.autoReverseGeocode) return;

  reverseGeocode(lat, lng, state.settings.googleApiKey).then((geo) => {
    if (mySeq !== geocodeSeq) return;
    if (!geo) return;
    $('res-geocode-text').textContent = `${geo.address} (${geo.provider})`;
    $('res-geocode-row').hidden = false;
  });
}

/* ================= SELECTION & RESULT RENDERING ================= */
async function selectByCoordinate(lat, lng, shouldPan = true) {
  const result = await lookupByCoordinate(lat, lng);
  if (!result?.commune) {
    showToast('Không tìm thấy dữ liệu đơn vị hành chính phù hợp.');
    return;
  }

  state.selectedCommune = result.commune;
  state.selectedPoint = { lat, lng };
  state.matchInfo = { exact: result.exact, distanceKm: result.distanceKm };

  $('input-coord').value = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  $('select-province').value = String(result.commune.p);

  placePinAndBoundary(lat, lng, result.commune, shouldPan);
  await renderProvinceChoropleth(result.commune.p);
  renderResultPanel();
  triggerReverseGeocode(lat, lng);
}

async function selectCommuneDirectly(commune) {
  await fetchProvinceGeoms(commune.p);
  state.selectedCommune = commune;
  state.selectedPoint = { lat: commune.lat, lng: commune.lng };
  state.matchInfo = { exact: true, distanceKm: 0 };

  $('input-coord').value = `${commune.lat.toFixed(5)}, ${commune.lng.toFixed(5)}`;
  $('select-province').value = String(commune.p);

  placePinAndBoundary(commune.lat, commune.lng, commune, true);
  await renderProvinceChoropleth(commune.p);
  renderResultPanel();
  triggerReverseGeocode(commune.lat, commune.lng);
}

function renderResultPanel() {
  const c = state.selectedCommune;
  const pt = state.selectedPoint;
  if (!c || !pt) return;

  const prov = state.provinceMap.get(c.p);
  $('result-empty').hidden = true;
  $('result-content').hidden = false;

  const badge = $('res-match-badge');
  if (state.matchInfo?.exact) {
    badge.textContent = 'Khớp ranh giới hành chính cấp xã';
    badge.className = 'match-tag';
  } else {
    badge.textContent = `Xã gần nhất • cách tâm ${state.matchInfo.distanceKm.toFixed(1)} km`;
    badge.className = 'match-tag nearest';
  }

  $('res-commune-name').textContent = c.n;
  $('res-province-name').textContent = `${prov?.name || ''} (STT #${c.i})`;
  $('res-coords').textContent = formatCoord(pt.lat, pt.lng, state.settings.coordFormat);
  $('res-area').textContent = c.a ? `${formatVnNum(c.a, 2)} km²` : '—';
  $('res-postal').textContent = c.pc || '—';

  $('btn-open-gmaps').href = `https://www.google.com/maps?q=${pt.lat.toFixed(6)},${pt.lng.toFixed(6)}`;

  // Compare bookmark toggle state
  const isSaved = state.compareIds.includes(c.id);
  const btnCompare = $('btn-toggle-compare');
  btnCompare.classList.toggle('saved', isSaved);
  btnCompare.title = isSaved ? 'Bỏ khỏi danh sách so sánh' : 'Thêm vào danh sách so sánh';
  btnCompare.innerHTML = `<i data-lucide="${isSaved ? 'bookmark-check' : 'bookmark-plus'}"></i>`;

  // Wind (Table 5.1)
  const wzEl = $('res-wind-zone');
  wzEl.textContent = `Vùng ${c.wz}`;
  wzEl.className = `wz-val wz-${c.wz}`;
  $('res-w0').textContent = String(c.w0);
  $('res-v3').textContent = String(c.v3);
  $('res-v10').textContent = String(c.v10);

  // Seismic (Table 6.1 & 6.2)
  $('res-agr').textContent = `${formatVnNum(c.agR, 2)} × g`;
  $('res-agr-ms2').textContent = `= ${formatVnNum(c.agR * G_GRAVITY, 3)} m/s²`;
  const seis = classifySeismic(c.agR);
  $('meter-agr').style.width = `${seis.pct}%`;
  $('res-agr-level').textContent = seis.label;

  $('res-ss').textContent = `${formatVnNum(c.ss, 2)} × g`;
  $('res-ss-ms2').textContent = `${formatVnNum(c.ss * G_GRAVITY, 2)} m/s²`;
  $('res-s1').textContent = `${formatVnNum(c.s1, 2)} × g`;
  $('res-s1-ms2').textContent = `${formatVnNum(c.s1 * G_GRAVITY, 2)} m/s²`;

  // Lightning (Table 4.1)
  $('res-ng').textContent = formatVnNum(c.ng, 1);
  const lt = classifyLightning(c.ng);
  const ltPill = $('res-ng-level');
  ltPill.textContent = `Mức độ: ${lt.label}`;
  ltPill.className = `risk-pill ${lt.cls}`;
  $('meter-ng').style.width = `${lt.pct}%`;

  // Nearest Meteorological Stations (Appendix A - Table A.1)
  state.nearestStations = findNearestStations(pt.lat, pt.lng, 3);
  state.activeNearestStationIdx = 0;
  renderNearestStationCard();

  // Nearby communes
  const nearby = findNearbyCommunes(c, 4);
  $('nearby-list').innerHTML = nearby
    .map(({ c: nc, dist }) => {
      const np = state.provinceMap.get(nc.p);
      return `
        <button class="nearby-item" data-commune-id="${nc.id}" type="button">
          <div class="nearby-main">
            <span class="nearby-name">${nc.n}</span>
            <span class="nearby-prov">${np?.name || ''}</span>
          </div>
          <div class="nearby-stats mono">
            <span class="nearby-dist">${dist.toFixed(1)} km</span>
            <span class="nearby-vals">Gió ${nc.wz} • agR ${formatVnNum(nc.agR, 2)}g • Sét ${formatVnNum(nc.ng, 1)}</span>
          </div>
        </button>
      `;
    })
    .join('');

  $('nearby-list').querySelectorAll('.nearby-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = state.communeMap.get(btn.dataset.communeId);
      if (target) selectCommuneDirectly(target);
    });
  });

  createIcons({ icons, root: $('result-content') });
}

function renderNearestStationCard() {
  const pillsEl = $('nearest-stations-pills');
  const list = state.nearestStations;
  if (!list.length) {
    pillsEl.innerHTML = '';
    return;
  }
  pillsEl.innerHTML = list
    .map(
      ({ station, dist }, idx) => `
      <button class="st-pill ${idx === state.activeNearestStationIdx ? 'active' : ''}" data-st-idx="${idx}" type="button">
        ${station.n} (${dist.toFixed(1)} km)
      </button>`
    )
    .join('');

  pillsEl.querySelectorAll('.st-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeNearestStationIdx = Number(btn.dataset.stIdx);
      renderNearestStationCard();
    });
  });

  const active = list[state.activeNearestStationIdx];
  if (!active) return;
  const { station: st, dist } = active;
  const sc = st.c || {};

  $('res-st-name').textContent = `Trạm ${st.n}`;
  $('res-st-loc').textContent = `${st.comm}, ${st.prov}`;
  $('res-st-dist').textContent = `Cách ${dist.toFixed(1)} km`;
  $('res-st-elev').textContent = st.elev != null ? `Cao độ ${formatVnNum(st.elev, 1)} m` : 'Cao độ —';

  const tMean = sc.a2?.[12];
  const tAbsMax = sc.a5?.[12];
  const tAbsMin = sc.a6?.[12];
  $('st-kpi-temp').textContent = tMean != null ? `${formatVnNum(tMean, 1)} °C` : '—';
  $('st-kpi-temp-ext').textContent =
    tAbsMax != null && tAbsMin != null ? `Max ${formatVnNum(tAbsMax, 1)}° / Min ${formatVnNum(tAbsMin, 1)}°` : '—';

  const hMean = sc.a10?.[12];
  const hMin = sc.a12?.[12];
  $('st-kpi-hum').textContent = hMean != null ? `${Math.round(hMean)} %` : '—';
  $('st-kpi-hum-ext').textContent = hMin != null ? `Tuyệt đối min: ${Math.round(hMin)}%` : '—';

  const rAnn = sc.a25?.[12];
  const rDayMax = sc.a26?.[12];
  $('st-kpi-rain').textContent = rAnn != null ? `${formatVnNum(rAnn, 1)} mm` : '—';
  $('st-kpi-rain-ext').textContent = rDayMax != null ? `Ngày max: ${formatVnNum(rDayMax, 1)} mm` : '—';

  const sunAnn = sc.a22?.[12];
  const thunderAnn = sc.a33?.[12];
  $('st-kpi-sun').textContent = sunAnn != null ? `${formatVnNum(sunAnn, 0)} giờ` : '—';
  $('st-kpi-sun-ext').textContent = thunderAnn != null ? `Dông: ${formatVnNum(thunderAnn, 1)} ngày/năm` : '—';

  renderStationsOverlay();
}

/* ================= SUMMARY COPY & PRINT ================= */
function buildSummaryText(c, pt) {
  const prov = state.provinceMap.get(c.p);
  const stEntry = state.nearestStations[state.activeNearestStationIdx];
  const stLines = [];
  if (stEntry) {
    const { station: st, dist } = stEntry;
    const sc = st.c || {};
    stLines.push(
      `5. Trạm khí tượng gần nhất (Phụ lục A - Bảng A.1): Trạm ${st.n} (${st.comm}, ${st.prov}) — cách ${dist.toFixed(1)} km, cao độ ${st.elev ?? '—'} m`,
      `   - Nhiệt độ TB năm (A.2): ${fmtClimateVal(sc.a2?.[12], 1)}°C | Tuyệt đối max/min (A.5/A.6): ${fmtClimateVal(sc.a5?.[12], 1)}°C / ${fmtClimateVal(sc.a6?.[12], 1)}°C`,
      `   - Độ ẩm TB năm (A.10): ${fmtClimateVal(sc.a10?.[12], 0)}% | Mưa năm (A.25): ${fmtClimateVal(sc.a25?.[12], 1)} mm | Ngày mưa max (A.26): ${fmtClimateVal(sc.a26?.[12], 1)} mm`
    );
  }
  return [
    `PHIẾU TRA CỨU SỐ LIỆU ĐIỀU KIỆN TỰ NHIÊN (SỬA ĐỔI 01:2026 QCVN 02:2022/BXD)`,
    `Địa danh: ${c.n}, ${prov?.name || ''}`,
    `Tọa độ: ${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)} (Google Maps: https://www.google.com/maps?q=${pt.lat.toFixed(6)},${pt.lng.toFixed(6)})`,
    `--------------------------------------------------`,
    `1. Gió thiết kế (Bảng 5.1): Vùng ${c.wz} | W0 = ${c.w0} daN/m² | V3s,50 = ${c.v3} m/s | V10m,50 = ${c.v10} m/s`,
    `2. Động đất chu kỳ lặp 500 năm, nền A (Bảng 6.1): agR = ${formatVnNum(c.agR, 2)}×g (${formatVnNum(c.agR * G_GRAVITY, 3)} m/s²)`,
    `3. Phổ phản ứng 2.500 năm, nền B (Bảng 6.2): Ss = ${formatVnNum(c.ss, 2)}×g | S1 = ${formatVnNum(c.s1, 2)}×g`,
    `4. Mật độ sét đánh (Bảng 4.1): Ng = ${formatVnNum(c.ng, 1)} lần/km²/năm`,
    ...stLines,
  ].join('\n');
}

function renderPrintSheet() {
  const c = state.selectedCommune;
  const pt = state.selectedPoint;
  if (!c || !pt) return;
  const prov = state.provinceMap.get(c.p);
  const stEntry = state.nearestStations[state.activeNearestStationIdx];
  const st = stEntry?.station;
  const sc = st?.c || {};
  const stationRows = st
    ? `
        <tr><td>Trạm khí tượng tham chiếu gần nhất</td><td>Bảng A.1</td><td>Trạm ${st.n} (${st.comm})</td><td><strong>Cách ${stEntry.dist.toFixed(1)} km (cao độ ${st.elev ?? '—'} m)</strong></td><td>—</td></tr>
        <tr><td>Nhiệt độ không khí năm</td><td>Bảng A.2 / A.5 / A.6</td><td>TB / Max tuyệt đối / Min tuyệt đối</td><td><strong>${fmtClimateVal(sc.a2?.[12], 1)} / ${fmtClimateVal(sc.a5?.[12], 1)} / ${fmtClimateVal(sc.a6?.[12], 1)}</strong></td><td>°C</td></tr>
        <tr><td>Độ ẩm tương đối năm</td><td>Bảng A.10 / A.12</td><td>Trung bình / Min tuyệt đối</td><td><strong>${fmtClimateVal(sc.a10?.[12], 0)} / ${fmtClimateVal(sc.a12?.[12], 0)}</strong></td><td>%</td></tr>
        <tr><td>Lượng mưa &amp; Nắng năm</td><td>Bảng A.25 / A.26 / A.22</td><td>Tổng mưa / Ngày lớn nhất / Giờ nắng</td><td><strong>${fmtClimateVal(sc.a25?.[12], 1)} mm / ${fmtClimateVal(sc.a26?.[12], 1)} mm / ${fmtClimateVal(sc.a22?.[12], 0)} h</strong></td><td>mm / h</td></tr>
      `
    : '';
  $('print-sheet').innerHTML = `
    <h1>PHIẾU TRA CỨU SỐ LIỆU ĐIỀU KIỆN TỰ NHIÊN DÙNG TRONG XÂY DỰNG</h1>
    <p><strong>Căn cứ:</strong> Sửa đổi 01:2026 QCVN 02:2022/BXD — Quy chuẩn kỹ thuật quốc gia về Số liệu điều kiện tự nhiên dùng trong xây dựng</p>
    <p><strong>Địa danh:</strong> ${c.n}, ${prov?.name || ''} &nbsp;|&nbsp; <strong>Tọa độ:</strong> ${pt.lat.toFixed(5)}°N, ${pt.lng.toFixed(5)}°E</p>
    <table>
      <thead>
        <tr><th>Hạng mục</th><th>Bảng tham chiếu</th><th>Thông số</th><th>Giá trị</th><th>Đơn vị</th></tr>
      </thead>
      <tbody>
        <tr><td>Phân vùng áp lực gió</td><td>Bảng 5.1</td><td>Vùng áp lực gió</td><td><strong>Vùng ${c.wz}</strong></td><td>—</td></tr>
        <tr><td>Áp lực gió cơ sở</td><td>Bảng 5.1</td><td>W₀ (3s, chu kỳ lặp 20 năm)</td><td><strong>${c.w0}</strong></td><td>daN/m²</td></tr>
        <tr><td>Vận tốc gió giật</td><td>Bảng 5.1</td><td>V₃s,50 (3s, chu kỳ lặp 50 năm)</td><td><strong>${c.v3}</strong></td><td>m/s</td></tr>
        <tr><td>Vận tốc gió trung bình</td><td>Bảng 5.1</td><td>V₁₀m,50 (10 phút, chu kỳ lặp 50 năm)</td><td><strong>${c.v10}</strong></td><td>m/s</td></tr>
        <tr><td>Đỉnh gia tốc nền tham chiếu</td><td>Bảng 6.1</td><td>a_gR (chu kỳ lặp 500 năm, nền A)</td><td><strong>${formatVnNum(c.agR, 2)} × g (${formatVnNum(c.agR * G_GRAVITY, 3)} m/s²)</strong></td><td>g / m/s²</td></tr>
        <tr><td>Phổ gia tốc chu kỳ ngắn</td><td>Bảng 6.2</td><td>S_S (chu kỳ lặp 2.500 năm, nền B)</td><td><strong>${formatVnNum(c.ss, 2)} × g</strong></td><td>g</td></tr>
        <tr><td>Phổ gia tốc chu kỳ dài</td><td>Bảng 6.2</td><td>S_1 (chu kỳ lặp 2.500 năm, nền B)</td><td><strong>${formatVnNum(c.s1, 2)} × g</strong></td><td>g</td></tr>
        <tr><td>Mật độ sét đánh</td><td>Bảng 4.1</td><td>N_g (trung bình năm)</td><td><strong>${formatVnNum(c.ng, 1)}</strong></td><td>lần/km²/năm</td></tr>
        ${stationRows}
      </tbody>
    </table>
  `;
}

/* ================= COMPARISON DRAWER ================= */
function updateCompareBadge() {
  const badge = $('compare-badge');
  const n = state.compareIds.length;
  badge.textContent = String(n);
  badge.hidden = n === 0;
}

function toggleCompare(communeId) {
  const idx = state.compareIds.indexOf(communeId);
  if (idx >= 0) {
    state.compareIds.splice(idx, 1);
    showToast('Đã bỏ vị trí khỏi danh sách so sánh.');
  } else {
    if (state.compareIds.length >= 8) {
      showToast('Tối đa so sánh 8 vị trí cùng lúc.');
      return;
    }
    state.compareIds.push(communeId);
    showToast('Đã lưu vị trí vào danh sách so sánh.');
  }
  persistCompare();
  updateCompareBadge();
  if (state.selectedCommune?.id === communeId) {
    renderResultPanel();
  }
}

function openCompareModal() {
  const body = $('compare-body');
  const items = state.compareIds.map((id) => state.communeMap.get(id)).filter(Boolean);

  if (!items.length) {
    body.innerHTML = `<p style="color:var(--ink-secondary);text-align:center;padding:24px 0;">Chưa có vị trí nào được lưu. Hãy chọn một xã/phường trên bản đồ và nhấn biểu tượng đánh dấu để thêm vào bảng so sánh.</p>`;
  } else {
    body.innerHTML = `
      <div style="overflow-x:auto;">
        <table class="compare-table">
          <thead>
            <tr>
              <th>Địa danh</th>
              <th>Tỉnh / TP</th>
              <th>Vùng gió</th>
              <th>W₀</th>
              <th>V₃s,50</th>
              <th>a_gR</th>
              <th>S_S / S_1</th>
              <th>Sét N_g</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map((c) => {
                const p = state.provinceMap.get(c.p);
                return `
                  <tr>
                    <td><strong>${c.n}</strong></td>
                    <td>${p?.name || ''}</td>
                    <td><span class="zone-tag wz-${c.wz}">${c.wz}</span></td>
                    <td class="mono">${c.w0}</td>
                    <td class="mono">${c.v3} m/s</td>
                    <td class="mono">${formatVnNum(c.agR, 2)}g</td>
                    <td class="mono">${formatVnNum(c.ss, 2)} / ${formatVnNum(c.s1, 2)}g</td>
                    <td class="mono">${formatVnNum(c.ng, 1)}</td>
                    <td>
                      <button class="btn-remove-compare" data-remove-id="${c.id}" type="button" title="Xóa">
                        <i data-lucide="trash-2"></i>
                      </button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
    body.querySelectorAll('.btn-remove-compare').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleCompare(btn.dataset.removeId);
        openCompareModal();
      });
    });
    createIcons({ icons, root: body });
  }
  $('modal-compare').hidden = false;
}

/* ================= NATIONAL 3,321 TABLE ================= */
function applyTableFilters() {
  const q = normalizeVi($('table-search-input').value);
  const provFilter = $('table-filter-province').value;
  const windFilter = $('table-filter-wind').value;
  const seismicFilter = $('table-filter-seismic').value;

  state.table.filtered = state.communes.filter((c) => {
    if (provFilter && String(c.p) !== provFilter) return false;
    if (windFilter && c.wz !== windFilter) return false;
    if (seismicFilter === 'low' && c.agR > 0.04) return false;
    if (seismicFilter === 'mid' && (c.agR <= 0.04 || c.agR > 0.10)) return false;
    if (seismicFilter === 'high' && c.agR <= 0.10) return false;
    if (q) {
      const p = state.provinceMap.get(c.p);
      if (!c.s.includes(q) && !(p?.search || '').includes(q)) return false;
    }
    return true;
  });

  state.table.page = 1;
  renderTablePage();
}

function renderTablePage() {
  const { filtered, page, pageSize } = state.table;
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  $('table-count-label').textContent = `Hiển thị ${total.toLocaleString('vi-VN')} đơn vị`;
  $('page-info').textContent = `Trang ${page} / ${totalPages} (${total.toLocaleString('vi-VN')} xã/phường/đặc khu)`;
  $('btn-page-prev').disabled = page <= 1;
  $('btn-page-next').disabled = page >= totalPages;

  $('table-body').innerHTML = slice
    .map((c) => {
      const p = state.provinceMap.get(c.p);
      return `
        <tr>
          <td>${p?.name || ''}</td>
          <td><strong>${c.n}</strong></td>
          <td class="num">${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}</td>
          <td class="center"><span class="zone-tag wz-${c.wz}">${c.wz}</span></td>
          <td class="num">${c.w0}</td>
          <td class="num">${c.v3}</td>
          <td class="num">${c.v10}</td>
          <td class="num">${formatVnNum(c.agR, 2)}</td>
          <td class="num">${formatVnNum(c.ss, 2)}</td>
          <td class="num">${formatVnNum(c.s1, 2)}</td>
          <td class="num">${formatVnNum(c.ng, 1)}</td>
          <td class="center">
            <button class="btn-table-map" data-jump-id="${c.id}" type="button">Xem bản đồ</button>
          </td>
        </tr>
      `;
    })
    .join('');

  $('table-body').querySelectorAll('.btn-table-map').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = state.communeMap.get(btn.dataset.jumpId);
      if (target) {
        switchView('map');
        selectCommuneDirectly(target);
      }
    });
  });
}

function downloadCsv(rows, filename) {
  const headers = ['Tinh_TP', 'Xa_Phuong_DacKhu', 'Vi_do', 'Kinh_do', 'Vung_gio', 'W0_daN_m2', 'V3s50_m_s', 'V10m50_m_s', 'agR_g', 'Ss_g', 'S1_g', 'Mat_do_set_Ng'];
  const lines = [headers.join(',')];
  for (const c of rows) {
    const p = state.provinceMap.get(c.p);
    const vals = [
      `"${(p?.name || '').replace(/"/g, '""')}"`,
      `"${c.n.replace(/"/g, '""')}"`,
      c.lat,
      c.lng,
      c.wz,
      c.w0,
      c.v3,
      c.v10,
      c.agR,
      c.ss,
      c.s1,
      c.ng,
    ];
    lines.push(vals.join(','));
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ================= ATLAS VIEW ================= */
function renderAtlas() {
  $('atlas-grid').innerHTML = ATLAS_MAPS.map(
    (m, i) => `
      <button class="atlas-card" data-atlas-idx="${i}" type="button">
        <div class="atlas-thumb">
          <img src="${resolveAtlasAsset(m.file)}" alt="${m.fig} - ${m.title}" loading="lazy" />
        </div>
        <div class="atlas-meta">
          <span class="atlas-fig">${m.fig}</span>
          <h3>${m.title}</h3>
        </div>
      </button>
    `
  ).join('');

  $('atlas-grid').querySelectorAll('.atlas-card').forEach((card) => {
    card.addEventListener('click', () => {
      const m = ATLAS_MAPS[Number(card.dataset.atlasIdx)];
      $('lightbox-title').textContent = `${m.fig} — ${m.title}`;
      $('lightbox-img').src = resolveAtlasAsset(m.file);
      $('lightbox-img').alt = m.title;
      $('modal-lightbox').hidden = false;
    });
  });
}

/* ================= VIEW SWITCHING & AUTOCOMPLETE ================= */
function switchView(viewName) {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === `view-${viewName}`);
  });
  if (viewName === 'map' && map) {
    setTimeout(() => map.invalidateSize(), 60);
  }
}

function updateCommuneSuggestions() {
  const input = $('input-commune-search');
  const listEl = $('commune-suggestions');
  const q = normalizeVi(input.value);
  const provFilter = $('select-province').value;

  $('btn-clear-search').hidden = !input.value.trim();

  let matches = state.communes.filter((c) => {
    if (provFilter && String(c.p) !== provFilter) return false;
    if (!q) return true;
    const p = state.provinceMap.get(c.p);
    return c.s.includes(q) || (p?.search || '').includes(q);
  });

  matches = matches.slice(0, 40);
  if (!matches.length) {
    listEl.innerHTML = `<li class="suggestion-item"><span class="sug-prov">Không tìm thấy đơn vị phù hợp</span></li>`;
  } else {
    listEl.innerHTML = matches
      .map((c) => {
        const p = state.provinceMap.get(c.p);
        return `
          <li class="suggestion-item" role="option" data-cid="${c.id}">
            <div>
              <div class="sug-name">${c.n}</div>
              <div class="sug-prov">${p?.name || ''}</div>
            </div>
            <span class="sug-badge">Gió ${c.wz} • ${formatVnNum(c.agR, 2)}g</span>
          </li>
        `;
      })
      .join('');

    listEl.querySelectorAll('.suggestion-item[data-cid]').forEach((li) => {
      li.addEventListener('click', () => {
        const target = state.communeMap.get(li.dataset.cid);
        if (target) {
          input.value = target.n;
          listEl.hidden = true;
          selectCommuneDirectly(target);
        }
      });
    });
  }
  listEl.hidden = false;
}

/* ================= EVENT BINDINGS ================= */
function bindEvents() {
  // Navigation Tabs
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Lookup Mode Switch
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      document.querySelectorAll('.mode-btn').forEach((b) => {
        const active = b.dataset.mode === mode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      $('panel-mode-coord').classList.toggle('active', mode === 'coord');
      $('panel-mode-admin').classList.toggle('active', mode === 'admin');
    });
  });

  // Coordinate / Google Maps URL Lookup
  const runCoordLookup = async () => {
    const raw = $('input-coord').value;
    const parsed = parseCoordOrGoogleMapsUrl(raw);
    if (!parsed) {
      showToast('Định dạng tọa độ hoặc link Google Maps chưa hợp lệ (VD: 21.0285, 105.8542)');
      return;
    }
    await selectByCoordinate(parsed.lat, parsed.lng, true);
    showToast(`Đã tra cứu theo ${parsed.source}`);
  };

  $('btn-lookup-coord').addEventListener('click', runCoordLookup);
  $('input-coord').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runCoordLookup();
  });

  // GPS Lookup
  $('btn-use-gps').addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    showToast('Đang lấy tọa độ GPS hiện tại...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        selectByCoordinate(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => {
        showToast('Không thể truy cập GPS (vui lòng cấp quyền vị trí hoặc chọn trực tiếp trên bản đồ).');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  });

  // Quick Presets
  document.querySelectorAll('.preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const lat = parseFloat(chip.dataset.lat);
      const lng = parseFloat(chip.dataset.lng);
      selectByCoordinate(lat, lng, true);
    });
  });

  // Province Dropdown & Commune Search
  $('select-province').addEventListener('change', async () => {
    const pid = Number($('select-province').value);
    if (pid) {
      const p = state.provinceMap.get(pid);
      if (p?.bbox) {
        map.fitBounds(
          [
            [p.bbox[1], p.bbox[0]],
            [p.bbox[3], p.bbox[2]],
          ],
          { padding: [32, 32] }
        );
      }
      if (state.choropleth !== 'none') {
        await renderProvinceChoropleth(pid);
      }
    }
    if ($('panel-mode-admin').classList.contains('active')) {
      updateCommuneSuggestions();
    }
  });

  $('input-commune-search').addEventListener('focus', updateCommuneSuggestions);
  $('input-commune-search').addEventListener('input', updateCommuneSuggestions);
  $('btn-clear-search').addEventListener('click', () => {
    $('input-commune-search').value = '';
    $('btn-clear-search').hidden = true;
    updateCommuneSuggestions();
    $('input-commune-search').focus();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.field-group')) {
      $('commune-suggestions').hidden = true;
    }
  });

  // Result Actions
  $('btn-toggle-compare').addEventListener('click', () => {
    if (state.selectedCommune) toggleCompare(state.selectedCommune.id);
  });

  $('btn-copy-summary').addEventListener('click', async () => {
    if (!state.selectedCommune || !state.selectedPoint) return;
    const text = buildSummaryText(state.selectedCommune, state.selectedPoint);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Đã sao chép bảng số liệu QCVN 02 vào bộ nhớ tạm!');
    } catch {
      showToast('Đã tạo bản tóm tắt (trình duyệt hạn chế clipboard).');
    }
  });

  $('btn-print-report').addEventListener('click', () => {
    renderPrintSheet();
    window.print();
  });

  $('btn-zoom-commune').addEventListener('click', () => {
    if (state.selectedCommune && state.selectedPoint) {
      placePinAndBoundary(state.selectedPoint.lat, state.selectedPoint.lng, state.selectedCommune, true);
    }
  });

  // Map Basemap Switcher
  document.querySelectorAll('.seg-btn[data-basemap]').forEach((btn) => {
    btn.addEventListener('click', () => setBasemap(btn.dataset.basemap));
  });

  // Choropleth Selector
  $('select-choropleth').addEventListener('change', async (e) => {
    state.choropleth = e.target.value;
    const pid = state.selectedCommune?.p || Number($('select-province').value) || 12; // default Ha Noi if none
    await renderProvinceChoropleth(pid);
  });

  // Map Zoom / Reset Controls
  $('btn-map-zoom-in').addEventListener('click', () => map.zoomIn());
  $('btn-map-zoom-out').addEventListener('click', () => map.zoomOut());
  $('btn-map-reset-vn').addEventListener('click', () => map.setView([16.05, 107.2], 6));

  // Table Filters & Pagination
  $('table-search-input').addEventListener('input', applyTableFilters);
  $('table-filter-province').addEventListener('change', applyTableFilters);
  $('table-filter-wind').addEventListener('change', applyTableFilters);
  $('table-filter-seismic').addEventListener('change', applyTableFilters);
  $('btn-table-reset').addEventListener('click', () => {
    $('table-search-input').value = '';
    $('table-filter-province').value = '';
    $('table-filter-wind').value = '';
    $('table-filter-seismic').value = '';
    applyTableFilters();
  });
  $('btn-page-prev').addEventListener('click', () => {
    if (state.table.page > 1) {
      state.table.page--;
      renderTablePage();
    }
  });
  $('btn-page-next').addEventListener('click', () => {
    const totalPages = Math.ceil(state.table.filtered.length / state.table.pageSize);
    if (state.table.page < totalPages) {
      state.table.page++;
      renderTablePage();
    }
  });
  $('btn-export-csv').addEventListener('click', () => {
    downloadCsv(state.table.filtered, 'qcvn02-2026-so-lieu-dieu-kien-tu-nhien.csv');
    showToast(`Đã xuất ${state.table.filtered.length} dòng dữ liệu ra file CSV.`);
  });

  // Compare Modal
  $('btn-compare-drawer').addEventListener('click', openCompareModal);
  $('btn-close-compare').addEventListener('click', () => ($('modal-compare').hidden = true));
  $('btn-clear-compare').addEventListener('click', () => {
    state.compareIds = [];
    persistCompare();
    updateCompareBadge();
    if (state.selectedCommune) renderResultPanel();
    openCompareModal();
    showToast('Đã xóa danh sách so sánh.');
  });
  $('btn-export-compare-csv').addEventListener('click', () => {
    const items = state.compareIds.map((id) => state.communeMap.get(id)).filter(Boolean);
    if (!items.length) {
      showToast('Chưa có vị trí nào để xuất CSV.');
      return;
    }
    downloadCsv(items, 'qcvn02-2026-so-sanh-vi-tri.csv');
    showToast('Đã xuất bảng so sánh ra file CSV.');
  });

  // Settings Modal
  $('btn-settings').addEventListener('click', () => {
    $('input-gmaps-key').value = state.settings.googleApiKey || '';
    $('select-coord-format').value = state.settings.coordFormat || 'dd';
    $('chk-reverse-geocode').checked = !!state.settings.autoReverseGeocode;
    $('modal-settings').hidden = false;
  });
  $('btn-close-settings').addEventListener('click', () => ($('modal-settings').hidden = true));
  $('btn-save-settings').addEventListener('click', () => {
    state.settings.googleApiKey = $('input-gmaps-key').value.trim();
    state.settings.coordFormat = $('select-coord-format').value;
    state.settings.autoReverseGeocode = $('chk-reverse-geocode').checked;
    persistSettings();
    $('modal-settings').hidden = true;
    if (state.selectedCommune) renderResultPanel();
    showToast('Đã lưu cài đặt Google Maps.');
  });

  // Lightbox Modal
  $('btn-close-lightbox').addEventListener('click', () => ($('modal-lightbox').hidden = true));

  // PHẦN 2: Toggle 155 meteorological stations overlay on Google Maps
  $('btn-toggle-stations').addEventListener('click', () => {
    state.showStationsOnMap = !state.showStationsOnMap;
    const btn = $('btn-toggle-stations');
    btn.classList.toggle('active', state.showStationsOnMap);
    btn.setAttribute('aria-pressed', String(state.showStationsOnMap));
    renderStationsOverlay();
    showToast(
      state.showStationsOnMap
        ? 'Đã bật mạng lưới 155 trạm khí tượng (Bảng A.1) trên bản đồ.'
        : 'Đã ẩn lớp trạm khí tượng.'
    );
  });

  // Jump from nearest station card -> Climate Workbench (Phụ lục A)
  $('btn-open-station-detail').addEventListener('click', () => {
    const active = state.nearestStations[state.activeNearestStationIdx];
    if (active?.station) {
      openStationInClimateView(active.station.id);
    }
  });

  // View 4: Climate Station Workbench controls
  $('climate-filter-province').addEventListener('change', () => {
    populateClimateStationSelect($('climate-filter-province').value);
    const firstVal = $('climate-select-station').value;
    if (firstVal) {
      state.climateView.stationId = firstVal;
      renderClimateWorkbench();
    }
  });

  $('climate-select-station').addEventListener('change', (e) => {
    state.climateView.stationId = e.target.value;
    renderClimateWorkbench();
  });

  $('select-windrose-month').addEventListener('change', (e) => {
    state.climateView.windRoseMonth = Number(e.target.value);
    renderClimateWorkbench();
  });

  $('climate-subtabs').querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.climateView.group = btn.dataset.group;
      $('climate-subtabs').querySelectorAll('.subtab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.group === state.climateView.group);
      });
      const st = state.stationMap.get(state.climateView.stationId);
      if (st) {
        $('climate-tables-container').innerHTML = renderStationMonthlyTable(st, state.climateView.group);
      }
    });
  });

  $('btn-climate-to-map').addEventListener('click', async () => {
    const st = state.stationMap.get(state.climateView.stationId);
    if (!st) return;
    if (!state.showStationsOnMap) {
      state.showStationsOnMap = true;
      $('btn-toggle-stations').classList.add('active');
      $('btn-toggle-stations').setAttribute('aria-pressed', 'true');
    }
    switchView('map');
    await selectByCoordinate(st.lat, st.lng, true);
    showToast(`Đã định vị Trạm khí tượng ${st.n} trên bản đồ.`);
  });

  $('btn-export-station-csv').addEventListener('click', () => {
    const st = state.stationMap.get(state.climateView.stationId);
    if (!st) return;
    const csv = buildStationCsv(st);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qcvn02-2026-tram-${st.s.replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất toàn bộ bảng khí hậu Trạm ${st.n} ra file CSV.`);
  });

  // View 5: Appendix B controls
  $('appb-subtabs').querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appBView.subTab = btn.dataset.appb;
      $('appb-subtabs').querySelectorAll('.subtab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.appb === state.appBView.subTab);
      });
      renderAppendixBView();
    });
  });
  $('appb-search').addEventListener('input', renderAppendixBView);
  $('appb-province').addEventListener('change', renderAppendixBView);

  // Backdrop click / Escape to close modals
  ['modal-compare', 'modal-settings', 'modal-lightbox'].forEach((mid) => {
    $(mid).addEventListener('click', (e) => {
      if (e.target.id === mid) $(mid).hidden = true;
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('modal-compare').hidden = true;
      $('modal-settings').hidden = true;
      $('modal-lightbox').hidden = true;
    }
  });
}

/* ================= PHẦN 2: CLIMATE WORKBENCH & APPENDIX B ================= */
function populateClimateStationSelect(provFilter = '') {
  const select = $('climate-select-station');
  const filtered = state.stations.filter((s) => !provFilter || String(s.p) === String(provFilter));
  select.innerHTML = filtered
    .map(
      (s) =>
        `<option value="${s.id}">Trạm ${s.n} — ${s.prov}${s.hasWR ? ' ★ Hoa gió' : ''}</option>`
    )
    .join('');
  if (state.climateView.stationId && filtered.some((s) => s.id === state.climateView.stationId)) {
    select.value = state.climateView.stationId;
  } else if (filtered.length) {
    state.climateView.stationId = filtered[0].id;
    select.value = filtered[0].id;
  }
}

function openStationInClimateView(stationId) {
  state.climateView.stationId = stationId;
  $('climate-filter-province').value = '';
  populateClimateStationSelect('');
  $('climate-select-station').value = stationId;
  renderClimateWorkbench();
  switchView('climate');
}

function renderClimateWorkbench() {
  const st = state.stationMap.get(state.climateView.stationId) || state.stations[0];
  if (!st) return;
  state.climateView.stationId = st.id;
  const sc = st.c || {};

  $('cl-st-title').textContent = `Trạm khí tượng ${st.n}`;
  $('cl-st-subtitle').textContent = `${st.comm} • ${st.prov} (Mã ${st.id})`;
  $('cl-st-coords').textContent = `${st.lat.toFixed(2)}°N, ${st.lng.toFixed(2)}°E`;
  $('cl-st-elev').textContent = st.elev != null ? `${formatVnNum(st.elev, 1)} m` : '—';
  $('cl-st-tmean').textContent = sc.a2?.[12] != null ? `${formatVnNum(sc.a2[12], 1)} °C` : '—';
  $('cl-st-rain').textContent = sc.a25?.[12] != null ? `${formatVnNum(sc.a25[12], 1)} mm` : '—';

  $('climate-chart-box').innerHTML = renderClimateChartSVG(st);
  const wrData = state.windRoses?.[st.id] || null;
  $('climate-windrose-box').innerHTML = renderWindRoseSection(wrData, state.climateView.windRoseMonth);
  $('climate-tables-container').innerHTML = renderStationMonthlyTable(st, state.climateView.group);
}

function renderAppendixBView() {
  const filtersEl = $('appb-filters');
  const sub = state.appBView.subTab;
  filtersEl.style.display = sub === 'b1' ? 'none' : 'flex';
  const query = $('appb-search').value;
  const prov = $('appb-province').value;
  $('appb-content').innerHTML = renderAppendixBContent(state.appendixB, sub, query, prov);
}

/* ================= BOOTSTRAP ================= */
async function init() {
  loadSavedState();
  createIcons({ icons });

  const embedded = window.__QCVN02_EMBEDDED__;
  if (embedded?.provinces && embedded?.communes) {
    const [provs, comms] = await Promise.all([
      decodeEmbeddedJson(embedded.provinces),
      decodeEmbeddedJson(embedded.communes),
    ]);
    state.provinces = provs;
    state.communes = comms;
    if (embedded.stations) state.stations = await decodeEmbeddedJson(embedded.stations);
    if (embedded.windRoses) state.windRoses = await decodeEmbeddedJson(embedded.windRoses);
    if (embedded.appendixB) state.appendixB = await decodeEmbeddedJson(embedded.appendixB);
  } else {
    const [provsRes, commsRes, stRes, wrRes, abRes] = await Promise.all([
      fetch('./data/provinces.json'),
      fetch('./data/communes.json'),
      fetch('./data/stations.json'),
      fetch('./data/wind_roses.json'),
      fetch('./data/appendix_b.json'),
    ]);
    state.provinces = await provsRes.json();
    state.communes = await commsRes.json();
    if (stRes.ok) state.stations = await stRes.json();
    if (wrRes.ok) state.windRoses = await wrRes.json();
    if (abRes.ok) state.appendixB = await abRes.json();
  }

  for (const p of state.provinces) state.provinceMap.set(p.id, p);
  for (const c of state.communes) state.communeMap.set(c.id, c);
  for (const s of state.stations) state.stationMap.set(s.id, s);

  // Populate province dropdowns
  const provOptions = state.provinces
    .map((p) => `<option value="${p.id}">${p.id}. ${p.name} (${p.count})</option>`)
    .join('');
  $('select-province').insertAdjacentHTML('beforeend', provOptions);
  $('table-filter-province').insertAdjacentHTML('beforeend', provOptions);

  const stProvCounts = new Map();
  for (const s of state.stations) stProvCounts.set(s.p, (stProvCounts.get(s.p) || 0) + 1);
  const stProvOptions = state.provinces
    .map((p) => `<option value="${p.id}">${p.id}. ${p.name} (${stProvCounts.get(p.id) || 0} trạm)</option>`)
    .join('');
  $('climate-filter-province').insertAdjacentHTML('beforeend', stProvOptions);

  const appBProvOptions = state.provinces
    .map((p) => `<option value="${p.name.replace(/^(Tỉnh|Thành phố)\s+/i, '')}">${p.name}</option>`)
    .join('');
  $('appb-province').insertAdjacentHTML('beforeend', appBProvOptions);

  initMap();
  bindEvents();
  renderAtlas();
  applyTableFilters();
  updateCompareBadge();

  // Default Climate Workbench to Hanoi (Trạm Láng) if available, else first station
  const langSt = state.stations.find((s) => s.s === 'lang') || state.stations[0];
  if (langSt) state.climateView.stationId = langSt.id;
  populateClimateStationSelect('');
  renderClimateWorkbench();
  renderAppendixBView();

  // Default initial coordinate lookup: Hanoi center (Phuong Hoan Kiem)
  await selectByCoordinate(21.02851, 105.85417, true);
}

init().catch((err) => {
  console.error(err);
  showToast('Lỗi tải dữ liệu QCVN 02. Vui lòng thử tải lại trang.');
});

