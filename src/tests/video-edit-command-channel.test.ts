import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  describeVideoEditCommandChannel,
  runVideoEditCommandChannel,
  runVideoEditCommandChannelJson,
} from "@/lib/video-edit-command-channel";
import { createManualVideoEditPlan, validateVideoEditPlan } from "@/lib/video-edit-plan";

describe("video edit command channel", () => {
  it("builds a plan from durations and commands", () => {
    const result = runVideoEditCommandChannel({
      durations: [8, 3],
      commands: [
        { name: "segment.trim", params: { index: 0, startSeconds: 1, endSeconds: 4 } },
        { name: "segment.grade", params: { index: 0, grade: { contrast: 1.2 } } },
      ],
    });

    expect(result.applied).toEqual(["segment.trim", "segment.grade"]);
    expect(result.plan.segments[0]).toMatchObject({ startSeconds: 1, endSeconds: 4 });
    expect(result.plan.segments[0]?.grade?.contrast).toBe(1.2);
  });

  it("edits an existing plan and keeps its tracks", () => {
    const plan = validateVideoEditPlan({
      ...createManualVideoEditPlan([8]),
      tracks: [{
        id: "video-2",
        name: "V2",
        kind: "video",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [],
      }],
    }, [8]);

    const first = runVideoEditCommandChannel({
      durations: [8],
      plan,
      commands: [{ name: "track.syncLock", params: { trackId: "video-2", syncLock: true } }],
    });
    expect(first.plan.tracks?.[0]?.syncLock).toBe(true);

    const next = runVideoEditCommandChannel({
      durations: [8],
      plan: first.plan,
      commands: [{ name: "track.target", params: { trackId: "video-2" } }],
    });

    expect(next.plan.targeting?.videoTrackId).toBe("video-2");
    expect(next.plan.tracks?.[0]?.syncLock).toBe(true);
  });

  it("reports invalid JSON and invalid commands", () => {
    expect(() => runVideoEditCommandChannelJson("{ nope")).toThrow(/not valid JSON/);
    expect(() => runVideoEditCommandChannel({
      durations: [4],
      commands: [{ name: "segment.split", params: { timeSeconds: 99 } }],
    })).toThrow(/playhead/);
    expect(() => runVideoEditCommandChannel({ durations: [], commands: [] })).toThrow();
  });

  it("lists the command catalogue", () => {
    const catalogue = describeVideoEditCommandChannel();
    expect(catalogue.version).toBe(1);
    expect(catalogue.commands.map((command) => command.name)).toContain("trackClip.trim");
  });

  it("runs from the command line", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "mg-channel-"));
    try {
      const requestPath = join(workspace, "request.json");
      await writeFile(requestPath, JSON.stringify({
        durations: [5],
        commands: [{ name: "overlay.add", params: { text: "Hello", startSeconds: 0, endSeconds: 2 } }],
      }), "utf8");

      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn("npx", ["tsx", "src/lib/video-edit-commands-cli.ts", requestPath], {
          cwd: process.cwd(),
          stdio: ["ignore", "pipe", "pipe"],
        });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => { stdout += chunk; });
        child.stderr.on("data", (chunk: string) => { stderr += chunk; });
        child.on("error", reject);
        child.on("close", (code) => {
          if (code === 0) resolve(stdout);
          else reject(new Error(`CLI exited with ${code}: ${stderr}`));
        });
      });

      const parsed = JSON.parse(output);
      expect(parsed.applied).toEqual(["overlay.add"]);
      expect(parsed.plan.overlays[0].text).toBe("Hello");
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }, 30_000);
});
