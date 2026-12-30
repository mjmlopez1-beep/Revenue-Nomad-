/**
 * "Someone you worked with is there now" (lib/people, RN_PEOPLE_MOVES=1), for a person a member's Google contacts alone know:
 * named on the member's own signed-in screens and nowhere else.
 *
 *   npx tsx scripts/test-move-names.mts      exits 1 on any failure
 *
 * One made-up member, one made-up person who moved from the member's seat company to a company in their ideal client. Every way
 * Merlin has of telling is run and read: the daily, twice a week and weekly emails, the one sent at once, Slack, a webhook, the
 * bell, Act now, a workflow's email, Slack post and webhook, what a workflow sends to be written, every tool of the connector that reads, a pod, the app's answers, and
 * what is kept. Each is run twice more with the person in an uploaded file, where the name does go out, so the checks can fail.
 * Every email and post is caught. No network.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 1600)}`);
};
const DAY = 86_400_000;
const HOUR = 3_600_000;
// A Monday, 14:00 UTC: every email cadence is due.
let now = Date.parse("2026-12-14T14:00:00.000Z");
Date.now = () => now;
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (d: number) => iso(now - d * DAY);
const dir = mkdtempSync(path.join(tmpdir(), "rn-movenames-"));

const RITA = { id: "mem_rita", name: "Rita Onemade", email: "rita@example.com", title: "Fractional VP Sales", token: "tok-rita-0001" };
const NATE = { id: "mem_nate", name: "Nate Twomade", email: "nate@example.com", title: "Fractional CMO", token: "tok-nate-0001" };
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}made.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } });
const seat = (id: string, companyId: string, operator: string, fn: string) => ({ id, companyId, fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start: "2024-01", end: "2025-06", status: "Ended", type: "Fractional" } });
const seed = {
  builtAt: ago(90),
  members: [RITA, NATE],
  companies: [co("c_old", "Oldmade Retail"), co("c_new", "Northmade Clinics"), co("c_nate", "Natemade Foods")],
  engagements: [seat("e_r", "c_old", RITA.name, "Sales"), seat("e_n", "c_nate", NATE.name, "Marketing")],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {} }));
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_)/.test(k)) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off",
  RESEND_API_KEY: "k", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_ID_SECRET: "test-id-secret-not-real",
  RN_PEOPLE_MOVES: "1", RN_GOOGLE: "1", RN_PODS: "1", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RN_SIGNALS: "1", RN_PATHS: "1",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "test_a", STRIPE_WEBHOOK_SECRET: "test_b", STRIPE_PRICE_MONTH: "test_c", STRIPE_PRICE_YEAR: "test_d",
});
type Out = { url: string; body: string };
const out: Out[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  out.push({ url: String(input instanceof Request ? input.url : input), body: String(init?.body ?? "") });
  const written = /writer\.example\.com/.test(out[out.length - 1].url);
  return new Response(written ? '{"content":[{"type":"text","text":"{}"}],"stop_reason":"end_turn","usage":{"input_tokens":1,"output_tokens":1}}' : '{"id":"x","ok":true}', { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

/* ---------- the person who moved, and where they are known from ---------- */
const DANA = { name: "Dana Movemade", first: "Dana", email: "dana@newmade.example" };
const TITLE = "Head of Quiltmade Revenue";
const NAMES = /Dana|Movemade|dana@/i;
const WHO = /someone you worked with at Oldmade Retail/i;
const SLACK = "https://hooks.slack.com/services/" + "T0001TEST/B0001TEST/abcdefghijklmnopqrstWXYZ";
const HOOK = "https://93.184.216.34/hook-abc";
const google = (s: Any) =>
  void (s.network[RITA.id] = {
    google: { token: "sealed", email: "rita@example.com", scopes: ["https://www.googleapis.com/auth/contacts.readonly"], connectedAt: ago(20), status: "ok" },
    con: { at: iso(now - 2 * HOUR), companies: { c_new: { contacts: 1, meetings: 0, emails: 0, people: [{ key: DANA.email, email: DANA.email, name: DANA.name, title: TITLE, org: "Oldmade Retail", saved: true, src: ["contacts"], first: "2025-01-02", last: ago(3).slice(0, 10) }] } }, unmatched: 0, real: 1, loose: [] },
  });
/** Rita's uploaded connections file has them too. */
const file = (s: Any) => void (s.paths[RITA.id] = { linkedin: { at: ago(9), skipped: 0, rows: [{ f: DANA.first, l: "Movemade", c: "Oldmade Retail", p: "Sales Director" }] } });
/** The seat company's own team page listed them. `ca`: it says they are in California. */
const page = (ca: boolean) => (s: Any) => void (s.peopleSeen = [{ k: "dana movemade", n: DANA.name, companyId: "c_old", title: "Sales Director", seenAt: ago(200), goneAt: ago(40), ...(ca ? { ca: true } : {}) }]);

async function main() {
  const t = await import("../lib/table.ts");
  const C = await import("../lib/growCore.ts");
  const PC = await import("../lib/pods/core.ts");
  const Pods = await import("../lib/pods/index.ts");
  const radar = await import("../lib/radar/index.ts");
  const N = await import("../lib/notify/index.ts");
  const Sig = await import("../lib/signals/index.ts");
  const V2 = await import("../lib/workflows/graphRun.ts");
  const W = await import("../lib/workflows/index.ts");
  const MV = await import("../lib/movesView.ts");
  const Day = await import("../lib/dayList.ts");
  const Today = await import("../lib/today.ts");
  const Hist = await import("../lib/history/view.ts");
  const Rec = await import("../lib/company/records.ts");
  const Ev = await import("../lib/notify/events.ts");
  const G = await import("../lib/grow.ts");
  const Server = await import("../lib/mcp/server.ts");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const pub = (id: string) => T.pubId(id);
  await S();
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await N.settled();
      await new Promise((r) => setTimeout(r, 8));
    }
  };
  const POD = "pod_movenames";
  const node = (id: string, type: string, settings: Any = {}) => ({ id, type, name: id, on: true, settings, pos: { x: 0, y: 0 } });
  /** Every week's a new world: nothing kept from the last. */
  const world = async (every: string, slack: boolean, f: (s: Any) => void) => {
    now += 7 * DAY;
    out.length = 0;
    await T.mutate((x) => {
      const s = x as unknown as Any;
      for (const k of ["paths", "network", "inbox", "pipeline", "pods", "workflows", "integrations", "alertPrefs", "alertWatch", "alertLog", "radar", "actnow", "peopleSeen", "moves"]) delete s[k];
      const all = [RITA.id, NATE.id];
      Object.assign(s, { network: {}, paths: {}, pipeline: {}, seen: Object.fromEntries(all.map((m) => [m, ago(1)])) });
      s.unlocks = Object.fromEntries(seed.companies.map((c) => [`${c.id}.identity`, all]));
      s.profiles = Object.fromEntries([RITA, NATE].map((m) => [m.id, { onboarded: true, title: m.title, function: m === RITA ? "Sales" : "Marketing", radarEmail: every, icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] } }]));
      s.billing = { members: Object.fromEntries(all.map((m) => [m, { proUntil: iso(now + 60 * DAY), interval: "month" }])) };
      if (slack) s.integrations = { members: { [RITA.id]: { slack: { kind: "slack", url: SLACK, addedAt: ago(9) }, webhook: { kind: "webhook", url: HOOK, addedAt: ago(9) }, alerts: {}, lastSent: {}, pending: {} } }, stats: { sent: {}, failed: 0 } };
      const p = PC.newPod(POD, "Made up pod", RITA.id, null, "k", ago(5)) as unknown as Any;
      p.members = all.map((id) => ({ ...p.members[0], id, at: ago(5), share: true }));
      s.pods = { list: [p], share: {} };
      s.actnow = { members: { [RITA.id]: { prefs: { weekly: true, kinds: { "people-move": { on: true, days: 90 } } } } } };
      s.grow = C.emptyGrow();
      f(s);
    });
  };
  const mails = () => out.filter((x) => x.url === "https://api.resend.com/emails").map((x) => JSON.parse(x.body) as { to: string[]; subject: string; text: string; html: string });
  const said = () => ({ mail: mails().map((m) => `${m.subject}\n${m.text}\n${m.html}`).join("\n"), slack: out.filter((x) => x.url === SLACK).map((x) => x.body).join("\n"), hook: out.filter((x) => x.url === HOOK).map((x) => x.body).join("\n") });
  /** Every tool of the connector that only reads. */
  const connector = async () => {
    const server = Server.makeServer({ member: (await t.memberById(RITA.id))!, origin: "https://post.example.com", app: "qa-agent" } as never);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "qa-agent", version: "1" });
    await client.connect(a);
    const got: Record<string, string> = {};
    for (const tool of (await client.listTools()).tools) {
      if (!tool.annotations?.readOnlyHint && tool.name !== "draft_outreach") continue;
      const need = Object.keys((tool.inputSchema?.properties ?? {}) as object);
      const args: Any = {};
      if (need.includes("company")) args.company = pub("c_new");
      if (need.includes("company_id")) args.company_id = pub("c_new");
      if (tool.name === "find_company") args.name = "Northmade Clinics";
      const r = (await client.callTool({ name: tool.name, arguments: args })) as { content: { text: string }[] };
      got[tool.name] = r.content.map((x) => x.text).join("\n");
    }
    await client.close();
    return got;
  };
  /** Each way Merlin has of telling, and what it said. `mid` runs once the world is made (what was kept from before). */
  const tell = async (f: (s: Any) => void, mid?: () => Promise<void>) => {
    const r: Record<string, string> = {};
    for (const every of ["daily", "twice", "weekly"]) {
      await world(every, every === "daily", f);
      if (mid) await mid();
      await radar.runRadar({ now: iso(now), force: true });
      await settle();
      const x = said();
      r[`${every} email`] = x.mail;
      if (every === "daily") (r["Slack, the morning"] = x.slack), (r["webhook, the morning"] = x.hook), (r["the bell, a morning"] = JSON.stringify((await S()).inbox?.[RITA.id] ?? []));
    }
    // At once, on Pro (a lead that arrives during the day).
    await world("off", true, f);
    if (mid) await mid();
    await T.mutate((x) => void ((x as unknown as Any).radar = { ...((x as unknown as Any).radar ?? { members: {}, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } }), instantAt: iso(now - 20 * HOUR) }));
    await radar.radarInstant(iso(now));
    await settle();
    (r["Slack, at once"] = said().slack), (r["webhook, at once"] = said().hook);
    // The same world on: Act now, a workflow, the watch and growth's ticks, a pod, the connector, the app, what is kept.
    out.length = 0;
    await Sig.signalsTick(now, "https://post.example.com", true);
    await T.mutate((x) => {
      const mem = (x as unknown as Any).actnow.members[RITA.id];
      for (const e of mem.entered ?? []) e.at = iso(now - HOUR);
      delete mem.weeklyFor;
      mem.entered ??= [];
      if (!mem.entered.length) mem.entered.push({ c: "c_new", at: iso(now - HOUR) });
    });
    await Sig.signalsTick(now + 2 * HOUR, "https://post.example.com", true);
    await settle();
    (r["Act now, weekly email"] = said().mail), (r["Act now, Slack"] = said().slack);
    out.length = 0;
    const steps = ["t", "be", "em", "sl", "wh"];
    await T.mutate((x) => {
      const text = "Mail {Best 1} {Line}";
      const live = { v: 1, savedAt: ago(3), nodes: [node("t", "trig.known", { scope: { kind: "contacts" } }), node("be", "find.best", { n: 3 }), node("em", "notify.email", { text }), node("sl", "notify.slack", { text }), node("wh", "notify.webhook", { text })], edges: steps.slice(1).map((to, i) => ({ id: `e_${i}`, from: steps[i], out: "main", to })) };
      (x as unknown as Any).workflows = { [RITA.id]: { flows: [], runs: [], drafts: [], reminders: [], keys: [], graphs: [{ id: "wf_made", name: "Best", on: true, cap: 5, warn: null, draft: null, live, versions: [], notifyOnFail: true, createdAt: ago(3), updatedAt: ago(3) }] } };
    });
    await W.runEvents([{ memberId: RITA.id, key: `known:made:${now}`, trigger: "known", at: iso(now), companyId: "c_new", line: "A made up line", href: "/", fn: "Sales", lists: [], radar: true, follows: false } as never], "https://post.example.com", now);
    await settle();
    const wf = said();
    (r["workflow email"] = wf.mail), (r["workflow Slack"] = wf.slack), (r["workflow webhook"] = wf.hook);
    r["workflow, my best opportunities"] = JSON.stringify(await V2.bestOpportunities(RITA as never, 5, now));
    out.length = 0;
    await Ev.afterWatch(now, "https://post.example.com");
    await G.growTick(now, "https://post.example.com");
    await t.sendDigests(iso(now), "https://post.example.com");
    await settle();
    r["the watch, growth and the weekly roles email"] = out.map((x) => x.body).join("\n");
    r["pod, as the other member reads it"] = JSON.stringify([await Pods.podView(NATE.token, POD), await Pods.mateView(NATE.token, POD, pub(RITA.id)), await Pods.reachView(NATE.token, POD, "", "")]);
    for (const [k, v] of Object.entries(await connector())) r[`connector, ${k}`] = v;
    const s = await S();
    r["the bell"] = JSON.stringify(s.inbox?.[RITA.id] ?? []);
    r["kept with the state (days, runs, marks)"] = JSON.stringify([s.radar, s.actnow, s.workflows, s.moves, s.alertLog]);
    r["another member's app"] = JSON.stringify([await MV.crystalPage(NATE.token, null, "30d", now), await Day.homeDay(NATE.token, null, now), Hist.historyViewOf(await t.loadSeed(), s, NATE as never, now)]);
    r["app, Crystal Ball (hers)"] = JSON.stringify(await MV.crystalPage(RITA.token, null, "30d", now));
    r["app, Home (hers)"] = JSON.stringify([await Day.homeDay(RITA.token, null, now), await Today.todayView(RITA.token, null, now)]);
    r["app, a company's record (hers)"] = JSON.stringify([...((await Rec.companyRecords(RITA.token, [pub("c_new")], { nowMs: now })) as Any ?? [])]);
    r["app, her history (hers)"] = JSON.stringify(Hist.historyViewOf(await t.loadSeed(), s, RITA as never, now));
    return r;
  };
  const naming = (r: Record<string, string>) => Object.keys(r).filter((k) => NAMES.test(r[k]));
  const HERS = (k: string) => k.endsWith("(hers)");
  const list = (r: Record<string, string>) => {
    if (process.env.MOVE_NAMES_SHOW) for (const [k, v] of Object.entries(r)) console.log(`${NAMES.test(v) ? "NAMES " : WHO.test(v) ? "tells " : v ? "-     " : "empty "} ${k}: ${[...v.matchAll(/.{0,70}(?:Dana|omeone you worked with at).{0,90}/g)].map((x) => x[0]).slice(0, 2).join(" || ")}`);
    return r;
  };
  /** Where the news goes out in words. */
  const TELLS = ["daily email", "twice email", "weekly email", "Slack, the morning", "webhook, the morning", "Slack, at once", "webhook, at once", "workflow email", "workflow Slack", "workflow webhook", "workflow, my best opportunities", "connector, todays_moves", "app, Crystal Ball (hers)"];
  /** Of those, where the name goes when they are in the member's own file too (a workflow and My best opportunities never name). */
  const CAN = TELLS.filter((k) => !k.startsWith("workflow"));

  console.log("\n1. Known from Google contacts alone");
  const g = list(await tell(google));
  const leaks = naming(g).filter((k) => !HERS(k));
  check("no email, Slack post, webhook, workflow, connector answer, pod, bell or other member's page names them", !leaks.length, leaks);
  for (const k of TELLS) check(`${k}: "Someone you worked with at Oldmade Retail"`, WHO.test(g[k]), g[k]?.slice(0, 500));
  const titles = Object.keys(g).filter((k) => !HERS(k) && !k.startsWith("pod") && /Quiltmade/.test(g[k]));
  check("nor gives the title on their contact card", !titles.length, titles);
  check("the bell rang, and counts only", /1 company moved/.test(g["the bell, a morning"]), g["the bell, a morning"]);
  check("her own page still says who", NAMES.test(g["app, her history (hers)"]), g["app, her history (hers)"]);

  console.log("\n2. In her uploaded file, or on her seat company's team page, too: as before");
  for (const [name, more] of [["the file", file], ["the team page", page(false)]] as const) {
    const f = list(await tell((s) => (google(s), more(s))));
    const missing = CAN.filter((k) => !NAMES.test(f[k]));
    check(`${name}: the same emails, posts and answers name them`, !missing.length, missing);
  }
  const ca = await tell((s) => (google(s), page(true)(s)));
  check("a team page that says California is no reason to name them", !naming(ca).filter((k) => !HERS(k)).length, naming(ca));

  console.log("\n3. What was kept from before");
  const OLD = `${DANA.name}, who you worked with at Oldmade Retail, joined as ${TITLE}`;
  const src = (how: string) => ` · From ${how}, Dec 12`;
  const keep = (l: string) => async () => {
    await T.mutate((x) => {
      const s = x as unknown as Any;
      s.radar = { members: { [RITA.id]: { sent: {}, days: { [iso(now).slice(0, 10)]: [{ k: "pmove:made:1", c: "c_new", kind: "people-move", l, b: "High", w: "Someone you worked with at Oldmade Retail joined (Dec 12) · a warm way in", a: ago(2).slice(0, 10), s: 0.4 }] } } }, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } };
    });
  };
  const readers = async () => JSON.stringify([await MV.crystalPage(RITA.token, null, "30d", now), await Day.homeDay(RITA.token, null, now), await connector()]);
  await world("off", false, () => {});
  await keep(OLD + src("your own contacts"))();
  const old = await readers();
  check("a kept day's line reads without the name", WHO.test(old) && !NAMES.test(old) && !/Quiltmade/.test(old), old.match(/.{80}(Dana|Quiltmade).{80}/)?.[0]);
  await world("off", false, file);
  await keep(OLD + src("your own contacts"))();
  check("in the file too: it reads as it was", NAMES.test(await readers()));
  await world("off", false, () => {});
  await keep(OLD + src("their team page"))();
  check("a line read from a team page: as it was", NAMES.test(await readers()));

  // A post that waited for its window when the server restarted.
  const waiting = async (f: (s: Any) => void) => {
    await world("off", true, f);
    await T.mutate((x) => {
      const card = { id: "k1", co: "x1", kind: "people-move", headline: `Northmade Clinics ${OLD}`, facts: [], why: "A warm way in", company: "Northmade Clinics", url: "https://post.example.com/", at: iso(now), subject: "Northmade Clinics", signal: OLD };
      const mine = (x as unknown as Any).integrations.members[RITA.id];
      mine.pending = { radar: [{ kind: "radar", at: iso(now), day: { cards: [card], total: 1, companies: 1, day: iso(now).slice(0, 10), url: "https://post.example.com/", mode: "instant" } }] };
    });
    await N.flushDue();
    await settle();
    return said().slack + said().hook;
  };
  const w = await waiting(google);
  check("a post that waited goes without the name", WHO.test(w) && !NAMES.test(w) && !/Quiltmade/.test(w), w.slice(0, 900));
  check("in the file too: with it", NAMES.test(await waiting((s) => (google(s), file(s)))));
  const { DETECT_FORMAT } = await import("../lib/radar/signals.ts");
  check("signals kept by an earlier version are worked out again", DETECT_FORMAT >= 2);

  console.log("\n4. Privacy 1.8 in effect, and yes to names in emails: a move's words stay as they are");
  // The yes lets a scheduled email name people from Google (scripts/test-email-names.mts), and agreeing to 1.8 lets her pods
  // see who she knows, Google contacts included, with RN_POD_REACH on (scripts/test-pods.mts). Neither puts a name in a people move, wherever it is told.
  const Own = await import("../lib/cadence/own.ts");
  const Names = await import("../lib/policy/names.ts");
  Object.assign(process.env, { RN_EMAIL_CADENCE: "1", RN_POD_REACH: "1" });
  const agreed = (more: (s: Any) => void = () => {}) => (s: Any) => {
    google(s);
    const link = s.network[RITA.id].google.connectedAt;
    s.grow.agreed = { [RITA.id]: { v: "1.8", at: ago(1), how: "join", google: [{ link, at: ago(1) }] } };
    // On this pod she tapped Show names: a yes to a count alone stays a count (lib/pods/core.ts givesNames).
    for (const p of s.pods.list) for (const m of p.members) if (m.id === RITA.id) m.named = true;
    s.grow.nameOk = { [RITA.id]: { ok: true, at: ago(1), v: "1.8", link } };
    more(s);
  };
  const y = list(await tell(agreed()));
  const st = await t.loadState();
  check("her yes stands, on the account connected now", Names.nameYes(st, RITA.id) && Own.mayNameGoogle(await t.loadSeed(), st, RITA.id));
  const POD_KEY = "pod, as the other member reads it";
  const told = naming(y).filter((k) => !HERS(k) && k !== POD_KEY);
  check("no email, Slack post, webhook, workflow, connector answer, bell or other member's page names them", !told.length, told.map((k) => [k, y[k].match(/.{0,120}(Dana|Movemade).{0,80}/)?.[0]]));
  const silent = TELLS.filter((k) => y[k] && /Northmade/.test(y[k]) && !WHO.test(y[k]));
  check("each that tells of the move says \"Someone you worked with at Oldmade Retail\"", !silent.length && ["Slack, at once", "workflow email", "connector, todays_moves"].every((k) => WHO.test(y[k])), silent);
  check("the pod names who she knows, through its own switch, and never tells of the move", NAMES.test(y[POD_KEY]) && !/worked with at|joined as|pmove|people-move/i.test(y[POD_KEY]), y[POD_KEY].match(/.{0,160}(Dana|worked with at|joined as).{0,120}/)?.[0]);

  console.log("\n5. What a workflow sends to be written");
  // The writing service is on, agreed to and on her plan. Every request to it is caught whole: none may hold what only her Google
  // account tells, whichever step asks. The same run on someone her uploaded file knows does ask, so the checks can fail.
  const AI = "https://writer.example.com";
  Object.assign(process.env, { RN_SCAN_TEST: "1", RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "sk-ant-test-fake", RN_AI_MODEL: "model-from-the-env", RN_AI_TEST_BASE_URL: AI });
  const asked = () => out.filter((x) => x.url.startsWith(AI)).map((x) => x.body);
  const ASKS = [
    node("wr", "ai.write", { prompt: "Write to {Person}. I know {Google contacts there} there, {Ways in} ways in. {Line} {Best 1}", attach: ["voice", "evidence", "rates"] }),
    node("de", "ai.decide", { question: "Do I know {Google contacts there} people there? {Best 1}", labels: ["Yes", "No"] }),
    node("ex", "ai.extract", { fields: [{ name: "Google contacts there", hint: "a count" }, { name: "ways in", hint: "a count" }] }),
    node("ag", "ai.agent", { prompt: "Use {Google contacts there} and {ways in}", out: "More" }),
  ];
  const line = (nodes: Any[]) => ({ v: 1, savedAt: ago(3), nodes, edges: nodes.slice(1).map((x, i) => ({ id: `e${i}`, from: nodes[i].id, out: nodes[i].type === "ai.decide" ? "unsure" : "main", to: x.id })) });
  const runOf = async (f: (s: Any) => void, ev: Any, trig: string, before: Any[] = []) => {
    await world("off", false, f);
    await T.mutate((x) => {
      const s = x as unknown as Any;
      s.billing = { members: { [RITA.id]: { proUntil: iso(now + 60 * DAY), interval: "month", tier: "close" } } };
      s.workflowAi = s.aiDrafts?.[RITA.id] ? {} : { [RITA.id]: ago(1) + " Anthropic named" };
      s.workflows = { [RITA.id]: { flows: [], runs: [], drafts: [], reminders: [], keys: [], graphs: [{ id: "wf_asks", name: "Asks", on: true, cap: 5, warn: null, draft: null, live: line([node("t", trig, { scope: { kind: trig === "trig.known" ? "contacts" : "radar" } }), ...before, ...ASKS]), versions: [], notifyOnFail: true, createdAt: ago(3), updatedAt: ago(3) }] } };
    });
    out.length = 0;
    await W.runEvents([{ memberId: RITA.id, key: `made:${now}`, at: iso(now), companyId: "c_new", href: "/", fn: "Sales", lists: [], radar: true, follows: false, ...ev } as never], "https://post.example.com", now);
    await settle();
    const run = (await S()).workflows[RITA.id].graphRuns?.[0];
    return { bodies: asked(), nodes: (run?.nodes ?? []) as { type: string; status: string; note: string }[] };
  };
  const moved = { trigger: "known", line: "Dana Movemade joined Northmade Clinics as Head of Quiltmade Revenue", fields: { Person: DANA.name } };
  const COUNTS = [node("gc", "find.gcontacts"), node("wa", "find.way")];
  const filed = await runOf((s) => (google(s), file(s)), moved, "trig.known", COUNTS);
  check("someone her uploaded file knows: every step asks", filed.bodies.length === 4 && filed.bodies.some((b) => b.includes(DANA.name)), [filed.bodies.length, filed.nodes]);
  const private_ = /google contacts|ways?[ _]in|\bI know 1\b|Do I know 1\b|Use 1\b/i;
  const bare = (b: string) => b.replace(/"system":"(?:[^"\\]|\\.)*"/g, "").replace(/<fill>.*?<\/fill>/gs, "").replace(/"output_config":.*$/s, "");
  check("with no count of who she knows there, from Google or as ways in", !filed.bodies.some((b) => private_.test(bare(b).replace("I know  there,  ways in", ""))), filed.bodies.map(bare).filter((b) => private_.test(b)));
  const alone5 = await runOf(google, { ...moved, inApp: true }, "trig.known", COUNTS);
  check("someone only her Google account knows: nothing is asked", alone5.bodies.length === 0, alone5.bodies.map((b) => b.slice(0, 300)));
  const wrote = alone5.nodes.filter((x) => /^ai\./.test(x.type));
  check("Merlin's rules do each step, and the note says why", wrote.length === 4 && wrote.every((x) => x.status === "done" && /Merlin's rules/.test(x.note)) && wrote[0].note === V2.IN_APP_RULES, wrote);
  const news = { trigger: "actnow", line: "Northmade Clinics entered your Act now list: Someone you worked with at Oldmade Retail joined" };
  const act = await runOf(google, news, "trig.actnow");
  check("news of someone she worked with: nothing is asked", act.nodes.filter((x) => /^ai\./.test(x.type)).length === 4 && act.bodies.length === 0, [act.bodies.length, act.nodes]);
  const role = { trigger: "role", line: "Northmade Clinics posted a fractional Sales role" };
  const BEST = [...COUNTS, node("be", "find.best", { n: 3 })];
  const ball = await runOf(google, role, "trig.role", BEST);
  check("any other news asks, and says nothing of what Google alone tells in her best opportunities", ball.bodies.length === 4 && !ball.bodies.some((b) => WHO.test(b) || NAMES.test(b) || /Quiltmade/.test(b)), ball.bodies.map((b) => b.match(/.{0,120}worked with.{0,80}/i)?.[0] ?? b.length));
  check("nor a count of who she knows there", !ball.bodies.some((b) => private_.test(bare(b).replace("I know  there,  ways in", ""))), ball.bodies.map(bare).filter((b) => private_.test(b)));
  const deal = await runOf(google, { ...role, fields: { "Pipeline stage": "replied-made", "Deal note": "note-made" } }, "trig.role");
  check("nor the stage of a deal, which mail or the calendar can have moved, while its other words still go", deal.bodies.length === 4 && deal.bodies.some((b) => /note-made/.test(b)) && !deal.bodies.some((b) => /replied-made/.test(b)), deal.bodies.map((b) => b.slice(-400)));
  // Her file itself says they moved: from one upload to the next, the old company and then the new one.
  const refiled = (s: Any) => void (google(s), file(s), (s.paths[RITA.id].linkedin.moved = [{ k: "made-up-key", c: "Northmade Clinics", p: "Head of Sales", at: ago(3), w: "Oldmade Retail" }]));
  const both5 = await runOf(refiled, role, "trig.role", BEST);
  check("what her uploaded file tells too stays in them", both5.bodies.length === 4 && both5.bodies.every((b) => /Someone you know started there as a leader/.test(b)), both5.bodies.map((b) => b.slice(-900)));
  const unsaid = await runOf((s) => (google(s), file(s), (s.aiDrafts = { [RITA.id]: ago(1) + " Anthropic named" })), role, "trig.role", BEST);
  const theirs = unsaid.nodes.filter((x) => /^ai\./.test(x.type));
  check("no yes for workflows, only one on a proposal: nothing is asked, each step is done by Merlin's rules and says so", unsaid.bodies.length === 0 && theirs.length === 4 && theirs.every((x) => x.status === "done" && /Merlin's rules/.test(x.note) && x.note.includes("Merlin needs your yes on the Workflows page")), theirs);
  for (const k of ["RN_SCAN_TEST", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_AI_MODEL", "RN_AI_TEST_BASE_URL"]) delete process.env[k];

  {
    const { keptRunsLine } = await import("../lib/workflows/keptLine.ts");
    const n = (type: string, note: string, status = "done") => ({ node: type, type, status, note });
    const WROTE = "Merlin wrote it from your prompt and what you attached.";
    const run = (more: Any, ...nodes: Any[]) => ({ id: "gr_x", at: "2026-12-10T00:00:00.000Z", test: false, line: "News", item: {}, event: { company: null }, nodes, ...more });
    const w = (...graphRuns: Any[]) => ({ graphRuns });
    const net = (connectedAt: string) => ({ google: { connectedAt } });
    const line = (workflows: Any, network: Any) => keptRunsLine({ workflows, network } as never);
    const runs = [
      run({ inApp: true }, n("ai.write", WROTE)),
      run({ line: "Someone you worked with at Oldmade Retail joined" }, n("ai.decide", "Yes, by Merlin.")),
      run({ inApp: true }, n("ai.write", V2.IN_APP_RULES), n("ai.decide", "Yes, by Merlin's rules."), n("ai.extract", "Merlin's rules filled what they could find.")),
      run({}, n("find.gcontacts", "1"), n("ai.extract", "Merlin filled 2 fields.")),
      run({}, n("ai.write", WROTE), n("find.best", "3")),
      run({ event: { company: "c1" }, at: "2026-12-12T00:00:00.000Z" }, n("ai.agent", WROTE)),
      run({ item: { "Pipeline stage": "sent" } }, n("ai.extract", "Merlin filled 1 field.")),
      run({ test: true, inApp: true }, n("ai.write", WROTE)),
    ];
    const got = line({ m_secret: w(...runs), m_none: w(runs[0]), m_late: w(runs[0]) }, { m_secret: net("2026-12-01T00:00:00.000Z"), m_late: net("2026-12-20T00:00:00.000Z") });
    check("the line at start-up counts the kept runs Merlin wrote for, rules and tests left out", got === "workflow runs kept: a 2, b 1, c 1, d 1 of 10, members 1, newest 2026-12-12; without Google connected now or by then 2", got);
    check("with nothing kept it is all zeros", line({}, undefined) === "workflow runs kept: a 0, b 0, c 0, d 0 of 0, members 0; without Google connected now or by then 0", line({}, undefined));
  }

  console.log("\n6. The warm path from a move (lib/paths/graphWaysState.ts), for the connector too");
  const { graphWaysFor } = await import("../lib/paths/graphWaysState.ts");
  const way = async (f: (s: Any) => void) => (await world("off", false, f), (await graphWaysFor(RITA.id)).filter((x) => x.kind === "worked-with"));
  const alone = await way(agreed());
  check("from Google contacts alone: the way is there, with no name and no title", alone.length === 1 && alone[0].companyId === "c_new" && alone[0].person?.name === null && !/Dana|Movemade|Quiltmade/.test(JSON.stringify(alone)), alone);
  for (const [name, more] of [["the file", file], ["the team page", page(false)]] as const) {
    const ws = await way(agreed(more));
    check(`in ${name} too: with the name`, ws.length === 1 && ws[0].person?.name === DANA.name, ws);
  }
}

main()
  .catch((e) => check("the suite ran", false, String((e as Error).stack ?? e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
