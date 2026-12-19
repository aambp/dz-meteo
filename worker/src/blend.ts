// Fusion pondérée multi-modèles — DZ Météo

export const MODELS = [
  'ecmwf_ifs025',
  'icon_global',
  'gfs_seamless',
  'meteofrance_arpege_world',
  'ukmo_global_deterministic_10km',
  'gem_global',
  'jma_gsm',
] as const;
export type Model = (typeof MODELS)[number];

export const MODEL_LABEL: Record<Model, string> = {
  ecmwf_ifs025: 'ECMWF',
  icon_global: 'ICON (DWD)',
  gfs_seamless: 'GFS (NOAA)',
  meteofrance_arpege_world: 'ARPEGE (Météo-France)',
  ukmo_global_deterministic_10km: 'UKMO',
  gem_global: 'GEM (Canada)',
  jma_gsm: 'JMA',
};

export const VARS = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'precipitation',
  'weather_code',
  'wind_speed_10m',
  'wind_gusts_10m',
  'wind_direction_10m',
  'cloud_cover',
  'snowfall',
] as const;
type Var = (typeof VARS)[number];

export interface OMResponse {
  latitude: number;
  longitude: number;
  elevation: number;
  utc_offset_seconds: number;
  hourly: Record<string, (number | null)[] | string[]>;
}

export type Weights = Partial<Record<Model, number>>;

/** Poids à partir des erreurs moyennes : w = 1/(mae+0.5)², normalisés. */
export function weightsFromScores(scores: { model: string; mae: number; n: number }[]): Weights {
  const w: Weights = {};
  for (const m of MODELS) w[m] = 1;
  const valid = scores.filter((s) => s.n >= 24 && (MODELS as readonly string[]).includes(s.model));
  if (valid.length >= 3) {
    for (const m of MODELS) w[m] = 0.05; // modèle non vérifié : poids faible mais non nul
    for (const s of valid) w[s.model as Model] = 1 / Math.pow(s.mae + 0.5, 2);
  }
  return normalize(w);
}

function normalize(w: Weights): Weights {
  const sum = Object.values(w).reduce((a, b) => a + (b ?? 0), 0) || 1;
  const out: Weights = {};
  for (const [k, v] of Object.entries(w)) out[k as Model] = +(((v ?? 0) / sum).toFixed(4));
  return out;
}

/** Valeurs d'une variable pour chaque modèle à l'heure i (null si absent). */
function values(om: OMResponse, v: Var, i: number): { m: Model; x: number }[] {
  const out: { m: Model; x: number }[] = [];
  for (const m of MODELS) {
    const arr = om.hourly[`${v}_${m}`] as (number | null)[] | undefined;
    const x = arr?.[i];
    if (x !== null && x !== undefined && !Number.isNaN(x)) out.push({ m, x });
  }
  return out;
}

function wmean(vals: { m: Model; x: number }[], w: Weights): number | null {
  let s = 0, ws = 0;
  for (const { m, x } of vals) { const k = w[m] ?? 0; s += k * x; ws += k; }
  return ws > 0 ? s / ws : null;
}

function circMean(vals: { m: Model; x: number }[], w: Weights): number | null {
  let sx = 0, sy = 0;
  for (const { m, x } of vals) { const k = w[m] ?? 0; sx += k * Math.cos((x * Math.PI) / 180); sy += k * Math.sin((x * Math.PI) / 180); }
  if (!sx && !sy) return null;
  return (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360;
}

/** Code WMO : pluie/neige/orage décidés par vote pondéré, sinon nébulosité. */
function blendCode(codes: { m: Model; x: number }[], w: Weights, precipProb: number, cloud: number | null): number {
  if (!codes.length) return 0;
  const tally = new Map<number, number>();
  for (const { m, x } of codes) {
    if (precipProb < 0.4 && x >= 51) continue; // minorité pluvieuse ignorée
    tally.set(x, (tally.get(x) ?? 0) + (w[m] ?? 0));
  }
  if (!tally.size) {
    if (cloud === null) return 2;
    return cloud < 20 ? 0 : cloud < 50 ? 1 : cloud < 85 ? 2 : 3;
  }
  return [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

export interface Hour {
  time: string; temp: number | null; feels: number | null; tmin: number | null; tmax: number | null;
  humidity: number | null; precip: number | null; prob: number; code: number;
  wind: number | null; gust: number | null; dir: number | null; cloud: number | null; spread: number | null;
}

export function blendHourly(om: OMResponse, w: Weights): Hour[] {
  const times = om.hourly.time as string[];
  return times.map((time, i) => {
    const t = values(om, 'temperature_2m', i);
    const p = values(om, 'precipitation', i);
    const wsum = p.reduce((a, { m }) => a + (w[m] ?? 0), 0) || 1;
    const prob = p.reduce((a, { m, x }) => a + (x >= 0.2 ? (w[m] ?? 0) : 0), 0) / wsum;
    const cloud = wmean(values(om, 'cloud_cover', i), w);
    const temps = t.map((v) => v.x);
    return {
      time,
      temp: r1(wmean(t, w)),
      feels: r1(wmean(values(om, 'apparent_temperature', i), w)),
      tmin: temps.length ? r1(Math.min(...temps)) : null,
      tmax: temps.length ? r1(Math.max(...temps)) : null,
      humidity: r1(wmean(values(om, 'relative_humidity_2m', i), w)),
      precip: r1(wmean(p, w)),
      prob: Math.round(prob * 100),
      code: blendCode(values(om, 'weather_code', i), w, prob, cloud),
      wind: r1(wmean(values(om, 'wind_speed_10m', i), w)),
      gust: r1(wmean(values(om, 'wind_gusts_10m', i), w)),
      dir: r1(circMean(values(om, 'wind_direction_10m', i), w)),
      cloud: r1(cloud),
      spread: temps.length > 1 ? r1(Math.max(...temps) - Math.min(...temps)) : null,
    };
  });
}

export interface Day {
  date: string; tmin: number | null; tmax: number | null; precip: number; prob: number;
  code: number; gust: number | null; confidence: 'haute' | 'moyenne' | 'faible';
}

const SEVERITY = (c: number) => (c >= 95 ? 6 : c >= 71 && c <= 86 ? 5 : c >= 61 ? 4 : c >= 51 ? 3 : c >= 45 ? 2 : c);

export function dailyFromHourly(hours: Hour[]): Day[] {
  const byDay = new Map<string, Hour[]>();
  for (const h of hours) { const d = h.time.slice(0, 10); (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(h); }
  const out: Day[] = [];
  for (const [date, hs] of byDay) {
    if (hs.length < 12) continue;
    const temps = hs.map((h) => h.temp).filter((x): x is number => x !== null);
    const day = hs.filter((h) => { const H = +h.time.slice(11, 13); return H >= 8 && H <= 20; });
    const code = day.map((h) => h.code).sort((a, b) => SEVERITY(b) - SEVERITY(a))[0] ?? 0;
    const spread = hs.map((h) => h.spread ?? 0).reduce((a, b) => a + b, 0) / hs.length;
    const gusts = hs.map((h) => h.gust).filter((x): x is number => x !== null);
    out.push({
      date,
      tmin: temps.length ? Math.round(Math.min(...temps)) : null,
      tmax: temps.length ? Math.round(Math.max(...temps)) : null,
      precip: r1(hs.reduce((a, h) => a + (h.precip ?? 0), 0)) ?? 0,
      prob: Math.max(...hs.map((h) => h.prob)),
      code,
      gust: gusts.length ? Math.round(Math.max(...gusts)) : null,
      confidence: spread < 2.5 ? 'haute' : spread < 5 ? 'moyenne' : 'faible',
    });
  }
  return out;
}

/** Température de chaque modèle à l'heure i (panneau « modèles »). */
export function perModel(om: OMResponse, i: number, w: Weights) {
  return MODELS.map((m) => {
    const t = (om.hourly[`temperature_2m_${m}`] as (number | null)[] | undefined)?.[i] ?? null;
    const p = (om.hourly[`precipitation_${m}`] as (number | null)[] | undefined)?.[i] ?? null;
    return { model: m, label: MODEL_LABEL[m], temp: r1(t), precip: r1(p), weight: w[m] ?? 0 };
  }).filter((x) => x.temp !== null);
}

// ---------- Alertes ----------

export type AlertType = 'neige' | 'orage' | 'pluie' | 'vent' | 'canicule' | 'gel' | 'sable' | 'mer' | 'feu';
export interface Alert {
  id: string; type: AlertType; level: 'jaune' | 'orange' | 'rouge';
  title: string; message: string; start: string; end: string; prob: number; value?: number;
}

const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const num = (om: OMResponse, v: string, m: Model, i: number) => {
  const x = (om.hourly[`${v}_${m}`] as (number | null)[] | undefined)?.[i];
  return x === null || x === undefined ? null : x;
};

/** Indice météo de feux de Fosberg (0-100) à partir de T (°C), HR (%) et vent (km/h). */
export function fosberg(tC: number, rh: number, windKmh: number) {
  const T = tC * 9 / 5 + 32, H = Math.max(0, Math.min(100, rh)), U = windKmh / 1.609;
  const m = H < 10 ? 0.03229 + 0.281073 * H - 0.000578 * H * T : H < 50 ? 2.22749 + 0.160107 * H - 0.01478 * T : 21.0606 + 0.005565 * H * H - 0.00035 * H * T - 0.483199 * H;
  const r = m / 30, eta = 1 - 2 * r + 1.5 * r * r - 0.5 * r * r * r;
  return Math.max(0, Math.min(100, (eta * Math.sqrt(1 + U * U)) / 0.3002));
}

const RULES: { type: AlertType; min: number; test: (om: OMResponse, m: Model, i: number) => boolean | null }[] = [
  { type: 'neige', min: 0.35, test: (om, m, i) => { const c = num(om, 'weather_code', m, i), s = num(om, 'snowfall', m, i); return c === null && s === null ? null : SNOW_CODES.has(c ?? -1) || (s ?? 0) >= 0.2; } },
  { type: 'orage', min: 0.4, test: (om, m, i) => { const c = num(om, 'weather_code', m, i); return c === null ? null : c >= 95; } },
  { type: 'pluie', min: 0.4, test: (om, m, i) => { const p = num(om, 'precipitation', m, i); return p === null ? null : p >= 7; } },
  { type: 'vent', min: 0.4, test: (om, m, i) => { const g = num(om, 'wind_gusts_10m', m, i); return g === null ? null : g >= 70; } },
  { type: 'canicule', min: 0.5, test: (om, m, i) => { const t = num(om, 'temperature_2m', m, i); return t === null ? null : t >= 42; } },
  { type: 'feu', min: 0.5, test: (om, m, i) => {
    const t = num(om, 'temperature_2m', m, i), h = num(om, 'relative_humidity_2m', m, i), w = num(om, 'wind_speed_10m', m, i);
    return t === null || h === null || w === null ? null : t >= 22 && fosberg(t, h, w) >= 50;
  } },
  { type: 'gel', min: 0.5, test: (om, m, i) => { const t = num(om, 'temperature_2m', m, i); return t === null ? null : t <= -3; } },
];

export const TITLE: Record<AlertType, string> = {
  neige: '❄️ Neige attendue', orage: '⛈️ Orages', pluie: '🌧️ Fortes pluies',
  vent: '💨 Rafales violentes', canicule: '🔥 Fortes chaleurs', gel: '🧊 Gel', sable: '🌪️ Vent de sable', mer: '🌊 Mer forte', feu: '🔥 Risque de feux de forêt',
};

export const fmt = (iso: string) => {
  const d = new Date(iso + ':00Z');
  const j = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getUTCDay()];
  return `${j} ${d.getUTCDate()} à ${iso.slice(11, 13)}h`;
};

/** Phénomènes sur les `hours` prochaines heures à partir de l'index `from`. */
export function computeAlerts(om: OMResponse, w: Weights, from: number, hours = 72): Alert[] {
  const times = om.hourly.time as string[];
  const to = Math.min(times.length, from + hours);
  const out: Alert[] = [];
  for (const r of RULES) {
    let start = -1, end = -1, peak = 0, snowTotal = 0, gustMax = 0, rainMax = 0, tExt: number | null = null;
    for (let i = from; i < to; i++) {
      let yes = 0, all = 0;
      for (const m of MODELS) {
        const t = r.test(om, m, i);
        if (t === null) continue;
        const k = w[m] ?? 0; all += k; if (t) yes += k;
      }
      const p = all ? yes / all : 0;
      if (p >= r.min) {
        if (start < 0) start = i;
        end = i; peak = Math.max(peak, p);
        const vals = (v: string) => MODELS.map((m) => num(om, v, m, i)).filter((x): x is number => x !== null);
        snowTotal += wavg(om, 'snowfall', w, i);
        gustMax = Math.max(gustMax, ...vals('wind_gusts_10m'));
        rainMax = Math.max(rainMax, wavg(om, 'precipitation', w, i));
        const tt = vals('temperature_2m');
        if (tt.length) tExt = r.type === 'gel' ? Math.min(tExt ?? 99, ...tt) : Math.max(tExt ?? -99, ...tt);
      }
    }
    if (start < 0) continue;
    const level = peak >= 0.85 ? 'rouge' : peak >= 0.6 ? 'orange' : 'jaune';
    const detail =
      r.type === 'neige' ? `jusqu'à ${Math.max(1, Math.round(snowTotal))} cm` :
      r.type === 'vent' ? `rafales jusqu'à ${Math.round(gustMax)} km/h` :
      r.type === 'pluie' ? `jusqu'à ${Math.round(rainMax)} mm/h` :
      r.type === 'canicule' ? `jusqu'à ${Math.round(tExt ?? 0)}°C` :
      r.type === 'gel' ? `jusqu'à ${Math.round(tExt ?? 0)}°C` : r.type === 'feu' ? 'chaleur, air sec et vent : évitez tout feu' : 'risque de grêle et coups de vent';
    out.push({
      id: `${r.type}-${times[start].slice(0, 10)}`,
      type: r.type, level, title: TITLE[r.type],
      message: `À partir de ${fmt(times[start])} · ${detail} · ${Math.round(peak * 100)}% des modèles`,
      start: times[start], end: times[end], prob: Math.round(peak * 100),
      value: r.type === 'neige' ? Math.max(1, Math.round(snowTotal)) : r.type === 'vent' ? Math.round(gustMax) : r.type === 'pluie' ? Math.round(rainMax) : r.type === 'orage' || r.type === 'feu' ? undefined : Math.round(tExt ?? 0),
    });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

function wavg(om: OMResponse, v: string, w: Weights, i: number) {
  let s = 0, ws = 0;
  for (const m of MODELS) { const x = num(om, v, m, i); if (x === null) continue; const k = w[m] ?? 0; s += k * x; ws += k; }
  return ws ? s / ws : 0;
}
