"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, BookOpen, CheckCircle2, CirclePlay, Clapperboard, Film, Globe, House, Layers, LayoutGrid, Menu, Plus, RefreshCw, Settings, Sparkles, Users } from "lucide-react";
import {
  approveAiFilmStoryAction,
  createAiFilmProjectAction,
  deleteAiFilmProjectAction,
  extractAiFilmStoryDocumentAction,
  developAiFilmEpisodeAction,
  developAiFilmSceneShotsAction,
  developAiFilmStoryAction,
  listAiFilmProjectsAction,
  getAiFilmContinuityReportAction,
  listAiFilmReferencePhotosAction,
  queueAiFilmAssemblyAction,
  queueAiFilmEpisodeAssemblyAction,
  queueAiFilmShotGenerationAction,
  queueAiFilmProceduralSceneAction,
  setAiFilmVideoGenerationModeAction,
  queueAiFilmProceduralPilotAction,
  queueAiFilmProceduralRangeRerenderAction,
  queueAiFilmShotKeyframeAction,
  previewAiFilmShotQaAction,
  reviewAiFilmShotAction,
  saveAiFilmShotDirectorNoteAction,
  updateAiFilmEpisodeVariantAction,
  updateAiFilmStoryBibleAction,
  approveAiFilmEpisodeAction,
  finishAiFilmEpisodeAudioAction,
  generateAiFilmEpisodeSubtitlesAction,
  saveAiFilmSubtitleDraftAction,
  approveAiFilmSubtitlesAction,
  queueAiFilmEpisodeDeliveryAction,
  setAiFilmCharacterReferenceAction,
  queueAiFilmCharacterPortraitAction,
  queueMissingAiFilmCharacterReferencesAction,
  controlAiFilmProductionJobAction,
  cancelAiFilmEpisodeAction,
  listAiFilmDeliveryGalleriesAction,
  publishApprovedAiFilmEpisodeAction,
  publishAiFilmCatalogAction,
  setAiFilmEpisodePublicStatusAction,
  reviewAiFilmEpisodeAgentAction,
  requestAiFilmEpisodeReplanAction,
  createAiFilmEpisodeVideoEditHandoffAction,
  listAiFilmArtifactsAction,
  getAiFilmProductionMetricsAction,
  applyAiFilmEpisodeVersionAction,
  selectAiFilmShotTakeAction,
  setAiFilmPropReferenceAction,
  queueAiFilmPropReferenceAction,
  lockAiFilmReferenceAction,
  fixAiFilmEpisodeForPublishAction,
} from "./actions";
import { AI_FILM_CAMERA_GRAMMAR_PRESETS, AI_FILM_STYLE_PRESETS } from "@/lib/ai-film-presets";
import { validateAiFilmStoryBibleReferences } from "@/lib/ai-film-quality";
import { computeAiFilmEpisodePublishReadiness } from "@/lib/ai-film-readiness";
import { AdvancedFilmTools } from "./advanced-film-tools";
import { FilmBudgetControlsPanel } from "./budget-controls-panel";
import { FilmWorkerHealthPanel } from "./worker-health-panel";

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
  sourceMaterialMode: "IDEA" as "IDEA" | "EXISTING_MATERIAL",
  sourceStory: "",
  sourceScript: "",
  targetRuntimeMinutes: 120,
  episodeTargetMinutes: 10,
  stylePreset: "cinematic",
  cameraGrammarPreset: "stable-cinematic",
};

export default function AiFilmStudioClient() {
  const [projects, setProjects] = useState<Projects>([]);
  const [referencePhotos, setReferencePhotos] = useState<ReferencePhotos>([]);
  const [deliveryGalleries, setDeliveryGalleries] = useState<DeliveryGallery[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [generationResolution, setGenerationResolution] = useState<"720p" | "1080p" | "4k">("1080p");
  const [assemblyResolution, setAssemblyResolution] = useState<"720p" | "1080p" | "4k">("1080p");
  const [uploadingSoundtrack, setUploadingSoundtrack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [continuityReport, setContinuityReport] = useState<Awaited<ReturnType<typeof getAiFilmContinuityReportAction>>>(null as unknown as Awaited<ReturnType<typeof getAiFilmContinuityReportAction>>);
  const [pendingPortraitCharacterId, setPendingPortraitCharacterId] = useState<string | null>(null);
  const [catalogSlug, setCatalogSlug] = useState("");
  const [catalogSynopsis, setCatalogSynopsis] = useState("");
  const [catalogStatus, setCatalogStatus] = useState<"PRIVATE" | "UPCOMING" | "PUBLISHED" | "ARCHIVED">("PRIVATE");
  const selectedProject = showCreateForm ? null : (projects.find((project) => project.id === selectedProjectId) ?? projects[0] ?? null);
  const filmReadiness = selectedProject ? {
    storyApproved: Boolean(selectedProject.approvedStoryAt),
    scenesPlanned: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.scenes.length > 0),
    shotsApproved: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.scenes.length > 0 && episode.scenes.every((scene) => scene.shots.length > 0 && scene.shots.every((shot) => shot.status === "APPROVED"))),
    episodesApproved: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => episode.status === "APPROVED"),
    deliveryReady: selectedProject.episodes.length > 0 && selectedProject.episodes.every((episode) => Boolean(episode.deliveryReadyAt && episode.deliveryOutputKey)),
  } : { storyApproved: false, scenesPlanned: false, shotsApproved: false, episodesApproved: false, deliveryReady: false };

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
    const hasActiveWork = projects.some((project) => project.productionJobs.some((job) => job.status === "QUEUED" || job.status === "PROCESSING") || project.episodes.some((episode) => episode.productionJobs.some((job) => job.status === "QUEUED" || job.status === "PROCESSING")));
    if (!hasActiveWork) return;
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
    setBusy(`continuity:${selectedProject.id}`); setError(null); setContinuityReport(null as unknown as Awaited<ReturnType<typeof getAiFilmContinuityReportAction>>);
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
      return false;
    }
    if (form.sourceMaterialMode === "EXISTING_MATERIAL" && !form.sourceStory.trim() && !form.sourceScript.trim()) {
      setError("Upload or paste an existing story or screenplay, or switch to idea mode.");
      return false;
    }
    setBusy("create"); setError(null); setNotice(null);
    try {
      const result = await createAiFilmProjectAction(form);
      if (!result.success) { setError(result.error); return false; }
      setShowCreateForm(false);
      setSelectedProjectId(result.projectId);
      setNotice(form.sourceMaterialMode === "EXISTING_MATERIAL"
        ? "Film project created. The supplied story and screenplay will be preserved while the production plan is prepared."
        : "Film project created. Develop an original story plan from your title and optional direction.");
      setForm(initialForm);
      await refresh();
      setSelectedProjectId(result.projectId);
      return true;
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the film project.");
      return false;
    } finally { setBusy(null); }
  };

  const extractStoryDocuments = async (files: File[], kind: "story" | "script") => {
    if (files.length === 0) return;
    setBusy("extract-document"); setError(null); setNotice(null);
    try {
      const formData = new FormData();
      formData.set("kind", kind);
      files.forEach((file) => formData.append("files", file));
      const result = await extractAiFilmStoryDocumentAction(formData);
      if (!result.success) { setError(result.error); return; }
      const key = kind === "story" ? "sourceStory" : "sourceScript";
      const existing = form[key].trim();
      const combined = existing ? `${existing}\n\n${result.sourceText}` : result.sourceText;
      if (combined.length > 80000) {
        setError(`The combined ${kind} source exceeds 80,000 characters. Remove older material before adding these documents.`);
        return;
      }
      const isFirstImport = !form.sourceStory.trim() && !form.sourceScript.trim();
      setForm({
        ...form,
        title: form.title.trim() ? form.title : result.form.title,
        premise: form.premise.trim() ? form.premise : result.form.premise,
        genre: form.genre.trim() ? form.genre : result.form.genre,
        creativeBrief: form.creativeBrief.trim() ? form.creativeBrief : result.form.creativeBrief,
        targetRuntimeMinutes: isFirstImport ? result.form.targetRuntimeMinutes : form.targetRuntimeMinutes,
        episodeTargetMinutes: isFirstImport ? result.form.episodeTargetMinutes : form.episodeTargetMinutes,
        sourceMaterialMode: "EXISTING_MATERIAL",
        [key]: combined,
      });
      setNotice(result.notice ?? "Source documents extracted and preserved. Review the details before creating the movie.");
    } catch (extractError) {
      setError(extractError instanceof Error ? extractError.message : "Could not read the selected documents.");
    } finally {
      setBusy(null);
    }
  };

  const deleteProject = async (project: Project) => {
    if (!window.confirm(`Delete "${project.title}"? This removes its episodes, shots, jobs, and generated files. This cannot be undone.`)) return;
    await run(`delete-project:${project.id}`, () => deleteAiFilmProjectAction(project.id), `Deleted "${project.title}".`);
    setSelectedProjectId((current) => (current === project.id ? null : current));
    setShowCreateForm(false);
  };

  return <FilmStudioWorkspace projects={projects} selectedProject={selectedProject} referencePhotos={referencePhotos} form={form} setForm={setForm} loading={loading} busy={busy} error={error} notice={notice} onRefresh={() => void refresh()} onNewProject={() => { setShowCreateForm(true); setSelectedProjectId(null); setForm(initialForm); setError(null); setNotice(null); }} onCreate={() => createProject()} onSelectProject={(id) => { setShowCreateForm(false); setSelectedProjectId(id); }} onExtractStoryDocument={(files, kind) => void extractStoryDocuments(files, kind)} onDeleteProject={(project) => void deleteProject(project)} run={run} />;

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
                <div><p className="text-[11px] uppercase tracking-[0.18em] text-amber-300">{selectedProject!.genre ?? "Film"} · {selectedProject!.targetRuntimeMinutes} min</p><h2 className="mt-1 text-2xl font-semibold text-white">{selectedProject!.title}</h2><p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-400">{selectedProject!.premise}</p></div>
                {!selectedProject!.storyBible ? <button type="button" disabled={busy !== null} onClick={() => void run(`story:${selectedProject!.id}`, () => developAiFilmStoryAction(selectedProject!.id), "Story bible and episode arc are ready for your review.")} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"><Sparkles className="h-4 w-4" />{busy === `story:${selectedProject!.id}` ? "Developing story…" : "Develop story bible"}</button> : null}
              </div>
              {selectedProject!.storyBible ? <StoryBible data={selectedProject!.storyBible} approved={Boolean(selectedProject!.approvedStoryAt)} projectId={selectedProject!.id} busy={busy} run={run} /> : <p className="rounded-lg border border-zinc-800 p-4 text-sm text-zinc-400">Next, Gemini proposes the story bible and complete episode arc. You review and approve them before any scene planning starts.</p>}
              <section className="space-y-3 rounded-lg border border-sky-900/60 bg-sky-950/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-medium text-sky-100">Continuity review</h3><p className="mt-1 text-xs text-zinc-400">Check character references, continuity handoffs, and shot character links before spending credits on more generation.</p></div><button type="button" disabled={busy !== null} onClick={() => void runContinuityCheck()} className="rounded border border-sky-700 px-3 py-2 text-xs text-sky-200 disabled:opacity-40">{busy === `continuity:${selectedProject!.id}` ? "Checking…" : "Run continuity check"}</button></div>
                {continuityReport?.success && <div className="space-y-2"><div className="flex flex-wrap gap-2 text-[10px]"><span className="rounded-full border border-red-900 bg-red-950/40 px-2 py-1 text-red-200">{continuityReport.summary?.high ?? 0} high</span><span className="rounded-full border border-amber-900 bg-amber-950/40 px-2 py-1 text-amber-200">{continuityReport.summary?.medium ?? 0} medium</span><span className="rounded-full border border-zinc-700 px-2 py-1 text-zinc-300">{continuityReport.summary?.low ?? 0} low</span></div>{(continuityReport.warnings ?? []).length === 0 ? <p className="text-xs text-emerald-300">No continuity warnings found in the current story and shot plan.</p> : <div className="max-h-64 space-y-2 overflow-y-auto">{(continuityReport.warnings ?? []).map((warning, index) => <div key={`${warning.location}-${index}`} className="rounded border border-zinc-800 bg-black/20 p-2 text-xs"><p className="text-zinc-300"><span className={warning.severity === "HIGH" ? "text-red-300" : "text-amber-300"}>{warning.severity}</span> · {warning.location}</p><p className="mt-1 text-zinc-500">{warning.message}</p></div>)}</div>}</div>}
              </section>
              <AdvancedFilmTools projectId={selectedProject!.id} episodeId={selectedProject!.episodes[0]?.id} sourceScript={selectedProject!.sourceScript ?? null} finalQc={selectedProject!.finalQc} onRefresh={() => void refresh()} />
              {(selectedProject!.characters.length > 0 || (selectedProject as any).locations?.length > 0) && (() => {
                const locations = ((selectedProject as any).locations ?? []) as Array<{ id: string; name: string; referenceAssetIds?: unknown }>;
                const missingCharacterRefs = selectedProject!.characters.filter((character) => !(Array.isArray(character.referenceAssetIds) && character.referenceAssetIds.some((value): value is string => typeof value === "string" && value.length > 0))).length;
                const missingLocationRefs = locations.filter((location) => !(Array.isArray(location.referenceAssetIds) && location.referenceAssetIds.some((value): value is string => typeof value === "string" && value.length > 0))).length;
                const missingRefCount = missingCharacterRefs + missingLocationRefs;
                return <div className="space-y-2 rounded-lg border border-sky-900/60 bg-sky-950/10 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-medium text-sky-100">Continuity references</h3>
                      <p className="mt-1 text-xs text-zinc-400">Characters need locked reference images before shot generation. Locations get reference images for environment consistency. Story generation auto-queues missing refs.</p>
                    </div>
                    {missingRefCount > 0 && <button type="button" disabled={busy !== null} onClick={() => void run(`refs:${selectedProject!.id}`, () => queueMissingAiFilmCharacterReferencesAction(selectedProject!.id), "Reference generation queued.")} className="rounded border border-sky-700 px-3 py-2 text-xs text-sky-200 disabled:opacity-40">{busy === `refs:${selectedProject!.id}` ? "Queueing…" : `Generate ${missingRefCount} missing ref${missingRefCount === 1 ? "" : "s"}`}</button>}
                  </div>
                  {selectedProject!.characters.map((character) => {
                    const boundId = Array.isArray(character.referenceAssetIds) ? character.referenceAssetIds.find((value): value is string => typeof value === "string") ?? "" : "";
                    return <div key={character.id} className="flex items-center justify-between gap-2 text-xs text-zinc-300"><span>{character.name}<span className="ml-2 text-zinc-600">{character.role}</span></span><span className={boundId ? "text-emerald-300" : "text-amber-300"}>{boundId ? "Reference attached" : "Missing reference"}</span></div>;
                  })}
                  {locations.map((location) => {
                    const boundId = Array.isArray(location.referenceAssetIds) ? location.referenceAssetIds.find((value): value is string => typeof value === "string") ?? "" : "";
                    return <div key={location.id} className="flex items-center justify-between gap-2 text-xs text-zinc-300"><span>{location.name}<span className="ml-2 text-zinc-600">location</span></span><span className={boundId ? "text-emerald-300" : "text-amber-300"}>{boundId ? "Reference attached" : "Missing reference"}</span></div>;
                  })}
                  {missingCharacterRefs > 0 && <p className="text-[11px] text-amber-200/80">Shots using characters without references will be blocked until references are attached.</p>}
                </div>;
              })()}
              {selectedProject!.storyBible && !selectedProject!.approvedStoryAt && <button type="button" disabled={busy !== null} onClick={() => void run(`approve:${selectedProject!.id}`, () => approveAiFilmStoryAction(selectedProject!.id), "Story approved. Choose one episode to create in Episode progress.")} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm text-emerald-200 disabled:opacity-40">{busy === `approve:${selectedProject!.id}` ? "Approving…" : "Approve story"}</button>}
            </section>

            {selectedProject!.episodes.some((episode) => episode.scenes.some((scene) => scene.shots.length > 0)) && <section className="rounded-xl border border-amber-900/60 bg-amber-950/10 p-4 text-xs text-zinc-400"><p className="font-medium text-amber-100">Director agents</p><p className="mt-1">Camera direction, blocking, continuity notes, and revision decisions are generated from the approved story and carried into each shot. Review the rendered takes below and approve or reject them.</p></section>}

            {filmReadiness && <section className="space-y-3 rounded-xl border border-emerald-900/60 bg-emerald-950/10 p-5"><div><h2 className="text-lg font-semibold text-emerald-100">Film delivery readiness</h2><p className="mt-1 text-xs text-zinc-400">A compact production gate showing what still blocks feature or episode delivery.</p></div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{([["Story approved", filmReadiness.storyApproved], ["Scenes planned", filmReadiness.scenesPlanned], ["Shots approved", filmReadiness.shotsApproved], ["Episodes approved", filmReadiness.episodesApproved], ["Delivery masters ready", filmReadiness.deliveryReady]] as const).map(([label, complete]) => <div key={label} className={`rounded-lg border p-3 text-xs ${complete ? "border-emerald-800 bg-emerald-950/30 text-emerald-200" : "border-zinc-800 bg-black/20 text-zinc-500"}`}><span className="mr-1">{complete ? "✓" : "○"}</span>{label}</div>)}</div></section>}

            <section className="space-y-3 rounded-xl border border-violet-900/70 bg-violet-950/10 p-5"><div><h2 className="text-lg font-semibold text-white">Customer movie catalog</h2><p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">Catalog metadata is generated by the studio agents. Human input is limited to the final publication decision after delivery QC.</p></div><div className="grid gap-3 text-xs text-zinc-400 md:grid-cols-3"><p><span className="text-zinc-500">Public URL: </span>{catalogSlug ? `/movies/${catalogSlug}` : "Generated after story approval"}</p><p><span className="text-zinc-500">Status: </span>{catalogStatus.toLowerCase()}</p><p><span className="text-zinc-500">Synopsis: </span>{catalogSynopsis || "Agent-generated from the approved logline"}</p></div></section>

            {selectedProject!.storyBible && <section className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold text-white">Episode production</h2><p className="text-xs text-zinc-500">Each episode is planned separately; each scene gets its own shot list for review.</p></div><span className="text-xs text-zinc-500">{selectedProject!.episodes.length} planned</span></div>
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 text-xs text-zinc-400">
                <span className="text-xs text-sky-200">Production agents choose draft and master settings automatically.</span><span className="ml-auto max-w-xl text-[11px] text-amber-200/80">The studio preserves story continuity and sends completed takes here for human accuracy review.</span>
              </div>
              {selectedProject!.episodes.some((episode) => episode.scenes.length > 0) && <section className="rounded-xl border border-sky-900/60 bg-sky-950/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-sky-200"><LayoutGrid className="h-4 w-4" /><h2 className="text-sm font-semibold">Storyboard &amp; animatic overview</h2></div><p className="mt-1 text-xs text-zinc-400">Review the story rhythm, scene dependencies and available takes before spending credits on more shots.</p></div><span className="text-[11px] text-zinc-500">{selectedProject!.episodes.reduce((total, episode) => total + episode.scenes.length, 0)} scenes · {selectedProject!.episodes.reduce((total, episode) => total + episode.scenes.reduce((sceneTotal, scene) => sceneTotal + scene.shots.length, 0), 0)} shots</span></div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{selectedProject!.episodes.flatMap((episode) => episode.scenes.map((scene) => { const firstTake = scene.shots.find((shot) => shot.status === "APPROVED" || shot.status === "REVIEW"); const approved = scene.shots.filter((shot) => shot.status === "APPROVED").length; return <a key={scene.id} href={`#scene-${scene.id}`} className="group overflow-hidden rounded-lg border border-zinc-800 bg-black/30 hover:border-sky-700/70"><div className="relative aspect-video overflow-hidden bg-gradient-to-br from-sky-950 via-zinc-900 to-violet-950">{firstTake ? <video muted preload="metadata" className="h-full w-full object-cover opacity-75" src={`/api/admin/ai-film/shots/${firstTake.id}/media`} /> : <div className="flex h-full items-center justify-center text-xs text-zinc-600">No take yet</div>}<span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-1 text-[10px] text-white">E{episode.episodeNumber} · S{scene.sceneNumber}</span><span className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 text-[10px] text-zinc-300">{approved}/{scene.shots.length} approved</span></div><div className="p-3"><p className="truncate text-xs font-medium text-zinc-100">{scene.heading}</p><p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-500">{scene.summary}</p></div></a>; }))}</div>
              </section>}
              {!selectedProject!.approvedStoryAt && <p className="rounded-lg border border-amber-900/60 bg-amber-950/20 p-3 text-sm text-amber-200">Approve the story bible before creating episode screenplays or shot plans.</p>}
              {selectedProject!.episodes.map((episode) => <article key={episode.id} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] uppercase tracking-wide text-amber-300">Episode {episode.episodeNumber} · {Math.round(episode.targetRuntimeSeconds / 60)} min · {episode.status.toLowerCase()}</p><h3 className="mt-1 text-lg font-medium text-white">{episode.title}</h3><p className="mt-1 max-w-4xl text-sm text-zinc-400">{episode.synopsis}</p></div>
                  {episode.scenes.length === 0 && selectedProject!.approvedStoryAt && <span className="shrink-0 rounded-lg border border-sky-900 px-3 py-2 text-xs text-sky-200">Agent planning queued</span>}
                </div>
                {episode.outputKey && <div className="space-y-2 rounded-lg border border-emerald-900/60 bg-emerald-950/15 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-medium text-emerald-200">Episode picture and current audio · {episode.status.toLowerCase().replaceAll("_", " ")}</p>{episode.deliveryOutputKey && <a href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/video.mp4`} className="rounded border border-emerald-700 px-2 py-1 text-[10px] text-emerald-200">Download delivery MP4</a>}</div><video controls preload="metadata" className="max-h-72 w-full rounded-lg bg-black" src={episode.deliveryOutputKey ? `/api/admin/ai-film/episodes/${episode.id}/deliverables/video.mp4` : `/api/admin/ai-film/episodes/${episode.id}/media`} />{episode.deliveryReadyAt && <div className="flex flex-wrap gap-2 text-[11px]"><a className="rounded border border-zinc-700 px-2 py-1 text-zinc-300" href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/subtitles.srt`}>SRT</a><a className="rounded border border-zinc-700 px-2 py-1 text-zinc-300" href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/subtitles.vtt`}>WebVTT</a><a className="rounded border border-zinc-700 px-2 py-1 text-zinc-300" href={`/api/admin/ai-film/episodes/${episode.id}/deliverables/manifest.json`}>QC manifest</a></div>}</div>}
                {episode.scenes.length > 0 && episode.scenes.every((scene) => scene.shots.length > 0 && scene.shots.every((shot) => shot.status === "APPROVED")) && !episode.rawOutputKey && !episode.outputKey && <p className="rounded-lg border border-sky-900/60 bg-sky-950/10 p-3 text-xs text-sky-200">All shots approved. The assembly agent will start automatically.</p>}
                <EpisodePostProduction key={`${episode.id}:${JSON.stringify(episode.subtitleCues)}:${episode.subtitleLanguage ?? ""}`} episode={episode} projectId={selectedProject!.id} soundtracks={selectedProject!.soundtracks} deliveryGalleries={deliveryGalleries} busy={busy !== null} uploadingSoundtrack={uploadingSoundtrack} onUploadSoundtrack={(file) => uploadSoundtrack(selectedProject!.id, file)} onFinishAudio={(settings) => void run(`audio:${episode.id}`, () => finishAiFilmEpisodeAudioAction({ episodeId: episode.id, ...settings }), `Episode ${episode.episodeNumber} audio finish queued.`)} onGenerateSubtitles={(language) => void run(`subtitles:${episode.id}`, () => generateAiFilmEpisodeSubtitlesAction({ episodeId: episode.id, language }), `Episode ${episode.episodeNumber} subtitle draft queued.`)} onSaveSubtitles={(language, cues) => run(`save-subtitles:${episode.id}`, () => saveAiFilmSubtitleDraftAction({ episodeId: episode.id, language, cues }), `Episode ${episode.episodeNumber} subtitle draft saved.`)} onApproveSubtitles={() => void run(`approve-subtitles:${episode.id}`, () => approveAiFilmSubtitlesAction(episode.id), `Episode ${episode.episodeNumber} subtitles approved.`)} onPrepareDelivery={() => void run(`delivery:${episode.id}`, () => queueAiFilmEpisodeDeliveryAction(episode.id), `Episode ${episode.episodeNumber} delivery QC and packaging queued.`)} onApproveEpisode={() => void run(`approve-episode:${episode.id}`, () => approveAiFilmEpisodeAction(episode.id), `Episode ${episode.episodeNumber} approved for feature assembly.`)} />
                {episode.scenes.map((scene) => <div id={`scene-${scene.id}`} key={scene.id} className="space-y-2 rounded-lg border border-zinc-800 bg-black/20 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-sm font-medium text-zinc-100">Scene {scene.sceneNumber} · {scene.heading}</h4><p className="mt-1 text-xs text-zinc-400">{scene.summary}</p><p className="mt-1 text-[11px] text-zinc-600">{scene.shots.length} shot plans · {scene.targetDurationSeconds}s · {scene.shots.filter((shot) => shot.status === "APPROVED").length} approved</p></div>
                    {scene.shots.length === 0 && selectedProject!.approvedStoryAt && <span className="rounded border border-sky-900 px-3 py-1.5 text-xs text-sky-200">Shot agent queued</span>}
                  </div>
                  {typeof scene.screenplay === "string" && <details className="rounded border border-zinc-800 px-3 py-2"><summary className="cursor-pointer text-[11px] text-zinc-400">Scene screenplay and continuity notes</summary><pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-300">{scene.screenplay}</pre><div className="mt-3 grid gap-2 text-[11px] text-zinc-500 sm:grid-cols-2"><p><span className="text-zinc-400">Continuity in: </span>{JSON.stringify(scene.continuityIn)}</p><p><span className="text-zinc-400">Continuity out: </span>{JSON.stringify(scene.continuityOut)}</p></div></details>}
                                    {scene.shots.length > 0 && <ol className="space-y-2 border-l border-zinc-800 pl-3">{scene.shots.map((shot) => {
                    const proceduralJob = episode.productionJobs.find((job) =>
                      job.task === "PROCEDURAL_SCENE"
                      && job.shotId === shot.id
                      && (job.status === "QUEUED" || job.status === "PROCESSING")
                    );
                    const renderTasks = proceduralJob?.proceduralRenderTasks ?? [];
                    const renderProgress = renderTasks.length > 0
                      ? Math.round(renderTasks.reduce((total, task) => total + task.progress, 0) / renderTasks.length)
                      : 0;
                    const completedSegments = renderTasks.filter((task) => task.status === "COMPLETED").length;
                    return <li key={shot.id} className="space-y-2 text-xs text-zinc-400">
                    <div className="flex flex-wrap items-start justify-between gap-2"><p><span className="mr-2 text-zinc-600">{shot.shotNumber} ? {shot.durationSeconds}s ? {shot.status.toLowerCase()}</span>{shot.prompt}</p>
                      {(shot.status === "PLANNED" || shot.status === "FAILED") && <div className="flex shrink-0 flex-wrap gap-1.5">{selectedProject?.videoGenerationMode !== "MINIMAX_M4" ? <button type="button" disabled={busy !== null} onClick={() => void run(`generate-shot:${shot.id}`, () => queueAiFilmShotGenerationAction({ shotId: shot.id, resolution: generationResolution }), `Shot ${shot.shotNumber} cinematic AI video queued (${generationResolution}).`)} className="rounded border border-sky-700 px-2 py-1 text-[10px] text-sky-200 disabled:opacity-40">Generate cinematic shot ({generationResolution})</button> : <><button type="button" disabled={busy !== null} onClick={() => void run(`procedural:${shot.id}`, () => queueAiFilmProceduralSceneAction({ shotId: shot.id, resolution: generationResolution }), `Shot ${shot.shotNumber} procedural scene planning queued with MiniMax M4.`)} className="rounded border border-violet-800 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Build with MiniMax M4 (preview)</button><button type="button" disabled={busy !== null} onClick={() => void run(`procedural-pilot:${shot.id}`, () => queueAiFilmProceduralPilotAction({ shotId: shot.id, resolution: generationResolution === "4k" ? "1080p" : generationResolution, durationSeconds: 5 }), `Shot ${shot.shotNumber} deterministic Three.js preview queued.`)} className="rounded border border-emerald-800 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Render sample preview</button></>}</div>}
                    </div>
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="w-40 shrink-0 space-y-1">
                        <p className="text-[10px] uppercase tracking-wide text-zinc-500">Keyframe</p>
                        {shot.keyframeAssetId ? <img src={`/api/admin/ai-film/keyframes/${shot.keyframeAssetId}/media`} alt={`Shot ${shot.shotNumber} keyframe`} className="aspect-video w-full rounded border border-zinc-800 bg-black object-cover" loading="lazy" /> : <div className="flex aspect-video w-full items-center justify-center rounded border border-dashed border-zinc-800 bg-black/20 text-[10px] text-zinc-600">No keyframe</div>}
                        <button type="button" disabled={busy !== null} onClick={() => void run(`keyframe:${shot.id}`, () => queueAiFilmShotKeyframeAction({ shotId: shot.id, regenerate: Boolean(shot.keyframeAssetId) }), shot.keyframeAssetId ? `Shot ${shot.shotNumber} keyframe regeneration queued.` : `Shot ${shot.shotNumber} keyframe queued.`)} className="w-full rounded border border-violet-900 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">{shot.keyframeAssetId ? "Regenerate keyframe" : "Generate keyframe"}</button>
                      </div>
                      {(shot.status === "REVIEW" || shot.status === "APPROVED") && <div className="min-w-0 max-w-2xl flex-1 space-y-1"><video controls preload="metadata" className="max-h-64 w-full rounded bg-black" src={`/api/admin/ai-film/shots/${shot.id}/media`} />{shot.status === "REVIEW" && <div className="flex flex-wrap gap-2"><button type="button" disabled={busy !== null} onClick={async () => { const r = await previewAiFilmShotQaAction(shot.id); if (!r.success) { window.alert(r.error); return; } const issues = r.qa.issues ?? []; window.alert(r.qa.pass ? "Shot QA passed." : issues.map((i: { severity: string; category?: string; message: string }) => `[${i.severity}${i.category ? " " + i.category : ""}] ${i.message}`).join("\n")); }} className="rounded border border-sky-800 px-2 py-1 text-[10px] text-sky-200 disabled:opacity-40">QA check</button><button type="button" disabled={busy !== null} onClick={() => void run(`approve-shot:${shot.id}`, () => reviewAiFilmShotAction({ shotId: shot.id, decision: "APPROVE" }), `Shot ${shot.shotNumber} approved.`)} className="rounded border border-emerald-800 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Approve take</button><button type="button" disabled={busy !== null} onClick={() => void run(`reject-shot:${shot.id}`, () => reviewAiFilmShotAction({ shotId: shot.id, decision: "REJECT" }), `Shot ${shot.shotNumber} returned to the generation queue.`)} className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 disabled:opacity-40">Reject take</button></div>}</div>}
                    </div>
                    {proceduralJob && <p className="text-[10px] text-sky-300">
                      {proceduralJob.status === "QUEUED"
                        ? "Procedural scene queued for the worker."
                        : renderTasks.length > 0
                          ? `Procedural render: ${completedSegments}/${renderTasks.length} segments complete · ${renderProgress}%`
                          : proceduralJob.provider === "MINIMAX_M4"
                            ? "MiniMax M4 is preparing the validated scene."
                            : "The procedural pilot is preparing its render tasks."}
                    </p>}
                    {!proceduralJob && (shot.status === "QUEUED" || shot.status === "GENERATING") ? <p className="text-[10px] text-sky-300">The background worker is generating this shot. Refresh the studio to check for a take.</p> : null}
                  </li>;
                  })}</ol>}
                </div>)}
              </article>)}
              {selectedProject!.episodes.length > 0 && selectedProject!.episodes.every((episode) => episode.status === "APPROVED" && episode.outputKey) && !selectedProject!.finalOutputKey && <section className="rounded-xl border border-amber-800/60 bg-amber-950/15 p-4"><p className="text-sm font-medium text-amber-100">All episodes are approved</p><p className="mt-1 text-xs text-zinc-400">The feature assembly agent starts automatically after the final episode approval.</p></section>}
              {selectedProject!.finalOutputKey && <section className="space-y-2 rounded-xl border border-emerald-900/60 bg-emerald-950/15 p-4"><p className="text-sm font-medium text-emerald-200">Feature master render ready</p><video controls preload="metadata" className="max-h-[70vh] w-full rounded bg-black" src={`/api/admin/ai-film/projects/${selectedProject!.id}/media`} /></section>}
            </section>}
          </>}
        </main>
      </div>
    </div>
  );
}

type StudioActionResult = { success: boolean; error?: string };
type StudioView = "home" | "library" | "story" | "cast" | "episodes" | "review" | "publish" | "advanced";
type FilmStudioWorkspaceProps = {
  projects: Projects;
  selectedProject: Project | null;
  referencePhotos: ReferencePhotos;
  form: typeof initialForm;
  setForm: (form: typeof initialForm) => void;
  loading: boolean;
  busy: string | null;
  error: string | null;
  notice: string | null;
  onRefresh: () => void;
  onNewProject: () => void;
  onCreate: () => Promise<boolean | void> | boolean | void;
  onSelectProject: (projectId: string) => void;
  onExtractStoryDocument: (files: File[], kind: "story" | "script") => void;
  onDeleteProject: (project: Project) => void;
  run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined>;
};

const episodeProgressSteps = [
  ["EPISODE_BREAKDOWN", "Episode plan"],
  ["STORYBOARD_FRAME", "Storyboard frames"],
  ["SHOT_VIDEO", "Shot videos"],
  ["ASSEMBLE_EPISODE", "Episode assembly"],
  ["FINISH_EPISODE_AUDIO", "Audio finishing"],
  ["GENERATE_EPISODE_SUBTITLES", "Subtitles"],
  ["PREPARE_EPISODE_DELIVERY", "Delivery package"],
] as const;

function formatProgressDate(value: Date | string | null | undefined) {
  return value ? new Date(value).toLocaleString() : "Not recorded";
}

function latestJobsForTask(jobs: Episode["productionJobs"], task: string) {
  const latest = new Map<string, Episode["productionJobs"][number]>();
  for (const job of jobs.filter((entry) => entry.task === task)) {
    const key = task === "SHOT_VIDEO" ? job.shotId ?? job.id : job.id;
    if (!latest.has(key)) latest.set(key, job);
  }
  return [...latest.values()];
}

function EpisodeProgressDetails({ episode }: { episode: Episode }) {
  const jobs = episode.productionJobs;
  const stepRows = episodeProgressSteps.map(([task, label]) => {
    const allMatching = latestJobsForTask(jobs, task);
    const latestBreakdown = jobs.find((job) => job.task === "EPISODE_BREAKDOWN");
    const matching = task === "EPISODE_BREAKDOWN" || !latestBreakdown
      ? allMatching
      : allMatching.filter((job) => new Date(job.createdAt).getTime() >= new Date(latestBreakdown.createdAt).getTime());
    const failed = matching.find((job) => job.status === "FAILED");
    const processing = matching.find((job) => job.status === "PROCESSING");
    const queued = matching.find((job) => job.status === "QUEUED");
    const complete = matching.length > 0 && matching.every((job) => job.status === "COMPLETED");
    const status = processing ? "PROCESSING" : queued ? "QUEUED" : failed ? "FAILED" : complete ? "COMPLETED" : "PENDING";
    return { task, label, matching, failed, processing, queued, status, percent: status === "COMPLETED" ? 100 : status === "PROCESSING" || status === "QUEUED" ? 50 : 0 };
  });
  const completedSteps = stepRows.filter((step) => step.status === "COMPLETED").length;
  const activeStep = stepRows.find((step) => step.status === "PROCESSING" || step.status === "QUEUED");
  const failedStep = stepRows.find((step) => step.status === "FAILED");
  const percent = Math.round(stepRows.reduce((total, step) => total + step.percent, 0) / stepRows.length);
  const overallPercent = episode.deliveryReadyAt ? 100 : percent;

  return <details className="mt-3 rounded-lg border border-sky-900/60 bg-sky-950/10 p-3">
    <summary className="cursor-pointer list-none text-sm font-semibold text-sky-100">View episode progress <span className="ml-2 text-xs font-normal text-sky-300">{overallPercent}% · {completedSteps}/{stepRows.length} steps finished</span></summary>
    <div className="mt-3 space-y-3">
      <div className="flex items-center justify-between text-xs"><span className="text-zinc-400">Workflow progress</span><span className="font-semibold text-white">{overallPercent}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-800"><div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${overallPercent}%` }} /></div>
      <p className="text-xs text-zinc-500">{failedStep ? `Stopped at ${failedStep.label}: ${failedStep.failed?.error ?? "The agent reported an error."}` : activeStep ? `${activeStep.label} is ${activeStep.status.toLowerCase()}. ${activeStep.status === "QUEUED" ? "Waiting for the background worker." : "The worker is processing it now."}` : episode.deliveryReadyAt ? "All production steps are complete and the episode is delivery-ready." : "Waiting for the next production step."}</p>
      <div className="space-y-2">
        {stepRows.map((step) => { const job = step.failed ?? step.processing ?? step.queued ?? step.matching[0]; return <div key={step.task} className="rounded-lg border border-zinc-800 bg-black/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-medium text-zinc-200">{step.label}</p><p className="mt-1 text-[11px] text-zinc-500">{step.matching.length > 1 ? `${step.matching.length} jobs` : job ? `Job ${job.id.slice(-8)}` : "Not started"}</p></div><span className={`rounded-full px-2 py-1 text-[10px] ${step.status === "COMPLETED" ? "bg-emerald-950 text-emerald-300" : step.status === "FAILED" ? "bg-red-950 text-red-300" : step.status === "PROCESSING" ? "bg-sky-950 text-sky-300" : step.status === "QUEUED" ? "bg-amber-950 text-amber-300" : "bg-zinc-900 text-zinc-500"}`}>{step.status === "PENDING" ? "remaining" : step.status.toLowerCase()}</span></div>{job && <div className="mt-2 grid gap-1 text-[11px] text-zinc-500 sm:grid-cols-2"><span>Created: {formatProgressDate(job.createdAt)}</span><span>Started: {formatProgressDate(job.startedAt)}</span><span>Finished: {formatProgressDate(job.finishedAt)}</span><span>Attempts: {job.attempts}/{job.maxAttempts}</span>{job.provider && <span>Provider: {job.provider}{job.modelId ? ` · ${job.modelId}` : ""}</span>}{job.providerJobId && <span>Provider job: {job.providerJobId}</span>}</div>}{step.failed?.error && <p className="mt-2 rounded border border-red-900/60 bg-red-950/30 p-2 text-[11px] text-red-200">Error: {step.failed.error}</p>}</div>; })}
      </div>
      <p className="text-[11px] leading-5 text-zinc-600">Percentages show workflow step progress from the worker records. Providers do not expose a reliable frame-level percentage, so a processing step is shown as in progress until its job completes.</p>
    </div>
  </details>;
}

const agentRoleLabels: Array<[string, string]> = [
  ["PRODUCER", "Producer"],
  ["STORY", "Story"],
  ["DIRECTOR", "Director"],
  ["CINEMATOGRAPHY", "Cinematography"],
  ["CONTINUITY", "Continuity"],
];

function EpisodeAgentRoom({ episode, busy, run }: { episode: Episode; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [releaseAt, setReleaseAt] = useState<string>(episode.publicReleaseAt ? new Date(episode.publicReleaseAt).toISOString().slice(0, 16) : "");
  const graph = (episode.continuityGraph && typeof episode.continuityGraph === "object" && !Array.isArray(episode.continuityGraph) ? episode.continuityGraph : {}) as Record<string, unknown>;
  const reviews = (graph.agentReviews && typeof graph.agentReviews === "object" ? graph.agentReviews : {}) as Record<string, { status?: string; note?: string | null }>;
  const ledgerDue = Array.isArray(graph.ledgerDue) ? graph.ledgerDue as Array<{ id?: string; type?: string; title?: string }> : [];
  const ledgerWarnings = Array.isArray(graph.ledgerWarnings) ? graph.ledgerWarnings as Array<{ severity?: string; message?: string }> : [];
  const snapshots = graph.stateSnapshots && typeof graph.stateSnapshots === "object" ? graph.stateSnapshots as { characters?: Array<{ name: string; continuityState?: unknown }>; locations?: Array<{ name: string; continuityState?: unknown }> } : null;
  const hasOutput = Boolean(episode.outputKey || episode.deliveryOutputKey);
  const planReady = episode.scenes.length > 0 && Object.keys(graph).length > 0;

  return <details className="mt-3 rounded-lg border border-violet-900/60 bg-violet-950/10 p-3">
    <summary className="cursor-pointer list-none text-sm font-semibold text-violet-100">Agent room, continuity ledger &amp; handoff <span className="ml-2 text-xs font-normal text-violet-300">{episode.status.toLowerCase().replaceAll("_", " ")}</span></summary>
    <div className="mt-3 space-y-3 text-xs">
      {planReady && <div className="space-y-2">
        <p className="text-violet-200">Agent review gates</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {agentRoleLabels.map(([role, label]) => {
            const review = reviews[role] ?? { status: "PENDING" };
            return <div key={role} className="rounded border border-zinc-800 bg-black/20 p-2">
              <div className="flex items-center justify-between gap-2"><span className="text-zinc-200">{label}</span><span className={review.status === "APPROVED" ? "text-emerald-300" : review.status === "REVISION_REQUESTED" ? "text-amber-300" : "text-zinc-500"}>{(review.status ?? "PENDING").toLowerCase().replaceAll("_", " ")}</span></div>
              {review.note ? <p className="mt-1 text-[11px] text-zinc-500">{review.note}</p> : null}
              <input value={notes[role] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [role]: event.target.value }))} placeholder="Revision note (optional)" className="mt-2 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white" />
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={busy !== null} onClick={() => void run(`agent:${episode.id}:${role}`, () => reviewAiFilmEpisodeAgentAction({ episodeId: episode.id, role, decision: "APPROVE" }), `${label} agent approved.`)} className="rounded border border-emerald-800 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Approve</button>
                <button type="button" disabled={busy !== null || !(notes[role] ?? "").trim()} onClick={() => void run(`agent-revise:${episode.id}:${role}`, () => reviewAiFilmEpisodeAgentAction({ episodeId: episode.id, role, decision: "REQUEST_REVISION", note: notes[role] }), `${label} revision requested.`)} className="rounded border border-amber-800 px-2 py-1 text-[10px] text-amber-200 disabled:opacity-40">Request revision</button>
              </div>
            </div>;
          })}
        </div>
        <button type="button" disabled={busy !== null} onClick={() => void run(`replan:${episode.id}`, () => requestAiFilmEpisodeReplanAction({ episodeId: episode.id, note: Object.values(notes).filter(Boolean).join(" | ") || undefined }), `Episode ${episode.episodeNumber} re-plan queued.`)} className="rounded border border-violet-800 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Re-plan episode with notes</button>
      </div>}

      {(ledgerDue.length > 0 || ledgerWarnings.length > 0) && <div className="space-y-1 rounded border border-amber-900/50 bg-amber-950/10 p-2">
        <p className="text-amber-200">Continuity ledger due this episode</p>
        {ledgerDue.length === 0 ? <p className="text-zinc-500">No ledger events scheduled for this episode.</p> : <ul className="space-y-1">{ledgerDue.map((event, index) => <li key={event.id ?? index} className="text-zinc-400"><span className="text-amber-300">{event.type}</span> - {event.title}</li>)}</ul>}
        {ledgerWarnings.map((warning, index) => <p key={index} className={warning.severity === "HIGH" ? "text-red-300" : "text-amber-300/80"}>{warning.message}</p>)}
      </div>}

      {snapshots && ((snapshots.characters?.length ?? 0) > 0 || (snapshots.locations?.length ?? 0) > 0) && <details className="rounded border border-zinc-800 px-2 py-1"><summary className="cursor-pointer text-zinc-400">Character &amp; location state snapshots</summary><div className="mt-2 space-y-1 text-[11px] text-zinc-500">
        {(snapshots.characters ?? []).map((character) => <p key={`c-${character.name}`}><span className="text-zinc-300">{character.name}: </span>{JSON.stringify(character.continuityState)}</p>)}
        {(snapshots.locations ?? []).map((location) => <p key={`l-${location.name}`}><span className="text-zinc-300">{location.name}: </span>{JSON.stringify(location.continuityState)}</p>)}
      </div></details>}

      {hasOutput && <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy !== null} onClick={async () => { const result = await run(`handoff:${episode.id}`, () => createAiFilmEpisodeVideoEditHandoffAction({ episodeId: episode.id }), "Episode sent to the Video Editor for manual fixes."); const jobId = (result as { jobId?: string } | undefined)?.jobId; if (result?.success && jobId) window.open(`/admin/video-editor?job=${jobId}`, "_blank"); }} className="rounded border border-sky-700 px-2 py-1 text-[10px] text-sky-200 disabled:opacity-40">Open in Video Editor</button>
      </div>}

      {episode.deliveryOutputKey && <div className="flex flex-wrap items-end gap-2 rounded border border-zinc-800 bg-black/20 p-2">
        <label className="text-[11px] text-zinc-400">Scheduled public release (optional)<input type="datetime-local" value={releaseAt} onChange={(event) => setReleaseAt(event.target.value)} className="mt-1 block rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white" /></label>
        <button type="button" disabled={busy !== null || episode.status !== "APPROVED"} onClick={() => void run(`schedule:${episode.id}`, () => setAiFilmEpisodePublicStatusAction({ episodeId: episode.id, status: releaseAt ? "UPCOMING" : "PRIVATE", releaseAt: releaseAt ? new Date(releaseAt).toISOString() : null }), releaseAt ? `Episode ${episode.episodeNumber} scheduled.` : `Episode ${episode.episodeNumber} release cleared.`)} className="rounded border border-amber-700 px-2 py-1 text-[10px] text-amber-200 disabled:opacity-40">Schedule release</button>
        <span className="text-[10px] text-zinc-500">Public: {episode.publicStatus.toLowerCase()}{episode.publicReleaseAt ? ` - ${new Date(episode.publicReleaseAt).toLocaleString()}` : ""}</span>
      </div>}
    </div>
  </details>;
}

function ContinuityReferencesPanel({ project, photos, busy, run }: { project: Project; photos: ReferencePhotos; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [variantEntity, setVariantEntity] = useState("");
  const [variantEpisode, setVariantEpisode] = useState("1");
  const [variantText, setVariantText] = useState("{\n  \"wardrobe\": \"\",\n  \"age_or_condition\": \"\",\n  \"injury_or_damage\": \"\",\n  \"notes\": \"\"\n}");
  const locations = project.locations ?? [];
  const props = project.props ?? [];
  const variantOptions = [
    ...project.characters.map((character) => ({ value: `CHARACTER:${character.id}`, label: `Character · ${character.name}` })),
    ...locations.map((location) => ({ value: `LOCATION:${location.id}`, label: `Location · ${location.name}` })),
    ...props.map((prop) => ({ value: `PROP:${prop.id}`, label: `Prop · ${prop.name}` })),
  ];
  const loadVariant = (value: string, episodeNumber: string) => {
    setVariantEntity(value);
    const [entityType, entityId] = value.split(":");
    const collection = entityType === "CHARACTER" ? project.characters : entityType === "LOCATION" ? locations : props;
    const entity = collection.find((item) => item.id === entityId) as { episodeVariants?: unknown } | undefined;
    const variants = entity?.episodeVariants && typeof entity.episodeVariants === "object" && !Array.isArray(entity.episodeVariants) ? entity.episodeVariants as Record<string, unknown> : {};
    const existing = variants[episodeNumber];
    setVariantText(existing && typeof existing === "object" ? JSON.stringify(existing, null, 2) : "{\n  \"wardrobe\": \"\",\n  \"age_or_condition\": \"\",\n  \"injury_or_damage\": \"\",\n  \"notes\": \"\"\n}");
  };
  const saveVariant = async () => {
    const [entityType, entityId] = variantEntity.split(":");
    const episodeNumber = Number(variantEpisode);
    if (!entityType || !entityId || !Number.isFinite(episodeNumber) || episodeNumber < 1) return;
    let parsed: Record<string, unknown> | null = null;
    const trimmed = variantText.trim();
    if (trimmed && trimmed !== "{}") {
      try { parsed = JSON.parse(trimmed) as Record<string, unknown>; } catch { window.alert("Variant must be valid JSON."); return; }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) { window.alert("Variant must be a JSON object."); return; }
    }
    await run(`variant:${entityId}:${episodeNumber}`, () => updateAiFilmEpisodeVariantAction({ projectId: project.id, entityType: entityType as "CHARACTER" | "LOCATION" | "PROP", entityId, episodeNumber, variant: parsed }), `Episode ${episodeNumber} variant saved.`);
  };
  const firstRef = (value: unknown) => (Array.isArray(value) ? value.find((item): item is string => typeof item === "string") ?? "" : "");
  const missingCount = [...project.characters, ...locations, ...props].filter((entity) => !firstRef(entity.referenceAssetIds)).length;
  const photoOptions = <><option value="">Choose a photo…</option>{photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.filename}</option>)}</>;
  const lockButton = (entityType: "CHARACTER" | "LOCATION" | "PROP", entity: { id: string; name: string; referenceAssetIds?: unknown; lockedReferenceAssetId?: string | null }) => {
    const current = firstRef(entity.referenceAssetIds);
    const locked = entity.lockedReferenceAssetId ?? null;
    return <button type="button" disabled={busy !== null || !current} onClick={() => void run(`lock:${entity.id}`, () => lockAiFilmReferenceAction({ projectId: project.id, entityType, entityId: entity.id, assetId: locked ? null : current }), locked ? `${entity.name} reference unlocked.` : `${entity.name} reference locked as canon.`)} className={`rounded border px-2 py-1 text-[10px] disabled:opacity-40 ${locked ? "border-emerald-700 text-emerald-200" : "border-zinc-700 text-zinc-300"}`}>{locked ? "Locked · unlock" : "Lock as canon"}</button>;
  };
  return <details className="rounded-xl border border-sky-900/60 bg-sky-950/10 p-4" open={missingCount > 0}>
    <summary className="cursor-pointer text-sm font-semibold text-sky-100">Continuity references &amp; canon locks <span className="ml-2 text-xs font-normal text-sky-300">{project.characters.length} characters · {locations.length} locations · {props.length} props{missingCount > 0 ? ` · ${missingCount} missing` : ""}</span></summary>
    <div className="mt-3 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-zinc-400">Lock the best reference image for each character, location, and prop. Locked references are preferred for keyframes and shot video.</p>
        {missingCount > 0 && <button type="button" disabled={busy !== null} onClick={() => void run(`refs:${project.id}`, () => queueMissingAiFilmCharacterReferencesAction(project.id), "Reference generation queued.")} className="rounded border border-sky-700 px-3 py-1.5 text-[11px] text-sky-200 disabled:opacity-40">{busy === `refs:${project.id}` ? "Queueing…" : `Generate ${missingCount} missing ref${missingCount === 1 ? "" : "s"}`}</button>}
      </div>
      <div className="rounded border border-zinc-800 bg-black/20 p-3">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">Episode variant (wardrobe / age / injury / condition)</p>
        <p className="mt-1 text-[11px] text-zinc-500">Variants overlay the base continuity state for a specific episode (e.g. Ep 12 battle damage) without overwriting the master canon.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px]">
          <label className="block text-zinc-500">Entity<select value={variantEntity} onChange={(event) => loadVariant(event.target.value, variantEpisode)} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-white"><option value="">Choose character/location/prop...</option>{variantOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <label className="block text-zinc-500">Episode<input type="number" min={1} value={variantEpisode} onChange={(event) => { const value = event.target.value; setVariantEpisode(value); if (variantEntity) loadVariant(variantEntity, value); }} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-white" /></label>
        </div>
        <label className="mt-2 block text-zinc-500">Variant JSON<textarea value={variantText} onChange={(event) => setVariantText(event.target.value)} spellCheck={false} className="mt-1 min-h-24 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-[10px] text-white" /></label>
        <div className="mt-2 flex items-center gap-2">
          <button type="button" disabled={busy !== null || !variantEntity} onClick={() => void saveVariant()} className="rounded border border-amber-700 px-2 py-1 text-[10px] text-amber-200 disabled:opacity-40">Save episode variant</button>
          <span className="text-[10px] text-zinc-500">Leave JSON empty or set to {} to clear the variant for that episode.</span>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">Characters</p>
        {project.characters.map((character) => {
          const bound = firstRef(character.referenceAssetIds);
          const key = `char:${character.id}`;
          return <div key={character.id} className="flex flex-wrap items-center gap-2 rounded border border-zinc-800 bg-black/20 p-2">
            <span className="min-w-32 text-zinc-200">{character.name}<span className="ml-2 text-zinc-600">{character.role}</span></span>
            <span className={bound ? "text-emerald-300" : "text-amber-300"}>{bound ? "Reference attached" : "Missing reference"}</span>
            <select value={selection[key] ?? ""} onChange={(event) => setSelection((current) => ({ ...current, [key]: event.target.value }))} className="ml-auto max-w-44 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white">{photoOptions}</select>
            <button type="button" disabled={busy !== null || !selection[key]} onClick={() => void run(`bind:${character.id}`, () => setAiFilmCharacterReferenceAction({ projectId: project.id, characterId: character.id, assetId: selection[key] || null }), `${character.name} reference updated.`)} className="rounded border border-sky-700 px-2 py-1 text-[10px] text-sky-200 disabled:opacity-40">Bind</button>
            <button type="button" disabled={busy !== null} onClick={() => void run(`portrait:${character.id}`, () => queueAiFilmCharacterPortraitAction({ projectId: project.id, characterId: character.id }), `${character.name} portrait queued.`)} className="rounded border border-violet-800 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Generate</button>
            {lockButton("CHARACTER", character)}
          </div>;
        })}
      </div>
      {locations.length > 0 && <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">Locations</p>
        {locations.map((location) => {
          const bound = firstRef(location.referenceAssetIds);
          return <div key={location.id} className="flex flex-wrap items-center gap-2 rounded border border-zinc-800 bg-black/20 p-2">
            <span className="min-w-32 text-zinc-200">{location.name}</span>
            <span className={bound ? "text-emerald-300" : "text-amber-300"}>{bound ? "Reference attached" : "Missing reference"}</span>
            <span className="ml-auto">{lockButton("LOCATION", location)}</span>
          </div>;
        })}
      </div>}
      {props.length > 0 && <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">Props</p>
        {props.map((prop) => {
          const bound = firstRef(prop.referenceAssetIds);
          const key = `prop:${prop.id}`;
          return <div key={prop.id} className="flex flex-wrap items-center gap-2 rounded border border-zinc-800 bg-black/20 p-2">
            <span className="min-w-32 text-zinc-200">{prop.name}</span>
            <span className={bound ? "text-emerald-300" : "text-amber-300"}>{bound ? "Reference attached" : "Missing reference"}</span>
            <select value={selection[key] ?? ""} onChange={(event) => setSelection((current) => ({ ...current, [key]: event.target.value }))} className="ml-auto max-w-44 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white">{photoOptions}</select>
            <button type="button" disabled={busy !== null || !selection[key]} onClick={() => void run(`bind-prop:${prop.id}`, () => setAiFilmPropReferenceAction({ projectId: project.id, propId: prop.id, assetId: selection[key] || null }), `${prop.name} reference updated.`)} className="rounded border border-sky-700 px-2 py-1 text-[10px] text-sky-200 disabled:opacity-40">Bind</button>
            <button type="button" disabled={busy !== null} onClick={() => void run(`prop-ref:${prop.id}`, () => queueAiFilmPropReferenceAction({ projectId: project.id, propId: prop.id }), `${prop.name} prop reference queued.`)} className="rounded border border-violet-800 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Generate</button>
            {lockButton("PROP", prop)}
          </div>;
        })}
      </div>}
    </div>
  </details>;
}

function ShotTakesPanel({ shot, episode, busy, run }: { shot: Episode["scenes"][number]["shots"][number]; episode: Episode; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const takes = episode.productionJobs.filter((job) => job.task === "SHOT_VIDEO" && job.shotId === shot.id && job.status === "COMPLETED" && job.outputKey);
  const proceduralVersions = episode.productionJobs.flatMap((job) => {
    if (job.task !== "PROCEDURAL_SCENE" || job.shotId !== shot.id || job.status !== "COMPLETED" || !job.outputKey) return [];
    const version = job.proceduralSceneVersions[0];
    const segments = job.proceduralRenderTasks.filter((segment) => segment.status === "COMPLETED" && segment.outputKey);
    return version ? [{ job, version, segments }] : [];
  });
  if (takes.length === 0 && proceduralVersions.length === 0) return null;
  return <details className="rounded border border-zinc-800 bg-black/20 p-2 text-xs">
    <summary className="cursor-pointer text-zinc-400">Take history ({takes.length + proceduralVersions.length})</summary>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      {takes.map((job, index) => {
        const takeNumber = (job.result as { takeNumber?: number } | null)?.takeNumber ?? takes.length - index;
        const selected = Boolean(job.outputKey && shot.selectedOutputKey === job.outputKey);
        return <div key={job.id} className={`space-y-1 rounded border p-2 ${selected ? "border-emerald-700 bg-emerald-950/20" : "border-zinc-800"}`}>
          <video controls preload="metadata" className="aspect-video w-full rounded bg-black" src={`/api/admin/ai-film/takes/${job.id}/media`} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">Take {takeNumber}{selected ? " · selected" : ""}</span>
            {!selected && <button type="button" disabled={busy !== null} onClick={() => void run(`select-take:${job.id}`, () => selectAiFilmShotTakeAction({ shotId: shot.id, jobId: job.id }), `Take ${takeNumber} selected for shot ${shot.shotNumber}.`)} className="rounded border border-emerald-700 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Use this take</button>}
          </div>
        </div>;
      })}
      {proceduralVersions.map(({ job, version, segments }) => {
        const selected = Boolean(job.outputKey && shot.selectedOutputKey === job.outputKey);
        return <div key={job.id} className={`space-y-1 rounded border p-2 ${selected ? "border-emerald-700 bg-emerald-950/20" : "border-zinc-800"}`}>
          <video controls preload="metadata" className="aspect-video w-full rounded bg-black" src={`/api/admin/ai-film/takes/${job.id}/media`} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">Procedural scene v{version.version}{selected ? " · selected" : ""}</span>
            {!selected && <button type="button" disabled={busy !== null} onClick={() => void run(`select-scene-version:${job.id}`, () => selectAiFilmShotTakeAction({ shotId: shot.id, jobId: job.id }), `Procedural scene version ${version.version} selected for shot ${shot.shotNumber}.`)} className="rounded border border-emerald-700 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Use this version</button>}
          </div>
          <p className="text-[10px] text-zinc-500">{version.modelName ?? version.modelProvider ?? "Procedural renderer"} · {new Date(version.createdAt).toLocaleString()}</p>
          {segments.length > 0 && <div className="flex flex-wrap gap-1 border-t border-zinc-800 pt-1">
            {segments.map((segment) => <button key={segment.id} type="button" disabled={busy !== null} onClick={() => void run(`rerender:${segment.id}`, () => queueAiFilmProceduralRangeRerenderAction({ shotId: shot.id, sceneVersionId: version.id, frameStart: segment.frameStart, frameEnd: segment.frameEnd }), `Frames ${segment.frameStart}–${segment.frameEnd} queued for procedural rerender.`)} className="rounded border border-violet-900 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Rerender {segment.frameStart}–{segment.frameEnd}</button>)}
          </div>}
        </div>;
      })}
    </div>
  </details>;
}

function ProductionInventoryPanel({ project, busy, run }: { project: Project; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const [artifacts, setArtifacts] = useState<Array<{ id: string; kind: string; label: string; storageKey: string | null; contentType: string | null; createdAt: Date | string }>>([]);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [loaded, setLoaded] = useState(false);
  const loadInventory = async () => {
    const key = `inventory:${project.id}`;
    await run(key, async () => {
      const result = await listAiFilmArtifactsAction(project.id);
      if (result.success) setArtifacts(result.artifacts);
      return result;
    }, "Artifact inventory refreshed.");
    setLoaded(true);
  };
  const loadMetrics = async () => {
    const result = await run(`metrics:${project.id}`, async () => {
      const response = await getAiFilmProductionMetricsAction(project.id);
      if (response.success) setMetrics(response.metrics as unknown as Record<string, unknown>);
      return response;
    }, "Production metrics refreshed.");
    return result;
  };
  const versions = project.episodes.flatMap((episode) => (episode.versions ?? []).map((version) => ({ ...version, episodeId: episode.id, episodeNumber: episode.episodeNumber })));
  return <details className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
    <summary className="cursor-pointer text-sm font-medium text-zinc-200">Production inventory, versions &amp; metrics <span className="ml-2 text-xs font-normal text-zinc-500">{artifacts.length} artifacts loaded · {versions.length} versions</span></summary>
    <div className="mt-3 space-y-4 text-xs">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy !== null} onClick={() => void loadInventory()} className="rounded border border-sky-700 px-3 py-1.5 text-sky-200 disabled:opacity-40">{busy === `inventory:${project.id}` ? "Loading artifacts…" : "Load artifact inventory"}</button>
        <button type="button" disabled={busy !== null} onClick={() => void loadMetrics()} className="rounded border border-violet-700 px-3 py-1.5 text-violet-200 disabled:opacity-40">{busy === `metrics:${project.id}` ? "Loading metrics…" : "Load production metrics"}</button>
      </div>
      {metrics && (() => { const m = metrics as any; const jobs = m.jobs ?? {}; const qa = m.consistencyQa ?? {}; const failures = (qa.failuresByCategory ?? {}) as Record<string, number>; return <div className="space-y-2 rounded border border-zinc-800 bg-black/20 p-3"><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded border border-zinc-800 p-2"><p className="text-zinc-500">Jobs</p><p className="text-sm text-white">{jobs.completed ?? 0}/{jobs.total ?? 0} completed</p><p className="text-[10px] text-zinc-500">{jobs.failed ?? 0} failed ? {jobs.retried ?? 0} retried</p></div><div className="rounded border border-zinc-800 p-2"><p className="text-zinc-500">QA reports</p><p className="text-sm text-white">{qa.passedReports ?? 0}/{qa.totalReports ?? 0} passed</p><p className="text-[10px] text-zinc-500">{qa.highIssues ?? 0} high issues</p></div><div className="rounded border border-zinc-800 p-2"><p className="text-zinc-500">Shots / takes</p><p className="text-sm text-white">{m.shots?.total ?? 0} shots</p><p className="text-[10px] text-zinc-500">{m.images?.keyframe ?? 0} keyframes ? {m.versions ?? 0} versions</p></div><div className="rounded border border-zinc-800 p-2"><p className="text-zinc-500">Cost / artifacts</p><p className="text-sm text-white">${Number(m.estimatedCostUsd ?? 0).toFixed(2)}</p><p className="text-[10px] text-zinc-500">{m.artifacts ?? 0} artifacts</p></div></div>{Object.keys(failures).length > 0 && <p className="text-[11px] text-amber-300">QA failures by category: {Object.entries(failures).map(([k,v]) => `${k}: ${v}`).join(" ? ")}</p>}<details><summary className="cursor-pointer text-[10px] text-zinc-500">Raw metrics JSON</summary><pre className="mt-2 max-h-56 overflow-auto rounded border border-zinc-800 bg-black/30 p-2 text-[10px] text-zinc-400">{JSON.stringify(metrics, null, 2)}</pre></details></div>; })()}
      {versions.length > 0 && <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">Episode versions</p>
        {versions.map((version) => <div key={version.id} className="flex flex-wrap items-center gap-2 rounded border border-zinc-800 bg-black/20 p-2">
          <span className="text-zinc-200">Episode {version.episodeNumber} · v{version.versionNumber}</span>
          <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-400">{version.source.toLowerCase().replaceAll("_", " ")}</span>
          <span className="text-[10px] text-zinc-500">{new Date(version.createdAt).toLocaleString()}</span>
          {version.note && <span className="max-w-64 truncate text-[10px] text-zinc-500">{version.note}</span>}
          <button type="button" disabled={busy !== null} onClick={() => void run(`apply-version:${version.id}`, () => applyAiFilmEpisodeVersionAction({ episodeId: version.episodeId, versionId: version.id }), `Episode ${version.episodeNumber} version ${version.versionNumber} applied.`)} className="ml-auto rounded border border-amber-700 px-2 py-1 text-[10px] text-amber-200 disabled:opacity-40">Apply &amp; re-finish audio</button>
        </div>)}
      </div>}
      {loaded && <div className="max-h-72 overflow-y-auto">
        {artifacts.length === 0 ? <p className="text-zinc-500">No artifacts recorded yet.</p> : <div className="grid gap-2 sm:grid-cols-2">{artifacts.map((artifact) => {
          const isImage = (artifact.contentType ?? "").startsWith("image/");
          const isVideo = (artifact.contentType ?? "").startsWith("video/");
          const mediaUrl = artifact.storageKey ? `/api/admin/ai-film/artifacts/${artifact.id}/media` : null;
          return <div key={artifact.id} className="rounded border border-zinc-800 bg-black/20 p-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] text-sky-300">{artifact.kind}</span>
              <span className="min-w-0 flex-1 truncate text-zinc-300">{artifact.label}</span>
              {mediaUrl && <a href={mediaUrl} target="_blank" rel="noreferrer" className="text-[10px] text-sky-300 hover:text-sky-200">Open</a>}
            </div>
            <p className="mt-1 text-[10px] text-zinc-600">{new Date(artifact.createdAt).toLocaleString()}</p>
            {mediaUrl && isImage && <a href={mediaUrl} target="_blank" rel="noreferrer"><img src={mediaUrl} alt={artifact.label} loading="lazy" className="mt-2 aspect-video w-full rounded border border-zinc-800 bg-black object-cover" /></a>}
            {mediaUrl && isVideo && <video controls preload="metadata" src={mediaUrl} className="mt-2 aspect-video w-full rounded border border-zinc-800 bg-black" />}
          </div>;
        })}</div>}
      </div>}
    </div>
  </details>;
}


function formatSnapshotValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function diffSnapshotObjects(before: unknown, after: unknown, prefix = ""): string[] {
  const b = before && typeof before === "object" && !Array.isArray(before) ? before as Record<string, unknown> : {};
  const a = after && typeof after === "object" && !Array.isArray(after) ? after as Record<string, unknown> : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
  const changes: string[] = [];
  for (const key of keys) {
    const bv = b[key]; const av = a[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (bv && typeof bv === "object" && !Array.isArray(bv) && av && typeof av === "object" && !Array.isArray(av)) {
      changes.push(...diffSnapshotObjects(bv, av, path));
      continue;
    }
    const bs = formatSnapshotValue(bv); const as = formatSnapshotValue(av);
    if (bs !== as) changes.push(`${path}: ${bs || "(none)"} -> ${as || "(none)"}`);
  }
  return changes;
}

function ShotInspectorPanel({ shot, episode, scene, previousShot }: { shot: any; episode: any; scene: any; previousShot: any | null }) {
  const snapshot = shot?.stateSnapshot ?? null;
  const previousSnapshot = previousShot?.stateSnapshot ?? null;
  const changes = snapshot && previousSnapshot ? diffSnapshotObjects(previousSnapshot, snapshot) : [];
  const refs = Array.isArray((shot as any).referenceAssetIds) ? (shot as any).referenceAssetIds : [];
  const keyframeUrl = shot?.keyframeAssetId ? `/api/admin/ai-film/keyframes/${shot.keyframeAssetId}/media` : null;
  return <details className="mt-2 rounded border border-zinc-800 bg-black/20 p-2 text-xs">
    <summary className="cursor-pointer text-zinc-400">Inspector (prompt, refs, keyframe, continuity)</summary>
    <div className="mt-2 space-y-2">
      <div className="rounded border border-zinc-800 p-2"><p className="text-[10px] uppercase tracking-wide text-zinc-500">Prompt</p><p className="mt-1 whitespace-pre-wrap text-zinc-300">{shot.prompt}</p>{shot.cameraDirection && <p className="mt-1 text-zinc-500">Camera: {shot.cameraDirection}</p>}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded border border-zinc-800 p-2"><p className="text-[10px] uppercase tracking-wide text-zinc-500">Keyframe</p>{keyframeUrl ? <img src={keyframeUrl} alt="Keyframe" className="mt-1 aspect-video w-full rounded border border-zinc-800 object-cover" /> : <p className="mt-1 text-amber-300">Missing keyframe (generation should wait for keyframe when queued).</p>}</div>
        <div className="rounded border border-zinc-800 p-2"><p className="text-[10px] uppercase tracking-wide text-zinc-500">Reference inputs</p>{refs.length ? <ul className="mt-1 space-y-1 text-zinc-300">{refs.map((ref: string) => <li key={ref} className="truncate">{ref}</li>)}</ul> : <p className="mt-1 text-amber-300">No reference IDs attached to this shot.</p>}{shot.selectedOutputKey && <p className="mt-2 text-emerald-300">Selected take: {shot.selectedOutputKey.split("/").pop()}</p>}</div>
      </div>
      <div className="rounded border border-zinc-800 p-2"><p className="text-[10px] uppercase tracking-wide text-zinc-500">Shot-to-shot continuity diff</p>{!snapshot ? <p className="mt-1 text-zinc-500">No state snapshot stored for this shot yet (re-plan scene to capture).</p> : !previousSnapshot ? <p className="mt-1 text-zinc-500">No previous shot snapshot to compare.</p> : changes.length === 0 ? <p className="mt-1 text-emerald-300">No state changes detected from previous shot.</p> : <ul className="mt-1 max-h-40 overflow-auto space-y-1 text-amber-200">{changes.slice(0, 30).map((change) => <li key={change}>{change}</li>)}</ul>}</div>
      {snapshot && <details className="rounded border border-zinc-800 p-2"><summary className="cursor-pointer text-[10px] uppercase tracking-wide text-zinc-500">Current state snapshot</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[10px] text-zinc-400">{JSON.stringify(snapshot, null, 2)}</pre></details>}
    </div>
  </details>;
}

function RegenReasonButtons({ shotId, busy, run }: { shotId: string; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const reasons = [
    ["identity", "Identity drift"],
    ["camera", "Camera drift"],
    ["pacing", "Pacing issue"],
    ["acting", "Acting/performance"],
  ] as const;
  return <div className="mt-2 flex flex-wrap gap-1">
    {reasons.map(([key, label]) => <button key={key} type="button" disabled={busy !== null} onClick={() => void run(`regen-reason:${shotId}:${key}`, () => reviewAiFilmShotAction({ shotId, decision: "REJECT", note: `Regenerate: ${label.toLowerCase()}` }), `Shot queued for regeneration (${label}).`)} className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 disabled:opacity-40">{label}</button>)}
  </div>;
}
function PublishReadinessPanel({ episode, project, busy, run }: { episode: Episode; project: Project; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const activeTasks = episode.productionJobs.filter((job) => job.status === "QUEUED" || job.status === "PROCESSING").map((job) => job.task);
  const readiness = computeAiFilmEpisodePublishReadiness({
    project: {
      approvedStoryAt: project.approvedStoryAt,
      characters: project.characters,
      locations: project.locations,
      props: project.props,
    },
    episode,
    voiceRecords: project.voiceRecords,
    activeTasks,
  });
  const fixableCount = readiness.fixableActions.length;
  const statusClass = readiness.status === "DONE"
    ? "border-emerald-800 bg-emerald-950/30 text-emerald-200"
    : readiness.status === "READY"
      ? "border-sky-800 bg-sky-950/30 text-sky-200"
      : readiness.status === "IN_PROGRESS"
        ? "border-amber-800 bg-amber-950/25 text-amber-200"
        : "border-red-900 bg-red-950/25 text-red-200";
  const budgetStatus = episode.budget?.status ?? "OK";
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-zinc-800 bg-black/20 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">Publish readiness · one-click fix preset</p>
          <p className="mt-1 text-[11px] text-zinc-400">Checks references, keyframes, voice consent, shot approvals, assembly, audio QC, subtitles, and delivery. Automatic fixes never approve shots, bypass QA, or approve an episode.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300">Budget: {budgetStatus}</span>
          <span className={`rounded-full border px-2 py-1 text-[10px] ${statusClass}`}>{readiness.status.replace("_", " ")}</span>
          {fixableCount > 0 && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void run(`fix-publish:${episode.id}`, () => fixAiFilmEpisodeForPublishAction({ episodeId: episode.id }), `Episode ${episode.episodeNumber} safe publish fixes queued.`)}
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-semibold text-black disabled:opacity-40"
            >
              {busy === `fix-publish:${episode.id}` ? "Fixing…" : `Fix for publish (${fixableCount})`}
            </button>
          )}
        </div>
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {readiness.steps.map((step) => (
          <div key={step.key} className={`rounded border p-2 text-[11px] ${step.status === "DONE" ? "border-emerald-900/60 bg-emerald-950/15 text-emerald-200" : step.status === "TODO" ? "border-amber-900/60 bg-amber-950/15 text-amber-100" : "border-zinc-800 bg-zinc-950/40 text-zinc-400"}`}>
            <p className="font-medium">{step.status === "DONE" ? "✓" : step.status === "TODO" ? "○" : "■"} {step.label}</p>
            <p className="mt-0.5 text-[10px] opacity-80">{step.detail}</p>
          </div>
        ))}
      </div>
      {readiness.blockers.length > 0 && readiness.status !== "IN_PROGRESS" && (
        <details className="rounded border border-zinc-800 p-2 text-[10px] text-zinc-400">
          <summary className="cursor-pointer">Blocking/gated steps ({readiness.blockers.length})</summary>
          <ul className="mt-1 space-y-1">{readiness.blockers.map((blocker) => <li key={blocker}>• {blocker}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function FilmStudioWorkspace({ projects, selectedProject, referencePhotos, form, setForm, loading, busy, error, notice, onRefresh, onNewProject, onCreate, onSelectProject, onExtractStoryDocument, onDeleteProject, run }: FilmStudioWorkspaceProps) {
  const episodes = selectedProject?.episodes ?? [];
  const preservingSource = selectedProject?.sourceMaterialMode === "EXISTING_MATERIAL";
  const shots = episodes.flatMap((episode) => episode.scenes.flatMap((scene) => scene.shots.map((shot) => ({ shot, episode, scene }))));
  const reviewShots = shots.filter(({ shot }) => shot.status === "REVIEW");
  const activeJobs = episodes.flatMap((episode) => episode.productionJobs).filter((job) => job.status === "QUEUED" || job.status === "PROCESSING");
  const activeShotGeneration = episodes.some((episode) => episode.productionJobs.some((job) =>
    (job.task === "SHOT_VIDEO" || job.task === "PROCEDURAL_SCENE") && (job.status === "QUEUED" || job.status === "PROCESSING")
  ));
  const approvedEpisodes = episodes.filter((episode) => episode.status === "APPROVED").length;
  const readyEpisodes = episodes.filter((episode) => episode.deliveryReadyAt && episode.deliveryOutputKey).length;
  const generatedEpisodes = episodes.filter((episode) => Boolean(episode.outputKey || episode.rawOutputKey || episode.deliveryOutputKey));
  const failedJobs = episodes.flatMap((episode) => episode.productionJobs).filter((job) => job.status === "FAILED");
  const missingKeyframeCount = shots.filter(({ shot }) => !shot.keyframeAssetId && ["PLANNED","QUEUED","GENERATING","REVIEW","FAILED"].includes(shot.status)).length;
  const missingRefCount = (selectedProject?.characters ?? []).filter((character: any) => {
    const ids = Array.isArray(character.referenceAssetIds) ? character.referenceAssetIds : [];
    return !(ids.some((v: any) => typeof v === "string" && v.length > 0) || character.lockedReferenceAssetId);
  }).length;
  const storyJob = selectedProject?.productionJobs[0];
  const storyJobActive = storyJob?.status === "QUEUED" || storyJob?.status === "PROCESSING";
  const storyJobStopped = storyJob?.status === "FAILED" || storyJob?.status === "CANCELLED";
  const [view, setView] = useState<StudioView>("home");
  const openView = (next: StudioView) => { setView(next); };
  const openProject = (projectId: string) => {
    const next = projects.find((project) => project.id === projectId);
    onSelectProject(projectId);
    if (!next) { setView("story"); return; }
    const nextReviewShots = next.episodes.flatMap((episode) => episode.scenes.flatMap((scene) => scene.shots)).filter((shot) => shot.status === "REVIEW");
    setView(!next.storyBible || !next.approvedStoryAt ? "story" : nextReviewShots.length > 0 ? "review" : next.finalOutputKey ? "publish" : "episodes");
  };
  const update = (values: Partial<typeof initialForm>) => setForm({ ...form, ...values });
  const [catalogSlug, setCatalogSlug] = useState("");
  const [catalogSynopsis, setCatalogSynopsis] = useState("");
  const [catalogStatus, setCatalogStatus] = useState<"PRIVATE" | "UPCOMING" | "PUBLISHED" | "ARCHIVED">("PRIVATE");
  useEffect(() => {
    if (!selectedProject) return;
    setCatalogSlug(selectedProject.publicSlug ?? `${selectedProject.title}-${selectedProject.id.slice(-6)}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 110));
    setCatalogSynopsis(selectedProject.publicSynopsis ?? selectedProject.premise ?? `An original Muzuka production: ${selectedProject.title}.`);
    setCatalogStatus((selectedProject.publicStatus as "PRIVATE" | "UPCOMING" | "PUBLISHED" | "ARCHIVED") ?? "PRIVATE");
  }, [selectedProject?.id]);
  const saveCatalog = async () => {
    if (!selectedProject) return;
    await run(`catalog:${selectedProject.id}`, () => publishAiFilmCatalogAction({ projectId: selectedProject.id, slug: catalogSlug, synopsis: catalogSynopsis, status: catalogStatus }), "Movie page settings saved.");
  };
  const renderMovieGrid = (mode: "home" | "library") => (
    <section className={`ai-film-library-panel ai-film-library-${mode}`}>
      <div className="ai-film-panel-head">
        <div><p className="ai-film-eyebrow">{mode === "home" ? "Your studio" : "Film library"}</p><h2>{mode === "home" ? "Your films" : "All films"}</h2></div>
        <span className="ai-film-count">{projects.length}</span>
      </div>
      {projects.length === 0 ? (
        <div className="ai-film-empty"><strong>No films yet</strong><p>Use the form above to start your first production.</p></div>
      ) : (
        <div className="ai-film-card-grid">
          {projects.map((project) => {
            const projectShots = project.episodes.flatMap((episode) => episode.scenes.flatMap((scene) => scene.shots));
            return (
              <article key={project.id} className={`ai-film-card ${project.id === selectedProject?.id ? "is-selected" : ""}`}>
                <button type="button" onClick={() => openProject(project.id)} className="ai-film-card-main">
                  <span className="ai-film-card-poster" aria-hidden="true">{project.title.slice(0, 2).toUpperCase()}</span>
                  <span className="ai-film-card-body">
                    <span className="ai-film-card-genre">{project.genre ?? "Original film"}</span>
                    <strong>{project.title}</strong>
                    <small>{project.episodes.length} episodes · {projectShots.length} shots · {project.characters.length} characters</small>
                    <em>{project.status.toLowerCase().replaceAll("_", " ")}</em>
                  </span>
                </button>
                {mode === "library" && <button type="button" disabled={busy !== null} onClick={() => onDeleteProject(project)} aria-label={`Delete ${project.title}`} className="ai-film-card-delete">{busy === `delete-project:${project.id}` ? "…" : "Delete"}</button>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );

  return <main className="ai-film-studio min-h-dvh text-zinc-100" data-view={view}>
    <div className="ai-film-aurora" aria-hidden="true" />
    <div className="ai-film-grain" aria-hidden="true" />

    <div className="ai-film-app" style={{ gridTemplateColumns: "232px minmax(0, 1fr)" }}>
      <aside className="ai-film-rail is-open" aria-label="Studio navigation">
        <div className="ai-film-rail-brand">
          <span className="ai-film-mark">MG</span>
          <span className="ai-film-brandtext">AI FILM STUDIO<span>Muzuka cinema</span></span>
        </div>
        <nav className="ai-film-rail-nav">
          <p className="ai-film-rail-label">Studio</p>
          <button type="button" className={`ai-film-rail-item ${view === "home" ? "is-active" : ""}`} onClick={() => openView("home")}>
            <House className="ai-film-rail-icon" /><span>Home</span>
          </button>
          <button type="button" className={`ai-film-rail-item ${view === "library" ? "is-active" : ""}`} onClick={() => openView("library")}>
            <Film className="ai-film-rail-icon" /><span>Films</span><em className="ai-film-rail-badge">{projects.length}</em>
          </button>
          {selectedProject && (
            <>
              <p className="ai-film-rail-label ai-film-rail-project" title={selectedProject.title}>{selectedProject.title}</p>
              {([
                ["story", "Story", BookOpen, Boolean(selectedProject.approvedStoryAt)],
                ["cast", "Cast", Users, Boolean(selectedProject.approvedStoryAt)],
                ["episodes", "Episodes", Layers, episodes.length > 0 && episodes.every((episode) => episode.status === "APPROVED")],
                ["review", "Review", CirclePlay, reviewShots.length === 0 && generatedEpisodes.length > 0],
                ["publish", "Publish", Globe, Boolean(selectedProject.finalOutputKey) || selectedProject.publicStatus === "PUBLISHED"],
                ["advanced", "Advanced", Settings, false],
              ] as const).map(([id, label, Icon, done]) => (
                <button key={id} type="button" className={`ai-film-rail-item ${view === id ? "is-active" : ""}`} onClick={() => openView(id)}>
                  <Icon className="ai-film-rail-icon" /><span>{label}</span>
                  {id === "review" && reviewShots.length > 0 ? <em className="ai-film-rail-badge is-alert">{reviewShots.length}</em> : done ? <em className="ai-film-rail-badge is-done">✓</em> : null}
                </button>
              ))}
            </>
          )}
        </nav>
        <div className="ai-film-rail-foot">
          <button type="button" className="ai-film-rail-new" onClick={() => { onNewProject(); setView("home"); }}><Plus className="h-4 w-4" /> New movie</button>
          <p>{projects.length} film{projects.length === 1 ? "" : "s"} · {approvedEpisodes} approved</p>
        </div>
      </aside>
      <div className="ai-film-shell">
        <header className="ai-film-topbar">
          <button type="button" className="ai-film-mobile-btn" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <div className="ai-film-crumb">
            <span className="ai-film-eyebrow">AI Film Studio</span>
            <strong>{view === "home" ? "Home" : view === "library" ? "Films" : selectedProject ? selectedProject.title : "Home"}</strong>
          </div>
          {selectedProject && view !== "home" && view !== "library" && (
            <label className="ai-film-project-pick">
              <span className="sr-only">Switch film</span>
              <select value={selectedProject.id} onChange={(event) => openProject(event.target.value)}>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
              </select>
            </label>
          )}
          <div className="ai-film-topbar-actions">
            <button type="button" className="ai-film-btn ai-film-btn-primary" onClick={() => { onNewProject(); setView("home"); }}><Plus className="h-4 w-4" /> New movie</button>
            {selectedProject && view !== "home" && view !== "library" ? <button type="button" disabled={busy !== null} onClick={() => onDeleteProject(selectedProject)} className="ai-film-btn ai-film-btn-ghost ai-film-btn-danger">{busy === `delete-project:${selectedProject.id}` ? "Deleting…" : "Delete"}</button> : null}
            {failedJobs[0] && <button type="button" disabled={busy !== null} onClick={() => void run(`retry-job:${failedJobs[0]!.id}`, () => controlAiFilmProductionJobAction({ jobId: failedJobs[0]!.id, action: "RETRY" }), "The failed agent job was queued again.")} className="ai-film-btn ai-film-btn-danger">Retry agent</button>}
            <button type="button" onClick={onRefresh} disabled={loading} className="ai-film-btn ai-film-btn-ghost"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> {loading ? "Syncing" : "Refresh"}</button>
          </div>
        </header>
        <div className="ai-film-content">
          {view === "home" && (
            <section className="ai-film-hero ai-film-hero-home">
              <p className="ai-film-eyebrow"><Sparkles className="h-3.5 w-3.5" /> AI Director &amp; Production Team</p>
              <h1>Turn an idea into a finished film.</h1>
              <p>Describe the story once. Studio agents write the script, design every shot, generate the video, add sound and subtitles, then deliver a finished film for your approval.</p>
              <div className="ai-film-hero-meta">
                <span><strong>{projects.length}</strong> films</span>
                <span><strong>{selectedProject?.episodes.length ?? 0}</strong> episodes</span>
                <span><strong>{selectedProject?.characters.length ?? 0}</strong> characters</span>
                <span><strong>{approvedEpisodes}</strong> approved</span>
              </div>
            </section>
          )}
          {(error || notice) && <div role={error ? "alert" : "status"} className={`ai-film-alert ${error ? "is-error" : "is-ok"}`}>{error ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}<span>{error ?? notice}</span></div>}
          <FilmWorkerHealthPanel />
          {selectedProject && view === "story" && !selectedProject.storyBible && null}
          {selectedProject && view === "cast" && (!selectedProject.approvedStoryAt || (selectedProject.characters.length === 0 && (selectedProject.locations ?? []).length === 0 && (selectedProject.props ?? []).length === 0)) && <section className="ai-film-empty ai-film-viewnote"><strong>Cast and references are locked</strong><p>Approve the story plan first. Then the cast, locations, and props appear here.</p></section>}
          {selectedProject && view === "episodes" && episodes.length === 0 && <section className="ai-film-empty ai-film-viewnote"><strong>No episodes yet</strong><p>Approve the story plan, then create the first episode in Episode progress.</p></section>}
          {selectedProject && view === "review" && !selectedProject.approvedStoryAt && <section className="ai-film-empty ai-film-viewnote"><strong>Nothing to review yet</strong><p>Approve the story plan first. Generated scenes will appear here for review.</p></section>}
          <div className="ai-film-main space-y-5" style={{ display: view === "library" ? "none" : undefined }}>
            {view === "home" || !selectedProject ? <section className="ai-film-composer">
              <div className="ai-film-composer-head"><span className="ai-film-composer-badge"><Sparkles className="h-3 w-3" /> New production</span><h2>Describe your film.</h2><p>Start with only a title or idea, or import an existing story and screenplay. Your production runs in the background.</p></div>
              <div className="ai-film-docbox space-y-3">
                <div><label className="block text-xs font-medium text-sky-100">Existing story / treatment documents</label><p className="mt-1 text-[11px] leading-5 text-zinc-400">Select up to 5 .txt, .md, .docx, or .pdf files at once (4 MB total and 80,000 extracted characters). The extracted text is kept as source material.</p><input type="file" multiple accept=".txt,.md,.markdown,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy !== null} onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) onExtractStoryDocument(files, "story"); event.target.value = ""; }} className="mt-2 block max-w-full text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-amber-500 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-black disabled:opacity-40" /></div>
                <div><label className="block text-xs font-medium text-sky-100">Existing screenplay documents</label><p className="mt-1 text-[11px] leading-5 text-zinc-400">Upload multiple screenplay files separately so scenes and dialogue are imported without rewriting. Include “Episode 1”, “Episode 2”, etc. in filenames to assign scripts to episodes.</p><input type="file" multiple accept=".txt,.md,.markdown,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy !== null} onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) onExtractStoryDocument(files, "script"); event.target.value = ""; }} className="mt-2 block max-w-full text-xs text-zinc-300 file:mr-3 file:rounded file:bg-amber-500 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-black disabled:opacity-40" /></div>
                {busy === "extract-document" && <span className="text-xs text-sky-300">Reading and preserving source documents…</span>}
              </div>
              <div className="mt-5 space-y-4">
                <label className="block text-sm text-zinc-300">Movie title<input value={form.title} onChange={(event) => update({ title: event.target.value })} placeholder="The Last Horizon" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white" /></label>
                <label className="block text-sm text-zinc-300">Starting material<select value={form.sourceMaterialMode} onChange={(event) => update({ sourceMaterialMode: event.target.value as "IDEA" | "EXISTING_MATERIAL" })} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white"><option value="IDEA">I have only a title or idea</option><option value="EXISTING_MATERIAL">Preserve my existing story / screenplay</option></select></label>
                <label className="block text-sm text-zinc-300">Story idea or premise <span className="text-xs text-zinc-500">(optional)</span><textarea value={form.premise} onChange={(event) => update({ premise: event.target.value })} placeholder="Optional. The story agent can develop an idea from the title." className="mt-1 min-h-32 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white" /></label>
                <label className="block text-sm text-zinc-300">Creative direction <span className="text-xs text-zinc-500">(optional)</span><textarea value={form.creativeBrief} onChange={(event) => update({ creativeBrief: event.target.value })} placeholder="Visual style, tone, audience, language, or production constraints." className="mt-1 min-h-24 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white" /></label>
                <details className="ai-film-options"><summary>Review imported text and production settings</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3"><label className="text-xs text-zinc-400">Genre<input value={form.genre} onChange={(event) => update({ genre: event.target.value })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white" /></label><label className="text-xs text-zinc-400">Total minutes<input type="number" value={form.targetRuntimeMinutes} onChange={(event) => update({ targetRuntimeMinutes: Number(event.target.value) })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white" /></label><label className="text-xs text-zinc-400">Episode minutes<select value={form.episodeTargetMinutes} onChange={(event) => update({ episodeTargetMinutes: Number(event.target.value) })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white">{[5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}</select></label><label className="text-xs text-zinc-400">Style preset<select value={form.stylePreset} onChange={(event) => update({ stylePreset: event.target.value })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white">{AI_FILM_STYLE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label><label className="text-xs text-zinc-400">Camera grammar<select value={form.cameraGrammarPreset} onChange={(event) => update({ cameraGrammarPreset: event.target.value })} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white">{AI_FILM_CAMERA_GRAMMAR_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label></div>
                  <label className="mt-3 block text-xs text-zinc-400">Existing story / treatment text<textarea value={form.sourceStory} onChange={(event) => update({ sourceStory: event.target.value })} maxLength={80000} placeholder="Preserved story source text" className="mt-1 min-h-24 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white" /></label>
                  <label className="mt-3 block text-xs text-zinc-400">Existing screenplay text<textarea value={form.sourceScript} onChange={(event) => update({ sourceScript: event.target.value })} maxLength={80000} placeholder="Preserved screenplay source text" className="mt-1 min-h-24 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-white" /></label>
                </details>
                <button type="button" onClick={async () => { const created = await onCreate(); if (created !== false) setView("story"); }} disabled={busy !== null} className="ai-film-cta">{busy === "create" ? "Creating movie…" : "Create movie"}</button>
              </div>
            </section> : <>
        <section className="ai-film-projecthero">
          <div className="min-w-0">
            <p className="ai-film-eyebrow">{selectedProject.genre ?? "Original film"}</p>
            <h2>{selectedProject.title}</h2>
            <p className="ai-film-premise">{selectedProject.premise}</p>
            <div className="ai-film-hero-meta">
              <span><strong>{selectedProject.episodes.length}</strong> episodes</span>
              <span><strong>{shots.length}</strong> shots</span>
              <span><strong>{selectedProject.characters.length}</strong> characters</span>
              <span><strong>{readyEpisodes}</strong> ready</span>
            </div>
            <label className="mt-4 block max-w-md text-xs text-zinc-300">
              Default shot generation
              <select
                value={selectedProject.videoGenerationMode}
                disabled={busy !== null || activeShotGeneration}
                onChange={(event) => {
                  const mode = event.target.value as "MINIMAX_M4" | "AI_VIDEO";
                  void run(
                    `video-mode:${selectedProject.id}`,
                    () => setAiFilmVideoGenerationModeAction({ projectId: selectedProject.id, mode }),
                    mode === "MINIMAX_M4"
                      ? "MiniMax M4 rough procedural previews are now selected for new shots."
                      : "Cinematic AI video (MiniMax H3 / configured film provider) is now the default for new shots.",
                  );
                }}
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white disabled:opacity-50"
              >
                <option value="AI_VIDEO">Cinematic AI video — MiniMax H3 / configured film provider (default)</option>
                <option value="MINIMAX_M4">MiniMax M4 — rough procedural Three.js preview only (opt-in)</option>
              </select>
              <span className="mt-1 block text-[11px] text-zinc-500">
                Cinematic mode uses your MiniMax API key for MiniMax-H3 video (or the configured fallback provider). Procedural preview is not final film quality. Applies to future shot jobs; running jobs must finish before switching.
              </span>
            </label>
          </div>
          <span className="ai-film-status-pill">{selectedProject.status.toLowerCase().replaceAll("_", " ")}</span>
        </section>
        {view === "story" && (!selectedProject.storyBible ? <section className="rounded-xl border border-violet-900/60 bg-violet-950/15 p-5"><h2 className="text-lg font-semibold text-white">{preservingSource ? "Step 1: Prepare a production plan from your source" : "Step 1: Let the story agent write the movie plan"}</h2><p className="mt-2 text-sm text-zinc-400">{preservingSource ? "The worker will organize your existing story into a production bible and import screenplay scenes verbatim. It will not replace your supplied screenplay or dialogue." : "The worker will develop characters, locations, an episode arc, and visual direction from your title and optional idea."}</p>{storyJobActive && <p className="mt-3 rounded-lg border border-sky-900/60 bg-sky-950/20 p-3 text-sm text-sky-200">{preservingSource ? "The worker is organizing your existing source material." : "The story agent is writing your movie plan now."} This page refreshes automatically while it works; you can leave and come back safely.</p>}{storyJobStopped && storyJob?.error && <p className="mt-3 rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-200">The story agent stopped: {storyJob.error}</p>}<div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={busy !== null || storyJobActive} onClick={() => void run(`story:${selectedProject.id}`, () => developAiFilmStoryAction(selectedProject.id), preservingSource ? "Production plan queued. Your supplied screenplay remains the source for scene coverage." : "Story agent started. You can leave this page while it writes the plan.")} className="rounded-lg bg-violet-500 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy === `story:${selectedProject.id}` ? "Starting story agent…" : storyJobActive ? (preservingSource ? "Organizing source…" : "Writing story…") : storyJobStopped ? (preservingSource ? "Retry production plan" : "Retry story plan") : (preservingSource ? "Build production plan" : "Create story plan")}</button>{storyJobActive && storyJob && <button type="button" disabled={busy !== null} onClick={() => void run(`cancel-story:${selectedProject.id}`, () => controlAiFilmProductionJobAction({ jobId: storyJob.id, action: "CANCEL" }), "Story agent stopped. You can start it again.")} className="rounded-lg border border-red-700 px-4 py-3 text-xs font-semibold text-red-200">Stop story agent</button>}</div></section> : <section className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-white">{selectedProject.approvedStoryAt ? "Story approved" : "Step 2: Review the story plan"}</h2><p className="mt-1 text-sm text-zinc-400">{selectedProject.approvedStoryAt ? (preservingSource ? "Your source story and screenplay remain preserved. Imported scenes are queued for shot coverage as episodes move into production." : "The story is approved. Create one episode at a time in Episode progress; nothing is generated until you choose an episode.") : "Read the logline and story direction. Approve it to unlock episode creation."}</p></div>{selectedProject.storyBible && !selectedProject.approvedStoryAt ? <button type="button" disabled={busy !== null} onClick={() => void run(`approve:${selectedProject.id}`, () => approveAiFilmStoryAction(selectedProject.id), preservingSource ? "Story approved. Imported screenplay scene coverage is starting in the background." : "Story approved. Choose one episode to create in Episode progress.")} className="rounded-lg bg-emerald-500 px-4 py-3 text-sm font-semibold text-black">{busy === `approve:${selectedProject.id}` ? "Approving…" : "Approve story"}</button> : null}</div><div className="mt-4"><StoryBible data={selectedProject.storyBible} approved={Boolean(selectedProject.approvedStoryAt)} projectId={selectedProject.id} busy={busy} run={run} /></div></section>)}
        {view === "cast" && selectedProject.approvedStoryAt && (selectedProject.characters.length > 0 || (selectedProject.locations ?? []).length > 0 || (selectedProject.props ?? []).length > 0) && <ContinuityReferencesPanel project={selectedProject} photos={referencePhotos} busy={busy} run={run} />}
        {view === "review" && selectedProject.approvedStoryAt && <section className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950/70 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-white">Step 3: Review the generated film</h2><p className="mt-1 text-sm text-zinc-400">The agents handle planning, generation, editing, audio, subtitles, and delivery. You only approve what is accurate.</p></div><span className="text-xs text-zinc-500">{approvedEpisodes}/{episodes.length} episodes approved · {readyEpisodes}/{episodes.length} delivery-ready</span></div>{activeJobs.length > 0 && <div className="rounded-lg border border-sky-900/60 bg-sky-950/20 p-4 text-sm text-sky-200">The studio is working in the background: {activeJobs[0]?.task.toLowerCase().replaceAll("_", " ")}. You can leave this page safely.</div>}{(missingRefCount > 0 || missingKeyframeCount > 0) && <div className="rounded-lg border border-amber-900/60 bg-amber-950/20 p-4 text-sm text-amber-200"><p className="font-medium">Generation gates</p><p className="mt-1 text-xs text-amber-100/80">{missingRefCount > 0 ? `${missingRefCount} character reference(s) missing/ unlocked. Shots may be blocked until references are attached/locked.` : "Character references look ready."}</p><p className="mt-1 text-xs text-amber-100/80">{missingKeyframeCount > 0 ? `${missingKeyframeCount} shot(s) missing keyframes. Queue keyframes before generation for best consistency.` : "Keyframes are present for active shots."}</p></div>}{reviewShots.length > 0 ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 w-full">{reviewShots.map(({ shot, episode, scene }) => <article key={shot.id} className="min-w-0 rounded-lg border border-amber-900/60 bg-amber-950/10 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-amber-300">Episode {episode.episodeNumber} · Scene {scene.sceneNumber} · Shot {shot.shotNumber}</p><p className="mt-1 text-sm text-zinc-300">{shot.prompt}</p></div><span className="rounded-full bg-amber-950 px-2 py-1 text-[10px] text-amber-200">Needs review</span></div><video controls preload="metadata" className="mt-3 aspect-video w-full rounded-lg bg-black" src={`/api/admin/ai-film/shots/${shot.id}/media`} /><div className="mt-2"><ShotTakesPanel shot={shot} episode={episode} busy={busy} run={run} /></div>
                <ShotInspectorPanel shot={shot} episode={episode} scene={scene} previousShot={(scene.shots ?? []).filter((s: any) => (s.shotNumber ?? 0) < (shot.shotNumber ?? 0)).sort((a: any,b: any) => (b.shotNumber ?? 0) - (a.shotNumber ?? 0))[0] ?? null} />
                {!shot.keyframeAssetId && <p className="mt-2 rounded border border-amber-800 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200">No keyframe attached. Queue/regenerate keyframe before relying on generation quality.</p>}
                <RegenReasonButtons shotId={shot.id} busy={busy} run={run} />
                <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy !== null} onClick={async () => { const r = await previewAiFilmShotQaAction(shot.id); if (!r.success) { window.alert(r.error); return; } const issues = r.qa.issues ?? []; window.alert(r.qa.pass ? "Shot QA passed." : issues.map((i: { severity: string; category?: string; message: string }) => `[${i.severity}${i.category ? " " + i.category : ""}] ${i.message}`).join("\n")); }} className="rounded-lg border border-sky-700 px-4 py-2 text-xs text-sky-200">QA check</button><button type="button" disabled={busy !== null} onClick={() => void run(`approve-shot:${shot.id}`, () => reviewAiFilmShotAction({ shotId: shot.id, decision: "APPROVE" }), "Shot approved. The agents will continue production.")} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-black">Approve scene</button><button type="button" disabled={busy !== null} onClick={() => void run(`reject-shot:${shot.id}`, () => reviewAiFilmShotAction({ shotId: shot.id, decision: "REJECT" }), "Shot returned to the agents for another take.")} className="rounded-lg border border-zinc-700 px-4 py-2 text-xs text-zinc-300">Request another take</button></div></article>)}</div> : <p className="rounded-lg border border-zinc-800 p-4 text-sm text-zinc-500">No scene needs your review right now. The agents are either producing the next scene or preparing the final delivery.</p>}{episodes.filter((episode) => episode.status === "DELIVERY_REVIEW" && episode.deliveryOutputKey).map((episode) => <article key={episode.id} className="rounded-lg border border-emerald-900/60 bg-emerald-950/10 p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-emerald-300">Episode {episode.episodeNumber} ready</p><h3 className="mt-1 font-medium text-white">{episode.title}</h3></div><button type="button" disabled={busy !== null} onClick={() => void run(`approve-episode:${episode.id}`, () => approveAiFilmEpisodeAction(episode.id), "Episode approved and published to the movie page.")} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-black">Approve episode</button></div><video controls preload="metadata" className="mt-3 aspect-video w-full rounded-lg bg-black" src={`/api/admin/ai-film/episodes/${episode.id}/media`} /></article>)}</section>}
        {view === "episodes" && selectedProject.approvedStoryAt && episodes.length > 0 && <section className="rounded-xl border border-sky-900/60 bg-sky-950/10 p-5"><div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-white">Episode progress</h2><p className="mt-1 text-xs text-zinc-400">{preservingSource ? "Imported screenplay scenes and dialogue are preserved. Shot coverage is queued in episode order; review and approve each episode before moving on." : "Episodes are generated in order, one at a time. Play the generated video, approve it, then publish it and start the next episode."}</p></div><span className="text-xs text-zinc-500">{generatedEpisodes.length}/{episodes.length} with video</span></div><div className="mt-4 space-y-3">{episodes.map((episode, index) => { const latestJob = episode.productionJobs[0]; const hasVideo = Boolean(episode.outputKey || episode.rawOutputKey || episode.deliveryOutputKey); const canApprove = (episode.status === "DELIVERY_REVIEW" || (episode.status !== "APPROVED" && Boolean(episode.deliveryOutputKey))) && Boolean(episode.deliveryOutputKey); const planningJob = episode.productionJobs.find((job) => job.task === "EPISODE_BREAKDOWN"); const planningActive = planningJob?.status === "QUEUED" || planningJob?.status === "PROCESSING"; const episodeActive = episode.productionJobs.some((job) => job.status === "QUEUED" || job.status === "PROCESSING"); const planningFailed = planningJob?.status === "FAILED"; const episodeNeedsCreate = !episodeActive && (episode.scenes.length === 0 || episode.status === "FAILED" || planningFailed || planningJob?.status === "CANCELLED"); const nextEpisode = episodes[index + 1]; const nextNeedsCreate = nextEpisode ? !nextEpisode.productionJobs.some((job) => job.status === "QUEUED" || job.status === "PROCESSING") && nextEpisode.scenes.length === 0 && nextEpisode.status !== "APPROVED" : false; const isPublic = episode.publicStatus === "PUBLISHED"; const publicBlocked = episode.status !== "APPROVED" || !episode.deliveryOutputKey; return <article key={episode.id} className={`rounded-lg border p-4 ${hasVideo ? "border-emerald-900/60 bg-emerald-950/10" : "border-zinc-800 bg-black/20"}`}><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-amber-300">Episode {episode.episodeNumber}</p><h3 className="mt-1 font-medium text-white">{episode.title}</h3><p className="mt-1 text-xs text-zinc-500">{episode.status.toLowerCase().replaceAll("_", " ")}{latestJob ? ` · ${latestJob.task.toLowerCase().replaceAll("_", " ")} ${latestJob.status.toLowerCase()}` : ""} · {isPublic ? "public" : "private"}</p></div><div className="flex flex-wrap gap-2">{episodeNeedsCreate && <button type="button" disabled={busy !== null || planningActive} onClick={() => planningFailed ? void run(`retry-episode:${episode.id}`, () => controlAiFilmProductionJobAction({ jobId: planningJob!.id, action: "RETRY" }), `Episode ${episode.episodeNumber} retry started.`) : void run(`create-episode:${episode.id}`, () => developAiFilmEpisodeAction({ projectId: selectedProject.id, episodeId: episode.id }), `Episode ${episode.episodeNumber} creation started.`)} className="rounded-lg border border-sky-700 px-3 py-2 text-xs font-semibold text-sky-200">{planningActive ? "Creating…" : episodeNeedsCreate && (planningFailed || episode.status === "FAILED" || planningJob?.status === "CANCELLED") ? "Retry episode" : "Create episode"}</button>}{canApprove && <button type="button" disabled={busy !== null} onClick={() => void run(`approve-episode:${episode.id}`, async () => { const result = await approveAiFilmEpisodeAction(episode.id); if (result.success && nextEpisode && nextNeedsCreate) await developAiFilmEpisodeAction({ projectId: selectedProject.id, episodeId: nextEpisode.id }); return result; }, nextEpisode && nextNeedsCreate ? `Episode ${episode.episodeNumber} approved. Episode ${nextEpisode.episodeNumber} started.` : `Episode ${episode.episodeNumber} approved.`)} className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-black">Approve{nextEpisode && nextNeedsCreate ? " & start next" : ""}</button>}{hasVideo && <button type="button" disabled={busy !== null} onClick={() => void run(`public-episode:${episode.id}`, () => setAiFilmEpisodePublicStatusAction({ episodeId: episode.id, status: isPublic ? "PRIVATE" : "PUBLISHED", releaseAt: null }), isPublic ? `Episode ${episode.episodeNumber} is now private.` : `Episode ${episode.episodeNumber} is now public.`)} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${isPublic ? "border-zinc-700 text-zinc-300" : "border-emerald-700 text-emerald-200"}`}>{isPublic ? "Make private" : publicBlocked ? "Publish (needs approval)" : "Publish to public"}</button>}</div>{episodeActive && <button type="button" disabled={busy !== null} onClick={() => void run(`cancel-episode:${episode.id}`, () => cancelAiFilmEpisodeAction({ episodeId: episode.id }), `Episode ${episode.episodeNumber} stopped. You can create it again.`)} className="rounded-lg border border-red-700 px-3 py-2 text-xs font-semibold text-red-200">Stop episode</button>}</div><EpisodeProgressDetails episode={episode} /><PublishReadinessPanel episode={episode} project={selectedProject} busy={busy} run={run} /><EpisodeAgentRoom episode={episode} busy={busy} run={run} />{latestJob?.status === "FAILED" && latestJob.error && <div className="mt-3 space-y-2"><p className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-200">The episode agent stopped: {latestJob.error}</p><button type="button" disabled={busy !== null} onClick={() => void run(`retry-job:${latestJob.id}`, () => controlAiFilmProductionJobAction({ jobId: latestJob.id, action: "RETRY" }), "The failed agent job was queued again.")} className="rounded-lg border border-red-700 px-3 py-2 text-xs text-red-200">Retry agent job</button></div>}{hasVideo ? <><video controls preload="metadata" className="mt-3 aspect-video w-full rounded-lg bg-black" src={`/api/admin/ai-film/episodes/${episode.id}/media`} /><div className="mt-2 flex flex-wrap items-center gap-3 text-xs"><p className="text-emerald-300">Generated episode available for review.</p><a href={`/api/admin/ai-film/episodes/${episode.id}/media`} download className="text-sky-300 hover:text-sky-200">Download video</a>{selectedProject.publicSlug && isPublic && <a href={`/movies/${selectedProject.publicSlug}`} className="text-amber-300 hover:text-amber-200">Open public page</a>}</div></> : <p className="mt-3 rounded-lg border border-zinc-800 p-3 text-xs text-zinc-500">No episode video yet. The agents are still planning shots, generating footage, or waiting for the worker.</p>}</article>; })}</div></section>}
        {view === "publish" && <><section className="rounded-xl border border-violet-900/60 bg-violet-950/10 p-5"><h2 className="text-lg font-semibold text-white">Publish to Muzuka Movies</h2><p className="mt-1 text-sm text-zinc-400">Set the movie public page and then publish approved episodes. Viewers can watch and download published episodes on the public movie page.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="block text-xs text-zinc-400">Movie URL slug<input value={catalogSlug} onChange={(e) => setCatalogSlug(e.target.value)} placeholder="my-movie-title" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" /></label><label className="block text-xs text-zinc-400">Movie page status<select value={catalogStatus} onChange={(e) => setCatalogStatus(e.target.value as "PRIVATE" | "UPCOMING" | "PUBLISHED" | "ARCHIVED")} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"><option value="PRIVATE">Private</option><option value="UPCOMING">Upcoming</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></label></div><label className="mt-3 block text-xs text-zinc-400">Public synopsis<textarea value={catalogSynopsis} onChange={(e) => setCatalogSynopsis(e.target.value)} className="mt-1 min-h-20 w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" /></label><div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" disabled={busy !== null} onClick={() => void saveCatalog()} className="rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy === `catalog:${selectedProject.id}` ? "Saving…" : "Save movie page"}</button>{selectedProject.publicSlug && <a href={`/movies/${selectedProject.publicSlug}`} className="text-xs text-amber-300 hover:text-amber-200">Open public movie page</a>}</div></section>
        {selectedProject.finalOutputKey && <section className="rounded-xl border border-emerald-900/60 bg-emerald-950/10 p-5"><h2 className="text-lg font-semibold text-emerald-200">Step 4: Your movie is ready</h2><p className="mt-1 text-sm text-zinc-400">The finished film is available on the public Muzuka Movies page.</p><video controls preload="metadata" className="mt-4 aspect-video w-full rounded-lg bg-black" src={`/api/admin/ai-film/projects/${selectedProject.id}/media`} />{selectedProject.publicSlug && <a href={`/movies/${selectedProject.publicSlug}`} className="mt-4 inline-flex rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-black">Open public movie page</a>}</section>}</>}
        {view === "advanced" && <><ProductionInventoryPanel project={selectedProject} busy={busy} run={run} />
        <FilmBudgetControlsPanel
          projectId={selectedProject.id}
          budgetUsd={selectedProject.budgetUsd}
          episodeBudgetUsd={selectedProject.episodeBudgetUsd}
          maxTakesPerShot={selectedProject.maxTakesPerShot}
          maxJobAttempts={selectedProject.maxJobAttempts}
          allowedVideoProviders={selectedProject.allowedVideoProviders}
          budgetAlertPct={selectedProject.budgetAlertPct}
          budget={selectedProject.budget}
          episodes={selectedProject.episodes}
          disabled={busy !== null}
          onSaved={() => onRefresh()}
        />
        <details className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4"><summary className="cursor-pointer text-sm font-medium text-zinc-300">Advanced production details</summary><p className="mt-3 text-xs leading-5 text-zinc-500">Continuity graphs, provider routing, worker jobs, QC reports, delivery packages, and catalog metadata are handled by the studio agents. Open the detailed production dashboard only when you need diagnostics.</p>        </details>
        </>}
      </>}</div>
          {view === "home" && renderMovieGrid("home")}
          {view === "library" && renderMovieGrid("library")}
        </div>
      </div>
    </div>
  </main>;
}

type StoryBibleDraft = {
  logline?: string;
  themes?: string[];
  worldRules?: string[];
  visualLanguage?: string;
  audioLanguage?: string;
  storyArc?: { seasonObjective?: string; majorTurns?: string[]; endingPromise?: string };
  continuityLedger?: Array<{ id?: string; type?: string; title?: string; description?: string; episodeNumber?: number; paysOffEventId?: string }>;
  characters?: Array<{ name: string; role?: string; storyDescription?: string; visualDescription?: string; voiceDescription?: string; arc?: string[]; continuityState?: Record<string, unknown> }>;
  locations?: Array<{ name: string; description?: string; visualDescription?: string; continuityState?: Record<string, unknown> }>;
  props?: Array<{ name: string; description?: string; visualDescription?: string; continuityState?: Record<string, unknown> }>;
  episodes?: Array<{ episodeNumber: number; title?: string; synopsis?: string; hook?: string; cliffhanger?: string; callbackEventIds?: string[]; plantsEventIds?: string[]; continuityStart?: string; continuityEnd?: string; characterNames?: string[]; locationNames?: string[]; beginning?: string; middle?: string; ending?: string }>;
};

function StoryBible({ data, approved, projectId, busy, run }: { data: unknown; approved: boolean; projectId: string; busy: string | null; run: (key: string, operation: () => Promise<StudioActionResult>, successNotice: string) => Promise<StudioActionResult | undefined> }) {
  const source = data && typeof data === "object" ? data as StoryBibleDraft : {};
  const ledger = Array.isArray(source.continuityLedger) ? source.continuityLedger : [];
  const qa = validateAiFilmStoryBibleReferences(source);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<StoryBibleDraft>(() => JSON.parse(JSON.stringify(source)) as StoryBibleDraft);
  const [ledgerText, setLedgerText] = useState(() => JSON.stringify(ledger, null, 2));
  const [editError, setEditError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(JSON.parse(JSON.stringify(source)) as StoryBibleDraft);
    setLedgerText(JSON.stringify(Array.isArray(source.continuityLedger) ? source.continuityLedger : [], null, 2));
    setEditError(null);
  }, [data]);
  if (!data || typeof data !== "object") return null;
  const bible = source;
  const saveEdits = async () => {
    setEditError(null);
    let parsedLedger: unknown;
    try {
      parsedLedger = JSON.parse(ledgerText.trim() || "[]");
    } catch {
      setEditError("Continuity ledger must be valid JSON.");
      return;
    }
    if (!Array.isArray(parsedLedger)) {
      setEditError("Continuity ledger must be a JSON array of events.");
      return;
    }
    const result = await run(`edit-story:${projectId}`, () => updateAiFilmStoryBibleAction({ projectId, storyBible: { ...draft, continuityLedger: parsedLedger } }), "Story bible saved. Review and approve it again before creating episodes.");
    if (result?.success) setEditing(false);
  };
  const updateEpisode = (index: number, patch: Partial<NonNullable<StoryBibleDraft["episodes"]>[number]>) => setDraft((current) => ({ ...current, episodes: (current.episodes ?? []).map((episode, itemIndex) => itemIndex === index ? { ...episode, ...patch } : episode) }));
  const updateCharacter = (index: number, patch: Partial<NonNullable<StoryBibleDraft["characters"]>[number]>) => setDraft((current) => ({ ...current, characters: (current.characters ?? []).map((character, itemIndex) => itemIndex === index ? { ...character, ...patch } : character) }));
  const updateLocation = (index: number, patch: Partial<NonNullable<StoryBibleDraft["locations"]>[number]>) => setDraft((current) => ({ ...current, locations: (current.locations ?? []).map((location, itemIndex) => itemIndex === index ? { ...location, ...patch } : location) }));
  const updateProp = (index: number, patch: Partial<NonNullable<StoryBibleDraft["props"]>[number]>) => setDraft((current) => ({ ...current, props: (current.props ?? []).map((prop, itemIndex) => itemIndex === index ? { ...prop, ...patch } : prop) }));
  const field = "mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white";
  return <div className="space-y-3 rounded-lg border border-zinc-800 bg-black/20 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs uppercase tracking-wide text-zinc-500">Story logline</p><p className="mt-1 text-sm leading-relaxed text-zinc-200">{bible.logline}</p></div>
      <div className="flex items-center gap-2">
        <span className={`rounded-full px-2 py-1 text-[10px] ${approved ? "bg-emerald-950 text-emerald-300" : "bg-amber-950 text-amber-200"}`}>{approved ? "Approved" : "Needs review"}</span>
        {!editing && <button type="button" disabled={busy !== null} onClick={() => { setDraft(JSON.parse(JSON.stringify(source)) as StoryBibleDraft); setLedgerText(JSON.stringify(ledger, null, 2)); setEditing(true); }} className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 disabled:opacity-40">Edit bible</button>}
      </div>
    </div>
    {!editing ? <>
      {bible.themes?.length ? <p className="text-xs text-zinc-400"><span className="text-zinc-500">Themes: </span>{bible.themes.join(" / ")}</p> : null}
      {bible.visualLanguage && <p className="text-xs leading-relaxed text-zinc-400"><span className="text-zinc-500">Visual language: </span>{bible.visualLanguage}</p>}
      {bible.audioLanguage && <p className="text-xs leading-relaxed text-zinc-400"><span className="text-zinc-500">Sound: </span>{bible.audioLanguage}</p>}
      {bible.storyArc?.seasonObjective && <p className="text-xs leading-relaxed text-zinc-400"><span className="text-zinc-500">Season objective: </span>{bible.storyArc.seasonObjective}</p>}
      {bible.storyArc?.endingPromise && <p className="text-xs leading-relaxed text-zinc-400"><span className="text-zinc-500">Ending promise: </span>{bible.storyArc.endingPromise}</p>}
      {bible.worldRules?.length ? <ul className="list-inside list-disc space-y-1 text-xs text-zinc-500">{bible.worldRules.slice(0, 8).map((rule) => <li key={rule}>{rule}</li>)}</ul> : null}
    </> : <div className="space-y-3 rounded-md border border-sky-900/60 bg-sky-950/10 p-3 text-xs">
      <label className="block text-zinc-400">Logline<textarea value={draft.logline ?? ""} onChange={(event) => setDraft((current) => ({ ...current, logline: event.target.value }))} className={`${field} min-h-16`} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-zinc-400">Themes (one per line)<textarea value={(draft.themes ?? []).join("\n")} onChange={(event) => setDraft((current) => ({ ...current, themes: event.target.value.split("\n").map((value) => value.trim()).filter(Boolean) }))} className={`${field} min-h-16`} /></label>
        <label className="block text-zinc-400">World rules (one per line)<textarea value={(draft.worldRules ?? []).join("\n")} onChange={(event) => setDraft((current) => ({ ...current, worldRules: event.target.value.split("\n").map((value) => value.trim()).filter(Boolean) }))} className={`${field} min-h-16`} /></label>
      </div>
      <label className="block text-zinc-400">Visual language<textarea value={draft.visualLanguage ?? ""} onChange={(event) => setDraft((current) => ({ ...current, visualLanguage: event.target.value }))} className={`${field} min-h-16`} /></label>
      <label className="block text-zinc-400">Sound<textarea value={draft.audioLanguage ?? ""} onChange={(event) => setDraft((current) => ({ ...current, audioLanguage: event.target.value }))} className={`${field} min-h-12`} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-zinc-400">Season objective<textarea value={draft.storyArc?.seasonObjective ?? ""} onChange={(event) => setDraft((current) => ({ ...current, storyArc: { ...current.storyArc, seasonObjective: event.target.value } }))} className={`${field} min-h-16`} /></label>
        <label className="block text-zinc-400">Ending promise<textarea value={draft.storyArc?.endingPromise ?? ""} onChange={(event) => setDraft((current) => ({ ...current, storyArc: { ...current.storyArc, endingPromise: event.target.value } }))} className={`${field} min-h-16`} /></label>
      </div>
      <label className="block text-zinc-400">Major turns (one per line)<textarea value={(draft.storyArc?.majorTurns ?? []).join("\n")} onChange={(event) => setDraft((current) => ({ ...current, storyArc: { ...current.storyArc, majorTurns: event.target.value.split("\n").map((value) => value.trim()).filter(Boolean) } }))} className={`${field} min-h-16`} /></label>
      <div className="space-y-2">
        <p className="font-medium text-sky-100">Characters</p>
        {(draft.characters ?? []).map((character, index) => <details key={`${character.name}-${index}`} className="rounded border border-zinc-800 bg-black/20 p-2"><summary className="cursor-pointer text-zinc-300">{character.name}</summary><div className="mt-2 grid gap-2 sm:grid-cols-2"><label className="block text-zinc-500">Role<input value={character.role ?? ""} onChange={(event) => updateCharacter(index, { role: event.target.value })} className={field} /></label><label className="block text-zinc-500">Voice<input value={character.voiceDescription ?? ""} onChange={(event) => updateCharacter(index, { voiceDescription: event.target.value })} className={field} /></label><label className="block text-zinc-500 sm:col-span-2">Story description<textarea value={character.storyDescription ?? ""} onChange={(event) => updateCharacter(index, { storyDescription: event.target.value })} className={`${field} min-h-16`} /></label><label className="block text-zinc-500 sm:col-span-2">Visual description<textarea value={character.visualDescription ?? ""} onChange={(event) => updateCharacter(index, { visualDescription: event.target.value })} className={`${field} min-h-16`} /></label></div></details>)}
      </div>
      {(draft.locations ?? []).length > 0 && <div className="space-y-2">
        <p className="font-medium text-sky-100">Locations</p>
        {(draft.locations ?? []).map((location, index) => <details key={`${location.name}-${index}`} className="rounded border border-zinc-800 bg-black/20 p-2"><summary className="cursor-pointer text-zinc-300">{location.name}</summary><div className="mt-2 space-y-2"><label className="block text-zinc-500">Description<textarea value={location.description ?? ""} onChange={(event) => updateLocation(index, { description: event.target.value })} className={`${field} min-h-12`} /></label><label className="block text-zinc-500">Visual description<textarea value={location.visualDescription ?? ""} onChange={(event) => updateLocation(index, { visualDescription: event.target.value })} className={`${field} min-h-12`} /></label></div></details>)}
      </div>}
      {(draft.props ?? []).length > 0 && <div className="space-y-2">
        <p className="font-medium text-sky-100">Props</p>
        {(draft.props ?? []).map((prop, index) => <details key={`${prop.name}-${index}`} className="rounded border border-zinc-800 bg-black/20 p-2"><summary className="cursor-pointer text-zinc-300">{prop.name}</summary><div className="mt-2 space-y-2"><label className="block text-zinc-500">Description<textarea value={prop.description ?? ""} onChange={(event) => updateProp(index, { description: event.target.value })} className={`${field} min-h-12`} /></label><label className="block text-zinc-500">Visual description<textarea value={prop.visualDescription ?? ""} onChange={(event) => updateProp(index, { visualDescription: event.target.value })} className={`${field} min-h-12`} /></label></div></details>)}
      </div>}
      <div className="space-y-2">
        <p className="font-medium text-sky-100">Episode outline</p>
        {(draft.episodes ?? []).map((episode, index) => <details key={`ep-${episode.episodeNumber}`} className="rounded border border-zinc-800 bg-black/20 p-2"><summary className="cursor-pointer text-zinc-300">Episode {episode.episodeNumber} · {episode.title}</summary><div className="mt-2 space-y-2"><label className="block text-zinc-500">Title<input value={episode.title ?? ""} onChange={(event) => updateEpisode(index, { title: event.target.value })} className={field} /></label><label className="block text-zinc-500">Synopsis<textarea value={episode.synopsis ?? ""} onChange={(event) => updateEpisode(index, { synopsis: event.target.value })} className={`${field} min-h-20`} /></label><div className="grid gap-2 sm:grid-cols-2"><label className="block text-zinc-500">Hook<input value={episode.hook ?? ""} onChange={(event) => updateEpisode(index, { hook: event.target.value })} className={field} /></label><label className="block text-zinc-500">Cliffhanger<input value={episode.cliffhanger ?? ""} onChange={(event) => updateEpisode(index, { cliffhanger: event.target.value })} className={field} /></label><label className="block text-zinc-500">Callback event IDs (comma-separated)<input value={(episode.callbackEventIds ?? []).join(", ")} onChange={(event) => updateEpisode(index, { callbackEventIds: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} className={field} /></label><label className="block text-zinc-500">Plant event IDs (comma-separated)<input value={(episode.plantsEventIds ?? []).join(", ")} onChange={(event) => updateEpisode(index, { plantsEventIds: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} className={field} /></label><label className="block text-zinc-500">Continuity start<input value={episode.continuityStart ?? ""} onChange={(event) => updateEpisode(index, { continuityStart: event.target.value })} className={field} /></label><label className="block text-zinc-500">Continuity end<input value={episode.continuityEnd ?? ""} onChange={(event) => updateEpisode(index, { continuityEnd: event.target.value })} className={field} /></label></div></div></details>)}
      </div>
      <label className="block text-zinc-400">Continuity ledger JSON<textarea value={ledgerText} onChange={(event) => setLedgerText(event.target.value)} spellCheck={false} className={`${field} min-h-48 font-mono text-[10px]`} /><span className="mt-1 block text-[10px] text-zinc-500">Events use {"{ id, type, title, description, episodeNumber, paysOffEventId?, characterNames?, locationNames? }"}. Payoffs must link to a planted event.</span></label>
      {editError && <p role="alert" className="text-[11px] text-red-300">{editError}</p>}
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy !== null} onClick={() => void saveEdits()} className="rounded bg-emerald-500 px-3 py-1.5 text-[11px] font-semibold text-black disabled:opacity-40">{busy === `edit-story:${projectId}` ? "Saving…" : "Save story bible"}</button><button type="button" disabled={busy !== null} onClick={() => { setEditing(false); setEditError(null); }} className="rounded border border-zinc-700 px-3 py-1.5 text-[11px] text-zinc-300 disabled:opacity-40">Cancel</button></div>
      <p className="text-[10px] text-zinc-500">Saving resets story approval so you can review the changes before episode creation. The bible is locked once scene planning starts.</p>
    </div>}
    {(qa.errors.length > 0 || qa.warnings.length > 0) && <div className="rounded-md border border-amber-900/50 bg-amber-950/15 p-3">
      <p className="text-xs font-medium text-amber-200">Continuity &amp; callback checks · {qa.stats.plants} plants · {qa.stats.payoffs} payoffs · {qa.stats.events} events</p>
      <div className="mt-2 space-y-1">
        {qa.errors.map((message, index) => <p key={`err-${index}`} className="text-[11px] text-red-300"><span className="font-semibold">ERROR</span> · {message}</p>)}
        {qa.warnings.slice(0, 12).map((warning, index) => <p key={`warn-${index}`} className="text-[11px] text-amber-200/80"><span className="font-semibold">{warning.severity}</span> · {warning.location}: {warning.message}</p>)}
      </div>
    </div>}
    {ledger.length > 0 && <div className="rounded-md border border-violet-900/40 bg-violet-950/10 p-3"><p className="text-xs font-medium text-violet-200">Continuity ledger ({ledger.length})</p><div className="mt-2 space-y-1">{ledger.slice(0, 20).map((event, i) => <p key={`${String(event.id ?? i)}`} className="text-[11px] text-zinc-400"><span className="text-violet-300">{event.type ?? "EVENT"}</span>{event.episodeNumber ? ` ep ${event.episodeNumber}` : ""} - {event.title ?? event.description}{event.paysOffEventId ? <span className="text-emerald-300"> pays off {event.paysOffEventId}</span> : null}</p>)}</div></div>}
    {(bible.episodes ?? []).length > 0 && <details className="rounded-md border border-zinc-800 bg-black/20 p-3"><summary className="cursor-pointer text-xs font-medium text-zinc-200">Episode hooks, cliffhangers &amp; callbacks ({(bible.episodes ?? []).length})</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{(bible.episodes ?? []).map((episode) => <div key={episode.episodeNumber} className="rounded border border-zinc-800 bg-zinc-950/40 p-2 text-[11px]"><p className="text-zinc-200">Episode {episode.episodeNumber} · {episode.title}</p>{episode.hook && <p className="mt-1 text-zinc-400"><span className="text-sky-300">Hook:</span> {episode.hook}</p>}{episode.cliffhanger && <p className="mt-1 text-zinc-400"><span className="text-amber-300">Cliffhanger:</span> {episode.cliffhanger}</p>}{episode.callbackEventIds?.length ? <p className="mt-1 text-emerald-300">Callbacks: {episode.callbackEventIds.join(", ")}</p> : null}{episode.plantsEventIds?.length ? <p className="mt-1 text-violet-300">Plants: {episode.plantsEventIds.join(", ")}</p> : null}</div>)}</div></details>}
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

type EpisodePostProductionProps = Parameters<typeof LegacyEpisodePostProduction>[0];

function EpisodePostProduction(props: EpisodePostProductionProps) {
  const { episode } = props;
  const jobs = episode.productionJobs.filter((job) => ["ASSEMBLE_EPISODE", "FINISH_EPISODE_AUDIO", "GENERATE_EPISODE_SUBTITLES", "PREPARE_EPISODE_DELIVERY"].includes(job.task));
  const active = jobs.find((job) => job.status === "QUEUED" || job.status === "PROCESSING");
  return <div className="rounded-lg border border-sky-900/60 bg-sky-950/10 p-3 text-xs text-zinc-400"><div className="flex items-center justify-between gap-3"><div><p className="font-medium text-sky-100">Post-production agents</p><p className="mt-1">Assembly, audio finishing, subtitles, delivery packaging, and QC run automatically after shot approval.</p></div><span className={`rounded-full px-2 py-1 text-[10px] ${active ? "bg-sky-950 text-sky-200" : "bg-zinc-900 text-zinc-400"}`}>{active ? active.task.toLowerCase().replaceAll("_", " ") : episode.deliveryReadyAt ? "delivery ready" : "waiting for review"}</span></div><p className="mt-2 text-[11px] text-zinc-500">The only manual step is reviewing the finished episode and approving it for feature assembly.</p></div>;
}

function LegacyEpisodePostProduction(props: {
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
  const canRemixAudio = hasAssembly && Boolean(episode.audioFinishedAt) && !taskRunning("FINISH_EPISODE_AUDIO");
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

    {(canFinishAudio || canRemixAudio) && <div className="grid gap-3 rounded-lg border border-zinc-800 bg-black/20 p-3 lg:grid-cols-[1fr_1fr_auto]"><div className="space-y-2"><label className="block text-[11px] text-zinc-400">Mix target<select value={targetLufs} onChange={(event) => setTargetLufs(event.target.value as typeof targetLufs)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"><option value="-16">Streaming · −16 LUFS</option><option value="-23">EBU delivery · −23 LUFS</option><option value="-24">Broadcast · −24 LUFS</option></select></label><label className="flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" checked={enhanceDialogue} onChange={(event) => setEnhanceDialogue(event.target.checked)} className="accent-amber-400" />Dialogue cleanup and compression</label></div><div className="space-y-2"><label className="block text-[11px] text-zinc-400">Music bed<select value={selectedSoundtrackId} onChange={(event) => setSelectedSoundtrackId(event.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"><option value="">Keep generated episode audio</option>{props.soundtracks.map((soundtrack) => <option key={soundtrack.id} value={soundtrack.id}>{soundtrack.name}</option>)}</select></label>{selectedSoundtrackId && <label className="block text-[10px] text-zinc-500">Music level · {Math.round(musicVolume * 100)}%<input type="range" min={0.05} max={0.4} step={0.01} value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} className="mt-1 w-full accent-amber-400" /></label>}<label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-[10px] text-zinc-300 hover:border-amber-600"><input type="file" accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/aac,audio/ogg" className="hidden" disabled={props.uploadingSoundtrack} onChange={(event) => { const file = event.target.files?.[0]; if (file) void props.onUploadSoundtrack(file).then((id) => { if (id) setSelectedSoundtrackId(id); }); event.target.value = ""; }} />{props.uploadingSoundtrack ? "Uploading soundtrack…" : "Upload soundtrack · max 100 MB"}</label></div><button type="button" disabled={props.busy || taskRunning("FINISH_EPISODE_AUDIO")} onClick={() => props.onFinishAudio({ targetLufs: Number(targetLufs) as -16 | -23 | -24, enhanceDialogue, ...(selectedSoundtrackId ? { soundtrackId: selectedSoundtrackId } : {}), musicVolume })} className="self-end rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-black shadow-md shadow-amber-950/40 disabled:opacity-40">{taskRunning("FINISH_EPISODE_AUDIO") ? "Mixing episode…" : episode.audioFinishedAt ? "Re-mix episode audio (adds voice)" : "Finish episode audio"}</button></div>}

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
