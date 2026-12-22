// Accueil sans lieu (première ouverture, position refusée) : carte de toute l'Algérie avec les températures du moment.
import L from 'leaflet';
import { t } from './i18n';

export type Place = { name: string; lat: number; lon: number };
type Pt = { name?: string; lat: number; lon: number; t: number[]; c: number[] };
let map: L.Map | null = null;
let marks: L.LayerGroup | null = null;
let points: Pt[] = [];
let now = 0;
let loadedAt = 0;

export async function showWelcome(o: { api: <T>(p: string) => Promise<T>; icon: (code: number) => string; pick: (p: Place) => void }) {
  if (!map) {
    // Vue fixe : le doigt fait défiler la page, pas la carte
    map = L.map('wmap', { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0 });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(map);
    marks = L.layerGroup().addTo(map);
    fetch('/wilayas.geojson').then((r) => r.json())
      .then((g) => L.geoJSON(g, { interactive: false, style: { color: '#6fd3cc', weight: 0.7, opacity: 0.55, fillColor: '#2aa39c', fillOpacity: 0.14 } }).addTo(map!)).catch(() => {});
    window.addEventListener('resize', () => { if (document.body.classList.contains('nocity')) fit(o); });
  }
  fit(o);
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

/** Villes dans l'ordre d'importance ; celles qui se chevaucheraient à l'écran sont laissées de côté. */
function draw(o: Parameters<typeof showWelcome>[0]) {
  marks!.clearLayers();
  const placed: L.Point[] = [];
  for (const p of points) {
    if (!p.name || p.t[now] === undefined) continue;
    const xy = map!.latLngToContainerPoint([p.lat, p.lon]);
    if (placed.some((q) => Math.abs(q.x - xy.x) < 58 && Math.abs(q.y - xy.y) < 40)) continue;
    placed.push(xy);
    const el = document.createElement('div');
    el.className = 'wcity';
    const b = document.createElement('b'); b.textContent = `${o.icon(p.c[now])} ${p.t[now]}°`;
    const s = document.createElement('span'); s.textContent = p.name;
    el.append(b, s);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: el, iconSize: [58, 36], iconAnchor: [29, 18] }), title: p.name })
      .on('click', () => o.pick({ name: p.name!, lat: p.lat, lon: p.lon })).addTo(marks!);
  }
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
