import type { Pool, PoolClient } from "pg";

type Db = Pool | PoolClient;

export interface SluggablePlayer {
  id: number;
  brefId: string | null;
  name: string;
}

const FALLBACK_SLUG = "player";

export const slugifyName = (name: string): string => {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug === "") return FALLBACK_SLUG;
  return /^\d+$/.test(slug) ? `${FALLBACK_SLUG}-${slug}` : slug;
};

const compareForSlugPriority = (a: SluggablePlayer, b: SluggablePlayer) => {
  if (a.brefId !== null && b.brefId !== null && a.brefId !== b.brefId) {
    return a.brefId < b.brefId ? -1 : 1;
  }
  if (a.brefId === null && b.brefId !== null) return 1;
  if (a.brefId !== null && b.brefId === null) return -1;
  return a.id - b.id;
};

export function planPlayerSlugs(
  players: SluggablePlayer[],
): Map<number, string> {
  const taken = new Set<string>();
  const slugs = new Map<number, string>();
  for (const player of [...players].sort(compareForSlugPriority)) {
    const base = slugifyName(player.name);
    let candidate = base;
    for (let suffix = 2; taken.has(candidate); suffix += 1) {
      candidate = `${base}-${suffix}`;
    }
    taken.add(candidate);
    slugs.set(player.id, candidate);
  }
  return slugs;
}

export async function applyPlayerSlugs(db: Db): Promise<number> {
  const result = await db.query(
    `SELECT id, bref_id AS "brefId", player_name AS name, slug FROM players`,
  );
  const rows = result.rows as (SluggablePlayer & { slug: string | null })[];
  const slugs = planPlayerSlugs(rows);
  const changed = rows.filter((row) => row.slug !== slugs.get(row.id));
  if (changed.length === 0) return 0;

  const ids = changed.map((row) => row.id);
  await db.query(`UPDATE players SET slug = NULL WHERE id = ANY($1::int[])`, [
    ids,
  ]);
  await db.query(
    `UPDATE players p
     SET slug = s.slug
     FROM unnest($1::int[], $2::text[]) AS s(id, slug)
     WHERE p.id = s.id`,
    [ids, ids.map((id) => slugs.get(id))],
  );
  return changed.length;
}
