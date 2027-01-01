/**
 * The Revenue Nomad link (lib/rnlink, app/api/rnlink, app/post/rnlink), in process, against a local mock of the Operator
 * Lookup API with made-up operators only (every name, company and address here is invented).
 *
 *  1. The rules, pure: the answer read with null fields and empty arrays, an anonymous engagement skipped, a seat the
 *     member has (same company, overlapping months) never twice, role category to function, the card's words, the base
 *     URL that can't send the key elsewhere, the limiter (60 a minute, 10,000 a UTC day) and Retry-After.
 *  2. Off (RN_PLATFORM unset, or no key): nothing on Me, { on: false } from the route, nothing in my_account, no request.
 *  3. On: found (the key in X-API-Key, the member's own email only), the same email in uppercase, 404, 401, 429 with
 *     Retry-After, 503, null reputation; the 7-day cache (not found too), Check again once a day, errors never stored.
 *  4. Nothing saved without the member's tap: a lookup changes no seat or profile; Add to Merlin adds only the rows
 *     sent, by the same Add as every seat (a company new to Merlin added), never a seat twice, and again adds nothing.
 *  5. Privacy: the badge only on the member's own answers (never another member's view, a card or their my_account),
 *     the admin portal's counts only, logs only "rnlink outcome=...", the key never in the browser's code or an answer.
 *
 *   npx tsx scripts/test-rnlink.mts
 */
import { growJoined } from "./policyOn.mts";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/* Logs: every line kept, to check nothing but the outcome is ever written. */
const logged: string[] = [];
for (const k of ["log", "info", "warn", "error"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    if (!/^(PASS|FAIL) |^\n?\d\. |^\d+ passed/.test(line)) logged.push(line);
    orig(...a);
  };
}

const KEY = "0123456789abcdef".repeat(4); // made up
/* ---------- 1. the rules, pure ---------- */
console.log("\n1. The rules");
const M = await import("../lib/rnlink/model.ts");
const C = await import("../lib/rnlink/client.ts");

const OP_DATA = {
  found: true,
  profile: {
    name: "Olive Operator",
    role_category: "revenue_operations",
    headline: "Fractional RevOps leader for growing software teams",
    location: { label: "Somewhere, US", city: null, state_region: null, country: null },
    industries: [{ name: "SaaS", slug: "saas" }, { name: "Not An Industry Anywhere", slug: "x" }],
    revenue_size_ranges: [],
    employee_count_ranges: [],
    go_to_market_types: [],
    fit_tags: [{ name: "Revenue Operations", slug: "revenue-operations", tier: "verified" }],
    hourly_rate: { amount: 150, currency: "USD" },
    availability: { status: "available_now", available_from: null, hours_per_week: 20 },
    reputation_index: { score: 85, badge: "Elite", version: "reputation-v4" },
    profile_url: "https://revenuenomad.com/operators/olive-operator-made-up",
  },
  engagements: [
    { company: "Kitebright", role: "Fractional Head of RevOps", start_date: "2025-01-01", end_date: null, is_current: true, results: [], work_samples: [] },
    { company: "Lumen Harbor Made Up", role: "Fractional RevOps Lead", start_date: "2024-02-01", end_date: null, is_current: true, results: ["x"], work_samples: [{ title: "t", type: "document", description: null, url: null }] },
    { company: "Northwind Pilot Made Up", role: "Head of Revenue Operations", start_date: "2022-03-01", end_date: "2023-05-31", is_current: false, results: [], work_samples: [] },
    { company: null, role: "Fractional Revenue Advisor", start_date: "2021-01-01", end_date: "2021-12-31", is_current: false, results: [], work_samples: [] },
  ],
  review_summary: { count: 3, average_rating: 4.5, would_hire_again_percentage: null },
  portfolio: [{ id: "p1", title: "Made up", type: "link", description: "d", url: "https://example.com/x" }],
};
const read = M.readLookup(OP_DATA)!;
check("read: a found operator, only what the review uses (no name, location, fit tags, results, samples, portfolio or reviews)", !!read && !/Olive|Somewhere|fit|results|portfolio|average_rating/.test(JSON.stringify(read)), read);
check("read: months from dates, current, an anonymous company withheld", read.engagements[0].start === "2025-01" && read.engagements[0].current && read.engagements[2].end === "2023-05" && read.engagements[3].anon && read.engagements[3].company === null);
check("read: rate, availability, reputation and the profile link", read.rate?.amount === 150 && read.availability?.hours === 20 && read.reputation?.badge === "Elite" && read.profileUrl === "https://revenuenomad.com/operators/olive-operator-made-up");
check("read: null fields and empty arrays are fine", !!M.readLookup({ found: true, profile: { role_category: null, headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: { score: null, badge: null, version: "reputation-v4" }, profile_url: null }, engagements: [], review_summary: null }));
check("read: a null score means no badge (never derived)", M.readLookup({ found: true, profile: { reputation_index: { score: null, badge: "Elite" } }, engagements: [] })!.reputation === null);
check("read: not found, or not an object, is nothing", M.readLookup({ message: "not found" }) === null && M.readLookup(null) === null && M.readLookup("x") === null);
check("read: a profile link elsewhere is never kept", M.readLookup({ found: true, profile: { profile_url: "https://evil.example/x" }, engagements: [] })!.profileUrl === null);
check("read: a placeholder company is anonymous", ["Confidential", "Anonymous company", "Undisclosed client", ""].every((c) => M.readLookup({ found: true, profile: {}, engagements: [{ company: c, role: "x", start_date: "2020-01-01" }] })!.engagements[0].anon));
check("function: revenue_operations is RevOps, sure", JSON.stringify(M.fnOfCategory("revenue_operations")) === JSON.stringify({ fn: "RevOps", sure: true }));
check("function: an unknown category is read like a title, never sure", M.fnOfCategory("chief_marketing")?.sure === false && M.fnOfCategory("zzz") === null);
const NM = new Date(NOW).toISOString().slice(0, 7);
const plan = M.planReview(read, [{ company: "Kitebright Inc.", start: "2024-06", end: null }], { fn: null, industries: [], headline: null }, NM);
check("review: a seat they have (same company, overlapping months) is a dupe, shown and off", plan.seats[0].dupe && !plan.seats[0].on);
check("review: the others are on, with the function from the title", plan.seats[1].on && plan.seats[1].fn === "RevOps" && plan.seats[2].on && plan.seats[2].end === "2023-05");
check("review: the anonymous engagement is skipped and counted", plan.seats.length === 3 && plan.skipped === 1 && M.skippedLine(plan.skipped) === "Skipped 1 engagement with a hidden company.");
check("review: function, industries (mapped, an unknown dropped), rate, availability, line and badge", JSON.stringify(plan.facts.map((f) => [f.key, f.on])) === JSON.stringify([["fn", true], ["industries", true], ["rate", true], ["availability", true], ["headline", true], ["badge", true]]) && plan.industries.join() === "SaaS", plan.facts);
const amb = M.planReview(read, [], { fn: "Sales", industries: ["SaaS"], headline: "My own line" }, NM);
check("review: ambiguous rows start off (a function or line that would replace theirs)", amb.facts.find((f) => f.key === "fn")?.on === false && amb.facts.find((f) => f.key === "headline")?.on === false && !amb.facts.some((f) => f.key === "industries"));
check("review: the same company at months that don't overlap is not a dupe", !M.planReview(read, [{ company: "Northwind Pilot Made Up", start: "2019-01", end: "2020-01" }], { fn: null, industries: [], headline: null }, NM).seats[2].dupe);
check("card line: names the count, never the badge", M.readyLine(plan) === "2 past engagements are ready to add." && M.readyLine({ ...plan, seats: [...plan.seats, plan.seats[1], plan.seats[2]] }) === "4 past engagements are ready to add." && !/badge|Elite/.test(M.readyLine(plan)));
check("card words: 12 words or fewer, buttons 2 to 4 words, no em dash", [M.RN_WORDS.headline, M.RN_WORDS.linked, M.readyLine(plan), M.RN_WORDS.checked, M.RN_WORDS.nothing].every((w) => w.split(/\s+/).length <= 12 && !w.includes("\u2014")) && [M.RN_WORDS.add, M.RN_WORDS.later, M.RN_WORDS.check, M.RN_WORDS.save].every((b) => { const n = b.split(/\s+/).length; return n >= 2 && n <= 4; }));
check("card words: never open with a bare It or This, no AI words", Object.values(M.RN_WORDS).every((w) => !/^(It|This)\b/.test(w) && !/\bAI\b/.test(w)));
// Owner, 2026-12-19: set-up has no separate card. Its "Use your Revenue Nomad profile" tile opens the review once found.
{
  const found = { on: true, status: "found" as const, review: plan };
  check("set-up tile: found with something to review opens the sheet (rnFound)", M.rnFound(found) && !M.rnFound({ ...found, linked: true }) && !M.rnFound({ ...found, review: null }) && !M.rnFound({ ...found, on: false }) && !M.rnFound({ on: true, status: "none" }) && !M.rnFound(null));
  check("set-up tile: its line names the subject, 12 words or fewer, no em dash", M.RN_FOUND_LINE === "Merlin found your profile. Check it and add it." && M.RN_FOUND_LINE.split(/\s+/).length <= 12 && !M.RN_FOUND_LINE.includes("\u2014"));
  const as = src("app/onboard/AutoSetup.tsx").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  check("set-up: no separate Revenue Nomad card above the tiles", !/<RnLinkCard\b/.test(as) && !/RnLinkCard/.test(as));
  check("set-up: the Revenue Nomad tile opens the review sheet when found, and otherwise asks for the link as before", /w === "rn" && rnHere \? \(setWay\(null\), setRnSaid\(null\), setRnOpen\(true\)\)/.test(as) && /rnHere \? RN_FOUND_LINE : me\.rnPaste \? "[^"]+" : "Paste your Revenue Nomad profile link\. Merlin matches your seats\."/.test(as) && /<RnSheet\b/.test(as) && /useRnLink\(!!me\.rnLink\)/.test(as));
  check("set-up: the four tiles stay one size (the found tile is the same button, no panel under it)", (as.match(/className=\{`as-way\$\{way === w \? " on" : ""\}`\}/g) ?? []).length === 1 && !/as-way-rn-found/.test(as));
  const link = src("app/post/rnlink/RnLink.tsx");
  const opens = link.match(/<RnReview\b[\s\S]*?\/>/g) ?? [];
  check("every review that can add seats has the hide box, saved first (set-up's and Settings')", opens.length === 2 && opens.every((x) => /\shide=\{/.test(x) && /\sbeforeClaim=\{/.test(x)), opens);
  check("Settings, Your profile keeps its card", /<RnLinkCard[^>]*where="settings"/.test(src("app/post/settings/SettingsPage.tsx")));
}
check("base: the API by default; a local mock or another revenuenomad.com host only", C.rnBase({}) === "https://api.revenuenomad.com" && C.rnBase({ RN_PLATFORM_BASE: "http://127.0.0.1:9" }) === "http://127.0.0.1:9" && C.rnBase({ RN_PLATFORM_BASE: "https://evil.example" }) === "https://api.revenuenomad.com" && C.rnBase({ RN_PLATFORM_BASE: "http://10.0.0.1" }) === "https://api.revenuenomad.com");
check("on: the flag and the key, both", !C.rnLinkOn({}) && !C.rnLinkOn({ RN_PLATFORM: "1" }) && !C.rnLinkOn({ REVENUE_NOMAD_API_KEY: KEY }) && C.rnLinkOn({ RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: KEY }));
// The limiter, by the clock.
C.resetLimits();
const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
let took = 0;
for (let i = 0; i < 70; i++) if (C.takeSlot(T0 + i)) took++;
check("limiter: 60 a minute", took === 60);
check("limiter: the next minute opens again", C.takeSlot(T0 + 61_000));
C.resetLimits();
let day = 0;
for (let i = 0; i < 10_050; i++) if (C.takeSlot(T0 + i * 1_001)) day++;
check("limiter: 10,000 a UTC day", day === 10_000, day);
check("limiter: a new UTC day starts over", C.takeSlot(Date.UTC(2026, 11, 19, 0, 0, 1)));
C.resetLimits();
check("Retry-After: seconds, a date, or a minute when missing", C.retryAfterMs("2", 0) === 2000 && C.retryAfterMs(new Date(T0 + 5000).toUTCString(), T0) === 5000 && C.retryAfterMs(null) === 60_000);

/* ---------- the made-up world ---------- */
/** Addresses of connected Google accounts: Revenue Nomad knows them, and Merlin must never ask with them. */
const SECOND = ["gia.second@gmail.example", "lin.second@gmail.example", "kit.second@gmail.example", "dov.second@gmail.example"];
const hits: { email: string; key: string; path: string }[] = [];
const mock = createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const email = (u.searchParams.get("email") ?? "").toLowerCase();
  hits.push({ email, key: String(req.headers["x-api-key"] ?? ""), path: u.pathname });
  if (u.pathname !== "/api/v1/integrations/operators/lookup") return void res.writeHead(404).end();
  if (req.headers["x-api-key"] !== KEY) return void res.writeHead(401, { "content-type": "application/json" }).end('{"message":"unauthorized"}');
  const json = (status: number, body: unknown, h: Record<string, string> = {}) => void res.writeHead(status, { "content-type": "application/json", ...h }).end(JSON.stringify(body));
  if (email === "olive.op@example.com" || email === "bev.before@example.com" || email === "cleo@example.com" || SECOND.includes(email)) return json(200, OP_DATA);
  if (email === "upper.case@example.com")
    return json(200, { found: true, profile: { role_category: "sales", headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: { score: null, badge: null, version: "reputation-v4" }, profile_url: null }, engagements: [{ company: "Quarry Lane Made Up", role: "Fractional Sales Lead", start_date: "2023-01-01", end_date: null, is_current: true }], review_summary: null });
  if (email === "bad.key@example.com") return json(401, { message: "unauthorized" });
  if (email === "busy@example.com") return json(429, { message: "slow down" }, { "Retry-After": "2" });
  if (email === "down@example.com") return json(503, { message: "unavailable" });
  return json(404, { message: "not found" });
});
await new Promise<void>((r) => mock.listen(0, "127.0.0.1", () => r()));
const PORT = (mock.address() as AddressInfo).port;

const dir = mkdtempSync(path.join(tmpdir(), "rn-rnlink-"));
const Mem = (id: string, name: string, email: string) => ({ id, name, email, title: "Fractional leader", token: `tok-${id}`, at: ago(60 * DAY) });
const members = [
  Mem("mem_op", "Olive Operator", "Olive.Op@example.com"),
  Mem("mem_up", "Una Upper", "UPPER.CASE@EXAMPLE.COM"),
  Mem("mem_none", "Nia None", "nobody.here@example.com"),
  Mem("mem_bad", "Bo Bad", "bad.key@example.com"),
  Mem("mem_busy", "Bea Busy", "busy@example.com"),
  Mem("mem_down", "Dee Down", "down@example.com"),
  Mem("mem_view", "Vic Viewer", "vic.viewer@example.com"),
  Mem("mem_gia", "Gia Google", "gia@example.com"),
  Mem("mem_lin", "Lin Linked", "lin@example.com"),
  Mem("mem_kit", "Kit Kept", "kit@example.com"),
  Mem("mem_dov", "Dov Dismissed", "dov@example.com"),
  Mem("mem_clm", "Cleo Claims", "cleo@example.com"),
  Mem("mem_ada", "Ada Admin", "ada.admin@example.com"),
  Mem("mem_before", "Bev Before", "bev.before@example.com"),
];
const EMAILS = members.map((m) => m.email.toLowerCase());
const seed = {
  builtAt: ago(30 * DAY),
  // On the seed's member list, all at example.com: a made-up seed, so the admin portal counts them (lib/testRecords.ts).
  members,
  companies: [{ id: "c_kite", fields: { name: "Kitebright", website: "kitebright.example", industry: "SaaS", employees: "51–200", hq: "Denver, CO" } }],
  engagements: [{ id: "e_op", companyId: "c_kite", verified: false, fields: { source: "Member success story", operator: "Olive Operator", role: "Fractional Head of RevOps", function: "RevOps", type: "Fractional", start: "2024-06", status: "Active", end: "Ongoing" } },
    // Cleo said this one is theirs, with another name on it: an admin checks. Its months are the scan's own guess.
    { id: "e_clm", companyId: "c_kite", verified: false, holderFrom: "public profile", holderKey: "p_e_clm", fields: { source: "Seat scan", operator: "C. Claimsmade", role: "RevOps consultant", function: "RevOps", type: "Fractional", start: "2021-01", status: "Ended", end: "2021-06" } }],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// Kept before Merlin asked with the sign-in email alone: found, whichever address found it. Lin linked theirs; Kit and Dov did not.
const OLD = M.readLookup(OP_DATA)!;
const old = (more: object) => ({ at: ago(DAY), found: true, data: OLD, ...more });
const LINKS = {
  mem_lin: old({ imported: { at: ago(2 * DAY), seats: 1, facts: 2 }, kept: { rate: "$150 an hour", badge: "Elite", score: 85, url: null } }),
  mem_kit: old({}),
  mem_dov: old({ dismissed: ago(DAY / 2) }),
};
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ grow: growJoined(seed.members.filter((m) => m.id !== "mem_before").map((m) => m.id)),
    members: [],
    ledger: [],
    values: {},
    unlocks: {},
    network: Object.fromEntries(SECOND.map((email) => [`mem_${email.slice(0, 3)}`, { google: { email, status: "ok" } }])),
    rnlink: LINKS,
    names: { claims: [{ memberId: "mem_clm", engagementId: "e_clm", at: ago(DAY / 2), status: "pending" }] },
    seen: Object.fromEntries(members.map((m) => [m.id, ago(DAY)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true, fractionals: true }])),
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ID_SECRET: "rnlink-id-secret-made-up",
});
for (const k of ["RN_PLATFORM", "REVENUE_NOMAD_API_KEY", "RN_PLATFORM_BASE", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_KEEPSAKES", "RN_REPUTATION_SYNC"]) delete process.env[k];
const realFetch = globalThis.fetch;
const strays: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(`http://127.0.0.1:${PORT}/`)) return realFetch(input, init);
  strays.push(url.split("?")[0]);
  return new Response("refused by the rnlink suite", { status: 599 });
}) as typeof fetch;

const t = await import("../lib/table.ts");
const L = await import("../lib/rnlink/index.ts");
const tools = await import("../lib/mcp/tools.ts");
const P = await import("../lib/adminPortal.ts");
const fr = await import("../lib/fractionals.ts");
const { NextRequest } = await import("next/server");
const R = await import("../app/api/rnlink/route.ts");
const route = async (id: string, method: "GET" | "POST", body?: unknown) => {
  const req = new NextRequest("https://post.example.com/api/rnlink", { method, headers: { "content-type": "application/json", origin: "https://post.example.com", cookie: `rn_table=tok-${id}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const res = await ((method === "GET" ? R.GET : R.POST) as (r: unknown, c: unknown) => Promise<Response>)(req, undefined);
  const text = await res.text();
  return { status: res.status, text, j: (JSON.parse(text || "{}") ?? {}) as { rnlink?: import("../lib/rnlink/model.ts").RnLinkWire; message?: string; error?: string } };
};
const meOf = async (id: string) => (await t.buildView(`tok-${id}`)).me as unknown as Record<string, unknown>;
const memberOf = (id: string) => ({ ...members.find((m) => m.id === id)! });
const account = async (id: string) => (await tools.myAccount({ member: memberOf(id) as never, origin: "https://post.example.com" })) as Record<string, unknown>;
const engsOf = async (id: string) => (await t.loadState()).engagements.filter((e) => e.by === id).length;

/* ---------- 2. off ---------- */
console.log("\n2. Off");
check("off: rnLinkOn() is false with RN_PLATFORM unset", !L.rnLinkOn());
check("off: Me says nothing", !("rnLink" in (await meOf("mem_op"))));
const offGet = await route("mem_op", "GET");
check("off: the route answers { on: false }", offGet.status === 200 && offGet.j.rnlink?.on === false, offGet);
check("off: Add and Check again do nothing", (await route("mem_op", "POST", { op: "add", seats: ["e1"], facts: [] })).j.rnlink?.on === false && (await route("mem_op", "POST", { op: "check" })).j.rnlink?.on === false);
check("off: my_account has no revenueNomad", !("revenueNomad" in (await account("mem_op"))));
process.env.RN_PLATFORM = "1";
check("off: the flag without the key is still off", !L.rnLinkOn() && (await route("mem_op", "GET")).j.rnlink?.on === false);
check("off: no network call at all", hits.length === 0 && strays.length === 0, { hits, strays });
check("off: nothing stored", Object.keys((await t.loadState()).rnlink ?? {}).every((id) => id in LINKS));
check("off: signed out is refused", (await (async () => { const req = new NextRequest("https://post.example.com/api/rnlink"); return (await (R.GET as (r: unknown, c: unknown) => Promise<Response>)(req, undefined)).status; })()) === 401);

/* ---------- 3. on ---------- */
console.log("\n3. On");
Object.assign(process.env, { REVENUE_NOMAD_API_KEY: KEY, RN_PLATFORM_BASE: `http://127.0.0.1:${PORT}` });
C.resetLimits();
check("on: Me says the link is on", (await meOf("mem_op")).rnLink === true);
const engBefore = await engsOf("mem_op");
const profBefore = JSON.stringify((await t.loadState()).profiles.mem_op);
const g1 = await route("mem_op", "GET");
check("found: the member's own email, lower case, with the key in X-API-Key", hits.length === 1 && hits[0].email === "olive.op@example.com" && hits[0].key === KEY, hits);
check("found: the review (2 new seats, the dupe shown, 1 skipped)", g1.j.rnlink?.status === "found" && g1.j.rnlink.review?.seats.filter((s) => !s.dupe).length === 2 && g1.j.rnlink.review.seats.filter((s) => s.dupe).length === 1 && g1.j.rnlink.review.skipped === 1, g1.j);
check("found: not linked yet, no badge on the wire until they add it", g1.j.rnlink?.linked === false && !g1.j.rnlink.badge);
check("found: the answer never carries the key or an email", !g1.text.includes(KEY) && !/@/.test(g1.text));
check("nothing saved on a lookup: no seat, no profile change", (await engsOf("mem_op")) === engBefore && JSON.stringify((await t.loadState()).profiles.mem_op) === profBefore);
const rec = (await t.loadState()).rnlink?.mem_op;
check("kept: found, with the date, nothing it doesn't use", !!rec?.found && !!rec.at && !/Olive Operator|Somewhere|portfolio/.test(JSON.stringify(rec)), rec);
await route("mem_op", "GET");
check("cache: a second look asks nothing", hits.length === 1);
check("cache: kept 7 days", (await L.rnLinkFor("tok-mem_op", { nowMs: NOW + 6 * DAY }))?.status === "found" && hits.length === 1);
await L.rnLinkFor("tok-mem_op", { nowMs: NOW + 8 * DAY });
check("cache: asked again after 7 days", hits.length === 2);

const up = await route("mem_up", "GET");
check("uppercase: the same email in any case is looked up and found", hits.at(-1)?.email === "upper.case@example.com" && up.j.rnlink?.status === "found", hits.at(-1));
check("null reputation: no badge row, no badge in the line", !up.j.rnlink?.review?.facts.some((f) => f.key === "badge") && up.j.rnlink?.review?.badge === null && M.readyLine(up.j.rnlink!.review!) === "1 past engagement is ready to add.");

const n0 = hits.length;
const none = await route("mem_none", "GET");
check("404: not an operator, kept as none", none.j.rnlink?.status === "none" && (await t.loadState()).rnlink?.mem_none?.found === false && hits.length === n0 + 1);
await route("mem_none", "GET");
check("404: not found is cached too", hits.length === n0 + 1);

const bad = await route("mem_bad", "GET");
check("401: unavailable, nothing shown, nothing kept", bad.status === 200 && bad.j.rnlink?.status === "later" && !(await t.loadState()).rnlink?.mem_bad && !/401|unauthor/i.test(bad.text), bad);
const nBad = hits.length;
await route("mem_bad", "GET");
check("401: not asked again for a while", hits.length === nBad);
const down = await route("mem_down", "GET");
check("503: unavailable, nothing shown, nothing kept", down.j.rnlink?.status === "later" && !(await t.loadState()).rnlink?.mem_down && !/503|unavailable/i.test(down.text));

const busy = await route("mem_busy", "GET");
check("429: limited, nothing kept", busy.j.rnlink?.status === "later" && !(await t.loadState()).rnlink?.mem_busy);
const nBusy = hits.length;
L.resetRetries();
await route("mem_view", "GET");
check("429: Retry-After pauses every lookup (no request during it)", hits.length === nBusy && C.limiterState().pausedUntil > Date.now());
await new Promise((r) => setTimeout(r, 2100));
L.resetRetries();
const view = await route("mem_view", "GET");
check("429: after Retry-After, lookups go again", hits.length === nBusy + 1 && view.j.rnlink?.status === "none");

// One address, the sign-in email: a connected Google account's address never leaves, and what it may have found is not kept.
{
  const s1 = await t.loadState();
  const { mine: held, ...lin } = s1.rnlink!.mem_lin;
  check("sign-in email only: old answers nobody linked are dropped, a Not now stays, a link stays whole", !s1.rnlink!.mem_kit && JSON.stringify(s1.rnlink!.mem_dov) === JSON.stringify({ at: "", found: false, dismissed: LINKS.mem_dov.dismissed }) && held === true && JSON.stringify(lin) === JSON.stringify(LINKS.mem_lin), s1.rnlink);
  check("sign-in email only: the clean-up runs once", s1.flags.rnSignIn === true);
  const n1 = hits.length;
  const google = (id: string) => (s1.network?.[id] as { google?: { email?: string } } | undefined)?.google?.email;
  const gia = await route("mem_gia", "GET");
  const kit = await route("mem_kit", "GET");
  const dov = await route("mem_dov", "GET");
  check("sign-in email only: asked with it once each, though Google is connected and its address has a profile", SECOND.includes(google("mem_gia") ?? "") && hits.slice(n1).map((h) => h.email).join() === "gia@example.com,kit@example.com,dov@example.com" && [gia, kit, dov].every((x) => x.j.rnlink?.status === "none"), hits.slice(n1));
  check("sign-in email only: Not now is still kept", !!(await t.loadState()).rnlink!.mem_dov.dismissed);
  const lin2 = await L.rnLinkFor("tok-mem_lin", { nowMs: NOW + 8 * DAY });
  const after = (await t.loadState()).rnlink!.mem_lin;
  check("sign-in email only: a link the member made stays as it is when that email has no profile", hits.at(-1)?.email === "lin@example.com" && lin2?.status === "found" && lin2.linked === true && lin2.badge?.badge === "Elite" && JSON.stringify({ ...after, at: "" }) === JSON.stringify({ ...LINKS.mem_lin, mine: true, at: "" }), { lin2, after });
  await L.rnLinkFor("tok-mem_lin", { again: true, nowMs: NOW + 8 * DAY });
}

// A member who joined before Privacy 1.8 (lib/policy/agree.ts covered): 1.7 says nothing of a lookup, so none happens until their own tap.
{
  const n = hits.length;
  const first = await route("mem_before", "GET");
  await L.rnLinkFor("tok-mem_before", { nowMs: NOW + 30 * DAY });
  check("joined before 1.8: no lookup on a visit, today or later, and nothing kept", hits.length === n && first.j.rnlink?.status === "ask" && first.j.rnlink.canCheck === true && !(await t.loadState()).rnlink?.mem_before, first.j);
  const tap = await route("mem_before", "POST", { op: "check" });
  check("their tap on Find my profile: one lookup, with the sign-in email, ready to review", hits.length === n + 1 && hits.at(-1)?.email === "bev.before@example.com" && tap.j.rnlink?.status === "found" && !!tap.j.rnlink.review, tap.j);
  await L.rnLinkFor("tok-mem_before", { nowMs: NOW + 8 * DAY });
  check("and never again by itself, a week on", hits.length === n + 1);
  const card = src("app/post/rnlink/RnLink.tsx");
  check("the button sits in Settings, and says what is sent beside it", /const ask = where === "settings" && \(w\?\.status === "ask"/.test(card) && /RN_WORDS\.findLine/.test(card) && M.RN_WORDS.find === "Find my profile" && M.RN_WORDS.findLine === "Merlin looks it up with the email you sign in with.");
}

// Check again, once a day.
const nC = hits.length;
const c1 = await route("mem_none", "POST", { op: "check" });
check("Check again: asks once more", hits.length === nC + 1 && c1.j.rnlink?.canCheck === false);
await route("mem_none", "POST", { op: "check" });
check("Check again: at most once a day", hits.length === nC + 1);
check("Check again: open again the next day", (await L.rnLinkFor("tok-mem_none", { nowMs: Date.now() + DAY + 1000 }))?.canCheck === true);

/* ---------- 4. Add to Merlin ---------- */
console.log("\n4. Add to Merlin, only on a tap");
const g2 = (await route("mem_op", "GET")).j.rnlink!;
const keys = g2.review!.seats.map((s) => s.key);
const dupeKey = g2.review!.seats.find((s) => s.dupe)!.key;
const coBefore = (await t.loadState()).companies.length;
// Only the seats that were on the screen: a row that reads otherwise now is left for them to see.
const M2 = await import("../lib/rnlink/model");
const other = await route("mem_op", "POST", { op: "add", seats: keys, facts: [], seen: g2.review!.seats.map((s) => M2.seatSeen({ ...s, company: "Another Made Up" })) });
check("add: a seat that wasn't on the screen as it reads now is not added", other.status === 200 && (await engsOf("mem_op")) === engBefore && (await t.loadState()).companies.length === coBefore, other.j.message);
const add = await route("mem_op", "POST", { op: "add", seats: keys, facts: ["fn", "industries", "rate", "availability", "headline", "badge"], seen: g2.review!.seats.map(M2.seatSeen) });
const s1 = await t.loadState();
const mine = s1.engagements.filter((e) => e.by === "mem_op");
check("add: the two new seats, never the one they had (its key sent too)", mine.length === engBefore + 2 && keys.includes(dupeKey), { mine, add: add.j.message });
check("add: a company new to Merlin is added (never refused)", s1.companies.length === coBefore + 2 && s1.companies.some((c) => c.name === "Lumen Harbor Made Up"));
const me1 = await meOf("mem_op");
const myRows = (await t.buildView("tok-mem_op")).companies.flatMap((c) => c.engagements.filter((e) => (e as { yours?: boolean }).yours).map((e) => ({ co: c.name, start: (e.cells.start as { v?: string })?.v, end: (e.cells.end as { v?: string })?.v, status: (e.cells.status as { v?: string })?.v, fn: (e.cells.function as { v?: string })?.v })));
check("add: each a seat of their own, months and status as Revenue Nomad says", myRows.some((r) => r.co === "Lumen Harbor Made Up" && r.start === "2024-02" && r.end === "Ongoing" && r.status === "Active" && r.fn === "RevOps") && myRows.some((r) => r.co === "Northwind Pilot Made Up" && r.start === "2022-03" && r.end === "2023-05" && r.status === "Ended"), myRows);
check("add: function, industries and the one line on their profile", s1.profiles.mem_op.function === "RevOps" && (s1.profiles.mem_op.icp?.industries ?? []).includes("SaaS") && s1.profiles.mem_op.headline === "Fractional RevOps leader for growing software teams" && me1.function === "RevOps");
check("add: rate, availability and badge kept for them alone", s1.rnlink?.mem_op?.kept?.rate === "$150 an hour" && s1.rnlink.mem_op.kept.availability === "Available now, 20 hours a week" && s1.rnlink.mem_op.kept.badge === "Elite", s1.rnlink?.mem_op?.kept);
check("add: said once, plainly", add.j.message === "Added 2 seats and 6 details from Revenue Nomad.", add.j.message);
const after = add.j.rnlink!;
check("linked: Linked, the badge with its link, and nothing new to review", after.linked === true && after.badge?.badge === "Elite" && after.badge.url === "https://revenuenomad.com/operators/olive-operator-made-up" && !after.review, after);
const again = await route("mem_op", "POST", { op: "add", seats: keys, facts: ["fn", "industries", "rate", "availability", "headline", "badge"] });
check("add again: nothing twice", (await engsOf("mem_op")) === engBefore + 2 && (await t.loadState()).companies.length === coBefore + 2, again.j.message);
const upAdd = await route("mem_up", "POST", { op: "add", seats: [], facts: [] });
check("add: only the rows sent (none ticked adds no seat)", (await engsOf("mem_up")) === 0 && upAdd.j.rnlink?.linked === true);
check("add: Not now keeps the set-up card down", (await route("mem_view", "POST", { op: "later" })).status === 200);
check("import only from the member's tap: rnImport is called by the route's Add alone", (() => {
  const callers: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(path.join(ROOT, d))) {
      const p = path.join(d, f);
      if (statSync(path.join(ROOT, p)).isDirectory()) {
        if (!/node_modules|\.next|^data$/.test(f)) walk(p);
      } else if (/\.(tsx?|mts)$/.test(f) && /rnImport\(/.test(src(p))) callers.push(p);
    }
  };
  for (const d of ["app", "lib"]) walk(d);
  return callers.sort().join() === ["app/api/rnlink/route.ts", "lib/rnlink/index.ts"].join() && /op === "add"/.test(src("app/api/rnlink/route.ts"));
})());
check("Connect on Who's looking has a door of its own: it writes that the profile is linked and nothing else, from the route's Connect alone, for the sign-in email's profile, never a test member's", (() => {
  const s = src("lib/rnlink/connect.ts");
  const at = s.indexOf("async function linkOnly(");
  const door = s.slice(at, s.indexOf("\n}", at));
  const writes = door.slice(door.indexOf("mutate((d) => {"), door.indexOf("return true;")).match(/[\w.?\[\]]+ (?:\?\?|\|\|)?= [^=]/g) ?? [];
  return !/rnImport\(|perform\(/.test(s) && !/export async function linkOnly/.test(s) && (s.match(/linkOnly\(token/g) ?? []).length === 2 && writes.map((x) => x.slice(0, -2)).join() === ["r =", "r.imported ??="].join() &&
    /isOwnersTest\(seed, s, me\)\) return false/.test(door) && /r\.mine\) return false/.test(door) && /!signInEmail\(me\)/.test(door) &&
    /if \(op === "connect"\) \{[^}]*await connectProfile\(token\)/.test(src("app/api/rnlink/route.ts"));
})());
check("import only from a tap: the page sends Add only from the review's Add to Merlin button", /op: "add"/.test(src("app/post/rnlink/RnReview.tsx")) && !/op: "add"/.test(src("app/post/rnlink/RnLink.tsx")));

/* ---------- 4b. a client they already claimed ---------- */
console.log("\n4b. One seat for a client they claimed");
{
  const kite = async () => (await t.buildView("tok-mem_clm")).companies.filter((c) => c.name === "Kitebright").flatMap((c) => c.engagements.filter((e) => (e as { yours?: boolean }).yours)).length;
  const added = async () => {
    const g = await route("mem_clm", "GET");
    const rows = g.j.rnlink?.review?.seats ?? [];
    await route("mem_clm", "POST", { op: "add", seats: rows.map((x) => x.key), facts: [] });
    return rows.find((x) => /kitebright/i.test(x.company));
  };
  const n0 = await engsOf("mem_clm");
  const row = await added();
  check("claimed, an admin still checking: Revenue Nomad's row for that client is one they have, and adds no seat beside it", (row === undefined || row.dupe) && (await kite()) === 0 && (await engsOf("mem_clm")) === n0 + 2, { row, kite: await kite() });
  await t.tableInternals.mutate((d) => {
    d.names!.claims.find((c) => c.memberId === "mem_clm")!.status = "approved";
    d.values["e_clm.operator"] = { value: "Cleo Claims", by: "mem_clm", memberId: "mem_clm", at: ago(0), status: "live" } as never;
  });
  t.tableInternals.memberIndexReset();
  await added();
  check("claimed, and approved: one seat at that client", (await kite()) === 1, await kite());
}

/* ---------- 5. privacy ---------- */
console.log("\n5. Privacy");
const otherView = JSON.stringify(await t.buildView("tok-mem_view"));
check("badge: never in another member's view", !/Elite|olive-operator-made-up|rnlink|\$150/.test(otherView));
const card = await fr.fractionalsView("tok-mem_view");
check("badge: never on the card other members see", !!card && !/Elite|olive-operator-made-up/.test(JSON.stringify(card)));
check("badge: the member's own wire only (another member's GET is theirs)", !/Elite/.test((await route("mem_view", "GET")).text));
const acc = await account("mem_op");
check("my_account: linked and the badge, for the caller", JSON.stringify(acc.revenueNomad) === JSON.stringify({ linked: true, badge: "Elite" }), acc.revenueNomad);
check("my_account: another caller sees only their own", JSON.stringify((await account("mem_view")).revenueNomad) === JSON.stringify({ linked: false }));
check("my_account: Una linked with no badge (null score)", JSON.stringify((await account("mem_up")).revenueNomad) === JSON.stringify({ linked: true }));
check("connector: no lookup tool, and nothing in lib/mcp calls the API", !/rnlink|lookupEmail|revenue_nomad_lookup/i.test(src("lib/mcp/server.ts")) && !/lookupEmail|rnLinkFor|rnImport/.test(src("lib/mcp/tools.ts")));
const rep = P.portalReport(await t.loadSeed(), await t.loadState(), Date.now());
check("admin portal: counts only (checked, found, imported, seats)", JSON.stringify(rep.rnLink) === JSON.stringify({ on: true, checked: 10, found: 5, imported: 4, seats: 5 }), rep.rnLink);
check("admin portal: the tile names no email or person", !/@|Olive|Una|Elite/.test(JSON.stringify(rep.rnLink)) && /data="rn-link"/.test(src("app/post/admin2/Portal.tsx")));
const rnLines = logged.filter((l) => /rnlink/i.test(l));
check("logs: only rnlink outcome=<found|none|error|limited>", rnLines.length >= 6 && rnLines.every((l) => /^rnlink outcome=(found|none|error|limited)$/.test(l)), rnLines);
check("logs: never an email, the key or a payload", !logged.some((l) => l.includes(KEY) || EMAILS.some((e) => l.toLowerCase().includes(e)) || /Kitebright|Lumen|Northwind|Elite|revenue_operations/.test(l)), logged.filter((l) => l.includes("@") || l.includes(KEY)).slice(0, 5));
check("key: only lib/rnlink/client.ts reads it, and no page imports the server's link code", (() => {
  const pages = ["app/post/rnlink/RnLink.tsx", "app/post/rnlink/RnReview.tsx", "app/onboard/AutoSetup.tsx", "app/post/settings/SettingsPage.tsx"].map(src).join("\n");
  return !/REVENUE_NOMAD_API_KEY/.test(pages) && !/lib\/rnlink\/(client|index)|@\/lib\/rnlink"/.test(pages) && !/REVENUE_NOMAD_API_KEY|X-API-Key/.test(src("lib/rnlink/model.ts"));
})());
const staticDir = path.join(ROOT, ".next", "static");
if (existsSync(staticDir)) {
  const found: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|html|css|json)$/.test(f)) {
        const body = readFileSync(p, "utf8");
        if (/REVENUE_NOMAD_API_KEY|X-API-Key|api\.revenuenomad\.com|RN_PLATFORM_BASE/.test(body)) found.push(path.relative(ROOT, p));
      }
    }
  };
  walk(staticDir);
  check("key: nothing of the key or the API in the browser's code (.next/static)", found.length === 0, found);
  const html = path.join(ROOT, ".next", "server", "app");
  const htmlHits: string[] = [];
  if (existsSync(html)) for (const f of readdirSync(html)) if (f.endsWith(".html") && /REVENUE_NOMAD_API_KEY|X-API-Key/.test(readFileSync(path.join(html, f), "utf8"))) htmlHits.push(f);
  check("key: nothing of it in the pages' HTML", htmlHits.length === 0, htmlHits);
} else check("key: build first (npm run build) to check the browser's code", false, "no .next/static");
check("network: nothing fetched but the mock", strays.length === 0, strays);
check("network: every request went to the lookup path with the key", hits.every((h) => h.path === "/api/v1/integrations/operators/lookup" && h.key === KEY));
check("network: only the members' sign-in emails were ever looked up, never a connected Google address", hits.every((h) => EMAILS.includes(h.email) && !SECOND.includes(h.email)));
check("network: nothing in lib/rnlink reads a connection", ["index.ts", "client.ts", "model.ts", "signin.ts", "expire.ts"].every((f) => !/\.network\b|\.google\b/.test(src(`lib/rnlink/${f}`))));

/* ---------- the copy of a member who added nothing goes after 30 days ---------- */
{
  const E = await import("../lib/rnlink/expire");
  const J = await import("../lib/jobs");
  const at = Date.now() + 100 * 86_400_000;
  const ago = (d: number) => new Date(at - d * 86_400_000).toISOString();
  const data = { made: "up" } as never;
  const recs = {
    old: { at: ago(30), found: true, data },
    none: { at: ago(31), found: false },
    fresh: { at: ago(29), found: true, data },
    linked: { at: ago(400), found: true, data, imported: { at: ago(400), seats: 1, facts: 0 } },
    notNow: { at: ago(45), found: true, data, dismissed: ago(44), manualAt: ago(45) },
  };
  await t.tableInternals.mutate((s) => void (s.rnlink = structuredClone(recs)));
  const asked = hits.length;
  await J.schedulerTick(at);
  const left = (await t.loadState()).rnlink!;
  check("30 days: the jobs' look deletes an answer nothing was added from, found or none", !left.old && !left.none, Object.keys(left));
  check("30 days: a day younger stays, and so does one the member added from, however old", JSON.stringify([left.fresh, left.linked]) === JSON.stringify([recs.fresh, recs.linked]), left);
  check("30 days: Not now and the last Check again stay, the copy goes", JSON.stringify(left.notNow) === JSON.stringify({ at: "", found: false, dismissed: recs.notNow.dismissed, manualAt: recs.notNow.manualAt }), left.notNow);
  check("30 days: nobody is asked about again for it, and with none due nothing is written", hits.length === asked && (await E.expireUnlinked(at)) === 0);
}

mock.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
