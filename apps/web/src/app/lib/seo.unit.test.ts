import { describe, expect, it } from "vitest";
import {
  buildHomeJsonLd,
  buildRobots,
  buildSitemap,
  noindexMetadata,
  normalizeSiteUrl,
  pageMetadata,
  serializeJsonLd,
} from "./seo";

describe("normalizeSiteUrl", () => {
  it("strips trailing slashes", () => {
    expect(normalizeSiteUrl("https://example.com//")).toBe("https://example.com");
  });

  it("leaves a bare origin unchanged", () => {
    expect(normalizeSiteUrl("https://example.com")).toBe("https://example.com");
  });
});

describe("pageMetadata", () => {
  it("sets canonical, open graph and twitter from one source", () => {
    const metadata = pageMetadata({
      title: "Daily NBA Puzzle",
      description: "Solve it",
      path: "/solo",
    });

    expect(metadata.alternates?.canonical).toBe("/solo");
    expect(metadata.openGraph).toMatchObject({
      url: "/solo",
      title: "Daily NBA Puzzle",
      description: "Solve it",
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Daily NBA Puzzle",
    });
  });
});

describe("noindexMetadata", () => {
  it("blocks indexing and link following", () => {
    expect(noindexMetadata("Game Room").robots).toEqual({
      index: false,
      follow: false,
    });
  });
});

describe("buildRobots", () => {
  it("keeps crawlers out of live game routes and points to the sitemap", () => {
    const robots = buildRobots("https://example.com");

    expect(robots.rules).toContainEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/room/", "/embed/"],
    });
    expect(robots.sitemap).toBe("https://example.com/sitemap.xml");
  });

  it("throttles crawlers that honor crawl-delay without loosening disallows", () => {
    const robots = buildRobots("https://example.com");

    expect(robots.rules).toContainEqual({
      userAgent: ["Bingbot", "YandexBot"],
      allow: "/",
      disallow: ["/room/", "/embed/"],
      crawlDelay: 2,
    });
  });
});

describe("buildSitemap", () => {
  it("lists only indexable pages", () => {
    const urls = buildSitemap("https://example.com").map((entry) => entry.url);

    expect(urls).toEqual([
      "https://example.com",
      "https://example.com/solo",
      "https://example.com/played-together",
    ]);
  });

  it("adds a page for every player", () => {
    const urls = buildSitemap("https://example.com", [
      { slug: "lebron-james" },
      { slug: "kobe-bryant" },
    ]).map((entry) => entry.url);

    expect(urls).toEqual([
      "https://example.com",
      "https://example.com/solo",
      "https://example.com/played-together",
      "https://example.com/players/lebron-james",
      "https://example.com/players/kobe-bryant",
    ]);
  });
});

describe("buildHomeJsonLd", () => {
  it("maps faq entries to schema.org questions", () => {
    const jsonLd = buildHomeJsonLd("https://example.com", [
      { question: "Free?", answer: "Yes." },
    ]);
    const faqPage = jsonLd["@graph"].find((node) => node["@type"] === "FAQPage");

    expect(faqPage).toMatchObject({
      mainEntity: [
        {
          "@type": "Question",
          name: "Free?",
          acceptedAnswer: { "@type": "Answer", text: "Yes." },
        },
      ],
    });
  });
});

describe("serializeJsonLd", () => {
  it("escapes angle brackets so the payload cannot close its script tag", () => {
    expect(serializeJsonLd({ text: "</script>" })).toBe(
      '{"text":"\\u003c/script>"}',
    );
  });
});
