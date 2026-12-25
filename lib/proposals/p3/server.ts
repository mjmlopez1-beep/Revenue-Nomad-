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
import { ACCEPTED_FIXED, ProposalProblem, createProposal, deleteProposal, duplicateProposal, linkDaysOf, proposalInternals as PI, recOf, sendProposal, signLink, voidProposal } from "../store";
import { signerInCall, siteFromCall, SHARED_MAIL } from "../startCall";
import type { LiveProblem, Progress } from "../live";
import type { LinkDays, ProposalRec, SignerInfo, StoredProposal } from "../types";
import { ASK_SCHEMA, ASK_SYSTEM, BUILD_SCHEMA, BUILD_SYSTEM, EDIT_SCHEMA, EDIT_SYSTEM, OUTLINE_SCHEMA, OUTLINE_SYSTEM, aiGate, aiStateOf, ask, type AiState, type BuildOut, type EditOut, type OutlineOut } from "./ai";
import { changeGate, countChangeIn, countProposalIn, newProposalGate } from "../aiUsage";
import type { BrandView } from "../brand/types";
import { domainOf } from "./brand";
import { blocking, checkBlocks, norm, readyCheck, type ReadyItem } from "./check";
import { acceptIn, client3, legacyBlocks, legacyPricing, state3, type Step3 } from "./client";
import { p3BrandOn, p3For, p3TemplatesFor } from "./flag";
import { packLook, shown as withPicture } from "../brand/logos";
import type { KeptLook } from "../brand/types";
import { clientLook, lookNow, lookReady, newSite, siteFor, siteHeard, wear, wearing, type LookNow } from "./look";
import { cleanMoney, daysAWeek as daysSaid, figuresIn, moneyFromCall, numbersIn, scheduleLines, totals, type Money, type MoneyRow } from "./money";
import { amountIn, amountsOf } from "../reader/price";
import { editByRules } from "./rules";
import { deskLineOf, deskViewOf, type DeskView } from "../../close/desk";
import { disclosureText } from "../../close/types";
import { READY, SELLS_LINE } from "./ready";
import { offerWords, shareWords, signIn } from "./priceSay";
import { blanksOf, fillBlank, follow, putBlankBack, startBlanks, takeBlankOut, wordsOf, type PageBlank } from "./blanks";
import { PART_MOST, blanksIn, filled, numbered, otherMoney, pageText, rowsFor, slimLibrary, unnumbered } from "./tpl";
import { ANSWER_LONG, BLOCK_KINDS, BLOCK_LAYOUTS, CODE_KINDS, KIND_TITLE, SELLS_NAME, STATE_SAY, type BlockKind, type BlockLayout, type BlockStyle, type Client3, type OutlineSection, type P3, type P3Block, type P3Library, type P3Proof, type P3State, type SavedBlock, type SavedTemplate, type TplSells } from "./types";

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
  /** The Look panel (RN_P3_BRAND, ./look.ts). Absent without the switch. */
  brand?: BrandView;
  /** A page from a template: its blanks as questions, one answer for every place (blanks.ts). */
  blanks?: PageBlank[];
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
/** A new proposal's look, its logo kept once and pointed at. */
const packed = <T extends { look?: KeptLook }>(memberId: string, n: T): T => (n.look ? { ...n, look: packLook(memberId, n.look) } : n);
const shownNow = (...a: Parameters<typeof client3>) => withPicture(client3(...a));
function viewOf(seed: Awaited<ReturnType<typeof loadSeed>>, s: State, me: ReturnType<typeof PI.memberOf>, p: P, origin: string | undefined, nowMs: number, look: LookNow | null): View3 {
  const { state, steps } = state3(p, nowMs);
  const b = bank(seed, s, me.id, p.companyId, "");
  const ready = [...readyCheck(p.p3, p.signer, { ready: b.all.length }), ...(state === "draft" ? lookReady(look) : [])];
  const send = [...p.sends].reverse().find((x) => x.version === p.version) ?? null;
  const from = { name: me.name, title: PI.titleOf(s, me), email: me.email };
  return {
    proposal: recOf(p, nowMs, origin),
    p3: structuredClone(p.p3.look ? { ...p.p3, look: undefined } : p.p3),
    state,
    stateSay: STATE_SAY[state],
    steps,
    ready,
    canShare: !blocking(ready).length,
    link: send && state === "live" ? signLink(origin, send) : null,
    expiresAt: send?.expiresAt ?? null,
    views: send?.views ?? 0,
    preview: send && state !== "draft" && send.doc.p3 ? structuredClone(withPicture(send.doc.p3)) : shownNow(look ? wearing(p, look) : p, from),
    ai: aiStateOf(s, me.id, nowMs),
    bank: b.rows.map((r) => ({ ...r, why: p.p3.proof.find((x) => x.id === r.id)?.why ?? r.why })),
    gmail: sendFor(s, me.id),
    email: emailEnabled(),
    me: from,
    value: valueOf(p.p3),
    linkDays: p.linkDays ?? 30,
    archived: !!p.p3.archivedAt,
    ...(look ? { brand: look.view } : {}),
    ...(p.p3.tpl?.spots ? { blanks: blanksOf(p.p3, p.companyName || "your client") } : {}),
  };
}
export async function get3(token: string | null, id: string, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p = mine3(s, me, id);
  const draft = state3(p, nowMs).state === "draft";
  return viewOf(seed, s, me, p, origin, nowMs, await lookNow(s, me, p, nowMs, { read: draft, fixed: !draft }));
}
async function change(token: string | null, id: string, rev: unknown, origin: string | undefined, nowMs: number, fn: (p: P, s: State, now: string) => void, o: { evenIfFixed?: boolean; /** An answer to a blank keeps its own places. */ blanks?: true } = {}): Promise<View3> {
  const { seed } = await who(token);
  const now = new Date(nowMs).toISOString();
  await T.mutate((s) => {
    const me = PI.memberOf(seed, s, token);
    const p = mine3(s, me, id);
    if (rev !== undefined) PI.checkRev(p, rev);
    if (!o.evenIfFixed) open(p, nowMs);
    const was = p.p3.tpl?.spots && !o.blanks ? new Map(p.p3.blocks.map((b) => [b.id, wordsOf(b)])) : null;
    fn(p, s, now);
    if (was) follow(p.p3, was);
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
  /** The member typed that website themselves; false when it was filled in from the call. */
  siteTyped?: unknown;
  agree?: unknown;
  /** Skip Merlin: the labelled manual outline. */
  manual?: unknown;
}
const KINDS = ["call", "notes", "bullets", "granola", "file"] as const;
const FROM: Record<(typeof KINDS)[number], string> = { call: "Your call", notes: "Your notes", bullets: "Your bullets", granola: "Your Granola call", file: "Your file" };

/** Intake to a short outline, saved as a draft. Merlin when it is on and the member said yes; else the labelled manual outline. */
export async function start3(token: string | null, a: StartArgs, origin?: string, nowMs = Date.now(), progress?: Progress): Promise<View3> {
  const { seed, s, me } = await who(token);
  PI.buildGate(s, me.id, nowMs, origin);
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
      out = await ask<OutlineOut>(me.id, OUTLINE_SYSTEM, JSON.stringify({ writer: { name: me.name, title: PI.titleOf(s, me) }, company: { name: line(a.companyName, 120) || kitFacts?.name || "", facts: kitFacts?.facts ?? {} }, source: FROM[kind], material: call }), OUTLINE_SCHEMA, nowMs, { maxTokens: 4000 });
      progress?.step("outline", "Outline written", "done");
    } catch (e) {
      if ((e as { status?: number }).status === 499) throw e;
      why = "Merlin didn't answer, so this is a manual outline.";
      out = null;
    }
  }
  const companyName = line(a.companyName, 120) || line(out?.company, 120);
  const picked = typeof a.companyId === "string" && a.companyId ? a.companyId : null;
  if (!picked && !companyName) throw new ProposalProblem("Which company is this for? Pick the deal, or type the company's name.");
  const sName = line(out?.signer.name, 100) || ruled.name || "";
  const sEmailRaw = [out?.signer.email?.trim().toLowerCase(), ruled.email].find((e) => !!e && EMAIL.test(e) && call.toLowerCase().includes(e)) ?? "";
  const sTitle = line(out?.signer.title, 80) || (sName === ruled.name ? ruled.title ?? "" : "");
  const found = p3BrandOn() ? (a.siteTyped === false ? null : domainOf(a.site)) ?? siteHeard(call, me, sEmailRaw || undefined, companyName) ?? domainOf(a.site) : domainOf(a.site) ?? siteFromCall(call, me, sEmailRaw || undefined) ?? (sEmailRaw && !SHARED_MAIL.test(sEmailRaw.split("@")[1]) ? sEmailRaw.split("@")[1] : null);
  // With the new look the website is read once the client is known, below: Merlin may have theirs on file.
  const early = p3BrandOn() ? null : clientLook(found, nowMs);
  const rec = await createProposal(
    token,
    {
      templateId: null,
      ...(picked ? { companyId: picked } : { companyName }),
      companySite: picked ? null : found,
      title: line(out?.title, 140) || (companyName ? `Proposal for ${companyName}` : ""),
      blocks: [{ id: "p3", blockId: "custom", title: "Proposal", body: "This proposal is being built in Merlin." }],
      ...(sName && sEmailRaw ? { signer: { name: sName, email: sEmailRaw, ...(sTitle ? { title: sTitle } : {}) } } : {}),
      source: out ? "claude" : "manual",
    },
    origin,
    nowMs,
  );
  const s1 = await loadState();
  const stored = (s1.proposals ?? []).find((p) => p.id === rec.id)!;
  // A website the call does not name was typed by the member, so it is taken at their word.
  const byHand = !!domainOf(a.site) && (a.siteTyped === undefined ? !call.toLowerCase().includes(domainOf(a.site)!) : a.siteTyped === true);
  const { site, filed } = byHand ? { site: found, filed: false } : await siteFor(token, rec.company, found);
  const brandJob = early ?? clientLook(site, nowMs, stored.companyName, byHand || filed);
  const b = bank(seed, s1, me.id, stored.companyId, call);
  const bs = bankSources(b.all);
  const callN = norm(call);
  const said = (label: string) => norm(label).split(" ").filter((w) => w.length > 3).every((w) => callN.includes(w));
  const ruleMoney = moneyFromCall(call);
  const opts = out ? optionsFrom(out.options) : [];
  const rows = out ? rowsFrom(out.money_rows, allowed, null, new Set(), said, opts) : ruleMoney.rows;
  const money: Money = cleanMoney({ options: opts, rows: rows.length ? rows : ruleMoney.rows, termMonths: (out && out.term_months > 0 && allowed.has(out.term_months) ? out.term_months : null) ?? ruleMoney.termMonths, noticeDays: (out && out.notice_days > 0 && allowed.has(out.notice_days) ? out.notice_days : null) ?? ruleMoney.noticeDays });
  // cleanMoney marks changed figures "member": these came from the call, so their sources are put back.
  for (const r of money.rows) r.source = [...rows, ...ruleMoney.rows].find((q) => q.id === r.id)?.source ?? r.source;
  const quotes = (out?.quotes ?? []).filter((q) => q.text.trim().length >= 12 && callN.includes(norm(q.text))).slice(0, 14).map((q) => ({ at: line(q.at, 12), who: line(q.who, 60), text: line(q.text, 300) }));
  const kinds = out ? out.sections.filter((x) => (BLOCK_KINDS as readonly string[]).includes(x.kind) && !CODE_KINDS.includes(x.kind as BlockKind)).slice(0, 12) : [];
  const x: P3 = {
    v: 3,
    stage: "outline",
    by: out ? "merlin" : "manual",
    ...(out ? {} : { manualWhy: why || "Merlin isn't available, so this is a manual outline." }),
    role: line(out?.role, 60) || pitchOf(s1, me.id, stored.companyId) || PI.titleOf(s, me) || "Engagement",
    outline: kinds.length ? kinds.map((k) => sec(k.kind as BlockKind, k.title, k.line)) : DEFAULT_SECTIONS.map((k) => sec(k, undefined, out ? "" : "Yours to write.")),
    log: [],
    money,
    start: line(out?.start, 60) || null,
    daysAWeek: (out?.days_a_week && allowed.has(numbersIn(out.days_a_week)[0]?.value) ? line(out.days_a_week, 40) : null) ?? daysSaid(call),
    blocks: [],
    proof: b.picks,
    quotes,
    src: { figures: [...new Set([...callFigures, ...bs.figures])].slice(0, 2000), lines: [...quotes.map((q) => norm(q.text)), ...bs.lines].slice(0, 200), used: [FROM[kind], ...(b.picks.length ? [`${b.picks.length} ${b.picks.length === 1 ? "case" : "cases"} from your Evidence Bank`] : []), ...(stored.companyId ? ["Company facts"] : []), "Your profile"], from: line(a.label, 80) || FROM[kind] },
    flags: [],
    removed: [],
    ...packed(me.id, await brandJob),
    site,
    marks: {},
    audit: [],
  };
  withCodeSections(x);
  for (const o of x.outline) log(x, now, `Section created: ${o.title}`);
  log(x, now, x.money.rows.length ? `Pricing: ${x.money.rows.length} ${x.money.rows.length === 1 ? "row" : "rows"} from ${FROM[kind].toLowerCase()}${x.money.rows.some((r) => r.amount === null) ? ", some to confirm" : ""}` : "Pricing: no fee was stated, so it is to confirm");
  if (x.proof.length) log(x, now, `Proof added: ${x.proof.length} ${x.proof.length === 1 ? "case study" : "case studies"}`);
  if (sName) log(x, now, `Signer: ${sName}${sEmailRaw ? "" : ", email to confirm"}`);
  if (x.brand?.source === "site") log(x, now, `Brand read from ${x.brand.domain}`);
  audit(x, now, "created", `${out ? "Outline drafted by Merlin" : "Manual outline"} from ${FROM[kind].toLowerCase()}`);
  await T.mutate((d) => {
    // Merlin wrote its outline: one new proposal, counted once (writing its page later doesn't count again).
    if (out) countProposalIn(d, me.id, rec.id, nowMs);
    const p = (d.proposals ?? []).find((y) => y.id === rec.id && y.memberId === me.id);
    if (!p) return;
    p.p3 = x;
    syncBank(d, p as P);
    if (sName && !p.signer) p.signer = { name: sName, email: "", ...(sTitle ? { title: sTitle } : {}) };
    PI.touch(p, now);
  });
  progress?.step("ready", "Outline ready");
  return get3(token, rec.id, origin, nowMs);
}

/** A correction typed in the chat box. Merlin when on (with the member's OK), else a few plain commands by rules. */
export async function edit3(token: string | null, id: string, a: { instruction?: unknown; rev?: unknown; agree?: unknown }, origin?: string, nowMs = Date.now()): Promise<View3 & { said: string }> {
  const { s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  const ins = text(a.instruction, 600);
  if (ins.length < 3) throw new ProposalProblem("Type what to change, like \"remove the timeline\" or \"add an add-on\".");
  const typed = new Set(figuresIn(ins));
  let next: { outline: OutlineSection[]; money: Money; role: string; start: string | null; daysAWeek: string | null; changes: string[] } | null = null;
  let said = "";
  const ai = aiStateOf(s, me.id, nowMs);
  if (ai === "on" || (ai === "consent" && a.agree === true)) {
    const capped = changeGate(s, me.id, id);
    if (capped) throw new ProposalProblem(capped, 429);
    await aiGate(token, s, me.id, a.agree, nowMs);
    const x = p0.p3;
    const out = await ask<EditOut>(me.id, EDIT_SYSTEM, JSON.stringify({ outline: { role: x.role, start: x.start ?? "", days_a_week: x.daysAWeek ?? "", term_months: x.money.termMonths ?? 0, notice_days: x.money.noticeDays ?? 0, sections: x.outline.filter((o) => !CODE_KINDS.includes(o.kind)).map((o) => ({ kind: o.kind, title: o.title, line: o.line })), options: (x.money.options ?? []).map((o) => ({ name: o.name, about: o.about ?? "" })), money_rows: x.money.rows.map((r) => ({ label: r.label, amount: r.amount ?? 0, cadence: r.cadence, from_month: r.fromMonth ?? 0, to_month: r.toMonth ?? 0, optional: !!r.optional, default_on: !!r.defaultOn, credit: !!r.credit, said_at: "", option: x.money.options?.find((o) => o.id === r.option)?.name ?? "" })) }, request: ins }), EDIT_SCHEMA, nowMs, { maxTokens: 4000 }).catch((e) => {
      if ((e as { status?: number }).status && [402, 403, 428].includes((e as { status: number }).status)) throw e;
      return null;
    });
    if (out) {
      await T.mutate((d) => void countChangeIn(d, me.id, id, nowMs));
      const allowed = new Set([...x.src.figures, ...x.money.rows.flatMap((r) => (r.amount ? [r.amount] : []))]);
      const term = out.term_months > 0 && (out.term_months === x.money.termMonths || typed.has(out.term_months) || allowed.has(out.term_months)) ? out.term_months : x.money.termMonths;
      const notice = out.notice_days > 0 && (out.notice_days === x.money.noticeDays || typed.has(out.notice_days) || allowed.has(out.notice_days)) ? out.notice_days : x.money.noticeDays;
      const made = optionsFrom(out.options, x.money.options);
      const opts = made.length ? made : x.money.options ?? [];
      next = {
        outline: out.sections.filter((k) => (BLOCK_KINDS as readonly string[]).includes(k.kind) && !CODE_KINDS.includes(k.kind as BlockKind)).slice(0, 12).map((k) => ({ ...(x.outline.find((o) => o.kind === k.kind && norm(o.title) === norm(k.title)) ?? sec(k.kind as BlockKind, k.title)), title: line(k.title, 60) || KIND_TITLE[k.kind as BlockKind], line: line(k.line, 200) })),
        money: cleanMoney({ rows: rowsFrom(out.money_rows, allowed, x.money, typed, (l) => norm(l).split(" ").filter((w) => w.length > 3).some((w) => norm(ins).includes(w)), opts), termMonths: term, noticeDays: notice, options: opts }, x.money),
        role: line(out.role, 60) || x.role,
        start: line(out.start, 60) || x.start,
        daysAWeek: line(out.days_a_week, 40) || x.daysAWeek,
        changes: out.changes.map((c) => line(c, 160)).filter(Boolean).slice(0, 8),
      };
      if (!next.changes.length) next.changes = ["Outline updated"];
    } else said = "Merlin didn't answer, so Merlin tried it by its own rules. ";
  }
  if (!next) {
    const r = editByRules({ outline: p0.p3.outline, money: p0.p3.money, start: p0.p3.start }, ins);
    if (!r) return { ...(await get3(token, id, origin, nowMs)), said: `${said}Merlin is off, so it understands only plain requests here: "remove the timeline", "add an add-on Board reporting $4,000 a month", "term 6 months", "start January 11". Or edit the outline by hand.` };
    next = { outline: r.outline, money: r.money, role: p0.p3.role, start: r.start, daysAWeek: p0.p3.daysAWeek, changes: r.changes };
  }
  const n = next;
  const v = await change(token, id, a.rev, origin, nowMs, (p, _s, now) => {
    const x = p.p3;
    x.outline = n.outline;
    x.money = n.money;
    x.role = n.role;
    x.start = n.start;
    x.daysAWeek = n.daysAWeek;
    x.src.figures = [...new Set([...x.src.figures, ...typed])];
    x.src.lines.push(norm(ins));
    withCodeSections(x);
    if (x.stage === "page") syncBlocks(x);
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
/** After the outline changed with the page already built: blocks follow the sections (kept where they exist, added where new, dropped where removed). */
function syncBlocks(x: P3, standing: Record<string, string> = {}): void {
  const used = new Set<string>();
  x.blocks = x.outline.flatMap((o) => {
    const was = x.blocks.find((b) => b.kind === o.kind && !used.has(b.id) && (o.kind !== "custom" || norm(b.title) === norm(o.title)));
    if (was) used.add(was.id);
    if (CODE_KINDS.includes(o.kind)) return codeBlock(x, o, was) ?? [];
    return [was ? { ...was, title: o.title } : { id: rid("b"), kind: o.kind, title: o.title, heading: "", body: o.kind === "terms" ? termsBody(x, standing) : "" }];
  });
}
const standingOf = (s: State, memberId: string, notId: string): Record<string, string> => {
  const last = [...(s.proposals ?? [])].filter((p) => p.memberId === memberId && p.id !== notId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return last ? Object.fromEntries(["billing.dueDays", "terms.governingLaw", "provider.about"].flatMap((k) => (last.fields[k] ? [[k, last.fields[k]]] : []))) : {};
};

/** The outline becomes the block page. With Merlin: streamed, then checked. Manual: the sections as empty blocks to write (never sendable with blanks). */
export async function build3(token: string | null, id: string, a: { text?: unknown; rev?: unknown; agree?: unknown }, origin?: string, nowMs = Date.now(), progress?: Progress): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  const x0 = p0.p3;
  const call = text(a.text, MAX_TRANSCRIPT);
  const standing = standingOf(s, me.id, id);
  let out: BuildOut | null = null;
  let failed = "";
  if (x0.by === "merlin") {
    const ai = aiStateOf(s, me.id, nowMs);
    if (ai === "on" || ai === "consent") {
      await aiGate(token, s, me.id, a.agree, nowMs);
      progress?.step("write", "Merlin is writing the page", "active");
      const cases = bank(seed, s, me.id, p0.companyId, "").all.filter((c) => x0.proof.some((q) => q.id === c.id));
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
        progress?.step("write", "Page written", "done");
      } catch (e) {
        if ([499, 402, 403, 428].includes((e as { status?: number }).status ?? 0)) throw e;
        failed = "Merlin didn't finish, so the sections are yours to write.";
      }
    } else failed = "Merlin isn't available right now, so the sections are yours to write.";
  }
  progress?.step("check", "Checking every figure and quote against your sources", "active");
  const o = out;
  const v = await change(token, id, a.rev, origin, nowMs, (p, _s, now) => {
    const x = p.p3;
    const used = new Set<number>();
    x.blocks = x.outline.flatMap((sct): P3Block[] => {
      if (CODE_KINDS.includes(sct.kind)) return [codeBlock(x, sct)].flatMap((b) => b ?? []);
      if (sct.kind === "terms") return [{ id: rid("b"), kind: "terms", title: sct.title, heading: "Terms", body: termsBody(x, standing) }];
      const i = o ? o.blocks.findIndex((b, j) => !used.has(j) && b.block_id === sct.kind) : -1;
      if (i >= 0) used.add(i);
      const w = i >= 0 ? o!.blocks[i] : null;
      const about = sct.kind === "operator" && !w?.body.trim() ? standing["provider.about"] ?? "" : "";
      return [{ id: rid("b"), kind: sct.kind, title: sct.title, heading: w ? text(w.heading, 200) : sct.kind === "cover" ? p.title : "", body: w ? text(w.body, 6000) : about, ...(w?.quotes.length ? { quotes: w.quotes.slice(0, 3).map((q) => ({ text: line(q.text, 300), who: line(q.who, 60) })) } : {}) }];
    });
    const c = checkBlocks(x.blocks, x.src, x.money, call ? [norm(call)] : []);
    x.blocks = c.blocks;
    x.flags = c.flags;
    x.removed = c.removed.slice(0, 40);
    x.stage = "page";
    // The record of what was served: the cases given to Merlin for this page, each with its version.
    x.served = { given: o ? versionsOf(_s, p.memberId, x.proof.map((q) => q.id)) : [], shown: x.served?.shown ?? [] };
    if (failed) (x.by = "manual"), (x.manualWhy = failed);
    log(x, now, o ? `Page built: ${x.blocks.length} blocks` : `Page laid out: ${x.blocks.length} blocks, yours to write`);
    if (c.flags.length) log(x, now, `To confirm: ${c.flags.length} ${c.flags.length === 1 ? "figure" : "figures"} Merlin couldn't find in your sources`);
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
  /** A fee row whose dollars have the same figure as the member's pounds, euros or francs, and they say it is right. */
  dollars?: unknown;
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
  /**
   * A page from a template: { group, say } puts one answer in every place of that question, { group, out: true } takes the sentences with it
   * out, and { back: true } puts back what was taken out last. Comes alone.
   */
  blanks?: unknown;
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
const NO_BLANK = "That question is answered already. Reload the page.";
async function answerBlank(token: string | null, id: string, a: Patch3, origin: string | undefined, nowMs: number): Promise<View3> {
  const r = (a.blanks && typeof a.blanks === "object" ? a.blanks : {}) as Record<string, unknown>;
  const group = Number(r.group);
  const say = line(r.say, ANSWER_LONG + 1).replace(/\u2014/g, ", ").replace(/[\uE000-\uF8FF]/g, "").trim();
  if (r.back !== true && !Number.isInteger(group)) throw new ProposalProblem(NO_BLANK, 409);
  if (r.back !== true && r.out !== true) {
    if (!/[\p{L}\p{N}]/u.test(say)) throw new ProposalProblem("Type what goes there first.");
    if (say.length > ANSWER_LONG) throw new ProposalProblem(`An answer holds ${ANSWER_LONG} letters. Say it shorter.`);
    if (/[[\]*]/.test(say)) throw new ProposalProblem("Type it without brackets or stars.");
  }
  return change(token, id, a.rev, origin, nowMs, (p, _s, now) => {
    const x = p.p3;
    if (r.back === true) {
      if (!putBlankBack(x)) throw new ProposalProblem("The page was changed since, so those lines can't come back.", 409);
      return log(x, now, "Lines put back");
    }
    if (r.out === true) {
      if (!takeBlankOut(x, group)) throw new ProposalProblem(NO_BLANK, 409);
      return log(x, now, "Lines with a blank taken out");
    }
    if (!fillBlank(x, group, say)) throw new ProposalProblem(NO_BLANK, 409);
    if (x.tpl) delete x.tpl.last;
    x.src.figures = [...new Set([...x.src.figures, ...figuresIn(say)])];
    log(x, now, "A blank filled in");
  }, { blanks: true });
}
export async function patch3(token: string | null, id: string, a: Patch3, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  open(p0, nowMs);
  const look = a.site !== undefined ? await clientLook(domainOf(a.site), nowMs, p0.companyName, true) : null;
  const brand = look?.brand;
  if (a.site !== undefined && !domainOf(a.site)) throw new ProposalProblem("Type the client's website, like larkfield.com.");
  const cases = a.proof !== undefined ? bank(seed, s, me.id, p0.companyId, "") : null;
  if (a.blanks !== undefined) return answerBlank(token, id, a, origin, nowMs);
  const standing = standingOf(s, me.id, id);
  return change(token, id, a.rev, origin, nowMs, (p, _s, now) => {
    const x = p.p3;
    const typed = (t: string) => {
      x.src.figures = [...new Set([...x.src.figures, ...figuresIn(t)])];
      if (norm(t)) x.src.lines.push(norm(t));
      if (x.src.lines.length > 400) x.src.lines.splice(0, x.src.lines.length - 400);
    };
    if (a.title !== undefined) p.title = line(a.title, 160) || p.title;
    if (a.role !== undefined) x.role = line(a.role, 60) || x.role;
    if (a.linkDays !== undefined) p.linkDays = linkDaysOf(a.linkDays) as LinkDays;
    if (a.signer !== undefined) {
      const r = (a.signer && typeof a.signer === "object" ? a.signer : {}) as Record<string, unknown>;
      const email = line(r.email, 200).toLowerCase();
      if (email && !EMAIL.test(email)) throw new ProposalProblem(`"${email}" isn't an email address.`);
      if (email && email === me.email.toLowerCase()) throw new ProposalProblem("That's your own email. Put in the person who signs for the client.");
      p.signer = { name: line(r.name, 100), email, ...(line(r.title, 80) ? { title: line(r.title, 80) } : {}) } as SignerInfo;
      log(x, now, `Signer: ${p.signer.name || "to confirm"}${email ? "" : ", email to confirm"}`);
    }
    if (a.start !== undefined) (x.start = line(a.start, 60) || null), log(x, now, `Start date: ${x.start ?? "to confirm"}`);
    if (a.daysAWeek !== undefined) x.daysAWeek = line(a.daysAWeek, 40) || null;
    if (a.money !== undefined) {
      const was = x.money;
      x.money = cleanMoney(a.money, was);
      const amounts = x.money.rows.flatMap((r) => (r.amount ? [r.amount] : []));
      x.src.figures = [...new Set([...x.src.figures, ...amounts])];
      log(x, now, `Pricing updated: ${x.money.rows.length} ${x.money.rows.length === 1 ? "row" : "rows"}${x.money.termMonths ? `, ${x.money.termMonths} month term` : ""}`);
      audit(x, now, "pricing", scheduleLines(x.money).join(". "));
    }
    if (typeof a.dollars === "string" && x.tpl?.asks && x.money.rows.some((r) => r.id === a.dollars && r.amount)) delete x.tpl.asks.rows[a.dollars];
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
    if (a.outline !== undefined) {
      const list = (Array.isArray(a.outline) ? a.outline : []).slice(0, 16);
      const was = x.outline;
      x.outline = list.flatMap((r) => {
        const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        const old = was.find((w) => w.id === o.id);
        const kind = old?.kind ?? ((BLOCK_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as BlockKind) : "custom");
        typed(`${String(o.title ?? "")} ${String(o.line ?? "")}`);
        return [{ id: old?.id ?? rid("s"), kind, title: line(o.title, 60) || old?.title || KIND_TITLE[kind], line: line(o.line, 200) }];
      });
      for (const w of was) if (!x.outline.some((o) => o.id === w.id) && !CODE_KINDS.includes(w.kind) && w.kind !== "terms") log(x, now, `Section removed: ${w.title}`);
      for (const o of x.outline) if (!was.some((w) => w.id === o.id)) log(x, now, `Section created: ${o.title}`);
    }
    if (a.outline !== undefined || a.proof !== undefined || a.money !== undefined) {
      withCodeSections(x);
      if (x.stage === "page") syncBlocks(x, standing);
    }
    if (a.block !== undefined) {
      const r = (a.block && typeof a.block === "object" ? a.block : {}) as Record<string, unknown>;
      const b = x.blocks.find((q) => q.id === r.id);
      if (!b) throw new ProposalProblem("That block isn't there anymore. Reload the page.", 409);
      if (r.title !== undefined) b.title = line(r.title, 60) || b.title;
      if (r.heading !== undefined) (b.heading = text(r.heading, 200)), typed(b.heading);
      // A contract kept in a template runs long: a page started from one holds all of it.
      if (r.body !== undefined) (b.body = text(r.body, x.tpl ? PART_MOST : 6000)), typed(b.body);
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
      x.flags = x.flags.filter((f) => f.block !== b.id || `${b.heading}\n${b.body}`.includes("[to confirm]"));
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
      x.blocks = [...x.blocks].sort((m, n) => (ids.indexOf(m.id) < 0 ? 999 : ids.indexOf(m.id)) - (ids.indexOf(n.id) < 0 ? 999 : ids.indexOf(n.id)));
      x.outline = x.blocks.flatMap((b) => x.outline.find((o) => o.kind === b.kind && (o.kind !== "custom" || norm(o.title) === norm(b.title))) ?? []).filter((o, i, all) => all.indexOf(o) === i);
    }
    if (a.addBlock !== undefined && x.stage === "page") {
      // A blank block, a clone, or a deleted block put back: after the block named (else before Investment), with any words given.
      const r = (a.addBlock && typeof a.addBlock === "object" ? a.addBlock : {}) as Record<string, unknown>;
      let title = line(r.title, 60) || "New section";
      while (x.blocks.some((q) => q.kind === "custom" && norm(q.title) === norm(title))) title = `${title.slice(0, 52)} (copy)`;
      const after = x.blocks.findIndex((q) => q.id === r.after);
      const at = after >= 0 ? after + 1 : Math.max(0, x.blocks.findIndex((q) => q.kind === "investment"));
      const nb: P3Block = { id: rid("b"), kind: "custom", title, heading: text(r.heading, 200), body: text(r.body, 6000), ...(cleanLayout(r.layout) ? { layout: cleanLayout(r.layout) } : {}), ...(cleanStyle(r.style) ? { style: cleanStyle(r.style) } : {}) };
      typed(`${nb.heading} ${nb.body}`);
      x.blocks.splice(at, 0, nb);
      // A copy of a block, or one put back: its blanks belong to the same questions.
      if (x.tpl?.spots && typeof r.like === "string") {
        const [now1, one] = [wordsOf(nb), x.blocks.find((q) => q.id === r.like)];
        const alike = !!one && wordsOf(one) === now1;
        const places = (x.tpl.spots[r.like] ?? []).filter(([p1, len]) => alike || blanksIn(now1.slice(p1, p1 + len))[0]?.length === len);
        if (places.length) x.tpl.spots = { ...x.tpl.spots, [nb.id]: places.map(([p1, len, g]) => [p1, len, g]) };
      }
      x.outline = x.blocks.map((q) => x.outline.find((o) => o.kind === q.kind && (o.kind !== "custom" || norm(o.title) === norm(q.title))) ?? sec(q.kind, q.title, ""));
      log(x, now, `Section created: ${title}`);
    }
    if (a.removeBlock !== undefined) {
      const b = x.blocks.find((q) => q.id === a.removeBlock);
      if (b && (b.kind === "investment" || b.kind === "accept")) throw new ProposalProblem(`${b.title} stays: it is how the client sees the fees and accepts.`);
      if (b) {
        x.blocks = x.blocks.filter((q) => q !== b);
        const o = x.outline.find((q) => q.kind === b.kind && (q.kind !== "custom" || norm(q.title) === norm(b.title)));
        if (o) x.outline = x.outline.filter((q) => q !== o);
        if (b.kind === "proof") (x.proof = []), (x.proofOff = true);
        log(x, now, `Section removed: ${b.title}`);
      }
    }
    if (look && brand) newSite(x, p.memberId, look), log(x, now, brand.source === "site" ? `Brand read from ${brand.domain}` : `Couldn't read a look from ${brand.domain}, so the page uses Merlin's neutral`);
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
    const c = checkBlocks([{ ...b, heading: text(out.heading, 200), body: text(out.body, 6000) }], x.src, x.money);
    Object.assign(b, c.blocks[0]);
    x.flags = [...x.flags.filter((f) => f.block !== b.id), ...c.flags.map((f, i) => ({ ...f, id: `${b.id}-${i}` }))];
    x.removed = [...x.removed, ...c.removed].slice(-40);
    log(x, now, `Merlin rewrote ${b.title}${c.flags.length ? `, ${c.flags.length} to confirm` : ""}`);
  });
}

/* ---------- share, states, amendments ---------- */

/** Said when the client's look came in between the last time the page was shown and "Share". */
const LOOK_CHANGED = "The page's look just changed. Look it over, then share it.";
/** The ready check, then a live link. Nothing is emailed: the link is shown to the member, who shares it. */
export async function publish3(token: string | null, id: string, a: { linkDays?: unknown; rev?: unknown; look?: unknown; who?: { ip: string; ua: string } }, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  const p0 = mine3(s, me, id);
  if (p0.p3.accepted) throw new ProposalProblem(ACCEPTED_FIXED, 409);
  if (state3(p0, nowMs).state === "live") return get3(token, id, origin, nowMs);
  const open0 = blocking(readyCheck(p0.p3, p0.signer, { ready: 0 }));
  if (open0.length) throw new ProposalProblem(`${NOT_READY} Settle ${open0.length === 1 ? "this" : "these"} first: ${open0.slice(0, 5).map((r) => r.label).join("; ")}${open0.length > 5 ? `; and ${open0.length - 5} more` : ""}.`, 409);
  const now = new Date(nowMs).toISOString();
  // What goes out is what was last shown: nothing new is read here, and a look that came in since is shown first.
  const look = await lookNow(s, me, p0, nowMs);
  if (look && typeof a.look === "string" && a.look !== look.view.mark) throw new ProposalProblem(LOOK_CHANGED, 409);
  await T.mutate((d) => {
    const p = mine3(d, PI.memberOf(seed, d, token), id);
    if (a.rev !== undefined) PI.checkRev(p, a.rev);
    const x = p.p3;
    wear(x, p.memberId, look);
    // The existing send reads these: the page as plain sections, the same money as options and add-ons, the fee and term.
    const c = client3(p, { name: me.name, title: PI.titleOf(d, me), email: me.email });
    p.blocks = legacyBlocks(c).map((b, i) => ({ id: x.blocks[i]?.id ?? `b${i}`, blockId: b.kind === "terms" || b.kind === "investment" || b.kind === "cover" ? b.kind! : "custom", title: b.title, body: plainOf(b.text) }));
    p.pricing = legacyPricing(x.money, x.role);
    const t = totals(x.money);
    if (t.firstMonth) p.fields["pricing.monthlyFee"] = `$${t.firstMonth.toLocaleString("en-US")}`;
    if (t.termMonths) p.fields["term.initialMonths"] = String(t.termMonths);
    p.memberSign = "after";
    PI.touch(p, now);
  });
  await sendProposal(token, id, { memberSign: "after", linkDays: a.linkDays, quiet: true, ...(a.who ? { who: a.who } : {}) }, origin, nowMs);
  await T.mutate((d) => {
    const p = mine3(d, PI.memberOf(seed, d, token), id);
    p.p3.served = { given: p.p3.served?.given ?? [], shown: versionsOf(d, p.memberId, p.p3.proof.map((q) => q.id)) };
    log(p.p3, now, "Live: the link is ready to share");
    audit(p.p3, now, "live", `Version ${p.version} went live. Nothing was emailed.`);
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
  const look = to === "accepted" && st === "draft" ? await lookNow(s, me, p0, nowMs) : null;
  if (to === "draft") {
    if (p0.p3.accepted) throw new ProposalProblem(ACCEPTED_FIXED, 409);
    if (st === "live") await voidProposal(token, id, origin, nowMs);
    return change(token, id, undefined, origin, nowMs, (p, _s, now) => {
      if (p.p3.marks.hand?.state === "declined") delete p.p3.marks.hand;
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
        wear(x, p.memberId, look);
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
  const rec = await createProposal(token, { templateId: null, ...(p0.companyPub ? { companyId: p0.companyPub } : { companyName: p0.companyName }), title: `${p0.title} (amendment)`, blocks: [{ id: "p3", blockId: "custom", title: "Amendment", body: "This amendment is being built in Merlin." }], ...(p0.signer?.email ? { signer: p0.signer } : {}), source: "manual" }, origin, nowMs);
  await T.mutate((d) => {
    const old = (d.proposals ?? []).find((p) => p.id === id && p.memberId === me.id);
    const p = (d.proposals ?? []).find((q) => q.id === rec.id && q.memberId === me.id);
    if (!old?.p3 || !p) return;
    const { accepted, contract, amendedBy, ...rest } = structuredClone(old.p3);
    void contract, void amendedBy;
    p.p3 = { ...rest, marks: {}, log: [{ at: now, text: `Amendment started from the proposal accepted ${accepted!.at.slice(0, 10)}` }], audit: [{ at: now, kind: "amendment", note: `Amends ${old.title}, accepted ${accepted!.at}` }], amends: { id: old.id, title: old.title, acceptedAt: accepted!.at } };
    if (old.signer && !p.signer) p.signer = { ...old.signer };
    old.p3.amendedBy = { id: p.id, at: now };
    old.p3.audit.push({ at: now, kind: "amendment", note: `Amendment started: ${p.title}. This accepted version is unchanged.` });
  });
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
export async function peek3(token: string | null, raw: unknown): Promise<{ signer: { name?: string; title?: string; email?: string }; site: string | null; fees: string[]; days: string | null }> {
  const { me } = await who(token);
  const call = text(raw, MAX_TRANSCRIPT);
  const signer = signerInCall(call, me);
  return { signer, site: p3BrandOn() ? siteHeard(call, me, signer.email, "") : siteFromCall(call, me, signer.email), fees: scheduleLines(moneyFromCall(call)).slice(0, 6), days: daysSaid(call) };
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
export async function list3(token: string | null, nowMs = Date.now()): Promise<{ rows: Row3[]; library: P3Library; /** Templates from a proposal that won are on for this member. */ templates?: true }> {
  const { s, me } = await who(token);
  const rows = (s.proposals ?? []).filter((p): p is P => p.memberId === me.id && !!p.p3).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((p) => {
    const st = state3(p, nowMs).state;
    const send = [...p.sends].reverse().find((q) => q.version === p.version) ?? p.sends[p.sends.length - 1];
    return { id: p.id, title: p.title, client: p.companyName, state: st, say: STATE_SAY[st], stage: p.p3.stage, value: valueOf(p.p3), views: send?.views ?? 0, lastViewed: send?.viewedAt ?? null, updatedAt: p.updatedAt, archived: !!p.p3.archivedAt, canDelete: !PI.isSigned(p) && !p.p3.accepted && st !== "live", desk: p.sends.length ? deskLineOf(s.close?.items?.[p.id], { done: doneOf(p), nowMs }) : null };
  });
  return { rows, library: slimLibrary(libOf(s, me.id), p3TemplatesFor(me.email)), ...(p3TemplatesFor(me.email) ? { templates: true as const } : {}) };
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
  const now = new Date(nowMs).toISOString();
  await T.mutate((d) => {
    const p = (d.proposals ?? []).find((q) => q.id === rec.id && q.memberId === me.id);
    if (!p?.p3) return;
    const { accepted, contract, amends, amendedBy, served, archivedAt, caseDraft, ...rest } = p.p3;
    void accepted, void contract, void amends, void amendedBy, void served, void archivedAt, void caseDraft;
    p.p3 = { ...rest, marks: {}, log: [{ at: now, text: "Duplicated from an earlier proposal" }], audit: [{ at: now, kind: "created", note: `Duplicated from ${id}` }] };
    syncBank(d, p as P);
  });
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
/** The library as the member's app gets it. Their firm's look (`own`) is the Look panel's (./look.ts). */
const shown = (l: P3Library): P3Library => structuredClone({ blocks: l.blocks, templates: l.templates });
const libOf = (s: State, memberId: string): P3Library => shown(s.p3lib?.[memberId] ?? { blocks: [], templates: [] });
async function lib(token: string | null, nowMs: number, fn: (l: P3Library, s: State, memberId: string, now: string) => void): Promise<P3Library> {
  const { seed } = await who(token);
  const now = new Date(nowMs).toISOString();
  return T.mutate((s) => {
    const me = PI.memberOf(seed, s, token);
    const l = ((s.p3lib ??= {})[me.id] ??= { blocks: [], templates: [] });
    fn(l, s, me.id, now);
    return slimLibrary(shown(l), p3TemplatesFor(me.email));
  });
}
export async function library3(token: string | null): Promise<P3Library> {
  const { s, me } = await who(token);
  return slimLibrary(libOf(s, me.id), p3TemplatesFor(me.email));
}
/**
 * The page a template makes, for the member's own eyes: the client page's own code draws it from this, with "your next
 * client" where a name goes. Nothing is saved.
 */
function pageOf(seed: Awaited<ReturnType<typeof loadSeed>>, s: State, me: ReturnType<typeof PI.memberOf>, t: SavedTemplate): Client3 {
  const x: P3 = { v: 3, stage: "page", by: "manual", role: PI.titleOf(s, me) || "Engagement", outline: [], log: [], money: cleanMoney({ rows: [], termMonths: null, noticeDays: null }), start: null, daysAWeek: null, blocks: [], proof: [], quotes: [], src: { figures: [], lines: [], used: [], from: "" }, flags: [], removed: [], brand: null, site: null, marks: {}, audit: [] };
  startFrom(x, t, { client: "your next client", contact: "", about: "", picks: bank(seed, s, me.id, null, "").picks });
  return client3({ companyName: "Your next client", fields: { "provider.company": t.firm ?? "" }, p3: x }, { name: me.name, title: PI.titleOf(s, me) });
}
/** For fromFile.ts: the same way in, ids, lines, and the page a template makes. */
export const p3Internals = { who, rid, line, pageOf, bank, mine3, open, change, log };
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
  return patch3(token, id, { rev: a.rev, addBlock: { title: b.title, heading: b.heading, body: b.body, layout: b.layout ?? layoutOfKind(b.kind), style: b.style, after: a.after } }, origin, nowMs);
}

/** The seat the member is pitching at this company, from their latest deal there (its pitch, in their words), for the cover's eyebrow. */
function pitchOf(s: State, memberId: string, companyId: string | null | undefined): string {
  if (!companyId) return "";
  const deal = [...(s.pipeline?.[memberId]?.entries ?? [])].filter((e) => e.companyId === companyId && !!e.pitch?.trim()).sort((x, y) => (y.updatedAt ?? "").localeCompare(x.updatedAt ?? ""))[0];
  return deal ? line(deal.pitch, 60) : "";
}

/**
 * A page from a template that holds words (RN_P3_TEMPLATES): the member's own, with this client's name in them, what they
 * usually charge, and the cases that fit. The parts written new each time are empty and wait for them.
 */
function startFrom(x: P3, t: SavedTemplate, o: { client: string; contact: string; about: string; picks: P3Proof[] }): void {
  x.role = t.role || x.role;
  x.tpl = { id: t.id, name: t.name, ...(t.sells ? { sells: t.sells } : {}) };
  const fee = rowsFor(t);
  x.money = cleanMoney({ ...fee, noticeDays: null });
  x.proof = o.picks;
  /** For a name in the editor: no client reads it, and it is never a place to fill. */
  const own1 = (s1: string) => filled(unnumbered(s1).text, o.client, o.contact);
  const labels = new Set<string>();
  /** A section of theirs keeps its small label when that says something its title doesn't, once. Else the title stands alone. */
  const custom = (small: string, heading: string): { title: string; bare?: true } => {
    const [l, h] = [line(small, 52), line(heading, 52) || "Section"];
    if (l && norm(l) !== norm(h) && !labels.has(norm(l))) return labels.add(norm(l)), { title: l };
    let name = h.replace(/\s*\[[^\]]*$/, "") || "Section";
    for (let k = 2; labels.has(norm(name)); k++) name = `${line(heading, 48) || "Section"} ${k}`;
    return labels.add(norm(name)), { title: name, bare: true };
  };
  /** "What we heard" over "What we heard.": their title stands alone. */
  const twice = (kind: BlockKind, title: string): { bare?: true } => (norm(KIND_TITLE[kind]) === norm(title) ? { bare: true } : {});
  const rules = t.blocks.flatMap((b) => (b.kind === "investment" && b.body ? numbered(b.body, b.groups?.body).split("\n") : [])).join("\n").split("\n").map((l) => l.replace(/^(?:## |- )/, "")).filter(Boolean);
  // A share has no row of its own on the page: it is said with the rules on paying.
  const shared = [t.price, ...(t.packs ?? []).map((k) => k.price)].find((p) => p?.share);
  if (shared && !rules.some((r) => r.includes(`${shared.share!.pct}%`))) rules.unshift(`Plus ${shareWords(shared)}.`);
  const paying = rules.length ? `## Paying\n${rules.map((r) => `- ${r}`).join("\n")}` : "";
  const add = (kind: BlockKind, title: string, heading: string, body: string, b: { layout?: BlockLayout; style?: BlockStyle; bare?: true } = {}) => {
    const s1 = sec(kind, title, body ? "Your words, from your template" : "Written new for this client");
    const code = CODE_KINDS.includes(kind) ? codeBlock(x, s1) : null;
    if (CODE_KINDS.includes(kind) && !code) return;
    const st = cleanStyle(b.style);
    x.outline.push(s1);
    x.blocks.push(code ? { ...code, ...(kind === "proof" && heading ? { heading } : {}) } : { id: rid("b"), kind, title: s1.title, heading, body, ...(b.layout ? { layout: b.layout } : {}), ...(st ? { style: st } : {}), ...(b.bare ? { bare: true as const } : {}) });
  };
  for (const b of t.blocks) {
    if (!(BLOCK_KINDS as readonly string[]).includes(b.kind) || (b.kind !== "custom" && x.blocks.some((q) => q.kind === b.kind))) continue;
    const own = b.from === "yours" && b.body ? pageText(numbered(b.body, b.groups?.body)) : "";
    const title = numbered(b.title, b.groups?.title);
    // The title says the seat, so the small label over it says only "Proposal".
    if (b.kind === "cover") add("cover", "Cover", t.role ? `${t.role} for ${o.client}` : `Proposal for ${o.client}`, "", { ...b, ...(t.role ? { bare: true as const } : {}) });
    else if (b.kind === "terms") add("terms", KIND_TITLE.terms, title, [paying, own].filter(Boolean).join("\n"), { layout: "text", ...twice("terms", own1(title)) });
    else if (b.kind === "operator") add("operator", KIND_TITLE.operator, title, own || o.about, { ...(own ? b : {}), ...twice("operator", own1(title)) });
    else if (b.kind === "custom") {
      const n = custom(b.label ?? "", own1(title));
      add("custom", n.title, title, own, { ...b, bare: n.bare });
    } else add(b.kind, KIND_TITLE[b.kind], CODE_KINDS.includes(b.kind) && b.kind !== "proof" ? "" : title, own, { ...b, ...twice(b.kind, own1(title)) });
  }
  if (paying && !x.blocks.some((b) => b.kind === "terms")) add("terms", KIND_TITLE.terms, "Terms", paying, { layout: "text" });
  startBlanks(x, o);
  const said = x.blocks.map((b) => `${b.heading}\n${b.body}`).join("\n");
  const again = t.price ? [...new Set([...amountsOf(t.price), amountIn(t.price, "sum") ?? 0])].filter((v) => v > 0 && numbersIn(said).some((n) => n.money && n.value === v)) : [];
  if (again.length && x.tpl) x.tpl.fees = again;
  // Pounds, euros or francs: the page writes dollars, so each amount is asked for, never turned into one.
  const theirs = [t.price, ...(t.packs ?? []).map((k) => k.price)].flatMap((p) => (p?.sign ? [...amountsOf(p), amountIn(p, "sum") ?? 0] : []));
  const waits = [...new Set([...otherMoney(rules.join("\n")), ...otherMoney(said).filter((a) => theirs.some((v) => numbersIn(a).some((n) => n.value === v)))])];
  if (x.tpl && (signIn(t) || waits.length)) x.tpl.asks = { rows: Object.fromEntries(fee.rows.flatMap((r) => (r.was ? [[r.id, r.was]] : []))), words: waits.slice(0, 40) };
  x.src.figures = [...new Set([...figuresIn(said), ...x.money.rows.flatMap((r) => (r.amount ? [r.amount] : []))])].slice(0, 2000);
  x.src.lines = said.split("\n").map(norm).filter((l) => l.length > 12).slice(0, 200);
  x.src.used = ["Your template", ...(x.proof.length ? [`${x.proof.length} ${x.proof.length === 1 ? "case" : "cases"} from your Evidence Bank`] : []), "Your profile"];
}

/** A page started without a call: blank, or from a saved template's structure. Manual, so it can't be shared with blanks. Nothing is invented. */
export async function blank3(token: string | null, a: { companyId?: unknown; companyName?: unknown; site?: unknown; template?: unknown }, origin?: string, nowMs = Date.now()): Promise<View3> {
  const { seed, s, me } = await who(token);
  PI.buildGate(s, me.id, nowMs, origin);
  const picked = typeof a.companyId === "string" && a.companyId ? a.companyId : null;
  const companyName = line(a.companyName, 120);
  if (!picked && !companyName) throw new ProposalProblem("Which company is this for? Pick the deal, or type the company's name.");
  const tpl = a.template ? libOf(s, me.id).templates.find((t) => t.id === a.template) : null;
  if (a.template && !tpl) throw new ProposalProblem("That template isn't in your library anymore.", 409);
  const typed = domainOf(a.site);
  const now = new Date(nowMs).toISOString();
  const rec = await createProposal(token, { templateId: null, ...(picked ? { companyId: picked } : { companyName }), companySite: picked ? null : typed, title: companyName ? `Proposal for ${companyName}` : "", blocks: [{ id: "p3", blockId: "custom", title: "Proposal", body: "This proposal is being built in Merlin." }], source: "manual" }, origin, nowMs);
  const { site, filed } = typed ? { site: typed, filed: false } : await siteFor(token, rec.company, null);
  const look = await clientLook(site, nowMs, rec.company.name, !!typed || filed);
  const s1 = await loadState();
  const pitch = pitchOf(s1, me.id, (s1.proposals ?? []).find((p) => p.id === rec.id)?.companyId);
  const shape: SavedTemplate["blocks"] = tpl?.blocks.length ? tpl.blocks : [{ kind: "cover", title: "Cover" }, { kind: "summary", title: "Summary" }];
  const x: P3 = { v: 3, stage: "page", by: "manual", manualWhy: tpl ? `Started from your template "${tpl.name}".` : "Started as a blank page.", role: pitch || PI.titleOf(s, me) || "Engagement", outline: [], log: [], money: cleanMoney({ rows: [], termMonths: null, noticeDays: null }), start: null, daysAWeek: null, blocks: [], proof: [], quotes: [], src: { figures: [], lines: [], used: ["Your typing", "Your profile"], from: tpl ? "A saved template" : "A blank page" }, flags: [], removed: [], ...packed(me.id, look), site, marks: {}, audit: [] };
  // A template that holds the member's words fills the page with them. Any other gives its structure, as before.
  const words = !!tpl && p3TemplatesFor(me.email) && tpl.blocks.some((b) => b.from);
  if (words && tpl) {
    const stored = (s1.proposals ?? []).find((p) => p.id === rec.id);
    const client = stored?.companyName || companyName;
    const contact = picked ? await import("../../pipelineActions").then((m) => m.pipelineViewOf(seed, s1, me).entries.find((e) => e.company === picked)?.to.name ?? "") : "";
    startFrom(x, tpl, { client, contact, about: standingOf(s1, me.id, rec.id)["provider.about"] ?? "", picks: bank(seed, s1, me.id, stored?.companyId ?? null, "").picks });
  }
  const seen = new Set<string>(words ? x.blocks.map((b) => b.kind) : []);
  let n = 0;
  for (const b of words ? [] : shape) {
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
  audit(x, now, "created", words ? "Started from a saved template" : tpl ? "Started from a saved template (structure only)" : "Started as a blank page");
  await T.mutate((d) => {
    const p = (d.proposals ?? []).find((y) => y.id === rec.id && y.memberId === me.id);
    if (p) (p.p3 = x), words && syncBank(d, p as P), PI.touch(p, now);
  });
  return get3(token, rec.id, origin, nowMs);
}

/* ---------- what you sell: the member's templates, and how each one does ---------- */

export interface Sell3 {
  /** Null for one of Merlin's kinds the member has not set up. */
  id: string | null;
  sells: TplSells;
  name: string;
  /** "$12,000 a month for 6 months", else what the kind is. */
  line: string;
  /** Proposals started from it that reached a client, and the ones they said yes to. */
  sent: number;
  won: number;
}
/** The kinds a member sells, each with what it costs and how often it wins, then Merlin's they have not used. Counted from their own proposals. */
export async function sell3(token: string | null): Promise<{ kinds: Sell3[]; sent: number; won: number; /** They have case studies that can go into a page. */ work: boolean }> {
  const { seed, s, me } = await who(token);
  if (!p3TemplatesFor(me.email)) throw new ProposalProblem(P3_OFF, 404);
  const mine = (s.proposals ?? []).filter((p): p is P => p.memberId === me.id && !!p.p3?.tpl);
  const kinds: Sell3[] = libOf(s, me.id).templates.filter((t) => t.sells).map((t) => {
    const of = mine.filter((p) => p.p3.tpl!.id === t.id && (p.sends.length > 0 || !!p.p3.accepted));
    return { id: t.id, sells: t.sells!, name: t.name, line: [t.role, offerWords(t)].filter(Boolean).join(", ") || SELLS_LINE[t.sells!], sent: of.length, won: of.filter((p) => !!p.p3.accepted).length };
  });
  const rest: Sell3[] = READY.filter((k) => !kinds.some((x) => x.sells === k.sells)).map((k) => ({ id: null, sells: k.sells, name: SELLS_NAME[k.sells], line: k.line, sent: 0, won: 0 }));
  return { kinds: [...kinds, ...rest], sent: kinds.reduce((a, k) => a + k.sent, 0), won: kinds.reduce((a, k) => a + k.won, 0), work: bank(seed, s, me.id, null, "").all.length > 0 };
}

export type { LiveProblem };
