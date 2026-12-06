#!/bin/sh
set -eu

DATA_PATH="${DATA_DIR:-/app/data}"
mkdir -p "${DATA_PATH}/uploads"

# Ensure bind-mounted /app/data is writable by non-root user `node` (UID 1000)
# without slow recursive chown on subsequent restarts when uploads grows large.
if [ "$(id -u)" = "0" ]; then
  NODE_UID="$(id -u node)"
  if [ "$(stat -c '%u' "${DATA_PATH}")" != "${NODE_UID}" ]; then
    chown -R node:node "${DATA_PATH}"
  else
    chown node:node "${DATA_PATH}" "${DATA_PATH}/uploads" 2>/dev/null || true
    find "${DATA_PATH}" -maxdepth 1 ! -user node -exec chown node:node {} + 2>/dev/null || true
  fi
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
