-- Runs once, when the local database is first created. These passwords are for local use only.
--
-- Each service gets two users:
--   owner: used only by migrations. Owns the tables.
--   app:   used by the running service. Can read and write rows, but cannot change tables.
-- Two users are needed because Row-Level Security does not apply to a table's owner.

CREATE ROLE vie_core_owner LOGIN PASSWORD 'vie_local';
CREATE ROLE vie_core_app LOGIN PASSWORD 'vie_local';

CREATE DATABASE vie_core OWNER vie_core_owner;
CREATE DATABASE vie_core_test OWNER vie_core_owner;
-- Prisma uses the shadow database to check migrations. It never holds real data.
CREATE DATABASE vie_core_shadow OWNER vie_core_owner;

-- By default every user can connect to every database.
REVOKE CONNECT, TEMPORARY ON DATABASE vie_core, vie_core_test, vie_core_shadow FROM PUBLIC;
GRANT CONNECT ON DATABASE vie_core, vie_core_test TO vie_core_app;

\connect vie_core
ALTER SCHEMA public OWNER TO vie_core_owner;
GRANT USAGE ON SCHEMA public TO vie_core_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vie_core_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vie_core_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vie_core_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO vie_core_app;

\connect vie_core_test
ALTER SCHEMA public OWNER TO vie_core_owner;
GRANT USAGE ON SCHEMA public TO vie_core_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vie_core_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vie_core_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vie_core_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO vie_core_app;

\connect vie_core_shadow
ALTER SCHEMA public OWNER TO vie_core_owner;
