// Onglet « Plus » : outils chargés à l'ouverture de chaque section (économie de données).
import { t, dayLabel, getLang } from './i18n';
import { trackKeyboard } from './ux';

type City = { name: string; lat: number; lon: number; gps?: boolean };
type Api = <T>(p: string, init?: RequestInit) => Promise<T>;
type Hour = { time: string; temp: number; feels: number; humidity: number; precip: number; prob: number; code: number; wind: number; gust: number; cloud?: number };

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hh = (iso: string) => iso.slice(11, 13) + 'h';
const when = (iso: string) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const di = Math.round((new Date(iso.slice(0, 10) + 'T00:00').getTime() - today.getTime()) / 864e5);
  return `${dayLabel(iso.slice(0, 10), di)} ${hh(iso)}`;
};
const LV: Record<string, string> = { faible: '#7ee2a8', modéré: '#ffd84d', élevé: '#ff9a3c', 'très élevé': '#ff5a5a', normal: '#7ee2a8', vigilance: '#ffd84d', danger: '#ff5a5a' };
const LVK: Record<string, string> = { faible: 'lv_low', modéré: 'lv_mod', élevé: 'lv_high', 'très élevé': 'lv_vhigh', normal: 'lv_normal', vigilance: 'lv_watch', danger: 'lv_danger' };
const badge = (lv: string | null) => (lv ? `<b style="color:${LV[lv] ?? '#fff'}">${t((LVK[lv] ?? 'lv_low') as any)}</b>` : '–');

export interface ToolsCtx { api: Api; city: () => City | undefined; cities: () => City[]; forecast: () => { hourly: Hour[] } | null; get: (k: string) => Promise<string | null>; set: (k: string, v: string) => Promise<void>; onSummaryChange: () => void; pick: (c: City) => Promise<void>; locate: () => Promise<City | null>; search: (q: string) => Promise<City[]> }
let ctx: ToolsCtx;
const loaded = new Set<string>();

export function initTools(c: ToolsCtx) {
  ctx = c;
  document.querySelectorAll<HTMLDetailsElement>('details.tool').forEach((d) => d.addEventListener('toggle', () => { if (d.open) load(d.dataset.tool!); }));
  document.getElementById('ask-form')!.addEventListener('submit', (e) => { e.preventDefault(); askQ().catch(() => {}); });
  initAsk();
  document.getElementById('route-go')!.addEventListener('click', routeGo);
  document.getElementById('cmp-go')!.addEventListener('click', compare);
  document.getElementById('sum-hour')!.addEventListener('change', saveSummary);
  document.getElementById('sum-eve')!.addEventListener('change', saveSummary);
  initSummary();
}

/** À appeler quand la ville change : les sections ouvertes se rechargent. */
export function toolsCityChanged() {
  loaded.clear();
  document.querySelectorAll<HTMLDetailsElement>('details.tool[open]').forEach((d) => load(d.dataset.tool!));
}

async function load(tool: string) {
  const c = ctx.city();
  fillSelects();
  if (!c || loaded.has(tool)) return;
  loaded.add(tool);
  const box = document.getElementById(`tool-${tool}`)!;
  try {
    if (tool === 'activities') box.innerHTML = activities();
    if (tool === 'agri') box.innerHTML = agriHtml(await ctx.api(`/api/agri?lat=${c.lat}&lon=${c.lon}`));
    if (tool === 'fire') box.innerHTML = fireHtml(await ctx.api(`/api/fire?lat=${c.lat}&lon=${c.lon}`));
    if (tool === 'health') box.innerHTML = healthHtml(await ctx.api(`/api/health?lat=${c.lat}&lon=${c.lon}`));
    if (tool === 'climate') box.innerHTML = climateHtml(await ctx.api(`/api/climate?lat=${c.lat}&lon=${c.lon}`));
  } catch (e) { loaded.delete(tool); box.innerHTML = `<p class="muted small">${esc(String((e as Error).message))}</p>`; }
}

// ---------- Assistant ----------
// ---------- Assistant (robot flottant, fenêtre de discussion) ----------
const SUGG: Record<string, string[]> = {
  fr: ['Je prends un parapluie demain ?', 'Quel temps ce week-end ?', 'La route de Tikjda est praticable ?', 'Bonne journée pour la plage ?'],
  ar: ['هل آخذ مظلة غداً؟', 'كيف الطقس في نهاية الأسبوع؟', 'هل الطريق إلى تيكجدة سالك؟', 'هل اليوم مناسب للشاطئ؟'],
  kab: ['Ad awiɣ tasiwant azekka ?', 'Amek ara tili tagnawt taggara n ddurt ?', 'Abrid n Tikjda yeldi ?', 'Ass-a yelha i lebḥer ?'],
};
// Aucune ville choisie (première ouverture) : Izem demande d'abord où l'on est
const START: City[] = [['Alger', 36.754, 3.059], ['Oran', 35.697, -0.633], ['Constantine', 36.365, 6.615], ['Annaba', 36.9, 7.767], ['Béjaïa', 36.751, 5.057], ['Tizi Ouzou', 36.717, 4.05], ['Sétif', 36.19, 5.41], ['Tamanrasset', 22.785, 5.523]].map(([name, lat, lon]) => ({ name, lat, lon }) as City);
let pending = ''; // question posée avant le choix de la ville : envoyée ensuite
let choices: City[] = [];
const say = (txt: string) => { const o = document.getElementById('ask-a')!; o.insertAdjacentHTML('beforeend', `<div class="bub bot">${esc(txt)}</div>`); o.scrollTop = o.scrollHeight; };
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-’']/g, ' ');
function offerPlaces(list: City[]) {
  choices = list;
  document.getElementById('ask-sugg')!.innerHTML = `<button type="button" data-geo>${t('w_geo')}</button>` + list.map((c, i) => `<button type="button" data-p="${i}">${esc(c.name)}</button>`).join('');
}
function showQuestions() {
  const c = ctx.city();
  document.getElementById('ask-place')!.textContent = c ? ' · ' + c.name : '';
  if (c) document.getElementById('ask-sugg')!.innerHTML = (SUGG[getLang()] ?? SUGG.fr).map((q) => `<button type="button">${esc(q)}</button>`).join('');
  else offerPlaces(START);
}
async function placeChosen(c: City | null) {
  if (!c) { say(t('w_geo_no')); return; }
  showQuestions();
  const ok = t('ask_ok', { p: c.name });
  say(pending ? ok.split('. ')[0] + '.' : ok);
  if (pending) { const q = pending; pending = ''; askQ(q); }
}
/** Texte saisi sans ville choisie : le nom d'un lieu, ou une question qui en cite un. */
async function askPlace(q: string) {
  document.getElementById('ask-a')!.insertAdjacentHTML('beforeend', `<div class="bub me">${esc(q)}</div>`);
  const words = plain(q).trim(), question = words.split(/\s+/).length > 3 || /\?|؟/.test(q);
  if (question) pending = q;
  const known = START.find((c) => ` ${words.replace(/[?؟.,!]/g, ' ')} `.includes(` ${plain(c.name)} `));
  if (known) { await ctx.pick(known); return placeChosen(known); }
  const found = question ? [] : await ctx.search(q).catch(() => []);
  if (found.length === 1) { await ctx.pick(found[0]); return placeChosen(found[0]); }
  if (found.length) { say(t('ask_which')); offerPlaces(found.slice(0, 6)); return; }
  say(t(question ? 'ask_where' : 'ask_unknown')); offerPlaces(START);
}
function openAsk() {
  const d = document.getElementById('askdlg') as HTMLDialogElement;
  const c = ctx.city(), out = document.getElementById('ask-a')!;
  if (!out.children.length) out.innerHTML = `<div class="bub bot">${esc(t(c ? 'ask_hello' : 'ask_hello0'))}</div>`;
  showQuestions();
  d.showModal();
  if (matchMedia('(pointer:fine)').matches) (document.getElementById('ask-q') as HTMLInputElement).focus();
}
function initAsk() {
  // clavier ouvert : la fenêtre remonte et la conversation reste sur le dernier message
  trackKeyboard(() => { const a = document.getElementById('ask-a')!; a.scrollTop = a.scrollHeight; });
  document.getElementById('ask-fab')!.addEventListener('click', () => {  openAsk(); });
  document.getElementById('ask-close')!.addEventListener('click', () => (document.getElementById('askdlg') as HTMLDialogElement).close());
  document.getElementById('askdlg')!.addEventListener('click', (e) => { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); });
  document.getElementById('ask-sugg')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if ('geo' in b.dataset) { b.disabled = true; b.textContent = t('w_geo_wait'); ctx.locate().then((c) => { if (!c) offerPlaces(START); placeChosen(c); }); return; }
    if (b.dataset.p) { const c = choices[+b.dataset.p]; ctx.pick(c).then(() => placeChosen(c)); return; }
    (document.getElementById('ask-q') as HTMLInputElement).value = b.textContent ?? ''; askQ();
  });
}
async function askQ(again?: string) {
  const c = ctx.city(); const inp = document.getElementById('ask-q') as HTMLInputElement, out = document.getElementById('ask-a')!;
  const q = again ?? inp.value.trim();
  if (q.length < 3) return;
  if (!again) inp.value = '';
  if (!c && !again && q.split(/\s+/).length < 3) return askPlace(q); // juste un nom de ville
  document.getElementById('ask-sugg')!.innerHTML = '';
  out.insertAdjacentHTML('beforeend', `${again ? '' : `<div class="bub me">${esc(q)}</div>`}<div class="bub bot wait"><i></i><i></i><i></i></div>`);
  const w = out.lastElementChild as HTMLElement, dlg = document.getElementById('askdlg')!;
  dlg.classList.add('think'); // Izem réfléchit : la crinière tourne, les yeux bougent
  out.scrollTop = out.scrollHeight;
  try {
    const r = await ctx.api<{ answer?: string; need?: string; place?: { name: string; lat: number; lon: number } }>('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, lat: c?.lat, lon: c?.lon, lang: getLang(), place: c?.name }) });
    if (r.need) { w.previousElementSibling?.remove(); w.remove(); dlg.classList.remove('think'); return askPlace(q); } // ni ville choisie, ni lieu dans la question
    w.classList.remove('wait'); w.textContent = r.answer ?? '';
    // Réponse pour un autre lieu que celui affiché : on le montre, un toucher l'ouvre
    const p = r.place;
    if (p?.name && p.name !== c?.name) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'askpl'; b.textContent = `📍 ${p.name} ›`;
      b.onclick = () => { (document.getElementById('askdlg') as HTMLDialogElement).close(); ctx.pick(p); };
      w.prepend(b);
    }
  } catch (e) { w.classList.remove('wait'); w.classList.add('err'); w.textContent = String((e as Error).message); }
  dlg.classList.remove('think');
  out.scrollTop = out.scrollHeight;
}

// ---------- Résumé quotidien ----------
async function initSummary() {
  (document.getElementById('sum-hour') as HTMLSelectElement).value = (await ctx.get('sum_hour')) ?? '-1';
  (document.getElementById('sum-eve') as HTMLInputElement).checked = (await ctx.get('sum_eve')) === '1';
}
async function saveSummary() {
  await ctx.set('sum_hour', (document.getElementById('sum-hour') as HTMLSelectElement).value);
  await ctx.set('sum_eve', (document.getElementById('sum-eve') as HTMLInputElement).checked ? '1' : '0');
  ctx.onSummaryChange();
}
export async function summaryPrefs() {
  return { hour: Number((await ctx?.get('sum_hour')) ?? -1), evening: (await ctx?.get('sum_eve')) === '1' };
}

// ---------- Trajet ----------
function fillSelects() {
  const opts = ctx.cities().map((c, i) => `<option value="${i}">${c.gps ? '📍 ' : ''}${esc(c.name)}</option>`).join('');
  for (const id of ['route-from', 'route-to']) {
    const s = document.getElementById(id) as HTMLSelectElement; const v = s.value;
    s.innerHTML = opts; if (v) s.value = v;
  }
  const to = document.getElementById('route-to') as HTMLSelectElement;
  if (!to.dataset.init && ctx.cities().length > 1) { to.value = '1'; to.dataset.init = '1'; }
  document.getElementById('cmp-list')!.innerHTML = ctx.cities().map((c, i) => `<label class="zone"><input type="checkbox" value="${i}" ${i < 3 ? 'checked' : ''}/> ${esc(c.name)}</label>`).join('');
}
const ISSUE: Record<string, string> = { neige: '❄️', verglas: '🧊', orage: '⛈️', brouillard: '🌫️', 'forte pluie': '🌧️', pluie: '🌦️', vent: '💨' };
async function routeGo() {
  const cs = ctx.cities(), a = cs[+(document.getElementById('route-from') as HTMLSelectElement).value], b = cs[+(document.getElementById('route-to') as HTMLSelectElement).value];
  const out = document.getElementById('tool-route')!;
  if (!a || !b || a === b) return;
  out.innerHTML = '<div class="skel s3"></div>';
  try {
    const r = await ctx.api<any>(`/api/route?from=${a.lat},${a.lon}&to=${b.lat},${b.lon}`);
    const bad = r.now.points.filter((p: any) => p.issues.length);
    const maxS = Math.max(1, ...r.options.map((o: any) => o.score));
    out.innerHTML = `
      <div class="kv"><span>${t('route_dist')}</span><b>~${r.km} km · ~${Math.floor(r.duration / 60)}h${String(r.duration % 60).padStart(2, '0')}</b></div>
      <div class="kv"><span>${t('route_best')}</span><b>${when(r.best.dep)}${r.best.score === 0 ? ' ✅' : ''}</b></div>
      <div class="bars">${r.options.map((o: any) => `<div title="${hh(o.dep)}"><i style="height:${Math.max(6, (o.score / maxS) * 40)}px;background:${o.score === 0 ? '#2aa39c' : o.score < 6 ? '#ffd84d' : '#ff5a5a'}"></i><span>${hh(o.dep)}</span></div>`).join('')}</div>
      <p class="small">${t('route_now')} : ${bad.length ? bad.map((p: any) => `${p.issues.map((i: string) => ISSUE[i] ?? i).join('')} ${p.elev} m (${hh(p.time)})`).join(' · ') : t('route_clear')}</p>`;
  } catch (e) { out.innerHTML = `<p class="muted small">${esc(String((e as Error).message))}</p>`; }
}

// ---------- Activités (calculées sur l'appareil) ----------
const ACT: { k: string; ico: string; score: (h: Hour) => number }[] = [
  { k: 'act_laundry', ico: '👕', score: (h) => (h.prob < 15 ? 1 : 0) * (1 - Math.min(1, h.humidity / 100)) * (1 + Math.min(1, h.wind / 20)) * ((h.cloud ?? 50) < 60 ? 1.3 : 1) },
  { k: 'act_garden', ico: '🌱', score: (h) => (h.prob < 30 ? 1 : 0) * (h.temp >= 8 && h.temp <= 26 ? 1 : 0.3) * (h.wind < 25 ? 1 : 0.4) },
  { k: 'act_sport', ico: '🏃', score: (h) => (h.prob < 25 && h.code < 95 ? 1 : 0) * (1 - Math.min(1, Math.abs(h.feels - 16) / 18)) * (h.wind < 30 ? 1 : 0.5) },
  { k: 'act_hike', ico: '🥾', score: (h) => (h.prob < 20 && h.code < 45 ? 1 : 0) * (1 - Math.min(1, Math.abs(h.feels - 15) / 20)) * (h.gust < 45 ? 1 : 0.3) },
  { k: 'act_fish', ico: '🎣', score: (h) => (h.code < 95 ? 1 : 0) * (h.wind < 20 ? 1 : h.wind < 30 ? 0.5 : 0.1) * (h.prob < 50 ? 1 : 0.6) },
  { k: 'act_bbq', ico: '🍢', score: (h) => (h.prob < 10 ? 1 : 0) * (h.temp >= 14 ? 1 : 0.4) * (h.wind < 20 ? 1 : 0.3) },
];
function activities() {
  const f = ctx.forecast();
  if (!f) return '–';
  const hs = f.hourly.slice(0, 48).filter((h) => { const H = +h.time.slice(11, 13); return H >= 7 && H <= 20; });
  return ACT.map((a) => {
    const best = hs.map((h) => ({ h, s: a.score(h) })).sort((x, y) => y.s - x.s)[0];
    const ok = best && best.s > 0.25;
    return `<div class="kv"><span>${a.ico} ${t(a.k as any)}</span><b class="${ok ? '' : 'muted'}">${ok ? when(best.h.time) : t('act_none')}</b></div>`;
  }).join('');
}

// ---------- Comparateur ----------
async function compare() {
  const sel = [...document.querySelectorAll<HTMLInputElement>('#cmp-list input:checked')].slice(0, 4).map((i) => ctx.cities()[+i.value]);
  const out = document.getElementById('tool-cmp')!;
  if (!sel.length) return;
  out.innerHTML = '<div class="skel s3"></div>';
  const fs = await Promise.all(sel.map((c) => ctx.api<any>(`/api/forecast?lat=${c.lat}&lon=${c.lon}`).catch(() => null)));
  const ICO = (c: number) => (c >= 95 ? '⛈️' : c >= 71 && c <= 86 && c !== 80 && c !== 81 && c !== 82 ? '🌨️' : c >= 51 ? '🌧️' : c >= 45 ? '🌫️' : c === 3 ? '☁️' : c === 2 ? '⛅' : '☀️');
  out.innerHTML = `<table class="cmp"><tr><th></th>${sel.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>
    <tr><td>${t('hour_now')}</td>${fs.map((f) => `<td>${f ? `${ICO(f.current.code)} <b>${Math.round(f.current.temp)}°</b>` : '–'}</td>`).join('')}</tr>
    ${[0, 1, 2, 3].map((i) => `<tr><td>${dayLabel(fs.find(Boolean)?.daily[i]?.date ?? '', i)}</td>${fs.map((f) => { const d = f?.daily[i]; return `<td>${d ? `${ICO(d.code)} ${d.tmin}°/<b>${d.tmax}°</b>${d.prob >= 30 ? `<br><span class="wet small">${d.prob}%</span>` : ''}` : '–'}</td>`; }).join('')}</tr>`).join('')}
  </table>`;
}

// ---------- Agriculture / feux / santé / climat ----------
function agriHtml(a: any) {
  return `
    <div class="kv"><span>💧 ${t('agri_balance')}</span><b style="color:${a.balance < -10 ? '#ff9a3c' : '#7ee2a8'}">${a.balance > 0 ? '+' : ''}${a.balance} mm</b></div>
    <p class="muted small">${t('agri_balance_note', { r: a.next.rain, e: a.next.et0 })}${a.irrigate ? ' → ' + t('agri_irrigate') : ''}</p>
    <div class="kv"><span>🌱 ${t('agri_soil')}</span><b>${a.soil.root ?? '–'}% · ${a.soil.temp ?? '–'}°C</b></div>
    <div class="kv"><span>🧊 ${t('agri_frost')}</span><b>${a.frost.length ? a.frost.map((f: any) => `${dayLabel(f.date, 2)} (${f.tmin}°)`).join(', ') : t('agri_nofrost')}</b></div>
    <div class="kv"><span>🧪 ${t('agri_spray')}</span><b>${a.slots.length ? a.slots.slice(0, 3).map(when).join(' · ') : t('act_none')}</b></div>`;
}
function fireHtml(f: any) {
  return f.days.map((d: any, i: number) => `<div class="kv"><span>${dayLabel(d.date, i)}</span><span>${badge(d.level)} <span class="muted small">(${d.index})</span></span></div>`).join('') + `<p class="muted small">${t('fire_note')}</p>`;
}
function healthHtml(h: any) {
  const P: [string, string][] = [['olive', '🫒'], ['grass', '🌾'], ['mugwort', '🌿'], ['birch', '🌳']];
  const pol = P.filter(([k]) => h.pollen[k].v !== null);
  return `
    ${pol.length ? pol.map(([k, i]) => `<div class="kv"><span>${i} ${t(('pol_' + k) as any)}</span>${badge(h.pollen[k].level)}</div>`).join('') : `<p class="muted small">${t('pol_none')}</p>`}
    <div class="kv"><span>😮‍💨 ${t('asthma')}</span>${badge(h.asthma)}</div>
    ${h.heat.map((x: any, i: number) => `<div class="kv"><span>🌡️ ${t('heat')} · ${dayLabel(x.date, i)}</span><span>${badge(x.level)} <span class="muted small">${t('feels')} ${x.feels}°</span></span></div>`).join('')}`;
}
function climateHtml(c: any) {
  const f = ctx.forecast() as any, today = f?.daily?.[0];
  const anom = today && c.normal.tmax !== null ? Math.round(today.tmax - c.normal.tmax) : null;
  return `
    ${anom !== null ? `<div class="anom ${anom > 0 ? 'hot' : 'cold'}">${anom > 0 ? '+' : ''}${anom}° ${t('clim_vs_normal')}</div>` : ''}
    <div class="kv"><span>${t('clim_normal')}</span><b>${c.normal.tmin}° / ${c.normal.tmax}°</b></div>
    <div class="kv"><span>${t('clim_record_hi')}</span><b>${c.record.tmax}° (${c.record.tmaxYear})</b></div>
    <div class="kv"><span>${t('clim_record_lo')}</span><b>${c.record.tmin}° (${c.record.tminYear})</b></div>
    <div class="kv"><span>${t('clim_month_rain')}</span><b>${c.normal.monthRain} mm</b></div>
    <h3 class="small muted">${t('clim_recent')}</h3>
    ${c.recent.map((d: any) => `<div class="kv"><span>${new Date(d.date + 'T12:00').toLocaleDateString(getLang() === 'ar' ? 'ar-DZ' : 'fr-FR', { weekday: 'short', day: 'numeric' })}</span><b>${d.tmin}° / ${d.tmax}°${d.rain ? ` · 💧${d.rain} mm` : ''}</b></div>`).join('')}
    <p class="muted small">${t('clim_note')}</p>`;
}

/** À l'ouverture, Izem se présente dans une bulle qui s'écrit : français, kabyle et arabe, en commençant par la langue de l'appli. */
export async function izemSays() {
  const el = document.getElementById('iz-say')!, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const fr = 'Azul, je suis Izem 👋', ar = 'أزول، أنا إيزم 👋', kab = 'Azul, nekki d Izem 👋', l = getLang();
  const off = () => el.hidden || !!document.querySelector('dialog[open]');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.querySelector('dialog[open]')) return;
  el.onclick = () => { el.hidden = true; openAsk(); };
  document.getElementById('ask-fab')!.addEventListener('click', () => { el.hidden = true; }, { once: true });
  el.textContent = ''; el.hidden = false;
  for (const line of l === 'ar' ? [ar, kab, fr] : l === 'kab' ? [kab, fr, ar] : [fr, kab, ar]) {
    el.dir = line === ar ? 'rtl' : 'ltr';
    el.setAttribute('aria-label', line);
    const chars = [...line];
    for (let i = still ? chars.length : 1; i <= chars.length; i++) { if (off()) { el.hidden = true; return; } el.textContent = chars.slice(0, i).join(''); await wait(55); }
    await wait(2000);
    if (off()) { el.hidden = true; return; }
  }
  el.classList.add('out'); await wait(350); el.hidden = true; el.classList.remove('out');
}
