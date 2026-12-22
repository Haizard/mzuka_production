# AI Video Editor: Path to Production Parity

Maps the editor against the features needed to compete with large video tools.
Status: DONE = implemented and wired, PARTIAL = partially implemented/helper exists, MISSING = not implemented.

## Performance and preview
- Real-time preview without disk render: PARTIAL (live CSS/filter preview helpers wired in editor; full realtime rendered preview not live)
- Proxy files for 4K and long clips: DONE (video-proxy, video-proxy-jobs)
- Background render with progress and cancel: DONE (worker, controlVideoEditJobAction)

## AI features
- Auto captions with speaker labels and translation: DONE (transcript, video-caption-translation)
- Scene and beat detection to auto-cut to music: PARTIAL (video-analysis-tools)
- Smart reframe for vertical and square outputs: DONE (plan `reframeAnchor` + worker `reframeFillFilter` in `src/lib/video-edit-reframe.ts`)
- Object removal and background replacement: PARTIAL (FFmpeg delogo object-removal tool wired in production tools panel; full AI background replacement needs segmentation/inpainting provider)
- Voice cloning and dubbing: MISSING (requires provider + consent/rights flow; no fake implementation)

## Editing depth
- Multi-track timeline with nested sequences: DONE (video-edit-multitrack)
- Keyframe animation on all parameters: DONE (motion keyframes)
- Motion graphics templates and lower thirds: PARTIAL (overlays)
- Speed ramping with bezier curves: DONE (video-edit-speed, speed-ramp-editor)
- Multi-cam sync: DONE (multicam-sync-panel, video-edit-sync)

## Audio
- Loudness normalization to broadcast standards: DONE (loudnorm, loudness-meter)
- Noise reduction and room tone removal: PARTIAL (denoise in audioChain)
- Surround and spatial audio: PARTIAL (output channel layout wired: plan `audioOutputLayout` mono/stereo/5.1 + `plan.set` command + FFmpeg -ac/channel_layout wiring; full per-track spatial panning/binaural mix still backlog)
- Music ducking that follows speech: DONE (duckMusic, duckAmountDb)

## Color
- Scopes: waveform, vectorscope, histogram: DONE (video-scopes, rendered-scopes)
- HDR grading tools beyond pass-through: PARTIAL (camera profiles, HDR policy)
- Shot matching across clips: DONE (matchVideoEditorCameras)

## Collaboration and workflow
- Comments and review links with time-stamped notes: DONE (review-links-panel, video-review)
- Version history and branching: PARTIAL (version save/restore/delete wired; branch workflow supported by restore+save-new-version; dedicated branch UI/helper wiring still light)
- Team roles and permissions: DONE (admin-permissions)
- Cloud project sync: DONE/PARTIAL (manual project plan JSON export/import wired in production tools panel + server actions; no realtime multi-device sync)

## Export and delivery
- Direct publish to YouTube, TikTok, Instagram, Vimeo: PARTIAL (social publish worker/action exists and editor production-tools panel can queue publish; full platform account UX/presets still maturing)
- Batch export with presets: DONE (batchQualities, export-presets-panel)
- Watch folders and automated pipelines: PARTIAL (watch-folder scan UI exists in production tools; deployment watcher/automation infra still required)
- Burned-in or sidecar captions in many formats: DONE (SRT, VTT, SCC)

## Reliability and trust
- Auto-save and crash recovery: DONE/PARTIAL (autosave queue + local recovery save/load wired in editor page; crash-recovery UX still basic)
- Undo history that survives reload: DONE/PARTIAL (undo/redo wired in editor; localStorage history persistence wired via recovery helper)
- Clear error messages with suggested fixes: PARTIAL
- Telemetry for render failures: DONE (worker records failures via `src/lib/video-edit-telemetry.ts`; panel displays failures)

## Phases
- Phase 1 (done): smart reframe wired, render-failure telemetry wired, recovery/undo/autosave wired, manual project plan export/import actions + UI added.
- Phase 2 (next): deepen direct social publish UX, dedicated branch UI, realtime cloud sync.
- Phase 3 (backlog/infra): deeper surround/spatial mixing (binaural/per-track panning), voice cloning/dubbing (consent + provider), deployment watch-folder automation, full realtime rendered preview, full AI background replacement.
- Phase 4: polish, tests, docs.
