/**
 * "Fractionals to invite", once a month (lib/inviteMonthly.ts, lib/inviteMonthlyCore.ts, lib/growMail.ts monthlyInviteEmail):
 *
 *   npx tsx scripts/test-invite-monthly.mts      exits 1 on any failure
 *
 * A made-up seed and state in a temporary folder, every person and address made up, and every email caught by a fake mailer on
 * 127.0.0.1. SHOTS=<folder> also keeps the emails' HTML there, for pictures.
 *
 *  1. When: the third Wednesday across months, years and time zones, its hours, the Thursday and Friday after.
 *  2. The words: a role in Merlin's own words, never as typed; the headline, singular; every version of the email.
 *  3. Who is listed: every exclusion, the reasons and their order, 3 at most and the rest counted, the true number.
 *  4. Who is named: from an uploaded file, Merlin's public record, or the member's own saved Google contacts (owner, Dec 22,
 *     2026) while Google is connected, to that member alone and never after disconnecting, asked again right before it goes;
 *     nobody known only from a calendar, a Gmail header or an assistant; no address, no LinkedIn and no source in the subject,
 *     the preheader, the HTML, the text or the headers; not in the logs, Slack or the connector; California; a locked company.
 *  5. Off by default; who gets none; empty means no email.
 *  6. Once a month: two runs at once, the process killed with the email at the mailer, a refusal, no answer.
 *  7. The cap of 3 in 7 days, tried again on the Thursday and the Friday, then skipped.
 *  8. The next month brings others, and nobody is shown a third time without an invite.
 *  9. The button: the invite screen, the same people first and none ticked; what came from it, counted.
 * 10. One tap stops it; the switch in Settings.
 * 11. The admin's own test and the dry run.
 */
import { everyone, joinedWith18 } from "./policyOn.mts";
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const BASE = "https://post.example.com";
const DAY = 86_400_000;
/** The third Wednesday of January 2027, 14:00 UTC. */
const WED = Date.parse("2027-01-20T14:00:00Z");
const FEB = Date.parse("2027-02-17T14:00:00Z");
const MAR = Date.parse("2027-03-17T14:00:00Z");
const APR = Date.parse("2027-04-21T14:00:00Z");

/* ---------- a child: one run against a data folder ---------- */
if (process.env.MONTHLY_CHILD) {
  const t = await import("../lib/table.ts");
  const I = await import("../lib/inviteMonthly.ts");
  const n = await I.monthlyInvites(BASE, Number(process.env.MONTHLY_CHILD));
  await t.saved();
  process.stdout.write(`OUT ${n}\n`, () => process.exit(0));
  await new Promise(() => {});
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

/* ---------- the mailer ---------- */
type Mail = { to: string; subject: string; text: string; html: string; headers: Any; key: string; raw: string };
const mails: Mail[] = [];
let on: (res: ServerResponse) => boolean = () => false;
const mailer = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const b = JSON.parse(raw);
  mails.push({ to: b.to[0], subject: b.subject, text: b.text, html: b.html, headers: b.headers ?? {}, key: String(req.headers["idempotency-key"] ?? ""), raw });
  if (on(res)) return;
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ id: "x" }));
});
await new Promise<void>((r) => mailer.listen(0, "127.0.0.1", () => r()));
const MAILER = `http://127.0.0.1:${(mailer.address() as AddressInfo).port}/mail`;

/** What the server says in its log, kept to check no name reaches it. */
let said = "";
for (const k of ["log", "error", "warn"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map(String).join(" ");
    if (!/^(PASS|FAIL|\n)/.test(line)) said += `${line}\n`;
    was(...a);
  };
}

/* ---------- the made-up world ---------- */
const DIR = mkdtempSync(path.join(tmpdir(), "rn-monthly-"));
const FIRM = "outside-mail.co";
const mailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${FIRM}`;
const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "-");
const member = (id: string, name: string, title = "Fractional CRO") => ({ id: `mem_${id}`, name, email: `${id}@merlin-people.co`, title, token: `tok-${id}` });
const members = [
  member("ivy", "Ivy Marlow"), member("goo", "Gus Onlygoogle"), member("one", "Ola Oneperson"), member("lock", "Lou Lockedout"), member("ann", "Ann Onmerlin"),
  member("off", "Otto Optout"), member("peer", "Pia Peersoff"), member("hid", "Hana Hidden"), member("tst", "Test Person"), member("shut", "Cy Closed"),
  member("cap", "Cap Counter"), member("none", "Nia Nobody"), member("adm", "Ada Adminson"), member("many", "Mel Manyknown"), member("asst", "Asa Assistant"), member("gone", "Gia Goneaway"),
];
const co = (id: string, name: string, x: Any = {}) => ({ id, fields: { name, website: `${slug(name)}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, Texas, United States", ...x } });
const companies = [co("c_target", "Halden Robotics"), co("c_pipe", "Fernwick Health"), co("c_seat", "Quillon Labs"), co("c_secret", "Zephyrine Secrets"), co("c_ca", "Sunside Pacific", { hq: "San Diego, California, United States" })];
/** Fractionals on Merlin's public record who aren't members, by their profile link. */
const holders: [string, string, string, string, Any?][] = [
  ["e_target", "c_target", "Marco Silvano", "Fractional COO"],
  ["e_pipe", "c_pipe", "Petra Pipewell", "Fractional CFO"],
  ["e_seat", "c_seat", "Sella Seatholm", "Fractional CMO"],
  ["e_secret", "c_secret", "Loki Lockhart", "Fractional CRO"],
  ["e_ca", "c_seat", "Cali Hiddenname", "Fractional CRO", { location: "Los Angeles, California" }],
];
const engagements = holders.map(([id, companyId, operator, role, more]) => ({ id, companyId, verified: false, holderKey: `p_${id}`, fields: { source: "Seat scan", operator, role, function: "Operations", type: "Fractional", start: "2023-01", end: "2024-01", status: "Ended", ...(more?.location ? { operatorLocation: more.location } : {}) } }));
const contacts = holders.map(([id, , name, , more]) => ({ id: `p_starter_${id}`, engagementId: id, fields: { name, title: "Seat holder", relationship: "Seat holder", linkedin: `https://www.linkedin.com/in/${slug(name)}`, email: mailOf(name), ...(more ?? {}) } }));
writeFileSync(path.join(DIR, "intel-seed.json"), JSON.stringify({ builtAt: "2026-01-01T00:00:00.000Z", members, companies, engagements, contacts }));

const at = "2026-10-01T00:00:00.000Z";
/** A row of the member's connections file. */
const li = (name: string, p?: string, x: Any = {}) => ({ f: name.split(" ")[0], l: name.split(" ").slice(1).join(" "), u: slug(name), ...(p ? { p } : {}), e: mailOf(name), ...x });
const file = (...rows: Any[]) => ({ linkedin: { at, skipped: 0, rows } });
/** Someone in the member's Google contacts. */
const goo = (name: string, title: string, x: Any = {}) => ({ key: mailOf(name), email: mailOf(name), name, title, saved: true, src: ["contacts"], ...x });
const CONTACTS = "https://www.googleapis.com/auth/contacts.readonly";
/** Yes to "Can Merlin's emails name people you know?", on the connection of `at` (lib/policy/names.ts). */
const YES = { ok: true, at: "2027-01-05T15:00:00.000Z", v: "1.8", link: at };
const google = (...loose: Any[]) => ({ google: { token: "sealed", email: "own@merlin-people.co", scopes: [CONTACTS], connectedAt: at }, con: { at, companies: {}, unmatched: loose.length, real: loose.length, loose } });
/** People the member's own assistant saved: never named in an email. */
const aided = [["Aldo Sagebrook", "Fractional CFO"], ["Anso Sagebrook", "Fractional CFO"], ["Wade Wistful", "Interim CTO"], ["Vera Vandal", "Fractional VP Sales"], ["Xena Xyloph", "Fractional CMO"], ["Xio Tarnish", "Fractional CRO"], ["Yul Umbra", "Fractional RevOps"]].map(([name, title]) => ({ name, title, email: mailOf(name) }));
const manyNames = ["Abel Ashdown", "Bea Birchall", "Cato Coldwell", "Dora Dunmore", "Evan Elmsley", "Faye Farrow", "Gil Garnet", "Hope Harwick"];
const state0: Any = {
  ledger: [], values: {}, unlocks: { "c_target.identity": ["mem_ivy"], "c_pipe.identity": ["mem_ivy"], "c_seat.identity": ["mem_ivy"] },
  seen: Object.fromEntries(members.map((m) => [m.id, at])),
  profiles: {
    ...Object.fromEntries(members.map((m) => [m.id, { onboarded: true, title: "Fractional CRO", function: "Sales" }])),
    mem_ivy: { onboarded: true, title: "Fractional CRO", function: "Sales", icp: { industries: ["Health Care"] } },
    mem_off: { onboarded: true, inviteMonthlyOff: true }, mem_peer: { onboarded: true, peerEmailOff: true }, mem_hid: { onboarded: true, nameHidden: true },
  },
  follows: { mem_ivy: ["c_target"] },
  pipeline: { mem_ivy: { entries: [{ id: "pl1", companyId: "c_pipe", stage: "target", at, dates: {} }] } },
  closures: { mem_shut: { at } },
  paths: {
    mem_ivy: file(
      li("Marco Silvano"), li("Petra Pipewell"), li("Sella Seatholm"), li("Owen Buyerly", "Fractional CFO for Healthcare companies"), li("Finn Functionly", "Fractional RevOps"),
      // Never in it: a member, California (by the record), abroad, opted out, a test account, invited lately, an open invite, a plain title, an advisor.
      { ...li("Ann Onmerlin", "Fractional CRO"), e: "ann@merlin-people.co" }, li("Cali Hiddenname"), li("Bram Abroadman", "Fractional CFO", { e: "bram@far-away.co.uk" }), li("Nora Nomail", "Fractional CFO"),
      li("Test Account", "Fractional CFO"), li("Iris Invited", "Fractional CFO"), li("Opal Openinvite", "Fractional CFO"), li("Paul Plainjob", "CFO"), li("Avery Advisorly", "Board Advisor"), li("Cody Copied", "Fractional CFO"), li("Peg Peerasked", "Fractional CFO"),
      { f: "Nole", l: "Noway", p: "Fractional CFO" }, li("Stu Stoppedclaim", "Fractional CFO"),
    ),
    mem_one: file(li("Solo Persona", "Fractional Head of People")),
    mem_lock: file(li("Loki Lockhart"), li("Marco Silvano")),
    mem_off: file(li("Finn Functionly", "Fractional RevOps")), mem_peer: file(li("Finn Functionly", "Fractional RevOps")), mem_hid: file(li("Finn Functionly", "Fractional RevOps")),
    mem_tst: file(li("Finn Functionly", "Fractional RevOps")), mem_shut: file(li("Finn Functionly", "Fractional RevOps")), mem_cap: file(li("Finn Functionly", "Fractional RevOps")),
    mem_none: file(li("Paul Plainjob", "CFO")),
    mem_adm: file(li("Finn Functionly", "Fractional RevOps"), li("Solo Persona", "Fractional Head of People")),
    mem_many: file(...manyNames.map((n, i) => li(n, i % 2 ? "Fractional CMO" : "Interim COO"))),
  },
  network: {
    mem_ivy: google(goo("Greta Googleton", "Fractional CTO"), goo("Hugo Hushborn", "Interim CFO", { org: "Northbeam Advisory" })),
    mem_gone: { ...google(goo("Rhea Revoked", "Fractional CFO"), goo("Omar Offline", "Fractional CMO")), google: { token: "sealed", email: "own@merlin-people.co", scopes: [CONTACTS], connectedAt: at, status: "reconnect", goneAt: at } },
    mem_asst: { ...google(), claude: { at, companies: {}, unmatched: 0, real: 0, saves: [], named: [], fractionals: aided } },
    mem_goo: google(goo("Aldo Zephyr", "Fractional CFO at LinkedIn alumni", { org: "Zephyrine Secrets" }), goo("Anso Yarrow", "Fractional CFO", { org: "Yarrow Finance" }), goo("Bibi Offbook", "Fractional CFO", { saved: false }), goo("Xena Xylo", "Fractional CMO"), goo("Wade Wistful", "Interim CTO"), goo("Vera Vandal", "Fractional VP Sales"), goo("Yul Umber", "Fractional RevOps"), goo("Xio Tarn", "Fractional CRO")),
  },
};
writeFileSync(path.join(DIR, "intel.json"), JSON.stringify(state0));
const env: Record<string, string> = {
  RN_INTEL_SEED: path.join(DIR, "intel-seed.json"), RN_ID_SECRET: "monthly-made-up", RN_PUBLIC_URL: BASE, RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_STARTER_CREDITS: "25",
  RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: MAILER, RN_GOOGLE: "1", RN_ADMIN_EMAILS: "adm@merlin-people.co",
};
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) delete process.env[k];
Object.assign(process.env, env, { RN_DATA_DIR: DIR });

/** A run in a process of its own, on its own copy of the world. Null when it was killed. */
const child = (dir: string, nowMs: number, kill = false) =>
  new Promise<number | null>((resolve) => {
    let out = "";
    const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-invite-monthly.mts")], { cwd: ROOT, env: { ...process.env, RN_DATA_DIR: dir, RN_INVITE_MONTHLY: "1", MONTHLY_CHILD: String(nowMs) }, stdio: ["ignore", "pipe", "inherit"] });
    if (kill) on = () => (c.kill("SIGKILL"), true);
    c.stdout!.on("data", (d) => (out += d));
    c.on("close", (_c, sig) => ((on = () => false), resolve(sig ? null : Number(/OUT (\d+)/.exec(out)?.[1] ?? NaN))));
  });

async function main() {
  const C = await import("../lib/inviteMonthlyCore.ts");
  const M = await import("../lib/growMail.ts");
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const I = await import("../lib/inviteMonthly.ts");
  const { emailLanding } = await import("../lib/emailIn.ts");
  const T = t.tableInternals;
  const mutate = (f: (s: Any) => void) => T.mutate((s) => void f(s as Any));
  const grow = async () => (await t.loadState()).grow as Any;
  const to = (id: string) => mails.filter((m) => m.to === `${id}@merlin-people.co`);
  const pre = (m: Mail) => /<div style="display:none[^>]*>([^&]*(?:&#39;[^&]*)*)/.exec(m.html)?.[1] ?? "";
  const hrefOf = (m: Mail, words: string) => (new RegExp(`href="([^"]+)"[^>]*>${words}<`).exec(m.html)?.[1] ?? "").replace(/&amp;/g, "&");
  const pathOf = (href: string) => new URL(href).searchParams.get("to") ?? "";
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  /* ---------- 1. when ---------- */
  console.log("\n1. The third Wednesday");
  {
    const bad: string[] = [];
    for (let y = 2026; y <= 2032; y++)
      for (let mo = 1; mo <= 12; mo++) {
        const days = Array.from({ length: 31 }, (_, i) => new Date(Date.UTC(y, mo - 1, i + 1))).filter((d) => d.getUTCMonth() === mo - 1 && d.getUTCDay() === 3);
        if (days[2].getUTCDate() !== C.thirdWednesday(y, mo)) bad.push(`${y}-${mo}`);
      }
    check("right in every month from 2026 to 2032", !bad.length, bad);
    check("a month that starts on a Wednesday (the 15th) and one that starts on a Thursday (the 21st)", C.thirdWednesday(2026, 7) === 15 && C.thirdWednesday(2026, 10) === 21 && C.thirdWednesday(2027, 1) === 20 && C.thirdWednesday(2028, 2) === 16);
    const due = (iso: string) => C.monthlyDue(Date.parse(iso));
    check("from 13:00 UTC, the hour the morning emails go, and never after 18:00", due("2027-01-20T12:59:59Z") === null && due("2027-01-20T13:00:00Z") === "2027-01" && due("2027-01-20T17:59:59Z") === "2027-01" && due("2027-01-20T18:00:00Z") === null && C.MONTHLY_FROM_UTC === (await import("../lib/notify/events.ts")).MORNING_HOUR_UTC);
    check("the Thursday and Friday after it, then never", due("2027-01-21T14:00:00Z") === "2027-01" && due("2027-01-22T14:00:00Z") === "2027-01" && [19, 23, 24, 27, 13].every((d) => due(`2027-01-${d}T14:00:00Z`) === null));
    check("over a year's end", due("2026-12-16T14:00:00Z") === "2026-12" && due("2027-01-20T14:00:00Z") === "2027-01");
    const zones = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "Europe/London", "UTC"];
    const off: string[] = [];
    for (let mo = 1; mo <= 12; mo++) for (const h of [13, 17]) for (const z of zones) {
      const p = new Intl.DateTimeFormat("en-US", { timeZone: z, weekday: "short", day: "numeric" }).format(new Date(Date.UTC(2027, mo - 1, C.thirdWednesday(2027, mo), h, 59)));
      if (!/Wed/.test(p) || !p.includes(String(C.thirdWednesday(2027, mo)))) off.push(`${z} ${mo}`);
    }
    check("it is the third Wednesday where the member is: every US time zone, all year, summer time included", !off.length, off);
    const hourIn = (iso: string, z: string) => Number(new Intl.DateTimeFormat("en-US", { timeZone: z, hour: "numeric", hourCycle: "h23" }).format(new Date(iso)));
    check("8 AM Eastern in winter, 9 AM in summer", hourIn("2027-01-20T13:00:00Z", "America/New_York") === 8 && hourIn("2027-07-21T13:00:00Z", "America/New_York") === 9);
  }

  /* ---------- 2. the words ---------- */
  console.log("\n2. The words");
  {
    const say = (x: string, fn?: string) => C.roleWords(C.roleOf(x, fn));
    const roles: [string, string][] = [["Fractional CFO", "Fractional CFO"], ["Interim Chief Marketing Officer", "Interim CMO"], ["vCISO for startups", "Fractional CISO"], ["Fractional VP of Sales", "Fractional VP Sales"], ["Fractional Head of People", "Fractional Head of People"], ["Fractional RevOps", "Fractional RevOps leader"], ["Fractional", "Fractional"], ["Outsourced CFO at Someone Private LLC", "Fractional CFO"]];
    check("a role in Merlin's own words", roles.every(([a, b]) => say(a) === b), roles.map(([a]) => say(a)));
    check("a typed title never gets through: no name, address or site", !/pat|@|linkedin|\d/i.test(say("Fractional CFO | Pat Lee | pat@x.co | linkedin.com/in/pat | 555 0100")) && say("Fractional CFO | Pat Lee") === "Fractional CFO");
    check("someone not named, one and several", C.unnamedWords(C.roleOf("Fractional CFO")) === "A fractional CFO in your contacts" && C.unnamedWords(C.roleOf("Fractional CFO"), 2) === "2 fractional CFOs in your contacts" && C.unnamedWords(C.roleOf("Interim COO")) === "An interim COO in your contacts" && C.unnamedWords(C.roleOf("Fractional Head of People"), 2) === "2 fractional Heads of People in your contacts" && C.unnamedWords(C.roleOf("Fractional")) === "A fractional in your contacts" && C.unnamedWords(C.roleOf("Fractional"), 3) === "3 fractionals in your contacts");
    check("the same buyers: only when their title says who it is for", C.buyersIn("Fractional CFO for Healthcare companies", ["Health Care"]) === "Health Care" && C.buyersIn("Fractional CFO, Healthcare", ["Healthcare"]) === null && C.buyersIn("Fractional CFO for SaaS", ["Healthcare"]) === null && C.buyersIn("Fractional CFO, former advisor to Healthcare", ["Healthcare"]) === null);
    check("the headline, and one person", M.monthlyHead(5) === "5 fractionals you know aren't on Merlin yet" && M.monthlyHead(1) === "1 fractional you know isn't on Merlin yet");
  }

  /* ---------- 3, 4. who is listed, who is named ---------- */
  console.log("\n3. Who is listed");
  const key = G.mailKey;
  const seedNow = await t.loadSeed();
  await mutate((s) => {
    const inv = (id: string, name: string, by: string, days: number, x: Any = {}) => ({ id, by, to: key(mailOf(name)), src: "contacts", at: new Date(WED - days * DAY).toISOString(), sent: at, path: "/", ...x });
    s.grow = {
      nameOk: Object.fromEntries(["mem_ivy", "mem_gone", "mem_asst", "mem_goo", "mem_none"].map((id) => [id, YES])),
      cap: {}, pairs: [], noMail: [key(mailOf("Nora Nomail"))], noInvite: [], offer: {}, swept: {}, mapSeen: {},
      invites: [
        inv("i1", "Iris Invited", "mem_ivy", 80, { closed: at }), // 80 days ago, by this member
        inv("i2", "Opal Openinvite", "mem_ann", 2), // another member's, still open
        inv("i3", "Cody Copied", "mem_ivy", 10, { self: true, sent: undefined }), // copied by the member
        inv("i4", "Finn Functionly", "mem_ivy", 100, { closed: at }), // past 90 days: back
      ],
    };
    joinedWith18(s, everyone(seedNow, s)); // everyone here joined with Privacy 1.8, which allows this email
    s.claimPilot = { sends: {}, stopped: [key(mailOf("Stu Stoppedclaim"))] };
    s.peers = { passes: [], teams: [], circles: [], mutes: {}, seen: {}, invites: [{ id: "p1", by: "mem_ivy", companyId: "c_target", intent: "refer", seat: "e_x", nameKey: t.normName("Peg Peerasked"), note: "", at: new Date(WED - 5 * DAY).toISOString(), via: ["copy"] }] };
  });
  const planOf = async (id: string, now = WED) => {
    const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
    return I.planFor(seed, s, T.memberIndex(seed, s).byId.get(id)!, now);
  };
  {
    const p = await planOf("mem_ivy");
    check("the true number: 7 people, 3 listed", p.n === 7 && p.list.length === 3, p.list.map((x) => [x.name, x.tier]));
    check("strongest reason first: a target or the pipeline, then a seat on file", p.list.map((x) => x.tier).join() === "4,4,3" && p.list[2].name === "Sella Seatholm", p.list.map((x) => [x.name, x.tier, x.reason]));
    const all = await Promise.all([p, G.knownInvite("tok-ivy", WED)]);
    const names = JSON.stringify(all[0]);
    for (const [who, why] of [["Ann Onmerlin", "a member"], ["Cali Hiddenname", "in California"], ["Bram Abroadman", "abroad"], ["Nora Nomail", "asked not to be emailed"], ["Stu Stoppedclaim", "stopped the claim emails"], ["Test Account", "a test account"], ["Iris Invited", "invited by this member 80 days ago"], ["Opal Openinvite", "holding an open invite"], ["Cody Copied", "invited by a copied note"], ["Peg Peerasked", "asked another way"], ["Paul Plainjob", "not a fractional"], ["Avery Advisorly", "only an advisor"], ["Nole Noway", "no way to reach them"]])
      check(`never someone who is ${why}`, !names.includes(who));
    // Each exclusion on its own, so the count above isn't what hides them.
    const alone = async (row: Any) => {
      await mutate((s) => void (s.paths.mem_none = file(row)));
      return (await planOf("mem_none")).n;
    };
    check("(the same rows without the rule do list)", (await alone(li("Quite Eligible", "Fractional CFO"))) === 1 && (await alone(li("Nora Nomail", "Fractional CFO"))) === 0 && (await alone(li("Stu Stoppedclaim", "Fractional CFO"))) === 0 && (await alone(li("Opal Openinvite", "Fractional CFO"))) === 0 && (await alone(li("Avery Advisorly", "Board Advisor"))) === 0 && (await alone({ f: "Nole", l: "Noway", p: "Fractional CFO" })) === 0 && (await alone(li("Cali Hiddenname"))) === 0 && (await alone(li("Iris Invited", "Fractional CFO"))) === 0);
    await mutate((s) => void (s.names = { claims: [], verified: {}, removed: { e_seat: { at, by: "self" } } }));
    check("someone whose name was taken off Merlin's record is left out", !(await planOf("mem_ivy")).list.some((x) => x.name === "Sella Seatholm") && (await alone(li("Sella Seatholm"))) === 0);
    await mutate((s) => (delete s.names, void (s.paths.mem_none = file(li("Paul Plainjob", "CFO")))));
  }

  console.log("\n5. Off by default, and who gets none");
  {
    check("RN_INVITE_MONTHLY unset: nothing goes", (await I.monthlyInvites(BASE, WED)) === 0 && !mails.length && !C.monthlyOn({}) && !C.monthlyOn({ RN_INVITE_MONTHLY: "0" }));
    const s0 = await t.loadState();
    await G.growTick(WED, BASE);
    check("nor from the scheduler's look", !mails.length && !(await t.loadState()).grow?.monthly, Object.keys(s0));
    check("the example settings leave it off", /^# RN_INVITE_MONTHLY=1$/m.test(read(".env.example")));
    process.env.RN_INVITE_MONTHLY = "1";
    check("on, but not its day or its hour: nothing", (await I.monthlyInvites(BASE, WED - DAY)) === 0 && (await I.monthlyInvites(BASE, WED + 6 * 3600_000)) === 0 && !mails.length);
  }
  // Kept for the killed run below: the world before anything went.
  await t.saved();
  const COPY = path.join(DIR, "copy");
  mkdirSync(COPY);
  cpSync(path.join(DIR, "intel.json"), path.join(COPY, "intel.json"));
  await mutate((s) => void (s.grow.cap.mem_cap = [1, 2, 3].map((h) => new Date(WED - h * 3600_000).toISOString())));
  {
    {
      const was = structuredClone((await grow()).agreed);
      await mutate((s) => void (s.grow.agreed = Object.fromEntries(Object.entries(was as Any).map(([id, a]) => [id, { ...(a as Any), how: "switch" }]))));
      check("everyone from before Privacy 1.8, names on in their pods or not: nothing goes, and no month is marked", (await I.monthlyInvites(BASE, WED)) === 0 && !mails.length && !Object.keys((await grow()).monthly ?? {}).length);
      check("and Settings has no switch for it", (await t.buildView("tok-ivy")).me?.inviteMonthly === undefined);
      await mutate((s) => void (s.grow.agreed = was));
    }
    const both = await Promise.all([I.monthlyInvites(BASE, WED), I.monthlyInvites(BASE, WED)]);
    const got = mails.map((m) => m.to.split("@")[0]).sort().join();
    check("7 members with someone to invite get one each, two runs at once", sum(both) === 7 && got === "adm,asst,goo,ivy,lock,many,one", { both, got });
    check("none to a member who turned it off, one with all peer emails off, a hidden, test or closed account, or one whose cap is full", ["off", "peer", "hid", "tst", "shut", "cap"].every((x) => !to(x).length));
    check("nobody eligible: no email", !to("none").length && !(await grow()).monthly.mem_none);
    const n = mails.length;
    check("and not again that day, the next day or the day after", (await I.monthlyInvites(BASE, WED + 3600_000)) === 0 && (await I.monthlyInvites(BASE, WED + DAY)) === 0 && (await I.monthlyInvites(BASE, WED + 2 * DAY)) === 0 && mails.length === n);
  }

  console.log("\n4. Who is named");
  const [ivy] = to("ivy");
  const [gus] = to("goo");
  const [ola] = to("one");
  const [lou] = to("lock");
  const [asa] = to("asst");
  {
    check("the subject is the headline, with the true number", ivy.subject === "7 fractionals you know aren't on Merlin yet" && ivy.html.includes("7 fractionals you know aren&#39;t on Merlin yet</h1>") && ivy.text.startsWith(ivy.subject), ivy.subject);
    for (const w of ["Held a seat at Halden Robotics", "Held a seat at Fernwick Health", "Held a seat at Quillon Labs", "and 4 more"])
      check(`it reads: ${w}`, ivy.html.includes(w) && ivy.text.includes(w), ivy.text);
    check("under them: the button, then one line of why and the stop link, nothing that explains (owner, Dec 22, 2026)", /and 4 more\n\nPick who to invite: \S+\n\n--\nYou get this once a month\. Only you see your contacts\.\n/.test(ivy.text) && mails.every((m) => !/The button opens|Nothing is sent from|adds their seats/.test(m.raw)), ivy.text);
    check("each reason is short: 6 words, a company's or a function's own name aside", mails.every((m) => [...m.text.matchAll(/^- [^,\n]+, (.+)$/gm)].every((x) => x[1].split(" ").length <= 7)), mails.flatMap((m) => [...m.text.matchAll(/^- [^,\n]+, (.+)$/gm)].map((x) => x[1])));
    check("the same buyers, said when that is the best reason", (await planOf("mem_one")).list.length === 1 && I.lineOf({ reason: "Works with Healthcare companies too" } as never) === "Works with Healthcare companies too");
    check("the preheader: the first one's reason", /^(Marco Silvano held a seat at Halden Robotics|Petra Pipewell held a seat at Fernwick Health)\.$/.test(pre(ivy)), pre(ivy));
    check("a member who connected Google: their own saved contacts by name, with the role, the company and the reason", gus.subject === "8 fractionals you know aren't on Merlin yet" && ["Aldo Zephyr", "Fractional CFO at Yarrow Finance", "Anso Yarrow", "and 5 more"].every((w) => gus.html.includes(w) && gus.text.includes(w)), gus.text);
    check("a contact's company that is locked to them on Merlin is left out", !mails.some((m) => m.to !== "ivy@merlin-people.co" && m.raw.includes("Zephyrine")));
    check("someone Google only keeps as an other contact (emailed, never saved) is never named", !mails.some((m) => m.raw.includes("Offbook")));
    check("Google removed: their yes went with it, so nothing from it is in an email, and with nothing left there is none", !to("gone").length && !mails.some((m) => /Rhea|Revoked|Omar|Offline/.test(m.raw)), to("gone").map((m) => m.text));
    check("known only to their own assistant: nobody named, described and counted, the button there", asa.subject === "7 fractionals you know aren't on Merlin yet" && ["2 fractional CFOs in your contacts", "A fractional VP Sales in your contacts", "and 4 more"].every((w) => asa.html.includes(w) && asa.text.includes(w)) && hrefOf(asa, "Pick who to invite").includes("/api/go?"), asa.text);
    check("one person: singular throughout", ola.subject === "1 fractional you know isn't on Merlin yet" && ola.text.includes("- Solo Persona, Fractional Head of People") && !/^ +and \d+ more/m.test(ola.text), ola.text);
    const owners: [string, string[]][] = [["goo", state0.network.mem_goo.con.loose], ["ivy", state0.network.mem_ivy.con.loose]].map(([id, l]) => [`${id}@merlin-people.co`, (l as Any[]).map((p) => p.name)]);
    const leaks = mails.flatMap((m) => owners.filter(([to]) => to !== m.to).flatMap(([, ns]) => ns.filter((n) => m.raw.includes(n))));
    const hidden = [...aided.flatMap((p) => p.name.split(" ")).filter((n) => asa.raw.includes(n)), ...mails.filter((m) => m !== gus).flatMap((m) => aided.map((p) => p.name).filter((n) => m.raw.includes(n)))];
    check("a Google contact is named to their own member and to nobody else", !leaks.length, leaks);
    check("no name from a calendar, a Gmail header or an assistant, in any part of any email", !hidden.length, hidden);
    const kept = JSON.stringify([(await grow()).monthly, (await t.loadState()).alertLog, (await t.loadState()).inbox]);
    check("no name in what is kept, the bell, the alert log or the server's log", !owners.some(([, ns]) => ns.some((n) => kept.includes(n) || said.includes(n))) && !said.includes(FIRM), said.slice(-300));
    const mcp = (n: string) => read(n);
    check("the code that makes Slack posts, webhooks and the connector never reads this email's people", ["lib/notify/index.ts", "lib/notify/format.ts", "lib/notify/events.ts", "lib/mcp/server.ts"].every((f) => !/inviteMonthly|\.saved\b.*contact/.test(mcp(f))) && !/deliver\(|notify|webhook/i.test(read("lib/inviteMonthly.ts").replace(/\/\*[\s\S]*?\*\//g, "")));
    const own = members.map((m) => m.email);
    const strip = (x: string) => own.reduce((a, b) => a.split(b).join(""), x);
    check("no email address in any of them", mails.every((m) => ![m.subject, m.text, m.html, JSON.stringify(m.headers), m.key].some((x) => /@[a-z0-9-]+\.[a-z]/i.test(x.replace(/@media|@[23]x\.png/g, "")))) && mails.every((m) => !strip(m.raw.replace("post@example.com", "")).includes(FIRM)));
    check("no source named: no LinkedIn, Google, Gmail, Calendar, Granola, Claude or ChatGPT", mails.every((m) => !/linked ?in|google|gmail|calendar|granola|claude|chatgpt/i.test(m.raw)));
    check("no em dash, no she or he, no she/he words", mails.every((m) => !/[—–]/.test(m.subject + m.text) && !/\b(he|she|his|her|him)\b/i.test(m.text)));
    check("no Californian, by name or otherwise", mails.every((m) => !m.raw.includes("Cali") && !m.raw.includes("Hiddenname")));
    check("a company locked to a Free member is never named", !lou.raw.includes("Zephyrine") && !lou.raw.includes("Halden") && /, Held a fractional \w+ seat$/m.test(lou.text), lou.text);
    // On Pro the same company is open: named.
    await mutate((s) => void ((s.unlocks["c_secret.identity"] ??= []).push("mem_lock")));
    check("once it is open to them, it is named", (await planOf("mem_lock")).list.some((x) => x.reason === "Held a seat at Zephyrine Secrets"));
    // Disconnected between the email being made and it going: no name from Google goes out.
    {
      const goo = async () => { const s = await t.loadState(); const seed = await t.loadSeed(); return I.planFor(seed, s, T.memberIndex(seed, s).byId.get("mem_goo")!, WED); };
      const before = (await goo()).list.filter((x) => x.google).length;
      await mutate((s) => (delete s.grow.monthly.mem_goo, void delete s.grow.cap.mem_goo));
      const n = mails.length;
      const make = I.mailFor;
      check("(their list is named while Google is connected)", before > 0 && typeof make === "function");
      // The disconnect lands while the run is under way: queued before the run's own change, so it is what the run finds.
      const run = I.monthlyInvites(BASE, WED + DAY);
      await mutate((s) => void (s.network.mem_goo.google.status = "reconnect"));
      await run;
      const late = mails.slice(n);
      check("disconnected while the email was being made: nothing from Google goes out", late.every((m) => !/Aldo|Zephyr|Anso|Yarrow|Xena|Xylo/.test(m.raw)), late.map((m) => m.text));
      await I.monthlyInvites(BASE, WED + 2 * DAY);
      const last = to("goo").at(-1)!;
      check("nor on the next look: no email this month, nothing from Google described or counted", mails.length === n, last?.text);
      check("asked twice: when it is kept, and right before it goes", /still: \(sd: Seed, d: State\) => mayNameGoogle\(sd, d, id\)/.test(read("lib/inviteMonthly.ts")) && /if \(o\.still && !o\.still\(seed, d\)\) return "no"/.test(read("lib/cadence/send.ts")) && /const ok = !o\.still \|\| o\.still\(await loadSeed\(\), await loadState\(\)\)/.test(read("lib/cadence/send.ts")));
      await mutate((s) => void (s.members.push({ id: "mem_raw", name: "Rory Rawmail", email: "rory@merlin-people.co", token: "tok-raw", at }), (s.network.mem_raw = google({ ...state0.network.mem_goo.con.loose[1] }))));
      check("never to an address nobody proved: described there", (await planOf("mem_raw")).list.every((x) => x.name === null) && (await planOf("mem_raw")).n === 1);
      await mutate((s) => void ((s.members = s.members.filter((m: Any) => m.id !== "mem_raw")), delete s.network.mem_raw));
      mails.splice(n);
    }
    // Google has a title for someone whose file row has only a name: not named.
    await mutate((s) => ((s.paths.mem_none = file(li("Hal Halfknown"))), void (s.network.mem_none = google(goo("Hal Halfknown", "Fractional CFO")))));
    const half = await planOf("mem_none");
    check("in the file by name, and Google says they are a fractional: named by the contact", half.n === 1 && half.list[0].name === "Hal Halfknown" && half.list[0].google === true, half);
    await mutate((s) => void (delete s.network.mem_none, (s.paths.mem_none = file())));
    check("the same look as every Merlin email: the wordmark bar, one lime button, dark mode, 600 wide", /class="cb-gut cb-bar"/.test(ivy.html) && (ivy.html.match(/class="cb-cta"/g) ?? []).length === 1 && /prefers-color-scheme:dark/.test(ivy.html) && /max-width:600px/.test(ivy.html) && !/<img/.test(ivy.html));
    check("the footer", ["You get this once a month. Only you see your contacts.", "Stop this email"].every((w) => ivy.html.includes(w) && ivy.text.includes(w)) && !/settings/i.test(ivy.text));
    check("a stop link for the mail app's own button", /^<https:\/\/post\.example\.com\/api\/table\/unsubscribe\?m=[^>]+&r=toinvite>$/.test(ivy.headers["List-Unsubscribe"]) && ivy.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click");
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS, { recursive: true });
      for (const [n, m] of [["named", ivy], ["google", gus], ["described", asa], ["one-person", ola], ["locked", lou]] as const) writeFileSync(path.join(process.env.SHOTS, `${n}.html`), m.html);
    }
  }

  /* ---------- 6. once ---------- */
  console.log("\n6. Once a month");
  {
    check("each email carries a key of its own, one for the member and the month, with no id or address in it", new Set(mails.map((m) => m.key)).size === mails.length && mails.every((m) => /^toinvite:[0-9a-f]{24}:2027-01$/.test(m.key)));
    const before = mails.length;
    const dead = await child(COPY, WED, true);
    const mid = mails.slice(before);
    check("(killed while the mailer had the first)", dead === null && mid.length === 1, { dead, n: mid.length });
    const rest = await child(COPY, WED + 3600_000);
    const all = mails.slice(before).map((m) => m.to);
    // The full cap was set after the copy was made: that member gets theirs here.
    check("the next process emails the others, and nobody twice", rest === 7 && all.length === 8 && new Set(all).size === 8, { rest, all });
    check("nor the day after", (await child(COPY, WED + DAY)) === 0 && mails.length === before + 8);
    mails.splice(before);

    const fresh = async (id: string) => mutate((s) => (delete s.grow.monthly[`mem_${id}`], void delete s.grow.cap[`mem_${id}`]));
    await fresh("one");
    on = (res) => (res.writeHead(422), res.end("{}"), true);
    const no = await I.monthlyInvites(BASE, WED);
    on = () => false;
    check("refused by the mailer: not sent, not tried again that day, and its place under the cap given back", no === 0 && (await I.monthlyInvites(BASE, WED + 3600_000)) === 0 && !(await grow()).cap.mem_one.length && (await grow()).monthly.mem_one[0].s === "again", (await grow()).monthly.mem_one);
    check("it goes the next day, once", (await I.monthlyInvites(BASE, WED + DAY)) === 1 && (await I.monthlyInvites(BASE, WED + 2 * DAY)) === 0);
    await fresh("one");
    on = (res) => (res.destroy(), true);
    const n1 = mails.length;
    await I.monthlyInvites(BASE, WED);
    on = () => false;
    check("no answer from the mailer: it may have gone, so it never goes again", mails.length === n1 + 1 && (await I.monthlyInvites(BASE, WED + DAY)) === 0 && mails.length === n1 + 1);
    await fresh("one");
    await I.monthlyInvites(BASE, WED + DAY);
    check("the month is kept before the email goes, and on the disk", /\{ durable: true \}/.test(read("lib/cadence/send.ts")) && JSON.stringify(JSON.parse(readFileSync(path.join(DIR, "intel.json"), "utf8")).grow.monthly.mem_ivy[0].p) === JSON.stringify((await grow()).monthly.mem_ivy[0].p));
    check("what is kept of who it showed is no name and no address", !/@|Silvano|Marco/.test(JSON.stringify((await grow()).monthly)));
  }

  /* ---------- 7. the cap ---------- */
  console.log("\n7. The cap");
  {
    const cap = (await import("../lib/growCore.ts")).CAP_KINDS as readonly string[];
    check("it counts toward the 3 in 7 days, through the one gate", cap.includes("toinvite") && (await grow()).cap.mem_ivy.length === 1 && /sendCapped\(o\.id, o\.kind/.test(read("lib/cadence/send.ts")) && /return sendOnce\(/.test(read("lib/inviteMonthly.ts")));
    check("full on the Wednesday and the Thursday: nothing, and nothing kept", !to("cap").length && !(await grow()).monthly.mem_cap);
    await mutate((s) => void (s.grow.cap.mem_cap = [new Date(WED + 2 * DAY - 7 * DAY - 1000).toISOString(), new Date(WED - DAY).toISOString(), new Date(WED - DAY).toISOString()]));
    check("a place opens on the Friday: it goes then", (await I.monthlyInvites(BASE, WED + DAY)) === 0 && (await I.monthlyInvites(BASE, WED + 2 * DAY)) === 1 && to("cap").length === 1);
    await mutate((s) => (delete s.grow.monthly.mem_cap, void (s.grow.cap.mem_cap = [1, 2, 3].map(() => new Date(WED + DAY).toISOString()))));
    check("still full on the Friday: the month is skipped", (await I.monthlyInvites(BASE, WED + 2 * DAY)) === 0 && (await I.monthlyInvites(BASE, WED + 9 * DAY)) === 0 && to("cap").length === 1);
  }

  /* ---------- 9. the button ---------- */
  console.log("\n9. The button, and what comes from it");
  {
    const go = new URL(hrefOf(ivy, "Pick who to invite"));
    const land = await emailLanding({ m: go.searchParams.get("m"), x: go.searchParams.get("x"), t: go.searchParams.get("t"), to: go.searchParams.get("to") }, "tok-ivy", WED + DAY);
    const q = new URL(land!, BASE).searchParams;
    check("the button opens the invite screen, signed in, with the people it showed", q.get("invite") === "known" && q.get("pick")!.split(".").length === 3 && q.get("via") === "monthly", land);
    check("the address holds no name and no address", !/@|%40|silvano|marco/i.test(go.href));
    const s0 = (await grow()).monthly.mem_ivy[0];
    const k = (await G.knownInvite("tok-ivy", WED + DAY, { pick: q.get("pick"), monthly: true }))!;
    const listed = ["Marco Silvano", "Petra Pipewell", "Sella Seatholm"];
    check("the same 3 people are first", k.first?.length === 3 && k.people.slice(0, 3).map((p) => p.name).sort().join() === [...listed].sort().join(), k.people.map((p) => p.name));
    const lines = [...ivy.text.matchAll(/^- ([^,]+), (.+)$/gm)].map((x) => [x[1], x[2]]);
    check("in the email's own order, with the very reason the email gave beside each", lines.length === 3 && JSON.stringify(k.people.slice(0, 3).map((p) => [p.name, k.said![p.id]])) === JSON.stringify(lines), { screen: k.people.slice(0, 3).map((p) => [p.name, k.said?.[p.id]]), lines });
    check("a reason that says nothing new is not said", !mails.some((m) => / · In your contacts/.test(m.text)));
    check("everyone else is still there, after them, Google's names too (it is the member's own screen)", k.people.length > 5 && k.people.some((p) => p.name === "Greta Googleton") && k.total === k.people.length);
    check("no address and no file row on the page", !k.people.some((p) => "email" in p || "file" in p || "slug" in p || "key" in p) && !JSON.stringify(k).includes(FIRM));
    check("the button counts once", !s0.opened && !!(await grow()).monthly.mem_ivy[0].opened && C.monthlyHealth(await grow()).opened === 1);
    const ik = read("app/post/ui3/InviteKnown.tsx");
    check("nobody is ticked for them: the member picks", /if \(mail\) return;/.test(ik) && /loadKnownInvite\(mail \?\? \{\}\)/.test(ik) && /takeOpenedGrow\("pick"\)/.test(ik));
    // Someone's address arrives later: the same person is still found by the email's link.
    await mutate((s) => void (s.paths.mem_none = file({ ...li("Nadia Noaddress", "Fractional CFO"), e: undefined })));
    const was = (await planOf("mem_none")).list[0].id;
    await mutate((s) => void (s.paths.mem_none = file(li("Nadia Noaddress", "Fractional CFO"))));
    const now = (await G.knownInvite("tok-none", WED, { pick: was }))!;
    check("a person whose address arrives after the email is still first", now.first?.length === 1 && now.people[0].id !== was, now.first);
    await mutate((s) => void (s.paths.mem_none = file()));

    // Invites from it.
    const realNow = Date.now;
    Date.now = () => WED + DAY;
    const n0 = mails.length;
    const finn = k.people.find((p) => p.name === "Finn Functionly")!.id;
    const owen = k.people.find((p) => p.name === "Owen Buyerly")!.id;
    await G.performGrow("tok-ivy", { type: "grow.inviteMany", ids: [finn], monthly: true }, BASE);
    await G.performGrow("tok-ivy", { type: "grow.inviteMany", ids: [owen] }, BASE);
    const h = C.monthlyHealth(await grow());
    check("an invite sent from it is counted, one sent another day from the screen is not", h.invites === 1 && mails.length === n0 + 2, h);
    await G.performGrow("tok-one", { type: "grow.inviteMany", ids: [(await G.knownInvite("tok-one", WED))!.people[0].id], monthly: true }, BASE);
    check("nor one that says so when the button was never opened", C.monthlyHealth(await grow()).invites === 1);
    await mutate((s) => void s.members.push({ id: "mem_finn", name: "Finn Functionly", email: mailOf("Finn Functionly"), token: "tok-finn", at: new Date(WED + DAY + 1000).toISOString() }));
    Date.now = () => WED + DAY + 3600_000;
    delete process.env.RN_INVITE_MONTHLY;
    await G.growTick(Date.now(), BASE);
    process.env.RN_INVITE_MONTHLY = "1";
    Date.now = realNow;
    check("and so is the one who joined from it", C.monthlyHealth(await grow()).joined === 1, C.monthlyHealth(await grow()));
    check("Admin, Growth shows the four counts", ["counts.sent", "counts.opened", "counts.invites", "counts.joined"].every((x) => read("app/post/admin2/MonthlyInvite.tsx").includes(x)) && /MonthlyInviteCard/.test(read("app/post/admin2/Portal.tsx")) && /monthlyHealth\(s\.grow\)/.test(read("lib/health.ts")));
  }

  /* ---------- 8. month to month ---------- */
  console.log("\n8. The months after");
  {
    const listOf = async (id: string) => (await planOf(`mem_${id}`, FEB)).list.map((x) => x.name);
    const jan = to("many")[0];
    const first = manyNames.filter((n) => jan.text.includes(n));
    const feb = await listOf("many");
    check("February brings 3 not shown yet", first.length === 3 && feb.length === 3 && !feb.some((n) => first.includes(n!)), { first, feb });
    await I.monthlyInvites(BASE, FEB);
    const shown = (n: string) => to("many").filter((m) => m.text.includes(n)).length;
    await I.monthlyInvites(BASE, MAR);
    await I.monthlyInvites(BASE, APR);
    await I.monthlyInvites(BASE, Date.parse("2027-05-19T14:00:00Z"));
    await I.monthlyInvites(BASE, Date.parse("2027-06-16T14:00:00Z"));
    await I.monthlyInvites(BASE, Date.parse("2027-07-21T14:00:00Z"));
    check("nobody is shown a third time without an invite", manyNames.every((n) => shown(n) <= 2) && sum(manyNames.map(shown)) === 16, manyNames.map((n) => [n, shown(n)]));
    check("each month's number is the people still to show, and with nobody left there is no email", to("many").map((m) => Number(m.subject.split(" ")[0])).join() === "8,8,8,7,4,1", to("many").map((m) => m.subject));
    // An invite starts the count again, once its 90 days are over.
    const abel = to("many").length;
    await mutate((s) => void s.grow.invites.push({ id: "i9", by: "mem_many", to: key(mailOf(manyNames[0])), src: "contacts", at: new Date(APR + DAY).toISOString(), closed: at, path: "/" }));
    check("invited since: eligible again after 90 days, counted from the invite", (await planOf("mem_many", Date.parse("2027-08-18T14:00:00Z"))).list.map((x) => x.name).join() === manyNames[0] && (await planOf("mem_many", Date.parse("2027-06-16T14:00:00Z"))).n === 0 && abel === 6);
    check("one email a member a month, always", Object.values((await grow()).monthly as Record<string, Any[]>).every((x) => new Set(x.map((y) => y.m)).size === x.length));
  }

  /* ---------- 10. stopping it ---------- */
  console.log("\n10. One tap stops it");
  {
    const R = await import("../app/api/table/unsubscribe/route.ts");
    const { NextRequest } = await import("next/server");
    const url = /<(.+)>/.exec(ola.headers["List-Unsubscribe"])![1];
    const off = async () => !!(await t.loadState()).profiles.mem_one.inviteMonthlyOff;
    const seen = await R.GET(new NextRequest(url));
    const page = await seen.text();
    check("opening the link changes nothing (a mail scanner opens every link): one big button", seen.status === 200 && /Stop Fractionals to invite\?/.test(page) && /Stop this email/.test(page) && !(await off()));
    check("a link that was cut off says so and changes nothing", (await R.POST(new NextRequest(url.replace(/&s=.{4}/, "&s=AAAA"), { method: "POST" }))).status === 400 && !(await off()));
    const other = new URL(url);
    other.searchParams.delete("r");
    check("its signature is no other email's", (await R.POST(new NextRequest(other, { method: "POST" }))).status === 400);
    check("the mail app's one tap turns it off, and this email alone", (await R.POST(new NextRequest(url, { method: "POST", body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }) }))).status === 200 && (await off()) && !(await t.loadState()).profiles.mem_one.peerEmailOff && !(await t.loadState()).profiles.mem_one.digestOff);
    const me = async (id: string) => (await t.buildView(`tok-${id}`)).me!;
    check("Settings shows it off, and turns it on again", (await me("one")).inviteMonthly === false && /You won't get this email any more\./.test((await t.perform("tok-one", { type: "settings", inviteMonthly: false })).message) && /^You'll get this email once a month/.test((await t.perform("tok-one", { type: "settings", inviteMonthly: true })).message) && (await me("one")).inviteMonthly === true);
    const A = await import("../app/post/alerts/model.ts");
    const S = await import("../app/post/settings/model.ts");
    const rowOf = (x: Any) => A.alertGroups({ me: x as never, email: true, digest: true, integ: null, close: null, alerts: null, starters: [], nowMs: WED }).flatMap((g) => g.rows).find((r) => r.id === "toinvite");
    const mine = await me("one");
    const row = rowOf(mine)!;
    check("one switch: Fractionals to invite, once a month", row.name === "Fractionals to invite, once a month" && row.on && row.every.label === "Once a month" && JSON.stringify(S.chipCall(row, "email", false)) === JSON.stringify({ via: "act", action: { type: "settings", inviteMonthly: false } }), row);
    const held = rowOf({ ...mine, peerEmail: false })!;
    check("with all peer emails off it is off too, and says why", !held.on && !held.canSwitch && held.held === "Off with your peer emails");
    delete process.env.RN_INVITE_MONTHLY;
    await mutate((s) => void ((s.profiles.mem_one.goal = "x")));
    check("while Merlin doesn't send it, a member sees no switch; an admin does", (await me("one")).inviteMonthly === undefined && !rowOf(await me("one")) && (await me("adm")).inviteMonthly === true);
  }

  /* ---------- 11. the admin ---------- */
  console.log("\n11. The admin's own test, and the dry run");
  {
    const R = await import("../app/api/admin/invite-monthly/route.ts");
    const { NextRequest } = await import("next/server");
    const ask = (token: string | null, op: string, extra = "") => R.POST(new NextRequest(`${BASE}/api/admin/invite-monthly`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { cookie: `rn_table=${token}${extra}` } : {}) }, body: JSON.stringify({ op }) }));
    const n = mails.length;
    check("admins only, and not while seeing Merlin as a member", (await ask(null, "test")).status === 403 && (await ask("tok-ivy", "test")).status === 403 && (await ask("tok-ivy", "dry")).status === 403 && (await ask("tok-adm", "test", "; rn_as_member=1")).status === 403 && mails.length === n);
    await mutate((s) => void (s.paths.mem_adm = file(li("Quite Eligible", "Fractional CFO"))));
    const was = JSON.stringify([(await grow()).monthly, (await grow()).cap]);
    const r = await ask("tok-adm", "test");
    const mail = mails[n];
    check("with the email off for members, the admin gets their own, at their own address only", r.status === 200 && mails.length === n + 1 && mail.to === "adm@merlin-people.co" && /fractionals? you know/.test(mail.subject) && mail.text.includes("Quite Eligible"), { status: r.status, body: await r.json() });
    check("it marks nothing and counts toward nothing", JSON.stringify([(await grow()).monthly, (await grow()).cap]) === was && !pathOf(hrefOf(mail, "Pick who to invite")).includes("via=monthly"));
    await mutate((s) => void s.members.push({ id: "mem_new", name: "Newt Unproven", email: "newt@merlin-people.co", token: "tok-new", at }));
    process.env.RN_ADMIN_EMAILS = "adm@merlin-people.co,newt@merlin-people.co";
    const un = await ask("tok-new", "test");
    check("never to an address nobody proved", un.status === 400 && mails.length === n + 1, await un.json());
    // The dry run asks about the real month, and what went above was marked for months of 2027: in one of those, everyone "had" theirs.
    await mutate((s) => void (s.grow.monthly = {}));
    const d = await ask("tok-adm", "dry");
    const raw = await d.text();
    const dry = JSON.parse(raw).dry as import("../lib/inviteMonthly.ts").MonthlyDry;
    check("the dry run: counts only, never a name, and nothing sent", d.status === 200 && mails.length === n + 1 && sum(dry.listed) === dry.members && dry.members > 0 && Object.values(dry).flat().every((x) => typeof x === "number") && !/[A-Z]/.test(raw.replace(/"[a-z]+"/gi, "")), raw);
  }
}

try {
  await main();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  mailer.closeAllConnections();
  mailer.close();
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
