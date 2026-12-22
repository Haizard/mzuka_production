import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/db";
import { releaseDueAiFilmEpisodes } from "@/lib/ai-film-release";
import { SiteNav } from "@/components/site-nav";

export const dynamic = "force-dynamic";

const posterStyles = [
  "from-[#44200e] via-[#8b341e] to-[#120d0c]",
  "from-[#171b47] via-[#432d77] to-[#0a0b18]",
  "from-[#073d3a] via-[#12736d] to-[#071716]",
  "from-[#54143c] via-[#a82e65] to-[#160914]",
];

type CatalogMovie = {
  title: string;
  publicSlug: string | null;
  publicStatus: string;
  publicSynopsis: string | null;
  genre: string | null;
  targetRuntimeMinutes: number;
  episodes: Array<{ episodeNumber: number; publicStatus: string; publicReleaseAt: Date | null }>;
  posterUrl?: string;
};

function initials(title: string) {
  return title.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function Poster({ movie, index, status }: { movie: CatalogMovie; index: number; status: string }) {
  return <div className={"relative aspect-[2/3] overflow-hidden rounded-md bg-gradient-to-br " + posterStyles[index % posterStyles.length]} style={movie.posterUrl ? { backgroundImage: "url(" + movie.posterUrl + ")", backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(255,255,255,0.2),transparent_25%)]" />
    <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
    <span className="absolute left-3 top-3 rounded bg-black/50 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-white/80">{status}</span>
    <span className="absolute bottom-4 left-3 text-4xl font-black tracking-tighter text-white/35">{initials(movie.title)}</span>
  </div>;
}

function MovieRow({ id, title, movies, status, note }: { id: string; title: string; movies: CatalogMovie[]; status: string; note?: string }) {
  return <section id={id} className="mb-12">
    <div className="mb-4 flex items-end justify-between">
      <div><h2 className="text-xl font-bold tracking-tight">{title}</h2>{note ? <p className="mt-1 text-xs text-zinc-600">{note}</p> : null}</div>
      {!note ? <Link href="#movies" className="flex items-center gap-1 text-xs text-zinc-500 hover:text-white">See all <ChevronRight className="h-3.5 w-3.5" /></Link> : null}
    </div>
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-5">
      {movies.map((movie, index) => <Link key={movie.publicSlug} href={"/movies/" + movie.publicSlug} className="group min-w-0">
        <Poster movie={movie} index={index} status={status} />
        <div className="pt-3"><h3 className="truncate text-sm font-semibold group-hover:text-[#f0b429]">{movie.title}</h3><p className="mt-1 truncate text-[11px] text-zinc-500">{movie.genre || "Original"} · {movie.targetRuntimeMinutes} min</p><p className="mt-1 text-[11px] text-zinc-600">{movie.episodes.length} episode{movie.episodes.length === 1 ? "" : "s"}</p></div>
      </Link>)}
    </div>
  </section>;
}

export default async function MoviesPage() {
  const movies = await prisma.aiFilmProject.findMany({
    where: { publicStatus: { in: ["UPCOMING", "PUBLISHED"] }, publicSlug: { not: null } },
    orderBy: [{ publicStatus: "desc" }, { publicPublishedAt: "desc" }, { updatedAt: "desc" }],
    select: { title: true, publicSlug: true, publicStatus: true, publicSynopsis: true, genre: true, targetRuntimeMinutes: true, episodes: { where: { publicStatus: { in: ["UPCOMING", "PUBLISHED"] } }, orderBy: { episodeNumber: "asc" }, select: { episodeNumber: true, publicStatus: true, publicReleaseAt: true } } },
  });
  const released = movies.filter((movie) => movie.publicStatus === "PUBLISHED");
  const upcoming = movies.filter((movie) => movie.publicStatus === "UPCOMING");
  const samples: CatalogMovie[] = [
    { title: "The Last Horizon", publicSlug: "sample-last-horizon", publicStatus: "SAMPLE", publicSynopsis: "A crew crosses a changing world to find the last place untouched by the storm.", genre: "Sci-fi drama", targetRuntimeMinutes: 48, posterUrl: "https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=700&q=85", episodes: [{ episodeNumber: 1, publicStatus: "PUBLISHED", publicReleaseAt: null }] },
    { title: "Echoes of Us", publicSlug: "sample-echoes", publicStatus: "SAMPLE", publicSynopsis: "Two strangers discover that one forgotten song connects both of their futures.", genre: "Romance", targetRuntimeMinutes: 42, posterUrl: "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=700&q=85", episodes: [{ episodeNumber: 1, publicStatus: "PUBLISHED", publicReleaseAt: null }, { episodeNumber: 2, publicStatus: "UPCOMING", publicReleaseAt: null }] },
    { title: "Black Sand City", publicSlug: "sample-black-sand", publicStatus: "SAMPLE", publicSynopsis: "A detective returns home when a vanished filmmaker leaves one final clue.", genre: "Mystery", targetRuntimeMinutes: 55, posterUrl: "https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=700&q=85", episodes: [{ episodeNumber: 1, publicStatus: "PUBLISHED", publicReleaseAt: null }] },
    { title: "Beyond the Frame", publicSlug: "sample-beyond-frame", publicStatus: "SAMPLE", publicSynopsis: "A visual artist turns a quiet coastal town into the beginning of a new life.", genre: "Drama", targetRuntimeMinutes: 39, posterUrl: "https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=700&q=85", episodes: [{ episodeNumber: 1, publicStatus: "PUBLISHED", publicReleaseAt: null }] },
  ];

  return <main className="min-h-dvh bg-[#0b0b0d] text-white">
    <SiteNav />
    <div className="mx-auto max-w-[1440px] px-5 pb-16 pt-6 lg:px-10">
      <div className="mb-8 flex items-center gap-5 border-b border-white/[0.08] text-sm text-zinc-500"><Link href="/movies" className="border-b-2 border-[#f0b429] pb-3 font-semibold text-white">Browse</Link><a href="#movies" className="pb-3 hover:text-white">All titles</a><a href="#upcoming" className="pb-3 hover:text-white">Upcoming</a></div>
      <div className="grid gap-10 lg:grid-cols-[190px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.22em] text-zinc-600">Explore</p>
          <nav className="space-y-1 text-sm"><Link href="#movies" className="block rounded-md bg-white/[0.08] px-3 py-2 text-white">All movies</Link><Link href="#upcoming" className="block rounded-md px-3 py-2 text-zinc-400 hover:bg-white/[0.05] hover:text-white">Coming soon</Link><Link href="#samples" className="block rounded-md px-3 py-2 text-zinc-400 hover:bg-white/[0.05] hover:text-white">Preview catalog</Link></nav>
          <p className="mb-4 mt-9 text-[10px] font-bold uppercase tracking-[0.22em] text-zinc-600">Genres</p>
          <nav className="space-y-3 text-sm text-zinc-500">{["Action", "Drama", "Romance", "Mystery", "Sci-fi", "Animation"].map((genre) => <a key={genre} href="#movies" className="block hover:text-[#f0b429]">{genre}</a>)}</nav>
        </aside>
        <div className="min-w-0">
          <div className="mb-8 flex flex-wrap gap-2"><span className="rounded-full bg-[#f0b429] px-3 py-1.5 text-xs font-semibold text-black">All</span>{["Action", "Drama", "Romance", "Mystery", "Sci-fi", "Animation"].map((genre) => <a key={genre} href="#movies" className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-zinc-400 hover:border-white/30 hover:text-white">{genre}</a>)}</div>
          <div className="mb-9"><h1 className="text-2xl font-bold tracking-tight">Muzuka Films</h1><p className="mt-2 text-sm text-zinc-500">Original movies and series produced by our studio.</p></div>
          <MovieRow id="samples" title="Preview the experience" movies={samples} status="Preview" note="Sample cards — replaced by published productions" />
          {released.length ? <MovieRow id="movies" title="Released titles" movies={released} status="Film" /> : null}
          {upcoming.length ? <MovieRow id="upcoming" title="Coming soon" movies={upcoming} status="Soon" /> : null}
          {!movies.length ? <p className="mt-8 text-center text-sm text-zinc-600">No published productions yet. The sample cards above show the final catalog layout.</p> : null}
        </div>
      </div>
    </div>
  </main>;
}
