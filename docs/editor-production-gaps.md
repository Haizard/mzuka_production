# Editor Production Gaps — Deep Spec for 14 Missing Features

Status: All 14 items are implemented (see docs/build-process.md for per-gap build notes and tests). This file remains the design reference. Each entry says what exists today and what must be added.
Last updated: 2026-12-16
Companion docs: [`docs/camera-profile-spec.md`](camera-profile-spec.md) (advanced camera profile), [`docs/build-process.md`](build-process.md) (what is built).

This file is the build reference for the next production-grade features of the Muzuka Gilbert video editor. It is written so a coding agent can pick one gap and build it without guessing. Every gap follows the same shape:

- **What it is** — plain words.
- **Why it matters** — the production problem it solves.
- **What exists today** — real files and fields.
- **What is missing** — numbered, checkable.
- **Target design** — data model, render, UI, AI, as needed.
- **Limits and risks** — what it will not do.
- **Acceptance checks** — how to prove it works.
- **Size** — rough build size: S (days), M (1–2 weeks), L (2–4 weeks), XL (4+ weeks).

Short words used in this file:

- **Plan** — the validated `VideoEditPlan` JSON that describes an edit (`src/lib/video-edit-plan.ts`).
- **Worker** — the separate process (`pnpm video:worker`, `src/lib/video-edit-worker.ts`) that runs FFmpeg and AI planning.
- **Proxy** — a small, fast copy of a large source file, used for smooth editing, not for final output.
- **LUT** — a lookup table file that maps one set of colours to another.
- **HDR** — high dynamic range video (more brightness levels than standard SDR).

---

## 1. Summary Table

| # | Gap | Priority | Today | Size | Depends on |
| --- | --- | --- | --- | --- | --- |
| 1 | Proxy workflow and background transcode | P0 | Manual proxy upload, used only for AI requests | L | — |
| 2 | Multi-camera colour match | P0 | None; grade is per clip only | L | Camera profile spec |
| 3 | Colour management, LUT library, render scopes | P1 | Scopes in browser only; no LUT library | M | Camera profile spec |
| 4 | Speed ramps and time remapping | P1 | Constant speed 0.25x–2x | M | — |
| 5 | Stabilization and lens correction | P1 | None | M | — |
| 6 | Dialogue cleanup depth | P0 | `afftdn`, EQ, compressor, limiter, loudness −16 LUFS | M | — |
| 7 | Audio sync for multicam | P1 | Multicam cut resolver exists; no sync | M | — |
| 8 | Brand kits and shared templates | P1 | Per-user presets and workflow templates; no brand kit | L | — |
| 9 | Client review links and comments | P0 | Private renders; approval action only | L | — |
| 10 | Platform export presets and delivery packages | P1 | Aspect/quality/codec chosen by hand | M | — |
| 11 | Media lifecycle (cleanup, dedupe, relink, quota) | P1 | None | M | — |
| 12 | Worker operations (priority, cost, alerts, GPU) | P0 | FIFO claim, no priority, no cost log | M | — |
| 13 | Text-based editing upgrades | P2 | Remove phrase, filler/silence hints, short-form repurpose | M | — |
| 14 | Delivery protection (forensic watermark, tracking) | P1 | Watermarked photo previews; gallery access logs | M | — |

Priority: **P0** = blocks reliable paid production; **P1** = needed for a professional service; **P2** = strong improvement, can wait.

## 2. Cross-Cutting Rules

Every gap must respect these rules.

1. **Old plans stay valid.** New plan fields are optional. Unknown or missing fields fall back to today's behaviour. Add schema checks in `validateVideoEditPlan`.
2. **AI never sends commands.** The AI planner may only produce values inside `VideoEditPlan`. All FFmpeg arguments are built by server code. This rule holds for every new field.
3. **Temporary files stay in the job folder.** The worker already uses one temp folder per job and deletes it in `finally`. New steps (proxy, sync, stabilize) must follow this.
4. **No silent data loss.** If a feature is not active (missing file, unsupported codec, worker offline), the render continues with today's behaviour and records a warning on the job. Only a user-chosen hard requirement may fail a job.
5. **Security stays the same.** Every media read and write uses the signed-URL / private-bucket model. Staff routes stay admin-only. No new public bucket.
6. **Record what happened.** Each new step writes a small JSON report on the job (for example `proxyReport`, `syncReport`, `matchReport`) so staff can see inputs, outputs and warnings.
7. **Docs move with code.** Each gap updates `docs/build-process.md` when it ships.

---

## 3. Gap 1 — Proxy Workflow and Background Transcode

**Priority P0 · Size L**

### What it is

A proxy is a smaller copy of a source clip (for example 960×540, low bitrate, same duration and frame rate). The editor plays the proxy for smooth scrubbing. The final render still reads the original file.

### Why it matters

Today the editor streams the full original video into the browser. A 4K 10-bit clip at 100–400 Mbps stalls on normal internet. Long wedding footage makes the timeline slow. The worker decodes full-resolution sources for every render, which is slow on a laptop-class CPU.

### What exists today

- `VideoEditJob` has `proxyStorageKey String?` (`prisma/schema.prisma`, line 767) and upload action `createVideoProxyUploadUrlAction`.
- `src/app/admin/video-editor/advanced-ai-panel.tsx` has a manual proxy upload field. Its help text says proxy uploads keep large originals out of the AI request.
- `validateMediaFile` accepts many containers and never transcodes on import.
- The worker uses temporary folders and cleans them after render.

That is all. Nothing generates a proxy, nothing plays a proxy, and the render never uses one.

### What is missing

1. Automatic proxy decision on upload or on first editor open: make a proxy when source width > 1920, bitrate > 40 Mbps, duration > 10 minutes, or codec is hard to decode (HEVC 10-bit, ProRes, DNxHR, MXF).
2. Automatic proxy generation job, run by the worker, with progress and retry.
3. Proxy record in the database (one row per source asset and target size).
4. Editor playback switches to the proxy stream; a status badge shows "Proxy" vs "Original".
5. Preview render path: a fast preview render uses proxies; a final render uses originals. The plan must record which quality used proxies.
6. Source relink when an original is replaced or moved.
7. Cleanup: delete proxies when the asset is deleted or after an idle period.
8. A clear quality note: proxy never changes the final output.

### Target design

**Table** `MediaProxy`:

- `id`, `mediaAssetId`, `storageProvider`, `storageKey`, `mimeType`, `sizeBytes`
- `width`, `height`, `frameRate`, `videoCodec`, `bitrateKbps`
- `sourceFingerprint` (key + size + mtime hash) so a changed source marks the proxy stale
- `status`: `QUEUED | RUNNING | READY | FAILED | STALE`
- `createdAt`, `updatedAt`
- `@@unique([mediaAssetId, profile])` where `profile` = `540p | 720p | 360p_vertical`

**Generation (worker):**

- Add a proxy task type to the same worker loop, or a second claim on a `MediaProxy` row.
- FFmpeg: `-vf scale=-2:540 -c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart`.
- Keep source frame rate. Do not change duration, rotation or audio sync.
- Vertical sources keep their aspect. Never crop.
- Timeout: `max(10 min, duration × 1.5)`. Cap proxy generation to jobs under 60 minutes of source.
- Rotate priority: user-opened assets jump the queue.

**Playback:**

- Source monitor and program monitor fetch `proxyUrl` when a READY proxy exists and the browser network is not local. Add a "Use original" toggle for inspection.
- Program preview render: add plan field `renderSource?: "proxy" | "original"`. The worker picks each source file for decoding; audio always comes from the proxy when the proxy has audio, else the original.

**Render policy:**

- `quality: "preview"` may use proxies; final `high` and `4k` always use originals.
- The cache key includes the render source choice only when proxies are used, so a preview proxy render never poisons a final render cache entry. (Current cache key already includes source keys; proxy keys differ, so this works if the key uses the resolved proxy key.)

**UI:**

- Media bin shows `Proxy ready` / `Building proxy…` / `No proxy`.
- A small warning when proxy playback is on: "Preview uses a proxy. Final render uses the original."
- Admin setting: proxy on/off, max concurrent proxy tasks.

### Limits and risks

- A proxy adds storage (about 3–8% of source size at 540p).
- A proxy is not a backup. Originals stay required for final render.
- Proxy generation uses CPU. Limit concurrent proxy tasks so renders do not starve (see Gap 12 priority).
- A stale proxy (source changed) must never be used silently.

### Acceptance checks

- Uploading a 4K source queues one proxy; status moves QUEUED → READY; the source monitor plays the proxy URL.
- A preview job uses the proxy and the plan records it; a final job uses the original.
- Changing the source file marks the proxy STALE and blocks proxy playback.
- Deleting an asset removes its proxy rows and stored objects.
- Unit tests: proxy decision function, fingerprint compare, render-source resolver.

---

## 4. Gap 2 — Multi-Camera Colour Match

**Priority P0 · Size L**

### What it is

A step that makes two or more cameras in the same scene look like they came from one camera. It matches white balance, exposure, contrast, black and white points, and colour cast, without forcing one creative look.

### Why it matters

Weddings and events often use two bodies, a drone and a phone. Each camera has its own white balance and colour science. Cutting between them looks broken. A camera profile fixes one camera; it does not compare cameras to each other.

### What exists today

- Grades are per segment and per track clip (`grade` in `VideoEditPlan`), applied independently.
- There is a reference image and "match to reference" feature in **Photo** AI tools, but the video editor has no match path.
- The editor has `stylePresets` and the planned camera profile, both single-camera.
- Scopes exist in the program monitor (waveform, parade, vectorscope), so a human can match by eye.

### What is missing

1. A "match cameras" action in the editor that picks one clip as the **reference** and other clips as **targets** (same scene or same event).
2. A measurement step: sample statistics from the reference and the targets, on aligned moments (same time window, or same scene marker).
3. A solver that computes a safe correction for each target: white balance offsets, exposure offset, contrast, black/white, saturation, and optional shadow/highlight tint.
4. Review UI: before/after scopes and a split view, per-target accept or reject, adjustable strength 0–100%.
5. Apply as a normal grade on the target segments (or as a reusable `matchProfile`), not as a hidden render step.
6. Warning when matching is unsafe: mixed light, different subject skin tones, very different content, clipped highlights, or moving lights.
7. Recompute when the timeline changes; never apply an old match to new shots silently.

### Target design

**Measurement** (worker-side FFmpeg, no AI needed):

- For each clip, extract 9–15 evenly spaced frames from the chosen window at 480p using `-vf fps=1/len,scale=480:-2`.
- Per frame compute: mean and median luma, luma percentiles (1, 5, 50, 95, 99), R/G/B channel means and medians, saturation mean, and a neutral-patch estimate (low-saturation pixels) for white balance.
- Use `signalstats` filter (`lavfi` / `metadata`) or read raw `rgb24` frames and compute in TypeScript with a small, tested function. Prefer raw frames: one dependency, easy to unit test.
- Store the stats on the job as `matchReport` with the window and frame count.

**Solver** (pure TypeScript, tested):

- Compute deltas between reference and target:
  - exposure: from median luma ratio, capped ±1.0 stop.
  - white balance: from neutral-patch R/B ratios, mapped to `temperature` and `tint` inside ±0.6.
  - contrast: from 5–95 percentile spread ratio, inside 0.85–1.2.
  - blacks and whites: from 1% and 99% percentiles, inside ±0.35.
  - saturation: from mean saturation ratio, inside 0.85–1.15.
- Confidence score from frame-to-frame variance and highlight clipping. Below a threshold, return "no change" and explain why.
- Output is a `VideoEditGrade` partial (existing schema fields), plus `strength` 0–1. Apply by scaling deltas by strength.

**Plan and data:**

- Optional per-segment field `match?: { referenceClipNumber: number; strength: number; source: "manual" | "solver"; reportId?: string }` — or simpler: write the solved values straight into `segment.grade` and store the report on the job. Recommended: write solved values into `grade`, and store `job.matchReport` for traceability. No new render filters needed.
- If camera profiles exist, solve on the *corrected* space: each clip's profile grade is treated as step 1, and match deltas are added on top. The spec in `docs/camera-profile-spec.md` defines merge order; match sits after profile base correction and before look.
- Optional: allow staff to save a matched pair as a reusable "event match" record, but do not build this in v1.

**UI:**

- "Match cameras" button opens a small panel: choose reference clip, check target clips, choose window (whole clip or current marker range), strength slider.
- Show the solved deltas as numbers next to sliders, so staff can adjust.
- Show scopes for reference and target side by side (existing scope code can be reused per clip preview).
- Show warnings in plain words: "This clip has clipped highlights, so white balance is less accurate."

**AI:**

- The planner must not run matching itself. Matching is a staff action with numbers they can see. If the AI proposes a grade, it stays inside the existing schema limits.

### Limits and risks

- Matching cannot fix different lighting direction, skin-tone differences under mixed light, or heavy noise.
- Matching needs similar content. Two different scenes cannot be matched reliably. Only compare clips from the same scene or time window, or mark the window by hand.
- Matching runs on frames, not on the whole clip. Fast-changing light (candles, stage shows) needs a short window or manual grade.

### Acceptance checks

- Feeding one warm clip and one cool clip of the same scene returns deltas that move the cool clip's temperature up and equalize median luma.
- A clip with heavy clipping gets a low confidence warning and no large change.
- Solver never returns values outside the existing `VideoEditGradeSchema` ranges.
- Match report is stored on the job and shown in the UI.
- Unit tests cover the solver with synthetic stats, clipping cases, and strength scaling.

## 5. Gap 3 — Colour Management, LUT Library and Render Scopes

**Priority P1 · Size M**

### What it is

Three linked pieces that make colour work trustworthy:

1. **Colour management** — known input colour space, working space and output space, converted in the right order.
2. **LUT library** — versioned LUT files with a manifest (camera, log mode, gamut, licence, checksum).
3. **Render scopes** — waveform, parade and vectorscope measured on the **rendered file**, not only in the browser.

### Why it matters

Today the editor grades pixels without knowing their colour space. A LUT path is absent. Scopes in the program monitor are computed from a browser `<canvas>` preview, which may have been colour-managed by the browser already. Staff cannot prove that a delivered file matches what they approved.

### What exists today

- Browser scopes: waveform, RGB parade and vectorscope in the program monitor, computed from the playing frame.
- `plan.style` (`natural`, `warm`, `cinematic`) and `grade` filters in `buildSegmentLookFilters`.
- Effect looks such as `teal-orange`, `portra`, `fuji`, `kodachrome`, `filmic` — all parameter filters, no LUT files.
- Quality report on the job (duration, dimensions, frame rate, audio, loudness, peak, file integrity, black/freeze checks). No colour checks.
- Probe stores dimensions, frame rate and audio. It does not store colour transfer, primaries or matrix.
- The LUT and HDR parts are also listed in `docs/camera-profile-spec.md` (G4, G10). This gap owns the shared library and the scopes.

### What is missing

1. Probe fields: `colorTransfer` (bt709, smpte2084, arib-std-b67, …), `colorPrimaries`, `colorSpace` (matrix), `colorRange`.
2. A documented conversion policy: input transfer/gamut → working space → grade → output space.
3. LUT asset storage and manifest with version, licence and checksum.
4. `grade.lut` render path with intensity blend (listed in the camera profile spec).
5. Rendered-file scope report: sample frames from the encoded output and compute the same scope data as the browser.
6. A colour check in the quality report: out-of-gamut warning, crushed blacks, clipped highlights, and a compare of approved vs rendered average histogram.
7. Clear labels in UI: source space, output space, "HDR source, SDR output — tone mapped".

### Target design

**Manifest** `assets/luts/manifest.json`:

```json
{
  "version": 1,
  "luts": [
    { "id": "sony-slog3-to-rec709", "name": "S-Log3 → Rec.709", "file": "sony_slog3_to_rec709_v1.cube",
      "size": 33, "fromLog": "slog3", "toGamut": "rec709", "sha256": "…", "license": "CC0", "source": "…" }
  ]
}
```

- LUT files are not uploaded by clients and not chosen by the AI. Only ids in the manifest are valid.
- Store the file path in the built-in seed, not in the database. Staff-uploaded custom LUTs (admin only) go in `MediaAsset` with a type marker and the same metadata fields.
- Verify `sha256` on load. A missing or changed file is a warning, not a crash.

**Conversion policy (v1, simple and honest):**

- Working space is Rec.709 SDR for 8-bit sources.
- 10-bit log sources are converted to Rec.709 SDR by their camera LUT (or curve fallback) at the start of the chain.
- HDR (PQ/HLG) sources: keep HDR only when the profile output asks for HDR; otherwise tone map with `zscale` + `tonemap=hable` before grading.
- Output tags: write `-colorspace`, `-color_primaries`, `-color_trc`, `-color_range` from the output layer.
- Do not claim full ICC colour management. State it is a transfer/gamut pipeline.

**Render pipeline:**

- Per-clip order is the one in `docs/camera-profile-spec.md` section 4.9.
- LUT with intensity < 1: `split[a][b];[b]lut3d=file=…[b2];[a][b2]blend=all_mode=normal:all_opacity=0.6`.

**Rendered scopes:**

- After encode, the worker extracts 12–20 frames with `-ss` at even points, scales to 480p, converts to `rgb24`, and computes the same per-frame scope arrays the browser uses. Share the pure function between browser and worker (move it to `src/lib/video-scopes.ts` if it is not extracted yet).
- Store `job.qualityReport.scopes = { sampledFrames, perFrame: [...], summary: { clippedHighlightsPct, crushedBlacksPct, meanLuma, meanSat } }`. Keep it small: summary plus a few frame arrays, not full frames.
- The review panel draws a "Rendered file" tab next to the live monitor scopes.

### Limits and risks

- Tone mapping is an approximation. Do not promise reference-grade HDR.
- Browser scopes depend on browser colour handling. The rendered-file scopes are the trusted source; label the live scopes "preview estimate".
- LUT licensing must be checked before shipping any file.
- Scope math on every render adds a small cost (frame extraction, not a second encode).

### Acceptance checks

- Probe returns transfer/primaries for SDR, HLG and PQ test files.
- A profile with a LUT renders with `lut3d`; intensity 0.5 blends with `blend`; missing LUT warns and falls back to base grade only.
- Rendered-file scopes match the browser scopes within a small tolerance on the same SDR frame.
- Quality report shows clipping warning when more than a set percent of sampled pixels are at 255 or 0.
- Manifest checksum failure is reported and blocks that LUT only.

---

## 6. Gap 4 — Speed Ramps and Time Remapping

**Priority P1 · Size M**

### What it is

Time remapping lets speed change inside one clip. A speed ramp goes from normal to slow motion at a chosen moment. A freeze frame holds one frame for a chosen time. Optional smooth slow motion uses frame interpolation.

### Why it matters

Wedding films, sports and social edits use speed ramps in almost every clip. Today speed is one fixed number per segment. Staff must cut a clip into several pieces and set a different speed on each, which breaks audio sync and makes transitions hard. Freeze frames for titles are not possible without a hack.

### What exists today

- Per-segment `speed` from 0.25 to 2 (`VideoEditPlanSchema`), constant for the whole segment.
- `minterpolate-smooth` exists only as a fixed **effect** (`minterpolate=fps=60`), which forces 60 fps and applies to the whole clip.
- Motion keyframes exist for scale, pan, rotation and opacity (`keyframes`, 2–12 points, linear or ease-in-out).
- Audio track clips have speed too (0.25–2).

### What is missing

1. A speed curve per segment: list of points `{ timeSeconds, speed }` over the segment's source time, plus easing.
2. Render support: FFmpeg `setpts` with a piecewise expression, and an audio path that keeps sync.
3. Freeze frame segment type: `{ clipNumber, atSeconds, freezeSeconds }` or a segment with speed 0 and a single frame.
4. Smooth slow motion option per segment: frame interpolation for speed below 0.75, with a warning that it doubles render time and can add artifacts.
5. Validation: 2–12 points, strictly ascending, speed 0.1–4, total output duration computed and capped by the 60-minute limit.
6. UI: ramp editor in the clip panel (draggable points on a speed line), presets ("slow at cut", "ease to 50%", "whip 2x→0.5x"), freeze button at playhead.
7. Exports and interchange: speed ramps written to FCPXML and OTIO where supported; a clear note when a target format cannot carry ramps (EDL cannot; split to cuts).
8. Program monitor: correct duration and seeking for remapped clips (the browser player must use the same speed function).

### Target design

**Schema** (per segment and per track clip, optional):

```ts
speedCurve?: {
  points: Array<{ timeSeconds: number; speed: number }> // 2–12, ascending, source time inside the clip
  easing: "linear" | "ease-in-out"
  interpolation: "nearest" | "blend" | "motion" // motion = minterpolate for slow parts
}
freezeFrame?: { atSourceSeconds: number; durationSeconds: number } // optional, exclusive with speedCurve
```

- Keep `speed` as the default when `speedCurve` is absent.
- Output duration of a remapped clip = integral of `1/speed` over source time. Put that function in one shared helper, `getSegmentOutputDuration(segment)`, used by validation, worker timing, transitions and UI. Today duration assumes `(end - start) / speed`; replace with the helper.

**Render:**

- Build the time map as a piecewise expression. For linear segments between points, map source time `s` to output time `t`: `t = t0 + (s - s0) / speedAvg` on each part, where `speedAvg` is the average of the two speeds (for a linear speed ramp, time is the integral of 1/speed, which is `ln` for a true linear speed change — either use a closed form `ln()`, or approximate with 4–8 linear steps, which is simpler and matches the UI curve). Recommended: sample the ramp into up to 16 linear pieces and emit `if(lt(t, …), …, …)` in `setpts`, reusing the keyframe expression style already in `buildSegmentMotionFilters`.
- Audio: when audio must stay in sync, use `atempo` chain (0.5–2.0 per stage, chain up to 4) for constant speed, and for ramps split audio at the same points and apply per-piece `atempo` with tiny crossfades (`acrossfade` 5 ms) to avoid clicks. If the speed goes above 4x, chain two `atempo` stages.
- Speed 0 is not allowed in `setpts`; a freeze is its own path: `trim=start_frame=N:end_frame=N+1,loop=loop=<frames>-1:size=1:start=0,setpts=N/FRAME_RATE/TB` (or `tpad=stop_mode=clone:stop_duration=…` on a one-frame trim). Prefer `tpad` clone: it keeps the frame rate clean.
- `interpolation: "motion"` on the slow parts: after the time remap, apply `minterpolate=fps=<project fps>:mi_mode=mci` only on the slowed span (or the whole clip when the whole clip is slowed). Warn about cost and artifacts. Audio stays natural speed unless the user chooses slow audio.
- Default `interpolation: "nearest"` (repeat or drop frames) is fast and honest. `blend` is `tblend`-style averaging, smooth but soft.

**Transitions and timing:**

- `snapTransitionToFrame`, segment end times, and `getVideoEditExportDuration` must use the computed duration, not the simple division. Check every place that computes duration (validation, worker progress, range export, deliverables).

**UI:**

- Clip panel: Speed section with a small line chart (source time on x, speed on y). Click adds a point, drag moves it, double-click deletes. Same interaction as the existing curve editor.
- Preset buttons fill a curve, not a hidden formula.
- Freeze frame button inserts a segment at the playhead with a tiny freeze badge on the timeline.

### Limits and risks

- Motion interpolation creates new frames; it can warp hands, hair and text. Off by default.
- Very slow speed with audio produces stretched, robotic sound. Offer "keep audio natural" for speeds under 0.5.
- Ramps make duration math non-linear. Every duration-dependent feature must use the shared helper or timings drift.
- EDL export cannot express ramps; write cuts or warn.

### Acceptance checks

- A 10 s clip with a ramp from 1x to 0.5x has the expected output duration by the helper, the rendered file, and the progress bar.
- Audio remains in sync within 1 frame over a ramped clip (compare speech onset before and after).
- Freeze frame renders exactly N frames held, then continues at normal speed.
- Old plans with constant `speed` render byte-identical to today.
- Unit tests for the duration helper, point validation, expression builder, and atempo chain.

---

## 7. Gap 5 — Stabilization and Lens Correction

**Priority P1 · Size M**

### What it is

Stabilization removes camera shake from handheld footage. Lens correction fixes barrel or pincushion distortion and chromatic aberration caused by a lens.

### Why it matters

Handheld wedding and event clips are common. Today a shaky clip must be redone in another tool before it reaches the editor. A phone wide lens has visible distortion and curved lines on architecture. Fixing it at clip level keeps the workflow in one place.

### What exists today

- Effects `fisheye`, `barrel`, `pincushion`, `lens-distortion`, `wave`, `ripple` use `lenscorrection` and `geq` as creative looks (increase distortion).
- `rotate` and `zoompan` motion exist.
- No two-pass analysis, no `vidstab`, no lens profile data, no per-camera lens correction.

### What is missing

1. A real stabilization option per segment: `stabilize?: { mode: "none" | "standard" | "strong"; cropMode: "crop" | "pad" | "none" }`.
2. A two-pass render plan: pass 1 writes a transforms file, pass 2 applies it. The render cache must include the transforms file hash.
3. Lens correction per camera profile or per clip: `lensCorrection?: { k1: number; k2: number; k3?: number; aspect?: number; chromatic?: number }` with a sign convention that reduces distortion.
4. UI controls for stabilization strength and lens correction sliders with a neutral zero point and a live crop preview.
5. Warnings: stabilization needs spare pixels (crop of 5–15%), does not fix rolling shutter, and can add a floating feel to intentionally handheld shots.
6. Fallback: if the transform file is missing or pass 1 fails, continue unstabilized and record a warning.

### Target design

**Render, two-pass (FFmpeg `vidstab`):**

- Pass 1: decode the trimmed segment only, downsample to 720p for speed, `vidstabdetect=shakiness=<3|6|10>:accuracy=15:result=<file>.trf`. Run on the graded or ungraded frames? Recommended: on ungraded frames, before grading, because grading does not move pixels.
- Pass 2: `vidstabtransform=input=<file>.trf:zoom=<optzoom coefficient>:optzoom=2:smoothing=10:interpol=bicubic:crop=black`, then scale/crop to output size.
- Order in the chain: lens correction → stabilize → log conversion → grade → effect → motion. Lens correction before stabilize, because distortion changes apparent motion.
- `mode` maps to `shakiness` and `smoothing`: standard (shakiness 5, smoothing 10), strong (shakiness 8, smoothing 20).
- `cropMode: "crop"` (default) scales up slightly to hide black borders; `"pad"` fills borders with black; `"none"` leaves them visible (preview only, warn).
- `vidstab` is per segment. The worker must process stabilized segments as separate pre-rendered temp files before the main filter graph, because `vidstabtransform` reads a file path and the transforms depend on the trimmed input. This is the main architectural cost of this gap.
- Cache: hash the transform file into the render cache key, or simply never cache segments that use stabilization in v1.

**Lens correction:**

- Use `lenscorrection=k1=<neg for barrel fix>:k2=<…>:i=bilinear`. Agree on one sign convention and test it: a positive `k1` in FFmpeg bends lines outward (barrel), so correction uses negative values for barrel fix. Document it in code.
- Chromatic aberration fix: `rgbashift` is a creative shift, not a lens model. For v1 skip automatic CA correction and say so; optional manual radial CA is a later add.
- Store lens correction on the camera profile (`lensCorrection`) and allow a per-clip override.
- Anamorphic squeeze (`aspect`) can be applied with `scale`/`setsar`; include `setsar` in the correction only if the user sets it.

**UI:**

- Clip panel: Stabilization select (Off / Standard / Strong), crop select, and a "Analyze and preview" button that runs pass 1 on the segment and shows the crop box overlay.
- Lens correction sliders under the same panel; profile value shown when a camera profile is attached.

### Limits and risks

- Stabilization crops the frame. The picture gets smaller or softer (scale-up). State the crop percent.
- It does not fix rolling shutter, motion blur or focus misses.
- Two-pass doubles decode time for that segment. Keep it opt-in per clip, not global by default.
- `vidstab` needs a writable temp path; pass only server-built paths, never user text.
- Very short clips (under 1 s) give poor motion estimates; skip and warn.

### Acceptance checks

- A shaky test clip with `stabilize: "standard"` produces a transforms file and a visibly steadier output; no black border with `crop`.
- A barrel-distorted grid clip becomes straighter with a negative `k1`.
- Failed pass 1 falls back to the unstabilized clip with a warning.
- Render cache key changes (or cache is skipped) when stabilization is on.
- Unit tests: chain order string, sign convention, mode mapping, crop warning threshold.

## 8. Gap 6 — Dialogue Cleanup Depth

**Priority P0 · Size M**

### What it is

Tools that make recorded speech clear: remove steady noise, remove a recorded noise sample, reduce room echo, isolate the speaker's voice, remove harsh "s" sounds, and set loudness for each target platform.

### Why it matters

Wedding and event audio comes from camera mics, lav mics and room mics. Wind, air conditioning, chatter and echo are the top client complaints. Today's chain is generic. It lowers noise but also dulls the voice, and it has one loudness target only.

### What exists today

- `plan.audioChain`: `highpassHz`, `lowpassHz`, up to 5 peaking EQ bands, `denoise` (`afftdn`), `compressor`, `limiter`.
- Per-track inserts: EQ, highpass, lowpass, compressor, gate, de-esser, limiter (up to four per track) in `VideoEditPlan` (audio mixer wave 3).
- `normalizeLoudness` uses `loudnorm=I=-16:TP=-1.5:LRA=11`. `buildAudioCleanupPlan` in `src/lib/video-editor-automation.ts` returns `afftdn`, `highpass=80`, `lowpass=12000`, `acompressor` and the same loudnorm.
- `duckMusic` via `sidechaincompress`.
- Speaker detection and `voiceCleanupSuggestions` on the job (analysis only, advisory) and a transcript via Whisper/ElevenLabs.
- Client-side BS.1770-4 loudness meter in the program monitor.
- `de-esser` insert already exists in the mixer insert list, but only as a manual per-track insert.

### What is missing

1. A **voice isolation** step that drops non-speech sound more than plain `afftdn` can, without needing a cloud service, plus an optional cloud path for hard cases.
2. **Noise-print capture**: let staff select 1–3 seconds of room tone; analyze it; build a noise profile; apply targeted reduction.
3. **De-reverb** for echoey halls and churches.
4. **Auto speech chain preset** per camera mic / lav / room mic: high-pass, gate, de-esser, EQ shape, compressor and limiter set together, still editable.
5. **Loudness presets per platform**: web/social (−14 LUFS, −1 dBTP), broadcast (−23 LUFS, −1 dBTP), cinema-style (−27 LUFS), plus custom. Apply from `normalizeLoudness` as a structured field instead of a boolean.
6. **True peak and loudness proof on the rendered file** stored in the quality report (file-side measurement, not browser-only). The worker already reports integrated loudness and true peak per build-process.md; add a clear pass/fail against the chosen target and store per-channel/per-stream loudness for multi-track.
7. Clear UI for the chain order and bypass per stage, with a before/after level meter.

### Target design

**Schema additions (optional, old plans valid):**

```ts
audioChain?: {
  …existing…
  voiceIsolation?: { mode: "off" | "arnndn" | "cloud"; strength: number /*0..1*/; model?: "bd" | "mp" | "slr" }
  deReverb?: { strength: number } // 0..1
  deEsser?: { frequencyHz: number; thresholdDb: number }
  noisePrint?: { assetKey: string; reductionDb: number } // server-side stored sample
  loudnessTarget?: { lufs: number; truePeakDb: number; lra: number }
}
```

**Render chain order (single documented order):**

`highpass → noise print / afftdn → voice isolation → de-reverb → EQ → de-esser → compressor → limiter → loudness target`

- **`arnndn`** is an FFmpeg neural noise-suppression filter that takes an `.rnnn` model file. It works offline, in real time and is small. Ship 2–3 trained models (voice-general, music-bed, low-bitrate) in `assets/audio/` with a manifest like LUTs. Model paths are server-resolved. Check the bundled FFmpeg build includes `arnndn`; if not, this step falls back to `afftdn`.
- **Noise print**: FFmpeg `afftdn` accepts `nf` (noise floor dB) but not a custom spectrum file in all builds. The practical approach: analyze the selected room-tone range with FFmpeg `astats`/`ebur128` or a small FFT in TS to estimate the noise floor per band, then set `afftdn=nr=<dB>:nf=<floor>:nt=w` (white-noise tracking) or use `anlmdn` for non-stationary noise. Document the chosen filter per FFmpeg capability check. The room-tone asset is a short uploaded wav stored like soundtracks (`noisePrint` row or job field), not sent to AI.
- **De-reverb**: FFmpeg has no one-flag de-reverb. Options: (a) `afwtdn`/`arnndn` with a reverb-trained model, (b) `neighbor`-style tricks are weak, (c) optional cloud audio cleanup provider with explicit user consent and clear cost. Recommended v1: an `arnndn` de-reverb model labelled "moderate"; mark heavy reverb as "may not fully fix".
- **Cloud path**: only when staff choose it and the setting is on. Send the job audio to the chosen provider, delete files after. Record in audit log. Never automatic.
- **Loudness target**: replace `normalizeLoudness: true` usage with `loudnessTarget`; keep `normalizeLoudness` as an alias meaning −16 LUFS. Build `loudnorm=I=<lufs>:TP=<tp>:LRA=<lra>:print_format=json` and parse the report. For very exact delivery, two-pass loudnorm gives tighter results; offer two-pass only when the render quality is `high`/`4k`, because it costs another decode.
- **Quality report**: store `{ targetLufs, measuredLufs, truePeakDb, pass }`. Compare measured against the target with ±1 LU tolerance and true peak at or under target.

**UI:**

- Audio panel gets a "Speech cleanup" box: mode select (Off / Auto chain / Isolate voice / Noise print), strength sliders, and a "Learn noise" button that records or uses the selected timeline range.
- Loudness preset select: Social, Web, Broadcast, Cinema, Custom, with the numbers shown.
- After render, show a small pass/fail card: "−14.2 LUFS, true peak −1.1 dBTP — passes −14 LUFS / −1 dBTP."

### Limits and risks

- Voice isolation is not magic. Heavy music under speech or two people talking at once will still be imperfect. Say so in the UI.
- Neural models add licence and size concerns; check model licences before shipping.
- Cloud cleanup sends client audio to a third party. It must be opt-in per job, recorded in the audit log, and clear in the privacy notice.
- Two-pass loudness changes the output file, so it must run inside the same render step, not as a later patch.
- Never promise "studio clean" from a noisy camera mic.

### Acceptance checks

- A test clip with steady hiss is quieter with noise print enabled, and the voice level is not visibly reduced.
- `arnndn` path only runs when the model file exists and the FFmpeg build lists the filter; otherwise fallback warning is recorded.
- Loudness target −14 LUFS / −1 dBTP produces measured values within tolerance on a test render; −23 LUFS works too.
- Old plans with `normalizeLoudness: true` still render at −16 LUFS.
- Audio chain order is one function with a snapshot test.

---

## 9. Gap 7 — Audio Sync for Multicam

**Priority P1 · Size M**

### What it is

Automatic alignment of several camera and audio recordings of the same moment, using the sound waveform, so cuts between angles land on the same real time.

### Why it matters

Multicam cuts already exist (`resolveMulticamCuts` in `src/lib/video-edit-multitrack.ts`), but the angles must be lined up by hand. A wedding ceremony with three cameras and a separate audio recorder is almost impossible to align accurately by eye. Getting sync wrong by 0.2 s makes the edit look broken.

### What exists today

- Multicam model: angle pool plus cut list resolves to ordinary synced clips (`resolveMulticamCuts`).
- `shiftVideoEditPlanFrom` for ripple edits.
- Whisper and ElevenLabs transcripts with word timestamps exist for each clip.
- No cross-correlation, no offset finder, no waveform overlay.

### What is missing

1. An audio sync action: choose a reference clip and target clips; analyze mono audio; find the offset for each target; apply offsets as source in-points and timeline starts.
2. A sync report on the job: per target — offset seconds, confidence score, method (waveform or transcript words), drift (if any).
3. Manual nudge UI: ±1 frame, ±10 frames, and a visual waveform overlay of two clips.
4. Drift handling: if sample rates differ or clocks drift, show residual drift and offer a stretch factor or split into chunks.
5. Transcript-based fallback when audio is weak: align by matching word timestamps.
6. Warnings: no usable audio, low confidence, music-only clips, offsets beyond clip limits.

### Target design

**Algorithm:**

- Extract mono 16 kHz PCM from 60–180 s around the chosen region for each clip: `-vn -ac 1 -ar 16000 -f s16le`. Read as Int16Array in the worker.
- Compute onset envelope or log-magnitude energy per 10 ms window (simple, robust), then cross-correlate the reference envelope with each target envelope over a ±30 s (configurable) lag window. Pick the peak; compute a confidence as peak-to-mean ratio.
- Optional refinement at 1 ms resolution around the peak using a finer energy window.
- If confidence is low and a transcript exists, try word-time matching: find matching word sequences and use their median time difference.
- If target audio is silent or missing, use the video's own audio track; if that has nothing, report "cannot sync".
- Output: offset per target in seconds plus confidence 0–1. Caps: offset within the source length; if a target is shorter than the offset, align its end instead and warn.

**Plan application:**

- Apply offset by changing the target clip's `startSeconds`/`endSeconds` (source in/out) and the timeline start of the matching multicam cut pieces. Reuse `resolveMulticamCuts` and the existing trims, not new render filters.
- Store the chosen sync in `job.matchReport.sync` or `job.syncReport`.
- Do not auto-apply in AI mode. Sync is a staff action. If the AI plan contains multicam, show an unsynced badge.

**UI:**

- Multicam panel: "Sync angles" button, reference select, list with offset and confidence per angle, "Apply to timeline" button.
- Waveform overlay view for a pair of clips: two waveforms on one time axis, draggable offset with live redraw.
- For every angle, show "Synced ±x ms (high/medium/low confidence)".

### Limits and risks

- Waveform sync fails when the recordings are of different events or one is heavily edited.
- Strong background music can hide speech; confidence accounts for it.
- Clocks drift (phone vs camera) over long takes: offset only covers the start; drift warning must be shown.
- Sync shifts source ranges and must be validated against source durations (existing validator handles this).

### Acceptance checks

- Two clips of the same clap test: computed offset matches the known offset within 20 ms.
- A clip with no audio: reports cannot sync, leaves plan unchanged.
- Applying sync does not push any segment beyond its source duration (validator rejects bad cases before save).
- Unit tests: cross-correlation on synthetic envelopes, transcript fallback, confidence thresholds.

---

## 10. Gap 8 — Brand Kits and Shared Templates

**Priority P1 · Size L**

### What it is

A brand kit is a saved set of brand elements: fonts, colours, logo, lower-third styles and intro/outro defaults. Shared templates are reusable project setups that any authorized staff member can use, not only the person who made them.

### Why it matters

The editor has four generic treatment presets and per-user saved settings. A studio serves many clients. Each client has its own logo, font and colours. Today staff rebuild titles by hand for every job, and a preset saved by one editor is not visible to another. This slows delivery and causes off-brand output.

### What exists today

- `VideoEditorPreset` table (`prisma/schema.prisma`, line 799): per-creator, stores `settings` (style preset, aspect, quality, framing, style, audio, codec, volume, loudness, transition, caption style, duck music, audio chain — see `VideoEditorPresetSettingsSchema` in `src/app/admin/video-editor/actions.ts` line 118).
- `VideoEditorTemplate` (line 811): per-creator; stores AI workflow settings (transformation, references, motion references) — created from `advanced-ai-panel.tsx`.
- `applyVideoStylePreset` (`src/lib/video-style-presets.ts`): 4 fixed treatments.
- Title overlay style fields: `fontFamily` (sans/serif/mono only), `fontSizeRatio`, `fontWeight`, `color`, `uppercase`, `align`, `offsetX/Y`, outline, background plate, `shadow`; shapes rect/ellipse/polygon.
- No logo image overlay, no font upload, no global sharing, no client link.

### What is missing

1. A `BrandKit` table owned by the studio (admin-managed), optionally linked to a client or a Gallery.
2. Logo/image overlay support with position, size, opacity, margin, safe-area lock; corner bug and end-card variants.
3. Font upload (WOFF2/TTF) with licence acceptance, stored privately, loaded into the worker's SVG title rendering. At least 3–5 brand fonts per kit.
4. Colour tokens: primary, secondary, accent, background, text; usable in titles, shapes and captions.
5. Lower-third templates saved in the kit (name + role layout), plus intro/outro card templates.
6. Shared visibility: presets and templates gain `scope: "private" | "studio"`, `clientId?`, `brandKitId?`. Studio scope is visible to all admins/staff with video-editor access.
7. Locking: a job can use a brand kit in "locked" mode (staff cannot change brand colours or logo).
8. Applying a kit to a plan in one action: colour tokens go to plan/first title defaults; logo goes to a new overlay layer; chosen lower-third template fills a default or is inserted at playhead; caption style picks the kit font and tokens.
9. Versioning: editing a kit creates a new version; existing jobs keep the version they started with.

### Target design

**Tables:**

- `BrandKit`: `id`, `name`, `clientId?`, `isActive`, `version`, `tokens Json` (colours, default fonts, caption style), `lockedFields String[]`, `createdById`, timestamps.
- `BrandKitAsset`: `id`, `brandKitId`, `kind` (`LOGO` | `FONT` | `LOWER_THIRD` | `CARD`), `name`, `storageProvider`, `storageKey`, `mimeType`, `sizeBytes`, `meta Json` (licence, weight, position defaults).
- `VideoEditorPreset` and `VideoEditorTemplate`: add `scope`, `clientId?`, `brandKitId?`, `version` (default 1). Existing rows become `private`.

**Plan additions:**

- Plan: `brandKitId?`, `brandKitVersion?` (snapshot reference).
- New `plan.images` or extend `shapes`/overlay layer with an image overlay type: `{ assetKey, x, y, widthRatio, opacity, startSeconds, endSeconds }`. Renderer draws it through the existing SVG-to-PNG overlay pipeline, or a direct `overlay` filter with a scaled PNG. SVG title cards already go through SVG → PNG → overlay, so an image overlay reuses that path.
- Title style: allow `fontFamily` to be a kit font id (e.g. `kit:display-1`) in addition to sans/serif/mono. Resolver maps id to the private font file in the worker.

**Font safety:**

- Accept only `.ttf`, `.otf`, `.woff2` under a size cap (e.g. 5 MB). Reject others.
- Worker loads the font by file path into its SVG renderer (the same method used today for built-in fonts, if the current renderer uses system fonts, copy the font into the job temp folder and reference via `@font-face` in SVG — check the current title SVG builder before coding).
- Upload requires a licence confirmation checkbox; store who confirmed and when.

**UI:**

- New admin card "Brand kits" (under the video editor settings or a small tab): list, create, duplicate, edit tokens, upload logo/font, build a lower-third template.
- Editor: brand kit select next to style preset; "Apply brand kit" inserts logo + sets title/caption defaults; a lock badge shows when kit fields are locked.
- Preset/template list shows shared items from all users.

### Limits and risks

- Font file loading in SVG-to-PNG rendering must be tested for the chosen rasterizer (resvg/sharp/canvas). If the current renderer cannot load custom fonts, this gap grows; test early.
- Client-uploaded logos must be rescanned for type and size, and must not be publicly listed.
- A locked kit blocks staff changes; an admin override must be possible and logged.
- Kit versioning matters: an old approved job must never silently pick up a new logo.

### Acceptance checks

- Create a brand kit with one logo, one colour token and one font; apply it to a plan; render; the output shows the logo and the custom font.
- Preset saved with `studio` scope is visible to another staff user; `private` stays hidden.
- Changing the kit after a job starts does not change that job's render (snapshot version).
- Upload of a disallowed file type is rejected with a clear message.
- Unit tests: token application, preset scope query, version snapshot, font id resolver.

## 11. Gap 9 — Client Review Links and Comments

**Priority P0 · Size L**

### What it is

A secure, expiring link where a client or team member can watch a private render and leave comments tied to a timecode. Comments are a thread, not chat. Approval is a recorded action with the exact version that was approved.

### Why it matters

Today the editor is staff-only. Videos stay private, and approval is an internal staff action (`DRAFT` asset into the gallery) after a human has looked at the render. There is no way for a client to say "change the cut at 0:42" in the tool, and no proof of which version the client approved. Revision rounds happen over WhatsApp, which loses timecodes and gets messy on long films.

### What exists today

- Private renders (`VideoEditJob.outputKey`); approval action copies the render into the gallery as a `DRAFT` asset (per build-process.md).
- Revision support: `revisionOfJobId`, `revisionContext`, side-by-side compare with the parent render, AI revision from editorial notes.
- `planCheckpoints` (named checkpoints, undo/redo in the editor).
- Protected gallery system with signed URLs, dynamic preview watermarks for photos, access logs, device/IP checks, expiring gallery sessions (Phases 1–2).
- No review links, no comments table, no approval record tied to a render version.

### What is missing

1. A `VideoReviewLink` table: token, job, permissions, expiry, passcode (optional), view count, revocation.
2. A public-ish (token-protected, no login) review page outside `/admin`, reading a low-bitrate review copy or a watermarked stream.
3. Time-stamped comments: `VideoReviewComment` with `timeSeconds`, `body`, author name/role (client or staff), `resolvedAt`, `resolvedBy`, optional `parentId` for replies.
4. Comment markers on the timeline for staff, jump to timecode, resolve/unresolve.
5. Snapshots: a link always points to one render version. A new render makes a new link version; old links stay on their version or are moved explicitly.
6. Approval record: who, when, which job/output hash, optionally an IP and a typed name/signature. Store as an asset approval record with hash.
7. Notification: email or in-app notice to staff when a client comments; optional digest to the client.
8. AI assist: turn unresolved comments into an editorial notes prompt for the AI revision flow (staff must click first; comments are data, not instructions to the AI).
9. Security and privacy controls: expiry (default 14 days), max views, revoke, download off by default (only on when staff allow), watermark overlay with client name and link id, no indexing meta tags, rate limit on the token route, audit log on view/comment/approve.

### Target design

**Tables:**

```prisma
model VideoReviewLink {
  id            String    @id @default(cuid())
  jobId         String
  tokenHash     String    @unique   // store hash, show token once
  label         String?              // "Client", "Director"
  allowDownload Boolean   @default(false)
  allowComments Boolean   @default(true)
  passcodeHash  String?
  expiresAt     DateTime
  maxViews      Int?
  viewCount     Int       @default(0)
  revokedAt     DateTime?
  createdById   String
  createdAt     DateTime  @default(now())
  comments      VideoReviewComment[]
  approvals     VideoReviewApproval[]
  @@index([jobId])
}

model VideoReviewComment {
  id        String   @id @default(cuid())
  linkId    String
  timeSeconds Float?
  body      String   @db.Text
  authorName String
  isStaff   Boolean  @default(false)
  parentId  String?
  resolvedAt DateTime?
  resolvedById String?
  createdAt DateTime @default(now())
}

model VideoReviewApproval {
  id        String   @id @default(cuid())
  linkId    String
  jobId     String
  outputSha256 String
  approvedByName String
  approvedAt DateTime @default(now())
  note      String?
}
```

**Review media:**

- Generate a review copy on link creation (or reuse the preview render): max 1080p H.264 CRF 24 with a small watermark when enabled. It is a separate object with its own key, `review/{jobId}/{linkId}.mp4`. Never expose the original key.
- Optional HLS segments for smooth seeking on long films (2–5 s segments). Start with progressive MP4 for v1; add HLS if long reviews are common.
- A link to a job that is still rendering shows "Processing".

**Routes:**

- `/review/[token]` — page with player, comment sidebar, approve button (only if allowed). Server component validates token hash, expiry, passcode cookie, view count.
- Token route serves the file through a short-lived signed URL (pattern already used for media). No public bucket.
- Add `noindex` robots meta and `Referrer-Policy: no-referrer`.

**Flow:**

- Staff click "Share for review" → choose expiry and options → copy link → send by email/WhatsApp.
- Client opens, plays, clicks "Add comment at 0:42", types. Comment appears for staff in the editor review panel and on the timeline.
- Staff click "New revision from comments" → builds an editorial notes block from unresolved comments and starts an AI revision (still reviewed by staff before a new link version).
- Client clicks "Approve this version" → record approval with output SHA-256. The job shows an "Approved by client" badge.

### Limits and risks

- This is a review page, not a paid-gallery replacement. Client access to final files still goes through the protected gallery after payment.
- A shared token can be forwarded. Use expiry, optional passcode, view limits and watermarking. Do not promise that a link cannot be copied.
- Email delivery depends on configured mail; a link can always be sent by hand.
- Client comments are untrusted text. Escape on display and never feed them to the AI without staff action.

### Acceptance checks

- Create a link; open it in a logged-out browser; play works; token expired returns a clear "Link expired" page.
- Revoke makes the link fail immediately.
- Comment appears on the staff timeline at the right time; resolve hides the marker.
- Approve stores the SHA-256 of the reviewed output; a later render makes a different version and the old approval stays on the old version.
- No original storage key appears in the review page HTML or network responses.

---

## 12. Gap 10 — Platform Export Presets and Delivery Packages

**Priority P1 · Size M**

### What it is

One-click export targets for common destinations (YouTube 4K, YouTube 1080p, Instagram Reels, TikTok, Facebook, X, LinkedIn, broadcast file, archive master), each with fixed size, codec, bit rate, audio, captions mode and maximum length. A delivery package bundles the final file with captions, thumbnail, a manifest and a checksum.

### Why it matters

Staff must remember every platform's specs by hand today: the right bitrate, H.264 vs HEVC, captions burned in or sidecar, loudness target. Wrong settings cause blurry uploads, rejected files or wrong loudness. Clients expect a ready package.

### What exists today

- `plan.aspectRatio` (16:9, 9:16, 1:1), `quality` (preview 720p, high 1080p, 4k), `codec` (8 options), `framing` (fit/fill).
- Story deliverables: 15 s vertical, 30 s vertical, 60 s landscape (`src/lib/video-story-deliverables.ts`).
- Short-form repurpose action (Reel, Short, Story) in `src/lib/video-editor-automation.ts`.
- Captions export as SRT, VTT, SCC; captions can burn in.
- Loudness is fixed to one target; no per-platform presets.
- Social publishing exists in a separate module (`docs/social-publishing.md`), but it is not a render preset.
- No thumbnail frame picker; no editor delivery manifest.

### What is missing

1. A typed `ExportPreset` list in code (built-in) plus admin editable copies.
2. A render request that takes a preset id and fills quality/aspect/codec/audio/caption mode, with preset limits enforced (e.g. 4K YouTube uses higher bitrate; TikTok wants 1080×1920 max).
3. Caption delivery mode per preset: `burn-in`, `sidecar SRT`, `none`, or `embed mov_text`.
4. Thumbnail/poster frame: choose a frame from the timeline; render a JPG/PNG cover.
5. Delivery package: ZIP or a folder listing with video, sidecar captions, thumbnail, `manifest.json` (source job, output codec, duration, loudness, sha256, preset, date) and a human-readable text file.
6. Delivery QC gate: run the quality report against preset rules (duration, loudness, true peak, black/freeze, caption timing) and block delivery on hard failures.
7. UI: "Export for…" menu listing presets; a package preview showing what will be included; saved package on the job for download.
8. Interaction with the platform uploader: social publish can accept a package output.

### Target design

**Built-in presets (values in code, reviewed against current platform docs at build time):**

| id | Size | Codec | Video bitrate/CRF | Audio | Notes |
| --- | --- | --- | --- | --- | --- |
| `youtube_1080p` | 1920×1080 | H.264 High | CRF 18–20 or ~12 Mbps | AAC 192k, −14 LUFS | SRT sidecar or burn-in |
| `youtube_4k` | 3840×2160 | H.265 10-bit or H.264 | ~40–45 Mbps | AAC 256k, −14 LUFS | requires 4K source |
| `instagram_reel` | 1080×1920 | H.264 | ~10–12 Mbps | AAC 128–192k | ≤ 90 s (check limit), burn-in captions common |
| `tiktok` | 1080×1920 | H.264 | ~8–12 Mbps | AAC 128k | ≤ 10 min, burn-in captions |
| `web_1080p` | 1920×1080 | H.264 | CRF 22 | AAC 128k | faststart |
| `master_archive` | source size | ProRes 422 or DNxHR HQ | — | PCM | keep full quality for the archive |
| `broadcast_1080p` | 1920×1080 | ProRes 422 or XDCAM-class | — | PCM | −23 LUFS, −1 dBTP, SCC captions |

- Every preset declares: `maxDurationSeconds`, `allowedAspect`, `scaleMode`, `videoArgs`, `audioArgs`, `loudnessTarget`, `captionMode`, `hdrAllowed`.
- A preset never silently upscales; if source is smaller than target, use fit or warn.
- Platform limits change. Keep the values in one file `src/lib/video-export-presets.ts`, with a comment date and a link to the platform help page.

**Package:**

- On completed job with a preset, build the package folder: `video.mp4` (or codec extension), `captions.srt`/`.vtt`, `thumbnail.jpg`, `manifest.json`, `readme.txt`.
- Use the existing storage helpers; ZIP only if the gallery download requires a single file. Prefer separate files so a player can pick up sidecar captions.
- `manifest.json` includes SHA-256 of the video and the QC summary.

**Thumbnail:**

- Plan field `posterFrameSeconds?: number` or `thumbnail?: { source: "frame" | "asset"; timeSeconds?: number; assetKey?: string }`. Worker extracts one frame at that time at full output size and JPEG quality 2–3.
- UI: a small "Pick cover" button under the monitor.

### Limits and risks

- Hard platform limits (length, size, codec) must be checked at validation, not when the upload fails.
- H.265 4K playback is not universal; keep H.264 1080p as the default share file.
- Do not claim guaranteed platform acceptance; specs change and the platform re-encodes anyway.
- Loudness differs per platform; use the platform recommendation at build time and make it visible.

### Acceptance checks

- Queueing `instagram_reel` on a 16:9 source produces 1080×1920 output with burn-in captions when chosen.
- A 2-minute source with a 90 s preset limit is rejected before render with a clear message.
- Package contains video, sidecar captions, thumbnail and manifest with matching SHA-256.
- QC failure (loudness off by > 1 LU, black interval, missing audio) blocks the package with a listed reason.
- Unit tests for preset resolution, limit checks, manifest builder.

---

## 13. Gap 11 — Media Lifecycle (Cleanup, Dedupe, Relink, Quota)

**Priority P1 · Size M**

### What it is

The boring work that keeps storage and data usable: delete old temp files and old renders on a schedule, detect duplicate uploads, relink when a source is replaced, and track storage per gallery or client.

### Why it matters

Every render is kept forever in private storage, plus proxies, review copies, storyboards and cached renders. Storage costs grow and old previews mix with finals. The same 4 GB file gets uploaded twice and edited twice. If a source is replaced, old jobs break with no clear fix.

### What exists today

- Worker temp files are deleted in `finally` per job; the render cache keeps the 40 newest, 7 days, in host temp or local media.
- Gallery assets live in R2 (older in S3); no retention policy code found.
- `validateMediaFile` checks types and sizes; no content hash dedupe.
- Renders can be approved to a gallery as a `DRAFT` asset; old previews stay.
- No quota field or usage dashboard.

### What is missing

1. **Content hash on upload**: SHA-256 of the file (or of the first+last 8 MB plus size for huge files in v1, full hash in background). Warn when an identical file already exists in the same gallery or studio, with a link to reuse it.
2. **Retention rules** stored in config (not hidden in code): preview renders kept N days unless approved; failed outputs deleted immediately; review copies kept until link expiry + N days; proxies kept while the source exists; orphan objects (no DB row) cleaned after a grace period.
3. A **cleanup task** (worker or scheduled route) that scans the database and storage, reports orphans, and deletes only what rules allow. Dry-run first, with a report.
4. **Relink**: when a `MediaAsset` key changes (re-upload or migration), jobs that reference it must resolve the new source. Add `sourceFingerprint` or a `replacedByAssetId` pointer, and a UI notice on affected jobs.
5. **Quota and usage**: per gallery/client storage bytes, render minutes, AI calls. Soft limit warning, hard limit optional. Studio admin page shows top consumers and growth.
6. Audit entries for every delete, with actor (user or `system:cleanup`) and reason.

### Target design

**Decisions to make concrete:**

- What is "source of truth": the database row. Objects without a row are orphans. Never delete a row because its render is old; mark `archivedAt` instead.
- Which renders are safe to delete: `outputKey` of a job whose status is `FAILED`/`CANCELLED`, or a `COMPLETED` preview that is older than the retention window and is neither approved nor referenced by a gallery asset, a review link, or a child revision.
- Never delete originals automatically. Originals are deleted only by an explicit admin action with a typed confirmation.

**Schema:**

- `MediaAsset`: add `contentHash String?`, `archivedAt DateTime?`, `replacedByAssetId String?`. Index on `contentHash`.
- New `StorageRetentionRule`? Keep rules in config file first; optional database overrides later. Simpler is better here.
- Optional `StorageUsageSnapshot` table for monthly totals by gallery (or compute on demand from `sizeBytes` sums).

**Cleanup job:**

- Run in the worker loop when idle, or a protected route called by cron. It lists objects in a prefix (R2/S3 ListObjectsV2), compares with DB keys, and deletes orphans older than 7 days.
- Every delete is logged with key, size, reason, timestamp.
- Start with dry-run mode enabled by default; an admin turns live deletes on.
- Rate limit deletes and stop on errors; never fail the worker loop because cleanup failed.

**Relink:**

- On approved re-upload of a source, copy the existing job source reference to the new asset only if the admin confirms, and record an audit entry. Never auto-replace a source used in an approved delivery.
- A job with a missing source shows "Source missing — relink" with a picker.

**Usage dashboard:**

- One admin page: totals by provider, top galleries, count of old previews, candidates for cleanup, last cleanup report. Read-only first.

### Limits and risks

- Deleting the wrong file is worse than keeping it. Dry-run, grace periods and audit logs are required.
- Hashing a 2 GB file on the server takes time and memory; stream it to `crypto.createHash("sha256")` with a read stream.
- Storage listing costs API calls on R2/S3; cap page size and run at most daily.
- Do not delete objects that another chat or site feature still uses; check all reference tables before delete.

### Acceptance checks

- Uploading the same file twice warns and offers to reuse the existing asset.
- Dry-run cleanup lists orphan objects and old preview candidates with sizes and reasons; live run deletes only those and writes audit entries.
- A job with a missing source shows the relink picker; relink restores render ability.
- Usage page totals match the sum of `sizeBytes` for active assets.
- Unit tests: retention decision function (pure, given job state and age), orphan matcher, hash stream helper.

## 14. Gap 12 — Worker Operations (Priority, Cost, Alerts, GPU)

**Priority P0 · Size M**

### What it is

The operational layer of the render queue: which job runs first, what each AI call costs, how we know the worker is stuck or failed, and how to encode faster with hardware when the host allows it.

### Why it matters

The worker claims the oldest queued job with a conditional update (`QUEUED → PROCESSING`). A client waiting for a 1-minute social cut sits behind a 40-minute 4K master. AI provider spend is invisible. A crashed worker leaves a job in `PROCESSING` until a human notices. CPU encoding is the only default path.

### What exists today

- `VideoEditJobStatus` enum and `@@index([status, createdAt])` on `VideoEditJob`; claim is conditional and FIFO.
- Pause, cancel, resume, retry controls; cooperative cancellation between stages; graceful SIGTERM; temp cleanup; render cache (40 newest, 7 days); `pnpm video:doctor`; queue metrics guidance in `docs/build-process.md` (oldest queued age, failed count) but no built-in alerting.
- `AiFilmProductionJob` has a `priority` field; `VideoEditJob` does not.
- Codec table includes `h264_vt` and `hevc_vt` (macOS VideoToolbox, 6 Mbps fixed). Everything else is `libx264`/`libx265` `veryfast`.
- No AI usage or cost table, no per-job timing breakdown, no queue UI beyond job status, no dead-letter state, no webhook/email alerts.

### What is missing

1. **Priority**: integer field on `VideoEditJob` (default 0), index `[status, priority, createdAt]`. Claim order: higher priority first, then oldest. A capped bump for jobs a user is waiting on in the browser ("interactive"), and a lower band for batch repurpose/story jobs.
2. **Fairness**: optional per-user or per-gallery limit so one user cannot fill the whole queue.
3. **Stage timing and cost**: per-job stage timings (plan, analysis, render, upload), AI provider/model/tokens or seconds/cost estimate, FFmpeg wall time, output bytes. Store in `job.runReport` or a new `AiUsageEvent` table.
4. **Alerts**: oldest queued age above X minutes, failure rate above Y%, worker heartbeat missing above Z minutes. First version: an admin dashboard banner plus email/webhook to a configured address. No new service required.
5. **Dead-letter and auto-recovery**: a job stuck in `PROCESSING` with no heartbeat for longer than the timeout is marked `FAILED` with reason "worker lost" and can be retried. A worker writes a heartbeat row (job id, worker id, timestamp) every 15–30 s.
6. **GPU / hardware encode option**: allow `h264_nvenc`, `hevc_nvenc`, `h264_qsv`, `hevc_qsv` only when `video:doctor` detects a working encoder on the host. Keep software as default; hardware encode changes quality-per-bitrate, so record which encoder made each output. Capability detection via `ffmpeg -encoders` plus a tiny test encode at startup.
7. **Queue view for staff**: a small list of queued/running jobs with priority, position estimate, elapsed time, and a "move to front" button (admin only).
8. **Cost guardrails**: soft monthly AI budget per studio; when exceeded, AI planning needs an explicit admin confirm (manual mode still works).

### Target design

**Schema:**

- `VideoEditJob`: add `priority Int @default(0)`, `priorityReason String?`, `workerId String?`, `heartbeatAt DateTime?`, `runReport Json?`. Replace index with `@@index([status, priority, createdAt])`.
- Optional `AiUsageEvent`: `id`, `jobId?`, `provider`, `model`, `kind` (`PLAN | VISUAL | TRANSCRIBE | GENERATE | REVIEW`), `units` (tokens or seconds), `costUsdEstimate Decimal?`, `createdAt`. Index by provider and month.
- Heartbeat can live on the job row; no separate table needed for v1.

**Claim query:** order by `priority desc, createdAt asc`, skip jobs whose gallery is paused if such a flag exists, respect per-user fairness window.

**Encoder selection:** `resolveEncoder(plan, profile, hostCapabilities)` returns software args by default; hardware only when the plan or profile asks for "fast" and the host passed detection. Keep today's exact args when no option is set, so existing tests pass.

**Alerts (v1, no new vendor):**

- A small protected route or function `checkVideoQueueHealth()` called by the admin dashboard and the worker loop; returns `{ oldestQueuedSeconds, stuckJobs, failedLast24h }`.
- If thresholds are crossed, show a red banner in `/admin/video-editor` and send one email per hour at most (dedupe by last-sent timestamp stored in settings).
- A webhook URL setting is optional for teams that want Slack/Discord.

**UI:**

- Admin queue strip under the editor header: running job with ETA, count queued, oldest wait, "Job is next" indicator on each job.
- After render, a compact "Run report" expander: stage times, encoder used, AI units and estimated cost.

### Limits and risks

- Cost is an **estimate** from provider list prices; prices change. Show it as an estimate, never as an invoice.
- Hardware encoders vary by driver and can fail at runtime. Always fall back to software with a warning if the hardware encode command exits non-zero and no output exists.
- Do not add a queue service (Redis, etc.) until the database queue is measured as too slow. It handles tens of jobs fine.
- Priority needs a cap so staff cannot starve older jobs forever; add an aging rule (priority + floor over time).

### Acceptance checks

- Two queued jobs, one with higher priority, run in priority order; equal priority runs oldest first.
- A job whose worker dies is marked FAILED after the heartbeat timeout and can be retried.
- `runReport` shows stage times and encoder for a completed render; old jobs without it still load.
- Hardware encoder chosen only when detected; killing it mid-run falls back to software or fails clearly.
- Alert banner appears when oldest queued age crosses the threshold (test with a low threshold).

---

## 15. Gap 13 — Text-Based Editing Upgrades

**Priority P2 · Size M**

### What it is

Editing video by working with its words: cut by transcript, remove silences and filler words automatically or in one click, edit the transcript text to change the cut, and translate captions.

### Why it matters

Talking-head videos, interviews and ceremony speeches are faster to cut from text than on a timeline. A basic form already exists: "remove phrase" plus advisory filler and silence hints. What is missing is the one-click cleanup and a transcript-first view that professionals expect.

### What exists today

- `src/lib/video-transcript.ts`: Whisper (`tiny/base/small`) or ElevenLabs (`scribe_v2/v3`) transcript with word timings. `buildWhisperCaptionCues` builds captions from words. `findTranscriptReviewSuggestions` returns **advisory** `FILLER` and `SILENCE` suggestions (word list: um, uh, erm, er, like, youknow). `buildPlannerTranscriptContext` gives the AI planner transcript context.
- `src/lib/video-editor-automation.ts`: `findTranscriptPhraseMatches` and `removeTranscriptMatchesFromPlan` remove an exact typed phrase from the primary V1 sequence (splits without cutting other words; max 12 segments; 0.5 s minimum piece).
- `applyTranscriptEditAction` (action) and "Edit by transcript" box in `advanced-ai-panel.tsx`; "Review suggestions" chips in `page.tsx` (advisory only).
- Short-form repurpose action (Reel, Short, Story) and story deliverables.
- Captions: SRT/VTT/SCC export, burn-in, caption styles; `parseCaptions`/`formatCaptions`.
- No transcript editing, no bulk removal, no translation, no transcript panel synced with the timeline.

### What is missing

1. **One-click cleanup**: apply all high-confidence filler removals and silences over N seconds (configurable, default 0.7 s) to the V1 sequence, with a preview list of cuts before applying, and undo as one step.
2. **A transcript panel** in the editor: full transcript with time and speaker, click a word to seek, select a range to delete or keep, edits update the plan segments. Correct words in the transcript (names, terms) so captions are right.
3. **Silence detection from audio**, not just word gaps: analyze the source with FFmpeg `silencedetect` so silences without transcript coverage are found too.
4. **Word-level cut protection**: never cut inside a word (the QC report already flags cuts inside Whisper words; the cleanup must respect it by construction).
5. **Speaker labels**: the job has `speakerDetection` and `voiceCleanupSuggestions`; add speaker turns in the transcript (`speaker` per cue) and a per-speaker filter in the panel.
6. **Caption translation**: translate reviewed captions to one or more target languages, store per-language caption tracks, export SRT/VTT per language. Translation must be a separate opt-in call with visible cost, and a human review before delivery. Do not auto-burn unreviewed translations.
7. **Export an edited transcript** as text/SRT for the client record.
8. **Concurrency with other edits**: transcript cleanup only touches V1 segments; warn when V2/B-roll/titles/captions would lose alignment, and shift them with existing `shiftVideoEditPlanFrom` where safe.

### Target design

**Silence scan:** FFmpeg `silencedetect=noise=-35dB:d=0.7` on each used source range; parse start/end pairs; intersect with transcript gaps; keep candidates inside current segments, at least 0.5 s of material left around each cut.

**Plan edits:** reuse `removeTranscriptMatchesFromPlan` style splitting on V1 only. Add one helper `removeRangesFromPlan(plan, ranges)` that clips segments to remove the ranges and returns the new plan plus a shift map for overlays/captions/markers. Reuse the shift map to move dependent items.

**Undo:** the editor keeps plan snapshots; a cleanup must push one undo entry, not one per cut. (Check the current undo stack limit and snapshot size.)

**Caption translation:**

- New table `VideoCaptionTranslation`: `jobId`, `language`, `cues Json`, `status` (`DRAFT | REVIEWED `), `reviewedById`, `createdAt`.
- Call the configured text provider with the reviewed source cues, temperature low, keep cue count and timings; reject output whose cue count differs unless the user accepts. Store as `DRAFT`; only `REVIEWED` tracks may be exported or burned in for delivery.

**UI:**

- Right-side transcript tab in the editor (same panel area as AI inspector): searchable text, speaker chips, word click to seek, selection to cut, checkboxes for each suggested cut, "Apply selected" button.
- Captions panel: language list with status badges, translate button, sidecar download.

### Limits and risks

- Whisper word timestamps can be off by 100–300 ms; always keep 0.15–0.25 s padding around a kept word and never cut on the exact word edge.
- Removing silence on a continuous music bed leaves audible jumps; warn when the source has music or steady room tone, and crossfade audio cuts slightly (`acrossfade` 20–30 ms) or leave a short gap.
- Filler words in some languages are meaningful; the filler list must be language-aware and editable. "Like" is not always a filler.
- Translation can be wrong. Human review is mandatory before delivery.
- Multi-language captions multiply storage and review time; cap languages per job (e.g. 5).

### Acceptance checks

- Cleanup removes only the chosen ranges, keeps every kept word complete, and one undo restores the plan exactly.
- Cuts stay inside source durations and pass `validateVideoEditPlan`.
- Translation draft has the same cue count and times; unreviewed track cannot be exported for delivery.
- Transcript panel click seeks the monitor to the word time.
- Unit tests: `removeRangesFromPlan`, shift map, silence intersection, filler language filter.

---

## 16. Gap 14 — Delivery Protection (Forensic Watermark, Tracking, Expiry)

**Priority P1 · Size M**

### What it is

Protection on final delivered videos: a hidden, per-client mark inside the picture so a leaked copy can be traced to the client; a visible watermark when staff want it; download tracking; and expiry of download access.

### Why it matters

The platform promise is "only Muzuka Gilbert controls who can view, download, share". Photos have watermarked previews, and the gallery has access logs. Final videos are delivered as plain files from the gallery with no per-client mark. After download, Muzuka cannot tell who shared the file. A photo preview watermark also does not help once a video is downloaded.

### What exists today

- Gallery assets: `DRAFT` → released to clients; signed URLs; access logs; device/IP checks; expiring gallery sessions; rate limiting (build-process.md Phases 1–2).
- Preview video assets use the original key for now (per an early build log note: "Video assets skip watermarking and use their original key as the preview key for now"). Check current code before building; the gallery may have changed.
- Approved video renders become `DRAFT` gallery assets; review happens on private staff renders.
- No forensic mark, no per-client visible video watermark in the editor render, no download receipt or proof.
- Legal wording: the repo docs already say screenshot/recording blocking is a deterrent, not a guarantee.

### What is missing

1. **Visible watermark option** on delivered/review video renders: client name, job id, date, opacity, position, tiled or moving. Must be burned at render time, not added by the browser.
2. **Forensic watermark**: a unique per-delivery ID embedded in the picture so a screen-recorded or re-encoded copy can still be traced. Two options:
   - (a) **Self-built visible-but-faint mark**: a low-contrast pattern of tiny dots/tiles that encodes the delivery ID, survives compression reasonably, and is decoded by a small script comparing the copy with the original. No extra vendor. Robust only against mild compression/cropping.
   - (b) **Third-party forensic watermark service**: strong against many attacks, costs money and needs per-delivery processing. Choose only if a vendor is approved.
   Recommended v1: option (a) with honest limits stated, designed as an isolated module so a vendor can replace it later.
3. **Delivery record**: `VideoDelivery` table: delivery id, gallery asset, client, job, output SHA-256, watermark id, delivered at, download count, last download at, expiry, revoked.
4. **Download policy**: expiry date, max downloads or unlimited, revoke button, audit every download (who, IP, device, time). Some of this exists as gallery access; extend to per-delivery controls.
5. **Watermark ID registry**: map watermark code to delivery/client, stored server-side only; admin can look up "which client is this copy?" by supplying extracted bits or by running the decode script against a suspicious file.
6. **UI**: gallery delivery panel shows watermark state (off / visible / visible + forensic), expiry, downloads; admin "Trace a copy" tool (upload a suspicious frame or file, run decoder, show best-match delivery).
7. **Clear client notice**: terms state that delivered copies carry a unique trace mark.

### Target design

**Visible mark (render time):**

- Plan or delivery config: `watermark?: { mode: "none" | "client_label" | "tiled" ; text: string; opacity: number; position: "corner" | "tile"; fontScale: number }`.
- Implement as an FFmpeg `drawtext` (if the bundled FFmpeg has `freetype`/`fontconfig`) or as an SVG → PNG overlay (the same title pipeline already used). The existing title overlay pipeline is the safe bet because it is already tested.
- Burn in at delivery copy creation, not on the staff master. Keep three artefacts distinct: staff master (clean), review copy (watermarked optional), delivery copy (watermarked per client).

**Forensic mark (v1, self-built):**

- Encode the delivery id (or a random 64-bit code mapped to it in the registry) into a 2D tiled pattern spread over the frame, e.g. 8×8 or 16×16 tiles; each tile is a small patch that is slightly brighter or darker by a few code values (e.g. ±2–4/255), positioned in busy areas or spread across the whole image.
- Use error-correcting code (simple repetition + majority vote, or a small Reed–Solomon/BCH if a library is already present; do not add a heavy dependency for v1). Repetition across 16+ tiles per bit is enough to recover after H.264 re-encode and resize.
- Apply after grading and before encode in the delivery render, so compression does not erase the pattern.
- Decoder: read frames, average tiles across many frames, estimate the pattern, majority-vote the bits, look up the registry.
- Limits to state: survives mild compression, resize and some cropping; a determined attacker who re-frames, films the screen, or applies heavy noise may remove it. It is a **trace aid**, not a guarantee. Never say "cannot be removed".
- Do this in a pure module `src/lib/video-forensic-watermark.ts` with unit tests (embed → decode round trip through a JPEG/H.264 round trip in a test) so a vendor can swap in later.

**Data:**

```prisma
model VideoDelivery {
  id            String    @id @default(cuid())
  galleryId     String
  mediaAssetId  String
  jobId         String?
  clientId      String?
  deliveryCode  String    @unique   // forensic id, never shown to client
  outputSha256  String
  watermarkMode String    @default("none")
  visibleText   String?
  expiresAt     DateTime?
  maxDownloads  Int?
  downloadCount Int       @default(0)
  revokedAt     DateTime?
  createdById   String
  createdAt     DateTime  @default(now())
}
```

- Each downloadable delivery has its own rendered file (or a single per-client file reused for that client's repeated downloads). Do not generate one file per download click.
- Registry lookup is admin-only; no API returns `deliveryCode`.

### Limits and risks

- Forensic marking is a deterrent and a trace aid. State limits in the UI and in the client terms.
- Encoding costs one extra render pass for the delivery copy. Only build a delivery copy when the delivery actually needs a watermark; otherwise reuse the approved render.
- Visible watermarks can hurt the viewing experience; keep them subtle and optional.
- Do not weaken the existing rules: originals stay private, signed URLs stay short-lived, access logs stay on.
- Legal review is needed for the client notice and trace policy.

### Acceptance checks

- A watermarked delivery copy shows the visible label in the chosen place; the staff master stays clean.
- Embed a code, re-encode the file at H.264 CRF 28 and scale 720p, decode, and recover the same code (test with fixed fixtures).
- Registry lookup finds the right client; client-facing APIs never expose the delivery code.
- Download count and audit entries are written on each download; an expired or revoked delivery returns a clear error.
- Unit tests: embed/decode round trip, majority vote, registry mapping, download policy.

---

## 17. Recommended Build Order

Dependencies and risk decide the order. Ship in waves, update `docs/build-process.md` after each wave.

**Wave 1 — Trust and reliability (start here)**

1. Gap 12 — Worker operations (priority, heartbeat, run report, alerts). Small, unblocks everything else.
2. Gap 6 — Dialogue cleanup depth (loudness targets, noise print, voice isolation). Direct client quality win.
3. Gap 1 — Proxy workflow (automatic proxy, playback, preview render policy).

**Wave 2 — Colour and speed**

4. Gap 2 — Multi-camera colour match.
5. Gap 3 — Colour management, LUT library, render scopes (shares work with the camera profile spec).
6. Gap 4 — Speed ramps and time remapping.
7. Gap 5 — Stabilization and lens correction.

**Wave 3 — Client workflow and delivery**

8. Gap 9 — Client review links and comments.
9. Gap 10 — Platform export presets and delivery packages.
10. Gap 11 — Media lifecycle.

**Wave 4 — Finishing and protection**

11. Gap 7 — Audio sync for multicam.
12. Gap 8 — Brand kits and shared templates.
13. Gap 14 — Delivery protection.
14. Gap 13 — Text-based editing upgrades.

## 18. Open Decisions

1. **Proxy host**: proxies on the same R2 bucket or a separate cheap bucket? Separate bucket with lifecycle rules is cleaner, but adds config.
2. **Voice isolation path**: offline neural models only, or allow an opt-in cloud cleanup vendor? Decide before Gap 6 build.
3. **LUT licensing**: which LUT files can ship, and who signs off the licences?
4. **Forensic watermark**: ship the self-built v1 or wait for an approved vendor? Both need the `VideoDelivery` table, so build the table first.
5. **Client review**: should clients sign in, or is a token link enough? Token link is simpler and matches how clients already use WhatsApp links.
6. **Priority bands**: what priority values mean (e.g. 0 normal, 5 batch, 10 interactive), and who can raise them?
7. **Template sharing scope**: studio-wide only, or per-client scopes too?
8. **Review copies**: progressive MP4 first or HLS from the start?

