/**
 * The logos beside one of the member's own contacts (lib/sourceMarks.ts), worked out where the contact is known and sent with the
 * way in it opens. RN_TABLES2 only: without it nothing of this is sent. Google waiting to be connected again counts as not connected.
 */
import { tables2For, type Member, type Seed, type State } from "../table";
import { sourceMarks, type SourceMark } from "../sourceMarks";
import { networkOn, type MemberNetwork } from "../google/types";
import type { Contact } from "./find";

export function marksOf(seed: Seed, s: State, m: Member, c: Contact | null | undefined): { marks?: SourceMark[] } {
  if (!c || !tables2For(seed, s, m)) return {};
  const google = networkOn() ? (s as State & { network?: Record<string, MemberNetwork> }).network?.[m.id]?.google : undefined;
  const marks = sourceMarks({ src: c.src, gsrc: c.gsrc, app: c.app, off: google && google.status !== "reconnect" && !google.goneAt ? [] : ["google"] });
  return marks.length ? { marks } : {};
}
