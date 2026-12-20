export type VoiceCloneProvider = "elevenlabs" | "openai" | "azure" | "custom";

export type VoiceCloneRequest = {
  provider: VoiceCloneProvider;
  sourceAudioUrl: string;
  targetLanguage?: string;
  voiceId?: string;
  sampleText?: string;
  outputFormat: "mp3" | "wav" | "aac";
};

export type VoiceCloneResult = {
  audioUrl: string;
  durationSeconds: number;
  language: string;
};

export function buildVoiceCloneRequest(
  sourceAudioUrl: string,
  options: {
    provider?: VoiceCloneProvider;
    targetLanguage?: string;
    voiceId?: string;
    sampleText?: string;
    outputFormat?: "mp3" | "wav" | "aac";
  } = {}
): VoiceCloneRequest {
  return {
    provider: options.provider ?? "elevenlabs",
    sourceAudioUrl,
    targetLanguage: options.targetLanguage,
    voiceId: options.voiceId,
    sampleText: options.sampleText,
    outputFormat: options.outputFormat ?? "mp3",
  };
}

export function voiceCloneEndpoint(provider: VoiceCloneProvider): string {
  switch (provider) {
    case "elevenlabs":
      return "https://api.elevenlabs.io/v1/voice-changer";
    case "openai":
      return "https://api.openai.com/v1/audio/speech";
    case "azure":
      return "https://eastus.tts.speech.microsoft.com/cognitiveservices/v1";
    default:
      return "";
  }
}

export function isVoiceCloneConfigured(provider: VoiceCloneProvider): boolean {
  if (provider === "custom") return true;
  return voiceCloneEndpoint(provider).length > 0;
}
