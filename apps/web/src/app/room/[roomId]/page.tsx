import type { Metadata } from "next";
import { noindexMetadata } from "../../lib/seo";
import RoomClient from "./RoomClient";

export const metadata: Metadata = noindexMetadata("Game Room");

export default function RoomPage() {
  return <RoomClient />;
}
