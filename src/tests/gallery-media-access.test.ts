import { describe, expect, it } from "vitest";
import { getUnpaidGalleryPreviewKey } from "@/lib/gallery-media-access";

describe("unpaid gallery preview keys", () => {
  it("never falls back to the original video when a trailer is missing", () => {
    expect(getUnpaidGalleryPreviewKey({
      kind: "VIDEO",
      originalKey: "private/original.mp4",
      previewKey: null,
      trailerKey: null,
    })).toBeNull();
  });

  it("uses a video trailer and preserves photo preview behavior", () => {
    expect(getUnpaidGalleryPreviewKey({
      kind: "VIDEO",
      originalKey: "private/original.mp4",
      previewKey: "private/preview.mp4",
      trailerKey: "private/trailer.mp4",
    })).toBe("private/trailer.mp4");

    expect(getUnpaidGalleryPreviewKey({
      kind: "PHOTO",
      originalKey: "private/original.jpg",
      previewKey: null,
      trailerKey: null,
    })).toBe("private/original.jpg");
  });
});
