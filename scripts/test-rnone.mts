/**
 * One system with Revenue Nomad (RN_RN_ONE; lib/rnlink, app/onboard/RnOne.tsx, app/post/rnlink), in process, against a local
 * mock of the Operator Lookup API with made-up operators only (every name, company and address here is invented).
 *
 *  1. The rules, pure: Revenue Nomad's sizes, revenue and selling codes as Merlin's lists (an unknown one dropped), the words
 *     on the screens, the proposal behind the one tap, the prompt, Home's picks, and a badge that shows only with its level and score together.
 *  2. Off: nothing on Me, the new taps refused, a lookup keeps no results or ideal client.
 *  3. On: found, partly empty, none, an error, a host that isn't ready (a 404 of its own), limited, and slow.
 *  4. Use my profile: seats, function, line, rate; what the member wrote stays; a seat they have, or one Merlin found under
 *     their name, never twice; two taps at once; results as drafts in Evidence Bank after set-up.
 *  5. The badge: level and score together, in Revenue Nomad's own seal, only after the tap or the switch; a member who linked earlier stays private.
 *  6. Two members in one browser: one's answer never shows to the other, and one's page never writes as the other.
 *
 *   npx tsx scripts/test-rnone.mts
 */
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import Module from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

let passes = 0;
let failures = 0;
const say = console.log.bind(console);
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  say(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ROOT = path.resolve(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const logged: string[] = [];
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));

const h = React.createElement;
(globalThis as { React?: unknown }).React = React;
// The screens bring their stylesheets: nothing to run here.
(Module as unknown as { _extensions: Record<string, () => void> })._extensions[".css"] = () => {};

const M = await import("../lib/rnlink/model.ts");
const C = await import("../lib/rnlink/client.ts");
const A = await import("../lib/rnlink/badge.ts");

/* ---------- 1. the rules, pure ---------- */
say("\n1. The rules");
const codes = (p: Record<string, unknown>, ind: string[] = []) => M.icpOfProfile(p, ind);
const x1 = codes({ employee_count_ranges: ["51_200"], revenue_size_ranges: ["5m_20m"], go_to_market_types: ["sales_led", "carrier_pigeon"] }, ["SaaS", "Not An Industry Anywhere"]);
check("codes: 51_200, 5m_20m and sales_led are Merlin's own values; an unknown one is dropped", JSON.stringify(x1) === JSON.stringify({ industries: ["SaaS"], employees: ["51\u2013200"], revenue: ["$5M\u2013$20M"], motion: ["Sales-led"] }), x1);
const x2 = codes({ employee_count_ranges: ["1_10", "1001_plus", "11-50"], revenue_size_ranges: ["pre_revenue", "under_1m", "50m_plus", "1m_5m"], go_to_market_types: ["product_led"] });
check("codes: the open ends, a dash and pre-revenue", x2.employees.join() === "1\u201310,1,001+,11\u201350" && x2.revenue.join() === "Pre-revenue,Under $1M,$50M+,$1M\u2013$5M" && x2.motion.join() === "PLG", x2);
check("codes: nothing usable is nothing", !M.rnIcpAny(codes({ employee_count_ranges: ["huge"], revenue_size_ranges: null, go_to_market_types: 4 })));
const T = await import("../lib/tableFields.ts");
const I = await import("../lib/idealClient.ts");
check("codes: every value is one Merlin's pick lists have", x2.employees.every((v) => (T.RN_EMPLOYEES as readonly string[]).includes(v)) && x2.revenue.every((v) => (T.RN_REVENUE as readonly string[]).includes(v)) && [...x1.motion, ...x2.motion].every((v) => [...T.RN_MOTIONS, I.SALES_LED].includes(v as never)));
const none0 = { industries: [], employees: [], revenue: [], motion: [] };
check("hello: the line names only what the profile holds", M.helloLine({ clients: 4, rate: "$150 an hour", icp: x1, badge: null }) === "4 past clients, your rate and ideal client" && M.helloLine({ clients: 1, rate: null, icp: none0, badge: null }) === "1 past client" && M.helloLine({ clients: 0, rate: "$1 an hour", icp: none0, badge: null }) === "Your rate" && M.helloLine({ clients: 0, rate: null, icp: none0, badge: null }) === null, M.helloLine({ clients: 4, rate: "x", icp: x1, badge: null }));
check("words: the owner's headline and buttons", M.helloWords("Sam") === "Welcome, Sam. Your Revenue Nomad profile is here." && M.RN_ONE.use === "Use my profile" && M.RN_ONE.hand === "Set up by hand" && M.RN_ONE.ready === "Your Merlin is ready." && M.RN_ONE.change === "Change something" && M.RN_ONE.go === "Show me companies" && M.RN_ONE.badgeSub === "Shows on your card");
check("words: 12 or fewer a line (more only behind How this works), no em dash, no we, no bare It or This", Object.entries(M.RN_ONE).every(([k, w]) => (/how$/i.test(k) || w.split(/\s+/).length <= 12) && !/\u2014|\bwe\b|\bus\b|\bAI\b/i.test(w) && !/^(It|This)\b/.test(w)));
check("no availability anywhere in what is read, shown or kept", ["lib/rnlink/model.ts", "lib/rnlink/index.ts", "app/post/rnlink/RnLink.tsx", "app/post/rnlink/RnReview.tsx", "app/onboard/RnOne.tsx", "lib/mcp/tools.ts"].every((f) => !/availabil|hours_per_week/i.test(src(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").split("\n").filter((l) => /rn|kept|availability:/i.test(l)).join("\n")) || f === "lib/mcp/tools.ts"));

const { oneProposal } = await import("../app/onboard/audit.ts");
const meP = { id: "m", name: "Sam Sample", icp: null, function: null, foundSeats: [], benchRates: [], links: [], follows: [] } as never;
const p1 = oneProposal([], meP, { fn: "RevOps", country: null, icp: x1 });
check("proposal: the ideal client is what the profile states, said where from", ["SaaS", "51\u2013200", "$5M\u2013$20M", "Sales-led"].every((v) => p1.pr.chips.some((c) => c.v === v)) && p1.pr.chips.filter((c) => c.k === "employees").length === 1 && p1.pr.fn === "RevOps", p1.pr.chips);
const p2 = oneProposal([], { ...(meP as object), icp: { industries: ["Fintech"], employees: [], revenue: [], countries: [] } } as never, { fn: "RevOps", country: null, icp: x1 });
check("proposal: what the member set themselves wins over the profile", p2.pr.chips.filter((c) => c.k === "industries").map((c) => c.v).join() === "Fintech" && p2.pr.chips.some((c) => c.v === "51\u2013200"), p2.pr.chips);
check("proposal: no function anywhere stays unknown, so it is asked", oneProposal([], meP, { fn: null, country: null, icp: none0 }).pr.fn === null);
const { icpWords } = await import("../app/onboard/RnOne.tsx");
check("summary: the ideal client in one line, no dash", icpWords({ industries: ["SaaS"], employees: ["51\u2013200"], revenue: ["$5M\u2013$20M"], countries: [] } as never) === "SaaS, 51 to 200 people, $5M to $20M" && icpWords({ industries: ["SaaS", "Fintech"], employees: [], revenue: [], countries: ["United States"] } as never) === "SaaS, United States, and 1 more");

const rec = (o: object) => ({ at: ago(0), found: false, v: 2, ...o }) as never;
check("prompt: only a true none, set up, from the second day, and not once closed", !!M.rnOneMe(rec({}), ago(2 * DAY), true, NOW).none && !M.rnOneMe(rec({}), ago(DAY / 2), true, NOW).none && !M.rnOneMe(rec({}), ago(2 * DAY), false, NOW).none && !M.rnOneMe(rec({ dismissed: ago(0) }), ago(2 * DAY), true, NOW).none && !M.rnOneMe(undefined, ago(2 * DAY), true, NOW).none && !M.rnOneMe(rec({ v: undefined }), ago(2 * DAY), true, NOW).none && !M.rnOneMe(rec({ found: true }), ago(2 * DAY), true, NOW).none);
const RL = await import("../app/post/rnlink/RnLink.tsx");
const cHtml = renderToStaticMarkup(h(RL.RnCreate, { extra: { label: "Not now", go: () => {} } }));
check("prompt: a new tab, so they keep their place, and one way to put it away", /<a [^>]*href="https:\/\/www\.revenuenomad\.com\/signup"[^>]*>Create my profile<\/a>/.test(cHtml) && /target="_blank"/.test(cHtml) && /rel="noopener"/.test(cHtml) && />Not now</.test(cHtml), cHtml);
check("prompt: on Home only under the daily loop, only once they have a target, never beside the first one", /!first && me\.rnOne\?\.none && !rnOff && \(hasTarget\(c\.start\.journey\) \|\| !!pipe\?\.entries\.length\)/.test(src("app/post/ui3/Home.tsx").split("function LoopHome()")[1]) && !/rnOne\?\.none/.test(src("app/post/ui3/Home.tsx").split("function LoopHome()")[0]));
const { pathLeads } = await import("../app/post/ui3/homePlan.ts");
check("Home: Show me companies lands on the day, though Slack is still the path's next step", !pathLeads({ next: "slack" }));
{
  const { RnReady } = await import("../app/onboard/RnOne.tsx");
  const added = { clients: 1, icp: null, fn: null, rate: null, badge: null, line: false, results: 0, notes: [] };
  const last = (more: unknown) => renderToStaticMarkup(h(RnReady as never, { added, busy: false, headRef: { current: null }, onGo: () => {}, onChange: () => {}, more } as never));
  const withCard = last({ label: "See Dana's card", go: () => {} });
  const plain = (x: string) => x.replace(/&#x27;/g, "'");
  check("last screen: Show me companies is the one main button for everyone, the inviter's card a quiet link after it", (withCard.match(/m-btn-primary/g) ?? []).length === 1 && /m-btn-primary[^>]*>Show me companies<\/button><button type="button" class="as-link as-slack-email"[^>]*>See Dana's card</.test(plain(withCard)) && !/data-arrive/.test(last(null)), withCard);
  check("last screen: Show me companies goes Home, the link to the card", /onGo=\{\(\) => void finish\(\)\}/.test(src("app/onboard/AutoSetup.tsx")) && /go: \(\) => void finish\(more\.href\)/.test(src("app/onboard/AutoSetup.tsx")));
}
const { RnBadge } = await import("../app/post/rnlink/RnBadge.tsx");
const seal = (badge: string | null, score: number | null, px = 72) => renderToStaticMarkup(h(RnBadge, { badge, score, px, words: true }));
check("badge: level and score together, never one without the other, never a level worked out", seal("Elite", null) === "" && seal(null, 85) === "" && seal("Made Up", 85) === "" && seal("Elite", 0) === "" && A.badgeOf("Trusted", 85)?.level === "Trusted");
check("badge: each of the five levels draws its own seal with the score in it", A.BADGE_LEVELS.every((l) => new RegExp(`data-level="${l}"[^]*>77</text>[^]*<strong>${l}</strong><small>Reputation Index</small>`).test(seal(l, 77))) && new Set(A.BADGE_LEVELS.map((l) => seal(l, 77).match(/var\(--tb-[a-z]+/)?.[0])).size >= 4);
{
  // Elite at 72 px, against the shapes on Revenue Nomad's own page.
  const e = seal("Elite", 85);
  check("badge: Elite's shapes are theirs", ["M50 2L91.57 26L82.91 31L50 12Z", "M8.43 26L50 2L50 12L17.09 31Z", "M50.00 12.00L82.91 31.00L82.91 69.00L50.00 88.00L17.09 69.00L17.09 31.00Z", "M50.00 2.69L90.97 26.35L90.97 73.66L50.00 97.31L9.03 73.66L9.03 26.34Z", 'stroke-width="1.39"', "font-size:34px;font-weight:900"].every((x) => e.includes(x)), e);
  const two = renderToStaticMarkup(h("div", null, h(RnBadge, { badge: "Elite", score: 85 }), h(RnBadge, { badge: "Elite", score: 85 })));
  const ids = [...two.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  check("badge: two on one page never share an id", ids.length === 4 && new Set(ids).size === 4, ids);
  check("badge: the sheen stops for reduced motion", /prefers-reduced-motion: reduce[^]*animation: none !important/.test(src("app/post/rnlink/rnBadge.css")));
}
check("badge: said with its score before the tap and after it", M.helloLine({ clients: 4, rate: "$150 an hour", icp: x1, badge: { level: "Elite", score: 85 } }) === "4 past clients, your rate, ideal client and Elite badge, 85" && M.badgeWords({ level: "Elite", score: 85 }) === "Your Elite badge, 85" && /score, 85, show there too/.test(M.badgeHow({ level: "Elite", score: 85 })));

/* ---------- the made-up world ---------- */
const KEY = "0123456789abcdef".repeat(4); // made up
const eng = (company: string | null, role: string, start: string, end: string | null, results: string[] = []) => ({ company, role, start_date: start, end_date: end, is_current: !end, results, work_samples: [{ title: "Sample", type: "document", description: null, url: "https://example.com/sample" }] });
const op = (over: Record<string, unknown> = {}, engagements: unknown[] = []) => ({
  found: true,
  profile: { name: "Someone Else", role_category: "revenue_operations", headline: "Fractional RevOps leader for growing teams", location: { label: "Somewhere, US" }, industries: [{ name: "SaaS", slug: "saas" }], revenue_size_ranges: ["5m_20m"], employee_count_ranges: ["51_200"], go_to_market_types: ["sales_led"], fit_tags: [], hourly_rate: { amount: 150, currency: "USD" }, availability: { status: "available_now", available_from: null, hours_per_week: 20 }, reputation_index: { score: 85, badge: "Elite", version: "v" }, profile_url: "https://revenuenomad.com/operators/made-up", ...over },
  engagements,
  review_summary: { count: 8, average_rating: 5, would_hire_again_percentage: 100 },
  portfolio: [],
});
const FULL = [eng("Lumen Harbor Made Up", "Fractional RevOps Lead", "2024-02-01", null, ["Cut the sales cycle from 90 to 60 days", "Built the forecast"]), eng("Northwind Pilot Made Up", "Head of Revenue Operations", "2022-03-01", "2023-05-31", ["Grew pipeline 2x"]), eng("Kitebright", "Fractional Head of RevOps", "2024-06-01", null), eng(null, "Fractional Advisor", "2021-01-01", "2021-12-31", ["A result nobody may name"])];
const answers: Record<string, () => { status: number; body: string; h?: Record<string, string>; wait?: number }> = {
  "full@example.com": () => ({ status: 200, body: JSON.stringify(op({}, FULL)) }),
  "seats@example.com": () => ({ status: 200, body: JSON.stringify(op({}, FULL)) }),
  "found@example.com": () => ({ status: 200, body: JSON.stringify(op({}, [FULL[2]])) }),
  "claim@example.com": () => ({ status: 200, body: JSON.stringify(op({}, [FULL[2]])) }),
  "part@example.com": () => ({ status: 200, body: JSON.stringify(op({ role_category: null, headline: null, industries: [], revenue_size_ranges: [], employee_count_ranges: null, go_to_market_types: [], hourly_rate: null, availability: null, reputation_index: { score: null, badge: null } }, [eng("Quarry Lane Made Up", "Fractional Lead", "2023-01-01", null)])) }),
  "early@example.com": () => ({ status: 200, body: JSON.stringify(op({}, [FULL[0]])) }),
  "down@example.com": () => ({ status: 503, body: '{"message":"unavailable"}' }),
  "cold@example.com": () => ({ status: 404, body: "<html>Application not found</html>" }),
  "cold2@example.com": () => ({ status: 404, body: '{"status":"error","message":"Application not found"}' }),
  "odd@example.com": () => ({ status: 200, body: "{}" }),
  "busy@example.com": () => ({ status: 429, body: "{}", h: { "Retry-After": "1" } }),
  "slow@example.com": () => ({ status: 200, body: JSON.stringify(op({}, FULL)), wait: 30_000 }),
};
const hits: string[] = [];
const mock = createServer((req, res) => {
  const email = (new URL(req.url ?? "/", "http://x").searchParams.get("email") ?? "").toLowerCase();
  hits.push(email);
  const a = answers[email]?.() ?? { status: 404, body: '{"message":"not found"}' };
  const go = () => void res.writeHead(a.status, { "content-type": "application/json", ...a.h }).end(a.body);
  if (a.wait) setTimeout(go, a.wait).unref();
  else go();
});
await new Promise<void>((r) => mock.listen(0, "127.0.0.1", () => r()));
const PORT = (mock.address() as AddressInfo).port;

const dir = mkdtempSync(path.join(tmpdir(), "rn-rnone-"));
const Mem = (id: string, name: string, at = ago(60 * DAY)) => ({ id: `mem_${id}`, name, email: `${id}@example.com`, title: "Fractional leader", token: `tok-mem_${id}`, at });
const members = [Mem("full", "Fay Full"), Mem("seats", "Sol Seats"), Mem("found", "Fin Found"), Mem("claim", "Cleo Claims"), Mem("part", "Pat Part"), Mem("early", "Ed Early"), Mem("down", "Dee Down"), Mem("cold", "Cole Cold"), Mem("cold2", "Cam Cold"), Mem("odd", "Odi Odd"), Mem("busy", "Bea Busy"), Mem("slow", "Sly Slow"), Mem("none", "Nia None"), Mem("viewer", "Vic Viewer")];
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: ago(30 * DAY),
    // Fin signed up after the seed was made, so a seat under Fin's name is one Merlin found and asks about.
    members: members.filter((m) => m.id !== "mem_found"),
    companies: [{ id: "c_kite", fields: { name: "Kitebright", website: "kitebright.example", industry: "SaaS", employees: "51\u2013200", hq: "Denver, CO" } }],
    engagements: [
      { id: "e_sol", companyId: "c_kite", verified: false, fields: { source: "Member success story", operator: "Sol Seats", role: "Fractional Head of RevOps", function: "RevOps", type: "Fractional", start: "2024-06", status: "Active", end: "Ongoing" } },
      { id: "e_ed", companyId: "c_kite", verified: false, fields: { source: "Member success story", operator: "Ed Early", role: "Fractional CFO", function: "Finance", type: "Fractional", start: "2023-01", status: "Ended", end: "2023-12" } },
      { id: "e_fin", companyId: "c_kite", verified: false, holderFrom: "public profile", holderKey: "p_e_fin", fields: { source: "Seat scan", operator: "Fin Found", role: "RevOps consultant", function: "RevOps", type: "Fractional", start: "2024-09", status: "Active", end: "Ongoing" } },
      { id: "e_cleo", companyId: "c_kite", verified: false, holderFrom: "public profile", holderKey: "p_e_cleo", fields: { source: "Seat scan", operator: "C. Claimsmade", role: "RevOps consultant", function: "RevOps", type: "Fractional", start: "2021-01", status: "Ended", end: "2021-06" } },
    ],
    contacts: [],
  }),
);
const SETUP = ["mem_claim", "mem_full", "mem_seats", "mem_found", "mem_part"];
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    members: members.filter((m) => m.id === "mem_found"),
    ledger: [],
    values: {},
    unlocks: {},
    names: { claims: [{ memberId: "mem_claim", engagementId: "e_cleo", at: ago(DAY / 2), status: "pending" }] },
    seen: Object.fromEntries(members.map((m) => [m.id, ago(DAY)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: !SETUP.includes(m.id), ...(m.id === "mem_full" ? {} : { fractionals: true }), ...(m.id === "mem_seats" ? { function: "Sales", headline: "My own line" } : {}) }])),
    // Linked before the one-tap set-up, when Merlin said only they see it; with an availability kept then.
    rnlink: { mem_early: { at: ago(DAY), found: true, imported: { at: ago(DAY), seats: 0, facts: 2 }, kept: { rate: "$150 an hour", availability: "Available now", badge: "Elite", score: 85 }, data: { roleCategory: null, headline: null, industries: [], rate: null, availability: { status: "available_now", from: null, hours: 20 }, reputation: { score: 85, badge: "Elite" }, profileUrl: null, engagements: [] } } },
  }),
);
cpSync(path.join(dir, "intel.json"), path.join(dir, "intel.json.start"));
const said: string[] = [];
{
  const log = console.log;
  console.log = (...a: unknown[]) => (said.push(a.join(" ")), log(...a));
}
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_ID_SECRET: "rnone-id-secret-made-up" });
for (const k of ["RN_PLATFORM", "REVENUE_NOMAD_API_KEY", "RN_PLATFORM_BASE", "RN_RN_ONE", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_KEEPSAKES", "RN_REPUTATION_SYNC", "RN_SOON", "ANTHROPIC_API_KEY"]) delete process.env[k];
const realFetch = globalThis.fetch;
const strays: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(`http://127.0.0.1:${PORT}/`)) return realFetch(input, init);
  strays.push(url.split("?")[0]);
  return new Response("refused by the rnone suite", { status: 599 });
}) as typeof fetch;

const t = await import("../lib/table.ts");
const L = await import("../lib/rnlink/index.ts");
const CL = await import("../lib/rnlink/cleanup.ts");
const fr = await import("../lib/fractionals.ts");
const E = await import("../lib/evidence/store.ts");
const { NextRequest } = await import("next/server");
const R = await import("../app/api/rnlink/route.ts");
type J = { rnlink?: import("../lib/rnlink/model.ts").RnLinkWire; used?: import("../lib/rnlink/model.ts").UseResult; results?: number; error?: string };
const route = async (id: string, method: "GET" | "POST", body?: unknown) => {
  const req = new NextRequest("https://post.example.com/api/rnlink", { method, headers: { "content-type": "application/json", origin: "https://post.example.com", cookie: `rn_table=tok-mem_${id}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const res = await ((method === "GET" ? R.GET : R.POST) as (r: unknown, c: unknown) => Promise<Response>)(req, undefined);
  const text = await res.text();
  return { status: res.status, text, j: JSON.parse(text || "{}") as J };
};
const meOf = async (id: string) => (await t.buildView(`tok-mem_${id}`)).me as unknown as Record<string, unknown> & { rnOne?: { none?: true }; foundSeats?: unknown[] };
const mySeats = async (id: string) => (await t.buildView(`tok-mem_${id}`)).companies.flatMap((c) => c.engagements.filter((e) => (e as { yours?: boolean }).yours).map((e) => ({ id: e.id, co: c.name })));
const cardOf = async (viewer: string, name: string) => JSON.stringify((await fr.fractionalsView(`tok-mem_${viewer}`))!).match(new RegExp(`\\{[^{}]*"name":"${name}"[^]*?(?="name":"|$)`))?.[0] ?? "";
const cardAll = async (viewer: string) => JSON.stringify(await fr.fractionalsView(`tok-mem_${viewer}`));
/** What set-up's last step sends (AutoSetup confirm): the profile, which finishes set-up. */
const finish = (id: string, icp: unknown) => t.perform(`tok-mem_${id}`, { type: "profile", profile: { icp, setupLater: false } } as never, "https://post.example.com", { asMember: true });

/* ---------- 2. off ---------- */
say("\n2. Off");
Object.assign(process.env, { RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: KEY, RN_PLATFORM_BASE: `http://127.0.0.1:${PORT}` });
C.resetLimits();
check("off: rnOneOn needs its own switch and the link", !C.rnOneSet() && !C.rnOneSet({ RN_RN_ONE: "1" }) && C.rnOneSet({ RN_RN_ONE: "1", RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: KEY }));
{
  // Tied to Privacy Policy 1.8, as pod names are: the switch alone does nothing for members.
  const live = { RN_RN_ONE: "1", RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: KEY, NODE_ENV: "production" };
  const pol = (v: string, effective?: string) => ({ grow: { policy: { v, at: "", to: {}, ...(effective ? { effective } : {}) } } });
  const jan = (d: string) => Date.parse(`2027-01-${d}Z`);
  check("policy: in production the switch does nothing before 1.8 is in effect", !C.rnOneOn({}, jan("20T12:00:00"), live) && !C.rnOneOn(pol("1.8"), jan("20T12:00:00"), live) && !C.rnOneOn(pol("1.7", "2026-12-15"), jan("20T12:00:00"), live) && !C.rnOneOn(pol("1.8", "2027-01-04"), jan("04T04:59:00"), live) && !C.rnOneOn(pol("1.8", "2026-12-30"), jan("03T12:00:00"), live) && !C.rnOneOn(pol("1.8", "2027-01-09"), jan("08T12:00:00"), live));
  check("policy: on once it is, and only with the switch", C.rnOneOn(pol("1.8", "2027-01-04"), jan("04T05:00:00"), live) && C.rnOneOn(pol("1.8", "2027-01-09"), jan("09T05:00:00"), live) && !C.rnOneOn(pol("1.8", "2027-01-04"), jan("20T12:00:00"), { ...live, RN_RN_ONE: "" }));
  check("policy: only a local mock is let through without it, never another address", C.rnOneOn({}, 0, { ...live, RN_PLATFORM_BASE: "http://127.0.0.1:9" }) && !C.rnOneOn({}, 0, { ...live, RN_PLATFORM_BASE: "https://api.revenuenomad.com" }) && !C.rnOneOn({}, 0, { ...live, RN_PLATFORM_BASE: "http://example.com" }));
}
check("off: Me says nothing", !("rnOne" in (await meOf("full"))));
const off = await route("full", "GET");
check("off: today's review, with no results or ideal client kept or sent", off.j.rnlink?.status === "found" && !!off.j.rnlink.review && !("one" in off.j.rnlink) && !("who" in off.j.rnlink) && !/results|"icp"|vailab/.test(JSON.stringify((await t.loadState()).rnlink?.mem_full)), off.j);
check("off: the new taps are refused", (await route("full", "POST", { op: "use" })).status === 400 && (await route("full", "POST", { op: "badge", on: true })).status === 400);
await route("none", "GET");
check("off: nothing on the card", !/rnBadge/.test(JSON.stringify(await fr.fractionalsView("tok-mem_viewer"))));

/* ---------- 3. on ---------- */
say("\n3. The lookup");
process.env.RN_RN_ONE = "1";
const full = await route("full", "GET");
check("found: a lookup from before is asked once more, for the ideal client and results", hits.filter((e) => e === "full@example.com").length === 2 && full.j.rnlink?.one?.clients === 3, full.j);
check("found: rate and ideal client offered, and whose answer it is", full.j.rnlink?.one?.rate === "$150 an hour" && full.j.rnlink.one.icp.employees[0] === "51\u2013200" && full.j.rnlink.who === "mem_full");
check("found: nothing saved before the tap", (await mySeats("full")).length === 0 && !(await t.loadState()).profiles.mem_full.function);
await route("full", "GET");
check("found: then kept, not asked again", hits.filter((e) => e === "full@example.com").length === 2);
const part = await route("part", "GET");
check("partly empty: offered with what is there", part.j.rnlink?.one?.clients === 1 && part.j.rnlink.one.rate === null && !M.rnIcpAny(part.j.rnlink.one.icp), part.j);
const none = await route("none", "GET");
check("none: a true not found, sure now", none.j.rnlink?.status === "none" && !none.j.rnlink.one && (await meOf("none")).rnOne?.none === true, none.j);
for (const id of ["down", "cold", "cold2", "odd"]) {
  const r = await route(id, "GET");
  check(`error (${id}): later, never "no profile", nothing kept, no prompt`, r.status === 200 && r.j.rnlink?.status === "later" && !(await t.loadState()).rnlink?.[`mem_${id}`] && !(await meOf(id)).rnOne?.none, r.j);
}
const busy = await route("busy", "GET");
check("limited: later, nothing kept, no prompt", busy.j.rnlink?.status === "later" && !(await meOf("busy")).rnOne?.none);
C.resetLimits();
const s0 = Date.now();
const slow = await route("slow", "GET");
check("slow: given up on in its own time, as later, nothing kept", slow.j.rnlink?.status === "later" && Date.now() - s0 < 20_000 && !(await t.loadState()).rnlink?.mem_slow, { ms: Date.now() - s0, j: slow.j });
{
  const as = src("app/onboard/AutoSetup.tsx");
  check("slow: set-up never waits for it (the four ways show; a late answer only changes its tile)", /const RN_HELLO_MS = 6000;/.test(as) && /Date\.now\(\) - opened < RN_HELLO_MS/.test(as) && !/await call\(\)/.test(as));
}

/* ---------- 4. Use my profile ---------- */
say("\n4. Use my profile");
const [u1, u2] = await Promise.all([route("full", "POST", { op: "use", who: "mem_full" }), route("full", "POST", { op: "use", who: "mem_full" })]);
const st = await t.loadState();
check("use: three clients in one tap, and two taps at once add each once", (await mySeats("full")).length === 3 && u1.j.used!.ids.length + u2.j.used!.ids.length === 3, { u1: u1.j, u2: u2.j, seats: await mySeats("full") });
check("use: the page is told which seats to wait for", u1.j.used!.ids.length === 3 && (await mySeats("full")).every((e) => u1.j.used!.ids.includes(e.id)));
check("use: function and line on their card, rate kept for them alone", st.profiles.mem_full.function === "RevOps" && st.profiles.mem_full.headline === "Fractional RevOps leader for growing teams" && st.rnlink!.mem_full.kept?.rate === "$150 an hour" && u1.j.used!.rate === "$150 an hour");
check("use: the name, location and photo are never taken", !/Someone Else|Somewhere/.test(JSON.stringify([st.profiles.mem_full, st.rnlink!.mem_full])));
check("use: the hidden company, reviews, samples and availability are nowhere", !/nobody may name|average|example\.com\/sample|vailab|available_now/.test(JSON.stringify(st.rnlink!.mem_full)));
check("use: the badge, level and score, on their card as others see it, a new member not yet asked about the directory included", JSON.stringify(u1.j.used!.badge) === JSON.stringify({ level: "Elite", score: 85 }) && /"rnBadge":\{"level":"Elite","score":85\}/.test(await cardAll("viewer")));
await finish("full", { industries: ["SaaS"], employees: ["51\u2013200"], revenue: [], countries: [] });
const res = await route("full", "POST", { op: "results", who: "mem_full" });
const cases = await E.listCases("mem_full");
check("results: each engagement's, as the member's own drafts", res.j.results === 3 && cases.length === 2 && cases.some((c) => /90 to 60 days/.test(JSON.stringify(c))) && cases.every((c) => !(c as { ready?: boolean }).ready), { r: res.j, cases });
check("results: again changes nothing", (await route("full", "POST", { op: "results", who: "mem_full" })).j.results === 3 && (await E.listCases("mem_full")).length === 2);
check("results: never on their card or in another member's view", !/90 to 60|forecast/.test(JSON.stringify(await fr.fractionalsView("tok-mem_viewer"))) && !/90 to 60|forecast/.test(JSON.stringify(await t.buildView("tok-mem_viewer"))));

const before = (await mySeats("seats")).length;
await route("seats", "GET");
const us = await route("seats", "POST", { op: "use" });
const sp = (await t.loadState()).profiles.mem_seats;
check("already has seats: the one they have is never added twice", before === 1 && us.j.used!.ids.length === 2 && (await mySeats("seats")).filter((e) => e.co === "Kitebright").length === 1, { before, us: us.j, now: await mySeats("seats") });
check("already has seats: their own function and line stay", sp.function === "Sales" && sp.headline === "My own line" && us.j.used!.line === false && us.j.used!.fn === "Sales");
const fs = await t.loadState();
const engN = fs.engagements.length;
const asked = ((await meOf("found")).foundSeats ?? []).length;
await route("found", "GET");
const uf = await route("found", "POST", { op: "use" });
check("a seat Merlin found under their name is claimed, never a second one beside it", asked === 1 && uf.j.used!.ids.length === 1 && (await mySeats("found")).length === 1 && (await t.loadState()).engagements.length === engN && !((await meOf("found")).foundSeats ?? []).length, { asked, uf: uf.j, mine: await mySeats("found") });
{
  // Claimed from an email, an admin still checking it, then Use my profile naming the same client with other months: one seat, before and after the yes.
  const n0 = (await t.loadState()).engagements.length;
  const g1 = await route("claim", "GET");
  const u = await route("claim", "POST", { op: "use" });
  const s1 = await t.loadState();
  check("a claimed seat still being checked: the same client from Revenue Nomad adds none beside it", g1.j.rnlink?.status === "found" && u.status === 200 && u.j.used!.ids.length === 0 && s1.engagements.length === n0 && (await mySeats("claim")).length === 0 && s1.names!.claims.some((c) => c.memberId === "mem_claim" && c.status === "pending"), { u: u.j, mine: await mySeats("claim") });
  const idx = t.tableInternals;
  await t.tableInternals.mutate((d) => {
    const c = d.names!.claims.find((x) => x.memberId === "mem_claim")!;
    c.status = "approved";
    d.values["e_cleo.operator"] = { value: "Cleo Claims", by: "mem_claim", memberId: "mem_claim", at: ago(0), status: "live" } as never;
  });
  idx.memberIndexReset();
  const again = await route("claim", "POST", { op: "use" });
  check("a claimed seat, once an admin agrees: one seat, however often they tap", (await mySeats("claim")).length === 1 && again.j.used!.ids.length === 0, { mine: await mySeats("claim"), again: again.j });
}
{
  const one = { roleCategory: null, headline: null, industries: [], rate: null, reputation: null, profileUrl: null, engagements: [{ company: "Kitebright, Inc.", role: "Head of RevOps", start: "2024-06", end: null, current: true, anon: false }] };
  const have = { fn: null, industries: [], headline: null, rate: null, badge: null };
  const at = (claimed?: true) => M.planReview(one, [{ company: "Kitebright", start: "2021-01", end: "2021-06", ...(claimed ? { claimed } : {}) }], have, "2026-12").seats[0].dupe;
  check("a claimed seat matches by the client alone; any other seat still needs the months", at(true) === true && at() === false);
}
const up = await route("part", "POST", { op: "use" });
check("partly empty: its client added, nothing made up (no function, rate, badge or ideal client)", up.j.used!.ids.length === 1 && up.j.used!.fn === null && up.j.used!.rate === null && up.j.used!.badge === null && !M.rnIcpAny(up.j.used!.icp), up.j);
check("none, an error or no answer: Use my profile adds nothing", (await route("none", "POST", { op: "use" })).status !== 200 && (await route("down", "POST", { op: "use" })).status !== 200);

/* ---------- 5. the badge ---------- */
say("\n5. The badge on the card");
check("linked earlier: the card they were told was private stays as it was", !/rnBadge/.test(await cardOf("viewer", "Ed Early")));
const early = await route("early", "GET");
check("linked earlier: the switch is there, off", early.j.rnlink?.linked === true && early.j.rnlink.cardBadge === false && early.j.rnlink.seal?.score === 85, early.j);
{
  const was = JSON.parse(readFileSync(path.join(dir, "intel.json.start"), "utf8")).rnlink.mem_early;
  const now = (await t.loadState()).rnlink!.mem_early;
  check("clean-up: an availability kept before is off the link, said once as a count alone", !/vailab/.test(early.text + JSON.stringify(now)) && said.filter((l) => /availab/i.test(l)).join() === "Took the availability off 1 Revenue Nomad link." && (await t.loadState()).flags.rnAvailability === true, said.filter((l) => /availab/i.test(l)));
  const links = { a: structuredClone(was), b: { at: "x", found: false }, c: { ...structuredClone(was), kept: { rate: "$1 an hour" } } };
  const less = structuredClone(links) as typeof links;
  for (const r of Object.values(less) as { kept?: Record<string, unknown>; data?: Record<string, unknown> }[]) (delete r.kept?.availability, delete r.data?.availability);
  const n = CL.dropAvailability(links as never);
  check("clean-up: that field alone goes, everything else on every link stays, and a second run finds none", n === 2 && JSON.stringify(links) === JSON.stringify(less) && CL.dropAvailability(links as never) === 0 && CL.dropAvailability(undefined) === 0, links);
}
const onB = await route("early", "POST", { op: "badge", on: true, who: "mem_early" });
check("Settings: on puts it on their card, as others see it, and never the profile link", onB.j.rnlink?.cardBadge === true && /"rnBadge":\{"level":"Elite","score":85\}/.test(await cardOf("viewer", "Ed Early")) && !/operators\/made-up/.test(await cardOf("viewer", "Ed Early")), onB.j);
await route("early", "POST", { op: "badge", on: false });
check("Settings: off takes it down", !/rnBadge/.test(await cardOf("viewer", "Ed Early")));
answers["seats@example.com"] = answers["full@example.com"];
await t.tableInternals.mutate((d) => void delete d.rnlink!.mem_seats.cardBadge);
const ub = await route("seats", "POST", { op: "use" });
check("Use my profile: said, and on the card", ub.j.used!.badge?.level === "Elite" && /"rnBadge":\{"level":"Elite","score":85\}/.test(await cardOf("viewer", "Sol Seats")), ub.j);
await route("seats", "POST", { op: "badge", on: false });
check("turned off stays off, even after the tap again", (await route("seats", "POST", { op: "use" })).j.used!.badge === null && !/rnBadge/.test(await cardOf("viewer", "Sol Seats")));
await route("seats", "POST", { op: "badge", on: true });
answers["seats@example.com"] = () => ({ status: 200, body: JSON.stringify(op({ reputation_index: { score: 71, badge: "Trusted" } }, FULL)) });
await L.rnLinkFor("tok-mem_seats", { nowMs: Date.now() + 8 * DAY });
check("a badge others see follows what Revenue Nomad says now", /"rnBadge":\{"level":"Trusted","score":71\}/.test(await cardOf("viewer", "Sol Seats")));
answers["seats@example.com"] = () => ({ status: 404, body: '{"message":"not found"}' });
await L.rnLinkFor("tok-mem_seats", { nowMs: Date.now() + 16 * DAY });
check("a profile no longer on Revenue Nomad shows no badge", !/rnBadge/.test(await cardOf("viewer", "Sol Seats")));
check("a member who never linked can't switch one on", (await route("viewer", "POST", { op: "badge", on: true })).status !== 200);

/* ---------- 6. two members in one browser ---------- */
say("\n6. Two members in one browser");
const n6 = (await mySeats("viewer")).length;
const wrong = await route("viewer", "POST", { op: "use", who: "mem_full" });
check("a page left open as someone else writes nothing", wrong.status === 409 && (await mySeats("viewer")).length === n6 && !!wrong.j.error, wrong);
check("each answer says whose it is, and the page drops another's", (await route("viewer", "GET")).j.rnlink?.who === "mem_viewer" && /j\.rnlink\.who === who/.test(src("app/post/rnlink/RnLink.tsx")) && /useRnLink\(!!me\.rnLink, me\.id\)/.test(src("app/onboard/AutoSetup.tsx")));
check("set-up's own kept place is read for the same member only", /readKept\(me\.id\)/.test(src("app/onboard/AutoSetup.tsx")));

/* ---------- privacy ---------- */
say("\n7. Privacy");
check("rate: never in another member's view or on a card", !/\$150/.test(JSON.stringify([await t.buildView("tok-mem_viewer"), await fr.fractionalsView("tok-mem_viewer")])));
check("logs: the outcome only", logged.filter((l) => /rnlink/i.test(l) && !/^slow request GET \/api\/rnlink \d+ms 200$/.test(l)).every((l) => /^rnlink outcome=(found|none|error|limited)$/.test(l)) && !logged.some((l) => l.includes(KEY) || /@example\.com|Lumen|Northwind/.test(l)), logged.filter((l) => /@example|Lumen/.test(l)).slice(0, 4));
check("network: nothing but the mock, and only the members' own emails", strays.length === 0 && hits.every((e) => members.some((m) => m.email === e)), strays);
check("the page imports no server code", !/lib\/rnlink\/(client|index)|@\/lib\/rnlink"/.test(["app/onboard/RnOne.tsx", "app/post/rnlink/RnBadge.tsx", "app/onboard/AutoSetup.tsx", "app/post/rnlink/RnLink.tsx"].map(src).join("\n")));

mock.close();
say(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
