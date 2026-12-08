import type { Metadata, MetadataRoute } from "next";
import type { PublicPlayer } from "@repo/types";

export interface FaqEntry {
  question: string;
  answer: string;
}

interface PageSeo {
  title: string;
  description: string;
  path: string;
}

export const SITE_NAME = "HoopNerd";

export const SITE_URL = normalizeSiteUrl(
  process.env.NEXT_PUBLIC_SITE_URL || "https://hoopnerd.xyz",
);

export const HOME_TITLE = "HoopNerd – NBA Trivia Game: Connect the Teammates";

export const SITE_DESCRIPTION =
  "Free NBA trivia game: connect players who were teammates on the same team in the same season. Play the daily NBA puzzle, chase a solo streak, battle the CPU by era, or challenge friends online.";

export const SITE_KEYWORDS = [
  "NBA trivia game",
  "basketball trivia",
  "NBA connections game",
  "NBA teammates game",
  "daily NBA puzzle",
  "NBA wordle",
  "six degrees of NBA",
  "basketball game online",
];

export function normalizeSiteUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

export function pageMetadata({ title, description, path }: PageSeo): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_US",
      url: path,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export function noindexMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false },
  };
}

const ROBOTS_DISALLOW = ["/room/", "/embed/"];

export const THROTTLED_CRAWLERS = ["Bingbot", "YandexBot"];

export const CRAWL_DELAY_SECONDS = 2;

export function buildRobots(siteUrl: string): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ROBOTS_DISALLOW,
      },
      {
        userAgent: THROTTLED_CRAWLERS,
        allow: "/",
        disallow: ROBOTS_DISALLOW,
        crawlDelay: CRAWL_DELAY_SECONDS,
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}

export function buildSitemap(
  siteUrl: string,
  players: readonly Pick<PublicPlayer, "slug">[] = [],
): MetadataRoute.Sitemap {
  return [
    { url: siteUrl, changeFrequency: "daily" },
    { url: `${siteUrl}/solo`, changeFrequency: "daily" },
    { url: `${siteUrl}/played-together`, changeFrequency: "monthly" },
    ...players.map(
      ({ slug }): MetadataRoute.Sitemap[number] => ({
        url: `${siteUrl}/players/${slug}`,
        changeFrequency: "monthly",
      }),
    ),
  ];
}

export function buildHomeJsonLd(siteUrl: string, faq: FaqEntry[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "en",
      },
      {
        "@type": "VideoGame",
        "@id": `${siteUrl}/#game`,
        url: siteUrl,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        genre: ["Trivia", "Sports", "Puzzle"],
        gamePlatform: "Web browser",
        applicationCategory: "GameApplication",
        operatingSystem: "Any",
        playMode: ["SinglePlayer", "MultiPlayer"],
        isAccessibleForFree: true,
        inLanguage: "en",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      },
      {
        "@type": "FAQPage",
        "@id": `${siteUrl}/#faq`,
        mainEntity: faq.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  };
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
