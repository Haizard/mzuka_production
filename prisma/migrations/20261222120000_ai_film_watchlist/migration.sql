-- AI film audience watchlist for new-episode notifications.
CREATE TABLE IF NOT EXISTS "AiFilmWatchlist" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiFilmWatchlist_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiFilmWatchlist_userId_projectId_key" ON "AiFilmWatchlist"("userId", "projectId");
CREATE INDEX IF NOT EXISTS "AiFilmWatchlist_projectId_idx" ON "AiFilmWatchlist"("projectId");

ALTER TABLE "AiFilmWatchlist" DROP CONSTRAINT IF EXISTS "AiFilmWatchlist_userId_fkey";
ALTER TABLE "AiFilmWatchlist"
  ADD CONSTRAINT "AiFilmWatchlist_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiFilmWatchlist" DROP CONSTRAINT IF EXISTS "AiFilmWatchlist_projectId_fkey";
ALTER TABLE "AiFilmWatchlist"
  ADD CONSTRAINT "AiFilmWatchlist_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
