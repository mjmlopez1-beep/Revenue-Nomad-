/**
 * The security findings of the owner's QA audit (2026-12-10: SEC-1, SEC-2, SEC-3, SEC-4), proven over HTTP and in Chromium.
 *
 *   npm run build && SEC_PORT=6550 npx tsx scripts/test-sec.mts      exits 1 on any failure
 *
 * A server of its own (next start on SEC_PORT, the new look, billing live, email on and caught on 127.0.0.1) on a made-up
 * seed in a temporary folder. Nothing leaves the machine. The seed's names, websites, emails and phone numbers are
 * made-up words found nowhere else, so a search of an answer's raw text for one is a search for a leak.
 *
 *  1. What the wire carries (SEC-1). For a signed-out caller, a Free member, a trial member and a Pro member, every read
 *     the page makes (the table whole, packed, its first page, Today, Companies, the company's About, Crystal Ball,
 *     Fractionals, peers, partners, the pipeline, the bell, alerts, messages, warm paths, activity, integrations, billing):
 *       - no `admin` block and no reported-messages list;
 *       - no sign-in token, the caller's own included (the cookie is HttpOnly; the payload must not undo that);
 *       - nothing that names a locked company (name, website, LinkedIn page) or a person there (name, email, phone,
 *         LinkedIn profile), and no other member's email.
 *     An admin's answer is the control: it carries the names, so the search can find them.
 *  2. Admin reads and actions (SEC-4): each is refused for a member (403) and for nobody (401 or 403), with an error and
 *     nothing else; the admin gets them.
 *  3. The response headers (SEC-3): Content-Security-Policy, Permissions-Policy and Cross-Origin-Opener-Policy on pages
 *     and API answers; the sign-in cookie HttpOnly and SameSite=Lax (Secure over https).
 *  4. Signing in (SEC-2): the member's own sign-in link comes only from POST { myLink: "settings" }; an emailed link works once.
 *  5. In Chromium: every kind of page with no Content-Security-Policy violation and no console error; no sign-in cookie
 *     in document.cookie; the account menu has Sign out and, for a member, no Pilot metrics; Sign out signs out.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.SEC_PORT ?? process.env.PORT ?? 6550);
const BASE = `http://localhost:${PORT}`;
if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

let passed = 0;
let failed = 0;
let step = "setup";
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${step}: ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 700)}`}`);
  return ok;
};
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- the made-up seed: every word a canary ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-sec-"));
const MEMBERS = [
  { id: "m_admin", name: "Ari Admin", email: "admin-sec@example.com", title: "Founder", token: "tok-sec-admin-q7Zk01" },
  { id: "m_free", name: "Fen Freeman", email: "fen.zzfree@example.com", title: "Fractional CFO", token: "tok-sec-free-q7Zk02" },
  { id: "m_tri", name: "Tia Trialson", email: "tia.zztrial@example.com", title: "Fractional CMO", token: "tok-sec-tri-q7Zk03" },
  { id: "m_pro", name: "Pat Prosper", email: "pat.zzpro@example.com", title: "Fractional VP Sales", token: "tok-sec-pro-q7Zk04" },
  { id: "m_peer", name: "Pia Peerless", email: "pia.zzpeer@example.com", title: "Fractional COO", token: "tok-sec-peer-q7Zk05" },
  // A second Free member with credits: the one who unlocks a company (section 1b), so Free above stays untouched.
  // On the trial with today's 40 opens used up (planOpens below): locked companies are locked to them like Free.
  { id: "m_tri2", name: "Tad Trialcap", email: "tad.zztrial2@example.com", title: "Fractional CMO", token: "tok-sec-tri2-q7Zk07" },
  { id: "m_fre2", name: "Fay Freelock", email: "fay.zzfree2@example.com", title: "Fractional CFO", token: "tok-sec-fre2-q7Zk06" },
];
const TOK = Object.fromEntries(MEMBERS.map((x) => [x.id, x.token]));
const COS = [
  { id: "c_zyx", name: "Zyxquill Robotics", site: "zyxquill.example", li: "https://www.linkedin.com/company/zyxquill-robotics" },
  { id: "c_vor", name: "Vorblatt Analytics", site: "vorblatt.example", li: "https://www.linkedin.com/company/vorblatt-analytics" },
  { id: "c_qen", name: "Qendrix Freight", site: "qendrix.example", li: "https://www.linkedin.com/company/qendrix-freight" },
];
const PEOPLE = [
  { id: "p_one", companyId: "c_zyx", name: "Quillon Zephyrstone", title: "Chief Revenue Officer", email: "quillon.zephyrstone@zyxquill.example", phone: "+1 555 019 4477", li: "https://www.linkedin.com/in/quillon-zephyrstone" },
  { id: "p_two", companyId: "c_vor", name: "Wrenna Vorblattski", title: "Chief Executive Officer", email: "wrenna.vorblattski@vorblatt.example", phone: "+1 555 019 4488", li: "https://www.linkedin.com/in/wrenna-vorblattski" },
];
const HOLDER = "Hollis Xanthorpe";
const seed = {
  builtAt: iso(NOW - 60 * DAY),
  members: MEMBERS,
  companies: COS.map((c) => ({ id: c.id, fields: { name: c.name, website: c.site, linkedin: c.li, industry: "SaaS", employees: "51-200", hq: "Austin, TX" } })),
  engagements: [
    { id: "e_zyx", companyId: "c_zyx", verified: false, fields: { source: "Published engagement", type: "Fractional", operator: HOLDER, role: "Fractional VP Sales", function: "Sales", start: "2024-02", status: "Ended", end: "2025-01" } },
    // A member's seat (by her name) at the third company: Fractionals and Peers carry it for other members.
    { id: "e_qen", companyId: "c_qen", verified: false, fields: { source: "Published engagement", type: "Fractional", operator: "Pia Peerless", role: "Fractional COO", function: "Operations", start: "2025-03", status: "Active" } },
    { id: "e_vor", companyId: "c_vor", verified: false, fields: { source: "Job posting", type: "Fractional", role: "Fractional CMO", function: "Marketing", status: "Open role", posting: "https://jobs.vorblatt.example/fractional-cmo" } },
  ],
  contacts: PEOPLE.map((p) => ({ id: p.id, companyId: p.companyId, fields: { name: p.name, title: p.title, relationship: "Decision maker", email: p.email, phone: p.phone, linkedin: p.li } })),
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const lapsed = { trialStartedAt: iso(NOW - 40 * DAY), trialEndsAt: iso(NOW - 19 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [{ memberId: "m_fre2", delta: 10, reason: "topup", ref: "topup.fre2", at: iso(NOW - DAY) }],
    values: {},
    // Tad's 40 opens of today, at companies that are no longer on file.
    planOpens: { m_tri2: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`c_gone_${i}`, iso(NOW)])) },
    unlocks: {},
    seen: Object.fromEntries(MEMBERS.map((x) => [x.id, iso(NOW - 3_600_000)])),
    profiles: Object.fromEntries(MEMBERS.map((x) => [x.id, { function: "Sales", onboarded: true }])),
    billing: {
      members: {
        m_free: lapsed,
        m_fre2: lapsed,
        m_peer: lapsed,
        m_admin: lapsed,
        m_tri: { trialStartedAt: iso(NOW - 2 * DAY), trialEndsAt: iso(NOW + 19 * DAY) },
        m_tri2: { trialStartedAt: iso(NOW - 2 * DAY), trialEndsAt: iso(NOW + 19 * DAY) },
        m_pro: { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY), proUntil: iso(NOW + 30 * DAY), interval: "month", paidSince: iso(NOW - 39 * DAY) },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);

/* ---------- the fakes on 127.0.0.1: the mail catcher (Resend's shape) and a Stripe that is never asked for anything ---------- */
const mails: { to: string; subject: string; text: string }[] = [];
const readBody = (req: IncomingMessage) =>
  new Promise<string>((r) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => r(b));
  });
const fakes = createServer(async (req, res) => {
  const b = await readBody(req);
  if (req.url === "/mail") {
    try {
      const j = JSON.parse(b);
      mails.push({ to: String(j.to?.[0] ?? ""), subject: String(j.subject ?? ""), text: String(j.text ?? "") });
    } catch {}
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ id: `mail_${mails.length}` }));
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end("{}");
});
await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", r));
const FAKES = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;

const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|SLACK_)/.test(k)) env[k] = v;
Object.assign(env, {
  // Contracts is "Coming soon" unless RN_CONTRACTS_OPEN=on (lib/soon.ts): its page is checked open, as scripts/test-all.sh sets it.
  RN_CONTRACTS_OPEN: process.env.RN_CONTRACTS_OPEN ?? "on",
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-sec@example.com",
  RN_SCAN_TEST: "1",
  RN_CRON_SECRET: "sec-cron",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "sec-id-secret-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_UI3: "on",
  // Contracts on, so a PDF is drawn in the browser (pdf.js and its worker) under the policy.
  RN_CONTRACTS2: "1",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_sec_made_up",
  STRIPE_WEBHOOK_SECRET: "whsec_sec_made_up",
  STRIPE_API_URL: `${FAKES}/stripe`,
  STRIPE_PRICE_MONTH: "price_sec_pro_m",
  STRIPE_PRICE_YEAR: "price_sec_pro_y",
  STRIPE_PRICE_CLOSE_MONTH: "price_sec_close_m",
  STRIPE_PRICE_CLOSE_YEAR: "price_sec_close_y",
  STRIPE_PRICE_TOPUP: "price_sec_topup",
  RESEND_API_KEY: "re_sec_made_up",
  RN_EMAIL_FROM: "Merlin <merlin@example.com>",
  RN_EMAIL_API_URL: `${FAKES}/mail`,
  NODE_ENV: "production",
});
let serverLog = "";
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
const stopAll = () => {
  try {
    server.kill();
  } catch {}
  fakes.close();
};
process.on("exit", stopAll);
// A crash ends with one plain line, so the run summary says what broke instead of the Node.js version.
const crashed = (e: unknown) => {
  const m = e instanceof Error ? `${e.message} ${(e.stack || "").split("\n").slice(1, 3).map((x) => x.trim()).join(" ")}` : String(e);
  console.error(e);
  console.log(`\nFAILED: the run stopped: ${m.replace(/\s+/g, " ").slice(0, 300)}`);
  process.exit(1);
};
process.on("uncaughtException", crashed);
process.on("unhandledRejection", crashed);
let up = false;
for (let i = 0; i < 120 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${serverLog.slice(-2000)}`);
  process.exit(1);
}

/* ---------- talking to it ---------- */
let ipN = 0;
const IPS: Record<string, string> = {};
const ipOf = (who: string) => (IPS[who] ??= `10.77.0.${++ipN}`);
type Ans = { status: number; text: string; json: Record<string, any> | null; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
async function req(method: string, p: string, o: { as?: string | null; body?: unknown; headers?: Record<string, string>; cookies?: string[] } = {}): Promise<Ans> {
  const tokn = o.as ? TOK[o.as] : undefined;
  const cookies = [...(tokn ? [`rn_table=${tokn}`] : []), ...(o.cookies ?? [])];
  const h: Record<string, string> = { "x-forwarded-for": ipOf(o.as ?? "anon"), ...(cookies.length ? { cookie: cookies.join("; ") } : {}), ...(o.headers ?? {}) };
  if (o.body !== undefined) Object.assign(h, { "content-type": "application/json", origin: BASE });
  const r = await fetch(BASE + p, { method, headers: h, body: o.body === undefined ? undefined : JSON.stringify(o.body), redirect: "manual" });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, text, json, headers: r.headers };
}
const act = (as: string | null, action: Record<string, unknown>) => req("POST", "/api/table", { as, body: { action } });

/* =====================================================================================
 * 1. What the wire carries
 * ===================================================================================== */
step = "wire";
console.log("\n1. What the wire carries (SEC-1)");
const adminView = (await req("GET", "/api/table", { as: "m_admin" })).json!;
const pubOf = (name: string) => (adminView.companies as { id: string; name: string }[]).find((c) => c.name === name)?.id ?? "";
const PUB = COS.map((c) => pubOf(c.name));
check("the control: an admin's table names all 3 companies", PUB.every(Boolean), adminView.companies?.map((c: { name: string }) => c.name));
const adminText = JSON.stringify(adminView);
check("the control: an admin's table carries the admin block", !!adminView.admin && typeof adminView.admin === "object");
check("the control: the search finds a company's website in an admin's table", adminText.includes(COS[0].site));

/** Every read the page makes for a member. */
const READS = (ids: string[]) => [
  "/api/table",
  "/api/table?compact=1",
  "/api/table?first=1&place=" + encodeURIComponent("v=all&t=companies"),
  "/api/table?first=1&place=",
  "/api/table?today=1",
  "/api/table?targets=1&tab=all&tile=all",
  // A part of the name, so the answer's echo of the query is not itself a hit.
  "/api/table?targets=1&tab=all&tile=all&q=zyxqui",
  `/api/table?about=${ids.join(",")}`,
  "/api/table?radar=1&range=30d",
  "/api/table?fractionals=1",
  "/api/table?fractionals=home",
  "/api/table?peers=1",
  "/api/table?peers=home",
  "/api/table?partners=1",
  "/api/table?pipeline=1",
  "/api/table?inbox=1",
  "/api/table?alerts=1",
  "/api/table?known=1",
  "/api/table?messages=1",
  "/api/table?thread=cv_1",
  "/api/table?unread=1",
  "/api/table?confirm=1",
  "/api/table?drafts=1",
  "/api/table?workflows=1",
  "/api/table?people=zephyr",
  "/api/table?people=pia",
  "/api/table?grow=map",
  "/api/table?as=member",
  "/api/paths",
  "/api/activity",
  "/api/integrations",
  "/api/billing",
  "/api/signals",
  "/api/proposals",
  "/api/evidence",
  "/api/messages",
];
const ALL_TOKENS = MEMBERS.map((m) => m.token);
const IDENTITY = [...COS.flatMap((c) => [c.name, c.site, c.li.split("/").pop()!, c.name.split(" ")[0]]), ...PEOPLE.flatMap((p) => [p.name, p.email, p.phone, p.li.split("/").pop()!, p.name.split(" ")[1]])];
/**
 * The trial names companies in its lists while it has opens left today (lib/table.ts shownName,
 * the plan's own design). What stays shut until a company is opened: its website, its LinkedIn
 * page and its people.
 */
const TRIAL_SHUT = [...COS.flatMap((c) => [c.site, c.li.split("/").pop()!]), ...PEOPLE.flatMap((p) => [p.name, p.email, p.phone, p.li.split("/").pop()!, p.name.split(" ")[1]])];
/** Fractionals lists seat holders who are not members by name, by design (lib/fractionals.ts PEERS_FREE). Every other read is searched for the holder too. */
const notDirectory = <R extends { path: string }>(rs: R[]) => rs.filter((r) => !/[?&]fractionals=/.test(r.path));
const CONTACT = PEOPLE.flatMap((p) => [p.email, p.phone]);
const gather = async (as: string | null) => {
  const out: { path: string; status: number; text: string; json: Ans["json"] }[] = [];
  for (const p of READS(PUB)) {
    const r = await req("GET", p, { as });
    out.push({ path: p, status: r.status, text: r.text, json: r.json });
  }
  return out;
};
const leaks = (rs: { path: string; text: string }[], words: string[]) => rs.flatMap((r) => words.filter((w) => r.text.toLowerCase().includes(w.toLowerCase())).map((w) => `${r.path}: ${w}`));
const adminKeys = (rs: { path: string; json: Ans["json"] }[]) =>
  rs.filter((r) => r.json && ("admin" in r.json || "reportedMessages" in r.json || (r.json.view && ("admin" in r.json.view || "reportedMessages" in r.json.view)))).map((r) => r.path);

for (const [who, label, mode] of [
  [null, "signed out", "locked"],
  ["m_free", "Free", "locked"],
  ["m_tri", "the trial", "trial"],
  ["m_pro", "Pro", "open"],
] as const) {
  const rs = await gather(who);
  const table = rs[0].json!;
  if (who) {
    check(`${label}: the table answers with the member`, rs[0].status === 200 && table.me?.email === MEMBERS.find((m) => m.id === who)!.email, { status: rs[0].status });
    check(`${label}: me.admin is false`, table.me?.admin === false, table.me?.admin);
    check(`${label}: ${rs.filter((r) => r.status === 200).length} of ${rs.length} reads answered (none 5xx)`, rs.every((r) => r.status < 500), rs.filter((r) => r.status >= 500).map((r) => `${r.path} ${r.status}`));
  } else {
    check("signed out: the table is counts only (me null, no companies)", rs[0].status === 200 && table.me === null && Array.isArray(table.companies) && table.companies.length === 0, { me: table.me, n: table.companies?.length });
    check(`signed out: ${rs.length} reads answered, none 5xx, none with a member in it`, rs.every((r) => r.status < 500 && !(r.json && r.json.me)), rs.filter((r) => r.status >= 500 || (r.json && r.json.me)).map((r) => `${r.path} ${r.status}`));
  }
  check(`${label}: no admin block in any answer`, adminKeys(rs).length === 0, adminKeys(rs));
  check(`${label}: no sign-in token in any answer, their own included`, leaks(rs, ALL_TOKENS).length === 0, leaks(rs, ALL_TOKENS));
  check(`${label}: no me.token key`, !who || !("token" in (table.me ?? {})), Object.keys(table.me ?? {}).filter((k) => /token/i.test(k)));
  const others = MEMBERS.filter((m) => m.id !== who).map((m) => m.email);
  check(`${label}: no other member's email in any answer`, leaks(rs, others).length === 0, leaks(rs, others));
  if (mode !== "open") check(`${label}: no read but Fractionals names a seat holder`, leaks(notDirectory(rs), [HOLDER]).length === 0, leaks(notDirectory(rs), [HOLDER]));
  if (mode === "trial") {
    check(`${label}: no website, LinkedIn page or person of a company not opened yet (${TRIAL_SHUT.length} words searched in ${rs.length} answers)`, leaks(rs, TRIAL_SHUT).length === 0, leaks(rs, TRIAL_SHUT));
    const cos = table.companies as { cells?: Record<string, { s?: string; v?: unknown }> }[];
    check(`${label}: every company's website and LinkedIn cells carry no value before it is opened`, cos.length === 3 && cos.every((c) => !c.cells?.website?.v && !c.cells?.linkedin?.v), cos.map((c) => c.cells?.website));
  } else if (mode === "locked") {
    check(`${label}: nothing names a locked company or a person there (${IDENTITY.length} words searched in ${rs.length} answers)`, leaks(rs, IDENTITY).length === 0, leaks(rs, IDENTITY));
    if (who) {
      const cos = table.companies as { id: string; name: string; hidden?: boolean; cells?: Record<string, { s?: string; v?: unknown }> }[];
      check(`${label}: all 3 companies are in the table, each marked hidden`, cos.length === 3 && cos.every((c) => c.hidden === true), cos.map((c) => ({ id: c.id, hidden: c.hidden, name: c.name })));
      check(`${label}: a hidden company's website and LinkedIn cells carry no value`, cos.every((c) => !c.cells?.website?.v && !c.cells?.linkedin?.v), cos.map((c) => c.cells?.website));
    }
  } else {
    // Pro opens every company, seat and person; a person's email and phone still cost a credit each.
    const cos = table.companies as { name: string; hidden?: boolean }[];
    check(`${label}: the plan names every company (the plan's own promise)`, COS.every((c) => cos.some((x) => x.name === c.name && !x.hidden)), cos.map((c) => c.name));
    check(`${label}: no person's email or phone in any answer before it is unlocked`, leaks(rs, CONTACT).length === 0, leaks(rs, CONTACT));
    check("the control: the search finds a person's name in a Pro member's table", leaks(rs.slice(0, 1), [PEOPLE[0].name]).length === 1);
  }
}

// The trial after it opens one company: that one named, the other two still not.
{
  const open = await act("m_tri", { type: "unlock", entity: "company", id: PUB[0], field: "identity" });
  const rs = await gather("m_tri");
  const others = [...COS.slice(1).map((c) => c.site), PEOPLE[1].name, PEOPLE[1].email];
  check("the trial, one company opened: its website is there now", open.status === 200 && rs[0].text.includes(COS[0].site), { status: open.status, error: open.json?.error });
  check("the trial, one company opened: the other two keep their websites and people shut", leaks(rs, others).length === 0, leaks(rs, others));
  check("the trial, one company opened: no person's email or phone yet", leaks(rs, CONTACT).length === 0, leaks(rs, CONTACT));
}
// A lookup by another company's id never names it; an id that is not a company's is nothing.
{
  const a = await req("GET", `/api/table?about=${PUB[1]}&found=1`, { as: "m_free" });
  check("Free: ?about&found=1 for a company never looked up by name names nothing", !leaks([{ path: "about", text: a.text }], IDENTITY).length, a.text.slice(0, 200));
  const n = await req("GET", `/api/table?notes=${PUB[1]}`, { as: "m_free" });
  check("Free: their own notes on a locked company name nothing", n.status === 200 && !leaks([{ path: "notes", text: n.text }], IDENTITY).length, n.text.slice(0, 200));
  const logo = await req("GET", `/api/logo/${PUB[1]}`, { as: "m_free" });
  check("Free: a locked company's logo answers without its website (no redirect, no location)", [200, 204].includes(logo.status) && !logo.headers.get("location") && !logo.text.includes(COS[1].site), { status: logo.status, loc: logo.headers.get("location") });
}

/* =====================================================================================
 * 1b. A seat holder is never joined to a locked company (owner decision, 2026-12-10)
 * Fractionals names seat holders for every member. On Free a seat at a company the member
 * hasn't opened carries the free tags only: no seat id, no company id, name, website or logo,
 * nothing that matches a row of the member's table. Opened (or on Pro), the link is there.
 * ===================================================================================== */
{
  type Seat = { id?: string; co?: string; now: boolean; tags?: Record<string, string | null> };
  type Rec = { id: string; name: string | null; seats: Seat[] };
  const JOIN_READS = ["/api/table?fractionals=1", "/api/table?fractionals=home", "/api/table?peers=1", "/api/table?peers=home", "/api/table?people=hollis", "/api/table?people=pia", "/api/table?partners=1", "/api/table?messages=1", "/api/messages"];
  const read = async (as: string) => {
    const out: { path: string; text: string; json: Ans["json"] }[] = [];
    for (const p of JOIN_READS) {
      const r = await req("GET", p, { as });
      out.push({ path: p, text: r.text, json: r.json });
    }
    return out;
  };
  const recsOf = (rs: Awaited<ReturnType<typeof read>>) => ((rs[0].json?.records ?? []) as Rec[]);
  const holderOf = (rs: Awaited<ReturnType<typeof read>>, name = HOLDER) => recsOf(rs).find((r) => r.name === name);

  // Pro: the link shows as before. Its seat ids are the ones a Free answer must never carry.
  const pro = await read("m_pro");
  const proHolder = holderOf(pro);
  const SEAT_IDS = [...new Set(recsOf(pro).flatMap((r) => r.seats.map((x) => x.id)).filter((x): x is string => !!x))];
  check("Pro: Fractionals links the holder's seat to its company (seat id and company id)", !!proHolder && proHolder.seats.length === 1 && !!proHolder.seats[0].id && proHolder.seats[0].co === PUB[0] && !proHolder.seats[0].tags, proHolder?.seats);
  check("Pro: every seat in Fractionals carries its link (none tags-only)", recsOf(pro).length >= 2 && recsOf(pro).every((r) => r.seats.every((x) => !!x.id && !!x.co && !x.tags)) && SEAT_IDS.length >= 2, recsOf(pro).map((r) => r.seats));

  // The trial with opens left today reads every company's name in its table already: every link stays.
  const tri = await read("m_tri");
  check("the trial, opens left today: every seat in Fractionals keeps its link", recsOf(tri).length >= 2 && recsOf(tri).every((r) => r.seats.every((x) => !!x.id && !!x.co && !x.tags)), recsOf(tri).map((r) => r.seats));
  // The trial past today's opens: locked like Free.
  const capped = await read("m_tri2");
  const ch = holderOf(capped);
  check("the trial past today's 40 opens: the holder is named, the seat is tags only", !!ch && ch.seats.length === 1 && Object.keys(ch.seats[0]).sort().join() === "now,tags", ch?.seats);
  check("the trial past today's 40 opens: no company id or seat id in these reads", leaks(capped, [...PUB, ...SEAT_IDS]).length === 0, leaks(capped, [...PUB, ...SEAT_IDS]));

  // Free: the holder is named, the seat is tags only.
  const free = await read("m_fre2");
  const freeTable = await req("GET", "/api/table", { as: "m_fre2" });
  const hidden = ((freeTable.json?.companies ?? []) as { id: string; hidden?: boolean }[]).filter((c) => c.hidden).map((c) => c.id);
  check("Free: all 3 companies are locked to this member", hidden.length === 3 && PUB.every((id) => hidden.includes(id)), hidden.length);
  const fh = holderOf(free);
  check("Free: Fractionals still names the seat holder (free on every plan)", !!fh, recsOf(free).map((r) => r.name));
  check("Free: the holder's seat at a locked company is { now, tags } and nothing else", !!fh && fh.seats.length === 1 && Object.keys(fh.seats[0]).sort().join() === "now,tags", fh?.seats);
  check("Free: the tags are the free facts a locked row shows (industry, size, HQ region, function)", fh?.seats[0].tags?.industry === "SaaS" && /^51.200$/.test(fh?.seats[0].tags?.employees ?? "") && fh?.seats[0].tags?.region === "Texas" && fh?.seats[0].tags?.fn === "Sales" && Object.keys(fh?.seats[0].tags ?? {}).sort().join() === "country,employees,fn,industry,region,revenue", fh?.seats[0].tags);
  const pia = holderOf(free, "Pia Peerless");
  check("Free: a member's seat at a locked company is tags only too", !pia || pia.seats.every((x) => !x.id && !x.co && !!x.tags), pia?.seats);
  const IDS = [...PUB, ...SEAT_IDS, ...COS.map((c) => c.id), "e_zyx", "e_qen", "e_vor"];
  const NAMES = COS.flatMap((c) => [c.name, c.site, c.li.split("/").pop()!, c.name.split(" ")[0]]);
  check(`Free: no Fractionals, Peers, person, partners or messages read carries a locked company's id or a seat's id (${IDS.length} ids in ${free.length} answers)`, leaks(free, IDS).length === 0, leaks(free, IDS));
  check(`Free: none of them carries a locked company's name, website or LinkedIn page (${NAMES.length} words)`, leaks(free, NAMES).length === 0, leaks(free, NAMES));
  // No stable key in place of the id: nothing on the holder's record is found in the member's own table.
  const strings = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
    return out;
  };
  const keys = strings(fh).filter((x) => /^[A-Za-z0-9_-]{8,}$/.test(x) && !/^\d{4}-\d{2}/.test(x));
  check("Free: no id-like value on the holder's record is in the member's own table (no key to match a row by)", !!fh && keys.every((k) => !freeTable.text.includes(k)), keys.filter((k) => freeTable.text.includes(k)));
  check("Free: the holder's record keeps the same id as on Pro's (a key per person, never per company)", !!fh && !!proHolder && fh.id === proHolder.id && !freeTable.text.includes(fh.id), { free: fh?.id, pro: proHolder?.id });

  // Free, after unlocking one company: that seat's link is there, the other company's seat is still tags only.
  const open = await act("m_fre2", { type: "unlock", entity: "company", id: PUB[0], field: "identity" });
  const after = await read("m_fre2");
  const ah = holderOf(after);
  check("Free, one company unlocked: the unlock went through", open.status === 200, { status: open.status, error: open.json?.error });
  check("Free, one company unlocked: the holder's seat there links to it (seat id and company id, as on Pro)", !!ah && ah.seats.length === 1 && ah.seats[0].co === PUB[0] && ah.seats[0].id === proHolder?.seats[0].id && !ah.seats[0].tags, ah?.seats);
  const stillShut = [PUB[1], PUB[2], ...SEAT_IDS.filter((x) => x !== proHolder?.seats[0].id), ...COS.slice(1).flatMap((c) => [c.name, c.site])];
  check("Free, one company unlocked: the other two companies' ids, seats and names are still in none of these reads", leaks(after, stillShut).length === 0, leaks(after, stillShut));
}

/* =====================================================================================
 * 2. Admin reads and actions
 * ===================================================================================== */
step = "admin";
console.log("\n2. Admin reads and actions (SEC-4)");
const ADMIN_GETS = ["/api/table?export=1", "/api/table?errors=1", "/api/table/jobs", "/api/table/jobs?finds=websites", "/api/table/jobs?finds=ownsites", "/api/account?closed=1", "/api/admin/test-members", "/api/admin/accuracy", "/api/admin/metrics", "/api/admin/close-account", "/api/admin/close-account?q=ana", "/api/admin/members", "/api/admin/portal", "/api/admin/portal?member=m_peer", "/api/admin/db-mirror", "/api/admin/views"];
const ADMIN_POSTS: [string, unknown][] = [
  ["/api/table/jobs", { op: "run", job: "funding" }],
  ["/api/table/jobs", { op: "cadence", job: "scan", every: "daily", hourUtc: 5 }],
  ["/api/table/jobs", { op: "undoOwnSites" }],
  ["/api/radar", { op: "send" }],
  ["/api/admin/test-members", { op: "create" }],
  ["/api/account", { op: "restore", memberId: "m_peer" }],
  ["/api/account", { op: "close", confirm: true, memberId: "m_peer" }],
  ["/api/admin/close-account", { op: "preview", memberId: "m_peer" }],
  ["/api/admin/close-account", { op: "close", confirm: true, memberId: "m_peer" }],
  ["/api/admin/close-account", { op: "restore", memberId: "m_peer" }],
  ["/api/admin/test-accounts", { memberId: "m_peer", mark: true }],
  ["/api/admin/test-accounts", { memberId: "m_peer", mark: false }],
  ["/api/admin/db-mirror", { op: "check" }],
  ["/api/admin/db-mirror", { op: "resync" }],
];
const ADMIN_ACTIONS: Record<string, unknown>[] = [
  { type: "scanNow" },
  { type: "aboutNow" },
  { type: "leadersNow" },
  { type: "review", entity: "company", id: "x", field: "hq", keep: true },
  { type: "confirmSeat", engagementId: "x" },
  { type: "adminRemove", entity: "company", id: "x", field: "hq" },
  { type: "adminRemoveMember", memberId: "x" },
  { type: "names", op: "switch", on: false },
  { type: "message.review", id: "x", keep: true },
];
const onlyError = (r: Ans) => !!r.json && Object.keys(r.json).every((k) => k === "error") && typeof r.json.error === "string";
for (const [who, label, want] of [
  ["m_free", "a member", [403]],
  ["m_pro", "a Pro member", [403]],
  [null, "nobody", [401, 403]],
] as const) {
  const bad: string[] = [];
  for (const p of ADMIN_GETS) {
    const r = await req("GET", p, { as: who });
    if (!(want as readonly number[]).includes(r.status) || !onlyError(r)) bad.push(`GET ${p} ${r.status} ${r.text.slice(0, 80)}`);
  }
  for (const [p, body] of ADMIN_POSTS) {
    const r = await req("POST", p, { as: who, body });
    if (!(want as readonly number[]).includes(r.status) || !onlyError(r)) bad.push(`POST ${p} ${JSON.stringify(body)} ${r.status} ${r.text.slice(0, 80)}`);
  }
  check(`${label}: ${ADMIN_GETS.length} admin reads and ${ADMIN_POSTS.length} admin requests are each refused (${want.join(" or ")}) with an error only`, bad.length === 0, bad);
  const badActs: string[] = [];
  for (const a of ADMIN_ACTIONS) {
    const r = await act(who, a);
    if (!(want as readonly number[]).includes(r.status) || !onlyError(r)) badActs.push(`${a.type} ${r.status} ${r.text.slice(0, 80)}`);
  }
  check(`${label}: ${ADMIN_ACTIONS.length} admin actions are each refused (${want.join(" or ")}) with an error only`, badActs.length === 0, badActs);
}
{
  // The switch an admin uses to look as a member does nothing for a member.
  const r = await req("GET", "/api/table?as=member", { as: "m_free", cookies: ["rn_as_member=1"] });
  check("a member with the admin's see-as-member cookie still gets a member's table", r.status === 200 && !("admin" in r.json!) && r.json!.me?.admin === false);
  const scan = await req("POST", "/api/table/scan", { as: "m_free", body: {} });
  check("the scan's cron route refuses a member with no cron secret (it answers 404, as if it were not there)", [401, 403, 404].includes(scan.status) && !/scanned|roles/i.test(scan.text), scan.status);
  const peer = await req("GET", "/api/table", { as: "m_peer" });
  check("the member another member tried to close is still a member", peer.status === 200 && peer.json?.me?.email === "pia.zzpeer@example.com");
  const ex = await req("GET", "/api/table?export=1", { as: "m_admin" });
  const er = await req("GET", "/api/table?errors=1", { as: "m_admin" });
  const jobs = await req("GET", "/api/table/jobs", { as: "m_admin" });
  check("the control: the admin gets the backup, the error count and the jobs", ex.status === 200 && er.status === 200 && jobs.status === 200 && !!er.json?.errors, { ex: ex.status, er: er.status, jobs: jobs.status });
  const exText = ex.text;
  check("the backup carries no webhook address", !/hooks\.slack\.com\/services\/\w/.test(exText));
}

/* =====================================================================================
 * 3. The response headers and the cookies
 * ===================================================================================== */
step = "headers";
console.log("\n3. The response headers and the cookies (SEC-3)");
{
  const pages = ["/", "/privacy", "/terms", "/data", "/connector", "/legal", "/sign/nope", "/s/nope", "/no-such-page", "/api/health", "/api/table"];
  const miss: string[] = [];
  let csp = "";
  for (const p of pages) {
    const r = await req("GET", p);
    const h = r.headers;
    csp ||= h.get("content-security-policy") ?? "";
    for (const k of ["content-security-policy", "permissions-policy", "cross-origin-opener-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "strict-transport-security"]) if (!h.get(k)) miss.push(`${p}: ${k}`);
  }
  check(`${pages.length} pages and API answers each carry the 7 security headers`, miss.length === 0, miss);
  const dir_ = (name: string) => csp.split(";").map((x) => x.trim()).find((x) => x.startsWith(name + " ")) ?? "";
  check("the policy: default-src 'self'", dir_("default-src") === "default-src 'self'", dir_("default-src"));
  check("the policy: scripts from Merlin only, no eval, no other host", /^script-src 'self'/.test(dir_("script-src")) && !/unsafe-eval|https?:|\*/.test(dir_("script-src").replace("'wasm-unsafe-eval'", "")), dir_("script-src"));
  check("the policy: connections to Merlin only", dir_("connect-src") === "connect-src 'self'", dir_("connect-src"));
  check("the policy: no frames of the page, no plugins, no base tag, forms to Merlin only", dir_("frame-ancestors") === "frame-ancestors 'none'" && dir_("object-src") === "object-src 'none'" && dir_("base-uri") === "base-uri 'self'" && /^form-action 'self'/.test(dir_("form-action")), csp);
  const home = await req("GET", "/");
  const pp = home.headers.get("permissions-policy") ?? "";
  check("Permissions-Policy turns the camera, microphone and location off", /camera=\(\)/.test(pp) && /microphone=\(\)/.test(pp) && /geolocation=\(\)/.test(pp), pp);
  check("Cross-Origin-Opener-Policy is same-origin on the app's pages", home.headers.get("cross-origin-opener-policy") === "same-origin", home.headers.get("cross-origin-opener-policy"));
  // Claude or ChatGPT opens the consent page in a window of its own and waits for it to come back: that window keeps its opener.
  const consent = await req("GET", "/oauth/consent");
  const authz = await req("GET", "/api/oauth/authorize");
  check("the connector's consent page and authorize route keep their opener (no same-origin there)", consent.headers.get("cross-origin-opener-policy") !== "same-origin" && authz.headers.get("cross-origin-opener-policy") !== "same-origin", { consent: consent.headers.get("cross-origin-opener-policy"), authz: authz.headers.get("cross-origin-opener-policy") });

  // A company's logo is another site's file: it keeps its own, tighter policy (lib/logo.ts) over the page's.
  const logoCsp = (await req("GET", `/api/logo/${PUB[0]}`, { as: "m_pro" })).headers.get("content-security-policy") ?? "";
  check("a logo's answer carries a policy that runs nothing", /default-src 'none'/.test(logoCsp) || logoCsp === csp, logoCsp);

  // The sign-in cookie: HttpOnly and SameSite=Lax wherever it is set; Secure when the request came over https.
  const sin = await fetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.77.1.1", "x-forwarded-proto": "https" }, body: JSON.stringify({ signIn: TOK.m_peer }) });
  const set = (sin.headers.getSetCookie?.() ?? []).find((c) => c.startsWith("rn_table=")) ?? "";
  check("the sign-in cookie is HttpOnly, Secure over https, SameSite=Lax", /; HttpOnly/i.test(set) && /; Secure/i.test(set) && /; SameSite=lax/i.test(set), set.replace(/rn_table=[^;]+/, "rn_table=…"));
  const pg = await fetch(`${BASE}/`, { headers: { cookie: `rn_table=${TOK.m_peer}`, "x-forwarded-proto": "https", "x-forwarded-for": "10.77.1.1" } });
  const flags = pg.headers.getSetCookie?.() ?? [];
  check("the cookies a script may read name nobody: rn_in=1 only (the brand's old rn_skin flag is gone)", flags.length > 0 && flags.every((c) => /^rn_in=1;/.test(c) && /; Secure/i.test(c) && /; SameSite=lax/i.test(c)), flags);
}

/* =====================================================================================
 * 4. Signing in
 * ===================================================================================== */
step = "sign-in";
console.log("\n4. Signing in (SEC-2)");
{
  const mine = await req("POST", "/api/table", { as: "m_free", body: { myLink: "settings" } });
  check("the member's own link comes from POST { myLink: \"settings\" }, never cached", mine.status === 200 && mine.json?.link === `${BASE}/?k=${TOK.m_free}` && /no-store/.test(mine.headers.get("cache-control") ?? ""), { status: mine.status, keys: Object.keys(mine.json ?? {}) });
  const none = await req("POST", "/api/table", { body: { myLink: "settings" } });
  check("signed out, there is no link to hand over (401)", none.status === 401 && onlyError(none), none.status);
  // An emailed link: once.
  const before = mails.length;
  const ask = await req("POST", "/api/table", { body: { emailLink: "fen.zzfree@example.com" }, headers: { "x-forwarded-for": "10.77.2.1" } });
  const mail = mails.slice(before).find((m) => m.to === "fen.zzfree@example.com");
  const link = mail?.text.match(/\/\?k=(o[A-Za-z0-9_-]{32})/)?.[1] ?? "";
  check("Email me a sign-in link: one email, with a one-time link", ask.status === 200 && !!link, { status: ask.status, mails: mails.length - before });
  check("the email says how long the link lasts: 15 minutes", /works once, for the next 15 minutes/.test(mail?.text ?? ""), mail?.text.slice(0, 200));
  const first = await req("POST", "/api/table", { body: { signIn: link }, headers: { "x-forwarded-for": "10.77.2.2" } });
  const second = await req("POST", "/api/table", { body: { signIn: link }, headers: { "x-forwarded-for": "10.77.2.3" } });
  check("the emailed link signs in once", first.status === 200 && (first.headers.getSetCookie?.() ?? []).some((c) => c.startsWith("rn_table=")), first.status);
  check("used again, it is refused (401) and sets no cookie", second.status === 401 && !(second.headers.getSetCookie?.() ?? []).some((c) => c.startsWith("rn_table=")), second.status);
  // "Sign out on other devices" answers without the new token.
  const rot = await req("POST", "/api/table", { as: "m_peer", body: { rotateLink: true } });
  const fresh = (rot.headers.getSetCookie?.() ?? []).find((c) => c.startsWith("rn_table="))?.split(";")[0].split("=")[1] ?? "";
  check("Sign out on other devices: a new cookie here, and no token in the answer", rot.status === 200 && !!fresh && fresh !== TOK.m_peer && !rot.text.includes(fresh), { status: rot.status, keys: Object.keys(rot.json ?? {}) });
  const old = await req("GET", "/api/table?today=1", { as: "m_peer" });
  check("the old sign-in stops working everywhere else (401)", old.status === 401, old.status);
  TOK.m_peer = fresh;
  // Sign out: the cookie is cleared.
  const out = await req("POST", "/api/table", { as: "m_peer", body: { signOut: true } });
  check("Sign out clears this device's cookie", out.status === 200 && (out.headers.getSetCookie?.() ?? []).some((c) => /^rn_table=;/.test(c)), out.headers.getSetCookie?.());
}

/* =====================================================================================
 * 5. In Chromium
 * ===================================================================================== */
step = "browser";
console.log("\n5. In Chromium: no policy violation on any kind of page, and the account menu");
{
  // CI installs Playwright globally (see .github/workflows/ci.yml), so fall back to the global copy.
  const loadPw = (): typeof import("playwright") => {
    try {
      return require("playwright");
    } catch {
      const { execSync } = require("node:child_process") as typeof import("node:child_process");
      return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    }
  };
  const pw = loadPw();
  const browser = await pw.chromium.launch();
  const SHOTS = process.env.SEC_SHOTS ?? "";
  type Seen = { violations: string[]; errors: string[] };
  const watch = async (ctx: import("playwright").BrowserContext): Promise<Seen> => {
    const seen: Seen = { violations: [], errors: [] };
    await ctx.exposeBinding("__cspSeen", (_s, v: string) => void seen.violations.push(v));
    await ctx.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { __cspSeen: (v: string) => void }).__cspSeen(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile ?? ""}:${e.lineNumber ?? ""} on ${location.pathname}${location.search}`));
    });
    ctx.on("console", (m) => {
      if (m.type() !== "error") return;
      const t = m.text();
      if (/Content Security Policy|Content-Security-Policy/i.test(t)) seen.violations.push(`console: ${t.slice(0, 300)}`);
      // A 401 or 404 the page asked for on purpose is not a script error.
      else if (!/Failed to load resource/.test(t)) seen.errors.push(`${t.slice(0, 300)}`);
    });
    ctx.on("weberror", (e) => seen.errors.push(`pageerror: ${String(e.error()).slice(0, 300)}`));
    return seen;
  };
  const settle = async (page: import("playwright").Page) => {
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(600);
  };

  // Signed out: the public pages.
  {
    const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 }, extraHTTPHeaders: { "x-forwarded-for": "10.77.3.1" } });
    const seen = await watch(ctx);
    const page = await ctx.newPage();
    const PUBLIC = ["/", "/?skin=1", "/privacy", "/terms", "/data", "/connector", "/legal", "/rates", "/check", "/sign/nope", "/signed/nope", "/s/nope", "/claim/nope", "/remove", "/oauth/consent", "/no-such-page"];
    let drew = 0;
    for (const p of PUBLIC) {
      const r = await page.goto(BASE + p, { waitUntil: "domcontentloaded" }).catch(() => null);
      await settle(page);
      if (r && (await page.locator("body").innerText()).trim().length > 20) drew++;
    }
    check(`signed out: ${PUBLIC.length} public pages drew`, drew === PUBLIC.length, drew);
    // The sign-in dialog.
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await settle(page);
    const signIn = page.getByRole("button", { name: /^Sign in$/ }).first();
    if (await signIn.count()) await signIn.click().catch(() => {});
    await page.waitForTimeout(500);
    check("signed out: the sign-in dialog opens", (await page.getByRole("dialog").count()) > 0);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "sec-signin.png") });
    check("signed out: no Content-Security-Policy violation on any public page", seen.violations.length === 0, seen.violations.slice(0, 6));
    check("signed out: no console or page error on any public page", seen.errors.length === 0, seen.errors.slice(0, 6));
    await ctx.close();
  }

  // A Free member's person card (section 1b): a seat at a locked company is drawn from its tags, with nothing to open.
  {
    const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 }, extraHTTPHeaders: { "x-forwarded-for": "10.77.3.4" } });
    await ctx.addCookies([{ name: "rn_table", value: TOK.m_fre2, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    const seen = await watch(ctx);
    const page = await ctx.newPage();
    await page.goto(BASE + "/?p=fractionals", { waitUntil: "domcontentloaded" });
    await settle(page);
    const cardOf = async (name: RegExp) => {
      await page.locator("[data-fx-card], [data-door]", { hasText: name }).first().locator(".cmx-open").click({ timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(500);
      const tab = page.getByRole("dialog").getByRole("tab", { name: /Seats/ }).first();
      if (await tab.count()) await tab.click().catch(() => {});
      await page.waitForTimeout(400);
    };
    await cardOf(/Pia P/);
    const tagged = page.locator(".fr-seat-tags");
    const words = (await tagged.count()) ? await tagged.first().innerText() : "";
    check("a Free member's person card: the seat at a locked company reads Locked company with its free facts", (await tagged.count()) === 1 && /Locked company/.test(words) && /SaaS/.test(words) && /Operations/.test(words), words || (await page.getByRole("dialog").innerText().catch(() => "no card opened")).slice(0, 400));
    check("a Free member's person card: that seat is not a button and has no unlock (nothing links it to a row)", (await page.locator(".fr-seat-tags").locator("xpath=ancestor-or-self::button").count()) === 0 && (await page.locator(".fr-seat:has(.fr-seat-tags) button").count()) === 0);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "sec-seat-tags.png") });
    await page.keyboard.press("Escape");
    await cardOf(new RegExp(HOLDER));
    check("a Free member's person card: a seat at the company they unlocked opens it as before", (await page.locator("button.fr-seat-main").count()) === 1 && (await page.locator(".fr-seat-tags").count()) === 0, (await page.getByRole("dialog").innerText().catch(() => "no card opened")).slice(0, 300));
    check("a Free member's person cards: no policy violation or page error", seen.violations.length === 0 && seen.errors.length === 0, [...seen.violations, ...seen.errors].slice(0, 6));
    await ctx.close();
  }

  // A Free member: the app's pages, the account menu, Sign out.
  for (const [who, label] of [["m_free", "a Free member"], ["m_admin", "the admin"]] as const) {
    const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 }, extraHTTPHeaders: { "x-forwarded-for": who === "m_free" ? "10.77.3.2" : "10.77.3.3" } });
    await ctx.addCookies([{ name: "rn_table", value: TOK[who], url: BASE, httpOnly: true, sameSite: "Lax" }]);
    const seen = await watch(ctx);
    const page = await ctx.newPage();
    const APP = ["/", "/?p=radar", "/?p=find", "/?p=network", "/?v=all&t=companies", "/?p=warm", "/?v=all&t=people", "/?v=all", "/?p=table", "/?p=rates", "/?p=pipeline", "/?p=seats", "/?p=workflows", "/?p=proposals", "/?p=contracts", "/?p=evidence", "/?p=peers", "/?p=messages", "/?p=credits", "/?p=billing", "/?p=notifications", "/?p=agents", "/?p=settings&sec=connections", "/?p=settings&sec=profile", "/?p=settings&sec=account", `/?c=${PUB[0]}`, ...(who === "m_admin" ? ["/?p=metrics"] : [])];
    let drew = 0;
    for (const p of APP) {
      await page.goto(BASE + p, { waitUntil: "domcontentloaded" }).catch(() => null);
      await settle(page);
      if ((await page.locator("body").innerText()).trim().length > 40) drew++;
    }
    check(`${label}: ${APP.length} app pages drew`, drew === APP.length, drew);
    check(`${label}: no Content-Security-Policy violation on any app page`, seen.violations.length === 0, seen.violations.slice(0, 6));
    check(`${label}: no console or page error on any app page`, seen.errors.length === 0, seen.errors.slice(0, 6));
    const jar = await page.evaluate(() => document.cookie);
    check(`${label}: document.cookie holds no sign-in cookie, only flags that name nobody`, !/rn_table|rn_wait|tok-sec/.test(jar) && jar.split(";").map((x) => x.trim()).filter(Boolean).every((c) => /^(rn_in|rn_as_member)=[01]$/.test(c)), jar);
    const inPage = await page.evaluate((t) => document.documentElement.innerHTML.includes(t) || JSON.stringify({ ...localStorage }).includes(t) || JSON.stringify({ ...sessionStorage }).includes(t), TOK[who]);
    check(`${label}: the sign-in token is nowhere in the page or its storage`, inPage === false);

    // The account menu.
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.locator("button.m-user").first().click();
    const menu = page.getByRole("menu", { name: "Your account" });
    await menu.waitFor({ timeout: 5000 }).catch(() => {});
    const items = (await menu.getByRole("menuitem").allInnerTexts().catch(() => [])).map((t) => t.split("\n")[0].trim());
    const outBtn = menu.getByRole("menuitem", { name: "Sign out", exact: true });
    const box = (await outBtn.count()) ? await outBtn.boundingBox() : null;
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `sec-menu-${who}.png`) });
    check(`${label}: the account menu has Sign out, on screen at 1350 by 896`, !!box && box.y >= 0 && box.y + box.height <= 896, { items, box });
    const gear = page.locator("button.m-gear").first();
    await page.keyboard.press("Escape");
    await gear.click();
    await page.waitForTimeout(300);
    const gearItems = (await page.locator(".u3-gear [role=menuitem]").allInnerTexts().catch(() => [])).map((t) => t.split("\n")[0].trim());
    check(`${label}: the gear's menu ends with Sign out too`, gearItems.at(-1) === "Sign out", gearItems);
    if (who === "m_free") {
      check("a member: no Pilot metrics in the account menu or behind the gear", ![...items, ...gearItems].some((t) => /pilot metrics|see what members see/i.test(t)), { items, gearItems });
      await page.keyboard.press("Escape");
      await page.goto(BASE + "/?p=metrics", { waitUntil: "domcontentloaded" });
      await settle(page);
      const body = await page.locator("body").innerText();
      check("a member: the Pilot metrics address draws no metrics", !/Pilot metrics|Download backup/i.test(body), body.slice(0, 200));
      // Sign out.
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await settle(page);
      await page.locator("button.m-user").first().click();
      await page.getByRole("menu", { name: "Your account" }).getByRole("menuitem", { name: "Sign out", exact: true }).click();
      await page.waitForFunction(() => !document.querySelector("button.m-user"), null, { timeout: 15_000 }).catch(() => {});
      await settle(page);
      const cookies = await ctx.cookies(BASE);
      check("a member: Sign out leaves no sign-in cookie and shows the landing page", !cookies.some((c) => c.name === "rn_table" && c.value) && (await page.getByRole("button", { name: /^Sign in$/ }).count()) > 0, cookies.map((c) => c.name));
      const after = await page.evaluate(() => fetch("/api/table?today=1").then((r) => r.status));
      check("a member: after Sign out the browser's requests are nobody's (401)", after === 401, after);
    } else {
      check("the admin: Pilot metrics is behind the gear", gearItems.some((t) => /pilot metrics/i.test(t)), gearItems);
      await page.locator(".u3-gear [role=menuitem]").last().click();
      await page.waitForFunction(() => !document.querySelector("button.m-user"), null, { timeout: 15_000 }).catch(() => {});
      const cookies = await ctx.cookies(BASE);
      check("Sign out from the gear's menu leaves no sign-in cookie", !cookies.some((c) => c.name === "rn_table" && c.value), cookies.map((c) => c.name));
    }
    await ctx.close();
  }

  // Settings, Your account: the link is asked for, never on the page.
  {
    const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 }, extraHTTPHeaders: { "x-forwarded-for": "10.77.3.4" } });
    await ctx.addCookies([{ name: "rn_table", value: TOK.m_pro, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    const seen = await watch(ctx);
    const page = await ctx.newPage();
    await page.goto(BASE + "/?p=settings&sec=account", { waitUntil: "domcontentloaded" });
    await settle(page);
    const main = page.getByRole("button", { name: "Email me a sign-in link", exact: true });
    check("Settings, Your account: the main action is Email me a sign-in link", (await main.count()) === 1 && /btn-pine|btn-primary|m-btn-p/.test((await main.getAttribute("class").catch(() => "")) ?? ""), await main.getAttribute("class").catch(() => null));
    const copy = page.getByRole("button", { name: "Copy my permanent sign-in link", exact: true });
    check("Settings, Your account: the permanent link is a second, quieter action", (await copy.count()) === 1);
    await copy.click().catch(() => {});
    await page.waitForTimeout(300);
    const ask = page.getByRole("group", { name: "Copy your permanent sign-in link?" });
    const words = (await ask.innerText().catch(() => "")).replace(/\s+/g, " ");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "sec-account.png") });
    check("it asks first, and says what the link is", /never expires/.test(words) && /Anyone who has it can sign in as you/.test(words), words);
    const clipBefore = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check("nothing is copied before the member says so", !clipBefore.includes(TOK.m_pro), clipBefore);
    await ask.getByRole("button", { name: "Copy the link", exact: true }).click().catch(() => {});
    await page.waitForTimeout(600);
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check("then it copies the link", clip === `${BASE}/?k=${TOK.m_pro}`, clip.replace(TOK.m_pro, "…"));
    const before = mails.length;
    await main.click().catch(() => {});
    await page.waitForTimeout(1200);
    check("Email me a sign-in link sends one email to the member", mails.slice(before).filter((m) => m.to === "pat.zzpro@example.com").length === 1, mails.length - before);
    check("Settings, Your account: no policy violation, no console error", seen.violations.length === 0 && seen.errors.length === 0, [...seen.violations, ...seen.errors].slice(0, 4));

    // A contract's pages are drawn by pdf.js in a worker, from a file the member uploads: the one place a worker and a canvas are used.
    const { PDFDocument, StandardFonts } = await import("pdf-lib");
    const made = await PDFDocument.create();
    made.addPage([612, 792]).drawText("Consulting agreement between two made-up parties", { x: 54, y: 730, size: 12, font: await made.embedFont(StandardFonts.Helvetica) });
    const pdf = Buffer.from(await made.save());
    await page.goto(BASE + "/?p=contracts", { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.getByRole("button", { name: "Send for signature" }).first().click().catch(() => {});
    const input = page.locator('input[type=file][accept*="pdf"]').first();
    await input.waitFor({ state: "attached", timeout: 10_000 }).catch(() => {});
    const hasInput = (await input.count()) > 0;
    if (hasInput) await input.setInputFiles({ name: "made-up-agreement.pdf", mimeType: "application/pdf", buffer: pdf });
    // Signers: a made-up other side, then Prepare, where the pages are drawn. Nothing is sent.
    await page.getByPlaceholder("Full name").first().fill("Morgan Madeup", { timeout: 20_000 }).catch(() => {});
    await page.getByPlaceholder("Email").first().fill("morgan.madeup@example.com").catch(() => {});
    await page.getByRole("button", { name: "Next", exact: true }).first().click({ timeout: 5000 }).catch(() => {});
    const drawn = hasInput ? await page.locator('.pdf-page[data-drawn="true"]').first().waitFor({ state: "attached", timeout: 45_000 }).then(() => true, () => false) : false;
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "sec-contract.png") });
    check("Contracts: an uploaded PDF's page is drawn (pdf.js and its worker run under the policy)", drawn, { hasInput, body: (await page.locator("body").innerText()).slice(0, 300) });
    check("Contracts: no policy violation while it reads and draws the file", seen.violations.length === 0, seen.violations.slice(0, 4));
    await ctx.close();
  }
  await browser.close();
}

/* ---------- done ---------- */
step = "server";
check("no server error was logged", !/\b(TypeError|ReferenceError|Unhandled|ECONNREFUSED)\b/.test(serverLog), serverLog.match(/.*(TypeError|ReferenceError|Unhandled|ECONNREFUSED).*/)?.[0]);
stopAll();
if (!failed) rmSync(dir, { recursive: true, force: true });
else console.log(`\nThe data folder is kept: ${dir}`);
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
