export type ObjectRemovalMode = "remove" | "replace-background" | "blur";

export type ObjectRemovalRequest = {
  sourceImageUrl: string;
  maskImageUrl?: string;
  mode: ObjectRemovalMode;
  replacementPrompt?: string;
  outputFormat: "png" | "mp4";
};

export function buildObjectRemovalRequest(
  sourceImageUrl: string,
  options: {
    mode?: ObjectRemovalMode;
    maskImageUrl?: string;
    replacementPrompt?: string;
    outputFormat?: "png" | "mp4";
  } = {}
): ObjectRemovalRequest {
  return {
    sourceImageUrl,
    maskImageUrl: options.maskImageUrl,
    mode: options.mode ?? "remove",
    replacementPrompt: options.replacementPrompt,
    outputFormat: options.outputFormat ?? "png",
  };
}

export function objectRemovalSupportedModes(): ObjectRemovalMode[] {
  return ["remove", "replace-background", "blur"];
}
