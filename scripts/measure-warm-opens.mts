/**
 * How many companies a connections file opens (lib/paths/opens.ts), on a made-up seed the size of production's
 * (scripts/madeUpSeed.mts: 7,400 companies, one person on record at each). Every name in it is invented; removed at
 * the end. No server, no real data.
 *
 *   npx tsx scripts/measure-warm-opens.mts [--companies 7400]
 *
 * Prints, for one Free member: a made-up file that names every company, a normal file, a file written by someone who
 * already has the name of the person on record at every company, and how long the answer takes.
 */
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { madeUp, MADE_UP_ADMIN } from "./madeUpSeed.mts";

const args = process.argv.slice(2);
const at = args.indexOf("--companies");
const N = Math.max(200, Number(at >= 0 ? args[at + 1] : 7400) || 7400);
const dir = mkdtempSync(path.join(tmpdir(), "rn-warm-opens-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);
const made = madeUp(dataDir, path.join(dir, "seed.json"), N);
// The made-up people carry a row number in their name ("Oz Bexleyqv c12"), which is no name a file could match: take it off.
{
  const { readFileSync, writeFileSync } = await import("node:fs");
  const f = path.join(dir, "seed.json");
  const j = JSON.parse(readFileSync(f, "utf8")) as { contacts: { fields: { name: string } }[] };
  for (const c of j.contacts) c.fields.name = c.fields.name.replace(/ c\d+$/, "");
  writeFileSync(f, JSON.stringify(j));
}
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: MADE_UP_ADMIN, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_STARTER_CREDITS: "25", RN_SLOW: "off" });
for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT", "RN_GOOGLE", "RN_PATHS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const t = await import("../lib/table");
const P = await import("../lib/paths/index");
const Wd = await import("../lib/paths/world");
const O = await import("../lib/paths/opens");
const HEAD = "First Name,Last Name,URL,Email Address,Company,Position,Connected On";
const row = (f: string, l: string, slug: string, company: string) => `${f},${l},https://www.linkedin.com/in/${slug},,${company},CEO,01 Jan 2024`;
const me = made.members[5];
const m = (await t.memberForToken(me.token))!;
const seed = await t.loadSeed();
const seedFile = seed as unknown as { contacts: { fields: { name: string; linkedin: string } }[]; companies: { id: string; fields: { name: string } }[] };

async function run(label: string, lines: string[]) {
  await t.tableInternals.mutate((s) => {
    const p = (s as unknown as { paths?: Record<string, { imports?: string[] }> }).paths?.[m.id];
    if (p) p.imports = [];
  });
  await P.importConnections(me.token, [HEAD, ...lines].join("\r\n"));
  // A fresh state (any change makes one), its world built first: the world (every seat and person on file) is built once
  // per state and shared with Warm Paths; the file is matched against it.
  await t.tableInternals.mutate((d) => {
    d.seen[m.id] = new Date().toISOString();
  });
  const s = await t.loadState();
  Wd.worldOf(seed, s);
  O.forgetWarmOpens();
  const a = performance.now();
  O.warmOpensOf(seed, s, m);
  const ms = Math.round(performance.now() - a);
  const o = O.warmOpensOf(seed, s, m);
  const v = await t.buildView(me.token);
  const open = v.companies.filter((c) => !c.hidden).length;
  console.log(`${label}: ${lines.length.toLocaleString("en-US")} rows -> ${o.files.size.toLocaleString("en-US")} companies opened by the file, ${o.nameOnly.size.toLocaleString("en-US")} matched by company name alone (stay locked); ${open.toLocaleString("en-US")} of ${v.companies.length.toLocaleString("en-US")} companies open in the table; the file matched in ${ms} ms`);
}

{
  const s = await t.loadState();
  const a = performance.now();
  Wd.worldOf(seed, s);
  console.log(`The world for one state (shared with Warm Paths, built once per state): ${Math.round(performance.now() - a)} ms`);
}
const v0 = await t.buildView(me.token);
console.log(`A Free member, before any file: ${v0.companies.filter((c) => !c.hidden).length} of ${v0.companies.length.toLocaleString("en-US")} companies open (paid for or added to)`);
// 1. Made up: every company on the table by its exact name, an invented person at each, filled to LinkedIn's cap with invented companies.
await run("Made-up file naming every company", [...seedFile.companies.map((c, i) => row(`Fake${i}`, "Personqv", `fake-${i}`, c.fields.name)), ...Array.from({ length: 30_000 - N }, (_, i) => row(`Filler${i}`, "Personqv", `filler-${i}`, `Nowhere ${i} Inc`))]);
// 2. A normal file: 2,000 connections, 100 of them at companies on Merlin (5%), 15 of those people Merlin has on record there.
const normal: string[] = [];
for (let i = 0; i < 1900; i++) normal.push(row(`Friend${i}`, "Elsewhereqv", `friend-${i}`, `Elsewhere ${i} Co`));
for (let i = 0; i < 85; i++) normal.push(row(`Known${i}`, "Notonfileqv", `known-${i}`, seedFile.companies[(i * 83) % N].fields.name));
for (let i = 0; i < 15; i++) {
  const k = (i * 487 + 11) % N;
  const [f, ...rest] = seedFile.contacts[k].fields.name.split(" ");
  normal.push(row(f, rest.join(" "), `view-ceo-${k}`, seedFile.companies[k].fields.name));
}
await run("A normal file (2,000 connections, 100 at companies on Merlin, 15 of them people on record)", normal);
// 3. Someone who already holds the name of the person on record at every company (those names are locked on Free): each row is real knowledge.
await run("A file with the on-record person's name at every company", seedFile.contacts.slice(0, N).map((c, i) => {
    const [f, ...rest] = c.fields.name.split(" ");
    return row(f, rest.join(" "), `x-${i}`, seedFile.companies[i].fields.name);
  }));
rmSync(dir, { recursive: true, force: true });
process.exit(0);
