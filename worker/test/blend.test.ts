import assert from 'node:assert/strict';
import { blendHourly, dailyFromHourly, weightsFromScores, computeAlerts, MODELS, type OMResponse } from '../src/blend.ts';

// Réponse simulée : 24 h, 7 modèles ; ECMWF « juste » (10°C), GFS biaisé (+4°C)
const time = Array.from({ length: 24 }, (_, i) => `2026-12-19T${String(i).padStart(2, '0')}:00`);
const hourly: OMResponse['hourly'] = { time };
for (const m of MODELS) {
  const bias = m === 'gfs_seamless' ? 4 : 0;
  hourly[`temperature_2m_${m}`] = time.map(() => 10 + bias);
  hourly[`apparent_temperature_${m}`] = time.map(() => 8);
  hourly[`relative_humidity_2m_${m}`] = time.map(() => 70);
  hourly[`precipitation_${m}`] = time.map(() => (m === 'jma_gsm' ? 3 : 0)); // un seul modèle pluvieux
  hourly[`weather_code_${m}`] = time.map(() => (m === 'jma_gsm' ? 63 : 1));
  hourly[`wind_speed_10m_${m}`] = time.map(() => 15);
  hourly[`wind_gusts_10m_${m}`] = time.map(() => 30);
  hourly[`wind_direction_10m_${m}`] = time.map(() => (m === 'icon_global' ? 350 : 10));
  hourly[`cloud_cover_${m}`] = time.map(() => 30);
}
hourly['temperature_2m_ukmo_global_deterministic_10km'] = time.map(() => null); // modèle manquant
const om: OMResponse = { latitude: 36.45, longitude: 4.53, elevation: 200, utc_offset_seconds: 3600, hourly };

// Poids égaux
const eq = weightsFromScores([]);
const h = blendHourly(om, eq);
assert.equal(h.length, 24);
assert.ok(h[0].temp! > 10 && h[0].temp! < 11, `moyenne égale ${h[0].temp}`);
assert.equal(h[0].prob, 14); // 1 modèle / 7
assert.equal(h[0].code, 1); // pluie minoritaire ignorée
assert.ok(h[0].dir! < 15 || h[0].dir! > 355, `direction circulaire ${h[0].dir}`);
assert.equal(h[0].spread, 4);

// Poids appris : GFS mauvais → quasi ignoré
const scores = MODELS.map((m) => ({ model: m, mae: m === 'gfs_seamless' ? 4.5 : 1, n: 100 }));
const w = weightsFromScores(scores);
assert.ok((w.gfs_seamless ?? 1) < (w.ecmwf_ifs025 ?? 0) / 5);
const h2 = blendHourly(om, w);
assert.ok(h2[0].temp! < h[0].temp!, 'pondération corrige le biais');

// Moins de 3 modèles vérifiés → poids égaux
const w3 = weightsFromScores(scores.slice(0, 2));
assert.equal(w3.ecmwf_ifs025, w3.gfs_seamless);

const d = dailyFromHourly(h);
assert.equal(d.length, 1);
assert.equal(d[0].confidence, 'moyenne');
// Alertes : 5 modèles sur 7 voient de la neige à partir de 6h, 1 seul voit des rafales
for (const [k, m] of MODELS.entries()) {
  hourly[`snowfall_${m}`] = time.map((_, i) => (k < 5 && i >= 6 ? 1.5 : 0));
  hourly[`weather_code_${m}`] = time.map((_, i) => (k < 5 && i >= 6 ? 73 : 1));
  hourly[`wind_gusts_10m_${m}`] = time.map(() => (k === 0 ? 90 : 30));
}
const al = computeAlerts(om, eq, 0, 24);
assert.equal(al.length, 1, JSON.stringify(al));
assert.equal(al[0].type, 'neige');
assert.equal(al[0].level, 'orange');
assert.equal(al[0].start, '2026-12-19T06:00');
console.log('ALERTE', al[0]);
console.log('OK', { temp: h[0].temp, tempPondere: h2[0].temp, jour: d[0] });
