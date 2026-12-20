import { requireAdminAccess } from "@/lib/admin-permissions";
import AiImageStudioClient from "./studio-client";

export const dynamic = "force-dynamic";

export default async function AiImageStudioPage() {
  await requireAdminAccess("/admin/ai-image");
  return <AiImageStudioClient />;
}
