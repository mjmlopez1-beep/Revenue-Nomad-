/**
 * rel19: Companies paged from the server, the full table's 304, /api/paths compressed, and the server-error alert.
 *
 *   npm run build && npx tsx scripts/test-paging.mts        (PAGING_PORT=5481 by default)
 *
 *  1. In process, pure: the page's quick filters and the server's are the same tests; the ask read from an address keeps
 *     only what the page has; the error alert's window (at least 50 answers, more than 2% 5xx, a full 5 minutes, once an
 *     hour), its top 3 paths, its words (no em dash, no tool words) and its sender (a fake: nothing is ever emailed).
 *  2. Against the built app (next start) on a made-up seed, as a Pro-like member who opened every company and a Free one
 *     who opened none: GET /api/table?targets=1 sends 50 rows and their companies, every page in the same order as the
 *     page works out from the whole table (every tab, tile, quick filter and a search), the counts on every company, no
 *     row twice and none missing, each company exactly as the full view sends it (every lock as it was), n capped at
 *     TARGETS_ROWS_MAX, 401 signed out; GET ?first=1&from=50 the list's second page; the full view's ETag and its 304;
 *     /api/paths in brotli and gzip, the same JSON as uncompressed and smaller; the answers counted for Health
 *     (GET ?errors=1, admins only).
 *
 * No private data and no network: every name, company and token is made up, in a temporary folder removed at the end.
 */
import { dice } from "./dice.mjs";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.PAGING_PORT ?? 5481);
const BASE = `http://127.0.0.1:${PORT}`;
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- 1. in process ---------- */
console.log("1. In process");
const TM = await import("../app/post/ui3/targetsModel");
{
  // The page's labels keep the same tests the server applies (Targets.tsx QFS and targetsModel.ts QF_TESTS).
  const tg = read("app/post/ui3/Targets.tsx");
  const tm = read("app/post/ui3/targetsModel.ts");
  const body = (src: string, k: string) => (new RegExp(`k: "${k}",[^\\n]*?f: (\\([^)]*\\)) => ([^}\\n]+?) \\}`).exec(src) ?? [])[2]?.trim().replace(/\bnow\b|Date\.now\(\)/g, "T");
  for (const k of TM.QFS_KEYS) check(`quick filter "${k}": the page and the server test the same thing`, !!body(tg, k) && body(tg, k) === body(tm, k), { page: body(tg, k), server: body(tm, k) });
  const a = TM.targetsAsk({ tab: "nope", tile: "ideal", q: "  ACME  ", qf: "warm" });
  check("the ask keeps only what the page has (an unknown tab reads Opportunities)", a.tab === "opps" && a.tile === "ideal" && a.q === "acme" && a.qf === "warm", a);
  check("an unknown quick filter is none", TM.targetsAsk({ qf: "x" }).qf === null);
  // QA audit FUNC-6: the words over a list come from the tab's own count and the list's, never from another tab's rows.
  {
    const W = (o: Parameters<typeof TM.targetsAsk>[0], x: { n: number; own: number; savedOnly?: number }) => TM.targetsWords(TM.targetsAsk(o), { hasIcp: true, ...x });
    const e = W({ tab: "watching", qf: "hiring" }, { n: 0, own: 7 });
    check("FUNC-6 words: a quick filter that empties a tab says so and offers to clear it", e.head === "None of your 7 watched companies are hiring now." && e.empty?.kind === "filter" && e.empty.l === "Clear filter" && /All 7 companies/.test(e.empty.s), e);
    const z = W({ tab: "watching", qf: "hiring" }, { n: 0, own: 0 });
    check("FUNC-6 words: an empty tab says the tab is empty, with or without a filter", z.empty?.kind === "tab" && z.head === W({ tab: "watching" }, { n: 0, own: 0 }).head && !/filter/i.test(z.head + z.empty.b + z.empty.s + z.empty.l), z);
    const p = W({ tab: "saved", qf: "hiring" }, { n: 0, own: 3 });
    check("FUNC-6 words: In pipeline with a filter on never reads as an empty pipeline", /^None of the 3 companies in your pipeline are hiring now\.$/.test(p.head) && p.empty?.kind === "filter" && !/Nothing in your pipeline/.test(p.head + p.empty.b + p.empty.s), p);
    check("FUNC-6 words: no em dash, no exclamation mark", ![e, z, p, W({ tab: "all", qf: "warm" }, { n: 2, own: 90 })].some((x) => /[\u2014!]/.test(JSON.stringify(x))));
    const hook = read("app/post/ui3/targetsPages.ts");
    check("FUNC-6: rows of the tab the member left are never drawn under the new tab's words", /rows: sameList \? rows : \[\]/.test(hook) && /data-list-head/.test(tg) && /targetsWords\(/.test(tg));
    check("FUNC-6: a list that did not load says so, with a way to try again", /pg\.failed/.test(tg) && /This list didn't load\./.test(tg));
  }
  check("Targets draws its rows from the server's pages (no whole-table list on the page)", /useTargetsPages\(ask/.test(tg) && !/useTargets\(\)/.test(tg) && /rows\.map\(\(r, at\) =>/.test(tg));
  check("Show more and scrolling ask for the next 50", /onClick=\{pg\.more\}/.test(tg) && /IntersectionObserver/.test(tg) && /Show \$\{n != null && scoped \? Math\.min\(PAGE, n - rows\.length\) : PAGE\} more/.test(tg));
  check("the count is the list's, from the server, and only on a scoped list (owner decision 2026-12-13: All Companies never counted)", /const n = pg\.ready \? pg\.total : rows\.length;/.test(tg) && /\{rows\.length\.toLocaleString\("en-US"\)\} of \{n\.toLocaleString\("en-US"\)\}/.test(tg) && /scoped/.test(tg));
  check("Root asks for Targets' first page beside the app's code", /__merlinTargetsEarly/.test(read("app/Root.tsx")) && /__merlinTargetsEarly/.test(read("app/post/ui3/targetsPages.ts")));
  check("Root's refresh is conditional: If-None-Match, and a 304 keeps the table", /"if-none-match": etag/.test(read("app/ui/shared.tsx")) && /if \(r\.notModified\)/.test(read("app/Root.tsx")));
}
{
  const E = await import("../lib/errorRate");
  let now = Date.UTC(2026, 11, 8, 12, 0, 0);
  const sent: { to: string; subject: string; text: string; html: string }[] = [];
  process.env.RN_ADMIN_EMAILS = "ops-one@example.com, ops-two@example.com";
  process.env.RN_PUBLIC_URL = "https://merlin.example";
  E.errorRateForTests({ reset: true, clock: () => now, sender: async (to, subject, text, html) => (sent.push({ to, subject, text, html }), true) });
  const hit = (url: string, status: number, n = 1) => {
    for (let k = 0; k < n; k++) E.noteAnswer(url, status, now);
  };
  check("on in production, off elsewhere and with RN_ERROR_ALERT=off", E.errorAlertOn({ NODE_ENV: "production" }) && !E.errorAlertOn({ NODE_ENV: "development" }) && !E.errorAlertOn({ NODE_ENV: "production", RN_ERROR_ALERT: "off" }));
  check("counted: pages and API routes, not Next's files, files or the health check", E.counted("/") && E.counted("/api/table?x=1") && E.counted("/c/acme") && !E.counted("/_next/static/a.js") && !E.counted("/favicon.ico") && !E.counted("/api/health"));
  check("a failing path is folded: no query, ids as :id", E.pathKey("/api/paths?way=c_abc") === "/api/paths" && E.pathKey("/p/c_z1234567/edit") === "/p/:id/edit");
  // Not a full window yet: 100 answers, 10 failed, nothing sent.
  hit("/api/table", 200, 90);
  hit("/api/paths", 500, 10);
  await E.checkErrors(now);
  check("not before the server has counted for 5 minutes", sent.length === 0 && !E.errorRateNow(now).full && E.lastErrorAlert() === null, E.errorRateNow(now));
  // A full window: start over, 5 minutes on. Every failed answer checks at once (lib/errorRate.ts noteAnswer).
  const fresh = () => {
    E.errorRateForTests({ reset: true, clock: () => now });
    now += E.WINDOW_MS;
  };
  fresh();
  hit("/api/table", 200, 40);
  hit("/api/paths", 500, 9);
  await sleep(10);
  check("49 answers is too few, whatever the rate", sent.length === 0, E.errorRateNow(now));
  fresh();
  hit("/api/table", 200, 49);
  hit("/api/paths", 500, 1);
  await sleep(10);
  check("1 of 50 (2%) is not more than 2%", sent.length === 0 && E.errorRateNow(now).requests === 50, E.errorRateNow(now));
  fresh();
  hit("/api/table", 200, 45);
  hit("/api/paths", 500, 1);
  hit("/api/activity", 503, 1);
  hit("/", 500, 1);
  hit("/api/grow", 500, 1);
  hit("/api/paths?warm=1", 502, 1);
  await sleep(10);
  const r = E.errorRateNow(now);
  check("past 2% of at least 50 in a full window: the admins are emailed once each", sent.length === 2 && sent[0].to === "ops-one@example.com" && sent[1].to === "ops-two@example.com", { sent: sent.length, r });
  const m = sent[0] ?? { subject: "", text: "", html: "" };
  check("the email gives the rate, the count and the top 3 failing paths", /10\.0% of answers failed/.test(m.subject) && /5 of 50 answers/.test(m.text) && /\/api\/paths: 2 failed/.test(m.text) && m.text.split("\n").filter((l) => / failed$/.test(l)).length === 3, m.subject + "\n" + m.text);
  check("the email links to admin Health", m.text.includes("https://merlin.example/?p=metrics") && m.html.includes('href="https://merlin.example/?p=metrics"'));
  check("its words: no em dash, no tool words", !/\u2014/.test(m.subject + m.text + m.html) && !/\bAI\b|Claude|ChatGPT|LLM/.test(m.subject + m.text));
  const last = E.lastErrorAlert();
  check("Health's last alert: when, the rate, the count, the top paths, mailed to both", !!last && last.requests === 50 && last.errors === 5 && last.mailed === 2 && last.to === 2 && last.top[0].path === "/api/paths" && last.top.length === 3, last);
  // Still failing: no second email within the hour, one after it.
  hit("/api/paths", 500, 20);
  now += 30 * 60_000;
  hit("/api/table", 200, 60);
  hit("/api/paths", 500, 10);
  await sleep(10);
  check("at most one email an hour", sent.length === 2, sent.length);
  now += 31 * 60_000;
  hit("/api/table", 200, 60);
  hit("/api/paths", 500, 10);
  await sleep(10);
  check("an hour later, still failing: the next one", sent.length === 4, sent.length);
  // The window rolls: answers older than 5 minutes are not counted.
  now += E.WINDOW_MS + E.BUCKET_MS;
  check("the window rolls: older answers drop out", E.errorRateNow(now).requests === 0);
  E.errorRateForTests({ sender: null, clock: null, reset: true });
}

/* ---------- 2. against the built app ---------- */
console.log("\n2. Against the built app");
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}
const dir = mkdtempSync(path.join(tmpdir(), "rn-paging-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);
const rnd = dice(7);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
const monthAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};
const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education"];
const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M"];
const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC"];
const FNS = ["Marketing", "Sales", "Finance", "RevOps"];
const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal"];
const LAST = ["Ardenpg", "Bexleypg", "Corranpg", "Delmontpg"];
const N = 640;
const members = Array.from({ length: 24 }, (_, i) => ({ id: `mem_pg${i}`, name: `${FIRST[i % 8]} Pagerpg${i}`, email: `pg${i}@example.com`, title: `Fractional ${FNS[i % 4]} lead`, token: `tok-paging-${i}-made-up-0000` }));
const companies = Array.from({ length: N }, (_, i) => ({ id: `c_pg${i}`, fields: { name: `Pageco ${i} Labs`, website: `pageco${i}.example`, industry: pick(IND), employees: pick(EMP), revenue: pick(REV), hq: pick(HQ) } }));
const engagements: Record<string, unknown>[] = [];
const contacts: Record<string, unknown>[] = [];
for (let i = 0; i < N; i++) {
  const fn = pick(FNS);
  const member = i < 40 ? members[i % members.length] : null;
  engagements.push({ id: `e_pg${i}`, companyId: `c_pg${i}`, verified: false, fields: { source: member ? "Member success story" : "Seat scan", ...(i % 2 || member ? { operator: member ? member.name : `${pick(FIRST)} ${pick(LAST)} ${i}` } : {}), role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(6 + (i % 18)), ...(i % 3 ? { status: "Active", end: "Ongoing" } : { status: "Ended", end: monthAgo(2), rate: "$9k/mo", hours: "20" }) } });
  if (i % 3 === 0) engagements.push({ id: `e_pgo${i}`, companyId: `c_pg${i}`, verified: false, fields: { source: "Demand scan", role: `Fractional ${fn}`, function: fn, status: "Open role", posting: `https://pageco${i}.example/jobs` } });
  contacts.push({ id: `p_pg${i}`, engagementId: `e_pg${i}`, fields: { name: `${pick(FIRST)} ${pick(LAST)} c${i}`, title: "CEO", relationship: "Hiring for the seat", linkedin: `https://www.linkedin.com/in/paging-ceo-${i}` } });
}
const PRO = members[10];
const FREE = members[11];
const OTHER = members[12];
const ADMIN = members[0];
writeFileSync(
  path.join(dataDir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    // PRO opened every company, so every row of theirs is named; FREE opened none.
    unlocks: Object.fromEntries(companies.map((c) => [`${c.id}.identity`, [PRO.id]])),
    seen: {},
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, fractionals: true, ui2: true, function: FNS[i % 4], icp: { industries: [IND[i % IND.length], IND[(i + 3) % IND.length]], employees: ["51–200", "201–500"], revenue: [], countries: ["United States"] } }])),
  }),
);
const seedFile = path.join(dir, "seed.json");
writeFileSync(seedFile, JSON.stringify({ builtAt: new Date(Date.now() - 30 * 86_400_000).toISOString(), members, companies, engagements, contacts }));
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS)/.test(k)) env[k] = v;
Object.assign(env, {
  RN_DATA_DIR: dataDir,
  RN_INTEL_SEED: seedFile,
  RN_STARTER_CREDITS: "25",
  RN_SCAN_TEST: "1",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "paging-id-secret-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_UI3: "on",
  RN_ADMIN_EMAILS: ADMIN.email,
  NODE_ENV: "production",
});
let serverLog = "";
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
const stop = () => {
  try {
    server.kill("SIGKILL");
  } catch {}
  rmSync(dir, { recursive: true, force: true });
};
process.on("exit", stop);
let up = false;
for (let i = 0; i < 120 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${serverLog.slice(-2000)}`);
  process.exit(1);
}

type Got = { status: number; wire: number; body: string; headers: http.IncomingHttpHeaders };
/** zstd as Chromium reads it: every frame, one after another (Node reads the first alone). */
function unzstd(raw: Buffer): Buffer {
  const out: Buffer[] = [];
  for (let i = 0; i < raw.length; ) {
    let n = raw.indexOf(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), i + 4);
    if (n < 0) n = raw.length;
    out.push((zlib as unknown as { zstdDecompressSync: (b: Buffer) => Buffer }).zstdDecompressSync(raw.subarray(i, n)));
    i = n;
  }
  return Buffer.concat(out);
}
function get(p: string, who: { token: string } | null, headers: Record<string, string> = {}): Promise<Got> {
  return new Promise((done) => {
    const req = http.get(`${BASE}${p}`, { headers: { ...(who ? { cookie: `rn_table=${who.token}` } : {}), ...headers }, agent: false }, (res) => {
      const ch: Buffer[] = [];
      res.on("data", (c: Buffer) => ch.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(ch);
        const e = res.headers["content-encoding"];
        let body = "";
        try {
          body = (e === "zstd" ? unzstd(raw) : e === "br" ? zlib.brotliDecompressSync(raw) : e === "gzip" ? zlib.gunzipSync(raw) : raw).toString("utf8");
        } catch {
          body = "<undecodable>";
        }
        done({ status: res.statusCode ?? 0, wire: raw.length, body, headers: res.headers });
      });
    });
    req.on("error", () => done({ status: 0, wire: 0, body: "", headers: {} }));
  });
}
const json = (g: Got) => {
  try {
    return JSON.parse(g.body);
  } catch {
    return null;
  }
};
async function post(p: string, body: unknown, who: { token: string }) {
  const r = await fetch(`${BASE}${p}`, { method: "POST", headers: { cookie: `rn_table=${who.token}`, "content-type": "application/json", origin: BASE }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, unknown> | null };
}

// The member's own LinkedIn file, so ways in and Warm paths have rows.
{
  const lines = ["Notes:", "", "First Name,Last Name,URL,Email Address,Company,Position,Connected On"];
  for (let i = 0; i < 400; i++) lines.push(`${pick(FIRST)},Connpg${i},https://www.linkedin.com/in/paging-conn-${i},,${i % 2 === 0 ? `Pageco ${Math.floor(rnd() * N)} Labs` : `Elsewhere Co ${i}`},${pick(["CEO", "VP Sales", "CFO"])},01 Jan 2024`);
  const r = await post("/api/paths", { op: "import", csv: lines.join("\n") }, PRO);
  check("the member's LinkedIn file is in", r.status === 200, r);
}
const { unpackCompany, unpackView } = await import("../lib/viewWire");
// The companies' ids as the app gives them out.
const ids: string[] = unpackView(json(await get("/api/table?compact=1", PRO, { "accept-encoding": "br" }))).companies.map((c: { id: string }) => c.id);
// Two companies in PRO's pipeline and one followed, so In pipeline and Watching have rows.
{
  const a = await post("/api/table", { action: { type: "pipeline.add", companyIds: [ids[3], ids[9]] } }, PRO);
  const b = await post("/api/table", { action: { type: "follow", companyId: ids[5], on: true } }, PRO);
  check("two companies in the pipeline and one followed", a.status === 200 && b.status === 200, [a, b]);
}
const { deriveAll } = await import("../app/post/model");

/** The lists as the page works them out from the whole table and the reads it makes (what Targets did before rel19). */
async function clientLists(who: { token: string }) {
  const v = unpackView(json(await get("/api/table?compact=1", who, { "accept-encoding": "br" })));
  const paths = json(await get("/api/paths", who))?.view;
  const warm = json(await get("/api/paths?warm=1", who))?.warm;
  const pipe = json(await get("/api/table?pipeline=1", who));
  const inPipe = new Set<string>((pipe?.entries ?? []).filter((e: { stage: string }) => !["lost", "notnow"].includes(e.stage)).map((e: { company: string }) => e.company));
  const infos = deriveAll(v.companies);
  const lists = TM.targetLists(TM.targetRows(TM.baseRows(infos, v.me), v.me, { counts: paths?.on ? paths.counts : null, warm: warm?.on ? warm.rows : null, lockedAt: warm?.on ? warm.lockedAt ?? null : null, inPipe }));
  return { v, infos, lists, byId: new Map(v.companies.map((c: { id: string }) => [c.id, c])) };
}

/** Every page of a list, walked with Show more until the end. */
async function walk(who: { token: string }, q: string) {
  const ids: string[] = [];
  const cos: Record<string, unknown>[] = [];
  let from: number | null = 0;
  let pages = 0;
  let counts: Record<string, unknown> | null = null;
  let sizes: number[] = [];
  while (from !== null && pages < 60) {
    const g = await get(`/api/table?targets=1&${q}&from=${from}`, who, { "accept-encoding": "br" });
    const j = json(g);
    if (g.status !== 200 || !j?.targets) return { ids, cos, counts, pages, sizes, error: `${g.status} ${g.body.slice(0, 200)}` };
    sizes.push(j.targets.rows.length);
    ids.push(...j.targets.rows.map((r: { id: string }) => r.id));
    cos.push(...j.companies);
    counts = j.targets.counts;
    from = j.targets.next;
    pages++;
  }
  return { ids, cos, counts, pages, sizes, error: null };
}

for (const [label, who] of [["Pro-like", PRO], ["Free", FREE]] as const) {
  const c = await clientLists(who);
  const asks: [string, Partial<Record<"tab" | "tile" | "q" | "qf", string>>][] = [
    ["Opportunities", { tab: "opps" }],
    ["All Companies", { tab: "all" }],
    ["In pipeline", { tab: "saved" }],
    ["Watching", { tab: "watching" }],
    ["All, hiring for my expertise", { tab: "all", tile: "hiring" }],
    ["All, fits my ideal client", { tab: "all", tile: "ideal" }],
    ["All, Warm ways in", { tab: "all", qf: "warm" }],
    ["All, a search", { tab: "all", q: "pageco 1" }],
  ];
  for (const [name, o] of asks) {
    const ask = TM.targetsAsk(o);
    const want = TM.targetsList(c.lists, ask);
    const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString();
    const w = await walk(who, q);
    const wantIds = want.rows.map((r) => r.i.c.id);
    check(`${label} ${name}: every page in the page's own order, none twice, none missing (${wantIds.length} rows)`, !w.error && JSON.stringify(w.ids) === JSON.stringify(wantIds), { error: w.error, got: w.ids.slice(0, 5), want: wantIds.slice(0, 5), n: [w.ids.length, wantIds.length] });
    check(`${label} ${name}: 50 rows a page`, w.sizes.slice(0, -1).every((n) => n === 50) && (w.sizes.at(-1) ?? 0) <= 50, w.sizes);
    const wc = TM.memberCounts(TM.targetsCounts(c.lists, want.base, want.rows.length, c.infos, c.v.me), ask, c.v.me);
    check(`${label} ${name}: the counts are every company's as a member may see them (All Companies and an unfiltered list never counted)`, JSON.stringify(w.counts) === JSON.stringify(wc), { got: w.counts, want: wc });
    const same = w.cos.every((co) => JSON.stringify(unpackCompany(co as never)) === JSON.stringify(c.byId.get((co as { id: string }).id)));
    check(`${label} ${name}: each row's company is exactly the full view's (every lock as it was)`, same);
  }
  /* QA audit FUNC-6: each tab applies its own scope first, then the quick filter. For every tab and quick filter the
     server's rows are the count it gives, no row lacks the tab's property, and the tab counts never move. */
  {
    const bad: string[] = [];
    let tabs0: string | null = null;
    let pairs = 0;
    for (const tab of TM.TABS) {
      const own = TM.targetsList(c.lists, TM.targetsAsk({ tab })).rows;
      const ownIds = new Set(own.map((r) => r.i.c.id));
      const rowOf = new Map(own.map((r) => [r.i.c.id, r]));
      for (const qf of [null, ...TM.QFS_KEYS]) {
        pairs++;
        const w = await walk(who, `tab=${tab}${qf ? `&qf=${qf}` : ""}`);
        const k = w.counts as { tabs: Record<string, number | null>; qf: Record<string, number | null>; n: number | null } | null;
        if (w.error || !k) {
          bad.push(`${tab}+${qf}: ${w.error}`);
          continue;
        }
        tabs0 ??= JSON.stringify(k.tabs);
        if (JSON.stringify(k.tabs) !== tabs0) bad.push(`${tab}+${qf}: the tab counts moved (${JSON.stringify(k.tabs)} was ${tabs0})`);
        // All Companies' own count and its unfiltered list are never sent (owner decision 2026-12-13).
        if (tab === "all" && (k.tabs.all !== null || (!qf && k.n !== null))) bad.push(`${tab}+${qf}: All Companies carries a count (${k.tabs.all}, ${k.n})`);
        // Fractional Friendly over half of every company says no count either, on its tab or its plain list: the number would give the total away.
        const wideTab = tab === "friendly" && own.length * 2 > c.lists.all.length;
        if (wideTab && (k.tabs[tab] !== null || (!qf && k.n !== null))) bad.push(`${tab}+${qf}: a tab over half of every company carries a count (${k.tabs[tab]}, ${k.n})`);
        if (tab !== "all" && !wideTab && k.tabs[tab] !== own.length) bad.push(`${tab}+${qf}: the tab says ${k.tabs[tab]}, its list has ${own.length}`);
        if (k.n !== null && w.ids.length !== k.n) bad.push(`${tab}+${qf}: ${w.ids.length} rows, the count says ${k.n}`);
        // A chip over half of every company on All Companies with nothing else on says no count (lib/countRules.ts chipCount).
        const wideChip = !!qf && tab === "all" && k.qf[qf] === null && w.ids.length * 2 > c.lists.all.length;
        if (wideChip || (wideTab && !qf)) {
          /* hidden, as it should be */
        } else if (qf ? k.qf[qf] !== w.ids.length : tab !== "all" && w.ids.length !== k.tabs[tab]) bad.push(`${tab}+${qf}: ${w.ids.length} rows, the ${qf ? "quick filter" : "tab"} shows ${qf ? k.qf[qf] : k.tabs[tab]}`);
        const stray = w.ids.filter((id) => !ownIds.has(id) || !TM.TAB_HAS[tab](rowOf.get(id)!));
        if (stray.length) bad.push(`${tab}+${qf}: ${stray.length} rows are not the tab's`);
        const words = TM.targetsWords(TM.targetsAsk({ tab, qf }), { n: w.ids.length, own: own.length, hasIcp: true });
        if (qf && !w.ids.length && own.length && !(words.empty?.kind === "filter" && words.empty.l === "Clear filter" && /^None of (your|the) /.test(words.head))) bad.push(`${tab}+${qf}: the empty list does not say the filter hides ${own.length}: ${words.head}`);
        if (!w.ids.length && !own.length && words.empty?.kind === "filter") bad.push(`${tab}+${qf}: an empty tab blames the filter`);
      }
    }
    check(`${label} FUNC-6: ${pairs} tab and quick filter pairs, rows equal the count shown, every row is the tab's, tab counts never move`, bad.length === 0 && pairs === TM.TABS.length * (TM.QFS_KEYS.length + 1), bad);
  }
  if (label === "Free") {
    const w = await walk(who, "tab=all");
    const locked = w.cos.filter((co) => (co as { hidden?: boolean }).hidden).length;
    check("Free: locked companies stay locked on every page (no name, no website)", locked > 0 && w.cos.filter((co) => (co as { hidden?: boolean }).hidden).every((co) => !JSON.stringify(co).includes("Pageco ") && !JSON.stringify(co).includes("pageco")), { locked });
  }
}
{
  const g = await get("/api/table?targets=1&tab=all&from=0&n=5000", PRO);
  check("n is capped at TARGETS_ROWS_MAX (200)", json(g)?.targets?.rows?.length === 200, json(g)?.targets?.rows?.length);
  const s = await get("/api/table?targets=1&tab=all", null);
  check("signed out: 401", s.status === 401, s.status);
  const z = await get("/api/table?targets=1&tab=all", PRO, { "accept-encoding": "br" });
  check("a page is compressed and small (under 60 KB on the wire)", z.headers["content-encoding"] === "br" && z.wire < 60_000, { enc: z.headers["content-encoding"], wire: z.wire });
  const beyond = json(await get("/api/table?targets=1&tab=all&from=99999", PRO));
  check("past the end: no rows, no next page, the counts still there", beyond?.targets?.rows?.length === 0 && beyond.targets.next === null && beyond.targets.counts.n === null && beyond.targets.counts.tabs.all === null && beyond.targets.counts.tabs.opps >= 0);
}
{
  const p1 = json(await get("/api/table?first=1&place=%3Fp%3Dtable%26t%3Dcompanies", PRO));
  const p2 = json(await get("/api/table?first=1&place=%3Fp%3Dtable%26t%3Dcompanies&from=50", PRO));
  const ids1 = new Set((p1?.view?.companies ?? []).map((c: { id: string }) => c.id));
  check("GET ?first=1&from=50: the list's second page, its keys in order, the same counts", p2?.page?.from === 50 && p2.page.keys.length === 50 && p2.page.next === 100 && p2.first.n === p1.first.n && p2.view.companies.length === 50 && p2.view.companies.every((c: { id: string }) => !ids1.has(c.id)), p2?.page);
}

/* the full view's ETag */
{
  const a = await get("/api/table?compact=1", PRO, { "accept-encoding": "br" });
  const etag = String(a.headers.etag ?? "");
  check("the full view carries an ETag", a.status === 200 && /^"v1-[A-Za-z0-9_-]+"$/.test(etag), etag);
  const b = await get("/api/table?compact=1", PRO, { "accept-encoding": "br", "if-none-match": etag });
  check("unchanged: 304, no body, the version in x-view-version", b.status === 304 && b.wire === 0 && !!b.headers["x-view-version"], { status: b.status, wire: b.wire });
  // Another member's change somewhere this member never sees: the version moves, the table doesn't.
  const po = await post("/api/table", { action: { type: "follow", companyId: ids[600], on: true } }, OTHER);
  // A kept view may answer for up to STALE_MS (lib/fresh.ts) after somebody else's change while its rebuild runs in the
  // background, still with the old version; ask again until the rebuilt one answers.
  let c = await get("/api/table?compact=1", PRO, { "accept-encoding": "br", "if-none-match": etag });
  for (let i = 0; i < 20 && c.status === 304 && c.headers["x-view-version"] === b.headers["x-view-version"]; i++) {
    await sleep(500);
    c = await get("/api/table?compact=1", PRO, { "accept-encoding": "br", "if-none-match": etag });
  }
  check("another member's change this member doesn't see: still 304, the new version said", c.status === 304 && c.headers["x-view-version"] !== b.headers["x-view-version"], { status: c.status, v: [b.headers["x-view-version"], c.headers["x-view-version"]], post: [po.status, JSON.stringify(po.json).slice(0, 300)] });
  // The member's own change: the whole table again, with a new ETag.
  const pp = await post("/api/table", { action: { type: "follow", companyId: ids[7], on: true } }, PRO);
  const d = await get("/api/table?compact=1", PRO, { "accept-encoding": "br", "if-none-match": etag });
  check("their own change: 200 and a new ETag", d.status === 200 && !!d.headers.etag && d.headers.etag !== etag, { status: d.status, post: [pp.status, JSON.stringify(pp.json).slice(0, 300)] });
  const e = await get("/api/table?compact=1", PRO, { "accept-encoding": "br", "if-none-match": '"v1-not-this-one"' });
  check("an ETag that isn't this table's: the table", e.status === 200 && e.wire > 1000);
}

/* One browser, two members (app/ui/whoseTab.ts): signed out and someone else signed in. The browser still holds the first one's
   table and its ETag, and the server its kept view and the blocks both tables share (lib/viewGzip.ts, ?compact=2). */
{
  const TABLE = "/api/table?compact=2";
  const WAYS: [string, Record<string, string>][] = [
    ["gzip", { "accept-encoding": "gzip, deflate, br" }],
    ["zstd", { "accept-encoding": "gzip, deflate, br, zstd", "sec-ch-ua": '"Chromium";v="140"' }],
  ];
  const hasZstd = "zstdCompress" in zlib;
  /** What the table says, without the version it was built on. */
  const said = (g: Got) => g.body.replace(/"version":"[^"]*"/g, "");
  const whose = (g: Got) => json(g)?.me?.id;
  for (const [enc, how] of WAYS) {
    if (enc === "zstd" && !hasZstd) continue;
    // Each member's table by the way that shares nothing: every record written and compressed for them alone.
    const alone = new Map<string, string>();
    for (const m of [PRO, FREE]) alone.set(m.id, said(await get("/api/table?compact=1", m, { "accept-encoding": "br" })));
    const a = await get(TABLE, PRO, how);
    check(`${enc}: the first member's table, by shared blocks`, a.status === 200 && a.headers["content-encoding"] === enc && whose(a) === PRO.id && said(a) === alone.get(PRO.id), { status: a.status, enc: a.headers["content-encoding"], me: whose(a) });
    const tag = String(a.headers.etag);
    const b = await get(TABLE, FREE, { ...how, "if-none-match": tag });
    check(`${enc}: the next member, with the first one's ETag still in the browser: their own table, never a 304`, b.status === 200 && b.headers.etag !== tag && whose(b) === FREE.id, { status: b.status, me: whose(b) });
    check(`${enc}: and it is byte for byte the table made for them alone`, said(b) === alone.get(FREE.id) && said(b) !== said(a) && !b.body.includes(PRO.id));
    const back = await get(TABLE, PRO, { ...how, "if-none-match": String(b.headers.etag) });
    check(`${enc}: the first member back, with the second one's ETag: their own`, back.status === 200 && whose(back) === PRO.id && said(back) === alone.get(PRO.id), { status: back.status, me: whose(back) });
    // Both at once, twenty asks: joined builds and kept views stay apart.
    const many = await Promise.all(Array.from({ length: 20 }, (_, i) => ((m) => get(TABLE, m, how).then((g) => g.status === 200 && said(g) === alone.get(m.id)))(i % 2 ? PRO : FREE)));
    check(`${enc}: both members asking at once: each their own, every time`, many.every(Boolean), many);
    // The first member's page, left open, once the second is signed in: refused whatever is kept, with nothing of either's.
    for (const url of [TABLE, "/api/table?compact=1", "/api/table?first=1&place=", "/api/table?today=1", "/api/table?radar=1&range=30d"]) {
      await get(url, PRO, how);
      await get(url, FREE, how);
      for (const inm of [tag, String(b.headers.etag)]) {
        const x = await get(url, FREE, { ...how, "x-rn-tab": PRO.id, "if-none-match": inm });
        check(`${enc}: ${url} from the first member's page: refused, no table and no ETag`, x.status === 409 && x.headers["x-rn-switched"] === "1" && !x.headers.etag && !x.headers["x-view-version"] && x.wire < 300 && /no-store/.test(String(x.headers["cache-control"])), { status: x.status, wire: x.wire, etag: x.headers.etag });
      }
      const mine = await get(url, FREE, { ...how, "x-rn-tab": FREE.id });
      check(`${enc}: ${url} from the second member's own page: answered`, mine.status === 200, mine.status);
    }
  }
  const v = await get(TABLE, PRO, { "accept-encoding": "gzip" });
  check("a member's table is private to their browser and asked about before each use", /private/.test(String(v.headers["cache-control"])) && /no-cache/.test(String(v.headers["cache-control"])), v.headers["cache-control"]);
}

/* /api/paths compressed */
for (const read of ["warm=1", "known=1", "map=1", ""]) {
  const p = `/api/paths${read ? `?${read}` : ""}`;
  const plain = await get(p, PRO);
  const brr = await get(p, PRO, { "accept-encoding": "br, gzip" });
  const gz = await get(p, PRO, { "accept-encoding": "gzip" });
  const big = plain.wire > 2048;
  check(`${p}: brotli when the browser takes it, gzip when only that, the same JSON (${plain.wire} B plain, ${brr.wire} B brotli)`, plain.status === 200 && plain.headers["content-encoding"] === undefined && (!big || (brr.headers["content-encoding"] === "br" && gz.headers["content-encoding"] === "gzip" && brr.wire < plain.wire / 3)) && brr.body === plain.body && gz.body === plain.body, { enc: [brr.headers["content-encoding"], gz.headers["content-encoding"]], wire: [plain.wire, brr.wire, gz.wire] });
}
{
  const warm = json(await get("/api/paths?warm=1", PRO))?.warm;
  const row = warm?.rows?.[0] ?? {};
  check("Warm paths' rows carry only what a page reads (no fit band, no freshness line)", !!warm?.rows?.length && warm.rows.every((r: Record<string, unknown>) => !("fitBand" in r) && (r.fresh === null || !("line" in (r.fresh as object)))) && "fitOrder" in row, Object.keys(row));
}

/* answers counted for Health */
{
  const no = await get("/api/table?errors=1", PRO);
  check("server errors: admins only", no.status === 403, no.status);
  const a = json(await get("/api/table?errors=1", ADMIN));
  check("Health reads the answers counted in the last 5 minutes (on in production)", a?.errors?.on === true && a.errors.now.requests > 20 && a.errors.now.errors === 0 && a.errors.last === null, a?.errors);
}

console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
stop();
process.exit(failed ? 1 : 0);
