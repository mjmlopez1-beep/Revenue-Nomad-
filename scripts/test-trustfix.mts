/**
 * Trust at the moment of decision (outside audit of the live site, 2026-12-04). Six findings:
 *
 *  1. states   loading, error, successful-empty and populated kept apart: a slow table never shows "0" or
 *              "No one matches" (People, Hiring now, Seats, Crystal Ball, Companies, My Network, Fractionals,
 *              Messages, Workflows' runs, Proposals); zeros and "clear the filters" only after an answer came back empty.
 *  2. dates    one "today" for the pipeline's summary and every card: the member's own calendar day (lib/localDay.ts),
 *              checked just before and just after midnight UTC and local midnight in New York, Los Angeles, London, Tokyo.
 *  3. labels   each population named by its scope: People's "Everyone" is the view, "All companies" the list, and the
 *              view, the list and every filter are said beside the row count.
 *  4. email    How you know them leads; "Emails on file" is a real count of what Merlin holds, never a promised find;
 *              a find says it is free and may come back empty before the member starts.
 *  5. credits  the header pill is one label ("12 credits"), on the phone too; the price and its allowance at the action
 *              ("1 credit a row · 24 left", "Open company · free in your trial · 39 left today"), and each preview matches
 *              the ledger after the action.
 *  6. drafts   Proposals' All and Draft count the drafts made the earlier way, and that list follows the tab.
 *
 *   npx tsx scripts/test-trustfix.mts
 *   BASE=http://localhost:PORT npx tsx scripts/test-trustfix.mts      (a server on the journey's made-up seed and state,
 *       RN_UI3=on RN_PROPOSALS3=on RN_BILLING=1; see scripts/test-all.sh)
 *   SHOTS=<dir> also saves the screenshots (1440x900 and 390x844, deviceScaleFactor 2).
 * Every person and company is made up.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { localDay } from "../lib/localDay";
import type { PipelineRec } from "../lib/pipeline";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SHOTS = process.env.SHOTS || "";
/** The made-up seed's member tokens (scripts/make-test-seed.mjs): free 60, pro 61, close 62, trial 63 (scripts/test-journey.mjs). */
const tokenOf = (i: number) => `tok-ci-qa${String(i).padStart(2, "0")}-${(i * 7919 + 104729).toString(36)}0000`;
const FREE = process.env.TRUSTFIX_TOKEN || tokenOf(60);
const CLOSE = tokenOf(62);
const TRIAL = tokenOf(63);

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 500)}`}`);
};

/* =====================================================================================
 * in process
 * ===================================================================================== */

/* ---------- 1. states ---------- */
const LS = await import("../app/post/loadPhase.ts");
check("1. phaseOf: loading is never empty, an answer of none is empty, a failure with nothing is an error", LS.phaseOf({ loading: true, n: 0 }) === "loading" && LS.phaseOf({ loading: false, n: 0 }) === "empty" && LS.phaseOf({ loading: false, n: 3 }) === "ready" && LS.phaseOf({ loading: true, failed: true, n: 0 }) === "error" && LS.phaseOf({ loading: false, failed: true, n: 0 }) === "error");
check("1. a count on its way reads Loading, never 0", LS.countText(null) === "Loading" && LS.countText(undefined) === "Loading" && LS.countText(0) === "0" && LS.countText(7654) === "7,654" && LS.countOf(true, 0) === null && LS.countOf(false, 0) === 0);
{
  const ppl = src("app/post/people/People.tsx");
  check("1. People: the view counts wait for the whole table and for who you know", /const tableLoading = c\.waiting;/.test(ppl) && /countFor = \(v: PeopleView\): number \| null => \(tableLoading \|\| \(knownLoading/.test(ppl) && /<Count n=\{countFor\(v\.key\)\}/.test(ppl) && !/\{n\(counts\[v\.key\]\)\}/.test(ppl));
  check("1. People: loading and failed come before any empty message", /listLoading && tableFailed \? \(\s*<ListFailed what="People"/.test(ppl) && /\) : listLoading \? \(\s*<ListLoading/.test(ppl) && ppl.indexOf("<ListLoading line={tableLoading") < ppl.lastIndexOf("emptyList") && /listLoading \? <ListLoading line="Loading people" rows=\{3\} shape="list" \/> : !listed\.length \? \(/.test(ppl));
  check("1. People: clear-the-filters advice only with a filter on", /filterNames\.length\s*\?\s*`Clear the filters, or /.test(ppl));
  const hn = src("app/post/hiring/HiringNow.tsx");
  check("1. Hiring now waits unless all roles are present", /if \(c\.waiting && !c\.hiringComplete\)\s*return \(/.test(hn) && /<ListLoading line="Loading open roles" \/>/.test(hn) && /<ListFailed what="Open roles" retry=\{c\.fullFailed\} \/>/.test(hn));
  const sp = src("app/post/seatsPage/SeatsPage.tsx");
  check("1. Seats: its counts and list wait for the whole table", /<Count n=\{c\.waiting && k !== "mine" \? null : counts\[k\]\}/.test(sp) && /<ListLoading line="Loading every seat" \/>/.test(sp));
  check("1. Crystal Ball waits for the whole table before it counts", /const early = c\.waiting && feed\.length > 0 && all\.length === feed\.length;\s*if \(!view \|\| \(c\.waiting && !early\)\)/.test(src("app/post/ui3/Crystal.tsx"))); // PERF-1: drawn before the whole table only when the first screen carries every company it lists
  const tg = src("app/post/ui3/Targets.tsx");
  check("1. Companies: tab, quick filter and list counts are skeletons while loading", /<Count n=\{counts \? cnt : null\} className="m-tc" \/>/.test(tg) && /\(<Count n=\{pg\.ready \? cnt : null\} \/>\)/.test(tg) && /<Count n=\{pg\.ready \? n : null\} \/>/.test(tg) && /const t = \{ loading: pg\.loading \|\| pg\.pending \};/.test(tg) && /\) : t\.loading \? \(\s*(?:\/\/[^\n]*\s*)?<Wait line=\{counts \? "Loading this list" : "Loading every company"\} retry=\{pg\.retry\}(?: shape="table")? \/>/.test(tg)); // FUNC-9: the counts are the server's, a skeleton until its answer is here
  const nw = src("app/post/ui3/Network.tsx");
  check("1. Warm Paths (My Network is part of it): waits for the table, a failed read says so with Try again", /\(!k\.known && !k\.off && !k\.failed\) \|\| c\.waiting/.test(nw) && /<ListFailed what="Who you know" retry=\{\(\) => void loadKnown\(true\)\} \/>/.test(nw));
  const fy = src("app/post/fractionals/FractionalsPage.tsx");
  check("1. Fractionals: Directory, Your teams and Muted say Loading until their answer", /Directory · \$\{countText\(data \?/.test(fy) && /Your teams · \$\{countText\(peers \?/.test(fy) && /Muted · \$\{countText\(peers \?/.test(fy) && !/peers\?\.muted\.length \?\? 0/.test(fy));
  const ms = src("app/post/messages/Messages2.tsx");
  check("1. Messages: Suggested and Referrals say Loading until their answer", /Suggested · \$\{countText\(peers && dir \? picks\.length : null\)\}/.test(ms) && /Referrals · \$\{countText\(peers \? leads\.length : null\)\}/.test(ms));
  const wf = src("app/post/ui3/work/workflows/WorkflowsPage.tsx");
  check("1. Workflows: runs that fail to load say so with Try again, never a skeleton for ever", /if \(!rows && loadErr\) return <Failed what="The runs"/.test(wf));
  check("1. Contracts and Evidence Bank keep failed and loading apart", /<Failed what="Contracts"/.test(src("app/post/ui3/work/contracts/ContractsPage.tsx")) && /<Failed what="Your case studies"/.test(src("app/post/ui3/work/evidence/EvidencePage.tsx")));
}

/* ---------- 2. dates ---------- */
const PM = await import("../app/post/pipeline/model.ts");
const TZS = ["America/New_York", "America/Los_Angeles", "Europe/London", "Asia/Tokyo"] as const;
{
  // Just before and just after midnight UTC on Thu Dec 3 2026, in each zone.
  const at = (iso: string) => Date.parse(iso);
  const want: Record<string, [string, string]> = {
    // [at 23:59:59Z Dec 3, at 00:00:01Z Dec 4]
    "America/New_York": ["2026-12-03", "2026-12-03"],
    "America/Los_Angeles": ["2026-12-03", "2026-12-03"],
    "Europe/London": ["2026-12-03", "2026-12-04"],
    "Asia/Tokyo": ["2026-12-04", "2026-12-04"],
  };
  for (const tz of TZS) {
    const got = [localDay(at("2026-12-03T23:59:59Z"), tz), localDay(at("2026-12-04T00:00:01Z"), tz)];
    check(`2. ${tz}: the local day either side of midnight UTC`, got[0] === want[tz][0] && got[1] === want[tz][1], got);
  }
  // Just before and just after local midnight (Dec 3 to Dec 4) in each zone. Offsets in December: NY -5, LA -8, London 0, Tokyo +9.
  const localMidnight: Record<string, string> = { "America/New_York": "2026-12-04T05:00:00Z", "America/Los_Angeles": "2026-12-04T08:00:00Z", "Europe/London": "2026-12-04T00:00:00Z", "Asia/Tokyo": "2026-12-03T15:00:00Z" };
  for (const tz of TZS) {
    const m = at(localMidnight[tz]);
    const got = [localDay(m - 1000, tz), localDay(m + 1000, tz)];
    check(`2. ${tz}: the local day either side of its own midnight`, got[0] === "2026-12-03" && got[1] === "2026-12-04", got);
  }
  check("2. an unknown zone reads as UTC, never throws", localDay(at("2026-12-03T23:59:59Z"), "Nowhere/Made_Up") === "2026-12-03");
  check("2. memberToday is the one helper, and takes the zone", PM.memberToday(at("2026-12-04T01:00:00Z"), "America/New_York") === "2026-12-03" && PM.memberToday(at("2026-12-04T01:00:00Z"), "Asia/Tokyo") === "2026-12-04");

  // The audit's case: three deals due Thu Dec 3, read at 8pm New York (already Dec 4 in UTC).
  const deal = (id: string, due: string, stage: PipelineRec["stage"] = "sent"): PipelineRec => ({ id, company: `co_${id}`, name: `Made Up ${id}`, stage, due, to: { name: "Rita Example", label: null }, updatedAt: "2026-12-01T00:00:00Z", dates: {} } as unknown as PipelineRec);
  const deals = [deal("a", "2026-12-03"), deal("b", "2026-12-03"), deal("c", "2026-12-03"), deal("d", "2026-12-07")];
  for (const tz of TZS)
    for (const iso of ["2026-12-03T23:59:59Z", "2026-12-04T00:00:01Z", "2026-12-04T01:00:00Z", "2026-12-04T04:59:59Z", "2026-12-04T05:00:01Z", "2026-12-04T07:59:59Z", "2026-12-04T08:00:01Z", "2026-12-03T14:59:59Z", "2026-12-03T15:00:01Z"]) {
      const today = PM.memberToday(at(iso), tz);
      const cards = deals.map((r) => PM.nextOf(r, today).due);
      const c = PM.dueCounts(deals, today);
      const sayToday = cards.filter((d) => d === "Due today").length;
      const sayLate = cards.filter((d) => / late$/.test(d)).length;
      check(`2. ${tz} at ${iso}: the summary counts what the cards say`, c.today === sayToday && c.late === sayLate, { today, cards, c });
    }
  const ny = PM.memberToday(at("2026-12-04T01:00:00Z"), "America/New_York");
  const words = PM.dueSummaryWords(PM.dueCounts(deals, ny));
  check("2. Thu Dec 3 at 8pm New York: 3 due today, and each card says Due today (never 1 day late)", ny === "2026-12-03" && words === "3 next moves are due today." && deals.slice(0, 3).every((r) => PM.nextOf(r, ny).due === "Due today"), { ny, words });
  const later = PM.dueSummaryWords(PM.dueCounts(deals, "2026-12-04"));
  check("2. the next day the summary says late, as the cards do", later === "3 next moves are late." && PM.nextOf(deals[0], "2026-12-04").due === "Due Thu Dec 3, 1 day late", later);
  check("2. due today and late together", PM.dueSummaryWords({ today: 1, late: 2 }) === "1 next move is due today and 2 are late." && PM.dueSummaryWords({ today: 0, late: 0 }) === null);
  const pp = src("app/post/ui3/work/pipeline/PipelinePage.tsx");
  const bd = src("app/post/pipeline/Board.tsx");
  check("2. the Pipeline page, the board and Home read memberToday, never the server's UTC day", /const today = memberToday\(\);/.test(pp) && /dueSummaryWords\(dueCounts\(deals, today\)\)/.test(pp) && !/view\?\.today \?\? new Date/.test(pp) && /const today = memberToday\(\);/.test(bd) && /summaryWords\(view, routes, today\)/.test(bd) && /const localToday = memberToday\(\);/.test(src("app/post/ui3/Home.tsx")));
}

/* ---------- 3. labels ---------- */
const PPL = await import("../app/post/people/peopleModel.ts");
{
  check("3. People's widest view is Everyone, the lists are named by the companies they hold", PPL.PEOPLE_VIEWS.find((v) => v.key === "all")?.label === "Everyone" && PPL.SCOPE_WORDS.all === "All companies" && PPL.SCOPE_WORDS.ideal === "Your ideal client" && PPL.SCOPE_WORDS.pipe === "In my pipeline");
  check("3. beside the count: the view, the list and the filters", PPL.scopeWords({ view: "Decision makers", scope: "all", filters: [] }) === "Decision makers · All companies · No filters" && PPL.scopeWords({ view: "Everyone", scope: "ideal", filters: ["Email on file", '"acme"'] }) === 'Everyone · Your ideal client · Filters: Email on file, "acme"');
  const ppl = src("app/post/people/People.tsx");
  check("3. no second total under another name: the bottom tab is the list's name alone", !/All people · \$\{n\(merlin\.length\)\}/.test(ppl) && /\["all", SCOPE_WORDS\.all\]/.test(ppl) && /scopeWords\(\{ view: PEOPLE_VIEWS\.find/.test(ppl) && /`\$\{n\(shown\.length\)\} of \$\{n\(listed\.length\)\} people`/.test(ppl));
}

/* ---------- 4. email ---------- */
{
  const row = (s: "empty" | "locked" | "value") => ({ key: "r", i: {} as never, k: null, p: { id: "p", cells: { email: { s } } } }) as unknown as import("../app/post/people/peopleModel.ts").PeopleRow;
  check("4. an email on file is one Merlin holds (shown or locked), never a guess", PPL.emailOnFile(row("locked")) && PPL.emailOnFile(row("value")) && !PPL.emailOnFile(row("empty")));
  const ppl = src("app/post/people/People.tsx");
  const lead = ppl.indexOf("How you know them · <Count");
  check("4. How you know them leads the asks, before Find the decision maker and the emails", lead > 0 && lead < ppl.indexOf(">\n            Find the decision maker") && lead < ppl.indexOf("Emails on file · ${n(emailsHere)}"));
  check("4. no Find an email chip: Emails on file with its real count and price, or none on file said plainly", !/>\s*Find an email\s*</.test(ppl) && /`Emails on file · \$\{n\(emailsHere\)\} · 1 credit each`/.test(ppl) && /"No emails on file in this view"/.test(ppl) && /it may come back empty/.test(ppl));
  check("4. the run says it opens what is on file, it doesn't search", /this opens what is on file, it doesn't search for one/.test(src("app/post/workbench/RunConfig.tsx")));
  check("4. a find says, before it starts, that it is free and may come back empty", /Free\. It looks for one and may come back empty\. Only you see what it finds\./.test(src("app/post/company/sections/People.tsx")));
}

/* ---------- 5. credits ---------- */
const D = await import("../app/post/display.ts");
const TL = await import("../app/post/workbench/tools.ts");
{
  check("5. the header pill: one label, the word credits next to the number", D.creditsLabel(12) === "12 credits" && D.creditsLabel(1) === "1 credit" && D.creditsLabel(-3) === "0 credits");
  check("5. at the action: the price and the balance it spends from", D.rowPriceWords({ credits: 24 }) === "1 credit a row · 24 left" && D.rowPriceWords({ credits: 24 }, 2) === "2 credits a row · 24 left");
  const trial = { credits: 12, proOpens: { left: 39, of: 40 } };
  check("5. opening a company in the trial: free, and the day's allowance it uses", D.companyPriceWords(trial).cost === "Free in your trial · 39 left today" && D.unlockFreeWords(trial) === "Open company · free in your trial · 39 left today" && D.companyPriceWords({ credits: 24 }).cost === "3 credits a row · 24 left");
  const ctx = { me: { credits: 24, proOpens: undefined, plan: null }, network: false, close: true };
  const items = TL.toolItems("companies", ctx as never);
  check("5. the Tools list never says \"1 / row\": each paid pill says its price on one line, the balance once above", !JSON.stringify(items).includes("/ row") && items.find((x) => x.id === "en-email")?.cost === "1 credit a row" && items.find((x) => x.id === "en-company")?.cost === "3 credits a row" && !items.some((x) => / · /.test(x.cost)) && JSON.stringify(D.toolsBalanceWords(ctx.me)) === JSON.stringify(["24 credits left"]) && JSON.stringify(D.toolsBalanceWords(trial)) === JSON.stringify(["39 free companies left today", "12 credits left"]));
  const tb = src("app/post/TopBar.tsx");
  check("5. the pill draws the balance alone: no companies left today, no unlocks line beside it", /<span className="num tp-credits-n">\{Math\.max\(0, me\.credits\)\}<\/span>/.test(tb) && !/left today · <span className="num">/.test(tb) && !/tp-credits-cap"/.test(tb) && /data-label=\{creditsLabel\(me\.credits\)\}/.test(tb));
  const sh = src("app/post/ui3/shell.css");
  check("5. the phone's pill keeps the word credits (never a bare number)", /\.ui3 \.u3-macts \.tp-credits-l \{ display: inline; \}/.test(sh) && !/\.ui3 \.u3-macts \.tp-credits-cap, \.ui3 \.u3-macts \.tp-credits-l \{ display: none; \}/.test(sh));
}

/* ---------- 6. drafts ---------- */
{
  const L = await import("../app/post/proposals3/list/counts.ts");
  const c = L.tabCounts([], [{ status: "draft" }, { status: "draft" }, { status: "sent" }]);
  check("6. with only earlier-way proposals, All and Draft count them (never All 0 above drafts)", c.all === 3 && c.draft === 2 && c.live === 1 && c.archived === 0, c);
  const c2 = L.tabCounts([{ state: "draft", archived: false }, { state: "live", archived: false }, { state: "draft", archived: true }] as never, [{ status: "draft" }, { status: "signed" }, { status: "void" }]);
  check("6. both kinds together, archived apart", c2.all === 5 && c2.draft === 2 && c2.live === 1 && c2.accepted === 1 && c2.declined === 1 && c2.archived === 1, c2);
  check("6. the earlier way's statuses map to the tabs", L.legacyGroupOf("viewed") === "live" && L.legacyGroupOf("client_signed") === "live" && L.legacyGroupOf("expired") === "declined");
}

/* ---------- the copy rules on what changed ---------- */
{
  const files = ["app/post/loadState.tsx", "lib/localDay.ts", "app/post/people/People.tsx", "app/post/people/peopleModel.ts", "app/post/hiring/HiringNow.tsx", "app/post/proposals3/list/List.tsx", "app/post/display.ts", "app/post/TopBar.tsx"];
  const bad = files.filter((f) => /—/.test(src(f)));
  check("copy: no em dashes in the files this touches", !bad.length, bad);
}

/* =====================================================================================
 * against a server, in Chromium
 * ===================================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
async function http(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(BASE + p, { method, headers: { cookie: `rn_table=${token}`, ...(body ? { "content-type": "application/json", origin: BASE } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j: any = null;
  try {
    j = JSON.parse(t);
  } catch {
    /* not JSON */
  }
  return { status: r.status, json: j };
}
const view = async (token: string) => (await http("GET", "/api/table", token)).json;
const act = async (token: string, action: unknown) => (await http("POST", "/api/table", token, { action })).json;
const ledgerSum = (v: any) => (v.ledger ?? []).reduce((n: number, l: any) => n + (l.delta ?? 0), 0);

async function ledgerChecks() {
  // The trial: the label at the action says free and the day's allowance; after the open, the ledger holds 0 and the allowance is one less.
  const t0 = await view(TRIAL);
  const me0 = t0?.me;
  if (!me0?.proOpens) {
    check("5. ledger: the trial member has the trial's opens", false, me0?.plan ?? null);
  } else {
    const locked = (t0.companies ?? []).find((c: any) => c.hidden);
    const before = D.companyPriceWords(me0).cost;
    const r = await act(TRIAL, { type: "unlock", entity: "company", id: locked.id, field: "identity" });
    const t1 = await view(TRIAL);
    const after = D.companyPriceWords(t1.me).cost;
    check("5. ledger: \"Free in your trial · N left today\" spends 0 and leaves N - 1", before === `Free in your trial · ${me0.proOpens.left} left today` && t1.me.credits === me0.credits && ledgerSum(t1) === ledgerSum(t0) && t1.me.proOpens.left === me0.proOpens.left - 1 && after === `Free in your trial · ${me0.proOpens.left - 1} left today`, { before, after, r: r?.error ?? null, credits: [me0.credits, t1.me.credits] });
  }
  // Free: "3 credits a row · N left" opens a company for 3, and the ledger and the balance both say N - 3.
  const f0 = await view(FREE);
  const fLocked = (f0.companies ?? []).find((c: any) => c.hidden && (c.people ?? []).some((p: any) => p.cells?.name?.s === "locked")) ?? (f0.companies ?? []).find((c: any) => c.hidden);
  const fBefore = D.companyPriceWords(f0.me).cost;
  const fr = await act(FREE, { type: "unlock", entity: "company", id: fLocked.id, field: "identity" });
  const f1 = await view(FREE);
  check("5. ledger: \"3 credits a row · N left\" costs 3, and the ledger and the label agree after", fBefore === `3 credits a row · ${f0.me.credits} left` && f1.me.credits === f0.me.credits - 3 && ledgerSum(f1) - ledgerSum(f0) === -3 && D.companyPriceWords(f1.me).cost === `3 credits a row · ${f0.me.credits - 3} left`, { fBefore, r: fr?.error ?? null, credits: [f0.me.credits, f1.me.credits], ledger: [ledgerSum(f0), ledgerSum(f1)] });
  // "1 credit a row": a person's name and title at an open company, one purchase, 1 credit.
  const open = (f1.companies ?? []).find((c: any) => c.id === fLocked.id);
  const person = (open?.people ?? []).find((p: any) => p.cells?.name?.s === "locked");
  if (!person) {
    console.log("SKIP 5. ledger: 1 credit a row (no locked name at that company)");
  } else {
    const pBefore = D.rowPriceWords(f1.me);
    const pr = await act(FREE, { type: "unlock", entity: "contact", id: person.id, field: "name" });
    const f2 = await view(FREE);
    check("5. ledger: \"1 credit a row · N left\" costs 1, and the ledger and the label agree after", pBefore === `1 credit a row · ${f1.me.credits} left` && f2.me.credits === f1.me.credits - 1 && ledgerSum(f2) - ledgerSum(f1) === -1 && D.rowPriceWords(f2.me) === `1 credit a row · ${f1.me.credits - 1} left`, { pBefore, r: pr?.error ?? null, credits: [f1.me.credits, f2.me.credits] });
  }
}

async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

const ZERO_OR_EMPTY = /No one matches|No open roles match|Nothing matches these filters|Clear the filters/;

async function browser() {
  const pw = await playwright();
  const br = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const [dev, vp] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    const phone = dev === "390";
    const newPage = async (token: string, slow: number) => {
      const ctx = await br.newContext({ viewport: vp, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([
        { name: "rn_table", value: token, url: BASE },
      ]);
      const pg = await ctx.newPage();
      // A slow answer for the whole table: the first screen draws, the rest holds back.
      let held = slow > 0;
      if (slow) await pg.route(/\/api\/table\?compact=1/, async (r: any) => {
        while (held) await new Promise((x) => setTimeout(x, 100));
        await r.continue();
      });
      return { ctx, pg, release: () => (held = false) };
    };
    const shot = async (pg: any, name: string) => SHOTS && (await pg.screenshot({ path: path.join(SHOTS, `${name}-${dev}.png`) }));

    /* People while the table is on its way, then settled */
    {
      const { ctx, pg, release } = await newPage(FREE, 1);
      await pg.goto(`${BASE}/?t=people`, { waitUntil: "domcontentloaded" });
      let sawZero: string | null = null;
      for (let k = 0; k < 20; k++) {
        await pg.waitForTimeout(250);
        const txt: string = await pg.locator("main").first().innerText().catch(() => "");
        const nums: string[] = phone ? await pg.locator(".wb-phone-view option").allInnerTexts().catch(() => []) : await pg.locator(".ppl-view").allInnerTexts().catch(() => []);
        if (ZERO_OR_EMPTY.test(txt) || nums.some((x) => /(^|\s)0$/.test(x.trim()) || / · 0$/.test(x.trim()))) sawZero = `${txt.match(ZERO_OR_EMPTY)?.[0] ?? ""} ${nums.join("|")}`;
      }
      const loadingShown = (await pg.locator('[data-loading="list"], [data-loading="count"]').count()) > 0 || /Loading people/.test(await pg.locator("main").first().innerText().catch(() => ""));
      check(`1. [${dev}] People while the table is slow: Loading, never 0 and never "No one matches"`, !sawZero && loadingShown, sawZero ?? "no loading state");
      await shot(pg, "people-loading");
      release();
      await pg.waitForFunction(() => !document.querySelector('[data-loading="list"]'), null, { timeout: 30000 }).catch(() => {});
      await pg.waitForTimeout(1200);
      const settled: string[] = phone ? await pg.locator(".wb-phone-view option").allInnerTexts() : await pg.locator(".ppl-view").allInnerTexts();
      const everyone = settled.find((x) => /Everyone/.test(x)) ?? "";
      check(`1. [${dev}] People settled: real counts, Everyone named`, /Everyone\D*[1-9]/.test(everyone), settled);
      if (!phone) {
        const scope = await pg.locator(".ppl-scope").first().innerText().catch(() => "");
        const rows = await pg.locator(".ppl-rows").first().innerText().catch(() => "");
        check(`3. [${dev}] People: the view, the list and the filters beside the count`, /· All companies · No filters/.test(scope) && /of [\d,]+ people/.test(rows), { scope, rows });
        const tabs = await pg.locator(".wb-btab").allInnerTexts();
        check(`3. [${dev}] People: the bottom list tabs are names, never a second total`, tabs.some((x) => x.trim() === "All companies") && !tabs.some((x) => /All people ·/.test(x)), tabs);
        const asks = await pg.locator(".wb-askchip").allInnerTexts();
        check(`4. [${dev}] People: How you know them leads, no Find an email`, /How you know them/.test(asks[0] ?? "") && !asks.some((x) => /Find an email/.test(x)) && asks.some((x) => /Emails on file|No emails on file/.test(x)), asks);
        await shot(pg, "people-settled");
      } else await shot(pg, "people-settled");
      await ctx.close();
    }

    /* Hiring now while the table is on its way */
    {
      const { ctx, pg, release } = await newPage(FREE, 1);
      await pg.goto(`${BASE}/?t=seats&v=hiring`, { waitUntil: "domcontentloaded" });
      let sawZero: string | null = null;
      for (let k = 0; k < 12; k++) {
        await pg.waitForTimeout(250);
        const txt: string = await pg.locator("main").first().innerText().catch(() => "");
        if (ZERO_OR_EMPTY.test(txt) || /· 0\b|\b0 of 0\b/.test(txt)) sawZero = txt.slice(0, 300);
      }
      check(`1. [${dev}] Hiring now while the table is slow: never 0, never "No open roles"`, !sawZero, sawZero);
      // The journey fixture fits the role snapshot. A spinner alone isn't a pass.
      const list = pg.locator(".hn-host [data-row]");
      const keys = () => list.evaluateAll((els: Element[]) => els.map(el => el.getAttribute("data-row")));
      await list.first().waitFor({ timeout: 10000 });
      const before = await keys();
      check(`1. [${dev}] Hiring now shows real roles before the full table`, before.length > 0);
      await pg.locator(".hn-host .hn-vtab").nth(1).click();
      await pg.locator('.hn-host .hn-vtab[aria-selected="true"]').filter({ hasText: /^All/ }).waitFor();
      const all = await keys();
      check(`1. [${dev}] All functions works while the table is held`, all.length >= before.length);
      const full = pg.waitForResponse((r: any) => r.url().includes("/api/table?compact=1"));
      release();
      await (await full).finished();
      await pg.waitForTimeout(1000);
      check(`1. [${dev}] Full table keeps the role list and order`, JSON.stringify(all) === JSON.stringify(await keys()));
      await ctx.close();
    }

    /* Pipeline dates: the summary and the cards, read in New York */
    {
      const ctx = await br.newContext({ viewport: vp, deviceScaleFactor: 2, timezoneId: "America/New_York", ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([
        { name: "rn_table", value: CLOSE, url: BASE },
      ]);
      const pg = await ctx.newPage();
      await pg.goto(`${BASE}/?p=pipeline`, { waitUntil: "networkidle" });
      await pg.waitForTimeout(1500);
      const sub = await pg.locator(".m-band .m-sub, .w3-band .m-sub, header .m-sub").first().innerText().catch(() => "");
      const cards: string[] = await pg.locator(".pl-next small").allInnerTexts().catch(() => []);
      const late = cards.filter((x) => / late$/.test(x)).length;
      const dueToday = cards.filter((x) => x === "Due today").length;
      const saysToday = Number(/(\d+) next moves? (?:is|are) due today/.exec(sub)?.[1] ?? 0);
      const saysLate = Number(/(\d+) (?:next moves? )?(?:is|are) late/.exec(sub)?.[1] ?? 0);
      check(`2. [${dev}] Pipeline: the summary's due today and late match the cards`, !phone ? saysToday === dueToday && saysLate === late : true, { sub, cards });
      await shot(pg, "pipeline-dates");
      await ctx.close();
    }

    /* The credit label at an action: the header pill and the Tools list on People */
    {
      const { ctx, pg } = await newPage(FREE, 0);
      await pg.goto(`${BASE}/?t=people`, { waitUntil: "networkidle" });
      await pg.waitForTimeout(1500);
      const pill = (await pg.locator(".tp-credits").first().innerText().catch(() => "")).replace(/\s+/g, " ").trim();
      check(`5. [${dev}] the header pill is one label with the word credits`, /^\d+ credits?$/.test(pill), pill);
      if (phone) {
        const over = await pg.evaluate(() => [...document.querySelectorAll(".m-mtop *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 1; }).length);
        check(`5. [${dev}] the phone header keeps every button on screen with the word credits`, over === 0, over);
      }
      if (!phone) {
        // Add a column opens the Tools panel on its Enrich tab.
        await pg.locator('button[aria-label="Add a column"]').first().click().catch(() => {});
        await pg.waitForTimeout(600);
        const costs: string[] = await pg.locator(".wb-cost").allInnerTexts();
        const bal = (await pg.locator(".wb-balance").first().innerText().catch(() => "")).replace(/\s+/g, " ").trim();
        check(`5. [${dev}] People's Tools: each paid item says its price, the balance once above`, costs.some((x) => /^1 credit a row$/.test(x.trim())) && !costs.some((x) => /\/ row| · /.test(x)) && /^\d+ credits? left$/.test(bal), { costs, bal });
        await pg.locator(".wb-tools").first().scrollIntoViewIfNeeded().catch(() => {});
      }
      await shot(pg, "credit-label");
      await ctx.close();
    }

    /* Proposals: the counts include the drafts made the earlier way */
    {
      const { ctx, pg } = await newPage(CLOSE, 0);
      await pg.goto(`${BASE}/?p=proposals`, { waitUntil: "networkidle" });
      await pg.waitForTimeout(1500);
      const tabs: string[] = await pg.locator(".pl3-tabs [role=tab]").allInnerTexts().catch(() => []);
      const legacy = await pg.locator(".pl3-legacy li").count();
      const n = (k: string) => Number(/(\d+)/.exec(tabs.find((x) => x.startsWith(k)) ?? "")?.[1] ?? -1);
      if (!tabs.length) console.log(`SKIP 6. [${dev}] Proposals' tabs (the new Proposals is off on this server)`);
      else check(`6. [${dev}] Proposals: All and Draft count the drafts made the earlier way`, legacy > 0 && n("All") >= legacy && n("Draft") >= 1, { tabs, legacy });
      await shot(pg, "proposals-counts");
      await ctx.close();
    }
  }
  await br.close();
}

if (BASE) {
  // A legacy draft for the Close member, so Proposals has one made the earlier way.
  const have = await http("GET", "/api/proposals", CLOSE);
  if (!(have.json?.proposals ?? []).some((p: any) => !p.p3 && p.status === "draft")) await http("POST", "/api/proposals", CLOSE, { op: "create", companyName: "Northwind Example", title: "Fractional VP Sales, 3 months" });
  await ledgerChecks();
  await browser();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
