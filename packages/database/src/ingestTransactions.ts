import * as fs from 'fs';
import * as path from 'path';
import pool from './index';
import { splitTeamName } from './teamName';
import { resolvePlayerByName } from './playerIdentity';
import { toBrefAbbreviation } from './teamAbbreviation';

const datasetsDir = path.resolve(__dirname, '../../../datasets');
const { getTeamAbbreviation, getTeamName } = require(path.join(datasetsDir, 'team_abbreviation_map.js'));

const LA_CLIPPERS_ABBREV = 'LAC';

function resolveTeamAbbreviation(teamName: string): string {
  if (teamName === 'LA Clippers') return LA_CLIPPERS_ABBREV;
  return toBrefAbbreviation(getTeamAbbreviation(teamName));
}

interface TransactionCounts {
  signed: number;
  reSigned: number;
  received: number;
  converted: number;
  claimed: number;
  waived: number;
  draft: number;
  skipped: number;
}

interface ParsedTransaction {
  type: string;
  team: string;
  position: string;
  player: string;
}

const signedReSignedRe = /^(.+?) (signed|re-signed) (forward|guard|center) (.+?) to a .+\.$/;
const receivedRe = /^(.+?) received (forward|guard|center) (.+?) from .+\.$/;
const convertedRe = /^(.+?) converted the contract of (forward|guard|center) (.+?) to .+\.$/;
const claimedRe = /^(.+?) claimed (forward|guard|center) (.+?) off waivers\.$/;
const waivedRe = /^(.+?) waived (forward|guard|center) .+\.$/;

function parseTransactionLine(line: string): ParsedTransaction | null {
  if (line.includes('draft consideration')) return null;

  let match = line.match(signedReSignedRe);
  if (match) {
    return { type: match[2], team: match[1], position: match[3], player: match[4] };
  }

  match = line.match(receivedRe);
  if (match) {
    return { type: 'received', team: match[1], position: match[2], player: match[3] };
  }

  match = line.match(convertedRe);
  if (match) {
    return { type: 'converted', team: match[1], position: match[2], player: match[3] };
  }

  match = line.match(claimedRe);
  if (match) {
    return { type: 'claimed', team: match[1], position: match[2], player: match[3] };
  }

  match = line.match(waivedRe);
  if (match) {
    return { type: 'waived', team: match[1], position: match[2], player: match[3] };
  }

  return null;
}

function isDateHeader(line: string): boolean {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days.some(d => line.startsWith(d));
}

interface OffseasonMove {
  player: string;
  team: string;
  type: string;
  position?: string;
  pick?: number;
  from?: string;
}

interface OffseasonFile {
  seasonYear: number;
  moves: OffseasonMove[];
}

async function upsertTeamId(abbreviation: string): Promise<number> {
  const fullTeamName = getTeamName(abbreviation);
  const { city, teamName } = splitTeamName(fullTeamName);
  const result = await pool.query(
    `INSERT INTO teams (team_name, city, abbreviation)
     VALUES ($1, $2, $3)
     ON CONFLICT (abbreviation) DO UPDATE
       SET team_name = EXCLUDED.team_name,
           city = EXCLUDED.city
     RETURNING id`,
    [teamName, city, abbreviation]
  );
  return result.rows[0].id;
}

interface TransactionDataset {
  file: string;
  seasonYear: number;
}

const TRANSACTIONS_2025_26: TransactionDataset = { file: 'transactions_2025-26.txt', seasonYear: 2026 };
const TRANSACTIONS_2026_27: TransactionDataset = { file: 'transactions_2026-27.txt', seasonYear: 2027 };
const TRANSACTION_DATASETS: readonly TransactionDataset[] = [TRANSACTIONS_2025_26, TRANSACTIONS_2026_27];

async function ingestTransactions({ file, seasonYear }: TransactionDataset): Promise<void> {
  const filePath = path.join(datasetsDir, file);
  if (!fs.existsSync(filePath)) {
    console.log(`Transactions file not found at ${filePath}. Skipping transaction ingestion.`);
    return;
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  const counts: TransactionCounts = {
    signed: 0,
    reSigned: 0,
    received: 0,
    converted: 0,
    claimed: 0,
    waived: 0,
    draft: 0,
    skipped: 0,
  };

  let playersAdded = 0;
  let rosterEntriesAdded = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === 'Logo') continue;
    if (line === 'undefined Headshot') continue;
    if (line === '2026' || line === '2025') continue;
    if (isDateHeader(line)) continue;

    if (line.includes('draft consideration')) {
      counts.draft += 1;
      continue;
    }

    const parsed = parseTransactionLine(line);
    if (!parsed) {
      counts.skipped += 1;
      continue;
    }

    if (parsed.type === 'waived') {
      counts.waived += 1;
      continue;
    }

    const typeKey = parsed.type === 're-signed' ? 'reSigned' : parsed.type as keyof TransactionCounts;
    counts[typeKey] += 1;

    const teamId = await upsertTeamId(resolveTeamAbbreviation(parsed.team));

    const player = await resolvePlayerByName(pool, parsed.player, parsed.position);
    const playerId = player.id;
    if (player.isNew) {
      playersAdded += 1;
    }

    const rosterResult = await pool.query(
      `INSERT INTO rosters (player_id, team_id, season_year)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [playerId, teamId, seasonYear]
    );
    if ((rosterResult.rowCount ?? 0) > 0) {
      rosterEntriesAdded += 1;
    }
  }

  console.log(
    `Transaction ingestion complete for ${file} (season ${seasonYear}). ` +
    `Added ${playersAdded} players, ${rosterEntriesAdded} roster entries. ` +
    `Skipped ${counts.waived} waived, ${counts.draft} draft consideration, ${counts.skipped} unrecognized lines. ` +
    `Processed: ${counts.signed} signed, ${counts.reSigned} re-signed, ${counts.received} received, ` +
    `${counts.converted} converted, ${counts.claimed} claimed.`
  );
}

async function ingestOffseasonTransactions(seasonYear?: number): Promise<void> {
  const filePath = path.join(datasetsDir, 'transactions_2026-offseason.json');
  if (!fs.existsSync(filePath)) {
    console.log(`Offseason transactions file not found at ${filePath}. Skipping offseason ingestion.`);
    return;
  }

  const file: OffseasonFile = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const targetSeason = seasonYear ?? file.seasonYear;

  const counts: Record<string, number> = {};
  const seenPlayers = new Set<string>();
  let playersAdded = 0;
  let rosterEntriesAdded = 0;
  let duplicatesSkipped = 0;

  for (const move of file.moves) {
    counts[move.type] = (counts[move.type] ?? 0) + 1;

    const key = move.player.toLowerCase();
    if (seenPlayers.has(key)) {
      duplicatesSkipped += 1;
      continue;
    }
    seenPlayers.add(key);

    const teamId = await upsertTeamId(toBrefAbbreviation(move.team));
    const player = await resolvePlayerByName(pool, move.player, move.position);
    if (player.isNew) playersAdded += 1;

    const rosterResult = await pool.query(
      `INSERT INTO rosters (player_id, team_id, season_year)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [player.id, teamId, targetSeason]
    );
    if ((rosterResult.rowCount ?? 0) > 0) {
      rosterEntriesAdded += 1;
    }
  }

  const breakdown = Object.entries(counts)
    .map(([type, count]) => `${count} ${type}`)
    .join(', ');

  console.log(
    `Offseason ingestion complete for season ${targetSeason}. ` +
    `Added ${playersAdded} players, ${rosterEntriesAdded} roster entries. ` +
    `Processed: ${breakdown}.` +
    (duplicatesSkipped > 0 ? ` Skipped ${duplicatesSkipped} duplicate players.` : '')
  );
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const seasonFlag = args.indexOf('--season');
  const seasonYear = seasonFlag >= 0 ? parseInt(args[seasonFlag + 1], 10) : undefined;

  const findDataset = (): TransactionDataset => {
    const dataset = TRANSACTION_DATASETS.find((candidate) => candidate.seasonYear === seasonYear);
    if (!dataset) {
      const known = TRANSACTION_DATASETS.map((candidate) => candidate.seasonYear).join(', ');
      throw new Error(`No transaction dataset for season ${seasonYear}. Known seasons: ${known}.`);
    }
    return dataset;
  };

  const run = args.includes('--offseason')
    ? () => ingestOffseasonTransactions(seasonYear)
    : () => ingestTransactions(findDataset());

  run()
    .then(() => {
      console.log('Transaction ingestion finished successfully.');
    })
    .catch((error) => {
      console.error('Transaction ingestion failed:', error);
      process.exit(1);
    })
    .finally(() => pool.end());
}

export {
  parseTransactionLine,
  isDateHeader,
  resolveTeamAbbreviation,
  ingestTransactions,
  ingestOffseasonTransactions,
  TRANSACTIONS_2025_26,
  TRANSACTIONS_2026_27,
  TRANSACTION_DATASETS,
};
export type { TransactionDataset };
