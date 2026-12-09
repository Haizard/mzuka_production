import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { handleVideoEditMcpMessage } from "@/lib/video-edit-mcp";

describe("video editor MCP server", () => {
  it("answers the handshake and lists tools", () => {
    const init = handleVideoEditMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(init?.result).toMatchObject({
      protocolVersion: "2024-11-05",
      serverInfo: { name: "mzuka-video-editor" },
    });

    const list = handleVideoEditMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = (list?.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((tool) => tool.name)).toEqual([
      "video_edit_list_commands",
      "video_edit_apply_commands",
    ]);
  });

  it("applies commands through a tool call", () => {
    const response = handleVideoEditMcpMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "video_edit_apply_commands",
        arguments: {
          durations: [6],
          commands: [{ name: "segment.trim", params: { index: 0, startSeconds: 1, endSeconds: 3 } }],
        },
      },
    });
    const text = (response?.result as { content: Array<{ text: string }> }).content[0]!.text;
    const payload = JSON.parse(text);
    expect(payload.applied).toEqual(["segment.trim"]);
    expect(payload.plan.segments[0]).toMatchObject({ startSeconds: 1, endSeconds: 3 });
  });

  it("returns tool errors inside the result and rejects bad methods", () => {
    const failed = handleVideoEditMcpMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "video_edit_apply_commands", arguments: { durations: [], commands: [] } },
    });
    expect((failed?.result as { isError?: boolean }).isError).toBe(true);

    const unknown = handleVideoEditMcpMessage({ jsonrpc: "2.0", id: 5, method: "tools/nope" });
    expect(unknown?.error?.code).toBe(-32601);
    expect(handleVideoEditMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
  });

  it("speaks JSON-RPC over stdio", async () => {
    const responses = await new Promise<string[]>((resolve, reject) => {
      const child = spawn("npx", ["tsx", "src/lib/video-edit-mcp-cli.ts"], {
        cwd: process.cwd(),
        stdio: ["pipe", "pipe", "pipe"],
      });
      const received: string[] = [];
      let buffer = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        buffer += chunk;
        const parts = buffer.split("\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) if (part.trim()) received.push(part);
        if (received.length >= 2) {
          child.kill();
          resolve(received);
        }
      });
      child.on("error", reject);
      child.on("close", () => resolve(received));
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" })}\n`);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);
    });

    expect(responses).toHaveLength(2);
    expect(JSON.parse(responses[0]!).result.serverInfo.name).toBe("mzuka-video-editor");
    expect(JSON.parse(responses[1]!).result.tools).toHaveLength(2);
  }, 30_000);
});
