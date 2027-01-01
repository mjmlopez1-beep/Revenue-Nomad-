/**
 * Each yes a member gave for Merlin to send words of theirs to Anthropic, and taking it back (Settings, Privacy; owner, Dec 28,
 * 2026). A yes is asked where the thing is used and kept with its time by that part, one for each use: proposals and
 * changes to them, workflows, replies in Messages, case studies and SOWs in Money. No yes counts for another use. Taken back, that part asks
 * again before its next request. Nothing it made is deleted: a draft or a saved case stays the member's.
 *
 * The words beside a yes name Anthropic since Dec 28, 2026. A yes given under them is kept with NAMED after its time. One from
 * before is kept too and shows in Settings, but it counts for no new request: the next use asks once more (saysWho).
 *
 * Set-up asked for one more, to read a resume. Merlin sends no resume to anyone now, so nothing asks for that yes or uses it. One
 * already given stays in Settings for that member alone, to take back.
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

export type YesId = "drafts" | "workflows" | "messages" | "evidence" | "resume" | "sow";
/** The member's words for each, in the order Settings shows them. */
export const YES_WORDS: Record<YesId, string> = {
  drafts: "Proposals and changes to them",
  workflows: "Workflows, calls included",
  messages: "Replies in Messages",
  evidence: "Case studies",
  resume: "Your resume",
  sow: "Your SOWs",
};
type Asked = Exclude<YesId, "sow" | "resume">;
/** The words now beside each yes, by name: a page sends this with the member's tap. New words that say more need a new name. */
export const ASKED: Record<Asked, string> = { drafts: "drafts-2", workflows: "workflows-1", messages: "messages-2", evidence: "evidence-2" };
/** The member said yes to the words Merlin shows now. */
export const saidYes = (id: Asked, x: unknown): boolean => x === ASKED[id];
/** To a page opened before these words, which can't show them. */
export const askWords = (words: string, x: unknown): string => (x === undefined || x === false ? words : "Merlin's words about Anthropic are new. Refresh the page, then try again.");
export const YES_IDS = Object.keys(YES_WORDS) as YesId[];
export const isYesId = (x: unknown): x is YesId => YES_IDS.includes(x as YesId);

const kept = { drafts: "aiDrafts", workflows: "workflowAi", messages: "messageAi", evidence: "evidenceAi", resume: "auditAi" } as const;

/** The yeses this member has given and not taken back. */
export const yesesOf = (s: State, memberId: string): YesId[] => YES_IDS.filter((id) => (id === "sow" ? !!s.money?.[memberId]?.agreedAt : !!s[kept[id]]?.[memberId]));

/** The ones among them given to the words that didn't name Anthropic: asked once more at the next use. SOWs always named it, and a resume has no next use. */
export const yesesAgain = (s: State, memberId: string): YesId[] => yesesOf(s, memberId).filter((id) => id !== "sow" && id !== "resume" && !saysWho(s[kept[id]]?.[memberId]));

/** Takes one back, inside a save. False: there was none. */
export function takeYesBack(s: State, memberId: string, id: YesId): boolean {
  if (!yesesOf(s, memberId).includes(id)) return false;
  if (id === "sow") delete s.money![memberId].agreedAt;
  else delete s[kept[id]]![memberId];
  return true;
}

/** Has this member said yes for their workflows? A yes on a proposal never counts here. */
export const workflowsYes = (s: Pick<State, "workflowAi">, memberId: string): boolean => saysWho(s.workflowAi?.[memberId]);

/**
 * What the Workflows page asks (app/post/YesAgain.tsx): "again" of someone whose one yes, from before, stood for proposals and workflows
 * both; "new" of anyone else without one. Null: they said yes.
 */
export const workflowsAsk = (s: Pick<State, "workflowAi" | "aiDrafts">, memberId: string): "new" | "again" | null =>
  workflowsYes(s, memberId) ? null : s.aiDrafts?.[memberId] && !saysWho(s.aiDrafts[memberId]) ? "again" : "new";

/** Workflows run with nobody there to ask, so their page asks. Inside a save. One already given keeps its time. */
export function sayForWorkflows(s: State, memberId: string, nowMs: number): void {
  if (!workflowsYes(s, memberId)) (s.workflowAi ??= {})[memberId] = yesNow(nowMs);
}
