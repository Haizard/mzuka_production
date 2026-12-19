import { NextRequest, NextResponse } from "next/server";
import { Readable } from "node:stream";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getR2ObjectSize, getR2ObjectStream } from "@/lib/r2";
import { getS3ObjectInfo, getS3ObjectStream } from "@/lib/s3";
import { streamLocalMedia } from "@/lib/video-editor-storage";

export const runtime = "nodejs";

/**
 * Gap 10 — staff download for one file of a saved delivery package.
 * Package files are never public: the job must be visible and the file name
 * must exist in the stored package list.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string; file: string }> }
) {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId, file } = await params;
  if (!z.string().cuid().safeParse(jobId).success) {
    return NextResponse.json({ error: "Invalid edit job." }, { status: 400 });
  }
  const packageRecord = await prisma.videoDeliveryPackage.findUnique({ where: { jobId } });
  if (!packageRecord || packageRecord.status !== "READY") {
    return NextResponse.json({ error: "No ready delivery package for this edit." }, { status: 404 });
  }
  const entries = Array.isArray(packageRecord.files) ? packageRecord.files : [];
  const entry = entries.find((candidate) => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
    return (candidate as Record<string, unknown>).name === file;
  }) as Record<string, unknown> | undefined;
  if (
    !entry ||
    typeof entry.storageKey !== "string" ||
    typeof entry.mimeType !== "string" ||
    typeof entry.provider !== "string"
  ) {
    return NextResponse.json({ error: "File not found in this delivery package." }, { status: 404 });
  }

  const safeName = file.replace(/[^A-Za-z0-9._-]/g, "_");
  const rangeHeader = request.headers.get("range");

  if (entry.provider === "LOCAL") {
    const local = await streamLocalMedia(entry.storageKey, entry.mimeType, rangeHeader, safeName);
    const headers = new Headers(local.headers);
    headers.set("Content-Disposition", `attachment; filename="${safeName}"`);
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(local.body, { status: local.status, headers });
  }

  const size = entry.provider === "R2"
    ? await getR2ObjectSize(entry.storageKey)
    : (await getS3ObjectInfo(entry.storageKey))?.size ?? null;
  if (size === null || size <= 0) {
    return NextResponse.json({ error: "Package file not found in storage." }, { status: 404 });
  }
  let range: { start: number; end: number } | undefined;
  if (rangeHeader) {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
    if (match && (match[1] || match[2])) {
      const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      const end = match[2] && match[1] ? Number(match[2]) : size - 1;
      if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start && start < size) {
        range = { start, end: Math.min(end, size - 1) };
      } else {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
    }
  }
  const stream = entry.provider === "R2"
    ? await getR2ObjectStream(entry.storageKey, range)
    : await getS3ObjectStream(entry.storageKey, range);
  if (!stream) return NextResponse.json({ error: "Package file not found in storage." }, { status: 404 });

  const start = range?.start ?? 0;
  const end = range?.end ?? size - 1;
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Type": entry.mimeType,
    "Content-Length": String(end - start + 1),
    "Content-Disposition": `attachment; filename="${safeName}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  const body = Readable.toWeb(stream.body) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, { status: range ? 206 : 200, headers });
}
