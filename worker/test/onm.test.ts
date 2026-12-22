import { parseCap, inPoly, eventType } from '../src/onm';
const info = (l: string, ev: string, area: string) => `<info><language>${l}</language><category>Met</category><event>${ev}</event><urgency>Immediate</urgency><severity>Severe</severity><certainty>Observed</certainty><onset>2026-12-22T12:00:00+00:00</onset><expires>2026-12-23T06:00:00+00:00</expires><headline>H &amp; ${ev}</headline><description>D</description><instruction>I</instruction><web>https://www.meteo.dz/</web><area><areaDesc>${area}</areaDesc><polygon>36.5,2.8 36.9,2.8 36.9,3.4 36.5,3.4 36.5,2.8</polygon></area></info>`;
const a = parseCap(`<?xml version="1.0"?><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>X1</identifier><sent>2026-12-22T07:14:33+00:00</sent><status>Actual</status><msgType>Alert</msgType>${info('fr-FR', 'PLUIE', 'Alger')}${info('en-US', 'Rain', 'Algiers')}${info('ar-AR', 'أمطار', 'الجزائر')}</alert>`)!;
const eq = (x: unknown, y: unknown) => { if (JSON.stringify(x) !== JSON.stringify(y)) throw new Error(`${JSON.stringify(x)} ≠ ${JSON.stringify(y)}`); };
eq([a.wilaya, a.type, a.level, a.start, a.end, a.headline.fr, a.event.ar], ['16', 'pluie', 'orange', '2026-12-22T13:00', '2026-12-23T07:00', 'H & PLUIE', 'أمطار']);
eq(inPoly(36.75, 3.05, a.poly!), true); eq(inPoly(36.46, 4.53, a.poly!), false);
eq(['Snow and Ice', 'Thunderstorm', 'Strong Wind', 'Sand Storm', 'Heat Wave', 'Rain'].map((e) => eventType(e)), ['neige', 'orage', 'vent', 'sable', 'canicule', 'pluie']);
console.log('ONM OK');
