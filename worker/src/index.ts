// DZ Météo — API + vérification des modèles (Cloudflare Worker)
import { MODELS, VARS, OMResponse, blendHourly, dailyFromHourly, perModel, weightsFromScores, computeAlerts, MODEL_LABEL } from './blend';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  FCM_SERVICE_ACCOUNT?: string;
  APK?: R2Bucket;
  AI?: Ai;
}

import { register, unregister, runAlerts, vapid, runSummaries, alertTitle, opened } from './push';
import { ALSO, findPlace } from './where';
import { agri, fireRisk, health, route, climate, ask, summaryText } from './extras';
import { nowcastAndSun, airQuality, passes, reportPass, mapData, weekData, CITIES, PASSES, scoresNear, addReport, listReports } from './features';
import { WILAYAS } from './wilayas';
import { publishApk } from './publish';
import { ping, stats, checkAdmin, logCron } from './admin';
import { getJson } from './http';
import { keep, rescue, sunTimes, type Source } from './backup';
import { syncOnm, activeOnm, onmAt, onmUpdated, ONM_SOURCE } from './onm';
import { healthCheck, notifyAdmins, currentHealth, watch, type Problem } from './monitor';
import { beaches, marineDetail, bulletin, seaGrid, seaAlerts, BEACHES } from './marine';
import type { Alert } from './blend';

const OM = 'https://api.open-meteo.com/v1/forecast';
const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const METAR = 'https://aviationweather.gov/api/data/metar';
const TZ = 'Africa/Algiers';

const LOCAL_PLACES = [
  { name: 'Beni Zikki', lat: 36.5649, lon: 4.5053, region: 'Wilaya de Tizi Ouzou', alias: ['beni zikki', 'beni zekki', 'beni ziki', 'ath zikki', 'ait zikki', 'zikki'] },
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (data: unknown, status = 200, maxAge = 600) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}`, ...CORS },
  });

function omUrl(lat: number, lon: number, days: number, utc = false) {
  const u = new URL(OM);
  u.searchParams.set('latitude', lat.toFixed(3));
  u.searchParams.set('longitude', lon.toFixed(3));
  u.searchParams.set('hourly', VARS.join(','));
  u.searchParams.set('models', MODELS.join(','));
  u.searchParams.set('forecast_days', String(days));
  u.searchParams.set('wind_speed_unit', 'kmh');
  if (utc) { u.searchParams.set('timezone', 'GMT'); u.searchParams.set('timeformat', 'unixtime'); }
  else u.searchParams.set('timezone', TZ);
  return u.toString();
}


function km(aLat: number, aLon: number, bLat: number, bLon: number) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad, dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Poids issus de la station de référence la plus proche (≤ 80 km), sinon égaux. */
async function weightsFor(env: Env, lat: number, lon: number) {
  const { results: stations } = await env.DB.prepare('SELECT icao, name, lat, lon FROM station WHERE lat <> 0').all<{ icao: string; name: string; lat: number; lon: number }>();
  const near = stations.map((s) => ({ ...s, d: km(lat, lon, s.lat, s.lon) })).sort((a, b) => a.d - b.d)[0];
  if (!near || near.d > 150) return { station: null, weights: weightsFromScores([]) };
  const { results } = await env.DB.prepare('SELECT model, mae, n FROM score WHERE icao = ?').bind(near.icao).all<{ model: string; mae: number; n: number }>();
  return { station: { icao: near.icao, name: near.name, km: Math.round(near.d) }, weights: weightsFromScores(results) };
}

/** Fourchette de pluie du jour : cumul le plus bas et le plus haut parmi les modèles qui couvrent toute la journée. */
function rainRange(om: OMResponse, date: string) {
  const idx = (om.hourly.time as string[]).flatMap((t, i) => (t.startsWith(date) ? [i] : []));
  const sums: number[] = [];
  for (const m of Object.keys(MODEL_LABEL)) {
    const v = om.hourly[`precipitation_${m}`] as (number | null)[] | undefined;
    if (!v || !idx.length || idx.some((i) => v[i] === null || v[i] === undefined)) continue;
    sums.push(idx.reduce((a, i) => a + (v[i] as number), 0));
  }
  return sums.length > 1 ? { rmin: Math.round(Math.min(...sums) * 10) / 10, rmax: Math.round(Math.max(...sums) * 10) / 10 } : {};
}

/** Prévision brute du lieu : Open-Meteo (7 modèles), sinon une source de secours. `store` : garder la réponse pour les pannes. */
async function source(env: Env, la: number, lo: number, days: number, store = false): Promise<Source> {
  try {
    const om = await getJson<OMResponse>(omUrl(la, lo, days));
    if (store) await keep(env, la, lo, om).catch(() => {});
    return { om, mode: 'normal', at: new Date().toISOString() };
  } catch (e) { return rescue(env, la, lo, e); }
}
/** Avec une source unique, « part des modèles d'accord » n'a pas de sens : vigilance jaune au plus, sans pourcentage. */
const singleSource = (al: Alert[]) => al.map((a) => ({ ...a, level: 'jaune' as const, prob: 0, message: a.message.replace(/ · \d+% des modèles/, ' · source de secours') }));

async function forecast(env: Env, lat: number, lon: number) {
  // arrondi ~2 km pour mutualiser le cache
  const la = Math.round(lat * 50) / 50, lo = Math.round(lon * 50) / 50;
  const [{ om, mode, at }, ref] = await Promise.all([source(env, la, lo, 8, true), weightsFor(env, la, lo)]);
  const backup = mode === 'backup', station = backup ? null : ref.station, weights = backup ? { ecmwf_ifs025: 1 } : ref.weights;
  const hours = blendHourly(om, weights);
  const now = new Date(Date.now() + om.utc_offset_seconds * 1000).toISOString().slice(0, 13);
  const [extra, air, official] = await Promise.all([
    nowcastAndSun(la, lo).catch(() => null),
    airQuality(la, lo, now).catch(() => null),
    onmAt(env, lat, lon).catch(() => []),
  ]);
  const idx = Math.max(0, hours.findIndex((h) => h.time.slice(0, 13) === now));
  const today = now.slice(0, 10), days = dailyFromHourly(hours).filter((d) => d.date >= today).slice(0, 7);
  const model = computeAlerts(om, weights, idx);
  return {
    location: { lat: om.latitude, lon: om.longitude, elevation: om.elevation },
    reference: station,
    weights: Object.fromEntries(Object.entries(weights).map(([m, w]) => [MODEL_LABEL[m as keyof typeof MODEL_LABEL], w])),
    current: hours[idx],
    hourly: hours.slice(idx),
    daily: days.map((d) => ({ ...d, ...(backup ? { confidence: 'faible' as const } : {}), ...rainRange(om, d.date), sunH: extra?.sun.find((x) => x.date === d.date)?.sunH ?? null })),
    official,
    mode,
    models: perModel(om, idx, weights).map((m) => (backup ? { ...m, label: 'MET Norway' } : m)),
    alerts: [...(backup ? singleSource(model) : model), ...(air?.alerts ?? []), ...(await seaAlerts(lat, lon).catch(() => []))].sort((a, b) => a.start.localeCompare(b.start)),
    nowcast: extra?.nowcast ?? null,
    sun: extra?.sun ?? days.map((d) => sunTimes(d.date, la, lo)),
    air: air?.now ?? null,
    generated: at,
  };
}

/** Alertes seules (sans pluie dans l'heure ni soleil) : utilisé par la vigilance et les notifications. */
/** Vigilances officielles orange et rouges, une seule par phénomène (les bulletins successifs sont fusionnés), la plus grave d'abord. */
export function essential(list: { id: string; type: string; level: string; start: string; end: string }[]) {
  const by = new Map<string, { id: string; type: string; level: string; title: string; start: string; end: string }>();
  for (const a of list) {
    if (a.level === 'jaune') continue;
    const c = by.get(a.type);
    if (!c) { by.set(a.type, { id: a.id, type: a.type, level: a.level, title: alertTitle(a.type), start: a.start, end: a.end }); continue; }
    if (a.level === 'rouge') c.level = 'rouge';
    if (a.start < c.start) c.start = a.start;
    if (a.end > c.end) c.end = a.end;
  }
  return [...by.values()].sort((x, y) => Number(y.level === 'rouge') - Number(x.level === 'rouge'));
}

async function alertsAt(env: Env, lat: number, lon: number): Promise<Alert[] & { partial?: boolean }> {
  const la = Math.round(lat * 50) / 50, lo = Math.round(lon * 50) / 50;
  const [{ om, mode }, ref] = await Promise.all([source(env, la, lo, 4), weightsFor(env, la, lo)]);
  const backup = mode === 'backup', weights = backup ? { ecmwf_ifs025: 1 } : ref.weights;
  const now = new Date(Date.now() + om.utc_offset_seconds * 1000).toISOString().slice(0, 13);
  const idx = Math.max(0, (om.hourly.time as string[]).findIndex((t) => t.slice(0, 13) === now));
  const [air, sea] = await Promise.all([airQuality(la, lo, now).catch(() => null), seaAlerts(lat, lon).catch(() => [])]);
  const model = computeAlerts(om, weights, idx);
  const all = [...(backup ? singleSource(model) : model), ...(air?.alerts ?? []), ...sea].sort((a, b) => a.start.localeCompare(b.start));
  return Object.assign(all, { partial: backup || !air }); // incomplet : ne pas en déduire une fin d'alerte
}

const RANK = { aucune: 0, jaune: 1, orange: 2, rouge: 3 } as const;

/** Carte de vigilance : niveau maximal par wilaya sur 72 h, recalculé à chaque passage du cron. */
async function computeVigilance(env: Env) {
  const now = Math.floor(Date.now() / 1000);
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < WILAYAS.length; i += 8) {
    const batch = WILAYAS.slice(i, i + 8);
    const res = await Promise.all(batch.map(async ([code, , , lat, lon]) => {
      const al = await alertsAt(env, lat, lon).catch(() => null);
      if (!al || al.partial) return null; // on garde la dernière carte complète
      // wilayas côtières : mer forte d'après leur plage de référence
      if (BEACHES.some((b) => b.wilaya === code) && !al.some((a) => a.type === ('mer' as any))) al.push(...(await seaAlerts(lat, lon, code).catch(() => [])));
      return al;
    }));
    batch.forEach(([code], k) => {
      const al = res[k];
      if (!al) return;
      const level = al.reduce<keyof typeof RANK>((m, a) => (RANK[a.level] > RANK[m] ? a.level : m), 'aucune');
      const slim = al.map(({ id, type, level, start, end, prob, value }) => ({ id, type, level, start, end, prob, value }));
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO vigilance (code, level, alerts, updated) VALUES (?,?,?,?)').bind(code, level, JSON.stringify(slim), now));
    });
  }
  if (stmts.length) await env.DB.batch(stmts);
  return stmts.length;
}

// ---------- Vérification (cron horaire) ----------

async function verify(env: Env) {
  const { results: stations } = await env.DB.prepare('SELECT icao, lat, lon FROM station').all<{ icao: string; lat: number; lon: number }>();
  const located = stations.filter((s) => s.lat !== 0);
  const nowS = Math.floor(Date.now() / 1000);
  const stmts: D1PreparedStatement[] = [];

  // 1) prévisions à ~24 h d'échéance (on garde la dernière émise avec lead ≥ 24 h)
  for (const s of located) {
    const om = await getJson<OMResponse>(omUrl(s.lat, s.lon, 3, true), 600).catch(() => null);
    if (!om) continue;
    const times = om.hourly.time as unknown as number[];
    times.forEach((ts, i) => {
      const lead = Math.round((ts - nowS) / 3600);
      if (lead !== 24) return; // une échéance par passage horaire
      for (const m of MODELS) {
        const t = (om.hourly[`temperature_2m_${m}`] as (number | null)[] | undefined)?.[i];
        const p = (om.hourly[`precipitation_${m}`] as (number | null)[] | undefined)?.[i];
        if (t === null || t === undefined) continue;
        stmts.push(env.DB.prepare('INSERT OR REPLACE INTO forecast_log (icao, model, valid_ts, temp, precip, lead_h) VALUES (?,?,?,?,?,?)').bind(s.icao, m, ts, t, p ?? null, lead));
      }
    });
  }

  // 2) observations METAR
  const ids = stations.map((s) => s.icao).join(',');
  const metars = await getJson<{ icaoId: string; obsTime: number; temp: number | null; lat?: number; lon?: number; name?: string }[]>(`${METAR}?ids=${ids}&format=json&hours=3`, 300).catch(() => []);
  for (const m of metars) {
    const st = stations.find((s) => s.icao === m.icaoId);
    if (st && st.lat === 0 && m.lat && m.lon) {
      st.lat = m.lat; st.lon = m.lon;
      stmts.push(env.DB.prepare('UPDATE station SET lat = ?, lon = ?, name = COALESCE(?, name) WHERE icao = ?').bind(m.lat, m.lon, m.name?.split(',')[0] ?? null, m.icaoId));
    }
    if (m.temp === null || m.temp === undefined) continue;
    const ts = Math.round(m.obsTime / 3600) * 3600;
    stmts.push(env.DB.prepare('INSERT OR REPLACE INTO obs (icao, ts, temp) VALUES (?,?,?)').bind(m.icaoId, ts, m.temp));
  }

  // 3) scores sur 14 jours + purge > 30 jours
  const since = nowS - 14 * 86400;
  stmts.push(env.DB.prepare(
    `INSERT OR REPLACE INTO score (icao, model, mae, n, updated)
     SELECT f.icao, f.model, AVG(ABS(f.temp - o.temp)), COUNT(*), ?
     FROM forecast_log f JOIN obs o ON o.icao = f.icao AND o.ts = f.valid_ts
     WHERE f.valid_ts >= ? GROUP BY f.icao, f.model`).bind(nowS, since));
  stmts.push(env.DB.prepare('DELETE FROM forecast_log WHERE valid_ts < ?').bind(nowS - 30 * 86400));
  stmts.push(env.DB.prepare('DELETE FROM obs WHERE ts < ?').bind(nowS - 30 * 86400));
  stmts.push(env.DB.prepare('DELETE FROM report WHERE ts < ?').bind(nowS - 86400));

  for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
  return { statements: stmts.length, metars: metars.length };
}

/** Réponse sortie du cache de bord : la zone Cloudflare y impose « max-age=14400 » au navigateur ; on remet 2 min pour ne jamais figer une prévision 4 h. */
function fresh(r: Response) {
  const h = new Headers(r.headers);
  h.set('Cache-Control', 'public, max-age=120');
  for (const k of ['age', 'expires', 'cf-cache-status', 'last-modified', 'etag']) h.delete(k);
  return new Response(r.body, { status: r.status, headers: h });
}

const HOURLY = '7 * * * *'; // doit rester identique à wrangler.toml

// ---------- Routeur ----------

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    try {
      if (url.pathname === '/api/forecast' || url.pathname === '/api/widget') {
        const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json({ error: 'lat/lon requis' }, 400, 0);
        // Cache de bord (10 min) par cellule de ~2 km : évite de refusionner 7 modèles à chaque appel
        const key = new Request(`${url.origin}${url.pathname}?_c=1&lat=${(Math.round(lat * 50) / 50).toFixed(2)}&lon=${(Math.round(lon * 50) / 50).toFixed(2)}`);
        const hit = await caches.default.match(key);
        if (hit) return fresh(hit);
        const res = await (async () => {
        const f = await forecast(env, lat, lon);
        const ttl = f.mode === 'normal' ? 600 : 120; // en secours : on retente vite la source principale
        if (url.pathname === '/api/widget') {
          const d = f.daily[0];
          return json({
            temp: f.current.temp, code: f.current.code, prob: f.current.prob, tmin: d?.tmin, tmax: d?.tmax, wind: f.current.wind, time: f.current.time,
            hours: f.hourly.slice(1, 6).map((h) => ({ h: h.time.slice(11, 13), t: Math.round(h.temp ?? 0), c: h.code, p: h.prob })),
            days: f.daily.slice(0, 5).map((x) => ({ d: x.date, lo: x.tmin, hi: x.tmax, c: x.code, p: x.prob })),
            // rappel sur l'écran verrouillé et les widgets : vigilances officielles orange et rouges seulement
            alerts: essential(f.official ?? []), updated: f.generated,
            rain: f.nowcast ? { raining: f.nowcast.raining, start: f.nowcast.start, end: f.nowcast.end, max: f.nowcast.max, steps: f.nowcast.steps.slice(0, 12).map((x: { time: string; mm: number }) => ({ t: x.time.slice(11, 16), mm: x.mm })) } : null,
            sun: f.sun?.[0] ? { rise: f.sun[0].sunrise?.slice(11, 16), set: f.sun[0].sunset?.slice(11, 16) } : null,
          }, 200, ttl);
        }
        return json(f, 200, ttl);
        })();
        if (res.ok) ctx.waitUntil(caches.default.put(key, res.clone()));
        return res;
      }
      if (url.pathname === '/api/search') {
        const q = (url.searchParams.get('q') ?? '').trim();
        if (q.length < 2) return json({ results: [] });
        // Lieux absents du géocodeur
        const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-' ]+/g, ' ');
        const local = LOCAL_PLACES.filter((p) => p.alias.some((a) => a.startsWith(norm(q)))).map(({ alias, ...p }) => p);
        const g = await getJson<{ results?: { name: string; latitude: number; longitude: number; admin1?: string; admin2?: string; country_code: string }[] }>(
          `${GEO}?name=${encodeURIComponent(q)}&count=10&language=fr&countryCode=DZ`, 86400);
        return json({ results: [...local, ...(g.results ?? []).map((r) => ({ name: r.name, lat: r.latitude, lon: r.longitude, region: [r.admin2, r.admin1].filter(Boolean).join(', ') }))] }, 200, 86400);
      }
      if (url.pathname === '/api/reverse') {
        const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json({ error: 'lat/lon requis' }, 400, 0);
        const r = await getJson<{ city?: string; locality?: string; principalSubdivision?: string; countryCode?: string }>(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&localityLanguage=fr`, 86400).catch(() => ({} as any));
        const near = LOCAL_PLACES.map((p) => ({ p, d: km(lat, lon, p.lat, p.lon) })).sort((a, b) => a.d - b.d)[0];
        const name = near && near.d < 4 ? near.p.name : r.locality || r.city || 'Ma position';
        return json({ name, region: r.principalSubdivision ?? '', country: r.countryCode ?? '' }, 200, 86400);
      }
      if (url.pathname === '/api/push/key') return json({ publicKey: (await vapid(env)).publicKey, fcm: !!env.FCM_SERVICE_ACCOUNT }, 200, 3600);
      if (url.pathname === '/api/push/register' && req.method === 'POST') return json(await register(env, await req.json()), 200, 0);
      if (url.pathname === '/api/push/open' && req.method === 'POST') return json(await opened(env, (await req.json<{ k?: string }>()).k), 200, 0);
      if (url.pathname.startsWith('/api/push/') && req.method === 'DELETE') { await unregister(env, url.pathname.split('/').pop()!); return json({ ok: true }, 200, 0); }
      if (url.pathname === '/api/ping' && req.method === 'POST') return json(await ping(env, req), 200, 0);
      if (url.pathname.startsWith('/admin/api/')) {
        let email: string;
        try { email = await checkAdmin(req); } catch (e) { return json({ error: (e as Error).message }, 403, 0); }
        if (url.pathname === '/admin/api/health') return json(await currentHealth(env), 200, 0);
        if (url.pathname === '/admin/api/watch' && req.method === 'POST') return json(await watch(env, email, await req.json()), 200, 0);
        if (url.pathname === '/admin/api/watch' && req.method === 'DELETE') { const b = await req.json<{ endpoint: string }>(); await env.DB.prepare('DELETE FROM admin_watch WHERE endpoint = ?').bind(b.endpoint).run(); return json({ ok: true }, 200, 0); }
      }
      if (url.pathname === '/admin/api/stats') {
        try { const email = await checkAdmin(req); return json({ email, ...(await stats(env)) }, 200, 0); }
        catch (e) { return json({ error: (e as Error).message }, 403, 0); }
      }
      if (url.pathname === '/api/publish' && req.method === 'PUT') {
        try { return json(await publishApk(env, req), 200, 0); }
        catch (e) { return json({ error: (e as Error).message }, 403, 0); }
      }
      if (url.pathname === '/api/version') {
        const o = await env.APK?.get('version.json');
        return json(o ? await o.json() : { code: 0, name: '0', apk: null }, 200, 300);
      }
      if (url.pathname === '/dz-meteo.apk') {
        const o = await env.APK?.get('dz-meteo.apk');
        if (!o) return new Response('APK pas encore publié', { status: 404 });
        return new Response(o.body, { headers: { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename="dz-meteo.apk"', 'Cache-Control': 'no-cache' } });
      }
      if (url.pathname === '/api/map') {
        const la = url.searchParams.get('lat'), lo = url.searchParams.get('lon');
        return json(await mapData(la ? Number(la) : undefined, lo ? Number(lo) : undefined), 200, 1800);
      }
      // Alertes officielles de Météo Algérie (contour envoyé seulement si la wilaya n'est pas reconnue)
      if (url.pathname === '/api/onm') {
        const [alerts, updated] = await Promise.all([activeOnm(env), onmUpdated(env)]);
        return json({ source: ONM_SOURCE, updated, alerts: alerts.map(({ poly, ...a }) => (a.wilaya ? a : { ...a, poly })) }, 200, 120);
      }
      if (url.pathname === '/api/vigilance') {
        let { results } = await env.DB.prepare('SELECT code, level, alerts, updated FROM vigilance').all<{ code: string; level: string; alerts: string; updated: number }>();
        if (!results.length && url.searchParams.has('build')) { await computeVigilance(env); ({ results } = await env.DB.prepare('SELECT code, level, alerts, updated FROM vigilance').all()); }
        const byCode = new Map(results.map((r) => [r.code, r]));
        return json({
          updated: Math.max(0, ...results.map((r) => r.updated)),
          wilayas: WILAYAS.map(([code, name, name_ar]) => { const r = byCode.get(code); return { code, name, name_ar, level: r?.level ?? 'aucune', alerts: r ? JSON.parse(r.alerts) : [] }; }),
        }, 200, 600);
      }
      const ll = () => { const a = Number(url.searchParams.get('lat')), b = Number(url.searchParams.get('lon')); if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('lat/lon requis'); return [a, b] as const; };
      if (url.pathname === '/api/agri') { const [a, b] = ll(); return json(await agri(a, b), 200, 1800); }
      if (url.pathname === '/api/fire') { const [a, b] = ll(); return json(await fireRisk(a, b), 200, 1800); }
      if (url.pathname === '/api/health') { const [a, b] = ll(); return json(await health(a, b), 200, 1800); }
      if (url.pathname === '/api/climate') { const [a, b] = ll(); return json(await climate(a, b), 200, 21600); }
      if (url.pathname === '/api/route') {
        const p = (k: string) => (url.searchParams.get(k) ?? '').split(',').map(Number) as [number, number];
        const from = p('from'), to = p('to');
        if (from.length !== 2 || to.length !== 2 || [...from, ...to].some((x) => !Number.isFinite(x))) return json({ error: 'from/to requis' }, 400, 0);
        return json(await route(from, to), 200, 900);
      }
      if (url.pathname === '/api/week') return json(await weekData(), 200, 3600);
      if (url.pathname === '/api/ask' && req.method === 'POST') {
        const b = await req.json<{ q: string; lat?: number; lon?: number; lang?: string; place?: string }>();
        if (!b.q || b.q.length < 3) return json({ error: 'question vide' }, 400, 0);
        // limite : 20 questions par heure et par adresse IP
        const ip = req.headers.get('cf-connecting-ip') ?? 'x', hourKey = new Request(`${url.origin}/_rl/ask/${ip}/${Math.floor(Date.now() / 3600e3)}`);
        const prev = await caches.default.match(hourKey); const n = prev ? Number(await prev.text()) : 0;
        if (n >= 20) return json({ error: 'trop de questions, réessayez dans une heure' }, 429, 0);
        // Lieu cité dans la question (« à Tikjda »), sinon celui affiché dans l'appli
        const known = [...LOCAL_PLACES.flatMap((p) => p.alias.map((a) => ({ name: a, as: p.name, lat: p.lat, lon: p.lon }))), ...PASSES.map((p) => ({ ...p, as: p.name })), ...CITIES.map(([name, lat, lon]) => ({ name, as: name, lat, lon }))];
        for (const [name, as] of Object.entries(ALSO)) { const k = known.find((x) => x.as === as); if (k) known.push({ ...k, name }); }
        const said = await findPlace(b.q.slice(0, 300), known, async (name) => {
          const g = await getJson<{ results?: { name: string; latitude: number; longitude: number }[] }>(`${GEO}?name=${encodeURIComponent(name)}&count=10&language=${/[\u0621-\u064a]/.test(name) ? 'ar' : 'fr'}&countryCode=DZ`, 86400);
          return (g.results ?? []).map((r) => ({ name: r.name, lat: r.latitude, lon: r.longitude }));
        });
        const spot = said ? { name: known.find((k) => k.name === said.name)?.as ?? said.name, lat: said.lat, lon: said.lon }
          : Number.isFinite(b.lat) && Number.isFinite(b.lon) ? { name: b.place ?? '', lat: b.lat!, lon: b.lon! } : null;
        if (!spot) return json({ need: 'place' }, 200, 0); // aucune ville choisie ni citée : l'appli la demande
        ctx.waitUntil(caches.default.put(hourKey, new Response(String(n + 1), { headers: { 'Cache-Control': 'max-age=3600' } })));
        const f = await forecast(env, spot.lat, spot.lon);
        return json({ ...(await ask(env, b.q, b.lang ?? 'fr', f, spot.name)), place: spot }, 200, 0);
      }
      if (url.pathname === '/api/beaches') {
        const la = url.searchParams.get('lat'), lo = url.searchParams.get('lon');
        return json(await beaches(la ? Number(la) : undefined, lo ? Number(lo) : undefined), 200, 1800);
      }
      if (url.pathname === '/api/marine') {
        const la = Number(url.searchParams.get('lat')), lo = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(la) || !Number.isFinite(lo)) return json({ error: 'lat/lon requis' }, 400, 0);
        return json(await marineDetail(la, lo), 200, 1800);
      }
      if (url.pathname === '/api/bulletin') return json(await bulletin(), 200, 1800);
      if (url.pathname === '/api/sea-map') return json(await seaGrid(), 200, 3600);
      if (url.pathname === '/api/passes' && req.method === 'POST') {
        try { return json(await reportPass(env, await req.json()), 200, 0); } catch (e) { return json({ error: (e as Error).message }, 400, 0); }
      }
      if (url.pathname === '/api/passes') return json({ results: await passes(env) }, 200, 60);
      if (url.pathname === '/api/reports') return json(await listReports(env), 200, 60);
      if (url.pathname === '/api/report' && req.method === 'POST') {
        try { return json(await addReport(env, await req.json()), 200, 0); }
        catch (e) { return json({ error: (e as Error).message }, 400, 0); }
      }
      if (url.pathname === '/api/scores' && url.searchParams.has('lat'))
        return json(await scoresNear(env, Number(url.searchParams.get('lat')), Number(url.searchParams.get('lon')), km), 200, 600);
      if (url.pathname === '/api/scores') {
        const { results } = await env.DB.prepare('SELECT icao, model, ROUND(mae,2) AS mae, n, updated FROM score ORDER BY icao, mae').all();
        return json({ results }, 200, 300);
      }
      if (url.pathname.startsWith('/api/')) return json({ error: 'introuvable' }, 404, 0);
      if (env.ASSETS) return env.ASSETS.fetch(req);
      return new Response('DZ Météo API', { headers: CORS });
    } catch (e) {
      return json({ error: String((e as Error).message ?? e) }, 502, 0);
    }
  },

  async scheduled(c: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      const errors: Problem[] = [];
      const step = async (name: string, fn: () => Promise<unknown>) => {
        const t0 = Date.now();
        const r = await fn().catch((e) => { errors.push({ key: `step-${name}`, text: `Tâche « ${name} » en erreur : ${String(e).slice(0, 80)}` }); return { error: String(e) }; });
        await logCron(env, name, Date.now() - t0, r);
      };
      // Toutes les 15 min : alertes officielles seulement ; notifications tout de suite s'il y a du nouveau
      if (c.cron !== HOURLY) {
        let fresh = 0;
        await step('onm', async () => { const r = await syncOnm(env); fresh = r.added + r.cancelled; return r; });
        if (fresh) await step('alertes', () => runAlerts(env, (lat, lon) => alertsAt(env, lat, lon)));
        return;
      }
      await step('verification', () => verify(env));
      await step('alertes', () => runAlerts(env, (lat, lon) => alertsAt(env, lat, lon)));
      await step('resumes', () => runSummaries(env, (lat, lon) => forecast(env, lat, lon), summaryText));
      // En dernier et toutes les 3 h : 58 wilayas x 7 modèles, c'est l'essentiel du quota Open-Meteo (modèles renouvelés toutes les 6 h)
      if (new Date(c.scheduledTime).getUTCHours() % 3 === 0) await step('vigilance', () => computeVigilance(env));
      await step('surveillance', async () => { const p = await healthCheck(env, errors); return { problems: p.map((x) => x.key), ...(await notifyAdmins(env, p)) }; });
      await env.DB.prepare('DELETE FROM cron_log WHERE ts < ?').bind(Math.floor(Date.now() / 1000) - 7 * 86400).run();
      await env.DB.prepare('DELETE FROM notif_log WHERE ts < ?').bind(Math.floor(Date.now() / 1000) - 90 * 86400).run();
      await env.DB.prepare('DELETE FROM notif_open WHERE day < ?').bind(new Date(Date.now() - 395 * 864e5).toISOString().slice(0, 10)).run();
      await env.DB.prepare('DELETE FROM active_day WHERE day < ?').bind(new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10)).run();
    })());
  },
};
