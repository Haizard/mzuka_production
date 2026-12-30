# Procedural Video Existing-System Audit

Status: Phase 0 audit complete; procedural pilot and MiniMax worker path implemented; deployment render validation pending
Audit date: 2026-12-28
Specification: `docs/procedural_video_generation_adaptation_spec.md`

## 1. Executive summary

The repository is already a Next.js 16, TypeScript, Prisma/PostgreSQL media-production platform with a separate durable worker entrypoint. It has reusable job, provider, storage, review, delivery and worker-health patterns that can support procedural rendering.

At the time of the initial audit, the platform did **not** contain Three.js, Playwright/Puppeteer, Chromium dependencies, a browser-render harness or procedural scene/render models. This phase adds the pilot dependencies and render models; deployment-level process isolation remains incomplete.

The implementation is a narrow extension of the existing AI Film/AI Studio system:

- keep model-video providers unchanged;
- add an explicit procedural generation mode;
- reuse `AiFilmProductionJob` with child scene-version and render-task records;
- reuse `AiStudioJob`, `AiWorkerHeartbeat`, R2/S3/local storage and the existing worker;
- launch Chromium and FFmpeg only from the durable worker, never from a Next.js/Vercel request;
- use isolated scratch directories and a restrictive scene bundle format;
- implement only one short pilot scene before adding series or batch workflows.

## 1.1 Implementation progress

The initial procedural pilot now reuses the existing AI Film job, worker, review and storage paths:

- MiniMax M4 jobs are claimed by the existing AI Film queue and generate a bounded `scene.js` bundle.
- Scene source is parsed and checked against a single-entry runtime contract before it is stored as a version.
- Generated code is rendered only in a fresh Chromium context with a restrictive content-security policy, exact loopback-origin request filtering, service workers disabled and a per-frame timeout.
- Render ranges are persisted as child tasks, encoded to MP4 segments, stored in the configured media backend, and concatenated in frame order before the shot enters review.
- The worker image installs Chromium and runs as the unprivileged `node` account.

This is defense in depth, not a complete operating-system sandbox. Generated code must remain limited to this pilot contract; external assets, dependencies and imports are rejected. A deployment-level render container with explicit CPU, memory, disk and network limits is still required before treating model-generated code execution as production-hardened.

The repository's Windows environment does not provide Chromium or Docker, and its bundled FFmpeg executable could not be run there. Therefore a real browser-to-MP4 render and Docker image run remain unverified.

## 2. Repository evidence

### Root and workspace

- Next.js and worker commands: `package.json`
- pnpm workspace: `pnpm-workspace.yaml`
- Next.js runtime: `next.config.ts`
- Docker worker image: `Dockerfile`
- Prisma configuration: `prisma.config.ts`
- Database schema: `prisma/schema.prisma`
- Worker entrypoint: `src/lib/video-edit-worker-cli.ts`
- Main worker loop: `src/lib/video-edit-worker.ts`

No Contabo process-manager, systemd, PM2, reverse-proxy or deployment configuration was found in the repository.

### Frontend

- Public application: `src/app/page.tsx`
- Admin AI Film workspace: `src/app/admin/ai-film/page.tsx`
- AI Film server actions: `src/app/admin/ai-film/actions.ts`
- AI Video Editor workspace: `src/app/admin/video-editor/page.tsx`
- AI Video Editor advanced actions: `src/app/admin/video-editor/actions.ts`
- Advanced AI panel: `src/app/admin/video-editor/advanced-ai-panel.tsx`
- Operations/worker health: `src/app/admin/operations`

The AI Film studio is the closest existing staff UX for procedural film generation. It already owns a project, episode, scene, shot, continuity, review, delivery and asset lifecycle.

The AI Video Editor provides a second model-video entrypoint and generated-clip review path, but it is not the primary procedural film architecture.

## 3. Current video request sequence

### AI Film shot generation

```mermaid
sequenceDiagram
    participant Staff as Staff UI
    participant Action as AI Film Server Action
    participant DB as PostgreSQL
    participant Worker as Media Worker
    participant Provider as Video Provider
    participant Storage as R2/S3/Local
    participant Gallery as Protected Gallery

    Staff->>Action: Create AI film project/job
    Action->>Action: Validate admin access and Zod input
    Action->>DB: Create AiFilmProductionJob
    Action->>DB: Create AiStudioJob contract
    Worker->>DB: Claim QUEUED or stale PROCESSING job
    Worker->>DB: Update attempts, status and provider metadata
    Worker->>Provider: Request shot video
    Provider-->>Worker: Provider job id and/or output
    Worker->>Storage: Upload generated take
    Worker->>DB: Create take state and selected output
    Worker->>DB: Mark job complete or failed
    Staff->>Gallery: Human review; only approved output may deliver
```

Evidence:

- Job creation: `createProductionJob` in `src/app/admin/ai-film/actions.ts`
- Shared operational job contract: `src/lib/ai-job-contract.ts`
- Film provider routing: `src/lib/ai-film-providers.ts`
- Shot processing: `processAiFilmShotJob` in `src/lib/video-edit-worker.ts`
- Queue claim/recovery: `processNextAiFilmProductionJob` in `src/lib/video-edit-worker.ts`
- Budget controls: `src/lib/ai-film-budget.ts`
- Storage: `src/lib/ai-film-storage.ts`

### Procedural AI Film shot

```mermaid
sequenceDiagram
    participant Staff as AI Film Studio
    participant Action as Server Action
    participant DB as PostgreSQL
    participant Worker as Durable Media Worker
    participant M4 as MiniMax M4 (optional)
    participant Browser as Restricted Chromium Context
    participant Media as Existing Storage

    Staff->>Action: Queue MiniMax scene or no-key pilot
    Action->>Action: Check admin access, project ownership and shot state
    Action->>DB: Create PROCEDURAL_SCENE job
    Worker->>DB: Claim job
    opt MiniMax path
        Worker->>M4: Request bounded single-file scene
        M4-->>Worker: JSON scene bundle
        Worker->>Worker: Validate schema, AST and runtime contract
    end
    Worker->>DB: Save scene version and child frame-range tasks
    loop Each persisted render range
        Worker->>Browser: Render exact frames with request policy and timeout
        Browser-->>Worker: PNG frames and checksum
        Worker->>Worker: Encode and store segment
    end
    Worker->>Media: Assemble and store private preview
    Worker->>DB: Complete job and place shot in REVIEW
    Staff->>Staff: Review preview in existing shot UI
```

### Video Editor/Gemini generated shot

```mermaid
sequenceDiagram
    participant Staff as Video Editor UI
    participant Action as Video Editor Server Action
    participant DB as PostgreSQL
    participant Worker as Media Worker
    participant Gemini as Gemini Video API
    participant Storage as R2/S3/Local

    Staff->>Action: createVideoGenerationJobAction
    Action->>Action: Require admin and validate source/gallery
    Action->>DB: Create VideoGenerationJob QUEUED
    Worker->>DB: Claim job and recover stale jobs
    Worker->>Gemini: Start/poll provider interaction
    Worker->>Gemini: Download generated output
    Worker->>Storage: Upload MP4
    Worker->>DB: Create DRAFT MediaAsset and complete job
```

Evidence:

- Server action: `createVideoGenerationJobAction` in `src/app/admin/video-editor/actions.ts`
- Job model: `VideoGenerationJob` in `prisma/schema.prisma`
- Gemini adapter: `src/lib/video-generation.ts`
- Worker processing: `processClaimedVideoGenerationJob` in `src/lib/video-edit-worker.ts`
- Queue claim: `processNextVideoGenerationJob` in `src/lib/video-edit-worker.ts`

## 4. Existing data model

### AI Film entities

`prisma/schema.prisma` already contains:

- `AiFilmProject`
- `AiFilmEpisode`
- `AiFilmScene`
- `AiFilmShot`
- `AiFilmProductionJob`
- character, location and prop references
- continuity graphs and state snapshots
- episode versions and delivery packages

These entities are sufficient for an initial procedural project/scene/shot hierarchy.

### Shared AI job entities

- `AiStudioJob`: shared provider/model/usage/job metadata
- `AiWorkerHeartbeat`: worker liveness
- `AiUsageBudget`: budget tracking

### Existing video generation

`VideoGenerationJob` represents a single model-generated or edited clip. It is not a multi-stage production job and should not be replaced.

The procedural feature should add a `generationMode` or provider type rather than changing existing `VideoGenerationTask` and `VideoGenerationStatus` values.

## 5. Queue and worker evidence

The worker is a long-lived Node.js process:

- starts with `pnpm video:worker`
- polled by the Docker image
- claims PostgreSQL jobs
- publishes a 60-second heartbeat
- processes video-edit, video-generation, AI-film, AI-image, social publishing and media-proxy queues
- uses FFmpeg for rendering and assembly
- uses local scratch temporary directories
- uploads final artifacts to R2/S3/local storage

Evidence:

- `package.json`: `video:worker`
- `Dockerfile`: worker command
- `src/lib/video-edit-worker.ts`: queue loop and claim functions
- `src/lib/ai-job-contract.ts`: worker heartbeats
- `src/lib/unified-worker-health.ts`: worker/queue health
- `src/lib/worker-health-server.ts`: operations health query

Known limitations:

- Queue polling is in-process and database-backed rather than an external queue broker.
- Worker counts and GPU/CPU concurrency are not represented by a resource scheduler.
- Procedural renders now recover stale child tasks through `heartbeatAt`; deployment restart and concurrent-worker behavior still need an infrastructure test.
- The repository does not prove that GPU hardware is exposed on the deployed worker.
- The repository installs Chromium in Docker and configures SwiftShader, but real WebGL rendering on the deployed worker is unverified.
- Contabo deployment and process supervision are not represented in this repository.

## 6. Storage evidence

Existing storage:

- Cloudflare R2 is the preferred video-editing provider.
- AWS S3 remains supported for older assets.
- Local storage is available for development.
- Media asset records contain provider, key and release state.
- Gallery assets default to `DRAFT` before staff approval.

Evidence:

- `src/lib/video-editor-storage.ts`
- `src/lib/r2.ts`
- `src/lib/s3.ts`
- `src/lib/ai-film-storage.ts`
- `MediaAsset`, `MediaStorageProvider` and gallery relations in `prisma/schema.prisma`

Recommended storage policy:

- keep generated source bundles and frame scratch data local to the worker;
- upload encoded scene/segment outputs only;
- do not expose arbitrary intermediate frame storage to Vercel;
- use existing R2/S3/local provider selection for final output;
- store checksums and immutable scene-project version metadata in PostgreSQL.

## 7. Provider and coding-agent evidence

Existing provider integrations include Gemini, OpenRouter, FAL, Runway, Luma, BytePlus, ComfyUI and optional local providers.

Evidence:

- `src/lib/ai-film-providers.ts`
- `src/lib/video-generation.ts`
- `src/lib/openrouter.ts`
- `src/lib/fal-ai.ts`
- provider settings: `src/app/admin/settings/ai-provider-settings.tsx`

No existing coding-agent provider interface was found. No existing official IDE bridge or desktop bridge was found.

The existing provider adapters informed the initial implementation. Procedural generation now uses a strict bundle contract, a provider-neutral coding-agent interface with MiniMax M4 as the first adapter, and bounded validation-feedback retries.

## 8. Security and authorization evidence

- Server actions use `requireAdminAccess`.
- Staff role capabilities are enforced with `src/lib/admin-permissions.ts`.
- Gallery ownership and source IDs are checked in server actions and worker paths.
- Final media uses draft/review/approved/released state.
- The existing gallery delivery flow remains responsible for customer visibility.

Generated code runs in a Chromium subprocess launched by the worker, never in Next.js. CSP, loopback-only routing, static source checks and per-frame timeouts are defense in depth, not an OS security boundary: the browser still shares the worker's OS user and host. Do not treat this as safe for unrestricted production workloads until a separate restricted user/container with CPU, memory, disk and network limits is deployed.

## 9. Architecture decision gate

| Question | Finding |
|---|---|
| Can the current job system represent multi-stage jobs and child scenes? | Yes for the pilot: `AiFilmProductionJob` owns versioned scene bundles and child `ProceduralRenderTask` frame ranges. |
| Can the existing queue support long browser-render tasks? | The pilot uses child tasks, heartbeats, stale-task recovery and a bounded attempt count; restart and multi-worker behavior remain to be tested on the deployment. |
| Can workers run Chromium with WebGL? | Chromium is installed in the worker Docker image and launched with SwiftShader; actual browser rendering remains unverified in this Windows checkout. |
| Is GPU hardware exposed to workers? | Unknown; repository evidence does not prove GPU availability. CPU rendering must be the fallback. |
| Is FFmpeg installed? | Yes, the worker uses `ffmpeg-static` or `FFMPEG_PATH` through `src/lib/ffmpeg-runtime.ts`. |
| Can storage handle frame files? | PNGs stay in local temporary directories; encoded segments and the assembled preview use the existing storage adapter. |
| Does the agent framework support tool execution and repair? | MiniMax scene generation retries invalid structured bundles up to three times through a provider-neutral adapter contract. A project/tool repair workflow remains future work. |
| Can a provider adapter be added without changing existing providers? | Yes. MiniMax M4 and the no-key pilot are explicit AI Film jobs; existing model-video providers are unchanged. |
| Are tenant and billing controls reusable? | Role checks, audit logging and AI budgets are reused. Token counts and render/resource telemetry are recorded, but provider-specific cost accounting remains incomplete. |

## 10. Reusable components

Reuse these components:

- `AiFilmProject`, `AiFilmEpisode`, `AiFilmScene`, `AiFilmShot`
- `AiFilmProductionJob`
- `AiStudioJob`
- `AiWorkerHeartbeat`
- `AiUsageBudget`
- existing staff authorization
- existing R2/S3/local storage helpers
- existing FFmpeg runtime and worker process
- existing gallery draft/review/approval/delivery models
- existing provider settings and budget policy
- existing worker health and stuck-job recovery
- existing audit logging

Do not reuse or expose existing model-video provider behavior as a silent procedural fallback. Provider choice must remain explicit.

## 11. Missing capabilities

Still incomplete for a production-grade procedural service:

- a complete OS-isolated generated-code sandbox (current browser restrictions are not a host boundary)
- separate preview and final render profiles
- broader automated media QC beyond ffprobe checks for codec, pixel format, dimensions, frame rate, duration and frame count
- provider-priced coding/render cost accounting and aggregate worker capability reporting/resource scheduling
- a deployed restart/concurrency smoke test

## 12. Conflicts and risks

1. The worker Docker image installs Chromium and FFmpeg/ffprobe; image startup and rendering have not been tested here.
2. Contabo worker topology and GPU availability are unknown.
3. Existing provider-generated videos can be 500 MB or more; procedural outputs need explicit size limits.
4. Browser-generated code remains untrusted; Chromium sandboxing and request policy do not replace OS/container isolation.
5. AI-generated code can perform CPU/GPU-heavy work, so render concurrency must be constrained.
6. Existing provider adapters are heterogeneous and no common capability declaration exists.
7. Human QC remains mandatory before final gallery delivery.

## 13. Proposed minimal-change integration

### Milestone 1: foundation — implemented, deployment validation pending

- add a procedural mode to the existing AI Film UI without changing existing provider mode;
- reuse the existing AI Film project and add scene-version/render-task tables;
- add the MiniMax M4 adapter, no-key pilot path and bounded static scene validator;
- add worker queue stages for procedural planning, rendering and encoding;
- keep the existing model-video and Gemini paths intact.

### Milestone 2: single-scene pilot — implementation present, end-to-end acceptance pending

- generate one bounded Three.js scene bundle;
- validate the bundle;
- render in a Chromium subprocess with browser-level restrictions; add a separate OS-isolated container before production use;
- encode the short preview to MP4 in resumable segments;
- upload segment and final preview to R2/S3/local storage;
- require staff review in the existing AI Film shot workflow.

### Milestone 3: production hardening — partially implemented; deployment acceptance deferred

- select previously rendered procedural scene versions in the staff take-history UI;
- add validation-feedback retries for MiniMax scene bundles;
- verify encoded segments and assembled previews with ffprobe;
- persist per-segment render/encode and worker CPU/memory telemetry, plus aggregate model token usage per scene version;
- clean stored render segments after a configurable seven-day retention period;
- selected-range rerender is supported at stored render-segment boundaries; partial segment ranges are rejected;
- additional coding-agent providers, provider-priced cost accounting and aggregate worker capability reporting/resource scheduling remain future work;
- add only officially supported IDE bridges;
- deployment-level render, restart and concurrency checks are deferred to the configured worker environment.

## 14. Initial file-change plan

Expected implementation areas:

- `prisma/schema.prisma` and a focused migration
- `src/app/admin/ai-film/actions.ts`
- `src/app/admin/ai-film/studio-client.tsx`
- `src/lib/ai-film-studio.ts`
- `src/lib/ai-job-contract.ts`
- `src/lib/video-edit-worker.ts`
- `src/lib/video-edit-worker-cli.ts`
- `src/lib/ai-film-storage.ts`
- `src/lib/ffmpeg-runtime.ts`
- `Dockerfile`
- `package.json` and `pnpm-lock.yaml`
- new coding-agent, scene-validator, procedural-renderer, sandbox and QC modules
- Vitest tests under `src/tests/`

Exact file names will be revised after the pilot data model is confirmed.

## 15. Architecture decision

Proceed with the procedural feature as an opt-in provider mode inside the existing AI Film platform.

Do not add Redis, a second database, Kubernetes or a separate application stack for the pilot.

Do not execute model-generated JavaScript in the Next.js process. The current browser-level restrictions do not make same-host execution production-safe.

Do not change or silently reroute existing model-video providers.

The first acceptance gate remains one complete, reviewable, resumable short procedural scene rendered by the deployed worker and delivered as a private preview. The implementation is present, but deployment rendering has not been verified.

## 16. MiniMax M4 foundation — implemented

The implementation includes:

- secure MiniMax M4 API-key storage in `src/lib/minimax-credentials.ts`
- Anthropic-compatible MiniMax M4 text adapter in `src/lib/minimax-m4.ts`
- Admin settings controls in `src/app/admin/settings`
- procedural scene bundle Zod validation
- `PROCEDURAL_SCENE` task in `AiFilmProductionTask`
- staff queue action in `src/app/admin/ai-film/actions.ts`
- worker planning job in `src/lib/video-edit-worker.ts`
- focused bundle/provider tests in `src/tests/minimax-m4.test.ts`

MiniMax scene generation retries invalid bundle JSON, schema, profile or source validation up to three times, feeding the last validation error back into the next request through the provider-neutral adapter in `src/lib/procedural-code-agent.ts`.

## 17. Browser-render and FFmpeg phase — implementation present, deployment acceptance pending

The implementation now also includes:

- `ProceduralSceneProjectVersion` and `ProceduralRenderTask` database models
- resumable 24 fps frame-range tasks
- Playwright Chromium control in `src/lib/procedural-render.ts`
- a pinned Three.js pilot scene and deterministic frame contract
- frame PNG capture, checksum calculation and FFmpeg segment encoding
- private R2/S3/local storage through the existing AI Film output helper
- a no-key "Render sample preview" staff action
- Chromium installation in the worker Docker image
- browser CSP, loopback-only routes, source checks and per-frame timeouts
- worker task cancellation, stale recovery, bounded attempts and studio render progress
- ffprobe profile checks for encoded segments and assembled previews
- per-segment CPU, memory, render-time, encode-time, output-size and media metadata
- configurable cleanup of stored intermediate segments after preview assembly
- staff selection of previously completed procedural scene versions
- selected-range rerender using cached segments outside the selected frame range
- bounded MiniMax generation retries with validation feedback
- a provider-neutral coding-agent contract with MiniMax M4 as its initial adapter

The sample-preview path does not require MiniMax credentials. It creates a hand-authored Three.js pilot, queues render chunks, and leaves the assembled MP4 in shot review. MiniMax M4 now also produces a validated single-file scene bundle and enters this same render pipeline. Browser-level controls are present, but OS/container isolation and a deployment smoke test are still required before enabling unrestricted or customer-facing generation. Local rendering/build acceptance was intentionally not attempted; verify those on the deployed worker.

## 18. MiniMax AI Film task routing

AI Film text and reference-image jobs now use task-specific MiniMax models and do not fall back to other providers:

- story-bible planning and repair: MiniMax M4 by default
- episode, script-doctor, and scene-coverage planning: MiniMax M3.1 Flash by default, with low reasoning effort to reserve output tokens for the requested plan
- procedural scene code: MiniMax M3.1 Flash by default, using low reasoning effort, a 32,768-token response budget, an eight-minute timeout, and no automatic request retries
- AI Film character, location, prop, and keyframe images: MiniMax H3 Image; non-film AI Image Studio jobs retain their existing provider routing

The configured MiniMax API key still comes from the saved Admin AI-provider setting first, then `MINIMAX_API_KEY`. Optional worker environment overrides are `MINIMAX_FILM_STORY_MODEL_ID`, `MINIMAX_FILM_EPISODE_MODEL_ID`, `MINIMAX_FILM_PROCEDURAL_MODEL_ID`, and `MINIMAX_FILM_IMAGE_MODEL_ID`. Episode planning and procedural code default to `MiniMax-M3.1-Flash`; story tasks default to `MINIMAX_M4_MODEL_ID` or `MiniMax-M4`; images default to `MiniMax-H3-Image`.

MiniMax image requests are not automatically retried because the API may charge again after a timeout. Speech synthesis is not part of the current AI Film voice-record workflow; that workflow stores dialogue and consent metadata but does not create audio.
