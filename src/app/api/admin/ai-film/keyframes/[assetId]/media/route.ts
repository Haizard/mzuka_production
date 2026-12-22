import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateR2PreviewUrl } from "@/lib/r2";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ assetId: string }> }) {
  const user = await requireAdminAccess("/admin/ai-film");
  const { assetId } = await context.params;
  const asset = await prisma.aiImageAsset.findFirst({
    where: { id: assetId, createdById: user.id },
    select: { storageKey: true, mimeType: true },
  });
  if (!asset?.storageKey) return new Response("Keyframe not found.", { status: 404 });
  const url = await generateR2PreviewUrl(asset.storageKey);
  if (!url.success || !url.previewUrl) return new Response("Keyframe preview is unavailable.", { status: 404 });
  return NextResponse.redirect(url.previewUrl, 307);
}
