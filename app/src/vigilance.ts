import { shareAlert } from './card';
// Vigilance par wilaya : alertes officielles de Météo Algérie, ou niveau maximal sur 72 h calculé par DZ Météo (7 modèles).
import { baseTiles } from './theme';
import L from 'leaflet';
import { t, getLang, dayLabel } from './i18n';
import { share } from './ux';

export type VAlert = { id: string; type: string; level: 'jaune' | 'orange' | 'rouge'; start: string; end: string; prob: number; value?: number };
export type VWilaya = { code: string; name: string; name_ar: string; level: 'aucune' | 'jaune' | 'orange' | 'rouge'; alerts: VAlert[] };

const COLORS = { aucune: '#2f9e5b', jaune: '#ffd84d', orange: '#ff9a3c', rouge: '#ff4b4b' } as const;
const RANK = { aucune: 0, jaune: 1, orange: 2, rouge: 3 } as const;
const ICON: Record<string, string> = { neige: '❄️', orage: '⛈️', pluie: '🌧️', vent: '💨', canicule: '🔥', gel: '🧊', sable: '🌪️', mer: '🌊', feu: '🔥', brouillard: '🌫️', autre: '⚠️' };

let vmap: L.Map | null = null;
let geo: L.GeoJSON | null = null;
let polys: L.LayerGroup | null = null;
let shapes: any = null;

const wname = (w: VWilaya) => (getLang() === 'ar' ? w.name_ar : w.name);

function when(iso: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const di = Math.round((new Date(iso.slice(0, 10) + 'T00:00').getTime() - today.getTime()) / 864e5);
  return `${dayLabel(iso.slice(0, 10), di)} ${iso.slice(11, 13)}h`;
}

export function alertLine(a: VAlert) {
  const unit = a.type === 'neige' ? ' cm' : a.type === 'vent' ? ' km/h' : a.type === 'pluie' ? ' mm/h' : a.type === 'sable' ? ' µg/m³' : a.type === 'mer' ? ' m' : '°C';
  return `${ICON[a.type] ?? ''} ${t(('a_' + a.type) as any).replace(/^\S+\s/, '')} · ${when(a.start)} → ${a.end.slice(0, 10) === a.start.slice(0, 10) ? a.end.slice(11, 13) + 'h' : when(a.end)}${a.value !== undefined && a.value !== null ? ` · ${a.value}${unit}` : ''}`;
}

type Api = <T>(p: string) => Promise<T>;
type Focus = { lat: number; lon: number } | undefined;
/** Lieu choisi dans la barre des villes : ses alertes officielles et celles calculées par DZ Météo. */
export type Place = { name: string; lat: number; lon: number; gps?: boolean; dz: boolean; official: OnmAlert[]; own: VAlert[] };
const el = (id: string) => document.getElementById(id) as HTMLElement;

let pin: L.LayerGroup | null = null;
let shownAt = '';
let turn = 0; // un rendu lancé pour une ville précédente est abandonné

const inRing = (x: number, y: number, r: number[][]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** Wilaya qui contient le point. */
const wilayaAt = (f: Focus) => f && shapes?.features.find((x: any) => (x.geometry.type === 'Polygon' ? [x.geometry.coordinates] : x.geometry.coordinates).some((p: number[][][]) => inRing(f.lon, f.lat, p[0])));

/** La carte suit la ville choisie : wilaya entourée et repère ; toute l'Algérie si le lieu est ailleurs. */
function showPlace(focus: Focus) {
  pin?.remove(); pin = null;
  const w = wilayaAt(focus), key = focus ? `${focus.lat},${focus.lon}` : 'dz', first = !shownAt, moved = shownAt !== key;
  shownAt = key;
  if (focus) {
    pin = L.layerGroup().addTo(vmap!);
    if (w) L.geoJSON(w, { interactive: false, style: { color: '#fff', weight: 2.5, fill: false } }).addTo(pin);
    L.circleMarker([focus.lat, focus.lon], { radius: 5, color: '#fff', weight: 2, fillColor: '#2aa39c', fillOpacity: 1, interactive: false }).addTo(pin);
  }
  if (!moved) return; // même ville : on garde la vue choisie au doigt
  vmap!.invalidateSize();
  if (focus) vmap!.setView([focus.lat, focus.lon], 7, { animate: !first });
  else vmap!.fitBounds([[19, -8.7], [37.2, 12]], { animate: !first });
}

/** Fond de carte commun aux deux vues ; `level` et `popup` donnent la couleur et le contenu de chaque wilaya. */
async function paint(level: (code: string) => keyof typeof COLORS, popup: (code: string, name: string) => string, focus: Focus, extra: OnmAlert[] = []) {
  if (!shapes) shapes = await fetch('/wilayas.geojson').then((r) => r.json()).catch(() => null);
  if (!vmap) {
    vmap = L.map('vmap', { zoomControl: false, attributionControl: false, minZoom: 4, maxZoom: 9 }).setView([28.5, 2.6], 4.6);
    baseTiles().addTo(vmap);
  } else setTimeout(() => vmap!.invalidateSize(), 50);
  geo?.remove(); polys?.remove();
  if (shapes) geo = L.geoJSON(shapes, {
    style: (f: any) => { const l = level(f.properties.city_code); return { color: '#0f1a33', weight: 1, fillColor: COLORS[l], fillOpacity: l === 'aucune' ? 0.3 : 0.78 }; },
    onEachFeature: (f: any, layer) => { layer.bindPopup(() => popup(f.properties.city_code, f.properties.name ?? '')); },
  }).addTo(vmap);
  polys = L.layerGroup(extra.filter((a) => a.poly?.length).map((a) => L.polygon(a.poly!, { color: '#0f1a33', weight: 1, fillColor: COLORS[a.level], fillOpacity: 0.78 }).bindPopup(esc(a.name)))).addTo(vmap);
  showPlace(focus);
}

function legend(counts: Record<'rouge' | 'orange' | 'jaune', number>, note: string) {
  const none = Math.max(0, 58 - counts.rouge - counts.orange - counts.jaune);
  el('vsummary').innerHTML = `<div class="vlegend">${(['rouge', 'orange', 'jaune'] as const).map((k) => `<span><i style="background:${COLORS[k]}"></i>${counts[k]}</span>`).join('')}<span><i style="background:${COLORS.aucune}"></i>${none}</span></div><p class="muted small">${note}</p>`;
}

// ---------- Alertes officielles de Météo Algérie ----------
export type OnmAlert = {
  id: string; wilaya: string; name: string; name_ar: string; type: string; level: 'jaune' | 'orange' | 'rouge';
  severity: string; urgency: string; certainty: string; sent: string; onset: string; expires: string; start: string; end: string;
  event: L3; headline: L3; desc: L3; instr: L3; web: string; poly?: [number, number][];
};
type L3 = { fr?: string; en?: string; ar?: string };
type Group = OnmAlert & { all: OnmAlert[] };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const l3 = (x: L3) => (getLang() === 'ar' ? x.ar || x.fr : x.fr || x.en) || x.en || '';
const oname = (a: OnmAlert) => (getLang() === 'ar' ? a.name_ar || a.name : a.name);
export const officialTitle = (a: OnmAlert) => `${ICON[a.type] ?? '⚠️'} ${a.type === 'autre' ? l3(a.event) : t(('o_' + a.type) as any)}`;
export const isLive = (a: OnmAlert) => Date.parse(a.expires) > Date.now();
const running = (a: OnmAlert) => Date.parse(a.onset) <= Date.now();
const dur = (ms: number) => { const m = Math.max(1, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} ${t('o_days')}`; };
export const officialWhen = (a: OnmAlert) => `${when(a.start)} → ${a.end.slice(0, 10) === a.start.slice(0, 10) ? a.end.slice(11, 13) + 'h' : when(a.end)}`;
const status = (a: OnmAlert) => (running(a) ? t('o_ends', { d: dur(Date.parse(a.expires) - Date.now()) }) : t('o_starts', { d: dur(Date.parse(a.onset) - Date.now()) }));

/** Même phénomène, même niveau, mêmes heures : une seule carte pour toutes les wilayas concernées. */
function group(list: OnmAlert[]): Group[] {
  const m = new Map<string, Group>();
  for (const a of list) {
    const k = `${a.type}|${a.level}|${a.onset}|${a.expires}|${a.type === 'autre' ? a.event.fr : ''}`;
    const g = m.get(k);
    if (!g) m.set(k, { ...a, all: [a] });
    else if (!g.all.some((x) => x.name === a.name)) g.all.push(a);
  }
  return [...m.values()].sort((a, b) => RANK[b.level] - RANK[a.level] || a.onset.localeCompare(b.onset));
}

/** Bulletins successifs d'un même lieu : même phénomène, même niveau et périodes qui se suivent = une seule alerte (texte du plus récent). */
export function mergeLocal(list: OnmAlert[]): OnmAlert[] {
  const out: OnmAlert[] = [];
  for (const a of [...list].sort((x, y) => Date.parse(x.onset) - Date.parse(y.onset))) {
    const i = out.findIndex((o) => o.type === a.type && o.level === a.level && (a.type !== 'autre' || o.event.fr === a.event.fr) && Date.parse(a.onset) <= Date.parse(o.expires));
    if (i < 0) { out.push(a); continue; }
    const o = out[i], end = Date.parse(a.expires) > Date.parse(o.expires) ? a : o, txt = Date.parse(a.sent) >= Date.parse(o.sent) ? a : o;
    out[i] = { ...txt, onset: o.onset, start: o.start, expires: end.expires, end: end.end };
  }
  return out.sort((a, b) => RANK[b.level] - RANK[a.level] || Date.parse(a.onset) - Date.parse(b.onset));
}

let onm: OnmAlert[] = [];
let groups: Group[] = [];
let filter = '';
let mode: 'onm' | 'dz' = 'onm';

function card(g: Group, i: number, mine: Set<string>) {
  const names = [...g.all].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || oname(a).localeCompare(oname(b)));
  const here = names.some((a) => mine.has(a.id));
  return `<button class="ocard ol-${g.level}" data-g="${i}">
    <span class="oico">${ICON[g.type] ?? '⚠️'}</span>
    <span class="obody">
      <span class="ohead"><b>${esc(officialTitle(g).replace(/^\S+\s/, ''))}</b><span class="olv">${t(('lvl_' + g.level) as any)}</span></span>
      <span class="owhen">🕒 ${officialWhen(g)} <em class="${running(g) ? 'live' : ''}">${status(g)}</em></span>
      <span class="owil">${here ? `<mark>📍 ${esc(oname(names[0]))}</mark> ` : ''}${names.slice(here ? 1 : 0, 6).map((a) => esc(oname(a))).join(' · ')}${names.length > 6 ? ` <b>+${names.length - 6}</b>` : ''}</span>
    </span></button>`;
}

function drawOfficial(mine: Set<string>, focus: Focus, updated: number, source: string) {
  const types = [...new Set(onm.map((a) => a.type))];
  if (filter && !types.includes(filter)) filter = '';
  const list = filter ? onm.filter((a) => a.type === filter) : onm;
  groups = group(list);
  const top = new Map<string, OnmAlert['level']>();
  for (const a of list) { const k = a.wilaya || a.name; if (!top.has(k) || RANK[a.level] > RANK[top.get(k)!]) top.set(k, a.level); }
  const counts = { rouge: 0, orange: 0, jaune: 0 };
  for (const l of top.values()) counts[l]++;
  const upd = updated ? new Date(updated * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '–';
  legend(counts, `${t('o_note', { h: upd })} <a href="https://www.meteo.dz/" target="_blank" rel="noopener">${esc(source)}</a>`);
  const filters = types.length < 2 ? '' : `<div class="ofil"><button data-f="" class="${filter ? '' : 'on'}">${t('o_all')}</button>${types.map((x) => `<button data-f="${x}" class="${filter === x ? 'on' : ''}">${ICON[x] ?? '⚠️'} ${new Set(onm.filter((a) => a.type === x).map((a) => a.name)).size}</button>`).join('')}</div>`;
  const rest = groups.map((g, i) => ({ g, i }));
  const sect = (title: string, xs: typeof rest) => (xs.length ? `<h3 class="osec">${title}</h3>${xs.map(({ g, i }) => card(g, i, mine)).join('')}` : '');
  el('vlist').innerHTML = !onm.length ? `<p class="muted">✅ ${t('o_none')}</p>` : filters + sect(t('o_now'), rest.filter(({ g }) => running(g))) + sect(t('o_next'), rest.filter(({ g }) => !running(g)));
  paint((code) => top.get(code) ?? 'aucune', (code, name) => {
    const as = list.filter((a) => a.wilaya === code);
    return `<b>${code} · ${esc(as[0] ? oname(as[0]) : name)}</b><br>${as.length ? as.map((a) => `${esc(officialTitle(a))} · ${officialWhen(a)}`).join('<br>') : t('v_none_one')}`;
  }, focus, list.filter((a) => !a.wilaya));
  el('vlist').onclick = (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('[data-f]');
    if (f) { filter = f.dataset.f!; drawOfficial(mine, focus, updated, source); return; }
    const c = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
    if (c) openOfficial(groups[+c.dataset.g!]);
  };
}

const CAP: Record<string, string> = { Minor: 'c_minor', Moderate: 'c_moderate', Severe: 'c_severe', Extreme: 'c_extreme', Immediate: 'c_immediate', Expected: 'c_expected', Future: 'c_future', Past: 'c_past', Observed: 'c_observed', Likely: 'c_likely', Possible: 'c_possible', Unlikely: 'c_unlikely' };
const cap = (v: string) => (CAP[v] ? t(CAP[v] as any) : '–');

/** Fiche détaillée d'une alerte officielle. */
export function openOfficial(a: OnmAlert & { all?: OnmAlert[] }) {
  const d = el('offdlg') as HTMLDialogElement;
  const s = Date.parse(a.onset), e = Date.parse(a.expires), pct = Math.max(0, Math.min(100, ((Date.now() - s) / (e - s)) * 100));
  const all = a.all ?? [a];
  const web = /^https?:\/\//.test(a.web) ? a.web : 'https://www.meteo.dz/';
  d.innerHTML = `<div class="sheet-head"><b class="otitle">${esc(officialTitle(a))}</b><button class="x" data-x aria-label="×">×</button></div>
    <div class="oscroll">
    <div class="obadge ol-${a.level}"><span class="olv">${t('vigilance')} ${t(('lvl_' + a.level) as any)}</span> ${t('o_by')}</div>
    <div class="otime"><div><span>${when(a.start)}</span><b>${status(a)}</b><span>${when(a.end)}</span></div><i><u class="ol-${a.level}" style="width:${pct}%"></u></i><p class="muted small">${t('o_total', { d: dur(e - s) })}</p></div>
    <div class="ocap"><div><b>${cap(a.severity)}</b><span>${t('c_sev')}</span></div><div><b>${cap(a.urgency)}</b><span>${t('c_urg')}</span></div><div><b>${cap(a.certainty)}</b><span>${t('c_cert')}</span></div></div>
    ${l3(a.desc) ? `<h3>${t('o_desc')}</h3><p dir="auto">${esc(l3(a.desc))}</p>` : ''}
    ${l3(a.instr) ? `<h3>🛟 ${t('o_instr')}</h3><p dir="auto">${esc(l3(a.instr))}</p>` : ''}
    <h3>📍 ${t('o_wilayas', { n: all.length })}</h3><p>${all.map((x) => esc(oname(x))).sort().join(' · ')}</p>
    <p class="muted small">${t('o_sent', { h: new Date(a.sent).toLocaleString(getLang() === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })} · <a href="${esc(web)}" target="_blank" rel="noopener">meteo.dz</a></p>
    </div>
    <button class="wide" data-share>⤴ ${t('share')}</button>`;
  d.onclick = async (ev) => {
    const x = ev.target as HTMLElement;
    if (x === d || x.closest('[data-x]')) { d.close(); return; }
    if (x.closest('[data-share]')) {
      const txt = `${officialTitle(a)} · ${t('vigilance')} ${t(('lvl_' + a.level) as any)}\n${officialWhen(a)}\n📍 ${all.map(oname).join(', ')}\n${l3(a.instr)}\n${t('o_by')}`;
      const card = { level: a.level, badge: `${t('vigilance')} ${t(('lvl_' + a.level) as any)}`.toUpperCase(), icon: ICON[a.type] ?? '⚠️', title: officialTitle(a).replace(/^\S+\s/, ''), when: `${when(a.start)} → ${when(a.end)}`, places: all.map(oname).sort().join(', '), desc: l3(a.desc), source: `${t('o_by')} (ONM)`, rtl: getLang() === 'ar' };
      const done = await shareAlert(card as any, `${txt}\nhttps://meteo.amn-conseil.fr`).catch((e) => /cancel|abort/i.test(`${e?.name} ${e?.message}`)); // fermé par la personne : ne rien proposer d'autre
      if (done) return;
      if ((await share('DZ Météo', txt, 'https://meteo.amn-conseil.fr')) === 'copied') (x.closest('[data-share]') as HTMLElement).textContent = t('copied');
    }
  };
  if (!d.open) d.showModal();
}

/** Carte du lieu choisi, au-dessus de la carte : ses alertes, officielles ou calculées selon la vue. */
function drawLocal(p?: Place) {
  const box = el('vlocal');
  if (!p) { box.innerHTML = ''; return; }
  const off = p.dz && mode === 'onm', mine = off ? mergeLocal(p.official.filter(isLive)) : [];
  const body = off
    ? mine.map((g, i) => `<button class="ocard ol-${g.level}" data-l="${i}"><span class="oico">${ICON[g.type] ?? '⚠️'}</span><span class="obody"><span class="ohead"><b>${esc(officialTitle(g).replace(/^\S+\s/, ''))}</b><span class="olv">${t(('lvl_' + g.level) as any)}</span></span><span class="owhen">🕒 ${officialWhen(g)} <em class="${running(g) ? 'live' : ''}">${status(g)}</em></span></span></button>`).join('')
    : p.own.map((a) => `<div class="alert lvl-${a.level}"><b>${alertLine(a)}</b> <span class="lv">${t('vigilance')} ${t(('lvl_' + a.level) as any)}</span></div>`).join('');
  box.innerHTML = `<section class="card"><h2>${p.gps ? '📍 ' : ''}${esc(p.name)}</h2>${body || `<p class="muted">✅ ${t('v_none_one')}</p>`}</section>`;
  box.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-l]'); if (b) openOfficial(mine[+b.dataset.l!]); };
}

/** Onglet Vigilance : lieu choisi, puis toute l'Algérie, en vue officielle (par défaut) ou calculée. */
export async function renderVigilance(api: Api, place?: Place) {
  const focus: Focus = place?.dz ? { lat: place.lat, lon: place.lon } : undefined, mine = place?.official ?? [], me = ++turn;
  drawLocal(place);
  const seg = el('vmode');
  seg.innerHTML = `<button data-m="onm" class="${mode === 'onm' ? 'on' : ''}">🏛️ ${t('o_tab')}</button><button data-m="dz" class="${mode === 'dz' ? 'on' : ''}">📊 ${t('o_tab_dz')}</button>`;
  seg.onclick = (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m as typeof mode | undefined;
    if (m && m !== mode) { mode = m; renderVigilance(api, place).catch(() => {}); }
  };
  if (mode === 'dz') return renderComputed(api, focus, me);
  const r = await api<{ source: string; updated: number; alerts: OnmAlert[] }>('/api/onm');
  if (me !== turn) return; // ville ou vue changée pendant le chargement
  onm = r.alerts.filter(isLive);
  drawOfficial(new Set(mine.map((a) => a.id)), focus, r.updated, r.source);
}

async function renderComputed(api: Api, focus: Focus, me: number) {
  const data = await api<{ updated: number; wilayas: VWilaya[] }>('/api/vigilance?build=1');
  if (me !== turn) return;
  const byCode = new Map(data.wilayas.map((w) => [w.code, w]));
  el('vlist').onclick = null;
  await paint((code) => byCode.get(code)?.level ?? 'aucune', (code, name) => {
    const w = byCode.get(code);
    return `<b>${code} · ${w ? wname(w) : esc(name)}</b><br>${w?.alerts.length ? w.alerts.map(alertLine).join('<br>') : t('v_none_one')}`;
  }, focus);

  const active = data.wilayas.filter((w) => w.level !== 'aucune').sort((a, b) => RANK[b.level] - RANK[a.level] || a.code.localeCompare(b.code));
  const counts = { rouge: 0, orange: 0, jaune: 0 };
  for (const w of active) counts[w.level as 'jaune']++;
  const hm = data.updated ? new Date(data.updated * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '–';
  legend(counts, t('v_note', { h: hm }));
  (document.getElementById('vlist') as HTMLElement).innerHTML = !active.length ? `<p class="muted">${t('v_none')}</p>` :
    active.map((w) => `
      <div class="vrow lvl-${w.level}">
        <div class="vhead"><b>${w.code} · ${wname(w)}</b><span class="lv">${t(('lvl_' + w.level) as any)}</span></div>
        <div class="small">${w.alerts.map(alertLine).join('<br>')}</div>
      </div>`).join('');
}
