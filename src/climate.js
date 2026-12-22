import { formatVnNum, normalizeVi } from './geo.js';

export const CLIMATE_TABLE_GROUPS = {
  temp: {
    label: 'Nhiệt độ (A.2–A.7)',
    tables: [
      { key: 'a2', code: 'Bảng A.2', title: 'Nhiệt độ không khí trung bình tháng và năm', unit: '°C', dec: 1 },
      { key: 'a3', code: 'Bảng A.3', title: 'Nhiệt độ không khí cao nhất trung bình', unit: '°C', dec: 1 },
      { key: 'a4', code: 'Bảng A.4', title: 'Nhiệt độ không khí thấp nhất trung bình', unit: '°C', dec: 1 },
      { key: 'a5', code: 'Bảng A.5', title: 'Nhiệt độ không khí cao nhất tuyệt đối', unit: '°C', dec: 1 },
      { key: 'a6', code: 'Bảng A.6', title: 'Nhiệt độ không khí thấp nhất tuyệt đối', unit: '°C', dec: 1 },
      { key: 'a7', code: 'Bảng A.7', title: 'Biên độ ngày của nhiệt độ không khí trung bình', unit: '°C', dec: 1 },
    ],
  },
  humidity: {
    label: 'Độ ẩm (A.9–A.12)',
    tables: [
      { key: 'a9', code: 'Bảng A.9', title: 'Độ ẩm tuyệt đối trung bình tháng và năm', unit: 'g/m³', dec: 1 },
      { key: 'a10', code: 'Bảng A.10', title: 'Độ ẩm tương đối trung bình tháng và năm', unit: '%', dec: 0 },
      { key: 'a11', code: 'Bảng A.11', title: 'Độ ẩm tương đối thấp nhất trung bình', unit: '%', dec: 0 },
      { key: 'a12', code: 'Bảng A.12', title: 'Độ ẩm tương đối thấp nhất tuyệt đối', unit: '%', dec: 0 },
    ],
  },
  wind: {
    label: 'Gió & Hoa gió (A.15–A.16)',
    tables: [
      { key: 'a15', code: 'Bảng A.15', title: 'Vận tốc gió trung bình tháng và năm', unit: 'm/s', dec: 1 },
    ],
  },
  solar: {
    label: 'Nắng & Bức xạ (A.18–A.22)',
    tables: [
      { key: 'a22', code: 'Bảng A.22', title: 'Tổng số giờ nắng trung bình tháng và năm', unit: 'giờ', dec: 1 },
      { key: 'a18', code: 'Bảng A.18', title: 'Tổng xạ trên mặt phẳng (trạm bức xạ)', unit: 'W/m²/ngày', dec: 0 },
      { key: 'a19', code: 'Bảng A.19', title: 'Tán xạ trên mặt bằng (trạm bức xạ)', unit: 'W/m²/ngày', dec: 0 },
    ],
  },
  rain: {
    label: 'Mưa & Hiện tượng (A.25–A.35)',
    tables: [
      { key: 'a25', code: 'Bảng A.25', title: 'Lượng mưa trung bình tháng và năm', unit: 'mm', dec: 1 },
      { key: 'a26', code: 'Bảng A.26', title: 'Lượng mưa ngày lớn nhất', unit: 'mm', dec: 1 },
      { key: 'a28', code: 'Bảng A.28', title: 'Số ngày mưa trung bình tháng và năm', unit: 'ngày', dec: 1 },
      { key: 'a31', code: 'Bảng A.31', title: 'Số ngày mưa phùn trung bình', unit: 'ngày', dec: 1 },
      { key: 'a32', code: 'Bảng A.32', title: 'Số ngày sương mù trung bình', unit: 'ngày', dec: 1 },
      { key: 'a33', code: 'Bảng A.33', title: 'Số ngày có dông trung bình', unit: 'ngày', dec: 1 },
      { key: 'a34', code: 'Bảng A.34', title: 'Lượng mây tổng quan trung bình', unit: 'phần mười', dec: 1 },
      { key: 'a35', code: 'Bảng A.35', title: 'Lượng mây dưới trung bình', unit: 'phần mười', dec: 1 },
    ],
  },
};

const WIND_DIRS = [
  { key: 'N', label: 'Bắc (N)', angle: -90 },
  { key: 'NE', label: 'Đông Bắc (NE)', angle: -45 },
  { key: 'E', label: 'Đông (E)', angle: 0 },
  { key: 'SE', label: 'Đông Nam (SE)', angle: 45 },
  { key: 'S', label: 'Nam (S)', angle: 90 },
  { key: 'SW', label: 'Tây Nam (SW)', angle: 135 },
  { key: 'W', label: 'Tây (W)', angle: 180 },
  { key: 'NW', label: 'Tây Bắc (NW)', angle: -135 },
];

export function fmtClimateVal(v, dec = 1) {
  if (v == null || Number.isNaN(v)) return '—';
  return dec === 0 ? String(Math.round(v)) : formatVnNum(v, dec);
}

/**
 * Dual-axis SVG chart: Monthly Rainfall bars (A.25) + Monthly Mean/Max/Min Temp lines (A.2, A.3, A.4)
 */
export function renderClimateChartSVG(station) {
  const c = station.c || {};
  const rain = c.a25 ? c.a25.slice(0, 12) : null;
  const tMean = c.a2 ? c.a2.slice(0, 12) : null;
  const tMax = c.a3 ? c.a3.slice(0, 12) : null;
  const tMin = c.a4 ? c.a4.slice(0, 12) : null;

  if (!rain && !tMean) {
    return `<div class="climate-empty-chart">Trạm này không có số liệu nhiệt độ / lượng mưa tháng.</div>`;
  }

  const W = 680;
  const H = 250;
  const padL = 44;
  const padR = 48;
  const padT = 22;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const stepX = plotW / 12;

  const rainVals = (rain || []).filter((v) => v != null);
  const maxRain = Math.max(100, Math.ceil((Math.max(...rainVals, 100) * 1.15) / 50) * 50);

  const tempVals = [...(tMean || []), ...(tMax || []), ...(tMin || [])].filter((v) => v != null);
  const minT = Math.max(0, Math.floor((Math.min(...tempVals, 10) - 2) / 5) * 5);
  const maxT = Math.max(minT + 15, Math.ceil((Math.max(...tempVals, 35) + 2) / 5) * 5);

  const yRain = (v) => padT + plotH - (v / maxRain) * plotH;
  const yTemp = (v) => padT + plotH - ((v - minT) / (maxT - minT)) * plotH;
  const xMid = (i) => padL + stepX * (i + 0.5);

  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const y = padT + plotH * (1 - frac);
    const tLabel = (minT + (maxT - minT) * frac).toFixed(0);
    const rLabel = Math.round(maxRain * frac);
    gridLines.push(`
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="${i === 0 ? '' : '3 3'}" />
      <text x="${padL - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#b45309">${tLabel}°</text>
      <text x="${W - padR + 7}" y="${(y + 4).toFixed(1)}" text-anchor="start" font-size="10.5" fill="#1d72b8">${rLabel}</text>
    `);
  }

  const bars = (rain || [])
    .map((v, i) => {
      if (v == null) return '';
      const bw = stepX * 0.54;
      const bx = xMid(i) - bw / 2;
      const by = yRain(v);
      const bh = Math.max(1, padT + plotH - by);
      return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="rgba(29, 114, 184, 0.28)" stroke="#1d72b8" stroke-width="1"><title>Tháng ${i + 1}: ${formatVnNum(v, 1)} mm</title></rect>`;
    })
    .join('');

  const buildPath = (arr) => {
    if (!arr) return '';
    let d = '';
    arr.forEach((v, i) => {
      if (v == null) return;
      d += `${d ? 'L' : 'M'}${xMid(i).toFixed(1)},${yTemp(v).toFixed(1)} `;
    });
    return d;
  };

  const dots = (tMean || [])
    .map((v, i) =>
      v == null
        ? ''
        : `<circle cx="${xMid(i).toFixed(1)}" cy="${yTemp(v).toFixed(1)}" r="3.4" fill="#c2410c" stroke="#fff" stroke-width="1.4"><title>Tháng ${i + 1}: ${formatVnNum(v, 1)} °C</title></circle>`
    )
    .join('');

  const xLabels = Array.from({ length: 12 }, (_, i) => `<text x="${xMid(i).toFixed(1)}" y="${H - 11}" text-anchor="middle" font-size="11" fill="#475569" font-weight="600">T${i + 1}</text>`).join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="climate-svg" role="img" aria-label="Biểu đồ nhiệt độ và lượng mưa theo tháng">
      ${gridLines.join('')}
      ${bars}
      ${tMax ? `<path d="${buildPath(tMax)}" fill="none" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.75" />` : ''}
      ${tMin ? `<path d="${buildPath(tMin)}" fill="none" stroke="#0d9488" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.75" />` : ''}
      ${tMean ? `<path d="${buildPath(tMean)}" fill="none" stroke="#c2410c" stroke-width="2.4" />` : ''}
      ${dots}
      ${xLabels}
      <text x="${padL - 7}" y="12" text-anchor="end" font-size="10" font-weight="700" fill="#c2410c">°C</text>
      <text x="${W - padR + 7}" y="12" text-anchor="start" font-size="10" font-weight="700" fill="#1d72b8">mm</text>
    </svg>
  `;
}

/**
 * Interactive 8-Direction Wind Rose SVG from Bảng A.16
 * monthIdx: -1 = Annual average, 0..11 = Jan..Dec
 */
export function renderWindRoseSection(wrData, monthIdx = -1) {
  if (!wrData) {
    return `<div class="wind-rose-empty">Trạm này không có bảng hoa gió 8 hướng (Bảng A.16 chỉ thống kê cho 44 trạm đại diện toàn quốc).</div>`;
  }

  const avg = (arr) => {
    if (!arr) return null;
    const valid = arr.filter((v) => v != null);
    return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
  };

  const calmVal = monthIdx === -1 ? avg(wrData.calm) : wrData.calm?.[monthIdx];
  const dirRows = WIND_DIRS.map((d) => {
    const obj = wrData.dirs?.[d.key];
    const p = monthIdx === -1 ? avg(obj?.p) : obj?.p?.[monthIdx];
    const v = monthIdx === -1 ? avg(obj?.v) : obj?.v?.[monthIdx];
    return { ...d, p: p ?? 0, v: v ?? 0 };
  });

  const maxP = Math.max(15, Math.ceil(Math.max(...dirRows.map((r) => r.p), 10) / 5) * 5);
  const cx = 135;
  const cy = 135;
  const maxR = 96;

  const rings = [0.25, 0.5, 0.75, 1].map((frac) => {
    const r = maxR * frac;
    const val = Math.round(maxP * frac);
    return `
      <circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="#cbd5e1" stroke-dasharray="${frac === 1 ? '' : '3 3'}" />
      <text x="${cx + 3}" y="${(cy - r + 10).toFixed(1)}" font-size="9.5" fill="#64748b">${val}%</text>
    `;
  });

  const spokes = dirRows.map((d) => {
    const rad = (d.angle * Math.PI) / 180;
    const x2 = cx + Math.cos(rad) * maxR;
    const y2 = cy + Math.sin(rad) * maxR;
    const lx = cx + Math.cos(rad) * (maxR + 18);
    const ly = cy + Math.sin(rad) * (maxR + 18) + 4;
    return `
      <line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#e2e8f0" />
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#334155">${d.key}</text>
    `;
  });

  const polyPts = dirRows
    .map((d) => {
      const rad = (d.angle * Math.PI) / 180;
      const r = (d.p / maxP) * maxR;
      return `${(cx + Math.cos(rad) * r).toFixed(1)},${(cy + Math.sin(rad) * r).toFixed(1)}`;
    })
    .join(' ');

  const ptDots = dirRows
    .map((d) => {
      const rad = (d.angle * Math.PI) / 180;
      const r = (d.p / maxP) * maxR;
      return `<circle cx="${(cx + Math.cos(rad) * r).toFixed(1)}" cy="${(cy + Math.sin(rad) * r).toFixed(1)}" r="3.5" fill="#0f4c81" stroke="#fff" stroke-width="1.3"><title>${d.label}: P=${formatVnNum(d.p, 1)}%, V=${formatVnNum(d.v, 1)} m/s</title></circle>`;
    })
    .join('');

  return `
    <div class="wind-rose-wrap">
      <div class="wind-rose-svg-box">
        <svg viewBox="0 0 270 270" class="wind-rose-svg" role="img" aria-label="Hoa gió 8 hướng Bảng A.16">
          ${rings.join('')}
          ${spokes.join('')}
          <polygon points="${polyPts}" fill="rgba(15, 76, 129, 0.24)" stroke="#0f4c81" stroke-width="2.2" />
          ${ptDots}
          <circle cx="${cx}" cy="${cy}" r="18" fill="#fff" stroke="#0f4c81" stroke-width="1.5" />
          <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="8.5" fill="#64748b">Lặng</text>
          <text x="${cx}" y="${cy + 9}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f4c81">${calmVal != null ? formatVnNum(calmVal, 1) + '%' : '—'}</text>
        </svg>
      </div>
      <div class="wind-rose-table-box">
        <table class="mini-climate-table">
          <thead>
            <tr>
              <th>Hướng gió</th>
              <th class="num">Tần suất P (%)</th>
              <th class="num">Vận tốc V (m/s)</th>
            </tr>
          </thead>
          <tbody>
            <tr class="calm-row">
              <td><strong>Lặng gió (P<sub>L</sub>)</strong></td>
              <td class="num"><strong>${calmVal != null ? formatVnNum(calmVal, 1) : '—'}</strong></td>
              <td class="num">—</td>
            </tr>
            ${dirRows
              .map(
                (d) => `
              <tr>
                <td>${d.label}</td>
                <td class="num">${formatVnNum(d.p, 1)}</td>
                <td class="num">${formatVnNum(d.v, 1)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderStationMonthlyTable(station, groupKey) {
  const group = CLIMATE_TABLE_GROUPS[groupKey];
  if (!group) return '';
  const c = station.c || {};

  const rowsHtml = group.tables
    .map((t) => {
      const vals = c[t.key];
      if (!vals) {
        return `
          <tr class="row-muted">
            <td><strong>${t.code}</strong></td>
            <td>${t.title} <span class="unit-tag">(${t.unit})</span></td>
            <td colspan="13" class="center muted-cell">Trạm không có số liệu bảng này</td>
          </tr>
        `;
      }
      const cells = Array.from({ length: 13 }, (_, idx) => {
        const v = vals[idx];
        const cls = idx === 12 ? 'num year-col' : 'num';
        return `<td class="${cls}">${fmtClimateVal(v, t.dec)}</td>`;
      }).join('');
      return `
        <tr>
          <td><strong>${t.code}</strong></td>
          <td>${t.title} <span class="unit-tag">(${t.unit})</span></td>
          ${cells}
        </tr>
      `;
    })
    .join('');

  let extraA27 = '';
  if (groupKey === 'rain' && c.a27) {
    const durs = [10, 30, 60, 90, 120, 240, 480, 720, 1440];
    extraA27 = `
      <div class="a27-box">
        <div class="a27-head">
          <h4>Bảng A.27 – Lượng mưa lớn nhất trung bình theo thời đoạn (mm)</h4>
          <span class="table-ref">Thời đoạn 10 phút → 24 giờ</span>
        </div>
        <div class="climate-table-scroll">
          <table class="data-table climate-monthly-table">
            <thead>
              <tr>
                <th>Đặc trưng</th>
                ${durs.map((d) => `<th class="num">${d >= 60 ? `${d / 60}h (${d}p)` : `${d}p`}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Trung bình (mm)</strong></td>
                ${(c.a27.mean || []).map((v) => `<td class="num">${fmtClimateVal(v, 1)}</td>`).join('')}
              </tr>
              <tr>
                <td><strong>Lớn nhất (mm)</strong></td>
                ${(c.a27.max || []).map((v) => `<td class="num year-col">${fmtClimateVal(v, 1)}</td>`).join('')}
              </tr>
              <tr>
                <td>Năm xuất hiện</td>
                ${(c.a27.year || []).map((v) => `<td class="num">${v ?? '—'}</td>`).join('')}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  return `
    <div class="climate-table-scroll">
      <table class="data-table climate-monthly-table">
        <thead>
          <tr>
            <th>Bảng</th>
            <th>Chỉ tiêu khí hậu</th>
            ${Array.from({ length: 12 }, (_, i) => `<th class="num">T${i + 1}</th>`).join('')}
            <th class="num year-col">Năm</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    ${extraA27}
  `;
}

export function buildStationCsv(station) {
  const c = station.c || {};
  const headers = ['Bang', 'Chi_tieu', 'Don_vi', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'Nam'];
  const lines = [
    `# Tram khi tuong: ${station.n} | ${station.comm}, ${station.prov} | Lat=${station.lat}, Lng=${station.lng}, Cao do=${station.elev ?? ''}m`,
    headers.join(','),
  ];
  for (const grp of Object.values(CLIMATE_TABLE_GROUPS)) {
    for (const t of grp.tables) {
      const vals = c[t.key];
      if (!vals) continue;
      const row = [
        `"${t.code}"`,
        `"${t.title}"`,
        `"${t.unit}"`,
        ...Array.from({ length: 13 }, (_, i) => (vals[i] == null ? '' : vals[i])),
      ];
      lines.push(row.join(','));
    }
  }
  return '\uFEFF' + lines.join('\n');
}

/* ================= APPENDIX B RENDERERS ================= */
export function renderAppendixBContent(appB, subTab, queryText, provFilter) {
  if (!appB) return '<p>Đang tải dữ liệu Phụ lục B...</p>';
  const q = normalizeVi(queryText || '');
  const pf = normalizeVi(provFilter || '');

  if (subTab === 'b1') {
    const maxVal = Math.max(...appB.b1.flatMap((r) => r.months.filter((v) => v != null)), 0.5);
    return `
      <div class="appb-intro">
        <strong>Bảng B.1</strong> – Tần suất bão và áp thấp nhiệt đới đổ bộ vào các vùng bờ biển Việt Nam giai đoạn 1961–2017 (đơn vị: cơn/năm).
      </div>
      <div class="climate-table-scroll">
        <table class="data-table climate-monthly-table">
          <thead>
            <tr>
              <th>Vùng bờ biển</th>
              ${Array.from({ length: 12 }, (_, i) => `<th class="num">T${i + 1}</th>`).join('')}
              <th class="num year-col">Tổng năm</th>
            </tr>
          </thead>
          <tbody>
            ${appB.b1
              .map((r) => {
                const sum = r.months.reduce((a, b) => a + (b || 0), 0);
                return `
                  <tr>
                    <td><strong>${r.region}</strong></td>
                    ${r.months
                      .map((v) => {
                        const alpha = v ? Math.min(0.62, (v / maxVal) * 0.58 + 0.08) : 0;
                        const bg = alpha > 0 ? `background:rgba(217,83,30,${alpha.toFixed(2)});` : '';
                        return `<td class="num" style="${bg}">${v != null ? formatVnNum(v, 2) : '—'}</td>`;
                      })
                      .join('')}
                    <td class="num year-col">${formatVnNum(sum, 2)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (subTab === 'b3') {
    const filtered = appB.b3.filter((r) => {
      if (q && !normalizeVi(`${r.region} ${r.name} ${r.date} ${r.level}`).includes(q)) return false;
      if (pf && !normalizeVi(r.region).includes(pf)) return false;
      return true;
    });
    return `
      <div class="appb-intro">
        <strong>Bảng B.3</strong> – Thống kê các cơn bão và áp thấp nhiệt đới đổ bộ vào bờ biển Việt Nam (1961–2017). Hiển thị <strong>${filtered.length}</strong> / ${appB.b3.length} cơn bão.
      </div>
      <div class="climate-table-scroll appb-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Vùng bờ biển</th>
              <th>Thời gian xuất hiện</th>
              <th>Tên cơn bão / ATNĐ</th>
              <th>Cấp bão</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .slice(0, 300)
              .map(
                (r) => `
              <tr>
                <td>${r.region}</td>
                <td class="mono">${r.date}</td>
                <td><strong>${r.name}</strong></td>
                <td><span class="storm-pill">${r.level}</span></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (subTab === 'b4') {
    const filtered = appB.b4.filter((r) => {
      if (pf && !normalizeVi(r.province).includes(pf)) return false;
      if (q && !normalizeVi(`${r.province} ${r.communes}`).includes(q)) return false;
      return true;
    });
    return `
      <div class="appb-intro">
        <strong>Bảng B.4</strong> – Phân bố các lần tố lốc trên toàn quốc (1971–2017). Hiển thị <strong>${filtered.length}</strong> / ${appB.b4.length} khu vực.
      </div>
      <div class="climate-table-scroll appb-scroll">
        <table class="data-table climate-monthly-table">
          <thead>
            <tr>
              <th>Tỉnh / TP</th>
              <th>Phường / Xã / Đặc khu</th>
              <th class="num">Số năm</th>
              ${Array.from({ length: 12 }, (_, i) => `<th class="num">T${i + 1}</th>`).join('')}
              <th class="num year-col">Tổng</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .slice(0, 200)
              .map(
                (r) => `
              <tr>
                <td><strong>${r.province}</strong></td>
                <td class="wrap-cell">${r.communes}</td>
                <td class="num">${r.years}</td>
                ${r.months.map((v) => `<td class="num">${v || '—'}</td>`).join('')}
                <td class="num year-col">${r.total}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (subTab === 'b5') {
    const filtered = appB.b5.filter((r) => {
      if (pf && !normalizeVi(r.province).includes(pf)) return false;
      if (q && !normalizeVi(`${r.province} ${r.commune} ${r.station}`).includes(q)) return false;
      return true;
    });
    return `
      <div class="appb-intro">
        <strong>Bảng B.5</strong> – Thống kê các trận lũ lịch sử từ năm 1945 đến năm 2007 theo trạm quan trắc. Hiển thị <strong>${filtered.length}</strong> / ${appB.b5.length} trạm.
      </div>
      <div class="climate-table-scroll appb-scroll">
        <table class="data-table climate-monthly-table">
          <thead>
            <tr>
              <th>Tỉnh / TP</th>
              <th>Phường / Xã / Đặc khu</th>
              <th>Trạm</th>
              <th class="num">Giai đoạn</th>
              ${Array.from({ length: 12 }, (_, i) => `<th class="num">T${i + 1}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (r) => `
              <tr>
                <td>${r.province}</td>
                <td>${r.commune}</td>
                <td><strong>${r.station}</strong></td>
                <td class="num">${r.startYear || ''}–${r.endYear || ''}</td>
                ${r.months.map((v) => `<td class="num">${v != null ? formatVnNum(v, 2) : '—'}</td>`).join('')}
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (subTab === 'b6') {
    const filtered = appB.b6.filter((r) => {
      if (pf && !normalizeVi(r.province).includes(pf)) return false;
      if (q && !normalizeVi(`${r.province} ${r.communes} ${r.river} ${r.date}`).includes(q)) return false;
      return true;
    });
    return `
      <div class="appb-intro">
        <strong>Bảng B.6</strong> – Thống kê các trận lũ quét tại Việt Nam từ năm 1958 đến năm 2017. Hiển thị <strong>${filtered.length}</strong> / ${appB.b6.length} trận lũ quét.
      </div>
      <div class="climate-table-scroll appb-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tỉnh / TP</th>
              <th>Phường / Xã / Đặc khu</th>
              <th>Sông / Suối</th>
              <th>Thời gian xảy ra</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .slice(0, 300)
              .map(
                (r) => `
              <tr>
                <td><strong>${r.province}</strong></td>
                <td class="wrap-cell">${r.communes}</td>
                <td>${r.river || '—'}</td>
                <td class="mono">${r.date}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  return '';
}
