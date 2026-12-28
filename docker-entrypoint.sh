#!/bin/sh
set -e

# Migrasi dicoba ulang dengan backoff. Tanpa ini, DB yang belum siap atau
# sedang mati membuat kontainer crash-loop dan membanjiri Swarm dengan restart.
if [ "${RUN_MIGRATIONS:-1}" != "0" ]; then
  attempt=1
  max_attempts="${MIGRATION_MAX_ATTEMPTS:-8}"
  delay=2
  until npm run db:migrate; do
    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "Migrasi gagal setelah $attempt percobaan; keluar." >&2
      exit 1
    fi
    echo "Migrasi gagal (percobaan $attempt/$max_attempts); coba lagi dalam ${delay}s..." >&2
    sleep "$delay"
    attempt=$((attempt + 1))
    delay=$((delay * 2))
    [ "$delay" -gt 30 ] && delay=30
  done
fi

echo "Starting app..."
exec node_modules/.bin/next start
