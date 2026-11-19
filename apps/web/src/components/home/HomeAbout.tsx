import type { FaqEntry } from "../../app/lib/seo";

const headingClass =
  "text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400";
const bodyClass = "text-sm text-gray-700 dark:text-gray-300";

const STEPS = [
  "Start from the given NBA player.",
  "Name someone who was his teammate on the same team in the same season.",
  "Keep linking teammates until you reach the target player or outlast your opponent.",
];

const MODES = [
  {
    name: "Daily NBA Puzzle",
    detail: "one new teammate puzzle every day, the same for everyone.",
  },
  {
    name: "Streak",
    detail: "build the longest chain of teammates you can.",
  },
  {
    name: "Puzzle",
    detail: "connect two players in 3, 5, or 7 moves or fewer.",
  },
  {
    name: "Play vs CPU",
    detail: "go head-to-head with the computer, from all-time rosters or a single era.",
  },
  {
    name: "Online and private rooms",
    detail: "get matched with a random opponent or invite friends with a room code.",
  },
];

export function HomeAbout({ faq }: { faq: FaqEntry[] }) {
  return (
    <section aria-labelledby="how-to-play-heading" className="py-5 space-y-5">
      <div className="space-y-2">
        <h2 id="how-to-play-heading" className={headingClass}>
          How to play
        </h2>
        <p className={bodyClass}>
          HoopNerd is a free NBA trivia game about teammates. Build a chain of
          players where each link played on the same team in the same season,
          like six degrees of separation for basketball.
        </p>
        <ol className={`${bodyClass} list-decimal pl-5 space-y-1`}>
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className={bodyClass}>
          Example: Shaquille O&apos;Neal → Kobe Bryant (1999–00 Lakers) → Pau
          Gasol (2007–08 Lakers).
        </p>
      </div>

      <div className="space-y-2">
        <h2 className={headingClass}>Game modes</h2>
        <ul className={`${bodyClass} space-y-1`}>
          {MODES.map(({ name, detail }) => (
            <li key={name}>
              <strong className="font-semibold">{name}</strong>: {detail}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <h2 className={headingClass}>FAQ</h2>
        <dl className="space-y-3">
          {faq.map(({ question, answer }) => (
            <div key={question}>
              <dt className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                {question}
              </dt>
              <dd className={`${bodyClass} mt-1`}>{answer}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
