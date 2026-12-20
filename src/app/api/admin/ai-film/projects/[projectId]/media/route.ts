import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { projectId } = await context.params;
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId, createdById: user.id }, select: { finalOutputKey: true, finalOutputStorageProvider: true } });
  if (!project?.finalOutputKey || !project.finalOutputStorageProvider) return new Response("Film master not found.", { status: 404 });
  if (project.finalOutputStorageProvider === "LOCAL") return streamLocalMedia(project.finalOutputKey, "video/mp4", request.headers.get("range"), `${projectId}-master.mp4`);
  const url = project.finalOutputStorageProvider === "R2" ? await generateR2PreviewUrl(project.finalOutputKey) : await generateS3PreviewUrl(project.finalOutputKey);
  if (!url.success || !url.previewUrl) return new Response("Film master preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
