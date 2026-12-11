import { getCreativeStudioDataAction } from "./actions";
import CreativeStudio from "./studio";

export const dynamic = "force-dynamic";

export default async function CreativeStudioPage() {
  const data = await getCreativeStudioDataAction();
  return <CreativeStudio data={JSON.parse(JSON.stringify(data))} />;
}
