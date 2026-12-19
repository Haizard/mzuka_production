export type WatchFolderEntry = {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  mediaType: string;
};

export type WatchFolderScanResult = {
  newFiles: WatchFolderEntry[];
  skipped: string[];
};

export function isNewerThan(entry: WatchFolderEntry, since: string): boolean {
  return entry.modifiedAt > since;
}

export function isVideoFile(entry: WatchFolderEntry): boolean {
  return entry.mediaType.startsWith("video/");
}

export function scanWatchFolder(
  entries: WatchFolderEntry[],
  since: string,
  knownNames: string[] = []
): WatchFolderScanResult {
  const known = new Set(knownNames);
  const newFiles: WatchFolderEntry[] = [];
  const skipped: string[] = [];
  for (const entry of entries) {
    if (!isVideoFile(entry)) {
      skipped.push(entry.name);
      continue;
    }
    if (known.has(entry.name)) {
      skipped.push(entry.name);
      continue;
    }
    if (!isNewerThan(entry, since)) {
      skipped.push(entry.name);
      continue;
    }
    newFiles.push(entry);
  }
  return { newFiles, skipped };
}
