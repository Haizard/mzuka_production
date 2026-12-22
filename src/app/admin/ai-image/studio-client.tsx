"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AlertCircle, CirclePlay, Globe, House, ImagePlus, LoaderCircle, Menu, MessageSquare, Plus, RefreshCw, Send, Sparkles } from "lucide-react";
import { createAiImageReferenceUploadUrlAction, controlAiImageJobAction, listAiImageDeliveryGalleriesAction, listAiImageLibraryAction, publishApprovedAiImageAction, queueAiImageJobAction, reviewAiImageAssetAction } from "./actions";
import { DeliverySafetyControls } from "./delivery-safety-controls";

type Library = Awaited<ReturnType<typeof listAiImageLibraryAction>>;
type ImageJob = Library["jobs"][number];
type DeliveryGallery = Awaited<ReturnType<typeof listAiImageDeliveryGalleriesAction>>[number];
type ImageView = "home" | "library" | "review" | "deliver";

type ImageThread = {
  id: string;
  title: string;
  mode: "GENERATE" | "EDIT";
  jobs: ImageJob[];
  latest: ImageJob;
  updatedAt: number;
  previewUrl: string | null;
  hasPending: boolean;
};

const isPendingJob = (job: ImageJob) => job.status === "QUEUED" || job.status === "PROCESSING" || job.status === "FAILED" || job.status === "CANCELLED";

function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function findThreadRootId(jobId: string, jobs: ImageJob[]): string {
  const byOutput = new Map<string, ImageJob>();
  for (const job of jobs) if (job.output) byOutput.set(job.output.id, job);
  const start = jobs.find((job) => job.id === jobId);
  if (!start) return jobId;
  let current = start;
  const seen = new Set<string>([current.id]);
  while (current.sourceAiImageAssetId) {
    const parent = byOutput.get(current.sourceAiImageAssetId);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    current = parent;
  }
  return current.id;
}

function buildImageThreads(jobs: ImageJob[]): ImageThread[] {
  const byOutput = new Map<string, ImageJob>();
  for (const job of jobs) if (job.output) byOutput.set(job.output.id, job);
  const groups = new Map<string, ImageJob[]>();
  for (const job of jobs) {
    let current = job;
    const seen = new Set<string>([current.id]);
    while (current.sourceAiImageAssetId) {
      const parent = byOutput.get(current.sourceAiImageAssetId);
      if (!parent || seen.has(parent.id)) break;
      seen.add(parent.id);
      current = parent;
    }
    const list = groups.get(current.id) ?? [];
    list.push(job);
    groups.set(current.id, list);
  }
  const threads: ImageThread[] = [];
  for (const [id, list] of groups) {
    list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const root = list[0];
    const latest = list[list.length - 1];
    const reversed = [...list].reverse();
    const previewJob = reversed.find((job) => job.previewUrl) ?? reversed.find((job) => job.sourcePreviewUrl);
    threads.push({
      id,
      title: root.prompt,
      mode: root.mode === "EDIT" ? "EDIT" : "GENERATE",
      jobs: list,
      latest,
      updatedAt: new Date(latest.createdAt).getTime(),
      previewUrl: previewJob?.previewUrl ?? previewJob?.sourcePreviewUrl ?? null,
      hasPending: list.some((job) => job.status === "QUEUED" || job.status === "PROCESSING"),
    });
  }
  return threads.sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function AiImageStudioClient() {
  const [library, setLibrary] = useState<Library>({ jobs: [], photos: [] });
  const [galleries, setGalleries] = useState<DeliveryGallery[]>([]);
  const [deliveryGallery, setDeliveryGallery] = useState("");
  const [mode, setMode] = useState<"GENERATE" | "EDIT">("GENERATE");
  const [batchCount, setBatchCount] = useState(1);
  const [source, setSource] = useState("");
  const [uploadedImage, setUploadedImage] = useState<{ key: string; mimeType: string; filename: string } | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ImageView>("home");
  const [railOpen, setRailOpen] = useState(false);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replySourceJobId, setReplySourceJobId] = useState<string | null>(null);
  const [threadPrompt, setThreadPrompt] = useState("");
  const requestKeyRef = useRef<string | null>(null);
  const pendingOpenJobRef = useRef<string | null>(null);
  const threadInputRef = useRef<HTMLTextAreaElement | null>(null);

  const refresh = useCallback(async () => {
    try { const [nextLibrary, nextGalleries] = await Promise.all([listAiImageLibraryAction(), listAiImageDeliveryGalleriesAction()]); setLibrary(nextLibrary); setGalleries(nextGalleries); if (!deliveryGallery && nextGalleries[0]) setDeliveryGallery(nextGalleries[0].id); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load the image library."); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!library.jobs.some((job) => job.status === "QUEUED" || job.status === "PROCESSING")) return;
    const timer = setTimeout(() => void refresh(), 5000);
    return () => clearTimeout(timer);
  }, [library, refresh]);

  const threads = useMemo(() => buildImageThreads(library.jobs), [library.jobs]);
  useEffect(() => {
    const jobId = pendingOpenJobRef.current;
    if (!jobId) return;
    const job = library.jobs.find((candidate) => candidate.id === jobId);
    if (!job) return;
    pendingOpenJobRef.current = null;
    setSelectedThreadId(findThreadRootId(jobId, library.jobs));
    setView("library");
  }, [library.jobs]);
  useEffect(() => {
    setReplySourceJobId(null);
    setThreadPrompt("");
  }, [selectedThreadId]);

  const activeThread = threads.find((thread) => thread.id === selectedThreadId) ?? null;
  const replySourceCandidates = activeThread ? activeThread.jobs.filter((job) => Boolean(job.output)) : [];
  const replySourceJob = activeThread ? (replySourceCandidates.find((job) => job.id === replySourceJobId) ?? replySourceCandidates[replySourceCandidates.length - 1] ?? null) : null;

  const uploadReferenceImage = async (file?: File) => {
    if (!file) return;
    setError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size < 1 || file.size > 20_000_000) {
      setError("Reference images must be no larger than 20 MB.");
      return;
    }
    setUploadingImage(true);
    try {
      const signed = await createAiImageReferenceUploadUrlAction({ mimeType: file.type, sizeBytes: file.size });
      if (!signed.success) throw new Error(signed.error ?? "Could not prepare the image upload.");
      const response = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!response.ok) throw new Error(`Image upload failed (HTTP ${response.status}). Check the Cloudflare R2 CORS settings and try again.`);
      setUploadedImage({ key: signed.key, mimeType: file.type, filename: file.name });
      setSource(`uploaded:${signed.key}`);
      setMode("EDIT");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the reference image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const [kind, id] = source.split(":", 2);
      const idempotencyKey = requestKeyRef.current ?? newIdempotencyKey();
      requestKeyRef.current = idempotencyKey;
      const result = await queueAiImageJobAction({
        prompt, mode, batchCount, idempotencyKey,
        ...(mode === "EDIT" && kind === "media" ? { sourceMediaAssetId: id } : {}),
        ...(mode === "EDIT" && kind === "generated" ? { sourceAiImageAssetId: id } : {}),
        ...(mode === "EDIT" && kind === "uploaded" && uploadedImage ? { sourceStorageKey: id, sourceMimeType: uploadedImage.mimeType } : {}),
      });
      if (!result.success) { setError(result.error ?? "Could not queue the image request."); return; }
      const newJobId = result.jobIds?.[0];
      if (newJobId) pendingOpenJobRef.current = newJobId;
      setPrompt(""); requestKeyRef.current = null; await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not queue the image request."); }
    finally { setBusy(false); }
  };

  const submitThreadEdit = async () => {
    const sourceAssetId = replySourceJob?.output?.id;
    if (!sourceAssetId || threadPrompt.trim().length < 12) return;
    setBusy(true); setError(null);
    try {
      const result = await queueAiImageJobAction({ prompt: threadPrompt.trim(), mode: "EDIT", batchCount: 1, idempotencyKey: newIdempotencyKey(), sourceAiImageAssetId: sourceAssetId });
      if (!result.success) { setError(result.error ?? "Could not queue the image edit."); return; }
      setThreadPrompt(""); setReplySourceJobId(null); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not queue the image edit."); }
    finally { setBusy(false); }
  };

  const review = async (assetId: string, status: "IN_REVIEW" | "APPROVED" | "REJECTED") => {
    setBusy(true); setError(null);
    try {
      const result = await reviewAiImageAssetAction({ assetId, status });
      if (!result.success) { setError(result.error ?? "Could not update the image review."); return; }
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update the image review."); }
    finally { setBusy(false); }
  };

  const publish = async (assetId: string) => {
    if (!deliveryGallery) { setError("Choose a destination gallery first."); return; }
    setBusy(true); setError(null);
    try { const result = await publishApprovedAiImageAction({ assetId, galleryId: deliveryGallery }); if (!result.success) { setError(result.error ?? "Could not add the image to the gallery."); return; } await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not add the image to the gallery."); }
    finally { setBusy(false); }
  };

  const controlJob = async (jobId: string, action: "CANCEL" | "RETRY") => {
    setBusy(true); setError(null);
    try { const result = await controlAiImageJobAction({ jobId, action }); if (!result.success) { setError(result.error ?? "Could not control the image job."); return; } await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not control the image job."); }
    finally { setBusy(false); }
  };

  const openThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setView("library");
    setRailOpen(false);
  };
  const openThreadForJob = (jobId: string) => openThread(findThreadRootId(jobId, library.jobs));
  const openView = (next: ImageView) => {
    if (next === "library" && !selectedThreadId && threads[0]) setSelectedThreadId(threads[0].id);
    setView(next); setRailOpen(false);
  };

  const outputs = library.jobs.filter((job) => Boolean(job.output));
  const reviewJobs = library.jobs.filter((job) => job.output && job.output.reviewStatus !== "APPROVED");
  const reviewCount = library.jobs.filter((job) => job.output?.reviewStatus === "IN_REVIEW").length;
  const approvedJobs = library.jobs.filter((job) => job.output?.reviewStatus === "APPROVED");
  const deliverableCount = approvedJobs.filter((job) => !job.output?.deliveryMediaAssetId).length;

  const cardHandlers = {
    busy,
    galleries,
    deliveryGallery,
    onSelectGallery: setDeliveryGallery,
    onReview: (assetId: string, status: "IN_REVIEW" | "APPROVED" | "REJECTED") => void review(assetId, status),
    onPublish: (assetId: string) => void publish(assetId),
    onControlJob: (jobId: string, action: "CANCEL" | "RETRY") => void controlJob(jobId, action),
    onRefresh: refresh,
  };

  const renderJobGrid = (jobs: ImageJob[], emptyTitle: string, emptyText: string) => (
    jobs.length === 0
      ? <div className="ai-film-empty"><strong>{emptyTitle}</strong><p>{emptyText}</p></div>
      : <div className="ai-image-grid">{jobs.map((job) => (
        <ImageJobCard key={job.id} job={job} {...cardHandlers} onOpenThread={() => openThreadForJob(job.id)} />
      ))}</div>
  );

  const renderThreadSummary = (thread: ImageThread, card = false) => (
    <ThreadSummary
      key={thread.id}
      thread={thread}
      active={view === "library" && selectedThreadId === thread.id}
      card={card}
      onClick={() => openThread(thread.id)}
    />
  );

  const renderReplyBox = () => {
    const disabled = busy || !replySourceJob || (activeThread?.hasPending ?? false);
    return (
      <div className="ai-image-chat-reply">
        <div className="ai-image-chat-reply-head">
          <span className="ai-image-chat-who">Continue this chat</span>
          <small>{replySourceJob ? `Editing the image from ${new Date(replySourceJob.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "No finished image to edit yet"}</small>
        </div>
        <textarea
          ref={threadInputRef}
          value={threadPrompt}
          onChange={(event) => setThreadPrompt(event.target.value)}
          maxLength={4000}
          disabled={disabled}
          placeholder="Describe the next change. The agent edits the selected image and keeps this chat history…"
        />
        <div className="ai-image-chat-reply-foot">
          <span className="text-[10px] text-zinc-500">The new edit stays in this chat. Say what must remain unchanged.</span>
          <button type="button" className="ai-film-btn ai-film-btn-primary" disabled={disabled || threadPrompt.trim().length < 12} onClick={() => void submitThreadEdit()}>
            {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Send edit
          </button>
        </div>
        {activeThread?.hasPending && <p className="ai-image-chat-wait">An image in this chat is still generating. Wait for it to finish before you send the next edit.</p>}
      </div>
    );
  };

  const renderComposer = () => (
    <section className="ai-film-composer">
      <div className="ai-film-composer-head">
        <span className="ai-film-composer-badge"><Sparkles className="h-3 w-3" /> New image</span>
        <h2>Describe the image.</h2>
        <p>Be specific about subject, framing, lighting, style, and what must stay consistent. Every new image starts its own chat, so you can keep editing it later.</p>
      </div>
      <div className="grid grid-cols-2 rounded-lg bg-zinc-900 p-1 text-sm">
        <button type="button" onClick={() => setMode("GENERATE")} className={`rounded-md px-3 py-2 ${mode === "GENERATE" ? "bg-violet-500 text-white" : "text-zinc-400"}`}>Create image</button>
        <button type="button" onClick={() => setMode("EDIT")} className={`rounded-md px-3 py-2 ${mode === "EDIT" ? "bg-violet-500 text-white" : "text-zinc-400"}`}>Edit a photo</button>
      </div>
      {mode === "EDIT" && <div className="mt-4 space-y-4 rounded-lg border border-white/10 bg-black/20 p-4">
        <label className="block text-xs text-zinc-400">Source photo<select value={source.startsWith("uploaded:") ? "" : source} onChange={(event) => { setUploadedImage(null); setSource(event.target.value); }} className="mt-1 w-full"><option value="">Choose an image from your library</option>{library.photos.map((photo) => <option key={photo.id} value={`media:${photo.id}`}>{photo.filename}</option>)}{library.jobs.filter((job) => job.output).map((job) => <option key={job.output!.id} value={`generated:${job.output!.id}`}>{job.output!.filename}</option>)}</select><span className="mt-1 block text-[10px] text-zinc-500">Choosing an image from this library continues that image chat.</span></label>
        <label className="block text-xs text-zinc-400">Or upload an image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage} onChange={(event) => { void uploadReferenceImage(event.target.files?.[0]); event.currentTarget.value = ""; }} className="mt-1 block w-full text-xs" />{uploadingImage ? <span className="mt-1 block text-violet-300">Uploading reference…</span> : uploadedImage ? <span className="mt-1 block text-emerald-300">Uploaded: {uploadedImage.filename}</span> : <span className="mt-1 block text-zinc-500">JPEG, PNG, or WebP · up to 20 MB</span>}</label>
      </div>}
      <div className="mt-4 space-y-4">
        <label className="block text-xs text-zinc-400">Prompt<textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={4000} placeholder={mode === "EDIT" ? "Describe the requested changes and what must remain unchanged…" : "A cinematic character portrait, natural skin texture, soft window light…"} className="mt-1 min-h-36 w-full" /></label>
        <label className="block text-xs text-zinc-400">Variants<select value={batchCount} onChange={(event) => setBatchCount(Number(event.target.value))} disabled={busy} className="mt-1 w-full"><option value={1}>1 image</option><option value={2}>2 variants</option><option value={3}>3 variants</option><option value={4}>4 variants</option></select><span className="mt-1 block text-[10px] text-zinc-500">Each variant remains private until reviewed and approved.</span></label>
        <button type="button" onClick={() => void submit()} disabled={busy || prompt.trim().length < 12 || (mode === "EDIT" && !source)} className="ai-film-cta inline-flex items-center justify-center gap-2">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{busy ? "Queueing…" : mode === "EDIT" ? "Queue photo edit" : "Generate image"}</button>
        <p className="text-[11px] text-zinc-500">Generation runs on the video worker. Keep <code>pnpm video:worker</code> active. Gemini image usage may incur charges.</p>
      </div>
    </section>
  );

  return <main className="ai-film-studio ai-image-studio min-h-dvh text-zinc-100" data-view={view}>
    <div className="ai-film-aurora" aria-hidden="true" />
    <div className="ai-film-grain" aria-hidden="true" />

    <div className="ai-film-app">
      <aside className={`ai-film-rail ${railOpen ? "is-open" : ""}`} aria-label="Image studio navigation">
        <div className="ai-film-rail-brand">
          <span className="ai-film-mark">MG</span>
          <span className="ai-film-brandtext">AI IMAGE STUDIO<span>Muzuka creative</span></span>
        </div>
        <nav className="ai-film-rail-nav">
          <p className="ai-film-rail-label">Studio</p>
          <button type="button" className={`ai-film-rail-item ${view === "home" ? "is-active" : ""}`} onClick={() => openView("home")}>
            <House className="ai-film-rail-icon" /><span>Home</span>
          </button>
          <button type="button" className={`ai-film-rail-item ${view === "library" ? "is-active" : ""}`} onClick={() => openView("library")}>
            <MessageSquare className="ai-film-rail-icon" /><span>Chats</span><em className="ai-film-rail-badge">{threads.length}</em>
          </button>
          <button type="button" className={`ai-film-rail-item ${view === "review" ? "is-active" : ""}`} onClick={() => openView("review")}>
            <CirclePlay className="ai-film-rail-icon" /><span>Review</span>{reviewCount > 0 ? <em className="ai-film-rail-badge is-alert">{reviewCount}</em> : <em className="ai-film-rail-badge">{reviewJobs.length}</em>}
          </button>
          <button type="button" className={`ai-film-rail-item ${view === "deliver" ? "is-active" : ""}`} onClick={() => openView("deliver")}>
            <Globe className="ai-film-rail-icon" /><span>Deliver</span><em className="ai-film-rail-badge">{deliverableCount}</em>
          </button>
        </nav>
        {threads.length > 0 && <div className="ai-film-rail-recent">
          <p className="ai-film-rail-label">Recent chats</p>
          {threads.slice(0, 5).map((thread) => (
            <button key={thread.id} type="button" title={thread.title} className={`ai-film-rail-recent-item ${view === "library" && selectedThreadId === thread.id ? "is-active" : ""}`} onClick={() => openThread(thread.id)}>
              {thread.title}
            </button>
          ))}
        </div>}
        <div className="ai-film-rail-foot">
          <button type="button" className="ai-film-rail-new" onClick={() => openView("home")}><Plus className="h-4 w-4" /> New image</button>
          <p>{library.jobs.length} job{library.jobs.length === 1 ? "" : "s"} · {threads.length} chat{threads.length === 1 ? "" : "s"} · {approvedJobs.length} approved</p>
        </div>
      </aside>
      {railOpen && <button type="button" aria-label="Close menu" className="ai-film-scrim" onClick={() => setRailOpen(false)} />}
      <div className="ai-film-shell">
        <header className="ai-film-topbar">
          <button type="button" className="ai-film-mobile-btn" aria-label="Open menu" onClick={() => setRailOpen(true)}><Menu className="h-5 w-5" /></button>
          <div className="ai-film-crumb">
            <span className="ai-film-eyebrow">AI Image Studio</span>
            <strong>{view === "home" ? "Home" : view === "library" ? "Chats" : view === "review" ? "Review" : "Deliver"}</strong>
          </div>
          <div className="ai-film-topbar-actions">
            <button type="button" className="ai-film-btn ai-film-btn-primary" onClick={() => openView("home")}><Plus className="h-4 w-4" /> New image</button>
            <button type="button" onClick={() => void refresh()} className="ai-film-btn ai-film-btn-ghost"><RefreshCw className="h-4 w-4" /> Refresh</button>
          </div>
        </header>
        <div className="ai-film-content">
          {view === "home" && <section className="ai-film-hero ai-film-hero-home">
            <p className="ai-film-eyebrow"><Sparkles className="h-3.5 w-3.5" /> Creative tools</p>
            <h1>Create any image from one prompt.</h1>
            <p>Create visual references and edit client photos. Every image keeps its own chat, so you can open it later and tell the agent what to change next.</p>
            <div className="ai-film-hero-meta">
              <span><strong>{threads.length}</strong> chats</span>
              <span><strong>{outputs.length}</strong> results</span>
              <span><strong>{reviewCount}</strong> to review</span>
              <span><strong>{approvedJobs.length}</strong> approved</span>
            </div>
          </section>}
          {error && <div role="alert" className="ai-film-alert is-error"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}

          {view === "home" && <div className="ai-film-main space-y-5">{renderComposer()}</div>}

          {view === "home" && <section className="ai-film-library-panel ai-film-library-home">
            <div className="ai-film-panel-head">
              <div><p className="ai-film-eyebrow">Recent work</p><h2>Recent image chats</h2></div>
              <span className="ai-film-count">{threads.length}</span>
            </div>
            <p className="mb-4 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-zinc-400">Each chat keeps the first prompt, the result, and every follow-up edit. Open a chat to see what the image was made for and to continue from that image.</p>
            {threads.length === 0
              ? <div className="ai-film-empty"><strong>No image chats yet</strong><p>Use the prompt above to generate your first image. Its chat will appear here.</p></div>
              : <div className="ai-image-thread-cards">{threads.slice(0, 6).map((thread) => renderThreadSummary(thread, true))}</div>}
          </section>}

          {view === "library" && <section className="ai-film-library-panel">
            <div className="ai-film-panel-head">
              <div><p className="ai-film-eyebrow">Chat history</p><h2>Image chats</h2></div>
              <span className="ai-film-count">{threads.length}</span>
            </div>
            <div className="ai-image-chat-layout">
              <aside className="ai-image-chat-list" aria-label="Image chats">
                {threads.length === 0
                  ? <div className="ai-film-empty"><strong>No chats yet</strong><p>Create an image to start a chat.</p></div>
                  : threads.map((thread) => renderThreadSummary(thread))}
              </aside>
              <div className="ai-image-chat-panel">
                {activeThread ? <>
                  <div className="ai-image-chat-head">
                    <div className="min-w-0">
                      <span className={`ai-image-chip-task ai-image-mini-tag ${activeThread.mode === "EDIT" ? "is-edit" : "is-generate"}`}>{activeThread.mode === "EDIT" ? "Photo edit chat" : "Generated image chat"}</span>
                      <h3>{activeThread.title}</h3>
                      <p>{activeThread.jobs.length} step{activeThread.jobs.length === 1 ? "" : "s"} in this chat · started {new Date(activeThread.jobs[0].createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                  </div>
                  <div className="ai-image-chat-thread">
                    {activeThread.jobs.map((job) => (
                      <div key={job.id} className="ai-image-chat-turn">
                        <div className="ai-image-chat-bubble">
                          <span className="ai-image-chat-who">You · {job.mode === "EDIT" ? "Edit request" : "New image"} · {new Date(job.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
                          <ChatPrompt text={job.prompt} />
                        </div>
                        <div className="ai-image-chat-answer">
                          <span className="ai-image-chat-who">Studio</span>
                          <div className="ai-image-chat-message-card">
                            <ImageJobCard
                              job={job}
                              {...cardHandlers}
                              isEditSource={replySourceJob?.id === job.id}
                              onEditFrom={activeThread.hasPending ? undefined : (sourceJob) => { setReplySourceJobId(sourceJob.id); threadInputRef.current?.focus(); }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {renderReplyBox()}
                </> : <div className="ai-film-empty"><strong>Choose a chat</strong><p>Pick an image chat on the left to see its prompt, results, and next edits.</p></div>}
              </div>
            </div>
          </section>}

          {view === "review" && <section className="ai-film-library-panel">
            <div className="ai-film-panel-head">
              <div><p className="ai-film-eyebrow">Quality check</p><h2>Review images</h2></div>
              <span className="ai-film-count">{reviewJobs.length}</span>
            </div>
            <p className="mb-4 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-zinc-400">Approve an image to unlock gallery delivery. Reject an image to send it back for another take. Private images can be sent to review when ready.</p>
            {renderJobGrid(reviewJobs, "Nothing to review", "New results appear here until you approve them.")}
          </section>}

          {view === "deliver" && <section className="ai-film-library-panel">
            <div className="ai-film-panel-head">
              <div><p className="ai-film-eyebrow">Client delivery</p><h2>Approved images</h2></div>
              <span className="ai-film-count">{approvedJobs.length}</span>
            </div>
            <p className="mb-4 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-zinc-400">Choose a gallery on each approved image and add it as a draft. Customers can see it after the gallery is released.</p>
            {renderJobGrid(approvedJobs, "No approved images yet", "Approve an image in Review to deliver it to a client gallery.")}
          </section>}
        </div>
      </div>
    </div>
  </main>;
}

function ChatPrompt({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 280;
  return <>
    <p className={isLong && !expanded ? "is-collapsed" : ""}>{text}</p>
    {isLong && <button type="button" className="ai-image-chat-expand" onClick={() => setExpanded((current) => !current)}>{expanded ? "Show less" : "Show full prompt"}</button>}
  </>;
}

function ThreadSummary({ thread, active, onClick, card = false }: { thread: ImageThread; active?: boolean; onClick: () => void; card?: boolean }) {
  const when = new Date(thread.latest.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <button type="button" onClick={onClick} title={thread.title} className={`ai-image-thread-item ${active ? "is-active" : ""} ${card ? "is-card" : ""}`}>
      <span className="ai-image-thread-thumb">{thread.previewUrl ? <Image src={thread.previewUrl} alt="" width={96} height={96} unoptimized /> : <MessageSquare className="h-4 w-4" />}</span>
      <span className="ai-image-thread-text">
        <span className="ai-image-thread-title">{thread.title}</span>
        <span className="ai-image-thread-meta">
          <em className={`ai-image-mini-tag ${thread.mode === "EDIT" ? "is-edit" : "is-generate"}`}>{thread.mode === "EDIT" ? "Photo edit" : "Generated"}</em>
          <span>{thread.jobs.length} {thread.jobs.length === 1 ? "image" : "images"}</span>
          <span>· {when}</span>
          {thread.hasPending && <em className="ai-image-mini-tag is-live">working</em>}
        </span>
      </span>
    </button>
  );
}

function ImageJobCard({ job, busy, galleries, deliveryGallery, onSelectGallery, onReview, onPublish, onControlJob, onRefresh, onOpenThread, onEditFrom, isEditSource = false }: {
  job: ImageJob;
  busy: boolean;
  galleries: DeliveryGallery[];
  deliveryGallery: string;
  onSelectGallery: (galleryId: string) => void;
  onReview: (assetId: string, status: "IN_REVIEW" | "APPROVED" | "REJECTED") => void;
  onPublish: (assetId: string) => void;
  onControlJob: (jobId: string, action: "CANCEL" | "RETRY") => void;
  onRefresh: () => void | Promise<void>;
  onOpenThread?: () => void;
  onEditFrom?: (job: ImageJob) => void;
  isEditSource?: boolean;
}) {
  const [showBefore, setShowBefore] = useState(false);
  const isEdit = job.mode === "EDIT";
  const canCompare = isEdit && Boolean(job.sourcePreviewUrl) && Boolean(job.previewUrl);
  const mediaUrl = showBefore && canCompare ? job.sourcePreviewUrl : job.previewUrl;
  const reviewStatus = job.output?.reviewStatus;
  const created = new Date(job.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const statusTone = job.status === "COMPLETED" ? "is-ok" : job.status === "FAILED" ? "is-bad" : job.status === "CANCELLED" ? "is-muted" : "is-live";
  return (
    <article className="ai-image-card">
      <div className="ai-image-card-media">
        {mediaUrl
          ? <Image src={mediaUrl} alt={showBefore ? "Original source" : (job.output?.filename ?? "Generated image")} width={480} height={360} unoptimized className="ai-image-card-img" />
          : <div className="ai-image-card-empty">{isPendingJob(job) && job.status !== "CANCELLED" && job.status !== "FAILED" ? <LoaderCircle className="h-5 w-5 animate-spin" /> : job.status === "FAILED" ? "Generation failed" : "No image"}</div>}
        <span className={`ai-image-chip ai-image-chip-task ${isEdit ? "is-edit" : "is-generate"}`}>{isEdit ? <ImagePlus className="h-2.5 w-2.5" /> : <Sparkles className="h-2.5 w-2.5" />}{isEdit ? "Photo edit" : "Generated"}</span>
        <span className={`ai-image-chip ai-image-chip-status ${statusTone}`}>{job.status.toLowerCase()}</span>
        {canCompare && <button type="button" className="ai-image-compare" onClick={() => setShowBefore((current) => !current)}>{showBefore ? "Show after" : "Show before"}</button>}
        {showBefore && canCompare && <span className="ai-image-before-label">Before</span>}
      </div>
      <div className="ai-image-card-body">
        <p className="ai-image-card-prompt" title={job.prompt}>{job.prompt}</p>
        <div className="ai-image-card-meta">
          <span>{created}</span>
          {onOpenThread ? <button type="button" className="ai-image-card-link" onClick={onOpenThread}>Open chat →</button> : job.modelId ? <span title={job.modelId}>{job.modelId}</span> : null}
        </div>
        {job.status === "QUEUED" && <p className="ai-image-card-note is-warn">Waiting for the video worker. Start <code>pnpm video:worker</code>.</p>}
        {job.status === "PROCESSING" && Date.now() - new Date(job.updatedAt).getTime() > 10 * 60 * 1000 && <p className="ai-image-card-note is-warn">No worker update for 10 minutes. Restart <code>pnpm video:worker</code>.</p>}
        {job.error && <p className="ai-image-card-note is-bad" title={job.error}>{job.error}</p>}
        {job.output && (
          <div className="ai-image-card-actions">
            <div className="ai-image-card-row">
              <span className={`ai-image-review is-${reviewStatus?.toLowerCase().replace("_", "-")}`}>Review: {reviewStatus?.toLowerCase().replace("_", " ")}</span>
              {reviewStatus === "IN_REVIEW" && <span className="ai-image-card-rowgap">
                <button type="button" disabled={busy} onClick={() => onReview(job.output!.id, "APPROVED")} className="ai-image-btn is-approve">Approve</button>
                <button type="button" disabled={busy} onClick={() => onReview(job.output!.id, "REJECTED")} className="ai-image-btn is-reject">Reject</button>
              </span>}
            </div>
            {(reviewStatus === "PRIVATE" || reviewStatus === "REJECTED") && <button type="button" disabled={busy} onClick={() => onReview(job.output!.id, "IN_REVIEW")} className="ai-image-btn is-quiet">{reviewStatus === "REJECTED" ? "Send back to review" : "Send to review"}</button>}
            <details>
              <summary>Delivery readiness</summary>
              <DeliverySafetyControls asset={job.output} disabled={busy} onSaved={() => void onRefresh()} />
            </details>
            {reviewStatus === "APPROVED" && !job.output.deliveryMediaAssetId && <div className="ai-image-card-publish">
              <select value={deliveryGallery} onChange={(event) => onSelectGallery(event.target.value)} disabled={busy}>
                <option value="">Choose gallery</option>
                {galleries.map((gallery) => <option key={gallery.id} value={gallery.id}>{gallery.title} — {gallery.booking.client.name}</option>)}
              </select>
              <button type="button" disabled={busy || !deliveryGallery} onClick={() => onPublish(job.output!.id)} className="ai-image-btn is-publish">Add to gallery</button>
            </div>}
            {job.output.deliveryMediaAssetId && <span className="ai-image-card-added">Added to gallery as draft</span>}
            {onEditFrom && <button type="button" disabled={busy} onClick={() => onEditFrom(job)} className={`ai-image-btn is-source ${isEditSource ? "is-selected" : ""}`}>{isEditSource ? "Editing from this image" : "Continue from this image"}</button>}
          </div>
        )}
        {(job.status === "QUEUED" || job.status === "PROCESSING") && <button type="button" disabled={busy} onClick={() => onControlJob(job.id, "CANCEL")} className="ai-image-btn is-quiet is-left">Cancel job</button>}
        {(job.status === "FAILED" || job.status === "CANCELLED") && <button type="button" disabled={busy} onClick={() => onControlJob(job.id, "RETRY")} className="ai-image-btn is-quiet is-left">Retry job</button>}
      </div>
    </article>
  );
}
