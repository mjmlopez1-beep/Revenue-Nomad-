/**
 * Ordinary words that every object also answers to ("constructor", "prototype", "toString") stay what a member typed: each is
 * added through the door it comes in by, the process ends, and a new one reads it back (lib/ownKeys.ts).
 *
 *   npx tsx scripts/test-kept-words.mts
 *
 *  1. A company called Constructor, and a role listed there.  2. A proposal's own field.  3. A workflow's incoming link.
 *  4. The end of a profile link in a LinkedIn export.  5. A section of a proposal, as its reading time is counted.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PHASE = process.argv[2] ?? "";
let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const TOK = "tok-kept-words-01";
const ORIGIN = "https://post.example.com";
const shared = () => [Object.prototype, Object, Array.prototype, Function.prototype].map((o) => Reflect.ownKeys(o).map(String).join()).join("|");

if (!PHASE) {
  const dir = mkdtempSync(path.join(tmpdir(), "kept-words-"));
  process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
  const ago = new Date(Date.now() - 3 * 86_400_000).toISOString();
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago, members: [{ id: "m_a", name: "Ari Keys", email: "ari@example.com", title: "Fractional CRO", token: TOK }], companies: [{ id: "c_a", fields: { name: "Keysco Works", website: "keysco.example" } }], engagements: [], contacts: [] }));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], unlocks: {}, values: {}, seen: { m_a: ago }, follows: {}, profiles: { m_a: { onboarded: true, function: "Sales" } } }));
  const env: NodeJS.ProcessEnv = { ...process.env, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "kept-words-test", RN_PUBLIC_URL: ORIGIN, RN_LOGO_LOOKUP: "off", RN_PROPOSALS: "on", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RN_CALL_TRIGGERS: "1", RN_PATHS: "1", RN_STARTER_CREDITS: "40" };
  for (const k of ["DATABASE_URL", "RN_BILLING", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_ADMIN_EMAILS"]) delete env[k];
  let bad = 0;
  for (const phase of ["add", "read"]) {
    const r = spawnSync("npx", ["tsx", "scripts/test-kept-words.mts", phase], { env, encoding: "utf8" });
    process.stdout.write(r.stdout + r.stderr);
    if (r.status !== 0) bad++;
  }
  console.log(bad ? "FAIL kept words" : "kept words: all pass");
  process.exit(bad ? 1 : 0);
}

const before = shared();
const T = await import("../lib/table");
const { NextRequest } = await import("next/server");
const send = async (route: string, body: unknown, q = "", signedIn = true) => {
  const { POST } = (await import(`../app/api/${route}/route`)) as { POST: (r: unknown, c?: unknown) => Promise<Response> };
  const r = await POST(new NextRequest(`${ORIGIN}/api/${route}${q}`, { method: "POST", headers: { ...(signedIn ? { cookie: `rn_table=${TOK}`, origin: ORIGIN } : {}), host: "post.example.com", "content-type": "application/json" }, body: JSON.stringify(body) }), undefined);
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
};
type Any = Record<string, never> & { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const state = async () => (await T.loadState()) as unknown as Any;
const NOTE = path.join(process.env.RN_DATA_DIR!, "note.json");
const own = (o: unknown, k: string) => (o && Object.hasOwn(o as object, k) ? (o as Any)[k] : undefined);

if (PHASE === "add") {
  console.log("Added");
  const add = await send("table", { action: { type: "add", company: "Constructor", companyFields: { website: "constructor.example", industry: "SaaS" }, people: [{ name: "Ann Bell", title: "CEO" }] } });
  check("a company called Constructor goes in", add.status === 200, add);
  const scan = await T.applyScan({ roles: [{ company: "Constructor", title: "Fractional CFO", url: "https://constructor.example/jobs/1", source: "constructor", type: "Fractional" }], sources: [{ source: "constructor", fetched: 1, matched: 1 }], screenedOut: [], skipped: {} } as never).catch((e: Error) => e.message);
  check("a role listed there is read", typeof scan === "object", scan);

  const PI = await import("../lib/proposals/store");
  const pr = await PI.createProposal(TOK, { companyName: "Constructor", fields: { constructor: "the builder", prototype: "v1" } } as never, ORIGIN);
  const block = (id: string, title: string, body: string) => ({ id, blockId: "custom", title, body });
  const up = await send("proposals", { op: "update", id: pr.id, setFields: { constructor: "the builder", prototype: "v1" }, blocks: [block("constructor", "Constructor", "Made by {{constructor}}, first {{prototype}}, by {{toString}} and {{__proto__}}.")] });
  check("a proposal takes fields and a section by those names", up.status === 200, up);

  const N = (id: string, type: string, settings: object = {}) => ({ id, type, name: id, on: true, settings, pos: { x: 0, y: 0 } });
  const nodes = [N("t", "trig.webhook"), N("b", "notify.bell", { text: "Hook said {constructor}, {prototype} and {toString}" })];
  const edges = [{ id: "e_1", from: "t", out: "main", to: "b" }];
  const odd = await send("workflows2", { op: "save", name: "Odd", version: { nodes: [N("constructor", "trig.manual"), nodes[1]], edges: [{ ...edges[0], from: "constructor" }] } });
  check("a step can't take an id every object answers to", odd.status === 400, odd);
  const wf = await send("workflows2", { op: "save", name: "Hook", version: { nodes, edges } });
  const id = String(wf.body.id ?? "");
  const live = [await send("workflows2", { op: "live", id }), await send("workflows2", { op: "on", id, on: true })];
  const { GET } = (await import("../app/api/workflows2/route")) as unknown as { GET: (r: unknown, c?: unknown) => Promise<Response> };
  const one = (await (await GET(new NextRequest(`${ORIGIN}/api/workflows2?id=${id}`, { headers: { cookie: `rn_table=${TOK}` } }), undefined)).json()) as { hook?: string };
  const key = String(one.hook ?? "").split("hook=")[1] ?? "";
  const hit = await send("workflows2", { constructor: "Acme", prototype: "two", __proto__x: 1 }, `?hook=${key}`, false);
  check("a workflow's incoming link takes them", hit.body.ok === true && !!key, [wf, live, hit]);
  // The run is written after the link is answered.
  for (let i = 0; i < 100 && !(await state()).workflows?.m_a?.graphRuns?.some((r: Any) => r.wf === id && r.status !== "running"); i++) await new Promise((r) => setTimeout(r, 50));
  await (await import("../lib/notify")).settled();

  const L = await import("../lib/linkedin");
  const im = await L.importExport(TOK, { v: 1, uses: ["know", "vouch"], files: ["invitations", "endorseReceived"], invites: [{ u: "constructor", n: "Con Structor", out: true }], endorsements: [{ u: "constructor", k: "in" }] }).catch((e: Error) => e.message);
  check("a LinkedIn export with that profile link goes in", typeof im === "object", im);

  // A page open's first beacon: the record is new, and the section's id is a word every object answers to.
  const A = await import("../lib/close/activity");
  await T.tableInternals.mutate((d) => {
    const items = ((d as unknown as Any).close ??= { items: {}, inbox: {}, prefs: {} }).items;
    const a = (items.p_made ??= A.emptyActivity("proposal", "m_a"));
    const ctx = { dev: "d".repeat(22), link: "s_link", device: null, label: () => "Constructor" };
    A.applyBeacon(a, ctx as never, [{ t: "open" }] as never, Date.now() - 60_000);
    A.applyBeacon(a, ctx as never, ["constructor", "toString"].flatMap((id) => [{ t: "sec", id, ms: 9_000 }, { t: "opt", id, ms: 9_000 }, { t: "addon", id, on: true }]) as never, Date.now());
  });
  writeFileSync(NOTE, JSON.stringify({ proposal: pr.id, wf: id }));
} else {
  console.log("Read back after a restart");
  const note = JSON.parse(readFileSync(NOTE, "utf8")) as { proposal: string; wf: string };
  const s = await state();
  const v = (await T.buildView(TOK)) as unknown as { companies: { name: string; id: string; cells: Record<string, { v?: unknown }> }[] };
  const co = v.companies.filter((c) => c.name === "Constructor");
  check("the company called Constructor is in the member's list, once", co.length === 1 && String(co[0].cells.industry?.v) === "SaaS", co);
  check("the board it was listed on is on file by its name", !!own(s.scan?.boards, "constructor")?.at, Object.keys(s.scan?.boards ?? {}));
  const find = await send("table", { action: { type: "find", text: "Constructor" } });
  check("and it is found by name", find.status === 200 && JSON.stringify(find.body).includes("Constructor"), find);

  const PI = await import("../lib/proposals/store");
  const LIB = await import("../lib/proposals/library");
  const p = await PI.getProposal(TOK, note.proposal, ORIGIN);
  check("the proposal's own fields are there", own(p.fields, "constructor") === "the builder" && own(p.fields, "prototype") === "v1" && own(p.sources, "constructor") !== undefined, [p.fields, p.sources]);
  const text = LIB.rendered(p.blocks, p.fields)[0]?.text ?? "";
  check("its text reads with them, and a blank stays a blank", text === "Made by the builder, first v1, by {{toString}} and {{__proto__}}.", text);
  check("the blanks are the two nobody filled", LIB.blanksOf(p.blocks, p.fields).join() === "toString,__proto__", LIB.blanksOf(p.blocks, p.fields));

  const run = (s.workflows?.m_a?.graphRuns ?? []).find((r: Any) => r.wf === note.wf);
  check("the workflow's run holds what the link sent", own(run?.item, "constructor") === "Acme" && own(run?.item, "prototype") === "two", run?.item);
  check("and its line reads with it", (s.inbox?.m_a ?? []).some((x: Any) => x.line === "Hook said Acme, two and"), s.inbox?.m_a);

  check("who vouched is kept by the end of the profile link", own(s.paths?.m_a?.lix?.vouch, "constructor") === "e", s.paths?.m_a?.lix);
  const a = s.close?.items?.p_made;
  check("a section's time, an option and an add-on are kept by those ids", ["constructor", "toString"].every((k) => own(a?.sections, k)?.ms === 9_000 && own(a?.options, k)?.ms === 9_000 && own(a?.addons, k)?.now === true && own(a?.visits?.[0]?.secs, k) === 9_000), a);
}
check("nothing every object shares changed", shared() === before && !("ms" in Object) && !("visits" in Object));
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
