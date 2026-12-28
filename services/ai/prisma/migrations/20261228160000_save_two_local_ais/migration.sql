-- The local AI of until now is "Local AI – Fast" from now on. It keeps its ID, because calls and
-- waiting photos belong to it. The AI service adds the second one when it starts.
UPDATE "model_deployments" SET "model_identifier" = 'LFM3-VL-2B-Q4' WHERE "platform" = 'local';

-- DropIndex
DROP INDEX "model_deployments_one_local";

-- CreateIndex
CREATE UNIQUE INDEX "model_deployments_local_models" ON "model_deployments"("model_identifier") WHERE (platform = 'local');
