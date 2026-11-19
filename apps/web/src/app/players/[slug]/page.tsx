import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { PublicPlayer } from "@repo/types";
import {
  buildPlayerJsonLd,
  frequentTeammates,
  groupTeammatesBySeason,
  isPlausiblePlayerSlug,
  playerPageDescription,
  playerPageTitle,
  playerPath,
  possessive,
  summarizeCareer,
  teamDisplayName,
} from "../../lib/playerPage";
import { SITE_URL, pageMetadata, serializeJsonLd } from "../../lib/seo";
import { serverApi } from "../../lib/serverApi";
import { soloHref } from "../../lib/soloRoute";

export const revalidate = 86400;
export const dynamicParams = true;

export function generateStaticParams(): { slug: string }[] {
  return [];
}

type PlayerPageProps = { params: Promise<{ slug: string }> };

const FREQUENT_TEAMMATE_LIMIT = 10;

const headingClass =
  "text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400";
const bodyClass = "text-sm text-gray-700 dark:text-gray-300";
const linkClass =
  "text-basketball-dark hover:underline dark:text-basketball-light underline-offset-2";
const nestedLinkClass =
  "[&_a]:text-basketball-dark [&_a:hover]:underline dark:[&_a]:text-basketball-light [&_a]:underline-offset-2";

async function loadPlayer(slug: string) {
  if (!isPlausiblePlayerSlug(slug)) return null;
  const [detail, teammates] = await Promise.all([
    serverApi.getPlayer(slug),
    serverApi.getTeammates(slug),
  ]);
  if (!detail || !teammates) return null;
  return { detail, teammates };
}

export async function generateMetadata({
  params,
}: PlayerPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadPlayer(slug);
  if (!data) return { title: "Player not found", robots: { index: false } };
  const { detail, teammates } = data;
  return pageMetadata({
    title: playerPageTitle(detail.name),
    description: playerPageDescription(
      detail.name,
      summarizeCareer(detail, teammates),
    ),
    path: playerPath(detail.slug),
  });
}

function PlayerLink({ player }: { player: PublicPlayer }) {
  return <a href={playerPath(player.slug)}>{player.name}</a>;
}

export default async function PlayerPage({ params }: PlayerPageProps) {
  const { slug } = await params;
  const data = await loadPlayer(slug);
  if (!data) notFound();
  const { detail, teammates } = data;
  if (detail.slug !== slug) permanentRedirect(playerPath(detail.slug));

  const summary = summarizeCareer(detail, teammates);
  const seasons = groupTeammatesBySeason(detail, teammates);
  const frequent = frequentTeammates(teammates, FREQUENT_TEAMMATE_LIMIT);

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-900 py-10 px-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildPlayerJsonLd(SITE_URL, detail)),
        }}
      />
      <article className="max-w-2xl mx-auto space-y-6">
        <nav aria-label="Breadcrumb" className={bodyClass}>
          <Link href="/" className={linkClass}>
            HoopNerd
          </Link>
          <span aria-hidden="true"> / </span>
          <span>{detail.name}</span>
        </nav>

        <header className="space-y-3">
          <h1 className="font-title text-3xl font-bold text-gray-800 dark:text-gray-100">
            {possessive(detail.name)} teammates by season
          </h1>
          <p className={bodyClass}>
            {playerPageDescription(detail.name, summary)}
          </p>
          <Link
            href={soloHref("streak")}
            className="inline-block rounded-lg bg-basketball px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-basketball-light active:bg-basketball-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            Play the teammate chain game
          </Link>
        </header>

        {frequent.length > 0 && (
          <section aria-labelledby="frequent-heading" className="space-y-2">
            <h2 id="frequent-heading" className={headingClass}>
              Most frequent teammates
            </h2>
            <ol
              className={`${bodyClass} ${nestedLinkClass} list-decimal pl-5 space-y-1`}
            >
              {frequent.map(({ player, seasonCount }) => (
                <li key={player.id}>
                  <PlayerLink player={player} /> ({seasonCount} seasons)
                </li>
              ))}
            </ol>
          </section>
        )}

        <section
          aria-labelledby="seasons-heading"
          className={`space-y-4 ${nestedLinkClass}`}
        >
          <h2 id="seasons-heading" className={headingClass}>
            Teammates by season
          </h2>
          {seasons.map((season) => (
            <div
              key={`${season.seasonYear}-${season.team.id}`}
              className="space-y-1"
            >
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                {season.seasonLabel} {teamDisplayName(season.team)}
              </h3>
              {season.teammates.length > 0 ? (
                <ul className={`${bodyClass} flex flex-wrap gap-x-3 gap-y-1`}>
                  {season.teammates.map((player) => (
                    <li key={player.id}>
                      <PlayerLink player={player} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={bodyClass}>No teammates on record.</p>
              )}
            </div>
          ))}
        </section>
      </article>
    </main>
  );
}
