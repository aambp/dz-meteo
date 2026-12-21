// Alertes poussées par le serveur (modèle Firely) : zones enregistrées à la demande, arrondies à ~1 km,
// calcul une fois par cellule geohash de 5 caractères (~5 km), envoi FCM (Android) ou Web Push (site/PWA).
import type { Env } from './index';
import { b64url, geohash } from './util';
import { sendPush, type VapidKeys } from './webpush';
import { sendFcm } from './fcm';
import type { Alert } from './blend';
import { logNotif } from './admin';

export const MAX_ZONES = 5;
const LANGS = ['fr', 'ar', 'kab'];

// Textes des notifications (le tamazight est à faire relire par un locuteur)
const T: Record<string, { title: Record<string, string>; level: Record<string, string>; from: string; lvl: string }> = {
  ar: {
    title: { neige: '❄️ ثلوج متوقعة', orage: '⛈️ عواصف رعدية', pluie: '🌧️ أمطار غزيرة', vent: '💨 رياح قوية', canicule: '🔥 حرارة شديدة', gel: '🧊 صقيع', sable: '🌪️ رياح رملية', mer: '🌊 بحر هائج' },
    level: { jaune: 'أصفر', orange: 'برتقالي', rouge: 'أحمر' }, from: 'ابتداءً من', lvl: 'مستوى اليقظة',
  },
  kab: {
    title: { neige: '❄️ Adfel', orage: '⛈️ Ajajiḥ', pluie: '🌧️ Ageffur aṭas', vent: '💨 Aḍu iǧehden', canicule: '🔥 Ẓẓɣel', gel: '🧊 Agris', sable: '🌪️ Aḍu n yijdi', mer: '🌊 Lebḥer yerfa' },
    level: { jaune: 'awraɣ', orange: 'aćinawi', rouge: 'azeggaɣ' }, from: 'Seg', lvl: 'aswir',
  },
};
function texts(a: Alert, lang: string, place: string) {
  const t = T[lang];
  if (!t) return { title: `${a.title} · ${place}`, body: `${a.message} (vigilance ${a.level})` };
  const d = new Date(a.start + ':00Z');
  const when = `${d.getUTCDate()}/${d.getUTCMonth() + 1} ${a.start.slice(11, 13)}h`;
  return { title: `${t.title[a.type] ?? a.title} · ${place}`, body: `${t.from} ${when} · ${t.lvl} ${t.level[a.level] ?? a.level}${a.value !== undefined ? ` · ${a.value}` : ''}` };
}
const round1km = (v: number) => Math.round(v * 100) / 100;

/** Clés VAPID créées au premier besoin et gardées dans D1 (pas de secret à copier à la main). */
export async function vapid(env: Env): Promise<VapidKeys> {
  const row = await env.DB.prepare("SELECT v FROM config WHERE k = 'vapid'").first<{ v: string }>();
  if (row) return { ...JSON.parse(row.v), subject: 'mailto:contact@amn-conseil.fr' };
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const keys = { publicKey: b64url(raw), privateKey: jwk.d! };
  await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(keys)).run();
  return vapid(env); // relit la valeur gagnante en cas de course
}

interface ZoneIn { slot: string; name: string; lat: number; lon: number }
interface RegisterIn {
  id?: string;
  kind: 'fcm' | 'web';
  token?: string;                                  // FCM
  subscription?: { endpoint: string; keys: { p256dh: string; auth: string } }; // Web Push
  zones: ZoneIn[];
  lang?: string;
  summary?: { hour: number; evening: boolean };
}

/** Enregistre ou met à jour un appareil et remplace ses zones. Renvoie son identifiant. */
export async function register(env: Env, body: RegisterIn) {
  const endpoint = body.kind === 'fcm' ? body.token : body.subscription?.endpoint;
  if (!endpoint || endpoint.length > 1000) throw new Error('jeton ou abonnement manquant');
  const zones = (body.zones ?? [])
    .filter((z) => Number.isFinite(z.lat) && Number.isFinite(z.lon) && z.lat > 18 && z.lat < 38 && z.lon > -9 && z.lon < 12.5) // Algérie
    .slice(0, MAX_ZONES);
  const now = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare('SELECT id FROM device WHERE endpoint = ? OR id = ?').bind(endpoint, body.id ?? '').first<{ id: string }>();
  const id = existing?.id ?? crypto.randomUUID();
  const stmts = [
    env.DB.prepare(`INSERT INTO device (id, kind, endpoint, p256dh, auth, created, last_seen, lang, summary_hour, evening) VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, last_seen = excluded.last_seen, lang = excluded.lang, summary_hour = excluded.summary_hour, evening = excluded.evening`)
      .bind(id, body.kind, endpoint, body.subscription?.keys.p256dh ?? null, body.subscription?.keys.auth ?? null, now, now, LANGS.includes(body.lang ?? '') ? body.lang : 'fr',
        Number.isInteger(body.summary?.hour) && body.summary!.hour >= 0 && body.summary!.hour <= 23 ? body.summary!.hour : -1, body.summary?.evening ? 1 : 0),
    env.DB.prepare('DELETE FROM zone WHERE device_id = ?').bind(id),
    ...zones.map((z) => {
      const lat = round1km(z.lat), lon = round1km(z.lon);
      return env.DB.prepare('INSERT INTO zone (device_id, slot, name, lat, lon, gh5) VALUES (?,?,?,?,?,?)')
        .bind(id, String(z.slot).slice(0, 20), String(z.name).slice(0, 60), lat, lon, geohash(lat, lon, 5));
    }),
  ];
  await env.DB.batch(stmts);
  return { id, zones: zones.length };
}

export async function unregister(env: Env, id: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM zone WHERE device_id = ?').bind(id),
    env.DB.prepare('DELETE FROM sent WHERE device_id = ?').bind(id),
    env.DB.prepare('DELETE FROM device WHERE id = ?').bind(id),
  ]);
}

type AlertsFor = (lat: number, lon: number) => Promise<Alert[]>;

/** Cron : calcule les alertes par cellule et notifie chaque appareil une seule fois par alerte et niveau. */
export async function runAlerts(env: Env, alertsFor: AlertsFor) {
  const { results: cells } = await env.DB.prepare(
    'SELECT gh5, AVG(lat) AS lat, AVG(lon) AS lon FROM zone GROUP BY gh5 LIMIT 400').all<{ gh5: string; lat: number; lon: number }>();
  const keys = await vapid(env);
  let sent = 0, dead = 0;
  for (const c of cells) {
    const alerts = await alertsFor(c.lat, c.lon).catch(() => [] as Alert[]);
    if (!alerts.length) continue;
    const { results: targets } = await env.DB.prepare(
      `SELECT z.device_id, z.name, d.kind, d.endpoint, d.p256dh, d.auth, d.lang
       FROM zone z JOIN device d ON d.id = z.device_id WHERE z.gh5 = ?`).bind(c.gh5)
      .all<{ device_id: string; name: string; kind: string; endpoint: string; p256dh: string | null; auth: string | null; lang: string }>();
    for (const a of alerts) {
      const key = `${c.gh5}:${a.id}:${a.level}`;
      for (const t of targets) {
        const done = await env.DB.prepare('INSERT OR IGNORE INTO sent (device_id, alert_key, sent_at) VALUES (?,?,?)')
          .bind(t.device_id, key, Math.floor(Date.now() / 1000)).run();
        if (!done.meta.changes) continue; // déjà prévenu (autre zone de la même cellule ou passage précédent)
        const { title, body } = texts(a, t.lang, t.name);
        let status = 0;
        try {
          if (t.kind === 'fcm') {
            if (!env.FCM_SERVICE_ACCOUNT) continue;
            status = await sendFcm(env.FCM_SERVICE_ACCOUNT, t.endpoint, title, body, { type: a.type, level: a.level }, { urgency: a.level === 'jaune' ? 'normal' : 'high', ttl: 6 * 3600, tag: key });
          } else if (t.p256dh && t.auth) {
            status = await sendPush({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth },
              JSON.stringify({ title: `DZ Météo · ${title}`, body, tag: key }), keys, { ttl: 6 * 3600, urgency: 'high', topic: a.id });
          }
        } catch { status = 0; }
        await logNotif(env, 'alerte', a.type, a.level, status, t.device_id);
        if (status === 201 || status === 200) sent++;
        else if (status === 404 || status === 410) { dead++; await unregister(env, t.device_id); }
        else await env.DB.prepare('DELETE FROM sent WHERE device_id = ? AND alert_key = ?').bind(t.device_id, key).run(); // réessai au prochain passage
      }
    }
  }
  await env.DB.prepare('DELETE FROM sent WHERE sent_at < ?').bind(Math.floor(Date.now() / 1000) - 7 * 86400).run();
  return { cells: cells.length, sent, dead };
}

/** Envoi d'une notification à un appareil (FCM ou Web Push). Renvoie le code HTTP. */
export async function sendTo(env: Env, t: { kind: string; endpoint: string; p256dh: string | null; auth: string | null }, title: string, body: string, tag: string) {
  if (t.kind === 'fcm') {
    if (!env.FCM_SERVICE_ACCOUNT) return 0;
    return sendFcm(env.FCM_SERVICE_ACCOUNT, t.endpoint, title, body, { type: 'resume' }, { urgency: 'normal', ttl: 3 * 3600, tag });
  }
  if (!t.p256dh || !t.auth) return 0;
  return sendPush({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth }, JSON.stringify({ title, body, tag }), await vapid(env), { ttl: 3 * 3600, urgency: 'normal', topic: tag.slice(0, 32) });
}

/** Résumé du matin (heure choisie) et de la veille au soir (20 h) pour la première zone de chaque appareil. */
export async function runSummaries(env: Env, forFirstZone: (lat: number, lon: number) => Promise<any>, text: (lang: string, place: string, f: any, evening: boolean) => { title: string; body: string } | null) {
  const hour = new Date(Date.now() + 3600e3).getUTCHours();
  const { results } = await env.DB.prepare(
    `SELECT d.id, d.kind, d.endpoint, d.p256dh, d.auth, d.lang, d.summary_hour, d.evening,
       (SELECT name FROM zone z WHERE z.device_id = d.id ORDER BY (z.slot = 'gps') DESC, z.slot LIMIT 1) AS name,
       (SELECT lat FROM zone z WHERE z.device_id = d.id ORDER BY (z.slot = 'gps') DESC, z.slot LIMIT 1) AS lat,
       (SELECT lon FROM zone z WHERE z.device_id = d.id ORDER BY (z.slot = 'gps') DESC, z.slot LIMIT 1) AS lon
     FROM device d WHERE d.summary_hour = ? OR (d.evening = 1 AND ? = 20)`).bind(hour, hour).all<any>();
  let sent = 0;
  for (const d of results) {
    if (d.lat === null) continue;
    const evening = hour === 20 && d.evening === 1 && d.summary_hour !== 20;
    const f = await forFirstZone(d.lat, d.lon).catch(() => null);
    const m = f && text(d.lang, d.name, f, evening);
    if (!m) continue;
    const st = await sendTo(env, d, m.title, m.body, `resume-${evening ? 'soir' : 'matin'}`).catch(() => 0);
    await logNotif(env, 'resume', evening ? 'soir' : 'matin', null, st, d.id);
    if (st === 200 || st === 201) sent++;
    else if (st === 404 || st === 410) await unregister(env, d.id);
  }
  return { hour, sent };
}
