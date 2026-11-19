import type { MetadataRoute } from "next";
import { SITE_URL, buildRobots } from "./lib/seo";

export default function robots(): MetadataRoute.Robots {
  return buildRobots(SITE_URL);
}
