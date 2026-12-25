/**
 * Checks of the assistant growth work: the bundled tools (lib/mcp/jobs.ts), the routed descriptions
 * and next moves (lib/mcp/routing.ts, the wrap in lib/mcp/server.ts), the Ask Claude and Ask ChatGPT
 * links (lib/agentAsk.ts, lib/digest.ts, lib/notify/format.ts), the agent page's strip and the plugin
 * package (plugin/merlin). No server: lib/table.ts runs in process on a made-up seed in a temporary
 * data dir with billing live (made-up Stripe settings, fetch replaced), and the connector is driven by
 * the SDK's own client over an in-memory transport, as Claude would drive it.
 *
 *   npx tsx scripts/test-agent-plg.mts      exits 1 on any failure
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-agentplg-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();

const co = (id: string, name: string, site: string, f: Record<string, string>) => ({ id, fields: { name, website: site, hq: "Denver, CO", ...f } });
const companies = [
  co("c_cedar", "Cedar and Pine", "cedarandpine.example", { industry: "SaaS", employees: "51–200", revenue: "$5M–$20M" }),
  co("c_halcyon", "Halcyon Freight", "halcyonfreight.example", { industry: "Logistics", employees: "201–500", revenue: "$20M–$50M" }),
  co("c_larkspur", "Larkspur Learning", "larkspurlearning.example", { industry: "EdTech", employees: "51–200", revenue: "$5M–$20M" }),
];
const engagements = [
  ...companies.map((c, i) => ({
    id: `e_seat_${i}`,
    companyId: c.id,
    verified: false,
    fields: { source: "Member success story", operator: "Sam Example", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2024-02", end: "2024-12", status: "Ended", rate: "$9,000/mo" },
  })),
  { id: "e_open_cedar", companyId: "c_cedar", verified: false, fields: { source: "Member success story", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Open role" } },
];
const contacts = [{ id: "p_dana", companyId: "c_cedar", engagementId: null, fields: { name: "Dana Whitfield", title: "CEO", relationship: "Decision maker", email: "dana@cedarandpine.example" } }];
const M = (id: string, name: string) => ({ id, name, email: `${id}.plg@example.com`, title: "Fractional VP Sales", token: `tok-${id}-plg` });
const members = [M("mem_free", "Fran Free"), M("mem_trial", "Tia Trial"), M("mem_pro", "Pat Pro"), M("mem_close", "Cleo Close")];
const prof = { onboarded: true, function: "Sales", title: "Fractional VP Sales" };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements, contacts }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: {},
    members: [],
    profiles: Object.fromEntries(members.map((m) => [m.id, prof])),
    billing: {
      members: {
        mem_free: { trialStartedAt: iso(-40 * DAY), trialEndsAt: iso(-19 * DAY) },
        mem_trial: { trialStartedAt: iso(-2 * DAY), trialEndsAt: iso(12 * DAY) },
        mem_pro: { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-39 * DAY), proUntil: iso(20 * DAY), interval: "month", paidSince: iso(-39 * DAY), subscriptionId: "sub_pro_plg", tier: "pro" },
        mem_close: { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-39 * DAY), proUntil: iso(20 * DAY), interval: "month", paidSince: iso(-39 * DAY), subscriptionId: "sub_close_plg", tier: "close" },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-agentplg",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_agentplg",
  STRIPE_WEBHOOK_SECRET: "whsec_test_agentplg",
  STRIPE_PRICE_MONTH: "price_month_agentplg",
  STRIPE_PRICE_YEAR: "price_year_agentplg",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "RESEND_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const DASH = /[—–]/;
const JOBS = ["prep_meeting", "find_clients", "draft_outreach", "weekly_changes"];

async function main() {
  const t = await import("../lib/table");
  const A = await import("../lib/mcp/agentTools");
  const L = await import("../lib/mcp/log");
  const S = await import("../lib/mcp/server");
  const R = await import("../lib/mcp/routing");
  const Ask = await import("../lib/agentAsk");
  const D = await import("../lib/digest");
  const F = await import("../lib/notify/format");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");

  const pub = (id: string) => t.tableInternals.pubId(id);
  const CEDAR = pub("c_cedar");
  const HALCYON = pub("c_halcyon");
  async function agent(id: string) {
    const server = S.makeServer({ member: (await t.memberById(id))!, origin: "https://post.example.com", app: "Claude" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "qa-agent-plg", version: "1" });
    await client.connect(a);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
      const text = r.content?.[0]?.text ?? "";
      let out: Record<string, unknown> = {};
      try {
        out = JSON.parse(text);
      } catch {
        /* words */
      }
      return { text, out, isError: !!r.isError };
    };
    return { client, call };
  }

  console.log("\nEnd to end: initialize, tools/list, prep_meeting");
  {
    const j = await agent("mem_pro");
    const info = j.client.getInstructions() ?? "";
    check("initialize: the instructions open with When to use Merlin", /^When to use Merlin\n/.test(info), info.slice(0, 80));
    check("  and suggest a first question only Merlin can answer", /A good first question, one only Merlin can answer: "Which companies are hiring a fractional in my function right now/.test(info));
    const tools = (await j.client.listTools()).tools;
    const names = tools.map((x) => x.name);
    check("tools/list has the four bundled tools", JOBS.every((n) => names.includes(n)), names);
    // A Coming soon tool (lib/soon.ts) says so instead, and only that.
    const bad = tools.filter((x) => !/coming soon/i.test(x.description ?? "")).filter((x) => !/^[^.]+\..*?Use this when the user /.test(x.description ?? "") || DASH.test(x.description ?? ""));
    check("every description says what it returns first, then Use this when, with no dash", !bad.length, bad.map((x) => x.name));
    check("every tool the server registers has routing words", names.every((n) => !!R.ROUTING[n]), names.filter((n) => !R.ROUTING[n]));
    check("the four are on the Agent access page as read tools", JOBS.every((n) => A.TOOL_BY_KEY.get(n)?.group === "read"));
    const p = await j.call("prep_meeting", { company: CEDAR });
    check("prep_meeting answers (Pro)", !p.isError && p.out.company === "Cedar and Pine", p.text.slice(0, 300));
    const qs = (p.out.questions_to_ask as string[]) ?? [];
    check("  3 to 5 questions, from the facts", qs.length >= 3 && qs.length <= 5 && qs.every((q) => !DASH.test(q)), qs);
    check("  seat history with the rate the member can see, and open roles", Array.isArray(p.out.seat_history) && (p.out.seat_history as unknown[]).length >= 1 && Array.isArray(p.out.open_roles), p.out.seat_history);
    check("  the member's pipeline and proposals with them are said", "your_pipeline" in p.out && "your_proposals" in p.out);
    check("  a rate benchmark for the seat", typeof p.out.rate_benchmark === "object" || typeof p.out.rate_benchmark === "string");
    check("  ends with up to two next moves", Array.isArray(p.out.next_moves) && (p.out.next_moves as string[]).length >= 1 && (p.out.next_moves as string[]).length <= 2, p.out.next_moves);
    check("  an existing tool's answer gets next moves too", Array.isArray((await j.call("my_account")).out.next_moves));
    check("  an error never gets next moves", !/next_moves/.test((await j.call("prep_meeting", { company: "no-such-company-plg" })).text));
    await j.client.close();
  }

  console.log("\nFree: no agent access (Pro and Ultra only)");
  // The plan words name only the plans on sale as the server started (lib/billing/rules.ts AGENT_PLAN): Pro alone while Ultra is coming soon.
  const agentWords = (await import("../lib/soon")).closeHiddenOn() ? "Agent access is on Pro. Move to Pro" : "Agent access is on Pro and Ultra";
  {
    const j = await agent("mem_free");
    for (const [tool, args] of [["prep_meeting", { company: CEDAR }], ["find_clients", {}], ["draft_outreach", { company: CEDAR }], ["weekly_changes", {}]] as [string, Record<string, unknown>][]) {
      const r = await j.call(tool, args);
      check(`${tool} on Free: refused with the plan words and an upgrade link, nothing named`, r.isError && r.text.includes(agentWords) && /from=agent/.test(r.text) && !/Cedar|Dana/.test(r.text), r.text.slice(0, 300));
    }
    await j.client.close();
  }

  console.log("\nTrial");
  {
    const j = await agent("mem_trial");
    const p = await j.call("prep_meeting", { company: CEDAR });
    check("prep_meeting answers on the trial", !p.isError && Array.isArray(p.out.questions_to_ask), p.text.slice(0, 300));
    const f = await j.call("find_clients", { limit: 2 });
    check("find_clients takes a limit", !f.isError && ((f.out.clients as unknown[]) ?? []).length <= 2);
    const w = await j.call("weekly_changes");
    check("weekly_changes answers on the trial", !w.isError && typeof w.out.total === "number");
    await j.client.close();
  }

  console.log("\nPro: draft_outreach and the Gmail link");
  {
    const j = await agent("mem_pro");
    const p = await j.call("prep_meeting", { company: CEDAR });
    const dana = ((p.out.people as { id: string; name?: string }[]) ?? []).find((x) => x.name === "Dana Whitfield");
    check("Pro sees the decision maker's name", !!dana, p.out.people);
    const d1 = await j.call("draft_outreach", { person_id: dana?.id ?? "" });
    // The outreach engine (lib/outreachStory.ts): Pat has no case or seat that fits Cedar and Pine yet, so the note comes from a
    // plainer rung of the ladder (owner, Dec 15, 2026: never refuse), to Dana, with no Gmail link while the email is locked.
    check("no proof on file: still a draft, to Dana, no Gmail link while the email is locked", !d1.isError && /^Hi Dana,/.test(String((d1.out.draft as { body?: string })?.body)) && !("not_enough" in d1.out) && /Dana/.test(JSON.stringify(d1.out.to)) && !("open_in_gmail" in d1.out) && /locked: unlock with entity person, field email \(3 credits\)/.test(String(d1.out.email)), d1.text.slice(0, 600));
    check("  the draft has no dash and never claims to send", !DASH.test(d1.text) && /Merlin never sends it/.test(String(d1.out.how_to_use)));
    // The price is quoted before it is spent: a yes with no quote is answered with one.
    await j.call("unlock", { entity: "person", id: dana?.id ?? "", field: "email" });
    const u = await j.call("unlock", { entity: "person", id: dana?.id ?? "", field: "email", confirm: true });
    check("the member opens the email (3 credits)", !u.isError && u.out.confirmed === true, u.text.slice(0, 300));
    const d2 = await j.call("draft_outreach", { person_id: dana?.id ?? "" });
    const link = String(d2.out.open_in_gmail ?? "");
    check("with the email visible: a Gmail compose link to that address", /^https:\/\/mail\.google\.com\/mail\/\?/.test(link) && link.includes(encodeURIComponent("dana@cedarandpine.example")), d2.text.slice(0, 500));
    const d3 = await j.call("draft_outreach", { company: HALCYON });
    check("a company with nobody on file: no Gmail link, and how to find someone", !d3.isError && !("open_in_gmail" in d3.out) && /Nobody who decides is on file/.test(String(d3.out.email)), d3.text.slice(0, 300));
    await j.client.close();
  }

  console.log("\nThe week strip");
  {
    const v = L.agentViewIn(await t.loadState(), "mem_pro", [], { network: false, paths: false, granola: false, calls: false, send: false }, null);
    check("asks, company searches, proposals and credits are counts from the log", v.strip.asks >= 5 && v.strip.searches === 0 && v.strip.proposals === 0 && v.strip.spent === v.weekSpent, v.strip);
    const vt = L.agentViewIn(await t.loadState(), "mem_trial", [], { network: false, paths: false, granola: false, calls: false, send: false }, null);
    check("  find_clients counts as a company search", vt.strip.searches >= 1, vt.strip);
  }

  console.log("\nAsk Claude and Ask ChatGPT links");
  {
    const st = await t.loadState();
    const rec = (id: string) => st.billing?.members[id];
    const now = Date.now();
    check("agent access: trial, Pro and Ultra get the links, Free does not", Ask.agentAsk(rec("mem_trial"), now) && Ask.agentAsk(rec("mem_pro"), now) && Ask.agentAsk(rec("mem_close"), now) && !Ask.agentAsk(rec("mem_free"), now));
    const l = Ask.askLinks("Using Merlin: what is new?");
    check("the prefilled forms: claude.ai/new?q= and chatgpt.com/?q=, encoded", l.claude === `https://claude.ai/new?q=${encodeURIComponent("Using Merlin: what is new?")}` && l.chatgpt.startsWith("https://chatgpt.com/?q="));
    check("  short: capped", decodeURIComponent(Ask.askLinks("x".repeat(2000)).claude.split("q=")[1]).length === Ask.ASK_MAX);
    const digest = (ask: boolean) =>
      D.renderDigest({
        name: "Pat Pro",
        email: "pat@example.com",
        function: "Sales",
        newRoles: 1,
        newRolesMine: 1,
        newRolesMineHidden: 1,
        byFunction: [{ function: "Sales", n: 1 }],
        closedRoles: 0,
        seatFactsMissing: 0,
        credits: 10,
        appUrl: "https://post.example.com/",
        unsubscribeUrl: "https://post.example.com/u",
        roles: [{ title: "Fractional VP Sales", function: "Sales", industry: "SaaS", employees: "51–200", region: "CO", listed: "2026-11-30", url: "https://post.example.com/?c=x" }],
        hires: [
          {
            name: "My list",
            n: 2,
            functions: ["Sales"],
            inProfile: false,
            url: "https://post.example.com/?v=1",
            rows: [
              { company: "", function: "Sales", start: "2026-10", url: "https://post.example.com/?c=locked" },
              { company: "Halcyon Freight", function: "Sales", start: "2026-10", url: "https://post.example.com/?c=open" },
            ],
          },
        ],
        ...(ask ? { ask: true } : {}),
      } as never);
    const on = digest(true);
    const off = digest(false);
    const hrefs = [...on.html.matchAll(/href="(https:\/\/(?:claude\.ai|chatgpt\.com)[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    const asked = hrefs.map((h) => decodeURIComponent(h.split("q=")[1] ?? ""));
    check("the weekly digest with agent access: Ask Claude and Ask ChatGPT under each item", hrefs.length === 6 && /Ask Claude: https:\/\/claude\.ai\/new\?q=/.test(on.text) && /Ask ChatGPT: https:\/\/chatgpt\.com\/\?q=/.test(on.text), hrefs.length);
    check("  without it (Free): none", !/claude\.ai|chatgpt\.com|Ask Claude/.test(off.html + off.text));
    check("  a locked company's name is never in a link; an open one's is", !asked.some((q) => /Cedar/.test(q)) && asked.some((q) => /Halcyon Freight/.test(q)) && asked.some((q) => /the locked company/.test(q)), asked);
    check("  the role's question has its title and free facts only", asked.some((q) => /Fractional VP Sales \(SaaS/.test(q)));
    check("  no dash in any question", !asked.some((q) => DASH.test(q)));
    const mail = D.renderAlertEmail({
      name: "Pat Pro",
      every: "daily",
      groups: [{ name: "Companies you follow", lines: [{ text: "A fractional Sales seat ended at a locked SaaS company", url: "https://post.example.com/?c=a", ask: Ask.askAboutLine("A fractional Sales seat ended at a locked SaaS company") }, { text: "Someone you know joined", url: "https://post.example.com/?c=b" }], offUrl: "https://post.example.com/off" }],
      alertsUrl: "https://post.example.com/?p=alerts",
      appUrl: "https://post.example.com/",
      unsubscribeUrl: "https://post.example.com/off",
    });
    check("alert email: links on a line that carries a question, none on one that doesn't", (mail.html.match(/Ask Claude/g) ?? []).length === 1 && (mail.text.match(/Ask ChatGPT:/g) ?? []).length === 1);
    const slack = F.slackBody({ kind: "watch", count: 1, headline: "1 alert", lines: ["x"], url: "https://post.example.com/", ask: "Using Merlin: what changed?" }) as { blocks: { type: string; elements?: { url?: string }[] }[] };
    const urls = slack.blocks.filter((b) => b.type === "actions").flatMap((b) => b.elements ?? []).map((e) => e.url ?? "");
    check("Slack: Ask Claude and Ask ChatGPT buttons beside Open in Merlin", urls.length === 3 && urls.some((u) => u.startsWith("https://claude.ai/new?q=")) && urls.some((u) => u.startsWith("https://chatgpt.com/?q=")), urls);
    const plain = F.slackBody({ kind: "watch", count: 1, headline: "1 alert", lines: ["x"], url: "https://post.example.com/" }) as { blocks: { type: string; elements?: unknown[] }[] };
    check("  without a question (Free): Open in Merlin only", plain.blocks.filter((b) => b.type === "actions").flatMap((b) => b.elements ?? []).length === 1);
    check("the digest builder sets the flag from the plan", /\.\.\.\(agentAsk\(rec, nowMs\) \? \{ ask: true \} : \{\}\)/.test(readFileSync(path.join(ROOT, "lib/table.ts"), "utf8")));
    check("the watch sends questions only on company lines, from agent access", /const ask = agentAsk\(s1\.billing\?\.members\[m\.id\], nowMs\)/.test(readFileSync(path.join(ROOT, "lib/notify/events.ts"), "utf8")));
  }

  console.log("\nThe plugin package");
  {
    const P = path.join(ROOT, "plugin/merlin");
    const json = (rel: string) => {
      try {
        return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
      } catch {
        return null;
      }
    };
    const files = ["plugin/merlin/.claude-plugin/plugin.json", "plugin/merlin/plugin.json", "plugin/merlin/.mcp.json", "plugin/merlin/mcp.json", ".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json"];
    check("every plugin JSON file parses", files.every((f) => json(f) !== null), files.filter((f) => json(f) === null));
    check("  the connector address is the live one", json("plugin/merlin/.mcp.json")?.mcpServers?.merlin?.url === "https://merlin.revenuenomad.com/api/mcp" && json("plugin/merlin/mcp.json")?.mcpServers?.merlin?.url === "https://merlin.revenuenomad.com/api/mcp");
    check("  the marketplace points at the plugin", json(".claude-plugin/marketplace.json")?.plugins?.[0]?.source === "./plugin/merlin" && existsSync(path.join(ROOT, ".claude-plugin/marketplace.json")));
    check("  the logo is there", existsSync(path.join(P, "assets/merlin-icon-512.png")));
    const skills = readdirSync(path.join(P, "skills"));
    const S6 = ["morning-brief", "find-clients", "prep-call", "call-to-proposal", "what-to-charge", "give-back"];
    check("six skills", S6.every((s) => skills.includes(s)) && skills.length === 6, skills);
    for (const s of skills) {
      const md = readFileSync(path.join(P, "skills", s, "SKILL.md"), "utf8");
      const fm = /^---\n([\s\S]*?)\n---\n/.exec(md)?.[1] ?? "";
      check(`  ${s}: name and description frontmatter, tools named, guardrails`, new RegExp(`^name: ${s}$`, "m").test(fm) && /^description: .{40,}$/m.test(fm) && /## Tools/.test(md) && /## Guardrails/.test(md));
    }
    const all = [...skills.map((s) => readFileSync(path.join(P, "skills", s, "SKILL.md"), "utf8")), readFileSync(path.join(P, "README.md"), "utf8"), readFileSync(path.join(P, "scheduled/morning-brief.md"), "utf8"), readFileSync(path.join(ROOT, "docs/agent-directory-listing.md"), "utf8")].join("\n");
    check("public words: no dash, no LinkedIn, no AI buzzwords", !DASH.test(all) && !/LinkedIn|AI-powered|leverag/i.test(all));
    check("  the scheduled task template says it", /Every weekday at 8am: run the Merlin morning brief/.test(all));
    check("  no member of the made-up seed is named", !/Dana|Whitfield|Pat Pro|Fran Free/.test(all));
  }

  console.log("\nThe page and the sign-up return");
  {
    const page = readFileSync(path.join(ROOT, "app/post/agent/AgentAccess.tsx"), "utf8");
    const starts = page.indexOf("<Starters"), conn = page.indexOf('aria-labelledby="ag-conn"'), plug = page.indexOf("<PluginInstall");
    check("the page: the six prompts, then connecting, then the plugin", starts > 0 && conn > starts && plug > conn);
    check("  Free sees the upgrade prompt instead", /free \? \(\s*<AgentFree \/>/.test(page));
    // ChatGPT's steps as OpenAI's help page has them (lib/externalSteps.ts, checked 2026-12-05): Plugins, the plus button, Add custom MCP server, sign in.
    const ext = readFileSync(path.join(ROOT, "lib/externalSteps.ts"), "utf8");
    check("  ChatGPT's steps in its current words", /APP_STEPS\.chatgpt\[0\]/.test(page) && /In ChatGPT, open Plugins\./.test(ext) && /Add custom MCP server/.test(ext) && /chatgpt\.com\/plugins/.test(ext));
    const consent = readFileSync(path.join(ROOT, "app/oauth/consent/Consent.tsx"), "utf8");
    const root = readFileSync(path.join(ROOT, "app/Root.tsx"), "utf8");
    // Audit 2026-12-10: the page said "we", and sent people to Your credits to disconnect an app (it is in Settings, Your agents).
    const said = consent.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    check("consent: Merlin speaks, never we, and names where an app is disconnected", !/\b[Ww]e\b|we&apos;/.test(said) && /in Settings, under Your agents\./.test(said) && !/in Your credits/.test(said) && /name: "Your agents"/.test(readFileSync(path.join(ROOT, "app/post/settings/model.ts"), "utf8")));
    check("consent: a new person can start the trial and is brought back", /Start your free trial/.test(consent) && /keepConnect\(req\)/.test(consent) && /takeConnect\(\)/.test(root) && /consentPath\(r\)/.test(root));
    const { keepConnect, takeConnect } = await import("../app/oauth/consent/connectReturn");
    const store = new Map<string, string>();
    (globalThis as { window?: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } };
    keepConnect("tpr_abcdefghijklmnop");
    check("  the kept request comes back once", takeConnect() === "tpr_abcdefghijklmnop" && takeConnect() === null);
    keepConnect("tpr_abcdefghijklmnop");
    check("  and not after 30 minutes", takeConnect(Date.now() + 31 * 60_000) === null);
    keepConnect("javascript:alert(1)");
    check("  and never anything but a request id", takeConnect() === null);
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
