import { requireAdminAccess } from "@/lib/admin-permissions";
import AiFilmStudioClient from "./studio-client";

export const dynamic = "force-dynamic";

export default async function AiFilmStudioPage() {
  await requireAdminAccess("/admin/ai-film");
  return <AiFilmStudioClient />;
}
