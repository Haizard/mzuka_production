import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import sharp from "sharp";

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

export async function composeReferenceSheet(input: {
  images: Array<{ bytes: Buffer; label: string }>;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = input.width ?? 1280;
  const height = input.height ?? 720;
  const images = input.images.filter((i) => i.bytes?.length).slice(0, 4);
  if (images.length === 0) throw new Error("No reference images provided");
  if (images.length === 1) {
    return sharp(images[0].bytes).resize(width, height, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer();
  }

  const bg = { create: { width, height, channels: 3 as const, background: { r: 16, g: 16, b: 16 } } };
  const slots = images.length === 2
    ? [
        { left: 0, top: 0, width: Math.floor(width * 0.62), height },
        { left: Math.floor(width * 0.62), top: 0, width: width - Math.floor(width * 0.62), height },
      ]
    : images.length === 3
    ? [
        { left: 0, top: 0, width: Math.floor(width * 0.62), height },
        { left: Math.floor(width * 0.62), top: 0, width: width - Math.floor(width * 0.62), height: Math.floor(height / 2) },
        { left: Math.floor(width * 0.62), top: Math.floor(height / 2), width: width - Math.floor(width * 0.62), height: height - Math.floor(height / 2) },
      ]
    : [
        { left: 0, top: 0, width: Math.floor(width * 0.62), height },
        { left: Math.floor(width * 0.62), top: 0, width: width - Math.floor(width * 0.62), height: Math.floor(height / 3) },
        { left: Math.floor(width * 0.62), top: Math.floor(height / 3), width: width - Math.floor(width * 0.62), height: Math.floor(height / 3) },
        { left: Math.floor(width * 0.62), top: Math.floor((height / 3) * 2), width: width - Math.floor(width * 0.62), height: height - Math.floor((height / 3) * 2) },
      ];

  const overlays = [] as Array<{ input: Buffer; left: number; top: number }>;
  for (let i = 0; i < images.length; i++) {
    const slot = slots[i]!;
    const buf = await sharp(images[i]!.bytes).resize(slot.width, slot.height, { fit: "cover", position: "attention" }).jpeg({ quality: 88 }).toBuffer();
    overlays.push({ input: buf, left: slot.left, top: slot.top });
  }
  return sharp(bg).composite(overlays).jpeg({ quality: 88 }).toBuffer();
}
