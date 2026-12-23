"use client";

import { useEffect, useState, useTransition } from "react";
import { createAiUsageBudgetAction, getAiOperationsDashboardAction, recoverStaleAiJobsAction } from "./actions";

type Dashboard = Awaited<ReturnType<typeof getAiOperationsDashboardAction>>;
const date = (value: string | Date | null) => value ? new Date(value).toLocaleString() : "—";

export default function OperationsClient() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const refresh = () => startTransition(async () => { try { setData(await getAiOperationsDashboardAction()); } catch (e) { setError(e instanceof Error ? e.message : "Unable to load operations."); } });
  useEffect(refresh, []);
  const recover = () => startTransition(async () => { await recoverStaleAiJobsAction(); refresh(); });
  const budget = (form: FormData) => startTransition(async () => { await createAiUsageBudgetAction({ scopeType: String(form.get("scopeType")) as "USER" | "BOOKING" | "PROJECT" | "STUDIO", scopeId: String(form.get("scopeId")), budgetUsd: String(form.get("budgetUsd")), alertThresholdPct: "80", periodStart: new Date().toISOString(), periodEnd: new Date(Date.now() + 30 * 86400000).toISOString() }); refresh(); });
  if (!data) return <main className="p-8 text-zinc-300">{error || "Loading AI operations…"}</main>;
  return <main className="space-y-8 p-6 lg:p-10">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.3em] text-cyan-400">Production reliability</p><h1 className="mt-2 text-3xl font-semibold text-white">AI operations</h1><p className="mt-2 text-sm text-zinc-400">One queue contract for video, image, and film production.</p></div><div className="flex gap-2"><button onClick={refresh} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-zinc-200">Refresh</button><button onClick={recover} disabled={pending} className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-medium text-black">Recover stale jobs</button></div></header>
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Workers" value={data.workers.length} /><Metric label="Active contracts" value={data.jobs.filter((j: any) => ["QUEUED", "PROCESSING", "RUNNING"].includes(j.status)).length} /><Metric label="Failed contracts" value={data.jobs.filter((j: any) => j.status === "FAILED").length} /><Metric label="Audit events" value={data.audits.length} /></section>
    <section className={`rounded-2xl border p-5 ${data.health.status === "CRITICAL" ? "border-red-500/40 bg-red-950/20" : data.health.status === "WARNING" ? "border-amber-500/40 bg-amber-950/10" : "border-emerald-500/30 bg-emerald-950/10"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-white">Unified queue alerts</h2>
          <p className="mt-1 text-xs text-zinc-400">
            {data.health.workers.online}/{data.health.workers.total} workers online · status {data.health.status} · generated {date(data.health.generatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          {data.health.queues.map((queue: any) => (
            <span key={queue.kind} className="rounded-full border border-white/15 px-2.5 py-1 text-zinc-300">
              {queue.label}: {queue.queuedCount} queued · {queue.processingCount} processing · {queue.failedLast24h} failed/24h
            </span>
          ))}
        </div>
      </div>
      {data.health.alerts.length === 0 ? (
        <p className="mt-3 text-xs text-emerald-300">No worker or queue alerts.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.health.alerts.map((alert: any) => (
            <li key={alert.id} className={`rounded-lg border p-3 text-xs ${alert.severity === "CRITICAL" ? "border-red-800 bg-red-950/30 text-red-100" : "border-amber-800 bg-amber-950/20 text-amber-100"}`}>
              <p><strong>{alert.severity}</strong> · {alert.title}</p>
              <p className="mt-1 opacity-80">{alert.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><h2 className="mb-4 text-lg font-medium text-white">Worker health</h2><div className="grid gap-3 md:grid-cols-3">{data.workers.map((worker: any) => { const online = Date.now() - new Date(worker.lastSeenAt).getTime() < 120000; return <div key={worker.id} className="rounded-xl border border-white/10 p-4"><div className="flex justify-between"><span className="text-white">{worker.workerId}</span><span className={online ? "text-emerald-400" : "text-red-400"}>{online ? "ONLINE" : "STALE"}</span></div><p className="mt-2 text-xs text-zinc-500">{worker.workerType} · last seen {date(worker.lastSeenAt)}</p></div>; })}</div></section>
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><h2 className="mb-4 text-lg font-medium text-white">Shared job queue</h2><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase text-zinc-500"><tr><th className="p-2">Studio</th><th className="p-2">Job</th><th className="p-2">Status</th><th className="p-2">Provider request</th><th className="p-2">Latency</th><th className="p-2">Cost</th><th className="p-2">Heartbeat</th></tr></thead><tbody>{data.jobs.map((job: any) => <tr key={job.id} className="border-t border-white/5 text-zinc-300"><td className="p-2">{job.studio}</td><td className="p-2">{job.jobType}</td><td className="p-2">{job.status}</td><td className="p-2 font-mono text-xs">{job.providerRequestId || "—"}</td><td className="p-2">{job.latencyMs ? `${job.latencyMs} ms` : "—"}</td><td className="p-2">{job.actualCostUsd ? `$${job.actualCostUsd}` : "—"}</td><td className="p-2">{date(job.heartbeatAt)}</td></tr>)}</tbody></table></div></section>
    <section className="grid gap-6 lg:grid-cols-2"><div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><h2 className="mb-4 text-lg font-medium text-white">Budget controls</h2><form action={budget} className="grid gap-3 sm:grid-cols-2"><select name="scopeType" className="rounded-lg bg-black/30 p-2 text-sm text-white"><option>STUDIO</option><option>PROJECT</option><option>BOOKING</option><option>USER</option></select><input name="scopeId" required placeholder="Scope ID" className="rounded-lg bg-black/30 p-2 text-sm text-white" /><input name="budgetUsd" required type="number" step="0.01" placeholder="Budget USD" className="rounded-lg bg-black/30 p-2 text-sm text-white" /><button className="rounded-lg bg-cyan-400 px-3 py-2 text-sm font-medium text-black">Save budget</button></form><div className="mt-5 space-y-2">{data.budgets.map((item: any) => <div key={item.id} className="flex justify-between border-t border-white/5 pt-2 text-sm text-zinc-300"><span>{item.scopeType}:{item.scopeId}</span><span>${item.usedUsd} / ${item.budgetUsd}</span></div>)}</div></div><div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><h2 className="mb-4 text-lg font-medium text-white">Audit history</h2><div className="max-h-80 space-y-3 overflow-auto">{data.audits.map((audit: any) => <div key={audit.id} className="border-b border-white/5 pb-3"><div className="flex justify-between gap-3 text-sm text-zinc-200"><span>{audit.action}</span><span className="text-xs text-zinc-500">{date(audit.createdAt)}</span></div><p className="mt-1 text-xs text-zinc-500">{audit.category || "SYSTEM"} · {audit.severity || "INFO"} · {audit.actor?.name || "System"}</p></div>)}</div></div></section>
  </main>;
}

function Metric({ label, value }: { label: string; value: number }) { return <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><p className="text-2xl font-semibold text-white">{value}</p><p className="mt-1 text-xs uppercase tracking-wider text-zinc-500">{label}</p></div>; }
