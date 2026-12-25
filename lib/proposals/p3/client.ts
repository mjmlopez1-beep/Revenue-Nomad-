/**
 * What leaves the server for a client (RN_PROPOSALS3), and what an acceptance makes. Pure, with no
 * imports from the table, so lib/proposals/store.ts can call it inside its own writes.
 *
 * client3 builds the client's page field by field from an allow-list: a block's label, headline,
 * words, layout, look and verified quotes; the chosen cases as the case holds them; the money rows without their
 * sources; the look; the author. Presenter notes, the call's lines, sources, the change log, flags
 * and Merlin's reasons are never read here, so they cannot reach a client response.
 */
import { nameOnly, older } from "../brand/look";
import { sameClient } from "../brand/whose";
import type { PageBrand } from "../brand/types";
import type { Choice, ChoiceRec, FrozenDoc, Pricing, StoredProposal, StoredSend } from "../types";
import { NEUTRAL } from "./brand";
import { p3BrandOn } from "./flag";
import { PER, cleanPick, defaultPick, money$, pipelineValue, rowPrice, scheduleLines, subtotalWords, totals, type Money, type MoneyPick } from "./money";
import { KIND_TITLE, layoutOf, type BlockStyle, type Client3, type P3, type P3Accepted, type P3Contract, type P3State } from "./types";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

/** A block's look for the client, field by field: the fixed choices, and the member's uploaded picture only when the block shows it. */
function lookOf(st: BlockStyle | undefined): BlockStyle | undefined {
  if (!st) return undefined;
  const out: BlockStyle = {};
  if (st.bg === "accent" || st.bg === "dark") out.bg = st.bg;
  if (st.bg === "image" && typeof st.image === "string" && /^data:image\/(?:png|jpeg|webp);base64,/.test(st.image)) (out.bg = "image"), (out.image = st.image);
  if (st.width === "narrow" || st.width === "wide") out.width = st.width;
  if (st.space === "s" || st.space === "l") out.space = st.space;
  return Object.keys(out).length ? out : undefined;
}

/** The finished look for the client (RN_P3_BRAND), field by field. */
const wears = (w: PageBrand): PageBrand => ({ name: w.name, theme: { ...w.theme }, logo: w.logo ? { src: w.logo.src, w: w.logo.w, h: w.logo.h, mark: w.logo.mark } : null, strip: w.strip, fonts: [...w.fonts] });

export function client3(p: Pick<StoredProposal, "companyName" | "fields"> & { p3: P3 }, from: { name: string; title: string; email?: string }): Client3 {
  const x = p.p3;
  const b = x.brand ?? { ...NEUTRAL, at: "" };
  const kept = p3BrandOn() ? x.look : undefined;
  // Chosen for another client (a copy, renamed): nothing of theirs goes along, only the name on the proposal.
  const look = kept?.whose === "client" && kept.for && !x.accepted && !sameClient(kept.for, p.companyName) ? { ...kept, page: nameOnly(p.companyName) } : kept;
  const m = x.money;
  return {
    v: 3,
    role: x.role,
    company: p.companyName,
    author: { name: from.name, title: from.title, initials: initials(from.name), firm: String(p.fields["provider.company"] ?? "").slice(0, 120), ...(from.email ? { email: from.email } : {}) },
    brand: look ? { source: b.source, ...older(look.page), logo: null, page: wears(look.page), whose: look.whose } : { source: b.source, cover: b.cover, onCover: b.onCover, accent: b.accent, onAccent: b.onAccent, ink: b.ink, paper: b.paper, logo: b.logo },
    start: x.start,
    daysAWeek: x.daysAWeek,
    blocks: x.blocks.map((k) => ({ id: k.id, kind: k.kind, title: k.title, heading: k.heading, body: k.body, quotes: (k.quotes ?? []).map((q) => ({ text: q.text, who: q.who })), layout: layoutOf(k), ...(lookOf(k.style) ? { style: lookOf(k.style) } : {}), ...(k.bare ? { bare: true as const } : {}) })),
    // A case's client is named only when the case is marked named; else it reads as the case describes them.
    proof: x.proof.map((c) => ({ title: c.title, client: c.client, story: c.story, outs: c.outs.map((o) => ({ k: o.k, was: o.was, now: o.now })) })),
    money: {
      rows: m.rows.flatMap((r) =>
        typeof r.amount === "number" && r.amount > 0
          ? [{ id: r.id, label: r.label, amount: r.amount, cadence: r.cadence, ...(r.fromMonth ? { fromMonth: r.fromMonth } : {}), ...(r.toMonth ? { toMonth: r.toMonth } : {}), ...(r.optional ? { optional: true, defaultOn: !!r.defaultOn } : {}), ...(r.credit ? { credit: true } : {}), ...(r.option ? { option: r.option } : {}), ...(r.qty && r.qty > 1 ? { qty: r.qty } : {}), ...(r.discount ? { discount: { kind: r.discount.kind, value: r.discount.value } } : {}), ...(r.section ? { section: r.section } : {}) }]
          : [],
      ),
      termMonths: m.termMonths,
      noticeDays: m.noticeDays,
      ...(m.options && m.options.length > 1 ? { options: m.options.map((o) => ({ id: o.id, name: o.name, ...(o.about ? { about: o.about } : {}), ...(o.recommended ? { recommended: true } : {}), ...(o.features?.length ? { features: [...o.features] } : {}) })) } : {}),
      ...(m.sections?.length ? { sections: m.sections.map((s) => ({ id: s.id, title: s.title, ...(s.optional ? { optional: true, defaultOn: !!s.defaultOn } : {}), ...(s.discount ? { discount: { kind: s.discount.kind, value: s.discount.value } } : {}) })) } : {}),
      ...(m.discount ? { discount: { kind: m.discount.kind, value: m.discount.value } } : {}),
      ...(m.hide?.length ? { hide: [...m.hide] } : {}),
      ...(m.plan ? { plan: { ...(m.plan.name ? { name: m.plan.name } : {}), ...(m.plan.features?.length ? { features: [...m.plan.features] } : {}) } } : {}),
      ...(m.tabNames ? { tabNames: { ...(m.tabNames.recurring ? { recurring: m.tabNames.recurring } : {}), ...(m.tabNames.once ? { once: m.tabNames.once } : {}) } } : {}),
    },
    // Names only: an email typed for someone beside the signer never leaves the server.
    accept: { also: (x.acceptCfg?.others ?? []).map((o) => o.name).filter(Boolean), agreeTerms: x.acceptCfg?.agreeTerms !== false, hasTerms: x.blocks.some((k) => k.kind === "terms" && !!k.body.trim()) },
  };
}
/** The client's money as the maths reads it (rows carry no source there). */
export const moneyOfClient = (c: Client3["money"]): Money => ({ ...c, rows: c.rows.map((r) => ({ ...r, source: "" })) });

const BASE = "base";
/** The same money as the existing options and add-ons (the signed record, the emails and the sealed PDF read those). */
export function legacyPricing(m: Money, role: string): Pricing {
  const opts = m.options && m.options.length > 1 ? m.options : [{ id: BASE, name: role || "Engagement" }];
  return {
    options: opts.map((o, i) => {
      const pick: MoneyPick = { optionId: m.options && m.options.length > 1 ? o.id : null, on: [] };
      const t = totals(m, pick);
      const lines = scheduleLines(m, pick);
      return { id: o.id, name: o.name, price: t.firstMonth || t.onceTotal || t.creditTotal, billing: t.firstMonth ? ("month" as const) : ("once" as const), note: lines.slice(0, 2).join(". ").slice(0, 120), included: lines, ...(i === 0 ? { recommended: true } : {}) };
    }),
    addOns: addOnsOf(m),
  };
}
/** What the client may turn on, as the signed record's add-ons: each optional row, and each optional section as one. A quarterly or yearly fee reads "once" there; the schedule in words carries its real frequency. */
function addOnsOf(m: Money) {
  const first = (rows: Money["rows"]) => rows.find((r) => rowPrice(m, r) > 0 && r.cadence !== "one-time");
  return [
    ...m.rows.filter((r) => r.optional && r.amount).map((r) => ({ id: r.id, name: r.label, price: rowPrice(m, r), billing: r.cadence === "monthly" ? ("month" as const) : ("once" as const) })),
    ...(m.sections ?? []).filter((s) => s.optional).flatMap((s) => {
      const rows = m.rows.filter((r) => r.section === s.id && !r.optional);
      const price = rows.filter((r) => r.cadence === (first(rows)?.cadence ?? "one-time")).reduce((n, r) => n + rowPrice(m, r), 0);
      return price > 0 ? [{ id: s.id, name: s.title, price, billing: first(rows)?.cadence === "monthly" ? ("month" as const) : ("once" as const) }] : [];
    }),
  ];
}
export const pickOfChoice = (m: Money, c: Choice | null | undefined): MoneyPick => (c ? cleanPick(m, { optionId: c.optionId === BASE ? null : c.optionId, on: c.addOnIds }) : defaultPick(m));
export const choiceOfPick = (m: Money, pick: MoneyPick): Choice => ({ optionId: pick.optionId ?? m.options?.[0]?.id ?? BASE, addOnIds: [...pick.on] });

/** The signed choice in words and numbers, from the money rows: the whole schedule, never one month times the term. */
export function choiceRec3(c: Client3, choice: Choice): ChoiceRec {
  const m = moneyOfClient(c.money);
  const pick = pickOfChoice(m, choice);
  const t = totals(m, pick);
  const name = m.options?.find((o) => o.id === pick.optionId)?.name ?? c.role ?? "Engagement";
  const addOns = addOnsOf(m).filter((a) => pick.on.includes(a.id));
  const names = addOns.map((a) => a.name);
  return {
    optionId: choice.optionId,
    option: name,
    price: t.firstMonth || t.onceTotal,
    billing: t.firstMonth ? "month" : "once",
    addOns,
    monthly: t.firstMonth,
    once: t.onceTotal,
    total: scheduleLines(m, pick).join(". "),
    summary: `${name}${names.length ? ` with ${names.join(", ")}` : ""}`,
  };
}

/** The page as plain sections, for the sealed PDF and the signed copy (which read a document's blocks). */
export function legacyBlocks(c: Client3): FrozenDoc["blocks"] {
  const m = moneyOfClient(c.money);
  return c.blocks.map((b) => {
    const head = b.heading ? `${b.heading}\n` : "";
    if (b.kind === "investment") return { title: b.title, kind: "investment", text: `${head}${scheduleLines(m).map((l) => `- ${l}`).join("\n")}${c.money.rows.some((r) => r.optional) ? `\nOptional:\n${c.money.rows.filter((r) => r.optional).map((r) => `- ${r.label}: ${money$(rowPrice(m, { ...r, source: "" }))} ${PER[r.cadence]}`).join("\n")}` : ""}${(c.money.sections ?? []).filter((s) => s.optional).map((s) => `\nOptional: ${s.title}, ${subtotalWords(m, m.rows.filter((r) => r.section === s.id))}`).join("")}` };
    if (b.kind === "proof") return { title: b.title, kind: "proof", text: `${head}${c.proof.map((p) => `- ${p.title}${p.client ? ` (${p.client})` : ""}: ${p.story}${p.outs.length ? ` ${p.outs.map((o) => `${o.k}: ${o.was ? `${o.was} to ` : ""}${o.now}`).join("; ")}.` : ""}`).join("\n")}` };
    return { title: b.title, kind: b.kind === "terms" ? "terms" : b.kind === "cover" ? "cover" : "custom", text: `${head}${b.body}${b.quotes.length ? `\n${b.quotes.map((q) => `- "${q.text}"${q.who ? ` (${q.who})` : ""}`).join("\n")}` : ""}`.trim() || b.title };
  });
}

/* ---------- acceptance, the contract, the states ---------- */

/** The contract an acceptance makes: numbered clauses from the accepted option, the dates and the member's terms. */
export function contractOf(p: Pick<StoredProposal, "companyName"> & { p3: P3 }, a: P3Accepted, id: string, from: string): P3Contract {
  const x = p.p3;
  const t = totals(a.money, a.pick);
  const opt = a.money.options?.find((o) => o.id === a.pick.optionId)?.name;
  const fees = scheduleLines(a.money, a.pick).filter((l) => !/^(Initial term|Due at signing|Total scheduled)/.test(l));
  const terms = x.blocks.find((b) => b.kind === "terms")?.body.trim();
  const clauses = [
    { title: "Services", text: `${from} acts as ${opt ?? x.role}${x.daysAWeek ? `, ${x.daysAWeek}` : ""} for ${p.companyName}${x.start ? `, starting ${x.start}` : ""}. Scope as set out in the accepted proposal.` },
    { title: "Fees", text: `${fees.join(". ")}.` },
    ...(t.termMonths ? [{ title: "Term", text: `Initial term of ${t.termMonths} ${t.termMonths === 1 ? "month" : "months"}${a.money.noticeDays ? `; ${a.money.noticeDays} days' notice either way` : ""}. Total scheduled fees for the term: ${money$(t.termTotal ?? 0)}, subject to the agreed termination provisions.` }] : []),
    { title: "Due at signing", text: t.creditTotal ? `${money$(t.dueAtSigning)}, credited against the first invoices. It is not charged again.` : `${money$(t.dueAtSigning)}.` },
    ...(terms ? [{ title: "Terms", text: terms.replace(/^[-•]\s+/gm, "").replace(/\n+/g, " ") }] : []),
  ];
  return { id, title: `${x.role || "Engagement"} agreement · ${p.companyName}`, createdAt: a.at, clauses };
}

/**
 * Record an acceptance on the proposal, once: the option and add-ons picked, the money as it stood,
 * and the contract for the member to countersign. A second call (a retry, another tab) changes nothing.
 */
export function acceptIn(p: StoredProposal, o: { at: string; sendId: string | null; by: string; how: "signed" | "by hand"; choice: Choice | null; contractId: string; from: string }): boolean {
  const x = p.p3;
  if (!x || x.accepted) return false;
  const money = structuredClone(x.money);
  const pick = pickOfChoice(money, o.choice);
  x.accepted = { at: o.at, sendId: o.sendId, by: o.by, how: o.how, pick, money, lines: scheduleLines(money, pick) };
  x.contract = contractOf(p as StoredProposal & { p3: P3 }, x.accepted, o.contractId, o.from);
  x.audit.push({ at: o.at, kind: "accepted", note: `${o.by} accepted${o.how === "by hand" ? " (marked by hand)" : ""}: ${x.accepted.lines.join(". ")}` });
  x.audit.push({ at: o.at, kind: "contract", note: `Contract created in Contracts: ${x.contract.title}` });
  return true;
}
/** The Won terms the pipeline keeps for an accepted proposal: the first month's fee and the term. */
export function wonOf3(x: P3): { rate: number; months: number | null; words: string; total: number | null; once: number; schedule: { from: number; to: number; amount: number }[] } | null {
  const a = x.accepted;
  const v = a ? pipelineValue(a.money, a.pick) : pipelineValue(x.money);
  const t = a ? totals(a.money, a.pick) : totals(x.money);
  return v.monthly > 0 ? { rate: v.monthly, months: v.months, words: v.words, total: v.total, once: v.once, schedule: t.periods.map((p) => ({ ...p })) } : null;
}

export interface Step3 {
  key: "accepted" | "countersign" | "deposit" | "started";
  label: string;
  done: boolean;
  at: string | null;
}
/** Where a proposal stands, and each later step with whether it is done. */
export function state3(p: Pick<StoredProposal, "sends" | "version"> & { p3: P3 }, nowMs = Date.now()): { state: P3State; steps: Step3[] } {
  const x = p.p3;
  const send: StoredSend | null = [...p.sends].reverse().find((s) => s.version === p.version) ?? null;
  const a = x.accepted;
  const byHand = a?.how === "by hand";
  const executedAt = a ? (byHand ? a.at : send?.signed && send.member ? send.member.at : null) : null;
  const steps: Step3[] = [
    { key: "accepted", label: "Proposal accepted", done: !!a, at: a?.at ?? null },
    { key: "countersign", label: byHand ? "Signed off Merlin" : executedAt ? "Contract executed" : "Contract awaiting countersignature", done: !!executedAt, at: executedAt },
    { key: "deposit", label: "Deposit paid", done: !!x.marks.depositPaidAt, at: x.marks.depositPaidAt ?? null },
    { key: "started", label: "Engagement started", done: !!x.marks.startedAt, at: x.marks.startedAt ?? null },
  ];
  let state: P3State = "draft";
  if (x.marks.hand?.state === "declined") state = "declined";
  else if (a) state = x.marks.startedAt ? "started" : x.marks.depositPaidAt ? "deposit_paid" : byHand ? "accepted" : executedAt ? "executed" : "awaiting_countersignature";
  else if (send?.declined) state = "declined";
  else if (send && !send.voided && !send.signed) state = send.expiresAt && nowMs > Date.parse(send.expiresAt) ? "expired" : "live";
  return { state, steps };
}
export { KIND_TITLE };
