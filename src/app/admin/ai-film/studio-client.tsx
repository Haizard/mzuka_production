"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clapperboard, LayoutGrid, Plus, RefreshCw, Sparkles } from "lucide-react";
import {
  approveAiFilmStoryAction,
  createAiFilmProjectAction,
  developAiFilmEpisodeAction,
  developAiFilmSceneShotsAction,
  developAiFilmStoryAction,
  listAiFilmProjectsAction,
  getAiFilmContinuityReportAction,
  listAiFilmReferencePhotosAction,
  queueAiFilmAssemblyAction,
  queueAiFilmEpisodeAssemblyAction,
  queueAiFilmShotGenerationAction,
  reviewAiFilmShotAction,
  saveAiFilmShotDirectorNoteAction,
  approveAiFilmEpisodeAction,
  finishAiFilmEpisodeAudioAction,
  generateAiFilmEpisodeSubtitlesAction,
  saveAiFilmSubtitleDraftAction,
  approveAiFilmSubtitlesAction,
  queueAiFilmEpisodeDeliveryAction,
  setAiFilmCharacterReferenceAction,
  queueAiFilmCharacterPortraitAction,
  controlAiFilmProductionJobAction,
  listAiFilmDeliveryGalleriesAction,
  publishApprovedAiFilmEpisodeAction,
  publishAiFilmCatalogAction,
  setAiFilmEpisodePublicStatusAction,
} from "./actions";
import { AdvancedFilmTools } from "./advanced-film-tools";

type Projects = Awaited<ReturnType<typeof listAiFilmProjectsAction>>;
type Project = Projects[number];
type ReferencePhotos = Awaited<ReturnType<typeof listAiFilmReferencePhotosAction>>;
type DeliveryGallery = Awaited<ReturnType<typeof listAiFilmDeliveryGalleriesAction>>[number];
type Episode = Project["episodes"][number];
type Soundtrack = Project["soundtracks"][number];
type SubtitleCue = { startSeconds: number; endSeconds: number; text: string; speaker?: string };

const initialForm = {
  title: "",
  premise: "",
  genre: "Drama",
  creativeBrief: "",
  sourceScript: "",
  targetRuntimeMinutes: 120,
  episodeTargetMinutes: 10,
};

export default function AiFilmStudioClient() {
  const [projects, setProjects] = useState<Projects>([]);
  const [referencePhotos, setReferencePhotos] = useState<ReferencePhotos>([]);
  const [deliveryGalleries, setDeliveryGalleries] = useState<DeliveryGallery[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [generationResolution, setGenerationResolution] = useState<"720p" | "1080p" | "4k">("720p");
  const [assemblyResolution, setAssemblyResolution] = useState<"720p" | "1080p" | "4k">("1080p");
  const [uploadingSoundtrack, setUploadingSoundtrack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [continuityReport, setContinuityReport] = useState<Awaited<ReturnType<typeof getAiFilmContinuityReportAction>> | null>(null);
  const [pendingPortraitCharacterId, setPendingPortraitCharacterId] = useState<string | null>(null);
  const [catalogSlug, setCatalogSlug] = useState("");
  const [catalogSynopsis, setCatalogSynopsis] = useState("");
  const [catalogStatus, setCatalogStatus] = useState<"PRIVATE" | "UPCOMING" | "PUBLISHED" | "ARCHIVED">("PRIVATE");
  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? projects[0] ?? null;
  const filmReadiness = selectedProject ? {
    storyApproved: Boolean(selectedProject.approvedStoryAt),
    scenesPlanned: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.scenes.length > 0),
    shotsApproved: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.scenes.length > 0 && episode.scenes.every((scene) => scene.shots.length > 0 && scene.shots.every((shot) => shot.status === "APPROVED"))),
    episodesApproved: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.status === "APPROVED"),
    deliveryReady: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => Boolean(episode.deliveryReadyAt && episode.deliveryOutputKey)),
  } : null;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [result, photos, galleries] = await Promise.all([listAiFilmProjectsAction(), listAiFilmReferencePhotosAction(), listAiFilmDeliveryGalleriesAction()]);
      setProjects(result);
      setReferencePhotos(photos);
      setDeliveryGalleries(galleries);
      setSelectedProjectId((current) => current && result.some((project) => project.id === current) ? current : result[0]?.id ?? null);
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : "";
      setError(/DatabaseNotReachable|Can't reach database server|P1001|P2010/i.test(message)
        ? "The AI Film Studio cannot reach the project database. Check that Supabase is running and that DATABASE_URL is reachable, then refresh."
        : /AiFilmSoundtrack|AiFilmEpisode|AiFilmProject|unknown field `soundtracks`|column .* does not exist/i.test(message)
        ? "The AI Film Studio database update is missing. In Supabase SQL Editor, run the post-production migration 20261214120000_ai_film_postproduction after the AI Film Studio foundation migration, then refresh this page."
        : "Could not load the AI Film Studio. Refresh the page and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!projects.some((project) => project.episodes.some((episode) => episode.productionJobs.some((job) => job.status === "QUEUED" || job.status === "PROCESSING")))) return;
    const timer = setTimeout(() => void refresh(), 5000);
    return () => clearTimeout(timer);
  }, [projects, refresh]);
  useEffect(() => {
    if (!pendingPortraitCharacterId || !selectedProject) return;
    const character = selectedProject.characters.find((entry) => entry.id === pendingPortraitCharacterId);
    const refs = Array.isArray(character?.referenceAssetIds) ? character.referenceAssetIds.filter((value): value is string => typeof value === "string") : [];
    if (refs.some((value) => value.startsWith("aiimage:") && referencePhotos.some((photo) => photo.id === value))) {
      setPendingPortraitCharacterId(null);
      setNotice(`Generated portrait attached to ${character?.name ?? "the character"}.`);
      return;
    }
    const timer = setTimeout(() => void refresh(), 5000);
    return () => clearTimeout(timer);
  }, [pendingPortraitCharacterId, selectedProject, referencePhotos, refresh]);
  useEffect(() => {
    if (!selectedProject) return;
    setCatalogSlug(selectedProject.publicSlug ?? "");
    setCatalogSynopsis(selectedProject.publicSynopsis ?? selectedProject.premise ?? "");
    setCatalogStatus(selectedProject.publicStatus);
  }, [selectedProject?.id]);

  const run = async (key: string, operation: () => Promise<{ success: boolean; error?: string }>, successNotice: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await operation();
      if (!result.success) {
        setError(result.error ?? "The requested film studio step failed.");
        return result;
      }
      setNotice(successNotice);
      await refresh();
      return result;
    } catch (operationError) {
      const failure = { success: false, error: operationError instanceof Error ? operationError.message : "The film studio step failed." };
      setError(failure.error);
      return failure;
    } finally {
      setBusy(null);
    }
  };

  const uploadSoundtrack = async (projectId: string, file: File) => {
    setUploadingSoundtrack(true); setError(null);
    try {
      const response = await fetch(`/api/admin/ai-film/projects/${projectId}/soundtracks?filename=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": file.type }, body: file });
      const result = await response.json() as { error?: string; soundtrack?: { id: string } };
      if (!response.ok || !result.soundtrack) throw new Error(result.error ?? "Soundtrack upload failed.");
      setNotice("Soundtrack uploaded to this film project.");
      await refresh();
      return result.soundtrack.id;
    } catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : "Soundtrack upload failed."); }
    finally { setUploadingSoundtrack(false); }
    return null;
  };

  const saveCatalog = async () => {
    if (!selectedProject) return;
    await run(`catalog:${selectedProject.id}`, () => publishAiFilmCatalogAction({ projectId: selectedProject.id, slug: catalogSlug, synopsis: catalogSynopsis, status: catalogStatus }), "Customer movie catalog settings saved.");
  };

  const runContinuityCheck = async () => {
    if (!selectedProject) return;
    setBusy(`continuity:${selectedProject.id}`); setError(null); setContinuityReport(null);
    try {
      const result = await getAiFilmContinuityReportAction(selectedProject.id);
      setContinuityReport(result);
      if (!result.success) setError(result.error);
      else setNotice(result.warnings.length ? `Continuity check found ${result.warnings.length} item${result.warnings.length === 1 ? "" : "s"} to review.` : "Continuity check passed with no warnings.");
    } catch (checkError) { setError(checkError instanceof Error ? checkError.message : "Could not run the continuity check."); }
    finally { setBusy(null); }
  };

  const createProject = async () => {
    if (form.title.trim().length < 2) {
      setError("Add a working title with at least 2 characters.");
      return;
    }
    if (form.premise.trim().length < 30) {
      setError(`Add a premise with at least 30 characters (${form.premise.trim().length}/30 so far).`);
      return;
    }
    if (form.creativeBrief.trim().length < 20) {
      setError(`Add a creative brief with at least 20 characters (${form.creativeBrief.trim().length}/20 so far).`);
      return;
    }
    setBusy("create"); setError(null); setNotice(null);
    try {
      const result = await createAiFilmProjectAction(form);
      if (!result.success) { setError(result.error); return; }
      setSelectedProjectId(result.projectId);
      setNotice("Film project created. Review the brief, then develop the story bible.");
      setForm(initialForm);
      await refresh();
      setSelectedProjectId(result.projectId);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the film project.");
    } finally { setBusy(null); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 text-zinc-100 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-300"><Clapperboard className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-[0.2em]">AI Film Studio</span></div>
          <h1 className="mt-2 text-3xl font-semibold text-white">Build the film one approved scene at a time</h1>
          <p className="mt-2 max-w-3xl text-sm text-zinc-400">Develop the story bible and continuity first. Then break the feature into 5–15 minute episodes, approve scene plans, and create shot coverage in small reviewable steps. AI video generation is charged by the provider.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-900 bg-emerald-950/30 p-3 text-sm text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

      <div className="grid gap-6 xl:grid-cols-[350px_minmax(0,1fr)]">
        <aside className="space-y-5">
          <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <h2 className="font-medium text-white">Start a film project</h2>
            <label className="block text-xs text-zinc-400">Working title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" minLength={2} maxLength={160} aria-invalid={form.title.trim().length > 0 && form.title.trim().length < 2} /></label>
            <label className="block text-xs text-zinc-400">Premise<textarea value={form.premise} onChange={(event) => setForm({ ...form, premise: event.target.value })} className="mt-1 min-h-24 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" minLength={30} maxLength={4000} aria-invalid={form.premise.trim().length > 0 && form.premise.trim().length < 30} placeholder="Who is the story about, what do they want, and what stands in their way?" /><span className="mt-1 block text-[11px] text-zinc-500">At least 30 characters · {form.premise.trim().length}/30</span></label>
            <label className="block text-xs text-zinc-400">Genre / tone<input value={form.genre} onChange={(event) => setForm({ ...form, genre: event.target.value })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" maxLength={100} /></label>
            <label className="block text-xs text-zinc-400">Creative brief<textarea value={form.creativeBrief} onChange={(event) => setForm({ ...form, creativeBrief: event.target.value })} className="mt-1 min-h-20 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" minLength={20} maxLength={4000} aria-invalid={form.creativeBrief.trim().length > 0 && form.creativeBrief.trim().length < 20} placeholder="Visual style, audience, rating, language, themes, production constraints…" /><span className="mt-1 block text-[11px] text-zinc-500">At least 20 characters · {form.creativeBrief.trim().length}/20</span></label>
            <label className="block text-xs text-zinc-400">Source script or treatment <span className="text-zinc-600">(optional)</span><textarea value={form.sourceScript} onChange={(event) => setForm({ ...form, sourceScript: event.target.value })} className="mt-1 min-h-28 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" maxLength={20000} placeholder="Paste an approved treatment, screenplay excerpt or scene outline. The AI will use it as source material, not as an automatic final script." /><span className="mt-1 block text-[11px] text-zinc-500">Optional source material · {form.sourceScript.length}/20,000</span></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-zinc-400">Film minutes<input type="number" min={30} max={180} step={5} value={form.targetRuntimeMinutes} onChange={(event) => setForm({ ...form, targetRuntimeMinutes: Number(event.target.value) })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" /></label>
              <label className="text-xs text-zinc-400">Minutes per episode<select value={form.episodeTargetMinutes} onChange={(event) => setForm({ ...form, episodeTargetMinutes: Number(event.target.value) })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white">{[5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}</select></label>
            </div>
            <p className="text-[11px] text-zinc-500">A {form.targetRuntimeMinutes}-minute film at {form.episodeTargetMinutes} minutes per episode plans about {Math.ceil(form.targetRuntimeMinutes / form.episodeTargetMinutes)} episodes.</p>
            <button type="button" onClick={() => void createProject()} disabled={busy !== null} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 py-2.5 text-sm font-semibold text-black disabled:opacity-40"><Plus className="h-4 w-4" />{busy === "create" ? "Creating…" : "Create film project"}</button>
          </section>

          <section className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="flex items-center justify-between"><h2 className="font-medium text-white">Your film projects</h2><span className="text-xs text-zinc-500">{projects.length}</span></div>
            {projects.length === 0 && <p className="text-sm text-zinc-500">No AI film projects yet.</p>}
            {projects.map((project) => <button key={project.id} type="button" onClick={() => setSelectedProjectId(project.id)} className={`w-full rounded-lg border p-3 text-left ${selectedProject?.id === project.id ? "border-amber-500/70 bg-amber-950/20" : "border-zinc-800 hover:bg-zinc-900"}`}>
              <span className="block truncate text-sm font-medium text-zinc-100">{project.title}</span>
              <span className="mt-1 block text-[11px] text-zinc-500">{project.targetRuntimeMinutes} min · {project.episodes.length} episodes · {project.status.toLowerCase().replaceAll("_", " ")}</span>
            </button>)}
          </section>
        </aside>

        <main className="min-w-0 space-y-5">
          {!selectedProject ? <div className="rounded-xl border border-dashed border-zinc-800 p-12 text-center text-sm text-zinc-500">Create a project to start developing the film.</div> : <>
            <section className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-[11px] uppercase tracking-[0.18em] text-amber-300">{selectedProject.genre ?? "Film"} · {selectedProject.targetRuntimeMinutes} min</p><h2 className="mt-1 text-2xl font-semibold text-white">{selectedProject.title}</h2><p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-400">{selectedProject.premise}</p></div>
                {!selectedProject.storyBible ? <button type="button" disabled={busy !== null} onClick={() => void run(`story:${selectedProject.id}`, () => developAiFilmStoryAction(selectedProject.id), "Story bible and episode arc are ready for your review.")} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"><Sparkles className="h-4 w-4" />{busy === `story:${selectedProject.id}` ? "Developing story…" : "Develop story bible"}</button> : null}
              </div>
              {selectedProject.storyBible ? <StoryBible data={selectedProject.storyBible} approved={Boolean(selectedProject.approvedStoryAt)} /> : <p className="rounded-lg border border-zinc-800 p-4 text-sm text-zinc-400">Next, Gemini proposes the story bible and complete episode arc. You review and approve them before any scene planning starts.</p>}
              <section className="space-y-3 rounded-lg border border-sky-900/60 bg-sky-950/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-medium text-sky-100">Continuity review</h3><p className="mt-1 text-xs text-zinc-400">Check character references, continuity handoffs, and shot character links before spending credits on more generation.</p></div><button type="button" disabled={busy !== null} onClick={() => void runContinuityCheck()} className="rounded border border-sky-700 px-3 py-2 text-xs text-sky-200 disabled:opacity-40">{busy === `continuity:${selectedProject.id}` ? "Checking…" : "Run continuity check"}</button></div>
                {continuityReport?.success && <div className="space-y-2"><div className="flex flex-wrap gap-2 text-[10px]"><span className="rounded-full border border-red-900 bg-red-950/40 px-2 py-1 text-red-200">{continuityReport.summary.high} high</span><span className="rounded-full border border-amber-900 bg-amber-950/40 px-2 py-1 text-amber-200">{continuityReport.summary.medium} medium</span><span className="rounded-full border border-zinc-700 px-2 py-1 text-zinc-300">{continuityReport.summary.low} low</span></div>{continuityReport.warnings.length === 0 ? <p className="text-xs text-emerald-300">No continuity warnings found in the current story and shot plan.</p> : <div className="max-h-64 space-y-2 overflow-y-auto">{continuityReport.warnings.map((warning, index) => <div key={`${warning.location}-${index}`} className="rounded border border-zinc-800 bg-black/20 p-2 text-xs"><p className="text-zinc-300"><span className={warning.severity === "HIGH" ? "text-red-300" : "text-amber-300"}>{warning.severity}</span> · {warning.location}</p><p className="mt-1 text-zinc-500">{warning.message}</p></div>)}</div>}</div>}
              </section>
              <AdvancedFilmTools projectId={selectedProject.id} episodeId={selectedProject.episodes[0]?.id} sourceScript={selectedProject.sourceScript ?? null} finalQc={selectedProject.finalQc} onRefresh={() => void refresh()} />
              {selectedProject.characters.length > 0 && <div className="space-y-2 rounded-lg border border-zinc-800 bg-black/20 p-4"><div><h3 className="text-sm font-medium text-white">Character reference photos</h3><p className="mt-1 text-xs text-zinc-500">Bind a photo to each recurring character. Their photos are attached to that character’s generated shots for visual continuity. Upload references through Galleries first; JPEG, PNG, and WebP are supported.</p></div>{selectedProject.characters.map((character) => {
                const boundId = Array.isArray(character.referenceAssetIds) ? character.referenceAssetIds.find((value): value is string => typeof value === "string") ?? "" : "";
                return <div key={character.id} className="grid gap-2 text-xs text-zinc-300 sm:grid-cols-[minmax(150px,1fr)_minmax(220px,2fr)_auto] sm:items-center"><span>{character.name}<span className="ml-2 text-zinc-600">{character.role}</span></span><select value={boundId} onChange={(event) => void run(`reference:${character.id}`, () => setAiFilmCharacterReferenceAction({ projectId: selectedProject.id, characterId: character.id, assetId: event.target.value || null }), `${character.name} reference updated.`)} disabled={busy !== null} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100"><option value="">No reference photo</option>{referencePhotos.map((photo) => <option key={photo.id} value={photo.id}>{photo.filename}</option>)}</select><button type="button" disabled={busy !== null} onClick={() => { void (async () => { const result = await run(`portrait:${character.id}`, () => queueAiFilmCharacterPortraitAction({ projectId: selectedProject.id, characterId: character.id }), `A portrait for ${character.name} is queued and will attach to the character.`); if (result.success) setPendingPortraitCharacterId(character.id); })(); }} className="rounded border border-amber-800 px-2 py-2 text-amber-200 disabled:opacity-40">Generate portrait</button></div>;
              })}{referencePhotos.length === 0 && <p className="text-[11px] text-amber-200/80">No eligible reference photos found in your uploads.</p>}</div>}
              {selectedProject.storyBible && !selectedProject.approvedStoryAt && <button type="button" disabled={busy !== null} onClick={() => void run(`approve:${selectedProject.id}`, () => approveAiFilmStoryAction(selectedProject.id), "Story approved. Episode scene breakdowns can now be generated one at a time.")} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm text-emerald-200 disabled:opacity-40">Approve story bible and episode arc</button>}
            </section>

            {selectedProject.episodes.some((episode) => episode.scenes.some((scene) => scene.shots.length > 0)) && <section className="space-y-3 rounded-xl border border-amber-900/60 bg-amber-950/10 p-5">
              <div><h2 className="text-lg font-semibold text-amber-100">Director notes</h2><p className="mt-1 text-xs text-zinc-400">Capture performance, camera, continuity, or revision direction next to the exact shot. Notes stay internal and do not appear in customer delivery.</p></div>
              <div className="grid gap-3 md:grid-cols-2">{selectedProject.episodes.flatMap((episode) => episode.scenes.flatMap((scene) => scene.shots.map((shot) => <label key={shot.id} className="space-y-1 rounded-lg border border-zinc-800 bg-black/20 p-3 text-[11px] text-zinc-400"><span className="block text-zinc-300">E{episode.episodeNumber} · S{scene.sceneNumber} · Shot {shot.shotNumber} <span className="text-zinc-600">· {shot.status.toLowerCase()}</span></span><textarea defaultValue={shot.directorNote ?? ""} maxLength={2000} rows={3} placeholder="What must the next take preserve or change?" onBlur={(event) => { const note = event.currentTarget.value; if (note !== (shot.directorNote ?? "")) void run(`note:${shot.id}`, () => saveAiFilmShotDirectorNoteAction({ shotId: shot.id, note }), `Director note saved for shot ${shot.shotNumber}.`); }} className="w-full resize-y rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white placeholder:text-zinc-600" /></label>)))}</div>
            </section>}

            {filmReadiness && <section className="space-y-3 rounded-xl border border-emerald-900/60 bg-emerald-950/10 p-5"><div><h2 className="text-lg font-semibold text-emerald-100">Film delivery readiness</h2><p className="mt-1 text-xs text-zinc-400">A compact production gate showing what still blocks feature or episode delivery.</p></div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{([["Story approved", filmReadiness.storyApproved], ["Scenes planned", filmReadiness.scenesPlanned], ["Shots approved", filmReadiness.shotsApproved], ["Episodes approved", filmReadiness.episodesApproved], ["Delivery masters ready", filmReadiness.deliveryReady]] as const).map(([label, complete]) => <div key={label} className={`rounded-lg border p-3 text-xs ${complete ? "border-emerald-800 bg-emerald-950/30 text-emerald-200" : "border-zinc-800 bg-black/20 text-zinc-500"}`}><span className="mr-1">{complete ? "✓" : "○"}</span>{label}</div>)}</div></section>}

            <section className="space-y-3 rounded-xl border border-violet-900/70 bg-violet-950/10 p-5">
              <div><h2 className="text-lg font-semibold text-white">Customer movie catalog</h2><p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">This is the public MovieBox-style page for the finished film. Customers can browse the title, see released or upcoming episodes, and download approved releases. They never receive access to this studio.</p></div>
              <div className="grid gap-3 md:grid-cols-[1fr_180px]">
                <label className="text-xs text-zinc-400">Movie URL slug<input value={catalogSlug} onChange={(event) => setCatalogSlug(event.target.value)} placeholder="the-last-horizon" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" /></label>
                <label className="text-xs text-zinc-400">Catalog status<select value={catalogStatus} onChange={(event) => setCatalogStatus(event.target.value as typeof catalogStatus)} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"><option value="PRIVATE">Private</option><option value="UPCOMING">Upcoming</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></label>
              </div>
              <label className="block text-xs text-zinc-400">Customer synopsis<textarea value={catalogSynopsis} onChange={(event) => setCatalogSynopsis(event.target.value)} minLength={20} maxLength={2000} className="mt-1 min-h-24 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" /></label>
              <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => void saveCatalog()} disabled={busy !== null} className="rounded-lg bg-violet-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy === `catalog:${selectedProject.id}` ? "Saving..." : "Save catalog settings"}</button><span className="text-[11px] text-zinc-500">Publishing requires a finished feature master or at least one approved delivery episode.</span></div>
            </section>

            {selectedProject.storyBible && <section className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold text-white">Episode production</h2><p className="text-xs text-zinc-500">Each episode is planned separately; each scene gets its own shot list for review.</p></div><span className="text-xs text-zinc-500">{selectedProject.episodes.length} planned</span></div>
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 text-xs text-zinc-400">
                <label className="flex items-center gap-2">Generated shot quality<select value={generationResolution} onChange={(event) => setGenerationResolution(event.target.value as typeof generationResolution)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100"><option value="720p">720p draft</option><option value="1080p">1080p</option><option value="4k">4K</option></select></label>
                <label className="flex items-center gap-2">Master quality<select value={assemblyResolution} onChange={(event) => setAssemblyResolution(event.target.value as typeof assemblyResolution)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100"><option value="720p">720p</option><option value="1080p">1080p</option><option value="4k">4K</option></select></label>
                <span className="ml-auto max-w-xl text-[11px] text-amber-200/80">Each generated shot is a paid Gemini request. Build a 720p draft first; higher-resolution assembly enlarges clips and does not recreate missing source detail.</span>
              </div>
              {selectedProject.episodes.some((episode) => episode.scenes.length > 0) && <section className="rounded-xl border border-sky-900/60 bg-sky-950/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-sky-200"><LayoutGrid className="h-4 w-4" /><h2 className="text-sm font-semibold">Storyboard &amp; animatic overview</h2></div><p className="mt-1 text-xs text-zinc-400">Review the story rhythm, scene dependencies and available takes before spending credits on more shots.</p></div><span className="text-[11px] text-zinc-500">{selectedProject.episodes.reduce((total, episode) => total + episode.scenes.length, 0)} scenes · {selectedProject.episodes.reduce((total, episode) => total + episode.scenes.reduce((sceneTotal, scene) => sceneTotal + scene.shots.length, 0), 0)} shots</span></div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{selectedProject.episodes.flatMap((episode) => episode.scenes.map((scene) => { const firstTake = scene.shots.find((shot) => shot.status === "APPROVED" || shot.status === "REVIEW"); const approved = scene.shots.filter((shot) => shot.status === "APPROVED").length; return <a key={scene.id} href={`#scene-${scene.id}`} className="group overflow-hidden rounded-lg border border-zinc-800 bg-black/30 hover:border-sky-700/70"><div className="relative aspect-video overflow-hidden bg-gradient-to-br from-sky-950 via-zinc-900 to-violet-950">{firstTake ? <video muted preload="metadata" className="h-full w-full object-cover opacity-75" src={`/api/admin/ai-film/shots/${firstTake.id}/media`} /> : <div className="flex h-full items-center justify-center text-xs text-zinc-600">No take yet</div>}<span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-1 text-[10px] text-white">E{episode.episodeNumber} · S{scene.sceneNumber}</span><span className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 text-[10px] text-zinc-300">{approved}/{scene.shots.length} approved</span></div><div className="p-3"><p className="truncate text-xs font-medium text-zinc-100">{scene.heading}</p><p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-500">{scene.summary}</p></div></a>; }))}</div>
              </section>}
              {!selectedProject.approvedStoryAt && <p className="rounded-lg border border-amber-900/60 bg-amber-950/20 p-3 text-sm text-amber-200">Approve the story bible before creating episode screenplays or shot plans.</p>}
              {selectedProject.episodes.map((episode) => <article key={episode.id} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] uppercase tracking-wide text-amber-300">Episode {episode.episodeNumber} · {Math.round(episode.targetRuntimeSeconds / 60)} min · {episode.status.toLowerCase()}</p><h3 className="mt-1 text-lg font-medium text-white">{episode.title}</h3><p className="mt-1 max-w-4xl text-sm text-zinc-400">{episode.synopsis}</p></div>
                  {selectedProject.approvedStoryAt && <button type="button" disabled={busy !== null} onClick={() => void run(`episode:${episode.id}`, () => developAiFilmEpisodeAction({ projectId: selectedProject.id, episodeId: episode.id }), `Episode ${episode.episodeNumber} is now broken into scenes.`)} className="shrink-0 rounded-lg border border-violet-700 px-3 py-2 text-xs text-violet-200 disabled:opacity-40">{busy === `episode:${episode.id}` ? "Breaking down…" : episode.scenes.length ? "Regenerate scene plan" : "Develop scene plan"}</button>}
                </div>
                {episode.outputKey && <div className="space-y-2 rounded-lg border border-emerald-900/60 bg-emerald-950/15 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-medium text-emerald-200">Episode picture and current audio · {episode.status.toLowerCase().replaceAll("_", " ")}</p>{episode.deliveryOutputKey && <a href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/video.mp4`} className="rounded border border-emerald-700 px-2 py-1 text-[10px] text-emerald-200">Download delivery MP4</a>}</div><video controls preload="metadata" className="max-h-72 w-full rounded-lg bg-black" src={episode.deliveryOutputKey ? `/api/admin/ai-film/episodes/${episode.id}/deliverables/video.mp4` : `/api/admin/ai-film/episodes/${episode.id}/media`} />{episode.deliveryReadyAt && <div className="flex flex-wrap gap-2 text-[11px]"><a className="rounded border border-zinc-700 px-2 py-1 text-zinc-300" href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/subtitles.srt`}>SRT</a><a className="rounded border border-zinc-700 px-2 py-1 text-zinc-300" href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/subtitles.vtt`}>WebVTT</a><a className="rounded border border-zinc-700 px-2 py-1 text-zinc-300" href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/manifest.json`}>QC manifest</a></div>}</div>}
                {episode.scenes.length > 0 && episode.scenes.every((scene) => scene.shots.length > 0 && scene.shots.every((shot) => shot.status === "APPROVED")) && !episode.rawOutputKey && !episode.outputKey && <button type="button" disabled={busy !== null} onClick={() => void run(`assemble-episode:${episode.id}`, () => queueAiFilmEpisodeAssemblyAction({ episodeId: episode.id, resolution: assemblyResolution }), `Episode ${episode.episodeNumber} assembly queued on the video worker.`)} className="rounded-lg border border-amber-700 px-3 py-2 text-xs text-amber-200 disabled:opacity-40">{busy === `assemble-episode:${episode.id}` ? "Queueing assembly…" : "Assemble approved episode shots"}</button>}
                <EpisodePostProduction key={`${episode.id}:${JSON.stringify(episode.subtitleCues)}:${episode.subtitleLanguage ?? ""}`} episode={episode} projectId={selectedProject.id} soundtracks={selectedProject.soundtracks} deliveryGalleries={deliveryGalleries} busy={busy !== null} uploadingSoundtrack={uploadingSoundtrack} onUploadSoundtrack={(file) => uploadSoundtrack(selectedProject.id, file)} onFinishAudio={(settings) => void run(`audio:${episode.id}`, () => finishAiFilmEpisodeAudioAction({ episodeId: episode.id, ...settings }), `Episode ${episode.episodeNumber} audio finish queued.`)} onGenerateSubtitles={(language) => void run(`subtitles:${episode.id}`, () => generateAiFilmEpisodeSubtitlesAction({ episodeId: episode.id, language }), `Episode ${episode.episodeNumber} subtitle draft queued.`)} onSaveSubtitles={(language, cues) => run(`save-subtitles:${episode.id}`, () => saveAiFilmSubtitleDraftAction({ episodeId: episode.id, language, cues }), `Episode ${episode.episodeNumber} subtitle draft saved.`)} onApproveSubtitles={() => void run(`approve-subtitles:${episode.id}`, () => approveAiFilmSubtitlesAction(episode.id), `Episode ${episode.episodeNumber} subtitles approved.`)} onPrepareDelivery={() => void run(`delivery:${episode.id}`, () => queueAiFilmEpisodeDeliveryAction(episode.id), `Episode ${episode.episodeNumber} delivery QC and packaging queued.`)} onApproveEpisode={() => void run(`approve-episode:${episode.id}`, () => approveAiFilmEpisodeAction(episode.id), `Episode ${episode.episodeNumber} approved for feature assembly.`)} />
                {episode.scenes.map((scene) => <div id={`scene-${scene.id}`} key={scene.id} className="space-y-2 rounded-lg border border-zinc-800 bg-black/20 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-sm font-medium text-zinc-100">Scene {scene.sceneNumber} · {scene.heading}</h4><p className="mt-1 text-xs text-zinc-400">{scene.summary}</p><p className="mt-1 text-[11px] text-zinc-600">{scene.shots.length} shot plans · {scene.targetDurationSeconds}s · {scene.shots.filter((shot) => shot.status === "APPROVED").length} approved</p></div>
                    {selectedProject.approvedStoryAt && <button type="button" disabled={busy !== null} onClick={() => void run(`scene:${scene.id}`, () => developAiFilmSceneShotsAction({ projectId: selectedProject.id, episodeId: episode.id, sceneId: scene.id }), `Shot coverage for scene ${scene.sceneNumber} is ready for review.`)} className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 disabled:opacity-40">{busy === `scene:${scene.id}` ? "Planning coverage…" : scene.shots.length ? "Regenerate shot list" : "Plan shot list"}</button>}
                  </div>
                  {typeof scene.screenplay === "string" && <details className="rounded border border-zinc-800 px-3 py-2"><summary className="cursor-pointer text-[11px] text-zinc-400">Scene screenplay and continuity notes</summary><pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-300">{scene.screenplay}</pre><div className="mt-3 grid gap-2 text-[11px] text-zinc-500 sm:grid-cols-2"><p><span className="text-zinc-400">Continuity in: </span>{JSON.stringify(scene.continuityIn)}</p><p><span className="text-zinc-400">Continuity out: </span>{JSON.stringify(scene.continuityOut)}</p></div></details>}
                  {scene.shots.length > 0 && <ol className="space-y-2 border-l border-zinc-800 pl-3">{scene.shots.map((shot) => <li key={shot.id} className="space-y-2 text-xs text-zinc-400">
                    <div className="flex flex-wrap items-start justify-between gap-2"><p><span className="mr-2 text-zinc-600">{shot.shotNumber} · {shot.durationSeconds}s · {shot.status.toLowerCase()}</span>{shot.prompt}</p>
                      {(shot.status === "PLANNED" || shot.status === "FAILED") && <button type="button" disabled={busy !== null} onClick={() => void run(`render-shot:${shot.id}`, () => queueAiFilmShotGenerationAction({ shotId: shot.id, resolution: generationResolution }), `Shot ${shot.shotNumber} queued for ${generationResolution} generation.`)} className="shrink-0 rounded border border-violet-700 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">{busy === `render-shot:${shot.id}` ? "Queueing…" : `Generate ${generationResolution}`}</button>}
                    </div>
                    {(shot.status === "REVIEW" || shot.status === "APPROVED") && <div className="max-w-2xl space-y-1"><video controls preload="metadata" className="max-h-64 w-full rounded bg-black" src={`/api/admin/ai-film/shots/${shot.id}/media`} />{shot.status === "REVIEW" && <div className="flex gap-2"><button type="button" disabled={busy !== null} onClick={() => void run(`approve-shot:${shot.id}`, () => reviewAiFilmShotAction({ shotId: shot.id, decision: "APPROVE" }), `Shot ${shot.shotNumber} approved.`)} className="rounded border border-emerald-800 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Approve take</button><button type="button" disabled={busy !== null} onClick={() => void run(`reject-shot:${shot.id}`, () => reviewAiFilmShotAction({ shotId: shot.id, decision: "REJECT" }), `Shot ${shot.shotNumber} returned to the generation queue.`)} className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 disabled:opacity-40">Reject take</button></div>}</div>}
                    {shot.status === "QUEUED" || shot.status === "GENERATING" ? <p className="text-[10px] text-sky-300">The background worker is generating this shot. Refresh the studio to check for a take.</p> : null}
                  </li>)}</ol>}
                </div>)}
              </article>)}
              {selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.status === "APPROVED" && episode.outputKey) && !selectedProject.finalOutputKey && <section className="rounded-xl border border-amber-800/60 bg-amber-950/15 p-4"><p className="text-sm font-medium text-amber-100">All episodes are approved</p><p className="mt-1 text-xs text-zinc-400">Queue the feature master assembly after reviewing every episode.</p><button type="button" disabled={busy !== null} onClick={() => void run(`assemble-film:${selectedProject.id}`, () => queueAiFilmAssemblyAction({ projectId: selectedProject.id, resolution: assemblyResolution }), "Feature master assembly queued on the video worker.")} className="mt-3 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">{busy === `assemble-film:${selectedProject.id}` ? "Queueing feature…" : "Assemble feature master"}</button></section>}
              {selectedProject.finalOutputKey && <section className="space-y-2 rounded-xl border border-emerald-900/60 bg-emerald-950/15 p-4"><p className="text-sm font-medium text-emerald-200">Feature master render ready</p><video controls preload="metadata" className="max-h-[70vh] w-full rounded bg-black" src={`/api/admin/ai-film/projects/${selectedProject.id}/media`} /></section>}
            </section>}
          </>}
        </main>
      </div>
    </div>
  );
}

function StoryBible({ data, approved }: { data: unknown; approved: boolean }) {
  if (!data || typeof data !== "object") return null;
  const bible = data as { logline?: string; themes?: string[]; visualLanguage?: string; audioLanguage?: string; worldRules?: string[] };
  return <div className="space-y-3 rounded-lg border border-zinc-800 bg-black/20 p-4">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-zinc-500">Story logline</p><p className="mt-1 text-sm leading-relaxed text-zinc-200">{bible.logline}</p></div><span className={`rounded-full px-2 py-1 text-[10px] ${approved ? "bg-emerald-950 text-emerald-300" : "bg-amber-950 text-amber-200"}`}>{approved ? "Approved" : "Needs review"}</span></div>
    {bible.themes?.length ? <p className="text-xs text-zinc-400"><span className="text-zinc-500">Themes: </span>{bible.themes.join(" · ")}</p> : null}
    {bible.visualLanguage && <p className="text-xs leading-relaxed text-zinc-400"><span className="text-zinc-500">Visual language: </span>{bible.visualLanguage}</p>}
    {bible.audioLanguage && <p className="text-xs leading-relaxed text-zinc-400"><span className="text-zinc-500">Sound: </span>{bible.audioLanguage}</p>}
    {bible.worldRules?.length ? <ul className="list-inside list-disc space-y-1 text-xs text-zinc-500">{bible.worldRules.slice(0, 8).map((rule) => <li key={rule}>{rule}</li>)}</ul> : null}
  </div>;
}

function readSubtitleCues(value: unknown): SubtitleCue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const cue = item as Record<string, unknown>;
    if (typeof cue.startSeconds !== "number" || typeof cue.endSeconds !== "number" || typeof cue.text !== "string") return [];
    return [{ startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, text: cue.text, ...(typeof cue.speaker === "string" ? { speaker: cue.speaker } : {}) }];
  });
}

function EpisodePostProduction(props: {
  episode: Episode;
  projectId: string;
  soundtracks: Soundtrack[];
  deliveryGalleries: DeliveryGallery[];
  busy: boolean;
  uploadingSoundtrack: boolean;
  onUploadSoundtrack: (file: File) => Promise<string | null>;
  onFinishAudio: (settings: { targetLufs: -16 | -23 | -24; enhanceDialogue: boolean; soundtrackId?: string; musicVolume: number }) => void;
  onGenerateSubtitles: (language: string) => void;
  onSaveSubtitles: (language: string, cues: SubtitleCue[]) => Promise<{ success: boolean; error?: string }>;
  onApproveSubtitles: () => void;
  onPrepareDelivery: () => void;
  onApproveEpisode: () => void;
}) {
  const { episode } = props;
  const [deliveryGallery, setDeliveryGallery] = useState("");
  const [jobError, setJobError] = useState<string | null>(null);
  const [targetLufs, setTargetLufs] = useState<"-16" | "-23" | "-24">("-16");
  const [enhanceDialogue, setEnhanceDialogue] = useState(true);
  const [selectedSoundtrackId, setSelectedSoundtrackId] = useState("");
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [language, setLanguage] = useState(episode.subtitleLanguage ?? "en");
  const [cues, setCues] = useState<SubtitleCue[]>(() => readSubtitleCues(episode.subtitleCues));
  const [savingCues, setSavingCues] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [publicEpisodeStatus, setPublicEpisodeStatus] = useState(episode.publicStatus);
  const [publicReleaseAt, setPublicReleaseAt] = useState(episode.publicReleaseAt ? new Date(episode.publicReleaseAt).toISOString().slice(0, 16) : "");
  const report = episode.audioMixReport && typeof episode.audioMixReport === "object" ? episode.audioMixReport as { overall?: string; targetIntegratedLufs?: number; measuredIntegratedLufs?: number | null; measuredTruePeakDbfs?: number | null; checks?: Array<{ label: string; status: string; detail: string }> } : null;
  const manifest = episode.deliveryManifest && typeof episode.deliveryManifest === "object" ? episode.deliveryManifest as { qualityControl?: { overall?: string; runtimePass?: boolean; audioPresent?: boolean; audioMixPass?: boolean; subtitlesPass?: boolean } } : null;
  const taskRunning = (task: string) => episode.productionJobs.some((job) => job.task === task && (job.status === "QUEUED" || job.status === "PROCESSING"));
  const hasAssembly = Boolean(episode.rawOutputKey || episode.outputKey);
  const canFinishAudio = hasAssembly && !episode.audioFinishedAt && !taskRunning("FINISH_EPISODE_AUDIO");
  const canGenerateSubtitles = Boolean(episode.audioFinishedAt) && !episode.subtitleCues && !taskRunning("GENERATE_EPISODE_SUBTITLES");

  const controlJob = async (jobId: string, action: "CANCEL" | "RETRY") => {
    setJobError(null);
    const result = await controlAiFilmProductionJobAction({ jobId, action });
    if (!result.success) { setJobError(result.error ?? "Could not control the film job."); return; }
    window.location.reload();
  };

  const publishEpisode = async () => {
    if (!deliveryGallery) { setJobError("Choose a destination gallery first."); return; }
    const result = await publishApprovedAiFilmEpisodeAction({ episodeId: episode.id, galleryId: deliveryGallery });
    if (!result.success) { setJobError(result.error ?? "Could not add the episode to the gallery."); return; }
    window.location.reload();
  };

  const savePublicRelease = async () => {
    setJobError(null);
    const result = await setAiFilmEpisodePublicStatusAction({ episodeId: episode.id, status: publicEpisodeStatus, releaseAt: publicReleaseAt ? new Date(publicReleaseAt).toISOString() : null });
    if (!result.success) { setJobError(result.error ?? "Could not update the public episode release."); return; }
    window.location.reload();
  };

  const saveSubtitles = async () => {
    setSavingCues(true); setSaveError(null);
    const result = await props.onSaveSubtitles(language, cues);
    if (!result.success) setSaveError(result.error ?? "Subtitle draft could not be saved.");
    setSavingCues(false);
  };
  const addCue = () => {
    const previous = cues.at(-1);
    const startSeconds = previous ? previous.endSeconds + 0.1 : 0;
    setCues([...cues, { startSeconds, endSeconds: startSeconds + 2, text: "New caption" }]);
  };

  return <section className="space-y-4 rounded-xl border border-white/10 bg-gradient-to-br from-zinc-900/90 to-zinc-950 p-4 shadow-lg shadow-black/20">
    {jobError && <p role="alert" className="text-[11px] text-red-300">{jobError}</p>}
    <div className="space-y-2 rounded-lg border border-sky-900/70 bg-sky-950/10 p-3"><div><p className="text-xs font-medium text-sky-200">Customer release schedule</p><p className="mt-1 text-[10px] text-zinc-500">Make this approved delivery visible on the movie page now or announce it as upcoming.</p></div><div className="flex flex-wrap items-end gap-2"><label className="text-[10px] text-zinc-400">Public status<select value={publicEpisodeStatus} onChange={(event) => setPublicEpisodeStatus(event.target.value as typeof publicEpisodeStatus)} className="mt-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"><option value="PRIVATE">Private</option><option value="UPCOMING">Upcoming</option><option value="PUBLISHED">Published</option></select></label><label className="text-[10px] text-zinc-400">Release time<input type="datetime-local" value={publicReleaseAt} onChange={(event) => setPublicReleaseAt(event.target.value)} className="mt-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" /></label><button type="button" disabled={props.busy} onClick={() => void savePublicRelease()} className="rounded bg-sky-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Save public release</button></div></div>
    {episode.productionJobs.some((job) => ["QUEUED", "PROCESSING", "FAILED", "CANCELLED"].includes(job.status)) && <div className="flex flex-wrap gap-2 rounded-lg border border-zinc-800 bg-black/20 p-2">{episode.productionJobs.filter((job) => ["QUEUED", "PROCESSING", "FAILED", "CANCELLED"].includes(job.status)).slice(0, 4).map((job) => <span key={job.id} className="inline-flex items-center gap-2 rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-400"><span>{job.task.toLowerCase().replaceAll("_", " ")} · {job.status.toLowerCase()}</span>{["QUEUED", "PROCESSING"].includes(job.status) && <button type="button" disabled={props.busy} onClick={() => void controlJob(job.id, "CANCEL")} className="text-red-300">Cancel</button>}{["FAILED", "CANCELLED"].includes(job.status) && <button type="button" disabled={props.busy} onClick={() => void controlJob(job.id, "RETRY")} className="text-sky-300">Retry</button>}</span>)}</div>}
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">Episode post-production</p><h4 className="mt-1 text-sm font-semibold text-white">Sound · subtitles · delivery</h4></div><div className="flex flex-wrap gap-1.5 text-[10px]">{[["Audio", Boolean(episode.audioFinishedAt)], ["Subtitles", Boolean(episode.subtitlesReviewedAt)], ["Delivery", Boolean(episode.deliveryReadyAt)]].map(([label, done]) => <span key={String(label)} className={`rounded-full border px-2 py-1 ${done ? "border-emerald-800 bg-emerald-950/50 text-emerald-300" : "border-zinc-700 bg-zinc-900 text-zinc-500"}`}>{done ? "✓ " : "○ "}{label}</span>)}</div></div>

    {canFinishAudio && <div className="grid gap-3 rounded-lg border border-zinc-800 bg-black/20 p-3 lg:grid-cols-[1fr_1fr_auto]"><div className="space-y-2"><label className="block text-[11px] text-zinc-400">Mix target<select value={targetLufs} onChange={(event) => setTargetLufs(event.target.value as typeof targetLufs)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"><option value="-16">Streaming · −16 LUFS</option><option value="-23">EBU delivery · −23 LUFS</option><option value="-24">Broadcast · −24 LUFS</option></select></label><label className="flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" checked={enhanceDialogue} onChange={(event) => setEnhanceDialogue(event.target.checked)} className="accent-amber-400" />Dialogue cleanup and compression</label></div><div className="space-y-2"><label className="block text-[11px] text-zinc-400">Music bed<select value={selectedSoundtrackId} onChange={(event) => setSelectedSoundtrackId(event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"><option value="">Keep generated episode audio</option>{props.soundtracks.map((soundtrack) => <option key={soundtrack.id} value={soundtrack.id}>{soundtrack.name}</option>)}</select></label>{selectedSoundtrackId && <label className="block text-[10px] text-zinc-500">Music level · {Math.round(musicVolume * 100)}%<input type="range" min={0.05} max={0.4} step={0.01} value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} className="mt-1 w-full accent-amber-400" /></label>}<label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-[10px] text-zinc-300 hover:border-amber-600"><input type="file" accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/aac,audio/ogg" className="hidden" disabled={props.uploadingSoundtrack} onChange={(event) => { const file = event.target.files?.[0]; if (file) void props.onUploadSoundtrack(file).then((id) => { if (id) setSelectedSoundtrackId(id); }); event.target.value = ""; }} />{props.uploadingSoundtrack ? "Uploading soundtrack…" : "Upload soundtrack · max 100 MB"}</label></div><button type="button" disabled={props.busy || taskRunning("FINISH_EPISODE_AUDIO")} onClick={() => props.onFinishAudio({ targetLufs: Number(targetLufs) as -16 | -23 | -24, enhanceDialogue, ...(selectedSoundtrackId ? { soundtrackId: selectedSoundtrackId } : {}), musicVolume })} className="self-end rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-black shadow-md shadow-amber-950/40 disabled:opacity-40">{taskRunning("FINISH_EPISODE_AUDIO") ? "Mixing episode…" : "Finish episode audio"}</button></div>}

    {report && <div className={`rounded-lg border p-3 ${report.overall === "PASS" ? "border-emerald-900 bg-emerald-950/20" : "border-amber-900 bg-amber-950/20"}`}><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-medium text-white">Audio QC · {report.overall === "PASS" ? "Passed" : "Review required"}</p>{typeof report.measuredIntegratedLufs === "number" && <span className="text-[10px] text-zinc-300">{report.measuredIntegratedLufs.toFixed(1)} LUFS · {typeof report.measuredTruePeakDbfs === "number" ? `${report.measuredTruePeakDbfs.toFixed(1)} dBTP` : "peak unavailable"}</span>}</div><ul className="mt-2 grid gap-1 text-[10px] text-zinc-400 sm:grid-cols-3">{report.checks?.map((check) => <li key={check.label}><span className={check.status === "PASS" ? "text-emerald-300" : "text-amber-300"}>{check.status}</span> · {check.label}: {check.detail}</li>)}</ul></div>}

    {episode.audioFinishedAt && <div className="space-y-3 rounded-lg border border-zinc-800 bg-black/20 p-3"><div className="flex flex-wrap items-end justify-between gap-2"><div><h5 className="text-xs font-medium text-white">Subtitle draft</h5><p className="mt-1 text-[10px] text-zinc-500">Uses Whisper word timing when enabled; otherwise creates an editable draft from the approved shot dialogue.</p></div><label className="text-[10px] text-zinc-500">Language<input value={language} onChange={(event) => setLanguage(event.target.value)} maxLength={32} className="ml-2 w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" /></label></div>
      {canGenerateSubtitles && <button type="button" disabled={props.busy} onClick={() => props.onGenerateSubtitles(language)} className="rounded-lg border border-violet-700 px-3 py-2 text-xs text-violet-200 disabled:opacity-40">{taskRunning("GENERATE_EPISODE_SUBTITLES") ? "Creating timed captions…" : "Create subtitle draft"}</button>}
      {episode.audioFinishedAt && cues.length === 0 && !taskRunning("GENERATE_EPISODE_SUBTITLES") && <button type="button" onClick={addCue} className="rounded border border-zinc-700 px-3 py-2 text-[10px] text-zinc-300">No spoken lines detected? Start manual subtitles</button>}
      {taskRunning("GENERATE_EPISODE_SUBTITLES") && <p className="text-[11px] text-sky-300">Caption recognition or script timing is running on the production worker.</p>}
      {cues.length > 0 && <><div className="max-h-72 space-y-2 overflow-y-auto">{cues.map((cue, index) => <div key={index} className="grid gap-2 rounded-lg border border-zinc-800 bg-zinc-900/70 p-2 sm:grid-cols-[72px_72px_minmax(0,1fr)_auto]"><input type="number" min={0} step={0.1} aria-label={`Caption ${index + 1} start`} value={cue.startSeconds} onChange={(event) => setCues(cues.map((item, itemIndex) => itemIndex === index ? { ...item, startSeconds: Number(event.target.value) } : item))} className="rounded border border-zinc-700 bg-black/50 px-2 py-1.5 text-[11px] text-white"/><input type="number" min={0.1} step={0.1} aria-label={`Caption ${index + 1} end`} value={cue.endSeconds} onChange={(event) => setCues(cues.map((item, itemIndex) => itemIndex === index ? { ...item, endSeconds: Number(event.target.value) } : item))} className="rounded border border-zinc-700 bg-black/50 px-2 py-1.5 text-[11px] text-white"/><input aria-label={`Caption ${index + 1} text`} maxLength={160} value={cue.text} onChange={(event) => setCues(cues.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item))} className="min-w-0 rounded border border-zinc-700 bg-black/50 px-2 py-1.5 text-xs text-white"/><button type="button" onClick={() => setCues(cues.filter((_, itemIndex) => itemIndex !== index))} className="rounded px-2 text-xs text-zinc-500 hover:bg-zinc-800 hover:text-red-300">Remove</button></div>)}</div><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={addCue} className="rounded border border-zinc-700 px-2.5 py-1.5 text-[10px] text-zinc-300">Add caption</button><button type="button" disabled={props.busy || savingCues} onClick={() => void saveSubtitles()} className="rounded border border-violet-700 px-3 py-1.5 text-[10px] text-violet-200 disabled:opacity-40">{savingCues ? "Saving…" : "Save subtitle edits"}</button>{episode.subtitleCues && !episode.subtitlesReviewedAt && <button type="button" disabled={props.busy || savingCues} onClick={props.onApproveSubtitles} className="rounded border border-emerald-800 px-3 py-1.5 text-[10px] text-emerald-200 disabled:opacity-40">Approve subtitle timing</button>}{episode.subtitlesReviewedAt && <span className="text-[10px] text-emerald-300">Subtitle timing approved</span>}</div>{saveError && <p role="alert" className="text-[11px] text-red-300">{saveError}</p>}</>}
      {episode.subtitlesReviewedAt && !episode.deliveryReadyAt && <button type="button" disabled={props.busy || taskRunning("PREPARE_EPISODE_DELIVERY") || report?.overall !== "PASS"} onClick={props.onPrepareDelivery} className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">{taskRunning("PREPARE_EPISODE_DELIVERY") ? "Running delivery QC…" : "Build episode delivery master"}</button>}
    </div>}

    {episode.deliveryReadyAt && <div className={`rounded-lg border p-3 ${manifest?.qualityControl?.overall === "PASS" ? "border-emerald-800 bg-emerald-950/20" : "border-red-900 bg-red-950/20"}`}><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold text-white">Delivery QC · {manifest?.qualityControl?.overall ?? "Not passed"}</p><p className="mt-1 text-[10px] text-zinc-400">MP4 with soft subtitles, separate SRT/WebVTT files, SHA-256 hashes, and a technical manifest.</p></div>{manifest?.qualityControl?.overall === "PASS" && <button type="button" disabled={props.busy} onClick={props.onApproveEpisode} className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">Approve episode for feature</button>}</div><ul className="mt-2 grid gap-1 text-[10px] text-zinc-400 sm:grid-cols-2">{Object.entries(manifest?.qualityControl ?? {}).filter(([key]) => key !== "overall").map(([key, passed]) => <li key={key}><span className={passed ? "text-emerald-300" : "text-red-300"}>{passed ? "PASS" : "FAIL"}</span> · {key.replaceAll("Pass", "").replaceAll(/([A-Z])/g, " $1").trim()}</li>)}</ul></div>}
    {episode.status === "APPROVED" && episode.deliveryMediaAssetId && <p className="rounded-lg border border-emerald-800 bg-emerald-950/20 p-3 text-[11px] text-emerald-300">Episode added to a customer gallery as a draft. Release it from Gallery Management when the full delivery is ready.</p>}
    {episode.status === "APPROVED" && !episode.deliveryMediaAssetId && <div className="flex flex-wrap items-end gap-2 rounded-lg border border-violet-900/70 bg-violet-950/15 p-3"><label className="flex-1 text-[10px] text-zinc-400">Add approved episode to gallery<select value={deliveryGallery} onChange={(event) => setDeliveryGallery(event.target.value)} disabled={props.busy} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"><option value="">Choose gallery</option>{props.deliveryGalleries.map((gallery) => <option key={gallery.id} value={gallery.id}>{gallery.title} — {gallery.booking.client.name}</option>)}</select></label><button type="button" disabled={props.busy || !deliveryGallery} onClick={() => void publishEpisode()} className="rounded bg-violet-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Add as draft</button></div>}
  </section>;
}
