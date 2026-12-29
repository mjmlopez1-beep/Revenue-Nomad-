/**
 * "Build it with Claude or ChatGPT" on Money's first step (RN_MONEY_BUILD, lib/moneyBuild.ts, the connector's draft_my_clients).
 *
 *   npx tsx scripts/test-money-build.mts                                       the first four parts, no build and no server
 *   npm run build && BUILD_PORT=4910 npx tsx scripts/test-money-build.mts      and the built app in a browser
 *
 *  1. What the tool takes: only what was said, read as Money's boxes read it. A part that can't be read is said back, never guessed.
 *  2. Drafts only: no total, chart, headline, client or company on Merlin has one of them before Keep, and Keep and Undo do what they say.
 *  3. Private: no other member, admin, export or log has a name or a price of it, and closing the account deletes it.
 *  4. The switch: off, no tool, page, answer or row; with "owner", the owner's alone. The words never ask an app to look anywhere.
 *  5. The screens, at 1440 and 390.
 *
 * Every person, company and price is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const dir = mkdtempSync(path.join(tmpdir(), "rn-money-build-"));
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-28T15:00:00Z");
const TODAY = "2026-12-28";
const iso = (ms: number) => new Date(ms).toISOString();
const real = Date;
globalThis.Date = class extends real {
  constructor(...a: Any[]) {
    if (a.length) super(...(a as []));
    else super(NOW);
  }
  static now() {
    return NOW;
  }
} as DateConstructor;

const people = [
  { id: "mem_owner", name: "Priya Raman", email: "priya.build@example.com" },
  { id: "mem_vera", name: "Vera Tran", email: "vera@tranadvisory.example" },
  { id: "mem_renee", name: "Renee Oduya", email: "renee.build@example.com" },
].map((m) => ({ ...m, title: "Fractional CRO", token: `tok-${m.id}-build` }));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(NOW - 60 * DAY), members: people, companies: [{ id: "c_nor", fields: { name: "Norwood Dental", website: "norwooddental.example", industry: "Health Care" } }], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {}, seen: {}, members: [],
    profiles: Object.fromEntries(people.map((m) => [m.id, { onboarded: true, function: "Sales", title: m.title }])),
    // Everyone's trial is long over: they are on Free.
    billing: { members: Object.fromEntries(people.map((m) => [m.id, { trialStartedAt: iso(NOW - 90 * DAY), trialEndsAt: iso(NOW - 69 * DAY) }])), events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ID_SECRET: "test-id-secret-moneybuild",
  RN_ADMIN_EMAILS: "priya.build@example.com", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_moneybuild", STRIPE_WEBHOOK_SECRET: "whsec_test_moneybuild", STRIPE_PRICE_MONTH: "price_month_build", STRIPE_PRICE_YEAR: "price_year_build",
  RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_MONEY_BUILD: "1",
});
for (const k of ["RN_MONEY_SOW", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_GOOGLE", "ANTHROPIC_API_KEY", "RN_AI_DRAFTS"]) delete process.env[k];

const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    if (!/^(?:PASS|FAIL| {5}saw)/.test(line)) logged.push(line);
    if (k === "log" || process.env.SHOW_LOG) was(...a);
  };
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, saw?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok && saw !== undefined) console.log(`     saw ${(typeof saw === "string" ? saw : JSON.stringify(saw))?.slice(0, 900)}`);
};
const is = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const { knownTold, readTold } = await import("../lib/moneyTold");
const own = { people: ["Vera Tran"], firms: ["Tran Advisory"] };

/* ---------- 1: what it takes ---------- */
{
  const one = (c: object) => readTold({ clients: [{ client: "Kestrel Bio", ...c }] }, { own, today: TODAY });
  const { id: _i, ...x } = one({ website: "www.kestrelbio.example/about", pays_a_month: "$2,500", signed_until: "2027-03-31", notice_days: 30, paying_since: "2026-04" }).drafts[0] as Any;
  is("all of it", x, { name: "Kestrel Bio", site: "kestrelbio.example", term: { kind: "retainer", cents: 250000, until: "2027-03-31", notice: 30, start: "2026-04-01" }, told: {}, rows: [], asks: [] });
  is("a name alone is a draft, with nothing filled in", one({}), { drafts: [{ name: "Kestrel Bio", term: { kind: "retainer" }, told: {}, rows: [], asks: [] }], left: [] });
  is("month to month, a month as its last day, no notice", [one({ signed_until: "Month to month" }).drafts[0].told, one({ signed_until: "2027-03" }).drafts[0].term.until, one({ notice_days: 0 }).drafts[0].term.notice], [{ monthly: true }, "2027-03-31", 0]);
  is("a price by the year is told by the month", one({ pays_a_month: "$30,000 a year" }).drafts[0].term.cents, 250000);
  for (const [what, c, words] of [
    ["another currency", { pays_a_month: "€2,500" }, /US dollars a month/],
    ["a price by the hour", { pays_a_month: "$200 an hour" }, /US dollars a month/],
    ["a day that has passed", { signed_until: "2026-06-30" }, /has passed\. Ask the member/],
    ["a day nobody can read", { signed_until: "soon" }, /can't be read/],
    ["a notice nobody can read", { notice_days: "a while" }, /number of days/],
  ] as const) {
    const r = one(c);
    check(`${what}: left out and said back, and the client is still a draft`, r.drafts.length === 1 && JSON.stringify(r.drafts[0].term) === '{"kind":"retainer"}' && r.left.length === 1 && words.test(r.left[0]), r);
  }
  is("the member is not their own client", readTold({ clients: [{ client: "Tran Advisory LLC" }] }, { own, today: TODAY }), { drafts: [], left: ["Tran Advisory: that is the member, not a client."] });
  is("one client twice is one draft, as it was said last", readTold({ clients: [{ client: "Kestrel Bio", pays_a_month: 1000 }, { client: "Kestrel Bio, Inc.", pays_a_month: 2000 }] }, { own, today: TODAY }).drafts.map((d) => d.term.cents), [200000]);
  const on = [{ name: "Kestrel Bio, Inc.", terms: [{ id: "t", kind: "retainer" as const, cents: 250000, until: "2027-03-31", notice: 30 }] }];
  is("the same as on the list is known; another price is not", [{ pays_a_month: 2500 }, { pays_a_month: 2500, notice_days: 30 }, {}, { pays_a_month: 3000 }, { signed_until: "month to month" }].map((c) => knownTold(on, one(c).drafts[0])), [true, true, true, false, false]);
}

/* ---------- 2: drafts only ---------- */
const t = await import("../lib/table");
const Store = await import("../lib/moneyStore");
const { makeServer } = await import("../lib/mcp/server");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { NextRequest } = await import("next/server");
const T = t.tableInternals;
const tok = (id: string) => people.find((p) => p.id === id)!.token;
const agent = async (id: string, app = "Claude") => {
  const server = makeServer({ member: (await t.memberById(id))!, origin: "https://post.example.com", app });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "qa-money-build", version: "1" });
  await client.connect(a);
  const call = async (args: Record<string, unknown>, name = "draft_my_clients") => {
    const r = (await client.callTool({ name, arguments: args })) as Any;
    const text = r.content?.[0]?.text ?? "";
    let out: Any = {};
    try {
      out = JSON.parse(text);
    } catch {
      /* words */
    }
    return { text, out, isError: !!r.isError };
  };
  return { client, call, tools: (await client.listTools()).tools as Any[] };
};
const page = async (id = "mem_vera") => (await Store.moneyFor(tok(id), { today: TODAY }))! as Any;
const tap = async (op: object, id = "mem_vera") => (await Store.moneyTap(tok(id), { ...op, today: TODAY }))! as Any;
/** Everything on the page a number or a client can stand in: all of it but the drafts themselves. */
const counted = ({ told: _t, source, ...p }: Any) => JSON.stringify({ ...p, source: { ...source, drafts: 0 } });
const NAMES = /Norwood|Pinecrest|Kestrel|Quillfeather|7,?531|2,?460/;
const PAYS = [
  { client: "Norwood Dental", website: "norwooddental.example", pays_a_month: "$7,531", signed_until: "2027-03-31", notice_days: 30 },
  { client: "Pinecrest Labs", pays_a_month: 2460, signed_until: "month to month" },
  { client: "Quillfeather Works", notice_days: 60 },
];
const vera = await agent("mem_vera");
{
  await tap({ op: "addClient", name: "Coppervale Health", term: { kind: "retainer", amount: "$4,000", start: "2026-10-01", until: "2027-06-30", notice: 30 } });
  await tap({ op: "setGoal", amount: "$12,000" });
  const before = counted(await page());
  const cos = JSON.stringify((await t.loadState()).companies ?? null);
  const r = await vera.call({ clients: PAYS });
  check("three clients: three drafts, on Free, for no credits", !r.isError && r.out.saved_as_drafts === 3 && r.out.drafts[2].still_missing.join("|") === "what they pay a month|until when they are signed", r.text);
  check("...and the app is told that nothing counts yet", /Saved as drafts only.*Nothing counts until they do/.test(r.out.next), r.out.next);
  const p = await page();
  is("the page has them apart, with whom they are from", [p.told.words, p.told.drafts.map((d: Any) => [d.name, d.from, d.app]), p.drafts, p.draftsWords], ["3 drafts from Claude. None of them count yet.", PAYS.map((c) => [c.client, "app", "Claude"]), [], null]);
  check("before Keep: no number, month, client, headline or move has one of them", counted(p) === before && !NAMES.test(counted(p)), counted(p).slice(0, 400));
  is("...and no company is added to Merlin", JSON.stringify((await t.loadState()).companies ?? null), cos);
  const again = await vera.call({ clients: [{ ...PAYS[1], pays_a_month: 2500 }] });
  is("said again: it takes the place of its own draft", [again.out.saved_as_drafts, (await page()).told.drafts.map((d: Any) => [d.name, d.term.cents ?? 0])], [1, [["Norwood Dental", 753100], ["Quillfeather Works", 0], ["Pinecrest Labs", 250000]]]);

  const [nor, qui, pin] = (await page()).told.drafts;
  const k = await tap({ op: "keepDraft", id: nor.id });
  check("Keep: the client counts, from what was said", k.ok && k.page.clients.some((c: Any) => c.face.name === "Norwood Dental" && /\$7,531/.test(c.pays)) && k.page.told.drafts.length === 2, k.page.clients);
  const u = await tap({ op: "undo", id: k.undo });
  check("Undo: a draft again, in no number", u.ok && counted(u.page) === before && u.page.told.drafts.length === 3, counted(u.page).split(',').filter((x: string, i: number) => x !== before.split(',')[i]).slice(0, 5));
  const k2 = await tap({ op: "keepDraft", id: pin.id, set: { amount: "$2,600", until: "2027-05-31", notice: 15, start: "2026-06-01" } });
  const c2 = (await t.loadState()).money!.mem_vera.clients.find((c) => c.name === "Pinecrest Labs")!;
  is("changed in its boxes first: kept as changed", [k2.ok, c2.from, c2.terms.map((x) => [x.cents, x.until, x.notice, x.start])], [true, "app", [[260000, "2027-05-31", 15, "2026-06-01"]]]);
  const k3 = await tap({ op: "keepDraft", id: qui.id });
  check("no price yet: on the list by name, asked for its pay, and in no number", k3.ok && k3.page.needPay.some((s: Any) => s.face.name === "Quillfeather Works") && k3.page.sum.all === k2.page.sum.all, k3.say);
  check("...its company is on Merlin only now, with nobody named beside it", !cos.includes("Quillfeather") && !/mem_vera|Vera/.test(JSON.stringify(((await t.loadState()).companies ?? []).filter((c: Any) => /Quillfeather/.test(JSON.stringify(c))))));
  const had = await vera.call({ clients: [{ client: "Coppervale Health", pays_a_month: 4000 }] });
  is("on the list with the same pay: not drafted again", [had.out.saved_as_drafts, had.out.on_their_list_already], [0, ["Coppervale Health"]]);
  await vera.call({ clients: [{ client: "Coppervale Health", pays_a_month: 5000 }] });
  const cop = (await page()).told.drafts.find((d: Any) => d.name === "Coppervale Health");
  check("another price for a client they have: the row says what it would take the place of", !!cop?.replaces?.words && cop.clientId, cop);
  const off = await tap({ op: "dropDraft", id: cop.id });
  check("Remove: gone, and what they pay is as it was", off.ok && !off.page.told?.drafts.some((d: Any) => d.id === cop.id) && off.page.clients.find((c: Any) => c.face.name === "Coppervale Health").pays.includes("$4,000"));
  const kept = JSON.stringify((await t.loadState()).money);
  for (const [name, args, words] of [
    ["a field for another member", { clients: [{ client: "Kestrel Bio", member: "mem_renee" }] }, /only these fields are taken/],
    ["an email address", { clients: [{ client: "Kestrel Bio", email: "x@example.com" }] }, /only these fields are taken/],
    ["no name", { clients: [{ client: " " }] }, /send the client's name/],
    ["nobody", { clients: [] }, /one entry for each client/],
    ["twenty-one at once", { clients: Array.from({ length: 21 }, (_, i) => ({ client: `Client ${i} Works` })) }, /up to 20 clients/i],
  ] as const) {
    const x = await vera.call(args as Any);
    check(`${name}: refused, and nothing is saved`, x.isError && words.test(x.text) && JSON.stringify((await t.loadState()).money) === kept, x.text);
  }
}

/* ---------- 3: private ---------- */
{
  await vera.call({ clients: PAYS });
  const s = await t.loadState();
  check("there is a draft to look for", NAMES.test(JSON.stringify(s.money!.mem_vera.drafts)));
  for (const id of ["mem_owner", "mem_renee"]) {
    const p = await page(id);
    const a = await agent(id);
    const tried = await Store.moneyTap(tok(id), { op: "keepDraft", id: s.money!.mem_vera.drafts![0].id, today: TODAY });
    const acc = await a.call({}, "my_account");
    check(`${id}: no page or answer has it, and they can't keep it`, !p.told && !NAMES.test(JSON.stringify(p)) && !tried!.ok && !NAMES.test(acc.text));
    await a.client.close();
  }
  const admin = await t.exportState(tok("mem_owner"));
  check("not in the admin export", !!admin && !/7531|Norwood Dental.*retainer|drafts/.test(JSON.stringify(admin)));
  const { rowsIn } = await import("../lib/mcp/log");
  const log = JSON.stringify(rowsIn(s, "mem_vera"));
  check("the log of what Claude did names no client and no pay", log.includes("draft_my_clients") && !NAMES.test(log), log);
  check("no line written to the server's log names one", !NAMES.test(logged.join("\n")), logged.filter((l) => NAMES.test(l)).slice(0, 2));
  const later = Store.pageOf(await t.loadSeed(), s, (await t.memberById("mem_vera"))!, NOW + 15 * DAY) as Any;
  check("a draft nobody checked is gone after 14 days", !later.told);
}

/* ---------- 4: the switch, and the words ---------- */
{
  const { AGENT_TOOLS } = await import("../lib/mcp/agentTools");
  const { ROUTING } = await import("../lib/mcp/routing");
  const { BUILD } = await import("../lib/moneyWords");
  const tool = vera.tools.find((x) => x.name === "draft_my_clients");
  const words = [JSON.stringify(tool), BUILD.say, BUILD.line, JSON.stringify(ROUTING.draft_my_clients)].join("\n");
  check("the tool says to ask the member, to send only what they answer, and that it only drafts", /First ask the member/.test(words) && /Send only what the member answers/.test(words) && /never guess/.test(words) && /DRAFTS only/.test(words));
  check("...and never to look in memory, past chats, files, mail or a calendar", !/memor|histor|past chat|previous|earlier conversation|files?\b|document|SOW|email(?! address)|calendar|search|look (?:in|through|up)|what you (?:already )?know/i.test(words), words.match(/memor|histor|past chat|previous|files?\b|document|SOW|calendar|search|look (?:in|through|up)/i)?.[0]);
  check("no em dash", !/[—–]/.test(words));
  is("not read only, not destructive, inside Merlin alone", [tool.annotations.readOnlyHint, tool.annotations.destructiveHint, tool.annotations.openWorldHint], [false, false, false]);
  check("on Agent access with its own switch", AGENT_TOOLS.some((x) => x.tool === "draft_my_clients" && x.group === "add" && x.needs === "build"));

  const { GET } = await import("../app/api/money/build/route");
  const agentRoute = await import("../app/api/agent/route");
  const get = async (h: Any, url: string, id: string | null) => {
    const r = await h(new NextRequest(`https://post.example.com${url}`, { headers: { ...(id ? { cookie: `rn_table=${tok(id)}` } : {}), "x-forwarded-for": "198.51.100.7" } }));
    return { status: r.status, body: (await r.json()) as Any };
  };
  is("the page asks which one is connected and what waits", await get(GET, "/api/money/build", "mem_vera"), { status: 200, body: { claude: false, chatgpt: false, drafts: 3, words: "3 drafts from Claude. None of them count yet." } });
  is("signed out: nothing", (await get(GET, "/api/money/build", null)).status, 401);
  const sees = async (id: string) => {
    const a = await agent(id);
    const on = [a.tools.some((x) => x.name === "draft_my_clients"), (await get(agentRoute.GET, "/api/agent", id)).body.view.tools.some((x: Any) => x.key === "draft_my_clients"), (await get(GET, "/api/money/build", id)).status === 200];
    await a.client.close();
    return on;
  };
  is("on: the tool, its switch and the page", await sees("mem_vera"), [true, true, true]);
  delete process.env.RN_MONEY_BUILD;
  is("off: none of them", await sees("mem_vera"), [false, false, false]);
  const off = await page();
  check("...and a draft saved before is nowhere on the page", !off.told && !off.source.build && !off.start.ways.build && !(off.source.drafts as Any[]).length && !off.draftsWords);
  process.env.RN_MONEY_BUILD = "1";
  is("on again: it is still there", (await page()).told.drafts.length, 3);
  Object.assign(process.env, { RN_PIPE2: "owner", RN_MONEY: "owner", RN_BI: "owner", RN_MONEY_BUILD: "owner" });
  is("for the owner first: theirs", await sees("mem_owner"), [true, true, true]);
  is("...and no other member's", await sees("mem_vera"), [false, false, false]);
  Object.assign(process.env, { RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_MONEY_BUILD: "1" });
  await vera.client.close();
  await T.mutate((s, sd) => T.purgeMember(s, sd, "mem_vera", iso(NOW)));
  check("closing the account deletes the drafts with the rest of Money", !(await t.loadState()).money?.mem_vera && !/7531/.test(readFileSync(path.join(dir, "intel.json"), "utf8").match(/"money":\{.*?\}\}/)?.[0] ?? ""));
}
rmSync(dir, { recursive: true, force: true });
globalThis.Date = real;

/* ---------- 5: the screens ---------- */
const PORT = Number(process.env.BUILD_PORT);
if (PORT) {
  const { WORLDS, client } = await import("./moneyWorlds.mts");
  const { chromium, moneyApp } = await import("./moneyApp.mts");
  const { moneyMember } = await import("./moneyWorld.mts");
  const two = () => ({ ...WORLDS.bare(), today: TODAY, clients: [client("Coppervale Health", { cents: 400000, start: "2026-10-01", until: "2027-06-30", then: "monthly", notice: 30 })], goal: [{ from: "2026-12", cents: 1200000 }] });
  Object.assign(WORLDS, { buildone: two, buildtwo: two, buildnone: two });
  const draft = (id: string, name: string, term: object, told: object = {}) => ({ id, at: `${TODAY}T14:00:00.000Z`, from: "app", app: "Claude", name, term: { kind: "retainer", ...term }, told, rows: [], asks: [] });
  const three = [draft("sd_a", "Norwood Dental", { cents: 250000, until: "2027-03-31", notice: 30 }), draft("sd_b", "Pinecrest Labs", { cents: 150000 }, { monthly: true }), draft("sd_c", "Kestrel Bio", {})];
  const br = await chromium().launch();
  const app = await moneyApp(br, PORT, TODAY, ["buildone", "buildtwo", "buildnone"], { RN_BI: "1", RN_MONEY_BUILD: "1", RN_MONEY_SOW: "0" }, (d: string) => {
    const f = path.join(d, "intel.json");
    const s = JSON.parse(readFileSync(f, "utf8"));
    for (const k of ["buildone", "buildtwo"]) s.money[moneyMember(k)].drafts = three;
    // The first visit is over for the second member.
    (s.moneyAim ??= {})[moneyMember("buildtwo")] = { setup: { step: 3, done: true } };
    writeFileSync(f, JSON.stringify(s));
  });
  const shots = process.env.SHOTS;
  try {
    const money = async (k: string, w: number) => {
      const p = await app.open(k, w, { money: false });
      if (w > 600) await p.setViewportSize({ width: w, height: 900 });
      await p.waitForTimeout(900);
      const no = p.getByRole("button", { name: "Not now" });
      if (await no.isVisible()) await no.click();
      await p.locator('.u3-half[data-half="money"]:visible, .pn-tabs button[data-tab="money"]:visible, .bi-halves button:text-is("Money"):visible').first().click();
      await p.waitForTimeout(700);
      return p;
    };
    const shot = async (p: Any, n: string) => shots && (await p.waitForTimeout(300), await p.screenshot({ path: path.join(shots, `${n}.png`), fullPage: p.viewportSize()!.width < 600 }));
    const wide = async (p: Any, n: string) => check(`${n}: nothing wider than the page`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    for (const w of [1440, 390]) {
      const p = await money("buildnone", w);
      await p.getByRole("button", { name: "Add a client", exact: false }).first().click();
      await p.locator('[data-way="build"]').click();
      await p.getByRole("heading", { name: "Let your assistant start your list." }).waitFor();
      await p.getByText("Neither one can reach Merlin yet.").waitFor();
      check(`${w}: what to say, word for word, and both to connect`, (await p.locator(".bi-say").innerText()) === "Help me add my clients to Merlin. Ask me who pays me, how much a month, until when, and their notice. Save them as drafts." && (await p.getByRole("button", { name: "Connect Claude" }).count()) === 1 && (await p.getByRole("button", { name: "Connect ChatGPT" }).count()) === 1);
      await shot(p, `build-say-${w}`);
      await wide(p, `the words at ${w}`);
      await p.context().close();
    }
    {
      const p = await money("buildtwo", 390);
      await p.locator("[data-told]").click();
      await p.locator('[data-drafts="3"]').waitFor();
      await shot(p, "build-drafts-390");
      await wide(p, "the drafts at 390");
      await p.context().close();
    }
    const p = await money("buildtwo", 1440);
    check("Money says what waits", /3 drafts from Claude\. None of them count yet\./.test(await p.locator("[data-told]").innerText()));
    await shot(p, "build-home-1440");
    await p.locator("[data-told]").click();
    await p.locator('[data-drafts="3"]').waitFor();
    await shot(p, "build-drafts-1440");
    await wide(p, "the drafts at 1440");
    const chart = () => p.locator('[aria-label="Your next 12 months"]').innerText();
    check("the chart has none of them", !/Norwood|Pinecrest|Kestrel/.test(await chart()));
    const boxed = p.locator('[data-draft="sd_b"]');
    await boxed.locator("input").fill("$1,750");
    await boxed.getByRole("button", { name: "Keep Pinecrest Labs" }).click();
    await p.locator('[data-drafts="2"]').waitFor();
    check("a price changed in its box, then Keep: that price counts, and the rest still wait", /Pinecrest/.test(await chart()) && !/Norwood/.test(await chart()) && /\$1,750/.test(await chart()), await chart());
    await p.getByRole("button", { name: "Keep both" }).click();
    await p.locator("[data-drafts]").waitFor({ state: "detached" });
    await p.waitForTimeout(500);
    check("Keep both: both are clients, and Kestrel asks for its pay", /Norwood/.test(await chart()) && (await p.getByLabel("What Kestrel Bio pays you a month").inputValue()) === "");
    check("...said once, with one Undo", (await p.getByRole("button", { name: "Undo" }).count()) === 1 && /2 clients added\./.test(await p.locator("body").innerText()), await p.getByText("2 clients added.").evaluateAll((all: Element[]) => all.map((x) => x.outerHTML.slice(0, 160))));
    await shot(p, "build-kept-1440");
    await p.getByRole("button", { name: "Undo" }).click();
    await p.locator('[data-drafts="2"]').waitFor();
    check("Undo: both are drafts again, in no number", !/Norwood/.test(await chart()));
    await p.getByRole("button", { name: "Remove all" }).click();
    await p.locator("[data-build]").waitFor();
    check("Remove all: the way in is there again", (await p.getByRole("button", { name: "Build it for me" }).count()) === 1);
    await shot(p, "build-card-1440");
    is("nothing broke in a page or on the server", app.errors, []);
  } catch (e) {
    check("the walk", false, String((e as Error).stack).slice(0, 900));
  } finally {
    await app.stop();
    await br.close();
  }
}
console.log(`${failed ? "FAIL" : "ok"} money-build: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
