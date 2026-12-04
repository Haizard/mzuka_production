import "dotenv/config";
import { runVideoEditWorker } from "@/lib/video-edit-worker";

runVideoEditWorker().catch((error: unknown) => {
  console.error("[video-edit-worker] Worker stopped:", error);
  process.exitCode = 1;
});
