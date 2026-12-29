import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ jobId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { jobId } = await context.params;
  const job = await prisma.aiFilmProductionJob.findFirst({
    where: { id: jobId, task: { in: ["SHOT_VIDEO", "PROCEDURAL_SCENE"] }, project: { createdById: user.id }, status: "COMPLETED" },
    select: { outputKey: true, outputStorageProvider: true },
  });
  if (!job?.outputKey || !job.outputStorageProvider) return new Response("Shot take not found.", { status: 404 });
  if (job.outputStorageProvider === "LOCAL") return streamLocalMedia(job.outputKey, "video/mp4", request.headers.get("range"), `${jobId}.mp4`);
  const url = job.outputStorageProvider === "R2"
    ? await generateR2PreviewUrl(job.outputKey)
    : await generateS3PreviewUrl(job.outputKey);
  if (!url.success || !url.previewUrl) return new Response("Shot take preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
