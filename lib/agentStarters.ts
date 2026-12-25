/**
 * The six jobs a member's assistant does with Merlin, as starter prompts: the same six as the skills in
 * the Merlin plugin (plugin/merlin/skills/<id>/SKILL.md), so the page, the plugin and the directory
 * listing say the same thing. Words only: [brackets] are for the member to fill in.
 */
export interface Starter {
  /** The plugin skill's folder name. */
  id: "morning-brief" | "find-clients" | "prep-call" | "call-to-proposal" | "what-to-charge" | "give-back";
  name: string;
  q: string;
  /** What it uses and what it costs, one line. */
  n: string;
}

export const STARTERS: Starter[] = [
  { id: "morning-brief", name: "Morning brief", q: "Run my Merlin morning brief: my moves today, my pipeline, new roles and alerts, then the three moves I should make first.", n: "Free. It changes nothing." },
  { id: "find-clients", name: "Find my next clients", q: "Use Merlin to find my next clients: who is hiring in my function right now, and my best way in at each.", n: "Free. It changes nothing." },
  { id: "prep-call", name: "Prep a call", q: "Use Merlin to prep me for my call with [company].", n: "Free. Anything locked says what it costs first." },
  { id: "call-to-proposal", name: "Call to proposal", q: "Turn my last call with [company] into a proposal draft in Merlin, match my case studies and move the deal to Proposal. Do not send it.", n: "Ultra plan and the trial. Lands in Proposals as a draft." },
  { id: "what-to-charge", name: "What to charge", q: "Use Merlin to tell me what to charge for a fractional [function] seat at [company], against my own rate.", n: "Free. From rate benchmarks." },
  { id: "give-back", name: "Give back", q: "What can I add to Merlin this week, from seats I held and people I know? Show me first, then add only what I approve.", n: "Earns credits. You approve each one first." },
];

/** The connector's address on the live site. */
export const MERLIN_MCP_URL = "https://merlin.revenuenomad.com/api/mcp";
