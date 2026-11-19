#!/usr/bin/env bash
# ==============================================================================
# PinPilot AI — Automated PostgreSQL Database Backup Script
# ==============================================================================
# Usage: ./scripts/backup-db.sh
# Cron example (Daily at 02:00 AM UTC):
# 0 2 * * * /app/scripts/backup-db.sh >> /var/log/pinpilot-backup.log 2>&1
# ==============================================================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/pinpilot_db_${TIMESTAMP}.sql.gz"
CHECKSUM_FILE="${BACKUP_FILE}.sha256"

mkdir -p "${BACKUP_DIR}"

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Starting automated database backup..."

if [ -z "${DATABASE_URL:-}" ]; then
  echo "Error: DATABASE_URL environment variable is not set." >&2
  exit 1
fi

# Execute pg_dump with gzip compression
pg_dump "${DATABASE_URL}" --clean --if-exists --no-owner --no-privileges | gzip -9 > "${BACKUP_FILE}"

# Compute SHA-256 Checksum for tamper/corruption verification
sha256sum "${BACKUP_FILE}" | awk '{print $1}' > "${CHECKSUM_FILE}"

FILESIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Backup completed: ${BACKUP_FILE} (${FILESIZE})"
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] SHA-256 Checksum: $(cat "${CHECKSUM_FILE}")"

# Purge backups older than retention period
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Purging backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -name "pinpilot_db_*.sql.gz*" -mtime +"${RETENTION_DAYS}" -delete

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Backup routine finished successfully."
