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
  const localStorage = env.VIDEO_EDIT_STORAGE_PROVIDER?.toLowerCase() === "local";
  const checks: VideoEditorReadiness[] = [
    {
      label: "Database connection",
      status: configured(env.DATABASE_URL) ? "PASS" : "FAIL",
      detail: configured(env.DATABASE_URL) ? "DATABASE_URL is configured." : "Set DATABASE_URL for the web app and video worker.",
    },
    {
      label: "Media storage",
      status: !production || localStorage || (configured(env.AWS_REGION)
        && configured(env.AWS_S3_BUCKET)
        && configured(env.AWS_ACCESS_KEY_ID)
        && configured(env.AWS_SECRET_ACCESS_KEY)) ? "PASS" : "FAIL",
      detail: !production || localStorage
        ? "Local media storage is selected. In production it is temporary and not shared between instances."
        : "Configure AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY for durable worker storage.",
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
  ];
  const missing = required.filter((column) => !present.has(column));
  return {
    status: missing.length === 0 ? "PASS" as const : "FAIL" as const,
    detail: missing.length === 0
      ? "Video editor and generated-shot database migrations are present."
      : `Apply the video-editor migrations before deploying the worker; missing ${missing.join(", ")}.`,
  };
}
