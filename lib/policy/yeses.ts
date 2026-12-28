/**
 * Each yes a member gave for Merlin to send words of theirs to Anthropic, and taking it back (Settings, Privacy; owner, Dec 28,
 * 2026). A yes is asked where the thing is used and kept with its time by that part: proposals and workflows share one, and
 * replies in Messages, case studies, the resume at set-up and SOWs in Money each have their own. Taken back, that part asks
 * again before its next request. Nothing it made is deleted: a draft or a saved case stays the member's.
 *
 * The words beside a yes name Anthropic since Dec 28, 2026. A yes given under them is kept with NAMED after its time. One from
 * before is kept too and shows in Settings, but it counts for no new request: the next use asks once more (saysWho).
 *
 * A page sends the name of the words it had on screen (ASKED), and only while they were on screen; a plain "yes" from a page
 * opened before these words is not taken (saidYes). A connected app carries the member's own answer to the same words.
 */
import type { State } from "../table";

const NAMED = " Anthropic named";
/** What is kept of a yes given now, to words that name Anthropic. */
export const yesNow = (nowMs: number): string => new Date(nowMs).toISOString() + NAMED;
/** This yes was given to words that name who gets the text. */
export const saysWho = (yes: string | undefined): boolean => !!yes?.endsWith(NAMED);

export type YesId = "drafts" | "messages" | "evidence" | "resume" | "sow";
/** The member's words for each, in the order Settings shows them. */
export const YES_WORDS: Record<YesId, string> = {
  drafts: "Proposals and workflows",
  messages: "Replies in Messages",
  evidence: "Case studies",
  resume: "Your resume",
  sow: "Your SOWs",
};
/** The words now beside each yes, by name: a page sends this with the member's tap. New words that say more need a new name. */
export const ASKED: Record<Exclude<YesId, "sow">, string> = { drafts: "drafts-2", messages: "messages-2", evidence: "evidence-2", resume: "resume-2" };
/** The member said yes to the words Merlin shows now. */
export const saidYes = (id: Exclude<YesId, "sow">, x: unknown): boolean => x === ASKED[id];
/** To a page opened before these words, which can't show them. */
export const askWords = (words: string, x: unknown): string => (x === undefined || x === false ? words : "Merlin's words about Anthropic are new. Refresh the page, then try again.");
export const YES_IDS = Object.keys(YES_WORDS) as YesId[];
export const isYesId = (x: unknown): x is YesId => YES_IDS.includes(x as YesId);

const kept = { drafts: "aiDrafts", messages: "messageAi", evidence: "evidenceAi", resume: "auditAi" } as const;

/** The yeses this member has given and not taken back. */
export const yesesOf = (s: State, memberId: string): YesId[] => YES_IDS.filter((id) => (id === "sow" ? !!s.money?.[memberId]?.agreedAt : !!s[kept[id]]?.[memberId]));

/** The ones among them given to the words that didn't name Anthropic: asked once more at the next use. SOWs always named it. */
export const yesesAgain = (s: State, memberId: string): YesId[] => yesesOf(s, memberId).filter((id) => id !== "sow" && !saysWho(s[kept[id]]?.[memberId]));

/** Takes one back, inside a save. False: there was none. */
export function takeYesBack(s: State, memberId: string, id: YesId): boolean {
  if (!yesesOf(s, memberId).includes(id)) return false;
  if (id === "sow") delete s.money![memberId].agreedAt;
  else delete s[kept[id]]![memberId];
  return true;
}

/** Workflows run with nobody there to ask, so their page asks (app/post/YesAgain.tsx). Inside a save. One already given keeps its time. */
export function sayAgain(s: State, memberId: string, nowMs: number): void {
  if (!saysWho(s.aiDrafts?.[memberId])) (s.aiDrafts ??= {})[memberId] = yesNow(nowMs);
}
