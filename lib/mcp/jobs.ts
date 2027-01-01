/**
 * The connector's bundled jobs: one call each for what members ask their assistant most, built on
 * the tools that already exist (lib/mcp/tools.ts, ways.ts, proposals, the pipeline), so the locks,
 * plan rules and privacy gates are the same ones. Nothing here spends, sends or writes.
 *
 *   prep_meeting(company)      a call brief: facts, seats with who held them and rates as the member
 *                              sees them, people, ways in, open roles, their proposals and pipeline
 *                              stage there, a rate benchmark, and 3 to 5 questions from those facts
 *                              (templates, no model call). A locked company stays locked and says
 *                              what opening it costs; its name is never given or guessed.
 *   find_clients(filters)      hiring now in the member's function, then companies that hired
 *                              fractionals in other functions but not theirs yet, the member's ideal
 *                              client first across both (clientOrder), each with a reason
 *                              built from facts and the best way in when Merlin has one.
 *   draft_outreach(person|co)  a short note in the member's saved voice, and Gmail's compose link only
 *                              when the person's address is visible to the member and may be written
 *                              to (the app's Open in Gmail rule: lib/moveNote.ts gmailLink, the
 *                              recipient lookup app/post/recipientModel.ts, lib/send addressProblem,
 *                              and never California, outside the US or opted out: lib/clay/rules.ts).
 *   weekly_changes()           the last 7 days at followed companies and saved searches: the
 *                              member's own alert lines (lib/inbox.ts, written as they see Merlin) and
 *                              new open roles, counted and listed.
 */
import { SHORT_LIST_MAX } from "../picks/engine";
import type { RadarSigView } from "../radar/types";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { FUNCTIONS, RN_EMPLOYEES, RN_INDUSTRIES, RN_REVENUE } from "../tableFields";
import { CONTACT_SAY } from "../priceWords";
import { clayPersonPlace, connectorState, loadSeed, loadState, memberOwnPubIds, needFor, voiceOf } from "../table";
import { companyHiring, forWhom } from "../oppKind";
import { crystalFits, fitParts, icpIsBlank, ICP_KEYS } from "../idealClient";
import type { Icp, IcpKey } from "../tableTypes";
import { coFitFacts, isFirm, shown, isDemandRole, isHiringRole, isOpenRole, type CoInfo } from "@/app/post/model";
import { recipientEmail } from "@/app/post/recipientModel";
import { draftNote, gmailLink, noteFacts, peerDraft, type NoteFacts } from "../moveNote";
import { companyStory, peerTieOf, pickRecipient } from "../outreachStory";
import { seatGoing, seatUndated } from "../seatNow";
import { seatTitle } from "../seatTitle";
import { readOf } from "../read/theRead";
import { fromGoogle, isBuyer, personNoteMove } from "../moves";
import { tieOf } from "../warmNote";

import { addressProblem } from "../send";
import { neverWhy } from "../clay/rules";
import { bareFunction } from "../partners";
import { knownView, pathsOn } from "../paths/index";
import { pipelineViewFor } from "../pipelineActions";
import { STAGE_WORDS } from "../pipeline";
import { listProposals } from "../proposals/store";
import { publicBase } from "../links";
import { alertMatches, type SavedSearch } from "./alerts";
import type { Uncleared } from "../scan/clearedOnFile";
import { leftOutNow, memberView } from "./view";
import { OLD_POSTING_DAYS } from "../picks/facts";
import { noteShown } from "../picks/learn";
import { readNeed } from "../needSigns";
import { hiringFit } from "../countRules";
import { FEATURE_NAME } from "../radar/types";
import { calledDecider, sizeOnFile } from "../decidesTitle";
import { tidyLine } from "../matchRules";
import { roleLevel } from "../seniority";
import { byWork, roleLabel, workOfRec } from "../roleWork";
import { waysIn } from "./ways";
import { draftCaseIds, noteDraftedFor } from "../evidence/store";
import { COMPANY_IN_THE_APP, IN_THE_APP, lockSay } from "./apps";
import * as T from "./tools";

type Run = (ctx: T.Ctx, work: () => Promise<T.ToolOut>) => Promise<CallToolResult>;
const DAY = 86_400_000;
const LOCKED_NAME = "Locked company";

/** A company's free facts in a line ("SaaS · $5M to $20M · 51 to 200 · Denver, CO"). */
const factsLine = (i: CoInfo) => [shown(i.c.cells.industry), shown(i.c.cells.revenue), shown(i.c.cells.employees) ? `${shown(i.c.cells.employees)} employees` : null, shown(i.c.cells.hq)].filter(Boolean).join(" · ");
const nameOf = (i: CoInfo) => (i.c.hidden ? LOCKED_NAME : i.c.name);
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

/* ---------- prep_meeting ---------- */

/**
 * Questions for the call, from facts on file only: each says what it rests on. Never a company's
 * name (the member knows it; a locked one stays unnamed), never a number that isn't on file.
 */
export function prepQuestions(i: CoInfo, fn: string | null): string[] {
  const out: string[] = [];
  const engs = i.engs.filter((e) => !isOpenRole(e));
  const ended = engs.find((e) => shown(e.cells.status) === "Ended" || (shown(e.cells.end) && shown(e.cells.end) !== "Ongoing"));
  if (ended) {
    const what = shown(ended.cells.role) ?? (shown(ended.cells.function) ? `fractional ${shown(ended.cells.function)} seat` : "fractional seat");
    out.push(`Your ${what} ended${shown(ended.cells.end) && shown(ended.cells.end) !== "Ongoing" ? ` in ${shown(ended.cells.end)}` : ""}. What worked, and what would you want done differently this time?`);
  }
  const open = byWork(i.engs.filter(isHiringRole))[0] ?? byWork(i.engs.filter(isDemandRole))[0];
  if (open) {
    const title = shown(open.cells.role) ? `${shown(open.cells.role)} role` : shown(open.cells.function) ? `${shown(open.cells.function)} role` : "role";
    const whom = forWhom(open.kind);
    if (whom) out.push(`You list ${/^[aeiou]/i.test(title) ? "an" : "a"} ${title} for ${whom}. What does the client need done by day 90, and who there decides?`);
    else out.push(`You have an open ${title}${open.openedAt || open.opened ? ` listed ${day(open.openedAt ?? open.opened)}` : ""}. What has to be true by day 90 for that hire to be a win?`);
  }
  const others = fn ? i.fnState.hired.filter((f) => f !== fn) : i.fnState.hired;
  if (others.length && fn && !i.fnState.hired.includes(fn)) out.push(`You have brought in fractional ${others.slice(0, 2).join(" and ")} help. How is that going, and who owns ${fn} today?`);
  else if (fn && i.fnState.hired.includes(fn)) out.push(`You have had fractional ${fn} help before. What did it leave behind, and what is still open?`);
  const why = engs.map((e) => shown(e.cells.reason)).find(Boolean);
  if (why) out.push(`Last time you hired a fractional, the reason on file was "${why}". Is that still the main driver?`);
  const raise = i.c.funding?.raises[0];
  if (raise) out.push(`You raised funding (${raise.on.slice(0, 7)}, from the SEC filing). What does the board expect from ${fn ?? "this seat"} this year?`);
  const rev = shown(i.c.cells.revenue);
  if (out.length < 5 && rev) out.push(`At ${rev.replace(/\s*[\u2013\u2014-]\s*/g, " to ")} in revenue, what is the next milestone, and what is in the way?`);
  if (out.length < 3) out.push("What made now the right time to talk?");
  if (out.length < 3) out.push(`If this goes well, what does success look like in six months${fn ? ` for ${fn}` : ""}?`);
  if (out.length < 3) out.push("Who else weighs in on this decision, and when do you want to decide?");
  return out.slice(0, 5);
}

export async function prepMeeting(ctx: T.Ctx, a: { company?: string }): Promise<T.ToolOut> {
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  const i = T.companyInfo(mv, a.company);
  const base = publicBase() ?? ctx.origin;
  const co = T.companyOut(i, mv, base, await T.aboutOf(ctx, i));
  const fn = me.function ?? null;
  const pub = i.c.id;
  // The member's own work with them: pipeline entries and proposals, the member's alone.
  const pipe = await pipelineViewFor(ctx.member.token).catch(() => null);
  const deals = (pipe?.entries ?? []).filter((e) => e.company === pub).map((e) => ({ entry_id: e.id, stage: STAGE_WORDS[e.stage], ...(e.next ? { next_step: e.next } : {}), ...(e.due ? { follow_up_due: e.due } : {}) }));
  const props = await listProposals(ctx.member.token, ctx.origin).catch(() => null);
  const proposals = (props?.proposals ?? []).filter((p) => p.company.id === pub).map((p) => ({ proposal_id: p.id, title: p.title, status: p.status, updated: p.updatedAt.slice(0, 10) }));
  // The rate band for the seat: the member's function (else the last seat's), at the company's revenue band when it is on file.
  const seatFn = fn ?? i.engs.map((e) => shown(e.cells.function)).find(Boolean) ?? null;
  const rev = shown(i.c.cells.revenue);
  let rate: T.ToolOut | null = null;
  if (seatFn) {
    rate = await T.rateBenchmarks(ctx, { function: seatFn, ...(rev && (RN_REVENUE as readonly string[]).includes(rev) ? { revenue: rev } : {}) }).catch(() => T.rateBenchmarks(ctx, { function: seatFn }).catch(() => null));
  }
  // Ways in: the member's routes (ways in on), else the warm paths get_company gives.
  let ways: T.ToolOut | null = null;
  if (pathsOn()) ways = await waysIn(ctx, { company_id: pub }).catch(() => null);
  return {
    company_id: pub,
    company: nameOf(i),
    ...(i.c.hidden
      ? {
          locked: true,
          locked_note: `This company is locked for the member. Describe it by its free facts (${factsLine(i) || "few on file yet"}) and its id; never guess its name. ${lockSay(`Opening it is unlock with entity company, field identity (${T.openCost(i)}${i.c.empty ? "" : ", or free where the member's plan says so"}), which opens everything on it but rates, emails and phones: ask the member first.`, COMPANY_IN_THE_APP)}`,
        }
      : {}),
    facts: Object.fromEntries(["industry", "employees", "revenue", "hq", "website", "linkedin", "about", "sells_to", "business_model", "sales_motion", "deal_size", "sales_cycle", "ownership"].filter((k) => co[k] !== undefined).map((k) => [k, co[k]])),
    fit: co.fit ?? null,
    fit_reason: co.fit_reason ?? null,
    ...(co.who_leads ? { who_leads: co.who_leads } : {}),
    // The read: who leads the member's function, the likely need, who to approach and the member's angle (lib/read/theRead.ts).
    ...T.readOut(i, mv),
    ...(co.funding ? { funding: co.funding, last_raise: co.last_raise } : {}),
    seat_history: ((co.seats as T.ToolOut[]) ?? []).filter((s) => !s.open_role),
    open_roles: byWork(i.engs.filter(isDemandRole)).map((e) => T.roleOut(i, e, mv)),
    people: co.people ?? [],
    ways_in: ways ?? { warm_paths: co.warm_paths },
    your_pipeline: deals.length ? deals : "Not in the member's pipeline yet.",
    your_proposals: proposals.length ? proposals : "No proposals with this company yet.",
    rate_benchmark: rate ? { for: `${seatFn}${rev ? `, clients at ${rev}` : ""}`, ...rate } : "No function to benchmark: the member sets theirs in their profile on Merlin.",
    still_locked: co.locked,
    questions_to_ask: prepQuestions(i, fn),
    how_to_use:
      "A brief for the member's call. Use only what is here: never add a fact, a name or a number. Who held a seat, a rate, a person's name or email reads as locked where the member can't see it: " + lockSay("say what opening it costs, and unlock only after the member says yes.", "say so, and that the member opens it in the Merlin app.") + " The questions come from the facts on file; the member picks which to ask.",
  };
}

/* ---------- find_clients ---------- */

export interface FindArgs {
  query?: string;
  function?: string;
  industry?: string[];
  employees?: string[];
  revenue?: string[];
  hq?: string;
  limit?: number;
}

/**
 * Where a company stands for the member's ideal client (live audit, Dec 2026: companies of 1,001+ led the list of a member
 * whose clients have 11 to 200 people): 0 it fits, 1 nothing on file says it doesn't, 2 a fact on file does. `asked`: what
 * the call itself filters on, which comes before the ideal client.
 */
export function clientOrder(icp: Icp | null | undefined, facts: Parameters<typeof fitParts>[1], asked: readonly IcpKey[] = []): 0 | 1 | 2 {
  if (!icp) return 0;
  const mine = { ...icp } as Icp;
  for (const k of asked) (mine as unknown as Record<string, unknown>)[k] = [];
  if (icpIsBlank(mine)) return 0;
  if (crystalFits(mine, facts)) return 0;
  const parts = fitParts(mine, facts);
  return ICP_KEYS.some((k) => parts[k] === false) ? 2 : 1;
}

export async function findClients(ctx: T.Ctx, a: FindArgs): Promise<T.ToolOut> {
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  const fn = a.function ? (FUNCTIONS as readonly string[]).find((f) => f.toLowerCase() === String(a.function).toLowerCase()) ?? null : me.function ?? null;
  if (a.function && !fn) throw new T.ToolProblem(`function "${String(a.function).slice(0, 40)}" isn't one of: ${FUNCTIONS.join(", ")}`);
  const limit = Math.max(1, Math.min(10, Math.floor(Number(a.limit) || 5)));
  const picked = new Map<string, { i: CoInfo; reason: string; role?: T.ToolOut; bucket: string }>();
  // The member's own companies (a seat held now or before, a former employer, a won deal) are never a client to find.
  const own = await memberOwnPubIds(ctx.member.id).catch(() => new Set<string>());
  for (const c of me.clients ?? []) own.add(c.id);
  for (const i of mv.infos) if (i.engs.some((e) => e.yours)) own.add(i.c.id);
  // 1. Hiring now in the member's function (open leaders' roles, the last 60 days, fractional first, then newest). One per company: openRoles
  // already lists one per company and role, and leaves full-time jobs out.
  // A sentence in query ("agencies doing $4M to $10M") narrows by what it names, as the app's search bar reads it.
  const read = T.queryFilters(a.query, fn);
  const narrow = { industry: a.industry?.length ? a.industry : read?.f.industry.length ? read.f.industry : undefined, employees: a.employees?.length ? a.employees : read?.f.employees.length ? read.f.employees : undefined, revenue: a.revenue?.length ? a.revenue : read?.f.revenue.length ? read.f.revenue : undefined };
  if (fn) {
    const strict = needFor(await loadSeed(), await loadState(), ctx.member);
    const { roles } = await T.openRoles(mv, { function: fn, since_days: 60, ...narrow, hq: a.hq });
    for (const { i, e } of roles) {
      // A listing through an intermediary is filed under the poster, never the client: no company hiring (lib/oppKind.ts companyHiring).
      if (!companyHiring(e.kind)) continue;
      // A role under a leader is no reason to call on a company (lib/seniority.ts).
      if (roleLevel(shown(e.cells.role), shown(e.cells.type)) === "support") continue;
      if (own.has(i.c.id) || picked.has(i.c.id) || (a.query && !read && !`${i.c.name} ${factsLine(i)}`.toLowerCase().includes(String(a.query).toLowerCase()))) continue;
      // A board that dates it further back than this: no reason to write now, whenever Merlin found it (RN_NEED, for whom it is on).
      if (strict && e.posted && Date.now() - Date.parse(e.posted) > OLD_POSTING_DAYS * 86_400_000) continue;
      const title = shown(e.cells.role) ?? `${fn} role`;
      picked.set(i.c.id, { i, bucket: "Hiring now in your function", role: T.roleOut(i, e, mv), reason: `${roleLabel(title, workOfRec(e))}: ${title}${((d) => (d ? ` listed ${day(d)}` : ""))(T.listedDay(e))}. ${T.fitWhy(i)}` });
    }
  }
  // Beside those (RN_NEED): a dated sign in Crystal Ball that they need the member's function, hired a fractional before or not, in its own
  // words. The member's ideal client applies, as on their page. Only for their own function: it is what Crystal Ball reads.
  const need = fn && fn === me.function ? await readNeed(ctx.member.token, Date.now(), await leftOutNow()) : null;
  const signs = need?.said ?? null;
  // The one order of every list (lib/picks/engine.ts placeOf): whole picks, then by what happened there. One they left out is last.
  const place = (id: string) => need?.ranks[id] ?? 0;
  const addSign = (id: string, sign: RadarSigView) => {
    const i = mv.byId.get(id);
    if (!i || picked.has(id) || own.has(id) || isFirm(i.c) || hiringFit(me.icp, coFitFacts(i.c)) !== "fit" || !T.inAsk(i, { ...narrow, hq: a.hq })) return;
    if (a.query && !read && !`${i.c.name} ${factsLine(i)}`.toLowerCase().includes(String(a.query).toLowerCase())) return;
    picked.set(id, { i, bucket: `A ${fn} sign in ${FEATURE_NAME}`, reason: `${sign.line.replace(/\.$/, "")}. ${T.fitWhy(i)}` });
  };
  for (const [id, sign] of signs ?? []) if (!need!.filled.has(id)) addSign(id, sign);
  // 2. Hired fractionals in other functions, none in the member's yet (the usual next hire), best fit first: at companies the
  // size and industry of the member's ideal client, where the call names neither, then at any.
  const icp = me.icp ?? null;
  const searchFor = (f: { industry?: string[]; employees?: string[] }) =>
    T.searchCompanies(ctx, {
      query: a.query,
      industry: f.industry,
      employees: f.employees,
      revenue: a.revenue,
      hq: a.hq,
      ...(fn ? { no_function_yet: fn } : { fractional_friendly: true }),
      limit: 25,
    });
  const ideal = { industry: narrow.industry ? a.industry : icp?.industries?.length ? icp.industries : undefined, employees: narrow.employees ? a.employees : icp?.employees?.length ? icp.employees : undefined };
  const searches = [...(ideal.industry !== a.industry || ideal.employees !== a.employees ? [await searchFor(ideal)] : []), await searchFor({ industry: a.industry, employees: a.employees })];
  for (const c of searches.flatMap((x) => (x.companies as T.ToolOut[]) ?? [])) {
    const i = mv.byId.get(String(c.id));
    if (!i || picked.has(i.c.id) || own.has(i.c.id)) continue;
    const others = i.fnState.hired.filter((f) => f !== fn);
    const now = place(i.c.id) > 0 ? need?.change(i.c.id) : null;
    picked.set(i.c.id, {
      i,
      bucket: fn ? `Hired fractionals, no ${fn} yet` : "Hires fractionals",
      reason: `${now ? `${now.line.replace(/\.$/, "")}. ` : ""}${others.length ? `Hired fractional ${others.slice(0, 3).join(", ")}${fn ? `, no fractional ${fn} on file yet` : ""}. ` : ""}${T.fitWhy(i)}${c.no_function_yet_note ? ` ${c.no_function_yet_note}.` : ""}`,
    });
  }
  // Where one thing happened that Crystal Ball has no signal for: only while the whole list is still a short one.
  for (const id of need?.filled ?? []) if (picked.size < SHORT_LIST_MAX) addSign(id, signs!.get(id)!);
  // The member's ideal client first, across both: then companies with nothing on file against it, then the rest. In each, hiring now first.
  const asked: IcpKey[] = [...(narrow.industry ? (["industries"] as const) : []), ...(narrow.employees ? (["employees"] as const) : []), ...(narrow.revenue ? (["revenue"] as const) : []), ...(a.hq ? (["countries"] as const) : [])];
  const top = [...picked.values()].map((x) => ({ x, o: clientOrder(icp, coFitFacts(x.i.c), asked) })).sort((p, q) => place(q.x.i.c.id) - place(p.x.i.c.id) || p.o - q.o).slice(0, limit).map((y) => y.x);
  const out: T.ToolOut[] = [];
  for (const x of top) {
    let way: T.ToolOut | null = null;
    if (!x.i.c.hidden && pathsOn()) {
      const w = await waysIn(ctx, { company_id: x.i.c.id }).catch(() => null);
      const r = (w?.routes as T.ToolOut[] | undefined)?.[0];
      if (r) way = { way_in: r.way_in, through: r.through };
    }
    out.push({
      company_id: x.i.c.id,
      company: nameOf(x.i),
      ...(x.i.c.hidden ? { locked: true, about: x.i.teaser || factsLine(x.i) || "Few facts on file yet" } : { about: factsLine(x.i) }),
      why: x.bucket,
      reason: x.reason,
      ...(x.role ? { open_role: { title: x.role.role ?? x.role.function, listed_since: x.role.listed_since, posted_rate: x.role.posted_rate, ...(x.role.kind_label ? { kind_label: x.role.kind_label } : {}) } } : {}),
      ...T.readOut(x.i, mv, null, fn),
      ...(way ? { best_way_in: way } : x.i.c.hidden ? { best_way_in: "Opens with the company: its ways in stay closed until the member opens it." } : {}),
    });
  }
  noteShown(ctx.member.token, top.map((x) => x.i.c.id));
  return {
    for_function: fn ?? "No function set: the member sets theirs in their profile on Merlin. Showing companies that hire fractionals.",
    total_found: picked.size,
    clients: out,
    ...(out.length ? {} : { note: "Nothing matched. Try fewer filters, or another function." }),
    how_to_use: `Ranked: ${need ? "the companies with the most reasons to write to now first, then the ones where two things happened lately, then one, then the rest. Between equals, " : ""}companies that fit the member's ideal client first, and in each group the ones hiring now in the member's function first, then ${signs?.size ? `companies with a dated sign in ${FEATURE_NAME} that they need that function, whether or not they hired a fractional before, then ` : ""}companies that hired fractionals in other functions but not theirs yet. Pass each reason on as it is. A locked company is described by its facts and id, never named. prep_meeting gives the full brief on any of them.`,
  };
}

/* ---------- draft_outreach ---------- */

/*
 * The note is the app's (lib/moveNote.ts draftNote on the outreach engine, lib/outreachStory.ts): a true trigger on
 * file, the member's closest proof, a short guess and an ask shaped like how the company buys, or no note and what is
 * missing (docs/outreach-logic.md). The tool's name and inputs are as they were; only what it answers changed.
 */
export async function draftOutreach(ctx: T.Ctx, a: { person_id?: string; company?: string }): Promise<T.ToolOut> {
  if (!a.person_id && !a.company) throw new T.ToolProblem("Pass person_id (from get_company or prep_meeting) or company (its id).");
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  let i: CoInfo;
  let p = null as CoInfo["people"][number]["p"] | null;
  // A seat id from get_company's warm_paths is as good as a person's: who holds or held it.
  const bySeat = a.person_id && !mv.byPerson.has(String(a.person_id)) ? (mv.infos.flatMap((x) => x.engs.map((e) => ({ x, e }))).find(({ e }) => e.id === a.person_id) ?? null) : null;
  if (bySeat) {
    i = bySeat.x;
    if (!i.c.hidden && !shown(bySeat.e.cells.operator)) throw new T.ToolProblem("Nobody is named in that seat for the member yet. get_company says what opens it.");
  } else if (a.person_id) {
    const found = mv.byPerson.get(String(a.person_id));
    p = found?.people.find((x) => x.p.id === a.person_id)?.p ?? null;
    if (!found || !p) throw new T.ToolProblem("No person with that id. Use get_company or prep_meeting to see the people at a company.");
    i = found;
  } else {
    i = T.companyInfo(mv, a.company);
    // The decision maker on file: one whose name the member can see first, then the title closest to the member's function.
    const buyers = i.people.filter(({ p: x, e }) => isBuyer(x, !!e));
    const named = buyers.filter(({ p: x }) => x.cells.name?.s === "value");
    const pool = (named.length ? named : buyers).map((b) => ({ b, title: b.p.cells.title?.s === "value" ? b.p.cells.title.v ?? null : null }));
    // The read's person first (lib/read/theRead.ts), as the company page writes to them: one person, one story.
    const r = i.c.hidden ? null : readOf({ c: i.c, name: i.c.name, fn: me.function ?? null, me: { proof: me.proof ?? null }, now: Date.now() });
    const rp = r?.approach.personId ? i.people.find((x) => x.p.id === r.approach.personId)?.p ?? null : null;
    p = rp ?? pickRecipient(pool, mv.view.me?.function ?? null)?.b.p ?? null;
  }
  if (i.c.hidden)
    return {
      company_id: i.c.id,
      company: LOCKED_NAME,
      locked: true,
      draft: null,
      note: `This company is locked for the member, so there is nobody to write to yet and its name is never guessed. ${lockSay(`Opening it is unlock with entity company, field identity (${T.openCost(i)}${i.c.empty ? "" : ", or free where the member's plan says so"}): ask the member first, then draft again.`, `${COMPANY_IN_THE_APP} Then draft again.`)}`,
    };
  const voice = await voiceOf(ctx.member.id);
  const nameCell = p?.cells.name;
  const full = nameCell?.s === "value" ? nameCell.v : bySeat ? (shown(bySeat.e.cells.operator) ?? null) : null;
  const myFull = me.name;
  const open = byWork(i.engs.filter(isHiringRole))[0] ?? byWork(i.engs.filter(isDemandRole))[0];
  const fn = me.function;
  // Someone in the member's own network (their LinkedIn connections or contacts file, matched to this record): the one warm
  // note the app drafts to them (lib/moveNote.ts, lib/warmNote.ts), from facts on file only. Never someone from their Google
  // account: the connector passes no Google person's history on (todays_moves holds the same line).
  const kv = p && pathsOn() ? await knownView(ctx.member.token).catch(() => null) : null;
  const k = kv && "people" in kv ? (kv.people.find((x) => x.record === p!.id && !x.away && !fromGoogle(x.src)) ?? null) : null;
  // A fractional in a seat there now, whoever asks for the note (a person_id, or a seat id from get_company): the catch-up
  // every page writes (lib/outreachStory.ts peerNote), never an ask for an introduction and never the note to a buyer. A seat with no dates on file is the same (lib/seatNow.ts): said as past, asked for nothing.
  const nk = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  const theirs = full ? i.engs.filter((e) => !isOpenRole(e) && !e.service && !e.yours && nk(shown(e.cells.operator)) === nk(full)) : [];
  const seatE = theirs.find(seatGoing) ?? bySeat?.e ?? theirs[0] ?? null;
  const seat = seatE ? { id: seatE.id, fn: shown(seatE.cells.function) ?? null, now: seatGoing(seatE), ...(seatUndated(seatE) ? { undated: true as const } : {}) } : null;
  const op = seatE?.cells.operator;
  const onMerlin = op?.s === "value" && !!op.member;
  const peer = seat && (seat.now || seat.undated || !k) ? peerDraft({ name: full!, company: i.c.name, now: seat.now, undated: seat.undated, fn: seat.fn, tie: peerTieOf(k), onMerlin, me: { name: me.name, title: me.title, function: me.function ?? null } }, voice) : null;
  const warmNote = (() => {
    if (!k || peer) return null;
    const n = personNoteMove({
      seat,
      tie: peerTieOf(k),
      company: { id: i.c.id, name: i.c.name },
      known: { name: k.name, title: k.title, email: k.email, warmth: k.warmth, last: k.last, why: k.why, google: false, dm: calledDecider(k.title, fn, i.c.name, sizeOnFile(i.c)), warm: tieOf(k), src: [...k.src], profile: k.profile, record: k.record },
      record: null,
      email: null,
      role: open && isHiringRole(open) && shown(open.cells.role) ? { seatId: open.id, title: shown(open.cells.role)! } : null,
      recent: kv && "recent" in kv ? (kv.recent ?? null) : null,
      story: companyStory(i.c, null, fn, Date.now(), { proof: me.proof ?? null }),
    });
    const f = n ? noteFacts(n.m, n.row, { name: me.name, title: me.title, function: me.function, proof: me.proof ?? null }) : null;
    return f ? draftNote(f, voice) : null;
  })();
  // Anyone else: the note to who decides (or, with nobody on file, to the posting's hiring manager), on the same engine.
  const coldNote = (() => {
    if (warmNote || peer) return null;
    const role = open && shown(open.cells.role) ? shown(open.cells.role)! : null;
    const myAs = bareFunction(me.title) ? `a fractional ${bareFunction(me.title)} leader` : me.title ? `${/^[aeiou]/i.test(me.title.trim()) ? "an" : "a"} ${me.title.trim()}` : fn ? `a fractional ${fn} leader` : "a fractional leader";
    const f: NoteFacts = {
      kind: !p && role ? "roleCold" : "buyer",
      company: i.c.name,
      to: full ? { name: full, email: null, from: null } : null,
      since: null,
      saw: null,
      me: { first: myFull.split(/\s+/)[0], name: myFull, as: myAs, fn: fn && fn !== "Other" && fn !== "Executive" ? fn : null, clients: null },
      seat: null,
      role,
      link: null,
      story: { company: companyStory(i.c, null, fn, Date.now(), { proof: me.proof ?? null }), proof: me.proof ?? null, tie: null },
    };
    return draftNote(f, voice);
  })();
  const d = (peer ? { ...peer, gate: null, facts: null } : (warmNote ?? coldNote))! as NonNullable<typeof coldNote>;
  const note = { subject: d.subject, body: d.body };
  // "Used in N drafts this week" on the case (Evidence Bank): a ready case this note leans on, once per company a day.
  if (!d.gate) await noteDraftedFor(ctx.member.id, draftCaseIds(d.facts), i.c.id).catch(() => undefined);
  // The address: the member's own lookup (recipientModel), then the send rules, then never California, outside the US or opted out.
  const rcpt = p ? recipientEmail({ record: p, companyId: i.c.id }) : null;
  let gmail: string | null = null;
  let emailWords: string;
  if (bySeat) emailWords = onMerlin ? "They are on Merlin: the member can send this as a message from the company page there." : "The member sends it from the company page on Merlin, or wherever they reach them.";
  else if (!p) emailWords = "Nobody who decides is on file here yet. If the member knows who it is, add_person adds them (and earns credits); get_company's warm_paths says where to look.";
  else if (!rcpt) {
    const e = p.cells.email;
    emailWords =
      e?.s === "locked"
        ? nameCell?.s === "value"
          ? lockSay(`Their email is on file but locked: unlock with entity person, field email (${CONTACT_SAY}). Ask the member first, then draft again for the Gmail link.`, "Their email is on file but locked. The member opens it in the Merlin app, then draft again for the Gmail link.")
          : lockSay(`Their name and email are locked: unlock their name and title first, then their email (${CONTACT_SAY}). Ask the member first.`, "Their name and email are locked. The member opens them in the Merlin app.")
        : "No email on file for them. The member can find it with Clay in the Merlin app (Find their email), or add it if they know it.";
  } else {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const place = full ? await clayPersonPlace(p.id, full).catch(() => null) : null;
    const never = neverWhy({ location: place?.location, california: place?.california, companyCountry: i.c.country ?? null, companyRegion: i.c.region ?? null, optedOut: place?.optedOut });
    const problem = addressProblem(seed, s, ctx.member, rcpt.email);
    if (never || problem) emailWords = "Merlin can't put this person's address in a link. The member can reach them from Merlin's company page.";
    else {
      gmail = gmailLink(rcpt.email, note.subject, note.body);
      emailWords = "Their email is on file for the member. The Gmail link opens a draft for the member to read, edit and send themselves.";
    }
  }
  if (d.gate)
    return {
      company_id: i.c.id,
      company: i.c.name,
      ...(bySeat ? { to: { seat_id: bySeat.e.id, name: full } } : {}),
    ...(p ? { to: { person_id: p.id, name: full ?? lockSay(T.LOCKED_PERSON, IN_THE_APP), ...(p.cells.title?.s === "value" ? { title: p.cells.title.v } : {}) } } : {}),
      draft: null,
      email: gmail ? "Their email is on file for the member. Once there is a note, the Gmail link opens it as a draft." : emailWords,
      not_enough: { title: d.gate.title, missing: d.gate.missing, fixes: d.gate.fixes.map((x) => x.label) },
      how_to_use: "There is no note yet: this company is locked, and a note names it. Tell the member what is missing and offer the fix as it is. Never write the note anyway, and never add a reason, a number or a result that isn't on file.",
    };
  return {
    company_id: i.c.id,
    company: i.c.name,
    ...(bySeat ? { to: { seat_id: bySeat.e.id, name: full } } : {}),
    ...(p ? { to: { person_id: p.id, name: full ?? lockSay(T.LOCKED_PERSON, IN_THE_APP), ...(p.cells.title?.s === "value" ? { title: p.cells.title.v } : {}) } } : {}),
    voice: voice ? "The member's saved writing voice" : "No voice saved yet, so a plain neutral voice. save_my_voice learns theirs, with their go-ahead.",
    draft: note,
    ...(seat && peer
      ? {
          about_them: `${full} ${seat.now ? "is" : "was"} their ${seatTitle(shown(seatE!.cells.role) ?? null, seat.fn)}${seat.now ? " now: a fellow fractional at work with their own client. Never add a request for an introduction, or for who decides, to this note" : seat.undated ? ", with no dates on file: they may still be there, so never add a request for an introduction, or for who decides, to this note" : ""}.${peerTieOf(k) === "never" ? " If the member already knows them, drop the line that introduces the member." : ""}`,
        }
      : {}),
    ...((d.variants?.length ?? 0) > 1 ? { other_angles: d.variants!.slice(1).map((x) => ({ angle: x.label, subject: x.subject, body: x.body })) } : {}),
    ...(d.facts?.some((x) => !x.private) ? { rests_on: d.facts.filter((x) => !x.private).map((x) => `${x.from}: ${x.says}`) } : {}),
    ...(d.facts?.some((x) => x.private) ? { for_the_member_only: d.facts.filter((x) => x.private).map((x) => `${x.from}: ${x.says}`) } : {}),
    ...(gmail ? { open_in_gmail: gmail } : {}),
    email: emailWords,
    how_to_use: "Show the member the draft (and any other angle) and let them change any word. Merlin never sends it: the member sends it from their own mail. Every sentence rests on a fact in rests_on: never add a number, a name or a claim that isn't there. for_the_member_only is what fellow members shared or the member's own files hold: it chose the timing, and it never goes in the note.",
  };
}

/* ---------- weekly_changes ---------- */

const CHANGE_KINDS: Record<string, string> = { roles: "new_roles", hire: "new_hires", seat: "seats_changed", leader: "new_leaders", fact: "facts_changed", funding: "funding" };

/** A "New at ..." line at a company with no listing left out for this app. The company is in its key and its link: one that names neither is not clear. */
function clearOf(x: { id: string; href: string }, cut: Uncleared): boolean {
  const pub = /[?&]c=([^&#]+)/.exec(x.href)?.[1] ?? /^fact:([^:]+):/.exec(x.id)?.[1];
  return !!pub && !cut.at.has(decodeURIComponent(pub));
}

export async function weeklyChanges(ctx: T.Ctx): Promise<T.ToolOut> {
  const now = Date.now();
  const since = new Date(now - 7 * DAY).toISOString();
  const [mv, s, conn] = await Promise.all([memberView(ctx.member), loadState(), connectorState()]);
  // The member's own alert lines from the last 7 days, for companies they follow and their lists (written as they see Merlin).
  const lines = (s.inbox?.[ctx.member.id] ?? []).filter((x) => x.at >= since && CHANGE_KINDS[x.kind] && (!x.alert || x.alert === "follows" || x.alert.startsWith("list:")));
  const counts: Record<string, number> = { new_roles: 0, roles_closed: 0, new_hires: 0, seats_changed: 0, new_leaders: 0, facts_changed: 0, funding: 0 };
  const items: T.ToolOut[] = [];
  const cut = await leftOutNow();
  for (const x of lines) {
    // ChatGPT: an alert's line about open roles may name one it is not given (those it is given are counted from the table
    // below), and one about new facts may be a listing's, whatever its words.
    if (cut && (x.kind === "roles" || (x.kind === "fact" && !clearOf(x, cut)))) continue;
    counts[CHANGE_KINDS[x.kind]]++;
    items.push({ kind: CHANGE_KINDS[x.kind], when: x.at.slice(0, 10), what: x.line, ...(x.sub ? { from: x.sub } : {}) });
  }
  // New and closed open roles at followed companies and matching the member's saved searches, from the table itself.
  const searches: SavedSearch[] = conn.alerts[ctx.member.id] ?? [];
  const seen = new Set<string>();
  for (const i of mv.infos)
    for (const e of i.engs) {
      if (!e.openedAt && !e.opened && !e.closedAt && !e.closed) continue;
      // A talent network's listing is no new role at a company hiring (lib/oppKind.ts).
      const opened = !e.earlier && (e.openedAt ?? e.opened ?? "") >= since && isDemandRole(e);
      const closed = !!(e.closedAt ?? e.closed) && (e.closedAt ?? e.closed ?? "") >= since;
      if (!opened && !closed) continue;
      const followed = i.c.following;
      const lists = searches.filter((x) => alertMatches(x, T.roleFacts(i, e))).map((x) => x.name);
      if (!followed && !lists.length) continue;
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      counts[opened ? "new_roles" : "roles_closed"]++;
      items.push({
        kind: opened ? "new_roles" : "roles_closed",
        when: day(opened ? e.openedAt ?? e.opened : e.closedAt ?? e.closed),
        company_id: i.c.id,
        company: nameOf(i),
        ...(i.c.hidden ? { about: i.teaser || factsLine(i) } : {}),
        what: `${opened ? roleLabel(shown(e.cells.role), workOfRec(e), true) : "Role closed"}${forWhom(e.kind) ? ` for ${forWhom(e.kind)}` : ""}: ${shown(e.cells.role) ?? shown(e.cells.function) ?? "a fractional role"}`,
        from: followed ? "A company you follow" : `Your saved search ${lists.slice(0, 2).join(", ")}`,
      });
    }
  items.sort((x, y) => String(y.when).localeCompare(String(x.when)));
  const total = Object.values(counts).reduce((n, k) => n + k, 0);
  return {
    since: since.slice(0, 10),
    following: mv.infos.filter((i) => i.c.following).length,
    saved_searches: searches.length,
    total,
    counts,
    items: items.slice(0, 40),
    ...(total ? {} : { note: mv.infos.some((i) => i.c.following) || searches.length ? "Nothing changed in the last 7 days at the companies the member follows or in their saved searches." : "The member follows no companies and has no saved searches yet: follow_company and alerts set them up." }),
    how_to_use: "Counts and lines as Merlin recorded them for the member. A locked company is described, never named. Never add a change that isn't here.",
  };
}

/* ---------- registering them ---------- */

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const list = (xs: readonly string[]) => xs.join(", ");

export function registerJobTools(server: McpServer, ctx: T.Ctx, run: Run): void {
  server.registerTool(
    "prep_meeting",
    {
      title: "Prep me for a call",
      description:
        "One call for a call brief with a company: its facts, each fractional seat with who held it, the role and the rate as far as the member can see them, the people the member can see, their ways in, open roles, the member's own proposals and pipeline stage there, a rate benchmark for the seat, and 3 to 5 questions built from those facts. A locked company stays locked: it is described by its free facts and id, never named, and the answer says what opens it. Read only; spends nothing.",
      inputSchema: { company: z.string().describe("The company's id (from search_companies, find_clients or list_open_roles), or the exact name or domain of a company the member can see. For a company the member names in full that isn't found, use find_company first.") },
      annotations: { title: "Prep me for a call", ...READ },
    },
    (x) => run(ctx, () => prepMeeting(ctx, x as { company?: string })),
  );
  server.registerTool(
    "find_clients",
    {
      title: "Find my next clients",
      description:
        "Ranks companies for the member to go after, the ones that fit their ideal client first: those with an open fractional role in the member's function (last 60 days), then those that hired fractionals in other functions but none in theirs yet, each with a one-line reason built from facts on file and the best way in when Merlin has one. Filters narrow it. Read only; spends nothing. A locked company is described, never named.",
      inputSchema: {
        query: z.string().optional().describe('The member\'s own sentence ("agencies doing $4M to $10M"): the industry, size and revenue it names narrow the list. Other words match what the member can see.'),
        function: z.string().optional().describe(`The function to find work in (default: the member's own): ${list(FUNCTIONS)}`),
        industry: z.array(z.string()).optional().describe(`Industries, any of: ${list(RN_INDUSTRIES)}`),
        employees: z.array(z.string()).optional().describe(`Employee counts, any of: ${list(RN_EMPLOYEES)}`),
        revenue: z.array(z.string()).optional().describe(`Yearly revenue bands, any of: ${list(RN_REVENUE)}`),
        hq: z.string().optional().describe('A place: "Texas", "Austin, TX", "United Kingdom".'),
        limit: z.number().int().optional().describe("How many, 1 to 10 (default 5)."),
      },
      annotations: { title: "Find my next clients", ...READ },
    },
    (x) => run(ctx, () => findClients(ctx, x as FindArgs)),
  );
  server.registerTool(
    "draft_outreach",
    {
      title: "Draft outreach",
      description:
        `A short first note to a person, or to the decision maker on file at a company, in the member's saved writing voice (my_voice) and from facts on file only. It adds open_in_gmail, Gmail's compose window with the note filled in, only when that person's email is on file and visible to the member and may be written to (never someone in California, outside the US or who opted out); otherwise it says plainly why not and how to get the address (${lockSay("unlock it, or look for it in the Merlin app", "the member opens it or looks for it in the Merlin app")}). It never sends: the member sends from their own mail. It spends nothing. When the note uses one of the member's case studies, Merlin notes which company it was drafted for.`,
      inputSchema: {
        person_id: z.string().optional().describe("The person's id, from get_company or prep_meeting, or a seat_id from get_company's warm_paths to write to the fractional in that seat."),
        company: z.string().optional().describe("The company's id, to write to its decision maker on file."),
      },
      annotations: { title: "Draft outreach", ...READ, readOnlyHint: false },
    },
    (x) => run(ctx, () => draftOutreach(ctx, x as { person_id?: string; company?: string })),
  );
  server.registerTool(
    "weekly_changes",
    {
      title: "What changed this week",
      description:
        "The last 7 days at the companies the member follows and in their saved searches: new open roles and roles that closed, new fractional hires, seats that ended or changed, new leaders, fact changes and funding, as counts and as items, newest first. Only what Merlin recorded for the member: a locked company is described, never named. Read only; spends nothing.",
      inputSchema: {},
      annotations: { title: "What changed this week", ...READ },
    },
    () => run(ctx, () => weeklyChanges(ctx)),
  );
}
