export type VideoAiCapability =
  | "generate"
  | "extend"
  | "background_replace"
  | "relight"
  | "object_remove"
  | "object_track"
  | "captions"
  | "transcribe"
  | "diarize";

export type VideoAiJobStatus = "queued" | "running" | "succeeded" | "failed" | "canceled";

export interface VideoAiCostEstimate {
  currency: "USD";
  amount: number;
  unit: "request" | "second" | "frame";
  notes?: string;
}

export interface VideoAiProviderAdapter {
  id: string;
  label: string;
  capabilities(): VideoAiCapability[];
  isConfigured(env?: NodeJS.ProcessEnv): boolean;
  estimateCost(input: { capability: VideoAiCapability; durationSeconds?: number }): VideoAiCostEstimate | null;
}

export interface VideoAiJobRequest {
  capability: VideoAiCapability;
  prompt?: string;
  inputAssetKeys?: string[];
  durationSeconds?: number;
  metadata?: Record<string, unknown>;
}

export interface VideoAiJobResult {
  providerJobId?: string;
  status: VideoAiJobStatus;
  outputAssetKeys?: string[];
  error?: string;
  raw?: unknown;
}
