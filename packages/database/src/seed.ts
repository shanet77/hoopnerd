import * as fs from 'fs';
import * as path from 'path';
import * as csv from 'csv-parser';
import type { PoolClient } from 'pg';
import pool from './index';
import {
  ingestTransactions,
  ingestOffseasonTransactions,
  TRANSACTIONS_2025_26,
  TRANSACTIONS_2026_27,
} from './ingestTransactions';
import { splitTeamName } from './teamName';
import { runMigrations } from './migrate';
import { applyTopScorerRanks } from './topScorers';
import { applyPlayerSlugs } from './playerSlugs';
import { PgDatasetRepository } from './pg/dataset';
import { normalizeTeams, upsertTeam } from './teamNormalization';
import { PER_GAME_DATASETS, parsePerGameRow, type PerGameRow } from './perGameStats';
import { reconcilePerGamePlayers } from './playerReconciliation';
import {
  applyPerGameSeasonInfo,
  applyPlayerSeasonInfo,
  parsePlayerSeasonRow,
  type PlayerSeasonInfo,
} from './playerSeasons';
import {
  planPlayerSeed,
  upsertSeededPlayer,
  writeSeededRosters,
  type SeasonRow,
} from './playerIdentity';

const waitForDatabase = async (retries = 10, delayMs = 3000) => {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt === retries) throw error;
      console.log(`Database not ready (attempt ${attempt}/${retries}). Retrying...`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
};

/**
 * Seeded means players already carry Basketball-Reference ids. A database
 * seeded before ids existed (players merged by name) is re-reconciled.
 */
const hasSeededData = async (): Promise<boolean> => {
  const result = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM players WHERE bref_id IS NOT NULL) AS seeded`
  );
  return result.rows[0]?.seeded === true;
};

const datasetsDir = path.resolve(__dirname, '../../../datasets');
const { getTeamName } = require(path.join(datasetsDir, 'team_abbreviation_map.js'));

const readCsv = async (file: string): Promise<any[]> => {
  const filePath = path.join(datasetsDir, file);
  console.log(`Processing file: ${filePath}`);
  const results: any[] = [];
  await new Promise<void>((resolve, reject) => {
    fs.createReadStream(filePath)
      .pipe(csv.default())
      .on('data', (data: any) => results.push(data))
      .on('end', () => {
        console.log(`Parsed ${results.length} records from ${file}`);
        resolve();
      })
      .on('error', reject);
  });
  return results;
};

const withTransaction = async <T>(work: (client: PoolClient) => Promise<T>): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

// Function to seed the database from the player season CSV
async function seedDatabase() {
  try {
    await waitForDatabase();
    await runMigrations();

    const results = await readCsv('player_season_info.csv');

    const alreadySeeded = await hasSeededData();
    if (alreadySeeded) {
      console.log('Database already seeded. Skipping CSV step.');
    } else {
      const seasonRows: SeasonRow[] = [];
      const teamsByAbbreviation = new Map<string, { teamName: string; city: string }>();

      for (const row of results) {
        if (row.lg !== 'NBA') continue;

        const teamAbbreviation = String(row.team || '').toUpperCase();
        if (!teamAbbreviation) continue;

        const fullTeamName = getTeamName(teamAbbreviation);
        const { city, teamName } = splitTeamName(fullTeamName);
        const resolvedTeamName = teamName || fullTeamName;
        const resolvedCity = city || fullTeamName;

        if (!resolvedTeamName || !resolvedCity || !row.player_id) {
          console.warn('Skipping row due to missing team or player info:', {
            season: row.season,
            lg: row.lg,
            team: row.team,
            player: row.player,
            player_id: row.player_id,
            resolvedTeamName,
            resolvedCity,
          });
          continue;
        }

        teamsByAbbreviation.set(teamAbbreviation, { teamName: resolvedTeamName, city: resolvedCity });
        seasonRows.push({
          brefId: row.player_id,
          name: row.player,
          position: row.pos || null,
          teamAbbreviation,
          seasonYear: Number.parseInt(row.season, 10),
        });
      }

      const plans = planPlayerSeed(seasonRows);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const teamIds = new Map<string, number>();
        for (const [abbreviation, team] of teamsByAbbreviation) {
          const teamResult = await client.query(
            'INSERT INTO teams (team_name, city, abbreviation) VALUES ($1, $2, $3) ON CONFLICT (abbreviation) DO UPDATE SET team_name = EXCLUDED.team_name, city = EXCLUDED.city RETURNING id',
            [team.teamName, team.city, abbreviation]
          );
          teamIds.set(abbreviation, teamResult.rows[0].id);
        }

        for (const plan of plans) {
          const playerId = await upsertSeededPlayer(client, plan);
          await writeSeededRosters(client, playerId, plan, teamIds);
        }

        await client.query('COMMIT');
        console.log(`Seeded ${plans.length} players across ${teamIds.size} teams.`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

      console.log('CSV seeding completed successfully!');
    }

    const playerSeasons = results
      .map(parsePlayerSeasonRow)
      .filter((row): row is PlayerSeasonInfo => row !== null);
    const storedSeasons = await applyPlayerSeasonInfo(pool, playerSeasons);
    console.log(`Stored season info for ${storedSeasons} player-seasons.`);

    console.log('Starting transaction ingestion...');
    await ingestTransactions(TRANSACTIONS_2025_26);

    console.log('Starting 2026 offseason ingestion...');
    await ingestOffseasonTransactions(2027);

    console.log('Starting 2026-27 in-season transaction ingestion...');
    await ingestTransactions(TRANSACTIONS_2026_27);

    const normalized = await withTransaction((client) => normalizeTeams(client, getTeamName));
    console.log(
      `Normalized teams: moved ${normalized.rostersMoved} roster rows, ` +
      `removed ${normalized.teamsRemoved} alias teams, renamed ${normalized.teamsRenamed} teams.`
    );

    for (const dataset of PER_GAME_DATASETS) {
      const perGameRows = (await readCsv(dataset.file))
        .map(parsePerGameRow)
        .filter((row): row is PerGameRow => row !== null);
      const { reconciled, storedPerGameSeasons } = await withTransaction(async (client) => ({
        reconciled: await reconcilePerGamePlayers(
          client,
          perGameRows,
          dataset.seasonYear,
          (abbreviation) => upsertTeam(client, getTeamName, abbreviation)
        ),
        storedPerGameSeasons: await applyPerGameSeasonInfo(client, perGameRows, dataset.seasonYear),
      }));
      console.log(
        `Reconciled ${dataset.file}: linked ${reconciled.linked}, merged ${reconciled.merged}, ` +
        `created ${reconciled.created} players; added ${reconciled.rostersAdded} roster rows; ` +
        `stored season info for ${storedPerGameSeasons} players.`
      );
    }

    const ranked = await applyTopScorerRanks(pool);
    console.log(`Applied top-scorer ranks to ${ranked} players.`);

    const slugged = await withTransaction((client) => applyPlayerSlugs(client));
    console.log(`Updated slugs for ${slugged} players.`);

    const release = await new PgDatasetRepository(pool).recordDatasetRelease();
    console.log(
      release.recorded
        ? `Recorded dataset release ${release.version}.`
        : `Dataset unchanged at ${release.version}.`
    );
  } catch (error) {
    console.error('Error during seeding:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seedDatabase();
