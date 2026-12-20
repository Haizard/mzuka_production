import Link from "next/link";
import { ArrowLeft, GalleryHorizontalEnd, User, CreditCard, MessageSquare } from "lucide-react";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import { GalleryDetailWrapper } from "./GalleryDetailWrapper";
import { updateGalleryRevisionRequestAction } from "../actions";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ galleryId: string }>;
}

export default async function AdminGalleryDetailPage({ params }: Props) {
  await requireAdminAccess("/admin/galleries");
  const { galleryId } = await params;

  const gallery = await prisma.gallery.findUnique({
    where: { id: galleryId },
    include: {
      booking: {
        include: {
          client: { select: { name: true, email: true } },
          payments: { select: { status: true, amountCents: true } },
        },
      },
      mediaAssets: {
        orderBy: { createdAt: "desc" },
        include: { aiAnalysis: true },
      },
    },
  });

  if (!gallery) notFound();

  const revisionRequests = await prisma.galleryRevisionRequest.findMany({ where: { galleryId }, orderBy: { createdAt: "desc" }, select: { id: true, message: true, status: true, staffResponse: true, createdAt: true, mediaAsset: { select: { filename: true } } } });

  const isPaid    = gallery.booking.payments.some((p) => p.status === "PAID");
  const draftCount = gallery.mediaAssets.filter((a) => a.releaseStatus === "DRAFT").length;
  const totalPaid  = gallery.booking.payments.reduce((s, p) => s + p.amountCents, 0);

  const assets = gallery.mediaAssets.map((a) => ({
    id:            a.id,
    filename:      a.filename,
    kind:          a.kind,
    releaseStatus: a.releaseStatus,
    previewKey:    a.previewKey,
    aiAnalysis:    a.aiAnalysis
      ? {
          sharpness:    a.aiAnalysis.sharpness,
          lighting:     a.aiAnalysis.lighting,
          faceQuality:  a.aiAnalysis.faceQuality,
          composition:  a.aiAnalysis.composition,
          colorGrade:   a.aiAnalysis.colorGrade,
          background:   a.aiAnalysis.background,
          emotion:      a.aiAnalysis.emotion,
          overallScore: a.aiAnalysis.overallScore,
          notes:        a.aiAnalysis.notes,
        }
      : null,
  }));

  return (
    <main className="space-y-6">
      {/* Breadcrumb */}
      <div>
        <Link
          href="/admin/galleries"
          className="inline-flex items-center gap-2 text-xs text-zinc-500 hover:text-zinc-300 transition mb-4"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Galleries
        </Link>

        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-violet-700/30 flex items-center justify-center shrink-0">
            <GalleryHorizontalEnd className="h-5 w-5 text-violet-400" />
          </div>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-widest text-[var(--gold)]">Gallery Detail</p>
            <h1 className="text-2xl font-bold text-white">{gallery.title}</h1>
            <p className="text-sm text-zinc-400 mt-0.5">{gallery.booking.title}</p>
          </div>
        </div>
      </div>

      {/* Meta cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 mb-1">
            <User className="h-4 w-4 text-zinc-500" />
            <p className="text-xs text-zinc-500 uppercase tracking-wider">Client</p>
          </div>
          <p className="text-sm font-semibold text-white truncate">{gallery.booking.client.name}</p>
          <p className="text-xs text-zinc-500 truncate">{gallery.booking.client.email}</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 mb-1">
            <CreditCard className="h-4 w-4 text-zinc-500" />
            <p className="text-xs text-zinc-500 uppercase tracking-wider">Payment</p>
          </div>
          <p className={`text-sm font-semibold ${isPaid ? "text-emerald-400" : "text-amber-400"}`}>
            {isPaid ? "Fully Paid" : "Unpaid"}
          </p>
          {totalPaid > 0 && (
            <p className="text-xs text-zinc-500">${(totalPaid / 100).toFixed(2)} received</p>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Expires</p>
          <p className="text-sm font-semibold text-white">
            {gallery.expiresAt
              ? new Date(gallery.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
              : "No expiry"}
          </p>
          <p className="text-xs text-zinc-500">
            {gallery.mediaAssets.length} asset{gallery.mediaAssets.length !== 1 ? "s" : ""}
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-amber-900/50 bg-amber-950/10 p-5">
        <div className="flex items-center justify-between gap-3"><div><div className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-amber-300" /><p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Customer feedback</p></div><h2 className="mt-1 text-lg font-bold text-white">Revision requests</h2></div><span className="text-xs text-zinc-500">{revisionRequests.filter((request) => request.status === "OPEN").length} open</span></div>
        {revisionRequests.length === 0 ? <p className="mt-3 text-sm text-zinc-500">No customer revision requests for this gallery.</p> : <div className="mt-4 space-y-2">{revisionRequests.map((request) => <div key={request.id} className="rounded-lg border border-white/10 bg-black/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[11px] uppercase tracking-wide text-amber-200">{request.status.toLowerCase().replace("_", " ")}{request.mediaAsset ? ` · ${request.mediaAsset.filename}` : " · Gallery"}</span><span className="text-[11px] text-zinc-600">{new Date(request.createdAt).toLocaleString()}</span></div><p className="mt-2 text-sm text-zinc-300">{request.message}</p><form action={updateGalleryRevisionRequestAction} className="mt-3 grid gap-2 sm:grid-cols-[150px_1fr_auto]"><input type="hidden" name="requestId" value={request.id} /><select name="status" defaultValue={request.status} className="rounded border border-white/10 bg-black/30 px-2 py-2 text-xs text-white"><option value="OPEN">Open</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option><option value="CANCELLED">Cancelled</option></select><input name="staffResponse" defaultValue={request.staffResponse ?? ""} placeholder="Reply or production note" className="rounded border border-white/10 bg-black/30 px-2 py-2 text-xs text-white placeholder:text-zinc-600" /><button type="submit" className="rounded bg-amber-400 px-3 py-2 text-xs font-semibold text-black">Update</button></form></div>)}</div>}
      </section>

      {/* AI Analysis Panel — interactive client component */}
      <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-5">
        <div className="mb-4">
          <p className="text-xs uppercase tracking-widest text-violet-400 font-semibold">AI Photo Scoring</p>
          <h2 className="text-lg font-bold text-white mt-0.5">Analyze &amp; Release</h2>
          <p className="text-xs text-zinc-500 mt-1">
            Scores: sharpness, lighting, composition, colour, background, faces, emotion (0–100).
            {" "}≥70 = recommended for release.
            {" "}Works immediately — shows placeholder scores when API key not yet configured.
          </p>
        </div>
        <GalleryDetailWrapper
          galleryId={gallery.id}
          initialAssets={assets}
          draftCount={draftCount}
        />
      </div>
    </main>
  );
}
