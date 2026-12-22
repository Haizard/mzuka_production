"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function toggleMovieWatchlistAction(input: unknown) {
  const parsed = z.object({ slug: z.string().trim().min(1).max(160) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid movie." };
  const user = await getCurrentUser();
  if (!user) return { success: false as const, error: "Sign in to follow this movie and get new-episode alerts." };
  const project = await prisma.aiFilmProject.findFirst({
    where: { publicSlug: parsed.data.slug, publicStatus: { in: ["UPCOMING", "PUBLISHED"] } },
    select: { id: true },
  });
  if (!project) return { success: false as const, error: "Movie not found." };
  const existing = await prisma.aiFilmWatchlist.findUnique({ where: { userId_projectId: { userId: user.id, projectId: project.id } }, select: { id: true } });
  if (existing) {
    await prisma.aiFilmWatchlist.delete({ where: { id: existing.id } });
    return { success: true as const, watching: false };
  }
  await prisma.aiFilmWatchlist.create({ data: { userId: user.id, projectId: project.id } });
  return { success: true as const, watching: true };
}
