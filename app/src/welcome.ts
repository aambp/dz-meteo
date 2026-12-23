// Accueil sans lieu (première ouverture, position refusée) : carte de toute l'Algérie avec les températures du moment.
import L from 'leaflet';
import { t } from './i18n';
import { baseTiles } from './theme';
import { dayChips, loadWeek, placeTags, tagsOf, type Tag } from './week';

export type Place = { name: string; lat: number; lon: number };
type Pt = { name?: string; lat: number; lon: number; t: number[]; c: number[] };
let map: L.Map | null = null;
let marks: L.LayerGroup | null = null;
let points: Pt[] = [];
let now = 0;
let loadedAt = 0;
let week: Awaited<ReturnType<typeof loadWeek>> = null, day = -1; // -1 : maintenant

export async function showWelcome(o: { api: <T>(p: string) => Promise<T>; icon: (code: number) => string; dayIcon: (code: number) => string; pick: (p: Place) => void }) {
  if (!map) {
    // Vue fixe : le doigt fait défiler la page, pas la carte
    map = L.map('wmap', { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0 });
    baseTiles().addTo(map);
    marks = L.layerGroup().addTo(map);
    fetch('/wilayas.geojson').then((r) => r.json())
      .then((g) => L.geoJSON(g, { interactive: false, style: { color: '#6fd3cc', weight: 0.7, opacity: 0.55, fillColor: '#2aa39c', fillOpacity: 0.14 } }).addTo(map!)).catch(() => {});
    window.addEventListener('resize', () => { if (document.body.classList.contains('nocity')) fit(o); });
  }
  fit(o);
  loadWeek(o.api).then((w) => { week = w; if (w) dayChips(document.getElementById('wdays')!, w, day, t('hour_now'), (i) => { day = i; draw(o); }); });
  if (Date.now() - loadedAt < 30 * 60e3) return;
  const d = await o.api<{ now: number; points: Pt[] }>('/api/map').catch(() => null);
  if (!d) return;
  points = d.points; now = d.now; loadedAt = Date.now();
  draw(o);
}

function fit(o: Parameters<typeof showWelcome>[0]) {
  map!.invalidateSize();
  map!.fitBounds([[19, -8.6], [37.4, 11.9]], { paddingTopLeft: [24, 6], paddingBottomRight: [6, 6], animate: false });
  draw(o);
}

function draw(o: Parameters<typeof showWelcome>[0]) {
  const w = day >= 0 ? week : null;
  const tags: Tag[] = w ? tagsOf(w, day, o.dayIcon)
    : points.filter((p) => p.name && p.t[now] !== undefined).map((p) => ({ name: p.name!, lat: p.lat, lon: p.lon, big: `${o.icon(p.c[now])} ${p.t[now]}°` }));
  placeTags(map!, marks!, tags, ({ name, lat, lon }) => o.pick({ name, lat, lon }));
}

/** Bandeau : nombre de wilayas en alerte officielle. */
export async function welcomeAlerts(api: <T>(p: string) => Promise<T>) {
  const el = document.getElementById('walert')!;
  const r = await api<{ alerts: { wilaya: string; level: string; expires: string }[] }>('/api/onm').catch(() => null);
  const live = (r?.alerts ?? []).filter((a) => Date.parse(a.expires) > Date.now());
  const top = ['rouge', 'orange', 'jaune'].find((l) => live.some((a) => a.level === l));
  el.hidden = !top;
  if (!top) return;
  el.className = `alert offb lvl-${top}`;
  el.textContent = `⚠️ ${t('w_alert', { n: new Set(live.filter((a) => a.level === top).map((a) => a.wilaya)).size, l: t(('lvl_' + top) as any) })} ›`;
}
