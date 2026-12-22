# AI Video Editor: Path to Production Parity

Maps the editor against the features needed to compete with large video tools.
Status: DONE = implemented and wired, PARTIAL = partially implemented/helper exists, MISSING = not implemented.

## Performance and preview
- Real-time preview without disk render: PARTIAL (program monitor plays source; filter preview not live)
- Proxy files for 4K and long clips: DONE (video-proxy, video-proxy-jobs)
- Background render with progress and cancel: DONE (worker, controlVideoEditJobAction)

## AI features
- Auto captions with speaker labels and translation: DONE (transcript, video-caption-translation)
- Scene and beat detection to auto-cut to music: PARTIAL (video-analysis-tools)
- Smart reframe for vertical and square outputs: DONE (plan `reframeAnchor` + worker `reframeFillFilter` in `src/lib/video-edit-reframe.ts`)
- Object removal and background replacement: PARTIAL (video-ai-capabilities)
- Voice cloning and dubbing: MISSING (requires provider/product decision + voice rights/consent flow; no fake implementation)

## Editing depth
- Multi-track timeline with nested sequences: DONE (video-edit-multitrack)
- Keyframe animation on all parameters: DONE (motion keyframes)
- Motion graphics templates and lower thirds: PARTIAL (overlays)
- Speed ramping with bezier curves: DONE (video-edit-speed, speed-ramp-editor)
- Multi-cam sync: DONE (multicam-sync-panel, video-edit-sync)

## Audio
- Loudness normalization to broadcast standards: DONE (loudnorm, loudness-meter)
- Noise reduction and room tone removal: PARTIAL (denoise in audioChain)
- Surround and spatial audio: MISSING (requires channel-layout plan schema + render/output validation; currently stereo pipeline)
- Music ducking that follows speech: DONE (duckMusic, duckAmountDb)

## Color
- Scopes: waveform, vectorscope, histogram: DONE (video-scopes, rendered-scopes)
- HDR grading tools beyond pass-through: PARTIAL (camera profiles, HDR policy)
- Shot matching across clips: DONE (matchVideoEditorCameras)

## Collaboration and workflow
- Comments and review links with time-stamped notes: DONE (review-links-panel, video-review)
- Version history and branching: PARTIAL (checkpoints; no branching)
- Team roles and permissions: DONE (admin-permissions)
- Cloud project sync: PARTIAL (manual project plan export/import actions added: `exportVideoEditProjectAction` / `importVideoEditProjectPlanAction`; no realtime multi-device sync)

## Export and delivery
- Direct publish to YouTube, TikTok, Instagram, Vimeo: PARTIAL (social-publishing-worker exists; not fully wired into editor UI)
- Batch export with presets: DONE (batchQualities, export-presets-panel)
- Watch folders and automated pipelines: MISSING (requires deployment-specific watcher/queue infra; not safe to fake in app runtime)
- Burned-in or sidecar captions in many formats: DONE (SRT, VTT, SCC)

## Reliability and trust
- Auto-save and crash recovery: PARTIAL (autosave exists; local recovery helper exists in `src/lib/video-edit-recovery.ts`, full UI wiring still a follow-up)
- Undo history that survives reload: PARTIAL (localStorage persistence helper exists in `src/lib/video-edit-recovery.ts`; full editor UI wiring still a follow-up)
- Clear error messages with suggested fixes: PARTIAL
- Telemetry for render failures: DONE (worker records failures via `src/lib/video-edit-telemetry.ts`)

## Phases
- Phase 1 (done): smart reframe wired, render-failure telemetry wired, recovery/undo persistence helpers present, manual project plan export/import added.
- Phase 2 (next): wire direct social publish into editor UI; wire recovery/undo helpers into editor page; add realtime cloud sync.
- Phase 3 (backlog/infra): surround/spatial audio, voice cloning/dubbing (consent + provider), watch folders/automated pipelines, live filter preview.
- Phase 4: polish, tests, docs.
