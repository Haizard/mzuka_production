import { z } from "zod";

/**
 * Workspace layouts for the video editor.
 *
 * The editor has five top-level panels. A workspace is a named set of panels to
 * hide, so switching between assembling, editing, reviewing and delivering
 * keeps the screen focused without losing panel state (hidden panels stay
 * mounted). Layouts are stored per browser and validated on read, so a stale or
 * corrupted entry can never blank the editor.
 */

export const VIDEO_EDITOR_PANELS = [
  { id: "media", label: "Project media" },
  { id: "inspector", label: "AI inspector" },
  { id: "monitor", label: "Program monitor and edit" },
  { id: "timeline", label: "Timeline" },
  { id: "recent", label: "Recent projects" },
] as const;

export type VideoEditorPanelId = (typeof VIDEO_EDITOR_PANELS)[number]["id"];

export const VIDEO_EDITOR_PANEL_IDS = VIDEO_EDITOR_PANELS.map((panel) => panel.id);

export const VIDEO_EDITOR_WORKSPACES = [
  {
    id: "assembly",
    label: "Assembly",
    description: "Media, monitor, timeline and recent projects.",
    hidden: ["inspector"],
  },
  {
    id: "editing",
    label: "Editing",
    description: "Every panel, for cutting and finishing.",
    hidden: [],
  },
  {
    id: "review",
    label: "Review",
    description: "Monitor, inspector and timeline only.",
    hidden: ["media", "recent"],
  },
  {
    id: "delivery",
    label: "Delivery",
    description: "Monitor, inspector and recent projects.",
    hidden: ["media", "timeline"],
  },
] as const;

export type VideoEditorWorkspaceId = (typeof VIDEO_EDITOR_WORKSPACES)[number]["id"];

export const LAYOUT_STORAGE_KEY = "mg.video-editor.layout";

export interface VideoEditorLayout {
  /** "custom" once the user hides a panel by hand. */
  workspace: VideoEditorWorkspaceId | "custom";
  hidden: VideoEditorPanelId[];
}

export const DEFAULT_VIDEO_EDITOR_LAYOUT: VideoEditorLayout = {
  workspace: "editing",
  hidden: [],
};

const LayoutSchema = z.object({
  workspace: z.enum(["assembly", "editing", "review", "delivery", "custom"]).catch("editing"),
  hidden: z.array(z.enum(VIDEO_EDITOR_PANEL_IDS as [VideoEditorPanelId, ...VideoEditorPanelId[]])).default([]),
}).strict();

export function getWorkspaceLayout(workspaceId: VideoEditorWorkspaceId): VideoEditorLayout {
  const workspace = VIDEO_EDITOR_WORKSPACES.find((entry) => entry.id === workspaceId);
  if (!workspace) throw new Error(`Unknown video editor workspace "${workspaceId}".`);
  return {
    workspace: workspace.id,
    hidden: [...workspace.hidden] as VideoEditorPanelId[],
  };
}

export function isPanelVisible(layout: VideoEditorLayout, panelId: VideoEditorPanelId): boolean {
  return !layout.hidden.includes(panelId);
}

/**
 * Hides or shows one panel. The monitor is the editor's anchor: hiding it would
 * leave nothing to work on, so the attempt is ignored.
 */
export function toggleVideoEditorPanel(
  layout: VideoEditorLayout,
  panelId: VideoEditorPanelId
): VideoEditorLayout {
  if (panelId === "monitor") return layout;
  const hidden = layout.hidden.includes(panelId)
    ? layout.hidden.filter((entry) => entry !== panelId)
    : [...layout.hidden, panelId];
  return { workspace: "custom", hidden };
}

/** Accepts stored JSON and always returns a usable layout. */
export function normalizeVideoEditorLayout(value: unknown): VideoEditorLayout {
  const parsed = LayoutSchema.safeParse(value);
  if (!parsed.success) return { ...DEFAULT_VIDEO_EDITOR_LAYOUT };
  const hidden = parsed.data.hidden.filter((panelId) => panelId !== "monitor");
  if (VIDEO_EDITOR_PANEL_IDS.every((panelId) => panelId === "monitor" || hidden.includes(panelId))) {
    return { ...DEFAULT_VIDEO_EDITOR_LAYOUT };
  }
  if (parsed.data.workspace !== "custom" && hidden.length === 0) {
    return getWorkspaceLayout(parsed.data.workspace as VideoEditorWorkspaceId);
  }
  return {
    workspace: parsed.data.workspace === "custom" ? "custom" : parsed.data.workspace as VideoEditorWorkspaceId,
    hidden,
  };
}

export function parseStoredVideoEditorLayout(raw: string | null): VideoEditorLayout {
  if (!raw) return { ...DEFAULT_VIDEO_EDITOR_LAYOUT };
  try {
    return normalizeVideoEditorLayout(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_VIDEO_EDITOR_LAYOUT };
  }
}

export function serializeVideoEditorLayout(layout: VideoEditorLayout): string {
  return JSON.stringify({ workspace: layout.workspace, hidden: layout.hidden });
}
