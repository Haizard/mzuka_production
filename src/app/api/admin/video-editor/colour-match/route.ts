import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getLocalMediaPath } from "@/lib/video-editor-storage";
import { colourMatchClips } from "@/lib/video-edit-frame-stats";
import type { Prisma } from "@prisma/client";
import { mergeColorMatchIntoGrade } from "@/lib/video-color-match";
import { VideoEditPlanSchema } from "@/lib/video-edit-plan";

export const runtime = "nodejs";

const BodySchema = z.object({
  jobId: z.string().cuid(),
  referenceClipNumber: z.number().int().min(1),
  targetClipNumbers: z.array(z.number().int().min(1)).min(1),
  strength: z.number().min(0).max(1).optional(),
});

export async function POST(request: NextRequest) {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const job = await prisma.videoEditJob.findUnique({
    where: { id: parsed.data.jobId },
    select: { sourceAssetIds: true, plan: true },
  });
  if (!job || !Array.isArray(job.sourceAssetIds)) {
    return NextResponse.json({ error: "Job or sources not found." }, { status: 404 });
  }

  const sourceIds = job.sourceAssetIds as string[];
  const refIndex = parsed.data.referenceClipNumber - 1;
  const refAssetId = sourceIds[refIndex];
  if (!refAssetId) {
    return NextResponse.json({ error: "Reference clip not found." }, { status: 404 });
  }

  const refAsset = await prisma.mediaAsset.findUnique({
    where: { id: refAssetId },
    select: { storageProvider: true, originalKey: true },
  });
  if (!refAsset || refAsset.storageProvider !== "LOCAL") {
    return NextResponse.json({ error: "Colour match requires locally stored source files." }, { status: 400 });
  }

  const results: Array<{ clipNumber: number; deltas: unknown; confidence: number; warnings: string[]; applied: boolean }> = [];
  for (const targetClipNumber of parsed.data.targetClipNumbers) {
    const targetIndex = targetClipNumber - 1;
    if (targetIndex === refIndex) continue;
    const targetAssetId = sourceIds[targetIndex];
    if (!targetAssetId) continue;
    const targetAsset = await prisma.mediaAsset.findUnique({
      where: { id: targetAssetId },
      select: { storageProvider: true, originalKey: true },
    });
    if (!targetAsset || targetAsset.storageProvider !== "LOCAL") continue;
    try {
      const refPath = getLocalMediaPath(refAsset.originalKey);
      const targetPath = getLocalMediaPath(targetAsset.originalKey);
      const match = await colourMatchClips(refPath, targetPath, parsed.data.strength ?? 1);
      results.push({ clipNumber: targetClipNumber, ...match });
    } catch (error) {
      results.push({
        clipNumber: targetClipNumber,
        deltas: null,
        confidence: 0,
        warnings: [error instanceof Error ? error.message : "Colour match failed."],
        applied: false,
      });
    }
  }

  const report = {
    referenceClipNumber: parsed.data.referenceClipNumber,
    strength: parsed.data.strength ?? 1,
    createdAt: new Date().toISOString(),
    results,
  };

  // Persist the matched grades into the stored plan so they survive a reload
  // and are used by the next render.
  const parsedPlan = job.plan ? VideoEditPlanSchema.safeParse(job.plan) : null;
  let nextPlan = parsedPlan?.success ? parsedPlan.data : null;
  if (nextPlan) {
    const appliedByClip = new Map<number, { exposure: number; temperature: number; tint: number; contrast: number; saturation: number; whites: number; blacks: number }>();
    for (const result of results) {
      if (result.applied && result.deltas) {
        appliedByClip.set(result.clipNumber, result.deltas as { exposure: number; temperature: number; tint: number; contrast: number; saturation: number; whites: number; blacks: number });
      }
    }
    nextPlan = {
      ...nextPlan,
      segments: nextPlan.segments.map((segment) => {
        const deltas = appliedByClip.get(segment.clipNumber);
        if (!deltas) return segment;
        return { ...segment, grade: mergeColorMatchIntoGrade(segment.grade, deltas, 1) };
      }),
    };
  }

  await prisma.videoEditJob
    .update({
      where: { id: parsed.data.jobId },
      data: {
        matchReport: report as unknown as Prisma.InputJsonValue,
        ...(nextPlan ? { plan: nextPlan as unknown as Prisma.InputJsonValue } : {}),
      },
    })
    .catch(() => null);

  return NextResponse.json({ referenceClipNumber: parsed.data.referenceClipNumber, results, report, plan: nextPlan });
}
