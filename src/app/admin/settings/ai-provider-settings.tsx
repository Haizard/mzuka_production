"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, Sparkles, Trash2 } from "lucide-react";
import { getAiProviderSettingsAction, removeGeminiApiKeyAction, saveGeminiApiKeyAction, removeMinimaxApiKeyAction, saveMinimaxApiKeyAction } from "./actions";

type State = {
  gemini: { configured: boolean; source: "admin" | "environment" | "none"; storageReady: boolean };
  minimax: { configured: boolean; source: "admin" | "environment" | "none"; storageReady: boolean };
  encryptionReady: boolean;
};

export default function AiProviderSettings({ initial }: { initial: State }) {
  const [state, setState] = useState(initial);
  const [apiKey, setApiKey] = useState("");
  const [minimaxApiKey, setMinimaxApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () => startTransition(async () => {
    setNotice(null);
    const result = await saveGeminiApiKeyAction({ apiKey });
    if (!result.success) { setNotice({ kind: "error", text: result.error }); return; }
    setApiKey("");
    setState(await getAiProviderSettingsAction());
    setNotice({ kind: "success", text: "Gemini key validated and saved securely. The app and video worker can use it now." });
  });

  const remove = () => startTransition(async () => {
    setNotice(null);
    const result = await removeGeminiApiKeyAction();
    if (!result.success) { setNotice({ kind: "error", text: result.error }); return; }
    setState((current) => ({ ...current, gemini: result.status }));
    setNotice({ kind: "success", text: result.status.source === "environment" ? "Saved key removed. The environment key remains active as a fallback." : "Saved Gemini key removed." });
  });

  const saveMinimax = () => startTransition(async () => {
    setNotice(null);
    const result = await saveMinimaxApiKeyAction({ apiKey: minimaxApiKey });
    if (!result.success) { setNotice({ kind: "error", text: result.error }); return; }
    setMinimaxApiKey("");
    setState(await getAiProviderSettingsAction());
    setNotice({ kind: "success", text: "MiniMax M4 key validated and saved securely." });
  });

  const removeMinimax = () => startTransition(async () => {
    setNotice(null);
    const result = await removeMinimaxApiKeyAction();
    if (!result.success) { setNotice({ kind: "error", text: result.error }); return; }
    setState((current) => ({ ...current, minimax: result.status }));
    setNotice({ kind: "success", text: result.status.source === "environment" ? "Saved key removed. The environment key remains active as a fallback." : "Saved MiniMax key removed." });
  });

  const sourceLabel = state.gemini.source === "admin" ? "Saved in admin settings" : state.gemini.source === "environment" ? "Using deployment environment key" : "Not configured";

  return <main className="mx-auto max-w-5xl space-y-7 px-1 py-2 text-white">
    <header className="rounded-[28px] border border-white/[0.08] bg-[radial-gradient(ellipse_at_80%_0%,rgba(127,101,255,0.18),transparent_40%),linear-gradient(120deg,#171923,#101116)] p-7 sm:p-9">
      <div className="inline-flex items-center gap-2 rounded-full border border-violet-200/15 bg-violet-300/[0.08] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-100"><Sparkles className="h-3.5 w-3.5"/> Workspace settings</div>
      <h1 className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl">AI providers</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-white/50">Connect the Gemini key used by the AI editor, film studio, image studio, and campaign tools.</p>
    </header>

    <section className="rounded-[26px] border border-white/[0.08] bg-[#111217] p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl border border-violet-200/10 bg-violet-300/[0.08]"><KeyRound className="h-5 w-5 text-violet-100"/></span><div><h2 className="text-lg font-semibold">Google Gemini</h2><p className="mt-1 text-xs text-white/40">Text, image, and video AI features</p></div></div>
        <span className={`rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider ${state.gemini.configured ? "bg-emerald-300/10 text-emerald-200" : "bg-amber-200/10 text-amber-100"}`}>{sourceLabel}</span>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_260px]">
        <div>
          <label htmlFor="gemini-key" className="mb-2 block text-xs font-medium text-white/70">{state.gemini.source === "admin" ? "Replace API key" : "Gemini API key"}</label>
          <div className="relative"><input id="gemini-key" type={showKey ? "text" : "password"} autoComplete="new-password" spellCheck={false} value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={state.gemini.configured ? "Enter a new key to replace the current one" : "Paste your Gemini API key"} className="w-full rounded-xl border border-white/10 bg-[#17181f] px-4 py-3.5 pr-12 font-mono text-sm outline-none placeholder:font-sans placeholder:text-white/25 focus:border-violet-300/40"/><button type="button" aria-label={showKey ? "Hide API key" : "Show API key"} onClick={() => setShowKey((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-white/35 hover:text-white/75">{showKey ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}</button></div>
          <p className="mt-2 text-[11px] leading-5 text-white/40">The key is checked with Google before saving. It is encrypted in the database and never sent back to the browser.</p>
          {notice && <p role="status" className={`mt-4 flex items-start gap-2 text-xs ${notice.kind === "success" ? "text-emerald-200" : "text-rose-200"}`}>{notice.kind === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>}{notice.text}</p>}
          {!state.encryptionReady && <p className="mt-4 rounded-xl border border-amber-200/10 bg-amber-200/[0.04] p-3 text-[11px] leading-5 text-amber-100/75">Set <code>AI_SETTINGS_ENCRYPTION_KEY</code> or <code>AUTH_SECRET</code> on both the app and worker before saving a key.</p>}
          <div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={save} disabled={pending || !apiKey.trim() || !state.encryptionReady} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#17171c] hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <LockKeyhole className="h-4 w-4"/>}Validate and save key</button>{state.gemini.source === "admin" && <button type="button" onClick={remove} disabled={pending} className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-xs text-white/60 hover:border-rose-200/30 hover:text-rose-100 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Remove saved key</button>}</div>
        </div>
        <aside className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4"><h3 className="text-xs font-semibold text-white/75">Set up Gemini</h3><ol className="mt-3 space-y-2.5 text-[11px] leading-5 text-white/45"><li><span className="mr-2 text-violet-200">01</span>Create a key in Google AI Studio.</li><li><span className="mr-2 text-violet-200">02</span>Paste it here and validate access.</li><li><span className="mr-2 text-violet-200">03</span>The web app and worker read the encrypted setting from the database.</li></ol><a className="mt-4 inline-block text-xs text-violet-200 hover:text-white" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Open Google AI Studio ↗</a></aside>
      </div>
      {!state.gemini.storageReady && <div className="mt-5 rounded-xl border border-amber-200/10 bg-amber-200/[0.04] p-3 text-[11px] leading-5 text-amber-100/75">Apply the admin AI provider settings migration before saving a key. Existing environment keys continue to work while the migration is pending.</div>}
      <div className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-[10px] leading-5 text-white/35">For key encryption, set the same <code>AI_SETTINGS_ENCRYPTION_KEY</code> on both app and worker. If unset, the app uses <code>AUTH_SECRET</code>; keep that value identical across both environments.</div>
    </section>

    <section className="rounded-[26px] border border-white/[0.08] bg-[#111217] p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-violet-200/10 bg-violet-300/[0.08]"><KeyRound className="h-5 w-5 text-violet-100"/></span>
          <div><h2 className="text-lg font-semibold">MiniMax</h2><p className="mt-1 text-xs text-white/40">M4 text, H3 Image keyframes, and H3 cinematic video</p></div>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider ${state.minimax.configured ? "bg-emerald-300/10 text-emerald-200" : "bg-amber-200/10 text-amber-100"}`}>
          {state.minimax.source === "admin" ? "Saved in admin settings" : state.minimax.source === "environment" ? "Using deployment environment key" : "Not configured"}
        </span>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_260px]">
        <div>
          <label htmlFor="minimax-key" className="mb-2 block text-xs font-medium text-white/70">{state.minimax.source === "admin" ? "Replace API key" : "MiniMax API key"}</label>
          <div className="relative">
            <input id="minimax-key" type={showKey ? "text" : "password"} autoComplete="new-password" spellCheck={false} value={minimaxApiKey} onChange={(event) => setMinimaxApiKey(event.target.value)} placeholder={state.minimax.configured ? "Enter a new key to replace the current one" : "Paste your MiniMax M4 API key"} className="w-full rounded-xl border border-white/10 bg-[#17181f] px-4 py-3.5 pr-12 font-mono text-sm outline-none placeholder:font-sans placeholder:text-white/25 focus:border-violet-300/40"/>
            <button type="button" aria-label={showKey ? "Hide API key" : "Show API key"} onClick={() => setShowKey((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-white/35 hover:text-white/75">{showKey ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}</button>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-white/40">One MiniMax key powers AI Film story/scene text (M4), reference images and shot keyframes (H3 Image), and cinematic shot video (H3). Cinematic video requires a pay-as-you-go key or an M Plan tier that includes video (Explore or higher); the Go/Token Plan tier returns error 2068 for video models. The key is encrypted and never sent to the browser.</p>
          {notice && <p role="status" className={`mt-4 flex items-start gap-2 text-xs ${notice.kind === "success" ? "text-emerald-200" : "text-rose-200"}`}>{notice.kind === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>}{notice.text}</p>}
          {!state.encryptionReady && <p className="mt-4 rounded-xl border border-amber-200/10 bg-amber-200/[0.04] p-3 text-[11px] leading-5 text-amber-100/75">Set <code>AI_SETTINGS_ENCRYPTION_KEY</code> or <code>AUTH_SECRET</code> on both the app and worker before saving a key.</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={saveMinimax} disabled={pending || !minimaxApiKey.trim() || !state.encryptionReady} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#17171c] hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <LockKeyhole className="h-4 w-4"/>}Validate and save key</button>
            {state.minimax.source === "admin" && <button type="button" onClick={removeMinimax} disabled={pending} className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-xs text-white/60 hover:border-rose-200/30 hover:text-rose-100 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Remove saved key</button>}
          </div>
        </div>
        <aside className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
          <h3 className="text-xs font-semibold text-white/75">Provider scope</h3>
          <p className="mt-3 text-[11px] leading-5 text-white/45">M4 writes story bibles and shot plans (and optional procedural scene code). H3 Image renders references and keyframes. H3 video renders cinematic 768P/2K clips conditioned on the shot keyframe. Rendering and FFmpeg stay isolated on the worker.</p>
          <a className="mt-4 inline-block text-xs text-violet-200 hover:text-white" href="https://platform.minimax.io/docs/api-reference/text-anthropic-api" target="_blank" rel="noreferrer">MiniMax M4 API docs ↗</a>
        </aside>
      </div>
      {!state.minimax.storageReady && <div className="mt-5 rounded-xl border border-amber-200/10 bg-amber-200/[0.04] p-3 text-[11px] leading-5 text-amber-100/75">Apply the admin AI provider settings migration before saving a key. Existing environment keys continue to work while the migration is pending.</div>}
    </section>
  </main>;
}
