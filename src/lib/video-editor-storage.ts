import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform, type Readable as NodeReadable } from "node:stream";

export type MediaStorageProvider = "S3" | "R2" | "LOCAL";
export type VideoEditAiProvider = "GEMINI";

const LOCAL_KEY_PATTERN = /^local:\/\/video-editor\/(uploads|outputs)\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function getVideoEditStorageProvider(): MediaStorageProvider {
  const configured = process.env.VIDEO_EDIT_STORAGE_PROVIDER?.toLowerCase();
  if (configured && configured !== "local" && configured !== "s3" && configured !== "r2") {
    throw new Error("VIDEO_EDIT_STORAGE_PROVIDER must be 'local', 's3', or 'r2'.");
  }
  const isVercelRuntime = process.env.VERCEL === "1";
  const r2CredentialsPresent = Boolean(
    process.env.CLOUDFLARE_S3_API_ENDPOINT
    && process.env.CLOUDFLARE_R2_BUCKET
    && process.env.CLOUDFLARE_ACCESS_KEY_ID
    && (process.env.CLOUDFLARE_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_SECRECT_ACCESS_KEY)
  );
  if (configured === "r2") return "R2";
  if (configured === "s3") return "S3";
  if (configured === "local") {
    if (isVercelRuntime) {
      if (r2CredentialsPresent) return "R2";
      throw new Error("Local video storage cannot persist uploads on Vercel. Configure CLOUDFLARE_S3_API_ENDPOINT, CLOUDFLARE_R2_BUCKET, CLOUDFLARE_ACCESS_KEY_ID, and CLOUDFLARE_SECRET_ACCESS_KEY, then set VIDEO_EDIT_STORAGE_PROVIDER=r2.");
    }
    return "LOCAL";
  }
  if (isVercelRuntime || process.env.NODE_ENV === "production") {
    // Local storage is allowed in production only when explicitly requested,
    // for testing. Files live in the server's temporary directory and are
    // not durable across deploys or instances.
    return "R2";
  }
  return r2CredentialsPresent ? "R2" : "LOCAL";
}

export function createLocalMediaKey(
  category: "uploads" | "outputs",
  filename: string
): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(filename)) {
    throw new Error("Invalid local media filename.");
  }
  return `local://video-editor/${category}/${filename}`;
}

export function getLocalMediaPath(key: string): string {
  if (process.env.NODE_ENV === "production" && process.env.VIDEO_EDIT_STORAGE_PROVIDER?.toLowerCase() !== "local") {
    throw new Error("Local video storage is disabled in production; use S3.");
  }
  if (!LOCAL_KEY_PATTERN.test(key)) throw new Error("Invalid local media key.");

  const root =
    process.env.NODE_ENV === "production"
      ? "/tmp/mzuka-local-media"
      : join(/*turbopackIgnore: true*/ process.cwd(), ".local-media");
  const path = join(root, key.slice("local://".length));
  if (!path.startsWith(`${root}${sep}`)) throw new Error("Local media key is outside the configured directory.");
  return path;
}

async function writeLimitedFile(
  destinationPath: string,
  source: NodeReadable | (() => NodeReadable),
  maxBytes: number
): Promise<number> {
  let pipelineStarted = false;
  let earlySourceError: Error | undefined;
  const sourceStream = typeof source === "function" ? undefined : source;
  const captureEarlySourceError = (error: Error) => {
    if (!pipelineStarted) earlySourceError = error;
  };
  sourceStream?.on("error", captureEarlySourceError);
  try {
    await mkdir(dirname(destinationPath), { recursive: true });
  } catch (error) {
    sourceStream?.off("error", captureEarlySourceError);
    throw error;
  }

  let bytesWritten = 0;
  let destinationCreated = false;
  const destination = createWriteStream(destinationPath, { flags: "wx" });
  const byteLimit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesWritten += chunk.length;
      if (bytesWritten > maxBytes) {
        callback(new Error("Uploaded media exceeds the allowed size limit."));
        return;
      }
      callback(null, chunk);
    },
  });

  try {
    if (earlySourceError) throw earlySourceError;
    destination.once("open", () => { destinationCreated = true; });
    pipelineStarted = true;
    const input = typeof source === "function" ? source() : source;
    const write = pipeline(input, byteLimit, destination);
    sourceStream?.off("error", captureEarlySourceError);
    await write;
    return bytesWritten;
  } catch (error) {
    sourceStream?.off("error", captureEarlySourceError);
    if (destinationCreated) await rm(destinationPath, { force: true });
    throw error;
  }
}

export async function writeStreamToFile(
  destinationPath: string,
  source: NodeReadable,
  maxBytes: number
): Promise<number> {
  return writeLimitedFile(destinationPath, source, maxBytes);
}

export async function writeLocalMediaStream(
  key: string,
  source: NodeReadable,
  maxBytes: number
): Promise<number> {
  return writeLimitedFile(getLocalMediaPath(key), source, maxBytes);
}

export async function copyLocalMediaToFile(
  key: string,
  destinationPath: string,
  maxBytes: number
): Promise<number> {
  const sourcePath = getLocalMediaPath(key);
  try {
    const sourceStats = await stat(sourcePath);
    if (!sourceStats.isFile() || sourceStats.size <= 0 || sourceStats.size > maxBytes) {
      throw new Error("Local media source is empty or exceeds the allowed size limit.");
    }
    return await writeLimitedFile(destinationPath, () => createReadStream(sourcePath), maxBytes);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error("This local video source file is missing. Upload the video again in this running app, then retry the edit.");
    }
    throw error;
  }
}

export async function copyFileToLocalMedia(
  sourcePath: string,
  key: string,
  maxBytes: number
): Promise<number> {
  const sourceStats = await stat(sourcePath);
  if (!sourceStats.isFile() || sourceStats.size > maxBytes) {
    throw new Error("Local media file is empty or exceeds the allowed size limit.");
  }

  const destinationPath = getLocalMediaPath(key);
  await mkdir(dirname(destinationPath), { recursive: true });
  // Allow overwriting on retry/regeneration of the same key.
  await rm(destinationPath, { force: true });
  await copyFile(sourcePath, destinationPath);
  return sourceStats.size;
}

export async function localMediaExists(key: string): Promise<boolean> {
  try {
    return (await stat(getLocalMediaPath(key))).isFile();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

export async function removeLocalMediaFile(key: string): Promise<void> {
  await rm(getLocalMediaPath(key), { force: true });
}

function parseRange(rangeHeader: string | null, size: number) {
  if (!rangeHeader) return null;
  const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return false;

  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[2] && match[1] ? Number(match[2]) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    start >= size
  ) {
    return false;
  }
  return { start, end: Math.min(end, size - 1) };
}

export async function streamLocalMedia(
  key: string,
  contentType: string,
  rangeHeader: string | null,
  filename: string
): Promise<Response> {
  const path = getLocalMediaPath(key);
  let fileStats: Awaited<ReturnType<typeof stat>>;
  try {
    fileStats = await stat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return new Response("Media file not found.", { status: 404 });
    }
    throw error;
  }
  if (!fileStats.isFile() || fileStats.size <= 0) {
    return new Response("Media file not found.", { status: 404 });
  }

  const range = parseRange(rangeHeader, fileStats.size);
  if (range === false) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${fileStats.size}` },
    });
  }

  const safeFilename = filename.replace(/[^A-Za-z0-9._-]/g, "_");
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    // Video bytes are immutable for a given storage key. A short browser cache
    // makes repeated timeline scrubbing and comparison previews much faster
    // without making the media public or allowing a stale URL to live forever.
    "Cache-Control": "private, max-age=60, stale-while-revalidate=300",
    "Content-Disposition": `inline; filename="${safeFilename}"`,
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  });
  const status = range ? 206 : 200;
  const start = range ? range.start : 0;
  const end = range ? range.end : fileStats.size - 1;
  headers.set("Content-Length", String(end - start + 1));
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${fileStats.size}`);

  const fileStream = createReadStream(path, { start, end });
  const iterator = fileStream[Symbol.asyncIterator]();
  const body = new globalThis.ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await iterator.next();
      if (done) controller.close();
      else controller.enqueue(new Uint8Array(value));
    },
    cancel() {
      fileStream.destroy();
    },
  });

  return new Response(body, {
    status,
    headers,
  });
}
