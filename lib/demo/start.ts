/**
 * The private test copy's made-up world, put on disk before the first page is served (RN_DEMO=1; scripts/demo.mjs starts the
 * copy, instrumentation.ts calls startDemo). Only on the branch the test copy is built from, never on the release branch.
 *
 * It writes only into an empty folder, or one it made itself: a folder that holds anything else stops the start, so a real
 * state file is never replaced and never shown. What visitors change is kept over a restart; "Start over" empties the folder.
 */
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseOwn } from "../ownKeys";
import { demoWorld, type DemoVisits, type DemoWorld } from "./world";

export const demoOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_DEMO === "1";
/** Says the folder is the test copy's own, and when its world was made. */
const MARK = "demo.json";
const DAY = 86_400_000;

/** One member's sign-in token (or another secret word of the copy), worked out from the copy's key, so none is in this public repository. */
export const demoToken = (key: string) => (who: string): string => `demo_${createHmac("sha256", key).update(`member:${who}`).digest("base64url").slice(0, 32)}`;

/** The world's two files in `dir`: the seed and the state, as of `nowMs`. */
export function writeDemo(dir: string, nowMs: number, key: string): DemoWorld {
  mkdirSync(dir, { recursive: true });
  const w = demoWorld(nowMs, demoToken(key));
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(w.seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(w.state));
  return w;
}

/** The Crystal Ball of yesterday and of today, worked out by Merlin itself from the world on disk. */
export async function demoCrystal(nowMs: number): Promise<void> {
  const { runRadar } = await import("../radar");
  for (const at of [nowMs - DAY, nowMs]) await runRadar({ now: new Date(at).toISOString(), force: true });
}

/**
 * Who looked at the fractionals' pages this week, in the copy's own database. Without one (or with RN_VISITORS off) there is no such
 * card. A database that holds anything but the copy's own rows is left alone, and the start stops. `kept`: the world was there
 * before; a database given to the copy since is filled now, or "Start over" would not know it for its own.
 */
export async function demoVisits(v: DemoVisits, nowMs: number, kept = false): Promise<boolean> {
  const { visitorsOn } = await import("../visitors/env");
  if (!visitorsOn()) return false;
  const { getVisitorsPool } = await import("../db/pool");
  const db = await getVisitorsPool();
  const tables = await db.query<{ n: string }>("SELECT table_name AS n FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema')");
  const names = new Set(tables.rows.map((r) => r.n));
  if (kept && names.has("demo_copy")) return true;
  if (names.size && !names.has("demo_copy")) throw new Error("the test copy needs a database of its own: this one holds something else, and nothing was changed in it");
  await db.query("CREATE TABLE IF NOT EXISTS demo_copy (made timestamptz NOT NULL)");
  const { visitorsPool } = await import("../visitors/store");
  const p = await visitorsPool();
  for (const t of ["visitor_days", "visitor_pages", "visitor_named", "visitor_wrong", "visitor_shown", "visitor_told", "visitor_acted", "visitor_counts", "visitor_sites"]) if (names.has(t)) await p.query(`DELETE FROM ${t}`);
  await p.query("DELETE FROM demo_copy");
  await p.query("INSERT INTO demo_copy (made) VALUES (to_timestamp($1 / 1000.0))", [nowMs]);
  await p.query("INSERT INTO visitor_sites (key, kind, member, host, since, heard) VALUES ($1, 'profiles', '', 'revenuenomad.com', to_timestamp($2 / 1000.0), to_timestamp($3 / 1000.0))", [v.key, nowMs - 40 * DAY, nowMs]);
  for (const g of v.pages) await p.query("INSERT INTO visitor_pages (key, slug, fn, member) VALUES ($1, $2, $3, $4)", [v.key, g.slug, g.fn, g.member]);
  for (const d of v.days) await p.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, $2, $3, $4, $5, 'profile') ON CONFLICT DO NOTHING", [d.day, d.company, v.key, d.slug, d.fn]);
  for (const c of v.named) await p.query("INSERT INTO visitor_named (company, how, first, last) VALUES ($1, 'sources', $2::date, $3::date)", [c.company, c.first, c.last]);
  return true;
}

/** Called once, before the server answers anything. Throws when the folder is not the copy's to write in. */
export async function startDemo(env: Record<string, string | undefined> = process.env, nowMs = Date.now()): Promise<"made" | "kept"> {
  const key = env.RN_DEMO_KEY ?? "";
  if (key.length < 32) throw new Error("the test copy needs RN_DEMO_KEY, 32 letters or more");
  const { DATA_DIR } = await import("../table");
  const mark = path.join(DATA_DIR, MARK);
  const held = existsSync(DATA_DIR) ? readdirSync(DATA_DIR).filter((f) => f !== "lost+found" && f !== "kept") : [];
  if (held.length && !held.includes(MARK)) throw new Error(`the test copy needs an empty folder: ${DATA_DIR} holds something else, and nothing was changed in it`);
  if (existsSync(mark) && held.includes("intel.json")) {
    const at = String(parseOwn(readFileSync(mark, "utf8")).at);
    await demoVisits(demoWorld(Date.parse(at), demoToken(key)).visits, Date.parse(at), true);
    console.log(`test copy: the world made ${at.slice(0, 10)} is kept`);
    return "kept";
  }
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(mark, JSON.stringify({ at: new Date(nowMs).toISOString() }));
  const w = writeDemo(DATA_DIR, nowMs, key);
  await demoCrystal(nowMs);
  const looked = await demoVisits(w.visits, nowMs);
  console.log(`test copy: a new made-up world stands (${looked ? "with" : "without"} the companies that looked)`);
  return "made";
}
