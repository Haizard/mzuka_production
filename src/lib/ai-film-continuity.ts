export type ContinuityRef = {
  id: string;
  kind: "keyframe" | "previous_shot_frame" | "character" | "location" | "prop";
  label: string;
};

export function buildShotReferencePlan(input: {
  keyframeAssetId?: string | null;
  previousShotOutput?: { key: string; provider: "LOCAL" | "R2" | "S3" } | null;
  characterReferenceIds: string[];
  locationReferenceIds: string[];
  propReferenceIds: string[];
  maxRefs?: number;
}): { primary: ContinuityRef | null; refs: ContinuityRef[]; needsPreviousFrameExtraction: boolean } {
  const maxRefs = Math.max(1, input.maxRefs ?? 6);
  const refs: ContinuityRef[] = [];
  const push = (ref: ContinuityRef) => {
    if (refs.some((r) => r.id === ref.id)) return;
    if (refs.length >= maxRefs) return;
    refs.push(ref);
  };

  if (input.keyframeAssetId) push({ id: `aiimage:${input.keyframeAssetId}`, kind: "keyframe", label: "Shot keyframe" });
  if (input.previousShotOutput?.key) push({ id: `prevshot:${input.previousShotOutput.provider}:${input.previousShotOutput.key}`, kind: "previous_shot_frame", label: "Previous shot continuity frame" });
  for (const id of input.characterReferenceIds) push({ id, kind: "character", label: "Character reference" });
  for (const id of input.locationReferenceIds) push({ id, kind: "location", label: "Location reference" });
  for (const id of input.propReferenceIds) push({ id, kind: "prop", label: "Prop reference" });

  const primary = refs[0] ?? null;
  return {
    primary,
    refs,
    needsPreviousFrameExtraction: refs.some((r) => r.kind === "previous_shot_frame"),
  };
}

export function buildSceneAnchorSummary(input: {
  sceneHeading: string;
  locationName?: string | null;
  previousShotEndState?: unknown;
  continuityIn?: unknown;
}) {
  return {
    sceneHeading: input.sceneHeading,
    locationName: input.locationName ?? null,
    continuityIn: input.continuityIn ?? null,
    previousShotEndState: input.previousShotEndState ?? null,
  };
}

import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

export async function extractVideoFrameToJpeg(input: {
  ffmpegPath: string;
  inputPath: string;
  outputPath: string;
  atSeconds?: number;
}): Promise<{ ok: boolean; outputPath: string; error?: string }> {
  await fs.mkdir(path.dirname(input.outputPath), { recursive: true });
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel", "error",
    ...(typeof input.atSeconds === "number" ? ["-ss", String(Math.max(0, input.atSeconds))] : ["-sseof", "-0.25"]),
    "-i", input.inputPath,
    "-frames:v", "1",
    "-q:v", "2",
    input.outputPath,
  ];
  const r = spawnSync(input.ffmpegPath, args, { encoding: "utf8", timeout: 120000 });
  if (r.error) return { ok: false, outputPath: input.outputPath, error: r.error.message };
  if (r.status !== 0) return { ok: false, outputPath: input.outputPath, error: (r.stderr || r.stdout || "").slice(-2000) };
  try {
    const st = await fs.stat(input.outputPath);
    if (!st.size) return { ok: false, outputPath: input.outputPath, error: "Extracted frame is empty" };
  } catch (e: any) {
    return { ok: false, outputPath: input.outputPath, error: e?.message || "Missing extracted frame" };
  }
  return { ok: true, outputPath: input.outputPath };
}
