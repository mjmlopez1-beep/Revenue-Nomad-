/**
 * Nothing goes out twice (lib/send, lib/table.ts sendDigests), whenever the process ends.
 *
 *   npx tsx scripts/test-send-once.mts      exits 1 on any failure
 *
 * Merlin's own send code runs in child processes that are killed (SIGKILL) at a chosen moment: when Google or the mailer,
 * local fakes here, has the request in hand. A new process then takes over the same data folder.
 *  1. A member's note, killed while Gmail has it: never sent again; after 2 minutes its member is asked "Did your note to Dana
 *     go out?", in the outbox and the bell. Yes: it counts as sent, with what a sent note does. No: it waits for a new
 *     tap, and that tap sends it once. A second answer changes nothing.
 *  2. Killed after the claim and before Gmail (Google's token was being asked): asked about too, not sent by itself.
 *  3. Gmail silent, cut off, or failing in the middle (500, 502): asked, not retried. Busy (503, 429): tried again, as
 *     Google asks. Google's token out of reach: tried again, since the note never left.
 *  4. The weekly email, killed while the mailer has one: the next run sends it to everyone else, never twice to anyone;
 *     one the mailer refused goes on the next run; one it never answered does not. Each email carries its own key.
 * Everyone is made up; no network beyond 127.0.0.1.
 */
import { growJoined } from "./policyOn.mts";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const TOKEN = "tok-once-jordan-0001";
type Any = Record<string, any>;

/* ---------- a child: one command against the data folder ---------- */
if (process.env.ONCE_CMD) {
  const [cmd, arg = ""] = process.env.ONCE_CMD.split("|");
  const t = await import("../lib/table.ts");
  const S = await import("../lib/send/index.ts");
  const out = (x: unknown) => new Promise<void>((r) => process.stdout.write(`OUT ${JSON.stringify(x)}\n`, () => r()));
  const box = async () => {
    const s = (await t.loadState()) as Any;
    return { items: (s.outbox?.mem_jordan?.items ?? []).map((x: Any) => ({ id: x.id, key: x.key, status: x.status, body: x.body, note: x.note })), sent: s.outbox?.mem_jordan?.sent.length ?? 0, bell: (s.inbox?.mem_jordan ?? []).map((x: Any) => x.line), pipeline: s.pipeline?.mem_jordan?.entries?.length ?? 0, digest: s.digest };
  };
  if (cmd === "queue") {
    const { seal } = await import("../lib/google/crypto.ts");
    await t.tableInternals.mutate((d: Any) => {
      const b = ((d.outbox ??= {}).mem_jordan ??= { items: [], sent: [] });
      b.grant = { token: seal("R-once"), email: "jordan@example.com", scopes: ["https://www.googleapis.com/auth/gmail.send"], connectedAt: "2026-01-01T00:00:00.000Z", status: "ok" };
    });
    const co = t.tableInternals.pubId("c_cedar");
    await S.approve(TOKEN, { key: arg, to: "dana@cedarpine.example", toName: "Dana Whitfield", subject: `A quick idea ${arg}`, body: `Hi Dana ${arg}`, kind: "record", company: co, effect: { type: "pipeline.sent", companyId: co, from: "record", channel: "email", to: { name: "Dana Whitfield", role: "CEO" } } } as never);
  } else if (cmd === "send") await S.sendDue(Date.now() + Number(arg || 31_000));
  else if (cmd === "answer") await S.answerUnsure(TOKEN, arg.split(",")[0], arg.split(",")[1] === "yes");
  else if (cmd === "cancel") await S.cancel(TOKEN, arg).catch((e: Error) => out({ said: e.message }).then(() => process.exit(0)));
  else if (cmd === "scan") await t.applyScan({ roles: [{ key: `k${arg}`, company: arg === "1" ? "Acme Robotics" : "Delta Freight", domain: null, title: "Fractional VP Sales", function: "Sales", type: "Fractional", url: `https://jobs.example.com/${arg}`, source: "board", postedAt: null, rate: null, hoursPerWeek: null }], sources: [{ source: "board", fetched: 1, matched: 1 }] } as never);
  else if (cmd === "digest") await out({ emailed: await t.sendDigests(arg || undefined, "https://post.example.com") });
  await t.saved();
  await out(await box());
  process.exit(0);
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};
const DIR = mkdtempSync(path.join(tmpdir(), "rn-once-"));
const members = [
  { id: "mem_jordan", name: "Jordan Avery", email: "jordan@example.com", title: "Fractional CRO", token: TOKEN },
  ...["mo", "sal", "flo"].map((n) => ({ id: `mem_${n}`, name: `${n[0].toUpperCase()}${n.slice(1)} Other`, email: `${n}@example.com`, title: "Fractional CRO", token: `tok-once-${n}-0001` })),
];
writeFileSync(path.join(DIR, "intel-seed.json"), JSON.stringify({ builtAt: "2026-01-01T00:00:00.000Z", members, companies: [{ id: "c_cedar", fields: { name: "Cedar and Pine Software", website: "https://www.cedarpine.example" } }], engagements: [], contacts: [] }));
writeFileSync(path.join(DIR, "intel.json"), JSON.stringify({ grow: growJoined(members.map((m) => m.id)), ledger: [], values: {}, unlocks: { "c_cedar.identity": ["mem_jordan"] }, seen: Object.fromEntries(members.map((m) => [m.id, new Date().toISOString()])), profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true, function: "Sales" }])) }));

/* ---------- the fakes: Google and the mailer ---------- */
const gmail: string[] = [];
const mails: { to: string; key: string }[] = [];
let on: (what: "token" | "gmail" | "mail", res: ServerResponse) => boolean = () => false;
const fakes = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const u = new URL(req.url ?? "/", "http://x");
  const json = (status: number, b: unknown) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(b)));
  if (u.pathname.endsWith("/messages/send")) {
    gmail.push(Buffer.from(JSON.parse(raw).raw, "base64url").toString("utf8"));
    if (on("gmail", res)) return;
    return json(200, { id: `msg${gmail.length}`, threadId: `t${gmail.length}` });
  }
  if (u.pathname === "/mail") {
    mails.push({ to: JSON.parse(raw).to[0], key: String(req.headers["idempotency-key"] ?? "") });
    if (on("mail", res)) return;
    return json(200, { id: `m${mails.length}` });
  }
  if (/token/.test(u.pathname)) {
    if (on("token", res)) return;
    return json(200, { access_token: "A-once", expires_in: 3600, scope: "https://www.googleapis.com/auth/gmail.send", token_type: "Bearer" });
  }
  json(404, {});
});
await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", () => r()));
const BASE = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) env[k] = v;
Object.assign(env, {
  RN_DATA_DIR: DIR, RN_SCAN_TEST: "1", RN_SEND: "1", RN_ID_SECRET: "once-made-up", GOOGLE_CLIENT_ID: "once.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "once-made-up", RN_GOOGLE_API_TEST: BASE,
  GOOGLE_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: `${BASE}/mail`, RN_DIGEST_ALL: "1", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off",
});
let proc: ChildProcess | null = null;
let log = "";
/** Run one command in a new process. Null when it was killed. */
const run = (cmd: string): Promise<Any | null> =>
  new Promise((resolve) => {
    let out = "";
    const c = (proc = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-send-once.mts")], { cwd: ROOT, env: { ...env, ONCE_CMD: cmd }, stdio: ["ignore", "pipe", "pipe"] }));
    c.stdout!.on("data", (d) => (out += d));
    c.stderr!.on("data", (d) => (log += d));
    c.on("close", (_code, sig) => {
      const lines = out.split("\n").filter((l) => l.startsWith("OUT ")).map((l) => JSON.parse(l.slice(4)) as Any);
      resolve(sig || !lines.length ? null : Object.assign({}, ...lines));
    });
  });
const killAt = (what: string) => (on = (w) => (w === what ? (proc!.kill("SIGKILL"), true) : false));
const fine = () => (on = () => false);
const one = (b: Any | null, key: string): Any => b?.items.find((x: Any) => x.key === key) ?? {};
const sentOf = (key: string) => gmail.filter((x) => x.includes(`A quick idea ${key}`)).length;
const LATER = 10 * 60_000;

try {
  console.log("1. Killed while Gmail has the note");
  await run("queue|a");
  killAt("gmail");
  check("(the process was killed with the note at Gmail)", (await run("send")) === null && sentOf("a") === 1);
  fine();
  let b = await run("send|60000");
  check("the next process, at once: still going out, not sent again", one(b, "a").status === "sending" && sentOf("a") === 1, one(b, "a"));
  b = await run(`send|${LATER}`);
  check("2 minutes on: its member is asked, in plain words, and the bell says so once", one(b, "a").status === "unsure" && /^Did your note to Dana go out\?/.test(one(b, "a").note) && b!.bell.filter((x: string) => x === "Did your note to Dana go out?").length === 1, b);
  check("the text is kept, to send again if they say so", /Hi Dana a/.test(one(b, "a").body));
  b = await run(`send|${LATER * 3}`);
  check("and Merlin never sends it by itself", sentOf("a") === 1 && one(b, "a").status === "unsure" && b!.bell.length === 1);
  const no = await run(`cancel|${one(b, "a").id}`);
  check("Undo asks the same question, it doesn't guess", /Did your note to Dana go out/.test(no?.said ?? ""), no);
  b = await run(`answer|${one(b, "a").id},yes`);
  check("Yes: sent, its text gone, counted in the day's limit and in the pipeline", one(b, "a").status === "sent" && one(b, "a").body === null && b!.sent === 1 && b!.pipeline === 1 && sentOf("a") === 1, b);
  b = await run(`answer|${one(b, "a").id},no`);
  check("a second answer changes nothing", one(b, "a").status === "sent" && b!.sent === 1);

  console.log("\n2. Killed after the claim, before Gmail");
  await run("queue|b");
  killAt("token");
  check("(the process was killed asking Google for a token)", (await run("send")) === null && sentOf("b") === 0);
  fine();
  b = await run(`send|${LATER}`);
  check("asked about too, not sent by itself", one(b, "b").status === "unsure" && sentOf("b") === 0, one(b, "b"));
  b = await run(`answer|${one(b, "b").id},no`);
  check("No: it waits for a new tap", one(b, "b").status === "held" && /Hi Dana b/.test(one(b, "b").body) && sentOf("b") === 0);
  await run("queue|b");
  b = await run(`send|${LATER}`);
  check("that tap sends it, once", one(b, "b").status === "sent" && sentOf("b") === 1, one(b, "b"));

  console.log("\n3. What Gmail says, or doesn't");
  const answers: [string, (res: ServerResponse) => void, boolean][] = [
    ["cut off without an answer", (r) => r.destroy(), true],
    ["500 in the middle", (r) => (r.writeHead(500), r.end("{}")), true],
    ["502", (r) => (r.writeHead(502), r.end("{}")), true],
    ["an answer with no id", (r) => (r.writeHead(200), r.end("{}")), true],
    ["503, busy", (r) => (r.writeHead(503), r.end("{}")), false],
    ["429, too many", (r) => (r.writeHead(429), r.end("{}")), false],
  ];
  for (const [i, [name, give, asks]] of answers.entries()) {
    const key = `c${i}`;
    await run(`queue|${key}`);
    on = (w, res) => (w === "gmail" ? (give(res), true) : false);
    b = await run("send");
    fine();
    const first = one(b, key).status;
    b = await run(`send|${LATER}`);
    check(`${name}: ${asks ? "asked, never tried again" : "tried again and sent"}`, asks ? first === "unsure" && one(b, key).status === "unsure" && sentOf(key) === 1 : first === "queued" && one(b, key).status === "sent" && sentOf(key) === 2, { first, now: one(b, key).status, n: sentOf(key) });
  }
  await run("queue|t");
  on = (w, res) => (w === "token" ? (res.destroy(), true) : false);
  b = await run("send");
  fine();
  const wait = one(b, "t").status;
  b = await run(`send|${LATER}`);
  check("Google's token out of reach: the note never left, so it is tried again", wait === "queued" && one(b, "t").status === "sent" && sentOf("t") === 1, { wait, now: one(b, "t") });

  console.log("\n4. The weekly email");
  await run("scan|1");
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  let left = 2;
  on = (w) => (w === "mail" && --left === 0 ? (proc!.kill("SIGKILL"), true) : false);
  check("(killed while the mailer had the second email)", (await run(`digest|${day(0)}`)) === null && mails.length === 2);
  fine();
  const next = await run(`digest|${day(0.1)}`);
  const per = new Map<string, number>();
  for (const m of mails) per.set(m.to, (per.get(m.to) ?? 0) + 1);
  check("the next run emails the rest, and nobody twice", next?.emailed === 2 && per.size === 4 && [...per.values()].every((n) => n === 1), [...per.values()]);
  check("each email carries a key of its own, never an id or an address", new Set(mails.map((m) => m.key)).size === 4 && mails.every((m) => /^digest:[0-9a-f]{24}:\d{4}-\d\d-\d\d$/.test(m.key)), mails.map((m) => m.key));
  await run("scan|2");
  mails.length = 0;
  let k = 0;
  on = (w, res) => {
    if (w !== "mail") return false;
    k++;
    if (k === 1) return res.writeHead(422), res.end("{}"), true;
    if (k === 2) return res.destroy(), true;
    return false;
  };
  const w2 = await run(`digest|${day(6.9)}`);
  fine();
  const [refused, silent] = [mails[0]?.to, mails[1]?.to];
  const w3 = await run(`digest|${day(6.95)}`);
  const again = mails.slice(4).map((m) => m.to);
  check("one the mailer refused goes on the next run; one it never answered does not", w2?.emailed === 2 && w3?.emailed === 1 && again.length === 1 && again[0] === refused && again[0] !== silent, { w2: w2?.emailed, w3: w3?.emailed, again: again.length });
  check("no note's text or address in the log", !/Hi Dana|@cedarpine|@example/.test(log), log.slice(-300));
  check("the state on the disk holds no text of a sent note", !readFileSync(path.join(DIR, "intel.json"), "utf8").includes("Hi Dana a"));
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  fakes.closeAllConnections();
  fakes.close();
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) console.log(log.slice(-1500));
process.exit(failed ? 1 : 0);
