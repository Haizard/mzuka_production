import { readFile } from "node:fs/promises";
import {
  describeVideoEditCommandChannel,
  runVideoEditCommandChannelJson,
} from "@/lib/video-edit-command-channel";

/**
 * CLI for the JSON command channel.
 *
 * - `npm run video:commands -- --list` prints the command catalogue.
 * - `npm run video:commands -- request.json` runs a request file.
 * - `npm run video:commands` reads the request from stdin.
 */

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log("Usage: video-edit-commands [--list | --catalogue | request.json]");
    console.log("Reads a JSON request from stdin when no file is given.");
    return;
  }
  if (args.includes("--list") || args.includes("--catalogue")) {
    console.log(JSON.stringify(describeVideoEditCommandChannel(), null, 2));
    return;
  }

  const filePath = args.find((arg) => !arg.startsWith("-"));
  const json = filePath ? await readFile(filePath, "utf8") : await readStdin();
  if (!json.trim()) {
    throw new Error("No JSON request supplied. Pass a file path or pipe JSON on stdin.");
  }
  const result = runVideoEditCommandChannelJson(json);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error: unknown) => {
  console.error(`[video-edit-commands] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
