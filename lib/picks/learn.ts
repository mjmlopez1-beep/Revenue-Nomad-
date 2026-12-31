/**
 * Which rules led to work (RN_PICK_LEARN=1, off by default): for a pick a member was shown, the rule's id, the day and what the member
 * did: shown, note, reply, meeting, won or not now. Never the company, a person or a word of a note: there is no field for one.
 *
 * WHO. It follows "Let Merlin record what I do" (lib/policy/steps.ts recordsNow). Off, or an account closed, deletes what is kept.
 * WHERE. pick-learn.json beside the state, each member's own list, LEARN_DAYS long. It is not in State, the mirror or the backup.
 * READ. Admins, as counts by rule, and none that fewer than LEARN_PEOPLE people make.
 * What a member did counts only when they told Merlin with a tap, while the rule still held. Web process only.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { needEnv } from "../need";
import { parseOwn } from "../ownKeys";
import { recordsNow } from "../policy/steps";
import { DATA_DIR, loadSeed, loadState, tableInternals as T, testAccountIds, type State } from "../table";
import { inWorker } from "../worker/role";
import { PICK_ROWS } from "./rows";

export const LEARN_DAYS = 365;
/** Lines kept for one member, the newest. */
export const LEARN_LINES_MAX = 2_000;
/** A count fewer people than this make is not shown. */
export const LEARN_PEOPLE = 20;
export const OUTCOMES = ["shown", "note", "reply", "meeting", "won", "notnow"] as const;
export type Outcome = (typeof OUTCOMES)[number];
type Line = [row: string, day: string, what: Outcome];

export const learnOn = (): boolean => process.env.RN_PICK_LEARN === "1" && !!needEnv() && !inWorker();
const file = () => path.join(DATA_DIR, "pick-learn.json");
const ROWS = new Set(PICK_ROWS.map((r) => r.id));

let lane: Promise<unknown> = Promise.resolve();
const inLane = <R>(f: () => Promise<R>): Promise<R> => {
  const run = lane.then(f, f);
  lane = run.catch(() => undefined);
  return run;
};
type Kept = Record<string, Line[]>;
const read = (): Promise<Kept> => fs.readFile(file(), "utf8").then((t) => parseOwn(t) as Kept, () => ({}));
async function write(k: Kept): Promise<void> {
  const tmp = `${file()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(k), { mode: 0o600 });
  await fs.rename(tmp, file());
}
/** Only what may still be kept, by the state as it is now. */
async function allowed(k: Kept, nowMs: number): Promise<Kept> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const tests = testAccountIds(seed.members, s);
  const from = new Date(nowMs - LEARN_DAYS * 86_400_000).toISOString().slice(0, 10);
  const people = new Set([...seed.members, ...s.members].map((m) => m.id));
  return Object.fromEntries(
    Object.entries(k).flatMap(([id, xs]) => {
      const few = people.has(id) && !s.closures?.[id] && !tests.has(id) && recordsNow(s, id, nowMs) ? xs.filter((x) => x[1] >= from).slice(-LEARN_LINES_MAX) : [];
      return few.length ? [[id, few]] : [];
    }),
  );
}
/** The same rule, day and outcome are one line. */
function add(member: string, rows: readonly string[], what: Outcome, nowMs: number): Promise<void> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  return inLane(async () => {
    const k = await read();
    const mine = (k[member] ??= []);
    const fresh = [...new Set(rows)].filter((r) => ROWS.has(r) && !mine.some((x) => x[0] === r && x[1] === day && x[2] === what));
    if (!fresh.length) return;
    for (const r of fresh) mine.push([r, day, what]);
    await write(await allowed(k, nowMs));
  });
}

/** What was already noted today: a page asks for its picks all day. */
const told = new Set<string>();
/** The picks a member is shown today. Returns at once. */
export function noteShown(member: string, rows: readonly string[], nowMs = Date.now()): void {
  if (!learnOn()) return;
  const k = `${member}|${new Date(nowMs).toISOString().slice(0, 10)}|${[...rows].sort().join()}`;
  if (!rows.length || told.has(k)) return;
  if (told.size > 5_000) told.clear();
  told.add(k);
  void add(member, rows, "shown", nowMs).catch((e) => console.error("a shown pick is not counted", e));
}

const STAGE: Record<string, Outcome> = { sent: "note", replied: "reply", meeting: "meeting", won: "won", notnow: "notnow" };
/** What an action says of one company: the outcome, and how the action names the company. */
export function outcomeOf(action: unknown): { what: Outcome; pub?: string; deal?: string } | null {
  const a = (action ?? {}) as Record<string, unknown>;
  const at = (what: Outcome | undefined, by: "pub" | "deal", v: unknown) => (what && typeof v === "string" ? { what, [by]: v } : null);
  switch (a.type) {
    case "move": return at(a.op === "snooze" ? "notnow" : a.op === "sent" ? "note" : undefined, "pub", a.id);
    case "radarOut": return at(a.op === "out" ? "notnow" : undefined, "pub", a.companyId);
    case "pipeline.sent": return at("note", "pub", a.companyId);
    case "pipeline.move":
    case "pipeline.close": return at(STAGE[String(a.stage)], "deal", a.id);
    case "pipeline.won": return at("won", "deal", a.id);
    default: return null;
  }
}
/** After an action that worked. The company is used to find the rule, and goes no further. Returns at once. */
export function noteDid(member: string | null | undefined, action: unknown, nowMs = Date.now()): void {
  if (!member || !learnOn()) return;
  const o = outcomeOf(action);
  if (o) void did(member, o, nowMs).catch((e) => console.error("what came of a pick is not counted", e));
}
export async function did(member: string, o: NonNullable<ReturnType<typeof outcomeOf>>, nowMs: number): Promise<void> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!recordsNow(s, member, nowMs)) return;
  const id = o.pub ? T.companyOf(await T.graphSliced(seed, s), o.pub) : dealAt(s, member, o.deal!);
  const m = T.memberIndex(seed, s).byId.get(member);
  if (!id || !m) return;
  const { picksOf } = await import("./engine");
  const row = (await picksOf(seed, s, m, nowMs, { ways: false }))?.parts(id).moment?.row.id;
  if (row) await add(member, [row], o.what, nowMs);
}
const dealAt = (s: State, member: string, deal: string) => s.pipeline?.[member]?.entries.find((e) => e.id === deal)?.companyId ?? null;

/** The switch off, or the account closed: all of it goes, whether anything is recorded now or not. */
export function forgetLearned(member: string): Promise<void> {
  for (const k of told) if (k.startsWith(`${member}|`)) told.delete(k);
  return inLane(async () => {
    const k = await read();
    if (!k[member]) return;
    delete k[member];
    await write(k);
  });
}

/** By rule and outcome: how many times, and only where LEARN_PEOPLE people or more made the count. */
export async function learned(nowMs = Date.now()): Promise<{ row: string; what: Outcome; n: number }[]> {
  const k = await allowed(await inLane(read), nowMs);
  const by = new Map<string, { row: string; what: Outcome; n: number; who: Set<string> }>();
  for (const [id, xs] of Object.entries(k))
    for (const [row, , what] of xs) {
      const x = by.get(`${row}|${what}`) ?? { row, what, n: 0, who: new Set() };
      x.n++;
      x.who.add(id);
      by.set(`${row}|${what}`, x);
    }
  return [...by.values()].filter((x) => x.who.size >= LEARN_PEOPLE).map(({ who: _w, ...x }) => x).sort((a, b) => b.n - a.n); // eslint-disable-line @typescript-eslint/no-unused-vars
}
