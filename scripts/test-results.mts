/**
 * The results loop (lib/results.ts, lib/health.ts retentionSignals, lib/leaving.ts), in process on
 * made-up states. No server, no network (closing an account emails a fake endpoint).
 *
 *   npx tsx scripts/test-results.mts      exits 1 on any failure
 *
 * Covered:
 *  - Home's results line: replies Merlin detected (Gmail or Merlin messages, never one marked by
 *    hand or from last year), calendar meetings on deals, wins the member said came through Merlin,
 *    the month's value only when entered for every client, thousands commas, a zero part left out,
 *    no line at all when everything is zero, the words (no em dash, no "we", no tool words); through
 *    the real pipeline (openEntry, detectAll, moveEntry, setWonTerms); both Homes draw it, in no
 *    monospace font.
 *  - Health's retention signals: each one's math on a made-up state (first note in 7 days, weekly
 *    active, a real client conversation in 90 days, facts reported wrong with and without the seed's
 *    facts, invited within 90 days with the 30% boundary, left unhappy and left for a good reason),
 *    "Not tracked yet" without the pipeline, and the card's markup.
 *  - The leaving reason: the leaving action after a cancelled plan (refused without one, a bad reason
 *    refused), the close with a reason (the member's own only, a bad one dropped), kept on the
 *    profile and the closure row, forgotten on restore, kept on the closure row after the 30-day
 *    delete, and each answer's class; the question's five answers in big buttons.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const NOW = Date.parse("2026-12-07T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const TOOL_WORDS = /\b(AI|GPT|ChatGPT|Claude|LLM|model|we|We|our|Our)\b/;

async function homeLine() {
  console.log("Home's results line");
  const R = await import("../lib/results");
  const P = await import("../lib/pipeline");
  type Rec = Parameters<typeof R.resultsRec>[0];
  const rec = (x: Partial<Rec> & Pick<Rec, "stage">): Rec => ({ dates: {}, via: {}, monthly: 0, ...x }) as Rec;
  const won = (merlin: boolean, monthly: number) => ({ pricing: "monthly" as const, rate: monthly, hours: null, start: null, months: null, merlin, at: "2026-09-01T00:00:00.000Z", monthly });
  const deals: Rec[] = [
    rec({ stage: "replied", dates: { sent: "2026-02-20T00:00:00Z", replied: "2026-03-01T00:00:00Z" }, via: { sent: "note", replied: "gmail" } }),
    rec({ stage: "meeting", dates: { sent: "2026-04-20T00:00:00Z", replied: "2026-05-01T00:00:00Z", meeting: "2026-05-10T12:00:00Z" }, via: { sent: "message", replied: "message", meeting: "calendar" } }),
    // Marked by hand: the member's own, not Merlin's detection.
    rec({ stage: "meeting", dates: { replied: "2026-06-01T00:00:00Z", meeting: "2026-06-02T00:00:00Z" }, via: { replied: "you", meeting: "you" } }),
    // Last year.
    rec({ stage: "replied", dates: { replied: "2025-12-20T00:00:00Z" }, via: { replied: "gmail" } }),
    rec({ stage: "meeting", dates: { meeting: "2026-07-01T12:00:00Z" }, via: { meeting: "calendar" } }),
    rec({ stage: "won", dates: { replied: "2026-08-01T00:00:00Z", won: "2026-09-01T00:00:00Z" }, via: { replied: "gmail", won: "you" }, won: won(true, 7500), monthly: 7500 }),
    // Won, not through Merlin; and through Merlin last year.
    rec({ stage: "won", dates: { won: "2026-10-01T00:00:00Z" }, via: { won: "you" }, won: won(false, 9000), monthly: 9000 }),
    rec({ stage: "won", dates: { won: "2025-11-01T00:00:00Z" }, via: { won: "you" }, won: won(true, 5000), monthly: 5000 }),
  ];
  const r = R.resultsOf(deals.map(R.resultsRec), NOW);
  check("counts: 3 conversations, 2 meetings, 1 client (hand-marked, last year's and not-through-Merlin left out)", same(r, { conversations: 3, meetings: 2, clients: 1 }), r);
  const line = R.resultsLine(r);
  check("the line reads as the owner wrote it, with no revenue figure (owner, Dec 15, 2026)", line === "This year Merlin got you 3 conversations, 2 meetings and 1 client.", line);
  check("never a dollar figure on Home's line, whatever the deals are worth", !!line && !/\$|a month|revenue/i.test(line), line);
  check("no em dash, no we, no tool words", !!line && !/[—–]/.test(line) && !TOOL_WORDS.test(line));
  check("a zero part is left out: meetings only", R.resultsLine({ conversations: 0, meetings: 1, clients: 0 }) === "This year Merlin got you 1 meeting.");
  check("a zero part is left out: conversations and a client", R.resultsLine({ conversations: 1, meetings: 0, clients: 1 }) === "This year Merlin got you 1 conversation and 1 client.");
  check("a client alone", R.resultsLine({ conversations: 0, meetings: 0, clients: 2 }) === "This year Merlin got you 2 clients.");
  check("everything zero: no line", R.resultsLine({ conversations: 0, meetings: 0, clients: 0 }) === null && R.resultsLine(R.resultsOf([], NOW)) === null && R.resultsLine(R.resultsOf(undefined, NOW)) === null);
  check("thousands commas on the counts", R.resultsLine({ conversations: 1234, meetings: 0, clients: 0 }) === "This year Merlin got you 1,234 conversations.");
  // A second client through Merlin with no value entered: counted the same (no value is ever asked for).
  const noValue = R.resultsOf([...deals, rec({ stage: "won", dates: { won: "2026-11-01T00:00:00Z" }, via: { won: "seat" }, won: won(true, 0), monthly: 0 })].map(R.resultsRec), NOW);
  check("a client without a value: 2 clients", noValue.clients === 2 && R.resultsLine(noValue) === "This year Merlin got you 3 conversations, 2 meetings and 2 clients.", R.resultsLine(noValue));
  check("only deals from last year: no line", R.resultsLine(R.resultsOf([deals[3], deals[7]].map(R.resultsRec), NOW)) === null);

  // Through the real pipeline: a note out, a Gmail reply (headers), a calendar meeting, then Won through Merlin with terms.
  const log = P.emptyPipeline();
  const sentAt = Date.parse("2026-11-01T10:00:00Z");
  const { entry } = P.openEntry(log, { id: "d1", companyId: "c_acme", channel: "email", source: "move", via: "note", nowMs: sentAt });
  P.detectAll(log, { signals: new Map([["c_acme", { inAt: "2026-11-03T09:00:00.000Z" }]]), gmail: true }, Date.parse("2026-11-03T10:00:00Z"));
  P.detectAll(log, { signals: new Map([["c_acme", { inAt: "2026-11-03T09:00:00.000Z", metDay: "2026-11-10" }]]), gmail: true }, Date.parse("2026-11-11T10:00:00Z"));
  const detected = entry.via.replied === "gmail" && entry.via.meeting === "calendar";
  P.moveEntry(entry, "won", Date.parse("2026-11-20T10:00:00Z"));
  P.setWonTerms(entry, { pricing: "hourly", rate: 200, hours: 10, start: "2026-12", months: 6, merlin: true }, Date.parse("2026-11-20T10:00:00Z"));
  const real = R.resultsOf(log.entries.map(R.resultsEntry), NOW);
  check("the real pipeline: the reply and meeting detected, Won through Merlin", detected && same(real, { conversations: 1, meetings: 1, clients: 1 }), { real, via: entry.via });
  check("  its line, with no dollars", R.resultsLine(real) === "This year Merlin got you 1 conversation, 1 meeting and 1 client.", R.resultsLine(real));
  entry.won!.merlin = false;
  check("  the same win marked not through Merlin: no client", R.resultsLine(R.resultsOf(log.entries.map(R.resultsEntry), NOW)) === "This year Merlin got you 1 conversation and 1 meeting.");

  // Both Homes draw it from the member's own pipeline, styled in the page's own text font.
  const home2 = src("app/post/Home2.tsx");
  const ui3 = src("app/post/ui3/Home.tsx");
  // Changed (owner, Dec 22, 2026): under the daily loop the line shows only when it adds to the stages above it, and never the Won count again.
  check("Home (the current look) and the new design both draw the line", home2.includes("resultsLine(resultsOf(pipe.entries.map(resultsRec)))") && [home2, ui3].every((x) => x.includes("data-results")) && /got = resultsOf\(pipe\.entries\.map\(resultsRec\)\)/.test(ui3) && /got\.conversations > pipe\.counts\.replied \|\| got\.meetings > pipe\.counts\.meeting \? resultsLine\(\{ \.\.\.got, clients: 0 \}\) : null/.test(ui3));
  const css = [src("app/post/home2.css").split("\n").find((l) => l.startsWith(".h2-results")) ?? "", src("app/post/ui3/pages.css").split("\n").find((l) => l.startsWith(".u3p .h-results")) ?? ""];
  check("its styles exist and use no monospace font", css.every((l) => l.length > 0 && !/mono/i.test(l)), css);
}

async function signals() {
  console.log("\nRetention signals");
  const H = await import("../lib/health");
  type State = Parameters<typeof H.healthStats>[0]["s"];
  const J = ago(120);
  const joinMs = Date.parse(J);
  const at = (days: number) => new Date(joinMs + days * DAY).toISOString();
  const js = Array.from({ length: 10 }, (_, i) => `j${i + 1}`);
  const M = (id: string, when: string, extra: Record<string, unknown> = {}) => ({ id, name: `Name ${id}`, email: `${id}@example.com`, title: "Fractional CMO", token: `tok-${id}`, at: when, ...extra });
  const members = [...js.map((id) => M(id, J)), M("k1", ago(3), { referredBy: "j4" }), M("k2", ago(3)), M("r1", at(60), { referredBy: "j5" })];
  const memberIds = [...members.map((m) => m.id), "s1"];
  const entry = (id: string, dates: Record<string, string>, via: Record<string, string>) => ({ id, companyId: `c_${id}`, stage: "sent", channel: "email", to: {}, source: "move", dates, via, due: null, follow: 0, lastOut: dates.sent ?? J, seen: {}, notes: [], log: [], createdAt: J, updatedAt: J });
  const pipeline: Record<string, { entries: unknown[]; intros: unknown[] }> = {};
  // First notes: j1..j8 on day 2, j9 on day 10 (late), k1 on day 1 (not 7 days in yet). j10 writes on Merlin on day 1.
  for (const id of js.slice(0, 8)) pipeline[id] = { entries: [entry(`${id}a`, { sent: at(2) }, { sent: "note" })], intros: [] };
  pipeline.j9 = { entries: [entry("j9a", { sent: at(10) }, { sent: "note" })], intros: [] };
  pipeline.k1 = { entries: [entry("k1a", { sent: ago(2) }, { sent: "note" })], intros: [] };
  // Conversations: j1 a Gmail reply 10 days ago; j2 a Merlin reply 100 days ago (too old); j3 a calendar meeting 5 days ago;
  // j4 a reply and j5 a meeting both marked by hand (not detected).
  (pipeline.j1.entries as ReturnType<typeof entry>[]).push(entry("j1b", { sent: ago(20), replied: ago(10) }, { sent: "note", replied: "gmail" }));
  (pipeline.j2.entries as ReturnType<typeof entry>[]).push(entry("j2b", { sent: ago(110), replied: ago(100) }, { sent: "note", replied: "message" }));
  (pipeline.j3.entries as ReturnType<typeof entry>[]).push(entry("j3b", { sent: ago(20), meeting: ago(5) }, { sent: "note", meeting: "calendar" }));
  (pipeline.j4.entries as ReturnType<typeof entry>[]).push(entry("j4b", { sent: ago(20), replied: ago(5) }, { sent: "note", replied: "you" }));
  (pipeline.j5.entries as ReturnType<typeof entry>[]).push(entry("j5b", { sent: ago(20), meeting: ago(5) }, { sent: "note", meeting: "you" }));
  // Facts: 197 by members, one scanned and reported (wrong), one from the seed taken off on a report (wrong, in the report log
  // only), one reported and kept by an admin (not wrong), one removed with no report (not a fact).
  const values: Record<string, unknown> = {};
  for (let i = 0; i < 197; i++) values[`c_f${i}.industry`] = { value: "SaaS", by: "j1", at: J, status: "live" };
  values["c_x.reported"] = { value: "x", by: "scan", at: J, status: "live", reporters: ["j1"] };
  values["e_x.operator"] = { value: "Someone", by: "seed", at: J, status: "removed" };
  values["c_x.kept"] = { value: "y", by: "j2", at: J, status: "live", reporters: ["j3"], kept: ["j3"] };
  values["c_x.gone"] = { value: "z", by: "j1", at: J, status: "removed" };
  const state = {
    members,
    ledger: [],
    values,
    verifications: {},
    signals: [],
    unlocks: {},
    profiles: {
      j3: { journey: { invite: at(30) } },
      // j6 cancelled a paid plan as too expensive, j7 for a full-time role; gone3 had cancelled ("other") before closing ("enough").
      j6: { leaving: { reason: "price", at: ago(4), kind: "cancel" } },
      j7: { leaving: { reason: "fulltime", at: ago(4), kind: "cancel" } },
      gone3: { leaving: { reason: "other", at: ago(40), kind: "cancel" } },
    },
    follows: {},
    referralPaid: [],
    reportLog: [{ memberId: "j3", ref: "e_x.operator", at: ago(9) }, { memberId: "j1", ref: "c_x.reported", at: ago(9) }],
    held: [],
    benchRates: [],
    notMine: {},
    lockedViews: [],
    seen: { j1: ago(1), j2: ago(1), j3: ago(1), j4: ago(1), j5: ago(1), s1: ago(2), j6: ago(10) },
    companies: [],
    engagements: [],
    contacts: [],
    conversations: [{ id: "cv1", a: "j10", b: "j1", about: { companyId: "", engagementId: "" }, messages: [{ id: "x1", by: "j10", at: at(1), text: "hello" }], readAt: {}, status: "open", createdAt: at(1) }],
    seatInvites: [{ by: "j1", engagementId: "e_s1", at: at(5) }],
    peers: { passes: [], teams: [], circles: [], invites: [{ id: "pi1", by: "j2", companyId: "c_a", intent: "team", seat: "", nameKey: "", note: "", at: at(100), via: [] }] },
    closures: {
      gone1: { at: ago(60), purgeAt: ago(30), by: "member", purgedAt: ago(30), leaving: { reason: "results", at: ago(60) } },
      gone2: { at: ago(50), purgeAt: ago(20), by: "member", purgedAt: ago(20) },
      gone3: { at: ago(45), purgeAt: ago(15), by: "member", leaving: { reason: "enough", at: ago(45) } },
    },
    pipeline,
    billing: { members: {}, events: [], payments: [], ended: [] },
    scan: { lastRunAt: null, sources: [], roles: {} },
    digest: { lastSentAt: null, sent: 0, members: {} },
    flags: {},
  };
  const input = { s: state as unknown as State, nowMs: NOW, starter: 25, entityOf: () => "company" as const, isMember: (id: string) => memberIds.includes(id), billing: true, memberIds, seedFacts: 801 };
  const h = H.healthStats(input);
  const sig = Object.fromEntries((h.retention?.signals ?? []).map((x) => [x.key, x]));
  const got = (k: string) => (sig[k] ? { n: sig[k].n, of: sig[k].of, pct: sig[k].pct, status: sig[k].status } : null);
  check("six signals, in order", same((h.retention?.signals ?? []).map((x) => x.key), ["firstNote", "weeklyActive", "clientTalk", "factsWrong", "invited", "leftUnhappy"]));
  check("first note within 7 days: 9 of 11 (j9 late, k1 and k2 not 7 days in, a message on Merlin counts) = 81.8%, target 80%: met", same(got("firstNote"), { n: 9, of: 11, pct: 81.8, status: "met" }), got("firstNote"));
  check("weekly active: 6 of 14 (seed members included, a visit 10 days ago doesn't count) = 42.9%, over 50%: missed", same(got("weeklyActive"), { n: 6, of: 14, pct: 42.9, status: "missed" }), got("weeklyActive"));
  check("a real client conversation in 90 days: 2 of 14 (a reply too old and two marked by hand left out) = 14.3%: missed", same(got("clientTalk"), { n: 2, of: 14, pct: 14.3, status: "missed" }), got("clientTalk"));
  check("facts reported wrong: 2 of 1,000 (801 in the seed) = 0.2%, under 1%: met", same(got("factsWrong"), { n: 2, of: 1000, pct: 0.2, status: "met" }), got("factsWrong"));
  check("invited within 90 days: 3 of 10 (a seat invite, Home's invite sheet, someone who joined with their code; a late peer invite and a late join left out) = 30%, over 30%: missed", same(got("invited"), { n: 3, of: 10, pct: 30, status: "missed" }), got("invited"));
  check("left unhappy: 2 of 17 (too expensive, didn't get results) = 11.8%, under 10%: missed", same(got("leftUnhappy"), { n: 2, of: 17, pct: 11.8, status: "missed" }), got("leftUnhappy"));
  check("left for a good reason, apart: 2 of 17 (a full-time role, and enough clients on the closure over an earlier cancel's answer); 1 closed without a reason", same(h.retention?.leftGood, { n: 2, of: 17 }) && h.retention?.closedNoReason === 1, h.retention);
  const noSeed = H.healthStats({ ...input, seedFacts: undefined });
  const fw = noSeed.retention?.signals.find((x) => x.key === "factsWrong");
  check("without the seed's count: 2 of 200 facts on file = 1%, not under 1%: missed", !!fw && fw.n === 2 && fw.of === 200 && fw.pct === 1 && fw.status === "missed", fw);
  const noPipe = H.healthStats({ ...input, s: { ...state, pipeline: undefined } as unknown as State });
  const ct = noPipe.retention?.signals.find((x) => x.key === "clientTalk");
  check("without the pipeline at all: client conversations Not tracked yet (null, never a 0)", !!ct && ct.status === "untracked" && ct.n === null && ct.pct === null, ct);
  const empty = H.signalOf("invited", "x", { op: "over", pct: 30 }, 0, 0, "");
  check("nobody to count yet: no share, no status against the target", empty.pct === null && empty.status === "none");
  check("the boundaries: at least 80 meets at 80, over 50 misses at 50, under 1 misses at 1", H.signalOf("firstNote", "", { op: "atLeast", pct: 80 }, 8, 10, "").status === "met" && H.signalOf("weeklyActive", "", { op: "over", pct: 50 }, 5, 10, "").status === "missed" && H.signalOf("factsWrong", "", { op: "under", pct: 1 }, 1, 100, "").status === "missed");

  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const AH = await import("../app/post/AdminHealth");
  // The admin portal (owner, Dec 18, 2026): Retention signals is its own card at the top of Growth.
  const html = renderToStaticMarkup(React.createElement(AH.RetentionSignalsCard, { r: h.retention! }));
  check("Health shows the block: the title, each value with its counts, the targets and the status", ["Retention signals", "81.8% (9 of 11)", "42.9% (6 of 14)", "0.2% (2 of 1,000)", "Target", "Over 50%", "Under 1%", "On target", "Below target", "Left for a good reason", "11.8% (2 of 17)"].every((t) => html.includes(t)), html.slice(html.indexOf("Retention"), html.indexOf("Retention") + 600));
  check("  its table has no Copy as CSV of its own", (html.match(/>Copy as CSV</g) ?? []).length === 0);
  const untracked = renderToStaticMarkup(React.createElement(AH.RetentionSignalsCard, { r: noPipe.retention! }));
  check("  Not tracked yet where it can't be computed", untracked.includes("Not tracked yet") && !html.includes("Not tracked yet"));
  check("  counts only: no name or email", !/Name j|@example\.com/.test(html));
}

async function leaving() {
  console.log("\nThe leaving reason");
  const L = await import("../lib/leaving");
  check("the five answers, in the owner's words", same(L.LEAVING_REASONS.map((r) => L.LEAVING_WORDS[r]), ["I took a full-time role", "I have enough clients", "Merlin didn't get me results", "Too expensive", "Something else"]) && L.LEAVING_QUESTION === "Why are you leaving?");
  check("classified: a full-time role and enough clients are good reasons; results, price and something else are unhappy", same(L.LEAVING_REASONS.map(L.leavingClass), ["good", "good", "unhappy", "unhappy", "unhappy"]));
  check("no em dash in the question or answers", ![L.LEAVING_QUESTION, ...Object.values(L.LEAVING_WORDS)].some((w) => /—/.test(w)));

  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const LA = await import("../app/post/LeavingAsk");
  const ask = renderToStaticMarkup(React.createElement(LA.LeavingAsk, { picked: "price", onPick: () => {}, line: "You can skip this. Your plan is cancelled either way." }));
  check("the question: five buttons, the one picked pressed, and it says it is optional", (ask.match(/<button/g) ?? []).length === 5 && ask.includes('aria-pressed="true" data-reason="price"') && ask.includes("You can skip this."), ask);
  const css = src("app/post/leaving.css");
  check("big tap targets: at least 52px tall, 16px words", /\.lv-opt \{[^}]*min-height: 52px[^}]*font-size: 16px/.test(css));
  check("closing never waits on it: the close sends a reason only when picked", src("app/post/Settings.tsx").includes("...(why ? { reason: why } : {})"));
  check("cancelling never waits on it: asked after the cancel went through", src("app/post/Billing.tsx").includes('run("cancel", {}, cancelled)'));

  // The real action and the close, on a made-up seed in a temporary folder.
  const dir = mkdtempSync(path.join(tmpdir(), "rn-results-"));
  const TEST_KEY = Buffer.alloc(32, 9).toString("base64");
  const Mm = (id: string, name: string) => ({ id, name, email: `${id}@example.com`, title: "Fractional CMO", token: `tok-${id}` });
  const members = [Mm("mem_ana", "Ana Made"), Mm("mem_bo", "Bo Made"), Mm("mem_cy", "Cy Made"), Mm("mem_theo", "Theo Made"), { ...Mm("mem_admin", "Ada Admin"), email: "admin-results@example.com" }];
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: new Date(Date.now() - 30 * DAY).toISOString(), members, companies: [], engagements: [], contacts: [] }));
  const soon = new Date(Date.now() + 20 * DAY).toISOString();
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      values: {},
      profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true }])),
      members: [],
      billing: { members: { mem_ana: { subscriptionId: "sub_made_up", customerId: "cus_made_up", paidSince: new Date(Date.now() - 10 * DAY).toISOString(), proUntil: soon, cancelAt: soon } }, events: [], payments: [], ended: [] },
    }),
  );
  Object.assign(process.env, {
    RN_DATA_DIR: dir,
    RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
    RN_INTEL_SEED_KEY: TEST_KEY,
    RN_STARTER_CREDITS: "25",
    RN_ADMIN_EMAILS: "admin-results@example.com",
    RN_PUBLIC_URL: "https://post.example.com",
    RN_LOGO_LOOKUP: "off",
    RN_SCAN_TEST: "1",
    RN_DIGEST: "0",
    RESEND_API_KEY: "re_test_results",
    RN_EMAIL_FROM: "Merlin <merlin@example.com>",
    RN_EMAIL_API_URL: "https://mail.example.test/emails",
  });
  for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_OWNSITES"]) delete process.env[k];
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  try {
    const t = await import("../lib/table");
    const A = await import("../lib/account");
    const H = await import("../lib/health");
    const pub = t.tableInternals.pubId;
    const refused = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
    const BASE = "https://post.example.com";

    check("without a cancelled plan the answer is refused", !!(await refused(t.perform("tok-mem_theo", { type: "leaving", reason: "price" }))));
    check("a reason that isn't one of the five is refused", !!(await refused(t.perform("tok-mem_ana", { type: "leaving", reason: "bored" } as never))));
    const said = await t.perform("tok-mem_ana", { type: "leaving", reason: "price" });
    const s1 = await t.loadState();
    check("after cancelling: stored on the member, the reason and when only", s1.profiles.mem_ana?.leaving?.reason === "price" && s1.profiles.mem_ana.leaving.kind === "cancel" && !!s1.profiles.mem_ana.leaving.at && Object.keys(s1.profiles.mem_ana.leaving).length === 3, s1.profiles.mem_ana?.leaving);
    check("  thanked in Merlin's words", /^Thanks for telling Merlin\./.test(said.message) && !TOOL_WORDS.test(said.message), said.message);

    await A.closeAccount("tok-mem_bo", { origin: BASE, reason: "fulltime" });
    await A.closeAccount("tok-mem_cy", { origin: BASE, reason: "nonsense" });
    const s2 = await t.loadState();
    check("closing with a reason: on the closure row and the profile", s2.closures?.mem_bo?.leaving?.reason === "fulltime" && s2.profiles.mem_bo?.leaving?.kind === "close", { c: s2.closures?.mem_bo, p: s2.profiles.mem_bo });
    check("closing with no real reason still closes, with none stored", !!s2.closures?.mem_cy && !s2.closures.mem_cy.leaving && !s2.profiles.mem_cy?.leaving);
    await A.closeAccount("tok-mem_admin", { origin: BASE, memberId: pub("mem_theo"), reason: "results" });
    const s3 = await t.loadState();
    check("an admin closing someone else's account never answers for them", !!s3.closures?.mem_theo && !s3.closures.mem_theo.leaving && !s3.profiles.mem_theo?.leaving);

    await A.adminRestore("tok-mem_admin", pub("mem_bo"));
    const s4 = await t.loadState();
    check("restored: the close's reason no longer says they left", !s4.closures?.mem_bo && !s4.profiles.mem_bo?.leaving);
    const bo = (await t.loadState()).tokens?.mem_bo ?? "tok-mem_bo";
    await A.closeAccount(bo, { origin: BASE, reason: "enough" });
    const closedAt = Date.parse((await t.loadState()).closures!.mem_bo.at);
    await A.purgeDue(closedAt + 31 * DAY);
    const s5 = await t.loadState();
    check("after the 30-day delete: the profile is gone, the reason stays on the closure row", !s5.profiles.mem_bo && s5.closures?.mem_bo?.leaving?.reason === "enough" && !!s5.closures.mem_bo.purgedAt, s5.closures?.mem_bo);

    const h = H.healthStats({ s: s5, nowMs: Date.now(), starter: 25, entityOf: () => "company", isMember: () => true, billing: true, memberIds: ["mem_ana", "mem_admin"] });
    const lu = h.retention?.signals.find((x) => x.key === "leftUnhappy");
    check("Health counts them: left unhappy 1 (too expensive) of 5, left for a good reason 1 (enough clients), 2 closed without a reason", !!lu && lu.n === 1 && lu.of === 5 && same(h.retention?.leftGood, { n: 1, of: 5 }) && h.retention?.closedNoReason === 2, { lu, r: h.retention });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  await homeLine();
  await signals();
  await leaving();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
