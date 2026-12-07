"use client";

/** useRecipientEmail: the one lookup of a note's address (recipientModel.ts), with what the page has. */
import { useEffect, useMemo } from "react";
import { loadKnown, useKnown } from "./network/usePaths";
import { clayValueOf, useClay } from "./clayClient";
import { useAppMaybe } from "./shell/pages";
import { clayTargetOf, recipientEmail, type ClayTarget, type Recipient } from "./recipientModel";
import { mailAddress } from "@/lib/moveNote";
import { clayNeverOf } from "./ui3/personModel";

export { RECIPIENT_WORDS, clayTargetOf, recipientEmail, type ClayTarget, type Recipient, type RecipientFrom } from "./recipientModel";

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
export function useClayTarget(o: { companyId?: string | null; name?: string | null; personId?: string | null }): ClayTarget | null {
  const known = useKnown().known?.people ?? null;
  const app = useAppMaybe();
  const i = o.companyId ? app?.byId.get(o.companyId) ?? null : null;
  const byId = app?.byId;
  const t = useMemo(() => {
    const x = clayTargetOf({ companyId: o.companyId, name: o.name, personId: o.personId, known, people: i?.c.hidden ? null : i?.people ?? null });
    // Never offered where Clay is never asked: a company in California, outside the US, or one Merlin can't place
    // (personModel.ts clayNeverOf, the person card's rule). The server checks again, with the person's own location.
    const at = x?.at ? byId?.get(x.at) ?? null : null;
    if (!x || !at || at.c.hidden) return null;
    // Someone Merlin never sends to Clay still gets the button, switched off with the reason (owner beta, Dec 2026).
    const never = clayNeverOf({ country: at.c.country ?? null, region: at.c.region ?? null });
    return never ? { ...x, never } : x;
  }, [o.companyId, o.name, o.personId, known, i, byId]);
  // The same target from one read to the next keeps its identity (a dependency elsewhere).
  const k = t ? `${t.kind}:${t.id}:${t.never ?? ""}` : null;
  return useMemo(() => t, [k]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** People whose contacts were read again once already in this page's life. */
const asked = new Set<string>();
