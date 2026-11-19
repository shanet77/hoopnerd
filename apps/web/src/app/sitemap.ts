import type { MetadataRoute } from "next";
import { SITE_URL, buildSitemap } from "./lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemap(SITE_URL);
}
