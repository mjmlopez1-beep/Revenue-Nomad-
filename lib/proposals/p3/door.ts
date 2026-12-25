/**
 * The two doors on the server that start a proposal without the member on the page (a call that ended,
 * lib/calls/index.ts; a workflow's "Start a proposal" step, lib/workflows/graphRun.ts), while version 3 is on for
 * the member (p3For). Each opens the draft that is there already, else makes one with the builder's own start3 or
 * blank3 (server.ts). Nothing is sent to anyone.
 */
import { loadState, tableInternals as T, type State } from "../../table";
import { MAX_TRANSCRIPT } from "../extract";
import { ProposalProblem, callDraftIn } from "../store";
import type { StoredProposal } from "../types";
import { aiStateOf } from "./ai";
import { blank3, start3, type View3 } from "./server";

export interface Made3 {
  id: string;
  via: "merlin" | "rules";
  /** The draft was there already: it opened instead of a copy. */
  opened: boolean;
}

/** The member's newest version 3 draft that nobody outside has seen: never shared, settled, archived or an amendment. */
const companyDraftIn = (s: State, memberId: string, companyId: string): StoredProposal | null =>
  [...(s.proposals ?? [])].reverse().find((x) => x.memberId === memberId && x.companyPub === companyId && !!x.p3 && !x.sends.length && !x.p3.accepted && !x.p3.marks.hand && !x.p3.archivedAt && !x.p3.amends) ?? null;
const there = (p: StoredProposal): Made3 => ({ id: p.id, via: p.p3!.by === "merlin" ? "merlin" : "rules", opened: true });

export interface DoorCall {
  recorder: string;
  id: string;
  people: { name: string; email?: string }[];
  text: string;
  /** The company's public id, when it is on Merlin. */
  companyId: string | null;
  companyName: string;
  /** The work domain of whoever was on the call from outside, for a company Merlin has no name for, and for its colours. */
  domain: string | null;
}

/** The proposal for a call: its draft if there is one, else start3's outline from the call. Null when version 3 can't start from it (no company known, or too few words). */
export async function callDoor3(m: { id: string; token: string }, c: DoorCall, origin?: string, nowMs = Date.now()): Promise<Made3 | null> {
  const s = await loadState();
  const fromCall = { recorder: c.recorder, id: c.id };
  const had = callDraftIn(s, m.id, fromCall, true);
  if (had) return there(had);
  const text = c.text.trim().slice(0, MAX_TRANSCRIPT);
  if (text.length < 80 || (!c.companyId && !c.companyName && !c.domain)) return null;
  // Nobody is there to say yes: until the member has agreed to Merlin reading a call, the outline is a manual one.
  const ai = aiStateOf(s, m.id, nowMs, true);
  const ask = ai === "consent";
  const args = { text, kind: "call", label: "Your call", ...(c.companyId ? { companyId: c.companyId } : {}), ...(c.domain ? { site: c.domain } : {}), ...(ask ? { manual: true } : {}), call: { ...fromCall, people: c.people } };
  const start = (companyName: string): Promise<View3> => start3(m.token, { ...args, companyName }, origin, nowMs);
  // No name on file: Merlin's reading of the call names the company first, and the domain stands in when it can't.
  const v = await (c.companyId || c.companyName
    ? start(c.companyName)
    : ai === "on"
      ? start("").catch((e) => (e instanceof ProposalProblem && e.status === 400 ? start(c.domain!) : Promise.reject(e)))
      : start(c.domain!));
  if (ask) await T.mutate((d) => {
    const p = (d.proposals ?? []).find((x) => x.id === v.proposal.id && x.memberId === m.id);
    if (p?.p3) p.p3.manualWhy = "You haven't said yes to Merlin reading your calls, so this is a manual outline.";
  });
  return { id: v.proposal.id, via: v.p3.by === "merlin" ? "merlin" : "rules", opened: false };
}

/** The proposal for a company: the draft there already, else a page to write, with nothing filled in that isn't on file. */
export async function companyDoor3(m: { id: string; token: string }, companyId: string, origin?: string, nowMs = Date.now()): Promise<Made3> {
  const had = companyDraftIn(await loadState(), m.id, companyId);
  if (had) return there(had);
  const v = await blank3(m.token, { companyId }, origin, nowMs);
  return { id: v.proposal.id, via: "rules", opened: false };
}

