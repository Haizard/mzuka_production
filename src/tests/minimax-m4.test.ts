import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getMinimaxM4BaseUrl,
  getMinimaxM4Model,
  getMinimaxFilmTextModel,
  ProceduralSceneBundleSchema,
} from "@/lib/minimax-m4";

afterEach(() => vi.unstubAllEnvs());

describe("MiniMax M4 procedural provider", () => {
  it("uses official MiniMax Anthropic defaults", () => {
    vi.stubEnv("MINIMAX_API_BASE_URL", "");
    vi.stubEnv("MINIMAX_M4_MODEL_ID", "");
    expect(getMinimaxM4BaseUrl()).toBe("https://api.minimax.io/anthropic");
    expect(getMinimaxM4Model()).toBe("MiniMax-M4");
  });

  it("removes quotes preserved by Docker env files from the API base URL", () => {
    vi.stubEnv("MINIMAX_API_BASE_URL", '"https://api.minimax.io/anthropic"');
    expect(getMinimaxM4BaseUrl()).toBe("https://api.minimax.io/anthropic");
  });

  it("removes quotes preserved by Docker env files from the model ID", () => {
    vi.stubEnv("MINIMAX_M4_MODEL_ID", '"MiniMax-M4"');
    expect(getMinimaxM4Model()).toBe("MiniMax-M4");
  });

  it("uses M3.1 Flash for episode work and allows task-specific model overrides", () => {
    vi.stubEnv("MINIMAX_FILM_EPISODE_MODEL_ID", "");
    vi.stubEnv("MINIMAX_FILM_STORY_MODEL_ID", "");
    vi.stubEnv("MINIMAX_FILM_PROCEDURAL_MODEL_ID", "");
    expect(getMinimaxFilmTextModel("episode")).toBe("MiniMax-M3.1-Flash");
    expect(getMinimaxFilmTextModel("procedural")).toBe("MiniMax-M3.1-Flash");
    expect(getMinimaxFilmTextModel("story")).toBe("MiniMax-M4");
    vi.stubEnv("MINIMAX_FILM_EPISODE_MODEL_ID", '"MiniMax-M4"');
    expect(getMinimaxFilmTextModel("episode")).toBe("MiniMax-M4");
  });

  it("accepts a bounded Three.js scene bundle", () => {
    const parsed = ProceduralSceneBundleSchema.safeParse({
      name: "Product orbit",
      durationSeconds: 5,
      fps: 24,
      width: 1280,
      height: 720,
      entrypoint: "scene.js",
      files: {
        "scene.js": "export function createProceduralScene({THREE,canvas,width,height,fps,seed}) { const scene = new THREE.Scene(); return { renderFrame(frame) {} }; }",
      },
      assets: [],
      manifest: {
        renderer: "three",
        quality: "preview",
        deterministicSeed: 42,
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects non-24fps and oversized bundles", () => {
    const base = {
      name: "Invalid scene",
      durationSeconds: 5,
      fps: 30,
      width: 1280,
      height: 720,
      entrypoint: "scene.js",
      files: { "scene.js": "return;" },
      assets: [],
      manifest: { renderer: "three", quality: "preview", deterministicSeed: 1 },
    };
    expect(ProceduralSceneBundleSchema.safeParse(base).success).toBe(false);
  });
});
