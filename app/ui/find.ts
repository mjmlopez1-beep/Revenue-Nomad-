"use client";

/**
 * Finding a company by its exact name or website (GET /api/table?find=). The server answers with
 * the company named for this answer only (CompanyRec.found): the page shows it in the search that
 * asked and the record opened from it, never in a table, and drops it when the search changes.
 * A part of a name finds nothing and says nothing about how many companies start with it.
 *
 * Lookups are limited (a day's misses, a minute's lookups), so typing never spends them by itself:
 * a box asks when the member presses Enter or picks Look up, or, where the box allows it, after a
 * longer pause on text that reads as a whole name or a website (`auto`). An answer is kept for the
 * session, so the same text never asks twice.
 */
import { useEffect, useRef, useState } from "react";
import type { CompanyRec } from "@/lib/tableTypes";
import { FIND_MIN } from "@/lib/tableFields";
import { errorText } from "./shared";

/**
 * What a lookup came to. `recs`: the companies found (named). `none`: no exact match (the server's words).
 * `error`: a refusal in the server's words (the day's limit, too many a minute), or `retry` when Merlin couldn't be reached.
 */
export type Found = { q: string; recs: CompanyRec[]; none?: string; error?: string; retry?: boolean };

/** Said when the lookup never reached Merlin (no connection). */
export const FIND_OFFLINE = "Merlin couldn't check that name just now. Check your connection, then try again.";

/** Answers this session, by the text asked (lowercase). Refusals and failures are not kept. */
const answers = new Map<string, Found>();
const keyOf = (q: string) => q.trim().toLowerCase();
/** The member just named a company somewhere: a name nobody had a moment ago may be there now. */
export const forgetFound = (): void => answers.clear();

/** Ask the server once. A text shorter than FIND_MIN asks nothing. */
export async function findCompany(text: string): Promise<Found | null> {
  const q = text.trim();
  if (q.length < FIND_MIN) return null;
  try {
    const res = await fetch(`/api/table?find=${encodeURIComponent(q)}`, { cache: "no-store" });
    const j = (await res.json().catch(() => ({}))) as { companies?: CompanyRec[]; found?: string; message?: string; error?: string };
    if (!res.ok) return { q, recs: [], error: errorText(res.status, j.error, "That didn't go through. Try again in a moment.") };
    const f: Found = j.found === "none" ? { q, recs: [], none: j.message ?? "No company with that exact name or website." } : { q, recs: (j.companies ?? []).filter((c) => c && c.id) };
    answers.set(keyOf(q), f);
    if (answers.size > 200) answers.delete(answers.keys().next().value as string);
    return f;
  } catch {
    return { q, recs: [], error: FIND_OFFLINE, retry: true };
  }
}

/** A website or a LinkedIn company page, as typed ("acme.com", "https://www.acme.com/about"). */
export const looksLikeSite = (t: string) => /^(?:https?:\/\/)?(?:www\.)?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(t.trim());
/** Text that reads as a company's whole name or its website: a website, or two words or more with a real last word. */
export const looksLikeFullName = (t: string) => {
  const s = t.trim();
  if (looksLikeSite(s)) return true;
  const w = s.split(/\s+/);
  return w.length >= 2 && w[w.length - 1].length >= 2 && s.replace(/[^\p{L}\p{N}]/gu, "").length >= 6;
};

/**
 * The lookup for a search box: at once when `now` changes (Enter, or Look up), or after a pause
 * while `on` (the text matches nothing on screen) when `auto` allows this text (default: any). A
 * pause never asks for a text that is the start of one already asked (deleting letters), and never
 * twice for the same text. The answer stands while the text is the one it was for. The second value
 * asks again (a repeat the same day costs nothing), for a record that changed or after a failure.
 */
export function useExactFind(text: string, on: boolean, now = 0, delay = 700, auto?: (q: string) => boolean): [Found | null, () => void, boolean] {
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const seq = useRef(0);
  const asked = useRef<string[]>([]);
  const q = text.trim();
  const ask = (t: string, fresh = false) => {
    const kept = !fresh ? answers.get(keyOf(t)) : undefined;
    if (kept) return setFound(kept);
    const n = ++seq.current;
    asked.current = [keyOf(t), ...asked.current.filter((x) => x !== keyOf(t))].slice(0, 20);
    setBusy(t);
    void findCompany(t).then((f) => {
      if (n !== seq.current) return;
      setBusy(null);
      if (f) setFound(f);
    });
  };
  useEffect(() => {
    if (found && found.q !== q) setFound(null);
    if (!on || q.length < FIND_MIN || (found && found.q === q)) return;
    const kept = answers.get(keyOf(q));
    if (kept) return void setFound(kept);
    if (auto && !auto(q)) return;
    const k = keyOf(q);
    if (asked.current.some((x) => x.startsWith(k))) return;
    const h = setTimeout(() => ask(q), delay);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, on]);
  useEffect(() => {
    if (now && q.length >= FIND_MIN && !(found && found.q === q && !found.error)) ask(q, !!found?.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  // In the pause before it asks, the box is looking too: nothing is said or offered as if the answer were in.
  const soon = on && q.length >= FIND_MIN && found?.q !== q && !answers.has(keyOf(q)) && (!auto || auto(q)) && !asked.current.some((x) => x.startsWith(keyOf(q)));
  return [found && found.q === q ? found : null, () => void (q.length >= FIND_MIN && ask(q, true)), soon || (busy !== null && busy === q)];
}

/** The longest "Add <company> to Merlin" waits for the look-up by exact name. */
export const ADD_HOLD_MS = 5_000;
/**
 * Whether to hold "Add <company> to Merlin" back: while its name is being looked up, so a company already on Merlin is never
 * offered as new. A look-up that fails, or has no answer after ADD_HOLD_MS, lets it through: nobody is refused.
 */
export function useAddHold(finding: boolean, q: string): boolean {
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (!finding) return;
    const h = setTimeout(() => setLate(q), ADD_HOLD_MS);
    return () => clearTimeout(h);
  }, [finding, q]);
  return finding && late !== q;
}
