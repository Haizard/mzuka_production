import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ episodeId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { episodeId } = await context.params;
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: episodeId, project: { createdById: user.id } }, select: { outputKey: true, outputStorageProvider: true } });
  if (!episode?.outputKey || !episode.outputStorageProvider) return new Response("Episode master not found.", { status: 404 });
  if (episode.outputStorageProvider === "LOCAL") return streamLocalMedia(episode.outputKey, "video/mp4", request.headers.get("range"), `${episodeId}.mp4`);
  const url = episode.outputStorageProvider === "R2" ? await generateR2PreviewUrl(episode.outputKey) : await generateS3PreviewUrl(episode.outputKey);
  if (!url.success || !url.previewUrl) return new Response("Episode master preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
