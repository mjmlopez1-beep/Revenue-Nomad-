/**
 * How late a member may see a change (lib/fresh.ts, owner's delegate 2026-12-13). In process, on a made-up world
 * (scripts/perf-world.mts, 400 companies); nothing is sent anywhere.
 *
 *   npx tsx scripts/test-fresh.mts      exits 1 on any failure
 *
 *  1. Which members each kind of change reaches at once (lib/table.ts forcedBy): every part that gates privacy or money
 *     (a plan, an unlock, a credit or a credit held, a block, a conversation, a found name, a report, a claim, a hidden
 *     name or an opt-out, where a company or a seat holder is, a row taken away) forces the members it reaches, or
 *     everyone; the quiet ones (a follow, a person added, a fact that is not a place) force nobody.
 *  2. The rule (mayServe): an answer begun before somebody else's quiet change is served for under 3 seconds of that
 *     change and never after; never once the member changed something themself; never once a forcing change reached them.
 *  3. A member's kept heavy read (lib/readShare.ts): served after somebody else's follow, worked out anew after their
 *     own change, after an unlock of theirs, after a plan change, and once the change is 3 seconds old.
 *  4. Warm paths and a company's way in carried across a change they don't read (a follow, credits) are the very
 *     answer worked out anew, and are worked out anew after a change they read; they read no part named blind.
 */
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

const W = makeWorld({ companies: 400, history: false });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PIPE2: "1", RN_MONEY: "1" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};

const T = await import("../lib/table");
const F = await import("../lib/fresh");
const R = await import("../lib/readShare");
const P = await import("../lib/paths");
const Ways = await import("../lib/paths/ways");

const [A, B, C] = [W.ACTIVE[1].id, W.ACTIVE[2].id, W.ACTIVE[3].id];
type S = Record<string, unknown>;
const mutate = (f: (s: S) => void) => T.tableInternals.mutate(f as never);
const arr = (s: S, k: string) => ((s[k] as unknown[] | undefined) ?? []) as Record<string, unknown>[];
const obj = (s: S, k: string) => ((s[k] as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;

/** Who a change forced fresh: "all", or the members whose forced version moved to it (sorted), or [] for nobody. */
async function forcedOf(f: (s: S) => void): Promise<"all" | string[]> {
  const all0 = F.freshStats().forcedAll;
  const before = new Map([A, B, C].map((m) => [m, F.forcedVersion(m)]));
  const n0 = T.stateVersion();
  await mutate(f);
  if (T.stateVersion() === n0) return ["(nothing changed)"];
  if (F.freshStats().forcedAll !== all0) return "all";
  return [A, B, C].filter((m) => F.forcedVersion(m) !== before.get(m)).sort();
}
const same = (got: "all" | string[], want: "all" | string[]) => JSON.stringify(got) === JSON.stringify(want === "all" ? "all" : [...want].sort());
async function expect(name: string, want: "all" | string[], f: (s: S) => void) {
  const got = await forcedOf(f);
  check(`${name}: ${want === "all" ? "everyone at once" : want.length ? `${want.length === 1 ? "that member" : "those members"} at once` : "may be late"}`, same(got, want), { got, want });
}

/* ---------- 1. what forces whom ---------- */
const s0 = (await T.loadState()) as unknown as S;
const someCo = arr(s0, "companies")[0]?.id ?? "c_pf1";
await expect("a follow", [], (s) => void (s.follows = { ...obj(s, "follows"), [A]: [String(someCo)] }));
await expect("a person added", [], (s) => void (s.contacts = [...arr(s, "contacts"), { id: "p_fresh1", by: A, at: new Date().toISOString(), engagementId: null, companyId: "c_pf1" }]));
await expect("a person taken away", "all", (s) => void (s.contacts = arr(s, "contacts").slice(1)));
await expect("a company added", [], (s) => void (s.companies = [...arr(s, "companies"), { id: "c_fresh1", by: A, at: new Date().toISOString(), name: "Freshco" }]));
await expect("a company changed in place", "all", (s) => void (s.companies = arr(s, "companies").map((c) => (c.id === "c_fresh1" ? { ...c, name: "Freshco Two" } : c))));
await expect("a fact that is not a place (industry)", [], (s) => void (s.values = { ...obj(s, "values"), "c_pf1.industry": { v: "SaaS", by: A, at: new Date().toISOString() } }));
await expect("a fact reported (who may see it)", "all", (s) => {
  const v = obj(s, "values") as Record<string, Record<string, unknown>>;
  s.values = { ...v, "c_pf1.industry": { ...v["c_pf1.industry"], status: "reported", reporters: [B] } };
});
await expect("a fact taken away", "all", (s) => {
  const v = { ...(obj(s, "values") as Record<string, unknown>) };
  delete v["c_pf1.industry"];
  s.values = v;
});
for (const field of ["hq", "country", "region", "location", "operator"])
  await expect(`a fact of where or who (${field})`, "all", (s) => void (s.values = { ...obj(s, "values"), [`c_pf2.${field}`]: { v: `x-${field}`, by: A, at: new Date().toISOString() } }));
await expect("an unlock", [A], (s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf3.name": [A] }));
await expect("another member joins an unlock", [B], (s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf3.name": [A, B] }));
await expect("an unlock taken back (a refund)", [A], (s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf3.name": [B] }));
await expect("a credit spent or earned", [A], (s) => void (s.ledger = [...arr(s, "ledger"), { memberId: A, delta: -1, reason: "unlock", at: new Date().toISOString() }]));
await expect("a credit line with no member", "all", (s) => void (s.ledger = [...arr(s, "ledger"), { delta: 1, reason: "made-up", at: new Date().toISOString() }]));
for (const k of ["held", "reportLog", "roleClaims", "seatClaims", "pendingSeats"])
  await expect(`a row of ${k}`, [B], (s) => void (s[k] = [...arr(s, k), { memberId: B, at: new Date().toISOString(), id: `${k}-fresh` }]));
await expect("a plan change", [C], (s) => {
  const b = obj(s, "billing") as { members?: Record<string, unknown> };
  s.billing = { ...b, members: { ...(b.members ?? {}), [C]: { proUntil: new Date(Date.now() + 9e9).toISOString(), tier: "pro", comp: "test" } } };
});
await expect("a payment", [A], (s) => {
  const b = obj(s, "billing") as { payments?: unknown[] };
  s.billing = { ...b, payments: [...(b.payments ?? []), { memberId: A, at: new Date().toISOString(), amount: 1 }] };
});
await expect("a plan ended", [B], (s) => {
  const b = obj(s, "billing") as { ended?: unknown[] };
  s.billing = { ...b, ended: [...(b.ended ?? []), { memberId: B, at: new Date().toISOString() }] };
});
for (const k of ["planOpens", "finds", "found", "network", "paths"]) await expect(`${k} of one member`, [C], (s) => void (s[k] = { ...obj(s, k), [C]: { fresh: Date.now() } }));
await expect("a block (the member and whom they block)", [A, B], (s) => void (s.blocks = { ...obj(s, "blocks"), [A]: [B] }));
await expect("a conversation (both members)", [B, C], (s) => void (s.conversations = [...arr(s, "conversations"), { id: "cv_fresh", a: B, b: C, at: new Date().toISOString(), messages: [] }]));
await expect("an opt-out or a hidden name (profiles)", "all", (s) => {
  const p = obj(s, "profiles") as Record<string, Record<string, unknown>>;
  s.profiles = { ...p, [A]: { ...(p[A] ?? {}), nameHidden: true } };
});
for (const [what, x] of [["an email check mark", { radarEmail: "weekly" }], ["a card saved for later", { ui3Saved: ["c_pf1"] }]] as const)
  await expect(`${what} (the member's own choice)`, [A], (s) => {
    const p = obj(s, "profiles") as Record<string, Record<string, unknown>>;
    s.profiles = { ...p, [A]: { ...(p[A] ?? {}), ...x } };
  });
await expect("whether they take leads (others see it)", "all", (s) => {
  const p = obj(s, "profiles") as Record<string, Record<string, unknown>>;
  s.profiles = { ...p, [A]: { ...(p[A] ?? {}), leadsOff: true } };
});
await expect("names hidden", "all", (s) => void (s.namesHidden = [...((s.namesHidden as string[]) ?? []), A]));
for (const k of ["names", "closures", "forgets", "grow", "flags", "ownEmails", "firmReview", "leaders", "peers"])
  // A copy of the part as it was: what changed in it is not looked at, so any change reaches everyone.
{
  let had = true;
  await expect(`a change to ${k}`, "all", (s) => {
    had = s[k] !== undefined;
    s[k] = Array.isArray(s[k]) ? [...(s[k] as unknown[])] : { ...obj(s, k) };
  });
  if (!had) await mutate((s) => void delete s[k]);
}
await expect("a switch about recorded steps", "all", (s) => void (s.grow = { ...obj(s, "grow"), steps: { off: { [A]: new Date().toISOString() } } }));
await expect("a scan's run", "all", (s) => void (s.scan = { ...obj(s, "scan"), lastRunAt: new Date().toISOString() }));
await expect("a private rate added", [], (s) => void (s.benchRates = [...arr(s, "benchRates"), { id: "b_fresh", memberId: A, fn: "Sales", kind: "monthly", amount: 9000, at: new Date().toISOString() }]));
await expect("a private rate taken away", "all", (s) => void (s.benchRates = arr(s, "benchRates").filter((b) => b.id !== "b_fresh")));
await expect("a part nobody named", "all", (s) => void (s.zzFresh = { at: Date.now() }));

/* ---------- 2. the rule ---------- */
{
  const v0 = T.stateVersion();
  const begun = Date.now() - 10;
  check("an answer of the state as it is now is served", F.mayServe(C, v0, begun, 0).ok && !F.mayServe(C, v0, begun, 0).stale);
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [B]: ["c_pf9"] }));
  // When the first change after v0 landed (a background save may have landed just before the follow).
  const read = Date.now(); // once: a millisecond between two reads moved the start
  const now = read - F.staleAge(v0, read);
  const m = F.mayServe(C, v0, begun, 0, now);
  check("after somebody else's follow: served, marked late", m.ok && m.stale, m);
  check("still served 2.9 seconds after it", F.mayServe(C, v0, begun, 0, now + 2900).ok);
  check("not served 3 seconds after it", !F.mayServe(C, v0, begun, 0, now + F.STALE_MS).ok);
  check("worked out again in the background once a second behind", !F.mayServe(C, v0, begun, 0, now + 10).refresh && F.mayServe(C, v0, begun, 0, now + 1000).refresh);
  check("never once the member changed something after it began", !F.mayServe(C, v0, begun, begun + 5, now).ok);
  const v1 = T.stateVersion();
  await mutate((s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf4.name": [C] }));
  check("never once an unlock of theirs landed", !F.mayServe(C, v1, begun, 0).ok);
  check("an unlock of another member's: still served", F.mayServe(A, v1, begun, 0).ok);
}

/* ---------- 2b. the pages' own line (Home, Today, Crystal Ball) ---------- */
{
  // Two at a time, each on a turn of its own; past RN_PAGE_WAIT_MS a page is told to come back at once, never left waiting and never given an empty answer.
  process.env.RN_PAGE_WAIT_MS = "250";
  let now = 0;
  let most = 0;
  const slow = async () => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 60));
    now--;
    return new Response("{}", { status: 200 });
  };
  const t0 = performance.now();
  const got = await Promise.all(Array.from({ length: 30 }, async (_, i) => {
    const at = performance.now();
    return R.shareResponse(`mem_line${i}`, "page-line", slow, "page").then((r) => r.status, (e) => ((e as { busy?: boolean }).busy ? { told: performance.now() - at } : { told: -1 }));
  }));
  const told = got.filter((x): x is { told: number } => typeof x === "object");
  check("two pages worked out at a time", most === 2, most);
  check("some answered, the rest told to come back, and told at once", got.some((x) => x === 200) && told.length > 0 && told.every((x) => x.told >= 0 && x.told < 200), { answered: got.filter((x) => x === 200).length, told: told.length, ms: Math.round(performance.now() - t0) });
  delete process.env.RN_PAGE_WAIT_MS;
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => R.shareResponse(`mem_wait${i}`, "page-line", slow, "page").then((r) => r.status)));
  check("inside the usual wait, every one of 30 answers", all.every((x) => x === 200));
}

/* ---------- 3. a member's kept heavy read ---------- */
{
  let n = 0;
  const work = async () => ({ status: 200, value: { n: ++n } });
  const read = async (m: string, nowMs = Date.now()) => JSON.parse(String((await R.shareRead(m, "fresh-check", work, nowMs)).body)).n as number;
  const first = await read(A);
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [B]: ["c_pf10"] }));
  check("a read after somebody else's follow is the one kept", (await read(A)) === first);
  check("not once that follow is 3 seconds old", (await read(A, Date.now() + F.STALE_MS + 10)) !== first);
  const kept = await read(A);
  R.forgetReads(A);
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [A]: ["c_pf11"] }));
  check("worked out anew after the member's own change", (await read(A)) !== kept);
  const k2 = await read(A);
  await mutate((s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf5.name": [A] }));
  check("worked out anew after an unlock of theirs (by anyone)", (await read(A)) !== k2);
  const k3 = await read(A);
  await mutate((s) => {
    const b = obj(s, "billing") as { members?: Record<string, unknown> };
    s.billing = { ...b, members: { ...(b.members ?? {}), [A]: { trialStartedAt: new Date(Date.now() - 9e8).toISOString(), trialEndsAt: new Date(Date.now() - 1e8).toISOString() } } };
  });
  check("worked out anew after their plan changed", (await read(A)) !== k3);
}

/* ---------- 4. Warm paths and the way in, carried ---------- */
{
  await P.importConnections(W.ME.token, W.linkedIn(400, "me"));
  const who = async () => (await P.who(W.ME.token))!;
  const fresh = (w: Awaited<ReturnType<typeof who>>) => JSON.stringify(Ways.warmOf(w.seed, { ...w.s } as never, w.m));
  let w = await who();
  const v0 = JSON.stringify(Ways.warmOf(w.seed, w.s, w.m));
  const c0 = Ways.carriedCounts();
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [W.ME.id]: ["c_pf12"] }));
  await mutate((s) => void (s.ledger = [...arr(s, "ledger"), { memberId: A, delta: 1, reason: "made-up", at: new Date().toISOString() }]));
  w = await who();
  const v1 = JSON.stringify(Ways.warmOf(w.seed, w.s, w.m));
  check("Warm paths carried across a follow and a credit", Ways.carriedCounts().warm > c0.warm, [c0, Ways.carriedCounts()]);
  check("the carried Warm paths are the ones worked out anew", v1 === fresh(w) && v1 === v0);
  {
    const f0 = P.foundCarriedCount();
    const a = P.foundFor(w.seed, w.s, w.m, Date.now());
    await mutate((s) => void (s.follows = { ...obj(s, "follows"), [W.ME.id]: ["c_pf14"] }));
    w = await who();
    const b = P.foundFor(w.seed, w.s, w.m, Date.now());
    const anew = P.foundFor(w.seed, { ...w.s } as never, w.m, Date.now());
    const flat = (f: typeof a) => JSON.stringify({ c: [...f.byCompany], k: [...f.byContact], l: [...f.lockedWays], n: [f.matched, f.csvMatched, f.byLink] });
    check("a member's ways in carried across a follow", P.foundCarriedCount() > f0 && b === a);
    check("the carried ways in are the ones worked out anew", flat(b) === flat(anew));
  }
  const id = Ways.companyInternalOf(w.seed, w.s, (JSON.parse(v1).rows?.[0]?.id as string) ?? "");
  if (id) {
    const way0 = JSON.stringify(Ways.wayInOf(w.seed, w.s, w.m, id));
    const c1 = Ways.carriedCounts();
    await mutate((s) => void (s.ledger = [...arr(s, "ledger"), { memberId: A, delta: 1, reason: "made-up", at: new Date().toISOString() }]));
    w = await who();
    const way1 = JSON.stringify(Ways.wayInOf(w.seed, w.s, w.m, id));
    check("a way in carried across a credit", Ways.carriedCounts().way > c1.way);
    check("the carried way in is the one worked out anew", way1 === JSON.stringify(Ways.wayInOf(w.seed, { ...w.s } as never, w.m, id)) && way1 === way0);
    // A follow of that very company: carried, and it says the member follows it now.
    const c3 = Ways.carriedCounts();
    await mutate((s) => void (s.follows = { ...obj(s, "follows"), [W.ME.id]: [id] }));
    w = await who();
    const way2 = Ways.wayInOf(w.seed, w.s, w.m, id);
    check("a way in carried across the member's follow of it", Ways.carriedCounts().way > c3.way);
    check("and it says they follow it, the one worked out anew", way2.following === true && JSON.stringify(way2) === JSON.stringify(Ways.wayInOf(w.seed, { ...w.s } as never, w.m, id)));
  } else check("Warm paths found a company to open", false);
  // The layers behind Home's warm picks, carried the same way (lib/paths/layers.ts).
  {
    const L = await import("../lib/paths/layers");
    const now = Date.now();
    const plain = (x: unknown) => JSON.stringify(x, (_k, y) => (y instanceof Map ? [...y] : y instanceof Set ? [...y] : y));
    L.warmLayersOf(w.seed, w.s, w.m, now);
    const n0 = L.layersCarriedCount();
    await mutate((s) => void (s.follows = { ...obj(s, "follows"), [C]: ["c_pf_layers"] }));
    w = await who();
    const kept = L.warmLayersOf(w.seed, w.s, w.m, now);
    check("warm paths by layer: carried across someone's follow, the ones worked out anew", L.layersCarriedCount() === n0 + 1 && kept.counts.paths > 0 && plain(kept) === plain(L.warmLayersOf(w.seed, { ...w.s } as never, w.m, now)), { carried: L.layersCarriedCount() - n0, counts: kept.counts });
    // Someone who has been here before comes back (lib/table.ts touch writes `seen`): kept. Someone here for the first time: not.
    const who1 = T.tableInternals.memberIndex(w.seed, w.s).all.find((m) => m.id !== W.ME.id && !obj(w.s, "seen")[m.id] && !(obj(w.s, "ips")[m.id] as unknown[] | undefined)?.length)!.id;
    const visit = (at: string) => mutate((s) => void (s.seen = { ...obj(s, "seen"), [who1]: at }));
    await visit(new Date(now - 9e7).toISOString());
    w = await who();
    check("someone here for the first time: worked out again", L.warmLayersKept(w.seed, w.s, w.m, now) === null);
    L.warmLayersOf(w.seed, w.s, w.m, now);
    const f1 = P.foundFor(w.seed, w.s, w.m, now);
    await visit(new Date(now).toISOString());
    w = await who();
    const again = L.warmLayersKept(w.seed, w.s, w.m, now);
    check("a member coming back keeps everyone's ways in and layers, the ones worked out anew", !!again && P.foundFor(w.seed, w.s, w.m, now) === f1 && plain(again) === plain(L.warmLayersOf(w.seed, { ...w.s } as never, w.m, now)), { kept: !!again });
    await mutate((s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf14.name": [W.ME.id] }));
    w = await who();
    check("warm paths by layer: worked out again after a change they read (an unlock)", L.warmLayersKept(w.seed, w.s, w.m, now) === null);
    // Add to pipeline, a stage moved: the member's own deals are none of it.
    L.warmLayersOf(w.seed, w.s, w.m, now);
    const f2 = P.foundFor(w.seed, w.s, w.m, now);
    await mutate((s) => void (s.pipeline = { ...obj(s, "pipeline"), [W.ME.id]: { entries: [{ id: "pe_made_up", companyId: "c_pf12", stage: "target", at: new Date(now).toISOString(), addedAt: new Date(now).toISOString() }] } }));
    w = await who();
    const kept2 = L.warmLayersKept(w.seed, w.s, w.m, now);
    check("the member's own new target keeps their ways in and layers, the ones worked out anew", !!kept2 && P.foundFor(w.seed, w.s, w.m, now) === f2 && plain(kept2) === plain(L.warmLayersOf(w.seed, { ...w.s } as never, w.m, now)));
    // A deal won: that company is theirs and open from now on, so both are worked out again.
    await mutate((s) => void (s.billing = { ...obj(s, "billing"), members: { ...obj(obj(s, "billing"), "members"), [W.ME.id]: { trialStartedAt: new Date(now - 9e7).toISOString(), trialEndsAt: new Date(now + 9e8).toISOString() } } }));
    w = await who();
    L.warmLayersOf(w.seed, w.s, w.m, now);
    const f3 = P.foundFor(w.seed, w.s, w.m, now);
    const won = P.wonKey(w.s, W.ME.id);
    await mutate((s) => void (s.pipeline = { ...obj(s, "pipeline"), [W.ME.id]: { entries: [{ id: "pe_made_up", companyId: "c_pf12", stage: "won", dates: { won: new Date(now).toISOString() }, at: new Date(now).toISOString() }] } }));
    w = await who();
    check("the member's own deal won: worked out again", P.wonKey(w.s, W.ME.id) !== won && L.warmLayersKept(w.seed, w.s, w.m, now) === null && P.foundFor(w.seed, w.s, w.m, now) !== f3);
    // A member with nothing of their own and no connection: said at once, and the whole way of working it out says the same.
    const idx = T.tableInternals.memberIndex(w.seed, w.s);
    const none = idx.all.filter((m) => L.noWarmPath(w.seed, w.s, m)).slice(0, 12);
    const same = none.every((m) => {
      const f = P.foundFor(w.seed, w.s, m, now);
      return !f.byContact.size && !f.contacts.size && !f.lockedWays.size && !L.warmLayersOf(w.seed, w.s, m, now).cos.size;
    });
    check("a member with no contacts and no connections has no warm path, without their ways in worked out", none.length > 3 && same && !L.noWarmPath(w.seed, w.s, w.m), { none: none.length });
    Ways.warmOf(w.seed, w.s, w.m);
  }
  const c2 = Ways.carriedCounts();
  await mutate((s) => void (s.unlocks = { ...obj(s, "unlocks"), "c_pf13.name": [W.ME.id] }));
  w = await who();
  Ways.warmOf(w.seed, w.s, w.m);
  check("not carried across a change it reads (an unlock)", Ways.carriedCounts().warm === c2.warm);
  // A client typed in Money changes nothing there, until its company is one their own tap put on Merlin: that one is theirs to open.
  const inMoney = (made?: string) =>
    mutate((s) => void ((s as unknown as { money: object }).money = { [W.ME.id]: { clients: [{ id: "mc_f", name: "Kvandal Works", terms: [], at: new Date().toISOString(), ...(made ? { made } : {}) }] } }));
  const c3 = Ways.carriedCounts();
  await inMoney();
  w = await who();
  Ways.warmOf(w.seed, w.s, w.m);
  check("carried across a client typed in Money", Ways.carriedCounts().warm === c3.warm + 1);
  await inMoney("c_pf13");
  w = await who();
  Ways.warmOf(w.seed, w.s, w.m);
  check("...and not once their tap there put its company on Merlin", Ways.carriedCounts().warm === c3.warm + 1);
  // A client of theirs at a company Warm paths shows: a client is never a target, so it leaves at once.
  await mutate((s) => void delete (s as unknown as { money?: object }).money);
  w = await who();
  const firstRow = Ways.companyInternalOf(w.seed, w.s, Ways.warmOf(w.seed, w.s, w.m).rows[0].id)!;
  Ways.wayInOf(w.seed, w.s, w.m, firstRow);
  await mutate((s) => void ((s as unknown as { money: object }).money = { [W.ME.id]: { clients: [{ id: "mc_f", name: "Kvandal Works", companyId: firstRow, terms: [{ id: "mt_f", kind: "monthly", cents: 400000, start: "2026-09-01", at: new Date().toISOString() }], from: "typed", at: new Date().toISOString() }] } }));
  w = await who();
  const wayBefore = Ways.carriedCounts().way;
  Ways.wayInOf(w.seed, w.s, w.m, firstRow);
  check("a client in Money at a company Warm paths showed: gone from it at once, its way in read again", !Ways.warmOf(w.seed, w.s, w.m).rows.some((r) => Ways.companyInternalOf(w.seed, w.s, r.id) === firstRow) && Ways.carriedCounts().way === wayBefore);
  await mutate((s) => void delete (s as unknown as { money?: object }).money);
  w = await who();
  // Blind means blind: nothing named in WARM_BLIND or WAY_BLIND is read while either is worked out.
  // Of Money only who the member's clients are and the companies their taps there put on Merlin, asked beside the parts named blind (ways.ts madeKey).
  const read = new Set<string>();
  const madeOnly = (k: string) => k === "money" && /clientsInMoney|madeInMoney/.test(new Error().stack ?? "");
  const spy = new Proxy(w.s as object, {
    get: (t, k, r) => (typeof k === "string" && !madeOnly(k) && read.add(k), Reflect.get(t, k, r)),
    has: (t, k) => (typeof k === "string" && read.add(k), Reflect.has(t, k)),
    ownKeys: (t) => (read.add("*"), Reflect.ownKeys(t)),
  });
  const v = Ways.warmOf(w.seed, spy as never, w.m);
  const warmRead = [...read].filter((k) => Ways.WARM_BLIND.has(k) || k === "*");
  read.clear();
  for (const r of v.rows.slice(0, 3)) {
    const cid = Ways.companyInternalOf(w.seed, w.s, r.id);
    if (cid) Ways.wayInOf(w.seed, spy as never, w.m, cid);
  }
  const wayRead = [...read].filter((k) => Ways.WAY_BLIND.has(k) || k === "*");
  read.clear();
  // Their deals only through the companies they won, and for the layers their own ones: what the carry asks for beside the parts
  // named blind (index.ts wonKey, layers.ts dealsKey).
  let allowed = /wonCompanyIds/;
  const spy2 = () =>
    new Proxy({ ...w.s } as object, {
      get: (t, k, r) => (typeof k === "string" && !(k === "pipeline" && allowed.test(new Error().stack ?? "")) && !madeOnly(k) && read.add(k), Reflect.get(t, k, r)),
      has: (t, k) => (typeof k === "string" && read.add(k), Reflect.has(t, k)),
      ownKeys: (t) => (read.add("*"), Reflect.ownKeys(t)),
    }) as never;
  P.foundFor(w.seed, spy2(), w.m, Date.now());
  const foundRead = [...read].filter((k) => Ways.FOUND_BLIND.has(k) || k === "*");
  read.clear();
  const LX = await import("../lib/paths/layers");
  // On a state of its own every part is worked out through it, what they can reach included.
  allowed = /wonCompanyIds|memberOwnCompanyIds/;
  LX.warmLayersOf(w.seed, spy2(), w.m, Date.now());
  const layersRead = [...read].filter((k) => Ways.FOUND_BLIND.has(k) || k === "*");
  check("warm paths by layer read no part named blind", read.size > 0 && !layersRead.length, layersRead);
  check("Warm paths read no part named blind", !warmRead.length, warmRead);
  check("a member's ways in (foundFor) read no part named blind", !foundRead.length, foundRead);
  read.clear();
  const S = await import("../lib/radar/signals");
  const g = T.tableInternals.graph(w.seed, w.s);
  for (const c of [...g.companies.keys()].slice(0, 400)) S.companyFacts(g, spy as never, c);
  const factsRead = [...read].filter((k) => Ways.WARM_BLIND.has(k) || k === "*");
  check("a company's facts (companyFacts) read no part named blind", !factsRead.length, factsRead);
  check("a way in reads no part named blind", !wayRead.length, wayRead);
}

/* ---------- 5. money is on the disk before it is answered ---------- */
{
  const fsMod = await import("node:fs");
  const pathMod = await import("node:path");
  const statePath = pathMod.join(process.env.RN_DATA_DIR!, "intel.json");
  const onDisk = (marker: string) => fsMod.readFileSync(statePath, "utf8").includes(marker);
  // A slow disk: each write's sync takes 1.5 seconds, longer than the 1 second a write under load waits for it.
  const realOpen = fsMod.promises.open;
  (fsMod.promises as { open: unknown }).open = async (...args: Parameters<typeof realOpen>) => {
    const fh = await realOpen(...args);
    const sync = fh.sync.bind(fh);
    fh.sync = async () => (await new Promise((r) => setTimeout(r, 1500)), sync());
    return fh;
  };
  // Under load: a heavy read held open (lib/readShare.ts), so a write does not wait for the disk unless it is money.
  let release = () => {};
  const held = R.shareRead(C, "held-open", () => new Promise((r) => (release = () => r({ status: 200, value: {} }))));
  await new Promise((r) => setTimeout(r, 20));
  await T.saved();
  const t0 = Date.now();
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [C]: ["c_pf_quietmark"] }));
  const quiet = { ms: Date.now() - t0, onDisk: onDisk("c_pf_quietmark") };
  check("under load, a write that is not money is answered within about a second, before a slow disk has it", quiet.ms < 1400 && !quiet.onDisk, quiet);
  await T.saved();
  for (const [name, f] of [
    ["a plan change (billing)", (s: S) => {
      const b = obj(s, "billing") as { members?: Record<string, unknown> };
      s.billing = { ...b, members: { ...(b.members ?? {}), [C]: { proUntil: new Date(Date.now() + 9e9).toISOString(), tier: "pro", comp: "moneymark-plan" } } };
    }],
    ["credits bought (a top-up)", (s: S) => void (s.ledger = [...arr(s, "ledger"), { memberId: C, delta: 50, reason: "topup", ref: "topup.moneymark-topup", at: new Date().toISOString() }])],
  ] as const) {
    const marker = name.startsWith("a plan") ? "moneymark-plan" : "moneymark-topup";
    const t1 = Date.now();
    await mutate(f);
    const got = { ms: Date.now() - t1, onDisk: onDisk(marker) };
    check(`under load, ${name} is answered only once its bytes are on the disk`, got.onDisk && got.ms >= 1400, got);
  }
  release();
  await held;
  (fsMod.promises as { open: unknown }).open = realOpen;
  await T.saved();
}

rmSync(W.dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
