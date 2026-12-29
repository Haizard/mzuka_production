export type AiFilmImportedScene = {
  episodeNumber: number;
  sceneNumber: number;
  targetDurationSeconds: number;
  heading: string;
  summary: string;
  screenplay: string;
  scriptLineStart: number;
  scriptLineEnd: number;
  continuityIn: { time: string; wardrobe: string[]; props: string[]; location: string };
  continuityOut: { time: string; wardrobe: string[]; props: string[]; location: string };
  continuityGraph: { location: string; characters: string[]; sourceLines: number[]; importedFromSource: true };
};

type ScriptDocument = { name: string; text: string };
type RawScene = { documentName: string; heading: string; screenplay: string; start: number; end: number };

function splitSourceDocuments(source: string): ScriptDocument[] {
  const marker = /^===== SCREENPLAY DOCUMENT: (.+?) =====\r?$/gm;
  const matches = [...source.matchAll(marker)];
  if (matches.length === 0) return [{ name: "", text: source }];
  return matches.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = matches[index + 1]?.index ?? source.length;
    return { name: match[1] ?? "", text: source.slice(start, end).replace(/^\r?\n/, "") };
  });
}

function splitDocumentScenes(document: ScriptDocument): RawScene[] {
  const lines = document.text.split(/\r?\n/);
  const headingIndexes = lines
    .map((line, index) => /^(?:INT\.|EXT\.|INT\/EXT\.|SCENE\s+\d+)/i.test(line.trim()) ? index : -1)
    .filter((index) => index >= 0);
  const starts = headingIndexes.length
    ? headingIndexes
    : lines.map((line, index) => line.trim() ? index : -1).filter((index) => index >= 0).filter((_, index) => index % 12 === 0);
  return starts.map((start, index) => {
    const end = starts[index + 1] ?? lines.length;
    const screenplay = lines.slice(start, end).join("\n").replace(/^\s+|\s+$/g, "");
    return {
      documentName: document.name,
      heading: lines[start]?.trim() || `Scene ${index + 1}`,
      screenplay,
      start: start + 1,
      end,
    };
  }).filter((scene) => scene.screenplay.length > 0);
}

export function hasAiFilmScreenplaySceneHeadings(source: string) {
  return /^(?:INT\.|EXT\.|INT\/EXT\.|SCENE\s+\d+)/im.test(source);
}

function episodeFromDocumentName(name: string, episodeNumbers: number[]) {
  const match = name.match(/\b(?:episode|ep)[\s._-]*0*(\d{1,2})\b/i);
  const episodeNumber = match ? Number(match[1]) : null;
  return episodeNumber !== null && episodeNumbers.includes(episodeNumber) ? episodeNumber : null;
}

function episodeLocation(heading: string) {
  return heading.replace(/^(?:INT\.|EXT\.|INT\/EXT\.|SCENE\s+\d+)\s*/i, "").split(/\s+-\s+|\s+AT\s+/i)[0].trim();
}

export function buildAiFilmImportedScenes(sourceScript: string, episodeNumbers: number[]): AiFilmImportedScene[] {
  if (!sourceScript.trim() || episodeNumbers.length === 0) return [];
  const buckets = new Map(episodeNumbers.map((episodeNumber) => [episodeNumber, [] as RawScene[]]));
  const unassigned: RawScene[] = [];

  for (const document of splitSourceDocuments(sourceScript)) {
    const scenes = splitDocumentScenes(document);
    const targetEpisode = episodeFromDocumentName(document.name, episodeNumbers);
    const episodeScenes = targetEpisode === null ? undefined : buckets.get(targetEpisode);
    if (episodeScenes) episodeScenes.push(...scenes);
    else unassigned.push(...scenes);
  }

  unassigned.forEach((scene, index) => {
    const episodeNumber = episodeNumbers[Math.floor(index * episodeNumbers.length / unassigned.length)];
    const episodeScenes = episodeNumber === undefined ? undefined : buckets.get(episodeNumber);
    if (episodeScenes) episodeScenes.push(scene);
  });

  return episodeNumbers.flatMap((episodeNumber) => {
    const scenes = buckets.get(episodeNumber) ?? [];
    return scenes.map((scene, index) => {
      const words = scene.screenplay.split(/\s+/).filter(Boolean).length;
      const location = episodeLocation(scene.heading);
      const continuity = { time: "Source screenplay", wardrobe: [] as string[], props: [] as string[], location };
      return {
        episodeNumber,
        sceneNumber: index + 1,
        targetDurationSeconds: Math.max(20, Math.round((words / 130) * 60)),
        heading: scene.heading,
        summary: scene.screenplay.slice(0, 800),
        screenplay: scene.screenplay,
        scriptLineStart: scene.start,
        scriptLineEnd: scene.end,
        continuityIn: continuity,
        continuityOut: continuity,
        continuityGraph: { location, characters: [], sourceLines: [scene.start, scene.end], importedFromSource: true as const },
      };
    });
  });
}
