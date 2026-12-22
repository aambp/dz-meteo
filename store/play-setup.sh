#!/bin/bash
# À lancer une seule fois dans Google Cloud Shell, avec le compte propriétaire de la Play Console.
# Autorise GitHub (dépôt aambp/dz-meteo, branche main uniquement) à envoyer des versions sur Google Play, sans clé à stocker.
set -e
P=${1:-dz-meteo-amn}; SA=play-publisher; REPO=aambp/dz-meteo
gcloud projects describe $P >/dev/null 2>&1 || gcloud projects create $P --name="DZ Meteo"
gcloud config set project $P -q
gcloud services enable androidpublisher.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
E=$SA@$P.iam.gserviceaccount.com
gcloud iam service-accounts describe $E >/dev/null 2>&1 || gcloud iam service-accounts create $SA --display-name="Publication DZ Meteo"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || gcloud iam workload-identity-pools create github --location=global --display-name=GitHub
gcloud iam workload-identity-pools providers describe dz-meteo --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
gcloud iam workload-identity-pools providers create-oidc dz-meteo --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
  --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"
N=$(gcloud projects describe $P --format='value(projectNumber)')
for i in 1 2 3 4 5; do
  gcloud iam service-accounts add-iam-policy-binding $E --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/projects/$N/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null && break
  sleep 10
done
echo; echo "=== À copier à Claude (rien de secret) ==="; echo "projet : $P"; echo "numero : $N"; echo "compte : $E"
