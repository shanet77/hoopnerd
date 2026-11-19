import type { Metadata } from "next";
import { HOME_TITLE, SITE_DESCRIPTION, pageMetadata } from "./lib/seo";
import LobbyClient from "./LobbyClient";

export const metadata: Metadata = {
  ...pageMetadata({
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    path: "/",
  }),
  title: { absolute: HOME_TITLE },
};

export default function HomePage() {
  return <LobbyClient />;
}
