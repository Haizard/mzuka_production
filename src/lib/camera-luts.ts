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

/** Map every manifest LUT id to an existing local file path. Missing files are skipped. */
export function getCameraLutPaths(baseDir = CAMERA_LUT_DIR): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const entry of loadCameraLutManifest(baseDir)) {
    const path = join(baseDir, entry.file);
    if (existsSync(path)) paths[entry.id] = path;
  }
  return paths;
}
