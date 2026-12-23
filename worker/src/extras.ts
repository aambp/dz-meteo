// DZ Météo — agriculture, feux, santé (pollens), trajet, historique et climat, assistant, résumé quotidien.
import { getJson } from './http';
import type { Env } from './index';
import { fosberg } from './blend';

const OM = 'https://api.open-meteo.com/v1/forecast';
const AQ = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const TZ = 'Africa/Algiers';

const r1 = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
const sum = (a: (number | null)[]) => a.reduce<number>((s, x) => s + (x ?? 0), 0);
const fmt = (lat: number, lon: number) => `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`;

// ---------- Agriculture ----------
export async function agri(lat: number, lon: number) {
  const j = await getJson<any>(`${OM}?${fmt(lat, lon)}&hourly=soil_moisture_0_to_1cm,soil_moisture_3_to_9cm,soil_temperature_6cm,precipitation,wind_speed_10m,temperature_2m,relative_humidity_2m&daily=et0_fao_evapotranspiration,precipitation_sum,temperature_2m_min,temperature_2m_max,wind_speed_10m_max&past_days=7&forecast_days=7&timezone=${TZ}`, 3600);
  const d = j.daily, h = j.hourly;
  const today = d.time.findIndex((t: string) => t === new Date(Date.now() + 3600e3).toISOString().slice(0, 10));
  const past = { rain: r1(sum(d.precipitation_sum.slice(Math.max(0, today - 7), today))), et0: r1(sum(d.et0_fao_evapotranspiration.slice(Math.max(0, today - 7), today))) };
  const next = { rain: r1(sum(d.precipitation_sum.slice(today, today + 7))), et0: r1(sum(d.et0_fao_evapotranspiration.slice(today, today + 7))) };
  const balance = r1((next.rain ?? 0) - (next.et0 ?? 0));
  const hi = h.time.findIndex((t: string) => t.slice(0, 13) === new Date(Date.now() + 3600e3).toISOString().slice(0, 13));
  const soil = { surface: r1((h.soil_moisture_0_to_1cm[hi] ?? 0) * 100), root: r1((h.soil_moisture_3_to_9cm[hi] ?? 0) * 100), temp: r1(h.soil_temperature_6cm[hi]) };
  // Gel : nuits à venir sous 1 °C
  const frost = d.time.map((t: string, i: number) => ({ date: t, tmin: r1(d.temperature_2m_min[i]) })).slice(today, today + 7).filter((x: any) => (x.tmin ?? 9) <= 1);
  // Créneaux de traitement : pas de pluie dans les 6 h, vent < 15 km/h, 8 h–18 h, 10–28 °C
  const slots: string[] = [];
  for (let i = Math.max(0, hi); i < Math.min(h.time.length - 6, hi + 72) && slots.length < 6; i++) {
    const H = +h.time[i].slice(11, 13);
    if (H < 8 || H > 18) continue;
    const dry = h.precipitation.slice(i, i + 6).every((x: number) => (x ?? 0) < 0.1);
    if (dry && h.wind_speed_10m[i] < 15 && h.temperature_2m[i] >= 10 && h.temperature_2m[i] <= 28) slots.push(h.time[i]);
  }
  const days = d.time.slice(today, today + 7).map((t: string, k: number) => ({ date: t, et0: r1(d.et0_fao_evapotranspiration[today + k]), rain: r1(d.precipitation_sum[today + k]), tmin: r1(d.temperature_2m_min[today + k]), tmax: r1(d.temperature_2m_max[today + k]) }));
  return { past, next, balance, irrigate: (balance ?? 0) < -10, soil, frost, slots, days };
}

// ---------- Feux de forêt (indice de Fosberg par jour) ----------
export async function fireRisk(lat: number, lon: number) {
  const j = await getJson<any>(`${OM}?${fmt(lat, lon)}&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m&forecast_days=7&timezone=${TZ}`, 3600);
  const h = j.hourly, byDay = new Map<string, number>();
  h.time.forEach((t: string, i: number) => {
    const v = fosberg(h.temperature_2m[i], h.relative_humidity_2m[i], h.wind_speed_10m[i]);
    const d = t.slice(0, 10); byDay.set(d, Math.max(byDay.get(d) ?? 0, v));
  });
  return { days: [...byDay].map(([date, v]) => ({ date, index: Math.round(v), level: v < 25 ? 'faible' : v < 50 ? 'modéré' : v < 75 ? 'élevé' : 'très élevé' })) };
}

// ---------- Santé : pollens + chaleur ----------
export async function health(lat: number, lon: number) {
  const [a, w] = await Promise.all([
    getJson<any>(`${AQ}?${fmt(lat, lon)}&hourly=olive_pollen,grass_pollen,mugwort_pollen,birch_pollen,dust,pm10&forecast_days=2&timezone=${TZ}`, 3600).catch(() => null),
    getJson<any>(`${OM}?${fmt(lat, lon)}&daily=apparent_temperature_max,uv_index_max&forecast_days=3&timezone=${TZ}`, 3600),
  ]);
  const max = (k: string) => (a?.hourly?.[k] ? r1(Math.max(0, ...a.hourly[k].slice(0, 24).map((x: number | null) => x ?? 0))) : null);
  const level = (v: number | null, t: number[]) => (v === null ? null : v < t[0] ? 'faible' : v < t[1] ? 'modéré' : v < t[2] ? 'élevé' : 'très élevé');
  const pollen = {
    olive: { v: max('olive_pollen'), level: level(max('olive_pollen'), [10, 50, 200]) },
    grass: { v: max('grass_pollen'), level: level(max('grass_pollen'), [5, 30, 100]) },
    mugwort: { v: max('mugwort_pollen'), level: level(max('mugwort_pollen'), [5, 20, 60]) },
    birch: { v: max('birch_pollen'), level: level(max('birch_pollen'), [10, 50, 200]) },
  };
  const dust = max('dust'), pm10 = max('pm10');
  const feels = w.daily.apparent_temperature_max.map((x: number) => Math.round(x));
  return {
    pollen, dust, pm10,
    asthma: (dust ?? 0) >= 200 || (pm10 ?? 0) >= 100 ? 'élevé' : (dust ?? 0) >= 80 || (pm10 ?? 0) >= 50 ? 'modéré' : 'faible',
    heat: feels.map((f: number, i: number) => ({ date: w.daily.time[i], feels: f, level: f >= 46 ? 'danger' : f >= 40 ? 'élevé' : f >= 33 ? 'vigilance' : 'normal' })),
  };
}

// ---------- Trajet ----------
function interpolate(a: [number, number], b: [number, number], stepKm = 25) {
  const R = 6371, rad = Math.PI / 180;
  const d = 2 * R * Math.asin(Math.sqrt(Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2));
  const n = Math.max(1, Math.min(24, Math.round(d / stepKm)));
  return { km: Math.round(d * 1.25), pts: Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as [number, number]) };
}
const ROAD_KMH = 65;

/** Conditions le long du trajet pour chaque départ possible (toutes les heures sur 12 h) + meilleur départ. */
export async function route(from: [number, number], to: [number, number]) {
  const { km, pts } = interpolate(from, to);
  const j = await getJson<any>(`${OM}?latitude=${pts.map((p) => p[0].toFixed(2)).join(',')}&longitude=${pts.map((p) => p[1].toFixed(2)).join(',')}&hourly=temperature_2m,precipitation,snowfall,weather_code,wind_gusts_10m,visibility&forecast_days=2&timezone=${TZ}`, 1800);
  const arr = (Array.isArray(j) ? j : [j]).map((x: any) => ({ h: x.hourly, elev: x.elevation }));
  const times: string[] = arr[0].h.time;
  const i0 = Math.max(0, times.findIndex((t) => t.slice(0, 13) === new Date(Date.now() + 3600e3).toISOString().slice(0, 13)));
  const hours = km / ROAD_KMH;
  const plan = (dep: number) => pts.map((p, k) => {
    const i = Math.min(times.length - 1, dep + Math.round((hours * k) / (pts.length - 1)));
    const h = arr[k].h, code = h.weather_code[i], vis = h.visibility[i];
    const issues: string[] = [];
    if ((h.snowfall[i] ?? 0) > 0.1 || (code >= 71 && code <= 86 && code !== 80 && code !== 81 && code !== 82)) issues.push('neige');
    if (h.temperature_2m[i] <= 0.5 && (h.precipitation[i] ?? 0) > 0) issues.push('verglas');
    if (code >= 95) issues.push('orage');
    else if ((h.precipitation[i] ?? 0) >= 2) issues.push('forte pluie');
    else if ((h.precipitation[i] ?? 0) >= 0.2) issues.push('pluie');
    if (vis !== null && vis < 1000) issues.push('brouillard');
    if ((h.wind_gusts_10m[i] ?? 0) >= 70) issues.push('vent');
    return { lat: +p[0].toFixed(3), lon: +p[1].toFixed(3), time: times[i], elev: Math.round(arr[k].elev), temp: Math.round(h.temperature_2m[i]), code, issues };
  });
  const weight: Record<string, number> = { neige: 10, verglas: 10, orage: 6, brouillard: 5, 'forte pluie': 4, vent: 4, pluie: 1 };
  const options = Array.from({ length: 13 }, (_, k) => {
    const p = plan(i0 + k);
    return { dep: times[i0 + k], score: p.reduce((s, x) => s + x.issues.reduce((a, i) => a + (weight[i] ?? 0), 0), 0), points: p };
  });
  const best = options.reduce((b, o) => (o.score < b.score ? o : b), options[0]);
  return { km, duration: Math.round(hours * 60), now: options[0], best: { dep: best.dep, score: best.score }, options: options.map((o) => ({ dep: o.dep, score: o.score })) };
}

// ---------- Historique et climat ----------
export async function climate(lat: number, lon: number) {
  const la = (Math.round(lat * 20) / 20).toFixed(2), lo = (Math.round(lon * 20) / 20).toFixed(2); // ~5 km : la correction d’altitude compte (vallée vs montagne)
  const today = new Date(Date.now() + 3600e3);
  const end = new Date(today.getTime() - 2 * 864e5).toISOString().slice(0, 10);   // l'archive a ~2 jours de retard
  const start = new Date(today.getTime() - 9 * 864e5).toISOString().slice(0, 10);
  const [recent, normals] = await Promise.all([
    getJson<any>(`${ARCHIVE}?latitude=${la}&longitude=${lo}&start_date=${start}&end_date=${end}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=${TZ}`, 21600),
    getJson<any>(`${ARCHIVE}?latitude=${la}&longitude=${lo}&start_date=1991-01-01&end_date=2020-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=${TZ}`, 30 * 86400),
  ]);
  const md = today.toISOString().slice(5, 10);
  const same = normals.daily.time.map((t: string, i: number) => ({ t, i })).filter((x: any) => x.t.slice(5, 10) === md);
  const tx = same.map((x: any) => normals.daily.temperature_2m_max[x.i]), tn = same.map((x: any) => normals.daily.temperature_2m_min[x.i]);
  const month = today.toISOString().slice(5, 7);
  const mrain = normals.daily.time.reduce((s: number, t: string, i: number) => (t.slice(5, 7) === month ? s + (normals.daily.precipitation_sum[i] ?? 0) : s), 0) / 30;
  const avg = (a: number[]) => r1(a.reduce((s, x) => s + x, 0) / (a.length || 1));
  const iMax = tx.indexOf(Math.max(...tx)), iMin = tn.indexOf(Math.min(...tn));
  return {
    normal: { tmax: avg(tx), tmin: avg(tn), monthRain: Math.round(mrain) },
    record: { tmax: r1(tx[iMax]), tmaxYear: same[iMax]?.t.slice(0, 4), tmin: r1(tn[iMin]), tminYear: same[iMin]?.t.slice(0, 4) },
    recent: recent.daily.time.map((t: string, i: number) => ({ date: t, tmax: r1(recent.daily.temperature_2m_max[i]), tmin: r1(recent.daily.temperature_2m_min[i]), rain: r1(recent.daily.precipitation_sum[i]) })),
  };
}

// ---------- Assistant (Workers AI) ----------
export async function ask(env: Env, q: string, lang: string, f: any, place: string) {
  if (!env.AI) throw new Error('assistant indisponible');
  // Heure d'Algérie (UTC+1) ; jours nommés et temps en toutes lettres : le modèle se trompe moins qu'avec des codes
  const now = new Date(Date.now() + 3600e3).toISOString().slice(0, 16), today = now.slice(0, 10);
  const day = (iso: string) => { const n = Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(today)) / 864e5); const w = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][new Date(iso.slice(0, 10)).getUTCDay()]; return n === 0 ? `aujourd'hui (${w})` : n === 1 ? `demain (${w})` : w; };
  const official = (f.official ?? []).filter((a: any) => a.end > now);
  const compact = {
    alertes_officielles_meteo_algerie: official.map((a: any) => ({ phenomene: a.event?.fr || a.type, vigilance: a.level, de: `${day(a.start)} ${a.start.slice(11, 13)}h`, a: `${day(a.end)} ${a.end.slice(11, 13)}h` })),
    heure_actuelle: now.slice(11), lieu: place, altitude: f.location?.elevation,
    maintenant: { t: f.current?.temp, ressenti: f.current?.feels, temps: skyWord(f.current?.code), pluie_pct: f.current?.prob, vent: f.current?.wind, rafales: f.current?.gust },
    jours: (f.daily ?? []).map((d: any) => ({ jour: day(d.date), min: d.tmin, max: d.tmax, pluie_mm: d.precip, pluie_pct: d.prob, temps_dominant: skyWord(d.code), neige_cm: d.snow, rafales: d.gust, confiance: d.confidence })),
    alertes_calculees: (f.alerts ?? []).map((a: any) => ({ type: a.type, niveau: a.level, debut: `${day(a.start)} ${a.start.slice(11, 13)}h`, valeur: a.value })),
    pluie_3h: f.nowcast,
  };
  const langue = lang === 'ar' ? 'arabe' : lang === 'kab' ? 'kabyle (tamazight, écriture latine)' : 'français';
  const sys = `Tu t'appelles Izem (« lion » en kabyle) et tu es l'assistant météo de l'appli DZ Météo (Algérie). Vouvoie l'utilisateur, ton chaleureux mais direct, sans te présenter à chaque réponse. Réponds en ${langue}, en 2 à 4 phrases courtes, uniquement à partir des données JSON fournies (prévisions multi-modèles). Les alertes officielles de Météo Algérie priment toujours sur les prévisions : si une alerte porte sur le phénomène et la période demandés, commence par elle et ne dis jamais que ce phénomène est peu probable. Le temps dominant d'une journée n'exclut pas les autres phénomènes. Ne cite jamais de code, de nom de champ ni de JSON. N'emploie que des mots de la langue de réponse (en arabe, « vigilance » se dit « يقظة » : يقظة صفراء, برتقالية, حمراء). Si la question sort de la météo ou si les données ne permettent pas de répondre, dis-le simplement. Pour la sécurité (montagne, mer, route), mentionne les alertes en cours. N'invente aucun chiffre. Les données concernent uniquement ${place || 'le lieu affiché'} : cite ce lieu dans la réponse. Si la question porte sur un autre lieu, dis-le clairement et invite à reposer la question avec le nom exact du lieu.`;
  const r: any = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast' as any, {
    messages: [{ role: 'system', content: sys }, { role: 'user', content: `Données : ${JSON.stringify(compact)}\n\nQuestion : ${q.slice(0, 300)}` }],
    max_tokens: 300,
  });
  const answer = String(r?.response ?? '').trim();
  return { answer: answer + officialNote(lang, official, day) };
}

const skyWord = (c?: number) => c === undefined || c === null ? undefined : c === 0 ? 'ciel clair' : c <= 3 ? 'nuages' : c <= 48 ? 'brouillard' : c <= 57 ? 'bruine' : c <= 67 ? 'pluie' : c <= 77 ? 'neige' : c <= 82 ? 'averses' : c <= 86 ? 'averses de neige' : 'orage';

/** Garde-fou : les vigilances orange et rouges officielles figurent toujours dans la réponse, même si le modèle les oublie. */
export function officialNote(lang: string, official: any[], day: (iso: string) => string) {
  const top = official.filter((a) => a.level !== 'jaune');
  if (!top.length) return '';
  const ar = lang === 'ar', by = new Map<string, { a: any; end: string }>();
  for (const a of top) {
    const k = `${a.level}|${(ar ? a.event?.ar : a.event?.fr) || a.type}`, o = by.get(k);
    if (!o || a.end > o.end) by.set(k, { a, end: a.end });
  }
  const lv: Record<string, [string, string]> = { orange: ['orange', 'برتقالي'], rouge: ['rouge', 'أحمر'] };
  const lines = [...by].map(([k, o]) => ar
    ? `⚠️ تنبيه رسمي (${lv[o.a.level][1]}): ${k.split('|')[1]} إلى غاية ${o.end.slice(8, 10)}/${o.end.slice(5, 7)} ${o.end.slice(11, 16)}`
    : `⚠️ Vigilance ${lv[o.a.level][0]} officielle : ${k.split('|')[1]}, jusqu'à ${day(o.end).replace(/ \(.*\)/, '')} ${+o.end.slice(11, 13)}h`);
  return '\n\n' + lines.join('\n');
}

// ---------- Résumé quotidien ----------
export function summaryText(lang: string, place: string, f: any, evening: boolean) {
  const d = evening ? f.daily?.[1] : f.daily?.[0];
  if (!d) return null;
  const rainH = (f.hourly ?? []).filter((h: any) => h.time.startsWith(d.date) && h.prob >= 50).map((h: any) => +h.time.slice(11, 13));
  const al = ((f.official?.length ? f.official : f.alerts) ?? []).filter((a: any) => a.start.slice(0, 10) <= d.date && a.end.slice(0, 10) >= d.date);
  if (lang === 'ar') {
    return { title: `${evening ? 'غداً' : 'اليوم'} في ${place}: ${d.tmin}° ← ${d.tmax}°`, body: `${rainH.length ? `أمطار حوالي ${rainH[0]}:00` : 'لا أمطار متوقعة'}${al.length ? ` · ⚠ ${al.length} تنبيه` : ''}` };
  }
  if (lang === 'kab') {
    return { title: `${evening ? 'Azekka' : 'Ass-a'} di ${place} : ${d.tmin}° → ${d.tmax}°`, body: `${rainH.length ? `Ageffur ɣer ${rainH[0]}h` : 'Ulac ageffur'}${al.length ? ` · ⚠ ${al.length} n yilɣa` : ''}` };
  }
  const umbrella = rainH.length ? `pluie vers ${rainH[0]}h, prends un parapluie ☂️` : d.tmax >= 30 ? 'chaud, pense à boire 💧' : 'pas de pluie prévue';
  return { title: `${evening ? 'Demain' : "Aujourd'hui"} à ${place} : ${d.tmin}° → ${d.tmax}°`, body: `${umbrella}${al.length ? ` · ⚠ ${al.map((a: any) => a.title).join(', ')}` : ''}` };
}
