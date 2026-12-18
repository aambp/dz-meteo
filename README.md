# DZ Météo

Météo multi-modèles pour l'Algérie (Akbou, Beni Zikki, Béjaïa, Tizi Ouzou…), by AMN Conseil.

- **worker/** : API Cloudflare Worker + D1. Récupère 7 modèles via Open-Meteo (ECMWF, ICON, GFS, ARPEGE, UKMO, GEM, JMA), les fusionne, et pondère chaque modèle selon son erreur réelle mesurée chaque heure contre les METAR (Béjaïa DAAE, Alger DAAG, Sétif DAAS, Jijel DAAV). Sert aussi le site web.
- **app/** : site web / PWA (Vite + TS), emballé en appli Android par Capacitor, avec un widget écran d'accueil natif.

## Algorithme
1. Toutes les heures, on stocke la prévision à ~24 h de chaque modèle pour chaque station, et l'observation METAR.
2. Erreur moyenne absolue (MAE) sur 14 jours par modèle et par station → poids `1/(MAE+0,5)²`.
3. Pour un lieu, on utilise les poids de la station la plus proche (≤ 80 km), sinon poids égaux.
4. Température, vent, humidité : moyenne pondérée. Pluie : probabilité = part pondérée des modèles > 0,2 mm. Ciel : vote pondéré.
5. Correction d'altitude (MNT 90 m) appliquée par Open-Meteo. Confiance = écart entre modèles.

## Mise en route
```bash
# Backend
cd worker && npm i
npx wrangler d1 create dz-meteo          # copier l'id dans wrangler.toml
npm run db:init
cd ../app && npm i && npm run build && cd ../worker && npx wrangler deploy

# Appli Android
cd app && npm run android                # ouvre Android Studio
```
GitHub Actions construit l'APK de debug à chaque push (artefact `dz-meteo-debug-apk`).
Pour le déploiement auto du Worker : variable `DEPLOY_WORKER=true` + secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

API : `/api/forecast?lat=&lon=`, `/api/widget?lat=&lon=`, `/api/search?q=`, `/api/scores`.
