import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await params;
  if (!z.string().cuid().safeParse(jobId).success) {
    return NextResponse.json({ error: "Invalid edit job." }, { status: 400 });
  }

  const job = await prisma.videoEditJob.findUnique({
    where: { id: jobId },
    select: { voiceCloneKey: true },
  });
  if (!job?.voiceCloneKey) {
    return NextResponse.json({ error: "No cloned voice audio exists for this job." }, { status: 404 });
  }

  return streamLocalMedia(
    job.voiceCloneKey,
    job.voiceCloneKey.endsWith(".wav") ? "audio/wav" : "audio/mpeg",
    request.headers.get("range"),
    "voice-clone.mp3"
  );
}
