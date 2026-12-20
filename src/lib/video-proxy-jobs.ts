// Proxy job worker helpers (docs/editor-production-gaps.md, Gap 1).
// Generates and stores small proxy copies of source videos so the editor can scrub fast.
import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { prisma } from "@/lib/db";
import { buildS3Key, deleteS3Object, downloadS3ObjectToFile, uploadFileToS3 } from "@/lib/s3";
import { deleteR2Object, downloadR2ObjectToFile, uploadFileToR2 } from "@/lib/r2";
import {
  copyFileToLocalMedia,
  copyLocalMediaToFile,
  createLocalMediaKey,
  removeLocalMediaFile,
} from "@/lib/video-editor-storage";
import {
  buildProxyFfmpegArgs,
  buildSourceFingerprint,
  getProxyGenerationTimeoutSeconds,
  isProxyStale,
  shouldBuildProxy,
  type ProxyProfile,
} from "@/lib/video-proxy";

const MAX_PROXY_SOURCE_BYTES = 2_000_000_000;
const MAX_PROXY_OUTPUT_BYTES = 2_000_000_000;

function runFfmpeg(args: string[], timeoutMs: number): Promise<{ exitCode: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error("ffmpeg is not available."));
      return;
    }
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 20_000) stderr = stderr.slice(-20_000);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve({ exitCode: 124, stderr: stderr || "Proxy generation timed out." });
        return;
      }
      resolve({ exitCode: code ?? 1, stderr });
    });
  });
}

function sourceFingerprintForAsset(asset: {
  originalKey: string;
  sizeBytes: bigint | null;
}): string {
  return buildSourceFingerprint({ key: asset.originalKey, sizeBytes: asset.sizeBytes ?? BigInt(0) });
}

/**
 * Queue a proxy job when the source needs one and the current proxy is missing or stale.
 * Returns the proxy profile that was queued, or null when no proxy is needed.
 */
export async function enqueueProxyIfNeeded(mediaAssetId: string): Promise<ProxyProfile | null> {
  const asset = await prisma.mediaAsset.findUnique({
    where: { id: mediaAssetId },
    select: { id: true, kind: true, originalKey: true, sizeBytes: true, width: true, height: true, mimeType: true },
  });
  if (!asset || asset.kind !== "VIDEO") return null;

  const decision = shouldBuildProxy({
    width: asset.width,
    height: asset.height,
    codec: asset.mimeType,
    bitDepth: 8,
  });
  if (!decision.build) return null;

  const fingerprint = sourceFingerprintForAsset(asset);
  const existing = await prisma.mediaProxy.findUnique({
    where: { mediaAssetId_profile: { mediaAssetId: asset.id, profile: decision.profile } },
    select: { id: true, status: true, sourceFingerprint: true },
  });
  if (existing?.status === "READY" && !isProxyStale(existing.sourceFingerprint, fingerprint)) {
    return null;
  }

  await prisma.mediaProxy.upsert({
    where: { mediaAssetId_profile: { mediaAssetId: asset.id, profile: decision.profile } },
    create: {
      mediaAssetId: asset.id,
      profile: decision.profile,
      storageProvider: "S3",
      storageKey: "pending",
      sourceFingerprint: fingerprint,
      status: "QUEUED",
    },
    update: {
      sourceFingerprint: fingerprint,
      status: existing?.status === "READY" ? "STALE" : "QUEUED",
    },
  });
  return decision.profile;
}

/** Mark every proxy for an asset as stale so the next worker pass rebuilds it. */
export async function markProxiesStaleForAsset(mediaAssetId: string): Promise<number> {
  const result = await prisma.mediaProxy.updateMany({
    where: { mediaAssetId, status: { in: ["QUEUED", "RUNNING", "READY"] } },
    data: { status: "STALE" },
  });
  return result.count;
}

/** Relink: after the source key changes, force proxies to rebuild. */
export async function relinkProxiesForAsset(mediaAssetId: string): Promise<number> {
  const result = await prisma.mediaProxy.updateMany({
    where: { mediaAssetId },
    data: { status: "QUEUED", storageKey: "pending" },
  });
  return result.count;
}

/** Delete stored proxy objects and rows for an asset. */
export async function deleteProxyObjectsForAsset(mediaAssetId: string): Promise<number> {
  const proxies = await prisma.mediaProxy.findMany({
    where: { mediaAssetId },
    select: { id: true, storageKey: true, storageProvider: true },
  });
  for (const proxy of proxies) {
    if (!proxy.storageKey || proxy.storageKey === "pending") continue;
    try {
      if (proxy.storageProvider === "LOCAL") await removeLocalMediaFile(proxy.storageKey);
      else if (proxy.storageProvider === "R2") await deleteR2Object(proxy.storageKey);
      else await deleteS3Object(proxy.storageKey);
    } catch (error) {
      console.warn(`[video-proxy] Could not delete proxy object ${proxy.storageKey}:`, error instanceof Error ? error.message : error);
    }
  }
  if (proxies.length) await prisma.mediaProxy.deleteMany({ where: { id: { in: proxies.map((p) => p.id) } } });
  return proxies.length;
}

/** Return the READY proxy key for an asset, or null. */
export async function getReadyProxyKey(mediaAssetId: string): Promise<{ storageProvider: string; storageKey: string } | null> {
  const proxy = await prisma.mediaProxy.findFirst({
    where: { mediaAssetId, status: "READY", storageKey: { not: "pending" } },
    orderBy: { createdAt: "asc" },
    select: { storageProvider: true, storageKey: true },
  });
  return proxy ?? null;
}

/** Claim and process one QUEUED or STALE proxy job. Returns true when a job was processed. */
export async function processNextMediaProxy(): Promise<boolean> {
  const candidate = await prisma.mediaProxy.findFirst({
    where: { status: { in: ["QUEUED", "STALE"] } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!candidate) return false;

  const claim = await prisma.mediaProxy.updateMany({
    where: { id: candidate.id, status: { in: ["QUEUED", "STALE"] } },
    data: { status: "RUNNING" },
  });
  if (claim.count === 0) return false;

  const proxy = await prisma.mediaProxy.findUnique({
    where: { id: candidate.id },
    include: {
      mediaAsset: {
        select: {
          id: true,
          storageProvider: true,
          originalKey: true,
          mimeType: true,
          sizeBytes: true,
          gallery: { select: { bookingId: true } },
        },
      },
    },
  });
  if (!proxy) return false;

  const workspace = await mkdtemp(join(tmpdir(), "mg-video-proxy-"));
  try {
    const asset = proxy.mediaAsset;
    const sourcePath = join(workspace, "source");
    const outputPath = join(workspace, "proxy.mp4");
    if (asset.storageProvider === "LOCAL") {
      await copyLocalMediaToFile(asset.originalKey, sourcePath, MAX_PROXY_SOURCE_BYTES);
    } else if (asset.storageProvider === "R2") {
      await downloadR2ObjectToFile(asset.originalKey, sourcePath, MAX_PROXY_SOURCE_BYTES);
    } else {
      await downloadS3ObjectToFile(asset.originalKey, sourcePath, MAX_PROXY_SOURCE_BYTES);
    }

    const result = await runFfmpeg(buildProxyFfmpegArgs(sourcePath, outputPath), getProxyGenerationTimeoutSeconds(0));
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.slice(-600) || "Proxy generation failed.");
    }
    const outputStats = await stat(outputPath);
    if (outputStats.size <= 0 || outputStats.size > MAX_PROXY_OUTPUT_BYTES) {
      throw new Error("Proxy output is empty or too large.");
    }

    const storageProvider = asset.storageProvider;
    const filename = `proxy-${asset.id}-${proxy.profile}.mp4`;
    const storageKey = storageProvider === "LOCAL"
      ? createLocalMediaKey("outputs", filename)
      : buildS3Key(asset.gallery.bookingId, "edited", filename);
    if (storageProvider === "LOCAL") {
      await copyFileToLocalMedia(outputPath, storageKey, MAX_PROXY_OUTPUT_BYTES);
    } else if (storageProvider === "R2") {
      await uploadFileToR2(storageKey, outputPath, "video/mp4");
    } else {
      await uploadFileToS3(storageKey, outputPath, "video/mp4");
    }

    await prisma.mediaProxy.update({
      where: { id: proxy.id },
      data: {
        storageProvider,
        storageKey,
        sizeBytes: BigInt(outputStats.size),
        status: "READY",
        sourceFingerprint: sourceFingerprintForAsset(asset),
      },
    });
    console.info(`[video-proxy] Built proxy ${proxy.id} for asset ${asset.id}.`);
    return true;
  } catch (error) {
    console.error(`[video-proxy] Proxy ${proxy.id} failed:`, error instanceof Error ? error.message : error);
    await prisma.mediaProxy.update({ where: { id: proxy.id }, data: { status: "FAILED" } }).catch(() => undefined);
    return true;
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
