export const G_GRAVITY = 9.81;

export function normalizeVi(str) {
  if (!str) return '';
  return str
    .normalize('NFC')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-–—.,'’"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse coordinates from decimal string, DMS string, or Google Maps URL.
 * Returns { lat, lng, source } or null.
 */
export function parseCoordOrGoogleMapsUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;

  // 1. Google Maps exact pin !3d<lat>!4d<lng>
  const mPin = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (mPin) {
    return finalizeLatLng(parseFloat(mPin[1]), parseFloat(mPin[2]), 'Google Maps Pin URL');
  }

  // 2. Google Maps @lat,lng
  const mAt = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (mAt) {
    return finalizeLatLng(parseFloat(mAt[1]), parseFloat(mAt[2]), 'Google Maps URL');
  }

  // 3. Google Maps ?q=lat,lng or query=lat,lng or ll=lat,lng
  const mQuery = text.match(/[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);
  if (mQuery) {
    return finalizeLatLng(parseFloat(mQuery[1]), parseFloat(mQuery[2]), 'Google Maps URL');
  }

  // 4. DMS format: 21°01'42.6"N 105°51'15.1"E
  const dmsRe = /(\d{1,3})\s*[°d]\s*(\d{1,2})\s*['’′m]\s*(\d{1,2}(?:\.\d+)?)\s*["”″s]?\s*([NSEW])/gi;
  const dmsMatches = [...text.matchAll(dmsRe)];
  if (dmsMatches.length >= 2) {
    let lat = null;
    let lng = null;
    for (const m of dmsMatches) {
      const deg = parseFloat(m[1]) + parseFloat(m[2]) / 60 + parseFloat(m[3]) / 3600;
      const dir = m[4].toUpperCase();
      if (dir === 'N') lat = deg;
      else if (dir === 'S') lat = -deg;
      else if (dir === 'E') lng = deg;
      else if (dir === 'W') lng = -deg;
    }
    if (lat !== null && lng !== null) {
      return finalizeLatLng(lat, lng, 'Tọa độ DMS');
    }
  }

  // 5. Plain decimal pair: "21.0285, 105.8542" or "21.0285 105.8542" or "21.0285; 105.8542"
  const mDec = text.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
  if (mDec) {
    return finalizeLatLng(parseFloat(mDec[1]), parseFloat(mDec[2]), 'Tọa độ thập phân');
  }

  return null;
}

function finalizeLatLng(a, b, source) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  let lat = a;
  let lng = b;
  // Auto-detect swapped Vietnam lng,lat (lng ~ 100..118, lat ~ 6..25)
  if (a >= 95 && a <= 125 && b >= 5 && b <= 28) {
    lat = b;
    lng = a;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng, source };
}

export function formatCoord(lat, lng, format = 'dd') {
  if (lat == null || lng == null) return '—';
  if (format === 'dms') {
    return `${toDMS(lat, 'N', 'S')} ${toDMS(lng, 'E', 'W')}`;
  }
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

function toDMS(val, pos, neg) {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = ((mFloat - m) * 60).toFixed(1);
  return `${d}°${String(m).padStart(2, '0')}'${s.padStart(4, '0')}"${dir}`;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInRings(lng, lat, rings) {
  if (!rings || !rings.length) return false;
  for (const ring of rings) {
    if (pointInRing(lng, lat, ring)) return true;
  }
  return false;
}

export function formatVnNum(val, decimals = 2) {
  if (val == null || Number.isNaN(val)) return '—';
  return Number(val).toFixed(decimals).replace('.', ',');
}

export function classifySeismic(agR) {
  if (agR <= 0.04) return { label: 'Mức độ động đất rất yếu (không cần thiết kế kháng chấn đặc biệt)', pct: 22 };
  if (agR <= 0.08) return { label: 'Mức độ động đất yếu (kiểm tra cấu tạo kháng chấn cơ bản)', pct: 46 };
  if (agR <= 0.14) return { label: 'Mức độ động đất trung bình (yêu cầu tính toán kháng chấn)', pct: 74 };
  return { label: 'Mức độ động đất mạnh (vùng nguy hiểm cao, thiết kế kháng chấn nghiêm ngặt)', pct: 95 };
}

export function classifyLightning(ng) {
  if (ng <= 6) return { label: 'Thấp', cls: 'risk-low', pct: Math.max(12, (ng / 18) * 100) };
  if (ng <= 11) return { label: 'Trung bình', cls: 'risk-mid', pct: Math.min(82, (ng / 18) * 100) };
  return { label: 'Cao', cls: 'risk-high', pct: Math.min(100, (ng / 18) * 100) };
}

export function windZoneColor(wz) {
  const map = {
    I: '#1f8a70',
    II: '#1976a5',
    III: '#d48806',
    IV: '#d9531e',
    V: '#c41d3a',
  };
  return map[wz] || '#1976a5';
}

export function seismicColor(agR) {
  if (agR <= 0.03) return '#2b9348';
  if (agR <= 0.06) return '#80b918';
  if (agR <= 0.10) return '#f4a261';
  if (agR <= 0.14) return '#e76f51';
  return '#b91c1c';
}

export function lightningColor(ng) {
  if (ng <= 5.5) return '#3b82f6';
  if (ng <= 8.5) return '#0ea5e9';
  if (ng <= 11.5) return '#f59e0b';
  if (ng <= 14.0) return '#ea580c';
  return '#dc2626';
}

/**
 * Optional live reverse geocoding (Google Geocoding API if key provided, else Nominatim OSM).
 */
export async function reverseGeocode(lat, lng, googleApiKey = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    if (googleApiKey && googleApiKey.trim()) {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=vi&key=${encodeURIComponent(googleApiKey.trim())}`;
      const res = await fetch(url, { signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        if (data.status === 'OK' && data.results?.length) {
          return { address: data.results[0].formatted_address, provider: 'Google Maps' };
        }
      }
    }
    const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=vi`;
    const res = await fetch(osmUrl, { signal: controller.signal });
    if (res.ok) {
      const data = await res.json();
      if (data.display_name) {
        return { address: data.display_name, provider: 'OSM' };
      }
    }
  } catch {
    // Graceful fallback when offline or blocked
  } finally {
    clearTimeout(timer);
  }
  return null;
}
