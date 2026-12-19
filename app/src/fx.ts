// Moteur d'ambiance animée sur un seul <canvas> plein écran.
// Pluie (inclinée par le vent), gouttes sur la vitre, orage (éclairs + flash + vibration), neige,
// soleil (rayons), nuit (étoiles + lune selon sa phase), brouillard, sable, nuages.
// Économe : DPR plafonné, nombre de particules proportionnel à l'écran, 30 i/s sur petits appareils,
// arrêt quand l'appli est cachée, en mode économie, batterie faible ou « réduire les animations ».

export interface Scene {
  kind: 'clear' | 'night' | 'cloud' | 'rain' | 'storm' | 'snow' | 'fog' | 'dust';
  intensity: number;   // 0..1 (pluie/neige : mm/h ramenés à 0..1)
  wind: number;        // km/h
  windDir: number;     // degrés (d'où vient le vent)
  cloud: number;       // 0..100 %
  isNight: boolean;
}

type P = { x: number; y: number; vx: number; vy: number; r: number; a: number; l?: number };

let cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D;
let W = 0, H = 0, dpr = 1;
let scene: Scene = { kind: 'clear', intensity: 0, wind: 0, windDir: 0, cloud: 0, isNight: false };
let parts: P[] = [], drops: P[] = [], clouds: P[] = [], stars: P[] = [];
let raf = 0, last = 0, acc = 0, enabled = true, paused = false;
let flash = 0, bolt: { pts: [number, number][]; life: number } | null = null, nextBolt = 0;
let onThunder: (() => void) | null = null;
const LOW_END = (navigator.hardwareConcurrency ?? 4) <= 4;
const FRAME = 1000 / (LOW_END ? 30 : 60);

export function initFx(thunder?: () => void) {
  cv = document.createElement('canvas');
  cv.id = 'fxc';
  document.body.prepend(cv);
  ctx = cv.getContext('2d', { alpha: true })!;
  onThunder = thunder ?? null;
  resize();
  addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', checkEnabled);
  checkEnabled();
  // Batterie faible et non branchée → animations coupées
  (navigator as any).getBattery?.().then((b: any) => {
    const upd = () => { lowBattery = b.level < 0.2 && !b.charging; checkEnabled(); };
    b.addEventListener('levelchange', upd); b.addEventListener('chargingchange', upd); upd();
  }).catch(() => {});
}
let lowBattery = false, userOff = false;
export function setFxEnabled(on: boolean) { userOff = !on; checkEnabled(); }
function checkEnabled() {
  enabled = !userOff && !lowBattery && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (cv) cv.style.display = enabled ? '' : 'none';
  enabled ? start() : stop();
}
/** Mettre en pause quand un onglet lourd (cartes) est affiché. */
export function pauseFx(p: boolean) { paused = p; p ? stop() : start(); }

function resize() {
  dpr = Math.min(1.5, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  build();
}

export function setScene(s: Scene) {
  const changed = s.kind !== scene.kind || Math.abs(s.intensity - scene.intensity) > 0.15 || Math.abs(s.cloud - scene.cloud) > 20;
  scene = s;
  if (changed && cv) build();
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// Sprites pré-rendus (un dégradé radial coûte cher à recréer à chaque image)
const spriteCache = new Map<string, HTMLCanvasElement>();
function blob(col: string): HTMLCanvasElement {
  let c = spriteCache.get(col);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(1, `rgba(${col},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  spriteCache.set(col, c);
  return c;
}
let sunSprite: HTMLCanvasElement | null = null;
function sun(size: number): HTMLCanvasElement {
  if (sunSprite && sunSprite.width === size) return sunSprite;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d')!, m = size / 2;
  x.translate(m, m);
  for (let i = 0; i < 12; i++) {
    x.rotate(Math.PI / 6);
    const g = x.createLinearGradient(0, 0, 0, m);
    g.addColorStop(0, 'rgba(255,240,180,0.16)'); g.addColorStop(1, 'rgba(255,240,180,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(-14, 0); x.lineTo(14, 0); x.lineTo(60, m); x.lineTo(-60, m); x.fill();
  }
  const halo = x.createRadialGradient(0, 0, 0, 0, 0, 140);
  halo.addColorStop(0, 'rgba(255,245,200,0.55)'); halo.addColorStop(1, 'rgba(255,245,200,0)');
  x.fillStyle = halo; x.beginPath(); x.arc(0, 0, 140, 0, Math.PI * 2); x.fill();
  return (sunSprite = c);
}
const area = () => (W * H) / (390 * 844); // 1 = écran de téléphone standard

function build() {
  parts = []; drops = []; clouds = []; stars = [];
  const k = Math.min(2, area()) * (LOW_END ? 0.6 : 1);
  const { kind, intensity } = scene;
  if (kind === 'rain' || kind === 'storm') {
    const n = Math.round((60 + 260 * intensity) * k);
    for (let i = 0; i < n; i++) parts.push(newRain(true));
    if (intensity > 0.45 || kind === 'storm') for (let i = 0; i < Math.round(14 * k); i++) drops.push(newDrop(true));
  } else if (kind === 'snow') {
    const n = Math.round((50 + 150 * intensity) * k);
    for (let i = 0; i < n; i++) parts.push(newFlake(true));
  } else if (kind === 'dust') {
    for (let i = 0; i < Math.round(120 * k); i++) parts.push({ x: rnd(0, W), y: rnd(0, H), vx: rnd(40, 110), vy: rnd(-6, 6), r: rnd(0.6, 1.8), a: rnd(0.15, 0.45) });
  }
  if (kind === 'night') for (let i = 0; i < Math.round(90 * k); i++) stars.push({ x: rnd(0, W), y: rnd(0, H * 0.6), vx: 0, vy: 0, r: rnd(0.4, 1.4), a: rnd(0, Math.PI * 2) });
  const nc = kind === 'fog' ? 7 : Math.round((scene.cloud / 100) * 6 + (kind === 'cloud' || kind === 'rain' || kind === 'storm' ? 2 : 0));
  for (let i = 0; i < nc; i++) clouds.push({ x: rnd(-200, W), y: kind === 'fog' ? rnd(H * 0.1, H * 0.9) : rnd(-40, H * 0.35), vx: rnd(4, 12), vy: 0, r: rnd(120, 260), a: kind === 'fog' ? rnd(0.08, 0.16) : rnd(0.05, 0.12) });
}

function windVec() {
  // composante horizontale (vent d'ouest → vers la droite)
  const rad = ((scene.windDir + 180) * Math.PI) / 180;
  return Math.sin(rad) * Math.min(scene.wind, 80);
}
function newRain(anyY = false): P {
  const v = rnd(650, 950) * (0.8 + scene.intensity * 0.4);
  return { x: rnd(-50, W + 50), y: anyY ? rnd(0, H) : rnd(-60, -10), vx: windVec() * 6, vy: v, r: rnd(0.8, 1.4), a: rnd(0.25, 0.55), l: rnd(10, 22) * (0.7 + scene.intensity * 0.6) };
}
function newFlake(anyY = false): P {
  return { x: rnd(0, W), y: anyY ? rnd(0, H) : -10, vx: windVec() * 0.8, vy: rnd(25, 70), r: rnd(1, 3.2), a: rnd(0, Math.PI * 2) };
}
function newDrop(anyY = false): P {
  return { x: rnd(0, W), y: anyY ? rnd(0, H) : rnd(0, H * 0.5), vx: 0, vy: 0, r: rnd(3, 9), a: rnd(0.35, 0.7), l: rnd(1.5, 6) /* durée avant glissement */ };
}

function start() {
  if (!enabled || paused || raf || document.hidden || !cv) return;
  last = performance.now(); acc = 0;
  raf = requestAnimationFrame(loop);
}
function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; if (ctx) ctx.clearRect(0, 0, W, H); }

function loop(t: number) {
  raf = requestAnimationFrame(loop);
  acc += t - last; last = t;
  if (acc < FRAME) return;
  const dt = Math.min(0.05, acc / 1000); acc = 0;
  draw(dt, t);
}

function draw(dt: number, t: number) {
  ctx.clearRect(0, 0, W, H);
  const { kind } = scene;

  // Soleil : rayons qui tournent lentement (sprite tourné)
  if (kind === 'clear') {
    const size = Math.round(Math.max(W, H) * 1.4), sp = sun(size);
    ctx.save(); ctx.translate(W * 0.75, H * 0.07); ctx.rotate(t / 40000);
    ctx.drawImage(sp, -size / 2, -size / 2); ctx.restore();
  }

  // Nuit : étoiles scintillantes + lune dans sa phase réelle
  if (kind === 'night') {
    for (const s of stars) {
      s.a += dt * 1.5;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(s.a);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawMoon(W * 0.8, H * 0.1, 22);
  }

  // Nuages / brouillard
  for (const c of clouds) {
    c.x += c.vx * dt;
    if (c.x - c.r > W) c.x = -c.r * 2;
    ctx.globalAlpha = c.a;
    ctx.drawImage(blob(kind === 'storm' ? '60,60,80' : kind === 'dust' ? '200,150,90' : '230,236,248'), c.x - c.r, c.y - c.r, c.r * 2, c.r * 2);
  }
  ctx.globalAlpha = 1;

  // Pluie inclinée
  if (kind === 'rain' || kind === 'storm') {
    ctx.strokeStyle = 'rgba(190,215,255,0.5)'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const p of parts) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y > H + 20 || p.x < -60 || p.x > W + 60) Object.assign(p, newRain());
      const k = p.l! / p.vy;
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * k, p.y - p.l!);
    }
    ctx.lineWidth = 1.1; ctx.stroke();
    // Gouttes sur la vitre (effet loupe simplifié : reflet + ombre)
    for (const d of drops) {
      d.l! -= dt;
      if (d.l! < 0) { d.vy = Math.min(220, d.vy + 260 * dt); d.y += d.vy * dt; }
      if (d.y > H + 20) Object.assign(d, newDrop());
      ctx.globalAlpha = d.a;
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.85, d.r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.35, d.r * 0.22, 0, Math.PI * 2); ctx.fill();
      if (d.vy > 0) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(d.x - d.r * 0.25, d.y - d.r * 6, d.r * 0.5, d.r * 5); }
    }
    ctx.globalAlpha = 1;
  }

  // Orage : éclairs aléatoires
  if (kind === 'storm') {
    if (t > nextBolt) {
      nextBolt = t + rnd(3500, 9000);
      bolt = { pts: makeBolt(rnd(W * 0.15, W * 0.85)), life: 0.35 };
      flash = 0.32;
      onThunder?.();
    }
    if (bolt) {
      bolt.life -= dt;
      ctx.strokeStyle = `rgba(235,240,255,${Math.max(0, bolt.life / 0.35)})`; ctx.lineWidth = 2.2;
      ctx.shadowColor = '#cfe0ff'; ctx.shadowBlur = 18;
      ctx.beginPath(); bolt.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.shadowBlur = 0;
      if (bolt.life <= 0) bolt = null;
    }
    if (flash > 0) { ctx.fillStyle = `rgba(220,230,255,${flash})`; ctx.fillRect(0, 0, W, H); flash -= dt * 2.2; }
  }

  // Neige
  if (kind === 'snow') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    for (const p of parts) {
      p.a += dt; p.x += (p.vx + Math.sin(p.a) * 18) * dt; p.y += p.vy * dt;
      if (p.y > H + 10) Object.assign(p, newFlake());
      if (p.x > W + 10) p.x = -10; else if (p.x < -10) p.x = W + 10;
      ctx.moveTo(p.x + p.r, p.y); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Sable : voile ocre + grains rapides
  if (kind === 'dust') {
    ctx.fillStyle = 'rgba(190,140,80,0.18)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(240,200,140,0.75)';
    ctx.beginPath();
    for (const p of parts) {
      p.x += p.vx * dt; p.y += p.vy * dt + Math.sin(t / 500 + p.x) * 0.2;
      if (p.x > W + 5) { p.x = -5; p.y = rnd(0, H); }
      ctx.moveTo(p.x + p.r, p.y); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function makeBolt(x0: number): [number, number][] {
  const pts: [number, number][] = [[x0, 0]];
  let x = x0, y = 0;
  while (y < H * 0.55) { y += rnd(18, 42); x += rnd(-28, 28); pts.push([x, y]); }
  return pts;
}

/** Phase de la lune (0 = nouvelle, 0,5 = pleine), d'après une nouvelle lune de référence. */
export function moonPhase(d = new Date()) {
  const ref = Date.UTC(2000, 0, 6, 18, 14) / 864e5, syn = 29.530588853;
  const p = ((d.getTime() / 864e5 - ref) % syn) / syn;
  return p < 0 ? p + 1 : p;
}
function drawMoon(x: number, y: number, r: number) {
  const p = moonPhase();
  const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 3);
  glow.addColorStop(0, 'rgba(230,235,255,0.25)'); glow.addColorStop(1, 'rgba(230,235,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, Math.PI * 2); ctx.fill();
  const LIT = '#f2f0e4', DARK = '#2a3150';
  ctx.fillStyle = DARK; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  // moitié éclairée : à droite quand la lune croît, à gauche quand elle décroît
  const waxing = p < 0.5;
  ctx.fillStyle = LIT; ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing); ctx.closePath(); ctx.fill();
  // terminateur : ellipse claire (gibbeuse) ou sombre (croissant) sur l'autre moitié
  const rx = Math.abs(Math.cos(p * 2 * Math.PI)) * r;
  const gibbous = p > 0.25 && p < 0.75;
  ctx.fillStyle = gibbous ? LIT : DARK;
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), r, 0, 0, Math.PI * 2); ctx.fill();
}
