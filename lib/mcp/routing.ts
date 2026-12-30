import { parseOwn } from "../ownKeys";
/**
 * How each connector tool reads to the model that routes to it (Claude, ChatGPT): the first
 * sentence says what the tool returns, the second says when to use it ("Use this when the user
 * ..."), and the tool's own detailed description follows unchanged (lib/mcp/server.ts wraps every
 * registerTool with routedDescription, so the rules each file wrote stay where they are).
 *
 * NEXT_MOVES: up to two things the member can ask next, added to each answer as next_moves, so the
 * assistant offers the next step. Words only, never a company's or a person's name (a locked
 * company stays undescribed here), never a number.
 *
 * Pure data: safe to import anywhere. scripts/test-agent-plg.mts checks that every tool the server
 * registers has an entry, that each reads "Use this when the user", and that none has an em dash.
 */

export interface Routing {
  /** What it returns, one sentence. */
  returns: string;
  /** "Use this when the user ..." triggers, without the leading words. */
  when: string;
}

export const ROUTING: Record<string, Routing> = {
  // Bundled jobs (lib/mcp/jobs.ts): one call each, for the questions members ask most.
  prep_meeting: {
    returns: "Returns everything Merlin holds for a call with one company: its facts, who held each fractional seat and what it paid where the member can see it, the people there, who the member knows there and who can introduce them, open roles, the member's own proposals and pipeline stage with it, a rate benchmark for the seat, and 3 to 5 questions to ask built from those facts.",
    when: "mentions an upcoming call, meeting or intro with a prospect company, or asks to prep, brief them or get ready for a conversation with a company",
  },
  find_clients: {
    returns: "Returns companies ranked as the member's next clients, each with a one-line reason from facts on file, its open fractional role when there is one, and who can introduce them, when Merlin knows.",
    when: "asks to find clients, prospects or their next engagement, asks who is hiring fractionals in their function, or asks where to look for work",
  },
  draft_outreach: {
    returns: "Returns a short outreach note in the member's saved writing voice to a person or the decision maker at a company, and a prefilled Gmail compose link only when that person's email is on file and visible to the member; it never sends.",
    when: "asks to write, draft or reach out to someone at a company, asks for an intro note or a first email, or asks how to contact a person",
  },
  weekly_changes: {
    returns: "Returns what changed in the last 7 days at the companies the member follows and in their saved searches: new open roles, roles that closed, seats that ended or changed, new leaders, funding and fact changes, with counts and items.",
    when: "asks what is new, what changed this week, what they missed, or for an update on the companies they follow or their saved searches",
  },

  // Finding companies and roles.
  search_companies: {
    returns: "Returns companies that hire fractionals, ranked best fit first, with each company's id, free facts, fit and fit reason, functions hired and what is still locked.",
    when: "mentions a kind of company, an industry, a size, a place or a fractional function and wants a list, or asks which companies hired fractionals or have no fractional in a function yet",
  },
  find_company: {
    returns: "Returns one company by its exact full name or website, named for this answer even while it is locked, with its website, About and free facts.",
    when: "names a prospect company in full or gives its website and Merlin does not have its id yet",
  },
  get_company: {
    returns: "Returns everything the member can see about one company: facts, each seat with who held it and its rate where visible, people, warm paths, open roles, and what is still locked.",
    when: "mentions a prospect company by id or a company they can already see, or asks who held a seat there, who decides there, or what it paid",
  },
  list_open_roles: {
    returns: "Returns open fractional roles from the weekly scan, newest first, with title, function, and whether a rate was posted.",
    when: "asks about open fractional roles, job postings, who is hiring now, or what is new this week in a function",
  },
  rate_benchmarks: {
    returns: "Returns what fractionals charge by function and client revenue band: the median and middle half for monthly retainers and hourly rates, with how many people each figure counts.",
    when: "asks about rates, pricing, what to charge, what a seat pays, or whether their own rate is high or low",
  },
  ways_in: {
    returns: "Returns the member's routes into one company, best first, each with its type in words, the people in between and the steps.",
    when: "asks who they know at a company, how to get an intro, or who can introduce them at a company",
  },
  todays_moves: {
    returns: "Returns the member's moves for today as Merlin's Home shows them: up to three companies, each with why now, who can introduce them, the one move and the facts a note may use.",
    when: "asks what to do today, where to start, for their morning brief, or which company to work on next",
  },
  my_pipeline: {
    returns: "Returns the member's own pipeline: each deal's company, stage, dates, next step and follow-up due, the follow-ups due today, intros and the month's won value.",
    when: "asks about their deals, pipeline, follow-ups, who replied, or where a company stands with them",
  },
  update_pipeline: {
    returns: "Returns the pipeline entry after the member's own change: moved to a stage, marked Lost or Not now, reopened, or with a private note added.",
    when: "says a deal moved, they had a meeting, a company went cold, they lost or won it, or asks to note something on a deal",
  },
  my_account: {
    returns: "Returns the member's plan, credits, ideal client, seats on file with what is missing, followed companies, saved searches and invite link.",
    when: "asks about their plan, credits, ideal client or their own seats",
  },
  unlock: {
    returns: "Returns the price and what an unlock would open when called without confirm, and the opened values when called again with confirm true after the member said yes.",
    when: "asks to see a locked company, a person's name, an email or phone, a rate or a posting; always quote first and ask the member before confirming",
  },

  // Giving back: what the member adds earns credits.
  add_company_fact: {
    returns: "Returns the saved fact and the credit it earned when the field was empty.",
    when: "tells you something about a company that Merlin is missing, like its size, revenue, industry or how it sells, and agrees to add it",
  },
  add_person: {
    returns: "Returns the person added at a company and the credits each new fact earned.",
    when: "mentions someone they know at a company, such as the exec who hired a fractional, and agrees to add them",
  },
  add_my_seat: {
    returns: "Returns the member's own seat as saved, with the credits earned or waiting.",
    when: "mentions a fractional engagement they held themselves, past or current, or asks to add or fill in one of their seats",
  },
  follow_company: {
    returns: "Returns the company's follow status after following it or stopping.",
    when: "asks to watch, track or follow a company, or to stop",
  },
  my_saved_searches: {
    returns: "Returns the member's saved searches, each with its id and how many roles match now and this week.",
    when: "asks which searches or alerts they saved, or what a saved search found",
  },
  alerts: {
    returns: "Returns the saved search as it was saved or changed, or that it was deleted.",
    when: "asks to be told about new roles, to save a search, or to change or stop an alert",
  },
  save_my_network: {
    returns: "Returns counts of the companies matched from who the member knows, and the top warm matches.",
    when: "asks to save their network, or who they know at companies, to Merlin",
  },
  my_network: {
    returns: "Returns the companies the member knows someone at, warmest first, with warmth, last contact and where it came from, and seats they might have held.",
    when: "asks where they have connections, which companies they know people at, or who in their network to start with",
  },
  set_up_my_merlin: {
    returns: "Returns the set-up draft as saved (function, best clients, ideal client, client count) and anything left out because it was not on Merlin's lists.",
    when: "asks you to set up Merlin, or to draft their Merlin account set-up",
  },
  add_my_clients: {
    returns: "Returns each client saved as a draft with the terms Merlin read from the quoted sentences, the questions Merlin will ask the member, and anything left out.",
    when: "asks to add the clients in their signed SOWs or agreements to Merlin, or to put a client and what they pay into Merlin",
  },
  draft_my_clients: {
    returns: "Returns each client you sent, saved as a draft for them to check on Merlin, with what is still missing, and each amount saved as a suggestion.",
    when: "asks for help adding their active clients to Merlin, or tells you which clients they have, what they earn monthly from each and until when, or asks to fill in what they earned each month",
  },
  save_my_voice: {
    returns: "Returns a summary of the member's writing style to agree to, and saves it only after they say yes.",
    when: "asks Merlin to learn how they write, or to make drafted notes sound like them",
  },
  my_voice: {
    returns: "Returns the member's saved writing voice (greeting, sign-off, length and tone), or that none is saved.",
    when: "asks you to write a note, email or follow-up in their voice",
  },

  // Proposals and contracts.
  get_proposal_kit: {
    returns: "Returns everything to write one proposal: the template's sections with guidance, the patterns that win, the rate band, the company's facts and the member's voice.",
    when: "asks to write a proposal or SOW for a company, from a call or from scratch",
  },
  list_proposal_templates: {
    returns: "Returns the member's own proposal templates and Merlin's, with their sections and fields.",
    when: "asks which proposal templates they have or wants to pick one",
  },
  get_proposal: {
    returns: "Returns the member's proposals, or one proposal with its text, blanks, checklist and risk flags.",
    when: "mentions a proposal they are working on, asks its status, or asks what it still needs before it can go",
  },
  create_or_update_proposal: {
    returns: "Returns the proposal draft as saved in Merlin, with what is still blank.",
    when: "has a proposal written and wants it saved in Merlin, or asks to change a draft's fields or sections",
  },
  draft_proposal_from_call: {
    returns: "Returns a first proposal draft saved in Merlin from one call, with the blanks the call did not settle and where each part came from.",
    when: "mentions a call they had and wants a proposal from it",
  },
  change_proposal: {
    returns: "Returns the changed sections of a proposal and a numbers check to show the member, and saves a new version only after they say yes.",
    when: "asks to change a proposal's pricing, phases, dates or wording",
  },
  send_proposal_for_signature: {
    returns: "Returns who would get the signing link and when it closes when called without confirm, and the send's status once the member said yes.",
    when: "asks to send a proposal to the client to sign; always ask the member first",
  },
  send_document_for_signature: {
    returns: "Returns the member's contracts, or who would sign one and in what order before sending, and the send's status once the member said yes.",
    when: "asks to send a contract they uploaded to be signed; always ask the member first",
  },
  list_evidence: {
    returns: "Returns the member's own case studies from their Evidence Bank, the client as its label unless the member named it.",
    when: "asks about their case studies, proof points or past results",
  },
  match_evidence: {
    returns: "Returns the member's cases ranked for one company as Same, Close or Different, with what matches in words.",
    when: "asks which of their past work fits a prospect company, or what proof to use in a proposal",
  },
  case_study_steps: {
    returns: "Returns the fields and rules of a two-page case study, and the member's past clients that have none yet.",
    when: "asks to build case studies from their past client work",
  },
  save_evidence_case: {
    returns: "Returns a case study as saved: a private draft the member checks in Merlin before it is used anywhere.",
    when: "describes a past result or engagement and wants it saved as a case study",
  },
  add_win: {
    returns: "Returns the win as it was saved in the member's record at that client, and the client's other wins.",
    when: "asks to add something that went well at a client to their record of wins",
  },
  weekly_pulse: {
    returns: "Returns the week and the goals to read against, then puts the lines read on the member's Evidence Bank to check. Sends nothing.",
    when: "asks to write their week, a weekly update or a pulse for a client from their calls",
  },
  list_granola_calls: {
    returns: "Returns the member's Granola calls from the last 30 days with a company or a person: when, how long, who was on it and the note id.",
    when: "mentions a call they had with a company or a person, or wants to draft from a recent call",
  },
  get_call_pack: {
    returns: "Returns what Merlin prepared after one of the member's sales calls: the deliverable agreed, the summary, the next steps and the proposal kit.",
    when: "asks to follow up on a call that just ended or to build what they promised on it",
  },

  // Peers and sending.
  list_peers: {
    returns: "Returns fellow fractionals on Merlin to work with, in functions beside the member's, at companies like theirs.",
    when: "asks for a partner, a peer in another function, or someone to team up or share a client with",
  },
  pass_lead: {
    returns: "Returns the best peers for a company that is not the member's fit, or what referring it would do, and refers it only after the member says yes.",
    when: "says a company is not their fit and wants to pass it to someone",
  },
  leads_passed_to_me: {
    returns: "Returns the companies peers referred to the member and the referrals they sent, with what came of each.",
    when: "asks about referrals or leads from peers",
  },
  queue_note: {
    returns: "Returns the note as queued in Merlin for the member to read and approve; it never sends.",
    when: "has a drafted note ready and wants it waiting in Merlin to approve and send from their own Gmail",
  },
};

/** The description the model reads: what it returns, when to use it, then the tool's own words. */
export function routedDescription(name: string, original: unknown): string {
  const r = ROUTING[name];
  const rest = typeof original === "string" ? original.trim() : "";
  if (!r) return rest;
  return `${r.returns} Use this when the user ${r.when}.${rest ? ` ${rest}` : ""}`;
}

/** Up to two things the member can ask next, after each tool's answer. Words only: no names, no numbers. */
export const NEXT_MOVES: Record<string, string[]> = {
  prep_meeting: ["Draft a short note to the decision maker there", "What should I charge for this seat?"],
  find_clients: ["Prep me for the first company on that list", "Draft outreach to the best one"],
  draft_outreach: ["Prep me for a call with them", "Add this company to my pipeline"],
  weekly_changes: ["Prep me on the company with the biggest change", "Find me more companies like these"],
  search_companies: ["Prep me for the best fit on this list", "Who do I know at these companies?"],
  find_company: ["Prep me for a call with this company", "Who do I know here?"],
  get_company: ["Prep me for a call with this company", "Draft outreach to the decision maker here"],
  list_open_roles: ["Prep me for the role that fits me best", "What should I charge for these roles?"],
  rate_benchmarks: ["Find companies that could pay this rate", "Draft my pricing for a proposal"],
  ways_in: ["Draft the intro ask for the best route", "Prep me for a call with this company"],
  todays_moves: ["Draft the note for my first move", "What changed this week at companies I follow?"],
  my_pipeline: ["Draft my follow-ups due today", "Prep me for my next meeting"],
  update_pipeline: ["Show my pipeline", "What should I do today?"],
  my_account: ["Find me my next client", "What can I add to earn credits?"],
  unlock: ["Prep me for a call with this company", "Draft outreach to this person"],
  add_company_fact: ["What else is missing at this company?", "Find me my next client"],
  add_person: ["Draft outreach to them", "Prep me for a call with this company"],
  add_my_seat: ["What else is missing on my seats?", "What should I charge next time?"],
  follow_company: ["What changed this week at companies I follow?", "Prep me for a call with this company"],
  my_saved_searches: ["What is new this week?", "Find me my next client"],
  alerts: ["What is new this week?", "Find me my next client"],
  my_network: ["Find clients where I already know someone", "What should I do today?"],
  my_voice: ["Draft outreach in my voice", "Draft my follow-ups due today"],
  save_my_voice: ["Draft the note for my first move", "Draft my follow-ups due today"],
  set_up_my_merlin: ["Which companies are hiring a fractional in my function right now?", "Find me my next client"],
  add_my_clients: ["Find me my next client", "What should I do today?"],
  draft_my_clients: ["Find me my next client", "What should I do today?"],
  get_proposal_kit: ["Save the draft in Merlin", "Match my case studies to this company"],
  get_proposal: ["What does this proposal still need?", "Change the pricing to two options"],
  create_or_update_proposal: ["Check what this proposal still needs", "Match my case studies to this company"],
  draft_proposal_from_call: ["Check what this proposal still needs", "Move this deal to Proposal in my pipeline"],
  change_proposal: ["Check what this proposal still needs", "Show the proposal as it reads now"],
  list_granola_calls: ["Draft a proposal from this call", "Prep me for my next call with them"],
  match_evidence: ["Add the closest case to my proposal", "Prep me for a call with this company"],
  list_evidence: ["Match my cases to a prospect", "Save a new case study"],
  list_peers: ["Pass a company that is not my fit", "Find me my next client"],
  leads_passed_to_me: ["Prep me for the referral", "Draft outreach for the referral"],
};

/** The answer with next_moves added: only a JSON object that is no error, and only when the tool has some. None leads to a proposal while Proposals is coming soon. */
export function withNextMoves(name: string, text: string, proposals = true): string {
  const moves = NEXT_MOVES[name]?.filter((m) => proposals || !/proposal/i.test(m));
  if (!moves?.length) return text;
  try {
    const o = parseOwn(text);
    if (!o || typeof o !== "object" || Array.isArray(o) || "error" in o || "next_moves" in o) return text;
    return JSON.stringify({ ...o, next_moves: moves.slice(0, 2).map((m) => `Ask Merlin: "${m}"`) });
  } catch {
    return text;
  }
}
