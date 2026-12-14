import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-white/10 bg-black/85 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex h-16 shrink-0 items-center">
          <img src="/brand/company-logo.jpg?v=2" alt="Muzuka Gilbert" className="block h-12 w-auto max-w-[176px] object-contain" />
        </Link>
        <nav className="hidden items-center gap-5 md:flex lg:gap-8">
          {[["Services", "/#services"], ["Gallery", "/#gallery"], ["Muzuka Movies", "/movies"], ["How It Works", "/#how"], ["Pricing", "/#pricing"]].map(([label, href]) => (
            <Link key={label} href={href} className={label === "Muzuka Movies" ? "text-sm text-[var(--gold)] transition" : "text-sm text-zinc-400 transition hover:text-white"}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link href="/login" className="hidden h-10 items-center rounded-lg border border-white/10 px-4 text-sm text-zinc-300 transition hover:border-white/20 hover:text-white sm:inline-flex">Sign In</Link>
          <Link href="/register" className="hidden h-10 items-center rounded-lg bg-[var(--gold)] px-4 text-sm font-semibold text-black transition hover:bg-yellow-400 sm:inline-flex">Book a Session</Link>
          <Link href="/login" className="inline-flex h-9 items-center rounded-xl border border-white/10 px-3 text-xs text-zinc-300 transition hover:bg-white/5 sm:hidden">Sign In</Link>
        </div>
      </div>
    </header>
  );
}
