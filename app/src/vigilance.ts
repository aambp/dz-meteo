// Carte de vigilance par wilaya (niveau maximal sur 72 h, calculé par DZ Météo à partir des 7 modèles).
import L from 'leaflet';
import { t, getLang, dayLabel } from './i18n';

export type VAlert = { id: string; type: string; level: 'jaune' | 'orange' | 'rouge'; start: string; end: string; prob: number; value?: number };
export type VWilaya = { code: string; name: string; name_ar: string; level: 'aucune' | 'jaune' | 'orange' | 'rouge'; alerts: VAlert[] };

const COLORS = { aucune: '#2f9e5b', jaune: '#ffd84d', orange: '#ff9a3c', rouge: '#ff4b4b' } as const;
const RANK = { aucune: 0, jaune: 1, orange: 2, rouge: 3 } as const;
const ICON: Record<string, string> = { neige: '❄️', orage: '⛈️', pluie: '🌧️', vent: '💨', canicule: '🔥', gel: '🧊', sable: '🌪️', mer: '🌊', feu: '🔥' };

let vmap: L.Map | null = null;
let geo: L.GeoJSON | null = null;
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

export async function renderVigilance(api: <T>(p: string) => Promise<T>, focus?: { lat: number; lon: number }) {
  const data = await api<{ updated: number; wilayas: VWilaya[] }>('/api/vigilance?build=1');
  if (!shapes) shapes = await (await fetch('/wilayas.geojson')).json().catch(() => null);
  const byCode = new Map(data.wilayas.map((w) => [w.code, w]));

  if (!vmap) {
    vmap = L.map('vmap', { zoomControl: false, attributionControl: false, minZoom: 4, maxZoom: 9 }).setView([28.5, 2.6], 4.6);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(vmap);
  } else setTimeout(() => vmap!.invalidateSize(), 50);
  if (geo) geo.remove();
  if (shapes) {
    geo = L.geoJSON(shapes, {
      style: (f: any) => {
        const w = byCode.get(f.properties.city_code);
        return { color: '#0f1a33', weight: 1, fillColor: COLORS[w?.level ?? 'aucune'], fillOpacity: w && w.level !== 'aucune' ? 0.75 : 0.35 };
      },
      onEachFeature: (f: any, layer) => {
        const w = byCode.get(f.properties.city_code);
        if (!w) return;
        layer.bindPopup(`<b>${w.code} · ${wname(w)}</b><br>${w.alerts.length ? w.alerts.map(alertLine).join('<br>') : t('v_none_one')}`);
      },
    }).addTo(vmap);
    if (focus) vmap.setView([focus.lat, focus.lon], 6);
    else vmap.fitBounds([[19, -8.7], [37.2, 12]]);
  }

  const active = data.wilayas.filter((w) => w.level !== 'aucune').sort((a, b) => RANK[b.level] - RANK[a.level] || a.code.localeCompare(b.code));
  const counts = { rouge: 0, orange: 0, jaune: 0 };
  for (const w of active) counts[w.level as 'jaune']++;
  const hm = data.updated ? new Date(data.updated * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '–';
  (document.getElementById('vsummary') as HTMLElement).innerHTML = `
    <div class="vlegend">
      <span><i style="background:${COLORS.rouge}"></i>${counts.rouge}</span>
      <span><i style="background:${COLORS.orange}"></i>${counts.orange}</span>
      <span><i style="background:${COLORS.jaune}"></i>${counts.jaune}</span>
      <span><i style="background:${COLORS.aucune}"></i>${58 - active.length}</span>
    </div><p class="muted small">${t('v_note', { h: hm })}</p>`;
  (document.getElementById('vlist') as HTMLElement).innerHTML = !active.length ? `<p class="muted">${t('v_none')}</p>` :
    active.map((w) => `
      <div class="vrow lvl-${w.level}">
        <div class="vhead"><b>${w.code} · ${wname(w)}</b><span class="lv">${t(('lvl_' + w.level) as any)}</span></div>
        <div class="small">${w.alerts.map(alertLine).join('<br>')}</div>
      </div>`).join('');
}
