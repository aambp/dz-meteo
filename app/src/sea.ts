// Onglet « Mer » : bulletin côtier, plages (indicateur de baignade), détail marine 72 h + 7 jours.
import { t, dayLabel } from './i18n';

type Hour = { time: string; temp: number; code: number; wind: number; gust: number; windDir: number; bft: number; knots: number; wave: number; waveDir: number; period: number; swell: number; swellDir: number; swellPeriod: number; water: number; current: number; currentDir: number; rain: number; uv: number; visibility: number | null; sea: string; flag: 'vert' | 'orange' | 'rouge' };
type Beach = { id: string; name: string; lat: number; lon: number; km: number | null; now: Hour; waveMax: number; tmax: number; uvMax: number };
type Api = <T>(p: string) => Promise<T>;

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const card = (d: number) => DIRS[Math.round(d / 45) % 8];
/** Flèche dans le sens où va la mer / le vent (la direction donnée est d'où il vient). */
const arrow = (from: number) => `<i class="arr" style="transform:rotate(${(from + 180) % 360}deg)">↑</i>`;
const FLAG = { vert: '#2f9e5b', orange: '#ff9a3c', rouge: '#ff4b4b' };
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const sea = (s: string) => t(('sea_' + s) as any);

let beachesCache: Beach[] = [];

export async function renderSea(api: Api, near?: { lat: number; lon: number }) {
  const q = near ? `?lat=${near.lat}&lon=${near.lon}` : '';
  const [b, bl] = await Promise.all([
    api<{ beaches: Beach[] }>(`/api/beaches${q}`),
    api<{ sectors: { id: string; name: string; days: { date: string; bft: number; wind: number; gust: number; windDir: number; wave: number; sea: string; swell: number; period: number; visibility: number | null }[] }[] }>('/api/bulletin'),
  ]);
  beachesCache = b.beaches;

  (document.getElementById('bulletin') as HTMLElement).innerHTML = bl.sectors.map((s) => `
    <div class="sector"><b>${esc(s.name)}</b>
      <div class="sdays">${s.days.map((d, i) => `
        <div><span class="muted small">${dayLabel(d.date, i)}</span>
          <span>${arrow(d.windDir)} ${card(d.windDir)} <b>F${d.bft}</b> <span class="muted small">(${t('gust')} ${d.gust})</span></span>
          <span>🌊 ${d.wave} m · ${sea(d.sea)}</span>
          <span class="muted small">${t('swell')} ${d.swell ?? '–'} m · ${d.period ?? '–'} s${d.visibility !== null ? ` · 👁 ${d.visibility} km` : ''}</span>
        </div>`).join('')}
      </div>
    </div>`).join('');

  (document.getElementById('beaches') as HTMLElement).innerHTML = b.beaches.map((x) => `
    <button class="beach" data-beach="${x.id}">
      <span class="flag" style="background:${FLAG[x.now.flag]}"></span>
      <span class="bn"><b>${esc(x.name)}</b><span class="muted small">${x.km !== null ? t('km_away', { v: x.km }) + ' · ' : ''}${sea(x.now.sea)}</span></span>
      <span class="bv">🌡️ ${x.now.water ?? '–'}°</span>
      <span class="bv">🌊 ${x.now.wave ?? '–'} m</span>
      <span class="bv">${arrow(x.now.windDir)} ${x.now.wind}</span>
    </button>
    <div class="dd" id="bd-${x.id}"><div></div></div>`).join('');
}

export async function toggleBeach(api: Api, id: string) {
  const box = document.getElementById(`bd-${id}`);
  const b = beachesCache.find((x) => x.id === id);
  if (!box || !b) return;
  const open = !box.classList.contains('open');
  document.querySelectorAll('#beaches .dd.open').forEach((e) => e.classList.remove('open'));
  if (!open) return;
  box.firstElementChild!.innerHTML = `<p class="muted small">…</p>`;
  requestAnimationFrame(() => box.classList.add('open'));
  const d = await api<{ hours: Hour[]; days: { date: string; waveMax: number; sea: string; windMax: number; bft: number; gustMax: number; windDir: number; swell: number; period: number; water: number; tmax: number; flag: 'vert' | 'orange' | 'rouge' }[] }>(`/api/marine?lat=${b.lat}&lon=${b.lon}`);
  const n = b.now;
  box.firstElementChild!.innerHTML = `
    <div class="flagline" style="border-color:${FLAG[n.flag]}"><span class="flag" style="background:${FLAG[n.flag]}"></span>${t(('flag_' + n.flag) as any)}</div>
    <div class="grid4">
      <div><span class="muted small">${t('water')}</span><b>${n.water ?? '–'}°C</b></div>
      <div><span class="muted small">${t('waves')}</span><b>${n.wave} m ${arrow(n.waveDir)}</b><span class="muted small">${n.period ?? '–'} s</span></div>
      <div><span class="muted small">${t('wind')}</span><b>${n.knots} ${t('knots')} · F${n.bft}</b><span class="muted small">${t('gust')} ${n.gust} km/h</span></div>
      <div><span class="muted small">${t('uv')}</span><b>${b.uvMax}</b><span class="muted small">${t('current')} ${n.current ?? '–'} km/h</span></div>
    </div>
    <h3 class="small muted">${t('next72')}</h3>
    <div class="hourly"><div class="hrow">${d.hours.filter((_, i) => i % 3 === 0).slice(0, 24).map((h) => `
      <div class="h sea-h">
        <div class="muted small">${h.time.slice(11, 13)}h</div>
        <div class="b">${h.wave} m</div>
        <div>${arrow(h.waveDir)}</div>
        <div class="small">${h.knots} ${t('knots')}</div>
        <div class="flag sm" style="background:${FLAG[h.flag]}"></div>
      </div>`).join('')}</div></div>
    <h3 class="small muted">${t('days7m')}</h3>
    ${d.days.map((x, i) => `
      <div class="kv"><span><span class="flag sm" style="background:${FLAG[x.flag]}"></span> ${dayLabel(x.date, i)}</span>
      <b>🌊 ${x.waveMax} m · ${arrow(x.windDir)} F${x.bft} · 🌡️ ${x.water ?? '–'}°</b></div>`).join('')}
    <p class="muted small">${t('flag_note')}</p>`;
}

// ---------- Couche « Vagues » de la carte ----------
const WAVE: [number, [number, number, number, number]][] = [
  [0, [70, 170, 255, 90]], [0.5, [40, 200, 200, 150]], [1.25, [120, 220, 80, 170]], [2.5, [250, 220, 60, 190]],
  [4, [255, 140, 40, 210]], [6, [235, 50, 50, 220]], [9, [200, 40, 210, 230]],
];
export function waveRGBA(h: number): [number, number, number, number] {
  if (h < 0) return [0, 0, 0, 0];
  let c = WAVE[0][1];
  for (const [th, col] of WAVE) if (h >= th) c = col;
  return c;
}
