// Secours quand Open-Meteo refuse ou ne répond pas, dans cet ordre :
//  1. dernière réponse complète (7 modèles) gardée dans R2 pour ce lieu, si elle a moins de 6 h ;
//  2. prévision de l'institut météo norvégien (MET Norway, CC BY 4.0), un seul modèle ;
//  3. réponse gardée plus ancienne, jusqu'à 48 h.
import type { Env } from './index';
import type { OMResponse } from './blend';

export type Mode = 'normal' | 'saved' | 'backup';
export type Source = { om: OMResponse; mode: Mode; at: string };

const H = 3600e3;
const key = (la: number, lo: number) => `prev/${la.toFixed(2)},${lo.toFixed(2)}.json`;

/** Garde la réponse du lieu, au plus une fois toutes les 2 h. */
export async function keep(env: Env, la: number, lo: number, om: OMResponse) {
  if (!env.APK) return;
  const h = await env.APK.head(key(la, lo));
  if (h && Date.now() - h.uploaded.getTime() < 2 * H) return;
  await env.APK.put(key(la, lo), JSON.stringify(om), { httpMetadata: { contentType: 'application/json' } });
}

export async function rescue(env: Env, la: number, lo: number, cause: unknown): Promise<Source> {
  const o = await env.APK?.get(key(la, lo)).catch(() => null);
  const age = o ? Date.now() - o.uploaded.getTime() : Infinity;
  const old = o ? await o.json<OMResponse>().catch(() => null) : null;
  const saved = (): Source => ({ om: old!, mode: 'saved', at: o!.uploaded.toISOString() });
  if (old && age < 6 * H) return saved();
  try { return { om: await metNorway(la, lo, old?.elevation), mode: 'backup', at: new Date().toISOString() }; }
  catch (e) {
    if (old && age < 48 * H) return saved();
    throw new Error(`prévisions momentanément indisponibles (${String((cause as Error)?.message ?? cause).slice(0, 60)} ; secours : ${String((e as Error).message).slice(0, 60)})`);
  }
}

type Met = { geometry: { coordinates: number[] }; properties: { timeseries: { time: string; data: {
  instant: { details: Record<string, number | undefined> };
  next_1_hours?: { summary: { symbol_code: string }; details?: { precipitation_amount?: number } };
  next_6_hours?: { summary: { symbol_code: string }; details?: { precipitation_amount?: number } };
} }[] } };

/** `alt` : altitude déjà connue du lieu, pour corriger la température en montagne. */
async function metNorway(la: number, lo: number, alt?: number): Promise<OMResponse> {
  const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${la.toFixed(2)}&lon=${lo.toFixed(2)}${alt === undefined ? '' : `&altitude=${Math.round(alt)}`}`, {
    headers: { 'User-Agent': 'DZMeteo/1.0 https://meteo.amn-conseil.fr contact@amn-conseil.fr' },
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 3600, '300-599': -1 } }, signal: AbortSignal.timeout(12000),
  } as RequestInit);
  if (!r.ok) throw new Error(`api.met.no ${r.status}`);
  return fromMet(await r.json<Met>());
}

/** Symbole MET Norway → code WMO. */
export function wmo(symbol: string): number {
  const s = symbol.replace(/_(day|night|polartwilight)$/, '');
  if (s.includes('thunder')) return 95;
  const heavy = s.startsWith('heavy'), light = s.startsWith('light'), sh = s.includes('showers');
  if (s.includes('snow') || s.includes('sleet')) return sh ? (heavy ? 86 : 85) : heavy ? 75 : light ? 71 : 73;
  if (s.includes('rain')) return sh ? (heavy ? 82 : light ? 80 : 81) : heavy ? 65 : light ? 61 : 63;
  return ({ clearsky: 0, fair: 1, partlycloudy: 2, cloudy: 3, fog: 45 } as Record<string, number>)[s] ?? 2;
}

/** Convertit au format Open-Meteo (heure par heure, heure d'Algérie), rangé sous un seul modèle : le reste du calcul est inchangé. */
export function fromMet(j: Met): OMResponse {
  const ts = j.properties.timeseries.map((x) => ({ t: Date.parse(x.time), d: x.data.instant.details, n1: x.data.next_1_hours, n6: x.data.next_6_hours }));
  if (ts.length < 10) throw new Error('réponse MET Norway incomplète');
  const first = ts[0].t, dayStart = Math.floor((first + H) / 864e5) * 864e5 - H; // minuit, heure d'Algérie (UTC+1)
  const end = Math.min(ts[ts.length - 1].t, dayStart + 8 * 864e5);
  const cols: Record<string, (number | null)[]> = {};
  const time: string[] = [];
  const push = (k: string, v: number | null) => { (cols[`${k}_ecmwf_ifs025`] ??= []).push(v === null ? null : Math.round(v * 10) / 10); };
  let i = 0;
  for (let t = dayStart; t < end; t += H) {
    time.push(new Date(t + H).toISOString().slice(0, 16));
    while (i + 1 < ts.length && ts[i + 1].t <= t) i++;
    const a = ts[i], b = ts[i + 1] ?? a, past = t < first; // heures déjà passées : vides
    const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    const lerp = (k: string) => { const x = a.d[k], y = b.d[k]; return past || x === undefined ? null : y === undefined ? x : x + (y - x) * f; };
    const temp = lerp('air_temperature'), wind = lerp('wind_speed');
    const block = past ? undefined : a.n1 ?? a.n6;
    const mm = !block ? null : (block.details?.precipitation_amount ?? 0) / (a.n1 ? 1 : 6);
    const code = block ? wmo(block.summary.symbol_code) : null;
    push('temperature_2m', temp);
    push('apparent_temperature', lerp('apparent_air_temperature') ?? temp);
    push('relative_humidity_2m', lerp('relative_humidity'));
    push('precipitation', mm);
    push('weather_code', code);
    push('wind_speed_10m', wind === null ? null : wind * 3.6);
    push('wind_gusts_10m', null); // non fournies hors de Scandinavie
    push('wind_direction_10m', past ? null : a.d.wind_from_direction ?? null);
    push('cloud_cover', lerp('cloud_area_fraction'));
    push('snowfall', code !== null && ((code >= 71 && code <= 77) || code >= 85 && code <= 86) ? (mm ?? 0) * 0.7 : code === null ? null : 0);
  }
  const [lon, lat, elevation] = j.geometry.coordinates;
  return { latitude: lat, longitude: lon, elevation: elevation ?? 0, utc_offset_seconds: 3600, hourly: { time, ...cols } };
}

/** Lever et coucher du soleil calculés (±2 min), pour quand Open-Meteo ne répond pas. */
export function sunTimes(date: string, lat: number, lon: number) {
  const rad = Math.PI / 180, n = Math.floor(Date.parse(date + 'T12:00:00Z') / 864e5 - 10957) + 0.0008 - lon / 360;
  const M = (357.5291 + 0.98560028 * n) % 360, C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 282.9372) % 360, noon = 10957.5 + n + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad); // jours depuis 1970
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad));
  const w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec))) / rad / 360;
  const iso = (d: number) => new Date(d * 864e5 + H).toISOString().slice(0, 16);
  return { date, sunrise: iso(noon - w), sunset: iso(noon + w), uvMax: null, sunH: null };
}
