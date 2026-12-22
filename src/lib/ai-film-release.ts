import { prisma } from "@/lib/db";
import { notifyNewEpisodeAvailable } from "@/lib/notify";

export async function notifyAiFilmAudienceForEpisode(episodeId: string) {
  const episode = await prisma.aiFilmEpisode.findUnique({
    where: { id: episodeId },
    select: { episodeNumber: true, title: true, project: { select: { id: true, title: true, publicSlug: true } } },
  });
  if (!episode?.project.publicSlug) return;
  const movieUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/movies/${episode.project.publicSlug}`;
  const watchers = await prisma.aiFilmWatchlist.findMany({
    where: { projectId: episode.project.id },
    select: { user: { select: { id: true, name: true, email: true, phone: true } } },
    take: 500,
  });
  const clients = watchers.length > 0
    ? watchers.map((watcher) => watcher.user)
    : await prisma.user.findMany({
        where: { role: "CLIENT", approvalStatus: "APPROVED" },
        select: { id: true, name: true, email: true, phone: true },
        take: 500,
      });
  await Promise.allSettled(clients.map((client) => notifyNewEpisodeAvailable(client, {
    movieTitle: episode.project.title,
    episodeTitle: episode.title,
    episodeNumber: episode.episodeNumber,
    movieUrl,
  })));
}

export async function releaseDueAiFilmEpisodes() {
  const now = new Date();
  const due = await prisma.aiFilmEpisode.findMany({
    where: {
      publicStatus: "UPCOMING",
      publicReleaseAt: { lte: now },
      status: "APPROVED",
      deliveryOutputKey: { not: null },
      project: { publicStatus: "PUBLISHED", publicSlug: { not: null } },
    },
    select: { id: true },
  });
  if (due.length === 0) return 0;
  let released = 0;
  for (const episode of due) {
    const result = await prisma.aiFilmEpisode.updateMany({ where: { id: episode.id, publicStatus: "UPCOMING" }, data: { publicStatus: "PUBLISHED" } });
    if (result.count === 0) continue;
    released += 1;
    try {
      await notifyAiFilmAudienceForEpisode(episode.id);
    } catch (error) {
      console.error(`[ai-film] Failed to notify audience for scheduled episode ${episode.id}:`, error);
    }
  }
  return released;
}
