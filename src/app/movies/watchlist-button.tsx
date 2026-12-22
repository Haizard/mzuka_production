"use client";

import { useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { toggleMovieWatchlistAction } from "./actions";

export function WatchlistButton({ slug, initialWatching, signedIn }: { slug: string; initialWatching: boolean; signedIn: boolean }) {
  const [watching, setWatching] = useState(initialWatching);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const toggle = async () => {
    if (!signedIn) {
      setMessage("Sign in to follow this movie and get new-episode alerts.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await toggleMovieWatchlistAction({ slug });
      if (!result.success) {
        setMessage(result.error ?? "Could not update your watchlist.");
        return;
      }
      setWatching(Boolean(result.watching));
      setMessage(result.watching ? "You will be notified when a new episode is released." : "Removed from your watchlist.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update your watchlist.");
    } finally {
      setBusy(false);
    }
  };

  return <div className="flex flex-col items-start gap-1">
    <button type="button" disabled={busy} onClick={() => void toggle()} className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold transition ${watching ? "border-amber-400/50 bg-amber-400/10 text-amber-200" : "border-white/15 text-zinc-200 hover:border-white/35"} disabled:opacity-50`}>
      {watching ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
      {busy ? "Saving..." : watching ? "Following — notify me" : "Notify me of new episodes"}
    </button>
    {message ? <p className="text-[11px] text-zinc-500">{message}</p> : null}
  </div>;
}
