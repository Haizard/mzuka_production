import { requireAdminAccess } from "@/lib/admin-permissions";
import OperationsClient from "./operations-client";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  await requireAdminAccess("/admin/operations");
  return <OperationsClient />;
}
