import { describe, expect, it } from "vitest";
import { Readable } from "node:stream";
import {
  MEDIA_RETENTION_RULES,
  computeStorageUsage,
  decideRenderRetention,
  findDuplicateByHash,
  formatBytes,
  isOrphanStorageObject,
  sha256Stream,
} from "@/lib/media-lifecycle";

describe("Gap 11 — media lifecycle", () => {
  it("retention decision keeps approved and referenced renders", () => {
    const base = {
      status: "COMPLETED" as const,
      createdAt: new Date(Date.now() - 100 * 86400000),
      isPreview: true,
      approved: false,
      referencedByGalleryAsset: false,
      referencedByReviewLink: false,
      referencedByChildRevision: false,
    };
    expect(decideRenderRetention({ ...base, approved: true })).toMatchObject({ action: "keep", reason: "approved" });
    expect(decideRenderRetention({ ...base, referencedByGalleryAsset: true })).toMatchObject({ action: "keep" });
    expect(decideRenderRetention({ ...base, referencedByReviewLink: true })).toMatchObject({ action: "keep" });
    expect(decideRenderRetention({ ...base, referencedByChildRevision: true })).toMatchObject({ action: "keep" });
  });

  it("deletes old previews and failed/cancelled outputs when unreferenced", () => {
    const old = new Date(Date.now() - 60 * 86400000);
    expect(decideRenderRetention({
      status: "COMPLETED", createdAt: old, isPreview: true,
      approved: false, referencedByGalleryAsset: false, referencedByReviewLink: false, referencedByChildRevision: false,
    })).toMatchObject({ action: "delete" });
    expect(decideRenderRetention({
      status: "FAILED", createdAt: new Date(), isPreview: false,
      approved: false, referencedByGalleryAsset: false, referencedByReviewLink: false, referencedByChildRevision: false,
    })).toMatchObject({ action: "delete" });
    expect(decideRenderRetention({
      status: "CANCELLED", createdAt: new Date(), isPreview: false,
      approved: false, referencedByGalleryAsset: false, referencedByReviewLink: false, referencedByChildRevision: false,
    })).toMatchObject({ action: "delete" });
  });

  it("keeps recent previews and non-preview completed renders", () => {
    const recent = new Date(Date.now() - 5 * 86400000);
    expect(decideRenderRetention({
      status: "COMPLETED", createdAt: recent, isPreview: true,
      approved: false, referencedByGalleryAsset: false, referencedByReviewLink: false, referencedByChildRevision: false,
    })).toMatchObject({ action: "keep" });
    expect(decideRenderRetention({
      status: "COMPLETED", createdAt: new Date(Date.now() - 100 * 86400000), isPreview: false,
      approved: false, referencedByGalleryAsset: false, referencedByReviewLink: false, referencedByChildRevision: false,
    })).toMatchObject({ action: "keep" });
  });

  it("matches orphan objects only after the grace period", () => {
    const known = new Set(["a", "b"]);
    expect(isOrphanStorageObject({ key: "c", knownKeys: known, ageDays: 10 })).toBe(true);
    expect(isOrphanStorageObject({ key: "c", knownKeys: known, ageDays: 3 })).toBe(false);
    expect(isOrphanStorageObject({ key: "a", knownKeys: known, ageDays: 10 })).toBe(false);
    expect(isOrphanStorageObject({ key: "c", knownKeys: known, ageDays: 10, graceDays: 14 })).toBe(false);
  });

  it("finds duplicate assets by content hash", () => {
    const assets = [
      { id: "1", contentHash: "abc" },
      { id: "2", contentHash: "def" },
    ];
    expect(findDuplicateByHash(assets, "abc")?.id).toBe("1");
    expect(findDuplicateByHash(assets, "zzz")).toBeNull();
  });

  it("hashes a stream to sha256", async () => {
    const stream = Readable.from([Buffer.from("hello"), Buffer.from(" world")]);
    const hash = await sha256Stream(stream);
    expect(hash).toBe("b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9");
  });

  it("computes storage usage totals by provider", () => {
    const totals = computeStorageUsage([
      { storageProvider: "R2", sizeBytes: 1000 },
      { storageProvider: "R2", sizeBytes: 2000 },
      { storageProvider: "S3", sizeBytes: null },
    ]);
    expect(totals.assetCount).toBe(3);
    expect(totals.totalBytes).toBe(BigInt(3000));
    expect(totals.byProvider.R2).toEqual({ bytes: BigInt(3000), count: 2 });
    expect(totals.byProvider.S3).toEqual({ bytes: BigInt(0), count: 1 });
  });

  it("exposes retention defaults", () => {
    expect(MEDIA_RETENTION_RULES.dryRunByDefault).toBe(true);
    expect(MEDIA_RETENTION_RULES.orphanGraceDays).toBe(7);
  });

  it("formats bytes", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });
});
