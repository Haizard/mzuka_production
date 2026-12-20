export type SocialPublishPlatform = "youtube" | "tiktok" | "instagram" | "vimeo" | "facebook";

export type VideoEditPublishRequest = {
  platform: SocialPublishPlatform;
  mediaUrl: string;
  title: string;
  description: string;
  tags: string[];
  scheduledAt?: string;
};

export type VideoEditJobForPublish = {
  id: string;
  title?: string;
  outputUrl?: string | null;
  summary?: string;
  tags?: string[];
};

export function buildPublishRequest(
  job: VideoEditJobForPublish,
  platform: SocialPublishPlatform,
  options: { description?: string; tags?: string[]; scheduledAt?: string } = {}
): VideoEditPublishRequest | null {
  if (!job.outputUrl) return null;
  return {
    platform,
    mediaUrl: job.outputUrl,
    title: job.title ?? `Edit ${job.id}`,
    description: options.description ?? job.summary ?? "",
    tags: options.tags ?? job.tags ?? [],
    scheduledAt: options.scheduledAt,
  };
}

export function supportedPublishPlatforms(): SocialPublishPlatform[] {
  return ["youtube", "tiktok", "instagram", "vimeo", "facebook"];
}
