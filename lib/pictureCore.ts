/**
 * A member's picture as a page gets it (lib/avatar.ts Pic), from what their profile keeps. No
 * Node imports and no table: lib/table.ts, lib/fractionals.ts and lib/messages read it the same way.
 *
 * The rule: the Nomad variant is always there (the one they picked, else the one their id picks).
 * A headshot or a company logo goes out only where `show` says the viewer sees their name: never
 * where the name is hidden, never on a locked record, never past an opt-out.
 */
import { avatarIndex, avIndexOk, type Pic } from "./avatar";

export type StoredPicture = { kind: "set"; n: number } | { kind: "photo"; v: string } | { kind: "logo"; co: string };

/** The headshot's address: the member's public id and the version, so a new upload is a new address. */
export const photoPath = (memberPub: string, v: string) => `/api/picture/${encodeURIComponent(memberPub)}?v=${encodeURIComponent(v)}`;

/**
 * `pub` turns an internal id (a member's, a company's) into its public one.
 * `show`: the viewer sees this member's name here (or it is the member themself).
 */
export function picFor(picture: StoredPicture | undefined | null, memberId: string, show: boolean, pub: (id: string) => string): Pic {
  const n = picture?.kind === "set" && avIndexOk(picture.n) ? picture.n : avatarIndex(memberId);
  if (!show || !picture) return { n };
  if (picture.kind === "photo") return { n, src: photoPath(pub(memberId), picture.v) };
  if (picture.kind === "logo") return { n, src: `/api/logo/${pub(picture.co)}`, logo: true };
  return { n };
}

/** What photoShows reads of the state (lib/table.ts State has these). */
export interface PicState {
  profiles: Record<string, { nameHidden?: boolean; fractionals?: boolean; picture?: StoredPicture } | undefined>;
  closures?: Record<string, unknown>;
  blocks?: Record<string, string[]>;
  conversations?: { a: string; b: string }[];
}

/**
 * Whether `viewer` sees `owner`'s name where an uploaded picture would show: their own; or a member
 * who doesn't hide their name, hasn't closed their account, hasn't blocked either way, and is in the
 * Fractionals directory or already talks with the viewer.
 */
export function photoShows(s: PicState, owner: string, viewer: string): boolean {
  if (owner === viewer) return true;
  const prof = s.profiles[owner];
  if (!prof || prof.nameHidden || s.closures?.[owner]) return false;
  if ((s.blocks?.[owner] ?? []).includes(viewer) || (s.blocks?.[viewer] ?? []).includes(owner)) return false;
  if (prof.fractionals === true) return true;
  return (s.conversations ?? []).some((c) => (c.a === owner && c.b === viewer) || (c.a === viewer && c.b === owner));
}
