import './style.css';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Geolocation } from '@capacitor/geolocation';
import { PushNotifications } from '@capacitor/push-notifications';

type City = { name: string; lat: number; lon: number; region?: string; gps?: boolean; alert?: boolean };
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
const Bridge = registerPlugin<{ refresh(): Promise<void>; hasFirebase(): Promise<{ value: boolean }> }>('WidgetBridge');
const MAX_ZONES = 5;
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
  const n = await get('notif_on');
  notifOn = n ? n !== '0' : NATIVE; // sur le site : activées au clic sur 🔔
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
  pushSync(false);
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
  renderZones();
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

// ---------- Alertes poussées (modèle Firely) ----------
/** Zones surveillées : position GPS (arrondie côté serveur à ~1 km) + villes favorites cochées, 5 au maximum. */
function alertZones() {
  const out: { slot: string; name: string; lat: number; lon: number }[] = [];
  const g = cities.find((c) => c.gps);
  if (g) out.push({ slot: 'gps', name: g.name, lat: g.lat, lon: g.lon });
  cities.forEach((c, i) => { if (!c.gps && c.alert !== false) out.push({ slot: `f${i}`, name: c.name, lat: c.lat, lon: c.lon }); });
  return out.slice(0, MAX_ZONES);
}

function renderZones() {
  const on = new Set(alertZones().map((z) => z.name));
  const full = alertZones().length >= MAX_ZONES;
  $('zones').innerHTML = !notifOn
    ? '<p class="muted small">Alertes désactivées (🔔 en haut pour les activer).</p>'
    : cities.map((c, i) => `
      <label class="zone"><input type="checkbox" data-z="${i}" ${c.gps ? 'checked disabled' : on.has(c.name) ? 'checked' : ''} ${!on.has(c.name) && full ? 'disabled' : ''}/>
      ${c.gps ? '📍 ' : ''}${esc(c.name)}</label>`).join('') +
      `<p class="muted small">Jusqu'à ${MAX_ZONES} lieux. Aucune position suivie en continu : votre position n'est mise à jour qu'à l'ouverture de l'appli, arrondie à ~1 km.</p>`;
}

let tokenP: Promise<string> | null = null;
function fcmToken(): Promise<string> {
  if (!tokenP) tokenP = new Promise((res, rej) => {
    PushNotifications.addListener('registration', (t) => res(t.value));
    PushNotifications.addListener('registrationError', (e) => { tokenP = null; rej(e); });
    PushNotifications.addListener('pushNotificationReceived', () => refresh());
    PushNotifications.register();
  });
  return tokenP;
}
const b64ToU8 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** Enregistre l'appareil et ses zones auprès du serveur. `ask` : on peut afficher la demande d'autorisation. */
async function pushSync(ask: boolean) {
  if (!notifOn) return;
  try {
    let body: Record<string, unknown>;
    if (NATIVE) {
      if (!(await Bridge.hasFirebase().catch(() => ({ value: false }))).value) return;
      let p = await PushNotifications.checkPermissions();
      if (p.receive !== 'granted' && (ask || p.receive === 'prompt' || p.receive === 'prompt-with-rationale')) p = await PushNotifications.requestPermissions();
      if (p.receive !== 'granted') return;
      await PushNotifications.createChannel({ id: 'alertes', name: 'Alertes météo', description: 'Neige, orages, fortes pluies, vent, chaleur, gel', importance: 5, visibility: 1 }).catch(() => {});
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
    const r = await fetch(`${API}/api/push/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, id: await get('push_id'), zones: alertZones() }),
    }).then((x) => x.json());
    if (r.id) await set('push_id', r.id);
  } catch (e) { console.warn('alertes', e); }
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
  await set('notif_on', notifOn ? '1' : '0');
  if (notifOn) await pushSync(true);
  else {
    const id = await get('push_id');
    if (id) fetch(`${API}/api/push/${id}`, { method: 'DELETE' }).catch(() => {});
    await Preferences.remove({ key: 'push_id' });
  }
  renderCities(); renderZones();
});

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
