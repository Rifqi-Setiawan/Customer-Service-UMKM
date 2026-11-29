#!/usr/bin/env bash
# Tes deploy.sh dengan `docker` dan `curl` palsu. Tidak menyentuh Docker sungguhan.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf -- "${WORK:?}"' EXIT

OLD=$(printf 'a%.0s' {1..40})
NEW=$(printf 'b%.0s' {1..40})
OLDER=$(printf 'c%.0s' {1..40})
PASS=0
FAIL=0

mkdir -p "$WORK/bin"
cat >"$WORK/bin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "TAG=${TAG:-} $*" >>"$FAKE/calls"
[[ ${HANGUP:-} == 1 && "$*" == *" up "* && ! -e $FAKE/hup ]] && { : >"$FAKE/hup"; kill -HUP "$PPID"; }
case "$*" in
  *" pull"*) [[ ${FAIL_PULL:-} == 1 ]] && exit 1 ;;
  *" up "*) echo "$TAG" >"$FAKE/running" ;;
  images*) printf '%s\n' ${FAKE_IMAGES:-} ;;
esac
exit 0
FAKE
cat >"$WORK/bin/curl" <<'FAKE'
#!/usr/bin/env bash
running=$(cat "$FAKE/running" 2>/dev/null)
[[ " ${BROKEN:-} " == *" $running "* ]] && exit 22
printf '{"status":"ok","service":"gateway","version":"%s","checks":{}}' "${STALE_VERSION:-$running}"
FAKE
chmod +x "$WORK/bin/docker" "$WORK/bin/curl"

setup() { # [tag aktif]
  export FAKE="$WORK/case" APP_DIR="$WORK/case/app"
  rm -rf -- "${WORK:?}/case"
  mkdir -p "$APP_DIR"
  : >"$FAKE/calls"
  unset FAIL_PULL BROKEN STALE_VERSION FAKE_IMAGES HANGUP
  if [[ -n ${1:-} ]]; then
    echo "$1" >"$APP_DIR/current-tag"
    echo "$1" >"$FAKE/running"
  fi
}

deploy() {
  env PATH="$WORK/bin:$PATH" IMAGE_PREFIX=reg.test/app HEALTH_ATTEMPTS=2 HEALTH_DELAY=0 \
    bash "$HERE/deploy.sh" "$@" >"$FAKE/out" 2>&1
  echo $?
}

check() { # nama, perintah...
  local name=$1
  shift
  if "$@"; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
    echo "FAIL: $name"
    sed 's/^/  | /' "$FAKE/out" "$FAKE/calls" 2>/dev/null
  fi
}

eq() { [[ $1 == "$2" ]]; }
current() { cat "$APP_DIR/current-tag" 2>/dev/null; }
called() { grep -qF -- "$1" "$FAKE/calls"; }
not_called() { ! called "$1"; }

for bad in "" latest abc "'; rm -rf /'" "${NEW};id" "${NEW^^}"; do
  setup "$OLD"
  check "tag tidak valid ditolak: '$bad'" eq "$(deploy "$bad")" 2
  check "docker tidak dipanggil untuk: '$bad'" eq "$(cat "$FAKE/calls")" ""
done

setup "$OLD"
check "dua argumen ditolak" eq "$(deploy "$NEW" extra)" 2

setup "$OLD"
check "deploy sehat exit 0" eq "$(deploy "$NEW")" 0
check "current-tag diperbarui" eq "$(current)" "$NEW"
check "image ditarik sebelum dinaikkan" called "TAG=$NEW compose"

setup "$OLD"
export STALE_VERSION=$OLD
check "versi lama yang masih menjawab dianggap gagal" eq "$(deploy "$NEW")" 3
check "current-tag tetap" eq "$(current)" "$OLD"

setup "$OLD"
export BROKEN=$NEW
check "rollback berhasil exit 3" eq "$(deploy "$NEW")" 3
check "tag lama dinaikkan lagi" eq "$(cat "$FAKE/running")" "$OLD"
check "current-tag tetap setelah rollback" eq "$(current)" "$OLD"

setup "$OLD"
export BROKEN="$NEW $OLD"
check "rollback yang juga gagal exit 4" eq "$(deploy "$NEW")" 4

setup
export BROKEN=$NEW
check "deploy pertama gagal exit 4" eq "$(deploy "$NEW")" 4
check "current-tag tidak dibuat" eq "$(current)" ""

setup "$OLD"
export FAIL_PULL=1
check "pull gagal exit 3" eq "$(deploy "$NEW")" 3
check "pull gagal tidak menyentuh versi berjalan" not_called " up "

setup
export FAIL_PULL=1
check "pull gagal pada deploy pertama exit 4" eq "$(deploy "$NEW")" 4

setup "$OLD"
export FAKE_IMAGES="reg.test/app-gateway:$OLDER reg.test/app-gateway:$OLD reg.test/app-gateway:$NEW"
deploy "$NEW" >/dev/null
check "image lama proyek dihapus" called "rmi reg.test/app-gateway:$OLDER"
check "image aktif disimpan" not_called "rmi reg.test/app-gateway:$NEW"
check "image sebelumnya disimpan" not_called "rmi reg.test/app-gateway:$OLD"
check "pencarian image dibatasi ke proyek ini" called "reference=reg.test/app-*"
check "tidak pernah prune" not_called "prune"

# Sesi SSH putus: pipa keluaran tertutup, tetapi rollback harus tetap selesai.
setup "$OLD"
export BROKEN=$NEW
exec 7> >(:)
wait $!
env PATH="$WORK/bin:$PATH" IMAGE_PREFIX=reg.test/app HEALTH_ATTEMPTS=2 HEALTH_DELAY=0 \
  bash "$HERE/deploy.sh" "$NEW" >&7 2>&7
code=$?
exec 7>&-
check "pipa tertutup: rollback tetap jalan" eq "$(cat "$FAKE/running")" "$OLD"
check "pipa tertutup: tetap exit 3" eq "$code" 3

setup "$OLD"
export BROKEN=$NEW HANGUP=1
check "SIGHUP di tengah deploy: tetap exit 3" eq "$(deploy "$NEW")" 3
check "SIGHUP di tengah deploy: versi lama dipulihkan" eq "$(cat "$FAKE/running")" "$OLD"
check "jejak deploy tersimpan di log" grep -q "rolled back to $OLD" "$APP_DIR/deploy.log"

if command -v flock >/dev/null; then
  setup "$OLD"
  exec 8>"$APP_DIR/deploy.lock"
  flock 8
  (deploy "$NEW" >"$FAKE/code") 8>&- &
  sleep 0.5
  check "deploy kedua menunggu kunci" eq "$(cat "$FAKE/calls")" ""
  flock -u 8
  wait
  check "lalu berjalan setelah kunci dilepas" eq "$(cat "$FAKE/code")" 0
  exec 8>&-
fi

echo "lulus=$PASS gagal=$FAIL"
[[ $FAIL -eq 0 ]]
