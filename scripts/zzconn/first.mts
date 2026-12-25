/**
 * Each of the connector's read tools as a member's very first call since the server started: nothing of theirs is kept,
 * what everybody shares is. One member a tool. The longest the one thread is held, and by what.
 *   cd <copy> && node --expose-gc --import tsx <this> --world <kept world> [--shift 1] [--only a,b]
 */
import { rmSync } from "node:fs";
import path from "node:path";
import { ROOT, arg, connWorld, openWorld, planOf, profiled, str } from "./world.mts";
const W = str("--world") ? await openWorld(str("--world")) : await connWorld({ companies: arg("--companies", 12000), heavy: 5, li: arg("--li", 30000) });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
Object.assign(process.env, W.env, JSON.parse(str("--env", "{}")));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const quietLog = console.log;
console.log = (...a: unknown[]) => (/^(leaders:|kept passes)/.test(String(a[0])) ? undefined : quietLog(...a));
const { connector } = await import("./calls.mts");
const C = await connector();
const T = await import(path.join(ROOT, "lib/table.ts"));
const seed = await T.loadSeed();
await T.loadState();
await T.tableInternals.prepare(seed, await T.loadState());
const other = W.ACTIVE[0];
const f0 = JSON.parse((await C.call(other, "search_companies", { limit: 5 })).text);
const co2 = f0.companies[3].id;
const flat = (await C.call(other, "get_company", { company: f0.companies[1].id })).text;
const person = /"(p_[A-Za-z0-9_-]{12})"/.exec(flat)?.[1] ?? "p_none";
const TOOLS: [string, unknown][] = [
  ["search_companies", {}], ["get_company", { company: co2 }], ["list_open_roles", {}], ["rate_benchmarks", { function: "Sales" }], ["my_account", {}], ["alerts", { action: "list" }], ["my_network", {}],
  ["todays_moves", {}], ["my_pipeline", {}], ["my_voice", {}], ["list_peers", {}], ["leads_passed_to_me", {}], ["pass_lead", { company_id: co2 }], ["unlock", { entity: "person", id: person, field: "email" }],
  ["ways_in", { company_id: co2 }], ["prep_meeting", { company: co2 }], ["find_clients", {}], ["draft_outreach", { company: co2 }], ["weekly_changes", {}], ["list_evidence", {}], ["match_evidence", { company_id: co2 }],
  ["find_company", { name: "Perfco 77 Labs" }],
];
// What everybody shares, made by another member first.
for (const [t, a] of TOOLS) await C.call(other, t, a);
const only = str("--only").split(",").filter(Boolean);
const shift = arg("--shift", 0);
const free = W.ACTIVE.slice(1).filter((_: unknown, i: number) => planOf(i + 1) !== "free");
console.log(`${W.companies.length} companies, ${free.length} members to ask`);
let i = shift;
for (const [t, a] of TOOLS) {
  const m = free[i++ % free.length];
  if (only.length && !only.includes(t)) continue;
  (globalThis as { gc?: () => void }).gc?.();
  const r = await profiled(() => C.call(m, t, a), 3);
  const k = W.ACTIVE.indexOf(m);
  console.log(`${t.padEnd(22)} ${planOf(k).padEnd(6)} ${String(Math.round(r.wall)).padStart(6)} ms, held ${r.holds.slice(0, 4).map((h: any) => `${Math.round(h.ms)}/${Math.round(h.cpu)}`).join(" ")} (wall/processor)`);
  r.holds.slice(0, 3).forEach((h: any, j: number) => { if (h.cpu >= 50) console.log(`      ${r.why[j].slice(0, 700)}`); });
}
process.exit(0);
