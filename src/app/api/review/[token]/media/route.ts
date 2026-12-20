import { NextRequest, NextResponse } from "next/server";
import { getReviewStateMessage } from "@/lib/video-review";
import { hasReviewAccess, loadReviewLink, streamReviewOutput } from "@/lib/video-review-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const loaded = await loadReviewLink(token);
  if (!loaded) {
    return new NextResponse("Review link not found.", { status: 404, headers: { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } });
  }
  if (loaded.state !== "active") {
    const status = loaded.state === "rendering" ? 409 : loaded.state === "expired" || loaded.state === "revoked" ? 410 : 403;
    return new NextResponse(getReviewStateMessage(loaded.state), {
      status,
      headers: { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" },
    });
  }
  if (!(await hasReviewAccess(loaded.link))) {
    return new NextResponse("Enter the review passcode first.", { status: 401, headers: { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
  }
  if (!loaded.job.outputKey) {
    return new NextResponse(getReviewStateMessage("rendering"), { status: 409 });
  }

  const response = await streamReviewOutput({
    storageProvider: loaded.job.outputStorageProvider,
    key: loaded.job.outputKey,
    filename: loaded.job.outputFilename,
    rangeHeader: request.headers.get("range"),
    download: false,
  });
  return response;
}

export async function HEAD(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  return GET(request, { params });
}
