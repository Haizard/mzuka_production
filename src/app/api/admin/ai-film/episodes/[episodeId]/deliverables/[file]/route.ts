import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ episodeId: string; file: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { episodeId, file } = await context.params;
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: episodeId, project: { createdById: user.id } }, select: { title: true, deliveryOutputKey: true, deliveryStorageProvider: true, subtitleSrtKey: true, subtitleVttKey: true, subtitleStorageProvider: true, deliveryManifest: true } });
  if (!episode) return new Response("Episode not found.", { status: 404 });
  if (file === "manifest.json") {
    if (!episode.deliveryManifest) return new Response("Delivery manifest not found.", { status: 404 });
    return NextResponse.json(episode.deliveryManifest, { headers: { "Content-Disposition": `attachment; filename="${episodeId}-delivery-manifest.json"`, "Cache-Control": "private, no-store" } });
  }
  const deliverable = file === "video.mp4"
    ? { key: episode.deliveryOutputKey, provider: episode.deliveryStorageProvider, contentType: "video/mp4", filename: `${episodeId}-delivery.mp4` }
    : file === "subtitles.srt"
      ? { key: episode.subtitleSrtKey, provider: episode.subtitleStorageProvider, contentType: "application/x-subrip", filename: `${episodeId}.srt` }
      : file === "subtitles.vtt"
        ? { key: episode.subtitleVttKey, provider: episode.subtitleStorageProvider, contentType: "text/vtt", filename: `${episodeId}.vtt` }
        : null;
  if (!deliverable || !deliverable.key || !deliverable.provider) return new Response("Deliverable not found.", { status: 404 });
  if (deliverable.provider === "LOCAL") return streamLocalMedia(deliverable.key, deliverable.contentType, request.headers.get("range"), deliverable.filename);
  const url = deliverable.provider === "R2" ? await generateR2PreviewUrl(deliverable.key) : await generateS3PreviewUrl(deliverable.key);
  if (!url.success || !url.previewUrl) return new Response("Deliverable preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
