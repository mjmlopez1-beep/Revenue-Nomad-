/**
 * One start-up log line, counts only, before "Are these yours?" changes who a seat on file belongs to (the claim change replaces
 * this file with lib/table.ts seatKeepCounts). Worked out by the new rule on what members have today, and read only: it changes
 * nothing a member sees and writes nothing.
 *
 *  - keep: signed-in members with a seat of theirs, or whose record on file is on their card and has their sign-in address.
 *  - asked: members whose card has seats only because a name on file is the same as theirs. Those go back to being asked.
 */
import { fractionalInternals as F, tableInternals as T, type Seed, type State } from "./table";
import { STARTER_BY, starterPersonId } from "./starter/types";
import { ownInvitesOnly } from "./ownsites/types";
import { sameName } from "./personName";

export interface SeatCounts {
  keep: number;
  byEmail: number;
  asked: number;
  askedSeats: number;
}

export function seatKeepCounts(seed: Seed, s: State): SeatCounts {
  const g = F.viewGraph(seed, s);
  const idx = T.memberIndex(seed, s);
  const { groups } = F.personIndex(g, s);
  const found = F.foundOf(seed, s, g);
  const real = (id: string) => T.signedIn(s, idx, id) && !idx.test.has(id);
  const keep = new Set(groups.flatMap((x) => (x.member && real(x.member) ? [x.member] : [])));
  const byEmail = new Set<string>();
  const asked = new Set<string>();
  let askedSeats = 0;
  const seats = new Set([...found.keys()].flatMap((gi) => groups[gi].seats));
  const keys = new Map<string, string>();
  for (const e of seed.engagements) if (seats.has(e.id) && e.holderKey) keys.set(e.id, e.holderKey);
  const cos = new Set([...seats].map((x) => g.engagements.get(x)?.companyId));
  const people = [...g.contacts.values()].filter((p) => cos.has(p.companyId) && !p.own);
  for (const [gi, id] of found) {
    if (!real(id)) continue;
    const m = idx.byId.get(id);
    const proven = idx.seedIds.has(id) || !!s.members.find((x) => x.id === id)?.proven;
    // The same addresses the claim change trusts: Merlin's starter set, the person's own site, and a contact it holds or two members gave. Never one from a member's Google.
    const held = (raw: unknown) => proven && !!m && typeof raw === "string" && T.inboxKey(raw.trim().toLowerCase()) === T.inboxKey(m.email);
    const vouched = (key: string, v: { status: string; by: string } | null | undefined) =>
      !!v && v.status === "live" && (T.isSystem(v.by) || v.by === STARTER_BY || (v.by !== id && (s.verifications[key] ?? []).some((x) => x !== v.by && x !== id)));
    const mail = groups[gi].seats.some((x) => {
      const k = `${starterPersonId(x)}.email`;
      if (vouched(k, s.values[k]) && held(s.values[k].value)) return true;
      const own = s.ownEmails?.[keys.get(x) ?? ""];
      if (own && !own.pending && !own.prospect && !ownInvitesOnly(own) && held(own.email)) return true;
      const e = g.engagements.get(x);
      const name = T.valueOf(e, s, "operator")?.value;
      return people.some((p) => {
        if (!name || p.companyId !== e?.companyId) return false;
        const n = T.valueOf(p, s, "name");
        const v = T.valueOf(p, s, "email");
        return !!n && n.status === "live" && sameName(name, n.value) && vouched(`${p.id}.email`, v) && held(v!.value);
      });
    });
    if (mail) {
      keep.add(id);
      byEmail.add(id);
    } else {
      asked.add(id);
      askedSeats += groups[gi].seats.filter((x) => T.valueOf(g.engagements.get(x), s, "operator")?.pub).length;
    }
  }
  return { keep: keep.size, byEmail: byEmail.size, asked: asked.size, askedSeats };
}

export const seatCountLine = (k: SeatCounts, ms: number): string =>
  `seat claims (count only, nothing changed): ${k.keep} members would keep their seats (${k.byEmail} by the email on file); ${k.asked} members would be asked again about ${k.askedSeats} seats matched by name alone; ${Math.round(ms)} ms`;
