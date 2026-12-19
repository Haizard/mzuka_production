"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { unlockReviewAction } from "./actions";

export function ReviewPasscodeForm({ token }: { token: string }) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await unlockReviewAction({ token, passcode });
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="max-w-md space-y-4 rounded-2xl border border-white/10 bg-zinc-950 p-6">
      <div className="flex items-center gap-2 text-amber-300">
        <LockKeyhole className="h-4 w-4" />
        <h2 className="text-base font-medium text-white">This review is protected</h2>
      </div>
      <p className="text-sm text-zinc-400">Enter the passcode the studio sent with this link.</p>
      <label className="block space-y-1 text-sm">
        <span className="text-zinc-300">Passcode</span>
        <input
          type="password"
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
          autoComplete="off"
          maxLength={64}
          required
          className="w-full rounded-lg border border-zinc-700 bg-black px-3 py-2 text-white outline-none focus:border-amber-500"
        />
      </label>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <button
        type="submit"
        disabled={busy || passcode.trim().length === 0}
        className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
      >
        {busy ? "Checking…" : "Open review"}
      </button>
    </form>
  );
}
