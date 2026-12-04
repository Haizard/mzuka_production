import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ assetId: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.approvalStatus !== "APPROVED") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assetId } = await params;
  const asset = await prisma.mediaAsset.findUnique({
    where: { id: assetId },
    include: {
      gallery: {
        select: {
          expiresAt: true,
          booking: {
            select: {
              clientId: true,
              payments: { select: { status: true } },
            },
          },
        },
      },
    },
  });
  if (
    !asset ||
    asset.kind !== "VIDEO" ||
    asset.storageProvider !== "LOCAL" ||
    asset.releaseStatus !== "RELEASED"
  ) {
    return NextResponse.json({ error: "Media asset not found." }, { status: 404 });
  }
  if (asset.gallery.expiresAt && asset.gallery.expiresAt < new Date()) {
    return NextResponse.json({ error: "This gallery has expired." }, { status: 410 });
  }

  const isAdmin = ["FOUNDER", "ADMIN", "STAFF"].includes(user.role);
  if (!isAdmin && asset.gallery.booking.clientId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const isPaid = asset.gallery.booking.payments.some((payment) => payment.status === "PAID");
  if (!isAdmin && !isPaid) {
    return NextResponse.json({ error: "Payment required to access the original video." }, { status: 402 });
  }

  await prisma.accessLog.create({
    data: {
      galleryId: asset.galleryId,
      userId: user.id,
      ipAddress: request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: request.headers.get("user-agent") ?? null,
      action: isPaid ? "FULL_ACCESS" : "PREVIEW_ACCESS",
    },
  });

  return streamLocalMedia(
    asset.originalKey,
    asset.mimeType,
    request.headers.get("range"),
    asset.filename
  );
}
