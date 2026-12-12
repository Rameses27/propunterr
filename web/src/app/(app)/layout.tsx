import { redirect } from "next/navigation";
import { isAuthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAuthorized())) redirect("/login");
  return <>{children}</>;
}
