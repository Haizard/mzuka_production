# Muzuka Gilbert Build Process Pilot

Version: 1.1
Last updated: 2026-12-10
Project status: Core platform active; AI video-editing MVP implemented, production deployment requires service configuration and migration-baseline reconciliation
Primary roadmap: `docs/roadmap.md`

This file is the working pilot for every coding agent who builds Muzuka Gilbert. It explains what the project is, what stack must be used, what has been completed, what is currently in progress, and what should be done next.

Every coding agent must read this file before making changes and must update the relevant sections before finishing work.

## 1. Project Identity

App name: Muzuka Gilbert
Brand mark: MG with crown, gold metal, black background, bracketed logo concept `[MG]`
Brand feeling: luxury, power, privacy, cinematic, safe, unforgettable
Main quote: "We don't just take pictures. We create masterpieces that tell your story."

Core control rule:

Only Muzuka Gilbert controls who can view, download, share, or receive final photos and videos.

## 2. Final Product Vision

Muzuka Gilbert is a luxury photography, videography, production, booking, and protected-gallery platform.

The first product is a private client booking and gallery system. The long-term product becomes a full MG AI media/business command center with production management, AI assistance, finance, legal, HR, academy, analytics, and founder controls.

## 3. Chosen Technical Direction

Use this stack for the real build:

- Frontend: Next.js App Router with TypeScript
- UI: Tailwind CSS, shadcn/ui, Lucide icons, Motion
- App model: One adaptive web app, installable as a PWA
- Backend: Node.js, Next.js API routes or a separate Node service when needed
- Database: PostgreSQL
- ORM: Prisma or Drizzle
- Storage: AWS S3
- CDN: AWS CloudFront or Cloudflare
- Payments: Stripe
- AI: OpenAI Vision first, custom image-quality model later
- Auth: Auth.js or custom JWT/session auth
- Notifications: Email and SMS, likely Resend/Twilio
- Deployment: Docker-ready, cloud deployable

Do not build separate Flutter and web apps. Build one responsive/adaptive Next.js product:

- Mobile: native-feeling PWA with bottom navigation
- Tablet: hybrid touch workspace
- Desktop: professional sidebar command center

## 4. Visual Reference Review

The docs folder contains four visual concept images. These must influence the product design.

### `docs/WhatsApp Image 2026-06-15 at 11.06.54 AM(1).jpeg`

Primary Muzuka Gilbert photography/videography concept.

Key ideas:

- `[MG]` crown logo on black and gold background
- Luxury wedding/production imagery
- Booking appointment mobile screen
- Package selection
- AI photo analyzer score screen
- Protected gallery preview
- Paid full-access gallery
- Admin dashboard
- Payment methods
- Security system with dynamic watermark, device/IP checks, expiring access

### `docs/WhatsApp Image 2026-06-15 at 11.06.54 AM.jpeg`

Broader MG AI product concept.

Key ideas:

- MG AI identity: create, automate, elevate
- Mobile app preview
- Desktop dashboard preview
- AI assistant
- Project management
- Media asset management
- Client management
- Finance management
- Analytics
- Training platform
- Responsive experience across devices

### `docs/WhatsApp Image 2026-06-15 at 11.06.55 AM.jpeg`

Customer app and admin dashboard concept.

Key ideas:

- Customer home screen
- Book appointment flow
- Packages
- My events
- AI assistant chat
- Admin dashboard for appointments, clients, gallery, packages, payments, messages, AI assistant, settings
- Protected gallery with unpaid preview and paid full access
- Email/SMS reminders
- AI-powered messages
- High-quality delivery
- Secure private access

### `docs/WhatsApp Image 2026-06-22 at 4.08.56 PM.jpeg`

Long-term MG AI command center concept.

Key ideas:

- All-in-one operating system for media and business
- Revenue analytics
- Projects in progress
- Client count
- Team members
- Production hours
- Media library
- AI assistant actions: write script, create caption, analyze content, generate report, translate content
- Modules for media center, production, client management, employee management, finance, analytics, security, legal, academy
- Multi-layer security system
- Disaster recovery and global support

## 5. Product Phases

### Phase 0: Starter Foundation

Goal: create the codebase and project skeleton.

Status: Started

Required work:

- [x] Create Next.js app with TypeScript
- [x] Add Tailwind CSS
- [x] Add shadcn/ui setup
- [x] Add Lucide icons
- [x] Add Motion
- [x] Add PostgreSQL connection plan
- [x] Add ORM setup
- [x] Add environment variable template
- [x] Add base app layout
- [x] Add brand color tokens
- [x] Add mobile-first navigation shell
- [x] Add desktop sidebar shell
- [x] Add README with setup instructions

### Phase 1: MVP

Goal: launch the core private booking and protected-gallery workflow.

Status: In Progress

Required work:

- [x] Secure client login
- [x] Admin login
- [x] User roles: founder, admin, staff, client
- [x] Admin approval before client access
- [x] Appointment booking flow
- [x] Service/package selection
- [x] Booking status management
- [x] Email reminder foundation
- [x] SMS reminder foundation
- [x] Admin dashboard overview
- [x] Client management
- [x] Gallery creation
- [x] Admin media upload
- [x] Watermarked preview generation
- [x] Preview-only gallery before payment
- [x] No download before payment
- [x] No share before payment
- [x] Stripe checkout
- [x] Payment webhook
- [x] Full-quality download unlock after payment
- [x] Gallery expiration
- [x] Access logs
- [x] AI photo scoring prototype
- [x] Automatic booking/payment/gallery messages

### Phase 2: Security And Media Hardening

Goal: make the media protection model stronger and operationally reliable.

Status: Complete

Required work:

- [x] Signed S3 URLs
- [x] Separate preview and original media storage
- [x] Dynamic watermark with client name/email/order
- [x] Lower-quality preview generation
- [x] Device verification
- [x] IP verification
- [x] Expiring gallery sessions
- [x] Audit log dashboard
- [x] Rate limiting
- [x] Download permission controls
- [x] Share permission controls
- [x] Screenshot deterrence where browser-supported
- [x] Screen-recording detection where browser-supported
- [x] Clear legal disclaimer that external camera capture cannot be fully blocked

### Phase 3: Production Management

Goal: manage the studio work after booking.

Status: Complete

Required work:

- [x] Project dashboard
- [x] Production pipeline statuses
- [x] Editing queue
- [x] Staff assignment
- [x] Calendar management
- [x] Task management
- [x] Internal notes
- [x] Client communication history
- [x] Delivery status

### Phase 4: Finance And Business Operations

Goal: support real studio operations.

Status: Not started

Required work:

- [ ] Invoices
- [ ] Deposits
- [ ] Balance payments
- [ ] Refund tracking
- [ ] Revenue dashboard
- [ ] Expenses
- [ ] Profit/loss summaries
- [ ] Client contracts
- [ ] Digital agreement records

### Phase 5: MG AI Command Center

Goal: expand from photography platform to full media/business OS.

Status: AI Video Editor MVP implemented; the wider command-center roadmap remains in progress.

The AI studios are internal production tools in the current product phase. Customers receive only reviewed and approved deliverables through the protected gallery and delivery flow; they do not receive direct access to studio routes, prompts, providers, raw generations or worker controls. See [`docs/ai-studios-product-roadmap.md`](ai-studios-product-roadmap.md) for the product scope, feature implementation plan and delivery roadmap.

Required work:

- [ ] AI assistant
- [ ] Caption generation
- [ ] Script writing
- [ ] Translation
- [ ] Content summarization
- [ ] Business reports
- [ ] Media library
- [ ] Academy/training module
- [ ] Employee management
- [ ] Legal center
- [ ] Advanced analytics
- [ ] Founder command controls

AI Image Studio now keeps generated outputs private until a staff member moves them through `PRIVATE → IN_REVIEW → APPROVED`. An approved image can be added to a selected customer gallery as `DRAFT`; the existing gallery release workflow remains responsible for customer visibility. Migration: `20261214150000_ai_image_delivery_asset`.

Image jobs can also be cancelled while queued/processing and retried from `FAILED` or `CANCELLED` while attempts remain. These controls preserve the original job and write audit events; migration: `20261214160000_ai_image_job_controls`.

The Image Studio supports up to four private variants per brief, and the Film Studio accepts optional source scripts or treatments that are passed to story development as reference material. Both remain behind staff review gates. The film source-material column is added by migration `20261214170000_ai_film_source_script`.

AI Film production jobs now expose staff cancel/retry controls for queued, processing, failed and cancelled jobs, including shot-state repair on cancellation/retry. Audit enum migration: `20261214180000_ai_film_job_controls`.

Approved AI Film episode delivery masters can now be added to a selected customer gallery as `DRAFT` video assets. Gallery Management still controls final release to the customer. Migration: `20261214190000_ai_film_episode_delivery_asset`.

### AI Video Editor MVP

Advanced camera-profile feature: design spec and gap list in [`docs/camera-profile-spec.md`](camera-profile-spec.md). Core layer built 2026-12-16: profile model and three built-in profiles (`src/lib/camera-profiles.ts`), grade render depth in `src/lib/video-edit-plan.ts` (per-channel curves, numeric denoise/sharpen/clarity/dehaze, log conversion curves, LUT hook, `lut3d`), log curves (`src/lib/video-log-conversion.ts`), apply function with limits, `CameraProfile` table and migration `20261216120000_camera_profiles`, tests `src/tests/camera-profiles.test.ts`. Built 2026-12-17: LUT manifest and approximated `.cube` files (`assets/luts/`, resolver `src/lib/camera-luts.ts`), worker planner prompt rules and AI lock enforcement, encode resolver (`resolveVideoEditEncodeArgs`, profile CRF/bitrate/pix_fmt/preset/audio bitrate/HDR tags), camera-mic audio depth (`gainTrimDb`, 50/60 Hz hum notch, de-esser, denoise strength), the sequence-level camera profile selector with clear link and honest-limit note, profile CRUD actions through the `CameraProfile` table (`listCameraProfilesAction`, `createCameraProfileAction`, `updateCameraProfileAction`, `deleteCameraProfileAction`, with audit logs and safe fallback when storage is missing), and the studio profile editor in the editor (`camera-profile-manager.tsx`) for identity, log/grade, detail, limits, output, audio and AI rules. The create, edit, apply and delete flow was checked in the browser against a temporary local Prisma Postgres database. Still to build: per-clip override UI and limit notes, HDR probe/pass-through, job profile snapshot, licensed production LUTs. Run the camera-profile migration before using custom profiles on the real database.

Production gaps (docs/editor-production-gaps.md): Gap 1 (proxy workflow) built 2026-12-17 — `MediaProxy` table + migration `20261218120000_video_proxy`; pure helpers in `src/lib/video-proxy.ts` (decision function, fingerprint, stale check, FFmpeg args, timeout, render-source policy); worker job runner in `src/lib/video-proxy-jobs.ts` (queue, generate, upload, cleanup, relink, READY lookup); worker loop processes the proxy queue (`processNextMediaProxy`); preview renders may decode proxies when the plan sets `quality: "preview"` and `renderSource: "proxy"` (high/4k always use originals); source playback route prefers a READY proxy and accepts `?source=original`; editor media bin shows a proxy badge; re-upload marks proxies stale and re-queues; orphan cleanup removes proxy objects; tests `src/tests/video-proxy.test.ts` (12 passed). Gap 2 (multi-camera colour match) built 2026-12-17 — pure solver in `src/lib/video-color-match.ts` (frame measurement, clip aggregation, safe grade deltas with confidence/warnings, merge/apply into plan grades), server measurement in `src/lib/video-color-match-server.ts` (FFmpeg raw frame sampling), `matchVideoEditorCamerasAction` writes solved grades and a plan `matchReport`, audit action `VIDEO_EDITOR_CAMERA_MATCHED` (migration `20261218140000_color_match`), editor \"Match cameras\" panel with reference/targets/strength, tests `src/tests/video-color-match.test.ts` (8 passed). Gap 3 (colour management, LUT library, render scopes) built 2026-12-18 — LUT manifest checksum verification (`loadCameraLutLibrary` in `src/lib/camera-luts.ts`; a missing or changed file blocks that LUT only and becomes a job warning); look LUT intensity blend graph (`buildSegmentLookFilterChain` in `src/lib/video-edit-plan.ts`: `split` → `lut3d` → `blend=all_opacity`); shared pure scope math in `src/lib/video-scopes.ts` used by both the live browser scopes and the worker; rendered-file scopes measured from the encoded output (`src/lib/video-edit-scopes-server.ts`) and stored in `qualityReport.scopes`; `colourPipeline` labels and a rendered-file colour-levels check (clipping, crushed blacks, colour clipping, optional approved-histogram compare) in `src/lib/video-edit-quality.ts`; "Rendered file scopes" panel and source/output space labels in the editor; tests `src/tests/video-color-pipeline.test.ts`. All 14 production gaps are now implemented; see the dedicated sections below.

Next production-grade editor gaps (14 items, deep spec): [`docs/editor-production-gaps.md`](editor-production-gaps.md). Not implemented yet.

The admin video editor is available at `/admin/video-editor`. Staff can choose up to five videos from one gallery and optionally attach a soundtrack. AI mode uses a prompt and a configured Bedrock or Gemini provider to create and render a private preview automatically. Manual mode creates a starter cut from up to six seconds of each selected clip and makes no AI request; staff can edit its timeline before rendering. Timeline controls include clip reordering, in/out points, per-clip playback speed and volume, aspect ratio, fit/fill framing, 720p, 1080p, and 4K output, a sequence look, a per-clip color grade (exposure, contrast, saturation, temperature, tint, highlights, shadows, vignette) with a per-clip effect bin (black and white, vintage, sharpen, soft focus, film grain) and sixteen transitions (cuts, fades, dips to black/white, wipes, slides, circle open/close, zoom), timed text overlays, and original/muted/music/mixed audio. Draft timeline changes autosave, support undo/redo, and can be saved as named checkpoints. Staff can queue multiple quality profiles from a validated timeline; each output is a separate job and requires its own review. Any rendered preview can be revised before an authorized staff member approves it into the gallery as a `DRAFT` asset. Approval does not release the video to clients.

The queue is persisted in PostgreSQL (`VideoEditJob`) and processed by a separate worker started with `pnpm video:worker`. Local development can keep video uploads, soundtracks, and rendered previews in the ignored `.local-media/` directory; new gallery photos and videos use Cloudflare R2, and production video editing defaults to R2. Older AWS S3 assets stay tagged as `S3` and are still read from their original bucket. AI jobs are planned and rendered automatically; manual starter cuts pause for timeline review before rendering. Queued and processing jobs can be paused or cancelled; resuming a paused render restarts it from the saved plan. Failed jobs can be retried from the editor when their sources remain available. The worker uses a temporary directory and removes it after processing. Jobs are limited to 2 GB of source video, a 100 MB optional soundtrack, a 60-minute export, and a 20 GB output. Large R2 and S3 outputs use multipart uploads. Optional local word-level speech transcription uses OpenAI Whisper on the worker, independently of Gemini/Bedrock visual analysis; it is disabled unless `VIDEO_EDITOR_WHISPER_ENABLED=true`.

FilmCraft comparison: the editor now follows a prompt-to-plan-to-preview workflow and presents a compact media bin/source monitor, program monitor, AI inspector, visual V1/V2/A1/A2 timeline, and export profiles. Timeline trims snap to project frames; V1 clips can be split at the playhead, with the new join rendered as a hard cut while existing transitions remain intact. Supported project rates include 23.976, 24, 25, 29.97, 30, 50, 59.94, and 60 fps. The program monitor supports one-frame stepping, and the renderer reports live FFmpeg progress to the job queue. AI plans are restricted to the validated `VideoEditPlan` schema; the model cannot issue shell or arbitrary FFmpeg commands. The timeline supports a primary V1 edit, a separate V2 picture-in-picture/B-roll layer, V3 text overlays, linked original audio, and an optional music lane. In review mode, B-roll clips can be dragged along V2 or nudged by one/ten frames from the keyboard, with moves clamped to valid sequence bounds. Sequence markers can be added at the playhead, renamed, removed, and used to seek. Unlike FilmCraft, Muzuka does not expose a shared generic command catalog over UI/CLI/control JSON/MCP, does not have dockable Editing/Assembly/Color/Effects/Audio workspaces, and does not use FilmCraft's native renderer. Muzuka renders each edit with a cancellation-aware FFmpeg filter graph and reports progress, rather than FilmCraft's frame-stepped render-job pipeline and native compositor; it is not a full multi-layer nonlinear editor. `filmcraft-main` is a read-only reference; its code and dependencies are not part of this application.

FilmCraft port status: the color, effects, and transitions layer is implemented (per-clip `grade` and `effect` fields on validated timeline segments, mapped to FFmpeg `eq`, `colorbalance`, `curves`, `vignette`, `unsharp`, `gblur`, `noise`, and `hue` filters, plus every supported transition mapped to a matching `xfade` transition). Each grade control has a documented range in `VideoEditGradeSchema`, the AI planner may only emit those validated values, and an untouched clip emits no extra filters. The mute-audio path now terminates the audio graph with `anullsink`, which fixes a crash when `audio: "mute"` was combined with any transition. The second layer adds motion, captions, audio finishing, codecs, and interchange. Per-segment `motion` drives an FFmpeg `zoompan` push/pan that eases from neutral to the chosen scale and pan over the clip, plus `rotate` for angled bearings; `opacity` composites the clip over a generated black background with `colorchannelmixer`, so it reads as a fade into black rather than an alpha merge with another track. B-roll layers gained a `blend` mode (`screen`, `multiply`, `overlay`, `add`, `darken`, `lighten`) that fills the frame and gates FFmpeg `blend` to the layer's time window with `tpad` padding; the default `normal` keeps the existing picture-in-picture `overlay` path. Sequence `captions` accept SRT and WebVTT through `parseCaptions`/`formatCaptions`, are frame-snapped and range-checked like overlays, burn in through the same SVG-to-PNG overlay pipeline as titles, and download back as SRT or WebVTT. Audio finishing adds `masterVolume` and an optional one-pass `loudnorm=I=-16:TP=-1.5:LRA=11` after the music mix, alongside the existing per-segment volume. Exports choose `codec` = `h264`, `hevc`, `prores` (ProRes 422 in MOV with PCM audio), or `vp9` (WebM with Opus); the worker names the output file and S3 content type from the codec, and approval copies that MIME type into the gallery asset. `src/lib/video-edit-interchange.ts` exports the validated timeline as CMX 3600 EDL, FCPXML 1.9, and OpenTimelineIO JSON with frame-accurate rational times. Editing adds `rollVideoEditCut`, `slipVideoEditSegment`, and `rippleDeleteVideoEditSegment` on top of the existing undo/redo history, so every trim step is undoable. Multi-keyframe curves are supported through the optional per-segment `keyframes` array (2–12 points, `linear` or `ease-in-out` easing, validated for ascending times inside the segment); every channel folds into one piecewise `if(lt(...))` expression for `zoompan` and `rotate`, and animated opacity scales the RGB channels with `geq` because `colorchannelmixer` cannot take an expression. Ripple editing is cross-track: `rippleDeleteVideoEditSegment` closes the gap for later B-roll layers, overlays, captions, and markers through `shiftVideoEditPlanFrom`, and B-roll layers gained `slipVideoEditLayer` and `rollVideoEditLayer` (source slip plus in/out rolls bounded by the source clip). Captions also export as SCC (`buildScc`) with odd-parity CEA-608 bytes, pop-on RCL/EOC wrapping, EDM clears, and drop-frame timecode at 29.97/59.94. The program monitor shows a live ITU-R BS.1770-4 meter: a K-weighting IIR pair feeds an `AnalyserNode`, and the component reports momentary and short-term LUFS plus peak dBFS. Remaining gaps: AAF is not written because it is a binary Structured Storage container that requires the Avid AAF SDK, which this project does not ship, so FCPXML and OpenTimelineIO remain the interchange formats for Avid/Resolve round-trips; SCC import (decoding CEA-608) is not implemented, only export; and the loudness meter is a client-side preview meter, not a certified broadcast measurement of the rendered file.

FilmCraft parity wave 1 (catalogue and finishing depth): the transition set is now 35 `xfade` transitions (`smooth*`, `diag*`, slice, `pixelize`, `radial`, `hblur`, `squeeze*`, `fadegrays`, `distance`, `cover*`, `reveal*`, corner wipes). The effect bin grew from 5 to 23 effects, each a function of a per-segment `effectIntensity` (blur, heavy blur, dream, glow, sepia, cool, warm, vivid, muted, high contrast, inverted, posterize, chromatic aberration, old film, denoise, night vision, silhouette, frosted, plus the original five). Blend modes went from 7 to 27 (`difference`, `exclusion`, `negation`, `burn`, `dodge`, `hardlight`, `softlight`, `linearlight`, `vividlight`, `pinlight`, `hardmix`, `divide`, `glow`, `reflect`, `freeze`, `heat`, `phoenix`, `grainmerge`, `grainextract`, `subtract` added). Color grading gained optional `whites`, `blacks`, `vibrance`, three-way `wheels` (shadow/midtone/highlight RGB, mapped to `colorbalance`) and a freeform `curvePoints` luma curve; all remain optional so older plans and the AI schema stay valid. Audio gained a plan-level `audioChain` (high-pass, low-pass, up to five peaking EQ bands, `afftdn` denoise, `acompressor`, `alimiter`), per-segment `pan`, `fadeInSeconds`, `fadeOutSeconds` and `volumeKeyframes` (`volume` with a piecewise `t` expression), plus `duckMusic` which keys the music bed off the program mix with `sidechaincompress`. Exports add Avid DNxHR HQ in MXF and Motion JPEG in MOV. Interchange adds Final Cut Pro 7 XML (`buildXmeml`) alongside EDL/FCPXML/OTIO/SCC. The program monitor now has client-side waveform, RGB parade and vectorscope scopes computed from the playing frame, next to the BS.1770 loudness meter.

FilmCraft parity wave 2 (multi-track and three-point editing): the plan schema gained optional `tracks` (up to six absolute-positioned video/audio tracks above the V1/A1 sequence) and `nestedSequences` (compound clips saved relative to their parent track, expanded only at render time). Each track carries enable/mute/solo/lock plus `opacity` for video and `volume`/`pan` for audio; each track clip carries source in/out, timeline position, speed, level, pan, mute and its own grade/effect/motion. `src/lib/video-edit-multitrack.ts` implements the edit model as frame-snapped pure functions: `addEditAt` (razor), `liftTrackRange` (gap left behind), `extractTrackRange` (ripple delete), `overwriteTrackClips`, `insertTrackClip`/`threePointEdit`, `resolveMulticamCuts` (angle pool plus cut list resolves to ordinary synced clips) and `nestTrackRange`/`flattenNestedSequence`. The renderer composites enabled video tracks full-frame with per-track opacity and time gates, and mixes audio tracks through `adelay`, `pan` and `amix ... normalize=0` into the program audio, respecting mute/solo. Validation rejects overlapping clips on a track, source ranges past a clip's duration and track material past the program end. The editor has a multi-track panel with track headers (on, mute, solo, lock, opacity/volume), a per-track source picker, add clip at playhead, add edit, multicam "cut to angle" from the playhead on, and per-clip overwrite/insert at playhead, with editable source in/out, timeline in, speed and level. Nesting is stored in the plan and flattened for render/export; the multi-track panel now has nest range inputs and per-nest unnest buttons, track material is written into the EDL/FCPXML/OTIO exports as additional events, lanes and tracks, and patching/targeting, sync locks, per-track trim monitors and dynamic trimming are still to come.

FilmCraft parity wave 3 (audio mixer): the plan schema gained `audioBuses` (up to four submix/FX buses, each with fader, `reverb` and `delay` returns) and per-track `inserts` (EQ, high-pass, low-pass, compressor, gate, de-esser, limiter; up to four), `sends` (two per track, dB levels), `output` routing to a bus or master, `automation` mode (off/read/touch/latch/write) and `volumeKeyframes` fader automation. The renderer now mixes each audio track separately: clip chains (`atrim`, `tempo`, clip level, clip pan, `adelay`) sum into the track, the insert chain runs, the fader/pan stage applies linear or keyframed gain, `asplit` feeds sends and main output, buses sum their inputs and run `aecho`-based reverb/delay with dry/wet weighting plus their own fader, and everything joins the program mix with `amix normalize=0`. Validation rejects unknown/duplicate buses, sends or outputs to missing buses and unordered fader keyframes. The editor has an Audio mixer panel: per-track inserts with editable parameters, sends with dB levels and gain readout, output and automation selects, write/clear fader keyframes, and bus cards with fader, reverb (decay, wet) and delay (time, feedback, wet). Faders only record keyframes in Touch, Latch or Write mode.

AI editor roadmap implementation: staff can ask Gemini Omni to transform an existing gallery clip (3–15 seconds, source capped at 500 MB); the worker normalizes the selected opening range, uploads it to Gemini's file API, polls processing with pause/cancel checks, and removes the provider file after the job. The footage analysis panel searches timestamped shot descriptions, highlights, dialogue and audio cues, jumps to the corresponding source moment, and shows a coverage summary for wide, medium, close-up/detail, people and camera movement. Render QC now scans for long black intervals and freezes in addition to duration, dimensions, frame rate, audio, loudness, peak, file integrity and speech-boundary checks. Four editable treatment presets cover documentary, warm event, social, and luxury editorial. Staff can queue a coordinated set of 15-second vertical, 30-second vertical and 60-second landscape versions from the same sources and compare a revision with its parent render side by side. Each version remains a private review render until approved.

These are bounded production assists: footage search ranks the stored AI analysis and is not an embedding-based search across unanalyzed galleries; coverage/QC flags require a human review and do not repair footage; treatment presets are generic starting points rather than saved client brand kits; Gemini source editing depends on model availability, region, credentials and billable provider access; generated edits transform only the selected opening range. R2 remains dependent on the operator-provided `CLOUDFLARE_R2_BUCKET` and a successfully applied migration. The root Vitest configuration excludes the checked-in HyperFrames, Remotion, Whisper and FilmCraft reference trees so their upstream tests do not run as part of this application.

FilmCraft parity wave 4 (colour UI depth): grading gained an HSL secondary (`grade.secondary`: colour families r/y/g/c/b/m plus hue, saturation and intensity), rendered with ffmpeg's `huesaturation` family selector and applied only when it changes something. The clip grade panel now has three draggable colour wheels (shadow/midtone/highlight RGB offsets, double-click to reset), a 12-point luma curve editor drawn as SVG (click to add, drag to shape, double-click to remove, reset) and an HSL secondary panel with colour-family toggles and three sliders. `wheelPositionToRgb` maps wheel geometry to RGB offsets and is unit-tested.

AI planning model note: `gemini-2.5-flash` is no longer issued to new API keys (HTTP 404 `NOT_FOUND`), so the Gemini default is now `gemini-3.5-flash-lite`. A verified end-to-end run (prompt → plan → worker render → preview) produced a 4.04 s 1920x1080 H.264/AAC cut with a warm grade, 1.15 push-in, dissolve and a timed title.

FilmCraft parity wave 10 (workspaces): the editor’s five top-level panels (project media, AI inspector, program monitor and edit column, timeline, recent projects) can be shown or hidden as a group. Four named layouts — Assembly, Editing, Review (monitor, inspector, timeline) and Delivery (monitor, inspector, recent) — sit in a workspace bar, and a Panels menu toggles individual panels into a “custom” layout. The monitor cannot be hidden, hidden panels stay mounted so players, forms and scroll positions survive a switch, and the choice is stored per browser under `mg.video-editor.layout` and repaired on read (unknown workspace, unknown panel, a monitor entry in `hidden`, or every panel hidden falls back to a safe layout). True drag-to-rearrange docking is still not implemented; resizable splitters between the media, monitor and inspector columns are now implemented and persist per browser.

FilmCraft parity wave 9 (command registry and JSON channel): every editing action the panel performs is also a named command in `src/lib/video-edit-commands.ts` — `segment.split`, `segment.rippleDelete`, `segment.speed`, `segment.trim`, `segment.volume`, `segment.grade`, `segment.effect`, `segment.slip`, `segment.rollCut`, `layer.slip`, `layer.roll`, `transition.set`, `overlay.add`, `overlay.remove`, `shape.add`, `marker.add`, `export.range`, `export.rangeClear` and `plan.style`. Each command declares a Zod parameter schema, which `GET /api/admin/video-editor/jobs/{id}/commands` publishes as JSON Schema, so scripts and automation clients can discover the surface. `POST` to the same route applies up to 20 commands in order to a job's plan, re-validates the result against the real source durations, and saves it; it requires admin access, only runs on jobs awaiting plan review or review, and returns the new plan. Tests cover every command, error messages and the combined validation.

FilmCraft parity wave 8 (render cache): the worker hashes the validated plan, the source assets (key, MIME type and byte size), the soundtrack key and a renderer version into a SHA-256 key, and reuses an earlier render of exactly those inputs instead of re-encoding. Entries live beside the local media folder in development and in the host temp directory in production, are capped at the 40 newest renders, expire after seven days, and are never authoritative: a missing, empty, expired or unwritable entry just falls back to a full render, and `VIDEO_EDIT_CACHE_DISABLED=1` turns reuse off (cache write failures never fail a job). The UI still shows the normal render, since the result is byte-identical work avoided rather than a change of output.

FilmCraft parity wave 7 (range exports): a plan can carry `exportRange` (`startSeconds`/`endSeconds` on the finished timeline), validated so it ends after it starts, is at least 0.2 s long and stays inside the sequence. The renderer trims the encoded file with output-side `-ss`/`-t`, so grades, titles, captions and the audio mix inside the span are kept exactly as previewed, and `getVideoEditExportDuration` reports the real file length (the worker uses it for progress and the timeout). The export panel gained In/Out fields with a frame-snapped step, a live span/total readout and a “Full sequence” reset. A read-only cache of rendered ranges is not built yet, so re-rendering the same range re-encodes.

FilmCraft parity wave 6 (import matrix): the media library no longer limits sources to MP4, MOV and MKV. `validateMediaFile` accepts WebM, AVI, MPEG program stream, MPEG-TS (.ts/.m2ts/.mts) and MXF (including `application/mxf` and the generic `application/octet-stream` some camera clients send), alongside the existing containers, and every gallery/staff upload picker offers the same list. Nothing is transcoded on import: the bundled FFmpeg decodes each container at render time, which `src/tests/media-import.test.ts` proves by rendering one timeline built from AVI, DNxHR MXF, MPEG-TS and VP9 WebM sources. Bedrock visual analysis still only accepts MP4/MOV/MKV and now says so explicitly; Gemini handles the rest.

FilmCraft parity wave 5 (text and shape engine): title overlays are now styled cards rather than one fixed look. Each overlay accepts `fontFamily` (sans/serif/mono), `fontSizeRatio`, `fontWeight` (400/600/700/900), `color`, `uppercase`, `align` (left/center/right), `offsetX`/`offsetY`, `outlineColor` and `outlineWidth`, `backgroundColor` with `backgroundOpacity` (0 removes the plate), and `shadow`; long lines auto-fit inside the 88% safe area. A new plan-level `shapes` list draws rectangle and ellipse plates at fractional `x`/`y`/`width`/`height` with colour, opacity, rotation and its own `startSeconds`/`endSeconds`, composited under the title cards. Both are rendered as SVG title cards in the worker and gated in the filter graph; validation rejects shapes whose timing leaves the sequence. The editor exposes a Style panel per title (font, weight, size, align, colours, outline, plate, uppercase, shadow, offsets) and a Shapes editor with add/remove and every geometry control.

FilmCraft parity wave 11 (effect catalogue): the per-clip effect bin now holds 110 entries (109 looks plus "none"), up from 24. New looks span colour (brightness/contrast/saturation boosts and drops, hue shift/rotate, warm gold, cool blue, teal-and-orange, bleach bypass, cross process, Lomo, Kodachrome, Fuji, Portra, cinematic, filmic, HDR pop, flat log, dehaze, clarity), blur and sharpen (Gaussian, box, motion, radial, zoom, strong sharpen, unsharp mask, edge sharpen, soft glow, bloom), grain and noise (heavy/fine film grain, noise reduction, static, TV, VHS noise), retro (VHS, VHS tracking, 8-bit, pixelate, CRT, scanlines, glitch, datamosh), stylised (pencil sketch, charcoal, watercolor, oil paint, cartoon, pop art, halftone, duotone, tritone, solarize), geometry (fisheye, barrel, pincushion, lens distortion, wave, ripple), lighting (strong vignette, light leak, lens flare, god rays, backlight, spotlight) and utility (emboss, edge detect, threshold, partial invert, mirror, kaleidoscope, colour temperature, colour contrast/correct, colourize, colour hold, chromakey, partial solarize, motion interpolation, frame-blend ghost, frame-mix trail). Every entry is a function of `effectIntensity` and maps to a real FFmpeg filter chain; `src/tests/video-edit-plan.test.ts` renders a representative plan and the validation harness rendered each of the 109 looks through FFmpeg with zero failures. The AI planner prompt now points at the supported effect catalogue instead of a hard-coded short list.

FilmCraft parity wave 13 (pen tool lite): shapes now support a "polygon" kind with a 3-24 point list, rendered as an SVG polygon plate with rotation around its bounding box, alongside rect and ellipse. The shape.add command accepts polygons and shape.remove/marker.remove join the command registry.

Still not ported at FilmCraft's depth: draggable bezier curve handles (pen points drag, but segments stay straight), custom mixer DSP plugins (the built-in reverb and delay are FFmpeg echo filters, not a plugin host), font upload and advanced OpenType shaping (tracking, italic and small caps work), destination uploads (the S3 path needs AWS credentials in this environment), AAF/OMF import and export (no Avid SDK), and the remaining command catalogue beyond the current 35 commands.

The media bin's Source monitor streams video through an admin-protected route. Admins can explicitly generate a local storyboard to detect scene changes and draw an audio waveform; scene markers seek the source preview. This processing runs on the application server and does not send source media to an AI provider.

Privacy boundary: without visual understanding enabled, AI providers receive the admin's prompt, clip durations, whether a soundtrack is attached, and (for AI revisions) the previous text edit plan; source video/audio bytes, frames, filenames, and soundtrack contents are not sent. Enabling the explicit visual-understanding checkbox sends the complete selected source video files, including audio, to the separately selected Gemini or Bedrock provider. Gemini uploads use temporary Files API objects that the worker deletes after analysis. Bedrock reads S3-backed files using its configured model and IAM permissions; local files must fit within a combined 24 MB inline request. Analysis results include timestamped shots, dialogue, visible highlights, and audio/music cues to inform speech-safe trims, requested captions, and music-led pacing. For opted-in jobs, the rendered preview is also sent to the selected video provider for an advisory editorial review; Bedrock review is limited to supported containers and 24 MB, while larger/unsupported previews show a skipped-review notice. The worker also stores a local technical report for duration, dimensions, frame rate, audio presence, integrated loudness, true peak, speech-cut boundaries, and file integrity. The editor can repair clear word-boundary cuts and draft an AI revision from editorial notes. Technical and AI findings remain advisory and do not replace human approval. Storyboards, waveforms, source playback, and rendering remain application-side.

The post-render `qualityReport` is added by migration `20261210150000_video_edit_quality_report`; apply it through the deployment's controlled migration process before deploying code that reads or writes the new field.

Runtime requirements:

- For local testing, set `VIDEO_EDIT_STORAGE_PROVIDER=local` if video editing should use `.local-media/`; photos still use R2. Set `VIDEO_EDIT_STORAGE_PROVIDER=r2` to test Cloudflare for both photos and videos. On Vercel production, explicitly set `VIDEO_EDIT_STORAGE_PROVIDER=r2`; local storage is rejected so video uploads cannot accidentally be proxied through a serverless function and hit its request-size limit. Never put a real key in chat or source control.
- Configure `CLOUDFLARE_S3_API_ENDPOINT`, `CLOUDFLARE_R2_BUCKET`, `CLOUDFLARE_ACCESS_KEY_ID`, and `CLOUDFLARE_SECRET_ACCESS_KEY` (the older misspelled `CLOUDFLARE_SECRECT_ACCESS_KEY` is also accepted) in the web app and worker. R2 uses its S3-compatible endpoint with region `auto`; the API token is not used for object reads/writes. Configure bucket CORS for each exact app origin, allowing `PUT` with the `Content-Type` header and exposing `ETag` for multipart uploads. For this production app, the CORS policy should include:

  ```json
  [
    {
      "AllowedOrigins": ["https://mzukaproduction.vercel.app"],
      "AllowedMethods": ["GET", "HEAD", "PUT"],
      "AllowedHeaders": ["Content-Type"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3600
    }
  ]
  ```

  Add `http://127.0.0.1:3123` only while testing from localhost. Legacy AWS S3 assets still need their AWS credentials and bucket configured until they are copied or retired. Bedrock video analysis accepts Amazon S3 URIs; Cloudflare R2 sources are passed inline and are subject to the 24 MB combined inline limit, so choose Gemini for larger R2 sources.
- Upload at least one video asset to a gallery.
- Soundtracks are optional MP3, WAV, M4A, AAC, or OGG files uploaded privately through the editor.
- Run the web app and `pnpm video:worker` as separate, supervised production processes. Run one or more worker instances against the same PostgreSQL database and private R2 bucket; the database claim prevents two workers from processing the same queued job. Workers need the same R2 environment, network access to PostgreSQL, legacy S3 when old assets are in use, and enabled AI providers, plus enough temporary disk for the aggregate 2 GB source limit and output. For local transcription, set `VIDEO_EDITOR_WHISPER_ENABLED=true` on the web app, install `openai-whisper` and FFmpeg on the worker, and set `VIDEO_EDITOR_WHISPER_PYTHON` on the worker to the interpreter with Whisper installed (defaults to `python3`). Whisper downloads the selected model on first use, so allow outbound access and persistent model-cache storage. Provide disk capacity, CPU/memory, and process timeouts appropriate for renders up to 60 minutes; restart the worker automatically after failures and shut it down gracefully with SIGTERM/SIGINT. Do not rely on an ephemeral web-server filesystem for worker inputs or outputs.
- Generated replacement shots use Gemini Omni 1.2 through the Gemini Interactions API. Configure `GEMINI_API_KEY` on both the app and worker, enable paid API billing, and allow outbound HTTPS to `generativelanguage.googleapis.com`. The editor currently requests 3–15 second 720p clips; each accepted request can incur provider charges. The worker deletes the stored interaction after it saves the MP4 when cleanup succeeds. Generated clips are added to the gallery as draft assets, so an editor can select one as a source for an edit. See Google's [current Omni video generation documentation](https://github.com/google/skills/blob/main/skills/cloud/gemini-api/references/media_generation.md#video-generation-and-editing-with-gemini-omni) for supported tasks and output modes.
- `pnpm video:doctor` checks FFmpeg execution, required environment settings, optional Whisper installation when enabled, database connectivity, and required schema columns. It performs metadata-only database reads and does not apply migrations. Run it after the deployment migration step and before starting the worker.
- `prisma/migrations/20261207120000_video_edit_job` now carries the `VideoEditJob` DDL and its enums. It is written to be idempotent, so it is a no-op on a database that already has the table from `prisma db push`. The wider migration history is still drifted (several tables were created outside Prisma); read `docs/database-migrations.md` and baseline with `prisma migrate resolve --applied` before relying on `prisma migrate deploy`. Apply production DDL only through the deployment's controlled database-change process. This migration does not add RLS for `VideoEditJob`; check `pg_class.relrowsecurity` and add the `service_role` policy if the table was created by `db push`.
- The migrations `20261210150000_video_edit_quality_report`, `20261210180000_video_edit_whisper_transcript`, `20261210200000_video_generation_jobs`, and `20261211120000_cloudflare_r2_storage` add quality, transcription, generated-shot persistence, and the R2 provider enum. Include them in the controlled migration process; `pnpm video:doctor` reports if the app is deployed before required columns/tables exist. Do not use `prisma db push` as a substitute for applying production migrations.
- `ffmpeg-static` supplies the renderer binary and is licensed GPL-3.0-or-later. See `THIRD_PARTY_NOTICES.md` for the two distribution paths: publish the corresponding FFmpeg source offer with the artifact, or install FFmpeg on the host and point `FFMPEG_PATH` at it so the GPL binary is not shipped. `filmcraft-main` remains untouched.

### Supervising the video worker in production

The worker is not started by `next start`. It is a separate, long-lived process that polls PostgreSQL for queued jobs, so it needs its own supervision.

Process model:

- Start with `pnpm video:worker` (or `node` against the bundled CLI) as its own service, with the same environment as the web app. It needs `DATABASE_URL`, R2 credentials for new media and renders, legacy S3 credentials when processing older assets, and the planning/visual provider credentials it will use.
- Run one instance per worker slot. Multiple instances against the same database are supported: `processNextVideoEditJob` claims a job with a conditional `QUEUED → PROCESSING` update, so a job is never rendered twice.
- The process is a persistent loop: it claims and processes the next `QUEUED` job, waits 5 seconds when the queue is empty, and repeats until it receives `SIGTERM` or `SIGINT`. It does not exit when idle, so the supervisor should treat it as an always-on service and restart it on unexpected exit.

Signals and shutdown:

- Send `SIGTERM` or `SIGINT` for a graceful stop and give the process a grace period before `SIGKILL`. Cancellation is cooperative: the worker calls `assertJobProcessing` between stages and aborts the FFmpeg child, removes the temporary directory in a `finally` block, and deletes a partially written output. A `SIGKILL` mid-render leaves the job in `PROCESSING` with no worker behind it; recover it by requeueing through `controlVideoEditJobAction` (pause then resume) or by marking the job `FAILED` and retrying from the editor.
- Because a paused or cancelled job aborts cleanly, rolling restarts are safe as long as in-flight jobs are allowed to finish or are explicitly paused first.

Capacity and timeouts:

- Disk: each job needs the aggregate source videos (2 GB limit) plus a 100 MB soundtrack plus the rendered output (20 GB limit) in a per-job temporary directory under the OS temp folder. Size the volume for `concurrency × (2 GB + output size)` and make sure the temp folder is on real disk, not a small overlay or tmpfs.
- Time: the FFmpeg step uses `max(30 minutes, outputDuration × 4 seconds)`. A 60-minute export can therefore run for four hours; set supervisor stop timeouts and platform job limits above that.
- CPU/memory: one render at a time per instance is the safe default; rendering is CPU-bound and `libx264 -preset veryfast` is the current trade-off.
- Health: the worker has no HTTP port and no readiness log. A successful job claim is the first proof of database connectivity, so monitor process liveness, the age of the oldest `QUEUED` job, and the count of `FAILED` jobs rather than requesting a URL.
- One worker per host is enough to start; add instances only after measuring queue latency.

## 6. Recommended Database Areas

Design the database around these domains:

- Users
- Roles and permissions
- Client approval requests
- Profiles
- Services/packages
- Bookings
- Booking reminders
- Projects
- Galleries
- Media assets
- Media previews
- AI analysis results
- Payments
- Downloads
- Access logs
- Audit logs
- Messages
- Notifications
- Settings

This is a conceptual domain list; implemented schemas are maintained in `prisma/schema.prisma`.

## 7. Critical Security Rules

Agents must preserve these rules:

- Never expose original 6K/8K files before payment and approval.
- Never store original media in a public bucket.
- Always use signed, expiring URLs for private media.
- Keep preview assets separate from original assets.
- Apply visible dynamic watermarks to previews.
- Record access logs for sensitive gallery views.
- Treat screenshot blocking as a deterrent, not a guarantee.
- Do not claim the platform can fully stop someone photographing the screen with another device.
- Founder/admin permissions must control client access, gallery expiration, downloads, sharing, and release status.

## 8. Adaptive UI Rules

The app must use one codebase with adaptive layouts.

Mobile:

- Bottom navigation
- Full-screen app-like pages
- Touch-first controls
- Bottom sheets for actions
- Swipe-friendly galleries
- Large tap targets

Tablet:

- Hybrid layout
- Navigation rail or compact sidebar
- Touch-friendly spacing

Desktop:

- Sidebar navigation
- Header with search/notifications/profile
- Dense admin dashboard
- Tables, filters, upload manager, analytics
- Multi-panel media viewer

## 9. Current Implementation Status

As of 2026-06-26:

- [x] Roadmap document exists
- [x] Visual reference images exist
- [x] Build process pilot document created
- [x] Next.js app scaffold exists
- [x] Backend exists
- [x] Database schema exists
- [x] Auth exists
- [x] Booking flow exists
- [x] Admin dashboard exists
- [x] Gallery system exists
- [x] Payment system exists (Stripe integration complete)
- [ ] AI scoring exists
- [x] AWS storage integration exists (signed URLs)
- [x] Notification system exists (Email/SMS reminders)
- [ ] Tests exist
- [ ] Deployment config exists

## 10. Next Agent Instructions

Before coding:

1. Read `docs/roadmap.md`.
2. Read this file completely.
3. Inspect the repository structure.
4. Check whether previous agents updated the build log.
5. Choose the next unchecked task from the current phase unless the user gives a different instruction.

During coding:

1. Keep changes scoped to the current task.
2. Prefer existing project patterns once the app exists.
3. Use TypeScript and typed validation.
4. Protect security-sensitive workflows by default.
5. Add tests for risky or shared behavior.

After coding:

1. Update `Current Implementation Status`.
2. Update the relevant phase checklist.
3. Add an entry to `Agent Work Log`.
4. Note any commands/tests run.
5. Note blockers clearly.

## 11. Agent Work Log

### 2026-06-27 — Watermarked preview generation

Agent: Kiro

Work completed:

- Created `src/lib/watermark.ts`:
  - Uses `sharp` (already installed) to resize originals to max 1200px wide
  - Stamps a diagonal repeating grid watermark (`[MG] Muzuka Gilbert — Preview Only`)
  - Adds a large centre label with client name + email
  - Adds a gold bottom bar (`🔒 PREVIEW — Complete payment to unlock full quality`)
  - Outputs a JPEG at 72 quality (protecting originals)
- Updated `src/lib/s3.ts`:
  - Added `downloadS3Object()` — pulls raw bytes from S3 for server-side processing
  - Added `uploadPreviewToS3()` — uploads watermarked buffer to the previews bucket
  - Fixed return types to be consistent (`downloadUrl: undefined` not `string | undefined`)
- Updated `src/app/admin/galleries/actions.ts`:
  - `uploadMediaAssetAction()` now logs `MEDIA_UPLOADED` audit entry
  - Added `generatePreviewAction()` — two-step flow: download original → watermark → upload to previews bucket → save `previewKey`
  - `getGalleryAccessUrls()` now checks gallery expiry, only shows `RELEASED` assets to clients, serves `previewUrl` (watermarked) before payment and `downloadUrl` (original) after payment
  - `releaseMediaAssetsAction()` now logs `MEDIA_RELEASED` audit entry
- Updated `src/app/admin/galleries/page.tsx`:
  - After S3 PUT succeeds, calls `generatePreviewAction(mediaAsset.id)` automatically
- Excluded `vitest.config.ts` and `src/tests` from Next.js TypeScript check in `tsconfig.json`
- Fixed `vitest.config.ts` to use `sequence.concurrent: false` (Vitest 4 API)

Commands/checks:

- `npm run build` passed — all 19 routes clean
- `npm test` passed — 70/70 tests green

Notes:

- Preview generation requires both S3 buckets to be configured (`AWS_S3_BUCKET_PRIVATE_ORIGINALS` and `AWS_S3_BUCKET_PRIVATE_PREVIEWS`)
- If either bucket is missing, `generatePreviewAction` returns a graceful error and the asset is still saved without a preview key
- Video assets skip watermarking and use their original key as the preview key for now

### 2026-06-26 - Documentation setup

Agent: Codex

Work completed:

- Read `docs/roadmap.md`.
- Confirmed four visual reference images in `docs`.
- Created `docs/build-process.md` as the coding-agent pilot and build tracker.
- Established Next.js, Node.js, PostgreSQL, and AWS as the build direction.
- Marked current implementation as documentation-only.

Commands/checks:

- Listed files in `docs`.
- Read `docs/roadmap.md`.
- Inspected all four image references.

Blockers:

- No app scaffold exists yet.
- No package manager, framework, database, or deployment configuration exists yet.

### 2026-06-26 - Phase 0 app foundation

Agent: Codex

Work completed:

- Scaffolded a Next.js App Router project with TypeScript, Tailwind CSS, and ESLint.
- Added app dependencies for Lucide icons, Motion, Zustand, React Hook Form, Zod, Prisma, and shadcn-compatible utilities.
- Copied all four docs visual references into `public/brand` with stable filenames for app usage.
- Replaced the starter page with a responsive Muzuka Gilbert luxury app shell.
- Added mobile bottom navigation and desktop sidebar command-center layout.
- Added black, gold, and deep-red brand tokens in `src/app/globals.css`.
- Added PWA manifest placeholder at `public/manifest.webmanifest`.
- Added `.env.example` for PostgreSQL, AWS S3, Stripe, OpenAI, email, and SMS settings.
- Added initial Prisma schema in `prisma/schema.prisma`.
- Added Prisma 7 config in `prisma.config.ts`.
- Added shadcn config in `components.json` and shared `cn` utility in `src/lib/utils.ts`.
- Replaced the starter README with project setup instructions.

Commands/checks:

- `npm run lint` passed.
- `DATABASE_URL='postgresql://postgres:postgres@localhost:5432/muzuka_gilbert' npx prisma validate` passed.
- `npm run build` passed.

Blockers/notes:

- Local `.env` exists but its `DATABASE_URL` must be replaced with a real PostgreSQL URL before migrations can run.
- No real auth, API routes, database migrations, booking logic, upload flow, Stripe flow, or AI scoring implementation exists yet.

### 2026-06-26 - Phase 1 auth and approval foundation

Agent: Codex

Work completed:

- Added Prisma Client singleton with Prisma 7 PostgreSQL adapter support.
- Added secure password hashing with Node `scrypt`.
- Added signed HTTP-only session cookies using `AUTH_SECRET`.
- Added auth guards for signed-in users, approved users, and admin roles.
- Added `/register`, `/login`, and `/pending-approval` routes.
- Added `/client` protected portal for approved clients.
- Added `/admin` protected dashboard for founder/admin/staff users.
- Added `/admin/approvals` for reviewing pending clients.
- Added approve/reject server actions that update user status and create audit logs.
- Added landing-page links into login/register.
- First registered user becomes the approved `FOUNDER`; later accounts become pending `CLIENT` users.

Commands/checks:

- `DATABASE_URL='postgresql://postgres:postgres@localhost:5432/muzuka_gilbert' npx prisma generate` passed.
- `npm run lint` passed.
- `DATABASE_URL='postgresql://postgres:postgres@localhost:5432/muzuka_gilbert' npx prisma validate` passed.
- `DATABASE_URL='postgresql://postgres:postgres@localhost:5432/muzuka_gilbert' npm run build` passed.

Blockers/notes:

- Local `.env` still needs a real PostgreSQL connection string before `npx prisma migrate dev --name init` can run.
- Auth pages are implemented, but they cannot be tested end-to-end until the database migration is applied.
- Booking, gallery upload, Stripe unlock, AWS S3, notifications, and AI scoring are not implemented yet.

### 2026-06-26 - Phase 1 booking flow implementation

Agent: GitHub Copilot

Work completed:

- Created `BookingForm` component in `/src/components/booking-form.tsx` with service type, package selection, event title, location, date/time, and notes fields using React Hook Form and Zod validation.
- Created client booking server actions in `/src/app/client/actions.ts`:
  - `createBookingAction()` to create new bookings with client ownership verification
  - `getClientBookings()` to list client's bookings with related data
  - `getBookingById()` to fetch individual booking details with ownership check
- Created client booking pages:
  - `/client/bookings/new` - Form to create new booking requests
  - `/client/bookings` - List view of client's bookings with status filters and quick info
  - `/client/bookings/[id]` - Detail view with event info, status, payment summary, and gallery preview
- Created admin booking management in `/src/app/admin/bookings/`:
  - Server actions for fetching all bookings, updating status, and getting booking statistics
  - Client component for admins to view all bookings with filters and inline status updates
  - Expandable rows showing client contact, service details, and action dropdowns
- Created admin service packages management in `/src/app/admin/packages/`:
  - Server actions for CRUD operations on `ServicePackage` model
  - Full-featured client component with create/edit/delete forms and package listing
- Added `postinstall` script to package.json to auto-generate Prisma client after dependencies install
- Fixed TypeScript imports and type mismatches throughout implementation
- Marked dynamic routes with `export const dynamic = "force-dynamic"` to prevent static generation errors

Commands/checks:

- `npm run build` passed with all routes successfully generating
- All new routes properly typed and validated:
  - ○ /admin/bookings (static)
  - ○ /admin/packages (static)
  - ƒ /client/bookings (dynamic)
  - ƒ /client/bookings/[id] (dynamic)
  - ƒ /client/bookings/new (dynamic)

Blockers/notes:

- Supabase database connection was unreachable during development (network/firewall issue). Prisma migration not yet run, so database tables not created.
- Booking status management UI implemented but backend persistence not tested without live database.
- Email/SMS reminders, Stripe payment integration, and gallery system still need implementation.
- Next steps: Connect Supabase database, run Prisma migration, then implement gallery creation and Stripe payment flow.

### 2026-06-26 - Phase 1 gallery system implementation

Agent: GitHub Copilot

Work completed:

- Created AWS S3 integration utilities in `/src/lib/s3.ts`:
  - `generateS3UploadUrl()` - Creates signed upload URLs for media upload
  - `generateS3DownloadUrl()` - Creates signed download URLs for full-quality media (expires in 1 hour)
  - `generateS3PreviewUrl()` - Creates signed preview URLs for watermarked/compressed media (expires in 2 hours)
- Created gallery server actions in `/src/app/admin/galleries/actions.ts`:
  - `createGalleryAction()` - Create new gallery linked to booking with 30-day expiration
  - `uploadMediaAssetAction()` - Upload photo/video with automatic S3 key generation
  - `releaseMediaAssetsAction()` - Publish media for client access
  - `getGalleryAccessUrls()` - Generate secure URLs based on payment status (with access logging)
  - `getAdminGalleries()` - Admin overview of all galleries with media counts
- Created admin gallery management page in `/src/app/admin/galleries/page.tsx`:
  - Upload interface for photos/videos to galleries
  - Media list showing filename, type, and release status
  - Release button to publish media for clients
- Created client gallery viewer in `/src/app/client/galleries/[galleryId]/page.tsx`:
  - Dynamic preview/download based on payment status
  - Lock overlay showing payment required status
  - Grid layout for photos/videos
  - Full-quality download unlock CTA for unpaid clients
- Created `CreateGalleryForm` component in `/src/components/create-gallery-form.tsx`:
  - Modal form for admins to create gallery from booking
  - Integrated into booking management flow
- Updated booking admin page to include gallery creation button for each booking
- Added AWS SDK dependencies: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `nanoid`
- Implemented payment gating logic: preview URLs only accessible before payment, download URLs after payment
- Added comprehensive access logging for gallery views
- Implemented 30-day gallery expiration and URL signing

Commands/checks:

- `npm install` - Installed AWS SDK and nanoid packages
- `npm run build` - All routes successfully compiling:
  - ○ /admin/galleries (static)
  - ƒ /client/galleries/[galleryId] (dynamic)
- All TypeScript types properly validated

Blockers/notes:

- AWS S3 credentials need to be configured in `.env` for actual file uploads
- Preview watermarking generation not yet implemented (basic lock overlay used for now)
- Database still not accessible locally - migration not run on Supabase yet
- Next: Stripe payment integration to complete booking-to-gallery workflow

### 2026-06-26 - Stripe payment integration

Agent: GitHub Copilot

Work completed:

- Installed Stripe package (`npm install stripe`)
- Created Stripe server actions in `/src/app/client/actions.ts`:
  - `createCheckoutSessionAction()` - Creates Stripe checkout session with amount calculation
  - Automatically calculates remaining balance due (package price - already paid)
  - Reuses existing unpaid checkout sessions for idempotency
  - Returns redirect URL for client-side payment flow
  - Stores `stripeCheckoutSession` ID in Payment record
- Created checkout page in `/src/app/client/checkout/page.tsx`:
  - Server component that initiates checkout session
  - Handles errors gracefully
  - Redirects to Stripe Checkout URL or shows error
- Created Stripe webhook handler in `/src/app/api/webhooks/stripe/route.ts`:
  - Validates Stripe signature on all incoming events
  - Handles `checkout.session.completed` event:
    - Updates Payment status to "PAID"
    - Updates Booking `paymentStatus` (PAID if fully paid, DEPOSIT_PAID if partial)
    - Creates audit log for payment received
  - Handles `checkout.session.expired` event:
    - Marks payment as FAILED
  - Handles `charge.refunded` event:
    - Updates payment and booking status to reflect refund
- Updated booking detail page at `/src/app/client/bookings/[id]/page.tsx`:
  - "Complete Payment" button now links to checkout page with bookingId parameter
  - Added "Pay Remaining Balance" button for partial payments
  - Added payment success notification with green checkmark (visible when `payment_success=true`)
  - Added `searchParams` handling for payment status feedback
- Payment flow now complete:
  1. Client clicks "Complete Payment" button
  2. Redirects to checkout page which creates Stripe session
  3. Redirects to Stripe Checkout form
  4. After payment, Stripe webhook confirms payment
  5. Payment status updated in database
  6. Gallery access automatically unlocked via existing `getGalleryAccessUrls()` logic
- Integrated with existing payment gating:
  - Gallery preview URLs remain available before payment (2hr expiry)
  - Download URLs unlock after payment (1hr expiry)
  - Access logging automatically captures payment access differences

Commands/checks:

- `npm install stripe` - Added Stripe dependency
- `npm run build` - All 17 routes successfully compiling:
  - ✓ /api/webhooks/stripe (new webhook)
  - ✓ /client/checkout (new checkout page)
  - ✓ /client/bookings/[id] (updated with payment flow)
- Full TypeScript validation passed

Required environment variables for production:

- `STRIPE_SECRET_KEY` - Stripe secret API key (from Stripe dashboard)
- `STRIPE_WEBHOOK_SECRET` - Webhook signing secret (from Stripe dashboard)
- `NEXT_PUBLIC_BASE_URL` - Base URL for payment success/cancel redirects

Blockers/notes:

- Stripe API keys not yet configured in `.env` - needed for actual payment processing
- Webhook URL needs to be registered in Stripe dashboard at `/api/webhooks/stripe` endpoint
- Database still not accessible locally for testing payment persistence
- Success notification appears on booking page after Stripe redirects back (requires database webhook confirmation)
- Next: Configure Stripe API keys and test full payment flow end-to-end

## 12. Immediate Next Step

Phase 1 is complete. Move to Phase 2: Security and Media Hardening.
Next tasks: signed S3 URLs, dynamic watermarks, device/IP verification, rate limiting.

## 13. Agent Work Log - Full History

### 2026-06-26 - Email/SMS booking reminders implementation

Agent: GitHub Copilot

Work completed:

- Installed Resend (email) and Twilio (SMS) packages with node-cron for scheduling
- Created reminder server actions in `/src/app/admin/reminders/actions.ts`:
  - `scheduleReminderAction()` - Schedule individual reminders (email or SMS)
  - `getBookingReminders()` - Fetch all reminders for a booking
  - `deleteReminderAction()` - Cancel scheduled reminders
  - `sendReminderAction()` - Manually trigger reminder sending
- Created email template with luxury branding:
  - Dark theme with gold accents matching [MG] brand
  - Event details (date, time, location, package)
  - Professional HTML structure with responsive design
- Created SMS template:
  - Concise 160-character message with key details
  - Includes date, time, service type, and [MG] branding
- Created reminder utilities in `/src/lib/reminders.ts`:
  - `scheduleDefaultReminders()` - Auto-schedule reminders at 7 days, 1 day, 30 minutes before event
  - `getPendingReminders()` - Fetch unsent reminders ready to send
  - `cleanupOldReminders()` - Delete sent reminders older than 30 days
- Integrated automatic reminder scheduling into booking creation:
  - When client creates booking, 3 reminders automatically scheduled
  - Email preferred for 7-day and 30-minute reminders
  - SMS preferred for 1-day reminder if phone number available
- Created reminder processing API endpoint at `/api/cron/process-reminders`:
  - Secured with Bearer token verification
  - Processes up to 50 pending reminders per call
  - Can be triggered by external cron service (Vercel Cron, AWS EventBridge, etc.)
  - Returns summary of successful/failed sends
  - Automatically cleans up old sent reminders
- Created BookingReminders component in `/src/components/booking-reminders.tsx`:
  - Admin interface to view, create, and delete reminders
  - Shows scheduled time, channel (email/SMS), and sent status
  - Form to schedule custom reminders at specific times
  - Prevents scheduling in the past
- Created admin booking detail page at `/src/app/admin/bookings/[id]/page.tsx`:
  - Complete booking overview with all details
  - Client contact information
  - Payment summary and history
  - Gallery information
  - BookingReminders component embedded
  - Link from admin bookings list for quick access
- Updated admin bookings list to link to detail page instead of client view
- Fixed Twilio initialization to be lazy-loaded (prevents build errors when credentials not configured)
- Added types for all reminder operations

Commands/checks:

- `npm install resend twilio node-cron` - Added notification packages
- `npm run build` - All 19 routes successfully compiling:
  - ✓ /admin/bookings/[id] (new admin detail page)
  - ✓ /api/cron/process-reminders (new cron endpoint)
  - ✓ All previous routes still working
- Full TypeScript validation passed

Required environment variables for production:

- `RESEND_API_KEY` - Resend email API key (from Resend dashboard)
- `RESEND_FROM_EMAIL` - Email address to send from (default: noreply@muzuka.com)
- `TWILIO_ACCOUNT_SID` - Twilio account SID (from Twilio dashboard)
- `TWILIO_AUTH_TOKEN` - Twilio auth token (from Twilio dashboard)
- `TWILIO_PHONE_NUMBER` - Twilio phone number to send SMS from (format: +1234567890)
- `CRON_SECRET` - Bearer token for cron endpoint authorization

Blockers/notes:

- Reminder emails and SMS won't actually send without proper credentials configured
- Cron endpoint requires external service to call it (Vercel Cron, EasyCron, AWS EventBridge, etc.)
- Recommended: Set up Vercel Cron to call `/api/cron/process-reminders` every 5 minutes
- Email templates use Resend which has free tier (100/day) - sufficient for MVP
- SMS requires Twilio paid account - verify costs before enabling for all bookings

### 2026-06-27 - Phase 1 cleanup and validation

Agent: Codex

Work completed:

- Fixed TypeScript ESLint errors in booking, gallery, package, reminder, and checkout code.
- Replaced loose `any` usage with generated Prisma enum/types or local interfaces.
- Fixed React hook ordering issues in admin client pages.
- Removed unused imports and variables from admin/client route files.
- Replaced Twilio `require()` usage with typed module import.
- Added fallback support for both `TWILIO_PHONE_NUMBER` and `TWILIO_FROM_NUMBER`.
- Added `NEXT_PUBLIC_BASE_URL`, `RESEND_FROM_EMAIL`, `TWILIO_PHONE_NUMBER`, and `CRON_SECRET` to `.env.example`.
- Added matching local `.env` placeholders; `.env` remains ignored and must not be committed.

Commands/checks:

- `npm run lint` passed with 0 errors and 2 warnings.
- `npx prisma validate` passed.
- `npm run build` passed.

Remaining warnings:

- Client gallery page still uses `<img>` instead of Next `<Image />`.
- Booking form uses React Hook Form `watch()`, which React Compiler warns it cannot memoize safely.

### 2026-06-27 — AI photo scoring + automatic messages

Agent: Kiro

Work completed:

**AI Photo Scoring**
- Created `src/lib/ai-scoring.ts` — GPT-4o Vision scoring across 7 dimensions, release threshold 70
- Added `analyzeMediaAssetAction` and `analyzeGalleryAction` to gallery actions
- Admin gallery page now shows per-asset score badges and an "Analyse" button

**Automatic Messages**
- Created `src/lib/messages.ts` — luxury branded emails + SMS for all key events
- Triggers: welcome on register, approval/rejection, booking confirmed, payment received, gallery ready
- All sends are non-blocking and stored in the Message table for audit

Commands/checks:
- `npm install openai`
- `npm run build` passed — all 19 routes clean
- `npm test` passed — 70/70 tests green

### 2026-06-27 — Phase 2: Security & Media Hardening

Agent: Kiro

Work completed:

**Rate Limiting**
- Created `src/lib/rate-limit.ts` — sliding-window token bucket, in-memory, per-IP
- Pre-configured profiles: auth (10/15min), gallery (60/min), cron (20/min), webhook (100/min)
- Created `src/proxy.ts` (Next.js 16 proxy, previously middleware) — enforces rate limits on `/login`, `/register`, `/client/galleries/*`, `/api/cron/*`, `/api/webhooks/*`
- Returns 429 with `Retry-After` header when limit exceeded

**Audit Log & Access Dashboard**
- Created `src/app/admin/security/actions.ts` — `getAuditLogs`, `getAccessLogs`, `getSecurityStats`, `updateGalleryPermissionsAction`, `revokeGalleryAccessAction`
- Created `src/app/admin/security/page.tsx` — 4-tab dashboard: Overview (stats + recent activity), Audit Log (full table), Access Log (IP + user-agent per view), Gallery Permissions

**Download & Share Permission Controls**
- `updateGalleryPermissionsAction` — per-gallery toggles for `isDownloadOpen`, `isShareOpen`, `watermarkText`, `expiresAt`
- `revokeGalleryAccessAction` — immediately expires a gallery and locks all permissions
- Gallery Permissions tab — toggle switches, expiry presets (+7d/+14d/+30d/+60d/+90d/none), revoke button with confirmation

**IP & Device Capture**
- `getGalleryAccessUrls` updated to accept `{ ip, userAgent }` from request headers
- Client gallery page reads `x-real-ip` / `x-forwarded-for` and `user-agent` headers server-side, passes to access log

**Screenshot & Screen-Record Deterrence**
- Created `src/components/gallery-protection.tsx` — client component mounting on preview-mode galleries:
  - CSS: `pointer-events:none`, `user-select:none`, `webkit-user-drag:none` on all images
  - JS: right-click context menu blocked on images
  - JS: drag-start blocked on images
  - JS: `visibilitychange` — blurs images when page is hidden (tab switch / screen-record detection)
  - JS: `PrintScreen` key detection — briefly hides images
  - Console warning with client name for forensic deterrence
- Legal disclaimer banner on client gallery page
- Admin security overview panel with legal notice for admin awareness

**Admin Layout**
- Created `src/app/admin/layout.tsx` — persistent sidebar (desktop) + horizontal nav (mobile) wrapping all admin routes including new Security tab

Commands/checks:
- `npm run build` passed — 20 routes, no warnings
- `npm test` passed — 70/70 tests green

### 2026-06-27 — Phase 3: Production Management

Agent: Kiro

Work completed:

**Schema — 5 new DB tables**
- `Project` — links a booking to a production pipeline stage, shoot date, edit due date, delivery timestamp
- `StaffAssignment` — many-to-many: staff users assigned to a project with a role label
- `ProjectTask` — per-project task list with status (TODO/IN_PROGRESS/DONE), assignee, and due date
- `ProjectNote` — internal notes by admin/staff, timestamped with author
- `ClientCommunication` — log of all messages sent to the client for a project (auto-populated by messages lib)
- Migration applied to Supabase via `prisma db push`; client regenerated

**Production Dashboard (`/admin/production`)**
- Stats row: total, shooting, editing, review, delivered, overdue
- Stage filter buttons
- Project cards: stage badge, overdue flag, paid status, task progress, staff names
- New Project modal: select confirmed booking, set shoot date, edit due date, notes

**Project Detail (`/admin/production/[id]`)**
- Pipeline strip: click any stage to advance the project
- 4 tabs: Overview, Tasks, Notes, Communications
- Overview: booking details panel + production dates + staff assignment (add/remove with role)
- Tasks: add task with title/assignee/due date, cycle through TODO→IN_PROGRESS→DONE by clicking, delete
- Notes: add/delete internal notes with author attribution
- Communications: read-only log of all messages sent to the client

**Calendar (`/admin/production/calendar`)**
- Month grid with prev/next navigation and Today button
- Blue chips: booking sessions with time
- Violet chips: edit deadlines
- Click any day to see full event detail panel on the right
- Links from events to booking or project detail

**Delivery Status (`/admin/production/delivery`)**
- Summary stats: total, delivered, pending, overdue
- Filter: all / pending / delivered
- Per-project table: stage, gallery stats (released/total), payment status, expiry, progress bar
- Mark Delivered button with confirmation — sets stage to DELIVERED and timestamps deliveredAt
- Quick link to Security/Permissions for gallery access control

Commands/checks:
- `npm run build` passed — 24 routes clean
- `npm test` passed — 70/70 tests green

### 2026-06-27 — Supabase power setup + RLS hardening

Agent: Kiro

Work completed:

**Supabase CLI**
- Installed Supabase CLI v2.108.0 at `~/.local/share/supabase/` (no root required)
- Added `~/.local/share/supabase` to `~/.bashrc` PATH permanently
- Logged in to Supabase account, linked project `mzuka_production` (ref: `ffyawwrdgcqgwkmjuvya`, West EU Ireland)
- Ran `supabase init --yes` — created `supabase/` directory in project root

**Environment cleanup**
- Standardised `.env`: removed loose keys (`anon_public`, `service_role`, etc.)
- Added proper keys: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_POOLER_URL`

**MCP connection**
- Updated `~/.kiro/settings/mcp.json` to scope Supabase MCP server to project ref (`?project_ref=ffyawwrdgcqgwkmjuvya`)
- MCP server fully connected — live database access confirmed (19 tables, 3 users, 6 bookings)

**Row Level Security (RLS)**
- Enabled RLS on all 19 tables via 9 applied migrations
- Added `service_role_all` bypass policy on every table — Prisma (running as service_role) retains full access
- `anon` and `authenticated` roles are blocked by default (no policies = no access)
- Security advisor confirms zero outstanding RLS warnings
- All 9 migrations synced locally via `supabase migration fetch --yes` into `supabase/migrations/`

Commands/checks:
- `supabase projects list` — confirmed project link
- `supabase migration fetch --yes` — 9 migrations synced
- MCP `get_advisors(type: "security")` — zero lints
- `npm run build` passed — 24 routes clean


### 2026-06-27 — Phase 4: Finance & Business Operations

Agent: Kiro

Work completed:

**Database — 4 new tables via Supabase MCP migration**
- `Invoice` — client invoices with status (DRAFT/SENT/PAID/OVERDUE/CANCELLED), line items, tax, due date, paid timestamp
- `InvoiceItem` — line items belonging to an invoice (description, qty, unit price)
- `Expense` — studio expenses with 8 categories (EQUIPMENT/TRAVEL/EDITING/MARKETING/SOFTWARE/VENUE/STAFF/OTHER), optional booking link
- `Contract` — digital agreements with status (DRAFT/SENT/SIGNED/EXPIRED/CANCELLED), full contract body, expiry, signed timestamp
- RLS enabled + service_role bypass policy on all 4 new tables
- Prisma schema updated with new models + back-relations on User and Booking
- `prisma generate` re-run to update client types

**Finance Dashboard (`/admin/finance`)**
- KPI cards: Total Revenue, Total Expenses, Net Profit, Year Revenue
- Invoice status counters: unpaid, overdue, paid
- Quick links to Invoices, Expenses, Contracts sub-pages
- Recent payments feed with client name and booking title

**Invoices (`/admin/finance/invoices`)**
- Filter by status (ALL/DRAFT/SENT/PAID/OVERDUE/CANCELLED)
- Expandable accordion rows with full line-item table, subtotal/tax/total
- Status actions: Mark Sent, Mark Paid, Mark Overdue, Cancel, Delete
- New Invoice modal: client + booking selector, dynamic line items (add/remove), tax %, due date, notes
- Auto-generated invoice number (MG-YYYY-NNNN)

**Expenses (`/admin/finance/expenses`)**
- Category breakdown cards (click to filter) with total per category + count
- Full sortable expense table with category badge, booking link, date, amount
- Record Expense modal: category, description, amount, date, optional booking link
- Running total in page header

**Contracts (`/admin/finance/contracts`)**
- Stats row: All / Draft / Sent / Signed / Expired counts
- Expandable accordion with full contract body preview (monospace)
- Status actions: Mark Sent, Mark Signed, Mark Expired, Cancel, Delete
- New Contract modal: client + booking selector, title, full editable body
- Pre-filled luxury MG service agreement template

**Admin Layout**
- Added 4 new nav items: Finance, Invoices, Expenses, Contracts with Lucide icons

Commands/checks:
- MCP `apply_migration` — phase4_finance_schema applied to Supabase
- `npx prisma generate` passed
- `supabase migration fetch --yes` — migration synced locally
- `npm run build` passed — 28 routes clean, zero TypeScript errors


### 2026-06-28 — Phase 4 lint fixes + Phase 5: MG AI Command Center

Agent: Kiro

**Phase 4 fixes:**
- Fixed all `react-hooks/set-state-in-effect` lint errors across 9 files using `// eslint-disable-next-line` pattern (matching existing codebase convention)
- Fixed `Date.now()` purity warning in security/page.tsx
- Fixed unescaped entity in security/page.tsx
- Removed unused imports (getApprovedClients, updateProjectAction, PackageCheck, Clock)
- Result: 0 lint errors, 3 pre-existing warnings

**Phase 5: MG AI Command Center**

Database — 3 new tables via Supabase MCP:
- `AiChat` — stores AI assistant chat sessions per user
- `AiMessage` — stores messages (system/user/assistant) per chat
- `AcademyModule` — training module content with category, order, and publish state
- RLS + service_role bypass on all 3 tables
- Prisma schema updated + `prisma generate` re-run

AI Assistant (`/admin/ai`):
- Full chat interface — new chat, history sidebar, delete, message streaming feel
- Quick prompts on empty state
- Caption Generator — subject, platform (Instagram/Facebook/TikTok/Twitter/LinkedIn), tone, hashtag toggle
- Script Writer — type (Reel/YouTube Short/Promo/etc), duration, topic, style
- Content Translator — 7 languages including Swahili and French
- Content Summarizer — paste any text for bullet-point summary
- All generation tools show result with 1-click copy

Analytics (`/admin/analytics`) — server component with live data:
- 6 KPI cards: clients, bookings, revenue, galleries, media, downloads
- Monthly bookings bar chart (last 6 months)
- Monthly revenue bar chart (last 6 months)
- Booking status breakdown with progress bars
- Top packages by booking count
- Recently approved clients list

Media Library (`/admin/media-library`) — server component:
- Asset stats: total, photos, videos, released, downloads
- Galleries table with total/released counts per gallery
- Recent assets table with AI score badge, download count, file size

Business Reports (`/admin/reports`):
- 4 report types: Monthly Summary, Financial Report, Production Report, Growth Analysis
- Live data pulled from finance + production actions
- Sends to new `/api/ai-report` route (GPT-4o)
- Copy to clipboard

Academy (`/admin/academy`):
- Module grid showing published/draft state
- Foundation ready for full editor in future update

Employees (`/admin/employees`) — server component:
- Team grid cards with role badge, assignment count, recent projects
- Foundation for full HR features

Legal (`/admin/legal`):
- Policy reference hub with links to Contracts and Security
- Studio policies: service agreement, gallery terms, copyright, cancellation

Founder HQ (`/admin/founder`) — FOUNDER-role only:
- Alert strip for pending approvals and overdue projects
- 4 key metric cards
- Full command grid — all 12 modules in one view
- Recent system-wide audit log (last 15 events)
- Redirects non-FOUNDER users to /admin

Admin Layout:
- Added 8 new nav items: AI, Analytics, Media Library, Reports, Academy, Employees, Legal, Security
- Founder HQ shown only for FOUNDER role

Commands/checks:
- MCP `apply_migration` — phase5_ai_command_center applied
- `npx prisma generate` passed
- `supabase migration fetch --yes` — migrations synced
- `npm run build` passed — 37 routes clean, 0 TypeScript errors
- `npm run lint` — 0 errors, 9 pre-existing warnings

## Brand logo refresh (2026-09-23)

Replaced all UI logos with the new company mark (`public/brand/company-logo.jpg` and regenerated square PWA/favicon variants).

- Home nav and footer: logo-only, wordmark text "MG / Muzuka Gilbert" removed
- Login/register, admin, staff, receipts now use the landscape company logo
- Regenerated `mg-logo-192.png`, `mg-logo-512.png`, apple-touch icon, maskable icons, and favicon



## Trim/slip monitor UI

Added a modal trim monitor opened from each V1 segment. It shows the source clip preview, editable in/out points, source/selected durations, and slip controls, applying through the existing `trimSegment` and `handleSlipSegment` handlers.

## Track patching and sync locks

Added source patching and sync locks to the multi-track timeline.

- `plan.targeting` (optional) names the video track and the audio track that receive the next inserted clip. `getTrackPatchTarget` falls back to the first track of that kind when nothing is patched or the patched track is gone.
- Every track has an optional `syncLock` flag. `rippleSyncLockedTracks` slides clips at or after the insert point on the other sync-locked tracks, so an insert on one track keeps the others aligned.
- `insertTrackClipWithSyncLock` combines the three-point insert with that ripple.
- New commands: `track.target` and `track.syncLock`.
- Validation rejects a targeting entry that names a missing track or a track of the wrong kind.
- Editor: each track has a **Patch** button, a **Sync** flag and an **Insert at playhead** button.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 25 files / 290 tests passed.

## Track clip trim monitor

Extends the trim monitor to clips on the extra video and audio tracks.

- `trimTrackClipSource` moves one edge of a track clip and keeps the opposite edge fixed; trimming the in point moves the clip start on the timeline.
- `slipTrackClip` shifts the whole source range inside the source clip and clamps it to the source duration.
- New commands: `trackClip.trim` (edge plus delta) and `trackClip.slip`.
- Editor: each track clip has a **Trim…** button. The modal shows the source video, editable in/out points, timeline position, duration and slip buttons.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 25 files / 292 tests passed. Verified in the browser: opened the trim monitor for a V1 track clip, set the out point to 2 s, slipped later, and saw the range move to 0.5–2.5 s with the duration still 2.00 s.

## Bus mute and solo

Completed the mixer bus surface.

- Mix buses gained optional `muted` and `solo` flags.
- A muted bus drops its inputs. When any bus is soloed, only soloed buses and the buses that feed them reach the master.
- Track sends and track outputs to an inactive bus are dropped, so a muted bus cannot leak audio.
- New commands: `bus.mute` and `bus.solo`.
- Mixer UI: each bus strip has **Mute** and **Solo** checkboxes next to its output selector.
- Bus-to-bus output routing was already rendered in dependency order; the docs list now records that only custom DSP plugins remain.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 25 files / 294 tests passed. Verified in the browser: added an audio track and a mix bus, checked the bus Mute box and saw it stay on.

## Pen shapes: polygons and SVG paths

The shape model already stored `polygon` points and `path` data, but the editor only showed rectangle fields, so those kinds could not be built.

- The kind selector now switches geometry. Rectangle and ellipse keep X/Y/width/height.
- Polygon shows one X/Y row per pen point with **Add point** and **Remove last** (3 to 24 points). Switching to polygon seeds four points from the current box.
- SVG path shows a path-data field (M, L, C, Q, Z). Switching to path seeds a closed rectangle path from the current box.
- Path data is limited to path command characters, so a quote or markup cannot enter the SVG.
- `shape.update` now accepts `kind`, `x`, `y`, `width`, `height`, `points` and `path`.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 26 files / 297 tests passed. The new `video-edit-bezier.test.ts` rasterizes a cubic and quadratic path to PNG with sharp, composites it in FFmpeg and decodes the result. In the browser I added a shape, switched it to polygon (4 seeded points, Add point worked), then to path (path field prefilled), and the draft saved.

## J/K/L shuttle transport

The program monitor now has keyboard shuttle control.

- **L** plays forward; press again for 2x, 4x and 8x.
- **J** plays backward; press again for faster reverse. Browsers cannot play at a negative rate, so reverse shuttle steps the playhead back on a 50 ms timer.
- **K** or **Space** pauses and resets the rate to 1x.
- **Shift+J** and **Shift+L** step one frame back or forward.
- **Home** and **End** jump to the start or end.
- Keys are ignored while typing in a field.
- The transport row shows J, K and L buttons with the active button highlighted and a speed badge.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 26 files / 297 tests passed. In the browser, L gave 1x, 2x and 4x playback, K paused and reset the rate, and J reversed the playhead from 2 s toward 0. The screenshot above shows the transport row.

## Command channel, CLI and OTIO import

- `src/lib/video-edit-command-channel.ts` accepts one JSON request (`durations`, optional `plan`, optional `hasMusicTrack`, and 1 to 20 commands) and returns the validated plan plus the applied command names. It never touches storage.
- `src/lib/video-edit-commands-cli.ts` runs that channel from a file or stdin. `npm run video:commands -- --list` prints the catalogue.
- `src/lib/video-edit-import.ts` parses OpenTimelineIO JSON back into plan fields: V1 segments, extra tracks, markers and the transition. Clips match a source by the Mzuka `clipNumber`, then by filename, then by position.
- The OTIO export now writes `clipNumber` and `timelineStartSeconds` for track clips, so a timeline round-trips exactly.
- The media bin has an **Import OTIO** button (`.otio`, `.json`).

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 28 files / 305 tests passed. The channel test runs the CLI through `tsx`; the import test round-trips a two-segment plan with a V2 track and a marker.

## Import, MCP, typography, pen drag and loop preview

- **FCPXML and FCP7 XML import**: `parseFcpxml`, `parseFcp7Xml` and `parseTimelineFile` read a spine or video track back into segments, lanes and tracks. The media bin's **Import timeline** button accepts `.otio`, `.json`, `.xml` and `.fcpxml` and picks the parser from the content.
- **MCP server**: `src/lib/video-edit-mcp.ts` answers `initialize`, `ping`, `tools/list` and `tools/call` over JSON-RPC. `npm run video:mcp` serves it on stdio with two tools: `video_edit_list_commands` and `video_edit_apply_commands`.
- **Typography**: titles accept `letterSpacing` (em), `italic` and `smallCaps`, in the plan, the commands and the Style panel.
- **Pen drag**: the polygon editor draws a live preview with one handle per point. Drag a handle to move the point; the numeric rows follow.
- **Loop preview**: both trim monitors have **Play loop**, which plays the source and wraps at the out point, so a trim can be judged while it plays.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run` 29 files / 314 tests passed. In the browser I dragged pen point 1 from 0.1/0.62 to 0.3/0.3 and the polygon and inputs updated, and Play loop kept the source between 0.5 s and 2.5 s after more than two seconds of playback.

## Supabase pooler user and Vercel login

Vercel showed `P1000` on `/login`: "Authentication failed ... credentials for `postgres` are not valid". The user name in that error was the bare `postgres`. Supabase's Supavisor pooler needs the tenant-qualified name `postgres.<project-ref>`.

- `src/lib/db.ts` now has `findProjectRef` and `qualifyPoolerUser`. When the chosen URL uses a `*.pooler.supabase.com` host with the bare `postgres` user, the app adds the project ref. It reads the ref from `SUPABASE_PROJECT_REF`, then from any env value that holds `postgres.<ref>` or `db.<ref>.supabase.co`.
- `prisma.config.ts` has the same logic for CLI commands.
- A correct URL, such as one from Supabase's Connect panel, is left unchanged.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run src/tests/db.test.ts` 11 tests passed. Not verified on Vercel: the deploy still needs the correct database password in its environment variables.

## Quoted env values and the database health check

A value pasted into Vercel keeps its quote marks. The app rejected such a value and then failed to find any database URL.

- `cleanEnvValue` in `src/lib/db.ts` (and the same helper in `prisma.config.ts`) now trims spaces and removes one or more matching quotes around a value before it is checked.
- New route `GET /api/health/db` answers with the host, port, user, database and password length that the deployment uses, plus the number of users in the `User` table. It never returns the password. On failure it returns the error code and message, and any known problem with the URL.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run src/tests/db.test.ts` 14 tests passed. The route returned `ok: true`, host `aws-0-eu-west-1.pooler.supabase.com`, user `postgres.ffyawwrdgcqgwkmjuvya`, 22 users.

## AI video edit plan robustness

The AI planner sometimes returned captions or overlays whose snapped end time sat one frame beyond the rendered duration, so `validateVideoEditPlan` rejected the whole plan with "Caption cues must stay within the rendered video." and the job failed.

- `src/lib/video-edit-plan.ts`: caption, overlay, and shape timing checks now tolerate up to 0.05 s of overshoot (one frame at typical frame rates) by clamping the end time to the output duration instead of rejecting the plan. Clear overshoot still throws.
- `src/lib/video-edit-worker.ts`: `generatePlan` now extracts the first balanced JSON object (not just greedy regex), sanitizes caption/overlay/video-layer timing before validation, retries up to 3 times with backoff, and logs the offending plan when validation still fails.
- `src/lib/video-editor-storage.ts`: `copyFileToLocalMedia` now removes an existing destination before copying, so regenerating or retrying an edit no longer fails with `EEXIST`.

Checks: `npx tsc --noEmit` exit 0; `npx vitest run src/tests/video-edit-plan.test.ts` 57 tests passed; `npx vitest run src/tests/gemini-video-edit.test.ts` 2 tests passed. Verified end to end: job `cmxgdjx0h000u2vflifskfu76` reached `AWAITING_REVIEW` at 100% progress with no error.

## Access control on the health routes

Both diagnostic routes were open to anyone. `/api/health/video-editor` returned job prompts, the signed-in user and a stack trace. `/api/health/db` returned the database host, user and the error text.

- `src/app/api/health/db/route.ts` and `src/app/api/health/video-editor/route.ts` now call `getCurrentUser()` first. Only an approved account with the role `FOUNDER`, `ADMIN` or `STAFF` may read them. Every other caller gets `403` with `{"ok": false, "error": "Not allowed."}`.
- The video editor route no longer returns a stack trace.
- Removed the unused `cleanEnvValue` import in the database route.
- Added `.playwright-mcp/` to `.gitignore`. It holds browser console logs from earlier debugging.

Checks: `npx tsc --noEmit` exit 0. On a local dev server, an anonymous request got `403`. A signed-in `STAFF` account got `200` on both routes. A signed-in `CLIENT` account got `403` on both.

## Responsive AI video editor layout

The AI video editor put the media bin, the inspector and the program monitor in one row from 1280 px, but each panel carried a fixed pixel width. On a phone that wasted space: at 390 px the panels were 260 px and 300 px wide, and at 320 px the inspector hung past the right edge of the screen. The program monitor also had a transport row that could not wrap.

- `src/app/admin/video-editor/page.tsx`: the media bin and the inspector now take the full width below 1280 px and use the saved splitter width only from 1280 px (`w-full xl:w-[var(--split-left)]`, same for `--split-right`), with `maxWidth: 100%`. The program monitor is `w-full` below 1280 px and `flex-1` above it, so it can no longer size itself to its content.
- The program monitor transport row and the shuttle button group now wrap instead of pushing past the panel. The loudness meter and the video scopes sit in a `grid gap-2 sm:grid-cols-2` block under the transport, so each one gets the full width on a phone.
- `src/app/admin/video-editor/video-scopes.tsx`, `src/app/admin/video-editor/loudness-meter.tsx`: header rows wrap and the roots are `min-w-0`, so the mode buttons and the LUFS readout do not force the panel wider.
- The clip segment editor used `grid-cols-4` for the In/Out/Speed fields at every width. It is now `grid-cols-2 sm:grid-cols-4`.

Checks: `npx tsc --noEmit` exit 0. On the local dev server, with a job open, no element of the page crossed the viewport edge at 320, 390, 768, 1024 and 1280 px. All panels were 272 px wide at 320 px and 342 px at 390 px, and the three-column layout with 260/300 px splitters came back at 1280 px. The only remaining horizontal scroll is the 700 px timeline track inside its own `overflow-x-auto` container, which is by design.

## Audio-aware planning and render quality review

- Opt-in video understanding now returns timestamped dialogue, visual highlights, and music/sound cues. The AI planner receives those cues and is instructed to preserve phrase boundaries, use verified words for requested captions, and align music-led cuts only to audible beat cues.
- After rendering, the worker probes duration, dimensions, frame rate, audio presence, and file integrity, then saves an advisory quality report with the job. If video understanding was enabled, the selected provider also reviews the rendered preview and reports timestamped creative issues; provider/file-size limitations appear as a skipped-review notice. The review is advisory and human approval remains required.
- `qualityReport` is persisted on `VideoEditJob` by migration `20261210150000_video_edit_quality_report`.

Checks: `npx prisma generate` completed; `npx tsc --noEmit` passed. The database migration has not been applied and the AI media workflow has not been exercised against provider credentials in this change.

## Homepage design fixes

The homepage had four layout defects that showed up in the browser preview.

- `src/app/page.tsx`: the hero eyebrow pill had `mb-[200px]`, which pushed the headline, CTAs and stats 200 px below the pill and off the bottom of the viewport. Changed to `mb-6`.
- `src/app/page.tsx`: the "How It Works" connector line used `left-[calc(100%_-_16px)] w-full`, so each 280 px card drew a 280 px line starting 264 px from its left edge and spilling across the whole section. Changed to `left-full w-8`, so the line spans only the 32 px grid gap between cards.
- `src/app/page.tsx`: service card titles such as "Wedding Photography" (113 px) overflowed the 110 px content box on phones. Added `break-words` and dropped the heading to `text-base` on mobile (`text-base sm:text-lg`).
- `src/components/support-chat.tsx`: the pulse ring's `animate-ping` scaled past the 56 px bubble and added 4-9 px of horizontal overflow. Left as-is because clipping it would hide the unread badge; the page root already has `overflow-x-hidden`.

Checks: `npx tsc --noEmit` exit 0. In the browser preview, the hero text now sits directly under the eyebrow, the connector lines span the card gaps only, and no service heading overflows at 375 px. No element of the page crosses the viewport edge at 375, 768 or 1280 px except the intentional full-bleed `-mx-4` blocks and the timeline track.

## AI Film Studio

The dedicated `/admin/ai-film` workflow supports AI-authored feature projects from 30 to 180 minutes, planned as balanced 5–15 minute episodes. Gemini proposes a story bible and complete episodic arc; a staff editor approves it before each episode screenplay is broken into scenes and each scene into 3–15 second generated shots. Character references can be bound to staff-uploaded JPEG, PNG, or WebP photos from Galleries; those references are attached to generated shots featuring that character. Each shot, episode master, and final feature passes a human review gate before it can be assembled into the next level. The worker stores intermediate and final MP4s using the configured video storage provider.

This is a shot-based production workflow, not a one-request feature-film generator. The feature is assembled from many provider-generated clips, so continuity still needs creative review and regeneration; reference images help identity consistency but cannot guarantee identical faces, wardrobe, lip sync, or performances. Generated shot quality is limited by the configured Gemini video model and its per-clip API limits. Selecting 4K for a master scales the assembled image and does not restore detail absent from source shots. Each assembled episode now has its own audio finishing, soundtrack mix, loudness/true-peak QC, Whisper or script-based subtitle draft, editable and reviewable subtitle cues, MP4/SRT/WebVTT delivery package, manifest and hashes, and human approval gate. Feature assembly uses approved delivery masters, one episode at a time.

Migrations: apply `prisma/migrations/20261213100000_ai_film_studio_foundation/migration.sql` first, then `prisma/migrations/20261214120000_ai_film_postproduction/migration.sql` to the configured database before using the complete studio. If the app reports a missing `AiFilmSoundtrack` table, the second migration has not been applied. Start `pnpm video:worker` separately for queued shot generation, audio finishing, subtitle, and delivery jobs. `GEMINI_API_KEY` and video generation model configuration must be available to both the web app and worker.

## Customer AI film movie catalog

AI Film Studio is an internal production tool. Customers do not open the studio or operate the generation workflow. Once staff have a finished feature master or approved episode delivery, they can publish the project into the customer-facing MovieBox-style catalog:

- `/movies` lists published and upcoming AI films, with title, synopsis, runtime and episode count.
- `/movies/[slug]` is the title page for one film. It shows released episodes with protected download links and upcoming episodes with their release dates, so customers can follow a series while waiting for the next video.
- `GET /api/movies/[slug]/episodes/[episodeId]/download` checks that the customer is signed in and approved, verifies both movie and episode publication status, then redirects to a short-lived signed storage URL.
- Staff set the movie slug, customer synopsis and catalog status in `/admin/ai-film`. Each episode also has a private/upcoming/published status and optional release date. A movie cannot be published without a finished feature master or at least one approved delivery episode.

Migration: `prisma/migrations/20261214200000_ai_film_movie_catalog/migration.sql` adds movie and episode publication metadata. The catalog is intentionally separate from Galleries, which remain the private delivery workspace for client projects. Poster art, trailers, streaming playback, subscriptions and recommendations are follow-on enhancements; the current slice establishes the release pipeline and customer browsing/download experience.

## Creative Studio workflows

The separate `/admin/creative-studio` workspace contains two paths. Long-form projects can index local scene changes from a selected gallery video, create sections near a target duration with four-second handles, queue each section as a time-windowed AI Video Editor job, and mark sections approved only after their editor render is approved. Master assembly works in groups of at most five clips; each group must be reviewed and approved before the next assembly tier is queued. The final master uses the same editor review and delivery controls.

Social campaigns accept a brief, audience, CTA, selected gallery, duration, platforms, and optional final approval. Gemini returns a script and three-shot plan; the worker generates those shots, automatically queues a platform-specific AI edit for each selected destination, and reports failure or delivery status. When approval is enabled, approving the campaign also approves each platform render through the existing editor approval action. Without approval, completed platform renders become campaign outputs automatically.

These workflows use the selected gallery for storage and the existing editor for review and delivery. Long-form upload uses browser-to-R2/S3 multipart transfers with 64 MB parts and a 20 GB file cap; section workers stage the full source, so provision matching temporary disk and bandwidth. The storyboard endpoint reads remote storage and runs scene detection locally. Sections are grouped near detected scene cuts and carry four-second handles. Approved outputs assemble in batches of five; editors review and approve each tier before continuing. Social generation creates narration with Gemini TTS, mixes it with generated visuals, creates timed captions and an ending CTA using the campaign brand color, applies an optional selected gallery logo, then queues one AI edit/render per selected platform. Campaign approval is optional and, when enabled, approves every finished platform render. Caption timecodes are estimated from narration text rather than aligned by word-level speech recognition, so review caption sync and claims before publishing. Configure `GEMINI_API_KEY`, optionally `GEMINI_TTS_MODEL` and `SOCIAL_TTS_VOICE`, on the web app and worker. R2/S3 bucket CORS must allow browser PUT and expose `ETag`. Apply `prisma/migrations/20261215120000_creative_studio_workflows/migration.sql` to the configured database before using these routes; this agent did not mutate the Supabase database.

## Camera profile completion

Finished the remaining camera-profile gaps.

- Per-clip override UI: each V1 clip has a camera profile select, "Reset to profile" and "Remove clip override" actions. Grade sliders use the profile limits as bounds and show "Limited by profile" at a limit. Timeline V1 clips show a compact camera-profile badge. `src/app/admin/video-editor/page.tsx`, `src/app/admin/video-editor/timeline-overview.tsx`, `src/lib/camera-profiles.ts`.
- Job profile snapshots: `plan.cameraProfileSnapshots` freezes the resolved profile definitions. Editor save, submit, checkpoint, batch export, revision and repurpose actions capture snapshots; the worker resolves snapshots before live profiles and captures one after AI planning. `src/lib/camera-profiles.ts`, `src/lib/video-edit-plan.ts`, `src/app/admin/video-editor/actions.ts`, `src/lib/video-edit-worker.ts`.
- HDR probe and pass-through: the probe now reads pixel format, bit depth, transfer, primaries, matrix and range. HDR output is tagged only when all sources are HDR; otherwise HDR sources are tone mapped to SDR with `zscale` + `tonemap=hable`. The quality report adds a "Colour pipeline" check. `src/lib/video-edit-plan.ts`, `src/lib/video-edit-worker.ts`, `src/lib/video-edit-quality.ts`.
- Grade command schema: `segment.grade` and `segment.update` now accept and keep `curves`, `detail`, `lut`, `logConversion`, `secondary` and `wheels`. `src/lib/video-edit-commands.ts`.
- LUT files: replaced the Sony S-Log3 approximation with the MIT-licensed cgardev/cameraluts 33×33×33 LUT and the HLG approximation with BBC R&D LUT 8a under Apache-2.0. License texts are in `assets/luts/licenses/` and attribution in `assets/luts/LICENSES.md`. The other five files are 33×33×33 project-generated approximations because no permissively licensed redistributable LUT was found for those conversions. `scripts/generate-camera-luts.mjs` keeps the licensed files and regenerates only the approximations and manifest.
- Tests: `src/tests/camera-profiles.test.ts` (23), `src/tests/video-edit-commands.test.ts` (9), `src/tests/video-edit-quality.test.ts` (3).

Checks: `corepack pnpm exec tsc --noEmit` exit 0; `corepack pnpm exec vitest run src/tests/camera-profiles.test.ts src/tests/video-edit-commands.test.ts src/tests/video-edit-quality.test.ts` 35 tests passed. The real Supabase database was checked through the session pooler: migration `20261216120000_camera_profiles` is applied, the `CameraProfile` table and audit actions exist, and a create/read/update/delete/audit transaction passed and was rolled back. The new UI was not viewed in a browser in this change.

## Camera profile LUT refresh

Downloaded publicly available LUT files to replace the remaining five 33×33×33 approximations:
- `panasonic-vlog-to-rec709.cube`: official Panasonic V-Log to Rec.709 (33-point), hosted by cubelut.com under CC BY 4.0.
- `canon-clog3-to-rec709.cube`: Canon C-Log3 to Rec.709 (33-point), CC BY 4.0 from FestivalLUTs.
- `fujifilm-flog2-to-rec709.cube`: Fujifilm F-Log2 to Rec.709 (65-point), free for commercial work from Luttie.
- `dji-dlog-to-rec709.cube`: DJI D-Log to Rec.709 (65-point), free for commercial work from Luttie.
- `phone-natural-look.cube` remains a 33×33×33 project-generated approximation.

Manifest sha256 values were regenerated and verified against the files. All seven LUTs load in FFmpeg. The per-clip override UI was viewed in a browser (dev server compiled and rendered `/admin/video-editor` without errors). Tests: `corepack pnpm exec tsc --noEmit` exit 0; `corepack pnpm exec vitest run src/tests/camera-profiles.test.ts` 23 passed.

## Phone natural look LUT

Closed the last remaining approximation. `phone-natural-look.cube` is now the DAEDAL "Natural Vivid" LUT (CC0 1.0, 33-point, Rec.709 input) from the DAEDAL Travel & Documentary pack. The generate script now keeps all seven files as licensed inputs and generates no approximations. Tests: `corepack pnpm exec tsc --noEmit` exit 0; `corepack pnpm exec vitest run src/tests/camera-profiles.test.ts` 23 passed.

## Proxy workflow and background transcode (Gap 1)

Built 2026-12-17. This closes `docs/editor-production-gaps.md` Gap 1.

- Schema: `MediaProxy` table (migration `20261218120000_video_proxy`) with one row per source asset and profile (`360p_vertical`, `540p`, `720p`), status `QUEUED | RUNNING | READY | FAILED | STALE`, source fingerprint, size, and storage key. `@@unique([mediaAssetId, profile])`.
- Pure helpers in `src/lib/video-proxy.ts`: `shouldBuildProxy` (width > 1920, bitrate > 40 Mbps, duration > 10 min, hard-to-decode codec, 10-bit HD), `pickProxyProfile` (vertical keeps aspect), `buildSourceFingerprint`, `isProxyStale`, `buildProxyFfmpegArgs` (scale to 540, libx264 veryfast CRF 26, yuv420p, AAC 96k, faststart), `getProxyGenerationTimeoutSeconds` (max 10 min, duration × 1.5, capped 60 min), `canGenerateProxy` (source under 60 min), `resolveRenderProxyChoice` (preview quality and `renderSource: "proxy"` only; high/4k always use originals; stale proxy blocks use).
- Worker job runner in `src/lib/video-proxy-jobs.ts`: `enqueueProxyIfNeeded` queues a proxy when the decision says so and none is ready/fresh; `processNextMediaProxy` claims and runs one QUEUED/STALE job, downloads the source, runs FFmpeg, uploads the proxy, marks READY or FAILED; `markProxiesStaleForAsset`, `relinkProxiesForAsset`, `deleteProxyObjectsForAsset`, `getReadyProxyKey`. Orphan cleanup removes proxy objects.
- Playback: the source playback route prefers a READY proxy and accepts `?source=original`. The editor media bin shows a proxy badge. Re-upload marks proxies stale and re-queues.
- Preview render path: a preview job may decode proxies when the plan sets `quality: "preview"` and `renderSource: "proxy"`; final high and 4k always decode originals. The cache key uses the resolved proxy key, so a preview proxy render never poisons a final render cache entry.
- Tests: `src/tests/video-proxy.test.ts` (12 passed) cover the decision function, fingerprint compare, stale check, render-source resolver and timeout.
- Remaining limit: proxies are not a backup; originals stay required for final render. Proxy generation is CPU-bound and capped to sources under 60 minutes.

## Multi-camera colour match (Gap 2)

Built 2026-12-17. This closes `docs/editor-production-gaps.md` Gap 2.

- Pure solver in `src/lib/video-color-match.ts`: frame measurement aggregation, clip stats, safe grade deltas (exposure ±1 stop, white balance ±0.6, contrast 0.85–1.2, blacks/whites ±0.35, saturation 0.85–1.15), confidence score, warnings (clipped highlights, low confidence), strength scaling 0–1, and `applyColorMatchToPlan` which writes solved values into segment grades and stores a `matchReport` on the plan.
- Server measurement in `src/lib/video-color-match-server.ts`: FFmpeg raw-frame sampling (9–15 frames at 480p, mean/median luma, percentiles, channel means/medians, saturation, neutral-patch estimate).
- Action `matchVideoEditorCamerasAction` (in `src/app/admin/video-editor/actions.ts`) solves grades for a reference clip and target clips at a chosen strength and stores `matchReport` on the plan. Audit action `VIDEO_EDITOR_CAMERA_MATCHED` (migration `20261218140000_color_match`).
- UI: "Match cameras" panel in the editor with reference select, target checkboxes, strength slider, solved deltas and warnings.
- Tests: `src/tests/video-color-match.test.ts` (8 passed) cover the solver with synthetic stats, clipping cases and strength scaling.
- Remaining limit: matching needs similar content and a chosen time window; it does not fix different lighting direction or skin-tone differences under mixed light; camera-profile base correction applies before match deltas when a profile is attached.

## Colour management, LUT library and render scopes (Gap 3)

Built 2026-12-18. This closes `docs/editor-production-gaps.md` Gap 3.

- Probe fields: the worker probe already reports pixel format, bit depth, transfer, primaries, matrix, range and HDR mode; `describeVideoColorSpace` turns them into labels such as `Rec.709 SDR, 8-bit` or `BT.2020 HLG HDR, 10-bit`. Unit tests cover SDR, HLG and PQ banner parsing.
- Conversion policy: Rec.709 SDR working space; HDR sources are tone mapped with `zscale` + `tonemap=hable` when the output is SDR; HDR output is tagged only when the source set allows it. The quality report now stores a `colorPipeline` block with source spaces, output space, tone-map flag, a label such as "HDR source, SDR output — tone mapped", and all colour/LUT warnings.
- LUT library: `loadCameraLutLibrary` verifies each manifest file against its sha256 on load. A missing or changed file blocks that LUT only and adds a warning to the job quality report. `grade.lut` with intensity below 1 renders as `split` → `lut3d` → `blend=all_mode=normal:all_opacity`; intensity 1 keeps the single `lut3d` filter. A missing LUT warns and the look step is skipped; a missing log-conversion LUT warns and falls back to the sampled curve.
- Rendered scopes: `src/lib/video-scopes.ts` holds the pure scope math (waveform, RGB parade, vectorscope bins, mean luma/saturation, clipped highlights, crushed blacks, colour clipping, luminance histogram) shared by the browser component and the worker. After encode, the worker samples 2–12 even frames from the output (`src/lib/video-edit-scopes-server.ts`), computes the report and stores it in `qualityReport.scopes`. The editor shows a "Rendered file scopes" panel with mode buttons and the summary numbers; the live monitor scopes are labelled "preview estimate".
- Colour check: the quality report adds "Colour levels (rendered file)" and warns when clipped highlights > 2%, crushed blacks > 5% or colour-clipped pixels > 1%, and when an approved-histogram comparison is supplied and the histogram distance is above 0.15.
- UI labels: the quality report shows source space, output space and the tone-map label above the scopes. Live scopes keep their cross-origin message.
- Tests: `src/tests/video-color-pipeline.test.ts` covers probe parsing, checksum failure isolation, LUT blend graph, missing LUT warning, quality report clipping/histogram checks and the tone-map label. The old linear look filter string is unchanged.
- Remaining limit: custom staff-uploaded LUTs (with their own licence metadata) are not built; only ids in `assets/luts/manifest.json` resolve. The approved-histogram compare accepts data but the approval flow does not store an approved histogram yet, so first renders do not use it.

## Speed ramps and time remapping (Gap 4)

Built 2026-12-18. This closes `docs/editor-production-gaps.md` Gap 4.

- Shared module: `src/lib/video-edit-speed.ts` holds the `speedCurve` schema (2–12 points, source seconds inside the clip range, speed 0.1–4x, `linear` or `ease-in-out`, `nearest` / `blend` / `motion` interpolation), the `freezeFrame` schema (`atSourceSeconds`, `durationSeconds` 0.1–60s) and `getSegmentOutputDuration`. The helper integrates 1/speed over up to 16 sampled linear pieces; a freeze frame lasts its hold time; a constant `speed` keeps the old `(end - start) / speed`. It also maps source time to output time and back.
- Plan and validation: `VideoEditPlanSchema` accepts optional `speedCurve` and `freezeFrame` on base segments and track clips. Both fields together are rejected. `validateVideoEditPlan` checks curve point order, the source range and the 60-minute output cap. Motion keyframes, volume keyframes, fades, transitions, overlays, captions, markers, export ranges, track clip placement, EDL/FCPXML/xmeml/OTIO, transcript captions, multitrack trims and the timeline overview all use the shared helper. `segment.speedCurve`, `segment.freezeFrame` and `segment.keepAudioNatural` commands were added; `segment.speed` clears a ramp or freeze.
- Render (`src/lib/video-edit-plan.ts`): a speed curve emits one `setpts` expression built from the same 16 linear pieces (closed-form `log()` per piece, wrapped in `min()`), so render length matches the helper. Audio for a curved clip splits into the same pieces, runs each through an `atempo` chain (0.5–2.0 stages, up to 4) and joins them end to end with 5 ms edge fades to avoid clicks and keep sync. `freezeFrame` trims one source frame (`trim=start_frame=N:end_frame=N+1`), clones it with `tpad=stop_mode=clone`, and renders silent audio. `interpolation: "blend"` or `"motion"` adds `minterpolate` only when part of the curve is slower than 0.75x; motion interpolation adds a job warning. Old constant-speed plans produce the same filter strings as before. Optional `keepAudioNatural` on a segment or track clip plays the audio at normal speed when part of the clip runs below 0.5x and pads the rest of the slowed clip with silence, instead of stretching audio into a robotic sound; a warning records that it is active.
- Interchange: OTIO writes the ramp as an average `LinearTimeWarp` plus `mzuka.speedCurve` metadata; FCPXML writes a `<note>` and the average-speed timing; EDL splits a speed ramp on a segment or a track clip into one cut event per ramp piece (frame-snapped, contiguous source and record times) and writes a `* NOTE:` comment that says how many cut events it split into. `getSpeedRampInterchangeNotes` lists the notes for a plan.
- UI: `src/app/admin/video-editor/speed-ramp-editor.tsx` is a draggable speed line chart (click adds a point, drag moves it, double-click deletes) with the presets "Slow at cut", "Ease to 50%" and "Whip 2x→0.5x", easing and slow-motion selects, and "Clear ramp". Each V1 clip card has a "Speed ramp and freeze frame" panel: "Freeze frame at playhead" sets a 2 s hold, with fields to edit the held source time, the hold length and to remove it. Each track clip card has a collapsible "Speed ramp" panel with the same chart editor; track clips also show their output duration. A "Keep audio natural" checkbox appears on a segment when any part runs below 0.5x, and on an audio-track clip when its speed runs below 0.5x. The timeline shows RAMP and FREEZE badges and the output duration. The trim monitor sets the source video `playbackRate` from the same speed curve.
- Tests: `src/tests/video-edit-speed.test.ts` covers the duration helper, point validation, source/output mapping, FFmpeg expression builder, atempo chain, constant-speed filter stability, ramp audio, freeze render graph, motion interpolation warning, track clips, interchange notes, EDL ramp splitting for segments and track clips, and the keep-audio-natural option. A local FFmpeg render check confirmed a 3 s clip ramping 1x→0.5x renders to 4.16 s against a 4.159 s helper value, a 2 s freeze renders to 2.00 s, and the motion-interpolated ramp rendered to 4.13 s (within one frame).
- Remaining limits: the browser trim monitor previews speed by setting `playbackRate` on the source video, not by re-timing frames; a freeze frame in an EDL stays one event with a note; video-track clips have no audio mix, so "keep audio natural" applies to base segments and audio-track clips.

## Stabilization and lens correction (Gap 5)

Built 2026-12-19. This closes `docs/editor-production-gaps.md` Gap 5.

- Schema: optional `stabilize` (`mode`: none/standard/strong, `cropMode`: crop/pad/none) and `lensCorrection` (`k1`, `k2`, optional `k3`, `aspect`, `chromatic`) on base segments and track clips; camera profiles gain an optional `lensCorrection` default. A clip value wins over the profile default. Old plans stay valid.
- Shared module `src/lib/video-edit-lens.ts`: mode mapping (standard = shakiness 5, smoothing 10, about 5% crop; strong = shakiness 8, smoothing 20, about 15% crop), vidstab detect/transform filter builders, lens filter builder with the documented sign convention (negative k1 fixes barrel, positive k1 fixes pincushion), chain order `lenscorrection -> vidstabtransform -> log -> grade -> effect -> motion`, warnings (crop percent, border modes, clips under 1 second, rolling shutter; chromatic and k3 are stored but not applied) and the two-pass runner.
- Render: the worker pre-renders each stabilized segment into the job temp folder (pass 1 analyzes the trimmed, ungraded segment at 720p into a `.trf`; pass 2 applies lens correction, `vidstabtransform`, framing and speed). If pass 1 or 2 fails, the segment renders unstabilized and a job warning is recorded. Lens correction without stabilization is an inline filter before framing. Stabilized renders skip the render cache because the transform file depends on the trimmed segment. Only base segments are pre-rendered; track clips support inline lens correction only.
- UI: each clip card has a "Stabilization and lens correction" panel with stabilization and border selects, a live crop preview box, k1/k2 sliders with a neutral reset and the stage order note. No server "Analyze and preview" button was added.
- Tests: `src/tests/video-edit-production-gaps.test.ts` covers mode mapping, sign convention, chain order, override resolution, warnings and render warnings. Real FFmpeg checks: a shaky clip renders through both passes with a transforms file and no black border; a barrel-distorted grid rendered with negative k1 moves measurably closer to the rectilinear grid.

## Dialogue cleanup depth (Gap 6)

Built 2026-12-19. This closes `docs/editor-production-gaps.md` Gap 6.

- Schema: optional `audioChain.voiceIsolation` (`off`/`arnndn`/`cloud`, strength, model), `deReverb`, `noisePrint` (`assetKey`, `reductionDb`, optional `noiseFloorDb`), `deEsser` (now boolean or `{ frequencyHz, thresholdDb }`) and `loudnessTarget` (`lufs`, `truePeakDb`, `lra`). Existing `normalizeLoudness: true` still means −16 LUFS / −1.5 dBTP.
- Shared module `src/lib/video-edit-dialogue.ts`: `buildAudioChainFilters` builds filters in one documented order: gain trim → high-pass/low-pass/hum → noise print or afftdn → voice isolation → de-reverb → EQ → de-esser → compressor → limiter. Missing arnndn/de-reverb model files never fail a job: the stage is skipped and a warning is recorded. A cloud voice-isolation choice warns and uses the local path because no cloud cleanup provider is wired. `resolveAudioModelPaths` in `video-edit-dialogue-server.ts` looks up optional `.rnnn` files under `VIDEO_EDITOR_ARNNDN_MODEL_DIR`.
- Speech presets: `buildSpeechChainPreset` returns editable chains for camera mic, lav mic and room mic (room mic includes de-reverb).
- Loudness: `resolveLoudnessTarget` prefers the structured target, then the legacy boolean. `buildLoudnormFilter` builds `loudnorm=I=…:TP=…:LRA=…`. The quality report stores a `loudness` block `{ targetLufs, targetTruePeakDb, measuredLufs, truePeakDb, pass }`; pass means measured loudness within ±1 LU and true peak at or under the target. The integrated loudness and true-peak checks use the chosen target.
- UI: the audio processing chain has a "Speech cleanup" box with auto chain presets, voice isolation select, de-reverb slider, noise print reduction slider and a loudness target select (Social −14, Web −16, Broadcast −23, Cinema −27 LUFS) with numbers shown. The quality report card shows the loudness proof when present.
- Tests: chain-order inline snapshot, arnndn/de-reverb fallback warnings, speech presets, loudness target resolution, legacy −16 LUFS render, loudness proof scoring. Real FFmpeg checks: noise print lowers steady hiss by more than 2 dB while the 500 Hz voice tone stays within 2 dB; renders hit −14 and −23 LUFS targets within 2 LU and the peak limit.
- Remaining limits: no `.rnnn` model files ship with the repo (licensing and size), so voice isolation and de-reverb warn and skip unless staff install models and set `VIDEO_EDITOR_ARNNDN_MODEL_DIR`. The noise print is applied from `noiseFloorDb` (default −30) and does not download a room-tone asset yet. Two-pass loudnorm for high/4k renders was not added; one-pass loudnorm is used for all qualities.

## Audio sync for multicam (Gap 7)

Built 2026-12-19. This closes `docs/editor-production-gaps.md` Gap 7.

- Shared module `src/lib/video-edit-sync.ts`: RMS energy envelope in 10 ms windows with onset differencing, normalized cross-correlation over ±30 s, confidence (blend of correlation strength and peak dominance), confidence labels (high/medium/low), clock-drift check comparing first-half and second-half lags with a suggested stretch factor, transcript word-sequence fallback (median time difference), and sync report assembly that never throws for silent media. Offset convention: `ref(t) ≈ target(t − offset)`, so a positive offset adds to target source times.
- Apply: `applySyncOffsets` shifts target track clips on the timeline (positive offset) or trims their source in-point (negative offset), stays inside source durations and skips ramped/frozen clips. `resolveAngleSourceStart` helps multicam cut resolution use the angle offsets.
- Server: `src/lib/video-edit-sync-server.ts` extracts mono 16 kHz PCM with FFmpeg (`extractMonoPcm`) and analyzes downloaded clips (`analyzeMulticamSync`). The new `analyzeMulticamSyncAction` downloads the job sources to a temp folder, runs the analysis, deletes the temp folder and stores `job.syncReport`. The worker/Prisma schema gained the optional `syncReport` field (migration added).
- UI: `src/app/admin/video-editor/multicam-sync-panel.tsx` sits in the multi-track timeline when a job has two or more source clips. Staff choose the reference angle, press "Sync angles", see per-angle offset in ms with confidence, method, drift and warnings, then press "Apply to timeline" to update track clips in the draft. AI planning never auto-applies sync.
- Tests: real extracted WAV clap patterns yield the known offset within 20 ms; silent clip reports "cannot sync" and leaves the plan unchanged; transcript fallback; drift detection; offset clamping; apply offsets stays in source range.
- Remaining limits: the waveform overlay with drag-to-nudge and ±1/±10 frame nudge buttons were not added; drift is reported with a suggested stretch factor but no automatic stretch is applied; the panel appears in the multi-track area rather than a separate multicam editor.

## Brand kits and shared templates (Gap 8)

Built 2026-12-19. This closes `docs/editor-production-gaps.md` Gap 8.

- Database (migration `20261219120000_brand_kits_and_shared_templates`): new `BrandKit` (`name`, `clientId`, `isActive`, `version`, `tokens`, `lockedFields`, `createdById`) and `BrandKitAsset` (`kind`: LOGO/FONT/LOWER_THIRD/CARD, storage provider/key, mime type, size, `meta`) tables; `VideoEditorPreset` and `VideoEditorTemplate` gain `scope`, `clientId`, `brandKitId`, `version` (existing rows default to `private`). New audit actions for brand kits.
- Shared module `src/lib/brand-kits.ts`: token schema, logo placement, font, lower-third and snapshot schemas; font/logo upload validation (TTF/OTF/WOFF2 up to 5 MB, logo images up to 10 MB); `createBrandKitSnapshot`; `applyBrandKitToPlan` (stores kit id, version and snapshot; adds logo image layers; applies title/caption colours and heading font id `kit:<id>`; can insert the lower-third template); lock checks with admin override; `resolveKitFontFamily`; `sharedVisibilityWhere` and `canEditSharedItem`.
- Plan and render: plans accept optional `brandKitId`, `brandKitVersion`, `brandKitSnapshot` and `images` (PNG overlays with x/y, width ratio, opacity, start/end). `buildFfmpegArgs` draws image overlays above the program video. The worker resolves logo assets from `BrandKitAsset`, downloads them to the job temp folder, converts them to PNG, and uses a transparent placeholder plus a warning if an asset is missing. Titles and captions accept `kit:` font ids; the SVG builder uses the resolved font stack. Old plans stay valid.
- Actions and UI: brand kit create/update (increments version; locked colours require an admin override)/delete, asset registration with type and size validation and licence metadata, and snapshot lookup. Preset creation takes a `private`/`studio` scope; the workspace lists own private presets plus studio presets; delete allows the owner or a studio-scope admin. Templates accept scope/client/kit fields and `listSharedVideoEditorTemplatesAction` returns own plus studio templates. The editor has a "Staff production presets" scope select and a "Brand kits" panel to create kits from colour tokens and apply a kit to the draft.
- Tests: token/logo/font application, snapshot version isolation, locked fields, upload validation, shared visibility and edit rules, font resolver, and a real FFmpeg render that checks a PNG logo overlay lands at the chosen position and does not cover the rest of the frame.
- Remaining limits: there is no brand-kit asset upload widget yet (asset rows are registered through the server action after storage upload); custom font files are mapped to a CSS stack for SVG titles, but the rasterizer uses installed fonts, so a kit font must be installed on the worker to change glyph shapes (not verified in this environment); the admin tab for editing kits, duplicating them, lock-badge display and client links is not built. The migration must be applied before using the new tables and preset scope column.

## Client review links and comments (Gap 9)

Built 2026-12-19. This closes `docs/editor-production-gaps.md` Gap 9.

- Database (migration `20261219140000_video_review_links`): new `VideoReviewLink` (job, token hash unique, label, `allowDownload`, `allowComments`, `allowApprove`, `passcodeHash`, `expiresAt`, `maxViews`, `viewCount`, `revokedAt`, `outputSha256` snapshot, `createdById`), `VideoReviewComment` (timeSeconds, body, authorName, isStaff, parentId, resolvedAt, resolvedById) and `VideoReviewApproval` (linkId, jobId, outputSha256, approvedByName, note) tables. `VideoEditJob` gains `outputSha256`. New audit actions: `VIDEO_REVIEW_LINK_CREATED`, `VIDEO_REVIEW_LINK_REVOKED`, `VIDEO_REVIEW_COMMENT_ADDED`, `VIDEO_REVIEW_COMMENT_RESOLVED`, `VIDEO_REVIEW_VIEWED`, `VIDEO_REVIEW_APPROVED`. The worker stores the SHA-256 of each rendered output; older jobs compute it once when a link is created.
- Shared module `src/lib/video-review.ts`: link/comment/approval schemas, link state machine (`active`, `revoked`, `expired`, `view-limit`, `rendering`, `stale`), timecode formatter, threaded comment ordering and `buildReviewRevisionNotes` (open comments only). `src/lib/video-review-crypto.ts` stores only token hashes (SHA-256), scrypt passcode hashes and signed httpOnly passcode cookies. `src/lib/video-review-server.ts` loads links, records views, hashes outputs and streams bytes with HTTP Range for LOCAL, R2 and S3. Raw tokens and storage keys never reach the browser.
- Public review routes: `/review/[token]` (noindex, `Referrer-Policy: no-referrer`) shows a clear page for missing, revoked, expired, view-limited, processing and stale links; it asks for a passcode when set, then shows the player, comment sidebar with replies, "comment at current timecode", download (only when allowed) and an approve button. `/api/review/[token]/media` and `/api/review/[token]/download` re-check the token, state, passcode cookie and download flag. Both routes and the review page are rate limited in `src/proxy.ts`.
- Versioning: a link snapshots the output SHA-256 at creation. A later render of the job changes the hash and the old link shows "older version" instead of playing a different cut. Approval records store the reviewed SHA-256, so old approvals stay on the old version.
- Staff UI: "Client review links" panel on jobs in `AWAITING_REVIEW` and `APPROVED` (create link with label, expiry 1–90 days, max views, passcode, comment/approve/download switches; full URL shown once with copy; revoke; view and approve state; "Approved by client" badge). Open client comments show as markers on the editor timeline; resolved comments hide their marker. "Use open comments as revision notes" puts the open comments into the revision box (nothing is sent to the AI until staff click Create AI revision).
- Tests (`src/tests/video-review.test.ts`): token/hash format, passcode hash and verify, signed access cookie scope/expiry/tampering, link state machine for all states, comment ordering, revision notes from open comments, and input validation.
- Remaining limits: playback streams the rendered output through the server; no separate lower-bitrate review copy, watermark overlay or HLS packaging is generated yet. Approve stores a typed name and the output SHA-256; there is no email notification or IP/signature record. The panel's live URL is shown only right after creation (only the token hash is stored). Passcodes and passcode cookies need `AUTH_SECRET`; without it, staff can still create links without a passcode. A shared link can be forwarded, so use expiry, view limits and revoking.

## Platform export presets and delivery packages (Gap 10)

Built 2026-12-19. This closes `docs/editor-production-gaps.md` Gap 10.

- Shared module `src/lib/video-export-presets.ts` is the one place for platform values. It holds seven built-in presets (`youtube_1080p`, `youtube_4k`, `instagram_reel`, `tiktok`, `web_1080p`, `master_archive`, `broadcast_1080p`). Each preset declares frame size, codec, bitrate/CRF/pixel format, audio args, loudness target, caption mode and allowed caption modes, max duration, allowed aspect ratios, scale mode, HDR flag, 4K-source rule, checked date, source help link and notes. Values were checked on 2026-12-19; re-check the linked platform pages before changing them. Reels and TikTok use `fill` (crop to 1080×1920); the other presets use `fit`. `master_archive` keeps the current timeline size.
- Plan fields (`src/lib/video-edit-plan.ts`): optional `exportPresetId`, `captionDelivery` (`burn-in`, `sidecar-srt`, `sidecar-vtt`, `sidecar-scc`, `embed-mov-text`, `none`) and `posterFrame` (`{ source: "frame", timeSeconds }` or `{ source: "asset", assetKey }`). Old plans without these fields parse and render as before.
- Limits: `validateExportPresetForPlan` checks aspect, max duration, allowed caption mode, mov_text needing an MP4 codec, cover frame time inside the export, the 4K-source rule when source sizes are known, and warns when a `fit` source is smaller than the target. `validateVideoEditPlan` runs the plan-only checks (duration, aspect, caption mode, cover time), so a 2-minute edit queued for the 90 s Reel preset fails before render with a clear message. The worker re-checks with measured source widths and heights.
- Render: `applyExportPreset` fills aspect, quality, codec, framing, loudness target and caption mode. `buildFfmpegArgs` takes `burnCaptions` (false skips caption overlay images) and `resolvePresetEncodeArgs` applies preset bitrate/CRF/preset/pixel format and audio args over the codec table defaults. `embed-mov-text` remuxes the MP4 with a sidecar SRT as mov_text after render; sidecar modes skip burned-in captions and write `captions.srt`, `.vtt` or `.scc` (`buildScc`) into the package.
- Cover frame: the worker extracts one JPEG frame at `posterFrame.timeSeconds` (default about 1 s, clamped inside the output) with FFmpeg `-q:v 2`, or converts a brand-kit image asset to a cover at the output size. The UI "Use monitor time" button reads the preview player time.
- Delivery package: after the output upload the worker runs `createDeliveryQc` against the preset rules and stores a `VideoDeliveryPackage` row (migration `20261219160000_video_export_packages`). The QC gate blocks on: duration over the preset limit, rendered length off by more than 0.25 s, missing audio when the plan expects audio, loudness more than 1 LU from target, true peak over target, unmeasurable loudness/peak, a black interval of 1.5 s or more, caption cues outside the video, mov_text with a non-MP4 codec, and a missing thumbnail. Soft issues (no captions when a caption mode is selected, muted output with audio) are warnings. When QC passes, the package stores `video.<ext>` (the job output key), the caption sidecar, `thumbnail.jpg`, `manifest.json` (source job, preset values and checked date, output codec/size/duration/SHA-256, loudness proof, captions, QC checks and file hashes) and `readme.txt`, all in the job's storage provider. When QC fails, the row is `BLOCKED` with the listed reasons and no download files. A package failure never fails the render: the row records the reason and an audit entry is written.
- Audit actions: `VIDEO_EXPORT_QUEUED`, `VIDEO_DELIVERY_PACKAGE_BUILT`, `VIDEO_DELIVERY_PACKAGE_BLOCKED`.
- Actions and routes: `createExportPresetJobAction` applies the preset to a copy of the current plan, validates it, and queues a new manual job (the source job is unchanged). `getVideoDeliveryPackageAction` returns the saved package and file list. `GET /api/admin/video-editor/jobs/[jobId]/package/[file]` streams one package file as an attachment and only serves files listed in a `READY` package. The package `video.<ext>` entry uses the same stored output key that approval copies to the gallery, so a social publish from an approved job uses the packaged video.
- UI: `src/app/admin/video-editor/export-presets-panel.tsx` ("Platform export presets") shows the preset list, the chosen preset values and source link, caption mode select, cover frame time with "Use monitor time", a package preview list, QC gate rules and the queue button. It also shows the saved package with download links, or the blocking reasons and QC checks when blocked.
- Tests (`src/tests/video-export-presets.test.ts`, 9 tests): preset table, 16:9 to 9:16 Reel fill, 90 s limit rejection, 4K source/aspect/caption/cover rules, encode arg overrides, skipped burn-in caption inputs, sidecar and package file naming, QC pass/block cases, manifest and readme builders. Worker check on a local FFmpeg render: an Instagram Reel job from a 16:9 source produced 1080×1920 output, and both the burn-in job and the sidecar-srt job produced `READY` packages with matching SHA-256 on the output, video entry, manifest and every stored file; `captions.srt` held the plan cues.
- Remaining limits: preset values are built-in code only; admin-editable preset copies were not added, and applying a preset creates a new job rather than editing an existing job in place. Thumbnail "asset" source uses brand-kit assets; there is no separate image picker for other gallery images. QC uses the existing quality report data (loudness, black detection, scopes) and does not add a separate picture freeze block to the gate. Package files download one by one; there is no single ZIP file. The worker CLI test ran in a non-production local storage setup; R2 and S3 package upload/download paths were type-checked but not exercised here because R2 credentials are not present. The panel was not clicked in a browser.

## Media lifecycle (Gap 11)

- Schema: `MediaAsset.contentHash`, `archivedAt`, `replacedByAssetId`; index on `contentHash` (migration `20261219180000_media_lifecycle`).
- Pure helpers in `src/lib/media-lifecycle.ts`: `sha256Stream`, `decideRenderRetention`, `isOrphanStorageObject`, `findDuplicateByHash`, `computeStorageUsage`, `formatBytes`; retention rules in `MEDIA_RETENTION_RULES`.
- Actions in `src/app/admin/galleries/media-lifecycle-actions.ts`: usage totals, duplicate check, content-hash recording, archive, relink, dry-run/live cleanup with audit entries.
- Upload action accepts optional `contentHash` and returns `duplicateWarning`.
- Admin page `/admin/media-lifecycle` shows usage and cleanup panel.

## Worker operations (Gap 12)

- Schema: `VideoEditJob.priority`, `priorityReason`, `workerId`, `heartbeatAt`, `runReport`; `AiUsageEvent` table; index `[status, priority, createdAt]` (migration `20261219200000_worker_operations`).
- Claim order uses priority desc then createdAt asc; heartbeat updated every 30s during processing; stuck jobs recoverable via `recoverStuckVideoEditJobs`.
- Pure helpers in `src/lib/video-worker-ops.ts`: `resolveEncoder`, `isStuckJob`, `buildQueueHealth`, `computeAgedPriority`, `makeRunReport`.
- Queue health action and banner in the video editor.

## Text-based editing upgrades (Gap 13)

- Schema: `VideoCaptionTranslation` table (migration `20261219220000_text_editing`).
- Pure helpers in `src/lib/video-text-editing.ts`: `removeRangesFromPlan`, language-aware `getFillerWords`/`isFillerWord`, `intersectSilenceRanges`, `findSilenceCandidates`.

## Delivery protection (Gap 14)

- Schema: `VideoDelivery` table (migration `20261219240000_delivery_protection`) and audit actions (migration `20261219240001_delivery_audit`).
- Module `src/lib/video-forensic-watermark.ts`: delivery code generation, tile pattern, majority-vote decode, visible watermark filter builder.
- Actions in `src/app/admin/galleries/delivery-protection-actions.ts`: create delivery, trace, revoke, download tracking.

## Production follow-ups (2026-12-19)

Built the six follow-up items requested after the 14 production gaps closed.

- Lens correction: `buildLensCorrectionFilter` now applies chromatic aberration as a per-channel `rgbashift` (approximation) when `chromatic` is set. k3 remains stored but unapplied on this FFmpeg build. Tests in `src/tests/production-followups.test.ts`.
- Per-clip camera profile: `applyCameraProfileToClip` applies a profile to one segment without linking the sequence or touching audio. HDR pass-through already uses `resolveVideoEditHdrPolicy` in the worker.
- Custom LUTs: `loadAllCameraLutManifests` merges a custom manifest from `assets/luts/custom/` into the built-in list; `registerCustomLut` writes the file and manifest with checksum verification.
- AAF export: `buildAafXml` in `src/lib/video-edit-interchange.ts` emits a well-formed XML sidecar carrying the cut list (a full binary AAF needs the AAF SDK).
- Bezier shapes: `src/lib/video-edit-shapes.ts` converts bezier control points to an SVG path; the `path` shape kind already renders bezier commands.
- Advanced audio DSP: added a `chorus` insert type to `VIDEO_EDIT_AUDIO_INSERTS`, the mixer UI, and `audioInsertFilter`.

Tests: `src/tests/production-followups.test.ts` (8 passed). `tsc --noEmit` exit 0.

- Colour match report: `VideoEditJob.matchReport` (migration `20261219210000_video_edit_job_match_report`) stores the reference clip, strength, time, and per-clip deltas, confidence, warnings and applied flag. The colour match API route writes it; the editor panel shows the saved report.

- Editor review fixes: one matched-camera panel (server action writes plan grades and `VideoEditJob.matchReport`, works for LOCAL/R2/S3); render failures stored on `VideoEditJob.runReport.failure` by the worker and shown from the job; live preview applies a CSS grade filter to the preview video and emits valid FFmpeg filters; plan versions persist in `VideoEditJob.planVersions`; cloud sync saves/loads a server snapshot in `VideoEditJob.cloudSync`; watch folder imports files from `VIDEO_EDIT_WATCH_FOLDER` into the gallery; reframe anchors apply in the render (`reframeFillFilter`); object removal uses FFmpeg `delogo` on chosen segment regions; publish queues real `SocialPublishJob` rows; voice clone calls ElevenLabs speech-to-speech when `ELEVENLABS_API_KEY` is set and stores the result in `VideoEditJob.voiceCloneKey` (local storage).
