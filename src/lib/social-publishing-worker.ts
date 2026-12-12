import { mkdtemp, rm, open, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prisma } from "@/lib/db";
import { copyLocalMediaToFile } from "@/lib/video-editor-storage";
import { downloadR2ObjectToFile, generateR2DownloadUrl } from "@/lib/r2";
import { downloadS3ObjectToFile, generatePresignedDownloadUrl } from "@/lib/s3";
import { getFreshSocialAccessToken } from "@/lib/social-publishing-auth";

const MAX_PUBLISH_BYTES = 4 * 1024 * 1024 * 1024;
const YOUTUBE_CHUNK_BYTES = 8 * 1024 * 1024;
const TIKTOK_CHUNK_BYTES = 10 * 1024 * 1024;
let lastStaleJobRecoveryAt = 0;

async function providerJson(response: Response) {
  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const nested = body.error && typeof body.error === "object" ? body.error as Record<string, unknown> : {};
    throw new Error(String(nested.message ?? body.error_description ?? body.message ?? body.error ?? `Provider returned ${response.status}.`).slice(0, 700));
  }
  const result = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  if (typeof result.error === "string") throw new Error(String(result.error).slice(0, 700));
  if (result.error && typeof result.error === "object") {
    const error = result.error as Record<string, unknown>;
    if (error.code && error.code !== "ok") throw new Error(String(error.message ?? error.code).slice(0, 700));
  }
  return result;
}

async function downloadSource(job: { sourceStorageProvider: string; sourceStorageKey: string }, path: string) {
  if (job.sourceStorageProvider === "LOCAL") return copyLocalMediaToFile(job.sourceStorageKey, path, MAX_PUBLISH_BYTES);
  if (job.sourceStorageProvider === "R2") return downloadR2ObjectToFile(job.sourceStorageKey, path, MAX_PUBLISH_BYTES);
  if (job.sourceStorageProvider === "S3") return downloadS3ObjectToFile(job.sourceStorageKey, path, MAX_PUBLISH_BYTES);
  throw new Error("The selected render uses an unsupported storage provider.");
}

async function uploadChunks(url: string, path: string, bytes: number, chunkBytes: number, headers: Record<string, string>, youtube = false) {
  const file = await open(path, "r");
  try {
    let offset = 0;
    let final: Response | undefined;
    while (offset < bytes) {
      const length = Math.min(chunkBytes, bytes - offset);
      const buffer = new Uint8Array(new ArrayBuffer(length));
      const { bytesRead } = await file.read(buffer, 0, length, offset);
      if (bytesRead !== length) throw new Error("The source video changed while it was being uploaded.");
      const end = offset + length - 1;
      final = await fetch(url, { method: "PUT", headers: { ...headers, "Content-Length": String(length), "Content-Range": `bytes ${offset}-${end}/${bytes}` }, body: buffer, signal: AbortSignal.timeout(10 * 60_000) });
      if (youtube && final.status === 308) { offset += length; continue; }
      if (!final.ok) await providerJson(final);
      if (final.status === 308) { offset += length; continue; }
      if (end !== bytes - 1) throw new Error("The platform ended the resumable upload before all video chunks were sent.");
      offset += length;
    }
    if (!final) throw new Error("The video file is empty.");
    return await providerJson(final);
  } finally { await file.close(); }
}

function setting(job: { settings: unknown }, key: string, fallback: unknown) {
  if (job.settings && typeof job.settings === "object" && key in job.settings) return (job.settings as Record<string, unknown>)[key];
  return fallback;
}

async function publishYoutubeFixed(job: any, token: string, path: string, size: number) {
  const metadata = { snippet: { title: String(job.title ?? job.sourceFilename).slice(0, 100), description: `${job.caption}${setting(job, "aiGenerated", false) ? "\n\nThis video includes AI-generated content." : ""}`.slice(0, 5000), categoryId: String(setting(job, "categoryId", "22")) }, status: { privacyStatus: String(setting(job, "privacyStatus", "private")), selfDeclaredMadeForKids: Boolean(setting(job, "madeForKids", false)) } };
  const started = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": job.sourceMimeType }, body: JSON.stringify(metadata), signal: AbortSignal.timeout(60_000) });
  if (!started.ok) await providerJson(started);
  const uploadUrl = started.headers.get("location");
  if (!uploadUrl) throw new Error("YouTube did not provide a resumable upload URL.");
  const uploaded = await uploadChunks(uploadUrl, path, size, YOUTUBE_CHUNK_BYTES, { Authorization: `Bearer ${token}`, "Content-Type": job.sourceMimeType }, true);
  const videoId = String(uploaded.id ?? "");
  if (!videoId) throw new Error("YouTube completed the upload without returning a video ID.");
  return { id: videoId, url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, providerData: { privacyStatus: metadata.status.privacyStatus } };
}

async function publishTikTok(job: any, token: string, path: string, size: number) {
  const creator = await providerJson(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, body: "{}", signal: AbortSignal.timeout(30_000) }));
  const info = creator.data as Record<string, unknown> | undefined;
  const options = Array.isArray(info?.privacy_level_options) ? info.privacy_level_options.map(String) : [];
  const requestedPrivacy = String(setting(job, "privacyLevel", "SELF_ONLY"));
  if (options.length && !options.includes(requestedPrivacy)) throw new Error(`TikTok does not allow ${requestedPrivacy} for this account. Available: ${options.join(", ")}.`);
  const chunkSize = size < 5 * 1024 * 1024 ? size : Math.min(TIKTOK_CHUNK_BYTES, Math.max(5 * 1024 * 1024, Math.ceil(size / 1000 / (1024 * 1024)) * 1024 * 1024));
  const count = Math.ceil(size / chunkSize);
  const init = await providerJson(await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify({ post_info: { title: `${String(job.title ?? job.sourceFilename)}\n\n${job.caption}${setting(job, "aiGenerated", false) ? "\n\nAI-generated content." : ""}`.slice(0, 2200), privacy_level: requestedPrivacy, disable_comment: !Boolean(setting(job, "allowComments", true)), disable_duet: !Boolean(setting(job, "allowDuet", true)), disable_stitch: !Boolean(setting(job, "allowStitch", true)), is_aigc: Boolean(setting(job, "aiGenerated", false)) }, source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunkSize, total_chunk_count: count } }), signal: AbortSignal.timeout(60_000) }));
  const data = init.data as Record<string, unknown> | undefined;
  const publishId = String(data?.publish_id ?? ""); const uploadUrl = String(data?.upload_url ?? "");
  if (!publishId || !uploadUrl) throw new Error("TikTok did not create an upload session.");
  await uploadChunks(uploadUrl, path, size, chunkSize, { "Content-Type": job.sourceMimeType });
  let published: Record<string, unknown> = {};
  let state = "";
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const status = await providerJson(await fetch("https://open.tiktokapis.com/v2/post/publish/status/fetch/", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify({ publish_id: publishId }), signal: AbortSignal.timeout(30_000) }));
    published = status.data && typeof status.data === "object" ? status.data as Record<string, unknown> : {};
    state = String(published.status ?? "");
    if (["PUBLISH_COMPLETE", "FAILED", "PUBLISH_CANCELLED"].includes(state)) break;
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  if (["FAILED", "PUBLISH_CANCELLED"].includes(state)) throw new Error(String(published.fail_reason ?? `TikTok upload status: ${state}.`));
  if (state !== "PUBLISH_COMPLETE") throw new Error("TikTok is still processing this video. Check the account before retrying to avoid creating a duplicate post.");
  const postIds = Array.isArray(published.publicaly_available_post_id) ? published.publicaly_available_post_id : [];
  const postId = String(postIds[0] ?? publishId);
  return { id: postId, url: postIds.length ? `https://www.tiktok.com/@${String((info as any)?.username ?? "")}/video/${postId}` : null, providerData: { publishId, status: state || "PROCESSING", privacyLevel: requestedPrivacy } };
}

async function publishInstagram(job: any, token: string) {
  const accountId = job.connection.platformAccountId;
  let mediaUrl: string;
  if (job.sourceStorageProvider === "R2") { const signed = await generateR2DownloadUrl(job.sourceStorageKey, 4 * 60 * 60); if (!signed.success || !signed.url) throw new Error(signed.error ?? "Could not create the secure Instagram video link."); mediaUrl = signed.url; }
  else if (job.sourceStorageProvider === "S3") { const signed = await generatePresignedDownloadUrl(job.sourceStorageKey, 4 * 60 * 60); if (!signed.success || !signed.url) throw new Error(signed.error ?? "Could not create the secure Instagram video link."); mediaUrl = signed.url; }
  else throw new Error("Instagram needs the video in Cloudflare R2 or S3 so Meta can fetch it. Move this approved render to shared cloud storage first.");
  const caption = `${job.caption}${setting(job, "aiGenerated", false) ? "\n\nIncludes AI-generated content." : ""}`.slice(0, 2200);
  const graph = "https://graph.instagram.com/v27.0";
  const container = await providerJson(await fetch(`${graph}/${encodeURIComponent(accountId)}/media`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ media_type: "REELS", video_url: mediaUrl, caption, share_to_feed: String(Boolean(setting(job, "shareToFeed", true))) , access_token: token }), signal: AbortSignal.timeout(60_000) }));
  const creationId = String(container.id ?? ""); if (!creationId) throw new Error("Instagram did not return a Reel upload ID.");
  let mediaStatus = "IN_PROGRESS";
  for (let attempt = 0; attempt < 40 && mediaStatus === "IN_PROGRESS"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const status = await providerJson(await fetch(`${graph}/${encodeURIComponent(creationId)}?fields=status_code,status&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(30_000) }));
    mediaStatus = String(status.status_code ?? status.status ?? "");
    if (mediaStatus === "ERROR" || mediaStatus === "EXPIRED") throw new Error(String(status.status ?? "Instagram could not process this Reel."));
  }
  if (mediaStatus !== "FINISHED") throw new Error("Instagram is still processing the Reel. Retry publishing after the source has finished processing.");
  const published = await providerJson(await fetch(`${graph}/${encodeURIComponent(accountId)}/media_publish`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ creation_id: creationId, access_token: token }), signal: AbortSignal.timeout(60_000) }));
  const mediaId = String(published.id ?? ""); if (!mediaId) throw new Error("Instagram did not return the published Reel ID.");
  let permalink: string | null = null;
  try { const details = await providerJson(await fetch(`${graph}/${encodeURIComponent(mediaId)}?fields=permalink&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(20_000) })); permalink = typeof details.permalink === "string" ? details.permalink : null; } catch { /* publication already succeeded */ }
  return { id: mediaId, url: permalink, providerData: { creationId, status: "PUBLISHED" } };
}

export async function processNextSocialPublishingJob(): Promise<boolean> {
  const now = new Date();
  if (Date.now() - lastStaleJobRecoveryAt > 5 * 60_000) {
    lastStaleJobRecoveryAt = Date.now();
    await prisma.socialPublishJob.updateMany({ where: { status: "PROCESSING", startedAt: { lt: new Date(Date.now() - 2 * 60 * 60_000) } }, data: { status: "FAILED", error: "The publishing worker stopped during this job. Check the destination account before scheduling it again." } });
  }
  const candidate = await prisma.socialPublishJob.findFirst({ where: { status: "QUEUED", OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }], connection: { is: { status: "ACTIVE" } } }, orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }], include: { connection: true } });
  if (!candidate?.connection) return false;
  const claimed = await prisma.socialPublishJob.updateMany({ where: { id: candidate.id, status: "QUEUED" }, data: { status: "PROCESSING", startedAt: now, error: null } });
  if (!claimed.count) return false;
  let tempDirectory = "";
  try {
    const token = await getFreshSocialAccessToken(candidate.connection);
    if (candidate.platform === "INSTAGRAM") {
      const result = await publishInstagram(candidate, token);
      await prisma.socialPublishJob.update({ where: { id: candidate.id }, data: { status: "PUBLISHED", publishedAt: new Date(), externalPostId: result.id, externalPostUrl: result.url, providerData: result.providerData } });
      return true;
    }
    tempDirectory = await mkdtemp(join(tmpdir(), "mzuka-social-publish-"));
    const path = join(tempDirectory, "source-video");
    await downloadSource(candidate, path);
    const stats = await stat(path);
    if (!stats.size || stats.size > MAX_PUBLISH_BYTES) throw new Error("The approved render is empty or exceeds the 4 GB publishing limit.");
    const result = candidate.platform === "YOUTUBE" ? await publishYoutubeFixed(candidate, token, path, stats.size) : await publishTikTok(candidate, token, path, stats.size);
    await prisma.socialPublishJob.update({ where: { id: candidate.id }, data: { status: "PUBLISHED", publishedAt: new Date(), externalPostId: result.id, externalPostUrl: result.url, providerData: result.providerData as object } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Publishing failed.";
    await prisma.socialPublishJob.update({ where: { id: candidate.id }, data: { status: "FAILED", error: message.slice(0, 4000) } });
    console.error(`[social-publisher] Job ${candidate.id} failed: ${message}`);
  } finally { if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined); }
  return true;
}
