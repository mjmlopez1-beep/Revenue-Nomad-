/**
 * Stripe, through its REST API with fetch: Checkout for the subscription and the top-up, the
 * Customer Portal for the card, invoices and cancelling, subscription updates for cancel and pause,
 * and the webhook signature check. No SDK.
 *
 *   STRIPE_SECRET_KEY       the secret key (sk_live_... or sk_test_...). Never logged, never sent to the browser.
 *   STRIPE_WEBHOOK_SECRET   the webhook endpoint's signing secret (whsec_...)
 *   STRIPE_PRICE_MONTH      the price id of Pro monthly ($59)
 *   STRIPE_PRICE_YEAR       the price id of Pro yearly ($590)
 *   STRIPE_PRICE_CLOSE_MONTH  the price id of Close monthly ($79)
 *   STRIPE_PRICE_CLOSE_YEAR   the price id of Close yearly ($790). Without both there is no Close checkout.
 *   STRIPE_PRICE_TOPUP      the price id of the one-time top-up ($19 for 50 credits). Without it there is no top-up.
 *   (The one-time proposal pack has no price id: its Checkout charges PRICES.aiPack inline, so the button and the charge
 *    never disagree. STRIPE_PRICE_AIPACK is no longer read.)
 *   RN_SURVEY_CODE          the code survey respondents type (e.g. RN-SURVEY10). Members can type any promotion code at checkout.
 *   STRIPE_PROMO_SURVEY     optional: that code's promotion code id (promo_...), so a member who arrives with
 *                           ?code=RN-SURVEY10 gets it applied without typing it.
 *   STRIPE_COUPON_BETA      optional: the beta coupon's id (50% off, repeating, 3 months). Unset: the coupon with the
 *                           fixed id merlin-beta-50-3m, looked up and made once if missing (betaCoupon).
 *   STRIPE_COUPON_BETA_YEAR optional: the yearly beta coupon's id (50% off, once: the first year). Unset: merlin-beta-50-1y,
 *                           the same way.
 *   STRIPE_API_URL          tests only: where requests go instead of https://api.stripe.com
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { BETA_COUPON_ID, BETA_COUPON_YEAR_ID, BETA_MONTHS, BETA_OFF, PACK_PROPOSALS, PRICES } from "./rules";

export class StripeError extends Error {}

const apiBase = () => (process.env.STRIPE_API_URL?.trim() || "https://api.stripe.com").replace(/\/$/, "");
const key = () => process.env.STRIPE_SECRET_KEY?.trim() ?? "";

/** Stripe's form encoding: nested keys as a[b][c]. */
export function formBody(params: Record<string, string | number | boolean | null | undefined>): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) out.append(k, String(v));
  return out.toString();
}

/** One API call. Errors carry Stripe's message (never the key), and nothing about cards is ever sent or logged here. */
async function call(method: "GET" | "POST", path: string, params: Record<string, string | number | boolean | null | undefined> = {}, idempotencyKey?: string): Promise<Record<string, unknown>> {
  if (!key()) throw new StripeError("Payments aren't set up yet.");
  const body = method === "POST" ? formBody(params) : undefined;
  const qs = method === "GET" && Object.keys(params).length ? `?${formBody(params)}` : "";
  let r: Response;
  try {
    r = await fetch(`${apiBase()}/v1/${path}${qs}`, {
      method,
      headers: { Authorization: `Bearer ${key()}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotencyKey && method === "POST" ? { "Idempotency-Key": idempotencyKey } : {}) },
      body,
    });
  } catch {
    throw new StripeError("Merlin couldn't reach the payment service. Try again in a moment.");
  }
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const msg = (data.error as { message?: string } | undefined)?.message;
    console.error(`stripe ${method} ${path.split("/")[0]} failed: ${r.status}${msg ? ` ${String(msg).slice(0, 200)}` : ""}`);
    throw new StripeError("The payment service said no. Try again in a moment.");
  }
  return data;
}

type PriceKey = "month" | "year" | "closeMonth" | "closeYear" | "topup";
const PRICE_ENV: Record<PriceKey, string> = { month: "STRIPE_PRICE_MONTH", year: "STRIPE_PRICE_YEAR", closeMonth: "STRIPE_PRICE_CLOSE_MONTH", closeYear: "STRIPE_PRICE_CLOSE_YEAR", topup: "STRIPE_PRICE_TOPUP" };
const price = (k: PriceKey) => process.env[PRICE_ENV[k]]?.trim() ?? "";
export const topupReady = () => !!price("topup");
/** The pack is open whenever Stripe is: its price is PRICES.aiPack, charged inline (checkoutAiPack). */
export const aiPackReady = () => !!key();
/** Close can be bought: both its prices are set up. */
export const closeReady = () => !!price("closeMonth") && !!price("closeYear");
/**
 * Each price set up at Stripe against what Merlin shows (PRICES, the one source every page, email, the Terms and the
 * connector read): the variables whose Stripe amount differs, in plain words, never a key. Empty when they all agree,
 * or when Stripe can't be asked. Said in the server log when it starts (instrumentation.ts), so a member is never shown
 * one price and charged another without the owner knowing.
 */
export async function priceDrift(): Promise<string[]> {
  if (!key()) return [];
  const want: Record<PriceKey, number> = { month: PRICES.month, year: PRICES.year, closeMonth: PRICES.closeMonth, closeYear: PRICES.closeYear, topup: PRICES.topup };
  const out: string[] = [];
  for (const k of Object.keys(PRICE_ENV) as PriceKey[]) {
    const id = price(k);
    if (!id) continue;
    try {
      const r = await call("GET", `prices/${encodeURIComponent(id)}`);
      const cents = typeof r.unit_amount === "number" ? r.unit_amount : null;
      if (cents !== null && cents !== want[k] * 100) out.push(`${PRICE_ENV[k]} charges $${(cents / 100).toFixed(cents % 100 ? 2 : 0)} but Merlin shows $${want[k]}`);
    } catch {
      return out;
    }
  }
  return out;
}

/** The price id for a tier and interval. */
export const priceFor = (tier: "pro" | "close", interval: "month" | "year") => price(tier === "close" ? (interval === "year" ? "closeYear" : "closeMonth") : interval);
/** Which tier a Stripe price id is, for the webhook (lib/billing/rules.ts EventCtx.tierOf). Null for one we don't know. */
export function tierOfPrice(id: string | null): "pro" | "close" | null {
  if (!id) return null;
  if (id === price("closeMonth") || id === price("closeYear")) return "close";
  if (id === price("month") || id === price("year")) return "pro";
  return null;
}

/** The survey code, when this is it (case and spaces don't matter). */
export function surveyCode(raw: unknown): boolean {
  const want = process.env.RN_SURVEY_CODE?.trim().toUpperCase();
  return !!want && String(raw ?? "").trim().toUpperCase() === want;
}

/**
 * The beta coupons' ids (lib/billing/rules.ts BETA_OFF): for a monthly plan STRIPE_COUPON_BETA when set,
 * else the fixed id BETA_COUPON_ID (percent_off 50, duration repeating, duration_in_months 3); for a yearly
 * plan STRIPE_COUPON_BETA_YEAR when set, else BETA_COUPON_YEAR_ID (percent_off 50, duration once: the first
 * yearly invoice). Each is looked up at Stripe first (GET /v1/coupons/<id>) and made only when Stripe says it
 * is missing (POST /v1/coupons with that id). Stripe refuses a second coupon with the same id, so there is
 * never a duplicate, even when two checkouts race: the loser looks it up again. Kept once found.
 *
 * A repeating coupon counts its months from when it is applied, the trial's days included, so a
 * subscription bought in the trial (first charge at the trial's end, under a month away) still has
 * its first 3 monthly invoices at half price.
 */
type BetaKind = "month" | "year";
const BETA_TERMS: Record<BetaKind, { id: string; env: string; params: Record<string, string | number>; name: string }> = {
  month: { id: BETA_COUPON_ID, env: "STRIPE_COUPON_BETA", params: { percent_off: BETA_OFF, duration: "repeating", duration_in_months: BETA_MONTHS }, name: `Merlin beta: ${BETA_OFF}% off ${BETA_MONTHS} months` },
  year: { id: BETA_COUPON_YEAR_ID, env: "STRIPE_COUPON_BETA_YEAR", params: { percent_off: BETA_OFF, duration: "repeating", duration_in_months: 12 }, name: `Merlin beta: ${BETA_OFF}% off the first year` },
};
const betaCouponIds: Partial<Record<BetaKind, Promise<string>>> = {};
export function betaCoupon(kind: BetaKind = "month"): Promise<string> {
  const t = BETA_TERMS[kind];
  const set = process.env[t.env]?.trim();
  if (set) return Promise.resolve(set);
  betaCouponIds[kind] ??= (async () => {
    const found = await callMaybe("GET", `coupons/${encodeURIComponent(t.id)}`);
    if (found) return checkCoupon(found, kind);
    try {
      return checkCoupon(await call("POST", "coupons", { id: t.id, ...t.params, name: t.name }), kind);
    } catch (e) {
      // Made by another checkout a moment ago: it is there now.
      const again = await callMaybe("GET", `coupons/${encodeURIComponent(t.id)}`);
      if (again) return checkCoupon(again, kind);
      throw e;
    }
  })().catch((e) => {
    delete betaCouponIds[kind];
    throw e;
  });
  return betaCouponIds[kind]!;
}
/** A coupon Stripe has under our id must be the beta's terms; anything else is never applied. */
function checkCoupon(c: Record<string, unknown>, kind: BetaKind): string {
  const t = BETA_TERMS[kind];
  const ok = c.id === t.id && c.valid !== false && Object.entries(t.params).every(([k, v]) => c[k] === v);
  if (!ok) {
    console.error("stripe beta coupon has other terms; not applied");
    throw new StripeError("The beta price isn't ready at the payment service. Try again in a moment.");
  }
  return t.id;
}
/** For tests: forget the coupons found. */
export const resetBetaCoupon = () => void (delete betaCouponIds.month, delete betaCouponIds.year);

/** A GET that answers null when Stripe says there is no such thing (404), and throws on anything else. */
async function callMaybe(method: "GET", path: string): Promise<Record<string, unknown> | null> {
  if (!key()) throw new StripeError("Payments aren't set up yet.");
  let r: Response;
  try {
    r = await fetch(`${apiBase()}/v1/${path}`, { method, headers: { Authorization: `Bearer ${key()}` } });
  } catch {
    throw new StripeError("Merlin couldn't reach the payment service. Try again in a moment.");
  }
  if (r.status === 404) return null;
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    console.error(`stripe ${method} ${path.split("/")[0]} failed: ${r.status}`);
    throw new StripeError("The payment service said no. Try again in a moment.");
  }
  return data;
}

interface Who {
  /** Our opaque reference for the member (never their id or name). */
  ref: string;
  email: string;
  customerId?: string;
}

/**
 * Checkout for Pro, monthly or yearly. Promotion codes can be typed; the survey code is applied when
 * the member brought it. `trialEnd` (unix seconds, lib/billing/rules keepTrialEnd): bought during the
 * trial, the subscription starts trialing to then, so the days left are kept and the first charge
 * lands when the trial ends. It goes in the metadata too, so the webhook reads it on every event.
 */
export async function checkoutPro(who: Who, interval: "month" | "year", base: string, code?: unknown, trialEnd?: number | null, tier: "pro" | "close" = "pro", coupon?: string | null): Promise<string> {
  // A beta member's first plan: the beta coupon, in place of any code (Stripe takes one discount here).
  const promo = coupon ? "" : surveyCode(code) ? process.env.STRIPE_PROMO_SURVEY?.trim() : "";
  const trial = trialEnd && Number.isFinite(trialEnd) ? Math.floor(trialEnd) : null;
  const s = await call("POST", "checkout/sessions", {
    mode: "subscription",
    "line_items[0][price]": priceFor(tier, interval),
    "line_items[0][quantity]": 1,
    // Back on Home, where the one-time welcome is (app/post/TradingPost.tsx reads paid=1, and plan= for the thanks to name the plan bought).
    success_url: `${base}/?paid=1&plan=${tier}`,
    cancel_url: `${base}/?p=billing`,
    client_reference_id: who.ref,
    "metadata[ref]": who.ref,
    "metadata[interval]": interval,
    "metadata[tier]": tier,
    "subscription_data[metadata][ref]": who.ref,
    "subscription_data[metadata][tier]": tier,
    ...(trial ? { "subscription_data[trial_end]": trial, "subscription_data[metadata][trial_end]": trial, "metadata[trial_end]": trial } : {}),
    ...(who.customerId ? { customer: who.customerId } : { customer_email: who.email }),
    // Stripe takes one or the other: a discount applied for them (the beta coupon, else the survey code), or a box to type one.
    ...(coupon ? { "discounts[0][coupon]": coupon, "metadata[beta]": 1, "subscription_data[metadata][beta]": 1 } : promo ? { "discounts[0][promotion_code]": promo } : { allow_promotion_codes: true }),
  });
  if (typeof s.url !== "string") throw new StripeError("The payment page didn't open. Try again in a moment.");
  return s.url;
}

/** Checkout for the one-time top-up: 50 credits. */
export async function checkoutTopup(who: Who, base: string): Promise<string> {
  const s = await call("POST", "checkout/sessions", {
    mode: "payment",
    "line_items[0][price]": price("topup"),
    "line_items[0][quantity]": 1,
    success_url: `${base}/?p=billing&topup=1`,
    cancel_url: `${base}/?p=billing`,
    client_reference_id: who.ref,
    "metadata[ref]": who.ref,
    "metadata[kind]": "topup",
    ...(who.customerId ? { customer: who.customerId } : { customer_email: who.email, customer_creation: "always" }),
    allow_promotion_codes: true,
  });
  if (typeof s.url !== "string") throw new StripeError("The payment page didn't open. Try again in a moment.");
  return s.url;
}

/** The pack's line on Checkout: PRICES.aiPack in cents, said the way the app says it (no stored price to drift from it). */
export const AI_PACK_ITEM = { cents: PRICES.aiPack * 100, name: `Proposal pack: ${PACK_PROPOSALS} more proposals` };

/** Checkout for the one-time proposal pack. The same pattern as the top-up, with the price given inline (AI_PACK_ITEM). */
export async function checkoutAiPack(who: Who, base: string): Promise<string> {
  const s = await call("POST", "checkout/sessions", {
    mode: "payment",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": AI_PACK_ITEM.cents,
    "line_items[0][price_data][product_data][name]": AI_PACK_ITEM.name,
    "line_items[0][quantity]": 1,
    success_url: `${base}/?p=billing&aipack=1`,
    cancel_url: `${base}/?p=billing`,
    client_reference_id: who.ref,
    "metadata[ref]": who.ref,
    "metadata[kind]": "aipack",
    ...(who.customerId ? { customer: who.customerId } : { customer_email: who.email, customer_creation: "always" }),
    allow_promotion_codes: true,
  });
  if (typeof s.url !== "string") throw new StripeError("The payment page didn't open. Try again in a moment.");
  return s.url;
}

/** The Customer Portal: card, invoices, cancel. */
export async function portal(customerId: string, base: string): Promise<string> {
  const s = await call("POST", "billing_portal/sessions", { customer: customerId, return_url: `${base}/?p=billing` });
  if (typeof s.url !== "string") throw new StripeError("The billing page didn't open. Try again in a moment.");
  return s.url;
}

/**
 * Move a subscription between Pro and Close at the same interval: its one item takes the
 * other price, with Stripe's proration (an upgrade invoices the difference now, a downgrade credits
 * it to the next invoice). The tier goes in the metadata too, so the webhook reads it.
 */
export async function changeTier(subscriptionId: string, tier: "pro" | "close", interval: "month" | "year"): Promise<void> {
  const sub = await call("GET", `subscriptions/${encodeURIComponent(subscriptionId)}`);
  const item = ((sub.items as { data?: { id?: string }[] } | undefined)?.data ?? [])[0]?.id;
  if (!item) throw new StripeError("Merlin couldn't find your plan at the payment service. Try again in a moment.");
  // One move, one update at Stripe, however many times it is asked for at once (two tabs, a double
  // tap, two servers): the key names the subscription as it stands now and where it is going. An
  // upgrade makes a new invoice and a move changes the price, so a later move has another key.
  const cur = ((sub.items as { data?: { price?: { id?: string } }[] } | undefined)?.data ?? [])[0]?.price?.id ?? "";
  const latest = typeof sub.latest_invoice === "string" ? sub.latest_invoice : ((sub.latest_invoice as { id?: string } | null | undefined)?.id ?? "");
  const idem = `rn-tier-${createHash("sha256").update([subscriptionId, item, cur, latest, priceFor(tier, interval)].join("|")).digest("hex").slice(0, 40)}`;
  await call(
    "POST",
    `subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      "items[0][id]": item,
      "items[0][price]": priceFor(tier, interval),
      proration_behavior: tier === "close" ? "always_invoice" : "create_prorations",
      "metadata[tier]": tier,
    },
    idem,
  );
}

/**
 * What moving to `tier` would charge today, from Stripe's invoice preview (POST /v1/invoices/create_preview)
 * with the same proration the move uses: the sum of the preview's proration lines, in cents (0 or
 * less: nothing today). Null when Stripe can't say (the caller then words it without an amount).
 */
export async function previewTierCharge(customerId: string, subscriptionId: string, tier: "pro" | "close", interval: "month" | "year"): Promise<number | null> {
  try {
    const sub = await call("GET", `subscriptions/${encodeURIComponent(subscriptionId)}`);
    const item = ((sub.items as { data?: { id?: string }[] } | undefined)?.data ?? [])[0]?.id;
    if (!item) return null;
    const inv = await call("POST", "invoices/create_preview", {
      customer: customerId,
      subscription: subscriptionId,
      "subscription_details[items][0][id]": item,
      "subscription_details[items][0][price]": priceFor(tier, interval),
      "subscription_details[proration_behavior]": tier === "close" ? "always_invoice" : "create_prorations",
      "subscription_details[proration_date]": Math.floor(Date.now() / 1000),
    });
    const lines = ((inv.lines as { data?: Record<string, unknown>[] } | undefined)?.data ?? []).filter((l) => {
      const parent = (l.parent ?? {}) as Record<string, unknown>;
      const det = (parent.subscription_item_details ?? parent.invoice_item_details ?? {}) as Record<string, unknown>;
      return l.proration === true || det.proration === true;
    });
    const sum = lines.reduce((n, l) => n + (typeof l.amount === "number" ? l.amount : 0), 0);
    if (lines.length) return sum;
    return typeof inv.amount_due === "number" ? inv.amount_due : null;
  } catch {
    return null;
  }
}

/**
 * The customer's subscriptions at Stripe still alive (trialing, active, past_due, unpaid,
 * incomplete), newest first. Null when Stripe can't be asked (the caller falls back to what it kept).
 */
export async function liveSubscriptions(customerId: string): Promise<{ id: string; status: string }[] | null> {
  try {
    const r = await call("GET", "subscriptions", { customer: customerId, status: "all", limit: 20 });
    const rows = ((r.data as { id?: unknown; status?: unknown }[] | undefined) ?? []).filter((x) => typeof x.id === "string" && typeof x.status === "string");
    return rows.map((x) => ({ id: x.id as string, status: x.status as string })).filter((x) => ["trialing", "active", "past_due", "unpaid", "incomplete"].includes(x.status));
  } catch {
    return null;
  }
}

/** Cancel at the end of the paid period, or take that back. */
export const setCancel = (subscriptionId: string, on: boolean) => call("POST", `subscriptions/${encodeURIComponent(subscriptionId)}`, { cancel_at_period_end: on });

/** Pause: no invoices until `untilIso`, then they resume. `null` resumes now. */
export const setPause = (subscriptionId: string, untilIso: string | null) =>
  call(
    "POST",
    `subscriptions/${encodeURIComponent(subscriptionId)}`,
    untilIso ? { "pause_collection[behavior]": "void", "pause_collection[resumes_at]": Math.floor(Date.parse(untilIso) / 1000) } : { pause_collection: "" },
  );

/* ---------- the webhook signature ---------- */

/** How old a signed webhook may be (Stripe's default tolerance). */
export const SIGNATURE_TOLERANCE_S = 300;

/**
 * Check Stripe-Signature ("t=<unix>,v1=<hex>[,v1=...]"): an HMAC-SHA256 of "<t>.<raw body>" with
 * the endpoint secret, made within the tolerance. Compared in constant time.
 */
export function verifySignature(payload: string, header: string | null | undefined, secret: string, nowS = Math.floor(Date.now() / 1000), tolerance = SIGNATURE_TOLERANCE_S): "ok" | "missing" | "bad" | "old" {
  if (!header || !secret) return "missing";
  let ts = NaN;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((x) => x?.trim() ?? "");
    if (k === "t") ts = Number(v);
    else if (k === "v1" && /^[0-9a-f]{64}$/i.test(v)) sigs.push(v.toLowerCase());
  }
  if (!Number.isFinite(ts) || !sigs.length) return "bad";
  const want = Buffer.from(createHmac("sha256", secret).update(`${ts}.${payload}`, "utf8").digest("hex"));
  const match = sigs.some((s) => {
    const got = Buffer.from(s);
    return got.length === want.length && timingSafeEqual(got, want);
  });
  if (!match) return "bad";
  if (Math.abs(nowS - ts) > tolerance) return "old";
  return "ok";
}

/** A signature header for `payload`, as Stripe makes it. For tests. */
export const signFor = (payload: string, secret: string, ts = Math.floor(Date.now() / 1000)) => `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${payload}`, "utf8").digest("hex")}`;
