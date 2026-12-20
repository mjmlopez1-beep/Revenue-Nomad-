/**
 * The speed fixes of 2026-12-09, in process (no server, no data):
 *
 *   npx tsx scripts/test-slow.mts
 *
 *  1. lib/slow.ts says slow work in the log by name and number only: a slow section, a slow request by its method,
 *     path and query keys (an id in the path is written ":id", a query value is never written), capped per minute,
 *     and nothing at all for fast work or with RN_SLOW=off.
 *  2. lib/viewQueue.ts: a build under way is joined after somebody else's change when the caller says it still
 *     serves, and started again when it does not.
 *  3. lib/readShare.ts: a read under way is joined across a change by somebody else, never across the member's own
 *     change, and an answered read is not kept past a change.
 *  4. lib/personName.ts: a name read twice gives the same answer, and a caller cannot spoil the kept one.
 */
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const said: string[] = [];
const log = console.log;
const listen = () => {
  said.length = 0;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
};
const quiet = () => {
  console.log = log;
  return said.slice();
};

/* ---------- 1. the log ---------- */
{
  process.env.RN_SLOW_SECTION_MS = "30";
  process.env.RN_SLOW_REQUEST_MS = "50";
  const S = await import("../lib/slow");
  S.slowReset();

  listen();
  const v = S.timed("fast.thing", () => 7);
  let lines = quiet();
  check("timed gives the work's own answer", v === 7);
  check("fast work says nothing", lines.length === 0, lines);

  listen();
  S.timed("slow.thing", () => {
    const end = Date.now() + 45;
    while (Date.now() < end);
  });
  lines = quiet();
  check("slow work is said by its name and time", lines.length === 1 && /^slow section slow\.thing \d+ms$/.test(lines[0]), lines);

  listen();
  const p = S.timed("slow.wait", async () => {
    await sleep(45);
    return "done";
  });
  const pv = await p;
  lines = quiet();
  check("a promise is timed until it settles, and its answer is its own", pv === "done" && lines.length === 1 && lines[0].startsWith("slow section slow.wait "), lines);

  listen();
  let threw = false;
  try {
    S.timed("slow.throw", () => {
      throw new Error("no");
    });
  } catch {
    threw = true;
  }
  quiet();
  check("a throw is the work's own throw", threw);

  listen();
  S.slowRequest("GET", "/api/companies/c_8842aa/ways", ["q", "member"], 20, 200);
  lines = quiet();
  check("a fast request says nothing", lines.length === 0, lines);

  listen();
  S.slowRequest("GET", "/api/companies/c_8842aa/ways", ["q", "mem ber=secret@example.com"], 4321, 200);
  lines = quiet();
  check("a slow request is said by method, path and query keys", lines.length === 1 && lines[0] === "slow request GET /api/companies/:id/ways?q&membersecretexamplecom 4321ms 200", lines);
  check("an id in the path is never written", !lines.join("").includes("8842"));
  check("safePath keeps plain words", S.safePath("/api/integrations/google") === "/api/integrations/google");
  check("safePath hides long parts", S.safePath("/api/x/abcdefghijklmnopqrstuvwxyzabc") === "/api/x/:id");

  const t = S.slowTotals();
  check("totals count each label", t["slow.thing"]?.n === 1 && t["fast.thing"]?.n === 1 && t["slow.wait"]?.n === 1, t);

  S.slowReset();
  listen();
  for (let i = 0; i < 80; i++) S.slowRequest("GET", "/api/table", [], 9000, 200);
  lines = quiet();
  check("lines are capped per minute", lines.length <= 41 && lines.length >= 20, lines.length);

  S.slowReset();
  process.env.RN_SLOW = "off";
  listen();
  S.slowRequest("GET", "/api/table", [], 9000, 200);
  S.timed("slow.off", () => {
    const end = Date.now() + 45;
    while (Date.now() < end);
  });
  lines = quiet();
  check("RN_SLOW=off writes nothing", lines.length === 0, lines);
  delete process.env.RN_SLOW;
}

// Hold every slot, then check priority, fairness, and the shared capacity limit.
{
  const Q = await import("../lib/viewQueue");
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  const busy = Array.from({length: Q.MAX_ACTIVE}, () => Q.inSlot(() => gate));
  const order: string[] = [];
  const add = (name: string, screen = false) => Q.inSlot(async () => { order.push(name); }, undefined, screen ? "screen" : "normal");
  const jobs = [add("full1"), add("full2"), add("first", true), add("filter", true), add("more", true)];
  while (jobs.length < Q.MAX_WAITING) jobs.push(add("full"));
  check("Both queues count toward capacity", Q.viewLoad() === Q.MAX_ACTIVE + Q.MAX_WAITING);
  check("Priority cannot bypass the limit", await add("extra", true).then(() => false, e => e instanceof Q.Busy));
  resume();
  await Promise.all([...busy, ...jobs]);
  check("Two screens then a table, FIFO within each queue", order.slice(0,5).join(",") === "first,filter,full1,more,full2", order.slice(0,5));
  check("Every slot released", Q.viewLoad() === 0);
}

{
  const Q = await import("../lib/viewQueue");
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const held = Array.from({ length: Q.MAX_ACTIVE }, () => Q.inSlot(() => gate));
  const order: string[] = [];
  const snapshot = Q.shared(new Map(), "roles", () => 1, async () => { order.push("snapshot"); }, undefined, "snapshot");
  const screens = Array.from({length: Q.MAX_WAITING - 1}, (_, i) => Q.inSlot(async () => { order.push(String(i)); }, undefined, "screen"));
  check("Snapshot shares the waiting limit", await Q.inSlot(async () => {}, undefined, "snapshot").then(() => false, e => e instanceof Q.Busy));
  release();
  await Promise.all([...held, snapshot, ...screens]);
  check("Visible screens lead but automatic downloads make progress", order.indexOf("snapshot") === 8, order);
  check("No snapshot slots leaked", Q.viewLoad() === 0);
}

{
  const Q=await import("../lib/viewQueue");
  let resume!:()=>void;
  const gate=new Promise<void>(resolve=>{resume=resolve;});
  let running=0,peak=0;
  const work=async()=>{peak=Math.max(peak,++running);await gate;running--;};
  const jobs=Array.from({length:Q.MAX_ACTIVE+Q.MAX_DETAIL_WAITING},()=>Q.inSlot(work,undefined,"detail"));
  check("Single-company waiting queue has a hard limit",await Q.inSlot(work,undefined,"detail").then(()=>false,e=>e instanceof Q.Busy));
  check("Full views cannot use additional company slots",await Q.inSlot(work).then(()=>false,e=>e instanceof Q.Busy));
  resume();
  await Promise.all(jobs);
  check("Detail cap is unchanged and all slots released",peak===4 && Q.viewLoad()===0);
}

/* ---------- 2. a build under way, joined across a change ---------- */
{
  const Q = await import("../lib/viewQueue");
  const flights = new Map<string, import("../lib/viewQueue").Flight<number>>();
  let version = 1;
  let builds = 0;
  const work = async () => {
    const n = ++builds;
    await sleep(60);
    return n;
  };
  const a = Q.shared(flights, "m", () => version, work);
  await sleep(10);
  const b = Q.shared(flights, "m", () => version, work);
  check("the same build is joined on one version", a === b);
  version = 2;
  const c = Q.shared(flights, "m", () => version, work, () => true);
  check("after somebody else's change the build under way is joined when it still serves", c === a);
  const d = Q.shared(flights, "m", () => version, work, () => false);
  check("and started again when it does not", d !== a);
  const e = Q.shared(flights, "m", () => version, work);
  check("a build in line or on this version is joined without a say", e === d);
  const [ra, rd] = await Promise.all([a, d]);
  check("each build answered", ra === 1 && rd === 2, [ra, rd]);
  let at = 0;
  const f = Q.shared(flights, "m", () => version, work, (s) => ((at = s), true));
  version = 3;
  await sleep(5);
  Q.shared(flights, "m", () => version, work, (s) => ((at = s), true));
  check("the caller is told when the build started", at > 0 && Date.now() - at < 5000, at);
  await f;
}

/* ---------- 3. a read under way, joined across a change ---------- */
{
  const R = await import("../lib/readShare");
  R.readShareReset();
  let version = 1;
  R.useStateVersion(() => version);
  // Each change is a commit lib/fresh.ts hears of, as lib/table.ts tells it.
  const F = await import("../lib/fresh");
  const bump = (v: number) => ((version = v), F.noteCommit(v));
  let works = 0;
  const work = async () => {
    const n = ++works;
    await sleep(60);
    return { status: 200, value: { n } };
  };
  const n = (s: { body: string | Uint8Array }) => JSON.parse(typeof s.body === "string" ? s.body : Buffer.from(s.body).toString()).n;

  const a = R.shareRead("mA", "known", work);
  await sleep(10);
  bump(2);
  const b = R.shareRead("mA", "known", work);
  const [ra, rb] = await Promise.all([a, b]);
  check("a read under way is joined after somebody else's change", works === 1 && n(ra) === 1 && n(rb) === 1 && rb.headers["x-read"] === "shared", { works, h: rb.headers });

  // Somebody else's change may reach the member up to STALE_MS late (lib/fresh.ts), never later.
  const c0 = await R.shareRead("mA", "known", work);
  check("within 3 seconds of somebody else's change, the answered read is still served", n(c0) === 1 && works === 1, n(c0));
  const c = await R.shareRead("mA", "known", work, Date.now() + F.STALE_MS + 10);
  check("an answered read is not kept past a change once it is 3 seconds old", n(c) === 2, n(c));

  const d = R.shareRead("mA", "known", work);
  check("an answered read is shared on the same version", n(await d) === 2);

  bump(3);
  const e = R.shareRead("mA", "known", work);
  await sleep(10);
  R.forgetReads("mA");
  bump(4);
  const f = R.shareRead("mA", "known", work);
  const [re, rf] = await Promise.all([e, f]);
  check("the member's own change is never served by a read from before it", n(re) !== n(rf), [n(re), n(rf)]);

  bump(5);
  const g = R.shareRead("mA", "known", work);
  await sleep(10);
  bump(6);
  const h = R.shareRead("mB", "known", work);
  const [rg, rh] = await Promise.all([g, h]);
  check("one member never joins another member's read", n(rg) !== n(rh), [n(rg), n(rh)]);

  bump(7);
  const t0 = Date.now();
  // A read with no answer kept yet (an answer kept is served while it may be, lib/fresh.ts, and nothing is joined then).
  const i = R.shareRead("mA", "known-new", work, t0 - R.JOIN_MS - 1000);
  await sleep(10);
  bump(8);
  const j = R.shareRead("mA", "known-new", work, t0);
  const [ri, rj] = await Promise.all([i, j]);
  check("a read under way for longer than JOIN_MS is not joined", n(ri) !== n(rj), [n(ri), n(rj)]);
  check("JOIN_MS is 30 seconds", R.JOIN_MS === 30_000);
  R.readShareReset();
}

/* ---------- 4. names ---------- */
{
  const P = await import("../lib/personName");
  const one = P.cleanPersonName("Dana Example, MBA");
  const two = P.cleanPersonName("Dana Example, MBA");
  check("a name read twice gives the same answer", JSON.stringify(one) === JSON.stringify(two), [one, two]);
  if (one && typeof one === "object") {
    for (const k of Object.keys(one as Record<string, unknown>)) (one as Record<string, unknown>)[k] = "spoiled";
    const three = P.cleanPersonName("Dana Example, MBA");
    check("a caller cannot spoil the kept answer", JSON.stringify(three) === JSON.stringify(two), three);
  } else check("a caller cannot spoil the kept answer", true);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
