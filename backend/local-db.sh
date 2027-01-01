#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$(pg_config --bindir):$PATH"
umask 077
dir="$PWD/.local"
mkdir -p "$dir"
# Serialize simultaneous launches from the admin and backend.
exec 9>"$dir/startup.lock"
flock -w 120 9
if [ ! -f "$dir/data/PG_VERSION" ]; then
  initdb -D "$dir/data" --auth-local=peer --auth-host=reject >/dev/null
fi

export PGHOST="$dir" PGPORT=5432 PGCONNECT_TIMEOUT=5
ready() { pg_isready -q -t 2 -d postgres; }

# A PID file or socket can survive a reboot. Let PostgreSQL check its own locks.
status=0
ready || status=$?
if [ "$status" = 2 ]; then
  # Linux can reuse a previous boot's PostgreSQL PID for an unrelated process.
  # Only archive locks for this cluster that provably predate the current boot.
  if [ -r /proc/stat ]; then
    boot=$(awk '$1=="btime" {print $2}' /proc/stat)
    for lock in "$dir/data/postmaster.pid" "$dir/.s.PGSQL.5432.lock"; do
      [ -f "$lock" ] && [ ! -L "$lock" ] || continue
      mapfile -t fields < "$lock"
      pid=${fields[0]:-}
      started=${fields[2]:-}
      if [[ "$boot" =~ ^[0-9]+$ && "$pid" =~ ^[1-9][0-9]*$ && "$started" =~ ^[0-9]+$ &&
            "${fields[1]:-}" == "$dir/data" && "${fields[3]:-}" == 5432 &&
            "${fields[4]:-}" == "$dir" && "$started" -lt "$boot" &&
            "$(stat -c %Y "$lock")" -lt "$boot" ]]; then
        if [ -d "/proc/$pid" ]; then
          command_name=$(cat "/proc/$pid/comm") || continue
          case "$command_name" in postgres*|postmaster*) continue ;; esac
        fi
        mv -n -- "$lock" "$dir/$(basename "$lock").before-$boot"
      fi
    done
  fi
  # Do not pass the startup lock to the long-lived server.
  if ! pg_ctl -D "$dir/data" -l "$dir/postgres.log" -w -t 90 \
      -o "-k '$dir' -p 5432 -c listen_addresses=''" start 9>&-; then
    echo "Échec du démarrage PostgreSQL. Consultez $dir/postgres.log" >&2
    exit 1
  fi
fi

for ((attempt=0; attempt<60; attempt++)); do
  ready && break
  sleep 1
done
if ! ready; then
  echo "PostgreSQL indisponible sur $dir. Consultez $dir/postgres.log" >&2
  exit 1
fi

exists=$(psql -X -v ON_ERROR_STOP=1 -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='proconnect'")
if [ -z "$exists" ]; then
  createdb proconnect
fi
psql -X -v ON_ERROR_STOP=1 -d proconnect -Atc 'SELECT 1' >/dev/null
