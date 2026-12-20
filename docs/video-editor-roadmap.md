# AI Video Editor: Path to Production Parity

Maps the editor against the features needed to compete with large video tools.
Status: DONE = implemented and wired, PARTIAL = helper exists, MISSING = not implemented.

## Performance and preview
- Real-time preview without disk render: PARTIAL (program monitor plays source; filter preview not live)
- Proxy files for 4K and long clips: DONE (video-proxy, video-proxy-jobs)
- Background render with progress and cancel: DONE (worker, controlVideoEditJobAction)

## AI features
- Auto captions with speaker labels and translation: DONE (transcript, video-caption-translation)
- Scene and beat detection to auto-cut to music: PARTIAL (video-analysis-tools)
- Smart reframe for vertical and square outputs: MISSING -> added helper 2026-12-19 (src/lib/video-edit-reframe.ts)
- Object removal and background replacement: PARTIAL (video-ai-capabilities)
- Voice cloning and dubbing: MISSING

## Editing depth
- Multi-track timeline with nested sequences: DONE (video-edit-multitrack)
- Keyframe animation on all parameters: DONE (motion keyframes)
- Motion graphics templates and lower thirds: PARTIAL (overlays)
- Speed ramping with bezier curves: DONE (video-edit-speed, speed-ramp-editor)
- Multi-cam sync: DONE (multicam-sync-panel, video-edit-sync)

## Audio
- Loudness normalization to broadcast standards: DONE (loudnorm, loudness-meter)
- Noise reduction and room tone removal: PARTIAL (denoise in audioChain)
- Surround and spatial audio: MISSING
- Music ducking that follows speech: DONE (duckMusic, duckAmountDb)

## Color
- Scopes: waveform, vectorscope, histogram: DONE (video-scopes, rendered-scopes)
- HDR grading tools beyond pass-through: PARTIAL (camera profiles, HDR policy)
- Shot matching across clips: DONE (matchVideoEditorCameras)

## Collaboration and workflow
- Comments and review links with time-stamped notes: DONE (review-links-panel, video-review)
- Version history and branching: PARTIAL (checkpoints; no branching)
- Team roles and permissions: DONE (admin-permissions)
- Cloud project sync: MISSING

## Export and delivery
- Direct publish to YouTube, TikTok, Instagram, Vimeo: PARTIAL (social-publishing-worker; not wired into editor)
- Batch export with presets: DONE (batchQualities, export-presets-panel)
- Watch folders and automated pipelines: MISSING
- Burned-in or sidecar captions in many formats: DONE (SRT, VTT, SCC)

## Reliability and trust
- Auto-save and crash recovery: PARTIAL (autosave exists; no crash recovery) -> added persistence helper 2026-12-19 (src/lib/video-edit-recovery.ts)
- Undo history that survives reload: MISSING -> added persistence helper 2026-12-19
- Clear error messages with suggested fixes: PARTIAL
- Telemetry for render failures: MISSING -> added helper 2026-12-19 (src/lib/video-edit-telemetry.ts)

## Phases
- Phase 1 (now): smart reframe helper, undo/crash-recovery persistence, render-failure telemetry helper.
- Phase 2: wire direct social publish into the editor; add cloud project sync.
- Phase 3: surround audio, voice cloning integration, watch folders, live filter preview.
- Phase 4: polish, tests, docs.
