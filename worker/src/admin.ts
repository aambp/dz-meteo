// Télémétrie anonyme et tableau de bord d'administration.
// Accès protégé par Cloudflare Access : seul le domaine meteo.amn-conseil.fr est accepté (pas *.workers.dev),
// et le jeton Access est vérifié (signature, émetteur *.cloudflareaccess.com, e-mail autorisé).
import type { Env } from './index';
import { WILAYAS } from './wilayas';

export const ADMIN_EMAILS = ['aam@amn-conseil.fr', 'abdenour.amroun1@gmail.com', 'aam308cc@gmail.com'];
const HOST = 'meteo.amn-conseil.fr';

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export async function checkAdmin(req: Request): Promise<string> {
  const url = new URL(req.url);
  if (url.hostname !== HOST) throw new Error('accès refusé');
  const jwt = req.headers.get('cf-access-jwt-assertion') ?? '';
  const [h, p, sig] = jwt.split('.');
  if (!h || !p || !sig) throw new Error('connexion requise');
  const header = JSON.parse(new TextDecoder().decode(b64u(h)));
  const claims = JSON.parse(new TextDecoder().decode(b64u(p)));
  const iss = String(claims.iss ?? '');
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(iss)) throw new Error('émetteur refusé');
  const certs = await (await fetch(`${iss}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600 } } as RequestInit)).json<{ keys: any[] }>();
  const jwk = certs.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('clé inconnue');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(sig), new TextEncoder().encode(`${h}.${p}`)))) throw new Error('signature invalide');
  if (claims.exp < Date.now() / 1000) throw new Error('session expirée');
  const email = String(claims.email ?? '').toLowerCase();
  if (!ADMIN_EMAILS.includes(email)) throw new Error('compte non autorisé');
  return email;
}

const km = (a: number, b: number, c: number, d: number) => {
  const R = 6371, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
  return 2 * R * Math.asin(Math.sqrt(Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2));
};

/** Ping de l'appli à l'ouverture : identifiant aléatoire de l'appareil, plateforme, version, langue, position arrondie (~10 km). */
export async function ping(env: Env, req: Request) {
  const b = await req.json<{ device: string; platform?: string; version?: string; lang?: string; lat?: number; lon?: number; push?: boolean }>();
  const dev = String(b.device ?? '').slice(0, 64);
  if (dev.length < 8) throw new Error('appareil inconnu');
  const now = Math.floor(Date.now() / 1000);
  const lat = Number.isFinite(b.lat) ? Math.round(b.lat! * 10) / 10 : null, lon = Number.isFinite(b.lon) ? Math.round(b.lon! * 10) / 10 : null;
  let wilaya: string | null = null;
  if (lat !== null && lon !== null && lat > 18.9 && lat < 37.3 && lon > -8.8 && lon < 12) {
    wilaya = WILAYAS.map(([code, , , a, o]) => ({ code, d: km(lat, lon, a, o) })).sort((x, y) => x.d - y.d)[0].code;
  }
  const country = (req as any).cf?.country ?? null;
  const day = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO client (device, platform, version, lang, first_seen, last_seen, sessions, lat, lon, wilaya, country, push) VALUES (?,?,?,?,?,?,1,?,?,?,?,?)
      ON CONFLICT(device) DO UPDATE SET platform = excluded.platform, version = excluded.version, lang = excluded.lang, last_seen = excluded.last_seen,
      sessions = client.sessions + CASE WHEN excluded.last_seen - client.last_seen > 1800 THEN 1 ELSE 0 END,
      lat = COALESCE(excluded.lat, client.lat), lon = COALESCE(excluded.lon, client.lon), wilaya = COALESCE(excluded.wilaya, client.wilaya), country = excluded.country, push = excluded.push`)
      .bind(dev, String(b.platform ?? 'web').slice(0, 12), String(b.version ?? '').slice(0, 20), String(b.lang ?? 'fr').slice(0, 4), now, now, lat, lon, wilaya, country, b.push ? 1 : 0),
    env.DB.prepare('INSERT OR IGNORE INTO active_day (day, device) VALUES (?, ?)').bind(day, dev),
  ]);
  return { ok: true };
}

export async function logNotif(env: Env, kind: string, type: string | null, level: string | null, status: number, device: string) {
  await env.DB.prepare('INSERT INTO notif_log (ts, kind, type, level, status, device) VALUES (?,?,?,?,?,?)').bind(Math.floor(Date.now() / 1000), kind, type, level, status, device).run().catch(() => {});
}
export async function logCron(env: Env, step: string, ms: number, info: unknown) {
  await env.DB.prepare('INSERT INTO cron_log (ts, step, ms, info) VALUES (?,?,?,?)').bind(Math.floor(Date.now() / 1000), step, ms, JSON.stringify(info).slice(0, 500)).run().catch(() => {});
}

/** Statistiques du tableau de bord. */
export async function stats(env: Env) {
  const now = Math.floor(Date.now() / 1000);
  const q = (sql: string, ...b: unknown[]) => env.DB.prepare(sql).bind(...b);
  const [counts, platforms, versions, langs, wilayas, countries, dau, online, notifs, notifTypes, cron, push, zones, reports, vig, stations, scores, recent, opens] = await env.DB.batch([
    q(`SELECT (SELECT COUNT(*) FROM client) total,
       (SELECT COUNT(*) FROM client WHERE last_seen > ?) online,
       (SELECT COUNT(*) FROM client WHERE last_seen > ?) d1,
       (SELECT COUNT(*) FROM client WHERE last_seen > ?) d7,
       (SELECT COUNT(*) FROM client WHERE last_seen > ?) d30,
       (SELECT COUNT(*) FROM client WHERE first_seen > ?) new7,
       (SELECT COALESCE(SUM(sessions),0) FROM client) sessions,
       (SELECT COUNT(*) FROM client WHERE platform = 'android') android,
       (SELECT COUNT(*) FROM client WHERE platform = 'android' AND country = 'DZ') android_dz,
       (SELECT COUNT(*) FROM client WHERE platform = 'android' AND first_seen > unixepoch() - 86400) android_new1,
       (SELECT COUNT(*) FROM client WHERE platform = 'android' AND last_seen > unixepoch() - 86400) android_d1`, now - 300, now - 86400, now - 7 * 86400, now - 30 * 86400, now - 7 * 86400),
    q('SELECT platform k, COUNT(*) n FROM client WHERE last_seen > ? GROUP BY platform ORDER BY n DESC', now - 30 * 86400),
    q('SELECT version k, COUNT(*) n FROM client WHERE last_seen > ? GROUP BY version ORDER BY n DESC LIMIT 8', now - 30 * 86400),
    q('SELECT lang k, COUNT(*) n FROM client WHERE last_seen > ? GROUP BY lang ORDER BY n DESC', now - 30 * 86400),
    q('SELECT wilaya k, COUNT(*) n FROM client WHERE wilaya IS NOT NULL AND last_seen > ? GROUP BY wilaya ORDER BY n DESC', now - 30 * 86400),
    q('SELECT country k, COUNT(*) n FROM client WHERE last_seen > ? GROUP BY country ORDER BY n DESC LIMIT 10', now - 30 * 86400),
    q('SELECT day k, COUNT(*) n FROM active_day WHERE day >= ? GROUP BY day ORDER BY day', new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)),
    q('SELECT platform, version, lang, wilaya, country, lat, lon, last_seen, sessions FROM client WHERE last_seen > ? ORDER BY last_seen DESC LIMIT 100', now - 3600),
    q('SELECT kind k, SUM(status IN (200,201)) ok, COUNT(*) n FROM notif_log WHERE ts > ? GROUP BY kind', now - 7 * 86400),
    q('SELECT type k, COUNT(*) n FROM notif_log WHERE ts > ? AND kind = ? GROUP BY type ORDER BY n DESC', now - 7 * 86400, 'alerte'),
    q('SELECT step, MAX(ts) ts, AVG(ms) ms, COUNT(*) n FROM cron_log WHERE ts > ? GROUP BY step', now - 86400),
    q('SELECT kind k, COUNT(*) n, SUM(summary_hour >= 0) resume FROM device GROUP BY kind'),
    q('SELECT COUNT(*) n, COUNT(DISTINCT gh5) cells FROM zone'),
    q('SELECT kind k, COUNT(*) n FROM report WHERE ts > ? GROUP BY kind ORDER BY n DESC', now - 86400),
    q("SELECT level k, COUNT(*) n, MAX(updated) upd FROM vigilance GROUP BY level"),
    q('SELECT (SELECT COUNT(*) FROM station WHERE lat <> 0) located, (SELECT COUNT(*) FROM obs WHERE ts > ?) obs24, (SELECT MAX(ts) FROM obs) lastobs', now - 86400),
    q('SELECT model, ROUND(AVG(mae), 2) mae, SUM(n) n FROM score GROUP BY model ORDER BY mae'),
    q('SELECT ts, kind, type, level, status FROM notif_log ORDER BY ts DESC LIMIT 20'),
    q('SELECT type k, SUM(n) n FROM notif_open WHERE day >= ? GROUP BY type ORDER BY n DESC', new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)),
  ]);
  const W = new Map(WILAYAS.map(([c, n, , a, o]) => [c, { name: n, lat: a, lon: o }]));
  return {
    now, counts: counts.results[0],
    platforms: platforms.results, versions: versions.results, langs: langs.results, countries: countries.results,
    wilayas: wilayas.results.map((w: any) => ({ ...w, ...W.get(w.k) })),
    dau: dau.results, online: online.results,
    notifs: notifs.results, notifTypes: notifTypes.results, recentNotifs: recent.results, opens: opens.results,
    cron: cron.results, push: push.results, zones: zones.results[0], reports: reports.results, vigilance: vig.results,
    stations: stations.results[0], scores: scores.results,
  };
}
