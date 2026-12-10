import { z } from "zod";
import type { VideoEditCaption } from "@/lib/video-edit-plan";

export const VideoCaptionTranslationsSchema = z.object({
  translations: z.array(z.object({
    index: z.number().int().min(0).max(199),
    text: z.string().trim().min(1).max(200),
  }).strict()).max(200),
}).strict();

export function buildCaptionTranslationPrompt(
  captions: VideoEditCaption[],
  targetLanguage: string,
) {
  const cues = captions.map((caption, index) => ({
    index,
    text: caption.text,
    speaker: caption.speaker,
  }));
  return JSON.stringify({ targetLanguage, captions: cues });
}

export function applyCaptionTranslations(
  captions: VideoEditCaption[],
  input: unknown,
): VideoEditCaption[] {
  const parsed = VideoCaptionTranslationsSchema.parse(input);
  if (parsed.translations.length !== captions.length) {
    throw new Error("The translation service did not return every caption.");
  }
  const byIndex = new Map<number, string>();
  for (const translation of parsed.translations) {
    if (translation.index >= captions.length || byIndex.has(translation.index)) {
      throw new Error("The translation service returned duplicate or unknown caption indexes.");
    }
    byIndex.set(translation.index, translation.text);
  }
  if (byIndex.size !== captions.length) {
    throw new Error("The translation service omitted one or more captions.");
  }
  return captions.map((caption, index) => ({ ...caption, text: byIndex.get(index)! }));
}
