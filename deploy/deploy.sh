#!/usr/bin/env bash
# Memasang satu versi (tag = SHA commit) dan kembali ke versi lama bila tidak sehat.
#
# Exit: 0 sukses, 2 argumen tidak valid, 3 gagal tetapi versi lama tetap melayani,
#       4 gagal dan tidak ada versi sehat.
set -euo pipefail

# Argumen berasal dari SSH, jadi divalidasi sebelum dipakai untuk apa pun.
if [[ $# -ne 1 || ! $1 =~ ^[0-9a-f]{40}$ ]]; then
  echo "usage: deploy.sh <40-character commit sha>" >&2
  exit 2
fi
readonly NEW_TAG=$1

: "${APP_DIR:?APP_DIR is required}"
: "${IMAGE_PREFIX:?IMAGE_PREFIX is required}"
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:3180/health/ready}
HEALTH_ATTEMPTS=${HEALTH_ATTEMPTS:-30}
HEALTH_DELAY=${HEALTH_DELAY:-2}
export IMAGE_PREFIX
readonly LOG_FILE=$APP_DIR/deploy.log

# Sesi SSH bisa putus di tengah deploy. Rollback harus tetap selesai, jadi sinyal putus diabaikan
# dan tidak ada keluaran yang boleh menggagalkan skrip.
trap '' PIPE HUP

say() {
  echo "$(date -u +%FT%TZ) $*" >>"$LOG_FILE"
  echo "$*" 2>/dev/null >&2 || true
}

# Hanya satu deploy pada satu waktu.
if command -v flock >/dev/null; then
  exec 9>"$APP_DIR/deploy.lock"
  flock 9
fi

compose() { # tag, argumen compose...
  local tag=$1
  shift
  TAG=$tag docker compose -f "$APP_DIR/compose.prod.yml" "$@" >>"$LOG_FILE" 2>&1
}

# Sehat berarti status ok DAN versinya cocok, supaya container lama tidak dikira versi baru.
healthy() { # tag
  local body attempt
  for ((attempt = 1; attempt <= HEALTH_ATTEMPTS; attempt++)); do
    if body=$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null) &&
      [[ $body == *'"status":"ok"'* && $body == *"\"version\":\"$1\""* ]]; then
      return 0
    fi
    sleep "$HEALTH_DELAY"
  done
  return 1
}

remove_old_images() { # tag yang disimpan...
  local image keep=" $* "
  while read -r image; do
    [[ -z $image || $keep == *" ${image##*:} "* ]] && continue
    docker rmi "$image" >/dev/null 2>&1 || true
  done < <(docker images --filter "reference=${IMAGE_PREFIX}-*" --format '{{.Repository}}:{{.Tag}}')
}

previous_tag=""
if [[ -f $APP_DIR/current-tag ]]; then
  previous_tag=$(<"$APP_DIR/current-tag")
fi

fail_without_previous() {
  say "deploy failed and there is no healthy previous version"
  exit 4
}

if ! compose "$NEW_TAG" pull; then
  say "could not pull images for $NEW_TAG; running version left untouched"
  [[ -n $previous_tag ]] && exit 3
  fail_without_previous
fi

if compose "$NEW_TAG" up -d --remove-orphans && healthy "$NEW_TAG"; then
  echo "$NEW_TAG" >"$APP_DIR/current-tag"
  remove_old_images "$NEW_TAG" "$previous_tag"
  say "deployed $NEW_TAG"
  exit 0
fi

[[ -n $previous_tag ]] || fail_without_previous

say "version $NEW_TAG is unhealthy; rolling back to $previous_tag"
if compose "$previous_tag" up -d --remove-orphans && healthy "$previous_tag"; then
  say "rolled back to $previous_tag"
  exit 3
fi
fail_without_previous
