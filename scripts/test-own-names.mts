/**
 * What a member's Google account may tell anyone (lib/paths/index.ts filesContactsOf): the member, inside Merlin, and nobody else.
 *
 *   npx tsx scripts/test-own-names.mts      exits 1 on any failure
 *
 * Everyone here is made up; every email and post is caught, no network. The proof is a comparison: what another member is told, and
 * what leaves Merlin, is the same as in a world where that Google account was never connected. Each part also shows the case that
 * does go out, so the comparison can fail.
 *
 *  1. "You already know each other": from both uploaded files only. Every mix of sources, both ways round.
 *  2. The reason in it, and its number, are not moved by a deal Gmail opened.
 *  3. When it looks: a file, never a Google sync. A file taken back ends it.
 *  4. Pairs kept from before: looked at once, nobody told, counted in one line with no name.
 *  5. A connection's line of sight: files only, at companies open without Google.
 *  6. Pods: Google's people only on a member's own yes to that pod with the switch on; counts, never who, while names are off;
 *     gone at once when switched off, left or disconnected; and nothing a pod shows feeds "You already know each other".
 *  7. "Someone you know changed jobs": from Google alone, the bell. In a file too, as before.
 *     With their yes to "Can Merlin's emails name people you know?", a saved contact in their own email too. Never Slack.
 *  8. The same in workflows, of both kinds.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { joinedWith18 } from "./policyOn.mts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const DAY = 86_400_000;
const MIN = 60_000;
// A set day, so what is written here for January 12 always comes after it.
const t0 = Date.parse("2026-12-30T15:00:00Z");
let now = t0;
Date.now = () => now;
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (d: number) => iso(now - d * DAY);
const dir = mkdtempSync(path.join(tmpdir(), "rn-ownnames-"));

const mem = (id: string, name: string, title: string) => ({ id, name, email: `${name.toLowerCase().replace(/\W+/g, ".")}@example.com`, title, token: `tok-${id}-0001` });
const members = [mem("mem_ada", "Ada Onemade", "Fractional VP Sales"), mem("mem_bea", "Bea Twomade", "Fractional CMO"), mem("mem_cam", "Cam Threemade", "Fractional CFO")];
const [ADA, BEA, CAM] = members;
const co = (id: string, name: string, hq = "Austin, TX") => ({ id, fields: { name, website: `${id.slice(2)}made.example`, industry: "SaaS", employees: "51–200", hq } });
const seat = (id: string, companyId: string, operator: string, fn: string) => ({ id, companyId, fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start: "2025-01", status: "Active", type: "Fractional" } });
const seed = {
  builtAt: ago(60),
  members,
  companies: [co("c_both", "Sharedmade Health"), co("c_sight", "Sightmade Labs"), co("c_open", "Openmade Freight"), co("c_deal", "Dealmade Energy"), co("c_north", "Northmade Clinics"), co("c_old", "Oldmade Retail"), co("c_cam", "Cammade Foods")],
  engagements: [seat("e_a", "c_both", "Ada Onemade", "Sales"), seat("e_b", "c_both", "Bea Twomade", "Marketing"), seat("e_c", "c_cam", "Cam Threemade", "Finance")],
  contacts: [{ id: "p_open", companyId: "c_open", source: "Published engagement", fields: { name: "Oona Openmade", title: "CEO", relationship: "Decision maker", linkedin: "https://www.linkedin.com/in/oona-openmade" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {} }));
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_)/.test(k)) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off",
  RESEND_API_KEY: "k", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_GOOGLE: "1", RN_PODS: "1", RN_POD_REACH: "1", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RN_SIGHT_BUDGET_MS: "60000", RN_ID_SECRET: "test-id-secret-not-real",
});
type Out = { url: string; body: string };
const out: Out[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  out.push({ url: String(input instanceof Request ? input.url : input), body: String(init?.body ?? "") });
  return new Response('{"id":"x","ok":true}', { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const mailsNow = () => out.filter((x) => x.url === "https://api.resend.com/emails").map((x) => JSON.parse(x.body) as { to: string[]; subject: string; text: string; html: string });

/* ---------- where someone can be known from ---------- */
type P = { name: string; email: string; title?: string; co?: string };
const as = (m: { name: string; email: string; title: string }): P => ({ name: m.name, email: m.email, title: m.title });
const row = (p: P) => ({ f: p.name.split(" ")[0], l: p.name.split(" ")[1], e: p.email, c: seed.companies.find((c) => c.id === p.co)?.fields.name ?? "Nowhere Made Up", p: p.title ?? "CEO" });
const file = (...ps: P[]) => ({ linkedin: { at: ago(1), skipped: 0, rows: ps.map(row) } });
const csv = (...ps: P[]) => ({ csv: { at: ago(1), skipped: 0, rows: ps.map((p) => ({ n: p.name, c: row(p).c, t: p.title ?? "CEO", e: p.email })) } });
const SCOPES = ["contacts.readonly", "calendar.events.readonly", "gmail.metadata"].map((x) => `https://www.googleapis.com/auth/${x}`);
/** A Google account that has these people: saved contacts, meetings or messages. */
const google = (kind: "con" | "cal" | "gm", ...ps: P[]) => {
  const src = { con: "contacts", cal: "calendar", gm: "gmail" }[kind];
  const person = (p: P) => ({ key: p.email, email: p.email, name: p.name, title: p.title ?? "CEO", meetings: kind === "cal" ? 14 : 0, ...(kind === "gm" ? { emails: 30 } : {}), saved: kind === "con", src: [src], first: "2025-01-02", last: ago(1).slice(0, 10) });
  const companies: Any = {};
  for (const p of ps) if (p.co) (companies[p.co] ??= { contacts: 1, meetings: 14, emails: 30, people: [] }).people.push(person(p));
  const loose = ps.filter((p) => !p.co).map(person);
  return { google: { token: "sealed", email: "own@example.com", scopes: SCOPES, connectedAt: ago(20), status: "ok" }, [kind]: { at: ago(1), companies, unmatched: loose.length, real: ps.length, loose } };
};

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const C = await import("../lib/growCore.ts");
  const L = await import("../lib/paths/layers.ts");
  const Pods = await import("../lib/pods/index.ts");
  const PC = await import("../lib/pods/core.ts");
  const Paths = await import("../lib/paths/index.ts");
  const Links = await import("../lib/paths/links.ts");
  const ev = await import("../lib/notify/events.ts");
  const N = await import("../lib/notify/index.ts");
  const V1 = await import("../lib/workflows/run.ts");
  const V2 = await import("../lib/workflows/graphRun.ts");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const seed0 = await t.loadSeed();
  const pub = (id: string) => T.pubId(id);
  await S();
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await N.settled();
      await new Promise((r) => setTimeout(r, 8));
    }
  };
  /** A new world. Each is later than the last by more than any pause Merlin keeps between looks. */
  const world = async (f: (s: Any) => void) => {
    now += 2 * 3600_000;
    out.length = 0;
    L.forgetSights();
    await T.mutate((x) => {
      const s = x as unknown as Any;
      for (const k of ["paths", "network", "grow", "inbox", "pipeline", "pods", "workflows", "leaders", "leaderArrivals", "integrations", "alertPrefs", "alertWatch", "alertLog", "follows", "notifyLog"]) delete s[k];
      Object.assign(s, { unlocks: {}, follows: {}, network: {}, paths: {}, pipeline: {}, conversations: [], seen: Object.fromEntries(members.map((m) => [m.id, ago(1)])), profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true, title: m.title, function: m === ADA ? "Sales" : m === BEA ? "Marketing" : "Finance" }])) });
      s.grow = C.emptyGrow();
      f(s);
    });
  };
  const tick = async () => {
    now += 6 * MIN;
    await G.growTick(now, "https://post.example.com");
    await settle();
  };
  const bells = (s: Any, id: string, pre: string) => ((s.inbox?.[id] ?? []) as { id: string; line: string; sub?: string }[]).filter((x) => x.id.startsWith(pre));
  /** All that Merlin tells either of the two about the other. */
  const told = async () => {
    const s = await S();
    return JSON.stringify({ pairs: C.pairsOf(s.grow).map((p) => [p.a, p.b].sort()), ada: bells(s, ADA.id, "known-pair:").map((x) => [x.line, x.sub]), bea: bells(s, BEA.id, "known-pair:").map((x) => [x.line, x.sub]), mail: mailsNow().map((m) => [m.to, m.subject, m.text.replace(/https?:\S+/g, "")]).sort() });
  };

  /* ---------- 1 ---------- */
  console.log("\n1. You already know each other: every mix of sources");
  const KINDS = ["none", "file", "csv", "contacts", "calendar", "gmail", "file and contacts"] as const;
  type Kind = (typeof KINDS)[number];
  const knows = (s: Any, me: { id: string }, them: P, k: Kind) => {
    if (k.startsWith("file")) s.paths[me.id] = file(them);
    if (k === "csv") s.paths[me.id] = csv(them);
    if (k.endsWith("contacts")) s.network[me.id] = google("con", them);
    if (k === "calendar") s.network[me.id] = google("cal", them);
    if (k === "gmail") s.network[me.id] = google("gm", them);
  };
  await world(() => {});
  await tick();
  const silent = await told();
  await world((s) => (knows(s, ADA, as(BEA), "file"), knows(s, BEA, as(ADA), "file")));
  await tick();
  const both = await told();
  const mail = mailsNow();
  check("both files: both are told, by bell and one email each", both !== silent && mail.length === 2 && [ADA, BEA].every((m) => mail.some((x) => x.to[0] === m.email && /^You and \w+ know each other$/.test(x.subject))) && JSON.parse(both).ada.length === 1 && JSON.parse(both).bea.length === 1, both);
  for (const a of KINDS)
    for (const b of KINDS) {
      await world((s) => (knows(s, ADA, as(BEA), a), knows(s, BEA, as(ADA), b)));
      if (a === "contacts" && b === "contacts") {
        const mine = Paths.contactsOf(seed0, (await S()) as never, ADA as never, now).contacts;
        check("(the Google account here does hold Bea, for Ada alone)", mine.some((c) => c.member === BEA.id), mine);
      }
      await tick();
      const inFiles = [a, b].every((k) => k.startsWith("file") || k === "csv");
      const got = await told();
      check(`Ada by ${a}, Bea by ${b}: ${inFiles ? "told as by files" : "nothing, as with no source at all"}`, got === (inFiles ? both : silent), got);
    }

  /* ---------- 2 ---------- */
  console.log("\n2. The reason and its number");
  {
    const deal = (id: string, source: string) => ({ id: `pl_${id}`, companyId: "c_deal", stage: "contacted", createdAt: ago(3), updatedAt: ago(3), at: { contacted: ago(3) }, via: source === "gmail" ? { sent: "gmail" } : {}, source, log: [], notes: [], steps: [] });
    const lines = async (src: [string | null, string | null], follow: boolean) => {
      await world((s) => {
        for (const m of [ADA, BEA]) s.profiles[m.id].seatsOff = true;
        knows(s, ADA, { ...as(CAM) }, "file");
        knows(s, CAM, { ...as(ADA) }, "file");
        const put = (id: string, x: string | null) => x && (s.pipeline[id] = { entries: [deal(id, x)] });
        put(ADA.id, src[0]);
        put(CAM.id, src[1]);
        if (follow) (s.follows[ADA.id] = ["c_open"]), (s.follows[CAM.id] = ["c_open"]);
      });
      await tick();
      const s = await S();
      return JSON.stringify({ ada: bells(s, ADA.id, "known-pair:"), cam: bells(s, CAM.id, "known-pair:"), mail: mailsNow().map((m) => m.text.replace(/https?:\S+/g, "")).sort() }).replace(/"at":"[^"]+"/g, "");
    };
    const none = await lines([null, null], false);
    check("no target in common: no message", !/known-pair/.test(none), none);
    const own = await lines(["record", "record"], false);
    check("a deal each opened by hand is a reason (the check can fail)", /known-pair/.test(own), own);
    for (const [name, x] of [["Ada's", ["gmail", "record"]], ["Cam's", ["record", "gmail"]], ["both", ["gmail", "gmail"]]] as [string, [string, string]][]) check(`a deal Gmail opened (${name}) is no reason`, (await lines(x, false)) === none);
    const one = await lines([null, null], true);
    check("one company they both follow: told", /known-pair/.test(one), one);
    check("the number is the same with a deal Gmail opened on both sides", (await lines(["gmail", "gmail"], true)) === one);
    check("and moves for one opened by hand", (await lines(["record", "record"], true)) !== one);
  }

  /* ---------- 3 ---------- */
  console.log("\n3. When Merlin looks");
  {
    await world((s) => {
      knows(s, ADA, as(BEA), "file and contacts");
      knows(s, BEA, as(ADA), "contacts");
    });
    await tick();
    check("one file is not enough", (await told()) === silent);
    await T.mutate((x) => {
      const s = x as unknown as Any;
      s.network[BEA.id].con.at = iso(now);
      s.network[ADA.id].con.at = iso(now);
    });
    await tick();
    check("a new Google sync on both sides: still nothing", (await told()) === silent);
    await T.mutate((x) => void ((x as unknown as Any).paths[BEA.id] = file(as(ADA))));
    await tick();
    check("the second file brings it, worded as in a world without Google", (await told()) === both, await told());
    const n = mailsNow().length;
    await T.mutate((x) => void ((x as unknown as Any).network[ADA.id].con.at = iso(now + 1)));
    await tick();
    check("told once", mailsNow().length === n);
    await T.mutate((x) => void delete (x as unknown as Any).paths[BEA.id]);
    await tick();
    check("Bea takes the file back: the pair goes, though both still have each other in Google", C.pairsOf((await S()).grow).length === 0, (await S()).grow.pairs);
  }

  /* ---------- 4 ---------- */
  console.log("\n4. Pairs kept from before");
  {
    await world((s) => {
      knows(s, ADA, as(BEA), "contacts");
      knows(s, BEA, as(ADA), "contacts");
      s.paths[ADA.id] = file(as(CAM));
      s.paths[CAM.id] = file(as(ADA));
      s.grow.pairs = [{ a: ADA.id, b: BEA.id, at: ago(5), told: ago(5), reason: "x" }, { a: ADA.id, b: CAM.id, at: ago(5) }, { a: "mem_left", b: "mem_gone", at: ago(5) }];
      s.grow.swept = { [ADA.id]: `${ago(1)}|x|${ago(1)}|`, [CAM.id]: `||${ago(1)}|` };
    });
    const before = (await S()) as Any;
    const linksOf = (s: Any, id: string) => JSON.stringify([...Links.linksOf(seed0, s as never, { id } as never).keys()]);
    const connected = linksOf(before, ADA.id);
    check("until looked at, one counts nowhere", C.pairsOf(before.grow).length === 0 && !connected.includes(BEA.id) && C.growHealth(before.grow).pairs === 0, connected);
    const lines: string[] = [];
    const log = console.log;
    console.log = (...a: unknown[]) => void lines.push(a.join(" "));
    await tick();
    console.log = log;
    const s = await S();
    check("the one from Google goes, the one from files stays", JSON.stringify(s.grow.pairs.map((p: Any) => [p.a, p.b].sort())) === JSON.stringify([[ADA.id, CAM.id].sort()]), s.grow.pairs);
    check("nobody is told by the check", mailsNow().length === 0 && !members.some((m) => bells(s, m.id, "known-pair:").length), mailsNow().length);
    const said = lines.filter((l) => l.startsWith("grow:"));
    check("one line, counts only", said.length === 1 && said[0] === "grow: 3 earlier pairs checked, 1 kept, 2 dropped (1 of those were told)", lines);
    lines.length = 0;
    console.log = (...a: unknown[]) => void lines.push(a.join(" "));
    await tick();
    console.log = log;
    check("and only once", !lines.some((l) => l.startsWith("grow:")), lines);
    check("connected with the one from files", linksOf(s, ADA.id).includes(CAM.id) && !linksOf(s, ADA.id).includes(BEA.id));
  }

  /* ---------- 5 ---------- */
  console.log("\n5. A connection's line of sight");
  {
    const X: P = { name: "Xia Sightmade", email: "xia@sight-mail.co", title: "CRO", co: "c_sight" };
    const O: P = { name: "Oona Openmade", email: "oona@open-mail.co", title: "CEO", co: "c_open" };
    const Q: P = { name: "Quy Openmade", email: "quy@open-mail.co", title: "Engineer", co: "c_open" };
    const seen = async (f: (s: Any) => void) => {
      await world((s) => {
        s.profiles[BEA.id].sightShare = true;
        s.grow.pairs = [{ a: ADA.id, b: BEA.id, at: ago(1), files: true }];
        for (const c of seed.companies) s.unlocks[`${c.id}.identity`] = [ADA.id, ...(c.id === "c_sight" ? [BEA.id] : [])];
        f(s);
      });
      const m = L.warmLayersOf(seed0, (await S()) as never, ADA as never, now);
      return JSON.stringify([...m.cos].filter(([, c]) => c.sight.length).map(([id, c]) => [id, c.sight]).sort());
    };
    const base = await seen(() => {});
    check("someone in Bea's file: Ada sees that Bea can reach the company (the check can fail)", (await seen((s) => void (s.paths[BEA.id] = file(X)))) !== base);
    for (const k of ["con", "cal", "gm"] as const) check(`someone only in Bea's Google (${k}): Ada sees nothing`, (await seen((s) => void (s.network[BEA.id] = google(k, X)))) === base);
    const locked = await seen((s) => {
      s.paths[BEA.id] = file(Q);
      s.billing = { members: { [BEA.id]: { trialStartedAt: ago(60), trialEndsAt: ago(39) } }, events: [], payments: [], ended: [] };
      s.network[BEA.id] = google("con", O);
    });
    const plain = await seen((s) => {
      s.paths[BEA.id] = file(Q);
      s.billing = { members: { [BEA.id]: { trialStartedAt: ago(60), trialEndsAt: ago(39) } }, events: [], payments: [], ended: [] };
    });
    check("a company only Google opened for Bea says no more than without it", locked === plain, [locked, plain]);
    await T.mutate((x) => void delete (x as unknown as Any).billing);
  }

  /* ---------- 6 ---------- */
  console.log("\n6. Pods");
  {
    const day = now;
    now = Date.parse("2027-01-12T15:00:00Z");
    const X: P = { name: "Xia Sightmade", email: "xia@sight-mail.co", title: "CRO", co: "c_sight" };
    const Y: P = { name: "Yan Dealmade", email: "yan@deal-mail.co", title: "CFO", co: "c_deal" };
    const POD = "pod_ownnames";
    const DEAL = pub("c_deal");
    const set = (f: (s: Any) => void) =>
      world((s) => {
        for (const c of seed.companies) s.unlocks[`${c.id}.identity`] = members.map((m) => m.id);
        const p = PC.newPod(POD, "Made up pod", ADA.id, null, "k", ago(5)) as unknown as Any;
        p.members = [ADA, BEA].map((m) => ({ ...p.members[0], id: m.id, at: ago(5), share: true, named: true }));
        s.pods = { list: [p], share: {} };
        s.paths[BEA.id] = file(X);
        // Both joined with 1.8, with what they have at Google now, unless the case says otherwise.
        s.grow.agreed = { [ADA.id]: true, [BEA.id]: true };
        f(s);
        for (const id of Object.keys(s.grow.agreed)) if (s.grow.agreed[id] === true) s.grow.agreed[id] = { v: "1.8", at: ago(1), how: "join", google: [s.network[id]?.google?.connectedAt, s.network[id]?.gmail?.connectedAt].filter(Boolean).map((link) => ({ link, at: ago(1) })) };
      });
    /** Everything a member reads of the pod. */
    const seen = async (tok = ADA.token) => {
      const [pod, mate, reach] = [await Pods.podView(tok, POD), await Pods.mateView(tok, POD, pub(tok === BEA.token ? ADA.id : BEA.id)), await Pods.reachView(tok, POD, "", "")];
      return JSON.stringify({ pod, mate, reach }).replace(/"([A-Za-z]*[aA]t|stamp|linkUntil)":"[^"]*"/g, "");
    };
    const read = async (f: (s: Any) => void) => (await set(f), seen());
    const share = (s: Any, id: string, v: boolean | null) => void (s.pods.list[0].members.find((m: Any) => m.id === id).share = v);
    const names = process.env.RN_POD_REACH;
    const base = await read(() => {});
    check("someone in Bea's file reaches Ada", base.includes("Xia Sightmade") && !base.includes("Yan"), base.slice(0, 600));

    // 1. Only once they agreed, with the Google switch on and that connection in what they agreed to.
    const goog = (k: "con" | "cal" | "gm" = "con") => (s: Any) => void (s.network[BEA.id] = google(k, X, Y, as(CAM)));
    for (const k of ["con", "cal", "gm"] as const) check(`Bea agreed, Google on (${k}): her pod sees them`, (await read(goog(k))).includes(DEAL));
    check("names on: never an address", !/@|-mail\.co/.test(await read(goog())), (await seen()).match(/.{80}(@|-mail\.co).{20}/)?.[0]);
    const noAgree = (s: Any, id: string) => void delete s.grow.agreed[id];
    for (const [say, f] of [["not agreed, no answer to the pod", (s: Any) => (noAgree(s, BEA.id), share(s, BEA.id, null))], ["agreed, and said no to the pod", (s: Any) => share(s, BEA.id, false)]] as const) {
      const without = await read(f);
      check(`Bea: ${say}: Ada reads the same with her Google and without`, (await read((s) => (goog()(s), f(s)))) === without && !without.includes(DEAL) && !without.includes("Xia"));
    }
    const counted = await read((s) => (goog()(s), noAgree(s, BEA.id)));
    check("Bea said yes to a count and hasn't agreed: a count, never who", counted.includes(DEAL) && !/Yan|Xia|"CFO"|"CRO"/.test(counted));
    check("Ada hasn't agreed: Bea's own agreement decides, so Ada reads who", (await read((s) => (goog()(s), noAgree(s, ADA.id), share(s, ADA.id, null)))).includes("Yan Dealmade"));
    // Google connected without its line: nothing from it by name, not even that someone is known there. The file still shows.
    for (const k of ["con", "cal", "gm"] as const) {
      const bare = (s: Any) => void (s.grow.agreed[BEA.id] = { v: "1.8", at: ago(1), how: "join", google: [{ link: "2020-01-01T00:00:00.000Z", at: ago(1) }] });
      const out = await read((s) => (goog(k)(s), bare(s)));
      check(`Google connected without the line (${k}): nothing from it, and the file's people as before`, out === (await read(bare)) && !out.includes(DEAL) && out.includes("Xia Sightmade"));
    }
    const two = (bea: boolean | null) => (s: Any) => {
      goog()(s);
      const q = structuredClone(s.pods.list[0]);
      q.id = "pod_other";
      s.pods.list.push(q);
      share(s, BEA.id, bea);
    };
    check("a no to one pod stays, and the other still sees who", !(await read(two(false))).includes(DEAL) && JSON.stringify(await Pods.podView(ADA.token, "pod_other")).includes(DEAL));

    // 2. Names off: a count at a company, and nothing about who or how.
    delete process.env.RN_POD_REACH;
    const counts = await read(goog());
    const row = (await Pods.mateView(ADA.token, POD, pub(BEA.id))).rows.find((r) => r.company.id === DEAL);
    check("names off: a count at the company", row?.tie.title === "1 person" && row.tie.label === null && row.key === null, row);
    check("and never a name, a title, an address or how", !/Yan|deal-mail|"CFO"|Xia|sight-mail|google|gmail|calendar/i.test(counts), counts.match(/.{60}(Yan|deal-mail|"CFO"|Xia|google|gmail|calendar).{60}/i)?.[0]);
    const how = async (k: "con" | "cal" | "gm") => read(goog(k));
    check("the same words whether saved, met or emailed", (await how("con")) === (await how("cal")) && (await how("cal")) === (await how("gm")));
    if (names) process.env.RN_POD_REACH = names;

    // 3. Off, out, or disconnected: gone on the next read.
    const gone = async (name: string, act: () => Promise<unknown>) => {
      const before = await read(goog());
      await act();
      const after = await seen();
      check(`${name}: gone on the next read`, before.includes(DEAL) && !after.includes(DEAL) && !after.includes("Yan") && after.includes("Xia Sightmade"), after.slice(0, 200));
    };
    await gone("the Google switch off", () => Pods.podAct(BEA.token, { op: "source", source: "google", on: false }));
    check("and she reads her own as before", (await seen(BEA.token)).includes(DEAL));
    await gone("Google disconnected", () => t.tableInternals.mutate((s) => void delete (s as unknown as Any).network[BEA.id]));
    await read(goog());
    await Pods.podAct(BEA.token, { op: "leave", pod: POD });
    const left = JSON.stringify([await Pods.podView(ADA.token, POD), await Pods.reachView(ADA.token, POD, "", "")]);
    check("Bea left the pod: gone on the next read", !left.includes(DEAL) && !left.includes("Yan"), left.slice(0, 200));
    const off = { google: false, file: true, hidden: [] };
    const plain = await read((s) => void (s.pods.share[BEA.id] = off));
    check("switched off, someone the file has too reads as the file has them", (await read((s) => (goog("con")(s), (s.pods.share[BEA.id] = off)))) === plain);

    // Hidden is hidden, whichever source they came from.
    const keyIn = async (f: (s: Any) => void) => (await set(f), Paths.contactsOf(seed0, (await S()) as never, BEA as never, now).contacts.find((c) => c.name === X.name)!.key);
    const both = (s: Any) => void (s.network[BEA.id] = google("con", X));
    const keys = [await keyIn(both), await keyIn(() => {})];
    for (const k of keys) check("hidden under one source's key, now in both: hidden", !(await read((s) => (both(s), (s.pods.share[BEA.id] = { google: true, file: true, hidden: [k] })))).includes("Xia"));
    const only = (s: Any) => (both(s), void delete s.paths[BEA.id]);
    for (const [from, to, a, b] of [["Google", "the file", only, () => {}], ["the file", "Google", () => {}, only]] as const) {
      const k = await keyIn(a);
      await Pods.podAct(BEA.token, { op: "hide", key: k, on: true });
      const { share } = (await S()).pods;
      check(`hidden while only in ${from}, now only in ${to}: hidden`, !(await read((s) => (b(s), (s.pods.share = structuredClone(share))))).includes("Xia"));
    }
    await set(both);
    await Pods.podAct(BEA.token, { op: "hide", key: keys[0], on: true });
    const hid = !(await seen()).includes("Xia");
    await Pods.podAct(BEA.token, { op: "hide", key: keys[0], on: false });
    check("Hide, then Show again", hid && (await seen()).includes("Xia Sightmade"));

    // What she reads under What you share.
    await set((s) => void (s.network[BEA.id] = google("con", Y)));
    const sv = await Pods.shareView(BEA.token);
    check("What you share counts both sources", sv.google === true && sv.counts.google === 1 && sv.counts.file === 1, sv.counts);

    // 4. A pod is the only place: the same two members, never told they know each other, and no email from it.
    const pod4 = async (f: (s: Any) => void) => {
      await set((s) => {
        s.network[BEA.id] = google("con", as(ADA));
        s.network[ADA.id] = google("con", as(BEA));
        f(s);
      });
      await seen();
      await seen(BEA.token);
      await tick();
      return (await S()) as Any;
    };
    const s4 = await pod4(() => {});
    check("pod-mates who said yes, each in the other's Google: not told they know each other", !C.pairsOf(s4.grow).length && !mailsNow().some((m) => /know each other/.test(m.subject)), s4.grow.known);
    const s5 = await pod4((s) => {
      s.paths[ADA.id] = file(as(BEA));
      s.paths[BEA.id] = file(as(ADA));
    });
    check("each in the other's file: told", C.pairsOf(s5.grow).length === 1);
    now = day;
  }

  /* ---------- 7 and 8 ---------- */
  const DANA: P = { name: "Dana Movemade", email: "dana@old-mail.co", title: "Sales Director", co: "c_old" };
  const SLACK = "https://hooks.slack.com/services/" + "T0001TEST/B0001TEST/abcdefghijklmnopqrstWXYZ";
  const HOOK = "https://93.184.216.34/hook-abc";
  const untimed = (x: unknown) => JSON.stringify(x).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "");
  const moved = async (f: (s: Any) => void) => {
    const leader = () => ({ status: "found", checkedAt: iso(now - 5 * MIN), ok: true, team: true, functions: { Sales: { level: "VP", kind: "full-time", how: "team page", url: "https://northmade.example/team", seenAt: iso(now - 5 * MIN), name: DANA.name, title: "VP Sales" } } });
    await world((s) => {
      s.unlocks["c_north.identity"] = [ADA.id];
      s.leaders = { c_north: leader() };
      s.leaderArrivals = [{ companyId: "c_north", fn: "Sales", kind: "full-time", level: "VP", at: iso(now - 5 * MIN) }];
      s.alertPrefs = { [ADA.id]: { known: { on: true, email: true, slack: true, bell: true } } };
      s.integrations = { members: { [ADA.id]: { slack: { kind: "slack", url: SLACK, addedAt: ago(9) }, webhook: { kind: "webhook", url: HOOK, addedAt: ago(9) } } }, stats: { sent: {}, failed: 0 } };
      s.alertWatch = { at: iso(now - 20 * MIN), members: {} };
      f(s);
    });
    await ev.afterWatch(now, "https://post.example.com");
    await settle();
    const s = await S();
    return { s, bell: (s.inbox?.[ADA.id] ?? []) as { id: string; line: string }[], mail: mailsNow().filter((m) => m.to[0] === ADA.email), slack: out.filter((x) => x.url === SLACK), hook: out.filter((x) => x.url === HOOK) };
  };
  const said = (r: Awaited<ReturnType<typeof moved>>) => untimed({ mail: r.mail.map((m) => [m.subject, m.text.replace(/https?:\S+/g, "")]), slack: r.slack.map((x) => x.body.replace(/https?:[^"\s|>]+/g, "")), hook: r.hook.map((x) => x.body.replace(/https?:[^"\s]+/g, "")) });

  console.log("\n7. Someone you know changed jobs: the alert");
  {
    const f = await moved((s) => void (s.paths[ADA.id] = file(DANA)));
    check("in the file: the bell, the email and Slack, by name", f.bell.some((x) => x.line.includes("Dana Movemade")) && f.mail.length === 1 && f.mail[0].text.includes("Dana Movemade") && f.slack.length === 1 && f.slack[0].body.includes("Dana"), { bell: f.bell, out: out.map((x) => x.url), mail: f.mail.map((m) => m.subject) });
    for (const k of ["con", "cal", "gm"] as const) {
      const g = await moved((s) => void (s.network[ADA.id] = google(k, DANA)));
      check(`only in Google (${k}): no email, no Slack, no webhook, not even a line without the name`, !g.mail.length && !g.slack.length && !g.hook.length, said(g));
      if (k === "con") check("and the bell says who, to Ada", g.bell.some((x) => x.line.includes("Dana Movemade")), g.bell);
    }
    const b = await moved((s) => ((s.paths[ADA.id] = file(DANA)), (s.network[ADA.id] = google("con", DANA))));
    check("in both: as from the file alone, word for word", said(b) === said(f), [said(b), said(f)].map((x) => x.slice(-420)));
    const w = await moved((s) => {
      s.network[ADA.id] = google("con", DANA);
      s.alertPrefs[ADA.id].known.every = "daily";
    });
    check("nothing waits for the morning's email either", !JSON.stringify(w.s.alertWatch?.members ?? {}).includes("Dana"), w.s.alertWatch?.members);
  }

  console.log("\n   With their yes (lib/policy/names.ts)");
  {
    const said1 = (link = ago(20), ok = true) => ({ [ADA.id]: { ok, at: ago(1), v: "1.8", link } });
    const agreed = (s: Any, kind: "con" | "cal" | "gm" = "con") => {
      s.network[ADA.id] = { ...google("con", { name: "Someone Elsemade", email: "else@else-mail.co", co: "c_old" }), ...google(kind, DANA) };
      joinedWith18(s, [ADA.id]);
      s.grow.nameOk = said1(s.network[ADA.id].google.connectedAt);
    };
    now = Date.parse("2027-01-12T15:00:00Z");
    const f = await moved((s) => void (s.paths[ADA.id] = file(DANA)));
    const g = await moved((s) => agreed(s));
    const mailOf = (r: typeof f) => untimed(r.mail.map((m) => [m.subject, m.text.replace(/https?:\S+/g, "")]));
    check("a saved contact: the email they get for one in their file, word for word", g.mail.length === 1 && mailOf(g) === mailOf(f), [mailOf(g), mailOf(f)]);
    check("never Slack or a webhook, yes or not", f.slack.length === 1 && !g.slack.length && !g.hook.length, said(g));
    check("and no address of theirs", !/old-mail/.test(JSON.stringify(out)));
    for (const k of ["cal", "gm"] as const) check(`only in a calendar or an email header (${k}): the bell, whatever they said`, !(await moved((s) => agreed(s, k))).mail.length);
    check("one Google kept by itself (Other contacts), never saved: the bell", !(await moved((s) => {
      agreed(s);
      for (const c of Object.values(s.network[ADA.id].con.companies) as Any[]) for (const p of c.people) delete p.saved;
      for (const p of s.network[ADA.id].con.loose) delete p.saved;
    })).mail.length);
    const nots: [string, (s: Any) => void][] = [
      ["said Not now", (s) => void (s.grow.nameOk[ADA.id].ok = false)],
      ["never asked", (s) => void delete s.grow.nameOk],
      ["said yes on an earlier connection", (s) => void (s.grow.nameOk = said1("2025-01-01T00:00:00.000Z"))],
      ["joined before Privacy 1.8, whatever is kept", (s) => void delete s.grow.agreed[ADA.id]],
      ["joined before, with names on in their pods", (s) => void (s.grow.agreed[ADA.id].how = "switch")],
      ["Google access taken away", (s) => void (s.network[ADA.id].google.status = "reconnect")],
    ];
    for (const [name, x] of nots) {
      const r = await moved((s) => (agreed(s), x(s)));
      check(`${name}: the bell only`, !r.mail.length && !r.slack.length && r.bell.length === 1, { mail: r.mail.length, bell: r.bell.length });
    }
    // Taken back between the look and the email: at the gate, and for a line that waits for the morning.
    const { sendCapped } = G;
    await world((s) => agreed(s));
    let asks = 0;
    const r1 = await sendCapped(ADA.id, "alert", { subject: "x", text: "x", html: "x" }, {}, now, () => ++asks < 2);
    check("asked twice, the second time right before it goes; a no gives its place back", r1 === "changed" && asks === 2 && out.length === 0 && !(await S()).grow.cap[ADA.id]?.length, { r1, asks, cap: (await S()).grow.cap });
    const wait = (yes: boolean) =>
      moved((s) => {
        agreed(s);
        s.leaderArrivals = [];
        s.grow.nameOk[ADA.id].ok = yes;
        const q = (id: string, line: string, x: Any) => ({ id, at: ago(1), kind: "known", line, sub: "", href: "/?c=x", alert: "known", name: "Someone you know changed jobs", email: true, ...x });
        s.alertWatch.members = { [ADA.id]: { keys: [], daily: [q("known:1", "Dana Movemade moved", { yes: true }), q("known:2", "Fay Filemade moved", {})] } };
      });
    const kept = await wait(true);
    const back = await wait(false);
    check("a line kept for the morning goes with the yes", kept.mail.length === 1 && kept.mail[0].text.includes("Dana") && kept.mail[0].text.includes("Fay"), kept.mail.map((m) => m.text.slice(0, 300)));
    check("without it only what the file said goes", back.mail.length === 1 && !back.mail[0].html.includes("Dana") && back.mail[0].text.includes("Fay"), back.mail.map((m) => m.text.slice(0, 300)));
  }

  console.log("\n8. Workflows");
  {
    const linear = (s: Any) => (s.workflows = { [ADA.id]: { flows: [{ id: "wf_made1", name: "Tell me", on: true, trigger: "known", scope: { kind: "contacts" }, steps: [{ key: "tell" }], cap: 5, warn: null, createdAt: ago(3), updatedAt: ago(3) }], runs: [], drafts: [], reminders: [], keys: [] } });
    const quiet = (s: Any) => (s.alertPrefs[ADA.id].known = { on: false, email: false, slack: false, bell: false });
    const node = (id: string, type: string, settings: Any = {}) => ({ id, type, name: id, on: true, settings, pos: { x: 0, y: 0 } });
    const steps = ["t", "te", "em", "sl", "wh", "me", "be"];
    const graph = (s: Any) => {
      const v = {
        v: 1, savedAt: ago(3),
        nodes: [node("t", "trig.known", { scope: { kind: "contacts" } }), node("te", "notify.tell"), node("em", "notify.email", { text: "Mail {Line}" }), node("sl", "notify.slack", { text: "Post {Person} {Line}" }), node("wh", "notify.webhook", { text: "Hook {Line}" }), node("me", "notify.me", { text: "Me {Line}" }), node("be", "notify.bell", { text: "Bell {Line}" })],
        edges: steps.slice(1).map((x, i) => ({ id: `e_${i}`, from: steps[i], out: "main", to: x })),
      };
      s.workflows = { [ADA.id]: { flows: [], runs: [], drafts: [], reminders: [], keys: [], graphs: [{ id: "wf_made2", name: "All of it", on: true, cap: 5, warn: null, draft: null, live: v, versions: [], notifyOnFail: true, createdAt: ago(3), updatedAt: ago(3) }] } };
    };
    for (const [name, make, v2] of [["a workflow of steps", linear, false], ["a workflow drawn as a graph", graph, true]] as [string, (s: Any) => void, boolean][]) {
      if (v2) process.env.RN_WORKFLOWS_V2 = "1";
      else delete process.env.RN_WORKFLOWS_V2;
      const f = await moved((s) => (quiet(s), make(s), void (s.paths[ADA.id] = file(DANA))));
      const runs = (r: typeof f) => [...(r.s.workflows?.[ADA.id]?.runs ?? []), ...(r.s.workflows?.[ADA.id]?.graphRuns ?? [])] as Any[];
      check(`${name}, from the file: it ran, and told Ada outside Merlin`, runs(f).length === 1 && f.mail.length + f.slack.length > 0 && (!v2 || f.hook.length > 0) && said(f).includes("Dana"), { runs: runs(f), out: said(f) });
      const g = await moved((s) => (quiet(s), make(s), void (s.network[ADA.id] = google("con", DANA))));
      check(`${name}, from Google alone: it ran, nothing left Merlin`, runs(g).length === 1 && !g.mail.length && !g.slack.length && !g.hook.length, { runs: runs(g).length, out: said(g) });
      check(`${name}: the bell has it, and the run says why`, g.bell.some((x) => x.line.includes("Dana")) && JSON.stringify(runs(g)).includes(V1.IN_APP_ONLY), { bell: g.bell, runs: runs(g) });
      if (v2) check("each email, Slack and webhook step says it was not sent", ["em", "sl", "wh"].every((id) => runs(g)[0].nodes.find((x: Any) => x.node === id)?.status === "skipped") && runs(g)[0].nodes.find((x: Any) => x.node === "be")?.status === "done", runs(g)[0].nodes);
      const b = await moved((s) => (quiet(s), make(s), (s.network[ADA.id] = google("con", DANA)), void (s.paths[ADA.id] = file(DANA))));
      check(`${name}, from both: as from the file alone`, said(b) === said(f), [said(b), said(f)]);
    }
    // Approve, then send, with its own email on.
    const send = (s: Any) => {
      quiet(s);
      graph(s);
      const v = s.workflows[ADA.id].graphs[0].live;
      v.nodes = [v.nodes[0], node("dr", "ai.draft"), node("se", "act.send", { email: true })];
      v.edges = [["t", "dr"], ["dr", "se"]].map(([from, to], i) => ({ id: `e_${i}`, from, out: "main", to }));
    };
    const sf = await moved((s) => (send(s), void (s.paths[ADA.id] = file(DANA))));
    const sg = await moved((s) => (send(s), void (s.network[ADA.id] = google("con", DANA))));
    check("a note that waits for a tap: its email from the file, none from Google alone, the bell both times", sf.mail.length === 1 && sg.mail.length === 0 && [sf, sg].every((r) => r.bell.some((x) => x.id.startsWith("wf2-"))), { f: sf.mail.length, g: sg.mail.length, runs: sf.s.workflows[ADA.id].graphRuns?.[0]?.nodes });
    // A run that waits: answered later, also one kept before Merlin marked it.
    for (const older of [false, true]) {
      const r = await moved((s) => {
        quiet(s);
        graph(s);
        const v = s.workflows[ADA.id].graphs[0].live;
        v.nodes = [v.nodes[0], node("ask", "logic.ask", { question: "Carry on?", email: true }), node("em", "notify.email", { text: "Mail {Line}" }), node("sl", "notify.slack", { text: "Post {Line}" })];
        v.edges = [["t", "ask", "main"], ["ask", "em", "yes"], ["em", "sl", "main"]].map(([from, to, o], i) => ({ id: `e_${i}`, from, out: o, to }));
        s.network[ADA.id] = google("con", DANA);
      });
      const run = r.s.workflows[ADA.id].graphRuns[0];
      if (older)
        await T.mutate((x) => {
          const y = (x as unknown as Any).workflows[ADA.id].graphRuns[0];
          delete y.inApp;
          y.lineOut = "Someone you know";
        });
      const asked = r.mail.length + r.slack.length + r.hook.length;
      await V2.answerRunFull(ADA.id, run.id, "yes");
      await settle();
      const after = (await S()).workflows[ADA.id].graphRuns[0];
      check(`${older ? "a run kept from before" : "a run that waits for a yes"}: nothing left Merlin, before or after it`, run.status === "waiting" && asked === 0 && after.nodes.filter((x: Any) => x.status === "skipped").length === 2 && out.length === 0, { status: run.status, nodes: after.nodes, out: out.map((x) => x.url) });
    }
  }
}

main()
  .catch((e) => check("the suite ran", false, String((e as Error).stack ?? e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
