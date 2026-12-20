"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AlertCircle, ImagePlus, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { createAiImageReferenceUploadUrlAction, controlAiImageJobAction, listAiImageDeliveryGalleriesAction, listAiImageLibraryAction, publishApprovedAiImageAction, queueAiImageJobAction, reviewAiImageAssetAction } from "./actions";
import { DeliverySafetyControls } from "./delivery-safety-controls";

type Library = Awaited<ReturnType<typeof listAiImageLibraryAction>>;
type DeliveryGallery = Awaited<ReturnType<typeof listAiImageDeliveryGalleriesAction>>[number];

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
  const requestKeyRef = useRef<string | null>(null);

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
      const idempotencyKey = requestKeyRef.current ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
      requestKeyRef.current = idempotencyKey;
      const result = await queueAiImageJobAction({
        prompt, mode, batchCount, idempotencyKey,
        ...(mode === "EDIT" && kind === "media" ? { sourceMediaAssetId: id } : {}),
        ...(mode === "EDIT" && kind === "generated" ? { sourceAiImageAssetId: id } : {}),
        ...(mode === "EDIT" && kind === "uploaded" && uploadedImage ? { sourceStorageKey: id, sourceMimeType: uploadedImage.mimeType } : {}),
      });
      if (!result.success) { setError(result.error ?? "Could not queue the image request."); return; }
      setPrompt(""); requestKeyRef.current = null; await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not queue the image request."); }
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


  return <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8 text-zinc-100 sm:px-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><div className="flex items-center gap-2 text-violet-300"><Sparkles className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-[0.2em]">Creative tools</span></div><h1 className="mt-2 text-3xl font-semibold">AI Image Studio</h1><p className="mt-2 max-w-2xl text-sm text-zinc-400">Create visual references and edit client photos. Images are saved in the shared library, ready for AI Film characters and production workflows.</p></div>
      <button onClick={() => void refresh()} className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300"><RefreshCw className="h-4 w-4" /> Refresh</button>
    </header>

    {error && <div role="alert" className="flex gap-2 rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-200"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}

    <section className="grid gap-6 lg:grid-cols-[minmax(300px,390px)_1fr]">
      <div className="h-fit space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
        <div><h2 className="font-medium">New image</h2><p className="mt-1 text-xs text-zinc-500">Be specific about subject, framing, lighting, style, and what must stay consistent.</p></div>
        <div className="grid grid-cols-2 rounded-lg bg-zinc-900 p-1 text-sm"><button onClick={() => setMode("GENERATE")} className={`rounded-md px-3 py-2 ${mode === "GENERATE" ? "bg-violet-500 text-white" : "text-zinc-400"}`}>Create</button><button onClick={() => setMode("EDIT")} className={`rounded-md px-3 py-2 ${mode === "EDIT" ? "bg-violet-500 text-white" : "text-zinc-400"}`}>Edit photo</button></div>
        {mode === "EDIT" && <>
          <label className="block text-xs text-zinc-400">Source photo<select value={source.startsWith("uploaded:") ? "" : source} onChange={(event) => { setUploadedImage(null); setSource(event.target.value); }} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"><option value="">Choose an image from your library</option>{library.photos.map((photo) => <option key={photo.id} value={`media:${photo.id}`}>{photo.filename}</option>)}{library.jobs.filter((job) => job.output).map((job) => <option key={job.output!.id} value={`generated:${job.output!.id}`}>{job.output!.filename}</option>)}</select></label>
          <label className="block text-xs text-zinc-400">Or upload an image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage} onChange={(event) => { void uploadReferenceImage(event.target.files?.[0]); event.currentTarget.value = ""; }} className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 file:mr-3 file:rounded-md file:border-0 file:bg-violet-500 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white disabled:opacity-50" />{uploadingImage ? <span className="mt-1 block text-violet-300">Uploading reference…</span> : uploadedImage ? <span className="mt-1 block text-emerald-300">Uploaded: {uploadedImage.filename}</span> : <span className="mt-1 block text-zinc-500">JPEG, PNG, or WebP · up to 20 MB</span>}</label>
        </>}
        <label className="block text-xs text-zinc-400">Prompt<textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={4000} placeholder={mode === "EDIT" ? "Describe the requested changes and what must remain unchanged…" : "A cinematic character portrait, natural skin texture, soft window light…"} className="mt-1 min-h-36 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-600" /></label>
        <label className="block text-xs text-zinc-400">Variants<select value={batchCount} onChange={(event) => setBatchCount(Number(event.target.value))} disabled={busy} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"><option value={1}>1 image</option><option value={2}>2 variants</option><option value={3}>3 variants</option><option value={4}>4 variants</option></select><span className="mt-1 block text-[10px] text-zinc-500">Each variant remains private until reviewed and approved.</span></label>
        <button onClick={() => void submit()} disabled={busy || prompt.trim().length < 12 || (mode === "EDIT" && !source)} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-500 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{busy ? "Queueing…" : mode === "EDIT" ? "Queue photo edit" : "Generate image"}</button>
        <p className="text-[11px] text-zinc-500">Generation runs on the video worker. Keep <code>pnpm video:worker</code> active. Gemini image usage may incur charges.</p>
      </div>

      <div><div className="mb-3 flex items-center justify-between"><h2 className="font-medium">Shared image library</h2><span className="text-xs text-zinc-500">{library.jobs.length} recent jobs</span></div><p className="mb-3 rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-500">Every result keeps its model, source reference, creation time, and review state for internal provenance. Only approved outputs can be delivered to a customer gallery.</p>
        {library.jobs.length === 0 ? <div className="rounded-2xl border border-dashed border-zinc-800 p-10 text-center text-sm text-zinc-500">Your generated images will appear here.</div> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{library.jobs.map((job) => <article key={job.id} className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
          {job.previewUrl ? <Image src={job.previewUrl} alt={job.output?.filename ?? "Generated image"} width={640} height={480} unoptimized className="aspect-[4/3] w-full object-cover" /> : <div className="flex aspect-[4/3] items-center justify-center bg-zinc-900 text-zinc-500">{job.status === "QUEUED" || job.status === "PROCESSING" ? <LoaderCircle className="h-6 w-6 animate-spin" /> : job.status === "FAILED" ? "Generation failed" : "Image pending"}</div>}
          <div className="space-y-2 p-3"><div className="flex items-center justify-between text-[11px]"><span className="text-zinc-400">{job.mode === "EDIT" ? "Photo edit" : "Generated"}</span><span className={job.status === "COMPLETED" ? "text-emerald-300" : job.status === "FAILED" ? "text-red-300" : "text-amber-300"}>{job.status.toLowerCase()}</span></div><p className="line-clamp-3 text-xs text-zinc-300">{job.prompt}</p>{job.status === "QUEUED" && <p className="text-xs text-amber-300">Waiting for the video worker. Start <code>pnpm video:worker</code>.</p>}{job.status === "PROCESSING" && Date.now() - new Date(job.updatedAt).getTime() > 10 * 60 * 1000 && <p className="text-xs text-amber-300">No worker update for 10 minutes. Restart <code>pnpm video:worker</code>; the worker will retry this job automatically.</p>}{job.error && <p className="text-xs text-red-300">{job.error}</p>}</div>
          {job.mode === "EDIT" && job.sourcePreviewUrl && job.previewUrl && <div className="grid grid-cols-2 gap-1 border-t border-zinc-800 bg-black p-1"><div className="relative"><Image src={job.sourcePreviewUrl} alt="Original source" width={320} height={240} unoptimized className="aspect-[4/3] w-full object-cover" /><span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] text-white">Before</span></div><div className="relative"><Image src={job.previewUrl} alt="Edited result" width={320} height={240} unoptimized className="aspect-[4/3] w-full object-cover" /><span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] text-white">After</span></div></div>}
          <div className="space-y-2 p-3"><div className="flex items-center justify-between text-[11px]"><span className="text-zinc-400">{job.mode === "EDIT" ? "Photo edit" : "Generated"}</span><span className={job.status === "COMPLETED" ? "text-emerald-300" : job.status === "FAILED" ? "text-red-300" : "text-amber-300"}>{job.status.toLowerCase()}</span></div><p className="line-clamp-3 text-xs text-zinc-300">{job.prompt}</p>{job.output && <div className="space-y-2"><div className="flex items-center justify-between gap-2 text-[10px]"><span className={job.output.reviewStatus === "APPROVED" ? "text-emerald-300" : job.output.reviewStatus === "REJECTED" ? "text-red-300" : job.output.reviewStatus === "IN_REVIEW" ? "text-sky-300" : "text-zinc-500"}>Review: {job.output.reviewStatus.toLowerCase().replace("_", " ")}</span>{job.output.reviewStatus === "IN_REVIEW" && <span className="flex gap-2"><button type="button" disabled={busy} onClick={() => void review(job.output!.id, "APPROVED")} className="rounded border border-emerald-800 px-2 py-1 text-emerald-200 disabled:opacity-40">Approve</button><button type="button" disabled={busy} onClick={() => void review(job.output!.id, "REJECTED")} className="rounded border border-red-900 px-2 py-1 text-red-200 disabled:opacity-40">Reject</button></span>}</div>{job.output && <DeliverySafetyControls asset={job.output} disabled={busy} onSaved={refresh} />}{job.output && (job.output.reviewStatus === "PRIVATE" || job.output.reviewStatus === "REJECTED") && <button type="button" disabled={busy} onClick={() => void review(job.output!.id, "IN_REVIEW")} className="text-left text-[10px] text-zinc-500 hover:text-sky-300">{job.output.reviewStatus === "REJECTED" ? "Send back to review" : "Send to review"}</button>}{job.output && job.output.reviewStatus === "APPROVED" && !job.output.deliveryMediaAssetId && <div className="flex gap-2"><select value={deliveryGallery} onChange={(event) => setDeliveryGallery(event.target.value)} disabled={busy} className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200"><option value="">Choose gallery</option>{galleries.map((gallery) => <option key={gallery.id} value={gallery.id}>{gallery.title} — {gallery.booking.client.name}</option>)}</select><button type="button" disabled={busy || !deliveryGallery} onClick={() => void publish(job.output!.id)} className="rounded border border-violet-800 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Add to gallery</button></div>}{job.output?.deliveryMediaAssetId && <span className="text-[10px] text-emerald-300">Added to gallery as draft</span>}</div>}{job.error && <p className="text-xs text-red-300">{job.error}</p>}</div>
          {(job.status === "QUEUED" || job.status === "PROCESSING") && <button type="button" disabled={busy} onClick={() => void controlJob(job.id, "CANCEL")} className="mt-2 text-[10px] text-zinc-500 hover:text-red-300">Cancel job</button>}
          {(job.status === "FAILED" || job.status === "CANCELLED") && <button type="button" disabled={busy} onClick={() => void controlJob(job.id, "RETRY")} className="mt-2 text-[10px] text-sky-300 hover:text-sky-200">Retry job</button>}
        </article>)}</div>}
      </div>
    </section>
  </main>;
}
