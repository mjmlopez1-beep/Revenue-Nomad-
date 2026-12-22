/**
 * Home's path to your next client after the owner's beta notes (2026-12-04). In process: lib/table.ts runs on a
 * made-up seed in a temporary data dir. Made-up people only: the member Jordan Avery, the member Oona Other.
 *
 *   npx tsx scripts/test-journey-fb2.mts      exits 1 on any failure
 *
 * Covered:
 *  - each step ticks only from a real action by this member: on Pro and the trial the credit step needs an email or
 *    phone number bought (Me.contactsUnlocked), never a company that opened free
 *  - the invite step: Home's invite sheet marks it on the member's own profile (journeyMark), never by opening it;
 *    the person it was for reads Invited
 *  - LinkedIn's file: "I asked LinkedIn for my data" (linkedinRequested, Me.linkedinRequestedAt) makes the step wait
 *    and the path move on; after a day it asks for the file with Upload
 *  - the draft step ticks from the live pipeline (a note marked sent) with no reload, and says what changed
 *  - one goal line; each step says what it gets the member first; a done step says what changed from real counts
 *  - the invite sheet: search by name, Copy invite, Find on LinkedIn, Open in Gmail only with an address, the link,
 *    Post it on LinkedIn, Copy the message, the reward said plainly
 *  - Draft a note on a company opens the draft right away (top and bottom); Find their email lands on the people
 *  - the next-step strip sits at the page's own width (no padding of its own inside the page's gutter)
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};
const read = (f: string) => readFileSync(f, "utf8");

const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-journey-fb2-"));
const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.jr@example.com`, title, token: `tok-${id.slice(4)}-jr` });
const members = [member("mem_jor", "Jordan Avery", "Fractional VP Sales"), member("mem_oth", "Oona Other", "Fractional CMO")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [], engagements: [], contacts: [] }));
const trial = { trialStartedAt: iso(-3 * DAY), trialEndsAt: iso(18 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [
      // A company opened in the trial is not a credit spent on a decision maker.
      { memberId: "mem_oth", delta: 0, reason: "unlock", ref: "c_any.company", at: iso(-DAY) },
      { memberId: "mem_oth", delta: -1, reason: "unlock", ref: "p_any.email", at: iso(-DAY) },
    ],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_jor: { function: "Sales", onboarded: true }, mem_oth: { function: "Marketing", onboarded: true } },
    billing: { members: { mem_jor: trial, mem_oth: trial }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-journey-fb2",
  RN_STARTER_CREDITS: "25",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_SCHEDULER: "0",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_AI_DRAFTS"]) delete process.env[k];

const J = await import("../app/post/journey");
const step = (j: ReturnType<typeof J.journeySteps>, k: string) => [...j.steps, ...(j.extras ?? [])].find((s) => s.key === k)!;
// Past set-up and step 4 (one path of 11, owner Dec 21, 2026).
const base = { started: { note: false, network: false, filesOn: true, emailOn: true, slack: "email" }, added: 0, unlocked: 0, invited: 0, holdersUnlocked: 0, companiesUnlocked: 0, plan: { tier: "pro" } } as never;
const me = (o: Record<string, unknown> = {}, st: Record<string, unknown> = {}) => ({ ...(base as object), ...o, started: { ...(base as { started: object }).started, ...st } }) as never;

/* ---------- 1. a step ticks only from this member's own action ---------- */
check("Pro: companies opened free never tick the decision maker's email step", !step(J.journeySteps(me({ unlocked: 9, companiesUnlocked: 9 })), "unlock").done);
check("Pro: an email bought ticks it, and says what changed", step(J.journeySteps(me({ contactsUnlocked: 1 })), "unlock").done && /You opened 1 email or phone number/.test(step(J.journeySteps(me({ contactsUnlocked: 1 })), "unlock").result ?? ""));
{
  const T = await import("../lib/table");
  const v0 = await T.buildView("tok-jor-jr");
  const m0 = v0.me as Record<string, unknown> & { started?: Record<string, unknown> };
  check("a new member: no invite, no email bought, no LinkedIn request", !m0.started?.invite && !m0.contactsUnlocked && !m0.linkedinRequestedAt, { invite: m0.started?.invite, c: m0.contactsUnlocked });
  const vo = (await T.buildView("tok-oth-jr")).me as Record<string, unknown>;
  check("an email bought counts for the member who bought it, a company opened in the trial does not", vo.contactsUnlocked === 1, vo.contactsUnlocked);

  /* ---------- 4. invite: marked from the sheet, on the member's own profile ---------- */
  const r = await T.perform("tok-jor-jr", { type: "journeyMark", what: "invite", who: "r:abc123" } as never);
  const m1 = (await T.buildView("tok-jor-jr")).me as { started?: { invite?: unknown } };
  check("an invite copied or posted from Home ticks the invite step", !!m1.started?.invite && !("error" in r), m1.started);
  const mo = (await T.buildView("tok-oth-jr")).me as { started?: { invite?: unknown } };
  check("one member's invite never ticks another's", !mo.started?.invite);
  let refused = false;
  try {
    const bad = await T.perform("tok-jor-jr", { type: "journeyMark", what: "pipeline" } as never);
    refused = "error" in bad || !(bad as { ok?: boolean }).ok;
  } catch {
    refused = true;
  }
  check("journeyMark marks the invite and nothing else", refused);
  const st = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as { profiles: Record<string, { journey?: { invited?: string[] } }> };
  const kept = (await import("../lib/table")).loadState;
  const s2 = await kept();
  check("the person it was for is kept, so their row reads Invited", (s2.profiles.mem_jor as { journey?: { invited?: string[] } }).journey?.invited?.includes("abc123") === true, st.profiles?.mem_jor);

  /* ---------- 5. LinkedIn's file ---------- */
  await T.perform("tok-jor-jr", { type: "linkedinRequested" } as never);
  const m2 = (await T.buildView("tok-jor-jr")).me as { linkedinRequestedAt?: string };
  check("I asked LinkedIn for my data is kept on the member (Me.linkedinRequestedAt)", typeof m2.linkedinRequestedAt === "string" && Math.abs(Date.parse(m2.linkedinRequestedAt) - Date.now()) < 60_000, m2);
}
{
  const at = iso(-2 * 3_600_000);
  // Changed (owner's experience audit, Dec 21, 2026): a target makes that company the next step, so these members have none yet.
  const wait = J.journeySteps(me({ linkedinRequestedAt: at }, {}), new Set(), {}, t0);
  const net = step(wait, "network");
  check("asked under a day ago: the step waits, says so, and the path moves on", net.wait === "waiting" && !net.done && net.why === "Waiting for LinkedIn. Upload the file when their email arrives." && wait.next?.key === "invite", { net, next: wait.next?.key });
  const due = J.journeySteps(me({ linkedinRequestedAt: iso(-25 * 3_600_000) }, {}), new Set(), {}, t0);
  check("a day on: Home asks for the file with Upload", step(due, "network").wait === "due" && step(due, "network").go === "Upload the file" && due.next?.key === "network");
  const inFile = J.journeySteps(me({ linkedinRequestedAt: at }, { pipeline: true, linkedin: true }), new Set(), { network: true }, t0);
  check("once the file is in, nothing waits", step(inFile, "network").done && !step(inFile, "network").wait);
}

/* ---------- 2. the draft step from the live pipeline ---------- */
{
  const before = J.journeySteps(me());
  const after = J.journeySteps(me(), new Set(), { sent: 1 });
  check("Mark as sent ticks the draft and sent steps at once (the live pipeline, no reload)", !step(before, "draft").done && step(after, "draft").done && step(after, "sent").done && /1 note sent/.test(step(after, "sent").result ?? ""));
  const tp = read("app/post/TradingPost.tsx");
  check("the app feeds the journey the pipeline's notes sent", /sent: journeySent/.test(tp));
}

/* ---------- 6 and 7. the goal line, payoff first, what changed ---------- */
{
  const j = J.journeySteps(me());
  // The goal, payoff first, in one short line (owner beta 2026-12-04; short cards, owner, Dec 6, 2026: 12 words or fewer).
  check("one goal line, the owner's", J.journeyLine(7) === "7 steps to every warm way into companies that fit you.");
  check("every step says what it gets the member before the ask", j.steps.every((s) => s.gets.length > 8 && !/—/.test(s.gets)));
  check("a step to do has no result; a done step's result has no em dash", j.steps.filter((s) => !s.done).every((s) => s.result === null) && J.journeySteps(me({ contactsUnlocked: 2, added: 3 }), new Set(), { sent: 2, targets: 4 }).steps.filter((s) => s.done).every((s) => !!s.result && !/—/.test(s.result!)));
  check("results use real counts only", /4 companies in your pipeline/.test(step(J.journeySteps(me(), new Set(), { targets: 4 }), "pipeline").result ?? "") && /You added 3 facts, your set-up included\./.test(step(J.journeySteps(me({ added: 3 })), "enrich").result ?? ""));
  const ui = read("app/post/ui3/Journey.tsx");
  // Short cards (Dec 21, 2026): the one counter replaces the goal line under the headline.
  check("the panel shows the one counter, what each step gets, and Step N done with what changed", /<PathBar /.test(ui) && /jr-gets/.test(ui) && /Step \{s\.n\} done\. /.test(ui) && /\{s\.result\}/.test(ui));
  check("Home's ask is the same action as Connections' (linkedinRequested)", /type: "linkedinRequested"/.test(ui) && /I asked LinkedIn for my data/.test(ui));
  const css = read("app/post/ui3/journey.css");
  check("a step just done gets a short moment, and none with reduced motion", /\.jr-step\.just/.test(css) && /prefers-reduced-motion/.test(css));
}

/* ---------- 4. the invite sheet ---------- */
{
  const PC = await import("../lib/peersCore");
  const note = PC.joinNote("Sam Reyes", "Cedar and Pine", 10);
  check("the invite note names their seat and the reward, with no em dash", /^Hi Sam,/.test(note) && /Your seat at Cedar and Pine is on it already/.test(note) && /we both get 10 credits/.test(note) && !/—/.test(note));
  const inv = read("app/post/ui3/JourneyInvite.tsx");
  check("search by name, the same people Team up finds", /findToInvite\(t\)/.test(inv) && /Their name/.test(inv) && /On Merlin already/.test(inv));
  check("per person: Copy invite, Find on LinkedIn, and Open in Gmail only with an address", /Copy invite/.test(inv) && /Find \{to\.first\} on LinkedIn/.test(inv) && /\{gmail && \(/.test(inv) && /to\?\.to \? gmailLink/.test(inv));
  check("your invite link: Copy link, Post it on LinkedIn (LinkedIn's share page), Copy a ready message with the link", /Your invite link/.test(inv) && /sharing\/share-offsite\/\?url=/.test(inv) && /Post it on LinkedIn/.test(inv) && /Copy a ready message with the link/.test(inv));
  check("the reward said plainly", /you both get <b>\{REFERRAL_BONUS\} credits<\/b>/.test(inv));
  check("each way used marks the step; opening the sheet does not", /type: "journeyMark", what: "invite"/.test(inv) && !/useEffect\(\(\) => \{[^}]*journeyMark/.test(inv));
  check("the sheet carries the new design itself (it sits outside the page)", /className="ui3 u3 jri"/.test(inv));
  const route = read("app/api/table/route.ts");
  check("the search and the invite go through the member's own token", /joinFind\(/.test(route) && /joinInviteTo\(/.test(route));
}

/* ---------- 2 and 3. a company: Draft a note opens at once, Find their email lands on the people ---------- */
{
  const co = read("app/post/ui3/Company.tsx");
  const cp = read("app/post/ui3/CompanyPeople.tsx");
  check("the top button opens the note here, never another page", /<NextStepSheet /.test(read("app/post/ui3/company/Top.tsx")) && /<CompanyNoteSheet/.test(read("app/post/ui3/company/Top.tsx")) && /<PersonDraftSheet/.test(read("app/post/ui3/NextStepSheet.tsx")));
  check("Draft a note in the More menu opens the same note", /label: CO_ACT_WORDS\.draft, act: "draft", onClick: \(\) => setNote\(\{ route: null \}\)/.test(co));
  check("Home's draft and email steps land on the company with what to do", /takeCompanyIntent/.test(co) && /setCompanyIntent\(/.test(read("app/post/TradingPost.tsx")) && /intent === "email"[^\n]*\? "people"/.test(co));
}

/* ---------- 8. the strip at the page's width ---------- */
{
  const css = read("app/post/ui3/journey.css");
  const wrap = /\.jr-strip-wrap \{([^}]*)\}/.exec(css)?.[1] ?? "";
  check("the strip has no gutter of its own inside the page's", /padding: 0;/.test(wrap) && /margin: 0 0 24px/.test(wrap), wrap);
}

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
