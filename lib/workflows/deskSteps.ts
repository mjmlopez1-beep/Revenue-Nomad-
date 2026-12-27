/**
 * Deal desk's two drafting steps on the workflow engine (lib/workflows/graphRun.ts): the follow-up
 * on a proposal pointed at what the client did (ai.nudge), and the success stories email after a
 * sales call (ai.stories). Merlin's own rules in the member's voice: every word comes from the
 * proposal's title, the member's voice settings and the member's ready Evidence Bank cases. Nothing
 * is invented, and nothing is sent: a draft goes to Messages and waits for the member's tap.
 *
 *   pricing     offers a short call about the price, never says how the member knows
 *   unopened    a short re-send of the link
 *   newreader   no email at all: a note for the member (Merlin never writes to someone it doesn't know)
 *   stories     the 2 or 3 closest ready cases (an unnamed client stays unnamed), for the people on
 *               the call; an empty bank writes nothing and asks the member to add a case; a deal
 *               whose proposal was already accepted stops the run
 */
import { loadSeed, loadState, tableInternals as T, type Member } from "../table";
import { oneLineWf, WF_LIMITS } from "./types";
import { isDesk } from "./desk";
import { newWfId } from "./steps";
import { capWorkflows, wfIn } from "./run";
import type { Fields } from "./graph";

type Draft = { subject: string; body: string };

async function voiceOf(memberId: string) {
  const { styleOf } = await import("../voice");
  return styleOf((await loadState()).voice?.[memberId]);
}
type Voice = Awaited<ReturnType<typeof voiceOf>>;
const contract = (v: Voice, t: string) => (v.contractions ? t : t.replace(/\bI'd\b/g, "I would").replace(/\bI'm\b/g, "I am").replace(/\bI'll\b/g, "I will").replace(/\bit's\b/g, "it is").replace(/\bdoesn't\b/g, "does not").replace(/\bthat's\b/g, "that is"));
const greet = (v: Voice, first: string) => (v.greeting === "none" ? "" : first ? v.greeting.replace("{first}", first) : v.greeting.replace(/\s*\{first\}/, " there"));
const signOff = (v: Voice, m: Pick<Member, "name">) => [v.signoff === "none" ? "" : v.signoff, v.name === "none" ? "" : v.name === "full" ? m.name : T.firstName(m.name)].filter(Boolean).join("\n");
const firstName = (name: unknown) => String(name ?? "").trim().split(/\s+/)[0] ?? "";
const andList = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * The follow-up on the member's own proposal, pointed at the event that set the run off. `note`:
 * nothing to send (someone new opened it), only a line for the member.
 */
export async function nudgeFor(m: Pick<Member, "id" | "name">, trigger: string, item: Fields, test: boolean): Promise<{ draft: Draft | null; note: string | null }> {
  const title = oneLineWf(item["Proposal title"], 120);
  if (trigger === "newreader") return { draft: null, note: `Someone new opened ${title || "your proposal"}, perhaps a forward. Merlin doesn't know who, and never writes to someone it doesn't know.` };
  const v = await voiceOf(m.id);
  const first = test ? "" : firstName(item["To name"]);
  const lines: string[] = [];
  const hi = greet(v, first);
  if (hi) lines.push(hi);
  let subject = `Following up: ${title}`;
  if (trigger === "unopened") {
    subject = `Sending this again: ${title}`;
    lines.push(`Sending this again in case it got buried: ${title}.`);
    const link = typeof item.Link === "string" && /^https?:\/\//.test(item.Link) ? item.Link : "";
    if (link) lines.push(link);
    lines.push(contract(v, "It takes a few minutes to read, and you can accept it from your phone."));
  } else if (trigger === "pricing") {
    lines.push(`I wanted to follow up on the proposal I sent: ${title}.`);
    lines.push(contract(v, "If it would help to talk the pricing through, I'm glad to do a short call. I can walk you through the options and adjust them if something doesn't fit."));
    lines.push("Is there a time this week that works?");
  } else if (trigger === "stalled") {
    lines.push(`Following up on ${title}.`);
    lines.push(contract(v, "If anything needs to change before you accept, tell me and I'll sort it out."));
  } else if (trigger === "addonoff") {
    lines.push(`Following up on ${title}.`);
    lines.push(contract(v, "If you'd like to talk through what's included, or leave something out, I'm glad to adjust it."));
  } else {
    lines.push(`I wanted to follow up on the proposal I sent: ${title}.`);
    lines.push(contract(v, "I'm glad to walk through any part of it, or to adjust it if something has changed on your side."));
    lines.push("Is there a good time this week for a short call?");
  }
  const sign = signOff(v, m);
  if (sign) lines.push(sign);
  return { draft: { subject: oneLineWf(subject, 160), body: lines.join("\n\n") }, note: null };
}

/** A Deal desk event's follow-up is kept in Messages as a draft (once for this run and step). */
export const keepsDraft = (trigger: string) => isDesk(trigger);

/** Put a draft in Messages for the member, once for this key. True when it is there. */
export async function keepDraft(memberId: string, wfId: string, key: string, d: Draft & { company: string; companyName: string }, nowMs: number): Promise<boolean> {
  return T.mutate((s) => {
    const w = wfIn(s, memberId);
    if (!w.drafts.some((x) => x.key === key)) w.drafts.unshift({ id: newWfId("drf"), wf: wfId, at: new Date(nowMs).toISOString(), company: d.company, companyName: d.companyName, subject: d.subject, body: d.body.slice(0, WF_LIMITS.body), key });
    capWorkflows(w, nowMs);
    return w.drafts.some((x) => x.key === key);
  });
}

/* ---------- the success stories email ---------- */

export type StoriesOut = { stop: string } | { empty: true } | { draft: Draft; cases: string[] };

/** The first sentence of a case's own words. */
const firstSentence = (t: string) => (String(t ?? "").replace(/\s+/g, " ").trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? String(t ?? "").trim()).slice(0, 240);

/**
 * The success stories email for the people on a sales call: the 2 or 3 closest ready cases. Stops
 * when a proposal for that company was already accepted; empty when the bank has no ready case.
 */
export async function storiesFor(m: Pick<Member, "id" | "name">, companyPub: string | null, people: string, nowMs: number, call: { kind?: string; stage?: string } = {}): Promise<StoriesOut> {
  // A sales call only: a client's call (the deal is won) or a call the rules read as something else gets no success stories.
  if (call.kind === "client" || call.kind === "other" || call.stage === "won") return { stop: "Not a sales call, so no case studies email. The run stopped here." };
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = T.graph(seed, s);
  const companyId = companyPub ? ([...g.companies.keys()].find((id) => T.pubId(id) === companyPub) ?? null) : null;
  if (companyId) {
    const won = (s.proposals ?? []).some((p) => p.memberId === m.id && p.companyId && (p.companyId === companyId || T.pubId(p.companyId) === companyPub) && (!!p.p3?.accepted || p.sends.some((x) => x.signed)));
    if (won) return { stop: "A proposal for this company is already accepted, so there is nothing to send. The run stopped here." };
  }
  const E = await import("../evidence/store");
  let cases = E.proofIn(seed, s, m.id, companyId, 3, nowMs);
  // Nothing close to this company: the member's newest ready cases (still their own, real work).
  if (!cases.length) cases = E.readyAllIn(seed, s, m.id).slice(0, 2);
  if (!cases.length) return { empty: true };
  const { outcomeLine } = await import("../evidence/types");
  const v = await voiceOf(m.id);
  const names = people
    .split(/,\s*/)
    .map(firstName)
    .filter(Boolean)
    .slice(0, 4);
  const lines: string[] = [];
  const hi = greet(v, andList(names));
  if (hi) lines.push(hi);
  lines.push(contract(v, "Thanks again for the call. Here is some similar work I've done, in case it's useful as you think it over:"));
  lines.push(
    cases
      .map((c) => {
        const out = c.outcomes[0] ? ` ${outcomeLine(c.outcomes[0])}.` : "";
        return `- ${c.title} (${c.client}): ${firstSentence(c.text)}${out}`;
      })
      .join("\n"),
  );
  lines.push(contract(v, "I'm happy to talk through any of it."));
  const sign = signOff(v, m);
  if (sign) lines.push(sign);
  return { draft: { subject: "Some similar work, after our call", body: lines.join("\n\n") }, cases: cases.map((c) => c.caseId) };
}
