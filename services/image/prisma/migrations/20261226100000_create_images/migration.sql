-- The running service must not change the migration history. The local setup gives vie_image_app
-- write access to every new table, including this one.
-- The shadow database has no _prisma_migrations table, so check first.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public._prisma_migrations FROM vie_image_app;
  END IF;
END
$$;

-- CreateEnum
CREATE TYPE "image_status" AS ENUM ('waiting_for_upload', 'processing', 'ready', 'rejected');

-- CreateEnum
CREATE TYPE "image_rejected_reason" AS ENUM ('unsupported_format', 'too_large', 'too_many_pixels', 'damaged');

-- CreateEnum
CREATE TYPE "image_derivative_kind" AS ENUM ('model', 'display', 'thumbnail');

-- CreateTable
CREATE TABLE "images" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "status" "image_status" NOT NULL DEFAULT 'waiting_for_upload',
    "storage_key" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "content_type" TEXT,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sha256" TEXT,
    "rejected_reason" "image_rejected_reason",
    "delete_after" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "image_derivatives" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "image_id" UUID NOT NULL,
    "kind" "image_derivative_kind" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "image_derivatives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_messages" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "message" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),

    CONSTRAINT "outbox_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_messages" (
    "id" UUID NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "images_storage_key_key" ON "images"("storage_key");

-- CreateIndex
CREATE INDEX "images_organization_id_created_at_idx" ON "images"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "images_organization_id_sha256_idx" ON "images"("organization_id", "sha256");

-- CreateIndex
CREATE INDEX "images_delete_after_idx" ON "images"("delete_after");

-- CreateIndex
CREATE INDEX "images_processing" ON "images"("updated_at") WHERE (status = 'processing');

-- CreateIndex
CREATE UNIQUE INDEX "image_derivatives_image_id_kind_key" ON "image_derivatives"("image_id", "kind");

-- CreateIndex
CREATE INDEX "outbox_messages_unsent" ON "outbox_messages"("created_at", "id") WHERE (sent_at IS NULL);

-- AddForeignKey
ALTER TABLE "image_derivatives" ADD CONSTRAINT "image_derivatives_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One organization can never read or change another. With no organization set, no row is visible.
ALTER TABLE "images" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "organization_only" ON "images"
  USING ("organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);

ALTER TABLE "image_derivatives" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "organization_only" ON "image_derivatives"
  USING ("organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);

-- The worker's regular check must find waiting photos of every organization, which Row-Level
-- Security prevents. This view belongs to the owner of the table, so the policy above does not
-- apply inside it. It shows only two IDs, and the running service can only read it. Everything else
-- about a photo is still read as one organization.
CREATE VIEW "images_to_process" WITH (security_barrier) AS
  SELECT "id", "organization_id" FROM "images"
  WHERE "status" = 'processing' AND "updated_at" < now() - interval '1 minute';

REVOKE ALL ON "images_to_process" FROM vie_image_app;
GRANT SELECT ON "images_to_process" TO vie_image_app;
