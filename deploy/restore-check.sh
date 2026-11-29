#!/usr/bin/env bash
# Latihan restore: backup terbaru dipulihkan ke database sementara lalu dihitung isinya.
# Backup yang belum pernah dicoba dipulihkan belum terbukti bisa dipakai.
set -euo pipefail
: "${BACKUP_DIR:?BACKUP_DIR is required}"
PROJECT=${COMPOSE_PROJECT:-toko-kue}
container=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" \
  --filter "label=com.docker.compose.service=postgres")
latest=$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '*Z' | sort | tail -1)
[[ -n $latest ]] || { echo "no backup found" >&2; exit 1; }

psql() { docker exec "$container" psql -U postgres -v ON_ERROR_STOP=1 -tA "$@"; }
for dump in "$latest"/*.dump; do
  db=$(basename "$dump" .dump)
  scratch="restore_check_$db"
  psql -c "DROP DATABASE IF EXISTS $scratch" >/dev/null
  psql -c "CREATE DATABASE $scratch" >/dev/null
  docker exec -i "$container" pg_restore -U postgres --no-owner --no-acl -d "$scratch" <"$dump"
  tables=$(psql -d "$scratch" -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
  rows=$(psql -d "$scratch" -c "SELECT coalesce(sum(n_live_tup), 0) FROM pg_stat_user_tables")
  live=$(psql -d "$db" -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
  psql -c "DROP DATABASE $scratch" >/dev/null
  [[ $tables == "$live" ]] || { echo "$db: restored $tables tables, expected $live" >&2; exit 1; }
  echo "$db: ok ($tables tables, ~$rows rows)"
done
echo "restore check passed for $(basename "$latest")"
