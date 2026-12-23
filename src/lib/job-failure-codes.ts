export type JobFailureReasonCode =
  | "AUTH"
  | "BILLING"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER"
  | "VALIDATION"
  | "NOT_FOUND"
  | "STORAGE"
  | "RENDER"
  | "CONFIG"
  | "CANCELLED"
  | "UNKNOWN";

export function classifyJobFailureReason(error: unknown): JobFailureReasonCode {
  const message = (error instanceof Error ? error.message : String(error ?? "")).toLowerCase();
  if (!message) return "UNKNOWN";
  if (message.includes("cancelled") || message.includes("canceled")) return "CANCELLED";
  if (/budget guard|ai budget|budget cap|max takes per shot|not allowed for this film project|not an allowed video provider/.test(message)) return "VALIDATION";
  if (message.includes("unauthorized") || message.includes("forbidden") || message.includes("api key") || message.includes("invalid key") || message.includes("401") || message.includes("403")) return "AUTH";
  if (message.includes("billing") || message.includes("quota") || message.includes("insufficient") || message.includes("payment") || message.includes("credits")) return "BILLING";
  if (message.includes("rate limit") || message.includes("429") || message.includes("too many requests")) return "RATE_LIMIT";
  if (message.includes("timeout") || message.includes("timed out") || message.includes("deadline")) return "TIMEOUT";
  if (message.includes("not found") || message.includes("404")) return "NOT_FOUND";
  if (message.includes("ffmpeg") || message.includes("render") || message.includes("codec") || message.includes("exit code")) return "RENDER";
  if (message.includes("s3") || message.includes("r2") || message.includes("storage") || message.includes("upload") || message.includes("download")) return "STORAGE";
  if (message.includes("missing") && (message.includes("env") || message.includes("config") || message.includes("fal_key") || message.includes("database_url"))) return "CONFIG";
  if (message.includes("invalid") || message.includes("validation") || message.includes("schema") || message.includes("required")) return "VALIDATION";
  if (message.includes("provider") || message.includes("fal") || message.includes("openrouter") || message.includes("gemini") || message.includes("model")) return "PROVIDER";
  return "UNKNOWN";
}

export function formatClassifiedFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");
  const code = classifyJobFailureReason(error);
  return `[${code}] ${message}`.slice(0, 5000);
}
