import type { Metadata } from "next";
import { noindexMetadata } from "../../lib/seo";
import EmbedCpuClient from "./EmbedCpuClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = noindexMetadata("Play vs CPU");

export default function EmbedCpuPage() {
  return <EmbedCpuClient />;
}
