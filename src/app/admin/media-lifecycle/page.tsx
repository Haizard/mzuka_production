import { requireAdminAccess } from "@/lib/admin-permissions";
import { getStorageUsageAction } from "@/app/admin/galleries/media-lifecycle-actions";
import CleanupPanel from "./cleanup-panel";
import RelinkPicker from "./relink-picker";

export default async function MediaLifecyclePage() {
  await requireAdminAccess("/admin/galleries");
  const usage = await getStorageUsageAction();

  return (
    <main className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-widest text-[var(--gold)]">MG AI Command Center</p>
        <h2 className="text-2xl font-bold text-white mt-1">Media Lifecycle</h2>
        <p className="mt-1 text-sm text-zinc-400">Storage usage, dedupe and cleanup (Gap 11)</p>
      </div>

      <div className="rounded-lg border border-white/10 bg-[var(--surface)] p-4">
        <h3 className="text-sm font-semibold text-white mb-2">Storage usage</h3>
        <p className="text-xs text-zinc-300">Assets: {usage.assetCount}</p>
        <p className="text-xs text-zinc-300">Total bytes: {usage.totalBytes}</p>
        <ul className="mt-2 text-xs text-zinc-400">
          {Object.entries(usage.byProvider).map(([k, v]) => (
            <li key={k}>{k}: {v.count} assets, {v.bytes} bytes</li>
          ))}
        </ul>
      </div>

      <CleanupPanel />
      <RelinkPicker />
    </main>
  );
}
