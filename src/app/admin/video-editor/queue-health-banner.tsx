"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { UnifiedWorkerHealth } from "@/lib/unified-worker-health";
import { getVideoEditorWorkerHealthAction } from "./worker-ops-actions";

export default function QueueHealthBanner() {
  const [health, setHealth] = useState<UnifiedWorkerHealth | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const next = await getVideoEditorWorkerHealthAction();
        if (!cancelled) setHealth(next);
      } catch {
        // ignore transient health polling errors
      }
    }
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (!health || health.alerts.length === 0) return null;
  const critical = health.alerts.some((alert) => alert.severity === "CRITICAL");
  return (
    <div className={`space-y-1 rounded border px-3 py-2 text-xs ${critical ? "border-red-500/40 bg-red-950/30 text-red-200" : "border-amber-500/40 bg-amber-950/20 text-amber-200"}`}>
      {health.alerts.slice(0, 4).map((alert) => (
        <div key={alert.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="font-semibold">{alert.severity === "CRITICAL" ? "Critical" : "Warning"}: {alert.title}.</strong>{" "}
            {alert.detail}
          </span>
          <Link href={alert.href} className="shrink-0 underline underline-offset-2 hover:text-white">Open queue</Link>
        </div>
      ))}
      {health.alerts.length > 4 && <p className="text-[11px] opacity-80">+{health.alerts.length - 4} more worker alert(s) on the operations dashboard.</p>}
    </div>
  );
}
