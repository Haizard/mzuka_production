"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clapperboard, LoaderCircle, Megaphone, RefreshCw, Sparkles } from "lucide-react";
import {
  approveLongFormSectionAction, approveSocialCampaignAction, assembleLongFormProjectAction,
  abortLongFormUploadAction, completeLongFormUploadAction, createLongFormProjectAction,
  createLongFormUploadAction, createSectionEditAction, signLongFormUploadPartsAction,
  createSocialCampaignAction, getCreativeStudioDataAction, refreshSocialCampaignStatusAction, startSocialCampaignAction,
} from "./actions";
import { buildMultipartChunkRanges } from "@/lib/creative-studio-workflows";

type StudioData = Awaited<ReturnType<typeof getCreativeStudioDataAction>>;
const panel = "rounded-2xl border border-white/10 bg-zinc-950/70 p-5 shadow-xl shadow-black/10";
const field = "w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400/50";
function readIdList(value: unknown, key: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [] as string[];
  const ids = (value as Record<string, unknown>)[key];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}
function readId(value: unknown, key: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const id = (value as Record<string, unknown>)[key];
  return typeof id === "string" ? id : null;
}

export default function CreativeStudio({ data: initial }: { data: StudioData }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [sceneTimes, setSceneTimes] = useState<number[]>([]);
  const [runtimeMinutes, setRuntimeMinutes] = useState(60);
  const [indexing, setIndexing] = useState(false);
  const [uploadGalleryId, setUploadGalleryId] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    if (!data.campaigns.some((campaign) => campaign.status === "GENERATING" || campaign.status === "RENDERING")) return;
    const timer = window.setInterval(() => { void getCreativeStudioDataAction().then(setData).catch(() => undefined); }, 10_000);
    return () => window.clearInterval(timer);
  }, [data.campaigns]);
  function run(task: () => Promise<unknown>) {
    start(async () => {
      const result = await task() as { success?: boolean; error?: string };
      setMessage(result.success ? "Workflow updated." : result.error ?? "Could not complete the action.");
      if (result.success) setData(await getCreativeStudioDataAction());
    });
  }
  async function detectScenes() {
    if (!sourceId) { setMessage("Choose a source video before indexing scenes."); return; }
    setIndexing(true); setMessage(""); setSceneTimes([]);
    try {
      const response = await fetch(`/api/admin/video-editor/sources/${encodeURIComponent(sourceId)}/storyboard`);
      const payload = await response.json() as { error?: string; durationSeconds?: number; sceneTimes?: number[] };
      if (!response.ok || !Array.isArray(payload.sceneTimes) || !payload.durationSeconds) throw new Error(payload.error ?? "Could not index scenes.");
      setSceneTimes(payload.sceneTimes); setRuntimeMinutes(Math.max(10, Math.ceil(payload.durationSeconds / 60)));
      setMessage(`Indexed ${payload.sceneTimes.length} scene boundaries locally. Section breaks will snap near these cuts.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Scene indexing failed."); }
    finally { setIndexing(false); }
  }
  async function uploadLongFormSource(file?: File) {
    if (!file || !uploadGalleryId) { setMessage("Choose a destination gallery and a video file."); return; }
    setUploadProgress(0); setMessage("Starting secure multipart upload…");
    let uploadId: string | undefined;
    try {
      const started = await createLongFormUploadAction({ galleryId: uploadGalleryId, filename: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size });
      if (!started.success) throw new Error(started.error);
      uploadId = started.uploadId;
      const signed = await signLongFormUploadPartsAction(uploadId);
      if (!signed.success) throw new Error(signed.error);
      const parts: Array<{ PartNumber: number; ETag: string }> = [];
      const chunks = buildMultipartChunkRanges(file.size, started.partSize);
      if (chunks.length !== signed.parts.length) throw new Error("The server signed an unexpected number of upload parts.");
      for (const part of signed.parts) {
        const chunk = chunks[part.partNumber - 1];
        if (!chunk) throw new Error("The upload part index is invalid.");
        const uploaded = await fetch(part.url, { method: "PUT", body: file.slice(chunk.start, chunk.end) });
        if (!uploaded.ok) throw new Error(`Upload part ${part.partNumber} failed (${uploaded.status}).`);
        const etag = uploaded.headers.get("ETag");
        if (!etag) throw new Error("The storage bucket did not expose the ETag response header. Add ETag to CORS ExposeHeaders.");
        parts.push({ PartNumber: part.partNumber, ETag: etag });
        setUploadProgress(Math.round((part.partNumber / signed.parts.length) * 100));
      }
      const completed = await completeLongFormUploadAction(uploadId, parts);
      if (!completed.success) throw new Error(completed.error);
      setData(await getCreativeStudioDataAction()); setSourceId(completed.assetId);
      setMessage("Large source uploaded and added to the selected gallery. You can index scenes and create its edit project now.");
    } catch (error) {
      if (uploadId) await abortLongFormUploadAction(uploadId).catch(() => undefined);
      setMessage(error instanceof Error ? error.message : "Long-form source upload failed.");
    } finally { setUploadProgress(null); }
  }
  function submitSocialCampaign(form: FormData) {
    start(async () => {
      const created = await createSocialCampaignAction({
        galleryId: form.get("galleryId"), title: form.get("title"), brief: form.get("brief"),
        audience: form.get("audience"), callToAction: form.get("cta"), platforms: form.getAll("platforms"),
        targetDurationSeconds: form.get("duration"), approvalRequired: form.get("approval") === "on",
        brandColor: form.get("brandColor"), logoAssetId: form.get("logoAssetId") || undefined,
      });
      if (!created.success) { setMessage(created.error); return; }
      const music = form.get("music");
      if (music instanceof File && music.size > 0) {
        const musicForm = new FormData(); musicForm.set("music", music);
        try {
          const response = await fetch(`/api/admin/creative-studio/campaigns/${encodeURIComponent(created.campaignId)}/music`, { method: "PUT", body: musicForm });
          const payload = await response.json() as { error?: string };
          if (!response.ok) { setMessage(payload.error ?? "Could not upload the music bed."); return; }
        } catch (error) { setMessage(error instanceof Error ? error.message : "Could not upload the music bed."); return; }
      }
      const started = await startSocialCampaignAction(created.campaignId);
      if (!started.success) { setMessage(started.error); setData(await getCreativeStudioDataAction()); return; }
      setMessage("Campaign plan created. Generated shots and platform renders are now queued.");
      setData(await getCreativeStudioDataAction());
    });
  }
  const galleries = data.galleries;

  return <main className="space-y-7 pb-16">
    <header className="relative overflow-hidden rounded-3xl border border-amber-300/15 bg-gradient-to-br from-zinc-900 via-zinc-950 to-amber-950/40 p-7 sm:p-9">
      <div className="absolute -right-16 -top-24 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl" />
      <div className="relative max-w-3xl">
        <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.22em] text-amber-300"><Sparkles size={15}/> AI production workspace</p>
        <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Creative Studio</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-300">Two focused workflows: shape a long-form film with an editor in control, or turn a campaign brief into platform-ready social cuts with AI handling the first pass.</p>
        <div className="mt-5 flex flex-wrap gap-3"><Link href="/admin/video-editor" className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-semibold text-zinc-950">Open AI Video Editor <ArrowRight size={15}/></Link><span className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-zinc-400">Private drafts · human review stays available</span></div>
      </div>
    </header>
    {message && <p role="status" className="rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 text-sm text-zinc-200">{busy && <LoaderCircle className="mr-2 inline animate-spin" size={14}/ >}{message}</p>}

    <section className="grid gap-6 xl:grid-cols-2">
      <article className={panel}>
        <div className="mb-5 flex items-start gap-3"><div className="rounded-xl bg-sky-400/10 p-3 text-sky-300"><Clapperboard/></div><div><h2 className="text-xl font-semibold text-white">Long-form film edit</h2><p className="mt-1 text-sm text-zinc-400">Break a source into prompted sections, review each render, then assemble approved sections.</p></div></div>
        <div className="mb-4 rounded-xl border border-sky-300/15 bg-sky-300/[.04] p-3"><p className="mb-2 text-xs font-medium text-sky-100">Import a long camera original · up to 20 GB</p><div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]"><select value={uploadGalleryId} onChange={(event) => setUploadGalleryId(event.target.value)} className={field}><option value="">Destination gallery</option>{galleries.map((gallery) => <option key={gallery.id} value={gallery.id}>{gallery.title}</option>)}</select><input type="file" accept="video/*,.mxf,.mts,.m2ts,.ts" disabled={uploadProgress !== null} onChange={(event) => { void uploadLongFormSource(event.target.files?.[0]); event.currentTarget.value = ""; }} className="block w-full text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-300 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-zinc-950"/></div>{uploadProgress !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-sky-300 transition-all" style={{ width: `${uploadProgress}%` }}/></div>}<p className="mt-2 text-[10px] leading-4 text-zinc-500">Uploads use 64 MB parts directly to private R2/S3 storage. The bucket CORS policy must allow browser PUT and expose the ETag header.</p></div>
        <form className="grid gap-3 sm:grid-cols-2" action={(form) => run(() => createLongFormProjectAction({ galleryId: form.get("galleryId"), sourceAssetId: form.get("sourceAssetId"), title: form.get("title"), durationMinutes: form.get("durationMinutes"), sectionMinutes: form.get("sectionMinutes"), sceneTimes }))}>
          <input name="title" required minLength={2} placeholder="Film / project title" className={`${field} sm:col-span-2`}/>
          <select name="galleryId" required className={field} defaultValue=""><option value="" disabled>Choose gallery</option>{galleries.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
          <div className="flex gap-2"><select name="sourceAssetId" required className={field} value={sourceId} onChange={(event) => { setSourceId(event.target.value); setSceneTimes([]); }}><option value="" disabled>Choose source video</option>{galleries.flatMap((g) => g.videos.map((v) => <option key={v.id} value={v.id}>{g.title} · {v.filename}</option>))}</select><button type="button" disabled={indexing || !sourceId} onClick={() => void detectScenes()} className="shrink-0 rounded-xl border border-sky-300/30 px-3 text-xs text-sky-200 disabled:opacity-40">{indexing ? "Indexing…" : "Index scenes"}</button></div>
          <label className="text-xs text-zinc-400">{sceneTimes.length ? "Indexed runtime (minutes)" : "Approximate runtime (minutes)"}<input name="durationMinutes" type="number" value={runtimeMinutes} onChange={(event) => setRuntimeMinutes(Number(event.target.value))} min={10} max={240} className={`${field} mt-1`}/></label>
          <label className="text-xs text-zinc-400">Section length in minutes<input name="sectionMinutes" type="number" defaultValue={10} min={2} max={30} className={`${field} mt-1`}/></label>
          <button disabled={busy} className="rounded-xl bg-sky-300 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-50 sm:col-span-2">Create long-form workspace</button>
        </form>
        <div className="mt-5 space-y-3">{data.projects.length === 0 ? <p className="text-sm text-zinc-500">Your long-form projects will appear here.</p> : data.projects.map((project) => <div key={project.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-medium text-white">{project.title}</h3><p className="mt-1 text-xs text-zinc-500">{project.sourceAsset.filename} · {project.sections.length} sections · {project.status.toLowerCase().replaceAll("_", " ")}</p></div><button disabled={busy} onClick={() => run(() => assembleLongFormProjectAction(project.id))} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200 hover:border-sky-300/40">{readId(project.deliveryManifest, "finalJobId") ? "Mark master delivered" : readIdList(project.deliveryManifest, "stageJobIds").length ? "Advance assembly tier" : "Assemble approved sections"}</button></div>
          {readIdList(project.deliveryManifest, "stageJobIds").length > 0 && <div className="mt-3 flex flex-wrap gap-2">{readIdList(project.deliveryManifest, "stageJobIds").map((jobId, index) => <Link key={jobId} href={`/admin/video-editor?job=${jobId}`} className="rounded-lg border border-sky-300/20 px-2.5 py-1.5 text-xs text-sky-200">Review assembly group {index + 1}</Link>)}</div>}
          {readId(project.deliveryManifest, "finalJobId") && <Link href={`/admin/video-editor?job=${readId(project.deliveryManifest, "finalJobId")}`} className="mt-2 inline-block text-xs text-sky-300">Review final master render →</Link>}
          <div className="mt-3 grid gap-2">{project.sections.map((section) => <div key={section.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/[.03] px-3 py-2 text-xs"><span className="font-medium text-zinc-200">{section.sectionNumber}. {section.title}</span><span className="text-zinc-500">{Math.floor(section.startSeconds / 60)}:{String(Math.floor(section.startSeconds % 60)).padStart(2,"0")}–{Math.floor(section.endSeconds / 60)}:{String(Math.floor(section.endSeconds % 60)).padStart(2,"0")}</span><span className="ml-auto text-zinc-400">{section.editJob?.status ?? section.status.toLowerCase()}</span>{section.editJob && <Link href={`/admin/video-editor?job=${section.editJob.id}`} className="text-sky-300">Review edit</Link>}{section.editJob?.status === "APPROVED" && section.status !== "APPROVED" && <button onClick={() => run(() => approveLongFormSectionAction(section.id))} className="text-emerald-300">Mark approved</button>}{section.status === "READY" && <form className="flex basis-full gap-2" action={(form) => run(() => createSectionEditAction({ sectionId: section.id, prompt: String(form.get("prompt") ?? "") }))}><input name="prompt" required minLength={10} placeholder="Prompt this section: pacing, story beats, selects…" className={`${field} py-2`}/><button disabled={busy} className="shrink-0 rounded-lg bg-sky-300 px-3 text-xs font-semibold text-black">Queue edit</button></form>}</div>)}</div>
        </div>)}</div>
        <p className="mt-4 text-xs leading-5 text-zinc-500">Scene indexing runs locally; section boundaries snap to detected cuts near the target length. Four-second handles are included. Approved sections assemble in batches of five, with a review pass between tiers. R2/S3 multipart import supports sources up to 20 GB; section processing needs enough worker disk to stage the entire original.</p>
      </article>

      <article className={panel}>
        <div className="mb-5 flex items-start gap-3"><div className="rounded-xl bg-fuchsia-400/10 p-3 text-fuchsia-300"><Megaphone/></div><div><h2 className="text-xl font-semibold text-white">Social campaign studio</h2><p className="mt-1 text-sm text-zinc-400">Brief → script and shot plan → generated clips → platform-specific AI edits.</p></div></div>
        <form className="grid gap-3" action={submitSocialCampaign}>
          <input name="title" required placeholder="Campaign / product" className={field}/>
          <select name="galleryId" required className={field} defaultValue=""><option value="" disabled>Choose destination gallery</option>{galleries.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
          <select name="logoAssetId" className={field} defaultValue=""><option value="">No logo image</option>{galleries.flatMap((gallery) => gallery.images.map((image) => <option key={image.id} value={image.id}>{gallery.title} · {image.filename}</option>))}</select>
          <label className="text-xs text-zinc-400">Optional licensed music bed<input type="file" name="music" accept=".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg" className="mt-1 block w-full text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:text-white"/><span className="mt-1 block text-[10px] text-zinc-500">It is uploaded before AI generation starts; the worker mixes it under narration.</span></label>
          <textarea name="brief" required minLength={20} rows={3} placeholder="Product, offer, proof points, tone, restrictions, brand notes…" className={field}/>
          <div className="grid gap-3 sm:grid-cols-2"><input name="audience" placeholder="Target audience" className={field}/><input name="cta" placeholder="Call to action" className={field}/></div>
          <div className="flex flex-wrap gap-4 text-sm text-zinc-300">{["TikTok", "Instagram Reels", "YouTube Shorts"].map((platform) => <label key={platform} className="flex items-center gap-2"><input type="checkbox" name="platforms" value={platform} defaultChecked className="accent-fuchsia-400"/>{platform}</label>)}</div>
          <div className="flex flex-wrap items-center gap-4"><label className="text-xs text-zinc-400">Target duration<select name="duration" className={`${field} mt-1`} defaultValue="30"><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="45">45 seconds</option><option value="60">60 seconds</option></select></label><label className="flex items-center gap-2 text-sm text-zinc-300"><input type="checkbox" name="approval" defaultChecked className="accent-fuchsia-400"/>Require final human approval</label><label className="flex items-center gap-2 text-xs text-zinc-400">Brand color<input type="color" name="brandColor" defaultValue="#e7bd62" className="h-9 w-11 cursor-pointer rounded border border-white/10 bg-transparent"/></label></div>
          <button disabled={busy} className="rounded-xl bg-fuchsia-300 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-50">Generate campaign plan and shots</button>
        </form>
        <div className="mt-5 space-y-3">{data.campaigns.length === 0 ? <p className="text-sm text-zinc-500">Campaigns and delivery status will appear here.</p> : data.campaigns.map((campaign) => {
          const genIds = Array.isArray(campaign.videoGenerationJobIds) ? campaign.videoGenerationJobIds as string[] : [];
          const editIds = Array.isArray(campaign.videoEditJobIds) ? campaign.videoEditJobIds as string[] : [];
          const clips = data.generationJobs.filter((job) => genIds.includes(job.id));
          const edits = data.editJobs.filter((job) => editIds.includes(job.id));
          return <div key={campaign.id} className="rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-medium text-white">{campaign.title}</h3><p className="mt-1 text-xs text-zinc-500">{campaign.status.toLowerCase().replaceAll("_", " ")} · {Array.isArray(campaign.targetPlatforms) ? (campaign.targetPlatforms as string[]).join(", ") : ""}</p></div><span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-300">{campaign.approvalRequired ? "Approval on" : "Auto delivery"}</span></div>
            {campaign.creativePackage && <div className="mt-3 rounded-lg bg-white/[.03] p-3 text-xs leading-5 text-zinc-300"><b>Hook:</b> {(campaign.creativePackage as {hook?:string}).hook}<br/><b>Script:</b> {(campaign.creativePackage as {script?:string}).script}</div>}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-zinc-400">{clips.map((job, index) => <span key={job.id}>Shot {index + 1}: {job.status.toLowerCase()} {job.status === "PROCESSING" ? `${job.progress}%` : ""}</span>)}{edits.map((job) => <span key={job.id}>Render: {job.status.toLowerCase()} {job.progress}%</span>)}</div>
            {campaign.error && <p className="mt-3 text-xs text-rose-300">{campaign.error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">{campaign.status === "PLANNING" && <button disabled={busy} onClick={() => run(() => startSocialCampaignAction(campaign.id))} className="rounded-lg bg-fuchsia-300 px-3 py-2 text-xs font-semibold text-black">Start campaign generation</button>}{editIds.length > 0 && <button disabled={busy} onClick={() => run(() => refreshSocialCampaignStatusAction(campaign.id))} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200"><RefreshCw size={13}/>Refresh delivery status</button>}{campaign.status === "READY_FOR_REVIEW" && <button disabled={busy} onClick={() => run(() => approveSocialCampaignAction(campaign.id))} className="inline-flex items-center gap-2 rounded-lg border border-emerald-300/30 px-3 py-2 text-xs text-emerald-200"><CheckCircle2 size={13}/>Approve all platform versions</button>}</div>
            {edits.map((job) => job.id && <Link key={`job-${job.id}`} href={`/admin/video-editor?job=${job.id}`} className="mt-2 inline-block text-xs text-sky-300">Open platform render in editor →</Link>)}
          </div>;
        })}</div>
        <p className="mt-4 text-xs leading-5 text-zinc-500">The worker generates an AI voice narration, mixes an optional licensed music bed, adds timed captions, a branded CTA, an optional gallery logo overlay and platform-specific renders. Review generated claims, audio pronunciation, caption timing and logo safe-area placement before publishing.</p>
      </article>
    </section>
  </main>;
}
