// DZ Météo — fonctions complémentaires : pluie dans l'heure, air/UV/sable, cols de montagne,
// carte de l'Algérie (grille + villes), scores locaux, signalements des utilisateurs.
import { getJson } from './http';
import type { Env } from './index';
import { TITLE, fmt, type Alert } from './blend';
import { geohash } from './util';

const OM = 'https://api.open-meteo.com/v1/forecast';
const AQ = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const TZ = 'Africa/Algiers';

const r1 = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

// ---------- Pluie dans les 3 heures (pas de 15 min) + soleil ----------

export async function nowcastAndSun(lat: number, lon: number) {
  const u = `${OM}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&minutely_15=precipitation&forecast_minutely_15=12&past_minutely_15=1`
    + `&daily=sunrise,sunset,uv_index_max,sunshine_duration&forecast_days=7&timezone=${TZ}`;
  const j = await getJson<{ minutely_15: { time: string[]; precipitation: (number | null)[] }; daily: { time: string[]; sunrise: string[]; sunset: string[]; uv_index_max: (number | null)[]; sunshine_duration?: (number | null)[] } }>(u, 900);
  const steps = j.minutely_15.time.map((t, i) => ({ time: t, mm: r1(j.minutely_15.precipitation[i]) ?? 0 }));
  const wet = steps.findIndex((s) => s.mm >= 0.1);
  const raining = wet === 0;
  const dryAgain = raining ? steps.findIndex((s) => s.mm < 0.1) : -1;
  return {
    nowcast: {
      steps,
      raining,
      start: wet > 0 ? steps[wet].time : null,
      end: raining && dryAgain > 0 ? steps[dryAgain].time : null,
      max: Math.max(0, ...steps.map((s) => s.mm)),
    },
    sun: j.daily.time.map((d, i) => ({ date: d, sunrise: j.daily.sunrise[i], sunset: j.daily.sunset[i], uvMax: r1(j.daily.uv_index_max[i]), sunH: j.daily.sunshine_duration?.[i] == null ? null : Math.round(j.daily.sunshine_duration[i]! / 3600) })),
  };
}

// ---------- Qualité de l'air, UV, poussières (CAMS via Open-Meteo) ----------

export async function airQuality(lat: number, lon: number, hourIso: string) {
  const u = `${AQ}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=dust,pm10,pm2_5,uv_index,european_aqi&forecast_days=3&timezone=${TZ}`;
  const j = await getJson<{ hourly: { time: string[]; dust: (number | null)[]; pm10: (number | null)[]; pm2_5: (number | null)[]; uv_index: (number | null)[]; european_aqi: (number | null)[] } }>(u, 1800);
  const h = j.hourly;
  let i = h.time.findIndex((t) => t.slice(0, 13) === hourIso.slice(0, 13));
  if (i < 0) i = 0;
  // Alerte « vent de sable » : poussières en surface sur 48 h
  const alerts: Alert[] = [];
  let start = -1, end = -1, peak = 0;
  for (let k = i; k < Math.min(h.time.length, i + 48); k++) {
    const d = h.dust[k] ?? 0;
    if (d >= 200) { if (start < 0) start = k; end = k; peak = Math.max(peak, d); }
  }
  if (start >= 0) {
    const level = peak >= 1000 ? 'rouge' : peak >= 500 ? 'orange' : 'jaune';
    alerts.push({
      id: `sable-${h.time[start].slice(0, 10)}`, type: 'sable', level, title: TITLE.sable,
      message: `À partir de ${fmt(h.time[start])} · poussières jusqu'à ${Math.round(peak)} µg/m³ · visibilité réduite`,
      start: h.time[start], end: h.time[end], prob: 100, value: Math.round(peak),
    });
  }
  return {
    now: { aqi: h.european_aqi[i], pm10: r1(h.pm10[i]), pm25: r1(h.pm2_5[i]), dust: r1(h.dust[i]), uv: r1(h.uv_index[i]) },
    alerts,
  };
}

// ---------- Cols et routes de montagne ----------

export const PASSES = [
  { id: 'tirourda', name: 'Col de Tirourda', lat: 36.476, lon: 4.336 },
  { id: 'chellata', name: 'Col de Chellata', lat: 36.519, lon: 4.498 },
  { id: 'tikjda', name: 'Tikjda', lat: 36.45, lon: 4.133 },
  { id: 'yakouren', name: 'Yakouren', lat: 36.731, lon: 4.436 },
  { id: 'chrea', name: 'Chréa', lat: 36.429, lon: 2.881 },
  { id: 'babor', name: 'Babor', lat: 36.49, lon: 5.539 },
];

export async function passes(env?: Env) {
  const u = `${OM}?latitude=${PASSES.map((p) => p.lat).join(',')}&longitude=${PASSES.map((p) => p.lon).join(',')}`
    + `&hourly=temperature_2m,snowfall,precipitation,relative_humidity_2m,snow_depth&forecast_days=2&timezone=${TZ}`;
  const arr = await getJson<{ elevation: number; hourly: { time: string[]; temperature_2m: number[]; snowfall: number[]; precipitation: number[]; relative_humidity_2m: number[]; snow_depth: (number | null)[] } }[]>(u, 3600);
  const nowH = new Date(Date.now() + 3600e3).toISOString().slice(0, 13);
  const list = PASSES.map((p, k) => {
    const h = arr[k].hourly;
    let i = h.time.findIndex((t) => t.slice(0, 13) === nowH); if (i < 0) i = 0;
    let snow = 0, ice = false, firstSnow: string | null = null, tmin = 99;
    for (let x = i; x < Math.min(h.time.length, i + 24); x++) {
      snow += h.snowfall[x] ?? 0;
      if ((h.snowfall[x] ?? 0) > 0.1 && !firstSnow) firstSnow = h.time[x];
      tmin = Math.min(tmin, h.temperature_2m[x]);
      // verglas : gel avec route mouillée (pluie récente ou air saturé)
      if (h.temperature_2m[x] <= 0.5 && ((h.precipitation[x] ?? 0) > 0 || (h.relative_humidity_2m[x] ?? 0) >= 92)) ice = true;
    }
    const status = snow >= 5 ? 'neige' : snow >= 0.5 ? 'neige-faible' : ice ? 'verglas' : 'ok';
    const depth = Math.round((h.snow_depth?.[i] ?? 0) * 100); // cm au sol
    return { ...p, elevation: Math.round(arr[k].elevation), temp: r1(h.temperature_2m[i]), tmin: r1(tmin), snow24: r1(snow), depth, firstSnow, status };
  });
  if (!env) return list;
  // État signalé par les usagers ces 12 dernières heures (le plus récent l'emporte, avec le nombre de confirmations)
  const since = Math.floor(Date.now() / 1000) - 12 * 3600;
  const { results } = await env.DB.prepare('SELECT pass, state, COUNT(*) n, MAX(ts) ts FROM pass_report WHERE ts > ? GROUP BY pass, state ORDER BY ts DESC').bind(since).all<{ pass: string; state: string; n: number; ts: number }>();
  return list.map((p) => { const r = results.find((x) => x.pass === p.name); return { ...p, report: r ? { state: r.state, n: r.n, ts: r.ts } : null }; });
}

export const PASS_STATES = ['ouvert', 'chaines', 'ferme'] as const;
export async function reportPass(env: Env, b: { device: string; pass: string; state: string }) {
  if (!PASSES.some((p) => p.name === b.pass)) throw new Error('col inconnu');
  if (!(PASS_STATES as readonly string[]).includes(b.state)) throw new Error('état inconnu');
  const dev = String(b.device ?? '').slice(0, 64);
  if (dev.length < 8) throw new Error('appareil requis');
  const now = Math.floor(Date.now() / 1000);
  const recent = await env.DB.prepare('SELECT ts FROM pass_report WHERE device = ? AND pass = ? AND ts > ?').bind(dev, b.pass, now - 1800).first();
  if (recent) throw new Error('déjà signalé il y a moins de 30 min');
  await env.DB.prepare('INSERT INTO pass_report (pass, state, device, ts) VALUES (?,?,?,?)').bind(b.pass, b.state, dev, now).run();
  await env.DB.prepare('DELETE FROM pass_report WHERE ts < ?').bind(now - 7 * 86400).run();
  return { ok: true };
}

// ---------- Carte de l'Algérie ----------

export const CITIES: [string, number, number][] = [
  ['Alger', 36.754, 3.059], ['Oran', 35.697, -0.633], ['Constantine', 36.365, 6.615], ['Annaba', 36.9, 7.767],
  ['Béjaïa', 36.751, 5.057], ['Tizi Ouzou', 36.717, 4.05], ['Akbou', 36.457, 4.534], ['Sétif', 36.19, 5.41],
  ['Batna', 35.556, 6.174], ['Blida', 36.47, 2.828], ['Tlemcen', 34.878, -1.315], ['Chlef', 36.165, 1.335],
  ['Jijel', 36.82, 5.766], ['Bouira', 36.375, 3.902], ['Médéa', 36.264, 2.753], ['Tiaret', 35.371, 1.317],
  ['Mostaganem', 35.931, 0.089], ['Skikda', 36.876, 6.909], ['Guelma', 36.462, 7.426], ['Tébessa', 35.404, 8.124],
  ['Souk Ahras', 36.286, 7.951], ['Bordj Bou Arréridj', 36.073, 4.761], ['M\'Sila', 35.706, 4.542], ['Djelfa', 34.673, 3.263],
  ['Laghouat', 33.8, 2.865], ['Biskra', 34.851, 5.728], ['El Oued', 33.368, 6.867], ['Ouargla', 31.949, 5.325],
  ['Ghardaïa', 32.49, 3.674], ['Béchar', 31.618, -2.215], ['Adrar', 27.874, -0.294], ['Tindouf', 27.671, -8.147],
  ['Tamanrasset', 22.785, 5.523], ['Illizi', 26.508, 8.477], ['Djanet', 24.554, 9.485], ['In Salah', 27.197, 2.483],
  ['Timimoun', 29.263, 0.231], ['El Bayadh', 33.683, 1.02], ['Naâma', 33.267, -0.317], ['Saïda', 34.83, 0.152],
  ['Sidi Bel Abbès', 35.19, -0.63], ['Mascara', 35.397, 0.14], ['Khenchela', 35.436, 7.143], ['Hassi Messaoud', 31.68, 6.07],
];

export interface Grid { lat0: number; lon0: number; dlat: number; dlon: number; nlat: number; nlon: number; p: number[][] }

async function fetchPoints(pts: { lat: number; lon: number }[], vars: string, extra: string, ttl: number) {
  const out: { time: string[]; [k: string]: any }[] = [];
  for (let k = 0; k < pts.length; k += 150) {
    const chunk = pts.slice(k, k + 150);
    const u = `${OM}?latitude=${chunk.map((p) => p.lat).join(',')}&longitude=${chunk.map((p) => p.lon).join(',')}&hourly=${vars}${extra}&timezone=${TZ}`;
    const arr = await getJson<any>(u, ttl);
    for (const r of Array.isArray(arr) ? arr : [arr]) out.push(r.hourly);
  }
  return out;
}

async function grid(lat0: number, lat1: number, lon0: number, lon1: number, step: number, times: { v: string[] }): Promise<Grid> {
  const nlat = Math.round((lat1 - lat0) / step) + 1, nlon = Math.round((lon1 - lon0) / step) + 1;
  const pts: { lat: number; lon: number }[] = [];
  for (let i = 0; i < nlat; i++) for (let j = 0; j < nlon; j++) pts.push({ lat: +(lat1 - i * step).toFixed(2), lon: +(lon0 + j * step).toFixed(2) }); // ligne 0 = nord
  const res = await fetchPoints(pts, 'precipitation', '&past_hours=2&forecast_hours=24', 7200);
  times.v = res[0]?.time ?? [];
  const p = times.v.map((_, h) => res.map((r) => Math.round((r.precipitation[h] ?? 0) * 10) / 10));
  return { lat0: lat1, lon0, dlat: step, dlon: step, nlat, nlon, p };
}

/** Carte : villes (températures, temps) + 2 grilles régulières de pluie (nord 0,5°, sud 1,5°) pour l'animation façon radar. */
export async function mapData(lat?: number, lon?: number) {
  // Hors d'Algérie : grille et points autour de la position de l'utilisateur (±3° lat, ±4° lon)
  if (lat !== undefined && lon !== undefined && Number.isFinite(lat) && Number.isFinite(lon) && !(lat > 18.9 && lat < 37.3 && lon > -8.8 && lon < 12)) {
    const la = Math.round(lat), lo = Math.round(lon);
    const tt = { v: [] as string[] };
    const g = await grid(la - 3, la + 3, lo - 4, lo + 4, 0.5, tt);
    const pts: { name?: string; lat: number; lon: number }[] = [];
    for (let a = la - 2.5; a <= la + 2.5; a += 1) for (let b = lo - 3.5; b <= lo + 3.5; b += 1) pts.push({ lat: a, lon: b });
    const res = await fetchPoints(pts, 'temperature_2m,precipitation,weather_code', '&past_hours=2&forecast_hours=24', 7200);
    const nowIdx = Math.max(0, tt.v.findIndex((t) => t.slice(0, 13) === new Date(Date.now() + 3600e3).toISOString().slice(0, 13)));
    return {
      times: tt.v, now: nowIdx, local: true,
      points: pts.map((c, i) => ({ ...c, t: res[i].temperature_2m.map((x: number) => Math.round(x)), p: res[i].precipitation.map((x: number) => r1(x) ?? 0), c: res[i].weather_code })),
      grids: [g],
    };
  }
  const cityPts = CITIES.map(([name, lat, lon]) => ({ name, lat, lon }));
  const cityRes = await fetchPoints(cityPts, 'temperature_2m,precipitation,weather_code', '&past_hours=2&forecast_hours=24', 7200);
  const tt = { v: [] as string[] };
  const [north, south] = await Promise.all([grid(32, 37.5, -2.5, 9, 0.5, tt), grid(19, 32, -9, 12, 1.5, { v: [] })]);
  const nowIdx = Math.max(0, tt.v.findIndex((t) => t.slice(0, 13) === new Date(Date.now() + 3600e3).toISOString().slice(0, 13)));
  return {
    times: tt.v, now: nowIdx,
    points: cityPts.map((c, i) => ({ ...c, t: cityRes[i].temperature_2m.map((x: number) => Math.round(x)), p: cityRes[i].precipitation.map((x: number) => r1(x) ?? 0), c: cityRes[i].weather_code })),
    grids: [north, south],
  };
}

// ---------- Fiabilité des modèles près de chez soi ----------

export async function scoresNear(env: Env, lat: number, lon: number, km: (a: number, b: number, c: number, d: number) => number) {
  const { results: st } = await env.DB.prepare('SELECT icao, name, lat, lon FROM station WHERE lat <> 0').all<{ icao: string; name: string; lat: number; lon: number }>();
  const near = st.map((s) => ({ ...s, d: km(lat, lon, s.lat, s.lon) })).sort((a, b) => a.d - b.d)[0];
  if (!near) return { station: null, results: [] };
  const { results } = await env.DB.prepare('SELECT model, ROUND(mae, 2) AS mae, n FROM score WHERE icao = ? ORDER BY mae').bind(near.icao).all();
  return { station: { icao: near.icao, name: near.name, km: Math.round(near.d) }, results };
}

// ---------- Signalements des utilisateurs ----------

export const REPORT_KINDS = ['soleil', 'nuages', 'pluie', 'averse', 'orage', 'grele', 'neige', 'brouillard', 'sable', 'vent'] as const;

export async function addReport(env: Env, b: { device: string; kind: string; lat: number; lon: number; note?: string }) {
  if (!(REPORT_KINDS as readonly string[]).includes(b.kind)) throw new Error('type inconnu');
  if (!Number.isFinite(b.lat) || !Number.isFinite(b.lon) || b.lat < 18 || b.lat > 38 || b.lon < -9 || b.lon > 12.5) throw new Error('position hors Algérie');
  const dev = String(b.device ?? '').slice(0, 64);
  if (dev.length < 8) throw new Error('appareil inconnu');
  const now = Math.floor(Date.now() / 1000);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM report WHERE device = ? AND ts > ?').bind(dev, now - 600).first<{ n: number }>();
  if ((recent?.n ?? 0) > 0) throw new Error('un signalement toutes les 10 minutes au maximum');
  const lat = Math.round(b.lat * 100) / 100, lon = Math.round(b.lon * 100) / 100; // ~1 km
  await env.DB.prepare('INSERT INTO report (device, kind, lat, lon, gh4, note, ts) VALUES (?,?,?,?,?,?,?)')
    .bind(dev, b.kind, lat, lon, geohash(lat, lon, 4), (b.note ?? '').slice(0, 120) || null, now).run();
  return { ok: true };
}

export async function listReports(env: Env, hours = 3) {
  const since = Math.floor(Date.now() / 1000) - hours * 3600;
  const { results } = await env.DB.prepare('SELECT kind, lat, lon, note, ts FROM report WHERE ts > ? ORDER BY ts DESC LIMIT 500').bind(since).all();
  return { results };
}

/** Carte sur 7 jours : maximum, minimum, temps dominant et risque de pluie des grandes villes (un seul appel, gardé 6 h). */
export async function weekData() {
  const u = `${OM}?latitude=${CITIES.map((c) => c[1]).join(',')}&longitude=${CITIES.map((c) => c[2]).join(',')}&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&forecast_days=7&timezone=${TZ}`;
  const arr = await getJson<any[]>(u, 6 * 3600);
  return {
    days: arr[0].daily.time as string[],
    points: CITIES.map(([name, lat, lon], i) => ({ name, lat, lon, d: (arr[i].daily.time as string[]).map((_, k) => ({ lo: Math.round(arr[i].daily.temperature_2m_min[k]), hi: Math.round(arr[i].daily.temperature_2m_max[k]), c: arr[i].daily.weather_code[k], p: arr[i].daily.precipitation_probability_max[k] ?? null })) })),
  };
}
