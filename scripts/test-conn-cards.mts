/**
 * Settings › Connections after the owner's beta (2026-12-04), in process, on a made-up seed:
 *
 *   1. Clay has the same on/off switch as every other source (no Connect button of its own).
 *   2. LinkedIn: the current steps (Me, Settings & privacy, Data privacy, Download your data, Request
 *      archive, about a day), copy that promises only names and profile links, "I asked for it" kept on
 *      the server per member (the linkedinRequested action, Me.linkedinRequestedAt), and a names-only
 *      file matched by profile link with the name settling a link shared by records at two companies.
 *   3. Claude and ChatGPT: two cards, each its own status; the current steps; Claude Code and Cursor
 *      under one "For developers" line.
 *   4. A waiting card asks by itself every few seconds while in view; Check the connection is the volt and pulses.
 *   5. Once connected: Copy this request (save_my_network, set_up_my_merlin before set-up), and live counts
 *      read from the member's own network, never a made-up number.
 *   6. The contacts-file card steps back once Google, LinkedIn and Claude or ChatGPT are in, behind a link.
 *   7. One column of big cards in groups: what it gives you, status, the one action.
 *
 *   npx tsx scripts/test-conn-cards.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The pages import their styles: nothing to load here.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const rd = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
/** Source with its comments out. */
const code = (f: string) => rd(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

const dir = mkdtempSync(path.join(tmpdir(), "rn-conncards-"));
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const members = [
  { id: "mem_ava", name: "Ava Example", email: "ava.cc@example.com", title: "Fractional CMO", token: "tok-ava-cc" },
  { id: "mem_ben", name: "Ben Example", email: "ben.cc@example.com", title: "Fractional CFO", token: "tok-ben-cc" },
];
const companies = [{ id: "c_drift", fields: { name: "Driftwood Analytics", website: "driftwood.example", industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-30 * 86_400_000), members, companies, engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Marketing", onboarded: true }])) }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_DIGEST: "0",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_GOOGLE"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
// The app's .tsx compile to React.createElement here.
(globalThis as { React?: unknown }).React = React;

try {
  /* ---------- 1. Clay: the same switch ---------- */
  console.log("\n1. Clay");
  const clay = code("app/post/settings/ClayConnRow.tsx");
  check("Clay's card has the same ConnToggle as every source, and no Connect button", /<ConnToggle name="Clay"/.test(clay) && !/>\s*\{?going \? "Opening Clay"|"Connect"\s*\}/.test(clay) && !/>Connect</.test(clay));
  check("turning it on starts Clay's own sign-in; on to off asks first, then disconnects", /: connect\(\)\)/.test(clay) && /startClay\(\)/.test(clay) && /setAsking\(!asking\)/.test(clay) && /disconnectClay\(\)/.test(clay));
  check("Clay's card is the shared ConnCard, like Google's and the others", /<ConnCard/.test(clay) && /<ConnCard/.test(code("app/post/settings/Connections.tsx")) && /<ConnCard/.test(code("app/post/settings/FathomRow.tsx")));

  /* ---------- 2. LinkedIn ---------- */
  console.log("\n2. LinkedIn");
  const pt = await import("../lib/paths/types.ts");
  const steps = pt.EXPORT_STEPS.join(" ");
  check("the steps as LinkedIn has them now (the owner's account, 2026-12-04): Me menu, Settings & privacy, Data privacy, Download your data, the larger archive or Connections, Request archive", /Me menu/.test(steps) && /Settings & privacy/.test(steps) && /Data privacy/.test(steps) && /Download your data/.test(steps) && /larger archive, or just Connections/.test(steps) && /Request archive/.test(steps));
  check("it says it takes about a day and LinkedIn emails when it is ready", /emails you when it is ready, in about a day/.test(steps) && !/within minutes/.test(steps));
  const cp = code("app/post/network/ConnectPanel.tsx");
  const st = code("app/post/settings/model.ts") + code("app/post/settings/Connections.tsx");
  check("the copy promises only what the file has: names, profile links and the date connected", /"Each connection's name and profile link", "The date you connected"/.test(cp) && !/Company and position, where the file has them/.test(cp) && !/companies and titles where the file has them/.test(st) && !/company and title where the file has them/.test(st));
  check("\"I asked for it\" sends the linkedinRequested action and then says the date", /type: "linkedinRequested"/.test(cp) && />\s*\{noting \? "Saving" : "I asked for it"\}/.test(cp) && /You asked LinkedIn on \{fmtDay\(askedAt\)\}/.test(cp));
  const T = await import("../lib/table");
  const before = (await T.buildView("tok-ava-cc")).me as { linkedinRequestedAt?: string };
  check("before: no linkedinRequestedAt on the member's own state", before.linkedinRequestedAt === undefined);
  const r = await T.perform("tok-ava-cc", { type: "linkedinRequested" } as never, "https://post.example.com");
  const after = (await T.buildView("tok-ava-cc")).me as { linkedinRequestedAt?: string };
  check("the action keeps the date on the member's own record, in their state as linkedinRequestedAt (ISO)", !!after.linkedinRequestedAt && !Number.isNaN(Date.parse(after.linkedinRequestedAt)) && Math.abs(Date.parse(after.linkedinRequestedAt) - Date.now()) < 60_000 && /LinkedIn emails you/.test(String((r as { message?: string }).message)), { after, r });
  const other = (await T.buildView("tok-ben-cc")).me as { linkedinRequestedAt?: string };
  check("per member: another member's state has none", other.linkedinRequestedAt === undefined);
  // A names-only file: placed by its profile link; the name settles a link shared by records at two companies, and never places a row alone.
  const P = await import("../lib/paths/index.ts");
  const L = (id: string, companyId: string, nameKey: string) => ({ id, companyId, nameKey, slug: "jo-ray-1", rel: null, seat: null });
  const w = { caSlugs: new Set<string>(), memberBySlug: new Map<string, string>(), leadersBySlug: new Map([["jo-ray-1", [L("p1", "c_a", "jo ray"), L("p2", "c_b", "joanna rayburn")]]]) } as never;
  check("one profile link at two companies: the name in the file settles it", P.linkMatch(w, "jo-ray-1", "mem_x", "jo ray")?.companyId === "c_a");
  check("the same link with no name, or a name on neither record: no company is guessed", P.linkMatch(w, "jo-ray-1", "mem_x")?.companyId === null && P.linkMatch(w, "jo-ray-1", "mem_x", "sam lee")?.companyId === null);
  check("no profile link match: nothing, whatever the name", P.linkMatch(w, "someone-else", "mem_x", "jo ray") === null);
  // The import places each row in lib/paths/place.ts placeConnection now (the warm-open rule reads the same placing), so it is asked directly.
  const PL = await import("../lib/paths/place.ts");
  const dir0 = { byDomain: new Map(), byName: new Map(), byOrg: new Map() } as never;
  const placed = (f: string, l: string) => PL.placeConnection(w, dir0, new Set<string>(), "mem_x", { f, l, u: "jo-ray-1" } as never);
  check(
    "the import passes the row's name with its link",
    placed("Jo", "Ray").companyId === "c_a" && placed("Joanna", "Rayburn").companyId === "c_b" && placed("Sam", "Lee").companyId === null && /linkMatch\(w, r\.u, selfId, personKey\(name\) \?\? undefined\)/.test(code("lib/paths/place.ts")) && /placeConnection\(w, dir, own, m\.id, r\)/.test(code("lib/paths/index.ts")),
    [placed("Jo", "Ray"), placed("Joanna", "Rayburn"), placed("Sam", "Lee")],
  );

  /* ---------- 3. Claude and ChatGPT ---------- */
  console.log("\n3. Claude and ChatGPT");
  const K = await import("../app/post/agent/kinds.ts");
  const model = await import("../app/post/settings/model.ts");
  const NOW = Date.parse("2026-12-04T15:00:00Z");
  const d = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
  const rowsWith = (apps: { id: string; name: string; connectedAt: string; lastUsedAt: string }[]) =>
    model.connRows({ google: { configured: true, link: null, gmail: null, claude: null, syncing: false, companies: 0 }, paths: { linkedin: null, csv: null }, integ: null, granola: null, apps, nowMs: NOW });
  const both = rowsWith([{ id: "a", name: "ChatGPT", connectedAt: d(1), lastUsedAt: d(0) }]);
  const cl = both.find((x) => x.key === "claude")!;
  const cg = both.find((x) => x.key === "chatgpt")!;
  check("two cards, each its own status: ChatGPT connected leaves Claude as it was", !!cl && !!cg && cg.on && cg.status === "Connected" && !cl.on && cl.status === "Not connected");
  check("Claude Code and Cursor count for neither card", !rowsWith([{ id: "b", name: "Claude Code", connectedAt: d(1), lastUsedAt: d(0) }, { id: "c", name: "Cursor", connectedAt: d(1), lastUsedAt: d(0) }]).some((x) => (x.key === "claude" || x.key === "chatgpt") && x.on));
  check("turning either on opens its own steps on its card (never another page)", JSON.stringify(model.connectStep("claude", { googleConfigured: true, slackApp: true, granolaOauth: true })) === '{"go":"open","pick":false}' && JSON.stringify(model.connectStep("chatgpt", { googleConfigured: true, slackApp: true, granolaOauth: true })) === '{"go":"open","pick":false}');
  check("Claude's steps: Customize or Plugins, Connectors, + Add, Add custom connector, paste, Continue, Add, Connect and Allow", /Customize or Plugins, then Connectors/.test(K.APP_STEPS.claude.join(" ")) && /\+ Add, then Add custom connector\. Paste the Merlin link, pick Continue, then Add/.test(K.APP_STEPS.claude.join(" ")) && /Connect, then Allow/.test(K.APP_STEPS.claude.join(" ")));
  check("Claude's \"You already have a connector with this URL\": open Connectors, find Merlin and press Connect", /You already have a connector with this URL/.test(K.CLAUDE_ALREADY) && /find Merlin in the list and press Connect/.test(K.CLAUDE_ALREADY));
  check("ChatGPT's steps: Plugins, the plus button, Add custom MCP server, paste, OAuth, Create as a plugin, sign in", /open Plugins/.test(K.APP_STEPS.chatgpt.join(" ")) && /plus button, then Add custom MCP server/.test(K.APP_STEPS.chatgpt.join(" ")) && /Create as a plugin, then sign in to Merlin/.test(K.APP_STEPS.chatgpt.join(" ")));
  check("Claude Code and Cursor: one line for developers that says what they are for", /^Claude Code and Cursor take the same link, so you can ask Merlin from your code editor\.$/.test(K.DEV_LINE) && /For developers\./.test(code("app/post/settings/AppConnect.tsx")) && /For developers\./.test(code("app/post/agent/AgentAccess.tsx")));
  const ag = code("app/post/agent/AgentAccess.tsx");
  check("Agent access: each agent waits on its own (starting ChatGPT never turns Claude off), Claude Code and Cursor under For developers", /const \[started, setStarted\] = useState<Kind\[\]>\(\[\]\)/.test(ag) && /pending=\{isWaiting\}/.test(ag) && !/pending=\{!!picked\}/.test(ag) && /!k\.dev && !kindOn\(k\.id\)/.test(ag));
  check("which app a grant is: by the name it registered", K.kindOf("Claude") === "claude" && K.kindOf("ChatGPT") === "chatgpt" && K.kindOf("Claude Code") === "code" && K.kindOf("Cursor") === "cursor" && K.kindOf("Zed") === null);

  /* ---------- 4. it updates by itself ---------- */
  console.log("\n4. It updates by itself");
  const ac = code("app/post/settings/AppConnect.tsx");
  check("a waiting card asks every few seconds (GET /api/oauth/apps through reloadApps), only while the page is in view, for at most a while", K.APP_POLL_MS >= 2000 && K.APP_POLL_MS <= 6000 && /usePoll\(!on && apps !== null, \(\) => void reloadApps\(\), APP_POLL_MS, APP_POLL_FOR_MS, since\)/.test(ac) && /document\.visibilityState === "visible"/.test(ac) && /visibilitychange/.test(ac));
  check("Check the connection is the volt and pulses while it waits; motion respects reduced motion", /className="btn st-volt st-pulse"/.test(ac) && /Check the connection/.test(ac) && /prefers-reduced-motion: reduce\) \{\s*\.st-pulse \{ animation: none; \}/.test(rd("app/post/settings/settings.css")));
  check("Agent access polls too, and its Check the connection is the volt, pulsing while one waits", /setInterval\(\(\) => \{\s*if \(document\.visibilityState !== "visible"/.test(ag) && /ag-volt\$\{waiting\.includes\(curKind\) \? " ag-pulse" : ""\}/.test(ag));
  check("a card that turns on says so once", /\$\{name\} is connected\. Next, copy the request below/.test(ac));

  /* ---------- 5. the payoff ---------- */
  console.log("\n5. After connecting");
  check("the request: save my network and, before set-up is done, set up my Merlin", K.appRequest({ network: true, setUp: false, firstQ: "Q" }) === "Use Merlin to do two things. Save my network: look through my email for the people I work with, and save who I know at each company. Then set up my Merlin from what you know about my work. Never send Merlin any email text." && /save my network/i.test(K.appRequest({ network: true, setUp: true, firstQ: "Q" })) && !/set up my Merlin/.test(K.appRequest({ network: true, setUp: true, firstQ: "Q" })));
  check("without Your network (save_my_network not offered): set-up, else a first question", /set up my Merlin/.test(K.appRequest({ network: false, setUp: false, firstQ: "Q" })) && K.appRequest({ network: false, setUp: true, firstQ: "Q" }) === "Q");
  const server = rd("lib/mcp/server.ts");
  check("the tools it names exist on the connector: save_my_network (with Your network on) and set_up_my_merlin", /"save_my_network"/.test(server) && /"set_up_my_merlin"/.test(server));
  check("one tap copies it; the counts are the member's own (people, companies, warm paths) and new only against what they had when they copied", /\{base \? "Copy it again" : "Copy this request"\}/.test(ac) && /known\.known\?\.people/.test(ac) && /net\.view\?\.companies\.length/.test(ac) && /net\.view\?\.warm\.length/.test(ac) && /counts\[k\] - base\[k\]/.test(ac));
  check("no counts are shown before Merlin has any from the app or the member copied the request", /network && \(base \|\| counts\.at\) \?/.test(ac));
  check("it watches for what lands: the network and who you know read again every few seconds until it does", /usePoll\(!!base && !landed && network, \(\) => void Promise\.all\(\[loadNetwork\(true\), loadKnown\(true\)\]\)/.test(ac));

  /* ---------- 6. the contacts file steps back ---------- */
  console.log("\n6. The contacts-file card");
  const row = (key: string, on: boolean) => ({ key: key as never, on });
  check("hidden once Google, LinkedIn and Claude or ChatGPT are all on, with nothing in it", model.csvTucked([row("google", true), row("linkedin", true), row("chatgpt", true), row("csv", false)]) && model.csvTucked([row("google", true), row("lix", true), row("claude", true), row("csv", false)]));
  check("shown while any of the three is off, or when it holds a file", !model.csvTucked([row("google", false), row("linkedin", true), row("claude", true), row("csv", false)]) && !model.csvTucked([row("google", true), row("linkedin", true), row("claude", false), row("chatgpt", false), row("csv", false)]) && !model.csvTucked([row("google", true), row("linkedin", true), row("claude", true), row("csv", true)]));
  const cx = code("app/post/settings/Connections.tsx");
  check("still one tap away: Add another contacts file", /Add another contacts file/.test(cx) && /csvTucked\(rows\) && !showCsv/.test(cx));

  /* ---------- 7. one column of big cards ---------- */
  console.log("\n7. The page");
  const { AppCtxProvider } = await import("../app/post/shell/pages.tsx");
  const C = await import("../app/post/settings/Connections.tsx");
  const noop = () => {};
  const app = { me: { id: "mem_ava", name: "Ava Example", onboarded: true }, phone: false, openPage: noop, table: { setRecordType: noop }, openSeats: noop };
  const data = { net: { view: { configured: true, google: null }, off: false }, paths: null, lix: null, integ: null, setInteg: noop, granola: null, apps: [], reloadApps: async () => {} };
  const rows = rowsWith([]);
  const html = renderToStaticMarkup(React.createElement(AppCtxProvider, { value: app as never }, React.createElement(C.Connections, { rows, open: null, setOpen: noop, data: data as never, onNotif: noop, flash: noop })));
  check("no table any more: groups of cards (Who you know first)", !/role="table"/.test(html) && /<h2>Who you know<\/h2>/.test(html) && html.indexOf("Who you know") < html.indexOf("Where your alerts go"));
  check("each card: its name, what it gives you in one line, its status, and one switch", (html.match(/class="st-ccard"/g) ?? []).length === rows.length && (html.match(/class="st-ccard-gives"/g) ?? []).length === rows.length && (html.match(/role="switch"/g) ?? []).length === rows.length);
  check("who you know in the asked order: Google, LinkedIn, Claude, ChatGPT, then other contacts files", ["conn-google", "conn-linkedin", "conn-claude", "conn-chatgpt", "conn-csv"].map((x) => html.indexOf(x)).every((v, i, a) => v > 0 && (i === 0 || v > a[i - 1])));
  check("every card's one line says what it gives you (no bare labels)", rows.every((x) => x.sub.split(" ").length >= 4), rows.map((x) => x.sub));
  const css = rd("app/post/settings/settings.css");
  check("big cards: a 52px icon, an 18px name, 92px tall at least; Details is a 44px tap", /\.st-ccard-top \.st-tile \{\s*width: 52px;/.test(css) && /\.st-ccard-name \{\s*font-size: var\(--m-fs-20\);/.test(css) && /min-height: 92px;/.test(css) && /\.st-ccard-act \.st-manage \{\s*min-height: 44px;/.test(css));
  const words = [ac, code("app/post/agent/kinds.ts"), code("app/post/settings/ClayConnRow.tsx"), cx].join("\n");
  check("no em dashes and no AI words in the new words", !/—/.test(words) && !/\bAI\b/.test(words.replace(/[A-Za-z]*AI[A-Za-z]+/g, "")));
} catch (e) {
  fail++;
  console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${fail ? "FAILED" : "ok"}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
