-- AlterTable
ALTER TABLE "model_deployments"
  ADD COLUMN "platform" TEXT,
  ADD COLUMN "encrypted_key" BYTEA,
  ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "deleted_at" TIMESTAMPTZ(3);

-- Until now there were only "local" and "gemini", and the key of "gemini" was in a file.
UPDATE "model_deployments" SET "platform" = "name", "is_active" = ("name" = 'local');

-- DropIndex
DROP INDEX "model_deployments_name_key";

-- AlterTable
ALTER TABLE "model_deployments"
  ALTER COLUMN "platform" SET NOT NULL,
  DROP COLUMN "name",
  DROP COLUMN "credential_ref";

-- CreateIndex
CREATE UNIQUE INDEX "model_deployments_one_active" ON "model_deployments"("is_active") WHERE (is_active);

-- CreateIndex
CREATE UNIQUE INDEX "model_deployments_one_local" ON "model_deployments"("platform") WHERE (platform = 'local');
