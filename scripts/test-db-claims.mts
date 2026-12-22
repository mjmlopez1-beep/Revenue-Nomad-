/**
 * What must happen once, decided in Postgres (RN_DB_CLAIMS; lib/db/claims.ts, lib/db/README.md "Claims"), against a real one.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-db-claims.mts
 *
 * Merlin's own code runs in child processes. Two of them side by side, each on its own copy of the same data folder, stand
 * for two web instances whose memory has not caught up with each other: the worst case the keys are there for.
 *  1. Off: no connection, no table, and money, codes and jobs work by the state alone.
 *  2. Money: 8 deliveries of one Stripe event at once give its credits once; two processes at once, one; a process killed
 *     after the claim or after the write is taken over by its next start and the credits are there once; an older state put back
 *     gets nothing by itself (scripts/test-db-money.mts has every order of steps, forced); the yearly plan's month once; Postgres away: Stripe hears 503 and nothing changes.
 *  3. Codes: a sign-in link and a code used in two processes at once sign in once; 5 wrong tries counted across both; the
 *     connector's code used in another process, after a restart, twice (the grant ends); Postgres away: sign-in still works.
 *  4. Leases: two processes, one runs; a killed holder's lease frees itself; a note due in both goes out once; a note claimed
 *     by a process that died is asked about; the weekly email once for both.
 * Counts only; everyone is made up. Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { POLICY_ON } from "./policyOn.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const WHSEC = "whsec_claims_made_up";
const TOKEN = "tok-claims-jordan-01";
type Any = Record<string, any>;

/* ---------- a child: commands, one a line on stdin, answers on stdout ---------- */
if (process.env.CLAIMS_CHILD) {
  const t = await import("../lib/table.ts");
  const B = await import("../lib/billing/server.ts");
  const stripe = await import("../lib/billing/stripe.ts");
  const SI = await import("../lib/signin.ts");
  const O = await import("../lib/mcp/oauth.ts");
  const S = await import("../lib/send/index.ts");
  const C = await import("../lib/db/claims.ts");
  const run: Record<string, (a: any) => Promise<unknown>> = {
    hook: async (ev) => {
      const raw = JSON.stringify(ev);
      return (await B.handleWebhook(raw, stripe.signFor(raw, WHSEC, Math.floor(Date.now() / 1000)))) as unknown;
    },
    hookMany: async ({ ev, n }) => Promise.all(Array.from({ length: n }, () => run.hook(ev))),
    /** Dies right after the claim (die "claim"), or once the change is on the disk and before Postgres hears it is done ("done"). */
    hookDie: async ({ ev, die }) => {
      const proto = pg.Client.prototype as Any;
      const q = proto.query;
      let claimed = false;
      proto.query = function (this: unknown, ...a: any[]) {
        const text = String(a[0]?.text ?? a[0]);
        if (die === "done" && /UPDATE money_keys SET status = 'done'/.test(text)) process.kill(process.pid, "SIGKILL");
        const r = q.apply(this, a);
        if (/INSERT INTO money_keys/.test(text)) claimed = true;
        if (die === "claim" && claimed && text === "COMMIT") return r.then(() => (process.kill(process.pid, "SIGKILL"), new Promise(() => {})));
        return r;
      };
      return run.hook(ev);
    },
    credits: async () => {
      const s = (await t.loadState()) as Any;
      return s.ledger.filter((l: Any) => l.reason === "plan" || l.reason === "topup").map((l: Any) => `${l.reason}:${l.ref}:${l.delta}`);
    },
    visit: async () => t.billingVisit(TOKEN),
    sweep: async () => B.sweep(),
    link: async () => SI.createSignIn("mem_jordan", "signin"),
    redeem: async ({ token }) => !!(await SI.redeemLink(token)),
    code: async ({ code }) => !!(await SI.redeemCode("jordan@example.com", code)),
    authorize: async ({ redirect, challenge }) => {
      const c = await O.registerClient({ client_name: "Claims test", redirect_uris: [redirect], token_endpoint_auth_method: "none" });
      const id = (c as Any).client_id;
      const r = (await O.startAuthorization(new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" }), "http://127.0.0.1/api/mcp", "http://127.0.0.1")) as Any;
      return { id, req: r.ok?.id };
    },
    decide: async ({ req }) => new URL((await O.decide(req, "mem_jordan", true, "http://127.0.0.1")) ?? "http://none").searchParams.get("code"),
    exchange: async ({ id, code, verifier, redirect }) => O.tokenRequest({ grant_type: "authorization_code", client_id: id, code, code_verifier: verifier, redirect_uri: redirect }, null, "http://127.0.0.1/api/mcp", "http://127.0.0.1").then(() => "ok", (e: Error) => e.message),
    grants: async () => ((await t.loadState()) as Any).connector?.grants.length ?? 0,
    job: async ({ ms }) => {
      let on = false;
      return C.aloneWhile("job:test", () => ((on = true), setTimeout(() => (on = false), ms), true), () => on, 50);
    },
    alone: async ({ ms }) => (await C.alone("ticks", () => new Promise((r) => setTimeout(() => r("ran"), ms)))) ?? "not mine",
    leaseShort: async () => !!(await C.lease("job:short", 900)),
    queue: async ({ key }) => {
      const { seal } = await import("../lib/google/crypto.ts");
      await t.tableInternals.mutate((d: Any) => {
        const b = ((d.outbox ??= {}).mem_jordan ??= { items: [], sent: [] });
        b.grant = { token: seal("R"), email: "jordan@example.com", scopes: ["https://www.googleapis.com/auth/gmail.send"], connectedAt: "2026-01-01T00:00:00.000Z", status: "ok" };
      });
      await S.approve(TOKEN, { key, to: "dana@cedarpine.example", toName: "Dana", subject: `Idea ${key}`, body: "Hi", kind: "record" } as never);
    },
    claimNote: async ({ key }) => {
      const x = ((await t.loadState()) as Any).outbox.mem_jordan.items.find((i: Any) => i.key === key);
      return C.once("leases", "note", `${x.id}:${x.approvedAt}:0`, 60_000);
    },
    send: async ({ later }) => S.sendDue(Date.now() + later),
    note: async ({ key }) => ((await t.loadState()) as Any).outbox.mem_jordan.items.find((i: Any) => i.key === key)?.status,
    scan: async () => t.applyScan({ roles: [{ key: "k1", company: "Acme Robotics", domain: null, title: "Fractional VP Sales", function: "Sales", type: "Fractional", url: "https://jobs.example.com/1", source: "board", postedAt: null, rate: null, hoursPerWeek: null }], sources: [{ source: "board", fetched: 1, matched: 1 }] } as never),
    digest: async () => t.sendDigests(undefined, "https://post.example.com"),
    monthly: async ({ at }) => (await import("../lib/inviteMonthly.ts")).monthlyInvites("https://post.example.com", at),
    /** The new Privacy Policy already in effect (lib/policy): the monthly email waits for it. */
    policyOn: async () => t.tableInternals.mutate((d: Any) => void ((d.grow ??= {}).policy = structuredClone(POLICY_ON))),
    policyOff: async () => t.tableInternals.mutate((d: Any) => void delete d.grow?.policy),
    notice: async ({ at }) => {
      process.env.RN_POLICY_NOTICE = "1";
      return (await import("../lib/policy/notice.ts")).policyNotice("https://post.example.com", at, 0);
    },
    told: async () => Object.values(((await t.loadState()) as Any).grow?.policy?.to ?? {}).map((x: Any) => x.s),
    status: async () => C.claimsStatus(),
    saved: async () => t.saved(),
  };
  const { createInterface } = await import("node:readline");
  createInterface({ input: process.stdin }).on("line", (l) => {
    const { i, cmd, arg } = JSON.parse(l);
    run[cmd](arg ?? {}).then((v) => ({ v: v ?? null }), (e: Error) => ({ err: `${e.message}` })).then((r) => process.stdout.write(`OUT ${JSON.stringify({ i, ...r })}\n`));
  });
  await new Promise(() => {});
}

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!ADMIN_URL) {
  if (process.env.CI) {
    console.log("FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)");
    process.exit(1);
  }
  console.log("skipped: set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(0);
}
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DB = `rn_claims_${process.pid}`;
await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
await admin.query(`CREATE DATABASE ${DB}`);
const target = new URL(ADMIN_URL);

/* Postgres through a proxy, to count connections and take it away. */
let accepted = 0;
let up = true;
const socks = new Set<net.Socket>();
const proxy = net.createServer((c) => {
  accepted++;
  c.on("error", () => {});
  if (!up) return void c.destroy();
  const u = net.connect(Number(target.port || 5432), target.hostname === "localhost" ? "127.0.0.1" : target.hostname);
  for (const s of [c, u]) socks.add(s), s.on("close", () => socks.delete(s));
  u.on("error", () => c.destroy());
  c.on("close", () => u.destroy());
  u.on("close", () => c.destroy());
  c.pipe(u);
  u.pipe(c);
});
await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", () => r()));
const dbUrl = new URL(ADMIN_URL);
dbUrl.pathname = `/${DB}`;
const direct = dbUrl.toString();
dbUrl.hostname = "127.0.0.1";
dbUrl.port = String((proxy.address() as AddressInfo).port);
const away = (x: boolean) => {
  up = !x;
  if (x) for (const s of socks) s.destroy();
};

/* The fakes: Google and the mailer. */
const gmail: string[] = [];
const mails: string[] = [];
const fakes = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const json = (b: unknown) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(b)));
  if (req.url!.endsWith("/messages/send")) {
    gmail.push(Buffer.from(JSON.parse(raw).raw, "base64url").toString("utf8"));
    await sleep(100);
    return json({ id: `m${gmail.length}`, threadId: "t" });
  }
  if (req.url === "/mail") return mails.push(JSON.parse(raw).to[0]), await sleep(50), json({ id: "x" });
  json({ access_token: "A", expires_in: 3600, scope: "https://www.googleapis.com/auth/gmail.send", token_type: "Bearer" });
});
await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", () => r()));
const FAKE = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;

const DIR = mkdtempSync(path.join(tmpdir(), "rn-claims-"));
const base = path.join(DIR, "base");
mkdirSync(base);
const members = [{ id: "mem_jordan", name: "Jordan Avery", email: "jordan@example.com", title: "Fractional CRO", token: TOKEN }, { id: "mem_mo", name: "Mo Other", email: "mo@example.com", title: "Fractional CMO", token: "tok-claims-mo-0001" }];
writeFileSync(path.join(base, "intel-seed.json"), JSON.stringify({ builtAt: "2026-01-01T00:00:00.000Z", members, companies: [], engagements: [], contacts: [] }));
const DAY = 86_400_000;
const iso = (n: number) => new Date(Date.now() + n * DAY).toISOString();
writeFileSync(path.join(base, "intel.json"), JSON.stringify({ ledger: [], values: {}, seen: { mem_jordan: iso(0), mem_mo: iso(0) }, profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true, function: "Sales" }])), paths: Object.fromEntries(members.map((m) => [m.id, { linkedin: { at: iso(-9), skipped: 0, rows: [{ f: "Quite", l: "Eligible", p: "Fractional CFO", e: "quite.eligible@outside-mail.co" }] } }])), billing: { members: { mem_jordan: { customerId: "cus_j", trialStartedAt: iso(-40), trialEndsAt: iso(-26) } }, events: [], payments: [], ended: [] } }));
const clean: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_)/.test(k)) clean[k] = v;
const env = {
  ...clean, CLAIMS_CHILD: "1", DATABASE_URL: dbUrl.toString(), RN_SCAN_TEST: "1", RN_SEND: "1", RN_ID_SECRET: "claims-made-up", GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "y", RN_GOOGLE_API_TEST: FAKE, RESEND_API_KEY: "k",
  RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: `${FAKE}/mail`, RN_DIGEST_ALL: "1", RN_INVITE_MONTHLY: "1", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_MCP_TEST: "1", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up",
  STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", STRIPE_PRICE_TOPUP: "price_t", STRIPE_PRICE_CLOSE_MONTH: "price_cm", STRIPE_PRICE_CLOSE_YEAR: "price_cy", STRIPE_API_URL: FAKE,
};
let log = "";
const kids: ChildProcess[] = [];
process.on("exit", () => kids.forEach((k) => k.kill("SIGKILL")));
/** A process on a data folder. */
function start(dir: string, claims = "all") {
  const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-claims.mts")], { cwd: ROOT, env: { ...env, RN_DATA_DIR: dir, ...(claims ? { RN_DB_CLAIMS: claims } : {}) }, stdio: ["pipe", "pipe", "pipe"] });
  kids.push(c);
  let buf = "";
  let n = 0;
  const wait = new Map<number, (x: any) => void>();
  c.stderr!.on("data", (d) => (log += d));
  c.stdout!.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
      const l = buf.slice(0, i);
      if (!l.startsWith("OUT ")) continue;
      const r = JSON.parse(l.slice(4));
      wait.get(r.i)?.(r.err ? { err: r.err } : r.v);
      wait.delete(r.i);
    }
  });
  c.on("close", () => wait.forEach((f) => f({ killed: true })));
  const ask = (cmd: string, arg?: unknown): Promise<any> => new Promise((r) => (wait.set(++n, r), c.stdin!.write(`${JSON.stringify({ i: n, cmd, arg })}\n`)));
  return { ask, stop: async () => (await ask("saved"), c.kill("SIGKILL"), await sleep(50)), kill: () => c.kill("SIGKILL") };
}
let seq = 0;
const copy = (from = base) => {
  const d = path.join(DIR, `v${++seq}`);
  cpSync(from, d, { recursive: true });
  return d;
};
const topup = (n: number) => ({ id: `evt_top_${n}`, type: "checkout.session.completed", created: Math.floor(Date.now() / 1000), data: { object: { id: `cs_${n}`, mode: "payment", payment_status: "paid", customer: "cus_j", amount_total: 1000, metadata: { kind: "topup" } } } });
const db = new pg.Client({ connectionString: direct });
await db.connect();

try {
  console.log("1. Off");
  let a = start(copy(), "");
  await a.ask("hook", topup(1));
  const l0 = await a.ask("link");
  const off = [await a.ask("redeem", { token: l0.token }), await a.ask("alone", { ms: 1 }), (await a.ask("credits")).length, await a.ask("status")];
  check("no flag: money, codes and jobs work, no connection is opened, no table made", off[0] === true && off[1] === "ran" && off[2] === 1 && off[3] === null && accepted === 0 && (await db.query("SELECT to_regclass('once_keys') AS t")).rows[0].t === null, { off, accepted });
  await a.stop();

  console.log("\n2. Money");
  let da = copy();
  a = start(da);
  const many = await a.ask("hookMany", { ev: topup(2), n: 8 });
  const ok = many.filter((r: Any) => r.status === 200).length;
  check("8 deliveries of one event at once: its credits once, the rest told it is done or to send again", (await a.ask("credits")).length === 1 && ok >= 1 && many.every((r: Any) => r.status === 200 || r.status === 503), many.map((r: Any) => r.status));
  check("sent again later: 200, nothing more", (await a.ask("hook", topup(2))).body.why === "duplicate" && (await a.ask("credits")).length === 1);
  const plan = { id: "evt_inv", type: "invoice.paid", created: Math.floor(Date.now() / 1000), data: { object: { id: "in_year", subscription: "sub_1", customer: "cus_j", billing_reason: "subscription_create", amount_paid: 50000, lines: { data: [{ period: { start: Math.floor(Date.now() / 1000) - 35 * 86400, end: Math.floor(Date.now() / 1000) + 330 * 86400 }, price: { id: "price_y", recurring: { interval: "year" } } }] } } } };
  await a.ask("hook", plan);
  await a.stop();
  // Two processes, each with the state as it was: neither knows what the other does.
  const [x, y] = [start(copy(da)), start(copy(da))];
  await Promise.all([x.ask("credits"), y.ask("credits")]);
  const both = await Promise.all([x.ask("hook", topup(3)), y.ask("hook", topup(3))]);
  const inBoth = (await Promise.all([x.ask("credits"), y.ask("credits")])).map((c) => c.filter((r: string) => r.includes("cs_3")).length);
  check("one event at two processes at once: one gives the credits", inBoth[0] + inBoth[1] === 1 && both.filter((r) => r.status === 200 && !r.body.why).length === 1, { both, inBoth });
  // The same credit line by two roads: a second event about the same checkout.
  const twin = { ...topup(3), id: "evt_twin" };
  const roads = await Promise.all([x.ask("hook", twin), y.ask("hook", twin)]);
  const after = (await Promise.all([x.ask("credits"), y.ask("credits")])).map((c) => c.filter((r: string) => r.includes("cs_3")).length);
  check("another event for the same payment: no second credit line, in either", after[0] + after[1] === 1, { roads, after });
  await Promise.all([x.stop(), y.stop()]);

  for (const [die, what] of [["claim", "after the claim, before the credits"], ["done", "after the credits reached the disk"]]) {
    const d = copy();
    let p = start(d);
    const n = die === "claim" ? 4 : 5;
    check(`(killed ${what})`, (await p.ask("hookDie", { ev: topup(n), die })).killed === true);
    p = start(d);
    const soon = await p.ask("hook", topup(n));
    await db.query("UPDATE money_keys SET until = now() - interval '1 second' WHERE status = 'begun'");
    const late = await p.ask("hook", topup(n));
    const c = (await p.ask("credits")).filter((r: string) => r.includes(`cs_${n}`)).length;
    check(`sent again at once: told to wait; once the claim runs out: the credits are there, once`, soon.status === 503 && late.status === 200 && c === 1, { soon: soon.status, late, c });
    await p.stop();
  }
  // An older state put back: Postgres remembers what it does not hold, and only an admin has it forgotten (scripts/test-db-money.mts).
  let p = start(copy());
  const re = await p.ask("hook", topup(2));
  check("an older state put back: nothing is given by itself, and Stripe is told to send it again", re.status === 503 && (await p.ask("credits")).length === 0 && /is not in the state/.test(log), re);
  await p.stop();
  // The yearly plan's month: due in two processes at once.
  const st = JSON.parse(readFileSync(path.join(base, "intel.json"), "utf8"));
  st.billing.members.mem_jordan = { ...st.billing.members.mem_jordan, invoiceId: "in_y2", periodStart: iso(-70), proUntil: iso(290), interval: "year", tier: "pro", paidSince: iso(-70), subscriptionId: "sub_2" };
  const yr = copy();
  writeFileSync(path.join(yr, "intel.json"), JSON.stringify(st));
  const [m1, m2] = [start(copy(yr)), start(copy(yr))];
  await Promise.all([m1.ask("credits"), m2.ask("credits")]);
  await Promise.all([m1.ask("visit"), m2.ask("visit")]);
  const months = (await Promise.all([m1.ask("credits"), m2.ask("credits")])).flat().filter((r: string) => r.startsWith("plan:plan.in_y2"));
  await m1.ask("sweep");
  check("a yearly plan's month of credits: one of two processes gives it, a later sweep gives none", months.length === 1 && (await Promise.all([m1.ask("credits"), m2.ask("credits")])).flat().filter((r: string) => r.startsWith("plan:plan.in_y2")).length === 1, months);
  away(true);
  const no = await m1.ask("hook", topup(6));
  check("Postgres away: Stripe hears 503 and nothing changes", no.status === 503 && !(await m1.ask("credits")).some((r: string) => r.includes("cs_6")), no);
  away(false);
  check("Postgres back: the next delivery counts", (await m1.ask("hook", topup(6))).status === 200 && (await m1.ask("credits")).some((r: string) => r.includes("cs_6")));
  await Promise.all([m1.stop(), m2.stop()]);

  console.log("\n3. Codes");
  let dir = copy();
  p = start(dir);
  const links = [await p.ask("link"), await p.ask("link"), await p.ask("link")];
  await p.stop();
  const [c1, c2] = [start(copy(dir)), start(copy(dir))];
  await Promise.all([c1.ask("credits"), c2.ask("credits")]);
  const r1 = await Promise.all([c1.ask("redeem", { token: links[0].token }), c2.ask("redeem", { token: links[0].token })]);
  check("one link opened at two processes at once: signs in once", r1.filter(Boolean).length === 1, r1);
  const r2 = await Promise.all([c1.ask("code", { code: links[1].code }), c2.ask("code", { code: links[1].code })]);
  check("one code typed at two at once: signs in once, and its link is spent with it", r2.filter(Boolean).length === 1 && !(await c1.ask("redeem", { token: links[1].token })) && !(await c2.ask("redeem", { token: links[1].token })), r2);
  const wrong = links.some((l) => l.code === "000000") ? "111111" : "000000";
  // Two tries went above; three more wrong ones, split between the two.
  for (const c of [c1, c2, c1]) await c.ask("code", { code: wrong });
  check("5 tries counted across both: the right code is refused at the sixth, wherever", !(await c2.ask("code", { code: links[2].code })) && !(await c1.ask("code", { code: links[2].code })));
  await c1.stop();
  const away1 = await c2.ask("link");
  away(true);
  check("Postgres away: nobody is locked out", (await c2.ask("redeem", { token: away1.token })) === true && !(await c2.ask("redeem", { token: away1.token })));
  away(false);
  await c2.stop();
  // The connector: asked for in one process, allowed in another after a restart, exchanged in a third.
  dir = copy();
  const redirect = "http://127.0.0.1:9/cb";
  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  p = start(dir);
  const au = await p.ask("authorize", { redirect, challenge });
  await p.stop();
  p = start(dir);
  const code = await p.ask("decide", { req: au.req });
  check("the connector's request outlives a restart (a deploy while the member reads the page), and is answered once", typeof code === "string" && (await p.ask("decide", { req: au.req })) === null, { au, code });
  await p.stop();
  p = start(dir);
  const ex = [await p.ask("exchange", { id: au.id, code, verifier, redirect })];
  const g1 = await p.ask("grants");
  await p.stop();
  p = start(dir);
  ex.push(await p.ask("exchange", { id: au.id, code, verifier, redirect }));
  check("its code too: exchanged once; used again, even after a restart, the grant it made ends", ex[0] === "ok" && g1 === 1 && /already used/.test(ex[1]) && (await p.ask("grants")) === 0, { ex, g1 });
  const kept = JSON.stringify((await db.query("SELECT * FROM handoffs UNION ALL SELECT kind, key, to_jsonb(n), NULL, expires FROM once_keys")).rows);
  check("Postgres holds hashes, never a code, a link or a key that works", !kept.includes(code) && !links.some((l) => kept.includes(l.token) || kept.includes(`"${l.code}"`)) && !kept.includes(TOKEN));
  await p.stop();

  console.log("\n4. Leases");
  dir = copy();
  p = start(dir);
  await p.ask("queue", { key: "a" });
  await p.ask("queue", { key: "b" });
  await p.ask("queue", { key: "c" });
  await p.ask("scan");
  await p.stop();
  const [k1, k2] = [start(copy(dir)), start(copy(dir))];
  await Promise.all([k1.ask("credits"), k2.ask("credits")]);
  const both1 = await Promise.all([k1.ask("alone", { ms: 400 }), sleep(80).then(() => k2.ask("alone", { ms: 1 }))]);
  check("the due-work look: one process at a time, then the other may", both1[0] === "ran" && both1[1] === "not mine" && (await k2.ask("alone", { ms: 1 })) === "ran", both1);
  const j1 = await k1.ask("job", { ms: 700 });
  const j2 = await k2.ask("job", { ms: 1 });
  await sleep(1000);
  check("a job runs in one, for as long as it runs", j1 === true && j2 === false && (await k2.ask("job", { ms: 1 })) === true, { j1, j2 });
  // Claimed by a process that died before the note went.
  await k1.ask("claimNote", { key: "c" });
  await db.query("UPDATE once_keys SET at = now() - interval '10 minutes' WHERE kind = 'note'");
  const n2 = await Promise.all([k1.ask("send", { later: 31_000 }), k2.ask("send", { later: 31_000 })]);
  const went = (k: string) => gmail.filter((m) => m.includes(`Idea ${k}`)).length;
  check("two notes due in two processes at once: each goes out once", went("a") === 1 && went("b") === 1 && n2[0] + n2[1] === 2, { n2, a: went("a"), b: went("b") });
  await k1.ask("send", { later: 31_000 });
  check("a note claimed by a process that died: its member is asked, it is not sent", went("c") === 0 && (await k1.ask("note", { key: "c" })) === "unsure", await k1.ask("note", { key: "c" }));
  const d2 = await Promise.all([k1.ask("digest"), k2.ask("digest")]);
  check("the weekly email run in two at once: one email each", mails.length === 2 && new Set(mails).size === 2 && d2[0] + d2[1] === 2, { d2, mails: mails.length });
  // "Fractionals to invite" (lib/inviteMonthly.ts), the third Wednesday of January 2027: a key a member a month.
  const wed = { at: Date.parse("2027-01-20T14:00:00Z") };
  mails.length = 0;
  await k1.ask("policyOn");
  const mo = await Promise.all([k1.ask("monthly", wed), k2.ask("monthly", wed)]);
  check("the monthly email run in two at once: one email each", mails.length === 2 && new Set(mails).size === 2 && mo[0] + mo[1] === 2, { mo, mails: mails.length });
  // The notice that the Privacy Policy changes (lib/policy): each member once, whichever process gets there.
  await k1.ask("policyOff");
  mails.length = 0;
  const nAt = { at: Date.parse("2026-12-28T14:05:00Z") };
  const nn = await Promise.all([k1.ask("notice", nAt), k2.ask("notice", nAt)]);
  const told = (await k1.ask("told")) as string[];
  check("the policy notice run in two at once: one email each, both agree", mails.length >= 2 && new Set(mails).size === mails.length && nn[0] + nn[1] === mails.length && told.length === mails.length, { nn, told, mails: mails.length });
  // Its process ended with the key taken: asked again under the same key at the mailer inside its 24 hours, never after.
  const went1 = mails.length;
  const old = async (by: string) => (await k1.ask("policyOff"), await db.query(`UPDATE once_keys SET at = now() - interval '${by}' WHERE kind = 'policy'`), k1.ask("notice", nAt));
  check("a notice whose key was just taken waits", (await old("1 minute")) === 0 && mails.length === went1);
  check("a day later it is marked and never sent", (await old("25 hours")) === 0 && mails.length === went1 && ((await k1.ask("told")) as string[]).every((x) => x === "going"));
  check("minutes later it is asked again, under the same key", (await old("20 minutes")) === told.length && mails.length === went1 + told.length && ((await k1.ask("told")) as string[]).every((x) => x === "sent"));
  check("(a lease held)", (await k1.ask("leaseShort")) === true && (await k2.ask("leaseShort")) === false);
  await sleep(1500);
  check("held past its time while its process lives", (await k2.ask("leaseShort")) === false);
  k1.kill();
  await sleep(1200);
  check("a killed holder's lease frees itself", (await k2.ask("leaseShort")) === true);
  away(true);
  check("Postgres away: work waits, nothing runs twice", (await k2.ask("alone", { ms: 1 })) === "not mine");
  away(false);
  const s2 = await k2.ask("status");
  check("the admin endpoint's counts", s2.on.length === 3 && s2.counts.leases.won > 0 && s2.counts.leases.lost > 0 && s2.counts.leases.down > 0, s2);
  await k2.stop();
  check("no id, address or key in the log", !/mem_jordan|jordan@|cs_\d|evt_|tok-claims/.test(log), log.slice(-300));
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  kids.forEach((k) => k.kill("SIGKILL"));
  await db.end().catch(() => {});
  away(true);
  proxy.close();
  fakes.closeAllConnections();
  fakes.close();
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) console.log(log.split("\n").filter((l) => !/DISK/.test(l)).slice(-15).join("\n"));
process.exit(failed ? 1 : 0);
