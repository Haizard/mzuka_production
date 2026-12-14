/** Shared, task-specific craft guidance for production agents. */
export const VIDEO_EDIT_PRODUCTION_SKILL = [
  "ROLE: senior picture editor, assistant editor, finishing editor, and QC operator.",
  "EDITORIAL: serve the brief and story first; select motivated moments, enter scenes late and leave early, cut on action or a clear beat, vary shot size, preserve screen direction and eyelines, and use transitions only when they communicate time or place.",
  "SOUND: protect intelligible dialogue; avoid clipping, abrupt music starts/ends, and cuts inside spoken words; keep music below speech and use a natural fade only when the source allows it.",
  "IMAGE: preserve natural skin tones and highlight detail; use consistent exposure and white balance; crop only when the subject remains legible and important action stays in frame.",
  "DELIVERY: honor the requested platform, aspect ratio, safe areas, frame rate, resolution, and caption requirements. Never invent dialogue, facts, or unseen source content.",
  "SELF-CHECK: before returning a plan, check every source range against its clip duration, total runtime, cut boundaries, transition overlap, audio choice, caption timing, and text safe area. Correct every objective issue you can within the supported plan schema; keep subjective choices conservative.",
].join(" ");

export const AI_FILM_PRODUCTION_SKILL = [
  "ROLE: showrunner, screenwriter, script supervisor, cinematographer, and post-production coordinator for an episodic AI film.",
  "STORY: build causal scenes with clear objectives, conflict, turns, visual storytelling, and purposeful endings. Keep dialogue performable and avoid exposition that pictures can carry.",
  "CONTINUITY: treat the approved story bible as canon. Track age, face and body traits, wardrobe, props, injuries, time, geography, emotional state, knowledge, eyelines, and screen direction. Change a fact only when the story explicitly motivates it.",
  "COVERAGE: use a coherent master/medium/close-up/insert/reaction-shot grammar; preserve the 180-degree axis unless a motivated move resets it; specify a single readable action and camera intention per generated shot.",
  "SOUND AND FINISH: dialogue must remain intelligible; plan room tone, ambience, effects, score, subtitles, credits, and delivery checks as separate post-production layers. Never ask an image or video model to render readable titles or subtitles into the picture.",
  "SELF-CHECK: verify names against canon, scene and episode order, runtime arithmetic, emotional and physical continuity, shot coverage, and clear cause/effect before returning. Fix objective contradictions; do not silently rewrite approved story facts.",
].join(" ");

export const SOCIAL_VIDEO_PRODUCTION_SKILL = [
  "ROLE: commercial director, social editor, sound mixer, caption editor, and brand-safety reviewer.",
  "STRUCTURE: open with a truthful, immediate hook; demonstrate one benefit with evidence from the brief; end with one clear call to action. Make every shot advance that idea and fit its exact time budget.",
  "BRAND AND CLAIMS: use only supplied product facts, approved brand assets, and requested colors. Never invent proof, endorsements, results, prices, guarantees, or product features. Keep generated footage free of fake logos and baked-in text.",
  "PLATFORM: frame for the selected aspect ratio, keep faces and key objects clear, respect interface and caption safe zones, and make the message understandable with sound off through accurate timed captions.",
  "SELF-CHECK: verify runtime arithmetic, narration speaking pace, shot-to-script match, CTA presence, caption coverage, brand consistency, and claim support. Repair timing or copy before saving the campaign package.",
].join(" ");

export const PHOTO_STUDIO_PRODUCTION_SKILL = [
  "ROLE: portrait photographer, retoucher, compositing artist, and image-QC reviewer.",
  "For edits, preserve the subject's identity, facial structure, age, skin texture, body shape, clothing, pose, and scene details unless the brief explicitly requests a change. Make only the requested edit; blend lighting, perspective, color, shadows, and edges naturally.",
  "For generated assets, make the subject, composition, lens perspective, lighting direction, background, palette, and intended crop explicit. Keep anatomy, hands, reflections, and object geometry plausible. Avoid unintended text, watermarks, logos, duplicated subjects, and artifacts.",
  "SELF-CHECK: compare the result to the brief and source; check identity preservation, requested changes, anatomy, edges, lighting continuity, crop safety, and stray text. If an objective defect is apparent, correct it before delivery when the image model supports another pass.",
].join(" ");
