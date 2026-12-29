import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildAiFilmStorageKey } from "@/lib/ai-film-refs";
import { copyFileToLocalMedia, copyLocalMediaToFile, createLocalMediaKey, getVideoEditStorageProvider, removeLocalMediaFile } from "@/lib/video-editor-storage";
import { buildS3Key, deleteS3Object, downloadS3ObjectToFile, uploadFileToS3 } from "@/lib/s3";
import { deleteR2Object, downloadR2ObjectToFile, uploadFileToR2 } from "@/lib/r2";

export const MAX_OUTPUT_BYTES = 500 * 1024 * 1024;

export type AiFilmStoredAsset = {
  projectId: string;
  episodeNumber?: number | null;
  sceneNumber?: number | null;
  shotNumber?: number | null;
  kind: "project" | "episode" | "scene" | "shot";
  area: string;
  filename: string;
  path: string;
  contentType?: string;
};

function aiFilmStructuredKey(asset: AiFilmStoredAsset) {
  return buildAiFilmStorageKey({
    projectId: asset.projectId,
    episodeNumber: asset.episodeNumber,
    sceneNumber: asset.sceneNumber,
    shotNumber: asset.shotNumber,
    kind: asset.kind,
    area: asset.area,
    filename: asset.filename,
  });
}

export async function hashFileSha256(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export async function storeAiFilmOutput(asset: AiFilmStoredAsset) {
  const provider = getVideoEditStorageProvider();
  const filename = asset.filename;
  const path = asset.path;
  const contentType = asset.contentType ?? "video/mp4";
  if (provider === "LOCAL") {
    const key = aiFilmStructuredKey(asset);
    await copyFileToLocalMedia(path, key, MAX_OUTPUT_BYTES);
    return { provider, key };
  }
  if (provider === "R2") {
    const key = aiFilmStructuredKey(asset);
    await uploadFileToR2(key, path, contentType);
    return { provider, key };
  }
  const key = aiFilmStructuredKey(asset);
  await uploadFileToS3(key, path, contentType);
  return { provider, key };
}

export async function downloadAiFilmOutput(provider: "S3" | "R2" | "LOCAL", key: string, path: string) {
  if (provider === "LOCAL") return copyLocalMediaToFile(key, path, MAX_OUTPUT_BYTES);
  if (provider === "R2") return downloadR2ObjectToFile(key, path, MAX_OUTPUT_BYTES);
  return downloadS3ObjectToFile(key, path, MAX_OUTPUT_BYTES);
}

export async function deleteAiFilmOutput(provider: "S3" | "R2" | "LOCAL", key: string) {
  if (provider === "LOCAL") return removeLocalMediaFile(key);
  if (provider === "R2") return deleteR2Object(key);
  return deleteS3Object(key);
}

export async function storeAiFilmSidecar(asset: AiFilmStoredAsset) {
  const provider = getVideoEditStorageProvider();
  const key = aiFilmStructuredKey(asset);
  const contentType = asset.contentType ?? "application/octet-stream";
  if (provider === "LOCAL") {
    await copyFileToLocalMedia(asset.path, key, MAX_OUTPUT_BYTES);
    return { provider, key };
  }
  if (provider === "R2") {
    await uploadFileToR2(key, asset.path, contentType);
    return { provider, key };
  }
  await uploadFileToS3(key, asset.path, contentType);
  return { provider, key };
}

export async function storeDeliverySidecar(input: {
  jobId: string;
  bookingId: string;
  provider: "LOCAL" | "R2" | "S3";
  filename: string;
  filePath: string;
  mimeType: string;
}): Promise<{ storageKey: string; sizeBytes: number; sha256: string }> {
  const filename = `ai-edit-${input.jobId}-${input.filename}`;
  const key = input.provider === "LOCAL"
    ? createLocalMediaKey("outputs", filename)
    : buildS3Key(input.bookingId, "edited", filename);
  if (input.provider === "LOCAL") await copyFileToLocalMedia(input.filePath, key, MAX_OUTPUT_BYTES);
  else if (input.provider === "R2") await uploadFileToR2(key, input.filePath, input.mimeType);
  else await uploadFileToS3(key, input.filePath, input.mimeType);
  const stats = await stat(input.filePath);
  return { storageKey: key, sizeBytes: stats.size, sha256: await hashFileSha256(input.filePath) };
}
