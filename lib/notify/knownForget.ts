/**
 * "<name>, someone you know, is a new ... leader" (known.ts) names a person as the member's own source spells them. The line stays
 * in the bell, waits there for their next email or Slack post, and can start their workflows. Once a source is deleted, whatever
 * here names somebody none of their other sources has goes with it. On a draft state, inside a save.
 */
import { peek } from "../cow";
import type { MemberNetwork } from "../google/types";
import type { MemberPaths } from "../paths/types";
import type { State } from "../table";
import { knownName } from "./known";

/** Every name in the member's sources now, as each spells it (what knownView.ts reads). */
function namesNow(s: State, memberId: string): Set<string> {
  const files = peek((s as { paths?: Record<string, MemberPaths> }).paths?.[memberId]);
  const net = peek((s as { network?: Record<string, MemberNetwork> }).network?.[memberId]);
  const names = new Set<string>();
  for (const r of peek(peek(files?.linkedin)?.rows) ?? []) names.add(`${r.f} ${r.l}`.trim());
  for (const r of peek(peek(files?.csv)?.rows) ?? []) names.add(r.n);
  for (const src of [net?.cal, net?.con, net?.gm])
    for (const c of Object.values(peek(peek(src)?.companies) ?? {})) for (const p of peek(peek(c).people) ?? []) if (p.name) names.add(p.name);
  return names;
}

/** Every word of a row, whichever part of it holds them. */
function wordsOf(x: unknown): string {
  const out: string[] = [];
  JSON.stringify(x, (_, v) => (typeof v === "string" && out.push(v), v));
  return out.join("\n");
}
/** A name as a whole: "Ann Lee" is not in "Ann Leeson", "Joann Lee" or "Ann Lee-Smith". */
const whole = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}\\p{M}]|\\p{L}-)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}\\p{M}]|-\\p{L})`, "u");

/** Takes them out and answers how many went. */
export function forgetKnown(s: State, memberId: string): number {
  type Row = { kind?: string; line?: string; alert?: string };
  const watch = s.alertWatch?.members[memberId];
  const flows = s.workflows?.[memberId];
  const lists: [on: object | undefined, key: string][] = [
    [s.inbox, memberId], [watch, "daily"], [watch, "weekly"], [watch, "slack"],
    [flows, "runs"], [flows, "graphRuns"], [flows, "reminders"], [flows, "drafts"],
  ];
  const rows = (on: object | undefined, key: string): Row[] => peek((on as Record<string, Row[] | undefined> | undefined)?.[key]) ?? [];
  // A member asking to connect, or two who should know each other (lib/connectAsk.ts, lib/grow.ts), is about members, not from a source.
  const members = (x: Row) => x.alert === "grow";
  const all = lists.flatMap(([on, key]) => rows(on, key)).filter((x) => !members(x));
  const told = new Set(all.map((x) => knownName(x.line ?? "")));
  for (const r of peek(flows?.graphRuns) ?? []) if (r.event.trigger === "known" && r.item.Person) told.add(String(r.item.Person));
  if (![...told].some(Boolean) && !all.some((x) => x.kind === "known")) return 0;
  const left = namesNow(s, memberId);
  const gone = [...told].filter((n): n is string => !!n && !left.has(n)).map(whole);
  // A line of any other kind (a reply, a meeting) is about them on Merlin, not from a source. With no source left at all, a line
  // that names nobody ("Someone you know started at a locked company") goes too.
  const names = (x: Row) => ((w) => gone.some((n) => n.test(w)))(gone.length ? wordsOf(x) : "");
  const goes = (x: Row) => !members(x) && ((x.kind === "known" && !left.size) || ((!x.kind || /^(known|workflow|note)$/.test(x.kind)) && names(x)));
  let n = 0;
  for (const [on, key] of lists) {
    const was = rows(on, key);
    const rest = was.filter((x) => !goes(x));
    if (rest.length === was.length) continue;
    n += was.length - rest.length;
    (on as Record<string, Row[]>)[key] = rest;
  }
  return n;
}
