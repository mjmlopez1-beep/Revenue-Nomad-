/**
 * Phase 0, trust (owner's audit of 2026-12-15, items 0.4 to 0.6): an error never reads as an empty result, data labels
 * tell the truth, and prices and plan copy match the plan. In process, on a made-up world (scripts/perf-world.mts);
 * nothing leaves the machine (fetch is replaced).
 *
 *   npx tsx scripts/test-honest-states.mts      exits 1 on any failure
 *
 *  0.4 errors apart from empty results
 *    - top-bar search (b4): companies that failed to load say "Search didn't load." with Try again, and never offer Add;
 *    - Home's best move (b5): moves that failed to load say "Your moves didn't load." with Try again, never "No company fits";
 *    - Google's Read again now (b6): "Reading…", then the read's real result, never "Done." first; the stored error shows;
 *    - a Gmail send that retries (b7): "Sending… retrying" on the row, the pipeline card and a toast, until it sends or fails;
 *    - a save that hangs (b18): the question stays up and busy, and says "Still working…" after 8 seconds.
 *  0.5 data labels
 *    - Crystal Ball (b8): an open role reads the day its board last listed it, "Still open when last checked Nov 15";
 *    - a company or seat nobody confirmed yet (b9): "Unconfirmed", never "Checked today" or "Current", out of the counts.
 *  0.6 prices and plan copy
 *    - Find (b10, c1): Pro and Ultra open free, the trial up to its cap, only Free pays credits;
 *    - the trial's last days (c6): "Choose Pro and every company stays open, with no daily cap.", never "unlimited";
 *    - Stripe refusing (c13): "Checkout didn't open. Nothing was charged. Try again in a minute."
 */
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import Module, { register } from "node:module";
import { makeWorld } from "./perf-world.mts";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 600)}`}`);
};

const W = makeWorld({ companies: 400, history: false });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off" });
let stripeAnswer: { status: number; body: unknown } = { status: 400, body: { error: { message: "No such price" } } };
globalThis.fetch = (async (url: string | URL) => {
  if (String(url).includes("stripe")) return new Response(JSON.stringify(stripeAnswer.body), { status: stripeAnswer.status, headers: { "content-type": "application/json" } });
  return new Response("{}", { status: 200 });
}) as typeof fetch;
const quiet = console.error;

try {
  /* ---------------- 0.4 ---------------- */
  console.log("\n0.4 Errors apart from empty results");
  {
    const gs = read("app/post/search/GlobalSearch.tsx");
    const G = await import("../app/post/search/GlobalSearch.tsx");
    check("search: the words for a failed load and a load under way", G.SEARCH_DOWN === "Search didn't load." && G.SEARCH_WAITS === "Search is still loading.");
    check("search: no Add while the companies failed to load or are still loading (b4)", /const target = ready && !noCompany && !exact && !down && !waiting \? addTarget\(text\) : null;/.test(gs));
    check("search: a failed load shows the alert and a Try again that loads the table again", /data-search-down/.test(gs) && /\{SEARCH_DOWN\}/.test(gs) && /if \(down\) out\.push\(\{ kind: "reload" \}\)/.test(gs) && /it\.kind === "reload"\) \{\s*down\?\.\(\);/.test(gs) && /it\.kind === "retry" \|\| it\.kind === "reload" \? \(\s*<span className="gs-act">Try again<\/span>/.test(gs));
    const tp = read("app/post/TradingPost.tsx");
    check("search: the top bar passes the table's failure (with its retry) and its wait", /down=\{fullFailed\}/.test(tp) && /waiting=\{!!partial && !fullFailed\}/.test(tp));

    const hm = read("app/post/ui3/HomeMoves.tsx");
    const home = read("app/post/ui3/Home.tsx");
    check("Home: moves that failed say so, with Try again, before the empty card (b5)", /export const MOVES_FAILED = "Your moves didn't load\.";/.test(hm) && hm.indexOf("if (!lead && failed)") > 0 && hm.indexOf("if (!lead && failed)") < hm.indexOf("No company fits your ideal client") && /data-moves-failed/.test(hm) && /onClick=\{failed\}>\s*Try again/.test(hm));
    check("Home: a failed load is not loading, and Try again loads the table again (else the page)", /const movesFailed = \(!data && hp\.failed\) \|\| \(!!c\.fullFailed && !built\.length\);/.test(home) && /const leadLoading = !movesFailed && /.test(home) && /failed: movesFailed \? \(c\.fullFailed \?\? \(\(\) => window\.location\.reload\(\)\)\) : null/.test(home));

    const un = read("app/post/network/useNetwork.ts");
    const conn = read("app/post/settings/Connections.tsx");
    const net = read("app/post/network/Network.tsx");
    const N = await import("../app/post/network/useNetwork.ts");
    check("Google: Reading…, then read or Google's error, never Done. (b6)", N.READ_WORDS.reading === "Reading…" && N.READ_WORDS.done === "Read. Your network is up to date." && /Google didn't answer/.test(N.READ_WORDS.failed) && /say\(READ_WORDS\.reading\)/.test(un) && /say\(error \? READ_WORDS\.failed : READ_WORDS\.done, !!error\)/.test(un));
    check("Google: both Read again now buttons use the read's real result", [conn, net].every((s) => /readAgain\.start\(\)/.test(s) && /"Reading…" : "Read again now"/.test(s) && !/run\("sync", "sync"\)\}>\s*\{[a-z.]*syncing \? "Reading" : "Read again now"\}/.test(s)));
    check("Google: the stored google.error shows on the card and on My Network", [conn, net].every((s) => /g\.error && !(v|view)\.syncing/.test(s) && /\{GOOGLE_ERROR_LINE\}/.test(s) && /data-google-error/.test(s)) && /didn't finish/.test(N.GOOGLE_ERROR_LINE));
    const lib = read("lib/google/index.ts");
    check("Google: the read stores its error and clears it on a good read (what the card reads)", /else if \(out\.google\?\.error\) cur\.google\.error = out\.google\.error;/.test(lib) && /delete cur\.google\.error;/.test(lib) && /error: l\.error \?\? null,/.test(lib));

    const ST = await import("../lib/send/types.ts");
    const store = read("app/post/send/sendStore.ts");
    const sendLib = read("lib/send/index.ts");
    check("Gmail: a note Gmail was busy for reads retrying (b7)", ST.WORDS.retrying === "Sending… retrying" && /x\.status === "queued" \|\| x\.status === "sending"\) && \(x\.tries \?\? 0\) > 0 \? \{ retrying: true as const \}/.test(sendLib));
    const S = await import("../app/post/send/sendStore.ts");
    const view = { items: [{ id: "a", company: "co1", status: "queued", retrying: true }, { id: "b", company: "co2", status: "queued" }] } as never;
    check("Gmail: retryingAt finds the company's retrying note only", S.retryingAt(view, "co1") && !S.retryingAt(view, "co2") && !S.retryingAt(view, null) && !S.retryingAt(null, "co1"));
    check("Gmail: the watch toasts Sending… retrying once and keeps going until it sends or fails, never closing silently", /if \(it\.retrying && !toldRetry\)/.test(store) && /toaster\?\.\(WORDS\.retrying\)/.test(store) && /toaster\?\.\(WORDS\.stillGoing\)/.test(store) && !/tries > 12/.test(store) && S.WATCH_SENT_MS >= 3 * 60_000);
    check("Gmail: the toast when it finally sends or fails is still there", /Sent from your Gmail/.test(store) && /it\.status === "held" \|\| it\.status === "failed"/.test(store));
    const sendTsx = read("app/post/send/Send.tsx");
    check("Gmail: the shell watches a retrying note from before this page load too, and Messages says retrying", /filter\(\(x\) => x\.retrying\)/.test(sendTsx) && /watchSent\(id, at \|\| null\)/.test(sendTsx) && /x\.retrying \? WORDS\.retrying : STATUS_WORDS\[x\.status\]/.test(sendTsx));
    const pl = read("app/post/ui3/work/pipeline/PipelinePage.tsx");
    const tg = read("app/post/ui3/Targets.tsx");
    const wp = read("app/post/ui3/Warm.tsx");
    check("Gmail: Sending… retrying on the pipeline card, the company row and Warm Paths", /<SendRetry company=\{r\.company\}/.test(pl) && /<SendRetry company=\{i\.c\.id\} \/>/.test(tg) && /<SendRetry company=\{id\} \/>/.test(wp) && /\{WORDS\.retrying\}/.test(read("app/post/send/SendRetry.tsx")));

    const ui = read("app/post/ui.tsx");
    const U = await import("../app/post/ui.tsx");
    check("a hanging save: the question stays up and busy (b18)", /askSet\(\{ \.\.\.x, busy: true \}\)/.test(ui) && /disabled=\{x\.busy\} aria-busy=\{x\.busy \|\| undefined\}/.test(ui) && /holdSpend\(act\(\{ type: "unlock"/.test(tp) && /holdSpend\(act\(\{ type: "unlockMany"/.test(tp));
    check("a hanging save: Still working… after 8 seconds", U.SAVE_SLOW_MS === 8000 && U.STILL_WORKING === "Still working…" && /setTimeout\(\(\) => setSlow\(true\), SAVE_SLOW_MS\)/.test(ui) && /\{x\.busy \? <SpendSlow key=\{x\.id\} \/> : null\}/.test(ui));
    // The hold itself: with no question up, holdSpend is the work as it is.
    const p = Promise.resolve(7);
    check("a hanging save: holdSpend with no question up returns the work untouched", U.holdSpend(p) === p);
  }

  /* ---------------- 0.5 ---------------- */
  console.log("\n0.5 Data labels tell the truth");
  {
    const CM = await import("../app/post/crystal/crystalModel.ts");
    const D = "2026-12-15";
    const w1 = CM.sigWhen({ kind: "role", at: "2026-11-02", checked: "2026-11-15" }, D);
    const w2 = CM.sigWhen({ kind: "role", at: "2026-11-02", checked: D }, D);
    check("Crystal Ball: a role last checked earlier says when (b8)", w1 === "Still open when last checked Nov 15, posted Nov 2", w1);
    check("Crystal Ball: only a role checked today reads Open as of today", w2 === "Open as of today, posted Nov 2", w2);
    check("Crystal Ball: the line reads naturally after the role", CM.sigLine("Fractional CFO role", w1) === "Fractional CFO role, still open when last checked Nov 15, posted Nov 2", CM.sigLine("Fractional CFO role", w1));
    const rx = read("lib/radar/index.ts");
    check("Crystal Ball: a role's checked day is its board's last listing, never today", !/g\.kind === "role" \? \{ \.\.\.g, checked: today \}/.test(rx) && /roleChecked\.set\(T\.pubId\(t\.engagementId\), t\.lastSeen\.slice\(0, 10\)\)/.test(rx));
    const RT = await import("../lib/radar/types.ts");
    check("Crystal Ball: an open role stays listed while it is open, and the page's rule says so", RT.shownInRange({ kind: "role", at: "2026-10-01", checked: "2026-11-15" }, D, 7) && /An open role counts while it is still listed/.test(RT.RANGE_RULE));
    // In process: a Pro member's Crystal Ball over the last 30 days, its open roles dated from the seed (built 30 days ago).
    const T = await import("../lib/table");
    const R = await import("../lib/radar");
    const builtDay = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    let roleSigs: { checked?: string }[] = [];
    for (const m of W.ACTIVE.slice(0, 9)) {
      console.error = () => {};
      const v = await R.radarView(m.token, null, undefined, "30d").catch(() => null);
      console.error = quiet;
      roleSigs.push(...(v?.rows ?? []).flatMap((r) => (r.sigs ?? []).filter((g) => g.kind === "role")));
      if (roleSigs.length) break;
    }
    if (roleSigs.length) check("Crystal Ball: in process, no open role last listed 30 days ago says it was checked today", roleSigs.every((g) => g.checked !== today) && roleSigs.some((g) => g.checked === builtDay), roleSigs.slice(0, 3));
    else console.log("      (no open role in these members' Crystal Ball: the in-process check is skipped)");

    // A seat a member added at a company new to Merlin, nobody has confirmed: seen by another member on Pro.
    const pro = W.ACTIVE[2];
    const seat = "e_pf2";
    const co = "c_pf2";
    const before = (await T.buildView(pro.token)).companies.find((c) => c.id === T.tableInternals.pubId(co));
    await T.tableInternals.mutate((s: never) => {
      const st = s as { pendingSeats?: { memberId: string; engagementId: string; companyId: string; at: string }[] };
      (st.pendingSeats ??= []).push({ memberId: W.ACTIVE[5].id, engagementId: seat, companyId: co, at: new Date().toISOString() });
    });
    const after = (await T.buildView(pro.token)).companies.find((c) => c.id === T.tableInternals.pubId(co));
    const eng = after?.engagements.find((e) => e.id === T.tableInternals.pubId(seat));
    check("unconfirmed: the company says so (b9)", !!after?.unconfirmed && !before?.unconfirmed, { before: before?.unconfirmed, after: after?.unconfirmed });
    check("unconfirmed: the seat says so", !!eng?.unconfirmed && !after?.engagements.some((e) => e.id !== eng?.id && e.unconfirmed));
    check("unconfirmed: the seat is left out of the company's fractional count", !!before && !!after && after.friendly.fractional === before.friendly.fractional - 1, { before: before?.friendly.fractional, after: after?.friendly.fractional });
    const own = (await T.buildView(W.ACTIVE[5].token)).companies.find((c) => c.id === T.tableInternals.pubId(co));
    check("unconfirmed: the member who added the seat still counts it", !!own && own.friendly.fractional === before!.friendly.fractional, own?.friendly.fractional);
    const company = read("app/post/ui3/Company.tsx");
    check("unconfirmed: the company header reads Unconfirmed, never Checked today", /\{i\.c\.unconfirmed \? \(\s*<span className="cv-checked" data-checked data-unconfirmed>\s*\{" · "\}\s*Unconfirmed/.test(company));
    const people = read("app/post/ui3/CompanyPeople.tsx");
    check("unconfirmed: the seat's chip reads Unconfirmed, never Current", /\{s\.unconfirmed \? "Unconfirmed" : s\.active \? "Current" : "Past"\}/.test(people));
    const CI = await import("../app/post/ui3/coIntel.ts");
    check("unconfirmed: the seats headline counts confirmed seats only", CI.seatCountWords([{}, { unconfirmed: true }]) === "1 seat on file" && CI.seatCountWords([{ unconfirmed: true }]) === "1 unconfirmed seat" && CI.seatCountWords([{}, {}]) === "2 seats on file" && /\{seatCountWords\(seats\)\}/.test(people));
  }

  /* ---------------- 0.6 ---------------- */
  console.log("\n0.6 Prices and plan copy match the plan");
  {
    const Dp = await import("../app/post/display.ts");
    const pro = Dp.findOpenWords({ plan: { name: "pro" } as never });
    const ultra = Dp.findOpenWords({ plan: { name: "pro", tier: "close" } as never });
    const open = Dp.findOpenWords({ openAll: true });
    const trial = Dp.findOpenWords({ plan: { name: "trial" } as never, proOpens: { left: 39, of: 40 } as never });
    const free = Dp.findOpenWords({ plan: { name: "free" } as never });
    check("Find: Pro and Ultra are never told opening costs credits (b10, c1)", [pro, ultra, open].every((x) => x === "Searching is free. Opening a company is free on your plan." && !/credit/.test(x)), [pro, ultra, open]);
    check("Find: the trial says free up to its daily cap", trial === "Searching is free. Opening a company is free on your plan, up to 40 a day.", trial);
    check("Find: Free says the credits", /^Searching is free\. Opening a company is \d+ credits\.$/.test(free), free);
    check("Find: the strip reads findOpenWords", /<span>\{findOpenWords\(me\)\}<\/span>/.test(read("app/post/find/Find.tsx")));

    const billing = read("app/post/Billing.tsx");
    check("the trial's last days: no unlimited, no daily cap promised as the trial's (c6)", /export const TRIAL_KEEP_LINE = "Choose Pro and every company stays open, with no daily cap\.";/.test(billing) && !/unlimited/i.test(/TRIAL_KEEP_LINE = [^\n]*/.exec(billing)?.[0] ?? "unlimited"));

    const SP = await import("../lib/billing/stripe.ts");
    check("Stripe: the words (c13)", SP.STRIPE_REFUSED === "Checkout didn't open. Nothing was charged. Try again in a minute." && !/said no/.test(read("lib/billing/stripe.ts")));
    console.error = () => {};
    const got = await SP.checkoutPro({ ref: "ref-madeup", email: "madeup@example.com" }, "month", "http://127.0.0.1:1").then(() => "opened", (e: Error) => e.message);
    stripeAnswer = { status: 500, body: {} };
    const portal = await SP.portal("cus_madeup", "http://127.0.0.1:1").then(() => "opened", (e: Error) => e.message);
    console.error = quiet;
    check("Stripe: a refused checkout says it didn't open and nothing was charged", got === SP.STRIPE_REFUSED, got);
    check("Stripe: a refused billing page says the same of billing", portal === "Billing didn't open. Nothing was charged. Try again in a minute.", portal);
  }

  /* ---------------- copy ---------------- */
  console.log("\nCopy");
  {
    const lines = [
      "Search didn't load.", "Search is still loading.", "Your moves didn't load.", "Reading…", "Read. Your network is up to date.", "Google didn't answer. Try again in a few minutes.",
      "The last read from Google didn't finish. Read again now to retry.", "Sending… retrying", "Your note is still going out. Messages shows where it stands.", "Still working…",
      "Still open when last checked Nov 15", "Unconfirmed", "Choose Pro and every company stays open, with no daily cap.", "Checkout didn't open. Nothing was charged. Try again in a minute.",
    ];
    check("no em dashes, no AI words, Merlin never says we", lines.every((l) => !/—/.test(l) && !/\b(AI|LLM|model)\b/.test(l) && !/\b(we|we're|our|us)\b/i.test(l)), lines.filter((l) => /—|\bwe\b|\bour\b/i.test(l)));
    check("no line opens with a bare It or This", lines.every((l) => !/^(It|This)\b/.test(l)));
  }
} finally {
  console.error = quiet;
  rmSync(W.dir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
