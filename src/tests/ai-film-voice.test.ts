import { describe, expect, it } from "vitest";
import { extractScreenplayDialogueLines, resolveAiFilmShotDialogueMap } from "@/lib/ai-film-voice";

describe("ai-film voice dialogue parsing", () => {
  it("reads inline and standard screenplay dialogue formats", () => {
    const screenplay = [
      "INT. RADIO ROOM - NIGHT",
      "Maya turns the dial.",
      "",
      "MAYA: I heard it again.",
      "",
      "BEN",
      "(quietly)",
      "Then we should leave.",
    ].join("\n");
    const lines = extractScreenplayDialogueLines(screenplay, ["Maya Chen", "Ben"]);
    expect(lines).toEqual([
      { speaker: "Maya Chen", text: "I heard it again." },
      { speaker: "Ben", text: "Then we should leave." },
    ]);
  });

  it("falls back to the episode screenplay when scenes have no dialogue", () => {
    const map = resolveAiFilmShotDialogueMap({
      scenes: [{ screenplay: "INT. ROOM - DAY\nMaya looks out the window.", shots: [{ id: "s1", dialogue: null, characterIds: [] }, { id: "s2", dialogue: null, characterIds: [] }] }],
      characters: [{ id: "c1", name: "Maya" }],
      episodeScreenplay: "MAYA: We have to go.\nBEN: Not yet.",
    });
    expect(map.get("s1")).toBe("Maya: We have to go.");
    expect(map.get("s2")).toBe("BEN: Not yet.");
  });
});
