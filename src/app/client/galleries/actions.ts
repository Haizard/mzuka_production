"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireApprovedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const RequestSchema = z.object({
  galleryId: z.string().cuid(),
  mediaAssetId: z.string().cuid().optional(),
  message: z.string().trim().min(8, "Please describe the change you need.").max(2000),
});

export async function createGalleryRevisionRequestAction(formData: FormData) {
  const user = await requireApprovedUser();
  const parsed = RequestSchema.safeParse({
    galleryId: String(formData.get("galleryId") ?? ""),
    mediaAssetId: String(formData.get("mediaAssetId") ?? "") || undefined,
    message: String(formData.get("message") ?? ""),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Please check your revision request.");
  const gallery = await prisma.gallery.findFirst({ where: { id: parsed.data.galleryId, booking: { clientId: user.id } }, select: { id: true } });
  if (!gallery) throw new Error("This gallery is not available to your account.");
  if (parsed.data.mediaAssetId) {
    const asset = await prisma.mediaAsset.findFirst({ where: { id: parsed.data.mediaAssetId, galleryId: gallery.id, releaseStatus: "RELEASED" }, select: { id: true } });
    if (!asset) throw new Error("That gallery asset is not available for feedback.");
  }
  await prisma.galleryRevisionRequest.create({ data: { galleryId: gallery.id, mediaAssetId: parsed.data.mediaAssetId, clientId: user.id, message: parsed.data.message } });
  revalidatePath(`/client/galleries/${gallery.id}`);
}
