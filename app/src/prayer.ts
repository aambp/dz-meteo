// Horaires de prière (méthode praytimes.org) — Fajr 18°, Isha 17°, Asr chaféite, heure de l'Algérie (UTC+1).
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;
const fix = (a: number, b: number) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };

function julian(y: number, m: number, d: number) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

function sun(jd: number) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15, 24);
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt: q / 15 - RA };
}

export interface Prayers { fajr: string; sunrise: string; dhuhr: string; asr: string; maghrib: string; isha: string }

export function prayerTimes(date: Date, lat: number, lon: number, tz = 1): Prayers {
  const jd = julian(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lon / (15 * 24);
  const noon = (t: number) => fix(12 - sun(jd + t).eqt, 24);
  const angleTime = (angle: number, t: number, before: boolean) => {
    const { decl } = sun(jd + t);
    const T = deg(Math.acos((-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat))))) / 15;
    return noon(t) + (before ? -T : T);
  };
  const asrTime = (t: number) => {
    const { decl } = sun(jd + t);
    const angle = -deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(lat - decl))))));
    return angleTime(angle, t, false);
  };
  const adj = (h: number, extraMin = 0) => {
    let x = h + tz - lon / 15 + extraMin / 60;
    x = fix(x, 24);
    const hh = Math.floor(x), mm = Math.round((x - hh) * 60);
    return `${String(mm === 60 ? hh + 1 : hh).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
  };
  return {
    fajr: adj(angleTime(18, 5 / 24, true)),
    sunrise: adj(angleTime(0.833, 6 / 24, true)),
    dhuhr: adj(noon(12 / 24), 1),
    asr: adj(asrTime(13 / 24)),
    maghrib: adj(angleTime(0.833, 18 / 24, false), 3),
    isha: adj(angleTime(17, 18 / 24, false)),
  };
}

/** Mois du calendrier hégirien (9 = Ramadan), via Intl. */
export function hijriMonth(d = new Date()): number {
  try {
    const m = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric' }).format(d);
    return parseInt(m, 10);
  } catch { return 0; }
}
