import assert from 'node:assert';
import { wanted, grouped } from '../src/push';
const off = (type: string, level: string) => ({ type, level, official: true }), calc = (type: string, level: string) => ({ type, level });
const std = { all_alerts: 0, sea: 0 };
assert(wanted(off('neige', 'orange'), std, false)); assert(wanted(off('vent', 'rouge'), std, false));
assert(!wanted(off('orage', 'jaune'), std, false)); assert(!wanted(calc('sable', 'rouge'), std, false)); assert(!wanted(calc('vent', 'orange'), std, true));
assert(wanted(calc('vent', 'rouge'), std, true)); // flux officiel muet
assert(!wanted(calc('mer', 'rouge'), std, true)); assert(!wanted(calc('mer', 'orange'), { all_alerts: 1, sea: 0 }, false)); assert(wanted(calc('mer', 'jaune'), { sea: 1 }, false));
assert(wanted(calc('gel', 'jaune'), { all_alerts: 1 }, false));
assert(!wanted(off('mer', 'orange'), std, false)); assert(!wanted(off('gel', 'orange'), { muted: 'gel,vent' }, false)); assert(wanted(off('neige', 'orange'), { muted: 'gel,vent' }, false));
const it = (type: string) => ({ type, level: 'orange', official: true, start: '2026-12-23T07:00', end: '2026-12-23T22:00', places: ['Beni Zikki'] });
const g = grouped([it('neige'), it('pluie')], 'fr'); console.log(g.title, '|', g.body);
assert(g.title.includes('orange') && g.body.includes('Neige') && g.body.includes('Fortes pluies'));
console.log(grouped([it('neige'), it('pluie')], 'ar').title); console.log('NOTIFS OK');
