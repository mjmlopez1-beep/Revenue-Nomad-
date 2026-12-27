/**
 * The new Pipeline switched off (RN_PIPE2, and Money, signed SOWs, the first reply and Who's looking with it): what a member reads is
 * what the release before it said, word for word, but for the kinds named in WANTED. Anything else fails here, in one sentence that
 * names the page, the deal, the kind it looks like and both texts.
 *
 *   npx tsx scripts/test-pipe2-off.mts                  exits 1 on any failure
 *   npx tsx scripts/test-pipe2-off.mts --list           the kinds, one line each with an example (for a release's message)
 *   npx tsx scripts/test-pipe2-off.mts --record <sha>   writes scripts/fixtures/pipe2-off.json. Run it in a checkout of the release
 *                                                       the words are held to, never here: the file is what THAT release says.
 *
 * Why: the new Pipeline decides a deal's one next step in one place (lib/dealNext.ts), and today's pages read it too. So a change
 * meant for the new Pipeline can show on a member's page while its switch is off. It did: a deal that was 3 days late read "Due
 * today", and an answer nobody had read left Home.
 *
 * What is asked, of the release and of this code, on one clock, with the same made-up members:
 *   1   1,200 deals (every stage, follow-ups, an intro asked for, answered or made, a proposal or a contract at every step, who it
 *       went to, the day it is due) on every page that speaks of a deal: Pipeline's line and day, the drawer, the button in lists,
 *       the company's record and its card, Home, the bell, the list of what is due, the morning email, the connector, Intros.
 *       With Proposals and Contracts "Coming soon", as members have them, and with one or both open
 *   2   what every tap says and leaves on the deal, the same tap again, and Undo
 *   3   the rules that move a deal by themselves (Gmail, the calendar, a reply, a new seat, a signed proposal, Google taken off)
 *   4   ways to type a price
 *
 * A later release that changes one of these words on purpose names its kind in WANTED, or records again from the release that is live
 * by then. In process, on scripts/homeLoopWorld.mts, on a clock that stands still. Every company and person is made up.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { dice } from "./dice.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const FILE = path.join(ROOT, "scripts/fixtures/pipe2-off.json");
const RECORD = process.argv.includes("--record");
const LIST = process.argv.includes("--list");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, why: string[] = []) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) for (const line of why.slice(0, 12)) console.log(`     ${line}`);
  if (!ok && why.length > 12) console.log(`     and ${why.length - 12} more`);
};

/* ---------- what is meant to differ ---------- */

/** One made-up deal, as the world below draws it. */
interface Sit {
  stage: string;
  /** Follow-ups marked, and whether the member's last note went out before their last word or after it. */
  follow: number;
  out: "before" | "after";
  /** asked: no answer. seen: an answer Merlin saw come in. answered: they wrote on Merlin and wait. back: the member wrote back. */
  intro: "none" | "asked" | "seen" | "answered" | "back" | "made" | "declined";
  /** p: a proposal, c: a contract. you: the client signed and the member is next. */
  paper: "none" | `${"p" | "c"}-${"draft" | "live" | "opened" | "you" | "done"}`;
  to: "named" | "role" | "nobody" | "other";
  due: "late" | "today" | "ahead" | "none";
  value: boolean;
  won: boolean;
}
/** Which of the two pages are open. In the live app both are "Coming soon". */
type Doors = "both closed" | "contracts open" | "both open";
interface Kind {
  n: string;
  name: string;
  /** Why it is right. */
  why: string;
  /** How its new words read, wherever they stand: a failure names the kind it looks like. */
  looks: RegExp;
  /** This change, on this page, of this deal, is this kind. */
  is: (x: { s: Sit; doors: Doors; page: string; was: string; now: string; step: string }) => boolean;
  /** Members have it with the pages as they are in the live app. False: only once one of them opens. */
  live: boolean;
}
const openTo = (s: Sit, doors: Doors) => (s.paper[0] === "c" ? doors !== "both closed" : doors === "both open");
/** The client signed, the member is next, and the page to sign on is open. */
const signs = (s: Sit, doors: Doors) => s.paper.endsWith("-you") && openTo(s, doors) && ["sent", "replied", "meeting", "proposal"].includes(s.stage);
const asking = (s: Sit) => s.stage === "reach" || s.stage === "sent";
const LINES = ["the line on Pipeline's card", "the line in the deal's drawer"];
const MAILS = ["the list of what is due", "the morning email and the connector's list"];
/** Whom a line names: the person written to, their role, or the one who makes the intro. */
const WHO = "(?:Priya|the CEO|your intro)";
const WANTED: Kind[] = [
  {
    n: "1",
    name: 'They wrote back after a follow-up was marked: the button in lists says "Reply to Priya", not "Follow up"',
    why: "the company page and Home said so already",
    looks: /^(Reply to Priya|Write back)$/,
    is: ({ s, page, was, now }) => s.stage === "replied" && s.follow > 0 && s.out === "before" && page === "the button in lists" && was === "Follow up" && /^(Reply to Priya|Write back)$/.test(now),
    live: true,
  },
  {
    n: "2",
    name: 'The client signed and the member is next: every page says "Sign the contract" or "Countersign it", and the tap opens it',
    why: "a client who waits for a signature is not one to follow up with. Only while the page it is signed on is open",
    looks: /Sign the contract|Countersign|Sign your contract with|signed your (contract|proposal)|^sign\|/,
    is: ({ s, doors, page, was, now }) =>
      signs(s, doors) &&
      // Nobody waits to hear back from a client who has signed.
      (page === "the day on Pipeline's card" ? was === "Waiting to hear back|false|0" && now === "|false|0" : /Sign the contract|Countersign|Sign your contract with|signed your (contract|proposal)|^sign\|/.test(now)),
    live: false,
  },
  {
    n: "3",
    name: 'The person asked for an intro answered on Merlin: "Nudge Dana, asked Dec 12" is "Read what Dana wrote", and "Follow up with Dana" once the member wrote back',
    why: "the company page and Home said so already. Nobody is nudged for an answer they have given",
    looks: /Read what .* wrote|Read the answer|^Follow up( with your introducer| with (Dana|Maya))|answered .*\|follow$/,
    is: ({ s, doors, page, was, now }) => {
      if ((s.intro !== "answered" && s.intro !== "back") || !asking(s) || signs(s, doors)) return false;
      const unread = s.intro === "answered";
      if (page === "the day on Pipeline's card") return was === "Waiting to hear back|false|0" && now === "|false|0";
      if (LINES.includes(page)) return /^Nudge (Dana|Maya), asked Dec 12$/.test(was) && now === (unread ? "Read what Dana wrote" : "Follow up with Maya");
      if (page === "the button in lists") return /^Nudge (Dana|Maya)$/.test(was) && now === (unread ? "Read the answer" : "Follow up");
      if (page === "the step with nobody named") return /^Nudge your introducer/.test(was) && (unread ? now === "Read what your introducer wrote" : /^Follow up with your introducer/.test(now));
      if (MAILS.includes(page))
        return (
          / about your intro at ACME~You asked /.test(was) &&
          (unread ? /^Read what (Dana|the person you asked) wrote about ACME~You asked for an intro [^~]*\./.test(now) : now === was.replace(/Nudge (Maya|the person you asked) about your intro at ACME/g, "Follow up with $1 at ACME"))
        );
      // At Target, once the member wrote back to them: the company page has the same step, and the day Pipeline has.
      if (page === "the company's step" || page === "the company's card") return !unread && s.stage === "reach" && /^(follow\|Follow up\||Maya answered .*\|Follow up\|follow$)/.test(now);
      return false;
    },
    live: true,
  },
  {
    n: "3, on Intros",
    name: 'The same on Pipeline\'s Intros and in the bell: "Wrote back Dec 22" with "Read the answer", where it said they were waited for',
    why: "the answer is there to read",
    looks: /"conversation":"cv|to the conversation/,
    is: ({ s, page }) => (s.intro === "answered" || s.intro === "back") && (page === "the row on Intros" || page === "the line in the bell"),
    live: true,
  },
  {
    n: "4",
    name: 'Beside "Reply to Priya" the line said "Book a meeting with Priya": it is "Book a meeting with Priya when you write back", then "Follow up with Priya to book a meeting"',
    why: "two steps for one deal, side by side, on every deal at Replied",
    looks: /when you write back|to book a meeting/,
    is: ({ s, page, was, now }) =>
      s.stage === "replied" &&
      (LINES.includes(page)
        ? new RegExp(`^Book a meeting( with ${WHO})?$`).test(was) && (now === `${was} when you write back` || now === `${was.replace("Book a meeting", "Follow up")} to book a meeting`)
        : MAILS.includes(page) && /^Book a meeting/.test(was) && now === was.replace(/Book a meeting([^~]*?) at ACME~/g, "Follow up$1 at ACME to book a meeting~")),
    live: true,
  },
  {
    n: "5",
    name: 'No step names a page that is "Coming soon": "Send Acme a proposal" and "Send the contract" are "Follow up with Priya"',
    why: "the tap would end on a closed page. Pipeline said so already where nothing is drafted yet",
    looks: new RegExp(`^Follow up( with ${WHO})?( at ACME~.*| today| Dec 28|, overdue)?$`),
    is: ({ s, doors, page, was, now }) =>
      s.stage === "meeting" &&
      doors !== "both open" &&
      (LINES.includes(page)
        ? was === "Send the contract" && new RegExp(`^Follow up( with ${WHO})?$`).test(now)
        : page === "the step with nobody named"
          ? was === "Send a proposal" && /^Follow up( today| Dec 28|, overdue)?$/.test(now)
          : MAILS.includes(page) && /^Send ACME a proposal~/.test(was) && new RegExp(`^Follow up( with ${WHO})? at ACME~`).test(now)),
    live: true,
  },
  {
    n: "6",
    name: 'At Target the deal\'s drawer said "Write a note" while its company page said "Find who decides": the drawer says what the company page says',
    why: "two first steps for one company",
    looks: /^Find who decides$/,
    is: ({ s, page, was, now, step }) => s.stage === "reach" && page === "the line in the deal's drawer" && /^(Write a note|Write to (Priya|the CEO))$/.test(was) && now === step,
    live: true,
  },
  { n: "7", name: '"9.5k" typed as a price was saved as $10 a month: it is $9,500', why: "a wrong price", looks: /^\d+$/, is: () => false, live: true },
  {
    n: "8",
    name: 'The morning email and the connector call a contract a contract: "Check in on your contract with Acme", where they said "proposal"',
    why: "Pipeline's card said contract already",
    looks: /your contract (with|to) ACME|^Send (the|your) contract$|^Send ACME your contract/,
    is: ({ s, doors, page, was, now }) =>
      (s.stage === "proposal" && s.paper[0] === "c" && MAILS.includes(page) && now === was.replace(/your proposal to ACME/g, "your contract with ACME")) ||
      // With a page open, what goes out after a meeting has its own name too, on the line and beside it.
      (s.stage === "meeting" &&
        doors !== "both closed" &&
        ((page === "the step with nobody named" && was === "Send a proposal" && /^Send (the|your) (contract|proposal)$/.test(now)) ||
          (LINES.includes(page) && was === "Send the contract" && now === "Send your contract") ||
          (MAILS.includes(page) && now === was.replace(/Send ACME a proposal~/g, "Send ACME your contract~")))),
    live: true,
  },
  { n: "9", name: 'A page opened before a deal was won can\'t move it: "That deal is won now. Reload the page to move it."', why: "an old tab wiped a won deal's terms", looks: /^That deal is won now\./, is: () => false, live: true },
  { n: "10", name: "A deal that goes back to Target or Sent, by hand or because they wrote or were written to, counts its follow-ups from 0", why: "it went quiet again on its first day back", looks: /^$/, is: () => false, live: true },
  { n: "11", name: "A deal that comes back forgets the day it was closed, so closed again it shows the new day", why: "it showed the first closing day", looks: /^$/, is: () => false, live: true },
  { n: "12", name: "With the calendar taken off, a deal due on the day of a meeting only the calendar knew is due on its ordinary day", why: "the day came from the calendar the member took off", looks: /^$/, is: () => false, live: true },
  {
    n: "13",
    name: 'An intro asked for says one thing: "Merlin reminds you about Dana on Dec 28.", where it said "Moved to Sent. You asked Dana, and Merlin reminds you on Dec 28."',
    why: "the member has just asked Dana, and sees the deal move. The day is the news",
    looks: /^Merlin reminds you about \w+ on /,
    is: () => false,
    live: true,
  },
];
/** What a tap says now, from what the release said: the same person and the same day, and without a day only whom they asked (kind 13). */
const kind13 = (was: string) => was.replace(/^(?:Moved to Sent|Logged)\. You asked (\w+), and Merlin reminds you on /, "Merlin reminds you about $1 on ").replace(/^Logged\. (?=You asked \w+\.$)/, "");
/** Not words on a page: each has its own check below. */
const APART = ["7", "9", "10", "11", "12", "13"];

/* ---------- one clock, one world ---------- */
const T0 = Date.parse("2026-12-24T15:00:00.000Z");
let NOW = T0;
const Real = Date;
class Still extends Real {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(NOW);
  }
  static now() {
    return NOW;
  }
}
(globalThis as { Date: unknown }).Date = Still;
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const say = console.log;
const at = (f: string) => import(pathToFileURL(path.join(ROOT, f)).href) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
/** A short sum of what is too long to keep. */
const sum = (x: unknown) => createHash("sha1").update(typeof x === "string" ? x : JSON.stringify(x) ?? "").digest("base64url").slice(0, 6);
/** The same dice in both checkouts. */
let rnd = dice(7);
const pick = <X,>(a: readonly X[]) => a[Math.floor(rnd() * a.length)];
const copy = <X,>(x: X): X => JSON.parse(JSON.stringify(x)) as X;

const W = await at("scripts/homeLoopWorld.mts");
const DIR = mkdtempSync(path.join(tmpdir(), "rn-pipe2off-"));
W.writeWorld(DIR, NOW);
Object.assign(process.env, W.worldEnv(DIR));
for (const k of W.WORLD_UNSET) delete process.env[k];
for (const k of ["RN_PIPE2", "RN_MONEY", "RN_MONEY_SOW", "RN_FIRST_REPLY", "RN_VISITORS", "RN_VIEWS", "RN_PROPOSALS", "RN_CONTRACTS_OPEN"]) delete process.env[k];

const STAGES = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow", "quiet"];
const LINE = ["reach", "sent", "replied", "meeting", "proposal", "won"];
const PER = 240;
/** Whose deals are asked with which pages closed. */
const ASKED: [Doors, string[], number[]][] = [
  ["both closed", ["proposals", "contracts"], [0, 1, 2]],
  ["contracts open", ["proposals"], [3]],
  ["both open", [], [4]],
];
const MEMBERS = 5;
const sits: Sit[][] = Array.from({ length: MEMBERS }, () =>
  Array.from({ length: PER }, () => ({
    stage: pick(STAGES),
    follow: pick([0, 0, 1, 2]),
    out: pick(["before", "after"] as const),
    intro: rnd() < 0.45 ? "none" : pick(["asked", "seen", "answered", "back", "made", "declined"] as const),
    paper: rnd() < 0.45 ? "none" : pick(["p-draft", "p-live", "p-opened", "p-you", "p-done", "c-draft", "c-live", "c-you", "c-done"] as const),
    to: pick(["named", "named", "role", "nobody", "other"] as const),
    due: pick(["late", "today", "ahead", "none"] as const),
    value: rnd() < 0.5,
    won: rnd() < 0.5,
  })),
);
const co = (k: number) => `c_lpx${String(k).padStart(4, "0")}`;
const tok = (r: number) => `tok-off-round-${String(r).padStart(4, "0")}`;
const mid = (r: number) => `mem_off_${r}`;
{
  const f = path.join(DIR, "intel-seed.json");
  const seed = JSON.parse(readFileSync(f, "utf8"));
  const base = seed.companies[0].fields;
  for (let k = 0; k < PER; k++) seed.companies.push({ id: co(k), fields: { ...base, name: `Madeup ${k} Works`, website: `madeup${k}works.example` } });
  for (let r = 0; r < MEMBERS; r++) seed.members.push({ id: mid(r), name: `Round ${r} Offmade`, email: `off-${r}@example.com`, title: "Fractional VP Sales", token: tok(r) });
  writeFileSync(f, JSON.stringify(seed));
}
/** Every member's deals: put in once the taps are done, so a tap saves a small file. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fill(st: any) {
  for (let r = 0; r < MEMBERS; r++) {
    const m = mid(r);
    st.seen[m] = iso(NOW - DAY);
    for (const k of ["profiles", "paths", "network"]) st[k][m] = copy(st[k][W.ID.LONG]);
    st.billing.members[m] = copy(st.billing.members[W.ID.LONG]);
    const readAt = { a: iso(NOW - DAY), b: iso(NOW - DAY) };
    const talk = (id: string, b: string, first: [string, string], then: [string, string]) =>
      st.conversations.push({ id: `${id}${r}`, a: m, b, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "a", by: first[0], at: iso(NOW - 3 * DAY), text: first[1] }, { id: "b", by: then[0], at: iso(NOW - 2 * DAY), text: then[1] }], readAt });
    // Dana answered and waits. Maya answered, and the member wrote back.
    talk("cvd", "mem_loop_dana", [m, "Hi Dana."], ["mem_loop_dana", "Happy to help there."]);
    talk("cvm", "mem_loop_maya", ["mem_loop_maya", "Sure, I know them."], [m, "Thank you, Maya."]);
    const entries: unknown[] = [];
    const intros: unknown[] = [];
    sits[r].forEach((x, k) => {
      const n = LINE.indexOf(x.stage);
      const dates: Record<string, string> = { reach: iso(NOW - 30 * DAY) };
      if (x.stage !== "reach") dates.sent = iso(NOW - 14 * DAY);
      if (n >= 2) dates.replied = iso(NOW - 6 * DAY);
      if (n >= 3) dates.meeting = iso(NOW - 5 * DAY);
      if (n >= 4) dates.proposal = iso(NOW - 4 * DAY);
      dates[x.stage] ??= iso(NOW - 3 * DAY);
      const id = `pl${r}x${k}`;
      const e: Record<string, unknown> = {
        id, companyId: co(k), stage: x.stage, channel: x.intro === "none" ? "email" : "intro", source: "record", dates, via: { [x.stage]: "you", ...(n > 1 ? { sent: "note" } : {}) },
        to: x.to === "named" || x.to === "other" ? { name: "Priya Raman", role: "COO" } : x.to === "role" ? { role: "CEO" } : {},
        due: x.due === "none" || n < 0 || x.stage === "won" ? null : day(NOW + (x.due === "late" ? -3 : x.due === "today" ? 0 : 4) * DAY),
        follow: x.follow, lastOut: iso(NOW - (x.out === "before" ? 10 : 1.5) * DAY), seen: { seats: [] }, notes: [], log: [], createdAt: iso(NOW - 31 * DAY), updatedAt: iso(NOW - 2 * DAY),
        ...(x.value ? { value: { amount: 9000, per: "month" } } : {}),
        ...(x.stage === "won" && x.won ? { won: { pricing: "monthly", rate: 9000, hours: null, start: "2026-11", months: 6, merlin: true, at: iso(NOW - 3 * DAY) } } : {}),
        ...(x.to === "other" ? { otherSeen: true } : {}),
      };
      if (x.intro !== "none") {
        const name = x.intro === "answered" ? "Dana Whitmade" : x.intro === "back" ? "Maya Chenmade" : "Sam Whitlow";
        e.introId = `in${r}x${k}`;
        intros.push({ id: `in${r}x${k}`, companyId: co(k), introducer: { name, role: "Advisor" }, status: x.intro === "made" || x.intro === "declined" ? x.intro : "asked", askedAt: iso(NOW - 12 * DAY), entryId: id, ...(x.intro === "made" ? { madeAt: iso(NOW - 2 * DAY) } : {}), ...(x.intro === "seen" ? { repliedAt: iso(NOW - 2 * DAY) } : {}) });
      }
      entries.push(e);
      const [kind, tone] = x.paper.split("-");
      const t = iso(NOW - 3 * DAY);
      const theirs = tone === "you" || tone === "done" ? { signed: { at: iso(NOW - DAY), name: "Priya Raman" } } : {};
      const mine = { at: iso(NOW - DAY / 2), name: "Round Offmade" };
      if (kind === "p")
        (st.proposals ??= []).push({
          id: `pr${r}x${k}`, memberId: m, companyId: co(k), title: "Proposal", version: 1, rev: 1, createdAt: t, updatedAt: t, blocks: [], fields: {}, sources: {}, notes: [], versions: [], company: { id: co(k), name: `Madeup ${k} Works` }, templateId: null,
          sends: tone === "draft" ? [] : [{ id: "s1", version: 1, sentAt: t, expiresAt: iso(NOW + 20 * DAY), signer: { name: "Priya Raman", email: "priya@example.com" }, memberMode: "after", events: tone === "opened" ? [{ kind: "viewed", at: iso(NOW - 2 * DAY) }] : [], ...theirs, ...(tone === "done" ? { member: { ...mine, kind: "typed", how: "countersigned", typed: "Round Offmade" } } : {}) }],
        });
      if (kind === "c")
        (st.documents ??= []).push({
          id: `do${r}x${k}`, memberId: m, companyId: co(k), title: "Services agreement", createdAt: t, updatedAt: t, ...(tone === "draft" ? {} : { sentAt: t }),
          signers: [{ id: "sg1", name: "Priya Raman", email: "priya@example.com", ...theirs }, { id: "sg2", name: "Round Offmade", email: `off-${r}@example.com`, sender: true, ...(tone === "done" ? { signed: mine } : {}) }], fields: [], events: [],
        });
    });
    st.pipeline[m] = { entries, intros };
  }
}

/* ---------- what is asked ---------- */
const T = await at("lib/table.ts");
const P = await at("lib/pipeline.ts");
const PA = await at("lib/pipelineActions.ts");
const RS = await at("lib/company/records.ts");
const DL = await at("lib/dayList.ts");
const MO = await at("app/post/pipeline/model.ts");
const DS = await at("app/post/ui3/dealState.ts");
const PM = await at("app/post/ui3/company/pageModel.ts");
const TOOLS = await at("lib/mcp/tools.ts");
const INBOX = await at("lib/inbox.ts");
const { setPlanShow } = await at("lib/soon.ts");
const pub = T.tableInternals.pubId as (id: string) => string;

/** One release's answers. A line is kept once, and spoken of by its number. */
interface Said {
  release: string;
  words: string[];
  /** In order: every deal asked, the numbers of its lines, one a page, then the short sums of the rest of the deal and of the company. */
  deals: string[];
  /** The parts a deal, a company's record and a member's pipeline had: a new part is told on its own, not on every deal. */
  parts: { deal: string[]; company: string[]; pipeline: string[] };
  members: Record<string, string>;
  /** In order: what each tap said, the sum of what it left, what the same tap said again, what Undo said, the sum of what that left. */
  taps: string[];
  /** One short sum a made-up pipeline. */
  rules: Record<string, string>;
  prices: Record<string, string>;
}
const words: string[] = [];
const wordAt = new Map<string, number>();
const w = (t: string) => {
  let n = wordAt.get(t);
  if (n === undefined) wordAt.set(t, (n = words.push(t) - 1));
  return n.toString(36);
};
/** One company's name and one deal's ids out of a line, so the same words are the same line. */
const plain = (t: string) => t.replace(/Madeup \d+ Works/g, "ACME").replace(/madeup\d+works\.example/g, "acme.example").replace(/\b(pl|in|pr|do)\d+x\d+\b/g, "$1").replace(/\bcv([dm])\d+\b/g, "cv$1").replace(/\bc_[A-Za-z0-9_-]{12}\b/g, "c_");

const PAGES = [
  "the line on Pipeline's card",
  "the day on Pipeline's card",
  "the line in the deal's drawer",
  "the button in lists",
  "the company's step",
  "the company's card",
  "the row on Home",
  "the line in the bell",
  "the list of what is due",
  "the morning email and the connector's list",
  "the step with nobody named",
  "the row on Intros",
];
const REST = ["the deal itself", "the company's record"];
interface Asked {
  r: number;
  k: number;
  doors: Doors;
  lines: string[];
  rest: Record<string, unknown>[];
}

async function askDeals() {
  const out: Asked[] = [];
  const members: Said["members"] = {};
  const pipeline = new Set<string>();
  const today = day(NOW);
  for (const [doors, soon, rounds] of ASKED) {
    setPlanShow({ soon });
    if (soon.includes("proposals")) delete process.env.RN_PROPOSALS;
    else process.env.RN_PROPOSALS = "on";
    if (soon.includes("contracts")) delete process.env.RN_CONTRACTS_OPEN;
    else process.env.RN_CONTRACTS_OPEN = "on";
    for (const r of rounds) {
      const view = await PA.pipelineViewFor(tok(r));
      const ids = sits[r].map((_, k) => pub(co(k)));
      const recs = await RS.companyRecords(tok(r), ids);
      const home = await DL.homeDay(tok(r), "UTC");
      const mail = await PA.dueFollowUpsFor(mid(r));
      const mcp = await TOOLS.myPipeline({ member: { id: mid(r), token: tok(r) } });
      for (const k of Object.keys(view)) pipeline.add(k);
      members[`member ${r}, ${doors}`] = JSON.stringify({ counts: view.counts, open: view.openMonthly, won: view.wonMonthly, valued: view.valued, "rows on Home": home.follow.length, due: view.due.length, mail: mail.length, connector: mcp.counts, sees: mcp.merlin_sees });
      for (let k = 0; k < PER; k++) {
        const id = `pl${r}x${k}`;
        const d = view.entries.find((e: { id: string }) => e.id === id);
        const rec = recs.get(ids[k]);
        const n = MO.nextOf(d, today);
        const top = PM.topOf({ name: `Madeup ${k} Works`, locked: false, record: rec, deal: d, daysSince: () => 1 });
        const { next_step, ...tool } = mcp.entries.find((e: { entry_id: string }) => e.entry_id === id);
        const { waits: _waits, next, intro, ...deal } = d;
        const { nextStep: step, ...company } = rec;
        const asks = view.intros.filter((z: { entry?: string }) => z.entry === id) as Record<string, unknown>[];
        const bell = INBOX.dealLines({ items: ["answer", "reply", "meeting"].map((kind) => ({ id: `${kind}:${id}`, kind, deal: id, at: iso(NOW), read: false, line: "" })), unread: 3 }, view).items as { line: string; act: string; conversation?: string }[];
        const mine = <X,>(list: X[], key: string) => list.filter((f) => (f as Record<string, unknown>)[key] === id);
        const told = [...mine(mail, "entryId").map((f) => `${(f as { title: string }).title}~${(f as { line: string }).line}`), ...mine(mcp.follow_ups_due, "entry_id").map((f) => `${(f as { follow_up: string }).follow_up}~${(f as { line: string }).line}`)];
        const lines = [
          n.title,
          `${n.due}|${n.hot}|${n.late}`,
          MO.nextOf(d, today, step.label || null).title,
          DS.stepWords(rec, d),
          `${step.key}|${step.label}|${step.due}|${step.late}`,
          `${top.head}|${top.line ?? ""}|${top.button}|${top.act}`,
          (mine(home.follow, "entry") as Record<string, unknown>[]).map((f) => [f.kind, f.title, f.why, f.act, f.button, f.late, f.hide].join("|")).join(" and "),
          bell.map((x) => `${x.line}|${x.act}${x.conversation ? "|to the conversation" : ""}`).join(" and "),
          (mine(view.due, "id").length ? mine(view.due, "id") : mine(view.due, "entry")).map((f) => `${(f as { title: string }).title}~${(f as { line: string }).line}`).join(" and "),
          [...new Set(told)].join(" and "),
          [...new Set([next, next_step ?? null])].join(" and "),
          JSON.stringify(asks.map(({ repliedAt, conversation, back }) => ({ repliedAt, conversation, back }))),
        ].map((t) => plain(String(t)));
        // An intro ask without its answer, which has its own page above.
        const quiet = ({ repliedAt: _at, conversation: _in, back: _back, ...ask }: Record<string, unknown> = {}) => ask;
        out.push({ r, k, doors, lines, rest: [{ ...deal, "its intro": quiet(intro), "the connector's": tool, "on Intros": asks.map(quiet), "due in the email": mine(mail, "entryId").map((f) => (f as { due: string }).due) }, company] });
      }
    }
  }
  setPlanShow({ soon: ["proposals", "contracts"] });
  delete process.env.RN_PROPOSALS;
  delete process.env.RN_CONTRACTS_OPEN;
  return { asked: out, members, pipeline: [...pipeline].sort() };
}

/**
 * Kinds 10 and 11: a deal moved back to Target or Sent counts its follow-ups from 0, and one that was closed or had gone quiet forgets
 * that day when it moves. Those parts of such a deal are left out of what is compared, and checked by themselves below. `stood`: the
 * stage each deal had before. `seen`: what Merlin saw may move it on from there, so when it goes quiet again differs too. Everything
 * else of it, and every other deal, is compared whole.
 */
const CLOSED = ["lost", "notnow", "quiet"];
function lessBack<T>(v: T, stood: ReadonlyMap<string, string>, seen = false): T {
  // What is due after a look at Gmail: a deal that look took back to Sent may be due, or quiet, at another time.
  if (Array.isArray(v)) return v.filter((x) => !(seen && x?.entryId && !x.dates && "follow" in x && x.stage === "sent")).map((x) => lessBack(x, stood, seen)) as T;
  if (!v || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  const [was, at] = [stood.get(String(o.entryId ?? o.id)), String(o.stage)];
  const went = seen && Array.isArray(o.log) && o.log.some((l) => /^Back to (Sent|Target)/.test(l.text));
  const [closed, start] = [(!!was && CLOSED.includes(was)) || went, !!was && was !== at && (at === "sent" || at === "reach")];
  if (typeof o.entryId === "string" && !o.dates && "follow" in o && (closed || start || seen)) return { ...o, follow: "-", ...(closed ? { due: "-", days: "-" } : {}) } as T;
  if (typeof o.id === "string" && o.dates && o.via && (closed || start)) {
    const less = (d: unknown) => (closed ? Object.fromEntries(Object.entries(d as object).filter(([k]) => !CLOSED.includes(k) || (!seen && k === at))) : d);
    return { ...o, follow: "-", dates: less(o.dates), via: less(o.via), ...(seen && closed ? { stage: "-", due: "-", log: "-" } : {}) } as T;
  }
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, lessBack(x, stood, seen)])) as T;
}

/* the taps */
const TAPS_AT = Date.parse("2026-12-24T15:00:00.000Z");
async function askTaps(): Promise<[string, string][]> {
  const me = W.ID.LONG;
  const A = W.DEALS[9][0] as string;
  const C = W.PICKABLE[2][0] as string;
  const deal = (stage: string, o: Record<string, unknown> = {}) => {
    const n = LINE.indexOf(stage);
    const dates: Record<string, string> = { reach: iso(TAPS_AT - 30 * DAY) };
    if (stage !== "reach") dates.sent = iso(TAPS_AT - 14 * DAY);
    if (n >= 2) dates.replied = iso(TAPS_AT - 6 * DAY);
    if (n >= 3) dates.meeting = iso(TAPS_AT - 5 * DAY);
    if (n >= 4) dates.proposal = iso(TAPS_AT - 4 * DAY);
    dates[stage] ??= iso(TAPS_AT - 3 * DAY);
    return { id: "e1", companyId: A, stage, channel: "email", source: "record", dates, via: { [stage]: "you" }, to: { name: "Priya Raman", role: "COO" }, due: n < 1 || stage === "won" ? null : day(TAPS_AT - 2 * DAY), follow: 0, lastOut: iso(TAPS_AT - 10 * DAY), seen: { seats: [] }, notes: [{ at: iso(TAPS_AT - 9 * DAY), text: "They like the plan." }], log: [{ at: iso(TAPS_AT - 14 * DAY), text: "Sent" }], createdAt: iso(TAPS_AT - 31 * DAY), updatedAt: iso(TAPS_AT - 2 * DAY), ...o };
  };
  const ask = (o: object = {}) => [{ id: "i1", companyId: A, introducer: { name: "Sam Whitlow", role: "Advisor" }, status: "asked", askedAt: iso(TAPS_AT - 8 * DAY), entryId: "e1", ...o }];
  const states: [string, object, object[]?, object[]?][] = [
    ...STAGES.map((s) => [`a deal at ${P.STAGE_WORDS[s]}`, deal(s)] as [string, object]),
    ["a deal at Sent, followed up twice", deal("sent", { follow: 2, value: { amount: 9000, per: "month" } })],
    ["a deal at Replied, a note out ten minutes ago", deal("replied", { lastOut: iso(TAPS_AT - 10 * 60_000), follow: 1 })],
    ["a deal at Sent, an intro asked for and answered", deal("sent", { channel: "intro", introId: "i1" }), ask({ repliedAt: iso(TAPS_AT - 2 * DAY) })],
    ["a deal at Target, an intro asked for", deal("reach", { channel: "intro", introId: "i1" }), ask()],
    ["a deal at Won, with its terms", deal("won", { won: { pricing: "monthly", rate: 9000, hours: null, start: "2026-11", months: 6, merlin: true, at: iso(TAPS_AT - 3 * DAY) } })],
    ["a lost deal, another open there", deal("lost"), [], [deal("sent", { id: "e2" })]],
  ];
  const id = "e1";
  const a = pub(A);
  const taps: [string, Record<string, unknown>][] = [
    ...[...LINE, "lost", "notnow"].map((stage) => [`move to ${P.STAGE_WORDS[stage]}`, { type: "pipeline.move", id, stage }] as [string, Record<string, unknown>]),
    ["mark lost", { type: "pipeline.close", id, stage: "lost" }],
    ["mark not now", { type: "pipeline.close", id, stage: "notnow" }],
    ["reopen", { type: "pipeline.reopen", id }],
    ["done", { type: "pipeline.done", id }],
    ["followed up", { type: "pipeline.followed", id }],
    ["not now", { type: "pipeline.snooze", id }],
    ["correct it", { type: "pipeline.correct", id }],
    ["remove", { type: "pipeline.remove", id }],
    ["add a note", { type: "pipeline.note", id, text: "A second note" }],
    ["hide a late one", { type: "pipeline.hideLate", ids: [id] }],
    ["a price", { type: "pipeline.value", id, value: "9k a month" }],
    ["no price", { type: "pipeline.value", id, value: null }],
    ["what they pitched", { type: "pipeline.value", id, pitch: "Fractional VP Sales" }],
    ["the Won terms", { type: "pipeline.won", id, pricing: "monthly", rate: "12k", start: "2027-01", months: "6", merlin: true }],
    ["the Won terms, by the hour", { type: "pipeline.won", id, pricing: "hourly", rate: "250", hours: "10", start: "2027-01", months: null, merlin: false }],
    ["a note sent", { type: "pipeline.sent", companyId: a, channel: "email", to: { name: "Priya Raman", role: "COO" }, from: "record" }],
    ["a note marked sent", { type: "pipeline.sent", companyId: a, channel: "linkedin", to: { name: "Omar Stone", role: "CEO" }, from: "record", mark: true }],
    ["an intro asked for", { type: "pipeline.sent", companyId: a, channel: "intro", intro: true, to: { name: "Bea Lund" }, from: "network", mark: true }],
    ["a note marked sent somewhere new", { type: "pipeline.sent", companyId: pub(C), channel: "email", to: { name: "Omar Stone", role: "CEO" }, from: "record", mark: true }],
    ["add two companies", { type: "pipeline.add", companyIds: [a, pub(C)] }],
    ["add a deal", { type: "pipeline.deal", companyId: a, stage: "meeting", value: "9000", pitch: "Fractional VP Sales" }],
    ["add a deal somewhere new", { type: "pipeline.deal", companyId: pub(C), stage: "proposal", value: "12000" }],
    ["the intro was made", { type: "pipeline.introMark", id: "i1", status: "made" }],
    ["the intro was declined", { type: "pipeline.introMark", id: "i1", status: "declined" }],
    ["one of the new Pipeline's taps", { type: "pipeline.terms", id, amount: "9000", per: "month" }],
    ["another of its taps", { type: "pipeline.call", id, how: "yes" }],
  ];
  const flat = (s: string) => s.replace(/\b[a-z]{2}[0-9a-f]{16}\b/g, "NEW").replace(/2026-12-\d\dT[\d:.]+Z/g, "TIME");
  const out: [string, string][] = [];
  const keep = copy((await T.loadState()).pipeline[me]);
  for (const [state, e, intros, more] of states)
    for (const [tap, y] of taps) {
      // A page says where the deal stood when it moves it. Left out: kind 9.
      const x = y.type === "pipeline.move" ? { ...y, from: (e as { stage: string }).stage } : y;
      const stood = new Map([[id, (e as { stage: string }).stage]]);
      NOW = TAPS_AT;
      await T.tableInternals.mutate((s: { pipeline: Record<string, unknown> }) => void (s.pipeline[me] = copy({ entries: [e, ...(more ?? [])], intros: intros ?? [] })));
      const run = async (y: object) => {
        try {
          return String((await PA.performPipeline(W.TOK.LONG, y)).message);
        } catch (err) {
          return `Refused: ${(err as Error).message}`;
        }
      };
      const left = async () => {
        const l = (await T.loadState()).pipeline[me];
        return sum(flat(JSON.stringify([lessBack(l.entries.map(({ markUndo: _m, ...rest }: Record<string, unknown>) => rest), stood), l.intros, l.off ?? {}])));
      };
      const said = await run(x);
      const after = await left();
      NOW += 60_000;
      const last = (await T.loadState()).pipeline[me].entries.map((z: { id: string }) => z.id).pop();
      const again = await run(x);
      const undo = await run({ type: "pipeline.unsent", id: last });
      out.push([`${tap}, on ${state}`, [w(said), after, w(again), w(undo), await left()].join(" ")]);
    }
  NOW = T0;
  await T.tableInternals.mutate((s: { pipeline: Record<string, unknown> }) => void (s.pipeline[me] = keep));
  return out;
}

/* the rules that move a deal by themselves */
let threw = 0;
function askRules(): { rules: Said["rules"]; asked: number } {
  rnd = dice(11);
  const maybe = (p: number) => rnd() < p;
  const ago = (max: number) => iso(NOW - Math.round(rnd() * max * 24 * 60) * 60_000);
  let made = 0;
  let asked = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Any = any;
  const deal = (companyId: string): Any => {
    const stage = pick(STAGES);
    const n = LINE.indexOf(stage);
    const dates: Record<string, string> = {};
    let t = NOW - 60 * DAY * rnd();
    for (const s of LINE.slice(0, Math.max(1, n + 1)))
      if (s === stage || maybe(0.85)) {
        dates[s] = iso(t);
        t = Math.min(t + rnd() * 8 * DAY, NOW - 60_000);
      }
    if (n < 0) (dates.sent = iso(NOW - 40 * DAY)), (dates[stage] = ago(90));
    return {
      id: `d${made++}`, companyId, stage, channel: pick(["email", "linkedin", "merlin", "intro", "other", "call"]), source: pick(["record", "note", "gmail", "intro", "lead", "proposal", "agent"]), dates, via: { [stage]: pick(["you", "gmail", "calendar", "auto", "note"]) },
      to: pick([{}, { name: "Priya Raman", role: "COO" }, { role: "CEO" }, { name: "Omar Stone", google: true }, { memberId: "mem_x", name: "Dana Whitmade" }]),
      due: maybe(0.75) && n >= 0 && stage !== "won" ? day(NOW + Math.round(rnd() * 16 - 8) * DAY) : null, follow: pick([0, 0, 1, 2, 3]), lastOut: ago(50),
      seen: { ...(maybe(0.5) ? { seats: maybe(0.5) ? [] : ["se1"] } : {}), ...(maybe(0.3) ? { in: ago(30) } : {}), ...(maybe(0.3) ? { out: ago(30) } : {}), ...(maybe(0.2) ? { met: day(NOW - rnd() * 20 * DAY) } : {}), ...(maybe(0.2) ? { next: day(NOW + rnd() * 10 * DAY) } : {}) },
      notes: maybe(0.3) ? [{ at: ago(10), text: "They like the plan." }] : [], log: [{ at: ago(30), text: "Sent" }], createdAt: iso(NOW - 61 * DAY), updatedAt: ago(20),
      ...(maybe(0.3) ? { value: { amount: pick([4000, 9500, 12000]), per: "month" } } : {}), ...(maybe(0.15) ? { route: "r1" } : {}), ...(maybe(0.15) ? { conversationId: `cv${made}` } : {}), ...(maybe(0.1) ? { lateOff: day(NOW - 2 * DAY) } : {}), ...(maybe(0.1) ? { again: true } : {}),
      ...(stage === "won" && maybe(0.6) ? { won: { pricing: "monthly", rate: 9000, hours: null, start: pick(["2026-09", "2026-12", "2027-02"]), months: pick([null, 3, 6]), merlin: maybe(0.5), at: ago(30) } } : {}),
    };
  };
  const rules = new Map<string, string[]>();
  for (let round = 0; round < 8; round++) {
    const answers = new Map<string, unknown[]>();
    const stood = new Map<string, string>();
    const ask = (q: string, f: () => unknown) => {
      asked++;
      let v: unknown;
      try {
        v = f();
      } catch (e) {
        threw++;
        v = `threw: ${(e as Error).message}`;
      }
      answers.set(q, [...(answers.get(q) ?? []), v instanceof Set ? [...v].sort() : lessBack(v ?? "nothing", stood, /^(what Merlin sees|which follow-ups)/.test(q))]);
    };
    const log: Any = { entries: [], intros: [], ...(maybe(0.4) ? { off: { "answer:x|y": iso(NOW) } } : {}) };
    const signals = new Map<string, Any>();
    const replies = new Map<string, string>();
    const peers = new Map<string, string>();
    const newAt = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const c = `c${k}`;
      const e = deal(c);
      if (maybe(0.35)) {
        const i: Any = { id: `in${k}`, companyId: c, introducer: pick([{ name: "Dana Whitmade", role: "Advisor" }, { memberId: "mem_x" }, { name: "Omar Stone", google: true }]), status: pick(["asked", "asked", "asked", "made", "declined"]), askedAt: ago(20), entryId: e.id };
        if (i.status === "made") i.madeAt = ago(5);
        if (i.status === "declined") i.declinedAt = ago(5);
        if (maybe(0.3)) i.repliedAt = ago(6);
        if (maybe(0.3)) {
          i.conversationId = `cvi${k}`;
          if (maybe(0.6)) replies.set(i.conversationId, ago(8));
        }
        if (maybe(0.4)) peers.set(`mem_x|${c}`, ago(8));
        e.introId = i.id;
        log.intros.push(i);
      }
      if (e.conversationId && maybe(0.6)) replies.set(e.conversationId, ago(12));
      if (maybe(0.7))
        signals.set(c, {
          ...(maybe(0.5) ? { outAt: ago(25) } : {}), ...(maybe(0.4) ? { inAt: ago(25) } : {}), ...(maybe(0.3) ? { outFirstAt: ago(10) } : {}), ...(maybe(0.3) ? { firstDay: day(NOW - rnd() * 10 * DAY) } : {}), ...(maybe(0.3) ? { metDay: day(NOW - rnd() * 20 * DAY) } : {}), ...(maybe(0.3) ? { nextDay: day(NOW + rnd() * 12 * DAY) } : {}),
          ...(maybe(0.4) ? { person: { name: pick(["Omar Stone", "Priya Raman"]), title: "COO" } } : {}), ...(maybe(0.4) ? { seats: pick([[], ["se1"], ["se1", "se3"], ["se3"]]), seatFacts: { se3: { start: pick(["2026-12", "2024-01", null]), addedAt: ago(10), type: pick(["Fractional", "Full-time"]) } } } : {}),
        });
      log.entries.push(e);
      stood.set(e.id, e.stage);
    }
    for (let k = 0; k < 12; k++) {
      const first = ago(12);
      newAt.add(`n${k}`);
      signals.set(`n${k}`, { outAt: first, outFirstAt: first, firstDay: maybe(0.8) ? first.slice(0, 10) : day(NOW - 40 * DAY), ...(maybe(0.5) ? { person: { name: "Lena Ortiz", title: "CFO" } } : {}), ...(maybe(0.3) ? { inAt: ago(5) } : {}) });
    }
    for (const gmail of [true, false])
      for (const later of [0, 3, 12])
        ask(`what Merlin sees moves a deal${gmail ? ", with Gmail" : ""}, ${later} days on`, () => {
          const l = copy(log);
          let id = 0;
          return [P.detectAll(l, { signals, replies, peers, gmail, newAt, newId: () => `new${id++}` }, NOW + later * DAY), l];
        });
    ask("what is left out of suggestions", () => P.pipelineHidden(copy(log), NOW));
    // Money counts how many members the two sums are made of (RN_MONEY): two numbers more, which no page shows with it off.
    ask("the outcomes admin counts", () => (({ monthlyMembers: _m, monthlyMembersThroughMerlin: _t, ...x }: Any) => x)(P.outcomeStats({ pipeline: { a: copy(log) } }, NOW)));
    for (const see of [undefined, { signals, replies, peers, gmail: true }]) ask(`which follow-ups are due${see ? ", after a look at Gmail" : ""}`, () => P.dueFollowUps({ pipeline: { a: copy(log) } }, "a", NOW, see).map(({ waits: _w, ...f }: Any) => f));
    for (const [what, g, c, p] of [["all of it", true, true, true], ["Gmail", true, false, false], ["the calendar", false, true, false], ["contacts", false, false, true]] as const)
      ask(`Google taken off, ${what}`, () => {
        const l = copy(log);
        // Kind 12: the day of a meeting only the calendar knew goes with it.
        const met = new Set(c ? l.entries.filter((e: Any) => e.due && e.due === e.seen.next).map((e: Any) => e.id) : []);
        const n = P.forgetGoogle(l, { gmail: g, calendar: c, google: p, names: new Set(["omar stone", "priya raman"]), emails: new Set(["omar@example.com"]) });
        for (const e of l.entries) if (met.has(e.id)) e.due = "-";
        return [n, l];
      });
    for (const e0 of log.entries.slice(0, 24)) {
      const on = (q: string, f: (e: Any, l: Any) => unknown) =>
        ask(q, () => {
          const l = copy(log);
          const e = l.entries.find((y: { id: string }) => y.id === e0.id);
          const r = f(e, l);
          return [r === l ? "the pipeline" : r ?? null, e, l.intros.find((i: { entryId: string }) => i.entryId === e.id) ?? null, l.entries.length];
        });
      for (const s of LINE) on(`a move to ${P.STAGE_WORDS[s]}`, (e) => P.moveEntry(e, s, NOW));
      for (const s of ["lost", "notnow"]) on(`closed as ${P.STAGE_WORDS[s]}`, (e) => P.closeEntry(e, s, NOW));
      on("reopened", (e) => P.reopenEntry(e, NOW));
      on("corrected", (e) => P.correctEntry(e, signals.get(e.companyId), NOW));
      on("followed up", (e) => P.followedUp(e, "you", NOW, NOW));
      on("put off 3 days", (e) => P.snoozeFollowUp(e, 3, NOW));
      on("done", (e) => P.doneMove(e, NOW));
      on("a note", (e) => P.addNote(e, "Call them in January.", NOW));
      on("a price", (e) => P.setDeal(e, { value: { amount: 9500, per: "month" } }, NOW));
      on("the terms", (e) => P.setWonTerms(e, { pricing: "monthly", rate: 9500, hours: null, start: "2027-01", months: 6, merlin: true }, NOW));
      on("added again", (e, l) => P.addEntry(l, { id: "again", companyId: e.companyId, nowMs: NOW }));
      on("a note used there", (e, l) => P.openEntry(l, { id: "again", companyId: e.companyId, channel: "email", to: { name: "Lena Ortiz" }, source: "note", via: "note", nowMs: NOW }));
      on("a way in picked", (e, l) => P.routeEntry(l, { id: "again", companyId: e.companyId, channel: "email", source: "note", nowMs: NOW }));
      on("an intro asked for", (e, l) => P.askIntro(l, { entryId: "again", introId: "inew", companyId: e.companyId, introducer: { name: "Dana Whitmade" }, nowMs: NOW, channel: "email" }));
      for (const kind of ["proposal_sent", "signed", "declined"]) on(`its proposal, ${kind.replace("_", " ")}`, (e, l) => P.pipelineEvent({ pipeline: { a: l } }, "a", e.companyId, kind, iso(NOW - DAY), () => "pnew", NOW));
      for (const s of ["made", "declined"]) on(`its intro ${s}`, (e, l) => ((i) => i && P.markIntro(i, s, "asker", NOW))(l.intros.find((y: { entryId: string }) => y.entryId === e.id)));
      on("small answers about it", (e) => [P.askReply(e, false, NOW), P.hasInbound(e, false), P.dealMonthly(e), P.whoWords(e.to, e.channel), P.whoWords(e.to, e.channel, "merlin")]);
    }
    for (const [q, list] of answers) rules.set(q, [...(rules.get(q) ?? []), sum(list)]);
  }
  return { rules: Object.fromEntries([...rules].map(([q, l]) => [q, l.join(" ")])), asked };
}

/* the prices */
const TYPED = [...new Set(["0", "9", "950", "9000", "9,000", "12500", "9.5", "9.55", "12.75", "9000.50", "-9000", "99999999"].flatMap((n) => ["", "$", "$ "].flatMap((a) => ["", "k", "K", " k", " a month", "/mo", " per month", "k/mo", "k a month", "/hr", "?"].map((b) => a + n + b)))), "", " ", "abc", "k", "$"];
function askPrices(): Record<string, string[]> {
  // The Won sheet adds up as the member types, with its own reading of the field.
  const sheet = /const num = dollarsIn/.test(readFileSync(path.join(ROOT, "app/post/WonSheet.tsx"), "utf8")) ? P.dollarsIn : (v: string) => Number(v.replace(/[$,\s]/g, ""));
  const terms = (v: string, pricing: string) => ((t) => String(t.terms?.rate ?? t.error))(P.cleanWon({ pricing, rate: v, hours: 40, start: "2027-01", months: 6 }, NOW));
  return {
    "the price on a deal": TYPED.map((v) => ((x) => String(x.error ?? x.value?.amount ?? "no price"))(P.cleanValue(v))),
    "the price a month in the Won terms": TYPED.map((v) => terms(v, "monthly")),
    "the price an hour in the Won terms": TYPED.map((v) => terms(v, "hourly")),
    "the sum the Won sheet shows": TYPED.map((v) => String(Math.round((sheet(v) || 0) * 100) / 100)),
  };
}

console.log = () => {};
const taps = await askTaps();
await T.tableInternals.mutate(fill);
const { asked, members, pipeline } = await askDeals();
const { rules, asked: ruleCount } = askRules();
const prices = askPrices();
console.log = say;
process.on("exit", () => rmSync(DIR, { recursive: true, force: true }));
const partsOf = (i: number) => [...new Set(asked.flatMap((a) => Object.keys(a.rest[i])))].sort();
const restSum = (a: Asked, i: number, keys: string[]) => sum(plain(JSON.stringify(keys.map((k) => a.rest[i][k] ?? null))));
if (threw) {
  console.log(`FAIL ${threw} of the rules' questions broke instead of answering: this file asks them the wrong way`);
  process.exit(1);
}

if (RECORD) {
  const parts = { deal: partsOf(0), company: partsOf(1), pipeline };
  const deals = asked.map((a) => [...a.lines.map(w), restSum(a, 0, parts.deal), restSum(a, 1, parts.company)].join(" "));
  const p = Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v.map(w).join(" ")]));
  const all: Said = { release: process.argv[process.argv.indexOf("--record") + 1] ?? "", words, deals, parts, members, taps: taps.map(([, v]) => v), rules, prices: p };
  writeFileSync(FILE, `${JSON.stringify(all, null, 0).replace(/","/g, '",\n"')}\n`);
  console.log(`Recorded what ${all.release} says: ${deals.length} deals, ${taps.length} taps, ${ruleCount} questions to the rules, ${TYPED.length} prices, ${words.length} lines.`);
  process.exit(0);
}

/* ---------- the release beside this code ---------- */
const old = JSON.parse(readFileSync(FILE, "utf8")) as Said;
const wordOf = (n: string | undefined) => (n === undefined ? "(not asked)" : old.words[parseInt(n, 36)]);
const quote = (t: string) => `"${(t || "nothing").replace(/~/g, ". ").slice(0, 220)}"`;
const both = (was: string, now: string) => `Release ${old.release} says ${quote(was)}. This code says ${quote(now)}.`;
const PAPER: Record<string, string> = { draft: "drafted", live: "out", opened: "opened by the client", you: "signed by the client, not yet by the member", done: "signed by both" };
/** One made-up deal in words. */
const dealWords = (s: Sit, doors: Doors) =>
  [
    `a deal at ${P.STAGE_WORDS[s.stage]}`,
    s.to === "nobody" ? "to nobody named" : s.to === "role" ? "to the CEO, unnamed" : `to Priya${s.to === "other" ? ", someone else there wrote back" : ""}`,
    s.follow ? `${s.follow} follow-up${s.follow > 1 ? "s" : ""} marked` : "no follow-up",
    `the last note went out ${s.out === "before" ? "before their" : "after their"} last word`,
    ...(s.intro === "none" ? [] : [{ asked: "an intro asked for", seen: "an intro asked for, an answer seen", answered: "Dana answered the intro ask", back: "Maya answered the intro ask and the member wrote back", made: "the intro made", declined: "the intro declined" }[s.intro]]),
    ...(s.paper === "none" ? [] : [`a ${s.paper[0] === "p" ? "proposal" : "contract"} ${PAPER[s.paper.slice(2)]}`]),
    { late: "due 3 days ago", today: "due today", ahead: "due in 4 days", none: "no day" }[s.due],
    `Proposals and Contracts ${doors === "both closed" ? "coming soon" : doors === "both open" ? "open" : "with Contracts open"}`,
  ].join(", ");
const nearest = (now: string) => {
  const k = WANTED.filter((x) => !APART.includes(x.n) && x.looks.test(now));
  return k.length ? `It reads like kind ${k.map((x) => x.n).join(" or ")}, which is not for such a deal.` : "None of the kinds named in this file reads like that: put it behind the switch, or name it.";
};
const title = (t: string) => t[0].toUpperCase() + t.slice(1);

const found = new Map<string, { n: number; eg: string }>();
{
  const wrong = new Map<string, { n: number; line: string }>();
  const moved: string[] = [];
  const homes: string[] = [];
  const unread: string[] = [];
  let unreadSeen = 0;
  let same = 0;
  const open = new Set<string>();
  asked.forEach((a, i) => {
    const s = sits[a.r][a.k];
    const was = old.deals[i]?.split(" ") ?? [];
    const step = a.lines[PAGES.indexOf("the company's step")].split("|")[1];
    [...PAGES, ...REST].forEach((page, j) => {
      const rest = j >= PAGES.length;
      const now = rest ? restSum(a, j - PAGES.length, j === PAGES.length ? old.parts.deal : old.parts.company) : a.lines[j];
      const before = rest ? was[j] : wordOf(was[j]);
      if (before === now) return void same++;
      const kinds = rest ? [] : WANTED.filter((k) => k.is({ s, doors: a.doors, page, was: before, now, step })).map((k) => k.n);
      if (page === "the day on Pipeline's card" && now !== "|false|0") moved.push(`${title(dealWords(s, a.doors))}. ${both(before, now)}`);
      if (page === "the row on Home" && !signs(s, a.doors)) homes.push(`${title(dealWords(s, a.doors))}. ${both(before, now)}`);
      if (kinds.length === 1) {
        const [n] = kinds;
        const f = found.get(n) ?? { n: 0, eg: "" };
        f.n++;
        if (!f.eg) f.eg = `${page}: ${quote(before)} is ${quote(now)}`;
        found.set(n, f);
        if (a.doors === "both closed") open.add(n);
        return;
      }
      const key = `${page}|${rest ? "" : before.replace(/~.*/, "")}|${rest ? "" : now.replace(/~.*/, "")}`;
      const seen = wrong.get(key);
      if (seen) seen.n++;
      else
        wrong.set(key, {
          n: 1,
          line: rest
            ? `${title(page)}, beside the lines above, is not what it was in release ${old.release} for ${dealWords(s, a.doors)}.`
            : `${title(page)}, for ${dealWords(s, a.doors)}. ${both(before, now)} ${kinds.length ? `Kinds ${kinds.join(" and ")} both claim it.` : nearest(now)}`,
        });
    });
    // A paper that waits on the member's own signature is the deal's row then, as it was.
    if (s.intro === "answered" && asking(s) && !s.paper.endsWith("-you")) {
      unreadSeen++;
      const row = a.lines[PAGES.indexOf("the row on Home")];
      if (!/Dana Whitmade answered your intro ask\|.*\|chat\|Read the answer/.test(row)) unread.push(`${title(dealWords(s, a.doors))}: Home says ${quote(row)}.`);
    }
  });
  if (LIST) {
    for (const k of WANTED) console.log(`${k.n}. ${k.name}.${k.live ? "" : " Members do not have it yet: both pages are coming soon."} Why: ${k.why}.${found.get(k.n) ? `\n   ${title(found.get(k.n)!.eg)}` : ""}`);
    process.exit(0);
  }
  console.log(`What the pages say about ${asked.length.toLocaleString("en-US")} deals with every switch off, beside release ${old.release}`);
  check(`nothing differs but the kinds named in this file (${same.toLocaleString("en-US")} answers are the same)`, !wrong.size && old.deals.length === asked.length, old.deals.length !== asked.length ? [`This file asks about ${asked.length} deals, and ${old.deals.length} are recorded: record the release again.`] : [...wrong.values()].sort((x, y) => y.n - x.n).map((x) => `${x.line}${x.n > 1 ? ` The same on ${x.n - 1} more.` : ""}`));
  for (const { n, ...k } of WANTED) {
    if (APART.includes(n)) continue;
    const f = found.get(n);
    check(`${n}. ${k.name} (${f?.n ?? 0} answers${k.live ? "" : ", none with the pages as they are in the live app"})`, !!f && open.has(n) === k.live, [!f ? `Kind ${n} was not seen on any deal: take it off the list, or find out what put the old words back.` : k.live ? `Kind ${n} was not seen with both pages closed, as members have them.` : `Kind ${n} shows while the page it leads to is closed: ${f.eg}.`]);
  }
  check("no deal's day moves: a late one stays as late as it was", !moved.length, moved);
  check("Home has the same rows in the same words", !homes.length, homes);
  check(`an answer the member has not answered is on Home, whatever they marked on the deal (${unreadSeen} deals)`, unreadSeen > 15 && !unread.length, unread);
  const odd = Object.entries(members).filter(([k, v]) => old.members[k] !== v);
  check("the counts and the totals of a member's pipeline are the same", !odd.length, odd.map(([k, v]) => `${title(k)}. ${both(old.members[k] ?? "", v)}`));
  const more = ([["a deal", partsOf(0), old.parts.deal], ["a company's record", partsOf(1), old.parts.company], ["a member's pipeline", pipeline, old.parts.pipeline]] as const).flatMap(([what, now, was]) => now.filter((x) => !was.includes(x)).map((x) => `The page gets a new part of ${what}, "${x}", with every switch off.`));
  check("the page gets no part of a deal, a company or a pipeline that the release did not send", !more.length, more);
}

console.log("\nWhat a tap says and leaves");
{
  let asks = 0;
  const wrong = taps.flatMap(([k, v], i) => {
    const [a, b] = [old.taps[i]?.split(" ") ?? [], v.split(" ")];
    const now = (n: string) => words[parseInt(n, 36)];
    const at = `The tap "${k}"`;
    /** The release's words, or kind 13's where this code says those. */
    const meant = (i: number) => ((was, is) => (was !== is && kind13(was) === is ? (asks++, is) : was))(wordOf(a[i]), now(b[i]));
    if (meant(0) !== now(b[0])) return [`${at}. ${both(wordOf(a[0]), now(b[0]))}`];
    if (a[1] !== b[1]) return [`${at} says the same, ${quote(now(b[0]))}, and leaves something else on the deal than release ${old.release} did.`];
    if (meant(2) !== now(b[2])) return [`${at}, a second time. ${both(wordOf(a[2]), now(b[2]))}`];
    if (wordOf(a[3]) !== now(b[3])) return [`${at}, then Undo. ${both(wordOf(a[3]), now(b[3]))}`];
    return a[4] !== b[4] ? [`${at}, then Undo, leaves something else on the deal than release ${old.release} did.`] : [];
  });
  check(`${taps.length} taps, the same tap again, and Undo: the same words, and the deal left as it was left`, !wrong.length && old.taps.length === taps.length, old.taps.length === taps.length ? wrong : [`This file asks ${taps.length} taps, and ${old.taps.length} are recorded: record the release again.`]);
  check(`13. ${WANTED.find((k) => k.n === "13")!.name} (${asks} answers)`, asks > 0, ["No tap says it: take kind 13 off the list, or find out what put the old words back."]);
}

console.log("\nThe rules that move a deal by themselves");
{
  const wrong = Object.keys({ ...old.rules, ...rules }).flatMap((q) => {
    const [a, b] = [old.rules[q]?.split(" ") ?? [], rules[q]?.split(" ") ?? []];
    const off = b.flatMap((x, i) => (x === a[i] ? [] : [i + 1]));
    return off.length || a.length !== b.length ? [`The rule "${q}" answers otherwise than release ${old.release} for made-up pipeline ${off.join(", ") || "(not asked)"}.`] : [];
  });
  check(`${ruleCount.toLocaleString("en-US")} questions of ${Object.keys(rules).length} kinds, the same answers`, !wrong.length && ruleCount > 5_000, wrong);
}

console.log("\nWays to type a price");
{
  const wrong: string[] = [];
  let right = 0;
  for (const [field, list] of Object.entries(prices)) {
    const was = old.prices[field].split(" ").map(wordOf);
    list.forEach((now, i) => {
      if (was[i] === now) return;
      const k = /^[$ ]*(-?[\d,]*\.?\d*)\s*k(\/mo| a month)?$/i.exec(TYPED[i]);
      // A price below nothing is no price.
      if (/-/.test(TYPED[i]) && now === "0") return;
      const worth = k ? String(Math.round(Number(k[1].replace(/,/g, "")) * 1000)) : null;
      // A number with a "k" is that many thousand. By the hour that is far too much, and the sheet says so.
      if (worth && (now === worth || /^That (rate looks too high|looks too high for a month)\. Check it and try again\.$/.test(now))) right++;
      else wrong.push(`${title(field)}, typed "${TYPED[i]}". ${both(was[i], now)}`);
    });
  }
  check(`only a price typed with a "k" reads otherwise, and it is that many thousand (${right})`, !wrong.length && right > 20, wrong);
  const read = (v: string) => [wordOf(old.prices["the price on a deal"].split(" ")[TYPED.indexOf(v)]), prices["the price on a deal"][TYPED.indexOf(v)]];
  check(`7. ${WANTED.find((k) => k.n === "7")!.name}`, read("9.5k").join() === "10,9500" && read("$9.55k a month")[1] === "9550" && read("9k").join() === "9000,9000", [`"9.5k" reads ${read("9.5k")[1]}, "$9.55k a month" reads ${read("$9.55k a month")[1]}, "9k" reads ${read("9k")[1]}.`]);
}

console.log("\nA won deal, and a deal that comes back");
{
  const me = W.ID.LONG;
  const [won, A] = ["e9", W.DEALS[9][0] as string];
  const kind = (n: string) => `${n}. ${WANTED.find((k) => k.n === n)!.name}`;
  const terms = { pricing: "monthly", rate: 9000, hours: null, start: "2026-11", months: 6, merlin: true, at: iso(NOW - 3 * DAY) };
  const put = () =>
    T.tableInternals.mutate((s: { pipeline: Record<string, unknown> }) => void (s.pipeline[me] = { intros: [], entries: [{ id: won, companyId: A, stage: "won", channel: "email", source: "record", dates: { sent: iso(NOW - 20 * DAY), won: iso(NOW - 3 * DAY) }, via: { won: "you" }, to: { name: "Priya Raman" }, due: null, follow: 0, lastOut: iso(NOW - 10 * DAY), seen: {}, notes: [], log: [], won: terms, createdAt: iso(NOW - 30 * DAY), updatedAt: iso(NOW - 3 * DAY) }] }));
  const now = async () => ((e) => [e.stage, e.won?.rate ?? null])((await T.loadState()).pipeline[me].entries[0]);
  const act = (x: object) => PA.performPipeline(W.TOK.LONG, { id: won, ...x }).then((v: { message: string }) => v.message, (e: Error) => `Refused: ${e.message}`);
  const to = (stage: string, from?: string) => act({ type: "pipeline.move", stage, ...(from ? { from } : {}) });
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const no = "Refused: That deal is won now. Reload the page to move it.";
  await put();
  const old = [await to("meeting", "proposal"), await to("lost"), await now()];
  check(kind("9"), same(old, [no, no, ["won", 9000]]), [JSON.stringify(old)]);
  const page = [await to("meeting", "won"), await now(), await to("won", "meeting"), (await now())[0]];
  check("...a page that shows it Won moves it, and its Undo moves it back", same([page[0], (page[1] as unknown[])[0], page[3]], ["Moved to Meeting.", "meeting", "won"]), [JSON.stringify(page)]);
  await put();
  const member = { id: me, token: W.TOK.LONG };
  const tool = await TOOLS.updatePipeline({ member }, { entry_id: won, action: "move", stage: "Meeting" }).then((v: { message: string }) => v.message, (e: Error) => `Refused: ${e.message}`);
  const back = [(await now())[0], await TOOLS.updatePipeline({ member }, { entry_id: won, action: "move", stage: "Won" }).then((v: { message: string }) => v.message, (e: Error) => `Refused: ${e.message}`), (await now())[0]];
  check("...the member's own assistant moves it, and moves it back", tool === "Moved to Meeting." && back[0] === "meeting" && back[2] === "won", [JSON.stringify([tool, back])]);
  await put();
  const RUN = await at("lib/workflows/graphRun.ts");
  const node = (id: string, type: string, settings = {}) => ({ id, type, name: type, on: true, settings, pos: { x: 0, y: 0 } });
  const ver = { v: 1, savedAt: iso(NOW), nodes: [node("t", "trig.leader"), node("m", "act.move", { stage: "meeting" })], edges: [{ id: "x", from: "t", out: "main", to: "m" }] };
  const flow = { id: "wf_e9", name: "Move it", on: true, live: ver, draft: null, versions: [], cap: null, warn: null };
  const ran = await RUN.startRun({ memberId: me, companyId: A, key: "k9", trigger: "leader", line: "A new leader", href: "/" }, flow, ver, { stored: false, nowMs: NOW });
  const step = ran?.nodes.find((n: { node: string }) => n.node === "m");
  check("...and a workflow's Move step moves it", (await now())[0] === "meeting" && step?.status === "done", [JSON.stringify([ran?.status, step, await now()])]);

  {
    const met = day(NOW + 8 * DAY);
    const at = (o = {}) => ({ id: "e12", companyId: A, stage: "replied", channel: "email", source: "record", dates: { sent: iso(NOW - 9 * DAY), replied: iso(NOW - 4 * DAY) }, via: {}, to: {}, due: met, follow: 0, lastOut: iso(NOW - 9 * DAY), seen: { next: met }, notes: [], log: [], createdAt: iso(NOW - 9 * DAY), updatedAt: iso(NOW), ...o }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const off = (e: Record<string, unknown>) => P.forgetGoogle({ entries: [e], intros: [] }, { gmail: false, calendar: true, google: false, names: new Set(), emails: new Set() });
    const e = at();
    off(e);
    check(kind("12"), !!e.due && e.due !== met && !e.seen.next, [`It is due ${e.due}, and the calendar said ${e.seen.next ?? "nothing"}.`]);
    // The member's own day stays, on another day and on the very day of that meeting.
    const own = [at({ due: day(NOW + 6 * DAY) }), at({ due: day(NOW + 3 * DAY), log: [] })];
    P.snoozeFollowUp(own[1], 5, NOW);
    const days = own.map((x) => x.due);
    own.forEach(off);
    check("...a day the member moved it to stays, on the day of that meeting too", days[1] === met && own.every((x, i) => x.due === days[i]), [JSON.stringify([days, own.map((x) => x.due)])]);
  }
  for (const stage of CLOSED) {
    const e = { id: "e10", companyId: A, stage, channel: "email", source: "record", dates: { sent: iso(NOW - 40 * DAY), [stage]: iso(NOW - 9 * DAY) }, via: { [stage]: "you" }, to: {}, due: null, follow: 3, lastOut: iso(NOW - 30 * DAY), seen: {}, notes: [], log: [], createdAt: iso(NOW - 41 * DAY), updatedAt: iso(NOW - 9 * DAY) } as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    P.moveEntry(e, stage === "lost" ? "meeting" : stage, NOW - 5 * DAY);
    if (stage === "lost") P.closeEntry(e, "lost", NOW - 4 * DAY);
    const first = e.log.filter((l: { text: string }) => /lost/i.test(l.text)).length;
    P.moveEntry(e, "sent", NOW);
    const count = e.follow;
    const day = e.dates[stage] ?? null;
    P.moveEntry(e, "lost", NOW + DAY);
    check(`${kind(stage === "quiet" ? "10" : "11")} (from ${P.STAGE_WORDS[stage]})`, count === 0 && day === null && e.dates.lost === iso(NOW + DAY), [`It counts ${count}, keeps ${day}, and closed again it says ${e.dates.lost}.`]);
    if (stage === "lost") check("...and its history keeps both days", first === 1 && e.log.filter((l: { text: string }) => /lost/i.test(l.text)).map((l: { at: string }) => l.at).join() === [iso(NOW - 4 * DAY), iso(NOW + DAY)].join(), [JSON.stringify(e.log)]);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
