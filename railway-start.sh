#!/bin/sh
set -eu
data_path="${RAILWAY_VOLUME_MOUNT_PATH:-/app/data}"
mkdir -p "$data_path"
chown node:node "$data_path"
exec gosu node node /app/railway.mjs
