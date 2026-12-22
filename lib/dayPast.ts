/**
 * A Home pick's line from the member's own past (owner, 2026-12-22, board I: "You did this at Halden Robotics."): their own
 * seats on file, against facts the pick's own card already shows them. Pure, and it is never handed the picked company's
 * name, website or id, so on Free the line can't say which locked company it is.
 */
export interface PastSeat {
  /** The member's own client, by name. */
  name: string;
  fn: string | null;
  industry: string | null;
  employees: string | null;
  now: boolean;
}
/** What the card shows of the pick: its facts, and the open role's function when it is hiring. */
export interface PastPick {
  industry: string | null;
  employees: string | null;
  openFn: string | null;
}
const same = (x: string | null, y: string | null) => !!x && !!y && x.trim().toLowerCase() === y.trim().toLowerCase();

/** One true line, or null. The closest client leads: the same industry, then the same size, then a client now, then the latest. */
export function pastLine(p: PastPick, seats: readonly PastSeat[]): string | null {
  const near = (s: PastSeat) => (same(s.industry, p.industry) ? 4 : 0) + (same(s.employees, p.employees) ? 2 : 0) + (s.now ? 1 : 0);
  const best = (xs: readonly PastSeat[]) => xs.reduce<PastSeat | null>((a, s) => (!a || near(s) > near(a) ? s : a), null);
  const did = p.openFn && p.openFn !== "Other" ? best(seats.filter((s) => same(s.fn, p.openFn))) : null;
  if (did) return did.now ? `You do this at ${did.name}.` : `You did this at ${did.name}.`;
  const kin = best(seats.filter((s) => same(s.industry, p.industry)));
  return kin ? `Same industry as ${kin.name}, your ${kin.now ? "client" : "past client"}.` : null;
}
