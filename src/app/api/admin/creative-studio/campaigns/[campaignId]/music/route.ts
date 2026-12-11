import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { buildS3Key, uploadBufferToS3 } from "@/lib/s3";
import { uploadBufferToR2 } from "@/lib/r2";
import { createLocalMediaKey, getVideoEditStorageProvider, copyFileToLocalMedia } from "@/lib/video-editor-storage";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const AUDIO_TYPES: Record<string, string> = {
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg",
};
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;

export async function PUT(request: NextRequest, { params }: { params: Promise<{ campaignId: string }> }) {
  let user;
  try { user = await requireAdminAccess("/admin/creative-studio"); }
  catch { return NextResponse.json({ error: "Unauthorized." }, { status: 401 }); }
  const { campaignId } = await params;
  const campaign = await prisma.socialVideoCampaign.findUnique({ where: { id: campaignId }, include: { gallery: { select: { bookingId: true } } } });
  if (!campaign || (campaign.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
  const form = await request.formData();
  const file = form.get("music");
  if (!(file instanceof File)) return NextResponse.json({ error: "Select an audio file." }, { status: 400 });
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimeType = AUDIO_TYPES[extension];
  if (!mimeType || file.size <= 0 || file.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: "Choose an MP3, WAV, M4A, AAC, or OGG file under 100 MB." }, { status: 415 });
  if (campaign.voiceoverKey || (Array.isArray(campaign.videoEditJobIds) && campaign.videoEditJobIds.length > 0)) return NextResponse.json({ error: "Campaign audio is already being mixed. Upload the music bed when you create the campaign." }, { status: 409 });
  const provider = getVideoEditStorageProvider();
  const safeFilename = `social-campaign-${campaign.id}-music.${extension}`;
  const key = provider === "LOCAL" ? createLocalMediaKey("outputs", safeFilename) : buildS3Key(campaign.gallery.bookingId, "edited", safeFilename);
  const bytes = Buffer.from(await file.arrayBuffer());
  const tempDir = await mkdtemp(join(tmpdir(), "mg-social-music-"));
  try {
    if (provider === "R2") await uploadBufferToR2(key, bytes, mimeType);
    else if (provider === "S3") await uploadBufferToS3(key, bytes, mimeType);
    else {
      const tempPath = join(tempDir, safeFilename);
      await writeFile(tempPath, bytes, { flag: "wx" });
      await copyFileToLocalMedia(tempPath, key, MAX_AUDIO_BYTES);
    }
    await prisma.socialVideoCampaign.update({ where: { id: campaign.id }, data: {
      backgroundMusicStorageProvider: provider, backgroundMusicKey: key, backgroundMusicFilename: file.name,
      backgroundMusicMimeType: mimeType, backgroundMusicSizeBytes: BigInt(file.size),
    } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save the campaign music bed." }, { status: 500 });
  } finally { await rm(tempDir, { recursive: true, force: true }); }
}
