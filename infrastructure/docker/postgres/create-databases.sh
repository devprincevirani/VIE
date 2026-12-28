#!/usr/bin/env bash
# Creates the databases and users of every service. Safe to run again.
#
# Each service gets two users:
#   owner: used only by migrations. Owns the tables.
#   app:   used by the running service. Can read and write rows, but cannot change tables.
# Two users are needed because Row-Level Security does not apply to a table's owner.
#
# It also works for an administrator that may only create databases and users, as at a hosting company.
# With VIE_ONLY_LIVE_DATABASES=1, it leaves out the databases for tests and development.
set -euo pipefail

endings=("" _test _shadow)
if [ "${VIE_ONLY_LIVE_DATABASES:-}" = 1 ]; then endings=(""); fi

run() {
  psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" "$@"
}

for service in core image ai; do
  # In Docker, the setup creates these passwords. "vie_local" is only for development.
  owner_password="VIE_${service^^}_OWNER_PASSWORD"
  app_password="VIE_${service^^}_APP_PASSWORD"
  names="$(printf ",vie_$service%s" "${endings[@]}")"
  run --dbname "${PGDATABASE:-postgres}" --set service="vie_$service" --set databases="{${names:1}}" \
    --set owner_password="${!owner_password:-vie_local}" \
    --set app_password="${!app_password:-vie_local}" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', name)
FROM unnest(ARRAY[:'service' || '_owner', :'service' || '_app']) AS name
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name) \gexec
-- Also for users that already exist, so they always have the password that the services use.
SELECT format('ALTER ROLE %I PASSWORD %L', name, password)
FROM (VALUES (:'service' || '_owner', :'owner_password'), (:'service' || '_app', :'app_password'))
  AS users (name, password) \gexec

-- Only an owner can give a database to that owner. A full administrator already can.
SELECT format('GRANT %I TO CURRENT_USER WITH INHERIT TRUE, SET TRUE', :'service' || '_owner')
FROM pg_roles WHERE rolname = CURRENT_USER AND NOT rolsuper \gexec

-- Prisma uses the shadow database to check migrations. It never holds real data.
SELECT format('CREATE DATABASE %I OWNER %I', name, :'service' || '_owner')
FROM unnest(:'databases'::text[]) AS name
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = name) \gexec

-- By default every user can connect to every database.
SELECT format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', name)
FROM unnest(:'databases'::text[]) AS name \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', name, :'service' || '_app')
FROM unnest(:'databases'::text[]) AS name WHERE name NOT LIKE '%\_shadow' \gexec
SQL

  for ending in "${endings[@]}"; do
    if [ "$ending" = _shadow ]; then
      run --dbname "vie_${service}_shadow" --command "ALTER SCHEMA public OWNER TO vie_${service}_owner"
      continue
    fi
    run --dbname "vie_$service$ending" --set owner="vie_${service}_owner" --set app="vie_${service}_app" <<'SQL'
ALTER SCHEMA public OWNER TO :"owner";
GRANT USAGE ON SCHEMA public TO :"app";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO :"app";
SQL
  done
done
