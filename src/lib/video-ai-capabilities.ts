export type VideoAiFeature =
  | "TRANSCRIPT_EDITING"
  | "SOURCE_SEARCH"
  | "GENERATIVE_EXTEND"
  | "BACKGROUND_REPLACEMENT"
  | "RELIGHTING"
  | "OBJECT_TRACKING"
  | "OBJECT_REMOVAL"
  | "MULTI_REFERENCE"
  | "MOTION_REFERENCE"
  | "SHORT_FORM_REPURPOSING"
  | "SPEAKER_DIARIZATION"
  | "VOICE_ISOLATION";

export type VideoAiCapability = {
  feature: VideoAiFeature;
  label: string;
  currentImplementation: "LOCAL" | "GEMINI" | "PROVIDER_REQUIRED";
  gemini: "SUPPORTED" | "WORKFLOW_ONLY" | "NOT_RELIABLE";
  recommendedProviders: string[];
  note: string;
};

const CAPABILITIES: VideoAiCapability[] = [
  { feature: "TRANSCRIPT_EDITING", label: "Text-based editing from transcripts", currentImplementation: "LOCAL", gemini: "WORKFLOW_ONLY", recommendedProviders: ["Whisper", "ElevenLabs Scribe v3"], note: "The timeline edit is local and word-timed; diarized transcripts need a speech provider." },
  { feature: "SOURCE_SEARCH", label: "Search speech, objects, scenes, and audio", currentImplementation: "GEMINI", gemini: "SUPPORTED", recommendedProviders: ["Gemini", "Twelve Labs"], note: "Searches stored transcript, visual-analysis, and audio-event indexes." },
  { feature: "GENERATIVE_EXTEND", label: "Generative extend for missing frames and audio", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["Luma Ray", "Runway Aleph", "Adobe Firefly"], note: "Queued requests are ready, but the current Gemini worker does not guarantee temporal extension or audio continuation." },
  { feature: "BACKGROUND_REPLACEMENT", label: "Background replacement", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["Luma Ray Modify", "Runway Aleph", "fal.ai"], note: "Requires a video-to-video model with segmentation and temporal consistency." },
  { feature: "RELIGHTING", label: "Relighting", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["Luma Ray Modify", "Runway Aleph", "Adobe Firefly"], note: "Use a video modification provider and keep the source take for side-by-side review." },
  { feature: "OBJECT_TRACKING", label: "Object tracking", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["Runway Aleph", "fal.ai SAM/video models"], note: "Tracking needs masks or trajectories across frames; Gemini analysis alone is not a tracking engine." },
  { feature: "OBJECT_REMOVAL", label: "Object removal", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["Runway Inpainting", "fal.ai video inpainting"], note: "The request workflow exists, but removal quality must come from an inpainting provider." },
  { feature: "MULTI_REFERENCE", label: "Multi-reference generation", currentImplementation: "GEMINI", gemini: "WORKFLOW_ONLY", recommendedProviders: ["Luma Ray", "Runway"], note: "References are collected and passed through the job; provider/model access can vary." },
  { feature: "MOTION_REFERENCE", label: "Motion-reference generation", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["Runway Act-Two", "Luma Ray"], note: "Motion transfer needs a provider that explicitly accepts motion/performance inputs." },
  { feature: "SHORT_FORM_REPURPOSING", label: "Automatic short-form repurposing", currentImplementation: "LOCAL", gemini: "WORKFLOW_ONLY", recommendedProviders: ["Gemini", "Whisper"], note: "The app creates reviewable Reel, Short, and Story jobs from the validated master timeline." },
  { feature: "SPEAKER_DIARIZATION", label: "Speaker detection", currentImplementation: "PROVIDER_REQUIRED", gemini: "NOT_RELIABLE", recommendedProviders: ["ElevenLabs Scribe v3", "WhisperX/pyannote"], note: "Current suggestions use transcript labels; real diarization requires a diarization model." },
  { feature: "VOICE_ISOLATION", label: "Voice isolation and cleanup", currentImplementation: "LOCAL", gemini: "NOT_RELIABLE", recommendedProviders: ["ElevenLabs Voice Isolator", "Demucs"], note: "FFmpeg cleanup is available now; source separation should be delegated to a speech/audio model." },
];

export function getVideoAiCapabilities() {
  return CAPABILITIES.map((capability) => ({ ...capability, recommendedProviders: [...capability.recommendedProviders] }));
}

export type VideoProviderConfigured = Record<string, boolean>;

export function getConfiguredVideoAiProviders(environment: NodeJS.ProcessEnv = process.env): VideoProviderConfigured {
  return {
    GEMINI: Boolean(environment.GEMINI_API_KEY?.trim()),
    OPENROUTER: Boolean(environment.OPENROUTER_API_KEY?.trim()),
    RUNWAY: Boolean(environment.RUNWAY_API_KEY?.trim()),
    LUMA: Boolean(environment.LUMA_API_KEY?.trim() || environment.LUMA_AGENTS_API_KEY?.trim()),
    ELEVENLABS: Boolean(environment.ELEVENLABS_API_KEY?.trim()),
    FAL: Boolean(environment.FAL_KEY?.trim() || environment.FAL_API_KEY?.trim()),
    COMFYUI: Boolean(environment.COMFYUI_BASE_URL?.trim()),
    BYTEPLUS: Boolean(environment.BYTEPLUS_API_KEY?.trim() || environment.ARK_API_KEY?.trim()),
  };
}

export type VideoAiCapabilityReport = {
  configuredProviders: VideoProviderConfigured;
  providerSources?: Record<string, "environment" | "admin" | "none">;
  capabilities: VideoAiCapability[];
  generatedAt: string;
  /** True when this report was computed from local config/env only (no AI calls, no jobs, no paid provider requests). */
  analysisCost: "free";
};

export function buildVideoProviderCapabilityReport(
  environment: NodeJS.ProcessEnv = process.env,
  options?: { geminiConfigured?: boolean; geminiSource?: "environment" | "admin" | "none" }
): VideoAiCapabilityReport {
  const configuredProviders = getConfiguredVideoAiProviders(environment);
  if (options?.geminiConfigured !== undefined) {
    configuredProviders.GEMINI = options.geminiConfigured;
  }
  return {
    configuredProviders,
    providerSources: {
      GEMINI: options?.geminiSource ?? (configuredProviders.GEMINI ? "environment" : "none"),
      OPENROUTER: configuredProviders.OPENROUTER ? "environment" : "none",
      RUNWAY: configuredProviders.RUNWAY ? "environment" : "none",
      LUMA: configuredProviders.LUMA ? "environment" : "none",
      ELEVENLABS: configuredProviders.ELEVENLABS ? "environment" : "none",
      FAL: configuredProviders.FAL ? "environment" : "none",
      COMFYUI: configuredProviders.COMFYUI ? "environment" : "none",
      BYTEPLUS: configuredProviders.BYTEPLUS ? "environment" : "none",
    },
    capabilities: getVideoAiCapabilities(),
    generatedAt: new Date().toISOString(),
    analysisCost: "free",
  };
}
