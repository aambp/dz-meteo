import './style.css';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Geolocation } from '@capacitor/geolocation';

type City = { name: string; lat: number; lon: number; region?: string; gps?: boolean };
type Hour = { time: string; temp: number; feels: number; tmin: number; tmax: number; humidity: number; precip: number; prob: number; code: number; wind: number; gust: number; dir: number; spread: number };
type Day = { date: string; tmin: number; tmax: number; precip: number; prob: number; code: number; gust: number; confidence: string };
type Alert = { id: string; type: string; level: 'jaune' | 'orange' | 'rouge'; title: string; message: string; start: string; prob: number };
type Forecast = {
  location: { elevation: number }; reference: { name: string; km: number } | null;
  current: Hour; hourly: Hour[]; daily: Day[]; alerts: Alert[];
  models: { label: string; temp: number; precip: number; weight: number }[]; generated: string;
};

const NATIVE = Capacitor.isNativePlatform();
const API = NATIVE ? (import.meta.env.VITE_API_URL ?? 'https://meteo.amn-conseil.fr') : '';
const Bridge = registerPlugin<{ refresh(): Promise<void>; notifications(o: { enabled: boolean }): Promise<{ granted: boolean }> }>('WidgetBridge');
const DEFAULTS: City[] = [
  { name: 'Akbou', lat: 36.4571, lon: 4.5341, region: 'Wilaya de Béjaïa' },
  { name: 'Beni Zikki', lat: 36.5649, lon: 4.5053, region: 'Wilaya de Tizi Ouzou' },
  { name: 'Béjaïa', lat: 36.7509, lon: 5.0567, region: 'Wilaya de Béjaïa' },
  { name: 'Tizi Ouzou', lat: 36.7169, lon: 4.0497, region: 'Wilaya de Tizi Ouzou' },
  { name: 'Alger', lat: 36.7538, lon: 3.0588, region: "Wilaya d'Alger" },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let cities: City[] = [];
let current = 0;
let last: Forecast | null = null;
let notifOn = true;

// ---------- Codes WMO ----------
const WMO: Record<number, [string, string]> = {
  0: ['☀️', 'Ciel dégagé'], 1: ['🌤️', 'Peu nuageux'], 2: ['⛅', 'Partiellement nuageux'], 3: ['☁️', 'Couvert'],
  45: ['🌫️', 'Brouillard'], 48: ['🌫️', 'Brouillard givrant'],
  51: ['🌦️', 'Bruine légère'], 53: ['🌦️', 'Bruine'], 55: ['🌧️', 'Bruine forte'], 56: ['🌧️', 'Bruine verglaçante'], 57: ['🌧️', 'Bruine verglaçante'],
  61: ['🌦️', 'Pluie faible'], 63: ['🌧️', 'Pluie'], 65: ['🌧️', 'Forte pluie'], 66: ['🌧️', 'Pluie verglaçante'], 67: ['🌧️', 'Pluie verglaçante'],
  71: ['🌨️', 'Neige faible'], 73: ['🌨️', 'Neige'], 75: ['❄️', 'Forte neige'], 77: ['🌨️', 'Grains de neige'],
  80: ['🌦️', 'Averses'], 81: ['🌧️', 'Averses'], 82: ['⛈️', 'Fortes averses'], 85: ['🌨️', 'Averses de neige'], 86: ['❄️', 'Averses de neige'],
  95: ['⛈️', 'Orage'], 96: ['⛈️', 'Orage avec grêle'], 99: ['⛈️', 'Orage avec grêle'],
};
const ico = (c: number) => (WMO[c] ?? WMO[2])[0];
const lbl = (c: number) => (WMO[c] ?? WMO[2])[1];
const night = (iso: string) => { const H = +iso.slice(11, 13); return H >= 19 || H < 7; };
const icoAt = (h: { time: string; code: number }) => (night(h.time) && h.code <= 2 ? (h.code === 0 ? '🌙' : '☁️') : ico(h.code));
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const dir = (d: number) => DIRS[Math.round(d / 45) % 8];
const t = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `${Math.round(x)}°`);
const dayName = (iso: string, i: number) =>
  i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- Stockage ----------
const get = async (k: string) => (await Preferences.get({ key: k })).value;
const set = (k: string, v: string) => Preferences.set({ key: k, value: v });

async function load() {
  const raw = await get('cities');
  cities = raw ? JSON.parse(raw) : DEFAULTS.slice();
  current = Number(await get('current')) || 0;
  notifOn = (await get('notif_on')) !== '0';
  if (!(await get('seed_v2'))) {
    if (!cities.some((c) => c.name === 'Beni Zikki')) cities.splice(1, 0, DEFAULTS[1]);
    await set('seed_v2', '1');
  }
  if (current >= cities.length) current = 0;
  await save();
}

async function save() {
  await set('cities', JSON.stringify(cities));
  await set('current', String(current));
  const c = cities[current];
  const base = API || location.origin;
  if (c) await set('widget_city', JSON.stringify({ name: c.name, lat: c.lat, lon: c.lon, api: base }));
  // position surveillée pour les alertes : GPS si dispo, sinon ville affichée
  const a = cities.find((x) => x.gps) ?? c;
  if (a) await set('alert_pos', JSON.stringify({ name: a.name, lat: a.lat, lon: a.lon, api: base }));
  if (Capacitor.getPlatform() === 'android') Bridge.refresh().catch(() => {});
}

// ---------- API ----------
async function api<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.status);
  return j;
}
const search = (q: string) => api<{ results: City[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.results);

// ---------- GPS ----------
async function locate(select: boolean) {
  try {
    if (NATIVE) {
      const p = await Geolocation.checkPermissions();
      if (p.location !== 'granted' && (await Geolocation.requestPermissions()).location !== 'granted') return;
    }
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 });
    const lat = +pos.coords.latitude.toFixed(3), lon = +pos.coords.longitude.toFixed(3);
    const rev = await api<{ name: string; region: string }>(`/api/reverse?lat=${lat}&lon=${lon}`).catch(() => ({ name: 'Ma position', region: '' }));
    const gps: City = { name: rev.name, region: rev.region, lat, lon, gps: true };
    const wasCurrentGps = cities[current]?.gps;
    const i = cities.findIndex((c) => c.gps);
    if (i >= 0) cities[i] = gps; else { cities.unshift(gps); current++; }
    if (select || wasCurrentGps) current = cities.findIndex((c) => c.gps);
    await save();
    refresh();
  } catch { /* GPS refusé ou indisponible : on garde les villes */ }
}

// ---------- Rendu ----------
function renderCities() {
  $('cities').innerHTML = cities.map((c, i) =>
    `<button class="chip ${i === current ? 'on' : ''}" data-i="${i}">${c.gps ? '📍 ' : ''}${esc(c.name)}${i === current && !c.gps ? ` <span class="x" data-del="${i}">×</span>` : ''}</button>`).join('');
  $('btn-notif').textContent = notifOn ? '🔔' : '🔕';
}

function hourCell(h: Hour) {
  return `<div class="h">
      <div class="muted small">${h.time.slice(11, 13)}h</div>
      <div class="e">${icoAt(h)}</div>
      <div class="b">${t(h.temp)}</div>
      <div class="p ${h.prob >= 50 ? 'wet' : ''}">${h.prob ? h.prob + '%' : ''}</div>
    </div>`;
}

function render(c: City, f: Forecast) {
  last = f;
  const n = f.current, d0 = f.daily[0];
  const conf = d0?.confidence ?? 'moyenne';
  $('alerts').innerHTML = (f.alerts ?? []).map((a) => `
    <div class="alert lvl-${a.level}"><b>${esc(a.title)}</b> <span class="lv">vigilance ${a.level}</span><div class="small">${esc(a.message)}</div></div>`).join('');
  $('now').innerHTML = `
    <div class="place">${c.gps ? '📍 ' : ''}${esc(c.name)}<span class="muted small"> · ${Math.round(f.location.elevation)} m</span></div>
    <div class="big"><span class="emoji">${icoAt(n)}</span><span class="temp">${t(n.temp)}</span></div>
    <div class="cond">${lbl(n.code)} · ressenti ${t(n.feels)}</div>
    <div class="minmax">↓ ${t(d0?.tmin)} &nbsp; ↑ ${t(d0?.tmax)}</div>
    <div class="facts">
      <span>💧 ${n.prob}% · ${n.precip ?? 0} mm</span>
      <span>💨 ${Math.round(n.wind)} km/h ${dir(n.dir)} (raf. ${Math.round(n.gust)})</span>
      <span>💦 ${Math.round(n.humidity)}%</span>
    </div>
    <div class="conf conf-${conf}">Confiance ${conf} · modèles entre ${t(n.tmin)} et ${t(n.tmax)}</div>`;

  $('hourly').innerHTML = f.hourly.slice(0, 48).map(hourCell).join('');

  $('daily').innerHTML = f.daily.map((d, i) => `
    <button class="d" data-day="${d.date}">
      <span class="dn">${dayName(d.date, i)}</span>
      <span class="e">${ico(d.code)}</span>
      <span class="p ${d.prob >= 50 ? 'wet' : ''}">${d.prob >= 20 ? d.prob + '%' : ''}</span>
      <span class="mm"><span class="muted">${t(d.tmin)}</span> ${t(d.tmax)}</span>
      <span class="dot conf-${d.confidence}" title="Confiance ${d.confidence}"></span>
    </button>
    <div class="dd" id="dd-${d.date}" hidden></div>`).join('');

  const max = Math.max(...f.models.map((m) => m.weight));
  $('models').innerHTML = f.models.map((m) => `
    <div class="m">
      <span class="ml">${m.label}</span>
      <span class="bar"><i style="width:${Math.round((m.weight / max) * 100)}%"></i></span>
      <span class="mt">${t(m.temp)}${m.precip ? ` · ${m.precip} mm` : ''}</span>
    </div>`).join('');
  const hm = new Date(f.generated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  $('ref').textContent = f.reference
    ? `Poids calés sur les observations de ${f.reference.name} (${f.reference.km} km). Mis à jour ${hm}.`
    : `Pas de station de référence proche : poids égaux. Mis à jour ${hm}.`;

  webNotify(c, f.alerts ?? []);
}

/** Détail heure par heure d'une journée (clic sur la ligne). */
function toggleDay(date: string) {
  const box = document.getElementById(`dd-${date}`);
  if (!box || !last) return;
  const open = box.hidden;
  document.querySelectorAll<HTMLElement>('.dd').forEach((e) => (e.hidden = true));
  document.querySelectorAll('.d.open').forEach((e) => e.classList.remove('open'));
  if (!open) return;
  const hs = last.hourly.filter((h) => h.time.startsWith(date));
  const rain = hs.reduce((a, h) => a + (h.precip ?? 0), 0);
  const gust = Math.max(...hs.map((h) => h.gust ?? 0));
  box.innerHTML = `
    <div class="hourly">${hs.map(hourCell).join('')}</div>
    <div class="ddsum small">
      <span>💧 ${rain.toFixed(1)} mm au total</span>
      <span>💨 rafales max ${Math.round(gust)} km/h</span>
      <span>💦 ${Math.round(hs.reduce((a, h) => a + h.humidity, 0) / (hs.length || 1))}% d'humidité</span>
    </div>
    <table class="ddt">${hs.filter((_, i) => i % 3 === 0).map((h) => `
      <tr><td>${h.time.slice(11, 13)}h</td><td>${icoAt(h)} ${lbl(h.code)}</td><td>${t(h.temp)}</td><td>${h.prob}%</td><td>${Math.round(h.wind)} km/h ${dir(h.dir)}</td></tr>`).join('')}
    </table>`;
  box.hidden = false;
  box.previousElementSibling?.classList.add('open');
}

/** Notification navigateur (site/PWA) pendant que l'appli est ouverte ; sur Android, c'est le service natif. */
async function webNotify(c: City, alerts: Alert[]) {
  if (NATIVE || !notifOn || !('Notification' in window) || Notification.permission !== 'granted') return;
  const seen = new Set<string>(JSON.parse((await get('notified')) ?? '[]'));
  for (const a of alerts) {
    const id = `${c.lat},${c.lon}:${a.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const reg = await navigator.serviceWorker?.getRegistration();
    const body = `${c.name} — ${a.message}`;
    if (reg) reg.showNotification(`DZ Météo · ${a.title}`, { body, icon: '/icon-192.png', tag: id });
    else new Notification(`DZ Météo · ${a.title}`, { body, icon: '/icon-192.png' });
  }
  await set('notified', JSON.stringify([...seen].slice(-100)));
}

async function refresh() {
  renderCities();
  const c = cities[current];
  if (!c) { $('now').innerHTML = '<div class="loading">Ajoutez une ville avec ＋</div>'; return; }
  try { render(c, await api<Forecast>(`/api/forecast?lat=${c.lat}&lon=${c.lon}`)); }
  catch (e) { $('now').innerHTML = `<div class="loading">Impossible de charger la météo (${esc(String((e as Error).message))}).</div>`; }
}

// ---------- Interactions ----------
$('cities').addEventListener('click', async (e) => {
  const el = e.target as HTMLElement;
  if (el.dataset.del) { cities.splice(+el.dataset.del, 1); current = 0; await save(); return refresh(); }
  const b = el.closest<HTMLElement>('[data-i]');
  if (!b) return;
  current = +b.dataset.i!;
  await save();
  if (cities[current].gps) locate(true);
  refresh();
});

$('daily').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
  if (b) toggleDay(b.dataset.day!);
});

$('btn-notif').addEventListener('click', async () => {
  notifOn = !notifOn;
  if (notifOn) {
    if (NATIVE && Capacitor.getPlatform() === 'android') {
      const r = await Bridge.notifications({ enabled: true }).catch(() => ({ granted: false }));
      if (!r.granted) notifOn = false;
    } else if ('Notification' in window && Notification.permission !== 'granted') {
      notifOn = (await Notification.requestPermission()) === 'granted';
    }
  } else if (NATIVE) Bridge.notifications({ enabled: false }).catch(() => {});
  await set('notif_on', notifOn ? '1' : '0');
  renderCities();
  if (notifOn && last) webNotify(cities[current], last.alerts ?? []);
});

const dlg = $<HTMLDialogElement>('search');
$('btn-search').addEventListener('click', () => { dlg.showModal(); ($('q') as HTMLInputElement).focus(); });
let timer: number | undefined;
$('q').addEventListener('input', (e) => {
  clearTimeout(timer);
  const q = (e.target as HTMLInputElement).value;
  timer = window.setTimeout(async () => {
    const r = await search(q).catch(() => []);
    $('results').innerHTML = r.map((c, i) => `<li data-r="${i}"><b>${esc(c.name)}</b> <span class="muted small">${esc(c.region ?? '')}</span></li>`).join('') || (q.length > 1 ? '<li class="muted">Aucun résultat</li>' : '');
    $('results').onclick = (ev) => {
      const li = (ev.target as HTMLElement).closest<HTMLElement>('[data-r]');
      if (li) addCity(r[+li.dataset.r!]);
    };
  }, 250);
});
$('btn-geo').addEventListener('click', () => { dlg.close(); locate(true); });

async function addCity(c: City) {
  const i = cities.findIndex((x) => !x.gps && Math.abs(x.lat - c.lat) < 0.01 && Math.abs(x.lon - c.lon) < 0.01);
  if (i >= 0) current = i; else { cities.push(c); current = cities.length - 1; }
  dlg.close(); ($('q') as HTMLInputElement).value = ''; $('results').innerHTML = '';
  await save(); refresh();
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
if ('serviceWorker' in navigator && !NATIVE) navigator.serviceWorker.register('/sw.js');

load().then(async () => {
  const first = !(await get('gps_asked'));
  await set('gps_asked', '1');
  refresh();
  locate(first); // 1er lancement : on affiche directement la météo à la position
});
