/**
 * Checks of Case share (lib/caseShare, app/api/case-share, app/api/c, app/c/[token], the Share sheet
 * and Home's read alerts). Every person and company here is made up.
 *
 *   npx tsx scripts/test-case-share.mts      (CASE_SHARE_PORT=5881 by default; the browser part needs `next build`)
 *
 * In process (lib/table.ts on a made-up seed in a temporary data dir, billing live with made-up Stripe settings):
 *   - Pro only: the trial and Ultra share; paid Pro shares exactly when Evidence Bank is open to it (Ultra hidden);
 *     Free gets the plan's words and the upgrade link on every write and an empty Home; turning a link off works on any plan;
 *   - only a ready case of the member's own; another member's case or link is refused;
 *   - the client NAMED by default; "Hide the client's name" shows the description (industry and revenue band) and scrubs
 *     the name and website from the words; the quote's person named only with the client named;
 *   - tokens: 32 characters of base64url (24 random bytes), all different, never the case or member id;
 *   - what the page saw: an open a page load, a reload inside 10 minutes the same open, seconds capped by the time that
 *     passed and 60 a beacon, sections in page order from a fixed list, a reader coming back is a return, a second reader
 *     is likely forwarded, the member's own visits and preview robots never counted;
 *   - alerts: the first open, a new reader and a return (at most once in 6 hours) each a line in the member's bell (kind
 *     "case", the prospect's name, to the member alone); Home's Follow up now moves, dismissed by Mark done, back on a new open;
 *   - turned off, a case no longer ready, the owner off Pro or closed: "This page is no longer shared", nothing recorded;
 *   - the public page's facts: the case and the member's name and title, never their email, the prospect, the case id,
 *     another case or anything of Merlin's; the admin export leaves the part out; account closure's purge deletes it;
 *   - the words (opensLine and the rest), the copy rules and short cards on every new surface.
 * Over HTTP and in Chromium, on its own server: noindex (meta and robots.txt), no member email, the beacon's validation,
 * rate limits and first-party cookie, no third-party request, the off page, and no sideways scroll at 390 for the public
 * page, the Share sheet and Home's read alert. SHOTS_DIR=<dir> saves screenshots there.
 */
import { spawn, spawnSync } from "node:child_process";
import nodeCrypto from "node:crypto";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AI_NAMES, AI_WORD, EM_DASH, WE_ANY } from "./copyRules.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DAY = 86_400_000;
/** The test's clock. Its opens run up to 5 hours on and must land on the same UTC day, so late in a UTC day it starts 8 hours back. */
const t0 = new Date().getUTCHours() >= 18 ? Date.now() - 8 * 3_600_000 : Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}` : ""}`);
};
const refused = async (p: Promise<unknown>): Promise<{ message: string; status: number; upgrade?: string } | null> => {
  try {
    await p;
    return null;
  } catch (e) {
    const x = e as { message: string; status?: number; upgrade?: string };
    return { message: x.message, status: x.status ?? 0, upgrade: x.upgrade };
  }
};
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

/* ---------- the made-up seed and state ---------- */

function writeData(dir: string) {
  const companies = [{ id: "c_northwind", fields: { name: "Northwind Clinics", website: "northwindclinics.example", hq: "Denver, CO", industry: "Health Care", employees: "201–500", revenue: "$20M–$50M" } }];
  const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}.share@example.com`, title, token: `tok-${id}-caseshare-0001` });
  const members = [M("mem_jordan", "Jordan Avery", "Fractional VP Sales"), M("mem_riley", "Riley Stone", "Fractional CMO"), M("mem_free", "Frankie Free", "Fractional VP Sales"), M("mem_pro", "Parker Pro", "Fractional CRO"), M("mem_ultra", "Uma Ultra", "Fractional CRO")];
  const kase = (id: string, more: Record<string, unknown> = {}) => ({
    id,
    status: "ready",
    companyId: "c_northwind",
    clientNamed: false,
    clientName: "Northwind Clinics",
    clientSite: "northwindclinics.example",
    clientLabel: "A health care company, $20M to $50M",
    title: "One sales process and a forecast that holds",
    role: "Fractional VP Sales",
    fn: "Sales",
    start: "2024-02",
    end: "2024-12",
    hours: "12",
    size: "201–500",
    revenue: "$20M–$50M",
    motion: "Sales-led",
    industry: "Health Care",
    soldTo: "Clinic groups",
    problems: [],
    workType: ["Forecast methodology", "Sales process design"],
    outcomes: [{ k: "Win rate", before: "22%", after: "31%" }, { k: "Forecast accuracy", before: "60%", after: "92%" }],
    workedWith: [{ title: "CEO" }],
    answers: { problem: "At Northwind Clinics four reps sold four different ways, and northwindclinics.example had no forecast.", did: "Set one sales process, a weekly forecast and a deal review.", numbers: "Win rate went from 22% to 31%." },
    took: "6 months",
    quote: { text: "Our forecast finally holds.", by: "Sam Lee", title: "CEO", where: "Denver, CO" },
    text: "The client: Northwind Clinics. Set one sales process.",
    textBy: "template",
    showOnCard: false,
    usedIn: [],
    createdAt: iso(-10 * DAY),
    updatedAt: iso(-10 * DAY),
    ...more,
  });
  const trial = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(9 * DAY) };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements: [], contacts: [{ id: "p_cal", companyId: "c_northwind", fields: { name: "Cal Rivers", title: "COO", location: "Oakland, California" } }] }));
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      values: {},
      unlocks: {},
      seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
      profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", title: m.title, onboarded: true }])),
      billing: {
        members: {
          mem_jordan: trial,
          mem_riley: trial,
          mem_free: { trialStartedAt: iso(-30 * DAY), trialEndsAt: iso(-9 * DAY) },
          mem_pro: { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-40 * DAY), proUntil: iso(20 * DAY), paidSince: iso(-40 * DAY), tier: "pro" },
          mem_ultra: { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-40 * DAY), proUntil: iso(20 * DAY), paidSince: iso(-40 * DAY), tier: "close" },
        },
        events: [],
        payments: [],
        ended: [],
      },
      evidence: {
        mem_jordan: [kase("ev_jordan_ready"), kase("ev_jordan_draft", { status: "draft", title: "Half a story", answers: { problem: "", did: "", numbers: "" } }), kase("ev_jordan_review", { review: true, from: "Claude", title: "Agent saved" })],
        mem_riley: [kase("ev_riley_ready", { title: "Riley's own secret case", clientName: "Cedar and Pine", clientSite: "cedarandpine.example" })],
        mem_free: [kase("ev_free_ready")],
        mem_pro: [kase("ev_pro_ready")],
        mem_ultra: [kase("ev_ultra_ready")],
      },
    }),
  );
  return members;
}

const BILLING_ENV = {
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_caseshare",
  STRIPE_WEBHOOK_SECRET: "whsec_test_caseshare",
  STRIPE_PRICE_MONTH: "price_month_caseshare",
  STRIPE_PRICE_YEAR: "price_year_caseshare",
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-caseshare-"));
const members = writeData(dir);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_ID_SECRET: "test-id-secret-caseshare",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  ...BILLING_ENV,
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_INTEL_SEED_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
const realFetch: typeof fetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`no outside calls in this test: ${String(input).slice(0, 40)}`);
}) as typeof fetch;
const tok = (id: string) => `tok-${id}-caseshare-0001`;
const J = tok("mem_jordan");
const R = tok("mem_riley");
const F = tok("mem_free");
const P = tok("mem_pro");
const U = tok("mem_ultra");

async function inProcess() {
  const T = await import("../lib/table");
  const S = await import("../lib/caseShare/store");
  const Ty = await import("../lib/caseShare/types");
  const soon = await import("../lib/soon");
  const evHidden = soon.planShow().closeHidden;
  const NOW = t0;

  console.log("Pro only");
  const fl = await S.listLinks(F, "ev_free_ready");
  check("Free: the list says what sharing is, with the upgrade link, and no links", !fl.canUse && /Sharing a case study is on Pro/.test(fl.plan ?? "") && /from=case-share/.test(fl.upgrade ?? "") && fl.links.length === 0, fl);
  const fr = await refused(S.createLink(F, { caseId: "ev_free_ready", name: "Dana Park" }));
  check("Free: making a link is refused with the plan's words and the upgrade link (403)", fr?.status === 403 && /on Pro/.test(fr.message) && !!fr.upgrade, fr);
  check("Free: no Home move", (await S.shareMoves(F)).moves.length === 0);
  check("the trial shares", (await S.listLinks(J, "ev_jordan_ready")).canUse);
  check("Ultra shares", (await S.listLinks(U, "ev_ultra_ready")).canUse);
  const pl = await S.listLinks(P, "ev_pro_ready");
  check(`paid Pro shares exactly when Evidence Bank is open to it (Ultra ${evHidden ? "hidden: yes" : "on sale: no"})`, pl.canUse === evHidden, { evHidden, pl });
  const src0 = src("lib/caseShare/store.ts");
  check("the gate is never Free and Evidence Bank open (the same plan rules as every Pro feature)", /!T\.freeNow\(s, memberId, nowMs\) && T\.closeNow\(s, memberId, nowMs\)/.test(src0));

  console.log("\nOnly a ready case of the member's own");
  check("a draft is refused", (await refused(S.createLink(J, { caseId: "ev_jordan_draft", name: "Dana Park" })))?.message === Ty.ONLY_READY_SHARE);
  check("a case the member's agent saved, not yet checked, is refused", (await refused(S.createLink(J, { caseId: "ev_jordan_review", name: "Dana Park" })))?.message === Ty.ONLY_READY_SHARE);
  check("another member's case is refused (404)", (await refused(S.createLink(J, { caseId: "ev_riley_ready", name: "Dana Park" })))?.status === 404);
  check("who it's for is needed", (await refused(S.createLink(J, { caseId: "ev_jordan_ready", name: "  " })))?.message === Ty.NEEDS_NAME);
  check("an email that isn't one is refused", (await refused(S.createLink(J, { caseId: "ev_jordan_ready", name: "Dana Park", email: "dana at acme" })))?.message === Ty.BAD_EMAIL);

  console.log("\nOne link a prospect, each with its own token");
  // Every 24 bytes drawn while the links are made. The bytes stay the machine's own.
  const draws = new Set<string>();
  const draw = nodeCrypto.randomBytes;
  nodeCrypto.randomBytes = ((n: number, ...more: unknown[]) => {
    const b = (draw as (...x: unknown[]) => Buffer)(n, ...more);
    if (n === 24 && !more.length) draws.add(b.toString("base64url"));
    return b;
  }) as typeof draw;
  syncBuiltinESMExports();
  const a = await S.createLink(J, { caseId: "ev_jordan_ready", name: "Dana Park", company: "https://www.acmerobotics.example/about", email: "Dana@AcmeRobotics.example" });
  const b = await S.createLink(J, { caseId: "ev_jordan_ready", name: "Lee Moss", hideClient: true });
  const many = [a, b];
  for (let k = 0; k < 18; k++) many.push(await S.createLink(J, { caseId: "ev_jordan_ready", name: `Prospect ${k}` }));
  const toks = many.map((l) => l.url.split("/c/")[1]);
  nodeCrypto.randomBytes = draw;
  syncBuiltinESMExports();
  check("the page address is the public base and /c/<token>", a.url.startsWith("https://post.example.com/c/"));
  check("each token is 32 characters of base64url (24 random bytes)", toks.every((t) => /^[A-Za-z0-9_-]{32}$/.test(t)), toks.slice(0, 3));
  check("every token differs", new Set(toks).size === toks.length);
  // What was drawn, not how it reads: 20 random tokens spell a short name about one run in a thousand (CI, Dec 21, 22 and 30, 2026).
  // A token that is a random draw to the last character has nothing else in it, whatever it spells.
  const drawn = (t: string) => draws.has(t);
  check("a token names nothing: not the case, the member or the prospect, only its own random draw", toks.every(drawn) && draws.size >= toks.length, toks.filter((t) => !drawn(t)));
  check("  and the check catches a token made from an id, or with a piece of a name in it", !drawn(Buffer.from("ev_jordan_ready_dana_pk0").toString("base64url")) && !drawn(`dana${toks[0]}`));
  const st = await T.loadState();
  const stored = st.caseShare!.mem_jordan;
  check("tokens are spread out (no two share their first 8 characters)", new Set(stored.map((l) => l.token.slice(0, 8))).size === stored.length);
  check("the company as typed, a website read as its host; the email kept lower case for Follow up now", a.to.company === "acmerobotics.example" && a.to.email === "dana@acmerobotics.example", a.to);
  check("the client is named by default, hidden only when the member says so", a.hideClient === false && b.hideClient === true);
  check("isShareToken refuses anything else", !Ty.isShareToken("short") && !Ty.isShareToken(`${toks[0]}x`) && !Ty.isShareToken("../../etc/passwd/aaaaaaaaaaaaaaaaaa") && Ty.isShareToken(toks[0]));

  console.log("\nThe public page: named by default, the description when hidden");
  const pa = await S.casePage(toks[0], NOW);
  const paj = JSON.stringify(pa);
  check("named: the client's name, the case, who sent it", pa.status === "ok" && pa.case!.named && pa.case!.client === "Northwind Clinics" && pa.case!.title === "One sales process and a forecast that holds" && pa.from!.name === "Jordan Avery" && pa.from!.title === "Fractional VP Sales" && pa.from!.initials === "JA", pa);
  check("named: the quote's person by name and title (not in California)", pa.case!.quote?.by === "Sam Lee, CEO", pa.case!.quote);
  const pb = await S.casePage(toks[1], NOW);
  const pbj = JSON.stringify(pb);
  check("hidden: the description (industry and revenue band), never the name or website", pb.case!.client === "A health care company, $20M to $50M" && !pb.case!.named && !/Northwind|northwindclinics/i.test(pbj), pbj.slice(0, 400));
  check("hidden: the quote by title only", pb.case!.quote?.by === "The CEO");
  for (const [n, j] of [["named", paj], ["hidden", pbj]] as const)
    check(`${n}: never the member's email, the prospect, the case id, another case or a company id`, !/@example\.com|mem_jordan|Dana|Lee Moss|ev_jordan|Half a story|Agent saved|c_northwind|Riley/.test(j), j.slice(0, 300));
  check("the page's facts are only the case and who sent it", JSON.stringify(Object.keys(pa).sort()) === JSON.stringify(["case", "from", "status"]) && JSON.stringify(Object.keys(pa.from!).sort()) === JSON.stringify(["first", "initials", "name", "title"]));
  const hid = await S.changeLink(J, a.id, { hideClient: true });
  check("Hide the client's name on a link later: the page follows", hid.hideClient && (await S.casePage(toks[0], NOW)).case!.client === "A health care company, $20M to $50M");
  await S.changeLink(J, a.id, { hideClient: false });
  check("a token on file nowhere: no longer shared", (await S.casePage("A".repeat(32), NOW)).status === "off" && (await S.casePage("bad", NOW)).status === "off");

  console.log("\nNames that may not be printed");
  // Asked each time the page opens: the case says one thing, and someone can ask for their name to go after it was written.
  const quoted = async (by: string, more: Record<string, unknown> = {}) => {
    let was = "";
    await T.tableInternals.mutate((s) => {
      const list = s.evidence!.mem_jordan as unknown as Record<string, unknown>[];
      const k = list.findIndex((c) => c.id === "ev_jordan_ready");
      was = JSON.stringify(list[k]);
      list[k] = { ...list[k], quote: { text: "It finally holds.", by, title: "COO", where: "" }, ...more };
    });
    const p = (await S.casePage(toks[0], NOW)).case!;
    await T.tableInternals.mutate((s) => {
      const list = s.evidence!.mem_jordan as unknown as Record<string, unknown>[];
      list[list.findIndex((c) => c.id === "ev_jordan_ready")] = JSON.parse(was);
    });
    return p;
  };
  const byName = { companyId: undefined, clientSite: undefined };
  const bySite = { companyId: undefined, clientName: "NW group", clientSite: "https://www.northwindclinics.example/about" };
  check("nobody asked: the name and title", (await quoted("Rae Moss")).quote?.by === "Rae Moss, COO");
  check("in California by the table, with no place on the quote: the title only", (await quoted("Cal Rivers")).quote?.by === "The COO");
  check("  also when the case names its client only by name, or only by website", (await quoted("Cal Rivers", byName)).quote?.by === "The COO" && (await quoted("Cal Rivers", bySite)).quote?.by === "The COO");
  await T.nameOffByName("Rae Moss", "Northwind Clinics");
  check("they asked for their name to go: the title only, the next time the page opens", (await quoted("Rae Moss")).quote?.by === "The COO");
  check("  however it is written, and by the client's name or website alone", (await quoted("Dr. Rae Moss")).quote?.by === "The COO" && (await quoted("Rae Moss", byName)).quote?.by === "The COO" && (await quoted("Rae Moss", bySite)).quote?.by === "The COO");
  check("  with no title, nothing", (await quoted("Rae Moss", { quote: { text: "It finally holds.", by: "Rae Moss", title: "", where: "" } })).quote?.by === "");
  const said = await quoted("Rae Moss", { title: "How Rae Moss got a forecast", answers: { problem: "Rae Moss sold alone. Rae had no forecast.", did: "Cal Rivers and Lena Ortiz ran it with me. We met Rachel.", numbers: "" } });
  check("their name is out of the page's other words too, and nobody else's is", !/\bRae\b|Moss|Cal\b|Rivers/.test(JSON.stringify(said)) && said.problem === "Someone there sold alone. Someone there had no forecast." && said.did === "Someone there and Lena Ortiz ran it with me. We met Rachel.", said);
  check("someone of that name at another company keeps theirs", (await quoted("Rae Moss", { companyId: undefined, clientName: "Cedar and Pine", clientSite: undefined })).quote?.by === "Rae Moss, COO");

  console.log("\nWhat the page saw");
  const beacon = (token: string, events: unknown[], o: { cookie?: string | null; ua?: string; member?: string | null; at?: number } = {}) =>
    S.recordBeacon({ token, events, cookie: o.cookie ?? null, ua: o.ua ?? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/605.1", memberToken: o.member ?? null }, NOW + (o.at ?? 0));
  const inbox = async () => ((await T.loadState()).inbox?.mem_jordan ?? []).filter((x) => x.kind === "case");
  const linkA = async () => (await S.listLinks(J, "ev_jordan_ready")).links.find((l) => l.id === a.id)!;
  check("before any open: Not opened yet, no bell line", Ty.opensLine(await linkA(), NOW) === "Not opened yet" && (await inbox()).length === 0);
  const own = await beacon(toks[0], [{ t: "open" }], { member: J });
  check("the member's own visit (signed in as the owner) is never counted", own.status === 200 && own.body.own === true && (await linkA()).opens === 0);
  const bot = await beacon(toks[0], [{ t: "open" }], { ua: "Slackbot-LinkExpanding 1.0" });
  check("a link-preview robot is never counted", bot.body.counted === false && (await linkA()).opens === 0);
  const first = await beacon(toks[0], [{ t: "open" }, { t: "reach", id: "top" }]);
  const ck = first.cookie!;
  check("the first open: counted, and a first-party reader id comes back as the cookie (43 characters)", first.status === 200 && first.body.counted === true && /^[A-Za-z0-9_-]{43}$/.test(ck));
  let st1 = (await T.loadState()).caseShare!.mem_jordan.find((l) => l.id === a.id)!;
  check("the reader is kept by a hash of the id, never the id itself", st1.readers.length === 1 && st1.readers[0].k !== ck && st1.readers[0].k.length === 16 && !JSON.stringify(st1).includes(ck));
  check("the first open is a bell line for the member: the prospect's name, the case, kind case, to Evidence Bank", (await inbox()).length === 1 && (await inbox())[0].line === "Dana Park opened your case study" && (await inbox())[0].sub === "One sales process and a forecast that holds" && (await inbox())[0].href === "/?p=evidence", await inbox());
  await beacon(toks[0], [{ t: "open" }], { cookie: ck, at: 60_000 });
  check("a reload inside 10 minutes is the same open", (await linkA()).opens === 1);
  await beacon(toks[0], [{ t: "sec", ms: 600_000 }], { cookie: ck, at: 75_000 });
  check("seconds: a beacon adds at most 60", (await linkA()).secs === 60, (await linkA()).secs);
  await beacon(toks[0], [{ t: "sec", ms: 30_000 }], { cookie: ck, at: 80_000 });
  check("seconds: never more than the time that passed since the last believed beacon (5 s and 2 s of slack)", (await linkA()).secs === 67, (await linkA()).secs);
  await beacon(toks[0], [{ t: "sec", ms: 30_000 }, { t: "reach", id: "did" }, { t: "reach", id: "results" }, { t: "reach", id: "nope" }, { t: "reach", id: "__proto__" }], { cookie: ck, at: 140_000 });
  const la = await linkA();
  check("sections reached: from the page's fixed list only, in page order", JSON.stringify(la.reached) === JSON.stringify(["top", "results", "did"]), la.reached);
  check("in words: Read to what was done", Ty.reachedLine(la.reached) === "Read to what was done");
  check("a bad beacon: nothing to record (400), a token in the wrong shape (404)", (await beacon(toks[0], [])).status === 400 && (await beacon("nope", [{ t: "open" }])).status === 404);
  await beacon(toks[0], [{ t: "open" }], { cookie: ck, at: 3 * 3_600_000 });
  const back1 = await linkA();
  check("the same reader back later: a second open, a return", back1.opens === 2 && back1.returns === 1 && back1.newReaders === 0, back1);
  check("a return is a bell line: is back on your case study", (await inbox()).some((x) => x.line === "Dana Park is back on your case study" && /Opened 2 times/.test(x.sub ?? "")));
  await beacon(toks[0], [{ t: "open" }], { cookie: ck, at: 4 * 3_600_000 });
  check("a return alert at most once in 6 hours", (await linkA()).opens === 3 && (await inbox()).filter((x) => /is back/.test(x.line)).length === 1);
  const other = await beacon(toks[0], [{ t: "open" }], { at: 4 * 3_600_000 + 60_000 });
  const fw = await linkA();
  check("a new reader on the same link: likely forwarded", !!other.cookie && other.cookie !== ck && fw.newReaders === 1 && Ty.forwardLine(fw.newReaders) === "1 new reader: likely forwarded");
  check("a new reader is a bell line: Someone new opened Dana Park's link", (await inbox()).some((x) => x.line === "Someone new opened Dana Park's link" && /^Likely forwarded/.test(x.sub ?? "")));
  check("in one line: Opened 4 times, 2 min total, last today", Ty.opensLine(fw, NOW + 5 * 3_600_000) === "Opened 4 times, 2 min total, last today", Ty.opensLine(fw, NOW + 5 * 3_600_000));
  check("Riley's bell has none of it", !((await T.loadState()).inbox?.mem_riley ?? []).length);

  console.log("\nHome's Follow up now");
  const mv = (await S.shareMoves(J, NOW + 5 * 3_600_000)).moves;
  check("a move for the prospect who opened it, with what the member needs to follow up", mv.length === 1 && mv[0].linkId === a.id && mv[0].name === "Dana Park" && mv[0].email === "dana@acmerobotics.example" && mv[0].opens === 4, mv);
  check("its words: Dana Park opened your case study 4 times.", Ty.moveHead(mv[0]) === "Dana Park opened your case study 4 times.");
  check("its line: under 12 words, names the time and the forward", Ty.moveLine(mv[0], NOW + 5 * 3_600_000) === "2 min on it, last opened today. Likely forwarded." && Ty.moveLine(mv[0], NOW).split(/\s+/).length <= 12, Ty.moveLine(mv[0], NOW + 5 * 3_600_000));
  check("Follow up now opens the member's own email, addressed to the prospect (Merlin sends nothing)", Ty.followUpHref(mv[0])!.startsWith("mailto:dana%40acmerobotics.example?subject=Following%20up"));
  check("Riley's Home has no move from Jordan's link", (await S.shareMoves(R, NOW)).moves.length === 0);
  await S.changeLink(J, a.id, { done: true }, {}, NOW + 5 * 3_600_000);
  check("Mark done: the move goes", (await S.shareMoves(J, NOW + 5 * 3_600_000)).moves.length === 0);
  await beacon(toks[0], [{ t: "open" }], { cookie: ck, at: 12 * 3_600_000 });
  check("a new open brings it back", (await S.shareMoves(J, NOW + 12 * 3_600_000)).moves.length === 1);
  check("after 3 days the move is gone on its own", (await S.shareMoves(J, NOW + 12 * 3_600_000 + 3 * DAY + 60_000)).moves.length === 0);
  const homeSrc = src("app/post/ui3/Home.tsx");
  check("Home draws the read alerts right under the deal moves, below the Late card that leads the page", homeSrc.indexOf("<CaseOpens />") > homeSrc.indexOf("<DealMoves moves={deals} pipe={pipe} />") && homeSrc.indexOf("<CaseOpens />") > homeSrc.indexOf("<LateMoves") && homeSrc.indexOf("<LateMoves") > 0);
  check("the bell takes the new kind and opens Evidence Bank", src("lib/inbox.ts").includes('"case"') && /p === "alerts" \|\| p === "workflows" \|\| !p \|\| !ui\) return go\.alerts\(\);\s*ui\.openPage\(p as never\)/.test(src("app/post/shell/Bell.tsx")));

  console.log("\nEach member's own");
  check("Riley can't change, turn off or remove Jordan's link", (await refused(S.changeLink(R, a.id, { on: false })))?.status === 404 && (await refused(S.removeLink(R, a.id)))?.status === 404 && (await refused(S.changeLink(R, "sl_notarealone1", { on: false })))?.status === 404);
  check("Riley's list has none of Jordan's links", (await S.listLinks(R, "")).links.length === 0);
  const rView = JSON.stringify(await T.buildView(R, { fresh: true }));
  check("Riley's table carries nothing of it", !rView.includes(toks[0]) && !rView.includes("Dana Park") && !rView.includes(a.id));
  const exp = JSON.stringify(await T.exportState());
  check("the admin export leaves the whole part out", !exp.includes('"caseShare"') && !exp.includes(toks[0]) && !exp.includes("Dana Park"));

  console.log("\nTurned off, no longer ready, off Pro");
  const off = await S.changeLink(J, b.id, { on: false });
  check("the member turns a link off", off.on === false && (await S.casePage(toks[1], NOW)).status === "off");
  check("a turned-off link records nothing (410)", (await beacon(toks[1], [{ t: "open" }])).status === 410);
  check("it can come back on", (await S.changeLink(J, b.id, { on: true })).on && (await S.casePage(toks[1], NOW)).status === "ok");
  check("only a turned-off link can be removed", (await refused(S.removeLink(J, b.id)))?.status === 400);
  await S.changeLink(J, b.id, { on: false });
  await S.removeLink(J, b.id);
  check("removed: gone from the list, the page off", !(await S.listLinks(J, "")).links.some((l) => l.id === b.id) && (await S.casePage(toks[1], NOW)).status === "off");
  const fz = await S.createLink(U, { caseId: "ev_ultra_ready", name: "Kim Vale" });
  const ftok = fz.url.split("/c/")[1];
  await T.tableInternals.mutate((s) => void (s.billing!.members.mem_ultra = { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-40 * DAY) }));
  check("the owner off Pro: the page reads no longer shared, and nothing is recorded", (await S.casePage(ftok, NOW)).status === "off" && (await beacon(ftok, [{ t: "open" }])).status === 410);
  check("off Pro the member can still turn a link off", (await S.changeLink(U, fz.id, { on: false })).on === false);
  check("but not back on", (await refused(S.changeLink(U, fz.id, { on: true })))?.status === 403);
  await T.tableInternals.mutate((s) => {
    const c = s.evidence!.mem_jordan.find((x) => x.id === "ev_jordan_ready")!;
    c.status = "draft";
  });
  check("the case back to a draft: the page reads no longer shared", (await S.casePage(toks[0], NOW)).status === "off");
  await T.tableInternals.mutate((s) => void (s.evidence!.mem_jordan.find((x) => x.id === "ev_jordan_ready")!.status = "ready"));

  console.log("\nThe words");
  const v0 = { opens: 2, secs: 240, lastAt: new Date(Date.UTC(2026, 11, 15, 15)).toISOString() };
  check('"Opened twice, 4 min total, last Tuesday"', Ty.opensLine(v0, Date.UTC(2026, 11, 17, 12)) === "Opened twice, 4 min total, last Tuesday", Ty.opensLine(v0, Date.UTC(2026, 11, 17, 12)));
  check("once, under a minute, yesterday; an older one by its date", Ty.opensLine({ opens: 1, secs: 20, lastAt: new Date(Date.UTC(2026, 11, 16, 9)).toISOString() }, Date.UTC(2026, 11, 17, 12)) === "Opened once, under a minute total, last yesterday" && Ty.dayWords(new Date(Date.UTC(2026, 11, 1)).toISOString(), Date.UTC(2026, 11, 17)) === "Dec 1");
  check("an hour and more", Ty.secsWords(3900) === "1 hr 5 min" && Ty.secsWords(7200) === "2 hr");
  check("the member's time zone decides the day", Ty.dayWords("2026-12-17T02:00:00.000Z", Date.UTC(2026, 11, 17, 12), -300) === "yesterday" && Ty.dayWords("2026-12-17T02:00:00.000Z", Date.UTC(2026, 11, 17, 12), 0) === "today");
  check("the company field takes a name or a website in any form", Ty.companyWords("www.Salesforce.com") === "salesforce.com" && Ty.companyWords("https://salesforce.com/x") === "salesforce.com" && Ty.companyWords("Acme Robotics") === "Acme Robotics");

  console.log("\nAccount closure");
  await T.tableInternals.mutate((s, sd) => void T.tableInternals.purgeMember(s, sd, "mem_jordan", new Date().toISOString()));
  const after = await T.loadState();
  check("purge deletes every link and what its pages saw; the pages read no longer shared", !after.caseShare?.mem_jordan && !JSON.stringify(after.caseShare ?? {}).includes("Dana Park") && (await S.casePage(toks[2], NOW)).status === "off");
}

/* ---------- the source: copy rules, short cards, privacy ---------- */

function sourceChecks() {
  console.log("\nThe source");
  const files = ["app/c/[token]/page.tsx", "app/c/Tracker.tsx", "app/post/ui3/work/evidence/share/ShareSheet.tsx", "app/post/ui3/work/evidence/share/CaseOpens.tsx", "app/post/ui3/work/evidence/share/api.ts", "lib/caseShare/types.ts", "lib/caseShare/store.ts"];
  const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[\s;,(])\/\/[^\n]*/g, "$1");
  const strs = files.map((f) => [...strip(src(f)).matchAll(/"([^"\n]*)"|`([^`]*)`|>([^<>{}]+)</g)].map((m) => m[1] ?? m[2] ?? m[3]).join("\n")).join("\n");
  check("no em dash", !EM_DASH.test(strs), strs.match(/.{0,30}—.{0,30}/)?.[0]);
  check("no AI words, no we", !AI_WORD.test(strs.replace(AI_NAMES, "")) && !WE_ANY.test(strs.replace(/\bus\b(?=\.(?:example|com))/g, "")), strs.match(/.{0,30}(\bAI\b|\b[Ww]e\b|\b[Oo]ur\b).{0,30}/)?.[0]);
  check("LinkedIn never named", !/LinkedIn/i.test(strs));
  check("no headline opens with a bare It or This", !/>\s*(It|This) (is|was|has|needs)\b/.test(strs) && !/"(It|This) (is|was|has|needs)\b/.test(strs));
  const page = src("app/c/[token]/page.tsx");
  check("the public page is noindex (index and follow off) and sends no referrer", /robots: \{ index: false, follow: false/.test(page) && /referrer: "no-referrer"/.test(page));
  check("robots.txt keeps /c/ out of search", src("app/robots.ts").includes('"/c/"'));
  check("the public page says the sender sees when it is opened", page.includes("VIEW_NOTE(f.first)") && src("lib/caseShare/types.ts").includes("sees when this page is opened."));
  check("the public page has a small Made with Merlin footer, and no script but its own", page.includes("Made with Merlin") && !/<script|googletagmanager|analytics|segment|hotjar|https?:\/\//i.test(page.replace(/http:\/\/case\.local\//, "")));
  const tr = src("app/c/Tracker.tsx");
  check("the tracker reports to Merlin's own /api/c only, visibility-based", tr.includes('const URL = "/api/c"') && !/https?:\/\//.test(tr.replace(/^\s*\*.*$/gm, "")) && tr.includes("visibilitychange") && tr.includes("document.visibilityState"));
  const beaconRoute = src("app/api/c/route.ts");
  check("the beacon route: rate limited by address, link and reader; token checked before anything; first-party HttpOnly cookie on /api/c", /limited\(`cs-ip:/.test(beaconRoute) && /limited\(`cs-link:/.test(beaconRoute) && /limited\(`cs-dev:/.test(beaconRoute) && beaconRoute.indexOf("isPageKey(b.token") < beaconRoute.indexOf("recordBeacon(") && /httpOnly: true/.test(beaconRoute) && /path: "\/api\/c"/.test(beaconRoute) && /sameSite: "lax"/.test(beaconRoute));
  check("the page itself is rate limited by address and token", /limited\(`cs-open:\$\{ip\}`, 60, 60_000\)/.test(page) && /limited\(`cs-tok:/.test(page));
  const sheet = src("app/post/ui3/work/evidence/share/ShareSheet.tsx");
  check("the Share sheet: one link a prospect (name, optional company and email), Hide the client's name off by default", sheet.includes("Who is it for?") && sheet.includes("Their company (optional)") && sheet.includes("Their email (optional)") && sheet.includes("Hide the client&apos;s name") && /useState\(false\);\s*const \[busy/.test(sheet.slice(sheet.indexOf("const [hide, setHide]") - 5)));
  check("no consent tick: the client is named by default", !/agreed|consent|permission/i.test(sheet));
  check("the sheet never sends: Copy link, Email it (the member's own mail app), Preview", sheet.includes("Copy link") && sheet.includes("Email it") && sheet.includes("Preview") && !/\/api\/send|sendNow/.test(sheet));
  check("off Pro the sheet shows what sharing is and the way to it, never a dead control", sheet.includes('title="Sharing is on Pro"') && sheet.includes("openPlans("));
  check("buttons in 2 to 4 words", ["Make their link", "Copy link", "Email it", "Turn it on", "Follow up now", "Mark done", "See Pro"].every((b) => b.split(" ").length >= 2 && b.split(" ").length <= 4));
  const opens = src("app/post/ui3/work/evidence/share/CaseOpens.tsx");
  check("Home's card: a tab label, one headline, rows of one fact and one line, two buttons", opens.includes('className="m-eyebrow tab forest">Read alerts<') && (opens.match(/className="m-h3"/g) ?? []).length === 1 && opens.includes("Follow up now") && opens.includes("Mark done"));
  const ev = src("app/post/ui3/work/evidence/EvidencePage.tsx");
  check("Evidence Bank: a Share button on a ready case only", /\{st\.tone === "ready" \? <ShareButton study=\{x\} onOpen=\{setSharing\} \/> : null\}/.test(ev) && ev.includes("<ShareSheet study={sharing}"));
  const table = src("lib/table.ts");
  check("lib/table.ts: the part is private, out of the export, purged on closure", table.includes("caseShare?: CaseShareState;") && table.includes("caseShare: _caseShare,") && table.includes("forgetMemberShares(s.caseShare, id);"));
  check("docs/data-flows.md says what is kept and who sees it", /State\.caseShare\[memberId\]/.test(src("docs/data-flows.md")) && /never the IP address/.test(src("docs/data-flows.md")));
  check("Free sees what sharing is on Evidence Bank's upgrade screen", /h: "Share with prospects"/.test(src("app/post/evidence/evidenceModel.ts")));
  check("no Confirmed by client mark: Merlin has no way for a client to confirm a quote yet", !/Confirmed by client/.test(strs));
}

/* ---------- over HTTP and in Chromium ---------- */

function findPlaywright(): typeof import("playwright") | null {
  const require = createRequire(import.meta.url);
  const tries = ["playwright", ...(process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean).map((p) => path.join(p, "playwright"))];
  try {
    const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
    if (g) tries.push(path.join(g, "playwright"));
  } catch {}
  for (const p of tries) {
    try {
      return require(p);
    } catch {}
  }
  return null;
}

async function served() {
  const PORT = Number(process.env.CASE_SHARE_PORT || process.env.PORT || 5881);
  const BASE = `http://127.0.0.1:${PORT}`;
  const sdir = mkdtempSync(path.join(tmpdir(), "rn-caseshare-http-"));
  writeData(sdir);
  const env: NodeJS.ProcessEnv = { ...process.env, ...BILLING_ENV, RN_DATA_DIR: sdir, RN_INTEL_SEED: path.join(sdir, "intel-seed.json"), RN_PUBLIC_URL: "", RN_STARTER_CREDITS: "25", RN_SCAN_TEST: "1", RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_FREE_COMPANY: "off", RN_UI2: "on", RN_UI3: "on" };
  for (const k of ["RN_INTEL_SEED_KEY", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_GOOGLE"]) delete env[k];
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  try {
    let up = false;
    for (let k = 0; k < 120 && !up; k++) {
      try {
        up = (await realFetch(`${BASE}/api/health`)).ok;
      } catch {}
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    check("the server is up", up, log.slice(-400));
    if (!up) return;
    console.log("\nOver HTTP");
    const api = (token: string | null, body?: unknown, q = "") =>
      realFetch(`${BASE}/api/case-share${q}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(token ? { cookie: `rn_table=${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    check("signed out: 401", (await api(null, undefined, "?caseId=x")).status === 401);
    const fr = await api(F, { op: "create", caseId: "ev_free_ready", name: "Dana Park" });
    check("Free over HTTP: 403 with the upgrade link", fr.status === 403 && typeof (await fr.json()).upgrade === "string");
    const mk = await api(J, { op: "create", caseId: "ev_jordan_ready", name: "Dana Park", company: "Acme Robotics", email: "dana@acmerobotics.example" });
    const link = (await mk.json()) as { id: string; url: string };
    check("a link made over HTTP", mk.status === 200 && /\/c\/[A-Za-z0-9_-]{32}$/.test(link.url), link);
    const token = link.url.split("/c/")[1];
    const page = await realFetch(`${BASE}/c/${token}`);
    const html = await page.text();
    check("the page: noindex in its meta", /<meta name="robots" content="noindex, nofollow/.test(html), html.match(/<meta name="robots"[^>]*>/)?.[0]);
    check("the page names the client and the sender, never an email or the prospect", html.includes("Northwind Clinics") && html.includes("Jordan Avery") && !/@example\.com|Dana Park|acmerobotics|mem_jordan|ev_jordan/.test(html));
    check("the page says Jordan sees when it is opened, and Made with Merlin", html.includes("Jordan sees when this page is opened.") && html.includes("Made with Merlin"));
    const robots = await (await realFetch(`${BASE}/robots.txt`)).text();
    check("robots.txt disallows /c/", /Disallow: \/c\//.test(robots));
    const b1 = await realFetch(`${BASE}/api/c`, { method: "POST", headers: { "content-type": "text/plain", "user-agent": "Mozilla/5.0" }, body: JSON.stringify({ token, events: [{ t: "open" }] }) });
    const setC = b1.headers.get("set-cookie") ?? "";
    check("the beacon: counted, a first-party HttpOnly cookie on /api/c, noindex", b1.status === 200 && /rn_cv=/.test(setC) && /HttpOnly/i.test(setC) && /Path=\/api\/c/.test(setC) && /SameSite=lax/i.test(setC) && (b1.headers.get("x-robots-tag") ?? "").includes("noindex"), setC);
    check("the beacon refuses a token in the wrong shape (404) and too much at once (413)", (await realFetch(`${BASE}/api/c`, { method: "POST", body: JSON.stringify({ token: "x", events: [{ t: "open" }] }) })).status === 404 && (await realFetch(`${BASE}/api/c`, { method: "POST", body: JSON.stringify({ token, events: [{ t: "sec", ms: 1, pad: "x".repeat(5000) }] }) })).status === 413);
    let codes: number[] = [];
    const fake = "Z".repeat(32);
    for (let k = 0; k < 62; k++) codes.push((await realFetch(`${BASE}/api/c`, { method: "POST", headers: { "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify({ token: fake, events: [{ t: "open" }] }) })).status);
    check("the beacon is rate limited by link: 60 a minute, then 429", codes.slice(0, 60).every((c) => c === 410) && codes.slice(60).every((c) => c === 429), codes.slice(55));
    const lst = (await (await api(J, undefined, "?caseId=ev_jordan_ready")).json()) as { links: { opens: number }[] };
    check("the open shows in the member's list", lst.links[0]?.opens === 1, lst);
    const mvs = (await (await api(J, undefined, "?moves=1")).json()) as { moves: { name: string }[] };
    check("and as Home's move, to the member alone", mvs.moves[0]?.name === "Dana Park" && ((await (await api(R, undefined, "?moves=1")).json()) as { moves: unknown[] }).moves.length === 0);

    const pw = findPlaywright();
    if (!pw) {
      console.log("SKIP the browser checks: Playwright isn't installed here.");
    } else {
      console.log("\nIn Chromium");
      const shots = process.env.SHOTS_DIR || "";
      if (shots) mkdirSync(shots, { recursive: true });
      const shot = async (p: import("playwright").Page, name: string) => shots && (await p.screenshot({ path: path.join(shots, `share-${name}.png`), fullPage: true }));
      const browser = await pw.chromium.launch({ args: ["--no-proxy-server"] });
      try {
        const noSideways = (p: import("playwright").Page) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        // A prospect on a phone.
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        const pg = await ctx.newPage();
        const outside: string[] = [];
        pg.on("request", (r) => !r.url().startsWith(BASE) && !r.url().startsWith("data:") && outside.push(r.url()));
        await pg.goto(`${BASE}/c/${token}`);
        await pg.waitForTimeout(800);
        check("390: the public page has no sideways scroll", await noSideways(pg));
        check("the public page asks nothing of any other site", outside.length === 0, outside);
        await shot(pg, "public-390");
        await pg.mouse.wheel(0, 3000);
        await pg.waitForTimeout(600);
        await pg.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await ctx.close();
        const dctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const dp = await dctx.newPage();
        await dp.goto(`${BASE}/c/${token}`);
        await dp.waitForTimeout(500);
        check("1440: the public page has no sideways scroll", await noSideways(dp));
        await shot(dp, "public-desktop");
        await dctx.close();
        // The member: Evidence Bank's Share sheet at 390.
        const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        await mctx.addCookies([{ name: "rn_table", value: J, url: BASE }]);
        const mp = await mctx.newPage();
        await mp.goto(`${BASE}/?p=evidence`);
        const btn = mp.locator('[data-share-case="ev_jordan_ready"]').first();
        const got = await btn.waitFor({ timeout: 30_000 }).then(() => true).catch(() => false);
        check("Evidence Bank shows Share on the ready case", got, log.slice(-300));
        if (got) {
          await btn.click();
          await mp.waitForSelector("[data-share-new]", { timeout: 10_000 });
          await mp.fill("[data-share-new] input >> nth=0", "Lee Moss");
          await mp.fill("[data-share-new] input >> nth=1", "Birchway Health");
          await mp.waitForTimeout(200);
          check("390: the Share sheet has no sideways scroll", await noSideways(mp));
          if (shots) await mp.screenshot({ path: path.join(shots, "share-sheet-390.png") });
          await mp.click("[data-share-new] button[type=submit]");
          await mp.waitForSelector('[data-link] >> text="Lee Moss"', { timeout: 10_000 });
          const rows = await mp.locator("[data-link]").count();
          check("the new link joins the list, Dana's open on hers", rows === 2 && (await mp.locator("[data-opens]").allInnerTexts()).some((t) => /^Opened once/.test(t)), await mp.locator("[data-opens]").allInnerTexts());
          const taps = await mp.evaluate(() => [...document.querySelectorAll<HTMLElement>(".cs3-acts .m-btn, .cs3-make")].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().height));
          check("44px taps in the sheet", taps.length > 0 && taps.every((hh) => hh >= 43.5), taps);
          if (shots) {
            await mp.locator("[data-share-links]").scrollIntoViewIfNeeded();
            await mp.waitForTimeout(200);
            await mp.screenshot({ path: path.join(shots, "share-links-390.png") });
          }
        }
        const dm = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await dm.addCookies([{ name: "rn_table", value: J, url: BASE }]);
        const dmp = await dm.newPage();
        await dmp.goto(`${BASE}/?p=evidence`);
        if (await dmp.locator('[data-share-case="ev_jordan_ready"]').first().waitFor({ timeout: 30_000 }).then(() => true).catch(() => false)) {
          await dmp.locator('[data-share-case="ev_jordan_ready"]').first().click();
          await dmp.waitForSelector("[data-link]", { timeout: 10_000 });
          await dmp.waitForTimeout(300);
          if (shots) await dmp.screenshot({ path: path.join(shots, "share-links-desktop.png") });
        }
        await dm.close();
        // Home's read alert at 390.
        const hp = await mctx.newPage();
        await hp.goto(`${BASE}/`);
        const hasMove = await hp.locator('[data-follow="case"]').waitFor({ timeout: 30_000 }).then(() => true).catch(() => false);
        // Changed (the daily loop, owner Dec 22, 2026): from the end of set-up on, the read is a row in Home's Follow up list.
        check("Home shows the read alert with Follow up", hasMove && /opened your case study/.test(await hp.locator('[data-follow="case"]').first().innerText()) && (await hp.locator('[data-follow="case"] [data-follow-go]').first().innerText()).trim() === "Follow up");
        if (hasMove) {
          check("390: Home with the read alert has no sideways scroll", await noSideways(hp));
          await hp.locator('[data-follow="case"]').scrollIntoViewIfNeeded();
          const bx = await hp.locator('[data-follow="case"]').boundingBox();
          if (shots && bx) await hp.screenshot({ path: path.join(shots, "share-home-390.png"), fullPage: true, clip: { x: 0, y: Math.max(0, bx.y - 48), width: 390, height: bx.height + 64 } });
        }
        // Turned off: the plain page.
        await api(J, { op: "change", id: link.id, on: false });
        const op = await mctx.newPage();
        await mctx.clearCookies();
        await op.goto(`${BASE}/c/${token}`);
        check("turned off: This page is no longer shared, and nothing of the case", (await op.locator("h1").innerText()) === "This page is no longer shared" && !(await op.content()).includes("Northwind"));
        await mctx.close();
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.kill();
    rmSync(sdir, { recursive: true, force: true });
  }
}

try {
  await inProcess();
  sourceChecks();
  if (process.env.CASE_SHARE_HTTP !== "0") await served();
} catch (e) {
  failures++;
  console.log(`FAIL the run threw: ${(e as Error).stack ?? e}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
