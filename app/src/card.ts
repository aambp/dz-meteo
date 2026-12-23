// Carte image à partager (1080 × 1080) aux couleurs du temps qu'il fait.
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';

const SKY: Record<string, [string, string]> = {
  clear: ['#2c6bd6', '#0f1a33'], night: ['#131f45', '#070d20'], cloud: ['#4a5b7a', '#121b33'], rain: ['#33435f', '#0d1529'],
  storm: ['#2a2440', '#0b0a17'], snow: ['#7d93b8', '#1b2744'], fog: ['#6b7486', '#191e2b'], dust: ['#b0814a', '#2a1c12'],
};

export interface CardData { city: string; temp: number; icon: string; cond: string; tmin?: number; tmax?: number; line: string; hours: { h: string; i: string; t: number }[]; sky: string }

function draw(d: CardData): HTMLCanvasElement {
  const S = 1080, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!;
  const [a, b] = SKY[d.sky] ?? SKY.clear;
  const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, a); g.addColorStop(1, b);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.fillStyle = '#fff'; x.textAlign = 'center';
  x.font = '600 64px system-ui, sans-serif'; x.fillText(d.city, S / 2, 150);
  x.font = '200px "Apple Color Emoji","Noto Color Emoji",sans-serif'; x.fillText(d.icon, S / 2 - 170, 420);
  x.font = '300 230px system-ui, sans-serif'; x.textAlign = 'left'; x.fillText(`${d.temp}°`, S / 2 - 40, 430);
  x.textAlign = 'center'; x.font = '48px system-ui, sans-serif'; x.fillText(d.cond, S / 2, 520);
  if (d.tmin !== undefined) { x.globalAlpha = .8; x.font = '44px system-ui, sans-serif'; x.fillText(`↓ ${d.tmin}°   ↑ ${d.tmax}°`, S / 2, 590); x.globalAlpha = 1; }
  x.font = '40px system-ui, sans-serif'; x.fillText(d.line, S / 2, 660);
  // bandeau des prochaines heures
  x.fillStyle = 'rgba(255,255,255,.12)'; roundRect(x, 70, 720, S - 140, 220, 36); x.fill();
  const w = (S - 140) / d.hours.length;
  d.hours.forEach((h, i) => {
    const cx = 70 + w * i + w / 2;
    x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '34px system-ui, sans-serif'; x.fillText(h.h, cx, 780);
    x.font = '60px "Apple Color Emoji","Noto Color Emoji",sans-serif'; x.fillText(h.i, cx, 860);
    x.fillStyle = '#fff'; x.font = '600 40px system-ui, sans-serif'; x.fillText(`${h.t}°`, cx, 915);
  });
  x.fillStyle = 'rgba(255,255,255,.8)'; x.font = '600 36px system-ui, sans-serif'; x.fillText('DZ Météo · meteo.amn-conseil.fr', S / 2, 1030);
  return c;
}
function roundRect(x: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, r: number) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
}

export const shareImage = (d: CardData, text: string) => send(draw(d), text);
export const shareAlert = (d: AlertCard, text: string) => send(drawAlert(d), text);

export interface AlertCard { level: 'jaune' | 'orange' | 'rouge'; badge: string; icon: string; title: string; when: string; places: string; desc: string; source: string; rtl: boolean }
const LV = { jaune: ['#ffd84d', '#e0a800', '#1b1600'], orange: ['#ff9a3c', '#d9600a', '#1f0f00'], rouge: ['#f0524f', '#a3141b', '#ffffff'] } as const;

/** Texte sur plusieurs lignes, coupé par « … » au-delà de `max` ; renvoie la hauteur utilisée. */
function wrap(x: CanvasRenderingContext2D, s: string, X: number, Y: number, W: number, lh: number, max: number) {
  const lines: string[] = []; let l = '';
  for (const w of s.split(/\s+/)) { if (l && x.measureText(`${l} ${w}`).width > W) { lines.push(l); l = w; } else l = l ? `${l} ${w}` : w; }
  if (l) lines.push(l);
  if (lines.length > max) { lines.length = max; let e = lines[max - 1]; while (x.measureText(`${e}…`).width > W) e = e.slice(0, -1); lines[max - 1] = `${e}…`; }
  lines.forEach((v, i) => x.fillText(v, X, Y + i * lh));
  return lines.length * lh;
}

export function drawAlert(d: AlertCard): HTMLCanvasElement {
  const S = 1080, M = 80, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!, [a, b, ink] = LV[d.level], F = 'system-ui, "Noto Sans Arabic", sans-serif', E = '"Apple Color Emoji","Noto Color Emoji",sans-serif';
  const g = x.createLinearGradient(0, 0, S, 470); g.addColorStop(0, a); g.addColorStop(1, b);
  x.fillStyle = '#0f1a33'; x.fillRect(0, 0, S, S); x.fillStyle = g; x.fillRect(0, 0, S, 470);
  x.direction = d.rtl ? 'rtl' : 'ltr'; x.textAlign = 'start';
  const L = d.rtl ? S - M : M;
  x.fillStyle = ink; x.font = `700 40px ${F}`; x.fillText(d.badge, L, 120);
  x.font = `150px ${E}`; x.textAlign = 'center'; x.fillText(d.icon, d.rtl ? M + 85 : S - M - 85, 210); x.textAlign = 'start';
  x.font = `800 86px ${F}`; wrap(x, d.title, L, 300, S - 2 * M, 94, 2);
  x.fillStyle = '#ffffff'; x.font = `600 44px ${F}`; let y = 550; y += wrap(x, `🕒 ${d.when}`, L, y, S - 2 * M, 56, 2) + 18;
  y += wrap(x, `📍 ${d.places}`, L, y, S - 2 * M, 56, 3) + 18;
  x.fillStyle = '#cfdcf7'; x.font = `38px ${F}`; if (d.desc) wrap(x, d.desc, L, y, S - 2 * M, 50, Math.max(1, Math.floor((930 - y) / 50)));
  x.fillStyle = '#ffffff1f'; x.fillRect(M, 955, S - 2 * M, 2);
  x.fillStyle = '#9db0d6'; x.font = `32px ${F}`; x.textAlign = 'center'; x.fillText(d.source, S / 2, 1000);
  x.direction = 'ltr'; x.fillStyle = '#fff'; x.font = `700 36px ${F}`; x.fillText('DZ Météo · meteo.amn-conseil.fr', S / 2, 1048);
  return c;
}

/** Partage l'image ; renvoie false si le partage de fichier n'est pas possible (repli sur le texte). */
async function send(c: HTMLCanvasElement, text: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    const data = c.toDataURL('image/png').split(',')[1];
    const f = await Filesystem.writeFile({ path: 'dz-meteo.png', data, directory: Directory.Cache });
    await Share.share({ title: 'DZ Météo', text, files: [f.uri], dialogTitle: 'DZ Météo' });
    return true;
  }
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
  const file = new File([blob], 'dz-meteo.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return true; }
  return false;
}
