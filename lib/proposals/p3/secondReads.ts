/**
 * Won proposals that Anthropic went over for a template (secondLook.ts): the member's yes and how many were read this month, in
 * State.aiUsage[memberId].reads (numbers and a time, theirs alone), the question before the first one, and the owner's line on what
 * it cost. Past either most, Merlin's own rules read the file alone, so nobody is turned away. Pure.
 */
import type { State } from "../../table";
import { monthOf, recToChange, type AiUsageLog, type AiUsageRec } from "../aiUsage";
import { p3TemplatesFor } from "./flag";

/** Readings a month for one member, and for everyone together. */
export const PROPOSAL_READS_MAX = 30;
export const PROPOSAL_SITE_READS_MAX = 1_000;

/** RN_P3_SECOND=1. Unset: nothing is asked, sent, counted or said about it anywhere. */
export const secondOn = (): boolean => /^(1|on|true|yes)$/i.test((process.env.RN_P3_SECOND ?? "").trim());

type Used = Pick<State, "aiUsage">;
export const readsOf = (rec: Pick<AiUsageRec, "reads"> | undefined, month: string): number => (rec?.reads?.month === month ? (rec.reads.n ?? 0) : 0);
export const siteReads = (s: Used, nowMs: number): number => Object.values(s.aiUsage ?? {}).reduce((n, rec) => n + readsOf(rec, monthOf(nowMs)), 0);
export const agreedToRead = (s: Used, memberId: string): boolean => !!s.aiUsage?.[memberId]?.reads?.agreedAt;
/** One more may be read now. */
export const readLeft = (s: Used, memberId: string, nowMs: number): boolean => readsOf(s.aiUsage?.[memberId], monthOf(nowMs)) < PROPOSAL_READS_MAX && siteReads(s, nowMs) < PROPOSAL_SITE_READS_MAX;

/** Their yes, as Settings shows it. Nothing at all where the question can't come up. */
export const wonReadsOf = (s: Used, me: { id: string; email: string }): { wonReads?: boolean } => (secondOn() && p3TemplatesFor(me.email) ? { wonReads: agreedToRead(s, me.id) } : {});
/** Settings: the yes taken back, and given. Without it the next proposal asks again. How many were read this month stays. */
export function setWonReads(s: State, memberId: string, on: boolean, nowMs: number): void {
  const rec = recToChange(s, memberId, nowMs);
  if (on) rec.reads = { ...rec.reads, agreedAt: rec.reads?.agreedAt ?? new Date(nowMs).toISOString() };
  else if (rec.reads) delete rec.reads.agreedAt;
}
export const WON_READS_SAID = { on: "Anthropic reads the next proposal you upload for a template.", off: "Merlin asks you before Anthropic reads another one." };

/** Asked once, before anything leaves Merlin. */
export const AGREE_READ = {
  tab: "Before the first one",
  title: "Can Anthropic read your proposal for Merlin?",
  line: "Only its words are sent, with names, prices and dates as written.",
  yes: "Yes, read it",
  no: "No, read without it",
  more: "Merlin takes out email, web and street addresses and phone numbers first. Anthropic does not train on your proposal, and Merlin keeps your template, not the file. You check everything before it is saved. Say no and Merlin does it by itself, and you check every line, because the old client's name may still be in it. After a yes, Merlin does not ask again.",
};

/** The owner's Health: "14 this month, 3.1 cents each, $0.43", and what one of them took. Nothing at all when none was read this month. */
export function readSpent(s: Used, nowMs = Date.now()): { reads?: { spent: string; each: string } } {
  const month = monthOf(nowMs);
  const runs = Object.values(s.aiUsage ?? {}).flatMap((rec) => (rec.log ?? []).filter((l) => l.read && l.at.slice(0, 7) === month));
  if (!runs.length) return {};
  const sum = (of: (l: AiUsageLog) => number) => runs.reduce((n, l) => n + of(l), 0);
  const one = (of: (l: AiUsageLog) => number, digits = 0) => (sum(of) / runs.length).toLocaleString("en-US", { maximumFractionDigits: digits });
  const micros = sum((l) => l.micros);
  const each = `${one((l) => l.read!.lines)} lines, ${one((l) => l.inTok)} tokens in, ${one((l) => l.outTok)} out, ${one((l) => l.read!.secs, 1)} seconds. ${one((l) => l.read!.theirs, 1)} lines about the old client, ${one((l) => l.read!.blank, 1)} blanked, ${one((l) => l.read!.unread, 1)} without an answer.`;
  return { reads: { spent: `${runs.length.toLocaleString("en-US")} this month, ${(micros / runs.length / 10_000).toFixed(1)} cents each, $${(micros / 1_000_000).toFixed(2)}`, each } };
}
