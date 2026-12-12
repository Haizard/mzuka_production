export type VideoEditorReadiness = {
  label: string;
  status: "PASS" | "WARN" | "FAIL";
  detail: string;
};

function configured(value: string | undefined) {
  const normalized = value?.trim();
  return Boolean(normalized && !/^replace[-_]?me$/i.test(normalized));
}

export function checkVideoEditorEnvironment(env: NodeJS.ProcessEnv): VideoEditorReadiness[] {
  const production = env.NODE_ENV === "production";
  const selectedStorage = env.VIDEO_EDIT_STORAGE_PROVIDER?.toLowerCase()
    || (production ? "r2" : "local");
  const r2Configured = configured(env.CLOUDFLARE_S3_API_ENDPOINT)
    && configured(env.CLOUDFLARE_R2_BUCKET)
    && configured(env.CLOUDFLARE_ACCESS_KEY_ID)
    && (configured(env.CLOUDFLARE_SECRET_ACCESS_KEY) || configured(env.CLOUDFLARE_SECRECT_ACCESS_KEY));
  const s3Configured = configured(env.AWS_REGION) && configured(env.AWS_S3_BUCKET)
    && configured(env.AWS_ACCESS_KEY_ID) && configured(env.AWS_SECRET_ACCESS_KEY);
  const checks: VideoEditorReadiness[] = [
    {
      label: "Database connection",
      status: configured(env.DATABASE_URL) ? "PASS" : "FAIL",
      detail: configured(env.DATABASE_URL) ? "DATABASE_URL is configured." : "Set DATABASE_URL for the web app and video worker.",
    },
    {
      label: "Media storage",
      status: r2Configured && (selectedStorage !== "s3" || s3Configured)
        ? (selectedStorage === "local" && production ? "FAIL" : "PASS")
        : "FAIL",
      detail: !r2Configured
        ? "Configure CLOUDFLARE_S3_API_ENDPOINT, CLOUDFLARE_R2_BUCKET, CLOUDFLARE_ACCESS_KEY_ID, and CLOUDFLARE_SECRET_ACCESS_KEY; R2 stores all new gallery media."
        : selectedStorage === "s3" && !s3Configured
          ? "R2 is configured, but legacy AWS S3 credentials are also required for the selected video worker provider."
          : selectedStorage === "local"
            ? "Photos use Cloudflare R2. Video editor storage is local and is not durable or shared between instances."
            : selectedStorage === "s3"
              ? "New gallery media uses Cloudflare R2; video editing is configured for legacy AWS S3."
              : "Cloudflare R2 is configured for photos, videos, previews, and rendered outputs.",
    },
    {
      label: "AI planning and generated shots",
      status: configured(env.GEMINI_API_KEY) ? "PASS" : "WARN",
      detail: configured(env.GEMINI_API_KEY)
        ? `Gemini is configured${env.GEMINI_VIDEO_MODEL_ID ? ` (${env.GEMINI_VIDEO_MODEL_ID})` : ""}. Video generation requires a paid Gemini API project.`
        : "Gemini is optional; set GEMINI_API_KEY to enable Gemini planning, video understanding, translation, and generated shots.",
    },
    {
      label: "Whisper transcription",
      status: "WARN",
      detail: env.VIDEO_EDITOR_WHISPER_ENABLED?.toLowerCase() === "true"
        ? "Enabled; the worker Python interpreter must import openai-whisper and have FFmpeg available."
        : "Optional and disabled. Set VIDEO_EDITOR_WHISPER_ENABLED=true after installing openai-whisper on the worker.",
    },
  ];
  return checks;
}

export function checkRequiredVideoEditorSchema(columns: Array<{ table_name: string; column_name: string }>) {
  const present = new Set(columns.map((column) => `${column.table_name}.${column.column_name}`));
  const required = [
    "VideoEditJob.whisperTranscription",
    "VideoEditJob.whisperModel",
    "VideoEditJob.transcript",
    "VideoEditJob.qualityReport",
    "VideoGenerationJob.id",
    "VideoGenerationJob.outputMediaAssetId",
    "AdminAiProviderSetting.provider",
  ];
  const missing = required.filter((column) => !present.has(column));
  return {
    status: missing.length === 0 ? "PASS" as const : "FAIL" as const,
    detail: missing.length === 0
      ? "Video editor, generated-shot, and admin AI settings migrations are present."
      : `Apply the video-editor and admin AI settings migrations before deploying the worker; missing ${missing.join(", ")}.`,
  };
}

export function checkR2StorageEnum(labels: string[]) {
  const status = labels.includes("R2") ? "PASS" as const : "FAIL" as const;
  return {
    status,
    detail: status === "PASS"
      ? "The database accepts the Cloudflare R2 storage provider."
      : "Apply migration 20261211120000_cloudflare_r2_storage before writing R2-backed media.",
  };
}
