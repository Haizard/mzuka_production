import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();

  const auth = user
    ? { id: user.id, role: user.role, staffRole: user.staffRole, approvalStatus: user.approvalStatus }
    : null;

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
        stack: error instanceof Error ? error.stack?.split("\n").slice(0, 8) : null,
      },
      { status: 500 },
    );
  }
}
