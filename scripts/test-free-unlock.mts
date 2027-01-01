/**
 * Free's company unlock and rates (owner decisions, Dec 16, 2026). In process, on a made-up seed and
 * state in a temporary data dir, billing live with made-up Stripe settings; fetch is replaced, so
 * nothing leaves the machine.
 *
 *   npx tsx scripts/test-free-unlock.mts      exits 1 on any failure
 *
 * Covered:
 *  - on Free a company unlock is COMPANY_PRICE (3) credits, one ledger row, and opens every fact on it: who held
 *    each seat, the role, how it was found, the dated end, the job posting and hours, and its people's names,
 *    titles and LinkedIn; no fact is sold on its own on Free (asking spends nothing, or buys the company)
 *  - a person's email and phone are never part of the unlock: refused while the company is locked, in words
 *    ("Unlock this company first to get emails and phones."), on the server, the connector's unlock and the app's
 *    price; 3 credits each once the company is open
 *  - no rates on Free: a seat rate and a posted rate read "Rates are on Pro" (locked, nothing to buy), the
 *    benchmarks are refused with that line (view, connector, workflow step), the member's own rate still shows
 *  - Pro and the trial unchanged: everything open, rates and benchmarks shown, only email and phone 3 credits each
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-freeunlock-"));
const BASE = "https://post.example.com";
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

/* ---------- the made-up seed ---------- */
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, linkedin: `linkedin.com/company/${id.slice(2)}`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
const past = (id: string, companyId: string, operator: string) => ({
  id,
  companyId,
  verified: false,
  fields: { source: "Member success story", operator, role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2023-02", status: "Ended", end: "2023-11", rate: "$9,000 a month", sourced: "Referral" },
});
const openRole = (id: string, companyId: string) => ({
  id,
  companyId,
  verified: false,
  fields: { source: "Job board", role: "Fractional CMO", function: "Marketing", type: "Fractional", status: "Open role", start: "2026-12", posting: `https://${companyId.slice(2)}.example/careers/cmo`, rate: "$150 an hour", hours: "20" },
});
const person = (id: string, companyId: string, name: string) => ({ id, companyId, fields: { name, title: "CEO", relationship: "Decision maker", email: `${name.split(" ")[0].toLowerCase()}@${companyId.slice(2)}.example`, phone: "+1 512 555 0100", linkedin: `linkedin.com/in/${id}` } });
const seed = {
  builtAt: ago(60),
  members: [
    { id: "m_fran", name: "Fran Freeplan", email: "fran@example.com", title: "Fractional CMO", token: "tok-fran-free" },
    { id: "m_gus", name: "Gus Freeplan", email: "gus@example.com", title: "Fractional CMO", token: "tok-gus-free" },
    { id: "m_paz", name: "Paz Proplan", email: "paz@example.com", title: "Fractional CMO", token: "tok-paz-free" },
    { id: "m_tia", name: "Tia Trialplan", email: "tia@example.com", title: "Fractional CMO", token: "tok-tia-free" },
    { id: "m_hal", name: "Hal Holder", email: "hal@example.com", title: "Fractional CMO", token: "tok-hal-free" },
  ],
  companies: [co("c_alder", "Alderbrook Systems"), co("c_birch", "Birchwell Supply"), co("c_cedar", "Cedarline Foods"), co("c_dogwood", "Dogwoodia Labs")],
  engagements: [
    past("e_alder_past", "c_alder", "Quinn Past"),
    openRole("e_alder_open", "c_alder"),
    past("e_birch_past", "c_birch", "Rory Past"),
    openRole("e_birch_open", "c_birch"),
    past("e_cedar_past", "c_cedar", "Sol Past"),
    // Hal's own seat at Dogwoodia, with his own rate on it.
    past("e_dog_hal", "c_dogwood", "Hal Holder"),
  ],
  contacts: [person("p_alder_ceo", "c_alder", "Ava Alder"), person("p_birch_ceo", "c_birch", "Ben Birch"), person("p_cedar_ceo", "c_cedar", "Cy Cedar")],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// Each Free member used today's free company already (on a company gone since), so every company here is paid.
const usedFree = (memberId: string) => ({ memberId, delta: 0, reason: "unlock", ref: `c_gone_${memberId}.identity`, at: ago(0), why: "free" });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [usedFree("m_fran"), usedFree("m_gus"), usedFree("m_hal")],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
    profiles: Object.fromEntries(seed.members.map((m) => [m.id, { function: "Marketing", onboarded: true }])),
    billing: {
      members: {
        // Fran, Gus and Hal: their trials ended, never paid: Free.
        m_fran: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
        m_gus: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
        m_hal: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
        m_paz: { proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: "sub_paz" },
        m_tia: { trialStartedAt: ago(3), trialEndsAt: ago(-11) },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "free-unlock-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_freeunlock",
  STRIPE_WEBHOOK_SECRET: "whsec_test_freeunlock",
  STRIPE_PRICE_MONTH: "price_month_freeunlock",
  STRIPE_PRICE_YEAR: "price_year_freeunlock",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_ADMIN_EMAILS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};

async function main() {
  const T = await import("../lib/table");
  const F = await import("../lib/tableFields");
  const PW = await import("../lib/priceWords");
  const tools = await import("../lib/mcp/tools");
  const { forgetView } = await import("../lib/mcp/view");
  const { planPrice } = await import("../app/post/price");
  const M = await import("../app/post/model");
  const U = await import("../app/post/company/sections/Unlock");
  const pub = T.tableInternals.pubId;
  const view = (token: string) => T.buildView(token);
  const coOf = (vw: Awaited<ReturnType<typeof view>>, id: string) => vw.companies.find((c) => c.id === pub(id))!;
  const engOf = (c: ReturnType<typeof coOf>, id: string) => c.engagements.find((e) => e.id === pub(id))!;
  const pplOf = (c: ReturnType<typeof coOf>, id: string) => (c.people ?? []).find((p) => p.id === pub(id));
  const act = async (token: string, a: Parameters<typeof T.perform>[1]) => {
    try {
      return { ok: true as const, r: await T.perform(token, a, BASE) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  };
  const credits = async (token: string) => (await view(token)).me!.credits;
  const rows = async (memberId: string) => (await T.loadState()).ledger.filter((l) => l.memberId === memberId && l.reason === "unlock" && !String(l.ref).startsWith("c_gone_"));
  const ctxOf = async (token: string) => ({ member: (await T.memberForToken(token))!, origin: BASE });

  /* ---------- the prices ---------- */
  console.log("The prices");
  check("a company is 3 credits, an email or phone 3, and no fact has a price of its own", F.COMPANY_PRICE === 3 && PW.COMPANY_SAY === "3 credits" && PW.CONTACT_PRICE === 3 && !("FACT_PRICE" in PW));
  check("the words: everything but rates, emails and phones; emails and phones once the company is open", /everything on it but rates, emails and phones/.test(PW.CREDIT_RULES.freeCompany) && /once the company is open/.test(PW.CREDIT_RULES.contact) && PW.PRICE_SAY.contactFirst === "Unlock this company first to get emails and phones.");

  /* ---------- Free: before the unlock ---------- */
  console.log("\nFree, before the unlock");
  const fran = "tok-fran-free";
  const v0 = await view(fran);
  check("Fran is on Free with billing live", v0.me?.plan?.name === "free", v0.me?.plan);
  const a0 = coOf(v0, "c_alder");
  check("the company is locked, its free facts still show", a0.hidden === true && a0.cells.industry?.s === "value" && a0.cells.employees?.s === "value", a0.cells);
  const c0 = await credits(fran);
  const factFirst = await act(fran, { type: "unlock", entity: "engagement", id: pub("e_alder_past"), field: "end" });
  check("a fact at a locked company is never sold on its own: unlock the company first, nothing spent", !factFirst.ok && factFirst.error === T.COMPANY_FIRST && (await credits(fran)) === c0, factFirst);
  const emailFirst = await act(fran, { type: "unlock", entity: "contact", id: pub("p_alder_ceo"), field: "email" });
  check("an email at a locked company is refused in words, nothing spent", !emailFirst.ok && emailFirst.error === "Unlock this company first to get emails and phones." && (await credits(fran)) === c0, emailFirst);
  const phoneFirst = await act(fran, { type: "unlock", entity: "contact", id: pub("p_alder_ceo"), field: "phone" });
  check("so is a phone", !phoneFirst.ok && phoneFirst.error === T.CONTACT_COMPANY_FIRST, phoneFirst);

  /* ---------- Free: the unlock ---------- */
  console.log("\nFree, the unlock");
  const un = await act(fran, { type: "unlock", entity: "company", id: pub("c_alder"), field: "identity" });
  check("the company unlock is 3 credits and says what opened", un.ok && un.r.me?.credits === c0 - 3 && / for 3 credits\./.test(un.r.message) && un.r.message.includes(T.COMPANY_OPENS_ALL) && /Rates are on Pro\./.test(un.r.message), un.ok ? un.r.message : un);
  const r1 = await rows("m_fran");
  check("one ledger row of -3, on the company", r1.length === 1 && r1[0].delta === -3 && r1[0].ref === "c_alder.identity", r1);
  const a1 = coOf(await view(fran), "c_alder");
  const ePast = engOf(a1, "e_alder_past");
  const eOpen = engOf(a1, "e_alder_open");
  const ceo = pplOf(a1, "p_alder_ceo");
  check("it opens every fact on the company: name, website, LinkedIn", !a1.hidden && a1.name === "Alderbrook Systems" && a1.cells.website?.s === "value" && a1.cells.linkedin?.s === "value", a1.cells);
  check("who held each seat, the role, how it was found and the dated end", ["operator", "role", "sourced", "end"].every((k) => ePast.cells[k]?.s === "value"), ePast.cells);
  check("the job posting and its hours", eOpen.cells.posting?.s === "value" && eOpen.cells.hours?.s === "value", eOpen.cells);
  check("its people's names, titles and LinkedIn", !!ceo && ["name", "title", "linkedin"].every((k) => ceo.cells[k]?.s === "value"), ceo?.cells);
  check("never an email or phone", !!ceo && ceo.cells.email?.s === "locked" && ceo.cells.phone?.s === "locked", ceo?.cells);
  check("no rates on Free: the seat rate and the posted rate read 'Rates are on Pro', locked with nothing to buy", ePast.cells.rate?.s === "locked" && !!(ePast.cells.rate as { pro?: true }).pro && eOpen.cells.rate?.s === "locked" && !!(eOpen.cells.rate as { pro?: true }).pro, [ePast.cells.rate, eOpen.cells.rate]);
  const noFact = await act(fran, { type: "unlock", entity: "engagement", id: pub("e_alder_past"), field: "end" });
  check("no per-fact charge on Free: asking for a fact there spends nothing", !noFact.ok && /Nothing here is locked/.test(noFact.error) && (await credits(fran)) === c0 - 3, noFact);
  const rateAsk = await act(fran, { type: "unlock", entity: "engagement", id: pub("e_alder_past"), field: "rate" });
  check("asking for a rate on Free is refused with the line, nothing spent", !rateAsk.ok && rateAsk.error === F.RATES_PRO_SAY && (await credits(fran)) === c0 - 3, rateAsk);
  const email = await act(fran, { type: "unlock", entity: "contact", id: pub("p_alder_ceo"), field: "email" });
  const a2 = coOf(await view(fran), "c_alder");
  check("once the company is open, the email is 3 credits", email.ok && email.r.me?.credits === c0 - 6 && pplOf(a2, "p_alder_ceo")?.cells.email?.s === "value", email.ok ? email.r.message : email);
  const phone = await act(fran, { type: "unlock", entity: "contact", id: pub("p_alder_ceo"), field: "phone" });
  check("and the phone 3 credits", phone.ok && phone.r.me?.credits === c0 - 9, phone.ok ? phone.r.message : phone);
  const r2 = await rows("m_fran");
  check("the ledger: -3 on the company, -3 on the email, -3 on the phone, nothing else", r2.map((l) => `${l.ref}:${l.delta}`).sort().join() === ["c_alder.identity:-3", "p_alder_ceo.email:-3", "p_alder_ceo.phone:-3"].sort().join(), r2);

  /* ---------- Free: a posting buys the company ---------- */
  console.log("\nFree, a posting at a locked company");
  const c1 = await credits(fran);
  const post = await act(fran, { type: "unlock", entity: "engagement", id: pub("e_birch_open"), field: "posting" });
  const b1 = coOf(await view(fran), "c_birch");
  check("asking for a posting at a locked company buys the company, 3 credits, everything on it", post.ok && post.r.me?.credits === c1 - 3 && !b1.hidden && engOf(b1, "e_birch_past").cells.operator?.s === "value" && engOf(b1, "e_birch_open").cells.posting?.s === "value", post.ok ? post.r.message : post);
  check("the unlock's words leave out the posted rate on Free", post.ok && !/posted rate/.test(post.r.message), post.ok ? post.r.message : post);
  const both = await act(fran, { type: "unlockMany", items: [{ entity: "company", id: pub("c_cedar"), field: "identity" }, { entity: "contact", id: pub("p_cedar_ceo"), field: "email" }] } as never);
  check("the company and an email in one request: the company first, then the email (6 credits)", both.ok && both.r.me?.credits === c1 - 3 - 6 && pplOf(coOf(await view(fran), "c_cedar"), "p_cedar_ceo")?.cells.email?.s === "value", both.ok ? both.r.message : both);

  /* ---------- Free: rates ---------- */
  console.log("\nFree, rates");
  const vb = await view(fran);
  check("the rate benchmarks are refused on Free: no rows, not even medians", !!vb.benchmarks?.proOnly && vb.benchmarks.rows.length === 0, vb.benchmarks && { proOnly: vb.benchmarks.proOnly, rows: vb.benchmarks.rows.length });
  const hal = await view("tok-hal-free");
  const own = engOf(coOf(hal, "c_dogwood"), "e_dog_hal");
  check("a member's own rate still shows to them on Free", own.cells.rate?.s === "value" && /9,000/.test(String((own.cells.rate as { v?: string }).v)), own.cells.rate);
  const fctx = await ctxOf(fran);
  forgetView(fctx.member.id);
  const mb = await tools.rateBenchmarks(fctx, {});
  check("the connector's rate_benchmarks answers 'Rates are on Pro' with no rows", typeof mb.note === "string" && mb.note.startsWith(F.RATES_PRO_SAY) && Array.isArray(mb.rows) && (mb.rows as unknown[]).length === 0, mb);
  const gc = await tools.getCompany(fctx, { company: pub("c_alder") });
  const gcs = JSON.stringify(gc);
  check("get_company on Free: the seat rate and posted rate read 'Rates are on Pro', no amount", gcs.includes(F.RATES_PRO) && !/9,000|\$150/.test(gcs), gc);
  check("get_company on Free: who held the seat and the posting show", gcs.includes("Quinn Past") && gcs.includes("alder.example/careers/cmo"), gc);

  /* ---------- the connector: email first ---------- */
  console.log("\nThe connector");
  const gctx = await ctxOf("tok-gus-free");
  forgetView(gctx.member.id);
  const ask = await tools.unlock(gctx, { entity: "person", id: pub("p_alder_ceo"), field: "email" }).catch((e: Error) => ({ error: e.message }));
  check("unlock on an email at a locked company says to unlock the company first", /Unlock this company first to get emails and phones\./.test(JSON.stringify(ask)), ask);
  const quote = await tools.unlock(gctx, { entity: "company", id: pub("c_alder"), field: "identity" });
  check("unlock quotes the company at 3 credits", quote.would_spend === 3 && quote.confirmed === false, quote);
  const gGet = JSON.stringify(await tools.getCompany(gctx, { company: pub("c_alder") }));
  check("get_company on a locked company: the people's email reads that it opens after the company", /Unlock this company first to get emails and phones|after the company/.test(gGet) && !gGet.includes("ava@alder.example"), gGet.slice(0, 400));

  /* ---------- Pro and the trial ---------- */
  console.log("\nPro and the trial unchanged");
  for (const [who, token] of [["Pro", "tok-paz-free"], ["the trial", "tok-tia-free"]] as const) {
    const vp = await view(token);
    const ap = coOf(vp, "c_alder");
    const k0 = vp.me!.credits;
    const opened = who === "Pro" ? ap : (await act(token, { type: "unlock", entity: "company", id: pub("c_alder"), field: "identity" }), coOf(await view(token), "c_alder"));
    check(`${who}: the company open, its seat rate and posted rate shown`, !opened.hidden && engOf(opened, "e_alder_past").cells.rate?.s === "value" && engOf(opened, "e_alder_open").cells.rate?.s === "value", [opened.hidden, engOf(opened, "e_alder_past").cells.rate]);
    check(`${who}: rate benchmarks shown, never 'Rates are on Pro'`, !(await view(token)).benchmarks?.proOnly);
    check(`${who}: no credit spent to open it`, (await view(token)).me!.credits === k0);
    const em = await act(token, { type: "unlock", entity: "contact", id: pub("p_alder_ceo"), field: "email" });
    check(`${who}: an email is 3 credits`, em.ok && em.r.me?.credits === k0 - 3, em.ok ? em.r.message : em);
  }

  /* ---------- the app's words and prices ---------- */
  console.log("\nThe app");
  const free = { plan: { name: "free" } } as never;
  check("price: a company 3 credits, a fact opens with it, a rate on Pro", planPrice(free, "company").credits === 3 && planPrice(free, "fact").credits === 0 && planPrice(free, "rate").tag === F.RATES_PRO);
  check("price: an email at a locked company says unlock the company first", planPrice(free, "contact", { companyOpen: false }).tag === "Unlock the company first" && planPrice(free, "contact").credits === 3);
  const hiddenCo = { c: { id: "c1", hidden: true }, engs: [], people: [], locked: [{ entity: "company", id: "c1", field: "identity" }, { entity: "contact", id: "p1", field: "email" }, { entity: "contact", id: "p1", field: "phone" }, { entity: "contact", id: "p1", field: "name" }] } as never;
  const plan = U.planOf(hiddenCo, true);
  check("Unlock all at a locked company is the company alone, 3 credits, never its emails or phones", plan.cost === 3 && !plan.items.some((t: { field: string }) => t.field === "email" || t.field === "phone"), plan);
  const p1 = { id: "p1", cells: { email: { s: "locked" }, phone: { s: "locked" }, name: { s: "locked" } } } as never;
  check("a locked email at a locked company says it opens after the company", M.personCoverOf(hiddenCo, null, p1, "email") === M.CONTACT_AFTER_COMPANY && /Unlock this company first to get emails and phones\./.test(M.CONTACT_AFTER_COMPANY));
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
