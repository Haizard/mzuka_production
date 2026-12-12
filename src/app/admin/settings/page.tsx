import { getAiProviderSettingsAction } from "./actions";
import AiProviderSettings from "./ai-provider-settings";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const data = await getAiProviderSettingsAction();
  return <AiProviderSettings initial={data} />;
}
