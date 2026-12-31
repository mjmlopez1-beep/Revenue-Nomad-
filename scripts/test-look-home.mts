/**
 * Visitors on Home (RN_LOOK_HOME, off): the card between Today and Your targets, the lead above everything, the posts about a member's
 * public pages and the lead's email. On Home's made-up world (scripts/homeLoopWorld.mts) and a real Postgres:
 *
 *   1. which card shows and what it says, as plain facts;
 *   2. the server: visits counted by day, the member's own left out, what was read, one post when the visitor left, a lead told once;
 *      with the switch off nothing new is kept, sent or answered;
 *   3. a built server and a browser at 1440 and 390: every state, its buttons, and Today's shorter rows.
 *
 *   RN_TEST_DATABASE_URL=postgres://… npm run build && npx tsx scripts/test-look-home.mts     SHOTS=<folder> keeps a picture of each state
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { everyone, joinedWith113, joinedWith18 } from "./policyOn.mts";
import { oneDay } from "./oneDay.mjs";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so Visitors on Home is not tested here.");
  console.log("0 passed, 0 failed: NOTHING WAS TESTED");
  process.exit(process.env.CI ? 1 : 0);
}
await oneDay(4);
const ROOT = path.join(import.meta.dirname, "..");
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1500)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const DAY = 86_400_000;
const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

const dir = mkdtempSync(path.join(tmpdir(), "rn-look-home-"));
writeWorld(dir);
const file = (f: string) => path.join(dir, f);
// The two companies in this suite's pictures have names from our made-up list; the shared world's other suites keep theirs.
for (const f of ["intel-seed.json", "intel.json"])
  writeFileSync(file(f), readFileSync(file(f), "utf8").replaceAll("Northwind Labs", "Birchwell Software").replaceAll("northwindlabs.", "birchwellsoftware.").replaceAll("Brightline Health", "Alderbrook Labs").replaceAll("brightlinehealth.", "alderbrooklabs."));
{
  const seed = JSON.parse(readFileSync(file("intel-seed.json"), "utf8"));
  // An address at example.com is a test account, and Merlin looks for no visitors of those.
  for (const m of seed.members) m.email = m.email.replace("@example.com", "@merlin-people-made-up.co");
  writeFileSync(file("intel-seed.json"), JSON.stringify(seed));
  const s = JSON.parse(readFileSync(file("intel.json"), "utf8"));
  s.flags = { ...s.flags, siteHeard: true };
  s.integrations = { members: { [ID.NEW]: { slack: { kind: "slack", url: "https://hooks.slack.com/services/T000/B000/madeup", addedAt: iso(Date.now() - 5 * DAY), user: "U0MADEUP1" } } }, stats: { sent: {}, failed: 0, connects: 1, removes: 0 } };
  const study = (id: string, clientName: string, more: object = {}) => ({ id, status: "ready", clientNamed: true, clientName, clientLabel: "A software company", hours: "20", size: "", revenue: "", motion: "", industry: "", soldTo: "", problems: [], workType: [], outcomes: [], workedWith: [], answers: { problem: "The founders were still running every single sales call themselves.", did: "Hired two account executives and wrote the first sales playbook." }, title: `${clientName} sells without its founders`, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-12", createdAt: iso(Date.now() - 9 * DAY), updatedAt: iso(Date.now() - 9 * DAY), ...more });
  s.evidence = { [ID.NEW]: [study("ev_lark", "Larkfield Energy"), study("ev_copper", "Coppervale Health"), study("ev_hidden", "Harborline Data", { clientNamed: false })] };
  s.proof = {
    by: {
      [ID.NEW]: {
        slug: "avery-loopmade", home: { on: true }, pages: ["ev_lark", "ev_copper", "ev_hidden"].map((caseId) => ({ caseId, on: true })),
        leads: [],
      },
    },
  };
  s.caseShare = {
    [ID.NEW]: [{ id: "sl_renee", token: "x".repeat(32), caseId: "ev_lark", to: { name: "Renee Oduya", company: "Coppervale Health", email: "renee@coppervale.example" }, hideClient: false, on: true, createdAt: iso(Date.now() - 7 * DAY), secs: 120, reached: [], opens: [{ at: iso(Date.now() - 10 * MIN), r: 0 }], readers: [{ k: "r0", first: iso(Date.now() - 10 * MIN), last: iso(Date.now() - 5 * MIN), beat: iso(Date.now() - 5 * MIN) }] }],
  };
  joinedWith18(s, everyone(seed, s));
  // Google Drive is for whom Privacy 1.13 covers (lib/gdrive/who.ts).
  joinedWith113(s, [ID.NEW, ID.DAY1]);
  writeFileSync(file("intel.json"), JSON.stringify(s));
}
const DB = `rn_look_home_${process.pid}`;
const adminDb = new pg.Client({ connectionString: BASE });
await adminDb.connect().catch((e: Error) => {
  // The rest needs it: said as a result, never only as a stack.
  console.log(`FAIL the Postgres at RN_TEST_DATABASE_URL answers\n     got ${e.message || (e as NodeJS.ErrnoException).code}\n0 passed, 1 failed`);
  process.exit(1);
});
// One to three minutes: a reader who stops it early still sees how far it came.
console.log("Visitors on Home: about 110 checks, 1 to 3 minutes, with a built server on the way");
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
await adminDb.query(`CREATE DATABASE ${DB}`);
const url = (() => { const u = new URL(BASE); u.pathname = `/${DB}`; return u.toString(); })();
const db = new pg.Pool({ connectionString: url, max: 3 });
const rows = async (q: string, v: unknown[] = []) => (await db.query(q, v)).rows as Any[];
const children: ChildProcess[] = [];
const outer: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_|FIRECRAWL)/.test(k)) outer[k] = v;
const PORT = Number(process.env.LOOK_HOME_PORT ?? 7562);
for (const k of Object.keys(process.env)) if (!(k in outer)) delete process.env[k];
for (const k of WORLD_UNSET) delete process.env[k];
const LOOK = { RN_JOBS: "0", RN_UI2: "on", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_VISITORS_POLICY: "draft", RN_LOOK2: "1", RN_LOOK_HOME: "1", RN_CASES: "1", RN_CASE_PAGES: "1", RN_GDRIVE: "1" };
Object.assign(process.env, worldEnv(dir, "https://merlin.example.com"), LOOK, { DATABASE_URL: url, RESEND_API_KEY: "made-up", RN_EMAIL_FROM: "Merlin <hello@merlin.example.com>" });

const realFetch = globalThis.fetch;
const slack: Any[] = [];
const mails: Any[] = [];
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (String(u) === "https://api.resend.com/emails") return mails.push(body), Response.json({ id: "x" });
  if (!String(u).startsWith("https://hooks.slack.com/")) throw new Error(`nothing else may leave: ${String(u)}`);
  slack.push(body);
  return new Response("ok");
}) as typeof fetch;

try {
  const t = await import("../lib/table");
  const S = await import("../lib/visitors/store");
  const R = await import("../lib/visitors/read");
  const H = await import("../lib/visitors/home");
  const A = await import("../lib/visitors/asks");
  const SL = await import("../app/post/ui3/look2/slot");
  const SA = await import("../app/post/stepAsks");
  const RM = await import("../app/post/recipientModel");
  const J = await import("../app/post/journey");
  const W = await import("../lib/visitors/words");
  const P = await import("../lib/visitors/proofVisits");
  const T = await import("../lib/visitors/tell");
  const L = await import("../lib/visitors/lead");
  const { slackBody } = await import("../lib/notify/format");
  const { useSources } = await import("../lib/visitors/sources");
  const { dayOf } = await import("../lib/visitors/core");
  const now = Date.now();
  const today = dayOf(now);

  /* ---------- 1. which card, and its words ---------- */
  {
    const row = (key: string, days: [number, string[]][], more: object = {}): Any => ({ key, id: key, name: key, website: `${key}.example`, locked: false, shut: false, client: null, about: {}, days: days.map(([d, pages]) => ({ day: dayOf(now, d), pages })), latest: dayOf(now, days[0][0]), dayCount: days.filter(([d]) => d < 7).length, back: false, ...more });
    const x = (more: object = {}): Any => ({ rows: [], only: false, studies: ["A"], proofOn: false, proofReady: true, sites: true, websites: [], ready: false, visits: { site: 0, profile: 0, proof: 0 }, link: null, name: "Vera Tran", away: {}, ...more });
    const cardOf = (i: Any, ms: number): Any => H.newsOf(i, ms) ?? H.offerOf(i, ms);
    const is = (more: object = {}) => cardOf(x(more), now)?.is ?? null;
    const site = { website: "quillfern.example", on: true, heard: today, settled: true };
    check("a company that looked comes before every offer", is({ rows: [row("a", [[0, ["home"]]])], websites: [] }) === "company");
    check("then the Proof page, the rest of the website, and the website, in that order", is() === "proof" && is({ proofOn: true }) === "rest" && is({ studies: [] }) === "site" && is({ proofReady: false }) === "site");
    check("a website that sent nothing for 14 days is said, and one heard 13 days ago is not", is({ websites: [{ ...site, heard: dayOf(now, 14) }], studies: [] }) === "silent" && is({ websites: [{ ...site, heard: dayOf(now, 13) }], studies: [] }) === null);
    check("visits from nobody Merlin could name are said, and none at all is no card", is({ websites: [site], studies: [], visits: { site: 4, profile: 0, proof: 0 } }) === "quiet" && is({ websites: [site], studies: [] }) === null);
    const late = Date.parse("2026-03-10T02:00:00Z"), at = (away: object, nowMs: number, more: object = {}) => cardOf(x({ away, ...more }), nowMs)?.is ?? null;
    const no = { proof: iso(late) };
    check("Not now is for good: nothing else that day, the next one the day after, the same one never", at(no, late + 60_000) === null && at(no, late + DAY) === "site" && at(no, late + 400 * DAY) === "site" && at({ proof: iso(late), site: iso(late + DAY) }, late + 400 * DAY) === null);
    check("the day after is the member's own day, never the server's", at(no, late + 90 * MIN, { zone: "America/Los_Angeles" }) === null && at(no, late + 6 * 60 * MIN, { zone: "America/Los_Angeles" }) === "site" && at(no, late + 6 * 60 * MIN) === null);
    const quietSince = (heard: string, said: number) => is({ websites: [{ ...site, heard }], studies: [], away: { silent: iso(said) } });
    check("a website put away while silent stays away, and one heard again since is said the next time", quietSince(dayOf(now, 20), now - 3 * DAY) === null && quietSince(dayOf(now, 15), now - 30 * DAY) === "silent");
    const best = (rs: Any[]) => (cardOf(x({ rows: rs }), now) as Any).row.key;
    check("a company that fits goes before one that read the pricing, which goes before the most days", best([row("days", [[0, ["home"]], [1, ["home"]], [2, ["home"]]]), row("price", [[1, ["pricing"]]]), row("fits", [[5, ["about"]]], { fits: true })]) === "fits" && best([row("days", [[0, ["home"]], [1, ["home"]]]), row("price", [[1, ["pricing"]]])]) === "price");
    const says = (days: [number, string[]][]) => W.homeWords(row("a", days), today);
    check("the insight counts days, and names the day when there is one", says([[0, ["pricing"]], [3, ["pricing"]]]) === "read your pricing on 2 days this week." && says([[0, ["home"]]]) === "looked at you today." && says([[1, ["proof"]]]) === "read your Proof page yesterday." && says([[2, ["case"]]]).startsWith("read your case study on "), [says([[0, ["pricing"]], [3, ["pricing"]]]), says([[0, ["home"]]]), says([[1, ["proof"]]]), says([[2, ["case"]]])]);
    check("time read is said in whole minutes or seconds", W.howLong(180) === "3 minutes" && W.howLong(60) === "1 minute" && W.howLong(50) === "50 seconds" && W.howLong(1) === "1 second");
    // One place, one card: news of the day, then the next step, then an offer, then older news.
    const news = (d: number): Any => ({ is: "company", row: row("a", [[d, ["home"]]]) }), offer: Any = { is: "site" }, step: Any = { key: "network" }, since = dayOf(now, 1);
    const slot = (more: object) => { const v = SL.slotOf({ news: null, offer: null, step: null, since, ...more }) as Any; return v && (["step", "drive", "names"].includes(v.is) ? v.is : v.card.is); };
    check("a company that looked today or yesterday, or a website gone quiet, goes before the next step", slot({ news: news(0), step, offer }) === "company" && slot({ news: news(1), step }) === "company" && slot({ news: { is: "silent" }, step, offer }) === "silent");
    check("an older one waits: the next step first, then the offer, and it has the place when nothing is asked", slot({ news: news(3), step, drive: true, offer }) === "step" && slot({ news: news(3), drive: true, offer }) === "drive" && slot({ news: news(3), offer }) === "site" && slot({ news: news(3) }) === "company" && slot({}) === null);
    check("the question about names is asked first, once, and only news of the day goes before it", slot({ news: news(3), names: true, step, drive: true, offer }) === "names" && slot({ news: news(0), names: true, step }) === "company");
    check("yesterday is by the visits' own days, never UTC: at 8 in the evening in New York it is still today's visit", dayOf(Date.parse("2026-12-30T01:00:00Z")) === "2026-12-29" && /since: dayBefore\(news\?\.today\)/.test(readFileSync(`${ROOT}/app/post/ui3/look2/useSlot.ts`, "utf8")));
    const path = (over: object = {}, live: object = {}, off: string[] = [], quiet = false) => { const asks = { off, quiet }; const j = J.journeySteps({ added: 0, started: { note: false, network: false, filesOn: true, ...over }, asks } as Any, new Set(), live as Any, now); return SA.nextAsk(j, asks)?.key ?? null; };
    check("the steps come in the path's order, and one put away gives its turn to the next", path() === "slack" && path({}, {}, ["slack"]) === "network" && path({}, {}, ["slack", "network", "invite", "explore"]) === "pipeline");
    check("the email, the note and the send wait for a company in the pipeline, and each for the one before it", path({}, {}, ["slack", "network", "invite", "explore", "pipeline"]) === null && path({}, { targets: 1 }) === "unlock" && path({}, { targets: 1, mail: true }) === "draft" && path({ drafted: true }, { targets: 1, mail: true }) === "sent" && path({}, { targets: 1 }, ["unlock"]) === "slack" && path({ slack: "slack", network: true, invite: true, explored: true }, { targets: 1 }, ["unlock"]) === null);
    const steps = (over: object, live: object = {}, asks: object | null = { off: [], quiet: false }) => J.journeySteps({ added: 0, started: { note: false, network: false, pipeline: true, ...over }, asks } as Any, new Set(), { targets: 1, ...live } as Any, now);
    const isDone = (j: Any, k: string) => j.steps.find((q: Any) => q.key === k).done;
    check("an email the member has where they write next, or a note already out, needs no unlock; one opened or found elsewhere does", isDone(steps({}, { mail: true }), "unlock") && !isDone(steps({ emailFound: true }), "unlock") && !isDone(J.journeySteps({ added: 0, contactsUnlocked: 2, started: { note: false, network: false, pipeline: true }, asks: { off: [], quiet: false } } as Any, new Set(), { targets: 1, mail: false } as Any, now), "unlock") && isDone(steps({ sent: true }), "unlock") && isDone(steps({}, { sent: 1 }), "unlock") && !isDone(steps({}), "unlock"));
    check("a note written in the old order stays done, and the email is next", isDone(steps({ drafted: true }), "draft") && steps({ drafted: true }).next?.key === "unlock");
    check("while who they know is read the email step says so, and asks nothing", !!SA.nextAsk(steps({}, { mail: null }), { off: [], quiet: false })?.finding && !SA.nextAsk(steps({}), { off: [], quiet: false })?.finding);
    check("the switch off keeps today's order and today's rule", steps({}, {}, null).next?.key === "draft" && !isDone(steps({ sent: true }, { mail: true }, null), "unlock"));
    const own: Any = { company: "c1", email: "dana@birchwell.example" }, rec = (cell: object): Any => [{ p: { id: "p1", cells: { email: cell } } }];
    check("the email counts from their own contact there or one open to them, never a locked one or one elsewhere", RM.mailAt("c1", null, [own]) && RM.mailAt("c1", rec({ s: "value", v: "dana@birchwell.example" }), null) && RM.mailAt("c1", rec({ s: "empty" }), null, (id) => (id === "p1" ? "dana@birchwell.example" : null)) && !RM.mailAt("c1", rec({ s: "locked" }), [{ ...own, company: "c2" }, { ...own, away: true }, { ...own, email: null }]));
    const deal = (company: string, stage = "reach") => ({ company, stage });
    check("the company they write to next: Day 1's own, else the first open deal on the page, never a closed one", RM.nextCompany("c9", [deal("c1")], () => true) === "c9" && RM.nextCompany("c9", [deal("c0", "lost"), deal("c2"), deal("c1")], (id) => !["c9", "c2"].includes(id)) === "c1" && RM.nextCompany(null, [deal("c1", "won")], () => true) === null);
    check("a day with a Not now asks for nothing more", path({}, {}, ["slack"], true) === null && A.asksOf({ slack: iso(now) }, now).quiet && !A.asksOf({ slack: iso(now - 2 * DAY) }, now).quiet);
    const setup = (more: object, live: object = {}) => J.journeySteps({ added: 0, setupLater: true, asks: { off: [], quiet: false }, started: { note: false, network: false }, ...more } as Any, new Set(), live as Any, now);
    check("set-up's three screens each have their own card, by where the member left it", setup({}).next?.key === "start" && setup({ draft: { step: 1 } }).next?.key === "work" && setup({ draft: { step: 1 } }, { setupAt: "review" }).next?.key === "check" && SA.nextAsk(setup({}), { off: ["setup"], quiet: false })?.key === "slack");
    check("See all steps has the cards' words, and today's words while the switch is off", setup({}).steps.map((q: Any) => q.label).join() === Object.entries(SA.STEP_ASK).filter(([k]) => k !== "enrich").map(([, q]: Any) => q.head).join() && // Share one fact is only on the path after the shorter set-up (test-setup3)
       J.journeySteps({ added: 0 } as Any).steps.find((q) => q.key === "sent")!.label === "Email sent to the decision maker");
    check("the email's line is the price the member pays", SA.emailLine(undefined) === "The email costs 3 credits." && SA.emailLine(3) === "Your first 3 are free at companies Merlin picks." && SA.emailLine(1) === "1 free email left at companies Merlin picks.");
    const shorts = Object.values(SA.STEP_ASK) as Any[];
    check("every step card is one headline, one line of 12 words or fewer and a button of 2 to 4 words", shorts.length === 12 && shorts.every((q) => q.line.split(" ").length <= 12 && q.go.split(" ").length <= 4 && (q.go.split(" ").length >= 2 || q.go === "Connect") && !/[\u2014:]|, and |\bAI\b/.test(q.head + q.line)));
    const post = slackBody({ kind: "watch", count: 1, headline: "New lead: <!channel> Dana", lines: [], url: "https://merlin.example.com/", button: "Reply to Dana", card: { lines: ["A & B"], quote: "Hi <@U999>", lead: true, mention: "U0MADEUP1" } } as Any) as Any;
    const raw = JSON.stringify(post);
    check("a lead's post names the member and nobody the sender typed", raw.includes("<@U0MADEUP1>") && !raw.includes("<@U999>") && !post.text.includes("<!channel>") && raw.includes("&lt;@U999&gt;"), post);
  }

  /* ---------- 2. the server ---------- */
  const meOf = async (id: string) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return t.tableInternals.memberIndex(seed, s).byId.get(id)!; };
  const pub = t.tableInternals.pubId;
  const home = async (id = ID.NEW, ms = Date.now()) => (await R.lookingHome(await meOf(id), "https://merlin.example.com", ms))!;
  const act = async (a: object, k: Who = "NEW") => t.perform(TOK[k], a as never, "https://merlin.example.com");
  useSources({
    network: async (a: string) => ({ org: a.endsWith(".2") ? "AS64501 Birchwell Software LLC" : a.endsWith(".3") ? "AS64503 Alderbrook Labs Inc" : "AS64502 Comcast Cable", hostname: null, country: "US", region: "Ohio" }),
    kind: async () => ({ kind: "business", site: null, credits: 1 }),
    pointsBack: async () => false,
    company: async (a: string) => ({ sites: a.endsWith(".2") ? ["birchwellsoftware.example"] : a.endsWith(".3") ? ["alderbrooklabs.example"] : [], credits: 1 }),
  } as Any);
  const zone = "America/New_York";
  const visit = (id: string, ip: string, evs: [string, object][], came = now) => evs.forEach(([what, more], i) => P.noteProof(ID.NEW, { visit: id, kind: "proof", what, ...more } as Any, ip, zone, came + ((more as Any).at ?? i * 1000)));

  await S.proofSite(ID.NEW, now);
  const start = (await home()).next!;
  check("a member whose Proof page is on and who has no website is offered the rest of it", start.card === null && start.offer?.is === "rest" && start.counts.visits === 0 && start.lead === null, start);
  visit("visit-own-1", "203.0.113.9", [["opened", {}]]);
  await sleep(300);
  S.noteOwn(ID.NEW, "203.0.113.9");
  visit("visit-own-2", "203.0.113.9", [["opened", {}]]);
  await sleep(300);
  check("the member's own visit is taken back out when they open Merlin from there, and none counts after", (await home()).next!.counts.visits === 0, (await home()).next!.counts);

  visit("visit-north-1", "203.0.113.2", [["opened", {}], ["seconds", { n: 20, at: 20_000 }], ["opened", { kind: "case", caseId: "ev_lark", at: 21_000 }], ["seconds", { kind: "case", caseId: "ev_lark", n: 180, at: 201_000 }], ["pressed", { kind: "case", caseId: "ev_lark", at: 202_000 }], ["left", { at: 203_000 }]]);
  await sleep(500);
  check("nobody is told while the visitor may still come back", (await P.proofTurn(now + 230_000)) === 0 && slack.length === 0);
  await P.proofTurn(now + 203_000 + P.LEFT_MS);
  const one = slack[0] ?? {};
  const raw1 = JSON.stringify(one);
  check("one post when they left: the company, what it read the longest first, the Talk form, and where to turn posts off", slack.length === 1 && one.text === "Birchwell Software read your Larkfield Energy case study." && raw1.includes("Larkfield Energy · 3 minutes\\nProof page · 20 seconds\\nOpened the Talk form") && raw1.includes(P.OFF_WORDS), slack);
  check("it says the company fits, and offers the way in the company's page names", raw1.includes(W.FITS_WORDS) && raw1.includes("Ask Priya") && raw1.includes("See the visit"), raw1);
  const read = await rows("SELECT what, secs, talk FROM visitor_reads WHERE member = $1 ORDER BY secs DESC", [ID.NEW]);
  check("what was read is stored by day, in seconds, with no address and no time of day", JSON.stringify(read) === JSON.stringify([{ what: "ev_lark", secs: 180, talk: true }, { what: "proof", secs: 20, talk: true }]) && !(await rows("SELECT column_name FROM information_schema.columns WHERE table_name IN ('visitor_reads','visitor_views')")).some((c) => /^ip|address|hash|time|^at$|_at$/.test(c.column_name)), read);
  {
    // Evidence Bank's page (RN_EVBANK, lib/evbank): the same visit, as a company and never a person.
    const was = { RN_EVBANK: process.env.RN_EVBANK, RN_PROOF_TRACK: process.env.RN_PROOF_TRACK };
    Object.assign(process.env, { RN_EVBANK: "1", RN_PROOF_TRACK: "1" });
    const v = await (await import("../lib/evbank/store")).evView(TOK.NEW, now + 5 * MIN);
    for (const [k, x] of Object.entries(was)) x === undefined ? delete process.env[k] : (process.env[k] = x);
    const page = v.readers.filter((r) => r.from === "page");
    check("Evidence Bank says which company read the public page, for how long, and names nobody", page.length === 1 && page[0].head === "Someone at Birchwell Software read the Larkfield Energy case study for 3 minutes." && page[0].name === null && page[0].kind === "company", page);
    check("the public page's visit is in the case study's number and in the sum", v.cases.ev_lark.opens === 1 + v.readers.filter((r) => r.from !== "page" && r.caseId === "ev_lark").length && v.nums.opens === Object.values(v.cases).reduce((n, c) => n + c.opens, 0), [v.cases, v.nums]);
  }
  visit("visit-north-2", "203.0.113.2", [["opened", {}], ["left", { at: 2000 }]], now + 5 * MIN);
  await sleep(300);
  await P.proofTurn(now + 8 * MIN);
  check("the same company within thirty quiet minutes is not a second post", slack.length === 1, slack.length);
  visit("visit-bright-1", "203.0.113.3", [["opened", { kind: "case", caseId: "ev_hidden" }], ["seconds", { kind: "case", caseId: "ev_hidden", n: 9000, at: 50_000 }], ["left", { kind: "case", caseId: "ev_hidden", at: 51_000 }]], now);
  await sleep(500);
  await P.proofTurn(now + 3 * MIN);
  const two = JSON.stringify(slack[1] ?? {});
  check("a hidden client is not named, a page can't claim more time than passed, and the second post of the day has no small line", slack.length === 2 && slack[1].text === "Alderbrook Labs read your case study about a software company." && !two.includes("Harborline") && two.includes("A software company · 52 seconds") && !two.includes(P.OFF_WORDS), slack[1]);
  check("with nobody it can write to on file the button is the company, never a name", two.includes("See Alderbrook Labs") && !two.includes("Write to"), two);
  visit("visit-nobody-1", "203.0.113.50", [["opened", {}], ["left", { at: 1000 }]]);
  await sleep(300);
  await P.proofTurn(now + 3 * MIN);
  check("a visitor Merlin can say nothing of is counted and never posted", slack.length === 2 && (await home()).next!.counts.visits === 3, [slack.length, (await home()).next!.counts]);
  await P.postLinks(now);
  const three = slack[2] ?? {};
  check("someone who opened the link made for them is named, once", slack.length === 3 && three.text === "Renee Oduya opened your Larkfield Energy case study." && JSON.stringify(three).includes("From the link you sent on ") && (await P.postLinks(now)) === 0 && slack.length === 3, three);

  const h = (await home()).next!;
  check("Home leads with a company that fits, and its button", h.card?.is === "company" && !!(h.card as Any).row.fits && h.counts.companies === 2 && h.counts.days.at(-1)!.named === 2, h);
  const card = h.card as Any;
  check("the button names a person only where there is a way to them", card.row.name === "Birchwell Software" ? card.step === "Ask Priya" : card.step === undefined, card);
  check("the switch sends the shorter rows and nothing of it when off", !!((await t.buildView(TOK.NEW)).me as Any).look2?.home);

  // A lead: the pages store it, then tell.
  const lead = { id: "ld_1", at: iso(now), name: "Dana Whitfield", email: "dana@alderbrooklabs.example", title: "COO", company: { id: "c_lpbrightline", name: "Alderbrook Labs", website: "alderbrooklabs.example" }, note: "We need someone to run sales before our March launch.", reads: [{ kind: "case", title: "Larkfield Energy", secs: 180 }, { kind: "case", title: "Coppervale Health", secs: 50 }, { kind: "proof", title: "Proof page", secs: 20 }] };
  await t.tableInternals.mutate((d: Any) => void d.proof.by[ID.NEW].leads.unshift(lead));
  const told = await T.tellLeadNow(ID.NEW, "ld_1");
  await T.tellLeadNow(ID.NEW, "ld_1");
  check("a lead goes out once, by email and in Slack", told.email && told.slack && mails.length === 1 && slack.length === 4, [told, mails.length, slack.length]);
  check("a reply to the email goes to the person who wrote", mails[0]?.reply_to === lead.email && mails[0].subject === "New lead: Dana Whitfield, COO, Alderbrook Labs" && mails[0].html.includes("Reply to Dana") && mails[0].html.includes("3 minutes"), mails[0]?.subject);
  if (SHOTS) (writeFileSync(path.join(SHOTS, "lead-email.html"), mails[0]?.html ?? ""), writeFileSync(path.join(SHOTS, "slack.json"), JSON.stringify(slack, null, 1)));
  const lp = JSON.stringify(slack[3]);
  check("the lead's post says their name to the member, what they wrote and what they read; no deal is claimed when none moved", lp.includes("<@U0MADEUP1>") && lp.includes("What Dana read") && lp.includes(">We need someone") && !lp.includes("moved to Replied") && !lp.includes("Open the deal"), slack[3]);
  const withLead = (await home()).next!;
  check("Home has the lead on top, and the card is about another company", withLead.lead?.id === "ld_1" && (withLead.card as Any)?.row?.name === "Birchwell Software", withLead);
  check("the bell has it once", ((await t.loadState()) as Any).inbox?.[ID.NEW]?.filter?.((x: Any) => x.id === "lead:ld_1").length === 1 || JSON.stringify(((await t.loadState()) as Any).inbox?.[ID.NEW] ?? "").split("lead:ld_1").length === 2);
  check("a lead that moved no deal claims none, and one lead waits", withLead.lead!.deal === null && withLead.lead!.waiting === 1 && withLead.lead!.company?.locked === false, withLead.lead);
  {
    // Proof's own Undo, on the row Home has.
    const PL = await import("../lib/proof/leads");
    const Pipe = await import("../lib/pipeline");
    const set = (fn: (l: Any, d: Any) => void) => t.tableInternals.mutate((d: Any) => void fn(d.proof.by[ID.NEW].leads.find((x: Any) => x.id === "ld_1"), d));
    await set((l, d) => {
      const log = ((d.pipeline ??= {})[ID.NEW] ??= Pipe.emptyPipeline());
      const { entry } = Pipe.openLead(log, { id: "plhome1", companyId: "c_lpbrightline", nowMs: now, lead: { passId: "x", by: "x" } });
      const was = Pipe.beforeTap(entry);
      const r = Pipe.pageLead(log, { id: "plhome2", companyId: "c_lpbrightline", name: l.name, role: l.title, nowMs: now });
      Pipe.keepUndo(r.entry!, was, now);
      l.entry = r.entry!.id;
      l.undo = { from: r.from, prev: r.entry!.markUndo?.prev, post: r.entry!.markUndo?.post };
      delete r.entry!.markUndo;
    });
    const moved = (await home()).next!.lead!;
    check("Home has the deal the lead moved, and where it was", moved.deal?.moved === true && moved.deal.stage === "Replied" && moved.deal.was === Pipe.STAGE_WORDS.reach, moved);
    const undone = await PL.undoLead(TOK.NEW, "ld_1").then((x) => x.leads.find((l) => l.id === "ld_1"), (e: Error) => e.message);
    const after = (await home()).next!.lead;
    check("after Undo the lead stays on Home and no move is claimed", typeof undone === "object" && after?.id === "ld_1" && after.deal?.moved === false && after.undone, [undone, after?.deal]);
    await set((l, d) => (d.pipeline[ID.NEW].entries = d.pipeline[ID.NEW].entries.filter((e: Any) => e.id !== l.entry), delete l.entry, delete l.undo, delete l.undone));
  }
  await act({ type: "settings", leadDone: "ld_1" });
  check("answered: the lead leaves Home, and it is still in the member's list", (await home()).next!.lead === null && L.leadOf(await t.loadState(), ID.NEW, "ld_1")?.done !== undefined);
  {
    // Twelve in one hour, two of them doubtful: five by themselves (one went out above), then one alert for the rest.
    const [m0, s0] = [mails.length, slack.length];
    const at0 = Date.now();
    const many = Array.from({ length: 12 }, (_, i) => ({ ...lead, id: `ld_f${i}`, name: `Marcus Bell ${i}`, email: `marcus${i}@alderbrooklabs.example`, settled: true, ...(i < 2 ? { doubt: true } : {}) }));
    await t.tableInternals.mutate((d: Any) => void d.proof.by[ID.NEW].leads.unshift(...many));
    check("Home shows a person's message before a doubtful one", L.openLead(await t.loadState(), ID.NEW)?.id === "ld_f2");
    check("Home says how many wait, on one card", ((x) => x?.id === "ld_f2" && x.waiting === 12)((await home()).next!.lead));
    const real = many.slice(2).map((x) => x.id);
    await t.tableInternals.mutate((d: Any) => void d.proof.by[ID.NEW].leads.forEach((l: Any) => real.includes(l.id) && (l.done = iso(now))));
    check("a doubtful lead is on Home only when no other waits", (await home()).next!.lead?.id === "ld_f0");
    await t.tableInternals.mutate((d: Any) => void d.proof.by[ID.NEW].leads.forEach((l: Any) => real.includes(l.id) && delete l.done));
    for (const x of many.slice(2)) await T.tellLeadNow(ID.NEW, x.id, at0);
    check("a flood: the first ones by themselves, then one email and one Slack post for all that wait", mails.length - m0 === 5 && slack.length - s0 === 5 && mails.at(-1).subject === "8 new messages from your pages" && mails.at(-1).html.includes("Marcus Bell 6") && JSON.stringify(slack.at(-1)).includes("8 new messages from your pages"), [mails.length - m0, slack.length - s0, mails.at(-1)?.subject]);
    const late = { ...lead, id: "ld_late", name: "Renee Oduya", email: "renee@alderbrooklabs.example", settled: true };
    await t.tableInternals.mutate((d: Any) => void d.proof.by[ID.NEW].leads.unshift(late));
    await T.tellLeadNow(ID.NEW, "ld_late", at0 + 5 * MIN);
    await T.tellWaiting(at0 + 60 * MIN);
    check("...nothing more in the next hours, and the lead that came then is in the list", mails.length - m0 === 5 && L.leadOf(await t.loadState(), ID.NEW, "ld_late")?.name === "Renee Oduya", mails.length - m0);
    await T.tellWaiting(at0 + 241 * MIN);
    await T.tellWaiting(at0 + 242 * MIN);
    check("...and it is told by itself after that, once: no lead stays untold", mails.length - m0 === 6 && slack.length - s0 === 6 && mails.at(-1).subject === "1 new message from your pages" && mails.at(-1).html.includes("Renee Oduya"), mails.at(-1)?.subject);
    await t.tableInternals.mutate((d: Any) => void (d.proof.by[ID.NEW].leads = d.proof.by[ID.NEW].leads.filter((x: Any) => x.id === "ld_1")));
    mails.splice(m0);
    slack.splice(s0);
  }
  await act({ type: "settings", lookOffer: { id: "rest", on: true } });
  check("Not now is kept by its own card, and Undo takes it back", !!(await t.loadState()).profiles[ID.NEW].lookOffers?.rest && (await act({ type: "settings", lookOffer: { id: "rest", on: false } }), !(await t.loadState()).profiles[ID.NEW].lookOffers?.rest));
  const old = await act({ type: "settings", lookLater: true });
  const kept = (await t.loadState()).profiles[ID.NEW];
  await act({ type: "settings", lookLater: false });
  check("Not now on the older card is for good too, and Undo takes it back", (old as Any)?.message === "Removed from Home." && !!kept.lookOffers?.site && !kept.lookLater && !(await t.loadState()).profiles[ID.NEW].lookOffers?.site, [old, kept.lookOffers]);

  {
    const book = async () => ((await t.loadState()) as Any).gdrive?.[ID.NEW];
    const tap = (on: boolean) => act({ type: "settings", lookOffer: { id: "drive", on } });
    await tap(true);
    const no = await book();
    await tap(true);
    await tap(false);
    const undone = await book();
    await t.tableInternals.mutate((d: Any) => void ((d.gdrive ??= {})[ID.NEW] = { no: "2026-12-01T00:00:00.000Z" }));
    await tap(true);
    await tap(false);
    const own = await book();
    await t.tableInternals.mutate((d: Any) => void delete d.gdrive[ID.NEW]);
    process.env.RN_GDRIVE = "0";
    await tap(true);
    const shut = await book();
    await tap(false);
    // For the owner alone: nobody else's card, and nobody else's no.
    process.env.RN_GDRIVE = "owner";
    const admins = process.env.RN_ADMIN_EMAILS;
    const drive = async () => !!((await t.buildView(TOK.NEW)).me as Any).gdrive;
    await tap(true);
    const other = [await drive(), await book()];
    await tap(false);
    process.env.RN_ADMIN_EMAILS = (await meOf(ID.NEW)).email;
    await tap(true);
    const mine = [await drive(), !!(await book())?.no];
    await tap(false);
    if (admins === undefined) delete process.env.RN_ADMIN_EMAILS;
    else process.env.RN_ADMIN_EMAILS = admins;
    process.env.RN_GDRIVE = "1";
    await t.tableInternals.mutate((d: Any) => joinedWith18(d, [ID.NEW]));
    await tap(true);
    const early = [await drive(), await book()];
    await tap(false);
    await t.tableInternals.mutate((d: Any) => joinedWith113(d, [ID.NEW]));
    check("Drive for the owner alone: Home's card and its no are the owner's, and nobody's before Privacy 1.13 is theirs", JSON.stringify([other, mine, early.slice(1)]) === JSON.stringify([[false, undefined], [true, true], [undefined]]) || Date.now() >= Date.parse("2027-01-01T12:00:00Z"), [other, mine, early]);
    check("Not now on the Google Drive card is Drive's own no too, and Undo takes both back, never a no given in Drive", !!no?.no && undone === undefined && own?.no === "2026-12-01T00:00:00.000Z" && shut === undefined, [no, undone, own, shut]);
  }

  // Off: as before.
  delete process.env.RN_LOOK_HOME;
  const was = await rows("SELECT (SELECT count(*) FROM visitor_views)::int AS a, (SELECT count(*) FROM visitor_reads)::int AS b");
  visit("visit-off-1", "203.0.113.2", [["opened", {}], ["left", { at: 1000 }]], now + 60 * MIN);
  await P.proofTurn(now + 70 * MIN);
  await P.postLinks(now + MIN);
  const off = await home();
  check("off: Home's answer has no new part, nobody is posted to and nothing is written", off.next === undefined && !((await t.buildView(TOK.NEW)).me as Any).look2?.home && slack.length === 4 && JSON.stringify(await rows("SELECT (SELECT count(*) FROM visitor_views)::int AS a, (SELECT count(*) FROM visitor_reads)::int AS b")) === JSON.stringify(was) && !(await T.tellLeadNow(ID.NEW, "ld_1")).email);
  check("off: a company's row says nothing of a fit", (await R.lookingView(await meOf(ID.NEW), "https://merlin.example.com"))!.mine.every((r) => r.fits === undefined));
  process.env.RN_LOOK_HOME = "1";

  /* ---------- 3. a built server and a browser ---------- */
  globalThis.fetch = realFetch;
  const U = `http://localhost:${PORT}`;
  const live = file("live");
  mkdirSync(live);
  for (const f of ["intel-seed.json", "intel.json"]) cpSync(file(f), path.join(live, f));
  {
    // Every step put away some days ago: what is left is who looked, and what the visitor cards ask for.
    const f = path.join(live, "intel.json"), s = JSON.parse(readFileSync(f, "utf8"));
    (s.profiles[ID.NEW] ??= {}).lookOffers = Object.fromEntries([...A.STEP_ASKS, "drive"].map((k) => [k, iso(now - 5 * DAY)]));
    writeFileSync(f, JSON.stringify(s));
  }
  let log = "";
  const srv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...outer, ...worldEnv(live, U), ...LOOK, DATABASE_URL: url } as NodeJS.ProcessEnv });
  children.push(srv);
  for (const o of [srv.stdout!, srv.stderr!]) o.on("data", (d) => (log += d));
  let up = false;
  for (let i = 0; i < 240 && !up; i++) (up = await fetch(`${U}/api/health`).then((r) => r.ok, () => false)) || (await sleep(250));
  check("the built server answers", up, log.slice(-600));
  const require = createRequire(import.meta.url);
  const pw = (() => { try { return require("playwright"); } catch { return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); } })() as typeof import("playwright");
  const browser = await pw.chromium.launch();
  const problems: string[] = [];
  const days = Array.from({ length: 30 }, (_, i) => ({ day: dayOf(now, 29 - i), n: [1, 0, 1, 2, 1, 0, 0, 2, 1, 2, 1, 1, 0, 1, 3, 1, 0, 1, 2, 2, 0, 1, 2, 2, 3, 0, 1, 3, 1, 4][i], named: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 2][i] }));
  const counts = { days, visits: days.reduce((n, d) => n + d.n, 0), since: null, companies: 6 };
  const looked = (more: object = {}) => ({ key: "k1", id: pub("c_lpnorthwind"), name: "Birchwell Software", website: "birchwellsoftware.example", locked: false, shut: false, client: null, about: { kind: "Software", size: "200 to 500 people", place: "Texas" }, opens: {}, days: [{ day: today, pages: ["pricing"] }, { day: dayOf(now, 3), pages: ["pricing"] }], latest: today, dayCount: 2, back: false, fits: true, ...more });
  const answer = (next: object, more: object = {}) => ({ today, rn: true, ready: true, n: 1, rows: [], plan: { name: "pro", used: 3, most: 75 }, next: { lead: null, card: null, offer: null, counts, ...next }, ...more });
  const theLead = { ...lead, id: "ld_2", first: "Dana", from: "Larkfield Energy", undone: false, done: false, waiting: 1, company: { id: pub("c_lpbrightline"), name: "Alderbrook Labs", website: "alderbrooklabs.example", locked: false }, deal: { id: "plnew1", stage: "Replied", moved: true, was: "Target" } };
  const STATES: Record<string, { v: object; card: string | null; words: string[]; go: string[]; no?: string[] }> = {
    "1-company": { v: answer({ card: { is: "company", row: looked(), step: "Ask Priya" } }), card: "company", words: ["Birchwell Software read your pricing on 2 days this week.", W.FITS_WORDS, "visits in 30 days"], go: ["Ask Priya", "See all 6"] },
    // The first days after the switch came on: companies looked before a visit was counted.
    "1c-none-counted": { v: answer({ card: { is: "company", row: looked(), step: "Ask Priya" }, counts: { days: [], visits: 0, since: null, companies: 2 } }), card: "company", words: ["2 companies in the last 30 days"], go: ["Ask Priya", "See all 2"], no: ["visit"] },
    "1d-just-counted": { v: answer({ card: { is: "company", row: looked(), step: "Ask Priya" }, counts: { days: days.slice(-3), visits: 6, since: dayOf(now, 2), companies: 5 } }), card: "company", words: ["5 companies in the last 30 days"], go: ["Ask Priya", "See all 5"], no: ["visit", "since"] },
    "1b-no-address": { v: answer({ card: { is: "company", row: looked() } }), card: "company", words: ["Birchwell Software"], go: ["See Birchwell Software", "See all 6"], no: ["Write to"] },
    "2-free": { v: answer({ card: { is: "company", row: looked({ id: null, name: null, website: null, locked: true, fits: undefined }) } }, { plan: { name: "free", used: 0, most: 0 } }), card: "company", words: ["A software company read your pricing on 2 days this week.", "200 to 500 people · Texas"], go: ["See names with Pro", "See all 6"], no: ["Birchwell Software read"] },
    "3a-quiet": { v: answer({ card: { is: "quiet", where: "site", link: "https://proof.quillfern.example" }, counts: { ...counts, visits: 4, companies: 0 } }), card: "quiet", words: ["Your website had 4 visits in the last 30 days.", "Help new clients find you with a Proof page."], go: ["Copy my Proof link", "See the visits"] },
    "3b-silent": { v: answer({ card: { is: "silent", website: "quillfern.example", since: dayOf(now, 17) } }), card: "silent", words: ["No visits to quillfern.example since ", "A website update may have removed Merlin's code."], go: ["Check my website", "Not now"] },
    "4a-site": { v: answer({ offer: { is: "site" } }), card: "site", words: ["See which companies visit your website", "Get a Slack message when they visit.", "Dunmere Freight", W.FITS_WORDS, "About page"], go: ["Set it up", "Not now"] },
    "4b-site-free": { v: answer({ offer: { is: "site" } }, { plan: { name: "free", used: 0, most: 0 } }), card: "site", words: ["Freight company", "A software company read your pricing."], go: ["Set it up", "Not now"], no: ["Dunmere"] },
    "5-rest": { v: answer({ offer: { is: "rest" }, counts: { ...counts, companies: 0, since: dayOf(now, 9), days: days.slice(-10).map((d) => ({ ...d, named: 0 })) } }), card: "rest", words: ["Your Proof page is tracked", "See who visits the rest of your website", "Merlin sees only your Proof page today.", W.FITS_WORDS], go: ["Track my website", "Not now"] },
    "6-proof": { v: answer({ offer: { is: "proof", studies: ["Larkfield Energy sells without its founders", "Coppervale Health hired its first sales team", "Millbrook AI doubled its win rate"], name: "Avery Loopmade" } }), card: "proof", words: ["3 case studies ready", "Start your Proof page", "One public page shows all your case studies."], go: ["See my Proof page", "Not now"] },
    "7-lead": { v: answer({ lead: theLead, card: { is: "company", row: looked(), step: "Ask Priya" } }), card: "company", words: ["New lead", "Dana Whitfield wants to talk to you.", "COO, Alderbrook Labs", "What Dana read", "Moved to Replied in Pipeline"], go: ["Reply to Dana", "Open the deal", "Undo"], no: ["Company record locked", "See all leads"] },
    "7b-lead-new-deal": { v: answer({ lead: { ...theLead, deal: { ...theLead.deal, was: null } } }), card: null, words: ["Added to Pipeline at Replied"], go: ["Reply to Dana", "Undo"], no: ["Moved to Replied"] },
    "7c-lead-free": { v: answer({ lead: { ...theLead, title: null, company: { ...theLead.company, locked: true } } }, { plan: { name: "free", used: 0, most: 0 } }), card: null, words: ["Dana Whitfield wants to talk to you.", "Alderbrook Labs", "Company record locked"], go: ["Reply to Dana", "Open the deal", "Undo"], no: ["COO"] },
    "7d-lead-many": { v: answer({ lead: { ...theLead, waiting: 7 } }), card: null, words: ["7 new leads", "Dana Whitfield wants to talk to you."], go: ["Reply to Dana", "See all leads"] },
    "7e-lead-plain": { v: answer({ lead: { ...theLead, company: null, title: null, note: null, reads: [], deal: null } }), card: null, words: ["Dana Whitfield wants to talk to you.", lead.email], go: ["Reply to Dana"], no: ["Pipeline at Replied", "Moved to Replied", "What Dana read"] },
    "8-none": { v: answer({}), card: null, words: [], go: [] },
  };
  // One member reads at most READS_PER_MINUTE (lib/usageGuard.ts), and a Home opened fresh is about 10 of those. On a fast machine
  // this suite opened Home 33 times in a minute (CI, December 30): the day's read was refused, and Home said "Your day didn't load."
  const A_MINUTE = 24;
  const opened: Partial<Record<Who, number[]>> = {};
  const open = async (w: number, v: object, k: Who = "NEW") => {
    const before = (opened[k] ??= []);
    const nth = before.at(-A_MINUTE);
    if (nth) await sleep(Math.max(0, nth + 62_000 - Date.now()));
    before.push(Date.now());
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 1000 }, reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: U }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    await ctx.route(/\/api\/visitors\/mine\?home=1/, (r) => r.fulfill({ json: v }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    const refused: string[] = [];
    p.on("response", (r) => void (r.status() >= 400 && r.url().includes("/api/") && refused.push(`${r.status()} ${r.url().replace(U, "")}`)));
    p.on("pageerror", (e) => problems.push(`${w}: ${e.message}`));
    p.on("console", (m) => m.type() === "error" && /Cannot update a component|Hydration|key" prop/.test(m.text()) && problems.push(`${w}: ${m.text().slice(0, 200)}`));
    await p.goto(U + "/", { waitUntil: "domcontentloaded" });
    // A day that can't be read says so at once, with the reads that failed, not after 40 seconds of waiting.
    await p.locator("[data-day-head], [data-day-failed]").first().waitFor({ timeout: 40_000 });
    if (await p.locator("[data-day-failed]").count()) throw new Error(`Home says its day didn't load. Refused reads: ${refused.join(", ") || "none"}`);
    return p;
  };
  for (const w of [1440, 390]) {
    for (const [name, x] of Object.entries(STATES)) {
      const p = await open(w, x.v);
      if (x.card) await p.locator(`[data-home-card="${x.card}"]`).waitFor();
      else await sleep(1200);
      await sleep(500);
      const o = await p.evaluate(() => {
        const top = (q: string) => document.querySelector(q)?.getBoundingClientRect().top ?? null;
        const parts = [...document.querySelectorAll<HTMLElement>("[data-home-card], [data-home-lead]")];
        const text = parts.map((e) => e.innerText).join("\n").replace(/\s+/g, " ");
        const cut = parts.flatMap((e) => [...e.querySelectorAll<HTMLElement>("button, a, h2, h3, b, small, em, p")]).filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.innerText);
        const small = parts.flatMap((e) => [...e.querySelectorAll<HTMLElement>("button, a")]).filter((e) => e.offsetParent && e.getBoundingClientRect().height < 40).map((e) => e.innerText);
        return { text, cut, small, over: document.documentElement.scrollWidth - innerWidth, picks: top("[data-day-picks]"), card: top("[data-home-card]"), targets: top("[data-day-targets]"), lead: top("[data-home-lead]"), head: top("[data-day-head]"), rows: [...document.querySelectorAll("[data-pick]")].map((e) => Math.round(e.getBoundingClientRect().height)), old: !!document.querySelector("[data-home-look]"), chips: document.querySelectorAll(".dl-chip").length };
      });
      check(`${name} at ${w}: its words and its buttons`, x.words.every((y) => o.text.includes(y)) && x.go.every((y) => o.text.includes(y)) && !(x.no ?? []).some((y) => o.text.includes(y)), o.text);
      check(`${name} at ${w}: in its place, nothing cut or off the side`, o.over <= 0 && !o.cut.length && !o.small.length && !o.old && (x.card === null ? o.card === null : o.card! > o.picks! && (o.targets === null || o.card! < o.targets)) && (!name.startsWith("7") || o.lead! < o.head!), o);
      check(`${name} at ${w}: no dash, no word a member shouldn't meet`, !/[\u2014]|\bICP\b|\bAI (?!doubled)|\bLLM\b/.test(o.text), o.text);
      if (name === "1-company" && w > 500) check("Today's rows are one line and a small one", o.rows.length === 5 && o.rows.every((r) => r <= 90) && o.chips === 0, o.rows);
      if (SHOTS) {
        const bars = await p.addStyleTag({ content: "nav.m-tabbar, .m-tabbar, .toasts { display: none !important; }" });
        const h = await p.evaluate(() => (document.querySelector("[data-day-targets]:not(ul), [data-day]")?.getBoundingClientRect().bottom ?? 1100) + 24);
        await p.setViewportSize({ width: w, height: Math.min(w < 500 ? 2600 : 1500, Math.max(900, Math.round(h))) });
        await sleep(300);
        await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
        await bars.evaluate((e) => (e as Element).remove());
      }
      await p.context().close();
    }
  }
  /** Home for a member at one step: the page's own answer, with only their progress changed. */
  const began = { note: false, network: false, filesOn: true };
  const on: Record<string, object>[] = [{ slack: "slack" }, { network: true, google: true }, { invite: true }, { explored: true }] as Any;
  const upTo = (n: number) => ({ started: Object.assign({}, began, ...on.slice(0, n)) });
  const STEPS: [string, object, number, string?][] = [
    ["start", { setupLater: true, draft: null }, 0], ["work", { setupLater: true, draft: { step: 1, clients: [] } }, 1], ["check", { setupLater: true, draft: { step: 1, clients: [] } }, 2, "review"],
    ["slack", upTo(0), 3], ["network", upTo(1), 4], ["invite", upTo(2), 5], ["explore", upTo(3), 6], ["pipeline", upTo(4), 7],
    ["unlock", { started: { ...upTo(4).started, pipeline: true } }, 8], ["draft", { started: { ...upTo(4).started, pipeline: true } }, 9], ["sent", { started: { ...upTo(4).started, pipeline: true, drafted: true } }, 10],
  ];
  const mailWas: string[] = [];
  /** `plain`: Merlin's own fonts never arrive, as in the moment before they load: the page is in the device's font. */
  const atStep = async (w: number, key: string, me: object, left?: string, plain = false, /** On the day the server sent (GET ?home=1). */ day?: (d: Any) => object) => {
    // The last three are about a company in the pipeline: the member who has one.
    const k: Who = ["unlock", "draft", "sent"].includes(key) ? "NEW" : "DAY1";
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 1000 }, reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.addInitScript("window.__name = (f) => f;");
    if (left) await ctx.addInitScript(`localStorage.setItem("tp_auto", ${JSON.stringify(JSON.stringify({ id: ID[k], phase: left }))})`);
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: U }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    if (plain) await ctx.route(/\.woff2?(\?|$)/, (r) => r.abort());
    await ctx.route(/\/api\/visitors\/mine\?home=1/, (r) => r.fulfill({ json: answer({}) }));
    await ctx.route(/\/api\/integrations\/google\/drive/, (r) => r.fulfill({ json: { view: { on: true, ready: true, ask: true, connected: false, files: [], found: [], clients: [] } } }));
    // Their own contact's email: at the company they write to next for the note and the send, at another company for the email step.
    let view: Any = null, deals: Any[] = [];
    // The page may close while an answer is on its way: nothing is left to give it to.
    const late = (e: Error) => { if (!/disposed|closed|already handled/i.test(e.message)) throw e; };
    const knownPeople = async (r: import("playwright").Route): Promise<void> => {
      const next = view && RM.nextCompany(view.me.day1?.company, deals, (id) => view.companies.some((c: Any) => c.id === id));
      const other = view?.companies.find((c: Any) => c.id !== next)?.id;
      const a = await r.fetch();
      const j = await a.json().catch(() => null);
      if (!next || !other || !j?.known) return r.fulfill({ response: a });
      const at = key === "unlock" ? other : next;
      mailWas.push(`${key} ${at === next ? "next" : "other"}`);
      return r.fulfill({ response: a, json: { known: { ...j.known, people: [...j.known.people, { key: "k_made", name: "Renee Oduya", title: "CEO", email: "renee@birchwell.example", company: at, src: ["csv"], warmth: null, why: "In your contacts", last: null, lastKind: null, profile: null, record: null, member: null, away: false }] } } });
    };
    const tableOf = async (r: import("playwright").Route): Promise<void> => {
      if (r.request().method() !== "GET") return r.continue();
      const a = await r.fetch();
      const j = await a.json().catch(() => null);
      if (/pipeline=1/.test(r.request().url())) deals = (j?.view ?? j)?.entries ?? [];
      if (day && j && /[?&]home=1/.test(r.request().url())) return r.fulfill({ response: a, json: { ...j, ...(j.day?.picks ? { day: { ...j.day, ...day(j.day) } } : day(j)) } });
      if (!j?.me?.asks) return r.fulfill({ response: a });
      view = j;
      Object.assign(j.me, { setupLater: undefined, draft: null, invited: 0, contactsUnlocked: 0, asks: { off: [], quiet: false }, ...me });
      return r.fulfill({ response: a, json: j });
    };
    await ctx.route(/\/api\/paths\?known=1/, (r) => knownPeople(r).catch(late));
    await ctx.route(/\/api\/table/, (r) => tableOf(r).catch(late));
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e) => problems.push(`${key} ${w}: ${e.message}`));
    await p.goto(U + "/", { waitUntil: "domcontentloaded" });
    await p.locator(key === "names" ? "[data-name-ask]" : key === "drive" ? '[data-home-card="drive"]' : `[data-home-step="${key}"]`).waitFor({ timeout: 40_000 });
    await sleep(500);
    return p;
  };
  const cardOf = () => {
    const e = document.querySelector<HTMLElement>("[data-home-card]")!;
    const box = e.getBoundingClientRect();
    const cut = [...e.querySelectorAll<HTMLElement>("button, h2, p, b, small, em, i, span")].filter((q) => q.offsetParent && (q.scrollWidth > q.clientWidth + 1 && !["inline", "contents"].includes(getComputedStyle(q).display) && !q.matches(".stp-rings, .stp-rings *") || (q.innerText && q.getBoundingClientRect().right > box.right + 1))).map((q) => q.innerText || q.className);
    return { text: e.innerText.replace(/\s+/g, " "), cards: document.querySelectorAll("[data-home-card]").length, row: !!document.querySelector('[data-fold="path"]:not([hidden])'), panel: !!document.querySelector("[data-journey]"), cut, over: document.documentElement.scrollWidth - innerWidth, small: [...e.querySelectorAll<HTMLElement>("button")].filter((b) => b.getBoundingClientRect().height < 40).map((b) => b.innerText) };
  };
  for (const w of [1440, 390])
    for (const [key, me, n, left] of STEPS) {
      const p = await atStep(w, key, me, left).catch((e: Error) => (check(`step ${key} at ${w} shows`, false, e.message.slice(0, 300)), null));
      if (!p) continue;
      const a = SA.STEP_ASK[key as keyof typeof SA.STEP_ASK];
      const o = await p.evaluate(cardOf);
      check(`step ${key} at ${w}: its words, its button, Not now and the count`, [a.tab, a.head, a.go, "Not now", `${n} of 11 done`, "See all steps"].every((y) => o.text.includes(y)) && !/\u2014|\bICP\b|Example/.test(o.text), o.text);
      check(`step ${key} at ${w}: one card, no second line for the path, nothing cut`, o.cards === 1 && !o.row && !o.panel && !o.cut.length && o.over <= 0 && !o.small.length, o);
      if (SHOTS) await p.locator("[data-home-card]").screenshot({ path: path.join(SHOTS, `step-${String(SA.STEP_ASK ? Object.keys(SA.STEP_ASK).indexOf(key) + 1 : 0).padStart(2, "0")}-${key}-${w}.png`) });
      if (SHOTS && w === 1440 && (key === "network" || key === "start")) await p.screenshot({ path: path.join(SHOTS, `home-${key}-${w}.png`) });
      if (w === 1440 && key === "slack") {
        await p.locator("[data-step-all]").click();
        await p.locator("[data-journey]").waitFor();
        check("See all steps opens the list under the card, in the cards' words", (await p.locator("[data-journey]").innerText()).includes("Send your first note"));
        await p.locator("[data-step-all]").click();
        await p.locator("[data-home-notnow]").click();
        await p.locator("[data-home-card]").waitFor({ state: "detached" });
        await p.locator('[data-fold="path"]').waitFor();
        const row = await p.locator('[data-fold="path"]').innerText();
        check("Not now takes the step away for today with nothing in its place but the quiet count", row.includes("3 of 11 done") && !row.includes("Next") && (await p.locator("[data-home-card]").count()) === 0, row);
        await p.getByRole("button", { name: "Undo" }).click();
        await p.locator("[data-home-step=slack]").waitFor();
        check("Undo brings the step back", true);
      }
      if (w === 1440 && key === "pipeline") {
        await p.locator("[data-step-go]").click();
        await p.waitForURL(/p=|market|t=/).catch(() => {});
        check("Add a target opens the companies to pick from", !(await p.locator("[data-home-step]").count()), p.url());
      }
      await p.context().close();
    }
  for (const [key, me, , left] of STEPS) {
    const p = await atStep(390, key, me, left, true);
    const o = await p.evaluate(cardOf);
    check(`step ${key} at 390 in the device's own font: nothing cut`, !(await p.evaluate(() => [...document.fonts].some((f) => f.status === "loaded"))) && !o.cut.length && o.over <= 0, o);
    if (SHOTS) await p.locator("[data-home-card]").screenshot({ path: path.join(SHOTS, `plain-${key}-390.png`) });
    if (key === "network") {
      const long = await p.evaluate(() => {
        const goal = document.querySelector<HTMLElement>(".stp-goal")!, b = goal.querySelector("b")!, card = goal.closest("[data-home-card]")!.getBoundingClientRect();
        return ["Alderbrook International Infrastructure Holdings", "Alderbrookinternationalinfrastructureholdings"].map((n) => {
          b.textContent = n;
          const g = goal.getBoundingClientRect(), t = b.getBoundingClientRect(), css = getComputedStyle(b);
          return { inside: t.left >= g.left - 0.5 && t.right <= g.right + 0.5 && g.right <= card.right && b.scrollWidth <= b.clientWidth, lines: Math.round(t.height / parseFloat(css.lineHeight)), dots: css.webkitLineClamp === "2" && b.scrollHeight > b.clientHeight };
        });
      });
      check("a longer company name there ends in an ellipsis after two lines, inside its box", long.every((x) => x.inside && x.lines === 2 && x.dots), long);
      if (SHOTS) await p.locator("[data-home-card]").screenshot({ path: path.join(SHOTS, "plain-network-long-390.png") });
    }
    await p.context().close();
  }
  // lib/radar/index.ts: Slack posts only when something new happened, one move on Free, up to five companies, and at once on Pro.
  check("the Slack step promises no number of companies and no post every day", !/\b(\d+|one|two|three|four|five|every|daily|each)\b/i.test(`${SA.STEP_ASK.slack.head} ${SA.STEP_ASK.slack.line}`), SA.STEP_ASK.slack);
  check("the email step stays open with an email somewhere else, and is done with one where they write next", ["unlock other", "draft next", "sent next"].every((q) => mailWas.includes(q)), mailWas);
  // The question about names has the one place for a card, and the next step has it once it is answered.
  for (const w of [1440, 390]) {
    const p = await atStep(w, "names", { ...upTo(2), names: { on: false, ask: true } });
    const o = await p.evaluate(() => { const top = (q: string) => document.querySelector(q)?.getBoundingClientRect().top ?? 0; return { asks: document.querySelectorAll("[data-name-ask]").length, cards: document.querySelectorAll("[data-home-card]").length, place: top("[data-day-picks]") < top("[data-name-ask]") && top("[data-name-ask]") < top(".dl-under"), over: document.documentElement.scrollWidth - innerWidth }; });
    check(`the question about names at ${w}: Home's one card, in the cards' place`, o.asks === 1 && o.cards === 0 && o.place && o.over <= 0, o);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `home-names-${w}.png`), fullPage: true });
    await p.context().close();
  }
  // After the trial, on Free: the path's next step still has its card.
  const plan = (lane: string) => ({ name: "free", tier: "free", trialEndsAt: iso(now - 5 * DAY), trialDaysLeft: null, trialExtended: false, hadTrial: true, ending: false, proUntil: null, interval: null, cancelAt: null, pause: null, pausedFrom: null, pausedUntil: null, subscribed: false, portal: false, firstChargeAt: null, proStartsAt: null, topup: false, notLooking: false, annualLine: null, keep: "pro", canClose: false, paidTier: null, closeOpen: false, aiPack: false, limits: { savedViews: 1, agentAccess: false }, prices: { month: 49, year: 490, closeMonth: 99, closeYear: 990, topup: 10, topupCredits: 50, proCredits: 50 }, afterTrial: { lane, numbers: { opened: 4, notes: 2, conversations: 1 } } });
  for (const w of [1440, 390]) {
    const p = await atStep(w, "network", { ...upTo(1), plan: plan("halfway") });
    const o = await p.evaluate(cardOf);
    check(`after the trial at ${w}: the next step has its card, one card, nothing cut`, o.cards === 1 && o.text.includes("Connect your network") && o.text.includes("4 of 11 done") && !o.cut.length && o.over <= 0, o);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `home-after-trial-${w}.png`), fullPage: true });
    await p.locator('[data-fold="free"] [data-fold-more]').click();
    const under = await p.locator('[data-fold="free"]').innerText();
    check("  and the row under it doesn't ask for the same again", under.includes("Pro is $") && !under.includes("Connect your network"), under.slice(0, 400));
    await p.context().close();
  }
  // Your first reply leads: a step it does itself is no second card, any other keeps its own.
  const reply = (d: Any) => ({ reply: { state: "start", first: true, goal: 3, picks: d.picks.slice(0, 3).map((x: Any) => ({ co: x.co, head: `${x.co.name ?? "This company"} is hiring`, sub: "Posted 2 days ago", why: `${x.co.name ?? "This company"} · posted 2 days ago`, open: false })), same: null, ready: false, swap: false, sent: [], ask: null, also: null, won: null, win: null, talks: [], n: { notes: 0, replies: 0, calls: 0 }, connect: false, ends: null, closes: { n: 0 }, free: { left: 3, people: [] } } });
  for (const w of [1440, 390]) {
    const p = await atStep(w, "invite", upTo(2), undefined, false, reply);
    const o = { ...(await p.evaluate(cardOf)), plan: await p.locator("[data-first-reply], .rp-tab").count(), after: await p.evaluate(() => document.querySelector("[data-home-card]")!.getBoundingClientRect().top > document.querySelector(".rp-tab")!.getBoundingClientRect().bottom) };
    check(`during Your first reply at ${w}: the next step has its card under the plan`, o.plan > 0 && o.after && o.cards === 1 && o.text.includes("Invite a fractional you know") && !o.cut.length && o.over <= 0, o);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `home-first-reply-${w}.png`), fullPage: true });
    await p.context().close();
  }
  // Every step done or put away: Analyze Google Drive, before the Proof page and the website.
  const stepsOff = { asks: { off: [...A.STEP_ASKS], quiet: false } };
  for (const w of [1440, 390]) {
    const p = await atStep(w, "drive", stepsOff);
    const card = p.locator('[data-home-card="drive"]');
    const o = await card.evaluate((e) => ({ text: (e as HTMLElement).innerText.replace(/\s+/g, " "), cut: [...e.querySelectorAll<HTMLElement>("button, h2, p, b, small, i, u")].filter((q) => q.offsetParent && getComputedStyle(q).visibility === "visible" && getComputedStyle(q).display !== "inline" && !q.matches(".mo *") && q.scrollWidth > q.clientWidth + 2).map((q) => q.innerText), months: [...e.querySelectorAll(".mo small")].filter((q) => getComputedStyle(q).visibility === "visible").map((q) => { const g = document.createRange(); g.selectNodeContents(q); const b = g.getBoundingClientRect(); return [b.left, b.right]; }), panel: e.querySelector(".stp-inc")!.getBoundingClientRect().right, cards: document.querySelectorAll("[data-home-card], [data-drive-home]").length, over: document.documentElement.scrollWidth - innerWidth }));
    check(`Google Drive at ${w}: the owner's words, committed beside the gap to goal, one card`, ["Money", "Analyze Google Drive", "See your income for the next 12 months.", "Connect", "Not now", "Committed $156,000", "Gap to goal $84,000", "Your goal $240,000"].every((y) => o.text.includes(y)) && o.cards === 1 && !o.cut.length && o.months.length === 6 && o.months.every(([, right], k) => right + 3 <= (o.months[k + 1]?.[0] ?? o.panel)) && o.over <= 0, o);
    if (SHOTS) await card.screenshot({ path: path.join(SHOTS, `drive-${w}.png`) });
    if (w === 1440) {
      await p.locator("[data-home-notnow]").click();
      await card.waitFor({ state: "detached" });
      check("Not now to Google Drive asks for nothing else today", (await p.locator("[data-home-card], [data-drive-home]").count()) === 0);
    }
    await p.context().close();
  }
  {
    const p = await open(1440, STATES["4a-site"].v);
    await p.locator("[data-home-notnow]").click();
    await p.locator("[data-home-card]").waitFor({ state: "detached" });
    await p.getByRole("button", { name: "Undo" }).click();
    await p.locator("[data-home-card=site]").waitFor();
    check("Not now takes the card away, and Undo brings it back", true);
    await p.locator("[data-home-go]").click();
    await p.locator("[data-looking=setup]").waitFor();
    check("Set it up opens the set-up of Visitors", true);
    await p.context().close();
    const q = await open(1440, STATES["1-company"].v);
    await q.locator("[data-home-go]").click();
    await q.getByRole("dialog").first().waitFor();
    check("the insight's button opens the drafted ask", /Priya/.test(await q.getByRole("dialog").first().innerText()));
    await q.context().close();
    const z = await open(1440, STATES["7-lead"].v);
    const href = await z.locator("[data-lead-reply]").getAttribute("href");
    check("Reply opens the member's own email to the person", !!href?.startsWith(`mailto:${lead.email}?subject=`), href);
    {
      let sent: Any = null;
      const { waiting: _w, ...row } = theLead;
      await z.route(/\/api\/proof/, (q) => q.request().method() === "POST" ? ((sent = q.request().postDataJSON()), q.fulfill({ json: { leads: [{ ...row, undone: true, deal: { ...row.deal, stage: "Target", moved: false } }] } })) : q.continue());
      await z.locator("[data-lead-undo]").click();
      await z.locator("[data-lead-undo]").waitFor({ state: "detached" });
      const said = await z.locator("main").first().innerText();
      check("Undo on Home is the lead's own Undo: the deal goes back, the lead stays", sent?.op === "leadUndo" && sent.id === "ld_2" && said.includes("Dana Whitfield wants to talk to you.") && !said.includes("Moved to Replied"), sent);
      check("...and it says where the deal is", (await z.locator("body").innerText()).includes("Alderbrook Labs is back at Target"));
      if (SHOTS) await z.locator("[data-home-lead]").screenshot({ path: path.join(SHOTS, "7f-lead-undone-1440.png") });
    }
    await z.locator("[data-lead-deal]").click();
    await z.waitForURL(/p=pipeline/);
    check("Open the deal opens Pipeline", true);
    await z.context().close();
  }
  for (const w of [1440, 390]) {
    // The page itself, from what was really counted above.
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 1000 }, reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: TOK.NEW, url: U }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const p = await ctx.newPage();
    p.on("pageerror", (e) => problems.push(`${w}: ${e.message}`));
    await p.goto(`${U}/?p=radar&look=1`, { waitUntil: "domcontentloaded" });
    await p.getByText("Birchwell Software").first().waitFor({ timeout: 40_000 });
    await sleep(700);
    const said = await p.locator("main").first().innerText();
    check(`Visitors at ${w} says who fits`, said.includes(W.FITS_WORDS) && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), said.slice(0, 900));
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `9-looking-${w}.png`) });
    await ctx.close();
  }
  if (SHOTS) {
    const p = await (await browser.newContext({ viewport: { width: 720, height: 900 }, deviceScaleFactor: 2 })).newPage();
    await p.route(/^https?:/, (r) => r.abort());
    await p.setContent(readFileSync(path.join(SHOTS, "lead-email.html"), "utf8"));
    await p.screenshot({ path: path.join(SHOTS, "lead-email.png"), fullPage: true });
  }
  check("no page threw", !problems.length, problems);
  await browser.close();
  await S.wipeVisitors(ID.NEW);
  check("a closed account's counts and reads go with it", (await rows("SELECT 1 FROM visitor_views WHERE member = $1 UNION ALL SELECT 1 FROM visitor_reads WHERE member = $1", [ID.NEW])).length === 0);
} catch (e) {
  check("the suite ran to its end", false, e instanceof Error ? e.stack : e);
}
children.forEach((c) => c.kill("SIGKILL"));
await db.end().catch(() => {});
await sleep(300);
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
await adminDb.end();
rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
