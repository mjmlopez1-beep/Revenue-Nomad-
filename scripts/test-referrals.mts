/**
 * The invite and referral contract, end to end through the join route and the table, with a fake
 * mailer (a local HTTP server standing in for Resend, RN_EMAIL_API_URL) and a fake Stripe (nothing
 * is bought here, so any call to it is a failure).
 *
 *   npx tsx scripts/test-referrals.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end.
 * Every person and company is made up. Any request to a host other than the fakes is refused and fails.
 * The clock moves forward past the short wait after a friend's first visit (JOIN_SETTLE_MS).
 *
 *  1. The invitee joins through the inviter's link (POST /api/table { join: { ref } }): the email
 *     with their one-time link goes out through the mailer, to them only; the link signs them in.
 *  2. The joiner is linked to the inviter (referredBy, inviteJoins, Me.invitedBy).
 *  3. The inviter's "joined from your invite" email goes out through the mailer, once.
 *  4. The bonus: REFERRAL_BONUS to each, once per pair, when the invitee finishes set-up (Looks right; owner 2026-12-21),
 *     never on a first fact, never on Not now, on Free and the trial alike.
 *     A second fact, a replayed notice, a double sign-up (same address, any case), and a self-invite
 *     (the inviter's own network, or the inviter's own address) pay nothing extra.
 *  5. REFERRAL_LIMIT: past it, the invitee is still paid and the inviter is not.
 *  6. Contributors never earn Pro from this: credits only, the plan and billing record untouched,
 *     no "plan" ledger line, no Stripe call. Inviting a fractional who isn't on Merlin sends nothing
 *     from Merlin (the member sends the note themselves).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-referrals-"));

/* ---------- the made-up seed: Ivy invites, Cole is a Free contributor who invites too ---------- */
const seed = {
  builtAt: iso(NOW - 60 * DAY),
  members: [
    { id: "mem_ivy", name: "Ivy Inviter", email: "ivy.inviter@example.com", title: "Fractional VP Sales", token: "tok-ref-ivy-0001" },
    { id: "mem_cole", name: "Cole Contributor", email: "cole.contrib@example.com", title: "Fractional CFO", token: "tok-ref-cole-0001" },
  ],
  companies: [
    { id: "c_ref", fields: { name: "Referwell Labs", website: "referwell.example", industry: "SaaS", employees: "51–200" } },
    { id: "c_two", fields: { name: "Tidewater Tools", website: "tidewater.example", industry: "SaaS", employees: "11–50" } },
    // One company each for the joiners past REFERRAL_LIMIT, so each adds a fact nobody added yet.
    ...["Alder", "Birch", "Cedar", "Dogwood", "Elm", "Fir", "Gum"].map((w, i) => ({ id: `c_l${i}`, fields: { name: `${w} Analytics Co`, website: `${w.toLowerCase()}-analytics.example`, industry: "SaaS", employees: "11–50" } })),
  ],
  engagements: [
    // A fractional not on Merlin yet, who held a seat at Referwell Labs: someone Ivy can invite.
    { id: "e_nora", companyId: "c_ref", fields: { source: "Published engagement", function: "Marketing", role: "Fractional CMO", start: "2024-01", status: "Ended", end: "2025-02", type: "Fractional", operator: "Nora Notmember" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
/** A network's hash as it was before Dec 28, 2026: one machine's, shared by people who have nothing to do with each other. */
const OLD_HASH = "0123456789abcdef";
const early = (id: string, name: string) => ({ id, name, email: `${id}@example.com`, title: "", token: `tok-ref-${id}-0001`, at: iso(NOW - 3 * DAY), proven: true, asks: true, referredBy: "mem_ivy", ipHash: OLD_HASH });
const lapsed = { trialStartedAt: iso(NOW - 40 * DAY), trialEndsAt: iso(NOW - 19 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    // Both opened the companies before, so a fact on them is a fact anyone can add.
    unlocks: { "c_ref.identity": ["mem_ivy", "mem_cole"], "c_two.identity": ["mem_ivy", "mem_cole"] },
    seen: { mem_ivy: iso(NOW - DAY), mem_cole: iso(NOW - DAY) },
    // Joined from Ivy's code while every hash was one machine's: Rae finished set-up then and got no credits, Lou has yet to finish.
    members: [early("j_rae", "Rae Refused"), early("j_lou", "Lou Later")],
    ips: { mem_ivy: [OLD_HASH], j_rae: [OLD_HASH], j_lou: [OLD_HASH] },
    profiles: { j_rae: { function: "Sales", onboarded: true }, mem_ivy: { function: "Sales", onboarded: true }, mem_cole: { function: "Finance", onboarded: true } },
    // Both are contributors on Free: their trials ended long ago, nothing was ever bought.
    billing: { members: { mem_ivy: lapsed, mem_cole: lapsed }, events: [], payments: [], ended: [] },
  }),
);

/* ---------- the fakes: the mailer (Resend's POST /emails) and Stripe ---------- */
type Mail = { to: string[]; subject: string; text: string; html: string; from: string; auth: string };
const mails: Mail[] = [];
const stripeCalls: string[] = [];
const reply = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const fakes = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  let raw = "";
  for await (const ch of req) raw += ch;
  const u = new URL(req.url ?? "/", "http://x");
  if (u.pathname === "/emails" && req.method === "POST") {
    const b = JSON.parse(raw) as Omit<Mail, "auth">;
    mails.push({ ...b, auth: String(req.headers.authorization ?? "") });
    return reply(res, 200, { id: `mail_${mails.length}` });
  }
  if (u.pathname.startsWith("/stripe/")) {
    stripeCalls.push(`${req.method} ${u.pathname}`);
    return reply(res, 404, { error: { message: "nothing is bought in this suite" } });
  }
  reply(res, 404, { error: "not a fake" });
});
await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", () => r()));
const FAKES = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 5).toString("base64"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_ID_SECRET: "referrals-id-secret-made-up",
  RESEND_API_KEY: "re_test_referrals_made_up",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: `${FAKES}/emails`,
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_referrals_made_up",
  STRIPE_WEBHOOK_SECRET: "whsec_referrals_made_up",
  STRIPE_API_URL: `${FAKES}/stripe`,
  STRIPE_PRICE_MONTH: "price_ref_month",
  STRIPE_PRICE_YEAR: "price_ref_year",
});
for (const k of ["RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_EMAIL_REPLY_TO", "RN_GOOGLE", "RN_SEND"]) delete process.env[k];

/* Nothing leaves the machine: only the fakes answer. */
const realFetch = globalThis.fetch;
const strays: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(FAKES)) return realFetch(input, init);
  strays.push(url.split("?")[0]);
  return new Response("refused by the referrals suite", { status: 599 });
}) as typeof fetch;

const realNow = Date.now.bind(Date);
let skew = 0;
Date.now = () => realNow() + skew;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const t = await import("../lib/table.ts");
  const n = await import("../lib/notify/index.ts");
  const { REFERRAL_BONUS, REFERRAL_LIMIT } = await import("../lib/tableFields.ts");
  const { NextRequest } = await import("next/server");
  const TR = await import("../app/api/table/route.ts");
  const ORIGIN = "https://post.example.com";
  const IVY = "tok-ref-ivy-0001";
  const COLE = "tok-ref-cole-0001";

  const route = async (body: unknown, o: { ip: string; cookie?: string }) => {
    const req = new NextRequest(`${ORIGIN}/api/table`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": o.ip, ...(o.cookie ? { cookie: o.cookie } : {}) },
      body: JSON.stringify(body),
    });
    const res = await (TR.POST as (r: unknown, c: unknown) => Promise<Response>)(req, undefined);
    const cookies = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]);
    return { status: res.status, j: (await res.json().catch(() => ({}))) as Record<string, unknown>, cookies };
  };
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await wait(20);
      await n.settled();
    }
  };
  const state = () => t.loadState();
  const linkIn = (m: Mail | undefined) => /https:\/\/post\.example\.com\/\?k=([A-Za-z0-9_-]+)/.exec(m?.text ?? "")?.[1] ?? "";
  const mailsTo = (to: string) => mails.filter((m) => m.to.includes(to));
  /** Referral credits a member has, paid now or held under the daily cap. */
  const referralCredits = async (id: string) => {
    const s = await state();
    return s.ledger.filter((l) => l.memberId === id && l.reason === "referral").reduce((a, l) => a + l.delta, 0) + s.held.filter((h) => h.memberId === id && h.reason === "referral").reduce((a, h) => a + h.delta, 0);
  };
  const billingOf = async (id: string) => JSON.stringify((await state()).billing?.members?.[id] ?? null);
  const ivyCode = t.inviteCode("mem_ivy");
  // What the server says as it starts.
  const said: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void (said.push(a.join(" ")), log(...a));
  await t.loadState();
  console.log = log;
  const ivyBilling0 = await billingOf("mem_ivy");
  const coleBilling0 = await billingOf("mem_cole");

  /* ---------- 1. the invitee joins through Ivy's link ---------- */
  console.log("\n1. The invitee joins through the link, and the email goes out");
  await t.touch(IVY, "10.70.0.1"); // Ivy's own network
  const m0 = mails.length;
  const join = await route({ join: { name: "Sam Seller", email: "sam.seller@example.com", ref: ivyCode } }, { ip: "10.70.1.1" });
  const samMail = mails.slice(m0);
  check("the join answers sent, and no session yet (the email proves the address)", join.status === 200 && join.j.sent === true && !join.cookies.some((c) => c.startsWith("rn_table=")), join);
  check("one email went out through the mailer, to the joiner only, from Merlin's sender, with the key", samMail.length === 1 && samMail[0].to.length === 1 && samMail[0].to[0] === "sam.seller@example.com" && samMail[0].from === "Merlin <post@example.com>" && samMail[0].auth === "Bearer re_test_referrals_made_up", samMail.map((m) => [m.to, m.subject]));
  check("it carries a one-time link and a 6-digit code", !!linkIn(samMail[0]) && /\b\d{6}\b/.test(samMail[0]?.text ?? ""), samMail[0]?.text?.slice(0, 300));
  check("it never names the inviter's email", !(samMail[0]?.text + samMail[0]?.html).includes("ivy.inviter@example.com"));
  const signIn = await route({ signIn: `${ORIGIN}/?k=${linkIn(samMail[0])}` }, { ip: "10.70.1.1" });
  const samCookie = signIn.cookies.find((c) => c.startsWith("rn_table="));
  check("the link signs the joiner in", signIn.status === 200 && !!samCookie, signIn);
  const SAM = samCookie?.slice("rn_table=".length) ?? "";
  check("the link works once", (await route({ signIn: `${ORIGIN}/?k=${linkIn(samMail[0])}` }, { ip: "10.70.1.1" })).status === 401);

  /* ---------- 2. linked to the inviter ---------- */
  console.log("\n2. The joiner is linked to the inviter");
  let s = await state();
  const sam = s.members.find((m) => m.email === "sam.seller@example.com");
  check("referredBy is the inviter", sam?.referredBy === "mem_ivy", sam);
  check("one invite join is kept for the inviter", (s.inviteJoins ?? []).filter((j) => j.invitee === sam?.id && j.by === "mem_ivy").length === 1);
  const samView = await t.buildView(SAM);
  check("the joiner's view says who invited them, first name only, both earn", samView.me?.invitedBy?.first === "Ivy" && samView.me.invitedBy.both === true && samView.me.invitePending === true, samView.me?.invitedBy);
  check("no credits change on joining alone", (await referralCredits("mem_ivy")) === 0 && (await referralCredits(sam!.id)) === 0);

  /* ---------- 3. the inviter is told, once, by email ---------- */
  console.log("\n3. The inviter's email");
  skew += t.JOIN_SETTLE_MS + 1000;
  skew += 16 * 60 * 1000; // a new batch window
  const before3 = mailsTo("ivy.inviter@example.com").length;
  const news = await t.announceJoin(sam!.id);
  await settle();
  const toIvy = mailsTo("ivy.inviter@example.com").slice(before3);
  check("the notice: Sam, and both earn", news?.inviterId === "mem_ivy" && news.first === "Sam" && news.both === true, news);
  check("one email to the inviter through the mailer: Sam joined Merlin from your invite", toIvy.length === 1 && toIvy[0].subject === "Sam joined Merlin from your invite", toIvy.map((m) => m.subject));
  check("it promises the bonus when Sam finishes set-up, never at once", (toIvy[0]?.text ?? "").includes(`You both get ${REFERRAL_BONUS} credits when Sam finishes set-up.`), toIvy[0]?.text);
  check("never the invitee's email or last name", !toIvy.some((m) => /sam\.seller|Seller/.test(m.text + m.html)));
  skew += 16 * 60 * 1000;
  check("a replayed notice tells nobody again", (await t.announceJoin(sam!.id)) === null);
  await settle();
  check("and no second email", mailsTo("ivy.inviter@example.com").length - before3 === 1);

  /* ---------- 4. the bonus, exactly once ---------- */
  console.log("\n4. The bonus, once");
  const fact1 = await t.perform(SAM, { type: "add", company: "Referwell Labs", companyFields: { hq: "Denver, CO" } }, ORIGIN);
  check("a first fact pays no invite bonus any more (set-up does)", !/invite bonus/.test(fact1.message) && (await referralCredits(sam!.id)) === 0 && (await referralCredits("mem_ivy")) === 0, fact1.message);
  const later = await t.perform(SAM, { type: "profile", function: "Sales", setupLater: true }, ORIGIN);
  check("Not now pays nothing", (await referralCredits(sam!.id)) === 0 && (await referralCredits("mem_ivy")) === 0 && !/credits/.test(later.message), later.message);
  const done1 = await t.perform(SAM, { type: "profile", function: "Sales", setupLater: false }, ORIGIN);
  check("Looks right (finishing set-up) pays the invite bonus and says so", done1.message === `You got ${REFERRAL_BONUS} credits for finishing set-up, and so did Ivy.`, done1.message);
  check(`the invitee gets ${REFERRAL_BONUS}, the inviter gets ${REFERRAL_BONUS}`, (await referralCredits(sam!.id)) === REFERRAL_BONUS && (await referralCredits("mem_ivy")) === REFERRAL_BONUS, { sam: await referralCredits(sam!.id), ivy: await referralCredits("mem_ivy") });
  s = await state();
  check("the invitee is marked paid", s.referralPaid.includes(sam!.id) && s.referralPaid.filter((x) => x === sam!.id).length === 1);
  const samPlan0 = (await t.buildView(SAM)).me?.plan;
  check("Free and trial alike: the inviter is on Free and the invitee on the trial (or Free), and both were paid", (await t.buildView(IVY)).me?.plan?.tier === "free" && !!samPlan0 && samPlan0.tier !== "pro", samPlan0);
  const done2 = await t.perform(SAM, { type: "profile", function: "Sales", setupLater: false }, ORIGIN);
  check("replay: Looks right again pays nothing more", done2.message === "Saved." && (await referralCredits(sam!.id)) === REFERRAL_BONUS && (await referralCredits("mem_ivy")) === REFERRAL_BONUS, done2.message);
  const fact2 = await t.perform(SAM, { type: "add", company: "Tidewater Tools", companyFields: { hq: "Portland, OR" } }, ORIGIN);
  check("replay: a second fact pays no more invite bonus", !/invite bonus/.test(fact2.message) && (await referralCredits(sam!.id)) === REFERRAL_BONUS && (await referralCredits("mem_ivy")) === REFERRAL_BONUS, fact2.message);
  s = await state();
  check("one ledger row per pair: Sam's from Ivy and Ivy's for Sam", s.ledger.filter((l) => l.reason === "referral" && l.memberId === sam!.id && l.ref === "mem_ivy.referral").length === 1 && s.ledger.filter((l) => l.reason === "referral" && l.memberId === "mem_ivy" && l.ref === `${sam!.id}.referral`).length === 1);
  skew += 16 * 60 * 1000;
  await t.announceJoin(sam!.id);
  await settle();
  check("replay: announcing again pays nothing", (await referralCredits("mem_ivy")) === REFERRAL_BONUS);
  check("the invitee's mention is gone once paid", !(await t.buildView(SAM)).me?.invitedBy);

  console.log("\nDouble sign-up");
  const m4 = mails.length;
  const again = await route({ join: { name: "Sam Seller", email: "Sam.Seller@Example.com", ref: ivyCode } }, { ip: "10.70.1.9" });
  const againMail = mails.slice(m4);
  check("the same address again (any case): the same answer, a Welcome back sign-in email, no new account", again.status === 200 && again.j.sent === true && (await state()).members.filter((m) => m.email === "sam.seller@example.com").length === 1 && againMail.length === 1 && againMail[0].to[0] === "sam.seller@example.com", { again, subjects: againMail.map((m) => m.subject) });
  s = await state();
  check("no second invite join and no extra credits", (s.inviteJoins ?? []).filter((j) => j.invitee === sam!.id).length === 1 && (await referralCredits(sam!.id)) === REFERRAL_BONUS && (await referralCredits("mem_ivy")) === REFERRAL_BONUS);

  console.log("\nSelf-invite");
  const selfJoin = await route({ join: { name: "Ivy Twotimes", email: "ivy.second@example.com", ref: ivyCode } }, { ip: "10.70.0.1" });
  s = await state();
  const twin = s.members.find((m) => m.email === "ivy.second@example.com");
  check("a join from the inviter's own network is no invite: not linked", selfJoin.status === 200 && !!twin && !twin.referredBy && !(s.inviteJoins ?? []).some((j) => j.invitee === twin.id), twin);
  const twinMail = mailsTo("ivy.second@example.com").at(-1);
  const twinIn = await route({ signIn: `${ORIGIN}/?k=${linkIn(twinMail)}` }, { ip: "10.70.0.1" });
  const TWIN = twinIn.cookies.find((c) => c.startsWith("rn_table="))?.slice("rn_table=".length) ?? "";
  await t.perform(TWIN, { type: "add", company: "Referwell Labs", companyFields: { employees: "51–200" } }, ORIGIN).catch(() => null);
  await t.perform(TWIN, { type: "profile", function: "Sales", setupLater: false }, ORIGIN).catch(() => null);
  check("its fact and its finished set-up pay nobody an invite bonus", (await referralCredits(twin!.id)) === 0 && (await referralCredits("mem_ivy")) === REFERRAL_BONUS);
  const own = await route({ join: { name: "Ivy Inviter", email: "IVY.INVITER@example.com", ref: ivyCode } }, { ip: "10.70.9.9" });
  check("the inviter's own address with their own code: a sign-in email, nothing new", own.status === 200 && (await state()).members.every((m) => m.email !== "ivy.inviter@example.com") && (await referralCredits("mem_ivy")) === REFERRAL_BONUS, own.j);

  /* ---------- 5. REFERRAL_LIMIT ---------- */
  console.log("\n5. REFERRAL_LIMIT");
  const coleCode = t.inviteCode("mem_cole");
  await t.touch(COLE, "10.71.0.1");
  const joiners: string[] = [];
  for (let i = 0; i <= REFERRAL_LIMIT; i++) {
    const mi = mails.length;
    const name = `Pat Joiner${String.fromCharCode(65 + i)}`;
    const email = `pat.joiner${i}@example.com`;
    await route({ join: { name, email, ref: coleCode } }, { ip: `10.72.${i}.1` });
    const tok = (await route({ signIn: `${ORIGIN}/?k=${linkIn(mails.slice(mi).find((m) => m.to[0] === email))}` }, { ip: `10.72.${i}.1` })).cookies.find((c) => c.startsWith("rn_table="))?.slice("rn_table=".length) ?? "";
    joiners.push(tok);
    // A new day for each, so the daily cap never hides a payment.
    skew += DAY + 60_000;
    const f = await t.perform(tok, { type: "profile", function: "Marketing", setupLater: false }, ORIGIN);
    if (!/credits for finishing set-up/.test(f.message)) console.log(`  (joiner ${i}: ${f.message})`);
  }
  s = await state();
  const coleRows = s.ledger.filter((l) => l.memberId === "mem_cole" && l.reason === "referral").length + s.held.filter((h) => h.memberId === "mem_cole" && h.reason === "referral").length;
  check(`the inviter is paid for ${REFERRAL_LIMIT} invitees, not ${REFERRAL_LIMIT + 1}`, (await referralCredits("mem_cole")) === REFERRAL_LIMIT * REFERRAL_BONUS && coleRows >= REFERRAL_LIMIT, { credits: await referralCredits("mem_cole"), rows: coleRows });
  const lastJoiner = s.members.find((m) => m.email === `pat.joiner${REFERRAL_LIMIT}@example.com`)!;
  check("the invitee past the limit is still paid their own bonus", (await referralCredits(lastJoiner.id)) === REFERRAL_BONUS);

  /* ---------- 6. contributors never earn Pro ---------- */
  console.log("\n6. Credits only, never Pro");
  const ivyMe = (await t.buildView(IVY)).me!;
  const coleMe = (await t.buildView(COLE)).me!;
  check("the inviters are still on Free, with no paid Pro date", ivyMe.plan?.name === "free" && ivyMe.plan.tier === "free" && !ivyMe.plan.proUntil && coleMe.plan?.name === "free" && coleMe.plan.tier === "free" && !coleMe.plan.proUntil, { ivy: ivyMe.plan?.name, cole: coleMe.plan?.name });
  check("their billing records are exactly as before", (await billingOf("mem_ivy")) === ivyBilling0 && (await billingOf("mem_cole")) === coleBilling0);
  s = await state();
  check("no plan grant in the ledger for anyone in this suite", !s.ledger.some((l) => l.reason === "plan"));
  check("Free access stays Free: nothing opens without a credit", t.tableInternals.accessFor(s, "mem_ivy", Date.now()) !== "open" && t.tableInternals.accessFor(s, "mem_cole", Date.now()) !== "open");
  const samPlan = (await t.buildView(SAM)).me!.plan;
  check("the invitee has no paid Pro either (a trial at most, never a paid plan)", !samPlan?.proUntil && !samPlan?.subscribed, samPlan);
  check("Stripe was never called", stripeCalls.length === 0, stripeCalls);

  console.log("\nThe invite itself goes from the member's own mail");
  // Merlin never emails an invite on a member's behalf: the sheet copies it, shares it, or opens the member's own mail app.
  const sheet = readFileSync(path.join(import.meta.dirname, "..", "app/post/Invite.tsx"), "utf8");
  check("the invite sheet's Email it opens the member's own mail app (mailto:), and calls no Merlin route", /window\.location\.href = emailTo\s*\?\s*`mailto:/.test(sheet) && !/fetch\(/.test(sheet));
  // Tester report 2026-12-12: a button says what it does. With no address on file it drafts an email, and Credits' invite card opens a real one.
  check("with no address the sheet's button reads Draft an email, never Email it", /email: emailTo \? "Email it" : "Draft an email"/.test(sheet));
  const creditsSrc = readFileSync(path.join(import.meta.dirname, "..", "app/post/Credits.tsx"), "utf8");
  check("Credits' invite card drafts a real email with the link (mailto:), and its copy button says Copy invite link", /href=\{inviteMailto\(inviteMessage\(/.test(creditsSrc) && /Draft an email/.test(creditsSrc) && /Copy invite link/.test(creditsSrc));
  const EB = await import("../app/post/earnBack.ts");
  const mail = EB.inviteMailto(EB.inviteMessage("Marketing", "https://merlin.example/?ref=abc123"));
  check("the drafted email has the subject and the referral link in its body", mail.startsWith("mailto:?subject=Join%20me%20on%20Merlin&body=") && decodeURIComponent(mail.split("body=")[1]).endsWith("https://merlin.example/?ref=abc123"));
  const peersSrc = readFileSync(path.join(import.meta.dirname, "..", "lib/peers.ts"), "utf8");
  const inviteCase = peersSrc.slice(peersSrc.indexOf('case "peer.invite":'), peersSrc.indexOf('case "peer.inviteSeen":'));
  check("inviting a fractional not on Merlin keeps the invite and sends nothing (no mail in peer.invite)", inviteCase.length > 100 && !/mail/.test(inviteCase.replace(/\/\/.*$/gm, "")));

  /* ---------- 7. networks: hashes of the old form say nothing ---------- */
  console.log("\n7. Hashes from before Dec 28, 2026");
  const I = t.tableInternals;
  const unpaidLine = said.filter((l) => l.startsWith("Invites: "));
  check("the start says once how many finished set-up with no invite credits, and that nobody was paid", unpaidLine.length === 1 && unpaidLine[0] === "Invites: 1 finished set-up with no invite credits, 1 of them refused by a network hash of the old form. Nobody was paid.", unpaidLine);
  check("counts only: no name, no id, no hash, no address", !/Rae|Ivy|j_|mem_|@|0123456789/.test(unpaidLine.join()), unpaidLine);
  check("and it is true: Rae was not paid, and is not marked paid", (await referralCredits("j_rae")) === 0 && !(await state()).referralPaid.includes("j_rae"));
  const ivy7 = await referralCredits("mem_ivy");
  const rae = await t.perform("tok-ref-j_rae-0001", { type: "profile", function: "Marketing", setupLater: false }, ORIGIN);
  check("Rae's next save pays nobody: that waits for the owner", rae.message === "Saved." && (await referralCredits("j_rae")) === 0 && (await referralCredits("mem_ivy")) === ivy7, rae.message);
  skew += DAY + 60_000;
  const lou = await t.perform("tok-ref-j_lou-0001", { type: "profile", function: "Finance", setupLater: false }, ORIGIN);
  check("two people with the same old hash get their invite credits", lou.message === `You got ${REFERRAL_BONUS} credits for finishing set-up, and so did Ivy.` && (await referralCredits("j_lou")) === REFERRAL_BONUS && (await referralCredits("mem_ivy")) === ivy7 + REFERRAL_BONUS, lou.message);
  s = await state();
  check("the count follows: Rae alone", JSON.stringify(I.invitesUnpaid(s)) === JSON.stringify({ all: 1, old: 1 }), I.invitesUnpaid(s));
  for (let i = 1; i <= 7; i++) await t.touch(IVY, `10.73.0.${i}`);
  s = await state();
  const ivyNets = s.ips?.mem_ivy ?? [];
  check("the old hash stays stored, beside the five newest networks", ivyNets[0] === OLD_HASH && ivyNets.length === 6 && ivyNets.slice(1).every((h) => /^2:[0-9a-f]{16}$/.test(h)), ivyNets.length);
  // Dee joined through Ivy's code from elsewhere; Ivy has been on Dee's network since. Same hash, today's form.
  const m7 = mails.length;
  await route({ join: { name: "Dee Doorway", email: "dee.doorway@example.com", ref: ivyCode } }, { ip: "10.74.0.1" });
  const DEE = (await route({ signIn: `${ORIGIN}/?k=${linkIn(mails.slice(m7).find((m) => m.to[0] === "dee.doorway@example.com"))}` }, { ip: "10.74.0.1" })).cookies.find((c) => c.startsWith("rn_table="))?.slice("rn_table=".length) ?? "";
  const dee = (await state()).members.find((m) => m.email === "dee.doorway@example.com")!;
  check("the join and a visit store the same hash for one network", /^2:/.test(dee.ipHash ?? "") && dee.referredBy === "mem_ivy");
  await t.touch(IVY, "10.74.0.1");
  s = await state();
  check("(Ivy's visit there has Dee's hash)", !!s.ips?.mem_ivy?.includes(dee.ipHash!));
  const deeDone = await t.perform(DEE, { type: "profile", function: "Sales", setupLater: false }, ORIGIN);
  check("two people with the same new hash get none", deeDone.message === "Saved." && (await referralCredits(dee.id)) === 0 && (await referralCredits("mem_ivy")) === ivy7 + REFERRAL_BONUS, deeDone.message);
  s = await state();
  check("the count tells the two apart: two without credits, one by an old hash", JSON.stringify(I.invitesUnpaid(s)) === JSON.stringify({ all: 2, old: 1 }), I.invitesUnpaid(s));
  check("a hash keeps the shape an older version reads: text, in the same places", s.members.every((m) => m.ipHash === undefined || typeof m.ipHash === "string") && Object.values(s.ips ?? {}).every((l) => Array.isArray(l) && l.every((h) => typeof h === "string")));

  /* ---------- 8. seats that show a name: counted, nothing changed ---------- */
  console.log("\n8. Seats with a name shown");
  const mem = (id: string, at: string, x: object = {}) => ({ id, name: id, at, ...x });
  const made = {
    members: [mem("a", "2026-12-01"), mem("b", "2026-12-01"), mem("c", "2026-12-01"), mem("d", "2026-11-01"), mem("e", "2026-12-01"), mem("f", "2026-12-01"), mem("g", "2026-12-01", { test: {} })],
    profiles: { a: { onboarded: true }, b: { onboarded: true, stripsOff: ["whatsnew"] }, c: { onboarded: true, nameHidden: true }, d: { onboarded: true }, e: { onboarded: true }, f: { onboarded: true, setupLater: "x" }, g: { onboarded: true } },
    values: Object.fromEntries(["a", "b", "c", "d", "f", "g"].map((id) => [`eng_${id}.operator`, { value: id, memberId: id, status: "live" }])),
  };
  const was = JSON.stringify(made);
  check("one likely, two at most: not who hides it, joined before the box, holds no seat, has not finished, or is a test", JSON.stringify(I.namesShown(made as never)) === JSON.stringify({ likely: 1, most: 2 }), I.namesShown(made as never));
  check("and nothing is changed by counting", JSON.stringify(made) === was);

  check("no request left the machine", strays.length === 0, strays);
}

try {
  await main();
} catch (e) {
  failed++;
  console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
} finally {
  fakes.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
