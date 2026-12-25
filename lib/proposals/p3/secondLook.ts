/**
 * The closer look at a won proposal (RN_P3_SECOND=1; unset, every answer is the rules' own, as before): Merlin's rules made a template
 * of it (../reader). Anthropic then reads the whole proposal once and says who the old client is, whose each line is, where the parts
 * start, which amount is the price and which lines are past clients (secondRead.ts). Merlin looks each thing up in the file and does the
 * work itself (../reader/second.ts).
 *
 * Nothing is sent before the member said yes, once. No yes, none left this month, a proposal too long, no answer in time: the template is
 * the rules' own, and the page tells the member to check every line (`read`). Kept: that they said yes, and numbers. Never the file, its words or an
 * answer, but for the minutes a question to the member is open (fromFile.ts `hold`): then they wait in memory, so one upload is sent once.
 */
import { loadSeed, loadState, memberByToken, tableInternals as T, type State } from "../../table";
import { aside } from "../../apart/files";
import { aiConfigured } from "../aiConfig";
import { budgetOf, chargeIn, monthOf, recToChange, type ReadRun } from "../aiUsage";
import type { Answered, Applied, FileRead } from "../reader/second";
import type { TemplateRead } from "../reader/template";
import type { Unit } from "../reader/units";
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
  /** What came back, when it can be used again: it waits with the file while the member says who the client was (fromFile.ts `hold`). */
  got?: Got;
}
/** One reading's answers, and the numbered lines they point at. In this server's memory only, for as long as the file is. */
export interface Got {
  units: Unit[];
  answers: Answered[];
}
/** An answer that says of no line that it is the old client's did not read the file. It is not kept, and the file may be read once more. */
const usable = (answers: readonly Answered[]): boolean =>
  answers.some(({ answer }) => {
    const lines = (answer as { lines?: unknown } | null)?.lines;
    return Array.isArray(lines) && lines.some((l) => typeof l === "string" && /^\s*#?\d[^a-z]*(?:to\s*\d+)?[^a-z]*(?:theirs|blank)\b/i.test(l));
  });
/** The answers with the client the member named: what the reading left open is settled, and the rest of it stands. */
function namedBy(answers: readonly Answered[], names: (string | null | undefined)[]): Answered[] {
  const said = names.filter((x): x is string => !!x?.trim());
  if (!said.length) return [...answers];
  return answers.map((a) => {
    if (!a.answer || typeof a.answer !== "object") return a;
    const was = (a.answer as { client?: { names?: unknown } }).client;
    return { ...a, answer: { ...a.answer, client: { ...was, names: [...said, ...(Array.isArray(was?.names) ? was.names : [])] } } };
  });
}
/** The answers put to work on the file, with the member's own word on who the client was. Null: the rules' own is the one to show. */
async function applied(file: FileRead, { units, answers }: Got, rules: TemplateRead, who: string): Promise<{ two: Applied | null; use: Applied | null }> {
  let two: Applied | null = null;
  try {
    two = await aside("applySecond", [file, units, file.doc.edges ?? [], namedBy(answers, file.client ? [file.client, rules.client] : []), rules], { late: () => new Error("took too long"), who });
  } catch (e) {
    console.error("second read: the answer could not be used", (e as Error)?.name);
  }
  // The rules' last look went over it again. Should anything of the old client stand in it after all, theirs is the one to show.
  return { two, use: two && (!two.template.left.length || rules.left.length > 0) ? two : null };
}
/**
 * What fromFile.ts calls once the rules have read a file. `rules` is their template of it. `say` is the member's answer to the question:
 * "yes", "no" (this time), or nothing yet. `before`: what came back for this same upload a moment ago. It is used again, so a proposal is
 * sent once however many questions the member answers about it.
 */
export async function secondLook(token: string | null, file: FileRead, rules: TemplateRead, say?: unknown, nowMs = Date.now(), before?: Got): Promise<Look> {
  const alone: Look = { template: rules, agree: null, who: false, read: false };
  if (!secondOn() || !aiConfigured() || say === "no") return alone;
  if (before) {
    const { use } = await applied(file, before, rules, "");
    return { template: use?.template ?? rules, agree: null, who: !!use?.who, read: !!use, got: before };
  }
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !open(s, me.id, nowMs)) return alone;
  // Its lines are numbered in the file process too (lib/apart). Stopped there: the rules' own template is the one to show.
  const sent = await aside("readingOf", [file, rules], { late: () => new Error("took too long"), who: me.id }).catch(() => null);
  if (!sent) return alone;
  const { units, asked } = sent;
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
  const came: Got | null = got && { units, answers: got.answers };
  const { two, use } = came ? await applied(file, came, rules, me.id) : { two: null, use: null };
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
  return { template: use?.template ?? rules, agree: null, who: !!use?.who, read: !!use, ...(came && usable(came.answers) ? { got: came } : {}) };
}
