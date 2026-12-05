import { describe, expect, it } from "vitest";
import { chooseStoryboardFrameTimes, parseSceneChangeTimes } from "@/lib/video-storyboard";

describe("video storyboard scene detection", () => {
  it("parses valid scene timestamps and removes nearby duplicates", () => {
    const stderr = [
      "[Parsed_showinfo] n:0 pts_time:1.000",
      "[Parsed_showinfo] n:1 pts_time:1.120",
      "[Parsed_showinfo] n:2 pts_time:4.500",
      "[Parsed_showinfo] n:3 pts_time:12.000",
    ].join("\n");

    expect(parseSceneChangeTimes(stderr, 10)).toEqual([1, 4.5]);
  });

  it("chooses bounded frames around detected cuts and fills a sparse storyboard", () => {
    const times = chooseStoryboardFrameTimes(20, [2, 8, 15]);

    expect(times.length).toBe(4);
    expect(times).toEqual([...times].sort((left, right) => left - right));
    expect(times.every((time) => time > 0 && time < 20)).toBe(true);
    expect(times).toContain(2.12);
  });

  it("uses representative fallback frames when scene detection finds no cuts", () => {
    expect(chooseStoryboardFrameTimes(10, [])).toEqual([0.5, 3, 5.5, 8]);
  });
});
