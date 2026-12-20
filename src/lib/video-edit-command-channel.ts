import { z } from "zod";
import {
  applyVideoEditCommands,
  listVideoEditCommands,
  type VideoEditCommandInvocation,
} from "@/lib/video-edit-commands";
import {
  createManualVideoEditPlan,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

/**
 * JSON control channel for the video editor.
 *
 * A caller sends one JSON object over stdin, HTTP or a tool call and gets a
 * validated plan back. The channel never touches storage, the database or the
 * renderer, so it can drive batch edits, scripts and agents through the same
 * command registry the editor uses.
 */

export const VIDEO_EDIT_CHANNEL_VERSION = 1;

export const VideoEditCommandChannelRequestSchema = z.object({
  version: z.literal(VIDEO_EDIT_CHANNEL_VERSION).optional(),
  /** Existing plan to edit. Omit it to start from a manual plan. */
  plan: z.unknown().optional(),
  /** Source clip durations in seconds, in clip order. */
  durations: z.array(z.number().finite().positive()).min(1).max(5),
  hasMusicTrack: z.boolean().optional(),
  commands: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    params: z.unknown().optional(),
  }).strict()).min(1).max(20),
}).strict();

export type VideoEditCommandChannelRequest = z.infer<typeof VideoEditCommandChannelRequestSchema>;

export interface VideoEditCommandChannelResult {
  version: number;
  applied: string[];
  plan: VideoEditPlan;
}

export function describeVideoEditCommandChannel() {
  return {
    version: VIDEO_EDIT_CHANNEL_VERSION,
    commands: listVideoEditCommands(),
  };
}

/** Runs a JSON request and returns the validated result plan. */
export function runVideoEditCommandChannel(input: unknown): VideoEditCommandChannelResult {
  const request = VideoEditCommandChannelRequestSchema.parse(input);
  const context = {
    durations: request.durations,
    hasMusicTrack: request.hasMusicTrack ?? false,
  };
  const startPlan = request.plan === undefined
    ? validateVideoEditPlan(createManualVideoEditPlan(request.durations), request.durations, {
      hasMusicTrack: context.hasMusicTrack,
    })
    : validateVideoEditPlan(request.plan, request.durations, {
      hasMusicTrack: context.hasMusicTrack,
    });

  const applied: string[] = (request.commands as VideoEditCommandInvocation[]).map((command) => command.name);
  const plan = applyVideoEditCommands(startPlan, request.commands, context);
  return { version: VIDEO_EDIT_CHANNEL_VERSION, applied, plan };
}

/** Runs a JSON text request; useful for a CLI or a JSON round trip. */
export function runVideoEditCommandChannelJson(json: string): VideoEditCommandChannelResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new Error(`Request is not valid JSON: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return runVideoEditCommandChannel(parsed);
}
