"use client";

import { useState } from "react";
import {
  CAMERA_BIT_DEPTHS,
  CAMERA_CHROMA_SUBSAMPLING,
  CAMERA_COLOR_GAMUTS,
  CAMERA_HDR_MODES,
  CAMERA_PIX_FMTS,
  CAMERA_SENSOR_SIZES,
  CAMERA_TYPES,
  type CameraProfile,
} from "@/lib/camera-profiles";
import { VIDEO_LOG_MODES, type VideoLogMode } from "@/lib/video-log-conversion";
import {
  VIDEO_EDIT_CODEC_OPTIONS,
  VIDEO_EDIT_EFFECTS,
  VIDEO_EDIT_TRANSITION_OPTIONS,
} from "@/lib/video-edit-plan";
import { createCameraProfileAction, deleteCameraProfileAction, updateCameraProfileAction } from "./actions";

type ProfileCore = Pick<CameraProfile, "identity" | "grade" | "limits" | "output" | "audio" | "ai">;
type ProfileDraft = { name: string; slug: string; description: string; definition: ProfileCore };
type GradeBase = NonNullable<CameraProfile["grade"]["base"]>;
type GradeBaseKey = Exclude<keyof GradeBase, "wheels">;
type Limits = NonNullable<CameraProfile["limits"]>;
type LimitKey = keyof Limits;
type Detail = NonNullable<CameraProfile["grade"]["detail"]>;
type Denoise = NonNullable<Detail["denoise"]>;
type Sharpen = NonNullable<Detail["sharpen"]>;
type Audio = NonNullable<CameraProfile["audio"]>;
type Output = NonNullable<CameraProfile["output"]>;
type Ai = NonNullable<CameraProfile["ai"]>;

const STYLE_PRESET_IDS = ["documentary", "warm_event", "social_energy", "luxury_editorial"] as const;

const BASE_GRADE_FIELDS: ReadonlyArray<{ key: GradeBaseKey; label: string; min: number; max: number; step: number }> = [
  { key: "exposure", label: "Exposure", min: -2, max: 2, step: 0.05 },
  { key: "contrast", label: "Contrast", min: 0.5, max: 2, step: 0.01 },
  { key: "saturation", label: "Saturation", min: 0, max: 2, step: 0.01 },
  { key: "temperature", label: "Temperature", min: -1, max: 1, step: 0.01 },
  { key: "tint", label: "Tint", min: -1, max: 1, step: 0.01 },
  { key: "highlights", label: "Highlights", min: -1, max: 1, step: 0.01 },
  { key: "shadows", label: "Shadows", min: -1, max: 1, step: 0.01 },
  { key: "vignette", label: "Vignette", min: 0, max: 1, step: 0.01 },
  { key: "whites", label: "Whites", min: -1, max: 1, step: 0.01 },
  { key: "blacks", label: "Blacks", min: -1, max: 1, step: 0.01 },
  { key: "vibrance", label: "Vibrance", min: -1, max: 1, step: 0.01 },
];

const LIMIT_FIELDS: ReadonlyArray<{ key: LimitKey; label: string; min: number; max: number; step: number }> = [
  { key: "exposure", label: "Exposure", min: 0, max: 2, step: 0.05 },
  { key: "contrast", label: "Contrast", min: 0, max: 1, step: 0.01 },
  { key: "saturation", label: "Saturation", min: 0, max: 1, step: 0.01 },
  { key: "temperature", label: "Temperature", min: 0, max: 1, step: 0.01 },
  { key: "tint", label: "Tint", min: 0, max: 1, step: 0.01 },
  { key: "highlights", label: "Highlights", min: 0, max: 1, step: 0.01 },
  { key: "shadows", label: "Shadows", min: 0, max: 1, step: 0.01 },
  { key: "vignette", label: "Vignette", min: 0, max: 1, step: 0.01 },
  { key: "whites", label: "Whites", min: 0, max: 1, step: 0.01 },
  { key: "blacks", label: "Blacks", min: 0, max: 1, step: 0.01 },
  { key: "vibrance", label: "Vibrance", min: 0, max: 1, step: 0.01 },
  { key: "denoiseTemporal", label: "Denoise temporal", min: 0, max: 6, step: 0.1 },
  { key: "denoiseSpatial", label: "Denoise spatial", min: 0, max: 6, step: 0.1 },
  { key: "sharpenAmount", label: "Sharpen amount", min: 0, max: 2, step: 0.05 },
  { key: "clarity", label: "Clarity", min: 0, max: 1, step: 0.01 },
  { key: "dehaze", label: "Dehaze", min: 0, max: 1, step: 0.01 },
];

function assignOptionalNumber<T extends object>(target: T, key: keyof T, value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    delete (target as Record<string, unknown>)[key as string];
  } else {
    (target as Record<string, unknown>)[key as string] = value;
  }
}

function cloneCore(profile: CameraProfile): ProfileCore {
  const copy = JSON.parse(JSON.stringify(profile)) as CameraProfile;
  return {
    identity: copy.identity,
    grade: copy.grade,
    ...(copy.limits ? { limits: copy.limits } : {}),
    ...(copy.output ? { output: copy.output } : {}),
    ...(copy.audio ? { audio: copy.audio } : {}),
    ...(copy.ai ? { ai: copy.ai } : {}),
  };
}

function gradeAdvancedJson(grade: CameraProfile["grade"]): string {
  const advanced = {
    ...(grade.curves ? { curves: grade.curves } : {}),
    ...(grade.secondary ? { secondary: grade.secondary } : {}),
    ...(grade.base?.wheels ? { wheels: grade.base.wheels } : {}),
  };
  return Object.keys(advanced).length ? JSON.stringify(advanced, null, 2) : "{}";
}

function newSlug(template: CameraProfile["slug"], allProfiles: CameraProfile[]): string {
  const taken = new Set(allProfiles.map((profile) => profile.slug));
  const base = `${template}-copy`;
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

function optionalBooleanSelect(value: string): boolean | undefined {
  return value === "" ? undefined : value === "true";
}

function booleanSelectValue(value: boolean | undefined): string {
  return value === undefined ? "" : value ? "true" : "false";
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-0.5 text-[10px] text-zinc-400">
      <span>{label}</span>
      {children}
    </label>
  );
}

function NumberInput({
  value,
  onChange,
  min,
  max,
  step,
  placeholder,
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}) {
  return (
    <input
      type="number"
      value={value ?? ""}
      min={min}
      max={max}
      step={step ?? "any"}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value === "" ? undefined : Number(event.target.value))}
      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white placeholder:text-zinc-600"
    />
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  maxLength = 120,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <input
      type="text"
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white placeholder:text-zinc-600"
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded border border-zinc-800 bg-zinc-950/60 p-3">
      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-sky-200">{title}</h4>
        {hint && <p className="mt-0.5 text-[10px] text-zinc-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function CameraProfileManager({
  allProfiles,
  storedProfiles,
  selectedProfileId,
  storageAvailable,
  onSelectProfile,
  onProfilesChanged,
  onProfileDeleted,
}: {
  allProfiles: CameraProfile[];
  storedProfiles: CameraProfile[];
  selectedProfileId: string;
  storageAvailable: boolean;
  onSelectProfile: (id: string) => void;
  onProfilesChanged: () => Promise<void> | void;
  onProfileDeleted?: (profileId: string) => void;
}) {
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [advancedGradeText, setAdvancedGradeText] = useState("{}");
  const [allowedEffectsText, setAllowedEffectsText] = useState("");
  const [avoidEffectsText, setAvoidEffectsText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const selectedProfile = allProfiles.find((profile) => profile.id === selectedProfileId);
  const selectedStored = storedProfiles.find((profile) => profile.id === selectedProfileId);

  const openCreate = () => {
    const template = selectedProfile ?? allProfiles[0];
    if (!template) return;
    setNotice(null);
    setMode("create");
    setEditingId(null);
    setDraft({
      name: `${template.name} copy`,
      slug: newSlug(template.slug, allProfiles),
      description: template.description ?? "",
      definition: cloneCore(template),
    });
    setAdvancedGradeText(gradeAdvancedJson(template.grade));
    setAllowedEffectsText(template.ai?.allowedEffects?.join(", ") ?? "");
    setAvoidEffectsText(template.ai?.avoidEffects?.join(", ") ?? "");
  };

  const openEdit = () => {
    if (!selectedStored) return;
    setNotice(null);
    setMode("edit");
    setEditingId(selectedStored.id);
    setDraft({
      name: selectedStored.name,
      slug: selectedStored.slug,
      description: selectedStored.description ?? "",
      definition: cloneCore(selectedStored),
    });
    setAdvancedGradeText(gradeAdvancedJson(selectedStored.grade));
    setAllowedEffectsText(selectedStored.ai?.allowedEffects?.join(", ") ?? "");
    setAvoidEffectsText(selectedStored.ai?.avoidEffects?.join(", ") ?? "");
  };

  const closeForm = () => {
    setMode(null);
    setEditingId(null);
    setDraft(null);
  };

  const patchDefinition = (patch: Partial<ProfileCore>) => {
    setDraft((current) => current ? { ...current, definition: { ...current.definition, ...patch } } : current);
  };

  const patchIdentity = (patch: Partial<CameraProfile["identity"]>) => {
    setDraft((current) => current ? {
      ...current,
      definition: { ...current.definition, identity: { ...current.definition.identity, ...patch } },
    } : current);
  };

  const patchGrade = (patch: Partial<CameraProfile["grade"]>) => {
    setDraft((current) => current ? {
      ...current,
      definition: { ...current.definition, grade: { ...current.definition.grade, ...patch } },
    } : current);
  };

  const patchBase = (key: GradeBaseKey, value: number | undefined) => {
    setDraft((current) => {
      if (!current) return current;
      const base: Record<string, unknown> = { ...(current.definition.grade.base ?? {}) };
      assignOptionalNumber(base, key, value);
      return {
        ...current,
        definition: {
          ...current.definition,
          grade: { ...current.definition.grade, base: base as GradeBase },
        },
      };
    });
  };

  const patchDetail = (patch: Partial<Detail>) => {
    patchGrade({ detail: { ...(draft?.definition.grade.detail ?? {}), ...patch } });
  };

  const patchDenoise = (patch: Partial<Denoise>) => {
    const next: Record<string, unknown> = { ...(draft?.definition.grade.detail?.denoise ?? {}) };
    for (const key of ["temporal", "spatial"] as const) {
      if (key in patch) assignOptionalNumber(next, key, patch[key]);
    }
    if (typeof patch.method === "string") next.method = patch.method;
    patchDetail({ denoise: next as Denoise });
  };

  const patchSharpen = (patch: Partial<Sharpen>) => {
    const next: Record<string, unknown> = { ...(draft?.definition.grade.detail?.sharpen ?? {}) };
    for (const key of ["amount", "radius", "threshold"] as const) {
      if (key in patch) assignOptionalNumber(next, key, patch[key]);
    }
    patchDetail({ sharpen: next as Sharpen });
  };

  const patchLimits = (key: LimitKey, value: number | undefined) => {
    setDraft((current) => {
      if (!current) return current;
      const limits: Record<string, number> = { ...(current.definition.limits ?? {}) };
      assignOptionalNumber(limits, key, value);
      return {
        ...current,
        definition: { ...current.definition, limits: limits as Limits },
      };
    });
  };

  const patchOutput = (patch: Partial<Output>) => {
    setDraft((current) => current ? {
      ...current,
      definition: { ...current.definition, output: { hdr: "sdr", ...(current.definition.output ?? {}), ...patch } },
    } : current);
  };

  const patchAudio = (patch: Partial<Audio>) => {
    setDraft((current) => current ? {
      ...current,
      definition: { ...current.definition, audio: { ...(current.definition.audio ?? {}), ...patch } },
    } : current);
  };

  const patchAi = (patch: Partial<Ai>) => {
    setDraft((current) => current ? {
      ...current,
      definition: { ...current.definition, ai: { ...(current.definition.ai ?? {}), ...patch } },
    } : current);
  };

  const saveProfile = async () => {
    if (!draft || !mode) return;
    const name = draft.name.trim();
    const slug = draft.slug.trim().toLowerCase();
    if (!name) {
      setNotice("Enter a profile name.");
      return;
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
      setNotice("Slug must use lowercase letters, numbers and dashes.");
      return;
    }
    let advanced: Record<string, unknown>;
    try {
      const parsed = JSON.parse(advancedGradeText.trim() || "{}") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Advanced grade JSON must be an object.");
      }
      advanced = parsed as Record<string, unknown>;
    } catch {
      setNotice("Advanced grade JSON is not valid. Use an object with curves, secondary or wheels.");
      return;
    }
    const grade: Record<string, unknown> = { ...draft.definition.grade };
    for (const key of ["curves", "secondary"] as const) {
      const value = advanced[key];
      if (value === undefined || value === null) delete grade[key];
      else grade[key] = value;
    }
    const base: Record<string, unknown> = { ...(draft.definition.grade.base ?? {}) };
    if (advanced.wheels === undefined || advanced.wheels === null) delete base.wheels;
    else base.wheels = advanced.wheels;
    if (Object.keys(base).length > 0) grade.base = base;
    else delete grade.base;
    const parseEffects = (text: string) => text.split(",").map((item) => item.trim()).filter(Boolean);
    let ai: Record<string, unknown> | undefined = draft.definition.ai ? { ...draft.definition.ai } : undefined;
    if (ai) {
      const allowed = parseEffects(allowedEffectsText);
      const avoid = parseEffects(avoidEffectsText);
      if (allowed.length) ai.allowedEffects = allowed;
      else delete ai.allowedEffects;
      if (avoid.length) ai.avoidEffects = avoid;
      else delete ai.avoidEffects;
      if (Object.keys(ai).length === 0) ai = undefined;
    }
    const limits = draft.definition.limits && Object.keys(draft.definition.limits).length
      ? draft.definition.limits
      : undefined;
    const payload = {
      ...(mode === "edit" && editingId ? { id: editingId } : {}),
      slug,
      name,
      ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
      identity: draft.definition.identity,
      grade,
      ...(limits ? { limits } : {}),
      ...(draft.definition.output ? { output: draft.definition.output } : {}),
      ...(draft.definition.audio ? { audio: draft.definition.audio } : {}),
      ...(ai ? { ai } : {}),
    };
    setIsSaving(true);
    setNotice(null);
    try {
      const result = mode === "edit"
        ? await updateCameraProfileAction(payload)
        : await createCameraProfileAction(payload);
      if (!result.success) {
        setNotice(result.error);
        return;
      }
      setNotice(mode === "edit" ? `Updated “${result.profile.name}”.` : `Created “${result.profile.name}”.`);
      closeForm();
      await onProfilesChanged();
      onSelectProfile(result.profile.id);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the camera profile.");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteSelected = async () => {
    if (!selectedStored) return;
    setIsDeleting(true);
    setNotice(null);
    try {
      const result = await deleteCameraProfileAction(selectedStored.id);
      if (!result.success) {
        setNotice(result.error);
        return;
      }
      setNotice(`Deleted “${selectedStored.name}”.`);
      if (mode === "edit" && editingId === selectedStored.id) closeForm();
      onProfileDeleted?.(selectedStored.id);
      await onProfilesChanged();
      const fallback = allProfiles.find((profile) => profile.isBuiltIn);
      onSelectProfile(fallback?.id ?? "");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not delete the camera profile.");
    } finally {
      setIsDeleting(false);
    }
  };

  const identity = draft?.definition.identity;
  const grade = draft?.definition.grade;
  const detail = grade?.detail;
  const output = draft?.definition.output;
  const audio = draft?.definition.audio;
  const ai = draft?.definition.ai;

  return (
    <div className="space-y-2 rounded border border-sky-900/50 bg-sky-950/10 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h4 className="text-xs font-semibold text-sky-100">Studio camera profiles</h4>
          <p className="text-[10px] text-zinc-500">
            Save a custom profile for your camera. Built-in profiles stay unchanged.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={!storageAvailable || mode !== null}
          className="rounded border border-sky-700 px-2.5 py-1.5 text-xs text-sky-100 hover:bg-sky-950/50 disabled:opacity-40"
        >
          New profile
        </button>
        <button
          type="button"
          onClick={openEdit}
          disabled={!storageAvailable || !selectedStored || mode !== null}
          className="rounded border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          Edit selected
        </button>
        <button
          type="button"
          onClick={() => void deleteSelected()}
          disabled={!storageAvailable || !selectedStored || isDeleting || mode !== null}
          className="rounded border border-red-800 px-2.5 py-1.5 text-xs text-red-200 hover:bg-red-950/40 disabled:opacity-40"
        >
          {isDeleting ? "Deleting…" : "Delete selected"}
        </button>
      </div>
      {selectedProfile && (
        <p className="text-[10px] text-zinc-500">
          Selected: <span className="text-zinc-300">{selectedProfile.name}</span> ({selectedProfile.isBuiltIn ? "built-in" : "studio copy"})
        </p>
      )}
      {!storageAvailable && (
        <p role="status" className="rounded border border-amber-900/60 bg-amber-950/30 p-2 text-[10px] text-amber-200">
          Custom profile storage is not ready. Apply the camera_profiles migration and set DATABASE_URL. Built-in profiles still work.
        </p>
      )}
      {notice && <p role="status" className="text-[10px] text-sky-200">{notice}</p>}

      {draft && mode && identity && grade && (
        <div className="space-y-3 rounded border border-sky-800/70 bg-zinc-950/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-white">{mode === "edit" ? "Edit camera profile" : "New camera profile"}</h5>
            <button type="button" onClick={closeForm} className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800">Close</button>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Name"><TextInput value={draft.name} onChange={(value) => setDraft((current) => current ? { ...current, name: value } : current)} /></Field>
            <Field label="Slug"><TextInput value={draft.slug} onChange={(value) => setDraft((current) => current ? { ...current, slug: value } : current)} placeholder="my-camera-look" /></Field>
            <Field label="Description"><TextInput value={draft.description} onChange={(value) => setDraft((current) => current ? { ...current, description: value } : current)} maxLength={500} /></Field>
          </div>

          <Section title="1 · Camera identity">
            <div className="grid gap-2 sm:grid-cols-4">
              <Field label="Camera model"><TextInput value={identity.cameraModel} onChange={(value) => patchIdentity({ cameraModel: value })} maxLength={80} /></Field>
              <Field label="Camera type">
                <SelectInput value={identity.cameraType} onChange={(value) => patchIdentity({ cameraType: value as CameraProfile["identity"]["cameraType"] })} options={CAMERA_TYPES.map((value) => ({ value, label: value }))} />
              </Field>
              <Field label="Sensor size">
                <SelectInput value={identity.sensorSize} onChange={(value) => patchIdentity({ sensorSize: value as CameraProfile["identity"]["sensorSize"] })} options={CAMERA_SENSOR_SIZES.map((value) => ({ value, label: value }))} />
              </Field>
              <Field label="Colour gamut">
                <SelectInput value={identity.colorGamut} onChange={(value) => patchIdentity({ colorGamut: value as CameraProfile["identity"]["colorGamut"] })} options={CAMERA_COLOR_GAMUTS.map((value) => ({ value, label: value }))} />
              </Field>
              <Field label="Log mode">
                <SelectInput value={identity.logMode} onChange={(value) => patchIdentity({ logMode: value as CameraProfile["identity"]["logMode"] })} options={VIDEO_LOG_MODES.map((value) => ({ value, label: value }))} />
              </Field>
              <Field label="Bit depth">
                <SelectInput value={String(identity.bitDepth)} onChange={(value) => patchIdentity({ bitDepth: Number(value) as CameraProfile["identity"]["bitDepth"] })} options={CAMERA_BIT_DEPTHS.map((value) => ({ value: String(value), label: `${value}-bit` }))} />
              </Field>
              <Field label="Chroma subsampling">
                <SelectInput value={identity.chromaSubsampling} onChange={(value) => patchIdentity({ chromaSubsampling: value as CameraProfile["identity"]["chromaSubsampling"] })} options={CAMERA_CHROMA_SUBSAMPLING.map((value) => ({ value, label: `4:${value}` }))} />
              </Field>
              <Field label="Native ISO"><NumberInput value={identity.nativeIso} onChange={(value) => patchIdentity({ nativeIso: value === undefined ? identity.nativeIso : Math.round(value) })} min={50} max={204800} step={1} /></Field>
              <Field label="Base ISO (optional)"><NumberInput value={identity.baseIso} onChange={(value) => patchIdentity({ baseIso: value === undefined ? undefined : Math.round(value) })} min={50} max={204800} step={1} /></Field>
              <Field label="Lens (optional)"><TextInput value={identity.lens ?? ""} onChange={(value) => patchIdentity({ lens: value.trim() ? value.trim() : undefined })} maxLength={80} /></Field>
              <Field label="Crop factor (optional)"><NumberInput value={identity.cropFactor} onChange={(value) => patchIdentity({ cropFactor: value })} min={0.5} max={8} step={0.01} /></Field>
            </div>
          </Section>

          <Section title="2 · Log conversion and grade">
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-300">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(grade.logConversion)}
                  onChange={(event) => patchGrade({ logConversion: event.target.checked ? { fromLogMode: identity.logMode === "rec709" ? "rec709" : identity.logMode, exposureOffset: 0 } : undefined })}
                  className="accent-sky-500"
                />
                Convert camera log/flat to Rec.709
              </label>
            </div>
            {grade.logConversion && (
              <div className="grid gap-2 sm:grid-cols-3">
                <Field label="From log mode">
                  <SelectInput value={grade.logConversion.fromLogMode} onChange={(value) => patchGrade({ logConversion: { ...grade.logConversion!, fromLogMode: value as VideoLogMode } })} options={VIDEO_LOG_MODES.map((value) => ({ value, label: value }))} />
                </Field>
                <Field label="Exposure offset">
                  <NumberInput value={grade.logConversion.exposureOffset} onChange={(value) => patchGrade({ logConversion: { ...grade.logConversion!, exposureOffset: value ?? 0 } })} min={-2} max={2} step={0.05} />
                </Field>
                <Field label="Conversion LUT id (optional)">
                  <TextInput value={grade.logConversion.lutId ?? ""} onChange={(value) => patchGrade({ logConversion: { ...grade.logConversion!, ...(value.trim() ? { lutId: value.trim() } : { lutId: undefined }) } })} />
                </Field>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-4">
              {BASE_GRADE_FIELDS.map(({ key, label, min, max, step }) => (
                <Field key={key} label={label}>
                  <NumberInput value={grade.base?.[key]} onChange={(value) => patchBase(key, value)} min={min} max={max} step={step} placeholder="inherit" />
                </Field>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Effect after grade (optional)">
                <SelectInput
                  value={grade.effect ?? ""}
                  onChange={(value) => patchGrade({ effect: value ? value as CameraProfile["grade"]["effect"] : undefined, ...(value ? {} : { effectIntensity: undefined }) })}
                  options={[{ value: "", label: "No effect" }, ...VIDEO_EDIT_EFFECTS.filter((effect) => effect !== "none").map((effect) => ({ value: effect, label: effect }))]}
                />
              </Field>
              {grade.effect && (
                <Field label="Effect intensity">
                  <NumberInput value={grade.effectIntensity} onChange={(value) => patchGrade({ effectIntensity: value })} min={0} max={1} step={0.05} placeholder="0.6" />
                </Field>
              )}
            </div>
          </Section>

          <Section title="3 · Detail controls">
            <div className="grid gap-2 sm:grid-cols-4">
              <Field label="Denoise temporal"><NumberInput value={detail?.denoise?.temporal} onChange={(value) => patchDenoise({ temporal: value })} min={0} max={6} step={0.1} /></Field>
              <Field label="Denoise spatial"><NumberInput value={detail?.denoise?.spatial} onChange={(value) => patchDenoise({ spatial: value })} min={0} max={6} step={0.1} /></Field>
              <Field label="Denoise method">
                <SelectInput value={detail?.denoise?.method ?? ""} onChange={(value) => value ? patchDenoise({ method: value as NonNullable<Denoise["method"]> }) : patchDetail({ denoise: undefined })} options={[{ value: "", label: "Unset" }, { value: "hqdn3d", label: "hqdn3d" }, { value: "nlmeans", label: "nlmeans" }]} />
              </Field>
              <Field label="Sharpen amount"><NumberInput value={detail?.sharpen?.amount} onChange={(value) => patchSharpen({ amount: value })} min={0} max={2} step={0.05} /></Field>
              <Field label="Sharpen radius"><NumberInput value={detail?.sharpen?.radius} onChange={(value) => patchSharpen({ radius: value })} min={1} max={9} step={0.5} /></Field>
              <Field label="Sharpen threshold"><NumberInput value={detail?.sharpen?.threshold} onChange={(value) => patchSharpen({ threshold: value })} min={0} max={8} step={0.1} /></Field>
              <Field label="Clarity"><NumberInput value={detail?.clarity} onChange={(value) => patchDetail({ clarity: value })} min={-1} max={1} step={0.01} /></Field>
              <Field label="Dehaze"><NumberInput value={detail?.dehaze} onChange={(value) => patchDetail({ dehaze: value })} min={0} max={1} step={0.01} /></Field>
            </div>
            <details className="text-[10px] text-zinc-400">
              <summary className="cursor-pointer text-zinc-300">Advanced grade JSON (curves, HSL secondary, colour wheels)</summary>
              <p className="mt-1 text-zinc-500">Keys are curves, secondary and wheels. Leave as {"{}"} when unused. These values are validated on save.</p>
              <textarea
                value={advancedGradeText}
                onChange={(event) => setAdvancedGradeText(event.target.value)}
                rows={6}
                spellCheck={false}
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 p-2 font-mono text-[10px] text-zinc-200"
              />
            </details>
          </Section>

          <Section title="4 · Editable limits" hint="Maximum change allowed when a clip keeps its own grade.">
            <div className="grid gap-2 sm:grid-cols-4">
              {LIMIT_FIELDS.map(({ key, label, min, max, step }) => (
                <Field key={key} label={label}>
                  <NumberInput value={draft.definition.limits?.[key]} onChange={(value) => patchLimits(key, value)} min={min} max={max} step={step} placeholder="No limit" />
                </Field>
              ))}
            </div>
          </Section>

          <Section title="5 · Output tied to camera">
            <label className="flex items-center gap-1.5 text-[10px] text-zinc-300">
              <input type="checkbox" checked={Boolean(output)} onChange={(event) => patchDefinition({ output: event.target.checked ? { hdr: "sdr" } : undefined })} className="accent-sky-500" />
              Apply output settings when the timeline has no codec yet
            </label>
            {output && (
              <div className="grid gap-2 sm:grid-cols-4">
                <Field label="Codec">
                  <SelectInput value={output.codec ?? ""} onChange={(value) => patchOutput({ codec: value ? value as Output["codec"] : undefined })} options={[{ value: "", label: "Keep plan codec" }, ...VIDEO_EDIT_CODEC_OPTIONS.map((option) => ({ value: option.value, label: option.label }))]} />
                </Field>
                <Field label="CRF"><NumberInput value={output.crf} onChange={(value) => patchOutput({ crf: value === undefined ? undefined : Math.round(value) })} min={12} max={40} step={1} /></Field>
                <Field label="Bitrate Mbps (optional)"><NumberInput value={output.bitrateMbps} onChange={(value) => patchOutput({ bitrateMbps: value })} min={1} max={800} step={1} /></Field>
                <Field label="Pixel format">
                  <SelectInput value={output.pixFmt ?? ""} onChange={(value) => patchOutput({ pixFmt: value ? value as Output["pixFmt"] : undefined })} options={[{ value: "", label: "Default" }, ...CAMERA_PIX_FMTS.map((value) => ({ value, label: value }))]} />
                </Field>
                <Field label="Encode preset"><TextInput value={output.encodePreset ?? ""} onChange={(value) => patchOutput({ encodePreset: value.trim() ? value.trim() : undefined })} placeholder="medium" maxLength={24} /></Field>
                <Field label="HDR mode">
                  <SelectInput value={output.hdr} onChange={(value) => patchOutput({ hdr: value as Output["hdr"] })} options={CAMERA_HDR_MODES.map((value) => ({ value, label: value }))} />
                </Field>
                <Field label="Audio bitrate kbps"><NumberInput value={output.audioBitrateKbps} onChange={(value) => patchOutput({ audioBitrateKbps: value === undefined ? undefined : Math.round(value) })} min={64} max={512} step={16} /></Field>
                <Field label="Review notes"><TextInput value={output.reviewNotes ?? ""} onChange={(value) => patchOutput({ reviewNotes: value.trim() ? value.trim() : undefined })} maxLength={500} /></Field>
              </div>
            )}
          </Section>

          <Section title="6 · Camera-mic audio cleanup">
            <label className="flex items-center gap-1.5 text-[10px] text-zinc-300">
              <input type="checkbox" checked={Boolean(audio)} onChange={(event) => patchDefinition({ audio: event.target.checked ? { highpassHz: 80, lowpassHz: 16000, humHz: "none", denoise: true } : undefined })} className="accent-sky-500" />
              Fill audio cleanup fields that the timeline has not set
            </label>
            {audio && (
              <div className="grid gap-2 sm:grid-cols-4">
                <Field label="Highpass Hz"><NumberInput value={audio.highpassHz} onChange={(value) => patchAudio({ highpassHz: value })} min={20} max={2000} step={10} /></Field>
                <Field label="Lowpass Hz"><NumberInput value={audio.lowpassHz} onChange={(value) => patchAudio({ lowpassHz: value })} min={1000} max={20000} step={100} /></Field>
                <Field label="Gain trim dB"><NumberInput value={audio.gainTrimDb} onChange={(value) => patchAudio({ gainTrimDb: value })} min={-12} max={12} step={0.5} /></Field>
                <Field label="Denoise strength"><NumberInput value={audio.denoiseStrength} onChange={(value) => patchAudio({ denoiseStrength: value })} min={0} max={1} step={0.05} /></Field>
                <Field label="Hum notch">
                  <SelectInput value={audio.humHz ?? ""} onChange={(value) => patchAudio({ humHz: value ? value as Audio["humHz"] : undefined })} options={[{ value: "", label: "Unset" }, { value: "50", label: "50 Hz" }, { value: "60", label: "60 Hz" }, { value: "none", label: "None" }]} />
                </Field>
                <Field label="Denoise">
                  <SelectInput value={booleanSelectValue(audio.denoise)} onChange={(value) => patchAudio({ denoise: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "On" }, { value: "false", label: "Off" }]} />
                </Field>
                <Field label="Compressor">
                  <SelectInput value={booleanSelectValue(audio.compressor)} onChange={(value) => patchAudio({ compressor: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "On" }, { value: "false", label: "Off" }]} />
                </Field>
                <Field label="Limiter">
                  <SelectInput value={booleanSelectValue(audio.limiter)} onChange={(value) => patchAudio({ limiter: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "On" }, { value: "false", label: "Off" }]} />
                </Field>
                <Field label="De-esser">
                  <SelectInput value={booleanSelectValue(audio.deEsser)} onChange={(value) => patchAudio({ deEsser: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "On" }, { value: "false", label: "Off" }]} />
                </Field>
                <Field label="Normalize loudness">
                  <SelectInput value={booleanSelectValue(audio.normalizeLoudness)} onChange={(value) => patchAudio({ normalizeLoudness: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "On" }, { value: "false", label: "Off" }]} />
                </Field>
              </div>
            )}
          </Section>

          <Section title="7 · AI rules">
            <label className="flex items-center gap-1.5 text-[10px] text-zinc-300">
              <input type="checkbox" checked={Boolean(ai)} onChange={(event) => patchDefinition({ ai: event.target.checked ? { lockGrade: true, lockLook: true } : undefined })} className="accent-sky-500" />
              Give the AI planner camera-profile rules
            </label>
            {ai && (
              <div className="grid gap-2 sm:grid-cols-3">
                <Field label="Lock grade">
                  <SelectInput value={booleanSelectValue(ai.lockGrade)} onChange={(value) => patchAi({ lockGrade: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "Locked" }, { value: "false", label: "Free" }]} />
                </Field>
                <Field label="Lock look">
                  <SelectInput value={booleanSelectValue(ai.lockLook)} onChange={(value) => patchAi({ lockLook: optionalBooleanSelect(value) })} options={[{ value: "", label: "Unset" }, { value: "true", label: "Locked" }, { value: "false", label: "Free" }]} />
                </Field>
                <Field label="Suggested transition">
                  <SelectInput value={ai.suggestedTransition ?? ""} onChange={(value) => patchAi({ suggestedTransition: value ? value as Ai["suggestedTransition"] : undefined })} options={[{ value: "", label: "None" }, ...VIDEO_EDIT_TRANSITION_OPTIONS.map((option) => ({ value: option.value, label: option.label }))]} />
                </Field>
                <Field label="Suggested treatment preset">
                  <SelectInput value={ai.suggestedStylePreset ?? ""} onChange={(value) => patchAi({ suggestedStylePreset: value ? value as Ai["suggestedStylePreset"] : undefined })} options={[{ value: "", label: "None" }, ...STYLE_PRESET_IDS.map((value) => ({ value, label: value }))]} />
                </Field>
                <Field label="Allowed effects (comma separated)">
                  <TextInput value={allowedEffectsText} onChange={setAllowedEffectsText} placeholder="mono, grain" maxLength={500} />
                </Field>
                <Field label="Never use effects (comma separated)">
                  <TextInput value={avoidEffectsText} onChange={setAvoidEffectsText} placeholder="inverted, posterize" maxLength={500} />
                </Field>
                <label className="block space-y-0.5 text-[10px] text-zinc-400 sm:col-span-3">
                  <span>Prompt hint</span>
                  <textarea
                    value={ai.promptHint ?? ""}
                    onChange={(event) => patchAi({ promptHint: event.target.value.trim() ? event.target.value : undefined })}
                    rows={2}
                    maxLength={400}
                    className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
                  />
                </label>
              </div>
            )}
          </Section>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void saveProfile()}
              disabled={isSaving}
              className="rounded border border-sky-600 bg-sky-950/60 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-900/60 disabled:opacity-40"
            >
              {isSaving ? "Saving…" : mode === "edit" ? "Save changes" : "Create profile"}
            </button>
            <button type="button" onClick={closeForm} disabled={isSaving} className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">
              Cancel
            </button>
            <span className="text-[10px] text-zinc-500">Profile changes apply to new renders. A queued render may still use the profile copy from when it started.</span>
          </div>
        </div>
      )}
    </div>
  );
}
