/**
 * Each yes a member gave for Merlin to send words of theirs to Anthropic, and taking it back (Settings, Privacy; owner, Dec 28,
 * 2026). A yes is asked where the thing is used and kept with its time by that part: proposals and workflows share one, and
 * replies in Messages, case studies, the resume at set-up and SOWs in Money each have their own. Taken back, that part asks
 * again before its next request. Nothing it made is deleted: a draft or a saved case stays the member's.
 */
import type { State } from "../table";

export type YesId = "drafts" | "messages" | "evidence" | "resume" | "sow";
/** The member's words for each, in the order Settings shows them. */
export const YES_WORDS: Record<YesId, string> = {
  drafts: "Proposals and workflows",
  messages: "Replies in Messages",
  evidence: "Case studies",
  resume: "Your resume",
  sow: "Your SOWs",
};
export const YES_IDS = Object.keys(YES_WORDS) as YesId[];
export const isYesId = (x: unknown): x is YesId => YES_IDS.includes(x as YesId);

const kept = { drafts: "aiDrafts", messages: "messageAi", evidence: "evidenceAi", resume: "auditAi" } as const;

/** The yeses this member has given and not taken back. */
export const yesesOf = (s: State, memberId: string): YesId[] => YES_IDS.filter((id) => (id === "sow" ? !!s.money?.[memberId]?.agreedAt : !!s[kept[id]]?.[memberId]));

/** Takes one back, inside a save. False: there was none. */
export function takeYesBack(s: State, memberId: string, id: YesId): boolean {
  if (!yesesOf(s, memberId).includes(id)) return false;
  if (id === "sow") delete s.money![memberId].agreedAt;
  else delete s[kept[id]]![memberId];
  return true;
}
