# Mzuka AI Film Production — A to Z Plan

### E2E runbook (deploy validation)

1. Deploy web (Vercel) and ensure migrations applied (including `20261222193000_ai_film_shot_state_snapshots`, `20261222194500_ai_film_episode_variants`, `20261223120000_ai_film_budget_controls`, `20261231120000_ai_film_cinematic_mode_default`, `20261231140000_ai_film_backfill_cinematic_mode`). The last backfills legacy `MINIMAX_M4` products to `AI_VIDEO`.
2. Rebuild/redeploy Contabo worker with latest `main`. Primary cinematic provider is OpenRouter video (`OPENROUTER_API_KEY`, model via `OPENROUTER_VIDEO_MODEL_ID`, default `google/veo-3.1-lite`) because it fronts Veo/Hailuo/Seedance/Grok/Wan on one credit balance and accepts the existing shot keyframe as `first_frame`. Direct MiniMax-H3 via `MINIMAX_API_KEY` remains available when the plan/key has video entitlement; `FAL_KEY` is optional fallback only.
3. Run `node scripts/deploy-env-check.mjs` against web + worker envs (presence only, no secret values printed) and confirm required groups pass. Rotate any leaked `OPENROUTER_API_KEY` in OpenRouter, then update Vercel and Contabo worker envs.
4. Create a fresh AI film project (do not reuse failed test jobs).
5. Develop story bible, edit if needed, approve story.
6. Confirm character/location/prop refs are queued/generated and lock canon refs.
7. Create Episode 1 only; verify keyframes queue, shot QA gate blocks bad shots, cinematic OpenRouter/MiniMax takes generate, take selection works.
8. Approve shots/episode, confirm ordered next-episode flow (no parallel jump).
9. Publish episode, confirm public movie page/watch/download and watchlist notification.
10. Open an episode in Video Editor handoff and confirm version round-trip.

### Known blocker (2026-12-31): MiniMax video entitlement

- Probed the configured `MINIMAX_API_KEY` directly against MiniMax: `POST /v2/video_generation` returns HTTP 402 with `error.code = 2068` / "The current Token Plan tier does not support this model. Please upgrade your plan to use it." `MiniMax-H3`, `MiniMax-H3-Lite`, `MiniMax-H3-Highspeed`, `MiniMax-Hailuo-2.3`, and `T2V-01-Director` all return 2068. This is a Token/M Plan tier entitlement block, not a code bug and not an insufficient-balance block.
- To unblock cinematic generation: upgrade the M Plan to a tier that includes video (Explore or higher) and keep using the same key, or create a pay-as-you-go API key on MiniMax and set `MINIMAX_API_KEY` in the web + worker environments. The adapter now surfaces 2068 as an actionable "not included in this plan, upgrade to Explore+ or use pay-as-you-go" error instead of a misleading balance error.
- Story text (M4) and H3 Image reference/keyframes are expected to work on the same key; video shots will fail fast with the clear error until entitlement is fixed.
- **Working alternate path (code ready, deployed E2E pending): OpenRouter Video API.** The existing OpenRouter key has limited credits (~$9.74 remaining at diagnosis). OpenRouter fronts `google/veo-3.1-lite` (720p no-audio $0.03/s; 1080p no-audio $0.05/s), `minimax/hailuo-3` ($0.13/s), `x-ai/grok-imagine-video-1.5-lite` (720p $0.03/s, 1080p $0.14/s), Seedance, Wan, and others. The adapter now:
  - loads `/api/v1/videos/models`, clamps requested duration/resolution/aspect ratio to each model's supported values, and sends silent output by default;
  - sends the shot keyframe as `frame_images[].frame_type = "first_frame"` when the model advertises first-frame support (worker downloads the keyframe and sends a base64 data URL for OpenRouter, MiniMax, and FAL);
  - downloads completed output from `unsigned_urls` with the Bearer Authorization header and records provider usage/cost on the job;
  - routes `SHOT_VIDEO` to OpenRouter ahead of MiniMax when both keys are configured (`AI_FILM_PROVIDER` still overrides);
  - mitigates 402/401/400 failures with actionable budget/auth/parameter messages.
- **Budget reality:** Episode 1 has 72 shots totaling 593 seconds. Even Veo 3.1 Lite at 720p no-audio costs $17.79 for the full episode, and at the default 1080p request costs $29.65; the remaining OpenRouter balance (~$9.74) funds a subset (about 320s at $0.03/s or 190s at $0.05/s). A single 5-second Veo Lite 720p test costs about $0.12–$0.18 before spending more. The production DB project row was backfilled to `AI_VIDEO` on 2026-12-31 (the migration is idempotent for future deploys), but the production worker was last seen offline/stale since ~2026-12-30T19:11Z and still needs redeploying with this code and env before live generation can run.

> Living document. Update this file whenever a gap is closed, a decision changes, or a new gap is found.
>
> **Owner:** AI Film Studio / Video Worker / Admin
> **Last updated:** 2026-12-31
> **Status legend:** `[x]` done · `[~]` partial · `[ ]` not started

---

## 1. Vision

Build a production-grade AI Film Studio where Mzuka can create long-form episodic films (donghua/series style) with:

- consistent characters, environments, props, wardrobe, and camera language;
- scripts written by an expert agent room (producer, story architect, writer, director, cinematography, continuity);
- episodes generated **in order, one at a time** (Episode 1 before Episode 2, etc.);
- every shot traceable to canon (story bible, character refs, location refs, keyframes, continuity ledger);
- admin review/playback/approval/publish flow;
- public movie page where viewers can watch and download published episodes;
- audience notifications when new episodes are available.

The system must make it possible to trace why Episode 150 references an event planted in Episode 30.

---

## 2. Current State (Codebase Reality)

### 2.1 What exists

- [x] AI Film Studio admin page exists: `src/app/admin/ai-film/page.tsx`, `studio-client.tsx`, `actions.ts`.
- [x] Story/project creation exists with title/premise/brief/source script/target runtime.
- [x] Story bible generation exists and runs in background worker (`STORY_BIBLE`) via OpenRouter/Gemini planner.
- [x] Episode breakdown exists (`EPISODE_BREAKDOWN`) and creates scenes.
- [x] Scene storyboard/shot planning exists (`STORYBOARD_FRAME`) and queues shot videos.
- [x] Shot video generation exists (`SHOT_VIDEO`) via worker.
- [x] FAL is the intended shot-video provider when configured; recent fixes normalize shot jobs to FAL and clamp/validate effective duration (`src/lib/video-edit-worker.ts`, `src/lib/ai-film-providers.ts`).
- [x] Episode assembly/audio/subtitles/delivery jobs exist in worker.
- [x] Per-episode creation UI exists (create/retry/stop episode).
- [x] Episode order guard exists in action + worker (one episode at a time, earliest episode first).
- [x] Admin can play generated episode video in AI Film Studio.
- [x] Admin can download generated episode video from the episode card.
- [x] Admin can publish/unpublish episode (public status action) and save movie catalog page settings.
- [x] Approve episode action publishes approved episode/project to public catalog when delivery is approved.
- [x] Public movie pages exist: `/movies`, `/movies/[slug]`, watch/download API routes.
- [x] Delete movie/project action exists (including in-progress projects) and best-effort cleans stored files.
- [x] AI Image Studio exists: `/admin/ai-image`, `AiImageJob`, `AiImageAsset`, worker `processNextAiImageJob`.
- [x] Character model has `referenceAssetIds`; shot generation reads character reference assets.
- [x] Manual character portrait queue action exists (`queueAiFilmCharacterPortraitAction`).
- [x] Video editor exists and has mature FFmpeg/probe/loudness/render/subtitle primitives.

### 2.2 Partial / fragile

- [x] Character references are auto-queued after story generation, gated before shot queueing, and can be locked as canon (`lockedReferenceAssetId`) from the Studio UI.
- [x] AI Image Studio is wired for character, location, prop, and shot keyframe reference generation (auto-queue + manual actions).
- [x] Location refs are generated after story generation, locked as canon, and attached to shot reference inputs when a shot's continuity location matches a known location.
- [x] Shot prompt compiles a full canon package (style/camera presets, identity/role/voice/state lock, location/prop canon, previous-shot end state, ledger digest).
- [~] Scene coverage planner validates duration/count and a script-doctor pass now revises weak plans; drama/callback quality still depends on the planner model.
- [x] Public watch/download works for published episodes; admin publish/publish-all UX enforces approval/delivery rules.
- [x] Video editor and AI film share worker process; shared FFmpeg/storage/QC helpers extracted (`ffmpeg-runtime`, `ai-film-storage`, `video-edit-quality`) with job-coupled run/probe left in worker by design.
- [x] Storage keys use structured inventory paths for new AI film outputs; `AiFilmArtifact` rows now record plans, takes, assembly, and editor exports (old flat keys remain readable).

### 2.3 Missing (major gaps)

- [x] Continuity ledger v1 added to story bible schema/prompt, shown in Studio UI, validated in continuity QC, and digested per episode into state snapshots, agent gates, and shot canon prompts.
- [x] Per-episode character/location state snapshots stored in episode continuity graph (with previous-episode state diff) and per-shot `stateSnapshot` captured during planning/storyboarding.
- [x] Location/prop inventory system (`AiFilmLocation`, `AiFilmProp`) is used in planning, refs, and shot generation.
- [x] Automatic prop master reference generation (characters/locations/props all auto-queued after story generation).
- [x] Image-conditioned video: FAL shot generation prefers the shot keyframe, then locked/reference images. Keyframes are queued after storyboard, attached by the worker, gated before video generation, and previewed/regenerated in Studio.
- [x] Camera grammar and style preset system (`cinematic`, `donghua`, `realism`, `anime`, `noir`, `documentary`, `epic-fantasy`; `stable-cinematic`, `handheld-doc`, `donghua-dynamic`, `static-tableau`, `kinetic-action`) selected at project creation and compiled into story/episode/scene/shot prompts.
- [x] Expert-agent prompt shaping + per-role review gates (Producer, Story, Director, Cinematography, Continuity) and re-plan with reviewer notes; episode plans stored in continuity graph.
- [x] Episode breakdown stores producerPlan, storyBeats, directorPlan, cinematographyPlan, continuityChecks, scriptDoctor notes, and per-scene beat; breakdown JSON saved as `AiFilmArtifact`.
- [~] Structured hook/cliffhanger/callback requirements added to story schema/prompt, validated in story-bible QA, and deterministically defaulted in story normalization when missing; full dramatic quality is still model-dependent.
- [x] Shot QA approval gate blocks `reviewAiFilmShotAction` on high-severity issues (identity/camera/continuity/script/duration/keyframe/refs), with QA report artifacts.
- [x] “Open in Video Editor” handoff for manual AI-film episode fixes (round-trip export becomes a new episode version).
- [x] New-episode notification on publish plus watchlist/subscription model and scheduled release auto-publish.
- [x] Inventory browser per movie/episode (artifacts, versions, metrics panel, QA preview action, inline image/video previews, take history/select).

---

## 3. Production Principles (Non-Negotiable)

1. **Canon before generation.** No shot generation without approved canon refs/state.
2. **Order matters.** Episodes generate in order, one at a time.
3. **Artifacts are saved.** Every agent step writes a traceable artifact (JSON/MD/report).
4. **No silent drift.** Character/location/camera changes must be intentional and logged in continuity ledger.
5. **Keyframe before video when possible.** Use image references/keyframes for identity consistency.
6. **Human approval gates.** Story, refs, keyframes, shots, episode delivery, and public publish have explicit states.
7. **Every file has a home.** Storage keys follow movie/episode/scene/shot inventory structure.
8. **Fail visibly.** Job errors must show provider, stage, artifact, and retry action.

---

## 4. Expert Agent Room (Target)

Each episode should pass through these roles. Each role produces a saved artifact.

| Role | Responsibility | Output artifact | Gate |
|---|---|---|---|
| Showrunner / Producer | Audience promise, runtime, pacing, budget, hook, episode objective | `plan/producer.json` | Required before writing |
| Story Architect | Season arc position, beat sheet, plants/reminders/payoffs, ep30->ep150 links | `plan/beat-sheet.json`, ledger updates | Required before script |
| Screenwriter | Scene-by-scene script, dialogue, action, emotional turns | `script/draft.md` | Required before doctor/director |
| Script Doctor | Fix logic, motivation, pacing, repetition, unclear dialogue | `script/approved.md` + change notes | Required before shot plan |
| Director | Staging, blocking, reveals, performance beats | `script/director-plan.json` | Required before cinematography |
| Cinematographer | Shot list, lens, movement, framing, lighting, camera grammar | `script/cinematography.json` | Required before keyframes |
| Art/Continuity Supervisor | Character/location/prop/wardrobe/time consistency check | `qa/continuity-report.json` | Blocks generation on hard fail |
| Editor / Post Supervisor | Assembly, pacing, captions, audio loudness, delivery QC | delivery manifest/QC report | Blocks publish on fail |

Implementation note: roles can be separate prompts/jobs using one runtime, but artifacts and validations must be distinct.

---

## 5. A-to-Z Workflow

### A. Project setup
- [x] Admin creates project (title, premise, brief, runtime).
- [x] Admin selects style preset (cinematic, donghua, realism, anime, noir, documentary, epic-fantasy).
- [x] Admin selects camera grammar preset (stable cinematic, handheld doc, donghua dynamic, static tableau, kinetic action).
- [x] System creates project inventory root and empty canon records (characters/locations/props + artifact ledger).

### B. Story bible
- [x] Generate story bible in worker.
- [x] Story bible schema/prompt now includes season arc map and continuity ledger (plants/reminders/payoffs/callback IDs).
- [x] Story bible callback/payoff validation + Studio UI visibility (hooks/cliffhangers/callback/plant IDs, ledger errors/warnings) and QA report artifacts.
- [x] Admin can edit/approve bible sections (`updateAiFilmStoryBibleAction`; re-approval required after edits; locked once scene planning starts).

### C. Canon assets (Image Studio integration)
- [x] Auto-create character master reference jobs after story bible generation (worker hook) + manual "Generate missing refs" action.
- [x] Character refs are gated before shot generation (shots using characters without refs are blocked with actionable message; missing refs are auto-queued).
- [x] Auto-create location master reference jobs after story bible generation (schema + worker hook + same missing-refs action).
- [x] Location refs are attached to shot reference inputs when a shot's continuity location matches a known location.
- [x] Auto-create prop reference jobs for key props (auto-queue after story generation + manual prop reference action + gating).
- [x] Admin reviews/locks refs; locked refs become default shot references (`lockedReferenceAssetId` + Studio lock controls).
- [x] Episode-specific variants supported via `episodeVariants` JSON on characters/locations/props (resolved into shot state/canon by episode number) with Studio save/clear action and continuity-panel editor.

### D. Episode planning (one at a time)
- [x] Episode N cannot start before earlier episode is complete enough.
- [x] Episode plan context stored in `continuityGraph.episodePlan` (hook/cliffhanger/callback/plant IDs) during breakdown.
- [x] Producer artifact generated (`producerPlan` + `EPISODE_PLAN` artifact).
- [x] Beat sheet generated with cliffhanger + callback (`storyBeats` + ledger digest/warnings).
- [x] Script draft generated (scene screenplays from breakdown).
- [x] Script doctor pass generated (`SCRIPT_DOCTOR` artifact + change notes).
- [x] Director/cinematography plan generated (`directorPlan`/`cinematographyPlan` + preset block).
- [x] Continuity QA pass generated (ledger coverage + continuity warnings + state snapshots).
- [x] Admin approves script package (per-role agent review gates + request revision/re-plan with notes).

### E. Scene & shot planning
- [x] Episode breakdown creates scenes.
- [x] Storyboard frame creates shot plan.
- [x] Shot plan uses camera presets and canon IDs (character/location/prop IDs).
- [x] Each shot has continuityIn/continuityOut + per-shot `stateSnapshot` (plus episode-level state snapshots).
- [x] Each shot has keyframe prompt and keyframe asset (`keyframeAssetId` + built keyframe prompt).

### F. Visual generation
- [x] Generate keyframe image per shot (AI Image Studio / FAL image).
- [x] Admin/QA approves keyframe or regenerates (preview/regenerate UI; regeneration clears keyframe and rejects the previous one implicitly).
- [x] Generate video from keyframe + prompt + refs (FAL video, image-conditioned where supported).
- [x] FAL-only video path and duration validation fixed for current worker.
- [x] Store every take (`take-1`, `take-2`) with prompt/model/provider/result metadata sidecar + `SHOT_TAKE` artifact; Studio take history + select-take UI.

### G. Post-production
- [x] Episode assembly/audio/subtitles/delivery jobs exist.
- [x] Shared FFmpeg/QC/storage/runtime utilities extracted where safe (`video-edit-quality`, `ai-film-storage`, `ffmpeg-runtime` for executable/timeout). Job-coupled run/probe/cancellation loop remains in worker intentionally.
- [x] Add “Open in Video Editor” for manual fixes.
- [x] Consistency QA report artifacts attached to story/episode breakdown/shot approval/final QC; metrics aggregate failures by gate/category.

### H. Review & publish
- [x] Admin can play generated episode.
- [x] Admin can approve episode (existing delivery approval flow).
- [x] Admin can set movie public page fields.
- [x] Admin can set episode public/private.
- [x] Add explicit “Publish episode & notify audience” action.
- [x] Add watchlist/subscription and new-episode notifications.
- [x] Public page shows “next episode coming” / release date / notify button.

### I. Continuous improvement
- [x] Track failure reasons by stage/provider (production metrics action + Studio metrics summary show jobs/retries/failures by task/provider).
- [x] Track regeneration/take counts per shot/episode in metrics/UI (take counts, retries, QA failures; no chart visualization).
- [x] Track consistency QA failures (identity/camera/environment/script) via `AiFilmArtifact` QA_REPORT + metrics aggregation.
- [x] Golden logic script + runnable fixture checks: `scripts/ai-film-golden-check.ts` (pure TS) and `scripts/ai-film-golden-fixture-check.mjs` with 3-episode bible/plan/shot-state fixtures (`node scripts/ai-film-golden-fixture-check.mjs` passes).

---

## 6. Continuity Ledger (Ep30 -> Ep150)

Create a ledger that every agent reads/writes.

### Ledger record
- `id`
- `projectId`
- `type`: `PLANT | REMIND | PAYOFF | STATE_CHANGE | REVEAL | PROP | RELATIONSHIP | INJURY | PROMISE`
- `title`
- `description`
- `episodeNumber / sceneNumber / shotNumber`
- `characterIds[]`
- `locationIds[]`
- `propIds[]`
- `causedByEventId?`
- `paysOffEventId?`
- `status`: `OPEN | REMINDED | PAID_OFF | DROPPED`
- `visibility`: `AUDIENCE_KNOWS | HIDDEN | FORESHADOWED`

### Rules
- A major reveal in later episodes must link to a `PLANT` or `REVEAL` event.
- Episode planner must include at least N callbacks/reminders for open high-value plants (configurable).
- Script doctor/continuity QA fails when a payoff appears with no planted cause.

---

## 7. Inventory / Folder Structure

### Storage key convention

```text
ai-films/{projectId}/_project/
  bible/story-bible.json
  bible/continuity-ledger.json
  characters/{characterSlug}/master/ref-{n}.png
  characters/{characterSlug}/episodes/ep-{nn}/state.json
  locations/{locationSlug}/master/ref-{n}.png
  props/{propSlug}/ref-{n}.png
  exports/feature-master.mp4

ai-films/{projectId}/episodes/ep-{nn}/
  plan/producer.json
  plan/beat-sheet.json
  script/draft.md
  script/approved.md
  script/director-plan.json
  script/cinematography.json
  qa/continuity-report.json
  scenes/scene-{nn}/storyboard/shot-{nn}-keyframe.png
  scenes/scene-{nn}/shots/shot-{nn}/take-{mm}.mp4
  scenes/scene-{nn}/shots/shot-{nn}/take-{mm}.json
  audio/episode-audio-master.mp4
  subtitles/episode.srt
  subtitles/episode.vtt
  delivery/manifest.json
  delivery/episode-delivery.mp4
```

### Code tasks
- [x] Add `buildAiFilmStorageKey(...)` helper (`src/lib/ai-film-refs.ts`).
- [x] New AI film outputs/sidecars use structured inventory keys (`aiFilmStructuredKey` in worker/storage); legacy flat keys remain readable.
- [x] Save take metadata JSON sidecar next to each take and record `SHOT_TAKE_METADATA` artifact.
- [x] Backward-read old flat keys (downloads/URLs use stored key values as-is).

---

## 8. Video Editor Integration

- [x] Extracted AI film storage/hash/sidecar helpers (`src/lib/ai-film-storage.ts`) and FFmpeg runtime helpers (`src/lib/ffmpeg-runtime.ts`); job-coupled probe/run/cancel logic kept in worker by design.
- [x] Add AI Film -> Video Editor handoff action (`createAiFilmEpisodeVideoEditHandoffAction`, Studio button).
- [~] Handoff preloads episode delivery plus shot timeline metadata in `revisionContext`; full editable timeline/sequence preload in Video Editor remains a follow-up.
- [x] Manual fix path available via existing Video Editor; AI film handoff opens the episode source there.
- [x] Save editor export back to AI Film episode as a new version (`applyVideoEditJobResult` -> `AiFilmEpisodeVersion`), with Studio apply/re-finish-audio.
- [~] QC reports/helpers partially shared (`video-edit-quality`, AI film QA report artifacts, delivery manifests); a single unified cross-studio report model is still a follow-up.

---

## 9. Notifications / Public Release

- [x] Add watchlist/follow model for movie/project (`AiFilmWatchlist`, migration).
- [x] On episode publish, notify watchlist users or approved-client fallback (email/SMS/in-app as available).
- [x] Public movie page: shows published episodes, upcoming episodes, release date, and watch/notify action (signed-in watchlist).
- [x] Admin can schedule episode release date (Studio schedule action + auto-release due episodes on Movies/movie-detail load).
- [x] Download permission follows episode public status (public download route serves only published episodes).

---

## 10. Phased Checklist (Execution Tracker)

### Phase 0 — Foundation / Inventory
- [x] Create this A-Z tracker doc (`docs/ai-film-production-a-to-z.md`).
- [x] Add storage key builder and inventory conventions for new AI film outputs (`src/lib/ai-film-refs.ts`, worker storage helpers).
- [x] Add artifact table/model for agent outputs (`AiFilmArtifact`).
- [x] Add migration(s) for new schema (`20261222180000_ai_film_canon_artifacts_presets`).

### Phase A - Consistency (highest priority)
- [x] Auto-generate character refs in film workflow (Image Studio) after story bible generation; manual queue-missing action added.
- [x] Require refs before shot generation (shot queue blocks missing character refs and auto-queues them).
- [x] Auto-generate location refs (queued after story generation; attached to shots by location name match).
- [x] Per-episode character/location state snapshots stored in episode continuity graph (with previous-episode state diff) and per-shot `stateSnapshot` captured at planning.
- [x] Compile shot prompt from canon + state + camera preset (style/camera presets, identity/role/voice/state lock, location/prop canon, previous-shot end state, ledger digest).
- [x] Auto-generate prop refs + gate key prop shots (`AiFilmProp`, prop ref jobs, locked refs).

### Phase B - Expert agent room
- [x] Producer agent artifact (stored per episode; review gate in Studio).
- [x] Story architect + beat sheet + callback ledger (continuity ledger + per-episode digest + coverage warnings).
- [x] Screenwriter + script doctor artifacts (scene screenplays + dedicated script-doctor pass with change notes).
- [x] Director + cinematography artifacts (stored per episode; review gates in Studio).
- [x] Continuity QA gate (ledger payoff links, due-event coverage, agent review statuses).
- [x] Per-role approve / request-revision gates + re-plan with reviewer notes.

### Phase C - Keyframe-first video
- [x] Keyframe generation task (storyboard queues per-shot keyframe image jobs; manual queue action exists).
- [x] Keyframe review UI (admin can preview keyframe per shot and regenerate it; implicit approval).
- [x] Image-conditioned FAL video generation (shot generation passes keyframe/reference image URL to FAL when available).
- [x] Video waits for pending keyframe (worker defers SHOT_VIDEO while a shot keyframe job is queued/processing; proceeds with reference fallback if no keyframe job exists).
- [x] Take versioning and comparison (per-shot take history UI + select-take action + take metadata artifacts).

### Phase D - Video editor handoff + QC
- [x] Open in Video Editor action (creates an internal gallery/MediaAsset + VideoEditJob and opens it).
- [x] Shared FFmpeg/QC helpers (episode delivery manifest/QC already used by assembly and delivery).
- [x] Manual fix versions (Video Editor completion imports export back as a new `AiFilmEpisodeVersion`; Studio can apply version and re-finish audio).

### Phase E - Audience growth
- [x] Watchlist/notify button (public movie page; requires signed-in user).
- [x] New episode notifications (watchlist users notified on publish; approved-client fallback).
- [x] Release schedule UX (admin datetime-local schedule + auto-release due episodes on Movies page load).

---

## 11. Immediate Next Implementation Batch (Recommended)

1. **Schema + storage inventory**
   - add artifact/ledger tables and storage key helper;
   - keep backward compatibility.
2. **Auto character reference generation**
   - when story bible is approved/generated, queue portrait refs for all characters;
   - mark character as “ref ready” when image job completes.
3. **Reference gate**
   - block storyboard/shot generation if main characters lack refs;
   - show clear UI status.
4. **Shot prompt compiler**
   - include locked character traits, wardrobe, location, time, camera preset, previous shot continuity.
5. **Episode script package**
   - generate producer + beat sheet + script draft + director/camera plan artifacts before shots.

---

## 12. Update Log

| Date | Change | Files/Area | Status |
|---|---|---|---|
| 2026-12-21 | Created A-Z AI Film production plan and tracker. | `docs/ai-film-production-a-to-z.md` | done |
| 2026-12-21 | FAL-only shot generation + duration validation fix pushed. | `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts` | done |
| 2026-12-21 | Episode order/one-at-a-time guard pushed. | `src/app/admin/ai-film/actions.ts`, `src/lib/video-edit-worker.ts` | done |
| 2026-12-21 | Delete movie/project action pushed. | `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx` | done |
| 2026-12-21 | Play/download/publish/approve-next episode UI pushed. | `src/app/admin/ai-film/studio-client.tsx` | done |
| 2026-12-21 | Auto-queue character portrait refs after story bible generation; added "Generate missing refs" admin action/UI. | `src/lib/ai-film-story.ts`, `src/lib/ai-film-refs.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx` | done |
| 2026-12-21 | Block shot queueing when character references are missing (auto-queues refs, actionable error). | `src/lib/video-edit-worker.ts` | done |
| 2026-12-21 | Strengthened shot prompt identity lock (role/voice/state/explicit keep-identity instruction). | `src/lib/video-edit-worker.ts` | done |
| 2026-12-21 | Structured AI film inventory storage keys for new takes/assembly/audio/subtitles/delivery outputs. | `src/lib/video-edit-worker.ts`, `src/lib/ai-film-refs.ts` | done (new outputs only) |
| 2026-12-21 | Added location reference generation (schema `AiImageJob.locationId` + migration), auto-queue after story generation, worker attaches location refs, and shot prompt includes matched location canon/refs. | `prisma/schema.prisma`, `prisma/migrations/20261221190000_ai_image_job_location_ref/*`, `src/lib/ai-film-refs.ts`, `src/lib/ai-film-story.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx` | done (migration needs deploy) |
| 2026-12-21 | Story/episode planner quality v1: added storyArc + continuityLedger (plant/remind/payoff/callback IDs), episode hook/cliffhanger fields, stronger writer/director/cinematography prompt rules, and stored rich ledger/episode plan context. | `src/lib/ai-film-studio.ts`, `src/lib/ai-film-story.ts`, `src/lib/video-edit-worker.ts` | done (v1) |
| 2026-12-21 | Keyframe v1 pipeline: shot keyframe schema/migration, storyboard queues keyframe image jobs, worker attaches keyframe and prefers it for FAL image conditioning. | `prisma/schema.prisma`, `prisma/migrations/20261221203000_ai_film_shot_keyframes/*`, `src/lib/ai-film-refs.ts`, `src/lib/video-edit-worker.ts` | done (migration needs deploy) |
| 2026-12-21 | Keyframe review/regenerate UI + admin keyframe media route; keyframe action supports regeneration; shot video worker defers while keyframe job is pending. | `src/app/admin/ai-film/studio-client.tsx`, `src/app/admin/ai-film/actions.ts`, `src/app/api/admin/ai-film/keyframes/[assetId]/media/route.ts`, `src/lib/video-edit-worker.ts` | done |
| 2026-12-21 | New-episode publish notification v1 (approved clients notified when episode is published). | `src/lib/notify.ts`, `src/app/admin/ai-film/actions.ts` | done |
| 2026-12-21 | Continuity ledger shown in Studio UI and QC validates ledger payoff links/missing planted-event references. | `src/app/admin/ai-film/studio-client.tsx`, `src/lib/ai-film-quality.ts`, `src/app/admin/ai-film/actions.ts` | done (v1) |
| 2026-12-22 | Batch gap closure: per-episode state snapshots + ledger digest/coverage warnings; agent review gates + re-plan with reviewer notes; Open in Video Editor handoff; watchlist + scheduled release auto-publish. | `src/lib/ai-film-quality.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx`, `src/lib/ai-film-release.ts`, `src/app/movies/*`, `prisma/schema.prisma`, `prisma/migrations/20261222120000_ai_film_watchlist/*` | done (migration needs deploy) |
| 2026-12-22 | Canon/artifacts/presets batch: style + camera grammar presets; `AiFilmProp` + prop refs/gating; locked reference assets; compiled shot canon prompt (presets, props, previous-shot end state, ledger digest); script-doctor pass; `AiFilmArtifact` inventory; take history + select-take; `AiFilmEpisodeVersion` assembly + Video Editor round-trip + apply-version; artifact/take media routes; production metrics action/panel; Studio refs/locks/inventory UI. | `prisma/schema.prisma`, `prisma/migrations/20261222180000_ai_film_canon_artifacts_presets/*`, `src/lib/ai-film-presets.ts`, `src/lib/ai-film-studio.ts`, `src/lib/ai-film-episode-planner.ts`, `src/lib/ai-film-refs.ts`, `src/lib/ai-film-story.ts`, `src/lib/ai-film-quality.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx`, `src/app/api/admin/ai-film/takes/*`, `src/app/api/admin/ai-film/artifacts/*` | done (migration needs deploy) |
| 2026-12-22 | Story bible edit/re-approval action with continuity validation + QA report; StoryBible UI shows hook/cliffhanger/callback/plant IDs and ledger warnings; hard shot-approval QA gate (keyframe/ref/camera/continuity/script) records QA artifacts; per-shot `stateSnapshot` persisted (migration); final-QC/story/episode QA reports aggregated in production metrics; golden pure-logic check script added. | `prisma/schema.prisma`, `prisma/migrations/20261222193000_ai_film_shot_state_snapshots/*`, `src/lib/ai-film-quality.ts`, `src/lib/ai-film-artifacts.ts`, `src/lib/ai-film-story.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx`, `scripts/ai-film-golden-check.ts`, `package.json`, `docs/ai-film-production-a-to-z.md` | done (migration needs deploy; golden runtime blocked on local esbuild mismatch, tsc passes) |
| 2026-12-22 | Episode variant overlay support: `episodeVariants` on characters/locations/props (migration), resolved into canon prompt + per-shot snapshots by episode number. Added shot QA preview action/button and kept artifact inventory open links/metrics QA aggregation. | `prisma/schema.prisma`, `prisma/migrations/20261222194500_ai_film_episode_variants/*`, `src/lib/ai-film-quality.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx`, `docs/ai-film-production-a-to-z.md` | done (migration needs deploy) |
| 2026-12-23 | Budget controls: per-project and per-episode spend caps, alert threshold, max takes per shot, max job attempts, and video-provider allowlist (schema + migration `20261223120000_ai_film_budget_controls`); pure evaluation helper; queue + worker enforcement with non-fallback `VALIDATION` failures; Decimal-safe Studio summary; budget controls panel in Studio advanced view. | `prisma/schema.prisma`, `prisma/migrations/20261223120000_ai_film_budget_controls/*`, `src/lib/ai-film-budget.ts`, `src/lib/job-failure-codes.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/budget-controls-panel.tsx`, `src/app/admin/ai-film/studio-client.tsx` | done (migration needs deploy; unit tests added) |
| 2026-12-23 | One-click "Fix for publish" preset: pure publish-readiness checklist (`location`/prop/character refs, keyframes, shots, voice consent, assembly, audio, subtitles, delivery QC, episode approval) plus safe fix actions that queue references/keyframes/shots/assembly/audio/subtitles/delivery without bypassing shot QA, voice consent, subtitle validity, delivery QC, or human episode approval; readiness checklist + button wired into active Studio episode cards. | `src/lib/ai-film-readiness.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx` | done (unit tests added) |
| 2026-12-23 | Unified worker health + queue dashboard alerts across video editor, AI film, and AI image queues with worker heartbeat staleness, failure-code breakdown, alert severity, recovery links; wired into Studio, Video Editor queue banner, and `/admin/operations`; stale-job recovery now covers AI film and AI image jobs too. | `src/lib/unified-worker-health.ts`, `src/lib/worker-health-server.ts`, `src/app/admin/ai-film/worker-health-actions.ts`, `src/app/admin/ai-film/worker-health-panel.tsx`, `src/app/admin/video-editor/queue-health-banner.tsx`, `src/app/admin/video-editor/worker-ops-actions.ts`, `src/app/admin/operations/actions.ts`, `src/app/admin/operations/operations-client.tsx` | done (unit tests added) |
| 2026-12-23 | FFmpeg render smoke actually executed and passed using `ffmpeg-static` (test clip generation + stereo, stereo-width, and 5.1 renders); added `video:smoke` script entry. | `scripts/video-editor-render-smoke.mjs`, `package.json` | done (verified locally) |
| 2026-12-23 | Deploy env presence checker (`node scripts/deploy-env-check.mjs` / `ops:env-check`, no secret values printed), local presence check run, deploy checklist expanded; OpenRouter key rotation remains manual in OpenRouter dashboard and deploy envs. | `scripts/deploy-env-check.mjs`, `package.json`, `docs/ai-film-production-a-to-z.md` | done (local check run; deploy env run blocked without credentials) |
| 2026-12-31 | OpenRouter video production path implemented: model-capability clamping (`/videos/models` durations/resolutions/aspect ratios), keyframe `frame_images` first-frame conditioning with base64 data URL for OpenRouter/MiniMax/FAL, Bearer-authenticated `unsigned_urls` download, usage cost recorded to job `actualCostUsd`, actionable 400/401/402 errors, model-aware OpenRouter cost estimates, and `SHOT_VIDEO` routing prefers OpenRouter ahead of direct MiniMax when both are configured (`AI_FILM_PROVIDER` overrides). Default model example switched to `google/veo-3.1-lite`. Added migration `20261231140000_ai_film_backfill_cinematic_mode` to move legacy `MINIMAX_M4` projects to `AI_VIDEO`. Unit tests added; live E2E blocked on worker offline + migration not yet applied to production. | `src/lib/openrouter.ts`, `src/lib/video-edit-worker.ts`, `src/lib/ai-film-quality.ts`, `src/lib/ai-film-budget.ts`, `src/lib/ai-film-providers.ts`, `.env.example`, `prisma/migrations/20261231140000_ai_film_backfill_cinematic_mode/*`, `src/tests/openrouter.test.ts`, `src/tests/ai-film-quality.test.ts`, `src/tests/ai-film-budget.test.ts`, `docs/ai-film-production-a-to-z.md` | code + unit tests done; deployed E2E pending |
| 2026-12-31 | Cinematic AI video is now the default (`AI_VIDEO`) for new and legacy projects; MiniMax M4 procedural Three.js preview is explicit opt-in only. Added direct MiniMax Video V2 adapter (`POST /v2/video_generation`, query polling, download, first-frame `image_url` conditioning, 1080p→2K / 720p→768P mapping, silent output, actionable 401/402-1008/422-2068-2069/429 errors) and moved MiniMax ahead of FAL in SHOT_VIDEO provider order. Shot keyframes are required before MiniMax/FAL video and are generated with style-aware prompts, character/location/prop canon details, and character/prop/location reference edit-conditioning where available. 1080p defaults applied to scene/action/Studio shot generation. Migration changes `videoGenerationMode` DB default to `AI_VIDEO`. Admin MiniMax settings copy now explains the shared key scope and video entitlement requirement. | `prisma/schema.prisma`, `prisma/migrations/20261231120000_ai_film_cinematic_mode_default/*`, `src/lib/ai-film-generation-mode.ts`, `src/lib/ai-film-providers.ts`, `src/lib/ai-film-quality.ts`, `src/lib/ai-film-budget.ts`, `src/lib/ai-film-refs.ts`, `src/lib/video-edit-worker.ts`, `src/app/admin/ai-film/actions.ts`, `src/app/admin/ai-film/studio-client.tsx`, `src/app/admin/settings/ai-provider-settings.tsx`, tests | done in code + unit tests; live MiniMax video blocked by account entitlement 2068; deployed E2E pending |

---

## 13. Definition of Done for “Consistency v1”

We can call consistency v1 done only when:

- [ ] 3-episode test movie generated in order.
- [ ] Main characters use locked reference images in every shot.
- [ ] No unexplained wardrobe/location/camera drift in approved shots.
- [ ] Each episode has saved script/beat/camera/QA artifacts.
- [ ] Continuity ledger contains planted + payoff links.
- [ ] Public page shows published episodes and users can watch/download.
- [ ] New episode publish triggers notification (or at minimum a visible “new episode” signal).
