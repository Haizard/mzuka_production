import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, stat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Render cache for the AI video editor.
 *
 * A finished render is a pure function of the validated plan, the source
 * assets it reads and the soundtrack, so the same inputs can be served from a
 * previously rendered file instead of re-encoding. Entries live on the worker
 * host (never in the user's media library) and are disposable: a missing,
 * empty, expired or unwritable entry simply falls back to a full render.
 */

const CACHE_VERSION = 1;
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 40;

export function getVideoEditCacheDir(): string {
  const configured = process.env.VIDEO_EDIT_CACHE_DIR?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") {
    return join(process.cwd(), ".local-media", "video-editor", "cache");
  }
  return join(tmpdir(), "mg-video-render-cache");
}

function getCacheTtlMs(): number {
  const configured = Number(process.env.VIDEO_EDIT_CACHE_TTL_HOURS);
  if (Number.isFinite(configured) && configured > 0) return configured * 60 * 60 * 1000;
  return DEFAULT_TTL_MS;
}

export interface VideoEditCacheKeyInput {
  plan: unknown;
  sources: Array<{ key: string; mimeType: string; sizeBytes?: bigint | number | null }>;
  musicKey?: string | null;
}

/**
 * Serialised key material is stable because plans arrive validated (Zod output
 * order is fixed). Bump CACHE_VERSION when the renderer itself changes.
 */
export function computeVideoEditCacheKey(input: VideoEditCacheKeyInput): string {
  const payload = JSON.stringify({
    version: CACHE_VERSION,
    plan: input.plan,
    sources: input.sources.map((source) => [
      source.key,
      source.mimeType,
      source.sizeBytes === null || source.sizeBytes === undefined ? null : source.sizeBytes.toString(),
    ]),
    music: input.musicKey ?? null,
  });
  return createHash("sha256").update(payload).digest("hex");
}

function entryPath(cacheKey: string, extension: string): string {
  if (!/^[a-f0-9]{64}$/.test(cacheKey)) throw new Error("Invalid render cache key.");
  if (!/^[a-z0-9]{2,5}$/.test(extension)) throw new Error("Invalid render cache extension.");
  return join(getVideoEditCacheDir(), `${cacheKey}.${extension}`);
}

/** Returns the cached file path when a usable entry exists. */
export async function findVideoEditCacheEntry(
  cacheKey: string,
  extension: string
): Promise<string | null> {
  if (process.env.VIDEO_EDIT_CACHE_DISABLED === "1") return null;
  const path = entryPath(cacheKey, extension);
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size <= 0) return null;
    if (Date.now() - info.mtimeMs > getCacheTtlMs()) return null;
    return path;
  } catch {
    return null;
  }
}

/** Copies a finished render into the cache; failures are never fatal. */
export async function storeVideoEditCacheEntry(
  cacheKey: string,
  extension: string,
  sourcePath: string
): Promise<void> {
  if (process.env.VIDEO_EDIT_CACHE_DISABLED === "1") return;
  const path = entryPath(cacheKey, extension);
  let info;
  try {
    info = await stat(sourcePath);
  } catch {
    // Nothing was rendered; there is nothing worth caching.
    return;
  }
  if (!info.isFile() || info.size <= 0) return;
  try {
    await mkdir(getVideoEditCacheDir(), { recursive: true });
    await copyFile(sourcePath, path);
    await pruneVideoEditCache();
  } catch (error) {
    console.error("[video-edit-cache] Could not store render cache entry:", error);
  }
}

/** Keeps the newest entries and drops the rest, by modification time. */
export async function pruneVideoEditCache(maxEntries = DEFAULT_MAX_ENTRIES): Promise<void> {
  const dir = getVideoEditCacheDir();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return;
  }
  const entries = await Promise.all(names.map(async (name) => {
    try {
      const info = await stat(join(dir, name));
      return info.isFile() ? { name, mtimeMs: info.mtimeMs } : null;
    } catch {
      return null;
    }
  }));
  const files = entries.filter((entry): entry is { name: string; mtimeMs: number } => entry !== null);
  if (files.length <= maxEntries) return;
  files.sort((left, right) => right.mtimeMs - left.mtimeMs);
  await Promise.all(files.slice(maxEntries).map(async (entry) => {
    try {
      await unlink(join(dir, entry.name));
    } catch {
      // Another worker may have removed it first.
    }
  }));
}

/**
 * Runs `produce` unless an identical render is already cached. `produce` must
 * write the finished file to `outputPath`.
 */
export async function withVideoEditRenderCache(
  cacheKey: string,
  extension: string,
  outputPath: string,
  produce: () => Promise<void>
): Promise<{ hit: boolean }> {
  const cached = await findVideoEditCacheEntry(cacheKey, extension);
  if (cached) {
    try {
      await copyFile(cached, outputPath);
      return { hit: true };
    } catch (error) {
      console.error("[video-edit-cache] Could not reuse render cache entry:", error);
    }
  }

  await produce();
  await storeVideoEditCacheEntry(cacheKey, extension, outputPath);
  return { hit: false };
}
