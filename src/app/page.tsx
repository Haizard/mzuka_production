import Image from "next/image";
import Link from "next/link";
import {
  Camera, ShieldCheck, Download,
  Star, CalendarDays, CheckCircle2, ArrowRight, Play,
  Mail, Phone, MapPin, Globe, Share2, GalleryHorizontalEnd, Sparkles, Lock,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { SupportChat } from "@/components/support-chat";
import { HeroSlider } from "@/components/hero-slider";
import { CategoryGalleryPreview } from "@/components/category-gallery-preview";
import TestimonialsCarousel from "@/components/testimonials-carousel";
import PlansCarousel from "@/components/plans-carousel";
import { WeddingFilms } from "@/components/wedding-films";

export default function Home() {
  return (
    <main className="min-h-dvh bg-[var(--background)] text-[var(--content)] overflow-x-hidden pb-[72px] lg:pb-0">
      <Nav />
      <Hero />
      <TrustBar />
      <Services />
      <HowItWorks />
      <Gallery />
      <WeddingFilms />
      <GalleryCategoriesSection />
      <AISection />
      <Testimonials />
      <Pricing />
      <CTA />
      <div className="hidden lg:block"><Footer /></div>
      <MobileHomeBottomBar />
      <SupportChat />
    </main>
  );
}

// ── Navigation ────────────────────────────────────────────────────────────────

function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 h-16 border-b border-white/8 bg-black/80 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="flex h-16 shrink-0 items-center">
          <img
            src="/brand/company-logo.jpg?v=2"
            alt="Muzuka Gilbert"
            style={{ display: "block", height: 48, width: "auto", maxHeight: 48, maxWidth: 176, objectFit: "contain" }}
          />
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-8 md:flex">
          {[["Services", "#services"], ["Gallery", "#gallery"], ["Films", "#films"], ["Muzuka Movies", "/movies"], ["How It Works", "#how"], ["Pricing", "#pricing"]].map(([label, href]) => (
            <a key={label as string} href={href as string}
              className="text-sm text-zinc-400 hover:text-white transition">
              {label as string}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link href="/login" className="hidden sm:inline-flex h-10 items-center px-4 text-sm text-zinc-300 hover:text-white transition border border-white/10 rounded-lg hover:border-white/20">
            Sign In
          </Link>
          {/* Desktop only Book button — mobile uses the bottom bar */}
          <Link href="/register" className="hidden sm:inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--gold)] px-4 text-sm font-semibold text-black hover:bg-yellow-400 transition">
            Book a Session
          </Link>
          {/* Mobile: sign in link */}
          <Link href="/login" className="sm:hidden inline-flex h-9 items-center px-3 text-xs text-zinc-300 border border-white/10 rounded-xl hover:bg-white/5 transition">
            Sign In
          </Link>
        </div>
      </div>
    </header>
  );
}

// ── Mobile Home Bottom Action Bar ─────────────────────────────────────────────

function MobileHomeBottomBar() {
  return (
    <div className="lg:hidden mobile-bottom-nav">
      {/* Quick access row */}
      <div className="flex items-center px-4 pt-2 pb-1 gap-3">
        <Link
          href="/register"
          className="flex-1 flex items-center justify-center gap-2 h-12 rounded-2xl bg-[var(--gold)] text-black font-bold text-sm transition active:scale-95 active:opacity-90"
        >
          <CalendarDays className="h-4 w-4" />
          Book Appointment
        </Link>
        <Link
          href="/client"
          className="flex items-center justify-center gap-2 h-12 px-4 rounded-2xl bg-white/8 border border-white/10 text-white text-sm font-medium transition active:scale-95"
        >
          <GalleryHorizontalEnd className="h-4 w-4 text-[var(--gold)]" />
          Gallery
        </Link>
      </div>
      <div className="h-[env(safe-area-inset-bottom,4px)]" />
    </div>
  );
}

// ── Hero ──────────────────────────────────────────────────────────────────────

function Hero() {
  return (
    <section className="relative min-h-dvh flex items-end justify-center overflow-hidden pt-16">
      {/* Full-bleed background */}
      <HeroSlider />

      {/* Layered overlays — dark bottom fade for text readability */}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-black/20" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-transparent" />

      {/* Thin gold left accent line */}
      <div className="absolute left-0 top-0 h-full w-[2px] bg-gradient-to-b from-transparent via-[var(--gold)]/60 to-transparent" />

      {/* Content — pinned to bottom with generous padding */}
      <div className="relative z-10 w-full mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-14 lg:pb-20">
        <div className="max-w-2xl">

          {/* Eyebrow pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--gold)]/30 bg-black/40 px-4 py-1.5 mb-6 backdrop-blur-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--gold)] animate-pulse" />
            <span className="text-xs uppercase tracking-[0.25em] text-[var(--gold)]">Luxury Photography &amp; Videography</span>
          </div>

          <p className="text-base sm:text-lg text-zinc-300/90 max-w-lg leading-relaxed mb-8">
            Private booking. AI-scored quality. Protected gallery delivery. Only your best images make the cut.
          </p>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row gap-3">
            <Link href="/register"
              className="inline-flex h-12 items-center justify-center gap-2.5 rounded-xl bg-[var(--gold)] px-7 text-sm font-bold text-black hover:bg-yellow-400 transition-all group">
              <CalendarDays className="h-4 w-4" />
              Book a Session
              <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
            </Link>
            <a href="#gallery"
              className="inline-flex h-12 items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-7 text-sm font-medium text-white hover:bg-white/10 transition-all backdrop-blur">
              <Play className="h-4 w-4 text-[var(--gold)]" />
              View Our Work
            </a>
          </div>

          {/* Compact stats row */}
          <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3">
            {[
              ["500+", "Sessions"],
              ["98%",  "Satisfaction"],
              ["6K/8K", "Resolution"],
              ["100%",  "Private"],
            ].map(([num, label]) => (
              <div key={label as string} className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-[var(--gold)]">{num as string}</span>
                <span className="text-xs text-zinc-500 uppercase tracking-wider">{label as string}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Scroll cue */}
      <div className="absolute bottom-6 right-6 lg:bottom-10 lg:right-10 flex flex-col items-center gap-1.5 opacity-50">
        <div className="h-10 w-px bg-gradient-to-b from-[var(--gold)] to-transparent" />
        <div className="w-1 h-1 rounded-full bg-[var(--gold)]" />
      </div>
    </section>
  );
}

// ── Trust Bar ─────────────────────────────────────────────────────────────────

function TrustBar() {
  return (
    <section className="border-y border-[var(--panel-border)] bg-[var(--panel-strong)] backdrop-blur-sm py-5">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-3 text-sm text-[var(--content-muted)]">
          {[
            "Wedding Photography",
            "Corporate Events",
            "Portrait Sessions",
            "Videography & Reels",
            "AI-Scored Quality",
            "Private Gallery Delivery",
          ].map((item) => (
            <span key={item} className="flex items-center gap-2">
              <span className="w-1 h-1 rounded-full bg-[var(--gold)]" />
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Services ──────────────────────────────────────────────────────────────────

const services = [
  {
    icon: Camera,
    title: "Wedding Photography",
    desc: "Every moment captured with cinematic precision. From the first look to the final dance — nothing is missed.",
    tag: "Most Popular",
  },
  {
    icon: Play,
    title: "Videography & Reels",
    desc: "Cinematic films and social media reels that make your audience feel every emotion. 4K/6K production.",
    tag: "Trending",
  },
  {
    icon: Star,
    title: "Portrait Sessions",
    desc: "Personal and corporate portraits with luxury lighting setups, professional retouching, and private delivery.",
    tag: null,
  },
  {
    icon: CalendarDays,
    title: "Corporate Events",
    desc: "Conferences, product launches, galas. Professional coverage delivered within 48 hours.",
    tag: null,
  },
];

function Services() {
  return (
    <section id="services" className="py-24 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="text-center mb-16">
          <p className="text-xs uppercase tracking-[0.3em] text-[var(--gold)] mb-3">What We Do</p>
          <h2 className="text-4xl sm:text-5xl font-bold text-[var(--content)]">Our Services</h2>
          <p className="mt-4 text-[var(--content-muted)] text-lg max-w-2xl mx-auto">
            Every service backed by our private gallery system, AI quality gate, and secure delivery platform.
          </p>
        </div>

        <div className="grid gap-6 grid-cols-2 lg:grid-cols-4">
          {services.map((s) => (
            <div key={s.title}
              className="group relative rounded-2xl border border-[var(--panel-border)] bg-[var(--panel)] p-6 hover:border-[var(--gold)]/40 hover:bg-[var(--panel-strong)] transition-all duration-300">
              {s.tag && (
                <span className="absolute -top-3 left-5 text-xs px-3 py-1 rounded-full bg-[var(--gold)] text-black font-bold">
                  {s.tag}
                </span>
              )}
              <div className="h-12 w-12 rounded-xl bg-[var(--gold)]/10 border border-[var(--gold)]/20 flex items-center justify-center mb-5 group-hover:bg-[var(--gold)]/20 transition">
                <s.icon className="h-6 w-6 text-[var(--gold)]" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-[var(--content)] mb-3 break-words">{s.title}</h3>
              <p className="text-sm text-[var(--content-muted)] leading-relaxed">{s.desc}</p>
              <Link href="/register"
                className="inline-flex items-center gap-1.5 mt-5 text-sm text-[var(--gold)] hover:gap-2.5 transition-all">
                Book Now <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── How It Works ──────────────────────────────────────────────────────────────

const steps = [
  { num: "01", title: "Create Account", desc: "Sign up in a few moments and start managing your bookings and private media.", icon: ShieldCheck },
  { num: "02", title: "Book Your Session", desc: "Choose your service, pick a date, and select your package. Reminders sent automatically.", icon: CalendarDays },
  { num: "03", title: "AI Quality Gate", desc: "Every photo is scored by our AI across 7 dimensions. Only top-tier images pass to your gallery.", icon: Sparkles },
  { num: "04", title: "Protected Delivery", desc: "Watermarked previews first. Complete payment to unlock full 6K/8K quality downloads.", icon: Lock },
];

function HowItWorks() {
  return (
    <section id="how" className="relative overflow-hidden py-28 px-4 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(212,175,55,0.10),transparent_55%)]" />
      <div className="pointer-events-none absolute -left-32 top-1/3 h-72 w-72 rounded-full bg-[var(--deep-red)]/20 blur-3xl" />

      <div className="relative mx-auto max-w-7xl">
        <div className="mb-20 text-center">
          <div className="mb-5 flex items-center justify-center gap-3">
            <span className="h-px w-10 bg-gradient-to-r from-transparent to-[var(--gold)]" />
            <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gold)]">The Process</p>
            <span className="h-px w-10 bg-gradient-to-l from-transparent to-[var(--gold)]" />
          </div>
          <h2 className="font-serif text-4xl italic text-[var(--content)] sm:text-6xl">How It Works</h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[var(--content-muted)] sm:text-lg">
            From the first request to the final protected download — every step is designed to keep your story private, flawless, and entirely yours.
          </p>
        </div>

        <div className="relative">
          <div className="pointer-events-none absolute left-0 right-0 top-9 hidden h-px bg-gradient-to-r from-transparent via-[var(--gold)]/45 to-transparent lg:block" />

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <article
                  key={step.num}
                  className="group relative overflow-hidden rounded-3xl border border-[var(--panel-border)] bg-[var(--panel)] p-6 backdrop-blur-sm transition-all duration-500 hover:-translate-y-1 hover:border-[var(--gold)]/40 hover:shadow-[0_20px_60px_-30px_rgba(212,175,55,0.45)] sm:p-7"
                >
                  <div className="pointer-events-none absolute inset-0 rounded-3xl bg-[radial-gradient(circle_at_top_left,rgba(212,175,55,0.10),transparent_55%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />

                  <div className="relative flex items-center justify-between">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--gold)]/40 bg-[var(--panel-strong)] text-[var(--gold)] shadow-[0_0_30px_-10px_rgba(212,175,55,0.6)] transition-transform duration-500 group-hover:scale-110">
                      <Icon className="h-7 w-7" strokeWidth={1.5} />
                    </div>
                    <span className="font-serif text-4xl italic text-[var(--gold)]/40">{step.num}</span>
                  </div>

                  <div className="relative mt-8">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--gold)]/70">Step {step.num}</p>
                    <h3 className="font-serif text-2xl text-[var(--content)]">{step.title}</h3>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--content-muted)]">{step.desc}</p>
                  </div>

                  <div className="relative mt-6 flex items-center gap-2 text-xs font-medium text-[var(--content-muted)] transition-colors group-hover:text-[var(--gold)]">
                    <span className="h-px w-6 bg-current" />
                    {step.num === "04" ? "Your gallery awaits" : "Next step"}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </article>
              );
            })}
          </div>

          <p className="mt-10 text-center text-xs uppercase tracking-[0.3em] text-[var(--content-muted)]">Private · Seamless · Fully controlled</p>
        </div>
      </div>
    </section>
  );
}

// ── Gallery Showcase ──────────────────────────────────────────────────────────

function Gallery() {
  return (
    <section id="gallery" className="py-24 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-12">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[var(--gold)] mb-3">Our Work</p>
            <h2 className="text-4xl sm:text-5xl font-bold text-[var(--content)]">Masterpieces</h2>
          </div>
          <Link href="/register"
            className="inline-flex items-center gap-2 text-sm text-[var(--gold)] hover:text-yellow-400 transition">
            Access Full Gallery <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Asymmetric gallery grid */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4">
          {/* Large featured image */}
          <div className="col-span-2 lg:col-span-2 row-span-2 relative rounded-2xl overflow-hidden aspect-square lg:aspect-auto lg:h-[500px] group">
            <Image src="/brand/masterpieces/wedding.jpg" alt="Wedding coverage" fill className="object-cover object-center group-hover:scale-105 transition-transform duration-700" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-5">
              <span className="text-xs uppercase tracking-widest text-[var(--gold)] bg-black/60 px-3 py-1.5 rounded-full backdrop-blur">Wedding Coverage</span>
            </div>
          </div>

          {/* Top right */}
          <div className="relative rounded-2xl overflow-hidden aspect-square group">
            <Image src="/brand/masterpieces/portrait.jpg" alt="Luxury portrait session" fill className="object-cover object-right group-hover:scale-105 transition-transform duration-700" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
            <div className="absolute bottom-3 left-3">
              <span className="text-xs uppercase tracking-widest text-[var(--gold)] bg-black/60 px-2 py-1 rounded-full backdrop-blur">Portrait</span>
            </div>
          </div>

          {/* Bottom right */}
          <div className="relative rounded-2xl overflow-hidden aspect-square group">
            <Image src="/brand/masterpieces/cinematic.jpg" alt="Cinematic event film" fill className="object-cover object-right group-hover:scale-105 transition-transform duration-700" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
              <div className="w-16 h-16 rounded-full bg-[var(--gold)] flex items-center justify-center">
                <Play className="h-7 w-7 text-black ml-1" />
              </div>
            </div>
            <div className="absolute bottom-3 left-3">
              <span className="text-xs uppercase tracking-widest text-[var(--gold)] bg-black/60 px-2 py-1 rounded-full backdrop-blur">Cinematic</span>
            </div>
          </div>
        </div>

        {/* Gallery access CTA */}
        <div className="mt-8 rounded-2xl border border-[var(--panel-border)] bg-[var(--panel)] p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <ShieldCheck className="h-8 w-8 text-[var(--gold)] shrink-0" />
            <div>
              <p className="font-semibold text-[var(--content)]">Private Gallery Access</p>
              <p className="text-sm text-[var(--content-muted)]">Your full gallery is protected and only accessible to you.</p>
            </div>
          </div>
          <Link href="/register"
            className="shrink-0 inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--gold)] px-6 text-sm font-bold text-black hover:bg-yellow-400 transition">
            Request Your Gallery <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

// ── Client Gallery Section ─────────────────────────────────────────────────

function getGalleryCategoryData() {
  return [
    { name: "Wedding", images: [
      { src: "/images/categories/wedding/wedding-01.jpg", alt: "Newlyweds celebrating together outdoors" },
      { src: "/images/categories/wedding/wedding-02.jpg", alt: "Bride and groom sharing a wedding-day moment" },
    ] },
    { name: "Portrait", images: [
      { src: "/images/categories/portrait/portrait-01.jpg", alt: "Studio-style individual portrait" },
      { src: "/images/categories/portrait/portrait-02.jpg", alt: "Natural-light portrait session" },
    ] },
    { name: "Family", images: [
      { src: "/images/categories/family/family-01.jpg", alt: "Family portrait celebrating togetherness" },
      { src: "/images/categories/family/family-02.jpg", alt: "Multigenerational family gathered together" },
    ] },
    { name: "Seniors", images: [
      { src: "/images/categories/seniors/seniors-01.jpg", alt: "Senior portrait in soft natural light" },
      { src: "/images/categories/seniors/seniors-02.jpg", alt: "Classic portrait of an older adult" },
    ] },
    { name: "Events", images: [
      { src: "/images/categories/events/events-01.jpg", alt: "Live event with a crowd enjoying the show" },
      { src: "/images/categories/events/events-02.jpg", alt: "Performers on stage at a live event" },
    ] },
    { name: "Adventure", images: [
      { src: "/images/categories/adventure/adventure-01.jpg", alt: "Hiker exploring a mountain trail" },
      { src: "/images/categories/adventure/adventure-02.jpg", alt: "Hikers crossing a dramatic mountain landscape" },
    ] },
    { name: "Commercial", images: [
      { src: "/images/categories/commercial/commercial-01.jpg", alt: "Creative team setting up a product shoot" },
      { src: "/images/categories/commercial/commercial-02.jpg", alt: "Commercial photography production in progress" },
    ] },
    { name: "Sports", images: [
      { src: "/images/categories/sports/sports-01.jpg", alt: "Football players competing on the pitch" },
      { src: "/images/categories/sports/sports-02.jpg", alt: "Athlete in action during a football match" },
    ] },
  ];
}

function GalleryCategoriesSection() {
  const categories = getGalleryCategoryData();
  return <CategoryGalleryPreview categories={categories} />;
}

// ── AI Section ────────────────────────────────────────────────────────────────

const aiScores = [
  { label: "Sharpness",   value: 96 },
  { label: "Lighting",    value: 94 },
  { label: "Face Quality",value: 98 },
  { label: "Composition", value: 93 },
  { label: "Emotion",     value: 97 },
  { label: "Color Grade", value: 95 },
];

function AISection() {
  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 bg-[var(--surface)] relative overflow-hidden">
      {/* Decorative glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full bg-[var(--gold)]/3 blur-3xl pointer-events-none" />

      <div className="relative mx-auto max-w-7xl">
        <div className="grid gap-12 lg:grid-cols-2 items-center">
          {/* Left: text */}
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[var(--gold)] mb-3">AI-Powered Quality</p>
            <h2 className="text-4xl sm:text-5xl font-bold text-[var(--content)] leading-tight mb-6">
              Only your best photos reach your gallery.
            </h2>
            <p className="text-[var(--content-muted)] text-lg leading-relaxed mb-8">
              Every image is automatically analyzed across 7 quality dimensions by our AI engine. Photos scoring below 70 are filtered out — so you only receive masterpieces.
            </p>
            <div className="space-y-2">
              {["Sharpness & focus detection", "Professional lighting analysis", "Facial expression & emotion scoring", "Composition & framing evaluation", "Color grading assessment"].map((item) => (
                <div key={item} className="flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-[var(--gold)] shrink-0" />
                  <span className="text-[var(--content-soft)] text-sm">{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right: AI score card */}
          <div className="rounded-2xl border border-[var(--gold)]/20 bg-black p-8">
            <div className="flex items-center justify-between mb-8">
              <div>
                <p className="text-xs uppercase tracking-widest text-[var(--gold)] mb-1">AI Analysis Report</p>
                <p className="text-white font-semibold">Wedding Session — June 2026</p>
              </div>
              <div className="text-center">
                <div className="w-20 h-20 rounded-full border-4 border-[var(--gold)] flex items-center justify-center">
                  <div>
                    <p className="text-2xl font-black text-white">95</p>
                    <p className="text-[9px] uppercase text-[var(--gold)] tracking-widest">score</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {aiScores.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-zinc-400">{s.label}</span>
                    <span className="text-white font-semibold">{s.value}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--gold)] to-yellow-400"
                      style={{ width: `${s.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-xl bg-[var(--gold)]/10 border border-[var(--gold)]/20 p-4 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              <p className="text-sm text-zinc-300">
                <span className="text-white font-semibold">147 of 183 photos</span> passed the quality gate
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Testimonials ──────────────────────────────────────────────────────────────

const testimonials = [
  {
    name: "Amina & David",
    role: "Wedding — Nairobi, Kenya",
    text: "Muzuka Gilbert captured every single emotion from our wedding day. The private gallery delivery was seamless — we felt our memories were truly protected.",
    rating: 5,
  },
  {
    name: "Sarah Kimani",
    role: "Corporate Portrait Session",
    text: "Professional, cinematic, and delivered within 24 hours. The AI quality gate meant every photo in my gallery was magazine-ready. Absolutely worth it.",
    rating: 5,
  },
  {
    name: "The Odhiambo Family",
    role: "Family Portrait Session",
    text: "We had tried other photographers before but nothing compared to this. The watermarked preview system was brilliant — we knew our photos were safe.",
    rating: 5,
  },
];

function Testimonials() {
  return (
    <section id="testimonials" className="relative overflow-hidden py-28 px-4 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent,rgba(74,15,24,0.16),transparent)]" />

      <div className="relative mx-auto max-w-7xl">
        <div className="mb-16 text-center">
          <div className="mb-5 flex items-center justify-center gap-3">
            <span className="h-px w-10 bg-gradient-to-r from-transparent to-[var(--gold)]" />
            <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gold)]">Client Stories</p>
            <span className="h-px w-10 bg-gradient-to-l from-transparent to-[var(--gold)]" />
          </div>
          <h2 className="font-serif text-4xl italic text-[var(--content)] sm:text-6xl">What Our Clients Say</h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[var(--content-muted)]">
            Every story is private. Every memory is protected. Here is what that feels like.
          </p>
        </div>

        <TestimonialsCarousel testimonials={testimonials} />
      </div>
    </section>
  );
}

// ── Pricing ───────────────────────────────────────────────────────────────────

const plans = [
  {
    name: "Essential",
    price: "From $299",
    desc: "Perfect for portrait sessions and small events.",
    features: ["Up to 3 hours coverage", "50+ edited photos", "Private gallery (30 days)", "Watermarked previews", "Full-res download after payment"],
    cta: "Book Essential",
    highlight: false,
  },
  {
    name: "Signature",
    price: "From $799",
    desc: "Our most popular package for weddings and corporate events.",
    features: ["Full day coverage (8 hrs)", "300+ edited photos", "Cinematic highlight reel", "Private gallery (90 days)", "AI quality scoring", "6K/8K delivery", "SMS & email reminders"],
    cta: "Book Signature",
    highlight: true,
  },
  {
    name: "Legacy",
    price: "From $1,499",
    desc: "The complete luxury experience — no limits.",
    features: ["Multi-day coverage", "Unlimited edited photos", "Full cinematic film", "Private gallery (1 year)", "AI quality gate", "8K delivery + RAW files", "Dedicated account manager", "Priority support"],
    cta: "Book Legacy",
    highlight: false,
  },
];

function Pricing() {
  return (
    <section id="pricing" className="relative overflow-hidden py-28 px-4 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_10%,rgba(212,175,55,0.10),transparent_55%)]" />
      <div className="pointer-events-none absolute -right-40 bottom-0 h-96 w-96 rounded-full bg-[var(--deep-red)]/15 blur-3xl" />

      <div className="relative mx-auto max-w-7xl">
        <div className="mb-16 text-center">
          <div className="mb-5 flex items-center justify-center gap-3">
            <span className="h-px w-10 bg-gradient-to-r from-transparent to-[var(--gold)]" />
            <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gold)]">Investment</p>
            <span className="h-px w-10 bg-gradient-to-l from-transparent to-[var(--gold)]" />
          </div>
          <h2 className="font-serif text-4xl italic text-[var(--content)] sm:text-6xl">Choose Your Package</h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[var(--content-muted)] sm:text-lg">
            Every package includes private gallery access and AI quality scoring.
          </p>
        </div>

        <PlansCarousel plans={plans} />
      </div>
    </section>
  );
}

// ── CTA Banner ────────────────────────────────────────────────────────────────

function CTA() {
  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute inset-0">
        <Image src="/brand/mg-ai-command-center.jpeg" alt="" fill className="object-cover opacity-20" />
        <div className="absolute inset-0 bg-gradient-to-r from-black via-black/90 to-black/70" />
      </div>

      <div className="relative mx-auto max-w-4xl text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-[var(--gold)] mb-4">Ready to Begin?</p>
        <h2 className="text-4xl sm:text-6xl font-black text-white leading-tight mb-6">
          Your story deserves to be told beautifully.
        </h2>
        <p className="text-zinc-400 text-lg mb-10 max-w-2xl mx-auto">
          Join hundreds of clients who trust Muzuka Gilbert to capture their most important moments — and protect them.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link href="/register"
            className="inline-flex h-14 items-center justify-center gap-3 rounded-xl bg-[var(--gold)] px-10 text-base font-black text-black hover:bg-yellow-400 transition group">
            <CalendarDays className="h-5 w-5" />
            Book Your Session
            <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
          </Link>
          <Link href="/login"
            className="inline-flex h-14 items-center justify-center gap-3 rounded-xl border border-white/20 px-10 text-base font-medium text-white hover:bg-white/5 transition">
            <Download className="h-5 w-5 text-[var(--gold)]" />
            Access My Gallery
          </Link>
        </div>
      </div>
    </section>
  );
}

// ── Footer ────────────────────────────────────────────────────────────────────

function Footer() {
  return (
    <footer className="border-t border-white/10 bg-black py-16 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-12 grid-cols-2 md:grid-cols-4 mb-12">
          {/* Brand */}
          <div className="md:col-span-1">
            <div className="flex items-center mb-5">
              <img
                src="/brand/company-logo.jpg?v=2"
                alt="Muzuka Gilbert"
                style={{ display: "block", height: 56, width: "auto", maxHeight: 56, maxWidth: 220, objectFit: "contain" }}
              />
            </div>
            <p className="text-sm text-zinc-500 leading-relaxed mb-5">
              Luxury photography & videography. We don&apos;t just take pictures — we create masterpieces.
            </p>
            {/* Social */}
            <div className="flex gap-3">
              {[Globe, Share2, Mail].map((Icon, i) => (
                <a key={i} href="#" className="w-9 h-9 rounded-lg border border-white/10 flex items-center justify-center text-zinc-500 hover:text-[var(--gold)] hover:border-[var(--gold)]/30 transition">
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>

          {/* Services */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-5">Services</p>
            <ul className="space-y-3">
              {["Wedding Photography","Videography & Reels","Portrait Sessions","Corporate Events","AI Quality Gallery"].map((item) => (
                <li key={item}>
                  <a href="#services" className="text-sm text-zinc-500 hover:text-white transition">{item}</a>
                </li>
              ))}
            </ul>
          </div>

          {/* Account */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-5">Account</p>
            <ul className="space-y-3">
              {[["Book a Session", "/register"],["Sign In", "/login"],["My Gallery", "/client"],["My Bookings", "/client/bookings"]].map(([label, href]) => (
                <li key={label as string}>
                  <Link href={href as string} className="text-sm text-zinc-500 hover:text-white transition">{label as string}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-5">Contact</p>
            <ul className="space-y-4">
              <li className="flex items-center gap-3 text-sm text-zinc-500">
                <Mail className="h-4 w-4 text-[var(--gold)] shrink-0" />
                info@muzukagilbert.com
              </li>
              <li className="flex items-center gap-3 text-sm text-zinc-500">
                <Phone className="h-4 w-4 text-[var(--gold)] shrink-0" />
                +254 700 000 000
              </li>
              <li className="flex items-center gap-3 text-sm text-zinc-500">
                <MapPin className="h-4 w-4 text-[var(--gold)] shrink-0" />
                Nairobi, Kenya
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/10 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-zinc-600">
            © {new Date().getFullYear()} Muzuka Gilbert. All rights reserved. All images are protected intellectual property.
          </p>
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <ShieldCheck className="h-4 w-4 text-[var(--gold)]" />
            Private &amp; Secure Gallery System
          </div>
        </div>
      </div>
    </footer>
  );
}
