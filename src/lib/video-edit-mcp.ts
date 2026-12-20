import { z } from "zod";
import {
  describeVideoEditCommandChannel,
  runVideoEditCommandChannel,
} from "@/lib/video-edit-command-channel";
import { applyVideoEditCommands, type VideoEditCommandInvocation } from "@/lib/video-edit-commands";
import { validateVideoEditPlan } from "@/lib/video-edit-plan";
import { buildVideoProviderCapabilityReport } from "@/lib/video-ai-capabilities";
import { getGeminiApiKeyStatus } from "@/lib/gemini-credentials";
import { prisma } from "@/lib/db";

/**
 * Model Context Protocol server for the video editor.
 *
 * It speaks JSON-RPC 2.0 over stdio and exposes the command registry as MCP
 * tools. It also exposes local DB-backed job tools for operators running the
 * server in a trusted local environment (no web session; DB access is the trust
 * boundary). Transport concerns live in the CLI entry.
 */

export const VIDEO_EDIT_MCP_PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "video_edit_list_commands",
    description: "List every editing command with its JSON parameter schema.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "video_edit_apply_commands",
    description:
      "Apply 1 to 20 editing commands to a plan and return the validated plan. " +
      "Omit plan to start from a manual cut of the supplied source durations.",
    inputSchema: {
      type: "object",
      properties: {
        durations: { type: "array", items: { type: "number" }, minItems: 1, maxItems: 5, description: "Source clip durations in seconds, in clip order." },
        commands: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", properties: { name: { type: "string" }, params: { type: "object" } }, required: ["name"] } },
        plan: { type: "object", description: "Optional existing plan to edit." },
        hasMusicTrack: { type: "boolean" },
      },
      required: ["durations", "commands"],
    },
  },
  {
    name: "video_edit_get_capability_report",
    description: "Return the free/local video AI capability report (no jobs, no AI calls, no credits).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "video_edit_get_job_plan",
    description: "Read a video edit job's plan and source durations from the local database (trusted local operator tool).",
    inputSchema: { type: "object", properties: { jobId: { type: "string", description: "VideoEditJob CUID" } }, required: ["jobId"], additionalProperties: false },
  },
  {
    name: "video_edit_apply_commands_to_job",
    description: "Apply commands to a real video edit job plan and persist the validated result to the local DB (trusted local operator tool).",
    inputSchema: {
      type: "object",
      properties: {
        jobId: { type: "string", description: "VideoEditJob CUID" },
        commands: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", properties: { name: { type: "string" }, params: { type: "object" } }, required: ["name"] } },
      },
      required: ["jobId", "commands"],
      additionalProperties: false,
    },
  },
] as const;

interface McpRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
}

export interface McpResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

function toolContent(value: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

async function getCapabilityReport() {
  const gemini = await getGeminiApiKeyStatus().catch(() => ({ configured: false, source: "none" as const }));
  return buildVideoProviderCapabilityReport(process.env, { geminiConfigured: gemini.configured, geminiSource: gemini.source });
}

async function getJobPlan(jobId: string) {
  const id = z.string().cuid().parse(jobId);
  const job = await prisma.videoEditJob.findUnique({ where: { id }, select: { id: true, status: true, plan: true, sourceDurations: true, musicKey: true, prompt: true, galleryId: true } });
  if (!job) throw new Error("Edit job not found.");
  return { jobId: job.id, status: job.status, prompt: job.prompt, galleryId: job.galleryId, hasMusicTrack: Boolean(job.musicKey), sourceDurations: job.sourceDurations, plan: job.plan };
}

async function applyCommandsToJob(jobId: string, commands: VideoEditCommandInvocation[]) {
  const id = z.string().cuid().parse(jobId);
  const job = await prisma.videoEditJob.findUnique({ where: { id }, select: { id: true, status: true, plan: true, sourceDurations: true, musicKey: true } });
  if (!job) throw new Error("Edit job not found.");
  if (!["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW"].includes(job.status)) throw new Error("This edit is not waiting for plan changes right now.");
  if (!job.plan) throw new Error("This edit has no plan yet.");
  const durations = z.array(z.number().finite().positive()).min(1).max(5).parse(job.sourceDurations);
  const currentPlan = validateVideoEditPlan(job.plan, durations, { hasMusicTrack: Boolean(job.musicKey) });
  const nextPlan = applyVideoEditCommands(currentPlan, commands, { durations, hasMusicTrack: Boolean(job.musicKey) });
  await prisma.videoEditJob.update({ where: { id }, data: { plan: nextPlan, ...(job.status === "AWAITING_REVIEW" ? { status: "AWAITING_PLAN_REVIEW", progress: 45, error: null } : {}) } });
  return { jobId: id, status: job.status === "AWAITING_REVIEW" ? "AWAITING_PLAN_REVIEW" : job.status, plan: nextPlan };
}

/** Handles one JSON-RPC message and returns the response, or null for notifications. */
export async function handleVideoEditMcpMessage(message: McpRequest): Promise<McpResponse | null> {
  const id = message.id ?? null;
  if (message.method?.startsWith("notifications/")) return null;

  switch (message.method) {
    case "initialize":
      return { jsonrpc: "2.0", id, result: { protocolVersion: VIDEO_EDIT_MCP_PROTOCOL_VERSION, serverInfo: { name: "mzuka-video-editor", version: "1.0.0" }, capabilities: { tools: {} } } };
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      const params = (message.params ?? {}) as { name?: string; arguments?: unknown };
      try {
        if (params.name === "video_edit_list_commands") return { jsonrpc: "2.0", id, result: toolContent(describeVideoEditCommandChannel()) };
        if (params.name === "video_edit_apply_commands") return { jsonrpc: "2.0", id, result: toolContent(runVideoEditCommandChannel(params.arguments ?? {})) };
        if (params.name === "video_edit_get_capability_report") return { jsonrpc: "2.0", id, result: toolContent(await getCapabilityReport()) };
        if (params.name === "video_edit_get_job_plan") {
          const args = (params.arguments ?? {}) as { jobId?: string };
          return { jsonrpc: "2.0", id, result: toolContent(await getJobPlan(String(args.jobId ?? ""))) };
        }
        if (params.name === "video_edit_apply_commands_to_job") {
          const args = (params.arguments ?? {}) as { jobId?: string; commands?: VideoEditCommandInvocation[] };
          return { jsonrpc: "2.0", id, result: toolContent(await applyCommandsToJob(String(args.jobId ?? ""), (args.commands ?? []) as VideoEditCommandInvocation[])) };
        }
      } catch (error) {
        return { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "The tool call failed." }] } };
      }
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool ${params.name ?? ""}.` } };
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method ${message.method ?? ""}.` } };
  }
}
