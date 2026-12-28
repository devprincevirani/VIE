-- AlterTable
ALTER TABLE "analyses" ADD COLUMN "ai_model_id" UUID,
ADD COLUMN "ai_name" TEXT;

-- Until now there were only these two.
UPDATE "analyses" SET "ai_name" = CASE "ai" WHEN 'local' THEN 'Local AI' ELSE 'Google Gemini' END;

-- AlterTable
ALTER TABLE "analyses" ALTER COLUMN "ai_name" SET NOT NULL;
