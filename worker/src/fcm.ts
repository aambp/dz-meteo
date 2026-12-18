// Notifications Firebase Cloud Messaging (API HTTP v1) — repris de Firely, simplifié pour DZ Météo.
// Les appareils Android enregistrent leur jeton FCM dans devices.push_endpoint sous la forme « fcm:<jeton> » :
// le reste du circuit (zones, file d'envoi, nettoyage des jetons morts) est commun avec Web Push.
import { b64url } from './util';

export const FCM_PREFIX = 'fcm:';
const enc = new TextEncoder();

interface ServiceAccount { project_id: string; client_email: string; private_key: string; token_uri?: string }
let cached: { key: string; token: string; exp: number } | null = null;

function parseAccount(json: string): ServiceAccount {
  const sa = JSON.parse(json) as ServiceAccount;
  if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error('FCM_SERVICE_ACCOUNT incomplet');
  return sa;
}

function pemToDer(pem: string): ArrayBuffer {
  const b = atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}

/** Jeton d'accès OAuth2 (JWT signé RS256 par le compte de service), gardé en mémoire ~55 min. */
async function accessToken(sa: ServiceAccount, fetcher: typeof fetch): Promise<string> {
  const nowS = Math.floor(Date.now() / 1000);
  if (cached && cached.key === sa.client_email && cached.exp > nowS + 60) return cached.token;
  const header = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(enc.encode(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: sa.token_uri || 'https://oauth2.googleapis.com/token', iat: nowS, exp: nowS + 3600,
  })));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${header}.${claims}`)));
  const res = await fetcher(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${header}.${claims}.${sig}`,
  });
  if (!res.ok) throw new Error(`FCM oauth ${res.status}`);
  const j = await res.json<{ access_token: string; expires_in: number }>();
  cached = { key: sa.client_email, token: j.access_token, exp: nowS + Math.min(j.expires_in || 3600, 3300) };
  return j.access_token;
}


export interface FcmOpts { urgency: 'normal' | 'high'; ttl: number; tag?: string }

/** Envoie une notification. 201 envoyé, 410 jeton mort (à effacer), autre code = échec temporaire. */
export async function sendFcm(accountJson: string, token: string, title: string, body: string, data: Record<string, string>, o: FcmOpts): Promise<number> {
  const sa = parseAccount(accountJson);
  const auth = await accessToken(sa, fetch);
  const message = {
    token,
    notification: { title, body },
    data,
    android: {
      priority: o.urgency === 'high' ? 'HIGH' : 'NORMAL',
      ttl: `${o.ttl}s`,
      ...(o.tag ? { collapse_key: o.tag.slice(0, 64) } : {}),
      notification: {
        channel_id: 'alertes',
        tag: o.tag ?? '',
        color: '#2aa39c',
        icon: 'ic_stat_meteo',
        default_sound: true,
        default_vibrate_timings: true,
        notification_priority: 'PRIORITY_HIGH',
        visibility: 'PUBLIC',
      },
    },
  };
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  if (res.ok) return 201;
  const txt = await res.text().catch(() => '');
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(txt)) return 410;
  if (res.status === 400 && /INVALID_ARGUMENT/.test(txt) && /token/i.test(txt)) return 410;
  if (res.status === 401) cached = null;
  return res.status;
}
