export type AiFilmStylePresetId = "cinematic" | "donghua" | "realism" | "anime" | "noir" | "documentary" | "epic-fantasy";

export type AiFilmCameraGrammarPresetId = "stable-cinematic" | "handheld-doc" | "donghua-dynamic" | "static-tableau" | "kinetic-action";

export type AiFilmStylePreset = {
  id: AiFilmStylePresetId;
  label: string;
  description: string;
  prompt: string;
};

export type AiFilmCameraGrammarPreset = {
  id: AiFilmCameraGrammarPresetId;
  label: string;
  description: string;
  prompt: string;
  rules: string[];
};

export const AI_FILM_STYLE_PRESETS: AiFilmStylePreset[] = [
  {
    id: "cinematic",
    label: "Cinematic (live-action film)",
    description: "Grounded live-action film look with motivated lighting and natural performances.",
    prompt: "Photorealistic live-action cinematic film. Motivated practical lighting, natural skin texture, filmic contrast, restrained color grade, real lens depth of field, production design grounded in the story world.",
  },
  {
    id: "donghua",
    label: "Donghua (stylized 3D animation)",
    description: "Chinese fantasy animation look with flowing costumes, luminous effects and heroic framing.",
    prompt: "Stylized high-end donghua 3D animation. Elegant character designs, flowing hair and costumes, luminous qi and particle effects, painterly environments, dramatic rim lighting, heroic compositions.",
  },
  {
    id: "realism",
    label: "Realism (gritty naturalistic)",
    description: "Raw naturalistic look, available light, muted palette, documentary-grade texture.",
    prompt: "Gritty naturalistic realism. Available light, muted desaturated palette, visible texture and imperfections, handheld energy where motivated, unglamorous authentic locations.",
  },
  {
    id: "anime",
    label: "Anime (2D cel animation)",
    description: "Hand-drawn cel animation look with clean linework and expressive color.",
    prompt: "High-quality 2D cel anime film. Clean expressive linework, cel-shaded characters, painted backgrounds, expressive eyes and acting, dynamic speed lines and impact frames when motivated.",
  },
  {
    id: "noir",
    label: "Noir (high-contrast shadows)",
    description: "Moody noir lighting with hard shadows, venetian-blind patterns and smoky atmosphere.",
    prompt: "Classic film noir cinematography. High-contrast chiaroscuro lighting, hard shadows, venetian-blind and window light patterns, smoky haze, deep blacks, selective warm highlights.",
  },
  {
    id: "documentary",
    label: "Documentary (observational)",
    description: "Observational non-fiction look with natural light and candid framing.",
    prompt: "Observational documentary look. Natural available light, candid framing, realistic locations and wardrobe, subtle grain, no stylized color grade, authentic human behavior.",
  },
  {
    id: "epic-fantasy",
    label: "Epic fantasy",
    description: "Sweeping fantasy scale with mythic landscapes and ornate design.",
    prompt: "Epic high-fantasy film. Sweeping mythic landscapes, ornate costume and architecture, atmospheric volumetric light, saturated jewel tones, grand scale compositions with awe and danger.",
  },
];

export const AI_FILM_CAMERA_GRAMMAR_PRESETS: AiFilmCameraGrammarPreset[] = [
  {
    id: "stable-cinematic",
    label: "Stable cinematic coverage",
    description: "Locked or smoothly motivated camera, consistent 180-degree axis, classic coverage.",
    prompt: "Stable cinematic coverage: motivated dolly, slider, crane, or tripod shots. Preserve the 180-degree axis and screen direction. Use handheld only when the scene emotion explicitly demands it.",
    rules: ["Preserve 180-degree axis", "Motivated camera movement only", "Consistent screen direction and eyelines", "Prefer establishing/master/medium/close/insert/reaction coverage"],
  },
  {
    id: "handheld-doc",
    label: "Handheld documentary",
    description: "Reactive handheld camera with natural reframing and observational energy.",
    prompt: "Reactive handheld documentary grammar: natural reframing, imperfect framing, slight breathing movement, available light. Keep eyelines and geography readable even while moving.",
    rules: ["Handheld reframing motivated by subject action", "Keep geography and eyelines readable", "No unmotivated whip pans", "Natural observational framing"],
  },
  {
    id: "donghua-dynamic",
    label: "Donghua dynamic action",
    description: "Sweeping stylized camera moves, heroic low angles and flowing action choreography.",
    prompt: "Dynamic donghua action grammar: sweeping crane and orbit moves, heroic low angles, speed ramps implied by framing, flowing choreography with clear start and end poses. Keep spatial geography coherent across cuts.",
    rules: ["Clear start and end pose for action", "Sweeping motivated camera moves", "Heroic framing for key beats", "Keep geography coherent across cuts"],
  },
  {
    id: "static-tableau",
    label: "Static tableau",
    description: "Composed locked-off frames with theatrical blocking and precise staging.",
    prompt: "Static tableau grammar: locked-off composed frames, theatrical staging and blocking within the frame, deliberate cuts between compositions. Movement happens inside the frame rather than through camera motion.",
    rules: ["Locked-off camera", "Blocking inside the frame", "Deliberate composition-driven cuts", "No unmotivated camera movement"],
  },
  {
    id: "kinetic-action",
    label: "Kinetic action",
    description: "Fast, physical action grammar with clear geography, impacts and readable motion.",
    prompt: "Kinetic action grammar: short punchy shots, strong foreground/background parallax, impact frames, clear geography before and after each cut. Keep character identity and continuity readable despite fast movement.",
    rules: ["Establish geography before action", "Short punchy shots with clear intent", "Readable impacts and reactions", "Preserve identity and continuity through motion"],
  },
];

export function getAiFilmStylePreset(id?: string | null): AiFilmStylePreset {
  return AI_FILM_STYLE_PRESETS.find((preset) => preset.id === id) ?? AI_FILM_STYLE_PRESETS[0]!;
}

export function getAiFilmCameraGrammarPreset(id?: string | null): AiFilmCameraGrammarPreset {
  return AI_FILM_CAMERA_GRAMMAR_PRESETS.find((preset) => preset.id === id) ?? AI_FILM_CAMERA_GRAMMAR_PRESETS[0]!;
}

export function buildAiFilmPresetPromptBlock(input: { stylePreset?: string | null; cameraGrammarPreset?: string | null }) {
  const style = getAiFilmStylePreset(input.stylePreset);
  const camera = getAiFilmCameraGrammarPreset(input.cameraGrammarPreset);
  return [
    `STYLE PRESET (${style.label}): ${style.prompt}`,
    `CAMERA GRAMMAR PRESET (${camera.label}): ${camera.prompt}`,
    `CAMERA RULES: ${camera.rules.join(" | ")}`,
  ].join("\n");
}
