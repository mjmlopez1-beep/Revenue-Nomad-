/**
 * The Merlin MCP server: one per request (stateless Streamable HTTP), acting as one member.
 * Tool descriptions are written for the model: they say what the table holds and how to use it
 * well (warm paths, what "fractional friendly" means, and that every unlock asks first).
 *
 * Limits: 60 tool calls a minute and 2,000 a day per member (in memory, one server process).
 * Agent access is on Pro, Close and the trial. On Free while billing is live, sign-in still works, and
 * every tool call is refused with AGENT_PLAN and the upgrade link. Merlin's AI isn't used here, so
 * agent access itself costs no credits; unlocks through it keep their prices.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { BUSY_MESSAGE, DOWN_MESSAGE, isBusy, isDown } from "../apiGuard";
import { limited } from "../rateLimit";
import { memberRead, noteTrip } from "../usageGuard";
import { forgetReads } from "../readShare";
import { besideAll } from "../radar/steps";
import { connFast } from "./fast";
import { opensReady } from "../paths/opens";
import { agentAccessOpen, billingVisit, loadSeed, loadState, touch } from "../table";
import { upgradeUrl } from "../plan";
import { AGENT_PLAN, closeTierName } from "../billing/rules";
import { BUSINESS_MODELS, OWNERSHIP_TYPES, WHY_NOW, END_REASONS, ENGAGEMENT_TYPES, FUNCTIONS, HIRE_REASONS, PRICING_MODELS, RELATIONSHIPS, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES, RN_MOTIONS, RN_REVENUE, RN_SALES_CYCLES, SOURCED_VIA, STATUSES, OPEN_LINE, EMPTY_OPENS_DAILY, TRIAL_OPENS_DAILY } from "../tableFields";
import { COUNTRIES_FIRST } from "../geo";
import { COMPANY_SAY, CREDIT_RULES, CONTACT_CONFIRMED_SAY, CONTACT_EARN_SAY, CONTACT_SAY, EARN_CAP_SAY, EARN_WINDOW, OTHER_EARN_SAY, FIND_SAY, creditsSay } from "../priceWords";
import { ALERT_EVERY, ALERT_TRIGGERS, LIST_KINDS } from "./alerts";
import * as T from "./tools";
import { registerProposalTools } from "./proposals";
import { registerEvidenceTools } from "./evidence";
import { registerPulseTools } from "./pulse";
import { registerWinTools } from "./wins";
import { pulseOn, pulseWinsOn } from "../pulse/flags";
import { closeHiddenOn, soonFor, soonList, soonToolRefusal, type SoonKey } from "../soon";
import { registerPeerTools } from "./peers";
import { registerWayTools } from "./ways";
import { registerGranolaTools } from "./granola";
import { registerCallTools } from "./calls";
import { callTriggersOn } from "../calls";
import { registerSendTools, sendWords } from "./send";
import { registerClientTools } from "./clients";
import { moneySowOn } from "../moneySow/flag";
import { agentCall } from "./log";
import { publicBase } from "../links";
import { granolaOn } from "../granola/types";
import { networkOn } from "../google/types"; // [google network]
import { relationships } from "../google/compute";
import { pathsOn } from "../paths";
import { VOICE_EXCLAMATIONS, VOICE_FORMALITY, VOICE_GREETINGS, VOICE_LENGTHS, VOICE_NAMES, VOICE_OPENERS, VOICE_PHRASES_MAX, VOICE_PHRASE_CHARS, VOICE_SIGNOFFS } from "../voice";
import { floorWords } from "../rates";
import { CLIENT_COUNTS } from "../tableTypes";
import { CUSTOMER_SIZES, RATES_PRO } from "../tableFields";
import { DRAFT_CLIENTS_MAX, DRAFT_VALUES_MAX } from "../setupDraft";
import { routedDescription, withNextMoves } from "./routing";
import { registerJobTools } from "./jobs";

export const PER_MINUTE = 60;
export { AGENT_PLAN };
export const PER_DAY = 2000;

const list = (xs: readonly string[]) => xs.join(", ");
const fn = z.string().describe(`A function: ${list(FUNCTIONS)}`);
const many = (what: string, xs: readonly string[]) => z.array(z.string()).describe(`${what}, any of: ${list(xs)}`);
const company = z.string().describe("The company's id (from search_companies or list_open_roles). The exact name or domain works too for a company the member has unlocked.");

/** The connector's Proposals line: the builder while it is open, else that it is coming soon and only the member's own contract goes out (lib/soon.ts). */
const PROPOSALS_OPEN = `- Proposals: when the member asks for a proposal from a call ("use my XYZ template and draft a proposal for Acme from my call with Dana"), read the call from their meeting notes or transcript tool (Granola, Google Drive) or what they paste, call get_proposal_kit once (the template, theirs or Merlin's, with its guidance, the patterns that win, the rate band, the company's facts, their voice), write the whole proposal in the buyer's own words with one price and day 30/60/90 decisions, and save it with create_or_update_proposal (paraphrase, never paste the transcript). When the member wants the client to choose, pass pricing there instead of one price: up to 3 named, priced options and up to 6 add-ons; the client picks one on the proposal's page, sees the total and signs that choice. Check get_proposal's checklist and risk flags with them, and send it only through send_proposal_for_signature after they say yes. The signing link works for 30 days unless the member asks for another length (link_days: 14, 30, 60 or 90, or 0 for no end date), and my_signature says how the member signs: now with their saved signature, after the client (they countersign on Merlin, and only then is it finished and the pipeline at Won), or none. After it goes out Merlin tells the member when it is opened and signed, and reminds the signer on day 2, day 7 and before the link closes unless the member turned those off on Merlin. When list_granola_calls is among your tools the member connected their Granola on Merlin: list their recent calls with the company or the person, ask which call, and pass its granola_note_id to draft_proposal_from_call, which reads that one transcript for the draft and keeps none of it. With the call's transcript in hand (from Granola or anywhere), draft_proposal_from_call saves a first draft from it in one step, with the blanks the call didn't settle and where each part came from. To change a proposal the way the member says it, use change_proposal: show them the changed sections and the numbers check, and pass apply: true only after they say yes (it saves a new version and keeps the one before). A contract the member uploaded in Merlin, its fields placed, goes out only through send_document_for_signature, which asks first like the proposal's send. Sending for signature, drafting with Merlin and every template are on ${closeHiddenOn() ? "Pro and the trial; on Free" : "Ultra and the trial; on Free and Pro"} a proposal is built and previewed only.`;
const PROPOSALS_SOON = "- Proposals are coming soon on Merlin: don't draft or save one there. A contract the member uploaded in Merlin, its fields placed, goes out only through send_document_for_signature, which asks first.";
/** Proposals and Contracts both coming soon (owner, 2026-12-15): their tools answer "Coming soon" and nothing is drafted, saved or sent. */
const BOTH_SOON = "- Proposals and Contracts are coming soon on Merlin: don't draft, save or send a proposal or a contract there. Their tools answer Coming soon. The member can request beta access on each one's page in Merlin.";
/** Contracts coming soon while Proposals is open. */
const CONTRACTS_SOON = " Contracts is coming soon on Merlin: send_document_for_signature answers Coming soon.";
const instructionsText = (PROPOSALS: string) => `When to use Merlin
Use Merlin whenever the member asks about finding fractional work: which companies hire fractionals and for which seat, who held a seat and what it paid, open fractional roles, who decides at a company and how to reach them, what to charge, prepping a call, drafting outreach or a proposal, their pipeline, or what changed this week. Start with the bundled jobs: find_clients, prep_meeting, draft_outreach and weekly_changes; todays_moves for "what should I do today". A good first question, one only Merlin can answer: "Which companies are hiring a fractional in my function right now, and what is my best way in at each?" (find_clients).

Merlin is a data exchange for fractional operators, run by Revenue Nomad for its members. Members share what they know about fractional work to earn credits, and spend credits to see which companies hire fractionals (sales, marketing, RevOps, customer success, finance, technology and more), for which seat, who held each seat, what it paid, who decides there (where members have added them), and which fractional roles are open now. You act as the signed-in member.

How the exchange works
- Plans: ${OPEN_LINE} On Pro and Ultra every company, seat, holder, rate, end month, posting and person (name, title and LinkedIn profile) shows with no credit and no daily cap, and only a person's email and phone cost ${CONTACT_SAY} each. The trial is the same for up to ${TRIAL_OPENS_DAILY} companies a UTC day, each opened in full for 0 credits (past that, more open tomorrow; nothing is spent). On Free the rules below apply. my_account says which plan the member is on. The email finder is a member's private tool in the Merlin app: what it finds is never in the exchange, never sold, and never shown to anyone else, here included.
- On Free: a company's facts open with the company, never one at a time. Unlocking a company costs ${COMPANY_SAY} and opens everything on it but rates: every seat fact (who held each seat and the role, end months, postings) and its people's names, titles and LinkedIn profiles. Free shows no rates at all: what a seat paid, an open role's posted rate and the rate benchmarks read "${RATES_PRO}" (they show on the trial, Pro and Ultra). The member's own rates always show to them. A person's email and phone are never part of a company unlock: each costs ${CONTACT_SAY}, on every plan, and only once the company is open to the member. Adding a missing email or phone earns ${CONTACT_EARN_SAY}, and any other missing fact ${OTHER_EARN_SAY} (${EARN_CAP_SAY}). An email or phone Merlin already holds earns nothing. When another member confirms an email or phone the member added, the member who added it earns ${CONTACT_CONFIRMED_SAY}, once, within the same cap. Confirming a fact another member added earns 1 credit too, in the Merlin app: the first 3 members for a new fact, then 1 member every 12 months once it is verified (never their own fact, once each time it is open, within the same cap ${EARN_WINDOW}). If a fact they confirmed is proven wrong within 90 days, that credit is taken back. Confirming earns only before the member can see the value: never on a fact they paid credits to see, and never on a person's email or phone once it shows. Before an email or phone shows, the member can type the one they have in the Merlin app: a match earns 1 credit under the same rules and shows it, a miss earns nothing and shows nothing. Free facts are always visible: a company's industry, size, revenue and HQ region, and a seat's function, type, status, start, why they hired, hours a week, and its end month while the seat is still going.
- On Free every company is a "Locked company" (known by its id) until the member unlocks it for ${COMPANY_SAY} (on Free, Today's first move, the top of the member's Crystal Ball and the only move todays_moves gives on Free, opens for 0 credits with all but rates, emails and phones, in the Merlin app only, and every other company is described, never named; in the trial a company opens in full for 0 credits, up to ${TRIAL_OPENS_DAILY} a day; on Pro and Ultra nothing is locked. my_account says which applies), which opens its name, website, logo and LinkedIn, the job posting of its open roles (with the posted hours when the posting gave them), who held each seat, end months and its people, all but rates, emails and phones. A company the member added to, held a seat at, or paid for anything at is already theirs. So is a company the member has a warm path into, with no credit, for as long as the path is there: someone in the connections they uploaded who is on Merlin's record at that company, someone they know there from their connected Google, or a fractional they are connected with on Merlin who held a seat there. A match to the company's name alone opens nothing, and nor does a second-hand introduction. Never tell the member a company will open before it has. Before that its industry, size, revenue, HQ region, which functions it hired fractionals for and when, and its open roles' titles, functions and listed dates show. Describe a locked company by those facts and its id, never guess its name. Each open role says whether a rate was posted ("No rate posted", or "on file"): never promise a rate that isn't there.
- ${CREDIT_RULES.empty} Such a company reads nothing_on_file: a member opens up to ${EMPTY_OPENS_DAILY} of them a UTC day (past that, more open tomorrow; nothing is spent), outside the trial's opens and the day's unlocks, and it costs ${COMPANY_SAY} on Free again once a fact is there, for whoever has not opened it. Say plainly that Merlin knows nothing about it yet, and never offer it as a lead.
- At a locked company, its people, who held its seats, and every email and phone there open only after the company. unlock refuses them before with "Unlock this company first to get emails and phones." Unlock the company first.
- When the member names a company in full or gives its website, find_company finds it even while it is locked, named for that answer only (${FIND_SAY}). It stays locked in the lists: unlocking it keeps it named. Never use find_company to guess at names: a part of a name finds nothing.
- Fellow fractionals are free on every plan: who held a seat and the role they held show at no charge once the member can see the company, and the Fractionals page never costs a credit. Only a fractional who keeps out of the directory stays locked: there 1 credit opens who held the seat and the role together, and their name and role then show on every other seat of theirs at no charge. A person's email and phone keep their price. A seat with nobody named yet (seat_holder "Nobody named yet") has no one to unlock, and its role shows free or locked like any other fact.
- A person's name, title and LinkedIn open with their company. Their email and phone are ${CONTACT_SAY} each, only once the company is open. A relationship (like Decision maker) is free.
- Each locked value says what its credit opens, and what has to come first. Pass that on as it is.
- Never spend a credit without asking. Call unlock without confirm first, tell the member what it costs and what it opens, and call it again with confirm true only after they say yes.

Using it well
- Fractional friendly means the company hired fractionals before (past seats on file). A repeat hirer has 2 or more fractional hires on file, or hires in 2 or more functions. Hiring now means it has an open fractional role.
- The warmest way into a company is the fractional who held a seat there (the seat holder) and the exec who hired or managed them (people marked Hiring for the seat, Reported to or Decision maker). get_company lists these as warm_paths, the buyers marked decision_maker. When nobody who decides is on file, warm_paths ends with find_the_buyer: a LinkedIn people search and the company's own site for the member to open. Those links are a search, not facts Merlin holds: never present them as Merlin's data.
- Fractionals in other functions who serve the same kind of clients make good partners: Merlin's Fractionals page lists them, one record per fractional, all free to see. Once the member sees who held a seat, its warm path says the next step: Message them on Merlin (a member who is on Merlin), or Invite with the invite_link and a suggested_note to send (someone who isn't on Merlin yet). When they claim their seat through that link, a conversation opens between them on Merlin, and a new member and the member who invited them both get invite credits.
- To find prospects for a member's function, look for companies that hired fractionals in other functions but not theirs yet (search_companies with no_function_yet), ranked by fit. A company that just hired a fractional VP Sales often needs marketing or RevOps next.
- A company may carry funding: its raises from SEC Form D filings, newest first ("Raised $4.75M · Mar 2025 · SEC filing", with amount_usd and the security when known), and last_raise ("Last raise 13 months ago"). Free, like industry and size; a locked company shows the band and month only. Form D never names the round (Seed, Series A) or the investors: never say it does.
- A company may carry who_leads: who leads each function there, read from the company's own website ("Sales: full-time CRO since Nov 2024"), roles only, never names. A full-time leader in the member's function means no opening there for now (no_function_yet lists those last, with a note); a fractional or interim leader means the company hires fractionals in that function. "Members say: full-time CRO" is members' word. No fractional seat on Merlin is not the same as nobody leading the function: never tell the member a company has no Sales leader unless no_function_yet_note says their team page was checked ("No Sales leader on their team page (checked Nov 2026)").
- A member's ideal client (their Ideal Fractional Profile, IFP) is the companies they want as clients: industries, company size, revenue and countries, and optionally their business model (B2B, B2C...) and sales motion (PLG, sales, PLG and sales). my_account returns it; a company whose record names another business model or motion is not a fit, one with nothing on file still is. Use it to fill search_companies filters when they ask what fits them.
- To see what's new, use list_open_roles with since_days 7. Saved searches (alerts) put new matches in the weekly email.
- todays_moves gives the member's moves for today, as Merlin's Home shows them: the top of their Crystal Ball, in the same order, with for each company why now, the best way in, the one move, and the facts a note may use. On Free it gives one move, today's free move, which opens free in the Merlin app, and its pro line says Pro opens all 3 moves every morning. On Pro and the trial all three are open, and a company that moves during the day is added as a new move. Draft a note from those facts only, in the member's voice when my_voice has one, and hand it to the member to send themselves. A person from the member's Google account is never named there (their name is on Merlin's Home): don't guess it. Merlin never sends a note for a member, and never reads their email.
- my_pipeline gives the member's own deals, which Merlin moves where it can see what happened (Target for a lead a peer passed, then Sent, Replied, Meeting, Proposal, Won, Went quiet). The member moves a deal to any stage but Went quiet themselves, marks it Lost or Not now, reopens it, or adds a note, with update_pipeline, only when they ask. Follow-ups due come with Merlin's words; draft one in the member's voice when asked, and the member sends it.
- A member's writing voice is style conclusions only (greeting, sign-off, length, tone, a few stock phrases), never message text. To learn it, read the member's own sent mail on your side only when they ask, summarise it into save_my_voice's fields, show them the summary, and save it once they agree. Never send Merlin message text, subjects, names or addresses from their mail.
${PROPOSALS}
- Evidence Bank (${closeTierName()}): list_evidence gives the member's own case studies, match_evidence ranks them for a company in words (Same, Close or Different, never a percentage), and save_evidence_case saves one only after the member says yes. A client reads as its label unless the member named it: never add or guess a client's name, and use only the numbers the member gave.
- Each company and open role carries fit (Hiring now, Repeat hirer, Recent seat, Current seat, Past seat, Posting closed, Full-time only, No seats) and fit_reason, one line saying why. Pass the reason on with the tier.
- Peers: list_peers gives fellow fractionals to work with (members only; people from the member's own Google or LinkedIn are never named). pass_lead refers a company that isn't the member's fit to a peer: it asks first, like unlock, and refers only with confirm true after the member says yes. leads_passed_to_me gives the referrals for them and the ones they sent.
- Never tell the member how big Merlin is: no count of all its companies, seats, fractionals, people, open roles or rates. A count comes only with a filter (a function, an industry, a search, a place) or for the member's own things (their pipeline, follows, seats, saved views). search_companies and list_open_roles carry total only when narrowed.
- Always pass ids from earlier results back in follow-up calls. Say "a locked company" rather than guessing a name, and never guess one from its industry, size or place.`;
/** The instructions for a member: Proposals' line as it is for them (coming soon, or the builder), and Contracts'. */
export const instructionsFor = (proposalsSoon: boolean, contractsSoon = false) =>
  instructionsText(proposalsSoon ? (contractsSoon ? BOTH_SOON : PROPOSALS_SOON) : PROPOSALS_OPEN + (contractsSoon ? CONTRACTS_SOON : ""));
/** As the server's switches have it for a member (RN_PROPOSALS, RN_CONTRACTS_OPEN, RN_SOON). */
export const INSTRUCTIONS = instructionsFor(soonList().includes("proposals"), soonList().includes("contracts"));

function text(out: unknown, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(out) }], ...(isError ? { isError: true } : {}) };
}

/** Run one tool call: the member's limits first, then the tool, with problems told to the model in words. */
async function run(ctx: T.Ctx, work: () => Promise<T.ToolOut>, opts: { anyPlan?: boolean } = {}): Promise<CallToolResult> {
  const id = ctx.member.id;
  // Each trip is counted for admin Health (lib/usageGuard.ts), counts only.
  if (limited(`mcp-day:${id}`, PER_DAY, 24 * 60 * 60 * 1000)) return noteTrip(id, "mcp"), text({ error: `That's ${PER_DAY} requests today, which is the daily limit. It resets within 24 hours.` }, true);
  if (limited(`mcp-min:${id}`, PER_MINUTE, 60_000)) return noteTrip(id, "mcp"), text({ error: `That's ${PER_MINUTE} requests in a minute, which is the limit. Wait a minute, then try again.` }, true);
  // The same per-member read limits as the app's (an hour's worth), so the connector can't page through what a plan opens.
  const slow = memberRead(id, "mcp");
  if (slow) return text({ error: slow }, true);
  // Free, while billing is live: no agent access (lib/billing). Pro, Close and the trial keep the limits above.
  // set_up_my_merlin is open on every plan: a new member drafts their set-up before their trial starts.
  if (!opts.anyPlan && !(await agentAccessOpen(id).catch(() => true))) return text({ error: `${AGENT_PLAN} ${upgradeUrl(ctx.origin, "agent")}`, upgrade: upgradeUrl(ctx.origin, "agent") }, true);
  // A visit, as in the app (written at most once per 6 hours).
  void touch(ctx.member.token).catch(() => {});
  void billingVisit(ctx.member.token, ctx.origin).catch(() => {});
  // The companies the member's own file opens, in steps: whichever tool reads their table first asks for them at once.
  if (connFast()) await Promise.all([loadSeed(), loadState()]).then(([seed, s]) => opensReady(seed, s, ctx.member)).catch(() => undefined);
  try {
    return text(await work());
  } catch (e) {
    if (e instanceof T.ToolProblem) return text({ error: e.message }, true);
    if (isBusy(e)) return text({ error: BUSY_MESSAGE }, true);
    if (isDown(e)) return text({ error: DOWN_MESSAGE }, true);
    console.error("connector tool failed", e);
    return text({ error: "Something went wrong on our side. Try again in a moment." }, true);
  }
}

/** The tool says it only reads, and nothing of the member's own changes with it (draft_outreach notes which of their cases a draft used). */
const onlyReads = (name: string, config: unknown): boolean => !!(config as { annotations?: { readOnlyHint?: boolean } }).annotations?.readOnlyHint && name !== "draft_outreach";
/**
 * One tool call beside everybody else (lib/radar/steps.ts besideAll): however many calls are under way, together they get every
 * other turn of the server's one thread at most, and a page opened meanwhile has the rest. Before and after a tool that may
 * change something, the member's kept pages are forgotten, as the app does around anything that is not a read
 * (lib/apiGuard.ts), so the app shows the change at once; a tool that only reads leaves them be.
 */
async function beside<X>(memberId: string, reads: boolean, call: () => Promise<X>): Promise<X> {
  // As before: the route forgets them around every request (app/api/mcp/route.ts).
  if (!connFast()) return call();
  if (reads) return besideAll(call);
  forgetReads(memberId);
  try {
    return await besideAll(call);
  } finally {
    forgetReads(memberId);
  }
}

/** The proposal tools' feature: sending an uploaded document is Contracts, the rest are Proposals. */
export const toolFeature = (name: string): SoonKey => (name === "send_document_for_signature" ? "contracts" : "proposals");
/**
 * The server with the tools of a "Coming soon" feature (lib/soon.ts) registered as Coming soon: each keeps its name and
 * inputs, says Coming soon in its description, and answers every call with a plain refusal. Nothing runs, saves or sends.
 */
function soonTools(server: McpServer, ctx: T.Ctx, soon: (name: string) => SoonKey | null): McpServer {
  const reg = server.registerTool.bind(server) as (name: string, config: Record<string, unknown>, cb: (...a: unknown[]) => unknown) => unknown;
  return new Proxy(server, {
    get: (t, k, r) =>
      k === "registerTool"
        ? (name: string, config: Record<string, unknown>, cb: (...a: unknown[]) => unknown) => {
            const key = soon(name);
            if (!key) return reg(name, config, cb);
            const no = soonToolRefusal(key);
            return reg(name, { ...config, description: no, annotations: { ...(config.annotations as object), readOnlyHint: true, destructiveHint: false } }, () => run(ctx, async () => Promise.reject(new T.ToolProblem(no)), { anyPlan: true }));
          }
        : Reflect.get(t, k, r),
  });
}

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
/** Writes that spend, send, overwrite or delete: clients ask the member before each call. */
const CHANGE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

export function makeServer(ctx: T.Ctx): McpServer {
  const server = new McpServer({ name: "merlin", title: "Merlin", version: "1.0.0", websiteUrl: ctx.origin }, { instructions: sendWords(instructionsFor(soonFor("proposals", ctx.member.email), soonFor("contracts", ctx.member.email)), ctx.send) });
  // Agent access (lib/mcp/log.ts): every tool, here and in the files below, goes through agentCall: a tool the member
  // switched off refuses in plain words, unlock checks the daily spend limit, and each call leaves a row in the log
  // (the tool, when, credits, outcome and app; never the arguments or what came back).
  const page = `${(publicBase() ?? ctx.origin).replace(/\/$/, "")}/?p=agent`;
  const register = server.registerTool.bind(server) as (name: string, config: unknown, cb: (...a: unknown[]) => Promise<CallToolResult>) => unknown;
  // Each description leads with what the tool returns and when to use it (lib/mcp/routing.ts), and each answer ends
  // with up to two next moves (static words, never data), so assistants pick the right tool and keep going.
  (server as unknown as { registerTool: typeof register }).registerTool = (name, config, cb) =>
    register(name, routed(name, config), (...a: unknown[]) =>
      beside(ctx.member.id, onlyReads(name, config), () => agentCall({ memberId: ctx.member.id, app: ctx.app, page, base: publicBase() ?? ctx.origin }, name, a.length > 1 ? a[0] : undefined, () => cb(...a))).then((r) => nextMoves(name, r)));

  server.registerTool(
    "search_companies",
    {
      title: "Search companies",
      description:
        "Find companies on Merlin, ranked like the table (best fit first: past fractional hires, functions hired, recent seats, open roles). Returns each company's id, free facts, fit, functions hired and how many facts are locked. Use it for prospecting: no_function_yet finds companies that hired fractionals in other functions but not this one yet, a common next hire. fractional_friendly keeps companies with past fractional hires or an open role. repeat_hirer keeps companies with 2 or more fractional hires, or hires in 2 or more functions. hiring_now keeps companies with an open fractional role (often locked). Recently hired, the table's sentence \"companies that hired a fractional Finance leader in the last 6 months\": hired_function (one function or a list) with hired_within_months (3, 6, 12 or 24; 0 or left out is any time). A hire is a fractional leader's seat on file: C-level, VP, Head, Director, Lead, or a title that shows no level. A seat whose title reads below Lead (a Finance Manager, a Content Engineer) doesn't count, and neither does a full-time seat, an open role or a seat that has ended. A hire counts when its start month is at most that many months before this month (a start with only a year counts as December of that year). With them the results come most recent hire first and each company carries recent_hire (function, start, and the role only when the member can see it; never who held the seat). For a VP Sales looking for companies that just hired a fractional Finance leader and have no Sales yet: hired_function Finance, hired_within_months 6, no_function_yet Sales. Follow up with get_company.",
      inputSchema: {
        query: z.string().optional().describe('The member\'s own sentence ("digital marketing agencies doing $4M to $10M ARR in Texas"), read as the app\'s search bar reads it: the industry, revenue, size, place, function and signals it names become filters (listed back in understood, with not_used for words it skipped, and no_revenue_on_file for companies a revenue filter leaves out). Revenue is on file only as bands: with a revenue range, each company has revenue_fit "match" (its band lies inside the range) or "possible" (its band only overlaps it, with revenue_note), matches come first, and revenue_summary states both counts. Say possible matches as possible, never as matches. Words that name no filter, like a company name, match names, domains, functions, industries and facts the member can see. Locked facts are not searchable.'),
        function: fn.optional().describe(`Any seat in this function on file (hired, open or mentioned): ${list(FUNCTIONS)}`),
        function_hired: fn.optional().describe(`Companies that hired a fractional in this function: ${list(FUNCTIONS)}`),
        no_function_yet: fn.optional().describe(`Companies that hired fractionals in other functions and none in this one yet: ${list(FUNCTIONS)}`),
        hired_function: z
          .union([z.string(), z.array(z.string())])
          .optional()
          .describe(`Recently hired: companies with a fractional leader's hire in this function (a title below Lead, like a Finance Manager, doesn't count), or in any of a list (with hired_within_months for how recent): ${list(FUNCTIONS)}`),
        hired_within_months: z
          .number()
          .optional()
          .describe("Recently hired: the hire's start month is at most this many months before this month (3, 6, 12 or 24). 0 or left out is any time. A start with only a year counts as December. Without hired_function, a hire in any function."),
        fractional_friendly: z.boolean().optional().describe("Only companies with past fractional hires or an open fractional role."),
        repeat_hirer: z.boolean().optional().describe("Only repeat hirers: 2 or more fractional hires on file, or hires in 2 or more functions. Open roles don't count as hires."),
        hiring_now: z.boolean().optional().describe("Only companies with an open fractional role now."),
        industry: many("Industries", RN_INDUSTRIES).optional(),
        sells_to: many("Who it sells to: the industries of its customers, apart from its own industry (SaaS that sells to health care is industry SaaS, sells_to Health Care)", RN_INDUSTRIES).optional(),
        employees: many("Employee counts", RN_EMPLOYEES).optional(),
        revenue: many("Yearly revenue bands", RN_REVENUE).optional(),
        hq: z.string().optional().describe('A place: "Texas", "Austin, TX", "United Kingdom". A country or a state alone matches every HQ in it, however it was typed.'),
        country: z.string().optional().describe(`A country: ${list(COUNTRIES_FIRST.slice(0, 12))} and more. "US", "USA" and "UK" work too.`),
        region: z.string().optional().describe('A US state or a region or province: "California", "TX", "Ontario", "England".'),
        business_model: z.string().optional().describe(list(BUSINESS_MODELS)),
        sales_motion: z.string().optional().describe(list(RN_MOTIONS)),
        deal_size: z.string().optional().describe(list(RN_DEAL_SIZES)),
        sales_cycle: z.string().optional().describe(list(RN_SALES_CYCLES)),
        following: z.boolean().optional().describe("Only companies the member follows."),
        unlocked: z.boolean().optional().describe("Only companies where the member unlocked something."),
        sort: z
          .enum(["fit", "newest", "name", "employees", "revenue", "recent_hire"])
          .optional()
          .describe("fit (default), newest, name, employees, revenue or recent_hire (the most recent fractional hire first; the default with hired_function or hired_within_months)."),
        limit: z.number().int().optional().describe("How many to return, 1 to 25 (default 10)."),
        offset: z.number().int().optional().describe("Skip this many, to page through (use next_offset)."),
      },
      annotations: { title: "Search companies", ...READ },
    },
    (a) => run(ctx, () => T.searchCompanies(ctx, a)),
  );

  server.registerTool(
    "find_company",
    {
      title: "Find a company by its exact name",
      description:
        `A company by its exact full name or its website (acme.com), even one that is locked for the member: it comes back named, with its website, LinkedIn, About and free facts, for this answer only. Its lists and get_company keep it locked. Unlocking the company (${COMPANY_SAY}) keeps it named; adding a fact or a seat there makes it the member's. Its job postings, seats and people open with the company; a person's email and phone cost ${CONTACT_SAY} each once it is open. A part of a name finds nothing. Up to 25 new companies a day (100 on Pro), and 50 lookups that match nothing.`,
      inputSchema: { name: z.string().describe("The company's exact full name (legal suffixes like Inc. and a leading The don't matter) or its website.") },
      annotations: { title: "Find a company by its exact name", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => run(ctx, () => T.findCompanyByName(ctx, a)),
  );

  server.registerTool(
    "get_company",
    {
      title: "Get a company",
      description:
        `Everything the member can see about one company: its facts, each seat (function, type, status, dates, who held it, rate, why they hired, open or closed), the people there with their relationship, warm_paths (the best ways in: the fractional who held a seat and the exec who hired them, and once a seat holder is unlocked, the next step with them: Message, or Invite with the link), what is still locked and what each unlock costs, and what the member could add to earn credits. Locked values say what opens them and what comes first: at a locked company, its seats, people, emails and phones open after the company; a person's email and phone are ${CONTACT_SAY} each once the company is open. Use the ids here with unlock, add_person and follow_company.`,
      inputSchema: { company },
      annotations: { title: "Get a company", ...READ },
    },
    (a) => run(ctx, () => T.getCompany(ctx, a)),
  );

  server.registerTool(
    "list_open_roles",
    {
      title: "List open roles",
      description:
        `Open fractional GTM roles from the weekly scan of job boards, newest first, with when each was first listed. Each shows its title, function and whether a rate was posted. Most sit at a locked company: the company's industry, size and region show (or say they are not on file yet), and ${COMPANY_SAY} open the company with everything on it but rates, emails and phones: the job posting of its open roles, with the posted rate and hours when the posting gave them. since_days 7 answers "what's new this week". Filter by function and by the company's industry, size, revenue, HQ, or past fractional hires.`,
      inputSchema: {
        function: fn.optional(),
        since_days: z.number().int().optional().describe("Only roles first listed in the last N days (7 for this week)."),
        industry: many("Industries", RN_INDUSTRIES).optional(),
        employees: many("Employee counts", RN_EMPLOYEES).optional(),
        revenue: many("Yearly revenue bands", RN_REVENUE).optional(),
        hq: z.string().optional().describe("A place the company is based."),
        fractional_friendly: z.boolean().optional().describe("Only companies that hired fractionals before."),
        limit: z.number().int().optional().describe("How many to return, 1 to 40 (default 15)."),
      },
      annotations: { title: "List open roles", ...READ },
    },
    (a) => run(ctx, () => T.listOpenRoles(ctx, a)),
  );

  server.registerTool(
    "rate_benchmarks",
    {
      title: "Rate benchmarks",
      description:
        `What fractionals charge, by function and the client's revenue band at the time: the median and the middle half for monthly retainers (dollars a month) and hourly rates (dollars an hour), with how many people each figure counts. ${floorWords()} On the trial, Pro and Ultra. On Free it answers "${RATES_PRO}": no rate shows on Free.`,
      inputSchema: {
        function: fn.optional(),
        revenue: z.string().optional().describe(`Client revenue band: All, ${list(RN_REVENUE)}`),
      },
      annotations: { title: "Rate benchmarks", ...READ },
    },
    (a) => run(ctx, () => T.rateBenchmarks(ctx, a)),
  );

  server.registerTool(
    "my_account",
    {
      title: "My account",
      description:
        "The member's credits, their ideal client (the industries, company sizes, revenue and countries of the companies they want as clients), what they earned today and the daily cap, unlocks left today, the seats they hold on file with what is still missing on each (adding those earns credits), the companies they follow, their saved searches and their invite link (+10 credits each when a fractional they invite adds a first fact). Check it before suggesting an unlock.",
      inputSchema: {},
      annotations: { title: "My account", ...READ },
    },
    () => run(ctx, () => T.myAccount(ctx)),
  );

  server.registerTool(
    "unlock",
    {
      title: "Unlock",
      description:
        `On Pro and Ultra only a person's email and phone are ever locked (${CONTACT_SAY} each, where a fellow fractional or Merlin's starter set added them): everything else already shows. In the trial a company opens in full for 0 credits, up to ${TRIAL_OPENS_DAILY} a day. ` +
        `Spend credits to see locked facts. ALWAYS ASK THE MEMBER FIRST. Call it without confirm: it spends nothing and says what it would cost and open. Tell the member, and only if they say yes, call it again with the same arguments and confirm: true, which spends through the normal unlock and returns what is now visible. entity is "company", "seat" or "person". field is one field (for a seat: seat_holder, role, end, sourced, rate, posting, hours. For a person: name, title, email, phone, linkedin. For a locked company: identity, ${COMPANY_SAY} on Free, which opens everything on it but rates, emails and phones: its name, website and logo, every seat fact, who held each seat, the job posting of its open roles (with the posted rate only when one was posted, and never on Free: rates are on Pro) and its people's names, titles and LinkedIn) or "everything" on a company, seat or person. Facts are never sold one at a time on Free: they open with the company. A person's email and phone are ${CONTACT_SAY} each, on every plan, and only once the company is open: asked for at a locked company, unlock answers "Unlock this company first to get emails and phones." Only a fractional who keeps out of the directory is 1 credit for who held the seat and the role. Say what it opens from would_open, and mention a rate only when the role says one is on file.`,
      inputSchema: {
        entity: z.enum(["company", "seat", "person"]),
        id: z.string().describe("The company, seat or person id."),
        field: z.string().describe('The field to unlock, or "everything".'),
        confirm: z.boolean().optional().describe("true only after the member said yes to the cost."),
      },
      annotations: { title: "Unlock", ...CHANGE },
    },
    (a) => run(ctx, () => T.unlock(ctx, a)),
  );

  server.registerTool(
    "add_company_fact",
    {
      title: "Add a company fact",
      description:
        "Add a missing fact about a company that the member knows (earns 1 credit when the field was empty). Only add what the member told you or confirmed. get_company lists what is missing under you_can_add.",
      inputSchema: {
        company,
        field: z.string().describe("website, industry, employees, revenue, hq, linkedin, sells_to, customer_size, business_model, sales_motion, deal_size, sales_cycle, ownership or sales_team_size"),
        value: z.string().describe(
          `The value. Pick lists: industry (${list(RN_INDUSTRIES)}: what the company is), sells_to (up to 3 from the industry list, the industries of its customers, separated by a semicolon), customer_size (SMB, Mid-market, Enterprise), employees (${list(RN_EMPLOYEES)}), revenue (${list(RN_REVENUE)}), business_model (${list(BUSINESS_MODELS)}), sales_motion (${list(RN_MOTIONS)}), deal_size (${list(RN_DEAL_SIZES)}), sales_cycle (${list(RN_SALES_CYCLES)}), ownership (${list(OWNERSHIP_TYPES)}), sales_team_size (a whole number: how many people sell there today).`,
        ),
      },
      annotations: { title: "Add a company fact", ...WRITE },
    },
    (a) => run(ctx, () => T.addCompanyFact(ctx, a)),
  );

  server.registerTool(
    "add_person",
    {
      title: "Add a person",
      description:
        "Add a person the member knows at a company, such as the exec who hired a fractional (earns credits for each new fact). A name is required. Tie them to a seat with seat_id when they hired for it or the fractional reported to them. Only add what the member told you.",
      inputSchema: {
        company,
        seat_id: z.string().optional(),
        name: z.string().describe("First and last name."),
        title: z.string().optional(),
        relationship: z.string().optional().describe(list(RELATIONSHIPS)),
        email: z.string().optional(),
        phone: z.string().optional(),
        linkedin: z.string().optional(),
      },
      annotations: { title: "Add a person", ...WRITE },
    },
    (a) => run(ctx, () => T.addPerson(ctx, a)),
  );

  server.registerTool(
    "add_my_seat",
    {
      title: "Add my seat",
      description:
        "Add a seat the member held themselves (a fractional engagement), or facts on one of their own seats already on file (seat_id from my_account). Members can only add their own seats: the seat holder is always the member. Each new fact earns 1 credit. At a company new to Merlin those credits wait until another member confirms a fact on the seat or an admin does (the answer says +N when confirmed). Needs a function or a role. Use the client's real name as the member gives it, never an example or a placeholder, and for a company not on Merlin yet confirm its exact name and website with the member first. If they give a rate, ask who may see it and send rate_visibility. A seat Revenue Nomad found that nobody holds yet (claimable in get_company) becomes theirs with seat_id and claim: true, after they say it is theirs.",
      inputSchema: {
        company: z.string().optional().describe("The company's name (or id). Not needed with seat_id."),
        website: z.string().optional(),
        seat_id: z.string().optional().describe("One of the member's own seats, to add what is missing. Or, with claim, a seat nobody holds yet (marked claimable)."),
        claim: z.boolean().optional().describe("With seat_id: claim a seat Revenue Nomad found as the member's own. Their name goes on it, free to see for members who can see the company. Ask them first. Earns nothing by itself, 3 a day."),
        function: fn.optional(),
        role: z.string().optional().describe("The exact title, like Fractional VP Marketing."),
        type: z.string().optional().describe(list(ENGAGEMENT_TYPES)),
        status: z.string().optional().describe(list(STATUSES)),
        start: z.string().optional().describe("Year and month, like 2025-03."),
        end: z.string().optional().describe("Year and month, or Ongoing."),
        why_hired: z.string().optional().describe(list(HIRE_REASONS)),
        sourced: z.string().optional().describe(list(SOURCED_VIA)),
        pricing: z.string().optional().describe(list(PRICING_MODELS)),
        rate: z.string().optional().describe("As the member says it: 5000, $5,000, 5k, $5k/mo, 5000/month, 150/hr or $150 an hour. With no unit, 1,000 and up reads as a month, under it as an hour (or as the pricing model says)."),
        rate_visibility: z.enum(["members", "benchmarks_only"]).optional().describe("members: members who unlock it see it. benchmarks_only: it only counts in the benchmarks, never shown with their name or the seat."),
        hours: z.union([z.string(), z.number()]).optional().describe("Hours a week."),
        revenue_then: z.string().optional().describe(`The client's revenue at the time: ${list(RN_REVENUE)}`),
        employees_then: z.string().optional().describe(`The client's employees at the time: ${list(RN_EMPLOYEES)}`),
        why_now: z.union([z.string(), z.array(z.string())]).optional().describe(`What made the client move when it did, one or more: ${list(WHY_NOW)}`),
        end_reason: z.string().optional().describe(`Once the seat ended, why: ${list(END_REASONS)}`),
        introduced_by: z.string().optional().describe("Who introduced the member to this client. Private: only the member sees it, Merlin only counts it, and no tool returns it."),
      },
      annotations: { title: "Add my seat", ...WRITE },
    },
    (a) => run(ctx, () => T.addMySeat(ctx, a)),
  );

  server.registerTool(
    "follow_company",
    {
      title: "Follow a company",
      description: "Follow a company (or stop, with on: false) so it shows under Following in the app. Free.",
      inputSchema: { company, on: z.boolean().optional().describe("false to stop following.") },
      annotations: { title: "Follow a company", ...WRITE, idempotentHint: true },
    },
    (a) => run(ctx, () => T.followCompany(ctx, a)),
  );

  server.registerTool(
    "alerts",
    {
      title: "Saved searches",
      description:
        'Save, list, update or delete saved searches for new open roles, like "fractional Marketing roles at SaaS companies $5M to $20M". New matches go in the member\'s weekly email after each scan (once email is set up). These are the same saved lists the member sees in the Merlin app. action save takes the criteria and an optional name (and optionally the list\'s kind, columns and alert), list shows each with how many roles match now and this week (and its kind, columns and alert when it has them), update takes the id and the kind, columns or alert to change (its triggers, how often and where it goes), delete takes the id.',
      inputSchema: {
        action: z.enum(["save", "list", "update", "delete"]),
        id: z.string().optional().describe("For update and delete."),
        name: z.string().optional(),
        function: fn.optional(),
        industry: many("Industries", RN_INDUSTRIES).optional(),
        employees: many("Employee counts", RN_EMPLOYEES).optional(),
        revenue: many("Yearly revenue bands", RN_REVENUE).optional(),
        hq: z.string().optional(),
        fractional_friendly: z.boolean().optional().describe("Only companies that hired fractionals before."),
        kind: z.enum(LIST_KINDS).optional().describe("What the list holds in the app: companies, people, seats, roles (open roles) or fractionals."),
        columns: z.array(z.string().max(40)).max(30).optional().describe("The columns the list shows in the app's table, by column id (for companies: company, heldBy, seat, fns, industry, employees, revenue, hq, history, rate, decider, email)."),
        alert: z
          .object({
            on: z.boolean().optional(),
            triggers: z
              .array(z.enum(ALERT_TRIGGERS))
              .max(ALERT_TRIGGERS.length)
              .optional()
              .describe("What sets it off: role (a new open role), hire (a new fractional hire), seat (a seat ended), leader (a new decision maker on the company's website, Pro), fact (a fact changed), funding (raised funding, as its SEC filing says)."),
            every: z.enum(ALERT_EVERY).optional().describe("How often: instant (as it happens, Pro), daily (every morning) or weekly."),
            email: z.boolean().optional(),
            slack: z.boolean().optional(),
            bell: z.boolean().optional().describe("In the bell at the top of every page in the app."),
          })
          .optional()
          .describe("The list's alert, as the Alerts page in the app sets it: on or off, what sets it off, how often, and where (email, Slack, the bell). Given in part, the rest stays as it was. On Free, instant and the leader trigger are part of Pro and are refused in plain words."),
      },
      annotations: { title: "Saved searches", ...CHANGE },
    },
    (a) => run(ctx, () => T.alerts(ctx, a)),
  );

  // [google network] Only with RN_GOOGLE=1 (lib/google). The member's own network, never anyone else's.
  if (networkOn()) {
    server.registerTool(
      "save_my_network",
      {
        title: "Save my network",
        description:
          "Save who the member already knows at companies, from what you found in their own Gmail (or another inbox you can read for them), so Merlin can show them where they have a way in. Only when the member asks you to. Send conclusions only, never email text: for each company the website domain (best) or its exact name, and for a person their name and title, about how many emails went back and forth, the last (and first) contact date, whether replies go both ways, and the relationship. NEVER send subjects, bodies, snippets, quotes or any other field: an entry with anything else is refused and nothing is saved. Skip newsletters, notifications, automated senders and personal addresses (gmail.com and the like). Up to 200 entries a call, 5 calls a day. It is private to the member: other members and admins never see it, it earns and costs no credits, and the member can delete it on Merlin. A company they know someone at is named for them free. Fractionals the member knows (relationship \"fractional\") are kept so Merlin can suggest inviting them; the member picks who, and nothing is sent until they tap. Returns counts (matched, not_on_merlin, skipped, fractionals_saved) and the top warm matches to tell the member." +
          // Warm paths' own request (lib/paths/warm2Core.ts DEEPER_PROMPT) names no tool.
          (process.env.RN_WARM2 === "1" ? " This is the tool for \"find people I know at companies that fit me\" and \"save them to Merlin\"." : ""),
        inputSchema: {
          entries: z
            .array(
              z.looseObject({
                company: z.string().describe("The company's website domain (acme.com), or its exact name."),
                person_name: z.string().optional().describe("Their name, as in the From line."),
                person_title: z.string().optional().describe("Their job title, from a signature, if one is clear."),
                emails: z.number().optional().describe("About how many emails were exchanged with them."),
                last_contact: z.string().optional().describe("YYYY-MM-DD (or YYYY-MM) of the last email."),
                first_contact: z.string().optional().describe("YYYY-MM-DD (or YYYY-MM) of the first email."),
                both_ways: z.boolean().optional().describe("true when both sides wrote, not only one."),
                relationship: z
                  .enum(relationships() as [string, ...string[]])
                  .optional()
                  .describe('"fractional" for someone who works as a fractional, interim or part-time leader. For them, company may be their email address or their own firm, even one not on Merlin.'),
              }),
            )
            .describe("Up to 200 entries, warmest first. Only the fields listed: anything else refuses the call."),
        },
        annotations: { title: "Save my network", ...WRITE },
      },
      (a) => run(ctx, () => T.saveMyNetwork(ctx, a)),
    );

    server.registerTool(
      "my_network",
      {
        title: "My network",
        description:
          "The member's own network on Merlin: the companies they know someone at (from their Google Calendar and Contacts, Gmail for test members, and what they saved through save_my_network), warmest first, with warmth (Hot, Warm, Fading, Cold: the same grades Merlin prints on Crystal Ball's \"You know someone\" chip), the last contact, how many people and where it came from. Also seats_you_might_have_held: companies they met with over months, the same guesses Your seats offers to confirm. They are guesses, never seats: nothing is added unless the member says one was a seat they held (they confirm it on Your seats, or ask you to add it with add_my_seat). Only ever the member's own. It doesn't list the people's names or emails: those stay on Merlin's Your network page.",
        inputSchema: {},
        annotations: { title: "My network", ...READ },
      },
      () => run(ctx, () => T.myNetwork(ctx)),
    );
  }

  // Today's moves, and the voice their notes are written in (lib/moves.ts, lib/voice.ts). Each member's own.
  server.registerTool(
    "todays_moves",
    {
      title: "Today's moves",
      description:
        sendWords(
          "The member's moves for today, exactly as Merlin's Home shows them: up to three companies from their Crystal Ball, best first, each with why now, how likely (or Hiring now), the best way in on file (someone the member already knows there from their own network, the fractional who held a seat, an open role, or nothing yet), the one move to make, and for a move with a note the facts that note may use plus Merlin's own draft. You can draft each note in the member's voice (my_voice) from those facts only: never add a fact that isn't there, never a rate, and never guess a locked company's or a locked seat holder's name. The member sends every note themselves; Merlin never sends for them. The address of someone they know stays on Merlin, and so does everything about a person who comes from the member's Google Calendar or Contacts: for those the way in says only that the member knows someone there, how warm it is and whether they decide, with no name, title or history and no draft. Their name and the drafted note are on Merlin's Home; never guess a name, and leave [their first name] where it goes. Done and Snooze are the member's to press on Merlin.", ctx.send),
      inputSchema: {},
      annotations: { title: "Today's moves", ...READ },
    },
    () => run(ctx, () => T.todaysMoves(ctx)),
  );

  server.registerTool(
    "save_my_voice",
    {
      title: "Save my writing voice",
      description:
        "Save how the member writes short notes, so Merlin drafts their moves' notes in their voice. Only when the member asks. You read a sample of the member's OWN SENT mail on your side (a few dozen short messages they wrote), work out the style, and send CONCLUSIONS ONLY: one value for each field below and up to 5 short stock phrases of their own. NEVER paste message text, subjects, quotes, names, email addresses, links or numbers: a call with any other field, or a phrase that reads like mail, is refused and nothing is saved. Send them as one object, voice. Call it first without member_agreed: it saves nothing and returns the summary. Show the member that summary and ask if it's right, then call again with the same values and member_agreed: true. It is private to the member (other members and admins never see it), costs and earns no credits, and they can edit or remove it in Your profile on Merlin. Merlin itself never reads their email.",
      inputSchema: {
        voice: z
          .looseObject({
            greeting: z.string().describe(`How they open a note, one of: ${VOICE_GREETINGS.join(" | ")}. \"{first}\" stands for the reader's first name; send it literally.`),
            signoff: z.string().describe(`How they close before their name, one of: ${VOICE_SIGNOFFS.join(" | ")}`),
            name: z.string().describe(`The name under the sign-off, one of: ${VOICE_NAMES.join(" | ")} (their first name, their full name, or none).`),
            length: z.string().describe(`One of: ${VOICE_LENGTHS.join(" | ")}. short is about three sentences, medium about five.`),
            formality: z.string().describe(`One of: ${VOICE_FORMALITY.join(" | ")}`),
            contractions: z.boolean().describe("true when they write I'd and it's, false when they write I would and it is."),
            exclamations: z.string().describe(`One of: ${VOICE_EXCLAMATIONS.join(" | ")}`),
            emoji: z.boolean().describe("true when they use emoji in work notes."),
            opener: z.string().describe(`One of: ${VOICE_OPENERS.join(" | ")}. direct is straight to the point, smalltalk is a line of small talk first.`),
            phrases: z.array(z.string()).optional().describe(`Up to ${VOICE_PHRASES_MAX} short stock phrases they use again and again, each at most ${VOICE_PHRASE_CHARS} characters (\"Hope you're well\", \"No rush at all\"). Their own turns of phrase only: no names, addresses, links, numbers or anything quoted from a message.`),
          })
          .describe("The style conclusions. Only the fields listed: anything else refuses the call."),
        member_agreed: z.boolean().optional().describe("true only after the member saw the summary and said yes. Without it nothing is saved."),
      },
      annotations: { title: "Save my writing voice", ...CHANGE },
    },
    (a) => run(ctx, () => T.saveMyVoice(ctx, a)),
  );

  // Set-up from the member's own AI app (lib/setupDraft.ts, owner decision 2026-12-03): a draft the set-up screen shows. Open on every plan.
  server.registerTool(
    "set_up_my_merlin",
    {
      title: "Draft my Merlin set-up",
      description:
        `Draft the member's Merlin set-up from what you already know about their fractional work from your conversations and memory: what they do, their best fractional clients, their ideal client and how many clients they take on. Use it when the member asks you to set up Merlin, or pastes the set-up request from Merlin's start screen. Send only what you know or can fairly conclude; leave out anything you would be guessing. Values must come from the lists below, spelled as listed; anything else is left out and said back. Never send people's names, emails, message text or anything confidential about a client beyond its company name. It saves a DRAFT only: Merlin's set-up screen fills in by itself and the member checks every part there; nothing reaches their profile until they say Looks right. Show the member the draft it returns. Costs and earns no credits. Only before they finish set-up.`,
      inputSchema: {
        function: z.string().optional().describe(`What they do as a fractional, one of: ${list(FUNCTIONS)}`),
        title: z.string().optional().describe("Their fractional title as they say it, e.g. Fractional CMO. At most 80 characters."),
        best_clients: z
          .array(z.object({ name: z.string().describe("The company's name."), website: z.string().optional().describe("Its website, e.g. acme.com, when you know it.") }))
          .optional()
          .describe(`Up to ${DRAFT_CLIENTS_MAX} of their best fractional clients, companies they worked with as a fractional, best first.`),
        ideal_client: z
          .object({
            industries: z.array(z.string()).optional().describe(`Industries they do their best work in, up to ${DRAFT_VALUES_MAX}, from: ${list(RN_INDUSTRIES)}`),
            sellsTo: z.array(z.string()).optional().describe(`Who those companies sell to, from the same industry list.`),
            customerSize: z.array(z.string()).optional().describe(`The size of those companies' customers, from: ${list(CUSTOMER_SIZES)}`),
            businessModel: z.array(z.string()).optional().describe(`From: ${list(BUSINESS_MODELS)}`),
            motion: z.array(z.string()).optional().describe(`Sales motion, from: ${list([...RN_MOTIONS, "Sales-led"])}`),
            revenue: z.array(z.string()).optional().describe(`Annual revenue bands, from: ${list(RN_REVENUE)}`),
            employees: z.array(z.string()).optional().describe(`Company size in employees, from: ${list(RN_EMPLOYEES)}`),
            dealSize: z.array(z.string()).optional().describe(`Those companies' typical deal size, from: ${list(RN_DEAL_SIZES)}`),
            salesCycle: z.array(z.string()).optional().describe(`Their sales cycle, from: ${list(RN_SALES_CYCLES)}`),
            countries: z.array(z.string()).optional().describe("Countries where the companies are based, e.g. United States."),
          })
          .optional()
          .describe("Their ideal client: the kind of company they want next. Each part optional."),
        client_count: z.number().optional().describe(`How many fractional clients they have now (${CLIENT_COUNTS.join(", ")}; 4 means four or more).`),
        looking: z.boolean().optional().describe("true when they want a new client now."),
        hired_before: z.array(z.string()).optional().describe(`Which fractional functions are usually hired at a company before them, from: ${list(FUNCTIONS)}`),
      },
      annotations: { title: "Draft my Merlin set-up", ...WRITE },
    },
    (a) => run(ctx, () => T.setUpMyMerlin(ctx, a as Record<string, unknown>), { anyPlan: true }),
  );

  // Your pipeline (lib/pipeline.ts): the member's own deals, moved by what Merlin sees and by the member. Reads and the member's own changes, never a credit.
  server.registerTool(
    "my_pipeline",
    {
      title: "My pipeline",
      description:
        "The member's own pipeline on Merlin: each company they reached out to, its stage (Target for a company a peer referred to them, not written to yet; Sent, Replied, Meeting, Proposal, Won, Went quiet, Lost, Not now), how Merlin knows (from their note, Merlin messages, their calendar, their Gmail headers when connected), the channel, who it went to, the date of each stage, the next step and follow-up date, their private notes and a short log. Also the follow-ups due today with Merlin's words for them, the intros they asked for (and ones other members asked of them), the count in each stage and the month's value of what they won. Merlin moves the stages it can see; the member can move a deal to any stage but Went quiet themselves (update_pipeline). A company is named only where the member can see it, and a person from the member's Google account is never named: their name is on Merlin. Only ever the member's own. Costs and earns no credits.",
      inputSchema: {},
      annotations: { title: "My pipeline", ...READ },
    },
    () => run(ctx, () => T.myPipeline(ctx)),
  );

  server.registerTool(
    "update_pipeline",
    {
      title: "Update my pipeline",
      description:
        "Change one entry of the member's pipeline, only when the member asks: move it to a stage by hand (action move, with stage: Target, Sent, Replied, Meeting, Proposal, Won, Lost or Not now; recorded as the member's own), mark it Lost or Not now, reopen it (a Lost, Not now, Went quiet or Won back to where it was), or add a private note. Merlin still moves what it can see by itself (a reply on Merlin, the calendar, Gmail headers when connected, a signed proposal on Ultra); Went quiet is Merlin's alone. Pass entry_id from my_pipeline (or company_id). Notes are the member's alone. Costs and earns no credits.",
      inputSchema: {
        entry_id: z.string().optional().describe("The entry's id, from my_pipeline."),
        company_id: z.string().optional().describe("The company's id, when there is no entry_id."),
        action: z.enum(["move", "lost", "not_now", "reopen", "note"]).describe("move (with stage), lost, not_now, reopen, or note (with note)."),
        stage: z.enum(["Target", "Sent", "Replied", "Meeting", "Proposal", "Won", "Lost", "Not now"]).optional().describe("For action move: the stage to move it to."),
        note: z.string().optional().describe("The note's text, for action note. Up to 1,000 characters."),
      },
      annotations: { title: "Update my pipeline", ...CHANGE },
    },
    (a) => run(ctx, () => T.updatePipeline(ctx, a)),
  );

  server.registerTool(
    "my_voice",
    {
      title: "My writing voice",
      description:
        "The member's saved writing voice on Merlin: the style conclusions (greeting, sign-off, length, tone, contractions, exclamation marks, emoji, how they open, their stock phrases), or that none is saved yet. Use it to write a move's note the way they write. Only ever the member's own, and never message text.",
      inputSchema: {},
      annotations: { title: "My writing voice", ...READ },
    },
    () => run(ctx, () => T.myVoice(ctx)),
  );

  // The proposal builder (lib/mcp/proposals.ts): the member's own proposals, sent only after they say so.
  // Proposals "Coming soon" for this member (RN_SOON, lib/soon.ts): only sending their own document for signature (Contracts) is offered.
  // Proposals or Contracts "Coming soon" for this member (lib/soon.ts; for everyone while its switch is off): its tools answer Coming soon.
  const soonNow = (name: string): SoonKey | null => (soonFor(toolFeature(name), ctx.member.email) ? toolFeature(name) : null);
  registerProposalTools(soonTools(server, ctx, soonNow), ctx, run);
  // Evidence Bank (lib/mcp/evidence.ts): the member's own cases, matched to a company, saved only after they say so. Close.
  // Evidence Bank "Coming soon" for this member: none of its tools is offered.
  if (!soonFor("evidence", ctx.member.email)) registerEvidenceTools(server, ctx, run);
  // The record of wins (lib/mcp/wins.ts): a win the member's own Claude or ChatGPT adds. Only with RN_PULSE_WINS=1.
  if (pulseWinsOn() && !soonFor("evidence", ctx.member.email)) registerWinTools(server, ctx, run);
  // The weekly pulse (lib/mcp/pulse.ts): a client's week the member's own Claude or ChatGPT read. Only with RN_PULSE=1.
  if (pulseOn() && !soonFor("evidence", ctx.member.email)) registerPulseTools(server, ctx, run);
  // Peers (lib/mcp/peers.ts): the member's peers, referring a company to a peer (asks first), and the referrals for them.
  registerPeerTools(server, ctx, run);
  // Your way into a company (lib/mcp/ways.ts): the routes with how warm each is in words, read only. With ways in on (RN_PATHS): the
  // sources are independent, so the LinkedIn file, a contacts CSV and fellow fractionals give routes without Google. The
  // locked-match rule holds there as in the app (a locked company's routes stay closed; people from the member's own files are never named).
  if (pathsOn()) registerWayTools(server, ctx, run);
  // The member's recent Granola calls (lib/mcp/granola.ts), read only. Only with RN_GRANOLA=1.
  if (granolaOn()) registerGranolaTools(server, ctx, run);
  // A call, ready for Claude (lib/mcp/calls.ts): what a call workflow prepared. Only with RN_CALL_TRIGGERS=1.
  if (callTriggersOn()) registerCallTools(server, ctx, run);
  // Approve, then send (lib/mcp/send.ts): an agent queues a note for the member's tap, never sends one. Only with RN_SEND=1, and for a member it is on for.
  if (ctx.send) registerSendTools(server, ctx, run);
  // The member's clients from their own SOWs (lib/mcp/clients.ts), as drafts they check in Money. Only with RN_MONEY_SOW=1, on every plan.
  if (moneySowOn()) registerClientTools(server, ctx, run);
  // The bundled jobs (lib/mcp/jobs.ts): a call brief, the next clients, a first note and the week's changes, each one
  // call built on the tools above (same locks, plan rules and log), read only.
  registerJobTools(server, ctx, run);

  return server;
}

function routed(name: string, config: unknown): unknown {
  if (!config || typeof config !== "object") return config;
  const c = config as { description?: unknown };
  // A tool held back as Coming soon (soonTools): its description is the refusal alone, never a "Use this when".
  if (typeof c.description === "string" && c.description.startsWith("Coming soon: ")) return c;
  return { ...c, description: routedDescription(name, c.description) };
}

function nextMoves(name: string, r: CallToolResult): CallToolResult {
  const first = r.content?.[0];
  if (r.isError || !first || first.type !== "text") return r;
  return { ...r, content: [{ ...first, text: withNextMoves(name, first.text) }, ...r.content.slice(1)] };
}
