-- The running service must not change the migration history. The local setup gives vie_ai_app
-- write access to every new table, including this one.
-- The shadow database has no _prisma_migrations table, so check first.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public._prisma_migrations FROM vie_ai_app;
  END IF;
END
$$;

-- CreateEnum
CREATE TYPE "model_hosting" AS ENUM ('local', 'provider');

-- CreateEnum
CREATE TYPE "execution_status" AS ENUM ('completed', 'failed');

-- CreateTable
CREATE TABLE "models" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "commercial_use_approved" BOOLEAN NOT NULL DEFAULT false,
    "capabilities" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_deployments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "model_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "model_identifier" TEXT NOT NULL,
    "hosting" "model_hosting" NOT NULL,
    "endpoint" TEXT,
    "credential_ref" TEXT,
    "customer_photos_allowed" BOOLEAN NOT NULL DEFAULT false,
    "input_price_micros" INTEGER,
    "output_price_micros" INTEGER,
    "requests_per_minute" INTEGER,
    "max_running_calls" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "model_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_executions" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "deployment_id" UUID NOT NULL,
    "step_id" UUID NOT NULL,
    "idempotency_key" TEXT,
    "task_type" TEXT NOT NULL,
    "status" "execution_status" NOT NULL,
    "error_type" TEXT,
    "raw_output" JSONB,
    "output" JSONB,
    "model_revision" TEXT,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "cost_micros" INTEGER,
    "latency_ms" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "model_executions_pkey" PRIMARY KEY ("id")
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
CREATE UNIQUE INDEX "models_provider_name_key" ON "models"("provider", "name");

-- CreateIndex
CREATE UNIQUE INDEX "model_deployments_name_key" ON "model_deployments"("name");

-- CreateIndex
CREATE UNIQUE INDEX "model_executions_idempotency_key_key" ON "model_executions"("idempotency_key");

-- CreateIndex
CREATE INDEX "model_executions_organization_id_created_at_idx" ON "model_executions"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "model_executions_step_id_idx" ON "model_executions"("step_id");

-- CreateIndex
CREATE INDEX "outbox_messages_unsent" ON "outbox_messages"("created_at", "id") WHERE ("sent_at" IS NULL);

-- AddForeignKey
ALTER TABLE "model_deployments" ADD CONSTRAINT "model_deployments_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "model_executions" ADD CONSTRAINT "model_executions_deployment_id_fkey" FOREIGN KEY ("deployment_id") REFERENCES "model_deployments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One organization can never read or change the rows of another. With no organization set, no row is
-- visible. The other tables hold no customer data.
ALTER TABLE "model_executions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "organization_only" ON "model_executions"
  USING ("organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);
