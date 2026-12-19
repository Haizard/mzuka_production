import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type { Readable } from "stream";

// ── S3 client singleton ───────────────────────────────────────────────────────

function getS3Client() {
  const region = process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!region || !accessKeyId || !secretAccessKey) {
    throw new Error("AWS credentials not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY.");
  }

  return new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

function getBucket() {
  const bucket = process.env.AWS_S3_BUCKET;
  if (!bucket) throw new Error("AWS_S3_BUCKET not configured.");
  return bucket;
}

export function isS3StorageConfigured() {
  return Boolean(process.env.AWS_REGION && process.env.AWS_S3_BUCKET
    && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

export function getS3BucketName() {
  return getBucket();
}

// ── Key builders — booking-based folder structure ─────────────────────────────
// s3://mzukapruduction/bookings/{bookingId}/raw/        ← originals
// s3://mzukapruduction/bookings/{bookingId}/edited/     ← post-processed
// s3://mzukapruduction/bookings/{bookingId}/previews/   ← watermarked JPEGs

export type MediaFolder = "raw" | "edited" | "previews";

export function buildS3Key(
  bookingId: string,
  folder: MediaFolder,
  filename: string
): string {
  // Sanitise filename — no path traversal, no spaces
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `bookings/${bookingId}/${folder}/${safe}`;
}

/** Derive preview key from raw key */
export function rawKeyToPreviewKey(rawKey: string): string {
  return rawKey.replace(/^bookings\/([^/]+)\/raw\//, "bookings/$1/previews/");
}

// ── Allowed types ─────────────────────────────────────────────────────────────

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg", "image/jpg", "image/png", "image/webp",
]);

/**
 * Import matrix for source video. The editor never transcodes on import: each of
 * these containers is decoded by the bundled FFmpeg, so widening this list is
 * what lets a ProRes, DNxHR, MPEG-TS or WebM camera file straight into a project.
 */
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/x-matroska",
  "video/webm",
  "video/x-msvideo",
  "video/mpeg",
  "video/mp2t",
  "video/x-m4v",
  "application/mxf",
  "video/ogg",
  "application/ogg",
  "video/x-flv",
  "video/3gpp",
  "video/3gpp2",
  "video/x-ms-wmv",
  "video/x-ms-asf",
  "video/mp4v-es",
  "video/av1",
  "video/x-av1",
  "video/x-f4v",
  "application/x-mpegURL",
  "video/x-matroska-3d",
]);

const IMAGE_EXTENSIONS = [
  "jpg", "jpeg", "png", "webp",
  "raw", "dng", "cr2", "cr3", "nef", "arw", "orf", "rw2", "raf", "pef", "srw", "dcr", "kdc", "mrw",
] as const;
const VIDEO_EXTENSIONS = [
  "mp4", "mov", "m4v", "mkv", "webm", "avi",
  "mpg", "mpeg", "ts", "m2ts", "mts", "mxf",
  "ogg", "ogv", "flv", "f4v", "3gp", "3g2",
  "wmv", "asf", "av1", "ivf", "vob", "m2v",
  "mp2", "mpe", "m1v", "m4p", "m4b",
] as const;
const ALLOWED_EXTENSIONS = new Set<string>([...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS]);

/** Browsers and some S3 clients send no useful MIME type for these containers. */
const GENERIC_MIME_TYPES = new Set(["", "application/octet-stream", "binary/octet-stream"]);

const MAX_IMAGE_BYTES = 100 * 1024 * 1024;  // 100 MB
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export interface FileValidation {
  valid: boolean;
  error?: string;
  kind?: "PHOTO" | "VIDEO";
}

export function validateMediaFile(
  mimeType: string,
  filename: string,
  sizeBytes?: number
): FileValidation {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `File extension .${ext} not allowed. Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}`,
    };
  }

  const videoByMime = ALLOWED_VIDEO_TYPES.has(normalizedMime);
  const videoByExtension = (VIDEO_EXTENSIONS as readonly string[]).includes(ext) &&
    GENERIC_MIME_TYPES.has(normalizedMime);
  const imageByExtension = (IMAGE_EXTENSIONS as readonly string[]).includes(ext) &&
    GENERIC_MIME_TYPES.has(normalizedMime);

  if (ALLOWED_IMAGE_TYPES.has(normalizedMime) || imageByExtension) {
    if (sizeBytes && sizeBytes > MAX_IMAGE_BYTES) {
      return { valid: false, error: `Image too large. Max ${MAX_IMAGE_BYTES / 1024 / 1024}MB` };
    }
    return { valid: true, kind: "PHOTO" };
  }

  if (videoByMime || videoByExtension) {
    if (sizeBytes && sizeBytes > MAX_VIDEO_BYTES) {
      return { valid: false, error: `Video too large. Max ${MAX_VIDEO_BYTES / 1024 / 1024}MB` };
    }
    return { valid: true, kind: "VIDEO" };
  }

  return { valid: false, error: `MIME type ${mimeType} not allowed` };
}

// ── Presigned upload URL (browser → S3 directly) ─────────────────────────────

export interface UploadUrlResult {
  success: boolean;
  uploadUrl?: string;
  s3Key?: string;
  error?: string;
}

export async function generateS3UploadUrl(
  bookingId: string,
  filename: string,
  mimeType: string,
  folder: MediaFolder = "raw",
  sizeBytes?: number
): Promise<UploadUrlResult> {
  try {
    const validation = validateMediaFile(mimeType, filename, sizeBytes);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const s3 = getS3Client();
    const bucket = getBucket();
    const key = buildS3Key(bookingId, folder, filename);

    const command = new PutObjectCommand({
      Bucket:      bucket,
      Key:         key,
      ContentType: mimeType,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });

    return { success: true, uploadUrl, s3Key: key };
  } catch (error) {
    console.error("[s3] generateS3UploadUrl error:", error);
    return { success: false, error: "Failed to generate upload URL" };
  }
}

export const LONGFORM_UPLOAD_PART_BYTES = 64 * 1024 * 1024;

export async function createS3MultipartUpload(bookingId: string, filename: string, mimeType: string) {
  const key = buildS3Key(bookingId, "raw", filename);
  const result = await getS3Client().send(new CreateMultipartUploadCommand({ Bucket: getBucket(), Key: key, ContentType: mimeType }));
  if (!result.UploadId) throw new Error("S3 did not return a multipart upload ID.");
  return { key, uploadId: result.UploadId, partSize: LONGFORM_UPLOAD_PART_BYTES };
}

export async function signS3MultipartUploadPart(key: string, uploadId: string, partNumber: number) {
  return getSignedUrl(getS3Client(), new UploadPartCommand({ Bucket: getBucket(), Key: key, UploadId: uploadId, PartNumber: partNumber }), { expiresIn: 3600 });
}

export async function completeS3MultipartUpload(key: string, uploadId: string, parts: Array<{ PartNumber: number; ETag: string }>) {
  await getS3Client().send(new CompleteMultipartUploadCommand({ Bucket: getBucket(), Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts } }));
  const head = await getS3Client().send(new HeadObjectCommand({ Bucket: getBucket(), Key: key }));
  return head.ContentLength ?? 0;
}

export async function abortS3MultipartUpload(key: string, uploadId: string) {
  await getS3Client().send(new AbortMultipartUploadCommand({ Bucket: getBucket(), Key: key, UploadId: uploadId }));
}

// ── Presigned download URL (secure, time-limited) ────────────────────────────

export interface DownloadUrlResult {
  success: boolean;
  url?: string;
  error?: string;
}

export async function generatePresignedDownloadUrl(
  s3Key: string,
  expiresIn = 3600,
  disposition?: string
): Promise<DownloadUrlResult> {
  try {
    const s3 = getS3Client();
    const bucket = getBucket();

    const command = new GetObjectCommand({
      Bucket:                     bucket,
      Key:                        s3Key,
      ResponseContentDisposition: disposition,
    });

    const url = await getSignedUrl(s3, command, { expiresIn });
    return { success: true, url };
  } catch (error) {
    console.error("[s3] generatePresignedDownloadUrl error:", error);
    return { success: false, error: "Failed to generate download URL" };
  }
}

/** Convenience wrappers */
export async function generateS3DownloadUrl(s3Key: string, expiresIn = 3600) {
  const result = await generatePresignedDownloadUrl(s3Key, expiresIn);
  return { success: result.success, downloadUrl: result.url, error: result.error };
}

export async function generateS3PreviewUrl(s3Key: string, expiresIn = 7200) {
  const result = await generatePresignedDownloadUrl(s3Key, expiresIn);
  return { success: result.success, previewUrl: result.url, error: result.error };
}

// ── List files in a booking folder ───────────────────────────────────────────

export interface S3ObjectMeta {
  key: string;
  size: number;
  lastModified: Date;
  folder: MediaFolder;
  filename: string;
}

export async function listBookingFiles(
  bookingId: string,
  folder?: MediaFolder
): Promise<S3ObjectMeta[]> {
  const s3 = getS3Client();
  const bucket = getBucket();
  const prefix = folder
    ? `bookings/${bookingId}/${folder}/`
    : `bookings/${bookingId}/`;

  const results: S3ObjectMeta[] = [];
  let continuationToken: string | undefined;

  do {
    const command = new ListObjectsV2Command({
      Bucket:            bucket,
      Prefix:            prefix,
      ContinuationToken: continuationToken,
      MaxKeys:           1000,
    });

    const response = await s3.send(command);

    for (const obj of response.Contents ?? []) {
      if (!obj.Key || obj.Key.endsWith("/")) continue; // skip folders
      const parts = obj.Key.split("/");
      const detectedFolder = parts[2] as MediaFolder;
      const filename = parts.slice(3).join("/");

      results.push({
        key:          obj.Key,
        size:         obj.Size ?? 0,
        lastModified: obj.LastModified ?? new Date(),
        folder:       detectedFolder,
        filename,
      });
    }

    continuationToken = response.NextContinuationToken;
  } while (continuationToken);

  return results;
}

// ── Server-side download (for watermarking) ───────────────────────────────────

export async function listS3Objects(prefix: string): Promise<Array<{ key: string; size: number; lastModified: Date }>> {
  const s3 = getS3Client();
  const bucket = getBucket();
  const results: Array<{ key: string; size: number; lastModified: Date }> = [];
  let continuationToken: string | undefined;
  do {
    const response = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken, MaxKeys: 1000 }));
    for (const item of response.Contents ?? []) {
      if (!item.Key || item.Key.endsWith("/")) continue;
      results.push({ key: item.Key, size: item.Size ?? 0, lastModified: item.LastModified ?? new Date() });
    }
    continuationToken = response.NextContinuationToken;
  } while (continuationToken);
  return results;
}

export async function getS3ObjectInfo(key: string): Promise<{ size: number } | null> {
  try {
    const head = await getS3Client().send(new HeadObjectCommand({ Bucket: getBucket(), Key: key }));
    return { size: head.ContentLength ?? 0 };
  } catch {
    return null;
  }
}

export async function getS3ObjectStream(key: string, range?: { start: number; end: number }): Promise<{ body: Readable; contentLength: number } | null> {
  try {
    const response = await getS3Client().send(new GetObjectCommand({
      Bucket: getBucket(),
      Key: key,
      ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }));
    if (!response.Body) return null;
    return { body: response.Body as Readable, contentLength: Number(response.ContentLength ?? 0) };
  } catch {
    return null;
  }
}

export async function downloadS3Object(
  bucketOrKey: string,
  keyOrUndefined?: string
): Promise<Buffer> {
  const s3 = getS3Client();

  // Support both (bucket, key) and (key) signatures for backward compatibility
  let bucket: string;
  let key: string;

  if (keyOrUndefined !== undefined) {
    bucket = bucketOrKey;
    key = keyOrUndefined;
  } else {
    bucket = getBucket();
    key = bucketOrKey;
  }

  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  const response = await s3.send(command);

  if (!response.Body) throw new Error(`Empty body for s3://${bucket}/${key}`);

  const stream = response.Body as Readable;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

export async function downloadS3ObjectToFile(
  key: string,
  destinationPath: string,
  maxBytes?: number
): Promise<number> {
  const s3 = getS3Client();
  const bucket = getBucket();
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));

  if (!response.Body) throw new Error(`Empty body for s3://${bucket}/${key}`);

  let bytesRead = 0;
  const byteLimit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesRead += chunk.length;
      if (maxBytes !== undefined && bytesRead > maxBytes) {
        callback(new Error("Downloaded video exceeds the worker's remaining source-size limit."));
        return;
      }
      callback(null, chunk);
    },
  });

  await pipeline(
    response.Body as Readable,
    byteLimit,
    createWriteStream(destinationPath, { flags: "wx" })
  );
  return bytesRead;
}

export async function uploadFileToS3(
  key: string,
  filePath: string,
  contentType: string,
  options: { beforePart?: () => Promise<void> } = {}
): Promise<void> {
  const s3 = getS3Client();
  const bucket = getBucket();
  const fileStats = await stat(filePath);

  const multipartThreshold = 100 * 1024 * 1024;
  if (fileStats.size <= multipartThreshold) {
    await s3.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: createReadStream(filePath),
      ContentLength: fileStats.size,
      ContentType: contentType,
    }));
    return;
  }

  const partSize = 64 * 1024 * 1024;
  const started = await s3.send(new CreateMultipartUploadCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType,
  }));
  if (!started.UploadId) throw new Error("S3 did not return an upload ID for the video export.");

  const completedParts: Array<{ ETag?: string; PartNumber: number }> = [];
  try {
    let offset = 0;
    let partNumber = 1;
    while (offset < fileStats.size) {
      await options.beforePart?.();
      const length = Math.min(partSize, fileStats.size - offset);
      const response = await s3.send(new UploadPartCommand({
        Bucket: bucket,
        Key: key,
        UploadId: started.UploadId,
        PartNumber: partNumber,
        Body: createReadStream(filePath, { start: offset, end: offset + length - 1 }),
        ContentLength: length,
      }));
      if (!response.ETag) throw new Error(`S3 did not confirm video export part ${partNumber}.`);
      completedParts.push({ ETag: response.ETag, PartNumber: partNumber });
      offset += length;
      partNumber += 1;
    }

    await s3.send(new CompleteMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      UploadId: started.UploadId,
      MultipartUpload: { Parts: completedParts },
    }));
  } catch (error) {
    try {
      await s3.send(new AbortMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: started.UploadId,
      }));
    } catch (abortError) {
      console.error(`[s3] Could not abort multipart upload for ${key}:`, abortError);
    }
    throw error;
  }
}

// ── Upload buffer (for watermarked preview) ───────────────────────────────────

export async function uploadBufferToS3(
  key: string,
  buffer: Buffer,
  contentType = "image/jpeg"
): Promise<void> {
  const s3 = getS3Client();
  const bucket = getBucket();

  await s3.send(new PutObjectCommand({
    Bucket:      bucket,
    Key:         key,
    Body:        buffer,
    ContentType: contentType,
  }));
}

/** Backward-compat wrapper used by watermark pipeline */
export async function uploadPreviewToS3(
  buffer: Buffer,
  rawKey: string
): Promise<string> {
  const previewKey = rawKeyToPreviewKey(rawKey);
  await uploadBufferToS3(previewKey, buffer, "image/jpeg");
  return previewKey;
}

// ── Object existence check ────────────────────────────────────────────────────

export async function s3ObjectExists(key: string): Promise<boolean> {
  try {
    const s3 = getS3Client();
    const bucket = getBucket();
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

// ── Delete object ─────────────────────────────────────────────────────────────

export async function deleteS3Object(key: string): Promise<void> {
  const s3 = getS3Client();
  const bucket = getBucket();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
