/**
 * "See it as a member" is a look: an admin who sees Merlin as a member changes none of their own deals from that view, and
 * opening a page there doesn't move one either. In the admin's own view everything saves as before, and so does a member's.
 *
 *   npx tsx scripts/test-admin-look.mts      exits 1 on any failure
 *
 * No server and no network: the routes' own handlers run in process, in a temporary data dir. Everyone here is made up
 * (scripts/homeLoopWorld.mts).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, TOK, deal, worldEnv, writeWorld, WORLD_UNSET } from "./homeLoopWorld.mts";

const dir = mkdtempSync(path.join(tmpdir(), "rn-admin-look-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
const t0 = Date.now();
writeWorld(dir, t0);
const file = path.join(dir, "intel.json");
const world = JSON.parse(readFileSync(file, "utf8"));
// One deal sent on Merlin 40 days ago with no answer: the next page that reads the pipeline moves it to Quiet.
const D = Object.fromEntries(DEALS.map(([id]) => [id.replace("c_lp", ""), id]));
const waits = (k: "LONG" | "CAL") => {
  const log = world.pipeline[ID[k]];
  log.entries = log.entries.filter((e: { companyId: string }) => e.companyId !== D.stonebrdg);
  log.entries.push(deal(`pl${k}old`, D.stonebrdg, "sent", t0, { ago: 40, due: 30, channel: "merlin", to: { name: "Ola Berg", role: "CEO" } }));
};
waits("LONG");
waits("CAL");
writeFileSync(file, JSON.stringify(world));
const seed = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")) as { members: { id: string; email: string }[] };
// The admin has LONG's year of deals. CAL has the same ones, and is no admin.
const BASE = "https://look.example.com";
Object.assign(process.env, worldEnv(dir, BASE), { RN_ADMIN_EMAILS: seed.members.find((m) => m.id === ID.LONG)!.email });
for (const k of WORLD_UNSET) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};

const T = await import("../lib/table");
const { NextRequest } = await import("next/server");
const table = await import("../app/api/table/route");
const paths = await import("../app/api/paths/route");
const { wayIn } = await import("../lib/paths/ways");
const pub = T.tableInternals.pubId as (id: string) => string;
type Kept = { pipeline?: Record<string, { entries: { id: string; stage: string }[] }>; moves?: Record<string, unknown>; routes?: Record<string, unknown> };
const kept = async () => (await T.loadState()) as unknown as Kept;
/** Everything stored about this member's deals, today's moves and routes in. */
const theirs = async (id: string) => ((s) => JSON.stringify([s.pipeline?.[id], s.moves?.[id], s.routes?.[id]]))(await kept());
const stageOf = async (id: string, dealId: string) => (await kept()).pipeline?.[id]?.entries.find((e) => e.id === dealId)?.stage ?? null;
type Handler = (req: InstanceType<typeof NextRequest>) => Promise<Response>;
const headers = (token: string, look: boolean) => ({ cookie: `rn_table=${token}${look ? "; rn_as_member=1" : ""}`, "x-forwarded-for": "10.9.8.7", origin: BASE, "content-type": "application/json" });
const post = async (h: unknown, url: string, token: string, look: boolean, body: unknown) => {
  const r = await (h as { POST: Handler }).POST(new NextRequest(`${BASE}${url}`, { method: "POST", headers: headers(token, look), body: JSON.stringify(body) }));
  return { status: r.status, error: ((await r.json()) as { error?: string }).error ?? null };
};
const get = async (h: unknown, url: string, token: string, look: boolean) => (await (h as { GET: Handler }).GET(new NextRequest(`${BASE}${url}`, { headers: headers(token, look) }))).status;

/** The first way into this company, as the page offers it. */
const routeAt = async (token: string, companyId: string) => {
  const v = (await wayIn(token, pub(companyId))) as unknown as { routes?: { id: string }[] } | null;
  return v?.routes?.[0]?.id ?? "";
};
const SAYS = "You're seeing Merlin as a member. Switch back to the admin view first.";
/** What a page does to a deal, on one member's deals. */
const taps = async (p: string, token: string): Promise<[string, unknown, string, unknown][]> => [
  ["a deal's price", table, "/api/table", { action: { type: "pipeline.value", id: `pl${p}s1`, value: "9500" } }],
  ["a stage moved by hand", table, "/api/table", { action: { type: "pipeline.move", id: `pl${p}r1`, stage: "meeting" } }],
  ["a deal added", table, "/api/table", { action: { type: "pipeline.deal", companyId: pub("c_lpmapleton"), stage: "reach", value: "4000" } }],
  ["a note", table, "/api/table", { action: { type: "pipeline.note", id: `pl${p}m1`, text: "Call went well" } }],
  ["one of today's moves marked as sent", table, "/api/table", { action: { type: "move", id: pub("c_lpbrightline"), op: "sent", to: { name: "Ivo Brandmade" } } }],
  ["a way in picked", paths, "/api/paths", { op: "way", company: pub("c_lpjunipergr"), do: "go", route: await routeAt(token, "c_lpjunipergr") }],
];

console.log("\nAn admin who sees Merlin as a member");
{
  const was = await theirs(ID.LONG);
  for (const url of ["/api/table?home=1&tz=UTC", "/api/table?pipeline=1", "/api/table?inbox=1", "/api/table?targets=1", "/api/table?first=1&place=", `/api/table?record=${encodeURIComponent(pub(D.stonebrdg))}&tz=UTC`]) {
    const status = await get(table, url, TOK.LONG, true);
    check(`opening ${/\?(\w+)/.exec(url)![1]} there moves no deal`, status === 200 && (await theirs(ID.LONG)) === was, status);
  }
  for (const [what, h, url, body] of await taps("l", TOK.LONG)) {
    const r = await post(h, url, TOK.LONG, true, body);
    check(`${what} isn't saved there, and the page says why`, r.status === 403 && r.error === SAYS && (await theirs(ID.LONG)) === was, r);
  }
}

console.log("\nThe same admin in their own view");
{
  check("opening Pipeline moves the deal nobody answered to Quiet", (await get(table, "/api/table?pipeline=1", TOK.LONG, false)) === 200 && (await stageOf(ID.LONG, "plLONGold")) === "quiet", await stageOf(ID.LONG, "plLONGold"));
  for (const [what, h, url, body] of await taps("l", TOK.LONG)) {
    const was = await theirs(ID.LONG);
    const r = await post(h, url, TOK.LONG, false, body);
    check(`${what} is saved`, r.status === 200 && (await theirs(ID.LONG)) !== was, r);
  }
}

console.log("\nA member, whatever that switch says in their browser");
{
  check("opening Pipeline moves the deal nobody answered to Quiet", (await get(table, "/api/table?pipeline=1", TOK.CAL, true)) === 200 && (await stageOf(ID.CAL, "plCALold")) === "quiet", await stageOf(ID.CAL, "plCALold"));
  for (const [what, h, url, body] of await taps("c", TOK.CAL)) {
    const was = await theirs(ID.CAL);
    const r = await post(h, url, TOK.CAL, true, body);
    check(`${what} is saved`, r.status === 200 && (await theirs(ID.CAL)) !== was, r);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
