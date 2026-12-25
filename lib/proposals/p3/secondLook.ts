/**
 * The closer look at a won proposal (RN_P3_SECOND=1; unset, every answer is the rules' own, as before): Merlin's rules made a template
 * of it (../reader). Anthropic then reads the whole proposal once and says who the old client is, whose each line is, where the parts
 * start, which amount is the price and which lines are past clients (secondRead.ts). Merlin looks each thing up in the file and does the
 * work itself (../reader/second.ts).
 *
 * Nothing is sent before the member said yes, once. No yes, none left this month, a proposal too long, no answer in time: the template is
 * the rules' own, and the page tells the member to check every line (`read`). Kept: that they said yes, and numbers. Never the file, its words or an answer.
 */
import { loadSeed, loadState, memberByToken, tableInternals as T, type State } from "../../table";
import { aiConfigured } from "../aiConfig";
import { budgetOf, chargeIn, monthOf, recToChange, type ReadRun } from "../aiUsage";
import { applySecond, type Applied, type FileRead } from "../reader/second";
import type { TemplateRead } from "../reader/template";
import { readingOf } from "./secondAsk";
import { readSecond } from "./secondRead";
import { AGREE_READ, agreedToRead, readLeft, readsOf, secondOn } from "./secondReads";

/** One more may be read for them now: of this month's readings, and of what Merlin spends on one member. */
const open = (s: State, memberId: string, nowMs: number): boolean => readLeft(s, memberId, nowMs) && budgetOf(s, memberId, nowMs).open;

export interface Look {
  /** The one to show: the rules' own, or the one made with what the reading found. Its `ask` may still ask who the proposal was for. */
  template: TemplateRead;
  /** Set: ask the member this first. Nothing was sent. */
  agree: typeof AGREE_READ | null;
  /** The reading named the client, so "Who was this for?" is not asked. */
  who: boolean;
  /** The template is the closer reader's. Without it the member is told to check every line. */
  read: boolean;
}
/** What fromFile.ts calls once the rules have read a file. `rules` is their template of it. `say` is the member's answer to the question: "yes", "no" (this time), or nothing yet. */
export async function secondLook(token: string | null, file: FileRead, rules: TemplateRead, say?: unknown, nowMs = Date.now()): Promise<Look> {
  const alone: Look = { template: rules, agree: null, who: false, read: false };
  if (!secondOn() || !aiConfigured() || say === "no") return alone;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !open(s, me.id, nowMs)) return alone;
  const { units, asked } = readingOf(file, rules);
  // Nobody is asked about a reading that can't be had.
  if (!asked.length) return alone;
  if (!agreedToRead(s, me.id) && say !== "yes") return { ...alone, agree: AGREE_READ };
  const here = (d: State, sd: typeof seed) => memberByToken(sd, token, d)?.id === me.id;
  const go = await T.mutate((d, sd) => {
    // Taken before the request goes, so files sent together never pass the most.
    if (!here(d, sd) || !open(d, me.id, nowMs)) return false;
    // Their yes was taken back in Settings a moment ago.
    if (say !== "yes" && !agreedToRead(d, me.id)) return false;
    const [rec, month] = [recToChange(d, me.id, nowMs), monthOf(nowMs)];
    rec.reads = { agreedAt: rec.reads?.agreedAt ?? new Date(nowMs).toISOString(), month, n: readsOf(rec, month) + 1 };
    return true;
  });
  if (!go) return alone;
  const from = Date.now();
  // Their firm as their account has it. A firm the rules only take for theirs may be the client's.
  const got = await readSecond(asked, { name: me.name, firm: file.own?.firms[0] ?? null, role: rules.name === "My proposal" ? null : rules.name });
  let two: Applied | null = null;
  try {
    two = got && applySecond(file, units, file.doc.edges ?? [], got.answers, rules);
  } catch (e) {
    console.error("second read: the answer could not be used", (e as Error)?.name);
  }
  // The rules' last look went over it again. Should anything of the old client stand in it after all, theirs is the one to show.
  const use = two && (!two.template.left.length || rules.left.length > 0) ? two : null;
  const run: ReadRun = { lines: units.length, secs: Math.round((Date.now() - from) / 100) / 10, theirs: two?.theirs ?? 0, blank: two?.blank ?? 0, unread: two?.unread ?? units.length };
  await T.mutate((d, sd) => {
    // Closed while it was read: nothing is written of them.
    if (!here(d, sd)) return;
    if (got) chargeIn(d, me.id, nowMs, got).read = run;
    else {
      const rec = recToChange(d, me.id, nowMs);
      const n = readsOf(rec, monthOf(nowMs));
      if (n) rec.reads = { ...rec.reads, n: n - 1 };
    }
  });
  return { template: use?.template ?? rules, agree: null, who: !!use?.who, read: !!use };
}
