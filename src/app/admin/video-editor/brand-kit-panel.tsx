"use client";

import { useState } from "react";
import { createBrandKitAction, getBrandKitSnapshotAction } from "./actions";
import {
  applyBrandKitToPlan,
  createBrandKitSnapshot,
  type BrandKitFont,
  type BrandKitLogoPlacement,
  type BrandKitTokens,
} from "@/lib/brand-kits";

export interface BrandKitListItem {
  id: string;
  name: string;
  version: number;
  clientId: string | null;
  lockedFields: string[];
  tokens: BrandKitTokens;
  assets: Array<{ id: string; kind: string; name: string; mimeType: string; storageProvider: "LOCAL" | "R2" | "S3"; storageKey: string; meta: Record<string, unknown> }>;
}

function snapshotFromList(kit: BrandKitListItem) {
  const logos: BrandKitLogoPlacement[] = kit.assets.filter((asset) => asset.kind === "LOGO").map((asset) => {
    const meta = asset.meta ?? {};
    const position = meta.position === "top-left" || meta.position === "bottom-left" || meta.position === "bottom-right" || meta.position === "custom"
      ? meta.position
      : "top-right";
    const base = {
      assetKey: asset.id,
      widthRatio: typeof meta.widthRatio === "number" ? meta.widthRatio : 0.12,
      opacity: typeof meta.opacity === "number" ? meta.opacity : 1,
      marginRatio: typeof meta.marginRatio === "number" ? meta.marginRatio : 0.04,
      safeAreaLock: true,
    };
    return position === "custom" && typeof meta.x === "number" && typeof meta.y === "number"
      ? { ...base, position: "custom" as const, x: meta.x, y: meta.y }
      : { ...base, position: position === "custom" ? "top-right" as const : position };
  });
  const fonts: BrandKitFont[] = kit.assets.filter((asset) => asset.kind === "FONT").map((asset) => ({
    id: typeof asset.meta.fontId === "string" ? asset.meta.fontId : asset.id,
    family: typeof asset.meta.family === "string" ? asset.meta.family : asset.name,
    assetKey: asset.id,
    cssStack: `'${String(asset.meta.family ?? asset.name).replace(/'/g, "")}', Arial, sans-serif`,
  }));
  return createBrandKitSnapshot({
    id: kit.id,
    name: kit.name,
    version: kit.version,
    tokens: kit.tokens,
    logos,
    fonts,
    lockedFields: kit.lockedFields.filter((field): field is "tokens" | "logo" | "font" => field === "tokens" || field === "logo" || field === "font"),
  });
}

export function BrandKitPanel(props: {
  brandKits: BrandKitListItem[];
  durationSeconds: number;
  onApply: (snapshot: ReturnType<typeof createBrandKitSnapshot>, insertLowerThirdAtSeconds: number) => void;
  onRefresh: () => Promise<void> | void;
}) {
  const [name, setName] = useState("");
  const [tokenDraft, setTokenDraft] = useState<BrandKitTokens>({
    primary: "#111827", secondary: "#374151", accent: "#f59e0b", background: "#000000", text: "#ffffff",
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await createBrandKitAction({ name, tokens: tokenDraft, lockedFields: [] });
      if (!result.success) {
        setNotice(result.error);
        return;
      }
      setName("");
      setNotice(`Created “${result.kit.name}” (version ${result.kit.version}).`);
      await props.onRefresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create the brand kit.");
    } finally {
      setBusy(false);
    }
  };

  const apply = async (kit: BrandKitListItem) => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await getBrandKitSnapshotAction(kit.id);
      const snapshot = result.success ? result.snapshot : snapshotFromList(kit);
      props.onApply(createBrandKitSnapshot(snapshot), Math.max(0, props.durationSeconds - 4));
      setNotice(`Applied “${snapshot.name}” version ${snapshot.version}. This draft keeps that version if the kit changes later.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not apply the brand kit.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded border border-fuchsia-900/60 bg-fuchsia-950/10 p-3 sm:col-span-2">
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-fuchsia-200">Brand kits</h4>
        <p className="mt-1 text-[10px] text-zinc-500">
          Apply studio colours, logo assets and heading font defaults to this draft. Editing a kit later does not change this draft or finished jobs.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {props.brandKits.map((kit) => (
          <button
            key={kit.id}
            type="button"
            disabled={busy}
            onClick={() => void apply(kit)}
            className="rounded border border-fuchsia-700 px-2 py-1 text-xs text-fuchsia-100 hover:bg-fuchsia-950/50 disabled:opacity-40"
          >
            Apply {kit.name} · v{kit.version}
          </button>
        ))}
        {props.brandKits.length === 0 && <span className="text-[10px] text-zinc-600">No brand kits yet.</span>}
      </div>
      <details className="rounded border border-zinc-800 bg-zinc-950/50 p-2">
        <summary className="cursor-pointer text-[11px] text-zinc-300">Create brand kit</summary>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="space-y-0.5 text-[10px] text-zinc-400">
            <span>Name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Client brand name" className="block w-44 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white" />
          </label>
          {([
            ["primary", "Primary"],
            ["secondary", "Secondary"],
            ["accent", "Accent"],
            ["background", "Background"],
            ["text", "Text"],
          ] as const).map(([key, label]) => (
            <label key={key} className="space-y-0.5 text-[10px] text-zinc-400">
              <span>{label}</span>
              <input
                type="color"
                value={tokenDraft[key]}
                onChange={(event) => setTokenDraft((current) => ({ ...current, [key]: event.target.value }))}
                className="block h-8 w-12 rounded border border-zinc-700 bg-zinc-950"
              />
            </label>
          ))}
          <button
            type="button"
            disabled={busy || name.trim().length < 2}
            onClick={() => void create()}
            className="rounded border border-fuchsia-700 px-2.5 py-1.5 text-xs text-fuchsia-100 disabled:opacity-40"
          >
            Create kit
          </button>
        </div>
        <p className="mt-1 text-[10px] text-zinc-500">
          Logo and font files are added to a kit in the studio management step; the draft uses any assets already in the kit.
        </p>
      </details>
      {notice && <p role="status" className="text-[10px] text-sky-200">{notice}</p>}
    </div>
  );
}
