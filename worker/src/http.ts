// Appels JSON mis en cache par Cloudflare — les erreurs (429, 5xx) ne sont jamais mises en cache.
// Si une API Open-Meteo limite le débit, on cesse de l'appeler un court moment au lieu d'insister.
const paused = new Map<string, number>(); // hôte -> reprise (ms), par instance du Worker

export async function getJson<T>(url: string, ttl = 1800): Promise<T> {
  const host = new URL(url).host;
  if ((paused.get(host) ?? 0) > Date.now()) throw new Error(`${host} 429 (pause)`);
  const r = await fetch(url, { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '300-599': -1 } }, signal: AbortSignal.timeout(12000) } as RequestInit);
  if (!r.ok) {
    if (r.status === 429) {
      const why = await r.text().catch(() => '');
      paused.set(host, Date.now() + (/dai|month/i.test(why) ? 15 : /hour/i.test(why) ? 5 : 1) * 60e3);
      throw new Error(`${host} 429 ${why.slice(0, 120)}`);
    }
    await r.body?.cancel();
    throw new Error(`${host} ${r.status}`);
  }
  return r.json() as Promise<T>;
}
