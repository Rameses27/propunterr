import { cookies } from "next/headers";
import { hasDatabase, loadFromDb } from "./db";
import { demoData } from "./demo";
import type { SiteData } from "./types";

export async function getSiteData(): Promise<SiteData> {
  const jar = await cookies();
  const wantsDemo = jar.get("fp_demo")?.value === "1";

  if (!wantsDemo && hasDatabase()) {
    try {
      return await loadFromDb();
    } catch (error) {
      const fallback = demoData("Demo dataset — database unreachable");
      return {
        ...fallback,
        demo: true,
        dbLabel: "Database unreachable — demo data",
        error: error instanceof Error ? error.message : String(error),
        warnings: [`Could not read the database: ${String(error).slice(0, 220)}`],
      };
    }
  }
  return demoData(
    wantsDemo ? undefined : "Demo dataset — set DATABASE_URL for live rows",
  );
}
