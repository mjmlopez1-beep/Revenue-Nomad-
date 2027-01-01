/**
 * Checks of the nightly email search (lib/starter, mode "nightly", RN_STARTER_NIGHTLY): off by default, once a UTC day after
 * the read of leadership pages, the newest leaders first, then the older ones, then fractionals nobody tried, with a fifth of
 * the night kept for them and what either side can't use the other's; every rule of
 * the starter emails kept; its credits held at a supplier that never answers, over a restart, in two processes, at midnight
 * and at the month's cap; never at once with an admin's run; counts only in the log and on the admin's card.
 *
 * Nothing leaves the machine: a fake supplier here, and one on 127.0.0.1 for the checks with processes of their own. Every
 * name, company and address is made up.
 *
 *   npx tsx scripts/test-nightly-emails.mts
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const child = process.argv[2] === "child";
const dir = child ? process.argv[3] : mkdtempSync(path.join(tmpdir(), "rn-nightly-"));
const DAY = 86_400_000;
const KEY = Buffer.alloc(32, 7).toString("base64");
const holderKey = (id: string) => `p_${createHmac("sha256", Buffer.from(KEY, "base64")).update(`person:${id}`).digest("hex").slice(0, 20)}`;
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const today = new Date().toISOString().slice(0, 10);
const at = (time: string, days = 0) => new Date(Date.parse(`${today}T${time}:00Z`) + days * DAY);
const NIGHT = at("06:20");
const ON = { RN_STARTER: "1", FIRECRAWL_API_KEY: "fc-made-up", RN_STARTER_NIGHTLY: "500" };

/* ---------- the made-up world: 90 companies with a CEO each, and a few people the rules keep in Merlin ---------- */

const FIRST = ["Vera", "Marcus", "Renee", "Dana", "Theo", "Quinn", "Ines", "Owen", "Priya", "Lars"];
const LAST = ["Tranby", "Bellamy", "Odumah", "Whitlock", "Farrow", "Hollis", "Kestrin", "Marlowe", "Pemberly"];
const ceo = (i: number) => `${FIRST[i % 10]} ${LAST[Math.floor(i / 10)]}`;
const N = 90;
/** Fractionals with a website of their own, beside the three below. */
const F = 60;
const FLAST = ["Ashdown", "Brackley", "Corwin", "Dunmore", "Elsworth", "Fenwick"];
const frac = (i: number) => `${FIRST[i % 10]} ${FLAST[Math.floor(i / 10)]}`;
const siteOf = (name: string) => `${name.toLowerCase().replace(" ", "")}.test`;
const co = (id: string, site: string, hq = "Austin, TX") => ({ id, fields: { name: `Made Up ${id}`, website: site, hq, industry: "Software", employees: "51–200" } });
const seat = (id: string, companyId: string, who: string) => ({
  id, companyId, holderKey: holderKey(id), holderFrom: "public profile",
  fields: { source: "Seat scan", role: "Fractional CMO", function: "Marketing", type: "Fractional", status: "Active", start: "2025-06", operator: who },
});
const contact = (id: string, companyId: string, name: string, extra: Record<string, string> = {}) => ({ id, companyId, engagementId: null, source: "Member", fields: { name, title: "CEO", relationship: "Decision maker", ...extra } });
if (!child) {
  writeFileSync(
    path.join(dir, "seed.json"),
    JSON.stringify({
      builtAt: at("00:00", -3).toISOString(),
      members: [{ id: "m_admin", name: "Ada Adminson", email: "admin-ne@example.com", title: "Founder", token: "tok-admin-ne" }],
      companies: [
        ...Array.from({ length: N }, (_, i) => co(`n${i}`, `co${i}.test`)),
        co("ca", "caco.test", "San Diego, CA"), co("de", "deco.test", "Berlin, Germany"), co("rule", "ruleco.test"), co("off", "offco.test"), co("old", "oldco.test"),
        co("s1", "sone.test"), co("s2", "stwo.test"), co("s3", "sthree.test"), ...Array.from({ length: F }, (_, i) => co(`g${i}`, `gco${i}.test`)),
      ],
      engagements: [seat("e1", "s1", "Nora Fielding"), seat("e2", "s2", "Hugo Lindqvist"), seat("e3", "s3", "Iris Calloway"), ...Array.from({ length: F }, (_, i) => seat(`f${i}`, `g${i}`, frac(i)))],
      contacts: [
        contact("p_cal", "rule", "Cal Ferndale", { location: "Oakland, California" }),
        contact("p_abroad", "rule", "Ada Brightwell", { location: "London, United Kingdom" }),
        contact("p_mail", "rule", "Mia Holloway", { email: "mia@ruleco.test" }),
        contact("p_old", "old", "Olin Prescott"),
        contact("p_e2", "s2", "Hugo Lindqvist", { linkedin: "https://www.linkedin.com/in/hugo-made-up", title: "Advisor" }),
      ],
      ownSites: { [holderKey("e1")]: { site: "norafielding.test", how: "known site" }, ...Object.fromEntries(Array.from({ length: F }, (_, i) => [holderKey(`f${i}`), { site: siteOf(frac(i)), how: "known site" }])) },
    }),
  );
}
for (const k of Object.keys(process.env)) if (/^RN_|^FIRECRAWL|^STRIPE|^RESEND/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_INTEL_SEED_KEY: KEY, RN_ADMIN_EMAILS: "admin-ne@example.com", RN_LOGO_LOOKUP: "off", RN_DIGEST: "0", RN_ID_SECRET: "made-up", RN_FREE_COMPANY: "off" });
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

const table = await import("../lib/table");
const T = table.tableInternals;
const run = await import("../lib/starter/run");
const types = await import("../lib/starter/types");
const store = await import("../lib/starter/store");
const nightMod = await import("../lib/starter/night");

/** A supplier of its own process: every request goes to 127.0.0.1, whatever address it was for. */
const toLocal = (port: string) => ((url: string | URL, init?: RequestInit) => realFetch(`http://127.0.0.1:${port}${new URL(String(url)).pathname}`, init)) as typeof fetch;
if (child) {
  // child <dir> <port> <night|resume> [stale ms]
  const o = { env: ON, fetch: toLocal(process.argv[4]), rateWaits: [], log: () => undefined, now: () => NIGHT.toISOString(), staleMs: Number(process.argv[6]) || undefined };
  const started = process.argv[5] === "resume" ? await run.maybeStarter(o) : await run.maybeNightly(NIGHT.getTime(), o);
  console.log(started ? "started" : "not started");
  const r = await run.starterFlight()?.catch(() => null);
  await T.mutate(() => {}, { durable: true });
  console.log(`end ${r?.stopped ?? "none"}`);
  process.exit(0);
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got).slice(0, 900)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- the fake supplier ---------- */

interface Asked { name: string; id: string }
let asked: Asked[] = [];
let calls = 0;
let balance = 100_000;
type How = "hit" | "miss" | "silent" | "refused" | "unstated";
let how: (name: string) => How = () => "hit";
const answer = (o: { name?: string; domain?: string; linkedin_url?: string }, h: How): { status: number; body: unknown } => {
  if (h === "refused") return { status: 401, body: { success: false } };
  if (h === "miss") return { status: 200, body: { success: true, data: { alexandria: [{ data: { contact: null }, creditsUsed: 0 }] } } };
  if (o.linkedin_url) return { status: 200, body: { success: true, data: { alexandria: [{ data: { email: "hugo@hugoworks.test", email_status: "valid", valid_email: "hugo@hugoworks.test" }, creditsUsed: 2 }] } } };
  return { status: 200, body: { success: true, data: { alexandria: [{ data: { contact: { email: `${o.name!.split(" ")[0].toLowerCase()}@${o.domain}` } }, ...(h === "unstated" ? {} : { creditsUsed: 9 }) }] } } };
};
const fake = (async (url: string | URL, init?: RequestInit) => {
  calls++;
  if (String(url).includes("credit-usage")) return new Response(JSON.stringify({ data: { remainingCredits: balance } }));
  const b = JSON.parse(String(init?.body));
  const id = (init?.headers as Record<string, string>)["x-request-id"];
  if (b.query) {
    asked.push({ name: `search ${b.query}`, id });
    return new Response(JSON.stringify({ success: true, data: { web: [] }, creditsUsed: 2 }));
  }
  const o = b.alexandria.options;
  asked.push({ name: o.name ?? o.linkedin_url, id });
  const h = how(o.name ?? "");
  if (h === "silent") throw new DOMException("made up", "TimeoutError");
  const a = answer(o, h);
  return new Response(JSON.stringify(a.body), { status: a.status });
}) as typeof fetch;

const log: string[] = [];
const loud: string[] = [];
for (const k of ["error", "warn"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => (loud.push(a.map(String).join(" ")), was(...a));
}
let clock = NIGHT;
const opts = { env: ON as Record<string, string | undefined>, fetch: fake, rateWaits: [] as number[], log: (l: string) => void log.push(l), now: () => clock.toISOString() };
const job = async () => (await table.loadState()).starterJob;
const file = () => JSON.parse(readFileSync(nightMod.nightFile(), "utf8")) as { day: string; used: number; month: string; monthUsed: number; run: string };
const tried = (keys: string[]) =>
  T.mutate((s) => {
    const job = (s.starterJob ??= types.emptyStarter());
    for (const k of keys) job.people[k] = { s: "miss", at: at("00:00", -6).toISOString(), g: "dm", c: 0 };
  }, { durable: true });
const fractionalsNow = async () => (await Promise.all([store.frTargets(), store.fpTargets(), store.fsTargets()])).flat();
/** No email found, no night had: everything back to the start. The fractionals were all tried before, but the first `fractionals` with a website, or all of them ("all"). */
const fresh = async (o: { used?: Record<string, unknown>; fractionals?: number | "all" } = {}) => {
  await T.mutate((s) => {
    delete s.starterJob;
    for (const k of Object.keys(s.values)) if (s.values[k].by === types.STARTER_BY) delete s.values[k];
    delete s.spend;
    s.leadersDaily = { day: today, at: at("06:00").toISOString() };
    s.leadersRun = { startedAt: at("06:00").toISOString(), endedAt: at("06:10").toISOString() } as never;
  }, { durable: true });
  for (const f of ["starter-nightly.json", "starter-run.lock", "wide-jobs.json"]) rmSync(path.join(dir, f), { force: true });
  if (o.used) writeFileSync(nightMod.nightFile(), JSON.stringify({ v: 1, day: "", used: 0, month: today.slice(0, 7), monthUsed: 0, run: "", ...o.used }));
  if (o.fractionals !== "all") {
    const open = new Set(range(0, o.fractionals ?? 0).map(frac));
    for (let l = await fractionalsNow(); l.some((t) => !open.has(t.name)); l = await fractionalsNow()) await tried(l.filter((t) => !open.has(t.name)).map((t) => t.key));
  }
  asked = [];
  calls = 0;
  balance = 100_000;
  how = () => "hit";
  clock = NIGHT;
  log.length = 0;
};
const go = async (o: Partial<typeof opts> = {}, nowMs = NIGHT.getTime()) => {
  const started = await run.maybeNightly(nowMs, { ...opts, ...o });
  return { started, run: started ? await run.starterFlight() : null };
};
const paid = (r: { by: Record<string, { credits: number }> } | null | undefined) => Object.values(r?.by ?? {}).reduce((n, c) => n + c.credits, 0);

/* ---------- leaders, as a read saves them ---------- */

const leader = (name: string, day: Date) => ({ level: "C-level", kind: "full-time", how: "team page", url: "https://co.test/team", seenAt: day.toISOString(), name, title: "Chief Executive Officer", rank: 0 });
const readAt = (rows: [string, string][], day: Date) =>
  table.saveLeaders(rows.map(([companyId, name]) => ({ companyId, status: "found", functions: {}, top: leader(name, day), pages: 1, team: true, teamUrl: "https://co.test/team" })) as never, null, day.toISOString());
// 60 older ones 10 days ago, 30 newer ones today, and the older ones' pages read again today: they stay the older ones.
await readAt(range(0, 60).map((i) => [`n${i}`, ceo(i)]), at("06:05", -10));
await readAt([["off", "Otis Farraday"], ["ca", "Cora Winslow"], ["de", "Dieter Vossen"]], at("06:05", -10));
await readAt(range(60, 90).map((i) => [`n${i}`, ceo(i)]), at("06:05"));
await readAt(range(0, 60).map((i) => [`n${i}`, ceo(i)]), at("06:06"));
await T.mutate((s) => {
  const { n0 } = s.leaders as Record<string, { top?: { firstAt?: string; seenAt: string } }>;
  if (n0.top) check("a leader read again keeps the day Merlin first read them", n0.top.firstAt === at("06:05", -10).toISOString() && n0.top.seenAt === at("06:06").toISOString(), n0.top);
});

console.log("\nThe switch");
eq("unset, empty, 0, words, a minus, a fraction: off", [undefined, "", "0", "on", "-5", "12.5", "5e2", "500 "].map((v) => types.nightlyCredits({ RN_STARTER_NIGHTLY: v })), [0, 0, 0, 0, 0, 0, 0, 500]);
eq("a number is the cap, 500 at most", ["40", "500", "501", "99999"].map((v) => types.nightlyCredits({ RN_STARTER_NIGHTLY: v })), [40, 500, 500, 500]);
await fresh();
eq("off: nothing starts", [(await go({ env: { ...ON, RN_STARTER_NIGHTLY: undefined } })).started, (await go({ env: { ...ON, RN_STARTER_NIGHTLY: "yes" } })).started, (await go({ env: { ...ON, RN_STARTER: undefined } })).started, (await go({ env: { ...ON, FIRECRAWL_API_KEY: "" } })).started, calls], [false, false, false, false, 0]);

console.log("\nAfter the read of leadership pages");
await T.mutate((s) => void (s.leadersRun = { startedAt: at("06:00").toISOString(), endedAt: null } as never));
eq("the read still goes on: the night waits", (await go()).started, false);
await T.mutate((s) => void (s.leadersRun = { startedAt: at("06:00", -1).toISOString(), endedAt: at("06:10", -1).toISOString() } as never));
eq("only yesterday's read ended: it waits", (await go()).started, false);
eq("  3 hours after the read was due it goes without it", (await go({ env: { ...ON, RN_STARTER_NIGHTLY: "9" } }, at("09:00").getTime())).started, true);

console.log("\nOne night");
await fresh();
// Someone opted out, someone a member typed in, and someone tried before.
await T.mutate((s) => {
  (s.starterJob ??= types.emptyStarter()).people[store.personKey(ceo(60), "co60.test")] = { s: "miss", at: at("00:00", -6).toISOString(), g: "dm", c: 0 };
});
const seen = async () => {
  const [seed, s] = [await table.loadSeed(), await table.loadState()];
  return T.graph(seed, s);
};
check("the made-up world holds the people", [...(await seen()).contacts.values()].filter((p) => p.site).length >= 90);
how = (n) => (n === ceo(61) ? "miss" : "hit");
let r = await go();
const names = asked.map((a) => a.name);
check("it stops at the cap", r.run?.stopped === "cap" && r.run.mode === "nightly", r.run?.stopped);
check("  500 credits at most, and as many as fit", paid(r.run) === 495, paid(r.run));
eq("  the count on the disk says the same, for the day and the month", [file().day, file().used, file().monthUsed], [today, 495, 495]);
eq("today's leaders come first", names.slice(0, 29).every((n) => range(61, 90).map(ceo).includes(n)), true);
eq("  then the older ones", names.slice(29).every((n) => range(0, 60).map(ceo).includes(n)) && names.length === 56, true);
check("nobody tried before is asked again", !names.includes(ceo(60)));
eq("each person once", new Set(names).size, names.length);
check("each call carries a key without a name", asked.every((a) => /^starter-[A-Za-z0-9_-]{24}$/.test(a.id)));
const s1 = await table.loadState();
check("an email found is on file as Merlin's", Object.entries(s1.values).filter(([k, v]) => k.startsWith("p_site_") && k.endsWith(".email") && v.by === types.STARTER_BY).length === 55);
eq("one line in the log", log.length, 1);
check("  counts only", /^starter emails: Nightly \(495 of 500 credits\)\./.test(log[0]) && !/co\d+\.test|@/.test(log[0]) && !range(0, 90).some((i) => log[0].includes(ceo(i))), log[0]);
eq("the same UTC day: not a second time", (await go()).started, false);
const st = await store.starterStatus({ enabled: true, keySet: true, running: false });
check("the admin's status has it, without a company", st.nightly?.id === r.run?.id && st.nightly?.companiesDone.length === 0 && st.last === null && st.current === null);
const words = types.nightWords(st.nightly!);
eq("the card's lines", words.slice(1), ["56 people asked for", "55 decision maker emails found", "0 fractional emails found", "495 of 500 credits used", "Stopped at the credit cap"]);
check("  one statement each", words.slice(1).every((w) => !/[,:;.]/.test(w)));
const card = readFileSync(new URL("../app/post/AdminStarter.tsx", import.meta.url), "utf8");
check("  named Nightly, in the list that was there", /data-starter-ledger>[\s\S]*data-starter-nightly>\s*Nightly\s*<ul>/.test(card));

check("  the price of an email is read from the one place it is written", /Members open each work email for \{CONTACT_PRICE\} credits\.</.test(card) && !/for \d+ credit/.test(card));

console.log("\nThe next night");
clock = at("06:20", 1);
await T.mutate((s) => {
  s.leadersDaily = { day: clock.toISOString().slice(0, 10), at: at("06:00", 1).toISOString() };
  s.leadersRun = { startedAt: at("06:00", 1).toISOString(), endedAt: at("06:10", 1).toISOString() } as never;
});
const before = new Set(names);
asked = [];
r = await go({}, clock.getTime());
const second = asked.map((a) => a.name);
check("the rest of the older leaders, then people with no date", r.run?.stopped === "done" && second.indexOf("Olin Prescott") > second.findIndex((n) => n === ceo(33)), second);
check("  nobody from the night before", second.every((n) => !before.has(n)));
check("never California, abroad, an email on file", !["Cal Ferndale", "Ada Brightwell", "Mia Holloway", "Cora Winslow", "Dieter Vossen"].some((n) => before.has(n) || second.includes(n)));
clock = at("06:20", 2);
await T.mutate((s) => void (s.leadersDaily = { day: clock.toISOString().slice(0, 10), at: at("06:00", 2).toISOString() }));
await T.mutate((s) => void (s.leadersRun = { startedAt: at("06:00", 2).toISOString(), endedAt: at("06:10", 2).toISOString() } as never));
calls = 0;
log.length = 0;
r = await go({}, clock.getTime());
eq("a night with nobody new: no request at all, 0 credits, one line", [r.started, r.run?.stopped, paid(r.run), calls, log.length], [true, "done", 0, 0, 1]);

console.log("\nA part kept for fractionals");
const isF = (n: string) => range(0, F).some((i) => frac(i) === n);
const split = () => [asked.filter((a) => range(0, 90).some((i) => ceo(i) === a.name)).length, asked.filter((a) => isF(a.name)).length];
eq("100 of 500, a fifth of a lower cap", [500, 50, 9, 3].map(types.nightForFractionals), [100, 10, 1, 0]);
await fresh({ fractionals: F });
r = await go();
eq("plenty of both: 44 leaders (396 of their 400), then 11 fractionals with the rest", [split(), file().used, r.run?.stopped], [[44, 11], 495, "cap"]);
check("  the leaders came first", !asked.slice(0, 44).some((a) => isF(a.name)));
await fresh({ fractionals: F });
await tried(range(10, 90).map((i) => store.personKey(ceo(i), `co${i}.test`)));
await tried([store.personKey("Otis Farraday", "offco.test"), store.personKey("Olin Prescott", "oldco.test")]);
r = await go();
eq("10 leaders left: the fractionals use what they leave", [split(), file().used], [[10, 45], 495]);
await fresh({ fractionals: 2 });
r = await go();
eq("2 fractionals left: the leaders go on with the rest", [split(), file().used], [[53, 2], 495]);
check("  after them", isF(asked[44].name) && isF(asked[45].name) && !isF(asked[46].name));
await fresh();
r = await go();
eq("no fractional left: all of it for the leaders", [split(), file().used], [[55, 0], 495]);
await fresh({ fractionals: F });
r = await go({ env: { ...ON, RN_STARTER_NIGHTLY: "50" } });
eq("a cap of 50: 40 at most for the leaders", [split(), file().used], [[4, 1], 45]);
await fresh({ fractionals: F });
how = (n) => (isF(n) ? "hit" : "silent");
await go({ env: { ...ON, RN_STARTER_NIGHTLY: "100" } });
eq("leaders' lost answers count in their part, never the fractionals'", [split(), file().used], [[8, 3], 99]);
await fresh({ fractionals: F });
{
  // Stopped after the leaders' part, before it was saved in the state: only the file knows of the 396.
  const left = store.newRun({ mode: "nightly", maxCredits: 500, companies: 500, fractionals: 500, profiles: 500, searches: 500 }, NIGHT.toISOString());
  await store.claimRun(left, today);
  writeFileSync(nightMod.nightFile(), JSON.stringify({ v: 1, day: today, used: 396, month: today.slice(0, 7), monthUsed: 396, run: left.id }));
  await run.maybeStarter(opts);
  await run.starterFlight();
  eq("a restart keeps the fractionals' part", [split(), file().used], [[0, 11], 495]);
}
await fresh({ fractionals: "all" });
await tried([...range(0, 90).map((i) => store.personKey(ceo(i), `co${i}.test`)), ...range(0, F).map((i) => store.personKey(frac(i), siteOf(frac(i))))]);
await go();
eq("their website first, then the profile link, then a search", asked.slice(-3).map((a) => a.name), ["Nora Fielding", "https://www.linkedin.com/in/hugo-made-up", 'search "Iris Calloway" fractional']);

console.log("\nOpted out, and added by a member");
await fresh();
await T.mutate((s) => {
  s.contacts.push({ id: "p_added", companyId: "s3", by: "m_admin", at: at("00:00", -1).toISOString() } as never);
  for (const [f, value] of [["name", "Petra Lindholm"], ["title", "CEO"]]) s.values[`p_added.${f}`] = { value, by: "m_admin", at: at("00:00", -1).toISOString(), status: "live" };
});
const asks = async () => (await store.nightTargets()).flatMap((c) => c.people.map((p) => p.name));
const admins = async () => (await store.dmTargets()).flatMap((c) => c.people.map((p) => p.name));
eq("someone a member added: an admin's run only, as before", [(await admins()).includes("Petra Lindholm"), (await asks()).includes("Petra Lindholm")], [true, false]);
check("  someone on a company's website is asked for before Remove my name", (await asks()).includes("Otis Farraday"));
await table.nameOffByName("Otis Farraday", "Made Up off");
check("  and never after", !(await asks()).includes("Otis Farraday") && !(await admins()).includes("Otis Farraday"));

console.log("\nA supplier that never answers");
await fresh();
how = () => "silent";
r = await go();
eq("10 lost answers in a row stop the night, each counted in full", [r.run?.stopped, asked.length, paid(r.run), file().used], ["error", 10, 90, 90]);
await fresh();
let k = 0;
how = () => (++k % 3 ? "silent" : "hit");
r = await go();
check("answers lost here and there: the cap holds with each one counted", r.run?.stopped === "cap" && asked.length === 55 && file().used === 495 && paid(r.run) === 495, [r.run?.stopped, asked.length, file().used]);
await fresh();
how = () => "refused";
r = await go();
eq("a plain refusal costs nothing and stops it", [r.run?.stopped, asked.length, paid(r.run), file().used], ["key", 1, 0, 0]);
await fresh();
how = () => "unstated";
r = await go({ env: { ...ON, RN_STARTER_NIGHTLY: "30" } });
eq("a cap of 30: 3 emails at the listed price", [asked.length, file().used], [3, 27]);

console.log("\nMidnight");
await fresh();
clock = at("23:59");
how = () => {
  if (asked.length === 5) clock = at("00:01", 1);
  return "hit";
};
r = await go({}, at("23:50").getTime());
eq("it ends at midnight, its calls on the day it started", [r.run?.stopped, asked.length, file().day, file().used], ["midnight", 5, today, 45]);
await fresh();
{
  const left = store.newRun({ mode: "nightly", maxCredits: 500, companies: 500, fractionals: 500, profiles: 500, searches: 500 }, at("23:58", -1).toISOString());
  await store.claimRun(left, at("00:00", -1).toISOString().slice(0, 10));
  eq("one left open from the day before", await run.maybeStarter(opts), true);
  const e = await run.starterFlight();
  eq("  ends without a call", [e?.stopped, calls], ["midnight", 0]);
  eq("  and the new day has its own night", (await go({ env: { ...ON, RN_STARTER_NIGHTLY: "9" } })).started, true);
}

console.log("\nThe month");
await fresh({ used: { day: at("06:00", -1).toISOString().slice(0, 10), monthUsed: types.NIGHT_MONTH_MAX - 20, run: "x" } });
r = await go();
eq("20 credits left of the month's 15,500: two emails", [r.run?.stopped, asked.length, file().monthUsed], ["month", 2, types.NIGHT_MONTH_MAX - 2]);
await fresh({ used: { month: "2026-01", monthUsed: types.NIGHT_MONTH_MAX, day: "2026-01-31", run: "x" } });
r = await go({ env: { ...ON, RN_STARTER_NIGHTLY: "9" } });
eq("a new month starts from nothing", [asked.length, file().monthUsed], [1, 9]);
await fresh();
writeFileSync(nightMod.nightFile(), "{ not json");
const l0 = loud.length;
eq("a count that can't be read: nothing starts, never a fresh one", [(await go()).started, calls, (await job())?.current ?? null, loud.length - l0], [false, 0, null, 1]);

console.log("\nThe reserve, the month's budget and the job search");
await fresh();
balance = 5_000 + 25;
r = await go();
eq("25 over the reserve: two emails", [r.run?.stopped, asked.length], ["credits", 2]);
await fresh();
balance = 5_000 + 1_500 + 25;
r = await go({ env: { ...ON, RN_JOBS_WIDE: "1" } });
eq("what the job search may still use today is left for it", [r.run?.stopped, asked.length], ["credits", 2]);
await fresh();
// 95% of it is $4.03: 28 credits past the job search's 4,000, and the brake counts in whole cents.
process.env.RN_SPEND_BUDGET_USD = "4.24";
writeFileSync(path.join(dir, "wide-jobs.json"), JSON.stringify({ v: 1, month: new Date().toISOString().slice(0, 7), monthUsed: 4_000, day: "", dayUsed: 0, firstDone: "x", spent: {}, asked: {}, shelf: {} }));
r = await go();
eq("the job search's credits count in the month's budget", [r.run?.stopped, asked.length], ["budget", 2]);
delete process.env.RN_SPEND_BUDGET_USD;
await fresh();
r = await go({ fetch: (async (u: string | URL, i?: RequestInit) => (String(u).includes("credit-usage") ? new Response("no", { status: 500 }) : fake(u, i))) as typeof fetch });
eq("the credits left can't be read: nothing is asked for", [r.run?.stopped, asked.length], ["balance", 0]);

console.log("\nAn admin's run and the night's");
await fresh();
let open: () => void = () => undefined;
const gate = new Promise<void>((ok) => (open = ok));
const slow = (async (u: string | URL, i?: RequestInit) => (await gate, fake(u, i))) as typeof fetch;
const adminRun = await run.startStarter({ mode: "full", maxCredits: 18, companies: 5, fractionals: 1 }, { ...opts, fetch: slow });
eq("an admin's run goes: the night waits", [adminRun.ok, (await go()).started, (await job())?.nightly ?? null], [true, false, null]);
open();
await run.starterFlight();
let open2: () => void = () => undefined;
const gate2 = new Promise<void>((ok) => (open2 = ok));
const slow2 = (async (u: string | URL, i?: RequestInit) => (await gate2, fake(u, i))) as typeof fetch;
eq("  and goes at a later look the same day", await run.maybeNightly(NIGHT.getTime(), { ...opts, fetch: slow2 }), true);
const no = await run.startStarter({ mode: "pilot", maxCredits: 3000, companies: 100, fractionals: 75 }, opts);
eq("the night goes: an admin's run is refused", no, { ok: false, error: "A run is going already." });
open2();
await run.starterFlight();
const both = await job();
check("each has its own place on the card", both?.last?.mode === "full" && both?.nightly?.last?.mode === "nightly");
eq("the lock is given back", existsSync(path.join(dir, "starter-run.lock")), false);

/* ---------- processes of their own, against a supplier on 127.0.0.1 ---------- */

let serverHow: "hit" | "hang" = "hit";
let hangAfter = Infinity;
const got: { id: string; name: string }[] = [];
const server = createServer((q, a) => {
  let body = "";
  q.on("data", (x) => (body += x));
  q.on("end", () => {
    if (q.url?.includes("credit-usage")) return void a.end(JSON.stringify({ data: { remainingCredits: 100_000 } }));
    const o = JSON.parse(body).alexandria?.options ?? {};
    got.push({ id: String(q.headers["x-request-id"]), name: o.name ?? o.linkedin_url ?? "search" });
    if (serverHow === "hang" && got.length > hangAfter) return;
    setTimeout(() => a.end(JSON.stringify(answer(o.name || o.linkedin_url ? o : { name: "No One", domain: "x.test" }, "hit").body)), 5);
  });
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const port = String((server.address() as AddressInfo).port);
const start = (what: "night" | "resume", stale = 0): { p: ChildProcess; out: () => string; done: Promise<void> } => {
  const p = spawn(process.execPath, [...process.execArgv, process.argv[1], "child", dir, port, what, String(stale)], { stdio: ["ignore", "pipe", "inherit"] });
  let out = "";
  p.stdout!.on("data", (x) => (out += x));
  return { p, out: () => out, done: new Promise((ok) => p.on("exit", () => ok())) };
};
const until = async (ok: () => boolean, ms = 90_000) => {
  for (const end = Date.now() + ms; !ok() && Date.now() < end; ) await new Promise((x) => setTimeout(x, 25));
  return ok();
};
console.log("\nTwo processes");
await fresh();
const [a, b] = [start("night"), start("night")];
await Promise.all([a.done, b.done]);
eq("one of them runs the night", [a.out(), b.out()].filter((x) => /^started$/m.test(x)).length, 1);
check("  55 emails for both together, each person once", got.length === 55 && new Set(got.map((x) => x.id)).size === 55, got.length);
eq("  495 credits counted", file().used, 495);

console.log("\nA server killed in the middle");
await fresh();
got.length = 0;
serverHow = "hang";
hangAfter = 23;
const c1 = start("night", 1_500);
check("it is waiting for an answer when it is killed", await until(() => got.length === 24), got.length);
c1.p.kill("SIGKILL");
await c1.done;
const heldThen = file().used;
eq("the call in the air is counted already", heldThen, 24 * 9);
check("its lock is still there", existsSync(path.join(dir, "starter-run.lock")));
serverHow = "hit";
const early = start("resume", 60_000);
await early.done;
check("  and holds until it is old", /^not started$/m.test(early.out()), early.out());
utimesSync(path.join(dir, "starter-run.lock"), new Date(Date.now() - 10 * 60_000), new Date(Date.now() - 10 * 60_000));
const c2 = start("resume", 1_500);
await c2.done;
check("the next start carries on", /^started$/m.test(c2.out()) && /^end cap$/m.test(c2.out()), c2.out());
const ids = got.map((x) => x.id);
check("  never past the night's 500, the lost ones counted", file().used <= 500 && heldThen + (ids.length - 24) * 9 <= 500, [file().used, ids.length]);
const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
check("  whoever was not saved yet is asked by the same key, so billed once", twice.length <= 10, twice.length);
server.close();

console.log("\nNothing in the log but counts");
check("no name, email or domain in anything said", ![...log, ...loud].some((l) => /@|\.test\b/.test(l) || range(0, 90).some((i) => l.includes(ceo(i)))), loud);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
