import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { listVideoEditCommands, type VideoEditCommandInvocation } from "@/lib/video-edit-commands";
import { applyCommandsToOwnedJob } from "@/lib/video-edit-job-service";

export const runtime = "nodejs";

const CommandBodySchema = z.object({
  commands: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    params: z.unknown().optional(),
  }).strict()).min(1).max(20),
}).strict();

export async function GET() {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ commands: listVideoEditCommands() });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  let user;
  try {
    user = await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await params;
  if (!z.string().cuid().safeParse(jobId).success) {
    return NextResponse.json({ error: "Invalid edit job." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const parsedBody = CommandBodySchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Send between 1 and 20 named commands." }, { status: 400 });
  }

  try {
    const result = await applyCommandsToOwnedJob({
      jobId,
      userId: user.id,
      commands: parsedBody.data.commands as VideoEditCommandInvocation[],
    });
    return NextResponse.json({ plan: result.plan, status: result.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The command could not be applied.";
    const status = message === "Edit job not found." ? 404
      : message.includes("not waiting for plan changes") || message.includes("no plan") || message.includes("durations") ? 409
      : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
