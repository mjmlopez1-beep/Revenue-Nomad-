/**
 * Checks of the "Claim your {company} seat" pilot (lib/claimMail.ts, lib/claimPilot.ts, the Starter emails card):
 *
 *  - the template: the subject, from Merlin, the fact with the seat's dates, what claiming gives, one button
 *    "Claim your seat" to the personal claim link, the stop link; no em dash, no "we", no AI or tool words, never
 *    where the record came from, no line opening with a bare "It" or "This";
 *  - who is left out, each rule on its own person: members (by address, a seat they wait to claim), California (the
 *    company's HQ and the person's own place), outside the United States, opted out ("Don't email me again" and
 *    Remove my name), role mailboxes, a client company's domain, anyone this pilot emailed (within 90 days, and
 *    after: one email per person), anyone a member invited in the last 90 days (an older invite doesn't count),
 *    the weekly email cap;
 *  - the daily cap (50 a UTC day), the preview is exactly what is sent, nothing sends without the admin's tap (the
 *    preview sends and keeps nothing, and only the previewed keys can be sent), a second tap sends nobody twice, a
 *    failed send never counts;
 *  - tracking: sent, the claim link opened (first-party, the key must name the link's seat, first open only),
 *    claimed; the admin's counts;
 *  - "Don't email me again" (the page asks first; one tap, or the mail app's one-click POST) and the never-email list;
 *  - the link opens the claim page for the right seat, and the claim path still writes a practice email.
 *
 * Nothing leaves the machine: email goes to a fake fetch, lib/table.ts runs in this process on a made-up seed in a
 * temporary data folder. Every name, company and address here is made up.
 *
 *   npx tsx scripts/test-claim-mail.mts
 */
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const dir = mkdtempSync(path.join(tmpdir(), "rn-claimmail-"));
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (days: number) => new Date(NOW + days * DAY).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const holderKey = (id: string) => `p_${createHmac("sha256", Buffer.from(TEST_KEY, "base64")).update(`person:${id}`).digest("hex").slice(0, 20)}`;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- the made-up world ---------- */

interface P { id: string; name: string; email: string; hq?: string; status?: string; start?: string; end?: string; role?: string; site?: string; place?: string }
const P = (id: string, name: string, email: string, extra: Partial<P> = {}): P => ({ id, name, email, ...extra });
const people: P[] = [
  P("OK1", "Avery Quinlan", "avery@quinlanadvisory.test", { role: "Fractional VP Sales", start: "2025-01", site: "quinlanadvisory.test" }),
  P("OK2", "Bea Marsh", "bea.marsh@gmail.com", { role: "Fractional CMO", status: "Ended", start: "2023-03", end: "2024-11" }),
  P("OLDINV", "Cy Okafor", "cy@okaforgroup.test"),
  P("MEMBER", "Blake Ortez", "blake-cm@example.com"),
  P("PENDING", "Dee Pruitt", "dee@pruittco.test"),
  P("CA", "Eve Castro", "eve@castroadvisory.test", { hq: "San Jose, CA" }),
  P("CAPLACE", "Fay Ruiz", "fay@ruizpartners.test", { place: "Oakland, California" }),
  P("ABROAD", "Gus Lind", "gus@lindco.test", { hq: "London, United Kingdom" }),
  P("NOMAIL", "Hal Noor", "hal@noorco.test"),
  P("ROLE", "Ida Pike", "info@pikeadvisors.test"),
  P("CLI", "Jon Reyes", "jon@reyesclientco.test"),
  P("INVITED", "Kai Moss", "kai@mossco.test"),
  P("PILOT30", "Lia Hart", "lia@hartco.test"),
  P("PILOT200", "Max Penn", "max@pennco.test"),
  P("CAP", "Ned Cole", "ned@coleco.test"),
  P("REMOVED", "Oda Quay", "oda@quayco.test"),
];
const FILLER = Array.from({ length: 60 }, (_, i) => P(`F${i}`, `Filler Person${String.fromCharCode(65 + (i % 26))}${i}`, `filler${i}@fillerfirm${i}.test`, { start: `2024-${String((i % 12) + 1).padStart(2, "0")}` }));
const all = [...people, ...FILLER];
const coId = (p: P) => `c_${p.id}`;
const seatId = (p: P) => `e_${p.id}`;
const companyName = (p: P) => (p.id === "OK1" ? "Alder Robotics" : p.id === "OK2" ? "Bolt Freight" : `Client ${p.id}`);
const companyWebsite = (p: P) => (p.id === "CLI" ? "reyesclientco.test" : `client-${p.id.toLowerCase()}.test`);

const seed = {
  builtAt: iso(-3),
  members: [
    { id: "m_admin", name: "Ada Admin", email: "admin-cm@example.com", title: "Founder", token: "tok-admin-cm" },
    { id: "m_blake", name: "Blake Ortez", email: "blake-cm@example.com", title: "Fractional CMO", token: "tok-blake-cm" },
    { id: "m_sal", name: "Sal Seller", email: "sal-cm@example.com", title: "Fractional VP Sales", token: "tok-sal-cm" },
  ],
  companies: all.map((p) => ({ id: coId(p), fields: { name: companyName(p), website: companyWebsite(p), hq: p.hq ?? "Austin, TX", industry: "Software", employees: "51–200" } })),
  engagements: all.map((p) => ({
    id: seatId(p),
    companyId: coId(p),
    holderKey: holderKey(p.id),
    holderFrom: "public profile",
    fields: { source: "Seat scan", role: p.role ?? "Fractional VP Sales", function: "Sales", type: "Fractional", status: p.status ?? "Active", start: p.start ?? "2024-06", ...(p.end ? { end: p.end } : {}), operator: p.name },
  })),
  contacts: people.filter((p) => p.place).map((p) => ({ id: `p_${p.id}`, companyId: coId(p), engagementId: null, source: "Member", fields: { name: p.name, title: "Advisor", relationship: "Seat holder", location: p.place } })),
  ownSites: Object.fromEntries(people.filter((p) => p.site).map((p) => [holderKey(p.id), { site: p.site, how: "known site" }])),
};
const seedFile = path.join(dir, "intel-seed.json");
writeFileSync(seedFile, JSON.stringify(seed));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: seedFile,
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_ADMIN_EMAILS: "admin-cm@example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_DIGEST: "0",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_STARTER", "FIRECRAWL_API_KEY", "RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_OWNSITES"]) delete process.env[k];

/* Email: a fake fetch catches every send. Nothing else may go out. */
interface Mail { to: string; from: string; subject: string; text: string; html: string; headers?: Record<string, string> }
const mails: Mail[] = [];
let refuseNext = 0;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  if (String(url) !== "https://mail.example.test/emails") throw new Error(`no network in this test: ${String(url)}`);
  const b = JSON.parse(String(init?.body ?? "{}"));
  if (refuseNext > 0) {
    refuseNext--;
    return new Response("{}", { status: 422 });
  }
  mails.push({ to: b.to[0], from: b.from, subject: b.subject, text: b.text, html: b.html, headers: b.headers });
  return new Response(JSON.stringify({ id: `fake-${mails.length}` }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const mailOn = () => Object.assign(process.env, { RESEND_API_KEY: "re_test_not_real", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "https://mail.example.test/emails" });

/* Every log line is kept: no name, email or company may ever be in one. */
const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map(String).join(" ");
    if (!/^(PASS|FAIL) /.test(line) && !line.startsWith("\n")) logged.push(line);
    if (k === "log") orig(...a);
  };
}

const M = await import("../lib/claimMail");
const C = await import("../lib/claimPilot");
const table = await import("../lib/table");
const { tableInternals: T, loadSeed, loadState } = table;
const { mailKey } = await import("../lib/grow");
const types = await import("../lib/starter/types");
const BASE = "https://post.example.com";

/* The starter set found everyone's address; the state around each rule. */
const byId = (id: string) => all.find((p) => p.id === id)!;
const keyOf = (id: string) => C.pilotKey(byId(id).email);
await T.mutate((s) => {
  s.starterSeats = all.map(seatId);
  for (const p of all) s.values[`${types.starterPersonId(seatId(p))}.email`] = { value: p.email, by: types.STARTER_BY, at: iso(-5), status: "live" };
  s.names ??= { claims: [] } as never;
  (s.names as { claims: unknown[] }).claims ??= [];
  (s.names as { claims: unknown[] }).claims.push({ memberId: "m_sal", engagementId: seatId(byId("PENDING")), at: iso(-1), status: "pending" });
  const g = (s.grow ??= { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {} } as never) as { cap: Record<string, string[]>; invites: unknown[]; noMail: string[] };
  g.noMail.push(mailKey(byId("NOMAIL").email));
  g.invites.push({ id: "inv_recent", by: "m_sal", to: mailKey(byId("INVITED").email), src: "one", at: iso(-10), sent: iso(-10), path: "/" });
  g.invites.push({ id: "inv_old", by: "m_sal", to: mailKey(byId("OLDINV").email), src: "one", at: iso(-120), sent: iso(-120), closed: iso(-113), path: "/" });
  g.cap[`e:${mailKey(byId("CAP").email)}`] = [iso(-1), iso(-2), iso(-3)];
  s.claimPilot = {
    sends: {
      [keyOf("PILOT30")]: { to: mailKey(byId("PILOT30").email), seat: seatId(byId("PILOT30")), at: iso(-30), sent: iso(-30) },
      [keyOf("PILOT200")]: { to: mailKey(byId("PILOT200").email), seat: seatId(byId("PILOT200")), at: iso(-200), sent: iso(-200) },
    },
    stopped: [],
  };
  s.ownSitesJob = { people: { [holderKey("REMOVED")]: { s: "removed" } }, lastRun: null, lastDry: null, dryDone: [] } as never;
});

/* ---------- 1. The template ---------- */
console.log("\n1. The template");
{
  const m = M.claimSeatEmail({ name: "Jordan Avery", company: "Acme Robotics", title: "Fractional VP Sales", start: "2025-01", end: null, current: true, link: `${BASE}/claim/abcdefghijklmnopqrstuv?cm=0123456789abcdef`, stopUrl: `${BASE}/api/claim-mail/stop?i=0123456789abcdef` });
  eq("subject and headline: Your {company} seat is on Merlin", [m.subject, m.text.split("\n")[0]], ["Your Acme Robotics seat is on Merlin", "Your Acme Robotics seat is on Merlin"]);
  eq("sent as Merlin", m.fromName, "Merlin");
  check("their seat on Merlin's record leads, with its dates", m.text.includes("Fractional VP Sales at Acme Robotics, Jan 2025 to now") && m.text.includes("Merlin's record shows you in this seat."), m.text);
  check("no count to say: the seat is there, make sure it's right", m.text.includes("\nMake sure it's right.\n") && m.preheader === "Make sure it's right.", m.text);
  check("never free, credits or features", !/\b(free|credits?|unlock)\b/i.test(m.subject + m.text), m.text);
  const of = (hook: Parameters<typeof M.claimWords>[1]) => M.claimWords("Acme Robotics", hook);
  eq("companies hiring for their function lead", of({ k: "demand", n: 6, fn: "sales" }), { subject: "Your Acme Robotics seat is on Merlin", head: "Your Acme Robotics seat is on Merlin", line: "6 companies are hiring a fractional sales leader now." });
  eq("the other lines, word for word", [of({ k: "peers", n: 3 }).line, of({ k: "looked", n: 7 }).line, of({ k: "control" }).line], ["3 fractionals who held seats there are on Merlin.", "7 fractionals looked at Acme Robotics in the last 30 days.", "Make sure it's right."]);
  check("each subject is 50 characters or so, each line 12 words at most", ([{ k: "demand", n: 6, fn: "sales" }, { k: "peers", n: 3 }, { k: "looked", n: 7 }, { k: "control" }] as const).every((h) => of(h).subject.length <= 52 && of(h).line.split(" ").length <= 12));
  check("one button, Claim your seat, to the personal claim link", (m.html.match(/>Claim your seat</g) ?? []).length === 1 && m.html.includes(`href="${BASE}/claim/abcdefghijklmnopqrstuv?cm=0123456789abcdef"`) && m.text.includes(`Claim your seat: ${BASE}/claim/`), m.html.length);
  check("never the site's join words", !/Find your way in/.test(m.text + m.html));
  check("the stop link, in the text and the HTML", m.text.includes(`Don't email me again: ${BASE}/api/claim-mail/stop?i=`) && m.html.includes(`${BASE}/api/claim-mail/stop?i=0123456789abcdef`));
  const words = `${m.subject}\n${m.text}`;
  check("no em dash", !/—/.test(words + m.html));
  check("never 'we'", !/\b(we|we're|we've|us|our)\b/i.test(words), words);
  check("no AI or tool words, never where the record came from", !/\b(AI|Claude|ChatGPT|GPT|LinkedIn|scrap\w*|bot|algorithm)\b/i.test(words + m.html), words);
  check("no line opens with a bare It or This", !words.split("\n").some((l) => /^(It|This)\b/.test(l.replace(/^- /, ""))));
  const ended = M.claimSeatEmail({ name: "Bea Marsh", company: "Bolt Freight", title: null, fn: "Marketing", start: "2023-03", end: "2024-11", current: false, link: "x", stopUrl: "y" });
  check("an ended seat reads start to end, a missing title reads from the function", ended.text.includes("Fractional Marketing lead at Bolt Freight, Mar 2023 to Nov 2024"), ended.text);
  eq("dates: years and months", [M.spanWords({ start: "2022", end: "2024", current: false }), M.spanWords({ start: null, end: null, current: true }), M.spanWords({ start: "2021-07", end: "Ongoing", current: false })], ["2022 to 2024", "", "from Jul 2021"]);
  eq("the daily cap and the default", [M.CLAIM_DAILY_MAX, M.CLAIM_DEFAULT_N], [50, 25]);
}

/* ---------- 1b. What leads: real counts, in the owner's order ---------- */
console.log("\n1b. What leads the email");
{
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  type Opt = { roles?: number; roleKind?: Record<string, string>; own?: boolean; peers?: string[]; hide?: string; looked?: number; days?: number };
  const lead = (o: Opt) => {
    const sd = structuredClone(seed0);
    const st = structuredClone(s0);
    const at = "OK1";
    const role = (n: number, companyId: string) => sd.engagements.push({ id: `e_open_${n}`, companyId, source: "Demand scan", fields: { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Open role", start: "2026-12", ...(o.roleKind ?? {}) } } as never);
    for (let i = 0; i < (o.roles ?? 0); i++) role(i, coId(FILLER[i]));
    if (o.own) role(99, coId(byId(at)));
    (o.peers ?? []).forEach((m, i) => {
      sd.engagements.push({ id: `e_peer_${i}`, companyId: coId(byId(at)), source: "Seat scan", fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Ended", start: "2023-01", end: "2024-01" } } as never);
      st.values[`e_peer_${i}.operator`] = { value: sd.members.find((x) => x.id === m)!.name, by: m, memberId: m, at: iso(-9), status: "live" } as never;
    });
    if (o.hide) st.profiles[o.hide] = { ...(st.profiles[o.hide] ?? {}), nameHidden: true } as never;
    for (let i = 0; i < (o.looked ?? 0); i++) {
      sd.members.push({ id: `m_look${i}`, name: `Robin Marlow${String.fromCharCode(65 + i)}`, email: `robin${i}-cm@example.com`, title: "Fractional CFO", token: `tok-look-${i}` } as never);
      (st.lockedViews ??= []).push({ memberId: `m_look${i}`, companyId: coId(byId(at)), day: iso(-(o.days ?? 3)).slice(0, 10) });
    }
    return C.claimPlan(sd, st, NOW).list.find((c) => c.key === keyOf(at))!.hook;
  };
  eq("nothing to count: make sure it's right", lead({}), { k: "control" });
  eq("3 companies hiring a fractional sales leader now: that leads", lead({ roles: 3 }), { k: "demand", n: 3, fn: "sales" });
  eq("2 are too few to say", lead({ roles: 2 }), { k: "control" });
  eq("their own company is never one of them", lead({ roles: 3, own: true }), { k: "demand", n: 3, fn: "sales" });
  eq("a role in another function doesn't count", lead({ roles: 4, roleKind: { function: "Finance", role: "Fractional CFO" } }), { k: "control" });
  eq("2 members who held a seat there: next", lead({ peers: ["m_blake", "m_sal"] }), { k: "peers", n: 2 });
  eq("  a member who keeps out of view is never counted", lead({ peers: ["m_blake", "m_sal"], hide: "m_sal" }), { k: "control" });
  eq("5 members who opened the company's page in 30 days: next", lead({ looked: 5 }), { k: "looked", n: 5 });
  eq("  4 are too few, and older looks don't count", [lead({ looked: 4 }), lead({ looked: 6, days: 40 })], [{ k: "control" }, { k: "control" }]);
  eq("companies hiring lead over both", lead({ roles: 3, peers: ["m_blake", "m_sal"], looked: 6 }).k, "demand");
}

/* ---------- 2. Who is left out ---------- */
console.log("\n2. Who is left out");
{
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const plan = C.claimPlan(seed0, s0, NOW);
  const inList = (id: string) => plan.list.some((c) => c.key === keyOf(id));
  check("eligible: a current seat at a firm address, an ended seat at a personal address", inList("OK1") && inList("OK2"));
  check("an invite from a member over 90 days ago doesn't count", inList("OLDINV"));
  eq("every eligible person once, fillers included", plan.list.length, 3 + FILLER.length);
  const out = (id: string) => !inList(id);
  for (const [id, why] of [
    ["MEMBER", "a member (by address)"],
    ["PENDING", "a seat a member waits to claim"],
    ["CA", "California (the company's HQ)"],
    ["CAPLACE", "California (the person's own place)"],
    ["ABROAD", "outside the United States"],
    ["NOMAIL", "opted out (Don't email me again)"],
    ["REMOVED", "opted out (removed)"],
    ["ROLE", "a role mailbox"],
    ["CLI", "a client company's domain"],
    ["INVITED", "invited by a member in the last 90 days"],
    ["PILOT30", "emailed by the pilot 30 days ago"],
    ["PILOT200", "emailed by the pilot 200 days ago (one per person)"],
    ["CAP", "at the weekly email cap"],
  ] as const)
    check(`never: ${why}`, out(id));
  eq("the reasons, counted", plan.skipped, {
    member: 2,
    California: 2,
    "outside the United States": 1,
    "opted out": 2,
    "role mailbox": 1,
    "a client's domain": 1,
    "invited by a member in the last 90 days": 1,
    "emailed in the last 90 days": 1,
    "already emailed once": 1,
    "weekly email limit": 1,
  });
  const ok1 = plan.list.find((c) => c.key === keyOf("OK1"))!;
  check("the seat picked is theirs, with its company and title", ok1.company === "Alder Robotics" && ok1.title === "Fractional VP Sales" && ok1.current && ok1.seatId === seatId(byId("OK1")), ok1 && { ...ok1, email: "x", name: "x" });
  check("current seats come first", plan.list.findIndex((c) => c.key === keyOf("OK2")) > plan.list.findIndex((c) => c.key === keyOf("OK1")));
}

/* ---------- 3. Preview, the tap, the daily cap ---------- */
console.log("\n3. Preview, the tap and the daily cap");
let first: Awaited<ReturnType<typeof C.claimPreview>>;
{
  first = await C.claimPreview(undefined, BASE, NOW);
  eq("the default preview is 25", first.items.length, 25);
  const big = await C.claimPreview(80, BASE, NOW);
  eq("never more than 50 in a day", big.items.length, 50);
  check("the preview carries no address", !JSON.stringify(big).match(/"[^"]*@(quinlanadvisory|fillerfirm\d+)\.test/) && !JSON.stringify(big).includes("bea.marsh@gmail.com"));
  const s1 = await loadState();
  check("a preview sends nothing and keeps nothing", mails.length === 0 && Object.keys(s1.claimPilot?.sends ?? {}).length === 2);
  // Without email set up nothing goes out, and nothing counts as emailed.
  const off = await C.claimSend([first.items[0].key], BASE, { nowMs: NOW });
  check("with email off: nothing sent, the person stays eligible", off.sent === 0 && off.skipped["email is off"] === 1 && mails.length === 0, off);
  const after = await C.claimPreview(25, BASE, NOW);
  check("  a send that didn't go out doesn't count as emailed or toward today", after.items[0]?.key === first.items[0].key && after.room === 50, after.room);
  check("nothing sends without the admin's tap: no job or schedule calls the send", !/claimSend/.test(read("lib/jobs.ts")) && !/claimSend/.test(read("lib/schedule.ts")) && (read("app/api/admin/starter/route.ts").match(/claimSend\(/g) ?? []).length === 1 && /op === "claim-send"/.test(read("app/api/admin/starter/route.ts")));
  check("the card's Send button is the only caller, after a preview", /op: "claim-send", keys: preview\.items\.map/.test(read("app/post/AdminStarter.tsx")) && /Send to \{n0\(count\)\}/.test(read("app/post/AdminStarter.tsx")));
  mailOn();
  const notShown = await C.claimSend(["zzzzzzzzzzzzzzzz"], BASE, { nowMs: NOW });
  check("a key the preview didn't show sends nothing", notShown.sent === 0 && notShown.skipped["not in the preview"] === 1 && mails.length === 0, notShown);
  // The admin taps Send to 50.
  const r = await C.claimSend(big.items.map((x) => x.key), BASE, { nowMs: NOW });
  check("Send to 50: 50 sent", r.sent === 50 && mails.length === 50, r);
  const bySubject = new Map(big.items.map((x) => [x.key, x]));
  const same = mails.every((m) => {
    const cm = /[?&]cm=([A-Za-z0-9_-]{16})/.exec(m.text)?.[1] ?? "";
    const p = bySubject.get(cm);
    return !!p && p.subject === m.subject && p.text === m.text && p.html === m.html;
  });
  check("each email sent is exactly the one previewed", same);
  check("from Merlin, with one-click unsubscribe", mails.every((m) => m.from === '"Merlin" <post@example.com>' && /^<https:\/\/post\.example\.com\/api\/claim-mail\/stop\?i=/.test(m.headers?.["List-Unsubscribe"] ?? "") && m.headers?.["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click"), mails[0]?.headers);
  check("one email per person, to their own address", new Set(mails.map((m) => m.to)).size === 50);
  const okMail = mails.find((m) => m.to === byId("OK1").email);
  check("Avery's email names their seat", okMail?.subject === "Your Alder Robotics seat is on Merlin" && okMail.text.includes("Fractional VP Sales at Alder Robotics, Jan 2025 to now"), okMail?.subject);
  const again = await C.claimSend(big.items.map((x) => x.key), BASE, { nowMs: NOW });
  check("a second tap sends nobody twice", again.sent === 0 && mails.length === 50 && again.skipped["emailed in the last 90 days"] === 50, again);
  const p2 = await C.claimPreview(25, BASE, NOW);
  check("today's 50 are sent: the preview offers nobody", p2.room === 0 && p2.items.length === 0, p2.room);
  const [seedX, sX] = await Promise.all([loadSeed(), loadState()]);
  const rest = C.claimPlan(seedX, sX, NOW).list;
  const capped = await C.claimSend([rest[0].key], BASE, { nowMs: NOW });
  check("past 50 in a day the send stops, and says why", capped.sent === 0 && capped.skipped["daily limit"] === 1 && mails.length === 50, capped);
  const tomorrow = NOW + DAY;
  const p3 = await C.claimPreview(25, BASE, tomorrow);
  check("the next day there's room again, for those not emailed", p3.room === 50 && p3.items.length === rest.length && p3.items.every((x) => !bySubject.has(x.key)), { room: p3.room, n: p3.items.length });
  refuseNext = 1;
  const r3 = await C.claimSend([p3.items[0].key, p3.items[1].key], BASE, { nowMs: tomorrow });
  check("a refused send is not counted; the other goes", r3.sent === 1 && r3.failed === 1, r3);
  const p4 = await C.claimPreview(25, BASE, tomorrow);
  check("  the refused one is offered again, its place back", p4.items.some((x) => x.key === p3.items[0].key) && p4.room === 49, p4.room);
  const sCap = await loadState();
  check("each send takes a place under Merlin's weekly email cap", (sCap.grow?.cap[`e:${mailKey(byId("OK1").email)}`] ?? []).length === 1);
  check("the pilot never writes a member's invite", (sCap.grow?.invites ?? []).length === 2);
}

/* ---------- 4. Tracking ---------- */
console.log("\n4. Tracking");
{
  // Bea's ended seat ranks after the current ones: the admin sends hers the next day.
  const rb = await C.claimSend([keyOf("OK2")], BASE, { nowMs: NOW + DAY });
  check("an ended seat's person is sent on their own turn", rb.sent === 1, rb);
  const okMail = mails.find((m) => m.to === byId("OK1").email)!;
  const link = /https:\/\/post\.example\.com\/claim\/([A-Za-z0-9_-]{22})\?cm=([A-Za-z0-9_-]{16})/.exec(okMail.text)!;
  const [token, cm] = [link[1], link[2]];
  const bea = mails.find((m) => m.to === byId("OK2").email)!;
  const beaToken = /\/claim\/([A-Za-z0-9_-]{22})/.exec(bea.text)![1];
  check("opened: a key with another seat's token doesn't count", (await C.noteClaimOpen(beaToken, cm)) === false);
  check("opened: the link's own token counts", (await C.noteClaimOpen(token, cm)) === true);
  check("  only the first open is kept", (await C.noteClaimOpen(token, cm)) === false);
  let st = await C.claimPilotStatus(NOW + DAY);
  eq("counts: sent (two from before), opened, claimed", [st.sent, st.opened, st.claimed], [54, 1, 0]);
  // Avery claims the seat (a claim waiting for an admin counts: they're in).
  await T.mutate((s) => {
    (s.names as { claims: unknown[] }).claims.push({ memberId: "m_sal", engagementId: seatId(byId("OK1")), at: iso(0), status: "pending" });
  });
  st = await C.claimPilotStatus(NOW + DAY);
  eq("  claimed counts the seat claimed", st.claimed, 1);
  check("the claim page reports the open from its own script, first-party", /\/api\/claim-mail\/seen/.test(read("app/claim/Claim.tsx")) && /searchParams\.get\("cm"\)/.test(read("app/claim/Claim.tsx")));
  check("no third-party pixel in the email", !/<img[^>]+src="https?:\/\/(?!post\.example\.com)/i.test(okMail.html), /<img[^>]+src="([^"]+)"/.exec(okMail.html)?.[1]);
  const Seen = await import("../app/api/claim-mail/seen/route.ts");
  const res = await Seen.POST(new Request("http://x/api/claim-mail/seen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: beaToken, cm: C.pilotKey(byId("OK2").email) }) }) as never);
  check("the open endpoint answers ok for a real pair", (await res.json()).ok === true);
  st = await C.claimPilotStatus(NOW + DAY);
  eq("  opened is 2", st.opened, 2);
}

/* ---------- 5. The claim link opens the right seat ---------- */
console.log("\n5. The claim link opens the right seat");
{
  const bea = mails.find((m) => m.to === byId("OK2").email)!;
  const token = /\/claim\/([A-Za-z0-9_-]{22})/.exec(bea.text)![1];
  const page = await table.claimPage(token, null, null);
  check("the claim page is the seat's, open to claim", page.status === "open" && page.seat?.company === "Bolt Freight" && page.seat?.role === "Fractional CMO" && page.seat?.ended === true, page);
  check("the claim path still writes their practice email at sign-in (lib/practiceEmail.ts)", /practiceEmailAtSignIn\(m\.id\)/.test(read("app/api/table/names/route.ts")) && /run practice-email /.test(read("scripts/test-all.sh")));
}

/* ---------- 6. Don't email me again ---------- */
console.log("\n6. Don't email me again");
{
  const bea = mails.find((m) => m.to === byId("OK2").email)!;
  const stop = /Don't email me again: (\S+)/.exec(bea.text)![1];
  const Stop = await import("../app/api/claim-mail/stop/route.ts");
  const get = await Stop.GET(new Request(stop));
  const page = await get.text();
  let s = await loadState();
  check("a GET asks first and changes nothing", get.status === 200 && /Don&#39;t email me again|Don't email me again/.test(page) && !(s.grow?.noMail ?? []).includes(mailKey(byId("OK2").email)));
  const fd = new FormData();
  fd.set("do", "confirm");
  const post = await Stop.POST(new Request(stop, { method: "POST", body: fd }));
  s = await loadState();
  check("one tap: on Merlin's never-email list", post.status === 200 && (s.grow?.noMail ?? []).includes(mailKey(byId("OK2").email)) && (s.claimPilot?.stopped ?? []).includes(mailKey(byId("OK2").email)));
  const oneClick = await Stop.POST(new Request(mails.find((m) => m.to === byId("OK1").email)!.headers!["List-Unsubscribe"].slice(1, -1), { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }));
  check("a mail app's one-click unsubscribe works too", oneClick.status === 200 && (await oneClick.json()).ok === true);
  const unknown = await Stop.GET(new Request(`${BASE}/api/claim-mail/stop?i=nope`));
  check("an unknown link changes nothing and says so", unknown.status === 404);
  const st = await C.claimPilotStatus(NOW + DAY);
  eq("stopped counts", st.stopped, 2);
  // Even if their earlier email were forgotten, the never-email list keeps them out.
  await T.mutate((x) => {
    delete x.claimPilot!.sends[C.pilotKey(byId("OK2").email)];
  });
  const [seed1, s1] = await Promise.all([loadSeed(), loadState()]);
  check("  an unsubscribed person is never offered again", !C.claimPlan(seed1, s1, NOW + 400 * DAY).list.some((c) => c.key === C.pilotKey(byId("OK2").email)));
}

/* ---------- 7. The card and the logs ---------- */
console.log("\n7. The card and the logs");
{
  const card = read("app/post/AdminStarter.tsx");
  check("the card shows sent, opened the link and claimed", /Sent \{n0\(claim\.sent\)\} · Opened the link \{n0\(claim\.opened\)\} · Claimed \{n0\(claim\.claimed\)\}/.test(card));
  check("the card previews each email (subject and body) before Send", /data-claim-preview/.test(card) && /srcDoc=\{x\.html\}/.test(card) && /sandbox=""/.test(card));
  check("the admin route answers the pilot's counts with the status", /claimPilotStatus\(\)/.test(read("app/api/admin/starter/route.ts")));
  const leak = all.filter((p) => logged.some((l) => l.includes(p.email) || l.includes(p.name) || l.includes(companyName(p))));
  eq("no log line names anyone, an address or a company", leak.map((p) => p.id), []);
  check("no em dash in the pilot's files", !["lib/claimMail.ts", "lib/claimPilot.ts", "app/api/claim-mail/stop/route.ts", "app/api/claim-mail/seen/route.ts"].some((f) => read(f).includes("—")));
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
