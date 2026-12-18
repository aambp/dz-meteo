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
