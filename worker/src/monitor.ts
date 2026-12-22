// Surveillance : après chaque passage horaire, on vérifie les tâches et les sources de données.
// En cas de panne (ou de retour à la normale), notification Web Push aux abonnés du tableau de bord admin.
import type { Env } from './index';
import { sendPush } from './webpush';
import { vapid } from './push';

export type Problem = { key: string; text: string };

/** Contrôles rapides des sources externes et de la fraîcheur des données. */
export async function healthCheck(env: Env, stepErrors: Problem[]): Promise<Problem[]> {
  const out = [...stepErrors];
  const probe = async (key: string, label: string, url: string) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: 0 } } as RequestInit);
      if (!r.ok) out.push({ key, text: `${label} : erreur ${r.status}` });
    } catch (e) { out.push({ key, text: `${label} injoignable (${String((e as Error).message ?? e).slice(0, 60)})` }); }
  };
  await Promise.all([
    probe('openmeteo', 'Open-Meteo (prévisions)', 'https://api.open-meteo.com/v1/forecast?latitude=36.46&longitude=4.53&current=temperature_2m'),
    probe('marine', 'Open-Meteo Marine', 'https://marine-api.open-meteo.com/v1/marine?latitude=36.8&longitude=5.1&current=wave_height'),
    probe('air', 'Open-Meteo qualité de l’air', 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=36.46&longitude=4.53&current=dust'),
    probe('metar', 'METAR (aviationweather.gov)', 'https://aviationweather.gov/api/data/metar?ids=DAAG&format=json'),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const obs = await env.DB.prepare('SELECT COUNT(*) n FROM obs WHERE ts > ?').bind(now - 3 * 3600).first<{ n: number }>().catch(() => null);
  if (obs && obs.n === 0) out.push({ key: 'obs', text: 'Aucune observation d’aéroport reçue depuis 3 h' });
  const vig = await env.DB.prepare('SELECT MAX(updated) u FROM vigilance').first<{ u: number }>().catch(() => null);
  if (vig?.u && now - vig.u > 7 * 3600) out.push({ key: 'vigilance', text: `Carte de vigilance pas mise à jour depuis ${Math.round((now - vig.u) / 3600)} h` });
  const onm = await env.DB.prepare("SELECT v FROM config WHERE k = 'onm_sync'").first<{ v: string }>().catch(() => null);
  if (!onm || now - Number(onm.v) > 2 * 3600) out.push({ key: 'onm', text: 'Alertes officielles Météo Algérie pas mises à jour depuis plus de 2 h' });
  if (!env.FCM_SERVICE_ACCOUNT) out.push({ key: 'fcm', text: 'Clé Firebase absente : pas de notifications Android' });
  return out;
}

/** Notifie les admins si la liste des problèmes change (panne nouvelle, ou tout est rétabli). */
export async function notifyAdmins(env: Env, problems: Problem[]) {
  const sig = problems.map((p) => p.key).sort().join(',');
  const prev = await env.DB.prepare("SELECT v AS value FROM config WHERE k = 'health'").first<{ value: string }>();
  const last = prev ? JSON.parse(prev.value) as { sig: string; ts: number } : { sig: '', ts: 0 };
  const now = Math.floor(Date.now() / 1000);
  // nouveau problème, retour à la normale, ou rappel toutes les 6 h tant que ça dure
  const changed = sig !== last.sig, remind = !!sig && now - last.ts > 6 * 3600;
  if (!changed && !remind) return { notified: 0 };
  await env.DB.prepare("INSERT INTO config (k, v) VALUES ('health', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v")
    .bind(JSON.stringify({ sig, ts: now, problems })).run();
  if (!sig && !last.sig) return { notified: 0 };
  const title = sig ? `⚠️ DZ Météo : ${problems.length} problème${problems.length > 1 ? 's' : ''}` : '✅ DZ Météo : tout est rétabli';
  const body = sig ? problems.map((p) => p.text).join(' · ').slice(0, 300) : 'Les tâches et les sources de données fonctionnent de nouveau.';
  const { results } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM admin_watch').all<{ endpoint: string; p256dh: string; auth: string }>();
  const keys = await vapid(env);
  let n = 0;
  for (const w of results) {
    const st = await sendPush(w, JSON.stringify({ title, body, tag: 'admin-health', url: '/admin/' }), keys, { ttl: 12 * 3600, urgency: 'high', topic: 'admin-health' }).catch(() => 0);
    if (st === 404 || st === 410) await env.DB.prepare('DELETE FROM admin_watch WHERE endpoint = ?').bind(w.endpoint).run();
    else if (st === 200 || st === 201) n++;
  }
  return { notified: n };
}

export async function currentHealth(env: Env) {
  const r = await env.DB.prepare("SELECT v AS value FROM config WHERE k = 'health'").first<{ value: string }>();
  const watchers = await env.DB.prepare('SELECT COUNT(*) n FROM admin_watch').first<{ n: number }>();
  return { ...(r ? JSON.parse(r.value) : { sig: '', ts: 0, problems: [] }), watchers: watchers?.n ?? 0 };
}

export async function watch(env: Env, email: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  if (!sub?.endpoint?.startsWith('https://') || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error('abonnement invalide');
  await env.DB.prepare('INSERT INTO admin_watch (endpoint, p256dh, auth, email, created) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth')
    .bind(sub.endpoint, sub.keys.p256dh, sub.keys.auth, email, Math.floor(Date.now() / 1000)).run();
  const keys = await vapid(env);
  const st = await sendPush({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    JSON.stringify({ title: '✅ Alertes techniques activées', body: 'Vous serez prévenu en cas de panne de DZ Météo.', tag: 'admin-health', url: '/admin/' }), keys, { ttl: 3600, urgency: 'normal', topic: 'admin-health' }).catch(() => 0);
  return { ok: true, test: st };
}
