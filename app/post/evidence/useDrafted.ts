"use client";
/**
 * "Used in N drafts this week" (Evidence Bank): when the app drafts an outreach note whose proof is one of the member's
 * ready case studies (a fact cited as "evidence:<id>", lib/outreachStory.ts), it tells the server once (POST op
 * "drafted"). The server counts a case once per company a UTC day; this page asks once per company and case a session.
 * Nothing about the note itself is sent: only the case ids and the company id.
 */
import { useEffect } from "react";
import { drafted } from "./api";

const asked = new Set<string>();

/** The case ids a draft's facts rest on. */
export const caseIdsOf = (facts: readonly { field?: string | null }[] | null | undefined): string[] => [...new Set((facts ?? []).map((f) => /^evidence:(.+)$/.exec(String(f.field ?? ""))?.[1]).filter((x): x is string => !!x))];

export function useDraftedPing(facts: readonly { field?: string | null }[] | null | undefined, companyId: string | null | undefined, on = true) {
  const ids = caseIdsOf(facts).sort().join(",");
  useEffect(() => {
    if (!on || !ids || !companyId) return;
    const k = `${new Date().toISOString().slice(0, 10)}:${companyId}:${ids}`;
    if (asked.has(k)) return;
    asked.add(k);
    void drafted(ids.split(","), companyId);
  }, [on, ids, companyId]);
}
