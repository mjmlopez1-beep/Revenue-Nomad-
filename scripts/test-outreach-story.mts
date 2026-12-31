/**
 * The outreach note engine (lib/outreachStory.ts, owner 2026-12-14): every note tells one relevant, true story.
 *
 *   npx tsx scripts/test-outreach-story.mts      exits 1 on any failure
 *
 *   - banned phrases never appear ("came up for me", "came across", "I noticed", "just checking in", "bumping",
 *     "touch base", "hope this finds you"), nor Merlin or a data source;
 *   - every sentence cites a fact on file (the ask cites "ask"), and every fact it cites is in the fact list;
 *   - never refuses: the ladder drafts from matching proof, a seat in the function, the hiring signal, or the plainest
 *     facts, and offers "Add a past seat" below rung 1 (never a Coming soon page);
 *   - the recipient is picked by role match to the member's function, and a posting with no name goes to the hiring manager;
 *   - no guessed pronouns; under 110 words; follow-ups add one new thing or none at all;
 *   - a locked company is never named: the gate explains unlock instead;
 *   - the app's drafter (lib/moveNote.ts draftNote) and the follow-up drafter (lib/pipelineNote.ts draftFollowUp) go
 *     through the same engine; the copy rules.
 *
 * Pure: no server, no seed, no network. Every person and company is made up.
 */
import { dice } from "./dice.mjs";
import { AI_WORD, EM_DASH, MODEL_WORDS, TIRED } from "./copyRules.mts";
import {
  BANNED,
  GATE_TITLE,
  STORY_MAX_WORDS,
  companyStory,
  followUpStory,
  hiringManager,
  pickRecipient,
  storyNote,
  storyText,
  wordCount,
  type MemberProof,
  type StoryCompany,
  type StoryIn,
  type StoryLine,
  type StoryTie,
  dayWords,
  isPrivate,
  type Trigger,
} from "../lib/outreachStory";
import { historyLines, type WarmTie } from "../lib/warmNote";
import { FUNCTIONS } from "../lib/tableFields";
import { FUNDING_NEW_DAYS } from "../lib/funding/types";
import { draftNote, introTie, noteFacts, type NoteFacts } from "../lib/moveNote";
import { personNoteMove, type PersonNoteIn } from "../lib/moves";
import { draftFollowUp } from "../lib/pipelineNote";
import type { CompanyRec } from "../lib/tableTypes";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail, null, 1).slice(0, 1500));
  }
};

const NOW = Date.parse("2026-12-14T12:00:00Z");
const EXTRA_BANNED = [/came up for me/i, /came across/i, /\bI noticed\b/i, /just checking in/i, /\bbump(ing)?\b/i, /touch base/i, /hope this finds you/i];
const PRONOUN = /\b(he|she|him|her|his|hers|himself|herself)\b/i;
const SOURCES = /\b(merlin|linkedin|website|team page|crunchbase|apollo|clay|google|gmail|our data|on file|the record|database|scrap)/i;

/* ---------- made-up facts ---------- */

const proof: MemberProof = {
  cases: [
    { id: "k1", client: "a SaaS company", industry: "SaaS", size: "51-200", revenue: "$5M-$20M", fn: "Sales", outcome: { k: "win rate", before: "22%", after: "31%", unit: "" }, took: "6 months" },
    { id: "k2", client: "a fintech", industry: "Fintech", size: "51-200", revenue: "$20M-$50M", fn: "Sales", outcome: { k: "sales cycle", before: "71 days", after: "48 days" }, took: null },
  ],
  seats: [
    { fn: "Sales", industry: "SaaS", size: "51-200", revenue: "$5M-$20M" },
    { fn: "Sales", industry: "SaaS", size: "11-50", revenue: "$1M-$5M" },
  ],
};
const seatsOnly: MemberProof = { cases: [], seats: [{ fn: "Sales", industry: "SaaS", size: "51-200", revenue: null }] };
const me = (p: MemberProof | null) => ({ first: "Jordan", name: "Jordan Vale", as: "a fractional VP Sales", fn: "Sales", proof: p });

const base: Omit<StoryCompany, "triggers"> = { name: "Larkfield Robotics", locked: false, industry: "SaaS", size: "51-200", revenue: "$5M-$20M", region: "US West", shape: { fn: "Sales", hours: "20", field: "seat:e9" } };
const posting: StoryCompany = { ...base, triggers: [{ id: "t:role:e1", kind: "role", fn: "Sales", title: "VP Sales", day: "2026-11-20", hours: "20", from_label: "An open role", field: "seat:e1" }] };
const gap: StoryCompany = { ...base, name: "Cedar Mill Health", industry: "SaaS", triggers: [{ id: "t:left:Sales", kind: "leaderLeft", fn: "Sales", day: "2026-10", from_label: "A leadership change", field: "signal:departure" }] };
const pastHire: StoryCompany = { ...base, name: "Quarry Lane", triggers: [{ id: "t:hire:e4", kind: "pastHire", fn: "RevOps", day: "2024", hours: "15", from_label: "A seat they hired", field: "seat:e4" }] };
const many: StoryCompany = {
  ...base,
  triggers: [
    ...posting.triggers,
    { id: "t:funding", kind: "funding", fn: null, day: "2026-12", from_label: "A raise on file", field: "company.funding" },
    { id: "t:growth", kind: "growth", fn: null, day: "2026-09", from: 80, to: 140, from_label: "Headcount on file", field: "signal:headcount" },
  ],
};
const noTrigger: StoryCompany = { ...base, triggers: [] };
const locked: StoryCompany = { ...posting, name: null, locked: true };

const ins: { label: string; i: StoryIn }[] = [
  { label: "posting, named", i: { company: posting, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW } },
  { label: "posting, hiring manager", i: { company: posting, me: me(proof), to: { name: null, title: null, role: hiringManager("VP Sales") }, mode: "role", nowMs: NOW } },
  { label: "leadership gap", i: { company: gap, me: me(seatsOnly), to: { name: "Morgan Pike", title: "COO" }, nowMs: NOW } },
  { label: "past hire", i: { company: pastHire, me: me(proof), to: { name: "Sam Ortiz", title: "CRO" }, nowMs: NOW } },
  { label: "warm, intro made", i: { company: gap, me: me(proof), to: { name: "Morgan Pike", title: "COO" }, tie: { kind: "introMade", name: "Sam Ortiz" }, nowMs: NOW } },
  { label: "warm, mutual", i: { company: posting, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, tie: { kind: "mutual", name: "Sam Ortiz" }, nowMs: NOW } },
  { label: "intro ask", i: { company: posting, me: me(proof), to: { name: "Avery Lund", title: "Fractional CFO" }, mode: "intro", nowMs: NOW } },
  { label: "many triggers", i: { company: many, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW } },
];

const allText = (lines: StoryLine[]) => lines.map((l) => l.text).join(" ");
const copyOk = (name: string, text: string, note = true) => {
  for (const re of [...BANNED, ...EXTRA_BANNED]) if (note || !/merlin/i.test(re.source)) check(`${name}: never ${re}`, !re.test(text), text);
  // A note never names where a fact came from. The gate is the member's own screen, so "on file" is fine there.
  if (note) check(`${name}: no data source named`, !SOURCES.test(text), text);
  check(`${name}: no guessed pronoun`, !PRONOUN.test(text), text);
  check(`${name}: no em dash`, !EM_DASH.test(text), text);
  check(`${name}: no AI or model words`, !AI_WORD.test(text) && !MODEL_WORDS.test(text), text);
  check(`${name}: no tired words`, !TIRED.test(text), text);
};

/* ---------- every draft: copy, citations, length ---------- */

for (const { label, i } of ins) {
  const r = storyNote(i);
  check(`${label}: drafts`, r.ok, r);
  if (!r.ok) continue;
  const ids = new Set(r.facts.map((f) => f.id));
  for (const s of r.stories) {
    const name = `${label} (${s.angle})`;
    const text = allText(s.lines);
    copyOk(name, `${s.subject} ${text}`);
    check(`${name}: under ${STORY_MAX_WORDS} words`, wordCount(text) < STORY_MAX_WORDS, { n: wordCount(text), text });
    for (const l of s.lines) {
      check(`${name}: "${l.text.slice(0, 40)}" cites a fact`, l.cites.length > 0, l);
      for (const c of l.cites) check(`${name}: cite ${c} is on file`, c === "ask" || ids.has(c), { c, ids: [...ids] });
      check(`${name}: only the ask cites "ask"`, l.part === "ask" || !l.cites.includes("ask"), l);
    }
    // With only a private reason to write (a past hire a fellow member told Merlin), there is no "why now" line at all.
    check(`${name}: a trigger line and a proof line`, s.lines.some((l) => l.part === "now") === i.company.triggers.some((t) => !isPrivate(t)) && s.lines.some((l) => l.part === "me" && l.cites.some((c) => c.startsWith("p:"))), s.lines);
    check(`${name}: ends with the ask`, s.lines[s.lines.length - 1].part === "ask", s.lines);
    check(`${name}: storyText has every line`, s.lines.every((l) => storyText(s).includes(l.text)));
  }
}

/* ---------- the true trigger, said as it is ---------- */

{
  const r = storyNote(ins[0].i);
  const t = r.ok ? allText(r.stories[0].lines) : "";
  check("posting: leads with the role", /^I saw you're hiring a VP Sales\./.test(t), t);
  check("posting: the member's own numbers, never invented", /22% to 31%/.test(t) && !/\d+%/.test(t.replace(/22%|31%/g, "")), t);
  check("posting: the ask never quotes hours, a part-time offer instead", !/\d+\s*hours/.test(t) && / I could cover the role part-time while you hire\. Do you have 20 minutes this week\?$/.test(t), t);
  check("posting: two angles when a case supports it", r.ok && r.stories.length === 2 && r.stories[1].label === "Lead with your result", r.ok && r.stories.map((s) => s.label));
  const g = storyNote(ins[2].i);
  const gt = g.ok ? allText(g.stories[0].lines) : "";
  check("gap: asks about the seat, and never says the leader left", /^Is someone leading sales for you right now\?/.test(gt) && !/moved on|\bleft\b|\bseat\b/.test(gt), gt);
  check("gap: seat proof, one angle only (no case)", g.ok && g.stories.length === 1 && /and I've worked with a SaaS company your size\./.test(gt), gt);
  const h = storyNote(ins[3].i);
  const ht = h.ok ? allText(h.stories[0].lines) : "";
  check("past hire: never says they brought in a fractional (a fellow member's fact)", !/brought in|RevOps|2024|15 hours/.test(ht), ht);
  check("past hire: the timing is the member's own, who they work with", /^I'm a fractional VP Sales, and at a SaaS company I took the win rate/.test(ht), ht);
  check("past hire: the private fact shows in the member's panel, once, with its hours", h.ok && h.facts.filter((f) => f.from === "A seat they hired").length === 1 && /15 hours/.test(h.facts.find((f) => f.from === "A seat they hired")?.says ?? ""), h.ok && h.facts);
  const w = storyNote(ins[4].i);
  const wt = w.ok ? allText(w.stories[0].lines) : "";
  check("warm, intro made: leads with who suggested it", /^Sam Ortiz suggested I reach out/.test(wt), wt);
  const mu = storyNote(ins[5].i);
  const mt = mu.ok ? allText(mu.stories[0].lines) : "";
  check("warm, mutual: never 'suggested' before an intro", /We both know Sam Ortiz/.test(mt) && !/suggested/.test(mt), mt);
  const ia = storyNote(ins[6].i);
  const it = ia.ok ? allText(ia.stories[0].lines) : "";
  check("intro ask: asks for an introduction", /introducing me/.test(it) && ia.ok && /An introduction to/.test(ia.stories[0].subject), it);
  const mn = storyNote(ins[7].i);
  const mtt = mn.ok ? allText(mn.stories[0].lines) : "";
  check("many triggers: one trigger only, the strongest", /hiring a VP Sales/.test(mtt) && !/raise|80|140/.test(mtt), mtt);
}

/* ---------- the ladder: never refuse, richest data first (owner, Dec 15, 2026) ---------- */

{
  const riley = { name: "Riley Chen", title: "CEO" };
  const otherSeat: MemberProof = { cases: [], seats: [{ fn: "Sales", industry: "Construction", size: "1000+", revenue: null }, { fn: "Sales", industry: "Retail", size: "5000+", revenue: null }] };
  const offFn: MemberProof = { cases: [], seats: [{ fn: "Marketing", industry: "Construction", size: "1000+", revenue: null }] };
  const rungs: [string, StoryIn, number][] = [
    ["rung 1: a matching case study", { company: posting, me: me(proof), to: riley, nowMs: NOW }, 1],
    ["rung 1: matching seats, no case", { company: gap, me: me(seatsOnly), to: riley, nowMs: NOW }, 1],
    ["rung 1: matching proof, no trigger", { company: noTrigger, me: me(proof), to: riley, nowMs: NOW }, 1],
    ["rung 2: a past seat in the function, elsewhere", { company: posting, me: me(otherSeat), to: riley, nowMs: NOW }, 2],
    ["rung 2: a seat in the function, no trigger", { company: noTrigger, me: me(otherSeat), to: riley, nowMs: NOW }, 2],
    ["rung 3: the hiring signal alone", { company: posting, me: me({ cases: [], seats: [] }), to: riley, nowMs: NOW }, 3],
    ["rung 3: a seat in another function is no proof", { company: posting, me: me(offFn), to: riley, nowMs: NOW }, 3],
    ["rung 3: only a private signal", { company: pastHire, me: me(null), to: riley, nowMs: NOW }, 3],
    ["rung 3: no recipient on file", { company: posting, me: me(null), to: null, nowMs: NOW }, 3],
    ["rung 4: the plainest facts", { company: noTrigger, me: me(null), to: riley, nowMs: NOW }, 4],
    ["rung 4: no function either", { company: noTrigger, me: { first: "Jordan", name: "Jordan Vale", as: "", fn: null, proof: null }, to: null, nowMs: NOW }, 4],
    ["rung 4: an intro ask", { company: noTrigger, me: me(null), to: { name: "Avery Lund", title: "Fractional CFO" }, mode: "intro", nowMs: NOW }, 4],
  ];
  const lens: Record<number, number> = {};
  for (const [label, i, want] of rungs) {
    const r = storyNote(i);
    check(`${label}: drafts, never refuses`, r.ok, r);
    if (!r.ok) continue;
    check(`${label}: rung ${want}`, r.rung === want && r.stories.every((x) => x.rung === want), { rung: r.rung });
    check(`${label}: "Add a past seat" offered only below rung 1, as an improvement`, want > 1 ? r.improve.length === 1 && r.improve[0].key === "seat" && r.improve[0].label === "Add a past seat" : r.improve.length === 0, r.improve);
    const ids = new Set(r.facts.map((f) => f.id));
    for (const s of r.stories) {
      const text = allText(s.lines);
      copyOk(`${label} (${s.angle})`, `${s.subject} ${text}`);
      check(`${label}: under ${STORY_MAX_WORDS} words`, wordCount(text) < STORY_MAX_WORDS, text);
      check(`${label}: ends with the ask`, s.lines[s.lines.length - 1].part === "ask", s.lines);
      check(`${label}: every line cites a fact on file`, s.lines.every((l) => l.cites.length > 0 && l.cites.every((c) => c === "ask" || ids.has(c))), s.lines);
      check(`${label}: never says we`, !/\b(we|our|us)\b/i.test(text.replace(/We both know|We've never|We're connected|We overlapped/g, "")), text);
      check(`${label}: no number the member didn't give`, (text.match(/\d+%?/g) ?? []).every((n) => ["22%", "31%", "6", "30", "20", "2"].includes(n)), text);
      if (want > 1) check(`${label}: no industry or size claimed without proof`, !/companies like yours|your size|\bSaaS\b/.test(text), text);
      if (want === 3 && i.company === posting) check(`${label}: leads with the role`, /^I saw you're hiring a VP Sales\./.test(text), text);
      if (want > 2) check(`${label}: never says they have done it, with no seat that says so`, !/\bI've (done|held|led|run|worked|built|helped)\b|\bbefore\b/i.test(text), text);
      if (want === 2) check(`${label}: says how often, no more`, /, and I've done this twice before\./.test(text), text);
    }
    lens[want] = Math.min(lens[want] ?? 999, wordCount(allText(r.stories[0].lines)));
  }
  check("ladder: each rung a little less personal (shorter or equal)", lens[1] >= lens[3] && lens[3] >= lens[4], lens);
  const plain = storyNote({ company: noTrigger, me: me(null), to: riley, nowMs: NOW });
  const pt = plain.ok ? allText(plain.stories[0].lines) : "";
  check("rung 4: a short honest note", /^I'm a fractional VP Sales\. Would part-time help with pipeline or forecasting be useful right now\?/.test(pt) && plain.ok && plain.stories[0].subject === "Sales at Larkfield Robotics", pt);
  // No fix ever points at a page that isn't out yet (Evidence Bank is Coming soon in production).
  const allFixes = [...rungs.map(([, i]) => storyNote(i)), followUpStory({ company: posting, me: me(seatsOnly), to: riley, nowMs: NOW }, { day: "2026-11-25" })].flatMap((r) => (r.ok ? ("improve" in r ? r.improve : []) : r.gate.fixes));
  check("no fix opens a Coming soon page (no case study fix)", allFixes.every((f) => (f.key as string) !== "case" && !/case study/i.test(f.label)), allFixes);
}

/* ---------- locked company ---------- */

{
  const r = storyNote({ company: locked, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW });
  check("locked: gated with unlock only", !r.ok && r.gate.fixes.length === 1 && r.gate.fixes[0].key === "unlock", r);
  check("locked: the name is nowhere", !JSON.stringify(r).includes("Larkfield"), r);
  const f = followUpStory({ company: locked, me: me(proof), to: null, nowMs: NOW }, { day: "2026-11-01" });
  check("locked: no follow-up either", !f.ok && !JSON.stringify(f).includes("Larkfield"), f);
  const rec = {
    name: "Larkfield Robotics",
    hidden: true,
    region: null,
    funding: null,
    cells: { industry: { s: "value", v: "SaaS" }, employees: { s: "value", v: "51-200" }, revenue: { s: "locked" }, hq: { s: "empty" } },
    engagements: [],
  } as unknown as CompanyRec;
  const sc = companyStory(rec, null, "Sales", NOW);
  check("locked: companyStory drops the name", sc.name === null && sc.locked, sc);
}

/* ---------- recipient ---------- */

{
  const people = [
    { name: "Avery Lund", title: "Head of People" },
    { name: "Riley Chen", title: "CEO" },
    { name: "Morgan Pike", title: "VP Sales" },
    { name: "Taylor Ray", title: "Talent Acquisition Partner" },
  ];
  check("recipient: the role that runs the member's function first", pickRecipient(people, "Sales")?.name === "Morgan Pike", pickRecipient(people, "Sales"));
  check("recipient: the CEO before people ops for Finance", pickRecipient(people, "Finance")?.name === "Riley Chen", pickRecipient(people, "Finance"));
  check("recipient: a posting with no name goes to the hiring manager by role", hiringManager("Fractional VP Sales") === "The hiring manager for the VP Sales role" && !/Whoever/.test(hiringManager(null)), [hiringManager("Fractional VP Sales"), hiringManager(null)]);
}

/* ---------- companyStory: only what is there, only recent ---------- */

{
  const v = (x: string) => ({ s: "value", v: x });
  const rec = {
    name: "Larkfield Robotics",
    hidden: false,
    region: "US West",
    funding: { last: "2025-01" },
    cells: { industry: v("SaaS"), employees: v("51-200"), revenue: v("$5M-$20M"), hq: v("US West") },
    engagements: [
      { id: "e1", source: "Demand scan", posted: "2026-11-20", cells: { function: v("Sales"), role: v("Fractional VP Sales"), hours: v("20"), status: v("Open role") } },
      { id: "e2", source: "Demand scan", posted: null, cells: { function: v("Marketing"), role: v("Fractional CMO"), status: v("Open role") } },
      { id: "e3", cells: { function: v("RevOps"), start: v("2024-03"), end: v("2024-12"), status: v("Ended"), hours: v("15") } },
      { id: "e4", cells: { function: v("Finance"), start: v("2019-01"), end: v("2019-06"), status: v("Ended") } },
    ],
  } as unknown as CompanyRec;
  const sc = companyStory(rec, null, "Sales", NOW);
  const kinds = sc.triggers.map((t) => `${t.kind}:${t.fn ?? ""}`);
  check("companyStory: the open role in the member's function", kinds.includes("role:Sales") && !kinds.includes("role:Marketing"), kinds);
  check("companyStory: a recent past hire in any function", kinds.includes("pastHire:RevOps"), kinds);
  check("companyStory: nothing older than three years", !kinds.includes("pastHire:Finance"), kinds);
  check("companyStory: a raise older than a year is not 'now'", !kinds.includes("funding:"), kinds);
  check("companyStory: the posting's own day only", sc.triggers.find((t) => t.kind === "role")?.day === "2026-11-20", sc.triggers);
}

/* ---------- the opening line is still true on the day the note is written (Dec 30, 2026) ---------- */

{
  const v = (x: string) => ({ s: "value", v: x });
  const ago = (n: number) => new Date(NOW - n * 86_400_000).toISOString().slice(0, 10);
  const role = (over: object = {}) => ({ id: "e1", source: "Demand scan", opened: ago(20), posted: ago(20), cells: { function: v("Sales"), role: v("Fractional CRO"), status: v("Open role") }, ...over });
  const rec = (over: object) => ({ name: "Alderbrook Labs", hidden: false, region: "US", funding: null, cells: { industry: v("SaaS"), employees: v("51-200"), revenue: v("$5M-$20M"), hq: v("US") }, engagements: [], ...over }) as unknown as CompanyRec;
  const sig = (kind: string, line: string, at?: string) => ({ id: "c", kinds: [kind], lines: [line], sigs: [{ kind, line, ...(at ? { at } : {}) }] }) as never;
  const first = (c: CompanyRec, row: never | null = null, nowMs = NOW) => {
    const r = storyNote({ company: companyStory(c, row, "Sales", nowMs), me: me(seatsOnly), to: { name: "Marcus Bell", title: "CEO" }, nowMs });
    return r.ok ? r.stories.map((x) => allText(x.lines)).join(" | ") : "";
  };
  const NONE = "I'm a fractional VP Sales, and I've worked with a SaaS company your size. Would part-time help with pipeline or forecasting be useful right now?";
  const LEFT = "Their team page no longer lists a Sales leader";
  const GREW = "The team grew from 80 to 140 people";
  const NEWS: [string, string][] = [["a raise", "Congrats on your raise"], ["a leader gone", "Is someone leading sales"], ["growth", "I saw your team went from 80 to 140"], ["sales hiring", "I saw you're hiring 3 full-time salespeople"]];
  const at = (what: string, day: string | undefined): string =>
    what === "a raise" ? first(rec({ funding: { last: day } })) : first(rec({}), what === "a leader gone" ? sig("departure", LEFT, day) : what === "growth" ? sig("headcount", GREW, day) : sig("sales-build", "They posted 3 full-time sales roles", day));
  check("an open role opens the note", first(rec({ engagements: [role()] })).startsWith("I saw you're looking for a fractional CRO."), first(rec({ engagements: [role()] })));
  for (const [what, over] of [["closed since", { closed: ago(1) }], ["gone from its board at the last scan", { unseen: true }], ["listed over 180 days ago", { opened: ago(200), posted: ago(200) }]] as [string, object][])
    check(`a role ${what}: the note with no reason`, first(rec({ engagements: [role(over)] })).startsWith(NONE), first(rec({ engagements: [role(over)] })));
  for (const [what, opens] of NEWS) {
    check(`${what} ${FUNDING_NEW_DAYS} days ago is still news`, at(what, ago(FUNDING_NEW_DAYS)).startsWith(opens), at(what, ago(FUNDING_NEW_DAYS)));
    check(`${what} ${FUNDING_NEW_DAYS + 1} days ago: the note with no reason`, at(what, ago(FUNDING_NEW_DAYS + 1)).startsWith(NONE), at(what, ago(FUNDING_NEW_DAYS + 1)));
    check(`${what} with no day on file: the note with no reason`, at(what, undefined).startsWith(NONE), at(what, undefined));
  }
  // The same record, opened again later: written from what is true then.
  const kept = rec({ funding: { last: ago(80) } });
  check("the same page two weeks later says it no more", first(kept).startsWith("Congrats") && first(kept, null, NOW + 14 * 86_400_000).startsWith(NONE), first(kept, null, NOW + 14 * 86_400_000));
}

/* ---------- follow-ups ---------- */

{
  const newer: StoryCompany = { ...posting, triggers: [...posting.triggers, { id: "t:funding", kind: "funding", fn: null, day: "2026-12", from_label: "A raise on file", field: "company.funding" }] };
  const a = followUpStory({ company: newer, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW }, { day: "2026-11-25" });
  check("follow-up: a trigger since the note leads", a.ok && a.adds === "trigger" && /^Since my note, you closed a raise in December/.test(a.lines[0].text), a);
  const b = followUpStory({ company: posting, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW }, { day: "2026-11-25" });
  check("follow-up: else a result the first note didn't use", b.ok && b.adds === "proof" && /71 days to 48 days|71 days/.test(allText(b.lines)), b);
  const first = storyNote({ company: posting, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW });
  if (first.ok && b.ok) check("follow-up: never repeats the first note's proof", !allText(b.lines).includes("22% to 31%"), allText(b.lines));
  const c = followUpStory({ company: posting, me: me(seatsOnly), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW }, { day: "2026-11-25" });
  check("follow-up: nothing new means no follow-up", !c.ok && c.gate.title === "Nothing new to add yet", c);
  for (const r of [a, b]) if (r.ok) {
    copyOk("follow-up", `${r.subject} ${allText(r.lines)}`);
    const ids = new Set(r.facts.map((f) => f.id));
    check("follow-up: every line cites a fact", r.lines.every((l) => l.cites.length && l.cites.every((x) => x === "ask" || ids.has(x))), r.lines);
  }
  const intro = followUpStory({ company: posting, me: me(proof), to: { name: "Avery Lund", title: "Fractional CFO" }, mode: "intro", nowMs: NOW }, { day: "2026-11-25" });
  check("follow-up: to an introducer, offers the forwardable note", intro.ok && /short note you can forward/.test(allText(intro.lines)), intro);
  // The pipeline's drafter goes through the same engine.
  const fu = draftFollowUp({ to: "Riley Chen", company: "Larkfield Robotics", stage: "sent", channel: "email", days: 14, follow: 0, me: { first: "Jordan", name: "Jordan Vale", fn: "Sales" }, story: { company: newer, proof, sentDay: "2026-11-25", as: "a fractional VP Sales" } }, null);
  check("draftFollowUp: the engine's follow-up", /Since my note/.test(fu.body) && !fu.gate, fu);
  copyOk("draftFollowUp", `${fu.subject} ${fu.body}`);
  const none = draftFollowUp({ to: "Riley Chen", company: "Larkfield Robotics", stage: "sent", channel: "email", days: 14, follow: 0, me: { first: "Jordan", name: "Jordan Vale", fn: "Sales" }, story: null }, null);
  check("draftFollowUp: no story, no nudge", !none.body && !!none.gate, none);
  for (const stage of ["replied", "meeting", "proposal"] as const) {
    const d = draftFollowUp({ to: "Riley Chen", company: "Larkfield Robotics", stage, channel: "email", days: 5, follow: 0, me: { first: "Jordan", name: "Jordan Vale", fn: "Sales" } }, null);
    check(`draftFollowUp ${stage}: drafts`, !!d.body, d);
    copyOk(`draftFollowUp ${stage}`, `${d.subject} ${d.body}`);
  }
}


/* ---------- privacy: a fellow member's facts never reach the note (owner, 2026-12-14) ---------- */

{
  // Fixed cases first.
  const tie0: WarmTie = { connected: "2023-03-02", first: null, last: null, then: null, record: true };
  const WARM_LI = "We're connected on LinkedIn but have never properly talked, so I wanted to introduce myself.";
  check("history: a bare LinkedIn connection opens warm, never its date", historyLines(tie0, NOW).join(" ") === WARM_LI, historyLines(tie0, NOW));
  check("history: a contacts file row with no LinkedIn connection never says LinkedIn", historyLines({ ...tie0, connected: null }, NOW).join(" ") === "We've never properly talked, so I wanted to introduce myself.");
  check("history: different companies then is not shared history, only the connection", historyLines({ ...tie0, then: { at: "2023-03-02", me: "Brightwater", them: "Copperleaf" } }, NOW).join(" ") === WARM_LI);
  check("history: no record at all says nothing", historyLines({ ...tie0, connected: null, record: false }, NOW).length === 0);
  const spoke = historyLines({ ...tie0, last: { date: "2025-06-10", how: "email" } }, NOW).join(" ");
  check("history: a Google contact they emailed, with no date or count", spoke === "It's been a while since we last spoke.", spoke);
  check("history: a company both were at is", historyLines({ ...tie0, then: { at: "2023-03-02", me: "Brightwater", them: "Brightwater" } }, NOW).join(" ") === "We overlapped at Brightwater.");
  const met = historyLines({ ...tie0, last: { date: "2025-06-10", how: "meeting" } }, NOW).join(" ");
  check("history: a past meeting, with no date", met === "It's been a while since we last met.", met);
  const ending: StoryCompany = { ...base, name: "Maplecrest Pay", triggers: [{ id: "t:end:e5", kind: "seatEnding", fn: "Sales", day: "2027-02", hours: "15", from_label: "A seat's end month", field: "seat:e5", private: true }], shape: { fn: "Sales", hours: "15", field: "seat:e5" } };
  const er = storyNote({ company: ending, me: me(proof), to: { name: "Riley Chen", title: "COO" }, nowMs: NOW });
  const et = er.ok ? er.stories.map((x) => `${x.subject} ${allText(x.lines)}`).join(" ") : "";
  check("seat ending: no date, no seat, no hours in the note", er.ok && !/February|2027|wrap|\bseat\b|\d+\s*hours/i.test(et), et);
  check("seat ending: one panel item for that seat, with its hours", er.ok && er.facts.filter((f) => f.field === "seat:e5").length === 1 && /15 hours/.test(er.facts.find((f) => f.field === "seat:e5")?.says ?? ""), er.ok && er.facts);
  const memberRole: StoryCompany = { ...base, triggers: [{ id: "t:role:e7", kind: "role", fn: "Sales", title: "VP Sales", day: null, from_label: "An open role a member added", field: "seat:e7", private: true }] };
  const mr = storyNote({ company: memberRole, me: me(proof), to: { name: "Riley Chen", title: "CEO" }, nowMs: NOW });
  check("a role only a member reported is never stated", mr.ok && mr.stories.every((x) => !/role/i.test(`${x.subject} ${allText(x.lines)}`)), mr.ok && mr.stories.map((x) => allText(x.lines)));

  // Fuzz: random worlds of public and private facts, every angle, every follow-up.
  const rnd = dice(20261214);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const FNS = ["Sales", "RevOps", "Marketing", "Finance", "Customer Success"];
  const IND = ["SaaS", "Fintech", "Healthcare", "Logistics"];
  const SIZES = ["11-50", "51-200", "201-500"];
  const ym = (back: number) => {
    const d = new Date(NOW);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - back);
    return d.toISOString().slice(0, 7);
  };
  const MONTH = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/;
  let notes = 0;
  let privOnly = 0;
  for (let w = 0; w < 400; w++) {
    const v = (x: string) => ({ s: "value", v: x });
    const myFn = pick(FNS);
    const engs: unknown[] = [];
    const holders: string[] = [];
    const rates: string[] = [];
    const n = 1 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const fn = rnd() < 0.5 ? myFn : pick(FNS);
      const hours = String(5 + Math.floor(rnd() * 30));
      const rate = `$${150 + Math.floor(rnd() * 200)}/hour`;
      const holder = `Holderqa${w}x${k}`;
      holders.push(holder);
      rates.push(rate);
      const kind = pick(["ending", "year", "ended", "memberRole", "publicRole"]);
      const cells: Record<string, unknown> = { function: v(fn), hours: v(hours), rate: v(rate), operator: v(`${holder} Qa`), role: v(`Fractional ${fn} lead`) };
      if (kind === "ending") Object.assign(cells, { status: v("Active"), start: v(ym(8)), end: v(ym(-1 - Math.floor(rnd() * 3))) });
      if (kind === "year") Object.assign(cells, { status: v("Active"), start: v(ym(12)), end: v("Ongoing") });
      if (kind === "ended") Object.assign(cells, { status: v("Ended"), start: v(ym(6 + Math.floor(rnd() * 24))), end: v(ym(3)) });
      if (kind === "memberRole") Object.assign(cells, { status: v("Open role") });
      if (kind === "publicRole") Object.assign(cells, { status: v("Open role"), posting: v("https://jobs.example.com/qa") });
      engs.push({ id: `e${w}_${k}`, source: kind === "publicRole" ? "Demand scan" : "Published engagement", posted: kind === "publicRole" ? `${ym(1)}-10` : null, cells });
    }
    const industry = pick(IND);
    const size = pick(SIZES);
    const rec = {
      name: `World ${w} Qa`,
      hidden: false,
      region: "US",
      funding: rnd() < 0.2 ? { last: ym(2) } : null,
      cells: { industry: v(industry), employees: v(size), revenue: v("$5M-$20M"), hq: v("US") },
      engagements: engs,
    } as unknown as CompanyRec;
    const co = companyStory(rec, null, myFn, NOW);
    const priv = co.triggers.filter((t) => isPrivate(t));
    const pubT = co.triggers.filter((t) => !isPrivate(t));
    const proofW: MemberProof = {
      cases: rnd() < 0.6 ? [{ id: "c1", client: `A ${industry} company`, industry, size, revenue: null, fn: myFn, outcome: { k: "Win rate", before: "20%", after: "30%" }, took: "6 months" }] : [],
      seats: rnd() < 0.7 ? [{ fn: myFn, industry: rnd() < 0.5 ? industry : "Other", size, revenue: null }] : [],
    };
    const connected = `${2018 + Math.floor(rnd() * 6)}-0${1 + Math.floor(rnd() * 9)}-15`;
    const wt: WarmTie = { connected, first: null, last: rnd() < 0.3 ? { date: "2025-05-02", how: "email" } : null, then: rnd() < 0.5 ? { at: connected, me: "Brightwater", them: rnd() < 0.5 ? "Brightwater" : "Copperleaf" } : null, record: true };
    const ties: (StoryTie | null)[] = [null, { kind: "known", lines: historyLines(wt, NOW), via: "Riley is in your LinkedIn connections" }, { kind: "mutual", name: "Sam Ortiz" }, { kind: "introMade", name: "Sam Ortiz" }];
    const i: StoryIn = { company: co, me: { ...me(proofW), fn: myFn, as: `a fractional ${myFn} leader` }, to: { name: "Riley Chen", title: "CEO" }, tie: pick(ties), mode: pick(["talk", "talk", "intro"] as const), nowMs: NOW };
    const texts: string[] = [];
    const r = storyNote(i);
    if (r.ok) for (const x of r.stories) texts.push(`${x.subject}\n${allText(x.lines)}`);
    const f = followUpStory(i, { day: `${ym(2)}-01` });
    if (f.ok) texts.push(`${f.subject}\n${allText(f.lines)}`);
    const pubYears = new Set(pubT.map((t) => dayWords(t.day, NOW) ?? "").join(" ").match(/\b20\d\d\b/g) ?? []);
    const connWords = [dayWords(connected, NOW), connected.slice(0, 4)].filter((x): x is string => !!x);
    for (const t of texts) {
      notes++;
      if (priv.length && !pubT.length) privOnly++;
      const bad: string[] = [];
      if (/\d+\s*(?:to \d+\s*)?hours?\b/i.test(t)) bad.push("hours");
      if (/\$\d|\/hour|per hour|an hour\b/i.test(t) || rates.some((x) => t.includes(x))) bad.push("rate");
      if (holders.some((h) => t.includes(h))) bad.push("holder");
      if (/brought in|your (last |current )?fractional [A-Za-z ]+ seat|wrap(s|ping)? up|seat (ends|is ending)|a year in/i.test(t)) bad.push("a seat as theirs");
      if (priv.length && !pubT.length && MONTH.test(t)) bad.push("a month");
      for (const y of t.match(/\b20\d\d\b/g) ?? []) if (!pubYears.has(y)) bad.push(`year ${y}`);
      for (const x of priv) if (x.fn && x.fn !== myFn && !pubT.some((p) => p.fn === x.fn) && new RegExp(`\\b${x.fn}\\b`).test(t)) bad.push(`their ${x.fn} hire`);
      if (/connected on LinkedIn,|since we connected|back in/i.test(t) || connWords.some((c) => t.includes(c))) bad.push("connection date");
      if (priv.some((x) => x.kind === "role") && !pubT.some((x) => x.kind === "role") && /\brole\b/i.test(t)) bad.push("a member's role");
      check(`fuzz world ${w}: nothing only the exchange knows`, bad.length === 0, { bad, t });
    }
    if (r.ok && priv.length) check(`fuzz world ${w}: private facts stay in the member's panel`, priv.every((x) => r.facts.some((ff) => ff.id === x.id)), r.facts);
    check(`fuzz world ${w}: an open company always drafts`, r.ok, r);
  }
  check("fuzz: enough notes drafted to mean something", notes > 300, notes);
  check("fuzz: many come from worlds where every reason to write is private", privOnly > 100, privOnly);
}


/* ---------- the warm opener: every warm kind has one, a cold note never does (owner, 2026-12-14) ---------- */

{
  const OPENER = /^(We're connected on LinkedIn but have never properly talked|We've never properly talked|It's been a while since we last (met|spoke)|Hope you've been well since we last (met|spoke)|We overlapped at|We both know|Sam Ortiz suggested)/;
  const kinds: [string, WarmTie][] = [
    ["a bare LinkedIn connection", { connected: "2022-04-10", first: null, last: null, then: null, record: true }],
    ["a contacts file row", { connected: null, first: null, last: null, then: null, record: true }],
    ["they last met", { connected: null, first: null, last: { date: "2025-03-01", how: "meeting" }, then: null, record: true }],
    ["a Google contact they emailed", { connected: null, first: null, last: { date: "2025-03-01", how: "email" }, then: null, record: true }],
    ["they overlapped at a company", { connected: "2020-01-15", first: null, last: null, then: { at: "2020-01-15", me: "Brightwater", them: "Brightwater" }, record: true }],
  ];
  const companies: [string, StoryCompany][] = [["posting", posting], ["private only", pastHire]];
  for (const [kn, wt] of kinds)
    for (const [cn, co] of companies) {
      const r = storyNote({ company: co, me: me(proof), to: { name: "Morgan Pike", title: "CRO" }, tie: { kind: "known", lines: historyLines(wt, NOW), via: "Morgan is in your LinkedIn connections" }, nowMs: NOW });
      for (const x of r.ok ? r.stories : []) {
        const t = allText(x.lines);
        check(`warm (${kn}, ${cn}, ${x.angle}): opens warm`, OPENER.test(t), t);
        check(`warm (${kn}, ${cn}, ${x.angle}): no date, no count, introduced once`, !/\b(19|20)\d\d\b|\b\d+ (emails?|meetings?)\b/.test(t) && (t.match(/introduce myself/g) ?? []).length <= 1, t);
      }
      check(`warm (${kn}, ${cn}): drafts`, r.ok, r);
    }
  for (const [ln, i] of [["posting", ins[0].i], ["past hire", ins[3].i], ["gap", ins[2].i]] as const) {
    const r = storyNote({ ...i, tie: null });
    for (const x of r.ok ? r.stories : []) check(`cold (${ln}, ${x.angle}): never the warm opener`, !/connected on LinkedIn|never properly talked|since we last|overlapped at/.test(allText(x.lines)), allText(x.lines));
  }
}

/* ---------- a posted part-time role, and someone the member has met: the words RN_FIRST_REPLY lets in (MemberProof.newer) ---------- */

{
  const on: MemberProof = { ...proof, newer: true };
  const FOR_IT = "Happy to share how I'd spend the first 30 days. Do you have 20 minutes this week?";
  const COVER = "I could cover the role part-time while you hire. Do you have 20 minutes this week?";
  const to = { name: "Riley Chen", title: "CEO" };
  const words = (i: StoryIn) => ((r) => (r.ok ? r.stories.map((x) => allText(x.lines)) : []))(storyNote(i));
  const titled = (title: string, more: object = {}): StoryCompany => ({ ...posting, triggers: [{ ...posting.triggers[0], title, ...more }] });
  for (const title of ["Fractional CRO", "Interim VP Sales", "Part-time Head of Sales", "Part time RevOps Lead", "VP Sales (fractional)"]) {
    const [a, b] = [on, proof].map((p) => words({ company: titled(title), me: me(p), to, nowMs: NOW }));
    check(`${title}: asked for as the role it is, in both angles, with the switch on or off`, a.length === 2 && a.join() === b.join() && a.every((t) => t.endsWith(FOR_IT) && !/while you hire/.test(t)), [a, b]);
    for (const t of a) copyOk(`${title}, asked for`, t);
  }
  for (const title of ["VP Sales", "Head of Sales", "Chief Revenue Officer"]) check(`${title}: a full-time role gets the offer to cover it`, words({ company: titled(title), me: me(on), to, nowMs: NOW }).every((t) => t.endsWith(COVER)));
  check("a title that is no job reads as a role", words({ company: titled("Sales Operations"), me: me(on), to, nowMs: NOW })[0].startsWith("I saw your Sales Operations role."));
  const told = words({ company: titled("Fractional CRO", { private: true }), me: me(on), to, nowMs: NOW });
  check("a role only a member reported is never asked for", told.length > 0 && told.every((t) => !/\brole\b/.test(t)), told);
  const read = { key: "k", opener: "I saw you posted an interim VP Sales role on Dec 2.", openerFact: { id: "t:read:signal", says: "Posted Interim VP Sales, Dec 2", from: "Their careers page", field: "read.signal" }, offer: "sales teams find their next hire", ask: "Would a short call next week help?", proof: null, approach: "founder" as const, leaderName: null, leaderTitle: null, toName: null, toTitle: null, subject: "Your interim VP Sales hire", takes: true };
  const [r1, r0] = [on, proof].map((p) => words({ company: { ...posting, read }, me: me(p), to, nowMs: NOW })[0]);
  check("the note that follows the read asks for a posted interim role too, and not with the switch off", r1.endsWith(FOR_IT) && r0.endsWith(read.ask) && r1.replace(FOR_IT, "") === r0.replace(read.ask, ""), [r1, r0]);
  // Someone they met, spoke or worked with is told why now, never their name a second time.
  const known = (over: Partial<WarmTie>): StoryTie => ({ kind: "known", lines: historyLines({ connected: null, first: null, last: null, then: null, record: true, ...over }, NOW), via: "Riley is in your LinkedIn connections" });
  const HI = "I'm a fractional VP Sales, and ";
  for (const [who, tie, opens] of [["met", known({ last: { date: "2025-03-01", how: "meeting" } }), "It's been a while since we last met. "], ["wrote to", known({ last: { date: "2025-03-01", how: "email" } }), "It's been a while since we last spoke. "], ["worked with", known({ then: { at: "2020-01-15", me: "Brightwater", them: "Brightwater" } }), "We overlapped at Brightwater. "], ["nobody they know", null, ""], ["someone both know", { kind: "mutual", name: "Sam Ortiz" }, "We both know Sam Ortiz. "], ["an introduction made", { kind: "introMade", name: "Sam Ortiz" }, "Sam Ortiz suggested I reach out. "], ["a bare connection", known({ connected: "2023-03-02" }), "We're connected on LinkedIn but have never properly talked, so I wanted to introduce myself. "]] as [string, StoryTie | null, string][]) {
    const [a, b] = [on, proof].map((p) => words({ company: posting, me: me(p), to, tie, nowMs: NOW }));
    check(`${who}: opens with how they know each other, then why now, then who they are, once`, a[0].startsWith(`${opens}I saw you're hiring a VP Sales. ${HI}`) && a.every((t) => t.split("I'm a fractional").length === 2), a);
    check(`${who}: the same words with the switch on or off`, a.join() === b.join(), [a, b]);
  }
}

/* ---------- every function, every reason: a note a person would send (owner, Dec 30, 2026) ---------- */

{
  const LIST = !!process.env.LIST;
  const STIFF = /\bseats?\b|my guess|introduce myself|first thing to (protect|slip|strain|settle)|the timing|one-page/i;
  const day = "2026-10";
  const kinds: [string, (fn: string) => Trigger[]][] = [
    ["Hiring a fractional", (fn) => [{ id: "t", kind: "role", fn, title: `Fractional ${fn} Lead`, day: "2026-11-20", from_label: "", field: "" }]],
    ["Hiring full time", (fn) => [{ id: "t", kind: "role", fn, title: `Head of ${fn}`, day: "2026-11-20", from_label: "", field: "" }]],
    ["Hired a fractional before", (fn) => [{ id: "t", kind: "pastHire", fn, day: "2024", from_label: "", field: "" }]],
    ["New money", () => [{ id: "t", kind: "funding", fn: null, day, from_label: "", field: "" }]],
    ["Someone left", (fn) => [{ id: "t", kind: "leaderLeft", fn, day, from_label: "", field: "" }]],
    ["Growing", () => [{ id: "t", kind: "growth", fn: null, day, from: 80, to: 140, from_label: "", field: "" }]],
  ];
  const seen = new Set<string>();
  for (const fn of FUNCTIONS)
    for (const [why, ts] of kinds) {
      const p: MemberProof = { cases: [], seats: [{ fn, industry: "SaaS", size: "51-200", revenue: null }, { fn, industry: "SaaS", size: "51-200", revenue: null }] };
      const r = storyNote({ company: { ...base, triggers: ts(fn) }, me: { first: "Vera", name: "Vera Tran", as: `a fractional ${fn} leader`, fn, proof: p }, to: { name: "Marcus Bell", title: "CEO" }, nowMs: NOW });
      const t = r.ok ? storyText(r.stories[0]) : "";
      const tag = `${fn}, ${why}`;
      check(`${tag}: drafts, with who they are and one question to answer first`, r.ok && t.split("I'm a").length === 2 && t.endsWith("Do you have 20 minutes this week?"), t);
      check(`${tag}: no stiff words`, !STIFF.test(t), t);
      if (fn !== "Executive" && fn !== "Other") check(`${tag}: its own words`, !seen.has(t), t), seen.add(t);
      copyOk(tag, t.replace(/\bAI GTM\b/g, "GTM"));
      if (LIST) console.log(`\n[${tag}]\n${t}`);
    }
  // "SaaS companies" takes two companies: two seats at one of them is one company.
  const at = (again: boolean) => ((r) => (r.ok ? storyText(r.stories[0]) : ""))(storyNote({ company: posting, me: me({ cases: [], seats: [seatsOnly.seats[0], { ...seatsOnly.seats[0], ...(again ? { again: true as const } : {}) }] }), to: null, nowMs: NOW }));
  check("two clients like it: companies", at(false).includes("I've worked with SaaS companies your size."), at(false));
  check("two seats at one client: a company", at(true).includes("I've worked with a SaaS company your size."), at(true));
}

/* ---------- the app's drafter ---------- */

{
  const facts = (story: NoteFacts["story"], kind: NoteFacts["kind"] = "buyer", role: string | null = null): NoteFacts => ({
    kind,
    company: "Larkfield Robotics",
    to: kind === "roleCold" ? null : { name: "Riley Chen", email: null, from: null },
    since: null,
    saw: null,
    me: { first: "Jordan", name: "Jordan Vale", as: "a fractional VP Sales", fn: "Sales", clients: null },
    seat: null,
    role,
    link: null,
    story,
  });
  const d = draftNote(facts({ company: posting, proof, tie: null }));
  check("draftNote: the story, in two angles", !d.gate && (d.variants?.length ?? 0) === 2 && /hiring a VP Sales\./.test(d.body), d);
  copyOk("draftNote", `${d.subject} ${d.body}`);
  check("draftNote: rests-on facts listed", (d.facts?.length ?? 0) >= 2, d.facts);
  const g = draftNote(facts({ company: noTrigger, proof: null, tie: null }));
  check("draftNote: nothing to lead with still drafts, with Add a past seat offered", !g.gate && !!g.body && g.rung === 4 && g.improve?.[0]?.label === "Add a past seat", g);
  const lkG = draftNote(facts({ company: locked, proof, tie: null }));
  check("draftNote locked: the one gate left, titled for it", lkG.gate?.title === GATE_TITLE && lkG.gate.fixes.length === 1, lkG.gate);
  const cold = draftNote(facts({ company: posting, proof, tie: null }, "roleCold", "Fractional VP Sales"));
  check("draftNote roleCold: drafts without a name", !cold.gate && !/Whoever/.test(cold.body) && /^Hi there,|^Hello,|^Hi,/m.test(cold.body), cold.body);
  // Once an introduction is made, the note to who decides there opens with who made it (Home's plan and the company's page).
  const made = draftNote(facts({ company: posting, proof, tie: introTie("Dana Whitmade") }));
  check("after an introduction the note opens with who made it, and introduces the member once", /^Hi Riley,\n\nDana Whitmade suggested I reach out\. /.test(made.body) && (made.body.match(/I'm a fractional/g) ?? []).length === 1, made.body);
  copyOk("draftNote after an introduction", `${made.subject} ${made.body}`);
  const them = (known: Partial<WarmTie> | null): PersonNoteIn => ({
    company: { id: "c_lark", name: "Larkfield Robotics" },
    known: known ? { name: "Riley Chen", title: "CEO", email: null, warmth: "Warm", last: null, why: null, google: false, dm: true, warm: { connected: null, first: null, last: null, then: null, record: true, ...known } } : null,
    record: known ? null : { id: "p_riley", engagementId: null, name: "Riley Chen", title: "CEO", rel: null },
    email: null,
    role: null,
    story: posting,
  });
  const who = { name: "Jordan Vale", title: "Fractional VP Sales", function: "Sales", icp: null, proof } as unknown as Parameters<typeof noteFacts>[2];
  const opens = (known: Partial<WarmTie> | null, by: string | null) => ((n) => draftNote(noteFacts({ ...n.m, ...(by ? { noteBy: by } : {}) }, n.row, who, "", NOW)!).body.split("\n\n")[1])(personNoteMove(them(known))!);
  for (const [say, known] of [["a stranger", null], ["a bare connection", { connected: "2023-03-02" }]] as const) {
    check(`${say} they were introduced to: the note opens with who did it`, opens(known, "Dana Whitmade").startsWith("Dana Whitmade suggested I reach out. ") && !/Dana|suggested/.test(opens(known, null)), [opens(known, "Dana Whitmade"), opens(known, null)]);
  }
  check("someone they have met: their own history opens it", opens({ last: { date: "2025-03-01", how: "meeting" } }, "Dana Whitmade") === opens({ last: { date: "2025-03-01", how: "meeting" } }, null) && /since we last met/.test(opens({ last: { date: "2025-03-01", how: "meeting" } }, null)), opens({ last: { date: "2025-03-01", how: "meeting" } }, "Dana Whitmade"));
  const lk = draftNote(facts({ company: locked, proof, tie: null }));
  check("draftNote locked: no note and no name", !!lk.gate && !lk.body && !JSON.stringify(lk.gate).includes("Larkfield"), lk);
}

console.log(`\noutreach-story: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
