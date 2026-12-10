import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const STAFF_ROLES = ["FOUNDER", "ADMIN", "STAFF"];

/**
 * Diagnostic route for the video editor. It stays in the app, but only staff
 * accounts can read it. Everyone else gets 403, because the answer holds job
 * prompts and user details.
 */
export async function GET() {
  const user = await getCurrentUser();

  if (!user || !STAFF_ROLES.includes(user.role) || user.approvalStatus !== "APPROVED") {
    return NextResponse.json({ ok: false, error: "Not allowed." }, { status: 403 });
  }

  const auth = { id: user.id, role: user.role, staffRole: user.staffRole, approvalStatus: user.approvalStatus };

  try {
    const [galleries, jobs] = await Promise.all([
      prisma.gallery.findMany({
        where: { mediaAssets: { some: { kind: "VIDEO" } } },
        select: {
          id: true,
          title: true,
          mediaAssets: {
            where: { kind: "VIDEO" },
            select: { id: true, filename: true, sizeBytes: true },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.videoEditJob.findMany({
        take: 8,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          prompt: true,
          status: true,
          progress: true,
          createdAt: true,
          gallery: { select: { title: true } },
        },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      auth,
      galleries: galleries.length,
      jobs: jobs.length,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        auth,
        error: error instanceof Error ? error.message : String(error),
        code: (error as { code?: string }).code ?? null,
        name: error instanceof Error ? error.name : null,
      },
      { status: 500 },
    );
  }
}
