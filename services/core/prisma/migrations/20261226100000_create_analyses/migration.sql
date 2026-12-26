-- CreateEnum
CREATE TYPE "profile_version_status" AS ENUM ('draft', 'testing', 'published', 'archived');

-- CreateEnum
CREATE TYPE "ai_choice" AS ENUM ('local', 'online');

-- CreateEnum
CREATE TYPE "analysis_status" AS ENUM ('queued', 'running', 'completed', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "analysis_source" AS ENUM ('web', 'api');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('not_required');

-- CreateEnum
CREATE TYPE "step_status" AS ENUM ('running', 'completed', 'failed');

-- CreateTable
CREATE TABLE "recognition_profiles" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "active_version_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recognition_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_versions" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "profile_version_status" NOT NULL DEFAULT 'draft',
    "definition" JSONB NOT NULL,
    "definition_hash" TEXT NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profile_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analyses" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "profile_version_id" UUID NOT NULL,
    "status" "analysis_status" NOT NULL DEFAULT 'queued',
    "ai" "ai_choice" NOT NULL,
    "source" "analysis_source" NOT NULL,
    "customer_reference" TEXT,
    "review_status" "review_status" NOT NULL DEFAULT 'not_required',
    "error_code" TEXT,
    "error_detail" TEXT,
    "provider_cost_micros" BIGINT NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_images" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "analysis_id" UUID NOT NULL,
    "image_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_steps" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "analysis_id" UUID NOT NULL,
    "step_key" TEXT NOT NULL,
    "image_id" UUID NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "status" "step_status" NOT NULL DEFAULT 'running',
    "execution_id" UUID,
    "used_fallback" BOOLEAN NOT NULL DEFAULT false,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_results" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "analysis_id" UUID NOT NULL,
    "contract_version" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "schema_valid" BOOLEAN NOT NULL,
    "rule_violations" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detected_objects" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "analysis_id" UUID NOT NULL,
    "image_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "attributes" JSONB NOT NULL,
    "box_x" DOUBLE PRECISION NOT NULL,
    "box_y" DOUBLE PRECISION NOT NULL,
    "box_width" DOUBLE PRECISION NOT NULL,
    "box_height" DOUBLE PRECISION NOT NULL,
    "outline" JSONB,
    "confidence" DOUBLE PRECISION,
    "execution_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "detected_objects_pkey" PRIMARY KEY ("id")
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
CREATE UNIQUE INDEX "recognition_profiles_organization_id_name_key" ON "recognition_profiles"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "profile_versions_profile_id_version_number_key" ON "profile_versions"("profile_id", "version_number");

-- CreateIndex
CREATE INDEX "analyses_organization_id_id_idx" ON "analyses"("organization_id", "id");

-- CreateIndex
CREATE INDEX "analyses_organization_id_status_idx" ON "analyses"("organization_id", "status");

-- CreateIndex
CREATE INDEX "analysis_images_organization_id_image_id_idx" ON "analysis_images"("organization_id", "image_id");

-- CreateIndex
CREATE UNIQUE INDEX "analysis_images_analysis_id_image_id_key" ON "analysis_images"("analysis_id", "image_id");

-- CreateIndex
CREATE INDEX "analysis_steps_running" ON "analysis_steps"("deadline_at") WHERE (status = 'running');

-- CreateIndex
CREATE UNIQUE INDEX "analysis_steps_analysis_id_step_key_image_id_attempt_key" ON "analysis_steps"("analysis_id", "step_key", "image_id", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "analysis_results_analysis_id_key" ON "analysis_results"("analysis_id");

-- CreateIndex
CREATE INDEX "detected_objects_analysis_id_idx" ON "detected_objects"("analysis_id");

-- CreateIndex
CREATE INDEX "detected_objects_organization_id_label_idx" ON "detected_objects"("organization_id", "label");

-- CreateIndex
CREATE INDEX "outbox_messages_unsent" ON "outbox_messages"("created_at", "id") WHERE (sent_at IS NULL);

-- AddForeignKey
ALTER TABLE "recognition_profiles" ADD CONSTRAINT "recognition_profiles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recognition_profiles" ADD CONSTRAINT "recognition_profiles_active_version_id_fkey" FOREIGN KEY ("active_version_id") REFERENCES "profile_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_versions" ADD CONSTRAINT "profile_versions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_versions" ADD CONSTRAINT "profile_versions_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "recognition_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_profile_version_id_fkey" FOREIGN KEY ("profile_version_id") REFERENCES "profile_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_images" ADD CONSTRAINT "analysis_images_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_images" ADD CONSTRAINT "analysis_images_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_steps" ADD CONSTRAINT "analysis_steps_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_steps" ADD CONSTRAINT "analysis_steps_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_results" ADD CONSTRAINT "analysis_results_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_results" ADD CONSTRAINT "analysis_results_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detected_objects" ADD CONSTRAINT "detected_objects_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detected_objects" ADD CONSTRAINT "detected_objects_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One organization can never read or change the rows of another. With no organization set, no row
-- is visible.
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'recognition_profiles', 'profile_versions', 'analyses', 'analysis_images', 'analysis_steps',
    'analysis_results', 'detected_objects'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY "organization_only" ON %I
        USING ("organization_id" = NULLIF(current_setting(''app.organization_id'', true), '''')::uuid)
        WITH CHECK ("organization_id" = NULLIF(current_setting(''app.organization_id'', true), '''')::uuid)',
      table_name
    );
  END LOOP;
END
$$;

-- An old analysis must always show exactly what it looked for, so a published version never changes.
CREATE FUNCTION "refuse_profile_version_change"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A published profile version can never change';
END
$$;

CREATE TRIGGER "published_versions_never_change"
  BEFORE UPDATE OR DELETE ON "profile_versions"
  FOR EACH ROW WHEN (OLD."status" = 'published')
  EXECUTE FUNCTION "refuse_profile_version_change"();
