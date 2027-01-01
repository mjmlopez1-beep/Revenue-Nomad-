/**
 * An email or a phone number costs CONTACT_PRICE and a missing one added earns CONTACT_EARN (owner decision, Dec 23, 2026).
 * In process, on a made-up seed in a temporary data dir; fetch is replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-contact-price.mts      exits 1 on any failure
 *
 * Covered:
 *  - no file types a contact's price or what one earns: the number comes from lib/priceWords.ts
 *  - the charge, "not enough" at 1 and 2 credits, already open stays open, bulk, undo
 *  - a page that showed the old price is refused with the new one, charged nothing, and its next tap opens it
 *  - adding one earns 3, what is left under the day's cap, and nothing for one Merlin already holds; taking it back, or an
 *    admin removing it, takes back what it really earned (1 before the change)
 *  - when another member confirms the same one blind, its adder earns 1 more, once: under the day's cap (else held and paid
 *    later), never by their own proof or a second account on their network, one row in a race, taken back with the 3, held
 *    with the 3 while their own seat there waits, and every balance is what its credit lines add up to
 *  - the connector asks with the price before it spends, and today's unlock limit counts a contact as one
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);


const dir = mkdtempSync(path.join(tmpdir(), "rn-contactprice-"));
const BASE = "https://post.example.com";
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const WHO = ["ana", "bo", "cy", "ed", "flo", "gil", "hana", "ivo", "jo", "kim", "lee", "max", "nat", "own", "pia", "adm"] as const;
type Who = (typeof WHO)[number];
const id = (k: Who) => `m_${k}`;
const tok = (k: Who) => `tok-${k}-contact-price`;
const NAMES: Record<Who, string> = { ana: "Ana Madeup", bo: "Bo Madeup", cy: "Cy Madeup", ed: "Ed Madeup", flo: "Flo Madeup", gil: "Gil Madeup", hana: "Hana Madeup", ivo: "Ivo Madeup", jo: "Jo Madeup", kim: "Kim Madeup", lee: "Lee Madeup", max: "Max Madeup", nat: "Nat Madeup", own: "Own Madeup", pia: "Pia Madeup", adm: "Adm Madeup" };
const person = (pid: string, name: string, more: Record<string, string> = {}, companyId = "c_alder") => ({ id: pid, companyId, fields: { name, title: "CEO", relationship: "Decision maker", ...more } });
const seed = {
  builtAt: ago(60),
  members: WHO.map((k) => ({ id: id(k), name: NAMES[k], email: `${k}@members-made-up.example`, title: "Fractional CMO", token: tok(k) })),
  companies: [{ id: "c_alder", fields: { name: "Alderbrook Systems", website: "alder.example", industry: "SaaS", employees: "51–200", revenue: "$5M–$10M" } }, { id: "c_birch", fields: { name: "Birchwick Systems", website: "birch.example", industry: "SaaS" } }],
  engagements: [],
  contacts: [
    person("p_ava", "Ava Alder", { email: "ava@alder.example", phone: "+1 303 555 0142" }),
    person("p_ben", "Ben Alder", { email: "ben@alder.example" }),
    person("p_cal", "Cal Alder"), person("p_dee", "Dee Alder"), person("p_eve", "Eve Alder"), person("p_fay", "Fay Alder"),
    ...["ian", "jan", "kay", "lou", "mia", "ned"].map((n) => person(`p_${n}`, `${n[0].toUpperCase()}${n.slice(1)} Alder`)),
    person("p_oda", "Oda Birch", {}, "c_birch"), person("p_pat", "Pat Birch", {}, "c_birch"),
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
/** Hours ago the member spent or earned down to what each check needs. */
const row = (k: Who, delta: number, reason: string, ref: string, hours: number) => ({ memberId: id(k), delta, reason, ref, at: new Date(NOW - hours * 3_600_000).toISOString() });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [
      row("bo", -23, "unlock", "c_gone_a.identity", 60 * 24), // 2 left
      row("cy", -1, "unlock", "p_ava.email", 30 * 24), // opened at the old price
      ...Array.from({ length: 23 }, (_, n) => row("ed", 1, "fill", `c_gone_${n}.industry`, 3)), // 2 left under the day's cap
      row("flo", 1, "fill", "p_fay.email", 40 * 24), // added at the old price
      ...Array.from({ length: 25 }, (_, n) => row("nat", 1, "fill", `c_gone_${n}.industry`, 3)), // at the day's cap
      row("nat", 3, "fill", "p_kay.email", 5 * 24), row("nat", 3, "fill", "p_lou.email", 5 * 24),
      // Pia's own seat at Birchwick waits to be confirmed, so what she added there waits, and so does a confirmation's credit.
      { ...row("pia", 0, "fill", "p_oda.email", 48), why: "pending" }, { ...row("pia", 0, "fill", "p_pat.email", 48), why: "pending" }, { ...row("pia", 0, "confirm", "p_pat.email", 47), why: "pending" },
      row("ivo", -24, "unlock", "c_gone_b.identity", 60 * 24), // 1 left
    ],
    values: { "p_fay.email": { value: "fay@alder.example", by: id("flo"), at: ago(40), status: "live" },
      "p_kay.email": { value: "kay@alder.example", by: id("nat"), at: ago(5), status: "live" }, "p_lou.email": { value: "lou@alder.example", by: id("nat"), at: ago(5), status: "live" },
      "p_oda.email": { value: "oda@birch.example", by: id("pia"), at: ago(2), status: "live" }, "p_pat.email": { value: "pat@birch.example", by: id("pia"), at: ago(2), status: "live" } },
    engagements: [{ id: "e_pia", companyId: "c_birch", by: id("pia"), at: ago(2) }],
    pendingSeats: [{ memberId: id("pia"), engagementId: "e_pia", companyId: "c_birch", at: ago(2) }],
    // Jo and Max have used one network.
    ips: { [id("jo")]: ["2:net-jo", "2:net-both"], [id("max")]: ["2:net-both"], [id("kim")]: ["2:net-kim"], [id("lee")]: ["2:net-lee"] },
    unlocks: { "p_ava.email": [id("cy")] },
    seen: Object.fromEntries(WHO.map((k) => [id(k), ago(1)])),
    profiles: Object.fromEntries(WHO.map((k) => [id(k), { function: "Marketing", onboarded: true }])),
    billing: { members: Object.fromEntries(WHO.map((k) => [id(k), { proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: `sub_${k}` }])), events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "contact-price-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: "adm@members-made-up.example",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_contactprice",
  STRIPE_WEBHOOK_SECRET: "whsec_test_contactprice",
  STRIPE_PRICE_MONTH: "price_month_contactprice",
  STRIPE_PRICE_YEAR: "price_year_contactprice",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RESEND_API_KEY", "RN_EMAIL_FROM"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};

/** Every .ts and .tsx file under these folders, with its text and its comments taken out. */
const code = () => {
  const out: { f: string; t: string }[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.tsx?$/.test(e.name)) out.push({ f, t: readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}(,])\/\/.*$/gm, "$1") });
    }
  };
  walk("app");
  walk("lib");
  return out;
};
/** A price typed near an email or phone, or a lock priced "a company, else 1". */
const TYPED: RegExp[] = [
  /\b(emails?|phones?|phone numbers?|contacts?)\b(?! (address )?finder)[^.;,\n"'`<>]{0,50}\b(costs?|is|are|for|earns?|at)\b (\b(another|just|only)\b )?\b(\d+|one|a) credits?\b/i,
  /\b(\d+|one) credits? (each )?(for|to (see|open|unlock|show))( \w+){0,2} (emails?|phones?|phone numbers?|contacts?)\b/i,
  /\b(email|phone)( number)? · (\d+|one) credits?\b/i,
  /["'`]identity["'`]\s*\?\s*COMPANY_PRICE\s*:\s*\d/,
  /\?\s*COMPANY_PRICE\s*:\s*1\b/,
  /\bCONTACT_(PRICE|EARN)\s*=\s*\d/,
  /\b(emails?|phones?)\b( number)? for \d+\b(?! (minutes?|days?|months?|years?))/i,
];

const isContact = (f: string) => f === "email" || f === "phone";

async function main() {
  const T = await import("../lib/table");
  const PW = await import("../lib/priceWords");
  const F = await import("../lib/tableFields");
  const tools = await import("../lib/mcp/tools");
  const { contactPriceMoved } = await import("../lib/contactPriceSeen");
  const { CONTACT_PRICE, CONTACT_EARN, CONTACT_SAY } = PW;
  const pub = T.tableInternals.pubId;
  type A = Parameters<typeof T.perform>[1];
  const act = async (k: Who, a: A, opts: Parameters<typeof T.perform>[3] = {}) => {
    try {
      return { ok: true as const, m: "", r: await T.perform(tok(k), a, BASE, opts) };
    } catch (e) {
      return { ok: false as const, m: (e as Error).message, r: null };
    }
  };
  const credits = async (k: Who) => (await T.buildView(tok(k))).me!.credits;
  const cell = async (k: Who, p: string, f: string) => (await T.buildView(tok(k))).companies.flatMap((c) => c.people ?? []).find((x) => x.id === pub(p))?.cells[f]?.s;
  const unlock = (p: string, field: string): A => ({ type: "unlock", entity: "contact", id: pub(p), field }) as A;
  const fill = (p: string, field: string, value: string): A => ({ type: "fill", entity: "contact", id: pub(p), field, value }) as A;

  console.log("The numbers");
  check("an email or phone costs 3 and earns 3; any other fact 1; a company 3", CONTACT_PRICE === 3 && CONTACT_EARN === 3 && PW.priceOf("email") === 3 && PW.priceOf("phone") === 3 && PW.priceOf("name") === 1 && PW.priceOf("identity") === F.COMPANY_PRICE && PW.earnsOf("phone") === 3 && PW.earnsOf("title") === 1);
  const typed = code().flatMap(({ f, t }) => t.split("\n").flatMap((l, n) => (TYPED.some((r) => r.test(l)) && !(f === path.join("lib", "priceWords.ts") && /^export const CONTACT_/.test(l)) ? [`${f}:${n + 1} ${l.trim().slice(0, 140)}`] : [])));
  check("no file types a contact's price or earning (use CONTACT_PRICE, CONTACT_SAY, CONTACT_EARN from lib/priceWords.ts)", typed.length === 0, typed);
  check("the check itself catches a typed one", ["See the email · 1 credit", "An email costs 3 credits.", 'f === "identity" ? COMPANY_PRICE : 1', "Their email and phone cost 1 credit each", "1 credit to see the email", "an email or phone for 1."].every((l) => TYPED.some((r) => r.test(l))));

  // The screens that add a price up themselves: each says what the server charges.
  const D = await import("../app/post/display");
  const TL = await import("../app/post/workbench/tools");
  const CL = await import("../app/post/workbench/columns");
  const both = [{ entity: "company", id: "c", field: "identity" }, { entity: "contact", id: "p", field: "name" }, { entity: "contact", id: "p", field: "email" }, { entity: "contact", id: "p", field: "phone" }];
  check("the trial's Open all says 6 for an email and a phone, the company free", D.openAllCost({ items: both as never, cost: 10, company: true }, { proOpens: { left: 5, of: 40 } }).cost === 2 * CONTACT_PRICE);
  const free = { credits: 25, earned24h: 0, earnCap: 25, plan: { name: "free", tier: "free" } } as never;
  check("Free's card on Home says an email or phone is 3", D.freeToday(free, "x")!.buys === "A company opens for 3 credits, an email or phone for 3.", D.freeToday(free, "x"));
  const pills = (["companies", "people"] as const).flatMap((t) => TL.toolItems(t, { me: free, network: false, close: false, ...(t === "people" ? { sources: { google: false, googleOn: false, linkedin: null, csv: null } } : {}) } as never)).filter((x) => x.do.kind === "run" && isContact((x.do as { col: string }).col));
  check("every email or phone tool says 3 credits a row", pills.length >= 3 && pills.every((x) => x.cost === "3 credits a row"), pills.map((x) => [x.id, x.cost]));
  const cols = [...CL.COMPANY_COLUMNS, ...CL.PEOPLE_COLUMNS].filter((c) => isContact(c.id));
  check("and every email or phone column, before its run", cols.length === 3 && cols.every((c) => c.cost === CONTACT_PRICE), cols.map((c) => [c.type, c.id, c.cost]));

  console.log("The charge");
  const a0 = await credits("ana");
  const one = await act("ana", unlock("p_ava", "email"));
  check("opening an email takes 3 and says so", one.ok && (await credits("ana")) === a0 - 3 && /for 3 credits/.test(one.r.message), one.r?.message ?? one.m);
  await act("ana", unlock("p_ava", "email"));
  check("opened stays open: asking again charges nothing", (await credits("ana")) === a0 - 3);
  const many = await act("ana", { type: "unlockMany", items: [{ entity: "contact", id: pub("p_ava"), field: "phone" }, { entity: "contact", id: pub("p_ben"), field: "email" }] } as A);
  check("two at once take 6", many.ok && (await credits("ana")) === a0 - 9, many.r?.message ?? many.m);
  const und = many.r?.undo ? await act("ana", { type: "undoUnlock", at: many.r.undo } as A) : null;
  check("Undo gives back the 6 those lines took", !!und?.ok && (await credits("ana")) === a0 - 3, und?.m);
  const c0 = await credits("cy");
  check("one opened at the old price is still open and never charged again", (await cell("cy", "p_ava", "email")) === "value" && (await act("cy", unlock("p_ava", "email"))) !== null && (await credits("cy")) === c0);
  check("Undo gives back what the line itself took, never today's price", /const back = -lines\.reduce\(\(n, i\) => n \+ Math\.min\(0, s\.ledger\[i\]\.delta\), 0\)/.test(readFileSync("lib/table.ts", "utf8")));
  for (const [k, n] of [["bo", 2], ["ivo", 1]] as const) {
    const r = await act(k, unlock("p_ava", "email"));
    check(`${n} ${n === 1 ? "credit is" : "credits are"} too few: refused, nothing spent, it stays locked`, !r.ok && /credit/.test(r.m) && (await credits(k)) === n && (await cell(k, "p_ava", "email")) === "locked", r.m);
  }

  console.log("A page that still shows the old price");
  const h0 = await credits("hana");
  const stale = await act("hana", unlock("p_ava", "email"), { shownContact: 0 });
  check("refused with the new price, nothing spent", !stale.ok && stale.m === contactPriceMoved() && stale.m.includes(CONTACT_SAY) && (await credits("hana")) === h0, stale.m);
  const again = await act("hana", unlock("p_ava", "email"), { shownContact: 0 });
  check("the next tap opens it for 3", again.ok && (await credits("hana")) === h0 - 3, again.m);
  const fresh = await act("gil", unlock("p_ava", "email"), { shownContact: CONTACT_PRICE });
  check("a page that showed 3 opens it at once", fresh.ok, fresh.m);

  console.log("Adding one");
  const g0 = await credits("gil");
  const add = await act("gil", fill("p_cal", "email", "cal@alder.example"));
  check("a missing email earns 3, at once", add.ok && (await credits("gil")) === g0 + 3, add.r?.message ?? add.m);
  await act("gil", fill("p_cal", "phone", "+1 303 555 0177"));
  check("a missing phone earns 3", (await credits("gil")) === g0 + 6);
  await act("gil", fill("p_cal", "linkedin", "linkedin.com/in/cal-alder-made-up"));
  check("any other missing fact earns 1", (await credits("gil")) === g0 + 7);
  const dup = await act("gil", fill("p_dee", "email", "Cal@Alder.example"));
  check("an email Merlin already holds is saved and pays nothing, and says why", dup.ok && (await credits("gil")) === g0 + 7 && /pays once for each email/.test(dup.r.message), dup.r?.message ?? dup.m);
  const e0 = await credits("ed");
  const part = await act("ed", fill("p_eve", "email", "eve@alder.example"));
  check("with 2 left under the day's cap it pays 2, and says so", part.ok && (await credits("ed")) === e0 + 2 && /earns 3, and 2 were left of today's 25/.test(part.r.message), part.r?.message ?? part.m);
  const back = await act("ed", { type: "retract", entity: "contact", id: pub("p_eve"), field: "email" } as A);
  check("taking it back takes the 2 it earned", back.ok && (await credits("ed")) === e0, back.m);
  const f0 = await credits("flo");
  const old = await act("flo", { type: "retract", entity: "contact", id: pub("p_fay"), field: "email" } as A);
  check("one added at the old price takes back 1", old.ok && (await credits("flo")) === f0 - 1, old.m);
  const g1 = await credits("gil");
  await act("gil", { type: "retract", entity: "contact", id: pub("p_cal"), field: "email" } as A);
  check("one added at the new price takes back 3", (await credits("gil")) === g1 - 3);

  console.log("Confirmed by another member");
  const L = await import("../app/post/ledger");
  type Line = { memberId: string; delta: number; reason: string; ref: string; at: string; why?: string };
  type St = { ledger: Line[]; held: { memberId: string; delta: number; reason: string; ref: string }[] };
  const st = async () => JSON.parse(JSON.stringify(await T.loadState())) as St;
  const bonus = async (k: Who, ref: string) => (await st()).ledger.filter((l) => l.memberId === id(k) && l.reason === "confirm" && l.ref === ref);
  const heldOf = async (k: Who, ref: string) => (await st()).held.filter((h) => h.memberId === id(k) && h.ref === ref && h.reason === "confirm").reduce((n, h) => n + h.delta, 0);
  const prove = (p: string, field: "email" | "phone", value: string): A => ({ type: "proveContact", id: pub(p), field, value }) as A;
  const adminRemoves = (p: string, field: string) => act("adm", { type: "adminRemove", entity: "contact", id: pub(p), field } as A);
  const { CONTACT_CONFIRMED_EARN } = PW;
  check("a confirmation adds 1", CONTACT_CONFIRMED_EARN === 1);

  const j0 = await credits("jo");
  const k0 = await credits("kim");
  await act("jo", fill("p_ian", "email", "ian@alder.example"));
  check("Jo earns 3 at once, before anyone confirms", (await credits("jo")) === j0 + 3);
  const self = await act("jo", prove("p_ian", "email", "ian@alder.example"));
  check("Jo can't confirm their own", !self.ok && (await credits("jo")) === j0 + 3, self.m);
  await act("kim", prove("p_ian", "email", "someone@alder.example"));
  check("a miss pays neither", (await credits("jo")) === j0 + 3 && (await credits("kim")) === k0);
  const k1 = await act("kim", prove("p_ian", "email", "IAN@alder.example"));
  check("Kim confirms it blind: Jo earns 1 more, and Kim keeps their own 1", k1.ok && (await credits("jo")) === j0 + 4 && (await credits("kim")) === k0 + 1, [k1.m || k1.r?.message, await credits("jo"), await credits("kim")]);
  const lineNow = (await T.buildView(tok("jo"))).ledger.find((l) => l.reason === "confirm")!;
  check("the history names the email, and nobody who confirmed it", L.ledgerLine(lineNow, 25).text === "Another member confirmed the email you added at Alderbrook Systems" && lineNow.delta === 1, L.ledgerLine(lineNow, 25));
  check("the line on Jo's next visit says it", /return `\$\{confirmedContact\(contact\)\}\. \+1 credit`/.test(readFileSync("app/post/TradingPost.tsx", "utf8")) && L.confirmedContact("phone")  === "Another member confirmed the phone you added");
  const l0 = await credits("lee");
  await act("lee", prove("p_ian", "email", "ian@alder.example"));
  check("Lee confirms it too: Lee earns 1, Jo nothing more", (await credits("lee")) === l0 + 1 && (await credits("jo")) === j0 + 4 && (await bonus("jo", "p_ian.email")).length === 1);

  const gil0 = await credits("gil");
  const rep = await act("kim", prove("p_dee", "email", "cal@alder.example"));
  check("Gil's copy of an email Merlin already held earned 0, and its confirmation earns 0 too", rep.ok && (await credits("gil")) === gil0 && (await bonus("gil", "p_dee.email")).length === 0, [rep.m, await credits("gil")]);

  await act("jo", fill("p_ian", "phone", "+1 303 555 0188"));
  await act("max", prove("p_ian", "phone", "303 555 0188"));
  check("Max shares a network with Jo: Max's confirmation adds nothing for Jo", (await credits("jo")) === j0 + 7 && (await bonus("jo", "p_ian.phone")).length === 0);
  await act("kim", prove("p_ian", "phone", "303 555 0188"));
  check("the next member's does", (await credits("jo")) === j0 + 8);

  await act("jo", fill("p_jan", "email", "jan@alder.example"));
  const three = await Promise.all((["kim", "lee", "own"] as const).map((k) => act(k, prove("p_jan", "email", "jan@alder.example"))));
  check("three confirm at the same moment: one bonus", three.every((r) => r.ok) && (await bonus("jo", "p_jan.email")).length === 1 && (await credits("jo")) === j0 + 12, three.map((r) => r.m));

  const kim2 = await credits("kim");
  const gone = await adminRemoves("p_jan", "email");
  check("proven wrong: Jo loses the 4 it earned, and Kim the 1 for confirming it", gone.ok && (await credits("jo")) === j0 + 8 && (await credits("kim")) === kim2 - 1, gone.m);
  await act("jo", fill("p_jan", "email", "jan.right@alder.example"));
  await act("lee", prove("p_jan", "email", "jan.right@alder.example"));
  await act("kim", prove("p_jan", "email", "jan.right@alder.example"));
  check("the right one, added since and confirmed twice, earns 3 and 1", (await credits("jo")) === j0 + 12, await credits("jo"));

  const n0 = await credits("nat");
  await act("kim", prove("p_kay", "email", "kay@alder.example"));
  await act("lee", prove("p_lou", "email", "lou@alder.example"));
  const nv = (await T.buildView(tok("nat"))).me!;
  check("at the day's cap the 1 is held, not lost", (await credits("nat")) === n0 && (await heldOf("nat", "p_kay.email")) === 1 && nv.held === 2, [nv.held, await credits("nat")]);
  await act("own", prove("p_kay", "email", "kay@alder.example"));
  check("a held one is never doubled by the next confirmation", (await heldOf("nat", "p_kay.email")) === 1);
  await adminRemoves("p_lou", "email");
  check("removed while it is held: the 3 come back and the held 1 is dropped", (await heldOf("nat", "p_lou.email")) === 0 && (await credits("nat")) === n0 - 3);
  await T.tableInternals.mutate((s) => {
    for (const l of (s as unknown as St).ledger) if (l.memberId === id("nat") && /^c_gone/.test(l.ref)) l.at = ago(2);
  });
  await act("nat", fill("p_ned", "linkedin", "linkedin.com/in/ned-alder-made-up"));
  check("room again: the held 1 is paid, once", (await bonus("nat", "p_kay.email")).length === 1 && (await heldOf("nat", "p_kay.email")) === 0);

  const p0 = await credits("pia");
  const pend = async () => (await T.buildView(tok("pia"))).me!.pending;
  check("a waiting row is read as waiting, never as an old bonus to pay", (await heldOf("pia", "p_pat.email")) === 0 && (await pend()) === 7, await pend());
  await act("kim", { type: "unlock", entity: "company", id: pub("c_birch"), field: "identity" } as A);
  const od = await act("kim", prove("p_oda", "email", "oda@birch.example"));
  check("while Pia's own seat there waits, the 1 waits with the 3", od.ok && (await credits("pia")) === p0 && (await pend()) === 8, [od.m, await pend()]);
  await adminRemoves("p_pat", "email");
  check("removed while it waits: it leaves with its 3", (await pend()) === 4 && (await bonus("pia", "p_pat.email")).length === 0, await pend());
  const okSeat = await act("adm", { type: "confirmSeat", engagementId: pub("e_pia") } as A);
  check("the seat is confirmed: 3 and 1 are paid", okSeat.ok && (await credits("pia")) === p0 + 4 && (await pend()) === 0, [okSeat.m, await credits("pia")]);

  const end = await st();
  const off = [];
  for (const k of WHO) {
    const sum = 25 + end.ledger.filter((l) => l.memberId === id(k)).reduce((n, l) => n + l.delta, 0);
    if (sum !== (await credits(k))) off.push([k, sum, await credits(k)]);
  }
  check("every balance is what its credit lines add up to", off.length === 0, off);
  const dayMax = WHO.map((k) => end.ledger.filter((l) => l.memberId === id(k) && l.delta > 0 && ["fill", "confirm", "verify"].includes(l.reason) && NOW - Date.parse(l.at) < DAY).reduce((n, l) => n + l.delta, 0));
  check("nobody earned past 25 in 24 hours", dayMax.every((n) => n <= 25), dayMax);

  console.log("The words");
  const RULE = /1 more/;
  const { creditRules } = (await import("../app/post/credits/creditsModel")) as never as { creditRules: (me: unknown) => { s: string }[] };
  check("How credits work says it", creditRules({ earnCap: 25, proOpens: null, crystal: "used" }).some((r) => r.s.includes(PW.CONTACT_CONFIRMED_RULE)));
  const { featureRows } = (await import("../lib/billing/compare")) as never as { featureRows: () => [string, ...unknown[]][] };
  check("so do the plans' rows", featureRows().some((r) => /for an email or phone, and 1 more once confirmed/.test(r[0])), featureRows().map((r) => r[0]));
  check("and the Terms and the connector, from the one number", ["app/terms/Terms.tsx", "lib/mcp/server.ts", "lib/mcp/tools.ts"].every((f) => readFileSync(f, "utf8").includes("{CONTACT_CONFIRMED_SAY}")) && RULE.test(PW.CONTACT_CONFIRMED_SAY));

  console.log("The connector");
  const ctx = { member: (await T.memberForToken(tok("flo")))!, origin: BASE };
  const f1 = await credits("flo");
  const call = async () => JSON.stringify(await tools.unlock(ctx as never, { entity: "person", id: pub("p_ben"), field: "email", confirm: true }).catch((e: Error) => e.message));
  const q = await call();
  check("asked to spend with no quote first: it answers with the price and spends nothing", q.includes("3") && (await credits("flo")) === f1, q.slice(0, 400));
  const q2 = await call();
  check("asked again with that price seen: it opens for 3", (await credits("flo")) === f1 - 3, q2.slice(0, 400));

  console.log(`\n${passes} passed, ${failures} failed`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}
void main();
