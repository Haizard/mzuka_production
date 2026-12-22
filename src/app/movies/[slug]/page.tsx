import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckCircle2, Clapperboard, Download, LockKeyhole, Play } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { releaseDueAiFilmEpisodes } from "@/lib/ai-film-release";
import { WatchlistButton } from "../watchlist-button";

export const dynamic = "force-dynamic";

interface MoviePageProps { params: Promise<{ slug: string }> }

const demoPosters: Record<string, string> = {
  "sample-last-horizon": "https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=1400&q=85",
  "sample-echoes": "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1400&q=85",
  "sample-black-sand": "https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1400&q=85",
  "sample-beyond-frame": "https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=1400&q=85",
};

const demoMovies = [
  { slug: "sample-last-horizon", title: "The Last Horizon", genre: "Sci-fi drama", runtime: 48, synopsis: "A crew crosses a changing world to find the last place untouched by the storm.", poster: demoPosters["sample-last-horizon"], episodes: [{ id: "demo-horizon-1", number: 1, title: "The First Signal", synopsis: "A strange signal pulls the crew beyond the edge of the known map.", status: "PUBLISHED", download: true }, { id: "demo-horizon-2", number: 2, title: "The Crossing", synopsis: "The route ahead becomes more dangerous than the crew expected.", status: "UPCOMING", download: false }] },
  { slug: "sample-echoes", title: "Echoes of Us", genre: "Romance", runtime: 42, synopsis: "Two strangers discover that one forgotten song connects both of their futures.", poster: demoPosters["sample-echoes"], episodes: [{ id: "demo-echoes-1", number: 1, title: "The Song Between Us", synopsis: "A chance meeting brings an old melody back to life.", status: "PUBLISHED", download: true }] },
  { slug: "sample-black-sand", title: "Black Sand City", genre: "Mystery", runtime: 55, synopsis: "A detective returns home when a vanished filmmaker leaves one final clue.", poster: demoPosters["sample-black-sand"], episodes: [{ id: "demo-sand-1", number: 1, title: "The Last Frame", synopsis: "One image is all the detective has to begin the search.", status: "PUBLISHED", download: true }] },
  { slug: "sample-beyond-frame", title: "Beyond the Frame", genre: "Drama", runtime: 39, synopsis: "A visual artist turns a quiet coastal town into the beginning of a new life.", poster: demoPosters["sample-beyond-frame"], episodes: [{ id: "demo-frame-1", number: 1, title: "A New Light", synopsis: "A blank canvas becomes an invitation to start again.", status: "PUBLISHED", download: true }] },
];

export default async function MoviePage({ params }: MoviePageProps) {
  const { slug } = await params;
  const databaseMovie = await prisma.aiFilmProject.findFirst({
    where: { publicSlug: slug, publicStatus: { in: ["UPCOMING", "PUBLISHED"] } },
    select: { title: true, publicSlug: true, publicStatus: true, publicSynopsis: true, genre: true, targetRuntimeMinutes: true, episodes: { where: { publicStatus: { in: ["UPCOMING", "PUBLISHED"] } }, orderBy: { episodeNumber: "asc" }, select: { id: true, episodeNumber: true, title: true, synopsis: true, publicStatus: true, publicReleaseAt: true, publicDownloadEnabled: true, deliveryOutputKey: true } } },
  });
  const demo = demoMovies.find((movie) => movie.slug === slug);
  const viewer = await getCurrentUser().catch(() => null);
  const watching = viewer && databaseMovie ? Boolean(await prisma.aiFilmWatchlist.findFirst({ where: { userId: viewer.id, project: { publicSlug: slug } }, select: { id: true } })) : false;
  if (!databaseMovie && !demo) return <main className="min-h-dvh bg-[#080808] text-white"><SiteNav /><div className="p-10 text-center"><p className="text-zinc-400">Movie not found.</p><Link href="/movies" className="mt-4 inline-flex text-amber-300">Browse movies</Link></div></main>;

  const movie = databaseMovie ? {
    title: databaseMovie.title, slug: databaseMovie.publicSlug ?? slug, status: databaseMovie.publicStatus, synopsis: databaseMovie.publicSynopsis, genre: databaseMovie.genre, runtime: databaseMovie.targetRuntimeMinutes, poster: undefined,
    episodes: databaseMovie.episodes.map((episode) => ({ id: episode.id, number: episode.episodeNumber, title: episode.title, synopsis: episode.synopsis, status: episode.publicStatus, releaseAt: episode.publicReleaseAt, download: episode.publicDownloadEnabled && Boolean(episode.deliveryOutputKey), playable: Boolean(episode.deliveryOutputKey) })),
  } : { title: demo!.title, slug: demo!.slug, status: "SAMPLE", synopsis: demo!.synopsis, genre: demo!.genre, runtime: demo!.runtime, poster: demo!.poster, episodes: demo!.episodes.map((episode) => ({ ...episode, releaseAt: null, playable: false })) };
  const isDemo = Boolean(demo && !databaseMovie);
  const poster = movie.poster;
  const firstPlayable = movie.episodes.find((episode) => episode.playable);

  return <main className="min-h-dvh bg-[#080808] text-white">
    <SiteNav />
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <Link href="/movies" className="mb-6 inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Back to Muzuka Movies</Link>
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950">
        <div className="absolute inset-0 bg-gradient-to-r from-black via-black/70 to-transparent" />
        <div className="relative grid min-h-[430px] items-end gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-center lg:p-14">
          <div className="max-w-2xl"><span className="rounded-full border border-amber-300/30 bg-black/30 px-3 py-1 text-[10px] uppercase tracking-[0.2em] text-amber-200">{movie.status.toLowerCase()} · {movie.genre ?? "Original series"}</span><h1 className="mt-5 text-4xl font-semibold sm:text-6xl">{movie.title}</h1><p className="mt-5 max-w-xl text-sm leading-7 text-zinc-300">{movie.synopsis}</p><p className="mt-5 text-xs text-zinc-500">{movie.runtime} minute production · {movie.episodes.length} chapter{movie.episodes.length === 1 ? "" : "s"}</p>{!isDemo ? <div className="mt-5"><WatchlistButton slug={movie.slug} initialWatching={watching} signedIn={Boolean(viewer)} /></div> : null}</div>
          <div className="relative aspect-video overflow-hidden rounded-xl border border-white/15 bg-zinc-900 shadow-2xl lg:aspect-[4/3]">
            {poster ? <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover opacity-75" /> : <div className="absolute inset-0 bg-gradient-to-br from-amber-950 via-zinc-900 to-violet-950" />}
            <div className="absolute inset-0 bg-black/35" /><div className="absolute inset-0 flex flex-col items-center justify-center gap-3"><span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-400 text-black shadow-lg"><Play className="ml-1 h-7 w-7 fill-current" /></span><span className="rounded-full bg-black/60 px-3 py-1 text-[10px] uppercase tracking-wider text-white/80">{isDemo ? "Preview player" : "Watch episodes below"}</span></div>
          </div>
        </div>
      </section>
      {firstPlayable ? <section id="player" className="mt-8 rounded-2xl border border-white/10 bg-black p-3 sm:p-5"><div className="mb-3 flex items-center justify-between"><div><p className="text-xs uppercase tracking-[0.2em] text-emerald-300">Now playing</p><h2 className="mt-1 text-lg font-medium">Episode {firstPlayable.number}: {firstPlayable.title}</h2></div><span className="text-[11px] text-zinc-500">Approved delivery master</span></div><video controls preload="metadata" className="aspect-video w-full rounded-xl bg-black" src={`/api/movies/${movie.slug}/episodes/${firstPlayable.id}/watch`} /></section> : null}
      <section className="mt-10"><div className="mb-5 flex items-end justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.2em] text-amber-300">Episodes</p><h2 className="mt-2 text-2xl font-medium">Follow the story</h2></div><Link href="/movies" className="text-xs text-zinc-500 hover:text-white">More films</Link></div>
        <div className="space-y-3">{movie.episodes.map((episode) => { const upcoming = episode.status === "UPCOMING"; const downloadHref = isDemo ? "#demo-download" : `/api/movies/${movie.slug}/episodes/${episode.id}/download`; const watchHref = isDemo ? "#demo-player" : `/api/movies/${movie.slug}/episodes/${episode.id}/watch`; return <article key={episode.id} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:flex-row sm:items-center sm:justify-between"><div className="flex gap-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-950/60 text-sm font-semibold text-amber-200">E{episode.number}</div><div><h3 className="font-medium">{episode.title}</h3><p className="mt-1 max-w-2xl text-sm leading-6 text-zinc-400">{episode.synopsis}</p><p className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">{upcoming ? <><CalendarClock className="h-3.5 w-3.5" /> {episode.releaseAt ? `Coming ${new Date(episode.releaseAt).toLocaleDateString()}` : "Coming soon"}</> : <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Released</>}</p></div></div>{upcoming ? <span className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-2 text-xs text-zinc-500"><LockKeyhole className="h-3.5 w-3.5" /> Upcoming</span> : isDemo ? <a id="demo-download" href={downloadHref} className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-black hover:bg-amber-300"><Download className="h-4 w-4" /> Demo download</a> : episode.playable ? <div className="flex flex-wrap gap-2"><a href={watchHref} className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-400/40 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/10"><Play className="h-4 w-4 fill-current" /> Watch</a>{episode.download ? <a href={downloadHref} className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-black hover:bg-amber-300"><Download className="h-4 w-4" /> Download</a> : null}</div> : <span className="text-xs text-zinc-500">Preparing playback</span>}</article>; })}</div>
      </section>
      <section className="mt-8 rounded-2xl border border-white/10 p-5 text-sm text-zinc-400"><Clapperboard className="mb-3 h-5 w-5 text-amber-300" /><p>{isDemo ? "This is a realistic preview of the public movie experience. Demo downloads will connect to the approved film file when the production is released." : "New chapters will appear here as the production team approves and releases them. Check back for upcoming videos from this series."}</p></section>
    </div>
  </main>;
}
