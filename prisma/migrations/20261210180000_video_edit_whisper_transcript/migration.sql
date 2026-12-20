ALTER TABLE "VideoEditJob"
ADD COLUMN "whisperTranscription" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "whisperModel" TEXT NOT NULL DEFAULT 'base',
ADD COLUMN "transcript" JSONB;
