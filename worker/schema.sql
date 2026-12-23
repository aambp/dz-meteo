-- DZ Météo — schéma D1
CREATE TABLE IF NOT EXISTS station (
  icao TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lat  REAL NOT NULL,
  lon  REAL NOT NULL
);

-- Prévision ~24 h à l'avance, par modèle, pour la vérification
CREATE TABLE IF NOT EXISTS forecast_log (
  icao     TEXT NOT NULL,
  model    TEXT NOT NULL,
  valid_ts INTEGER NOT NULL,   -- heure UTC (s)
  temp     REAL,
  precip   REAL,
  lead_h   INTEGER NOT NULL,
  PRIMARY KEY (icao, model, valid_ts)
);

-- Observations METAR arrondies à l'heure
CREATE TABLE IF NOT EXISTS obs (
  icao TEXT NOT NULL,
  ts   INTEGER NOT NULL,
  temp REAL,
  PRIMARY KEY (icao, ts)
);

-- Erreur moyenne absolue par station et modèle (14 derniers jours)
CREATE TABLE IF NOT EXISTS score (
  icao    TEXT NOT NULL,
  model   TEXT NOT NULL,
  mae     REAL NOT NULL,
  n       INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY (icao, model)
);

INSERT OR IGNORE INTO station (icao, name, lat, lon) VALUES
  ('DAAE', 'Béjaïa – Soummam',     36.712, 5.070),
  ('DAAG', 'Alger – Houari Boumediene', 36.691, 3.215),
  ('DAAS', 'Sétif – Ain Arnat',    36.178, 5.324),
  ('DAAV', 'Jijel – Ferhat Abbas', 36.795, 5.874);

-- Couverture nationale : coordonnées complétées automatiquement depuis les METAR
INSERT OR IGNORE INTO station (icao, name, lat, lon) VALUES
('DABC','Constantine',0,0),('DABB','Annaba',0,0),('DABS','Tébessa',0,0),('DABT','Batna',0,0),('DAAZ','Relizane',0,0),
('DAOO','Oran',0,0),('DAON','Tlemcen',0,0),('DAOI','Chlef',0,0),('DAOV','Mascara',0,0),('DAOL','Oran Tafaraoui',0,0),('DAOY','El Bayadh',0,0),('DAOS','Sidi Bel Abbès',0,0),('DAOB','Tiaret',0,0),
('DAAD','Bou Saâda',0,0),('DAAY','Mecheria',0,0),('DAAQ','Aïn Oussera',0,0),('DAAB','Blida',0,0),
('DAUB','Biskra',0,0),('DAUG','Ghardaïa',0,0),('DAUO','El Oued',0,0),('DAUH','Hassi Messaoud',0,0),('DAUU','Ouargla',0,0),('DAUK','Touggourt',0,0),('DAUL','Laghouat',0,0),
('DAUA','Adrar',0,0),('DAUT','Timimoun',0,0),('DAUI','In Salah',0,0),('DAUZ','In Amenas',0,0),('DAUE','El Goléa',0,0),
('DAOR','Béchar',0,0),('DAOF','Tindouf',0,0),('DAAT','Tamanrasset',0,0),('DAAJ','Djanet',0,0),('DATM','Bordj Badji Mokhtar',0,0),('DAAP','Illizi',0,0);

-- Alertes poussées (modèle Firely)
CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS device (id TEXT PRIMARY KEY, kind TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT, auth TEXT, created INTEGER NOT NULL, last_seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS zone (device_id TEXT NOT NULL, slot TEXT NOT NULL, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, gh5 TEXT NOT NULL, PRIMARY KEY (device_id, slot));
CREATE INDEX IF NOT EXISTS zone_gh5 ON zone (gh5);
CREATE TABLE IF NOT EXISTS sent (device_id TEXT NOT NULL, alert_key TEXT NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (device_id, alert_key));
ALTER TABLE device ADD COLUMN lang TEXT NOT NULL DEFAULT 'fr';
CREATE TABLE IF NOT EXISTS report (id INTEGER PRIMARY KEY AUTOINCREMENT, device TEXT NOT NULL, kind TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, gh4 TEXT NOT NULL, note TEXT, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS report_ts ON report (ts);
CREATE INDEX IF NOT EXISTS report_device ON report (device, ts);
ALTER TABLE device ADD COLUMN summary_hour INTEGER NOT NULL DEFAULT -1;
ALTER TABLE device ADD COLUMN evening INTEGER NOT NULL DEFAULT 0;

-- État des alertes envoyées par appareil (rappels et fins d'alerte)
CREATE TABLE IF NOT EXISTS alert_state (
  device_id TEXT NOT NULL, alert_id TEXT NOT NULL, type TEXT, level TEXT, place TEXT,
  start_at TEXT, end_at TEXT, seen INTEGER, PRIMARY KEY (device_id, alert_id)
);
-- Abonnements aux alertes techniques (tableau de bord admin)
CREATE TABLE IF NOT EXISTS admin_watch (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, email TEXT, created INTEGER);
-- État des cols signalé par les usagers
CREATE TABLE IF NOT EXISTS pass_report (id INTEGER PRIMARY KEY AUTOINCREMENT, pass TEXT NOT NULL, state TEXT NOT NULL, device TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS pass_report_ts ON pass_report (ts);
ALTER TABLE device ADD COLUMN sea INTEGER DEFAULT 0;
-- Alertes officielles Météo Algérie (flux CAP)
CREATE TABLE IF NOT EXISTS onm_alert (id TEXT PRIMARY KEY, sent TEXT, wilaya TEXT, type TEXT, level TEXT, onset TEXT, expires TEXT, data TEXT, poly TEXT, cancelled INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS onm_alert_exp ON onm_alert (expires);
CREATE TABLE IF NOT EXISTS onm_seen (url TEXT PRIMARY KEY, ts INTEGER);
-- 0 = essentiel (vigilances officielles orange et rouges), 1 = toutes les alertes
ALTER TABLE device ADD COLUMN all_alerts INTEGER DEFAULT 0;
ALTER TABLE device ADD COLUMN muted TEXT DEFAULT ''; -- phénomènes refusés, séparés par des virgules
CREATE TABLE IF NOT EXISTS notif_open (day TEXT NOT NULL, type TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, type)); -- ouvertures, sans identifiant d'appareil
