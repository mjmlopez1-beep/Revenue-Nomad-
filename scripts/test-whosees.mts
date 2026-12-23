/**
 * Who sees an email or a phone that somebody found or paid for (npm run test:whosees; no network, no browser, made-up data).
 *
 * Every member owns emails and a phone nobody else does, each a string found nowhere else: a person's email and phone they
 * paid for, an address their email finder found for someone who held seats at two companies (one open to them, one not), one
 * they paid for on such a person, and one found at a company their trial opened. Then every viewer (an admin, an admin seeing
 * the app as a member does, Pro, Close, a trial, a trial that has ended, a member who never had one, signed out) asks every
 * way out of the server that reads people, and each answer is searched for all of them:
 *  1. nobody is ever sent an address or a number another member found or paid for;
 *  2. a member's own shows where the company is open to them. At a company locked for them nothing their finder found shows,
 *     and an address they paid for shows there only as that same person's (it is theirs on every seat of that person);
 *  3. the table as kept and the table built whole are the same one, for every viewer, seen as a member included;
 *     What a member's own Clay found is theirs alone the same way;
 *  4. every email Merlin sends a member (Crystal Ball, the alerts, the weekly email, the week's Act now), its subject, text and
 *     HTML, built for all seven and searched: none carries any address or number of these, their own included;
 *  5. nothing posted to Slack or a webhook, and no alert line, carries any of them; the admins' export has no one's found
 *     address beside who found it.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-whosees-"));
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const BASE = "https://post.example.com";
const FNS = ["Sales", "Marketing", "Finance", "RevOps"];
const WHO = ["adm", "pro", "oth", "clo", "tri", "end", "nev"] as const;
type Who = (typeof WHO)[number];
const members = WHO.map((w, i) => ({ id: `m_${w}`, name: `Seer ${w}qp`, email: `${w}-sees@example.com`, title: `Fractional ${["CRO", "CMO", "CFO", "COO"][i % 4]}`, token: `tok-${w}-sees` }));
/** A member who added the emails a likely one is worked out from: never a viewer. */
const helper = { id: "m_hlp", name: "Hela Helperqp", email: "hlp-sees@example.com", title: "Fractional CRO", token: "tok-hlp-sees" };
/** What each member owns, by company: pay (a person's email and phone), openAt and shutAt (their finder's person), boughtAt and besideAt (a bought own-site address), tried (found in the trial).
 * At openAt and tried a leader on the company's own website has a likely email, from the pattern of two on file there. */
const PLACES = ["pay", "openAt", "shutAt", "boughtAt", "besideAt", "tried"] as const;
const co = (w: Who, p: (typeof PLACES)[number]) => `c_${p}_${w}`;
const mark = { email: (w: Who) => `paid-${w}@canary.example`, phone: (w: Who) => `+1 512 555 01${String(WHO.indexOf(w)).padStart(2, "0")}`, found: (w: Who) => `found-${w}@canary.example`, bought: (w: Who) => `bought-${w}@canary.example`, tried: (w: Who) => `tried-${w}@canary.example`, guess: (w: Who) => `guess.${w}qp@seesco${cos.indexOf(co(w, "openAt"))}.example`, guessShut: (w: Who) => `shutters.${w}qp@seesco${cos.indexOf(co(w, "tried"))}.example`, clay: (w: Who) => `clay-${w}@canary.example` };
const cos = [...WHO.flatMap((w) => PLACES.map((p) => co(w, p))), ...Array.from({ length: 8 }, (_, i) => `c_fill_${i}`)];
const key = (w: Who, p: string) => `HK-${p}-${w}`;
const holderOf: Record<string, [string, string]> = { openAt: ["found", "Foundperson"], shutAt: ["found", "Foundperson"], boughtAt: ["bought", "Boughtperson"], besideAt: ["bought", "Boughtperson"], tried: ["tried", "Triedperson"] };
const seats = cos.flatMap((id, i) => {
  const [, p, w] = id.split("_") as [string, string, Who];
  const h = holderOf[p];
  return [
    {
      id: `e_${p}_${w}`, companyId: id, verified: false, ...(h ? { holderFrom: "public profile", holderKey: key(w, h[0]) } : {}),
      fields: { source: "Seat scan", function: FNS[i % 4], role: `Fractional ${FNS[i % 4]} Lead`, type: "Fractional", status: "Ended", start: "2025-02", end: "2025-10", ...(h ? { operator: `${h[1]} ${w}qp` } : {}) },
    },
    ...(i % 2 ? [{ id: `e_role_${i}`, companyId: id, verified: false, fields: { source: "Demand scan", function: FNS[i % 4], role: `Fractional ${FNS[i % 4]}`, status: "Open role", posting: `https://seesco${i}.example/jobs` } }] : []),
  ];
});
const seed = {
  builtAt: ago(10),
  members: [...members, helper],
  companies: cos.map((id, i) => ({ id, fields: { name: `Seesco ${i} Works`, website: `seesco${i}.example`, about: `Seesco ${i} makes made-up things.`, hq: "Austin, TX", industry: "SaaS", employees: "11–50" } })),
  engagements: seats,
  contacts: [...WHO.flatMap((w) => (["openAt", "tried"] as const).flatMap((p) => ["Ann Pattern", "Bo Pattern"].map((name, i) => ({ id: `p_on${i}_${p}_${w}`, companyId: co(w, p), fields: { name, title: "Manager", relationship: "Decision maker" } })))), ...WHO.map((w) => ({ id: `p_pay_${w}`, companyId: co(w, "pay"), fields: { name: `Paidperson ${w}qp`, title: "CEO", relationship: "Decision maker", email: mark.email(w), phone: mark.phone(w) } }))],
  ownSites: Object.fromEntries(WHO.flatMap((w) => ["found", "bought", "tried"].map((p) => [key(w, p), { site: `${p}-${w}.example`, how: "known site" }]))),
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const unlocks: Record<string, string[]> = {};
const opens = (k: string, w: Who) => ((unlocks[k] ??= []).push(`m_${w}`));
for (const w of WHO) {
  for (const f of ["name", "email", "phone"]) opens(`p_pay_${w}.${f}`, w);
  opens(`${co(w, "openAt")}.identity`, w);
  opens(`p_own_e_boughtAt_${w}.email`, w);
}
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], unlocks,
    values: Object.fromEntries(WHO.flatMap((w) => (["openAt", "tried"] as const).flatMap((p) => ["ann", "bo"].map((n, i) => [`p_on${i}_${p}_${w}.email`, { value: `${n}.pattern@seesco${cos.indexOf(co(w, p))}.example`, by: "m_hlp", at: ago(12), status: "live" }])))),
    leaders: Object.fromEntries(WHO.flatMap((w) => (["openAt", "tried"] as const).map((p) => {
      const l = { level: "C-level", kind: "full-time", how: "team page", url: `https://seesco${cos.indexOf(co(w, p))}.example/team`, seenAt: ago(2), name: `${p === "openAt" ? "Guess" : "Shutters"} ${w}qp`, title: "CEO" };
      return [co(w, p), { status: "found", checkedAt: ago(2), ok: true, v: 99, functions: { Sales: { ...l, name: undefined, title: undefined } }, top: { ...l, rank: 1 } }];
    }))),
    ownEmails: Object.fromEntries(WHO.flatMap((w) => (["found", "bought", "tried"] as const).map((p) => [key(w, p), { email: mark[p](w), at: ago(20), how: "contact page", page: `https://${p}-${w}.example/contact` }]))),
    finds: Object.fromEntries(WHO.map((w) => [`m_${w}`, { [`p_own_e_openAt_${w}`]: ago(1), [`p_own_e_tried_${w}`]: ago(18) }])),
    planOpens: Object.fromEntries(WHO.map((w) => [`m_${w}`, { [co(w, "tried")]: ago(w === "tri" ? 1 : 18) }])),
    seen: Object.fromEntries(members.map((m) => [m.id, ago(0.1)])),
    follows: Object.fromEntries(members.map((m) => [m.id, []])),
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, function: FNS[i % 4] }])),
    billing: {
      members: {
        m_pro: { proUntil: new Date(NOW + 200 * DAY).toISOString(), tier: "pro", comp: "test" },
        m_oth: { proUntil: new Date(NOW + 200 * DAY).toISOString(), tier: "pro", comp: "test" },
        m_clo: { proUntil: new Date(NOW + 200 * DAY).toISOString(), tier: "close", comp: "test" },
        m_tri: { trialStartedAt: ago(3), trialEndsAt: new Date(NOW + 11 * DAY).toISOString() },
        m_end: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
      },
      events: [], payments: [], ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "adm-sees@example.com",
  RN_PUBLIC_URL: BASE, RN_ID_SECRET: "whosees-test-id-secret", RN_LOGO_LOOKUP: "off", RN_OWNSITES: "1", RN_SCAN_TEST: "1", RN_EMAIL_FROM: "Merlin <merlin@example.com>", RN_EMAIL_API_URL: "https://mail.test/emails", RN_CLAY: "1", RN_SIGNALS: "1", RN_SLOW: "off", RN_BILLING: "1",
  // Every email is built and handed to the stand-in below: none leaves this process.
  RESEND_API_KEY: "re_test_sees", STRIPE_SECRET_KEY: "sk_test_sees", STRIPE_WEBHOOK_SECRET: "whsec_test_sees", STRIPE_PRICE_MONTH: "price_month_sees", STRIPE_PRICE_YEAR: "price_year_sees",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_VIEW_SLICE_MS", "RN_VIEWER_PARTS"]) delete process.env[k];
/** Everything sent out: what a Slack channel, a webhook or an inbox would have been posted. */
const sent: string[] = [];
globalThis.fetch = (async (u: unknown, o?: { body?: unknown }) => (sent.push(`${String(u)} ${typeof o?.body === "string" ? o.body : ""}`), new Response('{"id":"x"}', { status: 200 }))) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 1500)}`}`);
};
const digits = (x: string) => x.replace(/\D/g, "");
const MARKS = WHO.flatMap((w) => (Object.keys(mark) as (keyof typeof mark)[]).map((k) => ({ w, k, text: mark[k](w) })));
/** The marks an answer carries, as "owner kind". */
const carries = (x: unknown): string[] => {
  const t = typeof x === "string" ? x : JSON.stringify(x) ?? "";
  return MARKS.filter((m) => t.includes(m.text) || (m.k === "phone" && t.includes(digits(m.text)))).map((m) => `${m.w} ${m.k}`);
};

async function main() {
  const t = await import("../lib/table");
  const pub = t.tableInternals.pubId;
  const mutate = (f: (s: Record<string, unknown>) => void) => t.tableInternals.mutate(f as never);
  const tok = (w: Who) => `tok-${w}-sees`;
  type Viewer = { name: string; w: Who | null; asMember: boolean };
  const viewers: Viewer[] = [...WHO.map((w) => ({ name: w, w, asMember: false })), { name: "adm as a member", w: "adm", asMember: true }, { name: "signed out", w: null, asMember: false }];
  const ids = cos.map(pub);
  // Each member's finder ran for the two leaders of theirs, by the ids the server gives them.
  const w0 = await import("../lib/paths").then((x) => x.who(tok("pro"))).then((x) => ({ g: t.tableInternals.graph(x!.seed, x!.s) }));
  const likely = [...w0.g.contacts.values()].filter((p) => (p as { likely?: number }).likely);
  check("the made-up leaders have their likely emails", likely.length === 2 * WHO.length, likely.length);
  const { seal } = await import("../lib/google/crypto");
  const Clay = await import("../lib/clay");
  await mutate((s) => void (s.clayFound = Object.fromEntries(WHO.map((w) => [`m_${w}`, { [`p:${pub(`p_pay_${w}`)}`]: { at: ago(1), email: seal(mark.clay(w)) } }]))));
  await mutate((s) => {
    const finds = s.finds as Record<string, Record<string, string>>;
    for (const p of likely) finds[`m_${p.companyId.split("_")[2]}`][p.id] = ago(p.companyId.startsWith("c_tried") ? 18 : 1);
  });

  /* ---------- the ways out ---------- */
  const T1 = await import("../lib/targetsPage");
  const TA = await import("../app/post/ui3/targetsModel");
  const H = await import("../lib/hiringNow");
  const { NO_ASK } = await import("../app/post/hiring/hireList");
  const F = await import("../lib/fractionals");
  const FP = await import("../lib/firstPage");
  const FW = await import("../lib/firstWinView");
  const MV = await import("../lib/movesView");
  const P = await import("../lib/paths");
  const PW = await import("../lib/paths/ways");
  const PR = await import("../lib/preview");
  const R = await import("../lib/company/records");
  const Pipe = await import("../lib/pipelineActions");
  const Today = await import("../lib/today");
  const M = await import("../lib/mcp/tools");
  const J = await import("../lib/mcp/jobs");
  const W = await import("../lib/mcp/ways");
  const peers = await import("../lib/peers");
  const inbox = await import("../lib/inbox");
  const grow = await import("../lib/grow");
  // A refusal is an answer too: its words are searched with the rest.
  /** What failed as a program does, not as a refusal in words: a way asked wrongly shows nothing, and would pass. */
  const broke = new Set<string>();
  const some = <X,>(xs: X[], f: (x: X) => Promise<unknown>) =>
    Promise.all(xs.map((x) => f(x).catch((e) => (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError ? broke.add(String(e.stack).slice(0, 300)) : 0, { refused: String((e as Error).message ?? e) }))));
  const ways: Record<string, (v: Viewer) => Promise<unknown>> = {
    "table, kept": (v) => t.buildView(v.w && tok(v.w), { asMember: v.asMember }),
    "table, whole": (v) => t.buildView(v.w && tok(v.w), { asMember: v.asMember, fresh: true }),
    "a change's answer": async (v) => (v.w ? Promise.all(ids.map((id) => t.viewPatch(tok(v.w!), [id], { asMember: v.asMember, found: true, benchmarks: true }))) : null),
    "companies list": async (v) => (v.w ? some([undefined, "canary", "found"], (q) => T1.targetsPage(tok(v.w!), TA.targetsAsk({ tab: null, tile: null, q: q ?? null, qf: null } as never), 0, 200)) : null),
    "first screen": async (v) => (v.w ? some(["?p=home", "?p=companies", "?p=people", "?p=hiring", "?p=seats"], (p) => FP.firstPage(tok(v.w!), p, { asMember: v.asMember, off: null, since: null, from: 0 } as never)) : null),
    "company page": async (v) => (v.w ? [await R.companyRecords(tok(v.w), ids.slice(0, 50), { tz: null }).then((m) => [...m.values()]), await t.aboutCells(tok(v.w), ids, { asMember: v.asMember, found: true }), await some(ids, (id) => H.hiringCompany(tok(v.w!), id, { asMember: v.asMember })), await some(ids, (id) => P.companyPaths(tok(v.w!), id)), await some(ids, (id) => PW.wayIn(tok(v.w!), id))] : null),
    "hiring now": async (v) => (v.w ? some(["", "canary", "found"], (q) => H.hiringPage(tok(v.w!), { ...NO_ASK, q }, 0, 100, { asMember: v.asMember })) : null),
    "home": async (v) => (v.w ? some([() => Today.todayView(tok(v.w!)), () => MV.movesFor(tok(v.w!)), () => MV.crystalPage(tok(v.w!)), () => FW.firstWinView(tok(v.w!)), () => Pipe.pipelineViewFor(tok(v.w!)), () => inbox.inboxFor(tok(v.w!))] as (() => Promise<unknown>)[], (f) => f()) : null),
    "fractionals and peers": async (v) => (v.w ? [await F.fractionalsView(tok(v.w)), await F.fractionalsHome(tok(v.w)), ...(await some(ids, (id) => peers.peerPicks(tok(v.w!), id, null, false)))] : null),
    "ways in": async (v) => (v.w ? some([() => P.pathsView(tok(v.w!)), () => P.knownView(tok(v.w!)), () => PW.warmView(tok(v.w!)), () => PW.getInView(tok(v.w!)), () => grow.growMap(tok(v.w!)), () => grow.growTile(tok(v.w!)), () => grow.knownInvite(tok(v.w!))] as (() => Promise<unknown>)[], (f) => f()) : null),
    "Clay": async (v) => (v.w ? [await Clay.clayStatus(tok(v.w)), ...(await some([...WHO], (w) => Clay.resultForToken(tok(v.w!), { key: `p:${pub(`p_pay_${w}`)}`, field: "email" })))] : null),
    "Try it": async () => some([null, ...FNS], (fn) => PR.preview({ fn })),
    "the connector": async (v) => {
      if (!v.w) return null;
      const ctx = { member: members.find((m) => m.id === `m_${v.w}`)!, origin: BASE } as never;
      const mv = await (await import("../lib/mcp/view")).memberView(members.find((m) => m.id === `m_${v.w}`)! as never);
      return [
        ...(await some(ids, (id) => M.getCompany(ctx, { company: id }))), ...(await some(ids, (id) => J.prepMeeting(ctx, { company: id }))), ...(await some(ids, (id) => J.draftOutreach(ctx, { company: id }))), ...(await some(ids, (id) => W.waysIn(ctx, { company_id: id }))),
        ...(await some([...mv.byPerson.keys()], (id) => J.draftOutreach(ctx, { person_id: id }))),
        ...(await some([() => M.searchCompanies(ctx, { query: "canary", limit: 50 } as never), () => M.searchCompanies(ctx, { limit: 50 } as never), () => J.findClients(ctx, {} as never), () => M.todaysMoves(ctx), () => J.weeklyChanges(ctx), () => M.myAccount(ctx), () => M.listOpenRoles(ctx, {} as never), () => M.myPipeline(ctx), () => M.myNetwork(ctx)] as (() => Promise<unknown>)[], (f) => f())),
      ];
    },
  };

  /* ---------- 1. nobody is sent what another member found or paid for ---------- */
  /** What a viewer may hold: their own marks, less the two found in a trial that is over (its company locked again). */
  const seen = new Map<string, Record<string, string[]>>();
  for (const v of viewers) {
    const by: Record<string, string[]> = {};
    for (const [name, f] of Object.entries(ways)) by[name] = carries(await f(v));
    seen.set(v.name, by);
    const others = Object.entries(by).flatMap(([name, xs]) => xs.filter((x) => x.split(" ")[0] !== v.w).map((x) => `${name}: ${x}`));
    check(`${v.name}: nothing another member found or paid for, any way out`, !others.length, others);
  }
  check("and the search is a real one: each member's own come back in the table and through the connector", viewers.every((v) => !v.w || ["table, kept", "the connector"].every((n) => ["email", "phone", "found", "bought", "guess"].every((k) => seen.get(v.name)![n].includes(`${v.w} ${k}`))) && (!v.w || seen.get(v.name)!.Clay.join() === `${v.w} clay`)));

  /* ---------- 2. their own, where the company is open to them ---------- */
  const strict = (v: Viewer) => v.asMember || v.w === "end" || v.w === "nev";
  for (const v of viewers) {
    if (!v.w) continue;
    const bad: string[] = [];
    let locked = 0;
    for (const fresh of [false, true]) {
      const view = await t.buildView(tok(v.w), { asMember: v.asMember, fresh });
      const patches = await Promise.all(ids.map((id) => t.viewPatch(tok(v.w!), [id], { asMember: v.asMember })));
      for (const c of [...view.companies, ...patches.flatMap((p) => p?.companies ?? [])]) {
        if (!c.hidden) continue;
        locked++;
        // An address they paid for is theirs on every seat of that person (ownEmailHeld); one the finder found is not.
        for (const x of carries(c)) if (!(x === `${v.w} bought` && c.id === pub(co(v.w, "besideAt")))) bad.push(`${fresh ? "whole" : "kept"} ${cos[ids.indexOf(c.id)]}: ${x}`);
      }
      const at = (p: (typeof PLACES)[number]) => carries(view.companies.find((c) => c.id === pub(co(v.w!, p))));
      const want: [(typeof PLACES)[number], string[]][] = [
        ["pay", ["email", "phone"]], ["openAt", ["found", "guess"]], ["boughtAt", ["bought"]],
        ...(v.w === "tri" || !strict(v) ? ([["tried", ["tried", "guessShut"]]] as [(typeof PLACES)[number], string[]][]) : []),
        // The same person's seat at another company: what the finder found shows only where that company is open too, what they paid for on both.
        ["shutAt", strict(v) || v.w === "tri" ? [] : ["found"]], ["besideAt", ["bought"]],
      ];
      for (const [p, ks] of want) if (JSON.stringify(at(p)) !== JSON.stringify(ks.map((k) => `${v.w} ${k}`))) bad.push(`${fresh ? "whole" : "kept"} ${p}: ${JSON.stringify(at(p))}`);
    }
    check(`${v.name}: their own where the company is open to them, and never on a locked one (${locked} read)`, !bad.length && (strict(v) || v.w === "tri" ? locked > 0 : locked === 0), bad);
  }

  /* ---------- 3. kept and whole, one table ---------- */
  for (const v of viewers) {
    if (!v.w) continue;
    const kept = await t.buildView(tok(v.w), { asMember: v.asMember });
    const whole = await t.buildView(tok(v.w), { asMember: v.asMember, fresh: true });
    check(`${v.name}: the table as kept is the one built whole`, JSON.stringify(kept) === JSON.stringify(whole));
    const off: string[] = [];
    const byId = new Map(whole.companies.map((c) => [c.id, JSON.stringify(c.people) + JSON.stringify(c.engagements.map((e) => e.people)) + JSON.stringify(c.facts)]));
    for (const id of ids) {
      const c = (await t.viewPatch(tok(v.w), [id], { asMember: v.asMember }))!.companies![0];
      if (JSON.stringify(c.people) + JSON.stringify(c.engagements.map((e) => e.people)) + JSON.stringify(c.facts) !== byId.get(id)) off.push(cos[ids.indexOf(id)]);
    }
    check(`${v.name}: and each company in a change's answer reads as it does there`, !off.length, off);
  }

  /* ---------- 4. the emails ---------- */
  const { applyScan } = t;
  type Mail = { to: string[]; subject: string; text: string; html: string };
  const inboxes = (from: number): Mail[] => sent.slice(from).filter((x) => x.startsWith("https://mail.test/emails ")).map((x) => JSON.parse(x.slice("https://mail.test/emails ".length)) as Mail);
  /** Run one of Merlin's sends, and read what each member would have got. */
  const mailed = async (name: string, run: () => Promise<unknown>) => {
    // Each kind on its own: the week's three-email cap is not what is asked here.
    await mutate((s) => void (((s.grow ??= {}) as { cap?: unknown }).cap = {}));
    const from = sent.length;
    await run();
    await new Promise((done) => setTimeout(done, 50));
    const got = inboxes(from);
    const missing = WHO.filter((w) => !got.some((m) => m.to.includes(`${w}-sees@example.com`)));
    const whole = got.every((m) => m.subject && m.text && m.html);
    const bad = got.flatMap((m) => (["subject", "text", "html"] as const).flatMap((part) => carries(m[part]).map((x) => `${m.to[0]} ${part}: ${x}`)));
    check(`${name}: built for all ${WHO.length} members, and no address or number in any subject, text or HTML (${got.length} read)`, !missing.length && whole && !bad.length, { missing, whole, bad });
  };
  const role = (n: number, fn: string) => ({ key: `r${n}${fn}`, company: `Seesco ${n} Works`, domain: `seesco${n}.example`, title: `Fractional ${fn === "Finance" ? "CFO" : `VP ${fn}`}`, function: fn, type: "Fractional", url: `https://jobs.example.com/${n}${fn}`, source: "board", postedAt: null, rate: null, hoursPerWeek: null });
  await applyScan({ roles: WHO.flatMap((w) => PLACES.flatMap((p) => FNS.map((fn) => role(cos.indexOf(co(w, p)), fn)))), sources: [{ source: "board", fetched: 168, matched: 168 }] } as never, new Date().toISOString());
  await mutate((s) => {
    for (const m of members) Object.assign((s.profiles as Record<string, object>)[m.id], { digest: true, radarEmail: "daily", icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] } });
  });
  const Radar = await import("../lib/radar");
  await mailed("Crystal Ball's email", () => Radar.runRadar({ force: true, origin: BASE }));
  await mailed("the weekly email", () => t.sendDigests(undefined, BASE));

  /* ---------- 5. Slack, webhooks, alerts, the admins' export ---------- */
  await mutate((s) => {
    s.integrations = { members: Object.fromEntries(members.map((m) => [m.id, { slack: { kind: "slack", url: `https://hooks.slack.com/services/T0/B0/${m.id}`, addedAt: ago(1) }, webhook: { kind: "webhook", url: `https://hook.example.com/${m.id}`, addedAt: ago(1) }, alerts: {} }])) };
    s.follows = Object.fromEntries(WHO.map((w) => [`m_${w}`, WHO.flatMap((x) => PLACES.map((p) => co(x, p)))]));
    s.alertPrefs = Object.fromEntries(members.map((m) => [m.id, { follows: { on: true, email: true, slack: true, bell: true } }]));
  });
  const N = await import("../lib/notify");
  const E = await import("../lib/notify/events");
  // Free's one email a day waits for the morning (lib/notify/events.ts MORNING_HOUR_UTC): run before it, this reads the day at that hour.
  const when = Math.max(Date.now(), new Date().setUTCHours(E.MORNING_HOUR_UTC, 1, 0, 0));
  // Another member writes each paid person's email and phone, and a fact, at every company all of them follow.
  await mutate((s) => {
    const values = s.values as Record<string, unknown>;
    const at = new Date(when - 1000).toISOString();
    for (const w of WHO) {
      values[`p_pay_${w}.email`] = { value: mark.email(w), by: "m_hlp", at, status: "live" };
      values[`p_pay_${w}.phone`] = { value: mark.phone(w), by: "m_hlp", at, status: "live" };
      values[`${co(w, "openAt")}.employees`] = { value: "51–200", by: "m_hlp", at, status: "live" };
    }
  });
  await mailed("the alerts' email", () => E.afterWatch(when, BASE));
  await E.afterWatch(when + 20 * 60_000, BASE);
  await N.sendTest(tok("pro"), "slack").catch(() => null);
  await N.flushDue().catch(() => 0);
  await N.settled();
  const posts = sent.filter((x) => /hooks\.slack\.com/.test(x) && /New at /.test(x));
  check(`nothing posted out carries any of them (${posts.length} Slack posts of news read)`, posts.length >= 4 && !carries(sent).length, [posts.length, carries(sent)]);
  const Sig = await import("../lib/signals");
  const monday = Date.now() + ((8 - new Date().getUTCDay()) % 7 || 7) * DAY;
  await mutate((s) => void (s.actnow = { members: Object.fromEntries(members.map((m) => [m.id, { prefs: { weekly: true }, lookAt: ago(7) }])) }));
  await mailed("the week's Act now email", () => Sig.signalsTick(monday, BASE, true));
  const bells = await Promise.all(WHO.map((w) => inbox.inboxFor(tok(w))));
  check("nor any line in the bell", !carries(bells).length, carries(bells));
  const out = await t.exportState();
  // The export is the admins' copy of the state: the addresses on file are in it, and who ran the finder is said by record id with the day alone.
  check("the admins' export says no found address beside who found it", !carries((out as { finds?: unknown }).finds).length && !carries((out as { unlocks?: unknown }).unlocks).length);

  check("every way was asked as the app asks it: none broke", broke.size === 0, [...broke]);

  console.log(`\n${passes} passed, ${failures} failed`);
}
main().then(() => process.exit(failures ? 1 : 0), (e) => { console.error(e); process.exit(1); }).finally(() => rmSync(dir, { recursive: true, force: true }));
