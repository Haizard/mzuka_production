import { createHash } from "node:crypto";
import type { Readable } from "node:stream";

export type MediaRetentionDecision = {
  action: "keep" | "delete";
  reason: string;
};

export type RenderRetentionInput = {
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED";
  createdAt: Date | string;
  isPreview: boolean;
  approved: boolean;
  referencedByGalleryAsset: boolean;
  referencedByReviewLink: boolean;
  referencedByChildRevision: boolean;
  now?: Date | string;
};

export const MEDIA_RETENTION_RULES = {
  previewRenderDays: 30,
  failedOutputDays: 0,
  reviewCopyDaysAfterExpiry: 7,
  orphanGraceDays: 7,
  dryRunByDefault: true,
} as const;

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function ageDays(createdAt: Date | string, now: Date | string): number {
  const ms = toDate(now).getTime() - toDate(createdAt).getTime();
  return ms / (1000 * 60 * 60 * 24);
}

/**
 * Pure retention decision for a render/output. Never deletes originals; only
 * previews past the window or failed/cancelled outputs that are unreferenced.
 */
export function decideRenderRetention(input: RenderRetentionInput): MediaRetentionDecision {
  const now = input.now ?? new Date();
  const days = ageDays(input.createdAt, now);

  if (input.approved) return { action: "keep", reason: "approved" };
  if (input.referencedByGalleryAsset) return { action: "keep", reason: "referenced by gallery asset" };
  if (input.referencedByReviewLink) return { action: "keep", reason: "referenced by review link" };
  if (input.referencedByChildRevision) return { action: "keep", reason: "referenced by child revision" };

  if (input.status === "FAILED" || input.status === "CANCELLED") {
    if (days >= MEDIA_RETENTION_RULES.failedOutputDays) {
      return { action: "delete", reason: `${input.status.toLowerCase()} output` };
    }
    return { action: "keep", reason: "too recent" };
  }

  if (input.status === "COMPLETED" && input.isPreview) {
    if (days >= MEDIA_RETENTION_RULES.previewRenderDays) {
      return { action: "delete", reason: `preview older than ${MEDIA_RETENTION_RULES.previewRenderDays} days` };
    }
    return { action: "keep", reason: "preview within retention window" };
  }

  return { action: "keep", reason: "not an eligible preview or failed output" };
}

export type OrphanMatchInput = {
  key: string;
  knownKeys: Iterable<string>;
  ageDays: number;
  graceDays?: number;
};

export function isOrphanStorageObject(input: OrphanMatchInput): boolean {
  const known = new Set(input.knownKeys);
  if (known.has(input.key)) return false;
  const grace = input.graceDays ?? MEDIA_RETENTION_RULES.orphanGraceDays;
  return input.ageDays >= grace;
}

export function findDuplicateByHash<T extends { id: string; contentHash: string | null }>(
  assets: T[],
  hash: string
): T | null {
  return assets.find((asset) => asset.contentHash === hash) ?? null;
}

export async function sha256Stream(stream: Readable): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

export type StorageUsageTotals = {
  totalBytes: bigint;
  assetCount: number;
  byProvider: Record<string, { bytes: bigint; count: number }>;
};

export function computeStorageUsage(
  assets: Array<{ storageProvider: string; sizeBytes: bigint | number | null }>
): StorageUsageTotals {
  const byProvider: Record<string, { bytes: bigint; count: number }> = {};
  let totalBytes = BigInt(0);
  let assetCount = 0;
  for (const asset of assets) {
    const size = asset.sizeBytes === null ? BigInt(0) : BigInt(asset.sizeBytes);
    totalBytes += size;
    assetCount += 1;
    const entry = byProvider[asset.storageProvider] ?? { bytes: BigInt(0), count: 0 };
    entry.bytes += size;
    entry.count += 1;
    byProvider[asset.storageProvider] = entry;
  }
  return { totalBytes, assetCount, byProvider };
}

export function formatBytes(bytes: bigint | number): string {
  const n = typeof bytes === "bigint" ? Number(bytes) : bytes;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
