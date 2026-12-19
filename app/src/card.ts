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

/** Partage l'image ; renvoie false si le partage de fichier n'est pas possible (repli sur le texte). */
export async function shareImage(d: CardData, text: string): Promise<boolean> {
  const c = draw(d);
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
