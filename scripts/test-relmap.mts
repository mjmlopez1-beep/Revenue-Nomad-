/**
 * The relationship map (owner, 2026-12-13: the inspiration mockup): Warm Paths' one company, the company page's How you
 * get in and the note sheet opened from the map's detail panel.
 *
 *   npx tsx scripts/test-relmap.mts      exits 1 on any failure
 *
 *   - the strength chip (Strong, Familiar, Unverified) comes from real signals only: a warm tie with a relationship band
 *     Merlin derives from dated meetings, emails or messages; a real tie with no recent date; never met or a cold note;
 *   - the evidence lines ("You and Jordan", "Jordan and Dana") say what each link rests on, its source and how recent,
 *     from dates on file only; with no date the recency is dropped, never guessed; a locked person is never named;
 *   - the cooldown shows only for an ask still waiting and under a week old, from the member's own plans;
 *   - ONE primary button, the warm note drafter (lib/warmNote.ts via PersonCard's DraftSheet), or the route's own ask;
 *   - Other people to reach and the "Who do you want to reach?" sheet never name a locked company or person, and skip
 *     cold notes; search takes a name or a website in any form;
 *   - Requests lists the member's plans, with a real empty state (No requests yet, Explore a target);
 *   - the pages: Warm Paths draws the map after the route in words, the company page uses the same map, no new server
 *     read, Only you can see this map, Best path, the legend, Map and Compare, Top path only and Show all;
 *   - the copy rules (no em dash, no AI or tool words, Merlin never "we"), big taps, and a phone layout at 390px.
 *
 * In process, no server: the model is pure, and the components are read as source. Every person and company is made up.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { AI_WORD, EM_DASH, MODEL_WORDS, TIRED, TOOL_WORDS, WE } from "./copyRules.mts";
import type { KnownPersonView, PlanLine, RouteView, WarmRow } from "../lib/paths/types";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-13T15:00:00Z");
const day = (d: number) => new Date(NOW + d * DAY).toISOString().slice(0, 10);

const M = await import("../app/post/ui3/relmapModel");

/* ---------- made-up routes, shaped as GET /api/paths?way= answers them ---------- */

const you = { role: "you" as const, label: "You", sub: "A fractional VP Sales", initials: "You" };
const dana = { role: "target" as const, label: "Dana Ruizqa", sub: "CEO · decides", initials: "DR" };
const route = (over: Partial<RouteView> & Pick<RouteView, "nodes" | "links">): RouteView =>
  ({ id: "r1", short: "Jordan's route", title: "", kind: "", chain: "", between: over.nodes.length - 2, decides: true, est: 50, way: "Good path", type: "Warm intro", why: "", how: [], steps: [], because: "", ...over }) as RouteView;
const viaJordan = route({
  id: "rj",
  short: "Jordan's route",
  src: "google",
  level: "warm",
  why: "You and Jordan have met 6 times, most recently Nov 29. Jordan and Dana work together. Dana decides on fractional hires.",
  nodes: [you, { role: "person", label: "Jordan Testwellqa", sub: "VP Operations there", initials: "JT" }, dana],
  links: [
    { band: "Strong", rel: "Strong", level: "warm", strength: 0.9, words: "6 meetings, last Nov 29", from: "Your Google contacts and calendar" },
    { band: "Good", rel: null, level: "warm", strength: 0.65, words: "Work together", from: "People on Merlin" },
  ],
});
const viaAvi = route({
  id: "ra",
  short: "Avi's route",
  src: "fellow",
  level: "warm",
  why: "You and Avi worked together at Copperleaf Qaworks until 2026. Avi and Dana work together.",
  nodes: [you, { role: "person", label: "Avi Holtqa", sub: "Peer on Merlin", initials: "AH" }, dana],
  links: [
    { band: "Good", rel: null, level: "warm", strength: 0.72, words: "Worked together at Copperleaf Qaworks until 2026", from: "Fellow fractionals on Merlin" },
    { band: "Good", rel: null, level: "warm", strength: 0.65, words: "Work together", from: "People on Merlin" },
  ],
});
const viaCasey = route({
  id: "rc",
  short: "Casey's route",
  src: "linkedin",
  level: "known",
  type: "Good path",
  why: "You and Casey are connected on your LinkedIn but haven't met. Casey and Dana work together.",
  nodes: [you, { role: "person", label: "Casey Brightqa", sub: "Head of Partnerships there", initials: "CB" }, dana],
  links: [
    { band: "Fading", rel: null, level: "known", strength: 0.42, words: "From your LinkedIn since 2023, not met", from: "Your LinkedIn connections and data export" },
    { band: "Good", rel: null, level: "warm", strength: 0.65, words: "Work together", from: "People on Merlin" },
  ],
});
const cold = route({
  id: "rd",
  short: "Write to Dana",
  src: "direct",
  level: "cold",
  type: "Direct outreach",
  why: "Nobody in between, so it's quick. But Dana doesn't know you, so it leans on timing.",
  nodes: [{ ...you, sub: null }, dana],
  links: [{ band: "Cold", rel: null, none: true, level: "cold", strength: 0.12, words: "You have never met", from: "People on Merlin" }],
});
const lockedRoute = route({
  id: "rl",
  short: "Their CFO's route",
  src: "fellow",
  level: "warm",
  nodes: [you, { role: "person", label: "Their fractional CFO", sub: "Peer on Merlin", initials: "?", locked: true }, { role: "target", label: "Their CEO", sub: "decides", initials: "?", locked: true }],
  links: [
    { band: "Good", rel: null, level: "warm", strength: 0.7, words: "A peer on Merlin", from: "Fellow fractionals on Merlin" },
    { band: "Good", rel: null, level: "warm", strength: 0.6, words: "Work together", from: "People on Merlin" },
  ],
});
const fadedMeet = route({ ...viaJordan, id: "rf", links: [{ ...viaJordan.links[0], rel: "Fading", band: "Fading" }, viaJordan.links[1]] });
const brokenLater = route({ ...viaJordan, id: "rb", links: [viaJordan.links[0], { band: "Cold", rel: null, none: true, level: "cold", strength: 0.1, words: "Never met", from: "People on Merlin" }] });

/* ---------- 1. strength ---------- */
console.log("\nthe strength chip, from real signals");
check("a warm tie with a recent dated meeting (band Strong or Good) is Strong", M.strengthOf(viaJordan) === "Strong");
check("worked together, no recent date: Familiar", M.strengthOf(viaAvi) === "Familiar");
check("met, but the band has faded: Familiar, never Strong", M.strengthOf(fadedMeet) === "Familiar");
check("in LinkedIn, never met: Unverified", M.strengthOf(viaCasey) === "Unverified");
check("a cold note: Unverified", M.strengthOf(cold) === "Unverified");
check("a later link that rests on nothing: Unverified", M.strengthOf(brokenLater) === "Unverified");
check("no links at all: Unverified", M.strengthOf({ links: [], src: null as never, type: "Warm intro" }) === "Unverified");
const model = src("app/post/ui3/relmapModel.ts");
check("the derivation is written down where it is computed (bands from dated meetings, emails or messages; never a score)", /Strong\s+the member's tie to the first person is warm/.test(model) && /relBandOf/.test(model) && /Never a score/.test(model));
check("strength never reads what anyone wrote: no message body, subject or snippet in the model", !/\b(body|subject|snippet|text)\b\s*[:?]/.test(model.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
check("each chip has a one-line reason", Object.values(M.STRENGTH_HINT).every((h) => h.length > 20 && !EM_DASH.test(h)));

/* ---------- 2. evidence ---------- */
console.log("\nthe evidence lines");
const jordanK: Pick<KnownPersonView, "src" | "gsrc" | "last" | "lastKind" | "connected"> = { src: ["google", "linkedin"], gsrc: ["calendar"], last: day(-14), lastKind: "Meeting", connected: "2022-04-11" };
const ev = M.evidenceLines(viaJordan, jordanK, NOW);
check('"You and Jordan" with its source and recency: Calendar, last meeting 2 weeks ago', ev[0].title === "You and Jordan" && ev[0].source === "Calendar" && ev[0].when === "last meeting 2 weeks ago" && ev[0].words === "6 meetings, last Nov 29", ev[0]);
check('"Jordan and Dana" with its source and no recency (none on file for it)', ev[1].title === "Jordan and Dana" && ev[1].source === "People on Merlin" && ev[1].when === null, ev[1]);
const emailK = { src: ["google"] as KnownPersonView["src"], gsrc: ["gmail"] as KnownPersonView["gsrc"], last: day(-40), lastKind: "Email" as const, connected: null };
check("a last email reads Gmail, from its date", JSON.stringify(M.tieSource(emailK, NOW)) === JSON.stringify({ source: "Gmail", when: "last email 5 weeks ago" }), M.tieSource(emailK, NOW));
check("a LinkedIn connection with its day: connected <month year>", JSON.stringify(M.tieSource({ src: ["linkedin"], gsrc: [], last: null, lastKind: null, connected: "2023-03-02" }, NOW)) === JSON.stringify({ source: "LinkedIn connections", when: "connected March 2023" }));
check("no date on file: the source alone, recency dropped, never guessed", JSON.stringify(M.tieSource({ src: ["csv"], gsrc: [], last: null, lastKind: null, connected: null }, NOW)) === JSON.stringify({ source: "Contacts file", when: null }));
check("a meeting day in the future is no recency", M.tieSource({ src: ["google"], gsrc: ["calendar"], last: day(30), lastKind: "Meeting", connected: null }, NOW).when === null);
const noK = M.evidenceLines(viaAvi, null, NOW);
check("without the member's own contact: the route's source, no date", noK[0].source === "Fellow fractionals on Merlin" && noK.every((l) => l.when === null), noK);
const lockedEv = M.evidenceLines(lockedRoute, null, NOW);
check("a locked person is said by what they are, never a name", lockedEv[0].title === "You and their fractional CFO" && lockedEv[1].title === "Their fractional CFO and their CEO", lockedEv.map((l) => l.title));
check("the reason line is the route's own first sentence", M.reasonOf(viaJordan) === "You and Jordan have met 6 times, most recently Nov 29.");

/* ---------- 3. cooldown ---------- */
console.log("\nthe cooldown");
const plan = (over: Partial<PlanLine>): PlanLine =>
  ({ company: "c_north", name: "Northbeam Qalabs", short: "Jordan's route", via: "via Jordan → Dana", step: 2, steps: 3, done: false, move: "", line: "", nudgeDue: false, since: "", next: "", marks: [], now: { n: 2, kind: "wait" } as never, updatedAt: new Date(NOW - 3 * DAY).toISOString(), ...over }) as PlanLine;
const cd = M.cooldownOf(viaJordan, "c_north", [plan({})], NOW);
check("asked 3 days ago on this route: a gentle cooldown", !!cd && cd.title === "Give Jordan a little time" && cd.line === "You asked Jordan for this introduction 3 days ago. Give Jordan room to reply.", cd);
check("asked at another company: named by that company", M.cooldownOf(viaJordan, "c_other", [plan({ company: "c_fern", name: "Fernwood Qahealth", short: "Jordan's route" })], NOW)?.line === "You asked Jordan about Fernwood Qahealth 3 days ago. Give Jordan room to reply.");
check("8 days ago: no cooldown", M.cooldownOf(viaJordan, "c_north", [plan({ updatedAt: new Date(NOW - 8 * DAY).toISOString() })], NOW) === null);
check("a plan that is done, or not waiting: no cooldown", M.cooldownOf(viaJordan, "c_north", [plan({ done: true })], NOW) === null && M.cooldownOf(viaJordan, "c_north", [plan({ now: { n: 1, kind: "ask" } as never })], NOW) === null);
check("someone else's plan: no cooldown", M.cooldownOf(viaAvi, "c_north", [plan({})], NOW) === null);
check("a locked connector, or a direct route: no cooldown", M.cooldownOf(lockedRoute, "c_north", [plan({ via: "via their fractional CFO → their CEO", short: "Their CFO's route" })], NOW) === null && M.cooldownOf(cold, "c_north", [plan({})], NOW) === null);
check("no plans read yet: no cooldown", M.cooldownOf(viaJordan, "c_north", null, NOW) === null);

/* ---------- 4. the one button ---------- */
console.log("\nthe one button");
check("while giving them room: Draft a check-in", M.primaryOf(viaJordan, cd).label === "Draft a check-in" && M.primaryOf(viaJordan, cd).kind === "checkin");
check("an introducer: Ask Jordan", M.primaryOf(viaJordan, null).label === "Ask Jordan");
check("a locked introducer: Ask for an intro, no name", M.primaryOf(lockedRoute, null).label === "Ask for an intro");
check("nobody in between, the decider named: Write to Dana", M.primaryOf(cold, null).label === "Write to Dana");
const rm = src("app/post/ui3/RelMap.tsx");
check("the panel has ONE primary button", (rm.slice(rm.indexOf("function ConnectorPanel"), rm.indexOf("/* ---------- other people to reach")).match(/m-btn-primary/g) ?? []).length === 1);
check("it is wired to the warm note drafter (personNote, the same as lib/warmNote.ts through lib/moves.ts) and opens the note sheet", /personNote\(c\.me, i, null, k, null, \{ intro: act\.kind === "intro"/.test(rm) && /<DraftSheet draft=\{warm\}/.test(rm) && /intro=\{act\.kind === "intro"\}/.test(rm));
check("with nobody of the member's own to write to: the route's own drafted ask (onAsk), or the decider's note", /onAsk\(route\)/.test(rm) && /<PersonDraftSheet r=\{\{ companyId, label: tgt\.label/.test(rm));
check("nothing is sent from the map: no fetch, no post, every button opens a draft", !/\bfetch\(|wayPost|pipelineAct|markAsSent/.test(rm));
const pc = src("app/post/ui3/PersonCard.tsx");
check("the note sheet logs an intro ask as one in the pipeline", /intro = false, onMaybe, went \}: \{/.test(pc) && /from: "network", intro, channel: "email"/.test(pc));

/* ---------- 5. other people, search, requests ---------- */
console.log("\nother people, who do you want to reach, requests");
const row = (over: Partial<WarmRow>): Pick<WarmRow, "id" | "name" | "locked" | "via" | "route" | "facts"> => ({ id: "c_x", name: "Fernwood Qahealth", locked: false, via: "Through Robin Parkqa", facts: "Health Care · 51–200", route: { through: { label: "Robin Parkqa", sub: null, locked: false }, how: { words: "", rel: null, from: null }, decider: { label: "Ben Ortizqa", sub: "COO · decides", locked: false, company: false }, cold: false }, ...over });
const rows = [
  row({ id: "c_fern" }),
  row({ id: "c_lock", name: null, locked: true, via: "Through a fellow fractional" }),
  row({ id: "c_cold", name: "Larkspur Qapay", via: "A cold note to Nora Lewisqa" }),
  row({ id: "c_hid", name: "Saltmarsh Qapay", via: "Through Sam Coastqa", route: { through: null, how: { words: "", rel: null, from: null }, decider: { label: "Their CEO", sub: "decides", locked: true, company: false }, cold: false } }),
  row({ id: "c_north", name: "Northbeam Qalabs" }),
];
const other = M.otherReach([viaJordan, viaAvi], 0, rows, "c_north");
check("other companies' deciders, each Via someone", other.some((x) => x.name === "Ben Ortizqa" && x.via === "Via Robin" && x.sub === "COO · Fernwood Qahealth"), other);
check("never a locked company, a cold note, or the company already open", !other.some((x) => "company" in x.to && ["c_lock", "c_cold", "c_north"].includes(x.to.company)), other.map((x) => x.to));
check("a locked decider is never named", other.filter((x) => "company" in x.to && x.to.company === "c_hid").every((x) => x.name === "Saltmarsh Qapay" && x.hid === true), other.find((x) => "company" in x.to && x.to.company === "c_hid"));
check("at most four", M.otherReach([viaJordan], 0, Array.from({ length: 9 }, (_, n) => row({ id: `c_${n}`, name: `Made Up Qa${n}` })), null).length === 4);
check('"Via" words: Through someone is Via them; a locked or cold way is none', M.viaWords("Through Jordan Testwellqa") === "Via Jordan" && M.viaWords("Through a fellow fractional") === null && M.viaWords("A cold note to Nora") === null && M.viaWords("Sam Coastqa, from your LinkedIn") === "You know them");
const picks = M.reachPicks(rows, "");
check("the search sheet lists who decides at each warm company, named companies only", picks.some((p) => p.name === "Ben Ortizqa" && p.company === "Fernwood Qahealth") && !picks.some((p) => p.id === "c_lock"), picks);
check('search takes a person: "ben" finds Ben Ortizqa, and only him', M.reachPicks(rows, "ben").length > 0 && M.reachPicks(rows, "ben").every((p) => p.name === "Ben Ortizqa") && M.reachPicks(rows, "robinx").length === 0);
check('search takes a company in any form: "northbeam", "www.northbeam.example", "https://northbeam.example"', ["northbeam", "www.northbeam.example", "https://northbeam.example"].every((q) => M.reachPicks(rows, q).some((p) => p.id === "c_north")));
check("a locked decider in the search sheet is never named", M.reachPicks(rows, "saltmarsh").every((p) => p.name === "Their CEO" && p.hid));
const req = M.requestRows([plan({}), plan({ company: "c_z", name: null })]);
check("Requests: one row a plan with a company the member may see, Via who and since when", req.length === 1 && req[0].via === "Via Jordan → Dana" && req[0].name === "Northbeam Qalabs");
check("Requests' empty state: No requests yet, and Explore a target", /No requests yet/.test(rm) && /Explore a target/.test(rm));
check("why now: an open role on file, else nothing", M.whyNowOf({ openRole: null }, null) === null && M.roleSignal({ title: "Fractional VP Sales", dated: "Posted 6 days ago" }) === "Open role: Fractional VP Sales, posted 6 days ago." && M.roleSignal(null) === null);
check("a count only when scoped to one company", M.pathsHead([viaJordan], "Northbeam Qalabs") === "1 person to ask at Northbeam Qalabs" && M.pathsHead([viaJordan, { ...viaJordan, id: "again" }], "Northbeam Qalabs") === "1 person to ask at Northbeam Qalabs");

/* ---------- 6. the pages ---------- */
console.log("\nthe pages");
const warm = src("app/post/ui3/Warm.tsx");
const company = src("app/post/ui3/Company.tsx");
check("Warm Paths draws the relationship map, after the route in words and its wait", warm.indexOf("<TextRoute") > 0 && warm.indexOf("<TextRoute") < warm.indexOf("<MapWait") && warm.indexOf("<MapWait") < warm.indexOf("<RelMap"));
check("the company page says the way in as three names (owner, Dec 22, 2026); the map is on Warm Paths, one tap away", /cop-chain/.test(src("app/post/ui3/company/Top.tsx")) && /See who can help/.test(company) && !/<Graph routes/.test(company));
check("Warm Paths has search first (Who do you want to reach?) and Requests", /<ReachSheet/.test(warm) && /<RequestsView/.test(warm) && /Who do you want to reach\?/.test(rm));
check("Map and Compare, Top path only and Show all", /Map\n/.test(rm) && /Compare\n/.test(rm) && /"Show all" : "Top path only"/.test(rm) && /Compare introductions/.test(rm));
check("the best path wears Best path; the selected one solid, others dashed; a legend says both", /Best path/.test(rm) && /data-rm-line=\{cold \? "none" : on \? "solid" : "dashed"\}/.test(rm) && /Selected path/.test(rm) && /Other paths/.test(rm));
check("Only you can see this map, Why now with See signal, Other people to reach", /Only you can see this map/.test(rm) && /Why now/.test(rm) && /See signal/.test(rm) && /Other people to reach/.test(rm));
const code = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
check("no new server read: the map reads only what the page already has", !/\bfetch\(|\/api\//.test(code(rm)) && !/\bfetch\(|\/api\//.test(code(model)));
check("a pod's line of sight never reaches the map (it never names the contact)", !/\bsight\b/.test(rm) && !/\bsight\b/.test(model));
check('the map\'s classes never start with "gr-" (Warm Paths\' wait check reads that as a drawing)', !/className="[^"]*\bgr-/.test(rm));
check("locked people drawn as locked avatars (hid), never their name", /hid=\{n\.locked \|\| n\.company\}/.test(rm) && /hid=\{p\.locked \|\| p\.company\}/.test(rm));

/* ---------- 7. copy, taps, phone ---------- */
console.log("\nthe copy rules, taps and the phone");
const words = (s: string) => [...s.matchAll(/(?:>\s*([^<>{}]+?)\s*<)|(?:"([^"\n]{4,})")|(?:`([^`\n]{4,})`)/g)].map((m) => m[1] ?? m[2] ?? m[3]).filter((x) => /[a-z]{3,}\s+[a-z]/i.test(x) && !/^(?:[\w-]+\s?)+$/.test(x) === false || /\s/.test(x));
const lines = [...words(rm), ...words(model)];
const bad = lines.filter((l) => EM_DASH.test(l) || AI_WORD.test(l) || MODEL_WORDS.test(l) || TOOL_WORDS.test(l) || TIRED.test(l) || WE.test(l) || /\b[Ww]e\b|\bour\b/.test(l));
check("no em dash, no AI or tool words, never \"we\" in the map's words", bad.length === 0, bad.slice(0, 6));
check("no em dash anywhere in the new files", !EM_DASH.test(rm) && !EM_DASH.test(model) && !EM_DASH.test(src("app/post/ui3/relmap.css")));
const css = src("app/post/ui3/relmap.css");
const taps = [".rm-seg button", ".rm-filter", ".rm-via", ".ui3 .m-btn.rm-go", ".rm-picks button", ".rm-q"].map((sel) => {
  const m = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[^}]*min-height:\\s*(\\d+)px`).exec(css);
  return [sel, m ? Number(m[1]) : 0] as const;
});
check("every tap is at least 44px tall", taps.every(([, h]) => h >= 44), taps);
check("big words: names and evidence at 16px, the person's name at 28px", /\.rm-nm \{[^}]*font: 600 16px/.test(css) && /\.rm-ev p \{[^}]*16px/.test(css) && /\.rm-who-n \{[^}]*28px/.test(css));
check("only the six type sizes (scripts/test-layout.mts): 12, 14, 16, 20, 28, 40", [...css.matchAll(/font(?:-size)?:[^;}]*?(\d+)px/g)].every((m) => ["12", "14", "16", "20", "28", "40"].includes(m[1])) && !/clamp\(/.test(css));
check("a phone layout under 560px, and the graph measures its own width (no sideways scroll at 390px)", /@media \(max-width: 560px\)/.test(css) && /ResizeObserver/.test(rm) && /const phone = W < 520/.test(rm));
check("Merlin's own tokens, no new theme colors", !/#[0-9a-f]{3,6}\b/i.test(css));

// Visual review at 390px (2026-12-13): a company's own name keeps its capital; one path alone gets no Best path badge;
// icons are sized; a list row's words are never pushed out by the compare row's grid areas.
check("a company named as the target keeps its capital; a described decider reads in lower case", M.firstOf({ label: "Fernwood Qahealth", company: true, locked: false, role: "target" } as never) === "Fernwood Qahealth" && M.firstOf({ label: "Whoever decides there", company: true, locked: true, role: "target" } as never) === "whoever decides there");
check("Best path only beside other paths", /const bestAt = best && lanes > 1 \?/.test(rm));
check("every icon on the map has a size", !/<Ic n=/.test(rm) && /\.rm-seg svg, \.rm-filter svg \{ width: 20px; height: 20px;/.test(css));
check("the row words take the compare grid's area only inside a compare row", /\.rm-row > \.rm-row-t \{ grid-area: t; \}/.test(css) && !/^\.rm-row-t \{[^}]*grid-area/m.test(css));

// The brand pass (owner via coordinator, 2026-12-13; docs/brand.md, docs/design-system.md).
const rule = (sel: string) => (new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[2] ?? "");
check("brand: the selected or strongest path is a solid green on the garden token (owner, Dec 13, 2026), its ring and legend swatch to match; other paths a dashed gold; never gold ink or a new hex for it", /stroke: var\(--m-garden, var\(--m-forest-3\)\)/.test(rule(".rm-line.on")) && /stroke-dasharray: none/.test(rule(".rm-line.on")) && /3px var\(--m-garden/.test(rule(".rm-ring.on")) && /solid var\(--m-garden/.test(rule(".rm-legend i")) && /stroke: var\(--m-gold\)/.test(rule(".rm-line")) && /stroke-dasharray: \d/.test(rule(".rm-line")) && /dashed var\(--m-gold\)/.test(rule(".rm-legend i.dash")) && /background: var\(--m-garden/.test(rule(".rm-best")) && /color: var\(--m-panel\)/.test(rule(".rm-best")) && /solid green line \(owner, Dec 13, 2026\)/.test(src("docs/brand.md")));
check("brand: a plain panel, no dotted grid; no blue or purple tokens", !/radial-gradient/.test(css) && !/--m-(co|cobalt|blue|purple|violet)/.test(css));
check("brand: Top path only and the strength of Find someone and Requests are the flat secondary (no outline)", /border: 0/.test(rule(".rm-filter")) && /--m-quiet/.test(rule(".rm-filter")) && /className="m-btn m-btn-secondary" onClick=\{\(\) => setReach\(true\)\}/.test(src("app/post/ui3/Warm.tsx")) && /className="m-btn m-btn-secondary" onClick=\{\(\) => setView\("requests"\)\}/.test(src("app/post/ui3/Warm.tsx")));
check("brand: the one primary on the panel is the lime m-btn-primary", /m-btn m-btn-primary rm-go/.test(rm));
check("brand: the header's kind of way in is a gold discovery chip, never cobalt", /<Chip kind=\{cold \? "soft" : "gold"\} sm/.test(src("app/post/ui3/Warm.tsx")));
check("brand: corners 8 chips and inputs, 12 buttons, 16 cards, 20 the panel; no card shadow", /border-radius: 8px/.test(rule(".rm-chip")) && /border-radius: 8px/.test(rule(".rm-best")) && /border-radius: 12px/.test(rule(".rm-filter")) && /border-radius: 12px/.test(rule(".rm-via").replace(/\n/g, "")) && /border-radius: 16px/.test(rule(".rm-cool")) && /border-radius: 20px/.test(rule(".rm")) && /box-shadow: none/.test(rule(".rm")) && !/var\(--m-sh-/.test(css));
check("brand: strength chips on the state and discovery tokens (Strong success, Familiar gold, Unverified quiet)", /--m-ok-wash/.test(rule(".rm-chip")) && /--m-gold-wash/.test(rule(".rm-chip.familiar")) && /--m-quiet/.test(rule(".rm-chip.unverified")));

check("map labels: each name and role on a solid panel backing above the lines, the full name on hover and in the detail panel", /<span className="rm-lbl" title=\{name\}>/.test(rm) && /background: var\(--m-panel\)/.test(rule(".rm-lbl")) && /z-index: 1/.test(rule(".rm-lbl")) && /className="rm-who-n">\{who\.label\}/.test(rm));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
