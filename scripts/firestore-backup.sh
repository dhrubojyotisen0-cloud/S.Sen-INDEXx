#!/usr/bin/env bash
set -euo pipefail

# Automated Firestore export script for Apna360
# Required env vars:
#   BACKUP_BUCKET  e.g. gs://apna360-firestore-backups
# Optional env vars:
#   PROJECT_ID     defaults to precise-conduit-68spf
#   DATABASE_ID    defaults to ai-studio-vehicleaccounts-583ae06c-fb82-46cb-bcc8-724404ff68e2

PROJECT_ID="${PROJECT_ID:-precise-conduit-68spf}"
DATABASE_ID="${DATABASE_ID:-ai-studio-vehicleaccounts-583ae06c-fb82-46cb-bcc8-724404ff68e2}"
BACKUP_BUCKET="${BACKUP_BUCKET:-}"

if [[ -z "${BACKUP_BUCKET}" ]]; then
  echo "Error: Set BACKUP_BUCKET (e.g. gs://apna360-firestore-backups)" >&2
  exit 1
fi

STAMP="$(date -u +'%Y-%m-%dT%H-%M-%SZ')"
DEST="${BACKUP_BUCKET%/}/apna360/${STAMP}"

echo "Exporting Firestore database '${DATABASE_ID}' in project '${PROJECT_ID}' to ${DEST}..."
gcloud firestore export "${DEST}" \
  --project="${PROJECT_ID}" \
  --database="${DATABASE_ID}" \
  --async

echo "Export triggered successfully: ${DEST}"
