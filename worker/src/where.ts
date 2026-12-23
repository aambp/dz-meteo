// Izem : reconnaître le lieu cité dans une question (« je peux monter à Tikjda samedi ? »).
export type Spot = { name: string; lat: number; lon: number };
export const plain = (s: string) => ` ${s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f]/g, '').replace(/[أإآ]/g, 'ا').replace(/[^a-z0-9\u0621-\u064a]+/g, ' ').trim()} `;

const AFTER = new Set(['a', 'au', 'aux', 'vers', 'pour', 'de', 'du', 'sur', 'jusqu', 'd', 'chez', 'di', 'ar', 'في', 'الى', 'نحو', 'على', 'من']);
// Mots qui suivent ces prépositions sans être un lieu (certains sont aussi des villages)
const NOT = new Set(('la le les l un une mon ma mes notre votre ce cet cette midi minuit demain matin soir apres aujourd hui week lundi mardi mercredi jeudi vendredi samedi dimanche quelle quel heure heures partir plage mer montagne '
  + 'neige pluie vent soleil orage orages temps route pied velo moto voiture bateau pecher peche travail ecole maison cote nord sud est ouest algerie risque chance degres parapluie faire aller sortir monter semer planter irriguer recolter '
  + 'arroser laver etendre chauffer chaud froid moi nous vous toi quoi combien nuit jour jours semaine mois ici '
  + 'غدا اليوم الليل الصباح المساء البحر الشاطئ الجبل الطريق الجزائر السبت الاحد الاثنين الثلاثاء الاربعاء الخميس الجمعة هذا هذه').split(' '));

/** Suites de mots pouvant être un lieu, la plus longue d'abord, dans l'ordre de la question. */
export function candidates(q: string): string[] {
  const w = plain(q).trim().split(' '), out: string[] = [];
  const add = (i: number, first?: string) => {
    if (!w[i] || NOT.has(w[i]) || AFTER.has(w[i])) return;
    let n = 1; while (n < 3 && w[i + n] && !NOT.has(w[i + n]) && !AFTER.has(w[i + n])) n++;
    for (; n > 0; n--) { const c = [first ?? w[i], ...w.slice(i + 1, i + n)].join(' '); if (c.length >= 3 && !out.includes(c)) out.push(c); }
  };
  w.forEach((x, i) => {
    if (AFTER.has(x)) add(i + 1);
    else if (/^[بل][\u0621-\u064a]{4,}/.test(x) && !NOT.has(x)) add(i, x.slice(1)); // « بتيكجدة »
  });
  if (w.length <= 3) add(0); // « météo Tikjda », « Tikjda ? »
  if (w.length <= 4 && /^(meteo|temps|طقس|الطقس)$/.test(w[0])) add(1);
  return out;
}

/** Lieu cité, ou null. `geo` ne renvoie que des lieux d'Algérie ; seul un nom identique est retenu. */
export async function findPlace(q: string, known: Spot[], geo: (name: string) => Promise<Spot[]>): Promise<Spot | null> {
  const p = plain(q), cand = candidates(q);
  // Lieux connus : le nom le plus long l'emporte (« Tizi Ouzou » avant « Tizi ») ; à égalité, celui cité en dernier (la destination)
  // En arabe la préposition est collée au nom : « ببجاية », « للبليدة »
  const text = p + p.replace(/ لل(?=[\u0621-\u064a]{3})/g, ' ال').replace(/ [بلو](?=[\u0621-\u064a]{4})/g, ' ');
  const hits = known.filter((k) => text.includes(plain(k.name))).sort((a, b) => plain(b.name).length - plain(a.name).length)
    .filter((k, i, all) => !all.slice(0, i).some((o) => plain(o.name).includes(plain(k.name))))
    .sort((a, b) => p.lastIndexOf(plain(b.name)) - p.lastIndexOf(plain(a.name)));
  if (hits[0]) return hits[0];
  for (const c of cand.slice(0, 5)) {
    const r = (await geo(c).catch(() => [])).find((x) => plain(x.name) === plain(c));
    if (r) return r;
  }
  return null;
}

/** Autres façons d'écrire les villes et cols connus (arabe, usage courant) : nom écrit → nom affiché. */
export const ALSO: Record<string, string> = {
  'تيرورده': 'Col de Tirourda', tirourda: 'Col de Tirourda', chellata: 'Col de Chellata', 'تيكجدة': 'Tikjda', 'تيكجده': 'Tikjda', 'ياكوران': 'Yakouren', 'الشريعة': 'Chréa', 'بابور': 'Babor',
  'العاصمة': 'Alger', 'وهران': 'Oran', 'قسنطينة': 'Constantine', 'عنابة': 'Annaba', 'بجاية': 'Béjaïa', bgayet: 'Béjaïa', bougie: 'Béjaïa', 'تيزي وزو': 'Tizi Ouzou', 'أقبو': 'Akbou', 'سطيف': 'Sétif',
  'باتنة': 'Batna', 'البليدة': 'Blida', 'تلمسان': 'Tlemcen', 'الشلف': 'Chlef', 'جيجل': 'Jijel', 'البويرة': 'Bouira', 'المدية': 'Médéa', 'تيارت': 'Tiaret', 'مستغانم': 'Mostaganem', 'سكيكدة': 'Skikda',
  'قالمة': 'Guelma', 'تبسة': 'Tébessa', 'سوق أهراس': 'Souk Ahras', 'برج بوعريريج': 'Bordj Bou Arréridj', bba: 'Bordj Bou Arréridj', 'المسيلة': "M'Sila", msila: "M'Sila", 'الجلفة': 'Djelfa', 'الأغواط': 'Laghouat',
  'بسكرة': 'Biskra', 'الوادي': 'El Oued', 'ورقلة': 'Ouargla', 'غرداية': 'Ghardaïa', 'بشار': 'Béchar', 'أدرار': 'Adrar', 'تندوف': 'Tindouf', 'تمنراست': 'Tamanrasset', 'إليزي': 'Illizi', 'جانت': 'Djanet',
  'عين صالح': 'In Salah', 'تيميمون': 'Timimoun', 'البيض': 'El Bayadh', 'النعامة': 'Naâma', 'سعيدة': 'Saïda', 'سيدي بلعباس': 'Sidi Bel Abbès', 'معسكر': 'Mascara', 'خنشلة': 'Khenchela', 'حاسي مسعود': 'Hassi Messaoud',
};
