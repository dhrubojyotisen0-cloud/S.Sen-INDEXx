# Apna360 — Automated Backup & Recovery Guide

This document describes the automated cloud backup setup and recovery procedure for **Apna360** (`precise-conduit-68spf`).

## 1. In-App Safe Exports (Always Available)
- **JSON Export** (`src/services/backupManager.ts` → `exportBackupAsJson`): Exports all vehicles, monthly targets, income ledgers, maintenance logs, due/hisab entries, and vehicle docs with an **FNV-1a integrity checksum** (`checksum: "fnv1a_..."`).
- **CSV Export** (`exportBackupAsCsv`): Applies spreadsheet formula-injection neutralization (prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).
- **Integrity-Checked Restore**: `parseImportedBackupJson` verifies the checksum (when present) before permitting restore, rejecting corrupted or tampered files while preserving compatibility with legacy `apna-auto-backup-v1` backups.
- **2:00 AM IST Cloud Snapshots**: In-app scheduled snapshots (`fleets/main/backups/{backupId}`) run automatically for approved Admins and keep immutable pre-restore/pre-reset safety snapshots.

## 2. Automated Scheduled Firestore Backups (Production GCP)

### A. Create a Locked Backup Bucket (30-Day Retention)
```bash
PROJECT_ID="precise-conduit-68spf"
BACKUP_BUCKET="gs://apna360-firestore-backups"

gcloud storage buckets create "$BACKUP_BUCKET" \
  --project="$PROJECT_ID" \
  --location="asia-south1" \
  --uniform-bucket-level-access

# Auto-delete backups older than 30 days
cat <<'EOF' > /tmp/lifecycle.json
{
  "rule": [
    {
      "action": { "type": "Delete" },
      "condition": { "age": 30 }
    }
  ]
}
EOF
gcloud storage buckets update "$BACKUP_BUCKET" --lifecycle-file=/tmp/lifecycle.json
```

### B. Enable Point-in-Time Recovery / Managed Scheduled Backups
```bash
DATABASE_ID="ai-studio-vehicleaccounts-583ae06c-fb82-46cb-bcc8-724404ff68e2"

gcloud firestore backups schedules create \
  --project="$PROJECT_ID" \
  --database="$DATABASE_ID" \
  --recurrence=daily \
  --retention=14d
```

### C. Manual On-Demand Export
```bash
BACKUP_BUCKET="gs://apna360-firestore-backups" bash scripts/firestore-backup.sh
```

## 3. Restore & Verification Checklist
1. **Export current state first** (in-app JSON export or `scripts/firestore-backup.sh`) so you always have a rollback point.
2. **Verify backup object exists** in Cloud Storage (`gcloud storage ls gs://apna360-firestore-backups/apna360/`).
3. **Import into a staging database first** whenever possible to validate counts without affecting live users:
   ```bash
   gcloud firestore import gs://apna360-firestore-backups/apna360/<TIMESTAMP> \
     --project=precise-conduit-68spf \
     --database=apna360-restore-test
   ```
4. **Confirm counts** match expected vehicles, maintenance entries, due/hisab ledgers, and monthly income totals.
5. **Re-deploy security rules** (`firestore.rules`, `database.rules.json`, `storage.rules`) and test unauthorized access.
