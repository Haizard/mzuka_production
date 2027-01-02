import { describe, expect, it } from "vitest";
import { buildAiFilmCharacterPortraitPrompt, buildAiFilmLocationReferencePrompt, buildAiFilmPropReferencePrompt, buildAiFilmShotKeyframePrompt } from "@/lib/ai-film-refs";

describe("AI film reference and keyframe prompts", () => {
  it("follows the project style preset instead of forcing photorealism", () => {
    const character = buildAiFilmCharacterPortraitPrompt({
      name: "Lin Yue",
      role: "Sword master",
      visualDescription: "Silver hair, white-and-azure robes",
      continuityState: { wardrobe: "travel cloak" },
      stylePreset: "donghua",
    });
    expect(character).toContain("Stylized high-end donghua 3D animation");
    expect(character).not.toContain("Create a photorealistic cinematic");

    const location = buildAiFilmLocationReferencePrompt({ name: "Cloud Cliff", description: "A peak above the clouds", visualDescription: "Ancient stone gate", stylePreset: "anime" });
    expect(location).toContain("High-quality 2D cel anime film");
    const prop = buildAiFilmPropReferencePrompt({ name: "Jade Sword", description: "A family heirloom", visualDescription: "Glowing jade blade", stylePreset: "epic-fantasy" });
    expect(prop).toContain("Epic high-fantasy film");
  });

  it("locks character, location, prop and style details into keyframe prompts", () => {
    const prompt = buildAiFilmShotKeyframePrompt({
      shotPrompt: "Lin Yue raises her jade sword as mist parts.",
      cameraDirection: "Low-angle hero shot, slow push in",
      action: "Raising the blade",
      locationName: "Cloud Cliff",
      locationDescription: "Ancient stone gate above a sea of clouds",
      characterNames: ["Lin Yue"],
      characterDescriptions: ["Lin Yue (Sword master): Silver hair, white-and-azure robes; injured left arm"],
      propNames: ["Jade Sword"],
      propDescriptions: ["Jade Sword: Glowing jade blade, cracked hilt"],
      styleBlock: "STYLE PRESET (Donghua): Stylized high-end donghua 3D animation.",
    });
    expect(prompt).toContain("16:9");
    expect(prompt).toContain("Lin Yue (Sword master): Silver hair");
    expect(prompt).toContain("injured left arm");
    expect(prompt).toContain("Cloud Cliff");
    expect(prompt).toContain("Jade Sword: Glowing jade blade");
    expect(prompt).toContain("Stylized high-end donghua 3D animation");
    expect(prompt).not.toContain("${");
  });

  it("strips legacy static motion suffixes from the shot prompt inside keyframe prompts", () => {
    const prompt = buildAiFilmShotKeyframePrompt({
      shotPrompt: "Tumaini turns toward the gate. Subtle natural motion, stable camera, no cuts, no text, no subtitles.",
      cameraDirection: "Medium shot, slow push in",
      action: "Turning toward the gate",
      locationName: "Village gate",
      characterNames: ["Tumaini"],
      characterDescriptions: ["Tumaini: green jacket"],
    });
    expect(prompt).not.toContain("Subtle natural motion");
    expect(prompt).toContain("start pose");
  });
});
