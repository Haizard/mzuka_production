"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Link2 } from "lucide-react";
import { listMediaAssetsForRelinkAction, relinkMediaAssetAction } from "@/app/admin/galleries/media-lifecycle-actions";

type Asset = { id: string; filename: string; galleryId: string; archivedAt: Date | null };

export default function RelinkPicker() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [oldId, setOldId] = useState("");
  const [newId, setNewId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setAssets(await listMediaAssetsForRelinkAction());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load assets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const relink = async () => {
    if (!oldId || !newId || oldId === newId) {
      setError("Choose two different assets.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await relinkMediaAssetAction(oldId, newId);
      setNotice("Assets relinked. The old asset now points to the new one.");
      setOldId("");
      setNewId("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not relink.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-white/10 bg-[var(--surface)] p-4 space-y-3">
      <h3 className="text-sm font-semibold text-white">Relink media asset</h3>
      {loading ? (
        <p className="text-xs text-zinc-500">Loading assets…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Old asset
              <select value={oldId} onChange={(e) => setOldId(e.target.value)} className="mt-1 w-full rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white">
                <option value="">Select…</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>{a.filename} {a.archivedAt ? "(archived)" : ""}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              New asset
              <select value={newId} onChange={(e) => setNewId(e.target.value)} className="mt-1 w-full rounded border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white">
                <option value="">Select…</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>{a.filename}</option>
                ))}
              </select>
            </label>
          </div>
          {error && <p className="text-xs text-red-300">{error}</p>}
          {notice && <p className="text-xs text-emerald-300">{notice}</p>}
          <button onClick={() => void relink()} disabled={busy} className="inline-flex items-center gap-2 rounded border border-white/20 px-3 py-1.5 text-xs text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            Relink
          </button>
        </>
      )}
    </div>
  );
}
