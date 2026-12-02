/**
 * The backup restore drill (docs/RESTORE-RUNBOOK.md), end to end on a made-up seed in a temporary
 * data folder. Nothing real is read: no member data, no seed, no keys, no network beyond 127.0.0.1.
 *
 *   npx tsx scripts/test-restore-drill.mts
 *
 *  1. Build a real state through the app's own code paths (lib/table.ts): members join, add facts
 *     and the seats they held, unlock companies, follow them, spend and earn credits.
 *  2. Let a write make the day's snapshot (lib/backup.ts snapshot: backups/intel-YYYY-MM-DD.json) and
 *     the off-site copy: putObject sends a PUT to a fake S3 server here, which checks its AWS
 *     Signature V4 on its own (not with lib/backup.ts's code) and keeps the object.
 *  3. Restore, each in a fresh process: (a) intel.json cut short, (b) intel.json deleted, (c) the
 *     off-site object put back as a backup file on an empty volume, and as intel.restore.json over a
 *     wrong state, (d) the admin export (GET /api/table?export=1) put back as intel.json. Every count
 *     must come back exactly: members, each member's credit balance, the ledger, unlocks, seats,
 *     companies, facts. After a restore a write must not upload over today's off-site copy
 *     (holdUploads), and today's local snapshot must stay as it was.
 *  4. Storage (lib/storage.ts): the admin's disk report adds up, the over-70% warning is one line a
 *     day, and only admins see the report.
 *
 * Scenarios run in their own processes (the table keeps its state in memory and a damaged file is
 * only met at start), with `--child <name>`, like scripts/test-robust.mts.
 */
import { spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const THIS = fileURLToPath(import.meta.url);
const args = process.argv.slice(2);
const DAY = 86_400_000;
const TODAY = new Date().toISOString().slice(0, 10);

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 600)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

/* ---------- a made-up seed: every person and company in it is invented ---------- */
const SEED = {
  builtAt: new Date(Date.now() - 20 * DAY).toISOString(),
  members: [
    { id: "m_ann", name: "Ann Drill", email: "ann.drill@example.com", title: "Fractional VP Sales", token: "tok-ann-drill" },
    { id: "m_bob", name: "Bob Drill", email: "bob.drill@example.com", title: "Fractional CMO", token: "tok-bob-drill" },
    { id: "m_ada", name: "Ada Admin", email: "ada.admin@example.com", title: "Founder", token: "tok-ada-drill" },
  ],
  companies: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: `c_drill${i}`, fields: { name: `Drillco ${i}`, industry: "SaaS" } })),
  engagements: [{ id: "e_drill1_x", companyId: "c_drill1", fields: { source: "Published engagement", function: "Sales", role: "Fractional VP Sales", start: "2025-03", status: "Active", type: "Fractional" } }],
  contacts: [],
};
const S3 = { bucket: "tp-backups-drill", keyId: "AKDRILLKEYID", secret: "drill-secret-not-a-real-one", region: "auto" };

/* ---------- counts: what must come back exactly ---------- */
type Counts = {
  members: number;
  balances: Record<string, number>;
  ledger: number;
  unlocks: number;
  seats: number;
  companies: number;
  facts: number;
  follows: number;
  profiles: number;
};
type St = {
  members?: { id: string }[];
  ledger: { memberId: string; delta: number }[];
  unlocks?: Record<string, string[]>;
  engagements?: unknown[];
  companies?: unknown[];
  values: Record<string, unknown>;
  follows?: Record<string, string[]>;
  profiles?: Record<string, unknown>;
};
function countsOf(s: St): Counts {
  const ids = [...SEED.members.map((m) => m.id), ...(s.members ?? []).map((m) => m.id)];
  const balances: Record<string, number> = {};
  for (const id of ids.sort()) balances[id] = 25 + s.ledger.filter((l) => l.memberId === id).reduce((n, l) => n + l.delta, 0);
  return {
    members: ids.length,
    balances,
    ledger: s.ledger.length,
    unlocks: Object.values(s.unlocks ?? {}).reduce((n, l) => n + l.length, 0),
    seats: (s.engagements ?? []).length,
    companies: (s.companies ?? []).length,
    facts: Object.keys(s.values).length,
    follows: Object.values(s.follows ?? {}).reduce((n, l) => n + l.length, 0),
    profiles: Object.keys(s.profiles ?? {}).length,
  };
}

/* =====================================================================================
 * Scenarios: one process each, RN_DATA_DIR and the seed set by the parent.
 * ===================================================================================== */
type Table = typeof import("../lib/table");
const DIR = () => process.env.RN_DATA_DIR!;
const s3Count = async (): Promise<number> => (await (await fetch(`${process.env.RN_BACKUP_S3_ENDPOINT}/__puts`)).json()).n;
const settle = () => new Promise((done) => setTimeout(done, 150));
const tokensFile = () => path.join(DIR(), "..", "tokens.json");
const tokens = (): Record<string, string> => JSON.parse(readFileSync(tokensFile(), "utf8"));

const CHILDREN: Record<string, () => Promise<void>> = {
  /** A real state, through the app's own paths. */
  async build() {
    const t: Table = await import("../lib/table");
    const tok: Record<string, string> = Object.fromEntries(SEED.members.map((m) => [m.id, m.token]));
    for (const [name, email] of [["Cara Joiner", "cara.joiner@example.com"], ["Dev Joiner", "dev.joiner@example.com"], ["Eve Joiner", "eve.joiner@example.com"]]) {
      const m = await t.joinMember(name, email, undefined, `198.51.100.${Object.keys(tok).length + 10}`);
      tok[m.id] = m.token!;
    }
    eq("three members joined", Object.keys(tok).length, 6);
    const pub = (n: number) => t.tableInternals.pubId(`c_drill${n}`);
    const ids = Object.keys(tok);
    let n = 0;
    for (const id of ids) {
      const k = tok[id];
      n++;
      // A fact at a company typed by name (earns a credit), and a seat the member held.
      await t.perform(k, { type: "add", company: `Drillco ${((n - 1) % 8) + 1}`, companyFields: { hq: "Austin, TX" } } as never);
      await t.perform(k, {
        type: "add",
        company: `Drillco ${(n % 8) + 1}`,
        newEngagement: true,
        operatorMemberId: "me",
        engagementFields: { operator: "Seat Holder", function: n % 2 ? "Sales" : "Marketing", role: "Fractional Leader", start: "2025-0" + ((n % 9) + 1), status: "Active", type: "Fractional" },
      } as never);
      // Unlock two companies they don't know (2 credits each), follow one.
      for (const c of [((n + 3) % 8) + 1, ((n + 4) % 8) + 1]) await t.perform(k, { type: "unlock", entity: "company", id: pub(c), field: "identity" } as never).catch(() => null);
      await t.perform(k, { type: "follow", companyId: pub(((n + 3) % 8) + 1), on: true } as never).catch(() => null);
      await t.perform(k, { type: "profile", function: n % 2 ? "Sales" : "Marketing" } as never).catch(() => null);
    }
    const s = await t.loadState();
    const c = countsOf(s as unknown as St);
    check("the state holds members, seats, unlocks, follows and a ledger", c.members === 6 && c.seats >= 6 && c.unlocks >= 6 && c.follows >= 3 && c.ledger >= 12, c);
    check("credits moved both ways (earned and spent)", s.ledger.some((l) => l.delta > 0) && s.ledger.some((l) => l.delta < 0));
    writeFileSync(tokensFile(), JSON.stringify(tok));
    await settle();
  },

  /** One write in a new process: the day's snapshot holds the whole state, and the off-site copy goes out. Then the admin export. */
  async seal() {
    const t: Table = await import("../lib/table");
    const before = await s3Count();
    await t.perform("tok-ann-drill", { type: "follow", companyId: t.tableInternals.pubId("c_drill8"), on: true } as never);
    await settle();
    const s = await t.loadState();
    const counts = countsOf(s as unknown as St);
    const file = path.join(DIR(), "backups", `intel-${TODAY}.json`);
    check("the write made today's snapshot", existsSync(file));
    eq("today's snapshot holds the whole state, byte for byte", readFileSync(file, "utf8") === readFileSync(path.join(DIR(), "intel.json"), "utf8"), true);
    eq("and one off-site PUT went out", (await s3Count()) - before, 1);

    // The admin export, through the route itself.
    const { NextRequest } = await import("next/server");
    const TR = await import("../app/api/table/route.ts");
    const get = (cookie: string) => (TR.GET as (r: unknown) => Promise<Response>)(new NextRequest("https://post.example.com/api/table?export=1", { headers: { cookie, "x-forwarded-for": "198.51.100.7" } }));
    const member = await get("rn_table=tok-bob-drill");
    eq("a member who is not an admin can't download the export", member.status, 403);
    const res = await get("rn_table=tok-ada-drill");
    eq("an admin downloads the export", [res.status, /attachment; filename="merlin-\d{4}-\d{2}-\d{2}\.json"/.test(res.headers.get("content-disposition") ?? "")], [200, true]);
    const body = await res.text();
    const exp = JSON.parse(body) as St & { signins?: unknown };
    eq("the export holds the same counts as the state", countsOf(exp), counts);
    check("the export leaves one-time sign-in links behind", exp.signins === undefined);
    writeFileSync(path.join(DIR(), "..", "export.json"), body);
    console.log(`##JSON ${JSON.stringify(counts)}`);
    console.log(`##STATEBYTES ${statSync(path.join(DIR(), "intel.json")).size}`);
  },

  /** The state came back (from EXPECT_FROM), every count exactly, and a write after it never uploads over today's copy. */
  async verify() {
    const want = JSON.parse(process.env.EXPECT_COUNTS!) as Counts;
    const from = process.env.EXPECT_FROM!; // "backup" or "file"
    const errors: string[] = [];
    console.error = (...a: unknown[]) => void errors.push(a.map(String).join(" "));
    const putsAtStart = await s3Count();
    const backupFile = path.join(DIR(), "backups", `intel-${TODAY}.json`);
    const backupBefore = existsSync(backupFile) ? readFileSync(backupFile) : null;
    const t: Table = await import("../lib/table");
    const s = await t.loadState();
    eq("every count is back exactly (members, balances, ledger, unlocks, seats, companies, facts, follows, profiles)", countsOf(s as unknown as St), want);
    const tok = tokens();
    const credits: Record<string, number> = {};
    for (const id of Object.keys(want.balances)) credits[id] = (await t.buildView(tok[id])).me?.credits ?? -1;
    eq("each member signs in with their own link and sees their own balance", credits, want.balances);
    const h = await t.health();
    eq("health says where the state came from", h.state, from === "backup" ? "restored" : "ok");
    if (process.env.EXPECT_LOG) check(`the log says so (${process.env.EXPECT_LOG})`, errors.some((l) => new RegExp(process.env.EXPECT_LOG!).test(l)), errors);
    if (process.env.EXPECT_KEPT) check(`the file it replaced is kept (${process.env.EXPECT_KEPT}*)`, readdirSync(DIR()).some((f) => f.startsWith(process.env.EXPECT_KEPT!)), readdirSync(DIR()));
    // Writes go on, and after a restore nothing is uploaded over today's off-site copy.
    await t.perform(tok.m_bob, { type: "follow", companyId: t.tableInternals.pubId("c_drill7"), on: true } as never);
    await settle();
    check("writes go on from the restored state", countsOf(JSON.parse(readFileSync(path.join(DIR(), "intel.json"), "utf8"))).follows === want.follows + 1);
    if (from === "backup") {
      eq("after a restore, a write uploads nothing over today's off-site copy (holdUploads)", (await s3Count()) - putsAtStart, 0);
      if (backupBefore) check("and today's local snapshot stays as it was", readFileSync(backupFile).equals(backupBefore));
    } else eq("a state loaded from its own file uploads as usual", (await s3Count()) - putsAtStart, 1);
  },

  /** A restore file that is not a state: set aside, nothing changed. */
  async badRestore() {
    const errors: string[] = [];
    console.error = (...a: unknown[]) => void errors.push(a.map(String).join(" "));
    const want = JSON.parse(process.env.EXPECT_COUNTS!) as Counts;
    const t: Table = await import("../lib/table");
    eq("the state file is used as it was", countsOf((await t.loadState()) as unknown as St), want);
    check("the bad restore file is kept aside, not applied", !existsSync(path.join(DIR(), "intel.restore.json")) && readdirSync(DIR()).some((f) => f.startsWith("intel.restore.json.bad-")), readdirSync(DIR()));
    check("and the log says it was not applied", errors.some((l) => /intel\.restore\.json .*not applied/.test(l)), errors);
    eq("health is ok", (await t.health()).state, "ok");
  },

  /** The admin's disk report, and the once-a-day warning. */
  async storage() {
    const S = await import("../lib/storage.ts");
    const r = await S.storageReport(DIR());
    eq("the state file's size", r.state, statSync(path.join(DIR(), "intel.json")).size);
    const bdir = path.join(DIR(), "backups");
    eq("the backups folder: its files and bytes", [r.backups.files, r.backups.bytes], [readdirSync(bdir).length, readdirSync(bdir).reduce((n, f) => n + statSync(path.join(bdir, f)).size, 0)]);
    mkdirSync(path.join(DIR(), "documents", "dc_drilldrill01"), { recursive: true });
    writeFileSync(path.join(DIR(), "documents", "dc_drilldrill01", "original.pdf"), Buffer.alloc(12_345));
    mkdirSync(path.join(DIR(), "proposals", "s_drilldrill01"), { recursive: true });
    writeFileSync(path.join(DIR(), "proposals", "s_drilldrill01", "final.pdf"), Buffer.alloc(54_321));
    const r2 = await S.storageReport(DIR());
    const by = Object.fromEntries(r2.files.map((f) => [f.folder, [f.files, f.bytes]]));
    eq("uploaded files by folder (documents, proposals)", [by.documents, by.proposals], [[1, 12_345], [1, 54_321]]);
    check("the volume's size, used and free space are read (statfs)", !!r2.volume && r2.volume.size > 0 && r2.volume.free >= 0 && r2.volume.used + r2.volume.free === r2.volume.size && r2.volume.usedPct >= 0 && r2.volume.usedPct <= 100, r2.volume);
    eq("the warning flag follows 70%", r2.warn, !!r2.volume && r2.volume.usedPct > 70);
    const warns: string[] = [];
    console.warn = (...a: unknown[]) => void warns.push(a.map(String).join(" "));
    const at = (pct: number) => async () => ({ size: 500 * 1_048_576, used: (500 * 1_048_576 * pct) / 100, free: (500 * 1_048_576 * (100 - pct)) / 100, usedPct: pct });
    const now = Date.parse(`${TODAY}T09:00:00Z`);
    S.resetDiskWarning();
    eq("at 50% nothing is logged", await S.checkDisk(DIR(), now, at(50)), null);
    const line = await S.checkDisk(DIR(), now, at(75));
    check("at 75% one warning line, with the numbers", !!line && /^DISK WARNING: the data volume is 75% full \(375 MB of 500 MB, 125 MB free\)/.test(line) && warns.length === 1, [line, warns]);
    eq("the same day, no second line", [await S.checkDisk(DIR(), now + 3_600_000, at(80)), warns.length], [null, 1]);
    check("the next day, one more", !!(await S.checkDisk(DIR(), now + DAY, at(80))) && warns.length === 2);
    check("the warning has no em dash", !warns.some((w) => w.includes("\u2014")));
    // Only admins see it, in Pilot metrics.
    const t: Table = await import("../lib/table");
    const admin = await t.buildView("tok-ada-drill");
    check("an admin's view carries the storage report", !!admin.admin?.storage && admin.admin.storage.state > 0 && admin.admin.storage.backups.files >= 1, admin.admin?.storage);
    const member = await t.buildView("tok-bob-drill");
    check("a member's view has none", !member.admin, Object.keys(member.admin ?? {}));
    // The snapshot runs the daily check (lib/backup.ts).
    const backupSrc = readFileSync(path.join(path.dirname(THIS), "..", "lib", "backup.ts"), "utf8");
    check("the day's first snapshot runs the disk check", /snappedDay = day;\s*\/\/[^\n]*\n\s*void checkDisk\(dataDir\);/.test(backupSrc));
    const ui = readFileSync(path.join(path.dirname(THIS), "..", "app", "post", "AdminHealth.tsx"), "utf8");
    const adminUi = readFileSync(path.join(path.dirname(THIS), "..", "app", "post", "Admin.tsx"), "utf8");
    check("Pilot metrics shows the Storage card after Health", /\{a\.health && <Health h=\{a\.health\} \/>\}[\s\S]{0,200}\{a\.storage && <Storage s=\{a\.storage\} \/>\}/.test(adminUi) && /export function Storage/.test(ui));
    const card = ui.slice(ui.indexOf("export function Storage"));
    check("the card's words have no em dash and no 'AI'", !card.includes("\u2014") && !/\bAI\b/.test(card));
  },
};

if (args[0] === "--child") {
  const noise = console.log;
  console.log = (...a: unknown[]) => (/^(PASS|FAIL|##)/.test(String(a[0])) ? noise(...a) : undefined);
  console.warn = () => {};
  try {
    await CHILDREN[args[1]]();
  } catch (e) {
    check(`scenario ${args[1]} ran to the end`, false, String((e as Error)?.stack ?? e).slice(0, 800));
  }
  console.log(`##RESULT ${passed} ${failed}`);
  process.exit(0);
}

/* =====================================================================================
 * The parent: a fake S3 server, then the scenarios.
 * ===================================================================================== */

const sha256 = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const hmac = (k: Buffer | string, s: string) => createHmac("sha256", k).update(s).digest();

/**
 * AWS Signature V4 for a request as it arrived, checked from the request alone (RFC 3986 path as
 * sent, the signed headers' values as received, the body's real SHA-256). Written here from the
 * AWS documentation, not from lib/backup.ts. Returns null when it holds, else what is wrong.
 */
function sigV4Problem(req: IncomingMessage, body: Buffer, secret: string, nowMs = Date.now()): string | null {
  const auth = req.headers.authorization ?? "";
  const m = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, ?SignedHeaders=([a-z0-9;-]+), ?Signature=([0-9a-f]{64})$/.exec(auth);
  if (!m) return "no SigV4 Authorization header";
  const [, keyId, date, region, signedHeaders, signature] = m;
  if (keyId !== S3.keyId) return "wrong key id";
  if (region !== S3.region) return `region ${region}`;
  const amzDate = String(req.headers["x-amz-date"] ?? "");
  if (!/^\d{8}T\d{6}Z$/.test(amzDate) || amzDate.slice(0, 8) !== date) return "x-amz-date missing or not the scope's day";
  const t = Date.UTC(+amzDate.slice(0, 4), +amzDate.slice(4, 6) - 1, +amzDate.slice(6, 8), +amzDate.slice(9, 11), +amzDate.slice(11, 13), +amzDate.slice(13, 15));
  if (Math.abs(nowMs - t) > 15 * 60_000) return "x-amz-date more than 15 minutes off";
  const names = signedHeaders.split(";");
  for (const must of ["host", "x-amz-date", "x-amz-content-sha256"]) if (!names.includes(must)) return `${must} not signed`;
  if ([...names].sort().join(";") !== signedHeaders) return "signed headers not sorted";
  const payloadHash = String(req.headers["x-amz-content-sha256"] ?? "");
  if (payloadHash !== sha256(body)) return "x-amz-content-sha256 is not the body's hash";
  const u = new URL(req.url ?? "/", "http://x");
  const query = [...u.searchParams].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).sort().join("&");
  const canonicalHeaders = names.map((n) => `${n}:${String(req.headers[n] ?? "").trim().replace(/\s+/g, " ")}\n`).join("");
  const canonical = [req.method, u.pathname, query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");
  const want = createHmac("sha256", kSigning).update(toSign).digest("hex");
  return want === signature ? null : "signature does not match";
}

type Put = { path: string; problem: string | null; contentType: string; host: string; bytes: number };
const puts: Put[] = [];
const objects = new Map<string, Buffer>();
const server = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (req.method === "GET" && req.url === "/__puts") return void res.end(JSON.stringify({ n: puts.length }));
    if (req.method !== "PUT") return void ((res.statusCode = 405), res.end());
    const problem = sigV4Problem(req, body, S3.secret);
    puts.push({ path: req.url ?? "", problem, contentType: String(req.headers["content-type"] ?? ""), host: String(req.headers.host ?? ""), bytes: body.length });
    if (problem) {
      res.statusCode = 403;
      return void res.end(`<Error><Code>SignatureDoesNotMatch</Code><Message>${problem}</Message></Error>`);
    }
    objects.set(new URL(req.url ?? "/", "http://x").pathname, body);
    res.statusCode = 200;
    res.end();
  });
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const port = (server.address() as { port: number }).port;
const ENDPOINT = `http://127.0.0.1:${port}`;
const S3_ENV = { RN_BACKUP_S3_ENDPOINT: ENDPOINT, RN_BACKUP_S3_BUCKET: S3.bucket, RN_BACKUP_S3_KEY_ID: S3.keyId, RN_BACKUP_S3_SECRET: S3.secret, RN_BACKUP_S3_REGION: S3.region, RN_BACKUP_S3_PATH_STYLE: "1" };

const scratch = mkdtempSync(path.join(tmpdir(), "rn-drill-"));
const seedPath = path.join(scratch, "seed.json");
writeFileSync(seedPath, JSON.stringify(SEED));
const UNSET = ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_INTEL_SEED_B64", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_BACKUP_S3_ENDPOINT", "RN_BACKUP_S3_BUCKET", "RN_BACKUP_S3_KEY_ID", "RN_BACKUP_S3_SECRET", "RN_BACKUP_S3_REGION", "RN_BACKUP_S3_PATH_STYLE"];
const childEnv = (dataDir: string, extra: Record<string, string>) => {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const k of UNSET) delete env[k];
  Object.assign(env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: seedPath, RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "ada.admin@example.com", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "drill-secret", ...S3_ENV, ...extra });
  return env as NodeJS.ProcessEnv;
};
/** One scenario in its own process (async: the fake S3 server here must answer it). Its ## lines come back. */
async function child(name: string, dataDir: string, extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const p = spawn(process.execPath, [...process.execArgv, THIS, "--child", name], { env: childEnv(dataDir, extra) });
  let out = "";
  let err = "";
  p.stdout.on("data", (c) => (out += c));
  p.stderr.on("data", (c) => (err += c));
  const timer = setTimeout(() => p.kill("SIGKILL"), 180_000);
  await new Promise((done) => p.on("close", done));
  clearTimeout(timer);
  const lines = out.split("\n").filter((l) => l && !l.startsWith("##"));
  if (lines.length) console.log(lines.join("\n"));
  const r = out.match(/^##RESULT (\d+) (\d+)$/m);
  if (r) {
    passed += Number(r[1]);
    failed += Number(r[2]);
  } else check(`scenario ${name} ran to the end`, false, (err || "no output").slice(-800));
  return Object.fromEntries([...out.matchAll(/^##([A-Z]+) (.*)$/gm)].filter((m) => m[1] !== "RESULT").map((m) => [m[1], m[2]]));
}
const backupName = `intel-${TODAY}.json`;
const fresh = (name: string, from?: string) => {
  const d = path.join(scratch, "runs", name, "data");
  mkdirSync(path.dirname(d), { recursive: true });
  if (from) cpSync(from, d, { recursive: true });
  else mkdirSync(d, { recursive: true });
  // The tokens the members signed in with (made-up, in the scratch folder).
  cpSync(path.join(scratch, "base", "tokens.json"), path.join(path.dirname(d), "tokens.json"));
  return d;
};

let code = 1;
try {
  /* ---------- 1. the off-site upload on its own: the fake server's check is real ---------- */
  console.log("\nThe off-site upload's signature");
  {
    Object.assign(process.env, S3_ENV);
    const B = await import("../lib/backup.ts");
    const body = JSON.stringify({ ledger: [], values: {}, note: "café, 日本,  " });
    await B.putObject("backups/intel-2026-01-02.json", body);
    const p = puts.at(-1)!;
    eq("putObject sends a PUT whose SigV4 signature checks out on its own", p.problem, null);
    eq("path style: /<bucket>/backups/intel-<day>.json, Host with the port, JSON", [p.path, p.host, p.contentType], [`/${S3.bucket}/backups/intel-2026-01-02.json`, `127.0.0.1:${port}`, "application/json"]);
    check("the object is the body byte for byte (UTF-8)", objects.get(`/${S3.bucket}/backups/intel-2026-01-02.json`)?.equals(Buffer.from(body, "utf8")) === true);
    process.env.RN_BACKUP_S3_SECRET = "the-wrong-secret";
    const wrong = await B.putObject("backups/intel-2026-01-03.json", body).then(() => "accepted", (e: Error) => e.message);
    check("signed with the wrong secret, the server refuses it and putObject throws (the check is not a rubber stamp)", /^S3 PUT 403/.test(wrong) && puts.at(-1)!.problem === "signature does not match", [wrong, puts.at(-1)]);
    process.env.RN_BACKUP_S3_SECRET = S3.secret;
    for (const k of Object.keys(S3_ENV)) delete process.env[k];
  }

  /* ---------- 2. a real state, its snapshot, its off-site copy, the export ---------- */
  console.log("\nBuild a state through the app, then snapshot it");
  const base = path.join(scratch, "base", "data");
  mkdirSync(base, { recursive: true });
  await child("build", base);
  // The day's snapshot keeps the day's first write. Start the day over so the next write's snapshot holds the whole state.
  rmSync(path.join(base, "backups"), { recursive: true, force: true });
  const putsBefore = puts.length;
  const sealed = await child("seal", base);
  const want = JSON.parse(sealed.JSON ?? "null") as Counts | null;
  if (!want) throw new Error("the seal scenario gave no counts");
  const offsite = puts.slice(putsBefore);
  eq("one off-site upload, signed correctly, under backups/<today>", offsite.map((p) => [p.path, p.problem]), [[`/${S3.bucket}/backups/${backupName}`, null]]);
  const object = objects.get(`/${S3.bucket}/backups/${backupName}`)!;
  check("the off-site object is today's snapshot byte for byte", !!object && object.equals(readFileSync(path.join(base, "backups", backupName))));
  eq("the off-site object holds every count", countsOf(JSON.parse(object.toString("utf8"))), want);
  console.log(`      state: ${want.members} members, ${want.ledger} ledger rows, ${want.unlocks} unlocks, ${want.seats} seats, ${want.facts} facts, ${sealed.STATEBYTES} bytes`);
  const exportBody = readFileSync(path.join(scratch, "base", "export.json"));
  const counts = JSON.stringify(want);

  /* ---------- 3. restores ---------- */
  console.log("\n(a) intel.json cut short: the day's backup takes its place");
  {
    const d = fresh("a", base);
    const b = readFileSync(path.join(d, "intel.json"));
    writeFileSync(path.join(d, "intel.json"), b.subarray(0, Math.floor(b.length / 2)));
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: "STATE DAMAGED", EXPECT_KEPT: "intel.json.corrupt-" });
  }
  console.log("\n(b) intel.json deleted: the day's backup takes its place");
  {
    const d = fresh("b", base);
    rmSync(path.join(d, "intel.json"));
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: "STATE MISSING" });
  }
  console.log("\n(c) the volume is lost: the off-site object, put back as a backup file on an empty volume");
  {
    const d = fresh("c");
    mkdirSync(path.join(d, "backups"));
    writeFileSync(path.join(d, "backups", backupName), object);
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: `STATE RESTORED from backups/${backupName}` });
  }
  console.log("\n(c2) the off-site object as intel.restore.json, over a state that is wrong but loads");
  {
    const d = fresh("c2", base);
    writeFileSync(path.join(d, "intel.json"), JSON.stringify({ ledger: [], values: {} }));
    writeFileSync(path.join(d, "intel.restore.json"), object);
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: "STATE RESTORED from intel\\.restore\\.json", EXPECT_KEPT: "intel.json.replaced-" });
    check("the restore file is renamed, so a second restart does not apply it again", !existsSync(path.join(d, "intel.restore.json")) && readdirSync(d).some((f) => f.startsWith("intel.restore.json.applied-")), readdirSync(d));
  }
  console.log("\n(c3) a restore file that is not a state changes nothing");
  {
    const d = fresh("c3", base);
    writeFileSync(path.join(d, "intel.restore.json"), object.subarray(0, 100));
    await child("badRestore", d, { EXPECT_COUNTS: counts });
  }
  console.log("\n(d) the admin export put back as intel.json");
  {
    const d = fresh("d");
    writeFileSync(path.join(d, "intel.json"), exportBody);
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "file" });
  }

  /* ---------- 4. storage ---------- */
  console.log("\nStorage: the admin's disk report and the daily warning");
  await child("storage", fresh("storage", base));

  code = failed ? 1 : 0;
} catch (e) {
  check("the drill ran to the end", false, String((e as Error)?.stack ?? e).slice(0, 800));
} finally {
  server.close();
  if (!failed) rmSync(scratch, { recursive: true, force: true });
  else console.log(`\nKept for a look: ${scratch}`);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : code);
