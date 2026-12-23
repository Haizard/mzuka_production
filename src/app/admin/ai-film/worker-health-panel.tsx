"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { UnifiedWorkerHealth } from "@/lib/unified-worker-health";
import { getAiFilmWorkerHealthAction } from "./worker-health-actions";

export function FilmWorkerHealthPanel() {
  const [health, setHealth] = useState<UnifiedWorkerHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const next = await getAiFilmWorkerHealthAction();
        if (cancelled) return;
        setHealth(next);
        setError(null);
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Worker health could not be loaded.");
      }
    }
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (error) {
    return <p className="rounded-lg border border-red-900/60 bg-red-950/20 p-3 text-xs text-red-200">Worker health unavailable: {error}</p>;
  }
  if (!health) return null;
  const critical = health.status === "CRITICAL";
  const warning = health.status === "WARNING";
  return (
    <section className={`space-y-3 rounded-xl border p-4 ${critical ? "border-red-800/70 bg-red-950/20" : warning ? "border-amber-800/70 bg-amber-950/15" : "border-emerald-900/60 bg-emerald-950/10"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">Worker health &amp; queue alerts</p>
          <h3 className={`mt-1 text-sm font-semibold ${critical ? "text-red-100" : warning ? "text-amber-100" : "text-emerald-100"}`}>
            {critical ? "Action required" : warning ? "Monitor queues" : "All queues healthy"}
          </h3>
          <p className="mt-1 text-[11px] text-zinc-400">
            {health.workers.online}/{health.workers.total} worker(s) online. Polls every 30s across video editor, AI film, and AI image queues.
          </p>
        </div>
        <Link href="/admin/operations" className="rounded-lg border border-white/15 px-3 py-1.5 text-[11px] text-zinc-200 hover:bg-white/5">Open operations</Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {health.queues.map((queue) => (
          <div key={queue.kind} className="rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-zinc-400">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-200">{queue.label}</span>
              <Link href={queue.href} className="text-sky-300 hover:text-sky-200">Open</Link>
            </div>
            <p className="mt-1">Queued {queue.queuedCount} · Processing {queue.processingCount}</p>
            <p>Oldest queued {queue.oldestQueuedSeconds === null ? "n/a" : `${Math.round(queue.oldestQueuedSeconds / 60)} min`} · Stuck {queue.stuckJobIds.length}</p>
            <p>Failed 24h {queue.failedLast24h}</p>
          </div>
        ))}
      </div>
      {health.alerts.length > 0 && (
        <ul className="space-y-1.5">
          {health.alerts.map((alert) => (
            <li key={alert.id} className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border p-2.5 text-[11px] ${alert.severity === "CRITICAL" ? "border-red-800/70 bg-red-950/30 text-red-100" : "border-amber-800/60 bg-amber-950/20 text-amber-100"}`}>
              <span>
                <strong>{alert.severity === "CRITICAL" ? "CRITICAL" : "WARNING"} · {alert.title}.</strong>{" "}
                {alert.detail}
              </span>
              <Link href={alert.href} className="shrink-0 underline underline-offset-2 hover:text-white">Open</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
