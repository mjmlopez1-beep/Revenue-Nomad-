"use client";

/** useRecipientEmail: the one lookup of a note's address (recipientModel.ts), with what the page has. */
import { useEffect, useMemo } from "react";
import { loadKnown, useKnown } from "./network/usePaths";
import { clayValueOf, useClay } from "./clayClient";
import { useAppMaybe } from "./shell/pages";
import { clayTargetOf, emailWaysOf, findsEmail, heldEmailOf, recipientEmail, type ClayTarget, type EmailWays, type Recipient } from "./recipientModel";
import type { Move } from "@/lib/moves";
import { mailAddress } from "@/lib/moveNote";
import { nameKey } from "./ui3/coIntel";
import { clayNeverOf } from "./ui3/personModel";

export { RECIPIENT_WORDS, clayTargetOf, emailWaysOf, findsEmail, recipientEmail, type ClayTarget, type EmailWays, type Recipient, type RecipientFrom } from "./recipientModel";

/** Who the member knows is read again for a named person at most this often, however many cards ask. */
const ASK_AGAIN_MS = 15_000;
let askedAt = 0;
/** The same, with what the page has: the member's contacts, the company's records and what their Clay found. */
export function useRecipientEmail(o: { given?: string | null; companyId?: string | null; name?: string | null; personId?: string | null; /** Who Enrich with Clay looks up for them (useClayTarget): what it found fills To. */ clayAt?: ClayTarget | null }): Recipient | null {
  const known = useKnown().known?.people ?? null;
  const { mine } = useClay();
  const app = useAppMaybe();
  const i = o.companyId ? app?.byId.get(o.companyId) ?? null : null;
  const ck = o.clayAt ? `${o.clayAt.kind}:${o.clayAt.id}` : null;
  const found = useMemo(() => {
    const record = o.personId && i ? i.people.find((x) => x.p.id === o.personId)?.p ?? null : null;
    const r = recipientEmail({
      given: o.given,
      known,
      companyId: o.companyId,
      name: o.name,
      record,
      personId: o.personId,
      people: i?.c.hidden ? null : i?.people ?? null,
      clay: (id) => clayValueOf(mine, "p", id, "email"),
    });
    if (r || !o.clayAt) return r;
    const cl = mailAddress(clayValueOf(mine, o.clayAt.kind, o.clayAt.id, "email"));
    return cl ? { email: cl, from: "clay" as const } : null;
  }, [o.given, o.companyId, o.name, o.personId, known, mine, i, ck]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nothing found for a named person: the member's contacts may predate a company they just opened (a locked company's
  // contacts are a count only), so read them again once for this person; what arrives fills To.
  const ask = !found && !o.given && !!o.name && !!o.companyId ? `${o.companyId}|${o.name}` : null;
  useEffect(() => {
    if (!ask || asked.has(ask)) return;
    asked.add(ask);
    // Once for a whole list of cards, not once each (2026-12-07: a list of people fired thirty reads at once).
    if (Date.now() - askedAt < ASK_AGAIN_MS) return;
    askedAt = Date.now();
    void loadKnown(true);
  }, [ask]);
  return found;
}
/**
 * Who Enrich with Clay looks up for a note's person (recipientModel.ts clayTargetOf), with what the page has: the
 * company's records (never at a locked company) and the member's own contacts. Null when Clay has nobody to look up; at a
 * company in California, outside the US or with no HQ on file it carries `never`, so the button shows off with why.
 */
export function useClayTarget(o: { companyId?: string | null; name?: string | null; personId?: string | null; seatId?: string | null }): ClayTarget | null {
  const known = useKnown().known?.people ?? null;
  const app = useAppMaybe();
  const i = o.companyId ? app?.byId.get(o.companyId) ?? null : null;
  const byId = app?.byId;
  const t = useMemo(() => {
    const x = clayTargetOf({ companyId: o.companyId, name: o.name, personId: o.personId, seatId: o.seatId, known, people: i?.c.hidden ? null : i?.people ?? null });
    // Never offered where Clay is never asked: a company in California, outside the US, or one Merlin can't place
    // (personModel.ts clayNeverOf, the person card's rule). The server checks again, with the person's own location.
    const at = x?.at ? byId?.get(x.at) ?? null : null;
    if (!x || !at || at.c.hidden) return null;
    // Someone Merlin never sends to Clay still gets the button, switched off with the reason (owner beta, Dec 2026).
    const never = clayNeverOf({ country: at.c.country ?? null, region: at.c.region ?? null });
    return never ? { ...x, never } : x;
  }, [o.companyId, o.name, o.personId, o.seatId, known, i, byId]);
  // The same target from one read to the next keeps its identity (a dependency elsewhere).
  const k = t ? `${t.kind}:${t.id}:${t.never ?? ""}` : null;
  return useMemo(() => t, [k]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** People whose contacts were read again once already in this page's life. */
const asked = new Set<string>();

/**
 * The ways to get a note's missing email (recipientModel.ts emailWaysOf), for a move and the name its note is to: the one
 * answer the note's sheet (MoveNote, NoEmail's sheet look) and the button that opens it (Home's first move) both read, so a
 * button never says "Find Dana's email" over a sheet that can't. `finds`: the sheet can look for it (the email finder, or
 * the member's connected Clay for someone Merlin may send).
 */
export function useEmailWays(move: Pick<Move, "id" | "hidden" | "way"> | null, name: string | null | undefined): EmailWays & { finds: boolean; clayConnected: boolean } {
  const m = move ?? NO_MOVE;
  const way = m.way;
  const holder = way.kind === "holder" && !!way.name && !way.member ? way : null;
  const clayAt = useClayTarget({
    companyId: m.id,
    name: way.kind === "know" || way.kind === "buyer" || holder ? name ?? null : null,
    personId: way.kind === "buyer" && way.name ? way.personId : null,
    seatId: holder ? holder.seatId : null,
  });
  const app = useAppMaybe();
  const i = app?.byId.get(m.id) ?? null;
  const { status } = useClay();
  const clayConnected = !!status?.on && !!status.connected && !status.broken;
  const personId = way.kind === "buyer" ? way.personId : way.kind === "know" ? way.person.record ?? null : null;
  const lockedByMove = way.kind === "buyer" && way.email === "locked";
  const hidden = !move || !!m.hidden || !!i?.c.hidden;
  // A named buyer with no email on file: the member may add it (their record's own editor), as the move says.
  const emptyByMove = way.kind === "buyer" && !!way.name && way.email === null;
  const people = i?.people ?? null;
  return useMemo(() => {
    const w = emailWaysOf({ companyId: m.id, hidden, personId, lockedByMove, emptyByMove, people, clayAt });
    return { ...w, finds: findsEmail(w, clayConnected), clayConnected };
  }, [m.id, hidden, personId, lockedByMove, emptyByMove, people, clayAt, clayConnected]);
}
/** No move yet (Home before its lead is known): nothing is offered. */
const NO_MOVE: Pick<Move, "id" | "hidden" | "way"> = { id: "", hidden: true, way: { kind: "none" } };

/** heldEmailOf with what the page has: the record whose email Merlin holds locked for this person, or null. No company given: the one the member's own contact of that name is at. */
export function useHeldEmail(o: { companyId?: string | null; name?: string | null; personId?: string | null }): string | null {
  const known = useKnown().known?.people ?? null;
  const app = useAppMaybe();
  const nk = nameKey(o.name);
  const at = o.companyId ?? (nk ? known?.find((k) => !k.away && !!k.record && nameKey(k.name) === nk)?.company : null) ?? null;
  const i = at ? app?.byId.get(at) ?? null : null;
  return useMemo(() => (i ? heldEmailOf({ hidden: !!i.c.hidden, companyId: at, name: o.name, personId: o.personId, people: i.people, known }) : null), [i, at, o.name, o.personId, known]);
}
