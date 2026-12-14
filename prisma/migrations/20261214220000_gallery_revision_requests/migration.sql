CREATE TYPE "RevisionRequestStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED');

CREATE TABLE "GalleryRevisionRequest" (
    "id" TEXT NOT NULL,
    "galleryId" TEXT NOT NULL,
    "mediaAssetId" TEXT,
    "clientId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "RevisionRequestStatus" NOT NULL DEFAULT 'OPEN',
    "staffResponse" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GalleryRevisionRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GalleryRevisionRequest_galleryId_status_createdAt_idx" ON "GalleryRevisionRequest"("galleryId", "status", "createdAt");
CREATE INDEX "GalleryRevisionRequest_clientId_createdAt_idx" ON "GalleryRevisionRequest"("clientId", "createdAt");
ALTER TABLE "GalleryRevisionRequest" ADD CONSTRAINT "GalleryRevisionRequest_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GalleryRevisionRequest" ADD CONSTRAINT "GalleryRevisionRequest_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GalleryRevisionRequest" ADD CONSTRAINT "GalleryRevisionRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
