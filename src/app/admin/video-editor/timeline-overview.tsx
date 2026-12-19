"use client";

import { useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import {
  getFramesPerSecond,
  getMinimumSegmentDuration,
  getSegmentOutputDuration,
  getVideoEditDuration,
  snapVideoLayerTimelineStart,
  snapSecondsToFrame,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

interface TimelineOverviewProps {
  plan: VideoEditPlan;
  id?: string;
  editable?: boolean;
  sourceDurations?: number[];
  /** Compact camera-profile label by profile id, shown on each clip. */
  profileLabels?: Record<string, string>;
  onReorder?: (from: number, to: number) => void;
  onTrim?: (index: number, startSeconds: number, endSeconds: number) => void;
  onSplitAtPlayhead?: (timeSeconds: number) => void;
  onMoveVideoLayer?: (index: number, timelineStartSeconds: number) => void;
  onAddMarker?: (timeSeconds: number) => void;
  onRenameMarker?: (index: number, label: string) => void;
  onRemoveMarker?: (index: number) => void;
  onSeek?: (seconds: number) => void;
  /** Open client review comments, drawn as markers at their timecodes. */
  reviewComments?: Array<{ id: string; timeSeconds: number | null; body: string; authorName: string; resolved: boolean }>;
}

interface TrimPreview {
  pointerId: number;
  index: number;
  edge: "in" | "out";
  startX: number;
  trackWidth: number;
  initialStart: number;
  initialEnd: number;
  startSeconds: number;
  endSeconds: number;
}

interface VideoLayerMovePreview {
  pointerId: number;
  index: number;
  startX: number;
  trackWidth: number;
  initialStartSeconds: number;
  timelineStartSeconds: number;
}

function formatTimecode(seconds: number, frameRate: number) {
  const totalFrames = Math.max(0, Math.round(seconds * getFramesPerSecond(frameRate)));
  const frames = totalFrames % Math.round(getFramesPerSecond(frameRate));
  const totalSeconds = Math.floor(totalFrames / frameRate);
  const secondsPart = totalSeconds % 60;
  const minutesPart = Math.floor(totalSeconds / 60) % 60;
  const hoursPart = Math.floor(totalSeconds / 3600);
  return `${hoursPart.toString().padStart(2, "0")}:${minutesPart.toString().padStart(2, "0")}:${secondsPart.toString().padStart(2, "0")}:${frames.toString().padStart(2, "0")}`;
}

export function TimelineOverview({
  plan,
  id,
  editable = false,
  sourceDurations = [],
  profileLabels = {},
  onReorder,
  onTrim,
  onSplitAtPlayhead,
  onMoveVideoLayer,
  onAddMarker,
  onRenameMarker,
  onRemoveMarker,
  onSeek,
  reviewComments = [],
}: TimelineOverviewProps) {
  const [trimPreview, setTrimPreview] = useState<TrimPreview | null>(null);
  const [videoLayerMovePreview, setVideoLayerMovePreview] = useState<VideoLayerMovePreview | null>(null);
  const [playheadSeconds, setPlayheadSeconds] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const videoLayerTrackRef = useRef<HTMLDivElement>(null);
  const duration = Math.max(0.1, getVideoEditDuration(plan));
  const markers = plan.markers ?? [];
  const segments = plan.segments.map((segment, index) =>
    trimPreview?.index === index
      ? { ...segment, startSeconds: trimPreview.startSeconds, endSeconds: trimPreview.endSeconds }
      : segment
  );
  const clips = segments.map((segment, index) => {
    const clipDuration = Math.max(0.1, getSegmentOutputDuration(segment));
    const start = segments.slice(0, index).reduce((total, previous) => {
      const previousDuration = getSegmentOutputDuration(previous);
      const overlap = plan.transition !== "cut" && !previous.hardCutAfter
        ? plan.transitionDurationSeconds
        : 0;
      return total + previousDuration - overlap;
    }, 0);
    return { start, duration: clipDuration, segment, index };
  });
  const ticks = Array.from({ length: 5 }, (_, index) => duration * index / 4);
  const markerPins = markers.map((marker, index) => (
    <button
      key={`${marker.timeSeconds}-${index}`}
      type="button"
      aria-label={`Seek to ${marker.label || `Marker ${index + 1}`}`}
      title={`${marker.label || `Marker ${index + 1}`} · ${formatTimecode(marker.timeSeconds, plan.frameRate)}`}
      className="absolute bottom-0 z-10 -translate-x-1/2 px-1 text-[10px] leading-none text-amber-300 hover:text-white"
      style={{ left: `${(marker.timeSeconds / duration) * 100}%` }}
      onClick={(event) => {
        event.stopPropagation();
        setPlayheadSeconds(marker.timeSeconds);
        onSeek?.(marker.timeSeconds);
      }}
    >
      ◆
    </button>
  ));

  const openReviewComments = reviewComments.filter(
    (comment) => !comment.resolved && comment.timeSeconds !== null
  );
  const reviewCommentPins = openReviewComments.map((comment) => (
    <button
      key={comment.id}
      type="button"
      aria-label={`Seek to client comment at ${formatTimecode(comment.timeSeconds as number, plan.frameRate)}`}
      title={`Client comment from ${comment.authorName}: ${comment.body}`}
      className="absolute bottom-0 z-10 -translate-x-1/2 px-0.5 text-[10px] leading-none text-rose-400 hover:text-white"
      style={{ left: `${Math.min(100, ((comment.timeSeconds as number) / duration) * 100)}%` }}
      onClick={(event) => {
        event.stopPropagation();
        setPlayheadSeconds(comment.timeSeconds as number);
        onSeek?.(comment.timeSeconds as number);
      }}
    >
      ●
    </button>
  ));

  const startTrim = (event: PointerEvent<HTMLButtonElement>, index: number, edge: "in" | "out") => {
    if (!editable) return;
    event.preventDefault();
    event.stopPropagation();
    const segment = plan.segments[index];
    const trackWidth = trackRef.current?.getBoundingClientRect().width ?? 0;
    if (!segment || trackWidth <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setTrimPreview({
      pointerId: event.pointerId,
      index,
      edge,
      startX: event.clientX,
      trackWidth,
      initialStart: segment.startSeconds,
      initialEnd: segment.endSeconds,
      startSeconds: segment.startSeconds,
      endSeconds: segment.endSeconds,
    });
  };

  const moveTrim = (event: PointerEvent<HTMLButtonElement>) => {
    if (!trimPreview || trimPreview.pointerId !== event.pointerId) return;
    const segment = plan.segments[trimPreview.index];
    if (!segment) return;
    const segmentOutput = Math.max(0.001, getSegmentOutputDuration(segment));
    const sourceSecondsPerOutput = (segment.endSeconds - segment.startSeconds) / segmentOutput;
    const delta = snapSecondsToFrame(
      ((event.clientX - trimPreview.startX) / trimPreview.trackWidth) * duration * sourceSecondsPerOutput,
      plan.frameRate
    );
    const sourceDuration = sourceDurations[segment.clipNumber - 1] ?? trimPreview.initialEnd;
    const minLength = getMinimumSegmentDuration(plan.frameRate);
    const startSeconds = trimPreview.edge === "in"
      ? Math.min(
        trimPreview.initialEnd - minLength,
        Math.max(0, snapSecondsToFrame(trimPreview.initialStart + delta, plan.frameRate))
      )
      : trimPreview.initialStart;
    const endSeconds = trimPreview.edge === "out"
      ? Math.max(
        trimPreview.initialStart + minLength,
        Math.min(
          Math.floor(sourceDuration * getFramesPerSecond(plan.frameRate) + 1e-6) /
            getFramesPerSecond(plan.frameRate),
          snapSecondsToFrame(trimPreview.initialEnd + delta, plan.frameRate)
        )
      )
      : trimPreview.initialEnd;
    setTrimPreview({ ...trimPreview, startSeconds, endSeconds });
  };

  const finishTrim = (event: PointerEvent<HTMLButtonElement>) => {
    if (!trimPreview || trimPreview.pointerId !== event.pointerId) return;
    if (
      trimPreview.startSeconds !== trimPreview.initialStart ||
      trimPreview.endSeconds !== trimPreview.initialEnd
    ) {
      onTrim?.(trimPreview.index, trimPreview.startSeconds, trimPreview.endSeconds);
    }
    setTrimPreview(null);
  };

  const startVideoLayerMove = (event: PointerEvent<HTMLDivElement>, index: number) => {
    if (!editable) return;
    event.preventDefault();
    const trackWidth = videoLayerTrackRef.current?.getBoundingClientRect().width ?? 0;
    const layer = plan.videoLayers[index];
    if (!layer || trackWidth <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setVideoLayerMovePreview({
      pointerId: event.pointerId,
      index,
      startX: event.clientX,
      trackWidth,
      initialStartSeconds: layer.timelineStartSeconds,
      timelineStartSeconds: layer.timelineStartSeconds,
    });
  };

  const moveVideoLayer = (event: PointerEvent<HTMLDivElement>) => {
    if (!videoLayerMovePreview || videoLayerMovePreview.pointerId !== event.pointerId) return;
    const layer = plan.videoLayers[videoLayerMovePreview.index];
    if (!layer) return;
    const deltaSeconds = (
      (event.clientX - videoLayerMovePreview.startX) / videoLayerMovePreview.trackWidth
    ) * duration;
    setVideoLayerMovePreview({
      ...videoLayerMovePreview,
      timelineStartSeconds: snapVideoLayerTimelineStart(
        layer,
        videoLayerMovePreview.initialStartSeconds + deltaSeconds,
        duration,
        plan.frameRate
      ),
    });
  };

  const finishVideoLayerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!videoLayerMovePreview || videoLayerMovePreview.pointerId !== event.pointerId) return;
    if (videoLayerMovePreview.timelineStartSeconds !== videoLayerMovePreview.initialStartSeconds) {
      onMoveVideoLayer?.(videoLayerMovePreview.index, videoLayerMovePreview.timelineStartSeconds);
    }
    setVideoLayerMovePreview(null);
  };

  const nudgeVideoLayer = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    if (!editable || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const layer = plan.videoLayers[index];
    if (!layer) return;
    const frameStep = (event.shiftKey ? 10 : 1) / getFramesPerSecond(plan.frameRate);
    const requestedStart = event.key === "Home"
      ? 0
      : event.key === "End"
        ? duration
        : layer.timelineStartSeconds + (event.key === "ArrowRight" ? frameStep : -frameStep);
    onMoveVideoLayer?.(index, snapVideoLayerTimelineStart(
      layer,
      requestedStart,
      duration,
      plan.frameRate
    ));
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetIndex: number) => {
    event.preventDefault();
    const from = Number(event.dataTransfer.getData("text/plain"));
    if (Number.isInteger(from) && from >= 0 && from < clips.length && from !== targetIndex) {
      onReorder?.(from, targetIndex);
    }
  };

  const clipBars = clips.map(({ start, duration: clipDuration, segment, index }) => {
    const effectiveProfileId = segment.cameraProfileId ?? plan.cameraProfileId;
    const profileLabel = effectiveProfileId ? profileLabels[effectiveProfileId] ?? effectiveProfileId : undefined;
    return (
    <div
      key={`${index}-${segment.clipNumber}`}
      draggable={editable && !trimPreview}
      onDragStart={(event) => {
        if (event.target instanceof HTMLButtonElement) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
      }}
      onDragOver={(event) => {
        if (editable) event.preventDefault();
      }}
      onDrop={(event) => handleDrop(event, index)}
      title={`Clip ${segment.clipNumber} · ${formatTimecode(segment.startSeconds, plan.frameRate)}–${formatTimecode(segment.endSeconds, plan.frameRate)}${profileLabel ? ` · ${profileLabel}` : ""}${segment.cameraProfileId ? " (clip override)" : ""}`}
      className="absolute inset-y-1 overflow-hidden rounded-sm border border-sky-400/40 bg-sky-800/80 text-left text-[11px] font-medium text-sky-50 shadow-sm"
      style={{
        left: `${(start / duration) * 100}%`,
        width: `${Math.min(100 - (start / duration) * 100, (clipDuration / duration) * 100)}%`,
      }}
    >
      <div className="flex h-full items-center gap-1 px-2">
        {editable && (
          <button
            type="button"
            aria-label={`Trim clip ${index + 1} in point`}
            title="Drag to trim the in point by frames"
            className="absolute inset-y-0 left-0 z-10 w-2 cursor-ew-resize touch-none bg-sky-300/70 hover:bg-amber-300"
            onPointerDown={(event) => startTrim(event, index, "in")}
            onPointerMove={moveTrim}
            onPointerUp={finishTrim}
            onPointerCancel={() => setTrimPreview(null)}
          />
        )}
        <div className="min-w-0 flex-1 truncate">
          <span className="block truncate">
            V1 · Clip {segment.clipNumber}
            {segment.speedCurve && (
              <span className="ml-1 rounded bg-amber-400/90 px-1 text-[9px] font-semibold text-zinc-950" title="Speed ramp">RAMP</span>
            )}
            {segment.freezeFrame && (
              <span className="ml-1 rounded bg-cyan-300/90 px-1 text-[9px] font-semibold text-zinc-950" title={`Freeze frame ${segment.freezeFrame.durationSeconds.toFixed(1)}s`}>FREEZE</span>
            )}
          </span>
          <span className="block truncate text-[10px] text-sky-100/70">
            {formatTimecode(segment.startSeconds, plan.frameRate)}–{formatTimecode(segment.endSeconds, plan.frameRate)}
            {"(output "}{getSegmentOutputDuration(segment).toFixed(2)}s{")"}
          </span>
        </div>
        {profileLabel && (
          <span className="max-w-[45%] shrink-0 truncate rounded bg-sky-950/80 px-1 py-0.5 text-[9px] font-normal text-sky-200" title={`Camera profile: ${profileLabel}`}>
            {profileLabel}
          </span>
        )}
        {editable && (
          <button
            type="button"
            aria-label={`Trim clip ${index + 1} out point`}
            title="Drag to trim the out point by frames"
            className="absolute inset-y-0 right-0 z-10 w-2 cursor-ew-resize touch-none bg-sky-300/70 hover:bg-amber-300"
            onPointerDown={(event) => startTrim(event, index, "out")}
            onPointerMove={moveTrim}
            onPointerUp={finishTrim}
            onPointerCancel={() => setTrimPreview(null)}
          />
        )}
      </div>
    </div>
  );
  });

  const overlayBars = plan.overlays.map((overlay, index) => (
    <div
      key={`${overlay.startSeconds}-${index}`}
      title={overlay.text}
      className="absolute inset-y-1 overflow-hidden rounded border border-fuchsia-300/40 bg-fuchsia-700/65 px-2 text-[10px] text-fuchsia-50"
      style={{
        left: `${(overlay.startSeconds / duration) * 100}%`,
        width: `${Math.min(100 - (overlay.startSeconds / duration) * 100, ((overlay.endSeconds - overlay.startSeconds) / duration) * 100)}%`,
      }}
    >
      <span className="block truncate">{overlay.text}</span>
    </div>
  ));

  const videoLayerBars = plan.videoLayers.map((layer, index) => {
    const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
    const timelineStartSeconds = videoLayerMovePreview?.index === index
      ? videoLayerMovePreview.timelineStartSeconds
      : layer.timelineStartSeconds;
    const maximumStart = Math.max(0, duration - layerDuration);
    return (
      <div
        key={`${index}-${layer.clipNumber}`}
        role={editable ? "slider" : "img"}
        aria-label={`B-roll clip ${layer.clipNumber} timeline position`}
        aria-valuemin={editable ? 0 : undefined}
        aria-valuemax={editable ? maximumStart : undefined}
        aria-valuenow={editable ? timelineStartSeconds : undefined}
        aria-valuetext={editable ? formatTimecode(timelineStartSeconds, plan.frameRate) : undefined}
        tabIndex={editable ? 0 : undefined}
        onKeyDown={(event) => nudgeVideoLayer(event, index)}
        onPointerDown={(event) => startVideoLayerMove(event, index)}
        onPointerMove={moveVideoLayer}
        onPointerUp={finishVideoLayerMove}
        onPointerCancel={() => setVideoLayerMovePreview(null)}
        title={`B-roll clip ${layer.clipNumber} · ${formatTimecode(layer.sourceStartSeconds, plan.frameRate)}–${formatTimecode(layer.sourceEndSeconds, plan.frameRate)} · ${layer.position}`}
        className={`absolute inset-y-1 overflow-hidden rounded border border-violet-300/40 bg-violet-700/70 px-2 text-[10px] text-violet-50 ${
          editable ? "touch-none select-none cursor-grab active:cursor-grabbing focus:outline-none focus:ring-1 focus:ring-amber-300" : ""
        }`}
        style={{
          left: `${(timelineStartSeconds / duration) * 100}%`,
          width: `${Math.min(
            100 - (timelineStartSeconds / duration) * 100,
            (layerDuration / duration) * 100
          )}%`,
        }}
      >
        <span className="block truncate">B-roll · Clip {layer.clipNumber}</span>
      </div>
    );
  });

  return (
    <section id={id} aria-label="Timeline overview" className="overflow-hidden rounded-md border border-zinc-700 bg-[#17191d]">
      <header className="flex items-center justify-between border-b border-zinc-700 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300">Sequence timeline</span>
          <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-sky-300">
            {plan.aspectRatio} · {plan.frameRate} fps · {plan.quality}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {editable && (
            <button
              type="button"
              onClick={() => onSplitAtPlayhead?.(playheadSeconds)}
              disabled={plan.segments.length >= 12}
              className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
              title="Split the V1 clip under the playhead"
            >
              Split at playhead
            </button>
          )}
          {editable && (
            <button
              type="button"
              onClick={() => onAddMarker?.(playheadSeconds)}
              disabled={markers.length >= 50}
              className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
            >
              Add marker
            </button>
          )}
          <span className="font-mono text-xs text-zinc-400">{formatTimecode(duration, plan.frameRate)}</span>
        </div>
      </header>

      <div className="overflow-x-auto p-3">
        <div className="min-w-[700px]">
          <div className="grid grid-cols-[48px_minmax(0,1fr)] items-end gap-2 pb-1">
            <span />
            <div className="relative h-8">
              <div
                className="relative h-6 cursor-crosshair border-b border-zinc-600"
                onClick={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
                  const time = snapSecondsToFrame(duration * ratio, plan.frameRate);
                  setPlayheadSeconds(time);
                  onSeek?.(time);
                }}
                aria-label="Timeline ruler; click to seek the program monitor"
                role="slider"
                aria-valuemin={0}
                aria-valuemax={duration}
                aria-valuenow={Math.min(duration, playheadSeconds)}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? duration
                      : playheadSeconds + (event.key === "ArrowRight" ? 1 : -1) / getFramesPerSecond(plan.frameRate);
                  const time = snapSecondsToFrame(Math.max(0, Math.min(duration, next)), plan.frameRate);
                  setPlayheadSeconds(time);
                  onSeek?.(time);
                }}
              >
                {ticks.map((tick, index) => (
                  <span
                    key={index}
                    className="absolute bottom-1 font-mono text-[10px] text-zinc-500"
                    style={{ left: `${(tick / duration) * 100}%`, transform: index === 0 ? undefined : "translateX(-50%)" }}
                  >
                    {formatTimecode(tick, plan.frameRate)}
                  </span>
                ))}
              </div>
              <div className="absolute inset-x-0 bottom-0 h-3">{markerPins}{reviewCommentPins}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-2">
              <span className="text-[10px] font-bold text-sky-300">V1</span>
              <div ref={trackRef} className="relative h-12 rounded-sm border border-zinc-700 bg-zinc-950/60">
                {clipBars}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 z-20 w-px bg-amber-400"
                  style={{ left: `${(playheadSeconds / duration) * 100}%` }}
                />
              </div>
            </div>
            <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-2">
              <span className="text-[10px] font-bold text-violet-300">V2</span>
              <div ref={videoLayerTrackRef} className="relative h-8 rounded-sm border border-zinc-700 bg-zinc-950/60">
                {videoLayerBars.length > 0 ? videoLayerBars : (
                  <span className="px-2 py-2 text-[10px] text-zinc-600">B-roll / picture-in-picture</span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-2">
              <span className="text-[10px] font-bold text-fuchsia-300">V3</span>
              <div className="relative h-8 rounded-sm border border-zinc-700 bg-zinc-950/60">
                {overlayBars.length > 0 ? overlayBars : (
                  <span className="px-2 py-2 text-[10px] text-zinc-600">Titles and captions</span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-2">
              <span className="text-[10px] font-bold text-emerald-300">A1</span>
              <div className="relative h-7 rounded-sm border border-zinc-700 bg-zinc-950/60">
                {plan.audio === "original" || plan.audio === "mix" ? (
                  clips.map(({ start, duration: clipDuration, segment, index }) => (
                    <div
                      key={index}
                      className="absolute inset-y-1 rounded-sm border border-emerald-300/30 bg-emerald-700/45"
                      style={{
                        left: `${(start / duration) * 100}%`,
                        width: `${Math.min(100 - (start / duration) * 100, (clipDuration / duration) * 100)}%`,
                      }}
                      aria-label={`Original audio for clip ${segment.clipNumber}`}
                    />
                  ))
                ) : <span className="px-2 py-1 text-[10px] text-zinc-600">Original audio muted</span>}
              </div>
            </div>
            <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-2">
              <span className="text-[10px] font-bold text-amber-300">A2</span>
              <div className="relative h-7 rounded-sm border border-zinc-700 bg-zinc-950/60">
                {plan.audio === "music" || plan.audio === "mix" ? (
                  <div className="absolute inset-y-1 left-0 right-0 overflow-hidden rounded-sm border border-amber-300/30 bg-amber-700/45 px-2 text-[10px] text-amber-100/80">
                    Soundtrack · {Math.round(plan.musicVolume * 100)}%
                  </div>
                ) : <span className="px-2 py-1 text-[10px] text-zinc-600">No soundtrack track</span>}
              </div>
            </div>
          </div>

          {markers.length > 0 && (
            <div aria-label="Sequence markers" className="mt-2 flex flex-wrap gap-1.5">
              {markers.map((marker, index) => (
                <div key={`${marker.timeSeconds}-${index}`} className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/5 px-1.5 py-1">
                  {editable ? (
                    <input
                      aria-label={`Marker ${index + 1} label`}
                      value={marker.label}
                      maxLength={80}
                      onChange={(event) => onRenameMarker?.(index, event.target.value)}
                      className="w-24 bg-transparent text-[10px] text-amber-100 outline-none"
                    />
                  ) : (
                    <span className="max-w-24 truncate text-[10px] text-amber-100">
                      {marker.label || `Marker ${index + 1}`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPlayheadSeconds(marker.timeSeconds);
                      onSeek?.(marker.timeSeconds);
                    }}
                    className="font-mono text-[9px] text-zinc-400 hover:text-white"
                    aria-label={`Seek to marker ${index + 1}`}
                  >
                    {formatTimecode(marker.timeSeconds, plan.frameRate)}
                  </button>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => onRemoveMarker?.(index)}
                      className="px-0.5 text-[10px] text-red-300 hover:text-red-100"
                      aria-label={`Remove marker ${index + 1}`}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {editable && (
            <p className="mt-2 text-[10px] text-zinc-500">
              Drag V1 clips to reorder and trim their edges. Drag V2 B-roll to reposition it; focus a layer and use arrow keys to nudge by frames. Click the ruler to seek the program preview.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
