/**
 * The steps members take, in plain words for the admin portal (app/post/admin3, lib/steps/read.ts). Every word here stands for
 * a fixed word of lib/steps/spec.ts: nothing a member typed, no contact and no company can be in it.
 * No Node imports: the pages, the server and the tests read it as it is.
 */
import type { PlanStep } from "../firstReplyWords";
import type { ACTIONS, PLACES, Step } from "./spec";

/** One recorded step, as a page reads it. */
export interface StepRow {
  at: string;
  name: Step["name"];
  place: string;
  data: Step["data"];
}
export interface Visit {
  /** The visit's own random id, or its first moment for steps that came with none. */
  id: string;
  from: string;
  to: string;
  /** phone, computer or connector ("" when it isn't known). */
  app: string;
  /** How they came: straight, crystal_email, invite, slack, other. */
  via: string | null;
  rows: StepRow[];
}

type Place = (typeof PLACES)[number];
type Act = (typeof ACTIONS)[number];
export const PLACE_WORDS: Record<Place, string> = {
  today: "Home", table: "Companies", company: "A company's page", setup: "Set-up", radar: "Crystal Ball", find: "Find companies", warm: "Warm Paths", network: "Your network", getin: "Ways in", seats: "Your seats", credits: "Credits", rates: "Rate benchmarks",
  messages: "Messages", peers: "Fractionals", pods: "Pods", pipeline: "Pipeline", proposals: "Proposals", contracts: "Contracts", evidence: "Evidence Bank", alerts: "Alerts", agent: "Claude and ChatGPT", settings: "Settings", integrations: "Connections",
  notifications: "Notifications", billing: "Plans", documents: "Documents", signals: "Signals", workflows: "Workflows", admin: "Admin", other: "Another page",
};
/** What was done, and doing it. */
export const ACT_WORDS: Record<Act, [string, string]> = {
  open_company: ["Opened a company", "Opening a company"], open_contact: ["Unlocked an email or phone", "Unlocking an email or phone"], undo_open: ["Took back opening a company", "Taking back a company"], add_fact: ["Added a fact", "Adding a fact"], add_person: ["Added a person", "Adding a person"],
  confirm_fact: ["Confirmed a fact", "Confirming a fact"], report_fact: ["Reported a fact as wrong", "Reporting a fact"], fix_fact: ["Corrected a fact", "Correcting a fact"], claim_seat: ["Claimed a seat", "Claiming a seat"], share_rate: ["Shared a rate", "Sharing a rate"],
  follow_company: ["Followed a company", "Following a company"], save_view: ["Saved a view", "Saving a view"], note_company: ["Wrote a note on a company", "Saving a note"], find_company: ["Looked up a company", "Looking up a company"], find_email: ["Looked for an email", "Finding an email"],
  add_deal: ["Saved a company to the pipeline", "Saving a company"], move_deal: ["Moved a deal", "Moving a deal"], close_deal: ["Closed a deal", "Closing a deal"], remove_deal: ["Took a deal out", "Taking a deal out"], win_deal: ["Won a client", "Marking a win"], note_deal: ["Wrote a note on a deal", "Saving a deal's note"],
  value_deal: ["Put a value on a deal", "Saving a deal's value"], mark_sent: ["Marked a note as sent", "Marking a note as sent"], send_note: ["Sent a note", "Sending a note"], ask_intro: ["Asked for an introduction", "Asking for an introduction"], follow_up: ["Followed up", "Following up"],
  invite: ["Invited a fractional", "Inviting a fractional"], message: ["Sent a message", "Sending a message"], pass_lead: ["Passed on a lead", "Passing on a lead"], team_up: ["Teamed up", "Teaming up"], join_circle: ["Joined a circle", "Joining a circle"], answer_peer: ["Answered a fractional", "Answering a fractional"],
  do_move: ["Finished a Crystal Ball move", "Finishing a Crystal Ball move"], snooze_move: ["Put off a Crystal Ball move", "Putting off a Crystal Ball move"], tune_crystal: ["Tuned Crystal Ball", "Tuning Crystal Ball"], add_suggested: ["Added a suggested company", "Adding a suggested company"], make_plan: ["Made a plan to get in", "Making a plan to get in"],
  save_profile: ["Saved their profile", "Saving a profile"], save_voice: ["Saved how they write", "Saving how they write"], change_settings: ["Changed a setting", "Changing a setting"], make_workflow: ["Made a workflow", "Saving a workflow"], agent_call: ["Asked from Claude or ChatGPT", "Asking from Claude or ChatGPT"],
};
export const WHAT_WORDS: Record<string, string> = { google: "Google", linkedin: "LinkedIn", contacts_file: "A contacts file", slack: "Slack", granola: "Granola", clay: "Clay" };
/** What a person can connect, on their page in the admin (lib/admin3.ts AppOn). */
export const APP_WORDS = { google: "Google", linkedin: "LinkedIn", csv: "Contacts file", slack: "Slack", granola: "Granola", clay: "Clay", agent: "Claude or ChatGPT" } as const;
/** What is and isn't time in Merlin. */
export const TIME_COUNTS = "Counts the time between one step and the next, up to 5 minutes each. A tab left open adds nothing past that. A visit with one step has no length to count. Time in Claude or ChatGPT isn't counted. Days are New York's, and a visit past midnight counts on the day it started.";
export const WHY_WORDS: Record<string, string> = { refused: "Merlin said no", signed_out: "They were signed out", too_many: "Too many tries", denied: "They said no on the other app's page", expired: "The link was too old", unavailable: "The other app didn't answer", server: "Merlin broke" };
export const REASON_WORDS: Record<string, string> = { fulltime: "Has a full-time leader", size: "Too small or too big", kind: "Wrong kind of company", known: "Already know them", notnow: "Not now" };
const SETUP_WORDS: Record<string, string> = { start: "the first page", ai: "Claude or ChatGPT", ask: "the questions", connect: "connecting", manual: "typing it in", quick: "the quick way", check: "checking the answers", review: "the last look", slack: "Slack", done: "the end", later: "Later" };
const VIA_WORDS: Record<string, string> = { straight: "came straight in", crystal_email: "from the Crystal Ball email", invite: "from an invite", slack: "from Slack", other: "from another site" };
const FROM_WORDS: Record<string, string> = { crystal: "Crystal Ball", pipeline: "Pipeline", warm: "Warm Paths" };

const own = <T>(o: Record<string, T>, k: unknown): T | undefined => (typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
export const placeWords = (p: string): string => own(PLACE_WORDS, p) ?? "";
export const cameWords = (v: Pick<Visit, "app" | "via">): string =>
  v.app === "connector" ? "" : [v.app === "phone" ? "Phone" : v.app === "computer" ? "Computer" : "", v.via ? own(VIA_WORDS, v.via) ?? "" : ""].filter(Boolean).join(", ").replace(/^[a-z]/, (c) => c.toUpperCase());

/** What got in the way, as a fixed key: the same key for everyone it happened to. Null: nothing did. problemSql in read.ts says the same. */
export function problemOf(r: Pick<StepRow, "name" | "place" | "data">): string | null {
  const d = r.data;
  if (r.name === "connect") return d.result === "failed" ? `connect:${d.what}` : null;
  if (r.name === "did") return d.ok === false ? `did:${d.action}` : null;
  if (r.name === "search") return d.found === "none" ? "search" : null;
  // Their own internet dropping is not Merlin's doing.
  if (r.name === "error_shown") return d.code === "offline" ? null : `error:${d.code}`;
  if (r.name === "press_twice") return `press:${r.place}`;
  if (r.name === "form_left") return `form:${r.place}`;
  if (r.name === "slow") return `slow:${r.place}`;
  return null;
}
export type StepIcon = "home" | "eye" | "search" | "link" | "x" | "check" | "bolt" | "flag" | "coin" | "info" | "pencil" | "hide" | "dots" | "door";
export interface Said {
  title: string;
  sub: string;
  icon: StepIcon;
}
/** A problem's words, by its key. */
export function problemWords(key: string): Said {
  const [k, w = ""] = key.split(":");
  const at = placeWords(w);
  if (k === "connect") return { title: `${own(WHAT_WORDS, w) ?? "An app"} didn't connect`, sub: "Connections", icon: "link" };
  if (k === "did") return { title: `${own(ACT_WORDS as Record<string, [string, string]>, w)?.[1] ?? "A step"} didn't go through`, sub: "", icon: "x" };
  if (k === "search") return { title: "Search found nothing", sub: "", icon: "search" };
  if (k === "error") return { title: w === "crash" ? "A page broke" : "An error message showed", sub: "", icon: "x" };
  if (k === "press") return { title: "Pressed one button three times", sub: at, icon: "bolt" };
  if (k === "form") return { title: "Left a form without saving", sub: at, icon: "pencil" };
  if (k === "slow") return { title: "Slow to load", sub: at, icon: "dots" };
  if (k === "setup") return { title: "Set-up left half way", sub: "Set-up", icon: "flag" };
  return { title: "Something got in the way", sub: "", icon: "x" };
}
/** One step on a timeline. `bad`: it got in the way. */
export function stepWords(r: StepRow): Said & { bad: boolean; good: boolean } {
  const d = r.data;
  const at = placeWords(r.place);
  const bad = problemOf(r);
  const out = (title: string, icon: StepIcon, more: Partial<Said & { good: boolean }> = {}) => ({ title, sub: at, icon, bad: false, good: false, ...more });
  if (bad) {
    const p = problemWords(bad);
    const why = own(WHY_WORDS, d.why);
    return { ...p, sub: [at || p.sub, why].filter(Boolean).join(". "), icon: r.name === "search" ? "search" : p.icon === "link" ? "x" : p.icon, bad: true, good: false };
  }
  const many = d.count === "2to5" ? ", 2 to 5 at once" : d.count === "over5" ? ", over 5 at once" : "";
  switch (r.name) {
    case "session_start": return out("Opened Merlin", "home", { sub: own(VIA_WORDS, d.via)?.replace(/^[a-z]/, (c) => c.toUpperCase()) ?? "" });
    case "page": return out(`Opened ${at || "a page"}`, "eye", { sub: d.empty ? "Nothing on it yet" : "" });
    case "setup": return d.step === "done" ? out("Finished set-up", "check", { good: true }) : d.step === "later" ? out("Put set-up off", "dots") : out(`Set-up: ${own(SETUP_WORDS, d.step) ?? "a step"}`, "flag");
    case "connect": return d.result === "done" ? out(`Connected ${own(WHAT_WORDS, d.what)?.replace(/^A c/, "a c") ?? "an app"}`, "check", { sub: "Connections", good: true }) : out(`Started connecting ${own(WHAT_WORDS, d.what)?.replace(/^A c/, "a c") ?? "an app"}`, "link", { sub: "Connections" });
    case "did": return out(`${own(ACT_WORDS as Record<string, [string, string]>, d.action)?.[0] ?? "Did something"}${many}`, "check", { good: true });
    case "search": return out(d.found === "10plus" ? "Searched: 10 or more found" : "Searched: a few found", "search");
    case "set_aside": return out("Set a company aside", "hide", { sub: [own(FROM_WORDS, d.from), own(REASON_WORDS, d.reason)].filter(Boolean).join(". ") });
    case "error_shown": return out("Their internet dropped", "info");
    case "plan": return d.stage === "paid" ? out("Paid", "coin", { good: true }) : out(d.stage === "checkout" ? "Went to pay" : "Opened the plans", "coin");
    case "first_reply": return out(`Your first reply: ${(own(PLAN_STEP_WORDS, d.step) ?? "a step").toLowerCase()}`, "flag", { good: d.step === "reply" || d.step === "call" });
    case "suggestion": return out("Acted on a suggestion", "check");
    default: return out("Did something", "info");
  }
}

const lower = (s: string) => (/^(Slack|Google|LinkedIn|Granola|Clay|Merlin|Home|Pipeline)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const times = (n: number) => (n === 2 ? "twice" : `${n} times`);
/** A visit in one sentence, by fixed rules: what stopped them, else what they got done, else what they looked at. */
export function visitWords(v: Pick<Visit, "rows" | "app">): string {
  const said = v.rows.map((r) => ({ r, w: stepWords(r) }));
  if (!said.length) return "Opened Merlin. No steps recorded.";
  const real = said.filter((x) => x.r.name !== "session_start");
  if (!real.length) return "Opened Merlin and left.";
  const done = [...new Set(said.filter((x) => x.w.good && !(x.r.name === "did" && x.r.data.action === "agent_call")).map((x) => x.w.title.replace(/, (2 to 5|over 5) at once$/, "")))];
  // The last thing that failed and was never got through in this visit.
  const stuck = [...said].reverse().find((x) => x.w.bad && (x.r.name === "connect" || x.r.name === "did") && !said.some((y) => y.w.good && y.r.name === x.r.name && (x.r.name === "connect" ? y.r.data.what === x.r.data.what : y.r.data.action === x.r.data.action) && y.r.at > x.r.at));
  if (stuck) {
    const key = problemOf(stuck.r);
    const n = v.rows.filter((r) => problemOf(r) === key).length;
    const after = v.rows.filter((r) => r.at > stuck.r.at && r.name !== "page").length;
    return `${problemWords(key!).title}${n > 1 ? `, ${times(n)}` : ""}${after || v.app === "connector" ? "" : ", then left"}.`;
  }
  if (v.app === "connector") return `Asked from Claude or ChatGPT, ${real.length === 1 ? "once" : times(real.length)}.`;
  if (done.length) return `${[done[0], ...done.slice(1, 3).map(lower)].length > 1 ? list([done[0], ...done.slice(1, 3).map(lower)]) : done[0]}.`;
  const empty = v.rows.filter((r) => problemOf(r) === "search").length;
  if (empty) return `Searched${empty > 1 ? ` ${times(empty)}` : ""} and found nothing.`;
  const pages = [...new Set(v.rows.filter((r) => r.name === "page").map((r) => placeWords(r.place)))].filter(Boolean);
  return pages.length ? `Looked at ${list(pages.slice(0, 3))}.` : `${real[0].w.title}.`;
}

/** Your first reply's steps, for admins. */
export const PLAN_STEP_WORDS: Record<PlanStep, string> = { shown: "Saw the plan", note: "Opened a note", sent: "Sent a note", follow: "Followed up", reply: "Got a reply", call: "Booked a call" };

/* ---------- features ---------- */

/** Each part of Merlin: its pages, and the steps that count as using it. */
export const FEATURES = [
  { key: "companies", title: "Companies", icon: "building", pages: ["table", "company", "find"], does: ["open_company", "open_contact", "add_fact", "add_person", "confirm_fact", "report_fact", "fix_fact", "follow_company", "save_view", "note_company", "find_company", "find_email"] },
  { key: "pipeline", title: "Pipeline", icon: "pipe", pages: ["pipeline"], does: ["add_deal", "move_deal", "close_deal", "win_deal", "note_deal", "value_deal", "mark_sent", "send_note", "follow_up"] },
  { key: "warm", title: "Warm Paths", icon: "route", pages: ["warm", "network", "getin"], does: ["ask_intro", "make_plan", "connect_google", "connect_linkedin", "connect_contacts_file", "aside_warm"] },
  { key: "crystal", title: "Crystal Ball", icon: "orb", pages: ["radar"], does: ["do_move", "snooze_move", "tune_crystal", "add_suggested", "aside_crystal"] },
  { key: "peers", title: "Fractionals and Pods", icon: "team", pages: ["peers", "pods"], does: ["invite", "pass_lead", "team_up", "join_circle", "answer_peer"] },
  { key: "messages", title: "Messages", icon: "chat", pages: ["messages"], does: ["message"] },
  { key: "rates", title: "Rate benchmarks", icon: "trend", pages: ["rates"], does: ["share_rate"] },
  { key: "agent", title: "Claude and ChatGPT", icon: "spark", pages: ["agent"], does: ["agent_call"] },
] as const satisfies readonly { key: string; title: string; icon: string; pages: readonly Place[]; does: readonly string[] }[];
/** Pages with nothing recorded past opening them. */
export const JUST_OPENED = ["evidence", "proposals", "contracts", "documents", "alerts", "signals"] as const satisfies readonly Place[];
export type Level = "found" | "tried" | "again";

/** A part of Merlin one person touched: in how many visits they opened its page, in how many they did something with it, and when last. */
export interface Use { key: string; title: string; icon: string; opened: number; used: number; last: string }
/** Every part, for one person's page: the features, the pages only opened, and Workflows. */
const PARTS: readonly { key: string; title: string; icon: string; pages: readonly string[]; does: readonly string[] }[] = [
  ...FEATURES,
  { key: "workflows", title: "Workflows", icon: "bolt", pages: ["workflows"], does: ["make_workflow"] },
  ...JUST_OPENED.map((p) => ({ key: p, title: PLACE_WORDS[p], icon: "eye", pages: [p], does: [] })),
];
/** The word a step counts under as using a part: what readProduct (read.ts) counts too. */
const doing = (r: StepRow): string => (r.name === "did" && r.data.ok === true ? String(r.data.action) : r.name === "set_aside" ? `aside_${r.data.from}` : r.name === "connect" && r.data.result === "done" ? `connect_${r.data.what}` : "");
/** What they use, most used first, and the parts they never opened. */
export function usesOf(visits: readonly Visit[]): { uses: Use[]; never: string[] } {
  const uses: Use[] = [];
  const never: string[] = [];
  for (const p of PARTS) {
    const u: Use = { key: p.key, title: p.title, icon: p.icon, opened: 0, used: 0, last: "" };
    for (const v of visits) {
      const pages = v.rows.filter((r) => r.name === "page" && p.pages.includes(r.place));
      const does = v.rows.filter((r) => p.does.includes(doing(r)));
      if (pages.length) u.opened++;
      if (does.length) u.used++;
      for (const r of [...pages, ...does]) if (r.at > u.last) u.last = r.at;
    }
    if (u.last) uses.push(u);
    else never.push(p.title);
  }
  return { uses: uses.sort((a, b) => b.used - a.used || b.opened - a.opened || b.last.localeCompare(a.last)), never };
}

export interface Product {
  /** The first step counted, and how many people's steps are recorded, of everyone. */
  since: string | null;
  of: { recorded: number; all: number };
  /** Public ids. */
  /** Time in Merlin of everyone counted, and who spent it this week, most first. */
  time: { today: number | null; week: number | null; month: number | null; who: { id: string; ms: number }[] };
  features: { key: string; found: string[]; tried: string[]; again: string[] }[];
  opened: { place: string; who: string[] }[];
  problems: { key: string; who: string[]; times: number; back: string | null }[];
  /** Your first reply (RN_FIRST_REPLY): how many people reached each step, in order. Not there until someone has seen it. */
  plan?: { step: PlanStep; n: number }[];
  aside: { reason: string; n: number }[];
  trust: { key: "report_fact" | "fix_fact"; who: string[] }[];
  fixed: { key: string; at: string }[];
}
export interface Problem {
  key: string;
  since: string;
  times: number;
  /** After it, for each person: got through later, tried again, went on with something else, or left. */
  who: { id: string; n: number; last: string; visit: string; next: "through" | "again" | "on" | "left"; back: boolean }[];
  weeks: { week: string; n: number }[];
  places: { place: string; n: number }[];
  whys: { why: string; n: number }[];
  apps: { app: string; n: number }[];
  releases: string[];
  fixedAt: string | null;
}
/** The problem in plain text, to hand to whoever fixes it. Counts and fixed words alone: nobody's name. */
export function fixText(p: Problem): string {
  const w = problemWords(p.key);
  const row = (label: string, xs: string[]) => (xs.length ? [`${label}: ${xs.join(", ")}`] : []);
  return [
    `${w.title}${w.sub ? ` (${w.sub})` : ""}`,
    `${p.times} ${p.times === 1 ? "time" : "times"}, ${p.who.length} ${p.who.length === 1 ? "person" : "people"}, since ${p.since.slice(0, 10)}.`,
    ...row("Where", p.places.filter((x) => x.place).map((x) => `${placeWords(x.place)} ${x.n}`)),
    ...row("Why", p.whys.map((x) => `${own(WHY_WORDS, x.why) ?? x.why} ${x.n}`)),
    ...row("On", p.apps.filter((x) => x.app).map((x) => `${x.app} ${x.n}`)),
    ...row("Next", (["through", "again", "on", "left"] as const).map((k) => [NEXT_WORDS[k], p.who.filter((x) => x.next === k).length] as const).filter((x) => x[1]).map(([k, n]) => `${k} ${n}`)),
    ...row("Releases", p.releases),
    `Step key: ${p.key}`,
  ].join("\n");
}
export const NEXT_WORDS: Record<Problem["who"][number]["next"], string> = { through: "Got through later", again: "Tried again", on: "Went on with something else", left: "Left Merlin" };
