/**
 * What stays in Your pipeline when what Merlin read from Google goes (lib/pipeline.ts forgetGoogle, lib/google/index.ts
 * forgetIn): "Your pipeline keeps your deals without the names that came from Google."
 *
 *   npx tsx scripts/test-google-deals.mts      exits 1 on any failure
 *
 * No server and no network: lib/table.ts runs in process on a made-up seed in a temporary data folder, removed at the end.
 * Every person and company is made up. Four members have the same deals and each loses Google one way: Disconnect and delete
 * everything, Drop Gmail, Gmail's access removed at Google, the whole account's access removed (29 days: nothing, 31: gone).
 *
 * Covered, through the app's own actions, the read that moves deals and the deletion itself:
 *   - a deal the member added stays whole after one email Merlin saw in Gmail: its price, the seat pitched, or nothing typed;
 *   - a deal Gmail opened stays once the member did anything to it by hand (each thing a deal's card, Home or the connector can
 *     do), and still does when Gmail moved it on afterwards;
 *   - who the deal is with, and who was asked for an intro, stays when the member has them from elsewhere too: on their
 *     proposal, on the company's record as they see it, added there by them, in their own file, in any script, marked as from
 *     Google or not; Google's mark goes, and the title that came with it;
 *   - nobody the member knew from Google alone is named anywhere in what is left, marked as from Google or not;
 *   - a deal Gmail opened that nobody touched goes whole, whatever Gmail, the calendar and silence did to it since;
 *   - an email made without the member's Google (lib/cadence/own.ts) reads as before;
 *   - the log says how many deals this keeps;
 *   - a contact from Google they set aside goes;
 *   - the bell loses its lines about someone only Google knew, by their whole name, and nothing about members (forgetKnown).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Entry = import("../lib/pipeline").PipelineEntry;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-google-deals-"));

/* ---------- the deals ---------- */
interface At { token: string; me: string; co: string; deal: () => Promise<Entry | undefined> }
interface Case {
  key: string;
  what: string;
  company: string;
  /** Who made the deal. Gmail opens one by itself at a Crystal Ball company after a first email out. */
  by: "member" | "gmail";
  /** Before the email, for a deal the member makes. */
  make?: (x: At) => Promise<unknown>;
  /** What the member does to it once the email is in. */
  then?: (x: At) => Promise<unknown>;
  /** What else the reads have: an email back, then a meeting booked ahead. */
  back?: boolean;
  meets?: boolean;
  /** Who the email went to, when the member has them from somewhere else too. */
  person?: (me: string) => string;
  /** What must still be there, besides the deal as it was. */
  stays?: (e: Entry, me: string) => boolean;
  goes?: true;
}

const members = [
  { id: "mem_all", way: "Disconnect" },
  { id: "mem_drop", way: "Drop Gmail" },
  { id: "mem_gm30", way: "Gmail's access removed" },
  { id: "mem_g30", way: "Google's access removed" },
].map((m) => ({ ...m, name: `${m.id.slice(4)} Member`, email: `${m.id.slice(4)}@member.example`, title: "Fractional VP Sales", token: `tok-${m.id.slice(4)}-deals` }));

/** Someone each member has from somewhere other than Google too. */
const THEIRS: Record<string, string> = { mem_all: "Vera Tran", mem_drop: "Marcus Bell", mem_gm30: "Renee Oduya", mem_g30: "Dana Whitfield" };
const theirs = (me: string) => THEIRS[me];
/** Two people with names in another script: every member has the first in their own file, and Google alone has the second. */
const FILED = "Мария Пример";
const UNFILED = "Ольга Приклад";

let CASES: Case[] = [];
/** The person Gmail saw the email go to at a deal's company. */
const guest = (c: Case, me = "") => c.person?.(me) ?? `Guest${CASES.indexOf(c)} Fromgoogle`;

async function main() {
  // Every action is the one the page sends; the few that have no page of their own here are said where they are.
  let act: (token: string, a: Record<string, unknown>) => Promise<unknown> = async () => {};
  let change: (f: (s: Any) => void) => Promise<unknown> = async () => {};
  let P: typeof import("../lib/pipeline");
  const pubOf = { f: (id: string) => id };
  const by = (type: string, more: Record<string, unknown> = {}) => async (x: At) => act(x.token, { type, id: (await x.deal())?.id, ...more });
  const add = (more: Record<string, unknown> = {}) => (x: At) => act(x.token, { type: "pipeline.deal", companyId: pubOf.f(x.co), ...more });

  CASES = [
    { key: "price", what: "a deal added by hand at $9,000 a month", company: "Alderbrook Labs", by: "member", make: add({ value: 9000 }), stays: (e) => e.value?.amount === 9000 },
    { key: "pitch", what: "a deal added by hand with the seat pitched", company: "Birchwell Software", by: "member", make: add({ pitch: "Fractional VP Sales" }), stays: (e) => e.pitch === "Fractional VP Sales" },
    { key: "bare", what: "a deal added by hand with nothing typed", company: "Coppervale Health", by: "member", make: add() },
    { key: "list", what: "a company added from a list", company: "Dunmere Freight", by: "member", make: (x) => act(x.token, { type: "pipeline.add", companyIds: [pubOf.f(x.co)] }) },
    {
      key: "typed", what: "a deal added by hand, its one email and a proposal to someone the member typed there", company: "Harborline Data", by: "member", person: theirs, make: add({ value: 7000 }),
      // The proposal's own page is another suite's: this is what sending it stores, and the hook it runs.
      then: (x) => change((s) => {
        const at = new Date().toISOString();
        const signer = { name: theirs(x.me), email: "signer@c-typed.example", title: "CEO" };
        (s.proposals ??= []).push({ id: `prp_${x.me}`, memberId: x.me, companyId: x.co, companyPub: pubOf.f(x.co), companyName: "Harborline Data", templateId: null, title: "Proposal", blocks: [], fields: {}, sources: {}, notes: [], signerOnCall: null, signer, version: 1, createdAt: at, updatedAt: at, sends: [] });
        hookOf.f(s, x.me, x.co, "proposal_sent", at);
      }),
      stays: (e, me) => e.to.name === theirs(me) && e.to.role === "CEO" && e.stage === "proposal",
    },
    {
      key: "added", what: "a deal with someone the member added to the company, written to from there", company: "Juniper Field", by: "member", person: theirs, make: add(),
      then: async (x) => {
        await act(x.token, { type: "addPerson", companyId: pubOf.f(x.co), person: { name: theirs(x.me), title: "COO" } });
        await act(x.token, { type: "pipeline.move", id: (await x.deal())?.id, stage: "reach" });
        await act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "record", channel: "email", to: { name: theirs(x.me), role: "COO" } });
      },
      stays: (e, me) => e.to.name === theirs(me) && e.to.role === "COO",
    },
    {
      key: "record", what: "a deal with someone on the company's record, written to from there", company: "Redwood Clinics", by: "member", person: () => "Lin Okafor", make: add(),
      then: async (x) => {
        await act(x.token, { type: "pipeline.move", id: (await x.deal())?.id, stage: "reach" });
        await act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "record", channel: "email", to: { name: "Lin Okafor", role: "CEO" } });
      },
      stays: (e) => e.to.name === "Lin Okafor" && e.to.role === "CEO",
    },
    {
      // Their network's page names a Google contact without the mark. The company has them on its record, still locked to the member.
      key: "unmarked", what: "a deal with a Google contact who carries no mark: the deal stays, the name goes", company: "Silverpine Media", by: "member", make: add({ value: 3000 }),
      then: async (x) => {
        await act(x.token, { type: "pipeline.move", id: (await x.deal())?.id, stage: "reach" });
        await act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "network", channel: "email", to: { name: guest(CASES.find((c) => c.key === "unmarked")!), role: "Buyer" } });
      },
      stays: (e) => !e.to.name && !e.to.role && e.value?.amount === 3000,
    },
    {
      key: "both", what: "a deal with someone in the member's own file, picked from their Google contacts: the name stays, Google's title goes", company: "Ironwood Dental", by: "member", person: theirs, make: add({ value: 2000 }),
      then: async (x) => {
        await act(x.token, { type: "pipeline.move", id: (await x.deal())?.id, stage: "reach" });
        await act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "network", channel: "email", to: { name: theirs(x.me), role: "Titled Fromgoogle", google: true } });
      },
      stays: (e, me) => e.to.name === theirs(me) && !e.to.role && !e.to.google,
    },
    {
      key: "script", what: "a deal with a Google contact whose name is in another script, without the mark: the name goes", company: "Lanternfish Games", by: "member", person: () => UNFILED, make: add({ value: 2500 }),
      then: async (x) => {
        await act(x.token, { type: "pipeline.move", id: (await x.deal())?.id, stage: "reach" });
        await act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "network", channel: "email", to: { name: UNFILED } });
      },
      stays: (e) => !e.to.name,
    },
    { key: "script2", what: "one with someone in the member's own file, in another script", company: "Marlowe Transit", by: "gmail", person: () => FILED, then: by("pipeline.value", { value: 1500 }), stays: (e) => e.to.name === FILED && !e.to.google },
    { key: "again", what: "one the member adds again by hand, at $9,000 a month", company: "Netherfield Paper", by: "gmail", then: add({ value: 9000 }), stays: (e) => e.value?.amount === 9000 && e.stage === "sent" },
    { key: "value", what: "a price typed on a deal Gmail opened", company: "Kestrel Bio", by: "gmail", then: by("pipeline.value", { value: "9k" }), stays: (e) => e.value?.amount === 9000 },
    { key: "seat", what: "a seat pitched on one", company: "Larkfield Energy", by: "gmail", then: by("pipeline.value", { pitch: "Fractional CRO" }), stays: (e) => e.pitch === "Fractional CRO" },
    { key: "off", what: "a price typed and taken off again", company: "Millbrook AI", by: "gmail", then: async (x) => (await by("pipeline.value", { value: 4000 })(x), await by("pipeline.value", { value: null })(x)) },
    { key: "moved", what: "one moved to Meeting by hand", company: "Norwood Dental", by: "gmail", then: by("pipeline.move", { stage: "meeting" }), stays: (e) => e.stage === "meeting" },
    { key: "won", what: "one moved to Won by hand, without terms", company: "Pinecrest Labs", by: "gmail", then: by("pipeline.move", { stage: "won" }), stays: (e) => e.stage === "won" && !e.won },
    { key: "lost", what: "one marked Lost", company: "Quillback Systems", by: "gmail", then: by("pipeline.close", { stage: "lost" }), stays: (e) => e.stage === "lost" },
    { key: "notnow", what: "one marked Not now", company: "Ostrander Freight", by: "gmail", then: by("pipeline.close", { stage: "notnow" }), stays: (e) => e.stage === "notnow" },
    { key: "snoozed", what: "one with its follow-up moved", company: "Mosswood Supply", by: "gmail", then: by("pipeline.snooze") },
    { key: "hidden", what: "one with its reminder hidden", company: "Wrenfield Analytics", by: "gmail", then: async (x) => act(x.token, { type: "pipeline.hideLate", ids: [(await x.deal())?.id] }), stays: (e) => !!e.lateOff },
    { key: "reopened", what: "one closed and opened again", company: "Saltmarsh Energy", by: "gmail", then: async (x) => (await by("pipeline.close", { stage: "lost" })(x), await by("pipeline.reopen")(x)), stays: (e) => e.stage === "sent" },
    { key: "notreply", what: "one where the member said that wasn't a reply", company: "Tallgrass Analytics", by: "gmail", back: true, then: by("pipeline.correct"), stays: (e) => e.stage === "sent" },
    { key: "followed", what: "one with a follow-up marked", company: "Outerbank Tools", by: "gmail", then: by("pipeline.followed"), stays: (e) => e.follow === 1 },
    { key: "note", what: "one with a note", company: "Corvid Health", by: "gmail", then: by("pipeline.note", { text: "Asked for two references." }), stays: (e) => e.notes[0]?.text === "Asked for two references." },
    { key: "answered", what: "one whose question on Home the member answered", company: "Oakhollow Labs", by: "gmail", then: async (x) => x.deal().then((e) => act(x.token, { type: "pipeline.hideRow", key: `reply:${e!.id}|${e!.lastOut}` })) },
    // Each member has the first in their own LinkedIn file, and the second from Gmail alone.
    { key: "intro", what: "one with an intro asked of someone in the member's own file", company: "Dune Analytics", by: "gmail", person: theirs, then: (x) => act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "network", intro: true, to: { name: theirs(x.me) } }), stays: (e) => !!e.introId },
    { key: "intro2", what: "one with an intro asked of a Google contact", company: "Thornbury Foods", by: "gmail", then: (x) => act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "network", intro: true, to: { name: guest(CASES.find((c) => c.key === "intro2")!) } }), stays: (e) => !!e.introId },
    { key: "intro3", what: "one with an intro asked of someone in the member's own file, picked from their Google contacts", company: "Osprey Hill Farms", by: "gmail", person: theirs, then: (x) => act(x.token, { type: "pipeline.sent", companyId: pubOf.f(x.co), from: "network", intro: true, to: { name: theirs(x.me), role: "Titled Fromgoogle", google: true } }), stays: (e) => !!e.introId },
    // A way in chosen and a lead a peer passed: the pipeline's own part of each.
    { key: "route", what: "one with a way in chosen", company: "Copperleaf Kitchens", by: "gmail", then: (x) => change((s) => P.routeEntry(s.pipeline[x.me], { id: "pl_no", companyId: x.co, channel: "email", source: "record", nowMs: Date.now() })), stays: (e) => !!e.route },
    { key: "lead", what: "one a peer passed a lead for", company: "Bluefin Foods", by: "gmail", then: (x) => change((s) => P.openLead(s.pipeline[x.me], { id: "pl_no", companyId: x.co, nowMs: Date.now(), lead: { passId: "ps_1", by: "mem_peer" } })), stays: (e) => !!e.lead },
    // A person changed on the deal itself: a mark or a title set by hand, stored on the deal with no line in its log.
    { key: "decides", what: "one whose person the member marked as the one who decides", company: "Stonecrop Tools", by: "gmail", then: (x) => change((s) => ((e) => ((e.to.decides = true), (e.updatedAt = new Date().toISOString())))(s.pipeline[x.me].entries.find((e: Entry) => e.companyId === x.co))) },
    { key: "title", what: "one whose person the member gave another title", company: "Fernhill Works", by: "gmail", then: (x) => change((s) => ((e) => ((e.to.role = "Head of Operations"), (e.updatedAt = new Date().toISOString())))(s.pipeline[x.me].entries.find((e: Entry) => e.companyId === x.co))) },
    { key: "u_sent", what: "at Sent", company: "Amberlea Motors", by: "gmail", goes: true },
    { key: "u_replied", what: "at Replied", company: "Bracken Hill Foods", by: "gmail", back: true, goes: true },
    { key: "u_meeting", what: "at Meeting, from the calendar", company: "Cinderford Games", by: "gmail", meets: true, goes: true },
  ];
  const id = (c: Case) => `c_${c.key}`;

  /* ---------- the world ---------- */
  const co = (c: Case) => ({ id: id(c), fields: { name: c.company, website: `${id(c).replace(/_/g, "-")}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
  const seat = (c: Case) => ({ id: `e_${c.key}`, companyId: id(c), verified: false, fields: { type: "Fractional", status: "Active", end: "Ongoing", start: "2026-01", source: "Member success story", role: "Fractional CMO", function: "Marketing" } });
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(-60 * DAY),
      members: members.map(({ way: _way, ...m }) => m), // eslint-disable-line @typescript-eslint/no-unused-vars
      companies: CASES.map(co),
      engagements: CASES.map(seat),
      contacts: [
        { id: "p_record", companyId: "c_record", engagementId: null, fields: { name: "Lin Okafor", title: "CEO" } },
        { id: "p_locked", companyId: "c_unmarked", engagementId: null, fields: { name: guest(CASES.find((c) => c.key === "unmarked")!), title: "Buyer" } },
      ],
    }),
  );
  /** One kept Crystal Ball row (lib/radar/types.ts RadarSentRow). */
  const row = (m: string, c: string) => ({ k: `t:${m}:${c}`, c, kind: "adjacent", l: "Hired a fractional CMO 2 months ago", b: "High", w: "Sales usually follows" });
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      values: {},
      // Each company is open to each member, and the person at one of them.
      unlocks: Object.fromEntries([...CASES.map((c) => `${id(c)}.identity`), "p_record.name", "p_record.title"].map((k) => [k, members.map((m) => m.id)])),
      paths: Object.fromEntries(members.map((m) => [m.id, { linkedin: { at: iso(-9 * DAY), kept: 1, read: 1, rows: [{ f: theirs(m.id).split(" ")[0], l: theirs(m.id).split(" ")[1], c: "Elsewhere Example", t: "Founder" }, { f: FILED.split(" ")[0], l: FILED.split(" ")[1], c: "Elsewhere Example", t: "Founder" }] }, away: ["g:guest0@c-price.example", "l:someone|elsewhere"] }])),
      seen: Object.fromEntries(members.map((m) => [m.id, iso(-HOUR)])),
      profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", onboarded: true, icp: { industries: [], employees: [], revenue: [], countries: [] } }])),
      radar: {
        lastRunAt: null,
        lastRunDay: null,
        // Two days' lists: one holds 25 at most.
        members: Object.fromEntries(members.map((m) => [m.id, { sent: {}, days: Object.fromEntries([0, 1].map((d) => [iso(-d * DAY).slice(0, 10), CASES.filter((c, i) => c.by === "gmail" && i % 2 === d).map((c) => row(m.id, id(c)))])) }])),
        stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 },
      },
    }),
  );
  Object.assign(process.env, {
    RN_DATA_DIR: dir,
    RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
    RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
    RN_ID_SECRET: "test-id-secret-not-real",
    RN_STARTER_CREDITS: "25",
    RN_PUBLIC_URL: "https://post.example.com",
    RN_LOGO_LOOKUP: "off",
    RN_SCAN_TEST: "1",
    RN_GOOGLE: "1",
    GOOGLE_CLIENT_ID: "client-test.apps.example",
    GOOGLE_CLIENT_SECRET: "secret-test",
    RN_GOOGLE_GMAIL: "1",
    RN_GOOGLE_GMAIL_TESTERS: members.map((m) => m.email).join(","),
  });
  for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "GOOGLE_GMAIL_CLIENT_ID", "GOOGLE_GMAIL_CLIENT_SECRET", "RN_DIGEST", "RN_ADMIN_EMAILS"]) delete process.env[k];

  P = await import("../lib/pipeline");
  const T = await import("../lib/table");
  const G = await import("../lib/google");
  const PA = await import("../lib/pipelineActions");
  const { ownRead } = await import("../lib/cadence/own");
  const { pipelineHookNow } = await import("../lib/proposals/pipelineHook");
  const { forgetKnown } = await import("../lib/notify/knownForget");
  const { oldCopiesTick } = await import("../lib/oldCopies");
  hookOf.f = (...a) => pipelineHookNow()!(...(a as Parameters<NonNullable<ReturnType<typeof pipelineHookNow>>>));
  pubOf.f = (x) => T.tableInternals.pubId(x);
  act = (token, a) => T.perform(token, a as never, "https://post.example.com");
  change = (f) => T.tableInternals.mutate((s) => void f(s));
  const dealsOf = async (m: string): Promise<Entry[]> => structuredClone(((await T.loadState()) as Any).pipeline?.[m]?.entries ?? []);
  const dealAt = async (m: string, c: string) => (await dealsOf(m)).find((e) => e.companyId === c);
  const at = (m: (typeof members)[number], c: Case): At => ({ token: m.token, me: m.id, co: id(c), deal: () => dealAt(m.id, id(c)) });

  /* ---------- the same for each member: their deals, what their Google shows, what they do next ---------- */
  for (const m of members) for (const c of CASES) await c.make?.(at(m, c));
  await new Promise((r) => setTimeout(r, 20));
  const out = new Date().toISOString();
  const link = (m: (typeof members)[number]) => ({ token: "none", email: m.email, scopes: [], connectedAt: iso(-20 * DAY), syncedAt: out, status: "ok" });
  await change((s) => {
    s.network = Object.fromEntries(
      members.map((m) => [
        m.id,
        {
          google: link(m),
          gmail: link(m),
          gm: {
            at: out, unmatched: 0, real: 0,
            companies: Object.fromEntries(
              CASES.map((c) => {
                // The first email out: a moment ago to a company they had added, yesterday to one they had not.
                const sent = c.by === "member" ? out : iso(-DAY);
                const who = guest(c, m.id);
                const mail = `${who.split(" ")[0].toLowerCase()}@${id(c).replace(/_/g, "-")}.example`;
                return [id(c), { domain: mail.split("@")[1], emails: 1, first: sent.slice(0, 10), last: sent.slice(0, 10), outAt: sent, outFirstAt: sent, ...(c.back ? { inAt: iso(-HOUR) } : {}), people: [{ key: mail, email: mail, name: who, sent: 1, ...(c.back ? { received: 1 } : {}), src: ["gmail"] }] }];
              }),
            ),
          },
        },
      ]),
    );
  });
  for (const m of members) await PA.detectNow(m.id);
  await change((s) => {
    for (const m of members)
      s.network[m.id].cal = { at: out, unmatched: 0, real: 0, companies: Object.fromEntries(CASES.filter((c) => c.meets).map((c) => [id(c), { upcoming: 1, next: iso(3 * DAY).slice(0, 10), people: [{ key: "cal@guest.example", email: "cal@guest.example", name: "Calla Fromgoogle", upcoming: 1, src: ["calendar"] }] }])) };
  });
  for (const m of members) await PA.detectNow(m.id);
  const opened = async (c: Case) =>
    (await Promise.all(members.map(async (m) => ({ m, e: await dealAt(m.id, id(c)) })))).every(({ m, e }) => !!e && e.stage === (c.meets ? "meeting" : c.back ? "replied" : "sent") && (c.by === "member" ? e.source !== "gmail" && e.via.sent === "gmail" : e.source === "gmail" && e.to.name === guest(c, m.id) && e.to.google === true));
  const wrong = (await Promise.all(CASES.map(async (c) => ((await opened(c)) ? null : [c.key, await dealAt("mem_all", id(c))])))).filter(Boolean);
  check("set-up: every email is on its deal, the ones the member made and the ones Gmail opened", !wrong.length, wrong.slice(0, 3));
  check("  Gmail moved a deal added by hand to Sent, and it still has its price", await dealAt("mem_all", "c_price").then((e) => e?.stage === "sent" && e.via.sent === "gmail" && e.value?.amount === 9000), await dealAt("mem_all", "c_price"));
  for (const m of members) for (const c of CASES) await c.then?.(at(m, c));
  const before = Object.fromEntries(await Promise.all(members.map(async (m) => [m.id, await dealsOf(m.id)] as const)));

  /* ---------- an email made without their Google ---------- */
  const seed = await T.loadSeed();
  const mail = await ownRead(seed, await T.loadState(), (await T.memberForToken(members[0].token))!, Date.now());
  const inMail = ((mail.s as Any).pipeline.mem_all.entries as Entry[]).map((e) => e.companyId.slice(2)).sort();
  check(
    "an email made without their Google leaves out the deals whose first email only Gmail saw, but the ones with a note, a follow-up, an intro, a proposal",
    JSON.stringify(inMail) === JSON.stringify(["added", "both", "followed", "intro", "intro2", "intro3", "note", "record", "script", "typed", "unmarked"]) && !JSON.stringify((mail.s as Any).pipeline.mem_all).includes("Fromgoogle"),
    inMail,
  );

  /* ---------- the log ---------- */
  const said: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
  try {
    await oldCopiesTick(Date.now());
  } finally {
    console.log = log;
  }
  const kept = CASES.filter((c) => !c.goes && !inMail.includes(id(c).slice(2))).length;
  check("the log counts the deals this keeps, and says no more than numbers", said.some((l) => l.includes(`keeps ${kept * members.length} deals at ${members.length} members (${members.length} with Gmail connected now)`)) && !said.some((l) => /Fromgoogle|Alderbrook|mem_/.test(l)), said);

  /* ---------- Google goes, each member's own way ---------- */
  const gone = Date.now();
  await change((s) => {
    s.network.mem_gm30.gmail.status = "reconnect";
    s.network.mem_gm30.gmail.goneAt = new Date(gone).toISOString();
    for (const l of [s.network.mem_g30.google, s.network.mem_g30.gmail]) (l.status = "reconnect"), (l.goneAt = new Date(gone).toISOString());
  });
  await G.expireRevoked(gone + 29 * DAY);
  const early = Object.fromEntries(await Promise.all(members.map(async (m) => [m.id, await dealsOf(m.id)] as const)));
  check("29 days after the access ended: every deal is there as it was, the names too", members.every((m) => JSON.stringify(early[m.id]) === JSON.stringify(before[m.id])));
  await G.disconnectAll(members[0].token);
  await G.dropGmail(members[1].token);
  const n = await G.expireRevoked(gone + 31 * DAY);
  check("31 days after: deleted for both members whose access ended", n === 2, n);
  const after = Object.fromEntries(await Promise.all(members.map(async (m) => [m.id, await dealsOf(m.id)] as const)));

  const PARTS = ["stage", "channel", "dates", "due", "follow", "lastOut", "value", "pitch", "won", "notes", "lead", "route", "lateOff", "introId", "createdAt"] as const;
  const part = (e: Entry | undefined) => JSON.stringify(PARTS.map((k) => e?.[k] ?? null));
  const say = (c: Case) => {
    const lost = members.filter((m) => {
      const was = before[m.id].find((e) => e.companyId === id(c));
      const now = after[m.id].find((e) => e.companyId === id(c));
      return !now || part(was) !== part(now) || !(c.stays?.(now, m.id) ?? true) || (!c.person && !!now.to.name);
    });
    return { ok: !lost.length, detail: lost.map((m) => [m.way, after[m.id].find((e) => e.companyId === id(c)) ?? "the deal is gone"]) };
  };
  console.log("\nWhat the member made stays, all four ways");
  for (const c of CASES.filter((x) => x.by === "member")) check(`${c.what}: stays as it was`, say(c).ok, say(c).detail);
  console.log("\nA deal Gmail opened, touched by hand, stays without the name from Google");
  for (const c of CASES.filter((x) => x.by === "gmail" && !x.goes)) check(`${c.what}: stays as it was`, say(c).ok, say(c).detail);
  const asked = await Promise.all(members.map(async (m) => ((await T.loadState()) as Any).pipeline[m.id].intros.map((i: Any) => [i.companyId, i.status, i.introducer.name ?? null, ...(i.introducer.google || i.introducer.role ? ["from Google"] : [])])));
  check("the asks stay too, with who was asked in the member's own file, without the Google contact", asked.every((x, i) => JSON.stringify(x) === JSON.stringify([["c_intro", "asked", theirs(members[i].id)], ["c_intro2", "asked", null], ["c_intro3", "asked", theirs(members[i].id)]])), asked);
  console.log("\nA deal Gmail opened that nobody touched goes");
  for (const c of CASES.filter((x) => x.goes)) check(`${c.what}: gone, name and all`, members.every((m) => !after[m.id].some((e) => e.companyId === id(c))), members.map((m) => [m.way, after[m.id].find((e) => e.companyId === id(c))]));
  const file = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
  const mine = (m: string) => JSON.stringify([file.pipeline?.[m], file.network?.[m]?.gm, file.network?.[m]?.gmail]);
  check("nobody Merlin knew from Gmail alone is named in what is left", members.every((m) => !/Fromgoogle|Приклад/.test(mine(m.id))), members.filter((m) => /Fromgoogle|Приклад/.test(mine(m.id))).map((m) => m.way));
  check("  nor how it knew: no 'your Gmail' on a stage or in the log", members.every((m) => !/your Gmail|"gmail"/.test(mine(m.id))));
  check("  the calendar's people go with the account, and stay when only Gmail goes", !JSON.stringify([file.network?.mem_all, file.network?.mem_g30]).includes("Fromgoogle") && members.slice(1, 3).every((m) => !!file.network[m.id].cal));

  check("a contact from Google they had set aside goes, one from their own file stays set aside", members.every((m) => JSON.stringify(file.paths[m.id].away) === '["l:someone|elsewhere"]'), members.map((m) => file.paths[m.id].away));

  /* ---------- the bell ---------- */
  console.log("\nThe bell, once Google is gone");
  const ann = { id: "k1", kind: "known", alert: "known", line: "Ann Lee, someone you know, is a new Sales leader at Alderbrook Labs" };
  const bell = (files: object | undefined) => ({
    inbox: { m: [ann, { id: "k2", kind: "known", alert: "grow", line: "Marcus Bell wants to connect" }, { id: "k3", kind: "known", alert: "grow", line: "You and Ann Lee should know each other" }, { id: "k4", kind: "reply", line: "Ann Lee wrote back" }] },
    workflows: { m: { reminders: [{ id: "r1", text: "Call Ann Leeson about pricing" }, { id: "r2", text: "Hello,\nAnn Lee" }, { id: "r3", text: "Call Mary-Ann Lee" }, { id: "r4", text: "Call Ann Lee-Smith" }], drafts: [{ id: "d1", body: "Hi Ann Leeson, congratulations" }, { id: "d2", body: "To Ann Lee: congratulations" }] } },
    ...(files ? { paths: { m: files } } : {}),
  });
  const leftIn = (files?: object) => ((s) => (forgetKnown(s as never, "m"), [s.inbox.m, s.workflows.m.reminders, s.workflows.m.drafts].map((l) => (l as { id: string }[]).map((x) => x.id).join())))(bell(files));
  const want = ["k2,k3,k4", "r1,r3,r4", "d1"];
  check("with nothing else connected: the line about Ann Lee goes, a request to connect and a member's reply stay", leftIn()[0] === want[0], leftIn());
  check("  her reminder and her draft go; Ann Leeson's, Mary-Ann Lee's and Ann Lee-Smith's stay", leftIn().slice(1).join("/") === want.slice(1).join("/"), leftIn());
  check("  the same with a file that does not have her", leftIn({ csv: { rows: [{ n: "Ann Leeson" }] } }).join("/") === want.join("/"), leftIn({ csv: { rows: [{ n: "Ann Leeson" }] } }));
  check("  with a file that has her, everything stays", leftIn({ csv: { rows: [{ n: "Ann Lee" }] } })[0] === "k1,k2,k3,k4", leftIn({ csv: { rows: [{ n: "Ann Lee" }] } }));

  /* ---------- Gmail goes, and Google Contacts still has them ---------- */
  console.log("\nDrop Gmail, with the person in Google Contacts too");
  {
    const m = members[1];
    const who = (key: string, name: string) => ({ key, email: key, name, src: ["contacts"] });
    const [only, both, away] = ["Tilda Fromcontacts", theirs(m.id), "Rufus Fromgmail"];
    const cos = { c_value: only, c_seat: both, c_note: away };
    const nameAt = async (c: string) => (await dealAt(m.id, c))?.to;
    await change((s) => {
      for (const [c, name] of Object.entries(cos)) s.pipeline[m.id].entries.find((e: Entry) => e.companyId === c).to = { name, role: "Titled Fromgoogle", google: true };
      const people = Object.values(cos).map((name, i) => ({ ...who(`p${i}@guest.example`, name), src: ["gmail"] }));
      s.network[m.id] = { google: link(m), gmail: link(m), con: { at: out, unmatched: 0, real: 0, companies: {}, loose: [who("p0@guest.example", only), who("p1@guest.example", both)] }, gm: { at: out, unmatched: 0, real: 0, companies: {}, loose: people } };
    });
    await G.dropGmail(m.token);
    const [a, b, c] = [await nameAt("c_value"), await nameAt("c_seat"), await nameAt("c_note")];
    check("someone only Google Contacts still has keeps the name and Google's mark, so the assistant leaves the name out", a?.name === only && a.google === true && !a.role, a);
    check("  someone in the member's own file too keeps the name without the mark", b?.name === both && !b.google && !b.role, b);
    check("  someone only Gmail had goes", !!c && !c.name && !c.google && !c.role, c);
    await G.disconnectAll(m.token);
    const [a2, b2] = [await nameAt("c_value"), await nameAt("c_seat")];
    check("  Disconnect after that takes the first name too, and leaves the second", !!a2 && !a2.name && !a2.google && b2?.name === both, [a2, b2]);
  }

  /* ---------- the rule alone: Gmail's own moves over time ---------- */
  console.log("\nGmail, the calendar and silence over time");
  const t0 = Date.parse("2026-11-02T12:00:00Z");
  const when = (d: number) => new Date(t0 + d * DAY).toISOString();
  const forget = { gmail: true, calendar: true, google: true, names: new Set<string>(["kit fromgoogle"]), emails: new Set<string>() };
  /** A deal Gmail opened, followed up, let go quiet, brought back, saw answered and met: each move's way of leaving it. */
  const life = () => {
    const L = P.emptyPipeline();
    const sig = (x: Record<string, unknown>) => ({ signals: new Map([["c1", { outFirstAt: when(0), firstDay: when(0).slice(0, 10), person: { name: "Kit Fromgoogle", title: "COO" }, seats: [], ...x }]]), newAt: new Set(["c1"]), newId: () => "pl_1" });
    const steps: [number, Record<string, unknown>][] = [[0.1, { outAt: when(0) }], [4, { outAt: when(3.5) }], [38, { outAt: when(3.5) }], [41, { outAt: when(40) }], [43, { outAt: when(40), inAt: when(42) }], [45, { outAt: when(40), inAt: when(42), nextDay: "2026-12-20" }]];
    const seen: Entry[] = [];
    for (const [d, x] of steps) P.detectAll(L, sig(x) as never, t0 + d * DAY), seen.push(structuredClone(L.entries[0]));
    return { log: L, seen };
  };
  const { seen } = life();
  check("set-up: Sent, followed up, quiet, Sent again, Replied, Meeting", seen.map((e) => e.stage).join() === "sent,sent,quiet,sent,replied,meeting" && seen[1].follow === 1, seen.map((e) => [e.stage, e.log.at(-1)?.text]));
  const goesAt = seen.map((e) => ((L) => (P.forgetGoogle(L, forget), L.entries.length))({ entries: [structuredClone(e)], intros: [] }));
  check("nobody touched it: gone at every step", goesAt.every((x) => x === 0), goesAt);
  // Moved by hand first, then on by Gmail: only the log says so. And one from a note, brought back by a new email.
  const moved = life().log;
  const e = moved.entries[0];
  P.moveEntry(e, "sent", t0 + 46 * DAY);
  P.detectEntry(e, undefined, t0 + 80 * DAY);
  P.detectEntry(e, { outAt: when(81) }, t0 + 82 * DAY);
  check("moved by hand and then by Gmail again: stays", e.via.sent === "gmail" && Object.values(e.via).every((v) => v !== "you") && (P.forgetGoogle(moved, forget), moved.entries.length === 1) && !JSON.stringify(moved).includes("Fromgoogle"), moved);
  const note = P.emptyPipeline();
  const w = P.openEntry(note, { id: "pl_2", companyId: "c2", channel: "email", to: { role: "CEO" }, source: "record", via: "note", nowMs: t0 }).entry;
  P.detectEntry(w, undefined, t0 + 31 * DAY);
  P.detectEntry(w, { outAt: when(40) }, t0 + 41 * DAY);
  check("opened by the member's note, quiet, then a new email: stays, with who it went to", w.via.sent === "gmail" && (P.forgetGoogle(note, forget), note.entries[0]?.to.role === "CEO"), note);

  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
const hookOf: { f: (...a: unknown[]) => unknown } = { f: () => undefined };
main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
