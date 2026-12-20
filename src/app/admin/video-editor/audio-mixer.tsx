"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  VIDEO_EDIT_AUDIO_INSERTS,
  VIDEO_EDIT_AUTOMATION_MODES,
  dbToGain,
} from "@/lib/video-edit-plan";

export type MixerInsertType = (typeof VIDEO_EDIT_AUDIO_INSERTS)[number];

export type MixerInsert = {
  type: MixerInsertType;
  frequency?: number;
  gainDb?: number;
  q?: number;
  thresholdDb?: number;
  ratio?: number;
  attackMs?: number;
  releaseMs?: number;
};

export type MixerSend = { busId: string; levelDb: number };

export type MixerBus = {
  id: string;
  name: string;
  kind: "submix" | "fx";
  output?: string;
  muted?: boolean;
  solo?: boolean;
  faderDb?: number;
  reverb?: { decaySeconds: number; wet: number };
  delay?: { timeMs: number; feedback: number; wet: number };
};

export type MixerTrack = {
  id: string;
  name: string;
  kind: "video" | "audio";
  volume?: number;
  pan?: number;
  automation?: (typeof VIDEO_EDIT_AUTOMATION_MODES)[number];
  inserts?: MixerInsert[];
  sends?: MixerSend[];
  output?: string;
  volumeKeyframes?: Array<{ atSeconds: number; volume: number }>;
};

const INSERT_LABELS: Record<MixerInsertType, string> = {
  eq: "EQ band",
  highpass: "High-pass",
  lowpass: "Low-pass",
  compressor: "Compressor",
  gate: "Noise gate",
  deesser: "De-esser",
  limiter: "Limiter",
  chorus: "Chorus",
  spatial: "Spatial pan",
};

const INSERT_DEFAULTS: Record<MixerInsertType, MixerInsert> = {
  eq: { type: "eq", frequency: 1000, gainDb: 0, q: 1 },
  highpass: { type: "highpass", frequency: 80 },
  lowpass: { type: "lowpass", frequency: 12000 },
  compressor: { type: "compressor", thresholdDb: -18, ratio: 4, attackMs: 10, releaseMs: 200 },
  gate: { type: "gate", thresholdDb: -45, ratio: 6, attackMs: 5, releaseMs: 150 },
  deesser: { type: "deesser" },
  limiter: { type: "limiter" },
  chorus: { type: "chorus", frequency: 0.25 },
  spatial: { type: "spatial" },
};

const NUMERIC_INSERT_PARAMS: Record<
  MixerInsertType,
  Array<{ key: keyof MixerInsert; label: string; min: number; max: number; step: number }>
> = {
  eq: [
    { key: "frequency", label: "Hz", min: 20, max: 20000, step: 10 },
    { key: "gainDb", label: "dB", min: -24, max: 24, step: 0.5 },
    { key: "q", label: "Q", min: 0.1, max: 10, step: 0.1 },
  ],
  highpass: [{ key: "frequency", label: "Hz", min: 20, max: 2000, step: 5 }],
  lowpass: [{ key: "frequency", label: "Hz", min: 1000, max: 20000, step: 100 }],
  compressor: [
    { key: "thresholdDb", label: "Thresh", min: -60, max: 0, step: 0.5 },
    { key: "ratio", label: "Ratio", min: 1, max: 20, step: 0.5 },
    { key: "attackMs", label: "Attack", min: 0.1, max: 500, step: 0.5 },
    { key: "releaseMs", label: "Release", min: 5, max: 2000, step: 5 },
  ],
  gate: [
    { key: "thresholdDb", label: "Thresh", min: -60, max: 0, step: 0.5 },
    { key: "ratio", label: "Ratio", min: 1, max: 20, step: 0.5 },
  ],
  deesser: [],
  limiter: [],
  chorus: [],
  spatial: [],
};

const AUTOMATION_LABELS: Record<(typeof VIDEO_EDIT_AUTOMATION_MODES)[number], string> = {
  off: "Off",
  read: "Read",
  touch: "Touch",
  latch: "Latch",
  write: "Write",
};

export function AudioMixer({
  tracks,
  buses,
  getPlayheadSeconds,
  onChangeTrack,
  onChangeBus,
  onAddBus,
  onRemoveBus,
}: Readonly<{
  tracks: MixerTrack[];
  buses: MixerBus[];
  getPlayheadSeconds: () => number;
  onChangeTrack: (trackId: string, patch: Partial<MixerTrack>) => void;
  onChangeBus: (busId: string, patch: Partial<MixerBus>) => void;
  onAddBus: () => void;
  onRemoveBus: (busId: string) => void;
}>) {
  const audioTracks = tracks.filter((track) => track.kind === "audio");
  if (audioTracks.length === 0) return null;

  const updateInsert = (track: MixerTrack, index: number, patch: Partial<MixerInsert>) => {
    const inserts = (track.inserts ?? []).map((insert, insertIndex) =>
      insertIndex === index ? { ...insert, ...patch } : insert
    );
    onChangeTrack(track.id, { inserts });
  };

  const renderInserts = (track: MixerTrack) => (
    <div className="space-y-1 rounded border border-zinc-800 bg-zinc-950/60 p-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">Inserts</span>
        <button
          type="button"
          onClick={() => onChangeTrack(track.id, {
            inserts: [...(track.inserts ?? []), { ...INSERT_DEFAULTS.eq }].slice(0, 4),
          })}
          disabled={(track.inserts ?? []).length >= 4}
          className="inline-flex items-center gap-1 rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" /> Insert
        </button>
      </div>
      {(track.inserts ?? []).length === 0 ? (
        <p className="text-[10px] text-zinc-600">No inserts. Up to four per track.</p>
      ) : (
        (track.inserts ?? []).map((insert, index) => (
          <div key={`${insert.type}-${index}`} className="flex flex-wrap items-end gap-1">
            <select
              aria-label={`Insert ${index + 1} type`}
              value={insert.type}
              onChange={(event) => {
                const type = event.target.value as MixerInsertType;
                const inserts = (track.inserts ?? []).map((entry, insertIndex) =>
                  insertIndex === index ? { ...INSERT_DEFAULTS[type] } : entry
                );
                onChangeTrack(track.id, { inserts });
              }}
              className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
            >
              {VIDEO_EDIT_AUDIO_INSERTS.map((type) => (
                <option key={type} value={type}>{INSERT_LABELS[type]}</option>
              ))}
            </select>
            {NUMERIC_INSERT_PARAMS[insert.type].map((param) => (
              <label key={String(param.key)} className="flex items-center gap-1 text-[9px] text-zinc-500">
                {param.label}
                <input
                  type="number"
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  value={Number(insert[param.key] ?? 0)}
                  onChange={(event) => updateInsert(track, index, {
                    [param.key]: Number(event.target.value),
                  } as Partial<MixerInsert>)}
                  className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() => onChangeTrack(track.id, {
                inserts: (track.inserts ?? []).filter((_, insertIndex) => insertIndex !== index),
              })}
              aria-label={`Remove insert ${index + 1}`}
              className="rounded p-1 text-red-300 hover:bg-zinc-800"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))
      )}
    </div>
  );

  const renderRouting = (track: MixerTrack) => (
    <div className="grid gap-1 rounded border border-zinc-800 bg-zinc-950/60 p-2 sm:grid-cols-2">
      <label className="space-y-0.5 text-[9px] text-zinc-500">
        <span>Output</span>
        <select
          value={track.output ?? "master"}
          onChange={(event) => onChangeTrack(track.id, {
            output: event.target.value === "master" ? undefined : event.target.value,
          })}
          className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
        >
          <option value="master">Master</option>
          {buses.map((bus) => (
            <option key={bus.id} value={bus.id}>{bus.name} ({bus.kind})</option>
          ))}
        </select>
      </label>
      <label className="space-y-0.5 text-[9px] text-zinc-500">
        <span>Automation</span>
        <select
          value={track.automation ?? "off"}
          onChange={(event) => onChangeTrack(track.id, {
            automation: event.target.value as MixerTrack["automation"],
          })}
          className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
        >
          {VIDEO_EDIT_AUTOMATION_MODES.map((mode) => (
            <option key={mode} value={mode}>{AUTOMATION_LABELS[mode]}</option>
          ))}
        </select>
      </label>
      <div className="space-y-1 sm:col-span-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">Sends</span>
          <button
            type="button"
            onClick={() => {
              const bus = buses.find((entry) =>
                !(track.sends ?? []).some((send) => send.busId === entry.id)
              );
              if (!bus) return;
              onChangeTrack(track.id, {
                sends: [...(track.sends ?? []), { busId: bus.id, levelDb: -12 }].slice(0, 2),
              });
            }}
            disabled={(track.sends ?? []).length >= 2 || buses.length === 0}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" /> Send
          </button>
        </div>
        {(track.sends ?? []).map((send, index) => (
          <div key={`${send.busId}-${index}`} className="flex flex-wrap items-center gap-1 text-[9px] text-zinc-500">
            <select
              aria-label={`Send ${index + 1} bus`}
              value={send.busId}
              onChange={(event) => onChangeTrack(track.id, {
                sends: (track.sends ?? []).map((entry, sendIndex) =>
                  sendIndex === index ? { ...entry, busId: event.target.value } : entry
                ),
              })}
              className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
            >
              {buses.map((bus) => (
                <option key={bus.id} value={bus.id}>{bus.name}</option>
              ))}
            </select>
            <label className="flex items-center gap-1">
              dB
              <input
                type="number"
                min={-60}
                max={6}
                step={0.5}
                value={send.levelDb}
                onChange={(event) => onChangeTrack(track.id, {
                  sends: (track.sends ?? []).map((entry, sendIndex) =>
                    sendIndex === index ? { ...entry, levelDb: Number(event.target.value) } : entry
                  ),
                })}
                className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
              />
            </label>
            <span className="text-[9px] text-zinc-600">gain {dbToGain(send.levelDb).toFixed(2)}</span>
            <button
              type="button"
              onClick={() => onChangeTrack(track.id, {
                sends: (track.sends ?? []).filter((_, sendIndex) => sendIndex !== index),
              })}
              aria-label={`Remove send ${index + 1}`}
              className="rounded p-1 text-red-300 hover:bg-zinc-800"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 text-[10px] text-zinc-400 sm:col-span-2">
        <button
          type="button"
          onClick={() => {
            const keyframes = [...(track.volumeKeyframes ?? [])];
            const atSeconds = Math.max(0, getPlayheadSeconds());
            const volume = track.volume ?? 1;
            keyframes.push({ atSeconds, volume });
            if (keyframes.length === 1) keyframes.unshift({ atSeconds: 0, volume });
            keyframes.sort((left, right) => left.atSeconds - right.atSeconds);
            onChangeTrack(track.id, { volumeKeyframes: keyframes.slice(0, 12) });
          }}
          className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800"
        >
          Write fader keyframe at playhead
        </button>
        {(track.volumeKeyframes ?? []).length > 0 && (
          <>
            <span>{track.volumeKeyframes?.length} keyframes</span>
            <button
              type="button"
              onClick={() => onChangeTrack(track.id, { volumeKeyframes: undefined })}
              className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-red-300 hover:bg-zinc-800"
            >
              Clear automation
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-medium text-zinc-300">Audio mixer</h4>
          <p className="mt-0.5 text-[10px] text-zinc-500">
            Per-track inserts, sends to FX and submix buses, routing, fader automation and bus effects. Faders write keyframes only in Touch, Latch or Write mode.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddBus}
          disabled={buses.length >= 4}
          className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" /> Mix bus
        </button>
      </div>

      {buses.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {buses.map((bus) => (
            <div key={bus.id} className="space-y-1 rounded border border-zinc-800 bg-zinc-950/60 p-2">
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={bus.name}
                  onChange={(event) => onChangeBus(bus.id, { name: event.target.value })}
                  aria-label={`Bus ${bus.id} name`}
                  className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-white"
                />
                <select
                  aria-label={`Bus ${bus.id} kind`}
                  value={bus.kind}
                  onChange={(event) => onChangeBus(bus.id, { kind: event.target.value as MixerBus["kind"] })}
                  className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
                >
                  <option value="submix">Submix</option>
                  <option value="fx">FX</option>
                </select>
                <select
                  aria-label={`Bus ${bus.id} output`}
                  value={bus.output ?? "master"}
                  onChange={(event) => onChangeBus(bus.id, { output: event.target.value === "master" ? undefined : event.target.value })}
                  className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
                >
                  <option value="master">Master</option>
                  {buses.filter((candidate) => candidate.id !== bus.id).map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1 text-[9px] text-zinc-400">
                  <input
                    type="checkbox"
                    checked={Boolean(bus.muted)}
                    onChange={(event) => onChangeBus(bus.id, { muted: event.target.checked })}
                    aria-label={`Mute bus ${bus.name}`}
                    className="accent-amber-500"
                  />
                  Mute
                </label>
                <label className="inline-flex items-center gap-1 text-[9px] text-zinc-400">
                  <input
                    type="checkbox"
                    checked={Boolean(bus.solo)}
                    onChange={(event) => onChangeBus(bus.id, { solo: event.target.checked })}
                    aria-label={`Solo bus ${bus.name}`}
                    className="accent-amber-500"
                  />
                  Solo
                </label>
                <button
                  type="button"
                  onClick={() => onRemoveBus(bus.id)}
                  aria-label={`Remove bus ${bus.name}`}
                  className="rounded p-1 text-red-300 hover:bg-zinc-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[9px] text-zinc-500">
                <label className="flex items-center gap-1">
                  Fader dB
                  <input
                    type="number"
                    min={-60}
                    max={12}
                    step={0.5}
                    value={bus.faderDb ?? 0}
                    onChange={(event) => onChangeBus(bus.id, { faderDb: Number(event.target.value) })}
                    className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={Boolean(bus.reverb)}
                    onChange={(event) => onChangeBus(bus.id, {
                      reverb: event.target.checked ? { decaySeconds: 1.2, wet: 0.3 } : undefined,
                    })}
                    className="accent-amber-500"
                  />
                  Reverb
                </label>
                {bus.reverb && (
                  <>
                    <input
                      type="number"
                      min={0.1}
                      max={10}
                      step={0.1}
                      aria-label={`${bus.name} reverb decay`}
                      value={bus.reverb.decaySeconds}
                      onChange={(event) => onChangeBus(bus.id, {
                        reverb: { ...bus.reverb!, decaySeconds: Number(event.target.value) },
                      })}
                      className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      aria-label={`${bus.name} reverb wet`}
                      value={bus.reverb.wet}
                      onChange={(event) => onChangeBus(bus.id, {
                        reverb: { ...bus.reverb!, wet: Number(event.target.value) },
                      })}
                      className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                    />
                  </>
                )}
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={Boolean(bus.delay)}
                    onChange={(event) => onChangeBus(bus.id, {
                      delay: event.target.checked ? { timeMs: 250, feedback: 0.25, wet: 0.2 } : undefined,
                    })}
                    className="accent-amber-500"
                  />
                  Delay
                </label>
                {bus.delay && (
                  <>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      step={5}
                      aria-label={`${bus.name} delay time`}
                      value={bus.delay.timeMs}
                      onChange={(event) => onChangeBus(bus.id, {
                        delay: { ...bus.delay!, timeMs: Number(event.target.value) },
                      })}
                      className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      max={0.95}
                      step={0.05}
                      aria-label={`${bus.name} delay feedback`}
                      value={bus.delay.feedback}
                      onChange={(event) => onChangeBus(bus.id, {
                        delay: { ...bus.delay!, feedback: Number(event.target.value) },
                      })}
                      className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      aria-label={`${bus.name} delay wet`}
                      value={bus.delay.wet}
                      onChange={(event) => onChangeBus(bus.id, {
                        delay: { ...bus.delay!, wet: Number(event.target.value) },
                      })}
                      className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                    />
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {audioTracks.map((track) => (
        <div key={track.id} className="space-y-1.5 rounded border border-zinc-800 bg-zinc-950/40 p-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">{track.name}</p>
          {renderInserts(track)}
          {renderRouting(track)}
        </div>
      ))}
    </div>
  );
}
