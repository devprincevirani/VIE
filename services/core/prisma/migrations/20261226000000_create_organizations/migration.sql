-- The running service must not change the migration history. The local setup gives vie_core_app
-- write access to every new table, including this one.
-- The shadow database has no _prisma_migrations table, so check first.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public._prisma_migrations FROM vie_core_app;
  END IF;
END
$$;

-- CreateEnum
CREATE TYPE "organization_kind" AS ENUM ('internal', 'customer');

-- CreateEnum
CREATE TYPE "organization_status" AS ENUM ('active', 'suspended', 'deleting');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" TEXT NOT NULL,
    "kind" "organization_kind" NOT NULL,
    "status" "organization_status" NOT NULL DEFAULT 'active',
    "photo_retention_days" INTEGER NOT NULL DEFAULT 90,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "organizations_photo_retention_days_positive" CHECK ("photo_retention_days" > 0)
);

-- One organization can never read or change another. With no organization set, no row is visible.
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "organization_only" ON "organizations"
  USING ("id" = NULLIF(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);
