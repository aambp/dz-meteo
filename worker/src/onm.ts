// Alertes officielles de Météo Algérie (ONM) : flux CAP 1.2 public (licence CC BY 4.0),
// référencé par l'OMM (WMO Register of Alerting Authorities).
// Chaque alerte : un polygone (la wilaya), 3 langues (fr, en, ar), gravité / urgence / certitude.
import type { Env } from './index';
import { WILAYAS } from './wilayas';

export const ONM_FEED = 'https://ametvigilance.meteo.dz/rss/rss_meteo_dz.xml';
export const ONM_SOURCE = 'Office National de la Météorologie (Météo Algérie) · CC BY 4.0';

export type Lang3 = { fr?: string; en?: string; ar?: string };
export type OnmAlert = {
  id: string; sent: string; wilaya: string; name: string; name_ar: string;
  type: string; level: 'jaune' | 'orange' | 'rouge';
  severity: string; urgency: string; certainty: string;
  onset: string; expires: string; start: string; end: string; // start/end : heure d'Algérie AAAA-MM-JJTHH:MM
  event: Lang3; headline: Lang3; desc: Lang3; instr: Lang3; web: string;
  poly?: [number, number][];
};

// ---------- XML minimal (pas de DOMParser dans les Workers) ----------
const unesc = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').trim();
const tag = (xml: string, name: string) => { const m = xml.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`)); return m ? unesc(m[1]) : ''; };
const tags = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'g'))].map((m) => m[1]);

/** Gravité CAP → niveau de vigilance (mêmes couleurs que l'ONM : modérée jaune, sévère orange, extrême rouge). */
const LEVEL: Record<string, OnmAlert['level']> = { Minor: 'jaune', Moderate: 'jaune', Severe: 'orange', Extreme: 'rouge' };

/** Phénomène (libellé anglais) → type interne de DZ Météo. */
export function eventType(en: string, fr = ''): string {
  const s = `${en} ${fr}`.toLowerCase();
  if (/snow|ice|neige|verglas/.test(s)) return 'neige';
  if (/thunder|storm(?!.*sand)|orage/.test(s) && !/sand|sable|dust/.test(s)) return 'orage';
  if (/sand|dust|sable|poussi/.test(s)) return 'sable';
  if (/rain|pluie|flood|inond/.test(s)) return 'pluie';
  if (/heat|chaleur|canicule|high temp/.test(s)) return 'canicule';
  if (/cold|froid|frost|gel/.test(s)) return 'gel';
  if (/fog|brouillard/.test(s)) return 'brouillard';
  if (/wave|sea|marine|coastal|mer|houle/.test(s)) return 'mer';
  if (/fire|feu|incendie/.test(s)) return 'feu';
  if (/wind|vent/.test(s)) return 'vent';
  return 'autre';
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const WNORM = WILAYAS.map(([code, name, ar, lat, lon]) => ({ code, name, ar, lat, lon, n: norm(name) }));
const ALIASES: Record<string, string> = { algiers: '16', alger: '16', eltarf: '36', tarf: '36', ainsalah: '53', insalah: '53', bordjbajimokhtar: '50', timimoun: '49', elmghair: '57', elmeghaier: '57', elmenia: '58', elmeniaa: '58', ouleddjellal: '51', beniabbes: '52', ingueszam: '54', inguezzam: '54', touggourt: '55', djanet: '56' };

export function inPoly(lat: number, lon: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function wilayaOf(areaFr: string, areaEn: string, poly: [number, number][]) {
  for (const a of [areaFr, areaEn]) {
    const n = norm(a);
    if (ALIASES[n]) return WNORM.find((w) => w.code === ALIASES[n])!;
    const w = WNORM.find((x) => x.n === n) ?? WNORM.find((x) => n && (x.n.includes(n) || n.includes(x.n)));
    if (w) return w;
  }
  return WNORM.find((w) => poly.length > 2 && inPoly(w.lat, w.lon, poly)) ?? null;
}

/** Heure UTC → heure d'Algérie (UTC+1, pas d'heure d'été), au format des alertes DZ Météo. */
const local = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t + 3600e3).toISOString().slice(0, 16) : ''; };

export function parseCap(xml: string): OnmAlert | null {
  const id = tag(xml, 'identifier');
  if (!id || tag(xml, 'status') !== 'Actual') return null;
  const infos = tags(xml, 'info');
  if (!infos.length) return null;
  const by: Record<string, string> = {};
  for (const inf of infos) { const l = tag(inf, 'language').slice(0, 2).toLowerCase(); by[l] = inf; }
  const base = by.fr ?? by.en ?? infos[0];
  const L3 = (name: string): Lang3 => ({ fr: by.fr ? tag(by.fr, name) : undefined, en: by.en ? tag(by.en, name) : undefined, ar: by.ar ? tag(by.ar, name) : undefined });
  const area = (inf?: string) => (inf ? tag(inf, 'areaDesc') : '');
  const polyTxt = tag(base, 'polygon');
  const poly = polyTxt.split(/\s+/).map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite))
    .map(([la, lo]) => [Math.round(la * 1000) / 1000, Math.round(lo * 1000) / 1000] as [number, number]);
  const w = wilayaOf(area(by.fr), area(by.en), poly);
  const severity = tag(base, 'severity');
  const onset = tag(base, 'onset') || tag(base, 'effective') || tag(xml, 'sent');
  const expires = tag(base, 'expires');
  return {
    id, sent: tag(xml, 'sent'), wilaya: w?.code ?? '', name: w?.name ?? area(by.fr), name_ar: w?.ar ?? area(by.ar),
    type: eventType(by.en ? tag(by.en, 'event') : '', by.fr ? tag(by.fr, 'event') : ''),
    level: LEVEL[severity] ?? 'jaune', severity, urgency: tag(base, 'urgency'), certainty: tag(base, 'certainty'),
    onset, expires, start: local(onset), end: local(expires),
    event: L3('event'), headline: L3('headline'), desc: L3('description'), instr: L3('instruction'),
    web: tag(base, 'web') || 'https://www.meteo.dz/', poly,
  };
}

/** Lit le flux, enregistre les nouvelles alertes, applique les annulations / mises à jour. */
export async function syncOnm(env: Env) {
  const r = await fetch(ONM_FEED, { headers: { 'User-Agent': 'DZMeteo/1.0 (+https://meteo.amn-conseil.fr)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`flux ONM ${r.status}`);
  const feed = await r.text();
  const links = [...new Set([...feed.matchAll(/https?:\/\/[^"'<\s]+\/CAPs\/[^"'<\s]+\.xml/g)].map((m) => m[0]))];
  const known = new Set((await env.DB.prepare('SELECT url FROM onm_seen').all<{ url: string }>()).results.map((x) => x.url));
  const todo = links.filter((u) => !known.has(u)).slice(0, 120);
  let added = 0, cancelled = 0;
  for (let i = 0; i < todo.length; i += 10) {
    const batch = todo.slice(i, i + 10);
    const xmls = await Promise.all(batch.map((u) => fetch(u, { signal: AbortSignal.timeout(10000) }).then((x) => (x.ok ? x.text() : '')).catch(() => '')));
    const stmts: D1PreparedStatement[] = [];
    batch.forEach((u, k) => {
      const xml = xmls[k];
      if (!xml) return;
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO onm_seen (url, ts) VALUES (?, ?)').bind(u, Math.floor(Date.now() / 1000)));
      const msgType = tag(xml, 'msgType');
      // Mise à jour ou annulation : les alertes référencées sont retirées
      for (const ref of tag(xml, 'references').split(/\s+/).filter(Boolean)) {
        const refId = ref.split(',')[1];
        if (refId) { stmts.push(env.DB.prepare('UPDATE onm_alert SET cancelled = 1 WHERE id = ?').bind(refId)); cancelled++; }
      }
      if (msgType === 'Cancel') return;
      const a = parseCap(xml);
      if (!a || !a.expires) return;
      const { poly, ...rest } = a;
      stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO onm_alert (id, sent, wilaya, type, level, onset, expires, data, poly, cancelled)
        VALUES (?,?,?,?,?,?,?,?,?,0)`).bind(a.id, a.sent, a.wilaya, a.type, a.level, a.onset, a.expires, JSON.stringify(rest), JSON.stringify(poly ?? [])));
      added++;
    });
    if (stmts.length) await env.DB.batch(stmts);
  }
  const now = new Date().toISOString();
  await env.DB.prepare('DELETE FROM onm_alert WHERE expires < ?').bind(new Date(Date.now() - 2 * 86400e3).toISOString()).run();
  await env.DB.prepare('DELETE FROM onm_seen WHERE ts < ?').bind(Math.floor(Date.now() / 1000) - 10 * 86400).run();
  const active = await env.DB.prepare('SELECT COUNT(*) n FROM onm_alert WHERE cancelled = 0 AND expires > ?').bind(now).first<{ n: number }>();
  await env.DB.prepare("INSERT INTO config (k, v) VALUES ('onm_sync', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(Math.floor(Date.now() / 1000))).run();
  return { feed: links.length, fetched: todo.length, added, cancelled, active: active?.n ?? 0 };
}

/** Alertes officielles en cours ou à venir (expires dans le futur). */
export async function activeOnm(env: Env, withPoly = true): Promise<OnmAlert[]> {
  const { results } = await env.DB.prepare(`SELECT data, poly FROM onm_alert WHERE cancelled = 0 AND expires > ? ORDER BY onset`)
    .bind(new Date().toISOString()).all<{ data: string; poly: string }>();
  return results.map((r) => ({ ...JSON.parse(r.data), ...(withPoly ? { poly: JSON.parse(r.poly) } : {}) }));
}

/** Alertes officielles qui couvrent un point (dans le polygone, sinon même wilaya). */
export async function onmAt(env: Env, lat: number, lon: number, wilaya?: string): Promise<OnmAlert[]> {
  const all = await activeOnm(env, true);
  return all.filter((a) => (a.poly && a.poly.length > 2 ? inPoly(lat, lon, a.poly) : !!wilaya && a.wilaya === wilaya)).map(({ poly, ...a }) => a);
}

export async function onmUpdated(env: Env) {
  const r = await env.DB.prepare("SELECT v FROM config WHERE k = 'onm_sync'").first<{ v: string }>();
  return r ? Number(r.v) : 0;
}
