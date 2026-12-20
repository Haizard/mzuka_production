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
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type { Readable } from "stream";
import { buildS3Key, rawKeyToPreviewKey, validateMediaFile, type MediaFolder } from "@/lib/s3";

let client: S3Client | undefined;

function getR2Client() {
  if (client) return client;
  const endpoint = process.env.CLOUDFLARE_S3_API_ENDPOINT?.trim();
  const accessKeyId = process.env.CLOUDFLARE_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.CLOUDFLARE_SECRET_ACCESS_KEY?.trim()
    || process.env.CLOUDFLARE_SECRECT_ACCESS_KEY?.trim();
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("Cloudflare R2 credentials are incomplete. Set CLOUDFLARE_S3_API_ENDPOINT, CLOUDFLARE_ACCESS_KEY_ID, and CLOUDFLARE_SECRET_ACCESS_KEY.");
  }
  client = new S3Client({
    region: "auto",
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

export function getR2BucketName() {
  const bucket = process.env.CLOUDFLARE_R2_BUCKET?.trim();
  if (!bucket) throw new Error("CLOUDFLARE_R2_BUCKET is not configured.");
  return bucket;
}

export function isR2StorageConfigured() {
  return Boolean(process.env.CLOUDFLARE_S3_API_ENDPOINT && process.env.CLOUDFLARE_R2_BUCKET
    && process.env.CLOUDFLARE_ACCESS_KEY_ID
    && (process.env.CLOUDFLARE_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_SECRECT_ACCESS_KEY));
}

export type R2UrlResult = { success: boolean; url?: string; error?: string };
export type R2UploadUrlResult = { success: boolean; uploadUrl?: string; s3Key?: string; error?: string };

export async function generateR2UploadUrl(
  bookingId: string,
  filename: string,
  mimeType: string,
  folder: MediaFolder = "raw",
  sizeBytes?: number,
): Promise<R2UploadUrlResult> {
  try {
    const validation = validateMediaFile(mimeType, filename, sizeBytes);
    if (!validation.valid) return { success: false, error: validation.error };
    const key = buildS3Key(bookingId, folder, filename);
    const uploadUrl = await getSignedUrl(getR2Client(), new PutObjectCommand({
      Bucket: getR2BucketName(), Key: key, ContentType: mimeType,
    }), { expiresIn: 3600 });
    return { success: true, uploadUrl, s3Key: key };
  } catch (error) {
    console.error("[r2] generateR2UploadUrl failed:", error);
    return { success: false, error: "Failed to generate Cloudflare upload URL" };
  }
}

export async function generateAiImageReferenceUploadUrl(
  userId: string,
  mimeType: string,
  sizeBytes: number,
) {
  const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  if (!extensions[mimeType]) throw new Error("Choose a JPEG, PNG, or WebP image.");
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 20_000_000) {
    throw new Error("Reference images must be no larger than 20 MB.");
  }
  const key = `ai-images/${userId}/references/${randomUUID()}.${extensions[mimeType]}`;
  const uploadUrl = await getSignedUrl(getR2Client(), new PutObjectCommand({
    Bucket: getR2BucketName(), Key: key, ContentType: mimeType,
  }), { expiresIn: 600 });
  return { uploadUrl, key };
}

export async function getR2ObjectSize(key: string): Promise<number | null> {
  try {
    const head = await getR2Client().send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    return head.ContentLength ?? null;
  } catch {
    return null;
  }
}

export const R2_LONGFORM_UPLOAD_PART_BYTES = 64 * 1024 * 1024;

export async function createR2MultipartUpload(bookingId: string, filename: string, mimeType: string) {
  const key = buildS3Key(bookingId, "raw", filename);
  const result = await getR2Client().send(new CreateMultipartUploadCommand({ Bucket: getR2BucketName(), Key: key, ContentType: mimeType }));
  if (!result.UploadId) throw new Error("Cloudflare R2 did not return a multipart upload ID.");
  return { key, uploadId: result.UploadId, partSize: R2_LONGFORM_UPLOAD_PART_BYTES };
}

export async function signR2MultipartUploadPart(key: string, uploadId: string, partNumber: number) {
  return getSignedUrl(getR2Client(), new UploadPartCommand({ Bucket: getR2BucketName(), Key: key, UploadId: uploadId, PartNumber: partNumber }), { expiresIn: 3600 });
}

export async function completeR2MultipartUpload(key: string, uploadId: string, parts: Array<{ PartNumber: number; ETag: string }>) {
  await getR2Client().send(new CompleteMultipartUploadCommand({ Bucket: getR2BucketName(), Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts } }));
  const head = await getR2Client().send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  return head.ContentLength ?? 0;
}

export async function abortR2MultipartUpload(key: string, uploadId: string) {
  await getR2Client().send(new AbortMultipartUploadCommand({ Bucket: getR2BucketName(), Key: key, UploadId: uploadId }));
}

export async function generateR2DownloadUrl(key: string, expiresIn = 3600): Promise<R2UrlResult> {
  try {
    const url = await getSignedUrl(getR2Client(), new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }), { expiresIn });
    return { success: true, url };
  } catch (error) {
    console.error("[r2] generateR2DownloadUrl failed:", error);
    return { success: false, error: "Failed to generate Cloudflare download URL" };
  }
}

export async function generateR2PreviewUrl(key: string, expiresIn = 7200) {
  const result = await generateR2DownloadUrl(key, expiresIn);
  return { success: result.success, previewUrl: result.url, error: result.error };
}

export async function listR2BookingFiles(bookingId: string, folder?: MediaFolder) {
  const bucket = getR2BucketName();
  const prefix = folder ? `bookings/${bookingId}/${folder}/` : `bookings/${bookingId}/`;
  const results: Array<{ key: string; size: number; lastModified: Date; folder: MediaFolder; filename: string }> = [];
  let continuationToken: string | undefined;
  do {
    const response = await getR2Client().send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken, MaxKeys: 1000,
    }));
    for (const item of response.Contents ?? []) {
      if (!item.Key || item.Key.endsWith("/")) continue;
      const parts = item.Key.split("/");
      results.push({
        key: item.Key,
        size: item.Size ?? 0,
        lastModified: item.LastModified ?? new Date(),
        folder: parts[2] as MediaFolder,
        filename: parts.slice(3).join("/"),
      });
    }
    continuationToken = response.NextContinuationToken;
  } while (continuationToken);
  return results;
}

export async function listR2Objects(prefix: string): Promise<Array<{ key: string; size: number; lastModified: Date }>> {
  const bucket = getR2BucketName();
  const results: Array<{ key: string; size: number; lastModified: Date }> = [];
  let continuationToken: string | undefined;
  do {
    const response = await getR2Client().send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken, MaxKeys: 1000,
    }));
    for (const item of response.Contents ?? []) {
      if (!item.Key || item.Key.endsWith("/")) continue;
      results.push({ key: item.Key, size: item.Size ?? 0, lastModified: item.LastModified ?? new Date() });
    }
    continuationToken = response.NextContinuationToken;
  } while (continuationToken);
  return results;
}

export async function getR2ObjectStream(key: string, range?: { start: number; end: number }): Promise<{ body: Readable; contentLength: number } | null> {
  try {
    const response = await getR2Client().send(new GetObjectCommand({
      Bucket: getR2BucketName(),
      Key: key,
      ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }));
    if (!response.Body) return null;
    return { body: response.Body as Readable, contentLength: Number(response.ContentLength ?? 0) };
  } catch {
    return null;
  }
}

export async function downloadR2Object(key: string): Promise<Buffer> {
  const response = await getR2Client().send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  if (!response.Body) throw new Error(`Empty body for r2://${getR2BucketName()}/${key}`);
  const chunks: Buffer[] = [];
  for await (const chunk of response.Body as Readable) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

export async function downloadR2ObjectToFile(key: string, destinationPath: string, maxBytes?: number) {
  const response = await getR2Client().send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  if (!response.Body) throw new Error(`Empty body for r2://${getR2BucketName()}/${key}`);
  let bytesRead = 0;
  const byteLimit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesRead += chunk.length;
      if (maxBytes !== undefined && bytesRead > maxBytes) return callback(new Error("Downloaded media exceeds the configured size limit."));
      callback(null, chunk);
    },
  });
  await pipeline(response.Body as Readable, byteLimit, createWriteStream(destinationPath, { flags: "wx" }));
  return bytesRead;
}

export async function uploadFileToR2(
  key: string,
  filePath: string,
  contentType: string,
  options: { beforePart?: () => Promise<void> } = {},
) {
  const s3 = getR2Client();
  const bucket = getR2BucketName();
  const fileStats = await stat(filePath);
  if (fileStats.size <= 100 * 1024 * 1024) {
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(filePath), ContentLength: fileStats.size, ContentType: contentType }));
    return;
  }
  const partSize = 64 * 1024 * 1024;
  const started = await s3.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }));
  if (!started.UploadId) throw new Error("Cloudflare R2 did not return an upload ID.");
  const parts: Array<{ ETag?: string; PartNumber: number }> = [];
  try {
    let offset = 0;
    let partNumber = 1;
    while (offset < fileStats.size) {
      await options.beforePart?.();
      const length = Math.min(partSize, fileStats.size - offset);
      const response = await s3.send(new UploadPartCommand({
        Bucket: bucket, Key: key, UploadId: started.UploadId, PartNumber: partNumber,
        Body: createReadStream(filePath, { start: offset, end: offset + length - 1 }), ContentLength: length,
      }));
      if (!response.ETag) throw new Error(`Cloudflare R2 did not confirm media part ${partNumber}.`);
      parts.push({ ETag: response.ETag, PartNumber: partNumber });
      offset += length;
      partNumber += 1;
    }
    await s3.send(new CompleteMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: started.UploadId, MultipartUpload: { Parts: parts } }));
  } catch (error) {
    await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: started.UploadId })).catch(() => undefined);
    throw error;
  }
}

export async function uploadBufferToR2(key: string, buffer: Buffer, contentType = "image/jpeg") {
  await getR2Client().send(new PutObjectCommand({ Bucket: getR2BucketName(), Key: key, Body: buffer, ContentType: contentType }));
}

export async function uploadPreviewToR2(buffer: Buffer, rawKey: string) {
  const key = rawKeyToPreviewKey(rawKey);
  await uploadBufferToR2(key, buffer, "image/jpeg");
  return key;
}

export async function r2ObjectExists(key: string) {
  try {
    await getR2Client().send(new HeadObjectCommand({ Bucket: getR2BucketName(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function deleteR2Object(key: string) {
  await getR2Client().send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: key }));
}
