"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Pause, Play, Volume2, VolumeX } from "lucide-react";

const weddingReels = [
  {
    src: "/videos/wedding-reel-01.mp4",
    poster: "/videos/wedding-reel-01-poster.jpg",
    label: "Wedding Film",
    title: "Love, Unscripted",
    meta: "Short Film · 00:10",
  },
  {
    src: "/videos/wedding-reel-02.mp4",
    poster: "/videos/wedding-reel-02-poster.jpg",
    label: "Wedding Film",
    title: "The Celebration",
    meta: "Short Film · 00:17",
  },
];

function ReelCard({
  reel,
  index,
}: {
  reel: (typeof weddingReels)[number];
  index: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          const playPromise = video.play();
          if (playPromise) {
            playPromise
              .then(() => setPlaying(true))
              .catch(() => setPlaying(false));
          }
        } else {
          video.pause();
          setPlaying(false);
        }
      },
      { threshold: 0.4 },
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      const playPromise = video.play();
      if (playPromise) {
        playPromise
          .then(() => setPlaying(true))
          .catch(() => setPlaying(false));
      }
    } else {
      video.pause();
      setPlaying(false);
    }
  }

  return (
    <article className="group relative aspect-[9/16] overflow-hidden rounded-[2rem] border border-white/10 bg-zinc-950 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.95)] ring-1 ring-[var(--gold)]/20">
      <video
        ref={videoRef}
        src={reel.src}
        poster={reel.poster}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/10 to-black/35" />

      <div className="absolute left-4 top-4 z-10 flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3 py-1.5 backdrop-blur-md">
        <span className="font-serif text-sm italic text-[var(--gold)]">0{index + 1}</span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/80">
          {reel.label}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setMuted((value) => !value)}
        aria-label={muted ? "Turn sound on" : "Mute video"}
        className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition hover:border-[var(--gold)]/50 hover:bg-black/80 hover:text-[var(--gold)]"
      >
        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause video" : "Play video"}
        className={`absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md transition-all duration-300 hover:scale-105 hover:border-[var(--gold)]/60 hover:bg-[var(--gold)] hover:text-black focus-visible:opacity-100 ${
          playing ? "opacity-0 group-hover:opacity-100" : "opacity-100"
        }`}
      >
        {playing ? (
          <Pause className="h-6 w-6" />
        ) : (
          <Play className="ml-0.5 h-6 w-6" />
        )}
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 sm:p-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--gold)]">
          {reel.meta}
        </p>
        <h3 className="mt-2 font-serif text-2xl italic text-white sm:text-3xl">
          {reel.title}
        </h3>
        <div className="mt-4 flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-white/55">
          <span className="h-px w-6 bg-[var(--gold)]" />
          Vertical Cinema · 9:16
        </div>
      </div>
    </article>
  );
}

export function WeddingFilms() {
  return (
    <section
      id="films"
      className="relative overflow-hidden border-y border-white/10 bg-black py-28 px-4 text-white sm:px-6 lg:px-8"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(212,175,55,0.14),transparent_55%)]" />
      <div className="pointer-events-none absolute -left-40 bottom-0 h-96 w-96 rounded-full bg-[var(--deep-red)]/25 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 top-1/4 h-80 w-80 rounded-full bg-[var(--gold)]/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-5 flex items-center justify-center gap-3">
            <span className="h-px w-10 bg-gradient-to-r from-transparent to-[var(--gold)]" />
            <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gold)]">
              Wedding Films
            </p>
            <span className="h-px w-10 bg-gradient-to-l from-transparent to-[var(--gold)]" />
          </div>
          <h2 className="font-serif text-4xl italic text-white sm:text-6xl">
            Love, in motion.
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Short cinematic wedding films, shot and cut for the vertical screen.
            Press play and step inside the day.
          </p>
        </div>

        <p className="mt-8 text-center text-[10px] font-semibold uppercase tracking-[0.3em] text-white/35 sm:hidden">
          Swipe to watch
        </p>

        <div className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto px-1 pb-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mt-16 sm:grid sm:max-w-4xl sm:grid-cols-2 sm:gap-8 sm:overflow-visible sm:px-0 sm:pb-0 lg:gap-14">
          {weddingReels.map((reel, index) => (
            <div
              key={reel.src}
              className={`min-w-[78vw] max-w-[320px] shrink-0 snap-center sm:min-w-0 sm:max-w-none ${
                index === 1 ? "sm:mt-16" : ""
              }`}
            >
              <ReelCard reel={reel} index={index} />
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-5 rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm sm:flex-row sm:px-8">
          <div className="text-center sm:text-left">
            <p className="font-serif text-2xl italic text-white">
              Want your love story on film?
            </p>
            <p className="mt-1 text-sm text-zinc-400">
              Cinematic wedding films crafted for the big screen and the small one.
            </p>
          </div>
          <Link
            href="/register"
            className="group inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--gold)] px-6 text-sm font-bold text-black transition hover:bg-yellow-400"
          >
            Book Your Wedding Film
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
