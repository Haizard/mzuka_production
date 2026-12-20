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

export function getConfiguredVideoAiProviders(environment: NodeJS.ProcessEnv = process.env) {
  return {
    GEMINI: Boolean(environment.GEMINI_API_KEY?.trim()),
    RUNWAY: Boolean(environment.RUNWAY_API_KEY?.trim()),
    LUMA: Boolean(environment.LUMA_API_KEY?.trim() || environment.LUMA_AGENTS_API_KEY?.trim()),
    ELEVENLABS: Boolean(environment.ELEVENLABS_API_KEY?.trim()),
    FAL: Boolean(environment.FAL_KEY?.trim()),
  };
}

export function buildVideoProviderCapabilityReport(environment: NodeJS.ProcessEnv = process.env) {
  const configuredProviders = getConfiguredVideoAiProviders(environment);
  return {
    configuredProviders,
    capabilities: getVideoAiCapabilities(),
    generatedAt: new Date().toISOString(),
  };
}
