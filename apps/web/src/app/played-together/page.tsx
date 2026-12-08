import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo";
import PlayedTogetherClient from "./PlayedTogetherClient";

export const metadata: Metadata = pageMetadata({
  title: "Did They Play Together? NBA Teammate Checker",
  description:
    "Pick any two NBA players to find out if they were ever teammates, and see every team and season they shared.",
  path: "/played-together",
});

export default function PlayedTogetherPage() {
  return <PlayedTogetherClient />;
}
