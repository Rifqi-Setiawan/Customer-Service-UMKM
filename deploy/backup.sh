#!/usr/bin/env bash
# Backup harian semua database toko-kue: satu berkas pg_dump (format custom) per database.
# Env: BACKUP_DIR (wajib), COMPOSE_PROJECT (default toko-kue), KEEP_DAYS (default 7).
set -euo pipefail
: "${BACKUP_DIR:?BACKUP_DIR is required}"
PROJECT=${COMPOSE_PROJECT:-toko-kue}
KEEP_DAYS=${KEEP_DAYS:-7}
DATABASES=(catalog orders chat ai gateway)

container=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" \
  --filter "label=com.docker.compose.service=postgres")
[[ -n $container ]] || { echo "postgres container for $PROJECT not running" >&2; exit 1; }

stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="$BACKUP_DIR/$stamp"
partial="$target.partial"
mkdir -p "$partial"
chmod 700 "$BACKUP_DIR" "$partial"
for db in "${DATABASES[@]}"; do
  docker exec "$container" pg_dump -U postgres -Fc "$db" >"$partial/$db.dump"
done
# Folder baru diberi nama final setelah semua dump selesai, jadi backup setengah jadi tidak dipakai.
mv "$partial" "$target"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '*Z' -mtime +"$KEEP_DAYS" -exec rm -r -- {} +
echo "backup $target ($(du -sh "$target" | cut -f1))"
