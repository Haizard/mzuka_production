export function getUnpaidGalleryPreviewKey(asset: {
  kind: string;
  originalKey: string;
  previewKey: string | null;
  trailerKey: string | null;
}) {
  if (asset.kind === "VIDEO") return asset.trailerKey;
  return asset.previewKey ?? asset.originalKey;
}
