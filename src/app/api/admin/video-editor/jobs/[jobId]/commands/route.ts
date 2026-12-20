import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import {
  applyVideoEditCommands,
  listVideoEditCommands,
  type VideoEditCommandInvocation,
} from "@/lib/video-edit-commands";
import { validateVideoEditPlan } from "@/lib/video-edit-plan";

export const runtime = "nodejs";

const EDITABLE_STATUSES = ["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW"] as const;

const CommandBodySchema = z.object({
  commands: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    params: z.unknown().optional(),
  }).strict()).min(1).max(20),
}).strict();

/** Catalogue of every editing command, for scripts and automation clients. */
export async function GET() {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ commands: listVideoEditCommands() });
}

/** Applies one or more editing commands to a job's current plan. */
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

  const job = await prisma.videoEditJob.findFirst({
    where: { id: jobId, createdById: user.id },
    select: {
      status: true,
      plan: true,
      sourceDurations: true,
      musicKey: true,
    },
  });
  if (!job) {
    return NextResponse.json({ error: "Edit job not found." }, { status: 404 });
  }
  if (!EDITABLE_STATUSES.includes(job.status as (typeof EDITABLE_STATUSES)[number])) {
    return NextResponse.json(
      { error: "This edit is not waiting for plan changes right now." },
      { status: 409 }
    );
  }
  if (!job.plan) {
    return NextResponse.json({ error: "This edit has no plan yet." }, { status: 409 });
  }

  const durations = z.array(z.number().finite().positive()).min(1).max(5)
    .safeParse(job.sourceDurations);
  if (!durations.success) {
    return NextResponse.json({ error: "This edit has no source clip durations." }, { status: 409 });
  }

  const hasMusicTrack = Boolean(job.musicKey);
  let currentPlan;
  try {
    currentPlan = validateVideoEditPlan(job.plan, durations.data, { hasMusicTrack });
  } catch {
    return NextResponse.json({ error: "The stored plan is invalid; reopen the edit." }, { status: 409 });
  }

  let nextPlan;
  try {
    nextPlan = applyVideoEditCommands(
      currentPlan,
      parsedBody.data.commands as VideoEditCommandInvocation[],
      { durations: durations.data, hasMusicTrack }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The command could not be applied." },
      { status: 400 }
    );
  }

  await prisma.videoEditJob.update({
    where: { id: jobId },
    data: {
      plan: nextPlan,
      // If a rendered review is being edited, move it back to plan review so the new cut is explicitly re-approved.
      ...(job.status === "AWAITING_REVIEW" ? { status: "AWAITING_PLAN_REVIEW", progress: 45, error: null } : {}),
    },
  });
  return NextResponse.json({ plan: nextPlan, status: job.status === "AWAITING_REVIEW" ? "AWAITING_PLAN_REVIEW" : job.status });
}
