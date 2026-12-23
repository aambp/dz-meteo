// Carte de l'Algérie sur 7 jours : prévisions quotidiennes des grandes villes, sélecteur de jour, étiquettes sans chevauchement.
import L from 'leaflet';
import { dayLabel } from './i18n';

export type Tag = { name: string; lat: number; lon: number; big: string; small?: string; tip?: string };
type Week = { days: string[]; points: { name: string; lat: number; lon: number; d: { lo: number; hi: number; c: number; p: number | null }[] }[] };
let week: Week | null = null, at = 0;

export async function loadWeek(api: <T>(p: string) => Promise<T>): Promise<Week | null> {
  if (week && Date.now() - at < 3 * 3600e3) return week;
  const w = await api<Week>('/api/week').catch(() => null);
  if (w?.days?.length) { week = w; at = Date.now(); }
  return week;
}

/** Jours à choisir ; -1 = maintenant (accueil seulement). */
export function dayChips(el: HTMLElement, w: Week, sel: number, withNow: string | null, pick: (i: number) => void) {
  el.innerHTML = '';
  const add = (i: number, label: string) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.className = i === sel ? 'on' : '';
    b.onclick = () => { pick(i); el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); };
    el.append(b);
  };
  if (withNow) add(-1, withNow);
  w.days.forEach((d, i) => add(i, dayLabel(d, i)));
}

export const tagsOf = (w: Week, i: number, icon: (c: number) => string): Tag[] => w.points.filter((p) => p.d[i]).map((p) => {
  const d = p.d[i];
  return { name: p.name, lat: p.lat, lon: p.lon, big: `${icon(d.c)} ${d.hi}°`, small: `${d.lo}°`, tip: `${p.name} · ↓ ${d.lo}° ↑ ${d.hi}°${d.p === null ? '' : ` · 💧 ${d.p}%`}` };
});

/** Villes dans l'ordre d'importance ; celles qui se chevaucheraient à l'écran sont laissées de côté. */
export function placeTags(map: L.Map, group: L.LayerGroup, tags: Tag[], click?: (t: Tag) => void) {
  group.clearLayers();
  const placed: L.Point[] = [], w = tags.some((x) => x.small) ? 72 : 58;
  for (const p of tags) {
    const xy = map.latLngToContainerPoint([p.lat, p.lon]);
    if (placed.some((q) => Math.abs(q.x - xy.x) < w && Math.abs(q.y - xy.y) < 40)) continue;
    placed.push(xy);
    const el = document.createElement('div'); el.className = 'wcity';
    const b = document.createElement('b'); b.textContent = p.big;
    if (p.small) { const lo = document.createElement('small'); lo.textContent = ` ${p.small}`; b.append(lo); }
    const s = document.createElement('span'); s.textContent = p.name;
    el.append(b, s);
    const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: el, iconSize: [w, 36], iconAnchor: [w / 2, 18] }), title: p.name }).addTo(group);
    if (click) m.on('click', () => click(p)); else if (p.tip) m.bindTooltip(p.tip);
  }
}
