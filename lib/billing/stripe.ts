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
 *   (Discounts: checkout never applies one on its own, with one exception: a founding account (lib/billing/founding.ts)
 *    buying Pro monthly gets coupon FOUNDING_COUPON, which this file makes at Stripe the first time it is needed
 *    (ensureFoundingCoupon). Every other Checkout session has allow_promotion_codes, so a promotion code made in the
 *    Stripe dashboard and handed to someone is typed in Stripe's box there. Stripe refuses both on one session.)
 *   STRIPE_API_URL          tests only: where requests go instead of https://api.stripe.com
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { PACK_PROPOSALS, PRICES } from "./rules";
import { LOOK_PLUS, LOOK_PLUS_KIND } from "./lookPlus";
import { FOUNDING_COUPON, FOUNDING_MONTHS, FOUNDING_OFF_CENTS, foundingCheckout } from "./founding";
import { parseOwn } from "../ownKeys";

/** A refused or failed call. `status`: Stripe's HTTP status when it answered (404 for something that isn't there). */
export class StripeError extends Error {
  status?: number;
}

const apiBase = () => (process.env.STRIPE_API_URL?.trim() || "https://api.stripe.com").replace(/\/$/, "");
const key = () => process.env.STRIPE_SECRET_KEY?.trim() ?? "";

/** Stripe's form encoding: nested keys as a[b][c]. */
export function formBody(params: Record<string, string | number | boolean | null | undefined>): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) out.append(k, String(v));
  return out.toString();
}

/** Stripe refused a call (audit c13): plain about what happened and that no money moved, never words that read as a declined card. */
export const STRIPE_REFUSED = "Checkout didn't open. Nothing was charged. Try again in a minute.";
export const STRIPE_PORTAL_REFUSED = "Billing didn't open. Nothing was charged. Try again in a minute.";

/** How long one call may take, its answer read (Stripe answers in a second or two). STRIPE_TIMEOUT_MS: tests only. */
const timeoutMs = () => Number(process.env.STRIPE_TIMEOUT_MS) || 30_000;
/** One API call. Errors carry Stripe's message (never the key), and nothing about cards is ever sent or logged here. */
async function call(method: "GET" | "POST" | "DELETE", path: string, params: Record<string, string | number | boolean | null | undefined> = {}, idempotencyKey?: string): Promise<Record<string, unknown>> {
  if (!key()) throw new StripeError("Payments aren't set up yet.");
  const body = method === "POST" ? formBody(params) : undefined;
  const qs = method === "GET" && Object.keys(params).length ? `?${formBody(params)}` : "";
  let r: Response;
  let text: string;
  try {
    r = await fetch(`${apiBase()}/v1/${path}${qs}`, {
      method,
      headers: { Authorization: `Bearer ${key()}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotencyKey && method === "POST" ? { "Idempotency-Key": idempotencyKey } : {}) },
      body,
      signal: AbortSignal.timeout(timeoutMs()),
    });
    // An answer cut off half way is no answer: never read as an empty one ("no subscription").
    text = await r.text();
  } catch {
    throw new StripeError("Merlin couldn't reach the payment service. Try again in a moment.");
  }
  let json: unknown = {};
  try {
    json = parseOwn(text);
  } catch {
    /* not JSON: read as an empty answer */
  }
  const data = json as Record<string, unknown>;
  if (!r.ok) {
    const msg = (data.error as { message?: string } | undefined)?.message;
    console.error(`stripe ${method} ${path.split("/")[0]} failed: ${r.status}${msg ? ` ${String(msg).slice(0, 200)}` : ""}`);
    const e = new StripeError(path.startsWith("billing_portal") ? STRIPE_PORTAL_REFUSED : STRIPE_REFUSED);
    e.status = r.status;
    throw e;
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

interface Who {
  /** Our opaque reference for the member (never their id or name). */
  ref: string;
  email: string;
  customerId?: string;
}

/* founding: start. The one discount Merlin applies (lib/billing/founding.ts). Nothing else in this file sends one. */

/** The founding coupon is known to be at Stripe (this process). */
let foundingCouponReady = false;
/** Tests only: forget that the coupon was seen. */
export const resetFoundingCoupon = () => {
  foundingCouponReady = false;
};

/**
 * Make sure the founding coupon is at Stripe: GET coupons/FOUNDING_COUPON; on 404, POST it with that fixed id ($30 off,
 * repeating, 12 months, usd), under an idempotency key so two servers asking at once make one. Nobody needs the
 * Stripe dashboard. Asked once per process; a refusal is thrown (checkout then doesn't open, nothing is charged).
 */
export async function ensureFoundingCoupon(): Promise<void> {
  if (foundingCouponReady) return;
  try {
    await call("GET", `coupons/${encodeURIComponent(FOUNDING_COUPON)}`);
  } catch (e) {
    if (!(e instanceof StripeError) || e.status !== 404) throw e;
    try {
      await call(
        "POST",
        "coupons",
        { id: FOUNDING_COUPON, amount_off: FOUNDING_OFF_CENTS, currency: "usd", duration: "repeating", duration_in_months: FOUNDING_MONTHS, name: "Founding member" },
        `rn-coupon-${FOUNDING_COUPON}`,
      );
    } catch (e2) {
      // Made a moment ago by another server: it is there now.
      await call("GET", `coupons/${encodeURIComponent(FOUNDING_COUPON)}`).catch(() => {
        throw e2;
      });
    }
  }
  foundingCouponReady = true;
}

/** The founding price on a Checkout session: the coupon, and no promotion code box (Stripe refuses both together). */
const foundingDiscount = () => ({ "discounts[0][coupon]": FOUNDING_COUPON });

/* founding: end */

/**
 * Checkout for Pro, monthly or yearly. No discount is applied on its own: the session has Stripe's promotion code box
 * (allow_promotion_codes), so a code handed out is typed there. The one exception: `founding` (a founding account,
 * lib/billing/founding.ts) buying Pro monthly gets the founding coupon instead of the box. `trialEnd` (unix
 * seconds, lib/billing/rules keepTrialEnd): bought during the trial, the subscription starts trialing to
 * then, so the days left are kept and the first charge lands when the trial ends. It goes in the
 * metadata too, so the webhook reads it on every event.
 */
export async function checkoutPro(who: Who, interval: "month" | "year", base: string, trialEnd?: number | null, tier: "pro" | "close" = "pro", founding = false, /** Bought from Who's looking: back on that page, with the names showing. */ look = false): Promise<string> {
  const trial = trialEnd && Number.isFinite(trialEnd) ? Math.floor(trialEnd) : null;
  const off = foundingCheckout(founding, tier, interval);
  if (off) await ensureFoundingCoupon();
  const s = await call("POST", "checkout/sessions", {
    mode: "subscription",
    "line_items[0][price]": priceFor(tier, interval),
    "line_items[0][quantity]": 1,
    // Back on Home, where the one-time welcome is (app/post/TradingPost.tsx reads paid=1, and plan= for the thanks to name the plan bought).
    success_url: `${base}/?${look ? "p=radar&look=1&" : ""}paid=1&plan=${tier}`,
    cancel_url: `${base}/?p=${look ? "radar&look=1" : "billing"}`,
    client_reference_id: who.ref,
    "metadata[ref]": who.ref,
    "metadata[interval]": interval,
    "metadata[tier]": tier,
    "subscription_data[metadata][ref]": who.ref,
    "subscription_data[metadata][tier]": tier,
    ...(trial ? { "subscription_data[trial_end]": trial, "subscription_data[metadata][trial_end]": trial, "metadata[trial_end]": trial } : {}),
    ...(who.customerId ? { customer: who.customerId } : { customer_email: who.email }),
    // The box to type a promotion code at Stripe. Never a discount applied for them, except the founding price.
    ...(off ? foundingDiscount() : { allow_promotion_codes: true }),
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

/** What the Checkout for Visitors+ says, the price sent with it: nothing to make at Stripe first. */
export const LOOK_PLUS_ITEM = { cents: LOOK_PLUS.price * 100, name: LOOK_PLUS.name, line: `Identify up to ${LOOK_PLUS.names} companies a month in Merlin.` };

/**
 * Checkout for 500 names a month (lib/billing/lookPlus.ts): a monthly subscription of its own, for a member who has a card on
 * file. The mark (metadata kind) goes on the session and the subscription, which is how the webhook tells it from the plan. No
 * coupon and no promotion code box: the founding price is Pro's alone. `after`: the Checkout opened before this one. It makes
 * the idempotency key, so two taps, two tabs or two servers asking at once get the same Checkout, which can be paid once.
 */
export async function checkoutLookPlus(who: Who & { customerId: string }, base: string, after: string | null, billing = false): Promise<{ id: string; url: string }> {
  const s = await call(
    "POST",
    "checkout/sessions",
    {
      mode: "subscription",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": LOOK_PLUS_ITEM.cents,
      "line_items[0][price_data][recurring][interval]": "month",
      "line_items[0][price_data][product_data][name]": LOOK_PLUS_ITEM.name,
      "line_items[0][price_data][product_data][description]": LOOK_PLUS_ITEM.line,
      "line_items[0][quantity]": 1,
      success_url: `${base}/?p=radar&look=1&names=1`,
      cancel_url: `${base}/${billing ? "?p=billing" : "?p=radar&look=1"}`,
      client_reference_id: who.ref,
      "metadata[ref]": who.ref,
      "metadata[kind]": LOOK_PLUS_KIND,
      // A card, so a payment is confirmed at once and never days later.
      "payment_method_types[0]": "card",
      "subscription_data[metadata][ref]": who.ref,
      "subscription_data[metadata][kind]": LOOK_PLUS_KIND,
      customer: who.customerId,
    },
    `rn-lookplus-${createHash("sha256").update(`${who.ref}|${after ?? ""}${billing ? "|billing" : ""}`).digest("hex").slice(0, 40)}`,
  );
  if (typeof s.url !== "string" || typeof s.id !== "string") throw new StripeError("The payment page didn't open. Try again in a moment.");
  return { id: s.id, url: s.url };
}
/** A Checkout as it stands: its address while it can still be paid, else null. One Stripe doesn't know is over too. */
export async function openCheckout(id: string): Promise<string | null> {
  try {
    const s = await call("GET", `checkout/sessions/${encodeURIComponent(id)}`);
    return s.status === "open" && typeof s.url === "string" ? s.url : null;
  } catch (e) {
    if (e instanceof StripeError && e.status === 404) return null;
    throw e;
  }
}
/** Close a Checkout nobody should pay any more. */
export const expireCheckout = (id: string) => call("POST", `checkout/sessions/${encodeURIComponent(id)}/expire`);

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
  // The move went through on a call Merlin gave up waiting for: the plan is there already, so nothing is asked (or charged) again.
  if (cur === priceFor(tier, interval) && (sub.metadata as { tier?: unknown } | undefined)?.tier === tier) return;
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
 * incomplete), newest first. `lookPlus`: 500 names a month, which is not a plan. Null when Stripe can't be asked (the caller falls back to what it kept).
 */
export async function liveSubscriptions(customerId: string): Promise<{ id: string; status: string; lookPlus: boolean }[] | null> {
  try {
    const r = await call("GET", "subscriptions", { customer: customerId, status: "all", limit: 100 });
    const rows = ((r.data as { id?: unknown; status?: unknown; metadata?: { kind?: unknown } }[] | undefined) ?? []).filter((x) => typeof x.id === "string" && typeof x.status === "string");
    return rows.map((x) => ({ id: x.id as string, status: x.status as string, lookPlus: x.metadata?.kind === LOOK_PLUS_KIND })).filter((x) => ["trialing", "active", "past_due", "unpaid", "incomplete"].includes(x.status));
  } catch {
    return null;
  }
}

/** Cancel at the end of the paid period, or take that back. */
export const setCancel = (subscriptionId: string, on: boolean) => call("POST", `subscriptions/${encodeURIComponent(subscriptionId)}`, { cancel_at_period_end: on });

/** End a subscription now. Stripe stops trying a payment that failed. One that is over already is fine. */
export async function cancelNow(subscriptionId: string): Promise<void> {
  try {
    await call("DELETE", `subscriptions/${encodeURIComponent(subscriptionId)}`);
  } catch (e) {
    if (!(e instanceof StripeError) || e.status !== 404) throw e;
  }
}

/** The subscription's renewal invoices Stripe hasn't been paid for: a draft (about an hour long), or one that is being charged. */
async function unpaidRenewals(subscriptionId: string): Promise<{ id: string; status: string }[]> {
  const r = await call("GET", "invoices", { subscription: subscriptionId, limit: 100 });
  return ((r.data as { id?: unknown; status?: unknown; billing_reason?: unknown }[] | undefined) ?? []).flatMap((x) =>
    typeof x.id === "string" && (x.status === "draft" || x.status === "open") && x.billing_reason === "subscription_cycle" ? [{ id: x.id, status: x.status }] : [],
  );
}
/**
 * End a subscription whose renewal isn't paid, and never charge that renewal. In Stripe's words (the notes in its own library, 23.4.0):
 * with auto_advance false an invoice "doesn't automatically advance without an explicit action"; a cancelled subscription "won't be
 * charged again"; an invoice for a subscription can't be deleted, "it must be voided", and only a finalized one can be. So: hold the
 * drafts, end the subscription, then finalize what is still a draft (held) and void it. Each step can run twice. An invoice paid in
 * the meantime stays paid, and its own event says so.
 */
export async function endUnpaid(subscriptionId: string): Promise<void> {
  const at = (id: string) => `invoices/${encodeURIComponent(id)}`;
  // Stripe refuses (4xx) what no longer fits the invoice: finalized, paid or voided since it was listed. The list after says what is left.
  const unless = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      if (!(e instanceof StripeError) || !e.status || e.status >= 500 || e.status === 401 || e.status === 403 || e.status === 429) throw e;
    }
  };
  for (const x of await unpaidRenewals(subscriptionId)) if (x.status === "draft") await unless(call("POST", at(x.id), { auto_advance: false }));
  await cancelNow(subscriptionId);
  for (const x of await unpaidRenewals(subscriptionId)) {
    if (x.status === "draft") await unless(call("POST", `${at(x.id)}/finalize`, { auto_advance: false }));
    await unless(call("POST", `${at(x.id)}/void`));
  }
  if ((await unpaidRenewals(subscriptionId)).length) throw new StripeError("A renewal invoice is still open.");
}

/** Pause: no invoices until `untilIso`, then they resume. `null` resumes now. */
export const setPause = (subscriptionId: string, untilIso: string | null) =>
  call(
    "POST",
    `subscriptions/${encodeURIComponent(subscriptionId)}`,
    untilIso ? { "pause_collection[behavior]": "void", "pause_collection[resumes_at]": Math.floor(Date.parse(untilIso) / 1000) } : { pause_collection: "" },
  );

/**
 * Move a subscription's renewal to another day, with no charge and no credit: Stripe's `trial_end` with `proration_behavior: none`.
 * In Stripe's words (the notes in its own library, 23.4.0): "The billing_cycle_anchor will be updated to the trial_end value", at most
 * two years away, and proration_behavior decides about prorations when "starting a trial". The subscription reads "trialing" at Stripe
 * until that day, when the period's invoice is made and charged as on any renewal. "now" makes and charges it at once.
 * `unpause`: takes off a pause of the older kind, which skipped the year's invoice.
 */
export const setRenewal = (subscriptionId: string, at: string | "now", unpause = false) =>
  call("POST", `subscriptions/${encodeURIComponent(subscriptionId)}`, {
    trial_end: at === "now" ? "now" : Math.floor(Date.parse(at) / 1000),
    proration_behavior: "none",
    ...(unpause ? { pause_collection: "" } : {}),
  });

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
