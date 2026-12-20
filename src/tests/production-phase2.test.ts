import { describe, it, expect } from "vitest";
import { buildPublishRequest, supportedPublishPlatforms } from "@/lib/video-edit-publish";

describe("publish helper", () => {
  it("builds a request when output url exists", () => {
    const req = buildPublishRequest(
      { id: "j1", title: "My Edit", outputUrl: "https://x/y.mp4", summary: "sum", tags: ["a"] },
      "youtube"
    );
    expect(req).not.toBeNull();
    expect(req?.platform).toBe("youtube");
    expect(req?.mediaUrl).toBe("https://x/y.mp4");
    expect(req?.title).toBe("My Edit");
    expect(req?.tags).toEqual(["a"]);
  });
  it("returns null without output url", () => {
    expect(buildPublishRequest({ id: "j2" }, "tiktok")).toBeNull();
  });
  it("lists supported platforms", () => {
    expect(supportedPublishPlatforms()).toContain("instagram");
  });
});
