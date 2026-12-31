/**
 * Checks of the tables that are put together from kept records (lib/table.ts sharedPart, viewerPart, viewerView) and
 * built in slices (viewPause), 2026-12-10. No server: lib/table.ts runs in process on a made-up seed in a temporary
 * data dir, with billing live (made-up keys, nothing is ever sent) so a member on Pro is here too.
 *
 *   npx tsx scripts/test-viewparts.mts      exits 1 on any failure
 *
 * The one rule: for the same state and member, the table answered is the table built whole, byte for byte as JSON
 * (buildView's `fresh`), and packed in slices it is the text packed in one piece. Checked for an admin, an admin seeing
 * as a member, a member on Pro, a member on the trial and a member on Free:
 *  1. at the start, and after each kind of thing an admin and a Pro member do themselves (read your writes);
 *  2. after what a background job saves (website reads as the About job saves them, the scheduler's note, a member's
 *     contacts, a message): the shared part and each viewer's records are built from the ones before, never whole,
 *     and a save that touches nothing a record reads builds no company again for Nobody;
 *  3. what one member did never shows in another's table (an unlock, a follow, a name on a fact);
 *  4. after 70 random things done by random members with saves between them;
 *  5. with a slice so short that every pause gives the thread away, while changes land in the middle of a build: the
 *     build answers for the state it began on, whole and the same;
 *  6. Pilot metrics are counted once per state however often the admin loads, and again after a change;
 *  7. after the clock moves past SHARED_KEEP_MS a viewer's records are built whole again;
 *  8. members on Pro and Close share Open's records (openView), built once a state: each gets Invite to connect with
 *     their own code, a seat holder's photo shows only to a member they talk with, a member's own invite to collaborate
 *     says when on their seat alone, and someone who asked not to be invited is offered to nobody;
 *  9. a change no graph reads (a follow) keeps the graph, and the tables are still the ones built whole.
 */
import { diceInt, seedOf } from "./dice.mjs";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { oneDay } from "./oneDay.mjs";

await oneDay(1); // the kept records are a day's

const dir = mkdtempSync(path.join(tmpdir(), "rn-viewparts-"));
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const BASE = "https://post.example.com";
const N = 36;

const FNS = ["Sales", "Marketing", "Finance", "RevOps"];
const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Chicago, IL"];
const members = [
  { id: "m_adm", name: "Ada Partsadmin", email: "admin-parts@example.com", title: "Admin", token: "tok-adm-parts" },
  { id: "m_pro", name: "Pru Partspro", email: "pro-parts@example.com", title: "Fractional CMO", token: "tok-pro-parts" },
  { id: "m_pro2", name: "Pia Partspro", email: "pro2-parts@example.com", title: "Fractional CFO", token: "tok-pro2-parts" },
  { id: "m_clo", name: "Cleo Partsclose", email: "close-parts@example.com", title: "Fractional COO", token: "tok-clo-parts" },
  { id: "m_tri", name: "Tay Partstrial", email: "trial-parts@example.com", title: "Fractional CRO", token: "tok-tri-parts" },
  { id: "m_fre", name: "Fay Partsfree", email: "free-parts@example.com", title: "Fractional VP Sales", token: "tok-fre-parts" },
  { id: "m_hol", name: "Hal Partsholder", email: "holder-parts@example.com", title: "Fractional CRO", token: "tok-hol-parts" },
];
/** A seed member who has never signed in, named on a seat (e_p5): their first sign-in makes that seat read as a member's. */
const quiet = { id: "m_qui", name: "Olin Holderqp5", email: "quiet-parts@example.com", title: "Fractional CMO", token: "tok-qui-parts" };
const seed = {
  builtAt: ago(10),
  members: [...members, quiet],
  companies: Array.from({ length: N }, (_, i) => ({
    id: `c_p${i}`,
    fields: { name: `Partsco ${i} Works`, website: `partsco${i}.example`, linkedin: `linkedin.com/company/partsco${i}`, about: `Partsco ${i} makes made-up things.`, hq: HQ[i % 4], industry: i % 2 ? "SaaS" : "Fintech", ...(i % 3 ? { employees: "11–50" } : {}) },
  })),
  engagements: Array.from({ length: N }, (_, i) => [
    {
      id: `e_p${i}`, companyId: `c_p${i}`, verified: false,
      fields: { source: i % 5 === 0 ? "Member success story" : "Seat scan", function: FNS[i % 4], role: `Fractional ${FNS[i % 4]} Lead`, type: "Fractional", status: i % 2 ? "Active" : "Ended", start: "2025-02", ...(i % 2 ? { end: "Ongoing" } : { end: "2025-10", rate: "$9k/mo", hours: "20" }), ...(i % 5 === 0 ? { operator: i === 0 ? "Hal Partsholder" : i === 10 ? "Rex Seatholderqp" : `Olin Holderqp${i}` } : {}) },
    },
    ...(i % 4 === 1 ? [{ id: `e_po${i}`, companyId: `c_p${i}`, verified: false, fields: { source: "Demand scan", function: FNS[i % 4], role: `Fractional ${FNS[i % 4]}`, status: "Open role", posting: `https://partsco${i}.example/jobs`, rate: "$8k/mo", hours: "15" } }] : []),
  ]).flat(),
  contacts: Array.from({ length: N }, (_, i) => ({ id: `p_p${i}`, companyId: `c_p${i}`, fields: { name: `Gil Deciderqp${i}`, title: "CEO", relationship: "Decision maker", email: `gil@partsco${i}.example` } })).filter((_, i) => i % 3 === 0),
};
// One person held two seats (public profiles name them), and their own firm's site gives their email: a record of theirs at each company.
for (const id of ["e_p22", "e_p26"]) {
  const e = seed.engagements.find((x) => x.id === id) as unknown as { fields: Record<string, string>; holderFrom?: string; holderKey?: string };
  e.fields.operator = "Two Seatsqp";
  e.holderFrom = "public profile";
  e.holderKey = "HK-TWO-SEATS";
}
Object.assign(seed, { ownSites: { "HK-TWO-SEATS": { site: "twoseats.example", how: "known site" } } });
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {},
    ownEmails: { "HK-TWO-SEATS": { email: "two@twoseats.example", at: ago(2), how: "contact page", page: "https://twoseats.example/contact" } },
    seen: Object.fromEntries(members.map((m) => [m.id, ago(1)])),
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, function: FNS[i % 4] }])),
    billing: {
      members: {
        m_pro: { proUntil: new Date(NOW + 200 * DAY).toISOString(), tier: "pro", comp: "test" },
        m_pro2: { proUntil: new Date(NOW + 200 * DAY).toISOString(), tier: "pro", comp: "test" },
        m_clo: { proUntil: new Date(NOW + 200 * DAY).toISOString(), tier: "close", comp: "test" },
        m_tri: { trialStartedAt: ago(3), trialEndsAt: new Date(NOW + 11 * DAY).toISOString() },
        m_fre: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
        m_hol: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
      },
      events: [], payments: [], ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-parts@example.com",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "viewparts-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_OWNSITES: "1",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_SLOW: "off",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_parts",
  STRIPE_WEBHOOK_SECRET: "whsec_test_parts",
  STRIPE_PRICE_MONTH: "price_month_parts",
  STRIPE_PRICE_YEAR: "price_year_parts",
  // A made-up seed key, for claim links (Invite to connect). The seed is the JSON above: nothing is ever opened with it.
  RN_INTEL_SEED_KEY: Buffer.from("made-up-viewparts-claim-key-0001").toString("base64"),
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RESEND_API_KEY", "RN_GOOGLE", "RN_VIEW_SLICE_MS", "RN_VIEWER_PARTS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const realNow = Date.now.bind(Date);
let skew = 0;
/** The clock held still at a moment (section 6b), or null. */
let still: number | null = null;
const now = () => still ?? realNow() + skew;
// Every reading of the clock, `new Date()` too: moved together.
const RealDate = globalThis.Date;
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(now());
  }
  static now() {
    return now();
  }
} as typeof Date;
// An admin's table says how full the disk is and how many backups are on it, measured afresh once a minute while this very check writes
// both: held still here, so any difference between two tables is one of the tables'. The count of backups was left moving until
// 2026-12-23: a minute going by between an admin's two tables, with a backup written since the last, made them differ about one run in a hundred.
{
  const { promises: disk } = await import("node:fs");
  const data = process.env.RN_DATA_DIR!;
  const lstat = disk.lstat.bind(disk);
  disk.lstat = (async (p: string, ...a: []) => {
    const st = await lstat(p, ...a);
    if (String(p).startsWith(data) && st.isFile()) st.isFile = () => false;
    return st;
  }) as typeof disk.lstat;
  disk.statfs = (async () => ({ blocks: 1000, bfree: 500, bavail: 500, bsize: 4096 })) as unknown as typeof disk.statfs;
}

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};

async function main() {
  const t = await import("../lib/table");
  const W = await import("../lib/viewWire");
  const VB = await import("../lib/viewBytes");
  const C = await import("../lib/stateCopy");
  const TOK = Object.fromEntries(members.map((m) => [m.id.slice(2), m.token])) as Record<"adm" | "pro" | "pro2" | "clo" | "tri" | "fre" | "hol", string>;
  const pub = t.tableInternals.pubId;
  /** The records kept for a viewer: one member's own (viewerPart), and the admins' (adminViewStats), which an admin's table is put together from. */
  const viewerStats = () => {
    const [v, a] = [t.viewerViewStats(), t.adminViewStats()];
    return { builds: v.builds + a.builds, patches: v.patches + a.patches };
  };
  const act = (tok: string, a: unknown) => t.perform(tok, a as Parameters<typeof t.perform>[1], BASE);
  const tried = (tok: string, a: unknown) => act(tok, a).then(() => true, () => false);
  const mutate = (f: (s: Record<string, unknown>) => void) => t.tableInternals.mutate(f as never);
  /**
   * A viewer's table as answered and built whole, of one state: a background job's save (the radar's run, in steps) can
   * land between the two builds, and then both are asked for again.
   */
  const pair = async (tok: string, asMember = false) => {
    for (let i = 0; ; i++) {
      const v = await t.buildView(tok, { asMember });
      const w = await t.buildView(tok, { asMember, fresh: true });
      if (v.version === w.version || i >= 5) return [v, w] as const;
    }
  };
  /** The first place two tables differ (made-up world: nothing of anyone's). */
  const apart = (v: unknown, w: unknown, at = ""): string => {
    if (!v || !w || typeof v !== "object" || typeof w !== "object") return `${at} ${JSON.stringify(v)?.slice(0, 200)} <> ${JSON.stringify(w)?.slice(0, 200)}`;
    const [a, b] = [v, w] as Record<string, unknown>[];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return apart(a[k], b[k], `${at}.${k}`);
    return `${at}: the same in another order`;
  };
  /** Each viewer's table as answered, and built whole: the same JSON, or who differs. Admins also as a member. */
  const parity = async (label: string, toks: string[] = Object.values(TOK)) => {
    const bad: string[] = [];
    for (const tok of toks) {
      for (const asMember of tok === TOK.adm ? [false, true] : [false]) {
        const [v, w] = await pair(tok, asMember);
        const a = JSON.stringify(v);
        const b = JSON.stringify(w);
        if (a !== b) {
          bad.push(`${tok}${asMember ? " as member" : ""}`);
          // Where they part, by name only (made-up data).
          const [x, y] = [JSON.parse(a), JSON.parse(b)];
          const keys = Object.keys(y).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
          const co = (y.companies as { id: string }[]).findIndex((c, i) => JSON.stringify(c) !== JSON.stringify(x.companies[i]));
          console.log(`  differs for ${tok}: ${keys.join(", ")}${co >= 0 ? `; company ${co}: ${JSON.stringify(x.companies[co]).slice(0, 300)} | ${JSON.stringify(y.companies[co]).slice(0, 300)}` : ""}`);
        }
        const want = JSON.stringify(W.packView(v));
        if ((await W.packedViewJsonSliced(v, () => C.giveWay(0.0001))) !== want || W.packedViewJson(v) !== want) bad.push(`${tok}${asMember ? " as member" : ""} packed`);
        // The bytes GET ?compact=1 sends (lib/viewBytes.ts), put together from each record's kept bytes: the same text.
        if ((await VB.packedViewBytes(v, () => C.giveWay(0.0001))).body.toString("utf8") !== want) bad.push(`${tok}${asMember ? " as member" : ""} bytes`);
      }
    }
    check(`${label}: every viewer's table is the one built whole`, !bad.length, bad);
  };
  const rec = async (tok: string, companyId: string) => (await t.buildView(tok)).companies.find((c) => c.id === pub(companyId))!;
  const asMemberSeat5 = async (tok: string) => ((await rec(tok, "c_p5")).engagements.find((e) => e.id === pub("e_p5"))?.cells.operator as { member?: unknown } | undefined)?.member;
  const saveAbout = (ids: number[], n: number) =>
    t.saveAbout(ids.map((i) => ({ companyId: `c_p${i}`, s: "skipped" as const, why: `not reached ${n}`, host: `partsco${i}.example` })) as never, null, new Date(Date.now()).toISOString());

  await parity("at the start");
  const adm0 = await t.buildView(TOK.adm);
  const pro0 = await t.buildView(TOK.pro);
  check("an admin sees every company named, with Pilot metrics", adm0.companies.length === N && adm0.companies.every((c) => !c.hidden) && !!adm0.admin && adm0.me?.admin === true);
  check("a member on Pro sees every company named, with no Pilot metrics", pro0.companies.length === N && pro0.companies.every((c) => !c.hidden) && !adm0.me?.asMember && !pro0.admin && !pro0.me?.admin, pro0.companies.filter((c) => c.hidden).length);
  check("a member on Free sees companies locked", (await t.buildView(TOK.fre)).companies.some((c) => c.hidden));
  check("an admin seeing as a member has no Pilot metrics", !(await t.buildView(TOK.adm, { asMember: true })).admin);

  /* ---------- 9. the graph, kept across a change it doesn't read ---------- */
  {
    const r = await t.graphReads();
    const extra = r.read.filter((k) => !r.known.includes(k));
    check("a graph reads no part of the state outside the ones a change must not touch to keep it", !extra.length, extra);
    const g0 = t.tableInternals.graph(await t.loadSeed(), await t.loadState());
    await act(TOK.fre, { type: "follow", companyId: pub("c_p6"), on: true });
    const g1 = t.tableInternals.graph(await t.loadSeed(), await t.loadState());
    check("a follow keeps the graph", g1 === g0 && (await t.graphReads()).carried > r.carried);
    await parity("after a follow that kept the graph");
    await act(TOK.adm, { type: "fill", entity: "company", id: pub("c_p6"), field: "ownership", value: "Bootstrapped" });
    const g2 = t.tableInternals.graph(await t.loadSeed(), await t.loadState());
    check("a fact builds it again", g2 !== g1);
    await parity("after a fact that built the graph again");
  }

  /* ---------- 8. members on Pro and Close: Open's records, with their own ---------- */
  {
    const o0 = t.openViewStats();
    await Promise.all([TOK.pro, TOK.pro2, TOK.clo].map((tok) => t.buildView(tok)));
    check("Open's records are built once for every member on Pro or Close on one state", t.openViewStats().builds - o0.builds <= 1 && t.openViewStats().patches === o0.patches, [o0, t.openViewStats()]);
    // e_p5's holder is a seed member who never signed in: each viewer is offered Invite to connect, with their own code.
    const inv = async (tok: string) => (await rec(tok, "c_p5")).engagements.find((e) => e.id === pub("e_p5"))?.invite?.path ?? "";
    const [a, b] = [await inv(TOK.pro), await inv(TOK.pro2)];
    check("each member on Pro gets Invite to connect with their own invite code", a.includes(`ref=${t.inviteCode("m_pro")}`) && b.includes(`ref=${t.inviteCode("m_pro2")}`) && a !== b, [a, b]);
    // Hal (holder of e_p0) has a photo and hasn't joined the directory: it shows to a member he talks with, and to nobody else.
    await mutate((s) => {
      const p = s.profiles as Record<string, Record<string, unknown>>;
      p.m_hol = { ...p.m_hol, picture: { kind: "photo", v: "v1" } };
    });
    await mutate((s) => {
      const at = new Date().toISOString();
      ((s.conversations ??= []) as unknown[]).push({ id: "cvparts1", a: "m_pro", b: "m_hol", about: { companyId: "c_p0", engagementId: "e_p0" }, messages: [{ id: "mparts1", by: "m_pro", at, text: "Hello" }], readAt: {}, status: "open", createdAt: at });
    });
    const pic = async (tok: string) => (await rec(tok, "c_p0")).engagements.find((e) => e.id === pub("e_p0"))?.holderPic as { src?: string } | undefined;
    check("a seat holder's photo shows to the Pro member they talk with, not to another", !!(await pic(TOK.pro))?.src && !(await pic(TOK.pro2))?.src, [await pic(TOK.pro), await pic(TOK.pro2)]);
    await parity("after a Pro member starts talking with a seat holder");
    await mutate((s) => {
      ((s.blocks ??= {}) as Record<string, string[]>).m_hol = ["m_pro"];
    });
    check("and not once either blocks the other", !(await pic(TOK.pro))?.src, await pic(TOK.pro));
    await parity("after a seat holder blocks a Pro member");
    // Invite to collaborate (lib/grow.ts), from a Pro member to e_p15's fractional: their invite there says when.
    const seedNow = await t.loadSeed();
    const sNow = await t.loadState();
    const F = t.fractionalInternals;
    const pi = F.personIndex(F.viewGraph(seedNow, sNow), sNow);
    const gi = pi.groupOf.get("e_p15");
    check("e_p15 is a fractional's seat", gi !== undefined);
    if (gi !== undefined) {
      const recKey = `r:${pi.groups[gi].rid}`;
      await mutate((s) => {
        const g = (s.grow ??= {}) as Record<string, unknown>;
        ((g.invites ??= []) as unknown[]).push({ id: "gparts1", by: "m_clo", to: "n:parts", src: "one", at: new Date().toISOString(), self: true, path: "/?ref=x", rec: recKey });
      });
      const at = async (tok: string) => (await rec(tok, "c_p15")).engagements.find((e) => e.id === pub("e_p15"))?.invite?.at;
      check("a Close member's invite to collaborate says when on their seat, and on nobody else's", !!(await at(TOK.clo)) && !(await at(TOK.pro)), [await at(TOK.clo), await at(TOK.pro)]);
      await parity("after a Close member invites a fractional to collaborate");
      // Who asked not to be invited again: offered to no one, Open's records built whole for it.
      await mutate((s) => {
        const g = (s.grow ??= {}) as Record<string, unknown>;
        ((g.noInvite ??= []) as unknown[]).push(recKey);
      });
      check("someone who asked not to be invited again is offered to no member on Pro", !(await rec(TOK.pro, "c_p15")).engagements.find((e) => e.id === pub("e_p15"))?.invite);
      await parity("after a fractional asks not to be invited again");
    }
    // With the open part off, each member's records are built alone, the same tables.
    process.env.RN_OPEN_PART = "0";
    await parity("with the open part off", [TOK.pro, TOK.pro2, TOK.clo]);
    delete process.env.RN_OPEN_PART;
  }

  /* ---------- 6. Pilot metrics once per state ---------- */
  const a0 = t.adminBlockStats().counts;
  for (let i = 0; i < 4; i++) await t.buildView(TOK.adm);
  check("Pilot metrics are counted once for an admin's loads of one state", t.adminBlockStats().counts === a0, t.adminBlockStats().counts - a0);
  const w0 = viewerStats();
  for (let i = 0; i < 3; i++) await Promise.all([t.buildView(TOK.adm), t.buildView(TOK.pro)]);
  check("a viewer's records are built once for their loads of one state", viewerStats().builds === w0.builds && viewerStats().patches === w0.patches, viewerStats());

  /* ---------- 1. their own writes ---------- */
  await act(TOK.adm, { type: "follow", companyId: pub("c_p3"), on: true });
  check("an admin's follow shows in their next table", (await rec(TOK.adm, "c_p3")).following === true);
  check("and Pilot metrics are counted again after a change", t.adminBlockStats().counts === a0 + 1, t.adminBlockStats().counts - a0);
  await parity("after an admin follows a company");
  await act(TOK.adm, { type: "fill", entity: "company", id: pub("c_p3"), field: "ownership", value: "VC-backed" });
  const admOwn = (await rec(TOK.adm, "c_p3")).cells.ownership as { s: string; mine?: boolean };
  check("an admin's fact is theirs in their next table", admOwn?.s === "value" && admOwn.mine === true, admOwn);
  await parity("after an admin adds a fact");
  await act(TOK.pro, { type: "follow", companyId: pub("c_p4"), on: true });
  await act(TOK.pro, { type: "fill", entity: "company", id: pub("c_p4"), field: "ownership", value: "Bootstrapped" });
  const proOwn = (await rec(TOK.pro, "c_p4")).cells.ownership as { s: string; mine?: boolean };
  check("a Pro member's follow and fact show in their next table", (await rec(TOK.pro, "c_p4")).following === true && proOwn?.s === "value" && proOwn.mine === true, proOwn);
  await parity("after a Pro member follows a company and adds a fact");

  /* ---------- 3. never another member's ---------- */
  const pro2 = await rec(TOK.pro2, "c_p4");
  check("another Pro member's table has neither: not their follow, not their name on the fact", pro2.following === false && (pro2.cells.ownership as { mine?: boolean }).mine !== true, pro2.cells.ownership);
  check("nor the admin's", (await rec(TOK.adm, "c_p4")).following === false && ((await rec(TOK.adm, "c_p4")).cells.ownership as { mine?: boolean }).mine !== true);
  await act(TOK.adm, { type: "verify", entity: "company", id: pub("c_p4"), field: "ownership" });
  const iv = async (tok: string) => ((await rec(tok, "c_p4")).cells.ownership as { iv?: boolean; ver?: number });
  check("an admin's confirmation is theirs alone, and counts for the others", (await iv(TOK.adm)).iv === true && (await iv(TOK.pro2)).iv === false && (await iv(TOK.pro2)).ver === 1, [await iv(TOK.adm), await iv(TOK.pro2)]);
  await parity("after an admin confirms a Pro member's fact");
  await tried(TOK.pro2, { type: "unlock", entity: "contact", id: pub("p_p0"), field: "email" });
  await parity("after a Pro member unlocks a person's email");
  const email = async (tok: string) => (await rec(tok, "c_p0")).people.concat((await rec(tok, "c_p0")).engagements.flatMap((e) => e.people)).find((p) => p.id === pub("p_p0"))?.cells.email;
  check("an email one Pro member paid for stays locked for the other", (await email(TOK.pro2))?.s === "value" ? (await email(TOK.pro))?.s !== "value" : true, [await email(TOK.pro2), await email(TOK.pro)]);

  /* ---------- 2. what background jobs save ---------- */
  for (const tok of Object.values(TOK)) await t.buildView(tok);
  let sh = t.sharedViewStats();
  let vw = viewerStats();
  const checked0 = (await rec(TOK.fre, "c_p7")).checkedAt ?? null;
  skew += 5_000;
  await saveAbout([7, 8, 9], 1);
  for (const tok of Object.values(TOK)) await t.buildView(tok);
  check("website reads saved by the About job build the shared part from the one before, not whole", t.sharedViewStats().builds === sh.builds && t.sharedViewStats().patches === sh.patches + 1, [sh, t.sharedViewStats()]);
  check("and each viewer's records from theirs", viewerStats().builds === vw.builds && viewerStats().patches > vw.patches, [vw, viewerStats()]);
  const checked1 = (await rec(TOK.fre, "c_p7")).checkedAt ?? null;
  check("the company just read says so in every table (when Merlin last checked it)", !!checked1 && checked1 !== checked0 && (await rec(TOK.adm, "c_p7")).checkedAt === checked1 && (await rec(TOK.pro, "c_p7")).checkedAt === checked1, [checked0, checked1]);
  await parity("after the About job saves website reads");
  {
    // A person added at a company builds that company again, not the whole shared part.
    const s0 = t.sharedViewStats();
    const added = await tried(TOK.adm, { type: "addPerson", companyId: pub("c_p11"), person: { name: "Bea Partsadd", title: "CFO" } });
    for (const tok of Object.values(TOK)) await t.buildView(tok);
    check("a person added builds the shared part from the one before, not whole", added && t.sharedViewStats().builds === s0.builds && t.sharedViewStats().patches > s0.patches, [added, s0, t.sharedViewStats()]);
    await parity("after a person is added");
  }

  sh = t.sharedViewStats();
  vw = viewerStats();
  const quiet: [string, (s: Record<string, unknown>) => void][] = [
    ["the scheduler's note", (s) => void (((s.schedule ??= {}) as Record<string, unknown>).partsNote = { at: new Date().toISOString() })],
    ["a member's contacts", (s) => void (((s.network ??= {}) as Record<string, unknown>).m_fre = { people: [], at: new Date().toISOString() })],
    ["a sign-in link waiting", (s) => void ((s.signins ??= []) as unknown[]).push({ id: "x", at: new Date().toISOString() })],
    ["a member's draft", (s) => void (((s.aiDrafts ??= {}) as Record<string, unknown>).m_fre = "x")],
    ["the About run's summary", (s) => void (((s.about ??= { companies: {}, lastRun: null }) as Record<string, unknown>).lastRun = { at: new Date().toISOString(), tried: 3 })],
  ];
  for (const [what, f] of quiet) {
    await mutate(f);
    for (const tok of Object.values(TOK)) await t.buildView(tok);
    check(`${what} builds nothing whole`, t.sharedViewStats().builds === sh.builds && viewerStats().builds === vw.builds, [t.sharedViewStats(), viewerStats()]);
  }
  await parity("after saves no record reads");
  // A new member, and a member's first sign-in, reach only the seats that name them (Dec 11 release review: each one used to
  // build the shared part whole while every member's table waited): built from the parts before, the same as built whole.
  const nia = await t.joinMember("Nia Partsnew", "nia-parts@example.com", "", "10.1.2.3");
  for (const tok of Object.values(TOK)) await t.buildView(tok);
  check("a member joining builds neither the shared part nor any viewer's records whole", t.sharedViewStats().builds === sh.builds && viewerStats().builds === vw.builds, [sh, vw, t.sharedViewStats(), viewerStats()]);
  await parity("after a member joins", [...Object.values(TOK), nia.token]);
  // Named on a seat (e_p10's holder): the name alone gives them nothing (lib/table.ts State.members[].asks).
  const olin = await t.joinMember("Rex Seatholderqp", "rex-parts@example.com", "", "10.1.2.4");
  const asMemberSeat = async (tok: string) => ((await rec(tok, "c_p10")).engagements.find((e) => e.id === pub("e_p10"))?.cells.operator as { member?: unknown } | undefined)?.member;
check("a member joining under a seat holder's name: the seat stays as it was on file until they claim it", !(await asMemberSeat(TOK.adm)), await asMemberSeat(TOK.adm));
  await parity("after a member named on a seat joins", [...Object.values(TOK), nia.token, olin.token]);
  // A seed member's first sign-in (a visit): their seat (e_p5) reads as a member's.
  const before5 = await asMemberSeat5(TOK.adm);
  await mutate((s) => void ((s.seen as Record<string, string>).m_qui = new Date().toISOString()));
  check("a seed member's first sign-in: their seat reads as a member's at once", !before5 && !!(await asMemberSeat5(TOK.adm)), [before5, await asMemberSeat5(TOK.adm)]);
  await parity("after a seed member named on a seat signs in for the first time", [...Object.values(TOK), nia.token, olin.token, quiet.token]);
  check("and neither built the shared part whole", t.sharedViewStats().builds === sh.builds, [sh, t.sharedViewStats()]);

  /* ---------- 4. random things by random members ---------- */
  const SEED = seedOf("PARTS_SEED");
  const rnd = diceInt(SEED);
  const kinds = new Set<number>();
  const STEPS = 120;
  const toks = Object.values(TOK);
  const OWN = ["VC-backed", "Bootstrapped", "PE-backed"];
  let wrong = 0;
  let done = 0;
  for (let i = 0; i < STEPS; i++) {
    const tok = toks[rnd(toks.length)];
    const at = rnd(N);
    const kind = rnd(10);
    // A fact (1, 5) or a person (8) of the admin's own at c_p26, or a seat there they paid to see (6), opens it to them, by rule, and a check
    // below needs it locked. All else they do goes there too.
    const spare = (n: number) => (n === 26 && tok === TOK.adm && [1, 5, 6, 8].includes(kind) ? 27 : n);
    const c = `c_p${spare(at)}`;
    const ok =
      kind === 0 ? await tried(tok, { type: "unlock", entity: "company", id: pub(c), field: "identity" })
      : kind === 1 ? await tried(tok, { type: "fill", entity: "company", id: pub(c), field: "ownership", value: OWN[rnd(3)] })
      : kind === 2 ? await tried(tok, { type: "follow", companyId: pub(c), on: rnd(2) === 0 })
      : kind === 3 ? await tried(tok, { type: "verify", entity: "company", id: pub(c), field: rnd(2) ? "industry" : "ownership" })
      : kind === 4 ? await tried(tok, { type: "report", entity: "company", id: pub(c), field: rnd(2) ? "industry" : "ownership" })
      : kind === 5 ? await tried(tok, { type: "fill", entity: "company", id: pub(c), field: "employees", value: "51–200" })
      : kind === 6 ? await tried(tok, { type: "unlock", entity: "engagement", id: pub(`e_p${spare(rnd(N))}`), field: rnd(2) ? "rate" : "operator" })
      : kind === 7 ? (await saveAbout([rnd(N), rnd(N)], i), true)
      : kind === 8 ? await tried(tok, { type: "addPerson", companyId: pub(c), person: { name: `Ann Partsq${String.fromCharCode(97 + (i % 26))}`, title: "VP Sales" } })
      : (await mutate((s) => void (((s.schedule ??= {}) as Record<string, unknown>).partsNote = i)), true);
    kinds.add(kind);
    if (ok) done++;
    const bad: string[] = [];
    for (const who of toks) {
      const [v, w] = await pair(who);
      if (JSON.stringify(v) !== JSON.stringify(w)) bad.push(`${who} after step ${i} (kind ${kind} by ${tok}): ${apart(v, w)}`);
    }
    if (bad.length) {
      wrong++;
      console.log(`  ${bad.join("; ")}`);
    }
  }
  check(`after each of ${STEPS} random things by random members, every viewer's table is the one built whole (PARTS_SEED=${SEED})`, wrong === 0 && done >= 30, { wrong, done });
  check("and each of the ten kinds of thing was asked for", kinds.size === 10, [...kinds]);
  await parity("after the random run");

  /* ---------- 5. slices, with changes landing mid-build ---------- */
  process.env.RN_VIEW_SLICE_MS = "0.0001";
  let raced = 0;
  let same = 0;
  const other: string[] = [];
  for (let i = 0; i < 12; i++) {
    const who = toks[i % toks.length];
    const before = t.viewVersion();
    const want = JSON.stringify(await t.buildView(who, { fresh: true }));
    // The build begins on this state; a change lands while it gives the thread away.
    const p = t.buildView(who);
    const q = i % 2 ? saveAbout([rnd(N)], 100 + i) : tried(toks[(i + 1) % toks.length], { type: "follow", companyId: pub(`c_p${rnd(N)}`), on: i % 4 < 2 });
    const [v] = await Promise.all([p, q]);
    if (v.version === before && t.viewVersion() !== before) raced++;
    if (v.version !== before || JSON.stringify(v) === want) same++;
    else other.push(`${who} at ${i}: ${apart(v, JSON.parse(want))}`);
  }
  check("a build that a change lands in the middle of answers for the state it began on, whole", same === 12 && raced >= 6, { same, raced, other });
  await parity("in slices");
  delete process.env.RN_VIEW_SLICE_MS;

  /* ---------- 6b. the clock moved between a kept table and the one built whole ---------- */
  {
    const SEC = 1000;
    const next = (ms: number) => Math.ceil(now() / ms) * ms;
    /** Built from kept records, then the clock moved to `to`, then asked for again and built whole at that same moment. */
    const across = async (from: number, to: number) => {
      still = from;
      await saveAbout([5], from);
      for (const tok of toks) await t.buildView(tok);
      const kept = new Map<string, unknown>();
      const frozen: string[] = [];
      for (const tok of toks) {
        kept.set(tok, JSON.parse(JSON.stringify(await t.buildView(tok))));
        for (const f of t.differsAt(kept.get(tok), JSON.parse(JSON.stringify(await t.buildView(tok, { fresh: true }))))) frozen.push(`${tok} ${f}`);
      }
      still = to;
      const later: string[] = [];
      const records = new Set<string>();
      for (const tok of toks) {
        const whole = JSON.parse(JSON.stringify(await t.buildView(tok, { fresh: true })));
        for (const f of t.differsAt(JSON.parse(JSON.stringify(await t.buildView(tok))), whole)) (/^companies\.#\./.test(f) ? records.add(f.slice(12)) : later.push(`${tok} ${f}`));
      }
      return { frozen, later, records: [...records].sort() };
    };
    const cuts: [string, number][] = [["a minute", next(60 * SEC) + 60 * SEC], ["an hour", next(3600 * SEC)], ["midnight", next(DAY)]];
    // A team page that could not be read, long enough ago that it stops counting a minute after each cut, so a kept record has something of the clock's in it.
    const { KNOWN_DAYS } = await import("../lib/leaders/types.ts");
    const seen = new Set<string>();
    for (const [what, cut] of cuts) {
      still = cut - 2 * SEC;
      const teamAt = new Date(cut + SEC - KNOWN_DAYS * DAY).toISOString();
      await mutate((s) => void (((s.leaders ??= {}) as Record<string, unknown>).c_p12 = { status: "none", checkedAt: teamAt, readAt: teamAt, ok: true, v: 99, functions: {}, why: "no leaders found", teamMiss: { at: teamAt, why: "cut short", url: "https://partsco12.example/team" } }));
      const r = await across(cut - SEC, cut + 2 * SEC);
      check(`with the clock held still just before ${what} turns, every viewer's kept table is the one built whole`, !r.frozen.length, r.frozen);
      check(`and just after, all but a record's fields of the clock`, !r.later.length && r.records.every((f) => t.clockField(f)), r);
      for (const f of r.records) seen.add(f);
    }
    check("a field of the clock was there to differ (a team page's age)", seen.size > 0, [...seen]);
    // What the clock ends: the trial, a paid plan, and the day's opens. The same state, the shared parts still in use.
    const at = next(3600 * SEC) + 600 * SEC;
    still = at - 60 * SEC;
    const bill = JSON.parse(JSON.stringify((await t.loadState() as unknown as { billing: unknown }).billing));
    await mutate((s) => {
      const m = (s.billing as { members: Record<string, Record<string, unknown>> }).members;
      const end = new Date(at).toISOString();
      m.m_tri = { ...m.m_tri, trialEndsAt: end };
      m.m_pro2 = { ...m.m_pro2, proUntil: end };
    });
    const locked = async (tok: string, fresh = false) => (await t.buildView(tok, { fresh })).companies.filter((c) => c.hidden && !c.shownName).length;
    const before = [await locked(TOK.tri), await locked(TOK.pro2)];
    const r = await across(at - 30 * SEC, at + 30 * SEC);
    const after = [await locked(TOK.tri), await locked(TOK.pro2)];
    check("a trial and a paid plan that end by the clock alone: the next table is Free's, with companies locked, as built whole", !r.frozen.length && !r.later.length && r.records.every((f) => t.clockField(f)) && before.every((n) => n === 0) && after.every((n) => n > 0), { ...r, before, after });
    await mutate((s) => void (s.billing = bill));
    still = null;
  }

  /* ---------- 6c. a kept table compared with one built now, now and then (keptCheck) ---------- */
  {
    const lines: string[] = [];
    const log = console.log;
    const settled = async () => {
      while (t.keptCheckStats().running) await new Promise((r) => setTimeout(r, 2));
    };
    const asked = async (n: number, tok?: string) => {
      console.log = (...a: unknown[]) => void lines.push(a.join(" "));
      try {
        for (let i = 0; i < n; i++) {
          const who = tok ?? toks[i % toks.length];
          await t.buildView(who, { sharedCodes: i % 2 === 0, asMember: i % 3 === 0 });
          await settled();
          await new Promise((r) => setTimeout(r, 1));
        }
      } finally {
        console.log = log;
      }
      return t.keptCheckStats();
    };
    const c0 = await asked(5);
    check("no comparison before its time", c0.checks === 0 && !lines.length, c0);
    process.env.RN_KEPT_CHECK_MS = "0.001";
    const c1 = await asked(42);
    check("every kind of member's kept records compared now and then: none differs, said as counts", c1.checks >= 40 && c1.records > 200 && c1.differ === 0 && lines.length >= 6 && lines.every((l) => /^kept table check: \d+ records in \d+ checks, 0 differed$/.test(l)), { ...c1, lines: lines.slice(0, 3) });
    // Kept records spoilt on purpose: a locked company named, a fact another member's, and one field of the clock.
    lines.length = 0;
    const free = await t.buildView(TOK.fre);
    const spoil = free.companies.filter((c) => c.hidden);
    const was = spoil.map((c) => [c.name, c.hidden] as const);
    for (const c of spoil) Object.assign(c, { name: "Secretly Named Works", hidden: false });
    const c2 = await asked(12, TOK.fre);
    spoil.forEach((c, i) => Object.assign(c, { name: was[i][0], hidden: was[i][1] }));
    check("a kept record that names a locked company is found, and said as no matter of the clock", c2.wrong > 0 && c2.fields.includes("hidden") && c2.fields.includes("name") && lines.some((l) => / differs? at .*\bhidden\b.* NOT THE CLOCK$/.test(l) || / differ at .*hidden.* NOT THE CLOCK$/.test(l)), { ...c2, lines: lines.slice(0, 2) });
    check("with a count and the fields' names alone: no company, member or value", lines.every((l) => /^kept table check: [\w ,.#]+$/.test(l) && !/Secretly|Partsco|parts@|c_p|m_/.test(l)), lines.slice(0, 3));
    process.env.RN_KEPT_CHECK_MS = "0";
    const c3 = await asked(5);
    check("and off with RN_KEPT_CHECK_MS=0", c3.checks === c2.checks);
    delete process.env.RN_KEPT_CHECK_MS;
    await parity("after the comparisons");
  }

  /* ---------- 7. the clock ---------- */
  for (const tok of toks) await t.buildView(tok);
  const k0 = viewerStats().builds;
  skew += t.SHARED_KEEP_MS + 1000;
  await saveAbout([1], 999);
  await t.buildView(TOK.adm);
  check("once a viewer's records are SHARED_KEEP_MS old, they are built whole", viewerStats().builds === k0 + 1, viewerStats().builds - k0);
  await parity("later on");

  // Only the last few viewers' records are kept (RN_VIEWER_PARTS): with none kept, every table is still right.
  process.env.RN_VIEWER_PARTS = "0";
  await act(TOK.pro, { type: "follow", companyId: pub("c_p9"), on: true });
  await parity("with no viewer's records kept");
  delete process.env.RN_VIEWER_PARTS;

  // No state keeps the one before it in memory: after many saves, each followed by every kind of table, only the last few are still held.
  {
    const v8 = await import("node:v8");
    const vm = await import("node:vm");
    v8.setFlagsFromString("--expose-gc");
    const gc = vm.runInNewContext("gc") as () => void;
    const refs: WeakRef<object>[] = [];
    for (let i = 0; i < 24; i++) {
      await act(TOK.fre, { type: "follow", companyId: pub(i % 2 ? "c_p3" : "c_p4"), on: i % 4 < 2 });
      refs.push(new WeakRef(await t.loadState()));
      for (const tok of [TOK.fre, TOK.pro, TOK.adm]) await t.buildView(tok);
    }
    await new Promise((r) => setTimeout(r, 50));
    gc();
    await new Promise((r) => setTimeout(r, 50));
    gc();
    const alive = refs.filter((r) => r.deref()).length;
    check("states that were replaced are let go (24 saves, at most 8 states still in memory)", alive >= 1 && alive <= 8, { alive });
  }

  // The answer's tag and the full view's text, made in slices: the same tag and the same text as in one piece.
  {
    const E = await import("../lib/viewEtag");
    const full = await t.buildView(TOK.adm);
    const text = JSON.stringify(full);
    const odd = `${text}"version":"v9"\u{1F600}\u{1F600}é"version":"v9"\u{1F600}x`;
    let same = (await E.etagOfSliced(text, full.version ?? "")) === E.etagOf(text, full.version ?? "");
    for (const step of [1, 2, 3, 7, 4096]) same &&= (await E.etagOfSliced(odd, "v9", step)) === E.etagOf(odd, "v9") && (await E.etagOfSliced(odd, "", step)) === E.etagOf(odd, "");
    check("the answer's tag made in slices is the tag made in one piece (cut anywhere, never inside a character)", same && E.etagOf(odd, "v9") !== E.etagOf(odd, ""));
    check("the full view written in slices is the text JSON.stringify gives", (await C.stringifySliced(full, 0.0001)) === text && text.length > 1000);
  }

  {
    // GET ?compact=2: the gzip put together from shared blocks is ?compact=1's bytes for every kind of member, and shares no block between different records.
    const { gunzipSync } = await import("node:zlib");
    const { packedViewGzip, blockStats } = await import("../lib/viewGzip.ts");
    const { packedViewBytes: whole } = await import("../lib/viewBytes.ts");
    const { unpackView } = await import("../lib/viewWire.ts");
    let same = 0;
    let read = 0;
    let n = 0;
    const tags = new Set<string>();
    for (const token of Object.values(TOK).slice(0, 8)) {
      const v = await t.buildView(token);
      if (!v.me) continue;
      n++;
      const z = await packedViewGzip(v);
      const b = await whole(v, () => {});
      if (gunzipSync(z.body).equals(b.body)) same++;
      tags.add(z.etag);
      if ((await packedViewGzip(v)).etag !== z.etag) same = -100;
      // As the page reads it, with the shared invite code swapped for the member's own.
      const c = await t.buildView(token, { sharedCodes: true });
      const got = unpackView(JSON.parse(gunzipSync((await packedViewGzip(c)).body).toString("utf8")));
      const want = unpackView(JSON.parse(b.body.toString("utf8")));
      if (JSON.stringify({ ...got, version: null }) === JSON.stringify({ ...want, version: null })) read++;
    }
    // A whole rebuild of the shared parts (every few minutes) keeps each record that reads the same, and with it its bytes and blocks.
    // Asked as every kind of member, and measured against the same table asked for twice with no rebuild between: a member's own companies
    // are built for each ask, and a block holding one is made again. How many blocks that is hangs on where the records' own hashes end
    // them, and the records hold dates counted from now: 4 in one run of many (2026-12-23), where a fixed limit of 3 stood.
    const ask = async (token: string) => {
      const v = await t.buildView(token, { sharedCodes: true });
      const was = blockStats().made;
      await packedViewGzip(v);
      return { recs: v.companies, made: blockStats().made - was };
    };
    const newIn = (a: unknown[], b: unknown[]) => ((had) => b.flatMap((c, i) => (had.has(c) ? [] : [i])).join())(new Set(a));
    const wrong = [];
    let asked = 0;
    // One member at a time, start to end: the last few blocks that begin with a record are kept, so another member's asks in between can push one out.
    for (const [who, token] of Object.entries(TOK)) {
      const a = await ask(token);
      const b = await ask(token);
      if (!b.recs.length) continue;
      const b0 = [t.sharedViewStats().builds, t.openViewStats().builds];
      await t.rebuildParts();
      const c = await ask(token);
      const own = newIn(a.recs, b.recs);
      const now = newIn(b.recs, c.recs);
      const built = t.sharedViewStats().builds > b0[0] && t.openViewStats().builds > b0[1];
      asked++;
      if (!built || now !== own || own.split(",").length >= b.recs.length || c.made > b.made) wrong.push({ who, built, ownWas: own, own: now, madeWas: b.made, made: c.made });
    }
    check("the shared parts built whole again: every record but a member's own companies is the one kept, and no more blocks are made than with no rebuild", asked >= 6 && !wrong.length, { asked, wrong });
    const st = blockStats();
    {
      // The same with zstd frames, where this Node has it: several frames, read as one.
      const zl = (await import("node:zlib")) as unknown as { zstdDecompressSync?: (b: Uint8Array) => Buffer };
      const { codecFor } = await import("../lib/viewGzip.ts");
      if (zl.zstdDecompressSync) {
        const v1 = await t.buildView(Object.values(TOK)[0], { sharedCodes: true });
        const z = (await packedViewGzip(v1, "zstd")).body;
        const g = gunzipSync((await packedViewGzip(v1)).body);
        // Node reads one frame at a time: each is read apart here (Chromium's reading of the whole is checked in the page suites).
        const frames: Buffer[] = [];
        const all = Buffer.from(z);
        for (let i = 0; i < all.length; ) {
          let n = all.indexOf(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), i + 4);
          if (n < 0) n = all.length;
          frames.push(zl.zstdDecompressSync(all.subarray(i, n)));
          i = n;
        }
        check("as zstd frames: the same bytes when read, from several frames", Buffer.concat(frames).equals(g) && frames.length > 2, { frames: frames.length });
        check(
          "zstd for Chromium's browsers alone, gzip for every other",
          codecFor("gzip, deflate, br, zstd", '"Chromium";v="140", "Google Chrome";v="140"') === "zstd" && codecFor("gzip, deflate, br, zstd", null) === "gzip" && codecFor("gzip, br, zstd;q=0", '"Chromium";v="140"') === "gzip" && codecFor("gzip, br", '"Chromium";v="99"') === "gzip" && codecFor("br", null) === null,
        );
      }
    }
    check(`the stitched gzip is the same bytes as the table written whole, for ${n} members`, n >= 4 && same === n, same);
    check("and read by the page it is the same table, each invite link with the member's own code", read === n, read);
    check("its tag tells members' tables apart, and blocks were found again", tags.size === n && st.reused > 0, { tags: tags.size, ...st });
  }

{
  // One member's trial opens and finds, and what the jobs count for Crystal Ball, leave the shared parts as they are, and every table right.
  const when = new Date().toISOString();
  const lay = (k: string, add: Record<string, unknown>) => mutate((s) => void (s[k] = { ...((s[k] as object) ?? {}), ...add }));
  await parity("before the opens and finds");
  const s0 = t.sharedViewStats();
  const o0 = t.openViewStats();
  const cases: [string, () => Promise<unknown>][] = [
    ["a company opened in the trial", () => lay("planOpens", { m_tri: { c_p31: when, c_p32: when } })],
    ["an email found by a member on Pro", () => lay("finds", { m_pro: { p_p33: { at: when, email: "found33@example.com" } } })],
    ["and one found by an admin", () => lay("finds", { m_adm: { p_p34: { at: when, email: "found34@example.com" } } })],
    ["the trial's opens taken back", () => mutate((s) => void (s.planOpens = {}))],
    ["the jobs' size bands", () => lay("headcount", { c_p35: [{ band: "11–50", at: when }, { band: "51–200", at: when }] })],
    ["the jobs' sales team", () => lay("salesBuild", { c_p35: { n: 3, at: when, hist: [] } })],
    ["the jobs' team", () => lay("teamBuild", { c_p35: { Sales: { n: 3, at: when, hist: [] } } })],
  ];
  for (const [name, f] of cases) {
    await f();
    await parity(`after ${name}`);
  }
  // The finder ran at one of a person's two companies: an admin's kept records show it at both, as their table built whole does.
  const twoAt = async (co: string, asMember = false) =>
    (await t.buildView(TOK.adm, { asMember })).companies.find((c) => c.id === pub(co))!.engagements.flatMap((e) => e.people).some((p) => p.cells.email?.s === "value");
  check("an admin sees neither record's email before the finder ran", !(await twoAt("c_p22")) && !(await twoAt("c_p26")));
  await lay("finds", { m_adm: { p_own_e_p22: { at: when, email: "two@twoseats.example" } } });
  check("and at both companies once it ran at one", (await twoAt("c_p22")) && (await twoAt("c_p26")));
  await parity("after an email found at one of a person's two companies");
  // Seen as a member, a locked company never shows an email found elsewhere (scripts/test-whosees.mts asks it of everyone).
  check("seen as a member, the locked company shows no email", (await t.buildView(TOK.adm, { asMember: true })).companies.find((c) => c.id === pub("c_p26"))!.hidden && !(await twoAt("c_p26", true)));
  await mutate((s) => void (s.finds = {}));
  await parity("with the finds taken back");
  check("and none of them had a shared part built whole again", t.sharedViewStats().builds === s0.builds && t.openViewStats().builds === o0.builds, [s0, t.sharedViewStats(), o0, t.openViewStats()]);
}

{
  // A kept table that is still the same table (lib/table.ts tableHolds): served as it is after a commit that cannot change it.
  type S = Record<string, unknown>;
  const mutate = (f: (s: S) => void) => t.tableInternals.mutate(f as never);
  const obj = (s: S, k: string) => ((s[k] as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;
  const [tokA, tokB] = Object.values(TOK);
  const A = (await t.memberForToken(tokA))!.id;
  const B = (await t.memberForToken(tokB))!.id;
  const [co] = [...t.tableInternals.graph(await t.loadSeed(), await t.loadState()).companies.keys()];
  const text = async () => JSON.stringify({ ...(await t.buildView(tokA)), version: null });
  const at = new Date().toISOString();
  // The pages kept by the same rule (lib/readShare.ts, the "page" line): Home, Today and Crystal Ball, at one moment.
  const { todayView } = await import("../lib/today.ts");
  const { crystalPage } = await import("../lib/movesView.ts");
  const { forgetDayRows } = await import("../lib/radar/index.ts");
  const pages = async () => {
    forgetDayRows();
    return JSON.stringify([await todayView(tokA), await crystalPage(tokA, null, "30d")], (k, v) => (k === "version" ? null : v));
  };
  const choose = (s: S, who: string, x: Record<string, unknown>) => {
    const p = obj(s, "profiles") as Record<string, Record<string, unknown>>;
    s.profiles = { ...p, [who]: { ...(p[who] ?? {}), ...x } };
  };
  const quiet: [string, (s: S) => void][] = [
    ["somebody else's follow", (s) => void (s.follows = { ...obj(s, "follows"), [B]: [co] })],
    ["somebody else's visit", (s) => void (s.visitDays = { ...obj(s, "visitDays"), [B]: { n: 9, last: at.slice(0, 10) } })],
    ["somebody else's inbox", (s) => void (s.inbox = { ...obj(s, "inbox"), [B]: [] })],
    ["a job's own notes", (s) => void (s.schedule = { ...obj(s, "schedule"), zz: at })],
  ];
  for (const [name, f] of quiet) {
    await pages();
    const was = await text();
    const page = await pages();
    const v = t.stateVersion();
    await mutate(f);
    check(`after ${name} a kept table holds, and it is the table built anew`, t.stateVersion() > v && t.tableHolds(A, v) && (await text()) === was);
    check(`and so are Home, Today and Crystal Ball`, page.length > 200 && (await pages()) === page);
  }
  // Dec 30, 2026: a check mark in Settings had everyone's table worked out again, and its own answer waited for that.
  {
    const P2 = (await t.memberForToken(TOK.pro2))!.id;
    const theirs = async () => JSON.stringify({ ...(await t.buildView(TOK.pro2, { fresh: true })), version: null });
    for (const [name, x] of [["email check mark", { radarEmail: "weekly", digestOff: true }], ["saved and hidden cards", { ui3Saved: [co], ui3Hidden: [co] }]] as const) {
      const was = await theirs();
      const v = t.stateVersion();
      await mutate((s) => choose(s, B, x));
      check(`after somebody else's ${name} a kept table holds, and it is the table built anew`, t.stateVersion() > v && t.tableHolds(P2, v) && (await theirs()) === was);
      check("an admin's does not: it counts them", !t.tableHolds(A, v));
      await parity(`after somebody else's ${name}`, Object.values(TOK));
    }
  }
  {
    // A visit by someone who has been here (lib/table.ts sameVisitors): every table, whole, is the one before, the visitor's own too.
    const later = new Date(Date.now() + 5000).toISOString();
    const visit = (who: string) => (s: S) => {
      s.seen = { ...obj(s, "seen"), [who]: later };
      s.ips = { ...obj(s, "ips"), [who]: ["aaaa000011112222"] };
      s.visitDays = { ...obj(s, "visitDays"), [who]: { n: 12, last: later.slice(0, 10) } };
    };
    const members = [tokB, TOK.pro2, TOK.fre, TOK.hol];
    const all = async () => JSON.stringify(await Promise.all(members.map(async (k) => ({ ...(await t.buildView(k, { fresh: true })), version: null }))));
    const was = await all();
    for (const [name, who] of [["somebody else's", B], ["the member's own", A]] as const) {
      const v = t.stateVersion();
      await mutate(visit(who));
      check(`after ${name} visit again a kept table holds`, t.stateVersion() > v && t.tableHolds(A, v));
      check(`and every member's table built whole is the one before it`, (await all()) === was);
      await parity(`after ${name} visit again`, Object.values(TOK));
    }
    const v = t.stateVersion();
    await mutate((s) => void (s.seen = { ...obj(s, "seen"), m_never: later }));
    check("after somebody's first visit it does not", t.stateVersion() > v && !t.tableHolds(A, v));
    const v2 = t.stateVersion();
    await mutate((s) => void (s.ips = { ...obj(s, "ips"), m_never2: ["bbbb000011112222"] }));
    check("nor after a first network with no visit on file", !t.tableHolds(A, v2));
    const v3 = t.stateVersion();
    await mutate((s) => void (s.seen = Object.fromEntries(Object.entries(obj(s, "seen")).filter(([k]) => k !== "m_never"))));
    check("nor after a visit is taken off file", !t.tableHolds(A, v3));
    const v4 = t.stateVersion();
    await mutate((s) => (visit(B)(s), void (s.values = { ...obj(s, "values"), [`${co}.employees`]: { value: "51–200", by: B, at: later, status: "live" } })));
    check("nor after a visit saved together with a fact", !t.tableHolds(A, v4));
  }
  const loud: [string, (s: S) => void][] = [
    ["the member's own follow", (s) => void (s.follows = { ...obj(s, "follows"), [A]: [co] })],
    ["the member's own inbox", (s) => void (s.inbox = { ...obj(s, "inbox"), [A]: [] })],
    ["a fact", (s) => void (s.values = { ...obj(s, "values"), [`${co}.industry`]: { value: "Fintech", by: B, at, status: "live" } })],
    ["somebody else's plan", (s) => void (s.billing = { ...obj(s, "billing"), zz: at })],
    ["an account closed", (s) => void (s.closures = { ...obj(s, "closures"), [B]: { at } })],
    ["a part nobody named", (s) => void (s.zzFresh = { at })],
    ["the member's own email check mark", (s) => choose(s, A, { radarEmail: "weekly" })],
    ["somebody else showing or hiding what they pass on", (s) => choose(s, B, { leadsOff: true, sightShare: true })],
    ["somebody else's name hidden", (s) => choose(s, B, { nameHidden: true })],
    ["somebody else's check mark saved with a hidden name", (s) => choose(s, B, { digestOff: false, nameHidden: false })],
    ["workflows (not kept by member)", (s) => void (s.workflows = { ...obj(s, "workflows"), zz: at })],
  ];
  for (const [name, f] of loud) {
    const v = t.stateVersion();
    await mutate(f);
    check(`after ${name} it does not`, t.stateVersion() > v && !t.tableHolds(A, v));
  }
  await mutate((s) => {
    s.closures = Object.fromEntries(Object.entries(obj(s, "closures")).filter(([k]) => k !== B));
  });
}

  // What a member sets for themselves alone (lib/table.ts OWN_CHOICES): nothing worked out for everyone reads it, so a check mark never has it worked out again.
  {
    const src = readFileSync(new URL("../lib/table.ts", import.meta.url), "utf8");
    const keys = t.choiceKeys();
    check("the choices that keep everyone's tables are the ones looked at", keys.length === 18 && keys.includes("evBegun") && keys.includes("radarEmail") && keys.includes("digestOff") && !keys.includes("nameHidden") && !keys.includes("fractionals") && !keys.includes("function"), keys);
    check("and a save that changes only those is told apart from any other", src.includes('k === "profiles" && ownChoices(a, b, EITHER_CHOICE)'));
  }

  // Each member's own companies, read from the passes done once for the state, are the ones found member by member.
  const oc = await t.ownCheck();
  check("every member's own companies are the same read from the state's one pass as found for them alone", oc.members >= 6 && oc.differ.length === 0 && oc.builds > 0, oc);

  // The parts of the state a save may change without the shared records being built again. Building Nobody's table
  // reads these of them, each only by the viewer's own id (Nobody has nothing there). A new name here means a new
  // read of a passed-over part: look at it before adding it to the list. "grow": Day 1 counts the member's own invites (lib/day1.ts listInvites, 2026-12-19). "integrations": step 4 reads the member's own Slack (lib/table.ts startedOf, Dec 21, 2026). "finds": an email the member's own finder found (cellOf). "aiDrafts", "workflowAi", "auditAi", "evidenceAi", "messageAi", "money": what they let Merlin send to Anthropic, for their own Settings (lib/policy/yeses.ts yesesOf, Dec 28, 2026). "proof": whether someone wrote from the member's own public pages (Me.pageLeads).
  const byOwnId = new Set(["aiDrafts", "workflowAi", "aiUsage", "auditAi", "benchRates", "billing", "clayFound", "integrations", "connector", "conversations", "documents", "evidence", "evidenceAi", "finds", "fixes", "follows", "grow", "held", "inviteJoins", "ledger", "messageAi", "money", "moves", "network", "paths", "peers", "personDrafts", "pipeline", "proof", "proposals", "seatInvites", "unlocks", "voice"]);
  {
    const quiet = new Set(t.quietParts());
    const { passes: ps, tables } = await t.quietReads();
    const bad = ps.filter((k) => quiet.has(k) || k === "*");
    check(`what a quiet write hands on reads none of the quiet parts (${ps.length} read)`, ps.length > 12 && !bad.length, bad);
    check("the parts that make no one's kept answer old are all quiet ones", t.silentParts().length > 5 && t.silentParts().every((k) => quiet.has(k)), t.silentParts());
    const own = tables.filter((k) => (quiet.has(k) && !byOwnId.has(k)) || k === "*");
    check("and the shared tables read them by the viewer's own id alone", tables.length > 10 && !own.length, own);
  }
  const reads = await t.nobodyReads();
  const blind = new Set(t.nobodyBlind());
  const odd = reads.filter((k) => blind.has(k) && !byOwnId.has(k));
  check("building Nobody's table reads no passed-over part of the state but the ones known to be read by the viewer's own id", reads.length > 10 && !reads.includes("*") && odd.length === 0, { odd, reads: reads.length });
}

try {
  await main();
} catch (e) {
  failures++;
  console.log("FAIL threw:", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
