"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Download, MessageSquarePlus, Reply, Send } from "lucide-react";
import { formatReviewTimecode } from "@/lib/video-review";
import { addReviewCommentAction, approveReviewAction } from "./actions";

interface ReviewCommentView {
  id: string;
  timeSeconds: number | null;
  body: string;
  authorName: string;
  isStaff: boolean;
  parentId: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface ReviewApprovalView {
  id: string;
  approvedByName: string;
  approvedAt: string;
  note: string | null;
  outputSha256: string;
}

interface ReviewClientProps {
  token: string;
  title: string;
  label: string | null;
  videoSrc: string;
  downloadSrc: string | null;
  mimeType: string;
  durationSeconds: number | null;
  allowComments: boolean;
  allowApprove: boolean;
  expiresAt: string;
  comments: ReviewCommentView[];
  approvals: ReviewApprovalView[];
}

const NAME_KEY = "mg_review_name";

export function ReviewClient(props: ReviewClientProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(props.durationSeconds ?? 0);
  const [authorName, setAuthorName] = useState("");
  const [pinTime, setPinTime] = useState(true);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<ReviewCommentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [approveName, setApproveName] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const [approveError, setApproveError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(NAME_KEY);
      if (stored) {
        setAuthorName(stored);
        setApproveName(stored);
      }
    } catch {
      // localStorage may be unavailable in private mode.
    }
  }, []);

  const latestApproval = props.approvals[0] ?? null;
  const expiresLabel = useMemo(() => new Date(props.expiresAt).toLocaleDateString(), [props.expiresAt]);

  const seekTo = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || seconds, seconds));
    setCurrentTime(video.currentTime);
  };

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (authorName.trim().length === 0) {
      setError("Type your name so the studio knows who wrote this.");
      return;
    }
    if (body.trim().length === 0) {
      setError("Write a comment first.");
      return;
    }
    setBusy(true);
    const timeSeconds = pinTime && duration > 0 ? Math.min(currentTime, duration) : null;
    const result = await addReviewCommentAction({
      token: props.token,
      authorName: authorName.trim(),
      body: body.trim(),
      timeSeconds,
      parentId: replyTo?.id ?? null,
    });
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    try {
      window.localStorage.setItem(NAME_KEY, authorName.trim());
    } catch {
      // ignore
    }
    setBody("");
    setReplyTo(null);
    setNotice(timeSeconds !== null ? `Comment added at ${formatReviewTimecode(timeSeconds)}.` : "Comment added.");
    router.refresh();
  };

  const submitApproval = async () => {
    setApproveError(null);
    if (approveName.trim().length < 2) {
      setApproveError("Type your full name to approve this version.");
      return;
    }
    setApproving(true);
    const result = await approveReviewAction({
      token: props.token,
      approvedByName: approveName.trim(),
      note: approveNote.trim() || undefined,
    });
    setApproving(false);
    if (!result.success) {
      setApproveError(result.error);
      return;
    }
    try {
      window.localStorage.setItem(NAME_KEY, approveName.trim());
    } catch {
      // ignore
    }
    setApproveNote("");
    router.refresh();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="space-y-3">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
          <video
            ref={videoRef}
            controls
            playsInline
            preload="metadata"
            src={props.videoSrc}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onLoadedMetadata={(event) => {
              if (Number.isFinite(event.currentTarget.duration) && event.currentTarget.duration > 0) {
                setDuration(event.currentTarget.duration);
              }
            }}
            onError={() => setError("The video could not be loaded. The link may have expired or the render may still be processing.")}
            className="aspect-video w-full bg-black"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-zinc-950 px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-medium">{props.title}{props.label ? ` · ${props.label}` : ""}</h2>
            <p className="mt-0.5 text-xs text-zinc-500">Link expires {expiresLabel} · Link id kept private</p>
          </div>
          {props.downloadSrc && (
            <a
              href={props.downloadSrc}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" /> Download review copy
            </a>
          )}
        </div>

        {props.allowComments && (
          <form onSubmit={submitComment} className="space-y-3 rounded-2xl border border-white/10 bg-zinc-950 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <MessageSquarePlus className="h-4 w-4 text-amber-300" /> Leave a comment
              </h3>
              <span className="rounded border border-zinc-700 px-2 py-1 font-mono text-[10px] text-zinc-400">
                Playhead {formatReviewTimecode(duration > 0 ? currentTime : null)}
              </span>
            </div>
            {replyTo && (
              <p className="flex items-center justify-between rounded-lg border border-sky-900/60 bg-sky-950/30 px-3 py-2 text-xs text-sky-200">
                <span className="inline-flex items-center gap-1.5"><Reply className="h-3.5 w-3.5" /> Replying to {replyTo.authorName}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="text-sky-300 hover:text-white">Cancel</button>
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
              <label className="block space-y-1 text-xs">
                <span className="text-zinc-400">Your name</span>
                <input
                  value={authorName}
                  onChange={(event) => setAuthorName(event.target.value)}
                  maxLength={80}
                  placeholder="Name"
                  className="w-full rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-zinc-400">{replyTo ? "Your reply" : "Comment"}</span>
                <textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  maxLength={2000}
                  rows={3}
                  placeholder="Example: Cut the music at 0:42, keep the speech."
                  className="w-full resize-y rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-amber-500"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={pinTime}
                  onChange={(event) => setPinTime(event.target.checked)}
                  disabled={duration <= 0}
                  className="accent-amber-500"
                />
                Tie comment to the current timecode
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {busy ? "Sending…" : "Add comment"}
              </button>
            </div>
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
          </form>
        )}

        {props.allowApprove && (
          <section className="space-y-3 rounded-2xl border border-white/10 bg-zinc-950 p-4">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Approve this version
            </h3>
            {latestApproval ? (
              <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/20 p-3 text-sm text-emerald-100">
                <p>Approved by {latestApproval.approvedByName} on {new Date(latestApproval.approvedAt).toLocaleString()}.</p>
                {latestApproval.note && <p className="mt-1 text-xs text-emerald-200/80">Note: {latestApproval.note}</p>}
                <p className="mt-1 font-mono text-[10px] text-emerald-300/70">Version {latestApproval.outputSha256.slice(0, 12)}</p>
              </div>
            ) : (
              <>
                <p className="text-xs text-zinc-400">Your approval is stored with this exact version of the video.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={approveName}
                    onChange={(event) => setApproveName(event.target.value)}
                    maxLength={80}
                    placeholder="Your full name"
                    className="rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-emerald-500"
                  />
                  <input
                    value={approveNote}
                    onChange={(event) => setApproveNote(event.target.value)}
                    maxLength={1000}
                    placeholder="Note (optional)"
                    className="rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-emerald-500"
                  />
                </div>
                {approveError && <p role="alert" className="text-sm text-red-300">{approveError}</p>}
                <button
                  type="button"
                  onClick={() => void submitApproval()}
                  disabled={approving}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" /> {approving ? "Saving…" : "Approve this version"}
                </button>
              </>
            )}
          </section>
        )}
      </section>

      <aside className="space-y-3 rounded-2xl border border-white/10 bg-zinc-950 p-4">
        <h3 className="text-sm font-medium">Comments ({props.comments.length})</h3>
        {props.comments.length === 0 ? (
          <p className="text-xs text-zinc-500">No comments yet. Play the video and add a note at any timecode.</p>
        ) : (
          <div className="space-y-2">
            {props.comments.map((comment) => (
              <article
                key={comment.id}
                className={`rounded-lg border p-3 text-xs ${comment.parentId ? "ml-4" : ""} ${
                  comment.resolvedAt ? "border-zinc-800 bg-black/30 text-zinc-500" : "border-white/10 bg-black/50 text-zinc-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {comment.authorName}
                    {comment.isStaff && <span className="ml-1.5 rounded bg-amber-400/20 px-1 text-[9px] text-amber-200">STUDIO</span>}
                  </span>
                  {comment.timeSeconds !== null ? (
                    <button
                      type="button"
                      onClick={() => seekTo(comment.timeSeconds as number)}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-zinc-800"
                    >
                      <Clock className="h-3 w-3" /> {formatReviewTimecode(comment.timeSeconds)}
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-500">General</span>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-wrap break-words leading-5">{comment.body}</p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-500">
                  <span>{new Date(comment.createdAt).toLocaleString()}</span>
                  {comment.resolvedAt ? (
                    <span className="text-emerald-400">Resolved</span>
                  ) : props.allowComments ? (
                    <button type="button" onClick={() => setReplyTo(comment)} className="text-sky-300 hover:text-white">
                      Reply
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}
