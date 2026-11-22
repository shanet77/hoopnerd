import type { Metadata } from "next";
import { HomeAbout } from "../components/home/HomeAbout";
import { HOME_FAQ } from "./lib/homeFaq";
import {
  HOME_TITLE,
  SITE_DESCRIPTION,
  SITE_URL,
  buildHomeJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "./lib/seo";
import { loadLobbyData } from "./lib/serverApi";
import LobbyClient from "./LobbyClient";

export const metadata: Metadata = {
  ...pageMetadata({
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    path: "/",
  }),
  title: { absolute: HOME_TITLE },
};

export const revalidate = 60;

export default async function HomePage() {
  const initialData = await loadLobbyData();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildHomeJsonLd(SITE_URL, HOME_FAQ)),
        }}
      />
      <LobbyClient
        about={<HomeAbout faq={HOME_FAQ} />}
        initialData={initialData}
      />
    </>
  );
}
