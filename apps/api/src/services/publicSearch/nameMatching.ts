const UNDECOMPOSED_LETTERS: Record<string, string> = {
  ø: "o",
  đ: "d",
  ð: "d",
  ł: "l",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ı: "i",
  þ: "th",
};

export interface NormalizedName {
  tokens: string[];
  compact: string;
  full: string;
}

export const normalizeName = (value: string): NormalizedName => {
  const full = value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[øđðłßæœıþ]/g, (letter) => UNDECOMPOSED_LETTERS[letter] ?? letter)
    .replace(/['’`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const tokens = full === "" ? [] : full.split(" ");
  return { tokens, compact: tokens.join(""), full };
};

export const maxEditsFor = (length: number): number =>
  length >= 8 ? 2 : length >= 4 ? 1 : 0;

interface Distances {
  full: number;
  prefix: number;
}

let rows = [new Int32Array(64), new Int32Array(64), new Int32Array(64)];

const ensureCapacity = (columns: number) => {
  if (rows[0].length > columns) return;
  const size = columns * 2;
  rows = [new Int32Array(size), new Int32Array(size), new Int32Array(size)];
};

const boundedDistances = (a: string, b: string, max: number): Distances => {
  const over = max + 1;
  const fullEligible = Math.abs(a.length - b.length) <= max;
  const columns = fullEligible ? b.length : Math.min(b.length, a.length + max);
  ensureCapacity(columns + 1);
  let [twoBack, previous, current] = rows;
  for (let j = 0; j <= columns; j++) previous[j] = j;

  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    let rowMin = i;
    for (let j = 1; j <= columns; j++) {
      const substitution = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let cost = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + substitution,
      );
      if (
        i > 1 &&
        j > 1 &&
        a.charCodeAt(i - 1) === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
      ) {
        cost = Math.min(cost, twoBack[j - 2] + 1);
      }
      current[j] = cost;
      if (cost < rowMin) rowMin = cost;
    }
    if (rowMin > max) return { full: over, prefix: over };
    [twoBack, previous, current] = [previous, current, twoBack];
  }

  let prefix = over;
  const lastPrefix = Math.min(columns, a.length + max, b.length - 1);
  for (let j = Math.max(1, a.length - max); j <= lastPrefix; j++) {
    if (previous[j] < prefix) prefix = previous[j];
  }
  const full = fullEligible ? Math.min(previous[b.length], over) : over;
  return { full, prefix: Math.min(prefix, over) };
};

export const editDistance = (a: string, b: string, max: number): number =>
  boundedDistances(a, b, max).full;

export const MatchCost = {
  exact: 0,
  prefix: 1,
  substring: 2,
  fuzzy: 3,
  fuzzyPrefix: 4,
} as const;

export const tokenCost = (query: string, token: string): number | null => {
  if (token === query) return MatchCost.exact;
  if (token.startsWith(query)) return MatchCost.prefix;
  if (token.includes(query)) return MatchCost.substring;

  const max = maxEditsFor(query.length);
  if (max === 0) return null;

  const { full, prefix } = boundedDistances(query, token, max);
  if (full <= max) return MatchCost.fuzzy + full;
  if (prefix <= max) return MatchCost.fuzzyPrefix + prefix;

  return null;
};

export const nameCost = (
  query: NormalizedName,
  name: NormalizedName,
): number | null => {
  if (query.tokens.length === 0) return null;
  if (query.full === name.full) return -1;

  let total = 0;
  for (const queryToken of query.tokens) {
    let best: number | null = null;
    for (const nameToken of name.tokens) {
      const cost = tokenCost(queryToken, nameToken);
      if (cost !== null && (best === null || cost < best)) best = cost;
      if (best === MatchCost.exact) break;
    }
    if (best === null) return compactCost(query, name);
    total += best;
  }
  return total;
};

const compactCost = (
  query: NormalizedName,
  name: NormalizedName,
): number | null => {
  if (query.tokens.length > 1 && query.compact.length > 0) {
    return tokenCost(query.compact, name.compact);
  }
  if (query.tokens.length === 1 && name.tokens.length > 1) {
    const cost = tokenCost(query.compact, name.compact);
    return cost === null ? null : cost + 1;
  }
  return null;
};
