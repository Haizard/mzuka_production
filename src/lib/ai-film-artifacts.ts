import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export type AiFilmArtifactInput = {
  projectId: string;
  episodeId?: string | null;
  sceneId?: string | null;
  shotId?: string | null;
  createdById?: string | null;
  kind: string;
  label: string;
  storageKey?: string | null;
  storageProvider?: "LOCAL" | "R2" | "S3" | null;
  contentType?: string | null;
  metadata?: Record<string, unknown>;
};

export async function recordAiFilmArtifact(input: AiFilmArtifactInput) {
  try {
    await prisma.aiFilmArtifact.create({
      data: {
        projectId: input.projectId,
        episodeId: input.episodeId ?? null,
        sceneId: input.sceneId ?? null,
        shotId: input.shotId ?? null,
        createdById: input.createdById ?? null,
        kind: input.kind,
        label: input.label,
        storageKey: input.storageKey ?? null,
        storageProvider: input.storageProvider ?? null,
        contentType: input.contentType ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    console.warn(`[ai-film] Could not record ${input.kind} artifact for project ${input.projectId}:`, error);
  }
}

export async function recordAiFilmEpisodeVersion(input: {
  episodeId: string;
  source: "AI_ASSEMBLY" | "VIDEO_EDITOR" | "MANUAL";
  outputKey: string;
  outputStorageProvider: "LOCAL" | "R2" | "S3";
  createdById?: string | null;
  note?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const latest = await prisma.aiFilmEpisodeVersion.findFirst({
        where: { episodeId: input.episodeId },
        orderBy: { versionNumber: "desc" },
        select: { versionNumber: true },
      });
      const versionNumber = (latest?.versionNumber ?? 0) + 1;
      try {
        const version = await prisma.aiFilmEpisodeVersion.create({
          data: {
            episodeId: input.episodeId,
            versionNumber,
            source: input.source,
            outputKey: input.outputKey,
            outputStorageProvider: input.outputStorageProvider,
            createdById: input.createdById ?? null,
            note: input.note ?? null,
            metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
          },
          select: { id: true, versionNumber: true },
        });
        return version;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
        throw error;
      }
    }
  } catch (error) {
    console.warn(`[ai-film] Could not record episode version for ${input.episodeId}:`, error);
  }
  return null;
}

export async function recordAiFilmQaReport(input: {
  projectId: string;
  episodeId?: string | null;
  sceneId?: string | null;
  shotId?: string | null;
  createdById?: string | null;
  gate: "STORY_BIBLE" | "EPISODE_BREAKDOWN" | "SHOT_APPROVAL" | "FINAL_QC" | "DELIVERY";
  pass: boolean;
  issues?: Array<{ severity?: string; category?: string; message: string }>;
  metadata?: Record<string, unknown>;
}) {
  const issues = input.issues ?? [];
  const categories: Record<string, number> = {};
  for (const issue of issues) {
    const category = issue.category ?? "CONTINUITY";
    categories[category] = (categories[category] ?? 0) + 1;
  }
  const payload = {
    gate: input.gate,
    pass: input.pass,
    issueCount: issues.length,
    highIssueCount: issues.filter((issue) => issue.severity === "HIGH").length,
    categories,
    issues: issues.slice(0, 40),
    ...(input.metadata ?? {}),
    recordedAt: new Date().toISOString(),
  };
  await recordAiFilmArtifact({
    projectId: input.projectId,
    episodeId: input.episodeId ?? null,
    sceneId: input.sceneId ?? null,
    shotId: input.shotId ?? null,
    createdById: input.createdById ?? null,
    kind: "QA_REPORT",
    label: `${input.gate.replaceAll("_", " ").toLowerCase()} QA ${input.pass ? "passed" : "failed"}${issues.length ? ` (${issues.length} issue${issues.length === 1 ? "" : "s"})` : ""}`,
    contentType: "application/json",
    metadata: payload,
  });
  return payload;
}
