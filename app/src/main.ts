import './style.css';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Geolocation } from '@capacitor/geolocation';

type City = { name: string; lat: number; lon: number; region?: string };
type Hour = { time: string; temp: number; feels: number; tmin: number; tmax: number; humidity: number; precip: number; prob: number; code: number; wind: number; gust: number; dir: number; spread: number };
type Day = { date: string; tmin: number; tmax: number; precip: number; prob: number; code: number; gust: number; confidence: string };
type Forecast = {
  location: { elevation: number }; reference: { name: string; km: number } | null;
  current: Hour; hourly: Hour[]; daily: Day[];
  models: { label: string; temp: number; precip: number; weight: number }[]; generated: string;
};

const API = Capacitor.isNativePlatform() ? (import.meta.env.VITE_API_URL ?? 'https://meteo.amn-conseil.fr') : '';
const WidgetBridge = registerPlugin<{ refresh(): Promise<void> }>('WidgetBridge');
const DEFAULTS = ['Akbou', 'Beni Zikki', 'Béjaïa', 'Tizi Ouzou', 'Alger'];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let cities: City[] = [];
let current = 0;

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
const DIRS =['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const dir = (d: number) => DIRS[Math.round(d / 45) % 8];
const t = (x: number | null) => (x === null || x === undefined ? '–' : `${Math.round(x)}°`);
const dayName = (iso: string, i: number) =>
  i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });

// ---------- Stockage ----------
async function load() {
  const { value } = await Preferences.get({ key: 'cities' });
  cities = value ? JSON.parse(value) : [];
  current = Number((await Preferences.get({ key: 'current' })).value ?? 0) || 0;
  if (!cities.length) {
    for (const n of DEFAULTS) {
      const r = await search(n).catch(() => []);
      if (r[0]) cities.push(r[0]);
    }
    await save();
  }
  // v0.1.1 : Beni Zikki manquait au premier lancement
  if (!(await Preferences.get({ key: 'seed_v2' })).value) {
    if (!cities.some((c) => c.name === 'Beni Zikki')) cities.splice(1, 0, { name: 'Beni Zikki', lat: 36.5649, lon: 4.5053, region: 'Wilaya de Tizi Ouzou' });
    await Preferences.set({ key: 'seed_v2', value: '1' });
    await save();
  }
  if (current >= cities.length) current = 0;
}
async function save() {
  await Preferences.set({ key: 'cities', value: JSON.stringify(cities) });
  await Preferences.set({ key: 'current', value: String(current) });
  const c = cities[current];
  if (c) {
    await Preferences.set({ key: 'widget_city', value: JSON.stringify({ name: c.name, lat: c.lat, lon: c.lon, api: API || location.origin }) });
    if (Capacitor.getPlatform() === 'android') WidgetBridge.refresh().catch(() => {});
  }
}

// ---------- API ----------
async function search(q: string): Promise<City[]> {
  const r = await fetch(`${API}/api/search?q=${encodeURIComponent(q)}`);
  return (await r.json()).results ?? [];
}
async function forecast(c: City): Promise<Forecast> {
  const r = await fetch(`${API}/api/forecast?lat=${c.lat}&lon=${c.lon}`);
  if (!r.ok) throw new Error((await r.json()).error ?? r.status);
  return r.json();
}

// ---------- Rendu ----------
function renderCities() {
  $('cities').innerHTML = cities.map((c, i) =>
    `<button class="chip ${i === current ? 'on' : ''}" data-i="${i}">${c.name}${i === current ? ' <span class="x" data-del="' + i + '">×</span>' : ''}</button>`).join('');
}

function render(c: City, f: Forecast) {
  const n = f.current, d0 = f.daily[0];
  const conf = d0?.confidence ?? 'moyenne';
  $('now').innerHTML = `
    <div class="place">${c.name}<span class="muted small"> · ${Math.round(f.location.elevation)} m</span></div>
    <div class="big"><span class="emoji">${icoAt(n)}</span><span class="temp">${t(n.temp)}</span></div>
    <div class="cond">${lbl(n.code)} · ressenti ${t(n.feels)}</div>
    <div class="minmax">↓ ${t(d0?.tmin)} &nbsp; ↑ ${t(d0?.tmax)}</div>
    <div class="facts">
      <span>💧 ${n.prob}% · ${n.precip ?? 0} mm</span>
      <span>💨 ${Math.round(n.wind)} km/h ${dir(n.dir)} (raf. ${Math.round(n.gust)})</span>
      <span>💦 ${Math.round(n.humidity)}%</span>
    </div>
    <div class="conf conf-${conf}">Confiance ${conf} · modèles entre ${t(n.tmin)} et ${t(n.tmax)}</div>`;

  $('hourly').innerHTML = f.hourly.map((h) => `
    <div class="h">
      <div class="muted small">${h.time.slice(11, 13)}h</div>
      <div class="e">${icoAt(h)}</div>
      <div class="b">${t(h.temp)}</div>
      <div class="p ${h.prob >= 50 ? 'wet' : ''}">${h.prob ? h.prob + '%' : ''}</div>
    </div>`).join('');

  $('daily').innerHTML = f.daily.map((d, i) => `
    <div class="d">
      <span class="dn">${dayName(d.date, i)}</span>
      <span class="e">${ico(d.code)}</span>
      <span class="p ${d.prob >= 50 ? 'wet' : ''}">${d.prob >= 20 ? d.prob + '%' : ''}</span>
      <span class="mm"><span class="muted">${t(d.tmin)}</span> ${t(d.tmax)}</span>
      <span class="dot conf-${d.confidence}" title="Confiance ${d.confidence}"></span>
    </div>`).join('');

  const max = Math.max(...f.models.map((m) => m.weight));
  $('models').innerHTML = f.models.map((m) => `
    <div class="m">
      <span class="ml">${m.label}</span>
      <span class="bar"><i style="width:${Math.round((m.weight / max) * 100)}%"></i></span>
      <span class="mt">${t(m.temp)}${m.precip ? ` · ${m.precip} mm` : ''}</span>
    </div>`).join('');
  $('ref').textContent = f.reference
    ? `Poids calés sur les observations de ${f.reference.name} (${f.reference.km} km). Mis à jour ${new Date(f.generated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`
    : `Pas de station de référence proche : poids égaux. Mis à jour ${new Date(f.generated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`;
}

async function refresh() {
  renderCities();
  const c = cities[current];
  if (!c) { $('now').innerHTML = '<div class="loading">Ajoutez une ville avec ＋</div>'; return; }
  try { render(c, await forecast(c)); }
  catch (e) { $('now').innerHTML = `<div class="loading">Impossible de charger la météo (${(e as Error).message}).</div>`; }
}

// ---------- Interactions ----------
$('cities').addEventListener('click', async (e) => {
  const el = e.target as HTMLElement;
  if (el.dataset.del) {
    cities.splice(+el.dataset.del, 1); current = 0; await save(); return refresh();
  }
  const b = el.closest<HTMLElement>('[data-i]');
  if (b) { current = +b.dataset.i!; await save(); refresh(); }
});

const dlg = $<HTMLDialogElement>('search');
$('btn-search').addEventListener('click', () => { dlg.showModal(); ($('q') as HTMLInputElement).focus(); });
let timer: number | undefined;
$('q').addEventListener('input', (e) => {
  clearTimeout(timer);
  const q = (e.target as HTMLInputElement).value;
  timer = window.setTimeout(async () => {
    const r = await search(q).catch(() => []);
    $('results').innerHTML = r.map((c, i) => `<li data-r="${i}"><b>${c.name}</b> <span class="muted small">${c.region ?? ''}</span></li>`).join('') || (q.length > 1 ? '<li class="muted">Aucun résultat</li>' : '');
    $('results').onclick = async (ev) => {
      const li = (ev.target as HTMLElement).closest<HTMLElement>('[data-r]');
      if (!li) return;
      addCity(r[+li.dataset.r!]);
    };
  }, 250);
});
$('btn-geo').addEventListener('click', async () => {
  try {
    const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000 });
    addCity({ name: 'Ma position', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) });
  } catch { alert('Position indisponible'); }
});
async function addCity(c: City) {
  const i = cities.findIndex((x) => Math.abs(x.lat - c.lat) < 0.01 && Math.abs(x.lon - c.lon) < 0.01);
  if (i >= 0) current = i; else { cities.push(c); current = cities.length - 1; }
  dlg.close(); ($('q') as HTMLInputElement).value = ''; $('results').innerHTML = '';
  await save(); refresh();
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
if ('serviceWorker' in navigator && !Capacitor.isNativePlatform()) navigator.serviceWorker.register('/sw.js');

load().then(refresh);
