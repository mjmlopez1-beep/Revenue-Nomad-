/**
 * Schema migrations, run once when the mirror starts. Each one runs once (schema_migrations records it), all inside one
 * transaction under an advisory lock, so two processes starting together never apply one twice. Every statement is
 * idempotent too (IF NOT EXISTS), so a half-made schema from an interrupted start is finished, never broken.
 * Add a migration at the end of MIGRATIONS; never edit one that has shipped.
 */
import type { Pool } from "pg";
import { schemaReads, schemaV1 } from "./collections";
import { feedOn } from "./env";
import { feedSchema } from "./affects";
import { readModelTables } from "../views/schema";
import { schemaExact } from "./exact";
import { anyClaims, schemaClaims } from "./claims";
import { schemaSteps } from "../steps/env";
import { lookHomeOn, lookSiteEnv, schemaVisitors, schemaVisitorsHome, schemaVisitorsOwn, schemaVisitorsPlans, schemaVisitorsSaved, schemaVisitorsSelf, schemaVisitorsSite } from "../visitors/env";

export interface Migration {
  version: number;
  name: string;
  sql: () => string[];
  /** Left for later while this says no. */
  when?: () => boolean;
}
export const MIGRATIONS: Migration[] = [
  { version: 1, name: "phase A: mirror tables", sql: schemaV1 },
  // Only once the feed is on (RN_DB_FEED or RN_DB_READS): with both off the schema stays phase A's.
  { version: 2, name: "commit versions and the change feed", sql: feedSchema, when: () => feedOn() },
  { version: 3, name: "reads: a balance from its index", sql: schemaReads, when: () => feedOn() },
  { version: 4, name: "each record's text and place, for the restore", sql: schemaExact, when: () => feedOn() },
  { version: 5, name: "claims: what happens once, and leases", sql: schemaClaims, when: () => anyClaims() },
];
/** The read models' own (lib/views), run only when they are on. Numbered from 1000, apart from the mirror's. */
export const READ_MODEL_MIGRATIONS: Migration[] = [{ version: 1000, name: "read models", sql: readModelTables }];

/** The steps members take (lib/steps), run only when they are on. */
export const STEPS_MIGRATIONS: Migration[] = [{ version: 2000, name: "steps and their weekly totals", sql: schemaSteps }];

/** Companies looking at fractionals (lib/visitors), run only when it is on. */
export const VISITORS_MIGRATIONS: Migration[] = [
  { version: 2100, name: "companies looking at fractionals, by day", sql: schemaVisitors },
  { version: 2101, name: "what others are told, saved once a day", sql: schemaVisitorsSaved },
  { version: 2102, name: "names and credits by plan", sql: schemaVisitorsPlans },
  { version: 2103, name: "companies at Merlin's own pages", sql: schemaVisitorsSelf },
  { version: 2104, name: "a member's word that a firm is their own", sql: schemaVisitorsOwn },
  { version: 2105, name: "visits by day and what was read on public pages", sql: schemaVisitorsHome, when: () => lookHomeOn() },
  { version: 2106, name: "visits by kind of page on a member's website", sql: schemaVisitorsSite, when: () => !!lookSiteEnv() },
];

export async function migrate(pool: Pool, list: Migration[] = MIGRATIONS): Promise<{ applied: number[] }> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('merlin-schema-migrations'))");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (version int PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await client.query<{ version: number }>("SELECT version FROM schema_migrations")).rows.map((r) => r.version));
    const applied: number[] = [];
    for (const m of list) {
      if (done.has(m.version) || (m.when && !m.when())) continue;
      for (const stmt of m.sql()) await client.query(stmt);
      await client.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [m.version, m.name]);
      applied.push(m.version);
    }
    await client.query("COMMIT");
    return { applied };
  } catch (e) {
    broken = true;
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release(broken);
  }
}
