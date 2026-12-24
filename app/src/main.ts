import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Geolocation } from '@capacitor/geolocation';
import { PushNotifications } from '@capacitor/push-notifications';
import { t, setLang, getLang, dayLabel, wmoKey, type Lang } from './i18n';
import { prayerTimes, hijriMonth } from './prayer';
import { tick, setSky, skyKind, countUp, tempCurve, rangeBar, pullToRefresh, onSwipe, share } from './ux';
import { initFx, setScene, pauseFx, setFxEnabled } from './fx';
import { baseTiles, initTheme, setTheme, setSize, type Theme, type Size } from './theme';
import { showWelcome, welcomeAlerts } from './welcome';
import { renderVigilance, officialTitle, officialWhen, openOfficial, isLive, mergeLocal, type OnmAlert } from './vigilance';
import { renderSea, toggleBeach, waveRGBA } from './sea';
import { initTools, toolsCityChanged, summaryPrefs, izemSays } from './tools';
import { shareImage } from './card';
import { dayChips, loadWeek, placeTags, tagsOf } from './week';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';

type City = { name: string; lat: number; lon: number; region?: string; gps?: boolean; alert?: boolean };
type Hour = { time: string; cloud?: number; temp: number; feels: number; tmin: number; tmax: number; humidity: number; precip: number; prob: number; code: number; wind: number; gust: number; dir: number; spread: number };
type Day = { date: string; tmin: number; tmax: number; precip: number; prob: number; code: number; gust: number; confidence: string; rmin?: number; rmax?: number; sunH?: number | null };
type Alert = { id: string; type: string; level: 'jaune' | 'orange' | 'rouge'; title: string; message: string; start: string; prob: number; value?: number };
type Forecast = {
  location: { elevation: number }; reference: { name: string; km: number } | null;
  current: Hour; hourly: Hour[]; daily: Day[]; alerts: Alert[]; official?: OnmAlert[];
  models: { label: string; temp: number; precip: number; weight: number }[]; generated: string; mode?: 'normal' | 'saved' | 'backup';
  nowcast: { raining: boolean; start: string | null; end: string | null; max: number } | null;
  sun: { date: string; sunrise: string; sunset: string; uvMax: number | null }[];
  air: { aqi: number | null; pm10: number | null; pm25: number | null; dust: number | null; uv: number | null } | null;
};

declare const __APP_VERSION__: string;
const NATIVE = Capacitor.isNativePlatform();
const API = NATIVE ? (import.meta.env.VITE_API_URL ?? 'https://meteo.amn-conseil.fr') : '';
const Bridge = registerPlugin<{ refresh(): Promise<void>; hasFirebase(): Promise<{ value: boolean }>; theme(o: { light: boolean }): Promise<void>; askReview(): Promise<void> }>('WidgetBridge');
const MAX_ZONES = 5;
/** La carte ne suit la ville que si elle est en Algérie (sinon vue nationale). */
const inDZ = (c?: { lat: number; lon: number }) => !!c && c.lat > 18.9 && c.lat < 37.3 && c.lon > -8.8 && c.lon < 12;
const DZ_BOUNDS: L.LatLngBoundsExpression = [[19, -8.7], [37.2, 12]];
const REPORT_KINDS = ['soleil', 'nuages', 'pluie', 'averse', 'orage', 'grele', 'neige', 'brouillard', 'sable', 'vent'] as const;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let cities: City[] = [];
let current = 0;
let last: Forecast | null = null;
let notifOn = true;
let tab = 'weather';
let booting = true; // au démarrage : on demande la localisation AVANT les notifications (2 demandes simultanées = l'une est perdue sur Android)

// ---------- Icônes ----------
const ICO: Record<number, string> = {
  0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️', 45: '🌫️', 48: '🌫️', 51: '🌦️', 53: '🌦️', 55: '🌧️', 56: '🌧️', 57: '🌧️',
  61: '🌦️', 63: '🌧️', 65: '🌧️', 66: '🌧️', 67: '🌧️', 71: '🌨️', 73: '🌨️', 75: '❄️', 77: '🌨️',
  80: '🌦️', 81: '🌧️', 82: '⛈️', 85: '🌨️', 86: '❄️', 95: '⛈️', 96: '⛈️', 99: '⛈️',
};
const ico = (c: number) => ICO[c] ?? '⛅';
const lbl = (c: number) => t(wmoKey(c));
// Nuit = entre le coucher et le lever du soleil du lieu (repli 19h–7h)
let SUN: Record<string, { sunrise: string; sunset: string }> = {};
const night = (iso: string) => {
  const s = SUN[iso.slice(0, 10)];
  if (s?.sunrise && s?.sunset) { const m = iso.slice(11, 16); return m < s.sunrise.slice(11, 16) || m >= s.sunset.slice(11, 16); }
  const H = +iso.slice(11, 13); return H >= 19 || H < 7;
};
// La nuit, pas de soleil dans les icônes (averses 🌦️ → 🌧️, éclaircies → 🌙 / ☁️)
const NIGHT_ICO: Record<string, string> = { '☀️': '🌙', '🌤️': '☁️', '⛅': '☁️', '🌦️': '🌧️' };
const icoAt = (h: { time: string; code: number }) => { const i = ico(h.code); return night(h.time) ? NIGHT_ICO[i] ?? i : i; };
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const dir = (d: number) => DIRS[Math.round(d / 45) % 8];
const deg = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `${Math.round(x)}°`);
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hhmm = (iso: string | null) => (iso ? iso.slice(11, 16) : '');
const ago = (ts: number) => t('min_ago', { v: Math.max(1, Math.round((Date.now() / 1000 - ts) / 60)) });

let toastTimer: number | undefined;
function toast(msg: string) {
  const el = $('toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (el.hidden = true), 3000);
}

// ---------- Stockage ----------
const get = async (k: string) => (await Preferences.get({ key: k })).value;
const set = (k: string, v: string) => Preferences.set({ key: k, value: v });

async function load() {
  const raw = await get('cities');
  cities = raw ? JSON.parse(raw) : []; // première ouverture : aucune ville imposée, carte de l'Algérie
  current = Number(await get('current')) || 0;
  const n = await get('notif_on');
  const th = ((await get('theme')) ?? 'auto') as Theme, sz = ((await get('size')) ?? 'normal') as Size;
  initTheme(th, sz, (light) => { if (Capacitor.getPlatform() === 'android') Bridge.theme({ light }).catch(() => {}); });
  segOn('themes', 'th', th); segOn('sizes', 'sz', sz);
  notifOn = n ? n !== '0' : NATIVE;
  const l = (await get('lang')) as Lang | null;
  setLang(l ?? (navigator.language?.startsWith('ar') ? 'ar' : 'fr'));
  if (!(await get('device_key'))) await set('device_key', crypto.randomUUID());
  if (current >= cities.length) current = 0;
  // La position est toujours le premier lieu, et l'appli s'ouvre dessus
  const gi = cities.findIndex((c) => c.gps);
  if (gi > 0) cities.unshift(cities.splice(gi, 1)[0]);
  if (gi >= 0) current = 0;
  await save();
}

async function save() {
  await set('cities', JSON.stringify(cities));
  await set('current', String(current));
  const c = cities[current];
  const base = API || location.origin;
  if (c) await set('widget_city', JSON.stringify({ name: c.name, lat: c.lat, lon: c.lon, api: base }));
  if (Capacitor.getPlatform() === 'android') Bridge.refresh().catch(() => {});
  if (!booting) pushSync(false);
}

// ---------- API ----------
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { cache: 'no-cache', ...init });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.status);
  return j;
}
const search = (q: string) => api<{ results: City[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.results);

// ---------- GPS ----------
async function locate(select: boolean): Promise<City | null> {
  try {
    if (NATIVE) {
      const p = await Geolocation.checkPermissions();
      if (p.location !== 'granted' && (await Geolocation.requestPermissions()).location !== 'granted') return null;
    }
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 });
    const lat = +pos.coords.latitude.toFixed(3), lon = +pos.coords.longitude.toFixed(3);
    const rev = await api<{ name: string; region: string }>(`/api/reverse?lat=${lat}&lon=${lon}`).catch(() => ({ name: 'GPS', region: '' }));
    const gps: City = { name: rev.name, region: rev.region, lat, lon, gps: true };
    const wasCurrentGps = cities[current]?.gps;
    const i = cities.findIndex((c) => c.gps);
    if (i === 0) cities[0] = gps;
    else { if (i > 0) { cities.splice(i, 1); if (current > i) current--; } cities.unshift(gps); current++; }
    if (select || wasCurrentGps) current = cities.findIndex((c) => c.gps);
    await save();
    refresh();
    return gps;
  } catch { return null; }
}

// ---------- Hors ligne ----------
// Prévision en cache recalée sur l'heure actuelle (heure d'Algérie, comme les données) et note d'ancienneté
let staleNote = '';
const dzNow = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).format(new Date()).replace(' ', 'T');
function freshen(f: Forecast): Forecast {
  const h = dzNow().slice(0, 13), day = h.slice(0, 10);
  const hourly = f.hourly.filter((x) => x.time.slice(0, 13) >= h);
  if (!hourly.length) return f;
  const moved = f.current.time.slice(0, 13) < h;
  return { ...f, hourly, current: moved ? { ...f.current, ...hourly[0] } : f.current, daily: f.daily.filter((d) => d.date >= day), nowcast: moved ? null : f.nowcast };
}
function ageText(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60e3);
  const hm = new Date(iso).toLocaleTimeString(getLang() === 'ar' ? 'ar-DZ' : 'fr-FR', { hour: '2-digit', minute: '2-digit' });
  const d = new Date(iso).toDateString() === new Date().toDateString() ? hm : new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + hm;
  return { m, d };
}
/** Serveur sur une source de secours : on le dit, avec l'heure des données. */
function sourceNote(f: Forecast) {
  if (f.mode === 'backup') return t('src_backup');
  const a = ageText(f.generated);
  return f.mode === 'saved' && a.m > 90 ? t('src_saved', { d: a.d }) : '';
}
window.addEventListener('online', () => refresh());
window.addEventListener('offline', () => { staleNote = t('offline_now'); const c = cities[current]; if (c && last) render(c, last); });

// ---------- Onglet Météo ----------
// Barre des villes : reconstruite seulement si la liste change, sinon simple bascule (pas de clignotement)
let citiesSig = '';
function renderCities() {
  const bar = $('cities');
  const sig = cities.map((c) => `${c.gps ? '@' : ''}${c.name}`).join('|');
  if (sig !== citiesSig) {
    citiesSig = sig;
    bar.innerHTML = cities.map((c, i) =>
      `<button class="chip${c.gps ? ' gps' : ''}" data-i="${i}">${c.gps ? '<i class="pin">📍</i>' : ''}<span>${esc(c.name)}</span>${c.gps ? '' : `<span class="x" data-del="${i}" aria-label="×">×</span>`}</button>`).join('');
  }
  bar.querySelectorAll<HTMLElement>('.chip').forEach((b) => b.classList.toggle('on', +b.dataset.i! === current));
  centerChip();
  $('btn-notif').textContent = notifOn ? '🔔' : '🔕';
  renderZones();
}
function centerChip(smooth = true) {
  requestAnimationFrame(() => {
    const bar = $('cities'), b = bar.querySelector<HTMLElement>('.chip.on');
    if (!b || !bar.clientWidth) return;
    const left = Math.max(0, Math.min(bar.scrollWidth - bar.clientWidth, b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2));
    if (Math.abs(bar.scrollLeft - left) < 2) return;
    // glissé si la ville est déjà à l'écran, saut direct sinon (ville ajoutée, lien ouvert)
    const visible = b.offsetLeft >= bar.scrollLeft && b.offsetLeft + b.offsetWidth <= bar.scrollLeft + bar.clientWidth;
    bar.scrollTo({ left, behavior: smooth && visible && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  });
}
window.addEventListener('resize', () => centerChip(false));
// Changement de ville : bascule immédiate, fondu court, prévision en cache affichée tout de suite
function selectCity(i: number, dir = 0) {
  if (i === current || !cities[i]) return;
  tick();
  current = i;
  const card = $('now');
  card.classList.remove('slide-l', 'slide-r', 'swap'); void card.offsetWidth;
  card.classList.add(dir > 0 ? 'slide-l' : dir < 0 ? 'slide-r' : 'swap');
  renderCities();
  refresh();
  save();
  if (cities[current].gps) locate(true);
}
// Préchargement discret des autres villes pour un changement instantané
let prefetched = false;
function prefetchCities() {
  if (prefetched) return; prefetched = true;
  const run = async () => {
    for (const c of cities) {
      if (c === cities[current]) continue;
      try {
        const old = await get(`fc:${c.lat.toFixed(2)},${c.lon.toFixed(2)}`);
        if (old && Date.now() - Date.parse(JSON.parse(old).generated) < 45 * 60e3) continue; // encore frais
        const f = await api<Forecast>(`/api/forecast?lat=${c.lat}&lon=${c.lon}`); await set(`fc:${c.lat.toFixed(2)},${c.lon.toFixed(2)}`, JSON.stringify(f)); } catch { /* hors ligne */ }
      await new Promise((r) => setTimeout(r, 400));
    }
  };
  ('requestIdleCallback' in window ? (window as any).requestIdleCallback : (f: () => void) => setTimeout(f, 3000))(() => run());
}

function hourCell(h: Hour) {
  return `<div class="h">
      <div class="muted small">${h.time.slice(11, 13)}h</div>
      <div class="e">${icoAt(h)}</div>
      <div class="b">${deg(h.temp)}</div>
      <div class="p ${h.prob >= 50 ? 'wet' : ''}">${h.prob ? h.prob + '%' : ''}</div>
    </div>`;
}

function alertText(a: Alert) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const di = Math.round((new Date(a.start.slice(0, 10) + 'T00:00').getTime() - today.getTime()) / 864e5);
  const when = `${dayLabel(a.start.slice(0, 10), di)} ${a.start.slice(11, 13)}h`;
  const unit = a.type === 'neige' ? ' cm' : a.type === 'vent' ? ' km/h' : a.type === 'pluie' ? ' mm/h' : a.type === 'sable' ? ' µg/m³' : a.type === 'mer' ? ' m' : '°C';
  return `${t('from')} ${when}${a.value !== undefined && a.value !== null ? ` · ${a.value}${unit}` : ''}${a.prob ? ` · ${a.prob}%` : ''}`;
}

function nowcastLine(n: Forecast['nowcast']) {
  if (!n) return '';
  if (n.raining) return n.end ? t('now_raining_until', { t: hhmm(n.end) }) : t('now_raining');
  if (n.start) return t('now_rain_at', { t: hhmm(n.start) });
  return t('now_dry');
}

/** Alertes officielles encore valables, la plus grave en premier. */
const officialNow = (f: Forecast) => mergeLocal((f.official ?? []).filter(isLive));
/** Pluie du jour : fourchette entre les modèles (« 2–8 mm »), ou cumul seul si les modèles sont d'accord. */
function rainSpan(d: Day) {
  const f = (x: number) => (x < 1 ? x.toFixed(1) : String(Math.round(x)));
  if (d.rmin === undefined || d.rmax === undefined || f(d.rmin) === f(d.rmax)) return `${f(d.rmax ?? d.precip)} mm`;
  return `${d.rmin < 0.1 ? '0' : f(d.rmin)}–${f(d.rmax)} mm`;
}

let alertsOpen = ''; // lieu dont la liste d'alertes est dépliée
function render(c: City, f: Forecast) {
  last = f;
  SUN = Object.fromEntries((f.sun ?? []).map((s) => [s.date, s]));
  const n = f.current, d0 = f.daily[0];
  const conf = d0?.confidence ?? 'moyenne';
  // Officiel d'abord ; notre calcul ne répète pas un phénomène déjà annoncé par Météo Algérie sur la même période
  const off = officialNow(f);
  const own = (f.alerts ?? []).filter((a) => !off.some((o) => o.type === a.type && a.start <= o.end && ((a as any).end ?? a.start) >= o.start));
  const cards = off.map((a, i) => `
    <button class="alert lvl-${a.level} offb" data-off="${i}"><b>${esc(officialTitle(a))}</b> <span class="lv">${t('vigilance')} ${t(('lvl_' + a.level) as any)}</span><div class="small">${officialWhen(a)}</div><div class="obd">🏛️ ${t('o_by')} ›</div></button>`).concat(own.map((a) => `
    <div class="alert lvl-${a.level}"><b>${t(('a_' + a.type) as any)}</b> <span class="lv">${t('vigilance')} ${t(('lvl_' + a.level) as any)}</span><div class="small">${esc(alertText(a))}</div></div>`));
  // Plusieurs alertes : une seule ligne, à la couleur de la plus grave ; un toucher déplie la liste
  const key = `${c.lat},${c.lon}`;
  if (alertsOpen !== key) alertsOpen = '';
  if (cards.length < 2) $('alerts').innerHTML = cards.join('');
  else {
    const levels = [...off, ...own].map((a) => a.level as string);
    const top = ['rouge', 'orange', 'jaune'].find((l) => levels.includes(l)) ?? 'jaune';
    const names = [...new Set([...off.map((a) => officialTitle(a)), ...own.map((a) => t(('a_' + a.type) as any))])].join(' · ');
    $('alerts').innerHTML = `
      <button class="alert lvl-${top} offb asum" data-sum="${key}" aria-expanded="${!!alertsOpen}" aria-controls="alist"><span class="ast"><b>⚠️ ${t('n_alerts', { n: cards.length })}</b> <span class="lv">${t('vigilance')} ${t(('lvl_' + top) as any)}</span><span class="small asn">${esc(names)}</span></span><span class="achev">▾</span></button>
      <div id="alist" class="alist"><div>${cards.join('')}</div></div>`;
  }
  const prevT = (document.getElementById('nowtemp') as HTMLElement | null)?.dataset.v;
  const kind = skyKind(n.code, night(n.time), f.air?.dust ?? 0);
  setSky(kind);
  setScene({ kind: kind as any, intensity: Math.min(1, (n.precip ?? 0) / 4 + (n.code >= 63 ? 0.3 : 0)), wind: n.wind ?? 0, windDir: n.dir ?? 270, cloud: n.cloud ?? 0, isNight: night(n.time) });
  $('now').innerHTML = `
    <button class="sharebtn" id="btn-share" aria-label="${t('share')}">⤴</button>
    ${staleNote ? `<div class="stale">📡 ${esc(staleNote)}</div>` : ''}
    <div class="place">${c.gps ? '📍 ' : ''}${esc(c.name)}<span class="muted small"> · ${Math.round(f.location.elevation)} m</span></div>
    <div class="nowcast">${nowcastLine(f.nowcast)}</div>
    <div class="big"><span class="emoji">${icoAt(n)}</span><span class="temp" id="nowtemp" data-v="${prevT ?? ''}">${prevT !== undefined ? prevT + '°' : deg(n.temp)}</span></div>
    <div class="cond">${lbl(n.code)} · ${t('feels')} ${deg(n.feels)}</div>
    <div class="minmax">↓ ${deg(d0?.tmin)} &nbsp; ↑ ${deg(d0?.tmax)}</div>
    <div class="facts">
      <span>💧 ${n.prob}% · ${n.precip ?? 0} mm</span>
      <span>💨 ${Math.round(n.wind)} km/h ${dir(n.dir)}${n.gust === null ? '' : ` (${Math.round(n.gust)})`}</span>
      <span>💦 ${Math.round(n.humidity)}%</span>
      ${f.air?.uv !== null && f.air?.uv !== undefined ? `<span>🔆 UV ${Math.round(f.air.uv)}</span>` : ''}
    </div>
    <div class="conf conf-${conf}">${t('confidence')} ${t(('conf_' + conf) as any)}${f.mode === 'backup' ? '' : ` · ${t('models_between', { a: deg(n.tmin), b: deg(n.tmax) })}`}</div>`;

  const h48 = f.hourly.slice(0, 48);
  countUp(document.getElementById('nowtemp'), Math.round(n.temp));
  $('hourly').innerHTML = `<div class="hwrap">${tempCurve(h48.map((h) => h.temp), h48.map((h) => h.prob))}<div class="hrow">${h48.map(hourCell).join('')}</div></div>`;
  const wmin = Math.min(...f.daily.map((d) => d.tmin)), wmax = Math.max(...f.daily.map((d) => d.tmax));
  $('daily').innerHTML = f.daily.map((d, i) => `
    <button class="d" data-day="${d.date}">
      <span class="dn">${dayLabel(d.date, i)}</span>
      <span class="e">${ico(d.code)}</span>
      <span class="p ${d.prob >= 50 ? 'wet' : ''}">${d.prob >= 20 ? d.prob + '%' : ''}</span>
      <span class="muted tn">${deg(d.tmin)}</span>
      ${rangeBar(d.tmin, d.tmax, wmin, wmax, i === 0 ? n.temp : undefined)}
      <span class="tx">${deg(d.tmax)}</span>
      <span class="dot conf-${d.confidence}"></span>
      <span class="dx">
        ${(d.rmax ?? d.precip) >= 0.5 ? `<span class="${(d.rmax ?? d.precip) >= 10 ? 'hi-r' : ''}">💧 ${rainSpan(d)}</span>` : ''}
        ${d.gust !== null ? `<span class="${d.gust >= 60 ? 'hi-w' : ''}">💨 ${d.gust} km/h</span>` : ''}
        ${d.sunH !== null && d.sunH !== undefined ? `<span>☀️ ${d.sunH} h</span>` : ''}
      </span>
    </button>
    <div class="dd" id="dd-${d.date}"><div></div></div>`).join('');

  const max = Math.max(...f.models.map((m) => m.weight));
  $('models').innerHTML = f.models.map((m) => `
    <div class="m">
      <span class="ml">${m.label}</span>
      <span class="bar"><i style="width:${Math.round((m.weight / max) * 100)}%"></i></span>
      <span class="mt">${deg(m.temp)}${m.precip ? ` · ${m.precip} mm` : ''}</span>
    </div>`).join('');
  const hm = new Date(f.generated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  $('ref').textContent = (f.reference ? t('ref_station', { s: f.reference.name, km: f.reference.km }) : f.mode === 'backup' ? t('ref_backup') : t('ref_none')) + ' ' + t('updated', { h: hm });
  renderMore(c, f);
}

function toggleDay(date: string) {
  const box = document.getElementById(`dd-${date}`);
  if (!box || !last) return;
  const open = !box.classList.contains('open');
  tick();
  document.querySelectorAll<HTMLElement>('.dd.open').forEach((e) => e.classList.remove('open'));
  document.querySelectorAll('.d.open').forEach((e) => e.classList.remove('open'));
  if (!open) return;
  const hs = last.hourly.filter((h) => h.time.startsWith(date));
  const rain = hs.reduce((a, h) => a + (h.precip ?? 0), 0);
  const gust = Math.max(...hs.map((h) => h.gust ?? 0));
  box.innerHTML = `<div>
    <div class="hourly"><div class="hwrap">${tempCurve(hs.map((h) => h.temp), hs.map((h) => h.prob))}<div class="hrow">${hs.map(hourCell).join('')}</div></div></div>
    <div class="ddsum small">
      <span>💧 ${t('rain_total', { v: rain.toFixed(1) })}</span>
      ${gust ? `<span>💨 ${t('gust_max', { v: Math.round(gust) })}</span>` : ''}
      <span>💦 ${t('humidity', { v: Math.round(hs.reduce((a, h) => a + h.humidity, 0) / (hs.length || 1)) })}</span>
    </div>
    <table class="ddt">${hs.filter((_, i) => i % 3 === 0).map((h) => `
      <tr><td>${h.time.slice(11, 13)}h</td><td>${icoAt(h)} ${lbl(h.code)}</td><td>${deg(h.temp)}</td><td>${h.prob}%</td><td>${Math.round(h.wind)} km/h ${dir(h.dir)}</td></tr>`).join('')}
    </table></div>`;
  requestAnimationFrame(() => box.classList.add('open'));
  box.previousElementSibling?.classList.add('open');
}

// ---------- Onglet Plus ----------
function renderMore(c: City, f: Forecast) {
  const a = f.air;
  const aqiCls = (x: number) => (x <= 20 ? 1 : x <= 40 ? 2 : x <= 60 ? 3 : x <= 80 ? 4 : 5);
  const uvTxt = (u: number) => (u < 3 ? t('uv_low') : u < 6 ? t('uv_mod') : u < 8 ? t('uv_high') : t('uv_vhigh'));
  const uvMax = f.sun?.[0]?.uvMax;
  $('air').innerHTML = !a ? '<p class="muted small">–</p>' : `
    <div class="kv"><span>${t('aqi')}</span><b class="aqi aqi-${aqiCls(a.aqi ?? 0)}">${a.aqi ?? '–'} · ${t(('aqi_' + aqiCls(a.aqi ?? 0)) as any)}</b></div>
    <div class="kv"><span>${t('uv')}</span><b>${a.uv ?? '–'}${uvMax ? ` (max ${uvMax})` : ''} · ${uvTxt(uvMax ?? a.uv ?? 0)}</b></div>
    <div class="kv"><span>${t('dust')}</span><b>${a.dust ?? '–'} µg/m³</b></div>
    <div class="kv"><span>PM10 / PM2.5</span><b>${a.pm10 ?? '–'} / ${a.pm25 ?? '–'} µg/m³</b></div>`;

  const p = prayerTimes(new Date(), c.lat, c.lon);
  const s0 = f.sun?.[0];
  const ram = hijriMonth() === 9;
  $('sun').innerHTML = `
    ${ram ? `<div class="ramadan"><b>${t('ramadan')}</b><div><span>${t('shour')} <b>${p.fajr}</b></span><span>${t('ftour')} <b>${p.maghrib}</b></span></div></div>` : ''}
    <div class="kv"><span>🌅 ${t('sunrise')}</span><b>${hhmm(s0?.sunrise ?? null) || p.sunrise}</b></div>
    <div class="kv"><span>🌇 ${t('sunset')}</span><b>${hhmm(s0?.sunset ?? null)}</b></div>
    <div class="prayers">
      ${(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).map((k) => `<div><span class="muted small">${t(k)}</span><b>${p[k]}</b></div>`).join('')}
    </div>`;
}

type Pass = { name: string; elevation: number; temp: number; tmin: number; snow24: number; depth?: number; status: string; report: { state: string; n: number; ts: number } | null };
async function renderPasses() {
  try {
    const { results } = await api<{ results: Pass[] }>('/api/passes');
    const ST: Record<string, string> = { ouvert: t('pass_open'), chaines: t('pass_chains'), ferme: t('pass_closed') };
    $('passes').innerHTML = results.map((p) => {
      const st = p.status === 'neige' ? t('pass_snow', { v: Math.round(p.snow24) }) : p.status === 'neige-faible' ? t('pass_snow_light') : p.status === 'verglas' ? t('pass_ice') : t('pass_ok');
      const rep = p.report ? `<div class="small rep-${p.report.state}">👥 ${ST[p.report.state] ?? p.report.state} · ${t('pass_reported', { m: Math.max(1, Math.round((Date.now() / 1000 - p.report.ts) / 60)), n: p.report.n })}</div>` : '';
      return `<div class="pass"><div class="kv"><span>${esc(p.name)} <span class="muted small">${p.elevation} m · ${deg(p.temp)} (min ${deg(p.tmin)})${p.depth ? ` · ❄️ ${p.depth} cm ${t('pass_ground')}` : ''}</span></span><b class="st-${p.status}">${st}</b></div>
        ${rep}<div class="pass-btns">${Object.entries(ST).map(([k, v]) => `<button data-pass="${esc(p.name)}" data-state="${k}">${v}</button>`).join('')}</div></div>`;
    }).join('') + `<p class="muted small">${t('pass_note')}</p>`;
  } catch { $('passes').innerHTML = '<p class="muted small">–</p>'; }
}
$('passes').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pass]');
  if (!b) return;
  tick();
  try {
    await api('/api/passes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: await get('device_key'), pass: b.dataset.pass, state: b.dataset.state }) });
    toast(t('report_sent')); renderPasses();
  } catch (err) { toast(String((err as Error).message)); }
});

async function renderScores(c: City) {
  try {
    const r = await api<{ station: { name: string; km: number } | null; results: { model: string; mae: number; n: number }[] }>(`/api/scores?lat=${c.lat}&lon=${c.lon}`);
    const LBL: Record<string, string> = { ecmwf_ifs025: 'ECMWF', icon_global: 'ICON (DWD)', gfs_seamless: 'GFS (NOAA)', meteofrance_arpege_world: 'ARPEGE', ukmo_global_deterministic_10km: 'UKMO', gem_global: 'GEM', jma_gsm: 'JMA' };
    const rows = r.results.filter((x) => x.n >= 12);
    $('scores').innerHTML = !rows.length ? `<p class="muted small">${t('reliability_none')}</p>` :
      `<p class="muted small">${esc(r.station?.name ?? '')} (${r.station?.km} km)</p>` +
      rows.map((x, i) => `<div class="kv"><span>${i === 0 ? '🏆 ' : ''}${LBL[x.model] ?? x.model}</span><b>${t('mae', { v: x.mae.toFixed(1) })}</b></div>`).join('');
  } catch { $('scores').innerHTML = '<p class="muted small">–</p>'; }
}

// ---------- Alertes poussées (modèle Firely) ----------
function alertZones() {
  const out: { slot: string; name: string; lat: number; lon: number }[] = [];
  const g = cities.find((c) => c.gps);
  if (g) out.push({ slot: 'gps', name: g.name, lat: g.lat, lon: g.lon });
  cities.forEach((c, i) => { if (!c.gps && c.alert !== false) out.push({ slot: `f${i}`, name: c.name, lat: c.lat, lon: c.lon }); });
  return out.slice(0, MAX_ZONES);
}

function renderZones() {
  const z = alertZones();
  const on = new Set(z.map((x) => x.name));
  const full = z.length >= MAX_ZONES;
  ($('notif-on') as HTMLInputElement).checked = notifOn;
  $('nopts').hidden = !notifOn;
  document.querySelectorAll<HTMLElement>('#nlevel button').forEach((b) => b.classList.toggle('on', (b.dataset.all === '1') === allOn));
  $('nlevel-note').textContent = t(allOn ? 'all_alerts_note' : 'ess_note');
  $('ntypes').innerHTML = NTYPES.map((k) => { const v = k === 'mer' ? seaOn : !muted.has(k); return `<button type="button" data-t="${k}" class="${v ? 'on' : ''}" aria-pressed="${v}">${t(('a_' + k) as any)}</button>`; }).join('');
  $('zones').innerHTML = cities.map((c, i) => `
      <label class="zone"><input type="checkbox" data-z="${i}" ${c.gps ? 'checked disabled' : on.has(c.name) ? 'checked' : ''} ${!on.has(c.name) && full ? 'disabled' : ''}/>
      ${c.gps ? '📍 ' : ''}${esc(c.name)}</label>`).join('') + `<p class="muted small">${t(cities.length ? 'zones_note' : 'n_noplace')}</p>`;
}
const NTYPES = ['neige', 'pluie', 'orage', 'vent', 'canicule', 'gel', 'sable', 'feu', 'mer'];
let muted = new Set<string>(); // phénomènes refusés
get('muted').then((v) => { muted = new Set((v ?? '').split(',').filter(Boolean)); });
let allOn = false;
get('all_alerts').then((v) => { allOn = v === '1'; });
let seaOn = false;
get('sea_alerts').then((v) => { seaOn = v === '1'; });

let tokenP: Promise<string> | null = null;
function fcmToken(): Promise<string> {
  if (!tokenP) tokenP = new Promise((res, rej) => {
    PushNotifications.addListener('registration', (x) => res(x.value));
    PushNotifications.addListener('registrationError', (e) => { tokenP = null; rej(e); });
    PushNotifications.addListener('pushNotificationReceived', () => refresh());
    PushNotifications.register();
  });
  return tokenP;
}
const b64ToU8 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

let pushTimer: number | undefined;
async function pushSync(ask: boolean) {
  if (!notifOn) return;
  if (!ask) { clearTimeout(pushTimer); pushTimer = window.setTimeout(() => doPushSync(false), 2000); return; }
  return doPushSync(true);
}
async function doPushSync(ask: boolean) {
  if (!notifOn) return;
  if (!alertZones().length && !(await get('push_id'))) return; // aucun lieu : rien à surveiller, on ne demande pas encore l'autorisation
  try {
    let body: Record<string, unknown>;
    if (NATIVE) {
      if (!(await Bridge.hasFirebase().catch(() => ({ value: false }))).value) return;
      let p = await PushNotifications.checkPermissions();
      if (p.receive !== 'granted' && (ask || p.receive === 'prompt' || p.receive === 'prompt-with-rationale')) p = await PushNotifications.requestPermissions();
      if (p.receive !== 'granted') return;
      await PushNotifications.createChannel({ id: 'alertes', name: 'Alertes météo', description: 'Neige, orages, pluie, vent, chaleur, gel, sable', importance: 5, visibility: 1 }).catch(() => {});
      body = { kind: 'fcm', token: await fcmToken() };
    } else {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') {
        if (!ask || (await Notification.requestPermission()) !== 'granted') return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { publicKey } = await api<{ publicKey: string }>('/api/push/key');
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) });
      }
      const j = sub.toJSON();
      body = { kind: 'web', subscription: { endpoint: j.endpoint, keys: j.keys } };
    }
    const payload = JSON.stringify({ ...body, id: await get('push_id'), zones: alertZones(), lang: getLang(), summary: await summaryPrefs(), sea: seaOn, all: allOn, muted: [...muted] });
    const sig = String(payload.length) + ':' + [...payload].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0);
    const day = new Date().toISOString().slice(0, 10);
    if (!ask && (await get('push_sig')) === `${sig}:${day}`) return; // inchangé aujourd'hui
    const r = await api<{ id: string }>('/api/push/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
    if (r.id) { await set('push_id', r.id); await set('push_sig', `${sig}:${day}`); }
  } catch (e) { console.warn('alertes', e); }
}

// ---------- Onglet Carte ----------
type MapPoint = { name?: string; lat: number; lon: number; t: number[]; p: number[]; c: number[] };
type Grid = { lat0: number; lon0: number; dlat: number; dlon: number; nlat: number; nlon: number; p: number[][] };
let map: L.Map | null = null;
let mapData: { times: string[]; now: number; points: MapPoint[]; grids: Grid[] } | null = null;
let rasters: L.ImageOverlay[] = [];
const frameCache = new Map<string, string>(); // `${grille}:${pas}` → image
let drawnLayer = '';
let layer = 'rain';
let overlay: L.LayerGroup | null = null;
let radar: L.TileLayer | null = null;
let radarFrames: { time: number; path: string }[] = [];
let radarHost = '';
let playing: number | undefined;

function initMap() {
  if (map) { setTimeout(() => map!.invalidateSize(), 50); return; }
  map = L.map('map', { zoomControl: false, zoomSnap: 0.5, minZoom: 3, maxZoom: 10 }).fitBounds(DZ_BOUNDS);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>'); // sans drapeau
  baseTiles('Base', { attribution: 'Esri' }).addTo(map);
  baseTiles('Reference').addTo(map);
  overlay = L.layerGroup().addTo(map);
  const c = cities[current];
  if (c) map.setView([c.lat, c.lon], 7);
  map.on('zoomend', () => { if (layer === 'week') drawWeek(); });
  loadMap();
}

/** En Algérie : carte nationale ; ailleurs : carte autour de la ville sélectionnée. */
let loadedKey = '';
function mapKey() { const c = cities[current]; return inDZ(c) || !c ? 'dz' : `${Math.round(c.lat)},${Math.round(c.lon)}`; }
async function loadMap() {
  const c = cities[current], key = mapKey();
  loadedKey = key;
  clearRasters(); drawnLayer = '';
  try { mapData = await api(key === 'dz' ? '/api/map' : `/api/map?lat=${c.lat}&lon=${c.lon}`); } catch { mapData = null; }
  const r = $('hour') as HTMLInputElement;
  if (mapData) { r.max = String((mapData.times.length - 1) * 4); r.value = String(mapData.now * 4); }
  drawLayer();
}

// Échelle de couleurs façon radar (mm/h) — transparent sous 0,05 mm
const RADAR: [number, [number, number, number, number]][] = [
  [0.05, [120, 190, 255, 110]], [0.3, [60, 150, 255, 170]], [1, [30, 200, 120, 200]], [2, [250, 230, 60, 215]],
  [4, [255, 150, 40, 225]], [8, [240, 50, 50, 235]], [15, [210, 40, 220, 245]],
];
function radarRGBA(mm: number): [number, number, number, number] {
  let c: [number, number, number, number] = [0, 0, 0, 0];
  for (const [th, col] of RADAR) if (mm >= th) c = col;
  return c;
}

/** Image d'une grille pour un instant fractionnaire (interpolation entre 2 heures), lissée par le navigateur. */
function gridImage(g: Grid, f: number, k: number, color = radarRGBA, prefix = 'r'): string {
  const key = `${prefix}:${loadedKey}:${k}:${f}`;
  const hit = frameCache.get(key);
  if (hit) return hit;
  const h0 = Math.floor(f), h1 = Math.min(g.p.length - 1, h0 + 1), w = f - h0;
  const src = document.createElement('canvas'); src.width = g.nlon; src.height = g.nlat;
  const ctx = src.getContext('2d')!; const img = ctx.createImageData(g.nlon, g.nlat);
  for (let i = 0; i < g.nlat * g.nlon; i++) {
    const v0 = g.p[h0]?.[i] ?? 0, v1 = g.p[h1]?.[i] ?? 0;
    const mm = v0 < 0 || v1 < 0 ? -1 : v0 * (1 - w) + v1 * w;
    const [r, gg, b, a] = color(mm);
    img.data.set([r, gg, b, a], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  const big = document.createElement('canvas'); big.width = g.nlon * 10; big.height = g.nlat * 10;
  const bx = big.getContext('2d')!; bx.imageSmoothingEnabled = true; bx.imageSmoothingQuality = 'high';
  bx.filter = 'blur(4px)';
  bx.drawImage(src, 0, 0, big.width, big.height);
  const url = big.toDataURL();
  if (frameCache.size > 400) frameCache.clear();
  frameCache.set(key, url);
  return url;
}

function drawRasters(f: number) {
  if (!map || !mapData) return;
  mapData.grids.forEach((g, k) => {
    const url = gridImage(g, f, k);
    const bounds = L.latLngBounds([g.lat0 - (g.nlat - 0.5) * g.dlat, g.lon0 - g.dlon / 2], [g.lat0 + g.dlat / 2, g.lon0 + (g.nlon - 0.5) * g.dlon]);
    if (rasters[k]) rasters[k].setUrl(url).setBounds(bounds);
    else rasters[k] = L.imageOverlay(url, bounds, { opacity: 0.85, interactive: false }).addTo(map!);
  });
}
function clearRasters() { rasters.forEach((r) => r.remove()); rasters = []; waveRaster?.remove(); waveRaster = null; }

// Couche « Vagues » (Méditerranée algérienne, 24 h)
let seaData: { times: string[]; now: number; grid: { lat0: number; lon0: number; dlat: number; dlon: number; nlat: number; nlon: number; h: number[][]; d: number[][] } } | null = null;
let waveRaster: L.ImageOverlay | null = null;
async function drawWaves(step: number) {
  if (!map) return;
  if (!seaData) { try { seaData = await api('/api/sea-map'); } catch { return; } }
  const sd = seaData!, g = sd.grid;
  const hNow = mapData ? step / 4 - mapData.now : 0;
  const f = Math.max(0, Math.min(sd.times.length - 1, sd.now + hNow));
  const url = gridImage({ lat0: g.lat0, lon0: g.lon0, dlat: g.dlat, dlon: g.dlon, nlat: g.nlat, nlon: g.nlon, p: g.h }, f, 9, waveRGBA, 'w');
  const bounds = L.latLngBounds([g.lat0 - (g.nlat - 0.5) * g.dlat, g.lon0 - g.dlon / 2], [g.lat0 + g.dlat / 2, g.lon0 + (g.nlon - 0.5) * g.dlon]);
  if (waveRaster) waveRaster.setUrl(url); else waveRaster = L.imageOverlay(url, bounds, { opacity: 0.8, interactive: false }).addTo(map);
  timeLabel(step);
}

const rainColor = (mm: number) => (mm >= 10 ? '#d63aff' : mm >= 5 ? '#ff3b3b' : mm >= 2 ? '#ff9b2f' : mm >= 1 ? '#ffe14d' : mm >= 0.3 ? '#3fd3ff' : mm >= 0.1 ? '#2a87c9' : '');
const tempColor = (x: number) => (x <= -5 ? '#7b61ff' : x <= 0 ? '#4f8cff' : x <= 8 ? '#3fc2ff' : x <= 15 ? '#2aa39c' : x <= 22 ? '#9bd25b' : x <= 28 ? '#ffd84d' : x <= 34 ? '#ff9a3c' : x <= 40 ? '#ff5a5a' : '#b0124a');

function drawLayer() {
  if (!map || !overlay) return;
  // Animation du radar : seule l'image change, les marqueurs restent en place
  if ((layer === 'rain' || layer === 'waves') && drawnLayer === `${layer}:${loadedKey}` && mapData) {
    const step = +($('hour') as HTMLInputElement).value;
    if (layer === 'rain') { drawRasters(step / 4); timeLabel(step); } else drawWaves(step);
    return;
  }
  drawnLayer = layer === 'rain' || layer === 'waves' ? `${layer}:${loadedKey}` : '';
  overlay.clearLayers();
  if (radar) { map.removeLayer(radar); radar = null; }
  clearRasters();
  const step = +($('hour') as HTMLInputElement).value;
  $('timebar').hidden = layer === 'reports' || layer === 'week';
  $('mdays').hidden = layer !== 'week';
  $('mapnote').textContent = layer === 'radar' ? t('radar_note') : layer === 'sat' ? t('sat_note') : layer === 'rain' ? t('rain_note') : '';
  if (layer === 'radar') { drawRadar(step); return; }
  if (layer === 'waves') { drawWaves(step); youAreHere(); return; }
  if (layer === 'sat') { drawSat(); return; }
  if (layer === 'reports') { drawReports(); return; }
  if (layer === 'week') { drawWeek(true); return; }
  if (!mapData) return;
  const f = step / 4, h = Math.round(f);
  timeLabel(step);
  if (layer === 'rain') {
    drawRasters(f);
    for (const p of mapData.points) if (p.name) L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'dotcity', html: '<i></i>', iconSize: [6, 6] }) }).bindTooltip(`${p.name} · ${p.p[h] ?? 0} mm`).addTo(overlay);
    youAreHere();
    return;
  }
  for (const p of mapData.points) {
    const x = p.t[h];
    const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'tlabel', html: `<b style="background:${tempColor(x)}">${x}°</b>`, iconSize: [34, 20] }) }).addTo(overlay);
    if (p.name) m.bindTooltip(p.name);
  }
  youAreHere();
}

// Couche « 7 jours » : maximum, minimum et temps de chaque ville pour le jour choisi
let weekDay = 1;
async function drawWeek(open = false) {
  const w = await loadWeek(api);
  if (!map || !overlay || layer !== 'week') return;
  if (!w) { $('mapnote').textContent = t('offline_nodata'); return; }
  const show = () => placeTags(map!, overlay!, tagsOf(w, weekDay, (c) => ico(c)));
  if (open) {
    dayChips($('mdays'), w, weekDay, null, (i) => { tick(); weekDay = i; show(); });
    map.invalidateSize();
    if (mapKey() === 'dz' && map.getZoom() > 6) map.fitBounds(DZ_BOUNDS, { animate: false });
  }
  show();
}

function timeLabel(step: number) {
  if (!mapData) return;
  const tm = mapData.times[Math.floor(step / 4)] ?? '';
  const min = String((step % 4) * 15).padStart(2, '0');
  const rel = step - mapData.now * 4;
  $('hourlbl').textContent = `${tm.slice(11, 13)}:${min}${rel === 0 ? ' · ' + t('hour_now') : rel < 0 ? ' · ' + t('past') : ''}`;
}

/** Position de la ville sélectionnée (point pulsant), utile surtout hors d'Algérie. */
function youAreHere() {
  const c = cities[current];
  if (!c || !overlay) return;
  L.marker([c.lat, c.lon], { icon: L.divIcon({ className: 'here', html: '<i></i>', iconSize: [16, 16] }), zIndexOffset: 1000 })
    .bindTooltip(`${c.gps ? '📍 ' : ''}${c.name}${last ? ` · ${deg(last.current.temp)}` : ''}`).addTo(overlay);
}

/** Pluie observée par satellite (NASA GPM IMERG, 30 min, ~5 h de délai). */
function drawSat() {
  if (!map) return;
  const d = new Date(Date.now() - 6 * 3600e3);
  d.setUTCMinutes(d.getUTCMinutes() < 30 ? 0 : 30, 0, 0);
  const iso = d.toISOString().slice(0, 19) + 'Z';
  $('hourlbl').textContent = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  radar = L.tileLayer(`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/${iso}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
    { opacity: 0.8, maxNativeZoom: 6, maxZoom: 10, attribution: 'NASA GIBS / GPM IMERG' }).addTo(map);
}

async function drawRadar(h: number) {
  try {
    if (!radarFrames.length) {
      const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
      radarHost = j.host; radarFrames = j.radar?.past ?? [];
    }
    const mx = +($('hour') as HTMLInputElement).max || 1;
    const fr = radarFrames[Math.min(radarFrames.length - 1, Math.round((h / mx) * (radarFrames.length - 1)))];
    if (!fr || !map) return;
    $('hourlbl').textContent = new Date(fr.time * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    radar = L.tileLayer(`${radarHost}${fr.path}/256/{z}/{x}/{y}/2/1_1.png`, { opacity: 0.75, maxNativeZoom: 7, maxZoom: 10, attribution: '<a href="https://www.rainviewer.com" target="_blank">Weather data by RainViewer</a>' }).addTo(map);
  } catch { $('mapnote').textContent = t('radar_note'); }
}

const REPORT_ICO: Record<string, string> = { soleil: '☀️', nuages: '☁️', pluie: '🌧️', averse: '🌦️', orage: '⛈️', grele: '🧊', neige: '❄️', brouillard: '🌫️', sable: '🌪️', vent: '💨' };
let reports: { kind: string; lat: number; lon: number; ts: number }[] = [];
async function loadReports() {
  try { reports = (await api<{ results: typeof reports }>('/api/reports')).results; } catch { reports = []; }
  const c = cities[current];
  const near = c ? reports.filter((r) => Math.hypot((r.lat - c.lat) * 111, (r.lon - c.lon) * 90) < 30) : [];
  $('near-reports').innerHTML = !near.length ? `<p class="muted small">${t('reports_none')}</p>` :
    near.slice(0, 12).map((r) => `<div class="kv"><span>${t(('r_' + r.kind) as any)}</span><b class="muted small">${ago(r.ts)}</b></div>`).join('');
}
function drawReports() {
  if (!overlay) return;
  for (const r of reports) L.marker([r.lat, r.lon], { icon: L.divIcon({ className: 'mlabel', html: `<span>${REPORT_ICO[r.kind] ?? '•'}</span>`, iconSize: [26, 26] }) })
    .bindTooltip(`${t(('r_' + r.kind) as any)} · ${ago(r.ts)}`).addTo(overlay);
}

async function sendReport(kind: string) {
  ($('report') as HTMLDialogElement).close();
  const g = (await locate(false)) ?? cities.find((c) => c.gps) ?? null;
  if (!g) { toast(t('report_need_gps')); return; }
  try {
    await api('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: await get('device_key'), kind, lat: g.lat, lon: g.lon }) });
    toast(t('report_sent'));
    await loadReports(); drawLayer();
  } catch (e) { toast(String((e as Error).message)); }
}

// ---------- Navigation ----------
/** Onglets Vigilance et Mer : toujours sur la ville choisie en haut. */
function drawVig() {
  const c = cities[current];
  renderVigilance(api, c ? { name: c.name, lat: c.lat, lon: c.lon, gps: c.gps, dz: inDZ(c), official: last?.official ?? [], own: (last?.alerts ?? []) as any } : undefined).catch((e) => toast(String(e.message ?? e)));
}
let seaFor = '';
function drawSea() {
  const c = cities[current]; seaFor = c ? `${c.lat},${c.lon}` : '';
  renderSea(api, c ? { lat: c.lat, lon: c.lon } : undefined).catch((e) => toast(String(e.message ?? e)));
}
function showTab(name: string) {
  tab = name;
  tick();
  pauseFx(name === 'map' || name === 'vig');
  for (const n of ['weather', 'vig', 'sea', 'map', 'more']) $(`tab-${n}`).hidden = n !== name;
  document.body.dataset.tab = name;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.tab === name));
  if (name === 'map') { initMap(); loadReports().then(drawLayer); }
  if (name === 'vig') drawVig();
  if (name === 'sea') drawSea();
  if (name === 'more') { renderPasses(); const c = cities[current]; if (c) renderScores(c); }
  if (name === 'weather' && !cities.length) refresh();
  window.scrollTo(0, 0);
}

async function refresh() {
  lastRefresh = Date.now();
  renderCities();
  const c = cities[current];
  document.body.classList.toggle('nocity', !c);
  if (!c) {
    last = null; $('alerts').innerHTML = '';
    if (!geoBusy) $('w-geo').textContent = t('w_geo');
    const h = +dzNow().slice(11, 13), dark = h < 7 || h >= 18; // pas de soleil la nuit sur l'accueil
    setSky(dark ? 'night' : 'clear'); setScene({ kind: dark ? 'night' : 'clear', intensity: 0, wind: 0, windDir: 270, cloud: 0, isNight: dark });
    welcomeAlerts(api);
    if (tab === 'weather') showWelcome({ api, icon: (code) => icoAt({ code, time: dzNow() }), dayIcon: ico, pick: (p) => { tick(); addCity(p); } });
    return;
  }
  const key = `fc:${c.lat.toFixed(2)},${c.lon.toFixed(2)}`;
  const cached = await get(key);
  if (cached) { try { const f = freshen(JSON.parse(cached)); const a = ageText(f.generated); staleNote = a.m > 90 ? t('data_from', { d: a.d }) : ''; render(c, f); if (tab === 'vig') drawVig(); } catch { /* cache invalide */ } }
  else {
    $('now').innerHTML = '<div class="skel"></div><div class="skel s2"></div><div class="skel s3"></div>';
    if (tab === 'vig') $('vlocal').innerHTML = `<section class="card"><h2>${esc(c.name)}</h2><div class="skel s2"></div></section>`;
  }
  if (tab === 'sea' && seaFor !== `${c.lat},${c.lon}`) drawSea();
  try {
    const f = await api<Forecast>(`/api/forecast?lat=${c.lat}&lon=${c.lon}`);
    staleNote = sourceNote(f);
    if (cities[current] === c) { render(c, freshen(f)); if (tab === 'vig') drawVig(); }
    prefetchCities();
    if (toolsKey !== key) { toolsKey = key; toolsCityChanged(); }
    set(key, JSON.stringify(f));
  } catch (e) {
    if (!cached) $('now').innerHTML = `<div class="loading">${navigator.onLine ? t('error_load', { e: esc(String((e as Error).message)) }) : t('offline_nodata')}</div>`;
    else if (cities[current] === c && last) { const a = ageText(last.generated); staleNote = t(navigator.onLine ? 'src_down' : 'offline_from', { d: a.d }); render(c, last); }
  }
  if (tab === 'more') renderScores(c);
  if (map && tab === 'map') { map.setView([c.lat, c.lon], Math.max(map.getZoom(), 7)); if (mapKey() !== loadedKey) loadMap(); }
}

// ---------- Interactions ----------
let geoBusy = false;
$('w-geo').addEventListener('click', async () => {
  if (geoBusy) return;
  geoBusy = true; tick(); $('w-geo').textContent = t('w_geo_wait');
  const g = await locate(true);
  geoBusy = false; $('w-geo').textContent = t('w_geo');
  if (!g) toast(t('w_geo_no'));
});
$('w-search').addEventListener('click', () => $('btn-search').click());
$('walert').addEventListener('click', () => { tick(); showTab('vig'); });
$('cities').addEventListener('click', async (e) => {
  const el = e.target as HTMLElement;
  if (el.dataset.del) {
    const i = +el.dataset.del;
    if (i !== current) { selectCity(i); return; } // le × ne supprime que la ville affichée
    tick();
    const chip = el.closest<HTMLElement>('.chip')!;
    chip.classList.add('bye');
    setTimeout(async () => { cities.splice(i, 1); current = 0; await save(); refresh(); }, 180);
    return;
  }
  const b = el.closest<HTMLElement>('[data-i]');
  if (!b) return;
  const i = +b.dataset.i!;
  selectCity(i, Math.sign(i - current));
});
$('beaches').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-beach]');
  if (b) { tick(); toggleBeach(api, b.dataset.beach!); }
});
$('daily').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
  if (b) toggleDay(b.dataset.day!);
});
$('tabs').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (b) showTab(b.dataset.tab!);
});
$('layers').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-layer]');
  if (!b) return;
  layer = b.dataset.layer!;
  document.querySelectorAll('#layers button').forEach((x) => x.classList.toggle('on', x === b));
  drawLayer();
});
$('hour').addEventListener('input', drawLayer);
$('play').addEventListener('click', () => {
  if (playing) { clearInterval(playing); playing = undefined; $('play').textContent = '▶'; return; }
  $('play').textContent = '⏸';
  playing = window.setInterval(() => {
    const r = $('hour') as HTMLInputElement;
    r.value = String((+r.value + 1) % (+r.max + 1)); drawLayer();
  }, layer === 'rain' ? 220 : 700);
});
$('btn-report').addEventListener('click', () => {
  $('kinds').innerHTML = REPORT_KINDS.map((k) => `<button type="button" data-kind="${k}">${t(('r_' + k) as any)}</button>`).join('');
  ($('report') as HTMLDialogElement).showModal();
});
$('kinds').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]');
  if (b) sendReport(b.dataset.kind!);
});
$('langs').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lang]');
  if (!b) return;
  setLang(b.dataset.lang as Lang);
  await set('lang', b.dataset.lang!);
  document.querySelectorAll('#langs button').forEach((x) => x.classList.toggle('on', x === b));
  refresh(); pushSync(false);
  if (map) drawLayer();
});

$('locktoggle').addEventListener('change', async (e) => {
  await set('lock_alert', (e.target as HTMLInputElement).checked ? '1' : '0');
  if (Capacitor.getPlatform() === 'android') Bridge.refresh().catch(() => {});
});
// Apparence
const segOn = (id: string, k: string, v: string) => document.querySelectorAll<HTMLElement>(`#${id} button`).forEach((b) => b.classList.toggle('on', b.dataset[k] === v));
$('themes').addEventListener('click', async (e) => { const v = (e.target as HTMLElement).closest<HTMLElement>('[data-th]')?.dataset.th as Theme; if (!v) return; tick(); setTheme(v); segOn('themes', 'th', v); await set('theme', v); });
$('sizes').addEventListener('click', async (e) => { const v = (e.target as HTMLElement).closest<HTMLElement>('[data-sz]')?.dataset.sz as Size; if (!v) return; tick(); setSize(v); segOn('sizes', 'sz', v); await set('size', v); });
$('fxtoggle').addEventListener('change', async (e) => {
  const on = (e.target as HTMLInputElement).checked;
  setFxEnabled(on); await set('fx_on', on ? '1' : '0');
});
// ---------- Réglages des notifications (cloche en haut, ou onglet Plus) ----------
const ndlg = $('notifdlg') as HTMLDialogElement;
async function openNotif() {
  tick(); renderZones(); if (!ndlg.open) ndlg.showModal();
  if (notifOn && !(await get('push_id'))) pushSync(true); // autorisation du téléphone pas encore donnée
}
$('btn-notif').addEventListener('click', openNotif);
$('open-notif').addEventListener('click', openNotif);
$('notif-close').addEventListener('click', () => ndlg.close());
ndlg.addEventListener('click', (e) => { if (e.target === ndlg) ndlg.close(); });
$('notif-on').addEventListener('change', async (e) => {
  notifOn = (e.target as HTMLInputElement).checked;
  await set('notif_on', notifOn ? '1' : '0');
  if (notifOn) pushSync(true);
  else {
    const id = await get('push_id');
    if (id) fetch(`${API}/api/push/${id}`, { method: 'DELETE' }).catch(() => {});
    await Preferences.remove({ key: 'push_id' });
  }
  renderCities(); renderZones();
});
$('nlevel').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-all]'); if (!b) return;
  allOn = b.dataset.all === '1'; tick(); renderZones(); await set('all_alerts', allOn ? '1' : '0'); pushSync(false);
});
$('ntypes').addEventListener('click', async (e) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('[data-t]')?.dataset.t; if (!k) return;
  tick();
  if (k === 'mer') { seaOn = !seaOn; await set('sea_alerts', seaOn ? '1' : '0'); }
  else { if (muted.has(k)) muted.delete(k); else muted.add(k); await set('muted', [...muted].join(',')); }
  renderZones(); pushSync(false);
});
// Notification touchée : compteur anonyme par type d'alerte
if (NATIVE) PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
  const k = a.notification?.data?.k;
  if (k) fetch(`${API}/api/push/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k }) }).catch(() => {});
}).catch(() => {});
$('zones').addEventListener('change', async (e) => {
  const el = e.target as HTMLInputElement;
  const c = cities[+el.dataset.z!];
  if (!c) return;
  c.alert = el.checked;
  await save(); renderZones();
});

const dlg = $<HTMLDialogElement>('search');
$('btn-search').addEventListener('click', () => { dlg.showModal(); ($('q') as HTMLInputElement).focus(); });
let timer: number | undefined;
$('q').addEventListener('input', (e) => {
  clearTimeout(timer);
  const q = (e.target as HTMLInputElement).value;
  timer = window.setTimeout(async () => {
    const r = await search(q).catch(() => [] as City[]);
    $('results').innerHTML = r.map((c, i) => `<li data-r="${i}"><b>${esc(c.name)}</b> <span class="muted small">${esc(c.region ?? '')}</span></li>`).join('') || (q.length > 1 ? `<li class="muted">${t('no_result')}</li>` : '');
    $('results').onclick = (ev) => {
      const li = (ev.target as HTMLElement).closest<HTMLElement>('[data-r]');
      if (li) addCity(r[+li.dataset.r!]);
    };
  }, 250);
});
$('btn-geo').addEventListener('click', () => { dlg.close(); locate(true); });

async function addCity(c: City) {
  const i = cities.findIndex((x) => !x.gps && Math.abs(x.lat - c.lat) < 0.01 && Math.abs(x.lon - c.lon) < 0.01);
  if (!cities.length) lastPing = 0; // première ville choisie : la zone (~10 km) compte tout de suite dans les statistiques
  if (i >= 0) current = i; else { cities.push(c); current = cities.length - 1; }
  dlg.close(); ($('q') as HTMLInputElement).value = ''; $('results').innerHTML = '';
  await save(); refresh(); sendPing();
}

// ---------- Liens vers un lieu (partage, widgets) : https://meteo.amn-conseil.fr/l?lat=…&lon=…&n=… ----------
const placeLink = (c: City) => `https://meteo.amn-conseil.fr/l?lat=${c.lat.toFixed(3)}&lon=${c.lon.toFixed(3)}&n=${encodeURIComponent(c.name)}`;
let linkOpened = false;
async function openLink(href: string | undefined | null) {
  if (!href) return false;
  try {
    const u = new URL(href);
    if (u.pathname !== '/l') return false;
    const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
    const name = (u.searchParams.get('n') ?? '').slice(0, 60) || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    linkOpened = true;
    // lien d'un widget vers la position : on reste sur la position
    const g = cities.findIndex((x) => x.gps && Math.abs(x.lat - lat) < 0.02 && Math.abs(x.lon - lon) < 0.02);
    if (g >= 0) { current = g; await save(); refresh(); }
    else await addCity({ name, lat, lon });
    if (!NATIVE) history.replaceState(null, '', '/');
    if (tab !== 'weather') showTab('weather');
    return true;
  } catch { return false; }
}
if (NATIVE) App.addListener('appUrlOpen', (e) => { openLink(e.url); });

$('alerts').addEventListener('click', (e) => {
  const sum = (e.target as HTMLElement).closest<HTMLElement>('[data-sum]');
  if (sum) { tick(); alertsOpen = alertsOpen ? '' : sum.dataset.sum!; sum.setAttribute('aria-expanded', String(!!alertsOpen)); return; }
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-off]');
  const a = b && last && officialNow(last)[+b.dataset.off!];
  if (a) { tick(); openOfficial(a); }
});
$('now').addEventListener('click', async (e) => {
  if (!(e.target as HTMLElement).closest('#btn-share') || !last) return;
  const c = cities[current], n = last.current, d = last.daily[0];
  const al = (last.alerts ?? [])[0];
  const txt = `${c.name} : ${deg(n.temp)}, ${lbl(n.code)} (↓${deg(d?.tmin)} ↑${deg(d?.tmax)}). ${nowcastLine(last.nowcast)}${al ? `\n⚠️ ${al.title} (vigilance ${al.level})` : ''}\n${placeLink(c)}`;
  const ok = await shareImage({ city: c.name, temp: Math.round(n.temp), icon: icoAt(n), cond: lbl(n.code), tmin: d?.tmin, tmax: d?.tmax, line: nowcastLine(last.nowcast),
    hours: last.hourly.slice(1, 7).map((h) => ({ h: h.time.slice(11, 13) + 'h', i: icoAt(h), t: Math.round(h.temp) })), sky: document.body.dataset.sky ?? 'clear' }, txt).catch(() => false);
  if (!ok && (await share('DZ Météo', txt, placeLink(c))) === 'copied') toast(t('copied'));
});
onSwipe($('now'), async (d) => {
  if (cities.length < 2) return;
  selectCity((current + d + cities.length) % cities.length, d);
});
pullToRefresh(async () => {
  await refresh();
  if (tab === 'sea') drawSea();
});

let lastRefresh = 0;
let toolsKey = '';
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  // Retour après 30 min ou plus : on revient sur la position, comme à l'ouverture
  const back = hiddenAt && Date.now() - hiddenAt > 30 * 60e3;
  if (back) prefetched = false;
  if (back && cities.some((c) => c.gps)) { current = 0; locate(true); sendPing(); return; }
  if (Date.now() - lastRefresh < 120_000) return;
  refresh(); if (cities.some((c) => c.gps)) locate(false);
  sendPing();
});
// ---------- Statistiques anonymes (identifiant aléatoire, version, langue, zone ~10 km) ----------
let lastPing = 0;
async function sendPing() {
  if (Date.now() - lastPing < 10 * 60e3) return;
  lastPing = Date.now();
  const c = cities.find((x) => x.gps) ?? cities[current];
  let version = __APP_VERSION__;
  if (NATIVE) { try { const i = await App.getInfo(); version = `${i.version} (${i.build})`; } catch { /* web */ } }
  fetch(`${API}/api/ping`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ device: await get('device_key'), platform: Capacitor.getPlatform(), version, lang: getLang(), lat: c?.lat, lon: c?.lon, push: notifOn && !!(await get('push_id')) }) }).catch(() => {});
}

// ---------- Mises à jour ----------
function updateBanner(text: string, btn: string, onGo: () => void, onLater?: () => void) {
  let el = document.getElementById('upd');
  if (!el) { el = document.createElement('div'); el.id = 'upd'; el.className = 'upd'; document.body.appendChild(el); }
  el.innerHTML = `<span>⬆️ ${esc(text)}</span><span><button class="later">${t('upd_later')}</button><button class="go">${btn}</button></span>`;
  el.querySelector<HTMLButtonElement>('.go')!.onclick = () => { el!.remove(); onGo(); };
  el.querySelector<HTMLButtonElement>('.later')!.onclick = () => { el!.remove(); onLater?.(); };
}

/** Appli Android : compare son numéro de build à la dernière version publiée. */
async function checkApkUpdate() {
  // Version Google Play : les mises à jour passent par le Play Store (règle Google)
  if (Capacitor.getPlatform() !== 'android' || import.meta.env.VITE_STORE === 'play') return;
  try {
    const info = await App.getInfo();
    const v = await api<{ code: number; name: string; apk: string | null }>('/api/version');
    const mine = parseInt(info.build, 10) || 0;
    if (!v.apk || v.code <= mine || (await get('upd_skip')) === String(v.code)) return;
    updateBanner(t('upd_title', { v: v.name }), t('upd_btn'),
      () => Browser.open({ url: v.apk! }),
      () => set('upd_skip', String(v.code)));
  } catch { /* hors ligne */ }
}

if ('serviceWorker' in navigator && !NATIVE) {
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  });
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) updateBanner(t('upd_web'), t('upd_reload'), () => location.reload());
    hadController = true;
  });
}
if (NATIVE) App.addListener('resume', () => { checkApkUpdate(); });

initFx(() => tick(true));
initTools({ api, city: () => cities[current], cities: () => cities, forecast: () => last, get, set, onSummaryChange: () => { if (notifOn) doPushSync(true); else toast(t('zones_off')); }, pick: addCity, locate: () => locate(true), search });

// Animation d'ouverture : environ 3 s, un toucher la passe ; les prévisions se chargent pendant ce temps
let endSplash: () => void = () => {};
const splashDone = new Promise<void>((done) => {
  const sp = document.getElementById('splash');
  if (!sp) return done();
  let ended = false;
  endSplash = () => { if (ended) return; ended = true; sp.classList.add('out'); setTimeout(() => { sp.remove(); done(); }, 450); };
  sp.addEventListener('click', () => endSplash());
  sp.querySelector('.slogan')!.addEventListener('animationend', () => setTimeout(endSplash, 350));
  setTimeout(endSplash, matchMedia('(prefers-reduced-motion: reduce)').matches ? 700 : 4500); // sécurité
});

/** Avis Google Play : après 4 jours d'utilisation, 25 s de lecture calme, et pas plus d'une demande tous les 4 mois. */
async function reviewLater() {
  if (Capacitor.getPlatform() !== 'android') return;
  const today = new Date().toISOString().slice(0, 10), [n, lastDay] = ((await get('use_days')) ?? '0|').split('|');
  const days = +n + (lastDay === today ? 0 : 1);
  await set('use_days', `${days}|${today}`);
  if (days < 4 || Date.now() - +((await get('review_at')) ?? 0) < 120 * 864e5) return;
  setTimeout(async () => {
    const calm = !document.hidden && !document.querySelector('dialog[open]') && !$('tab-weather').hidden && last && !last.official?.some((a) => a.level === 'rouge');
    if (!calm) return; // une autre fois
    await set('review_at', String(Date.now()));
    Bridge.askReview().catch(() => {});
  }, 25e3);
}

load().then(async () => {
  splashDone.then(() => setTimeout(izemSays, 900));
  setFxEnabled((await get('fx_on')) !== '0');
  ($('fxtoggle') as HTMLInputElement).checked = (await get('fx_on')) !== '0';
  ($('locktoggle') as HTMLInputElement).checked = (await get('lock_alert')) !== '0';
  $('lockrow').hidden = Capacitor.getPlatform() !== 'android';
  document.querySelectorAll('#langs button').forEach((x) => x.classList.toggle('on', (x as HTMLElement).dataset.lang === getLang()));
  refresh();
  // 1) position (sélectionnée si aucune position connue), 2) notifications, 3) mise à jour
  // lien de partage ou de widget : on ouvre ce lieu ; sinon l'appli s'ouvre sur la position
  const linked = await openLink(NATIVE ? (await App.getLaunchUrl().catch(() => null))?.url : location.href);
  if (linked) endSplash(); // widget, notification ou partage : tout de suite la météo demandée
  if (!cities.length) await splashDone; // première ouverture : la demande de position ne coupe pas l'animation
  await locate(!linked);
  booting = false;
  await doPushSync(false);
  checkApkUpdate();
  sendPing();
  reviewLater().catch(() => {});
});
