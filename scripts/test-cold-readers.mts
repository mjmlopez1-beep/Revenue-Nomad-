/**
 * Every reader of a member's Crystal Ball warms its passes first, so none ever works one out at once on the thread or
 * reads "not ready" as empty (lib/radar/index.ts readyOrLast). Each reader runs on a state whose passes are not kept
 * and cannot be served from before (a privacy change just committed), with no member's last answer on hand, as after a
 * start, under RN_STRICT_PASSES=1: a pass worked out at once throws, and the count (passStats().cold) must not move.
 * Then: a cold start with real companies never yields an empty Crystal Ball, a zero count or a missing way in.
 *
 * Pages (Home, Crystal Ball, Companies' records, Warm paths, Fractionals, peers, a company's ways in, Today, the connector)
 * and jobs (POST /api/table/jobs: grow, signals, workflows, the watch, the radar). Made-up world, in process.
 *
 *   npx tsx scripts/test-cold-readers.mts
 */
import "./after18.mts";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FNS, makeWorld } from "./perf-world.mts";
import { POLICY_ON } from "./policyOn.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 500)}`}`);
};

const W = makeWorld({ companies: 3000, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), {
  RN_SLOW: "off", RN_STRICT_PASSES: "1", RN_PASS_STALE_MIN_MS: "0", RN_GOOGLE: "1", RN_PEOPLE_MOVES: "1", RN_SIGNALS: "on", RN_WORKFLOWS: "on", RN_PATHS: "on", RN_KEEPSAKES: "on",
});
const now = Date.now();
const iso = (d: number) => new Date(now - d * 86_400_000).toISOString();
{
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  st.leaders = Object.fromEntries(W.companies.slice(0, 600).map((c, i) => [c.id, { team: true, teamAt: iso(1), checkedAt: iso(1), readAt: iso(1), status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 200).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: iso(i % 30), seenAt: iso(45) }));
  st.network = Object.fromEntries(W.ACTIVE.map((a, k) => [a.id, { con: { at: iso(1), unmatched: 0, real: 3, companies: Object.fromEntries(W.companies.slice(k * 40, k * 40 + 40).map((c, j) => [c.id, { people: [{ key: `p${k}_${j}@co${j}.example`, name: `Made Up Person ${k}-${j}`, email: `p${k}_${j}@co${j}.example`, saved: true, src: ["con"] }], contacts: 1 }])) } }]));
  writeFileSync(f, JSON.stringify(st));
}
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const Sg = await import("../lib/radar/signals");
const R = await import("../lib/radar/index");
const seed = await T.loadSeed();
const tok = W.ACTIVE[0].token;
const me = async () => T.memberByToken(seed, tok, await T.loadState())!;
const pub = (id: string) => T.tableInternals.pubId(id);
let flip = false;
/** A state whose passes are not kept and cannot be served from before, and no member's last answer on hand. */
const coldAgain = async () => {
  flip = !flip;
  await T.tableInternals.mutate((d) => {
    const p = (d.profiles[W.ACTIVE[20].id] ??= {} as never) as { nameHidden?: boolean };
    if (flip) p.nameHidden = true;
    else delete p.nameHidden;
  });
  R.forgetLastBalls();
};
const readers: [string, () => Promise<unknown>][] = [
  ["Home (Today)", async () => (await import("../lib/today")).todayView(tok)],
  ["the table", async () => T.buildView(tok)],
  ["Crystal Ball", async () => (await import("../lib/movesView")).crystalPage(tok, null, "30d")],
  ["Crystal Ball's public ids", async () => R.crystalPublicIds(tok)],
  ["Companies' records", async () => (await import("../lib/company/records")).companyRecords(tok, W.companies.slice(0, 20).map((c) => pub(c.id)))],
  ["Warm paths", async () => (await import("../lib/paths/ways")).warmView(tok)],
  ["Where you can get in", async () => (await import("../lib/paths/ways")).getInView(tok)],
  ["a company's way in", async () => (await import("../lib/paths/ways")).wayIn(tok, pub(W.companies[3].id))],
  ["a company's ways in (paths)", async () => (await import("../lib/paths")).companyPaths(tok, pub(W.companies[3].id))],
  ["Warm paths' list", async () => (await import("../lib/paths")).pathsView(tok)],
  ["people you know", async () => (await import("../lib/paths")).knownView(tok)],
  ["Fractionals", async () => (await import("../lib/fractionals")).fractionalsView(tok)],
  ["Fractionals on Home", async () => (await import("../lib/fractionals")).fractionalsHome(tok)],
  ["peers", async () => (await import("../lib/peers")).peersView(tok)],
  ["peers on Home", async () => (await import("../lib/peers")).peersHome(tok)],
  ["pipeline", async () => (await import("../lib/pipelineActions")).pipelineViewFor(tok)],
  ["Home's counts", async () => (await import("../lib/counts")).memberCounts(await me())],
  ["first win", async () => (await import("../lib/firstWinView")).firstWinView(tok)],
  ["hiring now", async () => (await import("../lib/hiringNow")).hiringPage(tok, {} as never)],
  ["Your network", async () => (await import("../lib/google")).networkView(tok)],
  ["the connector's member view", async () => (await import("../lib/mcp/view")).memberView(await me())],
  ["Act now", async () => (await import("../lib/signals")).actNowView(tok)],
  ["the jobs (POST /api/table/jobs)", async () => (await import("../lib/jobs")).schedulerTick(Date.now())],
  // The jobs one by one (the tick above runs each at most so often): the mutual sweep, the people a member knows, a pod,
  // and the emails. The four cadence emails and the monthly invites: scripts/test-cold-emails.mts (agent-emails).
  ["grow's mutual sweep", async () => (await import("../lib/grow")).sweepMember((await me()).id, false, "https://post.example.com", Date.now())],
  ["the people a member knows (growth emails)", async () => { const s = await T.loadState(); return (await import("../lib/growMine")).minePeople(seed, s, T.memberByToken(seed, tok, s)!, Date.now()); }],
  ["a pod's share view", async () => (await import("../lib/pods")).shareView(tok)],
  ["Build your first pod email", async () => (await import("../lib/grow")).podMails("https://post.example.com", Date.now())],
  ["the weekly email", async () => T.sendDigests(new Date().toISOString(), "https://post.example.com")],
  ["the Crystal Ball run (radar emails, Slack)", async () => R.runRadar({ now: new Date().toISOString(), origin: "https://post.example.com" })],
];
// The control: on such a state a read that skipped its warm works the pass out at once (refused here).
{
  await coldAgain();
  const s = await T.loadState();
  let err = "";
  try {
    R.crystalCompanyIds(seed, s, T.memberByToken(seed, tok, s)!, Date.now());
  } catch (e) {
    err = e instanceof Error ? e.message : String(e);
  }
  check("the control: a read that skipped its warm is refused on that state", err.includes("cold pass"), err);
}
for (const [name, f] of readers) {
  await coldAgain();
  const c0 = Sg.passStats().cold;
  const errors: string[] = [];
  const err0 = console.error;
  console.error = (...a: unknown[]) => void errors.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(" ").slice(0, 160));
  let err: unknown = null;
  try {
    await f();
  } catch (e) {
    err = e instanceof Error ? e.message : e;
  } finally {
    console.error = err0;
  }
  const coldErr = [err, ...errors].filter((x) => typeof x === "string" && x.includes("cold pass"));
  check(`${name}: warms first, no pass worked out at once`, Sg.passStats().cold === c0 && !coldErr.length, { cold: Sg.passStats().coldKeys.slice(-3), coldErr: coldErr.slice(0, 2) });
}

// A write that reads contacts: a pod intro ask (lib/pods podAct "ask") reads the pod-mate's contacts, which read their
// Crystal Ball. The route warms them first (contactsReady) and the write reads what was warmed, never a pass inside it.
{
  Object.assign(process.env, { RN_PODS: "1", RN_POD_REACH: "1" });
  const P = await import("../lib/pods");
  await T.tableInternals.mutate((d) => void (((d as { grow?: { policy?: unknown } }).grow ??= {}).policy = structuredClone(POLICY_ON)));
  const mate = W.ACTIVE[1];
  const started = (await P.podAct(mate.token, { op: "start", name: "Made up pod" })) as { pod?: string };
  const pod = started.pod!;
  await P.podAct(mate.token, { op: "invite", pod, member: pub(W.ACTIVE[0].id) });
  await P.podAct(tok, { op: "join", pod, share: true, names: true });
  await P.podAct(mate.token, { op: "share", pod, on: true, names: true });
  const s0 = await T.loadState();
  const mateM = T.memberByToken(seed, mate.token, s0)!;
  const { contactsOf, contactsReady } = await import("../lib/paths");
  const shown = (await contactsReady(seed, s0, mateM)).contacts.find((c) => c.companyId && c.src.length);
  /** Cold for contacts too: a privacy change (nothing served from before) and a change Google's lists read (not carried). */
  const coldContacts = async () => {
    await coldAgain();
    await T.tableInternals.mutate((d) => {
      const n = (d as { network?: Record<string, { notPeople?: string[] }> }).network![mate.id];
      n.notPeople = n.notPeople?.length ? [] : ["nobody@made-up.example"];
      const p = (d.profiles[W.ACTIVE[21].id] ??= {} as never) as { nameHidden?: boolean };
      p.nameHidden = !p.nameHidden;
    });
    R.forgetLastBalls();
  };
  // The control: on a cold state the read the write used to do (contactsOf, synchronous) works the pass out (refused here).
  // (Google's companies catch the refusal, so it shows in the count.)
  await coldContacts();
  const k0 = Sg.passStats().cold;
  let err = "";
  try {
    contactsOf(seed, await T.loadState(), mateM);
  } catch (e) {
    err = e instanceof Error ? e.message : String(e);
  }
  check("the control: a pod-mate's contacts read inside a write on a cold state is refused", Sg.passStats().cold > k0 || err.includes("cold pass"), { err, cold: Sg.passStats().cold - k0 });
  // The company locked for the asker (Free): refused, and that read works no pass out either.
  await coldContacts();
  const l0 = Sg.passStats().cold;
  const refused = await P.podAct(tok, { op: "ask", pod, mate: pub(mate.id), key: shown?.key, company: pub(shown?.companyId ?? "") }).then(() => "asked", (e: Error) => e.message);
  check("at a company locked for the asker: refused, no pass worked out at once", /Open this company first/.test(refused) && Sg.passStats().cold === l0, { refused, cold: Sg.passStats().cold - l0 });
  await T.tableInternals.mutate((d) => {
    const at = Date.now();
    const b = (d as unknown as { billing: { members: Record<string, unknown> } }).billing;
    b.members[W.ACTIVE[0].id] = { trialStartedAt: new Date(at - 60 * 864e5).toISOString(), trialEndsAt: new Date(at - 39 * 864e5).toISOString(), proUntil: new Date(at + 30 * 864e5).toISOString(), interval: "month", paidSince: new Date(at - 39 * 864e5).toISOString(), tier: "pro" };
  });
  await coldContacts();
  const c0 = Sg.passStats().cold;
  let said: unknown = null;
  try {
    said = await P.podAct(tok, { op: "ask", pod, mate: pub(mate.id), key: shown?.key, company: pub(shown?.companyId ?? "") });
  } catch (e) {
    said = e instanceof Error ? e.message : e;
  }
  const ok = typeof said === "object" && said !== null && /Asked/.test(String((said as { message?: string }).message));
  check("a pod intro ask on a cold state: warmed before the write, asked, no pass worked out at once", !!shown && ok && Sg.passStats().cold === c0, { shown: !!shown, said, cold: Sg.passStats().coldKeys.slice(-3) });
  delete process.env.RN_PODS;
  delete process.env.RN_POD_REACH;
}

// Writes that decide on Crystal Ball (lib/table.ts perform: a move, an unlock from Crystal Ball): the route warms and reads
// it first; inside the write, the write's own state when its passes are in, else what was warmed (crystalIdsInWrite).
{
  const m = await me();
  /** Cold for the member's days too: a privacy change and a change Crystal Ball reads (its days are not carried). */
  let k = 30;
  const coldBall = async () => {
    await T.tableInternals.mutate((d) => {
      (d.leaderDepartures ??= []).push({ companyId: W.companies[k++].id, fn: "Sales", at: new Date().toISOString(), seenAt: iso(20) } as never);
      const p = (d.profiles[W.ACTIVE[22].id] ??= {} as never) as { nameHidden?: boolean };
      p.nameHidden = !p.nameHidden;
    });
    R.forgetLastBalls();
  };
  await coldBall();
  const c0 = Sg.passStats().cold;
  let errW = "";
  try {
    await T.tableInternals.mutate((d, sd) => void R.crystalCompanyIds(sd, d, T.memberByToken(sd, tok, d)!, Date.now(), { decide: true }));
  } catch (e) {
    errW = e instanceof Error ? e.message : String(e);
  }
  check("the control: Crystal Ball read inside a write on a cold state is refused", Sg.passStats().cold > c0 && errW.includes("cold pass"), { errW });
  // The state moved between the route's warm and the write: the write decides on what was warmed, never a pass.
  const s1 = await T.loadState();
  await R.warmCrystal(seed, s1, m, Date.now());
  const warmed = R.crystalCompanyIds(seed, s1, m, Date.now(), { decide: true });
  await coldBall();
  const c1 = Sg.passStats().cold;
  let got: Set<string> | null = null;
  await T.tableInternals.mutate((d, sd) => void (got = R.crystalIdsInWrite(sd, d, T.memberByToken(sd, tok, d)!, Date.now(), warmed)));
  check("a write after the state moved: decides on the Crystal Ball warmed before it, no pass worked out", got === warmed && warmed.size > 0 && Sg.passStats().cold === c1, { size: warmed.size, same: got === warmed });
  // Through the route: a move at a company in the member's Crystal Ball, on a cold state.
  await coldBall();
  const c2 = Sg.passStats().cold;
  let said: unknown = null;
  try {
    said = await T.perform(tok, { type: "move", id: pub([...warmed][0]), op: "snooze" } as never);
  } catch (e) {
    said = e instanceof Error ? e.message : e;
  }
  check("a move on a cold state: warmed before the write, done, no pass worked out at once", typeof said === "object" && Sg.passStats().cold === c2, { said, cold: Sg.passStats().coldKeys.slice(-3) });
}

// A cold start with real companies: never an empty ball, a zero or a missing way in while the passes are worked out.
{
  await coldAgain();
  const m = await me();
  const s = await T.loadState();
  await R.warmCrystal(seed, s, m, Date.now());
  const ids = R.crystalCompanyIds(seed, s, m, Date.now());
  const fresh = new Set([...R.dayRowsFresh(seed, s, m, Date.now()).byDay.values()].flatMap((rows) => rows.map((x) => x.c)));
  check("a cold start: the member's Crystal Ball is the real one (never an empty one for not ready)", fresh.size > 0 && ids.size === fresh.size, { ids: ids.size, fresh: fresh.size });
  // A later state, passes not ready, the member's last answer on hand: that answer, never empty.
  await T.tableInternals.mutate((d) => void (d.leaderDepartures ??= []).push({ companyId: W.companies[9].id, fn: "Sales", at: new Date().toISOString(), seenAt: iso(20) } as never));
  const s2 = await T.loadState();
  const later = R.crystalCompanyIds(seed, s2, T.memberByToken(seed, tok, s2)!, Date.now());
  check("a later state before its passes: the member's last Crystal Ball, never empty", later.size > 0, { size: later.size });
}

console.log(`cold-readers: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
