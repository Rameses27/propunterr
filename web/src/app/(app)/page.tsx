import { getSiteData } from "@/lib/data";
import { App } from "@/components/app";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await getSiteData();
  return <App data={data} />;
}
