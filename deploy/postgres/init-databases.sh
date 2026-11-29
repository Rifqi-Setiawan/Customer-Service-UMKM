#!/usr/bin/env bash
set -euo pipefail

create() { # nama, password
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -v name="$1" -v password="$2" <<'SQL'
CREATE ROLE :"name" LOGIN PASSWORD :'password';
CREATE DATABASE :"name" OWNER :"name";
REVOKE CONNECT ON DATABASE :"name" FROM PUBLIC;
SQL
}

create catalog "${CATALOG_DB_PASSWORD:?}"
create orders "${ORDER_DB_PASSWORD:?}"
create chat "${CHAT_DB_PASSWORD:?}"
create ai "${AI_DB_PASSWORD:?}"
create gateway "${GATEWAY_DB_PASSWORD:?}"
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d ai -c 'CREATE EXTENSION IF NOT EXISTS vector'
