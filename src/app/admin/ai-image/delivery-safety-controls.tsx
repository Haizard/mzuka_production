"use client";

import { useState } from "react";
import { updateAiImageDeliverySafetyAction } from "./actions";

type SafetyAsset = {
  id: string;
  reviewStatus: string;
  rightsConfirmed: boolean;
  safeForDelivery: boolean;
  watermarkPolicy: string | null;
};

export function DeliverySafetyControls({ asset, disabled, onSaved }: { asset: SafetyAsset; disabled: boolean; onSaved: () => void }) {
  const [rightsConfirmed, setRightsConfirmed] = useState(asset.rightsConfirmed);
  const [safeForDelivery, setSafeForDelivery] = useState(asset.safeForDelivery);
  const [watermarkPolicy, setWatermarkPolicy] = useState(asset.watermarkPolicy ?? "SUBTLE");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = async () => {
    setSaving(true); setMessage(null);
    const result = await updateAiImageDeliverySafetyAction({ assetId: asset.id, rightsConfirmed, safeForDelivery, watermarkPolicy });
    if (!result.success) setMessage(result.error ?? "Could not save the checklist.");
    else { setMessage("Checklist saved"); onSaved(); }
    setSaving(false);
  };

  return <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-[10px]">
    <div className="font-medium text-zinc-300">Delivery readiness</div>
    <label className="flex items-start gap-2 text-zinc-400"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} disabled={disabled || saving} className="mt-0.5 accent-violet-500" />I confirm the source assets and likeness rights are cleared.</label>
    <label className="flex items-start gap-2 text-zinc-400"><input type="checkbox" checked={safeForDelivery} onChange={(event) => setSafeForDelivery(event.target.checked)} disabled={disabled || saving || asset.reviewStatus !== "APPROVED"} className="mt-0.5 accent-violet-500" />I checked this image for unsafe, private, or unintended content.</label>
    <label className="block text-zinc-400">Watermark policy<select value={watermarkPolicy} onChange={(event) => setWatermarkPolicy(event.target.value)} disabled={disabled || saving} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-200"><option value="SUBTLE">Subtle watermark</option><option value="REQUIRED">Required watermark</option><option value="NONE">No watermark</option></select></label>
    <div className="flex items-center justify-between gap-2"><button type="button" onClick={() => void save()} disabled={disabled || saving} className="rounded border border-sky-800 px-2 py-1 text-sky-200 disabled:opacity-40">{saving ? "Saving…" : "Save checklist"}</button>{message && <span className={message === "Checklist saved" ? "text-emerald-300" : "text-red-300"}>{message}</span>}</div>
  </div>;
}
