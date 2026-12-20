import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ shotId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { shotId } = await context.params;
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: shotId, scene: { episode: { project: { createdById: user.id } } } },
    select: { selectedOutputKey: true, selectedOutputStorageProvider: true },
  });
  if (!shot?.selectedOutputKey || !shot.selectedOutputStorageProvider) return new Response("Shot video not found.", { status: 404 });
  if (shot.selectedOutputStorageProvider === "LOCAL") return streamLocalMedia(shot.selectedOutputKey, "video/mp4", request.headers.get("range"), `${shotId}.mp4`);
  const url = shot.selectedOutputStorageProvider === "R2"
    ? await generateR2PreviewUrl(shot.selectedOutputKey)
    : await generateS3PreviewUrl(shot.selectedOutputKey);
  if (!url.success || !url.previewUrl) return new Response("Shot preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
