import { getSocialPublisherDataAction } from "./actions";
import SocialPublisherStudio from "./studio";

export const dynamic = "force-dynamic";

export default async function SocialPublisherPage() {
  const data = await getSocialPublisherDataAction();
  return <SocialPublisherStudio data={JSON.parse(JSON.stringify(data))} />;
}
