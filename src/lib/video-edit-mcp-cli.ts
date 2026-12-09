import { createInterface } from "node:readline";
import { handleVideoEditMcpMessage } from "@/lib/video-edit-mcp";

/**
 * stdio transport for the MCP server: one JSON-RPC message per line in, one
 * JSON response per line out. Logs go to stderr so they never corrupt the
 * protocol stream.
 */
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });

lines.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message: unknown;
  try {
    message = JSON.parse(trimmed);
  } catch {
    process.stdout.write(`${JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    })}\n`);
    return;
  }
  try {
    const response = handleVideoEditMcpMessage(message as { method?: string; id?: string | number | null });
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  } catch (error) {
    process.stderr.write(`[video-edit-mcp] ${error instanceof Error ? error.message : String(error)}\n`);
    process.stdout.write(`${JSON.stringify({
      jsonrpc: "2.0",
      id: (message as { id?: string | null }).id ?? null,
      error: { code: -32603, message: "Internal error" },
    })}\n`);
  }
});

process.stderr.write("[video-edit-mcp] Ready on stdio\n");
