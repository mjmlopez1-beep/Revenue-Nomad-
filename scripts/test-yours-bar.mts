/**
 * The quality bar on the member's own work pages (docs/QUALITY-BAR.md), as the audit of
 * Pipeline, Proposals, Contracts and /sign, Your seats, Workflows and the Evidence Bank left it:
 *
 *   - while Close is hidden (RN_CLOSE_HIDDEN) no screen or refusal names Close or its price: Pro
 *     carries those features, so the gates name Pro and Pro's price
 *   - while a feature is "Coming soon" (RN_SOON) no screen promises it: no Proposals alerts, no
 *     "Send a proposal" next move, no Evidence Bank step or case column on Your seats
 *   - a count in copy is the count shown ("Two that fit", never "Six" over two)
 *   - the signing pages speak as Merlin, never "we"
 *
 *   npx tsx scripts/test-yours-bar.mts      exits 1 on any failure
 *
 * In process: no server, no seed. Every record is made up (member Jordan Avery, client Dana Reyes).
 */
import * as ReactNS from "react";
import { readFileSync, readdirSync } from "node:fs";
import Module, { register } from "node:module";
import { join, resolve } from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);
(globalThis as { React?: unknown }).React = ReactNS;
const ROOT = resolve(import.meta.dirname, "..");
const src = (f: string) => readFileSync(join(ROOT, f), "utf8");

let failures = 0;
let passes = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) {
    passes++;
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `: ${(typeof detail === "string" ? detail : JSON.stringify(detail))?.slice(0, 500)}`}`);
  }
};

const soon = await import("../lib/soon");
const R = await import("../lib/billing/rules");

/* ---------- Workflows (app/post/alerts/model.ts) ---------- */
{
  const M = await import("../app/post/alerts/model");
  for (let n = 0; n <= 6; n++) {
    const words = ["No", "One", "Two", "Three", "Four", "Five", "Six"][n];
    check(`the starter gallery counts what it shows: ${n}`, M.recipeLead(n).startsWith(`${words} that ${n === 1 ? "fits" : "fit"} a new member.`), M.recipeLead(n));
  }
  check("Workflows source: the gallery's line counts the list it maps", /recipeLead\(recipeList\.length\)/.test(src("app/post/alerts/Alerts.tsx")) && /recipeList\.map\(/.test(src("app/post/alerts/Alerts.tsx")) && !/Six that fit/.test(src("app/post/alerts/Alerts.tsx")));

  const now = new Date("2026-03-02T12:00:00Z").toISOString();
  const baseMe = { id: "x", name: "Jordan Avery", email: "jordan@avery.example", title: "Fractional VP Sales", function: "Sales", digest: true, radarEmail: "daily", radarSlack: true, messageEmail: true, peerEmail: true, savedViews: [] };
  const integ = { allowed: true, slackApp: false, function: "Sales", savedViews: 0, slack: null, webhook: null, alerts: { roles: true, message: true, seat: true, radar: true } };
  const groups = (me: Record<string, unknown>, close: unknown = null) => M.alertGroups({ me: { ...baseMe, ...me } as never, email: true, digest: true, integ: integ as never, close: close as never, alerts: null, starters: [], nowMs: Date.parse(now) });
  const free = { plan: { name: "free", canClose: false } };
  const shown = groups(free);
  const pRows = shown.flatMap((g) => g.rows).filter((r) => r.kind === "proposal");
  check("Ultra shown: proposal alerts are held and tagged Ultra", pRows.length > 0 && pRows.every((r) => r.tag === "Ultra"));
  const hidden = groups({ ...free, closeHidden: true });
  const hRows = hidden.flatMap((g) => g.rows).filter((r) => r.kind === "proposal");
  const hText = JSON.stringify(hidden);
  check("Close hidden: proposal alerts are tagged Pro, and Ultra is never named", hRows.length > 0 && hRows.every((r) => r.tag === "Pro") && !/\b(Close|Ultra)\b/.test(hText), hText.match(/.{40}\bClose\b.{40}/)?.[0]);
  const soonGroups = groups({ ...free, closeHidden: true, soon: { keys: ["proposals", "evidence"] } });
  check("Proposals coming soon: no proposal alerts are listed", !soonGroups.flatMap((g) => g.rows).some((r) => r.kind === "proposal") && !/[Pp]roposal/.test(JSON.stringify(soonGroups.map((g) => [g.title, g.note]))));
  const closeOpen = groups({ plan: { name: "pro", canClose: true }, closeHidden: true }, { open: true, email: true, slack: false, prefs: {}, items: [] });
  check("Pro with Ultra hidden (every Close gate open): proposal alerts carry no plan tag", closeOpen.flatMap((g) => g.rows).filter((r) => r.kind === "proposal").every((r) => r.tag === null));
}

/* ---------- Your seats' case column (app/post/evidence/SeatEvidence.tsx, seatsPage/YourSeats.tsx) ---------- */
{
  const S = await import("../app/post/evidence/SeatEvidence");
  check("the case column names the plan it is on: Close by default", S.seatCasesFill(null, ["a"], false) === "On the Ultra plan");
  check("the case column names Pro while Ultra is hidden", S.seatCasesFill(null, ["a"], false, "On the Pro plan") === "On the Pro plan");
  check("the case column counts ready cases when open", S.seatCasesFill(new Map([["a", "ready"]]) as never, ["a", "b"], true) === "1 of 2 case studies ready");
  soon.setPlanShow({ closeHidden: false, soon: [] });
  check("seat cases load on Ultra when Evidence Bank is open", S.seatEvidenceOn(true, { canClose: true }));
  soon.setPlanShow({ closeHidden: true, soon: ["proposals", "evidence"] });
  check("seat cases never load while Evidence Bank is coming soon (no 403 from its route, on the phone's Seats too)", !S.seatEvidenceOn(true, { canClose: true }));
  soon.setPlanShow({ closeHidden: false, soon: [] });
  const ys = src("app/post/seatsPage/YourSeats.tsx");
  check("Your seats: Evidence coming soon turns the case column and its fetch off", /evSoon/.test(ys) && /seatEvidenceOn\([^)]*\)\s*&&\s*!evSoon/.test(ys) && /evCol = !evSoon/.test(ys));
  check("Your seats phone: the add button is not drawn over the empty card", /!\(tab === "mine" && !seats\.length\)/.test(src("app/post/seatsPage/SeatsPage.tsx")));
}

/* ---------- Pipeline next moves (app/post/pipeline/model.ts) ---------- */
{
  const P = await import("../app/post/pipeline/model");
  const rec = (stage: string, paper: unknown = null) => ({ id: "d1", company: "c1", name: "Cedar and Pine", stage, channel: "email", to: { label: "Dana Reyes", name: "Dana Reyes", role: null, google: false }, source: "manual", merlinDefault: false, dates: {}, via: {}, how: null, due: null, follow: 0, next: null, fix: [], notes: [], log: [], paper, monthly: 0 }) as never;
  soon.setPlanShow({ closeHidden: false, soon: [] });
  check("proposals open: a meeting's next move is a proposal", P.nextOf(rec("meeting"), "2026-03-02").title === "Send a proposal");
  soon.setPlanShow({ closeHidden: true, soon: ["proposals", "evidence"] });
  check("proposals coming soon: a meeting's next move is the contract", P.nextOf(rec("meeting"), "2026-03-02").title === "Send your contract" && P.proposalsSoon());
  check("a contract out: the check-in names the contract", P.nextOf(rec("proposal", { kind: "contract", tone: "them" }), "2026-03-02").title === "Check in on your contract");
  const dd = src("app/post/pipeline/DealDrawer.tsx");
  check("deal drawer: no Start a proposal while proposals are soon", /proposalsSoon\(\)/.test(dd) && /Send your contract/.test(dd));
  soon.setPlanShow({ closeHidden: false, soon: [] });
}

/* ---------- Server refusals name the plan on show (lib/proposals/store.ts, lib/documents/smart.ts) ---------- */
{
  const PS = await import("../lib/proposals/store");
  const SM = await import("../lib/documents/smart");
  const was = process.env.RN_CLOSE_HIDDEN;
  const wasUltra = process.env.RN_ULTRA;
  // Ultra on sale takes RN_ULTRA=on (lib/soon.ts); production leaves it unset, checked last.
  process.env.RN_ULTRA = "on";
  delete process.env.RN_CLOSE_HIDDEN;
  check("Close shown: sending names Close and its price", PS.proSend() === PS.PRO_SEND && PS.proSend().includes(`$${R.PRICES.closeMonth}`));
  check("Close shown: placing fields names Close", SM.smartPlan() === SM.SMART_PLAN);
  process.env.RN_CLOSE_HIDDEN = "1";
  check("Close hidden: sending names Pro and Pro's price, never Close", /on Pro: \$59 a month, or \$590 a year\./.test(PS.proSend()) && !/Close|\$79/.test(PS.proSend()), PS.proSend());
  check("Close hidden: placing fields names Pro, never Close", /on Pro: \$59 a month/.test(SM.smartPlan()) && !/Close|\$79/.test(SM.smartPlan()), SM.smartPlan());
  delete process.env.RN_CLOSE_HIDDEN;
  delete process.env.RN_ULTRA;
  check("RN_ULTRA unset (production's default): sending and placing fields name Pro and Pro's price, never Ultra", /on Pro: \$59 a month, or \$590 a year\./.test(PS.proSend()) && /on Pro: \$59 a month/.test(SM.smartPlan()) && !/Close|Ultra|\$79/.test(PS.proSend() + SM.smartPlan()), [PS.proSend(), SM.smartPlan()]);
  if (was === undefined) delete process.env.RN_CLOSE_HIDDEN;
  else process.env.RN_CLOSE_HIDDEN = was;
  if (wasUltra === undefined) delete process.env.RN_ULTRA;
  else process.env.RN_ULTRA = wasUltra;
  check("documents and proposals refuse with the plan on show (proSend, smartPlan), not the Close constant", /proSend\(\)/.test(src("lib/documents/store.ts")) && /new ProposalProblem\(proSend\(\)/.test(src("lib/proposals/store.ts")) && /new ProposalProblem\(smartPlan\(\)/.test(src("lib/documents/smart.ts")));
}

/* ---------- Contracts, Proposals and the Evidence upgrade name the plan on show ---------- */
{
  const cp = src("app/post/ui3/work/contracts/ContractsPage.tsx");
  check("Contracts: the sending gate names the plan on show", /sendPlan = c\.me\.closeHidden \? "Pro" : "Ultra"/.test(cp) && /Sending for signature is on \$\{sendPlan\}/.test(cp) && !/Sending for signature is on Ultra"/.test(cp));
  check("Contracts: no promise of proposals while they are soon", /propsSoon/.test(cp));
  const ph = src("app/post/ui3/work/proposals/ProposalsHome.tsx");
  check("Proposals: the gate names the plan on show", /closeHidden \? "Pro" : "Ultra"/.test(ph));
  const up = src("app/post/evidence/Upgrade.tsx");
  check("Evidence upgrade: Pro while Ultra is hidden", /planShow\(\)\.closeHidden/.test(up));
  const cs = src("app/post/ComingSoon.tsx");
  check("Coming soon: the empty state does not repeat the page title", !/is coming soon`/.test(cs));
}

/* ---------- /sign speaks as Merlin, never "we" ---------- */
{
  const files = readdirSync(join(ROOT, "app/sign")).filter((f) => /\.tsx$/.test(f) && f !== "ProposalView.tsx");
  // ProposalView is the member's own proposal, in their voice ("how we work together" is them and the client).
  const we = /\b([Ww]e|[Ww]e(&#39;|')(ll|ve|re|d))\b/;
  const hits: string[] = [];
  for (const f of files) {
    src(`app/sign/${f}`)
      .split("\n")
      .forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (we.test(line.replace(/\/\/.*$/, ""))) hits.push(`${f}:${i + 1}: ${line.trim()}`);
      });
  }
  check(`the signing pages (${files.length} files) never say "we"`, files.length >= 4 && hits.length === 0, hits);
}

/* ---------- The owner's wording: a prompt to bring in who you know is "Connect your network" ---------- */
{
  const ys = src("app/post/seatsPage/YourSeats.tsx");
  const am = src("app/post/alerts/model.ts");
  check('Your seats and Workflows prompt "Connect your network", never "Bring in who you know" or "Connect your contacts"', /c\.start\.run(Journey)?\("network"\)|runJourney\(/.test(ys) && /Connect your network/.test(am) && !/>\s*Bring in who you know\s*</.test(ys) && !/Bring in who you know (to start|first)/.test(am) && !/Connect your contacts/.test(ys + am));
}

/* ---------- Won sheet: the picks legend is a heading, not a 56px label ---------- */
check("Won sheet: the picks legend gets the full width", /\.cp-picks > legend\.mn-k \{[^}]*width: auto/.test(src("app/post/pipeline.css")));

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
