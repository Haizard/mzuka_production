-- Video editing now uses Gemini as its only AI provider.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'VideoEditAiProvider') THEN
    UPDATE "VideoEditJob"
    SET "aiProvider" = 'GEMINI'
    WHERE "aiProvider"::text = 'BEDROCK';

    UPDATE "VideoEditJob"
    SET "visualProvider" = 'GEMINI'
    WHERE "visualProvider"::text = 'BEDROCK';

    ALTER TYPE "VideoEditAiProvider" RENAME TO "VideoEditAiProvider_old";
    CREATE TYPE "VideoEditAiProvider" AS ENUM ('GEMINI');

    ALTER TABLE "VideoEditJob"
      ALTER COLUMN "aiProvider" TYPE "VideoEditAiProvider"
      USING "aiProvider"::text::"VideoEditAiProvider";
    ALTER TABLE "VideoEditJob"
      ALTER COLUMN "visualProvider" TYPE "VideoEditAiProvider"
      USING "visualProvider"::text::"VideoEditAiProvider";

    DROP TYPE "VideoEditAiProvider_old";
  END IF;
END $$;
