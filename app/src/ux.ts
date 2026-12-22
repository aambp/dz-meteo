// Éléments d'interface « modernes » : fond animé selon le temps, courbe de température,
// barres min/max, tirer pour rafraîchir, balayage entre villes, retour haptique, partage.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

export function tick(strong = false) {
  if (Capacitor.isNativePlatform()) Haptics.impact({ style: strong ? ImpactStyle.Heavy : ImpactStyle.Light }).catch(() => {});
  else navigator.vibrate?.(strong ? [30, 40, 60] : 8);
}

/** Ambiance : fond en fondu enchaîné entre deux calques + scène animée (fx.ts). */
let skyLayer = 0;
export function skyKind(code: number, isNight: boolean, dust = 0) {
  return dust >= 200 ? 'dust' :
    code >= 95 ? 'storm' :
    (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' :
    code >= 51 ? 'rain' :
    code === 45 || code === 48 ? 'fog' :
    code === 3 ? 'cloud' :
    isNight ? 'night' : 'clear';
}
export function setSky(kind: string) {
  if (document.body.dataset.sky === kind) return;
  document.body.dataset.sky = kind;
  let a = document.getElementById('sky0'), b = document.getElementById('sky1');
  if (!a || !b) {
    a = document.createElement('div'); a.id = 'sky0'; a.className = 'sky';
    b = document.createElement('div'); b.id = 'sky1'; b.className = 'sky';
    document.body.prepend(b); document.body.prepend(a);
  }
  const next = skyLayer ? a : b, prev = skyLayer ? b : a;
  next.dataset.k = kind; next.style.opacity = '1'; prev.style.opacity = '0';
  skyLayer = 1 - skyLayer;
}

/** Nombre qui défile jusqu'à sa valeur. */
export function countUp(el: HTMLElement | null, to: number, suffix = '°') {
  if (!el) return;
  const from = parseFloat(el.dataset.v ?? '') ;
  el.dataset.v = String(to);
  if (!Number.isFinite(from) || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = `${to}${suffix}`; return; }
  const t0 = performance.now(), dur = 600;
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = `${Math.round(from + (to - from) * e)}${suffix}`;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Courbe de température sur les heures affichées (même largeur que la bande horaire, 52 px par heure). */
export function tempCurve(temps: number[], probs: number[], cellW = 56): string {
  if (!temps.length) return '';
  const w = temps.length * cellW, h = 64, pad = 14;
  const min = Math.min(...temps), max = Math.max(...temps), span = Math.max(1, max - min);
  const pts = temps.map((t, i) => [i * cellW + cellW / 2, pad + (1 - (t - min) / span) * (h - pad * 2)] as const);
  // courbe lissée (Catmull-Rom → Bézier)
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  const area = `${d} L${pts[pts.length - 1][0]},${h} L${pts[0][0]},${h} Z`;
  const rain = probs.map((p, i) => p >= 20 ? `<rect x="${i * cellW + 8}" y="${h - (p / 100) * 18}" width="${cellW - 16}" height="${(p / 100) * 18}" rx="3" fill="#5cc8ff" opacity=".35"/>` : '').join('');
  return `<svg class="curve" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd84d" stop-opacity=".35"/><stop offset="1" stop-color="#ffd84d" stop-opacity="0"/></linearGradient></defs>
    ${rain}<path d="${area}" fill="url(#cg)"/><path class="cline" pathLength="1" d="${d}" fill="none" stroke="#ffd84d" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`;
}

/** Barre min/max d'un jour, placée sur l'échelle de la semaine. */
export function rangeBar(tmin: number, tmax: number, wmin: number, wmax: number, now?: number): string {
  const span = Math.max(1, wmax - wmin);
  const l = ((tmin - wmin) / span) * 100, r = ((tmax - wmin) / span) * 100;
  const color = (x: number) => (x <= 0 ? '#4f8cff' : x <= 10 ? '#3fc2ff' : x <= 18 ? '#2aa39c' : x <= 25 ? '#9bd25b' : x <= 32 ? '#ffd84d' : x <= 38 ? '#ff9a3c' : '#ff5a5a');
  const dot = now !== undefined ? `<i class="nowdot" style="left:${((now - wmin) / span) * 100}%"></i>` : '';
  return `<span class="range"><span style="left:${l}%;width:${Math.max(4, r - l)}%;background:linear-gradient(90deg,${color(tmin)},${color(tmax)})"></span>${dot}</span>`;
}

/** Tirer vers le bas pour rafraîchir (en haut de page). */
/** Clavier affiché : --kb = hauteur cachée en bas, --vvh = hauteur réellement visible (les fenêtres se calent dessus). */
export function trackKeyboard(onChange: () => void) {
  const vv = window.visualViewport;
  if (!vv) return;
  const f = () => {
    const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)), s = document.documentElement.style;
    s.setProperty('--kb', `${vv.scale > 1.01 ? 0 : kb}px`);
    s.setProperty('--vvh', `${Math.round(vv.scale > 1.01 ? innerHeight : vv.height)}px`);
    onChange();
  };
  vv.addEventListener('resize', f); vv.addEventListener('scroll', f);
  f();
}
export function pullToRefresh(onRefresh: () => Promise<void>) {
  const ind = document.createElement('div');
  ind.className = 'ptr'; ind.textContent = '↻';
  document.body.appendChild(ind);
  let y0 = -1, dy = 0, busy = false;
  window.addEventListener('touchstart', (e) => { y0 = window.scrollY <= 0 && !busy ? e.touches[0].clientY : -1; dy = 0; }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 < 0) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    ind.style.transform = `translate(-50%, ${Math.min(dy, 90) - 50}px) rotate(${dy * 3}deg)`;
    ind.style.opacity = String(Math.min(1, dy / 80));
  }, { passive: true });
  window.addEventListener('touchend', async () => {
    if (y0 < 0) return;
    y0 = -1;
    if (dy > 80 && !busy) {
      busy = true; tick(); ind.classList.add('spin');
      try { await onRefresh(); } finally { busy = false; ind.classList.remove('spin'); }
    }
    ind.style.transform = 'translate(-50%, -50px)'; ind.style.opacity = '0';
  });
}

/** Balayage horizontal sur un élément (changer de ville). */
export function onSwipe(el: HTMLElement, cb: (dir: 1 | -1) => void) {
  let x0 = 0, y0 = 0;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const rtl = document.documentElement.dir === 'rtl';
      cb((dx < 0) !== rtl ? 1 : -1);
    }
  });
}

export async function share(title: string, text: string, url: string) {
  try {
    if (Capacitor.isNativePlatform()) await Share.share({ title, text, url, dialogTitle: title });
    else if (navigator.share) await navigator.share({ title, text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); return 'copied'; }
  } catch { /* annulé */ }
  return 'ok';
}
