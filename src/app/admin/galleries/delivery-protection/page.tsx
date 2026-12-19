"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Search, ShieldBan } from "lucide-react";
import {
  createVideoDeliveryAction,
  listVideoDeliveriesAction,
  revokeVideoDeliveryAction,
  traceWatermarkCodeAction,
} from "../delivery-protection-actions";

type Delivery = Awaited<ReturnType<typeof listVideoDeliveriesAction>>[number];

export default function DeliveryProtectionPage() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [galleryAssetId, setGalleryAssetId] = useState("");
  const [clientId, setClientId] = useState("");
  const [jobId, setJobId] = useState("");
  const [outputSha256, setOutputSha256] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const [traceCode, setTraceCode] = useState("");
  const [traceResult, setTraceResult] = useState<unknown>(null);

  const [revokeId, setRevokeId] = useState("");
  const [revokeReason, setRevokeReason] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setDeliveries(await listVideoDeliveriesAction());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deliveries.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = async () => {
    if (!outputSha256.trim()) {
      setError("Output SHA-256 is required.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createVideoDeliveryAction({
        galleryAssetId: galleryAssetId.trim() || undefined,
        clientId: clientId.trim() || undefined,
        jobId: jobId.trim() || undefined,
        outputSha256: outputSha256.trim(),
        expiresAt: expiresAt.trim() || undefined,
      });
      if (!result.success) {
        setError("Could not create delivery.");
        return;
      }
      setNotice(`Created delivery ${result.deliveryId}. Watermark code: ${result.watermarkCode}`);
      setOutputSha256("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create delivery.");
    } finally {
      setBusy(false);
    }
  };

  const trace = async () => {
    if (!traceCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setTraceResult(await traceWatermarkCodeAction(traceCode.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not trace code.");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!revokeId.trim() || !revokeReason.trim()) {
      setError("Delivery id and reason are required.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await revokeVideoDeliveryAction(revokeId.trim(), revokeReason.trim());
      setNotice("Delivery revoked.");
      setRevokeId("");
      setRevokeReason("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke delivery.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-widest text-[var(--gold)]">MG AI Command Center</p>
        <h2 className="text-2xl font-bold text-white mt-1">Delivery protection</h2>
        <p className="mt-1 text-sm text-zinc-400">Create deliveries, trace watermark codes, revoke leaks (Gap 14)</p>
      </div>

      {error && <p className="rounded border border-red-900/70 bg-red-950/30 p-2 text-xs text-red-300">{error}</p>}
      {notice && <p className="rounded border border-emerald-900/70 bg-emerald-950/30 p-2 text-xs text-emerald-300">{notice}</p>}

      <section className="space-y-3 rounded-lg border border-white/10 bg-[var(--surface)] p-4">
        <h3 className="text-sm font-semibold text-white">Create delivery</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input value={galleryAssetId} onChange={(e) => setGalleryAssetId(e.target.value)} placeholder="Gallery asset id (optional)" className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Client id (optional)" className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <input value={jobId} onChange={(e) => setJobId(e.target.value)} placeholder="Job id (optional)" className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <input value={outputSha256} onChange={(e) => setOutputSha256(e.target.value)} placeholder="Output SHA-256 (required)" className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <input value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} placeholder="Expires at (ISO, optional)" className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
        </div>
        <button onClick={() => void create()} disabled={busy} className="inline-flex items-center gap-2 rounded border border-white/20 px-3 py-1.5 text-xs text-white disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Create delivery
        </button>
      </section>

      <section className="space-y-3 rounded-lg border border-white/10 bg-[var(--surface)] p-4">
        <h3 className="text-sm font-semibold text-white">Trace a copy</h3>
        <div className="flex gap-2">
          <input value={traceCode} onChange={(e) => setTraceCode(e.target.value)} placeholder="Watermark code" className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <button onClick={() => void trace()} disabled={busy} className="inline-flex items-center gap-2 rounded border border-white/20 px-3 py-1.5 text-xs text-white disabled:opacity-50">
            <Search className="h-3.5 w-3.5" /> Trace
          </button>
        </div>
        {traceResult !== null && (
          <pre className="max-h-48 overflow-auto rounded bg-black/40 p-2 text-xs text-zinc-300">{JSON.stringify(traceResult, null, 2)}</pre>
        )}
      </section>

      <section className="space-y-3 rounded-lg border border-white/10 bg-[var(--surface)] p-4">
        <h3 className="text-sm font-semibold text-white">Revoke delivery</h3>
        <div className="flex gap-2">
          <input value={revokeId} onChange={(e) => setRevokeId(e.target.value)} placeholder="Delivery id" className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <input value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} placeholder="Reason" className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" />
          <button onClick={() => void revoke()} disabled={busy} className="inline-flex items-center gap-2 rounded border border-red-900/70 px-3 py-1.5 text-xs text-red-300 disabled:opacity-50">
            <ShieldBan className="h-3.5 w-3.5" /> Revoke
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-white/10 bg-[var(--surface)] p-4">
        <h3 className="text-sm font-semibold text-white">Recent deliveries</h3>
        {loading ? (
          <p className="text-xs text-zinc-500">Loading…</p>
        ) : deliveries.length === 0 ? (
          <p className="text-xs text-zinc-500">No deliveries yet.</p>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-auto text-xs text-zinc-300">
            {deliveries.map((d) => (
              <li key={d.id} className="rounded border border-white/10 bg-black/30 p-2">
                <div className="flex justify-between">
                  <span className="font-mono">{d.id}</span>
                  <span>{d.revoked ? "revoked" : "active"} · downloads {d.downloadCount}</span>
                </div>
                <div className="text-zinc-500">code {d.watermarkCode} · {d.deliveredAt ? new Date(d.deliveredAt).toLocaleString() : ""}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
