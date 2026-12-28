/**
 * Peers in Claude (lib/peers.ts): the member's peers, referring a company to a peer (asks first, like
 * unlock), and the referrals peers sent them. The tool names stay pass_lead and leads_passed_to_me.
 *
 *   list_peers            members only: peers who serve the same kind of clients, and members the
 *                         member already talks to. People from the member's own Google or LinkedIn
 *                         are never named here, only counted (the app shows them to the member).
 *   pass_lead             without confirm it refers nothing and says what would happen; with confirm true it refers.
 *   leads_passed_to_me    referrals for the member (opened_free when the company opened for them), and the referrals they sent.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ActionError, loadState, perform } from "../table";
import { peerPicks, peersView } from "../peers";
import { PASS_CREDIT, REFER_STATUS_WORDS, leadLine, type LeadRec, type PeerRec } from "../peersCore";
import { ToolProblem, type Ctx, type ToolOut } from "./tools";
import { isPlain } from "./apps";
import { leftOutNow } from "./view";

type Run = (ctx: Ctx, work: () => Promise<ToolOut>) => Promise<CallToolResult>;

const companyWords = (x: { name: string | null; kind: string | null }) => x.name ?? (x.kind ? `a locked ${x.kind}` : "a locked company");

function peerOut(r: PeerRec): ToolOut {
  return {
    peer_id: r.memberId ?? r.id,
    name: r.name,
    title: r.title,
    ...(r.fn ? { function: r.fn } : {}),
    ...(r.why ? { why: r.why } : {}),
    working_on: r.working.map((w) => `${w.role ? `${w.role} at ` : ""}${companyWords(w)}`),
    ...(r.both.length ? { companies_you_both_know: r.both } : {}),
    ...(r.thread ? { conversation: r.thread.words } : {}),
    ...(r.muted ? { muted: true } : {}),
  };
}

function leadOut(l: LeadRec): ToolOut {
  return {
    lead_id: l.id,
    ...(l.side === "to-you" ? { from: l.who.first } : { to: l.who.first }),
    company_id: l.company,
    company: companyWords(l),
    ...(l.role ? { open_role: l.role } : {}),
    ...(l.rate ? { posted_rate: l.rate } : {}),
    line: l.line,
    ...(l.note && l.side === "to-you" ? { note: l.note } : {}),
    status: l.status === "new" ? "waiting for an answer" : l.status === "taken" ? "taken into the pipeline" : "turned down",
    ...(l.won ? { won: true } : {}),
    ...(l.side === "to-you" && l.stage ? { pipeline_stage: l.stage } : {}),
    ...(l.side === "to-you" && l.opened ? { opened_free: true } : {}),
    passed: l.at.slice(0, 10),
  };
}

/** Referrals as the app calling now gets them: ChatGPT is not told of an open role it is not given (lib/scan/cleared.ts). The company and the peer's own note stay. */
async function leadsNow(leads: LeadRec[]): Promise<LeadRec[]> {
  const cut = await leftOutNow();
  if (!cut) return leads;
  const roleOf = new Map(((await loadState()).peers?.passes ?? []).map((q) => [q.id, q.roleId] as const));
  return leads.map((l) => {
    const role = roleOf.get(l.id);
    if (!l.role || (role && !cut.ids.has(role))) return l;
    return { ...l, role: null, rate: null, ...(l.side === "to-you" ? { line: leadLine({ from: l.who.name, company: companyWords(l) }) } : {}) };
  });
}

export async function listPeers(ctx: Ctx): Promise<ToolOut> {
  const v = await peersView(ctx.member.token, Date.now(), await leftOutNow());
  if (!v) throw new ToolProblem("The member is signed out of Merlin.");
  // Only members they already talk to on Merlin are named from "already know": a Google or LinkedIn contact is never named here.
  const talking = v.know.filter((r) => r.onMerlin && r.known?.from.includes("messages") && r.memberId);
  const privately = v.know.filter((r) => !talking.includes(r)).length;
  return {
    peers_who_serve_your_kind_of_clients: v.serve.map(peerOut),
    members_you_already_talk_to: talking.map(peerOut),
    ...(privately ? { more_you_already_know: `${privately} more fractionals the member knows from their own contacts. They see them in Peers on Merlin; their names stay there.` } : {}),
    ...(v.circle ? { circle: { name: v.circle.name, members: v.circle.members.filter((m) => !m.you).map((m) => `${m.first}${m.fn ? ` (${m.fn})` : ""}`), this_months_prompt: v.circle.prompt } } : {}),
    passes_left_today: v.passesLeft,
    how_to_use: `Peers are fellow fractionals on Merlin. To refer a company that isn't the member's fit to a peer, call pass_lead (it asks first). It opens free for the peer when the member can see it, and the member earns ${PASS_CREDIT} credits when the peer takes it. Messaging and referring cost nothing.`,
  };
}

export async function passLead(
  ctx: Ctx,
  a: { company_id: string; peer_id?: string; note?: string; role_id?: string; to_name?: string; to_email?: string; share_way_in?: boolean; confirm?: boolean },
): Promise<ToolOut> {
  const picks = await peerPicks(ctx.member.token, String(a.company_id ?? ""), a.role_id ?? null, false, Date.now(), (await leftOutNow())?.ids);
  // A role this app is not given is not passed on with the company either.
  const roleId = a.role_id && (picks?.role || !isPlain()) ? a.role_id : null;
  if (!picks) throw new ToolProblem("That company isn't on Merlin. Pass company_id from search_companies or get_company.");
  // A company locked to the member can be referred too (PMF F4): it stays described for them, never named.
  const label = picks.name ?? "a locked company";
  const byEmail = !a.peer_id && !!a.to_email;
  if (!a.peer_id && !byEmail)
    return {
      confirmed: false,
      company: label,
      ...(picks.needs ? { needs: picks.needs } : {}),
      best_peers: picks.picks.map((p) => ({ peer_id: p.id, name: p.name, ...(p.fn ? { function: p.fn } : {}), why: p.why, ...(p.best ? { best_fit: true } : {}), ...(p.pod ? { in_your_pod: true } : {}) })),
      ...(picks.way ? { your_way_in: picks.way } : {}),
      next: "Ask the member who to refer it to: a peer (peer_id, with a one-line reason in note), or someone not on Merlin (to_name and to_email; Merlin emails them once). It still asks first.",
    };
  const pick = a.peer_id ? picks.picks.find((p) => p.id === a.peer_id) : null;
  if (a.peer_id && !pick) throw new ToolProblem("That peer can't take referrals here. Call pass_lead without peer_id for the peers who can.");
  const toFirst = pick ? pick.first : String(a.to_name ?? "").trim().split(/\s+/)[0] || "them";
  if (!a.confirm)
    return {
      confirmed: false,
      would_refer: label,
      to: pick ? pick.name : toFirst,
      ...(picks.role ? { about_open_role: picks.role.fn ?? picks.role.title } : {}),
      ...(a.share_way_in && picks.way ? { shares_your_way_in: picks.way } : {}),
      what_happens: pick
        ? picks.name
          ? `${picks.name} opens free for ${pick.first} alone (no credits), lands in their Messages, and they can take it into their pipeline. The member earns ${PASS_CREDIT} credits when they do.`
          : `${pick.first} gets it in Merlin and sees the company by their own plan. It stays described for the member.`
        : `Merlin emails ${toFirst} once: a private page with the company and the member's reason, open for 14 days, no reminder. Their email is never shown. If they accept, they join, are connected with the member, and the lead waits in their pipeline.`,
      passes_left_today: picks.passesLeft,
      next: "Tell the member exactly this. Only if they say yes, call pass_lead again with the same arguments and confirm: true.",
    };
  try {
    const r = await perform(
      ctx.member.token,
      pick
        ? { type: "peer.pass", companyId: picks.company, memberId: pick.id, note: a.note ?? "", roleId, way: !!a.share_way_in, from: "connector" }
        : { type: "peer.refer", companyId: picks.company, name: String(a.to_name ?? ""), email: String(a.to_email ?? ""), why: a.note ?? "", roleId, way: !!a.share_way_in, from: "connector" },
      ctx.origin,
    );
    return { confirmed: true, message: r.message, passes_left_today: r.peers?.passesLeft };
  } catch (e) {
    if (e instanceof ActionError) throw new ToolProblem(e.message);
    throw e;
  }
}

export async function leadsPassedToMe(ctx: Ctx): Promise<ToolOut> {
  const v = await peersView(ctx.member.token, Date.now(), await leftOutNow());
  if (!v) throw new ToolProblem("The member is signed out of Merlin.");
  return {
    passed_to_you: (await leadsNow(v.inbox)).map(leadOut),
    you_passed: (await leadsNow(v.sent)).map(leadOut),
    // Leads you referred (PMF F4): to members and by email. Never an address, never "opened".
    you_referred: (v.referred ?? []).map((r) => ({ to: r.first, company: r.name ?? r.label, by_email: r.kind === "link", status: REFER_STATUS_WORDS[r.status], referred: r.at.slice(0, 10) })),
    how_to_use:
      "A referral with opened_free opened its company for the member: no credits. Without it, the member sees the company by their own plan. The member takes it into their pipeline, or not, in Peers on Merlin. A referral they took waits at Target (pipeline_stage) until their note goes out, then Merlin moves it to Sent by itself.",
  };
}

export function registerPeerTools(server: McpServer, ctx: Ctx, run: Run): void {
  const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
  const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
  server.registerTool(
    "list_peers",
    {
      title: "My peers",
      description:
        "Fellow fractionals on Merlin to work with: members in functions that work beside the member's, at companies like theirs (what each is working on, companies both know, where their conversation stands), members the member already talks to on Merlin, and their circle. Members only. People the member knows from their own Google or LinkedIn are counted, never named. Costs nothing.",
      inputSchema: {},
      annotations: { title: "My peers", ...READ },
    },
    () => run(ctx, () => listPeers(ctx)),
  );
  server.registerTool(
    "pass_lead",
    {
      title: "Refer it to a fractional",
      description:
        "Not the member's fit? Refer a company to a peer, or to someone not on Merlin by email. Without peer_id or to_email: the best peers (pod mates first). Without confirm: nothing is referred, it says what would happen. Only after the member says yes, call it again with confirm: true. To a peer: the company opens free for them when the member can see it, and the member earns credits when they take it. By email: Merlin sends one email with a private page, open 14 days, no reminder. 10 a day in all.",
      inputSchema: {
        company_id: z.string().describe("The company's id, from search_companies or get_company. A company locked to the member can be referred too; it stays described for them."),
        peer_id: z.string().optional().describe("The peer's id, from list_peers or this tool's best_peers."),
        to_name: z.string().optional().describe("Someone not on Merlin: their name."),
        to_email: z.string().optional().describe("Someone not on Merlin: their email. Never shown to anyone."),
        share_way_in: z.boolean().optional().describe("Share the member's own way in there (only when they say so)."),
        role_id: z.string().optional().describe("An open role's id there, when the referral is about one."),
        note: z.string().optional().describe("Why them, in one line in the member's own words."),
        confirm: z.boolean().optional().describe("true only after the member said yes."),
      },
      annotations: { title: "Refer it to a fractional", readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    (a) => run(ctx, () => passLead(ctx, a)),
  );
  server.registerTool(
    "leads_passed_to_me",
    {
      title: "Referrals for you",
      description: "Referrals for the member: companies peers referred to them (opened_free on each one that opened for them), and the referrals the member sent, with what came of each. A referral the member took shows its stage in their pipeline: Target until their note goes out, then Sent and on. Costs nothing.",
      inputSchema: {},
      annotations: { title: "Referrals for you", ...READ },
    },
    () => run(ctx, () => leadsPassedToMe(ctx)),
  );
}
