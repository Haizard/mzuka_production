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
    return new NextResponse("Review link not found.", { status: 404, headers: { "Referrer-Policy": "no-referrer" } });
  }
  if (loaded.state !== "active") {
    return new NextResponse(getReviewStateMessage(loaded.state), { status: 410, headers: { "Referrer-Policy": "no-referrer" } });
  }
  if (!(await hasReviewAccess(loaded.link))) {
    return new NextResponse("Enter the review passcode first.", { status: 401, headers: { "Referrer-Policy": "no-referrer" } });
  }
  if (!loaded.link.allowDownload) {
    return new NextResponse("Download is not allowed on this review link.", { status: 403, headers: { "Referrer-Policy": "no-referrer" } });
  }
  if (!loaded.job.outputKey) {
    return new NextResponse(getReviewStateMessage("rendering"), { status: 409 });
  }

  return streamReviewOutput({
    storageProvider: loaded.job.outputStorageProvider,
    key: loaded.job.outputKey,
    filename: loaded.job.outputFilename,
    rangeHeader: null,
    download: true,
  });
}
