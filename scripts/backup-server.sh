#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "Docker Engine and the Docker Compose plugin are required." >&2
  exit 1
fi

if ! docker compose ps --status running --services | grep -qx hearth; then
  echo "The Hearth service must be running before a backup can be taken." >&2
  exit 1
fi

BACKUP_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="$BACKUP_DIR/hearth-$TIMESTAMP.tar.gz"
TEMP_DB="/var/lib/hearth/.hearth-backup.db"

cleanup() {
  docker compose exec -T hearth rm -f "$TEMP_DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Use SQLite's online backup API; do not copy the live database file directly.
docker compose exec -T hearth node -e '
  const Database = require("better-sqlite3");
  const fs = require("node:fs");
  const destination = process.argv[1];
  fs.rmSync(destination, { force: true });
  const db = new Database(process.env.DB_PATH);
  (async () => {
    try {
      await db.backup(destination);
    } finally {
      db.close();
    }
  })().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
' "$TEMP_DB"

docker compose exec -T hearth tar -czf - -C /var/lib/hearth .hearth-backup.db uploads avatars > "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"
find "$BACKUP_DIR" -type f -name 'hearth-*.tar.gz' -mtime +14 -delete

echo "Created backup: $BACKUP_FILE"
echo "Copy this archive and .env to a separate, access-controlled storage location."
