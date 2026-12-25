/**
 * Each of the connector's read tools by itself, through its real route: how long the answer takes, and the longest the one
 * thread is held (a 10 ms timer in the same process). First (nothing of the member's kept), again at once, and after
 * somebody else saved a fact.
 *   cd <copy> && node --import tsx <this> --companies 12000 --who 2 [--why] [--only a,b] [--out file.json]
 */
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, arg, connWorld, has, openWorld, planOf, profiled, str, watch } from "./world.mts";
const who = arg("--who", 2);
const W = str("--world") ? await openWorld(str("--world")) : await connWorld({ companies: arg("--companies", 12000), heavy: 5, li: arg("--li", 30000) });
const N = W.companies.length;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
Object.assign(process.env, W.env, JSON.parse(str("--env", "{}")));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const quietLog = console.log;
console.log = (...a: unknown[]) => (/^(leaders:|kept passes)/.test(String(a[0])) ? undefined : quietLog(...a));
const t00 = performance.now();
const step = (w: string) => console.log(`  (${w}: ${((performance.now() - t00) / 1000).toFixed(1)} s, ${(process.cpuUsage().user / 1e6).toFixed(1)} s of processor)`);
const { connector } = await import("./calls.mts");
const C = await connector();
const T = await import(path.join(ROOT, "lib/table.ts"));
step("loaded the code");
const Log = await import(path.join(ROOT, "lib/mcp/log.ts"));
const seed = await T.loadSeed();
await T.loadState();
await T.tableInternals.prepare(seed, await T.loadState());
step("loaded the state");
const me = W.ACTIVE[who], other = W.ACTIVE[who + 3];
console.log(`${N} companies, ${W.seats} seats, ${W.people} people, state ${W.size.toFixed(1)} MB, member on ${planOf(who)}${who === 5 ? " with 40,000 contacts" : ""}; node ${process.version}`);
// What everyone shares gets made by another member first (the server has been up for a while).
const f0 = JSON.parse((await C.call(other, "search_companies", { limit: 5 })).text);
await C.call(other, "my_account", {});
await C.call(other, "todays_moves", {});
const roles = JSON.parse((await C.call(other, "list_open_roles", { limit: 5 })).text).roles;
const co = f0.companies[1].id, co2 = f0.companies[3].id, coRole = roles[0].company_id;
const rec = JSON.parse((await C.call(other, "get_company", { company: co })).text);
const flat = JSON.stringify(rec);
const person = /"(p_[A-Za-z0-9_-]{12})"/.exec(flat)?.[1] ?? "p_none", seat = /"(e_[A-Za-z0-9_-]{12})"/.exec(flat)?.[1] ?? "e_none";
const mine = JSON.parse((await C.call(other, "my_pipeline", {})).text);
export const TOOLS: [string, string, unknown][] = [
  ["search_companies", "search_companies", {}],
  ["search_companies, next page", "search_companies", { offset: 10 }],
  ["search_companies, filters", "search_companies", { industry: ["Enterprise Software", "Payments & Fintech Infrastructure"], employees: ["11–50", "51–200"], hq: "Texas", limit: 25 }],
  ["search_companies, words", "search_companies", { query: "labs texas", sort: "name", limit: 25 }],
  ["search_companies, hired", "search_companies", { hired_function: "Finance", hired_within_months: 12 }],
  ["get_company", "get_company", { company: co2 }],
  ["list_open_roles", "list_open_roles", {}],
  ["list_open_roles, filters", "list_open_roles", { function: "Sales", since_days: 30, hq: "Texas" }],
  ["rate_benchmarks", "rate_benchmarks", { function: "Sales" }],
  ["my_account", "my_account", {}],
  ["alerts, list", "alerts", { action: "list" }],
  ["my_network", "my_network", {}],
  ["todays_moves", "todays_moves", {}],
  ["my_pipeline", "my_pipeline", {}],
  ["my_voice", "my_voice", {}],
  ["list_peers", "list_peers", {}],
  ["leads_passed_to_me", "leads_passed_to_me", {}],
  ["pass_lead, asked only", "pass_lead", { company_id: co2 }],
  ["unlock, asked only", "unlock", { entity: "person", id: person, field: "email" }],
  ["ways_in", "ways_in", { company_id: co2 }],
  ["prep_meeting", "prep_meeting", { company: co2 }],
  ["find_clients", "find_clients", {}],
  ["draft_outreach", "draft_outreach", { company: co2 }],
  ["weekly_changes", "weekly_changes", {}],
  ["list_evidence", "list_evidence", {}],
  ["match_evidence", "match_evidence", { company_id: co2 }],
  ["find_company", "find_company", { name: "Perfco 77 Labs" }],
  ["get_proposal_kit", "get_proposal_kit", { company_id: co2 }],
  ["list_proposal_templates", "list_proposal_templates", {}],
  ["get_proposal", "get_proposal", {}],
  ["list_granola_calls", "list_granola_calls", {}],
  ["get_call_pack", "get_call_pack", {}],
  ["tools/list", "tools/list", {}],
];
const offered = new Set((await C.rpc(other, "tools/list", {})).result.tools.map((t: any) => t.name));
step("the other member asked first");
let n = 0;
/** Somebody else adds a fact about a company: the save every kept thing is thrown away for. */
const somebodySaves = () => T.tableInternals.mutate((d: any) => void (d.values[`${W.companies[(++n * 37) % N].id}.customerSize`] = { value: ["SMB", "Mid-market"][n % 2], by: W.WRITER.id, at: new Date().toISOString(), status: "live" }));
const only = str("--only").split(",").filter(Boolean);
const settle = () => new Promise((r) => setTimeout(r, 60));
type Row = { tool: string; first: any; again: any; saved: any; size: number; error: boolean; why?: string[] };
const rows: Row[] = [];
const say = (x: any) => `${String(Math.round(x.wall)).padStart(5)} ms, held ${String(Math.round(x.hold)).padStart(4)} (${String(Math.round(x.cpu)).padStart(4)} cpu)`;
const measure = async (f: () => Promise<any>) => {
  (globalThis as { gc?: () => void }).gc?.();
  const r = await (has("--why") ? profiled(f, 3) : watch(f));
  const why = ((r as { why?: string[] }).why ?? []).filter((_, i) => r.holds[i].cpu >= 80 || r.holds[i].ms >= 90);
  return { v: r.v, wall: r.wall, hold: Math.max(0, ...r.holds.map((h) => h.ms)), cpu: r.holds[0]?.cpu ?? 0, thread: r.cpu, n100: r.holds.filter((h) => h.cpu >= 100).length, why };
};
console.log(`${"tool".padEnd(30)} first                              again                              after somebody saved`);
for (const [label, tool, args] of TOOLS) {
  if (only.length && !only.some((o) => label.startsWith(o))) continue;
  if (tool !== "tools/list" && !offered.has(tool)) { console.log(`${label.padEnd(30)} not offered`); continue; }
  const ask = () => (tool === "tools/list" ? C.rpc(me, "tools/list", {}).then((j) => ({ text: JSON.stringify(j), error: false })) : C.call(me, tool, args));
  await somebodySaves(); await T.saved(); await settle();
  // First: nothing of this member's is kept in the connector.
  const V = await import(path.join(ROOT, "lib/mcp/view.ts"));
  V.forgetView(me.id);
  const first = await measure(ask); await settle();
  const again = await measure(ask); await settle();
  await somebodySaves(); await T.saved(); await settle();
  const saved = await measure(ask);
  const why = [["first", first], ["again", again], ["saved", saved]].flatMap(([w, x]: any) => x.why.map((y: string) => `${w}: ${y}`));
  const v = first.v;
  rows.push({ tool: label, first: { ...first, v: undefined }, again: { ...again, v: undefined }, saved: { ...saved, v: undefined }, size: v.text.length, error: v.error, why });
  console.log(`${label.padEnd(30)} ${say(first)}   ${say(again)}   ${say(saved)}  ${Math.round(v.text.length / 100) / 10} KB${v.error ? ` ERROR ${v.text.slice(0, 120)}` : ""}`);
  for (const w of why) console.log(`      ${w}`);
}
// The log's own save.
await Log.flushAgentLog(); await T.saved(); await settle();
await C.call(me, "my_voice", {});
const fl = await (has("--why") ? profiled(async () => { await Log.flushAgentLog(); await T.saved(); }) : watch(async () => { await Log.flushAgentLog(); await T.saved(); }));
console.log(`the log's save of one row: ${Math.round(fl.wall)} ms, held ${Math.round(Math.max(0, ...fl.holds.map((h) => h.ms)))} (${Math.round(fl.holds[0]?.cpu ?? 0)} cpu), thread ${Math.round(fl.cpu)} ms`);
if ("why" in fl) console.log((fl as any).why.join("\n"));
const mem = process.memoryUsage();
console.log(`heap ${Math.round(mem.heapUsed / 1e6)} MB, rss ${Math.round(mem.rss / 1e6)} MB`);
if (str("--out")) writeFileSync(str("--out"), JSON.stringify({ companies: N, mb: W.size, plan: planOf(who), rows }, null, 1));
process.exit(0);
