import { Readable } from "node:stream";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createLocalMediaKey,
  copyLocalMediaToFile,
  getLocalMediaPath,
  getVideoEditStorageProvider,
  streamLocalMedia,
  writeLocalMediaStream,
} from "@/lib/video-editor-storage";

describe("video editor local storage", () => {
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    VERCEL: process.env.VERCEL,
    VIDEO_EDIT_STORAGE_PROVIDER: process.env.VIDEO_EDIT_STORAGE_PROVIDER,
    CLOUDFLARE_S3_API_ENDPOINT: process.env.CLOUDFLARE_S3_API_ENDPOINT,
    CLOUDFLARE_R2_BUCKET: process.env.CLOUDFLARE_R2_BUCKET,
    CLOUDFLARE_ACCESS_KEY_ID: process.env.CLOUDFLARE_ACCESS_KEY_ID,
    CLOUDFLARE_SECRET_ACCESS_KEY: process.env.CLOUDFLARE_SECRET_ACCESS_KEY,
    CLOUDFLARE_SECRECT_ACCESS_KEY: process.env.CLOUDFLARE_SECRECT_ACCESS_KEY,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("writes bounded media under the ignored root and supports byte ranges", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "mg-local-media-test-"));
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(workspace);
    const key = createLocalMediaKey("uploads", "sample.source");
    try {
      const bytesWritten = await writeLocalMediaStream(
        key,
        Readable.from([Buffer.from("0123456789")]),
        10
      );
      expect(bytesWritten).toBe(10);
      expect(await readFile(getLocalMediaPath(key), "utf8")).toBe("0123456789");

      const response = await streamLocalMedia(key, "video/mp4", "bytes=2-5", "sample.mp4");
      expect(response.status).toBe(206);
      expect(response.headers.get("content-range")).toBe("bytes 2-5/10");
      expect(await response.text()).toBe("2345");

      const oversizedKey = createLocalMediaKey("uploads", "oversized.source");
      await expect(writeLocalMediaStream(
        oversizedKey,
        Readable.from([Buffer.from("too large")]),
        4
      )).rejects.toThrow(/size limit/);
      await expect(readFile(getLocalMediaPath(oversizedKey))).rejects.toMatchObject({ code: "ENOENT" });

      await expect(writeLocalMediaStream(
        key,
        Readable.from([Buffer.from("replacement")]),
        100
      )).rejects.toMatchObject({ code: "EEXIST" });
      expect(await readFile(getLocalMediaPath(key), "utf8")).toBe("0123456789");
    } finally {
      cwdSpy.mockRestore();
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("rejects unsafe keys and refuses local storage in production", () => {
    delete process.env.VIDEO_EDIT_STORAGE_PROVIDER;
    delete process.env.VERCEL;
    expect(() => getLocalMediaPath("local://video-editor/uploads/../secret")).toThrow(/Invalid local media key/);
    expect(() => createLocalMediaKey("outputs", "../secret.mp4")).toThrow(/Invalid local media filename/);

    process.env.NODE_ENV = "production";
    expect(getVideoEditStorageProvider()).toBe("R2");
    expect(() => getLocalMediaPath("local://video-editor/uploads/clip.mp4")).toThrow(/disabled in production/);
  });

  it("reports missing local sources cleanly and handles source stream errors without crashing", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "mg-local-media-missing-test-"));
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(workspace);
    try {
      const missingKey = createLocalMediaKey("uploads", "missing.source");
      await expect(copyLocalMediaToFile(missingKey, join(workspace, "staged.mp4"), 1_000_000))
        .rejects.toThrow(/source file is missing.*Upload the video again/i);

      const brokenKey = createLocalMediaKey("uploads", "broken.source");
      const brokenSource = new Readable({ read() { this.destroy(Object.assign(new Error("source disappeared"), { code: "ENOENT" })); } });
      await expect(writeLocalMediaStream(brokenKey, brokenSource, 1_000_000))
        .rejects.toMatchObject({ code: "ENOENT" });
      await expect(readFile(getLocalMediaPath(brokenKey))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      cwdSpy.mockRestore();
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("uses direct R2 uploads on Vercel even when local storage was selected", () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL = "1";
    process.env.VIDEO_EDIT_STORAGE_PROVIDER = "local";
    process.env.CLOUDFLARE_S3_API_ENDPOINT = "https://account.r2.cloudflarestorage.com";
    process.env.CLOUDFLARE_R2_BUCKET = "test-bucket";
    process.env.CLOUDFLARE_ACCESS_KEY_ID = "test-access-key";
    process.env.CLOUDFLARE_SECRET_ACCESS_KEY = "test-secret-key";
    expect(getVideoEditStorageProvider()).toBe("R2");
  });

  it("refuses Vercel local uploads when R2 is not configured", () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL = "1";
    process.env.VIDEO_EDIT_STORAGE_PROVIDER = "local";
    delete process.env.CLOUDFLARE_S3_API_ENDPOINT;
    delete process.env.CLOUDFLARE_R2_BUCKET;
    delete process.env.CLOUDFLARE_ACCESS_KEY_ID;
    delete process.env.CLOUDFLARE_SECRET_ACCESS_KEY;
    delete process.env.CLOUDFLARE_SECRECT_ACCESS_KEY;
    expect(() => getVideoEditStorageProvider()).toThrow(/Local video storage cannot persist uploads on Vercel/);
  });
});
