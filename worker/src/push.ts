// Alertes poussées par le serveur (modèle Firely) : zones enregistrées à la demande, arrondies à ~1 km,
// calcul une fois par cellule geohash de 5 caractères (~5 km), envoi FCM (Android) ou Web Push (site/PWA).
import type { Env } from './index';
import { b64url, geohash } from './util';
import { sendPush, type VapidKeys } from './webpush';
import { sendFcm } from './fcm';
import type { Alert } from './blend';
import { logNotif } from './admin';
import { activeOnm, inPoly, onmUpdated } from './onm';

export const MAX_ZONES = 5;
const LANGS = ['fr', 'ar', 'kab'];

// Textes des notifications (le tamazight est à faire relire par un locuteur)
const TITLES: Record<string, Record<string, string>> = {
  fr: { neige: '❄️ Neige', orage: '⛈️ Orages', pluie: '🌧️ Fortes pluies', vent: '💨 Rafales violentes', canicule: '🔥 Canicule', gel: '🧊 Gel', sable: '🌪️ Vent de sable', mer: '🌊 Mer forte', feu: '🔥 Risque de feu', brouillard: '🌫️ Brouillard', autre: '⚠️ Alerte météo' },
  ar: { neige: '❄️ ثلوج متوقعة', orage: '⛈️ عواصف رعدية', pluie: '🌧️ أمطار غزيرة', vent: '💨 رياح قوية', canicule: '🔥 حرارة شديدة', gel: '🧊 صقيع', sable: '🌪️ رياح رملية', mer: '🌊 بحر هائج', feu: '🔥 خطر الحرائق', brouillard: '🌫️ ضباب', autre: '⚠️ تنبيه جوي' },
  kab: { neige: '❄️ Adfel', orage: '⛈️ Ajajiḥ', pluie: '🌧️ Ageffur aṭas', vent: '💨 Aḍu iǧehden', canicule: '🔥 Ẓẓɣel', gel: '🧊 Agris', sable: '🌪️ Aḍu n yijdi', mer: '🌊 Lebḥer yerfa', feu: '🔥 Ugur n tmes', brouillard: '🌫️ Agu', autre: '⚠️ Alɣu' },
};
const W: Record<string, { level: Record<string, string>; from: string; to: string; lvl: string; soon: string; end: string; endBody: string }> = {
  fr: { level: { jaune: 'jaune', orange: 'orange', rouge: 'rouge' }, from: 'À partir de', to: 'jusqu’à', lvl: 'vigilance', soon: 'Dans moins de 2 h', end: 'Fin d’alerte', endBody: 'Le phénomène est terminé ou n’est plus prévu.' },
  ar: { level: { jaune: 'أصفر', orange: 'برتقالي', rouge: 'أحمر' }, from: 'ابتداءً من', to: 'إلى', lvl: 'مستوى اليقظة', soon: 'خلال أقل من ساعتين', end: 'انتهاء التنبيه', endBody: 'انتهت الظاهرة أو لم تعد متوقعة.' },
  kab: { level: { jaune: 'awraɣ', orange: 'aćinawi', rouge: 'azeggaɣ' }, from: 'Seg', to: 'ar', lvl: 'aswir', soon: 'Deg wasmel n 2 n yisragen', end: 'Taggara n walɣu', endBody: 'Yekfa neɣ ur yettwaṛǧu ara.' },
};
const day = (iso: string) => { const d = new Date(iso + ':00Z'); return `${d.getUTCDate()}/${d.getUTCMonth() + 1} ${iso.slice(11, 13)}h`; };
type Phase = 'annonce' | 'imminent' | 'fin';
function texts(a: { type: string; level: string; start: string; end: string; value?: number; official?: boolean }, lang: string, place: string, phase: Phase) {
  const w = W[lang] ?? W.fr, t = TITLES[lang] ?? TITLES.fr;
  const name = t[a.type] ?? a.type;
  if (phase === 'fin') return { title: `✅ ${w.end} · ${place}`, body: `${name.replace(/^\S+\s/, '')} · ${w.endBody}` };
  const lvl = `${w.lvl} ${w.level[a.level] ?? a.level}${a.official ? (lang === 'ar' ? ' · الأرصاد الجوية (رسمي)' : ' · officiel Météo Algérie') : ''}`, val = a.value !== undefined && a.value !== null ? ` · ${a.value}` : '';
  if (phase === 'imminent') return { title: `⏰ ${name} · ${place}`, body: `${w.soon} (${a.start.slice(11, 13)}h → ${day(a.end)}) · ${lvl}${val}` };
  return { title: `${name} · ${place}`, body: `${w.from} ${day(a.start)} ${w.to} ${day(a.end)} · ${lvl}${val}` };
}

/**
 * Pas de spam : par défaut, seulement les vigilances officielles orange et rouges de Météo Algérie.
 * « Toutes les alertes » (jaunes et calculs DZ Météo) et mer forte sont au choix de l'utilisateur.
 * Si le flux officiel est muet depuis longtemps (`stale`), notre calcul prend le relais, en rouge uniquement.
 */
export function wanted(a: { type: string; level: string; official?: boolean }, t: { all_alerts?: number; sea?: number; muted?: string | null }, stale: boolean) {
  if (a.type === 'mer') return !!t.sea; // loin de la côte, sans intérêt : toujours au choix
  if (t.muted && t.muted.split(',').includes(a.type)) return false; // phénomène refusé dans les réglages
  if (t.all_alerts) return true;
  return a.official ? a.level !== 'jaune' : stale && a.level === 'rouge';
}

/** Plusieurs phénomènes annoncés en même temps : une seule notification. */
export function grouped(items: { type: string; level: string; start: string; end: string; official?: boolean; places: string[] }[], lang: string) {
  const w = W[lang] ?? W.fr, t = TITLES[lang] ?? TITLES.fr;
  const lv = items.some((a) => a.level === 'rouge') ? 'rouge' : items.some((a) => a.level === 'orange') ? 'orange' : 'jaune';
  const places = [...new Set(items.flatMap((a) => a.places))].slice(0, 3).join(', ');
  const start = items.map((a) => a.start).sort()[0], end = items.map((a) => a.end).sort().at(-1)!;
  const off = items.every((a) => a.official) ? (lang === 'ar' ? ' · الأرصاد الجوية (رسمي)' : ' · officiel Météo Algérie') : '';
  return { title: `⚠️ ${w.lvl[0].toUpperCase()}${w.lvl.slice(1)} ${w.level[lv]} · ${places}`, body: `${items.map((a) => t[a.type] ?? a.type).join(', ')} · ${w.from} ${day(start)} ${w.to} ${day(end)}${off}` };
}

type Target = { device_id: string; kind: string; endpoint: string; p256dh: string | null; auth: string | null; lang: string; sea?: number; all_alerts?: number; muted?: string | null };
async function deliver(env: Env, keys: VapidKeys, t: Target, title: string, body: string, tag: string, urgent: boolean, k = '') {
  try {
    if (t.kind === 'fcm') {
      if (!env.FCM_SERVICE_ACCOUNT) return 0;
      return await sendFcm(env.FCM_SERVICE_ACCOUNT, t.endpoint, title, body, { type: 'alerte', k }, { urgency: urgent ? 'high' : 'normal', ttl: 6 * 3600, tag });
    }
    if (t.p256dh && t.auth) return await sendPush({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth },
      JSON.stringify({ title: `DZ Météo · ${title}`, body, tag, k }), keys, { ttl: 6 * 3600, urgency: urgent ? 'high' : 'normal', topic: tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) });
  } catch { /* réseau */ }
  return 0;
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
  sea?: boolean;
  all?: boolean;
  muted?: string[];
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
    env.DB.prepare(`INSERT INTO device (id, kind, endpoint, p256dh, auth, created, last_seen, lang, summary_hour, evening, sea, all_alerts, muted) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, last_seen = excluded.last_seen, lang = excluded.lang, summary_hour = excluded.summary_hour, evening = excluded.evening, sea = excluded.sea, all_alerts = excluded.all_alerts, muted = excluded.muted`)
      .bind(id, body.kind, endpoint, body.subscription?.keys.p256dh ?? null, body.subscription?.keys.auth ?? null, now, now, LANGS.includes(body.lang ?? '') ? body.lang : 'fr',
        Number.isInteger(body.summary?.hour) && body.summary!.hour >= 0 && body.summary!.hour <= 23 ? body.summary!.hour : -1, body.summary?.evening ? 1 : 0, body.sea ? 1 : 0, body.all ? 1 : 0,
        (Array.isArray(body.muted) ? body.muted : []).filter((x) => x in TITLES.fr && x !== 'mer').join(',')),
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
    env.DB.prepare('DELETE FROM alert_state WHERE device_id = ?').bind(id),
    env.DB.prepare('DELETE FROM device WHERE id = ?').bind(id),
  ]);
}

type AlertsFor = (lat: number, lon: number) => Promise<Alert[] & { partial?: boolean }>;

/**
 * Alertes par appareil, en 3 temps : annonce (et aggravation de niveau), rappel moins de 2 h avant le début, fin d'alerte.
 * Une seule notification par appareil et par phénomène, même si plusieurs de ses zones sont concernées.
 */
export async function runAlerts(env: Env, alertsFor: AlertsFor) {
  const { results: cells } = await env.DB.prepare(
    'SELECT z.gh5, AVG(z.lat) AS lat, AVG(z.lon) AS lon, MAX(d.all_alerts) AS al, MAX(d.sea) AS sea FROM zone z JOIN device d ON d.id = z.device_id GROUP BY z.gh5 LIMIT 400').all<{ gh5: string; lat: number; lon: number; al: number; sea: number }>();
  const keys = await vapid(env);
  const run = Math.floor(Date.now() / 1000);
  const nowLocal = new Date(Date.now() + 3600e3).toISOString().slice(0, 16); // heure d'Algérie, même format que les alertes
  const rank = (l: string) => ['jaune', 'orange', 'rouge'].indexOf(l);
  const overlap = (a: { start: string; end: string }, b: { start: string; end: string }) => a.start <= b.end && b.start <= a.end;
  const official = await activeOnm(env).catch(() => []);
  const stale = Date.now() / 1000 - (await onmUpdated(env).catch(() => 0)) > 6 * 3600; // flux officiel muet depuis 6 h
  // Alertes déjà suivies : un phénomène en cours garde son identifiant (son début « glisse » avec l'heure, et change de date à minuit)
  const known = new Map<string, { alert_id: string; type: string; start_at: string; end_at: string }[]>();
  for (const s of (await env.DB.prepare('SELECT device_id, alert_id, type, start_at, end_at FROM alert_state').all<any>()).results)
    (known.get(s.device_id) ?? known.set(s.device_id, []).get(s.device_id)!).push(s);
  // 1) regrouper par appareil : phénomène -> niveau max, période la plus large, zones concernées
  type Item = Alert & { places: string[]; official?: boolean };
  const per = new Map<string, { t: Target; alerts: Item[] }>();
  let failed = 0;
  for (const c of cells) {
    // notre calcul (7 modèles) ne sert qu'aux appareils qui l'ont demandé, ou en secours de l'officiel
    const model: Alert[] & { partial?: boolean } = !c.al && !c.sea && !stale ? [] : await alertsFor(c.lat, c.lon).catch(() => { failed++; return [] as Alert[] & { partial?: boolean }; });
    if (model.partial) failed++; // source de secours : pas de fin d'alerte sur sa seule foi
    const off = official.filter((o) => o.poly && o.poly.length > 2 && inPoly(c.lat, c.lon, o.poly))
      .map((o) => ({ id: '', type: o.type, level: o.level, title: '', message: '', start: o.start, end: o.end, prob: 100, official: true }) as unknown as Item);
    const alerts: (Alert & { official?: boolean })[] = [...off, ...model]; // l'officiel d'abord : il prime sur notre calcul
    if (!alerts.length) continue;
    const { results: targets } = await env.DB.prepare(
      `SELECT z.device_id, z.name, d.kind, d.endpoint, d.p256dh, d.auth, d.lang, d.sea, d.all_alerts, d.muted
       FROM zone z JOIN device d ON d.id = z.device_id WHERE z.gh5 = ?`).bind(c.gh5).all<Target & { name: string }>();
    for (const t of targets) {
      const e = per.get(t.device_id) ?? { t, alerts: [] };
      per.set(t.device_id, e);
      for (const a of alerts) {
        if (!wanted(a, t, stale)) continue;
        const cur = e.alerts.find((x) => x.type === a.type && overlap(x, a));
        if (!cur) { e.alerts.push({ ...a, places: [t.name] }); continue; }
        if (cur.official && !a.official) continue; // même phénomène déjà annoncé par Météo Algérie
        if (a.official) cur.official = true;
        if (!cur.places.includes(t.name)) cur.places.push(t.name);
        if (rank(a.level) > rank(cur.level)) { cur.level = a.level; cur.value = a.value; }
        if (a.start < cur.start) cur.start = a.start;
        if (a.end > cur.end) cur.end = a.end;
      }
    }
  }
  for (const [dev, e] of per) {
    const used = new Set<string>();
    for (const a of e.alerts) {
      const k = (known.get(dev) ?? []).find((x) => x.type === a.type && !used.has(x.alert_id) && overlap({ start: x.start_at, end: x.end_at }, a));
      if (k && k.start_at < a.start) a.start = k.start_at;
      a.id = k?.alert_id ?? `${a.type}-${a.start.slice(0, 10)}`;
      if (used.has(a.id)) a.id = `${a.type}-${a.start}`;
      used.add(a.id);
    }
  }
  let sent = 0, dead = 0;
  const send = async (t: Target, key: string, phase: Phase, a: { type: string; level: string; start: string; end: string; value?: number; official?: boolean }, place: string) => {
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO sent (device_id, alert_key, sent_at) VALUES (?,?,?)').bind(t.device_id, key, run).run();
    if (!ins.meta.changes) return false; // déjà envoyé
    const { title, body } = texts(a, t.lang, place, phase);
    const status = await deliver(env, keys, t, title, body, a.type + '-' + a.start.slice(0, 10), phase !== 'fin' && a.level !== 'jaune', a.type);
    await logNotif(env, phase === 'annonce' ? 'alerte' : phase, a.type, a.level, status, t.device_id);
    if (status === 200 || status === 201) sent++;
    else if (status === 404 || status === 410) { dead++; await unregister(env, t.device_id); }
    else await env.DB.prepare('DELETE FROM sent WHERE device_id = ? AND alert_key = ?').bind(t.device_id, key).run(); // réessai au prochain passage
    return true;
  };
  // 2) annonces (regroupées) et rappels
  for (const { t, alerts } of per.values()) {
    const fresh: Item[] = [], keysNew: string[] = [];
    for (const a of alerts) {
      const place = a.places.slice(0, 3).join(', ');
      await env.DB.prepare(`INSERT INTO alert_state (device_id, alert_id, type, level, place, start_at, end_at, seen) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(device_id, alert_id) DO UPDATE SET level = excluded.level, place = excluded.place, start_at = excluded.start_at, end_at = excluded.end_at, seen = excluded.seen`)
        .bind(t.device_id, a.id, a.type, a.level, place, a.start, a.end, run).run();
      if (a.end <= nowLocal) continue;
      const key = `${a.id}:${a.level}`;
      const ins = await env.DB.prepare('INSERT OR IGNORE INTO sent (device_id, alert_key, sent_at) VALUES (?,?,?)').bind(t.device_id, key, run).run();
      if (ins.meta.changes) { fresh.push(a); keysNew.push(key); continue; }
      const mins = (Date.parse(a.start + ':00Z') - Date.parse(nowLocal + ':00Z')) / 60e3;
      if ((t.all_alerts || a.level === 'rouge') && mins > 0 && mins <= 120) await send(t, `${a.id}:imminent`, 'imminent', a, place);
    }
    if (!fresh.length) continue;
    const one = fresh.length === 1 ? fresh[0] : null, lv = fresh.some((a) => a.level === 'rouge') ? 'rouge' : fresh.some((a) => a.level === 'orange') ? 'orange' : 'jaune';
    const m = one ? texts(one, t.lang, one.places.slice(0, 3).join(', '), 'annonce') : grouped(fresh, t.lang);
    const status = await deliver(env, keys, t, m.title, m.body, one ? one.type + '-' + one.start.slice(0, 10) : 'vigilance-' + nowLocal.slice(0, 13), lv !== 'jaune', fresh.map((a) => a.type).join('+'));
    await logNotif(env, 'alerte', fresh.map((a) => a.type).join('+'), lv, status, t.device_id);
    if (status === 200 || status === 201) {
      sent++;
      // niveau déjà annoncé plus haut : pas de nouvelle annonce si la vigilance redescend
      for (const a of fresh) for (const l of ['jaune', 'orange'].slice(0, rank(a.level)))
        await env.DB.prepare('INSERT OR IGNORE INTO sent (device_id, alert_key, sent_at) VALUES (?,?,?)').bind(t.device_id, `${a.id}:${l}`, run).run();
    } else if (status === 404 || status === 410) { dead++; await unregister(env, t.device_id); }
    else for (const k of keysNew) await env.DB.prepare('DELETE FROM sent WHERE device_id = ? AND alert_key = ?').bind(t.device_id, k).run(); // réessai au prochain passage
  }
  // (si une prévision n'a pas pu être calculée, on n'annonce pas de fin sur la seule absence d'alerte)
  // 3) fins d'alerte : annoncées, plus prévues (ou terminées), jamais en jaune seul
  const { results: gone } = await env.DB.prepare(
    `SELECT s.*, d.kind, d.endpoint, d.p256dh, d.auth, d.lang, d.all_alerts FROM alert_state s JOIN device d ON d.id = s.device_id
     WHERE (s.seen < ? AND ? = 0) OR s.end_at <= ?`).bind(run, failed, nowLocal).all<any>();
  for (const g of gone) {
    if (g.all_alerts && g.level !== 'jaune' && g.start_at <= nowLocal) // en mode « toutes les alertes », et si le phénomène avait commencé
      await send(g, `${g.alert_id}:fin`, 'fin', { type: g.type, level: g.level, start: g.start_at, end: g.end_at }, g.place);
    await env.DB.prepare('DELETE FROM alert_state WHERE device_id = ? AND alert_id = ?').bind(g.device_id, g.alert_id).run();
  }
  await env.DB.prepare('DELETE FROM sent WHERE sent_at < ?').bind(run - 7 * 86400).run();
  return { cells: cells.length, devices: per.size, sent, dead, ended: gone.length };
}

/** Envoi d'une notification à un appareil (FCM ou Web Push). Renvoie le code HTTP. */
export async function sendTo(env: Env, t: { kind: string; endpoint: string; p256dh: string | null; auth: string | null }, title: string, body: string, tag: string) {
  if (t.kind === 'fcm') {
    if (!env.FCM_SERVICE_ACCOUNT) return 0;
    return sendFcm(env.FCM_SERVICE_ACCOUNT, t.endpoint, title, body, { type: 'resume', k: 'resume' }, { urgency: 'normal', ttl: 3 * 3600, tag });
  }
  if (!t.p256dh || !t.auth) return 0;
  return sendPush({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth }, JSON.stringify({ title, body, tag, k: 'resume' }), await vapid(env), { ttl: 3 * 3600, urgency: 'normal', topic: tag.slice(0, 32) });
}

/** Résumé du matin (heure choisie) et de la veille au soir (20 h) pour la première zone de chaque appareil. */
/** Notification touchée : simple compteur par jour et par type, sans identifiant d'appareil. */
export async function opened(env: Env, k: unknown) {
  const type = String(k ?? '').slice(0, 80);
  if (type !== 'resume' && !type.split('+').every((x) => x in TITLES.fr)) return { ok: false };
  await env.DB.prepare('INSERT INTO notif_open (day, type, n) VALUES (?, ?, 1) ON CONFLICT(day, type) DO UPDATE SET n = n + 1').bind(new Date(Date.now() + 3600e3).toISOString().slice(0, 10), type).run();
  return { ok: true };
}

export const alertTitle = (type: string) => TITLES.fr[type] ?? TITLES.fr.autre;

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
