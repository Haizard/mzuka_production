import type { Metadata } from "next";
import Link from "next/link";
import { getReviewStateMessage, orderReviewComments } from "@/lib/video-review";
import {
  getReviewOutputMimeType,
  hasReviewAccess,
  loadReviewLink,
  recordReviewView,
} from "@/lib/video-review-server";
import { getVideoEditDuration, VideoEditPlanSchema } from "@/lib/video-edit-plan";
import { ReviewClient } from "./review-client";
import { ReviewPasscodeForm } from "./review-passcode-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private video review",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-[#080808] px-4 py-8 text-white sm:px-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.25em] text-amber-300">Muzuka Gilbert</p>
            <h1 className="mt-1 text-xl font-semibold">Private video review</h1>
          </div>
          <span className="rounded-full border border-white/15 px-2.5 py-1 text-[10px] text-zinc-400">
            Do not share this link
          </span>
        </header>
        {children}
      </div>
    </main>
  );
}

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const loaded = await loadReviewLink(token);
  if (!loaded) {
    return (
      <Shell>
        <section className="rounded-2xl border border-white/10 bg-zinc-950 p-6">
          <h2 className="text-lg font-medium">Review link not found</h2>
          <p className="mt-2 text-sm text-zinc-400">This link is not valid. Ask the studio for a new link.</p>
          <Link href="/" className="mt-4 inline-flex text-sm text-amber-300 hover:text-amber-200">Go to Muzuka Gilbert</Link>
        </section>
      </Shell>
    );
  }

  const { link, job, state } = loaded;
  if (state !== "active") {
    return (
      <Shell>
        <section className="rounded-2xl border border-white/10 bg-zinc-950 p-6">
          <h2 className="text-lg font-medium">
            {state === "stale" ? "This link is for an older version" : state === "rendering" ? "Processing" : "This link is closed"}
          </h2>
          <p className="mt-2 text-sm text-zinc-400">{getReviewStateMessage(state)}</p>
        </section>
      </Shell>
    );
  }

  if (!(await hasReviewAccess(link))) {
    return (
      <Shell>
        <ReviewPasscodeForm token={token} />
      </Shell>
    );
  }

  await recordReviewView(link);

  const planParsed = VideoEditPlanSchema.safeParse(job.plan);
  const durationSeconds = planParsed.success ? getVideoEditDuration(planParsed.data) : null;
  const title = planParsed.success ? planParsed.data.title : "Review cut";
  const comments = orderReviewComments(link.comments).map((comment) => ({
    id: comment.id,
    timeSeconds: comment.timeSeconds,
    body: comment.body,
    authorName: comment.authorName,
    isStaff: comment.isStaff,
    parentId: comment.parentId,
    resolvedAt: comment.resolvedAt ? comment.resolvedAt.toISOString() : null,
    createdAt: comment.createdAt.toISOString(),
  }));
  const approvals = link.approvals.map((approval) => ({
    id: approval.id,
    approvedByName: approval.approvedByName,
    approvedAt: approval.approvedAt.toISOString(),
    note: approval.note,
    outputSha256: approval.outputSha256,
  }));

  return (
    <Shell>
      <ReviewClient
        token={token}
        title={title}
        label={link.label}
        videoSrc={`/api/review/${encodeURIComponent(token)}/media`}
        downloadSrc={link.allowDownload ? `/api/review/${encodeURIComponent(token)}/download` : null}
        mimeType={getReviewOutputMimeType(job.outputFilename)}
        durationSeconds={durationSeconds}
        allowComments={link.allowComments}
        allowApprove={link.allowApprove}
        expiresAt={link.expiresAt.toISOString()}
        comments={comments}
        approvals={approvals}
      />
    </Shell>
  );
}
