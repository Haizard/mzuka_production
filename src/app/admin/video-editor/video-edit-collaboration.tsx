"use client";

import { useEffect, useState } from "react";
import Pusher from "pusher-js";

type Props = { jobId: string | null; onRemoteChange?: () => void };

export function VideoEditCollaboration({ jobId, onRemoteChange }: Props) {
  const [state, setState] = useState<"disabled" | "connecting" | "live">("disabled");
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
    if (!jobId || !key || !cluster) {
      setState("disabled");
      return;
    }
    setState("connecting");
    const pusher = new Pusher(key, { cluster, authEndpoint: "/api/realtime/auth" });
    const channel = pusher.subscribe(`private-video-edit-${jobId}`);
    const handleChange = (payload: { savedAt?: string }) => {
      setLastUpdate(payload.savedAt ?? new Date().toISOString());
      onRemoteChange?.();
    };
    channel.bind("pusher:subscription_succeeded", () => setState("live"));
    channel.bind("timeline:saved", handleChange);
    channel.bind("timeline:changed", handleChange);
    return () => {
      channel.unbind("pusher:subscription_succeeded");
      channel.unbind("timeline:saved", handleChange);
      channel.unbind("timeline:changed", handleChange);
      pusher.unsubscribe(`private-video-edit-${jobId}`);
      pusher.disconnect();
    };
  }, [jobId, onRemoteChange]);

  if (state === "disabled") return null;
  return <div className="rounded border border-sky-900/50 bg-sky-950/20 px-3 py-2 text-[10px] text-sky-200" role="status">
    <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-sky-400" />
    {state === "live" ? "Live collaboration enabled" : "Connecting to live collaboration…"}
    {lastUpdate && <span className="ml-2 text-sky-300/60">Timeline updated by another editor</span>}
  </div>;
}
