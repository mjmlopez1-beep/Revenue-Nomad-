/**
 * Pausing a yearly plan (lib/billing/rules.ts pauseDates, endYearPause; lib/billing/server.ts pause, resume, repairYearPauses;
 * lib/billing/stripe.ts setRenewal): Free for a month with no charge, then Pro by itself, and the renewal later by exactly as long as the
 * pause. The year's invoice is never skipped.
 *
 *   npx tsx scripts/test-yearly-pause.mts
 *
 * Everything is made up and nothing reaches Stripe: fetch is answered here by a small stand-in that keeps each subscription's next charge,
 * as Stripe's own notes describe trial_end and pause_collection. The clock is moved by hand.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 800)}`}`);
};
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------- the clock ---------- */
const Real = Date;
const START = Math.floor(Real.now() / 1000) * 1000;
let shift = START - Real.now();
class Clock extends Real {
  constructor(...a: Any[]) {
    if (a.length) super(...(a as [number]));
    else super(Real.now() + shift);
  }
  static now() {
    return Real.now() + shift;
  }
}
globalThis.Date = Clock as Any;
const go = (at: number) => void (shift = at - Real.now());
const iso = (ms: number) => new Date(ms).toISOString();
const sec = (ms: number) => Math.floor(ms / 1000);

for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|RESEND_|DATABASE_URL)/.test(k)) delete process.env[k];
const dir = mkdtempSync(path.join(tmpdir(), "rn-year-pause-"));
Object.assign(process.env, {
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", STRIPE_PRICE_CLOSE_MONTH: "price_cm", STRIPE_PRICE_CLOSE_YEAR: "price_cy", STRIPE_API_URL: "http://stripe.test",
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://merlin.example.com", RN_ULTRA: "on",
});

/* ---------- Stripe's stand-in: one subscription, the day of its next charge ---------- */
type Sub = { next: number; trialing: boolean; skips: number | null; prorated: boolean; ends: boolean };
const subs: Record<string, Sub> = {};
let calls: string[] = [];
let down = false;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(u instanceof Request ? u.url : u));
  if (url.origin !== "http://stripe.test") throw new Error("offline");
  const body = new URLSearchParams(String(init?.body ?? ""));
  calls.push(`${init?.method ?? "GET"} ${url.pathname.replace("/v1/", "")} ${decodeURIComponent(String(init?.body ?? ""))}`);
  if (down) throw new Error("no answer");
  const s = subs[/subscriptions\/(\w+)/.exec(url.pathname)?.[1] ?? ""];
  if (s && init?.method === "POST") {
    const te = body.get("trial_end");
    if (te) {
      if (te !== "now" && Number(te) * 1000 <= Date.now()) return Response.json({ error: { message: "trial_end must be in the future" } }, { status: 400 });
      s.next = te === "now" ? Date.now() : Number(te) * 1000;
      s.trialing = te !== "now";
      s.prorated ||= body.get("proration_behavior") !== "none";
    }
    if (body.get("pause_collection") === "") s.skips = null;
    if (body.has("pause_collection[resumes_at]")) s.skips = Number(body.get("pause_collection[resumes_at]")) * 1000;
    if (body.has("cancel_at_period_end")) s.ends = body.get("cancel_at_period_end") === "true";
  }
  return Response.json({ id: "x", data: [] });
}) as typeof fetch;
/** The day Stripe next takes money: a charge that falls in a pause of the older kind is skipped for a year. Null: none, it ends. */
const charges = (x: string): number | null => (subs[x].ends ? null : subs[x].skips && subs[x].next < subs[x].skips! ? subs[x].next + 365 * DAY : subs[x].next);

const E = START + 100 * DAY;
const names = { mem_a: "Ann Year", mem_b: "Bea Early", mem_c: "Cy Lastday", mem_d: "Di Closing", mem_e: "Eve Booked", mem_f: "Flo Paused", mem_g: "Gil Over", mem_h: "Hal Month", mem_i: "Ivy Silent", mem_j: "Jo Founding" };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(START - 30 * DAY), members: Object.entries(names).map(([id, n]) => ({ id, name: n, email: `${id}@merlin-people-made-up.co`, title: "Fractional CFO", token: `tok-${id}-0001` })), companies: [], engagements: [], contacts: [] }));
const year = (x: string, end = E, more: Any = {}) => {
  subs[`sub_${x}`] = { next: end, trialing: false, skips: null, prorated: false, ends: false };
  return { customerId: `cus_${x}`, subscriptionId: `sub_${x}`, subStatus: "active", interval: "year", tier: "pro", paidSince: iso(end - 365 * DAY), proUntil: iso(end), invoiceId: `in_${x}`, periodStart: iso(end - 365 * DAY), cents: 59000, ...more };
};
const old = (x: string, from: number, until: number) => {
  const r = year(x, from, { pausedFrom: iso(from), pausedUntil: iso(until) });
  subs[`sub_${x}`].skips = until;
  return r;
};
const MONTH_ON = START + 30 * DAY;
const members = {
  mem_a: year("a"), mem_b: year("b"), mem_c: year("c", START + DAY), mem_d: year("d"),
  mem_e: old("e", START + 20 * DAY, START + 50 * DAY), mem_f: old("f", START - 5 * DAY, START + 25 * DAY), mem_g: old("g", START - 60 * DAY, START - 30 * DAY),
  mem_h: { ...year("h", MONTH_ON), interval: "month", cents: 5900 }, mem_i: year("i"), mem_j: { ...year("j", MONTH_ON), interval: "month", cents: 2900, founding: { at: iso(START - 9 * DAY) } },
};
subs.sub_f.next = START + 360 * DAY; // Stripe made and skipped that year's invoice already.
subs.sub_g.next = START + 305 * DAY;
subs.sub_g.skips = null;
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, billing: { members, events: [], payments: [], ended: [] } }));

try {
  const t = (await import("../lib/table.ts")) as Any;
  const S = (await import("../lib/billing/server.ts")) as Any;
  const R = (await import("../lib/billing/rules.ts")) as Any;
  const M = (await import("../lib/creditsMeter.ts")) as Any;
  const A = (await import("../lib/account.ts")) as Any;
  const P = await import("../lib/plan.ts");
  const T = t.tableInternals;
  const rec = async (id: string) => structuredClone((await t.loadState()).billing.members[id]);
  const plan = async (id: string) => (await t.buildView(`tok-${id}-0001`)).me.plan;
  const ask = (id: string, op: string, more: Any = {}) => S.billingAction(`tok-${id}-0001`, op, more).then((x: Any) => x.message, (e: Error) => `ERR ${e.message}`);
  let n = 0;
  const say = (id: string, type: string, object: Any) =>
    T.mutate((s: Any) => {
      const x = id.slice(4);
      return R.applyEvent(s.billing, { id: `evt_${++n}`, type, created: sec(Date.now()), data: { object: { customer: `cus_${x}`, ...object } } }, { nowMs: Date.now(), memberOf: () => id, tierOf: () => "pro" });
    });
  const invoice = (x: string, reason: string, from: number, to: number, cents: number) => ({ id: `in_${x}_${++n}`, billing_reason: reason, amount_paid: cents, parent: { subscription_details: { subscription: `sub_${x}`, metadata: {} } }, lines: { data: [{ period: { start: sec(from), end: sec(to) }, price: { id: "price_y", recurring: { interval: "year" } } }] } });
  /** What Stripe says after a move: the subscription reads trialing, and a $0 invoice for the time up to the new day. */
  const stripeSays = async (id: string) => {
    const x = id.slice(4);
    await say(id, "customer.subscription.updated", { id: `sub_${x}`, status: subs[`sub_${x}`].trialing ? "trialing" : "active", trial_end: sec(subs[`sub_${x}`].next), pause_collection: null });
    return say(id, "invoice.paid", invoice(x, "subscription_update", Date.now(), subs[`sub_${x}`].next, 0));
  };
  const at = (id: string, ms: number) => rec(id).then((r) => P.planOf(r, ms));
  const React = (await import("react")).default;
  (globalThis as Any).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const B = (await import("../app/post/Billing.tsx")) as Any;
  const day = B.planDay as (x: string) => string;
  const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
  const status = (p: Any) => text(renderToStaticMarkup(React.createElement(B.Status, { plan: p })));
  const cards = (p: Any) => text(renderToStaticMarkup(React.createElement(B.PlanManageCards, { plan: p, refresh: async () => {} })));

  console.log("\nA yearly plan, paused");
  const until = Date.parse(R.addMonths(iso(START), 1));
  const long = until - START;
  const before = await plan("mem_a");
  const near = (a: number, b: number) => Math.abs(a - b) < 60_000;
  check("the page before a tap: Free until when, and the new renewal day", cards(before).includes(`Pause Pro for a month, at no charge. Your renewal moves to ${day(iso(E + long))}.`) && cards(before).includes(`You are on Free from today until ${day(iso(until))}`) && cards(before).includes("Pause for a month"), cards(before));
  check("...and beside the cancel, the old day and the new one", B.cancelLine(before).includes(`your renewal moves from ${day(iso(E))} to ${day(iso(E + long))}`) && !/month on Free with no charge/.test(B.cancelLine(before)), B.cancelLine(before));
  let m = await ask("mem_a", "pause");
  let r = await rec("mem_a");
  check("the answer says both days", m === `Paused. You're on Free until ${day(r.pausedUntil)}, then Pro comes back by itself. Your plan now renews on ${day(r.proUntil)}.`, m);
  check("Stripe: the next charge is later by as long as the pause, with no charge, no credit and no invoice skipped", near(charges("sub_a")!, E + long) && !subs.sub_a.prorated && subs.sub_a.skips === null && calls.length === 1, { c: calls, s: subs.sub_a });
  const grants = await stripeSays("mem_a");
  const r2 = await rec("mem_a");
  check("Stripe's events after it: no credits, no money in, the pause stands", !grants.grants.length && r2.pausedUntil === r.pausedUntil && r2.proUntil === r.proUntil && r2.invoiceId === "in_a" && r2.periodStart === r.periodStart && !(await t.loadState()).billing.payments.length, r2);
  check("Free from now, Pro at the month's end by itself, and to the new day", (await at("mem_a", START + DAY)) === "free" && (await at("mem_a", until - 5000)) === "free" && (await at("mem_a", until + 5000)) === "pro" && (await at("mem_a", E + long - 60_000)) === "pro", r2);
  const pv = await plan("mem_a");
  check("the page meanwhile: Paused, back when, renews when, and End the pause", pv.pause === "now" && status(pv).includes(`You're on Free until ${day(r.pausedUntil)}`) && status(pv).includes(`Your plan renews on ${day(r.proUntil)}.`), status(pv));
  check("a second pause waits for the first", (await ask("mem_a", "pause")) === "ERR Pro is paused already.");
  const daysOfPro = (x: Any) => (Date.parse(x.proUntil) - Date.parse(x.pausedUntil) + (Date.parse(x.pausedFrom) - START)) / DAY;
  check("no paid day is lost", Math.abs(daysOfPro(r) - 100) < 0.01, daysOfPro(r));

  console.log("\nThe year's credits");
  const refs = new Set<string>();
  for (let d = 0; d < 366 + 31; d++) {
    const ref = R.dueGrantRef({ ...r, periodStart: iso(START - 5 * DAY), proUntil: iso(START - 5 * DAY + 365 * DAY + long), renewsAt: iso(START - 5 * DAY + 365 * DAY + long) }, START + d * DAY);
    if (ref) refs.add(ref);
  }
  check("all twelve months of credits still come, none in the paused month", refs.size === 12, [...refs]);
  const ng = M.nextGrantOf({ ...r, periodStart: iso(START - 5 * DAY) }, until + DAY)!;
  check("the next credits' day moves with the year", near(Date.parse(ng), Date.parse(R.addMonths(iso(START - 5 * DAY), 1)) + long), ng);

  console.log("\nThe renewal comes");
  go(E + long + 30 * 60_000);
  check("in the hour of the renewal, with Stripe's word still the old one: Pro", (await at("mem_a", Date.now())) === "pro", await rec("mem_a"));
  const paid = await say("mem_a", "invoice.paid", invoice("a", "subscription_cycle", E + long, E + long + 365 * DAY, 59000));
  r = await rec("mem_a");
  check("paid: a whole year on, one month's credits, and nothing of the pause left", near(Date.parse(r.proUntil), E + long + 365 * DAY) && paid.grants.length === 1 && !r.renewsAt && !r.movedEnds && !r.pausedMs && !r.pausedUntil, r);
  go(START);

  console.log("\nEnded early");
  await ask("mem_b", "pause");
  go(START + 10 * DAY);
  m = await ask("mem_b", "resume");
  await stripeSays("mem_b");
  r = await rec("mem_b");
  check("Pro at once, and the renewal later only by the 10 days taken", (await at("mem_b", Date.now())) === "pro" && near(charges("sub_b")!, E + 10 * DAY) && near(Date.parse(r.proUntil), E + 10 * DAY) && m === `Pro is back. Your plan renews on ${day(r.proUntil)}.`, { m, r });
  await say("mem_b", "invoice.paid", invoice("b", "subscription_update", START, E + long, 0));
  check("the first move's own $0 invoice, late: the day stays", near(Date.parse((await rec("mem_b")).proUntil), E + 10 * DAY));
  await ask("mem_b", "pause");
  r = await rec("mem_b");
  check("paused again: a month more from there", near(Date.parse(r.proUntil), E + 10 * DAY + Date.parse(r.pausedUntil) - Date.now()) && near(charges("sub_b")!, Date.parse(r.proUntil)), r);
  go(Date.parse(r.pausedUntil) + HOUR);
  const late = await ask("mem_b", "resume");
  check("End the pause on a page left open past its end: nothing moves", late === "ERR Pro isn't paused." && near(charges("sub_b")!, Date.parse(r.proUntil)), late);
  const waits = await ask("mem_b", "tier", { tier: "close" });
  const wp = await ask("mem_b", "tierPreview", { tier: "close" });
  check("a move to Ultra waits for the moved renewal: Stripe would price it at $0", waits === `ERR You can change your plan when your year renews on ${day(r.proUntil)}.` && wp === waits && (await plan("mem_b")).moveWaits === r.renewsAt, waits);
  m = await ask("mem_b", "cancel");
  check("cancelled after a pause: Pro to the moved day, nothing charged", charges("sub_b") === null && (await rec("mem_b")).cancelAt === r.proUntil && m.includes(day(r.proUntil)), m);
  go(START);

  console.log("\nPaused a day before the renewal");
  await ask("mem_c", "pause");
  r = await rec("mem_c");
  check("the old day passes uncharged, Pro is back for the day that was left, and the charge comes after it", near(charges("sub_c")!, START + DAY + long) && (await at("mem_c", START + DAY + HOUR)) === "free" && (await at("mem_c", until + HOUR)) === "pro" && !R.renewingUntil(r, START + DAY + HOUR), r);
  go(START + DAY - 5 * 60_000);
  await T.mutate((s: Any) => void Object.assign(s.billing.members.mem_i, { proUntil: iso(START + DAY) }));
  check("in the last 10 minutes of the year: not now, in plain words", (await ask("mem_i", "pause")) === `ERR ${R.PAUSE_WAITS}`);
  go(START);
  await T.mutate((s: Any) => void Object.assign(s.billing.members.mem_i, { proUntil: iso(E) }));

  console.log("\nStripe doesn't answer");
  down = true;
  m = await ask("mem_i", "pause");
  down = false;
  r = await rec("mem_i");
  check("nothing is paused and no day moves", /^ERR Merlin couldn't reach/.test(m) && !r.pausedUntil && r.proUntil === iso(E) && !r.renewsAt && charges("sub_i") === E, { m, r });

  console.log("\nThe account closes while paused");
  await ask("mem_d", "pause");
  await A.closeAccount("tok-mem_d-0001", {});
  r = await rec("mem_d");
  check("nothing more is charged, and brought back within 30 days the paid year goes on to the moved day", charges("sub_d") === null && r.cancelAt === r.proUntil && P.planOf(r, until + DAY) === "pro" && P.planOf(r, Date.parse(r.proUntil) + HOUR) === "free", r);

  console.log("\nPaused the older way");
  check("(as they stand: Stripe would charge them a year late, and Pro would not come back)", charges("sub_e")! > START + 300 * DAY && charges("sub_f")! > START + 300 * DAY);
  calls = [];
  const fixed = await S.repairYearPauses();
  check("set right once: charged the day they were told Pro is back, nothing before; a month already over is counted, and never charged on its own", fixed.repaired === 2 && fixed.over === 1 && charges("sub_e") === START + 50 * DAY && charges("sub_f") === START + 25 * DAY && !calls.some((c) => /sub_g/.test(c)) && !subs.sub_e.prorated, { fixed, calls });
  await stripeSays("mem_e");
  await stripeSays("mem_f");
  calls = [];
  check("...and not again", (await S.repairYearPauses()).repaired === 0 && !calls.length);
  check("booked: Pro to the end of the paid year, Free for the month, then Pro while the payment is on its way", (await at("mem_e", START + 19 * DAY)) === "pro" && (await at("mem_e", START + 21 * DAY)) === "free" && (await at("mem_e", START + 50 * DAY + HOUR)) === "pro", await rec("mem_e"));
  check("running: Free to the day told, then Pro", (await at("mem_f", START + DAY)) === "free" && (await at("mem_f", START + 25 * DAY + HOUR)) === "pro");
  go(START + 25 * DAY + HOUR);
  await say("mem_f", "invoice.paid", invoice("f", "subscription_cycle", START + 25 * DAY, START + 390 * DAY, 59000));
  check("...and paid: a year from there", near(Date.parse((await rec("mem_f")).proUntil), START + 390 * DAY));
  go(START + DAY);
  m = await ask("mem_e", "resume");
  check("booked, and ended before it began: the old renewal day again", near(charges("sub_e")!, START + 20 * DAY) && (await at("mem_e", Date.now())) === "pro" && m.startsWith("Pro is back. Your plan renews on"), m);
  await T.mutate((s: Any) => void (s.billing.members.mem_f = old("f", START - 5 * DAY, START + 25 * DAY)));
  check("running, before the tap: the page says ending it sooner charges the year", status(await plan("mem_f")).includes("End the pause sooner and your new year is charged that day."), status(await plan("mem_f")));
  m = await ask("mem_f", "resume");
  check("...and it does: Pro at once, charged now", (await at("mem_f", Date.now())) === "pro" && near(charges("sub_f")!, Date.now()) && m === "Pro is back. Your new year starts today, and its payment is on its way.", { m, s: subs.sub_f });
  go(START);

  const L = (await import("../lib/billing/lookPlus.ts").catch(() => null)) as Any;
  if (L) {
    console.log("\nVisitors+ beside it");
    const U = START + 12 * DAY;
    const give = (id: string, more: Any = {}) => {
      const x = id.slice(4);
      subs[`sub_${x}`] = { next: E, trialing: false, skips: null, prorated: false, ends: false };
      subs[`sub_n_${x}`] = { next: U, trialing: false, skips: null, prorated: false, ends: false };
      return T.mutate((s: Any) => void (s.billing.members[id] = { ...year(x), lookPlus: { subscriptionId: `sub_n_${x}`, status: "active", until: iso(U), cents: 3500, ...more } }));
    };
    await give("mem_i");
    const lp = await plan("mem_i");
    check("the page before a tap says its day too", lp.pauseMoves.names === iso(U + long) && cards(lp).includes(`Visitors+ pauses too, and renews on ${day(iso(U + long))}.`), lp.pauseMoves);
    m = await ask("mem_i", "pause");
    r = await rec("mem_i");
    check("paused with the plan: its next charge moves as far, no charge, no credit, and it isn't ended", near(charges("sub_n_i")!, U + long) && !subs.sub_n_i.prorated && near(charges("sub_i")!, E + long) && r.lookPlus.until === iso(U + long) && !r.lookPlus.moveTo && !r.lookPlus.cancelAt && m.endsWith(`Visitors+ pauses too, and renews on ${day(iso(U + long))}.`), { m, r });
    await say("mem_i", "customer.subscription.updated", { id: "sub_n_i", status: "trialing", metadata: { kind: "lookplus" } });
    await say("mem_i", "invoice.paid", { ...invoice("n_i", "subscription_cycle", START, U + long, 0), customer: "cus_i", metadata: { kind: "lookplus" } });
    await S.syncLookPlus(null);
    r = await rec("mem_i");
    check("Stripe's $0 invoice and the hourly round leave it be", r.lookPlus.until === iso(U + long) && charges("sub_n_i") !== null && !r.lookPlus.cancelAt, r.lookPlus);
    check("no names while paused, and names again when Pro is back, also in the hour of its own renewal", !L.lookPlusOn(r, START + DAY) && L.lookPlusOn(r, until + HOUR) && L.lookPlusOn(r, U + long + HOUR) && L.lookPlusStop(r, until + HOUR) === null, r.lookPlus);
    go(START + 10 * DAY);
    await ask("mem_i", "resume");
    r = await rec("mem_i");
    check("ended early: both renewals later only by the 10 days taken", near(charges("sub_n_i")!, U + 10 * DAY) && near(charges("sub_i")!, E + 10 * DAY) && L.lookPlusOn(r, Date.now()), r);
    go(U + 10 * DAY + HOUR);
    await say("mem_i", "invoice.paid", { ...invoice("n_i", "subscription_cycle", U + 10 * DAY, U + 40 * DAY, 3500), customer: "cus_i", metadata: { kind: "lookplus" } });
    r = await rec("mem_i");
    check("...and its next payment: a month from there", near(Date.parse(r.lookPlus.until), U + 40 * DAY) && !r.lookPlus.movedEnds, r.lookPlus);
    go(START);
    await give("mem_b");
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: Any, i: Any) => { if (/sub_n_b/.test(String(u))) throw new Error("no answer"); return real(u, i); }) as typeof fetch;
    await ask("mem_b", "pause");
    globalThis.fetch = real;
    check("Stripe answers for the plan and not for it: noted", (await rec("mem_b")).lookPlus.moveTo === iso(U + long) && charges("sub_n_b") === U);
    await S.syncLookPlus(null);
    check("...and done on the next round", charges("sub_n_b") === U + long && !(await rec("mem_b")).lookPlus.moveTo);
    await give("mem_c", { until: iso(START + 5 * 60_000) });
    check("its own charge is minutes away: the pause waits, nothing moves", (await ask("mem_c", "pause")) === `ERR ${R.PAUSE_WAITS}` && charges("sub_c") === E);
    await give("mem_d");
    await T.mutate((s: Any) => void (s.closures && delete s.closures.mem_d));
    await ask("mem_d", "pause");
    await T.mutate((s: Any) => void ((s.closures ??= {}).mem_d = { at: iso(START) }));
    await S.syncLookPlus(null);
    check("the account closes while paused: it is never charged again", charges("sub_n_d") === null);
  }

  console.log("\nBy the month, as before");
  calls = [];
  m = await ask("mem_h", "pause");
  r = await rec("mem_h");
  check("a monthly pause still starts when the paid month ends, and its page is unchanged", r.pausedFrom === iso(MONTH_ON) && !r.renewsAt && /pause_collection\[behavior\]=void/.test(calls[0]) && !(await plan("mem_h")).pauseMoves, { m, r, calls });
  const F = (await import("../lib/billing/founding.ts")) as Any;
  check("the founding price is for the monthly plan only, so no yearly pause touches it", !F.foundingCheckout(true, "pro", "year") && F.foundingCheckout(true, "pro", "month") === true);
  await ask("mem_j", "pause");
  check("a founding member's monthly pause: no trial, no new price sent", !calls.some((c) => /sub_j/.test(c) && /trial_end|price|coupon/.test(c)), calls);
} catch (e) {
  failed++;
  console.log("FAIL the run threw", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
