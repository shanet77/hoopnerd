import type { MetadataRoute } from "next";
import { SITE_URL, buildSitemap } from "./lib/seo";
import { serverApi } from "./lib/serverApi";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const players = await serverApi.listPlayers().catch((error: unknown) => {
    console.error("Sitemap player list failed:", error);
    return [];
  });
  return buildSitemap(SITE_URL, players);
}
