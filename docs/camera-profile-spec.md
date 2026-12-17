# Advanced Camera Profile — Feature Spec and Gap List

Status: Built. Model, built-ins, grade render depth, LUT manifest and files, apply function, worker prompt rules, encode resolver, deeper audio chain, profile CRUD, per-clip override UI, job profile snapshots, HDR probe/tone-map/pass-through and the grade command merge schema exist. See section 14 for the remaining LUT licensing limit.
Last updated: 2026-12-17
Scope: Muzuka Gilbert AI Video Editor (`/admin/video-editor`, `VideoEditPlan`, worker render path).

This file is the build contract for an advanced camera profile. It lists every layer, every field, what exists in the code today, and what must be built.

---

## 1. What a Camera Profile Is

A camera profile is a saved, named recipe for one camera (or one camera + lens + log mode). When staff attach it to a clip, track clip, or the whole sequence, the editor and the renderer use it to:

1. Describe the source footage: camera body, sensor, log/flat mode, ISO, lens and crop.
2. Fix the known flaws of that camera: log conversion, noise, sharpening, colour bias.
3. Apply a repeatable creative grade on top of the fix.
4. Set matching output settings: codec quality, bit depth, chroma, HDR pass-through.
5. Clean the camera microphone audio.
6. Give the AI planner hard rules about what it may and may not change.

### Honest limit

A profile corrects colour, noise, sharpening and output settings. It cannot add detail that the source video does not have. It also cannot repair clipped highlights, focus misses or heavy motion blur. State this in the UI next to the profile selector.

---

## 2. Current State (What Exists Today)

All paths are relative to the project root.

| Area | Today | File |
| --- | --- | --- |
| Per-clip grade | `VideoEditGradeSchema` on segments and track clips: exposure, contrast, saturation, temperature, tint, highlights, shadows, vignette, whites, blacks, vibrance, 3-way RGB wheels, luma curve (2–12 points), HSL secondary (r/y/g/c/b/m) | `src/lib/video-edit-plan.ts` |
| Grade render | `buildSegmentLookFilters` emits `eq`, `colorbalance`, `vibrance`, `curves=master`, `huesaturation`, second `colorbalance` for wheels, `vignette` | `src/lib/video-edit-plan.ts` |
| Effects | 110-entry `VIDEO_EDIT_EFFECTS` bin, mapped to FFmpeg filters. Includes denoise-like (`denoise`, `noise-reduction` → `hqdn3d`), sharpen-like (`sharpen`, `strong-sharpen`, `unsharp-mask`, `edge-sharpen`, `clarity`), `flat-log`, `filmic`, `teal-orange`, `portra`, `fuji`, `kodachrome` | `src/lib/video-edit-plan.ts` |
| Sequence look | `plan.style` = `natural` / `warm` / `cinematic`, one `eq` filter per style | `src/lib/video-edit-plan.ts` |
| Style presets | 4 presets (`documentary`, `warm_event`, `social_energy`, `luxury_editorial`) and `applyVideoStylePreset` | `src/lib/video-style-presets.ts` |
| Output | `VIDEO_EDIT_CODEC_OUTPUT` with fixed CRF/bitrate/pix_fmt for 8 codecs; `quality` = `preview` 720p, `high` 1080p, `4k` | `src/lib/video-edit-plan.ts` |
| Audio | `audioChain` (high-pass, low-pass, 5-band EQ, `afftdn` denoise, compressor, limiter), `normalizeLoudness`, `masterVolume`, `duckMusic`, per-track inserts | `src/lib/video-edit-plan.ts` |
| AI planner prompt | Describes `style` and the grade object, points at the effect catalogue | `src/lib/video-edit-worker.ts` (around line 1210–1224) |
| Database | No camera profile table. `VideoEditJob`, `MediaAsset`, `Gallery` exist | `prisma/schema.prisma` |
| Editor UI | Sequence style select + "Apply treatment to draft", per-clip grade panel with wheels, curve, secondary | `src/app/admin/video-editor/page.tsx` |

### Gap summary

| # | Gap | Needed for |
| --- | --- | --- |
| G1 | No profile data model, no stored list, no CRUD | Layer 1, 2, 6 |
| G2 | No profile apply function; presets only change style/transition/captions | Layer 1–4, 6 |
| G3 | No profile selector in the editor, no per-clip override | UI |
| G4 | No LUT file support (`.cube` / `.3dl`) | Grade: LUT slot |
| G5 | Curves are luma only (`curves=master`). No per-channel R/G/B curves | Grade: curves |
| G6 | No numeric denoise / sharpen / clarity / dehaze fields in the grade. Only coarse effect presets | Grade: detail |
| G7 | No real log conversion. `flat-log` is a weak contrast/saturation tweak, not an inverse log curve | Grade: log |
| G8 | No fixed per-profile limits (clamps differ per camera and per log mode) | Grade: limits |
| G9 | Output is global, not tied to the camera. No per-profile CRF/bitrate, no 10-bit 4:2:2 output for H.264/HEVC, no `hqdn3d`/`nlmeans` choice per profile | Layer 4 |
| G10 | No HDR pass-through (no HDR metadata detection, no tagging in output, no HDR-safe grade path) | Layer 4 |
| G11 | No camera-mic audio profile (no per-camera noise floor, hum frequency, de-esser defaults) | Layer 5 |
| G12 | Planner prompt does not know about profiles, so AI cannot respect them | Layer 6 |
| G13 | No shot facts captured on media (camera position, framing, light, source quality) | Layer 2 |
| G14 | No profile versioning or link from an approved render back to the profile used | Traceability |

---

## 3. The Six Layers (Target Design)

### Layer 1 — Camera Identity

Static facts about the source. They do not change the image directly, but they decide which corrections are valid.

| Field | Type | Notes |
| --- | --- | --- |
| `cameraType` | enum: `cinema`, `mirrorless`, `dslr`, `action`, `drone`, `phone`, `camcorder`, `broadcast` | Used by the UI to pick sensible defaults |
| `cameraModel` | string (free text, e.g. "Sony FX3") | Shown in UI and prompt |
| `sensorSize` | enum: `full_frame`, `super35`, `aps_c`, `mft`, `one_inch`, `small` | Depth-of-field and crop hints |
| `logMode` | enum: `rec709`, `slog3`, `slog2`, `vlog`, `clog3`, `clog2`, `flog2`, `nlog_raw`, `dlog`, `hlg`, `braw`, `flat` | Drives log conversion |
| `bitDepth` | enum: `8`, `10`, `12`, `16` | 8-bit sources get tighter grade limits |
| `chromaSubsampling` | enum: `420`, `422`, `444` | Hints at output chroma ceiling |
| `nativeIso` | number (e.g. 800) | Informational; used to pick noise defaults |
| `baseIso` | number, optional | Second gain stage (e.g. 12800 dual native ISO) |
| `lens` | string, optional | e.g. "24–70 f/2.8" |
| `cropFactor` | number, optional | e.g. 1.0, 1.5 |
| `colorGamut` | enum: `rec709`, `dci_p3`, `rec2020` | Needed for HDR pass-through |

### Layer 2 — Shot Facts (per clip, optional)

Set by staff or by the footage analysis. These tune how strong the profile should act.

| Field | Type | Effect |
| --- | --- | --- |
| `position` | enum: `eye`, `low`, `high`, `overhead`, `gimbal`, `handheld` | Hint only for prompt |
| `framing` | enum: `wide`, `medium`, `close`, `detail` | Could relax denoise on close-ups |
| `light` | enum: `daylight`, `shade`, `tungsten`, `led`, `mixed`, `low_light`, `backlit` | Starting white-balance offset |
| `sourceQuality` | enum: `clean`, `compressed`, `low_light_noisy`, `soft_focus`, `slightly_off` | Sets default denoise/sharpen and tightens limits |

Keep this layer simple and optional. It must never block a render.

### Layer 3 — Grade Layer (detailed in section 4)

The full colour, curve, detail and look chain for the camera.

### Layer 4 — Output Layer (tied to camera)

| Field | Type | Notes |
| --- | --- | --- |
| `codec` | `VideoEditCodec` | Default output codec for this camera |
| `container` | derived from codec | No new containers |
| `crf` / `bitrateMbps` | number, optional | Overrides the fixed `VIDEO_EDIT_CODEC_OUTPUT` value for this profile |
| `pixFmt` | enum: `yuv420p`, `yuv422p`, `yuv422p10le`, `yuv444p10le` | Must be legal for the codec |
| `chroma` | derived from pixFmt | |
| `encodePreset` | string, optional | e.g. `veryfast`, `medium` |
| `hdr` | enum: `sdr`, `hlg`, `pq` | `hlg`/`pq` require pass-through, see G10 |
| `hdrMasteringDisplay` | string, optional | Passed to `-master-display` when HDR |
| `audioBitrateKbps` | number, optional | Replaces the fixed `128k` |
| `reviewNotes` | string, optional | What the client should check |

### Layer 5 — Camera Mic Audio Cleanup

Defaults applied to `plan.audioChain` when the profile is active, unless the clip already set a value.

| Field | Type | Maps to |
| --- | --- | --- |
| `highpassHz` | number (e.g. 80) | `audioChain.highpassHz` |
| `lowpassHz` | number (e.g. 12000) | `audioChain.lowpassHz` |
| `humHz` | enum: `50`, `60`, `none` | New narrow notch at 50/60 Hz and 2nd harmonic |
| `denoise` | boolean + strength | `audioChain.denoise`, `afftdn` `nr` value |
| `compressor` | boolean | `audioChain.compressor` |
| `limiter` | boolean | `audioChain.limiter` |
| `deEsser` | boolean | New `deesser` insert |
| `gainTrimDb` | number, −12 to +12 | Applied before the chain |
| `normalizeLoudness` | boolean | `plan.normalizeLoudness` |

### Layer 6 — AI Rules

Plain fields the planner and the revision flow must obey.

| Field | Type | Rule |
| --- | --- | --- |
| `lockGrade` | boolean | AI must not change the grade of clips that use this profile |
| `lockLook` | boolean | AI must not add a conflicting look effect |
| `allowedEffects` | `VideoEditEffect[]`, optional | Whitelist. Empty means all |
| `avoidEffects` | `VideoEditEffect[]`, optional | Blacklist |
| `promptHint` | string, short | One sentence added to the planner prompt |
| `suggestedTransition` | `VideoEditTransition`, optional | Default transition |
| `suggestedStylePreset` | `VideoStylePresetId`, optional | Default treatment |

---

## 4. Grade Layer — Full Spec

This is the most important layer. Each block below shows the fields, the render mapping and the gap.

### 4.1 Base correction

Exists today in `VideoEditGradeSchema`:

- `exposure` (−2 to 2) → `eq=brightness` (×0.15)
- `contrast` (0.5 to 2) → `eq=contrast`
- `saturation` (0 to 2) → `eq=saturation`
- `temperature`, `tint` (−1 to 1) → `colorbalance=rs/gs/bs`
- `highlights`, `shadows`, `whites`, `blacks` (−1 to 1) → luma `curves` points
- `vibrance` (−1 to 1) → `vibrance` filter
- `vignette` (0 to 1) → `vignette=angle`

Gap: none in the field set. The only gap is that a profile cannot carry its own fixed base values or limits (G8). Add `grade` to the profile and reuse `VideoEditGradeSchema`.

### 4.2 Colour wheels

Exists: `wheels.shadows/midtones/highlights` with RGB −1..1 → one `colorbalance` filter.

No new work needed except letting the profile store them.

### 4.3 Curves — GAP G5

Today: `curvePoints` (2–12 points, x/y 0..1) renders `curves=master='...'`. Luma only.

Needed:

- `curves`: `{ master?: Point[]; red?: Point[]; green?: Point[]; blue?: Point[] }`, each 2–12 points.
- Render as one FFmpeg `curves` filter: `curves=master='...':r='...':g='...':b='...'`.
- Keep `curvePoints` as an alias for `curves.master` so old plans still validate.
- Add a curve editor for the four channels in the UI (tab per channel, same SVG widget).

### 4.4 HSL secondary

Exists: `secondary` with `colors` + `hue`/`saturation`/`intensity` → `huesaturation`.

No new render work. Add at most two secondaries if a profile needs skin + sky. Optional, not required for v1 of the feature.

### 4.5 Log conversion — GAP G7

Today: effect `flat-log` is `eq=contrast=0.8:saturation=0.75:brightness=0.03`. That is not a real conversion.

Needed:

- A `logConversion` block on the profile: `{ fromLogMode, toGamut: "rec709" | "rec2020", exposureOffset: number, lutAssetId?: string }`.
- Conversion tables. FFmpeg has `lut3d` (`.cube`), `lut1d`, and `zscale` / `colorspace` / `tonemap` for HLG/PQ. Pick one:
  - Preferred: ship `.cube` LUTs for S-Log3, V-Log, C-Log3, F-Log2, D-Log, N-Log. Apply with `lut3d=file=...:interp=tetrahedral`.
  - Fallback when no LUT file exists: 1D curve via `curves` with sampled points from a known camera transfer function.
- Render order: log conversion runs **before** base correction and look.
- HLG/PQ sources: use `zscale=t=linear` → `tonemap=hable` → `zscale=t=bt709` for SDR output, or keep HDR when output layer is `hlg`/`pq`.
- LUT files must live in a versioned local folder (`assets/luts/`) with a manifest: id, camera, log mode, gamut, sha256, license. The renderer resolves the path; AI never passes a path.

### 4.6 Numeric detail and noise — GAP G6

Today: only effects (`denoise` / `noise-reduction` → `hqdn3d`, sharpen family → `unsharp`, `clarity` → unsharp + contrast, `dehaze` → contrast). One coarse intensity value each.

Needed numeric fields on the grade (or on the profile):

| Field | Range | Render |
| --- | --- | --- |
| `denoise.temporal` | 0 to 6 | `hqdn3d` `luma_spatial` / `luma_tmp` |
| `denoise.spatial` | 0 to 6 | `hqdn3d` `chroma_spatial` / `chroma_tmp` |
| `denoise.method` | `hqdn3d` \| `nlmeans` | `nlmeans=s=...:p=...:r=...` for heavy noise |
| `sharpen.amount` | 0 to 2 | `unsharp` luma amount |
| `sharpen.radius` | 1 to 9 | `unsharp` size |
| `sharpen.threshold` | 0 to 8 | `unsharp` threshold |
| `clarity` | −1 to 1 | local contrast (unsharp large radius + eq contrast) |
| `dehaze` | 0 to 1 | contrast/saturation/black point boost |

Rules:

- These fields are optional so old plans stay valid.
- Denoise runs before sharpening.
- A profile stores fixed values and limits. A user override cannot exceed the profile limit.
- Denoise must not exceed the limit when `bitDepth` is 8 (avoid banding).

### 4.7 Look, style and LUT slot — GAP G4

Today: `plan.style` (3 options) plus 110 effect looks, including `filmic`, `teal-orange`, `portra`, `fuji`, `kodachrome`. No LUT file. No custom look slot on the grade.

Needed:

- `grade.lut`: `{ id: string; intensity: number (0..1) }`. Resolves through the same LUT manifest.
- Apply with `lut3d` and blend strength. FFmpeg has no native opacity on `lut3d`; options:
  - Wrap with a `split` + `lut3d` + `blend=all_mode=normal:all_opacity=<i>` graph, or
  - Pre-bake the intensity into the grade as `lut` opacity via `blend` when intensity < 1.
- Render order: log conversion → base correction → wheels/curves → secondary → denoise/sharpen → LUT look → vignette/grain.
- A profile can reference a LUT by `lutAssetId`; built-in looks (teal-orange, filmic, etc.) stay as effects for backward compatibility.

### 4.8 Per-profile limits — GAP G8

Needed:

- `limits` on the profile: optional overrides for each numeric field (e.g. max exposure 1.0 on an 8-bit phone profile, max denoise 3, max sharpen 0.8).
- Validation must clamp user overrides to the profile limit, and record the clamp in the UI ("limited by profile").
- Limits are applied in `validateVideoEditPlan` and in the editor sliders, not only in the UI.

### 4.9 Grade order (final render chain)

```
log conversion → base correction → wheels → curves → HSL secondary
→ denoise → sharpen/clarity/dehaze → LUT look → vignette → effect → grain
```

This order must be encoded in one function (e.g. `buildProfileGradeFilters`) and covered by one filter-string test.

---

## 5. Data Model — GAP G1

Add one table to `prisma/schema.prisma`:

```prisma
model CameraProfile {
  id           String   @id @default(cuid())
  slug         String   @unique          // e.g. "sony-fx3-slog3"
  name         String                    // "Sony FX3 — S-Log3"
  description  String?
  isBuiltIn    Boolean  @default(false)
  isActive     Boolean  @default(true)
  schemaVersion Int     @default(1)
  definition   Json                      // full 6-layer object, validated by Zod
  createdById  String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  @@index([isBuiltIn, isActive])
}
```

Notes:

- Built-in profiles are seeded; staff can duplicate them into editable copies.
- `definition` is validated by `CameraProfileSchema` (Zod) on save and on load.
- Store a profile `schemaVersion` so later field changes can migrate.
- Add a link on jobs so a render records which profile(s) and version it used: `VideoEditJob.plan` already stores the plan; add `profileIds` snapshot inside the plan or a `cameraProfileSnapshot` JSON on the plan.
- Migration file: `prisma/migrations/<timestamp>_camera_profiles/migration.sql`, idempotent (see `docs/database-migrations.md`).

Add to `VideoEditPlan` (optional, so old plans validate):

- Plan level: `cameraProfileId?: string` (sequence default).
- Segment and `VideoEditTrackClip`: `cameraProfileId?: string` and `cameraProfileOverride?: Partial<ProfileGradeFields>`.
- The resolved profile must be validated: if an unknown id is present, drop it with a warning, do not fail the render.

---

## 6. Apply Function — GAP G2

Place next to `applyVideoStylePreset` in `src/lib/video-style-presets.ts`, or in a new `src/lib/camera-profiles.ts`.

Built-in profile, with sample values so the shape is clear:

```json
{
  "slug": "sony-fx3-slog3",
  "name": "Sony FX3 — S-Log3",
  "identity": {
    "cameraType": "cinema", "cameraModel": "Sony FX3",
    "sensorSize": "full_frame", "logMode": "slog3",
    "bitDepth": 10, "chromaSubsampling": "422",
    "nativeIso": 800, "baseIso": 12800, "colorGamut": "rec709"
  },
  "grade": {
    "logConversion": { "fromLogMode": "slog3", "toGamut": "rec709", "exposureOffset": 0.0 },
    "base": { "exposure": 0.15, "contrast": 1.08, "saturation": 1.05, "temperature": 0.05, "tint": 0.02 },
    "curves": { "master": [{ "x": 0, "y": 0 }, { "x": 0.25, "y": 0.22 }, { "x": 0.75, "y": 0.78 }, { "x": 1, "y": 1 }] },
    "detail": { "denoise": { "temporal": 1.5, "spatial": 1.0, "method": "hqdn3d" }, "sharpen": { "amount": 0.4, "radius": 3, "threshold": 2 }, "clarity": 0.1, "dehaze": 0.05 },
    "look": { "lutId": "sony-slog3-to-rec709", "intensity": 1 },
    "vignette": 0.05
  },
  "limits": { "exposure": 1.5, "denoise.temporal": 4, "sharpen.amount": 0.8 },
  "output": { "codec": "h264", "crf": 20, "pixFmt": "yuv420p", "hdr": "sdr", "audioBitrateKbps": 192 },
  "audio": { "highpassHz": 80, "lowpassHz": 16000, "humHz": "50", "denoise": true, "compressor": true, "limiter": true, "normalizeLoudness": true },
  "ai": { "lockGrade": true, "avoidEffects": ["inverted", "posterize", "chromatic"], "promptHint": "Keep the S-Log3 conversion and the clean natural look." }
}
```

Apply rules (must be explicit and tested):

1. **Resolution order** per clip: clip `cameraProfileOverride` → clip `cameraProfileId` → track clip profile → plan `cameraProfileId` → `plan.style`.
2. **Merge mode** is additive for grade values only where the field is a delta (exposure, temperature, wheels). For absolute fields (contrast, saturation, curves, LUT), the clip override replaces the profile value. State this in the UI.
3. **Never overwrite** a value the user already set on the clip unless the user chooses "Reset to profile".
4. **Preset interaction**: applying a style preset after a camera profile keeps the profile. The reverse order also keeps both. Style presets set treatment (transition, captions, aspect), camera profiles set colour, output and audio.
5. **Output layer**: the profile sets the default codec/CRF/pix_fmt/audio bitrate for the job. A user choosing a different codec overrides the profile for that job only.
6. **Audio layer**: the profile fills `audioChain` fields that are unset. Existing values win.
7. **Snapshots**: when the job is queued, copy the resolved profile definition into the job snapshot so a later profile edit cannot change a render in progress.

---

## 7. Render Pipeline Changes — GAP G9, G10

File: `src/lib/video-edit-plan.ts` (policy, filter builder, codec table) and `src/lib/video-edit-worker.ts` (encode args).

1. Replace the fixed `VIDEO_EDIT_CODEC_OUTPUT` values with a resolver `resolveVideoEditEncodeArgs(plan, profile)` that falls back to today's values. Keep the existing test that checks `VIDEO_EDIT_CODEC_OUTPUT.hevc.videoArgs` passes.
2. Add per-profile CRF and bitrate overrides with a hard floor and ceiling per codec (e.g. H.264 CRF 16–28, HEVC 18–32).
3. Add 10-bit options: `h264` with `-pix_fmt yuv420p10le` needs `libx264 10-bit`; if the bundled FFmpeg does not support it, reject at validation with a clear message. `hevc` supports `yuv420p10le` and `yuv422p10le`. ProRes and DNxHR already handle 10-bit.
4. Add `colorspace` / `color_primaries` / `color_trc` / `color_range` flags when the profile sets a gamut or HDR mode.
5. HDR pass-through (G10):
   - Detect HDR on the source during probe: `color_transfer` = `smpte2084` (PQ) or `arib-std-b67` (HLG), 10-bit or more.
   - If source is HDR and profile output is `hlg`/`pq`: keep HDR, tag output, skip SDR-only grade math or convert in linear via `zscale` + `tonemap`.
   - If source is HDR and output is `sdr`: add `zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable,zscale=t=bt709:m=bt709:r=tv,format=yuv420p`.
   - Add probe fields for transfer and primaries. Today the probe only stores dimensions, frame rate and audio.
6. Render order inside the per-segment filter chain: `trim` → `scale/framing` → `log conversion` → `profile grade` → `effect` → `motion` → rest. Confirm against current `buildSegmentLookFilters` call sites (around lines 2028 and 2199).
7. Keep `buildSegmentLookFilters` as a thin wrapper that calls the new `buildProfileGradeFilters` so existing tests and effect-only segments do not change output.

---

## 8. Planner Prompt Changes — GAP G12

File: `src/lib/video-edit-worker.ts` around lines 1210–1224.

- When a job has a camera profile, add a compact profile block to the system/user prompt:
  - name, log mode, bit depth
  - locked fields (`lockGrade` → "do not emit grade or look effects on clips with this profile")
  - avoid list, allowed list
  - `promptHint`
  - output codec preference
- Keep the full profile out of the prompt; send only the rules that change AI output. Put the rest in the plan snapshot for staff.
- If `lockGrade` is true, the planner may still set timing, framing, transitions and captions.
- Add a cheap guard in `validateVideoEditPlan`: when a segment carries a profile with `lockGrade`, strip `grade` and `effect` that the AI added (but keep a human override flag if present). Distinguish AI vs manual edits with a `source: "ai" | "manual"` flag on the override.

---

## 9. Editor UI — GAP G3

File: `src/app/admin/video-editor/page.tsx`.

- Sequence-level **Camera Profile** select next to the treatment select, with a "Apply profile to draft" button and a "Clear" button.
- Per-clip **Override** section inside the grade panel: pick a different profile for this clip or adjust values up to the profile limit.
- Show the active profile name and log mode on each clip in the timeline (small badge).
- Show a limit note when a slider hits a profile limit.
- Profile editor (admin): list, create, edit, duplicate a built-in, deactivate. Guided form per layer, with a JSON tab for advanced staff backed by the same Zod schema.
- Show the honest-limit note near the selector.
- Add a "profile used" line to the review and approval panel.

No new pages beyond the editor and one settings/admin route for profile CRUD.

---

## 10. Tests and Checks to Add

- Zod tests: valid profile passes, bad ranges fail, unknown log mode fails, limits clamp overrides.
- Filter tests: one snapshot of the full render-order string for a profile segment (log → base → wheels → curves → secondary → denoise → sharpen → LUT → vignette).
- Apply tests: resolution order, additive vs replace merge, preset and profile coexisting, audio fills only unset fields, unknown profile id dropped.
- Encode tests: per-profile CRF/bitrate/pix_fmt reaches the FFmpeg args; fallback equals today's args; HDR output sets the right flags.
- Worker test: planner prompt contains the profile rule block; locked grade is stripped from AI output.
- Render harness: render one SDR clip and one 10-bit log clip through a profile and check the output probes as expected (dimensions, pix_fmt, duration).
- Keep `src/tests/video-style-presets.test.ts` and the codec assertions in `src/tests/video-edit-plan.test.ts` green.

---

## 11. Build Order (Suggested)

1. **Schema + storage**: `CameraProfile` table, migration, Zod schema, CRUD actions, seed 3 built-ins (one S-Log3 camera, one 8-bit phone, one HLG drone).
2. **Grade render depth**: per-channel curves, numeric denoise/sharpen/clarity/dehaze, LUT manifest + `lut3d`, log conversion tables, render-order function.
3. **Apply function**: resolution order, merge rules, limits, snapshot into the plan.
4. **Output layer**: profile encode resolver, 10-bit options, HDR probe and tags, HDR→SDR tonemap path.
5. **Audio layer**: hum notch, de-esser, gain trim, fill-unset logic.
6. **UI**: selector, per-clip override, limit notes, profile editor.
7. **Planner**: prompt block, lock enforcement, strip AI look when locked.
8. **Tests + docs**: run the checks in section 10, update `docs/build-process.md`.

Steps 1–3 deliver a usable profile. Steps 4–7 make it advanced.

---

## 12. Out of Scope

- Adding detail the source does not have.
- Per-pixel qualifier masks (only the six-family `huesaturation` secondary exists).
- Calibrated colour-managed workflow with ICC profiles.
- Automatic camera detection from file metadata (manual pick in v1; detection is a later add).
- AI-generated LUTs.
- A/B wipe in the monitor (nice follow-up, not required).

---

## 13. Open Decisions

- Do we require LUT files at launch, or ship curve fallbacks first? (Curve fallback lets step 2 ship without licensed LUT assets.)
- Does the bundled FFmpeg support 10-bit H.264? If not, 10-bit stays HEVC/ProRes/DNxHR only.
- Should built-in profiles be editable or duplicate-only? (Duplicate-only is safer for support.)
- One profile per sequence or one per clip by default? (Plan-level default with per-clip override is the recommended model.)

---

## 14. Implementation Status

Started 2026-12-16.

Built:

- **Model and schema** — `src/lib/camera-profiles.ts`: `CameraProfileSchema` with all six layers (identity, grade, limits, output, audio, AI rules), shot facts schema, built-in profiles, lookup by id or slug.
- **Grade render depth** — `VideoEditGradeSchema` and `buildSegmentLookFilters` in `src/lib/video-edit-plan.ts` now accept optional `curves` (master/red/green/blue), `logConversion`, numeric `detail` (denoise hqdn3d/nlmeans, sharpen, clarity, dehaze) and `lut` (renders `lut3d` when a server-resolved path is passed). Old grade shapes render the same as before.
- **Log conversion curves** — `src/lib/video-log-conversion.ts`: sampled one-dimensional curves for S-Log3, S-Log2, V-Log, C-Log3, C-Log2, F-Log2, N-Log, D-Log, HLG, BRAW and flat. These are approximations until real LUT files ship.
- **Apply function** — `applyCameraProfileToPlan`, `buildProfileGrade`, `clampGradeToProfileLimits`, `buildCameraProfilePromptBlock`. Profile grade is materialised into segments; overrides clamp to profile limits; audio fills unset fields only; user codec wins.
- **Three built-in profiles** — Sony FX3 S-Log3, Phone 8-bit natural, Drone HLG 10-bit.
- **Plan fields** — optional `cameraProfileId` on the plan, segments and track clips.
- **Database** — `CameraProfile` model in `prisma/schema.prisma` plus idempotent migration `20261216120000_camera_profiles`.
- **LUT manifest and files** — `src/lib/camera-luts.ts` reads and validates `assets/luts/manifest.json`; seven small 9x9x9 `.cube` files cover S-Log3, HLG, V-Log, C-Log3, F-Log2, D-Log and a phone look. They are project-generated approximations, not licensed camera LUTs. `scripts/generate-camera-luts.mjs` regenerates them. The worker resolves ids to local paths and creates `lut3d` filters; when a path is missing the sampled curve fallback runs.
- **Worker planner prompt rules** — `src/lib/video-edit-worker.ts` loads the built-in or stored profile, adds `buildCameraProfilePromptBlock` to the AI system prompt and user context, and enforces `lockGrade`, allowed and avoided effects with `enforceCameraProfileAiRules` on revision and generated plans.
- **Output resolver** — `resolveVideoEditEncodeArgs` in `src/lib/video-edit-plan.ts` applies per-profile codec, CRF (with legal per-codec floor/ceiling), bitrate, pixel format, encoder preset, audio bitrate and HLG/PQ colour tags. A plan codec that differs from the profile codec wins. `buildFfmpegArgs` accepts the resolved profile and LUT paths.
- **Camera-mic audio depth** — `audioChain` now supports `gainTrimDb`, `humHz` (50/60 Hz notch and second harmonic), `deEsser` and `denoiseStrength` (mapped to `afftdn` `nr`). Profile audio fills only unset fields.
- **Editor selector** — sequence-level camera profile select (built-in and studio profiles), "Apply camera profile to draft", "Clear profile link" and the honest-limit note in `src/app/admin/video-editor/page.tsx`.
- **Profile CRUD actions** — `listCameraProfilesAction`, `createCameraProfileAction`, `updateCameraProfileAction`, `deleteCameraProfileAction` in `src/app/admin/video-editor/actions.ts`. They require admin access, validate with the profile schemas, reject built-in slug collisions and built-in edits/deletes, store rows in `CameraProfile`, write audit logs (`VIDEO_EDITOR_CAMERA_PROFILE_CREATED/UPDATED/DELETED`), and return a safe empty list when the table is missing. The workspace action loads active studio profiles and reports whether storage is ready.
- **Profile editor form** — `src/app/admin/video-editor/camera-profile-manager.tsx` lets staff create a copy of the selected profile, edit or delete a studio profile, and fill all six layers: identity, log/grade (plus advanced curves/secondary/wheels JSON), detail, limits, output, audio and AI rules. Deleting a profile used by the draft clears the draft profile link.
- **Per-clip override UI and limit notes** — `src/app/admin/video-editor/page.tsx` adds a clip-level camera profile select, "Reset to profile" and "Remove clip override" actions, profile-limited slider bounds, and a "Limited by profile" note. `src/app/admin/video-editor/timeline-overview.tsx` shows a compact profile badge on each V1 clip. `getCameraProfileGradeBounds` in `src/lib/camera-profiles.ts` gives the slider bounds.
- **Job profile snapshots** — `captureCameraProfileSnapshots` and `getCameraProfileFromPlan` in `src/lib/camera-profiles.ts` freeze resolved profiles into `plan.cameraProfileSnapshots`. Editor save, submit, checkpoint, batch export, revision and repurpose actions capture snapshots; the worker resolves the snapshot before the live profile and captures one after AI planning.
- **HDR detection and pass-through** — `parseVideoColorProbe` reads pixel format, bit depth, transfer, primaries, matrix and range from FFmpeg's probe banner. `resolveVideoEditHdrPolicy` keeps HLG/PQ output only when all sources are HDR, otherwise warns and tone maps HDR sources to SDR with `zscale` + `tonemap=hable`. `buildFfmpegArgs` applies the tone map before the grade, uses 10-bit output for HDR pass-through, and `resolveVideoEditEncodeArgs` skips HDR tags when sources are SDR. The quality report adds a "Colour pipeline" check.
- **Grade command schema** — `segment.grade` and `segment.update` in `src/lib/video-edit-commands.ts` now use the full `VideoEditGradeSchema` patch, so `curves`, `detail`, `lut`, `logConversion`, `secondary` and `wheels` are kept when a command updates a grade.
- **LUT files** — `assets/luts/sony-slog3-to-rec709.cube` is the MIT-licensed cgardev/cameraluts Sony S-Log3 LUT; `assets/luts/dji-hlg-to-rec709.cube` is BBC R&D LUT 8a under Apache-2.0. License texts are in `assets/luts/licenses/` and attribution is in `assets/luts/LICENSES.md`. The other five files are project-generated 33×33×33 approximations because no permissively licensed redistributable LUT was found for those conversions.
- **Tests** — `src/tests/camera-profiles.test.ts` (23 tests), `src/tests/video-edit-commands.test.ts` (9 tests) and `src/tests/video-edit-quality.test.ts` (3 tests).

Checked 2026-12-17 in the browser against a temporary local Prisma Postgres database: the editor loaded, the camera-profile panel rendered, and a studio profile was created, edited, applied to the draft and deleted, with audit logs written. The real Supabase database was checked through the session pooler: migration `20261216120000_camera_profiles` is applied, the `CameraProfile` table and audit actions exist, and a create/read/update/delete/audit transaction passed and was rolled back.

Remaining limit: Panasonic V-Log, Canon C-Log3, Fujifilm F-Log2, DJI D-Log and the phone look still use generated approximations. Manufacturer LUTs are free to download but do not grant redistribution rights; replace an approximation only with a file whose license allows redistribution.
