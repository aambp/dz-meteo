// Météo marine et plages : vagues, houle, période, température de l'eau, courants (Open-Meteo Marine),
// vent et UV (prévisions), indicateur de baignade, bulletin côtier par secteur, grille des vagues.
import type { Alert } from './blend';

const MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const OM = 'https://api.open-meteo.com/v1/forecast';
const TZ = 'Africa/Algiers';

async function getJson<T>(url: string, ttl: number): Promise<T> {
  const r = await fetch(url, { cf: { cacheTtl: ttl, cacheEverything: true } } as RequestInit);
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json() as Promise<T>;
}
const r1 = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
const km = (a: number, b: number, c: number, d: number) => {
  const R = 6371, rad = Math.PI / 180, dl = (c - a) * rad, dn = (d - b) * rad;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// Plages et ports du littoral (ouest → est), code de wilaya
export const BEACHES: { id: string; name: string; wilaya: string; lat: number; lon: number }[] = [
  { id: 'ghazaouet', name: 'Ghazaouet', wilaya: '13', lat: 35.1, lon: -1.86 },
  { id: 'beni-saf', name: 'Béni Saf', wilaya: '46', lat: 35.3, lon: -1.38 },
  { id: 'ain-turck', name: 'Aïn El Turck', wilaya: '31', lat: 35.743, lon: -0.767 },
  { id: 'oran', name: 'Oran', wilaya: '31', lat: 35.705, lon: -0.64 },
  { id: 'arzew', name: 'Arzew', wilaya: '31', lat: 35.85, lon: -0.32 },
  { id: 'mostaganem', name: 'Mostaganem – Sablettes', wilaya: '27', lat: 35.93, lon: 0.09 },
  { id: 'tenes', name: 'Ténès', wilaya: '02', lat: 36.51, lon: 1.31 },
  { id: 'cherchell', name: 'Cherchell', wilaya: '42', lat: 36.61, lon: 2.19 },
  { id: 'tipaza', name: 'Tipaza', wilaya: '42', lat: 36.59, lon: 2.45 },
  { id: 'zeralda', name: 'Zéralda', wilaya: '16', lat: 36.71, lon: 2.84 },
  { id: 'alger', name: 'Alger – Kettani', wilaya: '16', lat: 36.79, lon: 3.06 },
  { id: 'boumerdes', name: 'Boumerdès', wilaya: '35', lat: 36.76, lon: 3.48 },
  { id: 'dellys', name: 'Dellys', wilaya: '35', lat: 36.91, lon: 3.91 },
  { id: 'tigzirt', name: 'Tigzirt', wilaya: '15', lat: 36.89, lon: 4.12 },
  { id: 'azeffoun', name: 'Azeffoun', wilaya: '15', lat: 36.89, lon: 4.42 },
  { id: 'bejaia', name: 'Béjaïa – Les Aiguades', wilaya: '06', lat: 36.76, lon: 5.09 },
  { id: 'tichy', name: 'Tichy', wilaya: '06', lat: 36.67, lon: 5.16 },
  { id: 'aokas', name: 'Aokas', wilaya: '06', lat: 36.64, lon: 5.24 },
  { id: 'jijel', name: 'Jijel – Kotama', wilaya: '18', lat: 36.82, lon: 5.77 },
  { id: 'collo', name: 'Collo', wilaya: '21', lat: 37.0, lon: 6.57 },
  { id: 'skikda', name: 'Skikda – Stora', wilaya: '21', lat: 36.9, lon: 6.88 },
  { id: 'annaba', name: 'Annaba – Chapuis', wilaya: '23', lat: 36.91, lon: 7.76 },
  { id: 'el-kala', name: 'El Kala', wilaya: '36', lat: 36.9, lon: 8.44 },
];

// Secteurs du bulletin côtier
export const SECTORS = [
  { id: 'ouest', name: 'Ouest (Ghazaouet → Ténès)', lat: 35.95, lon: -0.5 },
  { id: 'centre', name: 'Centre (Ténès → Dellys)', lat: 36.95, lon: 2.8 },
  { id: 'est', name: 'Est (Dellys → El Kala)', lat: 37.1, lon: 6.2 },
];

/** État de la mer (échelle de Douglas) d'après la hauteur des vagues. */
export function seaState(h: number) {
  return h < 0.1 ? 'calme' : h < 0.5 ? 'belle' : h < 1.25 ? 'peu agitée' : h < 2.5 ? 'agitée' : h < 4 ? 'forte' : h < 6 ? 'très forte' : 'grosse';
}
/** Force du vent (échelle de Beaufort) d'après la vitesse en km/h. */
export function beaufort(kmh: number) {
  const lim = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  const b = lim.findIndex((x) => kmh < x);
  return b < 0 ? 12 : b;
}
/** Indicateur de baignade (indicatif, ne remplace pas le drapeau du poste de secours). */
export function swimFlag(wave: number, gust: number, storm: boolean): 'vert' | 'orange' | 'rouge' {
  if (storm || wave >= 1.5 || gust >= 60) return 'rouge';
  if (wave >= 0.8 || gust >= 40) return 'orange';
  return 'vert';
}

type MarineH = { time: string[]; wave_height: (number | null)[]; wave_direction: (number | null)[]; wave_period: (number | null)[]; swell_wave_height: (number | null)[]; swell_wave_direction: (number | null)[]; swell_wave_period: (number | null)[]; sea_surface_temperature: (number | null)[]; ocean_current_velocity: (number | null)[]; ocean_current_direction: (number | null)[] };
type WxH = { time: string[]; temperature_2m: number[]; wind_speed_10m: number[]; wind_gusts_10m: number[]; wind_direction_10m: number[]; weather_code: number[]; precipitation_probability: (number | null)[]; uv_index: (number | null)[]; visibility: (number | null)[] };

const MVARS = 'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction';
const WVARS = 'temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,precipitation_probability,uv_index,visibility';

async function marineMulti(pts: { lat: number; lon: number }[], days: number, ttl: number) {
  const la = pts.map((p) => p.lat).join(','), lo = pts.map((p) => p.lon).join(',');
  const [m, w] = await Promise.all([
    getJson<any>(`${MARINE}?latitude=${la}&longitude=${lo}&hourly=${MVARS}&cell_selection=sea&forecast_days=${days}&timezone=${TZ}`, ttl),
    getJson<any>(`${OM}?latitude=${la}&longitude=${lo}&hourly=${WVARS}&forecast_days=${days}&timezone=${TZ}`, ttl),
  ]);
  const ma = (Array.isArray(m) ? m : [m]).map((x: any) => x.hourly as MarineH);
  const wa = (Array.isArray(w) ? w : [w]).map((x: any) => x.hourly as WxH);
  return { ma, wa };
}
const nowIdx = (times: string[]) => Math.max(0, times.findIndex((t) => t.slice(0, 13) === new Date(Date.now() + 3600e3).toISOString().slice(0, 13)));

function hourRow(m: MarineH, w: WxH, i: number) {
  const wave = m.wave_height[i] ?? 0, gust = w.wind_gusts_10m[i] ?? 0, code = w.weather_code[i] ?? 0;
  return {
    time: w.time[i], temp: r1(w.temperature_2m[i]), code,
    wind: Math.round(w.wind_speed_10m[i] ?? 0), gust: Math.round(gust), windDir: Math.round(w.wind_direction_10m[i] ?? 0),
    bft: beaufort(w.wind_speed_10m[i] ?? 0), knots: Math.round((w.wind_speed_10m[i] ?? 0) / 1.852),
    wave: r1(wave), waveDir: Math.round(m.wave_direction[i] ?? 0), period: r1(m.wave_period[i]),
    swell: r1(m.swell_wave_height[i]), swellDir: Math.round(m.swell_wave_direction[i] ?? 0), swellPeriod: r1(m.swell_wave_period[i]),
    water: r1(m.sea_surface_temperature[i]), current: r1(m.ocean_current_velocity[i]), currentDir: Math.round(m.ocean_current_direction[i] ?? 0),
    rain: w.precipitation_probability[i] ?? 0, uv: r1(w.uv_index[i]), visibility: w.visibility[i] === null ? null : Math.round((w.visibility[i] ?? 0) / 1000),
    sea: seaState(wave), flag: swimFlag(wave, gust, code >= 95),
  };
}

/** Plages triées par distance, avec l'état actuel et le maximum de la journée. */
export async function beaches(lat?: number, lon?: number) {
  const { ma, wa } = await marineMulti(BEACHES, 2, 3600);
  const list = BEACHES.map((b, k) => {
    const i = nowIdx(wa[k].time);
    const day = wa[k].time.map((t, j) => [t, j] as const).filter(([t]) => t.slice(0, 10) === wa[k].time[i].slice(0, 10)).map(([, j]) => j);
    const waveMax = Math.max(0, ...day.map((j) => ma[k].wave_height[j] ?? 0));
    const tmax = Math.max(...day.map((j) => wa[k].temperature_2m[j]));
    const uvMax = Math.max(0, ...day.map((j) => wa[k].uv_index[j] ?? 0));
    return { ...b, now: hourRow(ma[k], wa[k], i), waveMax: r1(waveMax), tmax: Math.round(tmax), uvMax: r1(uvMax), km: lat !== undefined && lon !== undefined ? Math.round(km(lat, lon, b.lat, b.lon)) : null };
  });
  if (lat !== undefined) list.sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
  return { beaches: list };
}

/** Détail d'un point de mer : 72 h horaires + 7 jours. */
export async function marineDetail(lat: number, lon: number) {
  const { ma, wa } = await marineMulti([{ lat, lon }], 7, 3600);
  const m = ma[0], w = wa[0], i = nowIdx(w.time);
  const hours = w.time.slice(i, i + 72).map((_, k) => hourRow(m, w, i + k));
  const days: any[] = [];
  const byDay = new Map<string, number[]>();
  w.time.forEach((t, j) => { const d = t.slice(0, 10); (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(j); });
  for (const [date, js] of byDay) {
    const waveMax = Math.max(0, ...js.map((j) => m.wave_height[j] ?? 0));
    const windMax = Math.max(0, ...js.map((j) => w.wind_speed_10m[j] ?? 0));
    const gustMax = Math.max(0, ...js.map((j) => w.wind_gusts_10m[j] ?? 0));
    const mid = js[Math.min(js.length - 1, 14)];
    days.push({
      date, waveMax: r1(waveMax), sea: seaState(waveMax), windMax: Math.round(windMax), bft: beaufort(windMax), gustMax: Math.round(gustMax),
      windDir: Math.round(w.wind_direction_10m[mid] ?? 0), swell: r1(m.swell_wave_height[mid]), period: r1(m.wave_period[mid]),
      water: r1(m.sea_surface_temperature[mid]), tmax: Math.round(Math.max(...js.map((j) => w.temperature_2m[j]))),
      flag: swimFlag(waveMax, gustMax, js.some((j) => (w.weather_code[j] ?? 0) >= 95)),
    });
  }
  return { hours, days };
}

/** Bulletin côtier : 3 secteurs × 3 jours. */
export async function bulletin() {
  const { ma, wa } = await marineMulti(SECTORS, 3, 3600);
  return {
    sectors: SECTORS.map((s, k) => {
      const byDay = new Map<string, number[]>();
      wa[k].time.forEach((t, j) => { const d = t.slice(0, 10); (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(j); });
      return {
        ...s,
        days: [...byDay].map(([date, js]) => {
          const w = Math.max(0, ...js.map((j) => wa[k].wind_speed_10m[j] ?? 0));
          const h = Math.max(0, ...js.map((j) => ma[k].wave_height[j] ?? 0));
          const mid = js[Math.min(js.length - 1, 14)];
          return {
            date, bft: beaufort(w), wind: Math.round(w), gust: Math.round(Math.max(0, ...js.map((j) => wa[k].wind_gusts_10m[j] ?? 0))),
            windDir: Math.round(wa[k].wind_direction_10m[mid] ?? 0), wave: r1(h), sea: seaState(h),
            swell: r1(ma[k].swell_wave_height[mid]), period: r1(ma[k].wave_period[mid]),
            visibility: wa[k].visibility[mid] === null ? null : Math.round((wa[k].visibility[mid] ?? 0) / 1000),
          };
        }),
      };
    }),
  };
}

/** Grille des vagues sur la Méditerranée algérienne pour la carte (24 h). */
export async function seaGrid() {
  const step = 0.5, lat0 = 38.5, lat1 = 35, lon0 = -2.5, lon1 = 9;
  const nlat = Math.round((lat0 - lat1) / step) + 1, nlon = Math.round((lon1 - lon0) / step) + 1;
  const pts: { lat: number; lon: number }[] = [];
  for (let i = 0; i < nlat; i++) for (let j = 0; j < nlon; j++) pts.push({ lat: +(lat0 - i * step).toFixed(2), lon: +(lon0 + j * step).toFixed(2) });
  const res: MarineH[] = [];
  for (let k = 0; k < pts.length; k += 150) {
    const c = pts.slice(k, k + 150);
    const m = await getJson<any>(`${MARINE}?latitude=${c.map((p) => p.lat).join(',')}&longitude=${c.map((p) => p.lon).join(',')}&hourly=wave_height,wave_direction&cell_selection=nearest&forecast_hours=25&timezone=${TZ}`, 10800);
    for (const x of Array.isArray(m) ? m : [m]) res.push(x.hourly);
  }
  const times = res[0]?.time ?? [];
  return {
    times, now: nowIdx(times),
    grid: { lat0, lon0, dlat: step, dlon: step, nlat, nlon,
      h: times.map((_, t) => res.map((r) => (r.wave_height[t] === null ? -1 : Math.round((r.wave_height[t] ?? 0) * 10) / 10))),
      d: times.map((_, t) => res.map((r) => Math.round(r.wave_direction[t] ?? 0))) },
  };
}

/** Alerte « mer forte » pour un point de la côte (vagues ≥ 2,5 m sur 72 h). */
export async function seaAlerts(lat: number, lon: number, wilaya?: string): Promise<Alert[]> {
  const near = wilaya ? { b: BEACHES.find((b) => b.wilaya === wilaya)!, d: 0 } : BEACHES.map((b) => ({ b, d: km(lat, lon, b.lat, b.lon) })).sort((a, z) => a.d - z.d)[0];
  if (!near?.b || near.d > 25) return [];
  const m = await getJson<any>(`${MARINE}?latitude=${near.b.lat}&longitude=${near.b.lon}&hourly=wave_height&cell_selection=sea&forecast_days=4&timezone=${TZ}`, 3600);
  const h: MarineH = m.hourly;
  const i = nowIdx(h.time);
  let start = -1, end = -1, peak = 0;
  for (let k = i; k < Math.min(h.time.length, i + 72); k++) {
    const v = h.wave_height[k] ?? 0;
    if (v >= 2.5) { if (start < 0) start = k; end = k; peak = Math.max(peak, v); }
  }
  if (start < 0) return [];
  return [{
    id: `mer-${h.time[start].slice(0, 10)}`, type: 'mer' as any, level: peak >= 6 ? 'rouge' : peak >= 4 ? 'orange' : 'jaune',
    title: '🌊 Mer forte', message: `Vagues jusqu'à ${r1(peak)} m (${seaState(peak)}) · baignade et sorties en mer déconseillées`,
    start: h.time[start], end: h.time[end], prob: 100, value: r1(peak) ?? undefined,
  }];
}
