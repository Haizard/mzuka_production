import { describe, expect, it } from "vitest";
import {
  applyCaptionTranslations,
  buildCaptionTranslationPrompt,
} from "@/lib/video-caption-translation";

describe("video caption translation", () => {
  const captions = [
    { startSeconds: 0, endSeconds: 2, text: "Welcome home", speaker: "Speaker 1" },
    { startSeconds: 2, endSeconds: 4, text: "We are ready" },
  ];

  it("preserves timing and speaker labels while translating text", () => {
    const translated = applyCaptionTranslations(captions, {
      translations: [
        { index: 0, text: "Karibu nyumbani" },
        { index: 1, text: "Tuko tayari" },
      ],
    });
    expect(translated).toEqual([
      { ...captions[0], text: "Karibu nyumbani" },
      { ...captions[1], text: "Tuko tayari" },
    ]);
  });

  it("rejects missing, duplicate, or out-of-range translation indexes", () => {
    expect(() => applyCaptionTranslations(captions, { translations: [{ index: 0, text: "Karibu" }] })).toThrow(/every caption/);
    expect(() => applyCaptionTranslations(captions, { translations: [
      { index: 0, text: "Karibu" }, { index: 0, text: "Tayari" },
    ] })).toThrow(/duplicate/);
    expect(() => applyCaptionTranslations(captions, { translations: [
      { index: 0, text: "Karibu" }, { index: 4, text: "Tayari" },
    ] })).toThrow();
  });

  it("serializes caption text as data with the chosen language", () => {
    expect(JSON.parse(buildCaptionTranslationPrompt(captions, "Swahili"))).toEqual({
      targetLanguage: "Swahili",
      captions: [
        { index: 0, text: "Welcome home", speaker: "Speaker 1" },
        { index: 1, text: "We are ready" },
      ],
    });
  });
});
