import "dotenv/config";
import { execFile as execFileCallback } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import { prisma } from "@/lib/db";
import { isLocalWhisperAvailable } from "@/lib/video-whisper";
import { checkRequiredVideoEditorSchema, checkR2StorageEnum, checkVideoEditorEnvironment, type VideoEditorReadiness } from "@/lib/video-editor-readiness";

const execFile = promisify(execFileCallback);
const results: VideoEditorReadiness[] = [];

function report(check: VideoEditorReadiness) {
  results.push(check);
  const tag = check.status === "PASS" ? "PASS" : check.status === "FAIL" ? "FAIL" : "WARN";
  process.stdout.write(`[${tag}] ${check.label}: ${check.detail}\n`);
}

async function main() {
  for (const check of checkVideoEditorEnvironment(process.env)) report(check);

  const binary = process.env.FFMPEG_PATH?.trim() || ffmpegPath;
  if (!binary) {
    report({ label: "FFmpeg", status: "FAIL", detail: "FFmpeg is unavailable. Install it or configure FFMPEG_PATH." });
  } else {
    try {
      await access(binary, constants.X_OK);
      await execFile(binary, ["-version"], { timeout: 10_000, maxBuffer: 1024 * 1024 });
      report({ label: "FFmpeg", status: "PASS", detail: "The configured FFmpeg binary is executable." });
    } catch {
      report({ label: "FFmpeg", status: "FAIL", detail: "The configured FFmpeg binary could not be executed." });
    }
  }

  if (process.env.VIDEO_EDITOR_WHISPER_ENABLED?.toLowerCase() === "true") {
    const available = await isLocalWhisperAvailable();
    report({
      label: "Whisper worker runtime",
      status: available ? "PASS" : "FAIL",
      detail: available
        ? "The configured Python interpreter can import openai-whisper."
        : "The configured worker Python interpreter cannot import openai-whisper. Install it in the worker environment.",
    });
  }

  if (process.env.DATABASE_URL?.trim()) {
    try {
      const columns = await prisma.$queryRaw<Array<{ table_name: string; column_name: string }>>`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND ((table_name = 'VideoEditJob' AND column_name IN ('whisperTranscription', 'whisperModel', 'transcript', 'qualityReport'))
            OR (table_name = 'VideoGenerationJob' AND column_name IN ('id', 'outputMediaAssetId')))
      `;
      const schema = checkRequiredVideoEditorSchema(columns);
      report({ label: "Video editor database schema", ...schema });
      const storageLabels = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
        SELECT e.enumlabel
        FROM pg_type t
        JOIN pg_enum e ON e.enumtypid = t.oid
        WHERE t.typname = 'MediaStorageProvider'
      `;
      report({ label: "Cloudflare R2 database provider", ...checkR2StorageEnum(storageLabels.map((item) => item.enumlabel)) });
    } catch {
      report({ label: "Video editor database schema", status: "FAIL", detail: "Could not check the video editor schema. Verify database connectivity and permissions." });
    }
  }

  const failed = results.some((check) => check.status === "FAIL");
  await prisma.$disconnect();
  if (failed) process.exitCode = 1;
}

main().catch(async () => {
  report({ label: "Video editor readiness", status: "FAIL", detail: "The readiness check could not complete." });
  await prisma.$disconnect();
  process.exitCode = 1;
});
