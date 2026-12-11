import { Readable } from "node:stream";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createLocalMediaKey,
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

  it("blocks local media storage on Vercel production to prevent proxy uploads", () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL = "1";
    process.env.VIDEO_EDIT_STORAGE_PROVIDER = "local";
    expect(() => getVideoEditStorageProvider()).toThrow(/Set VIDEO_EDIT_STORAGE_PROVIDER=r2/);
  });
});
