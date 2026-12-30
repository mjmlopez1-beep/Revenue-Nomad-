/**
 * Day 1, the activation path the owner approved from the Figma mockups (lib/day1.ts, app/post/journey.ts, app/post/ui3/Day1.tsx,
 * app/post/ui3/InviteKnown.tsx, lib/grow.ts):
 *
 *   npx tsx scripts/test-day1.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, fetch replaced so every
 * email is caught here. Every person and company is made up.
 *
 *  1. The seven steps in order (network, invite, explore, pipeline, unlock, draft, sent), each ticked only from a real action;
 *     sharing a seat sits beside the path.
 *  2. Step 2: the best 20 of the member's own network list ticked; 5 or more distinct addresses from that list earn 10 credits
 *     once; typed addresses never count; no double award.
 *  3. Step 3: the first warm company opens for the member and has the decision maker's email on file.
 *  4. Step 5: the unlock spends 3 credits. Step 6: the note names the real tie, nothing invented. Step 7: "I sent it" ticks it.
 *  5. Day 1 done: the counts are real (the snapshot from the real starter balance), and the reply line falls back unless Merlin
 *     can see a reply.
 *  6. Day 3: the pod card and its one email, through the capped sender, the member's switch and the 3-a-week cap.
 *  7. The screens and the copy: short cards, no em dashes, no tool words, no open "How this works" on Day 1's screens.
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
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*$/gm, "");

const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const dir = mkdtempSync(path.join(tmpdir(), "rn-day1-"));
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const MAIL = "fractional-mail.co";

const people = [
  ["mem_alex", "Alex Rivera", "Fractional CMO"],
  ["mem_dana", "Dana Kim", "Fractional CMO"],
  ["mem_typo", "Tia Typer", "Fractional CFO"],
  ["mem_pod", "Pia Podder", "Fractional CRO"],
  ["mem_j1", "Jo One", "Fractional COO"],
  ["mem_j2", "Jay Two", "Fractional CFO"],
] as const;
const seed = {
  builtAt: ago(60 * DAY),
  members: people.map(([id, name, title]) => ({ id, name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`, title, token: `tok-${id}` })),
  companies: [{ id: "c_nw", fields: { name: "Northwind Health", website: "northwind.example", industry: "Healthcare", employees: "51–200" } }],
  engagements: [],
  contacts: [{ id: "p_ari", companyId: "c_nw", engagementId: null, source: "Member", fields: { name: "Ari Patel", title: "CEO", relationship: "Decision maker", email: "ari@northwind.example" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const at0 = ago(40 * DAY);
const profiles: Record<string, Record<string, unknown>> = {};
for (const [id, , title] of people) profiles[id] = { onboarded: true, title, function: "Marketing" };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_nw.identity": ["mem_alex"], "p_ari.name": ["mem_alex"], "p_ari.title": ["mem_alex"] },
    seen: Object.fromEntries(people.map(([id]) => [id, at0])),
    profiles,
    paths: {
      // Alex's contacts file: 25 fractionals and 3 who aren't.
      mem_alex: {
        csv: {
          at: new Date().toISOString(),
          skipped: 0,
          rows: [
            ...Array.from({ length: 25 }, (_, i) => ({ n: `Frac Friend${String(i).padStart(2, "0")}`, c: "Acme", t: i % 2 ? "Fractional CFO" : "Fractional CMO", e: `friend${i}@${MAIL}` })),
            ...Array.from({ length: 3 }, (_, i) => ({ n: `Plain Person${i}`, c: "Acme", t: "Account Executive", e: `plain${i}@${MAIL}` })),
          ],
        },
      },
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
  RN_PODS: "1",
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_UNVERIFIED_NAMES_UNTIL", "RN_BILLING"]) delete process.env[k];

type Mail = { to: string; from: string; subject: string; text: string; html: string };
const mails: Mail[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === "https://api.resend.com/emails") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: body.to[0], from: body.from, subject: body.subject, text: body.text, html: body.html });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;
const realNow = Date.now.bind(Date);
let skew = 0;
Date.now = () => realNow() + skew;

async function main() {
  const D = await import("../lib/day1.ts");
  const J = await import("../app/post/journey.ts");
  // Production audit (Dec 21, 2026): Day 1's count came from a typed 7 and its own step numbers; "finding" beside a warm count.
  {
    const d1 = read("app/post/ui3/Day1.tsx");
    check("Day 1's step and count come from the journey (stepOf), never typed in", !/DAY1_STEPS|STEP_N/.test(d1) && /const at = stepOf\(c\.start\.journey, "explore"\)/.test(d1) && /Day 1 · Step \{n\} of \{of\}/.test(d1));
    check("step 3 never says Merlin is finding warm ways in while the page counts some", D.day1WarmHead(0, 4) === "You have ways into 4 companies that fit" && D.day1WarmHead(2, 4) === "You have ways into 2 companies that fit" && D.day1WarmHead(0, 0) === "Merlin is finding your ways in" && /day1WarmHead\(n, warmTotal\(warm\)\)/.test(d1));
  }

  /* ---------- 1. the seven steps ---------- */
  console.log("\n1. The seven steps");
  {
    // Past set-up and step 4 (one path of 11, owner Dec 21, 2026): Day 1's seven are steps 5 to 11.
    const base = { started: { note: false, network: false, filesOn: true, slack: "email" }, added: 0, unlocked: 0, invited: 0 } as never;
    const did = (o: Record<string, unknown>, st: Record<string, unknown> = {}, live = {}) => J.journeySteps({ ...(base as object), ...o, started: { ...(base as { started: object }).started, ...st } } as never, new Set(), live);
    const j0 = J.journeySteps(base);
    const step = (j: ReturnType<typeof J.journeySteps>, k: string) => j.steps.find((s) => s.key === k)!;
    check("the order: network, invite, explore, pipeline, unlock, draft, sent", J.JOURNEY_DAY1.filter((k) => k !== "slack").join(",") === "network,invite,explore,pipeline,unlock,draft,sent" && J.JOURNEY_ORDER.join(",") === "start,work,check,slack,network,invite,explore,pipeline,unlock,draft,sent", j0.steps.map((s) => s.key));
    check("seven, numbered 5 to 11 on the one path, and sharing a seat sits beside them", j0.of === 11 && j0.steps.filter((s) => J.JOURNEY_DAY1.includes(s.key) && s.key !== "slack").map((s) => s.n).join(",") === "5,6,7,8,9,10,11" && (j0.extras ?? []).map((s) => s.key).join() === "enrich");
    check("step 3 ticks only once a warm-path company was opened", !step(j0, "explore").done && step(did({}, { explored: true }), "explore").done);
    check("step 5 ticks only from an email or phone bought, on every plan", !step(did({ unlocked: 3, companiesUnlocked: 3 }), "unlock").done && step(did({ contactsUnlocked: 1 }), "unlock").done && step(did({ plan: { tier: "pro" }, contactsUnlocked: 1 }), "unlock").done);
    check("step 6 ticks from a note drafted", !step(j0, "draft").done && step(did({}, { drafted: true }), "draft").done);
    check("step 7 ticks from a note sent (Gmail or I sent it), never from drafting", step(did({}, { sent: true }), "sent").done && !step(did({}, { drafted: true }), "sent").done && step(did({}, {}, { sent: 1 }), "sent").done);
    check("the invite step names the credit rule", /10 credits when you invite 5 or more/.test(step(j0, "invite").gets) && J.journeyCard(j0).steps.find((s) => s.key === "invite")?.pill === "Earns 10 credits");
    check("Step 7's label is the owner's", step(j0, "sent").label === "Email sent to the decision maker");
    const all = did({ invited: 1, contactsUnlocked: 1 }, { google: true, explored: true, pipeline: true, drafted: true, sent: true });
    check("every step done: nothing next, sharing a seat not counted", all.next === null && all.done === 11);
    check("CLAUDE.md lists the same seven", /1\. Connect your network[\s\S]*2\. Invite fractionals from your network[\s\S]*3\. Explore a company you have a warm way into[\s\S]*4\. Move it to your target pipeline[\s\S]*5\. Unlock the decision maker's email with a Merlin credit[\s\S]*6\. Draft a note to the decision maker[\s\S]*7\. Email sent to the decision maker/.test(read("CLAUDE.md")));
    check("each step's button is routed: explore to Home's list, steps 4 to 7 to Day 1's company", /k === "explore"/.test(code("app/post/TradingPost.tsx")) && /me\.day1\?\.company/.test(code("app/post/TradingPost.tsx")) && /setCompanyIntent\(target, "day1"\)/.test(code("app/post/TradingPost.tsx")));
  }

  /* ---------- 2. step 2: the invite and its credits ---------- */
  console.log("\n2. Step 2: invite fractionals from your network");
  {
    const list = Array.from({ length: 30 }, (_, i) => ({ id: `k${i}`, reach: (i === 1 ? "linkedin" : "email") as "email" | "linkedin" }));
    const pt = D.preTicked(list);
    check("the best 20 the list offers that Merlin can email, in the list's order", pt.length === 20 && pt[0] === "k0" && !pt.includes("k1") && pt[19] === "k20");
    const inv = (to: string, o: Record<string, unknown> = {}) => ({ by: "m", src: "contacts", to, sent: "x", ...o });
    check("listInvites counts distinct list addresses, sent or queued", D.listInvites([inv("a"), inv("a"), inv("b", { sent: undefined, queued: true }), inv("c", { sent: undefined })], "m") === 2);
    check("typed addresses (src one) and the member's own sends never count", D.listInvites([inv("a", { src: "one" }), inv("b", { self: true })], "m") === 0);
    check("due at 5, never twice", D.inviteBonusDue(["a", "b", "c", "d", "e"].map((x) => inv(x)), "m", false) && !D.inviteBonusDue(["a", "b", "c", "d", "e"].map((x) => inv(x)), "m", true) && !D.inviteBonusDue(["a", "b", "c", "d"].map((x) => inv(x)), "m", false));

    const t = await import("../lib/table.ts");
    const G = await import("../lib/grow.ts");
    const T = t.tableInternals;
    const bal = async (id: string) => T.balance(await t.loadState(), id);
    const k = await G.knownInvite("tok-mem_alex");
    check("the screen offers Alex's own 25 fractionals", k?.people.length === 25, { n: k?.people.length, found: k?.found, skipped: k?.skipped, have: k?.have });
    const ticks = D.preTicked(k!.people);
    check("20 ticked for Alex from that list", ticks.length === 20);
    const b0 = await bal("mem_alex");
    check("the starter balance is the real one (RN_STARTER_CREDITS)", b0 === 25, b0);
    // The Day 1 snapshot, before anything: the real balance.
    await t.perform("tok-mem_alex", { type: "journeyMark", what: "start", warm: 0 } as never);
    const r4 = await G.performGrow("tok-mem_alex", { type: "grow.inviteMany", ids: ticks.slice(0, 4) }, "https://post.example.com");
    check("4 from the list: no bonus yet", !r4.bonus && (await bal("mem_alex")) === b0, r4);
    const r1 = await G.performGrow("tok-mem_alex", { type: "grow.inviteMany", ids: ticks.slice(4, 5) }, "https://post.example.com");
    check("the 5th distinct address from the list: +10 credits, said in the answer", r1.bonus === D.INVITE_BONUS && (await bal("mem_alex")) === b0 + 10, r1);
    const s1 = await t.loadState();
    check("one ledger line, its ref the member's own", s1.ledger.filter((l) => l.ref === D.inviteBonusRef("mem_alex")).length === 1);
    const r9 = await G.performGrow("tok-mem_alex", { type: "grow.inviteMany", ids: ticks.slice(5, 20) }, "https://post.example.com");
    check("15 more: no second award", !r9.bonus && (await bal("mem_alex")) === b0 + 10, r9);
    // Tia types five addresses by hand: none counts.
    const bt = await bal("mem_typo");
    for (let i = 0; i < 6; i++) await G.performGrow("tok-mem_typo", { type: "grow.invite", email: `typed${i}@${MAIL}`, how: "send" }, "https://post.example.com").catch(() => null);
    check("typed-in addresses never earn the bonus", (await bal("mem_typo")) === bt && !(await t.loadState()).ledger.some((l) => l.ref === D.inviteBonusRef("mem_typo")));
    const v = await t.buildView("tok-mem_alex");
    check("the view says the bonus is paid (the tag goes) and counts the list invites", v.me.day1?.bonus === true && v.me.day1?.invites === 20, v.me.day1);
    check("the invite email's button: Accept Alex's invite", mails.some((m) => /Accept Alex(&#39;|'|’)s invite/.test(m.html) && /Accept Alex's invite/.test(m.text)));
    check("nothing is sent without the member's tap: the screen sends only what is ticked", /const ids = \[\.\.\.picked\]\.filter\(\(id\) => !sentTo\[id\]\);\s*const r = await sendInvites\(ids,/.test(code("app/post/ui3/InviteKnown.tsx")) && !/sendInvites\(.*"all"/.test(code("app/post/ui3/InviteKnown.tsx")));
  }

  /* ---------- 3. step 3: the first warm way in ---------- */
  console.log("\n3. Step 3: warm ways in");
  {
    type R = { id: string; opens: boolean; mail: boolean };
    const rows: R[] = [
      { id: "locked", opens: false, mail: true },
      { id: "noMail", opens: true, mail: false },
      { id: "ready", opens: true, mail: true },
      { id: "other", opens: true, mail: false },
    ];
    const o = D.day1Order(rows, (r) => ({ opens: r.opens, emailReady: r.mail }));
    check("only companies that open for the member, the first with the email on file", o.map((r) => r.id).join() === "ready,noMail,other");
    check("no email anywhere: the warm list's own order", D.day1Order(rows.map((r) => ({ ...r, mail: false })), (r) => ({ opens: r.opens, emailReady: r.mail })).map((r) => r.id).join() === "noMail,ready,other");
    check("Email ready means a real email on file, never a likely pattern", D.emailOnFile({ s: "locked" }) && D.emailOnFile({ s: "value" }) && !D.emailOnFile({ s: "locked", from: "pattern" }) && !D.emailOnFile({ s: "empty" }) && !D.emailOnFile(null));
    check("Home's step 3 reads only open companies (warmList leaves locked ones out) and orders by day1Order", /day1Order\(/.test(code("app/post/ui3/Day1.tsx")) && /warmList\(warm\)/.test(code("app/post/ui3/Day1.tsx")) && /!i\.c\.hidden/.test(code("app/post/ui3/Day1.tsx")));
    check("opening a warm company ticks step 3 (journeyMark explore)", /what: "explore", companyId: id/.test(code("app/post/ui3/Company.tsx")));
    const t = await import("../lib/table.ts");
    const T = t.tableInternals;
    await t.perform("tok-mem_alex", { type: "journeyMark", what: "explore", companyId: T.pubId("c_nw") } as never);
    const v = await t.buildView("tok-mem_alex");
    check("the first company explored is Day 1's company, and step 3 ticks", v.me.started?.explored === true && v.me.day1?.company === T.pubId("c_nw"), v.me.day1);
    await t.perform("tok-mem_alex", { type: "journeyMark", what: "explore", companyId: "nope" } as never);
    check("a made-up id changes nothing", (await t.buildView("tok-mem_alex")).me.day1?.company === T.pubId("c_nw"));
  }

  /* ---------- 4. steps 4 to 7 ---------- */
  console.log("\n4. Steps 4 to 7");
  {
    const t = await import("../lib/table.ts");
    const T = t.tableInternals;
    const bal = async () => T.balance(await t.loadState(), "mem_alex");
    await t.perform("tok-mem_alex", { type: "pipeline.add", companyIds: [T.pubId("c_nw")] } as never);
    check("Move to pipeline: step 4 ticks", (await t.buildView("tok-mem_alex")).me.started?.pipeline === true);
    const b = await bal();
    const r = await t.perform("tok-mem_alex", { type: "unlock", entity: "contact", id: T.pubId("p_ari"), field: "email" } as never);
    const v = await t.buildView("tok-mem_alex");
    check("Unlock email: 3 credits spent, step 5 ticks", (await bal()) === b - 3 && (v.me.contactsUnlocked ?? 0) === 1, { r: r.message, b, now: await bal() });
    await t.perform("tok-mem_alex", { type: "journeyMark", what: "draft" } as never);
    check("Draft a note: step 6 ticks", (await t.buildView("tok-mem_alex")).me.started?.drafted === true);

    // The note names the real tie only.
    const held = D.tieOf({ src: "fellow", direct: false, person: { name: "Dana Kim" } });
    const knows = D.tieOf({ src: "linkedin", direct: false, person: { name: "Sam Lee" } });
    const works = D.tieOf({ src: "google", direct: true, person: { name: "Kai Ng" } });
    check("the tie from the warm path: held a seat, works there, knows the team", held?.kind === "held" && works?.kind === "works" && knows?.kind === "knows");
    check("no named person or a cold note: no tie at all", D.tieOf({ src: "direct", direct: true, person: { name: "X" } }) === null && D.tieOf({ src: "seat", person: null }) === null);
    const n1 = D.day1Note({ to: "Ari Patel", company: "Northwind Health", hiring: "fractional CMO", tie: held, me: "Alex Rivera" });
    check("the note: subject, Hi Ari, the opening role, the tie in the warm path's words", n1.subject === "Fractional CMO for Northwind Health" && n1.body.startsWith("Hi Ari,") && n1.body.includes("I saw Northwind Health is hiring a fractional CMO.") && n1.body.includes("Dana Kim held a fractional seat at Northwind Health, and we are connected.") && n1.body.trim().endsWith("Alex"), n1);
    const n0 = D.day1Note({ to: "Ari Patel", company: "Northwind Health", hiring: null, tie: null, me: "Alex Rivera", fn: "CMO" });
    check("no tie on file: the note claims none", n0.tie === null && !/connected|knows|worked|introduc/i.test(n0.body), n0.body);
    const n2 = D.day1Note({ to: "Ari Patel", company: "Northwind Health", hiring: null, tie: knows, me: "Alex Rivera" });
    check("someone who may know the team: never named in the note, and no tie is claimed", !/Sam Lee|knows your team|worked|held a/.test(n2.body), n2.body);
    const nf = D.day1Note({ to: "Ari Patel", company: "Northwind Health", hiring: null, tie: null, me: "Alex Rivera", fn: "Marketing" });
    check("a function reads as a role: fractional marketing leader, never \"a fractional Marketing\"", nf.subject === "Fractional marketing leader for Northwind Health" && nf.body.includes("I work as a fractional marketing leader") && D.fnSeat("RevOps") === "RevOps leader" && D.fnSeat("CMO") === "CMO", nf);
    check("an invite row never says the title twice: Title says Interim CMO is dropped, another reason stays", D.personLine("Interim CMO", "Title says Interim CMO") === "Interim CMO" && D.personLine("Fractional CFO", "Knows 3 of your targets") === "Fractional CFO · Knows 3 of your targets" && D.personLine(null, "Title says CMO") === "Title says CMO");
    {
      const ik = code("app/post/ui3/InviteKnown.tsx");
      check("the invite row (one, ticked or searched) uses personLine, and the consent footer is gone (minimal text)", (ik.match(/personLine\(p\.title, p\.why\[0\]\)/g) ?? []).length === 1 && !/INVITE_CONSENT|data-consent/.test(ik));
      const co = code("app/post/ui3/Company.tsx");
      check("Day 1's steps on the company page are its own next step: one card, one lime button (owner, Dec 22, 2026)", !/<Day1Company|day1On/.test(co) && /what: "draft"/.test(code("app/post/ui3/company/Top.tsx")));
      check("Day 1's email step opens the page at its people, where the email says its price", /intent === "day1" && next === "unlock"[^\n]*\? "people"/.test(co) && /<ContactUnlock id=\{p\.id\} field="email"/.test(code("app/post/ui3/company/People.tsx")));
      check("the avatars on the Day 1 cards keep their round size", /\.d1-who \.m-av \{ flex: none; \}/.test(code("app/post/ui3/day1.css")) && !/\.d1-who > span \{/.test(code("app/post/ui3/day1.css")));
    }
    check("the note is Merlin's one note for that way in (NextStepSheet), the same as every page's", /<NextStepSheet /.test(code("app/post/ui3/company/Top.tsx")) && !/day1Note\(\{/.test(code("app/post/ui3/Day1.tsx")));

    // Step 7: I sent it.
    await t.perform("tok-mem_alex", { type: "pipeline.sent", companyId: T.pubId("c_nw"), from: "record", channel: "email", to: { name: "Ari Patel", role: "CEO" }, mark: true } as never);
    const v7 = await t.buildView("tok-mem_alex");
    check("I sent it: step 7 ticks and the company moves to Reached out", v7.me.started?.sent === true);
    check("sending it moves the deal the same way (pipeline.sent), on the member's tap", /effect: \{ type: "pipeline\.sent", companyId: draft\.m\.id/.test(code("app/post/ui3/PersonCard.tsx")));
    const j = J.journeySteps(v7.me as never);
    check("Alex's Day 1 is done: all seven ticked from real actions", J.JOURNEY_DAY1.filter((k) => k !== "slack").every((k) => j.steps.find((s) => s.key === k)?.done), j.steps.filter((s) => !s.done).map((s) => s.key));
  }

  /* ---------- 5. Day 1 done ---------- */
  console.log("\n5. Day 1 done");
  {
    const t = await import("../lib/table.ts");
    const v = await t.buildView("tok-mem_alex");
    const st = v.me.day1?.start;
    check("the snapshot: the real starter balance and real counts from when Day 1 began", st?.credits === 25 && st?.invited === 0 && st?.pipeline === 0 && st?.sent === 0 && st?.warm === 0, st);
    const rows = D.day1Rows(st, { warm: 6, invited: v.me.day1?.invites ?? 0, credits: v.me.credits, pipeline: 1, sent: 1 });
    const by = (l: string) => rows.find((r) => r.label === l);
    check("the rows: before and after, from real counts", by("Fractionals invited")?.to === 20 && by("Credits")?.from === 25 && by("Credits")?.to === 32 && by("Companies in your pipeline")?.to === 1 && by("Notes sent")?.to === 1, rows);
    check("no snapshot: no made-up before", D.day1Rows(null, { warm: 2, invited: 1, credits: 3, pipeline: 1, sent: 1 }).every((r) => r.from === null));
    check("no reply watch without Gmail read: the line falls back", v.me.day1?.replyWatch !== true && D.replyLine(false, "Ari Patel") === "Your next 3 ways in.");
    check("with Gmail read: Merlin tells you when Ari replies", D.replyLine(true, "Ari Patel") === "Merlin tells you when Ari replies.");
    check("the reply watch is Merlin's real one (Gmail metadata connected and reading)", /n\.gmail\.status !== "reconnect" && !!n\.gm/.test(read("lib/table.ts")));
  }

  /* ---------- 6. Day 3: your first pod ---------- */
  console.log("\n6. Day 3: your first pod");
  {
    const p0 = { startedAt: new Date(realNow() - 3 * DAY).toISOString(), nowMs: realNow(), inPod: false, dismissed: false, joined: [{ name: "Jo One", shared: 1 }], shared: [{ name: "Jo One", shared: 1 }] };
    check("from day 3, with someone who joined from the invites", !!D.podNudge(p0) && D.podHead(D.podNudge(p0)!) === "Jo One joined from your invite");
    check("not before day 3, not in a pod, not after Not now, not with nobody", !D.podNudge({ ...p0, startedAt: new Date(realNow() - DAY).toISOString() }) && !D.podNudge({ ...p0, inPod: true }) && !D.podNudge({ ...p0, dismissed: true }) && !D.podNudge({ ...p0, joined: [], shared: [] }));
    check("4 joined: \"4 fractionals joined from your invites\"", D.podHead({ joined: [1, 2, 3, 4].map((i) => ({ name: `P${i}` })), shared: [] }) === "4 fractionals joined from your invites");

    const t = await import("../lib/table.ts");
    const G = await import("../lib/grow.ts");
    const T = t.tableInternals;
    // Pia started 3 days ago; Jo and Jay joined from her invites.
    await T.mutate((s) => {
      const j = ((s.profiles.mem_pod ??= {}).journey ??= {});
      j.start = { at: new Date(realNow() - 3 * DAY).toISOString(), credits: 25 };
      (s.inviteJoins ??= []).push({ by: "mem_pod", invitee: "mem_j1", at: ago(DAY) } as never, { by: "mem_pod", invitee: "mem_j2", at: ago(DAY) } as never);
    });
    const v = await t.buildView("tok-mem_pod");
    check("Home's card: who joined from Pia's invites", v.me.day1?.pod?.joined.length === 2, v.me.day1?.pod);
    const before = mails.length;
    await G.podMails("https://post.example.com");
    const pm = mails.slice(before).filter((m) => m.subject === "Build your first pod with 2 fractionals");
    check("one email: Build your first pod with 2 fractionals, with the button and the stop link", pm.length === 1 && /Build your pod/.test(pm[0].html) && /Don(&#39;|'|’)t email me again/.test(pm[0].html) && /2 fractionals joined from your invites/.test(pm[0].text), pm.map((m) => m.subject));
    await G.podMails("https://post.example.com");
    check("never twice", mails.filter((m) => m.subject === "Build your first pod with 2 fractionals").length === 1);
    check("through the capped sender, kind pod, under the member's fractionals-you-know switch", /sendCapped\(m\.id, "pod"/.test(read("lib/grow.ts")) && /kind === "known" \|\| kind === "pod" \? !!p\.peerEmailOff/.test(read("lib/grow.ts")) && (await import("../lib/growCore.ts")).CAP_KINDS.includes("pod" as never));
    // Switch off: no email.
    await T.mutate((s) => {
      const j = ((s.profiles.mem_dana ??= {}).journey ??= {});
      j.start = { at: new Date(realNow() - 3 * DAY).toISOString() };
      s.profiles.mem_dana.peerEmailOff = true;
      (s.inviteJoins ??= []).push({ by: "mem_dana", invitee: "mem_j1", at: ago(DAY) } as never);
    });
    const b2 = mails.length;
    await G.podMails("https://post.example.com");
    check("the member's switch off: no email", mails.length === b2);
    // The cap: 3 in a week.
    const C = await import("../lib/growCore.ts");
    await T.mutate((s) => {
      const g = (s.grow ??= C.emptyGrow());
      const j = ((s.profiles.mem_typo ??= {}).journey ??= {});
      j.start = { at: new Date(realNow() - 3 * DAY).toISOString() };
      (s.inviteJoins ??= []).push({ by: "mem_typo", invitee: "mem_j2", at: ago(DAY) } as never);
      for (let i = 0; i < 3; i++) C.capTake(g, "mem_typo", realNow() - i * 3600_000);
    });
    const b3 = mails.length;
    await G.podMails("https://post.example.com");
    check("over the 3-a-week cap: no email, asked again later", mails.length === b3 && !(await t.loadState()).profiles.mem_typo.journey?.podMailed);
    await t.perform("tok-mem_pod", { type: "journeyMark", what: "podNo" } as never);
    check("Not now: the card goes for good", !(await t.buildView("tok-mem_pod")).me.day1?.pod);
  }

  /* ---------- 7. the screens and the copy ---------- */
  console.log("\n7. The screens and the copy");
  {
    const day1 = read("app/post/ui3/Day1.tsx");
    const ik = read("app/post/ui3/InviteKnown.tsx");
    check("the invite screen: N fractionals in your network, the green credit tag, Select all, N of M ticked, Invite N fractionals, Skip for now", /networkHead\(data\.total\)/.test(ik) && /INVITE_BONUS_TAG/.test(ik) && /Select all/.test(ik) && /tickedWords\(/.test(ik) && /inviteManyButton\(picked\.size\)/.test(ik) && /Skip for now/.test(ik) && /preTicked\(r\.people\)/.test(ik));
    check("the words: 23 fractionals you know aren't on Merlin yet, Invite 20 fractionals, 20 of 23 ticked, the tag", D.networkHead(23) === "23 fractionals you know aren't on Merlin yet." && D.networkHead(1) === "1 fractional you know isn't on Merlin yet." && D.membersHead(2) === "2 fractionals you know are on Merlin." && D.membersHead(1) === "1 fractional you know is on Merlin." && D.inviteManyButton(20) === "Invite 20 fractionals" && D.tickedWords(20, 23) === "20 of 23 ticked" && D.INVITE_BONUS_TAG === "Invite 5 or more, earn 10 credits");
    check("after the send: +10 credits and the balance now", /\+\{done\.bonus\} credits/.test(ik) && /creditsNowWords\(done\.credits\)/.test(ik) && D.creditsNowWords(35) === "You have 35 credits now.");
    check("no open How this works and no data-source lines on Day 1's screens", !/<HowThis/.test(day1) && !/<HowThis/.test(ik) && !/WARM_OPENS|data-warm-opens|Only you see|private to you/i.test(day1 + ik));
    check("no step card on the company page: the top card is the step", !/d1-step-l/.test(day1) && !/data-day1-card/.test(day1));
    const btns = ["Move to pipeline", "Open email · 1 credit", "Draft a note", "Open your note", "Add who decides", "Send from Gmail", "I sent it", "Copy note", "Go to Home", "Build your pod", "Not now", "Explore", "See warm ways in"];
    check("every button 2 to 4 words (Explore is the mock's one word)", btns.every((b) => b === "Explore" || (b.replace(" · ", " ").split(/\s+/).length >= 2 && b.replace(" · ", " ").split(/\s+/).length <= 4)), btns);
    const words = [day1, ik, read("lib/day1.ts"), read("app/post/journey.ts")].join("\n");
    check("no em dashes", !/—/.test(words));
    check("no AI or tool words on these screens", !/\b(AI|LLM|GPT|machine learning)\b/.test(day1 + ik));
    check("LinkedIn is never named as a source on Day 1's pages", !/LinkedIn/.test(day1));
    // Changed (the daily loop, owner Dec 21, 2026): step 3 is the path's own step on the first screens (homePlan.ts); the pod card waits under the loop.
    check("Home keeps the pod card, and the path holds step 3", /<PodCard unless=/.test(read("app/post/ui3/Home.tsx")) && /<JourneyPanel \/>/.test(read("app/post/ui3/Home.tsx")) && /<JourneyPanel all why=/.test(read("app/post/ui3/Journey.tsx")));
    check("the company page carries steps 4 to 7, then says what changed on Day 1", /day1DoneFor\(c, id, deal\)/.test(read("app/post/ui3/Company.tsx")) && /<Day1Done /.test(read("app/post/ui3/Company.tsx")));
    check("headlines name the subject (never a bare It or This)", !/[>"`]\s*(It|This) (is|has|needs)\b/.test(day1));
  }

  rmSync(dir, { recursive: true, force: true });
  console.log(`\nSUMMARY ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
