#!/usr/bin/env bash
# Creates the databases that are missing and brings all tables up to date. Safe to run again.
set -euo pipefail

set -a
. /admin/setup.env
PGPASSWORD="$(cat /admin/postgres-password)"
set +a

/setup/create-databases.sh
for service in core image ai; do
  (cd "/app/services/$service" && node_modules/.bin/prisma migrate deploy)
done
