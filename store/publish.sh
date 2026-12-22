#!/bin/bash
# Envoie un AAB en production sur Google Play. Usage : publish.sh fichier.aab "nom de version" (jeton dans $TOKEN)
set -euo pipefail
PKG=fr.amnconseil.dzmeteo; A=https://androidpublisher.googleapis.com
api() { curl -sS --fail-with-body -H "Authorization: Bearer $TOKEN" "$@"; }
[ "$(wc -m < store/notes-fr.txt)" -le 500 ] || { echo "Notes de version : 500 caractères maximum"; exit 1; }
ID=$(api -X POST -H 'Content-Length: 0' "$A/androidpublisher/v3/applications/$PKG/edits" | jq -r .id)
CODE=$(api -X POST -H 'Content-Type: application/octet-stream' --data-binary @"$1" "$A/upload/androidpublisher/v3/applications/$PKG/edits/$ID/bundles?uploadType=media" | jq -r .versionCode)
jq -n --arg n "$CODE ($2)" --arg c "$CODE" --rawfile t store/notes-fr.txt \
  '{track:"production",releases:[{name:$n,versionCodes:[$c],status:"completed",releaseNotes:[{language:"fr-FR",text:$t}]}]}' > /tmp/track.json
api -X PUT -H 'Content-Type: application/json' -d @/tmp/track.json "$A/androidpublisher/v3/applications/$PKG/edits/$ID/tracks/production" > /dev/null
api -X POST -H 'Content-Length: 0' "$A/androidpublisher/v3/applications/$PKG/edits/$ID:commit" > /dev/null
echo "Version $CODE ($2) envoyée à Google Play"
