import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ soundtrackId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { soundtrackId } = await context.params;
  const soundtrack = await prisma.aiFilmSoundtrack.findFirst({ where: { id: soundtrackId, project: { createdById: user.id } }, select: { storageKey: true, storageProvider: true, mimeType: true, name: true } });
  if (!soundtrack) return new Response("Soundtrack not found.", { status: 404 });
  if (soundtrack.storageProvider === "LOCAL") return streamLocalMedia(soundtrack.storageKey, soundtrack.mimeType, request.headers.get("range"), soundtrack.name);
  const url = soundtrack.storageProvider === "R2" ? await generateR2PreviewUrl(soundtrack.storageKey) : await generateS3PreviewUrl(soundtrack.storageKey);
  if (!url.success || !url.previewUrl) return new Response("Soundtrack preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
