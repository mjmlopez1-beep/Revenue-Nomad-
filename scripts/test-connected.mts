/**
 * The pages connect (owner's experience audit, Dec 22, 2026): one made-up company walked through every stage, and every page
 * that names it says the same.
 *
 *   npx tsx scripts/test-connected.mts                                     the rules on the server, in process
 *   npm run build && CONNECTED_PORT=7321 npx tsx scripts/test-connected.mts  and then the pages, in Chromium at 390 and 1280
 *
 * The rules (experience-audit.md, section 4), by number:
 *   1   one status at each stage; "In your targets" only at Target
 *   2   one way in; a past holder never first while someone who decides or can introduce the member is on file
 *   3   one next step, the same words on every page
 *   8   sent means sent: copying or opening a note changes nothing, one tap marks it sent, and Undo takes it back
 *   9   every action lands: an intro ask is its own state, the introducer's answer moves the deal, a reply and a meeting are
 *       the top bell lines (named on the member's own screen only), a win leaves targets and warm paths
 *   10  every count is the length of the list it opens
 *   11  no dead ends: every open stage and an intro ask drafts a follow-up
 *   12  at 390, Back closes what was opened last and keeps the page and its scroll
 *   13  a failed pipeline read is said
 *
 * Every company, person and token is made up (scripts/homeLoopWorld.mts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import type { PipelineView, Stage } from "../lib/pipeline";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.CONNECTED_PORT ?? 0);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

const dir = mkdtempSync(path.join(tmpdir(), "rn-connected-"));
const world = path.join(dir, "world");
mkdirSync(world);
writeWorld(world);
{
  // Someone who decides, with an email on file, at the company whose follow-up is 18 days late.
  const f = path.join(world, "intel-seed.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  s.contacts.push({ id: "p_marisol", companyId: "c_lpalderssys", fields: { name: "Marisol Vega", title: "CEO", relationship: "Decision maker", email: "marisol@aldersystems.example" } });
  writeFileSync(f, JSON.stringify(s));
}
const served = path.join(dir, "served");
cpSync(world, served, { recursive: true });
Object.assign(process.env, worldEnv(world));
for (const k of WORLD_UNSET) delete process.env[k];
const realFetch = globalThis.fetch;
const DANA = "tok-loop-dana-0001";
const internal = (name: string) => [...PICKABLE, ...DEALS].find((x) => x[1] === name)![0] as string;
/** The company walked: the member knows who decides there (Lena, from their LinkedIn file), so every page draws it. */
const CO = "Juniper Grid";
/** The company an intro is asked at: Dana, a fellow fractional, works there now. */
const ASKED = "Halcyon Freight";
const WALK: Stage[] = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow"];

async function inProcess() {
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../lib/table");
  const P = await import("../lib/pipeline");
  const PA = await import("../lib/pipelineActions");
  const R = await import("../lib/company/records");
  const TP = await import("../lib/targetsPage");
  const W = await import("../lib/paths/ways");
  const M = await import("../lib/moves");
  const MO = await import("../app/post/pipeline/model");
  const DS = await import("../app/post/ui3/dealState");
  const N = await import("../lib/pipelineNote");
  const INB = await import("../lib/inbox");
  const TOOLS = await import("../lib/mcp/tools");
  const pub = T.tableInternals.pubId;
  const tok = TOK.LONG;
  const id = (name: string) => pub(internal(name));
  const act = async (a: Record<string, unknown>, who = tok) => PA.performPipeline(who, a as never);
  const view = async () => (await PA.pipelineViewFor(tok))! as PipelineView;
  const deal = async (name: string) => DS.dealOf((await view()).entries, id(name))!;
  const rec = async (name: string) => (await R.companyRecords(tok, [id(name)])).get(id(name))!;
  const saved = async () => (await TP.targetsPage(tok, { tab: "saved", tile: "all", q: "", qf: null }, 0, 200))!.targets;

  console.log("\nOne status and one next step at every stage (rules 1, 3)");
  const e0 = await deal(CO);
  for (const stage of WALK) {
    await act({ type: "pipeline.move", id: e0.id, stage });
    const d = await deal(CO);
    const r = await rec(CO);
    const word = P.STAGE_WORDS[stage];
    const list = await saved();
    const listed = list.rows.some((x) => x.id === id(CO));
    check(`${word}: the record, the deal and every page's word agree`, d.stage === stage && r.status.word === word && DS.dealWord(d) === (stage === "reach" ? "In your targets" : word), [d.stage, r.status.word, DS.dealWord(d)]);
    check(`${word}: the same next step on every page`, P.isOpen(stage) ? DS.stepWords(r, d) === r.nextStep.label && !!r.nextStep.label : r.nextStep.key === "none", [DS.stepWords(r, d), r.nextStep]);
    check(`${word}: ${P.isOpen(stage) ? "listed" : "not listed"} in Your pipeline on Companies, whose count is its list and Pipeline's board`, listed === P.isOpen(stage) && list.counts.tabs.saved === list.rows.length && list.rows.length === (await view()).entries.filter((e) => P.isOpen(e.stage)).length, [listed, list.counts.tabs.saved, list.rows.length]);
    const warm = (await W.warmView(tok)) as { rows: { id: string; warm?: unknown; src: string | null }[] };
    if (stage === "won") check("Won: gone from Warm Paths", !warm.rows.some((x) => x.id === id(CO) && x.src !== "direct"), warm.rows.find((x) => x.id === id(CO)));
  }
  await act({ type: "pipeline.move", id: e0.id, stage: "reach" });

  console.log("\nOne way in (rule 2)");
  const all = [...PICKABLE, ...DEALS].map(([c]) => pub(c as string));
  const recs = await R.companyRecords(tok, all);
  const firstOf = (s: string) => s.split(" ")[0];
  const patch = (await T.viewPatch(tok, all, { max: all.length }))!;
  for (const [name, who] of [["Northwind Labs", "Ask Priya"], ["Brightline Health", "Write to Ivo"], [CO, "Write to Lena"], [ASKED, "Ask Dana"]] as const) check(`${name}: ${who}`, recs.get(id(name))?.wayIn.button === who, recs.get(id(name))?.wayIn);
  const wrong: string[] = [];
  for (const c of patch.companies ?? []) {
    const r = recs.get(c.id);
    const mv = M.buildMove(c, { id: c.id, kinds: [], lines: [] } as never, undefined, patch.me!);
    const decides = !!M.bestBuyer(c, "Sales");
    if (decides && r?.wayIn.kind === "held") wrong.push(`record ${c.name}`);
    const past = mv.way.kind === "holder" && !!mv.way.name && !(c.engagements ?? []).some((e) => M.seatIsCurrent(e) && e.id === (mv.way as { seatId: string }).seatId);
    if (decides && past) wrong.push(`note ${c.name}`);
    const routes = (W.wayInOf(await T.loadSeed(), await T.loadState(), T.tableInternals.memberIndex(await T.loadSeed(), await T.loadState()).byId.get(ID.LONG)!, [...PICKABLE, ...DEALS].find(([x]) => pub(x as string) === c.id)![0] as string).routes);
    if (routes.length > 1 && /^Held /.test(routes[0].nodes[1]?.sub ?? "") && routes.some((x) => !/^Held /.test(x.nodes[1]?.sub ?? ""))) wrong.push(`routes ${c.name}`);
    if (r?.wayIn.kind === "write" && r.wayIn.record && mv.way.kind === "buyer" && mv.way.name && !r.wayIn.button.endsWith(firstOf(mv.way.name))) wrong.push(`two people at ${c.name}`);
  }
  check("a past holder is never first while someone who decides is on file: the record, the note and the routes", !wrong.length, wrong);

  console.log("\nSent means sent, and an intro ask is its own state (rules 8, 9)");
  let r = await act({ type: "pipeline.sent", companyId: id(CO), channel: "email", to: { name: "Lena Ortiz" }, from: "record", mark: true });
  check("Mark as sent: Sent", (await deal(CO)).stage === "sent" && r.message === "Moved to Sent.", r.message);
  await act({ type: "pipeline.unsent", id: e0.id });
  check("Undo: back at Target", (await deal(CO)).stage === "reach");
  const ask0 = await deal(ASKED);
  r = await act({ type: "pipeline.sent", companyId: id(ASKED), channel: "intro", intro: true, to: { name: "Dana Whitmade" }, from: "network", mark: true });
  let a = await deal(ASKED);
  check("an intro ask: still Target, never Sent; who was asked, when, and a day to nudge", a.stage === "reach" && a.intro?.status === "asked" && firstOf(a.intro.by) === "Dana" && !!a.intro.askedAt && a.due === P.addBusinessDays(Date.now(), 3) && DS.dealWord(a) === "Asked Dana", a);
  check("...said plainly", /^Logged\. You asked Dana, and Merlin reminds you on /.test(r.message), r.message);
  check("...the record says the same: Asked Dana today, Nudge Dana", (await rec(ASKED)).status.line === "Asked Dana today" && DS.stepWords(await rec(ASKED), a) === "Nudge Dana" && (await rec(ASKED)).nextStep.label === "Nudge Dana", await rec(ASKED));
  const listed = (await view()).intros.find((i) => i.entry === a.id && i.status === "asked");
  check("...listed in Intros with its nudge day", listed?.nudge === a.due && listed?.company === id(ASKED), listed);
  check("Undo takes the ask back", (await act({ type: "pipeline.unsent", id: a.id }), (await deal(ASKED)).intro === undefined) && !(await view()).intros.some((i) => i.company === id(ASKED)));
  const cv = await T.perform(tok, { type: "message.start", engagementId: pub("e_lphalcyoncfo"), text: "Hi Dana, could you introduce me at Halcyon Freight?" } as never, "https://post.example.com");
  await act({ type: "pipeline.intro", conversationId: cv.conversation!.id });
  a = await deal(ASKED);
  check("asked in Messages: the same state, not Sent", a.stage === "reach" && a.intro?.status === "asked" && a.id === ask0.id, a);
  await new Promise((f) => setTimeout(f, 20));
  await T.perform(DANA, { type: "message.send", conversationId: cv.conversation!.id, text: "Happy to." } as never, "https://post.example.com");
  a = await deal(ASKED);
  check("Dana writes back: the deal says so, due today, and the next step reads the answer", !!a.intro?.repliedAt && a.due === P.dayOf(Date.now()) && DS.stepWords(await rec(ASKED), a) === "Read the answer" && MO.nextOf(a, a.due!).title === "Read what Dana wrote", a);
  const bell = (await INB.inboxFor(tok))!;
  check("...and the bell: named, with one button that opens the conversation", bell.items.some((x) => x.kind === "answer" && x.line === "Dana Whitmade answered your intro ask at Halcyon Freight" && x.act === "Read the answer" && x.conversation === cv.conversation!.id), bell.items.slice(0, 3));

  console.log("\nA reply and a meeting are said on the member's own screen only (rule 9)");
  const nd = [internal("Porthaven Soft"), internal("Quarry Analytics")];
  await T.tableInternals.mutate((s) => {
    const now = Date.now();
    const n = ((s.network ??= {})[ID.LONG] = { google: { email: "x@example.com", status: "ok", at: new Date(now).toISOString() }, gmail: { token: "x", scopes: [], email: "x@example.com", status: "ok", connectedAt: new Date(now).toISOString() } } as never) as Record<string, unknown>;
    n.gm = { at: new Date(now).toISOString(), companies: { [nd[0]]: { domain: "porthaven.example", people: [{ key: "k", name: "Zed Googlemade", sent: 1, src: ["gmail"] }], outAt: new Date(now - 9 * 86_400_000).toISOString(), outFirstAt: new Date(now - 9 * 86_400_000).toISOString(), inAt: new Date(now - 60_000).toISOString() } } };
    n.cal = { at: new Date(now).toISOString(), companies: { [nd[1]]: { domain: "quarry.example", people: [], meetings: 1, last: new Date(now - 3 * 3_600_000).toISOString().slice(0, 10), months: [] } } };
    for (const e of s.pipeline![ID.LONG].entries) if (e.companyId === nd[0]) e.to = { name: "Zed Googlemade", role: "CEO", google: true };
    for (const e of s.pipeline![ID.LONG].entries) if (e.companyId === nd[1]) e.dates.sent = new Date(now - 9 * 86_400_000).toISOString();
  });
  const b2 = (await INB.inboxFor(tok))!;
  const reply = b2.items.find((x) => x.kind === "reply");
  check("the reply is a bell line, named, with one button", reply?.line === "Zed Googlemade wrote back from Porthaven Soft" && reply.act === "Open the deal", b2.items.slice(0, 4));
  check("the meeting is a bell line", b2.items.some((x) => x.kind === "meeting" && /Quarry Analytics is on your calendar$/.test(x.line)), b2.items.slice(0, 4));
  const kept = JSON.stringify((await T.loadState()).inbox?.[ID.LONG] ?? []);
  check("what is kept names nobody and no company", !/Zed|Porthaven|Quarry|Dana|Halcyon/.test(kept), kept);
  const conn = JSON.stringify(await TOOLS.myPipeline({ member: { id: ID.LONG, token: tok }, origin: "https://post.example.com" } as never));
  const due = JSON.stringify(await PA.dueFollowUpsFor(ID.LONG, Date.now() + 30 * 86_400_000, "merlin").then((xs) => xs.map((x) => [x.title, x.line])));
  check("the connector and the email never name someone from the member's Google account", !/Zed/.test(conn) && !/Zed/.test(due), [conn.match(/.{40}Zed.{40}/)?.[0], due.match(/.{40}Zed.{40}/)?.[0]]);

  console.log("\nNo dead ends (rule 11)");
  for (const [stage, channel] of [["sent", "email"], ["sent", "linkedin"], ["sent", "intro"], ["replied", "email"], ["meeting", "email"], ["proposal", "email"]] as const) {
    const n = N.draftFollowUp({ to: "Mina Cho", company: CO, stage, channel, days: 18, follow: 1, me: { first: "Jordan", name: "Jordan Loopmade", fn: "Sales" }, nudge: true });
    check(`a late ${stage} deal (${channel}) gets a short draft that claims nothing new`, !n.gate && n.body.length > 60 && n.body.split(/\s+/).length < 90 && !/since my note|raised|hiring|\u2014/i.test(n.body), n);
  }
  check("the follow-up sheet asks for it every time", /nudge = true/.test(src("app/post/FollowUpSheet.tsx")));

  console.log("\nCounts are their lists (rule 10)");
  const t0 = (await TP.targetsPage(tok, { tab: "all", tile: "ideal", q: "", qf: null }, 0, 200))!.targets;
  check("'fit every part' is never above 'match most'", (t0.counts.fit ?? 0) <= (t0.counts.ideal ?? 0) && t0.counts.ideal === t0.rows.length, t0.counts);

  console.log("\nIn the source");
  check("no sheet records anything on copy or open (rule 8)", !/onUsed=\{(sent|\(\) => void pipelineAct)/.test(["MoveNote", "Moves", "FollowUpSheet", "hiring/HiringNow", "people/People", "seatsPage/SeatsData", "workbench/CompaniesWorkbench", "crystal/CrystalBall", "ui3/PersonCard", "ui3/Network", "ui3/Warm", "ui3/HomeMoves", "network/Paths"].map((f) => src(`app/post/${f}.tsx`)).join("\n")));
  check("no signature count while Contracts is not open to the member", /\{!paperSoon\(\) && <div className="pl-metric sub">/.test(src("app/post/ui3/work/pipeline/PipelinePage.tsx")));
}

async function inBrowser() {
  let pw: typeof import("playwright") | null = null;
  try {
    pw = createRequire(path.join(ROOT, "package.json"))("playwright");
  } catch {}
  if (!pw)
    try {
      const { execSync } = await import("node:child_process");
      pw = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    } catch {}
  if (!PORT || !pw || !existsSync(path.join(ROOT, ".next", "BUILD_ID"))) return console.log("  (the pages: skipped, needs CONNECTED_PORT, Playwright and npm run build)");
  const BASE = `http://localhost:${PORT}`;
  const env = { ...process.env, ...worldEnv(served, BASE) } as NodeJS.ProcessEnv;
  for (const k of WORLD_UNSET) delete env[k];
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
  const br = await pw.chromium.launch();
  const api = async (a: object, token: string = TOK.LONG) => (await realFetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: `rn_table=${token}` }, body: JSON.stringify({ action: a }) })).json() as Promise<Record<string, any>>;
  const pipe = async () => (await realFetch(`${BASE}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${TOK.LONG}` } })).json() as Promise<PipelineView>;
  const at = async (name: string) => (await pipe()).entries.find((e) => e.name === name)!;
  try {
    let up = false;
    for (let k = 0; k < 240 && !up; k++) {
      up = await realFetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    check("the server is up on made-up data", up);
    for (const [w, h] of [[1280, 900], [390, 844]] as const) {
      const ph = w < 500;
      // Merlin counts a member's reads by the minute (lib/usageGuard.ts), and this walk opens pages far faster than a person: the second width starts on a fresh minute.
      if (ph) await new Promise((f) => setTimeout(f, 61_000));
      console.log(`\nThe pages at ${w}`);
      const ctx = await br.newContext({ viewport: { width: w, height: h }, timezoneId: "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
      await ctx.addCookies([{ name: "rn_table", value: TOK.LONG, url: BASE }]);
      // Nothing leaves this machine: a mail window the page opens is closed unread.
      await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:"), (r) => r.abort());
      const pg = await ctx.newPage();
      pg.setDefaultTimeout(30_000);
      const go = (u: string) => pg.goto(`${BASE}${u}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      const sees = (sel: string, words: string) =>
        pg.waitForFunction(([s, t]) => [...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length > 0 && e.innerText.replace(/\s+/g, " ").includes(t)), [sel, words] as const, { timeout: 30_000 }).then(() => true, () => false);
      const said = (sel: string) => pg.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length > 0).map((e) => e.innerText.replace(/\s+/g, " ").slice(0, 200)).slice(0, 4), sel);
      const deal = await at(CO);
      const cid = deal.company;
      const WORD: Partial<Record<Stage, string>> = { reach: "In your targets", sent: "Sent", replied: "Replied", meeting: "Meeting", proposal: "Proposal", won: "Won" };
      const STEP: Partial<Record<Stage, string>> = { reach: "Write to Lena", sent: "Follow up", replied: "Write back", meeting: "Follow up", proposal: "Follow up", won: "Open the deal" };
      const toStage = async (s: Stage) => void ((await at(CO)).stage !== s && (await api({ type: "pipeline.move", id: deal.id, stage: s })));
      for (const s of (ph ? ["sent", "won"] : ["reach", "sent", "replied", "meeting", "proposal", "won"]) as Stage[]) {
        await toStage(s);
        await go(`/?c=${cid}`);
        // The one top card (owner, Dec 22, 2026): the stage it stands at, and its one button. Its bar says Target; Won's step is the terms.
        const page = (await sees('.cop-top .cop-stages [aria-current="step"]', s === "reach" ? "Target" : WORD[s]!)) && (await sees(".cop-top [data-co-go]", s === "won" ? "Add the terms" : STEP[s]!));
        check(`${WORD[s]}: the company page prints it, with its one next step`, page, await said(".cop-top"));
        await go("/?p=table");
        await pg.locator('[data-tab="saved"]').click();
        if (s === "won") check("Won: not in Your pipeline on Companies", (await sees("[data-row]", ASKED)) && !(await pg.locator(`[data-row="${cid}"]`).count()));
        else check(`${WORD[s]}: Companies prints it`, await sees(`[data-row="${cid}"]`, ph && s !== "reach" ? (s === "sent" ? "Follow up" : WORD[s]!) : WORD[s]!), await said(`[data-row="${cid}"]`));
        await go("/?p=warm");
        if (s === "won") check("Won: not on Warm Paths", (await sees("[data-path-row]", "Northwind Labs")) && !(await pg.locator(`[data-path-row][data-co="${cid}"]`).count()));
        else check(`${WORD[s]}: Warm Paths ${s === "reach" ? "offers the first note" : "says where it stands, never a first note"}`, await sees(`[data-path-row][data-co="${cid}"]`, STEP[s]!) && (s === "reach" || (await sees(`[data-path-row][data-co="${cid}"]`, WORD[s]!))), await said(`[data-path-row][data-co="${cid}"]`));
      }
      await toStage("reach");

      // Rule 8: copy, and the stage stays; one tap marks it sent; Undo takes it back.
      // With the route refused (a busy minute): the note still opens, to the same person.
      await pg.route("**/api/paths?way=*", (r) => r.fulfill({ status: 429, contentType: "application/json", body: '{"error":"Give it a minute."}' }));
      await go(`/?c=${cid}`);
      await sees(".cop-top", STEP.reach!);
      await pg.locator(".cop-top [data-co-go]").click();
      check("the way in didn't load: the note still opens, to the person named", await sees(".mn-sheet", "A note to Lena"), [await said(".mn-sheet"), await said(".toast")]);
      await pg.unroute("**/api/paths?way=*");
      await go(`/?c=${cid}`);
      await sees(".cop-top", STEP.reach!);
      await pg.locator(".cop-top [data-co-go]").click();
      const copyBtn = pg.locator(".mn-sheet, .wp-ask").getByRole("button", { name: "Copy note" }).first();
      await copyBtn.click();
      check("copying asks Did you send it?", await sees(".toast", "Did you send it?"), await said(".toast"));
      check("...and the stage stays Target", (await at(CO)).stage === "reach");
      await pg.locator(".toast-btn", { hasText: "Mark as sent" }).click();
      check("one tap: Sent, with Undo", (await sees(".toast", "Moved to Sent.")) && (await at(CO)).stage === "sent", await said(".toast"));
      await pg.locator(".toast-btn", { hasText: "Undo" }).click();
      await pg.waitForTimeout(800);
      check("Undo: Target again", (await at(CO)).stage === "reach");

      // The same on the ask sheet, which sits higher than a note's: the question is above it, where a tap reaches it.
      const calHome = (await (await realFetch(`${BASE}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${TOK.CAL}` } })).json()) as PipelineView;
      const ctx2 = await br.newContext({ viewport: { width: w, height: h }, timezoneId: "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
      await ctx2.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
      await ctx2.addCookies([{ name: "rn_table", value: TOK.CAL, url: BASE }]);
      await ctx2.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:"), (r) => r.abort());
      const p2 = await ctx2.newPage();
      p2.setDefaultTimeout(30_000);
      await p2.goto(`${BASE}/?c=${calHome.entries.find((e) => e.name === ASKED)!.company}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await p2.locator(".cop-top [data-co-go]", { hasText: "Ask Dana" }).waitFor();
      await p2.locator(".cop-top [data-co-go]").click();
      await p2.locator(".wp-ask").getByRole("button", { name: "Copy note" }).click();
      check("the ask sheet: Mark as sent can be tapped", await p2.locator(".toast-btn", { hasText: "Mark as sent" }).click({ timeout: 8000 }).then(() => true, () => false));
      check("...and the ask sheet closes, never turning into a nudge", await p2.locator(".mn-sheet, .wp-ask").first().waitFor({ state: "detached", timeout: 15_000 }).then(() => true, () => false));
      await p2.locator(".toast-btn", { hasText: "Undo" }).click();
      check("...and Undo there brings Ask Dana back", await p2.locator(".cop-top [data-co-go]", { hasText: "Ask Dana" }).waitFor({ timeout: 15_000 }).then(() => true, () => false));
      await ctx2.close();

      // Rule 9: an ask is "Asked Dana" on every page, and is never drafted again.
      const h0 = await at(ASKED);
      await go(`/?c=${h0.company}`);
      await sees(".cop-top", "Ask Dana");
      await pg.locator(".cop-top [data-co-go]").click();
      await pg.locator(".mn-sheet, .wp-ask").getByRole("button", { name: "Copy note" }).first().click();
      await sees(".toast", "Did you send it?");
      check("the ask copied: still not asked", (await at(ASKED)).intro?.status !== "asked");
      await pg.locator(".toast-btn", { hasText: "Mark as sent" }).click();
      check("...and the sheet closes, never turning into a nudge", await pg.locator(".mn-sheet, .wp-ask").first().waitFor({ state: "detached", timeout: 15_000 }).then(() => true, () => false), await said(".mn-sheet, .wp-ask"));
      check("the ask sent: Asked Dana, on the company page at once", await sees(".cop-top", "You asked Dana"), [await said(".cop-top"), await said(".toast")]);
      const h1 = await at(ASKED);
      check("...at Target, never Sent, with a nudge day", h1.stage === "reach" && h1.intro?.status === "asked" && !!h1.due, h1);
      await pg.keyboard.press("Escape");
      await go("/?p=pipeline");
      check("...on the deal's card", await sees(`[data-deal="${h1.id}"]`, "Nudge Dana"), await said(`[data-deal="${h1.id}"]`));
      await pg.getByRole("tab", { name: /^Intros/ }).click();
      check("...and in Intros, with the day to nudge", (await sees(".pl-intros", `at ${ASKED}`)) && (await sees(".pl-intros", "Nudge them")), await said(".pl-intros"));
      await pg.getByRole("tab", { name: /^Board/ }).click();
      const intro = h1.intro!.id;

      // Rules 9 and 11: the late follow-up opens a draft.
      const late = await at("Alder Systems");
      if (ph) await pg.locator(".pl-ph-stages button", { hasText: "Sent" }).click();
      await pg.locator(`[data-deal="${late.id}"]`).click();
      await pg.getByRole("button", { name: "Draft a follow-up" }).click();
      const body = await pg.locator("#fu-body").inputValue();
      check("a deal 18 days late opens a short, polite draft", body.length > 60 && !/Nothing new/.test(await pg.locator(".mn-sheet").innerText()), body);
      check("...with the email on file at its normal price, never No email alone", await sees(".mn-sheet", "1 credit"), await said(".mn-sheet .ne"));

      // Rule 12: Back closes the last thing opened, one at a time, on the same page.
      await pg.goBack();
      await pg.locator("#fu-body").waitFor({ state: "detached" });
      check("Back closes the follow-up and keeps the deal", (await pg.locator(".pl3-side").count()) === 1 && /p=pipeline/.test(pg.url()), pg.url());
      await pg.goBack();
      await pg.locator(".pl3-side").waitFor({ state: "detached" });
      check("Back again closes the deal and keeps Pipeline", /p=pipeline/.test(pg.url()), pg.url());
      if (ph) {
        await go("/?v=hiring");
        const roles = pg.locator("[data-hire-row], .hn2-row, .hn2-card");
        await sees("main", "Fractional CRO");
        await pg.getByText("Fractional CRO", { exact: true }).first().scrollIntoViewIfNeeded();
        const top = () => pg.evaluate(() => Math.max(window.scrollY, ...[...document.querySelectorAll("*")].slice(0, 400).map((e) => e.scrollTop)));
        const y = await top();
        await pg.getByText("Fractional CRO", { exact: true }).first().click();
        await pg.locator("[data-hire-drawer]").waitFor();
        await pg.waitForTimeout(300);
        await pg.goBack();
        await pg.locator("[data-hire-drawer]").waitFor({ state: "detached" });
        check("a role on Hiring now: Back keeps the page and its scroll", /v=hiring|p=hiring/.test(pg.url()) && Math.abs((await top()) - y) < 4, [pg.url(), y, await top(), await roles.count()]);
      }

      // The ask is put away, so the next width starts from the same place.
      await api({ type: "pipeline.introMark", id: intro, status: "declined" });

      // Rule 13: the pipeline read fails, and Home says so.
      await pg.route("**/api/table?pipeline=1*", (r) => r.abort());
      await go("/");
      check("Home says the pipeline didn't load, with Try again", await sees("[data-pipeline-down]", "Your pipeline didn't load."), await said("[data-pipeline-down]"));
      await pg.unroute("**/api/table?pipeline=1*");
      await pg.locator("[data-pipeline-down] button").click().catch(() => {});
      await pg.locator("[data-pipeline-down]").waitFor({ state: "detached" }).catch(() => {});
      check("Try again brings it back", (await pg.locator("[data-pipeline-down]").count()) === 0);

      await go("/?p=notifications");
      check("Notifications opens the notification switches", (await sees("main", "Notifications")) && (await pg.waitForURL(/p=settings&sec=notif/, { timeout: 20_000 }).then(() => true, () => false)), pg.url());
      await ctx.close();
    }
  } finally {
    await br.close();
    server.kill();
  }
}

try {
  await inProcess();
  globalThis.fetch = realFetch;
  await inBrowser();
} catch (e) {
  failed++;
  console.log(`FAIL the run threw: ${(e as Error).stack}`);
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
