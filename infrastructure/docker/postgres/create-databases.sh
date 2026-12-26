#!/usr/bin/env bash
# Creates the databases and users of every service. Safe to run again: it only adds what is missing.
#
# Each service gets two users:
#   owner: used only by migrations. Owns the tables.
#   app:   used by the running service. Can read and write rows, but cannot change tables.
# Two users are needed because Row-Level Security does not apply to a table's owner.
set -euo pipefail

# On another computer, the setup creates a new password. "vie_local" is only for development.
password="${VIE_DATABASE_PASSWORD:-vie_local}"

run() {
  psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --set password="$password" "$@"
}

for service in core image ai; do
  run --dbname postgres --set service="vie_$service" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', name, :'password')
FROM unnest(ARRAY[:'service' || '_owner', :'service' || '_app']) AS name
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name) \gexec

-- Prisma uses the shadow database to check migrations. It never holds real data.
SELECT format('CREATE DATABASE %I OWNER %I', name, :'service' || '_owner')
FROM unnest(ARRAY[:'service', :'service' || '_test', :'service' || '_shadow']) AS name
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = name) \gexec

-- By default every user can connect to every database.
SELECT format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', name)
FROM unnest(ARRAY[:'service', :'service' || '_test', :'service' || '_shadow']) AS name \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', name, :'service' || '_app')
FROM unnest(ARRAY[:'service', :'service' || '_test']) AS name \gexec
SQL

  for database in "vie_$service" "vie_${service}_test"; do
    run --dbname "$database" --set owner="vie_${service}_owner" --set app="vie_${service}_app" <<'SQL'
ALTER SCHEMA public OWNER TO :"owner";
GRANT USAGE ON SCHEMA public TO :"app";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO :"app";
SQL
  done
  run --dbname "vie_${service}_shadow" --command "ALTER SCHEMA public OWNER TO vie_${service}_owner"
done
