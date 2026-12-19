import { z } from "zod";

/**
 * Gap 8 — brand kits and shared templates (pure rules).
 * DB tables: BrandKit, BrandKitAsset; scope/version columns on presets and templates.
 */

export const BRAND_KIT_FONT_EXTENSIONS = [".ttf", ".otf", ".woff2"] as const;
export const BRAND_KIT_FONT_MAX_BYTES = 5 * 1024 * 1024;
export const BRAND_KIT_LOGO_MAX_BYTES = 10 * 1024 * 1024;

export const BrandKitTokensSchema = z.object({
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#111827"),
  secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#374151"),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#f59e0b"),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
  text: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  /** Default font asset id ("kit:display-1" in titles is derived from this). */
  headingFontId: z.string().trim().min(1).max(60).optional(),
  bodyFontId: z.string().trim().min(1).max(60).optional(),
}).strict();
export type BrandKitTokens = z.infer<typeof BrandKitTokensSchema>;

export const BRAND_KIT_ASSET_KINDS = ["LOGO", "FONT", "LOWER_THIRD", "CARD"] as const;
export type BrandKitAssetKind = (typeof BRAND_KIT_ASSET_KINDS)[number];

export const BrandKitLogoPlacementSchema = z.object({
  assetKey: z.string().trim().min(1).max(120),
  /** Corner bug: top-right, top-left, bottom-right, bottom-left or custom x/y. */
  position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "custom"]).default("top-right"),
  x: z.number().finite().min(0).max(1).optional(),
  y: z.number().finite().min(0).max(1).optional(),
  widthRatio: z.number().finite().min(0.02).max(0.6).default(0.12),
  opacity: z.number().finite().min(0).max(1).default(1),
  marginRatio: z.number().finite().min(0).max(0.12).default(0.04),
  safeAreaLock: z.boolean().default(true),
  startSeconds: z.number().finite().min(0).optional(),
  endSeconds: z.number().finite().positive().optional(),
}).strict().refine((value) =>
  value.position !== "custom" || (value.x !== undefined && value.y !== undefined),
  "Custom logo placement needs x and y."
).refine((value) =>
  value.startSeconds === undefined || value.endSeconds === undefined || value.endSeconds > value.startSeconds,
  "Logo end must be after its start."
);
export type BrandKitLogoPlacement = z.infer<typeof BrandKitLogoPlacementSchema>;

export const BrandKitFontSchema = z.object({
  id: z.string().trim().min(1).max(60).regex(/^[a-z0-9-]+$/, "Font id must use lowercase letters, numbers and dashes."),
  family: z.string().trim().min(1).max(80),
  assetKey: z.string().trim().min(1).max(120),
  /** Stack used in SVG text. Loaded from the kit font file when the rasterizer supports it. */
  cssStack: z.string().trim().min(1).max(160),
}).strict();
export type BrandKitFont = z.infer<typeof BrandKitFontSchema>;

export const BrandKitLowerThirdSchema = z.object({
  name: z.string().trim().min(1).max(60),
  textTemplate: z.string().trim().min(1).max(120).default("{{name}}"),
  roleTemplate: z.string().trim().max(120).optional(),
  textColorToken: z.enum(["primary", "secondary", "accent", "background", "text"]).default("text"),
  accentToken: z.enum(["primary", "secondary", "accent", "background", "text"]).default("accent"),
}).strict();

export const BrandKitSnapshotSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(120),
  version: z.number().int().min(1),
  tokens: BrandKitTokensSchema,
  logos: z.array(BrandKitLogoPlacementSchema).max(4).default([]),
  fonts: z.array(BrandKitFontSchema).max(8).default([]),
  lowerThird: BrandKitLowerThirdSchema.optional(),
  lockedFields: z.array(z.enum(["tokens", "logo", "font"])).max(3).default([]),
}).strict();
export type BrandKitSnapshot = z.infer<typeof BrandKitSnapshotSchema>;

export const BrandKitImageOverlaySchema = z.object({
  assetKey: z.string().trim().min(1).max(120),
  x: z.number().finite().min(0).max(1).default(0.84),
  y: z.number().finite().min(0).max(1).default(0.04),
  widthRatio: z.number().finite().min(0.02).max(1).default(0.12),
  opacity: z.number().finite().min(0).max(1).default(1),
  startSeconds: z.number().finite().min(0).optional(),
  endSeconds: z.number().finite().positive().optional(),
}).strict().refine((value) =>
  value.startSeconds === undefined || value.endSeconds === undefined || value.endSeconds > value.startSeconds,
  "Image end must be after its start."
);

/** Validates an uploaded brand font before storage. */
export function validateBrandFontFile(input: { filename: string; mimeType?: string; sizeBytes: number }): { ok: true; extension: (typeof BRAND_KIT_FONT_EXTENSIONS)[number] } | { ok: false; error: string } {
  const lower = input.filename.toLowerCase();
  const extension = BRAND_KIT_FONT_EXTENSIONS.find((candidate) => lower.endsWith(candidate));
  if (!extension) return { ok: false, error: "Only TTF, OTF and WOFF2 font files are accepted." };
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) return { ok: false, error: "The font file is empty." };
  if (input.sizeBytes > BRAND_KIT_FONT_MAX_BYTES) return { ok: false, error: "Font files must be 5 MB or smaller." };
  return { ok: true, extension };
}

export function validateBrandLogoFile(input: { filename: string; sizeBytes: number }): { ok: true } | { ok: false; error: string } {
  const lower = input.filename.toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp", ".svg"].some((extension) => lower.endsWith(extension))) {
    return { ok: false, error: "Logo files must be PNG, JPG, WEBP or SVG." };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) return { ok: false, error: "The logo file is empty." };
  if (input.sizeBytes > BRAND_KIT_LOGO_MAX_BYTES) return { ok: false, error: "Logo files must be 10 MB or smaller." };
  return { ok: true };
}

/** Resolves a title font token to a CSS stack. `kit:<id>` maps to the kit font; unknown ids fall back to sans. */
export function resolveKitFontFamily(fontId: string | undefined, snapshot?: Pick<BrandKitSnapshot, "fonts">): string {
  if (!fontId) return "sans";
  if (!fontId.startsWith("kit:")) return fontId;
  const id = fontId.slice(4);
  const font = snapshot?.fonts.find((candidate) => candidate.id === id);
  return font ? (font.cssStack || `'${font.family}', Arial, sans-serif`) : "sans";
}

/** Returns the validated snapshot stored on a plan so old jobs keep their version. */
export function createBrandKitSnapshot(kit: {
  id: string;
  name: string;
  version: number;
  tokens: BrandKitTokens;
  logos?: BrandKitLogoPlacement[];
  fonts?: BrandKitFont[];
  lowerThird?: z.infer<typeof BrandKitLowerThirdSchema>;
  lockedFields?: Array<"tokens" | "logo" | "font">;
}): BrandKitSnapshot {
  return BrandKitSnapshotSchema.parse({
    id: kit.id,
    name: kit.name,
    version: kit.version,
    tokens: kit.tokens,
    logos: kit.logos ?? [],
    fonts: kit.fonts ?? [],
    ...(kit.lowerThird ? { lowerThird: kit.lowerThird } : {}),
    lockedFields: kit.lockedFields ?? [],
  });
}

/** True when a locked kit must block a staff edit. Admins can override via `adminOverride`. */
export function isKitFieldLocked(snapshot: BrandKitSnapshot | undefined, field: "tokens" | "logo" | "font", adminOverride = false): boolean {
  if (adminOverride) return false;
  return Boolean(snapshot?.lockedFields.includes(field));
}

/**
 * Applies a brand kit to a plan in one action: stores the snapshot, adds logo
 * image layers, sets title/caption colours and picks the kit heading font.
 * Existing plan values stay unless `replaceDefaults` is true.
 */
export function applyBrandKitToPlan<
  P extends {
    duration: number;
    brandKitId?: string;
    brandKitVersion?: number;
    brandKitSnapshot?: BrandKitSnapshot;
    images?: Array<z.infer<typeof BrandKitImageOverlaySchema>>;
    captionStyle?: Record<string, unknown>;
    overlays?: Array<Record<string, unknown>>;
  }
>(
  plan: P,
  kit: BrandKitSnapshot | Parameters<typeof createBrandKitSnapshot>[0],
  options: { includeLogo?: boolean; addLowerThirdAtSeconds?: number; replaceDefaults?: boolean } = {}
): P {
  const snapshot = "tokens" in kit && "id" in kit && "logos" in kit && "fonts" in kit && "lockedFields" in kit
    ? BrandKitSnapshotSchema.parse(kit)
    : createBrandKitSnapshot(kit as Parameters<typeof createBrandKitSnapshot>[0]);
  const tokens = snapshot.tokens;
  const headingFont = snapshot.fonts.find((font) => font.id === (tokens.headingFontId ?? snapshot.fonts[0]?.id));
  const existingImages = plan.images ?? [];
  const images = [...existingImages];
  if (options.includeLogo !== false) {
    for (const logo of snapshot.logos) {
      images.push({
        assetKey: logo.assetKey,
        x: logo.position === "top-left" || logo.position === "bottom-left" ? logo.marginRatio
          : logo.position === "custom" ? logo.x!
          : Math.max(0, 1 - logo.marginRatio - logo.widthRatio),
        y: logo.position === "top-left" || logo.position === "top-right" ? logo.marginRatio
          : logo.position === "custom" ? logo.y!
          : Math.max(0, 1 - logo.marginRatio - logo.widthRatio * 0.5),
        widthRatio: logo.widthRatio,
        opacity: logo.opacity,
        ...(logo.startSeconds !== undefined ? { startSeconds: logo.startSeconds } : { startSeconds: 0 }),
        ...(logo.endSeconds !== undefined ? { endSeconds: logo.endSeconds } : { endSeconds: plan.duration }),
      });
    }
  }
  const overlays: Array<Record<string, unknown>> | undefined = plan.overlays?.map((overlay): Record<string, unknown> => ({
    ...overlay,
    ...(options.replaceDefaults || overlay.color === undefined ? { color: tokens.text } : {}),
    ...(headingFont && (options.replaceDefaults || overlay.fontFamily === undefined)
      ? { fontFamily: `kit:${headingFont.id}` }
      : {}),
  }));
  if (options.addLowerThirdAtSeconds !== undefined && snapshot.lowerThird) {
    const lowerThird = snapshot.lowerThird;
    overlays?.push({
      text: lowerThird.textTemplate.replace("{{role}}", "").trim() || "Name",
      startSeconds: options.addLowerThirdAtSeconds,
      endSeconds: Math.min(plan.duration, options.addLowerThirdAtSeconds + 4),
      position: "bottom",
      color: tokens[lowerThird.textColorToken],
      backgroundColor: tokens[lowerThird.accentToken],
      backgroundOpacity: 0.85,
      ...(headingFont ? { fontFamily: `kit:${headingFont.id}` } : {}),
    });
  }
  return {
    ...plan,
    brandKitId: snapshot.id,
    brandKitVersion: snapshot.version,
    brandKitSnapshot: snapshot,
    ...(images.length > 0 ? { images } : {}),
    ...(overlays ? { overlays } : {}),
    captionStyle: {
      ...(plan.captionStyle ?? {}),
      color: options.replaceDefaults || plan.captionStyle?.color === undefined ? tokens.text : plan.captionStyle.color,
      backgroundColor: options.replaceDefaults || plan.captionStyle?.backgroundColor === undefined ? tokens.background : plan.captionStyle.backgroundColor,
      ...(headingFont && (options.replaceDefaults || plan.captionStyle?.fontFamily === undefined)
        ? { fontFamily: `kit:${headingFont.id}` }
        : {}),
    },
  };
}

/** Prisma where-clause for visible presets/templates: own private items plus studio items. */
export function sharedVisibilityWhere(userId: string) {
  return {
    OR: [
      { createdById: userId },
      { scope: "studio" as const },
    ],
  };
}

/** Studio-scope changes are allowed for the owner or any admin; private stays owner only. */
export function canEditSharedItem(item: { createdById: string; scope: "private" | "studio" }, userId: string, isAdmin: boolean): boolean {
  return item.createdById === userId || (item.scope === "studio" && isAdmin);
}

/** Default brand kit fonts and logo metadata validation used by the actions. */
export const BrandKitWriteSchema = z.object({
  name: z.string().trim().min(2).max(80),
  clientId: z.string().cuid().optional(),
  isActive: z.boolean().default(true),
  tokens: BrandKitTokensSchema,
  lockedFields: z.array(z.enum(["tokens", "logo", "font"])).max(3).default([]),
}).strict();
