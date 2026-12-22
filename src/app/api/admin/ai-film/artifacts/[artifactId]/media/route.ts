import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ artifactId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { artifactId } = await context.params;
  const artifact = await prisma.aiFilmArtifact.findFirst({
    where: { id: artifactId, project: { createdById: user.id } },
    select: { storageKey: true, storageProvider: true, contentType: true },
  });
  if (!artifact?.storageKey || !artifact.storageProvider) return new Response("Artifact not found.", { status: 404 });
  const contentType = artifact.contentType ?? "application/octet-stream";
  if (artifact.storageProvider === "LOCAL") {
    return streamLocalMedia(artifact.storageKey, contentType, request.headers.get("range"), artifactId);
  }
  const url = artifact.storageProvider === "R2"
    ? await generateR2PreviewUrl(artifact.storageKey)
    : await generateS3PreviewUrl(artifact.storageKey);
  if (!url.success || !url.previewUrl) return new Response("Artifact preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
