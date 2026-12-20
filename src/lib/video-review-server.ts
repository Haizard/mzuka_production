import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { downloadR2Object, getR2ObjectSize, getR2ObjectStream } from "@/lib/r2";
import { downloadS3Object, getS3ObjectInfo, getS3ObjectStream } from "@/lib/s3";
import { getLocalMediaPath, streamLocalMedia } from "@/lib/video-editor-storage";
import { getReviewLinkState, type ReviewLinkState } from "@/lib/video-review";
import {
  createReviewAccessToken,
  getReviewAccessCookieName,
  hashReviewToken,
  isReviewTokenFormat,
  verifyReviewAccessToken,
} from "@/lib/video-review-crypto";

/**
 * Gap 9 — server-only review helpers. The rendered output key never leaves
 * this module: review pages and routes stream the bytes through the server.
 */

export async function loadReviewLink(token: string) {
  if (!isReviewTokenFormat(token)) return null;
  const link = await prisma.videoReviewLink.findUnique({
    where: { tokenHash: hashReviewToken(token) },
    include: {
      job: {
        select: {
          id: true,
          galleryId: true,
          status: true,
          outputKey: true,
          outputSha256: true,
          outputFilename: true,
          outputStorageProvider: true,
          plan: true,
          qualityReport: true,
        },
      },
      comments: { orderBy: { createdAt: "asc" } },
      approvals: { orderBy: { approvedAt: "desc" } },
    },
  });
  if (!link) return null;
  const state: ReviewLinkState = getReviewLinkState({ link, job: link.job });
  return { link, job: link.job, state };
}

export type LoadedReviewLink = NonNullable<Awaited<ReturnType<typeof loadReviewLink>>>;

export function getReviewSecret(): string | null {
  const secret = process.env.AUTH_SECRET;
  return secret && secret.length >= 16 ? secret : null;
}

/** True when the link has no passcode, or the reviewer already unlocked it. */
export async function hasReviewAccess(link: { id: string; passcodeHash: string | null; expiresAt: Date }): Promise<boolean> {
  if (!link.passcodeHash) return true;
  const secret = getReviewSecret();
  if (!secret) return false;
  const store = await cookies();
  const token = store.get(getReviewAccessCookieName(link.id))?.value;
  return verifyReviewAccessToken({
    token,
    linkId: link.id,
    passcodeHash: link.passcodeHash,
    secret,
  });
}

/** Sets the passcode cookie after a correct passcode. Returns false when AUTH_SECRET is missing. */
export async function grantReviewAccess(link: { id: string; passcodeHash: string; expiresAt: Date }): Promise<boolean> {
  const secret = getReviewSecret();
  if (!secret) return false;
  const expiresAtMs = Math.min(new Date(link.expiresAt).getTime(), Date.now() + 12 * 60 * 60 * 1000);
  const maxAge = Math.max(60, Math.floor((expiresAtMs - Date.now()) / 1000));
  const store = await cookies();
  store.set(
    getReviewAccessCookieName(link.id),
    createReviewAccessToken({ linkId: link.id, passcodeHash: link.passcodeHash, expiresAtMs, secret }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge,
      path: "/",
    }
  );
  return true;
}

export function getReviewOutputMimeType(filename: string | null): string {
  if (filename?.endsWith(".mov")) return "video/quicktime";
  if (filename?.endsWith(".webm")) return "video/webm";
  return "video/mp4";
}

export function hashFileSha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

/**
 * Returns the SHA-256 of a job's rendered output. Older jobs did not store it,
 * so it is computed once from the stored file and saved on the job.
 */
export async function computeVideoEditOutputSha256(job: {
  id: string;
  outputKey: string | null;
  outputStorageProvider: string;
  outputSha256: string | null;
}): Promise<string | null> {
  if (job.outputSha256) return job.outputSha256;
  if (!job.outputKey) return null;
  let sha: string;
  if (job.outputStorageProvider === "LOCAL") {
    sha = await hashFileSha256(getLocalMediaPath(job.outputKey));
  } else if (job.outputStorageProvider === "R2") {
    sha = createHash("sha256").update(await downloadR2Object(job.outputKey)).digest("hex");
  } else {
    sha = createHash("sha256").update(await downloadS3Object(job.outputKey)).digest("hex");
  }
  await prisma.videoEditJob.updateMany({
    where: { id: job.id, outputKey: job.outputKey, outputSha256: null },
    data: { outputSha256: sha },
  });
  return sha;
}

export async function recordReviewView(link: { id: string; jobId: string; viewCount: number }): Promise<void> {
  await prisma.videoReviewLink.updateMany({
    where: { id: link.id, viewCount: link.viewCount },
    data: { viewCount: { increment: 1 } },
  });
  try {
    await prisma.auditLog.create({
      data: {
        action: "VIDEO_REVIEW_VIEWED",
        entity: "VideoReviewLink",
        entityId: link.id,
        metadata: { jobId: link.jobId },
      },
    });
  } catch {
    // Audit logging must not block playback.
  }
}

function parseRangeHeader(rangeHeader: string | null, size: number): { start: number; end: number } | null | "invalid" {
  if (!rangeHeader) return null;
  const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return "invalid";
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[2] && match[1] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) {
    return "invalid";
  }
  return { start, end: Math.min(end, size - 1) };
}

function safeFilename(filename: string | null): string {
  const base = (filename ?? "review.mp4").split("/").pop() ?? "review.mp4";
  return base.replace(/[^A-Za-z0-9._-]/g, "_");
}

function addReviewSecurityHeaders(headers: Headers): void {
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
}

/**
 * Streams the rendered output through the server with HTTP Range support.
 * Works for LOCAL files, Cloudflare R2 and AWS S3 without exposing any key.
 */
export async function streamReviewOutput(input: {
  storageProvider: string;
  key: string;
  filename: string | null;
  rangeHeader: string | null;
  download: boolean;
}): Promise<Response> {
  const mimeType = getReviewOutputMimeType(input.filename);
  const filename = safeFilename(input.filename);

  if (input.storageProvider === "LOCAL") {
    const local = await streamLocalMedia(input.key, mimeType, input.rangeHeader, filename);
    const headers = new Headers(local.headers);
    addReviewSecurityHeaders(headers);
    headers.set(
      "Content-Disposition",
      `${input.download ? "attachment" : "inline"}; filename="${filename}"`
    );
    return new Response(local.body, { status: local.status, headers });
  }

  const size = input.storageProvider === "R2"
    ? await getR2ObjectSize(input.key)
    : (await getS3ObjectInfo(input.key))?.size ?? null;
  if (size === null || size <= 0) {
    return new Response("Review video not found.", { status: 404 });
  }

  const range = parseRangeHeader(input.rangeHeader, size);
  if (range === "invalid") {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${size}`, "Referrer-Policy": "no-referrer" },
    });
  }

  const stream = input.storageProvider === "R2"
    ? await getR2ObjectStream(input.key, range ?? undefined)
    : await getS3ObjectStream(input.key, range ?? undefined);
  if (!stream) return new Response("Review video not found.", { status: 404 });

  const start = range?.start ?? 0;
  const end = range?.end ?? size - 1;
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Type": mimeType,
    "Content-Length": String(end - start + 1),
    "Content-Disposition": `${input.download ? "attachment" : "inline"}; filename="${filename}"`,
  });
  addReviewSecurityHeaders(headers);
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);

  const body = Readable.toWeb(stream.body) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, { status: range ? 206 : 200, headers });
}
