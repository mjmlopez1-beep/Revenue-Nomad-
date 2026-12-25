/**
 * The second look at a won proposal (RN_P3_SECOND=1; unset, every answer is the rules' own, as before): Merlin's rules made a template
 * of it (../reader), and Anthropic goes over the lines once more and says which are still about the old client (secondRead.ts). Merlin
 * checks each mark and does the work itself (../reader/second.ts).
 *
 * Nothing is sent before the member said yes, once. No yes, none left this month, no answer in time: the template is the rules' own, and
 * nothing says so. Kept: that they said yes, and numbers. Never the file, its words or an answer.
 */
import { loadSeed, loadState, memberByToken, tableInternals as T, type State } from "../../table";
import { aiConfigured } from "../aiConfig";
import { budgetOf, chargeIn, monthOf, recToChange, type ReadRun } from "../aiUsage";
import { applySecond, linesFor, type FileRead } from "../reader/second";
import type { TemplateRead } from "../reader/template";
import { readSecond } from "./secondRead";
import { AGREE_READ, agreedToRead, readLeft, readsOf } from "./secondReads";

export const secondOn = (): boolean => /^(1|on|true|yes)$/i.test((process.env.RN_P3_SECOND ?? "").trim());

/** Takes one of the month's readings before the request goes, so files sent together never pass the most. Inside a save. */
function takeReadIn(d: State, memberId: string, nowMs: number): boolean {
  if (!readLeft(d, memberId, nowMs)) return false;
  const rec = recToChange(d, memberId, nowMs);
  rec.reads = { ...rec.reads, month: monthOf(nowMs), n: readsOf(rec, monthOf(nowMs)) + 1 };
  return true;
}

/**
 * What fromFile.ts calls once the rules know whose proposal it was. `rules` is their template of `file`. `say` is the member's answer to
 * the question: "yes", "no" (this time), or nothing yet. `agree` set: ask them that, nothing was sent. Else `template` is the one to show.
 */
export async function secondLook(token: string | null, file: FileRead, rules: TemplateRead, say?: unknown, nowMs = Date.now()): Promise<{ template: TemplateRead; agree: typeof AGREE_READ | null }> {
  const alone = { template: rules, agree: null };
  if (!secondOn() || !aiConfigured() || say === "no") return alone;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return alone;
  if (!agreedToRead(s, me.id) && say !== "yes") return { template: rules, agree: AGREE_READ };
  const lines = linesFor(file);
  const go = await T.mutate((d) => {
    const rec = recToChange(d, me.id, nowMs);
    rec.reads = { ...rec.reads, agreedAt: rec.reads?.agreedAt ?? new Date(nowMs).toISOString() };
    return lines.length > 0 && budgetOf(d, me.id, nowMs).open && takeReadIn(d, me.id, nowMs);
  });
  if (!go) return alone;
  const from = Date.now();
  const got = await readSecond(lines, { name: me.name, firm: file.own?.firms[0] ?? rules.maker, role: rules.name === "My proposal" ? null : rules.name });
  let template = rules;
  if (got?.read) {
    const two = applySecond(file, got.marks);
    // The rules' last look went over it again. Should anything of the old client stand in it after all, theirs is the one to show.
    if (!two.left.length || rules.left.length) template = two;
  }
  const said = got ? [...got.marks.by.values()] : [];
  const run: ReadRun = { lines: lines.length, secs: Math.round((Date.now() - from) / 100) / 10, theirs: said.filter((m) => m.is === "theirs").length, blank: said.filter((m) => m.is === "blank").length, unread: lines.length - said.length };
  await T.mutate((d, sd) => {
    // Closed while it was read: nothing is written of them.
    if (memberByToken(sd, token, d)?.id !== me.id) return;
    if (got) chargeIn(d, me.id, nowMs, got).read = run;
    else {
      const rec = recToChange(d, me.id, nowMs);
      const n = readsOf(rec, monthOf(nowMs));
      if (n) rec.reads = { ...rec.reads, n: n - 1 };
    }
  });
  return { template, agree: null };
}
