/**
 * The one next step at a company that looked, as its card and its Slack post say it (RN_LOOK_HOME). "Write to Dana" only when Dana's
 * address is on file, their note can go out on Merlin, or the member has it: never a button that ends at a name with nowhere to write.
 */
import { companyRecords } from "../company/records";
import { noteTo } from "../firstReply";
import { companyInternalOf, wayInOf } from "../paths/ways";
import { loadSeed, loadState, viewPatch, type Member } from "../table";

const same = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();

/** The button, or null: the company's page is the step. `id`: public. */
export async function reachAt(me: Pick<Member, "id" | "token">, id: string, nowMs: number): Promise<string | null> {
  const token = me.token ?? null;
  const way = (await companyRecords(token, [id], { nowMs })).get(id)?.wayIn;
  if (!way?.button || way.kind === "find" || way.kind === "locked" || /^(See|Open|Find)\b/.test(way.button)) return null;
  if (way.kind !== "write" && !/^Write to /.test(way.button)) return way.button;
  const rec = (await viewPatch(token, [id], { max: 1 }))?.companies?.find((c) => c.id === id);
  if (!rec || rec.hidden) return null;
  const to = noteTo(way);
  if (to && [...rec.people, ...rec.engagements.flatMap((e) => e.people)].some((p) => p.cells.name?.s === "value" && same(p.cells.name.v) === same(to) && (p.cells.email?.s === "value" || p.cells.email?.s === "locked"))) return way.button;
  if (!way.route) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const inner = companyInternalOf(seed, s, id);
  const step = inner ? wayInOf(seed, s, me as Member, inner, nowMs).routes.find((r) => r.id === way.route)?.steps[0] : undefined;
  return step?.note?.email || step?.act?.kind === "message" ? way.button : null;
}
