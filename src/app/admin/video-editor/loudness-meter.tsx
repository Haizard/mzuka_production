"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * The analyser graph can only be attached to a media element once, so the nodes
 * live in a module map keyed by the element rather than being torn down with
 * each effect run (React's strict mode mounts effects twice in development).
 */
interface MeterGraph {
  context: AudioContext;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
}

const programGraphs = new WeakMap<HTMLMediaElement, MeterGraph>();

/** ITU-R BS.1770 K-weighting stage 1 (pre-filter / high pass). */
const K_STAGE_1 = {
  b: [1.53512485958697, -2.69169618940638, 1.19839281085285],
  a: [1, -1.69065929318241, 0.73248077421585],
};

/** ITU-R BS.1770 K-weighting stage 2 (RLB high shelf). */
const K_STAGE_2 = {
  b: [1, -2, 1],
  a: [1, -1.99004745483398, 0.99007225036621],
};

function toLufs(meanSquare: number): number {
  if (meanSquare <= 1e-12) return -Infinity;
  return -0.691 + 10 * Math.log10(meanSquare);
}

function formatLufs(value: number): string {
  if (!Number.isFinite(value)) return "-\u221E";
  return value.toFixed(1);
}

function buildGraph(element: HTMLVideoElement): MeterGraph {
  const context = new AudioContext();
  const source = context.createMediaElementSource(element);
  // K-weighting is a fixed IIR pair, so the coefficients are used directly rather
  // than approximated with a type/frequency/Q biquad.
  const preFilter = context.createIIRFilter(K_STAGE_1.b, K_STAGE_1.a);
  const shelf = context.createIIRFilter(K_STAGE_2.b, K_STAGE_2.a);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;

  source.connect(preFilter);
  preFilter.connect(shelf);
  shelf.connect(analyser);
  analyser.connect(context.destination);

  return {
    context,
    analyser,
    samples: new Float32Array(new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)),
  };
}

export function LoudnessMeter({ mediaRef }: { mediaRef: RefObject<HTMLVideoElement | null> }) {
  const [momentary, setMomentary] = useState(-Infinity);
  const [shortTerm, setShortTerm] = useState(-Infinity);
  const [peak, setPeak] = useState(0);
  const [available, setAvailable] = useState(true);
  const historyRef = useRef<number[]>([]);

  useEffect(() => {
    const element = mediaRef.current;
    if (!element) return;

    let graph: MeterGraph | undefined;
    try {
      graph = programGraphs.get(element);
      if (!graph) {
        graph = buildGraph(element);
        programGraphs.set(element, graph);
      }
    } catch {
      setAvailable(false);
      return;
    }

    const active = graph;
    const resume = () => {
      if (active.context.state === "suspended") void active.context.resume();
    };
    const tick = () => {
      active.analyser.getFloatTimeDomainData(active.samples);
      let sum = 0;
      let peakSample = 0;
      for (let index = 0; index < active.samples.length; index += 1) {
        const sample = active.samples[index];
        sum += sample * sample;
        const magnitude = Math.abs(sample);
        if (magnitude > peakSample) peakSample = magnitude;
      }
      const meanSquare = sum / active.samples.length;
      // ~43 ms per analyser window at 48 kHz: 9 windows is the 400 ms momentary
      // integration, 70 windows the 3 s short-term window.
      const history = historyRef.current;
      history.push(meanSquare);
      if (history.length > 70) history.shift();
      const momentaryWindow = history.slice(-9);
      const shortTermWindow = history;
      const average = (values: number[]) =>
        values.reduce((total, value) => total + value, 0) / Math.max(1, values.length);
      setMomentary(toLufs(average(momentaryWindow)));
      setShortTerm(toLufs(average(shortTermWindow)));
      setPeak(peakSample > 0 ? 20 * Math.log10(peakSample) : -Infinity);
    };

    element.addEventListener("play", resume);
    element.addEventListener("seeked", resume);
    resume();
    const timer = window.setInterval(tick, 100);
    return () => {
      window.clearInterval(timer);
      element.removeEventListener("play", resume);
      element.removeEventListener("seeked", resume);
    };
  }, [mediaRef]);

  const meterPosition = Number.isFinite(momentary)
    ? Math.max(0, Math.min(1, (momentary + 60) / 60))
    : 0;
  const overTarget = Number.isFinite(shortTerm) && shortTerm > -14;
  const quiet = Number.isFinite(shortTerm) && shortTerm < -24;

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-zinc-500">
        <span>LOUDNESS · ITU-R BS.1770-4</span>
        <span className={overTarget ? "text-amber-400" : quiet ? "text-sky-400" : "text-emerald-400"}>
          {available ? "LIVE" : "UNAVAILABLE"}
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-sm bg-zinc-900">
        <div
          className={`h-full transition-[width] duration-100 ${overTarget ? "bg-amber-500" : quiet ? "bg-sky-600" : "bg-emerald-500"}`}
          style={{ width: `${(meterPosition * 100).toFixed(1)}%` }}
        />
        <div className="absolute inset-y-0" style={{ left: `${(((-23) + 60) / 60 * 100).toFixed(1)}%` }}>
          <div className="h-full w-px bg-zinc-600" />
        </div>
        <div className="absolute inset-y-0" style={{ left: `${(((-14) + 60) / 60 * 100).toFixed(1)}%` }}>
          <div className="h-full w-px bg-zinc-600" />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10px] text-zinc-500">
        <span>
          M {formatLufs(momentary)} · S {formatLufs(shortTerm)} LUFS
        </span>
        <span className={Number.isFinite(peak) && peak > -0.5 ? "text-red-400" : "text-zinc-500"}>
          PK {formatLufs(peak)} dBFS
        </span>
      </div>
    </div>
  );
}
