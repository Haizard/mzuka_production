import {
  describeVideoEditCommandChannel,
  runVideoEditCommandChannel,
} from "@/lib/video-edit-command-channel";

/**
 * Model Context Protocol server for the video editor.
 *
 * It speaks JSON-RPC 2.0 over stdio and exposes the command registry as MCP
 * tools, so an external agent can inspect and edit a plan with the same rules
 * the editor uses. Transport concerns live in the CLI entry; this module only
 * maps messages to results.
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
        durations: {
          type: "array",
          items: { type: "number" },
          minItems: 1,
          maxItems: 5,
          description: "Source clip durations in seconds, in clip order.",
        },
        commands: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              params: { type: "object" },
            },
            required: ["name"],
          },
        },
        plan: { type: "object", description: "Optional existing plan to edit." },
        hasMusicTrack: { type: "boolean" },
      },
      required: ["durations", "commands"],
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
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  };
}

/** Handles one JSON-RPC message and returns the response, or null for notifications. */
export function handleVideoEditMcpMessage(message: McpRequest): McpResponse | null {
  const id = message.id ?? null;
  if (message.method?.startsWith("notifications/")) return null;

  switch (message.method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: VIDEO_EDIT_MCP_PROTOCOL_VERSION,
          serverInfo: { name: "mzuka-video-editor", version: "1.0.0" },
          capabilities: { tools: {} },
        },
      };
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      const params = (message.params ?? {}) as { name?: string; arguments?: unknown };
      if (params.name === "video_edit_list_commands") {
        return { jsonrpc: "2.0", id, result: toolContent(describeVideoEditCommandChannel()) };
      }
      if (params.name === "video_edit_apply_commands") {
        try {
          const result = runVideoEditCommandChannel(params.arguments ?? {});
          return { jsonrpc: "2.0", id, result: toolContent(result) };
        } catch (error) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [{
                type: "text",
                text: error instanceof Error ? error.message : "The command run failed.",
              }],
            },
          };
        }
      }
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool ${params.name ?? ""}.` } };
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method ${message.method ?? ""}.` } };
  }
}
