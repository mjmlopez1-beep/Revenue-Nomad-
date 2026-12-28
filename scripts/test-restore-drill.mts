/**
 * The backup restore drill (docs/RESTORE-RUNBOOK.md), end to end on a made-up seed in a temporary
 * data folder. Nothing real is read: no member data, no seed, no keys, no network beyond 127.0.0.1.
 *
 *   npx tsx scripts/test-restore-drill.mts
 *
 *  1. Build a real state through the app's own code paths (lib/table.ts): members join, add facts
 *     and the seats they held, unlock companies, follow them, spend and earn credits.
 *  2. Let a write make the day's snapshot (lib/backup.ts snapshot: backups/intel-YYYY-MM-DD.json.gz) and
 *     the off-site copy: putObject sends a PUT to a fake S3 server here, which checks its AWS
 *     Signature V4 on its own (not with lib/backup.ts's code) and keeps the object.
 *  3. Restore, each in a fresh process: (a) intel.json cut short, (b) intel.json deleted, (c) the
 *     off-site object put back as a backup file on an empty volume, and as intel.restore.json over a
 *     wrong state, (d) the admin export (GET /api/table?export=1) put back as intel.json. Every count
 *     must come back exactly: members, each member's credit balance, the ledger, unlocks, seats,
 *     companies, facts. After a restore a write must not upload over today's off-site copy
 *     (holdUploads), and today's local snapshot must stay as it was.
 *     Daily snapshots and the off-site copy are gzipped (.json.gz); old uncompressed snapshots
 *     still restore, and 14 days are kept across both forms.
 *  3b. Uploaded files (proposals/, documents/, members/) go to the bucket once each, under
 *     files/<path>, tracked by a manifest; never anything else, nothing while uploads are held;
 *     restoreFiles puts them back byte for byte and refuses a changed object or a path out of those
 *     folders. A deleted account's file copies are deleted at once.
 *  3c. Keeping 30 days (pruneBackups): state copies in the bucket 30 or more days old are deleted,
 *     newer ones and today's kept, the manifest never; a file copy marked gone 30 or more days ago
 *     is deleted and leaves the manifest, one marked gone 29 days ago stays; old safety and incident
 *     copies on the volume go too; nothing on a day uploads are held.
 *  4. Storage (lib/storage.ts): the admin's disk report adds up, the over-70% warning is one line a
 *     day, and only admins see the report.
 *
 * Scenarios run in their own processes (the table keeps its state in memory and a damaged file is
 * only met at start), with `--child <name>`, like scripts/test-robust.mts.
 */
import { spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { oneDay } from "./oneDay.mjs";

const THIS = fileURLToPath(import.meta.url);
const args = process.argv.slice(2);
if (!args.length) await oneDay(1); // a backup is a day's, for its children too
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
const MARKER = "DRILL-CONTENT-MARKER-7f3a";
const PRIVATE_DRAFT = "Drill Draft Client 5c1";
const PRIVATE_BLOCK = "Drill Saved Block 5c1";
const PRIVATE_CLIENT = "Drill Money Client 5c1";
/** Made-up uploaded files: a signed PDF, an uploaded document, a saved signature. */
const FILES: Record<string, string> = {
  "proposals/s_drilldrill01/final.pdf": `%PDF-1.7 signed proposal ${MARKER}`,
  "documents/dc_drilldrill01/original.pdf": `%PDF-1.7 uploaded document ${MARKER}`,
  "members/m_ann/signature.png": `PNG signature ${MARKER}`,
};
const CHANGED_SIG = `PNG a new signature ${MARKER}`;
const sha256hex = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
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
    // What only its member may see, and only the server's own backups keep: a set-up draft, saved proposal blocks, what their clients pay (Money).
    await t.tableInternals.mutate((x) => {
      const w = x as unknown as Record<string, unknown>;
      w.setupDrafts = { m_ann: { fn: "Sales", title: null, clients: [{ name: PRIVATE_DRAFT, website: null }], icp: {}, clientCount: null, looking: null, before: [], at: new Date().toISOString() } };
      w.p3lib = { m_ann: { blocks: [{ id: "b1", name: PRIVATE_BLOCK }], templates: [] } };
      w.money = { m_ann: { clients: [{ id: "mc_1", name: PRIVATE_CLIENT, terms: [{ id: "mt_1", kind: "retainer", cents: 850000, next: "2026-01-01" }], from: "typed", at: new Date().toISOString() }] } };
    });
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
    const file = path.join(DIR(), "backups", `intel-${TODAY}.json.gz`);
    check("the write made today's snapshot, gzipped", existsSync(file) && readFileSync(file).subarray(0, 2).equals(Buffer.from([0x1f, 0x8b])));
    eq("today's snapshot holds the whole state, byte for byte once unzipped", gunzipSync(readFileSync(file)).toString("utf8") === readFileSync(path.join(DIR(), "intel.json"), "utf8"), true);
    check("and no uncompressed snapshot is written any more", !existsSync(path.join(DIR(), "backups", `intel-${TODAY}.json`)));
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
    check("the export leaves a member's set-up draft and saved proposal blocks behind", !body.includes(PRIVATE_DRAFT) && !body.includes(PRIVATE_BLOCK) && !("setupDrafts" in exp) && !("p3lib" in exp));
    check("...and their Money: no client and no price of theirs", !body.includes(PRIVATE_CLIENT) && !("money" in exp));
    const live = readFileSync(path.join(DIR(), "intel.json"), "utf8");
    check("they stay in the server's own copy", live.includes(PRIVATE_DRAFT) && live.includes(PRIVATE_BLOCK) && live.includes(PRIVATE_CLIENT));
    check("the export leaves one-time sign-in links behind", exp.signins === undefined);
    writeFileSync(path.join(DIR(), "..", "export.json"), body);
    console.log(`##JSON ${JSON.stringify(counts)}`);
    console.log(`##STATEBYTES ${statSync(path.join(DIR(), "intel.json")).size}`);
    console.log(`##GZBYTES ${statSync(file).size}`);
  },

  /** The state came back (from EXPECT_FROM), every count exactly, and a write after it never uploads over today's copy. */
  async verify() {
    const want = JSON.parse(process.env.EXPECT_COUNTS!) as Counts;
    const from = process.env.EXPECT_FROM!; // "backup" or "file"
    const errors: string[] = [];
    console.error = (...a: unknown[]) => void errors.push(a.map(String).join(" "));
    const putsAtStart = await s3Count();
    const backupFile = path.join(DIR(), "backups", process.env.BACKUP_NAME ?? `intel-${TODAY}.json.gz`);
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

  /** 14 days kept, old plain snapshots and new gzipped ones counted together by day. */
  async retention() {
    const bdir = path.join(DIR(), "backups");
    const gz = readFileSync(path.join(bdir, `intel-${TODAY}.json.gz`));
    rmSync(path.join(bdir, `intel-${TODAY}.json.gz`));
    const dayAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
    for (let n = 1; n <= 20; n++) writeFileSync(path.join(bdir, `intel-${dayAgo(n)}.json${n % 2 ? ".gz" : ""}`), n % 2 ? gz : gunzipSync(gz));
    writeFileSync(path.join(bdir, `intel-${dayAgo(2)}.json.gz`), gz); // day 2 in both forms
    const t: Table = await import("../lib/table");
    await t.perform("tok-ann-drill", { type: "follow", companyId: t.tableInternals.pubId("c_drill6"), on: true } as never);
    await settle();
    const left = readdirSync(bdir).filter((f) => /^intel-\d{4}-\d{2}-\d{2}\.json(\.gz)?$/.test(f));
    const days = [...new Set(left.map((f) => f.slice(6, 16)))].sort();
    eq("14 days kept, today's gzipped snapshot the newest", [days.length, days.at(-1), left.includes(`intel-${TODAY}.json.gz`)], [14, TODAY, true]);
    eq("the oldest days went, in both forms", days[0], dayAgo(13));
    check("a kept day keeps both its files", left.includes(`intel-${dayAgo(2)}.json`) && left.includes(`intel-${dayAgo(2)}.json.gz`), left);
  },

  /** Uploaded files go to the bucket once, under files/<path>, and only from proposals, documents and members. */
  async files() {
    const logs: string[] = [];
    console.log = ((orig) => (...a: unknown[]) => {
      logs.push(a.map(String).join(" "));
      if (/^(PASS|FAIL|##)/.test(String(a[0]))) orig(...a);
    })(console.log);
    console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
    const put = (rel: string, body: string | Buffer) => {
      mkdirSync(path.dirname(path.join(DIR(), rel)), { recursive: true });
      writeFileSync(path.join(DIR(), rel), body);
    };
    for (const [rel, body] of Object.entries(FILES)) put(rel, body);
    put("proposals/s_drilldrill01/final.pdf.123.abcdef.tmp", "half written");
    put("outside.pdf", `outside the folders ${MARKER}`);
    symlinkSync(path.join(DIR(), "outside.pdf"), path.join(DIR(), "members", "m_ann", "link.png"));
    const keys = async (): Promise<string[]> => (await (await fetch(`${process.env.RN_BACKUP_S3_ENDPOINT}/__keys`)).json()).filter((k: string) => k.startsWith("files/")).sort();
    const B = await import("../lib/backup.ts");
    const t: Table = await import("../lib/table");
    // A write's hourly upload starts the file backup too.
    await t.perform("tok-ann-drill", { type: "follow", companyId: t.tableInternals.pubId("c_drill5"), on: true } as never);
    for (let i = 0; i < 50 && !existsSync(path.join(DIR(), "backups", B.FILES_MANIFEST)); i++) await settle();
    await settle();
    eq("a write's upload sends each file once, under files/<path>, with the manifest", await keys(), ["files/manifest.json", ...Object.keys(FILES).map((r) => `files/${r}`)].sort());
    const manifest = JSON.parse(readFileSync(path.join(DIR(), "backups", B.FILES_MANIFEST), "utf8")) as Record<string, { sha256: string }>;
    eq("the manifest records each file's SHA-256 (no contents)", Object.fromEntries(Object.entries(manifest).map(([k, v]) => [k, v.sha256])), Object.fromEntries(Object.entries(FILES).map(([k, v]) => [k, sha256hex(v)])));
    check("nothing outside proposals, documents and members, no half-written file, no link followed", !(await keys()).some((k) => /outside|\.tmp|link\.png/.test(k)));
    check("the log has counts, never a file's contents", logs.some((l) => /^file backup: 3 uploaded, 0 failed/.test(l)) && !logs.some((l) => l.includes(MARKER)), logs.filter((l) => /file/.test(l)));
    eq("again: nothing new goes up", await B.backupFiles(DIR()), { uploaded: 0, skipped: 3, failed: 0 });
    const sig = path.join(DIR(), "members", "m_ann", "signature.png");
    const later = new Date(Date.now() + 5000);
    utimesSync(sig, later, later);
    eq("a file touched but not changed: not uploaded again", await B.backupFiles(DIR()), { uploaded: 0, skipped: 3, failed: 0 });
    writeFileSync(sig, CHANGED_SIG);
    eq("a changed file: uploaded once more", await B.backupFiles(DIR()), { uploaded: 1, skipped: 2, failed: 0 });
    rmSync(path.join(DIR(), "documents", "dc_drilldrill01", "original.pdf"));
    await B.backupFiles(DIR());
    check("a file deleted on the volume stays in the bucket for now (its copy goes 30 days later)", (await keys()).includes("files/documents/dc_drilldrill01/original.pdf"));
    check("and the manifest marks it gone, so a restore does not bring it back", !!(JSON.parse(readFileSync(path.join(DIR(), "backups", B.FILES_MANIFEST), "utf8"))["documents/dc_drilldrill01/original.pdf"]?.gone));
    B.holdUploads();
    put("proposals/s_drilldrill02/final.pdf", "a new one while uploads are held");
    eq("while uploads are held (after a restore), no file goes up", await B.backupFiles(DIR()), { uploaded: 0, skipped: 0, failed: 0 });
  },

  /** A deleted account's files: their off-site copies are deleted too; everyone else's stay. */
  async purge() {
    const logs: string[] = [];
    console.log = ((orig) => (...a: unknown[]) => {
      logs.push(a.map(String).join(" "));
      if (/^(PASS|FAIL|##)/.test(String(a[0]))) orig(...a);
    })(console.log);
    const put = (rel: string, body: string) => {
      mkdirSync(path.dirname(path.join(DIR(), rel)), { recursive: true });
      writeFileSync(path.join(DIR(), rel), body);
    };
    const BOB = ["members/m_bob/signature.png", "proposals/s_bobbobbob012/final.pdf", "documents/dc_bobbobbob012/original.pdf"];
    for (const rel of [...Object.keys(FILES), ...BOB]) put(rel, `${rel} ${MARKER}`);
    const keys = async (prefix: string): Promise<string[]> => (await (await fetch(`${process.env.RN_BACKUP_S3_ENDPOINT}/__keys`)).json()).filter((k: string) => k.startsWith(prefix)).sort();
    const B = await import("../lib/backup.ts");
    const A = await import("../lib/account.ts");
    eq("first, every file goes up", (await B.backupFiles(DIR())).uploaded, 6);
    const backupsBefore = await keys("backups/");
    const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
    check(
      "deletable keys: a file copy, or a state backup 30 or more days old; never a newer state backup or the manifest",
      B.deletableKey("files/members/m_bob/signature.png") &&
        B.deletableKey(`backups/intel-${ago(31)}.json.gz`) &&
        !B.deletableKey(`backups/intel-${ago(29)}.json.gz`) &&
        !B.deletableKey(`backups/intel-${TODAY}.json.gz`) &&
        !B.deletableKey("files/manifest.json") &&
        !B.deletableKey("backups/notes.txt") &&
        !B.deletableKey("files/../backups/x") &&
        !B.deletableKey("files/other/x"),
    );
    // Bob closes his account; 30 days later the scheduled delete runs (lib/account.ts purgeDue).
    await A.closeAccount("tok-bob-drill");
    eq("the 30-day delete runs for Bob", await A.purgeDue(Date.now() + 31 * DAY), 1);
    check("his saved signature is gone on the volume and in the bucket", !existsSync(path.join(DIR(), "members", "m_bob")) && !(await keys("files/members/m_bob/")).length);
    // An account whose documents and signed proposals go too (the same afterPurge an admin's test-member delete uses).
    await A.afterPurge([{ memberId: "m_bob", googleTokens: [], documentIds: ["dc_bobbobbob012"], sendIds: ["s_bobbobbob012"] }]);
    check("his document and signed proposal are gone in the bucket too", !(await keys("files/documents/dc_bobbobbob012")).length && !(await keys("files/proposals/s_bobbobbob012")).length);
    eq("everyone else's copies stay", await keys("files/"), ["files/manifest.json", ...Object.keys(FILES).map((r) => `files/${r}`)].sort());
    const backupsAfter = await keys("backups/");
    check("no state backup was deleted", backupsBefore.every((k) => backupsAfter.includes(k)), [backupsBefore, backupsAfter]);
    const local = JSON.parse(readFileSync(path.join(DIR(), "backups", B.FILES_MANIFEST), "utf8"));
    const offsite = JSON.parse(Buffer.from(await (await fetch(`${process.env.RN_BACKUP_S3_ENDPOINT}/__get?k=files/manifest.json`)).arrayBuffer()).toString("utf8"));
    check("his files are out of the manifest, here and in the bucket", [local, offsite].every((m) => !Object.keys(m).some((k) => k.includes("bob"))) && Object.keys(local).length === 3, Object.keys(local));
    check("the log has counts, never contents", logs.some((l) => /^file backup: \d+ off-site cop(y|ies) of a deleted account's files deleted, 0 to retry$/.test(l)) && !logs.some((l) => l.includes(MARKER)));
    eq("the next backup does not send them again", (await B.backupFiles(DIR())).uploaded, 0);
  },

  /** Keeping 30 days: old state copies and old gone file copies are deleted, everything newer stays. */
  async prune() {
    const logs: string[] = [];
    console.log = ((orig) => (...a: unknown[]) => {
      logs.push(a.map(String).join(" "));
      if (/^(PASS|FAIL|##)/.test(String(a[0]))) orig(...a);
    })(console.log);
    const B = await import("../lib/backup.ts");
    const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
    const stamp = (n: number) => new Date(Date.now() - n * DAY).toISOString().replace(/[:.]/g, "-");
    const keys = async (prefix: string): Promise<string[]> => (await (await fetch(`${process.env.RN_BACKUP_S3_ENDPOINT}/__keys`)).json()).filter((k: string) => k.startsWith(prefix)).sort();
    const body = gzipSync(`{"note":"${MARKER}"}`);
    const OLD = [`backups/intel-${ago(31)}.json.gz`, `backups/intel-${ago(45)}.json`, `backups/intel-${ago(30)}.json.gz`, `backups/before-test-cleanup-${stamp(31)}.json.gz`];
    const KEEP = [`backups/intel-${ago(29)}.json.gz`, `backups/intel-${ago(1)}.json.gz`, `backups/intel-${TODAY}.json.gz`, `backups/before-test-cleanup-${stamp(2)}.json.gz`, "backups/notes.txt"];
    for (const k of [...OLD, ...KEEP]) await B.putObject(k, body, "application/gzip");
    // Three files go up; two are then deleted on the volume, marked gone 31 and 29 days ago.
    const put = (rel: string) => {
      mkdirSync(path.dirname(path.join(DIR(), rel)), { recursive: true });
      writeFileSync(path.join(DIR(), rel), `${rel} ${MARKER}`);
    };
    const [OLD_GONE, NEW_GONE, STAYS] = ["documents/dc_pruneprune01/original.pdf", "documents/dc_pruneprune02/original.pdf", "members/m_ann/signature.png"];
    for (const rel of [OLD_GONE, NEW_GONE, STAYS]) put(rel);
    eq("three files go up", (await B.backupFiles(DIR())).uploaded, 3);
    rmSync(path.join(DIR(), OLD_GONE));
    rmSync(path.join(DIR(), NEW_GONE));
    await B.backupFiles(DIR());
    const mf = path.join(DIR(), "backups", B.FILES_MANIFEST);
    const m0 = JSON.parse(readFileSync(mf, "utf8"));
    check("both deleted files are marked gone", !!m0[OLD_GONE]?.gone && !!m0[NEW_GONE]?.gone);
    m0[OLD_GONE].gone = new Date(Date.now() - 31 * DAY).toISOString();
    m0[NEW_GONE].gone = new Date(Date.now() - 29 * DAY).toISOString();
    writeFileSync(mf, JSON.stringify(m0));
    // On the volume: a safety copy and a state file kept aside, each 31+ days old and recent.
    const local = (rel: string) => writeFileSync(path.join(DIR(), rel), body);
    const LOCAL_OLD = [`backups/before-test-cleanup-${stamp(31)}.json.gz`, `intel.json.corrupt-${stamp(40)}`];
    const LOCAL_KEEP = [`backups/before-test-cleanup-${stamp(2)}.json.gz`, `intel.json.corrupt-${stamp(3)}`, `intel.restore.json.applied-${stamp(10)}`];
    for (const rel of [...LOCAL_OLD, ...LOCAL_KEEP]) local(rel);

    const r = await B.pruneBackups(DIR());
    eq("one run: 4 old state copies and 1 old gone file deleted off-site, 2 old copies on the volume", r, { local: 2, deleted: 5, failed: 0 });
    const left = await keys("backups/");
    check("state copies 30, 31 and 45 days old (either form, and a 31-day-old safety copy) are deleted", OLD.every((k) => !left.includes(k)), left);
    check("a 29-day-old one, yesterday's, today's, a recent safety copy and an unknown key are kept", KEEP.every((k) => left.includes(k)), left);
    const files = await keys("files/");
    check("the manifest is never deleted", files.includes("files/manifest.json"));
    check("a file copy marked gone 31 days ago is deleted", !files.includes(`files/${OLD_GONE}`), files);
    check("one marked gone 29 days ago is kept, and so is a file still on the volume", files.includes(`files/${NEW_GONE}`) && files.includes(`files/${STAYS}`), files);
    const m1 = JSON.parse(readFileSync(mf, "utf8"));
    const offsite = JSON.parse(Buffer.from(await (await fetch(`${process.env.RN_BACKUP_S3_ENDPOINT}/__get?k=files/manifest.json`)).arrayBuffer()).toString("utf8"));
    check("the deleted copy leaves the manifest, here and in the bucket; the others stay", [m1, offsite].every((m) => !(OLD_GONE in m) && !!m[NEW_GONE]?.gone && !!m[STAYS] && !m[STAYS].gone), [Object.keys(m1), Object.keys(offsite)]);
    check("on the volume: the 31-day-old safety copy and 40-day-old kept-aside state are deleted", LOCAL_OLD.every((f) => !existsSync(path.join(DIR(), f))));
    check("the recent ones stay", LOCAL_KEEP.every((f) => existsSync(path.join(DIR(), f))));
    check("the log has counts, never contents", logs.some((l) => /^backup prune: 5 off-site copies past 30 days deleted, 2 on the volume, 0 to retry tomorrow$/.test(l)) && !logs.some((l) => l.includes(MARKER)), logs);
    eq("a second run deletes nothing more", await B.pruneBackups(DIR()), { local: 0, deleted: 0, failed: 0 });
    // 29 days on, the other gone file's day comes (the clock moved).
    eq("2 days later the file marked gone 29 days ago goes too", await B.pruneBackups(DIR(), Date.now() + 2 * DAY), { local: 0, deleted: 2, failed: 0 });
    check("and leaves the manifest", !(NEW_GONE in JSON.parse(readFileSync(mf, "utf8"))) && !(await keys("files/")).includes(`files/${NEW_GONE}`));
    // After a restore: nothing is pruned that day.
    await B.putObject(`backups/intel-${ago(50)}.json.gz`, body, "application/gzip");
    B.holdUploads();
    eq("while uploads are held (after a restore), nothing is pruned", await B.pruneBackups(DIR()), { local: 0, deleted: 0, failed: 0 });
    check("and the old copy is still there", (await keys("backups/")).includes(`backups/intel-${ago(50)}.json.gz`));
  },

  /** The files come back from the bucket onto an empty volume. */
  async filesRestore() {
    const want = JSON.parse(process.env.EXPECT_FILES!) as Record<string, string>;
    const logs: string[] = [];
    console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
    const B = await import("../lib/backup.ts");
    const r = await B.restoreFiles(DIR());
    eq("every file in the bucket's manifest is put back", r, { restored: Object.keys(want).length, kept: 0, failed: 0 });
    const got = Object.fromEntries(Object.keys(want).map((rel) => [rel, existsSync(path.join(DIR(), rel)) ? sha256hex(readFileSync(path.join(DIR(), rel))) : null]));
    eq("byte for byte (SHA-256), the changed signature in its latest form", got, want);
    check("a file deleted on the volume before the backup (marked gone) is not brought back", !existsSync(path.join(DIR(), "documents", "dc_drilldrill01", "original.pdf")));
    check("readable by the server alone (0600 files)", Object.keys(want).every((rel) => (statSync(path.join(DIR(), rel)).mode & 0o777) === 0o600));
    check("the log says how many, nothing more", logs.some((l) => /^FILES RESTORED from the bucket: \d+ put back, 0 already there, 0 could not be\.$/.test(l)), logs);
    eq("a second run: everything is already there", await B.restoreFiles(DIR()), { restored: 0, kept: Object.keys(want).length, failed: 0 });
    eq("and the next backup sends nothing again", (await B.backupFiles(DIR())).uploaded, 0);
  },

  /** A changed object, or a manifest path that leads out of the folders, is never written. */
  async filesTamper() {
    console.error = () => {};
    const B = await import("../lib/backup.ts");
    const r = await B.restoreFiles(DIR());
    eq("the changed object and the path out of the folders are refused, the rest put back", [r.failed, r.restored], [2, Number(process.env.EXPECT_RESTORED)]);
    check("the changed file is not written", !existsSync(path.join(DIR(), "proposals", "s_drilldrill01", "final.pdf")));
    check("nothing was written outside the data folder", !existsSync(path.join(DIR(), "..", "escaped.txt")));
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
    eq("files on the volume and how many have a copy in the bucket (none yet here)", r2.filesOffsite, { onVolume: 2, offsite: 0 });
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
    const adminUi = readFileSync(path.join(path.dirname(THIS), "..", "app", "post", "admin2", "Portal.tsx"), "utf8");
    // The admin portal (app/post/admin2): the Storage card comes right after the status on the Health tab.
    check("Pilot metrics shows the Storage card first in System health", /function SystemHealth[\s\S]{0,800}data="status" \/>\s*\{a\.storage \? <Storage s=\{a\.storage\} \/> : null\}/.test(adminUi) && /export function Storage/.test(ui));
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

const sha256 = sha256hex;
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
const gets: string[] = [];
/** Every key a DELETE asked for: only file copies and state copies 30 or more days old may be here. */
const deletes: string[] = [];
/** Any other method: there must be none. */
const others: string[] = [];
const server = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (req.method === "GET" && req.url === "/__puts") return void res.end(JSON.stringify({ n: puts.length }));
    if (req.method === "GET" && req.url?.startsWith("/__get?k=")) return void res.end(objects.get(`/${S3.bucket}/${new URL(req.url, "http://x").searchParams.get("k")}`) ?? "{}");
    if (req.method === "GET" && req.url === "/__keys") return void res.end(JSON.stringify([...objects.keys()].map((k) => k.slice(S3.bucket.length + 2))));
    if (req.method === "GET" && new URL(req.url ?? "/", "http://x").searchParams.get("list-type") === "2") {
      // ListObjectsV2, 2 keys a page so the continuation token is used.
      gets.push(req.url ?? "");
      const problem = sigV4Problem(req, body, S3.secret);
      if (problem) return void ((res.statusCode = 403), res.end(problem));
      const u = new URL(req.url ?? "/", "http://x");
      const prefix = u.searchParams.get("prefix") ?? "";
      const all = [...objects.keys()].map((k) => k.slice(S3.bucket.length + 2)).filter((k) => k.startsWith(prefix)).sort();
      const from = Number(u.searchParams.get("continuation-token") ?? 0);
      const page = all.slice(from, from + 2);
      const more = from + 2 < all.length;
      const x = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      return void res.end(
        `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${S3.bucket}</Name><Prefix>${x(prefix)}</Prefix><KeyCount>${page.length}</KeyCount><IsTruncated>${more}</IsTruncated>${page.map((k) => `<Contents><Key>${x(k)}</Key></Contents>`).join("")}${more ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : ""}</ListBucketResult>`,
      );
    }
    if (req.method === "GET") {
      gets.push(req.url ?? "");
      const problem = sigV4Problem(req, body, S3.secret);
      if (problem) return void ((res.statusCode = 403), res.end(problem));
      const o = objects.get(new URL(req.url ?? "/", "http://x").pathname);
      if (!o) return void ((res.statusCode = 404), res.end("<Error><Code>NoSuchKey</Code></Error>"));
      return void res.end(o);
    }
    if (req.method === "DELETE") {
      const problem = sigV4Problem(req, body, S3.secret);
      if (problem) return void ((res.statusCode = 403), res.end(problem));
      const k = new URL(req.url ?? "/", "http://x").pathname;
      deletes.push(k.slice(S3.bucket.length + 2));
      objects.delete(k);
      return void ((res.statusCode = 204), res.end());
    }
    if (req.method !== "PUT") {
      others.push(`${req.method} ${req.url}`);
      return void ((res.statusCode = 405), res.end());
    }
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
const backupName = `intel-${TODAY}.json.gz`;
/** A state copy in the bucket whose day is 30 or more days back (worked out here, not with lib/backup.ts). */
const oldStateCopy = (k: string, laterDays = 0) => {
  const d = /^backups\/(?:intel-|before-[a-z0-9-]+-)(\d{4}-\d{2}-\d{2})/.exec(k)?.[1];
  return !!d && Date.parse(`${d}T00:00:00Z`) <= Date.parse(`${TODAY}T00:00:00Z`) + laterDays * DAY - 30 * DAY;
};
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
  eq("one off-site upload, signed correctly, under backups/<today>.json.gz, as gzip", offsite.map((p) => [p.path, p.problem, p.contentType]), [[`/${S3.bucket}/backups/${backupName}`, null, "application/gzip"]]);
  const object = objects.get(`/${S3.bucket}/backups/${backupName}`)!;
  check("the off-site object is today's snapshot byte for byte", !!object && object.equals(readFileSync(path.join(base, "backups", backupName))));
  eq("the off-site object holds every count", countsOf(JSON.parse(gunzipSync(object).toString("utf8"))), want);
  const ratio = Number(sealed.STATEBYTES) / Number(sealed.GZBYTES);
  console.log(`      gzip: ${sealed.STATEBYTES} bytes to ${sealed.GZBYTES} (${ratio.toFixed(1)} to 1)`);
  check("the snapshot is at least 3 times smaller gzipped", ratio >= 3, ratio);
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
  console.log("\n(c1) an older uncompressed daily backup (intel-<day>.json) still restores");
  {
    const d = fresh("c1");
    mkdirSync(path.join(d, "backups"));
    const plain = `intel-${TODAY}.json`;
    writeFileSync(path.join(d, "backups", plain), gunzipSync(object));
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: `STATE RESTORED from backups/${plain}`, BACKUP_NAME: plain });
  }
  console.log("\n(c1b) a gzipped backup cut short: the older plain one is used");
  {
    const d = fresh("c1b");
    mkdirSync(path.join(d, "backups"));
    const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    writeFileSync(path.join(d, "backups", `intel-${yesterday}.json`), gunzipSync(object));
    writeFileSync(path.join(d, "backups", backupName), object.subarray(0, Math.floor(object.length / 2)));
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: `STATE RESTORED from backups/intel-${yesterday}\\.json` });
  }
  console.log("\n(c2) the off-site object as intel.restore.json, over a state that is wrong but loads");
  {
    const d = fresh("c2", base);
    writeFileSync(path.join(d, "intel.json"), JSON.stringify({ ledger: [], values: {} }));
    writeFileSync(path.join(d, "intel.restore.json"), object);
    await child("verify", d, { EXPECT_COUNTS: counts, EXPECT_FROM: "backup", EXPECT_LOG: "STATE RESTORED from intel\\.restore\\.json", EXPECT_KEPT: "intel.json.replaced-" });
    check("the gzipped restore file is written back as plain JSON", (() => { try { return countsOf(JSON.parse(readFileSync(path.join(d, "intel.json"), "utf8"))).members === want.members; } catch { return false; } })());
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

  console.log("\nRetention: 14 days, old and new forms together");
  await child("retention", fresh("retention", base));

  /* ---------- uploaded files ---------- */
  console.log("\nUploaded files to the bucket");
  await child("files", fresh("files", base));
  check(
    "no request changed anything else in the bucket: the only deletes were state copies 30 or more days old, never a file copy",
    others.length === 0 && deletes.every(oldStateCopy),
    [others, deletes],
  );
  // The deleted document is left out of a restore (marked gone); the changed signature comes back in its latest form.
  console.log("\nA deleted account's files: their off-site copies go too");
  {
    const before = new Map(objects);
    objects.clear();
    deletes.length = 0;
    await child("purge", fresh("purge", base));
    check("the fake S3 saw DELETE only for the deleted account's file copies", deletes.length === 3 && deletes.every((k) => /^files\/(members\/m_bob\/|proposals\/s_bobbobbob012\/|documents\/dc_bobbobbob012\/)/.test(k)), deletes);
    objects.clear();
    for (const [k, v] of before) objects.set(k, v);
  }
  console.log("\nKeeping 30 days: old off-site copies are deleted, newer ones kept");
  {
    const before = new Map(objects);
    objects.clear();
    deletes.length = 0;
    await child("prune", fresh("prune", base));
    check(
      "the fake S3 saw DELETE only for state copies and gone files' copies 30 or more days old (on the run's day, 2 days moved on included), never the manifest",
      deletes.length === 7 && deletes.every((k) => oldStateCopy(k, 2) || /^files\/documents\/dc_prunepr/.test(k)) && !deletes.includes("files/manifest.json"),
      deletes,
    );
    check("the listing was a signed GET with list-type=2", gets.some((g) => /list-type=2/.test(g)));
    objects.clear();
    for (const [k, v] of before) objects.set(k, v);
  }
  const wantFiles = { "proposals/s_drilldrill01/final.pdf": sha256(FILES["proposals/s_drilldrill01/final.pdf"]), "members/m_ann/signature.png": sha256(CHANGED_SIG) };
  console.log("\nUploaded files back from the bucket onto an empty volume");
  await child("filesRestore", fresh("filesRestore"), { EXPECT_FILES: JSON.stringify(wantFiles) });
  check("each download was a signed GET", gets.length > 0);
  console.log("\nA changed object and a bad path in the manifest");
  {
    const mk = `/${S3.bucket}/files/manifest.json`;
    const m = JSON.parse(objects.get(mk)!.toString("utf8"));
    m["../escaped.txt"] = { size: 1, mtimeMs: 0, sha256: sha256("x"), at: TODAY };
    objects.set(`/${S3.bucket}/files/../escaped.txt`, Buffer.from("x"));
    objects.set(mk, Buffer.from(JSON.stringify(m)));
    objects.set(`/${S3.bucket}/files/proposals/s_drilldrill01/final.pdf`, Buffer.from("changed in the bucket"));
    await child("filesTamper", fresh("filesTamper"), { EXPECT_RESTORED: String(Object.keys(wantFiles).length - 1) });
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
