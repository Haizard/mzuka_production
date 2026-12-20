export type SpeakerPosition = {
  id: string;
  x: number; // -1 (left) .. 1 (right)
  y: number; // -1 (back) .. 1 (front)
  gainDb?: number;
};

export type SpatialLayout = "stereo" | "5.1" | "7.1";

export function clampPan(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export function positionToStereoPan(pos: SpeakerPosition): number {
  return clampPan(pos.x);
}

export function positionToVolume(pos: SpeakerPosition): number {
  const distance = Math.sqrt(pos.x * pos.x + pos.y * pos.y);
  const attenuation = 1 / (1 + 0.5 * distance);
  const gain = pos.gainDb !== undefined ? Math.pow(10, pos.gainDb / 20) : 1;
  return Math.max(0, Math.min(2, attenuation * gain));
}

export function buildStereoPanFilter(speakers: SpeakerPosition[]): string {
  if (speakers.length === 0) return "pan=stereo|c0=c0|c1=c1";
  // Mix all speakers into stereo with per-speaker pan/volume.
  const left = speakers
    .map((s) => {
      const pan = positionToStereoPan(s);
      const vol = positionToVolume(s);
      const leftGain = vol * (1 - (pan + 1) / 2);
      return `${leftGain.toFixed(3)}*a${s.id}`;
    })
    .join("+");
  const right = speakers
    .map((s) => {
      const pan = positionToStereoPan(s);
      const vol = positionToVolume(s);
      const rightGain = vol * ((pan + 1) / 2);
      return `${rightGain.toFixed(3)}*a${s.id}`;
    })
    .join("+");
  return `pan=stereo|c0=${left}|c1=${right}`;
}

export function layoutChannelCount(layout: SpatialLayout): number {
  switch (layout) {
    case "5.1":
      return 6;
    case "7.1":
      return 8;
    default:
      return 2;
  }
}
