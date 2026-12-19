// Publication de l'APK par GitHub Actions sans secret : la CI s'authentifie avec son jeton OIDC
// (signé par GitHub), que le Worker vérifie (signature RS256, émetteur, audience, dépôt, branche).
import type { Env } from './index';

const ISSUER = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'dz-meteo';
const REPO = 'aambp/dz-meteo';

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function verifyGithubOidc(token: string) {
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) throw new Error('jeton invalide');
  const header = JSON.parse(new TextDecoder().decode(b64u(h)));
  const claims = JSON.parse(new TextDecoder().decode(b64u(p)));
  if (header.alg !== 'RS256') throw new Error('algorithme refusé');
  const jwks = await (await fetch(`${ISSUER}/.well-known/jwks`, { cf: { cacheTtl: 3600 } } as RequestInit)).json<{ keys: JsonWebKey[] & { kid: string }[] }>();
  const jwk = (jwks.keys as any[]).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('clé inconnue');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error('signature invalide');
  const now = Date.now() / 1000;
  if (claims.iss !== ISSUER || claims.aud !== AUDIENCE) throw new Error('émetteur ou audience refusés');
  if (claims.exp < now || claims.nbf > now + 60) throw new Error('jeton expiré');
  if (claims.repository !== REPO || claims.ref !== 'refs/heads/main') throw new Error('dépôt ou branche refusés');
  return claims;
}

/** PUT /api/publish?code=&name= (corps = APK). */
export async function publishApk(env: Env, req: Request) {
  if (!env.APK) throw new Error('stockage indisponible');
  const auth = req.headers.get('authorization') ?? '';
  await verifyGithubOidc(auth.replace(/^Bearer\s+/i, ''));
  const url = new URL(req.url);
  const code = parseInt(url.searchParams.get('code') ?? '', 10);
  const name = (url.searchParams.get('name') ?? '').slice(0, 30);
  if (!Number.isFinite(code) || code <= 0 || !name) throw new Error('version manquante');
  const body = await req.arrayBuffer();
  if (body.byteLength < 100_000 || body.byteLength > 80_000_000) throw new Error('taille d’APK inattendue');
  await env.APK.put('dz-meteo.apk', body, { httpMetadata: { contentType: 'application/vnd.android.package-archive' } });
  const version = { code, name, apk: 'https://meteo.amn-conseil.fr/dz-meteo.apk', date: new Date().toISOString(), size: body.byteLength };
  await env.APK.put('version.json', JSON.stringify(version), { httpMetadata: { contentType: 'application/json' } });
  return version;
}
