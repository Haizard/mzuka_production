import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIDEO_EDITOR_LAYOUT,
  LAYOUT_STORAGE_KEY,
  VIDEO_EDITOR_PANEL_IDS,
  VIDEO_EDITOR_WORKSPACES,
  getWorkspaceLayout,
  isPanelVisible,
  normalizeVideoEditorLayout,
  parseStoredVideoEditorLayout,
  serializeVideoEditorLayout,
  toggleVideoEditorPanel,
} from "../lib/video-editor-workspaces";

describe("video editor workspaces", () => {
  it("offers the named layouts and their hidden panels", () => {
    expect(VIDEO_EDITOR_WORKSPACES.map((workspace) => workspace.id))
      .toEqual(["assembly", "editing", "review", "delivery"]);
    expect(LAYOUT_STORAGE_KEY).toBe("mg.video-editor.layout");

    expect(getWorkspaceLayout("editing").hidden).toEqual([]);
    expect(getWorkspaceLayout("assembly").hidden).toEqual(["inspector"]);
    expect(getWorkspaceLayout("review").hidden).toEqual(["media", "recent"]);
    expect(getWorkspaceLayout("delivery").hidden).toEqual(["media", "timeline"]);
    expect(VIDEO_EDITOR_PANEL_IDS).toContain("monitor");
    expect(() => getWorkspaceLayout("nope" as never)).toThrow(/Unknown video editor workspace/);
  });

  it("toggles panels into a custom layout and protects the monitor", () => {
    const review = getWorkspaceLayout("review");
    expect(isPanelVisible(review, "media")).toBe(false);
    expect(isPanelVisible(review, "timeline")).toBe(true);

    const shown = toggleVideoEditorPanel(review, "media");
    expect(shown.workspace).toBe("custom");
    expect(isPanelVisible(shown, "media")).toBe(true);
    expect(isPanelVisible(shown, "recent")).toBe(false);

    const hidden = toggleVideoEditorPanel(shown, "timeline");
    expect(isPanelVisible(hidden, "timeline")).toBe(false);
    expect(toggleVideoEditorPanel(hidden, "monitor")).toEqual(hidden);
  });

  it("repairs stored layouts instead of blanking the editor", () => {
    expect(normalizeVideoEditorLayout(null)).toEqual(DEFAULT_VIDEO_EDITOR_LAYOUT);
    expect(normalizeVideoEditorLayout({ workspace: "unknown", hidden: ["nope"] }))
      .toEqual(DEFAULT_VIDEO_EDITOR_LAYOUT);
    expect(normalizeVideoEditorLayout({ workspace: "editing", hidden: ["monitor", "media"] }).hidden)
      .toEqual(["media"]);
    expect(normalizeVideoEditorLayout({
      workspace: "review",
      hidden: ["media", "inspector", "timeline", "recent"],
    })).toEqual(DEFAULT_VIDEO_EDITOR_LAYOUT);
    expect(normalizeVideoEditorLayout({ workspace: "review", hidden: ["media", "recent"] }))
      .toEqual(getWorkspaceLayout("review"));
    expect(normalizeVideoEditorLayout({ workspace: "custom", hidden: ["recent"] }))
      .toEqual({ workspace: "custom", hidden: ["recent"] });
    expect(normalizeVideoEditorLayout({ workspace: "review" }))
      .toEqual(getWorkspaceLayout("review"));
  });

  it("round-trips through the stored string and survives corruption", () => {
    const layout = toggleVideoEditorPanel(getWorkspaceLayout("delivery"), "recent");
    expect(parseStoredVideoEditorLayout(serializeVideoEditorLayout(layout))).toEqual(layout);
    expect(parseStoredVideoEditorLayout("not json")).toEqual(DEFAULT_VIDEO_EDITOR_LAYOUT);
    expect(parseStoredVideoEditorLayout(null)).toEqual(DEFAULT_VIDEO_EDITOR_LAYOUT);
  });
});
