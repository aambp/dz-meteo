// Apparence : thème clair / sombre / automatique et taille du texte.
import L from 'leaflet';
export type Theme = 'auto' | 'light' | 'dark';
export type Size = 'normal' | 'big';
const mq = window.matchMedia('(prefers-color-scheme: light)');
let choice: Theme = 'auto', notify: (light: boolean) => void = () => {};
const bases = new Set<{ layer: L.TileLayer; kind: string }>();

export const isLight = () => document.documentElement.dataset.theme === 'light';
const tileUrl = (kind: string) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${isLight() ? 'Light' : 'Dark'}_Gray_${kind}/MapServer/tile/{z}/{y}/{x}`;
/** Fond de carte assorti au thème (change avec lui). */
export function baseTiles(kind: 'Base' | 'Reference' = 'Base', o: L.TileLayerOptions = {}) {
  const layer = L.tileLayer(tileUrl(kind), { maxZoom: 16, ...o });
  bases.add({ layer, kind });
  return layer;
}
function paint() {
  const light = choice === 'light' || (choice === 'auto' && mq.matches), root = document.documentElement;
  const changed = root.dataset.theme !== (light ? 'light' : 'dark');
  root.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#eef3fb' : '#15254a');
  if (changed) bases.forEach((b) => b.layer.setUrl(tileUrl(b.kind)));
  notify(light);
}
export function initTheme(theme: Theme, size: Size, onChange: (light: boolean) => void) { notify = onChange; choice = theme; setSize(size); paint(); mq.addEventListener('change', paint); }
export function setTheme(v: Theme) { choice = v; paint(); }
export function setSize(v: Size) { document.documentElement.dataset.size = v; }
