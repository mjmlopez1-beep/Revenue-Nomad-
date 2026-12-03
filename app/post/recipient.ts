"use client";

/** useRecipientEmail: the one lookup of a note's address (recipientModel.ts), with what the page has. */
import { useEffect, useMemo } from "react";
import { loadKnown, useKnown } from "./network/usePaths";
import { clayValueOf, useClay } from "./clayClient";
import { useAppMaybe } from "./shell/pages";
import { recipientEmail, type Recipient } from "./recipientModel";

export { RECIPIENT_WORDS, recipientEmail, type Recipient, type RecipientFrom } from "./recipientModel";

/** The same, with what the page has: the member's contacts, the company's records and what their Clay found. */
export function useRecipientEmail(o: { given?: string | null; companyId?: string | null; name?: string | null; personId?: string | null }): Recipient | null {
  const known = useKnown().known?.people ?? null;
  const { mine } = useClay();
  const app = useAppMaybe();
  const i = o.companyId ? app?.byId.get(o.companyId) ?? null : null;
  const found = useMemo(() => {
    const record = o.personId && i ? i.people.find((x) => x.p.id === o.personId)?.p ?? null : null;
    return recipientEmail({
      given: o.given,
      known,
      companyId: o.companyId,
      name: o.name,
      record,
      personId: o.personId,
      people: i?.c.hidden ? null : i?.people ?? null,
      clay: (id) => clayValueOf(mine, "p", id, "email"),
    });
  }, [o.given, o.companyId, o.name, o.personId, known, mine, i]);
  // Nothing found for a named person: the member's contacts may predate a company they just opened (a locked company's
  // contacts are a count only), so read them again once for this person; what arrives fills To.
  const ask = !found && !o.given && !!o.name && !!o.companyId ? `${o.companyId}|${o.name}` : null;
  useEffect(() => {
    if (!ask || asked.has(ask)) return;
    asked.add(ask);
    void loadKnown(true);
  }, [ask]);
  return found;
}
/** People whose contacts were read again once already in this page's life. */
const asked = new Set<string>();
