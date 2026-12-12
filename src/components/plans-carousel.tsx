"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, Check, Crown } from "lucide-react";
import Link from "next/link";

type Plan = {
  name: string;
  price: string;
  desc: string;
  features: string[];
  cta: string;
  highlight: boolean;
};

export default function PlansCarousel({ plans }: { plans: Plan[] }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    function step() {
      if (!el) return;
      const card = el.querySelector<HTMLElement>(".plan-card");
      if (!card) return;
      const stepWidth = card.getBoundingClientRect().width + 24;
      const max = el.scrollWidth - el.clientWidth;
      if (el.scrollLeft >= max - 1) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollTo({ left: Math.min(el.scrollLeft + stepWidth, el.scrollWidth), behavior: "smooth" });
      }
    }

    intervalRef.current = window.setInterval(step, 4500);

    function pause() {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }
    function resume() {
      if (!intervalRef.current) intervalRef.current = window.setInterval(step, 4500);
    }

    el.addEventListener("mouseenter", pause);
    el.addEventListener("mouseleave", resume);
    el.addEventListener("touchstart", pause);
    el.addEventListener("touchend", resume);

    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      el.removeEventListener("mouseenter", pause);
      el.removeEventListener("mouseleave", resume);
      el.removeEventListener("touchstart", pause);
      el.removeEventListener("touchend", resume);
    };
  }, [plans]);

  return (
    <div className="-mx-4 px-4">
      <style>{`.hide-scrollbar::-webkit-scrollbar{display:none}.hide-scrollbar{ -ms-overflow-style:none; scrollbar-width:none; }`}</style>
      <div ref={ref} className="hide-scrollbar flex snap-x snap-mandatory gap-5 pb-8 md:gap-6 md:pb-10">
        {plans.map((plan) => {
          const [label, amount] = plan.price.split(" ");

          return (
            <article
              key={plan.name}
              className={`plan-card group relative flex w-[82vw] flex-none snap-center flex-col overflow-hidden rounded-[1.75rem] border px-7 pb-8 transition-all duration-500 sm:w-[58vw] md:w-auto md:flex-1 md:px-8 md:pb-9 ${
                plan.highlight
                  ? "z-10 border-[var(--gold)]/60 bg-gradient-to-b from-[var(--gold)]/15 via-black/80 to-black pt-11 shadow-[0_30px_80px_-40px_rgba(212,175,55,0.55)] md:-translate-y-3"
                  : "border-[var(--panel-border)] bg-[var(--panel)] pt-8 hover:border-[var(--gold)]/30 hover:shadow-[0_25px_70px_-45px_rgba(212,175,55,0.35)]"
              }`}
            >
              {plan.highlight && (
                <div className="absolute left-1/2 top-0 -translate-x-1/2 rounded-b-full bg-[var(--gold)] px-5 py-1 text-[10px] font-black uppercase tracking-[0.25em] text-black shadow-lg">
                  Most Popular
                </div>
              )}

              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(212,175,55,0.14),transparent_50%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />

              <div className="relative flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.35em] text-[var(--gold)]/80">{plan.name}</p>
                  <div className="mt-3 flex items-end gap-2">
                    <span className={`font-serif text-5xl leading-none sm:text-6xl ${plan.highlight ? "text-white" : "text-[var(--content)]"}`}>{amount}</span>
                    <span className={`mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] ${plan.highlight ? "text-zinc-500" : "text-[var(--content-muted)]"}`}>{label}</span>
                  </div>
                </div>
                {plan.highlight ? (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--gold)]/50 bg-[var(--gold)]/10 text-[var(--gold)]">
                    <Crown className="h-6 w-6" strokeWidth={1.5} />
                  </div>
                ) : (
                  <div className="mt-2 h-px w-10 shrink-0 bg-gradient-to-r from-[var(--gold)]/60 to-transparent" />
                )}
              </div>

              <div className="relative my-6 h-px bg-gradient-to-r from-[var(--gold)]/50 via-white/10 to-transparent" />

              <p className={`relative min-h-[48px] text-sm leading-relaxed ${plan.highlight ? "text-zinc-400" : "text-[var(--content-muted)]"}`}>{plan.desc}</p>

              <ul className="relative mt-6 flex-1 space-y-3">
                {plan.features.map((feature) => (
                  <li key={feature} className={`flex items-start gap-3 text-sm leading-snug ${plan.highlight ? "text-zinc-300" : "text-[var(--content-soft)]"}`}>
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        plan.highlight
                          ? "border-[var(--gold)]/60 bg-[var(--gold)]/15 text-[var(--gold)]"
                          : "border-[var(--panel-border)] text-[var(--content-muted)]"
                      }`}
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {feature}
                  </li>
                ))}
              </ul>

              <Link
                href="/register"
                className={`relative mt-8 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all duration-300 ${
                  plan.highlight
                    ? "bg-[var(--gold)] text-black shadow-[0_10px_30px_-12px_rgba(212,175,55,0.8)] hover:bg-yellow-400"
                    : "border border-[var(--panel-border)] text-[var(--content)] hover:border-[var(--gold)]/40 hover:text-[var(--gold)]"
                }`}
              >
                {plan.cta}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
            </article>
          );
        })}
      </div>
    </div>
  );
}
