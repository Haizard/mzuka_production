# Muzuka AI Studios: Product Roadmap and Delivery Model

**Status:** Product direction and implementation plan  
**Audience:** Founder, product, engineering, production and creative teams  
**Phase 1 principle:** Muzuka staff use the AI studios to produce finished work; customers receive approved deliverables, not direct access to the studios.

## 1. Product decision: production service first

Muzuka is initially a managed creative-production company, not a self-service AI application. The AI studios are internal tools used by authorized staff to turn a customer brief, gallery assets and creative direction into a polished final product.

Customers should receive:

- A brief, booking and approval experience.
- Watermarked previews or review versions when appropriate.
- Approved photos, videos, films and campaign assets through the protected gallery and delivery flow.
- Clear revision and approval communication.

Customers should not receive, in this phase:

- Access to `/admin/video-editor`, `/admin/ai-film`, `/admin/ai-image` or `/admin/creative-studio`.
- Direct prompt, model, seed, provider, generation-history or worker-queue controls.
- Raw AI generations, unfinished shots, internal notes or production cost data.
- A public API or an unrestricted “generate for yourself” workspace.

This keeps the customer promise simple: **Muzuka delivers an outcome, with a human creative team accountable for the result.** It also protects production quality, provider credentials, margins, client media and the brand while the workflows mature.

## 2. How the product works

```text
Customer brief / booking
        ↓
Staff creates an internal studio project
        ↓
AI proposes, edits or generates production material
        ↓
Staff reviews, revises and selects the best takes
        ↓
Render + technical QC + creative QC
        ↓
Authorized approval gate
        ↓
Protected gallery / delivery package
        ↓
Customer reviews, downloads or requests a revision
```

The AI is an accelerator inside a controlled production pipeline. It is not the final decision-maker. Every output that can reach a customer must have a human owner, a review state, a source record and a delivery permission.

## 3. Current foundation

| Studio | What exists today | Main implementation anchors | Current boundary |
|---|---|---|---|
| AI Video Editor | Gallery media selection, AI planning, manual editing, timeline controls, captions/titles, colour/effects, audio finishing, render queue, QC, review and gallery approval | `src/app/admin/video-editor`, `src/lib/video-edit-worker.ts`, `src/lib/video-generation.ts` | Strong internal editor foundation, but not a complete Premiere/Resolve replacement and still dependent on worker/provider operations |
| AI Film Studio | Story bible, characters, locations, episodes, scenes, shot plans, reference images, generated shots, episode/feature assembly, subtitles, audio finishing, QC and human approval gates | `src/app/admin/ai-film`, `src/lib/ai-film-studio.ts` | A shot-based managed production workflow; continuity, acting, dialogue and performance still need human supervision |
| AI Image Studio | Gemini image generation/edit jobs, source-image selection, queued jobs, R2 output and staff gallery/library sources | `src/app/admin/ai-image`, `src/lib/ai-image-provider.ts` | The smallest studio today; needs professional retouching, reference control, batch work and stronger history/provenance |
| Creative Studio | Long-form sectioning, editor-based assembly and social campaign workflows | `src/app/admin/creative-studio` | Useful internal orchestration layer; customer-facing publishing remains a separate approval and delivery concern |

The existing gallery, approval and protected-delivery systems are strategically important: they are the customer product while the studios remain production infrastructure.

## 4. Implementation rules for every new feature

Each feature should be added across the same five layers:

1. **Staff UX:** Add the smallest useful control to the relevant admin workspace. Show status, inputs, estimated cost/time, warnings and a review state.
2. **Validated domain model:** Add a typed/Zod input and a Prisma record only when the state must survive a refresh, worker restart or audit. Never let an AI response become an unvalidated render command.
3. **Durable worker job:** Persist queued, processing, paused, cancelled, failed, completed and reviewed states. Make retries idempotent and keep provider calls out of the request lifecycle.
4. **Storage and provenance:** Store source references, provider/model, prompt version, settings, parent asset, output checksum, dimensions, duration and ownership. Keep raw generations private until explicitly selected.
5. **Review and delivery gate:** A generated asset can become a customer deliverable only after technical QC and an authorized human approval. Approval copies or links the approved asset into the existing gallery delivery model; it does not expose the studio.

## 5. Cross-studio foundation: build this first

### P0 — Reliable production operations

Add a shared `AiStudioJob` foundation, or a common job contract over the existing job tables, with:

- Idempotency keys so browser retries do not create duplicate provider jobs or charges.
- Heartbeats, stale-job recovery, retry count, exponential backoff and a visible failure reason.
- Pause, cancel, resume and safe cleanup for provider files and temporary media.
- Provider request IDs, model/version, latency, token/credit estimate and actual usage where available.
- Per-project and per-booking budgets with staff warnings before expensive work starts.
- Worker health, queue age, failed-job count and a small admin operations panel.
- Preview generation separate from final delivery render, with explicit output quality profiles.
- Audit events for who created, edited, approved, rejected, downloaded or delivered an asset.

### P0 — Permission boundary

Use server-side authorization for every studio route, action, source-media route and job-control route. The UI hiding a link is not sufficient.

Recommended access model:

| Role | Studio access | Customer delivery access |
|---|---|---|
| Founder/Admin | All projects, settings, approvals, costs and recovery controls | All authorized galleries and delivery controls |
| Producer/Editor | Assigned projects, generation, editing, review and notes | Only assigned project delivery actions |
| Client | No studio routes or raw jobs | Their own approved previews, finals, downloads and revision requests |

## 6. AI Image Studio roadmap

### Phase I — Professional image finishing

Add these capabilities in this order:

1. **Non-destructive edit history:** Each edit becomes a child asset or operation with parent asset, prompt, mask, model, settings and before/after comparison. Never overwrite the only original.
2. **Masks and targeted editing:** Brush, polygon and automatic subject masks for inpainting, object removal/replacement, background replacement, relighting and local colour changes.
3. **Reference sets:** Let staff attach a controlled set of identity, wardrobe, product, location and style references. Show which references were used and warn when the provider cannot guarantee identity.
4. **Batch variants:** Generate a controlled set of aspect ratios, crops, backgrounds and looks from one approved source. Add a contact-sheet review screen rather than forcing staff to open every output.
5. **Finishing tools:** Upscale, denoise, face/skin cleanup, colour matching, crop-safe composition, transparent PNG export and print/web output profiles.
6. **Provenance and safety:** Store generation metadata, source rights/consent flags, invisible/watermark policy and an internal “safe for delivery” checklist.

### Acceptance criteria

- An editor can compare original, edit and approved versions side by side.
- A failed or cancelled generation leaves no misleading gallery asset.
- A customer can only see the selected approved image, never the prompt or rejected variants.
- Every delivered image has a parent/source record and a reproducible production history.

## 7. AI Video Editor roadmap

### Phase I — Make the existing editor faster for staff

- Add transcript-based editing: search dialogue, remove a sentence or filler word, and create a cut from selected transcript ranges.
- Add speaker detection, silence/filler-word review and voice cleanup as reviewable suggestions.
- Add source search across speech, visual analysis, shot type and audio cues, with clear “analysis unavailable” states.
- Add generative extend, start/end-frame guidance, object/background replacement, relighting and reframing where the selected provider supports them.
- Add multi-reference and motion/performance references for transformations that need identity or movement continuity.
- Add reusable staff presets for client packages, aspect ratios, captions, safe areas, loudness and branding.
- Add a side-by-side revision comparison and a “why this changed” record for each AI revision.

### Phase II — Production workflow depth

- Use a provider adapter so Gemini, Runway, Veo, Luma or another approved provider can be selected by capability, region, price and queue health.
- Add capability checks before queueing: duration, resolution, aspect ratio, audio, reference count, source size and commercial-use constraints.
- Add proxy media and resumable uploads for long source videos.
- Add project templates for wedding films, events, interviews, music videos, social cuts and commercial packages.
- Keep FCPXML, OTIO and EDL exchange, then evaluate AAF only if a real post-production partner requires it.

### Acceptance criteria

- A staff editor can go from gallery sources to a reviewable first cut without leaving the admin product.
- A provider failure can be retried or rerouted without losing the edit plan.
- Generated or transformed clips are marked as drafts until deliberately selected and approved.
- The approved master and its derivatives retain a common parent project and delivery manifest.

## 8. AI Film Studio roadmap

### Phase I — Make continuity reviewable

- Import a script, treatment or brief and convert it into editable scene cards rather than starting only from a model-generated story.
- Add a storyboard and animatic view before expensive shot generation.
- Create a continuity graph for characters, wardrobe, props, locations, time of day, camera language and established visual facts.
- Show continuity warnings before queueing a shot: missing reference, changed costume, impossible location, inconsistent age or conflicting scene fact.
- Support multiple takes per shot, partial regeneration and “keep this performance / change only the background” revisions.
- Add director notes, timecoded comments, shot assignments and approval status per scene and shot.

### Phase II — Finish films as deliverables

- Add approved voice and dialogue workflows, pronunciation notes, lip-sync review and rights/consent records.
- Add music, ambience and effects bins with cue sheets, loudness targets and delivery versions.
- Generate subtitles from script plus reviewed transcription; never treat model timing as final without review.
- Create delivery packages for feature, episode, trailer, teaser, vertical social cut and caption sidecars.
- Add a final QC checklist covering continuity, black frames, freezes, audio peaks, loudness, subtitle timing, title safety and export integrity.

### Acceptance criteria

- A producer can see why a shot is queued, what it depends on and which facts it must preserve.
- Episode and feature assembly accept only approved inputs.
- A rejected shot can be regenerated without invalidating approved neighbouring shots.
- The final customer package contains only approved masters and intentionally selected derivatives.

## 9. Staff workflow and customer delivery

The customer experience should be built around delivery outcomes:

- **Brief:** staff captures the customer goal, references, rights and required formats.
- **Production:** studio work happens in private project space with internal notes and cost controls.
- **Review:** staff reviews technical QC and creative quality; the customer may receive a controlled preview when the producer chooses.
- **Revision:** customer feedback becomes a tracked revision request, not direct access to prompts or workers.
- **Approval:** an authorized staff member approves the final asset or package.
- **Delivery:** the existing gallery controls visibility, downloads, expiry, payment gates and access logs.

Useful future customer features are therefore review features, not studio features: comments on a preview, approve/reject buttons, revision requests, favourite selections, delivery-format choices and clear download history.

## 10. Competitive direction

Products such as Runway, Google Flow/Veo, Adobe Firefly/Premiere, CapCut, Midjourney and Luma demonstrate the market expectation for references, timeline editing, transcript workflows, generative modification, camera controls, batch variants and rapid social formats. Muzuka does not need to copy their entire consumer interfaces.

The defensible position is a **private AI production studio for premium finished work**:

- Human creative accountability instead of raw generation volume.
- Customer-owned context: bookings, gallery assets, preferences, approvals and delivery history.
- Repeatable production packages and brand consistency.
- Strong provenance, privacy, rights and approval controls.
- One team that can deliver photography, edited video, films and social derivatives from the same project.

The practical implication is to prioritize reliability, review, continuity, finishing quality and delivery operations before opening any self-service generation product.

## 11. Delivery sequence

### Next 30 days — Production reliability

- Shared job status contract, idempotency, retries, stale-job recovery and worker health.
- Server-side role checks and audit events across all studio routes.
- Unified asset provenance and private/raw versus approved/deliverable states.
- Image edit history, compare view and basic masks.

### Days 31–90 — Staff productivity

- Image references, batch variants and finishing profiles.
- Video transcript search/editing, reusable presets and revision comparison.
- Film script import, storyboard/animatic and continuity facts.
- Customer review comments and revision requests connected to gallery assets.

### Months 4–6 — Quality and scale

- Provider capability adapter and fallback routing.
- Proxy media, resumable uploads and cost/budget reporting.
- Film takes, partial regeneration, audio/voice review and delivery packages.
- Automated regression fixtures for representative image, video and film projects.

### Later, only after the managed service is reliable

- Limited client-facing creative controls, if customer research proves they improve the service.
- Public API, self-service plans or marketplace features only after security, rights, cost controls and support operations are ready.

## 12. Definition of done for this phase

This phase is successful when Muzuka can accept a customer brief, produce a high-quality finished asset with internal AI assistance, pass human and technical review, deliver it through a protected gallery, and reproduce the production history if the customer requests a revision.

It is **not** a requirement for this phase that customers can operate any AI studio directly.

## References

The roadmap is informed by current capabilities documented by [Runway](https://help.runwayml.com/hc/en-us/articles/24188795527059-Creating-with-Gen-4), [Google Flow and Veo](https://blog.google/technology/ai/google-flow-veo-ai-filmmaking-tool/), [Adobe Firefly](https://www.adobe.com/products/firefly/features/ai-video-editor.html), [CapCut](https://www.capcut.com/tools/ai-video-generator), [Midjourney](https://docs.midjourney.com/hc/en-us/articles/391933599351-Actions-Editor) and [Luma Ray3 Modify](https://lumalabs.ai/ray3-modify).
