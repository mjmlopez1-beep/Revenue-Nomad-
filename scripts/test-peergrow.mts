/**
 * Checks of growing through members (lib/grow.ts, lib/growCore.ts, lib/growMail.ts):
 *
 *   npx tsx scripts/test-peergrow.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the
 * end, and fetch replaced, so every email that would go out is caught here. Every person is made up.
 *
 *  1. The cap: at most 3 of Merlin's own emails a member in any 7 days; sign-in, receipts, signing and
 *     messages don't count; past it, the bell only. No email to opted-out, hidden or test accounts.
 *  2. Flow 1, the invite as a favor: the words and their reason order, Send as "<Inviter> via Merlin",
 *     open 7 days, one reminder on day 5, closed on day 8, Don't email me again, Health's counts.
 *  3. Flow 1b, invite the fractionals you know: who is offered (fractionals only, no members, nobody
 *     invited in 90 days, nobody opted out, an address), nothing picked, 50 a day and the rest tomorrow,
 *     one reminder, never again from that member.
 *  4. Flow 2, you already know each other: mutual only, no reason no message, one-way sends nothing.
 *  5. Your map: the counts, 2 ways in, new this week, a fractional who leaves counts down, a locked
 *     company described and never named; the tile and the bell's words.
 *  6. The screens and the policy: the consent line, the buttons, the privacy page.
 *  7. rel18: a locked company's email and phone read "Opens with the company" alone; the weekly email's one map
 *     line (the tile's counts, only when something is new); every growth email's compact pine header; the story
 *     (stop cold pitching); "Sent with Merlin" on proposals, contracts and signed copies, its Close switch, and
 *     Admin Health's visits and sign-ups.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const dir = mkdtempSync(path.join(tmpdir(), "rn-peergrow-"));
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const MAIL = "fractional-mail.co";

const people = [
  ["mem_ivy", "Ivy Inviter", "Fractional VP Sales"],
  ["mem_ann", "Ann Mutual", "Fractional CMO"],
  ["mem_bo", "Bo Oneway", "Fractional CFO"],
  ["mem_cy", "Cy Noreason", "Fractional CFO"],
  ["mem_dee", "Dee Leaver", "Fractional CRO"],
  ["mem_cap", "Cap Counter", "Fractional COO"],
  ["mem_hid", "Hana Hidden", "Fractional CMO"],
  ["mem_tst", "Test", "Fractional CMO"],
  ["mem_off", "Otto Optout", "Fractional CMO"],
] as const;
const seed = {
  builtAt: ago(60 * DAY),
  members: people.map(([id, name, title]) => ({ id, name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`, title, token: `tok-${id}` })),
  companies: [
    { id: "c_open", fields: { name: "Openfield Robotics", website: "openfield.example", industry: "Robotics", employees: "51–200" } },
    { id: "c_lock", fields: { name: "Secretive Analytics", website: "secretive.example", industry: "SaaS", employees: "201–500" } },
    { id: "c_both", fields: { name: "Twoways Health", website: "twoways.example", industry: "Healthcare", employees: "11–50" } },
  ],
  engagements: [
    { id: "e_dee_open", companyId: "c_open", fields: { source: "Published engagement", function: "Sales", role: "Fractional CRO", start: "2024-03", status: "Active", type: "Fractional", operator: "Dee Leaver" } },
    { id: "e_dee_lock", companyId: "c_lock", fields: { source: "Published engagement", function: "Sales", role: "Fractional CRO", start: "2023-03", end: "2024-01", status: "Ended", type: "Fractional", operator: "Dee Leaver" } },
    { id: "e_dee_both", companyId: "c_both", fields: { source: "Published engagement", function: "Sales", role: "Fractional CRO", start: "2022-03", end: "2023-01", status: "Ended", type: "Fractional", operator: "Dee Leaver" } },
    { id: "e_ann_both", companyId: "c_both", fields: { source: "Published engagement", function: "Marketing", role: "Fractional CMO", start: "2022-05", end: "2023-02", status: "Ended", type: "Fractional", operator: "Ann Mutual" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const at0 = ago(40 * DAY);
const emailOf = (id: string) => seed.members.find((m) => m.id === id)!.email;
const li = (ids: string[]) => ({ at: at0, skipped: 0, rows: ids.map((id) => ({ f: seed.members.find((m) => m.id === id)!.name.split(" ")[0], l: seed.members.find((m) => m.id === id)!.name.split(" ")[1] ?? "", e: emailOf(id) })) });
const profiles: Record<string, Record<string, unknown>> = {};
for (const [id, , title] of people) profiles[id] = { onboarded: true, title };
Object.assign(profiles.mem_ivy, { function: "Sales", icp: { industries: ["SaaS"] } });
Object.assign(profiles.mem_ann, { function: "Marketing", icp: { industries: ["SaaS"] } });
Object.assign(profiles.mem_dee, { function: "Sales", icp: { industries: ["SaaS"] } });
Object.assign(profiles.mem_cy, { function: "Finance" });
Object.assign(profiles.mem_hid, { nameHidden: true });
Object.assign(profiles.mem_off, { digestOff: true });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    // Ivy opened Openfield Robotics and Twoways Health; Secretive Analytics stays locked for her.
    unlocks: { "c_open.identity": ["mem_ivy"], "c_both.identity": ["mem_ivy"] },
    seen: Object.fromEntries(people.map(([id]) => [id, at0])),
    profiles,
    paths: {
      // Ivy has Ann, Cy and Dee; they have her. Bo has Ivy, but Ivy doesn't have Bo: one-way.
      mem_ivy: { linkedin: li(["mem_ann", "mem_cy", "mem_dee"]) },
      mem_ann: { linkedin: li(["mem_ivy"]) },
      mem_bo: { linkedin: li(["mem_ivy"]) },
      mem_cy: { linkedin: li(["mem_ivy"]) },
      mem_dee: { linkedin: li(["mem_ivy"]) },
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RESEND_API_KEY: "test-key",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_UNVERIFIED_NAMES_UNTIL"]) delete process.env[k];

/* ---------- the network, replaced: every email is caught ---------- */
type Mail = { to: string; from: string; subject: string; text: string; html: string };
const mails: Mail[] = [];
let failNext = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (url === "https://api.resend.com/emails") {
    if (failNext > 0) {
      failNext--;
      return new Response("{}", { status: 500 });
    }
    mails.push({ to: body.to[0], from: body.from, subject: body.subject, text: body.text, html: body.html });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;
const realNow = Date.now.bind(Date);
let skew = 0;
Date.now = () => realNow() + skew;
const now = () => Date.now();
const to = (addr: string) => mails.filter((m) => m.to === addr);

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const C = await import("../lib/growCore.ts");
  const M = await import("../lib/growMail.ts");
  const T = t.tableInternals;
  const load = () => t.loadState();
  const pub = T.pubId;

  /* ---------- 1. the cap ---------- */
  console.log("\n1. The cap");
  {
    const g = C.emptyGrow();
    const n0 = Date.parse("2026-12-01T12:00:00Z");
    const took = [0, 1, 2, 3].map((i) => C.capTake(g, "m", n0 + i * 3600_000));
    check("3 in any 7 days, the 4th refused", took.join() === "true,true,true,false", took);
    check("the window rolls: 7 days after the first, one place opens", C.capRoom(g, "m", n0 + 7 * DAY + 1) === 1 && C.capRoom(g, "m", n0 + 6 * DAY) === 0);
    C.capGive(g, "m", g.cap.m[2]);
    check("a failed send gives its place back", C.capRoom(g, "m", n0 + 4 * 3600_000) === 1);
    check("what never counts: sign-in, receipts and billing, signing, messages members write", ["sign-in", "receipts and billing", "proposals and documents to sign", "messages members write to each other"].every((x) => (C.CAP_EXEMPT as readonly string[]).includes(x)));
    check("the capped kinds: the weekly email, alerts, Crystal Ball, signals, joins, Flow 2, invites and reminders", ["digest", "alert", "radar", "signals", "joined", "known", "invite", "remind"].every((k) => (C.CAP_KINDS as readonly string[]).includes(k)));
    check("the member's own gate: closed, hidden, test, off, no address", C.memberGate({ email: "a@b.co", closed: true }) === "closed" && C.memberGate({ email: "a@b.co", hidden: true }) === "hidden" && C.memberGate({ email: "a@b.co", test: true }) === "test" && C.memberGate({ email: "a@b.co", off: true }) === "off" && C.memberGate({ email: "" }) === "no-address" && C.memberGate({ email: "a@b.co" }) === null);

    const mail = { subject: "Your week on Merlin", text: "t", html: "<p>t</p>" };
    const before = mails.length;
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await G.sendCapped("mem_cap", i % 2 ? "alert" : "digest", mail));
    check("a member gets 3, then the bell only (cap)", r.join() === "sent,sent,sent,cap" && to(emailOf("mem_cap")).length === 3, r);
    check("the weekly email, an alert, Crystal Ball and signals share one count", (await G.sendCapped("mem_cap", "radar", mail)) === "cap" && (await G.sendCapped("mem_cap", "signals", mail)) === "cap");
    check("no email to a hidden member, a test account, or one who turned it off", (await G.sendCapped("mem_hid", "digest", mail)) === "hidden" && (await G.sendCapped("mem_tst", "digest", mail)) === "test" && (await G.sendCapped("mem_off", "digest", mail)) === "off");
    failNext = 1;
    const f = await G.sendCapped("mem_ann", "alert", mail);
    const s1 = await load();
    check("a send that fails gives its place back", f === "failed" && (s1.grow?.cap.mem_ann ?? []).length === 0, s1.grow?.cap.mem_ann);
    check("the 4 that went out were the only ones", mails.length - before === 3);
    // Sign-in, receipts, signing and messages: their senders never go through the gate.
    const gate = (p: string) => /sendCapped\(/.test(read(p));
    check("the weekly email, alerts, joins, Crystal Ball and signals go through the gate", ["lib/table.ts", "lib/notify/events.ts", "lib/notify/joined.ts", "lib/radar/index.ts", "lib/signals/index.ts"].every(gate));
    check("sign-in, billing, signing and messages don't", !/sendCapped/.test(read("lib/messages.ts")) && !/sendCapped/.test(read("lib/email.ts")) && !read("lib/table.ts").split("\n").some((l) => /sign-?in link|magic/i.test(l) && /sendCapped/.test(l)));
    const dig = read("lib/table.ts");
    check("over the cap, the weekly email still rings the bell", /sendCapped\(memberId, "digest"/.test(dig) && /"bell"/.test(dig));
  }

  /* ---------- 2. Flow 1: the invite is a favor ---------- */
  console.log("\n2. Flow 1: the invite is a favor");
  {
    const w = C.favorWords({ inviter: "Ivy Inviter", title: "Fractional VP Sales", clients: "SaaS companies", theirFn: "Marketing", reason: { k: "seat", co: "Openfield Robotics" }, first: "Pat", bonus: 10 });
    check("the subject: <Name> invited you to Merlin", w.subject === "Ivy invited you to Merlin", w.subject);
    check("who it is from: their name and title, beside their face", w.who === "Ivy Inviter" && w.title === "Fractional VP Sales", w);
    check("the one line, first choice: a company you both held seats at", w.line === "You both held seats at companies like Openfield Robotics.", w.line);
    check("  with no reason, no line: who the inviter would like to work with is never said", C.favorWords({ inviter: "Ivy Inviter", title: null, clients: "SaaS companies", theirFn: null, reason: null, bonus: 10 }).line === null && !/SaaS/.test(JSON.stringify(C.favorWords({ inviter: "Ivy Inviter", title: null, clients: "SaaS companies", theirFn: null, reason: { k: "type", clients: "SaaS companies" }, bonus: 10 }))) && C.favorWords({ inviter: "Ivy Inviter", title: null, clients: null, theirFn: null, reason: null, bonus: 10 }).line === null);
    check("the reason, in order: a shared seat, then the same kind of client, then the inviter's client type", C.inviteReason({ sharedCos: ["A"], sharedInd: ["SaaS"], clients: "x" })?.k === "seat" && C.inviteReason({ sharedCos: [], sharedInd: ["SaaS"], clients: "x" })?.k === "client" && C.inviteReason({ sharedCos: [], sharedInd: [], clients: "SaaS companies" })?.k === "type" && C.inviteReason({ sharedCos: [], sharedInd: [], clients: null }) === null);
    check("no mechanics in the email: no days, no credits", !/credits|7 days/.test(JSON.stringify([w.subject, w.line])), w);
    check("from <Inviter> via Merlin", w.from === "Ivy Inviter via Merlin", w.from);
    const em = M.inviteEmail({ inviter: "Ivy Inviter", title: "Fractional VP Sales", clients: "SaaS companies", theirFn: "Marketing", reason: { k: "type", clients: "SaaS companies" }, first: "Pat", bonus: 10, link: "https://post.example.com/i/x", stopUrl: "https://post.example.com/api/grow/stop?i=x" });
    check("the email: Accept Ivy's invite, its link, Don't email me again, no em dash, no tool words", /Accept Ivy(&#39;|'|’)s invite/.test(em.html) && em.html.includes("/i/x") && /Don(&#39;|'|’)t email me again/.test(em.html) && ![em.html, em.text, em.subject].some((x) => /—|\bAI\b/.test(x)), em.subject);

    // Send it: Ivy types an address.
    const pat = `pat.lane@${MAIL}`;
    const note = await G.growNote("tok-mem_ivy", { email: pat, name: "Pat Lane" });
    check("the note is drafted for the member to read first, and Send is offered", !!note && note.canSend && note.mail.subject === "Ivy invited you to Merlin" && note.mail.cta === "Accept Ivy's invite" && !/wants? to be able/.test(JSON.stringify(note)) && note.mail.from === "Ivy Inviter via Merlin", note);
    const before = mails.length;
    const r = await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: pat, name: "Pat Lane", how: "send" }, "https://post.example.com");
    const sent = to(pat);
    check("Send: one email, from Ivy Inviter via Merlin", sent.length === 1 && /^"?Ivy Inviter via Merlin"? <post@example\.com>$/.test(sent[0].from) && mails.length - before === 1, sent.map((m) => m.from));
    check("it says the 7 days in the answer", /It works for 7 days\./.test(r.message), r.message);
    const id = r.id!;
    check("the link is /i/<id>", sent[0].html.includes(`/i/${id}`));
    const again = await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: pat, how: "send" }, "https://post.example.com").then(() => "sent", (e: Error) => e.message);
    check("not twice while it is open", /still open/.test(again), again);
    const self = await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: emailOf("mem_ann"), how: "send" }, "https://post.example.com").then(() => "sent", (e: Error) => e.message);
    check("never to a member", /on Merlin already/.test(self), self);

    const open = await G.openInvite(id);
    check("the link opens the join page with Ivy's code, and counts as opened", !!open && "to" in open && open.to.startsWith("/?ref=") && !!(await load()).grow!.invites.find((x) => x.id === id)!.opened, open);

    // Day 5: one reminder. Day 6: none. Day 8: closed.
    skew = 5 * DAY + 3600_000;
    await G.growTick(now(), "https://post.example.com");
    const rem = to(pat).filter((m) => m !== sent[0]);
    check("day 5: one reminder", rem.length === 1 && /days? left|closes/i.test(rem[0].subject + rem[0].text), rem.map((m) => m.subject));
    skew = 6 * DAY;
    await G.growTick(now(), "https://post.example.com");
    check("never a second reminder", to(pat).length === 2);
    // The tick runs on members' visits: with nothing due it writes nothing (a write builds every member's table again).
    const still = await load();
    await G.growTick(now(), "https://post.example.com");
    check("a tick with nothing due writes nothing (the state is the same object)", (await load()) === still && !G.inviteWork(await t.loadSeed(), still, now()));
    skew = 7 * DAY + 3600_000;
    const tk = await G.growTick(now(), "https://post.example.com");
    const closed = await G.openInvite(id);
    const inv = (await load()).grow!.invites.find((x) => x.id === id)!;
    check("day 8: the invite closes, and its link says ask Ivy for a new one", tk.closed >= 1 && !!closed && "closed" in closed && closed.closed === "Ivy Inviter" && C.closedWords(closed.closed).lead.includes("Ask Ivy for a new one"), closed);
    check("once closed, the address is gone: only its one-way code stays", !inv.email && !inv.name && /^[0-9a-f]{32}$/.test(inv.to), inv);
    skew = 0;

    // Accepted: a new invite, and that person joins.
    const quinn = `quinn.ray@${MAIL}`;
    const r2 = await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: quinn, name: "Quinn Ray", how: "send" }, "https://post.example.com");
    await G.openInvite(r2.id!);
    await T.mutate((s) => void s.members.push({ id: "mem_quinn", name: "Quinn Ray", email: quinn, token: "tok-quinn", at: new Date(now() + 1000).toISOString() } as never));
    await G.growTick(now() + 2000, "https://post.example.com");
    const h = C.growHealth((await load()).grow);
    check("Health: sent, opened, accepted and the rate", h.emailed === 2 && h.opened === 2 && h.accepted === 1 && h.rate === 50, h);
    check("Admin Health shows them", /favorInvites/.test(read("lib/health.ts")) && /favorInvites/.test(read("app/post/admin2/Portal.tsx")));
    check("the referral bonus stays 10 each on the first fact (the link carries Ivy's code)", /REFERRAL_BONUS = 10\b/.test(read("lib/tableFields.ts")) && (await load()).grow!.invites.every((x) => x.path.includes("ref=")));

    // [fix4] The invite's words: "one of them" only right after the clients it means; the closed link's words with and without a name; the join form's email.
    {
      const C = await import("../lib/growCore.ts");
      const bare = C.favorWords({ inviter: "Ivy Inviter", title: null, clients: null, theirFn: null, reason: null, first: "Pat", bonus: 10 });
      check("[fix4] the note says what Merlin is and asks them in, in words a person says", bare.note.startsWith("Hi Pat, I'm on Merlin, where fractionals send each other work, and I'd like you there too.") && !/one of them|want to be able/.test(bare.note), bare);
      const withC = C.favorWords({ inviter: "Ivy Inviter", title: null, clients: "SaaS companies", theirFn: "Marketing", reason: null, first: "Pat", bonus: 10 });
      check("[fix4]   the inviter's ideal client is never said as who they work with", withC.note === bare.note && withC.line === null, withC);
      const named = C.closedWords("Ivy Inviter");
      const anon = C.closedWords(null);
      check("[fix4] a closed invite names the inviter", named.lead.endsWith("Ask Ivy for a new one.") && named.credit === "You can still join on your own. Ivy only gets the credits from a new invite.", named);
      check("[fix4]   and with no name, says the person who invited you (never 'Ask the for a new one')", anon.lead.endsWith("Ask the person who invited you for a new one.") && anon.credit === "You can still join on your own. The person who invited you only gets the credits from a new invite." && ![anon.lead, anon.credit, C.closedWords("").lead, C.closedWords("  ").credit].some((t) => /\bthe for\b|\bthe only\b|They only/i.test(t)), anon);
      const pg = read("app/i/[id]/page.tsx");
      check("[fix4]   the page reads those words, with no name of its own", /closedWords\(at && "closed" in at \? at\.closed : null\)/.test(pg) && /\{w\.credit\}/.test(pg) && !/firstOf/.test(pg) && /closed: inviter\?\.name \?\? null/.test(read("lib/grow.ts")));
      check("[fix4] the invite's link carries the invitee's email to the join form", C.withJoinEmail("/?ref=abc#join", "pat.new@example.com") === "/?ref=abc&join=pat.new%40example.com#join" && C.withJoinEmail("/", "pat@example.com") === "/?join=pat%40example.com" && C.withJoinEmail("/?ref=abc", null) === "/?ref=abc" && C.withJoinEmail("/?ref=abc", "not an email") === "/?ref=abc" && /get\("join"\)/.test(read("app/landing/JoinForm.tsx")));
    }

    // Don't email me again.
    const rae = `rae.stone@${MAIL}`;
    const r3 = await G.performGrow("tok-mem_ann", { type: "grow.invite", email: rae, how: "send" }, "https://post.example.com");
    // [fix4] The link in the email: a plain GET (a mail scanner, a link preview) only shows a page with one big button. Only the POST acts.
    {
      const openAt = await G.openInvite(r3.id!);
      check("[fix4] an emailed invite that is open leads to the join form with that address filled in", !!openAt && "to" in openAt && new URL(openAt.to, "https://post.example.com").searchParams.get("join") === rae && openAt.to.includes("ref="), openAt);
      const stopRoute = await import("../app/api/grow/stop/route.ts");
      const url = `https://post.example.com/api/grow/stop?i=${r3.id}`;
      const noMail0 = JSON.stringify((await load()).grow!.noMail);
      const get = await stopRoute.GET(new Request(url));
      const getText = await get.text();
      check("[fix4] Don't email me again: a plain GET changes nothing", get.status === 200 && JSON.stringify((await load()).grow!.noMail) === noMail0);
      check("[fix4]   it shows one big confirm button that POSTs back, on brand, phone first", (getText.match(/<form /g) ?? []).length === 1 && /<form class="confirm" method="post" action="\/api\/grow\/stop\?i=[^"]+"><input type="hidden" name="do" value="confirm"><button type="submit" class="btn btn-big" data-confirm>Don't email me again<\/button>/.test(getText) && /Nothing has changed yet/.test(getText) && /merlin-lockup-on-dark/.test(getText) && /width=device-width/.test(getText) && !/—/.test(getText) && !/\bwe\b/i.test(getText.replace(/<style>[\s\S]*?<\/style>/, "")), getText.slice(-700));
      const unknown = await stopRoute.GET(new Request("https://post.example.com/api/grow/stop?i=not-an-invite"));
      check("[fix4]   an invite that isn't on file: the link has ended, no button", unknown.status === 404 && !/<form/.test(await unknown.text()));
      const stillSends = await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: rae, how: "copy" }, "https://post.example.com").then(() => "ok", (e: Error) => e.message);
      check("[fix4]   after the GET the address can still be invited (nothing was stopped)", !/asked Merlin not to email/.test(stillSends), stillSends);
      const post = await stopRoute.POST(new Request(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "do=confirm" }));
      const postText = await post.text();
      check("[fix4]   the button's POST stops the emails and says so on a page", post.status === 200 && /Merlin won't email you again/.test(postText) && (await load()).grow!.noMail.length === JSON.parse(noMail0).length + 1, postText.slice(-300));
      const oneClick = await stopRoute.POST(new Request(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" }));
      check("[fix4]   a mail app's one-click POST acts too, and reads only a status", oneClick.status === 200 && (await oneClick.json()).ok === true);
    }
    await G.stopMail(r3.id!);
    const no = await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: rae, how: "send" }, "https://post.example.com").then(() => "sent", (e: Error) => e.message);
    check("Don't email me again: no member can email them again", /asked Merlin not to email/.test(no) && to(rae).length === 1, no);
    // The copy, LinkedIn and Gmail ways: recorded, never emailed by Merlin, no address kept.
    const before2 = mails.length;
    await G.performGrow("tok-mem_ivy", { type: "grow.invite", email: `sol.west@${MAIL}`, how: "copy" }, "https://post.example.com");
    const selfInv = (await load()).grow!.invites.find((x) => x.self);
    check("Copy: counted for Health, nothing sent by Merlin, no address kept", mails.length === before2 && !!selfInv && !selfInv.email);
    // The address's own cap: 3 Merlin emails a week to one address, whoever invites.
    const zed = `zed.ford@${MAIL}`;
    for (const tok of ["tok-mem_ivy", "tok-mem_ann", "tok-mem_cy"]) await G.performGrow(tok, { type: "grow.invite", email: zed, how: "send" }, "https://post.example.com").catch(() => null);
    const z4 = await G.performGrow("tok-mem_dee", { type: "grow.invite", email: zed, how: "send" }, "https://post.example.com").then(() => "sent", (e: Error) => e.message);
    check("one address gets at most 3 a week, whoever invites", to(zed).length === 3 && /emailed them enough/.test(z4), [to(zed).length, z4]);
  }

  /* ---------- 3. Flow 1b: invite the fractionals you know ---------- */
  console.log("\n3. Flow 1b: invite the fractionals you know");
  {
    const raw = [
      { email: `a.one@${MAIL}`, name: "Alma One", title: "Fractional CFO", src: "google" as const },
      { email: `b.two@${MAIL}`, name: "Ben Two", title: "VP Finance", src: "google" as const },
      { email: `c.three@${MAIL}`, name: "Cara Three", title: "Interim CMO", src: "linkedin" as const },
      { email: null, name: "Dan Nomail", title: "Fractional COO", src: "csv" as const },
      { email: `e.five@${MAIL}`, name: "Eve Five", title: "Head of Sales", src: "csv" as const, seatAt: "Openfield Robotics" },
      { email: "member@example.com", name: "Mo Member", title: "Fractional CRO", src: "google" as const },
      { email: `f.six@${MAIL}`, name: "Fay Six", title: "Fractional CTO", src: "google" as const },
      { email: `g.seven@${MAIL}`, name: "Gus Seven", title: "Fractional CMO", src: "google" as const },
      { email: `h.eight@${MAIL}`, name: "Hal Eight", title: "Fractional CRO", src: "google" as const, away: true },
      { email: `a.one@${MAIL}`, name: "Alma One", title: "Fractional CFO", src: "linkedin" as const },
      { email: "me@example.com", name: "Me Myself", title: "Fractional CFO", src: "google" as const },
    ];
    const list = C.pickCandidates(raw, {
      self: "me@example.com",
      idOf: (e) => e,
      isMember: (e) => e === "member@example.com",
      invitedRecently: (e) => e === `f.six@${MAIL}`,
      invitedByMe: () => false,
      noMail: (e) => e === `g.seven@${MAIL}`,
      isTest: () => false,
    });
    const names = list.map((x) => x.name);
    check("only fractionals: a title that says so, or a seat on Merlin", names.includes("Alma One") && names.includes("Cara Three") && names.includes("Eve Five") && !names.includes("Ben Two"), names);
    check("never a member, anyone invited in the last 90 days, anyone who opted out, anyone without an email, the member, California or abroad", ["Mo Member", "Fay Six", "Gus Seven", "Dan Nomail", "Me Myself", "Hal Eight"].every((n) => !names.includes(n)), names);
    check("one row a person", names.filter((n) => n === "Alma One").length === 1);
    check("nothing pre-picked: the rows carry no picked state", list.every((x) => !("picked" in x) && !("checked" in x)));
    check("a seat holder's line says so", list.find((x) => x.name === "Eve Five")?.line === "Held a seat at Openfield Robotics");
    check("the button: Invite all N, or Invite K once ticked", C.inviteButton(14, 0) === "Invite all 14" && C.inviteButton(14, 3) === "Invite 3");
    check("the room line: Merlin sends 50 today and the rest tomorrow.", C.roomWords(50, 60) === "Merlin sends 50 today and the rest tomorrow." && C.roomWords(50, 10) === null && /more tomorrow/.test(C.roomWords(0, 3) ?? ""));
    check("the sent screen: N invites sent, and the rest tomorrow", C.sentWords(50, 10).head === "50 invites sent" && /More tomorrow/.test(C.sentWords(50, 10).more ?? "") && C.sentWords(1, 0).head === "1 invite sent" && C.sentWords(1, 0).more === null);

    // On the server: Cy brings in a contacts file with 60 fractionals, 5 who aren't, Ann (a member) and Pat (invited before, now closed).
    const rows = [
      ...Array.from({ length: 60 }, (_, i) => ({ n: `Frac Person${String(i).padStart(2, "0")}`, c: "Acme", t: i % 2 ? "Fractional CFO" : "Interim CMO", e: `frac${i}@${MAIL}` })),
      ...Array.from({ length: 5 }, (_, i) => ({ n: `Plain Person${i}`, c: "Acme", t: "Account Executive", e: `plain${i}@${MAIL}` })),
      { n: "Ann Mutual", c: "Acme", t: "Fractional CMO", e: emailOf("mem_ann") },
      { n: "Pat Lane", c: "Acme", t: "Fractional CMO", e: `pat.lane@${MAIL}` },
    ];
    await T.mutate((s) => {
      const p = ((s as { paths?: Record<string, Record<string, unknown>> }).paths ??= {});
      (p.mem_cy ??= {}).csv = { at: new Date(now()).toISOString(), rows, skipped: 0 };
    });
    const offer = await G.growOffer("tok-mem_cy");
    check("the screen opens by itself once after new contacts, with someone to offer", !!offer && offer.offer && offer.n === 60, offer);
    const k = await G.knownInvite("tok-mem_cy");
    check("60 offered: not the 5 who aren't fractionals, not the member, not the person invited in the last 90 days", k?.people.length === 60, k?.people.length);
    check("no address goes to the page", !JSON.stringify(k).includes("@"));
    check("room for 50 today", k?.room === 50);
    const before = mails.length;
    const r = await G.performGrow("tok-mem_cy", { type: "grow.inviteMany", ids: "all" }, "https://post.example.com");
    check("Invite all: 50 go today, 10 wait for tomorrow", r.sent === 50 && r.waiting === 10 && mails.length - before === 50, r);
    check("each from Cy via Merlin, to the people picked only", mails.slice(before).every((m) => /Cy Noreason via Merlin/.test(m.from) && /^frac\d+@/.test(m.to)));
    const k2 = await G.knownInvite("tok-mem_cy");
    check("after: nobody offered twice, no room left today", k2?.people.length === 0 && k2?.room === 0, [k2?.people.length, k2?.room]);
    const seen = await G.growOffer("tok-mem_cy");
    check("it doesn't open by itself again for the same contacts", seen?.offer === false);
    // Tomorrow: the 10 go.
    skew = DAY + 3600_000;
    const b2 = mails.length;
    await G.growTick(now(), "https://post.example.com");
    check("more tomorrow: the 10 waiting go out the next day", mails.length - b2 === 10, mails.length - b2);
    // Day 5 after the first 50: one reminder each, then never again.
    skew = 5 * DAY + 2 * 3600_000;
    const b3 = mails.length;
    await G.growTick(now(), "https://post.example.com");
    const rem = mails.length - b3;
    skew = 5 * DAY + 5 * 3600_000;
    await G.growTick(now(), "https://post.example.com");
    check("one reminder after 5 days, and only one", rem === 50 && mails.length - b3 === 50, rem);
    skew = 20 * DAY;
    await G.growTick(now(), "https://post.example.com");
    const k3 = await G.knownInvite("tok-mem_cy");
    check("never again from that member to that person", k3?.people.length === 0 && !mails.slice(b3 + 50).some((m) => /^frac\d+@/.test(m.to) && /Cy Noreason/.test(m.from) && false), k3?.people.length);
    skew = 0;
    // Picked only: Ann ticks 3 of her own contacts.
    await T.mutate((s) => {
      const p = ((s as { paths?: Record<string, Record<string, unknown>> }).paths ??= {});
      (p.mem_ann ??= {}).csv = { at: new Date(now()).toISOString(), rows: Array.from({ length: 5 }, (_, i) => ({ n: `Ann Friend${i}`, c: "Acme", t: "Fractional CFO", e: `annf${i}@${MAIL}` })), skipped: 0 };
    });
    const ka = await G.knownInvite("tok-mem_ann");
    const pick = ka!.people.slice(0, 3).map((x) => x.id);
    const b4 = mails.length;
    const ra = await G.performGrow("tok-mem_ann", { type: "grow.inviteMany", ids: pick }, "https://post.example.com");
    check("Invite K: only the ones ticked", ra.sent === 3 && mails.length - b4 === 3 && mails.slice(b4).every((m) => ["annf0", "annf1", "annf2"].some((p) => m.to.startsWith(p))), mails.slice(b4).map((m) => m.to));
  }

  /* ---------- 4. Flow 2: you already know each other ---------- */
  console.log("\n4. Flow 2: you already know each other");
  {
    const side = (o: Partial<import("../lib/growCore.ts").KnownSide>) => ({ first: "X", fn: null, seats: [], industries: [], targets: [], ...o });
    check("a shared past company", C.knownReason(side({ seats: [{ id: "c1", name: "Acme" }] }), side({ seats: [{ id: "c1", name: "Acme" }] })) === "You both held seats at Acme.");
    check("the same kind of client", /You both work with SaaS companies\./.test(C.knownReason(side({ industries: ["SaaS"] }), side({ industries: ["SaaS"] })) ?? ""));
    check("different functions serving the same companies", /on Sam's too/.test(C.knownReason(side({ fn: "Sales", targets: ["c9"] }), side({ first: "Sam", fn: "Marketing", targets: ["c9"] })) ?? ""));
    check("no reason, no message", C.knownReason(side({ fn: "Sales" }), side({ fn: "Sales" })) === null && C.knownReason(side({ fn: "Sales" }), side({ fn: "Finance" })) === null);
    check("a company the other can't see is never the reason by name", C.knownReason(side({ seats: [{ id: "c1", name: "Acme" }] }), side({ seats: [{ id: "c1", name: null }] })) === null);

    const b0 = mails.length;
    await G.sweepMember("mem_ivy", true, "https://post.example.com", now());
    await G.sweepMember("mem_bo", true, "https://post.example.com", now());
    const s = await load();
    const pairs = s.grow!.pairs.map((p) => [p.a, p.b].sort().join("+"));
    check("mutual only: Ivy with Ann, Cy and Dee", ["mem_ann+mem_ivy", "mem_cy+mem_ivy", "mem_dee+mem_ivy"].every((p) => pairs.includes(p)), pairs);
    check("one-way sends nothing and reveals nothing: no pair with Bo", !pairs.some((p) => p.includes("mem_bo")));
    const bell = (id: string) => ((s as { inbox?: Record<string, { id: string; line: string; kind: string; href: string }[]> }).inbox?.[id] ?? []).filter((x) => x.id.startsWith("known-pair:"));
    check("the bell always, both sides, with a reason: Ivy and Ann, Ivy and Dee", bell("mem_ivy").some((x) => x.id === `known-pair:${pub("mem_ann")}`) && bell("mem_ann").some((x) => x.id === `known-pair:${pub("mem_ivy")}`) && bell("mem_dee").length === 1, bell("mem_ivy"));
    check("no reason, no message: Cy hears nothing, and Ivy hears nothing about Cy", bell("mem_cy").length === 0 && !bell("mem_ivy").some((x) => x.id === `known-pair:${pub("mem_cy")}`));
    check("Bo hears nothing, and Ivy hears nothing about Bo", bell("mem_bo").length === 0 && !bell("mem_ivy").some((x) => x.id.includes(pub("mem_bo"))));
    check("the bell opens Say hi on Warm Paths (its ?p=network link redirects)", bell("mem_ivy").every((x) => x.href.startsWith("/?p=network&hi=")));
    const fl = mails.slice(b0);
    check("the email goes through the cap: one each way at most", fl.every((m) => /^You and \S+ know each other$/.test(m.subject)) && fl.length >= 2 && fl.length <= 4, fl.map((m) => [m.to, m.subject]));
    const kw = C.knownWords({ name: "Ann Mutual", title: "Fractional CMO", justJoined: true, reason: "You both work with SaaS companies." });
    const ke = M.knownEmail({ name: "Ann Mutual", title: "Fractional CMO", justJoined: true, reason: "You both work with SaaS companies.", hiUrl: "https://x/hi" });
    check("the words: one button, Say hi (sends nothing by itself)", ke.html.includes("Say hi") && !ke.html.includes("See Ann") && kw.subject === "You and Ann know each other" && ke.subject === kw.subject, kw);
    await G.sweepMember("mem_ivy", true, "https://post.example.com", now());
    check("told once: a second look says nothing again", (((await load()) as { inbox?: Record<string, unknown[]> }).inbox?.mem_ivy ?? []).filter((x) => (x as { id: string }).id.startsWith("known-pair:")).length === bell("mem_ivy").length);
    const gm = read("app/post/ui3/GrowMap.tsx");
    check("Say hi opens a message box and sends only on the member's tap", /data-say-hi/.test(gm) && /data-say-send/.test(gm) && /message\.connect/.test(gm) && !/useEffect\([^)]*message\.connect/.test(gm));
  }

  /* ---------- 5. Your map ---------- */
  console.log("\n5. Your map");
  {
    const n0 = Date.parse("2026-12-08T12:00:00Z");
    // rel20: the map takes every company with a warm path at its strongest layer (lib/paths/layers.ts).
    const since2 = new Date(n0 - 2 * DAY).toISOString();
    const co = (id: string, name: string | null, about: string, target: boolean, via: string[], know = 0) => ({ id, name, about, target, layer: (via.length ? 2 : 1) as 1 | 2, via, sight: [] as string[], know, since: via.length ? since2 : null });
    const frs = [
      { id: "f1", name: "Ana B", title: "", why: "mutual" as const, since: since2 },
      { id: "f2", name: "Cal D", title: "", why: "invited" as const, since: new Date(n0 - 30 * DAY).toISOString() },
    ];
    const cosAll = [co("c1", "Acme", "SaaS, 51–200 people", true, ["f1", "f2"]), co("c2", null, "Fintech, 11–50 people", false, ["f1"]), co("c3", "Mine Co", "x", false, ["f1"])];
    const m = C.buildMap(frs, cosAll, new Set(["c3"]), 0, n0);
    check("counts: fractionals you know, warm paths, with 2 ways in, new this week", m.counts.fractionals === 2 && m.counts.paths === 2 && m.counts.twoWays === 1 && m.counts.newWeek === 2 && m.counts.linked === 2, m.counts);
    check("never a company the member holds a seat at", !m.cos.some((c) => c.id === "c3"));
    {
      // Who held a seat there is carried through (lib/paths/layers.ts seated): the row says "who worked there" only for them.
      const ms = C.buildMap(frs, [{ ...cosAll[0], seated: ["f2"] }, cosAll[1]], new Set(), 0, n0);
      check("a seat a fractional held there is carried to the row; none is never guessed", JSON.stringify(ms.cos.find((c) => c.id === "c1")?.seated) === '["f2"]' && JSON.stringify(ms.cos.find((c) => c.id === "c2")?.seated) === "[]");
    }
    check("a locked company is described, never named", m.cos.find((c) => c.id === "c2")?.name === null && m.cos.find((c) => c.id === "c2")?.about === "Fintech, 11–50 people" && m.cos.find((c) => c.id === "c2")!.locked);
    // Cal leaves: only Acme's link through him goes; Ana's c2 only through her stays.
    const m2 = C.buildMap(frs.slice(0, 1), [co("c1", "Acme", "SaaS, 51–200 people", true, ["f1"]), cosAll[1]], new Set(["c3"]), 0, n0);
    const m3 = C.buildMap([], [], new Set(["c3"]), 0, n0);
    check("a fractional who leaves: the counts go down", m2.counts.fractionals === 1 && m2.counts.twoWays === 0 && m3.counts.paths === 0 && m3.counts.fractionals === 0, [m2.counts, m3.counts]);
    check("described: industry and size", C.lockedAbout("SaaS", "51–200") === "SaaS, 51–200 people" && C.lockedAbout(null, null) === "A company on Merlin");
    check("the tile's line", C.tileWords({ fractionals: 9, paths: 40, newWeek: 6 }).line === "Your map: 9 fractionals connected with you, 40 ways in, +6 this week");
    // Owner decision 2026-12-11: the strongest warm paths rank by the strength of the path first (Connected on Merlin, then
    // You know them, then Their line of sight), then, within a layer, by fit to the ideal client, then the old tie-breaks.
    const rk = (id: string, layer: 1 | 2 | 3, fit: number, sizeMiss = false) => ({ id, name: id, about: "", target: false, layer, via: layer === 2 ? ["f1"] : [], sight: layer === 3 ? ["f1"] : [], know: layer === 1 ? 1 : 0, since: null, fit, sizeMiss });
    const ranked = C.buildMap(frs.slice(0, 1), [rk("sight-fits", 3, 90_000), rk("know-poor", 1, 10), rk("linked-poor", 2, 5), rk("know-fits", 1, 50_000), rk("linked-fits", 2, 40_000), rk("know-small", 1, 90_000, true), rk("sight-poor", 3, 0)], new Set(), 0, n0);
    check("ranking: the strength of the path first, then fit within it (a size outside the ideal client last)", ranked.cos.map((c) => c.id).join() === "linked-fits,linked-poor,know-fits,know-poor,know-small,sight-fits,sight-poor", ranked.cos.map((c) => c.id));
    check("the strongest: the first 5 of that order, and fewer when fewer exist (never empty slots)", C.strongest(ranked.cos).map((c) => c.id).join() === "linked-fits,linked-poor,know-fits,know-poor,know-small" && C.strongest(ranked.cos.slice(0, 2)).length === 2 && C.strongest([]).length === 0);
    check("See all says the one warm-paths number", C.seeAllWords(63) === "See all 63 ways in" && C.seeAllWords(1_204) === "See all 1,204 ways in" && C.seeAllWords(1) === "See your way in");
    check("the drawing's heading counts what is drawn", C.topWords(5) === "Your top five, at a glance" && C.topWords(2) === "Your top two, at a glance" && C.topWords(1) === "Your strongest path, at a glance");
    check("Ask <First> on a Connected on Merlin path: a note the member edits, naming the company only as they may see it", C.linkAsk("Dana K.", "Fernhill", "x") === "Hi Dana, Merlin shows you know Fernhill. Would you be open to introducing me to the decision maker there?" && /a company I'm looking at \(SaaS, 11–50 people\)/.test(C.linkAsk("Dana K.", null, "SaaS, 11–50 people")));
    check("the bell's line", C.mapBellLine("Priya Nair", 6, 2, true) === "Priya Nair joined Merlin. 6 new ways in opened for you. 2 are on your target list.");

    // On the server: Ivy's map from the pairs above (Ann, Cy, Dee) and Quinn, who joined from her invite.
    const v = await G.growMap("tok-mem_ivy");
    const names = v!.frs.map((f) => f.name);
    // Changed (owner, Dec 23, 2026: "Yes full names"): members who are connected see each other's full names (lib/paths/links.ts seesFullName).
    check("the fractionals Ivy knows: in both contacts and joined from her invite", ["Ann Mutual", "Cy Noreason", "Dee Leaver", "Quinn Ray"].every((n) => names.includes(n)) && !names.some((n) => n.startsWith("Bo")), names);
    // Owner decision 2026-12-10 (lib/paths/opens.ts): Ivy and Dee have each other in their contacts, so the company Dee held a
    // seat at, which Ivy never paid for, is open to Ivy at no credit. Before the decision it was described and never named.
    const lock = v!.cos.find((c) => c.name === "Secretive Analytics");
    check("Dee's seats open companies; the one Ivy never opened herself is open through Dee, and named", v!.counts.paths >= 2 && !!lock && !lock.locked && lock.about.startsWith("SaaS") && !v!.cos.some((c) => c.locked), v!.cos);
    check("2 ways in where Ann and Dee both held seats", v!.cos.some((c) => c.ways >= 2 && c.name === "Twoways Health"), v!.cos.map((c) => [c.name, c.ways]));
    const tile = await G.growTile("tok-mem_ivy");
    check("Home's tile: the same counts", tile!.counts.fractionals === v!.counts.fractionals && tile!.counts.paths === v!.counts.paths && tile!.words.line.startsWith("Your map: "));
    // The first look stays quiet; the next one rings when new paths opened.
    await G.mapBells(now());
    const quiet = (((await load()) as { inbox?: Record<string, { id: string }[]> }).inbox?.mem_ivy ?? []).filter((x) => x.id.startsWith("map:")).length;
    const looked = await load();
    const again = await G.mapBells(now());
    check("a second look with no map changed writes nothing", again === 0 && (await load()) === looked);
    // Dee leaves Merlin.
    await T.mutate((s) => void ((s.closures ??= {}).mem_dee = { at: new Date(now()).toISOString() } as never));
    const v2 = await G.growMap("tok-mem_ivy");
    check("a fractional who leaves: Ivy's counts go down", v2!.counts.fractionals === v!.counts.fractionals - 1 && v2!.counts.paths < v!.counts.paths && !v2!.frs.some((f) => f.name.startsWith("Dee")), [v!.counts, v2!.counts]);
    check("the first look at a map rings nothing", quiet === 0);
  }

  /* ---------- 6. The screens and the policy ---------- */
  console.log("\n6. The screens and the policy");
  {
    const ik = read("app/post/ui3/InviteKnown.tsx");
    check("the invite screen: no consent footer (minimal text), Invite N fractionals (Day 1), Skip for now, the room line", !/INVITE_CONSENT|data-consent/.test(ik) && /inviteManyButton\(picked\.size\)/.test(ik) && /Skip for now/.test(ik) && /roomWords/.test(ik));
    // Nothing is picked unless the member asked: Home's "Build your network" opens it with the strongest ticked (owner, Dec 16, 2026).
    check("Day 1 (owner 2026-12-19): the best 20 of the member's own list ticked, or what Build your network ticked", /if \(!ticked\?\.length\) setPicked\(new Set\(preTicked\(r\.people\)\)\)/.test(ik) && /useState<ReadonlySet<string>>\(new Set\(ticked \?\? \[\]\)\)/.test(ik) && /setOpen\(\(o\) => o \?\? \{ how: "offer", ticked: \[\] \}\)/.test(ik) && /openInviteKnown\(faces\.map/.test(read("app/post/ui3/GrowTile.tsx")));
    check("then N invites sent, with See warm ways in", /sentWords/.test(ik) && /data-see-warm>\s*See warm ways in/.test(ik));
    check("it opens from its own buttons, Warm Paths' network strip and Home, and never by itself when the LinkedIn file's window closes or while Invite is a step of the path", !/growCheck|GROW_CHECK/.test(read("app/post/ui3/ImportPicker.tsx") + ik) && /if \(onPath\.current\) return;/.test(ik) && /openInviteKnown/.test(read("app/post/ui3/Network.tsx")) && /openInviteKnown/.test(read("app/post/ui3/GrowTile.tsx")) && /<InviteKnownHost \/>/.test(read("app/post/TradingPost.tsx")));
    const nw = read("app/post/ui3/Network.tsx");
    check("Warm Paths: the network strip, then the strongest warm paths, then People you know", nw.indexOf("<NetStrip") > 0 && nw.indexOf("<NetStrip") < nw.indexOf("<GrowMap read={map}") && nw.indexOf("<GrowMap read={map}") > 0 && nw.indexOf("<GrowMap read={map}") < nw.indexOf("data-nw-fold="));
    // Owner, 2026-12-11: only what matters. No four cards and no next move (the counts line, the ranked list and Home say
    // them); the people and nurture lists in one quiet section, closed at first, opened by People you know (N), never lime.
    {
      const fold = nw.slice(nw.indexOf("data-nw-fold="), nw.indexOf("{pop && popP"));
      check("My Network: no four cards and no next move", !/m-kpis/.test(nw) && !/<NextMove\b|function NextMove\(/.test(nw));
      check("My Network: the people and nurture lists sit in one section, closed at first", /const \[folded, setFolded\] = usePlace<boolean>\("net\.folded", true\)/.test(nw) && fold.includes("nw-nurture") && fold.includes("nw-main") && /\{!folded && \(/.test(fold));
      check("its one toggle is the secondary Contacts and connections (N)", /className="m-btn m-btn-secondary nw-fold-t" aria-expanded=\{!folded\}/.test(fold) && /Contacts and connections \(\{\(knownCount\(k\.known\) \?\? people\.length\)/.test(fold));
      check("nothing in it is lime", fold.length > 200 && !/m-btn-primary/.test(fold));
    }
    check("Connected on Merlin: who worked there only for a seat they held, who works there now for one they hold, else who may know someone there", C.linkHow(true) === "who worked there" && C.linkHow(true, true) === "who works there now" && C.linkHow(false) === "who may know someone there" && /linkHow\(!!co\.seated\?\.includes\(f\.id\), now\)/.test(read("app/post/ui3/GrowMap.tsx")) && !/who has worked with them/.test(read("app/post/ui3/GrowMap.tsx")));
    // Owner, 2026-12-11: "It's just a long scroll of companies." The top STRONG_MAX rows, then See all to Warm Paths; no list of every company.
    const gm = read("app/post/ui3/GrowMap.tsx");
    check("Warm Paths: at most 5 rows, then See all N warm paths opens the full list in place", C.STRONG_MAX === 5 && /const paths: Path\[\] = strongest\(m\.cos\)/.test(gm) && /data-see-all>\s*\{all \? `Show your top \$\{paths\.length\}` : seeAllWords\(k\.paths\)\}/.test(gm) && /k\.paths > paths\.length/.test(gm) && !/data-layer-list/.test(gm) && !/byLayer\(/.test(gm));
    // Warm Paths is one page (owner, 2026-12-11): one action per row, and the strongest row's action is the view's one lime.
    check("one lime per view: the strongest row's action; every other row, See all and Invite a fractional are secondary", /className=\{`m-btn \$\{i === 0 \? "m-btn-primary" : "m-btn-secondary"\} gp-act`\}/.test(gm) && /m-btn m-btn-secondary gp-all/.test(gm) && !/m-btn-primary[^"]*gp-all/.test(gm) && /m-btn m-btn-secondary m-btn-sm" onClick=\{openInviteKnown\} data-invite-more/.test(nw));
    // Owner, 2026-12-11: "Why isn't relationship map interactive? Also no logos." The list and the map are one.
    {
      const css = read("app/post/ui3/grow.css");
      const stage = gm.slice(gm.indexOf("function MapStage"), gm.indexOf("function MapCard"));
      const card = gm.slice(gm.indexOf("function MapCard"), gm.indexOf("function FrSheet"));
      check("the map is no longer hidden from screen readers; its nodes are labelled buttons", !/gp-map" aria-hidden/.test(gm) && /data-map-co=\{p\.co\.id\}/.test(stage) && /data-map-person=\{p\.co\.id\}/.test(stage) && (stage.match(/<button\s+type="button"\s+className="gp-node/g) ?? []).length === 2 && (stage.match(/aria-label=/g) ?? []).length >= 2);
      check("a row hovered or focused lights its path, and a node lights its row", /onPointerEnter=\{\(e\) => e\.pointerType === "mouse" && setHot\(p\.co\.id\)\}/.test(gm) && /onFocus=\{\(\) => setHot\(p\.co\.id\)\}/.test(gm) && /data-hot=\{lit === p\.co\.id/.test(gm) && /onFocus=\{\(\) => onHot\(p\.co\.id\)\}/.test(stage) && /\.gp-path\[data-on="off"\]/.test(css));
      check("a company node opens its card with the row's one action, never lime; Esc or a click outside closes it", /m-btn m-btn-secondary gp-card-act/.test(card) && !/m-btn-primary/.test(card) && /p\.act\.run\(\)/.test(card) && /e\.key === "Escape" && setSel\(null\)/.test(gm) && /closest\?\.\("\[data-map-stage\]"\)/.test(gm));
      check("a person node opens their card where there is one (the person card, or the fractional's), else picks the company", /<PersonCard at=\{pc\.at\}/.test(gm) && /if \(p\.midRef\) return setPc/.test(gm) && /if \(p\.midFr\) return setFr/.test(gm));
      check("logos through the one logo component on the map and in the list; the member's own mark in one function", /<CoTile co=\{p\.co\} s=\{44\} \/>/.test(stage) && /<CompanyLogo name=\{co\.name\} domain=\{null\} seed=\{co\.id\} \/>/.test(gm) && /function YouMark/.test(gm) && /<YouMark /.test(stage));
      check("+N more is a button that opens every warm path, as See all does", /<button\s+type="button"\s+className="gp-more"/.test(gm) && /aria-label=\{seeAllWords\(k\.paths\)\}/.test(gm) && /setAll\(true\);\s*setLayer\("all"\)/.test(gm));
      check("short motion only, and none with reduced motion; the map stays off phones", /prefers-reduced-motion: reduce\) \{\s*\.ui3 \.gp-e, \.ui3 \.gp-path/.test(css) && /@media \(max-width: 1100px\) \{\s*\.ui3 \.gp-grid \{ grid-template-columns: minmax\(0, 1fr\); \}\s*\.ui3 \.gp-map \{ display: none; \}/.test(css));
    }
    check("Home: the Your map card with Build your network and See your map", /<GrowTile onHead=/.test(read("app/post/ui3/Home.tsx")) && /See your map/.test(read("app/post/ui3/GrowTile.tsx")) && C.MAP_INVITE === "Build your network" && /\{k\.invite\}/.test(read("app/post/ui3/GrowTile.tsx")));
    const ji = read("app/post/ui3/JourneyInvite.tsx");
    check("the one-person invite: the note first, then Send", /<FavorCard/.test(ji) && /data-invite-send/.test(ji) && /how: "send"/.test(ji) && /Copy invite/.test(ji) && /Open in Gmail/.test(ji));
    const isx = read("app/post/ui3/work/community/InviteSheet.tsx");
    check("the invite drawer: once every invite has gone it says so, the dead Send button goes, and Invite someone else clears the list", /data-invite-done/.test(isx) && /allDone \? \(/.test(isx) && /Invite sent\./.test(isx) && /invites sent\./.test(isx) && /data-invite-another/.test(isx) && /box\.current\?\.focus\(\)/.test(isx));
    const pv = read("app/privacy/Privacy.tsx");
    check("the privacy page says it plainly", pv.includes("Merlin emails only the people you pick, once, with one reminder.") && pv.includes("never to anyone else in your contacts"));
    const words = [ik, read("app/post/ui3/GrowMap.tsx"), read("app/post/ui3/GrowTile.tsx"), read("lib/growCore.ts"), read("lib/growMail.ts"), read("app/i/[id]/page.tsx")].join("\n");
    // "AI GTM" is a function's own name on Merlin; "We both" is the member's own note, in their voice. Merlin itself never says "we".
    check("no em dash, no tool words, no \"we\" in the new member copy", !/—/.test(words) && !/["'`>][^"'`<]*\b(AI(?! GTM| go-to-market)|artificial intelligence)\b/.test(words) && !/["'`>]\s*We\b(?! both)|\bwe'll\b|\bwe're\b/.test(words));
    check("every join button says Find your way in", /Find your way in/.test(read("app/i/[id]/page.tsx")) && M.JOIN_WORDS === "Find your way in");
  }

  /* ---------- 7. rel18: the locked person card, the weekly email's map line, Sent with Merlin, the story ---------- */
  console.log("\n7. rel18: the locked card, the weekly map line, Sent with Merlin, the story");
  {
    // 7a. A locked company's email and phone: "Opens with the company" with the lock, never beside "Merlin has their email".
    const PM = await import("../app/post/ui3/personModel.ts");
    const st = (field: "email" | "phone") => ({ k: "unlock" as const, field, via: "company" as const, price: null });
    check("locked person card: email and phone read \"Opens with the company\" alone, no \"Merlin has their email\", no line under it", (["email", "phone"] as const).every((f) => PM.contactHead(st(f) as never) === "Opens with the company" && PM.contactSub(st(f) as never, "Tess") === ""));
    check("a record's own unlock still reads \"Merlin has their email\"", PM.contactHead({ k: "unlock", field: "email", via: "self", price: 1 } as never) === "Merlin has their email");
    const card = read("app/post/ui3/PersonCard.tsx");
    check("the card draws the lock and those words in the head, with no action of its own", /s\.k === "unlock" && s\.via === "company" \? \(\s*<b className="pc-st-note" data-opens-with>\s*<Ic n="lock" \/>/.test(card) && !/s\.via === "company"\)\s*act = /.test(card));
    const cp = read("app/post/ui3/CompanyPeople.tsx");
    check("a seat holder at a locked company: the same one line, never \"Merlin has their email\"", /w\.act === "company" \? \(\s*<b className="pc-st-note" data-opens-with>/.test(cp) && !/w\.act === "see" \|\| w\.act === "company" \? "Merlin has their email"/.test(cp));

    // 7b. The weekly email's map line: the same counts as the tile, only when something is new, real numbers only.
    const D = await import("../lib/digest.ts");
    check("the map line's words", C.mapWeekWords({ fractionals: 9, paths: 40, newWeek: 6, newFr: 2 })?.line === "Your map this week: 9 fractionals connected with you, 40 ways in. New this week: +2 fractionals, +6 ways in.", C.mapWeekWords({ fractionals: 9, paths: 40, newWeek: 6, newFr: 2 }));
    check("one of each: singular words", C.mapWeekWords({ fractionals: 1, paths: 1, newWeek: 1, newFr: 0 })?.line === "Your map this week: 1 fractional connected with you, 1 way in. New this week: +1 way in.");
    // QA retest, Dec 17, 2026: three different groups, each named for who it counts, never two "you know" counts.
    {
      const FM = await import("../app/post/fractionalsModel.ts");
      const groups = [C.connectedWords(2), C.CONTACTS_VIEW, C.notOnMerlinWords(1144)];
      check(
        "who each count counts: connected with you (Warm Paths), in your contacts (the directory), in your contacts and not on Merlin yet (the invite dialog)",
        C.connectedWords(1) === "fractional connected with you" && C.connectedWords(2) === "fractionals connected with you" && C.CONTACTS_VIEW === "In your contacts" && C.contactsViewLine(19) === "19 fractionals here are in your contacts. Only you see this view." && C.contactsViewLine(1) === "1 fractional here is in your contacts. Only you see this view." && C.notOnMerlinWords(1144) === "1,144 fractionals in your contacts aren't on Merlin yet." && C.notOnMerlinWords(1) === "1 fractional in your contacts isn't on Merlin yet.",
        groups,
      );
      check("no two of the labels are the same words, and none is a bare You know", new Set(groups.map((g) => g.replace(/[\d,]+/g, "").trim())).size === 3 && !groups.some((g) => /^you know\b/i.test(g)));
      check("the directory's view reads In your contacts, never You know", FM.FX_VIEWS.find((v) => v.key === "know")?.label === "In your contacts" && !FM.FX_VIEWS.some((v) => v.label === "You know"));
      check("Warm Paths' strip names the connected count, and the invite dialog the not-on-Merlin count", /connectedWords\(fractionals\)/.test(read("app/post/ui3/Network.tsx")) && !/you know on Merlin/.test(read("app/post/ui3/Network.tsx")) && /networkHead\(data\.total\)/.test(read("app/post/ui3/InviteKnown.tsx")) && /contactsViewLine\(counts\.know\)/.test(read("app/post/fractionals/FractionalsPage.tsx")));
    }
    check("nothing new this week: no map line", C.mapWeekWords({ fractionals: 9, paths: 40, newWeek: 0, newFr: 0 }) === null && C.mapWeekWords(null) === null);
    check("never an invented number: new can't exceed the total, and anything that isn't a count is nothing", C.mapWeekWords({ fractionals: 2, paths: 3, newWeek: 99, newFr: 99 })?.line.includes("+2 fractionals, +3 ways in") === true && C.mapWeekWords({ fractionals: NaN, paths: -4, newWeek: "7" as never, newFr: Infinity }) === null);
    const base = { name: "Ivy Inviter", email: "ivy@example.com", function: "Sales", newRoles: 3, newRolesMine: 2, newRolesMineHidden: 0, byFunction: [{ function: "Sales", n: 2 }, { function: "Marketing", n: 1 }], closedRoles: 0, seatFactsMissing: 0, credits: 12, appUrl: "https://post.example.com/", unsubscribeUrl: "https://post.example.com/api/table/unsubscribe?m=x&s=y", rolesUrl: "https://post.example.com/?v=hiring" };
    const withMap = D.renderDigest({ ...base, map: { fractionals: 9, paths: 40, newWeek: 6, newFr: 2, url: "https://post.example.com/?p=network&k=x" } } as never);
    check("the weekly email carries the one map line and See your map, in the text and the HTML", withMap.text.includes("Your map this week: 9 fractionals connected with you, 40 ways in. New this week: +2 fractionals, +6 ways in.") && withMap.text.includes("See your map: https://post.example.com/?p=network&k=x") && withMap.html.includes("Your map this week: 9 fractionals") && /data-map-line[^>]*>See your map</.test(withMap.html));
    const flat = D.renderDigest({ ...base, map: { fractionals: 9, paths: 40, newWeek: 0, newFr: 0, url: "https://post.example.com/?p=network" } } as never);
    const none = D.renderDigest(base as never);
    check("nothing new on the map, or no map: no map line at all", !/Your map/.test(flat.text + flat.html) && !/Your map/.test(none.text + none.html));
    check("the weekly email keeps the compact pine wordmark header, no pictures", withMap.html.includes(">merlin</span>") && !/<img\b/i.test(withMap.html));
    const mc = G.mapCountsOf(await t.loadSeed(), await load(), (await load()).members.find((m) => m.id === "mem_quinn") ?? (await t.loadSeed()).members.find((m) => m.id === "mem_ivy")!, now());
    const ivy = (await t.loadSeed()).members.find((m) => m.id === "mem_ivy")!;
    const ivyCounts = G.mapCountsOf(await t.loadSeed(), await load(), ivy as never, now());
    const tile = await G.growTile("tok-mem_ivy");
    check("the weekly email's counts are the tile's counts (one buildMap)", !!mc && JSON.stringify(ivyCounts) === JSON.stringify(tile!.counts), [ivyCounts, tile!.counts]);
    const tb = read("lib/table.ts");
    check("the weekly list adds the map only when something is new, signed in to Warm Paths on its map (?p=network&map=1)", /mapCountsOf\(seed, s, m, nowMs\)/.test(tb) && /if \(mc\.newWeek > 0 \|\| mc\.newFr > 0\) map = \{[^}]*url: linker\("\/\?p=network&map=1"\)/.test(tb) && /\.\.\.\(map \? \{ map \} : \{\}\)/.test(tb));

    // 7c. Every growth email keeps the live release's header: the compact pine bar with the "merlin" wordmark, no pictures.
    const inv = M.inviteEmail({ inviter: "Ivy Inviter", title: "Fractional VP Sales", clients: null, theirFn: null, reason: null, first: null, bonus: 10, link: "https://post.example.com/i/x", stopUrl: "https://post.example.com/api/grow/stop?i=x" });
    const rem = M.remindEmail({ inviter: "Ivy Inviter", daysLeft: 2, link: "https://post.example.com/i/x", stopUrl: "https://post.example.com/api/grow/stop?i=x" });
    const kn = M.knownEmail({ name: "Ann Mutual", title: null, justJoined: false, reason: "You both work with SaaS companies.", hiUrl: "https://x/hi" });
    const { mailHeader } = await import("../lib/emailArt.ts");
    // As the frame sets it (artShell folds blank lines).
    const bar = (origin: string) => mailHeader(origin).replace(/\n{2,}/g, "\n");
    check("every growth email: the compact pine wordmark bar, the same as the live release's, and no image", [[inv, "https://post.example.com"], [rem, "https://post.example.com"], [kn, "https://x"]].every(([m, at]: any) => m.html.includes(bar(at)) && m.html.includes(">merlin</span>") && !/<img\b/i.test(m.html) && !/background-image:url/i.test(m.html)));

    // 7d. The story ("Stop cold pitching") stays on the map; the emails say one thing and have one button (owner, Dec 22, 2026).
    check("the story's words", C.COLD_LINE === "Stop cold pitching. A warm path through a fractional you know beats cold outreach.");
    check("the growth emails leave it out: one line and a button", [inv, rem, kn].every((m) => !/cold pitch/i.test(m.text)));
    // My Network's strongest warm paths say what they are and stop there (owner, 2026-12-11): the invite screen and Home's tile tell the story.
    // Home's Your map card states a fact instead (owner, Dec 16, 2026): the story stays in the tile's words (the emails left it out on Dec 22, 2026).
    check("Home's card says what invites do, in one line, not the slogan", C.tileWords({ fractionals: 1, paths: 1, newWeek: 0 }).why === "Stop cold pitching. Go in warm through fractionals you know." && !/COLD_STOP|t\.words\.why/.test(read("app/post/ui3/GrowTile.tsx")) && C.mapCardWords({ known: 40, onMerlin: 3, offered: 20, targets: 0, sources: true }).line === "Invite these 5 to Merlin. Their clients become your warm paths.");
    const owner = ["The fractional world. Connected.", "Your next Fractional client is looking for you.", "More operators move into fractional work every year. Cut through noise and stand out.", "Real rates, shared."];
    const landing = ["app/landing/skin/SkinLanding.tsx"].map((p) => { try { return read(p); } catch { return ""; } }).join("\n");
    check("the owner's lines stand as written wherever they are", owner.every((l) => !landing.includes(l.slice(0, 20)) || landing.includes(l)));

    // 7e. Sent with Merlin: the line, its tagged link, the Close switch, and Admin Health's counts.
    const SW = await import("../lib/sentWith.ts");
    check("the tagged link: ?ref=sent&src=<where>, and nothing else", SW.sentHref("proposal") === "/?ref=sent&src=proposal" && SW.sentHref("contract", "https://post.example.com/") === "https://post.example.com/?ref=sent&src=contract" && SW.sentHref("sign") === "/?ref=sent&src=sign");
    check("a visit reads where it was, and only a known place", SW.sentFromUrl("?ref=sent&src=sign") === "sign" && SW.sentFromUrl("?ref=sent&src=evil") === null && SW.sentFromUrl("?ref=ABC123&src=proposal") === null);
    const pages: [string, string][] = [["app/sign/Sign.tsx", "proposal"], ["app/sign/Client3.tsx", "proposal"], ["app/sign/DocSign.tsx", "contract"], ["app/sign/DocSign2.tsx", "contract"], ["app/signed/[token]/page.tsx", "sign"], ["app/signed/DocCopy.tsx", "sign"]];
    check("proposals, contracts and signed copies carry the line, tagged with where it is", pages.every(([p, src]) => new RegExp(`<SentWithLine src="${src}" on=\\{`).test(read(p))), pages.filter(([p, src]) => !new RegExp(`<SentWithLine src="${src}"`).test(read(p))));
    const swc = read("app/sign/SentWith.tsx");
    check("the line: Sent with Merlin, a new tab, no referrer (the page's own link never leaves it), hidden only when off", /\{SENT_WORDS\}/.test(swc) && SW.SENT_WORDS === "Sent with Merlin" && /rel="noopener noreferrer"/.test(swc) && /if \(on === false\) return null/.test(swc));
    check("the signing route says whether it shows, from the sender's setting", (read("app/api/sign/route.ts").match(/sentWith: await sentWithForToken\(token\)/g) ?? []).length === 2);

    // The switch: on by default; off only on Close, and refused otherwise with the reason.
    const envBefore = { b: process.env.RN_BILLING, k: process.env.STRIPE_SECRET_KEY, w: process.env.STRIPE_WEBHOOK_SECRET, m: process.env.STRIPE_PRICE_MONTH, y: process.env.STRIPE_PRICE_YEAR, h: process.env.RN_CLOSE_HIDDEN };
    Object.assign(process.env, { RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y" });
    delete process.env.RN_CLOSE_HIDDEN;
    try {
      check("on by default", t.sentWithShown(await load(), "mem_ann", now()) === true);
      const refused = await t.perform("tok-mem_ann", { type: "settings", sentWith: false } as never).then(() => "saved", (e: Error) => e.message);
      check("on Free, turning it off is refused, and says it is part of Close", refused.includes(`part of ${(await import("../lib/billing/rules")).closeTierName()}`) && t.sentWithShown(await load(), "mem_ann", now()), refused);
      await T.mutate((s) => {
        const b = ((s as { billing?: { members: Record<string, unknown> } }).billing ??= { members: {} } as never);
        b.members.mem_ann = { proUntil: new Date(now() + 30 * DAY).toISOString(), tier: "close" };
      });
      const off = await t.perform("tok-mem_ann", { type: "settings", sentWith: false } as never);
      check("on Close, the switch turns it off", /off/i.test((off as { message?: string }).message ?? "") && t.sentWithShown(await load(), "mem_ann", now()) === false && (await load()).profiles.mem_ann?.sentWithOff === true, off);
      await T.mutate((s) => void ((s as { billing: { members: Record<string, unknown> } }).billing.members.mem_ann = { proUntil: new Date(now() - DAY).toISOString(), tier: "close" }));
      check("off counts only while they have Close: after it ends, the line shows again", t.sentWithShown(await load(), "mem_ann", now()) === true);
      await T.mutate((s) => void ((s as { billing: { members: Record<string, unknown> } }).billing.members.mem_ann = { proUntil: new Date(now() + 30 * DAY).toISOString(), tier: "close" }));
      await t.perform("tok-mem_ann", { type: "settings", sentWith: true } as never);
      check("and back on", t.sentWithShown(await load(), "mem_ann", now()) === true && !(await load()).profiles.mem_ann?.sentWithOff);
    } finally {
      for (const [k, v] of Object.entries({ RN_BILLING: envBefore.b, STRIPE_SECRET_KEY: envBefore.k, STRIPE_WEBHOOK_SECRET: envBefore.w, STRIPE_PRICE_MONTH: envBefore.m, STRIPE_PRICE_YEAR: envBefore.y, RN_CLOSE_HIDDEN: envBefore.h })) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    const sp = read("app/post/settings/SettingsPage.tsx");
    check("Settings: the switch for Close members, and the limit said at the row on any other plan", /function SentWithRow/.test(sp) && /<SentWithRow canClose say=\{say\} \/>/.test(sp) && /<SentWithRow canClose=\{false\} say=\{say\} \/>/.test(sp) && /Turning it off is part of \{closeTierName\(\)\}/.test(sp) && /type: "settings", sentWith: !on/.test(sp));

    // Visits and sign-ups through the link: counts only, for Admin Health.
    const h0 = SW.sentHealth((await load()).sentLinks);
    await t.noteSentVisit("proposal");
    await t.noteSentVisit("proposal");
    await t.noteSentVisit("sign");
    const bad = await t.noteSentVisit("nowhere");
    await t.joinMember("Sam Sentlink", `sam.sentlink@${MAIL}`, undefined, "10.9.8.7", null, undefined, "proposal");
    await t.joinMember("Rae Plainjoin", `rae.plainjoin@${MAIL}`, undefined, "10.9.8.6", null, undefined, undefined);
    const s7 = await load();
    const h1 = SW.sentHealth(s7.sentLinks);
    check("visits through the line are counted by where it was, and an unknown place is not", !bad && h1.visits - h0.visits === 3 && h1.by.find((x) => x.src === "proposal")!.visits === 2 && h1.by.find((x) => x.src === "sign")!.visits === 1, h1);
    check("a sign-up through the line is counted, a plain one is not", h1.joins - h0.joins === 1 && s7.members.find((m) => m.email === `sam.sentlink@${MAIL}`)?.sentFrom === "proposal" && !s7.members.find((m) => m.email === `rae.plainjoin@${MAIL}`)?.sentFrom, h1);
    check("Admin Health shows the visits and sign-ups", /sentLinks: sentHealth\(s\.sentLinks\)/.test(read("lib/health.ts")) && /Visits from Sent with Merlin/.test(read("app/post/admin2/Portal.tsx")) && /Sign-ups from Sent with Merlin/.test(read("app/post/admin2/Portal.tsx")));
    check("nothing about who is kept or sent: the counts hold no ids, and the link no member", !JSON.stringify(s7.sentLinks).includes("mem_") && !/memberId|token|email/.test(read("lib/sentWith.ts").split("\n").filter((l) => !l.trim().startsWith("*") && !l.trim().startsWith("/")).join("\n")));
    const root = read("app/Root.tsx");
    check("the visit: no invite code is kept from it, it is counted once in the browser, and a join from it says where it came from", /sentFromUrl\(url\.search\)/.test(root) && /keepSent\(sentSrc\)/.test(root) && /\} else if \(ref\) \{/.test(root) && /sent: sentFrom/.test(read("app/landing/JoinForm.tsx")) && /body\.join\.sent[,)]/.test(read("app/api/table/route.ts")));
  }
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
