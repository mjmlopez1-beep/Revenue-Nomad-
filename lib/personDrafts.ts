/**
 * The one drafted note to a person, shared by every page that drafts to them: Warm Paths (a way
 * in, Request an intro, a past fractional), the company page (its people, its past fractionals)
 * and the person card all open the same note for the same person. Merlin drafts it from a
 * template in the member's voice (lib/moveNote.ts draftNote, lib/voice.ts); what the member
 * changes is kept here, so the next page that drafts to that person opens it as they left it.
 *
 * State.personDrafts[memberId][key], where the key is personDraftKey: the company the note is
 * about (its public id) and the person's name, loosely ("ana ruiz"). Private to the member, the
 * way their notes on companies are: never in another member's view, the shared table, a
 * connector's answer, an admin's panel or the export, and an account's purge deletes them.
 * Nothing here sends anything: the member sends it from their own mail, with their own tap.
 *
 * Pure (no Node imports): lib/table.ts runs the action, the pages read the key.
 */

export interface PersonDraft {
  subject: string;
  body: string;
  /** When it was last changed (ISO). */
  at: string;
}

/** By member id, then personDraftKey. */
export type PersonDraftsState = Record<string, Record<string, PersonDraft>>;

/** What one member keeps at most: drafts in all, characters in a subject and a note (MoveNote's own limits). */
export const PERSON_DRAFT_LIMITS = { drafts: 300, subject: 160, body: 2000 } as const;

export class PersonDraftProblem extends Error {}

/** A name compared loosely: case, accents and spacing aside (app/post/ui3/coIntel.ts nameKey, kept the same). */
const loose = (s: string | null | undefined) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The key for a note to `name` about the company `companyId` (a public id). Null without a name. */
export function personDraftKey(companyId: string | null | undefined, name: string | null | undefined): string | null {
  const n = loose(name).slice(0, 80);
  const c = String(companyId ?? "").trim();
  if (!n || !c || !/^[a-z]_[A-Za-z0-9_-]{2,60}$/.test(c)) return null;
  return `${c}|${n}`;
}

/** The name in a key, as personDraftKey spells it, and a name spelled that way. */
export const draftName = (key: string): string => key.slice(key.indexOf("|") + 1);
export const asDraftName = (name: string): string => loose(name).slice(0, 80);

/** A key in the shape personDraftKey makes. */
export const DRAFT_KEY_RE = /^[a-z]_[A-Za-z0-9_-]{2,60}\|[a-z0-9 ]{1,80}$/;

const clean = (raw: unknown, max: number, lines: boolean): string => {
  if (typeof raw !== "string") return "";
  let t = raw.replace(/\r\n?/g, "\n");
  // eslint-disable-next-line no-control-regex
  t = t.replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "");
  if (!lines) t = t.replace(/\s+/g, " ");
  const chars = [...t.trim()];
  return chars.length > max ? chars.slice(0, max).join("").trimEnd() : t.trim();
};

/**
 * Keep the member's draft (op "save"), or let it go back to Merlin's (op "clear"). Answers the
 * draft as kept, or null once cleared. An empty note is a clear. At the limit, the oldest goes.
 */
export function savePersonDraft(all: PersonDraftsState, memberId: string, a: { op?: unknown; key?: unknown; subject?: unknown; body?: unknown }, now: string): PersonDraft | null {
  const key = typeof a.key === "string" ? a.key : "";
  if (!DRAFT_KEY_RE.test(key)) throw new PersonDraftProblem("That note isn't to anyone Merlin can tell. Open it from the person again.");
  const mine = (all[memberId] ??= {});
  if (a.op === "clear") {
    delete mine[key];
    if (!Object.keys(mine).length) delete all[memberId];
    return null;
  }
  if (a.op !== "save") throw new PersonDraftProblem("That didn't go through. Refresh the page and try again.");
  const subject = clean(a.subject, PERSON_DRAFT_LIMITS.subject, false);
  const body = clean(a.body, PERSON_DRAFT_LIMITS.body, true);
  if (!body && !subject) {
    delete mine[key];
    if (!Object.keys(mine).length) delete all[memberId];
    return null;
  }
  mine[key] = { subject, body, at: now };
  const keys = Object.keys(mine);
  if (keys.length > PERSON_DRAFT_LIMITS.drafts)
    keys
      .sort((x, y) => mine[x].at.localeCompare(mine[y].at))
      .slice(0, keys.length - PERSON_DRAFT_LIMITS.drafts)
      .forEach((k) => delete mine[k]);
  return { ...mine[key] };
}

/** A member's drafts, as copies (only ever for that member). */
export function personDraftsOf(all: PersonDraftsState | undefined, memberId: string): Record<string, PersonDraft> {
  return Object.fromEntries(Object.entries(all?.[memberId] ?? {}).map(([k, v]) => [k, { ...v }]));
}
