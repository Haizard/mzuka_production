import { z } from "zod";
import { VIDEO_LOG_MODES, getLogConversionCurvePoints } from "@/lib/video-log-conversion";
import {
  VideoLensCorrectionSchema,
  VideoStabilizeSchema,
  buildLensAspectFilter,
  buildLensCorrectionFilter,
  getLensCorrectionWarnings,
  getStabilizeWarnings,
  isStabilizeActive,
  resolveLensCorrection,
  shouldStabilizeSegment,
  type VideoLensCorrection,
} from "@/lib/video-edit-lens";
import { reframeFillFilter } from "@/lib/video-edit-reframe";
import {
  VideoDeEsserSettingsSchema,
  VideoDeReverbSchema,
  VideoLoudnessTargetSchema,
  VideoNoisePrintSchema,
  VideoVoiceIsolationSchema,
  buildAudioChainFilters,
  buildLoudnormFilter,
  resolveLoudnessTarget,
  type AudioModelPaths,
} from "@/lib/video-edit-dialogue";
import {
  BrandKitImageOverlaySchema,
  BrandKitSnapshotSchema,
} from "@/lib/brand-kits";
import {
  VIDEO_CAPTION_DELIVERY_MODES,
  getExportPreset,
  resolvePresetEncodeArgs,
  validateExportPresetForPlan,
} from "@/lib/video-export-presets";

/** Title/caption font: the three built-ins or a kit font id such as `kit:display-1`. */
export const VIDEO_EDIT_FONT_FAMILY_PATTERN = /^(sans|serif|mono|kit:[a-z0-9-]+)$/;
import {
  VideoEditFreezeFrameSchema,
  VideoEditSpeedCurveSchema,
  buildAtempoChainFilter,
  shouldKeepAudioNatural,
  buildSpeedCurveSetptsFilter,
  curveHasSlowMotion,
  getSegmentOutputDuration,
  getSourceTimeForOutputTime,
  getSpeedCurvePieces,
  validateSpeedTiming,
  type VideoEditSpeedCurve,
  type VideoEditSpeedTiming,
} from "@/lib/video-edit-speed";

export { getSegmentOutputDuration } from "@/lib/video-edit-speed";

export const MAX_VIDEO_EDIT_DURATION_SECONDS = 60 * 60;

export const VIDEO_EDIT_TRANSITIONS = [
  "cut",
  "fade",
  "dissolve",
  "fadeblack",
  "fadewhite",
  "wipeleft",
  "wiperight",
  "wipeup",
  "wipedown",
  "slideleft",
  "slideright",
  "slideup",
  "slidedown",
  "circleopen",
  "circleclose",
  "zoomin",
  "smoothleft",
  "smoothright",
  "smoothup",
  "smoothdown",
  "diagtl",
  "diagtr",
  "diagbl",
  "diagbr",
  "hlslice",
  "hrslice",
  "vuslice",
  "vdslice",
  "pixelize",
  "radial",
  "hblur",
  "squeezeh",
  "squeezev",
  "fadegrays",
  "distance",
  "coverleft",
  "coverright",
  "coverup",
  "coverdown",
  "revealleft",
  "revealright",
  "revealup",
  "revealdown",
  "wipetl",
  "wipetr",
  "wipebl",
  "wipebr",
] as const;

export type VideoEditTransition = (typeof VIDEO_EDIT_TRANSITIONS)[number];

export const VIDEO_EDIT_TRANSITION_OPTIONS: ReadonlyArray<{
  value: VideoEditTransition;
  label: string;
}> = [
  { value: "cut", label: "Hard cut" },
  { value: "fade", label: "Fade" },
  { value: "dissolve", label: "Dissolve" },
  { value: "fadeblack", label: "Dip to black" },
  { value: "fadewhite", label: "Dip to white" },
  { value: "wipeleft", label: "Wipe left" },
  { value: "wiperight", label: "Wipe right" },
  { value: "wipeup", label: "Wipe up" },
  { value: "wipedown", label: "Wipe down" },
  { value: "slideleft", label: "Slide left" },
  { value: "slideright", label: "Slide right" },
  { value: "slideup", label: "Slide up" },
  { value: "slidedown", label: "Slide down" },
  { value: "circleopen", label: "Circle open" },
  { value: "circleclose", label: "Circle close" },
  { value: "zoomin", label: "Zoom in" },
  { value: "smoothleft", label: "Smooth wipe left" },
  { value: "smoothright", label: "Smooth wipe right" },
  { value: "smoothup", label: "Smooth wipe up" },
  { value: "smoothdown", label: "Smooth wipe down" },
  { value: "diagtl", label: "Diagonal top left" },
  { value: "diagtr", label: "Diagonal top right" },
  { value: "diagbl", label: "Diagonal bottom left" },
  { value: "diagbr", label: "Diagonal bottom right" },
  { value: "hlslice", label: "Horizontal slice left" },
  { value: "hrslice", label: "Horizontal slice right" },
  { value: "vuslice", label: "Vertical slice up" },
  { value: "vdslice", label: "Vertical slice down" },
  { value: "pixelize", label: "Pixelize" },
  { value: "radial", label: "Radial" },
  { value: "hblur", label: "Horizontal blur" },
  { value: "squeezeh", label: "Squeeze horizontal" },
  { value: "squeezev", label: "Squeeze vertical" },
  { value: "fadegrays", label: "Fade through gray" },
  { value: "distance", label: "Distance" },
  { value: "coverleft", label: "Cover left" },
  { value: "coverright", label: "Cover right" },
  { value: "coverup", label: "Cover up" },
  { value: "coverdown", label: "Cover down" },
  { value: "revealleft", label: "Reveal left" },
  { value: "revealright", label: "Reveal right" },
  { value: "revealup", label: "Reveal up" },
  { value: "revealdown", label: "Reveal down" },
  { value: "wipetl", label: "Wipe top left" },
  { value: "wipetr", label: "Wipe top right" },
  { value: "wipebl", label: "Wipe bottom left" },
  { value: "wipebr", label: "Wipe bottom right" },
];

export const VIDEO_EDIT_EFFECTS = [
  "none",
  "mono",
  "vintage",
  "sharpen",
  "soft-focus",
  "grain",
  "blur",
  "blur-heavy",
  "dream",
  "glow",
  "sepia",
  "cool",
  "warm",
  "vivid",
  "muted",
  "high-contrast",
  "inverted",
  "posterize",
  "chromatic",
  "old-film",
  "denoise",
  "night-vision",
  "silhouette",
  "frosted",
  "brightness-boost",
  "brightness-drop",
  "contrast-boost",
  "low-contrast",
  "saturation-boost",
  "desaturate",
  "hue-shift",
  "hue-rotate",
  "warm-gold",
  "cool-blue",
  "teal-orange",
  "bleach-bypass",
  "cross-process",
  "lomo",
  "kodachrome",
  "fuji",
  "portra",
  "cinematic",
  "filmic",
  "hdr-pop",
  "flat-log",
  "dehaze",
  "clarity",
  "gaussian-blur",
  "box-blur",
  "motion-blur",
  "radial-blur",
  "zoom-blur",
  "sharpen-strong",
  "unsharp-mask",
  "edge-sharpen",
  "soft-glow",
  "bloom",
  "film-grain-heavy",
  "film-grain-fine",
  "noise-reduction",
  "static-noise",
  "tv-noise",
  "vhs-noise",
  "vhs",
  "vhs-tracking",
  "retro-8bit",
  "pixelate",
  "crt",
  "scanlines",
  "glitch",
  "datamosh",
  "pencil-sketch",
  "charcoal",
  "watercolor",
  "oil-paint",
  "cartoon",
  "pop-art",
  "halftone",
  "duotone",
  "tritone",
  "solarize",
  "fisheye",
  "barrel",
  "pincushion",
  "lens-distortion",
  "wave",
  "ripple",
  "vignette-strong",
  "light-leak",
  "lens-flare",
  "god-rays",
  "backlight",
  "spotlight",
  "emboss",
  "edge-detect",
  "threshold",
  "invert-partial",
  "mirror",
  "kaleidoscope",
  "colortemperature-warm",
  "colortemperature-cool",
  "colorcontrast-boost",
  "colorcorrect-neutral",
  "colorize-tint",
  "colorhold-accent",
  "chromakey-green",
  "solarize-partial",
  "minterpolate-smooth",
  "tblend-ghost",
  "tmix-trail",
] as const;

/** Keep AI-proposed source ranges inside the measured clips and effect catalogue. */
export function sanitizeAiVideoEditSegments(input: unknown, clipDurations: number[]) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const plan = input as Record<string, unknown>;
  if (!Array.isArray(plan.segments)) return;

  for (const value of plan.segments) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const segment = value as Record<string, unknown>;
    const clipNumber = segment.clipNumber;
    if (Number.isInteger(clipNumber) && typeof clipNumber === "number" && clipNumber >= 1) {
      const duration = clipDurations[clipNumber - 1];
      if (typeof duration === "number" && Number.isFinite(duration) && duration >= 0.5
        && typeof segment.startSeconds === "number" && Number.isFinite(segment.startSeconds)
        && typeof segment.endSeconds === "number" && Number.isFinite(segment.endSeconds)) {
        const start = Math.min(Math.max(0, segment.startSeconds), duration - 0.5);
        segment.startSeconds = start;
        segment.endSeconds = Math.min(duration, Math.max(start + 0.5, segment.endSeconds));
      }
    }

    if (typeof segment.effect === "string") {
      if (segment.effect === "vignette") segment.effect = "vignette-strong";
      else if (!(VIDEO_EDIT_EFFECTS as readonly string[]).includes(segment.effect)) delete segment.effect;
    }
  }
}

export type VideoEditEffect = (typeof VIDEO_EDIT_EFFECTS)[number];

export const VIDEO_EFFECT_OPTIONS: ReadonlyArray<{ value: VideoEditEffect; label: string }> = [
  { value: "none", label: "None" },
  { value: "mono", label: "Black and white" },
  { value: "vintage", label: "Vintage film" },
  { value: "sharpen", label: "Sharpen" },
  { value: "soft-focus", label: "Soft focus" },
  { value: "grain", label: "Film grain" },
  { value: "blur", label: "Blur" },
  { value: "blur-heavy", label: "Heavy blur" },
  { value: "dream", label: "Dream" },
  { value: "glow", label: "Glow" },
  { value: "sepia", label: "Sepia" },
  { value: "cool", label: "Cool tint" },
  { value: "warm", label: "Warm tint" },
  { value: "vivid", label: "Vivid" },
  { value: "muted", label: "Muted" },
  { value: "high-contrast", label: "High contrast" },
  { value: "inverted", label: "Inverted" },
  { value: "posterize", label: "Posterize" },
  { value: "chromatic", label: "Chromatic aberration" },
  { value: "old-film", label: "Old film" },
  { value: "denoise", label: "Denoise" },
  { value: "night-vision", label: "Night vision" },
  { value: "silhouette", label: "Silhouette" },
  { value: "frosted", label: "Frosted glass" },
  { value: "brightness-boost", label: "Brightness boost" },
  { value: "brightness-drop", label: "Brightness drop" },
  { value: "contrast-boost", label: "Contrast boost" },
  { value: "low-contrast", label: "Low contrast" },
  { value: "saturation-boost", label: "Saturation boost" },
  { value: "desaturate", label: "Desaturate" },
  { value: "hue-shift", label: "Hue shift" },
  { value: "hue-rotate", label: "Hue rotate" },
  { value: "warm-gold", label: "Warm gold" },
  { value: "cool-blue", label: "Cool blue" },
  { value: "teal-orange", label: "Teal and orange" },
  { value: "bleach-bypass", label: "Bleach bypass" },
  { value: "cross-process", label: "Cross process" },
  { value: "lomo", label: "Lomo" },
  { value: "kodachrome", label: "Kodachrome" },
  { value: "fuji", label: "Fuji" },
  { value: "portra", label: "Portra" },
  { value: "cinematic", label: "Cinematic" },
  { value: "filmic", label: "Filmic" },
  { value: "hdr-pop", label: "HDR pop" },
  { value: "flat-log", label: "Flat log" },
  { value: "dehaze", label: "Dehaze" },
  { value: "clarity", label: "Clarity" },
  { value: "gaussian-blur", label: "Gaussian blur" },
  { value: "box-blur", label: "Box blur" },
  { value: "motion-blur", label: "Motion blur" },
  { value: "radial-blur", label: "Radial blur" },
  { value: "zoom-blur", label: "Zoom blur" },
  { value: "sharpen-strong", label: "Strong sharpen" },
  { value: "unsharp-mask", label: "Unsharp mask" },
  { value: "edge-sharpen", label: "Edge sharpen" },
  { value: "soft-glow", label: "Soft glow" },
  { value: "bloom", label: "Bloom" },
  { value: "film-grain-heavy", label: "Heavy film grain" },
  { value: "film-grain-fine", label: "Fine film grain" },
  { value: "noise-reduction", label: "Noise reduction" },
  { value: "static-noise", label: "Static noise" },
  { value: "tv-noise", label: "TV noise" },
  { value: "vhs-noise", label: "VHS noise" },
  { value: "vhs", label: "VHS" },
  { value: "vhs-tracking", label: "VHS tracking" },
  { value: "retro-8bit", label: "Retro 8-bit" },
  { value: "pixelate", label: "Pixelate" },
  { value: "crt", label: "CRT" },
  { value: "scanlines", label: "Scanlines" },
  { value: "glitch", label: "Glitch" },
  { value: "datamosh", label: "Datamosh" },
  { value: "pencil-sketch", label: "Pencil sketch" },
  { value: "charcoal", label: "Charcoal" },
  { value: "watercolor", label: "Watercolor" },
  { value: "oil-paint", label: "Oil paint" },
  { value: "cartoon", label: "Cartoon" },
  { value: "pop-art", label: "Pop art" },
  { value: "halftone", label: "Halftone" },
  { value: "duotone", label: "Duotone" },
  { value: "tritone", label: "Tritone" },
  { value: "solarize", label: "Solarize" },
  { value: "fisheye", label: "Fisheye" },
  { value: "barrel", label: "Barrel distortion" },
  { value: "pincushion", label: "Pincushion" },
  { value: "lens-distortion", label: "Lens distortion" },
  { value: "wave", label: "Wave" },
  { value: "ripple", label: "Ripple" },
  { value: "vignette-strong", label: "Strong vignette" },
  { value: "light-leak", label: "Light leak" },
  { value: "lens-flare", label: "Lens flare" },
  { value: "god-rays", label: "God rays" },
  { value: "backlight", label: "Backlight" },
  { value: "spotlight", label: "Spotlight" },
  { value: "emboss", label: "Emboss" },
  { value: "edge-detect", label: "Edge detect" },
  { value: "threshold", label: "Threshold" },
  { value: "invert-partial", label: "Partial invert" },
  { value: "mirror", label: "Mirror" },
  { value: "kaleidoscope", label: "Kaleidoscope" },
  { value: "colortemperature-warm", label: "Color temperature warm" },
  { value: "colortemperature-cool", label: "Color temperature cool" },
  { value: "colorcontrast-boost", label: "Color contrast boost" },
  { value: "colorcorrect-neutral", label: "Color correct neutral" },
  { value: "colorize-tint", label: "Colorize tint" },
  { value: "colorhold-accent", label: "Color hold accent" },
  { value: "chromakey-green", label: "Chromakey green" },
  { value: "solarize-partial", label: "Solarize partial" },
  { value: "minterpolate-smooth", label: "Motion interpolate smooth" },
  { value: "tblend-ghost", label: "Frame blend ghost" },
  { value: "tmix-trail", label: "Frame mix trail" },
];

const EFFECT_FILTERS: Record<Exclude<VideoEditEffect, "none">, (intensity: number) => string> = {
  mono: () => "hue=s=0",
  vintage: () => "curves=preset=vintage",
  sharpen: (intensity) => `unsharp=5:5:${(0.4 + intensity * 0.9).toFixed(2)}:3:3:0.4`,
  "soft-focus": (intensity) => `gblur=sigma=${(0.8 + intensity * 3.2).toFixed(2)}`,
  grain: (intensity) => `noise=alls=${Math.round(4 + intensity * 20)}:allf=t+u`,
  blur: (intensity) => `gblur=sigma=${(1.5 + intensity * 5).toFixed(2)}`,
  "blur-heavy": (intensity) => `gblur=sigma=${(5 + intensity * 10).toFixed(2)}`,
  dream: (intensity) =>
    `gblur=sigma=${(1 + intensity * 3).toFixed(2)},eq=saturation=1.1:contrast=0.95`,
  glow: (intensity) => `unsharp=9:9:${(0.6 + intensity * 1.4).toFixed(2)}:9:9:0`,
  sepia: () =>
    "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131",
  cool: (intensity) => `colorbalance=bs=${(0.08 + intensity * 0.2).toFixed(3)}:bm=0.04`,
  warm: (intensity) => `colorbalance=rs=${(0.08 + intensity * 0.2).toFixed(3)}:rm=0.04`,
  vivid: (intensity) => `vibrance=intensity=${(0.15 + intensity * 0.5).toFixed(2)}`,
  muted: (intensity) => `eq=saturation=${(1 - intensity * 0.5).toFixed(2)}:contrast=1.05`,
  "high-contrast": (intensity) => `eq=contrast=${(1 + intensity * 0.5).toFixed(2)}`,
  inverted: () => "negate",
  posterize: (intensity) => {
    const step = Math.max(4, Math.round(32 - intensity * 24));
    return `lutrgb=r='round(val/${step})*${step}':g='round(val/${step})*${step}':b='round(val/${step})*${step}'`;
  },
  chromatic: (intensity) => {
    const shift = Math.round(1 + intensity * 7);
    return `rgbashift=rh=${shift}:bh=-${shift}`;
  },
  "old-film": (intensity) =>
    `curves=preset=vintage,noise=alls=${Math.round(5 + intensity * 15)}:allf=t`,
  denoise: (intensity) =>
    `hqdn3d=${(0.5 + intensity * 3).toFixed(2)}:${(0.5 + intensity * 2).toFixed(2)}:` +
    `${(intensity * 4).toFixed(2)}:${(intensity * 4).toFixed(2)}`,
  "night-vision": (intensity) =>
    `hue=s=0,colorbalance=gs=${(0.25 + intensity * 0.45).toFixed(2)}:gm=0.25,eq=brightness=0.04`,
  silhouette: (intensity) =>
    `eq=brightness=${(-0.15 - intensity * 0.15).toFixed(2)}:contrast=${(1.2 + intensity * 0.5).toFixed(2)}`,
  frosted: (intensity) =>
    `gblur=sigma=${(0.6 + intensity * 2).toFixed(2)},unsharp=5:5:0.6,eq=brightness=0.05`,
  "brightness-boost": (intensity) => `eq=brightness=${(0.05 + intensity * 0.3).toFixed(3)}`,
  "brightness-drop": (intensity) => `eq=brightness=${(-(0.05 + intensity * 0.3)).toFixed(3)}`,
  "contrast-boost": (intensity) => `eq=contrast=${(1 + intensity * 0.9).toFixed(3)}`,
  "low-contrast": (intensity) => `eq=contrast=${(1 - intensity * 0.5).toFixed(3)}`,
  "saturation-boost": (intensity) => `eq=saturation=${(1 + intensity * 0.9).toFixed(3)}`,
  desaturate: (intensity) => `eq=saturation=${(1 - intensity * 0.95).toFixed(3)}`,
  "hue-shift": (intensity) => `hue=h=${(intensity * 180).toFixed(1)}`,
  "hue-rotate": (intensity) => `hue=h=${(intensity * 360).toFixed(1)}`,
  "warm-gold": (intensity) => `colorbalance=rs=${(0.1 + intensity * 0.2).toFixed(3)}:rm=0.05,eq=saturation=${(1 + intensity * 0.15).toFixed(3)}`,
  "cool-blue": (intensity) => `colorbalance=bs=${(0.1 + intensity * 0.2).toFixed(3)}:bm=0.05,eq=saturation=${(1 + intensity * 0.1).toFixed(3)}`,
  "teal-orange": (intensity) => `colorbalance=rs=${(0.12 + intensity * 0.15).toFixed(3)}:bs=${(-(0.12 + intensity * 0.15)).toFixed(3)}:rm=0.04:bm=-0.04`,
  "bleach-bypass": (intensity) => `eq=contrast=${(1 + intensity * 0.25).toFixed(3)}:saturation=${(1 - intensity * 0.45).toFixed(3)}:brightness=${(-(intensity * 0.05)).toFixed(3)}`,
  "cross-process": (intensity) => `colorbalance=rs=${(0.08 + intensity * 0.12).toFixed(3)}:bs=${(-(0.06 + intensity * 0.1)).toFixed(3)},vibrance=intensity=${(0.1 + intensity * 0.3).toFixed(3)}`,
  lomo: (intensity) => `eq=saturation=${(1 + intensity * 0.35).toFixed(3)}:contrast=${(1 + intensity * 0.25).toFixed(3)},vignette=PI/${(3.5 - intensity).toFixed(2)}`,
  kodachrome: (intensity) => `colorbalance=rs=${(0.05 + intensity * 0.1).toFixed(3)}:gs=${(-(intensity * 0.03)).toFixed(3)}:bs=${(-(0.08 + intensity * 0.12)).toFixed(3)},eq=saturation=${(1 + intensity * 0.2).toFixed(3)}:contrast=${(1 + intensity * 0.1).toFixed(3)}`,
  fuji: (intensity) => `colorbalance=gs=${(0.04 + intensity * 0.08).toFixed(3)}:bs=${(0.06 + intensity * 0.1).toFixed(3)},eq=saturation=${(0.85 + intensity * 0.1).toFixed(3)}:contrast=${(0.95 + intensity * 0.05).toFixed(3)}`,
  portra: (intensity) => `colorbalance=rs=${(0.06 + intensity * 0.1).toFixed(3)}:gs=${(0.02 + intensity * 0.04).toFixed(3)}:bs=${(-(0.04 + intensity * 0.06)).toFixed(3)},eq=saturation=${(1 + intensity * 0.1).toFixed(3)}:contrast=${(0.9 + intensity * 0.1).toFixed(3)}`,
  cinematic: (intensity) => `eq=contrast=${(1 + intensity * 0.15).toFixed(3)}:saturation=${(0.85 + intensity * 0.1).toFixed(3)}:brightness=${(-(0.03 + intensity * 0.05)).toFixed(3)},colorbalance=bs=${(0.04 + intensity * 0.06).toFixed(3)}`,
  filmic: (intensity) => `curves=master='0/0 0.25/${(0.2 + intensity * 0.05).toFixed(3)} 0.75/${(0.8 - intensity * 0.05).toFixed(3)} 1/1',eq=saturation=${(0.9 + intensity * 0.1).toFixed(3)}`,
  "hdr-pop": (intensity) => `eq=contrast=${(1.2 + intensity * 0.3).toFixed(3)}:saturation=${(1.25 + intensity * 0.3).toFixed(3)},vibrance=intensity=${(0.15 + intensity * 0.35).toFixed(3)}`,
  "flat-log": (intensity) => `eq=contrast=${(0.8 + intensity * 0.1).toFixed(3)}:saturation=${(0.75 + intensity * 0.15).toFixed(3)}:brightness=${(0.03 + intensity * 0.04).toFixed(3)}`,
  dehaze: (intensity) => `eq=contrast=${(1.1 + intensity * 0.2).toFixed(3)}:saturation=${(1.05 + intensity * 0.15).toFixed(3)}:brightness=${(intensity * 0.03).toFixed(3)}`,
  clarity: (intensity) => `unsharp=5:5:${(0.6 + intensity * 1.0).toFixed(3)}:5:5:0.3,eq=contrast=${(1 + intensity * 0.15).toFixed(3)}`,
  "gaussian-blur": (intensity) => `gblur=sigma=${(1 + intensity * 6).toFixed(3)}`,
  "box-blur": (intensity) => `boxblur=luma_radius=${Math.max(1, Math.round(1 + intensity * 7))}:luma_power=1`,
  "motion-blur": (intensity) => `gblur=sigma=${(2 + intensity * 8).toFixed(3)}:steps=2`,
  "radial-blur": (intensity) => `gblur=sigma=${(1.5 + intensity * 5).toFixed(3)},vignette=PI/${(4 - intensity * 2).toFixed(2)}`,
  "zoom-blur": (intensity) => `gblur=sigma=${(1 + intensity * 4).toFixed(3)},eq=contrast=${(1 + intensity * 0.2).toFixed(3)}`,
  "sharpen-strong": (intensity) => `unsharp=7:7:${(1.5 + intensity * 2.5).toFixed(3)}:7:7:0.8`,
  "unsharp-mask": (intensity) => `unsharp=5:5:${(1 + intensity * 1.5).toFixed(3)}:5:5:${(0.3 + intensity * 0.5).toFixed(3)}`,
  "edge-sharpen": (intensity) => `unsharp=3:3:${(1.2 + intensity * 2).toFixed(3)}:3:3:0`,
  "soft-glow": (intensity) => `gblur=sigma=${(1.5 + intensity * 3).toFixed(3)},eq=brightness=${(0.03 + intensity * 0.08).toFixed(3)}:saturation=${(1 + intensity * 0.15).toFixed(3)}`,
  bloom: (intensity) => `gblur=sigma=${(2 + intensity * 4).toFixed(3)},eq=brightness=${(0.05 + intensity * 0.12).toFixed(3)}:saturation=${(1.1 + intensity * 0.2).toFixed(3)}`,
  "film-grain-heavy": (intensity) => `noise=alls=${Math.round(20 + intensity * 30)}:allf=t+u`,
  "film-grain-fine": (intensity) => `noise=alls=${Math.round(4 + intensity * 10)}:allf=t`,
  "noise-reduction": (intensity) => `hqdn3d=${(1 + intensity * 3).toFixed(3)}:${(1 + intensity * 2).toFixed(3)}:${(intensity * 4).toFixed(3)}:${(intensity * 4).toFixed(3)}`,
  "static-noise": (intensity) => `noise=alls=${Math.round(30 + intensity * 40)}:allf=t`,
  "tv-noise": (intensity) => `noise=alls=${Math.round(15 + intensity * 25)}:allf=t+u,eq=saturation=${(0.5 + intensity * 0.2).toFixed(3)}`,
  "vhs-noise": (intensity) => `noise=alls=${Math.round(10 + intensity * 20)}:allf=t,eq=saturation=${(0.7 + intensity * 0.15).toFixed(3)}`,
  vhs: (intensity) => `noise=alls=${Math.round(8 + intensity * 16)}:allf=t,eq=saturation=${(0.75 + intensity * 0.15).toFixed(3)}:contrast=${(1 + intensity * 0.15).toFixed(3)},colorbalance=bs=${(0.04 + intensity * 0.06).toFixed(3)}`,
  "vhs-tracking": (intensity) => `noise=alls=${Math.round(12 + intensity * 20)}:allf=t,eq=brightness=${(0.01 + intensity * 0.03).toFixed(3)}:contrast=${(1 + intensity * 0.1).toFixed(3)}`,
  "retro-8bit": (intensity) => `pixelize=w=${Math.max(2, Math.round(12 - intensity * 8))}:h=${Math.max(2, Math.round(12 - intensity * 8))},eq=saturation=${(0.6 + intensity * 0.2).toFixed(3)}:contrast=${(1.2 + intensity * 0.2).toFixed(3)}`,
  pixelate: (intensity) => `pixelize=w=${Math.max(2, Math.round(24 - intensity * 20))}:h=${Math.max(2, Math.round(24 - intensity * 20))}`,
  crt: (intensity) => `eq=contrast=${(1.15 + intensity * 0.2).toFixed(3)}:saturation=${(1.1 + intensity * 0.15).toFixed(3)},vignette=PI/${(3 - intensity).toFixed(2)},drawgrid=w=0:h=2:color=black@${(0.15 + intensity * 0.2).toFixed(3)}`,
  scanlines: (intensity) => `drawgrid=w=0:h=${Math.max(2, Math.round(4 - intensity * 2))}:color=black@${(0.2 + intensity * 0.3).toFixed(3)}`,
  glitch: (intensity) => `rgbashift=rh=${Math.round(2 + intensity * 8)}:bh=${Math.round(-(2 + intensity * 8))},noise=alls=${Math.round(6 + intensity * 12)}:allf=t`,
  datamosh: (intensity) => `tmix=frames=${Math.max(2, Math.round(2 + intensity * 4))}:weights='1 1 1 1',eq=saturation=${(1 + intensity * 0.2).toFixed(3)}`,
  "pencil-sketch": (intensity) => `edgedetect=low=${(0.05 + intensity * 0.1).toFixed(3)}:high=${(0.15 + intensity * 0.2).toFixed(3)},eq=brightness=${(0.05 + intensity * 0.1).toFixed(3)}:contrast=${(1.3 + intensity * 0.4).toFixed(3)}`,
  charcoal: (intensity) => `edgedetect=low=${(0.08 + intensity * 0.12).toFixed(3)}:high=${(0.2 + intensity * 0.25).toFixed(3)},eq=brightness=${(-(0.05 + intensity * 0.1)).toFixed(3)}:contrast=${(1.4 + intensity * 0.4).toFixed(3)}:saturation=0`,
  watercolor: (intensity) => `gblur=sigma=${(1.5 + intensity * 2).toFixed(3)},eq=saturation=${(1.2 + intensity * 0.3).toFixed(3)}:contrast=${(0.85 + intensity * 0.1).toFixed(3)}`,
  "oil-paint": (intensity) => `smartblur=lr=${(1 + intensity * 2).toFixed(3)}:ls=-${Math.min(1, 0.5 + intensity * 0.4).toFixed(3)},eq=saturation=${(1.1 + intensity * 0.2).toFixed(3)}`,
  cartoon: (intensity) => `eq=saturation=${(1.4 + intensity * 0.5).toFixed(3)}:contrast=${(1.3 + intensity * 0.4).toFixed(3)},unsharp=3:3:0.8`,
  "pop-art": (intensity) => `eq=saturation=${(1.8 + intensity * 0.6).toFixed(3)}:contrast=${(1.5 + intensity * 0.4).toFixed(3)},colorbalance=rs=0.1:bs=-0.1`,
  halftone: (intensity) => `pixelize=w=${Math.max(2, Math.round(6 - intensity * 4))}:h=${Math.max(2, Math.round(6 - intensity * 4))},eq=contrast=${(1.5 + intensity * 0.3).toFixed(3)}:saturation=${(1.2 + intensity * 0.2).toFixed(3)}`,
  duotone: (intensity) => `eq=saturation=0,colorbalance=rs=${(0.15 + intensity * 0.2).toFixed(3)}:bs=${(-(0.15 + intensity * 0.2)).toFixed(3)}`,
  tritone: (intensity) => `eq=saturation=${(0.6 + intensity * 0.2).toFixed(3)},colorbalance=rs=${(0.1 + intensity * 0.15).toFixed(3)}:gs=${(-(0.05 + intensity * 0.1)).toFixed(3)}:bs=${(-(0.1 + intensity * 0.15)).toFixed(3)}`,
  solarize: (intensity) => `lutrgb=r='if(gt(val,${Math.round(128 - intensity * 64)}),${Math.round(255 - intensity * 64)}-val,val)':g='if(gt(val,${Math.round(128 - intensity * 64)}),${Math.round(255 - intensity * 64)}-val,val)':b='if(gt(val,${Math.round(128 - intensity * 64)}),${Math.round(255 - intensity * 64)}-val,val)'`,
  fisheye: (intensity) => `lenscorrection=k1=${(-(0.2 + intensity * 0.4)).toFixed(3)}:k2=${(intensity * 0.1).toFixed(3)}`,
  barrel: (intensity) => `lenscorrection=k1=${(0.2 + intensity * 0.4).toFixed(3)}:k2=${(-(intensity * 0.1)).toFixed(3)}`,
  pincushion: (intensity) => `lenscorrection=k1=${(-(0.35 + intensity * 0.4)).toFixed(3)}:k2=${(0.15 + intensity * 0.2).toFixed(3)}`,
  "lens-distortion": (intensity) => `lenscorrection=k1=${(0.15 + intensity * 0.3).toFixed(3)}:k2=${(-(0.08 + intensity * 0.15)).toFixed(3)}`,
  wave: (intensity) => `geq=r='r(X,Y+sin(X/${Math.max(10, Math.round(40 - intensity * 25))})*${(2 + intensity * 6).toFixed(1)})':g='g(X,Y+sin(X/${Math.max(10, Math.round(40 - intensity * 25))})*${(2 + intensity * 6).toFixed(1)})':b='b(X,Y+sin(X/${Math.max(10, Math.round(40 - intensity * 25))})*${(2 + intensity * 6).toFixed(1)})'`,
  ripple: (intensity) => `geq=r='r(X+sin(Y/${Math.max(10, Math.round(30 - intensity * 15))})*${(2 + intensity * 5).toFixed(1)},Y)':g='g(X+sin(Y/${Math.max(10, Math.round(30 - intensity * 15))})*${(2 + intensity * 5).toFixed(1)},Y)':b='b(X+sin(Y/${Math.max(10, Math.round(30 - intensity * 15))})*${(2 + intensity * 5).toFixed(1)},Y)'`,
  "vignette-strong": (intensity) => `vignette=PI/${(2.5 - intensity * 1.2).toFixed(2)}`,
  "light-leak": (intensity) => `colorbalance=rs=${(0.2 + intensity * 0.25).toFixed(3)}:gs=${(0.08 + intensity * 0.12).toFixed(3)}:bs=${(-(0.1 + intensity * 0.15)).toFixed(3)},eq=brightness=${(0.06 + intensity * 0.1).toFixed(3)}:saturation=${(1.15 + intensity * 0.2).toFixed(3)}`,
  "lens-flare": (intensity) => `unsharp=9:9:${(1.2 + intensity * 1.8).toFixed(3)}:9:9:0,eq=brightness=${(0.1 + intensity * 0.15).toFixed(3)}:saturation=${(1.15 + intensity * 0.2).toFixed(3)}`,
  "god-rays": (intensity) => `gblur=sigma=${(6 + intensity * 8).toFixed(3)},eq=brightness=${(0.12 + intensity * 0.18).toFixed(3)}:contrast=${(1 + intensity * 0.1).toFixed(3)}`,
  backlight: (intensity) => `eq=brightness=${(0.1 + intensity * 0.15).toFixed(3)}:contrast=${(0.85 + intensity * 0.1).toFixed(3)},colorbalance=bs=${(0.04 + intensity * 0.06).toFixed(3)}`,
  spotlight: (intensity) => `vignette=PI/${(2 + intensity).toFixed(2)},eq=brightness=${(0.06 + intensity * 0.1).toFixed(3)}:contrast=${(1.1 + intensity * 0.15).toFixed(3)}`,
  emboss: (intensity) => `convolution='0 -1 0 -1 5 -1 0 -1 0:0 -1 0 -1 5 -1 0 -1 0:0 -1 0 -1 5 -1 0 -1 0',eq=contrast=${(1.2 + intensity * 0.4).toFixed(3)}:brightness=${(-(0.05 + intensity * 0.1)).toFixed(3)}`,
  "edge-detect": (intensity) => `edgedetect=low=${(0.1 + intensity * 0.15).toFixed(3)}:high=${(0.3 + intensity * 0.3).toFixed(3)},eq=brightness=${(-(0.1 + intensity * 0.1)).toFixed(3)}:contrast=${(1.5 + intensity * 0.4).toFixed(3)}`,
  threshold: (intensity) => `lutyuv=y='if(gt(val,${Math.round(100 + intensity * 80)}),255,0)'`,
  "invert-partial": (intensity) => `lutrgb=r='if(gt(val,128),255-val,val)':g='if(gt(val,128),255-val,val)':b='if(gt(val,128),255-val,val)'`,
  mirror: (intensity) => `hflip`,
  kaleidoscope: (intensity) => `geq=r='r(mod(X,W/2),Y)':g='g(mod(X,W/2),Y)':b='b(mod(X,W/2),Y)'`,
  "colortemperature-warm": (intensity) => `colortemperature=temperature=${Math.round(6500 + intensity * 2500)}`,
  "colortemperature-cool": (intensity) => `colortemperature=temperature=${Math.round(6500 - intensity * 2500)}`,
  "colorcontrast-boost": (intensity) => `colorcontrast=rc=${(0.2 + intensity * 0.3).toFixed(3)}:by=${(-(0.2 + intensity * 0.3)).toFixed(3)}:gm=${(0.1 + intensity * 0.2).toFixed(3)}`,
  "colorcorrect-neutral": (intensity) => `colorcorrect=rl=${(0.05 + intensity * 0.1).toFixed(3)}:bl=${(0.05 + intensity * 0.1).toFixed(3)}:rh=${(0.05 + intensity * 0.1).toFixed(3)}`,
  "colorize-tint": (intensity) => `colorize=hue=${(intensity * 180).toFixed(1)}:saturation=${(0.3 + intensity * 0.4).toFixed(3)}`,
  "colorhold-accent": (intensity) => `colorhold=color=red:similarity=${(0.1 + intensity * 0.3).toFixed(3)}:blend=${(0.1 + intensity * 0.2).toFixed(3)}`,
  "chromakey-green": (intensity) => `chromakey=color=green:similarity=${(0.15 + intensity * 0.3).toFixed(3)}:blend=${(0.05 + intensity * 0.15).toFixed(3)}`,
  "solarize-partial": (intensity) => `lutrgb=r='if(gt(val,${Math.round(64 + intensity * 64)}),val,${Math.round(128 + intensity * 64)}-val)':g='if(gt(val,${Math.round(64 + intensity * 64)}),val,${Math.round(128 + intensity * 64)}-val)':b='if(gt(val,${Math.round(64 + intensity * 64)}),val,${Math.round(128 + intensity * 64)}-val)'`,
  "minterpolate-smooth": (intensity) => `minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`,
  "tblend-ghost": (intensity) => `tblend=all_mode=average,eq=brightness=${(intensity * 0.05).toFixed(3)}`,
  "tmix-trail": (intensity) => `tmix=frames=${Math.max(2, Math.round(3 + intensity * 4))}:weights='1 0.6 0.3',eq=brightness=${(intensity * 0.05).toFixed(3)}`,
};

export const VIDEO_EDIT_CODECS = ["h264", "hevc", "prores", "dnxhr", "mjpeg", "vp9", "h264_vt", "hevc_vt"] as const;

export type VideoEditCodec = (typeof VIDEO_EDIT_CODECS)[number];

export const VIDEO_EDIT_CODEC_OPTIONS: ReadonlyArray<{
  value: VideoEditCodec;
  label: string;
}> = [
  { value: "h264", label: "H.264 · MP4 (most compatible)" },
  { value: "hevc", label: "H.265 · MP4 (smaller files)" },
  { value: "prores", label: "Apple ProRes 422 · MOV (edit master)" },
  { value: "dnxhr", label: "Avid DNxHR HQ · MXF (broadcast master)" },
  { value: "mjpeg", label: "Motion JPEG · MOV (archival)" },
  { value: "vp9", label: "VP9 · WebM (web)" },
  { value: "h264_vt", label: "H.264 · VideoToolbox (macOS hardware)" },
  { value: "hevc_vt", label: "H.265 · VideoToolbox (macOS hardware)" },
];

export const VIDEO_EDIT_CODEC_OUTPUT: Record<VideoEditCodec, {
  extension: string;
  mimeType: string;
  videoArgs: string[];
  audioArgs: string[];
  containerArgs: string[];
}> = {
  h264: {
    extension: "mp4",
    mimeType: "video/mp4",
    videoArgs: ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p"],
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    containerArgs: ["-movflags", "+faststart"],
  },
  hevc: {
    extension: "mp4",
    mimeType: "video/mp4",
    videoArgs: ["-c:v", "libx265", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"],
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    containerArgs: ["-movflags", "+faststart"],
  },
  prores: {
    extension: "mov",
    mimeType: "video/quicktime",
    videoArgs: ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"],
    audioArgs: ["-c:a", "pcm_s16le"],
    containerArgs: [],
  },
  dnxhr: {
    extension: "mxf",
    mimeType: "application/mxf",
    videoArgs: ["-c:v", "dnxhd", "-profile:v", "dnxhr_hq", "-pix_fmt", "yuv422p"],
    audioArgs: ["-c:a", "pcm_s24le"],
    containerArgs: ["-f", "mxf"],
  },
  mjpeg: {
    extension: "mov",
    mimeType: "video/quicktime",
    videoArgs: ["-c:v", "mjpeg", "-q:v", "3", "-pix_fmt", "yuvj420p"],
    audioArgs: ["-c:a", "pcm_s16le"],
    containerArgs: [],
  },
  vp9: {
    extension: "webm",
    mimeType: "video/webm",
    videoArgs: ["-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p"],
    audioArgs: ["-c:a", "libopus", "-b:a", "128k"],
    containerArgs: [],
  },
  h264_vt: {
    extension: "mp4",
    mimeType: "video/mp4",
    videoArgs: ["-c:v", "h264_videotoolbox", "-b:v", "6M", "-pix_fmt", "yuv420p"],
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    containerArgs: ["-movflags", "+faststart"],
  },
  hevc_vt: {
    extension: "mp4",
    mimeType: "video/mp4",
    videoArgs: ["-c:v", "hevc_videotoolbox", "-b:v", "6M", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"],
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    containerArgs: ["-movflags", "+faststart"],
  },
};

export function getVideoEditOutputExtension(plan: { codec?: VideoEditCodec }): string {
  return VIDEO_EDIT_CODEC_OUTPUT[plan.codec ?? "h264"].extension;
}

export function getVideoEditOutputMimeType(plan: { codec?: VideoEditCodec }): string {
  return VIDEO_EDIT_CODEC_OUTPUT[plan.codec ?? "h264"].mimeType;
}

export const VIDEO_EDIT_HDR_MODES = ["sdr", "hlg", "pq"] as const;
export type VideoEditHdrMode = (typeof VIDEO_EDIT_HDR_MODES)[number];

export interface VideoColorProbe {
  pixelFormat?: string;
  bitDepth?: number;
  colorTransfer?: string;
  colorPrimaries?: string;
  colorMatrix?: string;
  colorRange?: string;
  hdrMode: VideoEditHdrMode;
}

const COLOR_TRANSFER_TOKENS = ["bt709", "bt2020-10", "bt2020-12", "smpte2084", "smpte428", "arib-std-b67", "linear", "gamma22", "gamma28", "iec61966-2-1", "log100", "log316"];
const COLOR_PRIMARIES_TOKENS = ["bt709", "bt470m", "bt470bg", "smpte170m", "smpte240m", "film", "bt2020", "smpte428", "smpte431", "smpte432"];
const COLOR_MATRIX_TOKENS = ["rgb", "bt709", "fcc", "bt470bg", "smpte170m", "smpte240m", "ycgco", "bt2020nc", "bt2020c", "smpte2085", "chroma-derived-nc", "ictcp"];

export function hdrModeFromColorTransfer(transfer: string | undefined): VideoEditHdrMode {
  const normalized = transfer?.trim().toLowerCase();
  if (normalized === "smpte2084") return "pq";
  if (normalized === "arib-std-b67") return "hlg";
  return "sdr";
}

/** Read pixel format, bit depth and colour tags from FFmpeg's input banner. */
export function parseVideoColorProbe(stderr: string): VideoColorProbe {
  const videoLine = stderr.split(/\r?\n/).find((line) => /\bVideo:/i.test(line)) ?? "";
  const pixelMatch = videoLine.match(/\b(yuv\w+|gbr\w+|rgb\w+|gray\w*)\b/i);
  const pixelFormat = pixelMatch?.[1]?.toLowerCase();
  let bitDepth: number | undefined;
  if (pixelFormat) {
    const depthMatch = pixelFormat.match(/p(\d{1,2})(?:le|be)?$/);
    bitDepth = depthMatch ? Number(depthMatch[1]) : 8;
  }
  const tokens = [...videoLine.matchAll(/\(([^()]*)\)/g)]
    .flatMap((match) => match[1]!.toLowerCase().split(/[,\s/]+/))
    .filter(Boolean);
  const findToken = (list: string[]) => tokens.find((token) => list.includes(token));
  const colorTransfer = findToken(COLOR_TRANSFER_TOKENS);
  const colorPrimaries = findToken(COLOR_PRIMARIES_TOKENS);
  const colorMatrix = findToken(COLOR_MATRIX_TOKENS);
  const colorRange = tokens.includes("pc") ? "pc" : tokens.includes("tv") ? "tv" : undefined;
  return {
    ...(pixelFormat ? { pixelFormat } : {}),
    ...(bitDepth !== undefined ? { bitDepth } : {}),
    ...(colorTransfer ? { colorTransfer } : {}),
    ...(colorPrimaries ? { colorPrimaries } : {}),
    ...(colorMatrix ? { colorMatrix } : {}),
    ...(colorRange ? { colorRange } : {}),
    hdrMode: hdrModeFromColorTransfer(colorTransfer),
  };
}

export interface VideoEditHdrPolicy {
  outputHdr: VideoEditHdrMode;
  /** Per source input: convert HDR to SDR with zscale + tonemap. */
  toneMapSources: boolean[];
  warnings: string[];
}

/**
 * Decide whether a render keeps HDR (hlg/pq) or tone maps HDR sources to SDR.
 * HDR output needs HDR sources. Without source probe data the profile request
 * is used as-is so pure unit tests and direct callers keep working.
 */
export function resolveVideoEditHdrPolicy(
  profile?: VideoEditEncodeProfile,
  sourceHdr?: VideoEditHdrMode[]
): VideoEditHdrPolicy {
  const requested = profile?.output?.hdr ?? "sdr";
  const modes = sourceHdr ?? [];
  const hasSources = modes.length > 0;
  const warnings: string[] = [];
  let outputHdr: VideoEditHdrMode = "sdr";
  if (requested !== "sdr") {
    if (!hasSources || modes.every((mode) => mode !== "sdr")) {
      outputHdr = requested;
    } else {
      warnings.push(`HDR output (${requested}) needs HDR sources, but at least one source is SDR; HDR tags were not applied.`);
    }
  }
  const toneMapSources = hasSources
    ? modes.map((mode) => outputHdr === "sdr" && mode !== "sdr")
    : [];
  return { outputHdr, toneMapSources, warnings };
}

/** Structural subset of a camera profile that affects the encode. */
export interface VideoEditEncodeProfile {
  identity?: { colorGamut?: "rec709" | "dci_p3" | "rec2020" };
  /** Gap 5: lens correction defaults from a camera profile. */
  lensCorrection?: VideoLensCorrection;
  output?: {
    codec?: VideoEditCodec;
    crf?: number;
    bitrateMbps?: number;
    pixFmt?: string;
    encodePreset?: string;
    hdr?: "sdr" | "hlg" | "pq";
    hdrMasteringDisplay?: string;
    audioBitrateKbps?: number;
  };
}

export interface VideoEditEncodeResolution {
  codec: VideoEditCodec;
  extension: string;
  mimeType: string;
  videoArgs: string[];
  audioArgs: string[];
  containerArgs: string[];
  warnings: string[];
}

const CODEC_CRF_RANGES: Partial<Record<VideoEditCodec, [number, number]>> = {
  h264: [16, 28],
  hevc: [18, 32],
  vp9: [16, 38],
};

const LEGAL_PIX_FMTS: Record<VideoEditCodec, readonly string[]> = {
  h264: ["yuv420p", "yuv422p"],
  hevc: ["yuv420p", "yuv422p", "yuv420p10le", "yuv422p10le", "yuv444p10le"],
  prores: ["yuv422p10le", "yuv420p10le", "yuv444p10le"],
  dnxhr: ["yuv422p", "yuv422p10le", "yuv444p10le"],
  mjpeg: ["yuvj420p"],
  vp9: ["yuv420p", "yuv422p", "yuv420p10le"],
  h264_vt: ["yuv420p"],
  hevc_vt: ["yuv420p", "yuv420p10le"],
};

function replaceOptionValue(args: string[], flag: string, value: string): boolean {
  const index = args.indexOf(flag);
  if (index === -1 || index + 1 >= args.length) return false;
  args[index + 1] = value;
  return true;
}

/**
 * Resolve the encoder arguments for a plan. Without a profile this returns the
 * exact codec table entry, so existing plans encode the same way. With a
 * profile, CRF/bitrate/preset/pixel format/audio bitrate/HDR tags are applied
 * within the legal range for the chosen codec. A plan codec that differs from
 * the profile codec wins and skips the profile overrides.
 */
export function resolveVideoEditEncodeArgs(
  plan: Pick<VideoEditPlan, "codec">,
  profile?: VideoEditEncodeProfile,
  sourceHdr?: VideoEditHdrMode[]
): VideoEditEncodeResolution {
  const codec = plan.codec ?? profile?.output?.codec ?? "h264";
  const base = VIDEO_EDIT_CODEC_OUTPUT[codec];
  const resolution: VideoEditEncodeResolution = {
    codec,
    extension: base.extension,
    mimeType: base.mimeType,
    videoArgs: [...base.videoArgs],
    audioArgs: [...base.audioArgs],
    containerArgs: [...base.containerArgs],
    warnings: [],
  };
  const output = profile?.output;
  if (!output) return resolution;
  if (plan.codec !== undefined && output.codec !== undefined && plan.codec !== output.codec) {
    resolution.warnings.push(`Plan codec ${plan.codec} overrides profile codec ${output.codec}; profile encode settings were skipped.`);
    return resolution;
  }

  if (output.pixFmt !== undefined) {
    if (LEGAL_PIX_FMTS[codec].includes(output.pixFmt)) {
      replaceOptionValue(resolution.videoArgs, "-pix_fmt", output.pixFmt);
    } else {
      resolution.warnings.push(`Pixel format ${output.pixFmt} is not legal for ${codec}; the default was kept.`);
    }
  }

  if (output.encodePreset !== undefined && ["h264", "hevc"].includes(codec)) {
    replaceOptionValue(resolution.videoArgs, "-preset", output.encodePreset);
  }

  const useBitrate = output.bitrateMbps !== undefined && output.crf === undefined;
  if (useBitrate) {
    const bitrate = `${output.bitrateMbps}M`;
    if (!replaceOptionValue(resolution.videoArgs, "-b:v", bitrate)) {
      const crfIndex = resolution.videoArgs.indexOf("-crf");
      if (crfIndex !== -1 && crfIndex + 1 < resolution.videoArgs.length) {
        resolution.videoArgs.splice(crfIndex, 2, "-b:v", bitrate);
      }
    }
    const crfIndex = resolution.videoArgs.indexOf("-crf");
    if (crfIndex !== -1) resolution.videoArgs.splice(crfIndex, 2);
    const zeroBitrateIndex = resolution.videoArgs.indexOf("-b:v");
    if (zeroBitrateIndex !== -1 && resolution.videoArgs[zeroBitrateIndex + 1] === "0") {
      resolution.videoArgs.splice(zeroBitrateIndex, 2);
    }
  } else if (output.crf !== undefined) {
    const range = CODEC_CRF_RANGES[codec];
    if (!range) {
      resolution.warnings.push(`CRF is not supported for ${codec}; the profile CRF was ignored.`);
    } else {
      const clamped = Math.max(range[0], Math.min(range[1], output.crf));
      if (clamped !== output.crf) {
        resolution.warnings.push(`Profile CRF ${output.crf} was clamped to ${clamped} for ${codec}.`);
      }
      if (!replaceOptionValue(resolution.videoArgs, "-crf", String(clamped))) {
        resolution.videoArgs.push("-crf", String(clamped));
      }
    }
  }

  if (output.audioBitrateKbps !== undefined) {
    replaceOptionValue(resolution.audioArgs, "-b:a", `${output.audioBitrateKbps}k`);
  }

  if (output.hdr === "hlg" || output.hdr === "pq") {
    const hdrPolicy = resolveVideoEditHdrPolicy(profile, sourceHdr);
    if (hdrPolicy.outputHdr === "sdr") {
      resolution.warnings.push(...hdrPolicy.warnings);
    } else {
      resolution.containerArgs.push(
        "-color_primaries", "bt2020",
        "-color_trc", output.hdr === "hlg" ? "arib-std-b67" : "smpte2084",
        "-colorspace", "bt2020nc",
        "-color_range", "tv"
      );
      if (output.hdrMasteringDisplay) {
        resolution.containerArgs.push("-master-display", output.hdrMasteringDisplay);
      }
    }
  }
  return resolution;
}

export const VIDEO_EDIT_BLEND_MODES = [
  "normal",
  "screen",
  "multiply",
  "overlay",
  "add",
  "subtract",
  "darken",
  "lighten",
  "difference",
  "exclusion",
  "negate",
  "burn",
  "dodge",
  "hardlight",
  "softlight",
  "linearlight",
  "vividlight",
  "pinlight",
  "hardmix",
  "divide",
  "glow",
  "reflect",
  "freeze",
  "heat",
  "phoenix",
  "grainmerge",
  "grainextract",
] as const;

export type VideoEditBlendMode = (typeof VIDEO_EDIT_BLEND_MODES)[number];

export const VIDEO_BLEND_OPTIONS: ReadonlyArray<{ value: VideoEditBlendMode; label: string }> = [
  { value: "normal", label: "Normal (picture-in-picture)" },
  { value: "screen", label: "Screen (fills the frame)" },
  { value: "multiply", label: "Multiply (fills the frame)" },
  { value: "overlay", label: "Overlay (fills the frame)" },
  { value: "add", label: "Add / linear dodge (fills the frame)" },
  { value: "subtract", label: "Subtract (fills the frame)" },
  { value: "darken", label: "Darken (fills the frame)" },
  { value: "lighten", label: "Lighten (fills the frame)" },
  { value: "difference", label: "Difference (fills the frame)" },
  { value: "exclusion", label: "Exclusion (fills the frame)" },
  { value: "negate", label: "Negation (fills the frame)" },
  { value: "burn", label: "Color burn (fills the frame)" },
  { value: "dodge", label: "Color dodge (fills the frame)" },
  { value: "hardlight", label: "Hard light (fills the frame)" },
  { value: "softlight", label: "Soft light (fills the frame)" },
  { value: "linearlight", label: "Linear light (fills the frame)" },
  { value: "vividlight", label: "Vivid light (fills the frame)" },
  { value: "pinlight", label: "Pin light (fills the frame)" },
  { value: "hardmix", label: "Hard mix (fills the frame)" },
  { value: "divide", label: "Divide (fills the frame)" },
  { value: "glow", label: "Glow (fills the frame)" },
  { value: "reflect", label: "Reflect (fills the frame)" },
  { value: "freeze", label: "Freeze (fills the frame)" },
  { value: "heat", label: "Heat (fills the frame)" },
  { value: "phoenix", label: "Phoenix (fills the frame)" },
  { value: "grainmerge", label: "Grain merge (fills the frame)" },
  { value: "grainextract", label: "Grain extract (fills the frame)" },
];

const FFMPEG_BLEND_MODES: Record<Exclude<VideoEditBlendMode, "normal">, string> = {
  screen: "screen",
  multiply: "multiply",
  overlay: "overlay",
  add: "addition",
  subtract: "subtract",
  darken: "darken",
  lighten: "lighten",
  difference: "difference",
  exclusion: "exclusion",
  negate: "negation",
  burn: "burn",
  dodge: "dodge",
  hardlight: "hardlight",
  softlight: "softlight",
  linearlight: "linearlight",
  vividlight: "vividlight",
  pinlight: "pinlight",
  hardmix: "hardmix",
  divide: "divide",
  glow: "glow",
  reflect: "reflect",
  freeze: "freeze",
  heat: "heat",
  phoenix: "phoenix",
  grainmerge: "grainmerge",
  grainextract: "grainextract",
};

export const VideoEditMotionSchema = z.object({
  scale: z.number().finite().min(1).max(2).default(1),
  panX: z.number().finite().min(-1).max(1).default(0),
  panY: z.number().finite().min(-1).max(1).default(0),
  rotation: z.number().finite().min(-45).max(45).default(0),
  opacity: z.number().finite().min(0).max(1).default(1),
}).strict();

export type VideoEditMotion = z.infer<typeof VideoEditMotionSchema>;

export const NEUTRAL_VIDEO_EDIT_MOTION: VideoEditMotion = {
  scale: 1,
  panX: 0,
  panY: 0,
  rotation: 0,
  opacity: 1,
};

export const VIDEO_EDIT_EASINGS = ["linear", "ease-in-out"] as const;

export type VideoEditEasing = (typeof VIDEO_EDIT_EASINGS)[number];

/**
 * A motion keyframe holds an absolute value for every animated channel. Times are
 * relative to the start of the segment, so trimming the segment keeps the curves
 * anchored to the picture.
 */
export const VideoEditMotionKeyframeSchema = z.object({
  atSeconds: z.number().finite().min(0),
  scale: z.number().finite().min(1).max(2).default(1),
  panX: z.number().finite().min(-1).max(1).default(0),
  panY: z.number().finite().min(-1).max(1).default(0),
  rotation: z.number().finite().min(-45).max(45).default(0),
  opacity: z.number().finite().min(0).max(1).default(1),
  easing: z.enum(VIDEO_EDIT_EASINGS).default("linear"),
}).strict();

export type VideoEditMotionKeyframe = z.infer<typeof VideoEditMotionKeyframeSchema>;

/**
 * Builds a piecewise-linear (or smoothstepped) expression for one keyframed
 * channel. `timeVar` is the ffmpeg variable that carries clip-relative seconds:
 * `out_time` inside zoompan and `t`/`T` elsewhere.
 */
function keyframeChannelExpression(
  keyframes: VideoEditMotionKeyframe[],
  pick: (keyframe: VideoEditMotionKeyframe) => number,
  timeVar: string
): string {
  const ordered = [...keyframes].sort((left, right) => left.atSeconds - right.atSeconds);
  const last = ordered[ordered.length - 1];
  let expression = pick(last).toFixed(4);

  // Fold from the end so each `if` only has to test its own upper bound.
  for (let index = ordered.length - 1; index >= 1; index -= 1) {
    const from = ordered[index - 1];
    const to = ordered[index];
    const span = Math.max(0.001, to.atSeconds - from.atSeconds);
    const progress = `((${timeVar}-${from.atSeconds.toFixed(3)})/${span.toFixed(3)})`;
    const eased = to.easing === "ease-in-out"
      ? `(${progress}*${progress}*(3-2*${progress}))`
      : progress;
    const fromValue = pick(from).toFixed(4);
    const delta = (pick(to) - pick(from)).toFixed(4);
    expression =
      `if(lt(${timeVar},${to.atSeconds.toFixed(3)}),(${fromValue}+${delta}*${eased}),${expression})`;
  }

  return expression;
}

function normalizeKeyframes(
  keyframes: VideoEditMotionKeyframe[] | undefined
): VideoEditMotionKeyframe[] | null {
  if (!keyframes || keyframes.length < 2) return null;
  return [...keyframes].sort((left, right) => left.atSeconds - right.atSeconds);
}

export function hasKeyframedMotion(keyframes: VideoEditMotionKeyframe[] | undefined): boolean {
  const ordered = normalizeKeyframes(keyframes);
  if (!ordered) return false;
  const first = ordered[0];
  return ordered.some((keyframe) =>
    Math.abs(keyframe.scale - first.scale) > 1e-6 ||
    Math.abs(keyframe.panX - first.panX) > 1e-6 ||
    Math.abs(keyframe.panY - first.panY) > 1e-6 ||
    Math.abs(keyframe.rotation - first.rotation) > 1e-6
  );
}

export function hasKeyframedOpacity(keyframes: VideoEditMotionKeyframe[] | undefined): boolean {
  const ordered = normalizeKeyframes(keyframes);
  if (!ordered) return false;
  const first = ordered[0];
  return ordered.some((keyframe) => Math.abs(keyframe.opacity - first.opacity) > 1e-6);
}

export function hasVideoEditMotion(motion: VideoEditMotion | undefined | null): boolean {
  if (!motion) return false;
  return Math.abs(motion.scale - 1) > 1e-6 ||
    Math.abs(motion.panX) > 1e-6 ||
    Math.abs(motion.panY) > 1e-6 ||
    Math.abs(motion.rotation) > 1e-6 ||
    motion.opacity < 1 - 1e-6;
}

const VideoEditCurveChannelSchema = z.array(z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
}).strict()).min(2).max(12);

export const VIDEO_EDIT_DENOISE_METHODS = ["hqdn3d", "nlmeans"] as const;

export const VideoEditGradeSchema = z.object({
  exposure: z.number().finite().min(-2).max(2).default(0),
  contrast: z.number().finite().min(0.5).max(2).default(1),
  saturation: z.number().finite().min(0).max(2).default(1),
  temperature: z.number().finite().min(-1).max(1).default(0),
  tint: z.number().finite().min(-1).max(1).default(0),
  highlights: z.number().finite().min(-1).max(1).default(0),
  shadows: z.number().finite().min(-1).max(1).default(0),
  vignette: z.number().finite().min(0).max(1).default(0),
  whites: z.number().finite().min(-1).max(1).optional(),
  blacks: z.number().finite().min(-1).max(1).optional(),
  vibrance: z.number().finite().min(-1).max(1).optional(),
  wheels: z.object({
    shadows: z.object({ r: z.number().finite().min(-1).max(1), g: z.number().finite().min(-1).max(1), b: z.number().finite().min(-1).max(1) }).strict(),
    midtones: z.object({ r: z.number().finite().min(-1).max(1), g: z.number().finite().min(-1).max(1), b: z.number().finite().min(-1).max(1) }).strict(),
    highlights: z.object({ r: z.number().finite().min(-1).max(1), g: z.number().finite().min(-1).max(1), b: z.number().finite().min(-1).max(1) }).strict(),
  }).strict().optional(),
  curvePoints: z.array(z.object({
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  }).strict()).min(2).max(12).optional(),
  /** Per-channel curves. `master` replaces `curvePoints` when both are set. */
  curves: z.object({
    master: VideoEditCurveChannelSchema.optional(),
    red: VideoEditCurveChannelSchema.optional(),
    green: VideoEditCurveChannelSchema.optional(),
    blue: VideoEditCurveChannelSchema.optional(),
  }).strict().optional(),
  /** Camera log/flat conversion. Runs before every other grade filter. */
  logConversion: z.object({
    fromLogMode: z.enum(VIDEO_LOG_MODES),
    exposureOffset: z.number().finite().min(-2).max(2).default(0),
    lutId: z.string().trim().min(1).max(120).optional(),
  }).strict().optional(),
  /** Numeric detail controls. Absent fields emit no filter. */
  detail: z.object({
    denoise: z.object({
      temporal: z.number().finite().min(0).max(6).optional(),
      spatial: z.number().finite().min(0).max(6).optional(),
      method: z.enum(VIDEO_EDIT_DENOISE_METHODS).optional(),
    }).strict().optional(),
    sharpen: z.object({
      amount: z.number().finite().min(0).max(2).optional(),
      radius: z.number().finite().min(1).max(9).optional(),
      threshold: z.number().finite().min(0).max(8).optional(),
    }).strict().optional(),
    clarity: z.number().finite().min(-1).max(1).optional(),
    dehaze: z.number().finite().min(0).max(1).optional(),
  }).strict().optional(),
  /** Look LUT. Intensity is baked into the LUT file server-side. */
  lut: z.object({
    id: z.string().trim().min(1).max(120),
    intensity: z.number().finite().min(0).max(1).default(1),
  }).strict().optional(),
  /**
   * HSL secondary: adjust one colour family without touching the rest. A real
   * qualifier mask needs a per-pixel keyer; ffmpeg's `huesaturation` filter
   * selects the six hue families directly, which covers the usual "fix the
   * skin tones / warm the greens" secondary in one pass.
   */
  secondary: z.object({
    colors: z.array(z.enum(["r", "y", "g", "c", "b", "m"])).min(1).max(6),
    hue: z.number().finite().min(-180).max(180).default(0),
    saturation: z.number().finite().min(-1).max(1).default(0),
    intensity: z.number().finite().min(-1).max(1).default(0),
  }).strict().optional(),
}).strict();

export type VideoEditGrade = z.infer<typeof VideoEditGradeSchema>;

export const NEUTRAL_VIDEO_EDIT_GRADE: VideoEditGrade = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  vignette: 0,
};

export function buildSegmentMotionFilters(
  motion: VideoEditMotion | undefined,
  output: [number, number],
  durationSeconds: number,
  frameRate: number,
  keyframes?: VideoEditMotionKeyframe[]
): string {
  const ordered = normalizeKeyframes(keyframes);
  const animated = ordered ? hasKeyframedMotion(ordered) : false;
  if (!animated && (!motion || !hasVideoEditMotion(motion))) return "";
  const [width, height] = output;
  const duration = Math.max(0.001, durationSeconds);
  // zoompan has no `t`; out_time is the clip-relative media time, and the trim in
  // front of this filter keeps it inside 0..duration.
  const progress = `(out_time/${duration.toFixed(3)})`;
  const filters: string[] = [];
  const base = motion ?? NEUTRAL_VIDEO_EDIT_MOTION;

  const scaleExpression = animated
    ? keyframeChannelExpression(ordered!, (keyframe) => keyframe.scale, "out_time")
    : `(1+${(base.scale - 1).toFixed(4)}*${progress})`;
  const xExpression = animated
    ? `(0.5+0.5*${keyframeChannelExpression(ordered!, (keyframe) => keyframe.panX, "out_time")})`
    : `(0.5+0.5*${base.panX.toFixed(4)}*${progress})`;
  const yExpression = animated
    ? `(0.5+0.5*${keyframeChannelExpression(ordered!, (keyframe) => keyframe.panY, "out_time")})`
    : `(0.5+0.5*${base.panY.toFixed(4)}*${progress})`;

  const zoomed = animated || Math.abs(base.scale - 1) > 1e-6;
  const panned = animated || Math.abs(base.panX) > 1e-6 || Math.abs(base.panY) > 1e-6;
  if (zoomed || panned) {
    filters.push(
      `zoompan=z='${scaleExpression}':x='(iw-iw/zoom)*${xExpression}':y='(ih-ih/zoom)*${yExpression}':` +
      `d=1:s=${width}x${height}:fps=${getFfmpegFrameRate(frameRate)}`
    );
  }

  const rotates = animated || Math.abs(base.rotation) > 1e-6;
  if (rotates) {
    const rotation = animated
      ? `(${keyframeChannelExpression(ordered!, (keyframe) => keyframe.rotation, "t")})*PI/180`
      : `${base.rotation.toFixed(3)}*PI/180*(t/${duration.toFixed(3)})`;
    filters.push(`rotate=a='${rotation}':fillcolor=black`);
  }

  return filters.join(",");
}

/**
 * Animated opacity. `colorchannelmixer` cannot take an expression, so keyframed
 * opacity scales the RGB channels (identical to fading over a black background)
 * with `geq`, which can read the time.
 */
export function buildSegmentOpacityFilter(
  keyframes: VideoEditMotionKeyframe[] | undefined
): string {
  const ordered = normalizeKeyframes(keyframes);
  if (!ordered || !hasKeyframedOpacity(ordered)) return "";
  const alpha = keyframeChannelExpression(ordered, (keyframe) => keyframe.opacity, "T");
  return (
    `format=rgba,geq=r='r(X,Y)*${alpha}':g='g(X,Y)*${alpha}':b='b(X,Y)*${alpha}':a='255'`
  );
}

export function buildSegmentLookFilters(
  segment: {
    grade?: VideoEditGrade;
    effect?: VideoEditEffect;
    effectIntensity?: number;
  },
  options?: {
    /** Resolved server-side LUT file paths by LUT id. Unknown ids emit no filter. */
    lutPaths?: Record<string, string>;
  }
): string {
  const filters: string[] = [];
  const grade = segment.grade;

  if (grade) {
    const escapedLutPath = (path: string) => path
      .replace(/\\/g, "\\\\")
      .replace(/:/g, "\\:")
      .replace(/'/g, "\\'");
    const logLutPath = grade.logConversion?.lutId ? options?.lutPaths?.[grade.logConversion.lutId] : undefined;
    if (logLutPath) {
      filters.push(`lut3d=file='${escapedLutPath(logLutPath)}':interp=tetrahedral`);
    } else if (grade.logConversion && grade.logConversion.fromLogMode !== "rec709") {
      const points = getLogConversionCurvePoints(
        grade.logConversion.fromLogMode,
        grade.logConversion.exposureOffset ?? 0
      ).map((point) => `${point.x.toFixed(3)}/${point.y.toFixed(3)}`).join(" ");
      if (points) filters.push(`curves=master='${points}'`);
    }
    const brightness = Math.max(-1, Math.min(1, grade.exposure * 0.15));
    if (grade.exposure !== 0 || grade.contrast !== 1 || grade.saturation !== 1) {
      filters.push(
        `eq=brightness=${brightness.toFixed(3)}:contrast=${grade.contrast.toFixed(3)}:saturation=${grade.saturation.toFixed(3)}`
      );
    }
    if (grade.temperature !== 0 || grade.tint !== 0) {
      filters.push(
        `colorbalance=rs=${(grade.temperature * 0.12).toFixed(3)}:` +
        `gs=${(grade.tint * 0.12).toFixed(3)}:` +
        `bs=${(-grade.temperature * 0.12).toFixed(3)}`
      );
    }
    if (grade.vibrance) {
      filters.push(`vibrance=intensity=${Math.max(-1, Math.min(1, grade.vibrance)).toFixed(3)}`);
    }
    const curveText = (channelPoints: Array<{ x: number; y: number }>) =>
      [...channelPoints].sort((left, right) => left.x - right.x)
        .map((point) => `${point.x.toFixed(3)}/${point.y.toFixed(3)}`)
        .join(" ");
    const masterCurve = grade.curves?.master ?? grade.curvePoints;
    const channelCurves: Array<{ key: "red" | "green" | "blue"; ffmpeg: string; points: Array<{ x: number; y: number }> }> = [];
    if (grade.curves?.red) channelCurves.push({ key: "red", ffmpeg: "r", points: grade.curves.red });
    if (grade.curves?.green) channelCurves.push({ key: "green", ffmpeg: "g", points: grade.curves.green });
    if (grade.curves?.blue) channelCurves.push({ key: "blue", ffmpeg: "b", points: grade.curves.blue });
    if (masterCurve && channelCurves.length > 0) {
      filters.push(
        `curves=${[`master='${curveText(masterCurve)}'`, ...channelCurves.map((channel) => `${channel.ffmpeg}='${curveText(channel.points)}'`)].join(":")}`
      );
    } else if (masterCurve) {
      filters.push(`curves=master='${curveText(masterCurve)}'`);
    } else if (channelCurves.length > 0) {
      filters.push(
        `curves=${channelCurves.map((channel) => `${channel.ffmpeg}='${curveText(channel.points)}'`).join(":")}`
      );
    } else if (
      grade.highlights !== 0 ||
      grade.shadows !== 0 ||
      (grade.whites ?? 0) !== 0 ||
      (grade.blacks ?? 0) !== 0
    ) {
      const shadowPoint = Math.max(0.01, 0.25 + grade.shadows * 0.12 + (grade.blacks ?? 0) * 0.1);
      const highlightPoint = Math.min(0.99, 0.75 + grade.highlights * 0.12 + (grade.whites ?? 0) * 0.1);
      filters.push(
        `curves=master='0/0 0.25/${shadowPoint.toFixed(3)} 0.5/0.5 0.75/${highlightPoint.toFixed(3)} 1/1'`
      );
    }
    if (grade.secondary && (
      grade.secondary.hue !== 0 ||
      grade.secondary.saturation !== 0 ||
      grade.secondary.intensity !== 0
    )) {
      filters.push(
        `huesaturation=colors=${grade.secondary.colors.join("+")}:` +
        `hue=${grade.secondary.hue.toFixed(1)}:` +
        `saturation=${grade.secondary.saturation.toFixed(3)}:` +
        `intensity=${grade.secondary.intensity.toFixed(3)}`
      );
    }
    if (grade.wheels) {
      const scale = 0.35;
      const { shadows, midtones, highlights } = grade.wheels;
      filters.push(
        `colorbalance=rs=${(shadows.r * scale).toFixed(3)}:gs=${(shadows.g * scale).toFixed(3)}:` +
        `bs=${(shadows.b * scale).toFixed(3)}:rm=${(midtones.r * scale).toFixed(3)}:` +
        `gm=${(midtones.g * scale).toFixed(3)}:bm=${(midtones.b * scale).toFixed(3)}:` +
        `rh=${(highlights.r * scale).toFixed(3)}:gh=${(highlights.g * scale).toFixed(3)}:` +
        `bh=${(highlights.b * scale).toFixed(3)}`
      );
    }
    if (grade.detail) {
      const denoise = grade.detail.denoise;
      if (denoise && ((denoise.temporal ?? 0) > 0 || (denoise.spatial ?? 0) > 0)) {
        const temporal = denoise.temporal ?? 0;
        const spatial = denoise.spatial ?? 0;
        if (denoise.method === "nlmeans") {
          const strength = Math.max(0.5, spatial + temporal * 0.75);
          filters.push(`nlmeans=s=${strength.toFixed(2)}:p=7:r=15`);
        } else {
          filters.push(
            `hqdn3d=${spatial.toFixed(2)}:${(spatial * 0.75).toFixed(2)}:` +
            `${temporal.toFixed(2)}:${(temporal * 0.75).toFixed(2)}`
          );
        }
      }
      const sharpen = grade.detail.sharpen;
      const sharpenAmount = sharpen?.amount ?? 0;
      if (sharpen && sharpenAmount > 0) {
        const radius = Math.max(1, Math.min(9, Math.round(sharpen.radius ?? 3)));
        const size = radius * 2 + 1;
        filters.push(
          `unsharp=${size}:${size}:${sharpenAmount.toFixed(3)}:${size}:${size}:` +
          `${(sharpen.threshold ?? 0).toFixed(2)}`
        );
      }
      if (grade.detail.clarity && Math.abs(grade.detail.clarity) > 1e-6) {
        filters.push(`unsharp=9:9:${(grade.detail.clarity * 0.8).toFixed(3)}:9:9:0.2`);
      }
      if (grade.detail.dehaze && grade.detail.dehaze > 0) {
        const dehaze = grade.detail.dehaze;
        filters.push(
          `eq=contrast=${(1 + dehaze * 0.2).toFixed(3)}:saturation=${(1 + dehaze * 0.15).toFixed(3)}:` +
          `brightness=${(dehaze * 0.03).toFixed(3)}`
        );
      }
    }
    if (grade.lut && options?.lutPaths?.[grade.lut.id]) {
      filters.push(`lut3d=file='${escapedLutPath(options.lutPaths[grade.lut.id])}':interp=tetrahedral`);
    }
    if (grade.vignette > 0) {
      filters.push(`vignette=angle=PI/${(5 - grade.vignette * 3).toFixed(3)}`);
    }
  }

  if (segment.effect && segment.effect !== "none") {
    const intensity = Math.max(0, Math.min(1, segment.effectIntensity ?? 0.6));
    filters.push(EFFECT_FILTERS[segment.effect](intensity));
  }

  return filters.join(",");
}

function escapeLutFilterPath(path: string): string {
  return path
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

/**
 * Build the filter statements for one clip's look chain. Uses a split / lut3d /
 * blend graph when a look LUT has intensity below 1, and reports missing LUT
 * files through `warnings` so the job quality report can show them.
 */
export function buildSegmentLookFilterChain(
  segment: {
    grade?: VideoEditGrade;
    effect?: VideoEditEffect;
    effectIntensity?: number;
  },
  options: {
    lutPaths?: Record<string, string>;
    beforeFilters: string;
    afterFilters: string;
    inputLabel: string;
    outputLabel: string;
    warnings?: string[];
  }
): string[] {
  const grade = segment.grade;
  const lutId = grade?.lut?.id;
  const lutPath = lutId ? options.lutPaths?.[lutId] : undefined;
  if (lutId && !lutPath) {
    options.warnings?.push(`Look LUT "${lutId}" is unavailable; the look step was skipped.`);
  }
  if (grade?.logConversion?.lutId && !options.lutPaths?.[grade.logConversion.lutId]) {
    options.warnings?.push(
      `Log conversion LUT "${grade.logConversion.lutId}" is unavailable; the sampled curve fallback was used.`
    );
  }
  const intensity = Math.max(0, Math.min(1, grade?.lut?.intensity ?? 1));
  const before = options.beforeFilters.trim();
  const after = options.afterFilters.trim();

  if (lutPath && intensity > 0 && intensity < 1 - 1e-6) {
    const { lut: _lut, ...gradeWithoutLut } = grade!;
    const preLook = buildSegmentLookFilters(
      { grade: { ...gradeWithoutLut, vignette: 0 }, effect: "none" },
      { lutPaths: options.lutPaths }
    );
    const vignette = grade && grade.vignette > 0
      ? `vignette=angle=PI/${(5 - grade.vignette * 3).toFixed(3)}`
      : "";
    const effect = segment.effect && segment.effect !== "none"
      ? EFFECT_FILTERS[segment.effect](Math.max(0, Math.min(1, segment.effectIntensity ?? 0.6)))
      : "";
    const postLook = [vignette, effect].filter(Boolean).join(",");
    const preText = [before, preLook].filter(Boolean).join(",");
    const postText = [postLook, after].filter(Boolean).join(",");
    const base = `${options.outputLabel}_base`;
    const lutIn = `${options.outputLabel}_lutin`;
    const lutOut = `${options.outputLabel}_lutout`;
    const blendOut = postText ? `${options.outputLabel}_blend` : options.outputLabel;
    const statements = [
      `[${options.inputLabel}]${preText ? `${preText},` : ""}format=yuv444p,split=2[${base}][${lutIn}]`,
      `[${lutIn}]lut3d=file='${escapeLutFilterPath(lutPath)}':interp=tetrahedral,format=yuv444p[${lutOut}]`,
      `[${base}][${lutOut}]blend=all_mode=normal:all_opacity=${intensity.toFixed(3)}[${blendOut}]`,
    ];
    if (postText) statements.push(`[${blendOut}]${postText}[${options.outputLabel}]`);
    return statements;
  }

  let linearSegment = segment;
  if (grade?.lut && intensity <= 0) {
    const { lut: _lut, ...gradeWithoutLut } = grade;
    linearSegment = { ...segment, grade: gradeWithoutLut };
  }
  const lookFilters = buildSegmentLookFilters(linearSegment, { lutPaths: options.lutPaths });
  const all = [before, lookFilters, after].filter(Boolean).join(",");
  return [`[${options.inputLabel}]${all || "null"}[${options.outputLabel}]`];
}

export const VideoEditTrackClipSchema = z.object({
  clipNumber: z.number().int().min(1).max(5),
  sourceStartSeconds: z.number().finite().min(0),
  sourceEndSeconds: z.number().finite().positive(),
  timelineStartSeconds: z.number().finite().min(0),
  speed: z.number().finite().min(0.25).max(2).default(1),
  /** Optional speed ramp over the clip's source time (Gap 4). */
  speedCurve: VideoEditSpeedCurveSchema.optional(),
  /** Optional held frame, exclusive with speedCurve (Gap 4). */
  freezeFrame: VideoEditFreezeFrameSchema.optional(),
  /** Keep audio at normal speed when part of the clip runs below 0.5x (Gap 4). */
  keepAudioNatural: z.boolean().optional(),
  volume: z.number().finite().min(0).max(2).default(1),
  pan: z.number().finite().min(-1).max(1).optional(),
  muted: z.boolean().optional(),
  grade: VideoEditGradeSchema.optional(),
  effect: z.enum(VIDEO_EDIT_EFFECTS).optional(),
  effectIntensity: z.number().finite().min(0).max(1).optional(),
  cameraProfileId: z.string().trim().min(1).max(120).optional(),
  motion: VideoEditMotionSchema.optional(),
  /** Gap 5: per-clip lens correction override. */
  lensCorrection: VideoLensCorrectionSchema.optional(),
}).strict();

/**
 * An absolute-positioned timeline track. V1/A1 are the base `segments` sequence;
 * these tracks sit above it, which is what gives the editor gaps, overwrite and
 * independent mute/solo per track.
 */
export const VIDEO_EDIT_AUDIO_INSERTS = [
  "eq",
  "highpass",
  "lowpass",
  "compressor",
  "gate",
  "deesser",
  "limiter",
  "chorus",
  "spatial",
] as const;

export type VideoEditAudioInsert = {
  type: (typeof VIDEO_EDIT_AUDIO_INSERTS)[number];
  frequency?: number;
  gainDb?: number;
  q?: number;
  thresholdDb?: number;
  ratio?: number;
  attackMs?: number;
  releaseMs?: number;
};

export const VideoEditAudioInsertSchema: z.ZodType<VideoEditAudioInsert> = z.object({
  type: z.enum(VIDEO_EDIT_AUDIO_INSERTS),
  frequency: z.number().finite().min(20).max(20000).optional(),
  gainDb: z.number().finite().min(-24).max(24).optional(),
  q: z.number().finite().min(0.1).max(10).optional(),
  thresholdDb: z.number().finite().min(-60).max(0).optional(),
  ratio: z.number().finite().min(1).max(20).optional(),
  attackMs: z.number().finite().min(0.01).max(500).optional(),
  releaseMs: z.number().finite().min(5).max(2000).optional(),
}).strict();

/** A mix bus: submixes and FX returns. Buses feed the master, not each other. */
export const VideoEditAudioBusSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["submix", "fx"]),
  output: z.string().trim().min(1).max(40).optional(),
  /** A muted bus drops its inputs; a soloed bus mutes the other buses. */
  muted: z.boolean().optional(),
  solo: z.boolean().optional(),
  faderDb: z.number().finite().min(-60).max(12).optional(),
  reverb: z.object({
    decaySeconds: z.number().finite().min(0.1).max(10),
    wet: z.number().finite().min(0).max(1),
  }).strict().optional(),
  delay: z.object({
    timeMs: z.number().finite().min(1).max(2000),
    feedback: z.number().finite().min(0).max(0.95),
    wet: z.number().finite().min(0).max(1),
  }).strict().optional(),
}).strict();

export const VIDEO_EDIT_AUTOMATION_MODES = ["off", "read", "touch", "latch", "write"] as const;

export const VideoEditTrackSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["video", "audio"]),
  enabled: z.boolean().default(true),
  locked: z.boolean().default(false),
  solo: z.boolean().default(false),
  muted: z.boolean().default(false),
  /** Sync lock: inserts on other tracks ripple this track's clips too. */
  syncLock: z.boolean().optional(),
  volume: z.number().finite().min(0).max(2).optional(),
  pan: z.number().finite().min(-1).max(1).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  inserts: z.array(VideoEditAudioInsertSchema).max(4).optional(),
  sends: z.array(z.object({
    busId: z.string().trim().min(1).max(40),
    levelDb: z.number().finite().min(-60).max(6),
  }).strict()).max(2).optional(),
  output: z.string().trim().min(1).max(40).optional(),
  automation: z.enum(VIDEO_EDIT_AUTOMATION_MODES).optional(),
  volumeKeyframes: z.array(z.object({
    atSeconds: z.number().finite().min(0),
    volume: z.number().finite().min(0).max(2),
  }).strict()).min(2).max(12).optional(),
  clips: z.array(VideoEditTrackClipSchema).max(40).default([]),
}).strict();

/**
 * A compound clip. It stores its children relative to its own start so the whole
 * nest can be moved; the renderer and interchange exporters flatten it into a
 * normal track clip list without mutating the saved plan.
 */
export const VideoEditNestedSequenceSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  trackId: z.string().trim().min(1).max(40),
  timelineStartSeconds: z.number().finite().min(0),
  clips: z.array(VideoEditTrackClipSchema).max(40).default([]),
}).strict();

export const VideoEditPlanSchema = z.object({
  title: z.string().trim().min(1).max(80),
  /** Plain-language summary of what the edit does and why. */
  summary: z.string().trim().min(1).max(500).optional(),
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]),
  frameRate: z.union([
    z.literal(23.976),
    z.literal(24),
    z.literal(25),
    z.literal(29.97),
    z.literal(30),
    z.literal(50),
    z.literal(59.94),
    z.literal(60),
  ]).default(30),
  quality: z.enum(["preview", "high", "4k"]).default("preview"),
  /** Preview renders may decode proxies; high and 4k always decode originals. */
  renderSource: z.enum(["proxy", "original"]).optional(),
  framing: z.enum(["fit", "fill"]).default("fit"),
  /** Where to crop when framing is "fill". */
  reframeAnchor: z.enum(["center", "top", "bottom", "left", "right"]).optional(),
  style: z.enum(["natural", "warm", "cinematic"]),
  /** Camera profile applied to the sequence; its values are materialised into segment grades. */
  cameraProfileId: z.string().trim().min(1).max(120).optional(),
  /** Frozen camera profile definitions captured when a job is queued or saved. */
  cameraProfileSnapshots: z.array(z.object({
    id: z.string().trim().min(1).max(120),
    slug: z.string().trim().min(1).max(120),
    definition: z.record(z.string(), z.json()),
  }).strict()).max(20).optional(),
  /** Multi-camera colour match report (docs/editor-production-gaps.md Gap 2). */
  matchReport: z.object({
    referenceClipNumber: z.number().int().min(1).max(5),
    strength: z.number().finite().min(0).max(1),
    generatedAt: z.string(),
    targets: z.array(z.object({
      clipNumber: z.number().int().min(1).max(5),
      confidence: z.number().finite().min(0).max(1),
      warnings: z.array(z.string()),
    }).strict()).max(5),
  }).strict().optional(),
  audio: z.enum(["original", "mute", "music", "mix"]).default("original"),
  musicVolume: z.number().finite().min(0).max(2).default(0.25),
  transition: z.enum(VIDEO_EDIT_TRANSITIONS).default("cut"),
  transitionDurationSeconds: z.number().finite().min(0.1).max(1.5).default(0.3),
  segments: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
    speed: z.number().finite().min(0.25).max(2).default(1),
    /** Optional speed ramp over the segment's source time (Gap 4). */
    speedCurve: VideoEditSpeedCurveSchema.optional(),
    /** Optional held frame, exclusive with speedCurve (Gap 4). */
    freezeFrame: VideoEditFreezeFrameSchema.optional(),
    /** Keep audio at normal speed when part of the clip runs below 0.5x (Gap 4). */
    keepAudioNatural: z.boolean().optional(),
    /** Gap 5: two-pass video stabilization. Omit or mode "none" for no stabilization. */
    stabilize: VideoStabilizeSchema.optional(),
    /** Gap 5: per-clip lens correction override (wins over the camera profile). */
    lensCorrection: VideoLensCorrectionSchema.optional(),
    volume: z.number().finite().min(0).max(2).default(1),
    hardCutAfter: z.boolean().default(false),
    grade: VideoEditGradeSchema.optional(),
    cameraProfileId: z.string().trim().min(1).max(120).optional(),
    effect: z.enum(VIDEO_EDIT_EFFECTS).optional(),
    effectIntensity: z.number().finite().min(0).max(1).optional(),
    /** Remove a rectangle from the picture with FFmpeg delogo. Coordinates are in output pixels. */
    objectRemoval: z.object({
      x: z.number().int().min(1).max(8192),
      y: z.number().int().min(1).max(8192),
      width: z.number().int().min(2).max(8192),
      height: z.number().int().min(2).max(8192),
    }).strict().optional(),
    motion: VideoEditMotionSchema.optional(),
    keyframes: z.array(VideoEditMotionKeyframeSchema).min(2).max(12).optional(),
    pan: z.number().finite().min(-1).max(1).optional(),
    fadeInSeconds: z.number().finite().min(0).max(10).optional(),
    fadeOutSeconds: z.number().finite().min(0).max(10).optional(),
    volumeKeyframes: z.array(z.object({
      atSeconds: z.number().finite().min(0),
      volume: z.number().finite().min(0).max(2),
    }).strict()).min(2).max(12).optional(),
  }).strict()).min(1).max(12),
  videoLayers: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    sourceStartSeconds: z.number().finite().min(0),
    sourceEndSeconds: z.number().finite().positive(),
    timelineStartSeconds: z.number().finite().min(0),
    speed: z.number().finite().min(0.25).max(2).default(1),
    scale: z.number().finite().min(0.15).max(1).default(0.3),
    position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).default("top-right"),
    blend: z.enum(VIDEO_EDIT_BLEND_MODES).optional(),
  }).strict()).max(6).default([]),
  tracks: z.array(VideoEditTrackSchema).max(6).optional(),
  /** Source patching: the video and audio track that receive new clips. */
  targeting: z.object({
    videoTrackId: z.string().trim().min(1).max(40).optional(),
    audioTrackId: z.string().trim().min(1).max(40).optional(),
  }).strict().optional(),
  nestedSequences: z.array(VideoEditNestedSequenceSchema).max(4).optional(),
  audioBuses: z.array(VideoEditAudioBusSchema).max(4).optional(),
  overlays: z.array(z.object({
    text: z.string().trim().min(1).max(120)
      .refine((text) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text), "Text contains unsupported control characters."),
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
    position: z.enum(["top", "center", "bottom"]),
    fontFamily: z.string().regex(VIDEO_EDIT_FONT_FAMILY_PATTERN, "Unsupported font family.").optional(),
    fontSizeRatio: z.number().finite().min(0.02).max(0.12).optional(),
    fontWeight: z.union([z.literal(400), z.literal(600), z.literal(700), z.literal(900)]).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    uppercase: z.boolean().optional(),
    align: z.enum(["left", "center", "right"]).optional(),
    offsetX: z.number().finite().min(-0.4).max(0.4).optional(),
    offsetY: z.number().finite().min(-0.4).max(0.4).optional(),
    outlineColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    outlineWidth: z.number().finite().min(0).max(6).optional(),
    backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    backgroundOpacity: z.number().finite().min(0).max(1).optional(),
    shadow: z.boolean().optional(),
    letterSpacing: z.number().finite().min(-0.1).max(0.5).optional(),
    italic: z.boolean().optional(),
    smallCaps: z.boolean().optional(),
  }).strict()).max(8).default([]),
  shapes: z.array(z.object({
    kind: z.enum(["rect", "ellipse", "polygon", "path"]),
    x: z.number().finite().min(0).max(1).optional(),
    y: z.number().finite().min(0).max(1).optional(),
    width: z.number().finite().min(0.01).max(1).optional(),
    height: z.number().finite().min(0.01).max(1).optional(),
    points: z.array(z.object({
      x: z.number().finite().min(0).max(1),
      y: z.number().finite().min(0).max(1),
    })).min(3).max(24).optional(),
    path: z.string().trim().min(1).max(4000)
      .regex(/^[MmZzLlHhVvCcSsQqTtAa0-9+\-.,\s]*$/, "SVG path contains unsupported characters.")
      .optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
    opacity: z.number().finite().min(0).max(1).default(1),
    rotation: z.number().finite().min(-180).max(180).default(0),
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
  }).strict().refine((shape) =>
    shape.kind === "polygon"
      ? Array.isArray(shape.points) && shape.points.length >= 3
      : shape.kind === "path"
        ? typeof shape.path === "string" && shape.path.length > 0
        : shape.x !== undefined && shape.y !== undefined && shape.width !== undefined && shape.height !== undefined,
    { message: "Shape geometry is incomplete for its kind." }
  )).max(8).optional(),
  markers: z.array(z.object({
    timeSeconds: z.number().finite().min(0),
    label: z.string().trim().max(80),
  }).strict()).max(50).default([]),
  captions: z.array(z.object({
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
    text: z.string().trim().min(1).max(200)
      .refine((text) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text), "Caption text contains unsupported control characters."),
    speaker: z.string().trim().min(1).max(80).optional(),
  }).strict()).max(200).optional(),
  captionStyle: z.object({
    position: z.enum(["top", "center", "bottom"]).optional(),
    fontFamily: z.string().regex(VIDEO_EDIT_FONT_FAMILY_PATTERN, "Unsupported font family.").optional(),
    fontSizeRatio: z.number().finite().min(0.02).max(0.12).optional(),
    fontWeight: z.union([z.literal(400), z.literal(600), z.literal(700), z.literal(900)]).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    outlineColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    outlineWidth: z.number().finite().min(0).max(6).optional(),
    backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    backgroundOpacity: z.number().finite().min(0).max(1).optional(),
    shadow: z.boolean().optional(),
    letterSpacing: z.number().finite().min(-0.1).max(0.5).optional(),
    italic: z.boolean().optional(),
    smallCaps: z.boolean().optional(),
  }).strict().optional(),
  codec: z.enum(VIDEO_EDIT_CODECS).optional(),
  masterVolume: z.number().finite().min(0).max(2).optional(),
  normalizeLoudness: z.boolean().optional(),
  /** Output channel layout for the final audio mix. */
  audioOutputLayout: z.enum(["mono", "stereo", "5.1"]).optional(),
  /** Stereo width/spatial spread (1 = normal, 0 = mono image, 2 = wide). */
  audioSpatialWidth: z.number().finite().min(0).max(2).optional(),
  /** Gap 10: platform export preset applied to this render. */
  exportPresetId: z.enum([
    "youtube_1080p",
    "youtube_4k",
    "instagram_reel",
    "tiktok",
    "web_1080p",
    "master_archive",
    "broadcast_1080p",
  ]).optional(),
  /** Gap 10: caption delivery mode. Defaults to the preset caption mode. */
  captionDelivery: z.enum(VIDEO_CAPTION_DELIVERY_MODES).optional(),
  /** Gap 10: cover image. A frame time in seconds, or an asset key. */
  posterFrame: z.object({
    source: z.enum(["frame", "asset"]),
    timeSeconds: z.number().finite().min(0).optional(),
    assetKey: z.string().trim().min(1).max(120).optional(),
  }).strict().optional(),
  /** Render only part of the sequence, measured on the finished timeline. */
  exportRange: z.object({
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
  }).strict().optional(),
  audioChain: z.object({
    gainTrimDb: z.number().finite().min(-12).max(12).optional(),
    highpassHz: z.number().finite().min(20).max(2000).optional(),
    lowpassHz: z.number().finite().min(1000).max(20000).optional(),
    /** Narrow notch for mains hum and its second harmonic. */
    humHz: z.enum(["50", "60", "none"]).optional(),
    eq: z.array(z.object({
      frequency: z.number().finite().min(20).max(20000),
      gain: z.number().finite().min(-20).max(20),
      width: z.number().finite().min(0.1).max(4).optional(),
    }).strict()).max(5).optional(),
    compressor: z.boolean().optional(),
    limiter: z.boolean().optional(),
    deEsser: z.union([z.boolean(), VideoDeEsserSettingsSchema]).optional(),
    denoise: z.boolean().optional(),
    /** 0..1 denoise amount. Absent keeps the legacy fixed afftdn setting. */
    denoiseStrength: z.number().finite().min(0).max(1).optional(),
    /** Gap 6: speech cleanup stages. Old plans without these fields behave as before. */
    voiceIsolation: VideoVoiceIsolationSchema.optional(),
    deReverb: VideoDeReverbSchema.optional(),
    noisePrint: VideoNoisePrintSchema.optional(),
    loudnessTarget: VideoLoudnessTargetSchema.optional(),
  }).strict().optional(),
  duckMusic: z.boolean().optional(),
  duckAmountDb: z.number().finite().min(-30).max(0).optional(),
  /** Gap 8: brand kit reference plus the snapshot taken when it was applied. */
  brandKitId: z.string().trim().min(1).max(120).optional(),
  brandKitVersion: z.number().int().min(1).optional(),
  brandKitSnapshot: BrandKitSnapshotSchema.optional(),
  /** Image overlays (logos, corner bugs) drawn above the program video. */
  images: z.array(BrandKitImageOverlaySchema).max(6).optional(),
}).strict();

export type VideoEditPlan = z.infer<typeof VideoEditPlanSchema>;
export type VideoEditPlanSnapshot = NonNullable<VideoEditPlan["cameraProfileSnapshots"]>[number];
export type VideoEditCaptionStyle = NonNullable<VideoEditPlan["captionStyle"]>;

const EXACT_FRAME_RATES: Record<number, number> = {
  23.976: 24_000 / 1_001,
  29.97: 30_000 / 1_001,
  59.94: 60_000 / 1_001,
};

export function getFramesPerSecond(frameRate: number): number {
  return EXACT_FRAME_RATES[frameRate] ?? frameRate;
}

export function getFfmpegFrameRate(frameRate: number): string {
  if (frameRate === 23.976) return "24000/1001";
  if (frameRate === 29.97) return "30000/1001";
  if (frameRate === 59.94) return "60000/1001";
  return String(frameRate);
}

export function getFfmpegTimebase(frameRate: number): string {
  if (frameRate === 23.976) return "1001/24000";
  if (frameRate === 29.97) return "1001/30000";
  if (frameRate === 59.94) return "1001/60000";
  return `1/${frameRate}`;
}

export function getMinimumSegmentDuration(frameRate: number): number {
  const exactFrameRate = getFramesPerSecond(frameRate);
  return Math.ceil(0.5 * exactFrameRate - 1e-6) / exactFrameRate;
}

export function snapSecondsToFrame(seconds: number, frameRate: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(frameRate) || frameRate <= 0) {
    throw new Error("Time must be finite and the frame rate must be positive.");
  }
  const exactFrameRate = getFramesPerSecond(frameRate);
  return Number((Math.round(seconds * exactFrameRate) / exactFrameRate).toFixed(6));
}

export function snapTransitionToFrame(seconds: number, frameRate: number): number {
  const exactFrameRate = getFramesPerSecond(frameRate);
  const minimumFrames = Math.ceil(0.1 * exactFrameRate - 1e-6);
  const maximumFrames = Math.floor(1.5 * exactFrameRate + 1e-6);
  const frames = Math.min(maximumFrames, Math.max(minimumFrames, Math.round(seconds * exactFrameRate)));
  return Number((frames / exactFrameRate).toFixed(6));
}

export function snapVideoLayerTimelineStart(
  layer: VideoEditPlan["videoLayers"][number],
  requestedStartSeconds: number,
  outputDurationSeconds: number,
  frameRate: number
): number {
  const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
  const maximumStart = Math.max(0, outputDurationSeconds - layerDuration);
  const exactFrameRate = getFramesPerSecond(frameRate);
  const maximumFrameAlignedStart = Math.floor(maximumStart * exactFrameRate + 1e-6) / exactFrameRate;
  return Math.min(
    maximumFrameAlignedStart,
    Math.max(0, snapSecondsToFrame(requestedStartSeconds, frameRate))
  );
}

const OUTPUT_SIZES: Record<
  VideoEditPlan["quality"],
  Record<VideoEditPlan["aspectRatio"], [number, number]>
> = {
  preview: {
    "16:9": [1280, 720],
    "9:16": [720, 1280],
    "1:1": [1080, 1080],
  },
  high: {
    "16:9": [1920, 1080],
    "9:16": [1080, 1920],
    "1:1": [1440, 1440],
  },
  "4k": {
    "16:9": [3840, 2160],
    "9:16": [2160, 3840],
    "1:1": [2160, 2160],
  },
};

function getOutputSize(
  aspectRatio: VideoEditPlan["aspectRatio"],
  quality: VideoEditPlan["quality"]
): [number, number] {
  return OUTPUT_SIZES[quality][aspectRatio];
}

export function getVideoEditOutputSize(
  aspectRatio: VideoEditPlan["aspectRatio"],
  quality: VideoEditPlan["quality"]
): [number, number] {
  return getOutputSize(aspectRatio, quality);
}

const STYLE_FILTERS: Record<VideoEditPlan["style"], string> = {
  natural: "eq=contrast=1.02:saturation=1.02",
  warm: "colorbalance=rs=0.05:gs=0.01:bs=-0.04,eq=saturation=1.05",
  cinematic: "eq=contrast=1.1:saturation=0.9:brightness=-0.02",
};

export function getVideoEditDuration(plan: VideoEditPlan): number {
  const segmentDuration = plan.segments.reduce(
    (total, segment) => total + getSegmentOutputDuration(segment),
    0
  );
  const transitionOverlap = plan.transition === "cut"
    ? 0
    : plan.segments.slice(0, -1).reduce(
      (total, segment) => total + (segment.hardCutAfter ? 0 : plan.transitionDurationSeconds),
      0
    );
  return segmentDuration - transitionOverlap;
}

/** Length of the file the renderer will actually write, honouring an export range. */
export function getVideoEditExportDuration(plan: VideoEditPlan): number {
  if (!plan.exportRange) return getVideoEditDuration(plan);
  return plan.exportRange.endSeconds - plan.exportRange.startSeconds;
}

export function getVideoSegmentStartSeconds(plan: VideoEditPlan, index: number): number {
  if (!Number.isInteger(index) || index < 0 || index >= plan.segments.length) {
    throw new Error("The requested timeline segment does not exist.");
  }
  return plan.segments.slice(0, index).reduce((start, segment) => {
    const duration = getSegmentOutputDuration(segment);
    const overlap = plan.transition !== "cut" && !segment.hardCutAfter
      ? plan.transitionDurationSeconds
      : 0;
    return start + duration - overlap;
  }, 0);
}

export function getTrackClipDuration(
  clip: { sourceStartSeconds: number; sourceEndSeconds: number; speed: number } & VideoEditSpeedTiming
): number {
  return getSegmentOutputDuration(clip);
}

/**
 * Tracks as the renderer and exporters see them: the saved tracks plus every
 * nested sequence expanded into absolute clips on its parent track. Nesting
 * stays non-destructive in the saved plan because this never mutates it.
 */
export function getRenderableTracks(
  plan: Pick<VideoEditPlan, "tracks" | "nestedSequences">
): NonNullable<VideoEditPlan["tracks"]> {
  const tracks = plan.tracks ?? [];
  const nests = plan.nestedSequences ?? [];
  if (nests.length === 0) return tracks;

  return tracks.map((track) => {
    const nestedClips = nests
      .filter((nest) => nest.trackId === track.id)
      .flatMap((nest) => nest.clips.map((clip) => ({
        ...clip,
        timelineStartSeconds: Number((clip.timelineStartSeconds + nest.timelineStartSeconds).toFixed(6)),
      })));
    if (nestedClips.length === 0) return track;
    return {
      ...track,
      clips: [...track.clips, ...nestedClips].sort(
        (left, right) => left.timelineStartSeconds - right.timelineStartSeconds
      ),
    };
  });
}

export function splitVideoEditPlanAtTime(plan: VideoEditPlan, requestedTimeSeconds: number): VideoEditPlan {
  if (plan.segments.length >= 12) {
    throw new Error("A timeline can contain at most 12 segments.");
  }
  const timeSeconds = snapSecondsToFrame(requestedTimeSeconds, plan.frameRate);
  let segmentIndex = -1;
  let segmentStart = 0;
  for (let index = plan.segments.length - 1; index >= 0; index -= 1) {
    const start = getVideoSegmentStartSeconds(plan, index);
    const segment = plan.segments[index];
    if (!segment) continue;
    const duration = getSegmentOutputDuration(segment);
    if (timeSeconds >= start && timeSeconds < start + duration) {
      segmentIndex = index;
      segmentStart = start;
      break;
    }
  }
  const segment = plan.segments[segmentIndex];
  if (!segment) {
    throw new Error("Place the playhead inside a clip before splitting.");
  }
  if (segment.speedCurve || segment.freezeFrame) {
    throw new Error("Clear the speed ramp or freeze frame before splitting this clip.");
  }

  const splitSourceSeconds = snapSecondsToFrame(
    segment.startSeconds + getSourceTimeForOutputTime(segment, timeSeconds - segmentStart),
    plan.frameRate
  );
  const minimumDuration = getMinimumSegmentDuration(plan.frameRate);
  if (
    splitSourceSeconds - segment.startSeconds < minimumDuration - 1e-6 ||
    segment.endSeconds - splitSourceSeconds < minimumDuration - 1e-6
  ) {
    throw new Error("Move the playhead at least half a second inside the clip before splitting.");
  }

  const segments = [...plan.segments];
  segments.splice(
    segmentIndex,
    1,
    { ...segment, endSeconds: splitSourceSeconds, hardCutAfter: true },
    { ...segment, startSeconds: splitSourceSeconds }
  );
  return { ...plan, segments };
}

export function validateVideoEditPlan(
  input: unknown,
  clipDurations: number[],
  options: { hasMusicTrack?: boolean } = {}
): VideoEditPlan {
  const parsedPlan = VideoEditPlanSchema.parse(input);
  const plan: VideoEditPlan = {
    ...parsedPlan,
    transitionDurationSeconds: snapTransitionToFrame(
      parsedPlan.transitionDurationSeconds,
      parsedPlan.frameRate
    ),
    segments: parsedPlan.segments.map((segment) => {
      const clipDuration = clipDurations[segment.clipNumber - 1];
      const snappedEnd = snapSecondsToFrame(segment.endSeconds, parsedPlan.frameRate);
      const startSeconds = snapSecondsToFrame(segment.startSeconds, parsedPlan.frameRate);
      const frameAlignedEnd = clipDuration === undefined || segment.endSeconds > clipDuration
        ? snappedEnd
        : Math.min(
          snappedEnd,
          Math.floor(clipDuration * getFramesPerSecond(parsedPlan.frameRate) + 1e-6) /
              getFramesPerSecond(parsedPlan.frameRate)
        );
      const freezeFrame = segment.freezeFrame;
      return {
        ...segment,
        startSeconds,
        endSeconds: clipDuration !== undefined &&
          segment.endSeconds <= clipDuration &&
          frameAlignedEnd - startSeconds < 0.5
          ? clipDuration
          : frameAlignedEnd,
        // Freeze frame owns the visual/audio timing; keepAudioNatural is not meaningful in that mode.
        ...(freezeFrame ? { keepAudioNatural: undefined } : {}),
      };
    }),
    videoLayers: parsedPlan.videoLayers.map((layer) => {
      const clipDuration = clipDurations[layer.clipNumber - 1];
      const sourceStartSeconds = snapSecondsToFrame(layer.sourceStartSeconds, parsedPlan.frameRate);
      const snappedEnd = snapSecondsToFrame(layer.sourceEndSeconds, parsedPlan.frameRate);
      const frameAlignedEnd = clipDuration === undefined || layer.sourceEndSeconds > clipDuration
        ? snappedEnd
        : Math.min(
          snappedEnd,
          Math.floor(clipDuration * getFramesPerSecond(parsedPlan.frameRate) + 1e-6) /
            getFramesPerSecond(parsedPlan.frameRate)
        );
      return {
        ...layer,
        sourceStartSeconds,
        sourceEndSeconds: clipDuration !== undefined &&
          layer.sourceEndSeconds <= clipDuration &&
          frameAlignedEnd - sourceStartSeconds < 0.5
          ? clipDuration
          : frameAlignedEnd,
        timelineStartSeconds: snapSecondsToFrame(layer.timelineStartSeconds, parsedPlan.frameRate),
      };
    }),
    overlays: parsedPlan.overlays.map((overlay) => ({
      ...overlay,
      startSeconds: snapSecondsToFrame(overlay.startSeconds, parsedPlan.frameRate),
      endSeconds: snapSecondsToFrame(overlay.endSeconds, parsedPlan.frameRate),
    })),
    markers: parsedPlan.markers.map((marker) => ({
      ...marker,
      timeSeconds: snapSecondsToFrame(marker.timeSeconds, parsedPlan.frameRate),
    })),
    captions: parsedPlan.captions?.map((caption) => ({
      ...caption,
      startSeconds: snapSecondsToFrame(caption.startSeconds, parsedPlan.frameRate),
      endSeconds: snapSecondsToFrame(caption.endSeconds, parsedPlan.frameRate),
    })),
    tracks: parsedPlan.tracks?.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => ({
        ...clip,
        sourceStartSeconds: snapSecondsToFrame(clip.sourceStartSeconds, parsedPlan.frameRate),
        sourceEndSeconds: snapSecondsToFrame(clip.sourceEndSeconds, parsedPlan.frameRate),
        timelineStartSeconds: snapSecondsToFrame(clip.timelineStartSeconds, parsedPlan.frameRate),
        ...(clip.freezeFrame ? { keepAudioNatural: undefined } : {}),
      })),
    })),
    nestedSequences: parsedPlan.nestedSequences?.map((nest) => ({
      ...nest,
      timelineStartSeconds: snapSecondsToFrame(nest.timelineStartSeconds, parsedPlan.frameRate),
      clips: nest.clips.map((clip) => ({
        ...clip,
        sourceStartSeconds: snapSecondsToFrame(clip.sourceStartSeconds, parsedPlan.frameRate),
        sourceEndSeconds: snapSecondsToFrame(clip.sourceEndSeconds, parsedPlan.frameRate),
        timelineStartSeconds: snapSecondsToFrame(clip.timelineStartSeconds, parsedPlan.frameRate),
      })),
    })),
  };
  const segmentDurations: number[] = [];

  for (const segment of plan.segments) {
    const clipDuration = clipDurations[segment.clipNumber - 1];
    if (clipDuration === undefined) {
      throw new Error(`The edit plan references unavailable clip ${segment.clipNumber}.`);
    }
    if (segment.endSeconds > clipDuration) {
      throw new Error(`Clip ${segment.clipNumber} edit range exceeds its duration.`);
    }
    if (segment.endSeconds - segment.startSeconds < 0.5) {
      throw new Error(`Clip ${segment.clipNumber} edit range must be at least 0.5 seconds.`);
    }
    const speedIssue = validateSpeedTiming(segment, segment.startSeconds, segment.endSeconds);
    if (speedIssue) throw new Error(speedIssue);
    const segmentDuration = getSegmentOutputDuration(segment);
    segmentDurations.push(segmentDuration);

    if (segment.keyframes) {
      let previousTime = -1;
      for (const keyframe of segment.keyframes) {
        if (keyframe.atSeconds <= previousTime + 1e-6) {
          throw new Error("Motion keyframes must be in ascending time order.");
        }
        previousTime = keyframe.atSeconds;
      }
      if (previousTime > segmentDuration + 1e-3) {
        throw new Error("Motion keyframes must stay inside the segment's duration.");
      }
    }

    if (segment.volumeKeyframes) {
      let previousTime = -1;
      for (const keyframe of segment.volumeKeyframes) {
        if (keyframe.atSeconds <= previousTime + 1e-6) {
          throw new Error("Volume keyframes must be in ascending time order.");
        }
        previousTime = keyframe.atSeconds;
      }
      if (previousTime > segmentDuration + 1e-3) {
        throw new Error("Volume keyframes must stay inside the segment's duration.");
      }
    }

    if ((segment.fadeInSeconds ?? 0) + (segment.fadeOutSeconds ?? 0) > segmentDuration) {
      throw new Error("Audio fades must be shorter than the segment.");
    }
  }

  for (const layer of plan.videoLayers) {
    const clipDuration = clipDurations[layer.clipNumber - 1];
    if (clipDuration === undefined) {
      throw new Error(`The video layer references unavailable clip ${layer.clipNumber}.`);
    }
    if (layer.sourceEndSeconds > clipDuration) {
      throw new Error(`Video layer source range exceeds clip ${layer.clipNumber}'s duration.`);
    }
    if (layer.sourceEndSeconds - layer.sourceStartSeconds < 0.5) {
      throw new Error("Video layer source range must be at least 0.5 seconds.");
    }
  }

  if ((plan.audio === "music" || plan.audio === "mix") && !options.hasMusicTrack) {
    throw new Error("Upload a music track before choosing music audio.");
  }

  if (plan.transition !== "cut") {
    for (let boundary = 1; boundary < plan.segments.length; boundary += 1) {
      if (plan.segments[boundary - 1]?.hardCutAfter) continue;
      if (
        plan.transitionDurationSeconds >= segmentDurations[boundary - 1] ||
        plan.transitionDurationSeconds >= segmentDurations[boundary]
      ) {
        throw new Error("Transition duration must be shorter than every segment it affects.");
      }
    }
  }

  const outputDuration = getVideoEditDuration(plan);
  if (outputDuration > MAX_VIDEO_EDIT_DURATION_SECONDS) {
    throw new Error("The edit is longer than the 60-minute export limit.");
  }

  const busIds = new Set<string>();
  for (const bus of plan.audioBuses ?? []) {
    if (busIds.has(bus.id)) {
      throw new Error(`Mix bus ${bus.name} is defined twice.`);
    }
    busIds.add(bus.id);
  }
  for (const bus of plan.audioBuses ?? []) {
    if (bus.output && bus.output !== "master" && !busIds.has(bus.output)) {
      throw new Error(`Mix bus ${bus.name} outputs to an unknown mix bus.`);
    }
  }
  // Detect routing cycles between buses.
  for (const bus of plan.audioBuses ?? []) {
    const visited = new Set<string>();
    let current = bus.id;
    while (current) {
      if (visited.has(current)) {
        throw new Error(`Mix bus routing contains a cycle.`);
      }
      visited.add(current);
      const next = (plan.audioBuses ?? []).find((candidate) => candidate.id === current)?.output;
      if (!next || next === "master") break;
      current = next;
    }
  }

  for (const track of plan.tracks ?? []) {
    for (const send of track.sends ?? []) {
      if (!busIds.has(send.busId)) {
        throw new Error(`Track ${track.name} sends to an unknown mix bus.`);
      }
    }
    if (track.output && track.output !== "master" && !busIds.has(track.output)) {
      throw new Error(`Track ${track.name} outputs to an unknown mix bus.`);
    }
    if (track.volumeKeyframes) {
      let previousTime = -1;
      for (const keyframe of track.volumeKeyframes) {
        if (keyframe.atSeconds <= previousTime + 1e-6) {
          throw new Error("Fader keyframes must be in ascending time order.");
        }
        previousTime = keyframe.atSeconds;
      }
    }
  }

  for (const [kind, trackId] of [
    ["video", plan.targeting?.videoTrackId],
    ["audio", plan.targeting?.audioTrackId],
  ] as const) {
    if (trackId === undefined || trackId === "V1" || trackId === "A1") continue;
    const target = (plan.tracks ?? []).find((track) => track.id === trackId);
    if (!target) {
      throw new Error(`Patching targets track ${trackId}, which does not exist.`);
    }
    if (target.kind !== kind) {
      throw new Error(`Patching targets ${kind} track ${target.name}, but it is a ${target.kind} track.`);
    }
  }

  for (const track of getRenderableTracks(plan)) {
    for (const clip of track.clips) {
      const clipDuration = clipDurations[clip.clipNumber - 1];
      if (clipDuration === undefined) {
        throw new Error(`Track ${track.name} references unavailable clip ${clip.clipNumber}.`);
      }
      if (clip.sourceEndSeconds > clipDuration) {
        throw new Error(`Track ${track.name} source range exceeds clip ${clip.clipNumber}'s duration.`);
      }
      if (clip.sourceEndSeconds - clip.sourceStartSeconds < 0.5) {
        throw new Error(`Track ${track.name} clips must be at least 0.5 seconds.`);
      }
      const clipSpeedIssue = validateSpeedTiming(clip, clip.sourceStartSeconds, clip.sourceEndSeconds);
      if (clipSpeedIssue) throw new Error(clipSpeedIssue);
      if (clip.timelineStartSeconds + getTrackClipDuration(clip) > outputDuration + 1e-3) {
        throw new Error(`Track ${track.name} clips must stay within the rendered video.`);
      }
    }

    const ordered = [...track.clips].sort(
      (left, right) => left.timelineStartSeconds - right.timelineStartSeconds
    );
    for (let index = 1; index < ordered.length; index += 1) {
      const previous = ordered[index - 1];
      const current = ordered[index];
      if (!previous || !current) continue;
      if (
        previous.timelineStartSeconds + getTrackClipDuration(previous) >
        current.timelineStartSeconds + 1e-3
      ) {
        throw new Error(`Track ${track.name} has overlapping clips. Trim or move them first.`);
      }
    }
  }

  for (const layer of plan.videoLayers) {
    const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
    if (layer.timelineStartSeconds + layerDuration > outputDuration) {
      throw new Error("Video layer timing must stay within the rendered video.");
    }
  }

  for (const overlay of plan.overlays) {
    if (overlay.endSeconds <= overlay.startSeconds) {
      throw new Error("Text overlay timing must stay within the rendered video.");
    }
    if (overlay.endSeconds > outputDuration) {
      // Tolerate sub-frame overshoot caused by independent snapping of overlay
      // and segment boundaries; clamp instead of rejecting the whole plan.
      if (overlay.endSeconds - outputDuration <= 0.05) {
        overlay.endSeconds = outputDuration;
      } else {
        throw new Error("Text overlay timing must stay within the rendered video.");
      }
    }
  }

  for (const shape of plan.shapes ?? []) {
    if (shape.endSeconds <= shape.startSeconds) {
      throw new Error("Each shape must end after it starts.");
    }
    if (shape.endSeconds > outputDuration) {
      if (shape.endSeconds - outputDuration <= 0.05) {
        shape.endSeconds = outputDuration;
      } else {
        throw new Error("Shapes must stay within the rendered video.");
      }
    }
  }

  for (const caption of plan.captions ?? []) {
    if (caption.endSeconds <= caption.startSeconds) {
      throw new Error("Each caption cue must end after it starts.");
    }
    if (caption.endSeconds > outputDuration) {
      // Tolerate sub-frame overshoot caused by independent snapping of caption
      // and segment boundaries; clamp instead of rejecting the whole plan.
      if (caption.endSeconds - outputDuration <= 0.05) {
        caption.endSeconds = outputDuration;
      } else {
        throw new Error("Caption cues must stay within the rendered video.");
      }
    }
  }

  for (const marker of plan.markers) {
    if (marker.timeSeconds > outputDuration) {
      throw new Error("Sequence markers must stay within the rendered video.");
    }
  }

  if (plan.exportRange) {
    const { startSeconds, endSeconds } = plan.exportRange;
    if (endSeconds <= startSeconds) {
      throw new Error("The export range must end after it starts.");
    }
    if (endSeconds - startSeconds < 0.2) {
      throw new Error("The export range must be at least 0.2 seconds long.");
    }
    if (endSeconds > outputDuration + 1e-6) {
      throw new Error("The export range must stay within the rendered video.");
    }
  }

  // Gap 10: hard platform limits are checked here, before the job can render.
  if (plan.exportPresetId) {
    const presetCheck = validateExportPresetForPlan({
      presetId: plan.exportPresetId,
      aspectRatio: plan.aspectRatio,
      codec: plan.codec,
      captionDelivery: plan.captionDelivery,
      posterFrame: plan.posterFrame,
      exportDurationSeconds: getVideoEditExportDuration(plan),
    });
    if (presetCheck.errors.length > 0) throw new Error(presetCheck.errors[0]);
  }

  return plan;
}

export function createManualVideoEditPlan(clipDurations: number[]): VideoEditPlan {
  if (clipDurations.length < 1 || clipDurations.length > 5) {
    throw new Error("A manual edit requires between one and five source clips.");
  }

  const segments = clipDurations.map((duration, index) => {
    if (!Number.isFinite(duration) || duration < 0.5) {
      throw new Error(`Source clip ${index + 1} must be at least 0.5 seconds long.`);
    }

    return {
      clipNumber: index + 1,
      startSeconds: 0,
      endSeconds: Math.min(duration, 6),
      speed: 1,
      volume: 1,
      hardCutAfter: false,
    };
  });

  return validateVideoEditPlan({
    title: "Manual starter cut",
    aspectRatio: "16:9",
    frameRate: 30,
    quality: "preview",
    framing: "fit",
    reframeAnchor: "center",
    style: "natural",
    audio: "original",
    musicVolume: 0.25,
    transition: "cut",
    transitionDurationSeconds: 0.3,
    segments,
    videoLayers: [],
    overlays: [],
    markers: [],
  }, clipDurations);
}

function escapeXmlText(text: string): string {
  return text.replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export const VIDEO_EDIT_FONT_STACKS: Record<"sans" | "serif" | "mono", string> = {
  sans: "Arial, Helvetica, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "'Courier New', monospace",
};

export function resolveTextFontStack(style: Pick<VideoEditTextStyle, "fontFamily" | "fontFamilyStack">): string {
  if (style.fontFamily?.startsWith("kit:")) {
    return style.fontFamilyStack ?? VIDEO_EDIT_FONT_STACKS.sans;
  }
  if (style.fontFamily && style.fontFamily in VIDEO_EDIT_FONT_STACKS) {
    return VIDEO_EDIT_FONT_STACKS[style.fontFamily as keyof typeof VIDEO_EDIT_FONT_STACKS];
  }
  return VIDEO_EDIT_FONT_STACKS.sans;
}

export interface VideoEditTextStyle {
  fontFamily?: string;
  /** Resolved CSS stack for a kit font; falls back to the sans stack when omitted. */
  fontFamilyStack?: string;
  fontSizeRatio?: number;
  fontWeight?: 400 | 600 | 700 | 900;
  color?: string;
  uppercase?: boolean;
  align?: "left" | "center" | "right";
  offsetX?: number;
  offsetY?: number;
  outlineColor?: string;
  outlineWidth?: number;
  backgroundColor?: string;
  backgroundOpacity?: number;
  shadow?: boolean;
  /** Tracking in em units; negative tightens, positive opens the line. */
  letterSpacing?: number;
  italic?: boolean;
  smallCaps?: boolean;
}

/**
 * Builds the transparent title card for one overlay. Every style is optional so
 * the original centred white-on-black card stays the default.
 */
export function buildTextOverlaySvg(
  text: string,
  position: VideoEditPlan["overlays"][number]["position"],
  aspectRatio: VideoEditPlan["aspectRatio"],
  quality: VideoEditPlan["quality"] = "preview",
  style: VideoEditTextStyle = {}
): string {
  const [width, height] = getOutputSize(aspectRatio, quality);
  const align = style.align ?? "center";
  const rawText = (style.uppercase ? text.toUpperCase() : text).replace(/\s+/g, " ").trim();
  const safeText = escapeXmlText(rawText);
  const baseFontSize = height * (style.fontSizeRatio ?? 0.055);
  const maxTextWidth = width * 0.88;
  const fittedSize = maxTextWidth / (Math.max(1, rawText.length) * 0.58);
  const fontSize = Math.round(Math.max(height * 0.02, Math.min(baseFontSize, fittedSize)));

  const anchorRatio = position === "top" ? 0.14 : position === "center" ? 0.5 : 0.86;
  const y = Math.round(height * Math.min(0.96, Math.max(0.04, anchorRatio + (style.offsetY ?? 0))));
  const baseX = align === "left" ? width * 0.06 : align === "right" ? width * 0.94 : width / 2;
  const x = Math.round(Math.min(width * 0.98, Math.max(width * 0.02, baseX + (style.offsetX ?? 0) * width)));
  const textAnchor = align === "left" ? "start" : align === "right" ? "end" : "middle";

  const boxHeight = Math.round(fontSize * 1.8);
  const padX = Math.round(fontSize * 0.6);
  const boxWidth = Math.min(
    width * 0.96,
    Math.max(width * 0.1, Math.round(rawText.length * fontSize * 0.58 + padX * 2))
  );
  const boxX = align === "left" ? x - padX : align === "right" ? x - boxWidth + padX : x - boxWidth / 2;
  const backgroundOpacity = style.backgroundOpacity ?? 0.5;
  const background = backgroundOpacity <= 0
    ? ""
    : `<rect x="${boxX}" y="${y - boxHeight / 2}" width="${boxWidth}" height="${boxHeight}" rx="${Math.round(fontSize * 0.3)}" fill="${style.backgroundColor ?? "#000000"}" fill-opacity="${backgroundOpacity.toFixed(2)}"/>`;

  const outlineWidth = style.outlineWidth ?? 0;
  const outline = outlineWidth > 0
    ? ` paint-order="stroke" stroke="${style.outlineColor ?? "#000000"}" stroke-width="${outlineWidth.toFixed(1)}" stroke-linejoin="round"`
    : "";
  const shadowDefs = style.shadow
    ? `<defs><filter id="title-shadow" x="-20%" y="-20%" width="140%" height="140%">` +
      `<feDropShadow dx="0" dy="${Math.round(fontSize * 0.06)}" stdDeviation="${Math.round(fontSize * 0.08)}" flood-color="#000000" flood-opacity="0.6"/>` +
      `</filter></defs>`
    : "";
  const shadowAttribute = style.shadow ? " filter=\"url(#title-shadow)\"" : "";
  const letterSpacing = Math.abs(style.letterSpacing ?? 0) > 1e-6
    ? ` letter-spacing="${((style.letterSpacing ?? 0) * fontSize).toFixed(2)}"`
    : "";
  const fontStyle = style.italic ? " font-style=\"italic\"" : "";
  const fontVariant = style.smallCaps ? " font-variant-caps=\"small-caps\"" : "";

  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${shadowDefs}` +
    `${background}<text x="${x}" y="${y}" text-anchor="${textAnchor}" dominant-baseline="middle" ` +
    `font-family="${escapeXmlText(resolveTextFontStack(style))}" font-size="${fontSize}"` +
    `${letterSpacing}${fontStyle}${fontVariant} ` +
    `font-weight="${style.fontWeight ?? 600}" fill="${style.color ?? "#ffffff"}"${outline}${shadowAttribute}>` +
    `${safeText}</text></svg>`;
}

/** Builds a transparent shape plate (rect or ellipse) for the timeline. */
export function buildShapeOverlaySvg(
  shape: {
    kind: "rect" | "ellipse" | "polygon" | "path";
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    points?: Array<{ x: number; y: number }>;
    path?: string;
    color: string;
    opacity: number;
    rotation: number;
  },
  aspectRatio: VideoEditPlan["aspectRatio"],
  quality: VideoEditPlan["quality"] = "preview"
): string {
  const [width, height] = getOutputSize(aspectRatio, quality);
  const fill = `fill="${shape.color}" fill-opacity="${shape.opacity.toFixed(3)}"`;
  if (shape.kind === "path" && shape.path) {
    const transform = Math.abs(shape.rotation) > 1e-6
      ? ` transform="scale(${width},${height}) rotate(${shape.rotation.toFixed(1)})"`
      : ` transform="scale(${width},${height})"`;
    const element = `<path d="${shape.path}" ${fill}${transform}/>`;
    return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${element}</svg>`;
  }
  if (shape.kind === "polygon" && shape.points && shape.points.length >= 3) {
    const scaledPoints = shape.points.map((point) => `${(point.x * width).toFixed(2)},${(point.y * height).toFixed(2)}`).join(" ");
    const xs = shape.points.map((point) => point.x * width);
    const ys = shape.points.map((point) => point.y * height);
    const centreX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centreY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const transform = Math.abs(shape.rotation) > 1e-6
      ? ` transform="rotate(${shape.rotation.toFixed(1)} ${centreX.toFixed(2)} ${centreY.toFixed(2)})"`
      : "";
    const element = `<polygon points="${scaledPoints}" ${fill}${transform}/>`;
    return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${element}</svg>`;
  }
  const boxWidth = (shape.width ?? 0.2) * width;
  const boxHeight = (shape.height ?? 0.2) * height;
  const x = (shape.x ?? 0) * width;
  const y = (shape.y ?? 0) * height;
  const centreX = x + boxWidth / 2;
  const centreY = y + boxHeight / 2;
  const transform = Math.abs(shape.rotation) > 1e-6
    ? ` transform="rotate(${shape.rotation.toFixed(1)} ${centreX.toFixed(2)} ${centreY.toFixed(2)})"`
    : "";
  const element = shape.kind === "ellipse"
    ? `<ellipse cx="${centreX.toFixed(2)}" cy="${centreY.toFixed(2)}" rx="${(boxWidth / 2).toFixed(2)}" ry="${(boxHeight / 2).toFixed(2)}" ${fill}${transform}/>`
    : `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${boxWidth.toFixed(2)}" height="${boxHeight.toFixed(2)}" ${fill}${transform}/>`;
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${element}</svg>`;
}

export function buildFfmpegArgs(
  plan: VideoEditPlan,
  inputPaths: string[],
  audioPresence: boolean[],
  outputPath: string,
  options: {
    musicPath?: string;
    overlayPaths?: string[];
    captionPaths?: string[];
    shapePaths?: string[];
    logoPath?: string;
    cameraProfile?: VideoEditEncodeProfile;
    lutPaths?: Record<string, string>;
    /** HDR mode of each source input, in inputPaths order. */
    sourceHdr?: VideoEditHdrMode[];
    /** Optional collector for colour/LUT warnings. */
    warnings?: string[];
    /** Gap 5: pre-rendered stabilized+lens-corrected segment videos, keyed by segment index. */
    stabilizedSegmentVideoInputs?: Record<number, string>;
    /** Gap 6: resolved server-side .rnnn model files for arnndn. Missing files warn. */
    arnndnModels?: AudioModelPaths;
    /** Gap 8: PNG paths for plan.images, in the same order. */
    imagePaths?: string[];
    /** Gap 10: false skips caption overlay images (sidecar, embedded or none). */
    burnCaptions?: boolean;
  } = {}
): string[] {
  if (inputPaths.length !== audioPresence.length) {
    throw new Error("Video input and audio metadata do not match.");
  }
  const audioOutputLayout = plan.audioOutputLayout ?? "stereo";
  const audioChannels = audioOutputLayout === "mono" ? "1" : audioOutputLayout === "5.1" ? "6" : "2";
  if ((plan.audio === "music" || plan.audio === "mix") && !options.musicPath) {
    throw new Error("A music track is required for the selected audio mode.");
  }
  const overlayPaths = options.overlayPaths ?? [];
  if (overlayPaths.length !== plan.overlays.length) {
    throw new Error("Text overlay images do not match the edit plan.");
  }
  const burnCaptions = options.burnCaptions !== false;
  const burntCaptions = burnCaptions ? (plan.captions ?? []) : [];
  const captionPaths = burnCaptions ? (options.captionPaths ?? []) : [];
  if (captionPaths.length !== burntCaptions.length) {
    throw new Error("Caption images do not match the edit plan.");
  }
  const shapePaths = options.shapePaths ?? [];
  if (shapePaths.length !== (plan.shapes?.length ?? 0)) {
    throw new Error("Shape images do not match the edit plan.");
  }
  const imagePaths = options.imagePaths ?? [];
  const imageOverlays = plan.images ?? [];
  if (imagePaths.length !== imageOverlays.length) {
    throw new Error("Image overlays do not match the edit plan.");
  }
  const stabilizedSegmentPaths = Object.entries(options.stabilizedSegmentVideoInputs ?? {})
    .map(([key, value]) => [Number(key), value] as const)
    .sort((left, right) => left[0] - right[0]);
  const fixedInputCount = inputPaths.length + (options.musicPath ? 1 : 0) + overlayPaths.length
    + captionPaths.length + shapePaths.length + (options.logoPath ? 1 : 0);
  const stabilizedVideoIndexBySegment = new Map<number, number>(
    stabilizedSegmentPaths.map(([segmentIndex], order) => [segmentIndex, fixedInputCount + order])
  );
  const imageInputBase = fixedInputCount + stabilizedSegmentPaths.length;

  const [width, height] = getOutputSize(plan.aspectRatio, plan.quality);
  const filters: string[] = [];
  const hdrPolicy = resolveVideoEditHdrPolicy(options.cameraProfile, options.sourceHdr);
  const outputPixFmt = hdrPolicy.outputHdr === "sdr" ? "yuv420p" : "yuv420p10le";
  const toneMapFor = (inputIndex: number) => hdrPolicy.toneMapSources[inputIndex]
    ? "zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,"
    : "";

  plan.segments.forEach((segment, index) => {
    const inputIndex = segment.clipNumber - 1;
    const stabilizedInputIndex = stabilizedVideoIndexBySegment.get(index);
    const videoInputLabel = stabilizedInputIndex !== undefined ? `${stabilizedInputIndex}:v` : `${inputIndex}:v`;
    const start = (stabilizedInputIndex !== undefined ? 0 : segment.startSeconds).toFixed(3);
    const end = (stabilizedInputIndex !== undefined ? segment.endSeconds - segment.startSeconds : segment.endSeconds).toFixed(3);
    const segmentDuration = getSegmentOutputDuration(segment);
    const duration = segmentDuration.toFixed(3);
    const speed = segment.speed.toFixed(3);
    const sourceSpan = segment.endSeconds - segment.startSeconds;
    const frameRateFfmpeg = getFfmpegFrameRate(plan.frameRate);
    const timebase = getFfmpegTimebase(plan.frameRate);
    if (isStabilizeActive(segment.stabilize)) {
      for (const warning of getStabilizeWarnings(segment.stabilize, sourceSpan)) options.warnings?.push(warning);
    }
    for (const warning of getLensCorrectionWarnings(resolveLensCorrection(segment.lensCorrection, options.cameraProfile?.lensCorrection))) {
      options.warnings?.push(warning);
    }

    let timeRemapFilters: string;
    let interpolationFilter = "";
    if (segment.freezeFrame) {
      const exactFrameRate = getFramesPerSecond(plan.frameRate);
      const heldSeconds = stabilizedInputIndex !== undefined
        ? segment.freezeFrame.atSourceSeconds - segment.startSeconds
        : segment.freezeFrame.atSourceSeconds;
      const heldFrame = Math.max(0, Math.round(heldSeconds * exactFrameRate));
      const padSeconds = Math.max(0, segment.freezeFrame.durationSeconds - 1 / exactFrameRate);
      timeRemapFilters =
        `trim=start_frame=${heldFrame}:end_frame=${heldFrame + 1},` +
        `setpts=PTS-STARTPTS,fps=${frameRateFfmpeg},` +
        `tpad=stop_mode=clone:stop_duration=${padSeconds.toFixed(6)}`;
    } else if (segment.speedCurve) {
      timeRemapFilters =
        `trim=start=${start}:end=${end},` +
        `${buildSpeedCurveSetptsFilter(segment.speedCurve, sourceSpan)}`;
      if (curveHasSlowMotion(segment.speedCurve, sourceSpan) && segment.speedCurve.interpolation !== "nearest") {
        interpolationFilter = `${buildInterpolationFilter(segment.speedCurve.interpolation, frameRateFfmpeg)},`;
        if (segment.speedCurve.interpolation === "motion") {
          options.warnings?.push(
            `Smooth slow motion (motion interpolation) is on for segment ${index + 1}; it adds render time and can add artifacts.`
          );
        }
      }
    } else {
      timeRemapFilters = `trim=start=${start}:end=${end},setpts=(PTS-STARTPTS)/${speed}`;
    }

    const framingFilters = plan.framing === "fill"
      ? `${reframeFillFilter(width, height, plan.reframeAnchor ?? "center")},`
      : `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,`;
    const removalFilter = segment.objectRemoval
      ? `delogo=x=${segment.objectRemoval.x}:y=${segment.objectRemoval.y}:w=${segment.objectRemoval.width}:h=${segment.objectRemoval.height},`
      : "";
    const motionFilters = buildSegmentMotionFilters(
      segment.motion,
      [width, height],
      segmentDuration,
      plan.frameRate,
      segment.keyframes
    );
    const opacity = segment.motion?.opacity ?? 1;
    const animatedOpacity = buildSegmentOpacityFilter(segment.keyframes);
    const fadesOpacity = Boolean(animatedOpacity) || opacity < 1 - 1e-6;
    const alphaTail = animatedOpacity || `format=rgba,colorchannelmixer=aa=${opacity.toFixed(3)}`;
    // Lens correction runs before stabilization (handled in the pre-render), then framing, log, grade, effect, motion.
    const inlineLens = stabilizedInputIndex !== undefined
      ? ""
      : [
        buildLensCorrectionFilter(resolveLensCorrection(segment.lensCorrection, options.cameraProfile?.lensCorrection)),
        buildLensAspectFilter(resolveLensCorrection(segment.lensCorrection, options.cameraProfile?.lensCorrection)),
      ].filter(Boolean).join(",");
    const beforeLook =
      `${timeRemapFilters},` +
      `${inlineLens ? `${inlineLens},` : ""}${framingFilters}${removalFilter}setsar=1,fps=${frameRateFfmpeg},` +
      `settb=${timebase},${interpolationFilter}` +
      `${motionFilters ? `${motionFilters},` : ""}` +
      `${toneMapFor(inputIndex)}${STYLE_FILTERS[plan.style]}`;
    const afterLook = fadesOpacity ? alphaTail : `format=${outputPixFmt}`;
    filters.push(
      ...buildSegmentLookFilterChain(segment, {
        lutPaths: options.lutPaths,
        beforeFilters: beforeLook,
        afterFilters: afterLook,
        inputLabel: videoInputLabel,
        outputLabel: fadesOpacity ? `vs${index}` : `v${index}`,
        warnings: options.warnings,
      })
    );
    if (fadesOpacity) {
      filters.push(
        `color=c=black:s=${width}x${height}:r=${getFfmpegFrameRate(plan.frameRate)}:d=${duration},` +
        `format=${outputPixFmt}[bgs${index}]`
      );
      filters.push(`[bgs${index}][vs${index}]overlay=0:0:format=auto,format=${outputPixFmt}[v${index}]`);
    }

    if (audioPresence[inputIndex]) {
      const audioTail: string[] = [];
      if (segment.volumeKeyframes) {
        audioTail.push(`volume='${audioVolumeExpression(segment.volumeKeyframes)}':eval=frame`);
      } else {
        audioTail.push(`volume=${segment.volume}`);
      }
      const pan = segment.pan ?? 0;
      if (Math.abs(pan) > 1e-6) {
        const left = pan > 0 ? 1 - pan : 1;
        const right = pan < 0 ? 1 + pan : 1;
        audioTail.push(`pan=stereo|c0=${left.toFixed(3)}*c0|c1=${right.toFixed(3)}*c1`);
      }
      if (segment.fadeInSeconds && segment.fadeInSeconds > 0) {
        audioTail.push(`afade=t=in:st=0:d=${segment.fadeInSeconds.toFixed(3)}`);
      }
      if (segment.fadeOutSeconds && segment.fadeOutSeconds > 0) {
        const fadeOutStart = Math.max(0, segmentDuration - segment.fadeOutSeconds);
        audioTail.push(`afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${segment.fadeOutSeconds.toFixed(3)}`);
      }
      if (segment.freezeFrame) {
        filters.push(
          `anullsrc=channel_layout=${audioOutputLayout}:sample_rate=48000,atrim=duration=${duration},` +
          `asetpts=PTS-STARTPTS,${audioTail.join(",")}[a${index}]`
        );
      } else if (shouldKeepAudioNatural(segment)) {
        options.warnings?.push(
          `Segment ${index + 1}: keep audio natural is on. Audio plays at normal speed; the rest of the slowed clip is silent.`
        );
        filters.push(
          `[${inputIndex}:a]atrim=start=${segment.startSeconds.toFixed(6)}:end=${segment.endSeconds.toFixed(6)},` +
          `asetpts=PTS-STARTPTS,apad,atrim=duration=${duration},${audioTail.join(",")}[a${index}]`
        );
      } else if (segment.speedCurve) {
        pushCurveAudioFilters(
          filters,
          inputIndex,
          segment.startSeconds,
          segment.endSeconds,
          segment.speedCurve,
          audioTail,
          `a${index}`
        );
      } else {
        filters.push(
          `[${inputIndex}:a]atrim=start=${start}:end=${end},` +
          `asetpts=PTS-STARTPTS,${tempoFilters(segment.speed)},${audioTail.join(",")}[a${index}]`
        );
      }
    } else {
      filters.push(
        `anullsrc=channel_layout=${audioOutputLayout}:sample_rate=48000,` +
        `atrim=duration=${duration},asetpts=PTS-STARTPTS[a${index}]`
      );
    }
  });

  let videoOutput = "v0";
  let audioOutput = "a0";
  if (plan.segments.length > 1) {
    const transition = plan.transition;
    let accumulatedDuration = getSegmentOutputDuration(plan.segments[0]);
    let currentVideo = "v0";
    let currentAudio = "a0";
    for (let index = 1; index < plan.segments.length; index += 1) {
      const duration = getSegmentOutputDuration(plan.segments[index]);
      const previousSegment = plan.segments[index - 1];
      if (plan.transition === "cut" || previousSegment.hardCutAfter) {
        const concatVideoLabel = `vcr${index}`;
        const videoLabel = `vc${index}`;
        const audioLabel = `ac${index}`;
        filters.push(
          `[${currentVideo}][${currentAudio}][v${index}][a${index}]concat=n=2:v=1:a=1[${concatVideoLabel}][${audioLabel}]`
        );
        filters.push(
          `[${concatVideoLabel}]settb=${getFfmpegTimebase(plan.frameRate)},setpts=PTS-STARTPTS[${videoLabel}]`
        );
        currentVideo = videoLabel;
        currentAudio = audioLabel;
        accumulatedDuration += duration;
      } else {
        const offset = (accumulatedDuration - plan.transitionDurationSeconds).toFixed(3);
        const videoLabel = `vx${index}`;
        const audioLabel = `ax${index}`;
        filters.push(
          `[${currentVideo}][v${index}]xfade=transition=${transition}:duration=${plan.transitionDurationSeconds}:offset=${offset}[${videoLabel}]`
        );
        filters.push(
          `[${currentAudio}][a${index}]acrossfade=d=${plan.transitionDurationSeconds}:c1=tri:c2=tri[${audioLabel}]`
        );
        currentVideo = videoLabel;
        currentAudio = audioLabel;
        accumulatedDuration += duration - plan.transitionDurationSeconds;
      }
    }
    videoOutput = currentVideo;
    audioOutput = currentAudio;
  }

  const outputDurationSeconds = getVideoEditDuration(plan);
  for (let index = 0; index < plan.videoLayers.length; index += 1) {
    const layer = plan.videoLayers[index];
    const inputIndex = layer.clipNumber - 1;
    const frameRate = getFfmpegFrameRate(plan.frameRate);
    const timebase = getFfmpegTimebase(plan.frameRate);
    const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
    const blendMode = layer.blend ?? "normal";
    const label = `layer${index}`;
    const compositedLabel = `vl${index}`;

    const layerLens = resolveLensCorrection(undefined, options.cameraProfile?.lensCorrection);
    const layerLensFilter = buildLensCorrectionFilter(layerLens);
    const layerLensAspect = buildLensAspectFilter(layerLens);
    if (blendMode !== "normal") {
      const tail = Math.max(0, outputDurationSeconds - layer.timelineStartSeconds - layerDuration);
      filters.push(
        `[${inputIndex}:v:0]trim=start=${layer.sourceStartSeconds.toFixed(6)}:end=${layer.sourceEndSeconds.toFixed(6)},` +
        `setpts=(PTS-STARTPTS)/${layer.speed.toFixed(3)},fps=${frameRate},settb=${timebase},` +
        (layerLensFilter ? `${layerLensFilter},` : "") +
        (layerLensAspect ? `${layerLensAspect},` : "") +
        `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},` +
        `setsar=1,format=yuv420p,` +
        `tpad=start_duration=${layer.timelineStartSeconds.toFixed(6)}:start_mode=clone:` +
        `stop_mode=add:stop_duration=${tail.toFixed(6)}[${label}]`
      );
      filters.push(
        `[${videoOutput}][${label}]blend=all_mode=${FFMPEG_BLEND_MODES[blendMode]}:` +
        `enable='between(t\\,${layer.timelineStartSeconds.toFixed(3)}\\,` +
        `${(layer.timelineStartSeconds + layerDuration).toFixed(3)})'[${compositedLabel}]`
      );
      videoOutput = compositedLabel;
      continue;
    }

    const layerWidth = Math.max(2, Math.floor(width * layer.scale / 2) * 2);
    const layerHeight = Math.max(2, Math.floor(height * layer.scale / 2) * 2);
    const margin = Math.round(Math.min(width, height) * 0.03);
    const x = layer.position.endsWith("left") ? String(margin) : `W-w-${margin}`;
    const y = layer.position.startsWith("top") ? String(margin) : `H-h-${margin}`;
    filters.push(
      `[${inputIndex}:v:0]trim=start=${layer.sourceStartSeconds.toFixed(6)}:end=${layer.sourceEndSeconds.toFixed(6)},` +
      `setpts=(PTS-STARTPTS)/${layer.speed.toFixed(3)},fps=${frameRate},settb=${timebase},` +
      (layerLensFilter ? `${layerLensFilter},` : "") +
      (layerLensAspect ? `${layerLensAspect},` : "") +
      `setpts=PTS+${layer.timelineStartSeconds.toFixed(6)}/TB,` +
      `scale=${layerWidth}:${layerHeight}:force_original_aspect_ratio=decrease,format=yuva420p[${label}]`
    );
    filters.push(
      `[${videoOutput}][${label}]overlay=x=${x}:y=${y}:eof_action=pass:repeatlast=0:shortest=0[${compositedLabel}]`
    );
    videoOutput = compositedLabel;
  }

  const renderableTracks = getRenderableTracks(plan);
  const soloVideo = renderableTracks.some(
    (track) => track.kind === "video" && track.solo && track.enabled
  );
  for (const [trackIndex, track] of renderableTracks.entries()) {
    if (track.kind !== "video" || !track.enabled || track.muted) continue;
    if (soloVideo && !track.solo) continue;
    const opacity = track.opacity ?? 1;
    const framingFilters = plan.framing === "fill"
      ? reframeFillFilter(width, height, plan.reframeAnchor ?? "center")
      : `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
    for (const [clipIndex, clip] of track.clips.entries()) {
      if (clip.muted) continue;
      const inputIndex = clip.clipNumber - 1;
      const clipDuration = getTrackClipDuration(clip);
      const motionFilters = buildSegmentMotionFilters(
        clip.motion,
        [width, height],
        clipDuration,
        plan.frameRate
      );
      const label = `tv${trackIndex}_${clipIndex}`;
      const compositedLabel = `tvo${trackIndex}_${clipIndex}`;
      const startSeconds = clip.timelineStartSeconds;
      const endSeconds = startSeconds + clipDuration;
      const clipFrameRate = getFfmpegFrameRate(plan.frameRate);
      const clipTimebase = getFfmpegTimebase(plan.frameRate);
      const clipSpan = clip.sourceEndSeconds - clip.sourceStartSeconds;
      const trackLens = [
        buildLensCorrectionFilter(resolveLensCorrection(clip.lensCorrection, options.cameraProfile?.lensCorrection)),
        buildLensAspectFilter(resolveLensCorrection(clip.lensCorrection, options.cameraProfile?.lensCorrection)),
      ].filter(Boolean).join(",");
      const trackLensPrefix = trackLens ? `${trackLens},` : "";
      let beforeLook: string;
      if (clip.freezeFrame || clip.speedCurve) {
        let clipRemap: string;
        let clipInterpolation = "";
        if (clip.freezeFrame) {
          const exactFrameRate = getFramesPerSecond(plan.frameRate);
          const heldFrame = Math.max(0, Math.round(clip.freezeFrame.atSourceSeconds * exactFrameRate));
          const padSeconds = Math.max(0, clip.freezeFrame.durationSeconds - 1 / exactFrameRate);
          clipRemap =
            `trim=start_frame=${heldFrame}:end_frame=${heldFrame + 1},` +
            `setpts=PTS-STARTPTS,fps=${clipFrameRate},` +
            `tpad=stop_mode=clone:stop_duration=${padSeconds.toFixed(6)}`;
        } else {
          clipRemap =
            `trim=start=${clip.sourceStartSeconds.toFixed(6)}:end=${clip.sourceEndSeconds.toFixed(6)},` +
            `${buildSpeedCurveSetptsFilter(clip.speedCurve!, clipSpan)}`;
          if (curveHasSlowMotion(clip.speedCurve!, clipSpan) && clip.speedCurve!.interpolation !== "nearest") {
            clipInterpolation = `${buildInterpolationFilter(clip.speedCurve!.interpolation, clipFrameRate)},`;
            if (clip.speedCurve!.interpolation === "motion") {
              options.warnings?.push(
                `Smooth slow motion (motion interpolation) is on for a clip on track ${track.name}; it adds render time and can add artifacts.`
              );
            }
          }
        }
        beforeLook =
          `${clipRemap},${trackLensPrefix}${framingFilters},setsar=1,` +
          `fps=${clipFrameRate},settb=${clipTimebase},${clipInterpolation}` +
          `setpts=PTS+${startSeconds.toFixed(6)}/TB,` +
          `${motionFilters ? `${motionFilters},` : ""}` +
          `${toneMapFor(inputIndex)}${STYLE_FILTERS[plan.style]}`;
      } else {
        beforeLook =
          `trim=start=${clip.sourceStartSeconds.toFixed(6)}:end=${clip.sourceEndSeconds.toFixed(6)},` +
          `setpts=(PTS-STARTPTS)/${clip.speed.toFixed(3)},${trackLensPrefix}${framingFilters},setsar=1,` +
          `fps=${clipFrameRate},settb=${clipTimebase},` +
          `setpts=PTS+${startSeconds.toFixed(6)}/TB,` +
          `${motionFilters ? `${motionFilters},` : ""}` +
          `${toneMapFor(inputIndex)}${STYLE_FILTERS[plan.style]}`;
      }
      filters.push(
        ...buildSegmentLookFilterChain(clip, {
          lutPaths: options.lutPaths,
          beforeFilters: beforeLook,
          afterFilters: `format=yuva420p,colorchannelmixer=aa=${Math.max(0, Math.min(1, opacity)).toFixed(3)}`,
          inputLabel: `${inputIndex}:v`,
          outputLabel: label,
          warnings: options.warnings,
        })
      );
      filters.push(
        `[${videoOutput}][${label}]overlay=0:0:eof_action=pass:repeatlast=0:shortest=0:` +
        `enable='between(t\\,${startSeconds.toFixed(3)}\\,${endSeconds.toFixed(3)})'[${compositedLabel}]`
      );
      videoOutput = compositedLabel;
    }
  }

  const args = ["-y", "-hide_banner", "-loglevel", "error", "-nostdin"];
  for (const inputPath of inputPaths) args.push("-i", inputPath);
  if (options.musicPath) args.push("-stream_loop", "-1", "-i", options.musicPath);
  for (const overlayPath of overlayPaths) args.push("-loop", "1", "-framerate", getFfmpegFrameRate(plan.frameRate), "-i", overlayPath);
  for (const captionPath of captionPaths) args.push("-loop", "1", "-framerate", getFfmpegFrameRate(plan.frameRate), "-i", captionPath);
  for (const shapePath of shapePaths) args.push("-loop", "1", "-framerate", getFfmpegFrameRate(plan.frameRate), "-i", shapePath);
  if (options.logoPath) args.push("-loop", "1", "-framerate", getFfmpegFrameRate(plan.frameRate), "-i", options.logoPath);
  for (const [, stabilizedPath] of stabilizedSegmentPaths) args.push("-i", stabilizedPath);
  for (const imagePath of imagePaths) args.push("-loop", "1", "-framerate", getFfmpegFrameRate(plan.frameRate), "-i", imagePath);

  let outputAudio = audioOutput;
  const audioBuses = plan.audioBuses ?? [];
  const busInputs = new Map<string, string[]>(audioBuses.map((bus) => [bus.id, []]));
  const masterLabels: string[] = [];

  // Bus mute and solo: a muted bus is dropped, and solo keeps only the soloed
  // buses plus the buses that feed them.
  const busById = new Map(audioBuses.map((bus) => [bus.id, bus]));
  const anyBusSolo = audioBuses.some((bus) => bus.solo && !bus.muted);
  const activeBusIds = new Set<string>();
  for (const bus of audioBuses) {
    if (bus.muted) continue;
    if (!anyBusSolo || bus.solo) {
      activeBusIds.add(bus.id);
      continue;
    }
    const seen = new Set<string>();
    let outputId = bus.output;
    while (outputId && outputId !== "master" && !seen.has(outputId)) {
      seen.add(outputId);
      const upstream = busById.get(outputId);
      if (!upstream) break;
      if (upstream.solo && !upstream.muted) {
        activeBusIds.add(bus.id);
        break;
      }
      outputId = upstream.output;
    }
  }

  const panFilterFor = (pan: number) =>
    Math.abs(pan) > 1e-6
      ? `pan=stereo|c0=${(pan > 0 ? 1 - pan : 1).toFixed(3)}*c0|c1=${(pan < 0 ? 1 + pan : 1).toFixed(3)}*c1`
      : "";

  const soloAudioTrack = renderableTracks.some(
    (track) => track.kind === "audio" && track.solo && track.enabled
  );
  for (const [trackIndex, track] of renderableTracks.entries()) {
    if (track.kind !== "audio" || !track.enabled || track.muted) continue;
    if (soloAudioTrack && !track.solo) continue;

    const clipLabels: string[] = [];
    for (const [clipIndex, clip] of track.clips.entries()) {
      if (clip.muted) continue;
      const inputIndex = clip.clipNumber - 1;
      if (!audioPresence[inputIndex]) continue;
      const label = `ta${trackIndex}_${clipIndex}`;
      const clipDuration = getTrackClipDuration(clip);
      const volume = Math.max(0, Math.min(2, clip.volume));
      const panFilter = panFilterFor(Math.max(-1, Math.min(1, clip.pan ?? 0)));
      const clipAudioTail = [
        `volume=${volume.toFixed(3)}`,
        ...(panFilter ? [panFilter] : []),
        "aformat=sample_rates=48000:channel_layouts=${audioOutputLayout}",
        `adelay=delays=${Math.round(clip.timelineStartSeconds * 1000)}:all=1`,
      ];
      if (clip.freezeFrame) {
        filters.push(
          `anullsrc=channel_layout=${audioOutputLayout}:sample_rate=48000,` +
          `atrim=duration=${clipDuration.toFixed(6)},asetpts=PTS-STARTPTS,` +
          `${clipAudioTail.join(",")}[${label}]`
        );
      } else if (shouldKeepAudioNatural(clip)) {
        options.warnings?.push(
          `Track ${track.name} clip ${clipIndex + 1}: keep audio natural is on. Audio plays at normal speed; the rest of the slowed clip is silent.`
        );
        filters.push(
          `[${inputIndex}:a]atrim=start=${clip.sourceStartSeconds.toFixed(6)}:` +
          `end=${clip.sourceEndSeconds.toFixed(6)},asetpts=PTS-STARTPTS,apad,` +
          `atrim=duration=${clipDuration.toFixed(6)},${clipAudioTail.join(",")}[${label}]`
        );
      } else if (clip.speedCurve) {
        pushCurveAudioFilters(
          filters,
          inputIndex,
          clip.sourceStartSeconds,
          clip.sourceEndSeconds,
          clip.speedCurve,
          clipAudioTail,
          label
        );
      } else {
        filters.push(
          `[${inputIndex}:a]atrim=start=${clip.sourceStartSeconds.toFixed(6)}:` +
          `end=${clip.sourceEndSeconds.toFixed(6)},asetpts=PTS-STARTPTS,${tempoFilters(clip.speed)},` +
          `${clipAudioTail.join(",")}[${label}]`
        );
      }
      clipLabels.push(label);
    }
    if (clipLabels.length === 0) continue;

    const trackBase = `trk${trackIndex}`;
    if (clipLabels.length === 1) {
      filters.push(`[${clipLabels[0]}]anull[${trackBase}sum]`);
    } else {
      filters.push(
        `${clipLabels.map((label) => `[${label}]`).join("")}` +
        `amix=inputs=${clipLabels.length}:duration=longest:dropout_transition=0:normalize=0[${trackBase}sum]`
      );
    }
    let current = `${trackBase}sum`;

    if (track.inserts?.length) {
      filters.push(
        `[${current}]${track.inserts.map((insert) => audioInsertFilter(insert)).join(",")}[${trackBase}ins]`
      );
      current = `${trackBase}ins`;
    }

    const stage: string[] = [];
    const trackAutomationOff = track.automation === "off";
    if (track.volumeKeyframes?.length && !trackAutomationOff) {
      stage.push(`volume='${audioVolumeExpression(track.volumeKeyframes)}':eval=frame`);
    } else if (Math.abs((track.volume ?? 1) - 1) > 1e-6) {
      stage.push(`volume=${Math.max(0, Math.min(2, track.volume ?? 1)).toFixed(3)}`);
    }
    const trackPan = panFilterFor(track.pan ?? 0);
    if (trackPan) stage.push(trackPan);
    if (stage.length > 0) {
      filters.push(`[${current}]${stage.join(",")}[${trackBase}fader]`);
      current = `${trackBase}fader`;
    }

    const sends = (track.sends ?? []).filter(
      (send) => busInputs.has(send.busId) && activeBusIds.has(send.busId)
    );
    const outputBusId = track.output && track.output !== "master" &&
      busInputs.has(track.output) && activeBusIds.has(track.output)
      ? track.output
      : null;

    if (sends.length === 0) {
      if (outputBusId) busInputs.get(outputBusId)!.push(current);
      else masterLabels.push(current);
      continue;
    }

    const routeCount = sends.length + 1;
    const routeLabels = Array.from({ length: routeCount }, (_, index) => `${trackBase}route${index}`);
    filters.push(
      `[${current}]asplit=${routeCount}${routeLabels.map((label) => `[${label}]`).join("")}`
    );
    sends.forEach((send, index) => {
      const label = `${trackBase}send${index}`;
      filters.push(`[${routeLabels[index]}]volume=${dbToGain(send.levelDb).toFixed(4)}[${label}]`);
      busInputs.get(send.busId)!.push(label);
    });
    const mainLabel = routeLabels[routeLabels.length - 1]!;
    if (outputBusId) busInputs.get(outputBusId)!.push(mainLabel);
    else masterLabels.push(mainLabel);
  }

  // Process buses in dependency order so a bus that feeds another is rendered first.
  const processedBusIds = new Set<string>();
  const busFinalLabel = new Map<string, string>();
  const remainingBuses = [...audioBuses];
  while (remainingBuses.length > 0) {
    const nextIndex = remainingBuses.findIndex((bus) => {
      const output = bus.output && bus.output !== "master" ? bus.output : "master";
      return output === "master" || processedBusIds.has(output);
    });
    if (nextIndex < 0) break;
    const bus = remainingBuses.splice(nextIndex, 1)[0]!;
    const busIndex = audioBuses.indexOf(bus);
    if (!activeBusIds.has(bus.id)) {
      processedBusIds.add(bus.id);
      continue;
    }
    const inputs = busInputs.get(bus.id) ?? [];
    if (inputs.length === 0) { processedBusIds.add(bus.id); continue; }
    const busBase = `bus${busIndex}`;
    if (inputs.length === 1) {
      filters.push(`[${inputs[0]}]anull[${busBase}in]`);
    } else {
      filters.push(
        `${inputs.map((label) => `[${label}]`).join("")}` +
        `amix=inputs=${inputs.length}:duration=longest:dropout_transition=0:normalize=0[${busBase}in]`
      );
    }
    let current = `${busBase}in`;
    const applyWetFx = (input: string, fxFilter: string, wet: number, name: string) => {
      const w = Math.max(0, Math.min(1, wet));
      if (w <= 0) return input;
      filters.push(`[${input}]asplit=2[${busBase}${name}dry][${busBase}${name}wet]`);
      filters.push(`[${busBase}${name}wet]${fxFilter}[${busBase}${name}fx]`);
      filters.push(`[${busBase}${name}dry][${busBase}${name}fx]amix=inputs=2:weights=1 ${w.toFixed(3)}:normalize=0[${busBase}${name}mixed]`);
      return `${busBase}${name}mixed`;
    };
    if (bus.reverb) {
      const decayMs = Math.round(bus.reverb.decaySeconds * 1000);
      current = applyWetFx(current, `aecho=0.8:0.9:${decayMs}|${Math.round(decayMs * 1.5)}:0.4|0.2`, bus.reverb.wet, "reverb");
    }
    if (bus.delay) {
      current = applyWetFx(current, `aecho=0.8:0.9:${Math.round(bus.delay.timeMs)}:${bus.delay.feedback.toFixed(3)}`, bus.delay.wet, "delay");
    }
    if (bus.faderDb !== undefined && Math.abs(bus.faderDb) > 1e-6) {
      filters.push(`[${current}]volume=${dbToGain(bus.faderDb).toFixed(4)}[${busBase}fader]`);
      current = `${busBase}fader`;
    }
    busFinalLabel.set(bus.id, current);
    const busOutput = bus.output && bus.output !== "master" ? bus.output : "master";
    if (busOutput === "master") {
      masterLabels.push(current);
    } else if (busInputs.has(busOutput)) {
      busInputs.get(busOutput)!.push(current);
    }
    processedBusIds.add(bus.id);
  }

  const mixerLabels = [...masterLabels];
  if (mixerLabels.length > 0 && plan.audio !== "mute") {
    filters.push(`[${outputAudio}]anull[aprogram]`);
    filters.push(
      `[aprogram]${mixerLabels.map((label) => `[${label}]`).join("")}` +
      `amix=inputs=${mixerLabels.length + 1}:duration=first:dropout_transition=0:normalize=0[atracks]`
    );
    outputAudio = "atracks";
  }

  const audioChain = plan.audioChain;
  if (audioChain) {
    const chainFilters = buildAudioChainFilters(audioChain, {
      models: options.arnndnModels,
      warnings: options.warnings,
    });
    if (chainFilters.length > 0) {
      filters.push(`[${outputAudio}]${chainFilters.join(",")}[aproc]`);
      outputAudio = "aproc";
    }
  }

  if (options.musicPath && (plan.audio === "music" || plan.audio === "mix")) {
    const musicInputIndex = inputPaths.length;
    const duration = getVideoEditDuration(plan).toFixed(3);
    filters.push(
      `[${musicInputIndex}:a]atrim=duration=${duration},asetpts=PTS-STARTPTS,volume=${plan.musicVolume}[music]`
    );
    if (plan.audio === "music") {
      outputAudio = "music";
      // Music-only mode still respects master audio cleanup/EQ/loudness chain settings.
      const chainFilters = buildAudioChainFilters(plan.audioChain, { models: options.arnndnModels, warnings: options.warnings });
      if (chainFilters.length > 0) {
        filters.push(`[${outputAudio}]${chainFilters.join(",")}[amusicproc]`);
        outputAudio = "amusicproc";
      }
    } else if (plan.duckMusic) {
      // Music keyed against the program mix: the voice track pulls the bed down.
      // duckAmountDb controls how far the bed drops (negative dB). Default -12 dB.
      const duckAmountDb = Math.max(-30, Math.min(0, plan.duckAmountDb ?? -12));
      const threshold = Math.max(0.003, Math.min(0.2, dbToGain(duckAmountDb) * 0.08));
      const ratio = duckAmountDb <= -20 ? 14 : duckAmountDb <= -10 ? 10 : 6;
      filters.push(`[${outputAudio}]asplit=2[duckprogram][duckside]`);
      filters.push(
        `[music][duckside]sidechaincompress=threshold=${threshold.toFixed(4)}:ratio=${ratio}:attack=15:release=350:` +
        "level_sc=1:makeup=1[musicduck]"
      );
      filters.push(
        "[duckprogram][musicduck]amix=inputs=2:duration=first:dropout_transition=2[amixed]"
      );
      outputAudio = "amixed";
    } else {
      filters.push(`[${outputAudio}][music]amix=inputs=2:duration=first:dropout_transition=2[amixed]`);
      outputAudio = "amixed";
    }
  }

  const shapes = plan.shapes ?? [];
  for (let index = 0; index < shapes.length; index += 1) {
    const shape = shapes[index];
    const shapeInputIndex = inputPaths.length + (options.musicPath ? 1 : 0) +
      overlayPaths.length + captionPaths.length + index;
    const label = `vs${index}`;
    filters.push(
      `[${videoOutput}][${shapeInputIndex}:v]overlay=0:0:eof_action=pass:` +
      `enable='between(t\\,${shape.startSeconds}\\,${shape.endSeconds})'[${label}]`
    );
    videoOutput = label;
  }

  for (let index = 0; index < plan.overlays.length; index += 1) {
    const overlay = plan.overlays[index];
    const overlayInputIndex = inputPaths.length + (options.musicPath ? 1 : 0) + index;
    const label = `vo${index}`;
    filters.push(
      `[${videoOutput}][${overlayInputIndex}:v]overlay=0:0:eof_action=pass:enable='between(t\\,${overlay.startSeconds}\\,${overlay.endSeconds})'[${label}]`
    );
    videoOutput = label;
  }

  const captions = burntCaptions;
  for (let index = 0; index < captions.length; index += 1) {
    const caption = captions[index];
    const captionInputIndex = inputPaths.length + (options.musicPath ? 1 : 0) +
      overlayPaths.length + index;
    const label = `vc${index}`;
    filters.push(
      `[${videoOutput}][${captionInputIndex}:v]overlay=0:0:eof_action=pass:` +
      `enable='between(t\\,${caption.startSeconds}\\,${caption.endSeconds})'[${label}]`
    );
    videoOutput = label;
  }

  if (options.logoPath) {
    const logoInputIndex = inputPaths.length + (options.musicPath ? 1 : 0) +
      overlayPaths.length + captionPaths.length + shapePaths.length;
    filters.push(`[${videoOutput}][${logoInputIndex}:v]overlay=W-w-48:48:eof_action=pass:shortest=1[branded]`);
    videoOutput = "branded";
  }

  // Gap 8: image overlays (brand logos). Width is a ratio of the output width.
  for (let index = 0; index < imageOverlays.length; index += 1) {
    const image = imageOverlays[index]!;
    const imageInputIndex = imageInputBase + index;
    const imageWidth = Math.max(2, Math.round(width * image.widthRatio));
    const imageX = Math.round(width * image.x);
    const imageY = Math.round(height * image.y);
    const startSeconds = image.startSeconds ?? 0;
    const endSeconds = image.endSeconds ?? getVideoEditDuration(plan);
    const imageLabel = `im${index}`;
    const nextLabel = `vimg${index}`;
    filters.push(
      `[${imageInputIndex}:v]scale=${imageWidth}:-2,format=rgba,` +
      `colorchannelmixer=aa=${image.opacity.toFixed(3)}[${imageLabel}]`
    );
    filters.push(
      `[${videoOutput}][${imageLabel}]overlay=x=${imageX}:y=${imageY}:eof_action=pass:` +
      `enable='between(t\\,${startSeconds.toFixed(3)}\\,${endSeconds.toFixed(3)})'[${nextLabel}]`
    );
    videoOutput = nextLabel;
  }

  if (plan.audio !== "mute") {
    const masterFilters: string[] = [];
    const masterVolume = plan.masterVolume ?? 1;
    if (Math.abs(masterVolume - 1) > 1e-6) masterFilters.push(`volume=${masterVolume.toFixed(3)}`);
    const loudnessTarget = resolveLoudnessTarget(plan);
    if (loudnessTarget) masterFilters.push(buildLoudnormFilter(loudnessTarget));
    const spatialWidth = plan.audioSpatialWidth;
    if (audioOutputLayout === "stereo" && typeof spatialWidth === "number" && Math.abs(spatialWidth - 1) > 1e-6) {
      masterFilters.push(`extrastereo=m=${Math.max(0, Math.min(2, spatialWidth)).toFixed(3)}`);
    }
    if (masterFilters.length > 0) {
      filters.push(`[${outputAudio}]${masterFilters.join(",")}[amaster]`);
      outputAudio = "amaster";
    }
  } else {
    // The audio graph still has to terminate, or ffmpeg rejects the unused output.
    filters.push(`[${outputAudio}]anullsink`);
  }

  if (hdrPolicy.outputHdr !== "sdr") {
    filters.push(`[${videoOutput}]format=${outputPixFmt}[hdrfinal]`);
    videoOutput = "hdrfinal";
  }

  const codec = resolveVideoEditEncodeArgs(plan, options.cameraProfile, options.sourceHdr);
  // Gap 10: preset video/audio settings override the codec table defaults.
  const exportPreset = getExportPreset(plan.exportPresetId);
  const presetEncode = exportPreset
    ? resolvePresetEncodeArgs({
      preset: exportPreset,
      videoArgs: codec.videoArgs,
      audioArgs: codec.audioArgs,
    })
    : { videoArgs: codec.videoArgs, audioArgs: codec.audioArgs };
  args.push(
    "-filter_complex", filters.join(";"),
    "-map", `[${videoOutput}]`,
    ...presetEncode.videoArgs,
    "-r", getFfmpegFrameRate(plan.frameRate),
    ...codec.containerArgs,
    "-progress", "pipe:1",
    "-stats_period", "1"
  );

  if (plan.audio !== "mute") {
    args.push("-map", `[${outputAudio}]`, ...presetEncode.audioArgs, "-ar", "48000", "-ac", audioChannels);
  } else {
    args.push("-an");
  }

  if (plan.exportRange) {
    args.push(
      "-ss", plan.exportRange.startSeconds.toFixed(3),
      "-t", (plan.exportRange.endSeconds - plan.exportRange.startSeconds).toFixed(3)
    );
  }

  args.push(outputPath);
  return args;
}

function audioVolumeExpression(keyframes: Array<{ atSeconds: number; volume: number }>): string {
  const ordered = [...keyframes].sort((left, right) => left.atSeconds - right.atSeconds);
  const last = ordered[ordered.length - 1];
  let expression = last.volume.toFixed(3);
  for (let index = ordered.length - 1; index >= 1; index -= 1) {
    const from = ordered[index - 1];
    const to = ordered[index];
    const span = Math.max(0.001, to.atSeconds - from.atSeconds);
    const progress = `((t-${from.atSeconds.toFixed(3)})/${span.toFixed(3)})`;
    expression =
      `if(lt(t,${to.atSeconds.toFixed(3)}),(${from.volume.toFixed(3)}+` +
      `${(to.volume - from.volume).toFixed(3)}*${progress}),${expression})`;
  }
  return expression;
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

function audioInsertFilter(insert: VideoEditAudioInsert): string {
  switch (insert.type) {
    case "eq":
      return `equalizer=f=${Math.round(insert.frequency ?? 1000)}:width_type=q:` +
        `width=${(insert.q ?? 1).toFixed(2)}:g=${(insert.gainDb ?? 0).toFixed(2)}`;
    case "highpass":
      return `highpass=f=${Math.round(insert.frequency ?? 80)}`;
    case "lowpass":
      return `lowpass=f=${Math.round(insert.frequency ?? 12000)}`;
    case "compressor":
      return `acompressor=threshold=${(insert.thresholdDb ?? -18).toFixed(1)}dB:` +
        `ratio=${(insert.ratio ?? 4).toFixed(2)}:` +
        `attack=${(insert.attackMs ?? 10).toFixed(1)}:` +
        `release=${(insert.releaseMs ?? 200).toFixed(0)}:makeup=1`;
    case "gate":
      return `agate=threshold=${(insert.thresholdDb ?? -45).toFixed(1)}dB:` +
        `ratio=${(insert.ratio ?? 6).toFixed(2)}:` +
        `attack=${(insert.attackMs ?? 5).toFixed(1)}:` +
        `release=${(insert.releaseMs ?? 150).toFixed(0)}`;
    case "deesser":
      return "deesser";
    case "limiter":
      return "alimiter=limit=0.95:level=false";
    case "chorus":
      return `chorus=0.5:0.9:${(insert.frequency ?? 0.25).toFixed(2)}:0.4:0.25:2`;
    case "spatial":
      return `pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1`;
  }
}

function tempoFilters(speed: number): string {
  if (speed < 0.5) return `atempo=0.5,atempo=${(speed / 0.5).toFixed(3)}`;
  return `atempo=${speed.toFixed(3)}`;
}

/** Frame interpolation used only on slowed parts of a speed-curve clip. */
export function buildInterpolationFilter(
  mode: VideoEditSpeedCurve["interpolation"],
  frameRateFfmpeg: string
): string {
  if (mode === "motion") {
    return `minterpolate=fps=${frameRateFfmpeg}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`;
  }
  if (mode === "blend") return `minterpolate=fps=${frameRateFfmpeg}:mi_mode=blend`;
  return "";
}

/**
 * Audio for a speed-curve clip: each linear curve piece gets its own atempo
 * stage with a short fade at the edges, then the pieces join end to end.
 * Fades avoid clicks and keep the total audio length equal to the video length.
 */
function pushCurveAudioFilters(
  filters: string[],
  inputIndex: number,
  sourceStartSeconds: number,
  sourceEndSeconds: number,
  curve: VideoEditSpeedCurve,
  tail: string[],
  outputLabel: string
): void {
  const sourceSpan = sourceEndSeconds - sourceStartSeconds;
  const pieces = getSpeedCurvePieces(curve, sourceSpan);
  const tailSuffix = tail.length > 0 ? tail.join(",") : "";
  if (pieces.length <= 1) {
    const outputDuration = pieces[0]?.outputDuration ?? sourceSpan;
    const tempo = outputDuration > 0 ? sourceSpan / outputDuration : 1;
    filters.push(
      `[${inputIndex}:a]atrim=start=${sourceStartSeconds.toFixed(6)}:` +
      `end=${sourceEndSeconds.toFixed(6)},asetpts=PTS-STARTPTS,${buildAtempoChainFilter(tempo)}` +
      `${tailSuffix ? `,${tailSuffix}` : ""}[${outputLabel}]`
    );
    return;
  }
  const pieceLabels = pieces.map((_, index) => `${outputLabel}p${index}`);
  filters.push(
    `[${inputIndex}:a]atrim=start=${sourceStartSeconds.toFixed(6)}:` +
    `end=${sourceEndSeconds.toFixed(6)},asetpts=PTS-STARTPTS,asplit=${pieces.length}` +
    pieceLabels.map((label) => `[${label}in]`).join("")
  );
  pieces.forEach((piece, index) => {
    const pieceSourceSpan = piece.sourceEnd - piece.sourceStart;
    const tempo = piece.outputDuration > 0 ? pieceSourceSpan / piece.outputDuration : 1;
    const edgeFades = piece.outputDuration > 0.02
      ? `,afade=t=in:st=0:d=0.005,afade=t=out:st=${Math.max(0, piece.outputDuration - 0.005).toFixed(6)}:d=0.005`
      : "";
    filters.push(
      `[${pieceLabels[index]}in]atrim=start=${piece.sourceStart.toFixed(6)}:` +
      `end=${piece.sourceEnd.toFixed(6)},asetpts=PTS-STARTPTS,${buildAtempoChainFilter(tempo)}` +
      `${edgeFades}[${pieceLabels[index]}out]`
    );
  });
  const joinedLabel = tailSuffix ? `${outputLabel}joined` : outputLabel;
  filters.push(
    `${pieceLabels.map((label) => `[${label}out]`).join("")}concat=n=${pieces.length}:v=0:a=1[${joinedLabel}]`
  );
  if (tailSuffix) filters.push(`[${joinedLabel}]${tailSuffix}[${outputLabel}]`);
}

export interface VideoEditCaption {
  startSeconds: number;
  endSeconds: number;
  text: string;
  speaker?: string;
}

export function getVideoCaptionDisplayText(caption: Pick<VideoEditCaption, "text" | "speaker">) {
  const text = caption.text.trim();
  const speaker = caption.speaker?.trim();
  return speaker ? `${speaker}: ${text}` : text;
}

const CAPTION_ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

function parseCaptionTimestamp(value: string): number | null {
  const match = value.trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const milliseconds = match[4] ? Number(match[4].padEnd(3, "0")) : 0;
  if (minutes > 59 || seconds > 59) return null;
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

function cleanCaptionText(text: string): string {
  return text
    .replace(/\{[^}]*\}/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (entity) => CAPTION_ENTITY_MAP[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses SubRip (.srt) and WebVTT (.vtt) cues. Both formats share the timestamp
 * separator, so one parser covers files produced by most NLEs and transcoders.
 */
export function parseCaptions(input: string): VideoEditCaption[] {
  if (typeof input !== "string" || input.trim().length === 0) return [];
  const normalized = input
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();

  const blocks = normalized.split(/\n{2,}/);
  const captions: VideoEditCaption[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    if (/^WEBVTT\b/i.test(lines[0]) || /^NOTE\b/i.test(lines[0])) continue;
    const arrowIndex = lines.findIndex((line) => line.includes("-->") );
    if (arrowIndex === -1) continue;
    const timing = lines[arrowIndex].split("-->");
    if (timing.length < 2) continue;
    const startSeconds = parseCaptionTimestamp((timing[0] ?? "").trim());
    const endToken = (timing[1] ?? "").trim().split(/\s+/)[0] ?? "";
    const endSeconds = parseCaptionTimestamp(endToken);
    if (startSeconds === null || endSeconds === null || endSeconds <= startSeconds) continue;
    const text = cleanCaptionText(lines.slice(arrowIndex + 1).join(" ")).slice(0, 200);
    if (!text) continue;
    captions.push({ startSeconds, endSeconds, text });
  }

  return captions
    .sort((a, b) => a.startSeconds - b.startSeconds)
    .slice(0, 200);
}

export function formatCaptionTimestamp(seconds: number, format: "srt" | "vtt"): string {
  const totalMilliseconds = Math.max(0, Math.round(seconds * 1000));
  const milliseconds = totalMilliseconds % 1000;
  const totalSeconds = Math.floor(totalMilliseconds / 1000);
  const secs = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600) % 24;
  const separator = format === "srt" ? "," : ".";
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:` +
    `${String(secs).padStart(2, "0")}${separator}${String(milliseconds).padStart(3, "0")}`;
}

export function formatCaptions(
  captions: VideoEditCaption[],
  format: "srt" | "vtt"
): string {
  const sorted = [...captions].sort((a, b) => a.startSeconds - b.startSeconds);
  const blocks = sorted.map((caption, index) => {
    const timing = `${formatCaptionTimestamp(caption.startSeconds, format)} --> ` +
      `${formatCaptionTimestamp(caption.endSeconds, format)}`;
    return format === "srt"
      ? `${index + 1}\n${timing}\n${getVideoCaptionDisplayText(caption)}`
      : `${timing}\n${getVideoCaptionDisplayText(caption)}`;
  });
  if (format === "srt") return `${blocks.join("\n\n")}\n`;
  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

/**
 * Ripple shift: move every B-roll layer, overlay, caption and marker that starts at
 * or after `atSeconds` by `deltaSeconds`, so secondary tracks stay in sync with the
 * main cuts.
 */
export function shiftVideoEditPlanFrom(
  plan: VideoEditPlan,
  atSeconds: number,
  deltaSeconds: number
): VideoEditPlan {
  if (Math.abs(deltaSeconds) < 1e-9) return plan;
  const shift = (value: number) => Number(Math.max(0, value + deltaSeconds).toFixed(6));
  const after = (value: number) => value >= atSeconds - 1e-6;
  return {
    ...plan,
    videoLayers: plan.videoLayers.map((layer) => after(layer.timelineStartSeconds)
      ? { ...layer, timelineStartSeconds: shift(layer.timelineStartSeconds) }
      : layer),
    overlays: plan.overlays.map((overlay) => {
      if (!after(overlay.startSeconds)) return overlay;
      const startSeconds = shift(overlay.startSeconds);
      return {
        ...overlay,
        startSeconds,
        endSeconds: Number(Math.max(startSeconds + 0.1, shift(overlay.endSeconds)).toFixed(6)),
      };
    }),
    captions: plan.captions?.map((caption) => {
      if (!after(caption.startSeconds)) return caption;
      const startSeconds = shift(caption.startSeconds);
      return {
        ...caption,
        startSeconds,
        endSeconds: Number(Math.max(startSeconds + 0.1, shift(caption.endSeconds)).toFixed(6)),
      };
    }),
    markers: plan.markers.map((marker) => after(marker.timeSeconds)
      ? { ...marker, timeSeconds: shift(marker.timeSeconds) }
      : marker),
  };
}

/**
 * Ripple delete: remove a segment and close the gap across every track, not just
 * the main cut list.
 */
export function rippleDeleteVideoEditSegment(plan: VideoEditPlan, index: number): VideoEditPlan {
  if (plan.segments.length <= 1) {
    throw new Error("A timeline must keep at least one segment.");
  }
  if (!Number.isInteger(index) || index < 0 || index >= plan.segments.length) {
    throw new Error("The requested timeline segment does not exist.");
  }
  const start = getVideoSegmentStartSeconds(plan, index);
  const end = index + 1 < plan.segments.length
    ? getVideoSegmentStartSeconds(plan, index + 1)
    : getVideoEditDuration(plan);
  const gap = Math.max(0, end - start);
  const withoutSegment: VideoEditPlan = {
    ...plan,
    segments: plan.segments.filter((_, segmentIndex) => segmentIndex !== index),
  };
  return shiftVideoEditPlanFrom(withoutSegment, start, -gap);
}

/** Slip a B-roll layer: shift its source range, keep its timeline placement and length. */
export function slipVideoEditLayer(
  plan: VideoEditPlan,
  index: number,
  deltaSeconds: number,
  clipDurations: number[]
): VideoEditPlan {
  const layer = plan.videoLayers[index];
  if (!layer) throw new Error("The requested video layer does not exist.");
  const clipDuration = clipDurations[layer.clipNumber - 1];
  if (clipDuration === undefined) throw new Error("The slip trim references an unavailable clip.");
  const exact = getFramesPerSecond(plan.frameRate);
  const frame = 1 / exact;
  const duration = layer.sourceEndSeconds - layer.sourceStartSeconds;
  const maximumStart = Math.floor((clipDuration - duration) * exact + 1e-6) / exact;
  if (maximumStart < 0) {
    throw new Error("Cannot slip this layer: its source clip is shorter than the layer.");
  }
  const requested = Math.round((layer.sourceStartSeconds + deltaSeconds) * exact) / exact;
  const startSeconds = Number(Math.min(maximumStart, Math.max(0, requested)).toFixed(6));
  if (Math.abs(startSeconds - layer.sourceStartSeconds) < frame / 2) return plan;
  return {
    ...plan,
    videoLayers: plan.videoLayers.map((current, layerIndex) => layerIndex === index
      ? {
        ...current,
        sourceStartSeconds: startSeconds,
        sourceEndSeconds: Number((startSeconds + duration).toFixed(6)),
      }
      : current),
  };
}

/**
 * Roll a B-roll layer's edge. The in edge moves the source and timeline start
 * together (the picture stays put on screen); the out edge extends or shortens the
 * layer inside its source clip.
 */
export function rollVideoEditLayer(
  plan: VideoEditPlan,
  index: number,
  edge: "in" | "out",
  deltaSeconds: number,
  clipDurations: number[]
): VideoEditPlan {
  const layer = plan.videoLayers[index];
  if (!layer) throw new Error("The requested video layer does not exist.");
  const clipDuration = clipDurations[layer.clipNumber - 1];
  if (clipDuration === undefined) throw new Error("The roll trim references an unavailable clip.");
  const exact = getFramesPerSecond(plan.frameRate);
  const frame = 1 / exact;
  const snap = (value: number) => Math.round(value * exact) / exact;

  if (edge === "in") {
    const minimum = Math.max(0, layer.sourceStartSeconds - layer.timelineStartSeconds);
    const maximum = layer.sourceEndSeconds - 0.5;
    if (maximum < minimum) throw new Error("There is no room to roll this layer's in point.");
    const sourceStartSeconds = Number(Math.min(maximum, Math.max(minimum, snap(layer.sourceStartSeconds + deltaSeconds))).toFixed(6));
    const shift = sourceStartSeconds - layer.sourceStartSeconds;
    if (Math.abs(shift) < frame / 2) return plan;
    return {
      ...plan,
      videoLayers: plan.videoLayers.map((current, layerIndex) => layerIndex === index
        ? {
          ...current,
          sourceStartSeconds,
          timelineStartSeconds: Number((current.timelineStartSeconds + shift).toFixed(6)),
        }
        : current),
    };
  }

  const maximumEnd = Math.floor(clipDuration * exact + 1e-6) / exact;
  const sourceEndSeconds = Number(Math.min(
    maximumEnd,
    Math.max(layer.sourceStartSeconds + 0.5, snap(layer.sourceEndSeconds + deltaSeconds))
  ).toFixed(6));
  if (Math.abs(sourceEndSeconds - layer.sourceEndSeconds) < frame / 2) return plan;
  return {
    ...plan,
    videoLayers: plan.videoLayers.map((current, layerIndex) => layerIndex === index
      ? { ...current, sourceEndSeconds }
      : current),
  };
}

/** Roll trim: move the cut between two adjacent segments without changing the total length. */
export function rollVideoEditCut(
  plan: VideoEditPlan,
  boundaryIndex: number,
  deltaSeconds: number,
  clipDurations: number[]
): VideoEditPlan {
  const left = plan.segments[boundaryIndex];
  const right = plan.segments[boundaryIndex + 1];
  if (!left || !right) throw new Error("A roll trim needs two adjacent segments.");
  const leftDuration = clipDurations[left.clipNumber - 1];
  const rightDuration = clipDurations[right.clipNumber - 1];
  if (leftDuration === undefined || rightDuration === undefined) {
    throw new Error("The roll trim references an unavailable clip.");
  }
  const exact = getFramesPerSecond(plan.frameRate);
  const frame = 1 / exact;
  const snap = (value: number) => Math.round(value * exact) / exact;
  const maximumLeftEnd = Math.floor(leftDuration * exact + 1e-6) / exact;
  const maximumRightStart = Math.floor(rightDuration * exact + 1e-6) / exact;

  const minimumDelta = Math.max(left.startSeconds + 0.5 - left.endSeconds, -right.startSeconds);
  const maximumDelta = Math.min(maximumLeftEnd - left.endSeconds, right.endSeconds - 0.5 - right.startSeconds);
  if (maximumDelta < minimumDelta) {
    throw new Error("There is no room to roll this cut; both sides need at least half a second.");
  }
  const delta = Math.min(maximumDelta, Math.max(minimumDelta, snap(deltaSeconds)));
  if (Math.abs(delta) < frame / 2) return plan;

  const leftEnd = Number((left.endSeconds + delta).toFixed(6));
  const rightStart = Number((right.startSeconds + delta).toFixed(6));
  if (leftEnd - left.startSeconds < 0.5 || right.endSeconds - rightStart < 0.5) return plan;
  if (leftEnd > maximumLeftEnd + 1e-6 || rightStart > maximumRightStart + 1e-6) return plan;

  return {
    ...plan,
    segments: plan.segments.map((segment, index) => {
      if (index === boundaryIndex) return { ...segment, endSeconds: leftEnd };
      if (index === boundaryIndex + 1) return { ...segment, startSeconds: rightStart };
      return segment;
    }),
  };
}

/** Slip trim: shift a segment's source range without changing its timeline duration. */
export function slipVideoEditSegment(
  plan: VideoEditPlan,
  index: number,
  deltaSeconds: number,
  clipDurations: number[]
): VideoEditPlan {
  const segment = plan.segments[index];
  if (!segment) throw new Error("The requested timeline segment does not exist.");
  const clipDuration = clipDurations[segment.clipNumber - 1];
  if (clipDuration === undefined) throw new Error("The slip trim references an unavailable clip.");
  const exact = getFramesPerSecond(plan.frameRate);
  const frame = 1 / exact;
  const duration = segment.endSeconds - segment.startSeconds;
  const maximumStart = Math.floor((clipDuration - duration) * exact + 1e-6) / exact;
  if (maximumStart < 0) {
    throw new Error("Cannot slip this segment: its source clip is shorter than the segment.");
  }
  const requested = Math.round((segment.startSeconds + deltaSeconds) * exact) / exact;
  const startSeconds = Number(Math.min(maximumStart, Math.max(0, requested)).toFixed(6));
  if (Math.abs(startSeconds - segment.startSeconds) < frame / 2) return plan;

  return {
    ...plan,
    segments: plan.segments.map((current, segmentIndex) => segmentIndex === index
      ? { ...current, startSeconds, endSeconds: Number((startSeconds + duration).toFixed(6)) }
      : current),
  };
}
