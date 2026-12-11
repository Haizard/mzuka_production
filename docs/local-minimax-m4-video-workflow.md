# Local MiniMax M4 code-to-video integration plan

**Status:** design proposal; do not make M4 a production dependency until official downloadable weights, a usable license, and practical hardware requirements are published and validated.

## Product intent

Add a local, editable **Code-built visuals** path to Mzuka’s creative studio. It should let a producer turn a brief or approved storyboard into original motion graphics, stylized environments, product explainers, titles, transitions, and other procedural visuals. The output should remain revisable as source files and render through Mzuka’s existing video delivery workflow.

This is a complementary capability. Gemini Omni remains the hosted path for generated footage and video-to-video work. M4 is intended to act as a local long-horizon creative coding agent that writes and iterates a scene project; a renderer such as Blender or a constrained Three.js/Canvas pipeline turns that project into frames and a video file. MiniMax describes M4’s video workflow as code and creative tools building scenes, cameras, assets, music, rendering, and compositing; it also says M4 does not natively output a video file. [M4 overview and FAQ](https://code.minimax.io/tools/minimax-m4)

## Why this could help the company

- **More distinctive deliverables:** procedural 2D/3D scenes, data-driven visuals, kinetic type, animated product diagrams, and stylized title sequences can give campaigns and films a visual language that stock footage alone cannot provide.
- **Repeatable production:** reusable scene templates and editable camera, color, typography, timing, and brand parameters could shorten revisions and make campaign variants cheaper to produce.
- **Potential new services:** branded motion-graphics packages, animated explainers, music visualizers, and designed title/transition sequences could become paid add-ons if customers value them.
- **Local operation:** after lawful weights and a supported runtime are available, inference may run on company-owned hardware and avoid sending some creative briefs or assets to a hosted model. The actual cost advantage must include hardware, power, operators, render time, maintenance, and model updates.

These are hypotheses, not guaranteed revenue. M4’s public examples and claims are primarily MiniMax’s own; the feature should earn production use through a controlled quality and unit-cost pilot.

## Current release constraints

MiniMax currently lists M4 as available through its hosted API, M Plan, and MiniMax Code. Its official page says downloadable weights are planned after internal and third-party safety evaluation, without a confirmed release date or license. The same page gives a 2.74T total parameter count and 66B active parameters per token. Active parameter count is not a promise that the complete weights fit in 66B parameters of memory. Reassess local deployment only after the actual weight format, quantizations, serving stack, license, context limits, and hardware requirements are published. [Official M4 specifications and availability](https://code.minimax.io/tools/minimax-m4)

## Target workflow

1. The producer selects **Code-built visuals** in a campaign or film project and supplies the approved brief, storyboard beats, duration, aspect ratio, brand guide, references, and delivery target.
2. M4 produces a structured scene plan and a bounded project package: source code, scene assets, dependencies, per-shot render instructions, and a manifest. It must identify any external assets and their source/license.
3. A local render worker validates the package, renders low-resolution proxies first, and returns a contact sheet plus preview video.
4. The producer reviews the result, prompts changes, and can adjust safe exposed controls such as camera path, scene duration, palette, title copy, or motion intensity.
5. After approval, the worker renders final frames/audio and assembles them with the existing FFmpeg workflow. The delivered job retains the editable project package, model/runtime metadata, render settings, and provenance manifest alongside the video.

Keep generated clips and code-built scenes as separate source types in the timeline. A designer should be able to combine them with Gemini clips, camera originals, voiceover, licensed music, captions, and brand overlays.

## Proposed architecture

### 1. Provider and capability interface

Add a provider such as `LOCAL_MINIMAX_M4` behind a stable creative-model interface. The interface should expose capabilities, not just a model name:

- `planCodeScene(input) -> scene manifest + project files`
- `reviseCodeScene(project, instruction) -> revised project + change summary`
- `validateCodeScene(project) -> diagnostics`
- `renderCodeScene(project, settings) -> preview/final render artifacts`

Model planning and rendering must be separate jobs. Save the model version, weights checksum, runtime version, prompt/template version, and renderer version for every job so the same project can be debugged and reproduced.

### 2. Isolated render worker

Run generated code in a disposable container or similarly strict sandbox with:

- no production credentials, database access, or unrestricted network;
- read-only base image and a per-job writable workspace;
- CPU, memory, GPU, process-count, output-size, and wall-clock limits;
- pinned renderer and dependency allowlist;
- output validation for dimensions, duration, frame rate, codec, audio, and file size;
- cleanup of temporary assets and logs according to retention policy.

Do not execute model-written shell commands or install arbitrary dependencies on the application server. Generated HTML must not be opened with access to authenticated application sessions.

### 3. File and job model

Store source package, proxy, final render, contact sheet, and validation report in the configured private media storage. Track a render job with clear states such as `QUEUED`, `PLANNING`, `VALIDATING`, `PROXY_RENDERING`, `AWAITING_REVIEW`, `FINAL_RENDERING`, `COMPLETE`, and `FAILED`. Keep retries idempotent and preserve previous approved revisions.

The output manifest should include at least: scene IDs, time ranges, aspect ratio, resolution, frame rate, audio tracks, asset provenance, content hash, model/runtime versions, render command/settings, validation findings, and approval identity/time.

## Product quality gates

Before a preview is available, reject packages that fail schema validation, reference missing assets, exceed resource limits, or contain outputs outside the requested duration and frame size. Scan all used fonts, images, audio, and 3D assets for source and license metadata. Use actual rendered preview checks for clipping, blank frames, unsafe title placement, and audio peaks; code-level success alone is not a quality pass.

The producer must be able to inspect and edit the timeline and approve the final render. Preserve existing human approval for long-form film work. For social jobs, allow policy-based auto-delivery only after the quality gates pass and the project explicitly has approval disabled.

## Pilot and go/no-go criteria

After a legal local weight release and runtime are available, benchmark M4 against the existing Gemini and FFmpeg workflow using the same three briefs:

1. a 15–30 second branded product explainer with 2D/3D motion graphics;
2. a stylized film title or transition sequence;
3. a 30-second social campaign variant in 9:16 and 16:9.

For each result, record blinded producer ratings for visual polish, brief adherence, typography/readability, brand consistency, editability, and revision quality; also record successful render rate, wall-clock time, human correction time, GPU/CPU hours, storage, and fully loaded cost per approved deliverable.

Proceed to paid customer pilots only if the renders meet the team’s visual acceptance bar, remain editable, complete reliably, and cost less or enable a service that customers will pay for. Compare equivalent final deliverables—not token prices alone. Stop or defer if the weight license disallows commercial use, local serving is impractical, output requires extensive manual repair, or the full operating cost exceeds customer pricing.

## Staged delivery

1. **Release watch:** verify the official weight release, license, checksums, supported runtime, quantizations, memory/GPU requirements, and commercial-use terms.
2. **Offline feasibility spike:** load the model on a dedicated machine; generate one bounded Three.js/Blender scene; measure peak memory, speed, and repeatability. Do not connect it to production data.
3. **Sandboxed prototype:** add the job interface, package validator, proxy render, contact sheet, and artifact manifest. Test with synthetic briefs and assets.
4. **Creative Studio integration:** add a Code-built visuals mode, revision history, preview review, and approval controls.
5. **Controlled pilot:** benchmark the three briefs above, gather producer/customer feedback, and compare full production cost to Gemini plus manual work.
6. **Commercial rollout decision:** publish only the capabilities that passed the pilot and set per-job quotas, hardware capacity, pricing, and support expectations.

## Configuration once implementation begins

Do not add a pretend `MINIMAX_M4_MODEL_PATH` today. The local path and format are unknown until MiniMax publishes the weights and usage terms. At implementation time, define private runtime settings for the model directory, checksum, runtime endpoint, GPU assignment, worker image, timeout, memory budget, and allowed renderer. Keep the default provider as Gemini until an administrator explicitly enables the validated local provider.

## References

- [MiniMax M4 product, specifications, code-to-video workflow, and FAQ](https://code.minimax.io/tools/minimax-m4)
- [MiniMax M4 research announcement and code-to-video examples](https://www.minimax.io/blog/m4)
- [Gemini API pricing and model information](https://ai.google.dev/gemini-api/docs/pricing)
