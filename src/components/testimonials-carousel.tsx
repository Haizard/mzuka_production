"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Quote, ShieldCheck, Star } from "lucide-react";

type Testimonial = {
  name: string;
  role: string;
  text: string;
  rating: number;
};

export default function TestimonialsCarousel({ testimonials }: { testimonials: Testimonial[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  const total = testimonials.length;

  useEffect(() => {
    if (paused || total < 2) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % total);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused, total]);

  const move = (direction: number) => {
    if (total === 0) return;
    setActive((current) => (current + direction + total) % total);
  };

  const current = testimonials[active];
  if (!current) return null;

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      <div className="pointer-events-none absolute -inset-12 -z-10 rounded-[4rem] bg-[radial-gradient(ellipse_at_center,rgba(212,175,55,0.14),transparent_60%)] blur-3xl" />

      <div className="relative overflow-hidden rounded-[2.25rem] border border-[var(--gold)]/40 bg-[var(--panel)] px-6 py-14 shadow-[0_45px_130px_-60px_rgba(0,0,0,0.95)] backdrop-blur-sm sm:px-14 sm:py-16 lg:px-20">
        <div className="pointer-events-none absolute left-5 top-5 h-8 w-8 rounded-tl-xl border-l border-t border-[var(--gold)]/35" />
        <div className="pointer-events-none absolute right-5 top-5 h-8 w-8 rounded-tr-xl border-r border-t border-[var(--gold)]/35" />
        <div className="pointer-events-none absolute bottom-5 left-5 h-8 w-8 rounded-bl-xl border-b border-l border-[var(--gold)]/35" />
        <div className="pointer-events-none absolute bottom-5 right-5 h-8 w-8 rounded-br-xl border-b border-r border-[var(--gold)]/35" />

        <div className="pointer-events-none absolute -left-6 -top-10 text-[var(--gold)]/[0.14] sm:left-2 sm:-top-12">
          <Quote className="h-40 w-40 sm:h-56 sm:w-56" strokeWidth={1} />
        </div>
        <div className="pointer-events-none absolute -bottom-28 -right-16 h-80 w-80 rounded-full bg-[var(--deep-red)]/25 blur-3xl" />

        <div className="absolute right-7 top-7 hidden items-center gap-2 rounded-full border border-[var(--gold)]/30 bg-[var(--panel-strong)] px-3 py-1.5 backdrop-blur-sm sm:flex">
          <Star className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]" />
          <span className="font-serif text-lg leading-none text-[var(--content)]">5.0</span>
          <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[var(--content-muted)]">Avg.</span>
        </div>

        <div className="relative mx-auto max-w-3xl text-center" aria-live="polite">
          <div className="mb-7 flex items-center justify-center gap-3">
            <span className="h-px w-8 bg-gradient-to-r from-transparent to-[var(--gold)]/50" />
            <div className="flex gap-1.5">
              {Array.from({ length: current.rating }).map((_, index) => (
                <Star key={index} className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]" />
              ))}
            </div>
            <span className="h-px w-8 bg-gradient-to-l from-transparent to-[var(--gold)]/50" />
          </div>

          <p
            key={current.name}
            className="animate-[quoteIn_0.7s_ease-out] font-serif text-2xl italic leading-[1.4] text-[var(--content)] sm:text-4xl lg:text-[2.75rem]"
          >
            &ldquo;{current.text}&rdquo;
          </p>

          <div className="mx-auto my-9 flex max-w-sm items-center gap-4">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[var(--gold)]/40" />
            <span className="h-2 w-2 rotate-45 border border-[var(--gold)]/60" />
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[var(--gold)]/40" />
          </div>

          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              <div className="absolute -inset-1.5 rounded-full bg-[var(--gold)]/20 blur-md" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-[var(--gold)]/60 bg-gradient-to-br from-[var(--gold)]/25 to-black font-serif text-2xl text-[var(--gold)] shadow-[0_0_25px_-8px_rgba(212,175,55,0.6)]">
                {current.name.charAt(0)}
              </div>
            </div>
            <p className="font-serif text-2xl text-[var(--content)]">{current.name}</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[var(--content-muted)]">{current.role}</p>
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--gold)]/30 bg-[var(--panel-strong)] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gold)]">
              <ShieldCheck className="h-3 w-3" />
              Verified Client
            </span>
          </div>
        </div>

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => move(-1)}
              aria-label="Previous testimonial"
              className="absolute left-3 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--panel-border)] bg-[var(--panel-strong)] text-[var(--content-muted)] backdrop-blur-sm transition hover:border-[var(--gold)]/40 hover:text-[var(--gold)] sm:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              aria-label="Next testimonial"
              className="absolute right-3 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--panel-border)] bg-[var(--panel-strong)] text-[var(--content-muted)] backdrop-blur-sm transition hover:border-[var(--gold)]/40 hover:text-[var(--gold)] sm:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {total > 1 && (
        <div className="mt-8 flex items-center justify-center gap-4 sm:gap-2">
          <button
            type="button"
            onClick={() => move(-1)}
            aria-label="Previous testimonial"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--panel-border)] bg-[var(--panel)] text-[var(--content-muted)] transition hover:border-[var(--gold)]/40 hover:text-[var(--gold)] sm:hidden"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {testimonials.map((testimonial, index) => (
            <button
              key={testimonial.name}
              type="button"
              onClick={() => setActive(index)}
              aria-label={`Show testimonial from ${testimonial.name}`}
              aria-current={index === active}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                index === active
                  ? "w-8 bg-[var(--gold)]"
                  : "w-1.5 bg-white/25 hover:bg-white/50"
              }`}
            />
          ))}

          <button
            type="button"
            onClick={() => move(1)}
            aria-label="Next testimonial"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--panel-border)] bg-[var(--panel)] text-[var(--content-muted)] transition hover:border-[var(--gold)]/40 hover:text-[var(--gold)] sm:hidden"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
