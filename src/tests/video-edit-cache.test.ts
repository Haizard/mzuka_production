import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  computeVideoEditCacheKey,
  findVideoEditCacheEntry,
  getVideoEditCacheDir,
  withVideoEditRenderCache,
} from "../lib/video-edit-cache";

let cacheDir: string;
let previousCacheDir: string | undefined;
let previousDisabled: string | undefined;

const baseKey = {
  plan: { title: "Launch", segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2 }] },
  sources: [{ key: "local://video-editor/uploads/a.mp4", mimeType: "video/mp4", sizeBytes: BigInt(2048) }],
  musicKey: null,
};

beforeEach(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), "mg-render-cache-"));
  previousCacheDir = process.env.VIDEO_EDIT_CACHE_DIR;
  previousDisabled = process.env.VIDEO_EDIT_CACHE_DISABLED;
  process.env.VIDEO_EDIT_CACHE_DIR = cacheDir;
  delete process.env.VIDEO_EDIT_CACHE_DISABLED;
});

afterEach(async () => {
  if (previousCacheDir === undefined) delete process.env.VIDEO_EDIT_CACHE_DIR;
  else process.env.VIDEO_EDIT_CACHE_DIR = previousCacheDir;
  if (previousDisabled === undefined) delete process.env.VIDEO_EDIT_CACHE_DISABLED;
  else process.env.VIDEO_EDIT_CACHE_DISABLED = previousDisabled;
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

describe("render cache", () => {
  it("keys renders deterministically and only reuses identical inputs", () => {
    const key = computeVideoEditCacheKey(baseKey);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(computeVideoEditCacheKey(structuredClone(baseKey))).toBe(key);

    expect(computeVideoEditCacheKey({ ...baseKey, plan: { ...baseKey.plan, title: "Launch 2" } })).not.toBe(key);
    expect(computeVideoEditCacheKey({ ...baseKey, musicKey: "local://video-editor/uploads/music.mp3" })).not.toBe(key);
    expect(computeVideoEditCacheKey({
      ...baseKey,
      sources: [{ ...baseKey.sources[0], sizeBytes: BigInt(4096) }],
    })).not.toBe(key);
    expect(computeVideoEditCacheKey({
      ...baseKey,
      sources: [{ ...baseKey.sources[0], key: "local://video-editor/uploads/b.mp4" }],
    })).not.toBe(key);
  });

  it("serves the second identical render from cache without re-rendering", async () => {
    const workspaceA = await mkdtemp(join(tmpdir(), "mg-render-run-"));
    const workspaceB = await mkdtemp(join(tmpdir(), "mg-render-run-"));
    try {
      const key = computeVideoEditCacheKey(baseKey);
      const firstOutput = join(workspaceA, "render.mp4");
      const secondOutput = join(workspaceB, "render.mp4");
      let renders = 0;

      const first = await withVideoEditRenderCache(key, "mp4", firstOutput, async () => {
        renders += 1;
        await writeFile(firstOutput, "encoded-bytes");
      });
      const second = await withVideoEditRenderCache(key, "mp4", secondOutput, async () => {
        renders += 1;
        await writeFile(secondOutput, "different-encode");
      });

      expect(first.hit).toBe(false);
      expect(second.hit).toBe(true);
      expect(renders).toBe(1);
      expect(await readFile(secondOutput, "utf8")).toBe("encoded-bytes");
      expect((await stat(join(getVideoEditCacheDir(), `${key}.mp4`))).size).toBeGreaterThan(0);
    } finally {
      await rm(workspaceA, { recursive: true, force: true });
      await rm(workspaceB, { recursive: true, force: true });
    }
  });

  it("keeps containers apart and ignores expired entries", async () => {
    const key = computeVideoEditCacheKey(baseKey);
    const workspace = await mkdtemp(join(tmpdir(), "mg-render-run-"));
    try {
      const output = join(workspace, "render.mov");
      await withVideoEditRenderCache(key, "mov", output, async () => {
        await writeFile(output, "prores-bytes");
      });

      expect(await findVideoEditCacheEntry(key, "mp4")).toBeNull();
      expect(await findVideoEditCacheEntry(key, "mov")).not.toBeNull();

      const cached = join(cacheDir, `${key}.mov`);
      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      await utimes(cached, eightDaysAgo, eightDaysAgo);
      expect(await findVideoEditCacheEntry(key, "mov")).toBeNull();

      let renders = 0;
      const rerun = await withVideoEditRenderCache(key, "mov", join(workspace, "again.mov"), async () => {
        renders += 1;
      });
      expect(rerun.hit).toBe(false);
      expect(renders).toBe(1);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("can be switched off for a worker", async () => {
    const key = computeVideoEditCacheKey(baseKey);
    const workspace = await mkdtemp(join(tmpdir(), "mg-render-run-"));
    try {
      const output = join(workspace, "render.mp4");
      await withVideoEditRenderCache(key, "mp4", output, async () => {
        await writeFile(output, "bytes");
      });
      expect(await findVideoEditCacheEntry(key, "mp4")).not.toBeNull();

      process.env.VIDEO_EDIT_CACHE_DISABLED = "1";
      expect(await findVideoEditCacheEntry(key, "mp4")).toBeNull();
      let renders = 0;
      const result = await withVideoEditRenderCache(key, "mp4", join(workspace, "fresh.mp4"), async () => {
        renders += 1;
      });
      expect(result.hit).toBe(false);
      expect(renders).toBe(1);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
