import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * Server-side camera LUT manifest. The renderer is the only caller that turns
 * a LUT id into a file path; AI output and client plans only ever carry ids.
 */

export const CameraLutEntrySchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  camera: z.string().trim().min(1).max(120),
  logMode: z.string().trim().min(1).max(40),
  gamut: z.enum(["rec709", "dci_p3", "rec2020"]),
  kind: z.enum(["log_conversion", "look"]),
  file: z.string().trim().min(1).max(200).regex(/^[a-zA-Z0-9._-]+$/, "LUT file must be a plain file name."),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  license: z.string().trim().min(1).max(400),
  source: z.string().trim().min(1).max(400).optional(),
}).strict();

export const CameraLutManifestSchema = z.object({
  schemaVersion: z.number().int().min(1).max(99),
  generatedBy: z.string().trim().min(1).max(200).optional(),
  luts: z.array(CameraLutEntrySchema).min(1),
}).strict();

export type CameraLutEntry = z.infer<typeof CameraLutEntrySchema>;

export const CAMERA_LUT_DIR = join(process.cwd(), "assets", "luts");

/** Read and validate the manifest. Returns an empty list if the file is missing or invalid. */
export function loadCameraLutManifest(baseDir = CAMERA_LUT_DIR): CameraLutEntry[] {
  try {
    const raw = readFileSync(join(baseDir, "manifest.json"), "utf8");
    const parsed = CameraLutManifestSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      console.warn("[camera-luts] Invalid manifest; LUT filters are disabled.", parsed.error.message);
      return [];
    }
    const ids = parsed.data.luts.map((entry) => entry.id);
    if (new Set(ids).size !== ids.length) {
      console.warn("[camera-luts] Manifest has duplicate LUT ids; LUT filters are disabled.");
      return [];
    }
    return parsed.data.luts;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.warn("[camera-luts] Could not read LUT manifest:", error);
    }
    return [];
  }
}

export interface CameraLutIssue {
  id: string;
  file: string;
  reason: string;
}

export interface CameraLutLibrary {
  luts: CameraLutEntry[];
  /** Only LUT ids whose file exists and matches the manifest sha256. */
  paths: Record<string, string>;
  issues: CameraLutIssue[];
}

/**
 * Load the manifest and verify each LUT file against its recorded sha256.
 * A missing or changed file blocks that LUT only and becomes an issue; the
 * other LUTs stay usable.
 */
export function loadCameraLutLibrary(baseDir = CAMERA_LUT_DIR): CameraLutLibrary {
  const luts = loadCameraLutManifest(baseDir);
  const paths: Record<string, string> = {};
  const issues: CameraLutIssue[] = [];
  for (const entry of luts) {
    const path = join(baseDir, entry.file);
    if (!existsSync(path)) {
      issues.push({ id: entry.id, file: entry.file, reason: "LUT file is missing." });
      continue;
    }
    let actual: string;
    try {
      actual = createHash("sha256").update(readFileSync(path)).digest("hex");
    } catch {
      issues.push({ id: entry.id, file: entry.file, reason: "LUT file could not be read." });
      continue;
    }
    if (actual !== entry.sha256) {
      issues.push({ id: entry.id, file: entry.file, reason: "LUT checksum mismatch; the file changed or is corrupt." });
      continue;
    }
    paths[entry.id] = path;
  }
  return { luts, paths, issues };
}

/** Map every verified manifest LUT id to its local file path. Bad files are skipped. */
export function getCameraLutPaths(baseDir = CAMERA_LUT_DIR): Record<string, string> {
  return loadCameraLutLibrary(baseDir).paths;
}
