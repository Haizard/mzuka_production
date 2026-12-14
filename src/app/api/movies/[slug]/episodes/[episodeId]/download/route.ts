import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generateR2DownloadUrl } from "@/lib/r2";
import { generatePresignedDownloadUrl } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const dynamic = "force-dynamic";

interface RouteProps { params: Promise<{ slug: string; episodeId: string }> }

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug, episodeId } = await params;
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: episodeId, publicStatus: "PUBLISHED", publicDownloadEnabled: true, project: { publicSlug: slug, publicStatus: "PUBLISHED" } }, select: { deliveryOutputKey: true, deliveryStorageProvider: true, title: true, episodeNumber: true } });
  if (!episode?.deliveryOutputKey || !episode.deliveryStorageProvider) return NextResponse.json({ error: "This episode is not available for download." }, { status: 404 });
  if (episode.deliveryStorageProvider === "LOCAL") return streamLocalMedia(episode.deliveryOutputKey, "video/mp4", null, `episode-${episode.episodeNumber}-${episode.title}.mp4`);
  const signed = episode.deliveryStorageProvider === "R2" ? await generateR2DownloadUrl(episode.deliveryOutputKey, 3600) : await generatePresignedDownloadUrl(episode.deliveryOutputKey, 3600);
  if (!signed.success || !signed.url) return NextResponse.json({ error: signed.error ?? "Could not prepare the download." }, { status: 503 });
  return NextResponse.redirect(signed.url);
}
