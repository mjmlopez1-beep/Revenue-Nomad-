/**
 * Evidence Bank, the owner's seven decisions of 2026-12-17. In process: lib/table.ts runs on a made-up seed in a
 * temporary data dir (made-up companies, members and initials only), billing live with made-up Stripe settings, and
 * fetch replaced, so nothing leaves the machine. The pages render to static markup with React, no browser.
 *
 *   npx tsx scripts/test-evidence-plus.mts      exits 1 on any failure
 *
 * Covered, one section per decision:
 *   1. No waiting room: save_evidence_case saves at once, a private draft marked Check this, never ready from the
 *      connector, never in the proof list until the member marks it ready. Merlin's record of the member's seat wins on
 *      the title and dates, and the case carries a short line naming each difference. The prompt names Claude or
 *      ChatGPT, never AI.
 *   2. Review in Merlin: the Check this card (one headline, at most one line, the blanks as one-tap fields, Looks right),
 *      a one-tap fill keeps the mark, Looks right clears it and the seat lines; a blank alone never stays on a ready case.
 *   3. Proof becomes the angle: the read's "Your angle", the outreach proof order and the connector's closest_proof use
 *      the closest ready case with its result; with none, the seats as before.
 *   4. Crystal Ball and the fit score: Same proof is Strong in Why you, Close is Some, the line says the result; the
 *      ball's picker and its order (strength, New, then proof) and the card's line.
 *   5. What a ready case earns: matches among every company that fits, only as a number (never their own seat's), drafts this
 *      week counted once per company a day, from the app (op "drafted") and the connector.
 *   6. The quote ask: a ready-to-send note, no address filled in, nothing sent.
 *   7. Closest proof on the company page: Pro (Ultra not on sale), the trial and Ultra; never Free; hidden while
 *      Evidence Bank is "coming soon".
 */
import * as ReactNS from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);
(globalThis as { React?: unknown }).React = ReactNS;

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const dir = mkdtempSync(path.join(tmpdir(), "rn-evidence-plus-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");

/* ---------- the made-up seed ---------- */
const co = (id: string, name: string, site: string, f: Record<string, string>) => ({ id, fields: { name, website: site, hq: "Denver, CO", ...f } });
const HC = { industry: "Health Care", employees: "201–500", revenue: "$20M–$50M", motion: "Inside sales" };
const companies = [
  co("c_northwind", "Northwind Clinics", "northwindclinics.example", HC),
  co("c_halcyon", "Halcyon Care", "halcyoncare.example", HC),
  co("c_birch", "Birch Health", "birchhealth.example", { ...HC, employees: "51–200", revenue: "$5M–$20M" }),
  co("c_cedar", "Cedar and Pine", "cedarandpine.example", { industry: "SaaS", employees: "1–10", revenue: "Under $1M", motion: "PLG" }),
];
const engagements = [
  { id: "e_jordan_nw", companyId: "c_northwind", verified: false, fields: { source: "Member success story", operator: "Jordan Avery", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2024-02", end: "2024-12", status: "Ended", hours: "12" } },
  { id: "e_open_hc", companyId: "c_halcyon", verified: false, fields: { source: "Member success story", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Open role" } },
];
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}.evplus@example.com`, title, token: `tok-${id}-evplus` });
const members = [M("mem_jordan", "Jordan Avery", "Fractional VP Sales"), M("mem_free", "Frankie Free", "Fractional VP Sales"), M("mem_pro", "Pat Pro", "Fractional CMO")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements, contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", title: m.title, onboarded: true }])),
    billing: {
      members: {
        mem_jordan: { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(16 * DAY) },
        mem_free: { trialStartedAt: iso(-30 * DAY), trialEndsAt: iso(-9 * DAY) },
        mem_pro: { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-39 * DAY), tier: "pro", proUntil: iso(20 * DAY), stripeCustomerId: "cus_made_up_evplus", stripeSubscriptionId: "sub_made_up_evplus" },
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
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_ID_SECRET: "test-id-secret-evplus",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_evplus",
  STRIPE_WEBHOOK_SECRET: "whsec_test_evplus",
  STRIPE_PRICE_MONTH: "price_month_evplus",
  STRIPE_PRICE_YEAR: "price_year_evplus",
});
// Production's defaults for the plans: Ultra not on sale, nothing "coming soon".
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_FIT_TAGS", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_ULTRA", "RN_CLOSE_HIDDEN", "RN_SOON"]) delete process.env[k];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`no outside calls in this test: ${String(input).slice(0, 40)}`);
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail !== undefined ? `: ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}` : ""}`);
};
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const NO_AI = /\bAI\b|\bLLM\b|\bGPT\b(?!-)/;

async function main() {
  const T = await import("../lib/table");
  const S = await import("../lib/evidence/store");
  const Ty = await import("../lib/evidence/types");
  const C = await import("../lib/evidence/closest");
  const MC = await import("../lib/mcp/evidence");
  const Mt = await import("../lib/mcp/tools");
  const Rd = await import("../lib/read/theRead");
  const Os = await import("../lib/outreachStory");
  const Op = await import("../lib/opportunity");
  const Qa = await import("../lib/evidence/quoteAsk");
  const PM = await import("../app/post/evidence/evidenceModel");
  const rules = await import("../lib/billing/rules");
  const soon = await import("../lib/soon");
  const J = "tok-mem_jordan-evplus";
  const F = "tok-mem_free-evplus";
  const jordan = (await T.memberForToken(J))!;
  const free = (await T.memberForToken(F))!;
  const seed = await T.loadSeed();
  const ctx = { member: jordan, origin: "https://post.example.com", app: "Claude" };
  const HC_CO = { industry: "Health Care", size: "201–500", revenue: "$20M–$50M", motion: "Inside sales" };

  /* ===== 1. No waiting room ===== */
  console.log("\n1. No waiting room");
  const prompt = PM.buildPrompt("https://merlin.example");
  check("the prompt: save each case straight in, no waiting for approval, marked Check this", /save_evidence_case/.test(prompt) && /Check this/.test(prompt) && !/confirm: true/.test(prompt) && !/Show me the list first/.test(prompt), prompt);
  const bfm = src("app/post/evidence/BuildForMe.tsx");
  check("the panel names Claude or ChatGPT, and no member text says AI", /Claude or ChatGPT/.test(bfm) && !NO_AI.test(prompt) && !/[—]/.test(prompt) && !/[—]/.test(bfm));
  const saved = await MC.saveEvidenceTool(ctx, {
    client_name: "Northwind Clinics",
    role: "Fractional CRO",
    start: "2024-01",
    end: "2024-12",
    problem: "Four reps sold four different ways.",
    what_i_did: "Set one sales process and a weekly forecast.",
    result: "Win rate went from 22% to 31%.",
    how_long: "[add how long it took]",
    ready: true,
    confirm: false,
  } as never);
  const st1 = await T.loadState();
  const c1 = st1.evidence!.mem_jordan.find((x) => x.clientName === "Northwind Clinics")!;
  check("saved at once without confirm: a private draft marked Check this", saved.saved === true && !!c1 && c1.status === "draft" && c1.review === true && !c1.showOnCard && c1.from === "Claude", { saved, c1: c1 && { status: c1.status, review: c1.review } });
  check("ready: true from the connector is ignored", c1.status === "draft" && (saved.case as { status: string }).status === "Draft");
  check("Merlin's record wins: the seat's title and start month, linked to the seat", c1.role === "Fractional VP Sales" && c1.start === "2024-02" && c1.end === "2024-12" && !!c1.seatId, { role: c1.role, start: c1.start, seatId: c1.seatId });
  const checks1 = c1.checks ?? [];
  check("the case names each difference in a short line", checks1.length === 2 && checks1[0] === "Title on record: Fractional VP Sales, not Fractional CRO" && checks1[1] === "Start on record: Feb 2024, not Jan 2024", checks1);
  check("  each line is 12 words or fewer, no em dash", checks1.every((l) => words(l) <= 12 && !l.includes("—")), checks1.map(words));
  check("the connector's answer says it waits for Looks right and names the difference", /used nowhere until the member taps Looks right/.test(String(saved.message)) && /Merlin's record of the member's seat there won/.test(String(saved.message)), saved.message);
  check("a draft is never in the proof list (outreach, matching, the read)", T.storyProofOf(seed, st1, jordan.id).cases.length === 0 && S.proofIn(seed, st1, jordan.id, null).length === 0);

  /* ===== 2. Review in Merlin ===== */
  console.log("\n2. Review in Merlin");
  const list2 = await S.listEvidence(J, { reveal: true });
  const v2 = list2.cases.find((x) => x.id === c1.id)!;
  check("the page reads it as Check this, with the seat lines", v2.review && PM.statusOf(v2).word === Ty.CHECK_THIS && v2.checks.length === 2);
  const CK = await import("../app/post/ui3/work/evidence/CheckCards");
  check("the one-tap fields: how long it took and a quote (the result is there)", CK.fieldsToFill(v2).join() === "took,quote", CK.fieldsToFill(v2));
  const card = renderToStaticMarkup(h(CK.CheckCards, { cases: [v2], onCase: () => {}, onEdit: () => {}, onAsk: () => {} }));
  check("the card: the Check this tab, one headline, the blanks as taps, Looks right, Edit, Ask for a quote", card.includes(">Check this<") && (card.match(/<h3/g) ?? []).length === 1 && card.includes('data-fill="took"') && card.includes('data-fill="quote"') && card.includes("data-looks-right") && text(card).includes("Looks right Edit Ask for a quote") && card.includes("data-ask-quote"), card.slice(0, 600));
  const head = /<h3[^>]*>(.*?)<\/h3>/.exec(card)?.[1] ?? "";
  check("  the headline names the client and states the result", /^Northwind Clinics: Win rate (went )?from 22% to 31%/.test(text(head)), text(head));
  check("  the title follows Merlin's record too", /VP Sales/.test(v2.title) && !/CRO/.test(v2.title), v2.title);
  const outside = card.replace(/<div class="how-this">[\s\S]*$/, "");
  const lines = [...outside.matchAll(/<p(?![^>]*m-eyebrow)[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]));
  check("  at most one supporting line outside How this works, 12 words or fewer", lines.length <= 1 && lines.every((l) => words(l) <= 12), lines);
  const btns = [...outside.matchAll(/<button[^>]*class="m-btn[^"]*"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1]));
  check("  each button 2 to 4 words (Edit is the one word the bank's own row uses)", btns.every((b) => b === "Edit" || (words(b) >= 2 && words(b) <= 4)), btns);
  check("  no em dash and no AI word in the card", !card.includes("—") && !NO_AI.test(text(card)));
  const filled = await S.saveCase(J, { id: c1.id, quote: { text: "Jordan rebuilt our forecast.", by: "Sam Lee", title: "CEO", where: "Denver, CO" } }, { keepCheck: true });
  check("a one-tap fill keeps the Check this mark and the seat lines", filled.review === true && filled.checks.length === 2 && filled.quote?.text === "Jordan rebuilt our forecast.", { review: filled.review, checks: filled.checks });
  const ready = await S.saveCase(J, { id: c1.id, status: "ready" });
  check("Looks right: ready, the mark and the lines gone, the bare blank cleared", ready.status === "ready" && !ready.review && ready.checks.length === 0 && !ready.took, { status: ready.status, review: ready.review, took: ready.took });
  const st2 = await T.loadState();
  check("now in the proof list, with its result", T.storyProofOf(seed, st2, jordan.id).cases.length === 1 && C.hasResult(T.storyProofOf(seed, st2, jordan.id).cases[0]));
  check("the page wires the cards in, phone first, 44px taps", src("app/post/ui3/work/evidence/EvidencePage.tsx").includes("<CheckCards") && /\.ev3-ck-chip[^}]*min-height: 44px/.test(src("app/post/ui3/work/evidence/evidence.css")));

  /* ===== 3. Proof becomes the angle ===== */
  console.log("\n3. Proof becomes the angle");
  const proof = T.storyProofOf(seed, st2, jordan.id);
  const kit = { fns: ["Sales"], tags: [] as string[] };
  const ang = Rd.angleOf(proof, kit, HC_CO);
  check("the read's angle at a Same company: the case, with its result", ang?.kind === "case" && Rd.angleWords(ang).includes("win rate from 22% to 31%"), ang && Rd.angleWords(ang));
  check("  the angle never names a hidden client", ang?.kind === "case" && !Rd.angleWords(ang).includes("Northwind"), ang && Rd.angleWords(ang));
  const angFar = Rd.angleOf({ ...proof, seats: [{ fn: "Sales", industry: "Health Care", size: "201–500", revenue: null }] }, kit, { industry: "SaaS", size: "1–10", revenue: "Under $1M", motion: "PLG" });
  check("a company the case doesn't fit: the seats, as before", angFar?.kind === "seats", angFar);
  check("the outreach note's proof order: the closest case first", Os.rankProof({ industry: "Health Care", size: "201–500", revenue: "$20M–$50M", motion: "Inside sales" }, proof, "Sales")[0]?.kind === "case");
  const v = (x: string) => ({ s: "value", v: x });
  const coInfo = (cells: Record<string, string>) => ({ c: { id: "x", hidden: false, name: "Made-up Co", cells: Object.fromEntries(Object.entries(cells).map(([k, x]) => [k, v(x)])) } }) as never;
  const cp = Mt.closestProofOut(coInfo({ industry: "Health Care", employees: "201–500", revenue: "$20M–$50M", motion: "Inside sales" }), proof) as { closest_proof?: { match: string; result: string; client: string } };
  check("the connector (get_company, prep_meeting, find_clients): closest_proof with the result", cp.closest_proof?.match === "Same" && cp.closest_proof.result === "win rate from 22% to 31%" && !cp.closest_proof.client.includes("Northwind"), cp);
  check("  none where nothing fits", Object.keys(Mt.closestProofOut(coInfo({ industry: "SaaS", employees: "1–10" }), proof)).length === 0);
  check("  readOut carries it to all three tools", /\.\.\.closestProofOut\(i, me\?\.proof/.test(src("lib/mcp/tools.ts")));

  /* ===== 4. Crystal Ball and the fit score ===== */
  console.log("\n4. Crystal Ball and the fit score");
  const oppIn = (facts: Record<string, string[]>, cases = proof.cases) =>
    ({ c: { id: "c_x", cells: {}, engagements: [] }, facts, row: null, way: { kind: "none" }, me: { function: "Sales", icp: { industries: [], employees: [], revenue: [], countries: [] }, proof: { cases, seats: [] }, clients: [] }, name: "Made-up Co", now: t0 }) as never;
  const whyOf = (o: { parts: { key: string; level: string; reason: string }[] }) => o.parts.find((p) => p.key === "why")!;
  const wSame = whyOf(Op.opportunity(oppIn({ industries: ["Health Care"], employees: ["201–500"], revenue: ["$20M–$50M"], motion: ["Inside sales"] })));
  check("Why you, Same proof: Strong, the reason says the result", wSame.level === "Strong" && /^Your proof fits: win rate from 22% to 31%/.test(wSame.reason), wSame);
  const wClose = whyOf(Op.opportunity(oppIn({ industries: ["Health Care"], employees: ["51–200"] })));
  check("Why you, Close proof: Some, a modest lift", wClose.level === "Some" && /^Your proof is close: /.test(wClose.reason), wClose);
  const wNone = whyOf(Op.opportunity(oppIn({ industries: ["Health Care"] }, [])));
  check("no ready case: as before", wNone.level === "None" && !/proof/.test(wNone.reason), wNone);
  const pick = S.proofPickerIn(seed, st2, jordan.id, t0);
  check("the ball's picker: Same at a company like the case, Close at a smaller one, none at a far one", pick("c_halcyon")?.label === "Same" && pick("c_birch")?.label === "Close" && pick("c_cedar") === null, [pick("c_halcyon")?.label, pick("c_birch")?.label, pick("c_cedar")]);
  check("  Free has no picker: nothing to lift", S.proofPickerIn(seed, st2, free.id, t0)("c_halcyon") === null);
  check("the order: strength, then New, then proof (Same before Close before none), then the rest", C.PROOF_RANK.Same < C.PROOF_RANK.Close && /bandOrder\(a\.band\) - bandOrder\(b\.band\) \|\| x\.fresh - y\.fresh \|\| proofRank\(a\) - proofRank\(b\)/.test(src("lib/radar/index.ts")));
  check("the card says why: the chip and the line under Why it matters", /row\.proof\.line/.test(src("app/post/ui3/Crystal.tsx")) && /Your proof fits/.test(src("app/post/ui3/Crystal.tsx")));
  check("  the line is plain words, no em dash", !C.proofFitLine(pick("c_halcyon")!).includes("—") && words(C.proofFitLine(pick("c_halcyon")!)) <= 20, C.proofFitLine(pick("c_halcyon")!));

  /* ===== 5. What a ready case earns ===== */
  console.log("\n5. What a ready case earns");
  const e0 = (await S.listEvidence(J)).cases.find((x) => x.id === c1.id)!.earns;
  check("Matches N companies: every company that fits counts, locked or not (owner, 2026-12-17), never the member's own seat's", !!e0 && e0.matches === 2, { e0 });
  check("  only the number goes out: no company is named or listed", !!e0 && Object.keys(e0).sort().join() === "drafts,matches", e0);
  check("  a draft earns nothing yet", (await S.listEvidence(J)).cases.filter((x) => x.status !== "ready").every((x) => !x.earns || x.earns.matches === 0));
  const { POST } = await import("../app/api/evidence/route");
  const { NextRequest } = await import("next/server");
  const req = (tok: string, body: unknown) => new NextRequest("https://post.example.com/api/evidence", { method: "POST", headers: { cookie: `rn_table=${tok}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify(body) });
  const hal = T.tableInternals.pubId("c_halcyon");
  const r1 = await (await POST(req(J, { op: "drafted", caseIds: [c1.id], companyId: hal }))).json();
  const r2 = await (await POST(req(J, { op: "drafted", caseIds: [c1.id], companyId: hal }))).json();
  check("a draft from the app counts once per company a day", r1.noted === 1 && r2.noted === 0, [r1, r2]);
  await S.noteDraftedFor(jordan.id, S.draftCaseIds([{ field: `evidence:${c1.id}` }, { field: "member.seats" }]), T.tableInternals.pubId("c_birch"));
  const e1 = (await S.listEvidence(J)).cases.find((x) => x.id === c1.id)!.earns!;
  check("  the connector's draft_outreach counts too: Used in 2 drafts this week", e1.drafts === 2 && CK.earnWords(e1)?.endsWith("Used in 2 drafts this week"), e1);
  check("  draft_outreach records it", /noteDraftedFor\(ctx\.member\.id, draftCaseIds\(d\.facts\), i\.c\.id\)/.test(src("lib/mcp/jobs.ts")));
  await T.tableInternals.mutate((s) => void (s.evidence!.mem_jordan.find((x) => x.id === c1.id)!.drafted![0].at = iso(-8 * DAY)));
  check("  older than a week drops off", (await S.listEvidence(J)).cases.find((x) => x.id === c1.id)!.earns!.drafts === 1);
  const rf = await POST(req(F, { op: "drafted", caseIds: [c1.id], companyId: hal }));
  check("  Free counts nothing (refused or nothing noted)", rf.status === 403 || (await rf.json()).noted === 0);
  check("the bank's ready rows show the line", src("app/post/ui3/work/evidence/EvidencePage.tsx").includes("<EarnLine c={x} />") && CK.earnWords({ matches: 1, drafts: 0 }) === "Matches 1 company on Merlin · Used in 0 drafts this week");
  check("the app's drafts ping it (the note sheet and the person card)", src("app/post/MoveNote.tsx").includes("useDraftedPing(") && src("app/post/ui3/PersonCard.tsx").includes("useDraftedPing("));

  /* ===== 6. The quote ask ===== */
  console.log("\n6. The quote ask");
  const noQuote = { ...v2, quote: null, outcomes: [{ k: "Win rate", before: "22%", after: "31%" }], took: "6 months" };
  const note = Qa.quoteAsk(noQuote as never, { name: "Jordan Avery" });
  check("a ready-to-send note: the client, the role, the result in the member's numbers, signed with their first name", note.body.includes("Northwind Clinics") && /win rate went from 22% to 31% in 6 months/i.test(note.body) && note.body.trim().endsWith("Thank you,\nJordan") && note.subject.length > 0, note);
  check("  no address filled in: the member picks who and sends it", note.mailto.startsWith("mailto:?subject=") && !/@/.test(note.mailto.split("?")[0]), note.mailto.slice(0, 60));
  check("  no em dash, no AI word", !note.body.includes("—") && !NO_AI.test(note.body) && !note.subject.includes("—"));
  const named = Qa.quoteAsk({ ...noQuote, quote: { text: "", by: "Sam Lee", title: "CEO", where: "" } } as never, { name: "Jordan Avery" });
  check("  greets the person named for the quote by first name", named.body.startsWith("Hi Sam,"), named.body.slice(0, 40));
  const sheet = renderToStaticMarkup(h(CK.QuoteAskSheet, { c: noQuote as never, me: { name: "Jordan Avery" }, onClose: () => {} }));
  check("the sheet: Open in email, Copy the note, and Merlin never sends it", sheet.includes("Open in email") && sheet.includes("Copy the note") && sheet.includes("Merlin never sends it") && sheet.includes("data-quote-ask"), sheet.slice(0, 400));

  /* ===== 7. Closest proof on the company page ===== */
  console.log("\n7. Closest proof on the company page");
  const bill = st2.billing!.members;
  check("Evidence Bank's gate: the trial and Pro (Ultra not on sale) open, Free closed", rules.canClose(bill.mem_jordan, t0) && rules.canClose(bill.mem_pro, t0) && !rules.canClose(bill.mem_free, t0) && soon.closeHiddenOn(), [rules.canClose(bill.mem_jordan, t0), rules.canClose(bill.mem_pro, t0), rules.canClose(bill.mem_free, t0)]);
  const { AppCtxProvider } = await import("../app/post/shell/pages");
  const { ClosestProofCard, proofMatchLine } = await import("../app/post/ui3/ClosestProof");
  const i = { c: { id: "c_hc", hidden: false, name: "Halcyon Care", cells: { industry: v("Health Care"), employees: v("201–500"), revenue: v("$20M–$50M"), motion: v("Inside sales") } } };
  const page = (plan: { canClose: boolean } | null, pr = proof) => renderToStaticMarkup(h(AppCtxProvider, { value: { me: { plan, proof: pr }, openPage: () => {} } as never }, h(ClosestProofCard, { i: i as never })));
  const pro = page({ canClose: true });
  check("Pro, the trial and Ultra: the card, Closest proof, the result as the headline, Same", pro.includes(">Closest proof<") && pro.includes('data-closest-proof="Same"') && /<h2[^>]*>Win rate from 22% to 31%<\/h2>/.test(pro) && pro.includes("Open the case"), pro.slice(0, 500));
  check("Free: no card", page({ canClose: false }) === "");
  const empty = page({ canClose: true }, { cases: [], seats: [] });
  check("no ready case fits: the card says so by name, Add a case study", empty.includes("No case study fits Halcyon Care yet") && empty.includes("Add a case study"), empty.slice(0, 300));
  const locked = renderToStaticMarkup(h(AppCtxProvider, { value: { me: { plan: { canClose: true }, proof: { cases: [], seats: [] } }, openPage: () => {} } as never }, h(ClosestProofCard, { i: { c: { ...i.c, hidden: true, name: "Halcyon Care" } } as never })));
  check("a locked company is never named on the card", locked.includes("No case study fits this company yet") && !locked.includes("Halcyon"), locked.slice(0, 300));
  check("  the one line is 12 words or fewer", words(proofMatchLine(["Same industry", "Same size", "Same revenue"], "A health care company, $20M to $50M")) <= 12, proofMatchLine(["Same industry", "Same size"], "A health care company, $20M to $50M"));
  process.env.RN_SOON = "evidence";
  check("hidden while Evidence Bank is coming soon", soon.evidenceSoonNow() === true ? page({ canClose: true }) === "" : true);
  delete process.env.RN_SOON;
  check("the company page shows it, not only on the top plan", src("app/post/ui3/Company.tsx").includes("<ClosestProofCard i={i} />") && /\(!me\.plan \|\| me\.plan\.canClose\) && !evidenceSoonNow\(\)/.test(src("app/post/ui3/ClosestProof.tsx")));
  check("never LinkedIn named in the new member text", !/LinkedIn/i.test(src("app/post/ui3/ClosestProof.tsx") + src("app/post/ui3/work/evidence/CheckCards.tsx") + src("lib/evidence/quoteAsk.ts")));

  /* ===== 8. The fuller write-up (owner, 2026-12-17) ===== */
  console.log("\n8. The fuller write-up");
  check("the prompt starts from the case studies already written in past chats, projects and files, keeping every detail", /^1\. Start with the case studies we already wrote together\. Search our past chats, my projects and any files/m.test(prompt) && /never make it shorter/.test(prompt) && /whole write-up in story/.test(prompt), prompt);
  const story = "Situation: four reps sold four different ways. Step 1: one sales process. Step 2: a weekly forecast. Step 3: a deal desk. Result: win rate went from 22% to 31% in 6 months. ".repeat(6).trim();
  const s8 = await MC.saveEvidenceTool(ctx, { client_name: "Fabrikam Labs", story } as never);
  const c8 = (await T.loadState()).evidence!.mem_jordan.find((x) => x.clientName === "Fabrikam Labs");
  check("story keeps the whole write-up as written, never shortened", s8.saved === true && !!c8 && c8.text === story && c8.textBy === "member" && c8.review === true, { len: c8?.text.length, want: story.length });
  check("the tool tells the agent to look in earlier chats and keep every detail", /earlier chats, projects and files/.test(src("lib/mcp/evidence.ts")) && /story: z\.string\(\)/.test(src("lib/mcp/evidence.ts")));
}

main()
  .catch((e) => {
    failures++;
    console.log(`FAIL threw: ${(e as Error).stack ?? e}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
