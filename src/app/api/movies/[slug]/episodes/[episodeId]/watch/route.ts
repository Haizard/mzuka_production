import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";
import { generateS3PreviewUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

interface RouteProps { params: Promise<{ slug: string; episodeId: string }> }

export async function GET(request: NextRequest, { params }: RouteProps) {
  const { slug, episodeId } = await params;
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: episodeId, publicStatus: "PUBLISHED", project: { publicSlug: slug, publicStatus: "PUBLISHED" } },
    select: { deliveryOutputKey: true, deliveryStorageProvider: true, title: true, episodeNumber: true },
  });
  if (!episode?.deliveryOutputKey || !episode.deliveryStorageProvider) return new Response("This episode is not ready to watch.", { status: 404 });
  const filename = `episode-${episode.episodeNumber}-${episode.title}.mp4`;
  if (episode.deliveryStorageProvider === "LOCAL") return streamLocalMedia(episode.deliveryOutputKey, "video/mp4", request.headers.get("range"), filename);
  const signed = episode.deliveryStorageProvider === "R2" ? await generateR2PreviewUrl(episode.deliveryOutputKey) : await generateS3PreviewUrl(episode.deliveryOutputKey);
  if (!signed.success || !signed.previewUrl) return NextResponse.json({ error: signed.error ?? "Could not prepare playback." }, { status: 503 });
  return NextResponse.redirect(signed.previewUrl, 307);
}
