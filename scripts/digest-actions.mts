/**
 * The same changes give the same answers and the same state: a fixed run of member actions and background saves on the
 * made-up seed of scripts/madeUpSeed.mts (every name, company and token invented; the folder is removed at the end), and
 * a digest of each answer, of the state after, and of members' and an admin's tables. Run it on two versions of the code
 * and compare the digests. Times are left out (each run has its own clock). No server, no real data.
 *
 *   npx tsx scripts/digest-actions.mts [--companies 3000] [--json]
 *
 * Covers: a follow, unlocks (from the table and from Crystal Ball), a fact added, a person added (an action that adds to
 * its graph), a pipeline add and move, About and leader saves, and a batch where a save and members' actions land at
 * once (so a batch is cut where a later change reads the graph an earlier one changed).
 */
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { madeUp as madeUpSeed, MADE_UP_ADMIN } from "./madeUpSeed.mts";

const args = process.argv.slice(2);
const num = (k: string, d: number) => ((i) => (i >= 0 ? Number(args[i + 1]) || d : d))(args.indexOf(k));
const N = Math.max(200, num("--companies", 3000));
const dir = mkdtempSync(path.join(tmpdir(), "rn-digest-actions-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);
const made = madeUpSeed(dataDir, path.join(dir, "seed.json"), N);
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: MADE_UP_ADMIN, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_UI3: "on", RN_STARTER_CREDITS: "25", RN_SLOW: "off", RN_ID_SECRET: "digest-made-up-secret" });
for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));

// --at-hour: the clock held at the start of the current hour (the shared passes are worked out as of the hour, so a
// digest at the hour's start compares with a build before that rule).
if (process.argv.includes("--at-hour")) {
  const held = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  Date.now = () => held;
}
const T = await import("../lib/table");
const R = await import("../lib/radar/index");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Times and the timings a view carries differ between runs; ids made with the clock or at random are renumbered in order.
const ISO = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g;
const norm = (v: unknown) => {
  const ids = new Map<string, string>();
  return (JSON.stringify(v, (k, x) => (/^(ms|took|elapsed|builtMs|ageMs|at|updatedAt|nowMs|generatedAt|asOf|version)$/i.test(k) && typeof x !== "object" ? "~" : x)) ?? "undefined")
    .replace(ISO, "T")
    .replace(/\b((c|p|e|in)_[A-Za-z0-9_-]{8,}|pl[0-9a-f]{16})/g, (m) => (ids.has(m) ? ids.get(m)! : (ids.set(m, `id${ids.size}`), `id${ids.size - 1}`)));
};
const dumpAt = args.indexOf("--dump");
const dumps: Record<string, string> = {};
const dig = (v: unknown, name?: string) => {
  const n = norm(v);
  if (name && dumpAt >= 0) dumps[name] = n;
  return createHash("sha256").update(n).digest("hex").slice(0, 16);
};
const out: Record<string, string> = {};
const step = async (name: string, f: () => Promise<unknown>) => {
  try {
    out[name] = dig(await f());
  } catch (e) {
    out[name] = `refused: ${e instanceof Error ? e.message : String(e)}`;
  }
};
const pub = (id: string) => T.tableInternals.pubId(id);
const me = made.members[41];
const other = made.members[42];
const origin = "https://digest.example.com";
await T.buildView(me.token);
await T.buildView(made.admin.token);

await step("follow", () => T.perform(me.token, { type: "follow", companyId: pub("c_v5"), on: true } as never, origin));
await step("unlock", () => T.perform(me.token, { type: "unlock", entity: "company", id: pub("c_v2001"), field: "identity" } as never, origin));
await step("unlock again", () => T.perform(me.token, { type: "unlock", entity: "company", id: pub("c_v2001"), field: "identity" } as never, origin));
const crystal = [...(await R.crystalPublicIds(other.token))].sort();
out["crystal ids"] = dig(crystal);
await step("unlock from crystal", () => T.perform(other.token, { type: "unlock", entity: "company", id: crystal[0] ?? "none", field: "identity", from: "crystal" } as never, origin));
await step("unlockMany from crystal", () => T.perform(other.token, { type: "unlockMany", items: crystal.slice(1, 3).map((id) => ({ entity: "company", id, field: "identity" })), from: "crystal" } as never, origin));
await step("fill", () => T.perform(me.token, { type: "fill", entity: "company", id: pub("c_v2001"), field: "ownership", value: "Bootstrapped" } as never, origin));
await step("addPerson", () => T.perform(me.token, { type: "addPerson", companyId: pub("c_v2001"), person: { name: "Made Up Digestperson", title: "CFO" } } as never, origin));
await step("pipeline add", () => T.perform(me.token, { type: "pipeline.add", companyIds: [pub("c_v2001")] } as never));
await step("pipeline move", async () => {
  const s = await T.loadState();
  const e = (s.pipeline?.[me.id]?.entries ?? [])[0];
  return T.perform(me.token, { type: "pipeline.move", id: e?.id ?? "none", stage: "sent" } as never);
});
const at = new Date().toISOString();
await step("saveAbout", () => T.saveAbout(Array.from({ length: 25 }, (_, j) => ({ companyId: `c_v${j * 13}`, s: "filled", text: `A new read ${j}. Made-up words about the company, read again.`, hash: `d${j}`, host: "viewco.example" })) as never, null, at));
await step("saveLeaders", () =>
  T.saveLeaders(Array.from({ length: 25 }, (_, j) => ({ companyId: `c_v${j * 31}`, status: "found", functions: { Sales: { kind: "full-time", level: "VP", how: "team page", title: "VP Sales", seenAt: at, url: "https://viewco.example/team", page: "https://viewco.example/team" } }, pages: 2, team: true, press: false, robots: 0, shown: ["viewco.example/team"] })) as never, null, at),
);
// At once: a save that changes what the graph reads, then members' actions that read it, in one batch.
await sleep(50);
const together = await Promise.all([
  T.saveAbout(Array.from({ length: 10 }, (_, j) => ({ companyId: `c_v${j * 17 + 1}`, s: "filled", text: `Read together ${j}. Software for finance teams.`, hash: `t${j}`, host: "viewco.example" })) as never, null, at),
  T.perform(me.token, { type: "follow", companyId: pub("c_v18"), on: true } as never, origin).catch((e) => String(e)),
  T.perform(other.token, { type: "unlock", entity: "company", id: pub("c_v1"), field: "identity" } as never, origin).catch((e) => String(e)),
  T.perform(me.token, { type: "fill", entity: "company", id: pub("c_v35"), field: "ownership", value: "VC-backed" } as never, origin).catch((e) => String(e)),
]);
out["together"] = dig(together);
await sleep(200);
const s = await T.loadState();
for (const k of ["values", "unlocks", "follows", "ledger", "contacts", "pipeline", "about", "leaders", "leaderDepartures", "leaderArrivals"]) out[`state.${k}`] = dig((s as unknown as Record<string, unknown>)[k]);
for (const [who, tok] of [["member", me.token], ["other", other.token], ["admin", made.admin.token]] as const) {
  const v = (await T.buildView(tok)) as unknown as Record<string, unknown>;
  const { admin, ...rest } = v;
  out[`view.${who}`] = dig(rest, `view.${who}`);
  if (admin) out[`view.${who}.admin`] = dig(Object.fromEntries(Object.entries(admin as Record<string, unknown>).filter(([k]) => !/storage|errors|heavy|views|runs|memory|slow/i.test(k))));
}
if (dumpAt >= 0) for (const [k, n] of Object.entries(dumps)) (await import("node:fs")).writeFileSync(path.join(args[dumpAt + 1], `${k}.json`), n.replace(/,"/g, ',\n"'));
if (args.includes("--json")) console.log(JSON.stringify(out));
else for (const [k, v] of Object.entries(out)) console.log(`${k.padEnd(26)} ${v}`);
process.exit(0);
