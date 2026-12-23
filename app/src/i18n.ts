// Traductions FR / AR / Tamazight (kabyle, graphie latine — à faire relire par un locuteur).
export type Lang = 'fr' | 'ar' | 'kab';

const fr = {
  add_city: 'Ajouter une ville', alerts: 'Alertes', hours48: '48 prochaines heures', days7: '7 jours', tapday: '· touchez un jour pour le détail',
  models: 'Ce que disent les modèles', zones: "Zones d'alerte", zones_off: 'Alertes désactivées (🔔 en haut pour les activer).',
  zones_note: "Jusqu'à 5 lieux. Aucune position suivie en continu : votre position n'est mise à jour qu'à l'ouverture de l'appli, arrondie à ~1 km.",
  ref_station: 'Poids calés sur les observations de {s} ({km} km).', ref_none: 'Pas de station de référence proche : poids égaux.', updated: 'Mis à jour {h}.',
  feels: 'ressenti', confidence: 'Confiance', conf_haute: 'haute', conf_moyenne: 'moyenne', conf_faible: 'faible', models_between: 'modèles entre {a} et {b}',
  rain_total: '{v} mm au total', gust_max: 'rafales max {v} km/h', humidity: "{v}% d'humidité",
  search_ph: 'Ville, village (ex. Beni Zikki)', my_pos: '📍 Ma position', close: 'Fermer', no_result: 'Aucun résultat', loading: 'Chargement…',
  error_load: 'Impossible de charger la météo ({e}).', offline_now: 'Hors ligne', offline_from: 'Hors ligne · prévision de {d}', data_from: 'Prévision de {d} · mise à jour…', offline_nodata: 'Hors ligne et pas encore de prévision enregistrée pour ce lieu.', add_hint: 'Ajoutez une ville avec ＋',
  tab_weather: 'Météo', tab_map: 'Carte', tab_more: 'Plus',
  now_rain_at: '🌧️ Pluie vers {t}', now_raining_until: '🌧️ Il pleut, fin vers {t}', now_raining: '🌧️ Il pleut, au moins 3 h encore', now_dry: '☀️ Pas de pluie dans les 3 h',
  layer_rain: 'Radar pluie', layer_temp: 'Températures', layer_radar: 'Radar observé', layer_reports: 'Signalements', hour_now: 'maintenant',
  radar_note: 'Radar RainViewer : couverture très partielle en Algérie (2 dernières heures).',
  report_btn: '📣 Signaler la météo ici', report_title: 'Quel temps fait-il chez vous ?', report_sent: 'Merci, signalement envoyé !', report_need_gps: 'Activez la localisation pour signaler.',
  reports_near: 'Signalements récents autour de vous', reports_none: 'Aucun signalement récent à moins de 30 km.',
  air_title: 'Air, UV et poussières', aqi: "Qualité de l'air", uv: 'Indice UV', dust: 'Poussières',
  aqi_1: 'bonne', aqi_2: 'correcte', aqi_3: 'moyenne', aqi_4: 'mauvaise', aqi_5: 'très mauvaise',
  uv_low: 'faible', uv_mod: 'modéré · lunettes', uv_high: 'élevé · crème solaire, chapeau', uv_vhigh: 'très élevé · évitez le soleil 12h-16h',
  sun_title: 'Soleil et prières', sunrise: 'Lever', sunset: 'Coucher', fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha',
  prayer_note: 'Horaires calculés (Fajr 18°, Isha 17°) : se référer à la mosquée pour l’horaire officiel.',
  ramadan: '🌙 Ramadan', ftour: 'Ftour', shour: 'Fin du shour',
  passes_title: 'Routes de montagne (24 h)', pass_ok: '✅ dégagé', pass_snow: '❄️ neige ({v} cm)', pass_snow_light: '🌨️ un peu de neige', pass_ice: '🧊 risque de verglas',
  reliability: 'Quel modèle est le plus juste ici ?', reliability_none: 'Les scores apparaissent après ~2 jours de mesures.', mae: 'erreur moyenne {v}°',
  lang: 'Langue', about: 'Données : Open-Meteo (ECMWF, DWD, NOAA, Météo-France, UKMO, GEM, JMA), MET Norway, CAMS, RainViewer, aviationweather.gov. by AMN Conseil.',
  vigilance: 'vigilance', lvl_jaune: 'jaune', lvl_orange: 'orange', lvl_rouge: 'rouge', from: 'À partir de',
  today: "Aujourd'hui", tomorrow: 'Demain',
  a_neige: '❄️ Neige attendue', a_orage: '⛈️ Orages', a_pluie: '🌧️ Fortes pluies', a_vent: '💨 Rafales violentes', a_canicule: '🔥 Fortes chaleurs', a_gel: '🧊 Gel', a_sable: '🌪️ Vent de sable',
  r_soleil: '☀️ Soleil', r_nuages: '☁️ Nuageux', r_pluie: '🌧️ Pluie', r_averse: '🌦️ Averse', r_orage: '⛈️ Orage', r_grele: '🧊 Grêle', r_neige: '❄️ Neige', r_brouillard: '🌫️ Brouillard', r_sable: '🌪️ Sable', r_vent: '💨 Vent fort',
  w_clear: 'Ciel dégagé', w_few: 'Peu nuageux', w_partly: 'Partiellement nuageux', w_overcast: 'Couvert', w_fog: 'Brouillard', w_drizzle: 'Bruine', w_rain: 'Pluie',
  w_heavyrain: 'Forte pluie', w_freezing: 'Pluie verglaçante', w_snow: 'Neige', w_heavysnow: 'Forte neige', w_showers: 'Averses', w_storm: 'Orage', w_hail: 'Orage avec grêle',
  tab_vig: 'Vigilance', v_note: 'Vigilance calculée par DZ Météo (7 modèles, 72 h) · mise à jour {h}. Pour les consignes officielles, suivez l’ONM.', v_none: 'Aucune vigilance en cours en Algérie.', v_none_one: 'Pas de vigilance.', share: 'Partager', copied: 'Copié dans le presse-papiers',
  upd_title: 'Mise à jour disponible ({v})', upd_btn: 'Installer', upd_later: 'Plus tard', upd_web: 'Nouvelle version de DZ Météo', upd_reload: 'Recharger',
  layer_sat: 'Satellite', past: 'passé', rain_note: 'Radar de prévision : pluie des 7 modèles, au quart d’heure, de −2 h à +24 h.', sat_note: 'Pluie observée par satellite (NASA GPM IMERG), avec ~5 h de retard.',
  pass_open: 'Ouvert', pass_chains: 'Chaînes', pass_closed: 'Fermé', pass_reported: 'signalé il y a {m} min ({n}×)', pass_ground: 'au sol', pass_note: 'État de la route signalé par les usagers ces 12 dernières heures : touchez pour signaler ce que vous voyez sur place.', 
  ess_note: 'Vous recevez uniquement les vigilances officielles orange et rouges de Météo Algérie pour vos lieux.', all_alerts: 'Toutes les alertes', all_alerts_note: 'Ajoute les vigilances jaunes, les calculs de DZ Météo, le rappel 2 h avant et la fin d’alerte. Désactivé par défaut.',
  sea_alerts: '🌊 Alertes mer forte', sea_alerts_note: 'Pour la pêche ou la plage : prévient quand les vagues dépassent 2,5 m sur la côte la plus proche de vos lieux. Désactivé par défaut.',
  w_title: 'La météo en Algérie', w_tip: 'Touchez une ville, ou choisissez la vôtre :', w_geo: '📍 Utiliser ma position', w_geo_wait: '📍 Recherche de votre position…', w_geo_no: 'Position introuvable : vérifiez l’autorisation, ou cherchez votre ville.', w_search: '🔍 Chercher une ville', w_alert: '{n} wilaya(s) en vigilance {l}',
  n_alerts: '{n} alertes',
  all_dz: 'Toute l’Algérie',
  ask_hello0: 'Azul, je suis Izem, votre assistant météo ! Pour quelle ville voulez-vous la météo ? Choisissez ci-dessous ou écrivez son nom.', ask_ok: 'D’accord, je regarde pour {p}. Posez-moi votre question !', ask_which: 'Plusieurs lieux portent ce nom. Lequel ?', ask_where: 'Pour quelle ville ?', ask_unknown: 'Je ne trouve pas ce lieu. Essayez un autre nom, ou choisissez une ville.',
  n_title: '🔔 Mes notifications', n_on: 'Recevoir des notifications', n_level: 'Quelles alertes ?', n_ess: 'Essentiel', n_all: 'Toutes', n_types: 'Quels phénomènes ?', n_places: 'Pour quels lieux ?', n_noplace: 'Ajoutez une ville ou votre position pour recevoir ses alertes.',
  look: 'Apparence', th_auto: 'Automatique', th_light: '☀️ Clair', th_dark: '🌙 Sombre', txt_size: 'Taille du texte', sz_n: 'Normal', sz_b: 'Grand',
  layer_week: '📅 7 jours',
  slogan: 'La météo fiable sur 7 jours en Algérie',
  src_backup: 'Source de secours : MET Norway', src_saved: 'Prévision de {d}', src_down: 'Service indisponible · prévision de {d}', ref_backup: 'Prévision d’un seul modèle (données MET Norway), le temps que nos 7 modèles reviennent.',
  o_tab: 'Météo Algérie', o_tab_dz: 'Calcul DZ Météo', o_by: 'Alerte officielle de Météo Algérie', o_note: 'Alertes officielles · vérifiées à {h} · source :', o_none: 'Aucune alerte officielle en cours.', o_here: 'Chez vous', o_now: 'En cours', o_next: 'À venir', o_all: 'Toutes', o_days: 'jours',
  o_ends: 'finit dans {d}', o_starts: 'dans {d}', o_total: 'Durée totale : {d}', o_desc: 'Ce qui est attendu', o_instr: 'Conseils', o_wilayas: 'Wilayas concernées ({n})', o_sent: 'Émise le {h}',
  o_neige: 'Neige et verglas', o_orage: 'Orages', o_pluie: 'Fortes pluies', o_vent: 'Vent fort', o_canicule: 'Forte chaleur', o_gel: 'Grand froid', o_sable: 'Vent de sable', o_mer: 'Mer forte', o_feu: 'Risque de feu', o_brouillard: 'Brouillard',
  c_sev: 'Gravité', c_urg: 'Urgence', c_cert: 'Certitude', c_minor: 'Mineure', c_moderate: 'Modérée', c_severe: 'Sévère', c_extreme: 'Extrême', c_immediate: 'Immédiate', c_expected: 'Prévue', c_future: 'Future', c_past: 'Passée', c_observed: 'Observée', c_likely: 'Probable', c_possible: 'Possible', c_unlikely: 'Peu probable',
  lock: 'Vigilance sur l’écran verrouillé', lock_note: 'Notification discrète et permanente tant qu’une vigilance orange ou rouge est en cours sur la ville affichée.',
  fx: 'Animations météo', fx_note: 'Coupées automatiquement si la batterie est faible ou si « réduire les animations » est activé.',
  tab_sea: 'Mer', sea_bulletin: 'Bulletin côtier', beaches: 'Plages', water: 'Eau', waves: 'Vagues', swell: 'Houle', period: 'période', wind: 'Vent', gust: 'rafales', knots: 'nds', current: 'Courant', visibility: 'Visibilité', km_away: 'à {v} km', layer_waves: 'Vagues', a_mer: '🌊 Mer forte', flag_vert: 'Baignade : bonnes conditions', flag_orange: 'Baignade : prudence', flag_rouge: 'Baignade : déconseillée', flag_note: 'Indicateur calculé (vagues, rafales, orage) : respectez toujours le drapeau du poste de secours.', sea_calme: 'calme', sea_belle: 'belle', 'sea_peu agitée': 'peu agitée', sea_agitée: 'agitée', sea_forte: 'forte', 'sea_très forte': 'très forte', sea_grosse: 'grosse', sea: 'Mer', next72: 'Prochaines 72 h', days7m: '7 jours en mer',
  ask_hello: 'Azul, je suis Izem ! Posez-moi une question sur la météo ici : sortie, route, plage, agriculture…', ask_role: 'Votre assistant météo', t_ask: 'Izem', ask_ph: 'Ex. : je peux monter à Tikjda samedi ?', ask_btn: 'Demander', t_summary: '🔔 Résumé quotidien', sum_morning: 'Le matin à', sum_none: 'Désactivé', sum_eve: 'La veille au soir (20 h) pour le lendemain', t_route: '🚗 Météo du trajet', route_from: 'Départ', route_to: 'Arrivée', route_go: 'Calculer', route_dist: 'Distance et durée', route_best: 'Meilleur départ', route_now: 'En partant maintenant', route_clear: 'route dégagée ✅', t_act: '📅 Planificateur d’activités', act_laundry: 'Étendre le linge', act_garden: 'Jardinage', act_sport: 'Sport dehors', act_hike: 'Randonnée', act_fish: 'Pêche', act_bbq: 'Barbecue', act_none: 'pas de bon créneau', t_cmp: '⚖️ Comparer des villes', cmp_go: 'Comparer', t_agri: '🫒 Agriculture', agri_balance: 'Bilan hydrique 7 jours', agri_balance_note: 'Pluie prévue {r} mm − évaporation {e} mm', agri_irrigate: 'irrigation conseillée', agri_soil: 'Sol (humidité · température)', agri_frost: 'Gel', agri_nofrost: 'aucun gel prévu', agri_spray: 'Créneaux de traitement', t_fire: '🔥 Risque de feux de forêt', fire_note: 'Indice de Fosberg (chaleur, sécheresse de l’air, vent). En été, aucun feu, aucun mégot.', t_health: '🫁 Santé', pol_olive: 'Pollen d’olivier', pol_grass: 'Graminées', pol_mugwort: 'Armoise', pol_birch: 'Bouleau', pol_none: 'Pas de données de pollens pour ce lieu.', asthma: 'Risque pour l’asthme (poussières)', heat: 'Chaleur', t_clim: '📈 Historique et climat', clim_vs_normal: 'par rapport à la normale aujourd’hui', clim_normal: 'Normale du jour (1991-2020)', clim_record_hi: 'Record de chaleur ce jour', clim_record_lo: 'Record de froid ce jour', clim_month_rain: 'Pluie normale du mois', clim_recent: 'Jours passés', clim_note: 'Réanalyse ERA5 (maille ~25 km).', lv_low: 'faible', lv_mod: 'modéré', lv_high: 'élevé', lv_vhigh: 'très élevé', lv_normal: 'normal', lv_watch: 'vigilance', lv_danger: 'danger', a_feu: '🔥 Risque de feux', share_img: 'Partager en image',
  privacy: 'Statistiques anonymes : identifiant aléatoire, version, langue et zone (~10 km). Aucune donnée personnelle.',
  min_ago: 'il y a {v} min',
};
type Dict = typeof fr;

const ar: Dict = {
  add_city: 'إضافة مدينة', alerts: 'التنبيهات', hours48: 'الـ48 ساعة القادمة', days7: '7 أيام', tapday: '· المس يوماً للتفاصيل',
  models: 'ماذا تقول النماذج', zones: 'مناطق التنبيه', zones_off: 'التنبيهات متوقفة (🔔 في الأعلى لتفعيلها).',
  zones_note: 'حتى 5 أماكن. لا يتم تتبع موقعك باستمرار: يُحدَّث عند فتح التطبيق فقط، بدقة ~1 كم.',
  ref_station: 'أوزان مضبوطة على أرصاد {s} ({km} كم).', ref_none: 'لا توجد محطة مرجعية قريبة: أوزان متساوية.', updated: 'آخر تحديث {h}.',
  feels: 'الإحساس', confidence: 'الثقة', conf_haute: 'عالية', conf_moyenne: 'متوسطة', conf_faible: 'ضعيفة', models_between: 'النماذج بين {a} و{b}',
  rain_total: '{v} مم إجمالاً', gust_max: 'هبات حتى {v} كم/س', humidity: 'رطوبة {v}%',
  search_ph: 'مدينة، قرية (مثلاً بني زيكي)', my_pos: '📍 موقعي', close: 'إغلاق', no_result: 'لا نتيجة', loading: 'جارٍ التحميل…',
  error_load: 'تعذّر تحميل الطقس ({e}).', offline_now: 'غير متصل', offline_from: 'غير متصل · توقعات {d}', data_from: 'توقعات {d} · جارٍ التحديث…', offline_nodata: 'غير متصل ولا توجد توقعات محفوظة لهذا المكان.', add_hint: 'أضف مدينة بـ ＋',
  tab_weather: 'الطقس', tab_map: 'الخريطة', tab_more: 'المزيد',
  now_rain_at: '🌧️ مطر حوالي {t}', now_raining_until: '🌧️ تمطر، تتوقف حوالي {t}', now_raining: '🌧️ تمطر، 3 ساعات على الأقل', now_dry: '☀️ لا مطر خلال 3 ساعات',
  layer_rain: 'رادار الأمطار', layer_temp: 'درجات الحرارة', layer_radar: 'الرادار المرصود', layer_reports: 'البلاغات', hour_now: 'الآن',
  radar_note: 'رادار RainViewer: تغطية جزئية جداً في الجزائر (آخر ساعتين).',
  report_btn: '📣 أبلغ عن الطقس هنا', report_title: 'كيف الطقس عندك؟', report_sent: 'شكراً، تم الإرسال!', report_need_gps: 'فعّل تحديد الموقع للإبلاغ.',
  reports_near: 'بلاغات حديثة بالقرب منك', reports_none: 'لا بلاغات حديثة في حدود 30 كم.',
  air_title: 'الهواء والأشعة والغبار', aqi: 'جودة الهواء', uv: 'مؤشر الأشعة فوق البنفسجية', dust: 'الغبار',
  aqi_1: 'جيدة', aqi_2: 'مقبولة', aqi_3: 'متوسطة', aqi_4: 'سيئة', aqi_5: 'سيئة جداً',
  uv_low: 'ضعيف', uv_mod: 'معتدل · نظارات', uv_high: 'مرتفع · واقي شمس وقبعة', uv_vhigh: 'مرتفع جداً · تجنّب الشمس 12-16',
  sun_title: 'الشمس ومواقيت الصلاة', sunrise: 'الشروق', sunset: 'الغروب', fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء',
  prayer_note: 'مواقيت محسوبة (الفجر 18°، العشاء 17°): ارجع إلى المسجد للتوقيت الرسمي.',
  ramadan: '🌙 رمضان', ftour: 'الإفطار', shour: 'نهاية السحور',
  passes_title: 'الطرق الجبلية (24 س)', pass_ok: '✅ سالكة', pass_snow: '❄️ ثلوج ({v} سم)', pass_snow_light: '🌨️ ثلوج خفيفة', pass_ice: '🧊 خطر الجليد',
  reliability: 'أي نموذج هو الأدق هنا؟', reliability_none: 'تظهر النتائج بعد يومين تقريباً من القياسات.', mae: 'متوسط الخطأ {v}°',
  lang: 'اللغة', about: 'المعطيات: Open-Meteo (ECMWF, DWD, NOAA, Météo-France, UKMO, GEM, JMA)، MET Norway، CAMS، RainViewer. by AMN Conseil.',
  vigilance: 'مستوى اليقظة', lvl_jaune: 'أصفر', lvl_orange: 'برتقالي', lvl_rouge: 'أحمر', from: 'ابتداءً من',
  today: 'اليوم', tomorrow: 'غداً',
  a_neige: '❄️ ثلوج متوقعة', a_orage: '⛈️ عواصف رعدية', a_pluie: '🌧️ أمطار غزيرة', a_vent: '💨 رياح قوية', a_canicule: '🔥 حرارة شديدة', a_gel: '🧊 صقيع', a_sable: '🌪️ رياح رملية',
  r_soleil: '☀️ مشمس', r_nuages: '☁️ غائم', r_pluie: '🌧️ مطر', r_averse: '🌦️ زخات', r_orage: '⛈️ عاصفة', r_grele: '🧊 برد', r_neige: '❄️ ثلج', r_brouillard: '🌫️ ضباب', r_sable: '🌪️ رمال', r_vent: '💨 رياح قوية',
  w_clear: 'صحو', w_few: 'قليل السحب', w_partly: 'غائم جزئياً', w_overcast: 'غائم', w_fog: 'ضباب', w_drizzle: 'رذاذ', w_rain: 'مطر',
  w_heavyrain: 'مطر غزير', w_freezing: 'مطر متجمد', w_snow: 'ثلج', w_heavysnow: 'ثلج كثيف', w_showers: 'زخات', w_storm: 'عاصفة رعدية', w_hail: 'عاصفة مع برد',
  tab_vig: 'اليقظة', v_note: 'يقظة محسوبة من DZ Météo (7 نماذج، 72 ساعة) · تحديث {h}. للتعليمات الرسمية تابع الديوان الوطني للأرصاد الجوية.', v_none: 'لا توجد يقظة حالياً في الجزائر.', v_none_one: 'لا يقظة.', share: 'مشاركة', copied: 'تم النسخ',
  upd_title: 'تحديث متوفر ({v})', upd_btn: 'تثبيت', upd_later: 'لاحقاً', upd_web: 'إصدار جديد من DZ Météo', upd_reload: 'إعادة التحميل',
  layer_sat: 'القمر الصناعي', past: 'ماضٍ', rain_note: 'رادار التوقعات: أمطار النماذج كل ربع ساعة، من −2 س إلى +24 س.', sat_note: 'أمطار مرصودة بالقمر الصناعي (NASA GPM IMERG) بتأخر ~5 ساعات.',
  pass_open: 'مفتوح', pass_chains: 'سلاسل', pass_closed: 'مغلق', pass_reported: 'أُبلغ منذ {m} د ({n}×)', pass_ground: 'على الأرض', pass_note: 'حالة الطريق كما أبلغ عنها المستعملون خلال 12 ساعة: المس للإبلاغ عما تراه.', 
  ess_note: 'تصلك فقط التنبيهات الرسمية البرتقالية والحمراء للأرصاد الجوية الجزائرية الخاصة بأماكنك.', all_alerts: 'كل التنبيهات', all_alerts_note: 'يضيف التنبيهات الصفراء وحسابات DZ Météo والتذكير قبل ساعتين ونهاية التنبيه. معطّل افتراضياً.',
  sea_alerts: '🌊 تنبيهات البحر الهائج', sea_alerts_note: 'للصيد أو الشاطئ: ينبّه عندما يتجاوز ارتفاع الأمواج 2.5 م على أقرب ساحل. معطّل افتراضياً.',
  w_title: 'الطقس في الجزائر', w_tip: 'المس مدينة، أو اختر مدينتك:', w_geo: '📍 استعمال موقعي', w_geo_wait: '📍 جارٍ تحديد موقعك…', w_geo_no: 'تعذّر تحديد الموقع: تحقق من الإذن أو ابحث عن مدينتك.', w_search: '🔍 البحث عن مدينة', w_alert: 'ولايات في يقظة ({l}): {n}',
  n_alerts: 'التنبيهات: {n}',
  all_dz: 'كل الجزائر',
  ask_hello0: 'مرحباً، أنا إيزم، مساعدك للطقس! لأي مدينة تريد الطقس؟ اختر أدناه أو اكتب اسمها.', ask_ok: 'حسناً، سأنظر في طقس {p}. اطرح سؤالك!', ask_which: 'هناك عدة أماكن بهذا الاسم. أيها؟', ask_where: 'لأي مدينة؟', ask_unknown: 'لم أجد هذا المكان. جرّب اسماً آخر أو اختر مدينة.',
  n_title: '🔔 إشعاراتي', n_on: 'استقبال الإشعارات', n_level: 'أي تنبيهات؟', n_ess: 'الأساسية', n_all: 'الكل', n_types: 'أي ظواهر؟', n_places: 'لأي أماكن؟', n_noplace: 'أضف مدينة أو موقعك لتلقي تنبيهاته.',
  look: 'المظهر', th_auto: 'تلقائي', th_light: '☀️ فاتح', th_dark: '🌙 داكن', txt_size: 'حجم النص', sz_n: 'عادي', sz_b: 'كبير',
  layer_week: '📅 7 أيام',
  slogan: 'الطقس الموثوق لـ7 أيام في الجزائر',
  src_backup: 'مصدر احتياطي: MET Norway', src_saved: 'توقعات {d}', src_down: 'الخدمة غير متاحة · توقعات {d}', ref_backup: 'توقعات من نموذج واحد (معطيات MET Norway) في انتظار عودة نماذجنا السبعة.',
  o_tab: 'الأرصاد الجوية', o_tab_dz: 'حساب DZ Météo', o_by: 'تنبيه رسمي من الأرصاد الجوية الجزائرية', o_note: 'تنبيهات رسمية · تم التحقق {h} · المصدر:', o_none: 'لا يوجد أي تنبيه رسمي حالياً.', o_here: 'في منطقتك', o_now: 'جارية', o_next: 'قادمة', o_all: 'الكل', o_days: 'أيام',
  o_ends: 'ينتهي خلال {d}', o_starts: 'بعد {d}', o_total: 'المدة الإجمالية: {d}', o_desc: 'ما هو متوقع', o_instr: 'نصائح', o_wilayas: 'الولايات المعنية ({n})', o_sent: 'صدر في {h}',
  o_neige: 'ثلوج وجليد', o_orage: 'عواصف رعدية', o_pluie: 'أمطار غزيرة', o_vent: 'رياح قوية', o_canicule: 'حرارة شديدة', o_gel: 'برد شديد', o_sable: 'رياح رملية', o_mer: 'بحر هائج', o_feu: 'خطر الحرائق', o_brouillard: 'ضباب',
  c_sev: 'الخطورة', c_urg: 'الاستعجال', c_cert: 'التأكد', c_minor: 'طفيفة', c_moderate: 'متوسطة', c_severe: 'شديدة', c_extreme: 'قصوى', c_immediate: 'فوري', c_expected: 'متوقع', c_future: 'مستقبلي', c_past: 'منتهٍ', c_observed: 'مرصود', c_likely: 'محتمل', c_possible: 'ممكن', c_unlikely: 'مستبعد',
  lock: 'اليقظة على شاشة القفل', lock_note: 'إشعار هادئ ودائم طالما كانت يقظة برتقالية أو حمراء سارية على المدينة المعروضة.',
  fx: 'رسوم متحركة للطقس', fx_note: 'تتوقف تلقائياً عند ضعف البطارية أو تفعيل تقليل الحركة.',
  tab_sea: 'البحر', sea_bulletin: 'النشرة الساحلية', beaches: 'الشواطئ', water: 'الماء', waves: 'الأمواج', swell: 'الموج العميق', period: 'الدورة', wind: 'الرياح', gust: 'هبات', knots: 'عقدة', current: 'التيار', visibility: 'الرؤية', km_away: 'على بعد {v} كم', layer_waves: 'الأمواج', a_mer: '🌊 بحر هائج', flag_vert: 'السباحة: ظروف جيدة', flag_orange: 'السباحة: الحذر', flag_rouge: 'السباحة: غير منصوح بها', flag_note: 'مؤشر محسوب (الأمواج، الهبات، العواصف): احترم دائماً راية مركز الحراسة.', sea_calme: 'هادئ', sea_belle: 'لطيف', 'sea_peu agitée': 'مضطرب قليلاً', sea_agitée: 'مضطرب', sea_forte: 'هائج', 'sea_très forte': 'هائج جداً', sea_grosse: 'عاتٍ', sea: 'البحر', next72: 'الـ72 ساعة القادمة', days7m: '7 أيام في البحر',
  ask_role: 'مساعدك للطقس', ask_hello: 'مرحباً، أنا إيزم! اسألني عن الطقس هنا: خرجة، طريق، شاطئ، فلاحة…', t_ask: 'إيزم', ask_ph: 'مثلاً: هل يمكنني الصعود إلى تيكجدة السبت؟', ask_btn: 'اسأل', t_summary: '🔔 الملخص اليومي', sum_morning: 'صباحاً على الساعة', sum_none: 'متوقف', sum_eve: 'مساء اليوم السابق (20:00) لليوم الموالي', t_route: '🚗 طقس الطريق', route_from: 'الانطلاق', route_to: 'الوصول', route_go: 'احسب', route_dist: 'المسافة والمدة', route_best: 'أفضل وقت للانطلاق', route_now: 'إذا انطلقت الآن', route_clear: 'الطريق سالكة ✅', t_act: '📅 مخطط الأنشطة', act_laundry: 'نشر الغسيل', act_garden: 'البستنة', act_sport: 'رياضة في الخارج', act_hike: 'جولة جبلية', act_fish: 'الصيد', act_bbq: 'الشواء', act_none: 'لا يوجد وقت مناسب', t_cmp: '⚖️ مقارنة المدن', cmp_go: 'قارن', t_agri: '🫒 الفلاحة', agri_balance: 'الميزان المائي 7 أيام', agri_balance_note: 'أمطار متوقعة {r} مم − تبخر {e} مم', agri_irrigate: 'يُنصح بالسقي', agri_soil: 'التربة (رطوبة · حرارة)', agri_frost: 'الصقيع', agri_nofrost: 'لا صقيع متوقع', agri_spray: 'أوقات المعالجة', t_fire: '🔥 خطر حرائق الغابات', fire_note: 'مؤشر فوسبرغ (حرارة، جفاف، رياح).', t_health: '🫁 الصحة', pol_olive: 'حبوب لقاح الزيتون', pol_grass: 'النجيليات', pol_mugwort: 'الشيح', pol_birch: 'البتولا', pol_none: 'لا معطيات عن حبوب اللقاح هنا.', asthma: 'خطر الربو (الغبار)', heat: 'الحرارة', t_clim: '📈 التاريخ والمناخ', clim_vs_normal: 'مقارنة بالمعدل اليوم', clim_normal: 'معدل اليوم (1991-2020)', clim_record_hi: 'أعلى حرارة في هذا اليوم', clim_record_lo: 'أدنى حرارة في هذا اليوم', clim_month_rain: 'معدل أمطار الشهر', clim_recent: 'الأيام الماضية', clim_note: 'إعادة تحليل ERA5.', lv_low: 'ضعيف', lv_mod: 'متوسط', lv_high: 'مرتفع', lv_vhigh: 'مرتفع جداً', lv_normal: 'عادي', lv_watch: 'يقظة', lv_danger: 'خطر', a_feu: '🔥 خطر الحرائق', share_img: 'مشاركة كصورة',
  privacy: 'إحصائيات مجهولة: معرف عشوائي، الإصدار، اللغة والمنطقة (~10 كم). لا معطيات شخصية.',
  min_ago: 'منذ {v} د',
};

const kab: Dict = {
  add_city: 'Rnu taddart', alerts: 'Ilɣa', hours48: '48 n yisragen i d-iteddun', days7: '7 n wussan', tapday: '· sit ɣef wass i telqay',
  models: 'Acu d-qqaren yimudam', zones: 'Imukan n yilɣa', zones_off: 'Ilɣa ttwasexsin (🔔 ufella i usermed).',
  zones_note: 'Alamma d 5 n yimukan. Adig-ik ur yettwaḍfar ara yal tikkelt : yettwaleqqem kan mi teldiḍ asnas (~1 km).',
  ref_station: 'Iẓayen ɣef temlilin n {s} ({km} km).', ref_none: 'Ulac tasiwelt n tuddsa qerben : iẓayen kifkif.', updated: 'Aleqqem {h}.',
  feels: 'yettwaḥulfu', confidence: 'Laman', conf_haute: 'meqqer', conf_moyenne: 'alemmas', conf_faible: 'drus', models_between: 'imudam gar {a} d {b}',
  rain_total: '{v} mm akk', gust_max: 'aḍu alamma {v} km/h', humidity: 'tasemmaḍt {v}%',
  search_ph: 'Tamdint, taddart (amedya Ath Zikki)', my_pos: '📍 Adig-iw', close: 'Mdel', no_result: 'Ulac igmaḍ', loading: 'Asali…',
  error_load: 'Ur yezmir ara ad d-yali usemmaḍ ({e}).', offline_now: 'Ur yeqqin ara', offline_from: 'Ur yeqqin ara · tagnawt n {d}', data_from: 'Tagnawt n {d} · aleqqem…', offline_nodata: 'Ur yeqqin ara, ulac tagnawt yettwaskelsen i wadeg-a.', add_hint: 'Rnu taddart s ＋',
  tab_weather: 'Tagnawt', tab_map: 'Takarḍa', tab_more: 'Ugar',
  now_rain_at: '🌧️ Ageffur ɣer {t}', now_raining_until: '🌧️ Yekkat ugeffur, ad yeḥbes ɣer {t}', now_raining: '🌧️ Yekkat ugeffur, ugar n 3 n yisragen', now_dry: '☀️ Ulac ageffur deg 3 n yisragen',
  layer_rain: 'Radar n ugeffur', layer_temp: 'Tazɣelt', layer_radar: 'Radar yettwaẓren', layer_reports: 'Imesli', hour_now: 'tura',
  radar_note: 'Radar RainViewer : ur yeččur ara di Lezzayer (2 n yisragen ineggura).',
  report_btn: '📣 Ini-d tagnawt dagi', report_title: 'Amek i tella tagnawt ɣur-k ?', report_sent: 'Tanemmirt, yettwazen !', report_need_gps: 'Rmed adig akken ad d-tiniḍ.',
  reports_near: 'Imesli imaynuten qerben ɣur-k', reports_none: 'Ulac imesli deg 30 km.',
  air_title: 'Aḍu, UV d uɣebbar', aqi: 'Taɣara n uḍu', uv: 'UV', dust: 'Aɣebbar',
  aqi_1: 'yelha', aqi_2: 'ma ulac', aqi_3: 'alemmas', aqi_4: 'diri', aqi_5: 'diri aṭas',
  uv_low: 'drus', uv_mod: 'alemmas · tisekkaḍ', uv_high: 'meqqer · krim n yiṭij', uv_vhigh: 'meqqer aṭas · ur teffeɣ ara 12-16',
  sun_title: 'Iṭij d tẓallit', sunrise: 'Tulya', sunset: 'Aɣelluy', fajr: 'Ṣṣbeḥ', dhuhr: 'Ṭṭhur', asr: 'Lɛasar', maghrib: 'Lmeɣreb', isha: 'Lɛica',
  prayer_note: 'Akud yettwaḥseb (Fajr 18°, Isha 17°) : ẓer lǧameɛ i wakud unṣib.',
  ramadan: '🌙 Remḍan', ftour: 'Imensi n Remḍan', shour: 'Taggara n yimensi n tnaṣfa',
  passes_title: 'Ibriden n yidurar (24 isr.)', pass_ok: '✅ yeldi', pass_snow: '❄️ adfel ({v} cm)', pass_snow_light: '🌨️ cwiṭ n wedfel', pass_ice: '🧊 agris',
  reliability: 'Anwa amudam i yeṣeḥḥen dagi ?', reliability_none: 'Igmaḍ ad d-banen deffir 2 n wussan.', mae: 'tuccḍa {v}°',
  lang: 'Tutlayt', about: 'Isefka : Open-Meteo (ECMWF, DWD, NOAA, Météo-France, UKMO, GEM, JMA), MET Norway, CAMS, RainViewer. by AMN Conseil.',
  vigilance: 'aswir', lvl_jaune: 'awraɣ', lvl_orange: 'aćinawi', lvl_rouge: 'azeggaɣ', from: 'Seg',
  today: 'Ass-a', tomorrow: 'Azekka',
  a_neige: '❄️ Adfel', a_orage: '⛈️ Ajajiḥ', a_pluie: '🌧️ Ageffur aṭas', a_vent: '💨 Aḍu iǧehden', a_canicule: '🔥 Ẓẓɣel', a_gel: '🧊 Agris', a_sable: '🌪️ Aḍu n yijdi',
  r_soleil: '☀️ Iṭij', r_nuages: '☁️ Isigna', r_pluie: '🌧️ Ageffur', r_averse: '🌦️ Ageffur s tikkal', r_orage: '⛈️ Ajajiḥ', r_grele: '🧊 Abruri', r_neige: '❄️ Adfel', r_brouillard: '🌫️ Tagut', r_sable: '🌪️ Ijdi', r_vent: '💨 Aḍu',
  w_clear: 'Igenni yeṣfa', w_few: 'Kra n yisigna', w_partly: 'Isigna s wazgen', w_overcast: 'Isigna', w_fog: 'Tagut', w_drizzle: 'Ageffur afessas', w_rain: 'Ageffur',
  w_heavyrain: 'Ageffur aṭas', w_freezing: 'Ageffur d ugris', w_snow: 'Adfel', w_heavysnow: 'Adfel aṭas', w_showers: 'Ageffur s tikkal', w_storm: 'Ajajiḥ', w_hail: 'Ajajiḥ d ubruri',
  tab_vig: 'Aɣtal', v_note: 'Aɣtal yettwaḥseb sɣur DZ Météo (7 n yimudam, 72 isr.) · aleqqem {h}. I yiwellihen unṣiben, ḍfer ONM.', v_none: 'Ulac aɣtal tura di Lezzayer.', v_none_one: 'Ulac aɣtal.', share: 'Bḍu', copied: 'Yettwanɣel',
  upd_title: 'Aleqqem yella ({v})', upd_btn: 'Sebded', upd_later: 'Ticki', upd_web: 'Lqem amaynut n DZ Météo', upd_reload: 'Ales asali',
  layer_sat: 'Asatellit', past: 'yezri', rain_note: 'Radar n tezrawt : ageffur n yimudam, yal rbeɛ n usrag, seg −2 isr. ɣer +24 isr.', sat_note: 'Ageffur yettwaẓren s usatellit (NASA GPM IMERG), ~5 isr. n leɛḍil.',
  pass_open: 'Yeldi', pass_chains: 'Isenslen', pass_closed: 'Yemdel', pass_reported: 'yettwammel {m} n tesdat aya ({n}×)', pass_ground: 'ɣef wakal', pass_note: 'Addad n webrid i d-mmlen yimseqdacen deg 12 n yisragen ineggura.', 
  ess_note: 'Ttawḍen-k-id kan yilɣa unṣiben ičinawen d izeggaɣen n Météo Algérie i yimukan-ik.', all_alerts: 'Akk ilɣa', all_alerts_note: 'Irennu ilɣa iwraɣen, leḥsab n DZ Météo, asmekti 2 n yisragen uqbel d taggara n walɣu. Yensa s wudem amezwaru.',
  sea_alerts: '🌊 Alɣuten n lebḥer', sea_alerts_note: 'I tegnawt n lebḥer d uɣebbuṛ : ma tiwlafin ugarent 2,5 m. Yensa s wudem amezwaru.',
  w_title: 'Tagnawt di Lezzayer', w_tip: 'Senned ɣef temdint, neɣ fren tin-ik :', w_geo: '📍 Seqdec adeg-iw', w_geo_wait: '📍 Anadi n wadeg-ik…', w_geo_no: 'Ulac adeg : senqed tasiregt neɣ nadi tamdint-ik.', w_search: '🔍 Nadi tamdint', w_alert: '{n} n twilayin deg uswir {l}',
  n_alerts: '{n} n yilɣa',
  all_dz: 'Lezzayer meṛṛa',
  ask_hello0: 'Azul, nekk d Izem, amɛiwen-ik n tegnawt ! Anta tamdint ? Fren ddaw-a neɣ aru isem-is.', ask_ok: 'Ih, ad waliɣ i {p}. Steqsi-yi-d !', ask_which: 'Aṭas n yidgan s yisem-a. Anwa ?', ask_where: 'I wanta tamdint ?', ask_unknown: 'Ur ufiɣ ara adeg-a. Ɛreḍ isem nniḍen, neɣ fren tamdint.',
  n_title: '🔔 Ilɣa-inu', n_on: 'Ad d-awḍen yilɣa', n_level: 'Anwi ilɣa ?', n_ess: 'Igejdanen', n_all: 'Akk', n_types: 'Anti tumanin ?', n_places: 'I wanwi imukan ?', n_noplace: 'Rnu tamdint neɣ adeg-ik akken ad d-awḍen yilɣa.',
  look: 'Udem', th_auto: 'Awurman', th_light: '☀️ Aceɛlal', th_dark: '🌙 Aberkan', txt_size: 'Teɣzi n uḍris', sz_n: 'Amagnu', sz_b: 'Ameqqran',
  layer_week: '📅 7 n wussan',
  slogan: 'Tagnawt n tidet i 7 n wussan di Lezzayer',
  src_backup: 'Aɣbalu n tallelt : MET Norway', src_saved: 'Tagnawt n {d}', src_down: 'Ameẓlu ur yelli ara · tagnawt n {d}', ref_backup: 'Yiwen n umudem kan (MET Norway).',
  o_tab: 'Météo Algérie', o_tab_dz: 'DZ Météo', o_by: 'Alɣu unṣib n Météo Algérie', o_note: 'Ilɣa unṣiben · {h} · aɣbalu :', o_none: 'Ulac alɣu unṣib tura.', o_here: 'Ɣur-k', o_now: 'Tura', o_next: 'Ad d-yas', o_all: 'Akk', o_days: 'wussan',
  o_ends: 'ad yekfu deg {d}', o_starts: 'deg {d}', o_total: 'Tanzagt : {d}', o_desc: 'D acu i yettwaṛǧan', o_instr: 'Iwellihen', o_wilayas: 'Tiwilayin ({n})', o_sent: 'Yeffeɣ-d {h}',
  o_neige: 'Adfel d ugris', o_orage: 'Ajajiḥ', o_pluie: 'Ageffur aṭas', o_vent: 'Aḍu iǧehden', o_canicule: 'Ẓẓɣel', o_gel: 'Asemmiḍ aṭas', o_sable: 'Aḍu n yijdi', o_mer: 'Lebḥer yerfa', o_feu: 'Ugur n tmes', o_brouillard: 'Agu',
  c_sev: 'Tazmert', c_urg: 'Taɣawsa', c_cert: 'Tidet', c_minor: 'Meẓẓi', c_moderate: 'Alemmas', c_severe: 'Yewɛer', c_extreme: 'Yewɛer aṭas', c_immediate: 'Tura', c_expected: 'Yettwaṛǧa', c_future: 'Ɣer zdat', c_past: 'Iɛedda', c_observed: 'Yettwawala', c_likely: 'Yezmer', c_possible: 'Ahat', c_unlikely: 'Drus',
  lock: 'Aswir ɣef ugdil yettwaqfalen', lock_note: 'Alɣu ur nesṛuḥuy ara alamma yella uswir aćinawi neɣ azeggaɣ.',
  fx: 'Tunigin n tegnawt', fx_note: 'Ttḥebbsent weḥd-sent ma yella ṭṭaqa n tbatrit drus.',
  tab_sea: 'Lebḥer', sea_bulletin: 'Tasertit n teftist', beaches: 'Tiftisin', water: 'Aman', waves: 'Lemwaj', swell: 'Lemwaj iqbuṛen', period: 'akud', wind: 'Aḍu', gust: 'tibeḥbaḥ', knots: 'nds', current: 'Asuddu', visibility: 'Tamuɣli', km_away: '{v} km', layer_waves: 'Lemwaj', a_mer: '🌊 Lebḥer yerfa', flag_vert: 'Aɛummu : yelha', flag_orange: 'Aɛummu : ɣur-k', flag_rouge: 'Aɛummu : ulac', flag_note: 'Asmal yettwaḥseb : ḍfer yal tikkelt acenyal n wemḥaḍi.', sea_calme: 'yehda', sea_belle: 'yelha', 'sea_peu agitée': 'yenhezz cwiṭ', sea_agitée: 'yenhezz', sea_forte: 'yerfa', 'sea_très forte': 'yerfa aṭas', sea_grosse: 'yewɛer', sea: 'Lebḥer', next72: '72 n yisragen', days7m: '7 n wussan deg lebḥer',
  ask_role: 'Amɛiwen-ik n tegnawt', ask_hello: 'Azul, nekk d Izem ! Steqsi-yi-d ɣef tegnawt dagi : tufɣa, abrid, lebḥer, tafellaḥt…', t_ask: 'Izem', ask_ph: 'Amedya : zemreɣ ad aliɣ ɣer Tikjda ssebt ?', ask_btn: 'Steqsi', t_summary: '🔔 Agzul n wass', sum_morning: 'Ṣṣbeḥ ɣef', sum_none: 'Yensa', sum_eve: 'Tameddit (20h) i wazekka', t_route: '🚗 Tagnawt n webrid', route_from: 'Seg', route_to: 'Ɣer', route_go: 'Ḥseb', route_dist: 'Ameccaq d wakud', route_best: 'Akud yelhan i tuffɣa', route_now: 'Ma teffɣeḍ tura', route_clear: 'abrid yeldi ✅', t_act: '📅 Asɣiwes n twuri', act_laundry: 'Asebbi n yiceṭṭiḍen', act_garden: 'Tafellaḥt n tebḥirt', act_sport: 'Addal beṛṛa', act_hike: 'Tikli deg yidurar', act_fish: 'Taṣeggart n yiselman', act_bbq: 'Ameccwi', act_none: 'ulac akud yelhan', t_cmp: '⚖️ Serwes timdinin', cmp_go: 'Serwes', t_agri: '🫒 Tafellaḥt', agri_balance: 'Amizan n waman 7 wussan', agri_balance_note: 'Ageffur {r} mm − asifeḍ {e} mm', agri_irrigate: 'issefk asesswi', agri_soil: 'Akal (asemmaḍ · tazɣelt)', agri_frost: 'Agris', agri_nofrost: 'ulac agris', agri_spray: 'Akud n usfaḍ', t_fire: '🔥 Aɣbel n tmes', fire_note: 'Amatar Fosberg (tazɣelt, aḍu, aqquṛ).', t_health: '🫁 Tadawsa', pol_olive: 'Ajeǧǧig n uzemmur', pol_grass: 'Tuga', pol_mugwort: 'Ifsi', pol_birch: 'Bouleau', pol_none: 'Ulac isefka n ujeǧǧig.', asthma: 'Aɣbel i usemmeḍ (aɣebbar)', heat: 'Tazɣelt', t_clim: '📈 Amezruy d tegnawt', clim_vs_normal: 'ɣef wayen yellan d tannumi', clim_normal: 'Tannumi n wass (1991-2020)', clim_record_hi: 'Tazɣelt tameqqrant ass-agi', clim_record_lo: 'Asemmiḍ ameqqran ass-agi', clim_month_rain: 'Ageffur n wayyur', clim_recent: 'Ussan yezrin', clim_note: 'ERA5.', lv_low: 'drus', lv_mod: 'alemmas', lv_high: 'meqqer', lv_vhigh: 'meqqer aṭas', lv_normal: 'amagnu', lv_watch: 'aɣtal', lv_danger: 'aɣbel', a_feu: '🔥 Aɣbel n tmes', share_img: 'Bḍu am tugna',
  privacy: 'Tidaddanin war isem : asulay agacuran, lqem, tutlayt d temnaḍt (~10 km).',
  min_ago: '{v} n tesdidin aya',
};

const DICTS: Record<Lang, Dict> = { fr, ar, kab };
let lang: Lang = 'fr';

export function setLang(l: Lang) {
  lang = DICTS[l] ? l : 'fr';
  document.documentElement.lang = lang === 'kab' ? 'kab' : lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n as keyof Dict)));
  document.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh as keyof Dict)));
}
export const getLang = () => lang;

export function t(k: keyof Dict, vars: Record<string, string | number> = {}): string {
  let s = (DICTS[lang] as Dict)[k] ?? fr[k] ?? String(k);
  for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, String(b));
  return s;
}

const KAB_DAYS = ['Lḥed', 'Letnayen', 'Ttlata', 'Larbeɛa', 'Lexmis', 'Lǧemɛa', 'Ssebt'];
export function dayLabel(iso: string, i: number) {
  if (i === 0) return t('today');
  if (i === 1) return t('tomorrow');
  const d = new Date(iso + 'T12:00');
  if (lang === 'kab') return `${KAB_DAYS[d.getDay()]} ${d.getDate()}`;
  return d.toLocaleDateString(lang === 'ar' ? 'ar-DZ' : 'fr-FR', { weekday: 'long', day: 'numeric' });
}

/** Code météo WMO → clé de libellé. */
export function wmoKey(c: number): keyof Dict {
  if (c === 0) return 'w_clear'; if (c === 1) return 'w_few'; if (c === 2) return 'w_partly'; if (c === 3) return 'w_overcast';
  if (c === 45 || c === 48) return 'w_fog'; if (c >= 51 && c <= 55) return 'w_drizzle'; if (c === 56 || c === 57 || c === 66 || c === 67) return 'w_freezing';
  if (c === 61 || c === 63) return 'w_rain'; if (c === 65) return 'w_heavyrain'; if (c === 71 || c === 73 || c === 77 || c === 85) return 'w_snow';
  if (c === 75 || c === 86) return 'w_heavysnow'; if (c >= 80 && c <= 82) return 'w_showers'; if (c === 96 || c === 99) return 'w_hail'; if (c >= 95) return 'w_storm';
  return 'w_partly';
}
