import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo";
import SoloClient from "./SoloClient";

export const metadata: Metadata = pageMetadata({
  title: "Daily NBA Puzzle, Streak & Puzzle Modes",
  description:
    "Play the daily NBA puzzle, build the longest teammate chain you can in Streak mode, or link two players within a move limit in Puzzle mode.",
  path: "/solo",
});

export default function SoloPage() {
  return <SoloClient />;
}
