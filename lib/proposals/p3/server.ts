/**
 * Proposals, rebuilt (RN_PROPOSALS3): the member's side on the server. A proposal here is an
 * ordinary StoredProposal with `p3` beside it, so signing by email code, the sealed PDF, Contracts,
 * the pipeline hook, the Evidence Bank, the AI consent and the AI metering are the existing ones.
 *
 *   start3     intake (a pasted call, a file's text, a Granola call, five bullets) to a short outline
 *   edit3      a correction typed in the chat box; the outline changes and the change log gains a line
 *   patch3     the member's own edits: the fee rows, who signs, the dates, sections, blocks, the cases
 *   build3     the outline becomes the block page (streamed), then the no-invention check
 *   ask3       "Ask Merlin" on one block
 *   publish3   the ready check, then a live link. Nothing is emailed: the member shares it.
 *   mark3      states moved by hand: accepted or declined off Merlin, deposit paid, started, back to draft
 *   amend3     a new draft that amends an accepted proposal (the accepted one never changes)
 *
 * The call's text is used inside a request and dropped: the proposal keeps the outline, the page, a
 * few lines worth quoting and the figures said, never the transcript.
 */
import { randomBytes } from "crypto";
import { caseReady } from "../../evidence/quality";
import { loadSeed, loadState, tableInternals as T, type State } from "../../table";
import { emailEnabled } from "../../email";
import { sendFor } from "../../send";
import { rankedLines, type CaseLine } from "../../evidenceWire";
import { forgetProposalIn, markUsedIn } from "../../evidence/store";
import { MAX_TRANSCRIPT } from "../extract";
import { pipelineEvent } from "../pipelineHook";
import { ACCEPTED_FIXED, ProposalProblem, type CreateOwn, callDraftIn, createProposal, deleteProposal, duplicateProposal, linkDaysOf, openCallDraft, proposalInternals as PI, recOf, reopened, sendProposal, signLink, voidProposal } from "../store";
import { signerInCall, siteFromCall, SHARED_MAIL } from "../startCall";
import type { LiveProblem, Progress } from "../live";
import type { LinkDays, ProposalRec, SignerInfo, StoredProposal } from "../types";
import { ASK_SCHEMA, ASK_SYSTEM, BUILD_SCHEMA, BUILD_SYSTEM, EDIT_SCHEMA, EDIT_SYSTEM, NoUseRetrying, OUTLINE_SCHEMA, OUTLINE_SYSTEM, aiGate, aiStateOf, ask, type AiState, type BuildOut, type EditOut, type OutlineOut } from "./ai";
import { changeGate, countChangeIn, countProposalIn, newProposalGate } from "../aiUsage";
import { domainOf, readBrand } from "./brand";
import { blocking, checkBlocks, flagWords, knownTo, norm, readyCheck, type Extra, type ReadyItem } from "./check";
import { acceptIn, client3, fresh3, legacyBlocks, legacyPricing, state3, type Step3 } from "./client";
import { p3For } from "./flag";
import { leadFee, cleanMoney, daysAWeek as daysSaid, figuresIn, moneyFromCall, notThePrice, numbersIn, scheduleLines, totals, wordsToNumber, type Money, type MoneyRow } from "./money";
import { editByRules } from "./rules";
import { deskLineOf, deskViewOf, type DeskView } from "../../close/desk";
import { disclosureText } from "../../close/types";
import { BLOCK_KINDS, BLOCK_LAYOUTS, CODE_KINDS, KIND_TITLE, STATE_SAY, type BlockKind, type BlockLayout, type BlockStyle, type Client3, type OutlineSection, type P3, type P3Block, type P3Library, type P3Proof, type P3State, type SavedBlock, type SavedTemplate } from "./types";

export const P3_OFF = "That isn't switched on.";
export const LIVE_FIXED = "It's live. Take it back to draft to change it, then share the new link.";
export const NOT_READY = "It can't be shared yet.";
type P = StoredProposal & { p3: P3 };
const rid = (p: string) => `${p}${randomBytes(5).toString("base64url")}`;
const line = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const text = (v: unknown, max: number) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\u2014/g, ", ").trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

async function who(token: string | null) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = PI.memberOf(seed, s, token);
  if (!p3For(me.email)) throw new ProposalProblem(P3_OFF, 404);
  return { seed, s, me };
}
const mine3 = (s: State, me: ReturnType<typeof PI.memberOf>, id: string): P => {
  const p = PI.mine(s, me, id);
  if (!p.p3) throw new ProposalProblem("That proposal uses the older editor. Open it from the list.", 409);
  return p as P;
};
const log = (x: P3, at: string, t: string) => {
  x.log.push({ at, text: t.slice(0, 200) });
  if (x.log.length > 120) x.log.splice(0, x.log.length - 120);
};
const audit = (x: P3, at: string, kind: string, note: string) => {
  x.audit.push({ at, kind, note: note.slice(0, 400) });
  if (x.audit.length > 300) x.audit.splice(0, x.audit.length - 300);
};
/** Changes are refused once it is accepted (fixed for good) or live (the client is reading that version). */
const open = (p: P, nowMs: number) => {
  if (p.p3.accepted) throw new ProposalProblem(ACCEPTED_FIXED, 409);
  const st = state3(p, nowMs).state;
  if (st === "live") throw new ProposalProblem(LIVE_FIXED, 409);
  if (st === "declined" && p.p3.marks.hand) throw new ProposalProblem("It's marked declined. Move it back to draft to change it.", 409);
};

/* ---------- the Evidence Bank ---------- */

const STOP = new Set("about above after again their there these those which while would could should where being because before between through during under other every first three seven eight months month weeks year years team sales client company business".split(" "));
const keys = (t: string) => new Set(norm(t).split(" ").filter((w) => w.length >= 5 && !STOP.has(w)));
export interface BankCase {
  id: string;
  title: string;
  client: string;
  named: boolean;
  why: string;
  /** Merlin would pick it for this client. */
  fits: boolean;
}
/** Why a case fits this client, from the existing matcher's words and the problem named on the call. Null when it doesn't. */
function whyOf(c: CaseLine, callKeys: Set<string>): string | null {
  const shared = [...keys(`${c.title} ${c.story}`)].filter((w) => callKeys.has(w));
  const problem = shared.length >= 2 ? `same problem named on the call: ${shared.slice(0, 3).join(", ")}` : "";
  if (c.label === "Same" || c.label === "Close") return [c.same.length ? `${c.label === "Same" ? "Same" : "Close"}: ${c.same.join(", ").toLowerCase()}` : `${c.label} match`, problem].filter(Boolean).join("; ");
  if (c.label === "Different") return null;
  return shared.length >= 3 ? problem.replace(/^s/, "S") : null;
}
const proofOf = (c: CaseLine, why: string): P3Proof => ({ id: c.id, title: c.title, client: c.client, named: c.named, story: c.story, outs: c.outs.map((o) => ({ ...o })), why });
/** The member's ready cases for this client: the ones that fit first (closest first), with why. */
function bank(seed: Awaited<ReturnType<typeof loadSeed>>, s: State, memberId: string, companyId: string | null, callText: string): { all: CaseLine[]; picks: P3Proof[]; rows: BankCase[] } {
  const all = rankedLines(seed, s, memberId, companyId);
  const ck = keys(callText);
  const scored = all.map((c) => ({ c, why: whyOf(c, ck) }));
  const fit = scored.filter((x) => x.why).sort((a, b) => (a.c.label === "Same" ? 0 : a.c.label === "Close" ? 1 : 2) - (b.c.label === "Same" ? 0 : b.c.label === "Close" ? 1 : 2));
  return { all, picks: fit.slice(0, 3).map((x) => proofOf(x.c, x.why!)), rows: scored.map((x) => ({ id: x.c.id, title: x.c.title, client: x.c.client, named: x.c.named, why: x.why ?? "Not a close match for this client", fits: !!x.why })) };
}
/** Every figure and quotable line in the member's ready cases: an allowed source for the check. */
const bankSources = (all: CaseLine[]) => ({ figures: figuresIn(all.map((c) => `${c.title} ${c.story} ${c.outs.map((o) => `${o.k} ${o.was} ${o.now}`).join(" ")}`).join("\n")), lines: all.map((c) => norm(`${c.title} ${c.story}`)) });

/** What the check may also find a name or a number in: the client, who signs, the member and their firm, the dates and terms on file. */
const caseTexts = (all: CaseLine[]) => all.map((c) => `${c.title}. ${c.story}\n${c.client}\n${c.outs.map((o) => `${o.k}: ${o.was} to ${o.now}`).join("\n")}`);
const known3 = (p: StoredProposal, x: P3, me: { name: string }, title: string, standing: Record<string, string>, o: { call?: string; cases?: CaseLine[] } = {}) =>
  knownTo(x.src, { call: o.call, texts: [...caseTexts(o.cases ?? []), ...Object.values(standing)], names: [p.companyName, p.signer?.name, p.signer?.title, ...(x.acceptCfg?.others ?? []).map((q) => q.name), title, ...x.proof.map((c) => c.client), standing["billing.dueDays"] ? `${standing["billing.dueDays"]} days` : ""], self: [me.name, p.fields["provider.company"]] });

/** A case's version: its own updated-at, as the bank keeps it. */
const versionsOf = (s: State, memberId: string, ids: string[]) => ids.flatMap((id) => (s.evidence?.[memberId] ?? []).filter((c) => c.id === id && caseReady(c)).map((c) => ({ id: c.id, title: c.title, version: c.updatedAt })));
/** The bank's own "used in" list follows the cases a proposal holds (the existing record the Evidence Bank shows). */
function syncBank(s: State, p: P): void {
  const ids = p.p3.proof.map((c) => c.id);
  if (ids.length) p.proofCases = ids;
  else delete p.proofCases;
  if (!p.p3.accepted) forgetProposalIn(s, p.memberId, p.id);
  if (ids.length) markUsedIn(s, p.memberId, ids, p.id);
}

/* ---------- what the member's app gets ---------- */

export interface View3 {
  proposal: ProposalRec;
  p3: P3;
  state: P3State;
  stateSay: string;
  steps: Step3[];
  ready: ReadyItem[];
  /** Nothing blocking is left: Share is allowed. */
  canShare: boolean;
  /** The live link, once shared. */
  link: string | null;
  expiresAt: string | null;
  /** Opens of the client's page. The member's own visits and previews are not in it. */
  views: number;
  /** The client's page as it would be built now: for Present and "Preview as the client". Never counted. */
  preview: Client3;
  ai: AiState;
  bank: BankCase[];
  /** "Send from your Gmail" may be offered (RN_SEND on, for this member: lib/send sendFor). */
  gmail: boolean;
  email: boolean;
  me: { name: string; title: string };
  /** The page's value, worked out by code from the fee rows (the accepted money once accepted): never by the app, never by AI. */
  value: Value3;
  /** How long the link works once shared (days; 0 for no end date). */
  linkDays: number;
  archived: boolean;
  /** Only from start3 and blank3: this draft was there already and opened as it was, instead of a second one. */
  opened?: true;
}
export interface Value3 {
  /** Every scheduled fee over the initial term; without a term, the first month and any one-time fee. Null while no fee is set. */
  amount: number | null;
  /** "over 6 months", "first month, no term set", "to confirm". */
  words: string;
}
function valueOf(x: P3): Value3 {
  const t = x.accepted ? totals(x.accepted.money, x.accepted.pick) : totals(x.money);
  if (t.termTotal) return { amount: t.termTotal, words: `over ${t.termMonths} ${t.termMonths === 1 ? "month" : "months"}` };
  const first = t.firstMonth + t.onceTotal;
  return first > 0 ? { amount: first, words: "first month, no term set" } : { amount: null, words: "to confirm" };
}
function viewOf(seed: Awaited<ReturnType<typeof loadSeed>>, s: State, me: ReturnType<typeof PI.memberOf>, p: P, origin: string | undefined, nowMs: number): View3 {
  const { state, steps } = state3(p, nowMs);
  const b = bank(seed, s, me.id, p.companyId, "");
  const ready = [...readyCheck(p.p3, p.signer, { ready: b.all.length }), ...termsClash(p.p3), ...optionsToName(p.p3)];
  const send = [...p.sends].reverse().find((x) => x.version === p.version) ?? null;
  const from = { name: me.name, title: PI.titleOf(s, me), email: me.email };
  return {
    proposal: recOf(p, nowMs, origin),
    p3: structuredClone(p.p3),
    state,
    stateSay: STATE_SAY[state],
    steps,
    ready,
    canShare: !blocking(ready).length,
    link: send && state === "live" ? signLink(origin, send) : null,
    expiresAt: send?.expiresAt ?? null,
    views: send?.views ?? 0,
    preview: send && state !== "draft" && send.doc.p3 ? structuredClone(send.doc.p3) : client3(p, from),
    ai: aiStateOf(s, me.id, nowMs),
    bank: b.rows.map((r) => ({ ...r, why: p.p3.proof.find((x) => x.id === r.id)?.why ?? r.why })),
    gmail: sendFor(s, me.id),
    email: emailEnabled(),
    me: from,
    value: valueOf(p.p3),
    linkDays: p.linkDays ?? 30,
    archived: !!p.p3.archivedAt,
  };
}
export async function get3(token: string | null, id: string, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  return viewOf(seed, s, me, mine3(s, me, id), origin, nowMs);
}
async function change(token: string | null, id: string, rev: unknown, origin: string | undefined, nowMs: number, fn: (p: P, s: State, now: string, back: OutlineSection[]) => void, o: { evenIfFixed?: boolean } = {}): Promise<View3> {
  const { seed } = await who(token);
  const now = new Date(nowMs).toISOString();
  await T.mutate((s) => {
    const me = PI.memberOf(seed, s, token);
    const p = mine3(s, me, id);
    if (rev !== undefined) PI.checkRev(p, rev);
    if (!o.evenIfFixed) open(p, nowMs);
    const fees = { termMonths: p.p3.money.termMonths, noticeDays: p.p3.money.noticeDays };
    fn(p, s, now, p.p3.stage === "page" && !p.p3.accepted ? restoreSections(p.p3) : []);
    termsFollow(p.p3, fees, now);
    // An option the member named, or took out, has nothing left to confirm.
    p.p3.flags = p.p3.flags.filter((f) => f.at !== "option" || (p.p3.money.options ?? []).some((o) => o.id === f.block && NUMBERED.test(o.name)));
    syncBank(s, p);
    PI.touch(p, now);
  });
  return get3(token, id, origin, nowMs);
}

/* ---------- intake to outline ---------- */

const DEFAULT_SECTIONS: BlockKind[] = ["cover", "heard", "outcomes", "plan", "how"];
const sec = (kind: BlockKind, title?: string, l = ""): OutlineSection => ({ id: rid("s"), kind, title: line(title, 60) || KIND_TITLE[kind], line: line(l, 200) });
/** The code's own sections, put where they belong: Proof (only with cases), Investment, Terms, Accept. */
function withCodeSections(x: P3): void {
  const keep = x.outline.filter((o) => !["proof", "investment", "accept"].includes(o.kind));
  const terms = keep.filter((o) => o.kind === "terms");
  const rest = keep.filter((o) => o.kind !== "terms");
  const was = (k: BlockKind) => x.outline.find((o) => o.kind === k);
  x.outline = [
    ...rest,
    ...(x.proof.length ? [was("proof") ?? sec("proof", "Proof", "")] : []),
    was("investment") ?? sec("investment", "Investment", ""),
    ...(terms.length ? terms : [sec("terms", "Terms", "Your standing terms, with the term and notice from the call.")]),
    was("accept") ?? sec("accept", "Accept", "Pick, see every fee, accept and sign."),
  ];
  const pr = x.outline.find((o) => o.kind === "proof");
  if (pr) pr.line = `${x.proof.length} ${x.proof.length === 1 ? "case study" : "case studies"} from your Evidence Bank: ${x.proof.map((c) => c.title).join("; ")}`.slice(0, 200);
  const inv = x.outline.find((o) => o.kind === "investment")!;
  inv.line = scheduleLines(x.money).slice(0, 3).join(". ").slice(0, 200) || "Fees to confirm";
}
/** The model's rows, kept only as the sources allow: a figure not said (on the call, or typed by the member) becomes "to confirm". */
/** The model's options as the money keeps them: two or three, named, ids kept where the name was there before. */
function optionsFrom(raw: OutlineOut["options"], was?: Money["options"]): NonNullable<Money["options"]> {
  const out = (raw ?? []).map((o) => ({ name: line(o.name, 80), about: line(o.about, 200) })).filter((o) => o.name).slice(0, 3);
  return out.length < 2 ? [] : out.map((o, i) => ({ id: was?.find((w) => norm(w.name) === norm(o.name))?.id ?? `o${i + 1}${rid("")}`.slice(0, 8), name: o.name, ...(o.about ? { about: o.about } : {}) }));
}
function rowsFrom(rows: OutlineOut["money_rows"], allowed: Set<number>, was: Money | null, typed: Set<number>, mentioned: (label: string) => boolean, opts: NonNullable<Money["options"]> = []): MoneyRow[] {
  const taken = new Set<string>();
  return rows.slice(0, 12).flatMap((r, i) => {
    const label = line(r.label, 80);
    if (!label) return [];
    // A row with no figure is kept (as "to confirm") only when the fee was really mentioned: no filler rows.
    const option = opts.find((o) => norm(o.name) === norm(String(r.option ?? "")))?.id;
    // An option's own fee with no figure stays, as "to confirm": an option is never priced for the member.
    if (!(r.amount > 0) && !option && !mentioned(label) && !was?.rows.some((p) => norm(p.label) === norm(label))) return [];
    const same = (p: MoneyRow) => norm(p.label) === norm(label) && p.cadence === (r.cadence === "one-time" || r.credit ? "one-time" : "monthly") && !taken.has(p.id);
    // The row it was before: the same fee with the same figure first, so two rows with one name (a step-down) each keep their own source.
    const prev = was?.rows.find((p) => same(p) && p.amount === r.amount) ?? was?.rows.find(same);
    if (prev) taken.add(prev.id);
    const ok = r.amount > 0 && (allowed.has(r.amount) || typed.has(r.amount));
    const amount = ok ? Math.round(r.amount) : null;
    const stamp = /^\d{1,2}:\d{2}(:\d{2})?$/.test(r.said_at.trim()) ? r.said_at.trim() : "";
    const source = amount === null ? "to confirm" : prev && prev.amount === amount ? prev.source : typed.has(amount) && !allowed.has(amount) ? "member" : stamp ? `call ${stamp}` : was ? "member" : "call";
    return [{ id: prev?.id ?? `r${i + 1}${rid("")}`.slice(0, 10), label, amount, cadence: r.cadence === "one-time" || r.credit ? ("one-time" as const) : ("monthly" as const), ...(r.from_month > 1 ? { fromMonth: r.from_month } : {}), ...(r.to_month > 0 ? { toMonth: r.to_month } : {}), ...(r.optional ? { optional: true, defaultOn: !!r.default_on } : {}), ...(r.credit ? { credit: true } : {}), source, ...(option ? { option } : {}) }];
  });
}

export interface StartArgs {
  text?: unknown;
  /** What was dropped in: a call's transcript, notes, bullets, a Granola call, a file. */
  kind?: unknown;
  label?: unknown;
  companyId?: unknown;
  companyName?: unknown;
  site?: unknown;
  agree?: unknown;
  /** Skip Merlin: the labelled manual outline. */
  manual?: unknown;
  /** The recorder's call this is from: { recorder, id, people?: [{ name, email }] }. One call has one draft: an unsent one opens again. */
  call?: unknown;
}
/**
 * The call as sent, checked: which one (null unless both parts read), and the people on it who aren't the member or at
 * their own company. When who was outside can't be told for sure (a list too long to read, an entry that doesn't read,
 * someone who may be the member by their name or address), there is nobody: no signer is guessed.
 */
function callOf(raw: unknown, me: { name: string; email: string }): { from: { recorder: string; id: string } | null; outside: { name: string; email: string }[] } {
  const c = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const from = typeof c.recorder === "string" && /^[a-z]{2,20}$/.test(c.recorder) && typeof c.id === "string" && /^[\w-]{1,80}$/.test(c.id) ? { recorder: c.recorder, id: c.id } : null;
  const list = Array.isArray(c.people) ? c.people : [];
  if (list.length > 60) return { from, outside: [] };
  const mine = me.email.toLowerCase();
  const home = mine.split("@")[1] ?? "";
  const own = norm(me.name).split(" ").filter(Boolean);
  const [first, last] = [own[0] ?? "", own.length > 1 ? own[own.length - 1] : ""];
  const wordsOf = (t: string) => t.replace(/'s\b/g, " s").split(" ").filter(Boolean);
  const hasLast = (t: string) => !!last && (wordsOf(t).includes(last) || (last.length > 2 && t.replace(/ /g, "").includes(last)));
  /** The member's first name alone, or with only an initial ("Jordan R", "jordanr", "Jordan's phone"). */
  const firstOnly = (t: string) => {
    const [a = "", b, ...more] = wordsOf(t);
    return !!first && ((a === first && (b?.length ?? 1) === 1) || (!b && !more.length && a.startsWith(first) && a.length === first.length + 1));
  };
  const seen = new Set<string>();
  const outside: { name: string; email: string }[] = [];
  for (const p of list) {
    const q = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    const mail = typeof q.email === "string" ? line(q.email, 160).toLowerCase() : "";
    const email = PI.EMAIL.test(mail) ? mail : "";
    const name = typeof q.name === "string" ? line(q.name, 100) : "";
    const key = email || name.toLowerCase();
    if (!key) return { from, outside: [] };
    if (seen.has(key) || email === mine || (email && !SHARED_MAIL.test(home) && email.split("@")[1] === home)) continue;
    seen.add(key);
    if (norm(name) === norm(me.name)) continue;
    const [n, address] = [norm(name), norm(email.split("@")[0].replace(/\+.*$/, "").replace(/[._-]|\d/g, " "))];
    if (hasLast(n) || hasLast(address) || firstOnly(n) || (!n.includes(" ") && firstOnly(address))) return { from, outside: [] };
    outside.push({ name, email });
  }
  return { from, outside };
}
/** Two names for one person: the same, or a first name alone beside the full one. */
const sameName = (a: string, b: string): boolean => {
  const [x, y] = [norm(a).split(" "), norm(b).split(" ")];
  return !!x[0] && x[0] === y[0] && (x.join(" ") === y.join(" ") || x.length === 1 || y.length === 1);
};
const KINDS = ["call", "notes", "bullets", "granola", "file"] as const;
const FROM: Record<(typeof KINDS)[number], string> = { call: "Your call", notes: "Your notes", bullets: "Your bullets", granola: "Your Granola call", file: "Your file" };

/** The member stopped it: nothing more is saved. Checked inside the save too, so a stop at any moment before it is kept. */
const stopped = (progress?: Progress): void => {
  if (progress?.signal.aborted) throw new ProposalProblem("Stopped before anything was saved.", 499);
};
/** The same, as the first thing a save does: not stopped so far, and from here too late to stop. */
const saving = (progress?: Progress): void => (stopped(progress), progress?.saving?.());
/** Intake to a short outline, saved as a draft. Merlin when it is on and the member said yes; else the labelled manual outline. */
export async function start3(token: string | null, a: StartArgs, origin?: string, nowMs = Date.now(), progress?: Progress): Promise<View3> {
  const { seed, s, me } = await who(token);
  PI.buildGate(s, me.id, nowMs, origin);
  const { from: fromCall, outside } = callOf(a.call, me);
  const had = fromCall ? await openCallDraft(me.id, fromCall, true, origin, nowMs) : null;
  if (had) return { ...(await get3(token, had.id, origin, nowMs)), opened: true };
  const call = text(a.text, MAX_TRANSCRIPT + 1);
  const kind = (KINDS as readonly string[]).includes(String(a.kind)) ? (a.kind as (typeof KINDS)[number]) : "call";
  if (call.length < (kind === "bullets" ? 20 : 80)) throw new ProposalProblem(kind === "bullets" ? "Type a few bullets first: who it's for, the problem, the fee, the term." : "Paste the call or your notes first. A line or two isn't enough to work from.");
  if (call.length > MAX_TRANSCRIPT) throw new ProposalProblem("That's longer than about three hours of talk. Paste the part about their business.");
  const now = new Date(nowMs).toISOString();
  progress?.step("read", `Reading ${FROM[kind].toLowerCase()} · ${call.split(/\s+/).length.toLocaleString("en-US")} words`);
  const ruled = signerInCall(call, me);
  const callFigures = figuresIn(call);
  const allowed = new Set(callFigures);
  let ai = a.manual === true ? ("off" as AiState) : aiStateOf(s, me.id, nowMs, true);
  let why = a.manual === true ? "You chose to write this one yourself." : ai === "off" ? "Merlin is off for drafting today." : ai === "plan" ? "Drafting with Merlin is on Ultra." : ai === "used" ? `${newProposalGate(s, me.id, nowMs) ?? "Merlin has done a lot of drafting for you this month."} This one is a manual outline.` : "";
  if (ai === "consent") {
    await aiGate(token, s, me.id, a.agree, nowMs);
    ai = "on";
  }
  let out: OutlineOut | null = null;
  if (ai === "on") {
    try {
      progress?.step("outline", "Merlin is writing the outline", "active");
      const kitFacts = typeof a.companyId === "string" && a.companyId ? await import("../store").then((m) => m.companyFor(token!, String(a.companyId))).catch(() => null) : null;
      out = await ask<OutlineOut>(me.id, OUTLINE_SYSTEM, JSON.stringify({ writer: { name: me.name, title: PI.titleOf(s, me) }, company: { name: line(a.companyName, 120) || kitFacts?.name || "", facts: kitFacts?.facts ?? {} }, source: FROM[kind], material: call }), OUTLINE_SCHEMA, nowMs, { maxTokens: 4000, signal: progress?.signal });
      progress?.step("outline", "Outline written", "done");
    } catch (e) {
      if ((e as { status?: number }).status === 499) throw e;
      why = "Merlin didn't answer, so this is a manual outline.";
      out = null;
    }
  }
  stopped(progress);
  const companyName = line(a.companyName, 120) || line(out?.company, 120);
  const picked = typeof a.companyId === "string" && a.companyId ? a.companyId : null;
  if (!picked && !companyName) throw new ProposalProblem("Which company is this for? Pick the deal, or type the company's name.");
  const saidName = line(out?.signer.name, 100) || ruled.name || "";
  const saidEmail = [out?.signer.email?.trim().toLowerCase(), ruled.email].find((e) => !!e && EMAIL.test(e) && call.toLowerCase().includes(e)) ?? "";
  // What the call's words leave out comes from its invite, and only when one outside person was on it: never someone else's address.
  const one = outside.length === 1 ? outside[0] : null;
  const isOne = !!one && (saidName ? sameName(saidName, one.name) && (!saidEmail || !one.email || saidEmail === one.email) : !saidEmail || saidEmail === one.email);
  const sName = saidName || (isOne ? one.name : "");
  const sEmailRaw = saidEmail || (isOne ? one.email : "");
  const sTitle = line(out?.signer.title, 80) || (sName === ruled.name ? ruled.title ?? "" : "");
  const site = domainOf(a.site) ?? siteFromCall(call, me, sEmailRaw || undefined) ?? (sEmailRaw && !SHARED_MAIL.test(sEmailRaw.split("@")[1]) ? sEmailRaw.split("@")[1] : null);
  const brandJob = readBrand(site, nowMs);
  const callN = norm(call);
  const said = (label: string) => norm(label).split(" ").filter((w) => w.length > 3).every((w) => callN.includes(w));
  const ownNotes = kind === "notes" || kind === "bullets";
  const ruleMoney = moneyFromCall(call, { name: me.name, notes: ownNotes });
  // A budget, a counter or a refused price is never a fee row, whoever wrote the row.
  const notPrice = notThePrice(ruleMoney);
  for (const v of notPrice) allowed.delete(v);
  const opts = out ? optionsFrom(out.options) : [];
  const read = out ? rowsFrom(out.money_rows, allowed, null, new Set(), said, opts) : ruleMoney.rows;
  // A price heard on a call is filled in only when Merlin's reading and the rules agree on it. Any other is asked about
  // ("Is this your price?") and used by nothing until the member answers. What the member typed is theirs already.
  const sure = (r: MoneyRow) => r.amount === null || ownNotes || (!!out && ruleMoney.rows.some((q) => q.amount === r.amount && q.cadence === r.cadence));
  const allSure = read.every(sure);
  const guess = ruleMoney.maybe;
  const asked: MoneyRow[] = !allSure ? read.filter((r) => r.amount !== null) : read.some((r) => r.amount && (r.cadence !== "one-time" || guess?.cadence === "one-time")) || !guess ? [] : [{ id: "r1", label: guess.cadence === "one-time" ? "One-time fee" : "Monthly retainer", amount: guess.amount, cadence: guess.cadence === "one-time" || guess.cadence === "quarterly" || guess.cadence === "annually" ? guess.cadence : "monthly", source: guess.at ? `call ${guess.at}` : "call" }];
  const rows = allSure ? read : out ? read.map((r) => (sure(r) ? r : { ...r, amount: null, source: "to confirm" })) : [];
  const words = asked.length === 1 ? ruleMoney.said.find((q) => q.amount === asked[0].amount) ?? (guess?.amount === asked[0].amount ? guess : undefined) : undefined;
  const money: Money = cleanMoney({ options: opts, rows, termMonths: (out && out.term_months > 0 && allowed.has(out.term_months) ? out.term_months : null) ?? ruleMoney.termMonths, noticeDays: (out && out.notice_days > 0 && allowed.has(out.notice_days) ? out.notice_days : null) ?? ruleMoney.noticeDays });
  // cleanMoney marks changed figures "member": these came from the call, so their sources are put back.
  for (const r of money.rows) r.source = rows.find((q) => q.id === r.id)?.source ?? r.source;
  const quotes = (out?.quotes ?? []).filter((q) => q.text.trim().length >= 12 && callN.includes(norm(q.text))).slice(0, 14).map((q) => ({ at: line(q.at, 12), who: line(q.who, 60), text: line(q.text, 300) }));
  const kinds = out ? out.sections.filter((x) => (BLOCK_KINDS as readonly string[]).includes(x.kind) && !CODE_KINDS.includes(x.kind as BlockKind)).slice(0, 12) : [];
  // The outline whole, worked out once the company is known, then saved with the proposal in one save: a stop leaves nothing, never an empty page.
  const make = async (companyId: string | null) => {
    const s1 = await loadState();
    const b = bank(seed, s1, me.id, companyId, call);
    const bs = bankSources(b.all);
    const x: P3 = {
      v: 3,
      stage: "outline",
      by: out ? "merlin" : "manual",
      ...(out ? {} : { manualWhy: why || "Merlin isn't available, so this is a manual outline." }),
      role: line(out?.role, 60) || pitchOf(s1, me.id, companyId) || PI.titleOf(s, me) || "Engagement",
      outline: kinds.length ? kinds.map((k) => sec(k.kind as BlockKind, k.title, k.line)) : DEFAULT_SECTIONS.map((k) => sec(k, undefined, out ? "" : "Yours to write.")),
      log: [],
      money,
      start: line(out?.start, 60) || null,
      daysAWeek: (out?.days_a_week && allowed.has(numbersIn(out.days_a_week)[0]?.value) ? line(out.days_a_week, 40) : null) ?? daysSaid(call),
      blocks: [],
      proof: b.picks,
      quotes,
      src: knownTo({ figures: [...new Set([...callFigures, ...bs.figures])].slice(0, 2000), lines: [...quotes.map((q) => norm(q.text)), ...bs.lines].slice(0, 200), used: [FROM[kind], ...(b.picks.length ? [`${b.picks.length} ${b.picks.length === 1 ? "case" : "cases"} from your Evidence Bank`] : []), ...(companyId ? ["Company facts"] : []), "Your profile"], from: line(a.label, 80) || FROM[kind] }, { call, texts: caseTexts(b.all), self: [me.name] }),
      flags: [],
      removed: [],
      brand: await brandJob,
      site,
      marks: {},
      audit: [],
    };
    const waiting = [...new Set([...notPrice, ...asked.flatMap((r) => (r.amount && !rows.some((q) => q.amount === r.amount) ? [r.amount] : []))])];
    if (waiting.length) x.src.notPrice = waiting;
    if (asked.length) x.src.ask = { rows: asked, ...(words ? { quote: line(words.quote, 160), ...(words.at ? { at: words.at } : {}) } : {}) };
    withCodeSections(x);
    for (const o of x.outline) log(x, now, `Section created: ${o.title}`);
    log(x, now, asked.length ? `Pricing: ${scheduleLines({ ...money, rows: asked, termMonths: null, noticeDays: null }).slice(0, 1).join("")} was heard, for you to confirm` : x.money.rows.length ? `Pricing: ${x.money.rows.length} ${x.money.rows.length === 1 ? "row" : "rows"} from ${FROM[kind].toLowerCase()}${x.money.rows.some((r) => r.amount === null) ? ", some to confirm" : ""}` : "Pricing: no fee was stated, so it is to confirm");
    if (x.proof.length) log(x, now, `Proof added: ${x.proof.length} ${x.proof.length === 1 ? "case study" : "case studies"}`);
    if (sName) log(x, now, `Signer: ${sName}${sEmailRaw ? "" : ", email to confirm"}`);
    if (x.brand?.source === "site") log(x, now, `Brand read from ${x.brand.domain}`);
    audit(x, now, "created", `${out ? "Outline drafted by Merlin" : "Manual outline"} from ${FROM[kind].toLowerCase()}`);
    return (d: State, p: StoredProposal) => {
      saving(progress);
      p.p3 = structuredClone(x);
      // Merlin wrote its outline: one new proposal, counted once (writing its page later doesn't count again).
      if (out) countProposalIn(d, me.id, p.id, nowMs);
      syncBank(d, p as P);
      if ((sName || (isOne && sEmailRaw)) && !p.signer) p.signer = { name: sName, email: sName ? "" : sEmailRaw, ...(sTitle ? { title: sTitle } : {}) };
      const src = known3(p, p.p3, me, PI.titleOf(d, me), standingOf(d, me.id, p.id));
      checkOptions(p.p3, src, { call });
      checkWords(p.p3, src, { call }, { role: out?.role ? "" : p.p3.role, start: null, rows: [] }, PI.titleOf(d, me));
      withCodeSections(p.p3);
      // The title is on the client's page, the tab and the contract: one that says what no source does is the plain one.
      if (out?.title && !saidIn(p.title, src, p.p3.money, { call })) (p.title = `Proposal for ${p.companyName || "your client"}`), log(p.p3, now, "Title kept plain: Merlin's own said something that isn't in your call or your cases");
      PI.touch(p, now);
    };
  };
  let stood = false;
  const rec = await createProposal(
    token,
    {
      templateId: null,
      ...(picked ? { companyId: picked } : { companyName }),
      companySite: picked ? null : site,
      title: line(out?.title, 140) || (companyName ? `Proposal for ${companyName}` : ""),
      blocks: [{ id: "p3", blockId: "custom", title: "Proposal", body: "This proposal is being built in Merlin." }],
      ...(sName && sEmailRaw ? { signer: { name: sName, email: sEmailRaw, ...(sTitle ? { title: sTitle } : {}) } } : {}),
      source: out ? "claude" : "manual",
      ...(fromCall ? { fromCall } : {}),
    },
    origin,
    nowMs,
    // The same call started twice at once: the first one saved is the draft both open.
    { make, ...(fromCall ? { already: (d: State, memberId: string) => { const p = callDraftIn(d, memberId, fromCall, true, nowMs); stood = !!p; return p && reopened(p, now); } } : {}) },
  );
  progress?.step("ready", "Outline ready");
  return { ...(await get3(token, rec.id, origin, nowMs)), ...(stood ? { opened: true as const } : {}) };
}

/** Where these words stand in the text, whole, or -1. */
function standsAt(t: string, words: string, from = 0): number {
  for (let i = t.indexOf(words, from); i >= 0 && words; i = t.indexOf(words, i + 1)) if (!/[\p{L}\p{N}]/u.test(t[i - 1] ?? "") && !/[\p{L}\p{N}]/u.test(t[i + words.length] ?? "")) return i;
  return -1;
}
/**
 * The corrected outline, each section the one it was before: by its title; else by the rename the member asked for ("Team
 * to Crew"); else by its place among those of its kind, unless they asked for one out. A section put in is a new one.
 */
function sectionsFrom(raw: EditOut["sections"], was: OutlineSection[], ins: string): OutlineSection[] {
  const list = raw.filter((k) => (BLOCK_KINDS as readonly string[]).includes(k.kind) && !CODE_KINDS.includes(k.kind as BlockKind)).slice(0, 12);
  const old = was.filter((o) => !CODE_KINDS.includes(o.kind));
  const own = new Map<number, OutlineSection>();
  const left = () => old.filter((o) => ![...own.values()].includes(o));
  list.forEach((k, i) => {
    const o = left().find((q) => q.kind === k.kind && titleKey(q.title) === titleKey(k.title));
    if (o) own.set(i, o);
  });
  const asked = titleKey(ins);
  const naming = /\b(rename|renamed|retitle|title|titled|heading|name)\b|\bcall (?:it|this|that|the)\b/.test(asked);
  const takingOut = /\b(remove|delete|drop|cut|replace|swap|lose|take out|get rid of)\b/.test(asked);
  /** How far apart "X to Y" has them, when it is a rename in the member's words. */
  const apart = (o: OutlineSection, k: { title: string }) => {
    const a = standsAt(asked, titleKey(o.title));
    const b = a < 0 ? -1 : standsAt(asked, titleKey(k.title), a + titleKey(o.title).length);
    const between = b < 0 ? "" : asked.slice(a + titleKey(o.title).length, b);
    return /\b(to|with|as|into)\b/.test(between) && !/\b(add|remove|delete|drop|section on)\b/.test(between) && (naming || !takingOut) ? between.length : null;
  };
  let named = 0;
  list.forEach((k, i) => {
    if (own.has(i)) return;
    const near = left().flatMap((o) => (o.kind === k.kind && apart(o, k) !== null ? [{ o, d: apart(o, k)! }] : [])).sort((a, b) => a.d - b.d)[0];
    if (near) own.set(i, near.o), named++;
  });
  if (!takingOut || (naming && !named && !/\badd\b/.test(asked)))
    for (const kind of new Set(list.map((k) => k.kind))) {
      const fresh = list.flatMap((k, i) => (k.kind === kind && !own.has(i) ? [i] : []));
      const gone = left().filter((o) => o.kind === kind);
      if (fresh.length === gone.length) fresh.forEach((i, n) => own.set(i, gone[n]));
    }
  return list.map((k, i) => ({ ...(own.get(i) ?? sec(k.kind as BlockKind, k.title)), title: line(k.title, 60) || KIND_TITLE[k.kind as BlockKind], line: line(k.line, 200) }));
}

/** A correction typed in the chat box. Merlin when on (with the member's OK), else a few plain commands by rules. */
export async function edit3(token: string | null, id: string, a: { instruction?: unknown; rev?: unknown; agree?: unknown }, origin?: string, nowMs = Date.now()): Promise<View3 & { said: string }> {
  const { s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  const ins = text(a.instruction, 600);
  if (ins.length < 3) throw new ProposalProblem("Type what to change, like \"remove the timeline\" or \"add an add-on\".");
  const typed = new Set(figuresIn(ins));
  const x = structuredClone(p0.p3);
  if (x.stage === "page") restoreSections(x), blocksOf(x);
  let next: { outline: OutlineSection[]; money: Money; role: string; start: string | null; daysAWeek: string | null; changes: string[] } | null = null;
  let said = "";
  const ai = aiStateOf(s, me.id, nowMs);
  if (ai === "on" || (ai === "consent" && a.agree === true)) {
    const capped = changeGate(s, me.id, id);
    if (capped) throw new ProposalProblem(capped, 429);
    await aiGate(token, s, me.id, a.agree, nowMs);
    const out = await ask<EditOut>(me.id, EDIT_SYSTEM, JSON.stringify({ outline: { role: x.role, start: x.start ?? "", days_a_week: x.daysAWeek ?? "", term_months: x.money.termMonths ?? 0, notice_days: x.money.noticeDays ?? 0, sections: x.outline.filter((o) => !CODE_KINDS.includes(o.kind)).map((o) => ({ kind: o.kind, title: o.title, line: o.line })), options: (x.money.options ?? []).map((o) => ({ name: o.name, about: o.about ?? "" })), money_rows: x.money.rows.map((r) => ({ label: r.label, amount: r.amount ?? 0, cadence: r.cadence, from_month: r.fromMonth ?? 0, to_month: r.toMonth ?? 0, optional: !!r.optional, default_on: !!r.defaultOn, credit: !!r.credit, said_at: "", option: x.money.options?.find((o) => o.id === r.option)?.name ?? "" })) }, request: ins }), EDIT_SCHEMA, nowMs, { maxTokens: 4000 }).catch((e) => {
      if ((e as { status?: number }).status && [402, 403, 428].includes((e as { status: number }).status)) throw e;
      return null;
    });
    if (out) {
      await T.mutate((d) => void countChangeIn(d, me.id, id, nowMs));
      const allowed = new Set([...x.src.figures, ...x.money.rows.flatMap((r) => (r.amount ? [r.amount] : []))]);
      // A fee row keeps its figure or takes one the member typed: the call is full of other people's numbers.
      const fee = new Set(x.money.rows.flatMap((r) => (r.amount ? [r.amount] : [])));
      const term = out.term_months > 0 && (out.term_months === x.money.termMonths || typed.has(out.term_months) || allowed.has(out.term_months)) ? out.term_months : x.money.termMonths;
      const notice = out.notice_days > 0 && (out.notice_days === x.money.noticeDays || typed.has(out.notice_days) || allowed.has(out.notice_days)) ? out.notice_days : x.money.noticeDays;
      const made = optionsFrom(out.options, x.money.options);
      const opts = made.length ? made : x.money.options ?? [];
      next = {
        outline: sectionsFrom(out.sections, x.outline, ins),
        money: cleanMoney({ rows: rowsFrom(out.money_rows, fee, x.money, typed, (l) => norm(l).split(" ").filter((w) => w.length > 3).some((w) => norm(ins).includes(w)), opts), termMonths: term, noticeDays: notice, options: opts }, x.money),
        role: line(out.role, 60) || x.role,
        start: line(out.start, 60) || x.start,
        daysAWeek: line(out.days_a_week, 40) || x.daysAWeek,
        changes: out.changes.map((c) => line(c, 160)).filter(Boolean).slice(0, 8),
      };
      if (!next.changes.length) next.changes = ["Outline updated"];
    } else said = "Merlin didn't answer, so Merlin tried it by its own rules. ";
  }
  if (!next) {
    const r = editByRules({ outline: x.outline, money: p0.p3.money, start: p0.p3.start }, ins);
    if (!r) return { ...(await get3(token, id, origin, nowMs)), said: `${said}Merlin is off, so it understands only plain requests here: "remove the timeline", "add an add-on Board reporting $4,000 a month", "term 6 months", "start January 11". Or edit the outline by hand.` };
    next = { outline: r.outline, money: r.money, role: p0.p3.role, start: r.start, daysAWeek: p0.p3.daysAWeek, changes: r.changes };
  }
  const n = next;
  const v = await change(token, id, a.rev, origin, nowMs, (p, d, now) => {
    const x = p.p3;
    const pairs = blocksOf(x);
    const options = structuredClone(x.money.options);
    const was = { role: x.role, start: x.start, rows: structuredClone(x.money.rows) };
    x.outline = structuredClone(n.outline);
    x.money = structuredClone(n.money);
    if (x.src.ask && x.money.rows.some((r) => r.amount)) delete x.src.ask;
    x.role = n.role;
    x.start = n.start;
    x.daysAWeek = n.daysAWeek;
    x.src.figures = [...new Set([...x.src.figures, ...typed])];
    x.src.lines.push(norm(ins));
    x.src = knownTo(x.src, { texts: [ins] });
    if (x.src.notPrice) x.src.notPrice = x.src.notPrice.filter((v) => !typed.has(v));
    checkOptions(x, known3(p, x, me, PI.titleOf(d, me), standingOf(d, me.id, id)), { own: [ins] }, options);
    checkWords(x, known3(p, x, me, PI.titleOf(d, me), standingOf(d, me.id, id)), { own: [ins] }, was, PI.titleOf(d, me));
    withCodeSections(x);
    if (x.stage === "page") syncBlocks(x, pairs, standingOf(d, me.id, id));
    for (const c of n.changes) log(x, now, c);
    audit(x, now, "outline", `Asked: "${ins.slice(0, 120)}". ${n.changes.join("; ")}`);
  });
  return { ...v, said: `${said}${n.changes.join(". ")}.` };
}

/* ---------- the page ---------- */

function codeBlock(x: P3, o: OutlineSection, was?: P3Block): P3Block | null {
  const base = { id: was?.id ?? rid("b"), kind: o.kind, title: o.title, ...(was?.notes ? { notes: was.notes } : {}) };
  if (o.kind === "proof") return x.proof.length ? { ...base, heading: was?.heading || "Where this has worked before", body: "" } : null;
  if (o.kind === "investment") return { ...base, heading: was?.heading || "Investment", body: "" };
  if (o.kind === "accept") return { ...base, heading: was?.heading || "Accept and sign", body: "" };
  return null;
}
/** The member's standing terms: the term and notice from the fee rows, and what their last proposals set. Facts only; empty when there are none. */
function termsBody(x: P3, standing: Record<string, string>): string {
  const t = x.money;
  const out: string[] = [];
  if (t.termMonths) out.push(`- Initial term of ${t.termMonths} ${t.termMonths === 1 ? "month" : "months"}.`);
  if (t.noticeDays) out.push(`- Either side may end the engagement with ${t.noticeDays} days' written notice.`);
  const due = Number(standing["billing.dueDays"]);
  if (due > 0) out.push(`- Invoices are due within ${due} days.`);
  if (standing["terms.governingLaw"]) out.push(`- Governing law: ${standing["terms.governingLaw"]}.`);
  return out.join("\n");
}
/** The lines termsBody writes: the two that come from the fees, then the others. */
const FEE_LINE = /^- (Initial term of \d+ months?|Either side may end the engagement with \d+ days' written notice)\.$/;
const CODE_LINE = /^- (Invoices are due within \d+ days|Governing law: .+)\.$/;
type Fixed = Pick<Money, "termMonths" | "noticeDays">;
const feeLines = (m: Fixed) => termsBody({ money: m } as P3, {});
/** Is this Terms text as Merlin's code wrote it? On a page from before that was kept: only those lines, with the term and notice the fees had. */
const termsByCode = (x: P3, body: string, fees: Fixed): boolean =>
  x.termsText !== undefined ? body === x.termsText : body.split("\n").filter((l) => FEE_LINE.test(l)).join("\n") === feeLines(fees) && body.split("\n").every((l) => !l || FEE_LINE.test(l) || CODE_LINE.test(l));
/** The term or the notice changed in the fees: Terms that are still the code's own say the new ones. Words the member changed stay theirs (termsClash stops Share if the two disagree). */
function termsFollow(x: P3, was: Fixed, at: string): void {
  const b = x.blocks.find((q) => q.kind === "terms");
  if (!b || (was.termMonths === x.money.termMonths && was.noticeDays === x.money.noticeDays) || !termsByCode(x, b.body, was)) return;
  const next = [feeLines(x.money), ...b.body.split("\n").filter((l) => !FEE_LINE.test(l))].filter(Boolean).join("\n");
  if (next !== b.body) log(x, at, "Terms updated to match the fees");
  b.body = x.termsText = next;
}
const NUM = "(\\d{1,3}|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine)";
const THIS = "(?:this|the|our) (?:agreement|engagement|contract)";
const KIND_OF = "(?:initial |minimum |fixed )?";
const LONG = `(?:an? )?${KIND_OF}(?:(?:period|term) of )?${NUM}[ -](month|year)s?`;
const NOTICE = `(?:at least )?${NUM}[ -](?:calendar )?(day|week|month)(?:s'|'s|s)? (?:of )?(?:prior |written |advance |advanced )*(?:notice|notification)(?: in writing)?`;
const END = "(?:end|terminate|cancel|leave|exit)";
const THAT = `(?: it| this| ${THIS})?(?: early| at any time| for any reason| for convenience)*`;
/**
 * The whole sentences that say how long this engagement runs, or how it is ended. Only these count: a sentence about
 * anything else (an add-on, another contract, a duty that outlives the work, an ending with a condition) isn't one.
 */
const whole = (list: string[], tail: string) => list.map((t) => new RegExp(`^(?:${t})${tail}[.;!]?$`));
const TERM_SAID = whole(
  [
    `(?:the |an? |our )?${KIND_OF}(?:term|engagement|commitment)(?: of ${THIS})?(?::| of| is| will be| shall be| runs| lasts)(?: for)? ${LONG}`,
    `${THIS}(?: will| shall)? (?:runs?|lasts?|continues?|is|be|has)(?: for)? ${LONG}`,
    `(?:this is )?(?:an? )?${KIND_OF}${NUM}[ -](month|year) ${KIND_OF}(?:term|engagement|commitment|contract|agreement)`,
    `we (?:will )?work together for ${LONG}`,
    `(?:an? |the )?minimum (?:of|is) ${LONG}`,
    `${LONG} minimum`,
  ],
  "(?: (?:from|starting|beginning|commencing|with|and|applies)\\b.*)?",
);
const NOTICE_SAID = whole(
  [
    `(?:either (?:side|party)|you|we) (?:may|can) ${END}${THAT} (?:with|on|upon|by giving|giving|by) ${NOTICE}`,
    `(?:to ${END}|ending|terminating|termination|cancellation)(?: of)?${THAT},? (?:give|requires?|takes?|needs?|is|with|on) ${NOTICE}`,
    `(?:the |our )?notice(?: period)?(?::| of| is)? ${NUM}[ -](?:calendar )?(day|week|month)s?(?: ends ${THIS})?`,
    `${NOTICE}(?: either way| (?:from|by) either (?:side|party))?`,
  ],
  "",
);
/** The same length of time, near enough: 28 to 31 days are a month, and four weeks are. */
const sameDays = (a: number, b: number) => a === b || [1, 2, 3, 4, 5, 6].some((n) => [a, b].every((d) => d >= 28 * n && d <= 31 * n));
/** Terms that plainly state another term or notice than the fees do, and never the fees' own: both are named, and Share waits until they agree. */
function termsClash(x: P3): ReadyItem[] {
  const b = x.stage === "page" ? x.blocks.find((q) => q.kind === "terms") : undefined;
  if (!b) return [];
  const read = (res: RegExp[], t: string, by: Record<string, number>): number[] =>
    res.flatMap((re) => {
      const [, a, unit] = (re.exec(t) ?? []).filter((q) => q !== undefined);
      const n = !a ? 0 : /^\d/.test(a) ? Number(a) : wordsToNumber(a) ?? 0;
      return n ? [n * by[unit]] : [];
    });
  const months: number[] = [];
  const days: number[] = [];
  for (const raw of b.body.toLowerCase().replace(/[‘’]/g, "'").replace(/\s*\(\d+\)/g, "").replace(/\*\*/g, "").split(/(?<=[.;!?])\s+|\n+/)) {
    const t = raw.replace(/^\s*(?:[-*•]\s+)?/, "").trim();
    // "Six-month term, 30 days' notice": the rest is read on its own only when it starts with the term.
    const [first, ...rest] = t.split(/, (?:and )?| and (?=either |notice )/);
    const said = [...read(TERM_SAID, first, { month: 1, year: 12 }), ...(rest.length ? read(TERM_SAID, t, { month: 1, year: 12 }) : [])];
    months.push(...said);
    for (const q of [t, ...(said.length ? rest : [])]) days.push(...read(NOTICE_SAID, q, { day: 1, week: 7, month: 30 }));
  }
  const { termMonths: term, noticeDays: notice } = x.money;
  const m = term && !months.includes(term) ? months[0] : undefined;
  const d = notice && !days.some((n) => sameDays(n, notice)) ? days[0] : undefined;
  const mo = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;
  return [
    ...(m ? [{ id: "terms-term", label: `Terms say ${mo(m)}, the fees say ${mo(term!)}. Make them match`, at: b.id }] : []),
    ...(d ? [{ id: "terms-notice", label: `Terms say ${d} days' notice, the fees say ${notice} days. Make them match`, at: b.id }] : []),
  ];
}
/** The option names Merlin made up are plain ones until the member names them: Share waits for that. */
const NUMBERED = /^Option \d$/;
const optionsToName = (x: P3): ReadyItem[] => x.flags.flatMap((f) => (f.at === "option" ? (x.money.options ?? []).filter((o) => o.id === f.block).map((o) => ({ id: `option-${o.id}`, label: `${o.name}: name to confirm`, at: "money" })) : []));
/** These words say nothing the sources don't. */
const saidIn = (t: string, src: P3["src"], money: Money, extra: Extra): boolean => {
  const c = checkBlocks([{ id: "o", kind: "custom", title: "Section", heading: "", body: t }], src, money, extra);
  return !c.flags.length && !c.removed.length;
};
/**
 * The options in Merlin's own words, checked as the page is. A description that says what no source does is left out; a name
 * that does becomes "Option 1", with a flag. The ones there before (`was`) were checked, or typed by the member.
 */
function checkOptions(x: P3, src: P3["src"], extra: Extra, was: Money["options"] = []): void {
  const money = { ...x.money, options: undefined };
  const fails = (t: string) => checkBlocks([{ id: "o", kind: "custom", title: "Option", heading: "", body: t }], src, money, extra);
  (x.money.options ?? []).forEach((o, i) => {
    const old = was.find((w) => w.id === o.id);
    if (o.about && o.about !== old?.about) {
      const c = fails(o.about);
      if (c.flags.length || c.removed.length) delete o.about;
    }
    if (o.name === old?.name) return;
    const c = fails(o.name);
    if (!c.flags.length && !c.removed.length) return;
    const f = c.flags[0];
    o.name = `Option ${i + 1}`;
    x.flags.push({ id: `option-${o.id}`, block: o.id, at: "option", text: `${o.name}: Merlin's name for it isn't in your call or your cases`, ...(f?.kind ? { kind: f.kind } : {}), ...(f?.words ? { words: f.words } : {}) });
  });
}
const DAY_WORDS = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth twenty-first twenty-second twenty-third twenty-fourth twenty-fifth twenty-sixth twenty-seventh twenty-eighth twenty-ninth thirtieth thirty-first".split(" ");
const DAY_WORD = `(${[...DAY_WORDS].reverse().map((q) => q.replace("-", "[ -]")).join("|")}|\\d{1,2}(?:st|nd|rd|th))\\b`;
const MONTH = "(january|february|march|april|may|june|july|august|september|october|november|december)\\b";
/** "The eleventh of January" and "January the eleventh" as "January 11", so a day said in words is found in figures and the other way round. */
const dated = (t: string): string => {
  const day = (q: string) => (/^\d/.test(q) ? parseInt(q, 10) : DAY_WORDS.indexOf(q.toLowerCase().replace(" ", "-")) + 1);
  return t.replace(new RegExp(`\\b(?:the )?${DAY_WORD} (?:of )?${MONTH}`, "gi"), (_m, d: string, mo: string) => `${mo} ${day(d)}`).replace(new RegExp(`\\b${MONTH} (?:the )?${DAY_WORD}`, "gi"), (_m, mo: string, d: string) => `${mo} ${day(d)}`);
};
/** The day without its weekday, when that is the weekday it falls on next: worked out, not made up. */
const lessWeekday = (t: string): string =>
  t.replace(new RegExp(`\\b((?:mon|tues|wednes|thurs|fri|satur|sun)day),? (${MONTH.replace("\\b", "")} (\\d{1,2}))\\b`, "i"), (all, wd: string, date: string) => {
    const from = Date.now() - 86_400_000;
    const at = [0, 1].map((y) => Date.parse(`${date}, ${new Date().getUTCFullYear() + y} UTC`)).find((q) => q >= from);
    return at && new Date(at).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }).toLowerCase() === wd.toLowerCase() ? date : all;
  });
/** Everyday names for a fee, which name nobody. */
const FEE_WORDS = "travel expenses mileage lodging hotels flights meals copywriting licenses licences subscriptions printing reimbursement";
const PLAIN_FEE: Record<MoneyRow["cadence"], string> = { "one-time": "One-time fee", monthly: "Monthly fee", quarterly: "Quarterly fee", annually: "Annual fee" };
/**
 * The role, the start and the fees' names in Merlin's own words, checked the same way: the client reads them all. What was
 * there before (`was`) stays, and stands in for what fails; else the member's title, a start to confirm, a plain name.
 */
function checkWords(x: P3, src: P3["src"], extra: Extra, was: { role: string; start: string | null; rows: MoneyRow[] }, title: string): void {
  const ok = (t: string) => saidIn(t, src, x.money, extra);
  if (x.role !== was.role && !ok(x.role)) x.role = was.role || title || "Engagement";
  // A start is a fact whatever its words: with no date in it, every word of it was said.
  const heard = ` ${[...[extra.call, ...(extra.own ?? [])].map((q) => norm(q ?? "")), ...src.lines].join(" ")} `;
  const days: Extra = { ...(extra.call ? { call: dated(extra.call) } : {}), own: extra.own?.map((q) => dated(q ?? "")) };
  const said = (t: string) => (ok(t) || saidIn(lessWeekday(dated(t)), src, x.money, days)) && (/\d/.test(dated(t)) || norm(t).split(" ").filter((q) => q.length > 3).every((q) => heard.includes(` ${q} `)));
  if (x.start && x.start !== was.start && !said(x.start)) x.start = was.start;
  // Two that fail are told apart: "Monthly fee", "Monthly fee 2".
  const plain = (row: MoneyRow) => {
    const taken = new Set(x.money.rows.filter((q) => q !== row).map((q) => q.label));
    const name = PLAIN_FEE[row.cadence];
    for (let n = 1; ; n++) if (!taken.has(n > 1 ? `${name} ${n}` : name)) return n > 1 ? `${name} ${n}` : name;
  };
  for (const row of x.money.rows) if (!was.rows.some((q) => q.label === row.label) && !saidIn(row.label, src, x.money, { ...extra, own: [...(extra.own ?? []), FEE_WORDS] })) row.label = plain(row);
}
/** A title to compare by, in any alphabet. */
const titleKey = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
/**
 * Each block's own section in the outline, each used once: by position within its kind. Where the two lists don't hold
 * the same number of a kind (a page from before titles were kept in step), the ones with the same title first.
 */
function sectionsOf(x: P3): Map<string, OutlineSection> {
  const out = new Map<string, OutlineSection>();
  for (const kind of new Set(x.blocks.map((b) => b.kind))) {
    const blocks = x.blocks.filter((b) => b.kind === kind);
    const left = x.outline.filter((o) => o.kind === kind);
    const take = (b: P3Block, i: number) => i >= 0 && out.set(b.id, left.splice(i, 1)[0]);
    if (blocks.length !== left.length) for (const b of blocks) take(b, left.findIndex((o) => titleKey(o.title) === titleKey(b.title)));
    for (const b of blocks) if (!out.has(b.id) && left.length) take(b, 0);
  }
  return out;
}
/** A page from before the outline was kept in step may have lost a section: each block with words gets its own back, in its place. The sections put back. */
function restoreSections(x: P3): OutlineSection[] {
  const own = sectionsOf(x);
  const back: OutlineSection[] = [];
  let at = -1;
  for (const b of x.blocks) {
    const o = own.get(b.id);
    if (o) at = x.outline.indexOf(o);
    else if (!CODE_KINDS.includes(b.kind) && (b.body.trim() || b.heading.trim() || b.notes?.trim() || b.quotes?.length)) {
      const made = sec(b.kind, b.title);
      x.outline.splice(++at, 0, made);
      back.push(made);
    }
  }
  return back;
}
/**
 * The outline's sections by id, each with its block, before a change to either. A section takes its block's title (a
 * block renamed before the two were kept in step), and an id of its own.
 */
function blocksOf(x: P3): Map<string, P3Block> {
  const seen = new Set<string>();
  for (const o of x.outline) {
    if (seen.has(o.id)) o.id = rid("s");
    seen.add(o.id);
  }
  const own = sectionsOf(x);
  const out = new Map<string, P3Block>();
  for (const b of x.blocks) {
    const o = own.get(b.id);
    if (o) (o.title = b.title), out.set(o.id, b);
  }
  return out;
}
/**
 * After the outline changed with the page already built: blocks follow the sections (kept where they exist, added where
 * new, dropped where removed). `pairs` is blocksOf from before the change. A section with no pair takes a block nothing
 * else holds, by its title (Terms, and the sections Merlin's code builds, by their kind: there is one of each).
 */
function syncBlocks(x: P3, pairs: Map<string, P3Block>, standing: Record<string, string>): void {
  const ids = new Set(x.outline.map((o) => o.id));
  const free = new Map(x.blocks.map((b) => [b.id, b]));
  for (const [id, b] of pairs) if (ids.has(id)) free.delete(b.id);
  const used = new Set<string>();
  x.blocks = x.outline.flatMap((o) => {
    if (used.has(o.id)) o.id = rid("s");
    used.add(o.id);
    const was = pairs.get(o.id) ?? [...free.values()].find((b) => b.kind === o.kind && (o.kind === "terms" || CODE_KINDS.includes(o.kind) || titleKey(b.title) === titleKey(o.title)));
    if (was) free.delete(was.id);
    if (CODE_KINDS.includes(o.kind)) return codeBlock(x, o, was) ?? [];
    if (!was && o.kind === "terms") x.termsText = termsBody(x, standing);
    return [was ? { ...was, title: o.title } : { id: rid("b"), kind: o.kind, title: o.title, heading: "", body: o.kind === "terms" ? x.termsText! : "" }];
  });
}
const standingOf = (s: State, memberId: string, notId: string): Record<string, string> => {
  const last = [...(s.proposals ?? [])].filter((p) => p.memberId === memberId && p.id !== notId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return last ? Object.fromEntries(["billing.dueDays", "terms.governingLaw", "provider.about"].flatMap((k) => (last.fields[k] ? [[k, last.fields[k]]] : []))) : {};
};

const BUILD_FAILED = "Merlin didn't finish the page, and your outline is just as you left it. Tap Try again, or Write it myself.";
const BUILD_CANT = "Merlin can't write this page, and your outline is just as you left it. Tap Write it myself and fill in each section.";
const REBUILD_FAILED = "Merlin didn't finish the new page, so your page stays as it was. Try again in a minute.";
const REBUILD_CANT = "Merlin can't write this page again, so your page stays as it was. Edit it by hand.";
const REBUILD_OFF = "Merlin can't write right now, so your page stays as it was. Edit it by hand, or try again later.";
/**
 * The outline becomes the block page. With Merlin: streamed, then checked. Manual: the sections as empty blocks to write
 * (never sendable with blanks). The writing failing changes nothing: the outline, or the page already there, stays as it
 * was and the member is told. Merlin off for them, with no page yet: laid out to write by hand, and a manual
 * proposal from then on, even once Merlin is back.
 */
export async function build3(token: string | null, id: string, a: { text?: unknown; rev?: unknown; agree?: unknown; /** Lay the sections out to write by hand, without Merlin. */ manual?: unknown }, origin?: string, nowMs = Date.now(), progress?: Progress): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  // Changed elsewhere: said before Merlin writes a page that couldn't be saved.
  PI.checkRev(p0, a.rev);
  const x0 = p0.p3;
  const call = text(a.text, MAX_TRANSCRIPT);
  const standing = standingOf(s, me.id, id);
  let out: BuildOut | null = null;
  let failed = "";
  if (x0.by === "merlin" && a.manual === true) failed = "You chose to write this one yourself.";
  else if (x0.by === "merlin") {
    const ai = aiStateOf(s, me.id, nowMs);
    if (ai === "on" || ai === "consent") {
      await aiGate(token, s, me.id, a.agree, nowMs);
      progress?.step("write", "Merlin is writing the page", "active");
      const cases = bank(seed, s, me.id, p0.companyId, "").all.filter((c) => x0.proof.some((q) => q.id === c.id));
      let useless = false;
      try {
        out = await ask<BuildOut>(
          me.id,
          BUILD_SYSTEM,
          JSON.stringify({
            writer: { name: me.name, title: PI.titleOf(s, me), about: standing["provider.about"] ?? "" },
            client: { company: p0.companyName, signer: p0.signer?.name ?? "", role: x0.role, start: x0.start ?? "", days_a_week: x0.daysAWeek ?? "" },
            outline: x0.outline.filter((o) => !CODE_KINDS.includes(o.kind) && o.kind !== "terms").map((o) => ({ kind: o.kind, title: o.title, line: o.line })),
            // Context for the wording only. The proof block itself is written by Merlin from these cases.
            writers_cases: cases.map((c) => ({ title: c.title, client: c.client, story: c.story })),
            lines_from_the_call: x0.quotes,
            material: call || "(The call's text is not at hand. Write from the outline and the lines above only.)",
          }),
          BUILD_SCHEMA,
          nowMs,
          { progress, maxTokens: 12000 },
        );
      } catch (e) {
        if ([499, 402, 403, 428].includes((e as { status?: number }).status ?? 0)) throw e;
        useless = e instanceof NoUseRetrying;
        out = null;
      }
      // An answer with none of the page's words in it is no page either.
      const asked = x0.outline.filter((q) => !CODE_KINDS.includes(q.kind) && q.kind !== "terms");
      if (!out || (asked.length && !out.blocks.some((b) => !!(b.body.trim() || (asked.length === 1 && b.block_id === "cover" && b.heading.trim())) && asked.some((q) => q.kind === b.block_id)))) throw new ProposalProblem(x0.stage === "page" ? (useless ? REBUILD_CANT : REBUILD_FAILED) : useless ? BUILD_CANT : BUILD_FAILED, 502);
      progress?.step("write", "Page written", "done");
    } else if (x0.stage === "page") throw new ProposalProblem(REBUILD_OFF, 409);
    else failed = "Merlin isn't available right now, so the sections are yours to write.";
  }
  progress?.step("check", "Checking every figure and quote against your sources", "active");
  const o = out;
  const v = await change(token, id, a.rev, origin, nowMs, (p, _s, now) => {
    saving(progress);
    const x = p.p3;
    // Each section with the block it has now, and with the answer's words for it (the same title first), each used once.
    const pairs = blocksOf(x);
    const wrote = new Map<OutlineSection, BuildOut["blocks"][number]>();
    const left = [...(o?.blocks ?? [])];
    for (const byTitle of [true, false])
      for (const sct of x.outline) {
        const i = wrote.has(sct) ? -1 : left.findIndex((b) => b.block_id === sct.kind && (!byTitle || titleKey(b.title) === titleKey(sct.title)));
        if (i >= 0) wrote.set(sct, left.splice(i, 1)[0]);
      }
    // What stays as it is: a section this answer left out, and Terms the member changed.
    const kept = new Set<string>();
    const blocks = x.outline.flatMap((sct): P3Block[] => {
      const was = pairs.get(sct.id);
      if (CODE_KINDS.includes(sct.kind)) return [codeBlock(x, sct, was)].flatMap((b) => b ?? []);
      const w = wrote.get(sct) ?? null;
      const stays = sct.kind === "terms" ? !!was?.body.trim() && !termsByCode(x, was.body, x.money) : !!(was?.body.trim() || was?.heading.trim()) && !(w && (w.body.trim() || (sct.kind === "cover" && w.heading.trim())));
      if (was && stays) return kept.add(was.id), [{ ...was, title: sct.title }];
      const notes = was?.notes ? { notes: was.notes } : {};
      if (sct.kind === "terms") return [{ id: rid("b"), kind: "terms", title: sct.title, heading: "Terms", body: termsBody(x, standing), ...notes }];
      const about = sct.kind === "operator" && !w?.body.trim() ? standing["provider.about"] ?? "" : "";
      return [{ id: rid("b"), kind: sct.kind, title: sct.title, heading: w ? text(w.heading, 200) : sct.kind === "cover" ? p.title : "", body: w ? text(w.body, 6000) : about, ...notes, ...(w?.quotes.length ? { quotes: w.quotes.slice(0, 3).map((q) => ({ text: line(q.text, 300), who: line(q.who, 60) })) } : {}) }];
    });
    x.src = known3(p, x, me, PI.titleOf(s, me), standing, { call, cases: bank(seed, s, me.id, p.companyId, "").all });
    const c = checkBlocks(blocks.filter((b) => !kept.has(b.id)), x.src, x.money, { call, own: [standing["provider.about"]] });
    x.blocks = blocks.map((b) => c.blocks.find((q) => q.id === b.id) ?? b);
    const terms = c.blocks.find((b) => b.kind === "terms");
    if (terms) x.termsText = terms.body;
    x.flags = [...x.flags.filter((f) => kept.has(f.block) || f.at === "option"), ...c.flags].map((f, i) => ({ ...f, id: `f${i + 1}` }));
    x.removed = c.removed.slice(0, 40);
    x.stage = "page";
    // The record of what was served: the cases given to Merlin for this page, each with its version.
    x.served = { given: o ? versionsOf(_s, p.memberId, x.proof.map((q) => q.id)) : [], shown: x.served?.shown ?? [] };
    if (failed) (x.by = "manual"), (x.manualWhy = failed);
    log(x, now, o ? `Page built: ${x.blocks.length} blocks` : `Page laid out: ${x.blocks.length} blocks, yours to write`);
    if (c.flags.length) log(x, now, `To confirm: ${flagWords(c.flags)} Merlin couldn't find in your sources`);
    if (c.removed.length) log(x, now, `Taken out: ${c.removed.length} ${c.removed.length === 1 ? "quote" : "quotes"} nobody said`);
    audit(x, now, "built", o ? "Page drafted by Merlin and checked" : "Page laid out by hand");
  });
  progress?.step("check", "Checked", "done");
  return v;
}

export interface Patch3 {
  rev?: unknown;
  title?: unknown;
  role?: unknown;
  signer?: unknown;
  start?: unknown;
  daysAWeek?: unknown;
  money?: unknown;
  /** The Accept block: { others: [{ name, email }], agreeTerms }. */
  accept?: unknown;
  /** The outline's sections, in order: { id?, kind, title, line }. A section left out is removed. */
  outline?: unknown;
  /** Case ids from the member's Evidence Bank, in order (up to three). Empty: no Proof. */
  proof?: unknown;
  /** One block's words: { id, title?, heading?, body?, notes? }. */
  block?: unknown;
  /** The blocks' order, by id. */
  order?: unknown;
  addBlock?: unknown;
  removeBlock?: unknown;
  /** A line from the call to put in a block as a quote: { block, quote } (the quote's index in p3.quotes). */
  useQuote?: unknown;
  /** The client's website, to read their look from. */
  site?: unknown;
  /** How long the link works once shared: 14, 30, 60 or 90 days, or 0 for no end date. */
  linkDays?: unknown;
}
const IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
/** A block's look, from the fixed choices only. An uploaded picture is a small data URL of a real image type. */
function cleanStyle(raw: unknown): BlockStyle | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: BlockStyle = {};
  if (["accent", "dark", "image"].includes(String(r.bg))) out.bg = r.bg as BlockStyle["bg"];
  if (out.bg === "image") {
    const img = String(r.image ?? "");
    if (img.length > 600_000) throw new ProposalProblem("That picture is too big. Use one under about 400 KB.");
    if (!IMAGE.test(img)) throw new ProposalProblem("Use a PNG, JPEG or WebP picture.");
    out.image = img;
  }
  if (["narrow", "wide"].includes(String(r.width))) out.width = r.width as BlockStyle["width"];
  if (["s", "l"].includes(String(r.space))) out.space = r.space as BlockStyle["space"];
  return Object.keys(out).length ? out : undefined;
}
const cleanLayout = (raw: unknown): BlockLayout | undefined => ((BLOCK_LAYOUTS as readonly string[]).includes(String(raw)) ? (raw as BlockLayout) : undefined);

/** The member's own edits. What they type is theirs: its figures and sentences become allowed sources. */
export async function patch3(token: string | null, id: string, a: Patch3, origin?: string, nowMs = Date.now(), /** The block added is from the member's own library. */ saved = false): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  const brand = a.site !== undefined ? await readBrand(domainOf(a.site), nowMs) : null;
  if (a.site !== undefined && !domainOf(a.site)) throw new ProposalProblem("Type the client's website, like larkfield.com.");
  const cases = a.proof !== undefined ? bank(seed, s, me.id, p0.companyId, "") : null;
  const standing = standingOf(s, me.id, id);
  return change(token, id, a.rev, origin, nowMs, (p, _s, now, back) => {
    const x = p.p3;
    const typed = (t: string) => {
      x.src.figures = [...new Set([...x.src.figures, ...figuresIn(t)])];
      x.src = knownTo(x.src, { texts: [t] });
      if (x.src.notPrice) x.src.notPrice = x.src.notPrice.filter((v) => !figuresIn(t).includes(v));
      if (norm(t)) x.src.lines.push(norm(t));
      if (x.src.lines.length > 400) x.src.lines.splice(0, x.src.lines.length - 400);
    };
    /** Only what the member changed is theirs: a field comes whole, and the rest of it is as it was stored. */
    const changed = (t: string, ...was: (string | null | undefined)[]) => {
      const old = was.map((q) => q ?? "");
      const mine = t.split(/(?<=[.!?])\s+|\n+/).filter((q) => q.trim() && !old.some((o) => o.includes(q.trim())));
      if (mine.length) typed(mine.join("\n"));
    };
    if (a.title !== undefined) {
      const was = p.title;
      p.title = line(a.title, 160) || p.title;
      changed(p.title, was);
    }
    if (a.role !== undefined) changed(line(a.role, 60), x.role), (x.role = line(a.role, 60) || x.role);
    if (a.linkDays !== undefined) p.linkDays = linkDaysOf(a.linkDays) as LinkDays;
    if (a.signer !== undefined) {
      const r = (a.signer && typeof a.signer === "object" ? a.signer : {}) as Record<string, unknown>;
      const email = line(r.email, 200).toLowerCase();
      if (email && !EMAIL.test(email)) throw new ProposalProblem(`"${email}" isn't an email address.`);
      if (email && email === me.email.toLowerCase()) throw new ProposalProblem("That's your own email. Put in the person who signs for the client.");
      p.signer = { name: line(r.name, 100), email, ...(line(r.title, 80) ? { title: line(r.title, 80) } : {}) } as SignerInfo;
      log(x, now, `Signer: ${p.signer.name || "to confirm"}${email ? "" : ", email to confirm"}`);
    }
    if (a.start !== undefined) changed(line(a.start, 60), x.start), (x.start = line(a.start, 60) || null), log(x, now, `Start date: ${x.start ?? "to confirm"}`);
    if (a.daysAWeek !== undefined) changed(line(a.daysAWeek, 40), x.daysAWeek), (x.daysAWeek = line(a.daysAWeek, 40) || null);
    if (a.money !== undefined) {
      const was = x.money;
      // A heard price the member says yes to keeps where it was heard.
      const heard = x.src.ask?.rows ?? [];
      x.money = cleanMoney(a.money, heard.length ? { ...was, rows: [...heard, ...was.rows.filter((r) => !heard.some((q) => q.id === r.id))] } : was);
      const wordsOf = (m: Money) => [...m.rows.map((q) => q.label), ...(m.options ?? []).flatMap((o) => [o.name, o.about ?? "", ...(o.features ?? [])]), ...(m.sections ?? []).map((q) => q.title), m.plan?.name ?? "", ...(m.plan?.features ?? [])];
      const old = wordsOf(was);
      for (const t of wordsOf(x.money)) if (t && !old.includes(t)) typed(t);
      const amounts = x.money.rows.flatMap((r) => (r.amount ? [r.amount] : []));
      x.src.figures = [...new Set([...x.src.figures, ...amounts])];
      if (x.src.ask && amounts.length) delete x.src.ask;
      log(x, now, `Pricing updated: ${x.money.rows.length} ${x.money.rows.length === 1 ? "row" : "rows"}${x.money.termMonths ? `, ${x.money.termMonths} month term` : ""}`);
      audit(x, now, "pricing", scheduleLines(x.money).join(". "));
    }
    if (a.accept !== undefined) {
      const r = (a.accept && typeof a.accept === "object" ? a.accept : {}) as Record<string, unknown>;
      const others = (Array.isArray(r.others) ? r.others : []).slice(0, 4).flatMap((o) => {
        const q = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
        const email = line(q.email, 200).toLowerCase();
        if (email && !EMAIL.test(email)) throw new ProposalProblem(`"${email}" isn't an email address.`);
        return line(q.name, 100) || email ? [{ name: line(q.name, 100), email }] : [];
      });
      x.acceptCfg = { others, agreeTerms: r.agreeTerms !== false };
      log(x, now, `Accept block: ${1 + others.length} ${others.length ? "people named" : "signer"}, e-signature on${x.acceptCfg.agreeTerms ? ", terms ticked" : ""}`);
    }
    if (a.proof !== undefined && cases) {
      const ids = (Array.isArray(a.proof) ? a.proof : []).map(String).slice(0, 3);
      const was = x.proof.map((c) => c.id);
      x.proof = ids.flatMap((cid) => {
        const c = cases.all.find((q) => q.id === cid);
        if (!c) throw new ProposalProblem("That case isn't one of your ready cases.");
        return [proofOf(c, x.proof.find((q) => q.id === cid)?.why ?? cases.rows.find((r) => r.id === cid && r.fits)?.why ?? "You picked it")];
      });
      x.proofOff = !x.proof.length;
      const added = ids.filter((i) => !was.includes(i)).length;
      const gone = was.filter((i) => !ids.includes(i)).length;
      log(x, now, added && gone ? `Proof swapped: ${x.proof.map((c) => c.title).join("; ")}` : gone ? (x.proof.length ? `Proof removed: ${gone} case ${gone === 1 ? "study" : "studies"}` : "Proof removed") : `Proof added: ${x.proof.length} case ${x.proof.length === 1 ? "study" : "studies"}`);
    }
    const pairs = a.outline !== undefined || a.proof !== undefined || a.money !== undefined ? blocksOf(x) : null;
    if (a.outline !== undefined) {
      const list = (Array.isArray(a.outline) ? a.outline : []).slice(0, 16);
      const was = x.outline;
      const taken = new Set<string>();
      x.outline = list.flatMap((r) => {
        const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        const old = was.find((w) => w.id === o.id && !taken.has(w.id));
        if (old) taken.add(old.id);
        const kind = old?.kind ?? ((BLOCK_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as BlockKind) : "custom");
        changed(line(o.title, 60), ...(old ? [old.title] : was.map((w) => w.title)));
        changed(line(o.line, 200), ...(old ? [old.line] : was.map((w) => w.line)));
        return [{ id: old?.id ?? rid("s"), kind, title: line(o.title, 60) || old?.title || KIND_TITLE[kind], line: line(o.line, 200) }];
      });
      // Sections only just put back weren't in what the member saw, so leaving them out isn't taking them out.
      for (const o of back) if (!taken.has(o.id)) x.outline.splice(x.outline.findIndex((q) => q.id === was[was.findIndex((w) => w.id === o.id) - 1]?.id) + 1 || x.outline.length, 0, { ...o }), taken.add(o.id);
      for (const w of was) if (!x.outline.some((o) => o.id === w.id) && !CODE_KINDS.includes(w.kind) && w.kind !== "terms") log(x, now, `Section removed: ${w.title}`);
      for (const o of x.outline) if (!was.some((w) => w.id === o.id)) log(x, now, `Section created: ${o.title}`);
    }
    if (pairs) {
      withCodeSections(x);
      if (x.stage === "page") syncBlocks(x, pairs, standing);
    }
    if (a.block !== undefined) {
      const r = (a.block && typeof a.block === "object" ? a.block : {}) as Record<string, unknown>;
      const b = x.blocks.find((q) => q.id === r.id);
      if (!b) throw new ProposalProblem("That block isn't there anymore. Reload the page.", 409);
      const retitled = r.title !== undefined && (line(r.title, 60) !== b.title || (r.heading === undefined && r.body === undefined));
      if (r.title !== undefined) {
        // Its section in the outline is renamed with it, so a later change to either still finds the other.
        const sct = sectionsOf(x).get(b.id);
        b.title = line(r.title, 60) || b.title;
        if (sct) sct.title = b.title;
        // Sent alone, the member typed it, the same or not; with the rest of the block, only when it changed.
        if (retitled) typed(b.title);
      }
      if (r.heading !== undefined) changed(text(r.heading, 200), b.heading), (b.heading = text(r.heading, 200));
      if (r.body !== undefined) changed(text(r.body, 6000), b.body), (b.body = text(r.body, 6000));
      if (r.notes !== undefined) b.notes = text(r.notes, 2000) || undefined;
      if (r.style !== undefined) {
        const st = cleanStyle(r.style);
        if (st) b.style = st;
        else delete b.style;
      }
      if (r.layout !== undefined && !CODE_KINDS.includes(b.kind) && b.kind !== "cover") {
        const l = cleanLayout(r.layout);
        if (l) b.layout = l;
        else delete b.layout;
      }
      if (Array.isArray(r.quotes)) b.quotes = b.quotes?.filter((_q, i) => (r.quotes as unknown[]).includes(i));
      // A flag on the title goes when the title is typed; one on the words, when none is left to confirm.
      x.flags = x.flags.filter((f) => f.block !== b.id || (f.at === "title" ? !retitled : `${b.heading}\n${b.body}`.includes("[to confirm]")));
    }
    if (a.useQuote !== undefined) {
      const r = (a.useQuote && typeof a.useQuote === "object" ? a.useQuote : {}) as Record<string, unknown>;
      const b = x.blocks.find((q) => q.id === r.block);
      const q = x.quotes[Number(r.quote)];
      if (!b || !q || CODE_KINDS.includes(b.kind)) throw new ProposalProblem("Pick a block to put the quote in.");
      b.quotes = [...(b.quotes ?? []).filter((y) => y.text !== q.text), { text: q.text, who: q.who.split(/\s+/)[0] ?? "" }].slice(0, 4);
    }
    if (Array.isArray(a.order)) {
      const ids = a.order.map(String);
      const own = sectionsOf(x);
      x.blocks = [...x.blocks].sort((m, n) => (ids.indexOf(m.id) < 0 ? 999 : ids.indexOf(m.id)) - (ids.indexOf(n.id) < 0 ? 999 : ids.indexOf(n.id)));
      x.outline = x.blocks.flatMap((b) => own.get(b.id) ?? []);
    }
    if (a.addBlock !== undefined && x.stage === "page") {
      // A blank block, a clone, or a deleted block put back: after the block named (else before Investment), with any words given.
      const r = (a.addBlock && typeof a.addBlock === "object" ? a.addBlock : {}) as Record<string, unknown>;
      let title = line(r.title, 60) || "New section";
      while (x.blocks.some((q) => q.kind === "custom" && titleKey(q.title) === titleKey(title))) title = `${title.slice(0, 52)} (copy)`;
      const after = x.blocks.findIndex((q) => q.id === r.after);
      const at = after >= 0 ? after + 1 : Math.max(0, x.blocks.findIndex((q) => q.kind === "investment"));
      const nb: P3Block = { id: rid("b"), kind: "custom", title, heading: text(r.heading, 200), body: text(r.body, 6000), ...(cleanLayout(r.layout) ? { layout: cleanLayout(r.layout) } : {}), ...(cleanStyle(r.style) ? { style: cleanStyle(r.style) } : {}) };
      // A copy of a block, or a deleted one put back, says nothing new: its title is checked, not taken as typed.
      if (saved) typed(title);
      else x.flags.push(...checkBlocks([{ ...nb, heading: "", body: "" }], known3(p, x, me, PI.titleOf(s, me), standing), x.money).flags.map((f, i) => ({ ...f, id: `${nb.id}-t${i}` })));
      changed(nb.heading, ...x.blocks.map((q) => q.heading)), changed(nb.body, ...x.blocks.map((q) => q.body));
      const own = sectionsOf(x);
      x.blocks.splice(at, 0, nb);
      x.outline = x.blocks.map((q) => own.get(q.id) ?? sec(q.kind, q.title, ""));
      log(x, now, `Section created: ${title}`);
    }
    if (a.removeBlock !== undefined) {
      const b = x.blocks.find((q) => q.id === a.removeBlock);
      if (b && (b.kind === "investment" || b.kind === "accept")) throw new ProposalProblem(`${b.title} stays: it is how the client sees the fees and accepts.`);
      if (b) {
        const o = sectionsOf(x).get(b.id);
        x.blocks = x.blocks.filter((q) => q !== b);
        if (o) x.outline = x.outline.filter((q) => q !== o);
        if (b.kind === "proof") (x.proof = []), (x.proofOff = true);
        log(x, now, `Section removed: ${b.title}`);
      }
    }
    if (brand) (x.brand = brand), (x.site = brand.domain), log(x, now, brand.source === "site" ? `Brand read from ${brand.domain}` : `Couldn't read a look from ${brand.domain}, so the page uses Merlin's neutral`);
  });
}

/** "Ask Merlin" on one block: rewritten as asked, then checked like everything Merlin writes. */
export async function ask3(token: string | null, id: string, a: { block?: unknown; instruction?: unknown; rev?: unknown; agree?: unknown }, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  const b0 = p0.p3.blocks.find((b) => b.id === a.block);
  if (!b0 || CODE_KINDS.includes(b0.kind)) throw new ProposalProblem(b0 ? `${b0.title} is built from your fee rows and cases. Change those, and it follows.` : "That block isn't there anymore.");
  const ins = text(a.instruction, 600);
  if (ins.length < 3) throw new ProposalProblem("Tell Merlin what to change in this block.");
  const capped = changeGate(s, me.id, id);
  if (capped) throw new ProposalProblem(capped, 429);
  await aiGate(token, s, me.id, a.agree, nowMs);
  const out = await ask<{ heading: string; body: string }>(me.id, ASK_SYSTEM, JSON.stringify({ client: p0.companyName, block: { title: b0.title, heading: b0.heading, body: b0.body }, lines_from_the_call: p0.p3.quotes, request: ins }), ASK_SCHEMA, nowMs, { maxTokens: 3000 });
  await T.mutate((d) => void countChangeIn(d, me.id, id, nowMs));
  return change(token, id, a.rev, origin, nowMs, (p, _s, now) => {
    const x = p.p3;
    const b = x.blocks.find((q) => q.id === b0.id);
    if (!b) return;
    x.src.figures = [...new Set([...x.src.figures, ...figuresIn(ins)])];
    x.src.lines.push(norm(ins));
    const c = checkBlocks([{ ...b, heading: text(out.heading, 200), body: text(out.body, 6000) }], known3(p, x, me, PI.titleOf(s, me), standingOf(s, me.id, id)), x.money, { own: [`${b0.heading}\n${b0.body}`, ins] });
    Object.assign(b, c.blocks[0]);
    x.flags = [...x.flags.filter((f) => f.block !== b.id), ...c.flags.map((f, i) => ({ ...f, id: `${b.id}-${i}` }))];
    x.removed = [...x.removed, ...c.removed].slice(-40);
    log(x, now, `Merlin rewrote ${b.title}${c.flags.length ? `, ${c.flags.length} to confirm` : ""}`);
  });
}

/* ---------- share, states, amendments ---------- */

/** The ready check, then a live link. Nothing is emailed: the link is shown to the member, who shares it. */
export async function publish3(token: string | null, id: string, a: { linkDays?: unknown; rev?: unknown; who?: { ip: string; ua: string } }, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  if (p0.p3.accepted) throw new ProposalProblem(ACCEPTED_FIXED, 409);
  if (state3(p0, nowMs).state === "live") return get3(token, id, origin, nowMs);
  const open0 = blocking([...readyCheck(p0.p3, p0.signer, { ready: 0 }), ...termsClash(p0.p3), ...optionsToName(p0.p3)]);
  if (open0.length) throw new ProposalProblem(`${NOT_READY} Settle ${open0.length === 1 ? "this" : "these"} first: ${open0.slice(0, 5).map((r) => r.label).join("; ")}${open0.length > 5 ? `; and ${open0.length - 5} more` : ""}.`, 409);
  const now = new Date(nowMs).toISOString();
  await T.mutate((d) => {
    const p = mine3(d, PI.memberOf(seed, d, token), id);
    if (a.rev !== undefined) PI.checkRev(p, a.rev);
    const x = p.p3;
    // The existing send reads these: the page as plain sections, the same money as options and add-ons, the fee and term.
    const c = client3(p, { name: me.name, title: PI.titleOf(d, me), email: me.email });
    p.blocks = legacyBlocks(c).map((b, i) => ({ id: x.blocks[i]?.id ?? `b${i}`, blockId: b.kind === "terms" || b.kind === "investment" || b.kind === "cover" ? b.kind! : "custom", title: b.title, body: plainOf(b.text) }));
    p.pricing = legacyPricing(x.money, x.role);
    const t = totals(x.money);
    const f = leadFee(x.money);
    // Shared before with a monthly fee, and now without one: the old figure goes.
    if (f.cadence === "monthly") p.fields["pricing.monthlyFee"] = `$${f.amount.toLocaleString("en-US")}`;
    else delete p.fields["pricing.monthlyFee"];
    if (t.termMonths) p.fields["term.initialMonths"] = String(t.termMonths);
    p.memberSign = "after";
    PI.touch(p, now);
  });
  await sendProposal(token, id, { memberSign: "after", linkDays: a.linkDays, quiet: true, ...(a.who ? { who: a.who } : {}) }, origin, nowMs);
  await T.mutate((d) => {
    const p = mine3(d, PI.memberOf(seed, d, token), id);
    p.p3.served = { given: p.p3.served?.given ?? [], shown: versionsOf(d, p.memberId, p.p3.proof.map((q) => q.id)) };
    log(p.p3, now, "Live: the link is ready to share");
    audit(p.p3, now, "live", `Version ${p.version} went live, with nothing emailed`);
  });
  return get3(token, id, origin, nowMs);
}

/** A block's words without the editor's marks (**bold**, *italic*, [link](url), "## " subheads): for the sealed copy's plain sections. */
export const plainOf = (t: string) => t.replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2").replace(/^#{2,3} +/gm, "");

const MARKS = ["accepted", "declined", "deposit_paid", "deposit_unpaid", "started", "not_started", "draft", "case_later"] as const;
/** A state moved by hand: closed off Merlin (accepted or declined), deposit paid, started, or a live link taken back to draft. Each is safe to repeat. */
export async function mark3(token: string | null, id: string, a: { state?: unknown; note?: unknown }, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  const to = a.state as (typeof MARKS)[number];
  if (!(MARKS as readonly string[]).includes(String(to))) throw new ProposalProblem("That isn't a state a proposal can be moved to.");
  const note = line(a.note, 200);
  const st = state3(p0, nowMs).state;
  if (to === "draft") {
    if (p0.p3.accepted) throw new ProposalProblem(ACCEPTED_FIXED, 409);
    if (st === "live") await voidProposal(token, id, origin, nowMs);
    return change(token, id, undefined, origin, nowMs, (p, _s, now) => {
      if (p.p3.marks.hand?.state === "declined") delete p.p3.marks.hand;
      reopened(p, now);
      if (st !== "draft") log(p.p3, now, "Back to draft"), audit(p.p3, now, "draft", "Taken back to draft by hand; the earlier link no longer works");
    }, { evenIfFixed: true });
  }
  return change(token, id, undefined, origin, nowMs, (p, d, now) => {
    const x = p.p3;
    const send = [...p.sends].reverse().find((q) => q.version === p.version);
    const closeLink = () => {
      if (send && !send.signed && !send.declined && !send.voided) (send.voided = { at: now, why: "member" }), send.events.push({ kind: "voided", at: now, note: "Closed by the sender: settled off Merlin" });
    };
    if (to === "accepted") {
      if (x.accepted) return;
      if (x.stage !== "page") throw new ProposalProblem("Build the page first, so there is something to mark accepted.");
      closeLink();
      delete x.marks.hand;
      if (acceptIn(p, { at: now, sendId: null, by: p.signer?.name || p.companyName, how: "by hand", choice: null, contractId: `ct_${randomBytes(9).toString("base64url")}`, from: me.name })) {
        x.marks.hand = { state: "accepted", at: now, note };
        log(x, now, "Marked accepted by hand");
        pipelineEvent(d, p.memberId, p.companyId, "signed", now);
      }
    } else if (to === "declined") {
      if (x.accepted) throw new ProposalProblem(ACCEPTED_FIXED, 409);
      if (x.marks.hand?.state === "declined") return;
      closeLink();
      x.marks.hand = { state: "declined", at: now, note };
      log(x, now, "Marked declined by hand");
      audit(x, now, "declined", `Marked declined by hand${note ? `: ${note}` : ""}`);
      pipelineEvent(d, p.memberId, p.companyId, "declined", now);
    } else if (to === "case_later") {
      if (!x.accepted) throw new ProposalProblem("That's offered once the proposal is accepted.");
      x.marks.caseLater ??= now;
      // A start for the case study, from what was accepted. Results are the member's to fill; nothing goes into the bank from here.
      const body = (k: string) => (x.blocks.find((b) => b.kind === k)?.body ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
      x.caseDraft ??= { client: p.companyName, problem: body("heard"), scope: body("outcomes") || body("plan"), term: x.accepted.lines.find((l) => /^Initial term/.test(l)) ?? "", results: "" };
    } else {
      if (!x.accepted) throw new ProposalProblem("That comes after the proposal is accepted.", 409);
      if (to === "deposit_paid" && !x.marks.depositPaidAt) (x.marks.depositPaidAt = now), audit(x, now, "deposit", `Deposit marked paid by hand${note ? `: ${note}` : ""}`);
      if (to === "deposit_unpaid" && x.marks.depositPaidAt) delete x.marks.depositPaidAt, audit(x, now, "deposit", "Deposit marked not paid");
      if (to === "started" && !x.marks.startedAt) (x.marks.startedAt = now), audit(x, now, "started", "Engagement marked started");
      if (to === "not_started" && x.marks.startedAt) delete x.marks.startedAt, audit(x, now, "started", "Engagement marked not started");
    }
  }, { evenIfFixed: true });
}

/** An amendment: a new draft carrying the accepted proposal's page and fees, to change and share. The accepted one stays exactly as accepted. */
export async function amend3(token: string | null, id: string, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { s, me } = await who(token);
  const p0 = mine3(s, me, id);
  if (!p0.p3.accepted) throw new ProposalProblem("Only an accepted proposal is amended. Change this one as it is.");
  if (p0.p3.amendedBy && (s.proposals ?? []).some((p) => p.id === p0.p3.amendedBy!.id)) return get3(token, p0.p3.amendedBy.id, origin, nowMs);
  const now = new Date(nowMs).toISOString();
  const rec = await createProposal(
    token,
    { templateId: null, ...(p0.companyPub ? { companyId: p0.companyPub } : { companyName: p0.companyName }), title: `${p0.title} (amendment)`, blocks: [{ id: "p3", blockId: "custom", title: "Amendment", body: "This amendment is being built in Merlin." }], ...(p0.signer?.email ? { signer: p0.signer } : {}), source: "manual" },
    origin,
    nowMs,
    {
      already: (d, memberId) => {
        const by = (d.proposals ?? []).find((p) => p.id === id && p.memberId === memberId)?.p3?.amendedBy;
        return by && (d.proposals ?? []).find((p) => p.id === by.id && p.memberId === memberId);
      },
      make: async () => (d, p) => {
        const old = (d.proposals ?? []).find((q) => q.id === id && q.memberId === me.id);
        if (!old?.p3?.accepted) throw new ProposalProblem("That proposal changed. Open it again.", 409);
        const accepted = old.p3.accepted;
        // The page as it stands, with the fees that were accepted: the draft's rows may have changed since.
        const x = fresh3(old.p3, { at: now, log: `Amendment started from the proposal accepted ${accepted.at.slice(0, 10)}`, audit: "" });
        p.p3 = { ...x, money: structuredClone(accepted.money), audit: [{ at: now, kind: "amendment", note: `Amends ${old.title}, accepted ${accepted.at}` }], amends: { id: old.id, title: old.title, acceptedAt: accepted.at } };
        if (old.signer && !p.signer) p.signer = { ...old.signer };
        old.p3.amendedBy = { id: p.id, at: now };
        old.p3.audit.push({ at: now, kind: "amendment", note: `Amendment started: ${p.title}, with this accepted version unchanged` });
      },
    },
  );
  return get3(token, rec.id, origin, nowMs);
}

/** A file dropped in the box, as text: .txt, .vtt, .srt, .md read as they are; .docx and .pdf through the existing readers. */
export async function readFile3(token: string | null, fileName: unknown, bytes: Uint8Array): Promise<{ text: string; label: string }> {
  await who(token);
  const name = line(fileName, 160) || "file";
  const ext = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  if (bytes.length > 12 * 1024 * 1024) throw new ProposalProblem("That file is over 12 MB. Paste the text, or drop a smaller copy.", 413);
  const TP = await import("../templateParse");
  let out = "";
  if ([".txt", ".vtt", ".srt", ".md", ""].includes(ext)) out = Buffer.from(bytes).toString("utf8").replace(/^WEBVTT.*\n/, "").replace(/^\d+\n(?=\d\d:\d\d)/gm, "");
  else if (ext === ".docx" || ext === ".pdf") {
    try {
      const t = ext === ".docx" ? TP.parseDocx(Buffer.from(bytes), name) : await TP.parsePdf(Buffer.from(bytes), name);
      out = t.sections.map((x) => `${x.title}\n${x.body}`).join("\n\n");
    } catch (e) {
      throw new ProposalProblem(e instanceof TP.TemplateProblem ? e.message : "Merlin couldn't read that file. Paste its text instead.");
    }
  } else throw new ProposalProblem("Drop a .txt, .vtt, .srt, .docx or .pdf file, or paste the text.");
  if (out.trim().length < 40) throw new ProposalProblem("There's no text Merlin can read in that file. Paste the call or your notes instead.");
  return { text: out.slice(0, MAX_TRANSCRIPT), label: name };
}

/** A guess at who a pasted call is with, before anything is saved: the signer's name and email, the company's site, the fees said. Rules only. */
export async function peek3(token: string | null, raw: unknown): Promise<{ signer: { name?: string; title?: string; email?: string }; site: string | null; fees: string[]; days: string | null; maybe?: true }> {
  const { me } = await who(token);
  const call = text(raw, MAX_TRANSCRIPT);
  const signer = signerInCall(call, me);
  const money = moneyFromCall(call, me);
  // Heard, not agreed: the outline asks about it, so nothing here says the fee wasn't stated.
  const maybe = !money.rows.length && !!money.maybe;
  return { ...(maybe ? { maybe } : {}), signer, site: siteFromCall(call, me, signer.email), fees: money.rows.length ? scheduleLines(money).slice(0, 6) : [], days: daysSaid(call) };
}
export interface Deal3 {
  /** The company's public id, to start the proposal on. */
  companyId: string;
  name: string;
  /** Where the deal stands in the pipeline ("Meeting"), or "" for a company from an earlier proposal. */
  stage: string;
  who: string;
  /** The deal is Won: a proposal here is a renewal, attached to it, and it stays Won. */
  won?: boolean;
}
/**
 * The deals a proposal can be for: the member's own pipeline (open deals first), then companies of
 * their earlier proposals. With the call's text, `best` is the one it is most likely about: a
 * company named in the call, else the one whose contact is named, else the one whose website the
 * call gives. Rules only; nothing is saved and nothing leaves the server.
 */
export async function deals3(token: string | null, raw: unknown): Promise<{ deals: Deal3[]; best: string | null; why: string | null }> {
  const { seed, s, me } = await who(token);
  const { pipelineViewOf } = await import("../../pipelineActions");
  const P = await import("../../pipeline");
  const view = pipelineViewOf(seed, s, me);
  const deals: Deal3[] = view.entries
    .filter((e) => !!e.name)
    .sort((a, b) => Number(P.isOpen(b.stage)) - Number(P.isOpen(a.stage)))
    .map((e) => ({ companyId: e.company, name: e.name!, stage: P.STAGE_WORDS[e.stage], who: e.to.name ?? "", ...(e.stage === "won" ? { won: true } : {}) }))
    // One row a company: an open deal before a won or closed one there.
    .filter((d, k, all) => all.findIndex((x) => x.companyId === d.companyId) === k);
  for (const p of s.proposals ?? []) if (p.memberId === me.id && p.companyPub && p.companyName && !deals.some((d) => d.companyId === p.companyPub)) deals.push({ companyId: p.companyPub, name: p.companyName, stage: "", who: p.signer?.name ?? "" });
  const call = text(raw, MAX_TRANSCRIPT);
  if (call.length < 40) return { deals, best: null, why: null };
  const { namedIn } = await import("../sendCheck");
  const byName = deals.find((d) => namedIn(call, d.name)) ?? deals.find((d) => d.name.split(/\s+/)[0].length >= 5 && namedIn(call, d.name.split(/\s+/)[0]));
  if (byName) return { deals, best: byName.companyId, why: `${byName.name} is named in what you pasted` };
  const byWho = deals.find((d) => d.who && namedIn(call, d.who));
  if (byWho) return { deals, best: byWho.companyId, why: `${byWho.who} is named in what you pasted` };
  const site = siteFromCall(call, me, signerInCall(call, me).email);
  const pub = site ? await import("../store").then((m) => m.lookUpCompany(token, site)).catch(() => null) : null;
  const bySite = pub ? deals.find((d) => d.companyId === pub) : null;
  return bySite ? { deals, best: bySite.companyId, why: `${site} is their website` } : { deals, best: null, why: null };
}
/* ---------- the list, and what is done to a whole page ---------- */

export interface Row3 {
  id: string;
  title: string;
  client: string;
  state: P3State;
  say: string;
  stage: "outline" | "page";
  value: Value3;
  views: number;
  lastViewed: string | null;
  updatedAt: string;
  archived: boolean;
  /** A signed proposal is the record of what was agreed: it can be archived, not deleted. */
  canDelete: boolean;
  /** Deal desk: when the client last opened it, in words, and the strongest fact ("Back on pricing 3 times"). Null before it is opened. */
  desk: { last: string; line: string | null } | null;
}
/** The member's rebuilt proposals for the list: each with its value (by code), views and when the client last opened it. */
export async function list3(token: string | null, nowMs = Date.now()): Promise<{ rows: Row3[]; library: P3Library }> {
  const { s, me } = await who(token);
  const rows = (s.proposals ?? []).filter((p): p is P => p.memberId === me.id && !!p.p3).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((p) => {
    const st = state3(p, nowMs).state;
    const send = [...p.sends].reverse().find((q) => q.version === p.version) ?? p.sends[p.sends.length - 1];
    return { id: p.id, title: p.title, client: p.companyName, state: st, say: STATE_SAY[st], stage: p.p3.stage, value: valueOf(p.p3), views: send?.views ?? 0, lastViewed: send?.viewedAt ?? null, updatedAt: p.updatedAt, archived: !!p.p3.archivedAt, canDelete: !PI.isSigned(p) && !p.p3.accepted && st !== "live", desk: p.sends.length ? deskLineOf(s.close?.items?.[p.id], { done: doneOf(p), nowMs }) : null };
  });
  return { rows, library: libOf(s, me.id) };
}
/** Accepted (here or by hand) or declined: the accept form can't be left unfinished any more. */
const doneOf = (p: P) => !!p.p3.accepted || p.sends.some((x) => x.signed || x.declined) || !!p.p3.marks.hand;

/**
 * Deal desk: the member's Activity panel for one proposal (lib/close/desk.ts), from the record the
 * client's page keeps (lib/close). Facts only, in words. The member's alone: never in a client response.
 */
export async function activity3(token: string | null, id: string, nowMs = Date.now()): Promise<DeskView & { shared: boolean; /** What the client's page tells them, word for word. */ disclosure: string }> {
  const { s, me } = await who(token);
  const p = mine3(s, me, id);
  const send = [...p.sends].reverse().find((x) => x.version === p.version) ?? p.sends[p.sends.length - 1];
  const it = s.close?.items?.[p.id];
  return { ...deskViewOf(it ? structuredClone(it) : null, { signer: send?.signer.name ?? p.signer?.name ?? "", done: doneOf(p), nowMs }), shared: p.sends.length > 0, disclosure: disclosureText(me.name) };
}
/** A copy to work on: the page, fees and look carry over; the acceptance, contract, link, marks and audit trail do not. */
export async function duplicate3(token: string | null, id: string, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { s, me } = await who(token);
  mine3(s, me, id);
  const rec = await duplicateProposal(token, id, origin, nowMs);
  return get3(token, rec.id, origin, nowMs);
}
/** Set aside from the list, or put back. Nothing else about it changes (a live link stays live). */
export async function archive3(token: string | null, id: string, on: unknown, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed } = await who(token);
  const now = new Date(nowMs).toISOString();
  // Not a change to the proposal itself: its revision and "last edited" stay as they were.
  await T.mutate((s) => {
    const p = mine3(s, PI.memberOf(seed, s, token), id);
    if (on === false) delete p.p3.archivedAt;
    else p.p3.archivedAt ??= now;
  });
  return get3(token, id, origin, nowMs);
}
/** Deleted for good. A signed, accepted or live proposal is refused: the first two are the record of what was agreed. */
export async function delete3(token: string | null, id: string, nowMs = Date.now()): Promise<{ deleted: true }> {
  const { s, me } = await who(token);
  const p = mine3(s, me, id);
  if (p.p3.accepted) throw new ProposalProblem("An accepted proposal is kept as the record of what was agreed. Archive it instead.", 409);
  if (state3(p, nowMs).state === "live") throw new ProposalProblem("It's live. Take it back to draft first, so the client's link stops working.", 409);
  await deleteProposal(token, id);
  return { deleted: true };
}

/* ---------- the member's library: saved blocks and saved templates ---------- */

const LIB_MAX = { blocks: 40, templates: 20 };
const libOf = (s: State, memberId: string): P3Library => structuredClone(s.p3lib?.[memberId] ?? { blocks: [], templates: [] });
async function lib(token: string | null, nowMs: number, fn: (l: P3Library, s: State, memberId: string, now: string) => void): Promise<P3Library> {
  const { seed } = await who(token);
  const now = new Date(nowMs).toISOString();
  return T.mutate((s) => {
    const me = PI.memberOf(seed, s, token);
    const l = ((s.p3lib ??= {})[me.id] ??= { blocks: [], templates: [] });
    fn(l, s, me.id, now);
    return structuredClone(l);
  });
}
export async function library3(token: string | null): Promise<P3Library> {
  const { s, me } = await who(token);
  return libOf(s, me.id);
}
/** Save one block to the library, words and look. The fees, the cases and Accept are built by code, so they are not saved. */
export async function saveBlock3(token: string | null, id: string, a: { block?: unknown; name?: unknown }, nowMs = Date.now()): Promise<P3Library> {
  return lib(token, nowMs, (l, s, memberId, now) => {
    const p = (s.proposals ?? []).find((q) => q.id === id && q.memberId === memberId);
    const b = p?.p3?.blocks.find((q) => q.id === a.block);
    if (!b) throw new ProposalProblem("That block isn't there anymore. Reload the page.", 409);
    if (CODE_KINDS.includes(b.kind)) throw new ProposalProblem(`${b.title} is built from your fee rows and cases, so there is nothing to save.`);
    if (l.blocks.length >= LIB_MAX.blocks) throw new ProposalProblem(`Your library holds ${LIB_MAX.blocks} saved blocks. Remove one first.`);
    const saved: SavedBlock = { id: rid("lb"), name: line(a.name, 60) || b.heading.slice(0, 60) || b.title, kind: b.kind, title: b.title, heading: b.heading, body: b.body, ...(b.layout ? { layout: b.layout } : {}), ...(b.style ? { style: structuredClone(b.style) } : {}), at: now };
    l.blocks.unshift(saved);
  });
}
/** Save the page's structure as a template: each block's kind, label, layout and look. No client name, words, fees or dates are kept. */
export async function saveTemplate3(token: string | null, id: string, a: { name?: unknown }, nowMs = Date.now()): Promise<P3Library> {
  return lib(token, nowMs, (l, s, memberId, now) => {
    const p = (s.proposals ?? []).find((q) => q.id === id && q.memberId === memberId);
    if (!p?.p3 || p.p3.stage !== "page") throw new ProposalProblem("Build the page first, then save it as a template.");
    if (l.templates.length >= LIB_MAX.templates) throw new ProposalProblem(`Your library holds ${LIB_MAX.templates} templates. Remove one first.`);
    const name = line(a.name, 60);
    if (!name) throw new ProposalProblem("Give the template a name.");
    if (p.companyName && norm(name).includes(norm(p.companyName))) throw new ProposalProblem("Leave the client's name out of the template's name.");
    const look = (st?: BlockStyle) => cleanStyle(st && st.bg === "image" ? { width: st.width, space: st.space } : st);
    const t: SavedTemplate = { id: rid("lt"), name, blocks: p.p3.blocks.map((b) => ({ kind: b.kind, title: b.kind === "custom" ? "Section" : KIND_TITLE[b.kind], ...(b.layout ? { layout: b.layout } : {}), ...(look(b.style) ? { style: look(b.style) } : {}) })), at: now };
    l.templates.unshift(t);
  });
}
export async function dropSaved3(token: string | null, a: { saved?: unknown }, nowMs = Date.now()): Promise<P3Library> {
  return lib(token, nowMs, (l) => {
    l.blocks = l.blocks.filter((b) => b.id !== a.saved);
    l.templates = l.templates.filter((t) => t.id !== a.saved);
  });
}
const layoutOfKind = (k: BlockKind): BlockLayout | undefined => (k === "plan" ? "timeline" : k === "operator" ? "bio" : k === "how" ? "features" : undefined);
/** A saved block put into the page after the block named: the member's own words, so its figures count as typed by them. */
export async function insertSaved3(token: string | null, id: string, a: { saved?: unknown; after?: unknown; rev?: unknown }, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { s, me } = await who(token);
  const b = libOf(s, me.id).blocks.find((q) => q.id === a.saved);
  if (!b) throw new ProposalProblem("That saved block isn't in your library anymore.", 409);
  return patch3(token, id, { rev: a.rev, addBlock: { title: b.title, heading: b.heading, body: b.body, layout: b.layout ?? layoutOfKind(b.kind), style: b.style, after: a.after } }, origin, nowMs, true);
}

/** The seat the member is pitching at this company, from their latest deal there (its pitch, in their words), for the cover's eyebrow. */
function pitchOf(s: State, memberId: string, companyId: string | null | undefined): string {
  if (!companyId) return "";
  const deal = [...(s.pipeline?.[memberId]?.entries ?? [])].filter((e) => e.companyId === companyId && !!e.pitch?.trim()).sort((x, y) => (y.updatedAt ?? "").localeCompare(x.updatedAt ?? ""))[0];
  return deal ? line(deal.pitch, 60) : "";
}

/** A page started without a call: blank, or from a saved template's structure. Manual, so it can't be shared with blanks. Nothing is invented. */
export async function blank3(token: string | null, a: { companyId?: unknown; companyName?: unknown; site?: unknown; template?: unknown }, origin?: string, nowMs = Date.now(), already?: CreateOwn["already"]): Promise<View3> {
  const { s, me } = await who(token);
  PI.buildGate(s, me.id, nowMs, origin);
  const picked = typeof a.companyId === "string" && a.companyId ? a.companyId : null;
  const companyName = line(a.companyName, 120);
  if (!picked && !companyName) throw new ProposalProblem("Which company is this for? Pick the deal, or type the company's name.");
  const tpl = a.template ? libOf(s, me.id).templates.find((t) => t.id === a.template) : null;
  if (a.template && !tpl) throw new ProposalProblem("That template isn't in your library anymore.", 409);
  const site = domainOf(a.site);
  const now = new Date(nowMs).toISOString();
  const brand = await readBrand(site, nowMs);
  const shape: SavedTemplate["blocks"] = tpl?.blocks.length ? tpl.blocks : [{ kind: "cover", title: "Cover" }, { kind: "summary", title: "Summary" }];
  const x: P3 = { v: 3, stage: "page", by: "manual", manualWhy: tpl ? `Started from your template "${tpl.name}".` : "Started as a blank page.", role: PI.titleOf(s, me) || "Engagement", outline: [], log: [], money: cleanMoney({ rows: [], termMonths: null, noticeDays: null }), start: null, daysAWeek: null, blocks: [], proof: [], quotes: [], src: { figures: [], lines: [], used: ["Your typing", "Your profile"], from: tpl ? "A saved template" : "A blank page" }, flags: [], removed: [], brand, site, marks: {}, audit: [] };
  const seen = new Set<string>();
  let n = 0;
  for (const b of shape) {
    if (!(BLOCK_KINDS as readonly string[]).includes(b.kind) || (b.kind !== "custom" && seen.has(b.kind)) || b.kind === "proof") continue;
    seen.add(b.kind);
    const o = sec(b.kind, b.kind === "custom" ? `Section ${++n}` : b.title, "");
    const st = cleanStyle(b.style);
    x.outline.push(o);
    x.blocks.push(CODE_KINDS.includes(b.kind) ? { ...codeBlock(x, o)!, ...(st ? { style: st } : {}) } : { id: rid("b"), kind: b.kind, title: o.title, heading: "", body: "", ...(cleanLayout(b.layout) ? { layout: cleanLayout(b.layout) } : {}), ...(st ? { style: st } : {}) });
  }
  for (const k of ["investment", "accept"] as const)
    if (!seen.has(k)) {
      const o = sec(k);
      x.outline.push(o), x.blocks.push(codeBlock(x, o)!);
    }
  if (!x.blocks.some((b) => b.kind === "cover")) (x.outline.unshift(sec("cover")), x.blocks.unshift({ id: rid("b"), kind: "cover", title: "Cover", heading: "", body: "" }));
  log(x, now, tpl ? `Started from your template: ${tpl.name}` : "Started as a blank page");
  audit(x, now, "created", tpl ? "Started from a saved template (structure only)" : "Started as a blank page");
  let stood = false;
  const rec = await createProposal(token, { templateId: null, ...(picked ? { companyId: picked } : { companyName }), companySite: picked ? null : site, title: companyName ? `Proposal for ${companyName}` : "", blocks: [{ id: "p3", blockId: "custom", title: "Proposal", body: "This proposal is being built in Merlin." }], source: "manual" }, origin, nowMs, {
    ...(already ? { already: (d: State, memberId: string) => { const p = already(d, memberId); stood = !!p; return p; } } : {}),
    make: async (companyId) => {
      const pitch = pitchOf(await loadState(), me.id, companyId);
      return (_d, p) => {
        p.p3 = structuredClone(pitch ? { ...x, role: pitch } : x);
        PI.touch(p, now);
      };
    },
  });
  return { ...(await get3(token, rec.id, origin, nowMs)), ...(stood ? { opened: true as const } : {}) };
}

export type { LiveProblem };
