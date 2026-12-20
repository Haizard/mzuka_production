export type RenderFailureRecord = {
  jobId: string | null;
  message: string;
  context?: Record<string, unknown>;
  at: string;
};

const buffer: RenderFailureRecord[] = [];
const MAX_BUFFER = 200;

export function recordRenderFailure(
  jobId: string | null,
  error: unknown,
  context?: Record<string, unknown>
): RenderFailureRecord {
  const message = error instanceof Error ? error.message : String(error);
  const record: RenderFailureRecord = {
    jobId,
    message,
    context,
    at: new Date().toISOString(),
  };
  buffer.push(record);
  if (buffer.length > MAX_BUFFER) buffer.splice(0, buffer.length - MAX_BUFFER);
  // eslint-disable-next-line no-console
  console.warn("[video-render-failure]", record);
  return record;
}

export function getRenderFailures(): RenderFailureRecord[] {
  return [...buffer];
}

export function clearRenderFailures(): void {
  buffer.length = 0;
}

export async function reportRenderFailureRemote(
  endpoint: string,
  record: RenderFailureRecord
): Promise<boolean> {
  if (!endpoint) return false;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
    });
    return response.ok;
  } catch {
    return false;
  }
}
