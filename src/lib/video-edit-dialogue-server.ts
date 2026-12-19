import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AudioModelPaths } from "@/lib/video-edit-dialogue";

/** Server-side model lookup. Models are optional; missing files cause a warn fallback. */
export function resolveAudioModelPaths(env: NodeJS.ProcessEnv = process.env): AudioModelPaths {
  const dir = env.VIDEO_EDITOR_ARNNDN_MODEL_DIR?.trim();
  if (!dir) return {};
  const pick = (name: string) => {
    const path = join(dir, name);
    return existsSync(path) ? path : undefined;
  };
  return {
    voice: pick("voice.rnnn") ?? pick("bd.rnnn") ?? pick("mp.rnnn") ?? pick("slr.rnnn"),
    dereverb: pick("dereverb.rnnn"),
    noise: pick("noise.rnnn"),
  };
}
