import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import {
  applyPlayerSlugs,
  planPlayerSlugs,
  slugifyName,
  type SluggablePlayer,
} from "../playerSlugs";

const player = (
  id: number,
  name: string,
  brefId: string | null = null,
): SluggablePlayer => ({ id, name, brefId });

describe("slugifyName", () => {
  it.each([
    ["LeBron James", "lebron-james"],
    ["Shaquille O'Neal", "shaquille-oneal"],
    ["J.R. Smith", "jr-smith"],
    ["Nikola Jokić", "nikola-jokic"],
    ["Luka Dončić", "luka-doncic"],
    ["Gary Payton II", "gary-payton-ii"],
    ["  Metta   World-Peace ", "metta-world-peace"],
    ["Ron Artest (Metta)", "ron-artest-metta"],
  ])("slugifies %s as %s", (name, slug) => {
    expect(slugifyName(name)).toBe(slug);
  });

  it("falls back when a name has no slug characters", () => {
    expect(slugifyName("???")).toBe("player");
  });

  it("never produces a purely numeric slug", () => {
    expect(slugifyName("23")).toBe("player-23");
  });
});

describe("planPlayerSlugs", () => {
  it("gives unique names their plain slug", () => {
    const slugs = planPlayerSlugs([
      player(1, "LeBron James", "jamesle01"),
      player(2, "Stephen Curry", "curryst01"),
    ]);
    expect([...slugs]).toEqual([
      [2, "stephen-curry"],
      [1, "lebron-james"],
    ]);
  });

  it("suffixes namesakes in Basketball-Reference id order", () => {
    const slugs = planPlayerSlugs([
      player(9, "Patrick Ewing", "ewingpa02"),
      player(3, "Patrick Ewing", "ewingpa01"),
    ]);
    expect(slugs.get(3)).toBe("patrick-ewing");
    expect(slugs.get(9)).toBe("patrick-ewing-2");
  });

  it("ranks players without a Basketball-Reference id after those with one", () => {
    const slugs = planPlayerSlugs([
      player(1, "Chris Johnson"),
      player(5, "Chris Johnson", "johnsch04"),
      player(4, "Chris Johnson"),
    ]);
    expect(slugs.get(5)).toBe("chris-johnson");
    expect(slugs.get(1)).toBe("chris-johnson-2");
    expect(slugs.get(4)).toBe("chris-johnson-3");
  });

  it("skips suffixes already taken by another name", () => {
    const slugs = planPlayerSlugs([
      player(1, "Sam 2", "aaaa01"),
      player(2, "Sam", "bbbb01"),
      player(3, "Sam", "cccc01"),
    ]);
    expect(slugs.get(1)).toBe("sam-2");
    expect(slugs.get(2)).toBe("sam");
    expect(slugs.get(3)).toBe("sam-3");
  });

  it("does not depend on input order", () => {
    const players = [
      player(1, "Bobby Jones", "jonesbo01"),
      player(2, "Bobby Jones", "jonesbo02"),
      player(3, "Bobby Jones"),
    ];
    expect(planPlayerSlugs([...players].reverse())).toEqual(
      planPlayerSlugs(players),
    );
  });
});

describe("applyPlayerSlugs", () => {
  const dbWith = (rows: (SluggablePlayer & { slug: string | null })[]) => {
    const query = vi.fn().mockImplementation((sql: string) =>
      sql.trim().startsWith("SELECT")
        ? Promise.resolve({ rows })
        : Promise.resolve({ rowCount: 0 }),
    );
    return { db: { query } as unknown as Pool, query };
  };

  it("writes nothing when every slug is current", async () => {
    const { db, query } = dbWith([
      { ...player(1, "LeBron James", "jamesle01"), slug: "lebron-james" },
    ]);

    await expect(applyPlayerSlugs(db)).resolves.toBe(0);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("clears then writes only changed slugs", async () => {
    const { db, query } = dbWith([
      { ...player(1, "LeBron James", "jamesle01"), slug: "lebron-james" },
      { ...player(2, "Patrick Ewing", "ewingpa02"), slug: "patrick-ewing" },
      { ...player(3, "Patrick Ewing", "ewingpa01"), slug: null },
    ]);

    await expect(applyPlayerSlugs(db)).resolves.toBe(2);

    const [, clearParams] = query.mock.calls[1];
    expect(clearParams).toEqual([[2, 3]]);
    const [, writeParams] = query.mock.calls[2];
    expect(writeParams).toEqual([
      [2, 3],
      ["patrick-ewing-2", "patrick-ewing"],
    ]);
  });
});
