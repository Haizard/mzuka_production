"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, CheckCircle2, Clock, Copy, Link2, LoaderCircle, MessageSquare, Plus, RotateCcw } from "lucide-react";
import {
  REVIEW_DEFAULT_EXPIRY_DAYS,
  REVIEW_MAX_EXPIRY_DAYS,
  buildReviewRevisionNotes,
  formatReviewTimecode,
  orderReviewComments,
  type ReviewLinkState,
} from "@/lib/video-review";
import {
  createVideoReviewLinkAction,
  listVideoReviewLinksAction,
  resolveVideoReviewCommentAction,
  revokeVideoReviewLinkAction,
  type ReviewLinkView,
} from "./review-actions";

export interface ReviewCommentMarker {
  id: string;
  timeSeconds: number | null;
  body: string;
  authorName: string;
  resolved: boolean;
}

interface ReviewLinksPanelProps {
  jobId: string;
  status: string;
  canManage: boolean;
  onCommentsChange?: (comments: ReviewCommentMarker[]) => void;
  onUseNotes?: (notes: string) => void;
}

const STATE_LABEL: Record<ReviewLinkState, string> = {
  active: "Active",
  revoked: "Revoked",
  expired: "Expired",
  "view-limit": "View limit reached",
  rendering: "Waiting for render",
  stale: "Older version",
};

export function ReviewLinksPanel({ jobId, status, canManage, onCommentsChange, onUseNotes }: ReviewLinksPanelProps) {
  const [links, setLinks] = useState<ReviewLinkView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [label, setLabel] = useState("");
  const [expiresInDays, setExpiresInDays] = useState(REVIEW_DEFAULT_EXPIRY_DAYS);
  const [maxViews, setMaxViews] = useState("");
  const [passcode, setPasscode] = useState("");
  const [allowComments, setAllowComments] = useState(true);
  const [allowDownload, setAllowDownload] = useState(false);
  const [allowApprove, setAllowApprove] = useState(true);
  const [busy, setBusy] = useState(false);
  const [liveUrls, setLiveUrls] = useState<Record<string, string>>({});
  const [busyCommentId, setBusyCommentId] = useState<string | null>(null);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);
  const commentsCallback = useRef(onCommentsChange);
  commentsCallback.current = onCommentsChange;

  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await listVideoReviewLinksAction(jobId);
    setLoading(false);
    if (!result.success) {
      setError(result.error);
      setLinks([]);
      return;
    }
    setError(null);
    setLinks(result.links);
  }, [jobId]);

  useEffect(() => {
    setLinks(null);
    setLiveUrls({});
    setNotice(null);
    setError(null);
    commentsCallback.current?.([]);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!links) return;
    const markers: ReviewCommentMarker[] = [];
    for (const link of links) {
      for (const comment of link.comments) {
        markers.push({
          id: comment.id,
          timeSeconds: comment.timeSeconds,
          body: comment.body,
          authorName: comment.authorName,
          resolved: Boolean(comment.resolvedAt),
        });
      }
    }
    commentsCallback.current?.(markers);
  }, [links]);

  const createLink = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const parsedMax = maxViews.trim() === "" ? null : Number(maxViews);
    const result = await createVideoReviewLinkAction({
      jobId,
      label: label.trim() || undefined,
      expiresInDays,
      maxViews: parsedMax !== null && Number.isFinite(parsedMax) ? Math.max(1, Math.trunc(parsedMax)) : null,
      passcode: passcode.trim() || undefined,
      allowComments,
      allowDownload,
      allowApprove,
    });
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    const url = `${window.location.origin}/review/${result.token}`;
    setLiveUrls((current) => ({ ...current, [result.link.id]: url }));
    setLinks((current) => [result.link, ...(current ?? [])]);
    setNotice("Review link created. Copy it now — the full link is shown only once.");
    setLabel("");
    setPasscode("");
    setMaxViews("");
    setShowForm(false);
  };

  const revoke = async (linkId: string) => {
    setBusyLinkId(linkId);
    setError(null);
    const result = await revokeVideoReviewLinkAction(linkId);
    setBusyLinkId(null);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setNotice("Review link revoked. It stops working immediately.");
    await refresh();
  };

  const resolveComment = async (commentId: string, resolved: boolean) => {
    setBusyCommentId(commentId);
    setError(null);
    const result = await resolveVideoReviewCommentAction({ commentId, resolved });
    setBusyCommentId(null);
    if (!result.success) {
      setError(result.error);
      return;
    }
    await refresh();
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Review link copied.");
    } catch {
      setNotice("Copy failed. Select the link and copy it by hand.");
    }
  };

  const allComments = (links ?? [])
    .flatMap((link) => link.comments.map((comment) => ({ ...comment, linkLabel: link.label })));
  const orderedComments = orderReviewComments(allComments);
  const unresolvedCount = orderedComments.filter((comment) => !comment.resolvedAt).length;
  const revisionNotes = buildReviewRevisionNotes(
    orderedComments.map((comment) => ({
      timeSeconds: comment.timeSeconds,
      body: comment.body,
      authorName: comment.authorName,
      resolvedAt: comment.resolvedAt,
    }))
  );

  if (!["AWAITING_REVIEW", "APPROVED"].includes(status)) return null;

  return (
    <section className="space-y-3 rounded-lg border border-zinc-700 bg-zinc-900/60 p-4" aria-label="Client review links">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-medium text-white">
            <Link2 className="h-4 w-4 text-amber-300" /> Client review links
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            Share a private, expiring link. Clients watch, comment with timecodes and approve a version.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowForm((value) => !value)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/70 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-950/40"
          >
            <Plus className="h-3.5 w-3.5" /> {showForm ? "Close" : "Share for review"}
          </button>
        )}
      </div>

      {showForm && canManage && (
        <div className="space-y-3 rounded-lg border border-zinc-800 bg-black/40 p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1 text-xs text-zinc-400">
              Label (optional)
              <input
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                maxLength={40}
                placeholder="Client, Director…"
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-zinc-400">
              Expires in days
              <input
                type="number"
                min={1}
                max={REVIEW_MAX_EXPIRY_DAYS}
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(Math.min(REVIEW_MAX_EXPIRY_DAYS, Math.max(1, Number(event.target.value) || 1)))}
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-zinc-400">
              Max views (optional)
              <input
                type="number"
                min={1}
                value={maxViews}
                onChange={(event) => setMaxViews(event.target.value)}
                placeholder="No limit"
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-amber-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-zinc-400 sm:col-span-3">
              Passcode (optional, 4–32 letters or numbers)
              <input
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                maxLength={32}
                placeholder="Leave empty for no passcode"
                autoComplete="off"
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-amber-500"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={allowComments} onChange={(event) => setAllowComments(event.target.checked)} className="accent-amber-500" />
              Allow comments
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={allowApprove} onChange={(event) => setAllowApprove(event.target.checked)} className="accent-amber-500" />
              Allow approval
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={allowDownload} onChange={(event) => setAllowDownload(event.target.checked)} className="accent-amber-500" />
              Allow download
            </label>
          </div>
          <button
            type="button"
            onClick={() => void createLink()}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
          >
            {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            Create review link
          </button>
        </div>
      )}

      {error && <p role="alert" className="rounded border border-red-900/70 bg-red-950/30 p-2 text-xs text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded border border-emerald-900/70 bg-emerald-950/30 p-2 text-xs text-emerald-300">{notice}</p>}

      {loading && links === null && (
        <p className="flex items-center gap-2 text-xs text-zinc-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Loading review links…</p>
      )}

      {links !== null && links.length === 0 && (
        <p className="text-xs text-zinc-500">No review links yet. Staff approval is still separate from client approval.</p>
      )}

      {links !== null && links.length > 0 && (
        <div className="space-y-2">
          {links.map((link) => {
            const liveUrl = liveUrls[link.id];
            const latestApproval = link.approvals[0];
            return (
              <div key={link.id} className="space-y-2 rounded-lg border border-zinc-800 bg-black/30 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-zinc-100">{link.label || "Review link"}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] ${link.state === "active" ? "bg-emerald-500/20 text-emerald-200" : "bg-zinc-700 text-zinc-300"}`}>
                      {STATE_LABEL[link.state]}
                    </span>
                    {link.hasPasscode && <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-200">Passcode</span>}
                    {latestApproval && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-200">
                        <CheckCircle2 className="h-3 w-3" /> Approved by client
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                    <span>Views {link.viewCount}{link.maxViews ? `/${link.maxViews}` : ""}</span>
                    <span>Expires {new Date(link.expiresAt).toLocaleDateString()}</span>
                    <span>{link.allowComments ? "Comments on" : "Comments off"}</span>
                    <span>{link.allowDownload ? "Download on" : "Download off"}</span>
                  </div>
                </div>

                {liveUrl && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      readOnly
                      value={liveUrl}
                      aria-label="Review link URL"
                      className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-amber-200"
                    />
                    <button
                      type="button"
                      onClick={() => void copyLink(liveUrl)}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                )}

                {latestApproval && (
                  <p className="text-[11px] text-emerald-200/90">
                    Approved by {latestApproval.approvedByName} on {new Date(latestApproval.approvedAt).toLocaleString()} · version {latestApproval.outputSha256.slice(0, 12)}
                    {latestApproval.note ? ` · “${latestApproval.note}”` : ""}
                  </p>
                )}

                {canManage && !link.revokedAt && (
                  <button
                    type="button"
                    onClick={() => void revoke(link.id)}
                    disabled={busyLinkId === link.id}
                    className="inline-flex items-center gap-1 rounded border border-red-900/70 px-2 py-1 text-[11px] text-red-300 hover:bg-red-950/30 disabled:opacity-50"
                  >
                    {busyLinkId === link.id ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Ban className="h-3 w-3" />}
                    Revoke link
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {orderedComments.length > 0 && (
        <div className="space-y-2 border-t border-zinc-800 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
              <MessageSquare className="h-3.5 w-3.5 text-sky-300" /> Client comments ({orderedComments.length}, {unresolvedCount} open)
            </h4>
            {onUseNotes && unresolvedCount > 0 && status === "AWAITING_REVIEW" && (
              <button
                type="button"
                onClick={() => onUseNotes(revisionNotes)}
                className="rounded border border-sky-800 bg-sky-950/40 px-2 py-1 text-[11px] text-sky-200 hover:bg-sky-900/50"
                title="Puts the open comments in the revision box below. Nothing is sent to the AI until you click Create AI revision."
              >
                Use open comments as revision notes
              </button>
            )}
          </div>
          <p className="text-[11px] text-zinc-500">Open comments with a timecode also show as markers on the timeline.</p>
          <div className="space-y-2">
            {orderedComments.map((comment) => (
              <div
                key={comment.id}
                className={`rounded border p-2 text-xs ${comment.parentId ? "ml-4" : ""} ${comment.resolvedAt ? "border-zinc-800 bg-black/20 text-zinc-500" : "border-zinc-700 bg-black/40 text-zinc-200"}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {comment.authorName}
                    {comment.timeSeconds !== null && (
                      <span className="ml-2 inline-flex items-center gap-1 font-mono text-[10px] text-amber-200">
                        <Clock className="h-3 w-3" /> {formatReviewTimecode(comment.timeSeconds)}
                      </span>
                    )}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void resolveComment(comment.id, !comment.resolvedAt)}
                      disabled={busyCommentId === comment.id}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {busyCommentId === comment.id ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                      {comment.resolvedAt ? "Reopen" : "Resolve"}
                    </button>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words leading-5">{comment.body}</p>
                {comment.resolvedAt && <p className="mt-1 text-[10px] text-emerald-400">Resolved</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
