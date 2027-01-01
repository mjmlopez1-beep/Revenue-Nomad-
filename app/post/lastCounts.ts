/**
 * The counts last shown in the sidebar and on the bell, kept in this browser for the member (owner audit 2026-12-10,
 * UX-5: on every full load the sidebar's counts and the bell's badge vanished, then came back seconds later).
 *
 * A count the page cannot know yet (its read is on its way) shows the one last shown, here or on the previous page
 * load. The moment the read lands the real one takes its place and is kept. These are the member's own numbers as
 * Merlin last worked them out, never made up, and never shown for another member (the key carries the member's id).
 * Nothing but small numbers is kept.
 */
const KEY = (member: string) => `tp_counts_${member}`;
type Kept = Record<string, number | null>;
const mem = new Map<string, Kept>();

function all(member: string): Kept {
  let k = mem.get(member);
  if (k) return k;
  k = {};
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY(member));
    const j: unknown = raw ? JSON.parse(raw) : null;
    if (j && typeof j === "object") for (const [name, n] of Object.entries(j as Record<string, unknown>)) if (typeof n === "number" && Number.isFinite(n) && n >= 0) k[name] = n;
  } catch {}
  mem.set(member, k);
  return k;
}

/** The count last kept under `name`, or null when there is none. */
export function lastCount(member: string | null | undefined, name: string): number | null {
  return member ? all(member)[name] ?? null : null;
}

/** Keep `n` as the count last shown under `name` (null: there is none to show). */
export function keepCount(member: string | null | undefined, name: string, n: number | null | undefined): void {
  if (!member) return;
  const k = all(member);
  const v = typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  if ((k[name] ?? null) === v) return;
  if (v == null) delete k[name];
  else k[name] = v;
  try {
    localStorage.setItem(KEY(member), JSON.stringify(k));
  } catch {}
}

/**
 * The count to draw: the live one once it is known (`known`), else the one last shown. Pure, so the checks read it.
 */
export const shownCount = (known: boolean, live: number | null | undefined, last: number | null): number | null => (known ? live ?? null : last);
