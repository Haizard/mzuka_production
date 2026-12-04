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
    select: {
      status: true,
      outputStorageProvider: true,
      outputKey: true,
      outputFilename: true,
    },
  });
  if (
    !job ||
    !["AWAITING_REVIEW", "APPROVED"].includes(job.status) ||
    job.outputStorageProvider !== "LOCAL" ||
    !job.outputKey ||
    !job.outputFilename
  ) {
    return NextResponse.json({ error: "Local edit preview not found." }, { status: 404 });
  }

  return streamLocalMedia(
    job.outputKey,
    "video/mp4",
    request.headers.get("range"),
    job.outputFilename
  );
}
