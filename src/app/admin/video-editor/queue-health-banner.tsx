"use client";

import { useEffect, useState } from "react";
import { getVideoQueueHealthAction } from "./worker-ops-actions";

const THRESHOLD_SECONDS = 10 * 60;

export default function QueueHealthBanner() {
  const [oldest, setOldest] = useState<number | null>(null);
  const [stuck, setStuck] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const h = await getVideoQueueHealthAction();
        if (cancelled) return;
        setOldest(h.oldestQueuedSeconds);
        setStuck(h.stuckJobIds);
      } catch {
        // ignore
      }
    }
    load();
    const t = setInterval(load, 30000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  if ((oldest === null || oldest < THRESHOLD_SECONDS) && stuck.length === 0) return null;
  return (
    <div className="rounded border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200">
      {oldest !== null && oldest >= THRESHOLD_SECONDS && (
        <span>Oldest queued job is {Math.round(oldest / 60)} min old. </span>
      )}
      {stuck.length > 0 && <span>{stuck.length} stuck job(s). </span>}
    </div>
  );
}
